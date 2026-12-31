/* =====================================================================
   RENDU ÉCRAN DE FIN DE MATCH (MODE COMBAT, CLASSEMENT, REVANCHE)
===================================================================== */
import { state } from '../state.js';
import { rankBadge } from '../games/entities.js';
import { esc } from './feedback.js';

export function renderWinView(ranking) {
  const g = state.game;
  const isBotMatch = g.players.some((p) => p.isBot);
  const isCustomCombat = g.mode === 'custom' && ranking.length === 2;
  const isKoCombat = g.mode === 'ko' && ranking.length === 2;
  const isNavalCombat = g.mode === 'naval' && ranking.length === 2;
  const winner = ranking[0].p;
  const loser = ranking[ranking.length - 1].p;
  const firstOrig = g.players[0];
  const secondOrig = g.players[1 % g.players.length];

  const trophyEl = document.getElementById('win-trophy');
  const nameEl = document.getElementById('win-name');
  const subEl = document.getElementById('win-sub');
  const combatEl = document.getElementById('win-combat-card');

  const isRankedTieMode = g.mode === 'decathlon' || g.mode === 'minigolf' || g.mode === 'bowling';
  const coWinners = ranking.filter((it, idx) => (
    (isRankedTieMode && typeof it.p.rank === 'number' && it.p.rank >= 1)
      ? it.p.rank === 1
      : idx === 0
  ));
  const isAllTied = ranking.length >= 2 && coWinners.length === ranking.length;
  const winnerDisplayName = coWinners.length > 1
    ? `Égalité : ${coWinners.map((w) => w.p.name).join(' & ')}`
    : winner.name;

  if ((isCustomCombat || isKoCombat || isNavalCombat) && combatEl) {
    if (trophyEl) trophyEl.classList.add('hidden');
    if (nameEl) nameEl.classList.add('hidden');
    if (subEl) subEl.classList.add('hidden');
    combatEl.classList.remove('hidden');

    const kicker = isKoCombat
      ? `🥊 Boxe (${g.koMaxHp || 100} PV)`
      : (isNavalCombat
        ? '⚓ Bataille navale • Flottes révélées'
        : `⚔️ ${esc(g.customRule ? g.customRule.name : 'Duel 3 fléchettes')}`);
    const winAliveShips = (winner.ships || []).filter((s) => s.hp > 0).length;
    const scoreA = isKoCombat ? `${winner.hp}` : (isNavalCombat ? `${winAliveShips}⚓` : `${winner.legs}`);
    const scoreB = isKoCombat ? `${loser.hp}` : (isNavalCombat ? '0⚓' : `${loser.legs}`);
    const verdictPrefix = isKoCombat
      ? 'Victoire par K.O. de'
      : (isNavalCombat ? 'Victoire navale de' : 'Victoire de');

    combatEl.innerHTML = `
      <div class="combat-kicker">${kicker}</div>
      <div class="combat-arena">
        <div class="combat-fighter is-winner">
          <div style="font-size:24px;line-height:1;">🏆</div>
          <div class="combat-fighter-name">${esc(winner.name)}</div>
          <span class="badge badge-green" style="font-size:10px;">${isKoCombat ? 'Vainqueur K.O.' : (isNavalCombat ? (winAliveShips === 3 ? 'Flotte intacte' : `Survivant (${winAliveShips}/3)`) : 'Vainqueur')}</span>
        </div>
        <div class="combat-score-box">
          <span class="combat-score-num is-win">${scoreA}</span>
          <span class="combat-score-sep">-</span>
          <span class="combat-score-num is-lose">${scoreB}</span>
        </div>
        <div class="combat-fighter is-loser">
          <div style="font-size:24px;line-height:1;">${isKoCombat ? '🥊' : (isNavalCombat ? '💥' : '🎯')}</div>
          <div class="combat-fighter-name">${esc(loser.name)}</div>
          <span class="badge ${(isKoCombat || isNavalCombat) ? 'badge-red' : 'badge-muted'}" style="font-size:10px;">${isKoCombat ? 'K.O. • 0 PV' : (isNavalCombat ? 'Flotte coulée' : 'Adversaire')}</span>
        </div>
      </div>
      <div class="combat-verdict">
        ${verdictPrefix} <span style="color:var(--green);">${esc(winner.name)}</span>
        ${isBotMatch ? '<div style="font-size:11px;font-weight:700;color:var(--muted);margin-top:4px;">Comptabilisé dans (VS BOT)</div>' : ''}
      </div>
    `;
  } else {
    if (trophyEl) trophyEl.classList.remove('hidden');
    if (nameEl) {
      nameEl.classList.remove('hidden');
      nameEl.textContent = winnerDisplayName;
    }
    if (subEl) {
      subEl.classList.remove('hidden');
      let modeTxt = 'Remporte la partie !';
      if (g.mode === 'ko') modeTxt = `Dernier debout • Boxe (${g.koMaxHp || 100} PV)`;
      else if (g.mode === 'decathlon') modeTxt = `Champion Party (${g.legsToWin} manches)`;
      else if (g.mode === 'minigolf') {
        const holes = g.mgCourse ? g.mgCourse.length : 9;
        const scTxt = g.minigolfScoring === 'skins' ? 'Trou par trou' : 'Total de coups';
        modeTxt = `Mini-Golf ${holes} trous • ${scTxt}`;
      } else if (g.mode === 'bowling') {
        const frames = g.bwCourse ? g.bwCourse.length : 10;
        modeTxt = `Bowling ${frames} manches (max ${frames * 30} pts)`;
      }
      subEl.textContent = isBotMatch ? `${modeTxt} • Comptabilisé dans (VS BOT)` : modeTxt;
    }
    if (combatEl) {
      combatEl.classList.add('hidden');
      combatEl.innerHTML = '';
    }
  }

  const isSolo = g.players.length < 2;
  const loserBtn = document.querySelector('#view-win [data-action="rematch"][data-strategy="loser"]');
  const rotateBtn = document.querySelector('#view-win [data-action="rematch"][data-strategy="rotate"]');
  const sameBtn = document.querySelector('#view-win [data-action="rematch"][data-strategy="same"]');
  const loserTitle = loserBtn ? loserBtn.querySelector('div > div:first-child') : null;
  if (isSolo) {
    if (loserTitle) loserTitle.textContent = '🔄 Rejouer la partie';
    document.getElementById('rm-loser-sub').textContent = `Relancer avec ${firstOrig.name}`;
    if (rotateBtn) rotateBtn.classList.add('hidden');
    if (sameBtn) sameBtn.classList.add('hidden');
  } else {
    if (isAllTied) {
      if (loserTitle) loserTitle.textContent = '🤝 Égalité — Ordre inversé';
      document.getElementById('rm-loser-sub').textContent = `Démarre : ${loser.name}`;
    } else {
      if (loserTitle) loserTitle.textContent = '🏆 Le perdant commence';
      document.getElementById('rm-loser-sub').textContent = `Démarre : ${loser.name}`;
    }
    document.getElementById('rm-rotate-sub').textContent = `Démarre : ${secondOrig.name}`;
    document.getElementById('rm-same-sub').textContent = `Démarre : ${firstOrig.name}`;
    if (rotateBtn) rotateBtn.classList.remove('hidden');
    if (sameBtn) sameBtn.classList.remove('hidden');
  }

  const mgBtn = document.getElementById('win-mg-scorecard-btn');
  if (mgBtn) mgBtn.classList.toggle('hidden', g.mode !== 'minigolf');
  const bwBtn = document.getElementById('win-bw-scorecard-btn');
  if (bwBtn) bwBtn.classList.toggle('hidden', g.mode !== 'bowling');

  document.getElementById('win-ranking').innerHTML = ranking.map((item, i) => {
    const p = item.p;
    const dispRank = (isRankedTieMode && typeof p.rank === 'number' && p.rank >= 1) ? p.rank : (i + 1);
    const isTopWin = dispRank === 1;
    const winLabel = coWinners.length > 1 ? 'Co-vainqueur' : 'Vainqueur';
    const avg = p.totalDarts > 0 ? ((p.totalPoints / p.totalDarts) * 3).toFixed(1) : '0.0';
    return `
      <div class="rank-card ${isTopWin ? 'winner' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:15px;">${rankBadge(dispRank)} ${esc(p.name)}</strong>
          ${isTopWin ? `<span class="badge badge-green">${winLabel}</span>` : ''}
        </div>
        ${g.isTeamMode ? `<div style="font-size:11.5px;color:var(--muted);margin-top:3px;">👥 ${esc(p.members.join(' • '))}</div>` : ''}
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:7px;">
          ${g.mode === 'custom' ? `<span class="badge ${isTopWin ? 'badge-green' : 'badge-muted'}">${p.legs} manche${p.legs > 1 ? 's' : ''}</span><span class="badge badge-muted">Moy. ${avg}</span><span class="badge badge-muted">Record ${p.bestVisit}</span>` : ''}
          ${g.mode === 'ko' ? `<span class="badge ${isTopWin ? 'badge-green' : 'badge-red'}">${p.hp > 0 ? `${p.hp}/${p.maxHp || g.koMaxHp || 100} PV` : 'K.O. • 0 PV'}</span><span class="badge badge-muted">${(p.bestHit || 0) > 0 ? `Max -${p.bestHit} PV` : 'Aucun coup'}</span>${(p.crits || 0) > 0 ? `<span class="badge badge-amber">💥 ${p.crits} crit${p.crits > 1 ? 's' : ''}</span>` : ''}<span class="badge badge-muted">Moy. ${avg}</span>` : ''}
          ${g.mode === 'naval' ? (() => {
            const acc = (p.navalShots || 0) > 0 ? Math.round(((p.navalHits || 0) / p.navalShots) * 100) : 0;
            const alive = (p.ships || []).filter((s) => s.hp > 0).length;
            const shipsReveal = (p.ships || []).map((s) => `${s.hp > 0 ? '⚓' : '💥'}${s.sector}`).join(' • ');
            return `<span class="badge ${isTopWin ? 'badge-green' : 'badge-red'}">${alive}/3 à flot</span><span class="badge badge-muted">Précision ${acc}% (${p.navalHits || 0}/${p.navalShots || 0})</span>${(p.navalOneShots || 0) > 0 ? `<span class="badge badge-amber">💥 ${p.navalOneShots} coulé${p.navalOneShots > 1 ? 's' : ''} en 1 coup</span>` : ''}<span class="badge badge-muted">Flotte : ${shipsReveal}</span>`;
          })() : ''}
          ${g.mode === 'decathlon' ? `<span class="badge ${isTopWin ? 'badge-green' : 'badge-muted'}">${p.score} pt${Math.abs(p.score) > 1 ? 's' : ''}</span><span class="badge badge-purple">${p.legs} manche${p.legs > 1 ? 's' : ''}</span>${(p.perfectRounds || 0) > 0 ? `<span class="badge badge-amber">🌟 ${p.perfectRounds} parfait${p.perfectRounds > 1 ? 's' : ''}</span>` : ''}<span class="badge badge-muted">Moy. ${avg}</span>` : ''}
          ${g.mode === 'minigolf' ? (() => {
            const strokes = p.mgTotalStrokes || 0;
            const par = p.mgTotalPar || ((g.mgCourse ? g.mgCourse.length : 9) * 3);
            const diff = strokes - par;
            const diffTxt = diff === 0 ? 'E' : (diff > 0 ? `+${diff}` : `${diff}`);
            const holes = p.mgHoles || [];
            const bestH = holes.length > 0 ? holes.reduce((mn, h) => (!mn || h.total < mn.total ? h : mn), null) : null;
            const isSkins = g.minigolfScoring === 'skins';
            const skinsBadge = isSkins ? `<span class="badge ${isTopWin ? 'badge-green' : 'badge-purple'}">🏅 ${p.mgSkins || 0} pt${(p.mgSkins || 0) > 1 ? 's' : ''} (trous)</span>` : '';
            const strokeBadge = `<span class="badge ${!isSkins && isTopWin ? 'badge-green' : 'badge-muted'}">${strokes} coups (${diffTxt})</span>`;
            const hioBadge = (p.mgHios || 0) > 0 ? `<span class="badge badge-amber">🕳️ ${p.mgHios} Hole-in-One</span>` : '';
            const birdieBadge = `<span class="badge badge-blue">🐦 ${p.mgBirdies || 0} sous Par</span>`;
            const bestBadge = bestH ? `<span class="badge badge-muted">Meilleur : T${bestH.holeNumber} (${bestH.total})</span>` : '';
            const waterBadge = (p.mgWaterCount || 0) > 0 ? `<span class="badge badge-muted">💧 ${p.mgWaterCount}</span>` : '';
            const rampBadge = (p.mgRampHits || 0) > 0 ? `<span class="badge badge-amber">🌟 ${p.mgRampHits} rampe${p.mgRampHits > 1 ? 's' : ''}</span>` : '';
            return `${skinsBadge}${strokeBadge}${hioBadge}${birdieBadge}${bestBadge}${waterBadge}${rampBadge}`;
          })() : ''}
          ${g.mode === 'bowling' ? (() => {
            const totalF = g.bwCourse ? g.bwCourse.length : 10;
            const maxPts = totalF * 30;
            const avgF = totalF > 0 ? (p.score / totalF).toFixed(1) : '0.0';
            const strikeBadge = (p.bwStrikes || 0) > 0 ? `<span class="badge badge-amber"><span class="bw-sym-x">X</span> ${p.bwStrikes} Strike${p.bwStrikes > 1 ? 's' : ''}</span>` : '';
            const spareBadge = (p.bwSpares || 0) > 0 ? `<span class="badge badge-blue"><span class="bw-sym-sp">/</span> ${p.bwSpares} Spare${p.bwSpares > 1 ? 's' : ''}</span>` : '';
            const streakBadge = (p.bwBestStreak || 0) >= 2 ? `<span class="badge badge-purple">🔥 Série ${p.bwBestStreak}X</span>` : '';
            const gutBadge = (p.bwGutters || 0) > 0 ? `<span class="badge badge-red">💨 ${p.bwGutters} rigole${p.bwGutters > 1 ? 's' : ''}</span>` : '';
            return `<span class="badge ${isTopWin ? 'badge-green' : 'badge-muted'}">${p.score} / ${maxPts} pts</span>${strikeBadge}${spareBadge}${streakBadge}<span class="badge badge-muted">Moy. ${avgF}/m</span>${gutBadge}`;
          })() : ''}
          ${g.mode === 'cricket' ? `<span class="badge ${isTopWin ? 'badge-green' : 'badge-muted'}">${p.score || 0} pts</span><span class="badge badge-blue">MPR ${p.totalDarts > 0 ? (((p.cricketHits || 0) / p.totalDarts) * 3).toFixed(2) : '0.00'}</span>` : ''}
          ${g.mode === 'horloge' && p.clockTarget <= (g.horlogeBull ? 21 : 20) ? `<span class="badge badge-purple">Cible ${p.clockTarget === 21 ? 'Bulle' : p.clockTarget}</span>` : ''}
          ${(g.mode === '501' || g.mode === '301') ? `${(g.legsToWin || 1) > 1 ? `<span class="badge ${i === 0 ? 'badge-green' : 'badge-purple'}">${p.legs} manche${p.legs > 1 ? 's' : ''}</span>` : ''}<span class="badge badge-muted">${g.isTeamMode ? 'Moy. équipe' : 'Moy.'} ${avg}</span><span class="badge badge-muted">Record ${p.bestVisit}</span>` : ''}
          <span class="badge badge-muted">${p.totalDarts} flèche${p.totalDarts > 1 ? 's' : ''}</span>
          ${p.bulls > 0 && g.mode !== 'naval' && g.mode !== 'minigolf' && g.mode !== 'bowling' ? `<span class="badge badge-amber">🎯 ${p.bulls}</span>` : ''}
        </div>
      </div>
    `;
  }).join('');

  const indivWrap = document.getElementById('win-indiv-wrap');
  if (g.isTeamMode && g.indivStats) {
    indivWrap.classList.remove('hidden');
    document.getElementById('win-indiv-list').innerHTML = Object.values(g.indivStats).map((st) => {
      const avg = st.darts > 0 ? ((st.points / st.darts) * 3).toFixed(1) : '0.0';
      return `
        <div class="rank-card" style="padding:10px 12px;">
          <div style="display:flex;justify-content:space-between;">
            <strong>${esc(st.name)}</strong>
            <span class="badge badge-muted" style="font-size:10px;">${esc(st.teamName)}</span>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
            <span class="badge badge-green">Moy. ${avg}</span>
            <span class="badge badge-muted">Record ${st.bestVisit}</span>
            <span class="badge badge-muted">${st.darts} flèches</span>
            ${st.bulls > 0 ? `<span class="badge badge-amber">🎯 ${st.bulls}</span>` : ''}
          </div>
        </div>
      `;
    }).join('');
  } else {
    indivWrap.classList.add('hidden');
  }
}
