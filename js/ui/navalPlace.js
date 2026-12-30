/* =====================================================================
   INTERFACE DE PLACEMENT SECRET (BATAILLE NAVALE)
===================================================================== */
import { state } from '../state.js';
import { saveActiveMatch } from '../storage.js';
import { playSound } from '../audio.js';
import { generateRandomShips } from '../games/naval.js';
import { esc, showToast } from './feedback.js';
import { showView } from './navigation.js';
import { renderGame } from './gameBoard.js';

export function renderNavalPlaceView() {
  const g = state.game;
  if (!g || g.mode !== 'naval') return;
  const sub = document.getElementById('naval-place-sub');
  const body = document.getElementById('naval-place-body');
  const footer = document.getElementById('naval-place-footer');
  if (!body || !footer) return;

  const phase = g.navalPhase || 'privacy-0';
  const pIdx = phase.endsWith('1') ? 1 : 0;
  const player = g.players[pIdx];
  const other = g.players[1 - pIdx];

  if (phase === 'privacy-0' || phase === 'privacy-1') {
    if (sub) sub.textContent = `Confidentialité • ${player.name}`;
    footer.classList.add('hidden');
    footer.innerHTML = '';
    body.innerHTML = `
      <div class="naval-privacy-card">
        <div style="font-size:44px;line-height:1;margin-bottom:10px;">🔒</div>
        <div style="font-size:18px;font-weight:900;color:#fff;margin-bottom:8px;">
          Cachez l'écran à ${esc(other.name)} !
        </div>
        <div style="font-size:13px;color:var(--muted);line-height:1.5;margin-bottom:18px;">
          C'est au tour de <strong style="color:var(--cyan);">${esc(player.name)}</strong> de placer secrètement ses <strong>3 bateaux</strong> (secteurs 1 à 20, 3 PV chacun).
        </div>
        <button type="button" class="btn-primary" data-action="naval-ready">⚓ Prêt à placer mes bateaux</button>
      </div>
    `;
    return;
  }

  if (sub) sub.textContent = `Flotte de ${player.name} (${(g.navalDraft || []).length}/3)`;
  const draft = Array.isArray(g.navalDraft) ? g.navalDraft : [];

  const gridHtml = Array.from({ length: 20 }, (_, i) => i + 1).map((n) => {
    const sel = draft.includes(n);
    return `
      <button type="button" class="naval-sec-btn ${sel ? 'selected' : ''}" data-action="naval-toggle-sec" data-num="${n}">
        <span>${n}</span>
        ${sel ? '<span style="font-size:10px;">🚢</span>' : ''}
      </button>
    `;
  }).join('');

  const slotsHtml = [0, 1, 2].map((i) => {
    const sec = draft[i];
    return sec
      ? `<span class="badge badge-cyan" style="font-size:12px;padding:5px 10px;">🚢 Secteur ${sec} (3 PV)</span>`
      : `<span class="badge badge-muted" style="font-size:12px;padding:5px 10px;">Bateau ${i + 1} : —</span>`;
  }).join('');

  body.innerHTML = `
    <div class="card" style="margin-bottom:12px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
        <div>
          <div style="font-size:15px;font-weight:900;">🚢 Flotte de ${esc(player.name)}</div>
          <div style="font-size:11.5px;color:var(--muted);">Choisissez 3 secteurs (1 à 20) hors bulle</div>
        </div>
        <div style="display:flex;gap:6px;">
          <button type="button" class="btn-secondary btn-sm" data-action="naval-random">🎲 Aléatoire</button>
          <button type="button" class="btn-secondary btn-sm" data-action="naval-clear">Effacer</button>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">${slotsHtml}</div>
      <div class="naval-place-grid">${gridHtml}</div>
    </div>
    <div class="info-box" style="margin-top:0;">
      <strong>Rappel :</strong> Simple = <strong>-1 PV</strong> • Double = <strong>-2 PV</strong> • Triple = <strong>-3 PV (Coulé direct)</strong> • Bulle 25/50 = <strong>Indice radar</strong>.
    </div>
  `;

  footer.classList.remove('hidden');
  footer.innerHTML = `
    <button type="button" class="btn-primary" style="${draft.length === 3 ? '' : 'opacity:0.45;'}" data-action="naval-confirm">
      ✅ Valider ma flotte (${draft.length}/3)
    </button>
  `;
}

function resetNavalPlaceScroll() {
  const body = document.getElementById('naval-place-body');
  if (!body) return;
  body.scrollTop = 0;
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      const b = document.getElementById('naval-place-body');
      if (b) b.scrollTop = 0;
    });
  }
}

export function navalReadyToPlace() {
  const g = state.game;
  if (!g || g.mode !== 'naval') return;
  g.navalPhase = g.navalPhase === 'privacy-1' ? 'place-1' : 'place-0';
  g.navalDraft = [];
  saveActiveMatch();
  renderNavalPlaceView();
  resetNavalPlaceScroll();
  playSound('dart');
}

export function navalToggleSector(num) {
  const g = state.game;
  if (!g || g.mode !== 'naval') return;
  if (!Array.isArray(g.navalDraft)) g.navalDraft = [];
  const idx = g.navalDraft.indexOf(num);
  if (idx >= 0) {
    g.navalDraft.splice(idx, 1);
    playSound('undo');
  } else if (g.navalDraft.length < 3) {
    g.navalDraft.push(num);
    playSound('dart');
  } else {
    showToast('3 bateaux maximum (touchez-en un pour le retirer)');
    return;
  }
  saveActiveMatch();
  renderNavalPlaceView();
}

export function navalRandomDraft() {
  const g = state.game;
  if (!g || g.mode !== 'naval') return;
  g.navalDraft = generateRandomShips(3).map((s) => s.sector);
  saveActiveMatch();
  playSound('multi');
  renderNavalPlaceView();
}

export function navalClearDraft() {
  const g = state.game;
  if (!g || g.mode !== 'naval') return;
  g.navalDraft = [];
  saveActiveMatch();
  playSound('undo');
  renderNavalPlaceView();
}

export function navalConfirmFleet(onStartPlay) {
  const g = state.game;
  if (!g || g.mode !== 'naval') return;
  const draft = Array.isArray(g.navalDraft) ? g.navalDraft : [];
  if (draft.length !== 3) {
    showToast('Placez exactement 3 bateaux avant de valider');
    return;
  }
  const pIdx = g.navalPhase === 'place-1' ? 1 : 0;
  g.players[pIdx].ships = draft.map((sector) => ({
    sector,
    hp: 3,
    maxHp: 3,
    discovered: false
  }));
  g.navalDraft = [];

  if (pIdx === 0 && !g.players[1].isBot) {
    g.navalPhase = 'privacy-1';
    saveActiveMatch();
    renderNavalPlaceView();
    resetNavalPlaceScroll();
    playSound('multi');
    return;
  }

  g.navalPhase = 'play';
  g.activeIdx = 0;
  saveActiveMatch();
  showView('game');
  renderGame(true);
  if (onStartPlay) onStartPlay();
  playSound('win');
}
