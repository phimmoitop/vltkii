// Render entry point: restore all mutable records into RAM, initialize every
// game service once (loading the fixed rules/indexes), then serve WebSocket RPC.
"use strict";
const path = require("node:path");
const fs = require("node:fs");
const { install } = require("./ram-fs");

const DATA_ROOT = path.join(__dirname, "du-lieu");
const GAS_URL = String(process.env.GOOGLE_APPS_SCRIPT_URL || "").trim();
const GAS_TOKEN = String(process.env.GOOGLE_APPS_SCRIPT_TOKEN || "");
const FLUSH_MS = 5 * 60 * 1000;
const CHUNK_CHARS = 40000;
const SKILL_PACK = require("./assets/web/skill/skills.json");
const SKILL_9X = new Set((SKILL_PACK.factions || []).flatMap((f) => Object.entries(f.books || {}).filter(([tier]) => +tier >= 90).flatMap(([, ids]) => ids.map(Number))));
const LUYEN_NEED = require("./assets/data/luyen-ky-nang.json").ky || {};
let store, game, timer, saving = Promise.resolve(), stopping = false;
let nextAccountId = 0;
let vatPhamSupported = false;
let lastSheetsSnapshot = null;
const usedAccountIds = new Set();
const ITEM_PACK = require("./assets/web/item/items.json");
const ITEM_ID = require("./may-chu/item-id");
const ITEM_TYPE = new Map((ITEM_PACK.items || []).map((item) => [item.k, item.t]));
const ITEM_LEVEL = new Map((ITEM_PACK.items || []).map((item) => [item.k, item.lv || 1]));
const ITEM_SIZE = new Map((ITEM_PACK.items || []).map((item) => [item.k, item.c || [1, 1]]));
const ITEM_LOOK = new Map((ITEM_PACK.items || []).filter((item) => item.g && item.id != null).map((item) => [item.k, [item.g, item.id]]));
// TrangBi vẫn dùng mã type-id cũ. VatPham dùng ID tuần tự từ item.txt làm mã chung
// cho server và Apps Script; file gốc ở thư mục dự án, bản sao nằm trong assets/data
// để được mang theo khi server được deploy riêng.
const ITEM_CODE = new Map((ITEM_PACK.items || []).map((item) => [item.k, `${Number(item.t) + 1}-${item.k.slice(item.k.lastIndexOf(":") + 1)}`]));
const ITEM_KEY = new Map([...ITEM_CODE].map(([key, code]) => [code, key]));
function loadVatPhamIds() {
  const files = [path.join(__dirname, "..", "item.txt"), path.join(__dirname, "assets", "data", "item.txt")];
  const source = files.find((file) => fs.existsSync(file));
  if (!source) throw new Error("Không tìm thấy item.txt để nạp ID VatPham");
  const byKey = new Map(), byId = new Map();
  for (const [lineNo, line] of fs.readFileSync(source, "utf8").split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const split = line.indexOf("|");
    const code = split < 0 ? "" : line.slice(0, split).trim();
    const label = split < 0 ? "" : line.slice(split + 1).trim();
    const sep = label.indexOf(":");
    const id = Number(code), key = sep < 0 ? "" : label.slice(sep + 1).trim();
    if (!Number.isSafeInteger(id) || id < 1 || !key || byId.has(id) || byKey.has(key)) throw new Error(`item.txt dòng ${lineNo + 1} không hợp lệ hoặc bị trùng`);
    byId.set(id, key); byKey.set(key, id);
  }
  if (!byId.size) throw new Error("item.txt chưa có mã vật phẩm");
  return { byKey, byId };
}
const VAT_PHAM_IDS = loadVatPhamIds();
const VAT_PHAM_ID_BY_KEY = VAT_PHAM_IDS.byKey;
const VAT_PHAM_KEY_BY_ID = VAT_PHAM_IDS.byId;
const STACKABLE_ITEMS = new Set(VAT_PHAM_ID_BY_KEY.keys());
const VAT_PHAM_LEGACY_KEYS = new Map([["potion:2", "potion:1"], ["potion:3", "potion:1"], ["potion:7", "potion:6"], ["potion:8", "potion:6"], ["potion:12", "potion:11"], ["potion:13", "potion:11"]]);
const ITEM_STACK_RULES = (require("./cau-hinh.json").thuoc || {});
const ITEM_SLOT = { 0: "Weapon", 1: "Weapon", 2: "Cloth", 3: "Ring1", 4: "Necklace", 5: "Shoes", 6: "Sash", 7: "Cap", 8: "Bangle", 9: "Pendant", 10: "Horse" };
const ATTRS = require("./assets/data/attr.json").attrs || [];
const ATTR_ID = new Map(ATTRS.map((a) => [a.key, a.id]));
const ATTR_KEY = new Map(ATTRS.map((a) => [String(a.id), a.key]));
// Mỗi tài khoản chỉ có một nhân vật; chọn nhân vật hiện có, không gắn dữ liệu
// vật phẩm với một vị trí ô cụ thể trong mảng tương thích nv.
const nhanVatCua = (account) => Array.isArray(account && account.nv) ? account.nv.find(Boolean) || null : null;

function parseSkillCell(value, username, column, withMastery = false) {
  if (value == null || value === "") return withMastery ? { skills: {}, mastery: {} } : {};
  let parsed = value;
  if (typeof value === "string") {
    let text = value.trim();
    if (!text) return withMastery ? { skills: {}, mastery: {} } : {};
    // Older Apps Script deployments used getValues(), which serializes a
    // Sheets-coerced date like "8-3" as an ISO timestamp. The spreadsheet is
    // configured for day-month notation, so restore the displayed pair.
    const coercedDate = text.match(/^\d{4}-\d{2}-(\d{2})T/);
    if (coercedDate) {
      const date = new Date(text);
      if (Number.isFinite(date.getTime())) text = `${date.getUTCDate()}-${date.getUTCMonth() + 1}`;
    }
    if (text.startsWith("{")) {
      try {
        parsed = JSON.parse(text);
      } catch {
        // Also accept a brace-wrapped pair list, e.g. {8-3,11-1}; this is
        // useful in Sheets because the leading brace prevents date coercion.
        if (text.endsWith("}")) text = text.slice(1, -1).trim();
        else throw new Error(`Account ${username}: cột ${column} không phải JSON kỹ năng hợp lệ`);
      }
    } else if (text.startsWith("(") && text.endsWith(")")) {
      text = text.slice(1, -1).trim();
    }
    if (typeof parsed === "string") {
      if (!text) return withMastery ? { skills: {}, mastery: {} } : {};
      const skills = {}, mastery = {};
      for (const pair of text.split(",")) {
        const m = pair.trim().match(/^(\d+)\s*-\s*(\d+)(?:\s*-\s*(\d+))?$/);
        if (!m || +m[2] < 1 || (m[3] != null && (!withMastery || +m[3] > 100)))
          throw new Error(`Account ${username}: cột ${column} cần dạng id-cấp${withMastery ? "-%" : ""}, id-cấp${withMastery ? "-%" : ""}`);
        skills[m[1]] = +m[2];
        if (m[3] != null) mastery[m[1]] = +m[3];
      }
      return withMastery ? { skills, mastery } : skills;
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(`Account ${username}: cột ${column} cần là danh sách kỹ năng`);
  const skills = {};
  for (const [id, level] of Object.entries(parsed)) {
    const lv = Number(level);
    if (!/^\d+$/.test(id) || !Number.isInteger(lv) || lv < 1) throw new Error(`Account ${username}: cột ${column} chứa id/cấp kỹ năng không hợp lệ`);
    skills[id] = lv;
  }
  return withMastery ? { skills, mastery: {} } : skills;
}

function skillCells(skills, luyen = {}) {
  const normal = [], high = [];
  for (const [id, value] of Object.entries(skills || {})) {
    const level = Number(value), key = Number(id);
    if (!Number.isInteger(key) || key < 0 || !Number.isInteger(level) || level < 1) continue;
    if (SKILL_9X.has(key)) {
      const need = Number((LUYEN_NEED[key] || [])[level - 1]) || 0;
      const pct = need > 0 ? Math.max(0, Math.min(99, Math.floor((Number(luyen[key]) || 0) * 100 / need))) : 0;
      high.push([key, level, pct]);
    } else normal.push([key, level]);
  }
  const encode = (rows, mastery = false) => {
    const pairs = rows.sort((a, b) => a[0] - b[0]).map(([id, level, pct]) => `${id}-${level}${mastery ? `-${pct}` : ""}`).join(",");
    return pairs ? `(${pairs})` : "";
  };
  return { skill: encode(normal), skill9x: encode(high, true) };
}

function parsePotentialCell(value, username) {
  const empty = { attr: { str: 0, vit: 0, dex: 0, eng: 0 }, legacyBonus: 0 };
  if (value == null || value === "") return empty;
  // The old Account format stored the unspent bonus pool as a single number.
  if (typeof value === "number" || /^\d+$/.test(String(value).trim())) return { ...empty, legacyBonus: asNumber(value) };
  let text = String(value).trim().replace(/^\(|\)$/g, ""), legacyBonus = 0;
  const bonus = text.match(/;bonus=(\d+)$/i);
  if (bonus) { legacyBonus = Number(bonus[1]); text = text.slice(0, bonus.index); }
  const match = text.match(/^(\d+)\s*-\s*(\d+)\s*-\s*(\d+)\s*-\s*(\d+)$/);
  if (!match) throw new Error(`Account ${username}: cột tiemnang cần dạng (sức mạnh-sinh khí-thân pháp-nội công)`);
  const [str, vit, dex, eng] = match.slice(1).map(Number);
  return { attr: { str, vit, dex, eng }, legacyBonus };
}

function potentialCell(attr, legacyBonus = 0) {
  if (!attr || typeof attr !== "object") return "";
  return `(${attr.str | 0}-${attr.vit | 0}-${attr.dex | 0}-${attr.eng | 0}${legacyBonus > 0 ? `;bonus=${legacyBonus | 0}` : ""})`;
}

async function gas(action, payload) {
  if (!GAS_URL || !GAS_TOKEN) throw new Error("Thiếu GOOGLE_APPS_SCRIPT_URL hoặc GOOGLE_APPS_SCRIPT_TOKEN");
  const url = new URL(GAS_URL);
  if (action !== "save" && action !== "saveFull") { url.searchParams.set("action", action); url.searchParams.set("token", GAS_TOKEN); }
  const isPost = action === "save" || action === "saveFull";
  const body = action === "save" ? { action: "saveDelta", token: GAS_TOKEN, ...payload }
    : action === "saveFull" ? { action: "save", token: GAS_TOKEN, ...payload } : undefined;
  const res = await fetch(url, {
    method: isPost ? "POST" : "GET", redirect: "follow",
    headers: isPost ? { "content-type": "application/json" } : undefined,
    body: isPost ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) throw new Error(`Apps Script HTTP ${res.status}`);
  const data = await res.json();
  if (!data || data.ok !== true) throw new Error(data && data.error || "Apps Script trả dữ liệu không hợp lệ");
  return data;
}

function toRows(files) {
  const rows = [];
  for (const [name, text] of Object.entries(files)) {
    if (name.startsWith("sao-luu/")) continue; // backups duplicate the live account dataset
    for (let i = 0; i < text.length; i += CHUNK_CHARS) rows.push([name, i / CHUNK_CHARS, text.slice(i, i + CHUNK_CHARS)]);
    if (!text.length) rows.push([name, 0, ""]);
  }
  return rows;
}

function asNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function asTime(value, fallback = null) {
  if (value === "" || value == null) return fallback;
  const n = Number(value);
  if (Number.isFinite(n)) return n;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseMapCell(value, username) {
  if (value == null || String(value).trim() === "") return null;
  const m = String(value).trim().match(/^(\d+)-(-?\d+)-(-?\d+)$/);
  if (!m) throw new Error(`Account ${username}: cột map cần dạng mapid-x-y, ví dụ 53-7432-4034`);
  const [z, x, y] = m.slice(1).map(Number);
  if (![z, x, y].every(Number.isSafeInteger) || z > 1e6 || Math.abs(x) > 1e6 || Math.abs(y) > 1e6)
    throw new Error(`Account ${username}: tọa độ trong cột map không hợp lệ`);
  return { z, x, y };
}

function mapCell(position) {
  if (!position || typeof position !== "object") return "";
  const z = Number(position.z), x = Number(position.x), y = Number(position.y);
  if (![z, x, y].every(Number.isSafeInteger) || z < 0 || z > 1e6 || Math.abs(x) > 1e6 || Math.abs(y) > 1e6) return "";
  return `${z}-${x}-${y}`;
}

function accountsToFiles(accounts) {
  if (!Array.isArray(accounts)) throw new Error('Apps Script không trả mảng "accounts"');
  const files = {};
  for (const row of accounts) {
    if (!row || typeof row !== "object" || Array.isArray(row)) throw new Error("Một hàng Account không hợp lệ");
    const username = String(row.username || "").trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(username)) throw new Error(`Username không hợp lệ trong Account: ${username || "(trống)"}`);
    if (!String(row.password || "").startsWith("scrypt$")) throw new Error(`Account ${username}: cột password phải chứa hash scrypt, không phải mật khẩu thô`);
    if (files[`tai-khoan/${username}.json`]) throw new Error(`Username bị trùng trong Account: ${username}`);
    const skill9x = parseSkillCell(row.skill9x, username, "skill9x", true);
    const skills = { ...parseSkillCell(row.skill, username, "skill"), ...skill9x.skills };
    const luyen = {};
    for (const [id, pct] of Object.entries(skill9x.mastery)) {
      const need = Number((LUYEN_NEED[id] || [])[skills[id] - 1]) || 0;
      if (need > 0 && pct > 0) luyen[id] = Math.floor(need * pct / 100);
    }
    const potential = parsePotentialCell(row.tiemnang, username);
    const viTri = parseMapCell(row.map, username);
    const potentialBonus = potential.legacyBonus;
    const created = asTime(row.time, Date.now());
    const lastLogin = asTime(row.login, null);
    const seriesSheet = row.s === "" || row.s == null ? null : asNumber(row.s, NaN);
    if (seriesSheet != null && (!Number.isInteger(seriesSheet) || seriesSheet < 1 || seriesSheet > 5)) throw new Error(`Account ${username}: cột s phải trống hoặc là số từ 1 đến 5`);
    const facSheet = row.phai === "" || row.phai == null ? null : asNumber(row.phai, NaN);
    if (facSheet != null && (!Number.isInteger(facSheet) || facSheet < 0 || facSheet > 10)) throw new Error(`Account ${username}: cột phai phải trống hoặc là số từ 1 đến 10`);
    const hero = row.character ? {
      v: 1, slot: 0, name: String(row.character), server: "1", sex: row.sex || "",
      // Google Sheets dùng s = 1..5; game nội bộ dùng series = 0..4.
      // Cột phai vẫn dùng faction id 1..10 trên Sheet, 0..9 trong game.
      series: seriesSheet == null ? null : seriesSheet - 1, fac: facSheet == null ? null : (facSheet === 0 ? 0 : facSheet - 1), // 0 cũ = Thiếu Lâm, được nhận để tự chuyển thành 1 ở lần snapshot kế tiếp
      // Bang hội và chức vụ bang chưa được lưu trong tab Account. Môn phái
      // được khôi phục riêng từ cột phai phía trên.
      lvl: Math.max(1, asNumber(row.lv, 1)),
      exp: asNumber(row.exp), gold: asNumber(row.gold), tienRuong: asNumber(row.goldz), xu: asNumber(row.xu),
      books: Object.keys(skill9x.skills).map(Number), luyen,
      attr: potential.attr, tiemNangThem: potentialBonus, skills, bag: [], equip: {}, looks: {},
      ...(viTri ? { viTri } : {}),
      created, last: lastLogin || created,
    } : null;
    const account = {
      v: 1, id: row.id == null ? "" : String(row.id), ten: username, bam: String(row.password),
      admin: false, phien: null, nv: [hero, null, null], tao: created, vao: lastLogin,
    };
    files[`tai-khoan/${username}.json`] = JSON.stringify(account);
  }
  return files;
}

function normalizeAccountIds(accounts, items = [], vatPham = []) {
  // Compact IDs and remap both TrangBi.uid and VatPham.uid in the same pass.
  nextAccountId = 0;
  usedAccountIds.clear();
  const uidMap = new Map();
  for (const account of accounts || []) {
    const username = String(account.username || "").trim().toLowerCase();
    const oldUid = String(account.id || username);
    const id = ++nextAccountId;
    usedAccountIds.add(id);
    account.id = String(id);
    uidMap.set(oldUid, account.id);
    uidMap.set(username, account.id);
  }
  for (const item of items || []) {
    const replacement = uidMap.get(String(item.uid || ""));
    if (replacement) item.uid = replacement;
  }
  for (const row of vatPham || []) {
    const replacement = uidMap.get(String(row.uid || ""));
    if (replacement) row.uid = replacement;
  }
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
  if (value == null) return JSON.stringify("");
  if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") return JSON.stringify(String(value));
  return JSON.stringify(value);
}

function snapshotMap(rows, key) {
  return new Map((rows || []).map((row) => [String(key(row)), { row: JSON.parse(JSON.stringify(row)), signature: stableJson(row) }]));
}

function normalizeVatPhamRows(rows) {
  return (rows || []).map((row) => {
    const counts = {};
    for (const [code, raw] of Object.entries(row.counts || {})) {
      const qty = Array.isArray(raw) ? raw.map(Number) : [];
      // Sheet cells that are blank, "0", or "0|0|0" all mean no item.
      // Keep that equivalent to an absent code so adding a column does not
      // make every account look modified in the Render-side delta.
      if (qty.length === 3 && qty.some((n) => n > 0)) counts[code] = qty;
    }
    return { ...row, counts };
  });
}

function sheetsSnapshot(accounts, trangBi, vatPham) {
  return {
    accounts: snapshotMap(accounts, (row) => String(row.username || "").toLowerCase()),
    trangBi: snapshotMap(trangBi, (row) => row.id),
    vatPham: snapshotMap(normalizeVatPhamRows(vatPham), (row) => row.uid),
  };
}

function diffMap(before, after) {
  const added = [], updated = [], removed = [];
  for (const [key, value] of after) {
    const old = before && before.get(key);
    if (!old) added.push(key);
    else if (old.signature !== value.signature) updated.push(key);
  }
  for (const key of before ? before.keys() : []) if (!after.has(key)) removed.push(key);
  return { added, updated, removed, size: added.length + updated.length + removed.length };
}

function deltaMap(before, after) {
  return {
    upsert: [...after].filter(([key, value]) => !before || !before.has(key) || before.get(key).signature !== value.signature).map(([, value]) => value.row),
    delete: [...(before ? before.keys() : [])].filter((key) => !after.has(key)),
  };
}

function snapshotDelta(before, after) {
  const vatPhamColumns = [...new Set([...after.vatPham.values()].flatMap(({ row }) => Object.keys(row.counts || {})))].sort((a, b) => Number(a) - Number(b));
  return {
    accounts: deltaMap(before && before.accounts, after.accounts),
    trangBi: deltaMap(before && before.trangBi, after.trangBi),
    vatPham: deltaMap(before && before.vatPham, after.vatPham),
    vatPhamColumns,
  };
}

function sampleLabels(keys, map, render, limit = 12) {
  const labels = keys.slice(0, limit).map((key) => render((map && map.get(key) || {}).row, key));
  return labels.length < keys.length ? `${labels.join(", ")} … +${keys.length - labels.length}` : labels.join(", ");
}

function describeSheetsChanges(before, after) {
  const parts = [];
  const accountDiff = diffMap(before && before.accounts, after.accounts);
  if (accountDiff.size) {
    const names = [...accountDiff.added, ...accountDiff.updated, ...accountDiff.removed];
    parts.push(`Account ${accountDiff.size} dòng (+${accountDiff.added.length}/~${accountDiff.updated.length}/-${accountDiff.removed.length}): ${sampleLabels(names, after.accounts, (row, key) => row ? row.username : key)}`);
  }
  const itemDiff = diffMap(before && before.trangBi, after.trangBi);
  if (itemDiff.size) {
    const ids = [...itemDiff.added, ...itemDiff.updated, ...itemDiff.removed];
    parts.push(`TrangBi ${itemDiff.size} dòng (+${itemDiff.added.length}/~${itemDiff.updated.length}/-${itemDiff.removed.length}): ${sampleLabels(ids, after.trangBi, (row, key) => row ? `#${key} ${row.item}` : `#${key}`)}`);
  }
  const vatDiff = diffMap(before && before.vatPham, after.vatPham);
  if (vatDiff.size) {
    const uids = [...vatDiff.added, ...vatDiff.updated, ...vatDiff.removed];
    const labels = uids.slice(0, 12).map((uid) => {
      const current = after.vatPham.get(uid), previous = before && before.vatPham.get(uid);
      const oldCounts = previous && previous.row.counts || {}, newCounts = current && current.row.counts || {};
      const codes = [...new Set([...Object.keys(oldCounts), ...Object.keys(newCounts)])].filter((code) => stableJson(oldCounts[code]) !== stableJson(newCounts[code]));
      const account = [...after.accounts.values()].find((x) => String(x.row.id) === String(uid));
      const who = account ? account.row.username : `uid ${uid}`;
      return codes.length ? `${who} (${codes.slice(0, 8).map((code) => `i-${code}`).join(", ")}${codes.length > 8 ? ` … +${codes.length - 8}` : ""})` : who;
    });
    parts.push(`VatPham ${vatDiff.size} dòng (+${vatDiff.added.length}/~${vatDiff.updated.length}/-${vatDiff.removed.length}): ${labels.join(", ")}${labels.length < uids.length ? ` … +${uids.length - labels.length}` : ""}`);
  }
  return parts;
}

function ensureLiveAccountIds(accounts, D) {
  const current = new Set();
  for (const account of accounts) {
    let id = Number(account.id);
    if (!Number.isSafeInteger(id) || id < 1 || current.has(id)) {
      id = ++nextAccountId;
      account.id = String(id);
      D.ghiTk(account);
    }
    current.add(id);
    usedAccountIds.add(id);
    nextAccountId = Math.max(nextAccountId, id);
  }
}

function itemRowsFromAccounts(accounts, aggregateStacks = false) {
  const rows = [];
  const add = (account, h, it, stt) => {
    if (!it || !it.k || !Array.isArray(it.d)) return;
    if (aggregateStacks && STACKABLE_ITEMS.has(it.k) && [10, 11, 12, 13].includes(stt)) return;
    rows.push({ id: Number(it.u) || 0, uid: Number(account.id), item: ITEM_CODE.get(it.k) || String(it.k), s: Number(it.s) + 1,
      option: `(${it.d.map(([key, value]) => `${ATTR_ID.get(key) ?? key}-${value}`).join(",")})`, stt,
      gia: stt === 4 ? Number(it.gia) || "" : "", time: stt === 4 ? Number(it.time) || "" : "" });
  };
  for (const account of accounts) for (const h of account.nv || []) {
    if (!h) continue;
    for (const it of h.bag || []) add(account, h, it, 10);
    for (const [slot, it] of Object.entries(h.equip || {})) add(account, h, it, slot === "Ring1" ? 1 : slot === "Ring2" ? 2 : 3);
    for (const it of h.ruong || []) add(account, h, it, 11);
    for (const box of h.ruongPhu || []) for (const it of (Array.isArray(box) ? box : [])) add(account, h, it, 12);
    for (const it of h.tuiTM || []) add(account, h, it, 13);
    for (const offer of (h.sap && h.sap.ds) || []) add(account, h, offer, 4);
  }
  return rows.sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));
}

function vatPhamRowsFromAccounts(accounts) {
  return accounts.map((account) => {
    const counts = {}, h = nhanVatCua(account);
    const add = (list, location) => {
      for (const it of list || []) {
        if (!it) continue;
        if (!STACKABLE_ITEMS.has(it.k)) continue; // Không có trong item.txt thì bỏ qua VatPham.
        const itemKey = VAT_PHAM_LEGACY_KEYS.get(it.k) || it.k;
        const code = VAT_PHAM_ID_BY_KEY.get(itemKey);
        if (!code) continue;
        const qty = Math.max(0, Math.floor(Number(it.n) || 1));
        if (!qty) continue;
        const value = counts[code] || (counts[code] = [0, 0, 0]);
        value[location] += qty;
      }
    };
    if (h) {
      add(h.bag, 0); add(h.ruong, 1);
      for (const box of h.ruongPhu || []) add(Array.isArray(box) ? box : [], 1);
      add(h.tuiTM, 2);
    }
    return { uid: Number(account.id), counts };
  });
}

function vatPhamStackMax() {
  return Number.MAX_SAFE_INTEGER;
}

function restoreVatPham(accounts, rows, { replaceLegacy = false } = {}) {
  const byUid = new Map(accounts.map((a) => [String(a.id || a.ten), a]));
  const seen = new Set(); let restored = 0;
  for (const row of rows || []) {
    const uid = String(row.uid || ""), account = byUid.get(uid), h = nhanVatCua(account);
    if (!account) throw new Error(`VatPham: không tìm thấy tài khoản cho uid ${uid || "(trống)"}`);
    if (seen.has(uid)) throw new Error(`VatPham bị trùng uid: ${uid}`);
    seen.add(uid);
    if (!h) {
      const hasItems = Object.values(row.counts || {}).some((value) => Array.isArray(value) && value.some((n) => Number(n) > 0));
      if (hasItems) throw new Error(`VatPham ${uid}: có vật phẩm nhưng tài khoản chưa có nhân vật`);
      continue;
    }
    if (replaceLegacy) {
      h.bag = (h.bag || []).filter((it) => !STACKABLE_ITEMS.has(it.k));
      h.ruong = (h.ruong || []).filter((it) => !STACKABLE_ITEMS.has(it.k));
      h.ruongPhu = (h.ruongPhu || []).map((box) => (Array.isArray(box) ? box.filter((it) => !STACKABLE_ITEMS.has(it.k)) : []));
      h.tuiTM = (h.tuiTM || []).filter((it) => !STACKABLE_ITEMS.has(it.k));
    }
    const counts = row.counts || {};
    for (const [rawCode, value] of Object.entries(counts)) {
      const code = String(rawCode).replace(/^i-/, ""), id = Number(code), storedKey = VAT_PHAM_KEY_BY_ID.get(id), key = storedKey && (VAT_PHAM_LEGACY_KEYS.get(storedKey) || storedKey);
      if (!Number.isSafeInteger(id) || !key) throw new Error(`VatPham ${uid}: mã mẫu không hợp lệ i-${code}`);
      if (!Array.isArray(value) || value.length !== 3 || value.some((n) => !Number.isSafeInteger(Number(n)) || Number(n) < 0)) throw new Error(`VatPham ${uid}, i-${code}: số lượng không hợp lệ`);
      for (const [location, list] of [[0, (h.bag ||= [])], [1, (h.ruong ||= [])], [2, (h.tuiTM ||= [])]]) {
        let remaining = Number(value[location]);
        const max = vatPhamStackMax(key);
        while (remaining > 0) {
          const n = Math.min(remaining, max);
          list.push({ u: ITEM_ID.next(), k: key, n, m: ITEM_LEVEL.get(key) || 1 });
          remaining -= n; restored++;
        }
      }
    }
  }
  return restored;
}

function restoreTrangBi(accounts, rows) {
  const byUid = new Map(accounts.map((a) => [String(a.id || a.ten), a]));
  const seen = new Set();
  let restored = 0;
  for (const row of rows || []) {
    const id = Number(row.id), uid = String(row.uid || ""), stt = Number(row.stt), account = byUid.get(uid), h = nhanVatCua(account);
    if (stt === 0) continue;
    if (!h) throw new Error(`TrangBi ${row.id}: không tìm thấy nhân vật cho uid ${uid || "(trống)"}`);
    if (!Number.isSafeInteger(id) || id < 1 || seen.has(id)) throw new Error(`TrangBi có id không hợp lệ hoặc bị trùng: ${row.id}`);
    const savedItem = String(row.item || ""), k = ITEM_KEY.get(savedItem) || savedItem, type = ITEM_TYPE.get(k);
    if (type == null) throw new Error(`TrangBi ${id}: không nhận diện được mã vật phẩm ${k || "(trống)"}`);
    if (![1, 2, 3, 4, 10, 11, 12, 13].includes(stt)) throw new Error(`TrangBi ${id}: trạng thái ${stt} không hợp lệ`);
    const text = String(row.option || "").trim().replace(/^\(|\)$/g, "");
    const d = text ? text.split(",").map((part) => {
      const i = part.lastIndexOf("-"); if (i < 1) return null;
      const code = part.slice(0, i), key = ATTR_KEY.get(code) || code;
      return [key, Number(part.slice(i + 1))];
    }).filter((x) => x && Number.isFinite(x[1])) : [];
    const it = { u: id, k, s: Math.max(0, Math.min(4, Number(row.s) - 1)), d, m: ITEM_LEVEL.get(k) || 1 };
    seen.add(id);
    if (stt === 10) h.bag.push(it);
    else if (stt === 11) (h.ruong ||= []).push(it);
    else if (stt === 12) { h.ruongMo = Math.max(h.ruongMo | 0, 1); (h.ruongPhu ||= [[]])[0].push(it); }
    else if (stt === 13) (h.tuiTM ||= []).push(it);
    else if (stt === 4) {
      const gia = Number(row.gia) || 0, time = Number(row.time) || 0;
      if (gia > 0 && time > 0) {
        const p = h.viTri || {};
        h.sap ||= { qc: "Sạp hàng", mo: 1, ds: [], bai: Number(p.z) || 0, x: Number(p.x) || 0, y: Number(p.y) || 0, hinh: 1 };
        h.sap.mo = 1; h.sap.ds ||= [];
        const offer = { ...it, gia, time };
        const [w, height] = ITEM_SIZE.get(k) || [1, 1];
        let at = null;
        for (let y = 0; y <= 10 - height && !at; y++) for (let x = 0; x <= 6 - w && !at; x++) {
          const overlap = h.sap.ds.some((old) => {
            const [ow, oh] = ITEM_SIZE.get(old.k) || [1, 1];
            return x < old.x + ow && x + w > old.x && y < old.y + oh && y + height > old.y;
          });
          if (!overlap) at = [x, y];
        }
        if (at) { offer.x = at[0]; offer.y = at[1]; h.sap.ds.push(offer); }
        else h.bag.push(it);
      } else h.bag.push(it);
    }
    else if (stt === 1 || stt === 2 || stt === 3) {
      const slot = stt === 1 ? "Ring1" : stt === 2 ? "Ring2" : ITEM_SLOT[type];
      if (slot && !h.equip[slot]) {
        h.equip[slot] = it;
        if (slot === "Horse") {
          const appearance = ITEM_LOOK.get(k);
          if (appearance) { h.looks ||= {}; h.looks[appearance[0]] = appearance[1]; }
          delete h.rideOff;
        }
      }
      else h.bag.push(it);
    }
    restored++;
  }
  return restored;
}

function accountsFromRam(accounts) {
  return accounts.map((account) => {
    const h = nhanVatCua(account);
    const skill = skillCells(h && h.skills, h && h.luyen);
    return {
      id: account.id || account.ten,
      username: account.ten,
      password: account.bam,
      character: h && h.name || "",
      sex: h && h.sex || "",
      s: h && h.series != null ? (h.series | 0) + 1 : "",
      lv: h && h.lvl || "",
      phai: h && h.fac != null ? (h.fac | 0) + 1 : "",
      // Hai cột này dành cho bang hội / chức vụ bang; dữ liệu bang hiện nằm
      // trong trạng thái riêng của máy chủ, không thuộc snapshot nhân vật.
      bang: "",
      rank: "",
      exp: h && h.exp || 0,
      gold: h && h.gold || 0,
      goldz: h && h.tienRuong || 0,
      xu: h && h.xu || 0,
      tiemnang: potentialCell(h && h.attr),
      map: mapCell(h && h.viTri),
      skill: skill.skill,
      skill9x: skill.skill9x,
      time: account.tao || "",
      login: account.vao || "",
    };
  });
}

async function flush(reason) {
  saving = saving.catch(() => {}).then(async () => {
    const D = require("./may-chu/du-lieu");
    const live = D.dsTk();
    ensureLiveAccountIds(live, D);
    D.ghiTaiKhoanRaDia();
    const accounts = accountsFromRam(live), trangBi = itemRowsFromAccounts(live, vatPhamSupported), vatPham = vatPhamRowsFromAccounts(live);
    const snapshot = sheetsSnapshot(accounts, trangBi, vatPham), changes = describeSheetsChanges(lastSheetsSnapshot, snapshot);
    if (!changes.length) {
      console.log(`Không có thay đổi Account, TrangBi, VatPham trong chu kỳ ${reason}; bỏ qua ghi Sheets.`);
      return;
    }
    let fullSnapshotFallback = false;
    try {
      await gas("save", { ...snapshotDelta(lastSheetsSnapshot, snapshot), nextAccountId });
    } catch (error) {
      if (!/Invalid save request|Unknown action/i.test(String(error && error.message))) throw error;
      // Keep saving during the interval before the Apps Script Web App is redeployed with delta support.
      await gas("saveFull", { accounts, trangBi, vatPham, nextAccountId });
      fullSnapshotFallback = true;
    }
    lastSheetsSnapshot = snapshot;
    console.log(`Đã lưu Sheets · ${reason}${fullSnapshotFallback ? " (Apps Script cũ: snapshot đầy đủ)" : " (chỉ gửi thay đổi)"}: ${changes.join(" | ")}`);
  });
  return saving;
}

async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  console.log(`Nhận ${signal}, đang dừng nhận kết nối và flush RAM...`);
  if (game && game.WS) game.WS.dongHet();
  if (game && game.server && game.server.listening) await new Promise((resolve) => game.server.close(resolve));
  const watchdog = setTimeout(() => process.exit(1), 150000);
  try { await flush("shutdown"); clearTimeout(watchdog); process.exit(0); }
  catch (e) { clearTimeout(watchdog); console.error("Flush khi tắt thất bại:", e.message); process.exit(1); }
}

async function start() {
  if (!GAS_URL || !GAS_TOKEN) throw new Error("Cần GOOGLE_APPS_SCRIPT_URL và GOOGLE_APPS_SCRIPT_TOKEN");
  console.log('Đang nạp bảng "Account" từ Google Sheets...');
  const loaded = await gas("load");
  const trangBi = Array.isArray(loaded.trangBi) ? loaded.trangBi : [];
  const vatPham = Array.isArray(loaded.vatPham) ? loaded.vatPham : [];
  const accounts = Array.isArray(loaded.accounts) ? loaded.accounts : [];
  lastSheetsSnapshot = loaded.vatPhamInitialized ? sheetsSnapshot(accounts, trangBi.filter((row) => Number(row.stt) !== 0), vatPham) : null;
  vatPhamSupported = Array.isArray(loaded.vatPham);
  normalizeAccountIds(accounts, trangBi, vatPham);
  const persistentItems = trangBi.filter((row) => Number(row.stt) !== 0);
  const oldMaxItemId = persistentItems.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0);
  persistentItems.sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));
  const reindexedItemIds = persistentItems.some((row, index) => Number(row.id) !== index + 1);
  persistentItems.forEach((row, index) => { row.id = index + 1; });
  ITEM_ID.floor(persistentItems.length);
  const initial = accountsToFiles(accounts);
  if (!initial || typeof initial !== "object" || Array.isArray(initial)) throw new Error("Snapshot Sheets không hợp lệ");
  const accountFiles = Object.entries(initial).map(([name, value]) => [name, JSON.parse(value)]);
  const restoredItems = restoreTrangBi(accountFiles.map(([, account]) => account), trangBi);
  const restoredStacks = vatPhamSupported ? restoreVatPham(accountFiles.map(([, account]) => account), vatPham, { replaceLegacy: !!loaded.vatPhamInitialized }) : 0;
  for (const [name, account] of accountFiles) initial[name] = JSON.stringify(account);
  const itemCodes = new Set(vatPham.flatMap((row) => Object.keys(row.counts || {})));
  const oldMaxSuffix = reindexedItemIds ? `; đã xếp lại ID TrangBi từ tối đa ${oldMaxItemId} về 1–${persistentItems.length}` : "";
  console.log(`Đã nạp Account: ${accounts.length} dòng; TrangBi: ${restoredItems} dòng; VatPham: ${vatPham.length} dòng, ${itemCodes.size} mã vật phẩm${oldMaxSuffix}.`);
  if (vatPhamSupported && !loaded.vatPhamInitialized) console.log("VatPham sẽ được khởi tạo/chuyển dữ liệu ở lần ghi đầu tiên có thay đổi.");

  process.env.VL_DU_LIEU = DATA_ROOT;
  process.env.VL_MANAGED_SHUTDOWN = "1";
  store = install(DATA_ROOT, initial);
  const D = require("./may-chu/du-lieu");
  globalThis.VLTK_SHEETS_FLUSH = (reason) => flush(reason || "requested");
  if (!D.dsTk().length) console.log('Tab "Account" chưa có tài khoản; RAM khởi tạo trống.');

  // Importing the API initializes all game rules, fixed JSON tables, guild
  // state, character state, and the WebSocket event handlers in this process.
  // These objects remain live in RAM; ram-fs intercepts every mutable du-lieu
  // read/write so the legacy modules do not write game state to Render disk.
  require("./may-chu/api");
  game = require("./game-server");
  timer = setInterval(() => flush("5-minute interval").catch((e) => console.error("Lưu định kỳ lỗi:", e.message)), FLUSH_MS);
  timer.unref();
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

start().catch((e) => { console.error("Không khởi động được server:", e.stack || e.message); process.exit(1); });
