/* =====================================================================
   POINT D'ENTRÉE PRINCIPAL (INITIALISATION & DÉLÉGATION D'ÉVÉNEMENTS)
===================================================================== */
import { state } from './state.js';
import { initPlayers, updateHomePlayersCount } from './storage.js';
import { initSound, toggleSound, playSound } from './audio.js';
import { initSW, initWakeLock, toggleWakeLock, applyPendingSwUpdate } from './pwa.js';
import {
  initStats,
  renderStatsView,
  setStatsMode,
  setStatsVariant,
  setStatsMgFilter,
  toggleMgFilters,
  setStatsScope,
  setStatsBotDiff,
  setStatsSort,
  confirmResetStats,
  bindStatsEvents,
  openPlayerProfile,
  openMatchLogModal,
  openBackupModal
} from './stats.js';
import { ensureRulesSeeded } from './games/custom/schema.js';
import {
  startGame,
  resumeSavedGame,
  undoLast,
  setMultiplier,
  inputDart,
  inputCricket,
  inputHorloge,
  inputMinigolfShot,
  validateMinigolfTurn,
  inputBowlingShot,
  clearAllGameTimers,
  confirmExitGame,
  showGameRulesModal,
  rematch,
  editAfterMatch,
  scheduleBotIfNeeded
} from './games/matchController.js';
import {
  renderNavalPlaceView,
  navalReadyToPlace,
  navalToggleSector,
  navalRandomDraft,
  navalClearDraft,
  navalConfirmFleet
} from './ui/navalPlace.js';
import { openNavalMissHistory } from './ui/gameBoard.js';
import {
  openMinigolfSvgModal,
  closeMinigolfSvgModal,
  openMinigolfScorecard
} from './ui/minigolfBoard.js';
import {
  openBowlingSvgModal,
  closeBowlingSvgModal,
  openBowlingScorecard
} from './ui/bowlingBoard.js';
import { openLogoZoom, closeLogoZoom, replayLogoZoom, preloadLogoLayers } from './ui/logoAnim.js';
import { dismissModalIfAllowed } from './ui/feedback.js';
import { registerViewHandler, showView } from './ui/navigation.js';
import {
  renderResumeBanner,
  openPlayersView,
  renderPlayersDb,
  addPlayerFromDb,
  confirmDeletePlayerFromDb,
  confirmAbandonSaved
} from './ui/home.js';
import {
  openSetup,
  toggleBotOpponent,
  setBotDifficulty,
  addNewRecurringPlayer,
  shuffleSoloPlayers,
  addTeam,
  distributeTeamMembers,
  shuffleTeamsOrder,
  bindSetupEvents
} from './ui/setup.js';
import {
  openTrainingSetup,
  openSniperModal,
  closeSniperModal,
  setSniperRing,
  setSniperNum,
  launchSniperTraining,
  startTraining,
  toggleTrDots,
  undoTrDart,
  openTrSummary,
  bindTrainingSetupEvents
} from './training/controller.js';

function buildStandardNumGrid() {
  const grid = document.getElementById('num-grid');
  if (!grid || grid.children.length > 0) return;
  for (let n = 1; n <= 20; n++) {
    const btn = document.createElement('button');
    btn.className = 'key-btn';
    btn.textContent = n;
    btn.dataset.action = 'input-dart-num';
    btn.dataset.val = String(n);
    grid.appendChild(btn);
  }
}

function bindGlobalActions() {
  const app = document.getElementById('app');
  if (!app) return;

  app.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const act = el.dataset.action;

    switch (act) {
      case 'show-view':
        showView(el.dataset.view);
        break;
      case 'toggle-sound':
        toggleSound();
        break;
      case 'toggle-wakelock':
        toggleWakeLock();
        break;
      case 'open-players':
        openPlayersView();
        break;
      case 'open-stats':
        showView('stats');
        playSound('dart');
        break;
      case 'open-setup':
        openSetup(el.dataset.mode);
        break;
      case 'open-training-setup':
        openTrainingSetup();
        break;

      // Reprise accueil
      case 'resume-saved':
        if (!resumeSavedGame()) renderResumeBanner();
        break;
      case 'abandon-saved':
        confirmAbandonSaved();
        break;

      // Base de joueurs
      case 'add-player-db':
        addPlayerFromDb();
        break;
      case 'delete-player-db':
        confirmDeletePlayerFromDb(el.dataset.name, clearAllGameTimers);
        break;

      // Setup global
      case 'shuffle-solo':
        shuffleSoloPlayers();
        break;
      case 'toggle-bot':
        toggleBotOpponent();
        break;
      case 'set-bot-diff':
        setBotDifficulty(el.dataset.diff);
        break;
      case 'add-recurring-solo':
        addNewRecurringPlayer(false);
        break;
      case 'add-recurring-team':
        addNewRecurringPlayer(true);
        break;
      case 'distribute-teams':
        distributeTeamMembers();
        break;
      case 'shuffle-teams':
        shuffleTeamsOrder();
        break;
      case 'add-team':
        addTeam();
        break;
      case 'start-game':
        startGame();
        break;

      // Jeu
      case 'confirm-exit-game':
        confirmExitGame();
        break;
      case 'show-game-rules':
        showGameRulesModal();
        break;
      case 'undo-last':
        undoLast();
        break;
      case 'set-mult':
        setMultiplier(Number(el.dataset.mult));
        break;
      case 'input-dart-num':
        inputDart(Number(el.dataset.val), state.multiplier);
        break;
      case 'input-dart':
        inputDart(Number(el.dataset.val), Number(el.dataset.mult));
        break;
      case 'input-cricket': {
        const forced = el.dataset.mult !== undefined ? Number(el.dataset.mult) : undefined;
        inputCricket(Number(el.dataset.target), forced);
        break;
      }
      case 'input-horloge':
        inputHorloge(Number(el.dataset.steps));
        break;
      case 'mg-shot':
        inputMinigolfShot(el.dataset.shot, false);
        break;
      case 'mg-validate':
        validateMinigolfTurn(false);
        break;
      case 'mg-open-svg':
        openMinigolfSvgModal();
        break;
      case 'close-minigolf-svg':
        closeMinigolfSvgModal();
        break;
      case 'mg-open-scorecard':
        openMinigolfScorecard();
        break;
      case 'bw-shot':
        inputBowlingShot(el.dataset.shot, false);
        break;
      case 'bw-open-svg':
        openBowlingSvgModal();
        break;
      case 'close-bowling-svg':
        closeBowlingSvgModal();
        break;
      case 'bw-open-scorecard':
        openBowlingScorecard();
        break;

      // Fin de match
      case 'rematch':
        rematch(el.dataset.strategy);
        break;
      case 'edit-after-match':
        editAfterMatch();
        break;

      // Stats
      case 'stats-tab':
        setStatsMode(el.dataset.mode);
        break;
      case 'stats-variant':
        setStatsVariant(el.dataset.variant);
        break;
      case 'stats-mg-filter':
        setStatsMgFilter(el.dataset.k, el.dataset.v);
        break;
      case 'toggle-mg-filters':
        toggleMgFilters();
        break;
      case 'open-player-profile':
        openPlayerProfile(el.dataset.name);
        break;
      case 'open-match-log':
        openMatchLogModal();
        break;
      case 'open-backup-modal':
        openBackupModal();
        break;
      case 'stats-scope':
        setStatsScope(el.dataset.scope);
        break;
      case 'stats-bot-diff':
        setStatsBotDiff(el.dataset.diff);
        break;
      case 'sort-stats':
        setStatsSort(el.dataset.sort);
        break;
      case 'confirm-reset-stats':
        confirmResetStats();
        break;

      // Entraînement live & bilan
      case 'tr-toggle-dots':
        toggleTrDots();
        break;
      case 'tr-undo':
        undoTrDart();
        break;
      case 'tr-summary':
        openTrSummary();
        break;
      case 'tr-restart':
        startTraining();
        break;

      // Modale Sniper
      case 'sn-ring':
        setSniperRing(el.dataset.ring);
        break;
      case 'sn-num':
        setSniperNum(Number(el.dataset.num));
        break;
      case 'close-sniper-modal':
        closeSniperModal();
        break;
      case 'launch-sniper':
        launchSniperTraining();
        break;

      // Zoom logo accueil
      case 'open-logo-zoom':
        openLogoZoom();
        break;
      case 'replay-logo-anim':
        replayLogoZoom();
        break;
      case 'close-logo-zoom':
        closeLogoZoom();
        break;

      // Placement Bataille navale
      case 'naval-ready':
        navalReadyToPlace();
        break;
      case 'naval-toggle-sec':
        navalToggleSector(Number(el.dataset.num));
        break;
      case 'naval-random':
        navalRandomDraft();
        break;
      case 'naval-clear':
        navalClearDraft();
        break;
      case 'naval-confirm':
        navalConfirmFleet(scheduleBotIfNeeded);
        break;
      case 'naval-miss-history':
        openNavalMissHistory(Number(el.dataset.idx));
        break;
    }
  });

  const dbInp = document.getElementById('db-new-player-input');
  if (dbInp) {
    dbInp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addPlayerFromDb();
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    closeSniperModal();
    closeBowlingSvgModal();
    closeMinigolfSvgModal();
    closeLogoZoom();
    dismissModalIfAllowed();
  });

  const modalEl = document.getElementById('modal');
  if (modalEl) {
    modalEl.addEventListener('click', (e) => {
      if (e.target === modalEl) dismissModalIfAllowed();
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  initSound();
  initStats();
  try {
    initPlayers();
  } catch (e) {}
  try {
    ensureRulesSeeded();
  } catch (e) {}

  registerViewHandler('leaveGame', clearAllGameTimers);
  registerViewHandler('home', () => {
    renderResumeBanner();
    updateHomePlayersCount();
    applyPendingSwUpdate();
  });
  registerViewHandler('players', renderPlayersDb);
  registerViewHandler('stats', renderStatsView);
  registerViewHandler('naval-place', renderNavalPlaceView);

  buildStandardNumGrid();
  bindGlobalActions();
  bindSetupEvents();
  bindStatsEvents();
  bindTrainingSetupEvents();

  try { renderResumeBanner(); } catch (e) {}
  try { preloadLogoLayers(); } catch (e) {}
  try { initSW(); } catch (e) {}
  try { initWakeLock(); } catch (e) {}

  // Stabilise iOS Safari / PWA standalone lors des bascules portrait <-> paysage
  const stabilizeViewport = () => {
    window.scrollTo(0, 0);
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
  };
  const onRotateSettle = () => {
    stabilizeViewport();
    setTimeout(stabilizeViewport, 80);
    setTimeout(stabilizeViewport, 280);
  };
  window.addEventListener('orientationchange', onRotateSettle, { passive: true });
  const mql = window.matchMedia && window.matchMedia('(orientation: landscape)');
  if (mql && typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', onRotateSettle);
  }
});
