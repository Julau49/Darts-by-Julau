/* =====================================================================
   MOTEUR DÉCATHLON PARTY (150 ÉPREUVES • 2 À 8 JOUEURS • 5 À 10 MANCHES)
===================================================================== */
import { BOARD_ORDER } from '../constants.js';
import { dartLabel } from './entities.js';

const BOTTOM_SECTORS = new Set([8, 16, 7, 19, 3, 17, 2, 15, 10]);
const TOP_SECTORS = new Set([14, 9, 12, 5, 20, 1, 18, 4, 13]);
const LEFT_SECTORS = new Set([5, 12, 9, 14, 11, 8, 16, 7, 19]);
const RIGHT_SECTORS = new Set([1, 18, 4, 13, 6, 10, 15, 2, 17]);
const Q_TR = new Set([20, 1, 18, 4, 13, 6]);
const Q_TL = new Set([11, 14, 9, 12, 5, 20]);
const Q_BR = new Set([6, 10, 15, 2, 17, 3]);
const Q_BL = new Set([3, 19, 7, 16, 8, 11]);
const PRIMES = new Set([2, 3, 5, 7, 11, 13, 17, 19]);

const POSSIBLE_SINGLE_DART_PTS = new Set([25, 50]);
for (let v = 1; v <= 20; v++) {
  POSSIBLE_SINGLE_DART_PTS.add(v);
  POSSIBLE_SINGLE_DART_PTS.add(v * 2);
  POSSIBLE_SINGLE_DART_PTS.add(v * 3);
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

  // 1. Plafonds "Sans dépasser" (28 épreuves — 0 = éliminatoire)
  [
    21, 25, 27, 30, 33, 35, 36, 40, 42, 45, 48, 50, 54, 55,
    60, 65, 66, 70, 75, 77, 80, 85, 90, 99, 100, 110, 120, 130
  ].forEach((cap) => {
    add({
      title: `${cap} sans dépasser`,
      category: 'cap',
      zeroEliminates: true,
      badge: `🎯 Max ${cap}`,
      ruleShort: `Approchez ${cap} pts en 3 flèches sans dépasser ni faire 0 (> ${cap} ou 0 = éliminé).`,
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

  // 2. Proximité libre "Plus proche de X" (22 épreuves — 0 = éliminatoire)
  [
    15, 18, 24, 29, 32, 36, 41, 45, 48, 52, 57,
    61, 64, 68, 74, 79, 81, 88, 92, 95, 105, 115
  ].forEach((target) => {
    add({
      title: `Plus proche de ${target}`,
      category: 'closest',
      zeroEliminates: true,
      badge: `⚖️ Cible ${target}`,
      ruleShort: `Cumulez 3 flèches pour finir au plus près de ${target} pts sans faire 0 (0 = éliminé).`,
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
    'Chaque flèche sur un secteur pair (2 à 20, S/D/T) rapporte +1 (hors 0 et Bulle).',
    { kind: 'pool', vals: [20, 18, 16, 14, 12] },
    (darts) => darts.filter((d) => d.val >= 2 && d.val <= 20 && d.val % 2 === 0).length
  );
  makeStepContract(
    'Contrat Impairs (3 fl.)',
    '⚖️ Impairs /3',
    'Chaque flèche sur un secteur impair (1 à 19, S/D/T) rapporte +1 (hors 0 et Bulle).',
    { kind: 'pool', vals: [19, 17, 15, 13, 11] },
    (darts) => darts.filter((d) => d.val >= 1 && d.val <= 19 && d.val % 2 === 1).length
  );
  makeStepContract(
    'Alternance Pair-Impair-Pair',
    '⚖️ P • I • P',
    'F1 secteur Pair, F2 Impair, F3 Pair (1 à 20, S/D/T). Chaque flèche juste compte (1/3 à 3/3) !',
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
    'F1 secteur Impair, F2 Pair, F3 Impair (1 à 20, S/D/T). Chaque flèche juste compte (1/3 à 3/3) !',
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
    'F1 dans 1–7, F2 dans 8–14, F3 dans 15–20 (S/D/T). Chaque flèche juste compte !',
    { kind: 'sequence', stepVals: [5, 11, 20] },
    (darts) => {
      const check = [(v) => v >= 1 && v <= 7, (v) => v >= 8 && v <= 14, (v) => v >= 15 && v <= 20];
      return darts.filter((d, i) => check[i](d.val)).length;
    }
  );
  makeStepContract(
    'Descente 3 Paliers',
    '🪂 15–20 / 8–14 / 1–7',
    'F1 dans 15–20, F2 dans 8–14, F3 dans 1–7 (S/D/T). Chaque flèche juste compte !',
    { kind: 'sequence', stepVals: [20, 11, 5] },
    (darts) => {
      const check = [(v) => v >= 15 && v <= 20, (v) => v >= 8 && v <= 14, (v) => v >= 1 && v <= 7];
      return darts.filter((d, i) => check[i](d.val)).length;
    }
  );
  makeStepContract(
    'Escalier S → D → T',
    '📶 ×1 → ×2 → ×3',
    'F1 Simple (ou B25), F2 Double (ou B50), F3 Triple. Chaque flèche juste compte (1/3 à 3/3) !',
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

  // 3B. Contrats stricts / combinaisons (19 épreuves)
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
    'Touchez un secteur de 10 à 20 ou la Bulle (S/D/T) sur chaque flèche (1–9 ou 0 = éliminé).',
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
    'Secteurs strictement croissants F1 < F2 < F3 (1–20 ou Bulle=25, S/D/T libres, 0 = éliminé).',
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
    'Secteurs strictement décroissants F1 > F2 > F3 (1–20 ou Bulle=25, S/D/T libres, 0 = éliminé).',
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
    'Points strictement croissants à chaque flèche (ex: 10 → 20 → 40, 0 = éliminé).',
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
    'Decrescendo Points',
    '📉 Pts F1 > F2 > F3',
    'Points strictement décroissants à chaque flèche (ex: 60 → 20 → 5, 0 = éliminé).',
    { kind: 'sequence', stepVals: [20, 15, 5], stepMults: [3, 1, 1] },
    { zeroEliminates: true },
    (darts) => {
      let broken = false;
      for (let i = 1; i < darts.length; i++) if (darts[i].pts >= darts[i - 1].pts) broken = true;
      if (darts[0] && darts[0].pts <= 2) broken = true;
      if (darts.length >= 2 && darts[1].pts <= 1) broken = true;
      return {
        broken,
        success: darts.length === 3 && !broken,
        liveTxt: darts.length ? `< ${darts[darts.length - 1].pts} pts` : '0/3',
        failTxt: '❌ Pas décroissant'
      };
    }
  );
  makeConditionContract(
    '3 Secteurs Différents',
    '🔀 3 Uniques',
    'Touchez 3 secteurs distincts (Bulle 25/50 = même secteur, S/D/T libres, 0 = éliminé).',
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
    'La 1re et la 3e flèche doivent toucher le même secteur non nul (F2 libre).',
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
    'Le numéro de F2 doit être strictement entre F1 et F3 (croissant ou décroissant, 1–20 ou Bulle=25, 0 = éliminé).',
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
    'Les points de F3 doivent égaler exactement F1 + F2 (ex: 10 + 10 = 20, 0 = éliminé).',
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
    'La 3e flèche doit rapporter strictement plus de points que F1 et F2 (0 = éliminé).',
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
    'La 1re flèche doit rapporter strictement plus de points que F2 et F3 (0 = éliminé).',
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
    'Touchez au moins 2 Doubles, Triples ou Bulles 50 sur vos 3 flèches (0 non éliminatoire).',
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
    'Touchez au moins 1 Double (ou B50) ET 1 Triple dans la volée (0 non éliminatoire).',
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
    'Touchez au moins 2× le même secteur non nul (S/D/T libres, Bulle 25/50 = même secteur, 0 toléré).',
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
    '2 Consécutives Identiques',
    '🔗 F1=F2 ou F2=F3',
    'Touchez le même secteur non nul 2 fois de suite (F1=F2 ou F2=F3, 0 non éliminatoire).',
    { kind: 'target', vals: [20], mult: 1 },
    { zeroEliminates: false },
    (darts) => {
      const pair12 = darts.length >= 2 && darts[0].val > 0 && darts[0].val === darts[1].val;
      const pair23 = darts.length === 3 && darts[1].val > 0 && darts[1].val === darts[2].val;
      const impossible = darts.length === 2 && !pair12 && darts[1].val === 0;
      return { broken: impossible, success: darts.length === 3 && (pair12 || pair23), liveTxt: pair12 ? '✅ Paire !' : 'À suivre…', failTxt: '❌ Pas de doublon suivi' };
    }
  );
  makeConditionContract(
    'Face-à-Face Opposé',
    '⚡ Secteurs Opposés',
    'Touchez 2 secteurs face à face sur le cadran (ex: 20 & 3, 6 & 11, 0 non éliminatoire).',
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
    'Touchez 3 fois le même secteur sans faire 0 — S, D ou T libres, Bulle 25/50 = même secteur.',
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
    'Obtenez un écart ≥ 15 entre vos chiffres (secteurs 1–20 uniquement, Bulle refusée, 0 = éliminé).',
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
      `Marquez un maximum de touches sur le ${n} (S=+1, D=+2, T=+3).`,
      [n]
    );
  }

  [
    [20, 19], [18, 16], [17, 15], [14, 12], [13, 10],
    [11, 8], [9, 7], [20, 25], [19, 25]
  ].forEach(([a, b]) => {
    const lblB = b === 25 ? 'Bulle' : String(b);
    const duoDesc = b === 25
      ? `Cumulez les marques sur ${a} (S=+1, D=+2, T=+3) et Bulle (25=+1, 50=+2) ; points cible départagent.`
      : `Cumulez les marques sur ${a} et ${lblB} (S=+1, D=+2, T=+3 ; points cible départagent).`;
    makeTargetHunt(
      `Duo ${a} & ${lblB}`,
      `🎯 ${a} + ${lblB}`,
      duoDesc,
      [a, b]
    );
  });

  makeTargetHunt(
    'Sniper de la Bulle',
    '🎯 Bulles',
    'Touchez la Bulle un maximum de fois (25 = +1 marque, 50 = +2 marques).',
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
      `Cumulez les marques dans ${tr.name} (S=+1, D=+2, T=+3 ; points cible départagent).`,
      tr.sides
    );
  });

  // 5. Zones & Multiplicateurs de points (39 épreuves — 0 n'élimine pas sauf Golf)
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
    'Simples Uniquement',
    'scoring',
    '🎯 Simples ×1',
    'Seuls les Simples (et Bulle 25) comptent : Double ou Triple = 0 pt.',
    (d) => (d.mult === 1 && d.val > 0 ? d.pts : 0),
    { kind: 'pool', vals: [20, 19, 18], mult: 1 },
    { perfectFn: (_, t) => t >= 57 }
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
    'Seuls les secteurs du bas (8, 16, 7, 19, 3, 17, 2, 15, 10) marquent des points.',
    (d) => (BOTTOM_SECTORS.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [19, 17, 16], mult: 3 },
    { perfectFn: (_, t) => t >= 90 }
  );
  makeFilterScoring(
    'Haut du Cadran',
    'zone',
    '⬆️ Haut Cible',
    'Seuls les secteurs du haut (14, 9, 12, 5, 20, 1, 18, 4, 13) marquent des points.',
    (d) => (TOP_SECTORS.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [20, 18], mult: 3 },
    { perfectFn: (_, t) => t >= 95 }
  );
  makeFilterScoring(
    'Côté Gauche',
    'zone',
    '⬅️ Gauche',
    'Seule la moitié gauche (5, 12, 9, 14, 11, 8, 16, 7, 19) rapporte des points.',
    (d) => (LEFT_SECTORS.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [19, 16, 14], mult: 3 }
  );
  makeFilterScoring(
    'Côté Droit',
    'zone',
    '➡️ Droite',
    'Seule la moitié droite (1, 18, 4, 13, 6, 10, 15, 2, 17) rapporte des points.',
    (d) => (RIGHT_SECTORS.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [18, 17, 15], mult: 3 }
  );
  makeFilterScoring(
    'Quart Haut-Droit',
    'zone',
    '↗️ Haut-Droit',
    'Seuls les secteurs 20, 1, 18, 4, 13 et 6 marquent des points.',
    (d) => (Q_TR.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [20, 18, 13], mult: 3 }
  );
  makeFilterScoring(
    'Quart Haut-Gauche',
    'zone',
    '↖️ Haut-Gauche',
    'Seuls les secteurs 11, 14, 9, 12, 5 et 20 marquent des points.',
    (d) => (Q_TL.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [20, 14, 12], mult: 3 }
  );
  makeFilterScoring(
    'Quart Bas-Droit',
    'zone',
    '↘️ Bas-Droit',
    'Seuls les secteurs 6, 10, 15, 2, 17 et 3 marquent des points.',
    (d) => (Q_BR.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [17, 15, 10], mult: 3 },
    { perfectFn: (_, t) => t >= 85 }
  );
  makeFilterScoring(
    'Quart Bas-Gauche',
    'zone',
    '↙️ Bas-Gauche',
    'Seuls les secteurs 3, 19, 7, 16, 8 et 11 marquent des points.',
    (d) => (Q_BL.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [19, 16, 11], mult: 3 },
    { perfectFn: (_, t) => t >= 90 }
  );
  makeFilterScoring(
    'Petits Chiffres (1–7)',
    'zone',
    '🔢 Secteurs 1–7',
    'Seuls les chiffres de 1 à 7 marquent des points (hors-zone = 0 pt).',
    (d) => (d.val >= 1 && d.val <= 7 ? d.pts : 0),
    { kind: 'pool', vals: [7, 6, 5], mult: 3 },
    { perfectFn: (_, t) => t >= 42 }
  );
  makeFilterScoring(
    'Secteurs Moyens (8–14)',
    'zone',
    '🔢 Secteurs 8–14',
    'Seuls les chiffres de 8 à 14 marquent des points (hors-zone = 0 pt).',
    (d) => (d.val >= 8 && d.val <= 14 ? d.pts : 0),
    { kind: 'pool', vals: [14, 13, 12], mult: 3 },
    { perfectFn: (_, t) => t >= 75 }
  );
  makeFilterScoring(
    'Gros Chiffres (15–20)',
    'zone',
    '🔢 Secteurs 15–20',
    'Seuls les secteurs 15 à 20 marquent des points (hors-zone = 0 pt).',
    (d) => (d.val >= 15 && d.val <= 20 ? d.pts : 0),
    { kind: 'pool', vals: [20, 19, 18], mult: 3 },
    { perfectFn: (_, t) => t >= 100 }
  );
  makeFilterScoring(
    'Zone 1 à 10',
    'zone',
    '🔢 Secteurs 1–10',
    'Seuls les secteurs de 1 à 10 marquent des points (hors-zone = 0 pt).',
    (d) => (d.val >= 1 && d.val <= 10 ? d.pts : 0),
    { kind: 'pool', vals: [10, 9, 8], mult: 3 },
    { perfectFn: (_, t) => t >= 60 }
  );
  makeFilterScoring(
    'Zone 11 à 20',
    'zone',
    '🔢 Secteurs 11–20',
    'Seuls les secteurs de 11 à 20 marquent des points (hors-zone = 0 pt).',
    (d) => (d.val >= 11 && d.val <= 20 ? d.pts : 0),
    { kind: 'pool', vals: [20, 19, 18], mult: 3 }
  );
  makeFilterScoring(
    'Zone Centrale 5–15',
    'zone',
    '🔢 Secteurs 5–15',
    'Seuls les secteurs de 5 à 15 rapportent des points (hors-zone = 0 pt).',
    (d) => (d.val >= 5 && d.val <= 15 ? d.pts : 0),
    { kind: 'pool', vals: [15, 14, 13], mult: 3 },
    { perfectFn: (_, t) => t >= 85 }
  );
  makeFilterScoring(
    'Extrêmes (1–5 & 16–20)',
    'zone',
    '↔️ Extrêmes',
    'Seuls les chiffres de 1 à 5 et de 16 à 20 marquent des points.',
    (d) => ((d.val >= 1 && d.val <= 5) || (d.val >= 16 && d.val <= 20) ? d.pts : 0),
    { kind: 'pool', vals: [20, 19, 18], mult: 3 }
  );
  makeFilterScoring(
    'Multiples de 5',
    'zone',
    '✋ 5•10•15•20',
    'Seuls les secteurs 5, 10, 15 et 20 rapportent des points (D/T comptent).',
    (d) => (d.val >= 5 && d.val <= 20 && d.val % 5 === 0 ? d.pts : 0),
    { kind: 'pool', vals: [20, 15, 10], mult: 3 }
  );
  makeFilterScoring(
    'Nombres Premiers',
    'zone',
    '🔢 2•3•5•7•11•13•17•19',
    'Seuls les nombres premiers (2, 3, 5, 7, 11, 13, 17, 19) rapportent des points.',
    (d) => (PRIMES.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [19, 17, 13], mult: 3 }
  );
  makeFilterScoring(
    'Petits Impairs (1–11)',
    'zone',
    '🎲 1•3•5•7•9•11',
    'Seuls les chiffres impairs de 1 à 11 rapportent des points.',
    (d) => (d.val >= 1 && d.val <= 11 && d.val % 2 === 1 ? d.pts : 0),
    { kind: 'pool', vals: [11, 9, 7], mult: 3 },
    { perfectFn: (_, t) => t >= 55 }
  );
  makeFilterScoring(
    'Secteurs Pairs (Score)',
    'zone',
    '🎲 Sect. Pairs',
    'Seuls les secteurs pairs (2 à 20, S/D/T) marquent des points (hors Bulle).',
    (d) => (d.val >= 2 && d.val <= 20 && d.val % 2 === 0 ? d.pts : 0),
    { kind: 'pool', vals: [20, 18, 16], mult: 3 }
  );
  makeFilterScoring(
    'Secteurs Impairs (Score)',
    'zone',
    '🎲 Sect. Impairs',
    'Seuls les secteurs impairs (1 à 19, S/D/T) marquent des points (hors Bulle).',
    (d) => (d.val >= 1 && d.val <= 19 && d.val % 2 === 1 ? d.pts : 0),
    { kind: 'pool', vals: [19, 17, 15], mult: 3 }
  );
  makeFilterScoring(
    'Doubles Pairs Uniquement',
    'zone',
    '💎 D2..D20',
    'Seuls les Doubles de chiffres pairs (D2 à D20) marquent des points.',
    (d) => (d.mult === 2 && d.val >= 2 && d.val <= 20 && d.val % 2 === 0 ? d.pts : 0),
    { kind: 'target', vals: [20, 18, 16], mult: 2 },
    { perfectFn: (darts, t) => t >= 60 || darts.filter((d) => d.mult === 2 && d.val >= 2 && d.val <= 20 && d.val % 2 === 0).length >= 2 }
  );
  makeFilterScoring(
    'Doubles Impairs Uniquement',
    'zone',
    '💎 D1..D19',
    'Seuls les Doubles de chiffres impairs (D1 à D19) marquent des points.',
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
    'Touchez au moins une Bulle (25 ou 50) : le meilleur score total l\'emporte.',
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

  return list;
}

export const DECATHLON_CHALLENGES = buildChallenges();
const CHALLENGE_BY_ID = new Map(DECATHLON_CHALLENGES.map((c) => [c.id, c]));

export function getDecathlonChallengeById(id) {
  return CHALLENGE_BY_ID.get(id) || DECATHLON_CHALLENGES[0];
}

export function drawDecathlonChallengeIds(count) {
  const n = Math.max(5, Math.min(10, Number(count || 6)));
  const pool = [...DECATHLON_CHALLENGES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picked = [];
  const catCounts = {};
  const maxPerCat = Math.ceil(n / 3);

  for (let i = 0; i < pool.length && picked.length < n; i++) {
    const c = pool[i];
    if ((catCounts[c.category] || 0) < maxPerCat) {
      picked.push(c.id);
      catCounts[c.category] = (catCounts[c.category] || 0) + 1;
    }
  }
  for (let i = 0; i < pool.length && picked.length < n; i++) {
    if (!picked.includes(pool[i].id)) picked.push(pool[i].id);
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
