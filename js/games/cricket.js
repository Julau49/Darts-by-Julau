/* =====================================================================
   MOTEUR DE JEU CRICKET (CLASSIQUE & CUT-THROAT)
===================================================================== */
import { CRICKET_TARGETS } from '../constants.js';
import { dartLabel } from './entities.js';

export function applyCricketDart(game, target, m, hooks) {
  const p = game.players[game.activeIdx];
  const label = dartLabel(target, m);

  p.totalDarts += 1;
  if (target === 25) p.bulls += 1;

  if (target > 0) {
    const cur = p.marks[target] || 0;
    const toClose = Math.min(m, Math.max(0, 3 - cur));
    const over = m - toClose;
    p.marks[target] = cur + toClose;
    const openOps = game.players.filter(
      (op, idx) => idx !== game.activeIdx && (op.marks[target] || 0) < 3
    );
    const usefulMarks = toClose + (openOps.length > 0 ? over : 0);
    p.cricketHits += usefulMarks;
    if (over > 0 && openOps.length > 0) {
      const pts = over * target;
      if (game.cricketVariant === 'classic') {
        p.score += pts;
        p.totalPoints += pts;
      } else {
        openOps.forEach((op) => { op.score += pts; });
      }
    }
    hooks.playSound(target === 25 ? 'bull' : (m > 1 ? 'multi' : 'dart'));
  } else {
    hooks.playSound('dart');
  }

  p.turnDarts.push({ label, pts: 0, isBull: target === 25 });

  const scores = game.players.map((pl) => pl.score);
  const isCricketWinner = (pl) => {
    if (!CRICKET_TARGETS.every((t) => (pl.marks[t] || 0) >= 3)) return false;
    return game.cricketVariant === 'classic'
      ? pl.score >= Math.max(...scores)
      : pl.score <= Math.min(...scores);
  };

  let winnerIdx = isCricketWinner(p) ? game.activeIdx : -1;
  if (winnerIdx === -1 && game.cricketVariant === 'cutthroat') {
    for (let s = 1; s < game.players.length; s++) {
      const candIdx = (game.activeIdx + s) % game.players.length;
      if (isCricketWinner(game.players[candIdx])) {
        winnerIdx = candIdx;
        break;
      }
    }
  }

  if (winnerIdx !== -1) {
    p.lastVisit = [...p.turnDarts];
    p.turnDarts = [];
    game.players[winnerIdx].rank = 1;
    game.finishedOrder = [winnerIdx];
    hooks.onFinishMatch();
    return { finished: true };
  }

  if (p.turnDarts.length >= 3) {
    p.lastVisit = [...p.turnDarts];
    p.turnDarts = [];
    game.activeIdx = (game.activeIdx + 1) % game.players.length;
  }

  return { finished: false };
}
