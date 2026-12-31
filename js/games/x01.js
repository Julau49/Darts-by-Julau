/* =====================================================================
   MOTEUR DE JEU 501 / 301 (INDIVIDUEL, ÉQUIPES, BUST, CHECKOUT)
===================================================================== */
import { dartLabel, nextActiveIdx } from './entities.js';

export function applyX01Dart(game, val, mult, hooks) {
  const p = game.players[game.activeIdx];
  const thrower = game.isTeamMode && p.members.length ? p.members[p.memberIdx || 0] : p.name;
  const ist = game.isTeamMode && game.indivStats ? game.indivStats[thrower] : null;
  const pts = val * mult;
  const isBull = val === 25;
  const label = dartLabel(val, mult);
  const nextScore = p.score - pts;

  let bust = false;
  if (nextScore < 0) bust = true;
  else if (nextScore === 0 && game.outMode === 'double' && mult !== 2) bust = true;
  else if (nextScore === 1 && game.outMode === 'double') bust = true;

  p.totalDarts += 1;
  if (ist) ist.darts += 1;

  if (bust) {
    const prevPts = p.turnDarts.reduce((s, d) => s + d.pts, 0);
    const prevBulls = p.turnDarts.filter((d) => d.isBull).length;
    p.totalPoints = Math.max(0, p.totalPoints - prevPts);
    p.bulls = Math.max(0, p.bulls - prevBulls);
    if (ist) {
      ist.points = Math.max(0, ist.points - prevPts);
      ist.bulls = Math.max(0, ist.bulls - prevBulls);
    }
    p.score = p.turnStartScore;
    p.lastVisit = [...p.turnDarts, { label, pts: 0, isBull: false }];
    p.lastVisitBust = true;
    p.turnDarts = [];
    if (game.isTeamMode && p.members.length) {
      p.memberIdx = ((p.memberIdx || 0) + 1) % p.members.length;
    }
    hooks.playSound('bust');
    hooks.showToast(`BUST ! ${p.name} reste à ${p.score}`);
    game.activeIdx = nextActiveIdx(game, game.activeIdx);
    game.players[game.activeIdx].turnStartScore = game.players[game.activeIdx].score;
    game.players[game.activeIdx].turnDarts = [];
    return { finishedRank: false };
  }

  p.score = nextScore;
  p.totalPoints += pts;
  if (isBull) p.bulls += 1;
  if (ist) {
    ist.points += pts;
    if (isBull) ist.bulls += 1;
  }
  p.turnDarts.push({ label, pts, isBull });

  if (p.score === 0) {
    const vPts = p.turnDarts.reduce((s, d) => s + d.pts, 0);
    if (vPts > p.bestVisit) p.bestVisit = vPts;
    if (vPts >= 100) p.tons = (p.tons || 0) + 1;
    if (vPts > (p.bestCheckout || 0)) p.bestCheckout = vPts;
    if (ist) {
      if (vPts > ist.bestVisit) ist.bestVisit = vPts;
      if (vPts >= 100) ist.tons = (ist.tons || 0) + 1;
      if (vPts > (ist.bestCheckout || 0)) ist.bestCheckout = vPts;
    }
    p.lastVisit = [...p.turnDarts];
    p.lastVisitBust = false;
    p.turnDarts = [];
    if (game.isTeamMode && p.members.length) {
      p.memberIdx = ((p.memberIdx || 0) + 1) % p.members.length;
    }
    p.legs += 1;

    if (p.legs >= game.legsToWin) {
      hooks.onPlayerFinishedRank(game.activeIdx);
      return { finishedRank: true };
    }

    hooks.playSound('win');
    hooks.showToast(`🎯 ${p.name} remporte la manche ${game.legNumber} !`);
    const startScore = game.mode === '501' ? 501 : 301;
    game.legNumber += 1;
    game.legStarterIdx = nextActiveIdx(game, game.legStarterIdx);
    game.activeIdx = game.legStarterIdx;
    game.players.forEach((pl) => {
      if (pl.rank === null) {
        pl.score = startScore;
        pl.turnStartScore = startScore;
        pl.turnDarts = [];
        pl.lastVisit = [];
        pl.lastVisitBust = false;
      }
    });
    return { finishedRank: false };
  }

  if (p.turnDarts.length >= 3) {
    const vPts = p.turnDarts.reduce((s, d) => s + d.pts, 0);
    if (vPts > p.bestVisit) p.bestVisit = vPts;
    if (vPts >= 100) p.tons = (p.tons || 0) + 1;
    if (ist) {
      if (vPts > ist.bestVisit) ist.bestVisit = vPts;
      if (vPts >= 100) ist.tons = (ist.tons || 0) + 1;
    }
    if (vPts === 180) {
      hooks.playSound('180');
      hooks.showToast('🔥 180 !!!');
      hooks.triggerHighlightFx?.('180', '🔥 180 !');
    } else if (vPts >= 100) {
      hooks.playSound('ton');
      hooks.showToast(`💥 ${vPts} points !`);
    } else {
      hooks.playSound(isBull ? 'bull' : (mult > 1 ? 'multi' : 'dart'));
    }
    p.lastVisit = [...p.turnDarts];
    p.lastVisitBust = false;
    p.turnDarts = [];
    if (game.isTeamMode && p.members.length) {
      p.memberIdx = ((p.memberIdx || 0) + 1) % p.members.length;
    }
    game.activeIdx = nextActiveIdx(game, game.activeIdx);
    game.players[game.activeIdx].turnStartScore = game.players[game.activeIdx].score;
    game.players[game.activeIdx].turnDarts = [];
    return { finishedRank: false };
  }

  hooks.playSound(isBull ? 'bull' : (mult > 1 ? 'multi' : 'dart'));
  return { finishedRank: false };
}
