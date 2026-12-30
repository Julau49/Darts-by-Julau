/* =====================================================================
   MOTEUR DÉCATHLON PARTY (200 ÉPREUVES • 2 À 8 JOUEURS • 5 À 10 MANCHES)
===================================================================== */
import { BOARD_ORDER, KEYS } from '../constants.js';
import { safeLoad, safeSave } from '../storage.js';
import { dartLabel } from './entities.js';

const PARTY_RECENT_MAX = 30;

const BOTTOM_SECTORS = new Set([8, 16, 7, 19, 3, 17, 2, 15, 10]);
const TOP_SECTORS = new Set([14, 9, 12, 5, 20, 1, 18, 4, 13]);
const LEFT_SECTORS = new Set([5, 12, 9, 14, 11, 8, 16, 7, 19]);
const RIGHT_SECTORS = new Set([1, 18, 4, 13, 6, 10, 15, 2, 17]);
const Q_TR = new Set([20, 1, 18, 4, 13, 6]);
const Q_TL = new Set([11, 14, 9, 12, 5, 20]);
const Q_BR = new Set([6, 10, 15, 2, 17, 3]);
const Q_BL = new Set([3, 19, 7, 16, 8, 11]);
const Q_TR_STRICT = new Set([1, 18, 4, 13]);
const Q_BR_STRICT = new Set([10, 15, 2, 17]);
const Q_BL_STRICT = new Set([19, 7, 16, 8]);
const Q_TL_STRICT = new Set([14, 9, 12, 5]);
const BLACK_PIE = new Set([20, 18, 13, 10, 2, 3, 7, 8, 14, 12]);
const WHITE_PIE = new Set([1, 4, 6, 15, 17, 19, 16, 11, 9, 5]);
const PRIMES = new Set([2, 3, 5, 7, 11, 13, 17, 19]);

const POSSIBLE_SINGLE_DART_PTS = new Set([25, 50]);
for (let v = 1; v <= 20; v++) {
  POSSIBLE_SINGLE_DART_PTS.add(v);
  POSSIBLE_SINGLE_DART_PTS.add(v * 2);
  POSSIBLE_SINGLE_DART_PTS.add(v * 3);
}

const BOARD_INDEX = new Map(BOARD_ORDER.map((n, i) => [n, i]));

export function getDartColor(d) {
  if (!d || d.val === 0) return 'miss';
  if (d.val === 25) return d.mult === 2 ? 'red' : 'green';
  const idx = BOARD_INDEX.get(d.val);
  if (idx === undefined) return 'miss';
  if (idx % 2 === 0) return d.mult === 1 ? 'black' : 'red';
  return d.mult === 1 ? 'white' : 'green';
}

export function circDist(v1, v2) {
  const i1 = BOARD_INDEX.get(v1);
  const i2 = BOARD_INDEX.get(v2);
  if (i1 === undefined || i2 === undefined) return -1;
  const diff = Math.abs(i1 - i2);
  return Math.min(diff, 20 - diff);
}

const OPPOSITE_PAIR = new Map();
for (let i = 0; i < 10; i++) {
  OPPOSITE_PAIR.set(BOARD_ORDER[i], BOARD_ORDER[i + 10]);
  OPPOSITE_PAIR.set(BOARD_ORDER[i + 10], BOARD_ORDER[i]);
}

function hasMiss(darts) {
  return darts.some((d) => !d || d.val === 0);
}

function zeroFailResult(detail = '0 éliminatoire') {
  return {
    valid: false,
    bust: true,
    rankValue: -1,
    perfect: false,
    badgeTxt: '❌ Éliminé (0)',
    detailTxt: detail
  };
}

function buildChallenges() {
  const list = [];
  let seq = 1;
  const add = (def) => {
    list.push({ id: `d${seq++}`, ...def });
  };

  // 1. Plafonds "Sans dépasser" (12 épreuves — 0 = éliminatoire)
  [21, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130].forEach((cap) => {
    add({
      title: `${cap} sans dépasser`,
      category: 'cap',
      zeroEliminates: true,
      badge: `🎯 Max ${cap}`,
      ruleShort: `Approchez ${cap} pts en 3 flèches sans dépasser (S/D/T et Bulle autorisés, 0 = éliminé).`,
      botHint: { kind: 'cap', target: cap },
      evaluate(darts) {
        if (hasMiss(darts)) return zeroFailResult();
        const sum = darts.reduce((s, d) => s + d.pts, 0);
        const bust = sum > cap;
        const done = darts.length >= 3;
        return {
          valid: !bust,
          bust,
          rankValue: bust ? -1 : sum,
          perfect: done && !bust && sum === cap,
          badgeTxt: bust
            ? `💥 BUST (${sum})`
            : ((done && sum === cap) ? `🎯 PILE ${cap} !` : `${sum}/${cap}`),
          detailTxt: bust ? `${sum} > ${cap}` : `reste ${cap - sum}`
        };
      }
    });
  });

  // 2. Proximité libre "Plus proche de X" (10 épreuves — 0 = éliminatoire)
  [18, 27, 35, 45, 55, 65, 75, 85, 95, 115].forEach((target) => {
    add({
      title: `Plus proche de ${target}`,
      category: 'closest',
      zeroEliminates: true,
      badge: `⚖️ Cible ${target}`,
      ruleShort: `Cumulez 3 flèches pour finir au plus près de ${target} pts (S/D/T et Bulle autorisés, 0 = éliminé).`,
      botHint: { kind: 'closest', target },
      evaluate(darts) {
        if (hasMiss(darts)) return zeroFailResult();
        const sum = darts.reduce((s, d) => s + d.pts, 0);
        const diff = Math.abs(sum - target);
        const done = darts.length >= 3;
        return {
          valid: true,
          bust: false,
          rankValue: 10000 - diff,
          perfect: done && diff === 0,
          badgeTxt: (done && diff === 0) ? `🎯 PILE ${target} !` : `${sum} pts (±${diff})`,
          detailTxt: `cible ${target}`
        };
      }
    });
  });

  // 3A. Contrats progressifs par flèche (7 épreuves — 1/3, 2/3, 3/3 comptent ; 0 n'élimine pas les autres flèches)
  const makeStepContract = (title, badge, ruleShort, botHint, countOkFn, liveDetailFn = null) => {
    add({
      title,
      category: 'contract',
      zeroEliminates: false,
      badge,
      ruleShort,
      botHint,
      evaluate(darts) {
        const okCount = countOkFn(darts);
        const done = darts.length >= 3;
        const failed = done && okCount === 0;
        const perfect = done && okCount === 3;
        return {
          valid: !failed,
          bust: failed,
          rankValue: failed ? -1 : okCount * 1000,
          perfect,
          badgeTxt: done
            ? (perfect ? '✅ 3/3 Parfait !' : (failed ? '❌ 0/3 réussi' : `👍 ${okCount}/3 OK`))
            : `${okCount}/${darts.length} OK`,
          detailTxt: done && !failed
            ? `${okCount}/3`
            : (!done && liveDetailFn ? liveDetailFn(darts) : '')
        };
      }
    });
  };

  makeStepContract(
    'Contrat Pairs (3 fl.)',
    '⚖️ Pairs /3',
    'Chaque flèche sur un numéro pair (2 à 20, S/D/T, hors Bulle) rapporte +1. 0 toléré (score /3, points ignorés).',
    { kind: 'pool', vals: [20, 18, 16, 14, 12] },
    (darts) => darts.filter((d) => d.val >= 2 && d.val <= 20 && d.val % 2 === 0).length
  );
  makeStepContract(
    'Contrat Impairs (3 fl.)',
    '⚖️ Impairs /3',
    'Chaque flèche sur un numéro impair (1 à 19, S/D/T, hors Bulle) rapporte +1. 0 toléré (score /3, points ignorés).',
    { kind: 'pool', vals: [19, 17, 15, 13, 11] },
    (darts) => darts.filter((d) => d.val >= 1 && d.val <= 19 && d.val % 2 === 1).length
  );
  makeStepContract(
    'Alternance Pair-Impair-Pair',
    '⚖️ P • I • P',
    'F1 numéro Pair, F2 Impair, F3 Pair (1–20, S/D/T). 0 toléré (score /3, points ignorés).',
    { kind: 'sequence', stepVals: [20, 19, 18] },
    (darts) => {
      const want = [0, 1, 0];
      return darts.filter((d, i) => d.val >= 1 && d.val <= 20 && (d.val % 2) === want[i]).length;
    },
    (darts) => (darts.length === 0 ? 'F1 : Pair' : (darts.length === 1 ? 'F2 : Impair' : 'F3 : Pair'))
  );
  makeStepContract(
    'Alternance Impair-Pair-Impair',
    '⚖️ I • P • I',
    'F1 numéro Impair, F2 Pair, F3 Impair (1–20, S/D/T). 0 toléré (score /3, points ignorés).',
    { kind: 'sequence', stepVals: [19, 20, 17] },
    (darts) => {
      const want = [1, 0, 1];
      return darts.filter((d, i) => d.val >= 1 && d.val <= 20 && (d.val % 2) === want[i]).length;
    },
    (darts) => (darts.length === 0 ? 'F1 : Impair' : (darts.length === 1 ? 'F2 : Pair' : 'F3 : Impair'))
  );
  makeStepContract(
    'Escalade 3 Paliers',
    '🪜 1–7 / 8–14 / 15–20',
    'F1 dans 1–7, F2 dans 8–14, F3 dans 15–20 (S/D/T). 0 toléré (score /3, points ignorés).',
    { kind: 'sequence', stepVals: [5, 11, 20] },
    (darts) => {
      const check = [(v) => v >= 1 && v <= 7, (v) => v >= 8 && v <= 14, (v) => v >= 15 && v <= 20];
      return darts.filter((d, i) => check[i](d.val)).length;
    }
  );
  makeStepContract(
    'Descente 3 Paliers',
    '🪂 15–20 / 8–14 / 1–7',
    'F1 dans 15–20, F2 dans 8–14, F3 dans 1–7 (S/D/T). 0 toléré (score /3, points ignorés).',
    { kind: 'sequence', stepVals: [20, 11, 5] },
    (darts) => {
      const check = [(v) => v >= 15 && v <= 20, (v) => v >= 8 && v <= 14, (v) => v >= 1 && v <= 7];
      return darts.filter((d, i) => check[i](d.val)).length;
    }
  );
  makeStepContract(
    'Escalier S → D → T',
    '📶 ×1 → ×2 → ×3',
    'F1 Simple (ou B25), F2 Double (ou B50), F3 Triple. 0 toléré (score /3, points ignorés).',
    { kind: 'escalierMult' },
    (darts) => {
      const check = [
        (d) => d.val > 0 && d.mult === 1,
        (d) => d.val > 0 && d.mult === 2,
        (d) => d.val > 0 && d.mult === 3
      ];
      return darts.filter((d, i) => check[i](d)).length;
    }
  );

  // 3B. Contrats stricts / combinaisons (18 épreuves)
  const makeConditionContract = (title, badge, ruleShort, botHint, opts, evalFn) => {
    const zeroElim = !!opts.zeroEliminates;
    add({
      title,
      category: 'contract',
      zeroEliminates: zeroElim,
      badge,
      ruleShort,
      botHint,
      evaluate(darts) {
        if (zeroElim && hasMiss(darts)) return zeroFailResult();
        const res = evalFn(darts);
        const done = darts.length >= 3;
        const success = done && !!res.success;
        const failed = done ? !success : !!res.broken;
        return {
          valid: !failed,
          bust: failed,
          rankValue: success ? 3000 : (failed ? -1 : 1000),
          perfect: success,
          badgeTxt: failed
            ? (res.failTxt || '❌ Contrat raté')
            : (success ? '✅ Réussi !' : (res.liveTxt || `${darts.length}/3`)),
          detailTxt: res.detail || (failed && done ? '0 pt' : '')
        };
      }
    });
  };

  makeConditionContract(
    'Zéro Déchet (Sect. ≥ 10)',
    '⚖️ Secteurs 10+',
    'Touchez un secteur de 10 à 20 ou la Bulle (S/D/T) sur chaque flèche (1–9 ou 0 = éliminé). Réussi = égalité (points ignorés).',
    { kind: 'pool', vals: [20, 19, 18, 17, 16] },
    { zeroEliminates: true },
    (darts) => {
      const ok = darts.every((d) => d.val >= 10);
      return { broken: !ok, success: darts.length === 3 && ok, liveTxt: `${darts.length}/3 OK`, failTxt: '❌ Secteur < 10' };
    }
  );
  makeConditionContract(
    'Suite Croissante',
    '📈 F1 < F2 < F3',
    'Numéros (pas les points) strictement croissants F1 < F2 < F3 (1–20 ou Bulle=25, S/D/T libres, 0 = éliminé). Réussi = égalité (points ignorés).',
    { kind: 'sequence', seqDir: 'asc', stepVals: [5, 12, 20] },
    { zeroEliminates: true },
    (darts) => {
      let broken = false;
      for (let i = 1; i < darts.length; i++) if (darts[i].val <= darts[i - 1].val) broken = true;
      if (darts[0] && darts[0].val >= 20) broken = true;
      if (darts.length >= 2 && darts[1].val >= 25) broken = true;
      return {
        broken,
        success: darts.length === 3 && !broken,
        liveTxt: darts.length ? `> ${darts[darts.length - 1].val}` : '0/3',
        failTxt: '❌ Ordre cassé'
      };
    }
  );
  makeConditionContract(
    'Suite Décroissante',
    '📉 F1 > F2 > F3',
    'Numéros (pas les points) strictement décroissants F1 > F2 > F3 (1–20 ou Bulle=25, S/D/T libres, 0 = éliminé). Réussi = égalité (points ignorés).',
    { kind: 'sequence', seqDir: 'desc', stepVals: [20, 12, 5] },
    { zeroEliminates: true },
    (darts) => {
      let broken = false;
      for (let i = 1; i < darts.length; i++) if (darts[i].val >= darts[i - 1].val) broken = true;
      if (darts[0] && darts[0].val <= 2) broken = true;
      if (darts.length >= 2 && darts[1].val <= 1) broken = true;
      return {
        broken,
        success: darts.length === 3 && !broken,
        liveTxt: darts.length ? `< ${darts[darts.length - 1].val}` : '0/3',
        failTxt: '❌ Ordre cassé'
      };
    }
  );
  makeConditionContract(
    'Crescendo Points',
    '📈 Pts F1 < F2 < F3',
    'Points strictement croissants à chaque flèche (ex: 10 → 20 → 40, 0 = éliminé). Réussi = égalité (points ignorés).',
    { kind: 'sequence', stepVals: [10, 15, 20], stepMults: [1, 2, 3] },
    { zeroEliminates: true },
    (darts) => {
      let broken = false;
      for (let i = 1; i < darts.length; i++) if (darts[i].pts <= darts[i - 1].pts) broken = true;
      if (darts[0] && darts[0].pts >= 57) broken = true;
      if (darts.length >= 2 && darts[1].pts >= 60) broken = true;
      return {
        broken,
        success: darts.length === 3 && !broken,
        liveTxt: darts.length ? `> ${darts[darts.length - 1].pts} pts` : '0/3',
        failTxt: '❌ Pas croissant'
      };
    }
  );
  makeConditionContract(
    '3 Secteurs Différents',
    '🔀 3 Uniques',
    'Touchez 3 secteurs distincts (Bulle 25/50 = même secteur, S/D/T libres, 0 = éliminé). Réussi = égalité (points ignorés).',
    { kind: 'distinct', vals: [20, 19, 18] },
    { zeroEliminates: true },
    (darts) => {
      const uniq = new Set(darts.map((d) => d.val)).size;
      return { broken: uniq < darts.length, success: darts.length === 3 && uniq === 3, liveTxt: `${uniq}/3 uniques`, failTxt: '❌ Doublon' };
    }
  );
  makeConditionContract(
    'Le Miroir (F1 = F3)',
    '🪞 Miroir',
    'La 1re et la 3e flèche doivent toucher le même secteur non nul (Bulle 25/50 = même secteur, F2 = 0 toléré). Réussi = égalité (points ignorés).',
    { kind: 'mirror' },
    { zeroEliminates: false },
    (darts) => {
      const f1Ok = darts[0] ? darts[0].val > 0 : true;
      if (darts.length < 3) {
        return {
          broken: !f1Ok,
          success: false,
          liveTxt: darts[0] && darts[0].val > 0 ? `Cible F3 : ${darts[0].val === 25 ? 'Bulle' : darts[0].val}` : 'F1 ratée',
          failTxt: '❌ F1 = 0'
        };
      }
      const match = f1Ok && darts[2].val === darts[0].val;
      return { broken: !match, success: match, failTxt: '❌ Miroir raté' };
    }
  );
  makeConditionContract(
    'Sandwich (F2 au milieu)',
    '🥪 F2 entre F1 & F3',
    'Numéro de F2 strictement entre F1 et F3 (pas les points, ex: 5→12→20 ou 20→12→5, 1–20 ou Bulle=25, 0 = éliminé). Réussi = égalité (points ignorés).',
    { kind: 'sequence', seqDir: 'sandwich', stepVals: [5, 12, 20] },
    { zeroEliminates: true },
    (darts) => {
      const badNums = darts.some((d) => d.val < 1);
      if (darts.length < 3) {
        const impossible = badNums || (darts.length === 2 && (
          darts[1].val === darts[0].val
          || darts[1].val <= 1
          || darts[1].val >= 25
        ));
        let liveTxt = '0/3';
        if (darts.length === 1) {
          const v1 = darts[0].val;
          liveTxt = v1 >= 25 ? '1/3 • F2 < 25' : (v1 === 1 ? '1/3 • F2 > 1' : `1/3 • F2 ≠ ${v1}`);
        } else if (darts.length === 2) {
          liveTxt = darts[1].val > darts[0].val ? `F3 > ${darts[1].val}` : `F3 < ${darts[1].val}`;
        }
        return {
          broken: impossible,
          success: false,
          liveTxt,
          failTxt: '❌ Hors cadre'
        };
      }
      const [a, b, c] = darts.map((d) => d.val);
      const ok = !badNums && ((a < b && b < c) || (c < b && b < a));
      return { broken: !ok, success: ok, failTxt: '❌ Pas au milieu' };
    }
  );
  makeConditionContract(
    'Addition Parfaite (F1+F2=F3)',
    '➕ F1 + F2 = F3',
    'F3 doit égaler exactement F1 + F2 en points (ex: 10+10=D10 ou 20, 0 = éliminé). Réussi = égalité (points ignorés).',
    { kind: 'addition' },
    { zeroEliminates: true },
    (darts) => {
      if (darts.length < 3) {
        const need = darts.length === 2 ? (darts[0].pts + darts[1].pts) : null;
        const impossible = need !== null && !POSSIBLE_SINGLE_DART_PTS.has(need);
        return {
          broken: impossible,
          success: false,
          liveTxt: need !== null ? `Cible F3 : ${need} pts` : '0/3',
          failTxt: need !== null && need > 60 ? '❌ Somme > 60' : `❌ ${need} impossible en 1 fl.`
        };
      }
      const ok = (darts[0].pts + darts[1].pts) === darts[2].pts;
      return { broken: !ok, success: ok, failTxt: '❌ Somme ratée' };
    }
  );
  makeConditionContract(
    'Fin en Beauté',
    '🎆 F3 Record',
    'F3 doit rapporter plus que F1 et F2 en points, strictement (égalité = raté, 0 = éliminé). Réussi = égalité (points ignorés).',
    { kind: 'sequence', stepVals: [10, 12, 20], stepMults: [1, 1, 3] },
    { zeroEliminates: true },
    (darts) => {
      if (darts.length < 3) {
        const best = darts.length ? Math.max(...darts.map((d) => d.pts)) : 0;
        return { broken: best >= 60, success: false, liveTxt: `À battre : > ${best}`, failTxt: '❌ Impossible (> 60)' };
      }
      const win = darts[2].pts > darts[0].pts && darts[2].pts > darts[1].pts;
      return { broken: !win, success: win, failTxt: '❌ F3 trop faible' };
    }
  );
  makeConditionContract(
    'Départ Canon',
    '🚀 F1 Record',
    'F1 doit rapporter plus que F2 et F3 en points, strictement (égalité = raté, 0 = éliminé). Réussi = égalité (points ignorés).',
    { kind: 'sequence', stepVals: [20, 10, 10], stepMults: [3, 1, 1] },
    { zeroEliminates: true },
    (darts) => {
      if (darts.length < 3) {
        const f1 = darts[0] ? darts[0].pts : 0;
        const broken = (darts[0] && f1 <= 1) || (darts[1] && darts[1].pts >= f1);
        return { broken, success: false, liveTxt: `F1 = ${f1} pts`, failTxt: '❌ F1 dépassée' };
      }
      const win = darts[0].pts > darts[1].pts && darts[0].pts > darts[2].pts;
      return { broken: !win, success: win, failTxt: '❌ F1 battue' };
    }
  );
  makeConditionContract(
    'Festival Multi (2 D/T)',
    '💎 2× Multi',
    'Touchez au moins 2 Doubles, Triples ou Bulles 50 (B25 exclue, 3× OK, 0 toléré). Réussi = égalité (points ignorés).',
    { kind: 'maxScore', mult: 3 },
    { zeroEliminates: false },
    (darts) => {
      const cnt = darts.filter((d) => d.mult >= 2).length;
      return { broken: darts.length === 2 && cnt === 0, success: darts.length === 3 && cnt >= 2, liveTxt: `${cnt}/2 multi`, failTxt: '❌ Pas assez de D/T' };
    }
  );
  makeConditionContract(
    'Combo Double + Triple',
    '🔥 D + T',
    'Touchez au moins 1 Double (ou B50) ET 1 Triple dans n\'importe quel ordre (0 toléré). Réussi = égalité (points ignorés).',
    { kind: 'comboDT' },
    { zeroEliminates: false },
    (darts) => {
      const hasD = darts.some((d) => d.mult === 2);
      const hasT = darts.some((d) => d.mult === 3);
      const impossible = darts.length === 2 && !hasD && !hasT;
      return { broken: impossible, success: darts.length === 3 && hasD && hasT, liveTxt: `${hasD ? 'D✓' : 'D?'} • ${hasT ? 'T✓' : 'T?'}`, failTxt: '❌ Manque D ou T' };
    }
  );
  makeConditionContract(
    'La Paire (2× Même)',
    '👯 Paire',
    'Touchez au moins 2× le même secteur non nul (S/D/T libres, Bulle 25/50 = même secteur, 3× OK, 0 toléré). Réussi = égalité (points ignorés).',
    { kind: 'target', vals: [20], mult: 1 },
    { zeroEliminates: false },
    (darts) => {
      const counts = {};
      darts.filter((d) => d.val > 0).forEach((d) => { counts[d.val] = (counts[d.val] || 0) + 1; });
      const best = Math.max(0, ...Object.values(counts));
      const impossible = darts.length === 2 && best === 0;
      return { broken: impossible, success: darts.length === 3 && best >= 2, liveTxt: `${best}/2 mêmes`, failTxt: '❌ Aucune paire' };
    }
  );
  makeConditionContract(
    'Face-à-Face Opposé',
    '⚡ Secteurs Opposés',
    'Touchez 2 secteurs face à face sur le cadran (ex: 20 & 3, 6 & 11, Bulle interdite (= éliminé), 0 toléré). Réussi = égalité (points ignorés).',
    { kind: 'opposite' },
    { zeroEliminates: false },
    (darts) => {
      if (darts.some((d) => d.val === 25)) {
        return { broken: true, success: false, liveTxt: '❌ Bulle', failTxt: '❌ Bulle refusée' };
      }
      const vals = darts.filter((d) => d.val >= 1 && d.val <= 20).map((d) => d.val);
      let found = false;
      for (let i = 0; i < vals.length; i++) {
        for (let j = i + 1; j < vals.length; j++) {
          if (OPPOSITE_PAIR.get(vals[i]) === vals[j]) found = true;
        }
      }
      const impossible = darts.length === 2 && vals.length === 0;
      const oppHint = vals.length === 1
        ? `Opposé de ${vals[0]} : ${OPPOSITE_PAIR.get(vals[0])}`
        : (vals.length === 2
          ? `Visez ${OPPOSITE_PAIR.get(vals[0])} ou ${OPPOSITE_PAIR.get(vals[1])}`
          : 'Cherchez l\'opposé');
      return { broken: impossible, success: darts.length === 3 && found, liveTxt: found ? '✅ Opposés !' : oppHint, failTxt: '❌ Aucun opposé' };
    }
  );
  makeConditionContract(
    '3× Même Secteur',
    '🎯 Hat-Trick',
    'Touchez 3 fois le même secteur sans faire 0 — S, D ou T libres, Bulle 25/50 = même secteur. Réussi = égalité (points ignorés).',
    { kind: 'target', vals: [20], mult: 1 },
    { zeroEliminates: true },
    (darts) => {
      const uniq = new Set(darts.map((d) => d.val)).size;
      const broken = uniq > 1;
      return { broken, success: darts.length === 3 && !broken, liveTxt: `${darts.length}/3 mêmes`, failTxt: '❌ Secteur différent' };
    }
  );
  makeConditionContract(
    'Grand Écart (≥ 15)',
    '↔️ Écart ≥ 15',
    'Obtenez un écart ≥ 15 entre vos chiffres (numéros 1–20, ex: 20, 5 et 3 → écart 17, Bulle refusée, 0 = éliminé). Réussi = égalité (points ignorés).',
    { kind: 'sequence', seqDir: 'span', stepVals: [20, 2, 19] },
    { zeroEliminates: true },
    (darts) => {
      if (darts.some((d) => d.val === 25)) {
        return { broken: true, success: false, liveTxt: '❌ Bulle', failTxt: '❌ Bulle refusée' };
      }
      const vals = darts.filter((d) => d.val >= 1 && d.val <= 20).map((d) => d.val);
      const minV = vals.length ? Math.min(...vals) : 0;
      const maxV = vals.length ? Math.max(...vals) : 0;
      const span = vals.length >= 2 ? (maxV - minV) : 0;
      let broken = false;
      if (darts.length === 2) {
        if (vals.length === 0) broken = true;
        else if (vals.length === 1 && (vals[0] - 1) < 15 && (20 - vals[0]) < 15) broken = true;
        else if (vals.length === 2 && span < 15 && (maxV - 1) < 15 && (20 - minV) < 15) broken = true;
      }
      const win = darts.length === 3 && vals.length >= 2 && span >= 15;
      return { broken, success: win, liveTxt: vals.length >= 2 ? `Écart ${span}/15` : `${darts.length}/3`, failTxt: '❌ Écart insuffisant' };
    }
  );

  // 4. Chasses aux cibles dédiées (35 épreuves : 1..20 + 9 duos + Bulle + 5 trépieds)
  // Hors-cible et 0 raté = 0 marque sur cette flèche (NON éliminatoire : seuls 0 marque au final perd).
  const makeTargetHunt = (title, badge, ruleShort, targets, bullOnly = false) => {
    const tSet = new Set(targets);
    add({
      title,
      category: 'target',
      zeroEliminates: false,
      badge,
      ruleShort,
      botHint: { kind: 'target', vals: targets, mult: bullOnly ? 2 : 3 },
      evaluate(darts) {
        let marks = 0;
        let targetPts = 0;
        darts.forEach((d) => {
          if (tSet.has(d.val)) {
            marks += (d.val === 25 ? (d.mult === 2 ? 2 : 1) : d.mult);
            targetPts += d.pts;
          }
        });
        const done = darts.length >= 3;
        const failed = done && marks === 0;
        return {
          valid: !failed,
          bust: failed,
          rankValue: failed ? -1 : marks * 1000 + targetPts,
          perfect: done && !failed && marks >= 4,
          badgeTxt: failed ? '❌ 0 marque' : `${marks} marque${marks > 1 ? 's' : ''}`,
          detailTxt: targetPts > 0 ? `${targetPts} pts cible` : '0 marque'
        };
      }
    });
  };

  for (let n = 20; n >= 1; n--) {
    makeTargetHunt(
      `Chasse au ${n}`,
      `🎯 Cible ${n}`,
      `Marquez un maximum de touches sur le ${n} (S=+1, D=+2, T=+3) (hors-cible/0 toléré).`,
      [n]
    );
  }

  [
    [20, 19], [18, 16], [17, 15], [14, 12], [13, 10],
    [11, 8], [9, 7], [20, 25], [19, 25]
  ].forEach(([a, b]) => {
    const lblB = b === 25 ? 'Bulle' : String(b);
    const duoDesc = b === 25
      ? `Cumulez les marques sur ${a} (S=+1, D=+2, T=+3) et Bulle (25=+1, 50=+2) ; points cible départagent (hors-cible/0 toléré).`
      : `Cumulez les marques sur ${a} et ${lblB} (S=+1, D=+2, T=+3 ; points cible départagent, hors-cible/0 toléré).`;
    makeTargetHunt(
      `Duo ${a} & ${lblB}`,
      `🎯 ${a} + ${lblB}`,
      duoDesc,
      [a, b]
    );
  });

  makeTargetHunt(
    'Chasse à la Bulle',
    '🎯 50=2 • Vert=1',
    'Bulle rouge (50) = 2 pts • Bulle verte (25) = 1 pt (hors-cible et 0 tolérés).',
    [25],
    true
  );

  [
    { main: 20, sides: [20, 1, 5], name: '20 • 1 • 5' },
    { main: 19, sides: [19, 7, 3], name: '19 • 7 • 3' },
    { main: 18, sides: [18, 1, 4], name: '18 • 1 • 4' },
    { main: 17, sides: [17, 2, 3], name: '17 • 2 • 3' },
    { main: 16, sides: [16, 8, 7], name: '16 • 8 • 7' }
  ].forEach((tr) => {
    makeTargetHunt(
      `Trépied du ${tr.main}`,
      `🔱 ${tr.name}`,
      `Cumulez les marques sur ${tr.name} (le ${tr.main} et ses 2 voisins sur le cadran ; S=+1, D=+2, T=+3, hors-cible/0 toléré).`,
      tr.sides
    );
  });

  // 5. Zones & Multiplicateurs de points (40 épreuves — 0 n'élimine pas sauf Golf)
  const makeFilterScoring = (title, category, badge, ruleShort, dartPtsFn, botHint, customOpts = {}) => {
    const zeroElim = !!customOpts.zeroEliminates;
    add({
      title,
      category,
      zeroEliminates: zeroElim,
      badge,
      ruleShort,
      botHint,
      evaluate(darts) {
        if (zeroElim && hasMiss(darts)) return zeroFailResult();
        let total = 0;
        let hits = 0;
        darts.forEach((d, idx) => {
          const v = dartPtsFn(d, idx, darts);
          if (v > 0) hits++;
          total += v;
        });
        const done = darts.length >= 3;
        const earlyBroken = customOpts.earlyFailFn ? customOpts.earlyFailFn(darts) : false;
        const extraFail = customOpts.requireFn ? !customOpts.requireFn(darts) : false;
        const failed = earlyBroken || (done && (total <= 0 || extraFail));
        const failLabel = customOpts.failLabel || '❌ Condition ratée';
        return {
          valid: !failed,
          bust: failed,
          rankValue: failed ? -1 : (customOpts.rankByHits ? hits * 1000 + total : total),
          perfect: done && !failed && (customOpts.perfectFn ? customOpts.perfectFn(darts, total, hits) : total >= 100),
          badgeTxt: (earlyBroken || (done && extraFail))
            ? failLabel
            : (failed ? '❌ 0 pt utile' : `${customOpts.rankByHits ? `${hits}× (${total} pts)` : `${total} pts`}`),
          detailTxt: customOpts.detailFn
            ? customOpts.detailFn(darts, total, hits)
            : (customOpts.rankByHits ? `${total} pts` : '')
        };
      }
    });
  };

  makeFilterScoring(
    'Gros Bras Libre',
    'scoring',
    '🔥 Score Max',
    'Faites le plus gros score possible en 3 flèches.',
    (d) => d.pts,
    { kind: 'maxScore', mult: 3 },
    { perfectFn: (_, t) => t >= 120 }
  );

  add({
    title: 'Golf / Tortue (Mini)',
    category: 'scoring',
    zeroEliminates: true,
    badge: '🐢 Score Min',
    ruleShort: 'Faites le plus PETIT score en 3 flèches sans jamais faire 0 (0 = éliminé !).',
    botHint: { kind: 'pool', vals: [1, 2, 3], mult: 1 },
    evaluate(darts) {
      if (hasMiss(darts)) return zeroFailResult();
      const total = darts.reduce((s, d) => s + d.pts, 0);
      const done = darts.length >= 3;
      return {
        valid: true,
        bust: false,
        rankValue: 10000 - total,
        perfect: done && total === 3,
        badgeTxt: `${total} pt${total > 1 ? 's' : ''}`,
        detailTxt: 'min sans 0'
      };
    }
  });

  makeFilterScoring(
    'Doubles Uniquement',
    'scoring',
    '💎 Doubles seuls',
    'Seuls les Doubles (et Bulle 50) rapportent des points (Simple/Triple = 0 pt).',
    (d) => (d.mult === 2 ? d.pts : 0),
    { kind: 'target', vals: [20, 18, 16], mult: 2 },
    { perfectFn: (darts) => darts.filter((d) => d.mult === 2).length >= 2 }
  );
  makeFilterScoring(
    'Doubles & Triples',
    'scoring',
    '🔥 D & T seuls',
    'Seuls les Doubles (Bulle 50 incluse) et Triples marquent des points (Simple = 0 pt).',
    (d) => (d.mult >= 2 ? d.pts : 0),
    { kind: 'maxScore', mult: 3 },
    { perfectFn: (darts, t) => t >= 100 || darts.filter((d) => d.mult >= 2).length >= 2 }
  );
  makeFilterScoring(
    'Chasse aux Doubles',
    'target',
    '💎 Nb Doubles',
    'Nombre de Doubles (ou Bulle 50) touchés en 3 flèches (total points en cas d\'égalité).',
    (d) => (d.mult === 2 ? d.pts : 0),
    { kind: 'target', vals: [20, 16, 18], mult: 2 },
    { rankByHits: true, perfectFn: (_, __, h) => h >= 2 }
  );
  makeFilterScoring(
    'Chasse aux Triples',
    'target',
    '⚡ Nb Triples',
    'Nombre de Triples touchés en 3 flèches (total points en cas d\'égalité).',
    (d) => (d.mult === 3 ? d.pts : 0),
    { kind: 'maxScore', mult: 3 },
    { rankByHits: true, perfectFn: (_, __, h) => h >= 2 }
  );
  makeFilterScoring(
    'Bas du Cadran',
    'zone',
    '⬇️ Bas Cible',
    'Secteurs du bas (8, 16, 7, 19, 3, 17, 2, 15, 10) : (11, 6 et Bulle = 0 pt) (S/D/T, 0 toléré).',
    (d) => (BOTTOM_SECTORS.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [19, 17, 16], mult: 3 },
    { perfectFn: (_, t) => t >= 90 }
  );
  makeFilterScoring(
    'Haut du Cadran',
    'zone',
    '⬆️ Haut Cible',
    'Secteurs du haut (14, 9, 12, 5, 20, 1, 18, 4, 13) : (11, 6 et Bulle = 0 pt) (S/D/T, 0 toléré).',
    (d) => (TOP_SECTORS.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [20, 18], mult: 3 },
    { perfectFn: (_, t) => t >= 95 }
  );
  makeFilterScoring(
    'Côté Gauche',
    'zone',
    '⬅️ Gauche',
    'Moitié gauche (5, 12, 9, 14, 11, 8, 16, 7, 19) : (20, 3 et Bulle = 0 pt) (S/D/T, 0 toléré).',
    (d) => (LEFT_SECTORS.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [19, 16, 14], mult: 3 }
  );
  makeFilterScoring(
    'Côté Droit',
    'zone',
    '➡️ Droite',
    'Moitié droite (1, 18, 4, 13, 6, 10, 15, 2, 17) : (20, 3 et Bulle = 0 pt) (S/D/T, 0 toléré).',
    (d) => (RIGHT_SECTORS.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [18, 17, 15], mult: 3 }
  );
  makeFilterScoring(
    'Quart Haut-Droit',
    'zone',
    '↗️ Haut-Droit',
    'Secteurs 20, 1, 18, 4, 13 et 6 (S/D/T, hors Bulle, 0 toléré).',
    (d) => (Q_TR.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [20, 18, 13], mult: 3 }
  );
  makeFilterScoring(
    'Quart Haut-Gauche',
    'zone',
    '↖️ Haut-Gauche',
    'Secteurs 11, 14, 9, 12, 5 et 20 (S/D/T, hors Bulle, 0 toléré).',
    (d) => (Q_TL.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [20, 14, 12], mult: 3 }
  );
  makeFilterScoring(
    'Quart Bas-Droit',
    'zone',
    '↘️ Bas-Droit',
    'Secteurs 6, 10, 15, 2, 17 et 3 (S/D/T, hors Bulle, 0 toléré).',
    (d) => (Q_BR.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [17, 15, 10], mult: 3 },
    { perfectFn: (_, t) => t >= 85 }
  );
  makeFilterScoring(
    'Quart Bas-Gauche',
    'zone',
    '↙️ Bas-Gauche',
    'Secteurs 3, 19, 7, 16, 8 et 11 (S/D/T, hors Bulle, 0 toléré).',
    (d) => (Q_BL.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [19, 16, 11], mult: 3 },
    { perfectFn: (_, t) => t >= 90 }
  );
  makeFilterScoring(
    'Petits Chiffres (1–7)',
    'zone',
    '🔢 Numéros 1–7',
    'Numéros (valeur, pas position sur la cible) de 1 à 7 (S/D/T comptent, hors Bulle, 0 toléré).',
    (d) => (d.val >= 1 && d.val <= 7 ? d.pts : 0),
    { kind: 'pool', vals: [7, 6, 5], mult: 3 },
    { perfectFn: (_, t) => t >= 42 }
  );
  makeFilterScoring(
    'Numéros Moyens (8–14)',
    'zone',
    '🔢 Numéros 8–14',
    'Numéros (valeur, pas position sur la cible) de 8 à 14 (S/D/T comptent, hors Bulle, 0 toléré).',
    (d) => (d.val >= 8 && d.val <= 14 ? d.pts : 0),
    { kind: 'pool', vals: [14, 13, 12], mult: 3 },
    { perfectFn: (_, t) => t >= 75 }
  );
  makeFilterScoring(
    'Gros Chiffres (15–20)',
    'zone',
    '🔢 Numéros 15–20',
    'Numéros (valeur, pas position sur la cible) de 15 à 20 (S/D/T comptent, hors Bulle, 0 toléré).',
    (d) => (d.val >= 15 && d.val <= 20 ? d.pts : 0),
    { kind: 'pool', vals: [20, 19, 18], mult: 3 },
    { perfectFn: (_, t) => t >= 100 }
  );
  makeFilterScoring(
    'Numéros 5 à 15',
    'zone',
    '🔢 Numéros 5–15',
    'Numéros (valeur, pas position sur la cible) de 5 à 15 (S/D/T comptent, hors Bulle, 0 toléré).',
    (d) => (d.val >= 5 && d.val <= 15 ? d.pts : 0),
    { kind: 'pool', vals: [15, 14, 13], mult: 3 },
    { perfectFn: (_, t) => t >= 85 }
  );
  makeFilterScoring(
    'Extrêmes (1–5 & 16–20)',
    'zone',
    '↔️ Extrêmes',
    'Numéros (valeur, pas position sur la cible) 1–5 et 16–20 (S/D/T comptent, hors Bulle, 0 toléré).',
    (d) => ((d.val >= 1 && d.val <= 5) || (d.val >= 16 && d.val <= 20) ? d.pts : 0),
    { kind: 'pool', vals: [20, 19, 18], mult: 3 }
  );
  makeFilterScoring(
    'Multiples de 5',
    'zone',
    '✋ 5•10•15•20',
    'Numéros (valeur, pas position sur la cible) multiples de 5 : 5, 10, 15, 20 (S/D/T comptent, Bulle 25 = 0 pt, 0 toléré).',
    (d) => (d.val >= 5 && d.val <= 20 && d.val % 5 === 0 ? d.pts : 0),
    { kind: 'pool', vals: [20, 15, 10], mult: 3 }
  );
  makeFilterScoring(
    'Nombres Premiers',
    'zone',
    '🔢 2•3•5•7•11•13•17•19',
    'Numéros (valeur, pas position sur la cible) premiers : 2, 3, 5, 7, 11, 13, 17, 19 (S/D/T comptent, hors Bulle, 0 toléré).',
    (d) => (PRIMES.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [19, 17, 13], mult: 3 }
  );
  makeFilterScoring(
    'Secteurs Pairs (Score)',
    'zone',
    '🎲 Sect. Pairs',
    'Seuls les numéros pairs (2 à 20, S/D/T, hors Bulle, 0 toléré) marquent des points.',
    (d) => (d.val >= 2 && d.val <= 20 && d.val % 2 === 0 ? d.pts : 0),
    { kind: 'pool', vals: [20, 18, 16], mult: 3 }
  );
  makeFilterScoring(
    'Secteurs Impairs (Score)',
    'zone',
    '🎲 Sect. Impairs',
    'Seuls les numéros impairs (1 à 19, S/D/T, hors Bulle, 0 toléré) marquent des points.',
    (d) => (d.val >= 1 && d.val <= 19 && d.val % 2 === 1 ? d.pts : 0),
    { kind: 'pool', vals: [19, 17, 15], mult: 3 }
  );
  makeFilterScoring(
    'Doubles Pairs Uniquement',
    'zone',
    '💎 D2..D20',
    'Seuls les Doubles de chiffres pairs (D2 à D20) marquent des points (hors Bulle 50, 0 toléré).',
    (d) => (d.mult === 2 && d.val >= 2 && d.val <= 20 && d.val % 2 === 0 ? d.pts : 0),
    { kind: 'target', vals: [20, 18, 16], mult: 2 },
    { perfectFn: (darts, t) => t >= 60 || darts.filter((d) => d.mult === 2 && d.val >= 2 && d.val <= 20 && d.val % 2 === 0).length >= 2 }
  );
  makeFilterScoring(
    'Doubles Impairs Uniquement',
    'zone',
    '💎 D1..D19',
    'Seuls les Doubles de chiffres impairs (D1 à D19) marquent des points (hors Bulle 50, 0 toléré).',
    (d) => (d.mult === 2 && d.val >= 1 && d.val <= 19 && d.val % 2 === 1 ? d.pts : 0),
    { kind: 'target', vals: [19, 17, 15], mult: 2 },
    { perfectFn: (darts, t) => t >= 55 || darts.filter((d) => d.mult === 2 && d.val >= 1 && d.val <= 19 && d.val % 2 === 1).length >= 2 }
  );
  makeFilterScoring(
    'Triples Bas (T1–T10)',
    'zone',
    '🔥 T1..T10',
    'Seuls les Triples des chiffres 1 à 10 marquent des points.',
    (d) => (d.mult === 3 && d.val >= 1 && d.val <= 10 ? d.pts : 0),
    { kind: 'target', vals: [10, 9, 8], mult: 3 },
    { perfectFn: (darts, t) => t >= 45 || darts.filter((d) => d.mult === 3 && d.val >= 1 && d.val <= 10).length >= 2 }
  );
  makeFilterScoring(
    'Triples Hauts (T11–T20)',
    'zone',
    '🔥 T11..T20',
    'Seuls les Triples des chiffres 11 à 20 marquent des points.',
    (d) => (d.mult === 3 && d.val >= 11 && d.val <= 20 ? d.pts : 0),
    { kind: 'target', vals: [20, 19, 18], mult: 3 },
    { perfectFn: (darts, t) => t >= 90 || darts.filter((d) => d.mult === 3 && d.val >= 11 && d.val <= 20).length >= 2 }
  );
  makeFilterScoring(
    'Départ sur Double',
    'scoring',
    '🚦 Départ Double',
    'Score validé SI F1 est un Double (ou Bulle 50) — F2 et F3 libres (0 toléré).',
    (d) => d.pts,
    { kind: 'startDouble' },
    {
      earlyFailFn: (darts) => darts.length >= 1 && darts[0].mult !== 2,
      requireFn: (darts) => darts.length >= 1 && darts[0].mult === 2,
      failLabel: '❌ Départ ≠ Double',
      detailFn: (darts) => (darts[0] && darts[0].mult === 2 ? '✅ Départ Double' : 'F1 ≠ Double'),
      perfectFn: (darts, t) => darts[0] && darts[0].mult === 2 && t >= 100
    }
  );
  makeFilterScoring(
    'Finish sur Double',
    'scoring',
    '🏁 Fin Double',
    'Score validé SI F3 est un Double (ou Bulle 50) — F1 et F2 libres (0 toléré).',
    (d) => d.pts,
    { kind: 'finishDouble' },
    {
      requireFn: (darts) => darts.length === 3 && darts[2].mult === 2,
      failLabel: '❌ Pas fini en Double',
      detailFn: (darts) => (darts.length < 3 ? 'fin en Double' : (darts[2].mult === 2 ? '✅ Fin Double' : 'F3 ≠ Double')),
      perfectFn: (darts, t) => darts.length === 3 && darts[2].mult === 2 && t >= 100
    }
  );
  makeFilterScoring(
    'Bulle + Points',
    'scoring',
    '🎯 Bulle Obligatoire',
    'Touchez au moins une Bulle (25 ou 50) : le meilleur score total l\'emporte (sans Bulle = éliminé, 0 toléré sur les autres).',
    (d) => d.pts,
    { kind: 'bullPlus' },
    {
      requireFn: (darts) => darts.some((d) => d.val === 25),
      failLabel: '❌ Sans Bulle',
      detailFn: (darts) => (darts.some((d) => d.val === 25) ? '🎯 Bulle OK' : 'manque Bulle'),
      perfectFn: (darts, t) => darts.some((d) => d.val === 25 && d.mult === 2) && t >= 90
    }
  );
  makeFilterScoring(
    'Total Pair Max',
    'scoring',
    '⚖️ Somme Paire',
    'Plus gros score total PAIR en 3 flèches (> 0 ; un total impair rapporte 0 pt).',
    (d) => d.pts,
    { kind: 'maxScore', mult: 3 },
    {
      requireFn: (darts) => {
        const s = darts.reduce((acc, d) => acc + d.pts, 0);
        return s > 0 && s % 2 === 0;
      },
      failLabel: '❌ Total impair',
      detailFn: (_, t) => (t > 0 && t % 2 === 0 ? '✅ Total pair' : (t === 0 ? 'score > 0 requis' : 'total impair')),
      perfectFn: (_, t) => t >= 100 && t % 2 === 0
    }
  );
  makeFilterScoring(
    'Total Impair Max',
    'scoring',
    '⚖️ Somme Impaire',
    'Plus gros score total IMPAIR en 3 flèches (un total pair rapporte 0 pt).',
    (d) => d.pts,
    { kind: 'pool', vals: [19, 17, 15], mult: 3 },
    {
      requireFn: (darts) => {
        const s = darts.reduce((acc, d) => acc + d.pts, 0);
        return s > 0 && s % 2 === 1;
      },
      failLabel: '❌ Total pair',
      detailFn: (_, t) => (t > 0 && t % 2 === 1 ? '✅ Total impair' : (t === 0 ? 'score > 0 requis' : 'total pair')),
      perfectFn: (_, t) => t >= 99 && t % 2 === 1
    }
  );
  makeFilterScoring(
    'Multiple de 5 Max',
    'scoring',
    '🖐️ Multiple de 5',
    'Plus gros score total multiple de 5 (> 0 : 20, 45, 60… ; sinon 0 pt).',
    (d) => d.pts,
    { kind: 'pool', vals: [20, 15, 10, 5], mult: 3 },
    {
      requireFn: (darts) => {
        const s = darts.reduce((acc, d) => acc + d.pts, 0);
        return s > 0 && s % 5 === 0;
      },
      failLabel: '❌ Pas ×5',
      detailFn: (_, t) => (t > 0 && t % 5 === 0 ? '✅ Multiple de 5' : (t === 0 ? 'score > 0 requis' : 'doit finir 0 ou 5')),
      perfectFn: (_, t) => t >= 100 && t % 5 === 0
    }
  );
  makeFilterScoring(
    'Multiple de 10 Max',
    'scoring',
    '🔟 Dizaine Pile',
    'Plus gros score total multiple de 10 (> 0 : 20, 40, 60… ; sinon 0 pt).',
    (d) => d.pts,
    { kind: 'pool', vals: [20, 10], mult: 3 },
    {
      requireFn: (darts) => {
        const s = darts.reduce((acc, d) => acc + d.pts, 0);
        return s > 0 && s % 10 === 0;
      },
      failLabel: '❌ Pas ×10',
      detailFn: (_, t) => (t > 0 && t % 10 === 0 ? '✅ Multiple de 10' : (t === 0 ? 'score > 0 requis' : 'doit finir par 0')),
      perfectFn: (_, t) => t >= 100 && t % 10 === 0
    }
  );
  makeFilterScoring(
    'Multiplicateur ×1 / ×2 / ×3',
    'scoring',
    '⚡ F1×1 F2×2 F3×3',
    'Points pondérés : 1re flèche ×1, 2e flèche ×2, 3e flèche ×3 !',
    (d, idx) => d.pts * (idx + 1),
    { kind: 'maxScore', mult: 3 },
    { perfectFn: (_, t) => t >= 200 }
  );
  makeFilterScoring(
    'Multiplicateur ×3 / ×2 / ×1',
    'scoring',
    '⚡ F1×3 F2×2 F3×1',
    'Points pondérés inversés : 1re flèche ×3, 2e flèche ×2, 3e flèche ×1 !',
    (d, idx) => d.pts * (3 - idx),
    { kind: 'maxScore', mult: 3 },
    { perfectFn: (_, t) => t >= 200 }
  );

  // =====================================================================
  // 6. 50 NOUVEAUX DÉFIS (d151..d200)
  // =====================================================================

  // 6A. Couleurs réelles du cadran (8)
  makeFilterScoring(
    'Simples Noirs',
    'zone',
    '⬛ Simples Noirs',
    'Simples des secteurs noirs (2, 3, 7, 8, 10, 12, 13, 14, 18, 20 ; D/T rouges et Bulle = 0 pt, 0 toléré).',
    (d) => (getDartColor(d) === 'black' ? d.pts : 0),
    { kind: 'pool', vals: [20, 18, 14, 13, 12], mult: 1 },
    { perfectFn: (_, t) => t >= 54 }
  );
  makeFilterScoring(
    'Simples Crème (Blancs)',
    'zone',
    '⬜ Simples Crème',
    'Simples des secteurs crème (1, 4, 5, 6, 9, 11, 15, 16, 17, 19 ; D/T verts et Bulle = 0 pt, 0 toléré).',
    (d) => (getDartColor(d) === 'white' ? d.pts : 0),
    { kind: 'pool', vals: [19, 17, 16, 15, 11], mult: 1 },
    { perfectFn: (_, t) => t >= 51 }
  );
  makeFilterScoring(
    'Alarme Rouge',
    'scoring',
    '🔴 Zones Rouges',
    'Seuls les D/T des secteurs noirs et la Bulle 50 rapportent des points (0 toléré).',
    (d) => (getDartColor(d) === 'red' ? d.pts : 0),
    { kind: 'target', vals: [20, 18, 14], mult: 3 },
    { perfectFn: (darts, t) => t >= 90 || darts.filter((d) => getDartColor(d) === 'red').length >= 2 }
  );
  makeFilterScoring(
    'Full Vert',
    'scoring',
    '🟢 Zones Vertes',
    'Seuls les D/T des secteurs crème et la Bulle 25 rapportent des points (0 toléré).',
    (d) => (getDartColor(d) === 'green' ? d.pts : 0),
    { kind: 'target', vals: [19, 17, 16], mult: 3 },
    { perfectFn: (darts, t) => t >= 90 || darts.filter((d) => getDartColor(d) === 'green').length >= 2 }
  );
  makeConditionContract(
    'Duo Noir & Crème',
    '⬛⬜ Noir + Crème',
    'Touchez ≥ 1 Simple noir ET ≥ 1 Simple crème (D/T et Bulle exclus, 0 toléré). Réussi = égalité (points ignorés).',
    { kind: 'colorMix' },
    { zeroEliminates: false },
    (darts) => {
      const hasB = darts.some((d) => getDartColor(d) === 'black');
      const hasW = darts.some((d) => getDartColor(d) === 'white');
      const broken = darts.length === 2 && !hasB && !hasW;
      return {
        broken,
        success: darts.length === 3 && hasB && hasW,
        liveTxt: `${hasB ? 'Noir✓' : 'Noir?'} • ${hasW ? 'Crème✓' : 'Crème?'}`,
        failTxt: '❌ Manque noir ou crème'
      };
    }
  );
  makeConditionContract(
    'Noël (Rouge & Vert)',
    '🔴🟢 Rouge + Vert',
    'Touchez ≥ 1 zone rouge (D/T noirs ou B50) ET ≥ 1 zone verte (D/T crème ou B25), 0 toléré. Réussi = égalité (points ignorés).',
    { kind: 'redGreen' },
    { zeroEliminates: false },
    (darts) => {
      const hasR = darts.some((d) => getDartColor(d) === 'red');
      const hasG = darts.some((d) => getDartColor(d) === 'green');
      const broken = darts.length === 2 && !hasR && !hasG;
      return {
        broken,
        success: darts.length === 3 && hasR && hasG,
        liveTxt: `${hasR ? 'Rouge✓' : 'Rouge?'} • ${hasG ? 'Vert✓' : 'Vert?'}`,
        failTxt: '❌ Manque rouge ou vert'
      };
    }
  );
  makeConditionContract(
    '3 Couleurs Différentes',
    '🎨 3 Couleurs',
    '3 couleurs distinctes parmi Noir, Crème, Rouge et Vert (0 = éliminé). Réussi = égalité (points ignorés).',
    { kind: 'threeColors' },
    { zeroEliminates: true },
    (darts) => {
      const cols = new Set(darts.map((d) => getDartColor(d)).filter((c) => c !== 'miss'));
      return {
        broken: cols.size < darts.length,
        success: darts.length === 3 && cols.size === 3,
        liveTxt: `${cols.size}/3 couleurs`,
        failTxt: '❌ Couleur répétée'
      };
    }
  );
  // 6B. Pièges & Twist (10)
  makeFilterScoring(
    'La Bombe (20 Interdit)',
    'scoring',
    '💣 20 Interdit',
    'Score libre en 3 flèches, MAIS toucher le 20 (S/D/T) ou faire 0 élimine immédiatement.',
    (d) => d.pts,
    { kind: 'pool', vals: [19, 18, 17], mult: 3 },
    {
      zeroEliminates: true,
      earlyFailFn: (darts) => darts.some((d) => d.val === 20),
      failLabel: '💥 BOOM (20) !',
      perfectFn: (_, t) => t >= 110
    }
  );
  makeFilterScoring(
    'Plancher 10 pts / flèche',
    'scoring',
    '🧱 Min 10/fl.',
    'Score libre, MAIS toute flèche < 10 pts (ou 0) élimine immédiatement la volée.',
    (d) => d.pts,
    { kind: 'pool', vals: [20, 19, 18, 17], mult: 3 },
    {
      zeroEliminates: true,
      earlyFailFn: (darts) => darts.some((d) => d.pts < 10),
      failLabel: '❌ Flèche < 10 pts',
      perfectFn: (_, t) => t >= 100
    }
  );
  add({
    title: 'Pénalité Miss (−15)',
    category: 'scoring',
    zeroEliminates: false,
    badge: '⚠️ Miss −15',
    ruleShort: 'Score libre, mais chaque 0 enlève −15 pts (plancher 0 ; total 0 = raté).',
    botHint: { kind: 'maxScore', mult: 3 },
    evaluate(darts) {
      const sum = darts.reduce((s, d) => s + d.pts, 0);
      const misses = darts.filter((d) => d.val === 0).length;
      const net = Math.max(0, sum - misses * 15);
      const done = darts.length >= 3;
      const failed = done && net <= 0;
      return {
        valid: !failed,
        bust: failed,
        rankValue: failed ? -1 : net,
        perfect: done && !failed && misses === 0 && net >= 100,
        badgeTxt: failed ? '❌ 0 pt net' : `${net} pts${misses ? ` (−${misses * 15})` : ''}`,
        detailTxt: misses > 0 ? `${sum} − ${misses * 15}` : 'sans pénalité'
      };
    }
  });
  makeFilterScoring(
    'Sans Triples !',
    'scoring',
    '🚫 Sans Triple',
    'Score libre (Doubles & B50 OK), MAIS tout Triple élimine immédiatement (0 toléré).',
    (d) => d.pts,
    { kind: 'noTriples' },
    {
      earlyFailFn: (darts) => darts.some((d) => d.mult === 3),
      failLabel: '❌ Triple interdit !',
      perfectFn: (_, t) => t >= 90
    }
  );
  makeFilterScoring(
    'Sans Doubles !',
    'scoring',
    '🚫 Sans Double',
    'Score libre (Triples & B25 OK), MAIS tout Double (B50 incluse) élimine immédiatement (0 toléré).',
    (d) => d.pts,
    { kind: 'maxScore', mult: 3 },
    {
      earlyFailFn: (darts) => darts.some((d) => d.mult === 2),
      failLabel: '❌ Double interdit !',
      perfectFn: (_, t) => t >= 100
    }
  );
  add({
    title: "L'Avare (Secteur de F1)",
    category: 'scoring',
    zeroEliminates: false,
    badge: '🪙 Secteur F1',
    ruleShort: 'Seules les flèches sur le même numéro que F1 rapportent des points (F1 = 0 = éliminé, autre numéro = 0 pt).',
    botHint: { kind: 'avare' },
    evaluate(darts) {
      if (darts.length >= 1 && darts[0].val === 0) {
        return zeroFailResult('F1 = 0 éliminatoire');
      }
      const refVal = darts[0] ? darts[0].val : null;
      let total = 0;
      darts.forEach((d) => {
        if (refVal !== null && d.val === refVal) total += d.pts;
      });
      const done = darts.length >= 3;
      const failed = done && total <= 0;
      return {
        valid: !failed,
        bust: failed,
        rankValue: failed ? -1 : total,
        perfect: done && !failed && darts.every((d) => d.val === refVal) && total >= 60,
        badgeTxt: failed ? '❌ 0 pt utile' : `${total} pts`,
        detailTxt: refVal ? `cible : ${refVal === 25 ? 'Bulle' : refVal}` : 'F1 fixe le secteur'
      };
    }
  });
  add({
    title: 'Grand & Petit (F1+F2−F3)',
    category: 'scoring',
    zeroEliminates: true,
    badge: '⚖️ F1+F2−F3',
    ruleShort: 'Score = F1 + F2 − F3 (visez gros puis tout petit ; 0 = éliminé).',
    botHint: { kind: 'grandPetit' },
    evaluate(darts) {
      if (hasMiss(darts)) return zeroFailResult();
      const f1 = darts[0] ? darts[0].pts : 0;
      const f2 = darts[1] ? darts[1].pts : 0;
      const f3 = darts[2] ? darts[2].pts : 0;
      const raw = f1 + f2 - f3;
      const done = darts.length >= 3;
      return {
        valid: true,
        bust: false,
        rankValue: 1000 + raw,
        perfect: done && raw >= 80,
        badgeTxt: `${raw} pts`,
        detailTxt: done ? `${f1}+${f2}−${f3}` : 'F3 sera soustraite'
      };
    }
  });
  add({
    title: 'Meilleure Flèche (Max 1)',
    category: 'scoring',
    zeroEliminates: false,
    badge: '🥇 Top 1 Fl.',
    ruleShort: 'Seule votre meilleure flèche unique compte sur les 3 (0 toléré).',
    botHint: { kind: 'maxScore', mult: 3 },
    evaluate(darts) {
      const best = darts.length ? Math.max(...darts.map((d) => d.pts)) : 0;
      const done = darts.length >= 3;
      const failed = done && best <= 0;
      return {
        valid: !failed,
        bust: failed,
        rankValue: failed ? -1 : best,
        perfect: done && best >= 50,
        badgeTxt: failed ? '❌ 0 pt' : `Max ${best} pts`,
        detailTxt: 'meilleure flèche seule'
      };
    }
  });

  // 6C. Géométrie du cadran (8)
  makeConditionContract(
    'Deux Voisins sur la Cible',
    '🤝 2 Voisins',
    'Au moins 2 flèches sur des secteurs voisins du cadran (ex: 20 & 1, 20 & 5, Bulle refusée, 0 toléré). Réussi = égalité (points ignorés).',
    { kind: 'neighbors2' },
    { zeroEliminates: false },
    (darts) => {
      if (darts.some((d) => d.val === 25)) {
        return { broken: true, success: false, liveTxt: '❌ Bulle', failTxt: '❌ Bulle refusée' };
      }
      const vals = darts.filter((d) => d.val >= 1 && d.val <= 20).map((d) => d.val);
      let ok = false;
      for (let i = 0; i < vals.length; i++) {
        for (let j = i + 1; j < vals.length; j++) {
          if (circDist(vals[i], vals[j]) === 1) ok = true;
        }
      }
      const broken = darts.length === 2 && vals.length === 0;
      return { broken, success: darts.length === 3 && ok, liveTxt: ok ? '✅ Voisins !' : `${darts.length}/3`, failTxt: '❌ Pas de voisins' };
    }
  );
  makeConditionContract(
    'Trio de Voisins (3 collés)',
    '🤝 3 Collés',
    '3 secteurs distincts consécutifs sur le cadran (boucle 20/1 OK, ex: 5, 20, 1 ; Bulle refusée, 0 = éliminé). Réussi = égalité (points ignorés).',
    { kind: 'neighbors3' },
    { zeroEliminates: true },
    (darts) => {
      if (darts.some((d) => d.val === 25)) {
        return { broken: true, success: false, liveTxt: '❌ Bulle', failTxt: '❌ Bulle refusée' };
      }
      const idxs = darts.map((d) => BOARD_INDEX.get(d.val));
      if (idxs.some((x) => x === undefined) || new Set(idxs).size < idxs.length) {
        return { broken: true, success: false, failTxt: '❌ Secteur répété' };
      }
      if (darts.length === 2) {
        const dist = circDist(darts[0].val, darts[1].val);
        return { broken: dist > 2, success: false, liveTxt: dist <= 2 ? `Écart ${dist} case${dist > 1 ? 's' : ''}` : 'Trop éloignés', failTxt: '❌ Trop éloignés' };
      }
      if (darts.length < 3) return { broken: false, success: false, liveTxt: '0/3' };
      const [a, b, c] = [...idxs].sort((x, y) => x - y);
      const ok = (b - a === 1 && c - b === 1)
        || (a === 0 && b === 1 && c === 19)
        || (a === 0 && b === 18 && c === 19);
      return { broken: !ok, success: ok, failTxt: '❌ Pas 3 collés' };
    }
  );
  makeConditionContract(
    'Triangle Large (≥ 5 cases)',
    '🔺 Triangle ≥ 5',
    '3 secteurs 1–20 distincts espacés d\'au moins 5 cases sur le cadran (Bulle refusée, 0 = éliminé). Réussi = égalité (points ignorés).',
    { kind: 'triangle' },
    { zeroEliminates: true },
    (darts) => {
      if (darts.some((d) => d.val === 25)) {
        return { broken: true, success: false, liveTxt: '❌ Bulle', failTxt: '❌ Bulle refusée' };
      }
      const vals = darts.map((d) => d.val);
      for (let i = 0; i < vals.length; i++) {
        for (let j = i + 1; j < vals.length; j++) {
          if (circDist(vals[i], vals[j]) < 5) {
            return { broken: true, success: false, failTxt: '❌ Trop proches (< 5)' };
          }
        }
      }
      return { broken: false, success: darts.length === 3, liveTxt: `${darts.length}/3 espacés` };
    }
  );
  makeTargetHunt(
    'Axe Vertical (20•Bulle•3)',
    '↕️ 20•B•3',
    'Marques sur l\'axe vertical : 20, 3 (S=+1, D=+2, T=+3) et Bulle (25=+1, 50=+2) (hors-cible/0 toléré).',
    [20, 3, 25]
  );
  makeTargetHunt(
    'Axe Horizontal (11•Bulle•6)',
    '↔️ 11•B•6',
    'Marques sur l\'axe horizontal : 11, 6 (S=+1, D=+2, T=+3) et Bulle (25=+1, 50=+2) (hors-cible/0 toléré).',
    [11, 6, 25]
  );
  makeTargetHunt(
    'La Croix (20•3•11•6)',
    '✚ 20•3•11•6',
    'Marques sur les 4 points cardinaux 20, 3, 11, 6 (S=+1, D=+2, T=+3, hors Bulle, hors-cible/0 toléré).',
    [20, 3, 11, 6]
  );
  makeConditionContract(
    '3 Numéros Consécutifs',
    '🔢 Suite a,a+1,a+2',
    '3 chiffres 1–20 distincts consécutifs dans n\'importe quel ordre (ex: 12, 11, 13 ; pas de boucle 20→1, Bulle refusée, 0 = éliminé). Réussi = égalité (points ignorés).',
    { kind: 'consec3' },
    { zeroEliminates: true },
    (darts) => {
      if (darts.some((d) => d.val === 25)) {
        return { broken: true, success: false, liveTxt: '❌ Bulle', failTxt: '❌ Bulle refusée' };
      }
      const vals = darts.map((d) => d.val);
      if (new Set(vals).size < vals.length) return { broken: true, success: false, failTxt: '❌ Doublon' };
      if (darts.length === 2) {
        const diff = Math.abs(vals[0] - vals[1]);
        return { broken: diff > 2, success: false, liveTxt: diff <= 2 ? 'Bien parti…' : 'Écart > 2', failTxt: '❌ Écart > 2' };
      }
      if (darts.length < 3) return { broken: false, success: false, liveTxt: '0/3' };
      const [a, b, c] = [...vals].sort((x, y) => x - y);
      const ok = b === a + 1 && c === b + 1;
      return { broken: !ok, success: ok, failTxt: '❌ Non consécutifs' };
    }
  );
  makeConditionContract(
    'Paire de Numéros Consécutifs',
    '🔢 2 Chiffres Suivis',
    'Au moins 2 chiffres 1–20 qui se suivent (|v1−v2|=1, pas de boucle 20→1, Bulle refusée, 0 toléré). Réussi = égalité (points ignorés).',
    { kind: 'consec2' },
    { zeroEliminates: false },
    (darts) => {
      if (darts.some((d) => d.val === 25)) {
        return { broken: true, success: false, liveTxt: '❌ Bulle', failTxt: '❌ Bulle refusée' };
      }
      const vals = darts.filter((d) => d.val >= 1 && d.val <= 20).map((d) => d.val);
      let ok = false;
      for (let i = 0; i < vals.length; i++) {
        for (let j = i + 1; j < vals.length; j++) {
          if (Math.abs(vals[i] - vals[j]) === 1) ok = true;
        }
      }
      const broken = darts.length === 2 && vals.length === 0;
      return { broken, success: darts.length === 3 && ok, liveTxt: ok ? '✅ Suivis !' : `${darts.length}/3`, failTxt: '❌ Pas de suite' };
    }
  );

  // 6D. Maths & Astuces (8)
  makeConditionContract(
    'Écart Exact = 10',
    '➖ |v1−v2| = 10',
    'Au moins 2 chiffres 1–20 avec un écart exact de 10 (ex: 5 & 15, 10 & 20, Bulle refusée, 0 toléré). Réussi = égalité (points ignorés).',
    { kind: 'exactDiff10' },
    { zeroEliminates: false },
    (darts) => {
      if (darts.some((d) => d.val === 25)) {
        return { broken: true, success: false, liveTxt: '❌ Bulle', failTxt: '❌ Bulle refusée' };
      }
      const vals = darts.filter((d) => d.val >= 1 && d.val <= 20).map((d) => d.val);
      let ok = false;
      for (let i = 0; i < vals.length; i++) {
        for (let j = i + 1; j < vals.length; j++) {
          if (Math.abs(vals[i] - vals[j]) === 10) ok = true;
        }
      }
      const broken = darts.length === 2 && vals.length === 0;
      const hintTxt = vals.length === 1
        ? `Cible : ${vals[0] > 10 ? vals[0] - 10 : vals[0] + 10}`
        : `${darts.length}/3`;
      return { broken, success: darts.length === 3 && ok, liveTxt: ok ? '✅ Écart 10 !' : hintTxt, failTxt: '❌ Aucun écart 10' };
    }
  );
  makeFilterScoring(
    'Multiple de 3 Max',
    'scoring',
    '🔢 Multiple de 3',
    'Plus gros score total multiple de 3 (> 0 : 18, 45, 60… ; sinon 0 pt, 0 toléré).',
    (d) => d.pts,
    { kind: 'multiple3' },
    {
      requireFn: (darts) => {
        const s = darts.reduce((acc, d) => acc + d.pts, 0);
        return s > 0 && s % 3 === 0;
      },
      failLabel: '❌ Pas ×3',
      detailFn: (_, t) => (t > 0 && t % 3 === 0 ? '✅ Multiple de 3' : (t === 0 ? 'score > 0 requis' : `reste mod 3 : ${t % 3}`)),
      perfectFn: (_, t) => t >= 90 && t % 3 === 0
    }
  );
  makeFilterScoring(
    'Multiple de 7 Max',
    'scoring',
    '🔢 Multiple de 7',
    'Plus gros score total multiple de 7 (> 0 : 21, 49, 63… ; sinon 0 pt, 0 toléré).',
    (d) => d.pts,
    { kind: 'multiple7' },
    {
      requireFn: (darts) => {
        const s = darts.reduce((acc, d) => acc + d.pts, 0);
        return s > 0 && s % 7 === 0;
      },
      failLabel: '❌ Pas ×7',
      detailFn: (_, t) => (t > 0 && t % 7 === 0 ? '✅ Multiple de 7' : (t === 0 ? 'score > 0 requis' : `reste mod 7 : ${t % 7}`)),
      perfectFn: (_, t) => t >= 84 && t % 7 === 0
    }
  );
  const SQUARES = new Set([1, 4, 9, 16]);
  makeFilterScoring(
    'Carrés Parfaits (1•4•9•16)',
    'zone',
    '⬛ 1•4•9•16',
    'Numéros (valeur, pas position sur la cible) carrés parfaits : 1, 4, 9, 16 (S/D/T comptent, hors Bulle, 0 toléré).',
    (d) => (SQUARES.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [16, 9, 4], mult: 3 },
    { perfectFn: (_, t) => t >= 64 }
  );
  makeFilterScoring(
    'Table de 3 (3..18)',
    'zone',
    '🔢 3•6•9•12•15•18',
    'Numéros (valeur, pas position sur la cible) multiples de 3 : 3, 6, 9, 12, 15, 18 (S/D/T comptent, hors Bulle, 0 toléré).',
    (d) => (d.val >= 3 && d.val <= 18 && d.val % 3 === 0 ? d.pts : 0),
    { kind: 'pool', vals: [18, 15, 12], mult: 3 },
    { perfectFn: (_, t) => t >= 90 }
  );
  makeFilterScoring(
    'Table de 4 (4..20)',
    'zone',
    '🔢 4•8•12•16•20',
    'Numéros (valeur, pas position sur la cible) multiples de 4 : 4, 8, 12, 16, 20 (S/D/T comptent, hors Bulle, 0 toléré).',
    (d) => (d.val >= 4 && d.val <= 20 && d.val % 4 === 0 ? d.pts : 0),
    { kind: 'pool', vals: [20, 16, 12], mult: 3 },
    { perfectFn: (_, t) => t >= 100 }
  );
  makeConditionContract(
    'Doubleur (F2 = 2×F1)',
    '✖️ F2 = 2×F1',
    'En points, F2 = 2 × F1 (ex: 10 puis 20 ou D10 ; F1=0, >30 ou si 2×F1 impossible en 1 fl. = éliminé ; F3=0 toléré). Réussi = égalité.',
    { kind: 'doubleur' },
    { zeroEliminates: false },
    (darts) => {
      if (darts.length >= 1) {
        const f1 = darts[0].pts;
        const need = f1 * 2;
        if (f1 === 0 || f1 > 30 || !POSSIBLE_SINGLE_DART_PTS.has(need)) {
          return { broken: true, success: false, failTxt: f1 === 0 ? '❌ F1 = 0' : `❌ ${need} impossible` };
        }
        if (darts.length === 1) {
          return { broken: false, success: false, liveTxt: `Cible F2 : ${need} pts` };
        }
        const ok = darts[1].pts === need;
        return { broken: !ok, success: darts.length === 3 && ok, liveTxt: ok ? '✅ Doubleur OK !' : '❌ Raté', failTxt: '❌ F2 ≠ 2×F1' };
      }
      return { broken: false, success: false, liveTxt: '0/3' };
    }
  );
  add({
    title: 'Deux Meilleures Flèches',
    category: 'scoring',
    zeroEliminates: false,
    badge: '🥈 Top 2 Fl.',
    ruleShort: 'Seules vos 2 meilleures flèches comptent (la plus faible est ignorée, 0 toléré).',
    botHint: { kind: 'maxScore', mult: 3 },
    evaluate(darts) {
      const sorted = [...darts].map((d) => d.pts).sort((a, b) => b - a);
      const total = (sorted[0] || 0) + (sorted[1] || 0);
      const done = darts.length >= 3;
      const failed = done && total <= 0;
      return {
        valid: !failed,
        bust: failed,
        rankValue: failed ? -1 : total,
        perfect: done && total >= 90,
        badgeTxt: failed ? '❌ 0 pt' : `${total} pts`,
        detailTxt: 'somme des 2 meilleures'
      };
    }
  });

  // 6E. Bonus, Jokers & Mini-jeux Express (8)
  const makeSeqTargetHunt = (title, badge, ruleShort, seqTargets) => {
    add({
      title,
      category: 'target',
      zeroEliminates: false,
      badge,
      ruleShort,
      botHint: { kind: 'sequence', stepVals: seqTargets, stepMults: seqTargets.map((v) => (v === 25 ? 2 : 3)) },
      evaluate(darts) {
        let marks = 0;
        let targetPts = 0;
        let stepHits = 0;
        darts.forEach((d, idx) => {
          const want = seqTargets[idx];
          if (want !== undefined && d.val === want) {
            marks += (want === 25 ? (d.mult === 2 ? 2 : 1) : d.mult);
            targetPts += d.pts;
            stepHits++;
          }
        });
        const done = darts.length >= 3;
        const failed = done && marks === 0;
        return {
          valid: !failed,
          bust: failed,
          rankValue: failed ? -1 : marks * 1000 + targetPts,
          perfect: done && stepHits === 3,
          badgeTxt: failed ? '❌ 0 marque' : `${marks} marque${marks > 1 ? 's' : ''}`,
          detailTxt: done
            ? `${stepHits}/3 cibles`
            : `F${darts.length + 1} : ${seqTargets[darts.length] === 25 ? 'Bulle' : seqTargets[darts.length]}`
        };
      }
    });
  };

  makeSeqTargetHunt(
    'Mini-Shanghai (20→19→18)',
    '🎯 20→19→18',
    'F1 cible 20, F2 cible 19, F3 cible 18 (S=+1, D=+2, T=+3 ; points cible départagent, hors-cible/0 toléré).',
    [20, 19, 18]
  );
  makeSeqTargetHunt(
    'Compte à Rebours (3→2→1)',
    '🎯 3→2→1',
    'F1 cible 3, F2 cible 2, F3 cible 1 (S=+1, D=+2, T=+3 ; points cible départagent, hors-cible/0 toléré).',
    [3, 2, 1]
  );
  makeFilterScoring(
    'Joker des Petits (1–10 ×2)',
    'scoring',
    '🃏 1–10 ×2',
    'Score libre, MAIS tout numéro de 1 à 10 compte DOUBLE (S10=20, D10=40, T10=60 ; 11–20 et Bulle ×1, 0 toléré).',
    (d) => (d.val >= 1 && d.val <= 10 ? d.pts * 2 : d.pts),
    { kind: 'pool', vals: [10, 9, 8], mult: 3 },
    { perfectFn: (_, t) => t >= 120 }
  );
  makeFilterScoring(
    'Bonus 1 à 5 (×4)',
    'scoring',
    '🃏 1–5 ×4',
    'Score libre, MAIS tout numéro de 1 à 5 compte ×4 (S5=20, D5=40, T5=60 ; 6–20 et Bulle ×1, 0 toléré).',
    (d) => (d.val >= 1 && d.val <= 5 ? d.pts * 4 : d.pts),
    { kind: 'pool', vals: [5, 4, 20], mult: 3 },
    { perfectFn: (_, t) => t >= 120 }
  );
  add({
    title: 'Quitte ou Double (F3 ×2)',
    category: 'scoring',
    zeroEliminates: false,
    badge: '🎲 F3 ×2',
    ruleShort: 'F1 + F2 + (2 × F3), MAIS si F3 = 0 toute la volée est annulée (0 toléré sur F1 et F2).',
    botHint: { kind: 'quitteDouble' },
    evaluate(darts) {
      const f1 = darts[0] ? darts[0].pts : 0;
      const f2 = darts[1] ? darts[1].pts : 0;
      const f3 = darts[2] ? darts[2].pts : 0;
      const done = darts.length >= 3;
      const f3Miss = done && darts[2].val === 0;
      const total = f1 + f2 + (2 * f3);
      const failed = f3Miss || (done && total <= 0);
      return {
        valid: !failed,
        bust: failed,
        rankValue: failed ? -1 : total,
        perfect: done && !failed && total >= 120,
        badgeTxt: f3Miss ? '❌ F3 = 0 (annulé)' : (failed ? '❌ 0 pt' : `${total} pts`),
        detailTxt: done && !f3Miss ? `${f1}+${f2}+2×${f3}` : 'ne ratez pas F3 !'
      };
    }
  });
  add({
    title: "F1 d'Échauffement (F2+F3)",
    category: 'scoring',
    zeroEliminates: false,
    badge: '🔥 F2 + F3',
    ruleShort: 'La 1re flèche (F1) est ignorée (0 gratuit). Seuls F2 + F3 comptent.',
    botHint: { kind: 'maxScore', mult: 3 },
    evaluate(darts) {
      const f2 = darts[1] ? darts[1].pts : 0;
      const f3 = darts[2] ? darts[2].pts : 0;
      const total = f2 + f3;
      const done = darts.length >= 3;
      const failed = done && total <= 0;
      return {
        valid: !failed,
        bust: failed,
        rankValue: failed ? -1 : total,
        perfect: done && !failed && total >= 90,
        badgeTxt: darts.length === 1 ? 'Échauffement OK' : (failed ? '❌ 0 pt (F2+F3)' : `${total} pts`),
        detailTxt: darts.length === 1 ? 'F1 ignorée' : 'F2 + F3'
      };
    }
  });
  // 6F. Précision & Insolites (8)
  makeFilterScoring(
    'Finish sur la Bulle',
    'scoring',
    '🎯 Fin Bulle',
    'Score libre en 3 flèches, MAIS F3 doit toucher la Bulle (25 ou 50, sinon 0 pt ; 0 toléré sur F1/F2).',
    (d) => d.pts,
    { kind: 'finishBull' },
    {
      requireFn: (darts) => darts.length === 3 && darts[2].val === 25,
      failLabel: '❌ Pas fini Bulle',
      detailFn: (darts) => (darts.length < 3 ? 'finir sur la Bulle' : (darts[2].val === 25 ? '🎯 Fin Bulle OK' : 'F3 ≠ Bulle')),
      perfectFn: (darts, t) => darts.length === 3 && darts[2].val === 25 && t >= 90
    }
  );
  makeConditionContract(
    'Paire de Points',
    '👯 2 Mêmes Pts',
    'Au moins 2 flèches avec exactement les mêmes points > 0 (ex: S20 & D10, 0 toléré). Réussi = égalité (points ignorés).',
    { kind: 'samePtsPair' },
    { zeroEliminates: false },
    (darts) => {
      const counts = {};
      darts.filter((d) => d.pts > 0).forEach((d) => { counts[d.pts] = (counts[d.pts] || 0) + 1; });
      const best = Math.max(0, ...Object.values(counts));
      const broken = darts.length === 2 && best === 0;
      return { broken, success: darts.length === 3 && best >= 2, liveTxt: best >= 2 ? '✅ Paire OK !' : `${best}/2 mêmes pts`, failTxt: '❌ Aucune paire' };
    }
  );
  makeFilterScoring(
    '100 % Simples (D/T = Bust)',
    'scoring',
    '🟢 Simples Seuls',
    'Somme libre en Simples ou B25 uniquement (mult = 1) ; tout Double, Triple, B50 ou 0 élimine immédiatement.',
    (d) => d.pts,
    { kind: 'simplesOnly' },
    {
      zeroEliminates: true,
      earlyFailFn: (darts) => darts.some((d) => d.mult !== 1),
      failLabel: '❌ D/T interdit !',
      perfectFn: (_, t) => t >= 57
    }
  );
  makeFilterScoring(
    'Triple Obligatoire',
    'scoring',
    '⚡ ≥ 1 Triple',
    'Score libre en 3 flèches, MAIS ≥ 1 Triple (mult = 3) requis sinon 0 pt (0 toléré).',
    (d) => d.pts,
    { kind: 'tripleReq' },
    {
      requireFn: (darts) => darts.some((d) => d.mult === 3),
      failLabel: '❌ Sans Triple',
      detailFn: (darts) => (darts.some((d) => d.mult === 3) ? '✅ Triple OK' : 'manque 1 Triple'),
      perfectFn: (darts, t) => darts.some((d) => d.mult === 3) && t >= 100
    }
  );
  makeFilterScoring(
    'Double/Bulle Obligatoire',
    'scoring',
    '💎 ≥ 1 D/Bulle',
    'Score libre en 3 flèches, MAIS ≥ 1 Double ou Bulle (25/50) requis sinon 0 pt (0 toléré).',
    (d) => d.pts,
    { kind: 'doubleOrBullReq' },
    {
      requireFn: (darts) => darts.some((d) => d.mult === 2 || d.val === 25),
      failLabel: '❌ Sans D/Bulle',
      detailFn: (darts) => (darts.some((d) => d.mult === 2 || d.val === 25) ? '✅ D/Bulle OK' : 'manque D ou Bulle'),
      perfectFn: (darts, t) => darts.some((d) => d.mult === 2 || d.val === 25) && t >= 90
    }
  );
  makeConditionContract(
    'Même Anneau (3S / 3D / 3T)',
    '💍 Même Anneau',
    'Les 3 flèches dans le même anneau (3S/B25, ou 3D/B50, ou 3T ; 0 = éliminé). Réussi = égalité (points ignorés).',
    { kind: 'sameRing' },
    { zeroEliminates: true },
    (darts) => {
      const uniq = new Set(darts.map((d) => d.mult)).size;
      const ringName = darts[0] ? (darts[0].mult === 3 ? 'T' : (darts[0].mult === 2 ? 'D' : 'S')) : '';
      return { broken: uniq > 1, success: darts.length === 3 && uniq === 1, liveTxt: `${darts.length}/3 (${ringName})`, failTxt: '❌ Anneau différent' };
    }
  );
  makeConditionContract(
    'Même Parité (3P ou 3I)',
    '🎲 3P ou 3I',
    '3 numéros 1–20 tous pairs OU tous impairs (Bulle refusée, 0 = éliminé). Réussi = égalité (points ignorés).',
    { kind: 'sameParity' },
    { zeroEliminates: true },
    (darts) => {
      if (darts.some((d) => d.val === 25)) {
        return { broken: true, success: false, liveTxt: '❌ Bulle', failTxt: '❌ Bulle refusée' };
      }
      const parities = new Set(darts.map((d) => d.val % 2));
      const pName = darts[0] ? (darts[0].val % 2 === 0 ? 'Pairs' : 'Impairs') : '';
      return { broken: parities.size > 1, success: darts.length === 3 && parities.size === 1, liveTxt: `${darts.length}/3 ${pName}`, failTxt: '❌ Parité cassée' };
    }
  );

  // =====================================================================
  // 7. 40 NOUVEAUX DÉFIS INÉDITS (160 + 40 = 200 EXACT)
  // =====================================================================

  // 7A. Pièges, Risques & Stop/Encore (8)
  makeFilterScoring(
    'Interdit au Rouge',
    'scoring',
    '🚫 Rouge Interdit',
    'Score libre, MAIS toute zone rouge (D/T noirs ou B50) élimine immédiatement (0 toléré hors rouge).',
    (d) => d.pts,
    { kind: 'avoidRed' },
    {
      earlyFailFn: (darts) => darts.some((d) => getDartColor(d) === 'red'),
      failLabel: '🔴 Rouge touché !',
      perfectFn: (_, t) => t >= 90
    }
  );
  makeFilterScoring(
    'Interdit au Vert',
    'scoring',
    '🚫 Vert Interdit',
    'Score libre, MAIS toute zone verte (D/T crème ou B25) élimine immédiatement (0 toléré hors vert).',
    (d) => d.pts,
    { kind: 'avoidGreen' },
    {
      earlyFailFn: (darts) => darts.some((d) => getDartColor(d) === 'green'),
      failLabel: '🟢 Vert touché !',
      perfectFn: (_, t) => t >= 100
    }
  );
  makeFilterScoring(
    'Voisins du 20 (5 & 1 = ×3)',
    'scoring',
    '💣 20=Bust • 5/1×3',
    'Toucher le 20 (S/D/T) élimine ! Le 5 et le 1 comptent ×3, les autres chiffres et Bulle ×1 (0 toléré).',
    (d) => ((d.val === 5 || d.val === 1) ? d.pts * 3 : d.pts),
    { kind: 'avoid20Boost5_1' },
    {
      earlyFailFn: (darts) => darts.some((d) => d.val === 20),
      failLabel: '💥 20 interdit !',
      perfectFn: (_, t) => t >= 90
    }
  );
  makeFilterScoring(
    'Plafond par Flèche (≤ 20)',
    'scoring',
    '🧱 Max 20/fl.',
    'Score libre, MAIS toute flèche > 20 pts (ou 0) élimine immédiatement.',
    (d) => d.pts,
    { kind: 'maxPerDart20' },
    {
      zeroEliminates: true,
      earlyFailFn: (darts) => darts.some((d) => d.pts > 20),
      failLabel: '💥 Flèche > 20 pts !',
      perfectFn: (_, t) => t === 60
    }
  );
  makeFilterScoring(
    'Chaud Devant (≥ 15 pts)',
    'scoring',
    '🔥 Min 15/fl.',
    'Seules les flèches valant ≥ 15 pts marquent (sinon 0 pt sur cette flèche, 0 toléré).',
    (d) => (d.pts >= 15 ? d.pts : 0),
    { kind: 'maxScore', mult: 3 },
    { perfectFn: (_, t) => t >= 100 }
  );
  add({
    title: 'Total < 50 ? Doublé !',
    category: 'scoring',
    zeroEliminates: false,
    badge: '✨ <50 = ×2',
    ruleShort: 'Score libre : si le total final est entre 1 et 49, il est DOUBLÉ (50 pile reste 50 ; 0 toléré).',
    botHint: { kind: 'under50Double' },
    evaluate(darts) {
      const sum = darts.reduce((s, d) => s + d.pts, 0);
      const done = darts.length >= 3;
      const doubled = done && sum >= 1 && sum <= 49;
      const finalScore = doubled ? sum * 2 : sum;
      const failed = done && sum <= 0;
      return {
        valid: !failed,
        bust: failed,
        rankValue: failed ? -1 : finalScore,
        perfect: done && !failed && finalScore >= 90,
        badgeTxt: failed ? '❌ 0 pt' : `${finalScore} pts${doubled ? ' (×2 !)' : ''}`,
        detailTxt: done ? (doubled ? `${sum} doublé !` : `brut ${sum}`) : (sum < 50 ? `${sum} (<50 = ×2)` : `${sum} (brut)`)
      };
    }
  });
  makeFilterScoring(
    'Mort Subite sur le 1',
    'scoring',
    '☠️ 1 Interdit',
    'Score libre, MAIS toucher le 1 (S/D/T) élimine immédiatement la volée (0 toléré hors 1).',
    (d) => d.pts,
    { kind: 'avoid1' },
    {
      earlyFailFn: (darts) => darts.some((d) => d.val === 1),
      failLabel: '☠️ Le 1 élimine !',
      perfectFn: (_, t) => t >= 100
    }
  );
  makeFilterScoring(
    'Crise de Nerfs (Pas de doublon)',
    'scoring',
    '💢 Zéro Doublon',
    'Score libre, MAIS toucher 2× le même secteur non nul (S/D/T libres, B25/B50 = même secteur) élimine (0 toléré).',
    (d) => d.pts,
    { kind: 'noDupSector' },
    {
      earlyFailFn: (darts) => {
        const nz = darts.filter((d) => d.val > 0).map((d) => d.val);
        return new Set(nz).size < nz.length;
      },
      failLabel: '❌ Doublon !',
      perfectFn: (_, t) => t >= 100
    }
  );

  // 7B. Multiplicateurs & Twists de Score (8)
  add({
    title: 'Montée de Pression (F2>F1→F3×3)',
    category: 'scoring',
    zeroEliminates: false,
    badge: '📈 F2>F1 → F3×3',
    ruleShort: 'Si F2 > F1 en points, F3 compte ×3 ! Sinon score normal F1 + F2 + F3 (0 toléré).',
    botHint: { kind: 'risingF3' },
    evaluate(darts) {
      const f1 = darts[0] ? darts[0].pts : 0;
      const f2 = darts[1] ? darts[1].pts : 0;
      const f3 = darts[2] ? darts[2].pts : 0;
      const bonus = darts.length >= 2 && f2 > f1;
      const total = f1 + f2 + (bonus ? f3 * 3 : f3);
      const done = darts.length >= 3;
      const failed = done && total <= 0;
      return {
        valid: !failed,
        bust: failed,
        rankValue: failed ? -1 : total,
        perfect: done && !failed && bonus && total >= 120,
        badgeTxt: failed ? '❌ 0 pt' : `${total} pts${bonus ? ' (F3×3)' : ''}`,
        detailTxt: darts.length >= 2 ? (bonus ? '🔥 F3×3 activé !' : 'F3×1 normal') : 'visez F2 > F1'
      };
    }
  });
  makeFilterScoring(
    'Jackpot du 10 Pile',
    'scoring',
    '🎰 10 pts = +100',
    'Chaque flèche valant exactement 10 pts (S10 ou D5) rapporte +100 pts bonus (=110) ; autres = valeur normale (0 toléré).',
    (d) => (d.pts === 10 ? 110 : d.pts),
    { kind: 'jackpot10' },
    { perfectFn: (darts) => darts.some((d) => d.pts === 10) && darts.filter((d) => d.pts === 10).length >= 2 }
  );
  makeFilterScoring(
    'Le Roi du 7 (7 = ×5)',
    'scoring',
    '👑 7 = ×5',
    'Le 7 compte ×5 (S7=35, D7=70, T7=105) ; autres chiffres et Bulle = ×1 (0 toléré).',
    (d) => (d.val === 7 ? d.pts * 5 : d.pts),
    { kind: 'pool', vals: [7], mult: 3 },
    { perfectFn: (_, t) => t >= 105 }
  );
  makeFilterScoring(
    'Ratés du 20 (1 & 5 = ×5)',
    'scoring',
    '😂 1 & 5 = ×5',
    'Seuls le 1 et le 5 marquent, mais ×5 ! Autres chiffres et Bulle = 0 pt (0 toléré).',
    (d) => ((d.val === 1 || d.val === 5) ? d.pts * 5 : 0),
    { kind: 'pool', vals: [5, 1], mult: 3 },
    { perfectFn: (_, t) => t >= 75 }
  );
  makeFilterScoring(
    'Doubleur de Bulle',
    'scoring',
    '🎯 Bulle ×2',
    'Score libre, mais la Bulle vaut DOUBLE (B25 = 50 pts, B50 = 100 pts, 0 toléré).',
    (d) => (d.val === 25 ? d.pts * 2 : d.pts),
    { kind: 'bullPlus' },
    { perfectFn: (_, t) => t >= 120 }
  );
  add({
    title: 'Écart Gagnant (Max − Min)',
    category: 'scoring',
    zeroEliminates: true,
    badge: '↔️ Max − Min',
    ruleShort: 'Score = écart entre votre plus haute et votre plus basse flèche (ex: T20−S1=59 ; 0 = éliminé).',
    botHint: { kind: 'maxMinusMin' },
    evaluate(darts) {
      if (hasMiss(darts)) return zeroFailResult();
      const pts = darts.map((d) => d.pts);
      const maxP = pts.length ? Math.max(...pts) : 0;
      const minP = pts.length ? Math.min(...pts) : 0;
      const span = pts.length >= 2 ? (maxP - minP) : 0;
      const done = darts.length >= 3;
      return {
        valid: true,
        bust: false,
        rankValue: span,
        perfect: done && span >= 50,
        badgeTxt: `${span} pts`,
        detailTxt: pts.length >= 2 ? `${maxP} − ${minP}` : 'visez grand & petit'
      };
    }
  });
  makeFilterScoring(
    'Folie des Doubles (D = ×2)',
    'scoring',
    '💎 Doubles ×2',
    'Chaque Double (ou B50) rapporte le DOUBLE de sa valeur (D20=80, B50=100) ; S et T normaux (0 toléré).',
    (d) => (d.mult === 2 ? d.pts * 2 : d.pts),
    { kind: 'target', vals: [20, 18, 25], mult: 2 },
    { perfectFn: (_, t) => t >= 120 }
  );
  add({
    title: 'Somme × Multiplicateurs',
    category: 'scoring',
    zeroEliminates: false,
    badge: '💥 Sum ×(1+D/T)',
    ruleShort: 'Total = somme × (1 + nb de D/T/B50) : 0→×1, 1→×2, 2→×3, 3→×4 (0 toléré).',
    botHint: { kind: 'maxScore', mult: 3 },
    evaluate(darts) {
      const sum = darts.reduce((s, d) => s + d.pts, 0);
      const nbMulti = darts.filter((d) => d.mult >= 2).length;
      const total = sum * (1 + nbMulti);
      const done = darts.length >= 3;
      const failed = done && sum <= 0;
      return {
        valid: !failed,
        bust: failed,
        rankValue: failed ? -1 : total,
        perfect: done && !failed && total >= 200,
        badgeTxt: failed ? '❌ 0 pt' : `${total} pts (×${1 + nbMulti})`,
        detailTxt: `${sum} × ${1 + nbMulti}`
      };
    }
  });

  // 7C. Parcours Visuels & Directions sur le Cadran (8)
  makeStepContract(
    'Bascule Haut → Bas → Haut',
    '↕️ H • B • H',
    'F1 Haut, F2 Bas, F3 Haut sur le cadran (11, 6 et Bulle = raté). 0 toléré (score /3, points ignorés).',
    { kind: 'basculeHBH' },
    (darts) => {
      const check = [TOP_SECTORS, BOTTOM_SECTORS, TOP_SECTORS];
      return darts.filter((d, i) => check[i].has(d.val)).length;
    }
  );
  makeStepContract(
    'Bascule Gauche → Droite → Gauche',
    '↔️ G • D • G',
    'F1 Gauche, F2 Droite, F3 Gauche sur le cadran (20, 3 et Bulle = raté). 0 toléré (score /3, points ignorés).',
    { kind: 'basculeGDG' },
    (darts) => {
      const check = [LEFT_SECTORS, RIGHT_SECTORS, LEFT_SECTORS];
      return darts.filter((d, i) => check[i].has(d.val)).length;
    }
  );
  makeSeqTargetHunt(
    'Le Coin du Bar (18→4→13)',
    '🍺 18→4→13',
    'F1 cible 18, F2 cible 4, F3 cible 13 (S=+1, D=+2, T=+3 ; points cible départagent, hors-cible/0 toléré).',
    [18, 4, 13]
  );
  makeSeqTargetHunt(
    'Le Périscope (7→19→3)',
    '🔭 7→19→3',
    'F1 cible 7, F2 cible 19, F3 cible 3 (S=+1, D=+2, T=+3 ; points cible départagent, hors-cible/0 toléré).',
    [7, 19, 3]
  );
  makeSeqTargetHunt(
    'Arc du Sud-Est (15→2→17)',
    '↘️ 15→2→17',
    'F1 cible 15, F2 cible 2, F3 cible 17 (S=+1, D=+2, T=+3 ; points cible départagent, hors-cible/0 toléré).',
    [15, 2, 17]
  );
  makeSeqTargetHunt(
    'Virage Ouest (12→9→14)',
    '⬅️ 12→9→14',
    'F1 cible 12, F2 cible 9, F3 cible 14 (S=+1, D=+2, T=+3 ; points cible départagent, hors-cible/0 toléré).',
    [12, 9, 14]
  );
  makeTargetHunt(
    'La Diagonale (14•Bulle•10)',
    '↘️ 14•B•10',
    'Marques sur 14, 10 (S=+1, D=+2, T=+3) et Bulle (25=+1, 50=+2) (hors-cible/0 toléré).',
    [14, 10, 25]
  );
  makeTargetHunt(
    'La Bande de 11 (14•11•8)',
    '⬅️ 14•11•8',
    'Marques sur 14, 11 et 8 (S=+1, D=+2, T=+3, hors Bulle, hors-cible/0 toléré).',
    [14, 11, 8]
  );

  // 7D. Contrats Visuels & Formes (8)
  makeConditionContract(
    'Trio Impérial (S•D•T)',
    '👑 1S + 1D + 1T',
    '1 Simple/B25, 1 Double/B50 ET 1 Triple dans n\'importe quel ordre (0 = éliminé). Réussi = égalité (points ignorés).',
    { kind: 'trioSDT' },
    { zeroEliminates: true },
    (darts) => {
      const mults = new Set(darts.map((d) => d.mult));
      const dup = mults.size < darts.length;
      return {
        broken: dup,
        success: darts.length === 3 && mults.size === 3,
        liveTxt: `${mults.has(1) ? 'S✓' : 'S?'} ${mults.has(2) ? 'D✓' : 'D?'} ${mults.has(3) ? 'T✓' : 'T?'}`,
        failTxt: '❌ Anneau répété'
      };
    }
  );
  makeConditionContract(
    'Tout dans le Noir',
    '⬛ 3 Simples Noirs',
    '3 Simples noirs (2,3,7,8,10,12,13,14,18,20 ; D/T, Bulle et 0 éliminent). Réussi = égalité (points ignorés).',
    { kind: 'onlyBlack' },
    { zeroEliminates: true },
    (darts) => {
      const ok = darts.every((d) => getDartColor(d) === 'black');
      return { broken: !ok, success: darts.length === 3 && ok, liveTxt: `${darts.length}/3 noirs`, failTxt: '❌ Pas simple noir' };
    }
  );
  makeConditionContract(
    'Tout dans le Crème',
    '⬜ 3 Simples Crème',
    '3 Simples crème (1,4,5,6,9,11,15,16,17,19 ; D/T, Bulle et 0 éliminent). Réussi = égalité (points ignorés).',
    { kind: 'onlyWhite' },
    { zeroEliminates: true },
    (darts) => {
      const ok = darts.every((d) => getDartColor(d) === 'white');
      return { broken: !ok, success: darts.length === 3 && ok, liveTxt: `${darts.length}/3 crème`, failTxt: '❌ Pas simple crème' };
    }
  );
  makeStepContract(
    'Alternance Noir-Crème-Noir',
    '⬛⬜⬛ N • C • N',
    'F1 Simple noir, F2 Simple crème, F3 Simple noir (D/T et Bulle exclus). 0 toléré (score /3, points ignorés).',
    { kind: 'altBlackWhite' },
    (darts) => {
      const want = ['black', 'white', 'black'];
      return darts.filter((d, i) => getDartColor(d) === want[i]).length;
    }
  );
  makeConditionContract(
    'Quarts Opposés',
    '⤢ Quarts Opposés',
    'Touchez 2 quarts stricts opposés (HD+BG ou HG+BD ; axes 20,6,3,11 et Bulle exclus, 0 toléré). Réussi = égalité (points ignorés).',
    { kind: 'oppQuarters' },
    { zeroEliminates: false },
    (darts) => {
      const hasTR = darts.some((d) => Q_TR_STRICT.has(d.val));
      const hasBL = darts.some((d) => Q_BL_STRICT.has(d.val));
      const hasTL = darts.some((d) => Q_TL_STRICT.has(d.val));
      const hasBR = darts.some((d) => Q_BR_STRICT.has(d.val));
      const ok = (hasTR && hasBL) || (hasTL && hasBR);
      const anyQ = hasTR || hasBL || hasTL || hasBR;
      const broken = darts.length === 2 && !anyQ;
      return { broken, success: darts.length === 3 && ok, liveTxt: ok ? '✅ Opposés !' : `${darts.length}/3`, failTxt: '❌ Pas opposés' };
    }
  );
  makeConditionContract(
    'Visite des 3 Quarts',
    '🧭 3 Quarts Uniques',
    '3 quarts stricts DIFFÉRENTS (axes 20,6,3,11, Bulle et 0 éliminatoires). Réussi = égalité (points ignorés).',
    { kind: 'threeQuarters' },
    { zeroEliminates: true },
    (darts) => {
      const qOf = (v) => (Q_TR_STRICT.has(v) ? 'TR' : (Q_BR_STRICT.has(v) ? 'BR' : (Q_BL_STRICT.has(v) ? 'BL' : (Q_TL_STRICT.has(v) ? 'TL' : null))));
      const qs = darts.map((d) => qOf(d.val));
      const broken = qs.some((q) => !q) || new Set(qs).size < qs.length;
      return { broken, success: darts.length === 3 && !broken, liveTxt: `${new Set(qs.filter(Boolean)).size}/3 quarts`, failTxt: '❌ Axe/quart répété' };
    }
  );
  makeConditionContract(
    '3× Rouge ou 3× Vert',
    '🔴/🟢 Monochrome',
    '3 flèches toutes ROUGES (D/T noirs+B50) OU toutes VERTES (D/T crème+B25). Simples et 0 éliminent. Réussi = égalité.',
    { kind: 'allRedOrGreen' },
    { zeroEliminates: true },
    (darts) => {
      const cols = darts.map((d) => getDartColor(d));
      const bad = cols.some((c) => c !== 'red' && c !== 'green');
      const mixed = new Set(cols).size > 1;
      const colLbl = cols[0] === 'red' ? 'rouge' : (cols[0] === 'green' ? 'vert' : '');
      return { broken: bad || mixed, success: darts.length === 3 && !bad && !mixed, liveTxt: `${darts.length}/3${colLbl ? ' ' + colLbl : ''}`, failTxt: '❌ Couleur cassée' };
    }
  );
  makeConditionContract(
    'Montagne Russe (F1<F2>F3)',
    '⛰️ F1 < F2 > F3',
    'Numéros (1–20 ou Bulle=25) : F2 strictement plus grand que F1 ET F3 (ex: 5→18→3, 0 = éliminé). Réussi = égalité.',
    { kind: 'mountain' },
    { zeroEliminates: true },
    (darts) => {
      const [a, b, c] = darts.map((d) => d.val);
      if (darts.length === 1) return { broken: a >= 25, success: false, liveTxt: `F2 > ${a}`, failTxt: '❌ F1 = Bulle' };
      if (darts.length === 2) return { broken: b <= a || b <= 1, success: false, liveTxt: `F3 < ${b}`, failTxt: '❌ F2 ≤ F1' };
      const ok = b > a && b > c;
      return { broken: !ok, success: ok, failTxt: '❌ Pas un sommet' };
    }
  );

  // 7E. Formes, Chiffres & Concepts Inédits (8)
  makeConditionContract(
    'La Vallée (F1>F2<F3)',
    '🏞️ F1 > F2 < F3',
    'Numéros (1–20 ou Bulle=25) : F2 strictement plus petit que F1 ET F3 (ex: 20→3→15, 0 = éliminé). Réussi = égalité.',
    { kind: 'valley' },
    { zeroEliminates: true },
    (darts) => {
      const [a, b, c] = darts.map((d) => d.val);
      if (darts.length === 1) return { broken: a <= 1, success: false, liveTxt: `F2 < ${a}`, failTxt: '❌ F1 = 1' };
      if (darts.length === 2) return { broken: b >= a || b >= 25, success: false, liveTxt: `F3 > ${b}`, failTxt: '❌ F2 ≥ F1' };
      const ok = b < a && b < c;
      return { broken: !ok, success: ok, failTxt: '❌ Pas un creux' };
    }
  );
  makeConditionContract(
    'Score Pile (25, 50 ou 75)',
    '🎯 25 | 50 | 75',
    'Total final EXACTEMENT égal à 25, 50 ou 75 pts (S/D/T/Bulle OK ; > 75 ou 0 élimine). Réussi = égalité.',
    { kind: 'exactSet' },
    { zeroEliminates: true },
    (darts) => {
      const sum = darts.reduce((s, d) => s + d.pts, 0);
      if (sum > 75) return { broken: true, success: false, failTxt: `💥 ${sum} > 75` };
      if (darts.length === 2 && sum === 75) return { broken: true, success: false, failTxt: '💥 75 atteint (F3 > 0)' };
      const ok = darts.length === 3 && (sum === 25 || sum === 50 || sum === 75);
      return { broken: darts.length === 3 && !ok, success: ok, liveTxt: `${sum} pts (25/50/75)`, failTxt: `❌ ${sum} pts` };
    }
  );
  makeConditionContract(
    'Même Famille de Parts',
    '🥧 Même Part',
    '3 flèches sur des parts noires/rouges OU 3 sur des parts crème/vertes (S/D/T libres, Bulle et 0 éliminent). Réussi = égalité.',
    { kind: 'samePieFamily' },
    { zeroEliminates: true },
    (darts) => {
      if (darts.some((d) => d.val === 25)) return { broken: true, success: false, liveTxt: '❌ Bulle', failTxt: '❌ Bulle refusée' };
      const fams = new Set(darts.map((d) => (BLACK_PIE.has(d.val) ? 'N' : (WHITE_PIE.has(d.val) ? 'C' : '?'))));
      const bad = fams.has('?') || fams.size > 1;
      return { broken: bad, success: darts.length === 3 && !bad, liveTxt: `${darts.length}/3 même part`, failTxt: '❌ Famille mixée' };
    }
  );
  makeFilterScoring(
    'Fin en 5 (Score %10 = 5)',
    'scoring',
    '5️⃣ Finit par 5',
    'Plus gros score total finissant par 5 (15, 25, 45, 75… ; sinon 0 pt, 0 toléré).',
    (d) => d.pts,
    { kind: 'endsWith5' },
    {
      requireFn: (darts) => {
        const s = darts.reduce((acc, d) => acc + d.pts, 0);
        return s > 0 && s % 10 === 5;
      },
      failLabel: '❌ Ne finit pas 5',
      detailFn: (_, t) => (t > 0 && t % 10 === 5 ? '✅ Finit par 5' : `chiffre final : ${t % 10}`),
      perfectFn: (_, t) => t >= 85 && t % 10 === 5
    }
  );
  makeFilterScoring(
    'Fin en 1 (Score %10 = 1)',
    'scoring',
    '1️⃣ Finit par 1',
    'Plus gros score total finissant par 1 (21, 41, 61, 81… ; sinon 0 pt, 0 toléré).',
    (d) => d.pts,
    { kind: 'endsWith1' },
    {
      requireFn: (darts) => {
        const s = darts.reduce((acc, d) => acc + d.pts, 0);
        return s > 0 && s % 10 === 1;
      },
      failLabel: '❌ Ne finit pas 1',
      detailFn: (_, t) => (t > 0 && t % 10 === 1 ? '✅ Finit par 1' : `chiffre final : ${t % 10}`),
      perfectFn: (_, t) => t >= 81 && t % 10 === 1
    }
  );
  makeFilterScoring(
    'Somme des Numéros (S/D/T=×1)',
    'scoring',
    '🔢 Multi = ×1',
    'Les Doubles et Triples NE multiplient pas : S/D/T = valeur du chiffre, B25/B50 = 25 (0 toléré).',
    (d) => d.val,
    { kind: 'sumNoMult' },
    { perfectFn: (_, t) => t >= 60 }
  );
  makeTargetHunt(
    'Mini-Cricket (18•19•20•Bulle)',
    '🎯 18•19•20•B',
    'Max de marques sur 18, 19, 20 (S=+1, D=+2, T=+3) et Bulle (25=+1, 50=+2) (hors-cible/0 toléré).',
    [20, 19, 18, 25]
  );
  makeFilterScoring(
    'Cible Inversée (1=20…20=1)',
    'scoring',
    '🔄 1=20 • 20=1',
    'Chaque numéro 1–20 vaut (21 − num) × S/D/T (T1 = 60 pts !, S20 = 1 pt, Bulle = 0 pt, 0 toléré).',
    (d) => (d.val >= 1 && d.val <= 20 ? (21 - d.val) * d.mult : 0),
    { kind: 'inverted' },
    { perfectFn: (_, t) => t >= 100 }
  );

  // Assignation cohérente de family à chacun des 200 défis
  list.forEach((c) => {
    c.family = inferChallengeFamily(c);
  });

  return list;
}

function inferChallengeFamily(c) {
  const t = c.title || '';
  if (c.category === 'cap' || c.category === 'closest') return 'cap_closest';
  if (/^Chasse au \d+$/.test(t) || t === 'Chasse à la Bulle') return 'hunt_single';
  if (
    t.startsWith('Duo ') && t !== 'Duo Noir & Crème'
    || t.startsWith('Trépied ')
    || t.startsWith('Axe ')
    || t === 'La Croix (20•3•11•6)'
    || t === 'La Diagonale (14•Bulle•10)'
    || t === 'La Bande de 11 (14•11•8)'
    || t === 'Mini-Cricket (18•19•20•Bulle)'
  ) return 'hunt_multi';
  if (
    t.startsWith('Mini-Shanghai')
    || t.startsWith('Compte à Rebours')
    || t.startsWith('Le Coin du Bar')
    || t.startsWith('Le Périscope')
    || t.startsWith('Arc du Sud-Est')
    || t.startsWith('Virage Ouest')
  ) return 'ordered_trio';
  if (
    t === 'Petits Chiffres (1–7)'
    || t === 'Numéros Moyens (8–14)'
    || t === 'Gros Chiffres (15–20)'
    || t === 'Numéros 5 à 15'
    || t === 'Extrêmes (1–5 & 16–20)'
    || t === 'Multiples de 5'
    || t === 'Nombres Premiers'
    || t === 'Carrés Parfaits (1•4•9•16)'
    || t === 'Table de 3 (3..18)'
    || t === 'Table de 4 (4..20)'
    || t === 'Zéro Déchet (Sect. ≥ 10)'
  ) return 'num_filter';
  if (
    t === 'Haut du Cadran'
    || t === 'Bas du Cadran'
    || t === 'Côté Gauche'
    || t === 'Côté Droit'
    || t.startsWith('Quart ')
    || t.startsWith('Bascule ')
    || t === 'Quarts Opposés'
    || t === 'Visite des 3 Quarts'
  ) return 'cardinal';
  if (
    t === 'Simples Noirs'
    || t === 'Simples Crème (Blancs)'
    || t === 'Alarme Rouge'
    || t === 'Full Vert'
    || t === 'Duo Noir & Crème'
    || t === 'Noël (Rouge & Vert)'
    || t === '3 Couleurs Différentes'
    || t === 'Tout dans le Noir'
    || t === 'Tout dans le Crème'
    || t === 'Alternance Noir-Crème-Noir'
    || t === '3× Rouge ou 3× Vert'
    || t === 'Même Famille de Parts'
  ) return 'color';
  if (
    t === 'Suite Croissante'
    || t === 'Suite Décroissante'
    || t === 'Crescendo Points'
    || t.startsWith('Sandwich')
    || t.startsWith('Montagne Russe')
    || t.startsWith('La Vallée')
    || t === 'Escalade 3 Paliers'
    || t === 'Descente 3 Paliers'
  ) return 'suite';
  if (
    t.startsWith('La Paire')
    || t === '3× Même Secteur'
    || t === 'Paire de Points'
    || t === '3 Secteurs Différents'
    || t.startsWith('Le Miroir')
    || t === 'Face-à-Face Opposé'
  ) return 'pair_group';
  if (
    t === 'Deux Voisins sur la Cible'
    || t.startsWith('Trio de Voisins')
    || t.startsWith('Triangle Large')
    || t === '3 Numéros Consécutifs'
    || t === 'Paire de Numéros Consécutifs'
    || t === 'Écart Exact = 10'
    || t.startsWith('Grand Écart')
  ) return 'geo_shape';
  if (
    t.startsWith('Contrat Pairs')
    || t.startsWith('Contrat Impairs')
    || t.startsWith('Alternance Pair-')
    || t.startsWith('Alternance Impair-')
    || t.startsWith('Secteurs Pairs')
    || t.startsWith('Secteurs Impairs')
    || t === 'Total Pair Max'
    || t === 'Total Impair Max'
    || t === 'Multiple de 3 Max'
    || t === 'Multiple de 5 Max'
    || t === 'Multiple de 7 Max'
    || t === 'Multiple de 10 Max'
    || t.startsWith('Fin en 5')
    || t.startsWith('Fin en 1')
    || t.startsWith('Même Parité')
  ) return 'parity_mod';
  if (
    t === 'Doubles Uniquement'
    || t === 'Doubles & Triples'
    || t === 'Chasse aux Doubles'
    || t === 'Chasse aux Triples'
    || t === 'Doubles Pairs Uniquement'
    || t === 'Doubles Impairs Uniquement'
    || t.startsWith('Triples Bas')
    || t.startsWith('Triples Hauts')
    || t === 'Escalier S → D → T'
    || t.startsWith('100 % Simples')
    || t.startsWith('Même Anneau')
    || t.startsWith('Trio Impérial')
    || t.startsWith('Festival Multi')
    || t === 'Combo Double + Triple'
    || t === 'Départ sur Double'
    || t === 'Finish sur Double'
    || t === 'Triple Obligatoire'
    || t === 'Double/Bulle Obligatoire'
  ) return 'ring_rule';
  if (
    t.startsWith('La Bombe')
    || t.startsWith('Plancher 10')
    || t.startsWith('Pénalité Miss')
    || t === 'Sans Triples !'
    || t === 'Sans Doubles !'
    || t === 'Interdit au Rouge'
    || t === 'Interdit au Vert'
    || t.startsWith('Voisins du 20')
    || t.startsWith('Plafond par Flèche')
    || t === 'Mort Subite sur le 1'
    || t.startsWith('Crise de Nerfs')
  ) return 'trap';
  if (
    t.startsWith('Addition Parfaite')
    || t === 'Doubleur (F2 = 2×F1)'
    || t.startsWith('Score Pile')
  ) return 'exact';
  if (
    t.startsWith('Écart Gagnant')
    || t === 'Départ Canon'
    || t === 'Fin en Beauté'
    || t.startsWith('Grand & Petit')
  ) return 'math';
  return 'mult_twist';
}

export const DECATHLON_CHALLENGES = buildChallenges();
const CHALLENGE_BY_ID = new Map(DECATHLON_CHALLENGES.map((c) => [c.id, c]));
const CHALLENGE_BY_TITLE = new Map(DECATHLON_CHALLENGES.map((c) => [c.title, c]));

export function getDecathlonChallengeById(id) {
  return CHALLENGE_BY_ID.get(id) || DECATHLON_CHALLENGES[0];
}

export function getDecathlonChallengeByTitle(title) {
  return CHALLENGE_BY_TITLE.get(title) || null;
}

export function loadRecentDecathlonIds() {
  const list = safeLoad(KEYS.partyRecentIds, []);
  return Array.isArray(list) ? list.filter((id) => typeof id === 'string' && CHALLENGE_BY_ID.has(id)).slice(0, PARTY_RECENT_MAX) : [];
}

export function saveRecentDecathlonIds(newIds) {
  const prev = loadRecentDecathlonIds();
  const seen = new Set();
  const merged = [];
  for (const id of [...(Array.isArray(newIds) ? newIds : []), ...prev]) {
    if (typeof id === 'string' && CHALLENGE_BY_ID.has(id) && !seen.has(id)) {
      seen.add(id);
      merged.push(id);
      if (merged.length >= PARTY_RECENT_MAX) break;
    }
  }
  safeSave(KEYS.partyRecentIds, merged);
  return merged;
}

export function drawDecathlonChallengeIds(count, recentIds = []) {
  const n = Math.max(5, Math.min(10, Number(count || 6)));
  const pool = [...DECATHLON_CHALLENGES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const recentSet = new Set(Array.isArray(recentIds) ? recentIds : []);
  const picked = [];
  const pickedSet = new Set();
  const famCounts = {};
  let huntTotal = 0;

  const isHunt = (f) => f === 'hunt_single' || f === 'hunt_multi';
  const maxHuntPass1 = n >= 9 ? 2 : 1;

  const addPick = (c) => {
    picked.push(c.id);
    pickedSet.add(c.id);
    famCounts[c.family] = (famCounts[c.family] || 0) + 1;
    if (isHunt(c.family)) huntTotal += 1;
  };

  // Passe 1 : hors recentIds, 1 défi max par family, hunts <= 1 (2 max en 9-10 manches)
  for (let i = 0; i < pool.length && picked.length < n; i++) {
    const c = pool[i];
    if (recentSet.has(c.id) || pickedSet.has(c.id)) continue;
    if ((famCounts[c.family] || 0) >= 1) continue;
    if (isHunt(c.family) && huntTotal >= maxHuntPass1) continue;
    addPick(c);
  }

  // Passe 2 : hors recentIds, autorise < 2 par family (cap_closest et hunt_single maintenus à 1 max)
  for (let i = 0; i < pool.length && picked.length < n; i++) {
    const c = pool[i];
    if (recentSet.has(c.id) || pickedSet.has(c.id)) continue;
    const cap = (c.family === 'cap_closest' || c.family === 'hunt_single') ? 1 : 2;
    if ((famCounts[c.family] || 0) >= cap) continue;
    addPick(c);
  }

  // Passe 3 : autorise aussi recentIds avec limite family (< 1 puis < 2)
  for (let i = 0; i < pool.length && picked.length < n; i++) {
    const c = pool[i];
    if (pickedSet.has(c.id)) continue;
    if ((famCounts[c.family] || 0) >= 1) continue;
    addPick(c);
  }
  for (let i = 0; i < pool.length && picked.length < n; i++) {
    const c = pool[i];
    if (pickedSet.has(c.id)) continue;
    const cap = (c.family === 'cap_closest' || c.family === 'hunt_single') ? 1 : 2;
    if ((famCounts[c.family] || 0) >= cap) continue;
    addPick(c);
  }
  for (let i = 0; i < pool.length && picked.length < n; i++) {
    const c = pool[i];
    if (!pickedSet.has(c.id)) addPick(c);
  }
  return picked;
}

export function getDecathlonPlayerStatus(game, p) {
  const ch = getDecathlonChallengeById(game.decathlonChallengeId);
  return ch.evaluate(p.roundDarts || []);
}

export function applyDecathlonDart(game, val, mult, hooks) {
  if (game.players.every((pl) => pl.roundDarts.length === 0)) {
    game.lastDecathlonEvent = null;
  }

  const p = game.players[game.activeIdx];
  const ch = getDecathlonChallengeById(game.decathlonChallengeId);
  const pts = val * mult;
  const isBull = val === 25;
  const label = dartLabel(val, mult);

  p.roundDarts.push({ val, mult, label, pts, isBull });
  p.totalDarts += 1;
  p.totalPoints += pts;
  if (isBull) p.bulls += 1;

  const liveEval = ch.evaluate(p.roundDarts);
  p.roundScore = (liveEval.valid && liveEval.rankValue > 0) ? liveEval.rankValue : 0;

  const allDone = game.players.every((pl) => pl.roundDarts.length >= 3);
  if (allDone) {
    const n = game.players.length;
    const evals = game.players.map((pl, idx) => {
      const ev = ch.evaluate(pl.roundDarts);
      const effectiveRank = ev.valid ? ev.rankValue : -1;
      const visitPts = pl.roundDarts.reduce((s, d) => s + d.pts, 0);
      pl.lastVisit = [...pl.roundDarts];
      if (visitPts > pl.bestVisit) pl.bestVisit = visitPts;
      return { pl, idx, ev, effectiveRank };
    });

    const ranked = [...evals].sort((a, b) => b.effectiveRank - a.effectiveRank);
    let currentRankIdx = 0;
    const roundResults = [];

    for (let i = 0; i < ranked.length; i++) {
      if (i > 0 && ranked[i].effectiveRank < ranked[i - 1].effectiveRank) {
        currentRankIdx = i;
      }
      const item = ranked[i];
      const awarded = item.ev.valid ? Math.max(1, n - currentRankIdx) : 0;
      const isWinner = item.ev.valid && currentRankIdx === 0;
      item.pl.score += awarded;
      if (isWinner) item.pl.legs += 1;
      if (item.ev.valid && item.ev.perfect) item.pl.perfectRounds = (item.pl.perfectRounds || 0) + 1;
      roundResults.push({
        idx: item.idx,
        name: item.pl.name,
        awarded,
        isWinner,
        badgeTxt: item.ev.badgeTxt,
        perfect: !!(item.ev.valid && item.ev.perfect),
        valid: item.ev.valid
      });
    }

    const winners = roundResults.filter((r) => r.isWinner);
    const maxPtsRound = Math.max(...roundResults.map((r) => r.awarded));

    game.lastDecathlonEvent = {
      id: Date.now() + Math.random(),
      roundNumber: game.legNumber,
      challengeId: ch.id,
      challengeTitle: ch.title,
      winners: winners.map((w) => w.name),
      maxAwarded: maxPtsRound,
      results: roundResults
    };

    if (game.legNumber >= game.legsToWin) {
      const sorted = game.players
        .map((pl, idx) => ({ pl, idx }))
        .sort((a, b) =>
          (b.pl.score - a.pl.score)
          || (b.pl.legs - a.pl.legs)
          || ((b.pl.perfectRounds || 0) - (a.pl.perfectRounds || 0))
          || (b.pl.totalPoints - a.pl.totalPoints)
        );
      let finalRank = 1;
      sorted.forEach((item, pos) => {
        if (pos > 0) {
          const prev = sorted[pos - 1].pl;
          const tied = item.pl.score === prev.score
            && item.pl.legs === prev.legs
            && (item.pl.perfectRounds || 0) === (prev.perfectRounds || 0)
            && item.pl.totalPoints === prev.totalPoints;
          if (!tied) finalRank = pos + 1;
        }
        item.pl.rank = finalRank;
      });
      game.finishedOrder = sorted.map((x) => x.idx);
      hooks.onFinishMatch('win');
      return;
    }

    hooks.playSound(winners.length > 0 ? 'ton' : 'bust');

    game.legNumber += 1;
    const poolIds = Array.isArray(game.decathlonPool) ? game.decathlonPool : [];
    game.decathlonChallengeId = poolIds[game.legNumber - 1] || ch.id;
    game.legStarterIdx = (game.legStarterIdx + 1) % game.players.length;
    game.activeIdx = game.legStarterIdx;
    game.players.forEach((pl) => {
      pl.roundDarts = [];
      pl.roundScore = 0;
    });
    return;
  }

  hooks.playSound(liveEval.bust ? 'bust' : (isBull ? 'bull' : (mult > 1 ? 'multi' : 'dart')));

  if (p.roundDarts.length < 3) {
    return;
  }
  const n = game.players.length;
  for (let s = 1; s <= n; s++) {
    const nxt = (game.activeIdx + s) % n;
    if (game.players[nxt].roundDarts.length < 3) {
      game.activeIdx = nxt;
      return;
    }
  }
}
