/* =====================================================================
   PERSISTANCE LOCALSTORAGE, REPRISE DE MATCH & BASE DE JOUEURS
===================================================================== */
import { KEYS, DEFAULT_PLAYERS } from './constants.js';
import { state } from './state.js';
import { normalizeRule } from './games/custom/schema.js';
import { rollBoostedSector } from './games/custom/engine.js';

export function safeLoad(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null || raw === undefined) return fallback;
    const parsed = JSON.parse(raw);
    return (parsed === null || parsed === undefined) ? fallback : parsed;
  } catch (e) {
    return fallback;
  }
}

export function safeSave(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
    return true;
  } catch (e) {
    return false;
  }
}

export function safeRemove(key) {
  try {
    localStorage.removeItem(key);
  } catch (e) {}
}

export function updateHomePlayersCount() {
  const el = document.getElementById('home-players-count');
  if (el) {
    el.textContent = `${state.savedPlayers.length} joueur${state.savedPlayers.length > 1 ? 's' : ''}`;
  }
}

export function initPlayers() {
  let loaded = safeLoad(KEYS.players, null);
  loaded = Array.isArray(loaded) ? loaded.map((n) => String(n || '').trim()).filter(Boolean) : [];

  if (!safeLoad(KEYS.playersSeeded, false)) {
    const seen = new Set(loaded.map((n) => n.toLowerCase()));
    DEFAULT_PLAYERS.forEach((def) => {
      if (!seen.has(def.toLowerCase())) {
        loaded.push(def);
        seen.add(def.toLowerCase());
      }
    });
    safeSave(KEYS.playersSeeded, true);
  }

  state.savedPlayers = loaded;
  safeSave(KEYS.players, state.savedPlayers);

  const last = safeLoad(KEYS.lastPlayers, null);
  if (Array.isArray(last) && last.length > 0) {
    state.setup.selectedPlayers = last.filter((n) => state.savedPlayers.includes(n));
  }
  if (state.setup.selectedPlayers.length === 0) {
    state.setup.selectedPlayers = state.savedPlayers.slice(0, 2);
  }
  updateHomePlayersCount();
}

export function addPlayerToDb(rawName) {
  const name = String(rawName || '').trim();
  if (!name) return null;
  const existing = state.savedPlayers.find((n) => n.toLowerCase() === name.toLowerCase());
  if (existing) return { name: existing, existed: true };
  state.savedPlayers.push(name);
  safeSave(KEYS.players, state.savedPlayers);
  updateHomePlayersCount();
  return { name, existed: false };
}

export function saveActiveMatch() {
  const g = state.game;
  if (!g || g.statsRecorded) return;
  const hist = Array.isArray(g.history) ? g.history.slice(-10) : [];
  const payload = {
    savedAt: Date.now(),
    multiplier: state.multiplier,
    game: { ...g, history: hist }
  };
  if (!safeSave(KEYS.activeMatch, payload)) {
    payload.game.history = hist.slice(-3);
    if (!safeSave(KEYS.activeMatch, payload)) {
      payload.game.history = [];
      safeSave(KEYS.activeMatch, payload);
    }
  }
}

export function loadActiveMatch() {
  const saved = safeLoad(KEYS.activeMatch, null);
  if (!saved || !saved.game || !Array.isArray(saved.game.players)) {
    return null;
  }
  const minPlayers = (saved.game.mode === 'minigolf' || saved.game.mode === 'bowling') ? 1 : 2;
  if (saved.game.players.length < minPlayers) {
    return null;
  }
  if (saved.game.mode === 'minigolf' && (!Array.isArray(saved.game.mgCourse) || saved.game.mgCourse.length === 0)) {
    return null;
  }
  if (saved.game.mode === 'bowling' && (!Array.isArray(saved.game.bwCourse) || saved.game.bwCourse.length === 0)) {
    return null;
  }
  if (saved.game.mode === 'custom' && !saved.game.customRule) {
    return null;
  }
  if (!Number.isInteger(saved.game.activeIdx) || saved.game.activeIdx < 0 || saved.game.activeIdx >= saved.game.players.length) {
    saved.game.activeIdx = 0;
  }
  if (saved.game.customRule) {
    saved.game.customRule = normalizeRule(saved.game.customRule);
    if (saved.game.customRule.boostedSector && !saved.game.boostedSector) {
      saved.game.boostedSector = rollBoostedSector();
    }
  }
  if (saved.game.mode === 'ko' && saved.game.koBoostedSector && !saved.game.boostedSector) {
    saved.game.boostedSector = rollBoostedSector();
  }
  if (saved.game.mode === 'naval' && !saved.game.navalPhase) {
    saved.game.navalPhase = 'play';
  }
  if (saved.game.mode === 'ko') {
    if (!saved.game.koMaxHp) saved.game.koMaxHp = 100;
    saved.game.players.forEach((pl) => {
      if (!pl.maxHp) pl.maxHp = saved.game.koMaxHp;
    });
  }
  if (!Array.isArray(saved.game.history)) saved.game.history = [];
  if (!saved.game.botShotCache || typeof saved.game.botShotCache !== 'object') {
    saved.game.botShotCache = {};
  }
  return saved;
}

/* =====================================================================
   HISTORIQUE DES 20 DERNIERS MATCHS & SAUVEGARDE JSON (EXPORT / IMPORT)
===================================================================== */
const MATCH_LOG_MAX = 20;

const MODE_LABELS_LOG = {
  '501': '501',
  '301': '301',
  cricket: 'Cricket',
  horloge: 'Horloge',
  custom: 'Duel 3 fléchettes',
  ko: 'Boxe',
  naval: 'Bataille navale',
  decathlon: 'Party',
  minigolf: 'Mini-Golf',
  bowling: 'Bowling'
};

export function loadMatchLog() {
  const list = safeLoad(KEYS.matchLog, []);
  return Array.isArray(list) ? list.filter((e) => e && typeof e === 'object' && e.id) : [];
}

export function saveMatchLog(list) {
  const clean = Array.isArray(list) ? list.slice(0, MATCH_LOG_MAX) : [];
  safeSave(KEYS.matchLog, clean);
  return clean;
}

export function clearMatchLog() {
  safeRemove(KEYS.matchLog);
}

export function buildMatchLogEntry(game, ranking) {
  const mode = game && game.mode ? game.mode : '501';
  const baseLabel = MODE_LABELS_LOG[mode] || mode;
  let label = baseLabel;
  if (mode === '501' || mode === '301') {
    label = `${mode} ${game.outMode === 'straight' ? 'Simple' : 'Double'}`;
  } else if (mode === 'cricket') {
    label = `Cricket ${game.cricketVariant === 'cutthroat' ? 'Cut-Throat' : 'Classique'}`;
  } else if (mode === 'minigolf') {
    const h = Array.isArray(game.mgCourse) ? game.mgCourse.length : 9;
    label = `Mini-Golf ${h}T`;
  } else if (mode === 'bowling') {
    const f = Array.isArray(game.bwCourse) ? game.bwCourse.length : 10;
    label = `Bowling ${f}M`;
  }

  const players = (Array.isArray(ranking) ? ranking : []).map((entry, i) => {
    const p = entry.p || {};
    let detail = '';
    if (mode === '501' || mode === '301') {
      const avg = p.totalDarts > 0 ? ((p.totalPoints / p.totalDarts) * 3).toFixed(1) : '0.0';
      detail = `M.${p.legs || 0} • ${avg} moy.`;
    } else if (mode === 'ko') {
      detail = `${Math.max(0, p.hp || 0)} PV`;
    } else if (mode === 'minigolf') {
      const diff = (p.mgTotalStrokes || 0) - (p.mgTotalPar || 0);
      const diffTxt = diff === 0 ? 'E' : (diff > 0 ? `+${diff}` : String(diff));
      detail = game.minigolfScoring === 'skins'
        ? `${p.mgSkins || 0} pts (${p.mgTotalStrokes || 0} c.)`
        : `${p.mgTotalStrokes || 0} c. (${diffTxt})`;
    } else if (mode === 'bowling') {
      detail = `${p.bwConfirmedScore ?? p.score ?? 0} pts`;
    } else if (mode === 'decathlon' || mode === 'cricket') {
      detail = `${p.score || 0} pts`;
    } else if (mode === 'custom') {
      detail = `${p.legs || 0} manche${(p.legs || 0) > 1 ? 's' : ''}`;
    } else if (mode === 'naval') {
      detail = `${p.navalHits || 0}/${p.navalShots || 0} touches`;
    } else if (mode === 'horloge') {
      detail = `${p.totalDarts || 0} fl.`;
    }
    return {
      name: String(p.name || 'Joueur'),
      rank: (typeof p.rank === 'number' && p.rank >= 1)
        ? p.rank
        : ((typeof entry.rank === 'number' && entry.rank >= 1) ? entry.rank : i + 1),
      detail
    };
  });

  const playedAt = Date.now();
  return {
    id: `${playedAt}_${Math.random().toString(36).slice(2, 8)}`,
    playedAt,
    mode,
    label,
    isBot: !!(game && Array.isArray(game.players) && game.players.some((pl) => pl.isBot)),
    isTeam: !!(game && game.isTeamMode),
    players
  };
}

export function appendMatchLog(entry) {
  if (!entry || !entry.id) return loadMatchLog();
  const cur = loadMatchLog().filter((e) => e.id !== entry.id);
  const next = [entry, ...cur]
    .sort((a, b) => (b.playedAt || 0) - (a.playedAt || 0))
    .slice(0, MATCH_LOG_MAX);
  return saveMatchLog(next);
}

export function buildBackupPayload(players, stats, matchLog) {
  const cleanPlayers = Array.isArray(players)
    ? players.map((n) => String(n || '').trim()).filter(Boolean)
    : [];
  const cleanStats = (stats && typeof stats === 'object' && !Array.isArray(stats))
    ? JSON.parse(JSON.stringify(stats))
    : {};
  const cleanLog = Array.isArray(matchLog)
    ? matchLog.filter((e) => e && typeof e === 'object' && e.id).slice(0, MATCH_LOG_MAX)
    : [];
  return {
    app: 'flechettes-v4',
    version: 1,
    exportedAt: new Date().toISOString(),
    players: cleanPlayers,
    stats: cleanStats,
    matchLog: cleanLog
  };
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function hasDangerousKeysDeep(val) {
  if (!val || typeof val !== 'object') return false;
  if (Array.isArray(val)) return val.some(hasDangerousKeysDeep);
  for (const key of Object.keys(val)) {
    if (DANGEROUS_KEYS.has(key)) return true;
    if (hasDangerousKeysDeep(val[key])) return true;
  }
  return false;
}

const STAT_NUMERIC_FIELDS_SET = new Set([
  'games', 'wins', 'draws', 'podiums', 'darts', 'points', 'bulls', 'tons', 'hits',
  'winDarts', 'winCountWithDarts', 'legsWon', 'legsLost',
  'totalDmgDealt', 'crits',
  'shipsSunk', 'shipsLost', 'navalHits', 'navalShots', 'oneShots',
  'roundsWon', 'roundsPlayed', 'perfectRounds',
  'mgHolesPlayed', 'mgTotalStrokes', 'mgTotalPar', 'mgMultiGames', 'mgMultiWins',
  'mgHios', 'mgBirdies', 'mgMisses', 'mgSkins', 'mgWaterCount', 'mgRampHits',
  'bwFramesPlayed', 'bwTotalScore', 'bwMultiGames', 'bwMultiWins',
  'bwStrikes', 'bwSpares', 'bwSpareChances', 'bwGutters', 'bwTotalPins',
  'bestVisit', 'bestCheckout', 'bestHit', 'bestStreak', 'streak',
  'mgBestSkinPot', 'bwBestScore', 'bwBestStreak',
  'bestDarts', 'mgBestScore', 'mgBestPar'
]);

function areStatsCountersValid(stats) {
  const checkBucket = (b) => {
    if (!b || typeof b !== 'object' || Array.isArray(b)) return false;
    for (const key of Object.keys(b)) {
      if (STAT_NUMERIC_FIELDS_SET.has(key)) {
        if (b[key] !== undefined && (typeof b[key] !== 'number' || !Number.isFinite(b[key]))) return false;
      } else if (key === 'mgBestParDiff') {
        if (b[key] !== undefined && b[key] !== null && (typeof b[key] !== 'number' || !Number.isFinite(b[key]))) return false;
      } else if (key === 'h2h') {
        if (b.h2h !== undefined) {
          if (!b.h2h || typeof b.h2h !== 'object' || Array.isArray(b.h2h)) return false;
          for (const rec of Object.values(b.h2h)) {
            if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return false;
            if (rec.games !== undefined && (typeof rec.games !== 'number' || !Number.isFinite(rec.games))) return false;
            if (rec.wins !== undefined && (typeof rec.wins !== 'number' || !Number.isFinite(rec.wins))) return false;
          }
        }
      }
    }
    return true;
  };
  for (const pStat of Object.values(stats)) {
    if (!pStat || typeof pStat !== 'object' || Array.isArray(pStat)) return false;
    for (const rf of ['games', 'wins', 'botGames', 'botWins']) {
      if (pStat[rf] !== undefined && (typeof pStat[rf] !== 'number' || !Number.isFinite(pStat[rf]))) return false;
    }
    if (pStat.byMode !== undefined) {
      if (!pStat.byMode || typeof pStat.byMode !== 'object' || Array.isArray(pStat.byMode)) return false;
      if (!Object.values(pStat.byMode).every(checkBucket)) return false;
    }
    if (pStat.botByMode !== undefined) {
      if (!pStat.botByMode || typeof pStat.botByMode !== 'object' || Array.isArray(pStat.botByMode)) return false;
      if (!Object.values(pStat.botByMode).every(checkBucket)) return false;
    }
    if (pStat.botByLevel !== undefined) {
      if (!pStat.botByLevel || typeof pStat.botByLevel !== 'object' || Array.isArray(pStat.botByLevel)) return false;
      for (const lvlObj of Object.values(pStat.botByLevel)) {
        if (!lvlObj || typeof lvlObj !== 'object' || Array.isArray(lvlObj)) return false;
        if (!Object.values(lvlObj).every(checkBucket)) return false;
      }
    }
  }
  return true;
}

export function validateBackupPayload(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return { ok: false, error: 'Contenu JSON vide.' };
    try {
      obj = JSON.parse(trimmed);
    } catch (e) {
      return { ok: false, error: 'JSON invalide (erreur de syntaxe).' };
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, error: 'Format de sauvegarde invalide.' };
  }
  if (hasDangerousKeysDeep(obj)) {
    return { ok: false, error: 'Sauvegarde rejetée (clés interdites détectées).' };
  }
  if (obj.app !== 'flechettes-v4') {
    return { ok: false, error: "Ce fichier n'est pas une sauvegarde Fléchettes V4." };
  }
  if (!Array.isArray(obj.players) || !obj.players.every((n) => typeof n === 'string')) {
    return { ok: false, error: 'Liste de joueurs invalide.' };
  }
  if (!obj.stats || typeof obj.stats !== 'object' || Array.isArray(obj.stats)) {
    return { ok: false, error: 'Données statistiques invalides.' };
  }
  if (!areStatsCountersValid(obj.stats)) {
    return { ok: false, error: 'Compteurs statistiques invalides (valeurs non numériques).' };
  }
  const matchLog = obj.matchLog === undefined ? [] : obj.matchLog;
  if (!Array.isArray(matchLog)) {
    return { ok: false, error: 'Historique de matchs invalide.' };
  }
  const players = obj.players.map((n) => n.trim()).filter(Boolean);
  const cleanLog = matchLog.filter((e) => e && typeof e === 'object' && e.id).slice(0, MATCH_LOG_MAX);
  return {
    ok: true,
    data: {
      app: 'flechettes-v4',
      version: Number(obj.version || 1),
      exportedAt: obj.exportedAt || null,
      players,
      stats: obj.stats,
      matchLog: cleanLog
    },
    summary: {
      playersCount: players.length,
      statsCount: Object.keys(obj.stats).length,
      matchLogCount: cleanLog.length
    }
  };
}

const STAT_SUM_FIELDS = [
  'games', 'wins', 'draws', 'podiums', 'darts', 'points', 'bulls', 'tons', 'hits',
  'winDarts', 'winCountWithDarts', 'legsWon', 'legsLost',
  'totalDmgDealt', 'crits',
  'shipsSunk', 'shipsLost', 'navalHits', 'navalShots', 'oneShots',
  'roundsWon', 'roundsPlayed', 'perfectRounds',
  'mgHolesPlayed', 'mgTotalStrokes', 'mgTotalPar', 'mgMultiGames', 'mgMultiWins',
  'mgHios', 'mgBirdies', 'mgMisses', 'mgSkins', 'mgWaterCount', 'mgRampHits',
  'bwFramesPlayed', 'bwTotalScore', 'bwMultiGames', 'bwMultiWins',
  'bwStrikes', 'bwSpares', 'bwSpareChances', 'bwGutters', 'bwTotalPins'
];

const STAT_MAX_FIELDS = [
  'bestVisit', 'bestCheckout', 'bestHit', 'bestStreak', 'streak',
  'mgBestSkinPot', 'bwBestScore', 'bwBestStreak'
];

function mergeStatBuckets(buckets) {
  const out = { h2h: {} };
  STAT_SUM_FIELDS.forEach((f) => { out[f] = 0; });
  STAT_MAX_FIELDS.forEach((f) => { out[f] = 0; });
  out.bestDarts = 0;
  out.mgBestScore = 0;
  out.mgBestPar = 0;
  out.mgBestParDiff = null;

  buckets.forEach((b) => {
    if (!b || typeof b !== 'object') return;
    STAT_SUM_FIELDS.forEach((f) => {
      if (typeof b[f] === 'number' && Number.isFinite(b[f])) out[f] += b[f];
    });
    STAT_MAX_FIELDS.forEach((f) => {
      if (typeof b[f] === 'number' && Number.isFinite(b[f]) && b[f] > out[f]) out[f] = b[f];
    });
    if (typeof b.bestDarts === 'number' && b.bestDarts > 0) {
      if (out.bestDarts === 0 || b.bestDarts < out.bestDarts) out.bestDarts = b.bestDarts;
    }
    const bHasMgRec = typeof b.mgBestParDiff === 'number' || (typeof b.mgBestScore === 'number' && b.mgBestScore > 0);
    if (bHasMgRec) {
      const bDiff = typeof b.mgBestParDiff === 'number'
        ? b.mgBestParDiff
        : ((b.mgBestScore || 0) - (b.mgBestPar || 0));
      const bScore = b.mgBestScore || 0;
      const shouldReplace = out.mgBestParDiff === null
        || bDiff < out.mgBestParDiff
        || (bDiff === out.mgBestParDiff && bScore > 0 && (out.mgBestScore === 0 || bScore < out.mgBestScore));
      if (shouldReplace) {
        out.mgBestParDiff = bDiff;
        out.mgBestScore = bScore;
        out.mgBestPar = b.mgBestPar || 0;
      }
    }
    if (b.h2h && typeof b.h2h === 'object') {
      Object.entries(b.h2h).forEach(([opp, rec]) => {
        if (!rec || typeof rec !== 'object') return;
        if (!out.h2h[opp]) out.h2h[opp] = { games: 0, wins: 0, draws: 0 };
        out.h2h[opp].games += rec.games || 0;
        out.h2h[opp].wins += rec.wins || 0;
        out.h2h[opp].draws += rec.draws || 0;
      });
    }
  });

  if (out.mgBestParDiff === null) delete out.mgBestParDiff;
  return out;
}

export function mergeBackupData(current, incoming, mode = 'merge') {
  const incPlayers = Array.isArray(incoming.players) ? incoming.players.map((n) => String(n || '').trim()).filter(Boolean) : [];
  const incStats = (incoming.stats && typeof incoming.stats === 'object') ? incoming.stats : {};
  const incLog = Array.isArray(incoming.matchLog) ? incoming.matchLog : [];

  if (mode === 'replace') {
    return {
      players: [...new Set(incPlayers)],
      stats: JSON.parse(JSON.stringify(incStats)),
      matchLog: incLog
        .filter((e) => e && typeof e === 'object' && e.id)
        .sort((a, b) => (b.playedAt || 0) - (a.playedAt || 0))
        .slice(0, MATCH_LOG_MAX)
    };
  }

  // Fusion douce : ajoute les joueurs absents et uniquement les joueurs/modes non présents localement
  const curPlayers = Array.isArray(current.players) ? [...current.players] : [];
  const seenLower = new Set(curPlayers.map((n) => n.toLowerCase()));
  incPlayers.forEach((n) => {
    if (!seenLower.has(n.toLowerCase())) {
      curPlayers.push(n);
      seenLower.add(n.toLowerCase());
    }
  });

  const mergedStats = JSON.parse(JSON.stringify(current.stats && typeof current.stats === 'object' ? current.stats : {}));
  Object.entries(incStats).forEach(([pName, incPStat]) => {
    if (!incPStat || typeof incPStat !== 'object') return;
    if (!mergedStats[pName]) {
      mergedStats[pName] = JSON.parse(JSON.stringify(incPStat));
      return;
    }
    const target = mergedStats[pName];
    if (!target.byMode || typeof target.byMode !== 'object') target.byMode = {};

    const getConsistentParents = (container) => {
      const consistent = new Set();
      Object.entries(container).forEach(([mk, mv]) => {
        if (!mv || mk.includes('__')) return;
        const prefix = `${mk}__`;
        const children = Object.entries(container).filter(([ck, cv]) => ck.startsWith(prefix) && cv && typeof cv === 'object');
        if (children.length === 0) return;
        const sumG = children.reduce((s, [, cv]) => s + (cv.games || 0), 0);
        if (sumG === (mv.games || 0)) consistent.add(mk);
      });
      return consistent;
    };

    const reaggregateParents = (container, parentKeys, consistentParents) => {
      parentKeys.forEach((parent) => {
        if (!container[parent] || consistentParents.has(parent)) {
          const prefix = `${parent}__`;
          const childBuckets = Object.entries(container)
            .filter(([ck, cv]) => ck.startsWith(prefix) && cv && typeof cv === 'object')
            .map(([, cv]) => cv);
          if (childBuckets.length > 0) container[parent] = mergeStatBuckets(childBuckets);
        }
      });
    };

    const consistentByModeParents = getConsistentParents(target.byMode);
    const addedByModeParents = new Set();
    Object.entries(incPStat.byMode || {}).forEach(([mk, mv]) => {
      if (!target.byMode[mk]) {
        target.byMode[mk] = JSON.parse(JSON.stringify(mv));
        if (mk.includes('__')) addedByModeParents.add(mk.split('__')[0]);
      }
    });
    reaggregateParents(target.byMode, addedByModeParents, consistentByModeParents);

    if (!target.botByMode || typeof target.botByMode !== 'object') target.botByMode = {};
    if (!target.botByLevel || typeof target.botByLevel !== 'object') target.botByLevel = {};

    const consistentBotModeParents = getConsistentParents(target.botByMode);

    // Repérer avant fusion quelles clés de botByMode sont cohérentes avec botByLevel
    const consistentBotKeys = new Set();
    Object.entries(target.botByMode).forEach(([mk, mv]) => {
      if (!mv || typeof mv !== 'object') return;
      let lvlSum = 0;
      Object.values(target.botByLevel).forEach((lvlObj) => {
        if (lvlObj && lvlObj[mk] && typeof lvlObj[mk].games === 'number') {
          lvlSum += lvlObj[mk].games;
        }
      });
      if (lvlSum === (mv.games || 0)) consistentBotKeys.add(mk);
    });

    const addedBotModeParents = new Set();
    Object.entries(incPStat.botByMode || {}).forEach(([mk, mv]) => {
      if (!target.botByMode[mk]) {
        target.botByMode[mk] = JSON.parse(JSON.stringify(mv));
        if (mk.includes('__')) addedBotModeParents.add(mk.split('__')[0]);
      }
    });

    const addedBotKeys = new Set();
    Object.entries(incPStat.botByLevel || {}).forEach(([lvl, lvlObj]) => {
      if (!lvlObj || typeof lvlObj !== 'object') return;
      if (!target.botByLevel[lvl]) {
        target.botByLevel[lvl] = JSON.parse(JSON.stringify(lvlObj));
        Object.keys(lvlObj).forEach((mk) => addedBotKeys.add(mk));
      } else {
        Object.entries(lvlObj).forEach(([mk, mv]) => {
          if (!target.botByLevel[lvl][mk]) {
            target.botByLevel[lvl][mk] = JSON.parse(JSON.stringify(mv));
            addedBotKeys.add(mk);
          }
        });
      }
    });

    addedBotKeys.forEach((mk) => {
      if (!target.botByMode[mk] || consistentBotKeys.has(mk)) {
        const buckets = [];
        Object.values(target.botByLevel).forEach((lvlObj) => {
          if (lvlObj && lvlObj[mk]) buckets.push(lvlObj[mk]);
        });
        if (buckets.length > 0) {
          target.botByMode[mk] = mergeStatBuckets(buckets);
          if (mk.includes('__')) addedBotModeParents.add(mk.split('__')[0]);
        }
      }
    });
    reaggregateParents(target.botByMode, addedBotModeParents, consistentBotModeParents);

    let games = 0;
    let wins = 0;
    Object.entries(target.byMode).forEach(([mk, mv]) => {
      if (!mv || mk.includes('__')) return;
      games += mv.games || 0;
      wins += mv.wins || 0;
    });
    let botGames = 0;
    let botWins = 0;
    Object.entries(target.botByMode).forEach(([mk, mv]) => {
      if (!mv || mk.includes('__')) return;
      botGames += mv.games || 0;
      botWins += mv.wins || 0;
    });
    target.games = games;
    target.wins = wins;
    target.botGames = botGames;
    target.botWins = botWins;
  });

  const logById = new Map();
  [...(Array.isArray(current.matchLog) ? current.matchLog : []), ...incLog].forEach((e) => {
    if (e && typeof e === 'object' && e.id && !logById.has(e.id)) {
      logById.set(e.id, e);
    }
  });
  const mergedLog = Array.from(logById.values())
    .sort((a, b) => (b.playedAt || 0) - (a.playedAt || 0))
    .slice(0, MATCH_LOG_MAX);

  return {
    players: curPlayers,
    stats: mergedStats,
    matchLog: mergedLog
  };
}
