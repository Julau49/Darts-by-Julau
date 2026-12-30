/* =====================================================================
   DRILLS D'ENTRAÎNEMENT & CALCULS DE PRÉCISION (MM RÉELS)
===================================================================== */
import { DOUBLE_SEQ } from '../constants.js';
import { targetCenter } from '../boardGeometry.js';

export const DRILLS = [
  {
    id: 'bull',
    title: '🎯 Chasse à la Bulle',
    desc: 'Taux de réussite 25/50, écart moyen en mm, enveloppe 100 % et tendance de dérive.'
  },
  {
    id: 'sniper',
    title: '🔥 Sniper Cible',
    desc: 'Répétition sur une cible précise : réussite exacte, tenue de secteur, écart moyen et enveloppe.'
  },
  {
    id: 'free',
    title: '🧭 Mode Libre',
    desc: 'Échauffement libre : moyenne 3 flèches, meilleure volée, bonus, secteur favori et détail des volées.'
  },
  {
    id: 'doubles',
    title: '💎 Parcours Doubles',
    desc: 'Ordre aléatoire, 3 flèches par double (réussi ou non) : diagnostic intérieur/extérieur et détail.'
  },
  {
    id: 'random',
    title: '⚡ Schéma Aléatoire',
    desc: 'Nouvelle cible toutes les 3 flèches : réussite par type de zone (S/D/T/Bulle) et détail volée par volée.'
  }
];

export function groupQual(diam) {
  if (diam <= 40) return 'Ultra serré';
  if (diam <= 80) return 'Très serré';
  if (diam <= 130) return 'Serré';
  if (diam <= 200) return 'Moyen';
  return 'Large';
}

export function formatTendency(dx, dy, refName) {
  const dist = Math.hypot(dx, dy);
  if (dist < 8) return '🎯 Bien centré';
  const v = dy < -6 ? 'haut' : (dy > 6 ? 'bas' : '');
  const h = dx < -6 ? 'gauche' : (dx > 6 ? 'droite' : '');
  let arrow = '↔️';
  if (v === 'haut' && h === 'droite') arrow = '↗️';
  else if (v === 'haut' && h === 'gauche') arrow = '↖️';
  else if (v === 'bas' && h === 'droite') arrow = '↘️';
  else if (v === 'bas' && h === 'gauche') arrow = '↙️';
  else if (v === 'haut') arrow = '⬆️';
  else if (v === 'bas') arrow = '⬇️';
  else if (h === 'droite') arrow = '➡️';
  else if (h === 'gauche') arrow = '⬅️';
  const dir = v && h ? `${v}-${h}` : (v || h);
  return `${arrow} ${dir} (+${Math.round(dist)} mm${refName ? ' de ' + refName : ''})`;
}

export function getTrCurrentTarget(tr) {
  if (!tr) return 'NONE';
  if (tr.drillId === 'bull') return 'BULL';
  if (tr.drillId === 'sniper') return tr.sniperTarget;
  if (tr.drillId === 'doubles') {
    const seq = (Array.isArray(tr.doubleSeq) && tr.doubleSeq.length > 0) ? tr.doubleSeq : DOUBLE_SEQ;
    return seq[tr.doublesStep % seq.length];
  }
  if (tr.drillId === 'random') return tr.randSeq[Math.floor(tr.darts.length / 3) % tr.randSeq.length] || 'BULL';
  return 'NONE';
}

export function getActiveRefPoint(tr) {
  if (!tr || tr.drillId === 'free') return { x: 0, y: 0, hasRef: false };
  const c = targetCenter(getTrCurrentTarget(tr));
  return { x: c.x, y: c.y, hasRef: true };
}

export function evalTrHit(d, target, dist, drillId) {
  if (drillId === 'free') return { hit: d.mult === 3 || d.isBull, close: d.mult === 2 && !d.isBull };
  if (target === 'BULL') return { hit: dist <= 15.9, close: dist > 15.9 && dist <= 35 };
  if (target === 'B50') return { hit: dist <= 6.35, close: dist > 6.35 && dist <= 15.9 };
  const n = parseInt(target.slice(1), 10);
  const hit = target[0] === 'S' ? (d.val === n) : (d.val === n && d.mult === (target[0] === 'T' ? 3 : 2));
  const close = !hit && d.val === n;
  return { hit, close };
}

export function computeTrMetrics(tr) {
  const darts = tr ? tr.darts : [];
  const n = darts.length;
  const refLabel = !tr
    ? '—'
    : (tr.drillId === 'bull' ? 'Bulle (0, 0)' : (tr.drillId === 'sniper' ? tr.sniperTarget : ''));
  const totalPts = darts.reduce((s, d) => s + d.pts, 0);
  const avg3 = n > 0 ? ((totalPts / n) * 3).toFixed(1) : '0.0';
  const bulls50 = darts.filter((d) => d.val === 25 && d.mult === 2).length;
  const bulls25 = darts.filter((d) => d.val === 25 && d.mult === 1).length;
  const triples = darts.filter((d) => d.val > 0 && d.val !== 25 && d.mult === 3).length;
  const doubles = darts.filter((d) => d.val > 0 && d.val !== 25 && d.mult === 2).length;
  const misses = darts.filter((d) => d.val === 0).length;

  let bestVisit = 0;
  const visits = [];
  for (let i = 0; i < n; i += 3) {
    const chunk = darts.slice(i, i + 3);
    const vPts = chunk.reduce((s, d) => s + d.pts, 0);
    if (vPts > bestVisit) bestVisit = vPts;
    visits.push({
      idx: Math.floor(i / 3) + 1,
      target: chunk[0].target,
      darts: chunk,
      pts: vPts,
      hits: chunk.filter((d) => d.hit).length
    });
  }

  const sectorCounts = {};
  darts.forEach((d) => {
    if (d.val === 0) return;
    const k = d.val === 25 ? 'Bulle' : String(d.val);
    sectorCounts[k] = (sectorCounts[k] || 0) + 1;
  });
  let favSector = '—';
  let favCount = 0;
  Object.entries(sectorCounts).forEach(([k, c]) => {
    if (c > favCount) {
      favCount = c;
      favSector = k;
    }
  });

  const doubleStepsMap = new Map();
  let dblInside = 0;
  let dblOutside = 0;
  let dblOther = 0;
  if (tr && tr.drillId === 'doubles') {
    darts.forEach((d) => {
      const stKey = d.prevDoublesStep || 0;
      if (!doubleStepsMap.has(stKey)) {
        doubleStepsMap.set(stKey, { step: stKey, target: d.target, darts: [], validated: false });
      }
      const st = doubleStepsMap.get(stKey);
      st.darts.push(d);
      if (d.hit) {
        st.validated = true;
      } else if (d.target === 'B50') {
        if (d.val === 25) dblInside++;
        else if (d.val === 0) dblOutside++;
        else dblOther++;
      } else {
        const tNum = parseInt(d.target.slice(1), 10);
        const r = Math.hypot(d.x, d.y);
        if (r > 170 || d.val === 0) dblOutside++;
        else if (d.val === tNum) dblInside++;
        else dblOther++;
      }
    });
  }

  const doubleSteps = Array.from(doubleStepsMap.values());
  const validatedDoubles = doubleSteps.filter((s) => s.validated).length;
  const dartsOnValidated = doubleSteps.filter((s) => s.validated).reduce((acc, s) => {
    const hitIdx = s.darts.findIndex((d) => d.hit);
    return acc + (hitIdx >= 0 ? hitIdx + 1 : s.darts.length);
  }, 0);
  const avgDartsPerDouble = validatedDoubles > 0 ? (dartsOnValidated / validatedDoubles).toFixed(1) : '—';

  const zoneCats = {
    S: { label: 'Simples (S)', total: 0, hits: 0 },
    D: { label: 'Doubles (D)', total: 0, hits: 0 },
    T: { label: 'Triples (T)', total: 0, hits: 0 },
    B: { label: 'Bulles (25/50)', total: 0, hits: 0 }
  };
  if (tr && tr.drillId === 'random') {
    darts.forEach((d) => {
      const t = d.target || '';
      const k = (t === 'BULL' || t === 'B50') ? 'B' : (t[0] === 'T' ? 'T' : (t[0] === 'D' ? 'D' : 'S'));
      zoneCats[k].total += 1;
      if (d.hit) zoneCats[k].hits += 1;
    });
  }

  if (n === 0) {
    return {
      n: 0, totalPts: 0, avg3: '0.0', bestVisit: 0, visits: [],
      triples: 0, doubles: 0, bulls50: 0, bulls25: 0, misses: 0,
      favSector: '—', favCount: 0, hitRate: null, hits: 0, closeCount: 0, sectorHits: 0, bestStreak: 0,
      meanDist: null, missMeanDist: null, rMax: null, diam: null, gQual: '—',
      refX: 0, refY: 0, refLabel, biasX: 0, biasY: 0, tendency: '—',
      doubleSteps: [], validatedDoubles: 0, avgDartsPerDouble: '—', dblInside: 0, dblOutside: 0, dblOther: 0,
      zoneCats, visitsWithHit: 0
    };
  }

  const hits = darts.filter((d) => d.hit).length;
  const hitRate = Math.round((hits / n) * 100);
  const closeCount = darts.filter((d) => d.close).length;

  let bestStreak = 0;
  let curStreak = 0;
  darts.forEach((d) => {
    if (d.hit) {
      curStreak++;
      if (curStreak > bestStreak) bestStreak = curStreak;
    } else {
      curStreak = 0;
    }
  });

  const sniperNum = (tr && tr.drillId === 'sniper') ? parseInt(tr.sniperTarget.slice(1), 10) : 0;
  const sectorHits = sniperNum > 0 ? darts.filter((d) => d.val === sniperNum).length : 0;

  const meanDist = Math.round(darts.reduce((s, d) => s + d.dist, 0) / n);
  const missedDarts = darts.filter((d) => !d.hit);
  const missMeanDist = missedDarts.length > 0
    ? Math.round(missedDarts.reduce((s, d) => s + d.dist, 0) / missedDarts.length)
    : 0;

  const biasX = darts.reduce((s, d) => s + d.dx, 0) / n;
  const biasY = darts.reduce((s, d) => s + d.dy, 0) / n;
  const rMax = Math.max(...darts.map((d) => d.dist));
  const diam = Math.round(2 * rMax);
  const gQual = groupQual(diam);
  const refPt = (tr.drillId === 'bull' || tr.drillId === 'sniper')
    ? targetCenter(tr.drillId === 'bull' ? 'BULL' : tr.sniperTarget)
    : { x: 0, y: 0 };
  const tendency = formatTendency(biasX, biasY, refLabel);
  const visitsWithHit = visits.filter((v) => v.hits > 0).length;

  return {
    n, totalPts, avg3, bestVisit, visits,
    triples, doubles, bulls50, bulls25, misses,
    favSector, favCount, hitRate, hits, closeCount, sectorHits, bestStreak,
    meanDist, missMeanDist, rMax, diam, gQual,
    refX: refPt.x, refY: refPt.y, refLabel, biasX, biasY, tendency,
    doubleSteps, validatedDoubles, avgDartsPerDouble, dblInside, dblOutside, dblOther,
    zoneCats, visitsWithHit
  };
}
