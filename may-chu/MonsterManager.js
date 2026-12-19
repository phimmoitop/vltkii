"use strict";

// One server-owned spawn pool per zone. The pool is built eagerly from the
// same JMO walkability grid clients use, so coordinates never depend on which
// player happened to enter the map first.
class MonsterManager {
  constructor({ zones, maps, fullMaps, seed = 1 }) {
    this.zones = new Map();
    this.maps = { ...(maps.maps || {}), ...(fullMaps.maps || {}) };
    this.jmo = { ...(maps.jmo || {}), ...(fullMaps.jmo || {}) };
    for (const zone of zones) this.load(zone, seed);
  }
  load(zone, seed) {
    const meta = this.maps[zone.map], grid = this.jmo[zone.jmo || (meta && meta.jmo)];
    if (!meta || !grid || !grid.obs || !grid.gw || !grid.gh) {
      this.zones.set(zone.id, { points: [], next: 0 }); return;
    }
    const { gw, gh, cw, ch } = grid, n = gw * gh;
    const bits = Buffer.from(grid.obs, "base64"), free = new Uint8Array(n);
    for (let i = 0; i < n; i++) free[i] = (bits[i >> 3] >> (i & 7) & 1) ? 0 : 1;
    const comp = new Int32Array(n).fill(-1), sizes = [], queue = new Int32Array(n);
    for (let start = 0; start < n; start++) {
      if (!free[start] || comp[start] >= 0) continue;
      const c = sizes.length; let head = 0, tail = 0; queue[tail++] = start; comp[start] = c;
      while (head < tail) {
        const i = queue[head++], x = i % gw, y = (i / gw) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const X = x + dx, Y = y + dy;
          if (X < 0 || Y < 0 || X >= gw || Y >= gh) continue;
          const at = Y * gw + X;
          if (!free[at] || comp[at] >= 0 || (dx && dy && (!free[y * gw + X] || !free[Y * gw + x]))) continue;
          comp[at] = c; queue[tail++] = at;
        }
      }
      sizes.push(tail);
    }
    let keep = new Set([sizes.indexOf(Math.max(...sizes))]);
    if (Array.isArray(meta.giu) && meta.giu.length) {
      const wanted = new Set();
      for (const [px, py] of meta.giu) {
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
    const points = [];
    for (let i = 0; i < n; i++) if (free[i] && keep.has(comp[i])) points.push([((i % gw) + 0.5) * cw, (((i / gw) | 0) + 0.5) * ch]);
    // Shuffle deterministically by map id. Reboots preserve the same spawn
    // layout while each map gets a different ordering.
    let state = (seed ^ Math.imul(zone.id | 0, 0x9e3779b1)) >>> 0;
    const rand = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 0x100000000; };
    for (let i = points.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [points[i], points[j]] = [points[j], points[i]]; }
    this.zones.set(zone.id, { points, next: 0 });
  }
  point(zoneId, occupied = []) {
    const z = this.zones.get(+zoneId);
    if (!z || !z.points.length) return null;
    const dist = (a, b) => Math.hypot(a[0] - b.x, (a[1] - b.y) * 2);
    for (let n = 0; n < z.points.length; n++) {
      const p = z.points[z.next++ % z.points.length];
      if (!occupied.some((m) => m.mau > 0 && dist(p, m) < 90)) return [...p];
    }
    return null;
  }
}

module.exports = MonsterManager;
