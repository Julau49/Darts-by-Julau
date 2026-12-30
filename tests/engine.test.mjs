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
import { DECATHLON_CHALLENGES } from '../js/games/decathlon.js';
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
import { recordMatchStats } from '../js/stats.js';
import { state } from '../js/state.js';
import { KEYS } from '../js/constants.js';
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
import { computePlayerProfile } from '../js/stats.js';
import { applyX01Dart } from '../js/games/x01.js';
import { renderPlayersDb } from '../js/ui/home.js';

const noopHooks = {
  playSound: () => {},
  showToast: () => {},
  onPlayerFinishedRank: () => {},
  onFinishMatch: () => {}
};

describe('Bonus / Malus (Duel & Boxe KO)', () => {
  test('tous les secteurs 4..13 battent le 20 grâce aux multiplicateurs calibrés', () => {
    const deck = createBoostDeck();
    const seen = new Map();
    let prev = null;
    for (let i = 0; i < 60; i++) {
      const bs = rollBoostedSector(prev, deck);
      assert.ok(bs.num >= 4 && bs.num <= 13, `Secteur bonus hors plage: ${bs.num}`);
      assert.ok(bs.num * bs.mult > 20, `Secteur ${bs.num} ×${bs.mult} ne bat pas 20`);
      const malus = getMalusNums(bs);
      assert.equal(malus.length, 2, 'Doit tirer exactement 2 malus');
      assert.notEqual(malus[0], malus[1], 'Les 2 malus doivent être distincts');
      assert.ok(malus.every((m) => m >= 14 && m <= 20), `Malus hors 14..20: ${malus}`);
      assert.ok(malus.some((m) => m >= 17 && m <= 20), `Au moins 1 malus dans 17..20: ${malus}`);
      assert.ok(!malus.includes(bs.num), 'Bonus et malus ne doivent pas se chevaucher');
      assert.equal(bs.malusNum, malus[0], 'malusNum rétrocompatible = plus grand malus');
      seen.set(bs.num, true);
      prev = bs;
    }
    assert.equal(seen.size, 10, 'Les 10 secteurs 4..13 doivent sortir dans les tirages');
  });

  test('aucune répétition avant épuisement du sac Fisher-Yates et pas de paire répétée', () => {
    const deck = createBoostDeck();
    const first10 = [];
    let prev = null;
    for (let i = 0; i < 10; i++) {
      const bs = rollBoostedSector(prev, deck);
      first10.push(bs.num);
      assert.ok(bs.num !== (prev && prev.num), 'Pas deux fois le même bonus consécutivement');
      prev = bs;
    }
    assert.equal(new Set(first10).size, 10, 'Les 10 premiers bonus doivent être tous distincts');

    const pairs = deck.usedPairs;
    assert.equal(new Set(pairs).size, pairs.length, 'Aucune paire (bonus:malus) répétée sur 10 manches');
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
