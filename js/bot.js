/* =====================================================================
   IA DU BOT (DISPERSION GAUSSIENNE RÉELLE + CACHE ANTI-TRICHE)
===================================================================== */
import { BOT_LEVELS, CRICKET_TARGETS } from './constants.js';
import { targetCenter, coordsToDart } from './boardGeometry.js';
import { getCheckoutRoute, getBeatScoreCheckout, parseTokenTarget } from './checkout.js';
import { getDecathlonChallengeById } from './games/decathlon.js';

export function getBotRolls(game, p) {
  if (!game.botShotCache) game.botShotCache = {};
  const key = `${game.legNumber}_${p.totalDarts}`;
  if (!Array.isArray(game.botShotCache[key])) {
    game.botShotCache[key] = [
      Math.random(),
      Math.random(),
      Math.random(),
      Math.random(),
      Math.random()
    ];
  }
  return game.botShotCache[key];
}

export function botAimAt(targetVal, targetMult, lvl, rolls) {
  const center = (targetVal === 25 || targetVal === 0)
    ? { x: 0, y: 0 }
    : targetCenter((targetMult === 3 ? 'T' : (targetMult === 2 ? 'D' : 'S')) + targetVal);

  const u1 = Math.max(1e-6, rolls[0]);
  const u2 = rolls[1];
  const rawMag = lvl.sigma * Math.sqrt(-2 * Math.log(u1));
  const mag = Math.min(rawMag, lvl.sigma * lvl.maxSpread);
  const angle = 2 * Math.PI * u2;

  return coordsToDart(center.x + mag * Math.cos(angle), center.y + mag * Math.sin(angle));
}

function pickCombatAim(bs, baseMult, lvl) {
  const malusNum = bs && bs.malusNum ? bs.malusNum : null;
  const safeHigh = [20, 19, 18, 17, 16, 15, 14].find((n) => n !== malusNum) || 20;
  const maxNormalDart = safeHigh * 3;
  const boostPotential = bs ? bs.num * baseMult * bs.mult : 0;
  const threshold = lvl.aimRing === 'S'
    ? safeHigh
    : (lvl.checkoutMax >= 150 ? maxNormalDart : 54);
  return {
    safeHigh,
    malusNum,
    maxNormalDart,
    aim: boostPotential >= threshold
      ? { val: bs.num, mult: baseMult }
      : { val: safeHigh, mult: baseMult }
  };
}

export function computeBotAction(game) {
  const p = game.players[game.activeIdx];
  const lvl = BOT_LEVELS[p.botDifficulty] || BOT_LEVELS.intermediaire;
  const rolls = getBotRolls(game, p);
  const baseMult = lvl.aimRing === 'T' ? 3 : 1;

  if (game.mode === '501' || game.mode === '301') {
    const left = Math.max(1, 3 - p.turnDarts.length);
    const co = p.score <= lvl.checkoutMax ? getCheckoutRoute(p.score, left, game.outMode) : null;
    let aim = { val: 20, mult: baseMult };

    if (co && co.length > 0) {
      aim = parseTokenTarget(co[0]);
    } else if (game.outMode === 'double' && p.score <= 60 && p.score > 40) {
      aim = { val: p.score - 40, mult: 1 };
    } else if (game.outMode === 'double' && p.score <= 40) {
      if (p.score % 2 === 0) aim = { val: p.score / 2, mult: 2 };
      else if (p.score > 32) aim = { val: p.score - 32, mult: 1 };
      else if (p.score > 16) aim = { val: p.score - 16, mult: 1 };
      else aim = { val: 1, mult: 1 };
    } else if (game.outMode === 'straight' && p.score <= 20) {
      aim = { val: p.score, mult: 1 };
    } else if (game.outMode === 'straight' && p.score <= 60) {
      aim = { val: 20, mult: 1 };
    } else if (p.score > 60 && rolls[4] < 0.22) {
      aim = { val: 19, mult: baseMult };
    }

    const shot = botAimAt(aim.val, aim.mult, lvl, rolls);
    return { mode: 'x01', val: shot.val, mult: shot.mult };
  }

  if (game.mode === 'cricket') {
    let target = CRICKET_TARGETS.find((t) => (p.marks[t] || 0) < 3);
    if (!target) {
      target = CRICKET_TARGETS.find((t) =>
        game.players.some((op, i) => i !== game.activeIdx && (op.marks[t] || 0) < 3)
      ) || 20;
    }
    const shot = botAimAt(target, target === 25 ? 2 : baseMult, lvl, rolls);
    if (CRICKET_TARGETS.includes(shot.val)) {
      return { mode: 'cricket', target: shot.val, mult: shot.mult };
    }
    return { mode: 'cricket', target: 0, mult: 1 };
  }

  if (game.mode === 'horloge') {
    const t = p.clockTarget;
    if (t === 21) {
      const shot = botAimAt(25, 2, lvl, rolls);
      return { mode: 'horloge', steps: shot.val === 25 ? shot.mult : 0 };
    }
    const aimMult = (game.horlogeFast && lvl.aimRing === 'T') ? 3 : 1;
    const shot = botAimAt(t, aimMult, lvl, rolls);
    return {
      mode: 'horloge',
      steps: shot.val === t ? (game.horlogeFast ? shot.mult : 1) : 0
    };
  }

  if (game.mode === 'custom') {
    const r = game.customRule;
    const bs = r.boostedSector && game.boostedSector ? game.boostedSector : null;
    const combat = pickCombatAim(bs, baseMult, lvl);
    const { malusNum, maxNormalDart } = combat;
    let aim = combat.aim;

    if (r.bullRuleMode === 'win' && game.bullChallenge && game.bullChallenge.pendingIdxs[0] === game.activeIdx) {
      aim = { val: 25, mult: 2 };
    } else {
      const other = game.players.find((_, i) => i !== game.activeIdx);
      const dartsLeft = r.dartsPerRound - p.roundDarts.length;
      if (other && other.roundDarts.length >= r.dartsPerRound && dartsLeft > 0) {
        const needed = other.roundScore - p.roundScore + 1;
        const maxDartPts = bs ? Math.max(maxNormalDart, bs.num * 3 * bs.mult) : maxNormalDart;
        if (needed > dartsLeft * maxDartPts && (r.bullRuleMode === 'win' || r.bullRuleMode === 'reset')) {
          aim = { val: 25, mult: 2 };
        } else if (needed > dartsLeft * maxNormalDart && bs && needed <= dartsLeft * maxDartPts) {
          aim = { val: bs.num, mult: 3 };
        } else if (needed > 0 && needed <= dartsLeft * maxNormalDart) {
          const route = getBeatScoreCheckout(needed, dartsLeft, malusNum);
          if (route && route.length > 0) aim = parseTokenTarget(route[0]);
        }
      } else if (r.bullRuleMode === 'win' && rolls[4] < lvl.bullChase) {
        aim = { val: 25, mult: 2 };
      }
    }

    const shot = botAimAt(aim.val, aim.mult, lvl, rolls);
    return { mode: 'custom', val: shot.val, mult: shot.mult };
  }

  if (game.mode === 'ko') {
    const bs = game.koBoostedSector && game.boostedSector ? game.boostedSector : null;
    const { aim } = pickCombatAim(bs, baseMult, lvl);
    const shot = botAimAt(aim.val, aim.mult, lvl, rolls);
    return { mode: 'ko', val: shot.val, mult: shot.mult };
  }

  if (game.mode === 'naval') {
    const opp = game.players[1 - game.activeIdx];
    const misses = new Set(p.revealedMisses || []);
    const sunk = new Set((opp.ships || []).filter((s) => s.hp <= 0).map((s) => s.sector));
    const discoveredAlive = (opp.ships || []).filter((s) => s.discovered && s.hp > 0);
    const knownAlive = discoveredAlive[0] || null;
    const activeClues = (p.clues || [])
      .filter((c) => !c.resolved)
      .map((c) => c.arcSectors.filter((n) => !misses.has(n) && !sunk.has(n)))
      .filter((pool) => pool.length > 0)
      .sort((a, b) => a.length - b.length);

    let aim;
    if (knownAlive) {
      // Sur bateau repéré à 2+ PV, les Bots T visent Triple (sinon Simple au centre du secteur).
      const wantMult = (knownAlive.hp >= 2 && lvl.aimRing === 'T') ? 3 : 1;
      aim = { val: knownAlive.sector, mult: wantMult };
    } else if (activeClues.length > 0) {
      const cluePool = activeClues[0];
      const chosen = cluePool[Math.floor(rolls[2] * cluePool.length)];
      const wantMult = (lvl.aimRing === 'T' && (lvl.checkoutMax >= 150 || rolls[3] < 0.35)) ? 3 : 1;
      aim = { val: chosen, mult: wantMult };
    } else {
      const knownOrScanned = discoveredAlive.length + sunk.size + activeClues.length;
      if (knownOrScanned < 3 && rolls[4] < lvl.bullChase) {
        aim = { val: 25, mult: 2 };
      } else {
        const pool = [];
        for (let n = 1; n <= 20; n++) {
          if (!misses.has(n) && !sunk.has(n)) pool.push(n);
        }
        const chosen = pool.length > 0 ? pool[Math.floor(rolls[2] * pool.length)] : 20;
        const wantMult = (lvl.checkoutMax >= 150 && rolls[3] < 0.4) ? 3 : 1;
        aim = { val: chosen, mult: wantMult };
      }
    }

    const shot = botAimAt(aim.val, aim.mult, lvl, rolls);
    return { mode: 'naval', val: shot.val, mult: shot.mult };
  }

  if (game.mode === 'decathlon') {
    const ch = getDecathlonChallengeById(game.decathlonChallengeId);
    const hint = ch && ch.botHint ? ch.botHint : { kind: 'maxScore', mult: baseMult };
    const darts = p.roundDarts || [];
    const curSum = darts.reduce((s, d) => s + d.pts, 0);
    const dartIdx = darts.length;
    let aim = { val: 20, mult: baseMult };

    if (hint.kind === 'cap' || hint.kind === 'closest') {
      const rem = hint.target - curSum;
      if (rem <= 0) {
        aim = { val: 1, mult: 1 };
      } else if (rem <= 20) {
        aim = { val: rem, mult: 1 };
      } else if (rem <= 40 && rem % 2 === 0 && lvl.aimRing === 'T') {
        aim = { val: rem / 2, mult: 2 };
      } else if (rem >= 55 && lvl.aimRing === 'T') {
        aim = { val: 20, mult: 3 };
      } else {
        const capVal = Math.min(20, Math.max(1, Math.floor(rem / Math.max(1, 3 - dartIdx))));
        aim = { val: capVal, mult: 1 };
      }
    } else if (hint.kind === 'sequence') {
      const v = hint.stepVals[dartIdx] || 20;
      const m = (hint.stepMults && hint.stepMults[dartIdx])
        ? (lvl.aimRing === 'T' ? hint.stepMults[dartIdx] : 1)
        : 1;
      aim = { val: v, mult: m };
    } else if (hint.kind === 'distinct') {
      const used = new Set(darts.map((d) => d.val));
      const pick = (hint.vals || [20, 19, 18]).find((v) => !used.has(v)) || 17;
      aim = { val: pick, mult: 1 };
    } else if (hint.kind === 'mirror') {
      const f1 = darts[0] && darts[0].val >= 1 && darts[0].val <= 20 ? darts[0].val : 20;
      aim = { val: dartIdx === 2 ? f1 : 20, mult: 1 };
    } else if (hint.kind === 'finishDouble') {
      aim = dartIdx === 2 ? { val: 20, mult: 2 } : { val: 20, mult: baseMult };
    } else if (hint.kind === 'target' || hint.kind === 'pool') {
      const pool = hint.vals || [20];
      const v = pool[Math.floor(rolls[2] * pool.length)] || pool[0];
      const wantM = hint.mult !== undefined ? (hint.mult === 3 ? baseMult : hint.mult) : baseMult;
      aim = { val: v, mult: v === 25 ? 2 : wantM };
    } else {
      aim = { val: 20, mult: baseMult };
    }

    const shot = botAimAt(aim.val, aim.mult, lvl, rolls);
    return { mode: 'decathlon', val: shot.val, mult: shot.mult };
  }

  return null;
}
