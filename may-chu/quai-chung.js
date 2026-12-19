// Quái chung ở bãi train (anh 02/11: "quay lại cái bãi quái đánh chung đi, anh muốn làm" -> "em làm thử bãi Lâm Du Quan đi, anh check thử"): cùng
// cùng map thấy cùng đàn quái ở cùng vị trí, cùng máu và cùng trạng thái chết. Máy chủ tự sinh, chọn điểm từ lưới đi được của client, điều khiển AI
// và tính sát thương / thưởng; client chỉ dựng hình trạng thái máy chủ gửi và gửi ý định đánh. Bãi bật: cau-hinh.json quaiChung.bai.
//   Mọi bãi luyện công chính/phụ có quái được liệt kê trong quaiChung.bai. Các client cùng map dùng chung một đàn quái, HP và trạng thái đánh;
//   trình duyệt báo { t: "vao", zone, chung: 1 } (ws.js kn.chung), còn the-gioi.js / ws.js lọc người cùng map và cùng bản. Kinh nghiệm + tiền
//   quái chung × quaiChung.thuong (do.js gietQuai).
//   Số quái: 1 người = số quái bản riêng của bãi (canBang), mỗi người thêm soQuai[0] con, thêm tối đa soQuai[1] (65 -> 75 -> 85 -> 95).
//   Máu gửi gọn (anh 03/11 — đỡ tốn mạng điện thoại): mỗi lượt chỉ con đổi máu (hd), mỗi NHAC_MS / lúc đổi danh sách mới gửi đủ (hp).
//   Thưởng mỗi con: người gây nhiều sát thương nhất nhận trọn như giết quái riêng (kinh nghiệm, tiền, đồ rơi — riêng người đó thấy / nhặt, chia
//   đội như cũ — do.js gietQuai); người khác cùng đánh nhận kinh nghiệm × phần sát thương của mình (không tiền / đồ, không chia đội) — trừ người
//   cùng đội với người nhận trọn: họ đã có phần chia đội (do.js chiaDoi — anh 02/11, đội đánh cùng 1 con). Nhận ở nhịp sau (api.js nhip -> nhanThuong).
//   Số quái = soQuai[0] + soQuai[1] × số người trong bãi, tối đa soQuai[2]. Sát thương mỗi người tối đa stGiay / giây (chặn gửi bậy).
//   Người trong bãi = trang mới (đã gửi "qcVao") có kênh tức thời ở bãi đó, còn báo sống trong SONG_MS (trang cũ chưa tải lại không làm chủ bãi).
// Kênh tức thời (ws.js): trình duyệt -> "qcVao" (xin đủ trạng thái) · "qcSinh" { ds: [[mẫu, cấp, hệ, máu, x, y, thủ lĩnh, tinh anh]] } (chủ bãi) ·
//   "qcd" { s, d: [[mã, sát thương]], st: [[mã, choáng ms, chậm ms]] } (cũng đi kèm nhịp b.qcd khi kênh chưa mở) · "qch" { ts, q: [[mã, x, y, tên
//   mục tiêu | "", số đòn đã vung]] } (chủ bãi, 10 lần / giây) · "qcAn" { an } (tab ẩn / báo sống)
//   · "qcBo" { u: [mã] } (chủ bãi, bản đồ dựng nguyên — Phong Lăng Độ: con ở quá xa mọi người, chưa ai đánh -> bỏ để sinh lại gần người)
//   máy chủ -> "qc" { p } (trạng thái — đủ: kèm q danh sách + vt vị trí) · "qch" (vị trí chủ bãi báo, chuyển ngay người khác) · "qct" (choáng / chậm)
// Boss Sát thủ chung (anh 03/11: "đưa boss sát thủ lên bãi chung hết — người khác đánh thì phải thấy chứ", "bị giết thì hồi sinh sau 2 phút";
//   chọn "chỉ khi có người nhận nhiệm vụ"): người trong bản chung đang nhận nhiệm vụ boss của bãi này (nvSat — api.js nhịp) -> máy chủ sinh boss ở
//   chỗ của nó (assets/data/sat-thu.json — boss bãi phụ đã dời về bãi chung cùng dãy cấp: cong-cu/doi-sat-thu-bai-chung.mjs), hệ ngẫu nhiên, máu
//   do.js mauSat; ai trong bản chung cũng thấy / đánh. Chết: satThu.hoiSinh giây sau mới sinh lại (nếu vẫn còn người cần). Không còn ai cần quá
//   satThu.boChung giây và BO_MS không ai đánh thì bỏ. Thưởng: mọi người có đánh đều có phần như quái chung (không bỏ đồng đội của người đánh
//   nhiều nhất) — do.js gietQuai loại 3: chỉ người đang nhận đúng boss đó xong nhiệm vụ (sat-thu.js nhanGiet), người khác không được gì.
"use strict";
const DO = require("./do.js");
const WS = require("./ws.js");
const ND = require("./nghi-dame.js"); // nghi hack sát thương (anh 16/11 — chỉ ghi)
const SAT = () => require("./sat-thu.js"); // Boss Sát thủ chung (anh 03/11)

const N = DO.NOI, CFG = N.CFG.quaiChung || {};
// quái bản chung mạnh hơn (anh 03/11 "bãi quái chung quái mạnh hơn 50% bao gồm cả tần suất tấn công" — cau-hinh.json quaiChung.manh): máu nhân ở
// đây lúc chủ bãi sinh (qcSinh); sát thương + tần suất đánh trình duyệt nhân (luật quaiChung.manh — src/game/quaichung.js)
const QC_MAU = Math.max(1, +((CFG.manh || {}).mau) || 1);
const BAI = new Set((CFG.bai || []).map(Number));
const [THEM, THEM_MAX] = Array.isArray(CFG.soQuai) ? CFG.soQuai : [10, 30];
const CB = DO.LUAT.canBang || {};
// Mob stats are loaded by do.js from the same authoritative data files used by
// the browser. Shared mobs must never trust the browser's hpMax proposal.
const MS = DO.mobStats;
const MAPS = N.MAPS, FULL_MAPS = N.FULL || {};
const MAP_META = { ...(MAPS.maps || {}), ...(FULL_MAPS.maps || {}) }, JMO_META = { ...(MAPS.jmo || {}), ...(FULL_MAPS.jmo || {}) };
const MONSTER_DATA = require("../assets/data/monsters.json");
const MONSTERS = MONSTER_DATA.mons || {}, MOB_REACH = MONSTER_DATA.reach || {};
const MOB_SCALE = 0.75, MOB_TICK = 1000 / 18;
const CHR = require("../assets/data/char.json"), GOC = require("../assets/data/do-goc.json").items;
const SKILL_DATA = require("../assets/web/skill/skills.json"), SKDB = SKILL_DATA.skills;
const VCSK = require("../assets/web/vocong/vocong.json").sk;
const ITEM = require("../assets/web/item/items.json").items.reduce((o, x) => (o[x.k] = x, o), {});
const SER_DMG = require("../assets/data/attr.json").serDmg || {};
const KTC_BUFF = require("../assets/data/ky-tran-cac.json").buff || {};
const POTIONS = require("../assets/data/thuoc.json").items;
const HIT_MIN = 5, HIT_MAX = 95;
const FIGHT = new Map(); // authoritative HP/MP and potion ticks for shared-map combat
const SKILL_PARENT = new Map();
for (const [id, skill] of Object.entries(VCSK)) {
  if (skill && skill.kid > 0) SKILL_PARENT.set(skill.kid | 0, +id);
  for (const child of Object.values(skill && skill.ev || {})) if ((child | 0) > 0) SKILL_PARENT.set(child | 0, +id);
}
const CC_TRU = new Set([1, 2, 53, 210]);
function capSkill(h, id, skill) {
  const learned = (h.skills || {})[id] | 0; if (learned < 1 || CC_TRU.has(+id)) return learned;
  const now = Date.now(), cc = Math.min(3, (h.ccKn || []).reduce((n, x) => n + (x && +x.het > now ? Math.max(0, x.v | 0) : 0), 0));
  if (!cc) return learned;
  const maxRows = Math.max(0, ...Object.values((skill || {}).lv || {}).map((a) => Array.isArray(a) ? a.length : 0));
  return maxRows > learned ? Math.min(learned + cc, maxRows) : learned;
}
function skillRange(h, id) {
  const s = SKDB[id], k = s && s.lv, learned = capSkill(h, id, s);
  const a = k && k.skill_attackradius, row = a && a[Math.min(a.length, Math.max(1, learned)) - 1];
  return ((row && +row[0]) || (VCSK[id] && VCSK[id].radius) || (s && s.radius) || 75) * 0.75;
}
function uyThacSkills(h, actor) {
  const O = h.oChieu || {}, D = (h.auto && h.auto.danh) || {}, learned = h.skills || {};
  const weapon = ITEM[(h.equip || {}).Weapon && h.equip.Weapon.k];
  const wk = !weapon ? -1 : weapon.t === 1 ? 100 + (weapon.p | 0) : (weapon.p | 0) === 6 ? -1 : weapon.p | 0;
  const validAttack = (id) => {
    id |= 0; const s = SKDB[id], vc = VCSK[id], lv = learned[id] | 0;
    if (!id || !s || !vc || lv < 1 || s.aura || vc.style === 3 || !(s.target && s.target.enemy)) return 0;
    if (s.eqt != null && s.eqt !== -2 && s.eqt !== wk) return 0;
    return id;
  };
  // Match World.atkPlan: explicit Assistant attack first, otherwise the skill
  // placed in the left hand; use the highest learned attack only as fallback.
  const want = validAttack(D.chieu || O.trai);
  const learnedAttack = Object.keys(learned).map((id) => validAttack(id)).filter(Boolean)
    .sort((a, b) => (learned[b] | 0) - (learned[a] | 0) || a - b)[0];
  const id = want || learnedAttack || 0, level = id ? learned[id] | 0 : 0;
  // Right-hand aura (or an Assistant aura rotation) contributes its normal
  // stat lines to server combat and is retained on the delegated actor.
  const auraIds = [D.vong, ...(Array.isArray(D.xoay) ? D.xoay : []), O.phai].map((x) => x | 0);
  const vs = [], addAura = (sid) => {
    const s = SKDB[sid], lv = learned[sid] | 0;
    if (sid && lv > 0 && s && s.aura && !(s.target && s.target.enemy) && !vs.some((x) => x[0] === sid)) vs.push([sid, lv]);
  };
  for (const sid of auraIds) addAura(sid);
  if (!vs.length) for (const [sid, lv] of actor && Array.isArray(actor.vs) ? actor.vs : []) {
    const s = SKDB[sid]; if (lv > 0 && s && s.aura && !(s.target && s.target.enemy)) vs.push([sid | 0, lv | 0]);
  }
  return { id, level, vs };
}
function heroCombat(h, actor) {
  const series = h.series | 0, sex = h.sex === "f" ? 1 : 0, start = h.start || CHR.start.find((x) => x.series === series && x.sex === sex) || CHR.start[0];
  const A = CHR.levelAdd[series] || CHR.levelAdd[0], attr = h.attr || {}, b = { str: 0, dex: 0, vit: 0, eng: 0, def: 0, life: 0, mana: 0, lifePct: 0, manaPct: 0, ar: 0, arPct: 0, dmgAdd: 0, dmgPct: 0, crit: 0, vsSeries: {}, enh: { fire: 0, light: 0, poison: 0 }, wdmg: null, elem: { fire: 0, cold: 0, light: 0, poison: 0 }, elemMagic: { fire: 0, cold: 0, light: 0, poison: 0, physics: 0 }, res: [0,0,0,0,0] };
  const add = (k, n) => {
    n = +n || 0;
    if (k === "strength_v") b.str += n; else if (k === "dexterity_v") b.dex += n;
    else if (k === "vitality_v") b.vit += n; else if (k === "energy_v") b.eng += n;
    else if (k === "physicsdefense_v") b.def += n; else if (k === "lifemax_v") b.life += n;
    else if (k === "lifemax_p" || k === "lifemax_yan_p") b.lifePct += n;
    else if (k === "manamax_v") b.mana += n; else if (k === "manamax_p" || k === "manamax_yan_p") b.manaPct += n;
    else if (k === "attackratingenhance_v") b.ar += n; else if (k === "attackratingenhance_p") b.arPct += n;
    else if (k === "deadlystrikeenhance_p") b.crit += n;
    else if (k === "addphysicsdamage_v") b.dmgAdd += n; else if (k === "addphysicsdamage_p") b.dmgPct += n;
    else if (k === "fireres_p") b.res[0] += n; else if (k === "coldres_p") b.res[1] += n;
    else if (k === "lightingres_p") b.res[2] += n; else if (k === "poisonres_p") b.res[3] += n;
    else if (k === "physicsres_p") b.res[4] += n; else if (k === "allres_p" || k === "allres_yan_p") b.res = b.res.map((x) => x + n);
    else if (k === "addfiredamage_v") b.elem.fire += n; else if (k === "addcolddamage_v") b.elem.cold += n;
    else if (k === "addlightingdamage_v") b.elem.light += n; else if (k === "addpoisondamage_v") b.elem.poison += n;
    else if (k === "addfiremagic_v") b.elemMagic.fire += n; else if (k === "addcoldmagic_v") b.elemMagic.cold += n;
    else if (k === "addlightingmagic_v") b.elemMagic.light += n; else if (k === "addpoisonmagic_v") b.elemMagic.poison += n;
    else if (k === "addphysicsmagic_v") b.elemMagic.physics += n;
    else if (k === "fireenhance_p") b.enh.fire += n; else if (k === "lightingenhance_p") b.enh.light += n;
    else if (k === "poisonenhance_p") b.enh.poison += n;
    else {
      const vs = /^me2(metal|wood|water|fire|earth)damage_p$/.exec(k), si = vs && ["metal", "wood", "water", "fire", "earth"].indexOf(vs[1]);
      if (vs) b.vsSeries[si] = (b.vsSeries[si] || 0) + n;
      else if (SER_DMG[k] === "addphysicsmagic_v") b.elemMagic.physics += n;
      else if (SER_DMG[k] === "addcoldmagic_v") b.elemMagic.cold += n;
      else if (SER_DMG[k] === "addfiremagic_v") b.elemMagic.fire += n;
      else if (SER_DMG[k] === "addlightingmagic_v") b.elemMagic.light += n;
      else if (SER_DMG[k] === "addpoisonmagic_v") b.elemMagic.poison += n;
    }
  };
  for (const [slot, it] of Object.entries(h.equip || {})) {
    if (!it || !it.k || it.ben === 0 || (slot === "Horse" && h.rideOff)) continue;
    const G = GOC[it.k] || {};
    if (slot === "Weapon") b.wdmg = G.dmg || null;
    // G.str / G.dex are equipment requirements in do-goc.json, not bonuses.
    b.def += G.def || 0; b.life += G.life || 0;
    b.arPct += G.arPct || 0;
    b.res = b.res.map((x) => x + (+G.resAll || 0));
    for (const [k, v] of it.d || []) add(k, v);
  }
  const weaponDef = ITEM[(h.equip || {}).Weapon && h.equip.Weapon.k];
  const weaponKind = !weaponDef ? -1 : weaponDef.t === 1 ? 100 + (weaponDef.p | 0) : (weaponDef.p | 0) === 6 ? -1 : weaponDef.p | 0;
  // Port of rules.skillB: passive skills contribute their stat lines, while
  // addskilldamage lines are applied separately to the selected attack.
  const passive = {};
  for (const [id, learned] of Object.entries(h.skills || {})) {
    const root = SKDB[id]; if (!root || !(learned > 0)) continue;
    const lv = Math.max(1, capSkill(h, id, root));
    for (const [k, rows] of Object.entries(root.lv || {})) {
      if (!/^addskilldamage\d+$/.test(k)) continue;
      const row = rows[Math.min(rows.length, lv) - 1], target = row && (row[0] | 0);
      if (target) passive[target] = (passive[target] || 0) + (+row[2] || 0);
    }
  }
  // Active aura levels are already server-sanitized by the normal pulse
  // (the-gioi.sach); apply the same stat-only lines as rules.skillB.
  for (const [id, level] of actor && Array.isArray(actor.vs) ? actor.vs : []) {
    const skill = SKDB[id]; if (!skill || !(level > 0)) continue;
    const lv = Math.max(1, Math.min(capSkill(h, id, skill) || level, level | 0));
    for (const [k, rows] of Object.entries(skill.lv || {})) {
      if (/^(skill_|missle_|addskill|autoattackskill|autoreplyskill|autorescueskill|autodeathskill)/.test(k) || /^(physicsenhance_p|physicsdamage_v|cold(?:damage|magic)_v|fire(?:damage|magic)_v|lighting(?:damage|magic)_v|poison(?:damage|magic)_v|seriesdamage_p|stun_p|deadlystrike_p|attackrating_p)$/.test(k)) continue;
      const row = rows[Math.min(rows.length, lv) - 1]; if (row) add(k, row[0]);
    }
  }
  for (const id of actor && Array.isArray(actor.bl) ? actor.bl : []) {
    const skill = SKDB[id], level = capSkill(h, id, skill); if (!skill || !(level > 0)) continue;
    for (const [k, rows] of Object.entries(skill.lv || {})) {
      if (/^(skill_|missle_|addskill|autoattackskill|autoreplyskill|autorescueskill|autodeathskill)/.test(k)) continue;
      const row = rows[Math.min(rows.length, level) - 1]; if (row) add(k, row[0]);
    }
  }
  for (const [id, learned] of Object.entries(h.skills || {})) {
    const root = SKDB[id], vc = VCSK[id]; if (!root || !vc || vc.style !== 3 || !(learned > 0)) continue;
    const timedBuff = !!(root.lv && root.lv.skill_cost_v && Object.entries(root.lv).some(([k, rows]) => !/^(skill_|addskill)/.test(k) && rows[0] && rows[0][1] > 0));
    if (timedBuff || (root.eqt != null && root.eqt !== -2 && root.eqt !== weaponKind)) continue;
    const lv = Math.max(1, capSkill(h, id, root));
    for (const [k, rows] of Object.entries(root.lv || {})) {
      const row = rows[Math.min(rows.length, lv) - 1]; if (!row) continue;
      if (/^addskilldamage\d+$/.test(k)) continue;
      if (/^(skill_|missle_|autoattackskill|autoreplyskill|autorescueskill|autodeathskill)/.test(k) || /^(physicsenhance_p|physicsdamage_v|cold(?:damage|magic)_v|fire(?:damage|magic)_v|lighting(?:damage|magic)_v|poison(?:damage|magic)_v|seriesdamage_p|deadlystrike_p|attackrating_p|stun_p)$/.test(k)) continue;
      add(k, row[0]);
    }
  }
  for (const [key, remaining] of Object.entries(h.buff || {})) {
    const buff = KTC_BUFF[key]; if (!(+remaining > 0) || !buff || !buff.attrs || /^tk/.test(key)) continue;
    for (const [k, row] of Object.entries(buff.attrs)) add(k, row && row[0]);
  }
  const lvl = Math.max(1, h.lvl | 0), vit = (start.vit || 0) + (attr.vit || 0), eng = (start.eng || 0) + (attr.eng || 0);
  const str = (start.str || 0) + (attr.str || 0) + b.str, dex = (start.dex || 0) + (attr.dex || 0) + b.dex;
  const hpMax = Math.max(1, Math.floor((vit * A.LifePerVitality + lvl * A.LifePerLevel) * (1 + b.lifePct / 100)) + b.vit * A.LifePerVitality + b.life);
  const mpMax = Math.max(1, Math.floor((eng * A.ManaPerEnergy + lvl * A.ManaPerLevel) * (1 + b.manaPct / 100)) + b.eng * A.ManaPerEnergy + b.mana);
  const baseRes = [A.fireres, A.coldres, A.lightingres, A.poisonres, A.physicres];
  const ranged = ITEM[(h.equip || {}).Weapon && h.equip.Weapon.k]?.t === 1;
  const power = ranged ? Math.floor(dex / 5) : Math.floor(str / 5), weapon = b.wdmg || [1, 2], pct = 1 + b.dmgPct / 100;
  const result = { hpMax, mpMax, str, dex, eng: eng + b.eng, ranged, ar: Math.max(1, Math.round(((dex * 4 - 28) * (1 + b.arPct / 100))) + b.ar),
    def: Math.max(0, Math.floor(dex / 4) + b.def), dmg: [Math.floor((weapon[0] + power + b.dmgAdd) * pct), Math.floor((weapon[1] + power + b.dmgAdd) * pct)],
    res: b.res.map((x, i) => Math.min(95, x + (baseRes[i] || 0))), elem: b.elem, elemMagic: b.elemMagic, enh: b.enh, crit: b.crit, vsSeries: b.vsSeries, support: passive };
  result.sig = JSON.stringify(result); return result;
}
function fightState(tk, h, actor) {
  let F = FIGHT.get(tk);
  if (!F || F.name !== h.name) {
    const C = heroCombat(h, actor), hp0 = +(actor || {}).hp, mp0 = +(actor || {}).mp;
    const hp = Math.max(0, Math.min(100, Number.isFinite(hp0) ? hp0 : 100)), mp = Math.max(0, Math.min(100, Number.isFinite(mp0) ? mp0 : 100));
    F = { name: h.name, h, C, hp: C.hpMax * hp / 100, mp: C.mpMax * mp / 100, pot: { hp: null, mp: null }, last: Date.now(), dead: false, hitAt: new Map() };
    FIGHT.set(tk, F);
  }
  // Equipment/attributes may change while the shared-map session is alive.
  // Rebuild derived limits and preserve current HP/MP percentages.
  const next = heroCombat(h, actor);
  if (next.sig !== F.C.sig) {
    const hpPct = F.hp / Math.max(1, F.C.hpMax), mpPct = F.mp / Math.max(1, F.C.mpMax);
    F.C = next; F.hp = Math.min(next.hpMax, hpPct * next.hpMax); F.mp = Math.min(next.mpMax, mpPct * next.mpMax);
  }
  // Recover a corrupted in-memory vital from the last server-published actor
  // value instead of allowing NaN to serialize as null (which clients read as
  // zero HP).
  if (!Number.isFinite(F.hp)) {
    const pct = Number.isFinite(+(actor || {}).hp) ? Math.max(0, Math.min(100, +actor.hp)) : 100;
    F.hp = F.C.hpMax * pct / 100; F.dead = pct <= 0;
  }
  if (!Number.isFinite(F.mp)) {
    const pct = Number.isFinite(+(actor || {}).mp) ? Math.max(0, Math.min(100, +actor.mp)) : 100;
    F.mp = F.C.mpMax * pct / 100;
  }
  F.h = h;
  return F;
}
function tickFight(F, t) {
  const dt = Math.min(0.5, Math.max(0, (t - F.last) / 1000)); F.last = t;
  for (const k of ["hp", "mp"]) {
    const p = F.pot[k]; if (!p) continue;
    p.t += dt;
    while (p.t >= 0.5 && p.n > 0) { p.t -= 0.5; p.n--; F[k] = Math.min(F.C[k + "Max"], F[k] + p.v); }
    if (p.n <= 0) F.pot[k] = null;
  }
}
function taiNguyen(tk, h) {
  const F = FIGHT.get(tk); if (!F || F.name !== h.name) return null;
  return { hp: Math.max(0, Math.min(100, Math.floor(F.hp * 100 / F.C.hpMax))), mp: Math.max(0, Math.min(100, Math.floor(F.mp * 100 / F.C.mpMax))), dead: F.dead ? 1 : 0 };
}
function uongServer(tk, h, ds) {
  const actor = require("./the-gioi.js").dangChoi(tk);
  if (!actor || !BAI.has(actor.zone | 0)) return null;
  const F = fightState(tk, h, actor);
  for (const r of Array.isArray(ds) ? ds.slice(0, 20) : []) {
    if (!Array.isArray(r)) continue;
    const it = (h.bag || []).find((x) => x && x.u === (r[0] | 0)), p = it && POTIONS[it.k];
    if (!it || !p || (it.n | 0) < 1) continue;
    if (p.hp) F.pot.hp = { v: +p.hp[0] || 0, n: +p.hp[1] || 0, t: 0 };
    if (p.mp) F.pot.mp = { v: +p.mp[0] || 0, n: +p.mp[1] || 0, t: 0 };
  }
  return taiNguyen(tk, h);
}
function tuUongUyThac(F, tk) {
  const h = F.h, rows = (h.auto && h.auto.thuoc) || [];
  for (const row of rows) {
    if (!row || !row.on || !["hp", "mp"].includes(row.loai)) continue;
    const k = row.loai, max = F.C[k + "Max"], cur = F[k];
    if (cur * 100 >= max * Math.max(1, +row.pct || 0)) continue;
    const found = (h.bag || []).find((it) => {
      const p = it && POTIONS[it.k];
      return it && (it.n | 0) > 0 && p && p[k] && (!row.k || it.k === row.k);
    }) || (h.bag || []).find((it) => it && (it.n | 0) > 0 && POTIONS[it.k] && POTIONS[it.k][k]);
    if (!found) continue;
    const p = POTIONS[found.k]; DO.uong(h, [[found.u, 1]]);
    F.pot[k] = { v: +p[k][0] || 0, n: +p[k][1] || 0, t: 0 };
    tickFight(F, Date.now());
    const resource = taiNguyen(tk, h);
    if (resource) { require("./the-gioi.js").capNhatTaiNguyen(tk, resource.hp, resource.mp); WS.guiTk(tk, { t: "qcp", ...resource }); }
  }
}
function quaiDanhNguoi(P, m, actor, t) {
  const F = FIGHT.get(actor.tk); if (!F || F.dead || F.hp <= 0) return;
  const M = MS.mobs[m.tpl], S = M && (M.s[m.he] || M.s[M.series]); if (!S) return;
  const L = Math.max(1, Math.min(MS.maxLevel, m.lv | 0)), ar = m.ar || Math.max(1, MS.pool[S.ar][L - 1]);
  const chance = Math.max(HIT_MIN, Math.min(HIT_MAX, ar + F.C.def > 0 ? (ar * 100) / (ar + F.C.def) : 50));
  let dmg = 0;
  if (Math.random() * 100 < chance) {
    const range = m.dmgRange;
    const lo = range && Number.isFinite(+range[0]) ? +range[0] : MS.pool[S.min][L - 1];
    const hi = range && Number.isFinite(+range[1]) ? +range[1] : MS.pool[S.max][L - 1];
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return;
    const raw = Math.max(1, Math.floor(lo + Math.random() * Math.max(0, hi - lo + 1)));
    const resist = F.C.res[4] || 0, res = resist > 75 ? Math.min(95, 75 + Math.floor((resist - 75) / 10)) : resist;
    dmg = Math.max(1, Math.floor(raw * (100 - res) / 100));
    F.hp = Math.max(0, F.hp - dmg);
  }
  if (!dmg) return;
  const rs = { hp: Math.floor(F.hp * 100 / F.C.hpMax), mp: Math.floor(F.mp * 100 / F.C.mpMax) };
  require("./the-gioi.js").capNhatTaiNguyen(actor.tk, rs.hp, rs.mp);
  WS.guiTk(actor.tk, { t: "qcp", ...rs, damage: dmg, mob: m.uid, chet: F.hp <= 0 ? 1 : 0 });
  if (F.hp <= 0) {
    F.dead = true;
    if (F.h.uyThac && F.h.uyThac.chay) { DO.chet(F.h); F.h.uyThac.dead = 1; }
  } else tuUongUyThac(F, actor.tk);
}
const KHAC = [1, 4, 3, 0, 2]; // same elemental-counter table as vocong.js
const ri = (lo, hi) => lo + Math.floor(Math.random() * Math.max(1, hi - lo + 1));
function tinhSatThuong(h, skillId, skillLv, m, actor, rootId = skillId) {
  const p = heroCombat(h, actor), M = MS.mobs[m.tpl], S = M && (M.s[m.he] || M.s[m.series]);
  if (!S) return null;
  const L = Math.max(1, Math.min(MS.maxLevel, m.lv | 0)), def = Math.max(0, MS.pool[S.def][L - 1]);
  const resist = (key) => Math.min(M.resMax[{ phys: 4, fire: 0, cold: 1, light: 2, poison: 3 }[key]], MS.pool[S.res[{ phys: 4, fire: 0, cold: 1, light: 2, poison: 3 }[key]]][L - 1]);
  const dmgStat = p.dmg, elemBase = p.elem || {};
  if (!skillId) {
    const hit = Math.max(HIT_MIN, Math.min(HIT_MAX, p.ar + def > 0 ? p.ar * 100 / (p.ar + def) : 50));
    if (Math.random() * 100 >= hit) return null;
    let out = Math.floor(ri(dmgStat[0], dmgStat[1]) * (100 - resist("phys")) / 100);
    for (const [k, key] of [["fire", "fire"], ["cold", "cold"], ["light", "light"]]) if (elemBase[k] > 0) out += Math.max(0, Math.floor(elemBase[k] * (100 - resist(key)) / 100));
    const match = 1 + (p.vsSeries[m.he] || 0) / 100;
    if (p.vsSeries[m.he]) out = Math.floor(out * match);
    const poison = elemBase.poison > 0 ? { v: Math.max(1, Math.floor(Math.floor(elemBase.poison * (100 - resist("poison")) / 100) * match)), every: 10 * 1000 / 18, dur: 60 * 1000 / 18 } : null;
    const crit = Math.random() * 100 < (p.crit || 0); if (crit) out *= 2;
    return { damage: Math.max(1, Math.floor(out)), poison, crit };
  }
  const root = SKDB[rootId], attack = SKDB[skillId] || root, vk = VCSK[skillId] || VCSK[rootId], learned = (h.skills || {})[rootId] | 0;
  if (!root || !attack || !vk || !learned) return null;
  const lv = Math.max(1, Math.min(learned + 3, capSkill(h, rootId, root)));
  const attrs = (id, level) => {
    const s = SKDB[id], out = {}; if (!s || !s.lv) return out;
    for (const [k, rows] of Object.entries(s.lv)) { const row = rows[Math.min(rows.length, level) - 1]; if (row) out[k] = row; }
    if (+id === 153 && out.lightingdamage_v) { const add = 20 + 8 * Math.min(level, 14); out.lightingdamage_v = [out.lightingdamage_v[0] + add, out.lightingdamage_v[1], out.lightingdamage_v[2] + add]; }
    return out;
  };
  const A = attrs(skillId, lv), rootAttrs = attrs(rootId, lv), at = (key) => +(A[key] && A[key][0]) || 0;
  if (vk.useAR) {
    const ar = p.ar * (1 + at("attackrating_p") / 100), effDef = def * (1 - Math.min(100, at("ignoredefense_p")) / 100);
    const chance = Math.max(HIT_MIN, Math.min(HIT_MAX, ar + effDef > 0 ? ar * 100 / (ar + effDef) : 50));
    if (Math.random() * 100 >= chance) return null;
  }
  const support = (p.support[rootId] || 0) + (skillId === rootId ? 0 : p.support[skillId] || 0);
  const skillSeries = attack.series >= 0 ? attack.series : root.series >= 0 ? root.series : h.series | 0;
  const x = at("seriesdamage_p") || +(rootAttrs.seriesdamage_p && rootAttrs.seriesdamage_p[0]) || 0;
  const relation = KHAC[skillSeries] === m.he ? x : KHAC[m.he] === skillSeries ? -x : 0;
  const match = Math.max(0.1, 1 + (relation + (p.vsSeries[m.he] || 0)) / 100);
  const noicong = !attack.phys && DO.LUAT.noiCong > 0 ? 1 + p.eng * DO.LUAT.noiCong / 100 : 1;
  const config = DO.LUAT.kyNangPhai || {}, faction = (SKILL_DATA.factions || []).find((f) => f.id === h.fac);
  const phai = faction && config.phai ? +config.phai[faction.key] : NaN, chieu = config.chieu ? +config.chieu[rootId] : NaN;
  const kyNang = (phai > 0 ? phai / 100 : 1) * (chieu > 0 ? chieu / 100 : 1);
  let out = 0;
  const physicalMagic = !attack.phys && (A.physicsenhance_p || A.physicsdamage_v) ? (p.elemMagic.physics || 0) : 0;
  if (A.physicsenhance_p || A.physicsdamage_v || physicalMagic) {
    let ph = A.physicsenhance_p ? ri(dmgStat[0], dmgStat[1]) * (1 + at("physicsenhance_p") / 100) : 0;
    if (A.physicsdamage_v) ph += ri(A.physicsdamage_v[0], A.physicsdamage_v[2] || A.physicsdamage_v[0]);
    ph += physicalMagic;
    out += Math.max(0, ph * (100 - resist("phys")) / 100);
  }
  const extra = attack.phys ? elemBase : (p.elemMagic || {});
  for (const [type, key] of [["cold", "colddamage_v"], ["fire", "firedamage_v"], ["light", "lightingdamage_v"]]) {
    const row = A[key], add = +extra[type] || 0; if (!row && !add) continue;
    let lo = (row ? +row[0] || 0 : 0) + add, hi = (row ? +(row[2] || row[0]) || 0 : 0) + add;
    if (type === "fire") hi *= 1 + (p.enh.fire || 0) / 100;
    if (type === "light") lo = Math.min(hi, lo * (1 + (p.enh.light || 0) / 100));
    out += Math.max(0, (lo + Math.random() * (hi - lo)) * (100 - resist(type)) / 100);
  }
  const poisonRow = A.poisondamage_v;
  let poison = null;
  if (poisonRow) {
    const add = (attack.phys ? elemBase.poison || 0 : p.elemMagic.poison || 0);
    const value = ((+poisonRow[0] || 0) * (1 + support / 100) + add) * noicong * kyNang;
    const everyFrames = Math.max(1, +poisonRow[2] || 9), durationFrames = (+poisonRow[1] || 54) * (1 + (p.enh.poison || 0) / 100);
    const layerDamage = Math.max(1, Math.floor(value * (100 - resist("poison")) / 100 * match));
    poison = { v: layerDamage, every: everyFrames * 1000 / 18, dur: durationFrames * 1000 / 18 };
  } else if (attack.phys && elemBase.poison > 0) {
    const v = Math.floor(elemBase.poison * (100 - resist("poison")) / 100 * match);
    if (v > 0) poison = { v, every: 10 * 1000 / 18, dur: 60 * 1000 / 18 };
  }
  out *= (1 + support / 100) * match * noicong * kyNang;
  const critRate = at("deadlystrike_p") + (p.crit || 0), crit = Math.random() * 100 < critRate;
  if (crit) out *= 2;
  return { damage: out > 0 ? Math.max(1, Math.floor(out)) : 0, poison, crit };
}
function addQuaiDoc(m, tk, effect, t, skill) {
  if (!effect || !(effect.v > 0) || !(effect.every > 0) || !(effect.dur > 0)) return;
  const ev = effect.every, layer = { v: effect.v, tk, skill: skill | 0, until: t + Math.max(1, effect.dur) + ev / 2 };
  const old = m.poison && m.poison.until > t ? m.poison : null;
  m.poison = old ? { ...old, list: [...old.list, layer], every: Math.min(old.every, ev), until: Math.max(old.until, layer.until) }
    : { list: [layer], every: ev, next: t + ev, until: layer.until };
}
function tickQuaiDoc(P, t) {
  for (const m of P.q.values()) {
    const d = m.poison; if (!d) continue;
    if (d.until <= t) { m.poison = null; continue; }
    if (d.next > t) continue;
    d.next += d.every; d.list = d.list.filter((x) => x.until > t);
    const byTk = new Map();
    for (const l of d.list) byTk.set(l.tk, (byTk.get(l.tk) || 0) + l.v);
    let dead = false;
    for (const [tk, amount] of byTk) {
      if (m.mau <= 0) break;
      const hit = Math.min(amount, m.mau); if (!(hit > 0)) continue;
      m.mau -= hit; m.dmg.set(tk, (m.dmg.get(tk) || 0) + hit); m.danhLuc = t;
      P.dan.set(m.uid, P.trong.get(tk) || tk); P.hpDoi.add(m.uid); P.doi = true;
      const row = [m.uid, hit, Math.max(0, Math.ceil(m.mau)), m.mau <= 0, 0];
      for (const viewer of P.trong.keys()) WS.guiTk(viewer, { t: "qck", r: row });
      if (m.mau <= 0) { chet(P, m); dead = true; break; }
    }
    if (dead) { m.poison = null; }
  }
  if (P.hpDoi.size) phat(P);
}
function hpQuai(Z, tpl, lv, he, boss, ta) {
  const B = (CB.bai && CB.bai[Z.id]) || {}, T = boss && CB.trum && Z.m && Z.m.length ? CB.trum : null;
  const TA = ta && !boss && CB.ta && CB.ta[Z.id];
  const sid = B.chiSo && MS.mobs[B.chiSo] ? B.chiSo : T ? Z.m[0] : tpl;
  const M = MS.mobs[sid]; if (!M) return 1;
  const S = M.s[he] || M.s[M.series], L = Math.max(1, Math.min(MS.maxLevel, lv | 0));
  let hp = Math.max(1, MS.pool[S.life][L - 1]);
  hp = Math.round(hp * (B.mau ?? 1) * (T ? T.mau ?? 1 : 1) * (TA ? TA.mau : 1) * QC_MAU);
  if (T && B.mauThuLinh) hp = Math.round(B.mauThuLinh * QC_MAU);
  if (TA && B.mauTinhAnh) hp = Math.round(B.mauTinhAnh * QC_MAU);
  return Math.max(1, Math.min(2e8, hp));
}
function chiSoQuai(Z, tpl, lv, he, boss, ta) {
  const B = (CB.bai && CB.bai[Z.id]) || {}, T = boss && CB.trum && Z.m && Z.m.length ? CB.trum : null;
  const TA = ta && !boss && CB.ta && CB.ta[Z.id], sid = B.chiSo && MS.mobs[B.chiSo] ? B.chiSo : T ? Z.m[0] : tpl;
  const M = MS.mobs[sid]; if (!M) return {};
  const S = M.s[he] || M.s[M.series], L = Math.max(1, Math.min(MS.maxLevel, lv | 0)), def = MONSTERS[tpl] || {};
  let dmg = [MS.pool[S.min][L - 1], MS.pool[S.max][L - 1]];
  if (!dmg[0] && !dmg[1] && S.dmg) { const v = Math.max(...Object.values(S.dmg).map((k) => MS.pool[k][L - 1])); dmg = [v, v]; }
  const multi = (B.satThuong ?? 1) * (T ? T.satThuong ?? 1 : 1) * (TA ? TA.st : 1) * (+((CFG.manh || {}).satThuong) || 1);
  return { ar: Math.max(1, MS.pool[S.ar][L - 1] * (B.chinhXac ?? 1) * (TA ? TA.ar : 1)),
    dmgRange: dmg.map((v) => Math.max(1, Math.round(v * multi))),
    reach: (MOB_REACH[tpl] || 75) * MOB_SCALE,
    vision: (def.vis || 400) * MOB_SCALE, active: 700 * MOB_SCALE,
    run: (def.run || 7) * 18 * MOB_SCALE, walk: (def.run || 7) * 9 * MOB_SCALE,
    atkGap: 5 * MOB_TICK, def, };
}
function sinhServer(P, t) {
  if (!P.trong.size) return;
  const Z = N.ZONES.get(P.bai); if (!Z || !Array.isArray(Z.m) || !Z.m.length) return;
  if (Z.kind === "thuyền") return sinhThuyenServer(P, Z, t);
  const song = [...P.q.values()].filter((m) => m.mau > 0 && !m.sat).length;
  const can = Math.min(4, capP(P) - song); if (can <= 0) return;
  const TG = require("./the-gioi.js"), actors = [...P.trong.keys()].map((tk) => TG.dangChoi(tk)).filter((a) => a && a.zone === P.bai);
  if (!actors.length) return;
  const B = (CB.bai && CB.bai[P.bai]) || {}, range = B.capQuai || [Z.lo, Z.hi];
  for (let i = 0; i < can; i++) {
    const tpl = Z.m[Math.floor(Math.random() * Z.m.length)] | 0;
    const lv = Math.max(1, Math.round(range[0] + Math.random() * (range[1] - range[0]))), he = Math.floor(Math.random() * 5);
    const spot = diemSinh(P, Z, actors, 200); if (!spot) continue;
    const [x, y] = spot;
    const hp = hpQuai(Z, tpl, lv, he, false, false), st = chiSoQuai(Z, tpl, lv, he, false, false), uid = ++P.seq;
    const m = { uid, tpl, lv, he, mau: hp, mauMax: hp, x, y, home: [x, y], ...st,
      boss: 0, ta: 0, dmg: new Map(), sinhLuc: t, wander: 3000 + Math.random() * 5000 };
    P.q.set(uid, m); P.hpDoi.add(uid); doiDs(P, { them: dongQ(m) });
  }
  P.doi = true;
}
function sinhThuyenServer(P, Z, t) {
  const PLD = require("./phong-lang-do.js"), L = PLD.lich(), elapsed = L.t, CF = PLD.CF;
  if (!L.chuyen || elapsed < CF.baoDanh || elapsed > CF.capBo) return;
  if (P.thuyenChuyen !== L.chuyen) { P.thuyenChuyen = L.chuyen; P.thuyTacSinh = 0; P.thuyLinhSinh = 0; }
  const TG = require("./the-gioi.js"), actors = [...P.trong.keys()].map((tk) => TG.dangChoi(tk)).filter((a) => a && a.zone === P.bai);
  if (!actors.length) return;
  let changed = false;
  const songThuong = [...P.q.values()].filter((m) => m.mau > 0 && !m.boss).length;
  const soDot = (CF.dotThuyTac || [CF.baoDanh]).filter((x) => elapsed >= x).length;
  const muonSinh = soDot * (CF.thuyTac | 0), conTrong = Math.max(0, (CF.songToiDa | 0) - songThuong);
  const them = Math.min(Math.max(0, muonSinh - (P.thuyTacSinh | 0)), conTrong);
  const B = (CB.bai && CB.bai[P.bai]) || {}, range = B.capQuai || [Z.lo, Z.hi];
  const tao = (boss) => {
    const tpl = (boss ? Z.boss : Z.m[Math.floor(Math.random() * Z.m.length)]) | 0;
    const spot = diemSinh(P, Z, actors, 150); if (!spot) return false;
    const lv = Math.max(1, Math.round(range[0] + Math.random() * (range[1] - range[0]))), he = Math.floor(Math.random() * 5);
    const hp = hpQuai(Z, tpl, lv, he, boss, false), st = chiSoQuai(Z, tpl, lv, he, boss, false), uid = ++P.seq;
    const m = { uid, tpl, lv, he, mau: hp, mauMax: hp, x: spot[0], y: spot[1], home: [spot[0], spot[1]], ...st,
      boss: boss ? 1 : 0, ta: 0, dmg: new Map(), sinhLuc: t, wander: 3000 + Math.random() * 5000 };
    P.q.set(uid, m); P.hpDoi.add(uid); doiDs(P, { them: dongQ(m) }); changed = true; return true;
  };
  for (let i = 0; i < them; i++) { if (!tao(false)) break; P.thuyTacSinh = (P.thuyTacSinh | 0) + 1; }
  const bossDen = (CF.dauLinh || []).filter((x) => elapsed >= x).length;
  for (let i = P.thuyLinhSinh | 0; i < bossDen; i++) { if (!tao(true)) break; P.thuyLinhSinh = i + 1; }
  if (changed) P.doi = true;
}
function capNhatViTriServer(P, t) {
  tickQuaiDoc(P, t);
  const TG = require("./the-gioi.js"), delegated = new Set(TG.uyThacDangChay().filter(([, z]) => z === P.bai).map(([tk]) => tk));
  const actorIds = new Set([...P.trong.keys(), ...delegated]);
  const actors = [...actorIds].map((tk) => { const a = TG.dangChoi(tk); return a && { ...a, tk }; })
    .filter((a) => a && a.zone === P.bai && (a.hp > 0 || (delegated.has(a.tk) && (FIGHT.get(a.tk) || {}).hp > 0 && !(FIGHT.get(a.tk) || {}).dead)));
  if (!actors.length) return;
  const dt = Math.min(0.25, Math.max(0, (t - (P.aiLuc || t)) / 1000)); P.aiLuc = t;
  const q = [];
  for (const m of P.q.values()) {
    if (m.mau <= 0) continue;
    const oldTarget = m.muc || "";
    const home = m.home || (m.home = [m.x, m.y]), dh = Math.hypot(m.x - home[0], m.y - home[1]);
    const closest = actors.reduce((best, x) => !best || Math.hypot(x.x - m.x, x.y - m.y) < Math.hypot(best.x - m.x, best.y - m.y) ? x : best, null);
    const dClosest = closest ? Math.hypot(closest.x - m.x, closest.y - m.y) : Infinity;
    let a = actors.find((x) => x.name === m.muc) || null;
    let d = a ? Math.hypot(a.x - m.x, a.y - m.y) : Infinity;
    if (m.muc && (dh > m.active || !a)) { m.muc = ""; a = null; d = Infinity; }
    // Both connected players and server-delegated avatars are real candidates.
    // Re-evaluate the nearest candidate so an existing target cannot monopolize
    // a monster after a delegated character enters its vision range.
    if (closest && dClosest < (m.vision || 400 * MOB_SCALE) && dh <= (m.active || 700 * MOB_SCALE) && (!a || dClosest + 40 < d)) {
      m.muc = closest.name; a = closest; d = dClosest;
    }
    let target = "";
    if (m.muc && a) {
      d = Math.hypot(a.x - m.x, a.y - m.y);
      if (d > (m.active || 700 * MOB_SCALE)) { m.muc = ""; a = null; }
      else target = m.muc;
    }
    if (target && a) {
      const speed = m.run || 94.5, stop = (m.reach || 56) + 10;
      const step = Math.min(Math.max(0, d - stop), speed * dt);
      if (d > 0) { m.x = Math.round(m.x + ((a.x - m.x) / d) * step); m.y = Math.round(m.y + ((a.y - m.y) / d) * step); }
    } else if (dh > 30) {
      const dHome = Math.max(1, dh), step = Math.min(dHome, (m.run || 94.5) * dt);
      m.x = Math.round(m.x + (home[0] - m.x) / dHome * step); m.y = Math.round(m.y + (home[1] - m.y) / dHome * step);
    } else {
      m.wander = (m.wander || 0) - dt * 1000;
      if (m.wander <= 0) { m.wander = 3000 + Math.random() * 5000; m.wanderTo = [home[0] + (Math.random() * 2 - 1) * 110, home[1] + (Math.random() * 2 - 1) * 55]; }
      if (m.wanderTo) { const wx = m.wanderTo[0] - m.x, wy = m.wanderTo[1] - m.y, wd = Math.hypot(wx, wy), step = Math.min(wd, (m.walk || 47.25) * dt); if (wd < 2) m.wanderTo = null; else { m.x = Math.round(m.x + wx / wd * step); m.y = Math.round(m.y + wy / wd * step); } }
    }
    if (target !== oldTarget) { m.muc = target; m.hit = m.hit || 0; }
    const atkRate = Math.max(1, +((CFG.manh || {}).tocDanh) || 1);
    if (target && a && d <= (m.reach || 56) + 30 && t - (m.atkLuc || 0) >= ((m.atkGap || 278) + 600) / atkRate) { m.atkLuc = t; m.hit = (m.hit || 0) + 1; quaiDanhNguoi(P, m, a, t); }
    P.vt.set(m.uid, [m.x, m.y, target]); q.push([m.uid, m.x, m.y, target, m.hit || 0]);
  }
  if (q.length) for (const tk of P.trong.keys()) {
    const kn = WS.cua(tk), near = kn ? q.filter((r) => WS.trongTam(kn, r[1], r[2])) : [];
    if (near.length) WS.guiTk(tk, { t: "qch", q: near, ts: t });
  }
}
// số quái bản riêng của bãi — như src/game/world.js: canBang.bai[mã].soQuai > canBang.soQuai > 65
const soGoc = (bai) => { const v = (CB.bai && CB.bai[bai] && CB.bai[bai].soQuai) ?? CB.soQuai; return v > 0 ? Math.round(v) : 65; };
const ST_GIAY = +CFG.stGiay || 500000, XOA_MS = (+CFG.xoaSau || 60) * 1000, XAC_MS = 2500, GUI_MS = 100, NHAC_MS = 1000, SONG_MS = 10000, CHU_MS = 5000;
const BO_MS = 30000; // qcBo: con bị đánh trong chừng này thì chưa bỏ
const NK_GIU = 400;  // giữ chừng này lần đổi danh sách quái (sinh / dọn): người chậm hơn thế nhận đủ danh sách
const PH = new Map();  // mã bãi -> P
const AUTO = new Map(); // tài khoản -> nhịp / trạng thái auto server
const CHO = new Map(); // tài khoản -> [{ r: bản ghi giết như nhịp b.k, he: phần kinh nghiệm, top }]
const NV_SAT = new Map(); // tài khoản -> số hiệu Boss Sát thủ đang nhận nhiệm vụ (nvSat — api.js nhịp)
const SAT_CHET = new Map(); // "bãi:số hiệu boss" -> lúc boss chung chết (giữ cả khi phòng bị bỏ — hồi sinh đủ satThu.hoiSinh giây)

const bat = (bai) => BAI.has(+bai);
function phong(bai) {
  let P = PH.get(bai);
  if (!P) {
    P = { bai, q: new Map(), vt: new Map(), trong: new Map(), song: new Map(), an: new Set(), chu: null, ack: new Map(), han: new Map(), dan: new Map(),
      seq: 0, sv: 0, daSpec: new Map(), doi: true, guiLuc: 0, rong: 0, hpDoi: new Set(), hpLuc: 0, nk: [] };
    PH.set(bai, P);
  }
  return P;
}
const capP = (P) => soGoc(P.bai) + Math.min(THEM_MAX, THEM * Math.max(0, P.trong.size - 1));

// Match GameMap.randomSpot(): choose cell centers from the largest walkable
// component of the same JMO obstacle grid used by clients. This keeps server
// spawns on playable ground instead of uniform coordinates inside walls.
const DIEM_MAP = new Map();
function diemDiDuoc(Z) {
  if (DIEM_MAP.has(Z.id)) return DIEM_MAP.get(Z.id);
  const M = MAP_META[Z.map], J = JMO_META[Z.jmo || (M && M.jmo)];
  if (!M || !J || !J.obs || !J.gw || !J.gh) { DIEM_MAP.set(Z.id, null); return null; }
  const { gw, gh, cw, ch } = J, n = gw * gh, bits = Buffer.from(J.obs, "base64"), free = new Uint8Array(n);
  for (let i = 0; i < n; i++) free[i] = (bits[i >> 3] >> (i & 7) & 1) ? 0 : 1;
  const comp = new Int32Array(n).fill(-1), sizes = [], q = new Int32Array(n);
  for (let s = 0; s < n; s++) {
    if (!free[s] || comp[s] >= 0) continue;
    const c = sizes.length; let head = 0, tail = 0; q[tail++] = s; comp[s] = c;
    while (head < tail) {
      const i = q[head++], x = i % gw, y = (i / gw) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= gw || Y >= gh) continue;
        const v = Y * gw + X;
        if (!free[v] || comp[v] >= 0) continue;
        if (dx && dy && (!free[y * gw + X] || !free[Y * gw + x])) continue;
        comp[v] = c; q[tail++] = v;
      }
    }
    sizes.push(tail);
  }
  let keep = new Set([sizes.indexOf(Math.max(...sizes))]);
  if (Array.isArray(M.giu) && M.giu.length) {
    const wanted = new Set();
    for (const [px, py] of M.giu) {
      const cx = Math.floor(px / cw), cy = Math.floor(py / ch); let best = -1, bd = Infinity;
      for (let dy = -24; dy <= 24; dy++) for (let dx = -12; dx <= 12; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
        const i = y * gw + x, d = Math.hypot(dx * cw, dy * ch * 2);
        if (free[i] && d < bd) { best = comp[i]; bd = d; }
      }
      if (best >= 0) wanted.add(best);
    }
    if (wanted.size) keep = wanted;
  }
  const cells = [];
  for (let i = 0; i < n; i++) if (free[i] && keep.has(comp[i])) cells.push([((i % gw) + 0.5) * cw, (((i / gw) | 0) + 0.5) * ch]);
  const out = cells.length ? { cells, w: M.w, h: M.h } : null;
  DIEM_MAP.set(Z.id, out); return out;
}
const ldist = (ax, ay, bx, by) => Math.hypot(bx - ax, (by - ay) * 2);
function diemSinh(P, Z, actors, minDist = 320) {
  const D = diemDiDuoc(Z), M = MAP_META[Z.map];
  for (let tries = 0; tries < 200; tries++) {
    const pt = D ? D.cells[Math.floor(Math.random() * D.cells.length)] : [150 + Math.random() * Math.max(1, (M && M.w || 2688) - 300), 150 + Math.random() * Math.max(1, (M && M.h || 2688) - 300)];
    if (actors.some((x) => ldist(pt[0], pt[1], x.x, x.y) < minDist)) continue;
    if ([...P.q.values()].some((m) => m.mau > 0 && ldist(pt[0], pt[1], m.x, m.y) < 90)) continue;
    return pt;
  }
  return null;
}

// chủ bãi: giữ người đang làm nếu còn trong bãi, tab hiện và còn báo sống; không thì người tab hiện đầu tiên, không có thì người đầu tiên
function chonChu(P, t) {
  const duoc = (a) => !(P.cu && P.cu.has(a)); // trang có bản đồ bãi cũ không làm chủ bãi (cuBdv)
  const tot = (a) => P.trong.has(a) && duoc(a) && !P.an.has(a) && t - (P.song.get(a) || 0) < CHU_MS;
  const ds = [...P.trong.keys()].filter(duoc), moi = tot(P.chu) ? P.chu : ds.find(tot) || ds.find((a) => t - (P.song.get(a) || 0) < CHU_MS) || ds[0] || null;
  if (moi !== P.chu) { P.chu = moi; P.doi = true; }
}
// Phiên bản bản đồ bãi (assets/web/map/map.json zones bdv — anh 11/11 Thục Cương sơn 92 đổi khung bản đồ): chủ bãi sinh quái theo lưới của máy mình,
// trang chưa tải lại (bdv khác — trang trước 11/11 không gửi bdv: ws.js "vao") giữ lưới cũ -> quái ra chỗ chặn / ngoài đường của trang mới (soát 11/11:
// 51%). Trang đó không làm chủ bãi (chonChu); người đó nhận 1 tin hệ thống riêng nhắc tải lại trang (mỗi BAO_BDV_MS 1 lần)
const BAO_BDV = new Map(), BAO_BDV_MS = 10 * 60 * 1000;
function cuBdv(P, M, t) {
  const v = (N.ZONES.get(P.bai) || {}).bdv | 0;
  P.cu = v ? new Set([...M].filter(([, kn]) => (kn.bdv | 0) !== v).map(([a]) => a)) : null;
  if (!P.cu) return;
  for (const a of P.cu) {
    if (t - (BAO_BDV.get(a) || 0) < BAO_BDV_MS) continue;
    BAO_BDV.set(a, t);
    try { require("./the-gioi.js").thongBaoTk(`${(N.ZONES.get(P.bai) || {}).n || "Bãi này"} vừa đổi bản đồ — tải lại trang (F5) để thấy quái đứng đúng chỗ`, a, true); } catch (e) { console.error("Quái chung — báo tải lại:", e.message); }
  }
}
const mauCua = (m) => [m.uid, Math.max(0, Math.ceil(m.mau))];
const dongQ = (m) => [m.uid, m.tpl, m.lv, m.he, m.mauMax, m.x, m.y, m.boss, m.ta, m.sat || 0]; // sat: số hiệu Boss Sát thủ chung
// danh sách quái đổi (sinh: e.them = dòng q, dọn: e.bo = mã) -> bản mới + ghi nhật ký để gửi phần đổi
function doiDs(P, e) {
  P.sv++; e.sv = P.sv; P.nk.push(e); P.doi = true;
  if (P.nk.length > NK_GIU) P.nk.splice(0, P.nk.length - NK_GIU);
}
// hd: chỉ các con đổi máu từ lượt trước (null: gửi đủ hp); qd: danh sách đổi từ bản tu { tu, a: [dòng q thêm], x: [mã bỏ] }
function trangThai(P, tk, full, dan, hd, qd) {
  const kn = WS.cua(tk), inView = (m) => { const v = P.vt.get(m.uid); return WS.trongTam(kn, v ? v[0] : m.x, v ? v[1] : m.y); };
  const ids = new Set([...P.q.values()].filter(inView).map((m) => m.uid));
  return { bai: P.bai, chu: P.trong.get(P.chu) || null, serverAi: 1, tv: [...P.trong.values()], cap: capP(P), sv: P.sv,
    ...(hd ? { hd: hd.filter((r) => ids.has(r[0])) } : { hp: [...P.q.values()].filter(inView).map(mauCua) }), dan: dan.filter((r) => ids.has(r[0])), ack: P.ack.get(tk) || 0, gio: Date.now(), ...(qd ? { qd } : {}),
    ...(full ? { q: [...P.q.values()].filter(inView).map(dongQ), vt: [...P.vt].filter(([u]) => ids.has(u)).map(([u, v]) => [u, ...v]) } : {}) };
}
// gửi trạng thái cho cả bãi: người có bản danh sách mà nhật ký còn giữ đủ từ đó -> chỉ phần đổi (qd); người mới / bản quá cũ -> đủ danh sách
function phat(P) {
  const t = Date.now(); P.guiLuc = t; P.doi = false;
  const dan = [...P.dan]; P.dan.clear();
  const du = t - P.hpLuc >= NHAC_MS; if (du) P.hpLuc = t;
  const hd = du ? null : [...P.hpDoi].map((u) => P.q.get(u)).filter(Boolean).map(mauCua);
  P.hpDoi.clear();
  for (const tk of P.trong.keys()) {
    const kn = WS.cua(tk); if (!kn) continue;
    const s0 = P.daSpec.get(tk);
    // Camera thay đổi liên tục; gửi snapshot đã lọc theo camera để các con vừa ra/vào khung hình
    // được dựng / gỡ ngay mà client không phải giữ cả đàn quái ngoài màn hình.
    let full = true, qd = null, hdc = hd;
    if (s0 !== P.sv) {
      if (s0 != null && P.nk.length && P.nk[0].sv <= s0 + 1) {
        const a = new Map(), x = [];
        for (const e of P.nk) if (e.sv > s0) { if (e.them) a.set(e.them[0], e.them); else if (a.has(e.bo)) a.delete(e.bo); else x.push(e.bo); }
        qd = { tu: s0, a: [...a.values()], x };
        if (hd) hdc = [...hd, ...qd.a.filter((r) => P.q.has(r[0])).map((r) => mauCua(P.q.get(r[0])))];
      } else full = true;
      P.daSpec.set(tk, P.sv);
    }
    kn.gui({ t: "qc", p: trangThai(P, tk, full, dan, hdc, qd) });
  }
}

// mỗi 100 ms: người vào / ra (kênh tức thời ở bãi + đã gửi qcVao), chủ bãi, dọn xác, gửi trạng thái; bãi không còn ai quá xoaSau giây thì bỏ
setInterval(() => {
  if (!BAI.size) return;
  const t = Date.now(), co = new Map();
  WS.moi((kn) => { if (bat(kn.zone) && kn.qc === kn.zone && t - (kn.qcLuc || 0) < SONG_MS) (co.get(kn.zone) || co.set(kn.zone, new Map()).get(kn.zone)).set(kn.ten, kn); });
  const TG0 = require("./the-gioi.js");
  for (const [tk, zone] of TG0.uyThacDangChay()) if (bat(zone)) {
    const b = TG0.dangChoi(tk);
    if (b) (co.get(zone) || co.set(zone, new Map()).get(zone)).set(tk, { ten: tk, qcLuc: t, bdv: 0, auto: 1 });
  }
  for (const bai of BAI) {
    const M = co.get(bai) || new Map();
    let P = PH.get(bai);
    if (!P && !M.size) continue;
    P = P || phong(bai);
    for (const [tk, kn] of M) { P.song.set(tk, kn.qcLuc); if (!P.trong.has(tk)) { const p = require("./the-gioi.js").dangChoi(tk); if (p) { P.trong.set(tk, p.name); P.doi = true; } } }
    for (const tk of [...P.trong.keys()]) if (!M.has(tk)) { P.trong.delete(tk); P.an.delete(tk); P.daSpec.delete(tk); P.song.delete(tk); P.doi = true; }
    cuBdv(P, M, t);
    chonChu(P, t);
    // Monster existence and initial positions are owned by the server. Clients
    // receive snapshots and render them; they no longer elect a browser to spawn.
    if (t - (P.sinhLuc || 0) >= 1000) { P.sinhLuc = t; sinhServer(P, t); }
    capNhatViTriServer(P, t);
    for (const [u, m] of P.q) if (m.mau <= 0 && t - m.chet > XAC_MS) { P.q.delete(u); P.vt.delete(u); doiDs(P, { bo: u }); }
    satBai(P, t);
    if (!P.trong.size) { if (!P.rong) P.rong = t; else if (t - P.rong > XOA_MS) PH.delete(bai); continue; }
    P.rong = 0;
    if ((P.doi && t - P.guiLuc >= GUI_MS) || t - P.guiLuc >= NHAC_MS) phat(P);
  }
}, 100).unref();

// Boss Sát thủ chung của bãi P: boss người trong bản chung đang cần (nhiệm vụ đúng bãi này) mà chưa có -> sinh (đủ satThu.hoiSinh giây từ lần
// chết); boss không còn ai cần quá satThu.boChung giây và BO_MS không ai đánh -> bỏ
function satBai(P, t) {
  const ST = SAT().ST.boss, CF = SAT().CF, can = new Set(), song = new Map();
  for (const tk of P.trong.keys()) { const id = NV_SAT.get(tk); if (id && ST[id] && (ST[id].bai | 0) === P.bai) can.add(id); }
  for (const m of P.q.values()) if (m.sat && m.mau > 0) song.set(m.sat, m);
  for (const id of can) {
    const m = song.get(id); if (m) { m.canLuc = t; continue; }
    if (t - (SAT_CHET.get(P.bai + ":" + id) || 0) < CF.hoiSinh * 1000) continue;
    const b = ST[id], he = Math.floor(Math.random() * 5), mau = Math.max(1, Math.round(DO.mauSat(b, he))), uid = ++P.seq;
    const x = { uid, tpl: b.tpl, lv: b.lv, he, mau, mauMax: mau, x: b.x, y: b.y, boss: 0, ta: 0, sat: id, dmg: new Map(), canLuc: t };
    P.q.set(uid, x); doiDs(P, { them: dongQ(x) }); P.hpDoi.add(uid);
  }
  for (const [id, m] of song) if (!can.has(id) && t - m.canLuc > CF.boChung * 1000 && t - (m.danhLuc || 0) > BO_MS) { P.q.delete(m.uid); P.vt.delete(m.uid); doiDs(P, { bo: m.uid }); }
}
// nhiệm vụ Boss Sát thủ đang nhận của tài khoản tk (api.js mỗi nhịp — h.satThu.nv; 0 = không có)
function nvSat(tk, id) { if (id > 0) NV_SAT.set(tk, id | 0); else NV_SAT.delete(tk); }

// con quái chết (máu chung về 0): thưởng chờ nhịp sau cho từng người có đánh (người nhiều nhất nhận trọn)
function chet(P, m) {
  m.mau = 0; m.chet = Date.now(); P.doi = true;
  const v = P.vt.get(m.uid), x = v ? v[0] : m.x, y = v ? v[1] : m.y;
  let tong = 0, top = null, max = -1;
  for (const [tk, d] of m.dmg) { tong += d; if (d > max) { max = d; top = tk; } }
  const r = [P.bai, m.tpl, m.lv, m.sat ? 3 : m.boss ? 1 : m.ta ? 2 : 0, m.he, Math.round(x), Math.round(y)];
  if (m.sat) SAT_CHET.set(P.bai + ":" + m.sat, m.chet);
  const doiTop = top ? (require("./to-doi.js").thanhVien(top) || { tv: [] }).tv : [];
  // Phân Thân (anh 05/11): ai mà quá nửa sát thương của họ là của phân thân -> phần của họ coi như phân thân giết: kinh nghiệm, không tiền / đồ (cả bảng
  // Boss Sát thủ — soát 05/11: trước chỉ xét người đứng đầu)
  const laPt = (tk, d) => !!m.dmgPt && (m.dmgPt.get(tk) || 0) * 2 > d;
  // anh 18/11 — nguồn sự kiện (nguon-su-kien.js satThu): Boss Sát thủ — số người CÙNG ĐỘI được tính hạ boss (có nhiệm vụ đúng boss này + có đánh), tính cả mình
  const duocSat = m.sat ? new Set([...m.dmg].filter(([tk, d]) => d > 0 && NV_SAT.get(tk) === m.sat).map(([tk]) => tk)) : null;
  const soDoiSat = (tk) => { if (!duocSat || !duocSat.has(tk)) return 1; const d = require("./to-doi.js").thanhVien(tk); return d ? d.tv.filter((x) => duocSat.has(x)).length || 1 : 1; };
  for (const [tk, d] of m.dmg) {
    if (!(d > 0) || (!m.sat && tk !== top && doiTop.includes(tk))) continue; // cùng đội người nhận trọn: nhận phần chia đội thay phần sát thương (Boss Sát thủ: ai có nhiệm vụ cũng phải có phần riêng)
    const L = CHO.get(tk) || []; L.push({ r, he: tk === top ? 1 : d / tong, top: tk === top, ...(laPt(tk, d) ? { pt: 1 } : {}), ...(m.sat ? { ds: soDoiSat(tk) } : {}) }); if (L.length > 400) L.shift(); CHO.set(tk, L);
  }
}
// sát thương của tk ở bãi (kênh tức thời "qcd" / nhịp b.qcd): ack số tin, trừ máu theo hạn mức stGiay, ghi người vừa đánh (chủ bãi chọn mục tiêu)
const QT_ = (tk) => { try { return require("./bao-mat.js").qtMo(tk); } catch { return false; } }; // quản trị đã mở khóa an toàn: bỏ hạn mức sát thương / giây (anh 18/11 — "Một đòn chết" của công cụ thử)
function danh(tk, bai, tin, h) {
  const P = PH.get(+bai); if (!P || !P.trong.has(tk) || !tin || typeof tin !== "object") return;
  if (!h) return;
  const s = Math.floor(+tin.s || 0); if (s > (P.ack.get(tk) || 0)) { P.ack.set(tk, s); P.doi = true; }
  const t = Date.now(), H = P.han.get(tk) || { han: ST_GIAY * 3, luc: t };
  H.han = Math.min(ST_GIAY * 3, H.han + ((t - H.luc) / 1000) * ST_GIAY); H.luc = t; P.han.set(tk, H);
  const qt = QT_(tk); if (qt) H.han = Infinity;
  let coChet = false;
  // Attack intent only: the server validates actor, learned skill, target and
  // range, then rolls hit and damage from the character sheet/equipment data.
  // Legacy client-reported damage (d/dp) is intentionally not accepted.
  const actor = require("./the-gioi.js").dangChoi(tk);
  const F = fightState(tk, h, actor); tickFight(F, t);
  const paidSkills = new Set(); // one cast can hit several mobs in the same intent batch
  for (const r of Array.isArray(tin.a) ? tin.a.slice(0, 64) : []) {
    if (!h || !actor || actor.zone !== +bai || F.dead || !Array.isArray(r)) continue;
    const m = P.q.get(r[0] | 0); let skill = r[1] | 0; const x = +r[3], y = +r[4];
    if (!m || m.mau <= 0 || !Number.isFinite(x) || !Number.isFinite(y) || Math.hypot(x - actor.x, y - actor.y) > 180) continue;
    const pos = P.vt.get(m.uid) || [m.x, m.y], range = skill ? skillRange(h, skill) : 75;
    if (Math.hypot(actor.x - pos[0], actor.y - pos[1]) > range + 40) continue;
    const rootId = skill && ((h.skills || {})[skill] > 0 ? skill : SKILL_PARENT.get(skill)) || skill;
    const sk = SKDB[rootId], attack = SKDB[skill] || sk, learned = skill && ((h.skills || {})[rootId] | 0);
    if (skill && (!sk || !attack || !learned || !(attack.target && attack.target.enemy) || !((VCSK[skill] || VCSK[rootId])))) continue;
    let cost = 0;
    if (skill && sk.cost && sk.cost.type === 0) {
      const ar = sk.lv && sk.lv.skill_cost_v, lv = Math.max(1, capSkill(h, rootId, sk));
      const row = ar && ar[Math.min(ar.length, lv) - 1]; cost = row ? +row[0] || 0 : +sk.cost.v || 0;
    }
    const paidKey = skill ? rootId : 0;
    if (skill && !paidSkills.has(paidKey) && F.mp < cost) skill = 0;
    const rate = Math.max(120, (((skill && (VCSK[skill] || VCSK[rootId]) || {}).wait) || 5) * 1000 / 18), ckey = m.uid + ":" + skill;
    if (t - (F.hitAt.get(ckey) || 0) < rate) continue;
    F.hitAt.set(ckey, t);
    if (skill && cost && !paidSkills.has(paidKey)) { F.mp = Math.max(0, F.mp - cost); paidSkills.add(paidKey); }
    if (skill && cost) { const rs0 = { hp: Math.floor(F.hp * 100 / F.C.hpMax), mp: Math.floor(F.mp * 100 / F.C.mpMax) }; require("./the-gioi.js").capNhatTaiNguyen(tk, rs0.hp, rs0.mp); WS.guiTk(tk, { t: "qcp", ...rs0 }); }
    const kqSat = tinhSatThuong(h, skill, r[2], m, actor, rootId); if (!kqSat) continue;
    if (kqSat.poison) addQuaiDoc(m, tk, kqSat.poison, t, skill);
    const nhan = Math.min(kqSat.damage, H.han, m.mau);
    if (!(nhan > 0)) continue;
    H.han -= nhan; m.mau -= nhan; m.dmg.set(tk, (m.dmg.get(tk) || 0) + nhan); m.danhLuc = t;
    P.dan.set(m.uid, P.trong.get(tk)); P.hpDoi.add(m.uid); P.doi = true;
    const rs = { hp: Math.floor(F.hp * 100 / F.C.hpMax), mp: Math.floor(F.mp * 100 / F.C.mpMax) };
    require("./the-gioi.js").capNhatTaiNguyen(tk, rs.hp, rs.mp);
    WS.guiTk(tk, { t: "qcp", ...rs });
    WS.guiTk(tk, { t: "qck", r: [m.uid, nhan, Math.max(0, Math.ceil(m.mau)), m.mau <= 0, skill] });
    if (m.mau <= 0) { chet(P, m); coChet = true; }
  }
  if (coChet) phat(P); // có con chết: báo cả bãi ngay, không chờ lượt gửi 100 ms (anh 02/11 "lag và delay giữa 2 acc")
  const st = (Array.isArray(tin.st) ? tin.st.slice(0, 60) : []).filter((r) => Array.isArray(r) && P.q.has(r[0] | 0))
    .map((r) => [r[0] | 0, Math.max(0, Math.min(30000, r[1] | 0)), Math.max(0, Math.min(30000, r[2] | 0))]);
  if (st.length) for (const a of P.trong.keys()) if (a !== tk) WS.guiTk(a, { t: "qct", st });
}
function capNhatNguon(tk, h, hp, mp, zone) {
  const actor = require("./the-gioi.js").dangChoi(tk);
  if (!actor) return null;
  const currentZone = Number.isFinite(+zone) ? (+zone | 0) : actor.zone | 0;
  // Shared-map combat owns HP/MP while inside a shared hunting zone. Outside
  // those zones combat/rest is simulated by the normal client, so keep its
  // latest vitals here; otherwise FIGHT retains the old low/dead value and
  // the next shared-map visit starts with stale HP even after town recovery.
  if (!BAI.has(currentZone)) {
    const F = FIGHT.get(tk);
    if (F && F.name === h.name) {
      if (Number.isFinite(+hp)) {
        const pct = Math.max(0, Math.min(100, +hp));
        F.hp = F.C.hpMax * pct / 100;
        F.dead = pct <= 0;
      }
      if (Number.isFinite(+mp)) F.mp = F.C.mpMax * Math.max(0, Math.min(100, +mp)) / 100;
      F.h = h;
    }
    return null;
  }
  const F = fightState(tk, h, actor);
  if (!F.initialized) {
    if (Number.isFinite(+hp)) F.hp = F.C.hpMax * Math.max(0, Math.min(100, +hp)) / 100;
    if (Number.isFinite(+mp)) F.mp = F.C.mpMax * Math.max(0, Math.min(100, +mp)) / 100;
    F.initialized = true;
  }
  // The client can report a positive value only after the server already
  // marked this character dead (the existing revive flow creates a new actor
  // pulse). Cap that transition to the normal revive percentage.
  if (F.dead && !(h.uyThac && h.uyThac.chay) && Number.isFinite(+hp) && +hp > 0) {
    // A positive vitals pulse after death is the new-map respawn state. The
    // client now returns directly to town at full HP/MP, so accept that value.
    F.hp = F.C.hpMax * Math.max(0, Math.min(100, +hp)) / 100;
    F.mp = F.C.mpMax * Math.max(0, Math.min(100, Number.isFinite(+mp) ? +mp : 0)) / 100;
    F.dead = false;
  }
  tickFight(F, Date.now());
  return taiNguyen(tk, h);
}
function uyThacDanh(tk, h) {
  const U = h && h.uyThac, zone = U && (U.bai | 0);
  if (!h || !U || !U.chay || !U.on || !bat(zone)) return false;
  const Z = N.ZONES.get(zone); if (!Z || !["chính", "phụ"].includes(Z.kind)) return false;
  const TG = require("./the-gioi.js");
  if (!TG.dangChoi(tk) && U.actor) TG.uyThacKhoiPhuc(tk, U.actor);
  const actor = TG.dangChoi(tk); if (!actor || actor.zone !== zone) return false;
  const P = phong(zone); P.trong.set(tk, h.name); P.song.set(tk, Date.now());
  const selected = uyThacSkills(h, actor); actor.vs = selected.vs;
  if (U.actor) {
    U.actor.oChieu = { trai: (h.oChieu || {}).trai | 0, phai: (h.oChieu || {}).phai | 0 };
    U.actor.danh = { ...((h.auto || {}).danh || {}) };
    U.actor.vs = selected.vs.map((v) => [...v]);
  }
  const F = fightState(tk, h, actor); tickFight(F, Date.now());
  if (F.dead || U.dead) {
    const last = actor.tr && actor.tr[actor.tr.length - 1];
    if (!last || last[4] !== "die") TG.uyThacDat(tk, actor.x, actor.y, "die", null, F.hit || 0);
    return true;
  }
  tuUongUyThac(F, tk);
  if (!P.q.size) sinhServer(P, Date.now());
  const s = AUTO.get(tk) || { at: Date.now(), hit: 0, target: 0 };
  const t = Date.now(), dt = Math.min(0.25, Math.max(0, (t - s.at) / 1000)); s.at = t;
  const mobs = [...P.q.values()].filter((m) => m.mau > 0);
  let m = mobs.find((x) => x.uid === s.target) || null;
  if (!m) m = mobs.sort((a, b) => Math.hypot(a.x - actor.x, a.y - actor.y) - Math.hypot(b.x - actor.x, b.y - actor.y))[0];
  // An active shared-map delegation is fully owned here, including when the
  // mob list is empty; never fall back to the legacy offline simulator.
  if (!m) { AUTO.set(tk, s); TG.uyThacDat(tk, actor.x, actor.y, "stand", null, s.hit, undefined, undefined, selected.vs); return true; }
  s.target = m.uid;
  const d = Math.hypot(m.x - actor.x, m.y - actor.y);
  let id = selected.id, lv = id ? selected.level : 0;
  const chosen = id && SKDB[id];
  if (chosen && chosen.cost && chosen.cost.type === 0) {
    const costs = chosen.lv && chosen.lv.skill_cost_v, row = costs && costs[Math.min(costs.length, capSkill(h, id, chosen)) - 1];
    if (F.mp < (row ? +row[0] || 0 : +chosen.cost.v || 0)) { id = 0; lv = 0; }
  }
  const range = id ? skillRange(h, id) : 75;
  let x = actor.x, y = actor.y, act = "stand";
  if (d > range) { const step = Math.min(d - range + 8, 120 * dt); if (d > 0) { x += (m.x - x) / d * step; y += (m.y - y) / d * step; } act = "run"; }
  else if (t - (s.lastHit || 0) >= Math.max(500, ((VCSK[id] || {}).wait || 5) * 1000 / 18)) {
    act = "attack"; s.lastHit = t; s.hit++;
    TG.uyThacDat(tk, x, y, act, { x: m.x, y: m.y }, s.hit, id, lv, selected.vs);
    danh(tk, zone, { s: 0, a: [[m.uid, id, lv, Math.round(x), Math.round(y)]] }, h);
    const got = nhanThuong(h, tk, tk + "|" + ((U.actor && U.actor.oNv) | 0), false);
    if (got) U.kq = { ...(U.kq || {}), quai: (U.kq && U.kq.quai || 0) + (got.n | 0), kn: (U.kq && U.kq.kn || 0) + (got.kn | 0), tien: (U.kq && U.kq.tien || 0) + (got.tien | 0) };
  }
  if (act !== "attack") TG.uyThacDat(tk, x, y, act, { x: m.x, y: m.y }, s.hit, undefined, undefined, selected.vs);
  U.lan = t; AUTO.set(tk, s); return true;
}
const songKn = (kn) => { kn.qcLuc = Date.now(); };
// vào bãi / nối lại kênh (ws.js "vao" — kn.chung): bản quái chung thì vào phòng ngay (nối lại kênh cũng không rơi khỏi phòng), bản riêng thì ra
WS.nhan("vao", (kn) => {
  kn.qc = kn.chung && bat(kn.zone) ? kn.zone : -1;
  if (kn.qc < 0) return;
  songKn(kn);
  const P = PH.get(kn.zone); if (P) P.daSpec.delete(kn.ten);
});
// tin.s = số tin sát thương trình duyệt đã đếm: tải lại trang thì đếm lại từ 1 -> hạ số đã nhận xuống (giữ số cũ thì tin mới bị coi như đã nhận).
// Trang cũ chưa F5 (kn.moi false — không biết bản riêng / chung): vẫn vào phòng như bản thử 02/11, không thì bãi chính không có quái
WS.nhan("qcVao", (kn, tin) => {
  if (!bat(kn.zone) || (kn.moi && !kn.chung)) return;
  if (!kn.moi) kn.chung = 1;
  kn.qc = kn.zone; songKn(kn);
  const P = PH.get(kn.zone); if (!P) return;
  P.daSpec.delete(kn.ten); // lần gửi tới kèm đủ danh sách
  if (Number.isFinite(+tin.s)) P.ack.set(kn.ten, Math.min(P.ack.get(kn.ten) || 0, Math.max(0, Math.floor(+tin.s))));
});
WS.nhan("qcAn", (kn, tin) => { if (kn.qc !== kn.zone) return; songKn(kn); const P = PH.get(kn.zone); if (!P) return; if (tin.an) P.an.add(kn.ten); else P.an.delete(kn.ten); });
WS.nhan("qcd", (kn, tin) => { if (kn.qc === kn.zone) { songKn(kn); danh(kn.ten, kn.zone, tin); } });
// chủ bãi sinh quái: kiểm mẫu thuộc bãi (thủ lĩnh = mẫu trùm bãi), cấp quanh mốc bãi, máu trong khoảng; mỗi lúc 1 thủ lĩnh / 1 tinh anh; tổng ≤ số quái + 2
// Legacy qcSinh packets are deliberately ignored: a browser cannot create or
// choose the stats/position of a shared monster anymore.
// chủ bãi báo vị trí + mục tiêu + số đòn đã vung (anh 02/11: máy khác vẽ theo — nội suy như người chơi khác) -> giữ (người vào sau nhận trong
// danh sách đủ) + chuyển ngay cho người khác trong bãi, kèm ts = đồng hồ máy chủ bãi lúc báo (ms)
// Legacy qch client movement packets are ignored; server AI is the sole source
// of monster target and position updates.
// chủ bãi (bản đồ dựng nguyên — Phong Lăng Độ): con ở quá xa mọi người trong bãi -> bỏ (chủ bãi sinh lại quanh người — như World.boQuaiXa bản
// riêng); con đang có người đánh (trong BO_MS) / thủ lĩnh / tinh anh thì giữ
WS.nhan("qcBo", (kn, tin) => {
  const P = PH.get(kn.zone); if (!P || P.chu !== kn.ten || !Array.isArray(tin.u)) return;
  songKn(kn);
  const t = Date.now();
  for (const u of tin.u.slice(0, 100)) {
    const m = P.q.get(u | 0);
    if (!m || m.mau <= 0 || m.boss || m.ta || m.sat || t - (m.danhLuc || 0) < BO_MS) continue;
    P.q.delete(m.uid); P.vt.delete(m.uid); doiDs(P, { bo: m.uid });
  }
});

// thưởng các con quái chung đã chết mà tk có đánh (api.js nhịp): do.js gietQuai với ctx.chung (máy chủ đã xác nhận — không kiểm lại); món / tiền
// rơi kèm chỗ con chết (x, y, z) để trình duyệt vẽ; n = số con nhận trọn (ủy thác đo tốc độ giết — do.js uyThacDo)
function nhanThuong(h, tk, key, admin) {
  const L = CHO.get(tk); if (!h || !L || !L.length) return null;
  CHO.delete(tk);
  const out = { kn: 0, len: 0, n: 0, nBh: 0, nhan: [], roi: [], tin: [] }; // nBh: số con tính cống hiến bang hội (chỉ con mình nhận trọn — api.js BH.quai)
  for (const o of L) {
    const kq = DO.gietQuai(h, [o.r], { ten: tk, admin, key, chung: true, heSoKn: o.he, khongRoi: !o.top || !!o.pt, khongChia: !o.top, ...(o.pt ? { pt: 1 } : {}), ...(o.ds ? { doiSat: o.ds } : {}) }); // o.pt: phân thân giết — kinh nghiệm, không tiền / đồ
    out.kn += kq.kn; out.len += kq.len; if (o.top) out.n += kq.n;
    if (o.top) out.nBh += kq.nBh | 0; // bang hội đợt 2
    const [z, , , , , x, y] = o.r;
    for (const m of kq.nhan) out.nhan.push({ ...m, x, y, z });
    for (const [, g, gid] of kq.roi || []) out.roi.push({ g: gid, tien: g, x, y, z });
    if (kq.tin) out.tin.push(...kq.tin);
    if (kq.tui) out.tui = 1; // anh 18/11: Boss Sát thủ chung — Sát Thủ lệnh / rượu / Trung Dược đã vào túi -> nhịp gửi túi mới (api.js)
  }
  return out.kn || out.nhan.length || out.roi.length || out.tin.length ? out : null;
}

module.exports = { bat, danh, nhanThuong, nvSat, uyThacDanh, capNhatNguon, uongServer, BAI };
