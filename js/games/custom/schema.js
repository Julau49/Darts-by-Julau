/* =====================================================================
   SCHÉMA EXTENSIBLE DES RÈGLES PERSONNALISÉES (MES RÈGLES)
===================================================================== */
import { KEYS } from '../../constants.js';
import { state } from '../../state.js';
import { safeLoad, safeSave } from '../../storage.js';

export const DEFAULT_RULE = {
  id: 'default-duel-3-bulle',
  name: 'Duel 3 Flèches – Règle Bulle',
  dartsPerRound: 3,
  turnOrder: 'alternating',
  targetWins: 3,
  twoAhead: true,
  bullRuleMode: 'win',
  boostedSector: false
};

/**
 * Indique si les règles spéciales de la bulle (gain/reset) sont compatibles
 * avec la règle (autorisé uniquement en mode 1 par 1 alterné).
 */
export function isBullRuleAllowed(rule) {
  return !rule || rule.turnOrder !== 'burst';
}

export function getEffectiveBullRuleMode(rule) {
  if (!isBullRuleAllowed(rule)) return 'off';
  const mode = rule && rule.bullRuleMode;
  return (mode === 'win' || mode === 'reset' || mode === 'off') ? mode : 'off';
}

/**
 * Normalise une règle issue du stockage ou du formulaire tout en gardant
 * une rétrocompatibilité stricte avec le format localStorage V4.
 */
export function normalizeRule(r) {
  if (!r || typeof r !== 'object') return null;
  const dartsPerRound = Math.max(1, Math.min(3, Number(r.dartsPerRound || 3)));
  const turnOrder = r.turnOrder === 'alternating' ? 'alternating' : 'burst';
  const targetWins = Math.max(1, Math.min(10, Number(r.targetWins || 3)));
  const twoAhead = Boolean(r.twoAhead);
  const bullRuleMode = turnOrder === 'burst'
    ? 'off'
    : getEffectiveBullRuleMode({ turnOrder, bullRuleMode: r.bullRuleMode });
  const boostedSector = Boolean(r.boostedSector);

  return {
    id: String(r.id || ('rule-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6))),
    name: String(r.name || 'Règle personnalisée').trim() || 'Règle personnalisée',
    dartsPerRound,
    turnOrder,
    targetWins,
    twoAhead,
    bullRuleMode,
    boostedSector
  };
}

export function ensureRulesSeeded() {
  const loaded = safeLoad(KEYS.rules, null);
  if (Array.isArray(loaded) && loaded.length > 0) {
    const clean = loaded.map(normalizeRule).filter(Boolean);
    state.customRules = clean.length > 0 ? clean : [{ ...DEFAULT_RULE }];
  } else {
    state.customRules = [{ ...DEFAULT_RULE }];
  }
  safeSave(KEYS.rules, state.customRules);
}

export function describeCustomRule(rule) {
  if (!rule) return '';
  const effectiveBull = getEffectiveBullRuleMode(rule);
  const dTxt = `${rule.dartsPerRound} flèche${rule.dartsPerRound > 1 ? 's' : ''}`;
  const ordTxt = rule.turnOrder === 'alternating'
    ? '<strong>1 par 1 (alterné)</strong> : chacun lance 1 flèche à tour de rôle'
    : `<strong>Volée complète</strong> : chaque joueur lance ses ${dTxt} d'affilée`;
  const winTxt = `Duel à <strong>2 joueurs</strong> : premier à <strong>${rule.targetWins} manche${rule.targetWins > 1 ? 's' : ''}</strong>${rule.twoAhead ? ' avec <strong>2 manches d\'écart</strong>' : ''}.`;

  let bullTxt = ' Le meilleur cumul de points remporte la manche.';
  if (effectiveBull === 'win') {
    bullTxt = ' <strong>🎯 Bulle - gain de manche :</strong> si un joueur fait 25 ou 50, l\'adversaire doit répondre immédiatement par 25 ou 50 sinon il perd la manche.';
  } else if (effectiveBull === 'reset') {
    bullTxt = ' <strong>🔄 Bulle - reset manche :</strong> toute bulle (25 ou 50) annule immédiatement la manche et remet les scores à 0.';
  }
  const boostTxt = rule.boostedSector
    ? ' <strong>⚡💀 Bonus / Malus :</strong> à chaque manche, 1 bonus calibré (<strong>4–13</strong>, <strong>×2 à ×7</strong>) et 2 malus distincts (<strong>14–20</strong>, dont ≥1 dans <strong>17–20</strong>) à <strong>0 pt</strong> sur tout le secteur.'
    : '';
  return `Cumul sur <strong>${dTxt} par manche</strong> (${ordTxt}). ${winTxt}${bullTxt}${boostTxt}`;
}
