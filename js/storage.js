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
