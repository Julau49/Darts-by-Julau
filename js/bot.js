/* =====================================================================
   IA DU BOT (DISPERSION GAUSSIENNE RÉELLE + CACHE ANTI-TRICHE)
===================================================================== */
import { BOT_LEVELS, CRICKET_TARGETS, BOARD_ORDER } from './constants.js';
import { polar, targetCenter, coordsToDart } from './boardGeometry.js';
import { getCheckoutRoute, getBeatScoreCheckout, parseTokenTarget } from './checkout.js';
import { getMalusNums, getMaxNormalDart } from './games/custom/engine.js';
import { getDecathlonChallengeById, getDartColor } from './games/decathlon.js';
import { getCurrentMinigolfHole, canValidateMinigolfNow } from './games/minigolf.js';
import { getCurrentBowlingFrameCfg } from './games/bowling.js';

export function getBotRolls(game, p) {
  if (!game.botShotCache) game.botShotCache = {};
  const idx = typeof game.activeIdx === 'number' ? game.activeIdx : 0;
  const key = `${game.legNumber}_${idx}_${p.totalDarts}`;
  if (!Array.isArray(game.botShotCache[key])) {
    game.botShotCache[key] = [
      Math.random(),
      Math.random(),
      Math.random(),
      Math.random(),
      Math.random(),
      Math.random(),
      Math.random()
    ];
  }
  return game.botShotCache[key];
}

function countTurnTriples(p) {
  const list = (Array.isArray(p.turnDarts) && p.turnDarts.length > 0)
    ? p.turnDarts
    : (Array.isArray(p.roundDarts) ? p.roundDarts : []);
  let cnt = 0;
  for (let i = 0; i < list.length; i++) {
    const d = list[i];
    if (!d) continue;
    if (d.mult === 3 || (typeof d.label === 'string' && /^💀?T\d+/.test(d.label))) cnt++;
  }
  return cnt;
}

export function botAimAt(targetVal, targetMult, lvl, rolls, sigmaScale = 1, prevTriples = 0) {
  let center;
  if (targetVal === 25 || targetVal === 0) {
    center = { x: 0, y: 0 };
  } else if (targetMult === 1) {
    // Vise le large lit simple plutôt que le bord proche du triple (évite les triples accidentels en série)
    const idx = BOARD_ORDER.indexOf(targetVal);
    center = polar(lvl.singleRadius || 134, idx >= 0 ? idx * 18 : 0);
  } else {
    center = targetCenter((targetMult === 3 ? 'T' : 'D') + targetVal);
  }

  const sigma = lvl.sigma * sigmaScale;
  const u1 = Math.max(1e-6, rolls[0]);
  const u2 = rolls[1];
  const rawMag = sigma * Math.sqrt(-2 * Math.log(u1));
  const mag = Math.min(rawMag, sigma * lvl.maxSpread);
  const angle = 2 * Math.PI * u2;

  const shot = coordsToDart(center.x + mag * Math.cos(angle), center.y + mag * Math.sin(angle));
  if (shot.mult === 3 && Array.isArray(lvl.tripleKeep)) {
    const keepProb = lvl.tripleKeep[Math.min(prevTriples, lvl.tripleKeep.length - 1)] ?? 1;
    if ((rolls[3] ?? 0.5) >= keepProb) {
      return { val: shot.val, mult: 1, pts: shot.val };
    }
  }
  return shot;
}

function pickCombatAim(bs, baseMult, lvl, rolls) {
  const malusNums = getMalusNums(bs);
  const malusSet = new Set(malusNums);
  const aware = (rolls[5] ?? 0.5) < (lvl.combatAwareness ?? 1);
  const safeHigh = aware
    ? ([20, 19, 18, 17, 16, 15, 14].find((n) => !malusSet.has(n)) || 20)
    : 20;
  const maxNormalDart = aware ? getMaxNormalDart(malusNums) : safeHigh * 3;
  const boostPotential = bs ? bs.num * baseMult * bs.mult : 0;
  const threshold = lvl.aimRing === 'S'
    ? (lvl.checkoutMax >= 60 ? safeHigh : Math.max(16, safeHigh + 1))
    : Math.max(safeHigh * 3, 48);
  const riskRoll = rolls[6] ?? 0.5;
  const takesBonus = aware && boostPotential >= threshold && (
    lvl.checkoutMax >= 150
      ? true
      : (lvl.checkoutMax >= 60 ? riskRoll < 0.55 : riskRoll < 0.25)
  );
  return {
    safeHigh,
    malusNums,
    malusSet,
    maxNormalDart,
    aim: takesBonus
      ? { val: bs.num, mult: baseMult }
      : { val: safeHigh, mult: baseMult }
  };
}

export function computeBotAction(game) {
  const p = game.players[game.activeIdx];
  const lvl = BOT_LEVELS[p.botDifficulty] || BOT_LEVELS.intermediaire;
  const rolls = getBotRolls(game, p);
  const baseMult = lvl.aimRing === 'T' ? 3 : 1;
  const multiScale = lvl.multiTargetSigmaMult || 1;
  const prevTriples = countTurnTriples(p);

  if (game.mode === '501' || game.mode === '301') {
    const left = Math.max(1, 3 - p.turnDarts.length);
    const co = p.score <= lvl.checkoutMax ? getCheckoutRoute(p.score, left, game.outMode) : null;
    let aim = { val: 20, mult: baseMult };

    if (co && co.length > 0) {
      aim = parseTokenTarget(co[0]);
      // En niveau intermédiaire, on prépare 18 -> D16 à 50 s'il reste au moins 2 flèches
      if (lvl.checkoutMax <= 60 && p.score === 50 && left >= 2 && game.outMode === 'double') {
        aim = { val: 18, mult: 1 };
      }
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
    } else if (p.score > 60 && rolls[4] < (lvl.cover19Prob ?? 0.12)) {
      aim = { val: 19, mult: baseMult };
    }

    const shot = botAimAt(aim.val, aim.mult, lvl, rolls, 1, prevTriples);
    return { mode: 'x01', val: shot.val, mult: shot.mult };
  }

  if (game.mode === 'cricket') {
    const opponents = game.players.filter((_, i) => i !== game.activeIdx);
    const scoreTargets = CRICKET_TARGETS.filter(
      (t) => (p.marks[t] || 0) >= 3 && opponents.some((op) => (op.marks[t] || 0) < 3)
    );
    const isCutthroat = game.cricketVariant === 'cutthroat';
    const trailingClassic = !isCutthroat && opponents.some((op) => (op.score || 0) > (p.score || 0));
    const oppAlmostDoneCutthroat = isCutthroat && opponents.some((op) => {
      const openCount = CRICKET_TARGETS.filter((t) => (op.marks[t] || 0) < 3).length;
      return openCount >= 1 && openCount <= 2;
    });
    let target;
    if (scoreTargets.length > 0 && (trailingClassic || oppAlmostDoneCutthroat)) {
      target = scoreTargets[0];
    } else {
      target = CRICKET_TARGETS.find((t) => (p.marks[t] || 0) < 3);
      if (!target) {
        target = scoreTargets[0] || 20;
      }
    }
    const shot = botAimAt(target, target === 25 ? 2 : baseMult, lvl, rolls, multiScale, prevTriples);
    if (CRICKET_TARGETS.includes(shot.val)) {
      return { mode: 'cricket', target: shot.val, mult: shot.mult };
    }
    return { mode: 'cricket', target: 0, mult: 1 };
  }

  if (game.mode === 'horloge') {
    const t = p.clockTarget;
    if (t === 21) {
      const shot = botAimAt(25, 2, lvl, rolls, multiScale, prevTriples);
      return { mode: 'horloge', steps: shot.val === 25 ? shot.mult : 0 };
    }
    const aimMult = (game.horlogeFast && lvl.aimRing === 'T') ? 3 : 1;
    const shot = botAimAt(t, aimMult, lvl, rolls, multiScale, prevTriples);
    return {
      mode: 'horloge',
      steps: shot.val === t ? (game.horlogeFast ? shot.mult : 1) : 0
    };
  }

  if (game.mode === 'custom') {
    const r = game.customRule;
    const bs = r.boostedSector && game.boostedSector ? game.boostedSector : null;
    const combat = pickCombatAim(bs, baseMult, lvl, rolls);
    const { malusNums, malusSet, maxNormalDart } = combat;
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
        } else if (lvl.checkoutMax >= 150) {
          if (needed > dartsLeft * maxNormalDart && bs && needed <= dartsLeft * maxDartPts) {
            aim = { val: bs.num, mult: 3 };
          } else if (needed > 0 && needed <= dartsLeft * maxNormalDart) {
            const route = getBeatScoreCheckout(needed, dartsLeft, malusNums);
            if (route && route.length > 0) aim = parseTokenTarget(route[0]);
          }
        } else if (
          dartsLeft === 1
          && needed > 0
          && needed <= 20
          && !malusSet.has(needed)
          && (rolls[6] ?? 0.5) < (lvl.combatAwareness ?? 0.5)
        ) {
          aim = { val: needed, mult: 1 };
        }
      } else if (r.bullRuleMode === 'win' && rolls[4] < lvl.bullChase) {
        aim = { val: 25, mult: 2 };
      }
    }

    const shot = botAimAt(aim.val, aim.mult, lvl, rolls, 1, prevTriples);
    return { mode: 'custom', val: shot.val, mult: shot.mult };
  }

  if (game.mode === 'ko') {
    const bs = game.koBoostedSector && game.boostedSector ? game.boostedSector : null;
    const { aim } = pickCombatAim(bs, baseMult, lvl, rolls);
    const shot = botAimAt(aim.val, aim.mult, lvl, rolls, 1, prevTriples);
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
      // Sur bateau repéré à 2+ PV, seul le Bot Expert vise le Triple (les autres restent en Simple).
      const wantMult = (knownAlive.hp >= 2 && lvl.aimRing === 'T') ? 3 : 1;
      aim = { val: knownAlive.sector, mult: wantMult };
    } else if (activeClues.length > 0) {
      const cluePool = activeClues[0];
      const chosen = cluePool[Math.floor(rolls[2] * cluePool.length)];
      const wantMult = (lvl.checkoutMax >= 150 && cluePool.length <= 3 && rolls[3] < 0.35) ? 3 : 1;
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
        aim = { val: chosen, mult: 1 };
      }
    }

    const shot = botAimAt(aim.val, aim.mult, lvl, rolls, multiScale, prevTriples);
    return { mode: 'naval', val: shot.val, mult: shot.mult };
  }

  if (game.mode === 'decathlon') {
    const ch = getDecathlonChallengeById(game.decathlonChallengeId);
    const hint = ch && ch.botHint ? ch.botHint : { kind: 'maxScore', mult: baseMult };
    const darts = p.roundDarts || [];
    const curSum = darts.reduce((s, d) => s + d.pts, 0);
    const dartIdx = darts.length;
    let aim = { val: 20, mult: baseMult };

    if (dartIdx === 2 && ch && (
      ch.title === 'Total Pair Max'
      || ch.title === 'Total Impair Max'
      || ch.title === 'Multiple de 5 Max'
      || ch.title === 'Multiple de 10 Max'
    )) {
      if (ch.title === 'Total Pair Max') {
        aim = curSum % 2 === 1 ? { val: 19, mult: 1 } : { val: 20, mult: baseMult };
      } else if (ch.title === 'Total Impair Max') {
        aim = curSum % 2 === 0 ? { val: 19, mult: baseMult } : { val: 20, mult: baseMult };
      } else if (ch.title === 'Multiple de 5 Max') {
        const rem5 = (5 - (curSum % 5)) % 5;
        aim = rem5 === 0 ? { val: 20, mult: baseMult } : { val: 15 + rem5, mult: 1 };
      } else {
        const rem10 = (10 - (curSum % 10)) % 10;
        aim = rem10 === 0 ? { val: 20, mult: baseMult } : { val: 10 + rem10, mult: 1 };
      }
    } else if (hint.kind === 'cap' || hint.kind === 'closest') {
      const rem = hint.target - curSum;
      const dartsLeft = Math.max(1, 3 - dartIdx);
      const isCap = hint.kind === 'cap';
      if (rem <= 0) {
        aim = { val: 1, mult: 1 };
      } else if (rem <= 20) {
        const safeV = (isCap && dartsLeft > 1 && rem > 3) ? Math.max(1, rem - 3) : rem;
        aim = { val: safeV, mult: 1 };
      } else if (rem <= dartsLeft * 20) {
        const capVal = Math.min(20, Math.max(1, Math.floor(rem / dartsLeft)));
        aim = { val: capVal, mult: 1 };
      } else if (rem <= 40 && rem % 2 === 0 && lvl.aimRing === 'T' && dartsLeft === 1) {
        aim = { val: rem / 2, mult: 2 };
      } else if (rem >= (isCap ? 65 : 55) && lvl.aimRing === 'T') {
        aim = { val: 20, mult: 3 };
      } else {
        aim = { val: 20, mult: 1 };
      }
    } else if (hint.kind === 'sequence') {
      let v = hint.stepVals[dartIdx] || 20;
      if (hint.seqDir === 'desc' && dartIdx > 0 && darts[dartIdx - 1].val > 0) {
        const prev = darts[dartIdx - 1].val;
        v = Math.min(v, Math.max(1, prev - (dartIdx === 1 ? 5 : 3)));
      } else if (hint.seqDir === 'asc' && dartIdx > 0 && darts[dartIdx - 1].val > 0) {
        const prev = darts[dartIdx - 1].val;
        v = (dartIdx === 2 && prev >= 20) ? 25 : Math.max(v, Math.min(20, prev + (dartIdx === 1 ? 5 : 3)));
      } else if (hint.seqDir === 'sandwich' && dartIdx === 2 && darts[0].val > 0 && darts[1].val > 0) {
        if (darts[1].val > darts[0].val) {
          v = darts[1].val >= 20 ? 25 : Math.min(20, darts[1].val + 3);
        } else {
          v = Math.max(1, darts[1].val - 3);
        }
      } else if (hint.seqDir === 'span' && dartIdx > 0) {
        const vals = darts.filter((d) => d.val >= 1 && d.val <= 20).map((d) => d.val);
        if (vals.length > 0) {
          const minV = Math.min(...vals);
          const maxV = Math.max(...vals);
          v = (maxV - 1 >= 20 - minV) ? 1 : 20;
        }
      }
      const m = v === 25
        ? 1
        : ((hint.stepMults && hint.stepMults[dartIdx])
          ? (lvl.aimRing === 'T' ? hint.stepMults[dartIdx] : 1)
          : 1);
      aim = { val: v, mult: m };
    } else if (hint.kind === 'distinct') {
      const used = new Set(darts.map((d) => d.val));
      const pick = (hint.vals || [20, 19, 18]).find((v) => !used.has(v)) || 17;
      aim = { val: pick, mult: 1 };
    } else if (hint.kind === 'mirror') {
      const f1 = darts[0] && ((darts[0].val >= 1 && darts[0].val <= 20) || darts[0].val === 25) ? darts[0].val : 20;
      aim = { val: dartIdx === 2 ? f1 : 20, mult: 1 };
    } else if (hint.kind === 'finishDouble') {
      aim = dartIdx === 2 ? { val: 20, mult: 2 } : { val: 20, mult: baseMult };
    } else if (hint.kind === 'startDouble') {
      aim = dartIdx === 0 ? { val: 20, mult: 2 } : { val: 20, mult: baseMult };
    } else if (hint.kind === 'escalierMult') {
      aim = { val: 20, mult: Math.min(3, dartIdx + 1) };
    } else if (hint.kind === 'bullPlus') {
      const hasBull = darts.some((d) => d.val === 25);
      aim = !hasBull ? { val: 25, mult: lvl.aimRing === 'T' ? 2 : 1 } : { val: 20, mult: baseMult };
    } else if (hint.kind === 'comboDT') {
      const hasT = darts.some((d) => d.mult === 3);
      const hasD = darts.some((d) => d.mult === 2);
      if (!hasT) aim = { val: 20, mult: 3 };
      else if (!hasD) aim = { val: 20, mult: 2 };
      else aim = { val: 20, mult: baseMult };
    } else if (hint.kind === 'addition') {
      if (dartIdx < 2) {
        aim = { val: 10, mult: 1 };
      } else if (curSum === 25) {
        aim = { val: 25, mult: 1 };
      } else if (curSum === 50) {
        aim = { val: 25, mult: 2 };
      } else if (curSum >= 1 && curSum <= 20) {
        aim = { val: curSum, mult: 1 };
      } else if (curSum > 20 && curSum <= 40 && curSum % 2 === 0) {
        aim = { val: curSum / 2, mult: 2 };
      } else if (curSum > 20 && curSum <= 60 && curSum % 3 === 0) {
        aim = { val: curSum / 3, mult: 3 };
      } else {
        aim = { val: 20, mult: 1 };
      }
    } else if (hint.kind === 'opposite') {
      const firstValid = darts.find((d) => d.val >= 1 && d.val <= 20);
      if (firstValid && dartIdx >= 1) {
        const oppIdx = (BOARD_ORDER.indexOf(firstValid.val) + 10) % 20;
        const oppVal = oppIdx >= 0 ? BOARD_ORDER[oppIdx] : 3;
        const alreadyHitOpp = darts.some((d) => d.val === oppVal);
        aim = alreadyHitOpp ? { val: 20, mult: baseMult } : { val: oppVal, mult: baseMult };
      } else {
        aim = { val: 20, mult: baseMult };
      }
    } else if (hint.kind === 'grandPetit') {
      aim = dartIdx < 2 ? { val: 20, mult: baseMult } : { val: 1, mult: 1 };
    } else if (hint.kind === 'avare') {
      const ref = darts[0] && darts[0].val > 0 ? darts[0].val : 20;
      aim = dartIdx === 0 ? { val: 20, mult: baseMult } : { val: ref, mult: ref === 25 ? (lvl.aimRing === 'T' ? 2 : 1) : baseMult };
    } else if (hint.kind === 'doubleur') {
      if (dartIdx === 0) {
        aim = { val: 10, mult: 1 };
      } else if (dartIdx === 1 && darts[0] && darts[0].pts > 0) {
        const need = darts[0].pts * 2;
        if (need === 25) aim = { val: 25, mult: 1 };
        else if (need === 50) aim = { val: 25, mult: 2 };
        else if (need >= 1 && need <= 20) aim = { val: need, mult: 1 };
        else if (need <= 40 && need % 2 === 0) aim = { val: need / 2, mult: 2 };
        else if (need <= 60 && need % 3 === 0) aim = { val: need / 3, mult: 3 };
        else aim = { val: 20, mult: 1 };
      } else {
        aim = { val: 20, mult: 1 };
      }
    } else if (hint.kind === 'multiple3') {
      if (dartIdx === 2) {
        const rem3 = (3 - (curSum % 3)) % 3;
        aim = rem3 === 0 ? { val: 18, mult: baseMult } : { val: 15 + rem3, mult: 1 };
      } else {
        aim = { val: 18, mult: baseMult };
      }
    } else if (hint.kind === 'multiple7') {
      if (dartIdx === 2) {
        const rem7 = (7 - (curSum % 7)) % 7;
        aim = rem7 === 0 ? { val: 14, mult: baseMult } : { val: 7 + rem7, mult: 1 };
      } else {
        aim = { val: 20, mult: baseMult };
      }
    } else if (hint.kind === 'sameRing') {
      const wantM = (darts[0] && darts[0].val > 0) ? darts[0].mult : 1;
      aim = { val: 20, mult: wantM };
    } else if (hint.kind === 'sameParity') {
      const wantOdd = (darts[0] && darts[0].val >= 1 && darts[0].val <= 20) ? (darts[0].val % 2 === 1) : false;
      aim = { val: wantOdd ? 19 : 20, mult: 1 };
    } else if (hint.kind === 'neighbors2') {
      const fv = darts.find((d) => d.val >= 1 && d.val <= 20);
      if (fv && dartIdx >= 1) {
        const bi = BOARD_ORDER.indexOf(fv.val);
        aim = { val: BOARD_ORDER[(bi + 1) % 20], mult: 1 };
      } else {
        aim = { val: 20, mult: 1 };
      }
    } else if (hint.kind === 'neighbors3') {
      const trio = [5, 20, 1];
      aim = { val: trio[dartIdx] || 20, mult: 1 };
    } else if (hint.kind === 'triangle') {
      const tri = [20, 10, 8];
      aim = { val: tri[dartIdx] || 20, mult: 1 };
    } else if (hint.kind === 'consec2') {
      const firstVal = darts.find((d) => d.val >= 1 && d.val <= 20)?.val;
      if (dartIdx >= 1 && firstVal) {
        const neigh = firstVal >= 20 ? 19 : (firstVal <= 1 ? 2 : firstVal + 1);
        aim = { val: neigh, mult: 1 };
      } else {
        aim = { val: 20, mult: 1 };
      }
    } else if (hint.kind === 'consec3') {
      const seq = [18, 19, 20];
      aim = { val: seq[dartIdx] || 20, mult: 1 };
    } else if (hint.kind === 'exactDiff10') {
      const fv = darts.find((d) => d.val >= 1 && d.val <= 20);
      if (fv && dartIdx >= 1) {
        aim = { val: fv.val > 10 ? fv.val - 10 : fv.val + 10, mult: 1 };
      } else {
        aim = { val: 20, mult: 1 };
      }
    } else if (hint.kind === 'samePtsPair' || hint.kind === 'samePtsTrio') {
      const refPts = darts[0] && darts[0].pts > 0 ? darts[0].pts : 20;
      if (refPts === 25) aim = { val: 25, mult: 1 };
      else if (refPts === 50) aim = { val: 25, mult: 2 };
      else if (refPts >= 1 && refPts <= 20) aim = { val: refPts, mult: 1 };
      else if (refPts <= 40 && refPts % 2 === 0) aim = { val: refPts / 2, mult: 2 };
      else if (refPts <= 60 && refPts % 3 === 0) aim = { val: refPts / 3, mult: 3 };
      else aim = { val: 20, mult: 1 };
    } else if (hint.kind === 'colorMix') {
      const hasBlack = darts.some((d) => getDartColor(d) === 'black');
      const hasWhite = darts.some((d) => getDartColor(d) === 'white');
      if (!hasBlack && hasWhite) aim = { val: 20, mult: 1 };
      else if (!hasWhite && hasBlack) aim = { val: 19, mult: 1 };
      else aim = { val: dartIdx === 1 ? 19 : 20, mult: 1 };
    } else if (hint.kind === 'redGreen') {
      const hasRed = darts.some((d) => getDartColor(d) === 'red');
      const hasGreen = darts.some((d) => getDartColor(d) === 'green');
      const mTarget = lvl.aimRing === 'T' ? 3 : 2;
      if (!hasRed && hasGreen) aim = { val: 20, mult: mTarget };
      else if (!hasGreen && hasRed) aim = { val: 19, mult: mTarget };
      else aim = { val: dartIdx === 1 ? 19 : 20, mult: mTarget };
    } else if (hint.kind === 'threeColors') {
      const usedCols = new Set(darts.map((d) => getDartColor(d)).filter((c) => c !== 'miss'));
      if (!usedCols.has('black')) aim = { val: 20, mult: 1 };
      else if (!usedCols.has('white')) aim = { val: 19, mult: 1 };
      else if (!usedCols.has('red') && !usedCols.has('green')) aim = { val: 25, mult: 1 };
      else if (!usedCols.has('red')) aim = { val: 20, mult: 2 };
      else if (!usedCols.has('green')) aim = { val: 19, mult: 2 };
      else aim = { val: 20, mult: 1 };
    } else if (hint.kind === 'finishBull') {
      aim = dartIdx === 2 ? { val: 25, mult: lvl.aimRing === 'T' ? 2 : 1 } : { val: 20, mult: baseMult };
    } else if (hint.kind === 'quitteDouble') {
      aim = dartIdx === 2
        ? { val: 20, mult: lvl.aimRing === 'T' ? 3 : 1 }
        : { val: 20, mult: baseMult };
    } else if (hint.kind === 'noTriples') {
      aim = { val: 20, mult: Math.min(2, baseMult) };
    } else if (hint.kind === 'simplesOnly') {
      aim = { val: 20, mult: 1 };
    } else if (hint.kind === 'tripleReq') {
      const hasT = darts.some((d) => d.mult === 3);
      aim = !hasT ? { val: 20, mult: 3 } : { val: 20, mult: baseMult };
    } else if (hint.kind === 'doubleOrBullReq') {
      const hasDB = darts.some((d) => d.mult === 2 || d.val === 25);
      aim = !hasDB ? { val: 20, mult: 2 } : { val: 20, mult: baseMult };
    } else if (hint.kind === 'avoidRed') {
      aim = { val: 20, mult: 1 };
    } else if (hint.kind === 'avoidGreen') {
      aim = { val: 19, mult: 1 };
    } else if (hint.kind === 'avoid20Boost5_1') {
      aim = { val: rolls[2] < 0.7 ? 5 : 1, mult: baseMult };
    } else if (hint.kind === 'maxPerDart20') {
      aim = { val: 20, mult: 1 };
    } else if (hint.kind === 'avoid1') {
      aim = { val: 20, mult: baseMult };
    } else if (hint.kind === 'noDupSector') {
      const used = new Set(darts.map((d) => d.val));
      const pick = [20, 19, 18, 17].find((v) => !used.has(v)) || 16;
      aim = { val: pick, mult: baseMult };
    } else if (hint.kind === 'under50Double') {
      if (dartIdx === 0) aim = { val: 20, mult: 1 };
      else if (dartIdx === 1) aim = { val: 10, mult: 1 };
      else {
        const rem = Math.max(1, Math.min(20, 46 - curSum));
        aim = { val: rem, mult: 1 };
      }
    } else if (hint.kind === 'risingF3') {
      if (dartIdx === 0) aim = { val: 10, mult: 1 };
      else if (dartIdx === 1) aim = { val: 18, mult: 1 };
      else aim = { val: 20, mult: baseMult };
    } else if (hint.kind === 'jackpot10') {
      aim = rolls[2] < 0.5 ? { val: 10, mult: 1 } : { val: 5, mult: 2 };
    } else if (hint.kind === 'inverted') {
      aim = { val: 1, mult: lvl.aimRing === 'T' ? 3 : 1 };
    } else if (hint.kind === 'sumNoMult') {
      aim = { val: 20, mult: 1 };
    } else if (hint.kind === 'basculeHBH') {
      aim = { val: dartIdx === 1 ? 19 : 20, mult: 1 };
    } else if (hint.kind === 'basculeGDG') {
      aim = { val: dartIdx === 1 ? 18 : 19, mult: 1 };
    } else if (hint.kind === 'onlyBlack') {
      aim = { val: [20, 18, 14, 13, 12][dartIdx % 5], mult: 1 };
    } else if (hint.kind === 'onlyWhite') {
      aim = { val: [19, 17, 16, 15, 11][dartIdx % 5], mult: 1 };
    } else if (hint.kind === 'altBlackWhite') {
      aim = { val: dartIdx === 1 ? 19 : 20, mult: 1 };
    } else if (hint.kind === 'allRedOrGreen') {
      const firstCol = darts[0] ? getDartColor(darts[0]) : 'red';
      const isGreen = firstCol === 'green';
      aim = { val: isGreen ? 19 : 20, mult: lvl.aimRing === 'T' ? 3 : 2 };
    } else if (hint.kind === 'samePieFamily') {
      const isWhite = darts[0] && [1, 4, 5, 6, 9, 11, 15, 16, 17, 19].includes(darts[0].val);
      aim = { val: isWhite ? 19 : 20, mult: baseMult };
    } else if (hint.kind === 'oppQuarters') {
      aim = { val: dartIdx === 1 ? 19 : 1, mult: 1 };
    } else if (hint.kind === 'threeQuarters') {
      aim = { val: [1, 15, 19][dartIdx] || 14, mult: 1 };
    } else if (hint.kind === 'trioSDT') {
      const mults = new Set(darts.map((d) => d.mult));
      if (!mults.has(1)) aim = { val: 20, mult: 1 };
      else if (!mults.has(2)) aim = { val: 20, mult: 2 };
      else aim = { val: 20, mult: 3 };
    } else if (hint.kind === 'mountain') {
      aim = { val: dartIdx === 1 ? 20 : 5, mult: 1 };
    } else if (hint.kind === 'valley') {
      aim = { val: dartIdx === 1 ? 3 : 20, mult: 1 };
    } else if (hint.kind === 'exactSet') {
      if (dartIdx === 0) {
        aim = { val: 20, mult: 1 };
      } else if (dartIdx === 1) {
        const goal = curSum >= 40 ? 75 : 50;
        aim = { val: Math.max(1, Math.min(20, goal - curSum - 10)), mult: 1 };
      } else {
        const targets = [25, 50, 75];
        let picked = null;
        for (const t of targets) {
          const rem = t - curSum;
          if (rem === 25) { picked = { val: 25, mult: 1 }; break; }
          if (rem === 50) { picked = { val: 25, mult: 2 }; break; }
          if (rem >= 1 && rem <= 20) { picked = { val: rem, mult: 1 }; break; }
          if (rem > 20 && rem <= 40 && rem % 2 === 0) { picked = { val: rem / 2, mult: 2 }; break; }
          if (rem > 20 && rem <= 60 && rem % 3 === 0) { picked = { val: rem / 3, mult: 3 }; break; }
        }
        if (picked) aim = picked;
        else if (curSum >= 75) aim = { val: 1, mult: 1 };
        else aim = { val: Math.max(1, Math.min(20, 75 - curSum)), mult: 1 };
      }
    } else if (hint.kind === 'endsWith5') {
      if (dartIdx === 2) {
        const rem = (5 - (curSum % 10) + 10) % 10;
        aim = rem === 0 ? { val: 20, mult: baseMult } : { val: rem + 10, mult: 1 };
      } else {
        aim = { val: 20, mult: baseMult };
      }
    } else if (hint.kind === 'endsWith1') {
      if (dartIdx === 2) {
        const rem = (1 - (curSum % 10) + 10) % 10;
        aim = rem === 0 ? { val: 20, mult: baseMult } : { val: rem + 10, mult: 1 };
      } else {
        aim = { val: 20, mult: baseMult };
      }
    } else if (hint.kind === 'maxMinusMin') {
      aim = dartIdx === 0 ? { val: 20, mult: lvl.aimRing === 'T' ? 3 : 1 } : { val: 1, mult: 1 };
    } else if (hint.kind === 'target' || hint.kind === 'pool') {
      const pool = hint.vals || [20];
      const v = pool[Math.floor(rolls[2] * pool.length)] || pool[0];
      const wantM = hint.mult !== undefined ? (hint.mult === 3 ? baseMult : hint.mult) : baseMult;
      aim = { val: v, mult: v === 25 ? 2 : wantM };
    } else {
      aim = { val: 20, mult: baseMult };
    }

    const shot = botAimAt(aim.val, aim.mult, lvl, rolls, 1, prevTriples);
    return { mode: 'decathlon', val: shot.val, mult: shot.mult };
  }

  if (game.mode === 'minigolf') {
    const hole = getCurrentMinigolfHole(game);
    if (!hole) return null;
    const obsType = hole.obstacle ? hole.obstacle.type : null;
    const darts = p.mgCurrentDarts || [];
    const waterPen = Number(p.mgWaterPenalties || 0);
    const isSand = obsType === 'sand';
    const isTunnel = obsType === 'tunnel';
    const isRamp = obsType === 'ramp';
    const isWater = obsType === 'water';

    // 1. Décision "Stop ou Encore" après 1re ou 2e fléchette (sauf Sable)
    if (darts.length > 0 && darts.length < 3 && !isSand && canValidateMinigolfNow(game)) {
      const lastBase = darts[darts.length - 1].baseScore;
      const oppBest = game.players
        .filter((_, i) => i !== game.activeIdx && _.mgHoles && _.mgHoles[game.mgHoleIdx])
        .reduce((mn, pl) => Math.min(mn, pl.mgHoles[game.mgHoleIdx].total), 99);
      const curTotal = lastBase + waterPen;
      const mustBeatOne = game.minigolfScoring === 'skins' && oppBest === 1 && waterPen === 0;

      if (curTotal <= 2 && !mustBeatOne) {
        return { mode: 'minigolf', validate: true };
      }
      if (curTotal === 3 && !mustBeatOne) {
        const stopChance = lvl.checkoutMax <= 40
          ? 0.85
          : (lvl.checkoutMax <= 60 ? (isWater || darts.length === 2 ? 0.8 : 0.55) : (isWater && darts.length === 2 ? 0.72 : 0.28));
        if (rolls[6] < stopChance || (game.minigolfScoring === 'skins' && curTotal < oppBest)) {
          return { mode: 'minigolf', validate: true };
        }
      }
    }

    // 2. Choix de visée sur la cible réelle en mm
    const target = hole.targetNum;
    const tIdx = BOARD_ORDER.indexOf(target);
    const deg = tIdx >= 0 ? tIdx * 18 : 0;
    let center;

    if (isRamp && (lvl.checkoutMax >= 60 || rolls[4] < 0.45)) {
      center = { x: 0, y: 0 };
    } else if (isTunnel) {
      if (lvl.aimRing === 'T') center = polar(103.0, deg);
      else center = polar(58.0, deg);
    } else if (lvl.checkoutMax >= 150) {
      const tryDbl = darts.length === 2 || rolls[5] < 0.45;
      center = polar(tryDbl ? 166.0 : 103.0, deg);
    } else if (lvl.checkoutMax >= 60) {
      center = polar(rolls[5] < 0.4 ? 103.0 : 72.0, deg);
    } else {
      center = polar(lvl.singleRadius || 128, deg);
    }

    const sigma = lvl.sigma * (multiScale * 0.92);
    const u1 = Math.max(1e-6, rolls[0]);
    const u2 = rolls[1];
    const mag = Math.min(sigma * Math.sqrt(-2 * Math.log(u1)), sigma * lvl.maxSpread);
    const angle = 2 * Math.PI * u2;
    const lx = center.x + mag * Math.cos(angle);
    const ly = center.y + mag * Math.sin(angle);
    const lr = Math.hypot(lx, ly);

    let shotType = 'miss';
    if (lr <= 15.9) {
      shotType = isRamp ? 'ramp' : 'miss';
    } else if (lr <= 170) {
      let lDeg = (Math.atan2(ly, lx) * 180 / Math.PI) + 90;
      if (lDeg < 0) lDeg += 360;
      const hitSec = BOARD_ORDER[Math.floor(((lDeg + 9) % 360) / 18)];
      if (hitSec === target) {
        if (lr >= 162 && lr <= 170) shotType = 'double';
        else if (lr >= 99 && lr <= 107) shotType = 'triple';
        else if (lr < 99) shotType = 'inner';
        else shotType = 'outer';
      } else if (isWater && hole.obstacle.waterSectors.includes(hitSec)) {
        shotType = 'water';
      }
    }

    return { mode: 'minigolf', shotType };
  }

  if (game.mode === 'bowling') {
    const cfg = getCurrentBowlingFrameCfg(game);
    if (!cfg) return null;
    const remPins = Array.isArray(p.bwStandingPins) ? p.bwStandingPins.filter(Boolean).length : 10;
    const target = cfg.targetNum;
    const tIdx = BOARD_ORDER.indexOf(target);
    const deg = tIdx >= 0 ? tIdx * 18 : 0;

    let center;
    if (lvl.checkoutMax >= 150) {
      // Expert : vise Triple (Strike 10) sur rack frais ou 7-10 quilles restantes, sinon Petit Simple (70 mm) pour garantir le Spare <= 6
      if (remPins <= 6) center = polar(70.0, deg);
      else center = polar(103.0, deg);
    } else if (lvl.checkoutMax >= 60) {
      // Intermédiaire : vise Triple occasionnellement (40%) sur 1re boule sinon Petit Simple ; sur Spare > 6 tente le Triple sans risque de rigole
      if (remPins === 10) {
        center = polar(rolls[5] < 0.40 ? 103.0 : 72.0, deg);
      } else if (remPins > 6) {
        center = polar(103.0, deg);
      } else {
        center = polar(72.0, deg);
      }
    } else {
      // Novice : vise le large lit simple
      center = polar(lvl.singleRadius || 128, deg);
    }

    const sigma = lvl.sigma * (multiScale * 0.94);
    const u1 = Math.max(1e-6, rolls[0]);
    const u2 = rolls[1];
    const mag = Math.min(sigma * Math.sqrt(-2 * Math.log(u1)), sigma * lvl.maxSpread);
    const angle = 2 * Math.PI * u2;
    const lx = center.x + mag * Math.cos(angle);
    const ly = center.y + mag * Math.sin(angle);
    const lr = Math.hypot(lx, ly);

    let shotType = 'gutter';
    if (lr <= 6.35) {
      shotType = 'strike';
    } else if (lr <= 15.9) {
      shotType = 'double';
    } else if (lr <= 170) {
      let lDeg = (Math.atan2(ly, lx) * 180 / Math.PI) + 90;
      if (lDeg < 0) lDeg += 360;
      const hitSec = BOARD_ORDER[Math.floor(((lDeg + 9) % 360) / 18)];
      if (hitSec === target) {
        if (lr >= 99 && lr <= 107) shotType = 'strike';
        else if (lr >= 162 && lr <= 170) shotType = 'double';
        else if (lr < 99) shotType = 'inner';
        else shotType = 'outer';
      } else if (cfg.neighbors && hitSec === cfg.neighbors.left) {
        shotType = 'neighbor-left';
      } else if (cfg.neighbors && hitSec === cfg.neighbors.right) {
        shotType = 'neighbor-right';
      }
    }

    return { mode: 'bowling', shotType };
  }

  return null;
}
