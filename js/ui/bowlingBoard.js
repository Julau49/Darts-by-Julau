/* =====================================================================
   INTERFACE BOWLING : PISTE SVG ANIMÉE 10 QUILLES, CLAVIER, CIBLE & FEUILLE
==================================================================== */
import { state } from '../state.js';
import {
  getCurrentBowlingFrameCfg,
  computeBowlingScorecard,
  getBowlingShotRawPins,
  isBowlingFirstBallOfRack
} from '../games/bowling.js';
import { buildBowlingTargetSvg } from '../training/svgBoard.js';
import { esc, openModal } from './feedback.js';
import { playSound } from '../audio.js';

let lastAnimatedBwEventId = null;
let bowlingAnimTimer = null;

export function clearBowlingAnimTimer() {
  if (bowlingAnimTimer) {
    clearTimeout(bowlingAnimTimer);
    bowlingAnimTimer = null;
  }
}

export function markBowlingEventSeen(eventId) {
  clearBowlingAnimTimer();
  lastAnimatedBwEventId = eventId || null;
}

// Coordonnées perspective (x, y, scale) du triangle des 10 quilles (indice 0 = quille de tête)
const PIN_COORDS = [
  { x: 140, y: 50, s: 1.02, dir: 'up' },     // 1 (tête)
  { x: 132, y: 42, s: 0.94, dir: 'left' },   // 2
  { x: 148, y: 42, s: 0.94, dir: 'right' },  // 3
  { x: 124, y: 34, s: 0.87, dir: 'farleft' }, // 4
  { x: 140, y: 34, s: 0.87, dir: 'up' },     // 5
  { x: 156, y: 34, s: 0.87, dir: 'farright' }, // 6
  { x: 116, y: 27, s: 0.80, dir: 'farleft' }, // 7
  { x: 132, y: 27, s: 0.80, dir: 'left' },   // 8
  { x: 148, y: 27, s: 0.80, dir: 'right' },  // 9
  { x: 164, y: 27, s: 0.80, dir: 'farright' } // 10
];

function renderSinglePin(idx, isStanding, wasJustHit, isFresh) {
  const { x, y, s, dir } = PIN_COORDS[idx];
  if (!isStanding && !(wasJustHit && isFresh)) return '';

  const pinShape = `
    <ellipse cx="0" cy="1.2" rx="4.2" ry="1.8" fill="rgba(0,0,0,0.45)"/>
    <path d="M -3.4 0 Q -4.3 -4.6 -2.1 -8.5 Q -1.3 -10.5 -2.4 -12.6 A 2.4 2.4 0 1 1 2.4 -12.6 Q 1.3 -10.5 2.1 -8.5 Q 4.3 -4.6 3.4 0 Z" fill="url(#bwPinGrad)" stroke="#94a3b8" stroke-width="0.65"/>
    <path d="M -1.9 -9.4 H 1.9" stroke="#ef4444" stroke-width="1.35"/>
    <path d="M -2.2 -7.4 H 2.2" stroke="#dc2626" stroke-width="1.05"/>
  `;

  if (wasJustHit && isFresh) {
    const delayIdx = Math.min(5, Math.floor(idx / 2));
    return `
      <g transform="translate(${x},${y}) scale(${s})">
        <g class="bw-pin-fly fly-${dir} d-${delayIdx}">${pinShape}</g>
      </g>
    `;
  }

  return `<g transform="translate(${x},${y}) scale(${s})">${pinShape}</g>`;
}

function renderBowlingLaneSvg(g, ev, isFresh, targetNum) {
  const p = g.players[g.activeIdx];
  // Si un événement vient de finir le frame d'un joueur et passe au suivant, on montre la piste fraîche si l'event appartient à un autre frame ou on joue l'impact si tout frais !
  const showImpact = !!(ev && isFresh);
  const hitSet = new Set(showImpact && Array.isArray(ev.pinsHit) ? ev.pinsHit : []);
  const standing = showImpact && Array.isArray(ev.pinsAfter)
    ? ev.pinsAfter
    : (p && Array.isArray(p.bwStandingPins) ? p.bwStandingPins : Array(10).fill(true));

  let pinsMarkup = '';
  // Dessin de l'arrière (7..10) vers l'avant (1) pour un Z-order naturel
  for (let i = 9; i >= 0; i--) {
    pinsMarkup += renderSinglePin(i, standing[i], hitSet.has(i), showImpact);
  }

  // Trajectoire animée de la boule sur un coup frais
  let ballClass = 'idle';
  if (showImpact) {
    if (ev.kind === 'gutter') ballClass = 'gutter';
    else if (ev.shotType && ev.shotType.startsWith('neighbor')) ballClass = ev.shotType === 'neighbor-right' ? 'edge-r' : 'edge-l';
    else if (ev.kind === 'strike' || ev.kind === 'double-strike' || ev.kind === 'turkey') ballClass = 'strike';
    else ballClass = 'pocket';
  }

  const ballMarkup = showImpact
    ? `
      <g class="bw-ball-anim traj-${ballClass}">
        <ellipse cx="0" cy="4" rx="10" ry="3.5" fill="rgba(0,0,0,0.45)"/>
        <circle cx="0" cy="-4" r="10.5" fill="url(#bwBallGrad)" stroke="rgba(255,255,255,0.28)" stroke-width="0.9"/>
        <circle cx="-3" cy="-7" r="3" fill="rgba(255,255,255,0.22)"/>
        <circle cx="2.5" cy="-5" r="1.3" fill="#080a0f"/>
        <circle cx="5.2" cy="-3.4" r="1.2" fill="#080a0f"/>
        <circle cx="3" cy="-1.6" r="1.2" fill="#080a0f"/>
      </g>
    `
    : '';

  const fxBurst = showImpact && ev.rackCleared
    ? `
      <g class="bw-impact-fx">
        <circle cx="140" cy="36" r="12" fill="none" stroke="${ev.kind === 'spare' ? '#38bdf8' : '#facc15'}" stroke-width="3" class="bw-shock-ring"/>
        <circle cx="140" cy="36" r="20" fill="none" stroke="#ffffff" stroke-width="1.8" class="bw-shock-ring2"/>
        <polygon points="105,22 108,26 105,30 102,26" fill="#fde047" class="bw-spark-l"/>
        <polygon points="175,22 178,26 175,30 172,26" fill="#fde047" class="bw-spark-r"/>
        <polygon points="140,8 143,12 140,16 137,12" fill="#6ee7b7" class="bw-spark-u"/>
      </g>
    `
    : (showImpact && ev.knocked > 0
      ? '<circle cx="140" cy="40" r="10" fill="none" stroke="#34d399" stroke-width="2" class="bw-shock-ring"/>'
      : '');

  return `
    <svg class="bw-lane-svg" viewBox="0 0 280 112" aria-hidden="true">
      <defs>
        <linearGradient id="bwWoodGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#8c5319"/>
          <stop offset="45%" stop-color="#c9853b"/>
          <stop offset="100%" stop-color="#e3a860"/>
        </linearGradient>
        <linearGradient id="bwPitGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#050811"/>
          <stop offset="100%" stop-color="#111a2e"/>
        </linearGradient>
        <linearGradient id="bwPinGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#e2e8f0"/>
          <stop offset="55%" stop-color="#ffffff"/>
          <stop offset="100%" stop-color="#cbd5e1"/>
        </linearGradient>
        <radialGradient id="bwBallGrad" cx="35%" cy="30%" r="68%">
          <stop offset="0%" stop-color="${ev && (ev.kind === 'strike' || ev.kind === 'double-strike' || ev.kind === 'turkey') ? '#fde047' : '#34d399'}"/>
          <stop offset="55%" stop-color="${ev && (ev.kind === 'strike' || ev.kind === 'double-strike' || ev.kind === 'turkey') ? '#d97706' : '#059669'}"/>
          <stop offset="100%" stop-color="#06281e"/>
        </radialGradient>
      </defs>

      <!-- Fond salle néon + caisse fond de piste -->
      <rect x="0" y="0" width="280" height="112" rx="12" fill="url(#bwPitGrad)"/>
      <rect x="82" y="4" width="116" height="44" rx="6" fill="#0b1222" stroke="rgba(56,189,248,0.28)" stroke-width="1"/>
      <rect x="104" y="7" width="72" height="5" rx="2.5" fill="rgba(56,189,248,0.45)"/>

      <!-- Rigoles latérales -->
      <polygon points="34,110 89,20 101,20 54,110" fill="#0f172a" stroke="#1e293b" stroke-width="1"/>
      <polygon points="246,110 191,20 179,20 226,110" fill="#0f172a" stroke="#1e293b" stroke-width="1"/>
      <line x1="54" y1="110" x2="101" y2="20" stroke="#38bdf8" stroke-width="1.2" stroke-opacity="0.5"/>
      <line x1="226" y1="110" x2="179" y2="20" stroke="#38bdf8" stroke-width="1.2" stroke-opacity="0.5"/>

      <!-- Piste en perspective -->
      <polygon points="54,110 101,20 179,20 226,110" fill="url(#bwWoodGrad)"/>
      <!-- Lattes bois subtiles -->
      <line x1="140" y1="20" x2="140" y2="110" stroke="rgba(120,53,15,0.22)" stroke-width="1"/>
      <line x1="120" y1="20" x2="97" y2="110" stroke="rgba(120,53,15,0.18)" stroke-width="1"/>
      <line x1="160" y1="20" x2="183" y2="110" stroke="rgba(120,53,15,0.18)" stroke-width="1"/>
      <!-- Flèches de visée -->
      <polygon points="140,74 136,80 144,80" fill="rgba(120,53,15,0.45)"/>
      <polygon points="122,78 119,83 125,83" fill="rgba(120,53,15,0.38)"/>
      <polygon points="158,78 155,83 161,83" fill="rgba(120,53,15,0.38)"/>
      <!-- Ligne de faute + badge cible au sol -->
      <line x1="58" y1="103" x2="222" y2="103" stroke="#ef4444" stroke-width="1.5" stroke-opacity="0.7"/>
      <rect x="14" y="6" width="38" height="19" rx="6" fill="rgba(16,185,129,0.20)" stroke="rgba(16,185,129,0.55)" stroke-width="1"/>
      <text x="33" y="16" fill="#6ee7b7" font-size="10.5" font-weight="900" text-anchor="middle" dominant-baseline="central">🎯 ${targetNum}</text>

      <!-- Éclairage quilles + onde d'impact -->
      <ellipse cx="140" cy="40" rx="34" ry="13" fill="rgba(255,255,255,0.06)"/>
      ${fxBurst}
      ${pinsMarkup}
      ${ballMarkup}
    </svg>
  `;
}

export function renderBowlingArena(g) {
  clearBowlingAnimTimer();
  const slot = document.getElementById('bowling-arena-slot');
  if (!slot) return;
  if (!g || g.mode !== 'bowling') {
    lastAnimatedBwEventId = null;
    slot.classList.add('hidden');
    slot.innerHTML = '';
    return;
  }

  const cfg = getCurrentBowlingFrameCfg(g);
  const p = g.players[g.activeIdx];
  if (!cfg || !p) {
    slot.classList.add('hidden');
    return;
  }

  const ev = g.bwLastEvent || null;
  const isFresh = !!(ev && ev.id && ev.id !== lastAnimatedBwEventId);
  if (isFresh) lastAnimatedBwEventId = ev.id;

  const totalFrames = g.bwCourse.length;
  const fIdx = g.bwFrameIdx || 0;
  const frameObj = (p.bwFrames && p.bwFrames[fIdx]) ? p.bwFrames[fIdx] : { rolls: [] };
  const rollNum = (frameObj.rolls ? frameObj.rolls.length : 0) + 1;
  const remPins = Array.isArray(p.bwStandingPins) ? p.bwStandingPins.filter(Boolean).length : 10;

  let cardCls = '';
  let bannerTitle = `Piste ${cfg.frameNumber}/${totalFrames} • Visez le ${cfg.targetNum}`;
  let bannerTone = '#a7f3d0';
  let animCls = '';

  if (ev) {
    if (ev.kind === 'turkey' || ev.kind === 'double-strike' || ev.kind === 'strike') {
      cardCls = 'is-strike';
      animCls = isFresh ? ' anim-bw-strike' : '';
      bannerTone = '#fef08a';
      if (ev.strikeStreak >= 3) {
        bannerTitle = `🦃 ${ev.strikeStreak === 3 ? 'TURKEY !' : `${ev.strikeStreak} STRIKES !`} • ${esc(ev.playerName)}`;
      } else if (ev.strikeStreak === 2) {
        bannerTitle = `🔥🔥 DOUBLE STRIKE ! • ${esc(ev.playerName)}`;
      } else {
        bannerTitle = `💥 STRIKE ! (10 q.) • ${esc(ev.playerName)}`;
      }
    } else if (ev.kind === 'spare') {
      cardCls = 'is-spare';
      animCls = isFresh ? ' anim-bw-spare' : '';
      bannerTone = '#7dd3fc';
      bannerTitle = `⚡ SPARE ! (${ev.knocked} q.) • ${esc(ev.playerName)}`;
    } else if (ev.kind === 'gutter') {
      cardCls = 'is-gutter';
      animCls = isFresh ? ' anim-bw-gutter' : '';
      bannerTone = '#fca5a5';
      bannerTitle = `💨 RIGOLE ! (0 q.) • ${esc(ev.playerName)}`;
    } else {
      cardCls = 'is-hit';
      animCls = isFresh ? ' anim-bw-hit' : '';
      bannerTone = '#e2e8f0';
      bannerTitle = `🎳 ${ev.knocked} quille${ev.knocked > 1 ? 's' : ''} (${ev.remainingAfter} rest.) • ${esc(ev.playerName)}`;
    }
  }

  const showImpact = !!(ev && isFresh);
  const svgTargetNum = (showImpact && ev.frameFinished && ev.targetNum !== undefined)
    ? ev.targetNum
    : cfg.targetNum;
  const displayFrameNum = (showImpact && ev.frameFinished && ev.frameNumber !== undefined)
    ? ev.frameNumber
    : cfg.frameNumber;
  const displayTargetNum = svgTargetNum;
  const maxBalls = fIdx === totalFrames - 1 ? 3 : 2;
  const turnLineHtml = (showImpact && ev.frameFinished)
    ? `⏳ Tour ${esc(ev.playerName)} terminé → À <strong>${esc(p.name)}</strong>`
    : `À <strong>${esc(p.name)}</strong> • B${rollNum}/${maxBalls} • <strong>${remPins} q.</strong> debout`;

  slot.classList.remove('hidden');
  slot.innerHTML = `
    <div class="bw-lane-card ${cardCls}${animCls}">
      <div class="bw-lane-stage">
        ${renderBowlingLaneSvg(g, ev, isFresh, svgTargetNum)}
      </div>
      <div class="bw-lane-meta">
        <div class="bw-meta-top">
          <div style="display:flex;align-items:center;gap:5px;flex-wrap:nowrap;min-width:0;">
            <span class="bw-frame-kicker">M${displayFrameNum}/${totalFrames}</span>
            <span class="bw-target-pill">🎯 <span class="hide-xs-bw">Cible </span><strong>${displayTargetNum}</strong></span>
          </div>
          <button type="button" class="mg-scorecard-btn" data-action="bw-open-scorecard">📋 Feuille</button>
        </div>
        <div class="bw-event-line" style="color:${bannerTone};">${bannerTitle}</div>
        <div class="bw-turn-line">
          ${turnLineHtml}
        </div>
      </div>
    </div>
  `;

  if (ev && isFresh && (ev.rackCleared || ev.frameFinished)) {
    const evId = ev.id;
    const isSamePlayerBonus = ev.playerIdx === g.activeIdx && ev.rackCleared && !ev.frameFinished;
    const resetDelayMs = isSamePlayerBonus ? 1400 : 2500;
    bowlingAnimTimer = setTimeout(() => {
      bowlingAnimTimer = null;
      const viewGame = document.getElementById('view-game');
      const curG = state.game;
      if (!viewGame || viewGame.classList.contains('hidden')) return;
      if (!curG || curG.mode !== 'bowling') return;
      if (!curG.bwLastEvent || curG.bwLastEvent.id !== evId) return;
      const curCfg = getCurrentBowlingFrameCfg(curG);
      const curP = curG.players[curG.activeIdx];
      if (!curCfg || !curP) return;
      const curTotalF = curG.bwCourse.length;
      const curFIdx = curG.bwFrameIdx || 0;
      const curFrameObj = (curP.bwFrames && curP.bwFrames[curFIdx]) ? curP.bwFrames[curFIdx] : { rolls: [] };
      const curRollNum = (curFrameObj.rolls ? curFrameObj.rolls.length : 0) + 1;
      const curMaxBalls = curFIdx === curTotalF - 1 ? 3 : 2;
      const curRemPins = Array.isArray(curP.bwStandingPins) ? curP.bwStandingPins.filter(Boolean).length : 10;

      const stage = document.querySelector('#bowling-arena-slot .bw-lane-stage');
      if (stage) {
        stage.innerHTML = renderBowlingLaneSvg(curG, null, false, curCfg.targetNum);
      }
      const card = document.querySelector('#bowling-arena-slot .bw-lane-card');
      if (card) {
        card.classList.remove(
          'is-strike', 'is-spare', 'is-gutter', 'is-hit',
          'anim-bw-strike', 'anim-bw-spare', 'anim-bw-gutter', 'anim-bw-hit'
        );
      }
      const kickerEl = document.querySelector('#bowling-arena-slot .bw-frame-kicker');
      if (kickerEl) {
        kickerEl.textContent = `M${curCfg.frameNumber}/${curTotalF}`;
      }
      const targetStrongEl = document.querySelector('#bowling-arena-slot .bw-target-pill strong');
      if (targetStrongEl) {
        targetStrongEl.textContent = String(curCfg.targetNum);
      }
      const evLine = document.querySelector('#bowling-arena-slot .bw-event-line');
      if (evLine) {
        evLine.style.color = '#a7f3d0';
        evLine.textContent = `Manche ${curCfg.frameNumber}/${curTotalF} • Cible ${curCfg.targetNum}`;
      }
      const turnLine = document.querySelector('#bowling-arena-slot .bw-turn-line');
      if (turnLine) {
        turnLine.innerHTML = `À <strong>${esc(curP.name)}</strong> • B${curRollNum}/${curMaxBalls} • <strong>${curRemPins} q.</strong> debout`;
      }
    }, resetDelayMs);
  }
}

export function renderBowlingKeypad(g) {
  const kp = document.getElementById('keypad-bowling');
  if (!kp) return;
  if (!g || g.mode !== 'bowling') {
    kp.classList.add('hidden');
    return;
  }
  kp.classList.remove('hidden');

  const cfg = getCurrentBowlingFrameCfg(g);
  const p = g.players[g.activeIdx];
  if (!cfg || !p) return;

  const totalF = Array.isArray(g.bwCourse) ? g.bwCourse.length : 10;
  const fIdx = g.bwFrameIdx || 0;
  const frameObj = (p.bwFrames && p.bwFrames[fIdx]) ? p.bwFrames[fIdx] : { rolls: [] };
  const remPins = Array.isArray(p.bwStandingPins) ? p.bwStandingPins.filter(Boolean).length : 10;
  const isFresh = isBowlingFirstBallOfRack(frameObj, fIdx, totalF);
  const t = cfg.targetNum;
  const { left, right } = cfg.neighbors;

  const setBtn = (id, title, rawPins, extraTxt) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    const isSpareChance = !isFresh && rawPins >= remPins;
    btn.classList.toggle('is-spare-win', isSpareChance);
    const strongEl = btn.querySelector('strong');
    const spanEl = btn.querySelector('span');
    if (strongEl) strongEl.textContent = title;
    if (spanEl) {
      if (isFresh && rawPins === 10) spanEl.textContent = '10 quilles • STRIKE 💥';
      else if (isSpareChance) spanEl.textContent = `${remPins} quille${remPins > 1 ? 's' : ''} • SPARE ⚡`;
      else spanEl.textContent = `${rawPins} quilles (${extraTxt})`;
    }
  };

  setBtn('bw-btn-strike', `💥 T${t} / Bulle 50`, 10, 'Max');
  setBtn('bw-btn-double', `🎯 D${t} / Bulle 25`, 8, '8 q.');
  setBtn('bw-btn-inner', `Petit Simple ${t}`, 6, '6 q.');
  setBtn('bw-btn-outer', `Grand Simple ${t}`, 4, '4 q.');

  const neighBtn = document.getElementById('bw-btn-neighbor');
  if (neighBtn) {
    const raw = getBowlingShotRawPins('neighbor');
    const isSpareChance = !isFresh && raw >= remPins;
    neighBtn.classList.toggle('is-spare-win', isSpareChance);
    const strongEl = neighBtn.querySelector('strong');
    const spanEl = neighBtn.querySelector('span');
    if (strongEl) strongEl.textContent = `↗️ Voisins ${left}/${right}`;
    if (spanEl) {
      spanEl.textContent = isSpareChance ? `${remPins} quilles • SPARE ⚡` : '2 quilles (frôlé)';
    }
  }
}

export function openBowlingSvgModal() {
  const g = state.game;
  if (!g || g.mode !== 'bowling') return;
  const cfg = getCurrentBowlingFrameCfg(g);
  if (!cfg) return;

  const modal = document.getElementById('bowling-svg-modal');
  const svg = document.getElementById('bowling-svg-board');
  const titleEl = document.getElementById('bw-svg-title');
  const subEl = document.getElementById('bw-svg-sub');
  const legendEl = document.getElementById('bw-svg-legend');
  if (!modal || !svg) return;

  svg.innerHTML = buildBowlingTargetSvg(cfg);
  if (titleEl) {
    titleEl.textContent = `🎳 Manche ${cfg.frameNumber}/${g.bwCourse.length} • Cible ${cfg.targetNum}`;
  }
  if (subEl) {
    subEl.textContent = `Visez le secteur ${cfg.targetNum} (ou la Bulle 50) pour renverser un maximum de quilles !`;
  }
  if (legendEl) {
    const { left, right } = cfg.neighbors;
    legendEl.innerHTML = `
      <span class="badge badge-amber">🟡 Triple ${cfg.targetNum} / Bulle 50 = 10 (Strike)</span>
      <span class="badge badge-green">🟢 Double / B25 = 8 • P.S = 6 • G.S = 4</span>
      <span class="badge badge-blue">🔵 Voisins ${left} &amp; ${right} = 2 quilles</span>
    `;
  }

  modal.classList.remove('hidden');
  playSound('dart');
}

export function closeBowlingSvgModal() {
  const modal = document.getElementById('bowling-svg-modal');
  if (!modal || modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  playSound('undo');
}

function formatBoxRollCell(frame, rIdx, isLast) {
  const r = frame && Array.isArray(frame.rolls) ? frame.rolls : [];
  if (r[rIdx] === undefined) return '';
  if (!isLast) {
    if (rIdx === 0 && r[0] === 10) return '<span class="bw-sym-x">X</span>';
    if (rIdx === 1 && r[0] < 10 && r[0] + r[1] === 10) return '<span class="bw-sym-sp">/</span>';
    return r[rIdx] === 0 ? '—' : String(r[rIdx]);
  }
  // Dernière manche (jusqu'à 3 boules)
  if (rIdx === 0) return r[0] === 10 ? '<span class="bw-sym-x">X</span>' : (r[0] === 0 ? '—' : String(r[0]));
  if (rIdx === 1) {
    if (r[0] === 10) return r[1] === 10 ? '<span class="bw-sym-x">X</span>' : (r[1] === 0 ? '—' : String(r[1]));
    if (r[0] + r[1] === 10) return '<span class="bw-sym-sp">/</span>';
    return r[1] === 0 ? '—' : String(r[1]);
  }
  if (rIdx === 2) {
    if (r[0] === 10 && r[1] < 10 && r[1] + r[2] === 10) return '<span class="bw-sym-sp">/</span>';
    if (r[2] === 10 && (r[1] === 10 || (r[0] < 10 && r[0] + r[1] === 10))) return '<span class="bw-sym-x">X</span>';
    return r[2] === 0 ? '—' : String(r[2]);
  }
  return '';
}

export function formatBowlingFrameCompact(frame, isLast) {
  const r = frame && Array.isArray(frame.rolls) ? frame.rolls : [];
  if (r.length === 0) return '·';
  if (!isLast) {
    if (r[0] === 10) return 'X';
    if (r.length >= 2 && r[0] + r[1] === 10) return '/';
    if (r.length === 2 && r[0] === 0 && r[1] === 0) return '— —';
    return r.join('+');
  }
  const parts = [];
  for (let i = 0; i < r.length; i++) {
    const cell = formatBoxRollCell(frame, i, true);
    if (cell) parts.push(cell.replace(/<[^>]+>/g, ''));
  }
  return parts.join(' ') || '·';
}

export function openBowlingScorecard() {
  const g = state.game;
  if (!g || g.mode !== 'bowling' || !Array.isArray(g.bwCourse)) return;

  const totalFrames = g.bwCourse.length;
  const maxScore = totalFrames * 30;
  const headerCols = g.bwCourse.map((c) => {
    const isCur = !g.statsRecorded && c.index === g.bwFrameIdx;
    return `<th class="${isCur ? 'is-cur' : ''}"><div>M${c.frameNumber}</div><div class="mg-sc-tgt">#${c.targetNum}</div></th>`;
  }).join('');

  const playerRows = g.players.map((p, pIdx) => {
    const card = computeBowlingScorecard(p.bwFrames, totalFrames);
    const cells = g.bwCourse.map((_, fIdx) => {
      const f = (p.bwFrames && p.bwFrames[fIdx]) || { rolls: [] };
      const det = card.details[fIdx] || { cumScore: null };
      const isLast = fIdx === totalFrames - 1;
      const isCur = !g.statsRecorded && fIdx === g.bwFrameIdx && pIdx === g.activeIdx;
      const b1 = formatBoxRollCell(f, 0, isLast);
      const b2 = formatBoxRollCell(f, 1, isLast);
      const b3 = isLast ? formatBoxRollCell(f, 2, isLast) : '';

      return `
        <td class="bw-sc-frame ${isCur ? 'is-live' : ''}">
          <div class="bw-sc-rolls ${isLast ? 'cols-3' : 'cols-2'}">
            <span>${b1}</span>
            <span>${b2}</span>
            ${isLast ? `<span>${b3}</span>` : ''}
          </div>
          <div class="bw-sc-cum">${det.cumScore !== null ? det.cumScore : '·'}</div>
        </td>
      `;
    }).join('');

    return `
      <tr>
        <th class="mg-sc-player">
          <div>${esc(p.name)}</div>
          <div style="font-size:9.5px;color:var(--muted);font-weight:700;">💥${p.bwStrikes || 0} ⚡${p.bwSpares || 0}</div>
        </th>
        ${cells}
        <td class="mg-sc-tot" style="color:var(--amber);font-size:13.5px;"><strong>${card.liveScore}</strong></td>
      </tr>
    `;
  }).join('');

  const html = `
    <div style="font-size:11.5px;color:var(--muted);margin-bottom:8px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
      <span>${totalFrames} manches • Score max ${maxScore} pts</span>
      <span><strong style="color:#fde047;">X</strong> Strike • <strong style="color:#38bdf8;">/</strong> Spare</span>
    </div>
    ${totalFrames > 5 ? '<div class="sc-scroll-hint">↔ Glisser pour tout voir</div>' : ''}
    <div class="mg-scorecard-scroll">
      <table class="mg-scorecard-table bw-scorecard-table ${totalFrames <= 5 ? 'is-compact' : ''}">
        <thead>
          <tr>
            <th class="mg-sc-player">Joueur</th>
            ${headerCols}
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          ${playerRows}
        </tbody>
      </table>
    </div>
  `;

  openModal('🎳 Feuille de score Bowling', html, [{ label: 'Fermer', cls: 'btn-primary' }], false, { dismissible: true });
}
