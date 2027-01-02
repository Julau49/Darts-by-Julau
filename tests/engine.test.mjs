import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

// Minimal in-memory localStorage mock (for stats/storage tests without browser)
const memStore = new Map();
globalThis.localStorage = {
  getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
  setItem: (k, v) => memStore.set(k, String(v)),
  removeItem: (k) => memStore.delete(k),
  clear: () => memStore.clear()
};

import {
  createBoostDeck,
  rollBoostedSector,
  getMalusNums,
  getMaxNormalDart,
  scoreWithBonusMalus,
  applyCustomDart
} from '../js/games/custom/engine.js';
import { getBeatScoreCheckout } from '../js/checkout.js';
import {
  DECATHLON_CHALLENGES,
  drawDecathlonChallengeIds,
  getDecathlonChallengeByTitle,
  loadRecentDecathlonIds,
  saveRecentDecathlonIds,
  applyDecathlonDart
} from '../js/games/decathlon.js';
import { applyKoDart, getKoCardInsight } from '../js/games/ko.js';
import { applyCricketDart } from '../js/games/cricket.js';
import { applyHorlogeDart } from '../js/games/horloge.js';
import { computeBotAction } from '../js/bot.js';
import { formatBowlingFrameCompact } from '../js/ui/bowlingBoard.js';
import {
  generateMinigolfCourse,
  applyMinigolfShot,
  finalizeMinigolfHole
} from '../js/games/minigolf.js';
import {
  generateBowlingCourse,
  createEmptyBowlingFrames,
  computeBowlingScorecard,
  isBowlingFirstBallOfRack,
  applyBowlingShot
} from '../js/games/bowling.js';
import { applyNavalDart } from '../js/games/naval.js';
import { computeTrMetrics } from '../js/training/drills.js';
import { makeEntity } from '../js/games/entities.js';
import {
  computePlayerProfile,
  recordMatchStats,
  enrichRow,
  formatRecord,
  subtractFromAggregate,
  deleteVariantAndSyncAggregate,
  deleteMinigolfKeysAndRecompute,
  confirmDeletePlayerModeStat
} from '../js/stats.js';
import {
  undoLast,
  rematch,
  resumeSavedGame,
  clearAllGameTimers
} from '../js/games/matchController.js';
import { normalizeRule } from '../js/games/custom/schema.js';
import { state } from '../js/state.js';
import { KEYS, BOARD_ORDER } from '../js/constants.js';
import {
  saveActiveMatch,
  loadActiveMatch,
  buildBackupPayload,
  validateBackupPayload,
  mergeBackupData,
  buildMatchLogEntry,
  appendMatchLog,
  loadMatchLog
} from '../js/storage.js';
import { applyX01Dart } from '../js/games/x01.js';
import { renderPlayersDb } from '../js/ui/home.js';

const noopHooks = {
  playSound: () => {},
  showToast: () => {},
  onPlayerFinishedRank: () => {},
  onFinishMatch: () => {}
};

describe('Bonus / Malus (Duel & Boxe KO)', () => {
  test('tous les secteurs 1..13 battent le 20 et sont pris en sandwich entre leurs 2 voisins', () => {
    const deck = createBoostDeck();
    const seen = new Map();
    let prev = null;
    for (let i = 0; i < 65; i++) {
      const bs = rollBoostedSector(prev, deck);
      assert.ok(bs.num >= 1 && bs.num <= 13, `Secteur bonus hors plage: ${bs.num}`);
      assert.ok(bs.num * bs.mult > 20, `Secteur ${bs.num} ×${bs.mult} ne bat pas 20`);
      const malus = getMalusNums(bs);
      const idx = BOARD_ORDER.indexOf(bs.num);
      const expectedLeft = BOARD_ORDER[(idx + 19) % 20];
      const expectedRight = BOARD_ORDER[(idx + 1) % 20];
      assert.equal(malus.length, 2, 'Doit définir exactement 2 malus');
      assert.deepEqual(malus, [expectedLeft, expectedRight], `Malus non adjacents pour ${bs.num}: ${malus}`);
      assert.equal(bs.malusNum, Math.max(expectedLeft, expectedRight), 'malusNum rétrocompatible = plus grand malus');
      seen.set(bs.num, true);
      prev = bs;
    }
    assert.equal(seen.size, 13, 'Les 13 secteurs 1..13 doivent sortir dans les tirages');
  });

  test('aucune répétition avant épuisement du sac Fisher-Yates (1..13)', () => {
    const deck = createBoostDeck();
    const first13 = [];
    let prev = null;
    for (let i = 0; i < 13; i++) {
      const bs = rollBoostedSector(prev, deck);
      first13.push(bs.num);
      assert.ok(bs.num !== (prev && prev.num), 'Pas deux fois le même bonus consécutivement');
      prev = bs;
    }
    assert.equal(new Set(first13).size, 13, 'Les 13 premiers bonus doivent être tous distincts');
    const nextBs = rollBoostedSector(prev, deck);
    assert.notEqual(nextBs.num, prev.num, 'Pas de répétition immédiate au remplissage du sac');
  });

  test('rétrocompatibilité ancien format { num: 2, mult: 4, malusNum: 17 }', () => {
    const legacy = { num: 2, mult: 4, malusNum: 17 };
    assert.deepEqual(getMalusNums(legacy), [17]);
    assert.equal(scoreWithBonusMalus(legacy, 17, 3, 'T17').pts, 0);
    assert.equal(scoreWithBonusMalus(legacy, 17, 3, 'T17').isMalus, true);
    assert.equal(scoreWithBonusMalus(legacy, 2, 1, '2').pts, 8);
    assert.equal(scoreWithBonusMalus(legacy, 2, 1, '2').isBoosted, true);
    assert.equal(getMaxNormalDart([20, 19, 18, 17]), 50); // B50 bat 16×3 = 48
  });

  test('handleActiveBullChallenge préserve isBoosted et isMalus dans roundDarts', () => {
    const game = {
      mode: 'custom',
      customRule: {
        dartsPerRound: 3,
        turnOrder: 'alternating',
        targetWins: 3,
        twoAhead: false,
        bullRuleMode: 'win',
        boostedSector: true
      },
      boostedSector: { num: 10, mult: 3, malusNum: 20, malusNums: [20, 17] },
      boostDeck: createBoostDeck(),
      bullChallenge: { pendingIdxs: [1], isOvertime: false },
      legNumber: 1,
      legStarterIdx: 0,
      activeIdx: 1,
      finishedOrder: [],
      players: [
        makeEntity('Alice', [], 0, false, null),
        makeEntity('Bob', [], 0, false, null)
      ]
    };

    // Bob tente un secteur bonus 10 (rate la bulle -> Alice gagne la manche, lastVisit conserve isBoosted)
    applyCustomDart(game, 10, 1, noopHooks);
    assert.equal(game.players[1].lastVisit.length, 1);
    assert.equal(game.players[1].lastVisit[0].isBoosted, true);
    assert.equal(game.players[1].lastVisit[0].isMalus, false);

    // Cas malus pendant un défi bulle actif (3 joueurs pour que roundDarts reste actif)
    game.boostedSector = { num: 10, mult: 3, malusNum: 20, malusNums: [20, 17] };
    game.players.push(makeEntity('Chloé', [], 0, false, null));
    game.bullChallenge = { pendingIdxs: [1, 2], isOvertime: false };
    game.activeIdx = 1;
    game.players[1].eliminatedInRound = false;
    game.players[1].roundDarts = [];
    game.players[1].roundScore = 0;
    applyCustomDart(game, 20, 1, noopHooks);
    assert.equal(game.players[1].roundDarts.length, 1);
    assert.equal(game.players[1].roundDarts[0].isMalus, true);
    assert.equal(game.players[1].roundDarts[0].isBoosted, false);
    assert.equal(game.players[1].roundDarts[0].pts, 0);
  });
});

describe('getBeatScoreCheckout', () => {
  test('besoin 19 avec Malus 19 -> ["20"]', () => {
    assert.deepEqual(getBeatScoreCheckout(19, 1, 19), ['20']);
    assert.deepEqual(getBeatScoreCheckout(19, 1, [19]), ['20']);
  });

  test('gestion de 2 malus simultanés [20, 19]', () => {
    const r1 = getBeatScoreCheckout(19, 1, [20, 19]);
    assert.ok(Array.isArray(r1) && r1.length === 1);
    assert.ok(!r1[0].includes('19') && !r1[0].includes('20'), `Ne doit pas viser 19 ni 20: ${r1}`);

    const r2 = getBeatScoreCheckout(35, 2, [20, 19]);
    assert.ok(Array.isArray(r2) && r2.length === 2);
    for (const tok of r2) {
      const m = String(tok).match(/(\d+)$/);
      const num = m ? Number(m[1]) : 0;
      assert.ok(num !== 20 && num !== 19, `Token invalide avec malus [20,19]: ${tok}`);
    }
  });
});

describe('Mode Party (decathlon)', () => {
  const byTitle = (t) => DECATHLON_CHALLENGES.find((c) => c.title === t);

  test('Grand Écart (≥ 15) rejette la Bulle immédiatement', () => {
    const ch = byTitle('Grand Écart (≥ 15)');
    assert.ok(ch);
    const ev = ch.evaluate([{ val: 25, mult: 1, pts: 25 }]);
    assert.equal(ev.valid, false);
    assert.equal(ev.bust, true);
    assert.match(ev.badgeTxt, /Bulle refusée/i);
  });

  test('Suite Croissante détecte l’impasse dès F1 = 20', () => {
    const ch = byTitle('Suite Croissante');
    assert.ok(ch);
    const ev = ch.evaluate([{ val: 20, mult: 1, pts: 20 }]);
    assert.equal(ev.valid, false);
    assert.equal(ev.bust, true);
  });

  test('Crescendo Points détecte l’impasse dès F1 = 57', () => {
    const ch = byTitle('Crescendo Points');
    assert.ok(ch);
    const ev = ch.evaluate([{ val: 19, mult: 3, pts: 57 }]);
    assert.equal(ev.valid, false);
    assert.equal(ev.bust, true);
  });
});

describe('Mini-Golf', () => {
  test('rotation de legStarterIdx entre les trous, skins/stroke et obstacles', () => {
    const course = generateMinigolfCourse(9, 'random', true);
    assert.equal(course.length, 9);
    const obsCount = course.filter((h) => h.obstacle).length;
    assert.ok(obsCount >= 0 && obsCount <= 9);

    const game = {
      mode: 'minigolf',
      mgCourse: course,
      mgHoleIdx: 0,
      mgOrder: 'random',
      minigolfScoring: 'skins',
      mgObstacles: true,
      mgPot: 1,
      mgHoleResults: [],
      mgLastHoleEvent: null,
      legNumber: 1,
      legStarterIdx: 0,
      activeIdx: 0,
      players: [
        makeEntity('Alice', [], 0, false, null),
        makeEntity('Bob', [], 0, false, null),
        makeEntity('Chloé', [], 0, false, null)
      ]
    };

    // Tous valident le trou 1 (en s'assurant que Alice gagne le skin avec Double=1, Bob=3, Chloé=3)
    game.mgCourse[0].obstacle = null;
    applyMinigolfShot(game, 'double', noopHooks); // Alice auto-valide 1 coup -> passe à Bob
    assert.equal(game.activeIdx, 1);
    applyMinigolfShot(game, 'inner', noopHooks); // Bob 3 coups
    finalizeMinigolfHole(game, noopHooks); // passe à Chloé
    assert.equal(game.activeIdx, 2);
    applyMinigolfShot(game, 'inner', noopHooks); // Chloé 3 coups
    finalizeMinigolfHole(game, noopHooks); // fin du trou 1 -> rotation starter

    assert.equal(game.mgHoleIdx, 1);
    assert.equal(game.legStarterIdx, 1, 'legStarterIdx doit passer à 1 au trou 2');
    assert.equal(game.activeIdx, 1, 'Bob commence le trou 2');
    assert.equal(game.players[0].score, 1, 'Alice gagne le skin du trou 1');

    // Trou 2 : égalité -> pot reporté à 2
    game.mgCourse[1].obstacle = null;
    applyMinigolfShot(game, 'inner', noopHooks); // Bob
    finalizeMinigolfHole(game, noopHooks);
    assert.equal(game.activeIdx, 2);
    applyMinigolfShot(game, 'inner', noopHooks); // Chloé
    finalizeMinigolfHole(game, noopHooks);
    assert.equal(game.activeIdx, 0);
    applyMinigolfShot(game, 'inner', noopHooks); // Alice
    finalizeMinigolfHole(game, noopHooks);
    assert.equal(game.mgHoleIdx, 2);
    assert.equal(game.legStarterIdx, 2, 'legStarterIdx doit passer à 2 au trou 3');
    assert.equal(game.mgPot, 2, 'Cagnotte reportée après égalité');
  });
});

describe('Bowling', () => {
  test('partie parfaite 300', () => {
    const frames = createEmptyBowlingFrames(10);
    for (let i = 0; i < 9; i++) frames[i].rolls = [10];
    frames[9].rolls = [10, 10, 10];
    const card = computeBowlingScorecard(frames, 10);
    assert.equal(card.confirmedScore, 300);
    assert.equal(card.liveScore, 300);
  });

  test('spare en 10e manche + isBowlingFirstBallOfRack', () => {
    assert.equal(isBowlingFirstBallOfRack({ rolls: [] }, 0, 10), true);
    assert.equal(isBowlingFirstBallOfRack({ rolls: [6] }, 0, 10), false);
    assert.equal(isBowlingFirstBallOfRack({ rolls: [10] }, 9, 10), true);
    assert.equal(isBowlingFirstBallOfRack({ rolls: [6, 4] }, 9, 10), true);
    assert.equal(isBowlingFirstBallOfRack({ rolls: [10, 4] }, 9, 10), false);

    const frames = createEmptyBowlingFrames(10);
    for (let i = 0; i < 9; i++) frames[i].rolls = [0, 0];
    frames[9].rolls = [6, 4, 10];
    const card = computeBowlingScorecard(frames, 10);
    assert.equal(card.confirmedScore, 20);
  });

  test('applyBowlingShot convertit neighbor en gauche ou droite', () => {
    const game = {
      mode: 'bowling',
      bwCourse: generateBowlingCourse(5),
      bwFrameIdx: 0,
      bwLastEvent: null,
      legNumber: 1,
      activeIdx: 0,
      players: [makeEntity('Solo', [], 0, false, null)]
    };
    game.players[0].bwFrames = createEmptyBowlingFrames(5);
    game.players[0].bwStandingPins = Array(10).fill(true);
    applyBowlingShot(game, 'neighbor', noopHooks);
    assert.ok(
      game.bwLastEvent.shotType === 'neighbor-left' || game.bwLastEvent.shotType === 'neighbor-right',
      `shotType inattendu: ${game.bwLastEvent.shotType}`
    );
  });
});

describe('Bataille navale', () => {
  test('tir Bulle (radar) n’incrémente pas navalShots', () => {
    const game = {
      mode: 'naval',
      navalPhase: 'play',
      navalEvent: null,
      legNumber: 1,
      legStarterIdx: 0,
      activeIdx: 0,
      finishedOrder: [],
      players: [
        makeEntity('Alice', [], 0, false, null),
        makeEntity('Bob', [], 0, false, null)
      ]
    };
    game.players[0].ships = [{ sector: 10, hp: 3, maxHp: 3, discovered: false }];
    game.players[1].ships = [{ sector: 20, hp: 3, maxHp: 3, discovered: false }];

    applyNavalDart(game, 25, 1, noopHooks); // Radar Bulle
    assert.equal(game.players[0].totalDarts, 1);
    assert.equal(game.players[0].navalShots, 0, 'Bulle ne doit pas compter dans navalShots');
    assert.equal(game.players[0].bulls, 1);

    game.activeIdx = 0;
    applyNavalDart(game, 20, 1, noopHooks); // Tir réel sur un secteur
    assert.equal(game.players[0].navalShots, 1, 'Tir hors Bulle doit incrémenter navalShots');
  });
});

describe('Entraînement Doubles (drills)', () => {
  test('avgDartsPerDouble vaut 1.0 quand chaque double est touché à la 1re flèche sur 3', () => {
    const tr = {
      drillId: 'doubles',
      darts: [
        { target: 'D20', prevDoublesStep: 0, val: 20, mult: 2, pts: 40, hit: true, close: false, x: 0, y: -166, dx: 0, dy: 0, dist: 0 },
        { target: 'D20', prevDoublesStep: 0, val: 20, mult: 1, pts: 20, hit: false, close: true, x: 0, y: -130, dx: 0, dy: 36, dist: 36 },
        { target: 'D20', prevDoublesStep: 0, val: 20, mult: 1, pts: 20, hit: false, close: true, x: 0, y: -130, dx: 0, dy: 36, dist: 36 },
        { target: 'D16', prevDoublesStep: 1, val: 16, mult: 2, pts: 32, hit: true, close: false, x: -120, y: 110, dx: 0, dy: 0, dist: 0 },
        { target: 'D16', prevDoublesStep: 1, val: 0, mult: 0, pts: 0, hit: false, close: false, x: -200, y: 150, dx: -80, dy: 40, dist: 89 },
        { target: 'D16', prevDoublesStep: 1, val: 0, mult: 0, pts: 0, hit: false, close: false, x: -200, y: 150, dx: -80, dy: 40, dist: 89 }
      ]
    };
    const m = computeTrMetrics(tr);
    assert.equal(m.validatedDoubles, 2);
    assert.equal(m.avgDartsPerDouble, '1.0');
  });
});

describe('Persistance & Stats rétrocompatibles', () => {
  test('parties solo Mini-Golf/Bowling ne génèrent pas de fausses défaites dans renderPlayersDb', () => {
    memStore.clear();
    state.playerStats = {
      Alice: {
        games: 5,
        wins: 1,
        botGames: 2,
        botWins: 1,
        byMode: {
          '301': { games: 1, wins: 1 },
          '301__straight': { games: 1, wins: 1 },
          minigolf: { games: 2, wins: 0, mgMultiGames: 0, mgMultiWins: 0 },
          bowling: { games: 2, wins: 0, bwMultiGames: 0, bwMultiWins: 0 }
        }
      }
    };
    state.savedPlayers = ['Alice'];

    const fakeList = { innerHTML: '' };
    const prevDoc = globalThis.document;
    globalThis.document = {
      getElementById: (id) => (id === 'players-db-list' ? fakeList : null)
    };
    try {
      renderPlayersDb();
    } finally {
      globalThis.document = prevDoc;
    }

    assert.match(fakeList.innerHTML, /1V • 0D/, '1 seule partie multi gagnée => 0 défaite multi');
    assert.match(fakeList.innerHTML, /4 solo/, '2 Mini-Golf solo + 2 Bowling solo => 4 solo');
    assert.match(fakeList.innerHTML, /🤖 1V • 1D/, 'Stats bot conservées');
  });

  test('recordMatchStats reste additif sur une sauvegarde existante et saveActiveMatch limite history à 10', () => {
    memStore.clear();
    state.playerStats = {
      Alice: {
        games: 1,
        wins: 1,
        darts: 30,
        points: 501,
        bestVisit: 100,
        bulls: 1,
        tons: 1,
        byMode: { '501': { games: 1, wins: 1, darts: 30, points: 501, bestVisit: 100, bulls: 1, tons: 1 } },
        botGames: 0,
        botWins: 0,
        botByMode: {}
      }
    };
    localStorage.setItem(KEYS.stats, JSON.stringify(state.playerStats));

    const game = {
      mode: 'bowling',
      isTeamMode: false,
      bwCourse: generateBowlingCourse(5),
      bwFrameIdx: 4,
      players: [makeEntity('Alice', [], 0, false, null)],
      history: Array.from({ length: 25 }, (_, i) => ({ activeIdx: 0, step: i })),
      activeIdx: 99,
      statsRecorded: false
    };
    game.players[0].rank = 1;
    game.players[0].score = 120;
    game.players[0].bwConfirmedScore = 120;
    game.players[0].bwFrames = createEmptyBowlingFrames(5);

    state.game = game;
    saveActiveMatch();
    const rawSaved = JSON.parse(localStorage.getItem(KEYS.activeMatch));
    assert.equal(rawSaved.game.history.length, 10, 'saveActiveMatch ne doit persister que les 10 derniers snaps');

    const loaded = loadActiveMatch();
    assert.ok(loaded);
    assert.equal(loaded.game.activeIdx, 0, 'loadActiveMatch doit corriger activeIdx hors bornes');

    recordMatchStats(game, [{ p: game.players[0], idx: 0 }]);
    assert.equal(state.playerStats.Alice.games, 2, 'Ancien total games préservé et incrémenté');
    assert.equal(state.playerStats.Alice.byMode['501'].games, 1, 'Anciennes stats 501 intactes');
    assert.equal(state.playerStats.Alice.byMode.bowling.bwMultiGames || 0, 0, 'Solo Bowling non compté en multi');
  });

  test('loadActiveMatch rejette une partie corrompue sans course ou sans customRule', () => {
    memStore.clear();
    localStorage.setItem(KEYS.activeMatch, JSON.stringify({
      savedAt: Date.now(),
      multiplier: 1,
      game: { mode: 'minigolf', players: [makeEntity('Alice', [], 0, false, null)], mgCourse: [] }
    }));
    assert.equal(loadActiveMatch(), null);

    localStorage.setItem(KEYS.activeMatch, JSON.stringify({
      savedAt: Date.now(),
      multiplier: 1,
      game: { mode: 'bowling', players: [makeEntity('Alice', [], 0, false, null)], bwCourse: null }
    }));
    assert.equal(loadActiveMatch(), null);

    localStorage.setItem(KEYS.activeMatch, JSON.stringify({
      savedAt: Date.now(),
      multiplier: 1,
      game: {
        mode: 'custom',
        players: [makeEntity('Alice', [], 0, false, null), makeEntity('Bob', [], 0, false, null)],
        customRule: null
      }
    }));
    assert.equal(loadActiveMatch(), null);
  });
});

describe('Sauvegarde JSON, Profil Joueur, MatchLog & engineHooks (v55)', () => {
  test('buildBackupPayload / validateBackupPayload / mergeBackupData (merge sans doublon & replace)', () => {
    const cur = {
      players: ['Alice', 'Bob'],
      stats: {
        Alice: {
          games: 2, wins: 1, botGames: 0, botWins: 0,
          byMode: { '501': { games: 2, wins: 1, darts: 60, points: 1002 } },
          botByMode: {}, botByLevel: {}
        }
      },
      matchLog: [{ id: 'm1', playedAt: 1000, mode: '501', label: '501 Simple', players: [] }]
    };

    const payload = buildBackupPayload(
      ['Alice', 'Chloé'],
      {
        Alice: {
          games: 5, wins: 4,
          byMode: {
            '501': { games: 5, wins: 4, darts: 120, points: 2500 }, // déjà présent -> ne doit PAS écraser/doubler
            bowling: { games: 1, wins: 1, bwMultiGames: 1, bwMultiWins: 1 } // absent -> doit être ajouté
          },
          botByMode: {
            '501': { games: 2, wins: 1 },
            '501__straight': { games: 2, wins: 1 } // sous-clé ignorée pour le total racine
          }
        },
        Chloé: { games: 1, wins: 1, byMode: { '301': { games: 1, wins: 1 } } }
      },
      [
        { id: 'm1', playedAt: 1000, mode: '501', label: '501 Simple', players: [] },
        { id: 'm2', playedAt: 2000, mode: 'bowling', label: 'Bowling 10M', players: [] }
      ]
    );

    assert.equal(payload.app, 'flechettes-v4');
    assert.equal(validateBackupPayload('{bad json').ok, false);
    assert.equal(validateBackupPayload({ app: 'other', players: [], stats: {} }).ok, false);

    const parsed = validateBackupPayload(JSON.stringify(payload));
    assert.equal(parsed.ok, true);
    assert.deepEqual(parsed.summary, { playersCount: 2, statsCount: 2, matchLogCount: 2 });

    const merged = mergeBackupData(cur, parsed.data, 'merge');
    assert.deepEqual(merged.players, ['Alice', 'Bob', 'Chloé']);
    assert.equal(merged.stats.Alice.byMode['501'].games, 2, 'Mode existant conservé sans doublon');
    assert.equal(merged.stats.Alice.byMode.bowling.games, 1, 'Nouveau mode ajouté');
    assert.equal(merged.stats.Alice.games, 3, 'Total racine games recalculé après fusion');
    assert.equal(merged.stats.Alice.wins, 2, 'Total racine wins recalculé après fusion');
    assert.equal(merged.stats.Alice.botGames, 2, 'Total racine botGames recalculé après fusion');
    assert.equal(merged.stats.Alice.botWins, 1, 'Total racine botWins recalculé après fusion');
    assert.equal(merged.stats.Chloé.byMode['301'].games, 1, 'Nouveau joueur ajouté');
    assert.equal(merged.matchLog.length, 2, 'matchLog fusionné par id unique');
    assert.equal(merged.matchLog[0].id, 'm2', 'ordre antéchronologique');

    const replaced = mergeBackupData(cur, parsed.data, 'replace');
    assert.deepEqual(replaced.players, ['Alice', 'Chloé']);
    assert.equal(replaced.stats.Alice.byMode['501'].games, 5, 'replace écrase bien les données');
  });

  test('computePlayerProfile calcule multi/solo/bot, meilleur mode, favori & bête noire H2H', () => {
    const statsMap = {
      Alice: {
        games: 8, wins: 4, botGames: 3, botWins: 2,
        byMode: {
          '501': { games: 3, wins: 1, darts: 90, points: 1800, bestVisit: 140, bestCheckout: 80, h2h: { Bob: { games: 2, wins: 0 }, Chloé: { games: 1, wins: 1 } } },
          minigolf: { games: 3, wins: 2, mgMultiGames: 2, mgMultiWins: 2, mgBestScore: 23, mgBestPar: 27, mgBestParDiff: -4, mgHios: 3, h2h: { Chloé: { games: 2, wins: 2 } } },
          bowling: { games: 2, wins: 1, bwMultiGames: 1, bwMultiWins: 1, bwBestScore: 175, bwStrikes: 6, h2h: { Bob: { games: 1, wins: 0 } } }
        }
      }
    };
    const prof = computePlayerProfile('Alice', statsMap);
    assert.equal(prof.multiGames, 6);
    assert.equal(prof.multiWins, 4);
    assert.equal(prof.multiLosses, 2);
    assert.equal(prof.soloGames, 2);
    assert.equal(prof.botGames, 3);
    assert.equal(prof.botWins, 2);
    assert.equal(prof.bestMode.mode, 'minigolf');
    assert.equal(prof.favoriteOpp.name, 'Chloé');
    assert.equal(prof.nemesisOpp.name, 'Bob');

    const onlyLossProf = computePlayerProfile('Alice', {
      Alice: {
        games: 3, wins: 0, botGames: 0, botWins: 0,
        byMode: {
          '501': { games: 3, wins: 0, h2h: { Bob: { games: 3, wins: 0 } } }
        }
      }
    });
    assert.equal(onlyLossProf.favoriteOpp, null);
    assert.equal(onlyLossProf.nemesisOpp.name, 'Bob');
  });

  test('appendMatchLog / buildMatchLogEntry respecte le plafond de 20 entrées et l’ordre antéchronologique', () => {
    memStore.clear();
    for (let i = 1; i <= 25; i++) {
      appendMatchLog({ id: `match-${i}`, playedAt: i * 1000, mode: '501', label: '501 Simple', players: [] });
    }
    const log = loadMatchLog();
    assert.equal(log.length, 20);
    assert.equal(log[0].id, 'match-25');
    assert.equal(log[19].id, 'match-6');

    const entry = buildMatchLogEntry(
      { mode: 'bowling', bwCourse: generateBowlingCourse(5), players: [makeEntity('Alice', [], 0, false, null)] },
      [{ p: { name: 'Alice', rank: 1, bwConfirmedScore: 112 }, rank: 1 }]
    );
    assert.equal(entry.label, 'Bowling 5M');
    assert.equal(entry.players[0].detail, '112 pts');
  });

  test('compatibilité engineHooks sans triggerHighlightFx sur un 180 en 501', () => {
    const p = makeEntity('Alice', [], 501, false, null);
    p.turnStartScore = 501;
    const game = { mode: '501', outMode: 'straight', isTeamMode: false, legsToWin: 1, legNumber: 1, legStarterIdx: 0, activeIdx: 0, finishedOrder: [], players: [p, makeEntity('Bob', [], 501, false, null)] };
    assert.doesNotThrow(() => {
      applyX01Dart(game, 20, 3, noopHooks);
      applyX01Dart(game, 20, 3, noopHooks);
      applyX01Dart(game, 20, 3, noopHooks);
    });
    assert.equal(p.score, 321);
    assert.equal(p.bestVisit, 180);
  });
});

describe('Fuzzing intégral des 200 épreuves Party (decathlon + bot)', () => {
  const mkDart = (val, mult) => ({
    val,
    mult,
    pts: val * mult,
    isBull: val === 25,
    label: val === 0 ? '0' : (val === 25 ? (mult === 2 ? '50' : '25') : `${mult === 3 ? 'T' : (mult === 2 ? 'D' : '')}${val}`)
  });

  test('200 défis uniques (IDs et titres), évaluation robuste sur matrice 1/2/3 flèches', () => {
    assert.equal(DECATHLON_CHALLENGES.length, 200);
    const ids = new Set(DECATHLON_CHALLENGES.map((c) => c.id));
    assert.equal(ids.size, 200, 'Tous les IDs doivent être uniques');
    const titles = new Set(DECATHLON_CHALLENGES.map((c) => c.title));
    assert.equal(titles.size, 200, 'Tous les titres doivent être uniques');
    assert.ok(ids.has('d1') && ids.has('d150') && ids.has('d151') && ids.has('d200'));

    const visits = [
      [mkDart(0, 1)],
      [mkDart(20, 1)],
      [mkDart(25, 2)],
      [mkDart(1, 1), mkDart(2, 1)],
      [mkDart(20, 3), mkDart(19, 2)],
      [mkDart(0, 1), mkDart(0, 1), mkDart(0, 1)],
      [mkDart(1, 1), mkDart(2, 1), mkDart(3, 1)],
      [mkDart(3, 1), mkDart(2, 1), mkDart(1, 1)],
      [mkDart(5, 1), mkDart(10, 1), mkDart(15, 1)],
      [mkDart(20, 1), mkDart(19, 1), mkDart(18, 1)],
      [mkDart(20, 3), mkDart(20, 3), mkDart(20, 3)],
      [mkDart(20, 2), mkDart(16, 2), mkDart(12, 2)],
      [mkDart(25, 1), mkDart(25, 2), mkDart(20, 3)],
      [mkDart(7, 1), mkDart(7, 2), mkDart(7, 3)],
      [mkDart(1, 1), mkDart(19, 1), mkDart(20, 1)],
      [mkDart(20, 1), mkDart(3, 1), mkDart(11, 1)]
    ];

    for (const ch of DECATHLON_CHALLENGES) {
      for (const darts of visits) {
        const ev = ch.evaluate(darts);
        assert.equal(typeof ev.valid, 'boolean', `${ch.id}: valid doit être booléen`);
        assert.equal(typeof ev.bust, 'boolean', `${ch.id}: bust doit être booléen`);
        assert.equal(typeof ev.badgeTxt, 'string', `${ch.id}: badgeTxt doit être string`);
        assert.ok(ev.badgeTxt.length > 0, `${ch.id}: badgeTxt ne doit pas être vide`);
        assert.ok(Number.isFinite(ev.rankValue), `${ch.id}: rankValue doit être fini`);
        if (darts.length === 3) {
          assert.equal(ev.valid, !ev.bust, `${ch.id}: sur 3 flèches valid === !bust`);
        }
        if (ev.valid) {
          assert.ok(ev.rankValue >= 0, `${ch.id}: rankValue valide doit être >= 0 (got ${ev.rankValue})`);
        }
      }
    }
  });

  test('computeBotAction couvre les 200 défis × 3 niveaux × dartIdx 0/1/2', () => {
    const levels = ['novice', 'intermediaire', 'expert'];
    const validVals = new Set([...Array.from({ length: 21 }, (_, i) => i), 25]);
    for (const ch of DECATHLON_CHALLENGES) {
      for (const diff of levels) {
        for (let dartIdx = 0; dartIdx < 3; dartIdx++) {
          const bot = makeEntity('Bot', [], 0, true, diff);
          bot.roundDarts = Array.from({ length: dartIdx }, () => mkDart(5, 1));
          bot.totalDarts = dartIdx;
          const game = {
            mode: 'decathlon',
            legNumber: 1,
            legsToWin: 6,
            decathlonChallengeId: ch.id,
            activeIdx: 0,
            players: [bot, makeEntity('J1', [], 0, false, null)],
            botShotCache: {}
          };
          const act = computeBotAction(game);
          assert.ok(act && act.mode === 'decathlon', `${ch.id} (${diff} d${dartIdx}): action valide`);
          assert.ok(validVals.has(act.val), `${ch.id} (${diff}): val invalide ${act.val}`);
          assert.ok([1, 2, 3].includes(act.mult), `${ch.id} (${diff}): mult invalide ${act.mult}`);
          if (act.val === 25) assert.ok(act.mult <= 2, `${ch.id}: B25 mult <= 2`);
          if (act.val === 0) assert.equal(act.mult, 1, `${ch.id}: raté mult === 1`);
        }
      }
    }
  });

  test('drawDecathlonChallengeIds(5..10) & round complet applyDecathlonDart (égalité + bust)', () => {
    const allIds = new Set(DECATHLON_CHALLENGES.map((c) => c.id));
    for (let n = 5; n <= 10; n++) {
      const drawn = drawDecathlonChallengeIds(n);
      assert.equal(drawn.length, n);
      assert.equal(new Set(drawn).size, n);
      drawn.forEach((id) => assert.ok(allIds.has(id)));
    }

    // Défi "max_score" ou premier défi simple : test avec un défi de score total classique (max-pts / somme)
    const sumCh = DECATHLON_CHALLENGES.find((c) => {
      const a = c.evaluate([mkDart(20, 1), mkDart(20, 1), mkDart(20, 1)]);
      const b = c.evaluate([mkDart(0, 1), mkDart(0, 1), mkDart(0, 1)]);
      return a.valid && a.rankValue > 0 && !b.valid;
    });
    assert.ok(sumCh, 'Défi de test trouvé');

    const p0 = makeEntity('Alice', [], 0, false, null);
    const p1 = makeEntity('Bob', [], 0, false, null);
    const p2 = makeEntity('Chloé', [], 0, false, null);
    const game = {
      mode: 'decathlon',
      legNumber: 1,
      legStarterIdx: 0,
      legsToWin: 5,
      decathlonPool: [sumCh.id, sumCh.id, sumCh.id, sumCh.id, sumCh.id],
      decathlonChallengeId: sumCh.id,
      activeIdx: 0,
      players: [p0, p1, p2]
    };
    // Alice & Bob font exactement [20, 20, 20] -> égalité 1ers (3 pts chacun)
    applyDecathlonDart(game, 20, 1, noopHooks);
    applyDecathlonDart(game, 20, 1, noopHooks);
    applyDecathlonDart(game, 20, 1, noopHooks);
    applyDecathlonDart(game, 20, 1, noopHooks);
    applyDecathlonDart(game, 20, 1, noopHooks);
    applyDecathlonDart(game, 20, 1, noopHooks);
    // Chloé fait [0, 0, 0] -> bust / 0 pt
    applyDecathlonDart(game, 0, 1, noopHooks);
    applyDecathlonDart(game, 0, 1, noopHooks);
    applyDecathlonDart(game, 0, 1, noopHooks);

    assert.equal(p0.score, 3);
    assert.equal(p1.score, 3);
    assert.equal(p2.score, 0);
    assert.equal(p0.legs, 1);
    assert.equal(p1.legs, 1);
    assert.equal(p2.legs, 0);
    assert.equal(game.legNumber, 2);
  });

  test('tests unitaires ciblés des nouveaux et anciens défis clarifiés (v67)', () => {
    const byTitle = (t) => {
      const ch = DECATHLON_CHALLENGES.find((c) => c.title === t);
      assert.ok(ch, `Défi introuvable : ${t}`);
      return ch;
    };

    // Chasse à la Bulle (B50 = 2, B25 = 1, B50 + B25 = 3)
    const bullCh = byTitle('Chasse à la Bulle');
    assert.equal(bullCh.evaluate([mkDart(25, 2), mkDart(0, 1), mkDart(0, 1)]).rankValue, 2050);
    assert.equal(bullCh.evaluate([mkDart(25, 1), mkDart(0, 1), mkDart(0, 1)]).rankValue, 1025);
    assert.equal(bullCh.evaluate([mkDart(25, 2), mkDart(25, 1), mkDart(0, 1)]).rankValue, 3075);

    // Alarme Rouge / Full Vert / 3 Couleurs Différentes
    const redCh = byTitle('Alarme Rouge');
    assert.equal(redCh.evaluate([mkDart(20, 2), mkDart(25, 2), mkDart(20, 1)]).rankValue, 90);
    const greenCh = byTitle('Full Vert');
    assert.equal(greenCh.evaluate([mkDart(19, 3), mkDart(25, 1), mkDart(19, 1)]).rankValue, 82);
    const threeCol = byTitle('3 Couleurs Différentes');
    assert.equal(threeCol.evaluate([mkDart(20, 1), mkDart(19, 1), mkDart(20, 2)]).valid, true);
    assert.equal(threeCol.evaluate([mkDart(20, 1), mkDart(18, 1), mkDart(19, 1)]).valid, false);

    // Grand & Petit (résultat négatif 1+1-60 = -58 -> rankValue 942 > -1)
    const gp = byTitle('Grand & Petit (F1+F2−F3)');
    const gpRes = gp.evaluate([mkDart(1, 1), mkDart(1, 1), mkDart(20, 3)]);
    assert.equal(gpRes.valid, true);
    assert.equal(gpRes.rankValue, 942);
    assert.equal(gpRes.badgeTxt, '-58 pts');

    // Trio de Voisins (bouclage 5, 20, 1 valide)
    const trioV = byTitle('Trio de Voisins (3 collés)');
    assert.equal(trioV.evaluate([mkDart(5, 1), mkDart(20, 1), mkDart(1, 1)]).valid, true);
    assert.equal(trioV.evaluate([mkDart(20, 1), mkDart(1, 1), mkDart(4, 1)]).valid, false);

    // 3 Numéros Consécutifs (20, 1, 2 refusé ; 12, 11, 13 valide)
    const c3 = byTitle('3 Numéros Consécutifs');
    assert.equal(c3.evaluate([mkDart(20, 1), mkDart(1, 1), mkDart(2, 1)]).valid, false);
    assert.equal(c3.evaluate([mkDart(12, 1), mkDart(11, 1), mkDart(13, 1)]).valid, true);

    // Joker des Petits (S10=20, T10=60, S11=11) & Bonus 1 à 5 (T5=60, S6=6)
    const joker = byTitle('Joker des Petits (1–10 ×2)');
    assert.equal(joker.evaluate([mkDart(10, 1), mkDart(10, 3), mkDart(11, 1)]).rankValue, 91);
    const b15 = byTitle('Bonus 1 à 5 (×4)');
    assert.equal(b15.evaluate([mkDart(5, 3), mkDart(6, 1), mkDart(0, 1)]).rankValue, 66);

    // Quitte ou Double (F3 x2)
    const qd = byTitle('Quitte ou Double (F3 ×2)');
    assert.equal(qd.evaluate([mkDart(20, 1), mkDart(20, 1), mkDart(0, 1)]).valid, false);
    assert.equal(qd.evaluate([mkDart(0, 1), mkDart(20, 1), mkDart(20, 1)]).rankValue, 60);

    // F1 d'Échauffement ([0, 20, 10] = 30, non éliminé)
    const ech = byTitle("F1 d'Échauffement (F2+F3)");
    const echRes = ech.evaluate([mkDart(0, 1), mkDart(20, 1), mkDart(10, 1)]);
    assert.equal(echRes.valid, true);
    assert.equal(echRes.rankValue, 30);

    // Flèche Fantôme et Zone Interdite ont été remplacés en v68 ; on teste La Bombe conservée
    const bombe = byTitle('La Bombe (20 Interdit)');
    assert.equal(bombe.evaluate([mkDart(20, 1), mkDart(19, 1), mkDart(18, 1)]).valid, false);

    // Finish sur la Bulle
    const finB = byTitle('Finish sur la Bulle');
    assert.equal(finB.evaluate([mkDart(20, 1), mkDart(20, 1), mkDart(25, 1)]).rankValue, 65);
    assert.equal(finB.evaluate([mkDart(20, 1), mkDart(20, 1), mkDart(20, 1)]).valid, false);

    // Paire de Points (S20 & D10 valide) & Même Anneau (3xB50/D valide)
    const pairP = byTitle('Paire de Points');
    assert.equal(pairP.evaluate([mkDart(20, 1), mkDart(10, 2), mkDart(1, 1)]).valid, true);
    const ring = byTitle('Même Anneau (3S / 3D / 3T)');
    assert.equal(ring.evaluate([mkDart(25, 2), mkDart(20, 2), mkDart(10, 2)]).valid, true);
    assert.equal(ring.evaluate([mkDart(25, 2), mkDart(20, 2), mkDart(10, 1)]).valid, false);
  });

  test('refonte v68 : families, zéro chevauchement cap/closest, 12 suppressions, cooldown & nouveaux défis', () => {
    const byId = new Map(DECATHLON_CHALLENGES.map((c) => [c.id, c]));
    const byTitle = (t) => {
      const ch = DECATHLON_CHALLENGES.find((c) => c.title === t);
      assert.ok(ch, `Défi introuvable : ${t}`);
      return ch;
    };

    // Family non vide sur les 200 défis
    DECATHLON_CHALLENGES.forEach((c) => {
      assert.ok(typeof c.family === 'string' && c.family.length > 0, `${c.id}: family manquant`);
    });

    // Zéro chevauchement cap (12) / closest (10)
    const caps = DECATHLON_CHALLENGES.filter((c) => c.category === 'cap');
    const closests = DECATHLON_CHALLENGES.filter((c) => c.category === 'closest');
    assert.equal(caps.length, 12);
    assert.equal(closests.length, 10);
    const capNums = new Set(caps.map((c) => c.botHint.target));
    closests.forEach((c) => assert.ok(!capNums.has(c.botHint.target), `Chevauchement cap/closest sur ${c.botHint.target}`));

    // Aucun des 12 anciens titres supprimés ne réapparaît
    const deleted = [
      '2 Consécutives Identiques', 'Simples Uniquement', 'Numéros 1 à 10', 'Zone 1 à 10',
      'Numéros 11 à 20', 'Zone 11 à 20', 'Decrescendo Points', 'Petits Impairs (1–11)',
      'Zone Interdite (19 & 20)', 'Axe Royal (20→Bulle→3)', 'Sprint Cricket (15–20)',
      'Chasse au Rouge (Nb)', 'Trio de Points Identiques', 'Flèche Fantôme (F2 annulée)'
    ];
    const allTitles = new Set(DECATHLON_CHALLENGES.map((c) => c.title));
    deleted.forEach((t) => assert.ok(!allTitles.has(t), `Titre supprimé encore présent : ${t}`));

    // 200 tirages de 6 et 10 manches : anti-collision family + zéro doublon d'ID
    for (let i = 0; i < 200; i++) {
      const p6 = drawDecathlonChallengeIds(6);
      assert.equal(p6.length, 6);
      assert.equal(new Set(p6).size, 6);
      const f6 = p6.map((id) => byId.get(id).family);
      assert.ok(f6.filter((f) => f === 'cap_closest').length <= 1, 'Max 1 cap_closest en 6 manches');
      assert.ok(f6.filter((f) => f === 'hunt_single').length <= 1, 'Max 1 hunt_single en 6 manches');

      const p10 = drawDecathlonChallengeIds(10);
      assert.equal(p10.length, 10);
      assert.equal(new Set(p10).size, 10);
    }

    // Cooldown recentIds (30 IDs exclus d'un tirage de 6 manches)
    const recent30 = DECATHLON_CHALLENGES.slice(0, 30).map((c) => c.id);
    const recentSet = new Set(recent30);
    const drawnAfterCooldown = drawDecathlonChallengeIds(6, recent30);
    assert.equal(drawnAfterCooldown.length, 6);
    drawnAfterCooldown.forEach((id) => assert.ok(!recentSet.has(id), `ID en cooldown tiré : ${id}`));

    // Mécaniques clés des 40 nouveaux défis
    const dblUnder50 = byTitle('Total < 50 ? Doublé !');
    assert.equal(dblUnder50.evaluate([mkDart(20, 1), mkDart(20, 1), mkDart(9, 1)]).rankValue, 98);
    assert.equal(dblUnder50.evaluate([mkDart(20, 1), mkDart(20, 1), mkDart(10, 1)]).rankValue, 50);

    const inv = byTitle('Cible Inversée (1=20…20=1)');
    assert.equal(inv.evaluate([mkDart(1, 3), mkDart(0, 1), mkDart(0, 1)]).rankValue, 60);
    assert.equal(inv.evaluate([mkDart(20, 1), mkDart(0, 1), mkDart(0, 1)]).rankValue, 1);

    const nerfs = byTitle('Crise de Nerfs (Pas de doublon)');
    assert.equal(nerfs.evaluate([mkDart(20, 1), mkDart(19, 1), mkDart(20, 1)]).valid, false);
    assert.equal(nerfs.evaluate([mkDart(0, 1), mkDart(20, 1), mkDart(19, 1)]).valid, true);

    const ecart = byTitle('Écart Gagnant (Max − Min)');
    assert.equal(ecart.evaluate([mkDart(20, 3), mkDart(1, 1), mkDart(10, 1)]).rankValue, 59);

    const mtn = byTitle('Montagne Russe (F1<F2>F3)');
    assert.equal(mtn.evaluate([mkDart(5, 1), mkDart(18, 1), mkDart(3, 1)]).valid, true);
    assert.equal(mtn.evaluate([mkDart(20, 1), mkDart(10, 1), mkDart(5, 1)]).valid, false);

    const val = byTitle('La Vallée (F1>F2<F3)');
    assert.equal(val.evaluate([mkDart(20, 1), mkDart(3, 1), mkDart(15, 1)]).valid, true);

    const pile = byTitle('Score Pile (25, 50 ou 75)');
    assert.equal(pile.evaluate([mkDart(20, 1), mkDart(20, 1), mkDart(10, 1)]).valid, true);
    assert.equal(pile.evaluate([mkDart(20, 3), mkDart(20, 1), mkDart(1, 1)]).valid, false);

    const qOpp = byTitle('Quarts Opposés');
    assert.equal(qOpp.evaluate([mkDart(1, 1), mkDart(19, 1), mkDart(5, 1)]).valid, true);
    assert.equal(qOpp.evaluate([mkDart(20, 1), mkDart(3, 1), mkDart(6, 1)]).valid, false);

    const q3 = byTitle('Visite des 3 Quarts');
    assert.equal(q3.evaluate([mkDart(1, 1), mkDart(10, 1), mkDart(19, 1)]).valid, true);
    assert.equal(q3.evaluate([mkDart(20, 1), mkDart(1, 1), mkDart(10, 1)]).valid, false);

    const noMult = byTitle('Somme des Numéros (S/D/T=×1)');
    assert.equal(noMult.evaluate([mkDart(20, 3), mkDart(0, 1), mkDart(0, 1)]).rankValue, 20);

    const sumXMult = byTitle('Somme × Multiplicateurs');
    assert.equal(sumXMult.evaluate([mkDart(20, 3), mkDart(1, 1), mkDart(1, 1)]).rankValue, 124);

    const jp10 = byTitle('Jackpot du 10 Pile');
    assert.equal(jp10.evaluate([mkDart(10, 1), mkDart(0, 1), mkDart(0, 1)]).rankValue, 110);
    assert.equal(jp10.evaluate([mkDart(5, 2), mkDart(0, 1), mkDart(0, 1)]).rankValue, 110);

    const v20 = byTitle('Voisins du 20 (5 & 1 = ×3)');
    assert.equal(v20.evaluate([mkDart(20, 1), mkDart(5, 1), mkDart(1, 1)]).valid, false);
    assert.equal(v20.evaluate([mkDart(5, 3), mkDart(0, 1), mkDart(0, 1)]).rankValue, 45);
  });
});

describe('Moteur Boxe (ko.js)', () => {
  test('double K.O. simultané à 3 joueurs classe selon rawAfter et finit sur ko', () => {
    let finishSound = null;
    const hooks = { ...noopHooks, onFinishMatch: (s) => { finishSound = s; } };
    const p0 = makeEntity('Alice', [], 0, false, null);
    const p1 = makeEntity('Bob', [], 0, false, null);
    const p2 = makeEntity('Chloé', [], 0, false, null);
    p0.hp = p0.maxHp = 100;
    p1.hp = p1.maxHp = 20;
    p2.hp = p2.maxHp = 35;

    const game = {
      mode: 'ko', koMaxHp: 100, koTurnOrder: 'burst', koBoostedSector: false,
      legNumber: 1, legStarterIdx: 0, activeIdx: 0, finishedOrder: [],
      players: [p0, p1, p2]
    };

    // Alice: 60 pts, Bob: 10 pts (dmg 50 -> rawAfter -30), Chloé: 0 pt (dmg 60 -> rawAfter -25)
    applyKoDart(game, 20, 1, hooks);
    applyKoDart(game, 20, 1, hooks);
    applyKoDart(game, 20, 1, hooks);
    applyKoDart(game, 10, 1, hooks);
    applyKoDart(game, 0, 1, hooks);
    applyKoDart(game, 0, 1, hooks);
    applyKoDart(game, 0, 1, hooks);
    applyKoDart(game, 0, 1, hooks);
    applyKoDart(game, 0, 1, hooks);

    assert.equal(p0.rank, 1);
    assert.equal(p1.rank, 3, 'rawAfter -30 classé dernier');
    assert.equal(p2.rank, 2, 'rawAfter -25 classé 2e');
    assert.equal(finishSound, 'ko');
    assert.deepEqual(game.finishedOrder, [0, 2, 1]);
  });

  test('égalité de round (tie), coup critique (>30) et rotation koBoostedSector', () => {
    const p0 = makeEntity('Alice', [], 0, false, null);
    const p1 = makeEntity('Bob', [], 0, false, null);
    p0.hp = p0.maxHp = 100;
    p1.hp = p1.maxHp = 100;
    const deck = createBoostDeck();
    const startBoost = rollBoostedSector(null, deck);
    const game = {
      mode: 'ko', koMaxHp: 100, koTurnOrder: 'burst', koBoostedSector: true,
      boostDeck: deck, boostedSector: startBoost,
      legNumber: 1, legStarterIdx: 0, activeIdx: 0, finishedOrder: [],
      players: [p0, p1]
    };

    // Tie: 20 vs 20
    applyKoDart(game, 20, 1, noopHooks); applyKoDart(game, 0, 1, noopHooks); applyKoDart(game, 0, 1, noopHooks);
    applyKoDart(game, 20, 1, noopHooks); applyKoDart(game, 0, 1, noopHooks); applyKoDart(game, 0, 1, noopHooks);
    assert.equal(game.lastCombatEvent.type, 'tie');
    assert.equal(game.lastCombatEvent.dmg, 0);
    assert.equal(p0.hp, 100);
    assert.equal(p1.hp, 100);
    assert.notDeepEqual(game.boostedSector, startBoost, 'boostedSector doit tourner au round suivant');

    // Critique: sans boost pour maîtriser les scores exactement
    game.koBoostedSector = false;
    game.boostedSector = null;
    applyKoDart(game, 20, 3, noopHooks); applyKoDart(game, 0, 1, noopHooks); applyKoDart(game, 0, 1, noopHooks);
    applyKoDart(game, 10, 1, noopHooks); applyKoDart(game, 0, 1, noopHooks); applyKoDart(game, 0, 1, noopHooks);
    assert.equal(game.lastCombatEvent.type, 'crit');
    assert.equal(game.lastCombatEvent.dmg, 50);
    assert.equal(p1.crits, 1);
    assert.equal(p1.bestHit, 50);
  });

  test('getKoCardInsight couvre ko-ahead, ko-tie, ko-block et ko-danger', () => {
    const p0 = makeEntity('Alice', [], 0, false, null);
    const p1 = makeEntity('Bob', [], 0, false, null);
    p0.roundDarts = [{ pts: 60 }, { pts: 0 }, { pts: 0 }];
    p0.roundScore = 60;
    const g = { mode: 'ko', koBoostedSector: false, boostedSector: null, players: [p0, p1] };

    p1.roundDarts = [{ pts: 60 }, { pts: 20 }]; p1.roundScore = 80;
    assert.equal(getKoCardInsight(g, p1, 1, true).kind, 'ko-ahead');

    p1.roundDarts = [{ pts: 60 }]; p1.roundScore = 60;
    assert.equal(getKoCardInsight(g, p1, 1, true).kind, 'ko-tie');

    p1.roundDarts = [{ pts: 20 }]; p1.roundScore = 20;
    assert.equal(getKoCardInsight(g, p1, 1, true).kind, 'ko-block');

    p0.roundScore = 150;
    p1.roundDarts = [{ pts: 10 }, { pts: 10 }]; p1.roundScore = 20;
    const danger = getKoCardInsight(g, p1, 1, true);
    assert.equal(danger.kind, 'ko-danger');
    assert.equal(danger.minLoss, 70);
  });
});

describe('Moteur Cricket (cricket.js)', () => {
  test('mode classic : fermeture, points sur excédent puis 0 une fois tous fermés et victoire', () => {
    let finished = false;
    const hooks = { ...noopHooks, onFinishMatch: () => { finished = true; } };
    const p0 = makeEntity('Alice', [], 0, false, null);
    const p1 = makeEntity('Bob', [], 0, false, null);
    const game = { mode: 'cricket', cricketVariant: 'classic', activeIdx: 0, finishedOrder: [], players: [p0, p1] };

    applyCricketDart(game, 20, 3, hooks); // ferme 20
    assert.equal(p0.marks[20], 3);
    assert.equal(p0.score, 0);
    applyCricketDart(game, 20, 2, hooks); // 40 pts sur excédent (Bob ouvert)
    assert.equal(p0.score, 40);
    applyCricketDart(game, 19, 3, hooks); // ferme 19 -> fin tour Alice

    applyCricketDart(game, 20, 3, hooks); // Bob ferme 20
    applyCricketDart(game, 20, 3, hooks); // 0 pt car Alice a fermé 20
    assert.equal(p1.score, 0);
    applyCricketDart(game, 0, 1, hooks);

    // Alice ferme tout le reste (18, 17, 16 puis Bob rate 3x puis 15, 25) -> gagne avec 40 >= 0
    [18, 17, 16].forEach((t) => applyCricketDart(game, t, 3, hooks));
    [0, 0, 0].forEach((t) => applyCricketDart(game, t, 1, hooks));
    [15, 25].forEach((t) => applyCricketDart(game, t, 3, hooks));
    assert.equal(finished, true);
    assert.equal(p0.rank, 1);
  });

  test('mode cutthroat : pénalité aux seuls adversaires ouverts et victoire passive', () => {
    let finished = false;
    const hooks = { ...noopHooks, onFinishMatch: () => { finished = true; } };
    const p0 = makeEntity('Alice', [], 0, false, null);
    const p1 = makeEntity('Bob', [], 0, false, null);
    const p2 = makeEntity('Chloé', [], 0, false, null);
    [20, 19, 18, 17, 16, 15, 25].forEach((t) => { p0.marks[t] = 3; });
    p0.score = 20;
    p1.marks[20] = 3;
    p1.score = 0;
    p2.marks[20] = 0;
    p2.score = 100;

    const game = { mode: 'cricket', cricketVariant: 'cutthroat', activeIdx: 1, finishedOrder: [], players: [p0, p1, p2] };
    // Bob marque un excédent sur 20 : Alice a fermé 20 (pas de pénalité), Chloé est ouverte (+20 pts)
    applyCricketDart(game, 20, 1, hooks);
    assert.equal(p0.score, 20);
    assert.equal(p2.score, 120);

    // Maintenant Bob dépasse le score d'Alice via pénalité (scénario victoire passive)
    p1.score = 20;
    p0.score = 0;
    p2.score = 50;
    [19, 18, 17, 16, 15, 25].forEach((t) => { p1.marks[t] = 3; });
    game.activeIdx = 2;
    p2.marks[20] = 3;
    applyCricketDart(game, 20, 1, hooks); // n'inflige rien car tous fermés -> Alice et Bob ne bougent pas
    assert.equal(finished, true);
    assert.equal(p0.rank, 1, 'Alice gagne passivement avec le plus petit score');
  });
});

describe('Moteur Tour de l’Horloge (horloge.js)', () => {
  test('classique (+1 sur D/T), rapide (plafond Bulle 21) et fin avec/sans Bulle', () => {
    let rankedIdx = -1;
    const hooks = { ...noopHooks, onPlayerFinishedRank: (i) => { rankedIdx = i; } };

    // Classique + Bulle
    const p0 = makeEntity('Alice', [], 0, false, null);
    const g1 = { mode: 'horloge', horlogeFast: false, horlogeBull: true, activeIdx: 0, players: [p0, makeEntity('Bob', [], 0, false, null)] };
    applyHorlogeDart(g1, 3, hooks); // Triple sur 1 -> avance seulement à 2
    assert.equal(p0.clockTarget, 2);

    // Rapide + Bulle : Triple sur 19 plafonne à 21 (Bulle), sans sauter la Bulle
    p0.clockTarget = 19;
    g1.horlogeFast = true;
    applyHorlogeDart(g1, 3, hooks);
    assert.equal(p0.clockTarget, 21);
    assert.equal(rankedIdx, -1);
    applyHorlogeDart(g1, 1, hooks); // Bulle 25 termine
    assert.equal(rankedIdx, 0);

    // Sans Bulle : toucher 20 termine immédiatement
    rankedIdx = -1;
    const p2 = makeEntity('Chloé', [], 0, false, null);
    p2.clockTarget = 20;
    const g2 = { mode: 'horloge', horlogeFast: false, horlogeBull: false, activeIdx: 0, players: [p2, makeEntity('Dave', [], 0, false, null)] };
    applyHorlogeDart(g2, 1, hooks);
    assert.equal(rankedIdx, 0);
  });
});

describe('Régressions ciblées v66 (Mini-Golf Bot & Bowling compact)', () => {
  test('Mini-Golf Bot Stop ou Encore tient compte de waterPen', () => {
    const hole = { index: 0, holeNumber: 1, targetNum: 20, obstacle: { type: 'water', waterSectors: [5, 1] } };
    const mkGame = (waterPen) => {
      const bot = makeEntity('Bot', [], 0, true, 'intermediaire');
      bot.totalDarts = 1;
      bot.mgCurrentDarts = [{ baseScore: 2, label: 'T20', isWater: false }];
      bot.mgWaterPenalties = waterPen;
      return {
        mode: 'minigolf',
        minigolfScoring: 'stroke',
        legNumber: 1,
        mgHoleIdx: 0,
        activeIdx: 0,
        mgCourse: [hole],
        players: [bot],
        botShotCache: {
          '1_0_1': [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.99]
        }
      };
    };

    const actNoWater = computeBotAction(mkGame(0));
    assert.equal(actNoWater.validate, true, 'lastBase=2, waterPen=0 -> valide immédiatement');

    const actWithWater = computeBotAction(mkGame(1));
    assert.ok(!actWithWater.validate, 'lastBase=2, waterPen=1 (curTotal=3) + rolls[6]=0.99 -> ne valide pas aveuglément');
  });

  test('formatBowlingFrameCompact formate correctement manches normales et 10e manche', () => {
    assert.equal(formatBowlingFrameCompact({ rolls: [10] }, false), 'X');
    assert.equal(formatBowlingFrameCompact({ rolls: [10, 6, 4] }, true), 'X 6 /');
    assert.equal(formatBowlingFrameCompact({ rolls: [10, 10, 10] }, true), 'X X X');
    assert.equal(formatBowlingFrameCompact({ rolls: [6, 4, 10] }, true), '6 / X');
    assert.equal(formatBowlingFrameCompact({ rolls: [6, 3] }, false), '6+3');
    assert.equal(formatBowlingFrameCompact({ rolls: [] }, false), '·');
  });
});

describe('Micro-correctifs delta v69 (Bot Party, mergeBackupData botByLevel, cooldown & libellé)', () => {
  const mkDart = (val, mult) => ({
    val, mult, pts: val * mult, isBull: val === 25,
    label: val === 0 ? '0' : (val === 25 ? (mult === 2 ? '50' : '25') : `${mult === 3 ? 'T' : (mult === 2 ? 'D' : '')}${val}`)
  });

  const makePerfectRolls = () => ({ '1_0_2': [0.999999, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], '1_0_0': [0.999999, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], '1_0_1': [0.999999, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5] });

  test('Bot exactSet vise 15 pour curSum=60 et T7 pour curSum=4 (sur dartIdx=2)', () => {
    const ch = getDecathlonChallengeByTitle('Score Pile (25, 50 ou 75)');
    assert.ok(ch);

    const bot1 = makeEntity('Bot', [], 0, true, 'expert');
    bot1.roundDarts = [mkDart(20, 2), mkDart(20, 1)]; // curSum = 60
    bot1.totalDarts = 2;
    const g1 = {
      mode: 'decathlon', legNumber: 1, legsToWin: 6, decathlonChallengeId: ch.id, activeIdx: 0,
      players: [bot1], botShotCache: makePerfectRolls()
    };
    assert.deepEqual(computeBotAction(g1), { mode: 'decathlon', val: 15, mult: 1 });

    const bot2 = makeEntity('Bot', [], 0, true, 'expert');
    bot2.roundDarts = [mkDart(2, 1), mkDart(2, 1)]; // curSum = 4 -> rem 21 = T7
    bot2.totalDarts = 2;
    const g2 = {
      mode: 'decathlon', legNumber: 1, legsToWin: 6, decathlonChallengeId: ch.id, activeIdx: 0,
      players: [bot2], botShotCache: makePerfectRolls()
    };
    assert.deepEqual(computeBotAction(g2), { mode: 'decathlon', val: 7, mult: 3 });
  });

  test('Bot endsWith5 & endsWith1 symétriques en Expert', () => {
    const ch5 = getDecathlonChallengeByTitle('Fin en 5 (Score %10 = 5)');
    const ch1 = getDecathlonChallengeByTitle('Fin en 1 (Score %10 = 1)');
    assert.ok(ch5 && ch1);

    // curSum = 125, rem = 0 -> T20
    const b1 = makeEntity('Bot', [], 0, true, 'expert');
    b1.roundDarts = [mkDart(20, 3), { val: 20, mult: 3, pts: 65, isBull: false, label: '65' }];
    b1.totalDarts = 2;
    assert.deepEqual(computeBotAction({ mode: 'decathlon', legNumber: 1, decathlonChallengeId: ch5.id, activeIdx: 0, players: [b1], botShotCache: makePerfectRolls() }), { mode: 'decathlon', val: 20, mult: 3 });

    // curSum = 117, endsWith5 rem = 8 -> S18
    const b2 = makeEntity('Bot', [], 0, true, 'expert');
    b2.roundDarts = [mkDart(20, 3), mkDart(19, 3)]; // 60 + 57 = 117
    b2.totalDarts = 2;
    assert.deepEqual(computeBotAction({ mode: 'decathlon', legNumber: 1, decathlonChallengeId: ch5.id, activeIdx: 0, players: [b2], botShotCache: makePerfectRolls() }), { mode: 'decathlon', val: 18, mult: 1 });

    // curSum = 121, endsWith1 rem = 0 -> T20
    const b3 = makeEntity('Bot', [], 0, true, 'expert');
    b3.roundDarts = [mkDart(20, 3), { val: 20, mult: 3, pts: 61, isBull: false, label: '61' }];
    b3.totalDarts = 2;
    assert.deepEqual(computeBotAction({ mode: 'decathlon', legNumber: 1, decathlonChallengeId: ch1.id, activeIdx: 0, players: [b3], botShotCache: makePerfectRolls() }), { mode: 'decathlon', val: 20, mult: 3 });
  });

  test('Bot threeColors réagit dynamiquement aux couleurs déjà touchées', () => {
    const ch = getDecathlonChallengeByTitle('3 Couleurs Différentes');
    assert.ok(ch);

    // Après F1 = D20 (red) -> vise black (S20)
    const b1 = makeEntity('Bot', [], 0, true, 'expert');
    b1.roundDarts = [mkDart(20, 2)];
    b1.totalDarts = 1;
    assert.deepEqual(computeBotAction({ mode: 'decathlon', legNumber: 1, decathlonChallengeId: ch.id, activeIdx: 0, players: [b1], botShotCache: makePerfectRolls() }), { mode: 'decathlon', val: 20, mult: 1 });

    // Après F1 = D20 (red), F2 = S20 (black) -> vise white (S19)
    const b2 = makeEntity('Bot', [], 0, true, 'expert');
    b2.roundDarts = [mkDart(20, 2), mkDart(20, 1)];
    b2.totalDarts = 2;
    assert.deepEqual(computeBotAction({ mode: 'decathlon', legNumber: 1, decathlonChallengeId: ch.id, activeIdx: 0, players: [b2], botShotCache: makePerfectRolls() }), { mode: 'decathlon', val: 19, mult: 1 });

    // Après F1 = S20 (black), F2 = S19 (white) -> vise la Bulle (B25 vert ou B50 rouge valident la 3e couleur)
    const b3 = makeEntity('Bot', [], 0, true, 'expert');
    b3.roundDarts = [mkDart(20, 1), mkDart(19, 1)];
    b3.totalDarts = 2;
    const b3Shot = computeBotAction({ mode: 'decathlon', legNumber: 1, decathlonChallengeId: ch.id, activeIdx: 0, players: [b3], botShotCache: { '1_0_2': [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5] } });
    assert.deepEqual(b3Shot, { mode: 'decathlon', val: 25, mult: 1 });
  });

  test('mergeBackupData réagrège botByMode depuis botByLevel si cohérent et préserve une vieille sauvegarde incohérente', () => {
    const curConsistent = {
      players: ['Alice'],
      stats: {
        Alice: {
          games: 0, wins: 0, botGames: 2, botWins: 1,
          byMode: {},
          botByMode: { '501': { games: 2, wins: 1, darts: 60, points: 1000, bestVisit: 100 } },
          botByLevel: {
            novice: { '501': { games: 2, wins: 1, darts: 60, points: 1000, bestVisit: 100 } }
          }
        }
      },
      matchLog: []
    };
    const incConsistent = {
      players: ['Alice'],
      stats: {
        Alice: {
          games: 0, wins: 0, botGames: 3, botWins: 2,
          byMode: {},
          botByMode: { '501': { games: 3, wins: 2, darts: 90, points: 1800, bestVisit: 140 } },
          botByLevel: {
            expert: { '501': { games: 3, wins: 2, darts: 90, points: 1800, bestVisit: 140 } }
          }
        }
      },
      matchLog: []
    };
    const merged = mergeBackupData(curConsistent, incConsistent, 'merge');
    assert.equal(merged.stats.Alice.botByMode['501'].games, 5);
    assert.equal(merged.stats.Alice.botByMode['501'].wins, 3);
    assert.equal(merged.stats.Alice.botByMode['501'].bestVisit, 140);
    assert.equal(merged.stats.Alice.botGames, 5);
    assert.equal(merged.stats.Alice.botWins, 3);

    // Vieille sauvegarde pré-botByLevel (botByMode=4, botByLevel={}) -> ne doit PAS être écrasée
    const curLegacy = {
      players: ['Alice'],
      stats: {
        Alice: {
          games: 0, wins: 0, botGames: 4, botWins: 2,
          byMode: {},
          botByMode: { '501': { games: 4, wins: 2 } },
          botByLevel: {}
        }
      },
      matchLog: []
    };
    const mergedLegacy = mergeBackupData(curLegacy, incConsistent, 'merge');
    assert.equal(mergedLegacy.stats.Alice.botByMode['501'].games, 4);
    assert.equal(mergedLegacy.stats.Alice.botGames, 4);
  });

  test('cooldown save/load & texte Multiples de 5 nettoyé', () => {
    memStore.clear();
    const m5 = getDecathlonChallengeByTitle('Multiples de 5');
    assert.ok(m5);
    assert.ok(m5.ruleShort.includes('Bulle 25 = 0 pt'));
    assert.ok(!m5.ruleShort.includes('hors Bulle'));

    saveRecentDecathlonIds(['d1', 'd2', 'd3']);
    saveRecentDecathlonIds(['d3', 'd4']);
    assert.deepEqual(loadRecentDecathlonIds(), ['d3', 'd4', 'd1', 'd2']);
  });
});

describe('Suite v70 — Fiabilité, Stats, Backup, X01, Duel, MatchController & Bot', () => {
  const mkDart = (val, mult) => ({
    val, mult, pts: val * mult, isBull: val === 25,
    label: val === 0 ? '0' : (val === 25 ? (mult === 2 ? '50' : '25') : `${mult === 3 ? 'T' : (mult === 2 ? 'D' : '')}${val}`)
  });

  function installMinimalDom() {
    const prevDoc = globalThis.document;
    const prevWin = globalThis.window;
    const prevRaf = globalThis.requestAnimationFrame;
    const elements = new Map();
    const makeEl = (id) => {
      const classes = new Set();
      return {
        id,
        textContent: '',
        innerHTML: '',
        className: '',
        scrollTop: 0,
        scrollLeft: 0,
        style: {},
        children: [],
        dataset: {},
        classList: {
          add: (...cs) => cs.forEach((c) => classes.add(c)),
          remove: (...cs) => cs.forEach((c) => classes.delete(c)),
          toggle: (c, force) => {
            if (force === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); }
            else if (force) classes.add(c);
            else classes.delete(c);
          },
          contains: (c) => classes.has(c)
        },
        appendChild(ch) { this.children.push(ch); return ch; },
        querySelector: () => null,
        querySelectorAll: () => [],
        getBoundingClientRect: () => ({ height: 0, bottom: 0 }),
        onclick: null
      };
    };
    globalThis.document = {
      getElementById: (id) => {
        if (!elements.has(id)) elements.set(id, makeEl(id));
        return elements.get(id);
      },
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: (tag) => makeEl(tag),
      body: makeEl('body')
    };
    globalThis.window = { matchMedia: () => ({ matches: false }), location: { reload: () => {} } };
    globalThis.requestAnimationFrame = () => 0;
    return {
      elements,
      restore() {
        globalThis.document = prevDoc;
        globalThis.window = prevWin;
        globalThis.requestAnimationFrame = prevRaf;
      }
    };
  }

  test('1. Stats : suppression, réagrégation et navalAcc avec navalShots / fallback', () => {
    memStore.clear();
    state.playerStats = {};
    const p0 = makeEntity('Alice', [], 0, false, null);
    const p1 = makeEntity('Bob', [], 0, false, null);
    p0.totalDarts = 10; p0.navalShots = 6; p0.navalHits = 3; p0.ships = [{ sector: 20, hp: 3 }, { sector: 19, hp: 3 }, { sector: 18, hp: 3 }];
    p1.totalDarts = 10; p1.navalShots = 10; p1.navalHits = 1; p1.ships = [{ sector: 1, hp: 0 }, { sector: 2, hp: 0 }, { sector: 3, hp: 0 }];
    recordMatchStats({ mode: 'naval', players: [p0, p1] }, [{ p: p0, idx: 0, rank: 1 }, { p: p1, idx: 1, rank: 2 }]);
    assert.equal(state.playerStats.Alice.byMode.naval.navalShots, 6);
    assert.equal(enrichRow('Alice', state.playerStats.Alice.byMode.naval, 'naval').navalAcc, 50, '3/6 = 50% hors Bulles radar');
    // Fallback rétrocompatible v69 quand navalShots === 0
    assert.equal(enrichRow('Legacy', { games: 1, wins: 1, darts: 10, navalHits: 3, navalShots: 0 }, 'naval').navalAcc, 30);

    // subtractFromAggregate / deleteVariantAndSyncAggregate / deleteMinigolfKeysAndRecompute
    const container = {
      '501': { games: 3, wins: 2, darts: 90, points: 1800, bestVisit: 140, h2h: { Bob: { games: 3, wins: 2 } } },
      '501__straight': { games: 1, wins: 1, darts: 30, points: 600, bestVisit: 100, h2h: { Bob: { games: 1, wins: 1 } } },
      '501__double': { games: 2, wins: 1, darts: 60, points: 1200, bestVisit: 140, h2h: { Bob: { games: 2, wins: 1 } } }
    };
    const deleted = deleteVariantAndSyncAggregate(container, '501', 'double');
    assert.equal(deleted.games, 2);
    assert.equal(container['501'].games, 1);
    assert.equal(container['501'].bestVisit, 100);
    subtractFromAggregate(container, '501', { games: 1, wins: 1, darts: 30, points: 600 }, []);
    assert.equal(container['501'], undefined, 'Agrégat supprimé quand games atteint 0');

    const mgCont = {
      minigolf: { games: 2, wins: 1, mgTotalStrokes: 58, mgTotalPar: 54, mgBestScore: 27, mgBestPar: 27, mgBestParDiff: 0 },
      'minigolf__9_stroke_obs': { games: 1, wins: 1, mgTotalStrokes: 27, mgTotalPar: 27, mgBestScore: 27, mgBestPar: 27, mgBestParDiff: 0 },
      'minigolf__9_skins_noobs': { games: 1, wins: 0, mgTotalStrokes: 31, mgTotalPar: 27, mgBestScore: 31, mgBestPar: 27, mgBestParDiff: 4 }
    };
    deleteMinigolfKeysAndRecompute(mgCont, ['minigolf__9_stroke_obs']);
    assert.equal(mgCont.minigolf.games, 1);
    assert.equal(mgCont.minigolf.mgBestScore, 31);

    // confirmDeletePlayerModeStat (via mock DOM minimal)
    const dom = installMinimalDom();
    try {
      state.playerStats = {
        Alice: {
          games: 2, wins: 1, botGames: 0, botWins: 0,
          byMode: {
            '501': { games: 2, wins: 1 },
            '501__straight': { games: 1, wins: 1 },
            '501__double': { games: 1, wins: 0 }
          },
          botByMode: {}, botByLevel: {}
        }
      };
      confirmDeletePlayerModeStat('Alice', '501', 'human', 'all', 'double');
      const actions = dom.elements.get('modal-actions');
      const confirmBtn = actions.children.find((b) => b.className === 'btn-danger');
      assert.ok(confirmBtn, 'Bouton de confirmation trouvé');
      confirmBtn.onclick();
      assert.equal(state.playerStats.Alice.byMode['501__double'], undefined);
      assert.equal(state.playerStats.Alice.byMode['501'].games, 1);
      assert.equal(state.playerStats.Alice.games, 1);
    } finally {
      dom.restore();
    }
  });

  test('2. Fusion de backup inter-variantes (501 & minigolf) & sécurité validateBackupPayload', () => {
    const cur = {
      players: ['Alice'],
      stats: {
        Alice: {
          games: 3, wins: 2, botGames: 0, botWins: 0,
          byMode: {
            '501': { games: 2, wins: 1, darts: 60, points: 1000 },
            '501__straight': { games: 2, wins: 1, darts: 60, points: 1000 },
            minigolf: { games: 1, wins: 1, mgTotalStrokes: 26, mgTotalPar: 27, mgBestScore: 26, mgBestPar: 27, mgBestParDiff: -1 },
            'minigolf__9_stroke_obs': { games: 1, wins: 1, mgTotalStrokes: 26, mgTotalPar: 27, mgBestScore: 26, mgBestPar: 27, mgBestParDiff: -1 }
          },
          botByMode: {}, botByLevel: {}
        }
      },
      matchLog: []
    };
    const inc = {
      app: 'flechettes-v4', version: 1, players: ['Alice'], matchLog: [],
      stats: {
        Alice: {
          games: 2, wins: 1, botGames: 0, botWins: 0,
          byMode: {
            '501': { games: 1, wins: 1, darts: 30, points: 700 },
            '501__double': { games: 1, wins: 1, darts: 30, points: 700 },
            minigolf: { games: 1, wins: 0, mgTotalStrokes: 30, mgTotalPar: 27, mgBestScore: 30, mgBestPar: 27, mgBestParDiff: 3 },
            'minigolf__18_skins_noobs': { games: 1, wins: 0, mgTotalStrokes: 30, mgTotalPar: 27, mgBestScore: 30, mgBestPar: 27, mgBestParDiff: 3 }
          },
          botByMode: {}, botByLevel: {}
        }
      }
    };
    const valid = validateBackupPayload(JSON.stringify(inc));
    assert.equal(valid.ok, true);
    const merged = mergeBackupData(cur, valid.data, 'merge');
    assert.equal(merged.stats.Alice.byMode['501'].games, 3, 'Parent 501 réagrégé (2+1)');
    assert.equal(merged.stats.Alice.byMode.minigolf.games, 2, 'Parent minigolf réagrégé (1+1)');
    assert.equal(merged.stats.Alice.games, 5);
    deleteVariantAndSyncAggregate(merged.stats.Alice.byMode, '501', 'double');
    assert.equal(merged.stats.Alice.byMode['501'].games, 2, 'Suppression 501__double préserve 501__straight');

    // Sécurité validateBackupPayload
    assert.equal(validateBackupPayload('{"app":"flechettes-v4","players":["A"],"stats":{"__proto__":{"polluted":1}}}').ok, false);
    assert.equal(validateBackupPayload('{"app":"flechettes-v4","players":["A"],"stats":{"A":{"constructor":{}}}}').ok, false);
    assert.equal(validateBackupPayload('{"app":"flechettes-v4","players":["A"],"stats":{"A":{"games":"5"}}}').ok, false);
    assert.equal(validateBackupPayload('{"app":"flechettes-v4","players":["A"],"stats":{"A":{"byMode":{"501":{"games":"2"}}}}}').ok, false);
  });

  test('3. Historique multi-modes : perdants sans p.rank gardent rangs 2, 3 (pas forcés à 1)', () => {
    const p1 = makeEntity('Alice', [], 0, false, null); p1.rank = 1; p1.score = 120;
    const p2 = makeEntity('Bob', [], 0, false, null); p2.rank = null; p2.score = 80;
    const p3 = makeEntity('Chloé', [], 0, false, null); p3.rank = null; p3.score = 40;
    const ckEntry = buildMatchLogEntry({ mode: 'cricket', cricketVariant: 'classic', players: [p1, p2, p3] }, [{ p: p1, idx: 0 }, { p: p2, idx: 1 }, { p: p3, idx: 2 }]);
    assert.deepEqual(ckEntry.players.map((x) => x.rank), [1, 2, 3]);

    const d1 = makeEntity('Alice', [], 0, false, null); d1.rank = 1; d1.legs = 3;
    const d2 = makeEntity('Bob', [], 0, false, null); d2.rank = null; d2.legs = 1;
    const duelEntry = buildMatchLogEntry({ mode: 'custom', customRule: { name: 'Duel 3 fléchettes' }, players: [d1, d2] }, [{ p: d1, idx: 0 }, { p: d2, idx: 1 }]);
    assert.deepEqual(duelEntry.players.map((x) => x.rank), [1, 2]);
  });

  test('4. Moteur X01 : Équipes (memberIdx, rollback indivStats sur Bust, bestCheckout) & Double Out', () => {
    const t0 = makeEntity('Éq1', ['J1', 'J2'], 501, false, null); t0.turnStartScore = 501;
    const t1 = makeEntity('Éq2', ['J3', 'J4'], 501, false, null); t1.turnStartScore = 501;
    const indivStats = {
      J1: { name: 'J1', teamName: 'Éq1', darts: 0, points: 0, bestVisit: 0, bulls: 0, tons: 0, bestCheckout: 0 },
      J2: { name: 'J2', teamName: 'Éq1', darts: 0, points: 0, bestVisit: 0, bulls: 0, tons: 0, bestCheckout: 0 },
      J3: { name: 'J3', teamName: 'Éq2', darts: 0, points: 0, bestVisit: 0, bulls: 0, tons: 0, bestCheckout: 0 },
      J4: { name: 'J4', teamName: 'Éq2', darts: 0, points: 0, bestVisit: 0, bulls: 0, tons: 0, bestCheckout: 0 }
    };
    let finishedIdx = -1;
    const hooks = { ...noopHooks, onPlayerFinishedRank: (i) => { finishedIdx = i; } };
    const game = { mode: '501', outMode: 'double', isTeamMode: true, legsToWin: 1, legNumber: 1, legStarterIdx: 0, activeIdx: 0, finishedOrder: [], indivStats, players: [t0, t1] };

    // Volée normale J1 -> rotation vers J2
    applyX01Dart(game, 20, 1, hooks);
    applyX01Dart(game, 20, 1, hooks);
    applyX01Dart(game, 20, 1, hooks);
    assert.equal(t0.memberIdx, 1);
    assert.equal(indivStats.J1.points, 60);

    // Bust sur score restant 1 en Double Out (J3) -> rollback indivStats.J3
    game.activeIdx = 1;
    t1.score = 2; t1.turnStartScore = 2;
    applyX01Dart(game, 1, 1, hooks);
    assert.equal(t1.score, 2);
    assert.equal(indivStats.J3.points, 0);

    // Fin non-Double refusée (J2 a 20 restant, touche S20)
    game.activeIdx = 0;
    t0.score = 20; t0.turnStartScore = 20;
    applyX01Dart(game, 20, 1, hooks);
    assert.equal(finishedIdx, -1);
    assert.equal(t0.score, 20);

    // Fin Double valide -> bestCheckout enregistré sur J4 (J3 ayant tourné après son bust)
    game.activeIdx = 1;
    t1.score = 40; t1.turnStartScore = 40;
    applyX01Dart(game, 20, 2, hooks);
    assert.equal(finishedIdx, 1);
    assert.equal(indivStats.J3.bestCheckout, 0);
    assert.equal(indivStats.J4.bestCheckout, 40);
  });

  test('5. Moteur Duel : twoAhead, bullRuleMode reset, égalité rejouée et overtime Bulle', () => {
    const rule = normalizeRule({ id: 'd-test', name: 'Duel', dartsPerRound: 3, turnOrder: 'alternating', targetWins: 2, twoAhead: true, bullRuleMode: 'reset', boostedSector: false });
    const p0 = makeEntity('Alice', [], 0, false, null); p0.legs = 1;
    const p1 = makeEntity('Bob', [], 0, false, null); p1.legs = 1;
    const game = { mode: 'custom', customRule: rule, bullChallenge: null, legNumber: 3, legStarterIdx: 0, activeIdx: 0, finishedOrder: [], players: [p0, p1] };

    // bullRuleMode: 'reset' sur Bulle 25 remet les scores de manche à 0
    applyCustomDart(game, 20, 1, noopHooks);
    assert.equal(p0.roundScore, 20);
    applyCustomDart(game, 25, 1, noopHooks);
    assert.equal(p0.roundScore, 0);
    assert.equal(p1.roundScore, 0);
    assert.equal(p1.lastVisit[0].isBull, true);

    // Égalité de manche rejouée (60 vs 60) -> pas d'attribution de manche
    game.customRule.bullRuleMode = 'off';
    [20, 20, 20].forEach(() => {
      applyCustomDart(game, 20, 1, noopHooks);
      applyCustomDart(game, 20, 1, noopHooks);
    });
    assert.equal(p0.legs, 1);
    assert.equal(p1.legs, 1);

    // twoAhead : après l'égalité, legStarterIdx est passé à Bob (p1), passer à 2-1 ne termine PAS la partie
    let ended = false;
    const hooks = { ...noopHooks, onFinishMatch: () => { ended = true; } };
    [20, 20, 20].forEach(() => {
      applyCustomDart(game, 20, 1, hooks);
      applyCustomDart(game, 10, 1, hooks);
    });
    assert.equal(p1.legs, 2);
    assert.equal(p0.legs, 1);
    assert.equal(ended, false, 'twoAhead empêche la victoire à 2-1');

    // Défi Bulle en overtime (bullRuleMode: 'win', dernier tireur mené 45 vs 60)
    game.customRule.bullRuleMode = 'win';
    p0.roundDarts = []; p1.roundDarts = []; p0.roundScore = 0; p1.roundScore = 0;
    game.activeIdx = 0;
    applyCustomDart(game, 20, 1, hooks); applyCustomDart(game, 10, 1, hooks);
    applyCustomDart(game, 20, 1, hooks); applyCustomDart(game, 10, 1, hooks);
    applyCustomDart(game, 20, 1, hooks);
    applyCustomDart(game, 25, 1, hooks); // Bulle sur dernière flèche -> bullChallenge overtime déclenché
    assert.ok(game.bullChallenge, 'Défi Bulle overtime déclenché');
    assert.equal(game.bullChallenge.isOvertime, true);
  });

  test('6. MatchController (undoLast, rematch Bot en J0, resumeSavedGame history) & Bot Party v70', () => {
    memStore.clear();
    const dom = installMinimalDom();
    try {
      const human = makeEntity('Alice', [], 501, false, null); human.turnStartScore = 501;
      const bot = makeEntity('Bot', [], 501, true, 'expert'); bot.turnStartScore = 501;
      state.game = {
        mode: '501', outMode: 'straight', isTeamMode: false, legsToWin: 1, legNumber: 1, legStarterIdx: 0, activeIdx: 0,
        finishedOrder: [], statsRecorded: false, history: [], botShotCache: {}, indivStats: {},
        players: [human, bot],
        lastRanking: [{ p: bot, idx: 1, rank: 1 }, { p: human, idx: 0, rank: 2 }]
      };
      // Simulate human snapshot + bot snapshot -> undoLast must skip Bot snapshot
      state.game.history = [
        JSON.parse(JSON.stringify({ legNumber: 1, legStarterIdx: 0, activeIdx: 0, players: [human, bot], finishedOrder: [], indivStats: {} })),
        JSON.parse(JSON.stringify({ legNumber: 1, legStarterIdx: 0, activeIdx: 1, players: [human, bot], finishedOrder: [], indivStats: {} }))
      ];
      state.game.activeIdx = 0;
      undoLast();
      assert.equal(state.game.history.length, 0, 'undoLast saute le snapshot Bot');
      assert.equal(state.game.activeIdx, 0);

      // rematch('rotate') et rematch('loser') avec Bot en J0
      state.game.players = [bot, human];
      state.game.lastRanking = [{ p: human, idx: 1, rank: 1 }, { p: bot, idx: 0, rank: 2 }];
      rematch('rotate');
      assert.equal(state.game.players[0].name, 'Alice');
      state.game.players = [bot, human];
      state.game.lastRanking = [{ p: bot, idx: 0, rank: 1 }, { p: human, idx: 1, rank: 2 }];
      rematch('loser');
      assert.equal(state.game.players[0].name, 'Alice');

      // resumeSavedGame remappe aussi g.history[].decathlonChallengeId
      const chPile = getDecathlonChallengeByTitle('Score Pile (25, 50 ou 75)');
      const chM5 = getDecathlonChallengeByTitle('Multiples de 5');
      memStore.set(KEYS.activeMatch, JSON.stringify({
        multiplier: 1,
        game: {
          mode: 'decathlon', legNumber: 2, legsToWin: 5, activeIdx: 0, finishedOrder: [], statsRecorded: false,
          decathlonPool: ['OLD_ID_1', 'OLD_ID_2'],
          decathlonPoolTitles: [chM5.title, chPile.title],
          decathlonChallengeId: 'OLD_ID_2',
          history: [{ decathlonChallengeId: 'OLD_ID_1', players: [{ name: 'Alice', roundDarts: [] }], activeIdx: 0 }],
          players: [makeEntity('Alice', [], 0, false, null), makeEntity('Bob', [], 0, false, null)]
        }
      }));
      assert.equal(resumeSavedGame(), true);
      assert.equal(state.game.decathlonChallengeId, chPile.id);
      assert.equal(state.game.history[0].decathlonChallengeId, chM5.id);
    } finally {
      clearAllGameTimers();
      dom.restore();
    }

    // Ciblage Bot Party v70 : mirror (Bulle), allRedOrGreen (Bulle 25 verte), colorMix (D20), redGreen, consec2
    const perf = { '1_0_0': [0.999999, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], '1_0_1': [0.999999, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], '1_0_2': [0.999999, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5] };
    const mkBotGame = (title, darts) => {
      const ch = getDecathlonChallengeByTitle(title);
      const b = makeEntity('Bot', [], 0, true, 'expert');
      b.roundDarts = darts;
      b.totalDarts = darts.length;
      return { mode: 'decathlon', legNumber: 1, decathlonChallengeId: ch.id, activeIdx: 0, players: [b], botShotCache: perf };
    };
    assert.equal(computeBotAction(mkBotGame('Le Miroir (F1 = F3)', [mkDart(25, 1), mkDart(20, 1)])).val, 25);
    assert.equal(computeBotAction(mkBotGame('3× Rouge ou 3× Vert', [mkDart(25, 1)])).val, 19);
    assert.equal(computeBotAction(mkBotGame('Duo Noir & Crème', [mkDart(20, 2), mkDart(19, 1)])).val, 20);
    assert.equal(computeBotAction(mkBotGame('Noël (Rouge & Vert)', [mkDart(20, 2)])).val, 19);
    assert.equal(computeBotAction(mkBotGame('Paire de Numéros Consécutifs', [mkDart(10, 1)])).val, 11);
  });
});

describe('Finitions v75 (H2H multi-joueurs, égalités & reset lastVisit X01)', () => {
  test('H2H multi-joueurs à 4 (Boxe) calcule exactement les victoires/défaites par classement', () => {
    memStore.clear();
    state.playerStats = {};
    const pA = makeEntity('Alice', [], 80, false, null); pA.rank = 1;
    const pB = makeEntity('Bob', [], 40, false, null); pB.rank = 2;
    const pC = makeEntity('Chloé', [], 10, false, null); pC.rank = 3;
    const pD = makeEntity('Dave', [], 0, false, null); pD.rank = 4;
    const game = { mode: 'ko', koMaxHp: 100, players: [pA, pB, pC, pD] };
    const ranking = [
      { p: pA, idx: 0, rank: 1 },
      { p: pB, idx: 1, rank: 2 },
      { p: pC, idx: 2, rank: 3 },
      { p: pD, idx: 3, rank: 4 }
    ];
    recordMatchStats(game, ranking);

    assert.deepEqual(state.playerStats.Alice.byMode.ko.h2h, {
      Bob: { games: 1, wins: 1, draws: 0 }, Chloé: { games: 1, wins: 1, draws: 0 }, Dave: { games: 1, wins: 1, draws: 0 }
    });
    assert.deepEqual(state.playerStats.Bob.byMode.ko.h2h, {
      Alice: { games: 1, wins: 0, draws: 0 }, Chloé: { games: 1, wins: 1, draws: 0 }, Dave: { games: 1, wins: 1, draws: 0 }
    });
    assert.deepEqual(state.playerStats.Chloé.byMode.ko.h2h, {
      Alice: { games: 1, wins: 0, draws: 0 }, Bob: { games: 1, wins: 0, draws: 0 }, Dave: { games: 1, wins: 1, draws: 0 }
    });
    assert.deepEqual(state.playerStats.Dave.byMode.ko.h2h, {
      Alice: { games: 1, wins: 0, draws: 0 }, Bob: { games: 1, wins: 0, draws: 0 }, Chloé: { games: 1, wins: 0, draws: 0 }
    });
  });

  test('H2H enregistre les égalités exactes (2 co-vainqueurs en Party)', () => {
    memStore.clear();
    state.playerStats = {};
    const pA = makeEntity('Alice', [], 0, false, null); pA.legs = 3; pA.rank = 1;
    const pB = makeEntity('Bob', [], 0, false, null); pB.legs = 3; pB.rank = 1;
    const pC = makeEntity('Chloé', [], 0, false, null); pC.legs = 1; pC.rank = 3;
    const game = { mode: 'decathlon', legsToWin: 5, players: [pA, pB, pC] };
    const ranking = [
      { p: pA, idx: 0, rank: 1 },
      { p: pB, idx: 1, rank: 1 },
      { p: pC, idx: 2, rank: 3 }
    ];
    recordMatchStats(game, ranking);

    assert.equal(state.playerStats.Alice.byMode.decathlon.wins, 0);
    assert.equal(state.playerStats.Alice.byMode.decathlon.draws, 1);
    assert.equal(state.playerStats.Bob.byMode.decathlon.wins, 0);
    assert.equal(state.playerStats.Bob.byMode.decathlon.draws, 1);
    assert.equal(state.playerStats.Chloé.byMode.decathlon.wins, 0);
    assert.equal(state.playerStats.Chloé.byMode.decathlon.draws, 0);
    assert.deepEqual(state.playerStats.Alice.byMode.decathlon.h2h.Bob, { games: 1, wins: 0, draws: 1 });
    assert.deepEqual(state.playerStats.Bob.byMode.decathlon.h2h.Alice, { games: 1, wins: 0, draws: 1 });
    assert.deepEqual(state.playerStats.Alice.byMode.decathlon.h2h.Chloé, { games: 1, wins: 1, draws: 0 });
    assert.deepEqual(state.playerStats.Bob.byMode.decathlon.h2h.Chloé, { games: 1, wins: 1, draws: 0 });
    assert.deepEqual(state.playerStats.Chloé.byMode.decathlon.h2h, {
      Alice: { games: 1, wins: 0, draws: 0 }, Bob: { games: 1, wins: 0, draws: 0 }
    });
  });

  test('nouvelle manche 501 réinitialise lastVisit et lastVisitBust', () => {
    const p0 = makeEntity('Alice', [], 40, false, null);
    p0.turnStartScore = 40;
    p0.lastVisit = [{ label: '20', pts: 20, isBull: false }];
    p0.lastVisitBust = true;
    const p1 = makeEntity('Bob', [], 120, false, null);
    p1.turnStartScore = 120;
    p1.lastVisit = [{ label: 'T20', pts: 60, isBull: false }];
    p1.lastVisitBust = true;
    const game = {
      mode: '501', outMode: 'straight', isTeamMode: false,
      legsToWin: 2, legNumber: 1, legStarterIdx: 0, activeIdx: 0,
      finishedOrder: [], players: [p0, p1]
    };
    applyX01Dart(game, 20, 2, noopHooks);
    assert.equal(game.legNumber, 2);
    assert.deepEqual(p0.lastVisit, []);
    assert.equal(p0.lastVisitBust, false);
    assert.deepEqual(p1.lastVisit, []);
    assert.equal(p1.lastVisitBust, false);
  });
});

describe('Suite v78 — Égalités (Nuls) dans les Stats, H2H, Variantes & Backup', () => {
  test('Bowling 2 joueurs : 1N puis 1V + 1D -> 1V·1N·1D (33%) global, variante et H2H', () => {
    memStore.clear();
    state.playerStats = {};
    const mkBw = (name, score, rank, pins, strikes, spares, gutters) => {
      const p = makeEntity(name, [], score, false, null);
      p.rank = rank;
      p.bwFrames = createEmptyBowlingFrames(10);
      p.bwConfirmedScore = score;
      p.bwTotalPins = pins;
      p.bwStrikes = strikes;
      p.bwSpares = spares;
      p.bwGutters = gutters;
      p.totalDarts = 15;
      return p;
    };
    const course = generateBowlingCourse(10);

    // Match 1 : égalité 100 - 100
    let a = mkBw('Alice', 100, 1, 70, 2, 1, 1);
    let b = mkBw('Bob', 100, 1, 68, 1, 2, 0);
    recordMatchStats({ mode: 'bowling', bwCourse: course, players: [a, b] }, [{ p: a, idx: 0, rank: 1 }, { p: b, idx: 1, rank: 1 }]);
    assert.equal(state.playerStats.Alice.byMode.bowling.wins, 0);
    assert.equal(state.playerStats.Alice.byMode.bowling.draws, 1);
    assert.equal(state.playerStats.Alice.byMode.bowling__10.draws, 1);
    assert.deepEqual(state.playerStats.Alice.byMode.bowling.h2h.Bob, { games: 1, wins: 0, draws: 1 });
    assert.equal(formatRecord(0, 1, 1), '0V·1N·0D (0%)');

    // Match 2 : Alice gagne
    a = mkBw('Alice', 140, 1, 85, 3, 2, 0);
    b = mkBw('Bob', 90, 2, 60, 1, 1, 2);
    recordMatchStats({ mode: 'bowling', bwCourse: course, players: [a, b] }, [{ p: a, idx: 0, rank: 1 }, { p: b, idx: 1, rank: 2 }]);

    // Match 3 : Bob gagne
    a = mkBw('Alice', 80, 2, 55, 0, 1, 3);
    b = mkBw('Bob', 130, 1, 82, 2, 3, 0);
    recordMatchStats({ mode: 'bowling', bwCourse: course, players: [b, a] }, [{ p: b, idx: 1, rank: 1 }, { p: a, idx: 0, rank: 2 }]);

    for (const key of ['bowling', 'bowling__10']) {
      const ms = state.playerStats.Alice.byMode[key];
      const r = enrichRow('Alice', ms, 'bowling');
      assert.equal(ms.bwMultiGames, 3);
      assert.equal(ms.bwMultiWins, 1);
      assert.equal(ms.draws, 1);
      assert.equal(r.bwMultiLosses, 1);
      assert.equal(ms.bwMultiWins + ms.draws + r.bwMultiLosses, 3);
      assert.equal(r.bwMultiRate, 33);
      assert.equal(formatRecord(ms.bwMultiWins, ms.bwMultiGames, ms.draws), '1V·1N·1D (33%)');
      assert.deepEqual(ms.h2h.Bob, { games: 3, wins: 1, draws: 1 });
    }
    assert.equal(state.playerStats.Alice.byMode.bowling.bwTotalPins, 210);
    assert.equal(state.playerStats.Alice.byMode.bowling.bwStrikes, 5);
    assert.equal(state.playerStats.Alice.byMode.bowling.bwSpares, 4);
    assert.equal(state.playerStats.Alice.byMode.bowling.bwGutters, 4);
  });

  test('4 joueurs — 3 premiers ex-æquo + 4e perdant (Party)', () => {
    memStore.clear();
    state.playerStats = {};
    const pA = makeEntity('Alice', [], 0, false, null); pA.rank = 1;
    const pB = makeEntity('Bob', [], 0, false, null); pB.rank = 1;
    const pC = makeEntity('Chloé', [], 0, false, null); pC.rank = 1;
    const pD = makeEntity('Dave', [], 0, false, null); pD.rank = 4;
    recordMatchStats(
      { mode: 'decathlon', legsToWin: 5, players: [pA, pB, pC, pD] },
      [{ p: pA, idx: 0, rank: 1 }, { p: pB, idx: 1, rank: 1 }, { p: pC, idx: 2, rank: 1 }, { p: pD, idx: 3, rank: 4 }]
    );

    for (const [me, o1, o2] of [['Alice', 'Bob', 'Chloé'], ['Bob', 'Alice', 'Chloé'], ['Chloé', 'Alice', 'Bob']]) {
      const ms = state.playerStats[me].byMode.decathlon;
      assert.equal(ms.wins, 0);
      assert.equal(ms.draws, 1);
      assert.equal(enrichRow(me, ms, 'decathlon').losses, 0);
      assert.equal(ms.podiums, 1);
      assert.deepEqual(ms.h2h[o1], { games: 1, wins: 0, draws: 1 });
      assert.deepEqual(ms.h2h[o2], { games: 1, wins: 0, draws: 1 });
      assert.deepEqual(ms.h2h.Dave, { games: 1, wins: 1, draws: 0 });
    }
    const dMs = state.playerStats.Dave.byMode.decathlon;
    assert.equal(dMs.wins, 0);
    assert.equal(dMs.draws, 0);
    assert.equal(enrichRow('Dave', dMs, 'decathlon').losses, 1);
    assert.deepEqual(dMs.h2h.Alice, { games: 1, wins: 0, draws: 0 });
  });

  test('4 joueurs — 1er seul + 3 deuxièmes ex-æquo (Mini-Golf)', () => {
    memStore.clear();
    state.playerStats = {};
    const mkMg = (name, rank) => {
      const p = makeEntity(name, [], 0, false, null);
      p.rank = rank;
      p.mgHoles = [{ total: 3 }];
      p.mgTotalStrokes = 27;
      p.mgTotalPar = 27;
      return p;
    };
    const pA = mkMg('Alice', 1);
    const pB = mkMg('Bob', 2);
    const pC = mkMg('Chloé', 2);
    const pD = mkMg('Dave', 2);
    recordMatchStats(
      { mode: 'minigolf', mgCourse: Array(9).fill({}), minigolfScoring: 'stroke', mgObstacles: false, players: [pA, pB, pC, pD] },
      [{ p: pA, idx: 0, rank: 1 }, { p: pB, idx: 1, rank: 2 }, { p: pC, idx: 2, rank: 2 }, { p: pD, idx: 3, rank: 2 }]
    );

    const aMs = state.playerStats.Alice.byMode.minigolf;
    assert.equal(aMs.mgMultiWins, 1);
    assert.equal(aMs.draws, 0);
    assert.deepEqual(aMs.h2h.Bob, { games: 1, wins: 1, draws: 0 });

    for (const [me, o1, o2] of [['Bob', 'Chloé', 'Dave'], ['Chloé', 'Bob', 'Dave'], ['Dave', 'Bob', 'Chloé']]) {
      const ms = state.playerStats[me].byMode.minigolf;
      assert.equal(ms.mgMultiWins, 0);
      assert.equal(ms.draws, 0);
      assert.equal(enrichRow(me, ms, 'minigolf').mgMultiLosses, 1);
      assert.deepEqual(ms.h2h.Alice, { games: 1, wins: 0, draws: 0 });
      assert.deepEqual(ms.h2h[o1], { games: 1, wins: 0, draws: 1 });
      assert.deepEqual(ms.h2h[o2], { games: 1, wins: 0, draws: 1 });
    }
  });

  test('rétrocompatibilité anciennes stats sans draws + fusion backup JSON', () => {
    const legacyRow = enrichRow('OldPlayer', { games: 3, wins: 2, h2h: { Bob: { games: 2, wins: 1 } } }, 'decathlon');
    assert.equal(legacyRow.draws, 0);
    assert.equal(legacyRow.losses, 1);
    assert.equal(formatRecord(2, 3, undefined), '2V • 1D (67%)');
    assert.equal(Number.isNaN(legacyRow.rate), false);

    const cur = {
      players: ['Alice'], matchLog: [],
      stats: {
        Alice: {
          games: 2, wins: 1, botGames: 0, botWins: 0,
          byMode: {
            bowling: { games: 2, wins: 1, draws: 1, bwMultiGames: 2, bwMultiWins: 1, h2h: { Bob: { games: 2, wins: 1, draws: 1 } } },
            bowling__10: { games: 2, wins: 1, draws: 1, bwMultiGames: 2, bwMultiWins: 1, h2h: { Bob: { games: 2, wins: 1, draws: 1 } } }
          },
          botByMode: {}, botByLevel: {}
        }
      }
    };
    const inc = {
      app: 'flechettes-v4', version: 1, players: ['Alice'], matchLog: [],
      stats: {
        Alice: {
          games: 3, wins: 0, botGames: 0, botWins: 0,
          byMode: {
            bowling: { games: 3, wins: 0, draws: 2, bwMultiGames: 3, bwMultiWins: 0, h2h: { Bob: { games: 3, wins: 0, draws: 2 } } },
            bowling__5: { games: 3, wins: 0, draws: 2, bwMultiGames: 3, bwMultiWins: 0, h2h: { Bob: { games: 3, wins: 0, draws: 2 } } }
          },
          botByMode: {}, botByLevel: {}
        }
      }
    };
    const valid = validateBackupPayload(JSON.stringify(inc));
    assert.equal(valid.ok, true);
    const merged = mergeBackupData(cur, valid.data, 'merge');
    assert.equal(merged.stats.Alice.byMode.bowling.draws, 3);
    assert.equal(merged.stats.Alice.byMode.bowling__10.draws, 1);
    assert.equal(merged.stats.Alice.byMode.bowling__5.draws, 2);
    assert.deepEqual(merged.stats.Alice.byMode.bowling.h2h.Bob, { games: 5, wins: 1, draws: 3 });
    assert.equal(validateBackupPayload('{"app":"flechettes-v4","players":["A"],"stats":{"A":{"byMode":{"bowling":{"draws":"2"}}}}}').ok, false);
  });
});
