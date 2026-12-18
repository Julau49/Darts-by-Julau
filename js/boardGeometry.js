/* =====================================================================
   GÉOMÉTRIE DE CIBLE STANDARD (1 UNITÉ SVG = 1 MM RÉEL)
===================================================================== */
import { BOARD_ORDER } from './constants.js';

export function polar(r, deg) {
  const rad = (deg - 90) * Math.PI / 180;
  return { x: r * Math.cos(rad), y: r * Math.sin(rad) };
}

export function sectorPath(r1, r2, a0, a1) {
  const p1 = polar(r2, a0);
  const p2 = polar(r2, a1);
  const p3 = polar(r1, a1);
  const p4 = polar(r1, a0);
  return `M${p1.x.toFixed(1)} ${p1.y.toFixed(1)}A${r2} ${r2} 0 0 1 ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}L${p3.x.toFixed(1)} ${p3.y.toFixed(1)}A${r1} ${r1} 0 0 0 ${p4.x.toFixed(1)} ${p4.y.toFixed(1)}Z`;
}

export function targetCenter(t) {
  if (!t || t === 'NONE' || t === 'BULL' || t === 'B50') return { x: 0, y: 0 };
  const mult = t[0];
  const num = parseInt(t.slice(1), 10);
  const idx = BOARD_ORDER.indexOf(num);
  const r = mult === 'T' ? 103.0 : (mult === 'D' ? 166.0 : 118.0);
  return polar(r, idx >= 0 ? idx * 18 : 0);
}

export function coordsToDart(x, y) {
  const r = Math.hypot(x, y);
  if (r <= 6.35) return { val: 25, mult: 2, pts: 50, label: 'B50', isBull: true };
  if (r <= 15.9) return { val: 25, mult: 1, pts: 25, label: 'B25', isBull: true };
  if (r > 170) return { val: 0, mult: 1, pts: 0, label: '0', isBull: false };
  let deg = (Math.atan2(y, x) * 180 / Math.PI) + 90;
  if (deg < 0) deg += 360;
  const val = BOARD_ORDER[Math.floor(((deg + 9) % 360) / 18)];
  let mult = 1;
  if (r >= 99 && r <= 107) mult = 3;
  else if (r >= 162 && r <= 170) mult = 2;
  return {
    val,
    mult,
    pts: val * mult,
    label: (mult === 3 ? 'T' : (mult === 2 ? 'D' : 'S')) + val,
    isBull: false
  };
}
