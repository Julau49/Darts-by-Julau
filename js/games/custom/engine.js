/* =====================================================================
   MOTEUR DE RÈGLES PERSONNALISÉES (DUELS EXTENSIBLES)
===================================================================== */
import { dartLabel } from '../entities.js';
import { getBeatScoreCheckout } from '../../checkout.js';
import { getEffectiveBullRuleMode } from './schema.js';

const BONUS_MULT_MAP = {
  4: [6, 7],
  5: [5, 6],
  6: [4, 5],
  7: [4, 5],
  8: [3, 4],
  9: [3, 4],
  10: [3, 4],
  11: [2, 3],
  12: [2, 3],
  13: [2, 3]
};
const BOOST_SECTORS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const MALUS_HIGH_SECTORS = [17, 18, 19, 20];
const MALUS_SECTORS = [14, 15, 16, 17, 18, 19, 20];

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createBoostDeck() {
  return {
    bonusBag: [],
    malusHighBag: [],
    malusOtherBag: [],
    usedPairs: []
  };
}

function ensureDeck(deck) {
  const d = (deck && typeof deck === 'object') ? deck : createBoostDeck();
  if (!Array.isArray(d.bonusBag)) d.bonusBag = [];
  if (!Array.isArray(d.malusHighBag)) d.malusHighBag = [];
  if (!Array.isArray(d.malusOtherBag)) d.malusOtherBag = [];
  if (!Array.isArray(d.usedPairs)) d.usedPairs = [];
  return d;
}

function drawFromBag(bag, source, avoidValues = []) {
  const avoidSet = new Set(avoidValues.filter((v) => typeof v === 'number'));
  if (bag.length === 0) {
    bag.push(...shuffleArray(source));
    // Évite de ressortir immédiatement la dernière valeur tirée au remplissage
    if (bag.length > 1 && avoidSet.has(bag[bag.length - 1])) {
      const swapIdx = bag.findIndex((v) => !avoidSet.has(v));
      if (swapIdx >= 0) {
        [bag[swapIdx], bag[bag.length - 1]] = [bag[bag.length - 1], bag[swapIdx]];
      }
    }
  }
  for (let i = bag.length - 1; i >= 0; i--) {
    if (!avoidSet.has(bag[i])) {
      return bag.splice(i, 1)[0];
    }
  }
  // Si toutes les valeurs restantes sont dans avoidSet, on recharge puis on pioche
  const refill = shuffleArray(source);
  const pick = refill.find((v) => !avoidSet.has(v));
  if (pick !== undefined) {
    const rIdx = refill.indexOf(pick);
    refill.splice(rIdx, 1);
    bag.push(...refill);
    return pick;
  }
  return bag.pop() ?? source[0];
}

export function getMalusNums(bs) {
  if (!bs) return [];
  if (Array.isArray(bs.malusNums) && bs.malusNums.length > 0) {
    return bs.malusNums.filter((n) => typeof n === 'number' && !Number.isNaN(n));
  }
  if (typeof bs.malusNum === 'number' && !Number.isNaN(bs.malusNum)) {
    return [bs.malusNum];
  }
  return [];
}

export function getMaxNormalDart(malusNums) {
  const ex = new Set(Array.isArray(malusNums) ? malusNums : []);
  let best = 0;
  for (let n = 20; n >= 1; n--) {
    if (!ex.has(n) && n * 3 > best) best = n * 3;
  }
  if (50 > best) best = 50;
  return best;
}

export function rollBoostedSector(prev, deck) {
  const d = ensureDeck(deck);
  const prevNum = prev && typeof prev.num === 'number' ? prev.num : null;
  const prevMalus = getMalusNums(prev);
  const usedSet = new Set(d.usedPairs);

  const pickPair = (avoidUsed) => {
    for (let attempt = 0; attempt < 25; attempt++) {
      const bonusSnap = [...d.bonusBag];
      const highSnap = [...d.malusHighBag];
      const otherSnap = [...d.malusOtherBag];
      const candNum = drawFromBag(d.bonusBag, BOOST_SECTORS, prevNum !== null ? [prevNum] : []);
      const candM1 = drawFromBag(d.malusHighBag, MALUS_HIGH_SECTORS, prevMalus);
      const avoidM2 = [candM1, ...prevMalus];
      const candM2 = drawFromBag(d.malusOtherBag, MALUS_SECTORS, avoidM2);
      if (candM2 === candM1 || (avoidUsed && (usedSet.has(`${candNum}:${candM1}`) || usedSet.has(`${candNum}:${candM2}`)))) {
        d.bonusBag = bonusSnap;
        d.malusHighBag = highSnap;
        d.malusOtherBag = otherSnap;
        continue;
      }
      return { num: candNum, m1: candM1, m2: candM2 };
    }
    return null;
  };

  let picked = pickPair(true);
  if (!picked) {
    // Fallback déterministe sans blocage si la plupart des couples ont été joués
    d.usedPairs = [];
    const num = drawFromBag(d.bonusBag, BOOST_SECTORS, prevNum !== null ? [prevNum] : []);
    const m1 = drawFromBag(d.malusHighBag, MALUS_HIGH_SECTORS, prevMalus);
    const m2 = drawFromBag(d.malusOtherBag, MALUS_SECTORS, [m1]);
    picked = { num, m1, m2: m2 === m1 ? MALUS_SECTORS.find((x) => x !== m1) : m2 };
  }

  const { num, m1, m2 } = picked;
  const multOpts = BONUS_MULT_MAP[num] || [3, 4];
  const prevMult = prev && typeof prev.mult === 'number' ? prev.mult : null;
  const multPool = (prevMult !== null && multOpts.length > 1 && multOpts.includes(prevMult))
    ? multOpts.filter((m) => m !== prevMult)
    : multOpts;
  const mult = multPool[Math.floor(Math.random() * multPool.length)];
  const malusNums = [m1, m2].sort((a, b) => b - a);
  d.usedPairs.push(`${num}:${malusNums[0]}`, `${num}:${malusNums[1]}`);

  return {
    num,
    mult,
    malusNum: malusNums[0],
    malusNums
  };
}

export function scoreWithBonusMalus(bs, val, mult, rawLabel) {
  const isMalus = !!(bs && getMalusNums(bs).includes(val));
  if (isMalus) {
    return { pts: 0, isBoosted: false, isMalus: true, displayLabel: `💀${rawLabel}` };
  }
  const isBoosted = !!(bs && val === bs.num);
  const boostMult = isBoosted ? bs.mult : 1;
  return { pts: val * mult * boostMult, isBoosted, isMalus: false, displayLabel: rawLabel };
}

function refreshBoostedSector(game) {
  if (game.customRule && game.customRule.boostedSector) {
    if (!game.boostDeck) game.boostDeck = createBoostDeck();
    game.boostedSector = rollBoostedSector(game.boostedSector, game.boostDeck);
  } else {
    game.boostedSector = null;
  }
}

export function getCustomMatchTarget(game) {
  if (!game || !game.customRule) return game ? game.legsToWin : 1;
  const r = game.customRule;
  if (!r.twoAhead) return r.targetWins;
  const sorted = game.players.map((pl) => pl.legs).sort((a, b) => b - a);
  const secondBest = sorted.length > 1 ? sorted[1] : 0;
  return Math.max(r.targetWins, secondBest + 2);
}

function awardCustomLeg(game, winnerIdx, wonByBull, hooks) {
  const w = game.players[winnerIdx];
  game.players.forEach((pl) => {
    pl.lastVisit = [...pl.roundDarts];
    if (pl.roundScore > pl.bestVisit) pl.bestVisit = pl.roundScore;
  });
  w.legs += 1;
  if (w.legs >= getCustomMatchTarget(game)) {
    w.rank = 1;
    game.finishedOrder = [winnerIdx];
    game.bullChallenge = null;
    hooks.onFinishMatch();
    return true;
  }
  hooks.playSound('win');
  hooks.showToast(wonByBull
    ? `🎯 ${w.name} gagne la manche ${game.legNumber} (Règle bulle) !`
    : `🏆 ${w.name} gagne la manche ${game.legNumber} (${w.roundScore} pts) !`);
  game.legNumber += 1;
  game.legStarterIdx = (game.legStarterIdx + 1) % game.players.length;
  game.activeIdx = game.legStarterIdx;
  game.bullChallenge = null;
  refreshBoostedSector(game);
  game.players.forEach((pl) => {
    pl.roundDarts = [];
    pl.roundScore = 0;
    pl.eliminatedInRound = false;
  });
  return false;
}

function resolveCustomRoundByPoints(game, hooks) {
  const alive = game.players.map((p, idx) => ({ p, idx })).filter((c) => !c.p.eliminatedInRound);
  if (alive.length === 1) {
    awardCustomLeg(game, alive[0].idx, false, hooks);
    return;
  }
  const maxS = Math.max(...alive.map((c) => c.p.roundScore));
  const top = alive.filter((c) => c.p.roundScore === maxS);
  if (top.length === 1) {
    awardCustomLeg(game, top[0].idx, false, hooks);
    return;
  }
  game.players.forEach((pl) => {
    pl.lastVisit = [...pl.roundDarts];
    if (pl.roundScore > pl.bestVisit) pl.bestVisit = pl.roundScore;
    pl.roundDarts = [];
    pl.roundScore = 0;
    pl.eliminatedInRound = false;
  });
  game.bullChallenge = null;
  game.legStarterIdx = (game.legStarterIdx + 1) % game.players.length;
  game.activeIdx = game.legStarterIdx;
  refreshBoostedSector(game);
  hooks.playSound('bust');
  hooks.showToast(`🤝 Égalité (${maxS} pts) ! Manche rejouée`);
}

function advanceCustomTurnNormal(game, fromIdx, hooks) {
  const r = game.customRule;
  const alive = game.players.map((p, idx) => ({ p, idx })).filter((c) => !c.p.eliminatedInRound);
  if (alive.length <= 1) {
    if (alive.length === 1) awardCustomLeg(game, alive[0].idx, true, hooks);
    return;
  }
  if (alive.every((c) => c.p.roundDarts.length >= r.dartsPerRound)) {
    resolveCustomRoundByPoints(game, hooks);
    return;
  }
  const cur = game.players[fromIdx];
  if (r.turnOrder === 'burst' && !cur.eliminatedInRound && cur.roundDarts.length < r.dartsPerRound) {
    game.activeIdx = fromIdx;
    return;
  }
  const n = game.players.length;
  for (let s = 1; s <= n; s++) {
    const idx = (fromIdx + s) % n;
    const pl = game.players[idx];
    if (!pl.eliminatedInRound && pl.roundDarts.length < r.dartsPerRound) {
      game.activeIdx = idx;
      return;
    }
  }
}

function handleBullResetRule(game, p, pts, label, isBoosted, isMalus, hooks) {
  p.totalDarts += 1;
  p.bulls += 1;
  p.totalPoints += pts;
  game.players.forEach((pl) => {
    const savedDarts = pl === p
      ? [...pl.roundDarts, { label, pts, isBull: true, isBoosted, isMalus }]
      : [...pl.roundDarts];
    pl.lastVisit = savedDarts;
    pl.roundDarts = [];
    pl.roundScore = 0;
    pl.eliminatedInRound = false;
  });
  game.bullChallenge = null;
  game.activeIdx = game.legStarterIdx;
  refreshBoostedSector(game);
  hooks.playSound('reset');
  hooks.showToast('🔄 Règle de la bulle - reset manche ! Scores remis à 0.');
}

function handleActiveBullChallenge(game, p, pts, isBull, label, hooks, isBoosted = false, isMalus = false) {
  const ch = game.bullChallenge;
  p.totalDarts += 1;
  p.totalPoints += pts;
  if (isBull) p.bulls += 1;
  if (!ch.isOvertime) {
    p.roundDarts.push({ label, pts, isBull, isBoosted, isMalus });
    p.roundScore += pts;
  }
  ch.pendingIdxs.shift();

  if (isBull) {
    hooks.playSound('bull');
    hooks.showToast(`🛡️ Bulle contrée par ${p.name} !`);
    if (ch.pendingIdxs.length > 0) {
      game.activeIdx = ch.pendingIdxs[0];
    } else {
      const wasOvertime = ch.isOvertime;
      game.bullChallenge = null;
      if (wasOvertime) resolveCustomRoundByPoints(game, hooks);
      else advanceCustomTurnNormal(game, game.activeIdx, hooks);
    }
    return;
  }

  p.eliminatedInRound = true;
  hooks.playSound('bust');
  const alive = game.players.map((pl, i) => ({ pl, i })).filter((x) => !x.pl.eliminatedInRound);
  if (alive.length === 1) {
    awardCustomLeg(game, alive[0].i, true, hooks);
  } else if (ch.pendingIdxs.length > 0) {
    hooks.showToast(`❌ ${p.name} rate la bulle !`);
    game.activeIdx = ch.pendingIdxs[0];
  } else {
    const wasOvertime = ch.isOvertime;
    game.bullChallenge = null;
    if (wasOvertime) resolveCustomRoundByPoints(game, hooks);
    else advanceCustomTurnNormal(game, game.activeIdx, hooks);
  }
}

export function applyCustomDart(game, val, mult, hooks) {
  const r = game.customRule;
  const p = game.players[game.activeIdx];
  const bs = r.boostedSector && game.boostedSector ? game.boostedSector : null;
  const rawLabel = dartLabel(val, mult);
  const scored = scoreWithBonusMalus(bs, val, mult, rawLabel);
  const { pts, isBoosted, isMalus, displayLabel } = scored;
  const isBull = val === 25;
  const bullMode = getEffectiveBullRuleMode(r);

  if (bullMode === 'reset' && isBull) {
    handleBullResetRule(game, p, pts, displayLabel, isBoosted, isMalus, hooks);
    return;
  }

  if (bullMode === 'win' && game.bullChallenge) {
    handleActiveBullChallenge(game, p, pts, isBull, displayLabel, hooks, isBoosted, isMalus);
    return;
  }

  p.roundDarts.push({ label: displayLabel, pts, isBull, isBoosted, isMalus });
  p.roundScore += pts;
  p.totalPoints += pts;
  p.totalDarts += 1;
  if (isBull) p.bulls += 1;

  if (bullMode === 'win' && isBull) {
    const others = [];
    for (let s = 1; s < game.players.length; s++) {
      const idx = (game.activeIdx + s) % game.players.length;
      if (!game.players[idx].eliminatedInRound) others.push(idx);
    }
    if (others.length > 0) {
      const allOthersDone = others.every((i) => game.players[i].roundDarts.length >= r.dartsPerRound);
      const maxOtherScore = Math.max(...others.map((i) => game.players[i].roundScore));
      if (allOthersDone && p.roundDarts.length >= r.dartsPerRound && p.roundScore > maxOtherScore) {
        awardCustomLeg(game, game.activeIdx, false, hooks);
      } else {
        game.bullChallenge = {
          challengerIdx: game.activeIdx,
          pendingIdxs: others,
          isOvertime: allOthersDone
        };
        game.activeIdx = others[0];
        hooks.playSound('bull');
      }
      return;
    }
  }

  if (isMalus) {
    hooks.playSound('bust');
  } else if (isBoosted) {
    hooks.playSound('ton');
  } else {
    hooks.playSound(isBull ? 'bull' : (mult > 1 ? 'multi' : 'dart'));
  }
  advanceCustomTurnNormal(game, game.activeIdx, hooks);
}

/**
 * Calcule l'encart d'indice / alerte à afficher sur la carte d'un joueur en duel perso.
 */
export function getCustomCardInsight(game, p, idx, isAct) {
  const r = game.customRule;
  const isBullAlert = isAct && game.bullChallenge && game.bullChallenge.pendingIdxs[0] === idx;

  if (isBullAlert) {
    return { kind: 'bull-alert' };
  }

  if (isAct && !p.isBot) {
    const finishedOthers = game.players.filter(
      (pl, i) => i !== idx && !pl.eliminatedInRound && pl.roundDarts.length >= r.dartsPerRound
    );
    const dartsLeft = r.dartsPerRound - p.roundDarts.length;
    if (finishedOthers.length > 0 && dartsLeft > 0) {
      let leader = finishedOthers[0];
      finishedOthers.forEach((fo) => {
        if (fo.roundScore > leader.roundScore) leader = fo;
      });
      const needed = leader.roundScore - p.roundScore + 1;
      const tieNeeded = leader.roundScore - p.roundScore;

      const bs = r.boostedSector && game.boostedSector ? game.boostedSector : null;
      const malusNums = getMalusNums(bs);
      const maxNormalDart = getMaxNormalDart(malusNums);
      const maxDartPts = bs ? Math.max(maxNormalDart, bs.num * 3 * bs.mult) : 60;

      if (needed <= 0) {
        return { kind: 'ahead', lead: p.roundScore - leader.roundScore };
      }
      if (needed <= dartsLeft * maxNormalDart) {
        return {
          kind: 'chase',
          leaderName: leader.name,
          needed,
          tieNeeded,
          route: getBeatScoreCheckout(needed, dartsLeft, malusNums)
        };
      }
      if (bs && needed <= dartsLeft * maxDartPts) {
        return {
          kind: 'chase-boost',
          leaderName: leader.name,
          needed,
          tieNeeded,
          boost: bs
        };
      }
      const bullMode = getEffectiveBullRuleMode(r);
      if (bullMode === 'win' || bullMode === 'reset') {
        return {
          kind: 'bull-only',
          text: bullMode === 'win' ? 'Bulle pour gagner' : 'Bulle pour reset'
        };
      }
      return {
        kind: 'impossible',
        needed,
        maxPossible: dartsLeft * maxDartPts
      };
    }
  }

  if (p.eliminatedInRound) {
    return { kind: 'eliminated' };
  }

  return null;
}
