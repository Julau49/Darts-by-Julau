/* =====================================================================
   STATISTIQUES PAR MODE DE JEU (HUMAINS VS BOT STRICTEMENT SÉPARÉS)
===================================================================== */
import { KEYS, BOT_LEVELS } from './constants.js';
import { state } from './state.js';
import {
  safeLoad,
  safeSave,
  loadMatchLog,
  clearMatchLog,
  buildBackupPayload,
  validateBackupPayload,
  mergeBackupData,
  updateHomePlayersCount
} from './storage.js';
import { playSound } from './audio.js';
import { esc, openModal, closeModal, showToast } from './ui/feedback.js';

const BOT_DIFF_KEYS = ['novice', 'intermediaire', 'expert'];

const MODE_VARIANTS = {
  '501': [
    { key: 'all', label: 'Tous' },
    { key: 'double', label: 'Sortie Double' },
    { key: 'straight', label: 'Sortie Simple' }
  ],
  '301': [
    { key: 'all', label: 'Tous' },
    { key: 'double', label: 'Sortie Double' },
    { key: 'straight', label: 'Sortie Simple' }
  ],
  cricket: [
    { key: 'all', label: 'Tous' },
    { key: 'classic', label: 'Classique' },
    { key: 'cutthroat', label: 'Cut-Throat' }
  ],
  horloge: [
    { key: 'all', label: 'Tous' },
    { key: 'classic', label: 'Classique' },
    { key: 'fast', label: 'Rapide (D/T)' }
  ],
  bowling: [
    { key: 'all', label: 'Tous' },
    { key: '10', label: '10 manches' },
    { key: '5', label: '5 manches' }
  ]
};

function getVariantMeta(mode, variantKey) {
  const list = MODE_VARIANTS[mode];
  if (!list) return null;
  return list.find((v) => v.key === variantKey) || list[0];
}

function getStatStorageKey(mode, variantKey) {
  const list = MODE_VARIANTS[mode];
  if (!list || !variantKey || variantKey === 'all') return mode;
  return list.some((v) => v.key === variantKey) ? `${mode}__${variantKey}` : mode;
}

function resolveGameVariant(game) {
  if (game.mode === '501' || game.mode === '301') {
    return game.outMode === 'straight' ? 'straight' : 'double';
  }
  if (game.mode === 'cricket') {
    return game.cricketVariant === 'cutthroat' ? 'cutthroat' : 'classic';
  }
  if (game.mode === 'horloge') {
    return game.horlogeFast ? 'fast' : 'classic';
  }
  if (game.mode === 'bowling') {
    return (game.bwCourse && game.bwCourse.length === 5) || Number(game.bowlingFrames) === 5 ? '5' : '10';
  }
  if (game.mode === 'minigolf') {
    const h = game.mgCourse && game.mgCourse.length === 18 ? '18' : '9';
    const sc = game.minigolfScoring === 'skins' ? 'skins' : 'stroke';
    const ob = game.mgObstacles !== false ? 'obs' : 'noobs';
    return `${h}_${sc}_${ob}`;
  }
  return null;
}

const MG_ATOMIC_COMBOS = [];
['9', '18'].forEach((h) => {
  ['stroke', 'skins'].forEach((sc) => {
    ['obs', 'noobs'].forEach((ob) => {
      MG_ATOMIC_COMBOS.push({
        key: `${h}_${sc}_${ob}`,
        holes: h,
        scoring: sc,
        obstacles: ob,
        label: `${h}T • ${sc === 'skins' ? 'Trou/trou' : 'Total coups'} • ${ob === 'obs' ? 'Obstacles' : 'Classique'}`
      });
    });
  });
});

function formatMgParDiff(diff) {
  if (diff === null || diff === undefined) return '—';
  if (diff === 0) return 'E';
  return diff > 0 ? `+${diff}` : `${diff}`;
}

function getMatchingMgCombos(filter) {
  const f = filter || { holes: 'all', scoring: 'all', obstacles: 'all' };
  return MG_ATOMIC_COMBOS.filter((c) =>
    (f.holes === 'all' || c.holes === f.holes)
    && (f.scoring === 'all' || c.scoring === f.scoring)
    && (f.obstacles === 'all' || c.obstacles === f.obstacles)
  );
}

function isMgFilterAll(filter) {
  const f = filter || {};
  return (f.holes || 'all') === 'all'
    && (f.scoring || 'all') === 'all'
    && (f.obstacles || 'all') === 'all';
}

export function formatRecord(wins, games, draws = 0) {
  const w = Math.max(0, wins || 0);
  const d = Math.max(0, draws || 0);
  const g = Math.max(0, games || 0);
  const losses = Math.max(0, g - w - d);
  const pct = g > 0 ? Math.round((w / g) * 100) : 0;
  if (d === 0) return `${w}V • ${losses}D (${pct}%)`;
  return `${w}V·${d}N·${losses}D (${pct}%)`;
}

function formatRecordShort(wins, games, draws = 0) {
  const w = Math.max(0, wins || 0);
  const d = Math.max(0, draws || 0);
  const g = Math.max(0, games || 0);
  const losses = Math.max(0, g - w - d);
  if (d === 0) return `${w}V • ${losses}D`;
  return `${w}V·${d}N·${losses}D`;
}

function mergeModeStatBuckets(container, keys) {
  const merged = ensureModeStat({ _tmp: {} }, '_tmp');
  merged.mgBestParDiff = null;
  let found = 0;
  keys.forEach((sk) => {
    const raw = container && container[sk];
    if (!raw || !raw.games) return;
    found += 1;
    SUM_STAT_FIELDS.forEach((f) => {
      merged[f] += Number(raw[f] || 0);
    });
    if ((raw.bestHit || 0) > merged.bestHit) merged.bestHit = raw.bestHit;
    if ((raw.bestVisit || 0) > merged.bestVisit) merged.bestVisit = raw.bestVisit;
    if ((raw.bestCheckout || 0) > merged.bestCheckout) merged.bestCheckout = raw.bestCheckout;
    if ((raw.bestStreak || 0) > merged.bestStreak) merged.bestStreak = raw.bestStreak;
    if ((raw.streak || 0) > merged.streak) merged.streak = raw.streak;
    if ((raw.mgBestSkinPot || 0) > merged.mgBestSkinPot) merged.mgBestSkinPot = raw.mgBestSkinPot;
    if ((raw.bestDarts || 0) > 0 && (merged.bestDarts === 0 || raw.bestDarts < merged.bestDarts)) {
      merged.bestDarts = raw.bestDarts;
    }
    if ((raw.mgBestScore || 0) > 0) {
      const rDiff = typeof raw.mgBestParDiff === 'number'
        ? raw.mgBestParDiff
        : ((raw.mgBestScore || 0) - (raw.mgBestPar || 0));
      if (
        merged.mgBestScore === 0
        || merged.mgBestParDiff === null
        || rDiff < merged.mgBestParDiff
        || (rDiff === merged.mgBestParDiff && raw.mgBestScore < merged.mgBestScore)
      ) {
        merged.mgBestScore = raw.mgBestScore;
        merged.mgBestPar = raw.mgBestPar || 0;
        merged.mgBestParDiff = rDiff;
      }
    }
    Object.entries(raw.h2h || {}).forEach(([opp, rec]) => {
      if (!merged.h2h[opp]) merged.h2h[opp] = { games: 0, wins: 0, draws: 0 };
      merged.h2h[opp].games += rec.games || 0;
      merged.h2h[opp].wins += rec.wins || 0;
      merged.h2h[opp].draws += rec.draws || 0;
    });
  });
  return found > 0 && merged.games > 0 ? merged : null;
}

function getMgFilterLabel(filter) {
  const f = filter || {};
  const parts = [];
  if (f.holes && f.holes !== 'all') parts.push(`${f.holes}T`);
  if (f.scoring && f.scoring !== 'all') parts.push(f.scoring === 'skins' ? 'Trou par trou' : 'Total coups');
  if (f.obstacles && f.obstacles !== 'all') parts.push(f.obstacles === 'obs' ? 'Avec obstacles' : 'Classique');
  return parts.join(' • ');
}

const MODE_CONFIG = {
  '501': {
    label: '501',
    desc: 'Classement 501 (solo & équipes) — moyenne 3 flèches, checkouts et bulles.',
    sorts: [
      { key: 'wins', label: 'Victoires' },
      { key: 'winRate', label: '% V' },
      { key: 'avg', label: 'Moy. 3 fl.' },
      { key: 'bestVisit', label: 'Record' },
      { key: 'bulls', label: 'Bulles 🎯' }
    ]
  },
  '301': {
    label: '301',
    desc: 'Classement 301 (solo & équipes) — moyenne 3 flèches, checkouts et bulles.',
    sorts: [
      { key: 'wins', label: 'Victoires' },
      { key: 'winRate', label: '% V' },
      { key: 'avg', label: 'Moy. 3 fl.' },
      { key: 'bestVisit', label: 'Record' },
      { key: 'bulls', label: 'Bulles 🎯' }
    ]
  },
  cricket: {
    label: 'Cricket',
    desc: 'Classement Cricket — MPR (marques par volée de 3 flèches) et bulles.',
    sorts: [
      { key: 'wins', label: 'Victoires' },
      { key: 'winRate', label: '% V' },
      { key: 'mpr', label: 'MPR' },
      { key: 'bulls', label: 'Bulles 🎯' },
      { key: 'games', label: 'Parties' }
    ]
  },
  horloge: {
    label: "Tour de l'Horloge",
    desc: "Classement Horloge — record du plus petit nombre de flèches pour finir.",
    sorts: [
      { key: 'wins', label: 'Victoires' },
      { key: 'winRate', label: '% V' },
      { key: 'bestDarts', label: 'Record fl.' },
      { key: 'avgWinDarts', label: 'Moy. fl.' },
      { key: 'games', label: 'Parties' }
    ]
  },
  custom: {
    label: 'Duel 3 fléchettes',
    desc: 'Classement Duel 3 fléchettes — séries, manches et face-à-face (H2H).',
    sorts: [
      { key: 'wins', label: 'Victoires' },
      { key: 'winRate', label: '% V' },
      { key: 'bestStreak', label: 'Série' },
      { key: 'legsRate', label: 'Manches' },
      { key: 'games', label: 'Parties' }
    ]
  },
  ko: {
    label: 'Boxe',
    desc: 'Classement Boxe (50/100/150 PV) — dégâts infligés, coups critiques (> 30 PV) et H2H.',
    sorts: [
      { key: 'wins', label: 'Victoires' },
      { key: 'winRate', label: '% V' },
      { key: 'bestHit', label: 'Max coup' },
      { key: 'crits', label: 'Critiques' },
      { key: 'bestStreak', label: 'Série' }
    ]
  },
  naval: {
    label: 'Bataille navale',
    desc: 'Classement Bataille navale — précision de tir, navires coulés, one-shots et H2H.',
    sorts: [
      { key: 'wins', label: 'Victoires' },
      { key: 'winRate', label: '% V' },
      { key: 'navalAcc', label: 'Précision' },
      { key: 'oneShots', label: '1-coup' },
      { key: 'bestDarts', label: 'Record fl.' }
    ]
  },
  decathlon: {
    label: 'Party',
    desc: 'Classement Party — victoires, podiums, manches gagnées et défis parfaits (sans points).',
    sorts: [
      { key: 'wins', label: 'Victoires' },
      { key: 'winRate', label: '% V' },
      { key: 'roundsWon', label: 'Manches' },
      { key: 'perfectRounds', label: 'Parfaits' },
      { key: 'bestStreak', label: 'Série' }
    ]
  },
  minigolf: {
    label: 'Mini-Golf',
    desc: 'Classement Mini-Golf — écart au Par, moyenne par trou, Hole-in-One, points trou par trou et obstacles.',
    sorts: [
      { key: 'wins', label: 'Victoires' },
      { key: 'winRate', label: '% V' },
      { key: 'mgBestDiff', label: 'Record Par' },
      { key: 'mgAvgHole', label: 'Moy./trou' },
      { key: 'mgHios', label: 'HIO 🕳️' }
    ]
  },
  bowling: {
    label: 'Bowling',
    desc: 'Classement Bowling — record de points, moyenne par manche, Strikes, Spares et séries.',
    sorts: [
      { key: 'wins', label: 'Victoires' },
      { key: 'winRate', label: '% V' },
      { key: 'bwBestScore', label: 'Record pts' },
      { key: 'bwAvgFrame', label: 'Moy./manche' },
      { key: 'bwStrikes', label: 'Strikes (X)' }
    ]
  }
};

export function initStats() {
  try {
    const st = safeLoad(KEYS.stats, {});
    state.playerStats = (st && typeof st === 'object') ? st : {};
  } catch (e) {
    state.playerStats = {};
  }
}

export function ensureStat(name) {
  if (!state.playerStats[name]) {
    state.playerStats[name] = {
      games: 0,
      wins: 0,
      podiums: 0,
      x01Darts: 0,
      x01Points: 0,
      bestVisit: 0,
      bulls: 0,
      byMode: {},
      botGames: 0,
      botWins: 0,
      botByMode: {},
      botByLevel: {}
    };
  }
  const s = state.playerStats[name];
  if (!s.byMode) s.byMode = {};
  if (!s.botByMode) s.botByMode = {};
  if (!s.botByLevel || typeof s.botByLevel !== 'object') s.botByLevel = {};
  if (s.botGames === undefined) s.botGames = 0;
  if (s.botWins === undefined) s.botWins = 0;
  return s;
}

function ensureModeStat(container, mode) {
  if (!container[mode] || typeof container[mode] !== 'object') {
    container[mode] = {};
  }
  const m = container[mode];
  if (m.games === undefined) m.games = 0;
  if (m.wins === undefined) m.wins = 0;
  if (m.draws === undefined) m.draws = 0;
  if (m.podiums === undefined) m.podiums = 0;
  if (m.darts === undefined) m.darts = 0;
  if (m.points === undefined) m.points = 0;
  if (m.bestVisit === undefined) m.bestVisit = 0;
  if (m.bulls === undefined) m.bulls = 0;
  if (m.tons === undefined) m.tons = 0;
  if (m.bestCheckout === undefined) m.bestCheckout = 0;
  if (m.hits === undefined) m.hits = 0;
  if (m.bestDarts === undefined) m.bestDarts = 0;
  if (m.winDarts === undefined) m.winDarts = 0;
  if (m.winCountWithDarts === undefined) m.winCountWithDarts = 0;
  if (m.legsWon === undefined) m.legsWon = 0;
  if (m.legsLost === undefined) m.legsLost = 0;
  if (m.streak === undefined) m.streak = 0;
  if (m.bestStreak === undefined) m.bestStreak = 0;
  if (m.totalDmgDealt === undefined) m.totalDmgDealt = 0;
  if (m.bestHit === undefined) m.bestHit = 0;
  if (m.crits === undefined) m.crits = 0;
  if (m.shipsSunk === undefined) m.shipsSunk = 0;
  if (m.shipsLost === undefined) m.shipsLost = 0;
  if (m.navalHits === undefined) m.navalHits = 0;
  if (m.navalShots === undefined) m.navalShots = 0;
  if (m.oneShots === undefined) m.oneShots = 0;
  if (m.roundsWon === undefined) m.roundsWon = 0;
  if (m.roundsPlayed === undefined) m.roundsPlayed = 0;
  if (m.perfectRounds === undefined) m.perfectRounds = 0;
  if (m.mgHolesPlayed === undefined) m.mgHolesPlayed = 0;
  if (m.mgTotalStrokes === undefined) m.mgTotalStrokes = 0;
  if (m.mgTotalPar === undefined) m.mgTotalPar = 0;
  if (m.mgMultiGames === undefined) m.mgMultiGames = 0;
  if (m.mgMultiWins === undefined) m.mgMultiWins = 0;
  if (m.mgHios === undefined) m.mgHios = 0;
  if (m.mgBirdies === undefined) m.mgBirdies = 0;
  if (m.mgMisses === undefined) m.mgMisses = 0;
  if (m.mgSkins === undefined) m.mgSkins = 0;
  if (m.mgBestSkinPot === undefined) m.mgBestSkinPot = 0;
  if (m.mgWaterCount === undefined) m.mgWaterCount = 0;
  if (m.mgRampHits === undefined) m.mgRampHits = 0;
  if (m.mgBestScore === undefined) m.mgBestScore = 0;
  if (m.mgBestPar === undefined) m.mgBestPar = 0;
  if (m.mgBestParDiff === undefined) m.mgBestParDiff = null;
  if (m.bwFramesPlayed === undefined) m.bwFramesPlayed = 0;
  if (m.bwTotalScore === undefined) m.bwTotalScore = 0;
  if (m.bwBestScore === undefined) m.bwBestScore = 0;
  if (m.bwMultiGames === undefined) m.bwMultiGames = 0;
  if (m.bwMultiWins === undefined) m.bwMultiWins = 0;
  if (m.bwStrikes === undefined) m.bwStrikes = 0;
  if (m.bwSpares === undefined) m.bwSpares = 0;
  if (m.bwSpareChances === undefined) m.bwSpareChances = 0;
  if (m.bwGutters === undefined) m.bwGutters = 0;
  if (m.bwTotalPins === undefined) m.bwTotalPins = 0;
  if (m.bwBestStreak === undefined) m.bwBestStreak = 0;
  if (!m.h2h || typeof m.h2h !== 'object') m.h2h = {};
  return m;
}

function getEffectivePos(item, fallbackIdx) {
  return (typeof item?.p?.rank === 'number' && item.p.rank >= 1) ? (item.p.rank - 1) : fallbackIdx;
}

function applyModeEntry(ms, game, pos, rankingCount, data) {
  const firstPlaceCount = (data && typeof data.firstPlaceCount === 'number') ? data.firstPlaceCount : 1;
  const isSoloScoreMode = (game.mode === 'minigolf' || game.mode === 'bowling') && rankingCount < 2;
  const isCoFirst = rankingCount > 1 && pos === 0 && firstPlaceCount > 1;
  const isSoleWin = rankingCount > 1 && pos === 0 && firstPlaceCount === 1;
  ms.games += 1;
  if (!isSoloScoreMode) {
    if (isSoleWin || (rankingCount === 1 && pos === 0)) ms.wins += 1;
    else if (isCoFirst) ms.draws = (ms.draws || 0) + 1;
  }
  if (pos < 3 && rankingCount >= 3) ms.podiums += 1;

  if (game.mode === '501' || game.mode === '301') {
    ms.darts += data.darts || 0;
    ms.points += data.points || 0;
    ms.bulls += data.bulls || 0;
    ms.tons += data.tons || 0;
    if ((data.bestVisit || 0) > ms.bestVisit) ms.bestVisit = data.bestVisit;
    if ((data.bestCheckout || 0) > ms.bestCheckout) ms.bestCheckout = data.bestCheckout;
    if (data.recordLegs) {
      ms.legsWon += data.legsWon || 0;
      ms.legsLost += data.legsLost || 0;
    }
  } else if (game.mode === 'cricket') {
    ms.darts += data.darts || 0;
    ms.hits += data.hits || 0;
    ms.bulls += data.bulls || 0;
  } else if (game.mode === 'horloge') {
    const darts = data.darts || 0;
    ms.darts += darts;
    if (data.completed && darts > 0) {
      if (ms.bestDarts === 0 || darts < ms.bestDarts) ms.bestDarts = darts;
    }
    if (pos === 0 && darts > 0) {
      ms.winDarts += darts;
      ms.winCountWithDarts += 1;
    }
  } else if (game.mode === 'custom') {
    ms.darts += data.darts || 0;
    ms.points += data.points || 0;
    if ((data.bestVisit || 0) > ms.bestVisit) ms.bestVisit = data.bestVisit;
    ms.legsWon += data.legsWon || 0;
    ms.legsLost += data.legsLost || 0;
    ms.streak = pos === 0 ? (ms.streak + 1) : 0;
    if (ms.streak > ms.bestStreak) ms.bestStreak = ms.streak;

    applyH2hEntries(ms, pos, data.opponents);
  } else if (game.mode === 'ko') {
    ms.darts += data.darts || 0;
    ms.points += data.points || 0;
    if ((data.bestVisit || 0) > ms.bestVisit) ms.bestVisit = data.bestVisit;
    ms.totalDmgDealt += data.damageDealt || 0;
    if ((data.bestHit || 0) > ms.bestHit) ms.bestHit = data.bestHit;
    ms.crits += data.crits || 0;
    ms.streak = pos === 0 ? (ms.streak + 1) : 0;
    if (ms.streak > ms.bestStreak) ms.bestStreak = ms.streak;

    applyH2hEntries(ms, pos, data.opponents);
  } else if (game.mode === 'naval') {
    const darts = data.darts || 0;
    ms.darts += darts;
    ms.navalHits += data.navalHits || 0;
    ms.navalShots += data.navalShots || 0;
    ms.shipsSunk += data.shipsSunk || 0;
    ms.shipsLost += data.shipsLost || 0;
    ms.oneShots += data.oneShots || 0;
    if (pos === 0 && darts > 0 && (ms.bestDarts === 0 || darts < ms.bestDarts)) {
      ms.bestDarts = darts;
    }
    ms.streak = pos === 0 ? (ms.streak + 1) : 0;
    if (ms.streak > ms.bestStreak) ms.bestStreak = ms.streak;

    applyH2hEntries(ms, pos, data.opponents);
  } else if (game.mode === 'decathlon') {
    ms.roundsWon += data.roundsWon || 0;
    ms.roundsPlayed += data.roundsPlayed || 0;
    ms.perfectRounds += data.perfectRounds || 0;
    ms.streak = pos === 0 ? (ms.streak + 1) : 0;
    if (ms.streak > ms.bestStreak) ms.bestStreak = ms.streak;

    applyH2hEntries(ms, pos, data.opponents);
  } else if (game.mode === 'minigolf') {
    const holesCount = data.mgHolesPlayed || 0;
    const strokes = data.mgTotalStrokes || 0;
    const par = data.mgTotalPar || 0;
    const diff = strokes - par;
    ms.darts += data.darts || 0;
    ms.mgHolesPlayed += holesCount;
    ms.mgTotalStrokes += strokes;
    ms.mgTotalPar += par;
    if (rankingCount >= 2) {
      ms.mgMultiGames += 1;
      if (isSoleWin) ms.mgMultiWins += 1;
    }
    ms.mgHios += data.mgHios || 0;
    ms.mgBirdies += data.mgBirdies || 0;
    ms.mgMisses += data.mgMisses || 0;
    ms.mgSkins += data.mgSkins || 0;
    if ((data.mgBestSkinPot || 0) > ms.mgBestSkinPot) ms.mgBestSkinPot = data.mgBestSkinPot;
    ms.mgWaterCount += data.mgWaterCount || 0;
    ms.mgRampHits += data.mgRampHits || 0;
    if (holesCount > 0) {
      if (
        ms.mgBestScore === 0
        || ms.mgBestParDiff === null
        || diff < ms.mgBestParDiff
        || (diff === ms.mgBestParDiff && strokes < ms.mgBestScore)
      ) {
        ms.mgBestScore = strokes;
        ms.mgBestPar = par;
        ms.mgBestParDiff = diff;
      }
    }
    applyH2hEntries(ms, pos, data.opponents);
  } else if (game.mode === 'bowling') {
    const score = data.bwScore || 0;
    const frames = data.bwFramesPlayed || 0;
    ms.darts += data.darts || 0;
    ms.bwFramesPlayed += frames;
    ms.bwTotalScore += score;
    if (score > ms.bwBestScore) ms.bwBestScore = score;
    if (rankingCount >= 2) {
      ms.bwMultiGames += 1;
      if (isSoleWin) ms.bwMultiWins += 1;
    }
    ms.bwStrikes += data.bwStrikes || 0;
    ms.bwSpares += data.bwSpares || 0;
    ms.bwSpareChances += data.bwSpareChances || 0;
    ms.bwGutters += data.bwGutters || 0;
    ms.bwTotalPins += data.bwTotalPins || 0;
    if ((data.bwBestStreak || 0) > ms.bwBestStreak) ms.bwBestStreak = data.bwBestStreak;
    applyH2hEntries(ms, pos, data.opponents);
  }
}

function applyH2hEntries(ms, pos, opponents) {
  if (!Array.isArray(opponents)) return;
  opponents.forEach((opp) => {
    const isObj = opp && typeof opp === 'object';
    const oppName = isObj ? opp.name : opp;
    const oppPos = isObj ? opp.oppPos : undefined;
    if (!oppName) return;
    if (!ms.h2h[oppName]) ms.h2h[oppName] = { games: 0, wins: 0, draws: 0 };
    if (ms.h2h[oppName].draws === undefined) ms.h2h[oppName].draws = 0;
    ms.h2h[oppName].games += 1;
    if (oppPos !== undefined && pos === oppPos) {
      ms.h2h[oppName].draws += 1;
    } else if (oppPos !== undefined ? (pos < oppPos) : (pos === 0)) {
      ms.h2h[oppName].wins += 1;
    }
  });
}

function buildPlayerEntryData(game, p, opp, totalLegsAll, isBot1v1, effPosByName = null, firstPlaceCount = 1) {
  return {
    darts: p.totalDarts,
    points: p.totalPoints,
    bestVisit: p.bestVisit,
    bulls: p.bulls,
    tons: p.tons || 0,
    bestCheckout: p.bestCheckout || 0,
    hits: p.cricketHits || 0,
    completed: p.rank !== null,
    recordLegs: !!isBot1v1,
    legsWon: p.legs || 0,
    legsLost: Math.max(0, totalLegsAll - (p.legs || 0)),
    damageDealt: p.damageDealt || 0,
    bestHit: p.bestHit || 0,
    crits: p.crits || 0,
    navalHits: p.navalHits || 0,
    navalShots: p.navalShots || 0,
    shipsSunk: opp ? (opp.ships || []).filter((s) => s.hp <= 0).length : 0,
    shipsLost: (p.ships || []).filter((s) => s.hp <= 0).length,
    oneShots: p.navalOneShots || 0,
    roundsWon: p.legs || 0,
    roundsPlayed: game.legsToWin || 0,
    perfectRounds: p.perfectRounds || 0,
    mgHolesPlayed: (p.mgHoles || []).length,
    mgTotalStrokes: p.mgTotalStrokes || 0,
    mgTotalPar: p.mgTotalPar || 0,
    mgHios: p.mgHios || 0,
    mgBirdies: p.mgBirdies || 0,
    mgMisses: p.mgMisses || 0,
    mgSkins: p.mgSkins || 0,
    mgBestSkinPot: p.mgBestSkinPot || 0,
    mgWaterCount: p.mgWaterCount || 0,
    mgRampHits: p.mgRampHits || 0,
    bwFramesPlayed: Array.isArray(p.bwFrames) ? p.bwFrames.length : 0,
    bwScore: p.bwConfirmedScore || p.score || 0,
    bwStrikes: p.bwStrikes || 0,
    bwSpares: p.bwSpares || 0,
    bwSpareChances: p.bwSpareChances || 0,
    bwGutters: p.bwGutters || 0,
    bwTotalPins: p.bwTotalPins || 0,
    bwBestStreak: p.bwBestStreak || 0,
    firstPlaceCount,
    opponents: game.players
      .filter((pl) => pl.name !== p.name)
      .map((pl) => ({ name: pl.name, oppPos: effPosByName ? effPosByName.get(pl.name) : undefined }))
  };
}

function getStatStorageKeyForMatch(mKey, variantKey) {
  if (!variantKey || variantKey === 'all') return mKey;
  if (mKey === 'minigolf') return `${mKey}__${variantKey}`;
  return getStatStorageKey(mKey, variantKey);
}

export function recordMatchStats(game, ranking) {
  const mKey = game.mode;
  const variantKey = resolveGameVariant(game);
  const statKeys = variantKey ? [mKey, getStatStorageKeyForMatch(mKey, variantKey)] : [mKey];
  const botPlayer = game.players.find((p) => p.isBot);
  const isBotMatch = !!botPlayer;
  const isBot1v1 = isBotMatch && !game.isTeamMode && game.players.length === 2;

  const effPosByName = new Map();
  let firstPlaceCount = 0;
  ranking.forEach((item, pos) => {
    const eff = getEffectivePos(item, pos);
    if (eff === 0) firstPlaceCount += 1;
    if (item && item.p && item.p.name) {
      effPosByName.set(item.p.name, eff);
    }
  });

  if (game.isTeamMode) {
    ranking.forEach((item, pos) => {
      const effPos = getEffectivePos(item, pos);
      const isSoleWin = ranking.length === 1 ? effPos === 0 : (effPos === 0 && firstPlaceCount === 1);
      (item.p.members || []).forEach((mem) => {
        const st = ensureStat(mem);
        const ist = game.indivStats[mem] || {
          darts: 0, points: 0, bestVisit: 0, bulls: 0, tons: 0, bestCheckout: 0
        };
        const istWithMeta = { ...ist, firstPlaceCount };
        st.games += 1;
        if (isSoleWin) st.wins += 1;
        if (effPos < 3 && ranking.length >= 3) st.podiums += 1;
        st.x01Darts += ist.darts;
        st.x01Points += ist.points;
        if (ist.bestVisit > st.bestVisit) st.bestVisit = ist.bestVisit;
        st.bulls += ist.bulls;

        statKeys.forEach((sk) => {
          const ms = ensureModeStat(st.byMode, sk);
          applyModeEntry(ms, game, effPos, ranking.length, istWithMeta);
        });
      });
    });
  } else if (isBotMatch) {
    const botDiff = (botPlayer.botDifficulty && BOT_LEVELS[botPlayer.botDifficulty])
      ? botPlayer.botDifficulty
      : 'intermediaire';
    const totalLegsAll = game.players.reduce((sum, pl) => sum + (pl.legs || 0), 0);
    ranking.forEach((item, pos) => {
      const p = item.p;
      if (p.isBot) return;
      const effPos = getEffectivePos(item, pos);
      const isSoleWin = ranking.length === 1 ? effPos === 0 : (effPos === 0 && firstPlaceCount === 1);
      const st = ensureStat(p.name);
      st.botGames += 1;
      if (isSoleWin) st.botWins += 1;

      const opp = game.players.find((pl) => pl.name !== p.name);
      const entryData = buildPlayerEntryData(game, p, opp, totalLegsAll, isBot1v1, effPosByName, firstPlaceCount);

      if (!st.botByLevel[botDiff] || typeof st.botByLevel[botDiff] !== 'object') {
        st.botByLevel[botDiff] = {};
      }
      statKeys.forEach((sk) => {
        const bms = ensureModeStat(st.botByMode, sk);
        applyModeEntry(bms, game, effPos, ranking.length, entryData);

        const lms = ensureModeStat(st.botByLevel[botDiff], sk);
        applyModeEntry(lms, game, effPos, ranking.length, entryData);
      });
    });
  } else {
    const totalLegsAll = game.players.reduce((sum, pl) => sum + (pl.legs || 0), 0);
    ranking.forEach((item, pos) => {
      const p = item.p;
      const effPos = getEffectivePos(item, pos);
      const isSoleWin = ranking.length === 1 ? effPos === 0 : (effPos === 0 && firstPlaceCount === 1);
      const opp = game.players.find((pl) => pl.name !== p.name);
      const st = ensureStat(p.name);
      st.games += 1;
      if (isSoleWin && !((game.mode === 'minigolf' || game.mode === 'bowling') && ranking.length < 2)) st.wins += 1;
      if (effPos < 3 && ranking.length >= 3) st.podiums += 1;
      if (game.mode === '501' || game.mode === '301') {
        st.x01Darts += p.totalDarts;
        st.x01Points += p.totalPoints;
        if (p.bestVisit > st.bestVisit) st.bestVisit = p.bestVisit;
        st.bulls += p.bulls;
      }

      const entryData = buildPlayerEntryData(game, p, opp, totalLegsAll, false, effPosByName, firstPlaceCount);
      statKeys.forEach((sk) => {
        const ms = ensureModeStat(st.byMode, sk);
        applyModeEntry(ms, game, effPos, ranking.length, entryData);
      });
    });
  }
  safeSave(KEYS.stats, state.playerStats);
}

export function setStatsMode(mode) {
  if (!MODE_CONFIG[mode]) return;
  state.statsMode = mode;
  state.statsVariant = 'all';
  const allowedSorts = getAllowedSorts(mode).map((s) => s.key);
  if (!allowedSorts.includes(state.statsSort)) {
    state.statsSort = 'wins';
  }
  renderStatsView();
  playSound('dart');
}

export function setStatsVariant(variant) {
  const mode = state.statsMode || '501';
  const list = MODE_VARIANTS[mode];
  state.statsVariant = (list && list.some((v) => v.key === variant)) ? variant : 'all';
  renderStatsView();
  playSound('dart');
}

export function setStatsMgFilter(key, val) {
  if (!state.statsMgFilter) state.statsMgFilter = { holes: 'all', scoring: 'all', obstacles: 'all' };
  const validMap = {
    holes: ['all', '9', '18'],
    scoring: ['all', 'stroke', 'skins'],
    obstacles: ['all', 'obs', 'noobs']
  };
  if (validMap[key] && validMap[key].includes(val)) {
    state.statsMgFilter[key] = val;
  }
  renderStatsView();
  playSound('dart');
}

export function toggleMgFilters() {
  state.statsMgFiltersOpen = !state.statsMgFiltersOpen;
  renderStatsView();
  playSound('dart');
}

export function setStatsScope(scope) {
  state.statsScope = scope === 'bot' ? 'bot' : 'human';
  renderStatsView();
  playSound('dart');
}

export function setStatsBotDiff(diff) {
  state.statsBotDiff = BOT_DIFF_KEYS.includes(diff) ? diff : 'all';
  renderStatsView();
  playSound('dart');
}

export function setStatsSort(k) {
  state.statsSort = k;
  renderStatsView();
  playSound('dart');
}

function getAllowedSorts(mode) {
  const cfg = MODE_CONFIG[mode] || MODE_CONFIG['501'];
  return cfg.sorts;
}

function buildVariantBar(mode) {
  const row = document.getElementById('stats-variant-row');
  const seg = document.getElementById('stats-variant-seg');
  const mgRow = document.getElementById('stats-mg-filters');
  if (mgRow) {
    if (mode !== 'minigolf') {
      mgRow.classList.add('hidden');
      mgRow.innerHTML = '';
    } else {
      const f = state.statsMgFilter || { holes: 'all', scoring: 'all', obstacles: 'all' };
      const activeSummary = getMgFilterLabel(f) || 'Tous';
      const isFiltered = !isMgFilterAll(f);
      const isOpen = !!state.statsMgFiltersOpen;
      mgRow.classList.remove('hidden');
      mgRow.innerHTML = `
        <button type="button" class="mg-filter-toggle ${isFiltered ? 'is-filtered' : ''} ${isOpen ? 'is-open' : ''}" data-action="toggle-mg-filters" aria-expanded="${isOpen ? 'true' : 'false'}">
          <span>🎛️ Filtres : <strong>${esc(activeSummary)}</strong></span>
          <span class="mg-filter-caret">${isOpen ? '▴' : '▾'}</span>
        </button>
        ${isOpen ? `
        <div class="mg-filter-drawer">
          <div class="mg-filter-group">
            <span class="mg-filter-lbl">Format</span>
            <div class="seg-group">
              ${[
                { k: 'all', l: 'Tous' },
                { k: '9', l: '9 trous' },
                { k: '18', l: '18 trous' }
              ].map((o) => `<button type="button" class="seg-btn ${f.holes === o.k ? 'active' : ''}" data-action="stats-mg-filter" data-k="holes" data-v="${o.k}">${o.l}</button>`).join('')}
            </div>
          </div>
          <div class="mg-filter-group">
            <span class="mg-filter-lbl">Scoring</span>
            <div class="seg-group">
              ${[
                { k: 'all', l: 'Tous' },
                { k: 'stroke', l: 'Total coups' },
                { k: 'skins', l: 'Trou par trou' }
              ].map((o) => `<button type="button" class="seg-btn ${f.scoring === o.k ? 'active' : ''}" data-action="stats-mg-filter" data-k="scoring" data-v="${o.k}">${o.l}</button>`).join('')}
            </div>
          </div>
          <div class="mg-filter-group">
            <span class="mg-filter-lbl">Obstacles</span>
            <div class="seg-group">
              ${[
                { k: 'all', l: 'Tous' },
                { k: 'obs', l: 'Activés' },
                { k: 'noobs', l: 'Classique' }
              ].map((o) => `<button type="button" class="seg-btn ${f.obstacles === o.k ? 'active' : ''}" data-action="stats-mg-filter" data-k="obstacles" data-v="${o.k}">${o.l}</button>`).join('')}
            </div>
          </div>
        </div>` : ''}
      `;
    }
  }
  if (!row || !seg) return;
  const list = MODE_VARIANTS[mode];
  if (!list) {
    row.classList.add('hidden');
    state.statsVariant = 'all';
    seg.innerHTML = '';
    return;
  }
  if (!list.some((v) => v.key === state.statsVariant)) {
    state.statsVariant = 'all';
  }
  row.classList.remove('hidden');
  seg.innerHTML = list.map((v) => `
    <button type="button" class="seg-btn ${state.statsVariant === v.key ? 'active' : ''}" data-action="stats-variant" data-variant="${v.key}">${esc(v.label)}</button>
  `).join('');
}

function buildSortBar(mode) {
  const seg = document.getElementById('stats-sort-seg');
  if (!seg) return;
  const sorts = getAllowedSorts(mode);
  if (!sorts.some((s) => s.key === state.statsSort)) {
    state.statsSort = sorts[0].key;
  }
  seg.innerHTML = sorts.map((s) => `
    <button type="button" class="seg-btn ${state.statsSort === s.key ? 'active' : ''}" data-action="sort-stats" data-sort="${s.key}">${esc(s.label)}</button>
  `).join('');
}

export function enrichRow(name, rawMs, mode) {
  const ms = ensureModeStat({ [mode]: { ...rawMs } }, mode);
  const draws = Math.max(0, ms.draws || 0);
  const losses = Math.max(0, ms.games - ms.wins - draws);
  const rate = ms.games > 0 ? Math.round((ms.wins / ms.games) * 100) : 0;
  const avg = ms.darts > 0 ? (ms.points / ms.darts) * 3 : 0;
  const mpr = ms.darts > 0 ? (ms.hits / ms.darts) * 3 : 0;
  const avgWinDarts = ms.winCountWithDarts > 0 ? (ms.winDarts / ms.winCountWithDarts) : 0;
  const totalLegs = ms.legsWon + ms.legsLost;
  const legsRate = totalLegs > 0 ? Math.round((ms.legsWon / totalLegs) * 100) : 0;
  const navalDenom = ms.navalShots > 0 ? ms.navalShots : ms.darts;
  const navalAcc = navalDenom > 0 ? Math.round((ms.navalHits / navalDenom) * 100) : 0;
  const roundRate = ms.roundsPlayed > 0 ? Math.round((ms.roundsWon / ms.roundsPlayed) * 100) : 0;
  const mgAvgHole = ms.mgHolesPlayed > 0 ? (ms.mgTotalStrokes / ms.mgHolesPlayed) : 0;
  const mgAvgStrokes = ms.games > 0 ? (ms.mgTotalStrokes / ms.games) : 0;
  const mgAvgDiff = ms.games > 0 ? ((ms.mgTotalStrokes - ms.mgTotalPar) / ms.games) : 0;
  const mgMultiLosses = Math.max(0, ms.mgMultiGames - ms.mgMultiWins - draws);
  const mgMultiRate = ms.mgMultiGames > 0 ? Math.round((ms.mgMultiWins / ms.mgMultiGames) * 100) : 0;
  const mgHioPct = ms.mgHolesPlayed > 0 ? Math.round((ms.mgHios / ms.mgHolesPlayed) * 100) : 0;
  const mgUnderParPct = ms.mgHolesPlayed > 0 ? Math.round((ms.mgBirdies / ms.mgHolesPlayed) * 100) : 0;
  const mgMissPct = ms.mgHolesPlayed > 0 ? Math.round((ms.mgMisses / ms.mgHolesPlayed) * 100) : 0;
  const bwAvgScore = ms.games > 0 ? (ms.bwTotalScore / ms.games) : 0;
  const bwAvgFrame = ms.bwFramesPlayed > 0 ? (ms.bwTotalScore / ms.bwFramesPlayed) : 0;
  const bwMultiLosses = Math.max(0, ms.bwMultiGames - ms.bwMultiWins - draws);
  const bwMultiRate = ms.bwMultiGames > 0 ? Math.round((ms.bwMultiWins / ms.bwMultiGames) * 100) : 0;
  const bwSparePct = ms.bwSpareChances > 0 ? Math.round((ms.bwSpares / ms.bwSpareChances) * 100) : 0;
  const bwGutterPct = ms.darts > 0 ? Math.round((ms.bwGutters / ms.darts) * 100) : 0;
  return {
    name,
    ms,
    draws,
    losses,
    rate,
    avg,
    mpr,
    avgWinDarts,
    totalLegs,
    legsRate,
    navalAcc,
    roundRate,
    mgAvgHole,
    mgAvgStrokes,
    mgAvgDiff,
    mgMultiLosses,
    mgMultiRate,
    mgHioPct,
    mgUnderParPct,
    mgMissPct,
    bwAvgScore,
    bwAvgFrame,
    bwMultiLosses,
    bwMultiRate,
    bwSparePct,
    bwGutterPct
  };
}

function sortRows(rows, sortKey, mode, scope) {
  const useX01BotLegs = scope === 'bot' && (mode === '501' || mode === '301');
  const getWinsVal = (r) => {
    if (mode === 'minigolf') return r.ms.mgMultiWins;
    if (mode === 'bowling') return r.ms.bwMultiWins;
    return (useX01BotLegs && r.totalLegs > 0) ? r.ms.legsWon : r.ms.wins;
  };
  const getRateVal = (r) => {
    if (mode === 'minigolf') return r.ms.mgMultiGames > 0 ? r.mgMultiRate : -1;
    if (mode === 'bowling') return r.ms.bwMultiGames > 0 ? r.bwMultiRate : -1;
    return (useX01BotLegs && r.totalLegs > 0) ? r.legsRate : r.rate;
  };

  rows.sort((a, b) => {
    if (sortKey === 'wins') {
      return getWinsVal(b) - getWinsVal(a)
        || getRateVal(b) - getRateVal(a)
        || (mode === 'minigolf'
          ? ((a.mgAvgHole || 99) - (b.mgAvgHole || 99))
          : (mode === 'bowling' ? (b.ms.bwBestScore - a.ms.bwBestScore || b.bwAvgFrame - a.bwAvgFrame) : (b.ms.games - a.ms.games)));
    }
    if (sortKey === 'winRate') return getRateVal(b) - getRateVal(a) || getWinsVal(b) - getWinsVal(a) || b.ms.games - a.ms.games;
    if (sortKey === 'bwBestScore') return b.ms.bwBestScore - a.ms.bwBestScore || b.bwAvgFrame - a.bwAvgFrame || b.ms.bwStrikes - a.ms.bwStrikes;
    if (sortKey === 'bwAvgFrame') return b.bwAvgFrame - a.bwAvgFrame || b.bwAvgScore - a.bwAvgScore || b.ms.bwBestScore - a.ms.bwBestScore;
    if (sortKey === 'bwStrikes') return b.ms.bwStrikes - a.ms.bwStrikes || b.ms.bwBestStreak - a.ms.bwBestStreak || b.ms.bwBestScore - a.ms.bwBestScore;
    if (sortKey === 'mgBestDiff') {
      const ad = a.ms.mgBestParDiff !== null ? a.ms.mgBestParDiff : 9999;
      const bd = b.ms.mgBestParDiff !== null ? b.ms.mgBestParDiff : 9999;
      return ad - bd || (a.ms.mgBestScore || 9999) - (b.ms.mgBestScore || 9999) || (a.mgAvgHole || 99) - (b.mgAvgHole || 99);
    }
    if (sortKey === 'mgAvgHole') {
      const av = a.mgAvgHole > 0 ? a.mgAvgHole : 999;
      const bv = b.mgAvgHole > 0 ? b.mgAvgHole : 999;
      return av - bv || b.ms.mgHios - a.ms.mgHios;
    }
    if (sortKey === 'mgHios') return b.ms.mgHios - a.ms.mgHios || b.mgUnderParPct - a.mgUnderParPct || (a.mgAvgHole || 99) - (b.mgAvgHole || 99);
    if (sortKey === 'avg') return b.avg - a.avg || b.ms.wins - a.ms.wins;
    if (sortKey === 'bestVisit') return b.ms.bestVisit - a.ms.bestVisit || b.avg - a.avg;
    if (sortKey === 'bulls') return b.ms.bulls - a.ms.bulls || b.ms.wins - a.ms.wins;
    if (sortKey === 'mpr') return b.mpr - a.mpr || b.ms.wins - a.ms.wins;
    if (sortKey === 'bestDarts') {
      const av = a.ms.bestDarts > 0 ? a.ms.bestDarts : 99999;
      const bv = b.ms.bestDarts > 0 ? b.ms.bestDarts : 99999;
      return av - bv || b.ms.wins - a.ms.wins;
    }
    if (sortKey === 'avgWinDarts') {
      const av = a.avgWinDarts > 0 ? a.avgWinDarts : 99999;
      const bv = b.avgWinDarts > 0 ? b.avgWinDarts : 99999;
      return av - bv || b.ms.wins - a.ms.wins;
    }
    if (sortKey === 'bestStreak') return b.ms.bestStreak - a.ms.bestStreak || b.ms.streak - a.ms.streak || b.ms.wins - a.ms.wins;
    if (sortKey === 'legsRate') return b.legsRate - a.legsRate || b.ms.legsWon - a.ms.legsWon;
    if (sortKey === 'bestHit') return b.ms.bestHit - a.ms.bestHit || b.ms.crits - a.ms.crits;
    if (sortKey === 'crits') return b.ms.crits - a.ms.crits || b.ms.bestHit - a.ms.bestHit;
    if (sortKey === 'navalAcc') return b.navalAcc - a.navalAcc || b.ms.wins - a.ms.wins;
    if (sortKey === 'oneShots') return b.ms.oneShots - a.ms.oneShots || b.ms.shipsSunk - a.ms.shipsSunk;
    if (sortKey === 'roundsWon') return b.ms.roundsWon - a.ms.roundsWon || b.roundRate - a.roundRate;
    if (sortKey === 'perfectRounds') return b.ms.perfectRounds - a.ms.perfectRounds || b.ms.wins - a.ms.wins;
    if (sortKey === 'games') return b.ms.games - a.ms.games || b.ms.wins - a.ms.wins;
    return a.name.localeCompare(b.name, 'fr');
  });
}

function formatRankPill(idx) {
  const pos = idx + 1;
  if (pos === 1) return '<span class="stats-rank-pill top-1">🥇 1</span>';
  if (pos === 2) return '<span class="stats-rank-pill top-2">🥈 2</span>';
  if (pos === 3) return '<span class="stats-rank-pill top-3">🥉 3</span>';
  return `<span class="stats-rank-pill">#${pos}</span>`;
}

function renderCardBadges(row, mode, scope) {
  const { ms, avg, mpr, avgWinDarts, legsRate, totalLegs, navalAcc, roundRate } = row;
  const winBadge = `<span class="badge badge-green badge-vnd">🏆 ${formatRecord(ms.wins, ms.games, ms.draws || 0)}</span>`;

  if (mode === '501' || mode === '301') {
    const primaryBadge = (scope === 'bot' && totalLegs > 0)
      ? `<span class="badge badge-green">🏆 ${ms.legsWon}V • ${ms.legsLost}D manches (${legsRate}%)</span>`
      : winBadge;
    return `
      ${primaryBadge}
      <span class="badge badge-muted">Moy. ${ms.darts > 0 ? avg.toFixed(1) : '—'}</span>
      <span class="badge badge-amber">🎯 ${ms.bulls}</span>
      ${ms.bestVisit > 0 ? `<span class="badge badge-muted">Rec. ${ms.bestVisit}</span>` : ''}
    `;
  }
  if (mode === 'cricket') {
    return `
      ${winBadge}
      <span class="badge badge-blue">MPR ${ms.darts > 0 ? mpr.toFixed(2) : '—'}</span>
      <span class="badge badge-amber">🎯 ${ms.bulls}</span>
    `;
  }
  if (mode === 'horloge') {
    return `
      ${winBadge}
      <span class="badge badge-purple">Record ${ms.bestDarts > 0 ? ms.bestDarts + ' fl.' : '—'}</span>
      <span class="badge badge-muted">Moy. ${avgWinDarts > 0 ? avgWinDarts.toFixed(1) + ' fl.' : '—'}</span>
    `;
  }
  if (mode === 'ko') {
    const streakBadge = ms.streak >= 2
      ? `<span class="badge badge-amber">🔥 Série ${ms.streak}</span>`
      : `<span class="badge badge-muted">Série max ${ms.bestStreak}</span>`;
    return `
      ${winBadge}
      <span class="badge badge-red">🥊 Max -${ms.bestHit} PV</span>
      <span class="badge badge-amber">💥 ${ms.crits} crit${ms.crits > 1 ? 's' : ''}</span>
      ${streakBadge}
    `;
  }
  if (mode === 'naval') {
    return `
      ${winBadge}
      <span class="badge badge-blue">Précision ${ms.darts > 0 ? navalAcc + '%' : '—'}</span>
      <span class="badge badge-muted">⚓ ${ms.shipsSunk} coulés</span>
      ${ms.oneShots > 0 ? `<span class="badge badge-amber">💥 ${ms.oneShots} 1-coup</span>` : ''}
      ${ms.bestDarts > 0 ? `<span class="badge badge-purple">Rec. ${ms.bestDarts} fl.</span>` : ''}
    `;
  }
  if (mode === 'decathlon') {
    const streakBadge = ms.streak >= 2
      ? `<span class="badge badge-amber">🔥 Série ${ms.streak}</span>`
      : `<span class="badge badge-muted">Série max ${ms.bestStreak}</span>`;
    return `
      ${winBadge}
      <span class="badge badge-purple">🏅 ${ms.roundsWon} manche${ms.roundsWon > 1 ? 's' : ''} (${roundRate}%)</span>
      ${ms.perfectRounds > 0 ? `<span class="badge badge-amber">🌟 ${ms.perfectRounds} parfait${ms.perfectRounds > 1 ? 's' : ''}</span>` : ''}
      ${streakBadge}
    `;
  }
  if (mode === 'minigolf') {
    const { mgAvgHole, mgMultiLosses, mgMultiRate, mgHioPct } = row;
    const primary = ms.mgMultiGames > 0
      ? `<span class="badge badge-green badge-vnd">🏆 ${formatRecord(ms.mgMultiWins, ms.mgMultiGames, ms.draws || 0)}</span>`
      : `<span class="badge badge-muted">⛳ ${ms.games} partie${ms.games > 1 ? 's' : ''} (Solo)</span>`;
    const recBadge = ms.mgBestScore > 0
      ? `<span class="badge badge-amber">⛳ Rec. ${ms.mgBestScore} (${formatMgParDiff(ms.mgBestParDiff)})</span>`
      : '';
    const avgBadge = `<span class="badge badge-blue">${ms.mgHolesPlayed > 0 ? mgAvgHole.toFixed(2) + '/trou' : '—'}</span>`;
    const hioBadge = ms.mgHios > 0
      ? `<span class="badge badge-purple">🕳️ ${ms.mgHios} HIO (${mgHioPct}%)</span>`
      : '';
    return `${primary}${recBadge}${avgBadge}${hioBadge}`;
  }
  if (mode === 'bowling') {
    const { bwAvgFrame, bwMultiLosses, bwMultiRate } = row;
    const primary = ms.bwMultiGames > 0
      ? `<span class="badge badge-green badge-vnd">🏆 ${formatRecord(ms.bwMultiWins, ms.bwMultiGames, ms.draws || 0)}</span>`
      : `<span class="badge badge-muted">🎳 ${ms.games} partie${ms.games > 1 ? 's' : ''} (Solo)</span>`;
    const recBadge = ms.games > 0
      ? `<span class="badge badge-amber">🎳 Rec. ${ms.bwBestScore}</span>`
      : '';
    const avgBadge = `<span class="badge badge-blue">${ms.bwFramesPlayed > 0 ? bwAvgFrame.toFixed(1) + '/manche' : '—'}</span>`;
    return `${primary}${recBadge}${avgBadge}`;
  }
  // custom (Duel 3 Flèches — sans bulles)
  const streakBadge = ms.streak >= 2
    ? `<span class="badge badge-amber">🔥 Série ${ms.streak}</span>`
    : `<span class="badge badge-muted">Série max ${ms.bestStreak}</span>`;
  const legsBadge = totalLegs > 0
    ? `<span class="badge badge-muted">${ms.legsWon}M-${ms.legsLost}M (${legsRate}%)</span>`
    : `<span class="badge badge-muted">${ms.games} duel${ms.games > 1 ? 's' : ''}</span>`;
  return `${winBadge}${streakBadge}${legsBadge}`;
}

function formatBotLevelHighlight(row, mode) {
  const { ms, avg, mpr, avgWinDarts, navalAcc, roundRate, totalLegs, legsRate } = row;
  if (mode === '501' || mode === '301') {
    return ms.darts > 0 ? `Moy. ${avg.toFixed(1)}` : '—';
  }
  if (mode === 'cricket') return ms.darts > 0 ? `MPR ${mpr.toFixed(2)}` : '—';
  if (mode === 'horloge') return ms.bestDarts > 0 ? `Rec. ${ms.bestDarts} fl.` : (avgWinDarts > 0 ? `Moy. ${avgWinDarts.toFixed(1)} fl.` : '—');
  if (mode === 'ko') return `Max -${ms.bestHit} PV`;
  if (mode === 'naval') return ms.darts > 0 ? `Préc. ${navalAcc}%` : '—';
  if (mode === 'decathlon') return `${ms.roundsWon}M (${roundRate}%)`;
  if (mode === 'minigolf') {
    return ms.mgBestScore > 0 ? `Rec. ${ms.mgBestScore} (${formatMgParDiff(ms.mgBestParDiff)})` : '—';
  }
  if (mode === 'bowling') {
    return ms.games > 0 ? `Rec. ${ms.bwBestScore} pts` : '—';
  }
  return totalLegs > 0 ? `${ms.legsWon}M-${ms.legsLost}M (${legsRate}%)` : `${ms.games} duel${ms.games > 1 ? 's' : ''}`;
}

function formatStatRowScore(r, mode, scope) {
  if (scope === 'bot' && (mode === '501' || mode === '301') && r.totalLegs > 0) {
    return `<strong>${r.ms.legsWon}V • ${r.ms.legsLost}D manches</strong><span class="stat-mode-sub">(${r.legsRate}% • ${esc(formatBotLevelHighlight(r, mode))})</span>`;
  }
  if (mode === 'minigolf') {
    if (r.ms.mgMultiGames > 0) {
      return `<strong>${formatRecordShort(r.ms.mgMultiWins, r.ms.mgMultiGames, r.ms.draws || 0)}</strong><span class="stat-mode-sub">(${r.mgMultiRate}% • ${esc(formatBotLevelHighlight(r, mode))})</span>`;
    }
    return `<strong>${r.ms.games} partie${r.ms.games > 1 ? 's' : ''}</strong><span class="stat-mode-sub">(Solo • ${esc(formatBotLevelHighlight(r, mode))})</span>`;
  }
  if (mode === 'bowling') {
    if (r.ms.bwMultiGames > 0) {
      return `<strong>${formatRecordShort(r.ms.bwMultiWins, r.ms.bwMultiGames, r.ms.draws || 0)}</strong><span class="stat-mode-sub">(${r.bwMultiRate}% • ${esc(formatBotLevelHighlight(r, mode))})</span>`;
    }
    return `<strong>${r.ms.games} partie${r.ms.games > 1 ? 's' : ''}</strong><span class="stat-mode-sub">(Solo • ${esc(formatBotLevelHighlight(r, mode))})</span>`;
  }
  return `<strong>${formatRecordShort(r.ms.wins, r.ms.games, r.ms.draws || 0)}</strong><span class="stat-mode-sub">(${r.rate}% • ${esc(formatBotLevelHighlight(r, mode))})</span>`;
}

function getContainerForScope(st, scope, botDiff) {
  if (!st) return null;
  if (scope === 'human') return st.byMode;
  if (botDiff === 'all') return st.botByMode;
  return st.botByLevel && st.botByLevel[botDiff];
}

function getPlayerRawBucket(st, mode, variant, scope, botDiff, mgFilter) {
  const container = getContainerForScope(st, scope, botDiff);
  if (!container) return null;
  if (mode === 'minigolf') {
    const f = mgFilter || state.statsMgFilter;
    if (isMgFilterAll(f) && container.minigolf) return container.minigolf;
    const keys = getMatchingMgCombos(f).map((c) => `minigolf__${c.key}`);
    return mergeModeStatBuckets(container, keys);
  }
  const storageKey = getStatStorageKey(mode, variant);
  return container[storageKey];
}

function renderMinigolfVariantBreakdown(name, scope, botDiff) {
  const st = state.playerStats[name];
  const container = getContainerForScope(st, scope, botDiff);
  if (!container) return '';
  const rows = MG_ATOMIC_COMBOS.map((c) => {
    const raw = container[`minigolf__${c.key}`];
    if (!raw || !raw.games) return '';
    const r = enrichRow(name, raw, 'minigolf');
    return `
      <div class="stat-mode-row stat-variant-row">
        <span class="stat-row-label">⛳ <strong>${esc(c.label)}</strong></span>
        <div class="stat-row-val">${formatStatRowScore(r, 'minigolf', scope)}</div>
      </div>
    `;
  }).filter(Boolean);
  if (!rows.length) return '';
  return `
    <div style="margin-top:8px;">
      <div class="section-label" style="margin-bottom:4px;">📋 Détail par variante</div>
      ${rows.join('')}
    </div>
  `;
}

function renderVariantBreakdown(name, mode, scope, botDiff) {
  const variants = MODE_VARIANTS[mode];
  if (!variants) return '';
  const st = state.playerStats[name];
  if (!st) return '';

  const rows = variants
    .filter((v) => v.key !== 'all')
    .map((v) => {
      const raw = getPlayerRawBucket(st, mode, v.key, scope, botDiff);
      if (!raw || !raw.games) return '';
      const r = enrichRow(name, raw, mode);
      return `
        <div class="stat-mode-row stat-variant-row">
          <span class="stat-row-label">📋 <strong>${esc(v.label)}</strong></span>
          <div class="stat-row-val">${formatStatRowScore(r, mode, scope)}</div>
        </div>
      `;
    })
    .filter(Boolean);

  if (!rows.length) return '';
  return `
    <div style="margin-top:8px;">
      <div class="section-label" style="margin-bottom:4px;">📋 Détail par variante</div>
      ${rows.join('')}
    </div>
  `;
}

function renderBotLevelBreakdown(name, mode, variant) {
  const st = state.playerStats[name];
  if (!st || !st.botByLevel) return '';
  const levelRows = BOT_DIFF_KEYS.map((diff) => {
    const raw = getPlayerRawBucket(st, mode, variant, 'bot', diff, state.statsMgFilter);
    if (!raw || !raw.games) return '';
    const r = enrichRow(name, raw, mode);
    const lbl = BOT_LEVELS[diff].label;
    return `
      <div class="stat-mode-row">
        <span>🤖 <strong>${esc(lbl)}</strong></span>
        <div>${formatStatRowScore(r, mode, 'bot')}</div>
      </div>
    `;
  }).filter(Boolean);

  if (!levelRows.length) return '';
  return `
    <div style="margin-top:8px;">
      <div class="section-label" style="margin-bottom:4px;">🤖 Détail par niveau de Bot</div>
      ${levelRows.join('')}
    </div>
  `;
}

function renderExpandedDetails(row, mode, variant, scope, botDiff) {
  const { ms, avg, mpr, avgWinDarts, navalAcc, roundRate, rate, totalLegs, legsRate } = row;
  let kpis = '';
  let extraHtml = '';

  if (mode === '501' || mode === '301') {
    const lastKpi = scope === 'bot'
      ? `<div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--cyan);">${ms.legsWon} / ${ms.legsLost}</div><div class="stats-kpi-lbl">Manches V / D (${totalLegs > 0 ? legsRate + '%' : '—'})</div></div>`
      : `<div class="stats-kpi-box"><div class="stats-kpi-val">${ms.podiums}</div><div class="stats-kpi-lbl">Podiums</div></div>`;
    kpis = `
      <div class="stats-kpi-grid">
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--green);">${ms.bestVisit || '—'}</div><div class="stats-kpi-lbl">Record volée</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--cyan);">${ms.bestCheckout || '—'}</div><div class="stats-kpi-lbl">Meilleur finish</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--amber);">${ms.tons}</div><div class="stats-kpi-lbl">Volées 100+</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val">${ms.darts > 0 ? avg.toFixed(1) : '—'}</div><div class="stats-kpi-lbl">Moy. 3 fl.</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val">${ms.bulls}</div><div class="stats-kpi-lbl">Bulles 🎯</div></div>
        ${lastKpi}
      </div>
    `;
  } else if (mode === 'cricket') {
    kpis = `
      <div class="stats-kpi-grid">
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--blue);">${ms.darts > 0 ? mpr.toFixed(2) : '—'}</div><div class="stats-kpi-lbl">MPR (3 fl.)</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--green);">${ms.hits}</div><div class="stats-kpi-lbl">Marques</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--amber);">${ms.bulls}</div><div class="stats-kpi-lbl">Bulles 🎯</div></div>
      </div>
    `;
  } else if (mode === 'horloge') {
    kpis = `
      <div class="stats-kpi-grid">
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--purple);">${ms.bestDarts > 0 ? ms.bestDarts : '—'}</div><div class="stats-kpi-lbl">Record (fl.)</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--green);">${avgWinDarts > 0 ? avgWinDarts.toFixed(1) : '—'}</div><div class="stats-kpi-lbl">Moy. victoire</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val">${ms.darts}</div><div class="stats-kpi-lbl">Flèches total</div></div>
      </div>
    `;
  } else if (mode === 'ko') {
    kpis = `
      <div class="stats-kpi-grid">
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--red);">-${ms.bestHit} PV</div><div class="stats-kpi-lbl">Plus gros coup</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--amber);">${ms.crits}</div><div class="stats-kpi-lbl">Coups critiques</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--green);">${ms.totalDmgDealt} PV</div><div class="stats-kpi-lbl">Dégâts infligés</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val">${ms.bestStreak}</div><div class="stats-kpi-lbl">Série max</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val">${ms.darts > 0 ? avg.toFixed(1) : '—'}</div><div class="stats-kpi-lbl">Moy. 3 fl.</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val">${ms.bestVisit || '—'}</div><div class="stats-kpi-lbl">Record round</div></div>
      </div>
    `;

    extraHtml = renderH2hBlock(ms.h2h, '🥊');
  } else if (mode === 'naval') {
    kpis = `
      <div class="stats-kpi-grid">
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--cyan);">${ms.darts > 0 ? navalAcc + '%' : '—'}</div><div class="stats-kpi-lbl">Précision tir</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--green);">${ms.shipsSunk}</div><div class="stats-kpi-lbl">Navires coulés</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--red);">${ms.shipsLost}</div><div class="stats-kpi-lbl">Pertes subies</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--amber);">${ms.oneShots}</div><div class="stats-kpi-lbl">Coulés en 1 coup</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--purple);">${ms.bestDarts > 0 ? ms.bestDarts + ' fl.' : '—'}</div><div class="stats-kpi-lbl">Victoire record</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val">${ms.bestStreak}</div><div class="stats-kpi-lbl">Série max</div></div>
      </div>
    `;

    extraHtml = renderH2hBlock(ms.h2h, '⚓');
  } else if (mode === 'decathlon') {
    kpis = `
      <div class="stats-kpi-grid">
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--green);">${rate}%</div><div class="stats-kpi-lbl">% Victoires</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--purple);">${ms.roundsWon}</div><div class="stats-kpi-lbl">Manches gagnées</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--cyan);">${roundRate}%</div><div class="stats-kpi-lbl">% Manches</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--amber);">${ms.perfectRounds}</div><div class="stats-kpi-lbl">Défis parfaits</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val">${ms.podiums}</div><div class="stats-kpi-lbl">Podiums</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val">${ms.bestStreak}</div><div class="stats-kpi-lbl">Série max</div></div>
      </div>
    `;

    extraHtml = renderH2hBlock(ms.h2h, '🎪');
  } else if (mode === 'minigolf') {
    const { mgAvgHole, mgAvgStrokes, mgAvgDiff, mgMultiRate, mgHioPct, mgUnderParPct, mgMissPct } = row;
    const avgDiffSign = mgAvgDiff > 0 ? `+${mgAvgDiff.toFixed(1)}` : (Math.abs(mgAvgDiff) < 0.05 ? 'E' : mgAvgDiff.toFixed(1));
    const mgFilter = state.statsMgFilter || {};
    const showSkins = ms.mgSkins > 0 || mgFilter.scoring === 'skins';
    const showObs = ms.mgWaterCount > 0 || ms.mgRampHits > 0 || mgFilter.obstacles === 'obs';

    kpis = `
      <div class="stats-kpi-grid">
        <div class="stats-kpi-box"><div class="stats-kpi-val">${ms.games}</div><div class="stats-kpi-lbl">Parties jouées</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--green);">${ms.mgMultiGames > 0 ? `${ms.mgMultiWins} (${mgMultiRate}%)` : 'Solo'}</div><div class="stats-kpi-lbl">Victoires (multi)</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--amber);">${ms.mgBestScore > 0 ? `${ms.mgBestScore} (${formatMgParDiff(ms.mgBestParDiff)})` : '—'}</div><div class="stats-kpi-lbl">Record (vs Par)</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val">${ms.games > 0 ? `${mgAvgStrokes.toFixed(1)} (${avgDiffSign})` : '—'}</div><div class="stats-kpi-lbl">Score moyen</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--cyan);">${ms.mgHolesPlayed > 0 ? mgAvgHole.toFixed(2) : '—'}</div><div class="stats-kpi-lbl">Moy. / trou</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--purple);">${ms.mgHios} (${mgHioPct}%)</div><div class="stats-kpi-lbl">Hole-in-One</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--green);">${mgUnderParPct}%</div><div class="stats-kpi-lbl">Sous le Par (≤2)</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:#fca5a5;">${mgMissPct}%</div><div class="stats-kpi-lbl">Taux de ratés (5+)</div></div>
        ${showSkins ? `<div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--amber);">${ms.mgSkins} pts${ms.mgBestSkinPot > 1 ? ` (max ${ms.mgBestSkinPot})` : ''}</div><div class="stats-kpi-lbl">Points (Trou/trou)</div></div>` : ''}
        ${showObs ? `<div class="stats-kpi-box"><div class="stats-kpi-val" style="color:#7dd3fc;">💧 ${ms.mgWaterCount}</div><div class="stats-kpi-lbl">Pénalités eau</div></div>` : ''}
        ${showObs ? `<div class="stats-kpi-box"><div class="stats-kpi-val" style="color:#fde68a;">🌟 ${ms.mgRampHits}</div><div class="stats-kpi-lbl">Rampes réussies</div></div>` : ''}
      </div>
    `;

    extraHtml = renderH2hBlock(ms.h2h, '⛳');
  } else if (mode === 'bowling') {
    const { bwAvgScore, bwAvgFrame, bwMultiRate, bwSparePct, bwGutterPct } = row;
    kpis = `
      <div class="stats-kpi-grid">
        <div class="stats-kpi-box"><div class="stats-kpi-val">${ms.games}</div><div class="stats-kpi-lbl">Parties jouées</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--green);">${ms.bwMultiGames > 0 ? `${ms.bwMultiWins} (${bwMultiRate}%)` : 'Solo'}</div><div class="stats-kpi-lbl">Victoires (multi)</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--amber);">${ms.games > 0 ? `${ms.bwBestScore} pts` : '—'}</div><div class="stats-kpi-lbl">Record score</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val">${ms.games > 0 ? `${bwAvgScore.toFixed(1)} pts` : '—'}</div><div class="stats-kpi-lbl">Score moyen</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--cyan);">${ms.bwFramesPlayed > 0 ? `${bwAvgFrame.toFixed(1)} pts` : '—'}</div><div class="stats-kpi-lbl">Moy. / manche</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--purple);">${ms.bwStrikes}</div><div class="stats-kpi-lbl">Strikes <span class="bw-sym-x">X</span></div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:#7dd3fc;">${ms.bwSpares}${ms.bwSpareChances > 0 ? ` (${bwSparePct}%)` : ''}</div><div class="stats-kpi-lbl">Spares <span class="bw-sym-sp">/</span></div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--amber);">${ms.bwBestStreak}</div><div class="stats-kpi-lbl">Série Strikes max</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val">${ms.bwTotalPins}</div><div class="stats-kpi-lbl">Quilles tombées</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:#fca5a5;">${ms.bwGutters}${ms.darts > 0 ? ` (${bwGutterPct}%)` : ''}</div><div class="stats-kpi-lbl">Rigoles 💨</div></div>
      </div>
    `;

    extraHtml = renderH2hBlock(ms.h2h, '🎳');
  } else {
    // Duel 3 Flèches
    kpis = `
      <div class="stats-kpi-grid">
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--amber);">${ms.bestStreak}</div><div class="stats-kpi-lbl">Série max</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--green);">${ms.legsWon} / ${ms.legsLost}</div><div class="stats-kpi-lbl">Manches V / D</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val">${ms.darts > 0 ? avg.toFixed(1) : '—'}</div><div class="stats-kpi-lbl">Moy. 3 fl.</div></div>
      </div>
    `;

    extraHtml = renderH2hBlock(ms.h2h, '⚔️');
  }

  const variantHtml = mode === 'minigolf'
    ? (isMgFilterAll(state.statsMgFilter) ? renderMinigolfVariantBreakdown(row.name, scope, botDiff) : '')
    : ((variant === 'all' && MODE_VARIANTS[mode]) ? renderVariantBreakdown(row.name, mode, scope, botDiff) : '');
  const botLevelHtml = (scope === 'bot' && botDiff === 'all')
    ? renderBotLevelBreakdown(row.name, mode, variant)
    : '';
  const isFilteredVariant = mode === 'minigolf' ? !isMgFilterAll(state.statsMgFilter) : (variant !== 'all');

  const multiG = mode === 'minigolf' ? ms.mgMultiGames : (mode === 'bowling' ? ms.bwMultiGames : ms.games);
  const drawKpi = (ms.draws || 0) > 0
    ? `<div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--muted);">${ms.draws} (${multiG > 0 ? Math.round((ms.draws / multiG) * 100) : 0}%)</div><div class="stats-kpi-lbl">Égalités</div></div>`
    : '';
  const kpisWithDraws = drawKpi ? kpis.replace(/<\/div>\s*$/, `${drawKpi}</div>`) : kpis;

  return `
    <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border);">
      ${kpisWithDraws}
      ${extraHtml}
      ${variantHtml}
      ${botLevelHtml}
      <div style="margin-top:10px;display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;">
        <button class="btn-danger btn-sm" data-action="delete-player-mode-stat" data-name="${esc(row.name)}" data-mode="${mode}" data-variant="${esc(variant)}" data-scope="${scope}" data-diff="${esc(botDiff)}">🗑️ Effacer ${isFilteredVariant ? 'cette variante' : 'ce mode'}</button>
      </div>
    </div>
  `;
}

function renderBotSummaryCard(mode, variant, botDiff) {
  if (mode !== '501' && mode !== '301') return '';
  const storageKey = getStatStorageKey(mode, variant);
  const diffs = botDiff === 'all' ? BOT_DIFF_KEYS : [botDiff];
  const botRows = diffs.map((diff) => {
    let matches = 0;
    let botLegsWon = 0;
    let botLegsLost = 0;
    Object.values(state.playerStats).forEach((st) => {
      const raw = st.botByLevel && st.botByLevel[diff] && st.botByLevel[diff][storageKey];
      if (!raw || !raw.games) return;
      matches += raw.games || 0;
      botLegsWon += raw.legsLost || 0;
      botLegsLost += raw.legsWon || 0;
    });
    if (!matches) return '';
    const totalLegs = botLegsWon + botLegsLost;
    const legRate = totalLegs > 0 ? Math.round((botLegsWon / totalLegs) * 100) : 0;
    const legTxt = totalLegs > 0
      ? `<strong>${botLegsWon}V • ${botLegsLost}D manches</strong><span class="stat-mode-sub">(${legRate}%)</span>`
      : '<span class="stat-mode-sub">Aucune manche enregistrée</span>';
    return `
      <div class="stat-mode-row">
        <span><strong>${esc(BOT_LEVELS[diff].name)}</strong></span>
        <div>${legTxt}</div>
      </div>
    `;
  }).filter(Boolean);

  if (!botRows.length) return '';
  const vMeta = getVariantMeta(mode, variant);
  const vTxt = vMeta && variant !== 'all' ? ` • ${vMeta.label}` : '';
  return `
    <div class="card" style="margin-top:4px;margin-bottom:10px;padding:12px 14px;">
      <div class="section-label" style="margin-bottom:6px;">🤖 Bilan des Bots (${esc(mode)}${esc(vTxt)} — Manches 1v1)</div>
      ${botRows.join('')}
    </div>
  `;
}

export function renderStatsView() {
  const mode = state.statsMode || '501';
  const scope = state.statsScope === 'bot' ? 'bot' : 'human';
  const botDiff = BOT_DIFF_KEYS.includes(state.statsBotDiff) ? state.statsBotDiff : 'all';
  const cfg = MODE_CONFIG[mode] || MODE_CONFIG['501'];

  document.querySelectorAll('#stats-mode-tabs .stats-tab').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode);
  });
  buildVariantBar(mode);
  const variant = MODE_VARIANTS[mode] ? (state.statsVariant || 'all') : 'all';

  document.querySelectorAll('#stats-scope-seg .seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.scope === scope);
  });

  const botDiffRow = document.getElementById('stats-bot-diff-row');
  if (botDiffRow) {
    botDiffRow.classList.toggle('hidden', scope !== 'bot');
  }
  document.querySelectorAll('#stats-bot-diff-seg .seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.diff === botDiff);
  });

  buildSortBar(mode);

  const rows = [];
  Object.keys(state.playerStats).forEach((name) => {
    const s = ensureStat(name);
    const raw = getPlayerRawBucket(s, mode, variant, scope, botDiff);
    if (raw && raw.games > 0) {
      rows.push(enrichRow(name, raw, mode));
    }
  });

  const summaryEl = document.getElementById('stats-mode-summary');
  if (summaryEl) {
    const isBotX01 = scope === 'bot' && (mode === '501' || mode === '301');
    const hasLegs = isBotX01 && rows.some((r) => r.totalLegs > 0);
    const totalWins = rows.reduce((sum, r) => sum + (mode === 'minigolf' ? r.ms.mgMultiWins : (mode === 'bowling' ? r.ms.bwMultiWins : (hasLegs ? r.ms.legsWon : r.ms.wins))), 0);
    const winUnit = hasLegs ? (totalWins > 1 ? 'manches V' : 'manche V') : 'V';
    const scopeTag = scope === 'bot'
      ? (botDiff === 'all' ? 'VS Bot (Tous)' : `VS Bot ${BOT_LEVELS[botDiff].label}`)
      : 'Entre humains';
    const vMeta = getVariantMeta(mode, variant);
    const mgTag = mode === 'minigolf' ? getMgFilterLabel(state.statsMgFilter) : '';
    const variantTag = mgTag ? ` • ${mgTag}` : ((vMeta && variant !== 'all') ? ` • ${vMeta.label}` : '');
    summaryEl.innerHTML = `
      <span>${esc(cfg.desc)}</span>
      <span class="badge ${scope === 'bot' ? 'badge-purple' : 'badge-muted'}">${esc(scopeTag)}${esc(variantTag)} • ${rows.length} joueur${rows.length > 1 ? 's' : ''} • ${totalWins} ${winUnit}</span>
    `;
  }

  const box = document.getElementById('stats-list');
  if (!box) return;

  if (rows.length === 0) {
    const scopeTxt = scope === 'bot'
      ? (botDiff === 'all' ? 'contre le Bot' : `contre le Bot ${BOT_LEVELS[botDiff].label}`)
      : 'entre humains';
    const vMeta = getVariantMeta(mode, variant);
    const mgTag = mode === 'minigolf' ? getMgFilterLabel(state.statsMgFilter) : '';
    const vTxt = mgTag ? ` (${mgTag})` : ((vMeta && variant !== 'all') ? ` (${vMeta.label})` : '');
    box.innerHTML = `<div class="card" style="text-align:center;color:var(--muted);font-size:13px;">Aucune statistique en <strong>${esc(cfg.label)}${esc(vTxt)}</strong> (${esc(scopeTxt)}).</div>`;
    return;
  }

  sortRows(rows, state.statsSort, mode, scope);

  const playerCardsHtml = rows.map((row, idx) => {
    const mgKeyPart = mode === 'minigolf'
      ? `${state.statsMgFilter?.holes || 'all'}-${state.statsMgFilter?.scoring || 'all'}-${state.statsMgFilter?.obstacles || 'all'}`
      : variant;
    const expandKey = `${mode}:${mgKeyPart}:${scope}:${scope === 'bot' ? botDiff : 'all'}:${row.name}`;
    const open = !!state.expandedStats[expandKey];
    return `
      <div class="card stat-card" style="margin-bottom:10px;padding:12px 14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;cursor:pointer;gap:8px;" data-action="toggle-stat-expand" data-key="${esc(expandKey)}">
          <div style="min-width:0;flex:1;">
            <div style="display:flex;align-items:center;gap:7px;">
              ${formatRankPill(idx)}
              <div style="font-size:15px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(row.name)}</div>
            </div>
            <div class="stat-card-badges">
              ${renderCardBadges(row, mode, scope)}
            </div>
          </div>
          <span style="color:var(--muted);flex-shrink:0;">${open ? '▲' : '▼'}</span>
        </div>
        ${open ? renderExpandedDetails(row, mode, variant, scope, scope === 'bot' ? botDiff : 'all') : ''}
      </div>
    `;
  }).join('');

  const botSummaryHtml = scope === 'bot' ? renderBotSummaryCard(mode, variant, botDiff) : '';
  box.innerHTML = playerCardsHtml + botSummaryHtml;
}

const SUM_STAT_FIELDS = [
  'games', 'wins', 'draws', 'podiums', 'darts', 'points', 'bulls', 'tons', 'hits',
  'winDarts', 'winCountWithDarts', 'legsWon', 'legsLost', 'totalDmgDealt',
  'crits', 'shipsSunk', 'shipsLost', 'navalHits', 'navalShots', 'oneShots',
  'roundsWon', 'roundsPlayed', 'perfectRounds',
  'mgHolesPlayed', 'mgTotalStrokes', 'mgTotalPar', 'mgMultiGames',
  'mgMultiWins', 'mgHios', 'mgBirdies', 'mgMisses', 'mgSkins',
  'mgWaterCount', 'mgRampHits',
  'bwFramesPlayed', 'bwTotalScore', 'bwMultiGames', 'bwMultiWins',
  'bwStrikes', 'bwSpares', 'bwSpareChances', 'bwGutters', 'bwTotalPins'
];

export function deleteMinigolfKeysAndRecompute(container, keysToDelete) {
  if (!container) return;
  keysToDelete.forEach((k) => delete container[k]);
  const remKeys = MG_ATOMIC_COMBOS.map((c) => `minigolf__${c.key}`);
  const merged = mergeModeStatBuckets(container, remKeys);
  if (merged) container.minigolf = merged;
  else delete container.minigolf;
}

export function subtractFromAggregate(container, aggKey, deleted, remainingBuckets, h2hNamesToRemove = []) {
  const agg = container && container[aggKey];
  if (!agg || !deleted) return;
  SUM_STAT_FIELDS.forEach((f) => {
    if (typeof agg[f] === 'number' && typeof deleted[f] === 'number') {
      agg[f] = Math.max(0, agg[f] - deleted[f]);
    }
  });
  if (agg.h2h) {
    h2hNamesToRemove.forEach((n) => delete agg.h2h[n]);
  }
  if ((agg.games || 0) <= 0) {
    delete container[aggKey];
    return;
  }
  const rem = remainingBuckets.filter((m) => m && m.games > 0);
  const remGames = rem.reduce((s, m) => s + m.games, 0);
  if (remGames === agg.games) {
    agg.bestVisit = rem.reduce((mx, m) => Math.max(mx, m.bestVisit || 0), 0);
    agg.bestCheckout = rem.reduce((mx, m) => Math.max(mx, m.bestCheckout || 0), 0);
    agg.bestHit = rem.reduce((mx, m) => Math.max(mx, m.bestHit || 0), 0);
    agg.bestStreak = rem.reduce((mx, m) => Math.max(mx, m.bestStreak || 0), 0);
    agg.streak = rem.reduce((mx, m) => Math.max(mx, m.streak || 0), 0);
    agg.bwBestScore = rem.reduce((mx, m) => Math.max(mx, m.bwBestScore || 0), 0);
    agg.bwBestStreak = rem.reduce((mx, m) => Math.max(mx, m.bwBestStreak || 0), 0);
    agg.mgBestSkinPot = rem.reduce((mx, m) => Math.max(mx, m.mgBestSkinPot || 0), 0);
    agg.mgBestScore = 0;
    agg.mgBestPar = 0;
    agg.mgBestParDiff = null;
    rem.forEach((m) => {
      if ((m.mgBestScore || 0) > 0) {
        const mDiff = m.mgBestParDiff !== null && m.mgBestParDiff !== undefined
          ? m.mgBestParDiff
          : ((m.mgBestScore || 0) - (m.mgBestPar || 0));
        if (
          agg.mgBestScore === 0
          || agg.mgBestParDiff === null
          || mDiff < agg.mgBestParDiff
          || (mDiff === agg.mgBestParDiff && m.mgBestScore < agg.mgBestScore)
        ) {
          agg.mgBestScore = m.mgBestScore;
          agg.mgBestPar = m.mgBestPar || 0;
          agg.mgBestParDiff = mDiff;
        }
      }
    });
    const nonZeroDarts = rem.map((m) => m.bestDarts || 0).filter((v) => v > 0);
    agg.bestDarts = nonZeroDarts.length ? Math.min(...nonZeroDarts) : 0;
    const rebuiltH2h = {};
    rem.forEach((m) => {
      Object.entries(m.h2h || {}).forEach(([opp, rec]) => {
        if (h2hNamesToRemove.includes(opp)) return;
        if (!rebuiltH2h[opp]) rebuiltH2h[opp] = { games: 0, wins: 0, draws: 0 };
        rebuiltH2h[opp].games += rec.games || 0;
        rebuiltH2h[opp].wins += rec.wins || 0;
        rebuiltH2h[opp].draws += rec.draws || 0;
      });
    });
    agg.h2h = rebuiltH2h;
  }
}

function deleteModeFamily(container, mode) {
  if (!container) return;
  delete container[mode];
  const prefix = `${mode}__`;
  Object.keys(container).forEach((k) => {
    if (k.startsWith(prefix)) delete container[k];
  });
}

function getRemainingVariantBuckets(container, mode) {
  if (!container || !MODE_VARIANTS[mode]) return [];
  return MODE_VARIANTS[mode]
    .filter((v) => v.key !== 'all')
    .map((v) => container[getStatStorageKey(mode, v.key)]);
}

export function deleteVariantAndSyncAggregate(container, mode, variantKey) {
  if (!container) return null;
  const sk = getStatStorageKey(mode, variantKey);
  const deleted = container[sk];
  delete container[sk];
  subtractFromAggregate(container, mode, deleted, getRemainingVariantBuckets(container, mode));
  return deleted;
}

function recomputePlayerTopTotals(st) {
  let hGames = 0;
  let hWins = 0;
  let bGames = 0;
  let bWins = 0;
  Object.entries(st.byMode || {}).forEach(([k, m]) => {
    if (k.includes('__')) return;
    hGames += m.games || 0;
    hWins += m.wins || 0;
  });
  Object.entries(st.botByMode || {}).forEach(([k, m]) => {
    if (k.includes('__')) return;
    bGames += m.games || 0;
    bWins += m.wins || 0;
  });
  st.games = hGames;
  st.wins = hWins;
  st.botGames = bGames;
  st.botWins = bWins;
}

export function confirmDeletePlayerModeStat(name, mode, scope, botDiff = 'all', variant = 'all') {
  const cfg = MODE_CONFIG[mode] || { label: mode };
  const mgFilter = state.statsMgFilter || { holes: 'all', scoring: 'all', obstacles: 'all' };
  const isMgFiltered = mode === 'minigolf' && !isMgFilterAll(mgFilter);
  const activeVariant = (MODE_VARIANTS[mode] && variant !== 'all') ? variant : 'all';
  const vMeta = getVariantMeta(mode, activeVariant);
  const modeLabel = isMgFiltered
    ? `${cfg.label} (${getMgFilterLabel(mgFilter)})`
    : ((vMeta && activeVariant !== 'all') ? `${cfg.label} (${vMeta.label})` : cfg.label);
  const activeDiff = (scope === 'bot' && BOT_DIFF_KEYS.includes(botDiff)) ? botDiff : 'all';
  const scopeLabel = scope === 'bot'
    ? (activeDiff === 'all' ? 'VS Bot' : `VS Bot ${BOT_LEVELS[activeDiff].label}`)
    : 'entre humains';
  openModal(
    'Effacer ces statistiques ?',
    `Effacer les stats de <strong>${esc(name)}</strong> en <strong>${esc(modeLabel)}</strong> (${esc(scopeLabel)}) ?`,
    [
      { label: 'Annuler', cls: 'btn-secondary' },
      {
        label: 'Effacer',
        cls: 'btn-danger',
        onClick: () => {
          const st = state.playerStats[name];
          if (st) {
            if (isMgFiltered) {
              const delKeys = getMatchingMgCombos(mgFilter).map((c) => `minigolf__${c.key}`);
              if (scope === 'human') {
                deleteMinigolfKeysAndRecompute(st.byMode, delKeys);
              } else {
                const diffsToTouch = activeDiff === 'all' ? BOT_DIFF_KEYS : [activeDiff];
                diffsToTouch.forEach((d) => {
                  if (st.botByLevel && st.botByLevel[d]) {
                    deleteMinigolfKeysAndRecompute(st.botByLevel[d], delKeys);
                  }
                });
                const remAgg = MG_ATOMIC_COMBOS.map((c) => {
                  const fullKey = `minigolf__${c.key}`;
                  const perDiff = BOT_DIFF_KEYS
                    .map((d) => st.botByLevel && st.botByLevel[d] && st.botByLevel[d][fullKey])
                    .filter(Boolean);
                  if (perDiff.length === 0) {
                    if (st.botByMode) delete st.botByMode[fullKey];
                    return null;
                  }
                  const mBucket = mergeModeStatBuckets(
                    perDiff.reduce((acc, obj, i) => { acc[i] = obj; return acc; }, {}),
                    perDiff.map((_, i) => String(i))
                  );
                  if (st.botByMode) {
                    if (mBucket) st.botByMode[fullKey] = mBucket;
                    else delete st.botByMode[fullKey];
                  }
                  return mBucket;
                });
                if (st.botByMode) {
                  const topMg = mergeModeStatBuckets(
                    remAgg.reduce((acc, obj, i) => { if (obj) acc[i] = obj; return acc; }, {}),
                    remAgg.map((obj, i) => (obj ? String(i) : '')).filter(Boolean)
                  );
                  if (topMg) st.botByMode.minigolf = topMg;
                  else delete st.botByMode.minigolf;
                }
              }
            } else if (activeVariant === 'all') {
              if (scope === 'human') {
                deleteModeFamily(st.byMode, mode);
              } else if (activeDiff === 'all') {
                deleteModeFamily(st.botByMode, mode);
                BOT_DIFF_KEYS.forEach((d) => deleteModeFamily(st.botByLevel && st.botByLevel[d], mode));
              } else if (st.botByLevel && st.botByLevel[activeDiff]) {
                if (mode === 'minigolf') {
                  deleteModeFamily(st.botByLevel[activeDiff], 'minigolf');
                  const remAgg = MG_ATOMIC_COMBOS.map((c) => {
                    const fullKey = `minigolf__${c.key}`;
                    const perDiff = BOT_DIFF_KEYS
                      .map((d) => st.botByLevel && st.botByLevel[d] && st.botByLevel[d][fullKey])
                      .filter(Boolean);
                    if (perDiff.length === 0) {
                      if (st.botByMode) delete st.botByMode[fullKey];
                      return null;
                    }
                    const mBucket = mergeModeStatBuckets(
                      perDiff.reduce((acc, obj, i) => { acc[i] = obj; return acc; }, {}),
                      perDiff.map((_, i) => String(i))
                    );
                    if (st.botByMode) {
                      if (mBucket) st.botByMode[fullKey] = mBucket;
                      else delete st.botByMode[fullKey];
                    }
                    return mBucket;
                  });
                  if (st.botByMode) {
                    const topMg = mergeModeStatBuckets(
                      remAgg.reduce((acc, obj, i) => { if (obj) acc[i] = obj; return acc; }, {}),
                      remAgg.map((obj, i) => (obj ? String(i) : '')).filter(Boolean)
                    );
                    if (topMg) st.botByMode.minigolf = topMg;
                    else delete st.botByMode.minigolf;
                  }
                } else {
                  const deleted = st.botByLevel[activeDiff][mode];
                  const deletedVariants = MODE_VARIANTS[mode]
                    ? MODE_VARIANTS[mode]
                        .filter((v) => v.key !== 'all')
                        .map((v) => {
                          const vk = getStatStorageKey(mode, v.key);
                          return { vk, data: st.botByLevel[activeDiff][vk] };
                        })
                    : [];
                  deleteModeFamily(st.botByLevel[activeDiff], mode);
                  const remAgg = BOT_DIFF_KEYS.map((d) => st.botByLevel[d] && st.botByLevel[d][mode]);
                  const oppName = BOT_LEVELS[activeDiff] ? [BOT_LEVELS[activeDiff].name] : [];
                  subtractFromAggregate(st.botByMode, mode, deleted, remAgg, oppName);
                  deletedVariants.forEach(({ vk, data }) => {
                    const vRem = BOT_DIFF_KEYS.map((d) => st.botByLevel[d] && st.botByLevel[d][vk]);
                    subtractFromAggregate(st.botByMode, vk, data, vRem, oppName);
                  });
                }
              }
            } else {
              const vk = getStatStorageKey(mode, activeVariant);
              if (scope === 'human') {
                deleteVariantAndSyncAggregate(st.byMode, mode, activeVariant);
              } else if (activeDiff === 'all') {
                deleteVariantAndSyncAggregate(st.botByMode, mode, activeVariant);
                BOT_DIFF_KEYS.forEach((d) => {
                  if (st.botByLevel && st.botByLevel[d]) {
                    deleteVariantAndSyncAggregate(st.botByLevel[d], mode, activeVariant);
                  }
                });
              } else if (st.botByLevel && st.botByLevel[activeDiff]) {
                const deleted = deleteVariantAndSyncAggregate(st.botByLevel[activeDiff], mode, activeVariant);
                const remVk = BOT_DIFF_KEYS.map((d) => st.botByLevel[d] && st.botByLevel[d][vk]);
                subtractFromAggregate(st.botByMode, vk, deleted, remVk);
                const remBase = BOT_DIFF_KEYS.map((d) => st.botByLevel[d] && st.botByLevel[d][mode]);
                subtractFromAggregate(st.botByMode, mode, deleted, remBase);
              }
            }
            recomputePlayerTopTotals(st);
            if (st.games === 0 && st.botGames === 0) {
              delete state.playerStats[name];
            }
          }
          state.expandedStats = {};
          safeSave(KEYS.stats, state.playerStats);
          renderStatsView();
          playSound('undo');
          showToast(`Stats ${modeLabel} effacées`);
        }
      }
    ]
  );
}

export function confirmResetStats() {
  const mode = state.statsMode || '501';
  const cfg = MODE_CONFIG[mode] || { label: mode };
  openModal(
    'Effacer les statistiques ?',
    `Choisissez d'effacer uniquement le mode <strong>${esc(cfg.label)}</strong> ou toutes les statistiques de tous les joueurs.`,
    [
      {
        label: `Effacer uniquement ${cfg.label}`,
        cls: 'btn-danger',
        onClick: () => {
          Object.keys(state.playerStats).forEach((name) => {
            const st = state.playerStats[name];
            deleteModeFamily(st.byMode, mode);
            deleteModeFamily(st.botByMode, mode);
            BOT_DIFF_KEYS.forEach((d) => deleteModeFamily(st.botByLevel && st.botByLevel[d], mode));
            recomputePlayerTopTotals(st);
            if (st.games === 0 && st.botGames === 0) delete state.playerStats[name];
          });
          state.expandedStats = {};
          safeSave(KEYS.stats, state.playerStats);
          renderStatsView();
          playSound('undo');
          showToast(`Stats ${cfg.label} réinitialisées`);
        }
      },
      {
        label: 'Tout effacer (tous les modes)',
        cls: 'btn-danger',
        onClick: () => {
          state.playerStats = {};
          state.expandedStats = {};
          safeSave(KEYS.stats, state.playerStats);
          renderStatsView();
          playSound('undo');
          showToast('Toutes les statistiques réinitialisées');
        }
      },
      { label: 'Annuler', cls: 'btn-secondary' }
    ],
    true
  );
}

export function bindStatsEvents() {
  const list = document.getElementById('stats-list');
  if (!list) return;
  list.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-action="delete-player-mode-stat"]');
    if (delBtn) {
      e.stopPropagation();
      confirmDeletePlayerModeStat(
        delBtn.dataset.name,
        delBtn.dataset.mode,
        delBtn.dataset.scope,
        delBtn.dataset.diff || 'all',
        delBtn.dataset.variant || 'all'
      );
      return;
    }
    const row = e.target.closest('[data-action="toggle-stat-expand"]');
    if (row) {
      const key = row.dataset.key;
      state.expandedStats[key] = !state.expandedStats[key];
      renderStatsView();
    }
  });
}

/* =====================================================================
   HELPER H2H FACTORISÉ, PROFIL JOUEUR, HISTORIQUE & SAUVEGARDE JSON
===================================================================== */
function renderH2hBlock(h2h, icon, title = 'Face-à-face') {
  const h2hEntries = Object.entries(h2h || {}).sort((a, b) => (b[1].games || 0) - (a[1].games || 0));
  if (h2hEntries.length === 0) return '';
  const h2hRows = h2hEntries.map(([opp, rec]) => {
    const gCount = rec.games || 0;
    const wins = rec.wins || 0;
    const dCount = rec.draws || 0;
    const pct = gCount > 0 ? Math.round((wins / gCount) * 100) : 0;
    return `
      <div class="stat-mode-row h2h-row">
        <span class="h2h-opp">vs <strong>${esc(opp)}</strong></span>
        <div class="h2h-score"><strong>${formatRecordShort(wins, gCount, dCount)}</strong><span class="stat-mode-sub">(${pct}%)</span></div>
      </div>
    `;
  }).join('');
  return `
    <div style="margin-top:6px;">
      <div class="section-label" style="margin-bottom:4px;">${icon} ${esc(title)}</div>
      ${h2hRows}
    </div>
  `;
}

export function computePlayerProfile(name, statsMap) {
  const st = (statsMap && statsMap[name]) || null;
  const empty = {
    name,
    hasData: false,
    multiGames: 0, multiWins: 0, multiLosses: 0, multiRate: 0,
    soloGames: 0,
    botGames: 0, botWins: 0, botLosses: 0, botRate: 0,
    bestMode: null,
    records: [],
    favoriteOpp: null,
    nemesisOpp: null
  };
  if (!st || typeof st !== 'object') return empty;

  let multiGames = 0;
  let multiWins = 0;
  let soloGames = 0;
  const modeCandidates = [];
  const h2hAgg = {};
  const records = [];

  Object.entries(st.byMode || {}).forEach(([modeKey, m]) => {
    if (!m || modeKey.includes('__')) return;
    const gCount = m.games || 0;
    let mGames = gCount;
    let mWins = m.wins || 0;
    if (modeKey === 'minigolf') {
      mGames = m.mgMultiGames || 0;
      mWins = m.mgMultiWins || 0;
      soloGames += Math.max(0, gCount - mGames);
    } else if (modeKey === 'bowling') {
      mGames = m.bwMultiGames || 0;
      mWins = m.bwMultiWins || 0;
      soloGames += Math.max(0, gCount - mGames);
    }
    multiGames += mGames;
    multiWins += mWins;
    if (mGames > 0) {
      const cfg = MODE_CONFIG[modeKey];
      modeCandidates.push({
        mode: modeKey,
        label: cfg ? cfg.label : modeKey,
        games: mGames,
        wins: mWins,
        rate: Math.round((mWins / mGames) * 100)
      });
    }

    Object.entries(m.h2h || {}).forEach(([opp, rec]) => {
      if (!rec || !rec.games) return;
      if (!h2hAgg[opp]) h2hAgg[opp] = { name: opp, games: 0, wins: 0, draws: 0 };
      h2hAgg[opp].games += rec.games || 0;
      h2hAgg[opp].wins += rec.wins || 0;
      h2hAgg[opp].draws += rec.draws || 0;
    });

    if ((modeKey === '501' || modeKey === '301') && m.games > 0) {
      const avg = m.darts > 0 ? ((m.points / m.darts) * 3).toFixed(1) : '—';
      const co = m.bestCheckout > 0 ? ` • Finish ${m.bestCheckout}` : '';
      records.push({ label: modeKey, value: `Moy. ${avg} • Rec. ${m.bestVisit || 0}${co}` });
    } else if (modeKey === 'horloge' && m.bestDarts > 0) {
      records.push({ label: 'Horloge', value: `Record ${m.bestDarts} flèches` });
    } else if (modeKey === 'ko' && m.bestHit > 0) {
      records.push({ label: 'Boxe', value: `Plus gros coup : -${m.bestHit} PV` });
    } else if (modeKey === 'minigolf' && m.games > 0) {
      const diffTxt = typeof m.mgBestParDiff === 'number'
        ? formatMgParDiff(m.mgBestParDiff)
        : (m.mgBestScore > 0 && m.mgBestPar > 0 ? formatMgParDiff(m.mgBestScore - m.mgBestPar) : '—');
      records.push({ label: 'Mini-Golf', value: `Rec. ${m.mgBestScore || '—'} (${diffTxt}) • ${m.mgHios || 0} HIO` });
    } else if (modeKey === 'bowling' && m.games > 0) {
      records.push({ label: 'Bowling', value: `Rec. ${m.bwBestScore || 0} pts • ${m.bwStrikes || 0} Strikes` });
    } else if (modeKey === 'naval' && m.games > 0) {
      records.push({ label: 'Bataille navale', value: `${m.shipsSunk || 0} coulés • ${m.oneShots || 0} en 1 coup` });
    } else if (modeKey === 'decathlon' && m.games > 0) {
      records.push({ label: 'Party', value: `${m.roundsWon || 0} manches • ${m.perfectRounds || 0} parfaits` });
    } else if (modeKey === 'custom' && m.games > 0) {
      records.push({ label: 'Duel', value: `${m.legsWon || 0}M gagnées • Rec. ${m.bestVisit || 0}` });
    } else if (modeKey === 'cricket' && m.games > 0) {
      records.push({ label: 'Cricket', value: `${m.wins || 0}V / ${m.games} parties` });
    }
  });

  const multiLosses = Math.max(0, multiGames - multiWins);
  const botGames = st.botGames || 0;
  const botWins = st.botWins || 0;
  const botLosses = Math.max(0, botGames - botWins);

  const eligible = modeCandidates.filter((c) => c.games >= 2);
  const pool = eligible.length > 0 ? eligible : modeCandidates;
  pool.sort((a, b) => (b.rate - a.rate) || (b.wins - a.wins) || (b.games - a.games));
  const bestMode = pool[0] || null;

  const h2hList = Object.values(h2hAgg).map((x) => ({
    ...x,
    losses: Math.max(0, x.games - x.wins - (x.draws || 0)),
    rate: x.games > 0 ? Math.round((x.wins / x.games) * 100) : 0
  }));
  let favoriteOpp = null;
  let nemesisOpp = null;
  if (h2hList.length > 0) {
    const byBest = [...h2hList].sort((a, b) => (b.rate - a.rate) || ((b.wins - b.losses) - (a.wins - a.losses)) || (b.games - a.games));
    const byWorst = [...h2hList].sort((a, b) => (a.rate - b.rate) || ((a.wins - a.losses) - (b.wins - b.losses)) || (b.games - a.games));
    if (byBest[0].wins > 0 && byBest[0].rate >= 50) {
      favoriteOpp = byBest[0];
    }
    const worstCandidate = byWorst.find((x) => !favoriteOpp || x.name !== favoriteOpp.name);
    if (worstCandidate && worstCandidate.rate < 50) {
      nemesisOpp = worstCandidate;
    }
  }

  return {
    name,
    hasData: multiGames > 0 || soloGames > 0 || botGames > 0,
    multiGames,
    multiWins,
    multiLosses,
    multiRate: multiGames > 0 ? Math.round((multiWins / multiGames) * 100) : 0,
    soloGames,
    botGames,
    botWins,
    botLosses,
    botRate: botGames > 0 ? Math.round((botWins / botGames) * 100) : 0,
    bestMode,
    records,
    favoriteOpp,
    nemesisOpp
  };
}

export function openPlayerProfile(name) {
  const prof = computePlayerProfile(name, state.playerStats);
  if (!prof.hasData) {
    openModal(
      `👤 ${name}`,
      '<div style="font-size:13px;color:var(--muted);text-align:center;padding:10px 0;">Aucune partie enregistrée pour ce joueur pour le moment.</div>',
      [{ label: 'Fermer', cls: 'btn-primary' }]
    );
    return;
  }

  const bestHtml = prof.bestMode
    ? `<div class="profile-highlight">🏅 Meilleur mode : <strong>${esc(prof.bestMode.label)}</strong> (${prof.bestMode.wins}V/${prof.bestMode.games} • ${prof.bestMode.rate}%)</div>`
    : '';
  const recHtml = prof.records.length > 0
    ? `
      <div style="margin-top:10px;">
        <div class="section-label" style="margin-bottom:5px;">🏆 Records par mode</div>
        ${prof.records.map((r) => `<div class="stat-mode-row"><strong>${esc(r.label)}</strong><span style="font-size:11.5px;color:#cbd5e1;text-align:right;">${esc(r.value)}</span></div>`).join('')}
      </div>`
    : '';
  const oppHtml = (prof.favoriteOpp || prof.nemesisOpp)
    ? `
      <div style="margin-top:10px;">
        <div class="section-label" style="margin-bottom:5px;">⚔️ Face-à-face agrégé</div>
        ${prof.favoriteOpp ? `<div class="stat-mode-row"><span>🟢 Adversaire favori : <strong>${esc(prof.favoriteOpp.name)}</strong></span><span><strong>${prof.favoriteOpp.wins}V • ${prof.favoriteOpp.losses}D</strong> <span class="stat-mode-sub">(${prof.favoriteOpp.rate}%)</span></span></div>` : ''}
        ${prof.nemesisOpp ? `<div class="stat-mode-row"><span>🔴 Bête noire : <strong>${esc(prof.nemesisOpp.name)}</strong></span><span><strong>${prof.nemesisOpp.wins}V • ${prof.nemesisOpp.losses}D</strong> <span class="stat-mode-sub">(${prof.nemesisOpp.rate}%)</span></span></div>` : ''}
      </div>`
    : '';

  const html = `
    <div class="profile-kpi-grid">
      <div class="stats-kpi-box">
        <div class="stats-kpi-val" style="color:var(--green);">${prof.multiGames > 0 ? `${prof.multiWins}V • ${prof.multiLosses}D` : '—'}</div>
        <div class="stats-kpi-lbl">Multi ${prof.multiGames > 0 ? `(${prof.multiRate}%)` : ''}</div>
      </div>
      <div class="stats-kpi-box">
        <div class="stats-kpi-val" style="color:var(--cyan);">${prof.soloGames}</div>
        <div class="stats-kpi-lbl">Parties solo</div>
      </div>
      <div class="stats-kpi-box">
        <div class="stats-kpi-val" style="color:#d8b4fe;">${prof.botGames > 0 ? `${prof.botWins}V • ${prof.botLosses}D` : '—'}</div>
        <div class="stats-kpi-lbl">VS Bot ${prof.botGames > 0 ? `(${prof.botRate}%)` : ''}</div>
      </div>
    </div>
    ${bestHtml}
    ${recHtml}
    ${oppHtml}
  `;

  openModal(`👤 Profil — ${name}`, html, [{ label: 'Fermer', cls: 'btn-primary' }], false, { dismissible: true });
  playSound('dart');
}

export function openMatchLogModal() {
  const list = loadMatchLog();
  let body;
  if (list.length === 0) {
    body = '<div style="font-size:13px;color:var(--muted);text-align:center;padding:12px 0;">Aucun match récent enregistré.<br><span style="font-size:11.5px;">Les 20 dernières parties terminées apparaîtront ici.</span></div>';
  } else {
    body = `<div class="match-log-list">${list.map((entry) => {
      const dt = new Date(entry.playedAt || Date.now());
      const dateStr = dt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) + ' ' + dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const top = Array.isArray(entry.players) ? entry.players.slice(0, 4) : [];
      const podium = top.map((pl) => {
        const med = pl.rank === 1 ? '🥇' : (pl.rank === 2 ? '🥈' : (pl.rank === 3 ? '🥉' : `#${pl.rank}`));
        return `<span class="match-log-p ${pl.rank === 1 ? 'is-win' : ''}">${med} ${esc(pl.name)}${pl.detail ? ` <small>${esc(pl.detail)}</small>` : ''}</span>`;
      }).join('');
      return `
        <div class="match-log-row">
          <div class="match-log-head">
            <span class="match-log-mode">${esc(entry.label || entry.mode)}${entry.isBot ? ' <span class="badge badge-purple" style="font-size:9.5px;padding:1px 6px;">🤖 Bot</span>' : ''}</span>
            <span class="match-log-date">${esc(dateStr)}</span>
          </div>
          <div class="match-log-players">${podium}</div>
        </div>
      `;
    }).join('')}</div>`;
  }

  const btns = list.length > 0
    ? [
      { label: 'Fermer', cls: 'btn-primary' },
      {
        label: '🗑️ Vider l’historique',
        cls: 'btn-danger',
        onClick: () => {
          clearMatchLog();
          playSound('undo');
          showToast('Historique des matchs vidé');
        }
      }
    ]
    : [{ label: 'Fermer', cls: 'btn-primary' }];

  openModal('🕒 20 derniers matchs', body, btns, list.length > 0, { dismissible: true });
  playSound('dart');
}

function applyImportedBackup(data, mode) {
  const merged = mergeBackupData(
    { players: state.savedPlayers, stats: state.playerStats, matchLog: loadMatchLog() },
    data,
    mode
  );
  state.savedPlayers = merged.players;
  state.playerStats = merged.stats;
  safeSave(KEYS.players, state.savedPlayers);
  safeSave(KEYS.stats, state.playerStats);
  safeSave(KEYS.matchLog, merged.matchLog);
  updateHomePlayersCount();
  renderStatsView();
  playSound('multi');
  showToast(mode === 'replace' ? 'Sauvegarde restaurée' : 'Sauvegarde fusionnée');
}

function showBackupImportConfirm(parsed) {
  const { playersCount, statsCount, matchLogCount } = parsed.summary;
  const html = `
    <div style="font-size:12.5px;color:#cbd5e1;margin-bottom:10px;">
      Sauvegarde valide détectée :
    </div>
    <div class="profile-kpi-grid" style="margin-bottom:10px;">
      <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--green);">${playersCount}</div><div class="stats-kpi-lbl">Joueurs</div></div>
      <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--cyan);">${statsCount}</div><div class="stats-kpi-lbl">Fiches stats</div></div>
      <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--amber);">${matchLogCount}</div><div class="stats-kpi-lbl">Matchs</div></div>
    </div>
    <div style="font-size:11.5px;color:var(--muted);line-height:1.45;">
      <strong>Compléter</strong> ajoute uniquement les joueurs et modes absents localement (aucun doublon). <strong>Remplacer</strong> écrase intégralement vos données actuelles.
    </div>
  `;
  openModal('📥 Importer cette sauvegarde', html, [
    {
      label: '➕ Compléter (fusion douce)',
      cls: 'btn-primary',
      onClick: () => applyImportedBackup(parsed.data, 'merge')
    },
    {
      label: '⚠️ Remplacer toutes mes données',
      cls: 'btn-danger',
      onClick: () => applyImportedBackup(parsed.data, 'replace')
    },
    { label: 'Annuler', cls: 'btn-secondary' }
  ], true);
}

export function openBackupModal() {
  const payload = buildBackupPayload(state.savedPlayers, state.playerStats, loadMatchLog());
  const jsonText = JSON.stringify(payload, null, 2);
  const dateTag = new Date().toISOString().slice(0, 10);

  const html = `
    <div style="font-size:12px;color:#cbd5e1;margin-bottom:10px;line-height:1.45;">
      Contenu actuel : <strong>${payload.players.length}</strong> joueurs • <strong>${Object.keys(payload.stats).length}</strong> fiches stats • <strong>${payload.matchLog.length}</strong> matchs.
    </div>
    <div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:10px;">
      <button type="button" id="bk-export-btn" class="btn-primary" style="flex:1;padding:10px 12px;font-size:12.5px;">⬇️ Exporter .json</button>
      <button type="button" id="bk-copy-btn" class="btn-secondary" style="flex:1;min-height:40px;font-size:12.5px;">📋 Copier JSON</button>
    </div>
    <div style="border-top:1px solid var(--border);padding-top:10px;margin-top:6px;">
      <div class="field-label">Importer une sauvegarde (fichier ou collage)</div>
      <input id="bk-file-input" type="file" accept=".json,application/json" style="width:100%;font-size:12px;color:var(--muted);margin-bottom:8px;" />
      <textarea id="bk-paste-input" class="backup-textarea" rows="4" placeholder="Ou collez ici le contenu JSON de votre sauvegarde..."></textarea>
      <button type="button" id="bk-import-btn" class="btn-secondary" style="width:100%;min-height:40px;margin-top:8px;font-size:12.5px;">📥 Vérifier et importer</button>
    </div>
  `;

  openModal('💾 Sauvegarde & Restauration', html, [{ label: 'Fermer', cls: 'btn-secondary' }], false, { dismissible: true });

  const expBtn = document.getElementById('bk-export-btn');
  if (expBtn) {
    expBtn.onclick = () => {
      try {
        const blob = new Blob([jsonText], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `flechettes-v4-backup-${dateTag}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast('Fichier de sauvegarde téléchargé');
      } catch (e) {
        showToast('Téléchargement indisponible — utilisez Copier JSON');
      }
    };
  }

  const copyBtn = document.getElementById('bk-copy-btn');
  if (copyBtn) {
    copyBtn.onclick = async () => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(jsonText);
          showToast('JSON copié dans le presse-papiers');
          return;
        }
      } catch (e) {}
      const ta = document.getElementById('bk-paste-input');
      if (ta) {
        ta.value = jsonText;
        ta.select();
        showToast('JSON affiché — sélectionnez et copiez');
      }
    };
  }

  const fileInp = document.getElementById('bk-file-input');
  if (fileInp) {
    fileInp.onchange = () => {
      const file = fileInp.files && fileInp.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const parsed = validateBackupPayload(String(reader.result || ''));
        if (!parsed.ok) {
          showToast(parsed.error);
          return;
        }
        closeModal();
        showBackupImportConfirm(parsed);
      };
      reader.readAsText(file);
    };
  }

  const impBtn = document.getElementById('bk-import-btn');
  if (impBtn) {
    impBtn.onclick = () => {
      const ta = document.getElementById('bk-paste-input');
      const parsed = validateBackupPayload(ta ? ta.value : '');
      if (!parsed.ok) {
        showToast(parsed.error);
        return;
      }
      closeModal();
      showBackupImportConfirm(parsed);
    };
  }
  playSound('dart');
}
