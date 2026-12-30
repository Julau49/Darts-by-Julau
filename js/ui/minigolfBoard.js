/* =====================================================================
   INTERFACE MINI-GOLF : CARTE DU TROU, CLAVIER 5 BOUTONS, CIBLE SVG & SCORECARD
==================================================================== */
import { state } from '../state.js';
import {
  getCurrentMinigolfHole,
  canValidateMinigolfNow,
  formatParDiff
} from '../games/minigolf.js';
import { buildMinigolfTargetSvg } from '../training/svgBoard.js';
import { esc, openModal } from './feedback.js';
import { playSound } from '../audio.js';

function renderMinigolfArtSvg(hole) {
  const obsType = hole && hole.obstacle ? hole.obstacle.type : 'normal';
  if (obsType === 'water') {
    return `
      <svg class="mg-art-svg" viewBox="0 0 64 50" aria-hidden="true">
        <path d="M4 34 Q14 28 24 34 T44 34 T60 34 L60 48 L4 48 Z" fill="rgba(56,189,248,0.42)"/>
        <path d="M4 35 Q14 29 24 35 T44 35 T60 35" fill="none" stroke="#38bdf8" stroke-width="2.2"/>
        <circle cx="32" cy="18" r="8" fill="#10b981" stroke="#6ee7b7" stroke-width="1.5"/>
        <text x="32" y="18.5" fill="#042318" font-size="9" font-weight="900" text-anchor="middle" dominant-baseline="central">${hole.targetNum}</text>
      </svg>
    `;
  }
  if (obsType === 'ramp') {
    return `
      <svg class="mg-art-svg" viewBox="0 0 64 50" aria-hidden="true">
        <path d="M8 40 L34 22 L34 40 Z" fill="rgba(250,204,21,0.28)" stroke="#facc15" stroke-width="1.8"/>
        <circle cx="48" cy="16" r="10" fill="rgba(250,204,21,0.3)" stroke="#fde047" stroke-width="2"/>
        <circle cx="48" cy="16" r="4.5" fill="#ef4444"/>
      </svg>
    `;
  }
  if (obsType === 'tunnel') {
    return `
      <svg class="mg-art-svg" viewBox="0 0 64 50" aria-hidden="true">
        <path d="M10 42 L10 24 A22 20 0 0 1 54 24 L54 42 Z" fill="rgba(16,185,129,0.22)" stroke="#34d399" stroke-width="2"/>
        <path d="M21 42 L21 28 A11 11 0 0 1 43 28 L43 42 Z" fill="#080a0f" stroke="#10b981" stroke-width="1.8"/>
      </svg>
    `;
  }
  if (obsType === 'wind') {
    const isLeft = hole.obstacle.windDir === 'left';
    return `
      <svg class="mg-art-svg" viewBox="0 0 64 50" aria-hidden="true">
        <path d="M10 18 H46 C52 18 52 11 45 11" fill="none" stroke="#a5f3fc" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M12 29 H50 C55 29 55 36 48 36" fill="none" stroke="#38bdf8" stroke-width="2.2" stroke-linecap="round"/>
        <text x="32" y="43" fill="#bae6fd" font-size="11" font-weight="900" text-anchor="middle">${isLeft ? '← GAUCHE' : 'DROITE →'}</text>
      </svg>
    `;
  }
  if (obsType === 'sand') {
    return `
      <svg class="mg-art-svg" viewBox="0 0 64 50" aria-hidden="true">
        <ellipse cx="32" cy="34" rx="23" ry="10" fill="rgba(251,191,36,0.34)" stroke="#f59e0b" stroke-width="1.8"/>
        <circle cx="23" cy="33" r="1.5" fill="#fde68a"/>
        <circle cx="34" cy="36" r="1.5" fill="#fde68a"/>
        <circle cx="42" cy="32" r="1.5" fill="#fde68a"/>
        <line x1="32" y1="7" x2="32" y2="27" stroke="#e2e8f0" stroke-width="1.8"/>
        <polygon points="32,7 46,12 32,17" fill="#ef4444"/>
      </svg>
    `;
  }
  return `
    <svg class="mg-art-svg" viewBox="0 0 64 50" aria-hidden="true">
      <ellipse cx="32" cy="40" rx="20" ry="6" fill="rgba(16,185,129,0.28)" stroke="#10b981" stroke-width="1.5"/>
      <line x1="30" y1="8" x2="30" y2="39" stroke="#f8fafc" stroke-width="2" stroke-linecap="round"/>
      <polygon points="30,8 49,14 30,21" fill="#10b981"/>
      <circle cx="30" cy="40" r="3" fill="#042318" stroke="#6ee7b7" stroke-width="1.2"/>
    </svg>
  `;
}

export function renderMinigolfArena(g) {
  const slot = document.getElementById('minigolf-arena-slot');
  if (!slot) return;
  if (!g || g.mode !== 'minigolf') {
    slot.classList.add('hidden');
    slot.innerHTML = '';
    return;
  }

  const hole = getCurrentMinigolfHole(g);
  const p = g.players[g.activeIdx];
  if (!hole || !p) {
    slot.classList.add('hidden');
    return;
  }

  const obs = hole.obstacle;
  const darts = p.mgCurrentDarts || [];
  const waterPen = Number(p.mgWaterPenalties || 0);
  const provBase = darts.length > 0 ? darts[darts.length - 1].baseScore : null;
  const provTotal = provBase !== null ? (provBase + waterPen) : null;
  const dartIndexTxt = `Fléchette ${Math.min(3, darts.length + 1)}/3`;

  const cardTheme = obs ? `obs-${obs.type}` : 'is-clean';
  const targetBadge = (obs && obs.type === 'wind')
    ? `🎯 Visez <strong>${hole.targetNum}</strong> <span style="opacity:0.78;">(Trou ${hole.holeNum})</span>`
    : `🎯 Cible <strong>${hole.targetNum}</strong>`;

  const potBadge = g.minigolfScoring === 'skins'
    ? `<span class="mg-pot-badge">🏅 Enjeu : ${g.mgPot || 1} pt${(g.mgPot || 1) > 1 ? 's' : ''}</span>`
    : '';

  const obsBadge = obs
    ? `<span class="mg-obs-pill ${obs.badgeCls}">${obs.icon} ${esc(obs.label)}</span>`
    : '<span class="mg-obs-pill is-normal">⛳ Trou normal</span>';

  const ruleLine = obs
    ? esc(obs.shortDesc)
    : `Par 3 • ${g.minigolfScoring === 'skins' ? 'Meilleur score gagne la cagnotte' : 'Dernière fléchette retenue (Stop ou Encore)'}`;

  const provTxt = provTotal !== null
    ? ` • Provisoire : <strong>${provTotal} coup${provTotal > 1 ? 's' : ''}</strong>${waterPen > 0 ? ` <span style="color:#7dd3fc;">(flèche ${provBase} + ${waterPen}💧 pén.)</span>` : ''}`
    : (waterPen > 0 ? ` • <span style="color:#7dd3fc;">💧 +${waterPen} pénalité</span>` : '');

  let prevHoleBanner = '';
  const ev = g.mgLastHoleEvent;
  if (ev && g.activeIdx === (g.legStarterIdx || 0) && darts.length === 0) {
    const resList = Array.isArray(ev.results) ? ev.results : [];
    let bannerTitle = '';
    let bannerSub = '';
    if (ev.kind === 'skins-win') {
      bannerTitle = `🏆 Trou ${ev.holeNumber} • ${esc(ev.winnerName)} gagne +${ev.pot} pt${ev.pot > 1 ? 's' : ''} (${ev.bestScore} c.)`;
      bannerSub = resList.map((r) => `${esc(r.name)} ${r.total}${r.waterPenalties > 0 ? '💧' : ''} (${formatParDiff(r.parDiff)})`).join(' • ');
    } else if (ev.kind === 'skins-tie' || ev.kind === 'skins-final-tie') {
      bannerTitle = ev.kind === 'skins-tie'
        ? `⚖️ Trou ${ev.holeNumber} • Égalité à ${ev.bestScore} → Enjeu : ${ev.carriedTo} pts`
        : `⚖️ Trou ${ev.holeNumber} • Égalité finale à ${ev.bestScore}`;
      bannerSub = resList.map((r) => `${esc(r.name)} ${r.total}${r.waterPenalties > 0 ? '💧' : ''}`).join(' • ');
    } else if (resList.length === 1) {
      const r = resList[0];
      const watDetail = r.waterPenalties > 0 ? `${r.baseScore} + ${r.waterPenalties}💧 • ` : '';
      bannerTitle = `⛳ Trou ${ev.holeNumber} terminé : ${r.total} coup${r.total > 1 ? 's' : ''} (${watDetail}${formatParDiff(r.parDiff)} vs Par)`;
    } else {
      bannerTitle = `⛳ Trou ${ev.holeNumber} terminé • Meilleur : ${esc(ev.winnerName)} (${ev.bestScore} c.)`;
      bannerSub = resList.map((r) => `${esc(r.name)} ${r.total}${r.waterPenalties > 0 ? '💧' : ''} (${formatParDiff(r.parDiff)})`).join(' • ');
    }
    prevHoleBanner = `
      <div class="mg-prev-banner">
        <div class="mg-prev-title">${bannerTitle}</div>
        ${bannerSub ? `<div class="mg-prev-sub">${bannerSub}</div>` : ''}
      </div>
    `;
  }

  slot.classList.remove('hidden');
  slot.innerHTML = `
    ${prevHoleBanner}
    <div class="mg-stage-card ${cardTheme}">
      <div class="mg-art-box">${renderMinigolfArtSvg(hole)}</div>
      <div class="mg-stage-body">
        <div class="mg-stage-top">
          <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;min-width:0;">
            <span class="mg-hole-kicker">Trou ${hole.holeNumber}/${g.mgCourse.length}</span>
            <span class="mg-target-pill">${targetBadge}</span>
            ${potBadge}
          </div>
          <button type="button" class="mg-scorecard-btn" data-action="mg-open-scorecard">📋 Carte</button>
        </div>
        <div class="mg-stage-mid">
          ${obsBadge}
          <span class="mg-rule-line">${ruleLine}</span>
        </div>
        <div class="mg-stage-foot">
          <strong>${esc(p.name)}</strong> • ${dartIndexTxt}${provTxt}
        </div>
      </div>
    </div>
  `;
}

export function renderMinigolfKeypad(g) {
  const kp = document.getElementById('keypad-minigolf');
  if (!kp) return;
  if (!g || g.mode !== 'minigolf') {
    kp.classList.add('hidden');
    return;
  }
  kp.classList.remove('hidden');

  const hole = getCurrentMinigolfHole(g);
  const p = g.players[g.activeIdx];
  if (!hole || !p) return;

  const obsType = hole.obstacle ? hole.obstacle.type : null;
  const isTunnel = obsType === 'tunnel';
  const isWater = obsType === 'water';
  const isRamp = obsType === 'ramp';
  const isSand = obsType === 'sand';

  const darts = p.mgCurrentDarts || [];
  const waterPen = Number(p.mgWaterPenalties || 0);
  const provBase = darts.length > 0 ? darts[darts.length - 1].baseScore : null;
  const provTotal = provBase !== null ? (provBase + waterPen) : null;
  const canValidate = canValidateMinigolfNow(g);

  const dblBtn = document.getElementById('mg-btn-double');
  const outerBtn = document.getElementById('mg-btn-outer');
  const dblSub = document.getElementById('mg-sub-double');
  const trpSub = document.getElementById('mg-sub-triple');
  const innSub = document.getElementById('mg-sub-inner');
  const outSub = document.getElementById('mg-sub-outer');
  const missSub = document.getElementById('mg-sub-miss');

  if (dblBtn) dblBtn.classList.toggle('is-tunnel-blocked', isTunnel);
  if (outerBtn) outerBtn.classList.toggle('is-tunnel-blocked', isTunnel);

  if (waterPen > 0) {
    if (dblSub) dblSub.textContent = isTunnel ? 'Tunnel → 5' : `${1 + waterPen} coups (1+${waterPen}💧)`;
    if (trpSub) trpSub.textContent = `${2 + waterPen} coups (2+${waterPen}💧)`;
    if (innSub) innSub.textContent = `${3 + waterPen} coups (3+${waterPen}💧)`;
    if (outSub) outSub.textContent = isTunnel ? 'Tunnel → 5' : `${4 + waterPen} coups (4+${waterPen}💧)`;
    if (missSub) missSub.textContent = `${5 + waterPen} coups (5+${waterPen}💧)`;
  } else {
    if (dblSub) dblSub.textContent = isTunnel ? 'Tunnel → 5' : `1 coup (D${hole.targetNum})`;
    if (trpSub) trpSub.textContent = `2 coups (T${hole.targetNum})`;
    if (innSub) innSub.textContent = `3 coups (PS ${hole.targetNum})`;
    if (outSub) outSub.textContent = isTunnel ? 'Tunnel → 5' : `4 coups (GS ${hole.targetNum})`;
    if (missSub) missSub.textContent = '5 coups';
  }

  const extraBtn = document.getElementById('mg-btn-extra');
  if (extraBtn) {
    if (isWater) {
      extraBtn.classList.remove('hidden', 'is-ramp');
      extraBtn.classList.add('is-water');
      extraBtn.dataset.shot = 'water';
      extraBtn.innerHTML = waterPen > 0
        ? `<strong>💧 Eau</strong><span>${5 + waterPen + 1} c. (5+${waterPen + 1}💧)</span>`
        : '<strong>💧 Eau</strong><span>Raté 5 (+1💧 pén.)</span>';
    } else if (isRamp) {
      extraBtn.classList.remove('hidden', 'is-water');
      extraBtn.classList.add('is-ramp');
      extraBtn.dataset.shot = 'ramp';
      extraBtn.innerHTML = '<strong>🌟 Bulle</strong><span>Rampe (1)</span>';
    } else {
      extraBtn.classList.add('hidden');
      extraBtn.classList.remove('is-water', 'is-ramp');
      extraBtn.dataset.shot = '';
    }
  }

  const row3 = document.getElementById('mg-row-3');
  if (row3) {
    row3.classList.toggle('has-extra', isWater || isRamp);
  }

  const valBtn = document.getElementById('mg-btn-validate');
  if (valBtn) {
    valBtn.disabled = !canValidate;
    valBtn.classList.toggle('is-locked', !canValidate);
    if (isSand && darts.length < 3) {
      valBtn.textContent = `🏖️ Sable : 3 fl. obligatoires (${darts.length}/3)`;
    } else if (provTotal !== null) {
      valBtn.textContent = `✅ Valider le score (${provTotal} coup${provTotal > 1 ? 's' : ''})`;
    } else {
      valBtn.textContent = '✅ Valider le score';
    }
  }
}

export function openMinigolfSvgModal() {
  const g = state.game;
  if (!g || g.mode !== 'minigolf') return;
  const hole = getCurrentMinigolfHole(g);
  if (!hole) return;

  const modal = document.getElementById('minigolf-svg-modal');
  const svg = document.getElementById('minigolf-svg-board');
  const titleEl = document.getElementById('mg-svg-title');
  const subEl = document.getElementById('mg-svg-sub');
  const legendEl = document.getElementById('mg-svg-legend');
  if (!modal || !svg) return;

  svg.innerHTML = buildMinigolfTargetSvg(hole);
  const obs = hole.obstacle;
  if (titleEl) {
    titleEl.textContent = obs && obs.type === 'wind'
      ? `⛳ Trou ${hole.holeNumber}/${g.mgCourse.length} • Visez le ${hole.targetNum} (Vent)`
      : `⛳ Trou ${hole.holeNumber}/${g.mgCourse.length} • Secteur ${hole.targetNum}`;
  }
  if (subEl) {
    subEl.textContent = obs ? `${obs.icon} ${obs.shortDesc}` : 'Par 3 • Double = 1 • Triple = 2 • Petit Simple = 3 • Grand Simple = 4';
  }
  if (legendEl) {
    const items = [];
    if (obs && obs.type === 'tunnel') {
      items.push('<span class="badge badge-green">🟢 Valides : Triple (2) &amp; Petit Simple (3)</span>');
      items.push('<span class="badge badge-red">⛔ Bloqués : Double &amp; G.Simple (5)</span>');
    } else {
      items.push(`<span class="badge badge-green">🟢 À viser : secteur ${hole.targetNum}</span>`);
    }
    if (obs && obs.type === 'water') {
      items.push(`<span class="badge badge-blue">🔵 Zones d'eau : ${obs.waterSectors.join(' &amp; ')} (+1 coup)</span>`);
    }
    if (obs && obs.type === 'ramp') {
      items.push('<span class="badge badge-amber">🟡 Bulle (25/50) = 1 coup</span>');
    }
    if (obs && obs.type === 'wind') {
      items.push(`<span class="badge badge-muted">⚪ Trou d'origine : ${hole.holeNum}</span>`);
    }
    if (obs && obs.type === 'sand') {
      items.push('<span class="badge badge-amber">🏖️ 3 fléchettes obligatoires</span>');
    }
    legendEl.innerHTML = items.join('');
  }

  modal.classList.remove('hidden');
  playSound('dart');
}

export function closeMinigolfSvgModal() {
  const modal = document.getElementById('minigolf-svg-modal');
  if (!modal || modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  playSound('undo');
}

export function openMinigolfScorecard() {
  const g = state.game;
  if (!g || g.mode !== 'minigolf' || !Array.isArray(g.mgCourse)) return;

  const isSkins = g.minigolfScoring === 'skins';
  const totalParCourse = g.mgCourse.length * 3;
  const headerHoles = g.mgCourse.map((h) => {
    const ico = h.obstacle ? `<div class="mg-sc-obs">${h.obstacle.icon}</div>` : '';
    const isCur = !g.statsRecorded && h.index === g.mgHoleIdx;
    return `<th class="${isCur ? 'is-cur' : ''}"><div>T${h.holeNumber}</div><div class="mg-sc-tgt">#${h.targetNum}</div>${ico}</th>`;
  }).join('');

  const parCells = g.mgCourse.map((h) => `<td>${h.par}</td>`).join('');

  const playerRows = g.players.map((p, pIdx) => {
    const cells = g.mgCourse.map((h, hIdx) => {
      const entry = p.mgHoles[hIdx];
      if (!entry) {
        const isLive = !g.statsRecorded && hIdx === g.mgHoleIdx && pIdx === g.activeIdx;
        return `<td class="${isLive ? 'is-live' : 'mg-sc-empty'}">${isLive ? '▶' : '·'}</td>`;
      }
      let cls = 'mg-sc-par';
      if (entry.total === 1) cls = 'mg-sc-hio';
      else if (entry.total <= 2) cls = 'mg-sc-under';
      else if (entry.total >= 4) cls = 'mg-sc-over';
      const wat = entry.waterPenalties > 0 ? '<span class="mg-sc-wat">💧</span>' : '';
      const skinWon = isSkins && g.mgHoleResults && g.mgHoleResults[hIdx] && g.mgHoleResults[hIdx].winnerIdx === pIdx;
      const skinMark = skinWon ? '<span class="mg-sc-skin">★</span>' : '';
      return `<td class="${cls}">${entry.total}${wat}${skinMark}</td>`;
    }).join('');

    const holesDone = p.mgHoles.length;
    const strokes = p.mgTotalStrokes || 0;
    const parDone = holesDone * 3;
    const diff = strokes - parDone;
    const diffTxt = holesDone > 0 ? formatParDiff(diff) : '—';
    const diffCls = diff < 0 ? 'color:var(--green);' : (diff > 0 ? 'color:#fca5a5;' : 'color:var(--text);');

    return `
      <tr>
        <th class="mg-sc-player">${esc(p.name)}</th>
        ${cells}
        <td class="mg-sc-tot"><strong>${strokes}</strong></td>
        <td class="mg-sc-diff" style="${diffCls}">${esc(diffTxt)}</td>
        ${isSkins ? `<td class="mg-sc-skins">🏅 ${p.mgSkins || 0}</td>` : ''}
      </tr>
    `;
  }).join('');

  const skinsPotRow = isSkins
    ? `
      <tr class="mg-sc-pot-row">
        <th class="mg-sc-player">Enjeu</th>
        ${g.mgCourse.map((_, hIdx) => {
          const res = g.mgHoleResults && g.mgHoleResults[hIdx];
          if (!res) {
            return `<td>${!g.statsRecorded && hIdx === g.mgHoleIdx ? (g.mgPot || 1) : '·'}</td>`;
          }
          if (res.winnerIdx !== null) return `<td style="color:var(--amber);">+${res.pot}</td>`;
          return '<td style="color:var(--muted);">=</td>';
        }).join('')}
        <td colspan="3" style="font-size:10px;color:${g.statsRecorded ? 'var(--muted)' : 'var(--amber)'};">${g.statsRecorded ? 'Terminé' : `En jeu : ${g.mgPot || 1}`}</td>
      </tr>
    `
    : '';

  const html = `
    <div style="font-size:11.5px;color:var(--muted);margin-bottom:8px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
      <span>${g.mgCourse.length} trous • Par ${totalParCourse} • ${isSkins ? 'Trou par trou' : 'Total de coups'}</span>
      <span><strong style="color:var(--green);">Vert</strong> ≤2 • <strong>Neutre</strong> 3 • <strong style="color:#fca5a5;">Rouge</strong> 4+</span>
    </div>
    ${g.mgCourse.length > 5 ? '<div class="sc-scroll-hint">↔ Glisser pour tout voir</div>' : ''}
    <div class="mg-scorecard-scroll">
      <table class="mg-scorecard-table">
        <thead>
          <tr>
            <th class="mg-sc-player">Trou</th>
            ${headerHoles}
            <th>Coups</th>
            <th>Par</th>
            ${isSkins ? '<th>Pts</th>' : ''}
          </tr>
          <tr class="mg-sc-par-row">
            <th class="mg-sc-player">Par 3</th>
            ${parCells}
            <td><strong>${totalParCourse}</strong></td>
            <td>E</td>
            ${isSkins ? '<td>Gagnés</td>' : ''}
          </tr>
        </thead>
        <tbody>
          ${playerRows}
          ${skinsPotRow}
        </tbody>
      </table>
    </div>
  `;

  openModal('📋 Scorecard Mini-Golf', html, [{ label: 'Fermer', cls: 'btn-primary' }], false, { dismissible: true });
}
