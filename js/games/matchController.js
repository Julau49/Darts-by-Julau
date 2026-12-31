/* =====================================================================
   CONTRÔLEUR DE MATCH (LANCEMENT, SAISIE, UNDO, BOT, FIN DE PARTIE)
===================================================================== */
import { KEYS, BOT_LEVELS } from '../constants.js';
import { state } from '../state.js';
import { safeSave, safeRemove, saveActiveMatch, loadActiveMatch, buildMatchLogEntry, appendMatchLog } from '../storage.js';
import { playSound } from '../audio.js';
import { computeBotAction } from '../bot.js';
import { recordMatchStats } from '../stats.js';
import { makeEntity, nextActiveIdx, rankBadge, computeRanking } from './entities.js';
import { applyX01Dart } from './x01.js';
import { applyCricketDart } from './cricket.js';
import { applyHorlogeDart } from './horloge.js';
import { normalizeRule, isBullRuleAllowed } from './custom/schema.js';
import { applyCustomDart, rollBoostedSector, createBoostDeck } from './custom/engine.js';
import { applyKoDart } from './ko.js';
import { applyNavalDart, generateRandomShips } from './naval.js';
import {
  applyDecathlonDart,
  drawDecathlonChallengeIds,
  getDecathlonChallengeById,
  getDecathlonChallengeByTitle,
  loadRecentDecathlonIds,
  saveRecentDecathlonIds
} from './decathlon.js';
import {
  generateMinigolfCourse,
  applyMinigolfShot,
  finalizeMinigolfHole,
  canValidateMinigolfNow
} from './minigolf.js';
import {
  generateBowlingCourse,
  createEmptyBowlingFrames,
  applyBowlingShot
} from './bowling.js';
import { openModal, showToast, triggerHighlightFx } from '../ui/feedback.js';
import { showView, buildModeDescription, syncSetupFromGame } from '../ui/navigation.js';
import { openSetup } from '../ui/setup.js';
import { renderGame, syncMultUI, markKoEventSeen } from '../ui/gameBoard.js';
import { markBowlingEventSeen, clearBowlingAnimTimer } from '../ui/bowlingBoard.js';
import { renderWinView } from '../ui/win.js';

export function clearBotTimer() {
  if (state.botTimer) {
    clearTimeout(state.botTimer);
    state.botTimer = null;
  }
}

export function clearAllGameTimers() {
  clearBotTimer();
  clearBowlingAnimTimer();
}

export function getBotActionDelayMs(g) {
  if (!g) return 650;
  if (g.mode === 'bowling') {
    if (g.bwLastEvent && (g.bwLastEvent.frameFinished || g.bwLastEvent.rackCleared)) return 2800;
    return 1250;
  }
  if (g.mode === 'ko') {
    if (g.lastCombatEvent && g.players.filter((pl) => pl.rank === null).every((pl) => pl.roundDarts.length === 0)) {
      return 2200;
    }
    return 650;
  }
  if (g.mode === 'decathlon') {
    if (g.lastDecathlonEvent && g.players.every((pl) => pl.roundDarts.length === 0)) {
      return 2200;
    }
    return 650;
  }
  if (g.mode === 'minigolf') {
    const starter = g.legStarterIdx || 0;
    const act = g.players[g.activeIdx];
    if (g.mgLastHoleEvent && g.activeIdx === starter && act && (act.mgCurrentDarts || []).length === 0) {
      return 2200;
    }
    return 650;
  }
  if (g.mode === 'naval') {
    if (g.navalEvent && (g.navalEvent.type === 'sunk' || g.navalEvent.type === 'clue')) return 1800;
    return 1100;
  }
  if (g.mode === '501' || g.mode === '301') {
    const bot = g.players[g.activeIdx];
    if (bot && (!bot.turnDarts || bot.turnDarts.length === 0) && g.players.length > 1) {
      const n = g.players.length;
      for (let s = 1; s < n; s++) {
        const prev = g.players[(g.activeIdx - s + n) % n];
        if (prev && prev.rank === null) {
          if (!prev.lastVisitBust && Array.isArray(prev.lastVisit) && prev.lastVisit.length === 3) {
            const visitPts = prev.lastVisit.reduce((sum, d) => sum + (d.pts || 0), 0);
            if (visitPts === 180) return 1400;
          }
          break;
        }
      }
    }
    return 650;
  }
  return 650;
}

export function isBotTurn() {
  const g = state.game;
  if (!g || g.statsRecorded) return false;
  if (g.mode === 'naval' && g.navalPhase !== 'play') return false;
  const p = g.players[g.activeIdx];
  return !!(p && p.isBot && p.rank === null);
}

export function canUndoHuman() {
  const g = state.game;
  if (!g || g.statsRecorded || isBotTurn()) return false;
  if (!Array.isArray(g.history) || g.history.length === 0) return false;
  return g.history.some(
    (snap) => snap.players && snap.players[snap.activeIdx] && !snap.players[snap.activeIdx].isBot
  );
}

export function pushHistory() {
  const g = state.game;
  if (!g) return;
  const snap = JSON.parse(JSON.stringify({
    legNumber: g.legNumber,
    legStarterIdx: g.legStarterIdx,
    activeIdx: g.activeIdx,
    bullChallenge: g.bullChallenge,
    boostedSector: g.boostedSector || null,
    boostDeck: g.boostDeck || null,
    lastCombatEvent: g.lastCombatEvent || null,
    navalPhase: g.navalPhase || null,
    navalEvent: g.navalEvent || null,
    decathlonChallengeId: g.decathlonChallengeId || null,
    lastDecathlonEvent: g.lastDecathlonEvent || null,
    mgHoleIdx: g.mgHoleIdx ?? 0,
    mgPot: g.mgPot ?? 1,
    mgHoleResults: g.mgHoleResults || null,
    mgLastHoleEvent: g.mgLastHoleEvent || null,
    bwFrameIdx: g.bwFrameIdx ?? 0,
    bwLastEvent: g.bwLastEvent || null,
    finishedOrder: g.finishedOrder,
    indivStats: g.indivStats,
    players: g.players
  }));
  g.history.push(snap);
  if (g.history.length > 30) g.history.shift();
}

export function setMultiplier(m) {
  if (isBotTurn()) return;
  state.multiplier = m;
  syncMultUI();
  playSound('dart');
}

export function finishMatch(finishSound = 'win') {
  const g = state.game;
  clearAllGameTimers();
  playSound(finishSound || 'win');
  safeRemove(KEYS.activeMatch);
  if (g.mode === 'decathlon' && !g.partyCooldownSaved && Array.isArray(g.decathlonPool)) {
    saveRecentDecathlonIds(g.decathlonPool);
    g.partyCooldownSaved = true;
  }
  const ranking = computeRanking(g);
  g.lastRanking = ranking;
  if (!g.statsRecorded) {
    recordMatchStats(g, ranking);
    try {
      appendMatchLog(buildMatchLogEntry(g, ranking));
    } catch (e) {}
    g.statsRecorded = true;
  }
  renderWinView(ranking);
  showView('win');
}

export function handlePlayerFinishedRank(idx) {
  const g = state.game;
  clearAllGameTimers();
  state.multiplier = 1;
  syncMultUI();
  const p = g.players[idx];
  const rank = g.finishedOrder.length + 1;
  p.rank = rank;
  g.finishedOrder.push(idx);

  const rem = g.players.filter((pl) => pl.rank === null);
  if (g.players.length > 2 && rem.length >= 2) {
    playSound('win');
    renderGame(true);
    openModal(
      `🏆 ${p.name} termine ${rankBadge(rank)} !`,
      `Il reste <strong>${rem.length} ${g.isTeamMode ? 'équipes' : 'joueurs'}</strong> en course.`,
      [
        {
          label: 'Continuer avec les joueurs restants',
          cls: 'btn-primary',
          onClick: () => {
            if ((g.mode === '501' || g.mode === '301') && g.legsToWin > 1) {
              const startScore = g.mode === '501' ? 501 : 301;
              g.legNumber += 1;
              g.legStarterIdx = nextActiveIdx(g, g.legStarterIdx);
              g.activeIdx = g.legStarterIdx;
              g.players.forEach((pl) => {
                if (pl.rank === null) {
                  pl.score = startScore;
                  pl.turnStartScore = startScore;
                  pl.turnDarts = [];
                  pl.lastVisit = [];
                  pl.lastVisitBust = false;
                }
              });
            } else {
              g.activeIdx = nextActiveIdx(g, idx);
              const np = g.players[g.activeIdx];
              np.turnStartScore = np.score;
              np.turnDarts = [];
            }
            state.multiplier = 1;
            syncMultUI();
            saveActiveMatch();
            renderGame(true);
            scheduleBotIfNeeded();
          }
        },
        { label: 'Terminer la partie maintenant', cls: 'btn-secondary', onClick: () => finishMatch() }
      ],
      true,
      { dismissible: false }
    );
  } else {
    if (rem.length === 1) {
      const li = g.players.findIndex((pl) => pl.rank === null);
      g.players[li].rank = g.finishedOrder.length + 1;
      g.finishedOrder.push(li);
    }
    finishMatch();
  }
}

const engineHooks = {
  playSound,
  showToast,
  triggerHighlightFx,
  onPlayerFinishedRank: (idx) => handlePlayerFinishedRank(idx),
  onFinishMatch: (sound) => finishMatch(sound)
};

function afterHumanOrBotMove(finished) {
  state.multiplier = 1;
  syncMultUI();
  if (!finished && state.game && !state.game.statsRecorded) {
    saveActiveMatch();
    renderGame(true);
    scheduleBotIfNeeded();
  }
}

export function handleX01Dart(val, mult, fromBot) {
  if (!fromBot && isBotTurn()) return;
  pushHistory();
  const res = applyX01Dart(state.game, val, mult, engineHooks);
  if (res.finishedRank) {
    state.multiplier = 1;
    syncMultUI();
    return;
  }
  afterHumanOrBotMove(false);
}

export function handleCustomDart(val, mult, fromBot) {
  if (!fromBot && isBotTurn()) return;
  pushHistory();
  applyCustomDart(state.game, val, mult, engineHooks);
  afterHumanOrBotMove(state.game.statsRecorded);
}

export function handleKoDart(val, mult, fromBot) {
  if (!fromBot && isBotTurn()) return;
  pushHistory();
  applyKoDart(state.game, val, mult, engineHooks);
  afterHumanOrBotMove(state.game.statsRecorded);
}

export function handleNavalDart(val, mult, fromBot) {
  if (!fromBot && isBotTurn()) return;
  if (state.game.navalPhase !== 'play') return;
  pushHistory();
  applyNavalDart(state.game, val, mult, engineHooks);
  afterHumanOrBotMove(state.game.statsRecorded);
}

export function handleDecathlonDart(val, mult, fromBot) {
  if (!fromBot && isBotTurn()) return;
  pushHistory();
  applyDecathlonDart(state.game, val, mult, engineHooks);
  if (state.game && state.game.lastDecathlonEvent && !state.game.partyCooldownSaved && Array.isArray(state.game.decathlonPool)) {
    saveRecentDecathlonIds(state.game.decathlonPool);
    state.game.partyCooldownSaved = true;
  }
  afterHumanOrBotMove(state.game.statsRecorded);
}

export function inputDart(val, mult) {
  const g = state.game;
  if (!g || g.statsRecorded || isBotTurn()) return;
  if (g.mode === '501' || g.mode === '301') handleX01Dart(val, mult, false);
  else if (g.mode === 'custom') handleCustomDart(val, mult, false);
  else if (g.mode === 'ko') handleKoDart(val, mult, false);
  else if (g.mode === 'naval') handleNavalDart(val, mult, false);
  else if (g.mode === 'decathlon') handleDecathlonDart(val, mult, false);
}

export function inputCricket(target, forcedMult, fromBot) {
  const g = state.game;
  if (!g || g.mode !== 'cricket' || g.statsRecorded || (!fromBot && isBotTurn())) return;
  pushHistory();
  const m = forcedMult !== undefined ? forcedMult : (target === 25 ? 1 : state.multiplier);
  const res = applyCricketDart(g, target, m, engineHooks);
  if (res.finished) {
    state.multiplier = 1;
    syncMultUI();
    return;
  }
  afterHumanOrBotMove(false);
}

export function inputHorloge(steps, fromBot) {
  const g = state.game;
  if (!g || g.mode !== 'horloge' || g.statsRecorded || (!fromBot && isBotTurn())) return;
  pushHistory();
  const res = applyHorlogeDart(g, steps, engineHooks);
  if (res.finishedRank) return;
  if (!g.statsRecorded) {
    saveActiveMatch();
    renderGame(true);
    scheduleBotIfNeeded();
  }
}

export function inputMinigolfShot(shotType, fromBot) {
  const g = state.game;
  if (!g || g.mode !== 'minigolf' || g.statsRecorded || (!fromBot && isBotTurn())) return;
  pushHistory();
  applyMinigolfShot(g, shotType, engineHooks);
  afterHumanOrBotMove(g.statsRecorded);
}

export function validateMinigolfTurn(fromBot) {
  const g = state.game;
  if (!g || g.mode !== 'minigolf' || g.statsRecorded || (!fromBot && isBotTurn())) return;
  if (!canValidateMinigolfNow(g)) {
    showToast('Lancez vos fléchettes requises avant de valider');
    return;
  }
  pushHistory();
  finalizeMinigolfHole(g, engineHooks);
  afterHumanOrBotMove(g.statsRecorded);
}

export function inputBowlingShot(shotType, fromBot) {
  const g = state.game;
  if (!g || g.mode !== 'bowling' || g.statsRecorded || (!fromBot && isBotTurn())) return;
  pushHistory();
  applyBowlingShot(g, shotType, engineHooks);
  afterHumanOrBotMove(g.statsRecorded);
}

export function executeBotDart() {
  if (!isBotTurn()) return;
  const action = computeBotAction(state.game);
  if (!action) return;
  if (action.mode === 'x01') handleX01Dart(action.val, action.mult, true);
  else if (action.mode === 'cricket') inputCricket(action.target, action.mult, true);
  else if (action.mode === 'horloge') inputHorloge(action.steps, true);
  else if (action.mode === 'custom') handleCustomDart(action.val, action.mult, true);
  else if (action.mode === 'ko') handleKoDart(action.val, action.mult, true);
  else if (action.mode === 'naval') handleNavalDart(action.val, action.mult, true);
  else if (action.mode === 'decathlon') handleDecathlonDart(action.val, action.mult, true);
  else if (action.mode === 'minigolf') {
    if (action.validate) validateMinigolfTurn(true);
    else inputMinigolfShot(action.shotType, true);
  } else if (action.mode === 'bowling') {
    inputBowlingShot(action.shotType, true);
  }
}

export function scheduleBotIfNeeded() {
  clearBotTimer();
  if (!isBotTurn()) return;
  const delayMs = getBotActionDelayMs(state.game);
  state.botTimer = setTimeout(() => {
    state.botTimer = null;
    executeBotDart();
  }, delayMs);
}

export function startGame(customEntities, customRuleOverride) {
  clearAllGameTimers();
  const s = state.setup;
  const m = s.mode;
  const isTeam = (m === '501' || m === '301') && s.isTeamMode;
  const startScore = m === '501' ? 501 : (m === '301' ? 301 : 0);
  const customRule = m === 'custom'
    ? normalizeRule(customRuleOverride || {
      id: 'duel-3-fleches',
      name: 'Duel 3 fléchettes',
      dartsPerRound: 3,
      turnOrder: s.customTurnOrder === 'burst' ? 'burst' : 'alternating',
      targetWins: Math.max(1, Math.min(10, Number(s.customTargetWins || 3))),
      twoAhead: !!s.customTwoAhead,
      bullRuleMode: s.customTurnOrder === 'burst'
        ? 'off'
        : (isBullRuleAllowed({ turnOrder: s.customTurnOrder }) ? s.customBullMode : 'off'),
      boostedSector: !!s.customBoostedSector
    })
    : null;
  const koBoosted = m === 'ko' && !!s.koBoostedSector;

  let players = [];
  const indivStats = {};

  if (Array.isArray(customEntities) && customEntities.length >= ((m === 'minigolf' || m === 'bowling') ? 1 : 2)) {
    players = customEntities.map((e) => makeEntity(e.name, e.members || [], startScore, e.isBot, e.botDifficulty));
    if (isTeam) {
      players.forEach((t) => t.members.forEach((mem) => {
        indivStats[mem] = { name: mem, teamName: t.name, darts: 0, points: 0, bestVisit: 0, bulls: 0, tons: 0, bestCheckout: 0 };
      }));
    }
  } else if (isTeam) {
    if (s.teams.length < 2 || s.teams.some((t) => t.members.length < 1)) {
      showToast('Minimum 2 équipes avec au moins 1 joueur chacune');
      return;
    }
    players = s.teams.map((t, i) => {
      const tName = (t.name && t.name.trim()) ? t.name.trim() : `Équipe ${i + 1}`;
      t.members.forEach((mem) => {
        indivStats[mem] = { name: mem, teamName: tName, darts: 0, points: 0, bestVisit: 0, bulls: 0, tons: 0, bestCheckout: 0 };
      });
      return makeEntity(tName, [...t.members], startScore, false, null);
    });
  } else if (s.vsBot) {
    if (s.selectedPlayers.length < 1) {
      showToast('Sélectionnez votre joueur pour affronter le Bot');
      return;
    }
    const human = s.selectedPlayers[0];
    const bInfo = BOT_LEVELS[s.botDifficulty] || BOT_LEVELS.intermediaire;
    safeSave(KEYS.lastPlayers, [human]);
    players = [
      makeEntity(human, [], startScore, false, null),
      makeEntity(bInfo.name, [], startScore, true, s.botDifficulty)
    ];
  } else {
    if ((m === 'custom' || m === 'naval') && s.selectedPlayers.length !== 2) {
      showToast('Sélectionnez exactement 2 joueurs (ou activez le Bot)');
      return;
    }
    if (m === 'minigolf' || m === 'bowling') {
      if (s.selectedPlayers.length < 1) {
        showToast(`Sélectionnez au moins 1 joueur pour le ${m === 'bowling' ? 'Bowling' : 'Mini-Golf'}`);
        return;
      }
      if (m === 'minigolf' && s.minigolfScoring === 'skins' && s.selectedPlayers.length < 2) {
        showToast('Trou par trou nécessite au moins 2 joueurs');
        return;
      }
    } else if (s.selectedPlayers.length < 2) {
      showToast('Minimum 2 joueurs requis (ou activez le Bot pour jouer solo)');
      return;
    }
    safeSave(KEYS.lastPlayers, s.selectedPlayers);
    players = s.selectedPlayers.map((n) => makeEntity(n, [], startScore, false, null));
  }

  const koMaxHp = [50, 100, 150].includes(Number(s.koMaxHp)) ? Number(s.koMaxHp) : 100;
  if (m === 'ko') {
    players.forEach((pl) => {
      pl.hp = koMaxHp;
      pl.maxHp = koMaxHp;
    });
  }
  const koTurnOrder = players.length > 2
    ? 'burst'
    : (s.koTurnOrder === 'burst' ? 'burst' : 'alternating');

  if (m === 'naval') {
    players.forEach((pl) => {
      if (pl.isBot) pl.ships = generateRandomShips(3);
    });
  }

  const decathlonRounds = Math.max(5, Math.min(10, Number(s.decathlonRounds || 6)));
  let decathlonPool = [];
  let decathlonPoolTitles = [];
  if (m === 'decathlon') {
    const recentIds = loadRecentDecathlonIds();
    decathlonPool = drawDecathlonChallengeIds(decathlonRounds, recentIds);
    decathlonPoolTitles = decathlonPool.map((id) => getDecathlonChallengeById(id).title);
  }
  const minigolfHoles = Number(s.minigolfHoles) === 18 ? 18 : 9;
  const minigolfOrder = 'random';
  const minigolfObstacles = s.minigolfObstacles !== false;
  const minigolfScoring = (s.minigolfScoring === 'skins' && players.length >= 2) ? 'skins' : 'stroke';
  const mgCourse = m === 'minigolf'
    ? generateMinigolfCourse(minigolfHoles, minigolfOrder, minigolfObstacles)
    : [];
  const bowlingFrames = Number(s.bowlingFrames) === 5 ? 5 : 10;
  const bwCourse = m === 'bowling' ? generateBowlingCourse(bowlingFrames) : [];
  if (m === 'bowling') {
    players.forEach((pl) => {
      pl.bwFrames = createEmptyBowlingFrames(bowlingFrames);
      pl.bwStandingPins = Array(10).fill(true);
    });
  }

  const hasBoostMalus = (m === 'custom' && customRule && customRule.boostedSector) || koBoosted;
  const boostDeck = hasBoostMalus ? createBoostDeck() : null;
  const boostedSector = hasBoostMalus ? rollBoostedSector(null, boostDeck) : null;

  state.game = {
    mode: m,
    isTeamMode: isTeam,
    outMode: s.outMode === 'straight' ? 'straight' : 'double',
    legsToWin: m === 'custom' ? customRule.targetWins : (m === 'decathlon' ? decathlonRounds : (m === 'minigolf' ? minigolfHoles : (m === 'bowling' ? bowlingFrames : s.legsToWin))),
    cricketVariant: s.cricketVariant,
    horlogeBull: s.horlogeBull,
    horlogeFast: s.horlogeFast,
    customRule,
    koTurnOrder,
    koMaxHp,
    koBoostedSector: koBoosted,
    lastCombatEvent: null,
    navalPhase: m === 'naval'
      ? (players.some((pl) => pl.isBot)
        ? (players[0].isBot ? 'place-1' : 'place-0')
        : 'privacy-0')
      : null,
    navalDraft: [],
    navalEvent: null,
    decathlonPool,
    decathlonPoolTitles,
    partyCooldownSaved: false,
    decathlonChallengeId: decathlonPool[0] || null,
    lastDecathlonEvent: null,
    mgCourse,
    mgHoleIdx: 0,
    mgOrder: minigolfOrder,
    minigolfScoring,
    mgObstacles: minigolfObstacles,
    mgPot: 1,
    mgHoleResults: [],
    mgLastHoleEvent: null,
    bwCourse,
    bwFrameIdx: 0,
    bwLastEvent: null,
    bullChallenge: null,
    boostDeck,
    boostedSector,
    legNumber: 1,
    legStarterIdx: 0,
    activeIdx: 0,
    finishedOrder: [],
    statsRecorded: false,
    history: [],
    botShotCache: {},
    indivStats,
    players
  };

  state.multiplier = 1;
  syncMultUI();
  saveActiveMatch();
  if (m === 'naval') {
    showView('naval-place');
  } else {
    showView('game');
    renderGame(true);
    const gameBoard = document.getElementById('game-board');
    if (gameBoard) gameBoard.scrollTop = 0;
    const cricketScroll = document.querySelector('#cricket-board .cricket-scroll');
    if (cricketScroll) {
      cricketScroll.scrollTop = 0;
      cricketScroll.scrollLeft = 0;
    }
    scheduleBotIfNeeded();
  }
  playSound('dart');
}

export function resumeSavedGame() {
  const saved = loadActiveMatch();
  if (!saved) return false;
  state.game = saved.game;
  if (
    state.game.mode === 'decathlon'
    && Array.isArray(state.game.decathlonPoolTitles)
    && Array.isArray(state.game.decathlonPool)
    && state.game.decathlonPoolTitles.length === state.game.decathlonPool.length
  ) {
    const oldIdToNewId = new Map();
    state.game.decathlonPool = state.game.decathlonPool.map((id, i) => {
      const title = state.game.decathlonPoolTitles[i];
      const byTitle = title ? getDecathlonChallengeByTitle(title) : null;
      const newId = byTitle ? byTitle.id : id;
      oldIdToNewId.set(id, newId);
      return newId;
    });
    if (Array.isArray(state.game.history)) {
      state.game.history.forEach((snap) => {
        if (snap && snap.decathlonChallengeId && oldIdToNewId.has(snap.decathlonChallengeId)) {
          snap.decathlonChallengeId = oldIdToNewId.get(snap.decathlonChallengeId);
        }
      });
    }
    const roundIdx = Math.max(0, (state.game.legNumber || 1) - 1);
    if (state.game.decathlonPool[roundIdx]) {
      state.game.decathlonChallengeId = state.game.decathlonPool[roundIdx];
    }
  }
  syncSetupFromGame();
  state.multiplier = (saved.multiplier === 2 || saved.multiplier === 3) ? saved.multiplier : 1;
  syncMultUI();
  markBowlingEventSeen(state.game.bwLastEvent ? state.game.bwLastEvent.id : null);
  markKoEventSeen(state.game.lastCombatEvent ? state.game.lastCombatEvent.id : null);
  if (state.game.mode === 'naval' && state.game.navalPhase && state.game.navalPhase !== 'play') {
    showView('naval-place');
  } else {
    showView('game');
    renderGame(true);
    scheduleBotIfNeeded();
  }
  playSound('dart');
  return true;
}

export function undoLast() {
  const g = state.game;
  if (!g || g.statsRecorded) return;
  if (isBotTurn()) {
    showToast('Attendez la fin du tour du Bot');
    return;
  }
  if (!canUndoHuman()) {
    showToast('Rien à annuler');
    return;
  }

  clearAllGameTimers();
  let idx = g.history.length - 1;
  while (idx >= 0 && g.history[idx].players[g.history[idx].activeIdx].isBot) {
    idx--;
  }
  if (idx < 0) {
    showToast("Impossible d'annuler le tour du Bot");
    return;
  }

  const prev = g.history[idx];
  g.history = g.history.slice(0, idx);
  Object.assign(g, prev);
  if (state.game.mode === 'bowling') {
    markBowlingEventSeen(state.game.bwLastEvent ? state.game.bwLastEvent.id : null);
  } else if (state.game.mode === 'ko') {
    markKoEventSeen(state.game.lastCombatEvent ? state.game.lastCombatEvent.id : null);
  }

  state.multiplier = 1;
  syncMultUI();
  saveActiveMatch();
  playSound('undo');
  renderGame(true);
  scheduleBotIfNeeded();
}

export function rematch(strategy) {
  const g = state.game;
  if (!g) {
    startGame();
    return;
  }
  syncSetupFromGame();
  const ruleSnap = g.customRule ? { ...g.customRule } : null;
  const orig = g.players.map((p) => ({
    name: p.name,
    members: [...(p.members || [])],
    isBot: !!p.isBot,
    botDifficulty: p.botDifficulty
  }));
  let next = [...orig];
  if (strategy === 'loser' && g.lastRanking && g.lastRanking.length > 0) {
    const lastEntry = g.lastRanking[g.lastRanking.length - 1];
    const lIdx = typeof lastEntry.idx === 'number'
      ? lastEntry.idx
      : orig.findIndex((e) => e.name === lastEntry.p.name);
    if (lIdx >= 0 && lIdx < orig.length) next = [orig[lIdx], ...orig.filter((_, i) => i !== lIdx)];
  } else if (strategy === 'rotate' && orig.length > 1) {
    next = [...orig.slice(1), orig[0]];
  }
  startGame(next, ruleSnap);
}

export function editAfterMatch() {
  const g = state.game;
  if (!g) {
    showView('home');
    return;
  }
  syncSetupFromGame();
  openSetup(g.mode, true);
}

export function confirmExitGame() {
  clearAllGameTimers();
  openModal(
    'Quitter la partie ?',
    "Choisissez si vous souhaitez reprendre cette partie plus tard ou l'abandonner.",
    [
      {
        label: '⏸️ Mettre en pause (reprendre plus tard)',
        cls: 'btn-primary',
        onClick: () => {
          saveActiveMatch();
          showView('home');
          showToast('Partie mise en pause');
        }
      },
      {
        label: '🗑️ Abandonner la partie',
        cls: 'btn-danger',
        onClick: () => {
          safeRemove(KEYS.activeMatch);
          state.game = null;
          showView('home');
          showToast('Partie abandonnée');
        }
      },
      {
        label: 'Continuer à jouer',
        cls: 'btn-secondary',
        onClick: () => scheduleBotIfNeeded()
      }
    ],
    true,
    { dismissible: false }
  );
}

export function showGameRulesModal() {
  const g = state.game;
  if (!g) return;
  const html = buildModeDescription(g.mode, {
    outMode: g.outMode,
    legsToWin: g.legsToWin,
    isTeamMode: g.isTeamMode,
    cricketVariant: g.cricketVariant,
    horlogeBull: g.horlogeBull,
    horlogeFast: g.horlogeFast,
    koTurnOrder: g.koTurnOrder,
    koMaxHp: g.koMaxHp || 100,
    koBoostedSector: g.koBoostedSector,
    decathlonRounds: g.legsToWin || 6,
    minigolfHoles: g.mgCourse ? g.mgCourse.length : 9,
    minigolfOrder: 'random',
    minigolfScoring: g.minigolfScoring,
    minigolfObstacles: g.mgObstacles,
    bowlingFrames: g.bwCourse ? g.bwCourse.length : 10,
    customRule: g.customRule,
    participantCount: g.players.length
  });
  openModal('📖 Règles de la partie en cours', html, [{ label: 'Compris', cls: 'btn-primary' }], false, { dismissible: true });
}
