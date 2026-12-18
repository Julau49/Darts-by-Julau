/* =====================================================================
   MOTEUR DE RÈGLES PERSONNALISÉES (DUELS EXTENSIBLES)
===================================================================== */
import { dartLabel } from '../entities.js';
import { getBeatScoreCheckout } from '../../checkout.js';
import { getEffectiveBullRuleMode } from './schema.js';

const BOOST_SECTORS = [1, 2, 3, 4, 5, 6];
const BOOST_MULTS = [3, 4, 5];
const MALUS_SECTORS = [14, 15, 16, 17, 18, 19, 20];

export function rollBoostedSector(prev) {
  const sectors = (prev && typeof prev.num === 'number')
    ? BOOST_SECTORS.filter((n) => n !== prev.num)
    : BOOST_SECTORS;
  const mults = (prev && typeof prev.mult === 'number')
    ? BOOST_MULTS.filter((m) => m !== prev.mult)
    : BOOST_MULTS;
  const malusPool = (prev && typeof prev.malusNum === 'number')
    ? MALUS_SECTORS.filter((n) => n !== prev.malusNum)
    : MALUS_SECTORS;
  const num = sectors[Math.floor(Math.random() * sectors.length)];
  const mult = mults[Math.floor(Math.random() * mults.length)];
  const malusNum = malusPool[Math.floor(Math.random() * malusPool.length)];
  return { num, mult, malusNum };
}

export function scoreWithBonusMalus(bs, val, mult, rawLabel) {
  const isMalus = !!(bs && bs.malusNum && val === bs.malusNum);
  if (isMalus) {
    return { pts: 0, isBoosted: false, isMalus: true, displayLabel: `💀${rawLabel}` };
  }
  const isBoosted = !!(bs && val === bs.num);
  const boostMult = isBoosted ? bs.mult : 1;
  return { pts: val * mult * boostMult, isBoosted, isMalus: false, displayLabel: rawLabel };
}

function refreshBoostedSector(game) {
  game.boostedSector = (game.customRule && game.customRule.boostedSector)
    ? rollBoostedSector(game.boostedSector)
    : null;
}

export function getCustomMatchTarget(game) {
  if (!game || !game.customRule) return game ? game.legsToWin : 1;
  const r = game.customRule;
  if (!r.twoAhead) return r.targetWins;
  const sorted = game.players.map((pl) => pl.legs).sort((a, b) => b - a);
  const secondBest = sorted.length > 1 ? sorted[1] : 0;
  return Math.max(r.targetWins, secondBest + 2);
}

export function getCustomTargetForPlayer(game) {
  return getCustomMatchTarget(game);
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

function handleBullResetRule(game, p, hooks) {
  p.totalDarts += 1;
  p.bulls += 1;
  game.players.forEach((pl) => {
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

function handleActiveBullChallenge(game, p, pts, isBull, label, hooks) {
  const ch = game.bullChallenge;
  p.totalDarts += 1;
  if (isBull) p.bulls += 1;
  if (!ch.isOvertime) {
    p.roundDarts.push({ label, pts, isBull });
    p.roundScore += pts;
    p.totalPoints += pts;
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
    handleBullResetRule(game, p, hooks);
    return;
  }

  if (bullMode === 'win' && game.bullChallenge) {
    handleActiveBullChallenge(game, p, pts, isBull, displayLabel, hooks);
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
        hooks.showToast(`🎯 Bulle de ${p.name} ! ${game.players[others[0]].name} doit répondre (25 ou 50) !`);
      }
      return;
    }
  }

  if (isMalus) {
    hooks.playSound('bust');
    hooks.showToast(`💀 MALUS ! Secteur ${bs.malusNum} touché : 0 pt sur cette fléchette !`);
  } else if (isBoosted) {
    hooks.playSound('ton');
    hooks.showToast(`⚡ BONUS ! Secteur ${bs.num} ×${bs.mult} : +${pts} pts !`);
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
      const malusNum = bs && bs.malusNum ? bs.malusNum : null;
      const maxNormalDart = malusNum === 20 ? 57 : 60;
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
          route: getBeatScoreCheckout(needed, dartsLeft, malusNum)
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
