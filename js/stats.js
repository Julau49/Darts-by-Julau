/* =====================================================================
   STATISTIQUES PAR MODE DE JEU (HUMAINS VS BOT STRICTEMENT SÉPARÉS)
===================================================================== */
import { KEYS, BOT_LEVELS } from './constants.js';
import { state } from './state.js';
import { safeLoad, safeSave } from './storage.js';
import { playSound } from './audio.js';
import { esc, openModal, showToast } from './ui/feedback.js';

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
  return null;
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
    label: 'Mode Boxe (KO)',
    desc: 'Classement Mode Boxe (KO 50/100/150 PV) — dégâts infligés, coups critiques (> 30 PV) et H2H.',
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
  if (m.oneShots === undefined) m.oneShots = 0;
  if (m.roundsWon === undefined) m.roundsWon = 0;
  if (m.roundsPlayed === undefined) m.roundsPlayed = 0;
  if (m.perfectRounds === undefined) m.perfectRounds = 0;
  if (!m.h2h || typeof m.h2h !== 'object') m.h2h = {};
  return m;
}

function applyModeEntry(ms, game, pos, rankingCount, data) {
  ms.games += 1;
  if (pos === 0) ms.wins += 1;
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

    if (Array.isArray(data.opponents)) {
      data.opponents.forEach((oppName) => {
        if (!ms.h2h[oppName]) ms.h2h[oppName] = { games: 0, wins: 0 };
        ms.h2h[oppName].games += 1;
        if (pos === 0) ms.h2h[oppName].wins += 1;
      });
    }
  } else if (game.mode === 'ko') {
    ms.darts += data.darts || 0;
    ms.points += data.points || 0;
    if ((data.bestVisit || 0) > ms.bestVisit) ms.bestVisit = data.bestVisit;
    ms.totalDmgDealt += data.damageDealt || 0;
    if ((data.bestHit || 0) > ms.bestHit) ms.bestHit = data.bestHit;
    ms.crits += data.crits || 0;
    ms.streak = pos === 0 ? (ms.streak + 1) : 0;
    if (ms.streak > ms.bestStreak) ms.bestStreak = ms.streak;

    if (Array.isArray(data.opponents)) {
      data.opponents.forEach((oppName) => {
        if (!ms.h2h[oppName]) ms.h2h[oppName] = { games: 0, wins: 0 };
        ms.h2h[oppName].games += 1;
        if (pos === 0) ms.h2h[oppName].wins += 1;
      });
    }
  } else if (game.mode === 'naval') {
    const darts = data.darts || 0;
    ms.darts += darts;
    ms.navalHits += data.navalHits || 0;
    ms.shipsSunk += data.shipsSunk || 0;
    ms.shipsLost += data.shipsLost || 0;
    ms.oneShots += data.oneShots || 0;
    if (pos === 0 && darts > 0 && (ms.bestDarts === 0 || darts < ms.bestDarts)) {
      ms.bestDarts = darts;
    }
    ms.streak = pos === 0 ? (ms.streak + 1) : 0;
    if (ms.streak > ms.bestStreak) ms.bestStreak = ms.streak;

    if (Array.isArray(data.opponents)) {
      data.opponents.forEach((oppName) => {
        if (!ms.h2h[oppName]) ms.h2h[oppName] = { games: 0, wins: 0 };
        ms.h2h[oppName].games += 1;
        if (pos === 0) ms.h2h[oppName].wins += 1;
      });
    }
  } else if (game.mode === 'decathlon') {
    ms.roundsWon += data.roundsWon || 0;
    ms.roundsPlayed += data.roundsPlayed || 0;
    ms.perfectRounds += data.perfectRounds || 0;
    ms.streak = pos === 0 ? (ms.streak + 1) : 0;
    if (ms.streak > ms.bestStreak) ms.bestStreak = ms.streak;

    if (Array.isArray(data.opponents)) {
      data.opponents.forEach((oppName) => {
        if (!ms.h2h[oppName]) ms.h2h[oppName] = { games: 0, wins: 0 };
        ms.h2h[oppName].games += 1;
        if (pos === 0) ms.h2h[oppName].wins += 1;
      });
    }
  }
}

function buildPlayerEntryData(game, p, opp, totalLegsAll, isBot1v1) {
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
    shipsSunk: opp ? (opp.ships || []).filter((s) => s.hp <= 0).length : 0,
    shipsLost: (p.ships || []).filter((s) => s.hp <= 0).length,
    oneShots: p.navalOneShots || 0,
    roundsWon: p.legs || 0,
    roundsPlayed: game.legsToWin || 0,
    perfectRounds: p.perfectRounds || 0,
    opponents: game.players.filter((pl) => pl.name !== p.name).map((pl) => pl.name)
  };
}

export function recordMatchStats(game, ranking) {
  const mKey = game.mode;
  const variantKey = resolveGameVariant(game);
  const statKeys = variantKey ? [mKey, getStatStorageKey(mKey, variantKey)] : [mKey];
  const botPlayer = game.players.find((p) => p.isBot);
  const isBotMatch = !!botPlayer;
  const isBot1v1 = isBotMatch && !game.isTeamMode && game.players.length === 2;

  if (game.isTeamMode) {
    ranking.forEach((item, pos) => {
      (item.p.members || []).forEach((mem) => {
        const st = ensureStat(mem);
        const ist = game.indivStats[mem] || {
          darts: 0, points: 0, bestVisit: 0, bulls: 0, tons: 0, bestCheckout: 0
        };
        st.games += 1;
        if (pos === 0) st.wins += 1;
        if (pos < 3 && ranking.length >= 3) st.podiums += 1;
        st.x01Darts += ist.darts;
        st.x01Points += ist.points;
        if (ist.bestVisit > st.bestVisit) st.bestVisit = ist.bestVisit;
        st.bulls += ist.bulls;

        statKeys.forEach((sk) => {
          const ms = ensureModeStat(st.byMode, sk);
          applyModeEntry(ms, game, pos, ranking.length, ist);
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
      const st = ensureStat(p.name);
      st.botGames += 1;
      if (pos === 0) st.botWins += 1;

      const opp = game.players.find((pl) => pl.name !== p.name);
      const entryData = buildPlayerEntryData(game, p, opp, totalLegsAll, isBot1v1);

      if (!st.botByLevel[botDiff] || typeof st.botByLevel[botDiff] !== 'object') {
        st.botByLevel[botDiff] = {};
      }
      statKeys.forEach((sk) => {
        const bms = ensureModeStat(st.botByMode, sk);
        applyModeEntry(bms, game, pos, ranking.length, entryData);

        const lms = ensureModeStat(st.botByLevel[botDiff], sk);
        applyModeEntry(lms, game, pos, ranking.length, entryData);
      });
    });
  } else {
    const totalLegsAll = game.players.reduce((sum, pl) => sum + (pl.legs || 0), 0);
    ranking.forEach((item, pos) => {
      const p = item.p;
      const opp = game.players.find((pl) => pl.name !== p.name);
      const st = ensureStat(p.name);
      st.games += 1;
      if (pos === 0) st.wins += 1;
      if (pos < 3 && ranking.length >= 3) st.podiums += 1;
      if (game.mode === '501' || game.mode === '301') {
        st.x01Darts += p.totalDarts;
        st.x01Points += p.totalPoints;
        if (p.bestVisit > st.bestVisit) st.bestVisit = p.bestVisit;
        st.bulls += p.bulls;
      }

      const entryData = buildPlayerEntryData(game, p, opp, totalLegsAll, false);
      statKeys.forEach((sk) => {
        const ms = ensureModeStat(st.byMode, sk);
        applyModeEntry(ms, game, pos, ranking.length, entryData);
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

function enrichRow(name, rawMs, mode) {
  const ms = ensureModeStat({ [mode]: { ...rawMs } }, mode);
  const losses = Math.max(0, ms.games - ms.wins);
  const rate = ms.games > 0 ? Math.round((ms.wins / ms.games) * 100) : 0;
  const avg = ms.darts > 0 ? (ms.points / ms.darts) * 3 : 0;
  const mpr = ms.darts > 0 ? (ms.hits / ms.darts) * 3 : 0;
  const avgWinDarts = ms.winCountWithDarts > 0 ? (ms.winDarts / ms.winCountWithDarts) : 0;
  const totalLegs = ms.legsWon + ms.legsLost;
  const legsRate = totalLegs > 0 ? Math.round((ms.legsWon / totalLegs) * 100) : 0;
  const navalAcc = ms.darts > 0 ? Math.round((ms.navalHits / ms.darts) * 100) : 0;
  const roundRate = ms.roundsPlayed > 0 ? Math.round((ms.roundsWon / ms.roundsPlayed) * 100) : 0;
  return { name, ms, losses, rate, avg, mpr, avgWinDarts, totalLegs, legsRate, navalAcc, roundRate };
}

function sortRows(rows, sortKey, mode, scope) {
  const useX01BotLegs = scope === 'bot' && (mode === '501' || mode === '301');
  const getWinsVal = (r) => (useX01BotLegs && r.totalLegs > 0 ? r.ms.legsWon : r.ms.wins);
  const getRateVal = (r) => (useX01BotLegs && r.totalLegs > 0 ? r.legsRate : r.rate);

  rows.sort((a, b) => {
    if (sortKey === 'wins') return getWinsVal(b) - getWinsVal(a) || getRateVal(b) - getRateVal(a) || b.ms.games - a.ms.games;
    if (sortKey === 'winRate') return getRateVal(b) - getRateVal(a) || getWinsVal(b) - getWinsVal(a) || b.ms.games - a.ms.games;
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
  const { ms, losses, rate, avg, mpr, avgWinDarts, legsRate, totalLegs, navalAcc, roundRate } = row;
  const winBadge = `<span class="badge badge-green">🏆 ${ms.wins}V • ${losses}D (${rate}%)</span>`;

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
  return totalLegs > 0 ? `${ms.legsWon}M-${ms.legsLost}M (${legsRate}%)` : `${ms.games} duel${ms.games > 1 ? 's' : ''}`;
}

function formatStatRowScore(r, mode, scope) {
  if (scope === 'bot' && (mode === '501' || mode === '301') && r.totalLegs > 0) {
    return `<strong>${r.ms.legsWon}V • ${r.ms.legsLost}D manches</strong><span class="stat-mode-sub">(${r.legsRate}% • ${esc(formatBotLevelHighlight(r, mode))})</span>`;
  }
  return `<strong>${r.ms.wins}V • ${r.losses}D</strong><span class="stat-mode-sub">(${r.rate}% • ${esc(formatBotLevelHighlight(r, mode))})</span>`;
}

function getPlayerRawBucket(st, mode, variant, scope, botDiff) {
  const storageKey = getStatStorageKey(mode, variant);
  if (scope === 'human') return st.byMode && st.byMode[storageKey];
  if (botDiff === 'all') return st.botByMode && st.botByMode[storageKey];
  return st.botByLevel && st.botByLevel[botDiff] && st.botByLevel[botDiff][storageKey];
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
        <div class="stat-mode-row">
          <span>📋 <strong>${esc(v.label)}</strong></span>
          <div>${formatStatRowScore(r, mode, scope)}</div>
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
  const storageKey = getStatStorageKey(mode, variant);
  const levelRows = BOT_DIFF_KEYS.map((diff) => {
    const raw = st.botByLevel[diff] && st.botByLevel[diff][storageKey];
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

    const h2hEntries = Object.entries(ms.h2h || {}).sort((a, b) => b[1].games - a[1].games);
    if (h2hEntries.length > 0) {
      const h2hRows = h2hEntries.map(([opp, rec]) => {
        const oppLosses = Math.max(0, rec.games - rec.wins);
        const pct = rec.games > 0 ? Math.round((rec.wins / rec.games) * 100) : 0;
        return `
          <div class="stat-mode-row">
            <span>vs <strong>${esc(opp)}</strong></span>
            <div><strong>${rec.wins}V • ${oppLosses}D</strong><span class="stat-mode-sub">(${pct}%)</span></div>
          </div>
        `;
      }).join('');
      extraHtml = `
        <div style="margin-top:6px;">
          <div class="section-label" style="margin-bottom:4px;">🥊 Face-à-face</div>
          ${h2hRows}
        </div>
      `;
    }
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

    const h2hEntries = Object.entries(ms.h2h || {}).sort((a, b) => b[1].games - a[1].games);
    if (h2hEntries.length > 0) {
      const h2hRows = h2hEntries.map(([opp, rec]) => {
        const oppLosses = Math.max(0, rec.games - rec.wins);
        const pct = rec.games > 0 ? Math.round((rec.wins / rec.games) * 100) : 0;
        return `
          <div class="stat-mode-row">
            <span>vs <strong>${esc(opp)}</strong></span>
            <div><strong>${rec.wins}V • ${oppLosses}D</strong><span class="stat-mode-sub">(${pct}%)</span></div>
          </div>
        `;
      }).join('');
      extraHtml = `
        <div style="margin-top:6px;">
          <div class="section-label" style="margin-bottom:4px;">⚓ Face-à-face</div>
          ${h2hRows}
        </div>
      `;
    }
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

    const h2hEntries = Object.entries(ms.h2h || {}).sort((a, b) => b[1].games - a[1].games);
    if (h2hEntries.length > 0) {
      const h2hRows = h2hEntries.map(([opp, rec]) => {
        const oppLosses = Math.max(0, rec.games - rec.wins);
        const pct = rec.games > 0 ? Math.round((rec.wins / rec.games) * 100) : 0;
        return `
          <div class="stat-mode-row">
            <span>vs <strong>${esc(opp)}</strong></span>
            <div><strong>${rec.wins}V • ${oppLosses}D</strong><span class="stat-mode-sub">(${pct}%)</span></div>
          </div>
        `;
      }).join('');
      extraHtml = `
        <div style="margin-top:6px;">
          <div class="section-label" style="margin-bottom:4px;">🎪 Face-à-face</div>
          ${h2hRows}
        </div>
      `;
    }
  } else {
    // Duel 3 Flèches
    kpis = `
      <div class="stats-kpi-grid">
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--amber);">${ms.bestStreak}</div><div class="stats-kpi-lbl">Série max</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val" style="color:var(--green);">${ms.legsWon} / ${ms.legsLost}</div><div class="stats-kpi-lbl">Manches V / D</div></div>
        <div class="stats-kpi-box"><div class="stats-kpi-val">${ms.darts > 0 ? avg.toFixed(1) : '—'}</div><div class="stats-kpi-lbl">Moy. 3 fl.</div></div>
      </div>
    `;

    const h2hEntries = Object.entries(ms.h2h || {}).sort((a, b) => b[1].games - a[1].games);
    if (h2hEntries.length > 0) {
      const h2hRows = h2hEntries.map(([opp, rec]) => {
        const oppLosses = Math.max(0, rec.games - rec.wins);
        const pct = rec.games > 0 ? Math.round((rec.wins / rec.games) * 100) : 0;
        return `
          <div class="stat-mode-row">
            <span>vs <strong>${esc(opp)}</strong></span>
            <div><strong>${rec.wins}V • ${oppLosses}D</strong><span class="stat-mode-sub">(${pct}%)</span></div>
          </div>
        `;
      }).join('');
      extraHtml = `
        <div style="margin-top:6px;">
          <div class="section-label" style="margin-bottom:4px;">⚔️ Face-à-face</div>
          ${h2hRows}
        </div>
      `;
    }
  }

  const variantHtml = (variant === 'all' && MODE_VARIANTS[mode])
    ? renderVariantBreakdown(row.name, mode, scope, botDiff)
    : '';
  const botLevelHtml = (scope === 'bot' && botDiff === 'all')
    ? renderBotLevelBreakdown(row.name, mode, variant)
    : '';

  return `
    <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border);">
      ${kpis}
      ${extraHtml}
      ${variantHtml}
      ${botLevelHtml}
      <div style="margin-top:10px;display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;">
        <button class="btn-danger btn-sm" data-action="delete-player-mode-stat" data-name="${esc(row.name)}" data-mode="${mode}" data-variant="${esc(variant)}" data-scope="${scope}" data-diff="${esc(botDiff)}">🗑️ Effacer ${variant !== 'all' ? 'cette variante' : 'ce mode'}</button>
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
    const totalWins = rows.reduce((sum, r) => sum + (hasLegs ? r.ms.legsWon : r.ms.wins), 0);
    const winUnit = hasLegs ? (totalWins > 1 ? 'manches V' : 'manche V') : 'V';
    const scopeTag = scope === 'bot'
      ? (botDiff === 'all' ? 'VS Bot (Tous)' : `VS Bot ${BOT_LEVELS[botDiff].label}`)
      : 'Entre humains';
    const vMeta = getVariantMeta(mode, variant);
    const variantTag = (vMeta && variant !== 'all') ? ` • ${vMeta.label}` : '';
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
    const vTxt = (vMeta && variant !== 'all') ? ` (${vMeta.label})` : '';
    box.innerHTML = `<div class="card" style="text-align:center;color:var(--muted);font-size:13px;">Aucune statistique en <strong>${esc(cfg.label)}${esc(vTxt)}</strong> (${esc(scopeTxt)}).</div>`;
    return;
  }

  sortRows(rows, state.statsSort, mode, scope);

  const playerCardsHtml = rows.map((row, idx) => {
    const expandKey = `${mode}:${variant}:${scope}:${scope === 'bot' ? botDiff : 'all'}:${row.name}`;
    const open = !!state.expandedStats[expandKey];
    return `
      <div class="card" style="margin-bottom:10px;padding:12px 14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;cursor:pointer;gap:8px;" data-action="toggle-stat-expand" data-key="${esc(expandKey)}">
          <div style="min-width:0;flex:1;">
            <div style="display:flex;align-items:center;gap:7px;">
              ${formatRankPill(idx)}
              <div style="font-size:15px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(row.name)}</div>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:7px;">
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
  'games', 'wins', 'podiums', 'darts', 'points', 'bulls', 'tons', 'hits',
  'winDarts', 'winCountWithDarts', 'legsWon', 'legsLost', 'totalDmgDealt',
  'crits', 'shipsSunk', 'shipsLost', 'navalHits', 'oneShots',
  'roundsWon', 'roundsPlayed', 'perfectRounds'
];

function subtractFromAggregate(container, aggKey, deleted, remainingBuckets, h2hNamesToRemove = []) {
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
    const nonZeroDarts = rem.map((m) => m.bestDarts || 0).filter((v) => v > 0);
    agg.bestDarts = nonZeroDarts.length ? Math.min(...nonZeroDarts) : 0;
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

function deleteVariantAndSyncAggregate(container, mode, variantKey) {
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
  const activeVariant = (MODE_VARIANTS[mode] && variant !== 'all') ? variant : 'all';
  const vMeta = getVariantMeta(mode, activeVariant);
  const modeLabel = (vMeta && activeVariant !== 'all') ? `${cfg.label} (${vMeta.label})` : cfg.label;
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
            if (activeVariant === 'all') {
              if (scope === 'human') {
                deleteModeFamily(st.byMode, mode);
              } else if (activeDiff === 'all') {
                deleteModeFamily(st.botByMode, mode);
                BOT_DIFF_KEYS.forEach((d) => deleteModeFamily(st.botByLevel && st.botByLevel[d], mode));
              } else if (st.botByLevel && st.botByLevel[activeDiff]) {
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
          delete state.expandedStats[`${mode}:${activeVariant}:${scope}:${activeDiff}:${name}`];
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
