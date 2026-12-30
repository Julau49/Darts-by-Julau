/* =====================================================================
   MOTEUR MINI-GOLF (1 À 8 JOUEURS • 9/18 TROUS • STROKE & MATCH PLAY)
==================================================================== */
import { BOARD_ORDER } from '../constants.js';

export const MINIGOLF_PAR_PER_HOLE = 3;

export const MINIGOLF_OBSTACLES = {
  water: {
    type: 'water',
    weight: 25,
    icon: '💧',
    label: "Obstacle d'eau",
    badgeCls: 'is-water'
  },
  ramp: {
    type: 'ramp',
    weight: 25,
    icon: '🌟',
    label: 'La Rampe',
    badgeCls: 'is-ramp'
  },
  tunnel: {
    type: 'tunnel',
    weight: 20,
    icon: '🚇',
    label: 'Le Tunnel',
    badgeCls: 'is-tunnel'
  },
  wind: {
    type: 'wind',
    weight: 15,
    icon: '💨',
    label: 'Le Vent',
    badgeCls: 'is-wind'
  },
  sand: {
    type: 'sand',
    weight: 15,
    icon: '🏖️',
    label: 'Sable',
    badgeCls: 'is-sand'
  }
};

const OBSTACLE_KEYS = Object.keys(MINIGOLF_OBSTACLES);

export function getAdjacentSectors(sectorNum) {
  const idx = BOARD_ORDER.indexOf(Number(sectorNum));
  if (idx < 0) return { left: 5, right: 1 };
  return {
    left: BOARD_ORDER[(idx + 19) % 20],
    right: BOARD_ORDER[(idx + 1) % 20]
  };
}

function drawWeightedObstacle(excludeType) {
  const pool = OBSTACLE_KEYS.filter((k) => k !== excludeType);
  const totalWeight = pool.reduce((sum, k) => sum + MINIGOLF_OBSTACLES[k].weight, 0);
  let r = Math.random() * totalWeight;
  for (const k of pool) {
    r -= MINIGOLF_OBSTACLES[k].weight;
    if (r <= 0) return k;
  }
  return pool[0];
}

function buildObstacleDescriptor(type, holeNum) {
  const meta = MINIGOLF_OBSTACLES[type];
  const { left, right } = getAdjacentSectors(holeNum);

  if (type === 'water') {
    return {
      ...meta,
      waterSectors: [left, right],
      shortDesc: `Zones d'eau (${left} et ${right}) : vaut 5 et ajoute +1💧 cumulatif par flèche dans l'eau.`
    };
  }
  if (type === 'ramp') {
    return {
      ...meta,
      shortDesc: 'Raccourci actif : toucher la Bulle (25 ou 50) valide directement 1 coup !'
    };
  }
  if (type === 'tunnel') {
    return {
      ...meta,
      shortDesc: 'Passage étroit : seuls le Triple (2) et le Petit Simple (3) sont valides (sinon raté = 5).'
    };
  }
  if (type === 'wind') {
    const windDir = Math.random() < 0.5 ? 'left' : 'right';
    const shifted = windDir === 'left' ? left : right;
    const arrow = windDir === 'left' ? 'gauche ←' : 'droite →';
    return {
      ...meta,
      windDir,
      shiftedTarget: shifted,
      shortDesc: `Vent ${arrow} : cible décalée du ${holeNum} vers le ${shifted} (visez le ${shifted}).`
    };
  }
  return {
    ...meta,
    shortDesc: 'Bunker de sable : 3 fléchettes obligatoires, seule la 3e fléchette compte.'
  };
}

export function generateMinigolfCourse(holesCount = 9, orderMode = 'random', obstaclesEnabled = true) {
  const count = Number(holesCount) === 18 ? 18 : 9;
  const orderedNums = Array.from({ length: count }, (_, i) => i + 1);
  let holeNums = orderedNums;

  if (orderMode === 'random') {
    const all20 = Array.from({ length: 20 }, (_, i) => i + 1);
    for (let i = all20.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all20[i], all20[j]] = [all20[j], all20[i]];
    }
    holeNums = all20.slice(0, count);
  }

  let lastObsType = null;
  let consecutiveObs = 0;

  return holeNums.map((holeNum, index) => {
    let obstacle = null;
    if (obstaclesEnabled) {
      if (consecutiveObs >= 2) {
        consecutiveObs = 0;
      } else if (Math.random() < 0.35) {
        const pickedType = drawWeightedObstacle(lastObsType);
        obstacle = buildObstacleDescriptor(pickedType, holeNum);
        lastObsType = pickedType;
        consecutiveObs += 1;
      } else {
        consecutiveObs = 0;
      }
    }

    const targetNum = (obstacle && obstacle.type === 'wind')
      ? obstacle.shiftedTarget
      : holeNum;

    return {
      index,
      holeNumber: index + 1,
      holeNum,
      targetNum,
      par: MINIGOLF_PAR_PER_HOLE,
      obstacle
    };
  });
}

export function getCurrentMinigolfHole(game) {
  if (!game || !Array.isArray(game.mgCourse) || game.mgCourse.length === 0) return null;
  const idx = Math.max(0, Math.min(game.mgCourse.length - 1, Number(game.mgHoleIdx || 0)));
  return game.mgCourse[idx];
}

export function canValidateMinigolfNow(game) {
  if (!game || game.mode !== 'minigolf' || game.statsRecorded) return false;
  const hole = getCurrentMinigolfHole(game);
  const p = game.players[game.activeIdx];
  if (!hole || !p) return false;
  const darts = p.mgCurrentDarts || [];
  if (darts.length === 0) return false;
  if (hole.obstacle && hole.obstacle.type === 'sand' && darts.length < 3) return false;
  return true;
}

export function formatParDiff(diff) {
  if (diff === 0) return 'E';
  return diff > 0 ? `+${diff}` : `${diff}`;
}

export function evaluateMinigolfShot(hole, shotType) {
  const target = hole ? hole.targetNum : 1;
  const obsType = hole && hole.obstacle ? hole.obstacle.type : null;

  if (shotType === 'ramp' && obsType === 'ramp') {
    return {
      shotType: 'ramp',
      baseScore: 1,
      addWaterPenalty: 0,
      label: '🌟Bulle (1)',
      autoHio: true,
      isRampHit: true,
      isWater: false,
      isTunnelMiss: false
    };
  }
  if (shotType === 'water' && obsType === 'water') {
    return {
      shotType: 'water',
      baseScore: 5,
      addWaterPenalty: 1,
      label: '💧5 (+1)',
      autoHio: false,
      isRampHit: false,
      isWater: true,
      isTunnelMiss: false
    };
  }
  if (shotType === 'double') {
    if (obsType === 'tunnel') {
      return {
        shotType: 'double',
        baseScore: 5,
        addWaterPenalty: 0,
        label: `D${target}→5`,
        autoHio: false,
        isRampHit: false,
        isWater: false,
        isTunnelMiss: true
      };
    }
    return {
      shotType: 'double',
      baseScore: 1,
      addWaterPenalty: 0,
      label: `D${target} (1)`,
      autoHio: true,
      isRampHit: false,
      isWater: false,
      isTunnelMiss: false
    };
  }
  if (shotType === 'triple') {
    return {
      shotType: 'triple',
      baseScore: 2,
      addWaterPenalty: 0,
      label: `T${target} (2)`,
      autoHio: false,
      isRampHit: false,
      isWater: false,
      isTunnelMiss: false
    };
  }
  if (shotType === 'inner') {
    return {
      shotType: 'inner',
      baseScore: 3,
      addWaterPenalty: 0,
      label: `PS${target} (3)`,
      autoHio: false,
      isRampHit: false,
      isWater: false,
      isTunnelMiss: false
    };
  }
  if (shotType === 'outer') {
    if (obsType === 'tunnel') {
      return {
        shotType: 'outer',
        baseScore: 5,
        addWaterPenalty: 0,
        label: `GS${target}→5`,
        autoHio: false,
        isRampHit: false,
        isWater: false,
        isTunnelMiss: true
      };
    }
    return {
      shotType: 'outer',
      baseScore: 4,
      addWaterPenalty: 0,
      label: `GS${target} (4)`,
      autoHio: false,
      isRampHit: false,
      isWater: false,
      isTunnelMiss: false
    };
  }

  return {
    shotType: 'miss',
    baseScore: 5,
    addWaterPenalty: 0,
    label: 'Raté (5)',
    autoHio: false,
    isRampHit: false,
    isWater: false,
    isTunnelMiss: false
  };
}

export function finalizeMinigolfHole(game, hooks) {
  const hole = getCurrentMinigolfHole(game);
  const p = game.players[game.activeIdx];
  if (!hole || !p) return false;
  const darts = p.mgCurrentDarts || [];
  if (darts.length === 0) return false;

  const lastDart = darts[darts.length - 1];
  const waterPenalties = Number(p.mgWaterPenalties || 0);
  const total = lastDart.baseScore + waterPenalties;
  const parDiff = total - hole.par;

  p.mgHoles.push({
    holeIndex: game.mgHoleIdx,
    holeNumber: hole.holeNumber,
    holeNum: hole.holeNum,
    targetNum: hole.targetNum,
    obstacleType: hole.obstacle ? hole.obstacle.type : null,
    darts: darts.map((d) => ({ ...d })),
    baseScore: lastDart.baseScore,
    waterPenalties,
    total,
    parDiff,
    isHio: total === 1,
    isBirdie: total <= 2,
    isMiss: total >= 5,
    isRampHit: !!lastDart.isRampHit
  });

  p.mgTotalStrokes += total;
  p.mgTotalPar += hole.par;
  if (total === 1) {
    p.mgHios += 1;
    hooks.triggerHighlightFx?.('hio', '🕳️ Hole-in-One !');
  }
  if (total <= 2) p.mgBirdies += 1;
  if (total >= 5) p.mgMisses += 1;
  p.mgWaterCount += waterPenalties;
  if (lastDart.isRampHit) p.mgRampHits += 1;
  if (game.minigolfScoring === 'stroke') {
    p.score = p.mgTotalStrokes;
  }

  p.mgCurrentDarts = [];
  p.mgWaterPenalties = 0;
  p.roundDarts = [];

  const holeFinishedAll = game.players.every((pl) => pl.mgHoles.length > game.mgHoleIdx);
  if (!holeFinishedAll) {
    game.activeIdx = (game.activeIdx + 1) % game.players.length;
    hooks.playSound(total === 1 ? 'ton' : (total <= 2 ? 'multi' : 'dart'));
    return false;
  }

  // Tous les joueurs ont complété le trou en cours
  const scoresOnHole = game.players.map((pl, idx) => {
    const h = pl.mgHoles[game.mgHoleIdx];
    return {
      idx,
      name: pl.name,
      total: h.total,
      baseScore: h.baseScore,
      waterPenalties: h.waterPenalties,
      parDiff: h.parDiff
    };
  });
  const bestHoleScore = Math.min(...scoresOnHole.map((s) => s.total));
  const winners = scoresOnHole.filter((s) => s.total === bestHoleScore);

  if (game.minigolfScoring === 'skins') {
    const pot = Math.max(1, Number(game.mgPot || 1));
    if (winners.length === 1) {
      const wIdx = winners[0].idx;
      const w = game.players[wIdx];
      w.score += pot;
      w.mgSkins += pot;
      if (pot > (w.mgBestSkinPot || 0)) w.mgBestSkinPot = pot;
      game.mgHoleResults.push({
        holeIndex: game.mgHoleIdx,
        winnerIdx: wIdx,
        pot,
        bestScore: bestHoleScore
      });
      game.mgLastHoleEvent = {
        id: Date.now() + Math.random(),
        kind: 'skins-win',
        holeNumber: hole.holeNumber,
        holeNum: hole.holeNum,
        winnerName: w.name,
        pot,
        bestScore: bestHoleScore,
        results: scoresOnHole
      };
      game.mgPot = 1;
      hooks.playSound('ton');
    } else {
      const isLastHole = game.mgHoleIdx >= game.mgCourse.length - 1;
      const carriedTo = isLastHole ? pot : pot + 1;
      game.mgHoleResults.push({
        holeIndex: game.mgHoleIdx,
        winnerIdx: null,
        pot: 0,
        carriedTo,
        bestScore: bestHoleScore
      });
      game.mgLastHoleEvent = {
        id: Date.now() + Math.random(),
        kind: isLastHole ? 'skins-final-tie' : 'skins-tie',
        holeNumber: hole.holeNumber,
        holeNum: hole.holeNum,
        carriedTo,
        bestScore: bestHoleScore,
        results: scoresOnHole
      };
      game.mgPot = carriedTo;
      hooks.playSound('bull');
    }
  } else {
    game.mgLastHoleEvent = {
      id: Date.now() + Math.random(),
      kind: 'stroke-done',
      holeNumber: hole.holeNumber,
      holeNum: hole.holeNum,
      winnerName: winners.length === 1 ? winners[0].name : `${winners.length} ex-æquo`,
      bestScore: bestHoleScore,
      results: scoresOnHole
    };
    hooks.playSound(bestHoleScore === 1 ? 'ton' : 'multi');
  }

  if (game.mgHoleIdx >= game.mgCourse.length - 1) {
    const isSkins = game.minigolfScoring === 'skins';
    const sorted = game.players
      .map((pl, idx) => ({ pl, idx }))
      .sort((a, b) => (isSkins
        ? (b.pl.score - a.pl.score)
          || ((a.pl.mgTotalStrokes || 0) - (b.pl.mgTotalStrokes || 0))
          || ((b.pl.mgHios || 0) - (a.pl.mgHios || 0))
          || ((b.pl.mgBirdies || 0) - (a.pl.mgBirdies || 0))
        : ((a.pl.mgTotalStrokes || 0) - (b.pl.mgTotalStrokes || 0))
          || ((b.pl.mgHios || 0) - (a.pl.mgHios || 0))
          || ((b.pl.mgBirdies || 0) - (a.pl.mgBirdies || 0))
          || (a.pl.totalDarts - b.pl.totalDarts)));
    let finalRank = 1;
    sorted.forEach((item, pos) => {
      if (pos > 0) {
        const prev = sorted[pos - 1].pl;
        const cur = item.pl;
        const tied = isSkins
          ? (cur.score === prev.score
            && (cur.mgTotalStrokes || 0) === (prev.mgTotalStrokes || 0)
            && (cur.mgHios || 0) === (prev.mgHios || 0)
            && (cur.mgBirdies || 0) === (prev.mgBirdies || 0))
          : ((cur.mgTotalStrokes || 0) === (prev.mgTotalStrokes || 0)
            && (cur.mgHios || 0) === (prev.mgHios || 0)
            && (cur.mgBirdies || 0) === (prev.mgBirdies || 0)
            && cur.totalDarts === prev.totalDarts);
        if (!tied) finalRank = pos + 1;
      }
      item.pl.rank = finalRank;
    });
    hooks.onFinishMatch();
    return true;
  }

  game.mgHoleIdx += 1;
  game.legNumber = game.mgHoleIdx + 1;
  game.legStarterIdx = ((game.legStarterIdx || 0) + 1) % game.players.length;
  game.activeIdx = game.legStarterIdx;
  return false;
}

export function applyMinigolfShot(game, shotType, hooks) {
  const hole = getCurrentMinigolfHole(game);
  const p = game.players[game.activeIdx];
  if (!hole || !p) return false;
  if ((p.mgCurrentDarts || []).length >= 3) return false;

  const ev = evaluateMinigolfShot(hole, shotType);
  p.mgCurrentDarts.push(ev);
  p.totalDarts += 1;
  if (shotType === 'ramp') p.bulls += 1;
  if (ev.addWaterPenalty > 0) {
    p.mgWaterPenalties = (p.mgWaterPenalties || 0) + ev.addWaterPenalty;
  }

  const isSand = !!(hole.obstacle && hole.obstacle.type === 'sand');
  if ((ev.autoHio && !isSand) || p.mgCurrentDarts.length >= 3) {
    return finalizeMinigolfHole(game, hooks);
  }

  if (ev.isWater || ev.isTunnelMiss) {
    hooks.playSound('bust');
  } else if (ev.baseScore <= 2) {
    hooks.playSound('multi');
  } else {
    hooks.playSound('dart');
  }
  return false;
}
