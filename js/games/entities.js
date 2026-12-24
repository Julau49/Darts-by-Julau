/* =====================================================================
   ENTITÉS JOUEURS/ÉQUIPES, CLASSEMENT & UTILITAIRES DE MATCH
===================================================================== */
export function makeEntity(name, members, startScore, isBot, botDifficulty) {
  return {
    name,
    members,
    memberIdx: 0,
    isBot: !!isBot,
    botDifficulty: botDifficulty || null,
    score: startScore,
    legs: 0,
    rank: null,
    turnDarts: [],
    turnStartScore: startScore,
    lastVisit: [],
    lastVisitBust: false,
    totalPoints: 0,
    totalDarts: 0,
    bestVisit: 0,
    tons: 0,
    bestCheckout: 0,
    bulls: 0,
    marks: { 20: 0, 19: 0, 18: 0, 17: 0, 16: 0, 15: 0, 25: 0 },
    cricketHits: 0,
    clockTarget: 1,
    roundDarts: [],
    roundScore: 0,
    eliminatedInRound: false,
    hp: 100,
    maxHp: 100,
    damageDealt: 0,
    damageTaken: 0,
    bestHit: 0,
    crits: 0,
    ships: [],
    revealedMisses: [],
    clues: [],
    navalShots: 0,
    navalHits: 0,
    navalDmg: 0,
    navalOneShots: 0,
    perfectRounds: 0,
    mgHoles: [],
    mgCurrentDarts: [],
    mgWaterPenalties: 0,
    mgTotalStrokes: 0,
    mgTotalPar: 0,
    mgHios: 0,
    mgBirdies: 0,
    mgMisses: 0,
    mgSkins: 0,
    mgBestSkinPot: 0,
    mgWaterCount: 0,
    mgRampHits: 0,
    bwFrames: [],
    bwStandingPins: Array(10).fill(true),
    bwConfirmedScore: 0,
    bwStrikes: 0,
    bwSpares: 0,
    bwSpareChances: 0,
    bwGutters: 0,
    bwTotalPins: 0,
    bwBestStreak: 0
  };
}

export function dartLabel(val, mult) {
  if (val === 0) return '0';
  if (val === 25) return mult === 2 ? '50' : '25';
  return (mult === 3 ? 'T' : (mult === 2 ? 'D' : '')) + val;
}

export function nextActiveIdx(game, from) {
  const n = game.players.length;
  for (let s = 1; s <= n; s++) {
    const i = (from + s) % n;
    if (game.players[i].rank === null) return i;
  }
  return from;
}

export function rankBadge(r) {
  return r === 1 ? '🥇 1er' : (r === 2 ? '🥈 2e' : (r === 3 ? '🥉 3e' : `#${r}`));
}

export function computeRanking(game) {
  return game.players
    .map((p, idx) => ({ p, idx }))
    .sort((a, b) => {
      if (a.p.rank !== null && b.p.rank !== null) return a.p.rank - b.p.rank;
      if (a.p.rank !== null) return -1;
      if (b.p.rank !== null) return 1;
      if (game.mode === '501' || game.mode === '301') {
        return (b.p.legs - a.p.legs) || (a.p.score - b.p.score);
      }
      if (game.mode === 'cricket') {
        return game.cricketVariant === 'classic'
          ? (b.p.score - a.p.score)
          : (a.p.score - b.p.score);
      }
      if (game.mode === 'horloge') return b.p.clockTarget - a.p.clockTarget;
      if (game.mode === 'ko') return (b.p.hp - a.p.hp) || (b.p.damageDealt - a.p.damageDealt);
      if (game.mode === 'naval') {
        const aAlive = (a.p.ships || []).filter((s) => s.hp > 0).length;
        const bAlive = (b.p.ships || []).filter((s) => s.hp > 0).length;
        return (bAlive - aAlive) || ((b.p.navalDmg || 0) - (a.p.navalDmg || 0));
      }
      if (game.mode === 'decathlon') {
        return (b.p.score - a.p.score)
          || (b.p.legs - a.p.legs)
          || ((b.p.perfectRounds || 0) - (a.p.perfectRounds || 0))
          || (b.p.totalPoints - a.p.totalPoints);
      }
      if (game.mode === 'minigolf') {
        if (game.minigolfScoring === 'skins') {
          return (b.p.score - a.p.score)
            || ((a.p.mgTotalStrokes || 0) - (b.p.mgTotalStrokes || 0))
            || ((b.p.mgHios || 0) - (a.p.mgHios || 0))
            || ((b.p.mgBirdies || 0) - (a.p.mgBirdies || 0));
        }
        return ((a.p.mgTotalStrokes || 0) - (b.p.mgTotalStrokes || 0))
          || ((b.p.mgHios || 0) - (a.p.mgHios || 0))
          || ((b.p.mgBirdies || 0) - (a.p.mgBirdies || 0))
          || (a.p.totalDarts - b.p.totalDarts);
      }
      if (game.mode === 'bowling') {
        return (b.p.score - a.p.score)
          || ((b.p.bwStrikes || 0) - (a.p.bwStrikes || 0))
          || ((b.p.bwSpares || 0) - (a.p.bwSpares || 0))
          || ((b.p.bwTotalPins || 0) - (a.p.bwTotalPins || 0));
      }
      return b.p.legs - a.p.legs;
    });
}
