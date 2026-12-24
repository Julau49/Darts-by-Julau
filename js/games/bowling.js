/* =====================================================================
   MOTEUR BOWLING (1 À 8 JOUEURS • 10 OU 5 MANCHES • VRAI SCORE 300)
==================================================================== */
import { BOARD_ORDER } from '../constants.js';

export function getBowlingAdjacentSectors(sectorNum) {
  const idx = BOARD_ORDER.indexOf(Number(sectorNum));
  if (idx < 0) return { left: 5, right: 1 };
  return {
    left: BOARD_ORDER[(idx + 19) % 20],
    right: BOARD_ORDER[(idx + 1) % 20]
  };
}

export function generateBowlingCourse(framesCount = 10) {
  const count = Number(framesCount) === 5 ? 5 : 10;
  const all20 = Array.from({ length: 20 }, (_, i) => i + 1);
  for (let i = all20.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [all20[i], all20[j]] = [all20[j], all20[i]];
  }
  return all20.slice(0, count).map((targetNum, index) => ({
    index,
    frameNumber: index + 1,
    targetNum,
    neighbors: getBowlingAdjacentSectors(targetNum)
  }));
}

export function getCurrentBowlingFrameCfg(game) {
  if (!game || !Array.isArray(game.bwCourse) || game.bwCourse.length === 0) return null;
  const idx = Math.max(0, Math.min(game.bwCourse.length - 1, Number(game.bwFrameIdx || 0)));
  return game.bwCourse[idx];
}

export function createEmptyBowlingFrames(count) {
  return Array.from({ length: count }, () => ({
    rolls: [],
    shotTypes: [],
    isStrike: false,
    isSpare: false
  }));
}

// Sélection réaliste des quilles renversées (indices 0..9 du triangle de front vers l'arrière)
function pickPinsToKnock(standingPins, rawPins, shotType) {
  const rem = [];
  for (let i = 0; i < 10; i++) {
    if (standingPins[i]) rem.push(i);
  }
  if (rawPins <= 0 || rem.length === 0) return [];
  const count = Math.min(rawPins, rem.length);

  // Premier lancer sur 10 quilles debout : schémas authentiques (ex. split 7-10 sur Double)
  if (rem.length === 10) {
    if (count === 10) return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    if (count === 8) return [0, 1, 2, 3, 4, 5, 7, 8]; // Laisse 7 & 10
    if (count === 6) return [0, 1, 2, 3, 4, 5]; // Laisse rangée arrière 7-8-9-10
    if (count === 4) return [0, 1, 2, 4]; // Poche centrale
    if (count === 2) {
      if (shotType === 'neighbor-right') return [5, 9];
      return [3, 6];
    }
  }

  // Sur quilles restantes, faire tomber de l'avant vers l'arrière
  return rem.slice(0, count);
}

export function isBowlingFirstBallOfRack(frame, fIdx, totalFrames) {
  const rolls = frame && Array.isArray(frame.rolls) ? frame.rolls : [];
  const rollIndex = rolls.length;
  const isLastFrame = fIdx === totalFrames - 1;
  if (!isLastFrame) return rollIndex === 0;
  if (rollIndex === 0) return true;
  if (rollIndex === 1) return rolls[0] === 10;
  if (rollIndex === 2) {
    return rolls[1] === 10 || (rolls[0] < 10 && rolls[0] + rolls[1] === 10);
  }
  return false;
}

/**
 * Calcule les scores cumulés frame par frame selon les règles officielles du Bowling.
 * Gère les frames normales (2 boules max) et la dernière frame (jusqu'à 3 boules si Strike ou Spare).
 */
export function computeBowlingScorecard(bwFrames, totalFrames = 10) {
  const n = totalFrames;
  const frames = Array.isArray(bwFrames) ? bwFrames : [];
  const flat = [];
  const startRollIdx = [];

  for (let i = 0; i < n; i++) {
    const f = frames[i] || { rolls: [] };
    const rolls = Array.isArray(f.rolls) ? f.rolls : [];
    startRollIdx[i] = flat.length;
    rolls.forEach((pins) => flat.push(pins));
  }

  let cumulative = 0;
  let maxConfirmedCumulative = 0;
  let resolvedCount = 0;
  const details = [];

  for (let i = 0; i < n; i++) {
    const f = frames[i] || { rolls: [] };
    const rolls = Array.isArray(f.rolls) ? f.rolls : [];
    const ri = startRollIdx[i];
    const isLast = i === n - 1;
    let frameScore = null;
    let cumScore = null;
    let isComplete = false;

    if (!isLast) {
      if (rolls.length >= 1 && rolls[0] === 10) {
        isComplete = true;
        if (ri + 2 < flat.length) {
          frameScore = 10 + flat[ri + 1] + flat[ri + 2];
        }
      } else if (rolls.length >= 2) {
        isComplete = true;
        const sum2 = rolls[0] + rolls[1];
        if (sum2 === 10) {
          if (ri + 2 < flat.length) {
            frameScore = 10 + flat[ri + 2];
          }
        } else {
          frameScore = sum2;
        }
      }
    } else {
      const r0 = rolls[0];
      const r1 = rolls[1];
      const needsThird = (r0 === 10) || (r0 !== undefined && r1 !== undefined && r0 + r1 === 10);
      if ((needsThird && rolls.length >= 3) || (!needsThird && rolls.length >= 2 && r0 < 10 && r0 + r1 < 10)) {
        isComplete = true;
        frameScore = rolls.reduce((s, v) => s + v, 0);
      }
    }

    if (frameScore !== null) {
      cumulative += frameScore;
      cumScore = cumulative;
      maxConfirmedCumulative = cumulative;
      resolvedCount += 1;
    }

    details.push({
      frameIndex: i,
      rolls,
      frameScore,
      cumScore,
      isComplete,
      isStrike: rolls[0] === 10,
      isSpare: rolls.length >= 2 && rolls[0] < 10 && rolls[0] + rolls[1] === 10
    });
  }

  // Recalcule proprement provisionalTotal = somme des frames résolues + quilles en attente
  let rawPending = 0;
  for (let i = 0; i < n; i++) {
    const f = frames[i] || { rolls: [] };
    const rolls = f.rolls || [];
    if (details[i].frameScore === null && rolls.length > 0) {
      const ri = startRollIdx[i];
      if (i < n - 1 && rolls[0] === 10) {
        rawPending += 10 + (flat[ri + 1] !== undefined ? flat[ri + 1] : 0);
      } else {
        rawPending += rolls.reduce((s, v) => s + v, 0);
      }
    }
  }

  return {
    details,
    confirmedScore: maxConfirmedCumulative,
    liveScore: maxConfirmedCumulative + rawPending,
    resolvedFrames: resolvedCount
  };
}

export function getBowlingShotRawPins(shotType) {
  if (shotType === 'strike') return 10;
  if (shotType === 'double') return 8;
  if (shotType === 'inner') return 6;
  if (shotType === 'outer') return 4;
  if (shotType === 'neighbor' || shotType === 'neighbor-left' || shotType === 'neighbor-right') return 2;
  return 0;
}

export function evaluateBowlingShotLabel(shotType, targetNum, knocked, isStrike, isSpare, isGutter) {
  if (isStrike) return 'X';
  if (isSpare) return '/';
  if (isGutter || knocked === 0) return '—';
  if (shotType === 'double') return `${knocked} (D${targetNum})`;
  if (shotType === 'inner') return `${knocked} (PS${targetNum})`;
  if (shotType === 'outer') return `${knocked} (GS${targetNum})`;
  if (shotType && shotType.startsWith('neighbor')) return `${knocked} (Vois.)`;
  return String(knocked);
}

function computeTrailingStrikeStreak(bwFrames, curFrameIdx) {
  let streak = 0;
  for (let i = curFrameIdx; i >= 0; i--) {
    const f = bwFrames[i];
    if (!f || !f.rolls || f.rolls.length === 0) continue;
    const r = f.rolls;
    if (i === bwFrames.length - 1) {
      if (r[0] === 10) {
        let lastRollStrikes = 0;
        for (let k = r.length - 1; k >= 0; k--) {
          if (r[k] === 10) lastRollStrikes += 1;
          else break;
        }
        streak += lastRollStrikes;
        if (lastRollStrikes < r.length) break;
      } else if (r.length === 3 && r[0] < 10 && r[0] + r[1] === 10 && r[2] === 10) {
        // Ex. [6, 4, 10] : Strike isolé sur la 3e boule après Spare (ne prolonge pas la M9)
        streak += 1;
        break;
      } else {
        break;
      }
    } else if (r[0] === 10) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

function isPlayerFrameFinished(f, frameIdx, totalFrames) {
  if (!f || !Array.isArray(f.rolls)) return false;
  const r = f.rolls;
  if (frameIdx < totalFrames - 1) {
    return (r.length >= 1 && r[0] === 10) || r.length >= 2;
  }
  const hasBonus = r[0] === 10 || (r.length >= 2 && r[0] + r[1] === 10);
  if (hasBonus) return r.length >= 3;
  return r.length >= 2;
}

export function applyBowlingShot(game, shotType, hooks) {
  const cfg = getCurrentBowlingFrameCfg(game);
  const p = game.players[game.activeIdx];
  if (!cfg || !p) return false;

  const totalFrames = game.bwCourse.length;
  const fIdx = game.bwFrameIdx || 0;
  if (!Array.isArray(p.bwFrames) || p.bwFrames.length !== totalFrames) {
    p.bwFrames = createEmptyBowlingFrames(totalFrames);
  }
  const frame = p.bwFrames[fIdx];
  if (isPlayerFrameFinished(frame, fIdx, totalFrames)) return false;

  const pinsBefore = Array.isArray(p.bwStandingPins) && p.bwStandingPins.length === 10
    ? [...p.bwStandingPins]
    : Array(10).fill(true);

  const rawPins = getBowlingShotRawPins(shotType);
  const pinsHit = pickPinsToKnock(pinsBefore, rawPins, shotType);
  const knocked = pinsHit.length;
  const remainingBefore = pinsBefore.filter(Boolean).length;
  const pinsAfter = [...pinsBefore];
  pinsHit.forEach((pi) => { pinsAfter[pi] = false; });
  const remainingAfter = remainingBefore - knocked;

  const rollIndex = frame.rolls.length;
  const isLastFrame = fIdx === totalFrames - 1;

  // Détermine Strike / Spare / Gutter pour CE lancer selon la position réelle dans le rack
  const isFreshRack = isBowlingFirstBallOfRack(frame, fIdx, totalFrames);
  const isStrike = isFreshRack && knocked === 10;
  const isSpare = !isFreshRack && knocked === remainingBefore;
  const isGutter = knocked === 0;

  frame.rolls.push(knocked);
  frame.shotTypes.push(shotType);
  if (rollIndex === 0 && isStrike) frame.isStrike = true;
  if (!isLastFrame && rollIndex === 1 && isSpare) frame.isSpare = true;
  if (isLastFrame && rollIndex === 1 && frame.rolls[0] < 10 && frame.rolls[0] + knocked === 10) {
    frame.isSpare = true;
  }

  p.totalDarts += 1;
  p.bwTotalPins = (p.bwTotalPins || 0) + knocked;
  if (isStrike) p.bwStrikes = (p.bwStrikes || 0) + 1;
  if (isSpare) {
    p.bwSpares = (p.bwSpares || 0) + 1;
    p.bwSpareChances = (p.bwSpareChances || 0) + 1;
  } else if (!isFreshRack) {
    p.bwSpareChances = (p.bwSpareChances || 0) + 1;
  }
  if (isGutter) p.bwGutters = (p.bwGutters || 0) + 1;

  const strikeStreak = isStrike ? computeTrailingStrikeStreak(p.bwFrames, fIdx) : 0;
  if (strikeStreak > (p.bwBestStreak || 0)) p.bwBestStreak = strikeStreak;

  const frameFinished = isPlayerFrameFinished(frame, fIdx, totalFrames);

  // Mise à jour quilles restantes (reset sur 10 quilles si Strike/Spare avec lancer bonus en 10e frame, ou fin de frame)
  if (!frameFinished && isLastFrame && (isStrike || isSpare)) {
    p.bwStandingPins = Array(10).fill(true);
  } else if (frameFinished) {
    p.bwStandingPins = Array(10).fill(true);
  } else {
    p.bwStandingPins = pinsAfter;
  }

  // Recalcule scorecard officiel + score live
  const card = computeBowlingScorecard(p.bwFrames, totalFrames);
  p.bwConfirmedScore = card.confirmedScore;
  p.score = card.liveScore;

  // Événement animé pour la piste SVG
  const kind = isStrike
    ? (strikeStreak >= 3 ? 'turkey' : (strikeStreak === 2 ? 'double-strike' : 'strike'))
    : (isSpare ? 'spare' : (isGutter ? 'gutter' : 'hit'));

  game.bwLastEvent = {
    id: Date.now() + Math.random(),
    playerIdx: game.activeIdx,
    playerName: p.name,
    frameNumber: fIdx + 1,
    rollNumber: rollIndex + 1,
    targetNum: cfg.targetNum,
    shotType,
    knocked,
    remainingAfter,
    kind,
    strikeStreak,
    pinsBefore,
    pinsHit,
    pinsAfter: frameFinished || (isLastFrame && (isStrike || isSpare)) ? pinsAfter : pinsAfter,
    rackCleared: isStrike || isSpare,
    frameFinished
  };

  if (isStrike) hooks.playSound('bwStrike');
  else if (isSpare) hooks.playSound('bwSpare');
  else if (isGutter) hooks.playSound('bwGutter');
  else hooks.playSound('bwPins');

  if (!frameFinished) {
    return false;
  }

  // Passer au joueur suivant sur ce Frame, ou au Frame suivant
  const allFinishedFrame = game.players.every((pl) => isPlayerFrameFinished(pl.bwFrames[fIdx], fIdx, totalFrames));
  if (!allFinishedFrame) {
    const n = game.players.length;
    for (let s = 1; s <= n; s++) {
      const nxt = (game.activeIdx + s) % n;
      if (!isPlayerFrameFinished(game.players[nxt].bwFrames[fIdx], fIdx, totalFrames)) {
        game.activeIdx = nxt;
        return false;
      }
    }
    return false;
  }

  if (fIdx >= totalFrames - 1) {
    // Fin de partie ! Tous les scores finaux sont strictement confirmés
    game.players.forEach((pl) => {
      const finalCard = computeBowlingScorecard(pl.bwFrames, totalFrames);
      pl.bwConfirmedScore = finalCard.confirmedScore;
      pl.score = finalCard.confirmedScore;
    });
    const sorted = game.players
      .map((pl, idx) => ({ pl, idx }))
      .sort((a, b) => (b.pl.score - a.pl.score)
        || ((b.pl.bwStrikes || 0) - (a.pl.bwStrikes || 0))
        || ((b.pl.bwSpares || 0) - (a.pl.bwSpares || 0))
        || ((b.pl.bwTotalPins || 0) - (a.pl.bwTotalPins || 0)));
    let finalRank = 1;
    sorted.forEach((item, pos) => {
      if (pos > 0) {
        const prev = sorted[pos - 1].pl;
        const cur = item.pl;
        const tied = cur.score === prev.score
          && (cur.bwStrikes || 0) === (prev.bwStrikes || 0)
          && (cur.bwSpares || 0) === (prev.bwSpares || 0)
          && (cur.bwTotalPins || 0) === (prev.bwTotalPins || 0);
        if (!tied) finalRank = pos + 1;
      }
      item.pl.rank = finalRank;
    });
    hooks.onFinishMatch();
    return true;
  }

  game.bwFrameIdx = fIdx + 1;
  game.legNumber = game.bwFrameIdx + 1;
  game.activeIdx = 0;
  return false;
}
