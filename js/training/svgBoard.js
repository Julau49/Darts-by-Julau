/* =====================================================================
   RENDU SVG DE LA CIBLE INTERACTIVE (1 UNITÉ = 1 MM)
===================================================================== */
import { BOARD_ORDER } from '../constants.js';
import { polar, sectorPath, targetCenter } from '../boardGeometry.js';

function buildTargetHighlightSvg(t, withCrosshair) {
  let s = '';
  if (!t || t === 'NONE') return s;
  if (t === 'BULL' || t === 'B50') {
    const rad = t === 'B50' ? 9.5 : 18.5;
    s += `<circle cx="0" cy="0" r="${rad}" fill="rgba(34,211,238,${withCrosshair ? 0.24 : 0.18})" stroke="#22d3ee" stroke-width="${withCrosshair ? 2.5 : 1.6}"/>`;
  } else {
    const m = t[0];
    const n = parseInt(t.slice(1), 10);
    const idx = BOARD_ORDER.indexOf(n);
    if (idx >= 0) {
      const a0 = idx * 18 - 9;
      const a1 = idx * 18 + 9;
      const dPath = m === 'T'
        ? sectorPath(99, 107, a0, a1)
        : (m === 'D' ? sectorPath(162, 170, a0, a1) : sectorPath(15.9, 170, a0, a1));
      s += `<path d="${dPath}" fill="rgba(34,211,238,${withCrosshair ? 0.34 : 0.22})" stroke="#22d3ee" stroke-width="${withCrosshair ? 2.5 : 1.6}"/>`;
    }
  }
  if (withCrosshair) {
    const tc = targetCenter(t);
    s += `<circle cx="${tc.x.toFixed(1)}" cy="${tc.y.toFixed(1)}" r="5" fill="none" stroke="#22d3ee" stroke-width="2"/>`;
    s += `<line x1="${(tc.x - 11).toFixed(1)}" y1="${tc.y.toFixed(1)}" x2="${(tc.x + 11).toFixed(1)}" y2="${tc.y.toFixed(1)}" stroke="#22d3ee" stroke-width="1.6"/>`;
    s += `<line x1="${tc.x.toFixed(1)}" y1="${(tc.y - 11).toFixed(1)}" x2="${tc.x.toFixed(1)}" y2="${(tc.y + 11).toFixed(1)}" stroke="#22d3ee" stroke-width="1.6"/>`;
  }
  return s;
}

export function buildBoardSvg(target, dots, overlay, ret, numbered, freeMode) {
  let s = '<circle cx="0" cy="0" r="215" fill="#0b0f18" stroke="#283347" stroke-width="3"/>';
  for (let i = 0; i < 20; i++) {
    const a0 = i * 18 - 9;
    const a1 = i * 18 + 9;
    const sf = i % 2 === 0 ? '#141923' : '#e9dfc8';
    const rf = i % 2 === 0 ? '#dc2626' : '#16a34a';
    s += `<path d="${sectorPath(15.9, 99, a0, a1)}" fill="${sf}" stroke="#334155" stroke-width="0.8"/>`;
    s += `<path d="${sectorPath(99, 107, a0, a1)}" fill="${rf}" stroke="#334155" stroke-width="0.8"/>`;
    s += `<path d="${sectorPath(107, 162, a0, a1)}" fill="${sf}" stroke="#334155" stroke-width="0.8"/>`;
    s += `<path d="${sectorPath(162, 170, a0, a1)}" fill="${rf}" stroke="#334155" stroke-width="0.8"/>`;
    const np = polar(192, i * 18);
    s += `<text x="${np.x.toFixed(1)}" y="${np.y.toFixed(1)}" fill="#e2e8f0" font-size="17" font-weight="800" text-anchor="middle" dominant-baseline="central">${BOARD_ORDER[i]}</text>`;
  }
  s += '<circle cx="0" cy="0" r="15.9" fill="#16a34a" stroke="#64748b" stroke-width="1"/>';
  s += '<circle cx="0" cy="0" r="6.35" fill="#dc2626" stroke="#94a3b8" stroke-width="1"/>';

  if (Array.isArray(target)) {
    [...new Set(target)].forEach((t) => { s += buildTargetHighlightSvg(t, false); });
  } else if (target && target !== 'NONE') {
    s += buildTargetHighlightSvg(target, true);
  }

  if (overlay && overlay.rMax !== null && overlay.rMax > 0) {
    s += `<circle cx="${overlay.cx.toFixed(1)}" cy="${overlay.cy.toFixed(1)}" r="${overlay.rMax.toFixed(1)}" fill="rgba(16,185,129,0.10)" stroke="#10b981" stroke-width="2.4"/>`;
    if (overlay.dMoy && overlay.dMoy > 0) {
      s += `<circle cx="${overlay.cx.toFixed(1)}" cy="${overlay.cy.toFixed(1)}" r="${overlay.dMoy.toFixed(1)}" fill="none" stroke="#f59e0b" stroke-width="1.8" stroke-dasharray="5 4"/>`;
    }
  }

  dots.forEach((d, i) => {
    let fill = d.hit ? '#10b981' : (d.close ? '#f59e0b' : '#ef4444');
    if (freeMode) {
      fill = d.val === 0 ? '#ef4444' : (d.isBull || d.mult === 3 ? '#10b981' : (d.mult === 2 ? '#f59e0b' : '#22d3ee'));
    }
    const rad = numbered ? 7.5 : 5;
    s += `<circle cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}" r="${rad}" fill="${fill}" stroke="#fff" stroke-width="1.3"/>`;
    if (numbered) {
      s += `<text x="${d.x.toFixed(1)}" y="${d.y.toFixed(1)}" fill="#fff" font-size="8.5" font-weight="900" text-anchor="middle" dominant-baseline="central">${i + 1}</text>`;
    }
  });

  if (ret && ret.active) {
    s += `<circle cx="${ret.x.toFixed(1)}" cy="${ret.y.toFixed(1)}" r="13" fill="none" stroke="#22d3ee" stroke-width="2"/>`;
    s += `<line x1="${(ret.x - 17).toFixed(1)}" y1="${ret.y.toFixed(1)}" x2="${(ret.x + 17).toFixed(1)}" y2="${ret.y.toFixed(1)}" stroke="#22d3ee" stroke-width="1.3"/>`;
    s += `<line x1="${ret.x.toFixed(1)}" y1="${(ret.y - 17).toFixed(1)}" x2="${ret.x.toFixed(1)}" y2="${(ret.y + 17).toFixed(1)}" stroke="#22d3ee" stroke-width="1.3"/>`;
    s += `<circle cx="${ret.x.toFixed(1)}" cy="${ret.y.toFixed(1)}" r="2.2" fill="#fff"/>`;
  }
  return s;
}

export function buildMinigolfTargetSvg(hole) {
  let s = '<circle cx="0" cy="0" r="215" fill="#0b0f18" stroke="#283347" stroke-width="3"/>';
  for (let i = 0; i < 20; i++) {
    const a0 = i * 18 - 9;
    const a1 = i * 18 + 9;
    const sf = i % 2 === 0 ? '#141923' : '#e9dfc8';
    const rf = i % 2 === 0 ? '#dc2626' : '#16a34a';
    s += `<path d="${sectorPath(15.9, 99, a0, a1)}" fill="${sf}" stroke="#334155" stroke-width="0.8"/>`;
    s += `<path d="${sectorPath(99, 107, a0, a1)}" fill="${rf}" stroke="#334155" stroke-width="0.8"/>`;
    s += `<path d="${sectorPath(107, 162, a0, a1)}" fill="${sf}" stroke="#334155" stroke-width="0.8"/>`;
    s += `<path d="${sectorPath(162, 170, a0, a1)}" fill="${rf}" stroke="#334155" stroke-width="0.8"/>`;
  }
  s += '<circle cx="0" cy="0" r="15.9" fill="#16a34a" stroke="#64748b" stroke-width="1"/>';
  s += '<circle cx="0" cy="0" r="6.35" fill="#dc2626" stroke="#94a3b8" stroke-width="1"/>';

  const obs = hole && hole.obstacle ? hole.obstacle : null;
  const obsType = obs ? obs.type : null;
  const targetNum = hole ? hole.targetNum : 20;
  const origNum = hole ? hole.holeNum : targetNum;
  const targetIdx = BOARD_ORDER.indexOf(targetNum);
  const origIdx = BOARD_ORDER.indexOf(origNum);
  const waterSet = new Set(obsType === 'water' && Array.isArray(obs.waterSectors) ? obs.waterSectors : []);

  // Vent : contour pointillé gris sur le numéro d'origine
  if (obsType === 'wind' && origIdx >= 0 && origNum !== targetNum) {
    const a0 = origIdx * 18 - 9;
    const a1 = origIdx * 18 + 9;
    s += `<path d="${sectorPath(15.9, 170, a0, a1)}" fill="rgba(148,163,184,0.18)" stroke="#94a3b8" stroke-width="2" stroke-dasharray="6 4"/>`;
  }

  // Eau : 2 secteurs adjacents surlignés en bleu
  waterSet.forEach((wn) => {
    const wi = BOARD_ORDER.indexOf(wn);
    if (wi >= 0) {
      const a0 = wi * 18 - 9;
      const a1 = wi * 18 + 9;
      s += `<path d="${sectorPath(15.9, 170, a0, a1)}" fill="rgba(59,130,246,0.34)" stroke="#38bdf8" stroke-width="2.4"/>`;
    }
  });

  // Cible active du trou en vert
  if (targetIdx >= 0) {
    const a0 = targetIdx * 18 - 9;
    const a1 = targetIdx * 18 + 9;
    if (obsType === 'tunnel') {
      s += `<path d="${sectorPath(15.9, 99, a0, a1)}" fill="rgba(16,185,129,0.38)" stroke="#10b981" stroke-width="2.4"/>`;
      s += `<path d="${sectorPath(99, 107, a0, a1)}" fill="rgba(16,185,129,0.55)" stroke="#34d399" stroke-width="2.6"/>`;
      s += `<path d="${sectorPath(107, 162, a0, a1)}" fill="rgba(239,68,68,0.20)" stroke="#ef4444" stroke-width="1.4" stroke-dasharray="5 3"/>`;
      s += `<path d="${sectorPath(162, 170, a0, a1)}" fill="rgba(239,68,68,0.24)" stroke="#ef4444" stroke-width="1.4" stroke-dasharray="5 3"/>`;
    } else {
      s += `<path d="${sectorPath(15.9, 170, a0, a1)}" fill="rgba(16,185,129,0.32)" stroke="#10b981" stroke-width="2.6"/>`;
      s += `<path d="${sectorPath(99, 107, a0, a1)}" fill="rgba(52,211,153,0.30)" stroke="#34d399" stroke-width="1.4"/>`;
      s += `<path d="${sectorPath(162, 170, a0, a1)}" fill="rgba(52,211,153,0.38)" stroke="#6ee7b7" stroke-width="1.6"/>`;
    }
  }

  // La Rampe : Bulle 25/50 surlignée en or
  if (obsType === 'ramp') {
    s += '<circle cx="0" cy="0" r="16.5" fill="rgba(250,204,21,0.48)" stroke="#facc15" stroke-width="3"/>';
    s += '<circle cx="0" cy="0" r="22" fill="none" stroke="#fde047" stroke-width="1.5" stroke-dasharray="4 3"/>';
  }

  // Numéros sur l'anneau extérieur avec repère visuel net
  for (let i = 0; i < 20; i++) {
    const num = BOARD_ORDER[i];
    const np = polar(192, i * 18);
    const isTarget = num === targetNum;
    const isWater = waterSet.has(num);
    const isOrigWind = obsType === 'wind' && num === origNum && origNum !== targetNum;
    if (isTarget) {
      s += `<circle cx="${np.x.toFixed(1)}" cy="${np.y.toFixed(1)}" r="15" fill="#10b981" stroke="#6ee7b7" stroke-width="1.6"/>`;
    } else if (isWater) {
      s += `<circle cx="${np.x.toFixed(1)}" cy="${np.y.toFixed(1)}" r="14" fill="rgba(59,130,246,0.35)" stroke="#38bdf8" stroke-width="1.6"/>`;
    } else if (isOrigWind) {
      s += `<circle cx="${np.x.toFixed(1)}" cy="${np.y.toFixed(1)}" r="14" fill="rgba(148,163,184,0.22)" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="3 2"/>`;
    }
    const textFill = isTarget ? '#042318' : (isWater ? '#bae6fd' : (isOrigWind ? '#cbd5e1' : '#e2e8f0'));
    s += `<text x="${np.x.toFixed(1)}" y="${np.y.toFixed(1)}" fill="${textFill}" font-size="16.5" font-weight="900" text-anchor="middle" dominant-baseline="central">${num}</text>`;
  }

  return s;
}

export function buildBowlingTargetSvg(frameCfg) {
  let s = '<circle cx="0" cy="0" r="215" fill="#0b0f18" stroke="#283347" stroke-width="3"/>';
  for (let i = 0; i < 20; i++) {
    const a0 = i * 18 - 9;
    const a1 = i * 18 + 9;
    const sf = i % 2 === 0 ? '#141923' : '#e9dfc8';
    const rf = i % 2 === 0 ? '#dc2626' : '#16a34a';
    s += `<path d="${sectorPath(15.9, 99, a0, a1)}" fill="${sf}" stroke="#334155" stroke-width="0.8"/>`;
    s += `<path d="${sectorPath(99, 107, a0, a1)}" fill="${rf}" stroke="#334155" stroke-width="0.8"/>`;
    s += `<path d="${sectorPath(107, 162, a0, a1)}" fill="${sf}" stroke="#334155" stroke-width="0.8"/>`;
    s += `<path d="${sectorPath(162, 170, a0, a1)}" fill="${rf}" stroke="#334155" stroke-width="0.8"/>`;
  }
  s += '<circle cx="0" cy="0" r="15.9" fill="#16a34a" stroke="#64748b" stroke-width="1"/>';
  s += '<circle cx="0" cy="0" r="6.35" fill="#dc2626" stroke="#94a3b8" stroke-width="1"/>';

  const targetNum = frameCfg ? frameCfg.targetNum : 20;
  const targetIdx = BOARD_ORDER.indexOf(targetNum);
  const leftN = frameCfg && frameCfg.neighbors ? frameCfg.neighbors.left : BOARD_ORDER[(targetIdx + 19) % 20];
  const rightN = frameCfg && frameCfg.neighbors ? frameCfg.neighbors.right : BOARD_ORDER[(targetIdx + 1) % 20];
  const neighborSet = new Set([leftN, rightN]);

  // Secteurs voisins (2 quilles) en bleu clair
  neighborSet.forEach((nn) => {
    const ni = BOARD_ORDER.indexOf(nn);
    if (ni >= 0) {
      const a0 = ni * 18 - 9;
      const a1 = ni * 18 + 9;
      s += `<path d="${sectorPath(15.9, 170, a0, a1)}" fill="rgba(56,189,248,0.26)" stroke="#38bdf8" stroke-width="2"/>`;
    }
  });

  // Secteur principal du Frame : zones différenciées (4 / 6 / 8 / 10 quilles)
  if (targetIdx >= 0) {
    const a0 = targetIdx * 18 - 9;
    const a1 = targetIdx * 18 + 9;
    s += `<path d="${sectorPath(107, 162, a0, a1)}" fill="rgba(16,185,129,0.26)" stroke="#10b981" stroke-width="1.8"/>`;
    s += `<path d="${sectorPath(15.9, 99, a0, a1)}" fill="rgba(16,185,129,0.44)" stroke="#34d399" stroke-width="2.1"/>`;
    s += `<path d="${sectorPath(162, 170, a0, a1)}" fill="rgba(34,211,238,0.48)" stroke="#22d3ee" stroke-width="2.2"/>`;
    s += `<path d="${sectorPath(99, 107, a0, a1)}" fill="rgba(250,204,21,0.75)" stroke="#facc15" stroke-width="2.6"/>`;
  }

  // Bulle 25 (8 quilles) et Bulle 50 (Strike 10 quilles)
  s += '<circle cx="0" cy="0" r="15.9" fill="rgba(34,211,238,0.36)" stroke="#22d3ee" stroke-width="2"/>';
  s += '<circle cx="0" cy="0" r="7.2" fill="rgba(250,204,21,0.85)" stroke="#facc15" stroke-width="2.4"/>';

  // Numéros sur l'anneau extérieur
  for (let i = 0; i < 20; i++) {
    const num = BOARD_ORDER[i];
    const np = polar(192, i * 18);
    const isTarget = num === targetNum;
    const isNeighbor = neighborSet.has(num);
    if (isTarget) {
      s += `<circle cx="${np.x.toFixed(1)}" cy="${np.y.toFixed(1)}" r="15" fill="#10b981" stroke="#6ee7b7" stroke-width="1.6"/>`;
    } else if (isNeighbor) {
      s += `<circle cx="${np.x.toFixed(1)}" cy="${np.y.toFixed(1)}" r="13.5" fill="rgba(56,189,248,0.28)" stroke="#38bdf8" stroke-width="1.5"/>`;
    }
    const textFill = isTarget ? '#042318' : (isNeighbor ? '#bae6fd' : '#e2e8f0');
    s += `<text x="${np.x.toFixed(1)}" y="${np.y.toFixed(1)}" fill="${textFill}" font-size="16.5" font-weight="900" text-anchor="middle" dominant-baseline="central">${num}</text>`;
  }

  return s;
}

export function screenToSvg(svg, cx, cy, isTouch) {
  const pt = svg.createSVGPoint();
  pt.x = cx;
  pt.y = cy + (isTouch ? -42 : 0);
  const ctm = svg.getScreenCTM();
  const res = ctm ? pt.matrixTransform(ctm.inverse()) : { x: 0, y: 0 };
  return {
    x: Math.max(-225, Math.min(225, res.x)),
    y: Math.max(-225, Math.min(225, res.y))
  };
}
