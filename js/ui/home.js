/* =====================================================================
   ACCUEIL, BANDEAU REPRISE AUTOMATIQUE & BASE DE JOUEURS
===================================================================== */
import { KEYS } from '../constants.js';
import { state } from '../state.js';
import {
  safeLoad,
  safeSave,
  safeRemove,
  loadActiveMatch,
  addPlayerToDb,
  updateHomePlayersCount
} from '../storage.js';
import { playSound } from '../audio.js';
import { renderStatsView } from '../stats.js';
import { esc, openModal, showToast } from './feedback.js';
import { showView } from './navigation.js';
import { renderSetupParticipants } from './setup.js';

function getResumeModeName(g) {
  if (g.mode === 'naval') return '⚓ Bataille navale';
  if (g.mode === 'decathlon') return '🎪 Party';
  if (g.mode === 'minigolf') return `⛳ Mini-Golf (${g.mgCourse ? g.mgCourse.length : 9}T)`;
  if (g.mode === 'bowling') return `🎳 Bowling (${g.bwCourse ? g.bwCourse.length : 10}M)`;
  if (g.mode === 'ko') return `🥊 Boxe (${g.koMaxHp || 100} PV)`;
  if (g.mode === 'custom') return g.customRule ? g.customRule.name : 'Duel 3 fléchettes';
  if (g.mode === 'horloge') return "Tour de l'Horloge";
  if (g.mode === 'cricket') return g.cricketVariant === 'classic' ? 'Cricket Classique' : 'Cricket Cut-Throat';
  return g.mode;
}

export function renderResumeBanner() {
  const slot = document.getElementById('resume-slot');
  if (!slot) return;
  const saved = loadActiveMatch();
  if (!saved) {
    slot.innerHTML = '';
    return;
  }
  const g = saved.game;
  const isNavalPlacement = g.mode === 'naval' && g.navalPhase && g.navalPhase !== 'play';
  const navalPlacingIdx = (g.navalPhase || '').endsWith('1') ? 1 : 0;
  const act = isNavalPlacement ? (g.players[navalPlacingIdx] || g.players[0]) : (g.players[g.activeIdx] || g.players[0]);
  const modeName = getResumeModeName(g);
  const d = new Date(saved.savedAt);
  const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  const who = g.isTeamMode && act.members && act.members.length
    ? `${act.name} (${act.members[act.memberIdx || 0]})`
    : act.name;
  const actionLabel = isNavalPlacement ? 'Placement de' : 'Tour de';

  slot.innerHTML = `
    <div class="resume-banner">
      <div class="resume-top">
        <div style="min-width:0;flex:1;">
          <div class="resume-kicker"><span class="resume-dot"></span> Reprendre la partie en cours</div>
          <div style="font-size:15px;font-weight:900;">${esc(modeName)}</div>
          <div style="font-size:12px;color:#cbd5e1;margin-top:2px;">${actionLabel} <strong style="color:#fff;">${esc(who)}</strong> • ${g.players.length} ${g.isTeamMode ? (g.players.length > 1 ? 'équipes' : 'équipe') : (g.players.length > 1 ? 'participants' : 'participant')}</div>
        </div>
        <span class="badge badge-muted">${hm}</span>
      </div>
      <div class="resume-actions">
        <button class="resume-btn-play" data-action="resume-saved">▶ Reprendre</button>
        <button class="resume-btn-del" data-action="abandon-saved">✕</button>
      </div>
    </div>
  `;
}

export function confirmAbandonSaved() {
  openModal('Abandonner la partie en cours ?', 'La sauvegarde de cette partie sera supprimée.', [
    { label: 'Annuler', cls: 'btn-secondary' },
    {
      label: 'Abandonner',
      cls: 'btn-danger',
      onClick: () => {
        safeRemove(KEYS.activeMatch);
        renderResumeBanner();
        playSound('undo');
      }
    }
  ]);
}

export function openPlayersView() {
  renderPlayersDb();
  showView('players');
  playSound('dart');
}

export function renderPlayersDb() {
  updateHomePlayersCount();
  const cnt = document.getElementById('players-db-count');
  if (cnt) cnt.textContent = String(state.savedPlayers.length);
  const list = document.getElementById('players-db-list');
  if (!list) return;

  if (state.savedPlayers.length === 0) {
    list.innerHTML = '<div class="card" style="text-align:center;color:var(--muted);font-size:13px;">Aucun joueur enregistré. Ajoutez-en un ci-dessus.</div>';
    return;
  }

  list.innerHTML = state.savedPlayers.map((name, idx) => {
    const st = state.playerStats[name];
    const parts = [];
    if (st && st.byMode && typeof st.byMode === 'object') {
      let multiGames = 0;
      let multiWins = 0;
      let soloGames = 0;
      Object.entries(st.byMode).forEach(([modeKey, m]) => {
        if (!m || modeKey.includes('__')) return;
        const gCount = m.games || 0;
        if (modeKey === 'minigolf') {
          const mgMulti = m.mgMultiGames || 0;
          multiGames += mgMulti;
          multiWins += (m.mgMultiWins || 0);
          soloGames += Math.max(0, gCount - mgMulti);
        } else if (modeKey === 'bowling') {
          const bwMulti = m.bwMultiGames || 0;
          multiGames += bwMulti;
          multiWins += (m.bwMultiWins || 0);
          soloGames += Math.max(0, gCount - bwMulti);
        } else {
          multiGames += gCount;
          multiWins += (m.wins || 0);
        }
      });
      if (multiGames > 0) {
        const multiLosses = Math.max(0, multiGames - multiWins);
        parts.push(`${multiWins}V • ${multiLosses}D`);
      }
      if (soloGames > 0) {
        parts.push(`${soloGames} solo`);
      }
    } else if (st && st.games > 0) {
      const losses = Math.max(0, st.games - st.wins);
      parts.push(`${st.wins}V • ${losses}D`);
    }
    if (st && (st.botGames || 0) > 0) {
      const botLosses = Math.max(0, st.botGames - (st.botWins || 0));
      parts.push(`🤖 ${st.botWins || 0}V • ${botLosses}D`);
    }
    const info = parts.length > 0 ? parts.join(' | ') : 'Aucune partie enregistrée';
    return `
      <div class="player-row">
        <button type="button" class="player-row-trigger" data-action="open-player-profile" data-name="${esc(name)}" title="Voir le profil de ${esc(name)}">
          <span class="player-num">${idx + 1}</span>
          <span style="flex:1;min-width:0;text-align:left;">
            <span style="display:block;font-size:14.5px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(name)}</span>
            <span style="display:block;font-size:11px;color:var(--muted);">${info}</span>
          </span>
        </button>
        <button class="btn-danger" style="min-height:36px;padding:7px 11px;font-size:11.5px;flex-shrink:0;" data-action="delete-player-db" data-name="${esc(name)}">🗑️ Supprimer</button>
      </div>
    `;
  }).join('');
}

export function addPlayerFromDb() {
  const inp = document.getElementById('db-new-player-input');
  const res = addPlayerToDb(inp.value);
  if (!res) {
    showToast('Entrez un prénom');
    return;
  }
  inp.value = '';
  if (res.existed) {
    showToast(`${res.name} existe déjà`);
    return;
  }
  renderPlayersDb();
  playSound('multi');
  showToast(`${res.name} ajouté à la base`);
}

export function confirmDeletePlayerFromDb(name, onClearGame) {
  const st = state.playerStats[name];
  const totalG = st ? ((st.games || 0) + (st.botGames || 0)) : 0;
  const msg = totalG > 0
    ? `Supprimer <strong>${esc(name)}</strong> de la base de joueurs ainsi que <strong>toutes ses statistiques et sa présence dans les classements</strong> (${totalG} partie${totalG > 1 ? 's' : ''}) ?`
    : `Supprimer <strong>${esc(name)}</strong> de la base de joueurs ?`;

  openModal('Supprimer ce joueur ?', msg, [
    { label: 'Annuler', cls: 'btn-secondary' },
    {
      label: 'Supprimer définitivement',
      cls: 'btn-danger',
      onClick: () => {
        state.savedPlayers = state.savedPlayers.filter((n) => n !== name);
        safeSave(KEYS.players, state.savedPlayers);

        if (state.playerStats[name]) {
          delete state.playerStats[name];
          Object.keys(state.expandedStats).forEach((k) => {
            if (k === name || k.endsWith(`:${name}`)) delete state.expandedStats[k];
          });
          safeSave(KEYS.stats, state.playerStats);
        }

        const saved = loadActiveMatch();
        if (saved && saved.game.players.some((p) => p.name === name || (Array.isArray(p.members) && p.members.includes(name)))) {
          safeRemove(KEYS.activeMatch);
          if (state.game && state.game.players.some((p) => p.name === name || (Array.isArray(p.members) && p.members.includes(name)))) {
            if (onClearGame) onClearGame();
            state.game = null;
          }
        }

        state.setup.selectedPlayers = state.setup.selectedPlayers.filter((n) => n !== name);
        state.setup.teams.forEach((t) => { t.members = t.members.filter((m) => m !== name); });
        const last = safeLoad(KEYS.lastPlayers, []);
        if (Array.isArray(last)) safeSave(KEYS.lastPlayers, last.filter((n) => n !== name));

        updateHomePlayersCount();
        renderPlayersDb();
        if (!document.getElementById('view-setup').classList.contains('hidden')) renderSetupParticipants();
        if (!document.getElementById('view-stats').classList.contains('hidden')) renderStatsView();
        playSound('undo');
        showToast(`${name} supprimé (base + stats)`);
      }
    }
  ]);
}
