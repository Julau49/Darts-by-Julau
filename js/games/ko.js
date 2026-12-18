/* =====================================================================
   MOTEUR DE JEU MODE BOXE / KO (2 À 8 JOUEURS • 50/100/150 PV)
===================================================================== */
import { dartLabel } from './entities.js';
import { getBeatScoreCheckout } from '../checkout.js';
import { rollBoostedSector, scoreWithBonusMalus } from './custom/engine.js';

function nextAliveKoIdx(game, fromIdx) {
  const n = game.players.length;
  for (let s = 1; s <= n; s++) {
    const idx = (fromIdx + s) % n;
    if (game.players[idx].rank === null) return idx;
  }
  return fromIdx;
}

export function applyKoDart(game, val, mult, hooks) {
  const aliveBefore = game.players.map((pl, idx) => ({ pl, idx })).filter((x) => x.pl.rank === null);
  if (aliveBefore.every((x) => x.pl.roundDarts.length === 0)) {
    game.lastCombatEvent = null;
  }

  const p = game.players[game.activeIdx];
  const bs = game.koBoostedSector && game.boostedSector ? game.boostedSector : null;
  const scored = scoreWithBonusMalus(bs, val, mult, dartLabel(val, mult));
  const { pts, isBoosted, isMalus, displayLabel } = scored;
  const isBull = val === 25;

  p.roundDarts.push({ label: displayLabel, pts, isBull, isBoosted, isMalus });
  p.roundScore += pts;
  p.totalPoints += pts;
  p.totalDarts += 1;
  if (isBull) p.bulls += 1;

  const roundDone = aliveBefore.every((x) => x.pl.roundDarts.length >= 3);
  if (roundDone) {
    aliveBefore.forEach(({ pl }) => {
      pl.lastVisit = [...pl.roundDarts];
      if (pl.roundScore > pl.bestVisit) pl.bestVisit = pl.roundScore;
    });

    const maxScore = Math.max(...aliveBefore.map((x) => x.pl.roundScore));
    const leaders = aliveBefore.filter((x) => x.pl.roundScore === maxScore);
    const victims = aliveBefore.filter((x) => x.pl.roundScore < maxScore);

    if (victims.length === 0) {
      game.lastCombatEvent = {
        id: Date.now() + Math.random(),
        type: 'tie',
        leaderNames: leaders.map((l) => l.pl.name),
        leaderScore: maxScore,
        scoreA: maxScore,
        scoreB: maxScore,
        dmg: 0,
        victimIds: [],
        hits: []
      };
      hooks.playSound('bust');
      hooks.showToast(`🛡️ Double garde (${maxScore} pts) • 0 PV perdu`);
    } else {
      const alreadyKoCount = game.players.filter((pl) => pl.rank !== null).length;
      const defaultHp = game.koMaxHp || 100;
      const hitsSummary = [];
      const koedThisRound = [];
      let maxDmg = 0;
      let totalDmg = 0;

      victims.forEach(({ pl: v, idx: vIdx }) => {
        const dmg = maxScore - v.roundScore;
        const hpBefore = v.hp ?? defaultHp;
        const rawAfter = hpBefore - dmg;
        v.hp = Math.max(0, rawAfter);
        v.damageTaken = (v.damageTaken || 0) + dmg;
        totalDmg += dmg;
        if (dmg > maxDmg) maxDmg = dmg;
        const isKo = v.hp <= 0;
        hitsSummary.push({
          idx: vIdx,
          name: v.name,
          score: v.roundScore,
          dmg,
          hpLeft: v.hp,
          isCrit: dmg > 30,
          ko: isKo
        });
        if (isKo) {
          koedThisRound.push({ idx: vIdx, pl: v, rawAfter, roundScore: v.roundScore });
        }
      });

      if (leaders.length === 1) {
        const att = leaders[0].pl;
        att.damageDealt = (att.damageDealt || 0) + totalDmg;
        if (maxDmg > (att.bestHit || 0)) att.bestHit = maxDmg;
        att.crits = (att.crits || 0) + hitsSummary.filter((h) => h.dmg > 30).length;
      } else {
        leaders.forEach(({ pl: att }) => {
          att.damageDealt = (att.damageDealt || 0) + maxDmg;
          if (maxDmg > (att.bestHit || 0)) att.bestHit = maxDmg;
          if (maxDmg > 30) att.crits = (att.crits || 0) + 1;
        });
      }

      if (koedThisRound.length > 0) {
        koedThisRound.sort((a, b) =>
          (a.rawAfter - b.rawAfter)
          || (a.roundScore - b.roundScore)
          || ((a.pl.damageDealt || 0) - (b.pl.damageDealt || 0))
        );
        koedThisRound.forEach((k, orderIdx) => {
          k.pl.rank = game.players.length - alreadyKoCount - orderIdx;
        });
      }

      const survivors = game.players.map((pl, idx) => ({ pl, idx })).filter((x) => x.pl.rank === null);
      const isCrit = maxDmg > 30;
      const evType = koedThisRound.length > 0
        ? 'ko'
        : (isCrit ? 'crit' : (maxDmg >= 15 ? 'heavy' : 'light'));

      game.lastCombatEvent = {
        id: Date.now() + Math.random(),
        type: evType,
        attackerIdx: leaders[0].idx,
        victimIdx: hitsSummary[0].idx,
        attackerName: leaders.map((l) => l.pl.name).join(' & '),
        victimName: hitsSummary[0].name,
        leaderNames: leaders.map((l) => l.pl.name),
        leaderScore: maxScore,
        attackerScore: maxScore,
        victimScore: hitsSummary[0].score,
        dmg: maxDmg,
        hits: hitsSummary,
        victimIds: victims.map((v) => v.idx),
        koNames: koedThisRound.map((k) => k.pl.name),
        ko: survivors.length <= 1
      };

      if (survivors.length <= 1) {
        if (survivors.length === 1) {
          survivors[0].pl.rank = 1;
        }
        game.finishedOrder = game.players
          .map((pl, idx) => ({ rank: pl.rank || 99, idx }))
          .sort((a, b) => a.rank - b.rank)
          .map((x) => x.idx);
        hooks.playSound('ko');
        hooks.onFinishMatch();
        return;
      }

      if (koedThisRound.length > 0) {
        hooks.playSound('ko');
        const namesTxt = koedThisRound.map((k) => k.pl.name).join(', ');
        hooks.showToast(`💀 K.O. ! ${namesTxt} éliminé${koedThisRound.length > 1 ? 's' : ''} (${survivors.length} survivants) !`);
      } else {
        hooks.playSound(isCrit ? 'crit' : 'hit');
        if (hitsSummary.length === 1) {
          const h = hitsSummary[0];
          hooks.showToast(isCrit
            ? `💥 COUP CRITIQUE ! ${leaders[0].pl.name} inflige -${h.dmg} PV à ${h.name} !`
            : `🥊 ${leaders[0].pl.name} frappe ${h.name} : -${h.dmg} PV !`);
        } else {
          hooks.showToast(isCrit
            ? `💥 COUP CRITIQUE ! ${game.lastCombatEvent.attackerName} domine à ${maxScore} pts (jusqu'à -${maxDmg} PV) !`
            : `🥊 ${game.lastCombatEvent.attackerName} domine à ${maxScore} pts !`);
        }
      }
    }

    game.legNumber += 1;
    game.legStarterIdx = nextAliveKoIdx(game, game.legStarterIdx);
    game.activeIdx = game.legStarterIdx;
    game.players.forEach((pl) => {
      pl.roundDarts = [];
      pl.roundScore = 0;
    });
    if (game.koBoostedSector) {
      game.boostedSector = rollBoostedSector(game.boostedSector);
    }
    return;
  }

  if (isMalus) {
    hooks.playSound('bust');
    hooks.showToast(`💀 MALUS ! Secteur ${bs.malusNum} touché : 0 pt sur cette fléchette !`);
  } else if (isBoosted) {
    hooks.playSound('ton');
    hooks.showToast(`⚡ BONUS ! Secteur ${bs.num} ×${bs.mult} : +${pts} pts !`);
  } else {
    hooks.playSound(isBull ? 'bull' : (mult > 1 ? 'multi' : 'dart'));
  }

  const effectiveOrder = game.players.length > 2 ? 'burst' : game.koTurnOrder;
  if (effectiveOrder === 'burst' && p.roundDarts.length < 3) {
    return;
  }
  const n = game.players.length;
  for (let s = 1; s <= n; s++) {
    const nxt = (game.activeIdx + s) % n;
    const pl = game.players[nxt];
    if (pl.rank === null && pl.roundDarts.length < 3) {
      game.activeIdx = nxt;
      return;
    }
  }
}

export function getKoCardInsight(game, p, idx, isAct) {
  if (!isAct || p.isBot || p.rank !== null) return null;
  const finishedOthers = game.players.filter(
    (pl, i) => i !== idx && pl.rank === null && pl.roundDarts.length >= 3
  );
  if (finishedOthers.length === 0) return null;

  const dartsLeft = 3 - p.roundDarts.length;
  if (dartsLeft <= 0) return null;

  let bestOther = finishedOthers[0];
  finishedOthers.forEach((fo) => {
    if (fo.roundScore > bestOther.roundScore) bestOther = fo;
  });

  const diff = p.roundScore - bestOther.roundScore;
  if (diff > 0) {
    return { kind: 'ko-ahead', dmg: diff, isCrit: diff > 30 };
  }
  if (diff === 0) {
    return { kind: 'ko-tie' };
  }

  const neededToBlock = bestOther.roundScore - p.roundScore;
  const bs = game.koBoostedSector && game.boostedSector ? game.boostedSector : null;
  const malusNum = bs && bs.malusNum ? bs.malusNum : null;
  const maxNormalDart = malusNum === 20 ? 57 : 60;
  const maxDartPts = bs ? Math.max(maxNormalDart, bs.num * 3 * bs.mult) : 60;

  if (neededToBlock <= dartsLeft * maxNormalDart) {
    return {
      kind: 'ko-block',
      needed: neededToBlock,
      route: getBeatScoreCheckout(neededToBlock, dartsLeft, malusNum)
    };
  }
  if (bs && neededToBlock <= dartsLeft * maxDartPts) {
    return {
      kind: 'ko-block-boost',
      needed: neededToBlock,
      boost: bs
    };
  }
  const minLoss = neededToBlock - dartsLeft * maxDartPts;
  return {
    kind: 'ko-danger',
    minLoss,
    isCritRisk: minLoss > 30
  };
}
