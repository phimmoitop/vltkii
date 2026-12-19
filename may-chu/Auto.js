// Server-side delegated combat. This module owns only the worker loop; shared
// monster state, combat rolls and rewards stay in quai-chung.js / do.js.
"use strict";
const QC = require("./quai-chung.js");
const states = new Map();
function tick(tk, h) {
  const U = h && h.uyThac;
  if (!U || !U.on || !U.chay || !QC.BAI.has(U.bai | 0)) { states.delete(tk); return false; }
  try { return QC.uyThacDanh(tk, h) || QC.BAI.has(U.bai | 0); }
  catch (e) {
    console.error("Auto.js:", tk, h.name, e.message);
    // Keep shared-map delegation under server ownership even if one tick
    // fails; falling back would run the legacy offline combat simulator.
    return QC.BAI.has(U.bai | 0);
  }
}
module.exports = { tick, states };
