/* =====================================================================
   MOTEUR DE JEU TOUR DE L'HORLOGE (CLASSIQUE & RAPIDE, ± BULLE)
===================================================================== */
import { nextActiveIdx } from './entities.js';

export function applyHorlogeDart(game, steps, hooks) {
  const p = game.players[game.activeIdx];
  const maxT = game.horlogeBull ? 21 : 20;
  const cur = p.clockTarget;
  let label = '0';
  let isBull = false;

  if (steps > 0) {
    if (cur === 21) {
      label = steps === 2 ? '50' : '25';
      isBull = true;
      p.bulls += 1;
      p.clockTarget = maxT + 1;
    } else {
      label = (steps === 3 ? 'T' : (steps === 2 ? 'D' : '')) + cur;
      const jump = game.horlogeFast ? steps : 1;
      const cap = game.horlogeBull ? 21 : (maxT + 1);
      p.clockTarget = Math.min(cap, cur + jump);
    }
    hooks.playSound(isBull ? 'bull' : (steps > 1 ? 'multi' : 'dart'));
  } else {
    hooks.playSound('dart');
  }

  p.totalDarts += 1;
  p.turnDarts.push({ label, pts: steps > 0 ? 1 : 0, isBull });

  if (p.clockTarget > maxT) {
    p.lastVisit = [...p.turnDarts];
    p.turnDarts = [];
    hooks.onPlayerFinishedRank(game.activeIdx);
    return { finishedRank: true };
  }

  if (p.turnDarts.length >= 3) {
    p.lastVisit = [...p.turnDarts];
    p.turnDarts = [];
    game.activeIdx = nextActiveIdx(game, game.activeIdx);
  }

  return { finishedRank: false };
}
