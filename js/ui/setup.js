/* =====================================================================
   ÉCRAN DE CONFIGURATION (OPTIONS, JOUEURS SOLO/BOT, ÉQUIPES)
===================================================================== */
import { BOT_LEVELS } from '../constants.js';
import { state } from '../state.js';
import { addPlayerToDb } from '../storage.js';
import { playSound } from '../audio.js';
import { getEffectiveBullRuleMode, isBullRuleAllowed } from '../games/custom/schema.js';
import { esc, showToast } from './feedback.js';
import { showView, buildModeDescription } from './navigation.js';

export function openSetup(mode, customRuleId, preserveCustomOpts) {
  const s = state.setup;
  s.mode = mode;
  s.customRuleId = customRuleId || null;
  if (mode !== '501' && mode !== '301') s.isTeamMode = false;
  if (s.outMode !== 'straight' && s.outMode !== 'double') s.outMode = 'straight';

  if (mode === 'custom') {
    if (!preserveCustomOpts) {
      s.customTurnOrder = s.customTurnOrder || 'alternating';
      s.customTargetWins = s.customTargetWins || 3;
      if (s.customTwoAhead === undefined) s.customTwoAhead = true;
      if (!s.customBullMode) s.customBullMode = 'win';
      if (s.customTurnOrder === 'burst') s.customBullMode = 'off';
    }
    const maxH = s.vsBot ? 1 : 2;
    if (s.selectedPlayers.length > maxH) s.selectedPlayers = s.selectedPlayers.slice(0, maxH);
  } else if (mode === 'naval') {
    const maxH = s.vsBot ? 1 : 2;
    if (s.selectedPlayers.length > maxH) s.selectedPlayers = s.selectedPlayers.slice(0, maxH);
  } else if (mode === 'ko') {
    if (s.vsBot && s.selectedPlayers.length > 1) s.selectedPlayers = s.selectedPlayers.slice(0, 1);
    if (![50, 100, 150].includes(Number(s.koMaxHp))) s.koMaxHp = 100;
  } else if (mode === 'decathlon') {
    if (s.vsBot && s.selectedPlayers.length > 1) s.selectedPlayers = s.selectedPlayers.slice(0, 1);
    if (![5, 6, 7, 8, 9, 10].includes(Number(s.decathlonRounds))) s.decathlonRounds = 6;
  } else if (mode === 'minigolf') {
    if (s.vsBot && s.selectedPlayers.length > 1) s.selectedPlayers = s.selectedPlayers.slice(0, 1);
    if (![9, 18].includes(Number(s.minigolfHoles))) s.minigolfHoles = 9;
    s.minigolfOrder = 'random';
    if (s.minigolfScoring !== 'stroke' && s.minigolfScoring !== 'skins') s.minigolfScoring = 'stroke';
    if (s.minigolfObstacles === undefined) s.minigolfObstacles = true;
  } else if (mode === 'bowling') {
    if (s.vsBot && s.selectedPlayers.length > 1) s.selectedPlayers = s.selectedPlayers.slice(0, 1);
    if (![5, 10].includes(Number(s.bowlingFrames))) s.bowlingFrames = 10;
  }

  const titles = {
    '501': 'Configuration 501',
    '301': 'Configuration 301',
    cricket: 'Configuration Cricket',
    horloge: "Tour de l'Horloge",
    custom: 'Duel 3 fléchettes',
    ko: 'Mode Boxe (KO)',
    naval: 'Bataille navale',
    decathlon: 'Party',
    minigolf: 'Mini-Golf',
    bowling: 'Bowling'
  };
  document.getElementById('setup-title').textContent = titles[mode] || 'Configuration';

  renderSetupOptions();
  renderSetupParticipants();
  showView('setup');
  playSound('dart');
}

function getSetupCustomRule() {
  const s = state.setup;
  const turnOrder = s.customTurnOrder === 'burst' ? 'burst' : 'alternating';
  return {
    id: 'duel-3-fleches',
    name: 'Duel 3 fléchettes',
    dartsPerRound: 3,
    turnOrder,
    targetWins: Math.max(1, Math.min(10, Number(s.customTargetWins || 3))),
    twoAhead: !!s.customTwoAhead,
    bullRuleMode: turnOrder === 'burst' ? 'off' : getEffectiveBullRuleMode({ turnOrder, bullRuleMode: s.customBullMode }),
    boostedSector: !!s.customBoostedSector
  };
}

export function renderSetupRulesDesc() {
  const el = document.getElementById('setup-rules-desc');
  if (!el) return;
  const s = state.setup;
  if (s.mode === 'naval' || s.mode === 'bowling') {
    el.classList.add('hidden');
    el.innerHTML = '';
    return;
  }
  el.classList.remove('hidden');
  const isTeam = (s.mode === '501' || s.mode === '301') && s.isTeamMode;
  const customRule = s.mode === 'custom' ? getSetupCustomRule() : null;

  const html = buildModeDescription(s.mode, {
    outMode: s.outMode,
    legsToWin: s.legsToWin,
    isTeamMode: isTeam,
    cricketVariant: s.cricketVariant,
    horlogeBull: s.horlogeBull,
    horlogeFast: s.horlogeFast,
    koTurnOrder: s.koTurnOrder,
    koMaxHp: s.koMaxHp || 100,
    koBoostedSector: s.koBoostedSector,
    decathlonRounds: s.decathlonRounds || 6,
    minigolfHoles: s.minigolfHoles || 9,
    minigolfOrder: 'random',
    minigolfScoring: s.minigolfScoring || 'stroke',
    minigolfObstacles: s.minigolfObstacles !== false,
    bowlingFrames: s.bowlingFrames || 10,
    customRule,
    participantCount: isTeam ? s.teams.length : (s.selectedPlayers.length + (s.vsBot ? 1 : 0))
  });
  el.innerHTML = `<div class="rules-desc-title">📖 Règles de cette partie</div><div>${html}</div>`;
}

export function renderSetupOptions() {
  const box = document.getElementById('setup-options');
  const s = state.setup;
  const m = s.mode;

  if (m === '501' || m === '301') {
    box.innerHTML = `
      <div class="field-group">
        <div class="field-label">Format</div>
        <div class="seg-group">
          <button class="seg-btn ${!s.isTeamMode ? 'active' : ''}" data-action="setup-team-mode" data-flag="false">👤 Individuel / Bot</button>
          <button class="seg-btn ${s.isTeamMode ? 'active' : ''}" data-action="setup-team-mode" data-flag="true">👥 Équipes</button>
        </div>
      </div>
      <div class="field-group">
        <div class="field-label">Mode de sortie</div>
        <div class="seg-group">
          <button class="seg-btn ${s.outMode === 'straight' ? 'active' : ''}" data-action="setup-opt" data-k="outMode" data-v="straight">Straight Out</button>
          <button class="seg-btn ${s.outMode === 'double' ? 'active' : ''}" data-action="setup-opt" data-k="outMode" data-v="double">Double Out</button>
        </div>
      </div>
      <div class="field-group" style="margin-bottom:0;">
        <div class="field-label">Manches pour gagner</div>
        <div class="seg-group">
          ${[1, 2, 3, 5].map((n) =>
            `<button class="seg-btn ${s.legsToWin === n ? 'active' : ''}" data-action="setup-opt" data-k="legsToWin" data-v="${n}" data-type="number">${n}</button>`
          ).join('')}
        </div>
      </div>
    `;
  } else if (m === 'cricket') {
    box.innerHTML = `
      <div class="field-group" style="margin-bottom:0;">
        <div class="field-label">Variante du Cricket</div>
        <div class="seg-group">
          <button class="seg-btn ${s.cricketVariant === 'classic' ? 'active' : ''}" data-action="setup-opt" data-k="cricketVariant" data-v="classic">Classique</button>
          <button class="seg-btn ${s.cricketVariant === 'cutthroat' ? 'active' : ''}" data-action="setup-opt" data-k="cricketVariant" data-v="cutthroat">Cut-Throat</button>
        </div>
      </div>
    `;
  } else if (m === 'horloge') {
    box.innerHTML = `
      <div class="field-group">
        <div class="field-label">Parcours</div>
        <div class="seg-group">
          <button class="seg-btn ${s.horlogeBull ? 'active' : ''}" data-action="setup-opt" data-k="horlogeBull" data-v="true" data-type="bool">1 → 20 + Bulle</button>
          <button class="seg-btn ${!s.horlogeBull ? 'active' : ''}" data-action="setup-opt" data-k="horlogeBull" data-v="false" data-type="bool">1 → 20</button>
        </div>
      </div>
      <div class="field-group" style="margin-bottom:0;">
        <div class="field-label">Vitesse</div>
        <div class="seg-group">
          <button class="seg-btn ${!s.horlogeFast ? 'active' : ''}" data-action="setup-opt" data-k="horlogeFast" data-v="false" data-type="bool">Classique (×1)</button>
          <button class="seg-btn ${s.horlogeFast ? 'active' : ''}" data-action="setup-opt" data-k="horlogeFast" data-v="true" data-type="bool">Rapide (Saut D/T)</button>
        </div>
      </div>
    `;
  } else if (m === 'naval') {
    box.innerHTML = `
      <div style="font-size:16px;font-weight:900;margin-bottom:10px;">⚓ Bataille navale</div>
      <div style="font-size:12.5px;color:#cbd5e1;line-height:1.5;display:flex;flex-direction:column;gap:6px;">
        <div>🔒 Chaque joueur place secrètement <b>3 bateaux</b> (3 PV chacun) sur les secteurs <b>1 à 20</b> avant le début du duel.</div>
        <div>🎯 <b>Ordre imposé :</b> 1 fléchette par 1 fléchette alternée.</div>
        <div>💥 Simple = −1 PV (+ secteur révélé) • Double = −2 PV (+ secteur révélé) • Triple = −3 PV (<b>coulé en 1 coup !</b>) • <b>Bulle (25/50)</b> = indice radar.</div>
      </div>
    `;
  } else if (m === 'ko') {
    const pCount = s.selectedPlayers.length + (s.vsBot ? 1 : 0);
    const isMultiKo = pCount > 2;
    if (isMultiKo) s.koTurnOrder = 'burst';
    const koHp = [50, 100, 150].includes(Number(s.koMaxHp)) ? Number(s.koMaxHp) : 100;
    s.koMaxHp = koHp;

    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
        <div style="font-size:16px;font-weight:900;">🥊 Mode Boxe (KO)</div>
        <span class="badge badge-red" style="font-size:10px;">🥊 ${isMultiKo ? `${pCount} joueurs • Multi` : '2 à 8 joueurs'}</span>
      </div>
      <div class="field-group">
        <div class="field-label">Points de vie max (PV)</div>
        <div class="seg-group">
          ${[50, 100, 150].map((hpVal) =>
            `<button type="button" class="seg-btn ${koHp === hpVal ? 'active' : ''}" data-action="setup-opt" data-k="koMaxHp" data-v="${hpVal}" data-type="number">${hpVal} PV</button>`
          ).join('')}
        </div>
      </div>
      <div class="field-group">
        <div class="field-label">Ordre de lancer</div>
        <div class="seg-group">
          <button type="button" class="seg-btn ${!isMultiKo && s.koTurnOrder !== 'burst' ? 'active' : ''} ${isMultiKo ? 'is-disabled' : ''}" ${isMultiKo ? 'disabled' : ''} data-action="setup-opt" data-k="koTurnOrder" data-v="alternating">1 par 1 (alterné)</button>
          <button type="button" class="seg-btn ${isMultiKo || s.koTurnOrder === 'burst' ? 'active' : ''}" data-action="setup-opt" data-k="koTurnOrder" data-v="burst">Volée complète</button>
        </div>
        ${isMultiKo ? '<div class="warn-note">⚠️ À 3+ joueurs, le mode <strong>Volée complète</strong> est obligatoire.</div>' : ''}
      </div>
      <div class="field-group" style="margin-bottom:0;">
        <div class="toggle-row" data-action="setup-opt" data-k="koBoostedSector" data-v="${!s.koBoostedSector}" data-type="bool">
          <div>
            <div style="font-size:13px;font-weight:800;">⚡💀 Bonus / Malus</div>
            <div style="font-size:11px;color:var(--muted);">1 Bonus calibré (4–13, ×2 à ×7) &amp; 2 Malus (14–20) = 0 pt à chaque round</div>
          </div>
          <div class="switch ${s.koBoostedSector ? 'on' : ''}"></div>
        </div>
      </div>
    `;
  } else if (m === 'decathlon') {
    const rounds = Math.max(5, Math.min(10, Number(s.decathlonRounds || 6)));
    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
        <div style="font-size:16px;font-weight:900;">🎪 Party</div>
        <span class="badge badge-purple" style="font-size:10px;">🎪 2 à 8 joueurs • 150 défis</span>
      </div>
      <div class="field-group">
        <div class="field-label">Nombre de manches (5 à 10)</div>
        <div class="seg-group grid-6">
          ${[5, 6, 7, 8, 9, 10].map((n) =>
            `<button type="button" class="seg-btn ${rounds === n ? 'active' : ''}" data-action="setup-opt" data-k="decathlonRounds" data-v="${n}" data-type="number">${n}</button>`
          ).join('')}
        </div>
      </div>
      <div style="font-size:12px;color:#cbd5e1;line-height:1.45;">
        🎲 À chaque manche, un défi unique parmi <strong>150 épreuves</strong> (sans dépasser, contrats, cibles, précision…). Le meilleur gagne le max de points selon le nombre de joueurs !
      </div>
    `;
  } else if (m === 'minigolf') {
    const holes = Number(s.minigolfHoles) === 18 ? 18 : 9;
    s.minigolfHoles = holes;
    s.minigolfOrder = 'random';
    const pCount = s.selectedPlayers.length + (s.vsBot ? 1 : 0);
    const skinsAllowed = pCount >= 2;
    if (!skinsAllowed && s.minigolfScoring === 'skins') s.minigolfScoring = 'stroke';
    const scoring = s.minigolfScoring === 'skins' ? 'skins' : 'stroke';
    const obsOn = s.minigolfObstacles !== false;

    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
        <div style="font-size:16px;font-weight:900;">⛳ Mini-Golf</div>
        <span class="badge badge-green" style="font-size:10px;">⛳ 1 à 8 j. • Trous aléatoires</span>
      </div>
      <div class="field-group">
        <div class="field-label">Nombre de trous (tirés au sort de 1 à 20)</div>
        <div class="seg-group">
          <button type="button" class="seg-btn ${holes === 9 ? 'active' : ''}" data-action="setup-opt" data-k="minigolfHoles" data-v="9" data-type="number">9 trous</button>
          <button type="button" class="seg-btn ${holes === 18 ? 'active' : ''}" data-action="setup-opt" data-k="minigolfHoles" data-v="18" data-type="number">18 trous</button>
        </div>
      </div>
      <div class="field-group">
        <div class="field-label">Calcul du score</div>
        <div class="seg-group">
          <button type="button" class="seg-btn ${scoring === 'stroke' ? 'active' : ''}" data-action="setup-opt" data-k="minigolfScoring" data-v="stroke">Total de coups</button>
          <button type="button" class="seg-btn ${scoring === 'skins' ? 'active' : ''} ${!skinsAllowed ? 'is-disabled' : ''}" ${!skinsAllowed ? 'disabled' : ''} data-action="setup-opt" data-k="minigolfScoring" data-v="skins">Trou par trou</button>
        </div>
        ${!skinsAllowed ? '<div class="warn-note">⚠️ Le mode <strong>Trou par trou</strong> nécessite au moins 2 joueurs (en solo, seul <strong>Total de coups</strong> est disponible).</div>' : ''}
      </div>
      <div class="field-group" style="margin-bottom:0;">
        <div class="toggle-row" data-action="setup-opt" data-k="minigolfObstacles" data-v="${!obsOn}" data-type="bool">
          <div>
            <div style="font-size:13px;font-weight:800;">⛳ Obstacles Mini-Golf</div>
            <div style="font-size:11px;color:var(--muted);">Eau (+1), Rampe (Bulle=1), Tunnel, Vent &amp; Sable (~35 % des trous)</div>
          </div>
          <div class="switch ${obsOn ? 'on' : ''}"></div>
        </div>
      </div>
    `;
  } else if (m === 'bowling') {
    const frames = Number(s.bowlingFrames) === 5 ? 5 : 10;
    s.bowlingFrames = frames;
    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
        <div style="font-size:16px;font-weight:900;">🎳 Bowling</div>
        <span class="badge badge-amber" style="font-size:10px;">🎳 1 à 8 j. • 10 quilles/manche</span>
      </div>
      <div class="field-group">
        <div class="field-label">Longueur de partie</div>
        <div class="seg-group">
          <button type="button" class="seg-btn ${frames === 10 ? 'active' : ''}" data-action="setup-opt" data-k="bowlingFrames" data-v="10" data-type="number">10 manches (Officiel • 300)</button>
          <button type="button" class="seg-btn ${frames === 5 ? 'active' : ''}" data-action="setup-opt" data-k="bowlingFrames" data-v="5" data-type="number">5 manches (Express • 150)</button>
        </div>
      </div>
      <div style="font-size:12px;color:#cbd5e1;line-height:1.45;">
        🎯 Un numéro cible aléatoire (1–20) par manche • <strong>2 fléchettes</strong> (3 sur la dernière si Strike/Spare) : <strong>Triple / B50</strong> = 10 quilles (X), <strong>Double / B25</strong> = 8, <strong>Petit Simple</strong> = 6, <strong>Grand Simple</strong> = 4, <strong>Voisin</strong> = 2, <strong>Rigole</strong> = 0. Calcul officiel Strike/Spare.
      </div>
    `;
  } else {
    const r = getSetupCustomRule();
    const bullAllowed = isBullRuleAllowed(r);
    if (!bullAllowed) s.customBullMode = 'off';

    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
        <div style="font-size:16px;font-weight:900;">⚔️ Duel 3 fléchettes</div>
        <span class="badge badge-amber" style="font-size:10px;">⚔️ 2 joueurs max</span>
      </div>
      <div class="field-group">
        <div class="field-label">Ordre de lancer</div>
        <div class="seg-group">
          <button type="button" class="seg-btn ${s.customTurnOrder !== 'burst' ? 'active' : ''}" data-action="setup-opt" data-k="customTurnOrder" data-v="alternating">1 par 1 (alterné)</button>
          <button type="button" class="seg-btn ${s.customTurnOrder === 'burst' ? 'active' : ''}" data-action="setup-opt" data-k="customTurnOrder" data-v="burst">Volée complète</button>
        </div>
      </div>
      <div class="field-group">
        <div class="field-label">Manches gagnantes (1 à 10)</div>
        <div class="seg-group grid-5">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) =>
            `<button type="button" class="seg-btn ${Number(s.customTargetWins) === n ? 'active' : ''}" data-action="setup-opt" data-k="customTargetWins" data-v="${n}" data-type="number">${n}</button>`
          ).join('')}
        </div>
      </div>
      <div class="field-group">
        <div class="toggle-row" data-action="setup-opt" data-k="customTwoAhead" data-v="${!s.customTwoAhead}" data-type="bool">
          <div>
            <div style="font-size:13px;font-weight:800;">2 manches d'écart</div>
            <div style="font-size:11px;color:var(--muted);">Il faut mener d'au moins 2 manches</div>
          </div>
          <div class="switch ${s.customTwoAhead ? 'on' : ''}"></div>
        </div>
      </div>
      <div class="field-group">
        <div class="field-label">Règle de la bulle</div>
        <div class="seg-group vertical">
          <button type="button" class="seg-btn ${s.customBullMode === 'off' ? 'active' : ''}" data-action="setup-opt" data-k="customBullMode" data-v="off">Désactivée</button>
          <button type="button" class="seg-btn ${s.customBullMode === 'win' ? 'active' : ''} ${!bullAllowed ? 'is-disabled' : ''}" ${!bullAllowed ? 'disabled' : ''} data-action="setup-opt" data-k="customBullMode" data-v="win">🎯 Règle de la bulle - gain de manche</button>
          <button type="button" class="seg-btn ${s.customBullMode === 'reset' ? 'active' : ''} ${!bullAllowed ? 'is-disabled' : ''}" ${!bullAllowed ? 'disabled' : ''} data-action="setup-opt" data-k="customBullMode" data-v="reset">🔄 Règle de la bulle - reset manche</button>
        </div>
        ${!bullAllowed ? '<div class="warn-note">⚠️ Règles de la bulle désactivées en mode <strong>Volée complète</strong> (disponibles uniquement en 1 par 1 alterné).</div>' : ''}
      </div>
      <div class="field-group" style="margin-bottom:0;">
        <div class="toggle-row" data-action="setup-opt" data-k="customBoostedSector" data-v="${!s.customBoostedSector}" data-type="bool">
          <div>
            <div style="font-size:13px;font-weight:800;">⚡💀 Bonus / Malus</div>
            <div style="font-size:11px;color:var(--muted);">1 Bonus calibré (4–13, ×2 à ×7) &amp; 2 Malus (14–20) = 0 pt à chaque manche</div>
          </div>
          <div class="switch ${s.customBoostedSector ? 'on' : ''}"></div>
        </div>
      </div>
    `;
  }
  renderSetupRulesDesc();
}

export function setSetupOpt(k, v) {
  const s = state.setup;
  if (k === 'customTurnOrder' && v === 'burst') {
    s.customBullMode = 'off';
  }
  if (k === 'customBullMode' && s.mode === 'custom') {
    if (s.customTurnOrder === 'burst') v = 'off';
    else v = getEffectiveBullRuleMode({ turnOrder: 'alternating', bullRuleMode: v });
  }
  s[k] = v;
  renderSetupOptions();
  playSound('dart');
}

export function setSetupTeamMode(flag) {
  state.setup.isTeamMode = !!flag;
  renderSetupOptions();
  renderSetupParticipants();
  playSound('dart');
}

export function toggleBotOpponent() {
  const s = state.setup;
  s.vsBot = !s.vsBot;
  if (s.vsBot) {
    if (s.selectedPlayers.length > 1) s.selectedPlayers = s.selectedPlayers.slice(0, 1);
    else if (s.selectedPlayers.length === 0 && state.savedPlayers.length > 0) {
      s.selectedPlayers = [state.savedPlayers[0]];
    }
  }
  renderSetupParticipants();
  playSound('dart');
}

export function setBotDifficulty(diff) {
  state.setup.botDifficulty = diff;
  renderSetupParticipants();
  playSound('dart');
}

export function renderSetupParticipants() {
  const s = state.setup;
  const isTeam = (s.mode === '501' || s.mode === '301') && s.isTeamMode;
  const isTwoPlayerMode = s.mode === 'custom' || s.mode === 'naval';
  const maxTotal = isTwoPlayerMode ? 2 : 8;
  const maxHuman = s.vsBot ? 1 : maxTotal;

  document.getElementById('setup-solo-box').classList.toggle('hidden', isTeam);
  document.getElementById('setup-teams-box').classList.toggle('hidden', !isTeam);

  if (!isTeam) {
    if (s.selectedPlayers.length > maxHuman) s.selectedPlayers = s.selectedPlayers.slice(0, maxHuman);

    const totalSelected = s.selectedPlayers.length + (s.vsBot ? 1 : 0);
    document.getElementById('solo-count').textContent = totalSelected;
    document.getElementById('solo-max').textContent = s.vsBot ? 2 : maxTotal;
    document.getElementById('solo-limit-badge').classList.toggle('hidden', !isTwoPlayerMode);

    document.getElementById('setup-bot-switch').classList.toggle('on', !!s.vsBot);
    document.getElementById('setup-bot-diff-wrap').classList.toggle('hidden', !s.vsBot);
    document.querySelectorAll('#setup-bot-diff-seg .seg-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.diff === s.botDifficulty)
    );

    let rowsHtml = s.selectedPlayers.map((name, i) => `
      <div class="player-row">
        <span class="player-num">${i + 1}</span>
        <span class="player-row-name">${esc(name)}</span>
        <button class="chip-x" style="width:26px;height:26px;background:var(--red-bg);color:#fca5a5;" data-action="remove-solo-player" data-idx="${i}">✕</button>
      </div>
    `).join('');

    if (s.vsBot) {
      const bInfo = BOT_LEVELS[s.botDifficulty] || BOT_LEVELS.intermediaire;
      rowsHtml += `
        <div class="player-row is-bot-row">
          <span class="player-num" style="background:var(--purple);color:#fff;">IA</span>
          <span class="player-row-name" style="color:#f3e8ff;font-weight:900;">${esc(bInfo.name)}</span>
          <span class="badge badge-purple" style="font-size:10px;">${esc(bInfo.label)}</span>
        </div>
      `;
    }

    document.getElementById('solo-selected-list').innerHTML = rowsHtml ||
      (s.mode === 'minigolf' || s.mode === 'bowling'
        ? '<div style="font-size:12px;color:var(--muted);padding:6px 0;">Sélectionnez 1 à 8 joueurs (ou activez le Bot).</div>'
        : '<div style="font-size:12px;color:var(--muted);padding:6px 0;">Sélectionnez au moins 2 joueurs (ou activez le Bot pour jouer solo).</div>');

    document.getElementById('solo-saved-chips').innerHTML = state.savedPlayers.length === 0
      ? '<span style="font-size:12px;color:var(--muted);">Aucun joueur enregistré</span>'
      : state.savedPlayers.map((n) => {
          const sel = s.selectedPlayers.includes(n);
          return `<span class="chip ${sel ? 'selected' : ''}"><button type="button" data-action="toggle-solo-saved" data-name="${esc(n)}">${esc(n)}</button></span>`;
        }).join('');
  } else {
    document.getElementById('teams-count').textContent = s.teams.length;
    if (s.activeTeamIdx >= s.teams.length) s.activeTeamIdx = 0;
    const activeT = s.teams[s.activeTeamIdx];
    document.getElementById('active-team-name').textContent = activeT.name || `Équipe ${s.activeTeamIdx + 1}`;

    document.getElementById('teams-list').innerHTML = s.teams.map((t, ti) => `
      <div class="team-box ${ti === s.activeTeamIdx ? 'is-target' : ''}" data-action="select-team" data-ti="${ti}">
        <div style="display:flex;align-items:center;gap:7px;margin-bottom:7px;">
          <span class="player-num">${ti + 1}</span>
          <input class="text-input team-name-input" style="padding:7px 10px;font-size:13px;" data-ti="${ti}" value="${esc(t.name)}">
          ${s.teams.length > 2 ? `<button class="chip-x" style="width:28px;height:28px;background:var(--red-bg);color:#fca5a5;" data-action="remove-team" data-ti="${ti}">✕</button>` : ''}
        </div>
        <div class="chips-wrap" style="margin-top:0;">
          ${t.members.length === 0
            ? '<span style="font-size:11.5px;color:var(--muted);font-style:italic;">Aucun joueur</span>'
            : t.members.map((m, mi) => `<span class="chip selected">${esc(m)} <button type="button" class="chip-x" data-action="remove-team-member" data-ti="${ti}" data-mi="${mi}">×</button></span>`).join('')}
        </div>
      </div>
    `).join('');

    const assigned = {};
    s.teams.forEach((t, ti) => t.members.forEach((m) => { assigned[m] = ti; }));
    document.getElementById('teams-saved-chips').innerHTML = state.savedPlayers.length === 0
      ? '<span style="font-size:12px;color:var(--muted);">Ajoutez un joueur ci-dessus</span>'
      : state.savedPlayers.map((n) => {
          const isAsg = assigned[n] !== undefined;
          return `<button type="button" class="chip ${isAsg ? 'assigned' : ''}" data-action="assign-team-saved" data-name="${esc(n)}">${esc(n)}${isAsg ? ` (Éq.${assigned[n] + 1})` : ''}</button>`;
        }).join('');
  }
  if (s.mode === 'ko' || s.mode === 'minigolf') {
    renderSetupOptions();
  }
  renderSetupRulesDesc();
}

export function addNewRecurringPlayer(forTeam) {
  const inp = document.getElementById(forTeam ? 'team-new-input' : 'solo-new-input');
  const res = addPlayerToDb(inp.value);
  if (!res) return;
  inp.value = '';
  const s = state.setup;
  if (forTeam) {
    assignSavedToTeam(res.name);
    return;
  }
  const isTwoPlayerMode = s.mode === 'custom' || s.mode === 'naval';
  const maxHuman = s.vsBot ? 1 : (isTwoPlayerMode ? 2 : 8);
  if (!s.selectedPlayers.includes(res.name)) {
    if (s.selectedPlayers.length < maxHuman) s.selectedPlayers.push(res.name);
    else if (s.vsBot) s.selectedPlayers = [res.name];
    else showToast(isTwoPlayerMode ? 'Limité à 2 joueurs dans ce mode' : 'Maximum 8 joueurs');
  }
  renderSetupParticipants();
  playSound('dart');
}

export function toggleSoloSaved(name) {
  const s = state.setup;
  const isTwoPlayerMode = s.mode === 'custom' || s.mode === 'naval';
  const maxHuman = s.vsBot ? 1 : (isTwoPlayerMode ? 2 : 8);
  const idx = s.selectedPlayers.indexOf(name);
  if (idx >= 0) {
    s.selectedPlayers.splice(idx, 1);
  } else if (s.vsBot) {
    s.selectedPlayers = [name];
  } else if (s.selectedPlayers.length < maxHuman) {
    s.selectedPlayers.push(name);
  } else {
    showToast(isTwoPlayerMode ? '⚔️ Limité à 2 joueurs dans ce mode' : 'Maximum 8 joueurs');
  }
  renderSetupParticipants();
  playSound('dart');
}

export function removeSoloPlayer(idx) {
  state.setup.selectedPlayers.splice(idx, 1);
  renderSetupParticipants();
  playSound('undo');
}

export function shuffleSoloPlayers() {
  const arr = state.setup.selectedPlayers;
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  renderSetupParticipants();
  playSound('dart');
  showToast('Ordre tiré au sort !');
}

export function selectTeamIdx(i) {
  state.setup.activeTeamIdx = i;
  document.querySelectorAll('#teams-list .team-box').forEach((box, idx) => {
    box.classList.toggle('is-target', idx === i);
  });
  const activeT = state.setup.teams[i];
  const nameEl = document.getElementById('active-team-name');
  if (nameEl && activeT) nameEl.textContent = activeT.name || `Équipe ${i + 1}`;
}

export function addTeam() {
  const s = state.setup;
  if (s.teams.length >= 4) {
    showToast('Maximum 4 équipes');
    return;
  }
  s.teams.push({ name: `Équipe ${s.teams.length + 1}`, members: [] });
  s.activeTeamIdx = s.teams.length - 1;
  renderSetupParticipants();
  playSound('dart');
}

export function removeTeam(i) {
  const s = state.setup;
  if (s.teams.length <= 2) return;
  s.teams.splice(i, 1);
  s.activeTeamIdx = Math.min(s.activeTeamIdx, s.teams.length - 1);
  renderSetupParticipants();
  playSound('undo');
}

export function removeTeamMember(ti, mi) {
  state.setup.teams[ti].members.splice(mi, 1);
  renderSetupParticipants();
  playSound('undo');
}

export function assignSavedToTeam(name) {
  const s = state.setup;
  if (s.teams.some((t) => t.members.includes(name))) {
    showToast(`${name} est déjà dans une équipe`);
    return;
  }
  s.teams[s.activeTeamIdx].members.push(name);
  renderSetupParticipants();
  playSound('dart');
}

export function distributeTeamMembers() {
  const s = state.setup;
  const all = [];
  s.teams.forEach((t) => { all.push(...t.members); t.members = []; });
  if (all.length < 2) {
    showToast('Ajoutez au moins 2 joueurs');
    return;
  }
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  all.forEach((m, idx) => s.teams[idx % s.teams.length].members.push(m));
  renderSetupParticipants();
  playSound('dart');
  showToast('Joueurs répartis !');
}

export function shuffleTeamsOrder() {
  const s = state.setup;
  for (let i = s.teams.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [s.teams[i], s.teams[j]] = [s.teams[j], s.teams[i]];
  }
  s.teams.forEach((t) => {
    for (let i = t.members.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [t.members[i], t.members[j]] = [t.members[j], t.members[i]];
    }
  });
  renderSetupParticipants();
  playSound('dart');
  showToast('Ordre mélangé !');
}

export function bindSetupEvents() {
  const setupView = document.getElementById('view-setup');
  if (!setupView) return;

  setupView.addEventListener('click', (e) => {
    if (e.target.closest('.team-name-input')) {
      const ti = Number(e.target.dataset.ti);
      selectTeamIdx(ti);
      return;
    }
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const act = el.dataset.action;

    if (act === 'setup-opt') {
      let val = el.dataset.v;
      if (el.dataset.type === 'number') val = Number(val);
      else if (el.dataset.type === 'bool') val = val === 'true';
      setSetupOpt(el.dataset.k, val);
    } else if (act === 'setup-team-mode') {
      setSetupTeamMode(el.dataset.flag === 'true');
    } else if (act === 'remove-solo-player') {
      removeSoloPlayer(Number(el.dataset.idx));
    } else if (act === 'toggle-solo-saved') {
      toggleSoloSaved(el.dataset.name);
    } else if (act === 'select-team') {
      selectTeamIdx(Number(el.dataset.ti));
    } else if (act === 'remove-team') {
      removeTeam(Number(el.dataset.ti));
    } else if (act === 'remove-team-member') {
      removeTeamMember(Number(el.dataset.ti), Number(el.dataset.mi));
    } else if (act === 'assign-team-saved') {
      assignSavedToTeam(el.dataset.name);
    }
  });

  setupView.addEventListener('input', (e) => {
    const inp = e.target.closest('.team-name-input');
    if (!inp) return;
    const ti = Number(inp.dataset.ti);
    state.setup.teams[ti].name = inp.value;
    if (state.setup.activeTeamIdx === ti) {
      document.getElementById('active-team-name').textContent = inp.value || `Équipe ${ti + 1}`;
    }
  });

  const soloInp = document.getElementById('solo-new-input');
  if (soloInp) {
    soloInp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addNewRecurringPlayer(false);
      }
    });
  }

  const teamInp = document.getElementById('team-new-input');
  if (teamInp) {
    teamInp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addNewRecurringPlayer(true);
      }
    });
  }
}
