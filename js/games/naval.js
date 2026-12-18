/* =====================================================================
   MOTEUR DE JEU BATAILLE NAVALE (1v1 SECRET, 1 PAR 1 ALTERNÉ)
===================================================================== */
import { BOARD_ORDER } from '../constants.js';
import { dartLabel } from './entities.js';

export function generateRandomShips(count = 3) {
  const pool = Array.from({ length: 20 }, (_, i) => i + 1);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count).map((sector) => ({
    sector,
    hp: 3,
    maxHp: 3,
    discovered: false
  }));
}

export function generateBullClue(attacker, defender, mult) {
  const aliveShips = (defender.ships || []).filter((s) => s.hp > 0);
  if (aliveShips.length === 0) return null;

  const existingTargets = new Set((attacker.clues || []).filter((c) => !c.resolved).map((c) => c.targetSector));
  const undiscoveredNoClue = aliveShips.filter((s) => !s.discovered && !existingTargets.has(s.sector));
  const undiscovered = aliveShips.filter((s) => !s.discovered);
  const pool = undiscoveredNoClue.length > 0
    ? undiscoveredNoClue
    : (undiscovered.length > 0 ? undiscovered : aliveShips);

  const ship = pool[Math.floor(Math.random() * pool.length)];
  const span = mult === 2 ? 4 : 5;
  const shipIdx = BOARD_ORDER.indexOf(ship.sector);
  const offset = Math.floor(Math.random() * span);
  const startIdx = (shipIdx - offset + 20) % 20;

  const arcSectors = [];
  for (let k = 0; k < span; k++) {
    arcSectors.push(BOARD_ORDER[(startIdx + k) % 20]);
  }

  return {
    targetSector: ship.sector,
    startNum: arcSectors[0],
    endNum: arcSectors[arcSectors.length - 1],
    span,
    arcSectors,
    resolved: false
  };
}

export function applyNavalDart(game, val, mult, hooks) {
  const p = game.players[game.activeIdx];
  const opp = game.players[1 - game.activeIdx];
  const label = dartLabel(val, mult);

  p.totalDarts += 1;
  p.navalShots = (p.navalShots || 0) + 1;
  p.lastVisit = [{ label, pts: 0, isBull: val === 25 }];

  const eventId = Date.now() + Math.random();

  if (val === 0) {
    game.navalEvent = {
      id: eventId,
      type: 'miss',
      attackerIdx: game.activeIdx,
      attackerName: p.name,
      defenderName: opp.name,
      sector: 0,
      mult: 1
    };
    hooks.playSound('splash');
  } else if (val === 25) {
    p.bulls += 1;
    const clue = generateBullClue(p, opp, mult);
    if (clue) {
      if (!Array.isArray(p.clues)) p.clues = [];
      p.clues.push(clue);
    }
    game.navalEvent = {
      id: eventId,
      type: 'clue',
      attackerIdx: game.activeIdx,
      attackerName: p.name,
      defenderName: opp.name,
      sector: 25,
      mult,
      clue
    };
    hooks.playSound('radar');
  } else {
    const ship = (opp.ships || []).find((s) => s.sector === val);
    if (!ship) {
      if (!Array.isArray(p.revealedMisses)) p.revealedMisses = [];
      if (!p.revealedMisses.includes(val)) p.revealedMisses.push(val);
      game.navalEvent = {
        id: eventId,
        type: 'miss',
        attackerIdx: game.activeIdx,
        attackerName: p.name,
        defenderName: opp.name,
        sector: val,
        mult
      };
      hooks.playSound('splash');
    } else if (ship.hp <= 0) {
      game.navalEvent = {
        id: eventId,
        type: 'already-sunk',
        attackerIdx: game.activeIdx,
        attackerName: p.name,
        defenderName: opp.name,
        sector: val,
        mult
      };
      hooks.playSound('splash');
    } else {
      const wasFull = ship.hp === 3;
      const actualDmg = Math.min(ship.hp, mult);
      ship.hp = Math.max(0, ship.hp - mult);
      ship.discovered = true;
      p.navalHits = (p.navalHits || 0) + 1;
      p.navalDmg = (p.navalDmg || 0) + actualDmg;

      if (ship.hp === 0) {
        (p.clues || []).forEach((c) => {
          if (c.targetSector === val) c.resolved = true;
        });
        const isOneShot = wasFull && mult === 3;
        if (isOneShot) p.navalOneShots = (p.navalOneShots || 0) + 1;
        const remaining = opp.ships.filter((s) => s.hp > 0).length;

        game.navalEvent = {
          id: eventId,
          type: 'sunk',
          attackerIdx: game.activeIdx,
          attackerName: p.name,
          defenderName: opp.name,
          sector: val,
          mult,
          dmg: actualDmg,
          oneShot: isOneShot,
          remaining
        };

        if (remaining === 0) {
          p.rank = 1;
          opp.rank = 2;
          game.finishedOrder = [game.activeIdx, 1 - game.activeIdx];
          hooks.playSound('ko');
          hooks.onFinishMatch();
          return;
        }

        hooks.playSound('sunk');
      } else {
        game.navalEvent = {
          id: eventId,
          type: 'hit',
          attackerIdx: game.activeIdx,
          attackerName: p.name,
          defenderName: opp.name,
          sector: val,
          mult,
          dmg: actualDmg,
          hpLeft: ship.hp
        };
        hooks.playSound('hit');
      }
    }
  }

  game.activeIdx = 1 - game.activeIdx;
  if (game.activeIdx === game.legStarterIdx) {
    game.legNumber += 1;
  }
}
