/* =====================================================================
   NAVIGATION ENTRE VUES & DESCRIPTIONS DYNAMIQUES DES MODES
===================================================================== */
import { state } from '../state.js';
import { normalizeRule, describeCustomRule, getEffectiveBullRuleMode } from '../games/custom/schema.js';

const viewCallbacks = {};

export function registerViewHandler(viewName, fn) {
  viewCallbacks[viewName] = fn;
}

function resetViewScroll(viewEl) {
  if (!viewEl) return;
  const reset = () => {
    if (viewEl.classList.contains('hidden')) return;
    viewEl.querySelectorAll('.scroll-area').forEach((sc) => {
      sc.scrollTop = 0;
    });
  };
  reset();
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(reset);
  }
}

export function showView(name) {
  if (name !== 'game' && viewCallbacks.leaveGame) {
    viewCallbacks.leaveGame();
  }
  let activeEl = null;
  ['home', 'players', 'setup', 'naval-place', 'game', 'win', 'stats', 'training-setup', 'training', 'training-summary'].forEach((v) => {
    const el = document.getElementById('view-' + v);
    if (el) {
      el.classList.toggle('hidden', v !== name);
      if (v === name) activeEl = el;
    }
  });
  if (name !== 'home') resetViewScroll(activeEl);
  if (viewCallbacks[name]) viewCallbacks[name]();
}

export function buildModeDescription(mode, cfg) {
  const c = cfg || {};
  if (mode === '501' || mode === '301') {
    const start = mode === '501' ? 501 : 301;
    const legs = c.legsToWin || 1;
    const outTxt = c.outMode === 'straight'
      ? '<strong>Straight Out</strong> : terminez exactement à 0 sur n\'importe quelle zone.'
      : '<strong>Double Out</strong> : la dernière flèche doit obligatoirement toucher un <strong>Double</strong> ou la <strong>Bulle rouge (50)</strong>. Un score de 1 provoque un Bust.';
    const teamTxt = c.isTeamMode
      ? ' En mode <strong>Équipes</strong>, le score est commun, les coéquipiers tournent automatiquement à chaque volée et vos stats sont enregistrées en solo.'
      : '';
    return `Partez de <strong>${start} points</strong> jusqu'à 0 en <strong>${legs} manche${legs > 1 ? 's' : ''} gagnante${legs > 1 ? 's' : ''}</strong>. ${outTxt} En cas de <strong>Bust</strong>, le score revient à celui du début de la volée.${teamTxt}`;
  }
  if (mode === 'cricket') {
    if (c.cricketVariant === 'cutthroat') {
      return '<strong>Cricket Cut-Throat</strong> : fermez les cibles <strong>20 à 15 + Bulle</strong> (3 touches chacune). Chaque touche supplémentaire inflige des points de pénalité aux adversaires qui n\'ont pas encore fermé cette cible. Le <strong>plus petit score</strong> une fois tout fermé gagne.';
    }
    return '<strong>Cricket Classique</strong> : fermez les cibles <strong>20 à 15 + Bulle</strong> (3 touches chacune). Une fois fermée, chaque touche supplémentaire vous rapporte des points tant qu\'au moins un adversaire ne l\'a pas fermée. Le <strong>plus haut score</strong> une fois tout fermé gagne.';
  }
  if (mode === 'horloge') {
    const objTxt = c.horlogeBull ? '<strong>1 à 20 puis la Bulle</strong>' : '<strong>1 à 20</strong>';
    const speedTxt = c.horlogeFast
      ? 'Mode <strong>Rapide (Saut D/T)</strong> : Simple +1, Double +2, Triple +3.'
      : 'Mode <strong>Classique (×1)</strong> : Simple, Double ou Triple font avancer d\'un seul numéro.';
    return `Touchez chaque numéro dans l'ordre de ${objTxt}. ${speedTxt}`;
  }
  if (mode === 'ko') {
    const koHp = c.koMaxHp || 100;
    const isMulti = (c.participantCount || 2) > 2;
    const ordTxt = (isMulti || c.koTurnOrder === 'burst')
      ? '<strong>Volée complète</strong> : chaque boxeur lance ses 3 flèches d\'affilée'
      : '<strong>1 par 1 (alterné)</strong> : chacun lance 1 flèche à tour de rôle';
    const boostTxt = c.koBoostedSector
      ? ' <strong>⚡💀 Bonus / Malus :</strong> à chaque round, 1 bonus calibré (<strong>4–13</strong>, <strong>×2 à ×7</strong>) et 2 malus distincts (<strong>14–20</strong>, dont ≥1 dans <strong>17–20</strong>) à <strong>0 pt</strong>.'
      : '';
    return `Chaque joueur démarre à <strong>${koHp} PV</strong> (3 flèches/round, ${ordTxt}). À la fin de chaque round, le meilleur score devient la référence : chaque adversaire en dessous perd l'écart en PV (<strong>&gt; 30 PV = Coup Critique 💥</strong>). Le dernier debout gagne !${boostTxt}`;
  }
  if (mode === 'decathlon') {
    const rounds = c.decathlonRounds || 6;
    const pCount = Math.max(2, Number(c.participantCount || 2));
    return `<strong>${rounds} manches</strong> tirées au sort parmi <strong>150 épreuves</strong> (3 flèches par manche en volée complète). À ${pCount} joueurs : le 1er marque <strong>${pCount} pts</strong>, le 2e <strong>${Math.max(1, pCount - 1)} pt${pCount - 1 > 1 ? 's' : ''}</strong>… (0 pt en cas de Bust ou d'échec total, ex-æquo partagés). Le plus gros total gagne !`;
  }
  if (mode === 'naval') {
    return 'Placement secret de <strong>3 bateaux</strong> (3 PV chacun) sur les secteurs <strong>1 à 20</strong>. Tir en <strong>1 par 1 alterné</strong> : Simple <strong>-1 PV</strong>, Double <strong>-2 PV</strong>, Triple <strong>-3 PV (Coulé direct)</strong>. Toute <strong>Bulle (25 ou 50)</strong> révèle un <strong>indice radar</strong> sur l\'arc d\'un bateau adverse.';
  }
  if (mode === 'minigolf') {
    const holes = Number(c.minigolfHoles || 9);
    const isSkins = c.minigolfScoring === 'skins' && (c.participantCount || 1) >= 2;
    const scoreTxt = isSkins
      ? '<strong>Trou par trou</strong> (le meilleur sur chaque trou gagne 1 pt ; en cas d\'égalité, le point s\'ajoute à la cagnotte du trou suivant)'
      : '<strong>Total de coups</strong> (additionnez vos coups sur le parcours : le total le plus bas gagne)';
    const obsTxt = c.minigolfObstacles !== false
      ? '<strong>Obstacles activés</strong> (Eau, Rampe, Tunnel, Vent, Sable sur ~35 % des trous).'
      : '<strong>Classique sans obstacles</strong>.';
    return `Parcours aléatoire de <strong>${holes} trous</strong> (numéros uniques parmi 1 à 20, Par 3 par trou) en ${scoreTxt}. Barème : Double <strong>1</strong>, Triple <strong>2</strong>, Petit Simple <strong>3</strong>, Grand Simple <strong>4</strong>, Raté <strong>5</strong>. Seule la <strong>dernière fléchette</strong> (max 3) compte : validez quand vous voulez ! ${obsTxt}`;
  }
  if (mode === 'bowling') {
    const frames = Number(c.bowlingFrames) === 5 ? 5 : 10;
    const maxPts = frames * 30;
    return `Partie de <strong>${frames} manches</strong> (score max <strong>${maxPts} pts</strong>) avec <strong>10 quilles</strong> par manche et un numéro de cible aléatoire tiré de 1 à 20. <strong>2 fléchettes</strong> par manche (3 sur la dernière manche si Strike ou Spare). Barème : <strong>Triple / Bulle 50</strong> = 10 quilles (Strike), <strong>Double / Bulle 25</strong> = 8, <strong>Petit Simple</strong> = 6, <strong>Grand Simple</strong> = 4, <strong>Secteur voisin</strong> = 2, <strong>Rigole</strong> = 0. Vrai calcul cumulé Bowling (Strike = +2 lancers suivants, Spare = +1).`;
  }
  if (mode === 'custom' && c.customRule) {
    return describeCustomRule(c.customRule);
  }
  return '';
}

export function syncSetupFromGame() {
  const g = state.game;
  if (!g) return;
  const botPlayer = Array.isArray(g.players) ? g.players.find((p) => p.isBot) : null;
  const cRule = g.customRule ? normalizeRule(g.customRule) : null;
  Object.assign(state.setup, {
    mode: g.mode,
    isTeamMode: !!g.isTeamMode,
    outMode: g.outMode === 'straight' ? 'straight' : 'double',
    cricketVariant: g.cricketVariant || 'classic',
    horlogeBull: g.horlogeBull !== undefined ? !!g.horlogeBull : true,
    horlogeFast: !!g.horlogeFast,
    customRuleId: cRule ? cRule.id : null,
    customTurnOrder: cRule ? cRule.turnOrder : state.setup.customTurnOrder,
    customTargetWins: cRule ? cRule.targetWins : state.setup.customTargetWins,
    customTwoAhead: cRule ? !!cRule.twoAhead : state.setup.customTwoAhead,
    customBullMode: cRule ? getEffectiveBullRuleMode(cRule) : state.setup.customBullMode,
    customBoostedSector: cRule ? !!cRule.boostedSector : state.setup.customBoostedSector,
    koTurnOrder: g.koTurnOrder === 'burst' ? 'burst' : 'alternating',
    koMaxHp: g.koMaxHp || 100,
    koBoostedSector: !!g.koBoostedSector,
    decathlonRounds: g.mode === 'decathlon' ? (g.legsToWin || 6) : state.setup.decathlonRounds,
    minigolfHoles: g.mode === 'minigolf' ? (g.mgCourse ? g.mgCourse.length : 9) : state.setup.minigolfHoles,
    minigolfOrder: 'random',
    minigolfScoring: g.mode === 'minigolf' ? (g.minigolfScoring || 'stroke') : state.setup.minigolfScoring,
    minigolfObstacles: g.mode === 'minigolf' ? (g.mgObstacles !== false) : state.setup.minigolfObstacles,
    bowlingFrames: g.mode === 'bowling' ? (g.bwCourse ? g.bwCourse.length : 10) : state.setup.bowlingFrames,
    vsBot: !!botPlayer,
    botDifficulty: (botPlayer && botPlayer.botDifficulty) ? botPlayer.botDifficulty : state.setup.botDifficulty
  });
  if ((g.mode === '501' || g.mode === '301') && g.legsToWin) {
    state.setup.legsToWin = g.legsToWin;
  }
  if (g.isTeamMode && Array.isArray(g.players) && g.players.length >= 2) {
    state.setup.teams = g.players.map((p) => ({ name: p.name, members: [...(p.members || [])] }));
    state.setup.activeTeamIdx = 0;
  } else if (Array.isArray(g.players)) {
    const humans = g.players.filter((p) => !p.isBot).map((p) => p.name);
    if (humans.length > 0) state.setup.selectedPlayers = humans;
  }
}
