/* =====================================================================
   RENDU DE L'ÉCRAN DE JEU (CARTES, CRICKET, HORLOGE, CLAVIERS)
===================================================================== */
import { CRICKET_TARGETS } from '../constants.js';
import { state } from '../state.js';
import { getCheckoutRoute, renderCheckoutPills } from '../checkout.js';
import { rankBadge } from '../games/entities.js';
import { getCustomMatchTarget, getCustomCardInsight, getMalusNums } from '../games/custom/engine.js';
import { getKoCardInsight } from '../games/ko.js';
import { getDecathlonChallengeById, getDecathlonPlayerStatus } from '../games/decathlon.js';
import { formatParDiff } from '../games/minigolf.js';
import { computeBowlingScorecard } from '../games/bowling.js';
import { renderMinigolfArena, renderMinigolfKeypad } from './minigolfBoard.js';
import { renderBowlingArena, renderBowlingKeypad, formatBowlingFrameCompact } from './bowlingBoard.js';
import { esc, openModal } from './feedback.js';

let lastAnimatedKoEventId = null;
let lastAnimatedDecathlonKey = null;

export function markKoEventSeen(eventId) {
  lastAnimatedKoEventId = eventId || null;
}

export function syncMultUI() {
  [1, 2, 3].forEach((n) => {
    const a = document.getElementById('m-' + n);
    const b = document.getElementById('cm-' + n);
    if (a) a.className = 'mult-btn' + (state.multiplier === n ? ' active-' + n : '');
    if (b) b.className = 'mult-btn' + (state.multiplier === n ? ' active-' + n : '');
  });
  ['keypad-standard', 'keypad-cricket'].forEach((id) => {
    const kp = document.getElementById(id);
    if (!kp) return;
    kp.classList.toggle('is-mult-2', state.multiplier === 2);
    kp.classList.toggle('is-mult-3', state.multiplier === 3);
  });
}

function isBotTurnNow(g) {
  if (!g || g.statsRecorded) return false;
  const p = g.players[g.activeIdx];
  return !!(p && p.isBot && p.rank === null);
}

function canUndoHumanNow(g) {
  if (!g || g.statsRecorded || isBotTurnNow(g)) return false;
  if (!Array.isArray(g.history) || g.history.length === 0) return false;
  return g.history.some(
    (snap) => snap.players && snap.players[snap.activeIdx] && !snap.players[snap.activeIdx].isBot
  );
}

function renderCustomInsightHtml(insight) {
  if (!insight) return '';
  if (insight.kind === 'bull-alert') {
    return `<div class="checkout-box is-alert"><span style="font-size:11px;font-weight:900;color:#fca5a5;">🚨 RÉPONSE BULLE — Sinon manche perdue</span><div style="display:flex;align-items:center;gap:4px;"><span class="co-pill co-b">25</span><span style="font-size:10px;color:#fca5a5;font-weight:800;">ou</span><span class="co-pill co-b">50</span></div></div>`;
  }
  if (insight.kind === 'ahead') {
    return `<div class="checkout-box"><span style="font-size:11.5px;font-weight:900;color:#6ee7b7;">✅ En tête (+${insight.lead} pts)</span></div>`;
  }
  if (insight.kind === 'chase') {
    return `<div class="checkout-box"><div style="font-size:11px;font-weight:900;color:#6ee7b7;">🎯 Pour dépasser ${esc(insight.leaderName)} : ${insight.needed} pts <span style="font-weight:700;opacity:0.8;">(égal. ${insight.tieNeeded})</span></div><div style="display:flex;gap:4px;">${insight.route ? renderCheckoutPills(insight.route) : ''}</div></div>`;
  }
  if (insight.kind === 'chase-boost') {
    const b = insight.boost;
    return `<div class="checkout-box is-warn"><div style="font-size:11px;font-weight:900;color:#fde68a;">⚡ Pour dépasser ${esc(insight.leaderName)} : ${insight.needed} pts <span style="font-weight:700;opacity:0.8;">(égal. ${insight.tieNeeded})</span></div><div style="display:flex;gap:4px;"><span class="co-pill co-d">⚡ ${b.num} (×${b.mult})</span></div></div>`;
  }
  if (insight.kind === 'bull-only') {
    return `<div class="checkout-box is-warn"><span style="font-size:11px;font-weight:900;color:#fde68a;">⚠️ Points impossibles — ${esc(insight.text)} :</span><div style="display:flex;align-items:center;gap:4px;"><span class="co-pill co-b">25</span><span style="font-size:10px;">ou</span><span class="co-pill co-b">50</span></div></div>`;
  }
  if (insight.kind === 'impossible') {
    return `<div class="checkout-box is-alert"><span style="font-size:11px;font-weight:900;color:#fca5a5;">❌ ${insight.needed} pts requis (max ${insight.maxPossible})</span></div>`;
  }
  if (insight.kind === 'eliminated') {
    return '<div style="margin-top:5px;"><span class="badge badge-red" style="font-size:10px;">❌ Éliminé sur cette manche</span></div>';
  }
  if (insight.kind === 'ko-ahead') {
    return `<div class="checkout-box"><span style="font-size:11.5px;font-weight:900;color:#6ee7b7;">${insight.isCrit ? '💥' : '🥊'} Avance : +${insight.dmg} PV de dégâts${insight.isCrit ? ' (CRITIQUE !)' : ''}</span></div>`;
  }
  if (insight.kind === 'ko-tie') {
    return '<div class="checkout-box"><span style="font-size:11px;font-weight:900;color:#cbd5e1;">🛡️ Garde égalisée (0 PV) • +1 pt pour frapper</span></div>';
  }
  if (insight.kind === 'ko-block') {
    return `<div class="checkout-box is-warn"><div style="font-size:11px;font-weight:900;color:#fde68a;">🛡️ Pour bloquer : ${insight.needed} pts</div><div style="display:flex;gap:4px;">${insight.route ? renderCheckoutPills(insight.route) : ''}</div></div>`;
  }
  if (insight.kind === 'ko-block-boost') {
    const b = insight.boost;
    return `<div class="checkout-box is-warn"><div style="font-size:11px;font-weight:900;color:#fde68a;">⚡ Pour bloquer : ${insight.needed} pts</div><div style="display:flex;gap:4px;"><span class="co-pill co-d">⚡ ${b.num} (×${b.mult})</span></div></div>`;
  }
  if (insight.kind === 'ko-danger') {
    return `<div class="checkout-box is-alert"><span style="font-size:11px;font-weight:900;color:#fca5a5;">${insight.isCritRisk ? '💥' : '⚠️'} Au moins -${insight.minLoss} PV encaissés ce round</span></div>`;
  }
  return '';
}

export function renderCardsBoard(scroll) {
  const g = state.game;
  const m = g.mode;
  const board = document.getElementById('game-board');
  board.classList.toggle('is-duel', g.players.length === 2);
  const koEv = m === 'ko' ? g.lastCombatEvent : null;
  const isFreshKoEv = !!(koEv && koEv.id && koEv.id !== lastAnimatedKoEventId);

  board.innerHTML = g.players.map((p, idx) => {
    const isAct = idx === g.activeIdx && p.rank === null;
    const isFin = p.rank !== null || (m === 'custom' && p.eliminatedInRound);
    const isBullAlert = m === 'custom' && isAct && g.bullChallenge && g.bullChallenge.pendingIdxs[0] === idx;
    const avg = p.totalDarts > 0 ? ((p.totalPoints / p.totalDarts) * 3).toFixed(1) : '0.0';
    const isTeam = g.isTeamMode && p.members.length > 0;
    const curMem = isTeam ? p.members[p.memberIdx || 0] : '';
    const nextMem = (isTeam && p.members.length > 1)
      ? p.members[((p.memberIdx || 0) + 1) % p.members.length]
      : '';

    let pills = '';
    if (m === 'custom' || m === 'ko' || m === 'decathlon') {
      const dartCount = m === 'custom' ? g.customRule.dartsPerRound : 3;
      const showPrevDuel = m === 'custom'
        && p.roundDarts.length === 0
        && Array.isArray(p.lastVisit) && p.lastVisit.length > 0
        && g.players.every((pl) => pl.roundDarts.length === 0);
      const dartSrc = showPrevDuel ? p.lastVisit : p.roundDarts;
      if (showPrevDuel) {
        pills += '<span style="font-size:9.5px;color:var(--muted);font-weight:800;margin-right:2px;">Préc.</span>';
      }
      for (let i = 0; i < dartCount; i++) {
        const d = dartSrc[i];
        if (d && d.isMalus) {
          const cleanLbl = d.label.replace(/^💀\s*/, '');
          pills += `<span class="dart-pill malus"${showPrevDuel ? ' style="opacity:0.62;"' : ''}><span class="malus-ico">💀</span><span class="malus-lbl">${esc(cleanLbl)}</span></span>`;
        } else {
          const cls = d
            ? (showPrevDuel ? 'filled' : (d.isBoosted ? 'boosted' : (d.isBull ? 'bull' : (isAct ? 'live' : 'filled'))))
            : '';
          pills += d
            ? `<span class="dart-pill ${cls}"${showPrevDuel ? ' style="opacity:0.72;"' : ''}>${esc(d.label)}</span>`
            : '<span class="dart-pill">•</span>';
        }
      }
    } else if (m === 'naval') {
      const d = p.lastVisit[0];
      const cls = d ? (d.isBull ? 'bull' : 'filled') : '';
      pills = d ? `<span class="dart-pill ${cls}">${esc(d.label)}</span>` : '<span class="dart-pill">•</span>';
    } else if (m === 'minigolf') {
      const doneHole = Array.isArray(p.mgHoles) ? p.mgHoles[g.mgHoleIdx] : null;
      const src = doneHole ? (doneHole.darts || []) : (p.mgCurrentDarts || []);
      if (doneHole) {
        pills += `<span class="badge ${doneHole.total <= 2 ? 'badge-green' : (doneHole.total >= 4 ? 'badge-red' : 'badge-muted')}" style="font-size:10px;padding:2px 6px;">✓ ${doneHole.total}</span>`;
      }
      for (let i = 0; i < 3; i++) {
        const d = src[i];
        if (!d) {
          pills += '<span class="dart-pill">•</span>';
        } else {
          let cls = 'filled';
          if (d.isRampHit || d.baseScore === 1) cls = 'boosted';
          else if (d.isWater || d.isTunnelMiss || d.baseScore >= 5) cls = 'badge-red';
          else if (d.baseScore === 2) cls = 'live';
          pills += `<span class="dart-pill ${cls === 'badge-red' ? 'mg-bad' : cls}">${esc(d.label)}</span>`;
        }
      }
    } else if (m === 'bowling') {
      const fIdx = g.bwFrameIdx || 0;
      const totalF = g.bwCourse ? g.bwCourse.length : 10;
      const curF = (p.bwFrames && p.bwFrames[fIdx]) ? p.bwFrames[fIdx] : { rolls: [] };
      const rolls = curF.rolls || [];
      const isLast = fIdx === totalF - 1;
      const slots = isLast && (rolls[0] === 10 || (rolls.length >= 2 && rolls[0] + rolls[1] === 10)) ? 3 : 2;
      for (let i = 0; i < slots; i++) {
        const val = rolls[i];
        if (val === undefined) {
          pills += '<span class="dart-pill">•</span>';
        } else {
          const isStr = (i === 0 && val === 10) || (isLast && i > 0 && val === 10 && (rolls[i - 1] === 10 || (i === 2 && rolls[0] < 10 && rolls[0] + rolls[1] === 10)));
          const isSp = !isStr && ((i === 1 && rolls[0] < 10 && rolls[0] + val === 10) || (isLast && i === 2 && rolls[0] === 10 && rolls[1] < 10 && rolls[1] + val === 10));
          const sym = isStr ? 'X' : (isSp ? '/' : (val === 0 ? '—' : String(val)));
          const cls = isStr ? 'boosted' : (isSp ? 'live' : (val === 0 ? 'mg-bad' : 'filled'));
          pills += `<span class="dart-pill ${cls}">${sym}</span>`;
        }
      }
    } else {
      const live = isAct && p.turnDarts.length > 0;
      const src = live ? p.turnDarts : p.lastVisit;
      if (!live && p.lastVisitBust) {
        pills += '<span class="badge badge-red" style="font-size:10px;padding:1px 5px;">BUST</span>';
      }
      for (let i = 0; i < 3; i++) {
        const d = src[i];
        pills += d
          ? `<span class="dart-pill ${d.isBull ? 'bull' : (live ? 'live' : 'filled')}">${esc(d.label)}</span>`
          : '<span class="dart-pill">•</span>';
      }
      if ((m === '501' || m === '301') && live) {
        const turnPts = p.turnDarts.reduce((sum, d) => sum + (d.pts || 0), 0);
        pills += `<span class="turn-sum-pill">+${turnPts}</span>`;
      }
    }

    let right = '';
    let extra = '';
    if (m === '501' || m === '301') {
      right = `<span class="badge badge-muted">M ${p.legs}/${g.legsToWin}</span><span class="p-score">${p.score}</span>`;
      if (isAct && !p.isBot) {
        const left = Math.max(1, 3 - p.turnDarts.length);
        const co = getCheckoutRoute(p.score, left, g.outMode);
        if (co) {
          extra = `<div class="checkout-box"><span style="font-size:11px;font-weight:900;color:#6ee7b7;">🎯 CHECKOUT (${left} fl.)</span><div style="display:flex;gap:4px;">${renderCheckoutPills(co)}</div></div>`;
        }
      } else if (!isFin && !p.isBot) {
        const co = getCheckoutRoute(p.score, 3, g.outMode);
        if (co) {
          extra = `<div style="margin-top:5px;"><span class="badge badge-green" style="font-size:10px;">🎯 Finissable : ${co.join(' ')}</span></div>`;
        }
      }
    } else if (m === 'horloge') {
      const maxT = g.horlogeBull ? 21 : 20;
      const done = Math.min(maxT, p.clockTarget - 1);
      const pct = Math.round((done / maxT) * 100);
      const targetTxt = p.clockTarget > maxT
        ? 'Terminé'
        : (p.clockTarget === 21 ? '🎯 Bulle' : 'Cible ' + p.clockTarget);
      right = `<span style="font-size:18px;font-weight:900;color:${isAct ? 'var(--green)' : 'var(--text)'};">${targetTxt}</span>`;
      extra = `<div class="clock-prog-row"><div class="clock-prog-bar"><div class="clock-prog-fill" style="width:${pct}%;"></div></div><span style="font-size:11px;font-weight:800;color:var(--muted);">${done}/${maxT}</span></div>`;
    } else if (m === 'ko') {
      const maxHp = p.maxHp || g.koMaxHp || 100;
      const hp = Math.max(0, p.hp ?? maxHp);
      const hpPct = Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100)));
      const hpBarCls = hpPct <= 25 ? 'is-low' : (hpPct <= 50 ? 'is-mid' : '');
      const hpColor = hp === 0 ? '#fca5a5' : (hpPct <= 25 ? '#fca5a5' : (hpPct <= 50 ? '#fde68a' : (isAct ? 'var(--green)' : 'var(--text)')));
      right = `<span class="badge ${p.rank !== null ? 'badge-red' : 'badge-muted'}">${p.rank !== null ? '💀 K.O.' : `Rd ${p.roundScore}`}</span><span class="p-score" style="color:${hpColor};">${hp} <span style="font-size:12px;font-weight:800;opacity:0.75;">/ ${maxHp} PV</span></span>`;
      const hpBarHtml = `<div class="ko-hp-wrap"><div class="ko-hp-track"><div class="ko-hp-fill ${hpBarCls}" style="width:${hpPct}%;"></div></div></div>`;
      const koInsight = renderCustomInsightHtml(getKoCardInsight(g, p, idx, isAct));
      extra = hpBarHtml + koInsight;
    } else if (m === 'naval') {
      const ships = Array.isArray(p.ships) ? p.ships : [];
      const alive = ships.filter((s) => s.hp > 0).length;
      const aliveColor = alive <= 1 ? '#fca5a5' : (isAct ? 'var(--cyan)' : 'var(--text)');
      right = `<span class="p-score" style="color:${aliveColor};">${alive}<span style="font-size:12px;font-weight:800;opacity:0.75;">/3 ⚓</span></span>`;

      const shipsHtml = `<div class="naval-ships-row">${ships.map((s) => {
        const isSunk = s.hp <= 0;
        const isExposed = isSunk || s.discovered;
        const chipCls = isSunk ? 'is-sunk' : (s.discovered ? 'is-hit' : 'is-hidden');
        const label = isExposed ? `${isSunk ? '💥' : '🔥'} ${s.sector}` : '⚓ ???';
        let pips = '';
        for (let k = 0; k < 3; k++) {
          pips += `<span class="naval-pip ${k >= s.hp ? 'is-lost' : ''}"></span>`;
        }
        return `<span class="naval-ship-chip ${chipCls}"><span>${label}</span><span class="naval-pips">${pips}</span></span>`;
      }).join('')}</div>`;

      const clues = Array.isArray(p.clues) ? p.clues : [];
      const cluesHtml = clues.length > 0
        ? `<div class="naval-clue-bar">${clues.map((c) => `<span class="naval-clue-pill ${c.resolved ? 'is-done' : ''}">📡 ${Array.isArray(c.arcSectors) && c.arcSectors.length ? c.arcSectors.join('·') : `entre ${c.startNum} et ${c.endNum}`}</span>`).join('')}</div>`
        : '';

      extra = shipsHtml + cluesHtml;
    } else if (m === 'decathlon') {
      const status = getDecathlonPlayerStatus(g, p);
      right = `<span class="badge badge-muted">M. gagnées ${p.legs}</span><span class="p-score" style="color:${isAct ? 'var(--purple)' : 'var(--text)'};">${p.score} <span style="font-size:12px;font-weight:800;opacity:0.75;">pt${Math.abs(p.score) > 1 ? 's' : ''}</span></span>`;
      if (p.roundDarts.length > 0 || isAct) {
        const pillCls = status.perfect ? 'is-perfect' : (status.bust || !status.valid ? 'is-bust' : '');
        const txt = p.roundDarts.length > 0 ? status.badgeTxt : 'Prêt pour le défi';
        const det = p.roundDarts.length > 0 && status.detailTxt ? ` • ${status.detailTxt}` : '';
        extra = `<div style="margin-top:6px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><span class="party-live-pill ${pillCls}">${esc(txt)}${esc(det)}</span></div>`;
      }
    } else if (m === 'minigolf') {
      const strokes = p.mgTotalStrokes || 0;
      const holesDone = (p.mgHoles || []).length;
      const parDone = holesDone * 3;
      const diff = strokes - parDone;
      const diffTxt = holesDone > 0 ? formatParDiff(diff) : 'E';
      const parCls = diff < 0 ? 'badge-green' : (diff > 0 ? 'badge-red' : 'badge-muted');
      if (g.minigolfScoring === 'skins') {
        right = `<span class="badge ${parCls}">${strokes} c. (${diffTxt})</span><span class="p-score" style="color:${isAct ? 'var(--green)' : 'var(--text)'};">${p.mgSkins || 0} <span style="font-size:12px;font-weight:800;opacity:0.75;">pt${(p.mgSkins || 0) > 1 ? 's' : ''}</span></span>`;
      } else {
        right = `<span class="badge ${parCls}">Par ${diffTxt}</span><span class="p-score" style="color:${isAct ? 'var(--green)' : 'var(--text)'};">${strokes}</span>`;
      }
      const pen = p.mgWaterPenalties || 0;
      const lastH = holesDone > 0 ? p.mgHoles[holesDone - 1] : null;
      const subParts = [];
      if (pen > 0) subParts.push(`<span class="badge badge-blue" style="font-size:10px;">💧 +${pen} pénalité</span>`);
      if ((p.mgHios || 0) > 0) subParts.push(`<span class="badge badge-amber" style="font-size:10px;">🕳️ ${p.mgHios} HIO</span>`);
      if (lastH) {
        const watTag = lastH.waterPenalties > 0 ? ` (${lastH.baseScore}+${lastH.waterPenalties}💧)` : '';
        subParts.push(`<span style="font-size:10.5px;color:var(--muted);font-weight:700;">T${lastH.holeNumber} : ${lastH.total} coup${lastH.total > 1 ? 's' : ''}${watTag} (${formatParDiff(lastH.parDiff)})</span>`);
      }
      if (subParts.length > 0) {
        extra = `<div style="margin-top:5px;display:flex;align-items:center;gap:5px;flex-wrap:wrap;">${subParts.join('')}</div>`;
      }
    } else if (m === 'bowling') {
      const totalF = g.bwCourse ? g.bwCourse.length : 10;
      const card = computeBowlingScorecard(p.bwFrames, totalF);
      const hasPendingBonus = card.details.some(
        (d) => d.frameScore === null && d.rolls.length > 0 && (d.isStrike || d.isSpare)
      );
      right = `<span class="badge badge-muted"><span class="bw-sym-x">X</span> ${p.bwStrikes || 0} • <span class="bw-sym-sp">/</span> ${p.bwSpares || 0}</span><span class="p-score" style="color:${isAct ? 'var(--amber)' : 'var(--text)'};">${card.liveScore}${hasPendingBonus ? '<span style="font-size:11px;opacity:0.7;">*</span>' : ''}</span>`;
      const recentStart = Math.max(0, (g.bwFrameIdx || 0) - 4);
      const recentEnd = Math.min(totalF, recentStart + 5);
      const miniBoxes = [];
      for (let fi = recentStart; fi < recentEnd; fi++) {
        const d = card.details[fi];
        const f = p.bwFrames && p.bwFrames[fi] ? p.bwFrames[fi] : { rolls: [] };
        const isCur = fi === (g.bwFrameIdx || 0);
        const tag = formatBowlingFrameCompact(f, fi === totalF - 1);
        const bCls = d.isStrike ? 'is-x' : (d.isSpare ? 'is-sp' : '');
        miniBoxes.push(`<span class="bw-mini-frame ${isCur ? 'is-cur' : ''} ${bCls}"><b>M${fi + 1}</b> ${tag}${d.cumScore !== null ? ` · ${d.cumScore}` : ''}</span>`);
      }
      extra = `<div class="bw-mini-strip">${miniBoxes.join('')}</div>`;
    } else {
      const r = g.customRule;
      const neededLegs = getCustomMatchTarget(g);
      const legBadgeCls = neededLegs > r.targetWins ? 'badge-amber' : 'badge-muted';
      right = `<span class="badge ${legBadgeCls}">M ${p.legs}/${neededLegs}</span><span class="p-score">${p.roundScore}</span>`;
      extra = renderCustomInsightHtml(getCustomCardInsight(g, p, idx, isAct));
    }

    const headerTitle = isTeam ? `${isAct ? '▶ ' : ''}${esc(p.name)} — ${esc(curMem)}` : esc(p.name);
    let hitAnimCls = '';
    const isVictim = koEv && (Array.isArray(koEv.victimIds) ? koEv.victimIds.includes(idx) : koEv.victimIdx === idx);
    if (isFreshKoEv && isVictim) {
      hitAnimCls = (koEv.type === 'crit' || koEv.type === 'ko') ? ' is-ko-crit' : ' is-ko-hit';
    }
    const cardCls = (isBullAlert
      ? 'is-danger'
      : (isAct ? (p.isBot ? 'is-bot-active' : 'is-active') : (isFin ? 'is-finished' : ''))) + hitAnimCls;
    const navalMissBtn = m === 'naval'
      ? `<button type="button" class="naval-hist-btn" data-action="naval-miss-history" data-idx="${idx}" title="Secteurs vides déjà touchés">💧 ${(p.revealedMisses || []).length}</button>`
      : '';

    return `
      <div id="p-card-${idx}" class="p-card ${cardCls}">
        <div class="p-card-top">
          <div class="p-card-id">
            <span class="p-name">${headerTitle}</span>
            ${navalMissBtn}
            ${p.rank !== null ? `<span class="badge badge-amber" style="font-size:10px;">${rankBadge(p.rank)}</span>` : ''}
          </div>
          <div style="display:flex;align-items:center;gap:8px;">${right}</div>
        </div>
        ${isTeam && nextMem ? `<div style="font-size:11px;color:var(--muted);margin-top:3px;">Suiv. : ${esc(nextMem)}</div>` : ''}
        ${extra}
        <div class="p-stats-row">
          <div class="darts-strip">${pills}</div>
          <span class="avg-badge">${m === 'horloge' ? `${p.totalDarts} fl.` : (m === 'naval' ? `${p.navalHits || 0}/${p.navalShots || 0} touches` : (m === 'minigolf' ? ((p.mgHoles || []).length > 0 ? `${(p.mgTotalStrokes / p.mgHoles.length).toFixed(1)}/trou` : 'Par 3') : (m === 'bowling' ? `${p.bwTotalPins || 0} quilles` : `Moy. ${avg}`)))}</span>
        </div>
      </div>
    `;
  }).join('');

  if (scroll && g.players.length > 2) {
    const el = document.getElementById('p-card-' + g.activeIdx);
    if (el) requestAnimationFrame(() => el.scrollIntoView({ behavior: 'auto', block: 'nearest' }));
  }
}

export function renderCricketBoard(scroll) {
  const g = state.game;
  const wrap = document.getElementById('cricket-board');
  const act = g.players[g.activeIdx];

  const ths = g.players.map((p, idx) => `
    <th id="ck-col-${idx}" class="col-player ${idx === g.activeIdx ? 'col-active' : ''}">
      <div style="font-size:12px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.name)}</div>
      <div style="font-size:17px;font-weight:900;color:${idx === g.activeIdx ? 'var(--green)' : 'var(--text)'};">${p.score}</div>
    </th>
  `).join('');

  const rows = CRICKET_TARGETS.map((t) => {
    const tds = g.players.map((p, idx) => {
      const mk = Math.min(3, p.marks[t] || 0);
      const sym = mk === 0 ? '·' : (mk === 1 ? '/' : (mk === 2 ? 'X' : '⊗'));
      return `<td class="col-player ${idx === g.activeIdx ? 'col-active' : ''}"><span class="ck-mark ck-${mk}">${sym}</span></td>`;
    }).join('');
    return `<tr><td class="col-target">${t === 25 ? '🎯' : t}</td>${tds}</tr>`;
  }).join('');

  let pills = '';
  for (let i = 0; i < 3; i++) {
    const d = act.turnDarts[i];
    pills += d
      ? `<span class="dart-pill ${d.isBull ? 'bull' : 'live'}">${esc(d.label)}</span>`
      : '<span class="dart-pill">•</span>';
  }

  let prevVisitHtml = '';
  if (act.turnDarts.length === 0 && g.players.length > 1) {
    const n = g.players.length;
    for (let s = 1; s < n; s++) {
      const prevP = g.players[(g.activeIdx - s + n) % n];
      if (prevP && Array.isArray(prevP.lastVisit) && prevP.lastVisit.length > 0) {
        const lbls = prevP.lastVisit.map((d) => esc(d.label)).join(' • ');
        prevVisitHtml = `<div style="font-size:10.5px;color:var(--muted);font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Préc. ${esc(prevP.name)} : ${lbls}</div>`;
        break;
      }
    }
  }

  wrap.innerHTML = `
    <div class="cricket-scroll">
      <table class="cricket-table">
        <thead><tr><th class="col-target">Cible</th>${ths}</tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <div class="cricket-active-bar" style="gap:8px;">
      <div style="min-width:0;display:flex;flex-direction:column;gap:1px;">
        <strong style="font-size:12px;color:var(--green);">▶ ${esc(act.name)}</strong>
        ${prevVisitHtml}
      </div>
      <div style="display:flex;gap:5px;flex-shrink:0;">${pills}</div>
    </div>
  `;

  if (scroll && g.players.length > 2) {
    const el = document.getElementById('ck-col-' + g.activeIdx);
    if (el) requestAnimationFrame(() => el.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' }));
  }
}

export function renderHorlogeKeypad() {
  const g = state.game;
  const p = g.players[g.activeIdx];
  const t = p.clockTarget;
  document.getElementById('horloge-banner').innerHTML =
    `<span>Tour : <strong style="color:#fff;">${esc(p.name)}</strong></span><span style="color:var(--green);">Cible : ${t === 21 ? 'Bulle' : t}</span>`;

  const grid = document.getElementById('horloge-grid');
  if (t === 21) {
    grid.className = 'clock-hit-grid cols-2';
    grid.innerHTML = `
      <button class="clock-big-btn cb-simple" data-action="input-horloge" data-steps="1"><strong>Bulle 25</strong><span style="font-size:11px;">Terminer</span></button>
      <button class="clock-big-btn cb-bull50" data-action="input-horloge" data-steps="2"><strong>Bulle 50</strong><span style="font-size:11px;">Terminer</span></button>
    `;
  } else if (!g.horlogeFast) {
    grid.className = 'clock-hit-grid cols-1';
    grid.innerHTML = `
      <button class="clock-big-btn cb-simple" data-action="input-horloge" data-steps="1"><strong style="font-size:19px;">Simple ${t}</strong><span style="font-size:12px;">+1 cible</span></button>
    `;
  } else {
    grid.className = 'clock-hit-grid cols-3';
    grid.innerHTML = `
      <button class="clock-big-btn cb-simple" data-action="input-horloge" data-steps="1"><strong>Simple ${t}</strong><span style="font-size:11px;">+1</span></button>
      <button class="clock-big-btn cb-double" data-action="input-horloge" data-steps="2"><strong>Double ${t}</strong><span style="font-size:11px;">+2</span></button>
      <button class="clock-big-btn cb-triple" data-action="input-horloge" data-steps="3"><strong>Triple ${t}</strong><span style="font-size:11px;">+3</span></button>
    `;
  }
}

function renderNavalSvg(type) {
  if (type === 'miss' || type === 'already-sunk') {
    return `
      <svg class="naval-art-svg" viewBox="0 0 66 52" aria-hidden="true">
        <defs>
          <linearGradient id="nw1" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0284c7" stop-opacity="0.35"/>
            <stop offset="100%" stop-color="#0f172a" stop-opacity="0.9"/>
          </linearGradient>
        </defs>
        <rect x="0" y="31" width="66" height="21" fill="url(#nw1)"/>
        <path d="M2 32 Q11 28 20 32 T38 32 T56 32 T66 32" fill="none" stroke="#38bdf8" stroke-width="1.6"/>
        <ellipse class="anim-naval-splash" cx="33" cy="34" rx="14" ry="4" fill="none" stroke="#7dd3fc" stroke-width="1.5"/>
        <circle class="anim-naval-bubble" cx="25" cy="30" r="1.8" fill="#bae6fd"/>
        <circle class="anim-naval-bubble" cx="41" cy="29" r="1.5" fill="#bae6fd" style="animation-delay:0.25s;"/>
        <g class="anim-naval-dart">
          <line x1="33" y1="6" x2="33" y2="33" stroke="#e2e8f0" stroke-width="2.4" stroke-linecap="round"/>
          <polygon points="33,36 29.5,29 36.5,29" fill="#94a3b8"/>
          <polygon points="33,6 27,13 33,11 39,13" fill="#ef4444"/>
        </g>
      </svg>`;
  }
  if (type === 'hit') {
    return `
      <svg class="naval-art-svg" viewBox="0 0 66 52" aria-hidden="true">
        <rect x="0" y="35" width="66" height="17" fill="rgba(14,116,144,0.35)"/>
        <g class="anim-naval-rock">
          <polygon points="14,35 52,35 46,43 20,43" fill="#64748b" stroke="#cbd5e1" stroke-width="1.2"/>
          <rect x="25" y="25" width="16" height="10" rx="2" fill="#475569" stroke="#cbd5e1" stroke-width="1"/>
          <rect x="30" y="18" width="5" height="7" fill="#334155"/>
          <circle cx="43" cy="23" r="6" fill="#f59e0b" opacity="0.9"/>
          <polygon points="43,14 45,20 51,20 46,24 48,30 43,26 38,30 40,24 35,20 41,20" fill="#fde047"/>
        </g>
        <path d="M2 38 Q12 34 22 38 T42 38 T64 38" fill="none" stroke="#38bdf8" stroke-width="1.6"/>
      </svg>`;
  }
  if (type === 'sunk') {
    return `
      <svg class="naval-art-svg" viewBox="0 0 66 52" aria-hidden="true">
        <rect x="0" y="33" width="66" height="19" fill="rgba(14,116,144,0.38)"/>
        <g class="anim-naval-sink">
          <polygon points="14,30 50,30 44,38 20,38" fill="#475569" stroke="#fca5a5" stroke-width="1.2"/>
          <rect x="26" y="21" width="14" height="9" rx="2" fill="#334155"/>
          <line x1="33" y1="12" x2="33" y2="21" stroke="#cbd5e1" stroke-width="1.8"/>
          <circle cx="38" cy="23" r="5" fill="#ef4444" opacity="0.85"/>
        </g>
        <circle class="anim-naval-bubble" cx="24" cy="34" r="2" fill="#bae6fd"/>
        <circle class="anim-naval-bubble" cx="42" cy="32" r="2.2" fill="#7dd3fc" style="animation-delay:0.35s;"/>
        <path d="M2 35 Q12 31 22 35 T42 35 T64 35" fill="none" stroke="#38bdf8" stroke-width="1.8"/>
      </svg>`;
  }
  if (type === 'clue') {
    return `
      <svg class="naval-art-svg" viewBox="0 0 66 52" aria-hidden="true">
        <circle cx="33" cy="26" r="20" fill="rgba(6,182,212,0.08)" stroke="#0891b2" stroke-width="1.2"/>
        <circle cx="33" cy="26" r="12" fill="none" stroke="#0891b2" stroke-width="1" stroke-dasharray="2 2"/>
        <line x1="13" y1="26" x2="53" y2="26" stroke="rgba(103,232,249,0.35)" stroke-width="1"/>
        <line x1="33" y1="6" x2="33" y2="46" stroke="rgba(103,232,249,0.35)" stroke-width="1"/>
        <circle class="anim-naval-sonar" cx="33" cy="26" r="6" fill="none" stroke="#22d3ee" stroke-width="1.8"/>
        <circle cx="33" cy="26" r="3.2" fill="#10b981"/>
        <circle cx="42" cy="18" r="2.6" fill="#fbbf24"/>
      </svg>`;
  }
  return `
    <svg class="naval-art-svg" viewBox="0 0 66 52" aria-hidden="true">
      <rect x="0" y="34" width="66" height="18" fill="rgba(14,116,144,0.32)"/>
      <polygon points="15,34 51,34 45,42 21,42" fill="#334155" stroke="#67e8f9" stroke-width="1.2"/>
      <rect x="26" y="24" width="14" height="10" rx="2" fill="#1e293b" stroke="#67e8f9" stroke-width="1"/>
      <line x1="33" y1="13" x2="33" y2="24" stroke="#94a3b8" stroke-width="1.8"/>
      <polygon points="33,13 42,16 33,19" fill="#22d3ee"/>
      <path d="M2 37 Q12 33 22 37 T42 37 T64 37" fill="none" stroke="#38bdf8" stroke-width="1.6"/>
    </svg>`;
}

function renderNavalArenaUI(g) {
  const slot = document.getElementById('naval-arena-slot');
  if (!slot) return;
  if (g.mode !== 'naval') {
    slot.classList.add('hidden');
    slot.innerHTML = '';
    return;
  }

  slot.classList.remove('hidden');
  const ev = g.navalEvent;
  if (!ev) {
    const act = g.players[g.activeIdx];
    slot.innerHTML = `
      <div class="naval-scene-card">
        <div class="naval-art-box">${renderNavalSvg('ready')}</div>
        <div style="min-width:0;flex:1;">
          <div class="naval-scene-kicker" style="color:#67e8f9;">⚓ Flottes prêtes</div>
          <div class="naval-scene-title">À ${esc(act ? act.name : 'Joueur 1')} de tirer !</div>
          <div class="naval-scene-sub">1 fléchette par tour • Bulle (25/50) = indice radar</div>
        </div>
      </div>
    `;
    return;
  }

  let cls = '';
  let kicker = '';
  let kickerColor = '#67e8f9';
  let title = '';
  let sub = '';

  if (ev.type === 'miss' || ev.type === 'already-sunk') {
    cls = 'is-miss';
    kicker = ev.type === 'already-sunk' ? '⚓ Épave déjà coulée' : '💦 Dans l’eau !';
    kickerColor = '#7dd3fc';
    title = ev.sector === 0
      ? 'Fléchette hors cible (0)'
      : `Plouf en secteur ${ev.sector} !`;
    sub = ev.type === 'already-sunk'
      ? `${esc(ev.attackerName)} touche une épave déjà coulée`
      : `${esc(ev.attackerName)} n'a touché aucun navire`;
  } else if (ev.type === 'hit') {
    cls = 'is-hit';
    kicker = `🎯 Navire touché (−${ev.dmg} PV)`;
    kickerColor = '#fde68a';
    title = `Secteur ${ev.sector} touché !`;
    sub = `${esc(ev.defenderName)} : navire repéré (${ev.hpLeft} PV restant${ev.hpLeft > 1 ? 's' : ''})`;
  } else if (ev.type === 'sunk') {
    cls = 'is-sunk';
    kicker = ev.oneShot ? '💥 COULÉ EN 1 COUP !' : '💥 BATEAU COULÉ !';
    kickerColor = '#fca5a5';
    title = `Secteur ${ev.sector} : bateau détruit !`;
    sub = `${esc(ev.defenderName)} : ${ev.remaining} bateau${ev.remaining > 1 ? 'x' : ''} restant${ev.remaining > 1 ? 's' : ''}`;
  } else if (ev.type === 'clue') {
    cls = 'is-clue';
    kicker = `📡 Indice Radar (${ev.mult === 2 ? 'Bulle 50' : 'Bulle 25'})`;
    kickerColor = '#67e8f9';
    if (ev.clue) {
      const arcTxt = Array.isArray(ev.clue.arcSectors) && ev.clue.arcSectors.length
        ? ev.clue.arcSectors.join(' · ')
        : `entre ${ev.clue.startNum} et ${ev.clue.endNum}`;
      title = `Zone : ${arcTxt}`;
      sub = `${esc(ev.attackerName)} scanne ${ev.clue.span} secteurs voisins`;
    } else {
      title = 'Flotte ennemie déjà localisée !';
      sub = `${esc(ev.attackerName)} connaît déjà les navires restants`;
    }
  }

  slot.innerHTML = `
    <div class="naval-scene-card ${cls}" data-ev="${esc(String(ev.id || ''))}">
      <div class="naval-art-box">${renderNavalSvg(ev.type)}</div>
      <div style="min-width:0;flex:1;">
        <div class="naval-scene-kicker" style="color:${kickerColor};">${kicker}</div>
        <div class="naval-scene-title">${title}</div>
        <div class="naval-scene-sub">${sub}</div>
      </div>
    </div>
  `;
}

export function openNavalMissHistory(idx) {
  const g = state.game;
  if (!g || g.mode !== 'naval') return;
  const p = g.players[idx];
  if (!p) return;
  const misses = Array.isArray(p.revealedMisses) ? p.revealedMisses : [];
  const missSet = new Set(misses);

  const gridHtml = Array.from({ length: 20 }, (_, i) => i + 1).map((n) => {
    const isHitEmpty = missSet.has(n);
    return `<div class="naval-miss-cell ${isHitEmpty ? 'is-empty' : ''}">${isHitEmpty ? `💧${n}` : n}</div>`;
  }).join('');

  const orderHtml = misses.length > 0
    ? `<div style="margin-top:10px;font-size:12px;color:#cbd5e1;"><strong>Ordre des tirs à l'eau :</strong> ${misses.join(' → ')}</div>`
    : '<div style="margin-top:8px;font-size:12px;color:var(--muted);">Aucun secteur vide touché pour le moment.</div>';

  openModal(
    `💧 Tirs dans l'eau — ${p.name}`,
    `<div style="font-size:12.5px;color:#cbd5e1;">Secteurs vides déjà explorés par <strong>${esc(p.name)}</strong> (${misses.length}/20) :</div><div class="naval-miss-grid">${gridHtml}</div>${orderHtml}`,
    [{ label: 'Fermer', cls: 'btn-primary' }],
    false,
    { dismissible: true }
  );
}

function renderKoSvg(type) {
  if (type === 'tie') {
    return `
      <svg class="ko-art-svg" viewBox="0 0 64 50" aria-hidden="true">
        <g class="anim-ko-shield">
          <path d="M32 6 L50 13 V26 C50 36 42 43 32 46 C22 43 14 36 14 26 V13 Z" fill="rgba(59,130,246,0.22)" stroke="#60a5fa" stroke-width="2"/>
          <path d="M24 25 L30 31 L41 19" fill="none" stroke="#93c5fd" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        </g>
      </svg>`;
  }
  if (type === 'light') {
    return `
      <svg class="ko-art-svg" viewBox="0 0 64 50" aria-hidden="true">
        <line x1="6" y1="22" x2="20" y2="22" stroke="#fde68a" stroke-width="2" stroke-linecap="round" opacity="0.7"/>
        <line x1="9" y1="28" x2="22" y2="28" stroke="#fde68a" stroke-width="1.6" stroke-linecap="round" opacity="0.5"/>
        <g class="anim-ko-jab">
          <rect x="20" y="16" width="22" height="17" rx="8" fill="#f59e0b" stroke="#fef3c7" stroke-width="1.4"/>
          <rect x="16" y="19" width="7" height="11" rx="2" fill="#b45309"/>
          <circle cx="48" cy="24" r="5" fill="#fde047" opacity="0.85"/>
        </g>
      </svg>`;
  }
  if (type === 'heavy') {
    return `
      <svg class="ko-art-svg" viewBox="0 0 64 50" aria-hidden="true">
        <circle class="anim-ko-ring" cx="42" cy="25" r="7" fill="none" stroke="#fbbf24" stroke-width="2"/>
        <g class="anim-ko-hook">
          <rect x="16" y="14" width="25" height="20" rx="9" fill="#ea580c" stroke="#fed7aa" stroke-width="1.5"/>
          <rect x="11" y="18" width="7" height="12" rx="2" fill="#9a3412"/>
          <polygon points="46,13 48,19 54,19 49,23 51,29 46,25 41,29 43,23 38,19 44,19" fill="#fde047"/>
        </g>
      </svg>`;
  }
  return `
    <svg class="ko-art-svg" viewBox="0 0 64 50" aria-hidden="true">
      <circle class="anim-ko-ring" cx="38" cy="25" r="8" fill="none" stroke="#ef4444" stroke-width="2.2"/>
      <g class="anim-ko-boom">
        <polygon points="40,6 44,17 56,15 47,24 55,34 44,31 39,43 34,32 23,35 30,25 22,16 33,18" fill="#ef4444" opacity="0.9"/>
        <rect x="12" y="15" width="23" height="18" rx="8" fill="#dc2626" stroke="#fecaca" stroke-width="1.5"/>
        <polygon points="40,14 42,20 48,20 43,24 45,30 40,26 35,30 37,24 32,20 38,20" fill="#fef08a"/>
      </g>
    </svg>`;
}

function renderDecathlonSvg(category) {
  if (category === 'cap') {
    return `
      <svg class="party-art-svg" viewBox="0 0 60 48" aria-hidden="true">
        <g class="anim-party-float">
          <circle cx="28" cy="27" r="13" fill="#1e293b" stroke="#f59e0b" stroke-width="2"/>
          <path d="M35 16 Q41 9 47 12" fill="none" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round"/>
          <polygon points="48,7 50,11 54,11 51,14 52,18 48,15 44,18 45,14 42,11 46,11" fill="#ef4444"/>
          <text x="28" y="31" text-anchor="middle" fill="#fde68a" font-size="11" font-weight="900">MAX</text>
        </g>
      </svg>`;
  }
  if (category === 'contract') {
    return `
      <svg class="party-art-svg" viewBox="0 0 60 48" aria-hidden="true">
        <g class="anim-party-float">
          <rect x="13" y="8" width="34" height="32" rx="7" fill="rgba(16,185,129,0.18)" stroke="#10b981" stroke-width="2"/>
          <path d="M21 24 L27 30 L39 17" fill="none" stroke="#6ee7b7" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
        </g>
      </svg>`;
  }
  if (category === 'closest') {
    return `
      <svg class="party-art-svg" viewBox="0 0 60 48" aria-hidden="true">
        <g class="anim-party-float">
          <circle cx="30" cy="24" r="16" fill="none" stroke="#60a5fa" stroke-width="1.8"/>
          <circle cx="30" cy="24" r="10" fill="none" stroke="#93c5fd" stroke-width="1.6"/>
          <circle cx="30" cy="24" r="4" fill="#ef4444"/>
        </g>
      </svg>`;
  }
  if (category === 'target') {
    return `
      <svg class="party-art-svg" viewBox="0 0 60 48" aria-hidden="true">
        <g class="anim-party-spin">
          <circle cx="30" cy="24" r="15" fill="none" stroke="#a855f7" stroke-width="2" stroke-dasharray="6 4"/>
        </g>
        <line x1="12" y1="24" x2="48" y2="24" stroke="#e9d5ff" stroke-width="1.5"/>
        <line x1="30" y1="6" x2="30" y2="42" stroke="#e9d5ff" stroke-width="1.5"/>
        <circle cx="30" cy="24" r="4.5" fill="#fbbf24"/>
      </svg>`;
  }
  return `
    <svg class="party-art-svg" viewBox="0 0 60 48" aria-hidden="true">
      <g class="anim-party-float">
        <polygon points="30,6 35,17 47,18 38,26 40,38 30,32 20,38 22,26 13,18 25,17" fill="#fbbf24" stroke="#fef3c7" stroke-width="1.5"/>
      </g>
    </svg>`;
}

function renderDecathlonArenaUI(g) {
  const slot = document.getElementById('decathlon-arena-slot');
  if (!slot) return;
  if (g.mode !== 'decathlon') {
    lastAnimatedDecathlonKey = null;
    slot.classList.add('hidden');
    slot.innerHTML = '';
    return;
  }

  slot.classList.remove('hidden');
  const ch = getDecathlonChallengeById(g.decathlonChallengeId);
  const stageKey = `${g.legNumber}_${ch.id}`;
  const isFreshStage = stageKey !== lastAnimatedDecathlonKey;
  if (isFreshStage) lastAnimatedDecathlonKey = stageKey;

  const ev = g.lastDecathlonEvent;
  let resultBannerHtml = '';
  if (ev) {
    const winTxt = ev.winners.length > 0
      ? `${ev.winners.map((w) => esc(w)).join(' & ')} (+${ev.maxAwarded} pts)`
      : 'Aucun point marqué';
    const breakdownTxt = Array.isArray(ev.results) && ev.results.length > 0
      ? ev.results.map((r) => `${esc(r.name)} ${r.awarded > 0 ? '+' + r.awarded : '0'}${r.perfect ? ' 🌟' : ''}`).join(' • ')
      : '';
    const hasPerfect = Array.isArray(ev.results) && ev.results.some((r) => r.perfect);
    resultBannerHtml = `
      <div class="party-result-banner">
        <div style="min-width:0;flex:1;">
          <div style="font-size:10px;font-weight:900;color:#6ee7b7;text-transform:uppercase;">🏆 Manche ${ev.roundNumber} terminée${hasPerfect ? ' • 🌟 Parfait !' : ''}</div>
          <div style="font-size:12px;font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(ev.challengeTitle)} • ${winTxt}</div>
          ${breakdownTxt ? `<div style="font-size:10.5px;font-weight:700;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;">${breakdownTxt}</div>` : ''}
        </div>
      </div>
    `;
  }

  const catCls = ch.category === 'cap'
    ? 'is-cap'
    : (ch.category === 'contract' ? 'is-contract' : (ch.category === 'closest' ? 'is-closest' : ''));

  slot.innerHTML = `
    ${resultBannerHtml}
    <div class="party-stage-card ${catCls}${isFreshStage ? ' anim-stage' : ''}">
      <div class="party-art-box">${renderDecathlonSvg(ch.category)}</div>
      <div style="min-width:0;flex:1;">
        <div class="party-stage-top">
          <span class="party-stage-kicker">🎪 Épreuve ${g.legNumber}/${g.legsToWin}</span>
          <div class="party-stage-badges">
            <span class="party-zero-pill ${ch.zeroEliminates ? 'is-elim' : 'is-safe'}">${ch.zeroEliminates ? '☠️ 0 élim.' : '0 toléré'}</span>
            <span class="party-stage-badge">${esc(ch.badge)}</span>
          </div>
        </div>
        <div class="party-stage-title">${esc(ch.title)}</div>
        <div class="party-stage-rule">${esc(ch.ruleShort)}</div>
      </div>
    </div>
  `;
}

function renderKoArenaUI(g) {
  const slot = document.getElementById('ko-arena-slot');
  if (!slot) return;
  if (g.mode !== 'ko') {
    lastAnimatedKoEventId = null;
    slot.classList.add('hidden');
    slot.innerHTML = '';
    return;
  }

  const ev = g.lastCombatEvent;
  if (!ev) {
    slot.classList.add('hidden');
    slot.innerHTML = '';
    return;
  }

  slot.classList.remove('hidden');
  const isFresh = !!(ev.id && ev.id !== lastAnimatedKoEventId);
  if (isFresh) lastAnimatedKoEventId = ev.id;

  if (ev.type === 'tie') {
    const animCls = isFresh ? ' anim-pop' : '';
    const tieTxt = ev.hits !== undefined
      ? `Égalité à ${ev.leaderScore ?? ev.scoreA} pts • Aucun dégât`
      : `Égalité (${ev.scoreA} - ${ev.scoreB}) • Aucun dégât`;
    slot.innerHTML = `
      <div class="ko-arena-card is-tie${animCls}">
        <div class="ko-art-box">${renderKoSvg('tie')}</div>
        <div style="min-width:0;flex:1;">
          <div class="ko-arena-kicker" style="color:#93c5fd;">🛡️ Double garde</div>
          <div class="ko-arena-sub">${tieTxt}</div>
        </div>
        <span class="ko-dmg-badge is-tie">0 PV</span>
      </div>
    `;
    return;
  }

  const isKoEv = ev.type === 'ko';
  const isCrit = ev.type === 'crit' || isKoEv;
  const cardCls = isKoEv ? 'is-ko' : (isCrit ? 'is-crit' : 'is-hit');
  const animCls = isFresh ? (isCrit ? ' anim-crit' : ' anim-pop') : '';
  const kicker = isKoEv
    ? '💀 K.O. SUR LE RING !'
    : (ev.type === 'crit'
      ? '💥 COUP CRITIQUE !'
      : (ev.type === 'heavy' ? '🥊 COUP PUISSANT !' : '👊 TOUCHE !'));
  const kickerColor = isCrit ? '#fca5a5' : '#fde68a';
  const hits = Array.isArray(ev.hits) ? ev.hits : [];

  let subHtml = '';
  if (hits.length <= 1) {
    const isPlural = Array.isArray(ev.leaderNames) ? ev.leaderNames.length > 1 : String(ev.attackerName || '').includes(' & ');
    subHtml = `<div class="ko-arena-sub"><strong>${esc(ev.attackerName)}</strong> frappe${isPlural ? 'nt' : ''} <strong>${esc(ev.victimName)}</strong> <span style="white-space:nowrap;">(${ev.attackerScore} vs ${ev.victimScore})</span></div>`;
  } else {
    const pills = hits.map((h) => `<span class="ko-hit-pill ${h.isCrit || h.ko ? 'is-crit' : ''}">${esc(h.name)} -${h.dmg} PV${h.ko ? ' 💀' : ''}</span>`).join('');
    subHtml = `<div class="ko-arena-sub"><strong>${esc(ev.attackerName)}</strong> mène (${ev.leaderScore} pts)</div><div class="ko-hits-pills">${pills}</div>`;
  }

  slot.innerHTML = `
    <div class="ko-arena-card ${cardCls}${animCls}">
      <div class="ko-art-box">${renderKoSvg(ev.type)}</div>
      <div style="min-width:0;flex:1;">
        <div class="ko-arena-kicker" style="color:${kickerColor};">${kicker}</div>
        ${subHtml}
      </div>
      <span class="ko-dmg-badge ${isCrit ? 'is-crit' : 'is-hit'}">-${ev.dmg} PV</span>
    </div>
  `;
}

function renderBoostedSectorUI(g) {
  const slot = document.getElementById('boosted-sector-slot');
  const hasBoost = (g.mode === 'custom' && g.customRule && g.customRule.boostedSector)
    || (g.mode === 'ko' && g.koBoostedSector);
  const bs = (hasBoost && g.boostedSector) ? g.boostedSector : null;

  if (slot) {
    if (!bs) {
      slot.classList.add('hidden');
      slot.innerHTML = '';
    } else {
      const s1 = bs.num * bs.mult;
      const s2 = bs.num * 2 * bs.mult;
      const s3 = bs.num * 3 * bs.mult;
      const malusNums = getMalusNums(bs);
      slot.classList.remove('hidden');
      if (malusNums.length > 0) {
        const malusPills = malusNums.map((n) => `<span class="bm-sym-pill is-malus">${n}</span>`).join('');
        slot.innerHTML = `
          <div class="boost-card has-malus">
            <div class="bm-sym-top">
              <div class="bm-sym-col">
                <div class="bm-sym-kicker is-bonus">⚡ BONUS</div>
                <div class="bm-sym-pills">
                  <span class="bm-sym-pill">${bs.num}</span>
                  <span class="bm-sym-pill is-mult">×${bs.mult}</span>
                </div>
                <div class="bm-sym-sub">S:${s1} • D:${s2} • T:${s3}</div>
              </div>
              <div class="bm-sym-divider" aria-hidden="true"></div>
              <div class="bm-sym-col">
                <div class="bm-sym-kicker is-malus">💀 MALUS</div>
                <div class="bm-sym-pills">${malusPills}</div>
                <div class="bm-sym-sub is-malus">0 point</div>
              </div>
            </div>
          </div>
        `;
      } else {
        slot.innerHTML = `
          <div class="boost-card">
            <div class="boost-info">
              <div class="boost-kicker">⚡ Bonus</div>
              <div class="boost-values">S:${s1} • D:${s2} • T:${s3}</div>
            </div>
            <div class="boost-pills">
              <div class="boost-pill">
                <div class="boost-pill-lbl">Secteur</div>
                <div class="boost-pill-val">${bs.num}</div>
              </div>
              <div class="boost-pill is-mult">
                <div class="boost-pill-lbl">Boost</div>
                <div class="boost-pill-val">×${bs.mult}</div>
              </div>
            </div>
          </div>
        `;
      }
    }
  }

  const malusSet = new Set(bs ? getMalusNums(bs) : []);
  document.querySelectorAll('#num-grid .key-btn').forEach((btn) => {
    const val = Number(btn.dataset.val);
    const active = !!(bs && val === bs.num);
    const isMalus = malusSet.has(val);
    btn.classList.toggle('is-boosted', active);
    btn.classList.toggle('is-malus', isMalus);
    const oldTag = btn.querySelector('.key-boost-tag');
    if (oldTag) oldTag.remove();
    const oldMalus = btn.querySelector('.key-malus-tag');
    if (oldMalus) oldMalus.remove();
    if (active) {
      const tag = document.createElement('span');
      tag.className = 'key-boost-tag';
      tag.textContent = `×${bs.mult}`;
      btn.appendChild(tag);
    } else if (isMalus) {
      const mTag = document.createElement('span');
      mTag.className = 'key-malus-tag';
      mTag.textContent = '💀0';
      btn.appendChild(mTag);
    }
  });
}

export function renderGame(scroll) {
  const g = state.game;
  if (!g) return;
  const m = g.mode;
  const titleEl = document.getElementById('game-title');
  const subEl = document.getElementById('game-sub');

  if (m === '501' || m === '301') {
    titleEl.textContent = m + (g.isTeamMode ? ' Équipes' : '');
    subEl.textContent = `M.${g.legNumber} • ${g.outMode === 'straight' ? 'Straight Out' : 'Double Out'}`;
  } else if (m === 'cricket') {
    titleEl.textContent = g.cricketVariant === 'classic' ? 'Cricket Classique' : 'Cricket Cut-Throat';
    subEl.textContent = '20 à 15 + Bulle';
  } else if (m === 'horloge') {
    titleEl.textContent = "Tour de l'Horloge";
    subEl.textContent = (g.horlogeBull ? '1→20 + Bulle' : '1→20') + ' • ' + (g.horlogeFast ? 'Rapide' : 'Classique');
  } else if (m === 'ko') {
    const aliveCount = g.players.filter((pl) => pl.rank === null).length;
    titleEl.textContent = `🥊 Boxe (${g.koMaxHp || 100} PV)`;
    subEl.textContent = `Rd ${g.legNumber} • ${aliveCount} en lice`;
  } else if (m === 'naval') {
    titleEl.textContent = '⚓ Bataille navale';
    subEl.textContent = `Tour ${g.legNumber} • 1 flèche/tour`;
  } else if (m === 'decathlon') {
    titleEl.textContent = '🎪 Party';
    subEl.textContent = `M.${g.legNumber}/${g.legsToWin} • ${g.players.length} j.`;
  } else if (m === 'minigolf') {
    const holeIdx = (g.mgHoleIdx || 0) + 1;
    const totalH = g.mgCourse ? g.mgCourse.length : 9;
    titleEl.textContent = `⛳ Mini-Golf (${totalH}T)`;
    subEl.textContent = `Trou ${holeIdx}/${totalH} • ${g.minigolfScoring === 'skins' ? 'Trou/trou' : `Par ${totalH * 3}`}`;
  } else if (m === 'bowling') {
    const fIdx = (g.bwFrameIdx || 0) + 1;
    const totalF = g.bwCourse ? g.bwCourse.length : 10;
    titleEl.textContent = `🎳 Bowling (${totalF}M)`;
    subEl.textContent = `M.${fIdx}/${totalF} • Max ${totalF * 30}`;
  } else {
    titleEl.textContent = g.customRule.name;
    subEl.textContent = `M.${g.legNumber} • 1er à ${g.customRule.targetWins}${g.customRule.twoAhead ? ' (éc.2)' : ''}`;
  }

  const botActive = isBotTurnNow(g);
  const undoBtn = document.getElementById('undo-btn');
  if (undoBtn) {
    const allowUndo = canUndoHumanNow(g);
    undoBtn.style.opacity = allowUndo ? '1' : '0.38';
    undoBtn.style.pointerEvents = allowUndo ? 'auto' : 'none';
  }

  const botBanner = document.getElementById('bot-banner');
  if (botBanner) {
    botBanner.classList.toggle('hidden', !botActive);
    if (botActive) botBanner.textContent = `${g.players[g.activeIdx].name} joue sa fléchette...`;
  }

  document.getElementById('game-board').classList.toggle('hidden', m === 'cricket');
  document.getElementById('cricket-board').classList.toggle('hidden', m !== 'cricket');

  const kpStd = document.getElementById('keypad-standard');
  const kpCk = document.getElementById('keypad-cricket');
  const kpHor = document.getElementById('keypad-horloge');
  const kpMg = document.getElementById('keypad-minigolf');
  const kpBw = document.getElementById('keypad-bowling');
  kpStd.classList.toggle('hidden', m === 'cricket' || m === 'horloge' || m === 'minigolf' || m === 'bowling');
  kpCk.classList.toggle('hidden', m !== 'cricket');
  kpHor.classList.toggle('hidden', m !== 'horloge');
  if (kpMg) kpMg.classList.toggle('hidden', m !== 'minigolf');
  if (kpBw) kpBw.classList.toggle('hidden', m !== 'bowling');
  kpStd.classList.toggle('is-locked', botActive);
  kpCk.classList.toggle('is-locked', botActive);
  kpHor.classList.toggle('is-locked', botActive);
  if (kpMg) kpMg.classList.toggle('is-locked', botActive);
  if (kpBw) kpBw.classList.toggle('is-locked', botActive);

  if (m === 'cricket') {
    renderCricketBoard(scroll);
  } else {
    renderCardsBoard(scroll);
    if (m === 'horloge') renderHorlogeKeypad();
  }
  renderMinigolfArena(g);
  renderMinigolfKeypad(g);
  renderBowlingArena(g);
  renderBowlingKeypad(g);
  renderKoArenaUI(g);
  renderNavalArenaUI(g);
  renderDecathlonArenaUI(g);
  renderBoostedSectorUI(g);
}
