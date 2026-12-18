/* =====================================================================
   MOTEUR DÉCATHLON PARTY (100 ÉPREUVES • 2 À 8 JOUEURS • 5 À 10 MANCHES)
===================================================================== */
import { dartLabel } from './entities.js';

const BOTTOM_SECTORS = new Set([3, 19, 7, 16, 8, 2, 17, 15]);
const TOP_SECTORS = new Set([5, 20, 1, 18, 4, 12, 9]);
const LEFT_SECTORS = new Set([5, 12, 9, 14, 11, 8, 16, 7]);
const RIGHT_SECTORS = new Set([1, 18, 4, 13, 6, 10, 15, 2]);

function buildChallenges() {
  const list = [];
  let seq = 1;
  const add = (def) => {
    list.push({ id: `d${seq++}`, ...def });
  };

  // 1. Plafonds "Sans dépasser" (20 épreuves)
  [25, 30, 33, 35, 40, 42, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 99, 100, 110, 120].forEach((cap) => {
    add({
      title: `${cap} sans dépasser`,
      category: 'cap',
      badge: `🎯 Max ${cap}`,
      ruleShort: `Approchez ${cap} pts en 3 flèches sans jamais dépasser (> ${cap} = Bust 0 pt).`,
      botHint: { kind: 'cap', target: cap },
      evaluate(darts) {
        const sum = darts.reduce((s, d) => s + d.pts, 0);
        const bust = sum > cap;
        const done = darts.length >= 3;
        const failed = bust || (done && sum === 0);
        return {
          valid: !failed,
          bust,
          rankValue: failed ? -1 : sum,
          perfect: !bust && sum === cap,
          badgeTxt: bust
            ? `💥 BUST (${sum})`
            : (sum === cap ? `🎯 PILE ${cap} !` : `${sum}/${cap}`),
          detailTxt: bust ? `${sum} > ${cap}` : `reste ${cap - sum}`
        };
      }
    });
  });

  // 2. Proximité libre "Plus proche de X" (15 épreuves)
  [18, 24, 32, 36, 41, 48, 52, 57, 64, 68, 74, 81, 88, 95, 105].forEach((target) => {
    add({
      title: `Plus proche de ${target}`,
      category: 'closest',
      badge: `⚖️ Cible ${target}`,
      ruleShort: `Terminez le plus près possible de ${target} pts (dessus ou dessous autorisé).`,
      botHint: { kind: 'closest', target },
      evaluate(darts) {
        const sum = darts.reduce((s, d) => s + d.pts, 0);
        const diff = Math.abs(sum - target);
        const done = darts.length >= 3;
        const failed = done && darts.every((d) => d.val === 0);
        return {
          valid: !failed,
          bust: false,
          rankValue: failed ? -1 : (10000 - diff * 10 + (sum <= target ? 1 : 0)),
          perfect: diff === 0,
          badgeTxt: diff === 0 ? `🎯 PILE ${target} !` : `${sum} pts (±${diff})`,
          detailTxt: `cible ${target}`
        };
      }
    });
  });

  // 3. Contrats de volée (20 épreuves — multi-gagnants possibles en 3/3)
  const makeDartCheckContract = (title, badge, ruleShort, fn, botHint) => {
    add({
      title,
      category: 'contract',
      badge,
      ruleShort,
      botHint,
      evaluate(darts) {
        const okCount = darts.filter(fn).length;
        const done = darts.length >= 3;
        const success = done && okCount === 3;
        const failed = done && okCount === 0;
        const pts = darts.reduce((s, d) => s + d.pts, 0);
        return {
          valid: !failed,
          bust: done && okCount < 3,
          rankValue: failed ? -1 : (okCount === 3 ? 3000 : okCount * 1000 + pts),
          perfect: success,
          badgeTxt: done ? (success ? '✅ Réussi (3/3)' : `⚠️ ${okCount}/3`) : `${okCount}/${darts.length} OK`,
          detailTxt: success ? `${pts} pts` : 'contrat'
        };
      }
    });
  };

  makeDartCheckContract(
    'Uniquement Pairs',
    '⚖️ Contrat Pairs',
    'Touchez uniquement des chiffres pairs (2 à 20, hors 0 et Bulle) sur les 3 flèches.',
    (d) => d.val >= 2 && d.val <= 20 && d.val % 2 === 0,
    { kind: 'pool', vals: [20, 18, 16, 14, 12] }
  );
  makeDartCheckContract(
    'Uniquement Impairs',
    '⚖️ Contrat Impairs',
    'Touchez uniquement des chiffres impairs (1 à 19, hors 0 et Bulle) sur les 3 flèches.',
    (d) => d.val >= 1 && d.val <= 19 && d.val % 2 === 1,
    { kind: 'pool', vals: [19, 17, 15, 13, 11] }
  );
  makeDartCheckContract(
    'Gros Chiffres (15–20)',
    '⚖️ Contrat 15–20',
    'Restez dans les secteurs 15 à 20 sur vos 3 flèches.',
    (d) => d.val >= 15 && d.val <= 20,
    { kind: 'pool', vals: [20, 19, 18, 17, 16, 15] }
  );
  makeDartCheckContract(
    'Secteurs Moyens (8–14)',
    '⚖️ Contrat 8–14',
    'Touchez uniquement les chiffres de 8 à 14 sur vos 3 flèches.',
    (d) => d.val >= 8 && d.val <= 14,
    { kind: 'pool', vals: [11, 14, 9, 12, 10] }
  );
  makeDartCheckContract(
    'Petits Chiffres (1–7)',
    '⚖️ Contrat 1–7',
    'Touchez uniquement les petits chiffres de 1 à 7 sur vos 3 flèches.',
    (d) => d.val >= 1 && d.val <= 7,
    { kind: 'pool', vals: [5, 4, 3, 6, 2] }
  );
  makeDartCheckContract(
    'Zéro Déchet (≥ 10)',
    '⚖️ Contrat 10+',
    'Aucune flèche ratée ni sous 10 : touchez 10 à 20 ou la Bulle à chaque lancer.',
    (d) => d.val >= 10,
    { kind: 'pool', vals: [20, 19, 18, 17, 16] }
  );

  const makeSequenceContract = (title, badge, ruleShort, botHint, evalSeqFn) => {
    add({
      title,
      category: 'contract',
      badge,
      ruleShort,
      botHint,
      evaluate(darts) {
        const res = evalSeqFn(darts);
        const done = darts.length >= 3;
        const failed = done && res.okCount === 0;
        const pts = darts.reduce((s, d) => s + d.pts, 0);
        return {
          valid: !failed,
          bust: done && !res.success,
          rankValue: failed ? -1 : (res.success ? 3000 : res.okCount * 1000 + pts),
          perfect: done && res.success,
          badgeTxt: done
            ? (res.success ? '✅ Réussi !' : `⚠️ ${res.okCount}/3`)
            : res.liveTxt,
          detailTxt: res.detail || ''
        };
      }
    });
  };

  makeSequenceContract(
    'Suite Croissante',
    '📈 F1 < F2 < F3',
    'Chaque flèche doit toucher un numéro strictement supérieur au précédent (hors 0).',
    { kind: 'sequence', stepVals: [5, 12, 20] },
    (darts) => {
      let ok = 0;
      for (let i = 0; i < darts.length; i++) {
        if (darts[i].val > 0 && (i === 0 || darts[i].val > darts[i - 1].val)) ok++;
      }
      const success = darts.length === 3 && darts[0].val > 0 && darts[0].val < darts[1].val && darts[1].val < darts[2].val;
      return { okCount: ok, success, liveTxt: `${ok}/${darts.length}` };
    }
  );
  makeSequenceContract(
    'Suite Décroissante',
    '📉 F1 > F2 > F3',
    'Chaque flèche doit toucher un numéro strictement inférieur au précédent (hors 0).',
    { kind: 'sequence', stepVals: [20, 12, 5] },
    (darts) => {
      let ok = 0;
      for (let i = 0; i < darts.length; i++) {
        if (darts[i].val > 0 && (i === 0 || darts[i].val < darts[i - 1].val)) ok++;
      }
      const success = darts.length === 3 && darts[2].val > 0 && darts[0].val > darts[1].val && darts[1].val > darts[2].val;
      return { okCount: ok, success, liveTxt: `${ok}/${darts.length}` };
    }
  );
  makeSequenceContract(
    '3 Secteurs Différents',
    '🔀 3 Uniques',
    'Touchez 3 numéros distincts dans la cible (aucun 0).',
    { kind: 'distinct', vals: [20, 19, 18] },
    (darts) => {
      const vals = darts.filter((d) => d.val > 0).map((d) => d.val);
      const uniq = new Set(vals).size;
      const success = darts.length === 3 && vals.length === 3 && uniq === 3;
      return { okCount: uniq, success, liveTxt: `${uniq} distincts` };
    }
  );
  makeSequenceContract(
    'Alternance Pair-Impair-Pair',
    '⚖️ P • I • P',
    'F1 Pair, F2 Impair, F3 Pair (chiffres de 1 à 20).',
    { kind: 'sequence', stepVals: [20, 19, 18] },
    (darts) => {
      const want = [0, 1, 0];
      let ok = 0;
      darts.forEach((d, i) => {
        if (d.val >= 1 && d.val <= 20 && (d.val % 2) === want[i]) ok++;
      });
      return { okCount: ok, success: darts.length === 3 && ok === 3, liveTxt: `${ok}/3 OK` };
    }
  );
  makeSequenceContract(
    'Alternance Impair-Pair-Impair',
    '⚖️ I • P • I',
    'F1 Impair, F2 Pair, F3 Impair (chiffres de 1 à 20).',
    { kind: 'sequence', stepVals: [19, 20, 17] },
    (darts) => {
      const want = [1, 0, 1];
      let ok = 0;
      darts.forEach((d, i) => {
        if (d.val >= 1 && d.val <= 20 && (d.val % 2) === want[i]) ok++;
      });
      return { okCount: ok, success: darts.length === 3 && ok === 3, liveTxt: `${ok}/3 OK` };
    }
  );
  makeSequenceContract(
    'Le Miroir (F1 = F3)',
    '🪞 Miroir',
    'La 1re et la 3e flèche doivent toucher le même chiffre (1 à 20).',
    { kind: 'mirror' },
    (darts) => {
      if (darts.length < 3) {
        const v0 = darts[0] && darts[0].val >= 1 && darts[0].val <= 20 ? darts[0].val : '?';
        return { okCount: v0 === '?' ? 0 : 1, success: false, liveTxt: `Cible F3 : ${v0}` };
      }
      const ok1 = darts[0].val >= 1 && darts[0].val <= 20;
      const ok2 = darts[1].val > 0;
      const match = ok1 && darts[2].val === darts[0].val;
      const okCount = match ? 3 : ((ok1 ? 1 : 0) + (ok2 ? 1 : 0));
      return { okCount, success: match, liveTxt: match ? '✅ Miroir !' : 'Manqué' };
    }
  );
  makeSequenceContract(
    'Escalade 1–2–3',
    '🪜 1–7 / 8–14 / 15–20',
    'F1 dans 1–7, F2 dans 8–14, F3 dans 15–20.',
    { kind: 'sequence', stepVals: [5, 11, 20] },
    (darts) => {
      const check = [
        (v) => v >= 1 && v <= 7,
        (v) => v >= 8 && v <= 14,
        (v) => v >= 15 && v <= 20
      ];
      let ok = 0;
      darts.forEach((d, i) => { if (check[i](d.val)) ok++; });
      return { okCount: ok, success: darts.length === 3 && ok === 3, liveTxt: `${ok}/3 OK` };
    }
  );
  makeSequenceContract(
    'Descente 3–2–1',
    '🪂 15–20 / 8–14 / 1–7',
    'F1 dans 15–20, F2 dans 8–14, F3 dans 1–7.',
    { kind: 'sequence', stepVals: [20, 11, 5] },
    (darts) => {
      const check = [
        (v) => v >= 15 && v <= 20,
        (v) => v >= 8 && v <= 14,
        (v) => v >= 1 && v <= 7
      ];
      let ok = 0;
      darts.forEach((d, i) => { if (check[i](d.val)) ok++; });
      return { okCount: ok, success: darts.length === 3 && ok === 3, liveTxt: `${ok}/3 OK` };
    }
  );
  makeSequenceContract(
    'Fin en Beauté',
    '🎆 F3 Record',
    'La 3e flèche doit rapporter strictement plus de points que F1 et F2.',
    { kind: 'sequence', stepVals: [10, 12, 20], stepMults: [1, 1, 3] },
    (darts) => {
      if (darts.length < 3) {
        const best = darts.length ? Math.max(...darts.map((d) => d.pts)) : 0;
        return { okCount: best > 0 ? 1 : 0, success: false, liveTxt: `À battre : > ${best}` };
      }
      const win = darts[2].pts > darts[0].pts && darts[2].pts > darts[1].pts;
      const nonZero = darts.filter((d) => d.pts > 0).length;
      return { okCount: win ? 3 : Math.min(2, nonZero), success: win, liveTxt: '' };
    }
  );
  makeSequenceContract(
    'Départ Canon',
    '🚀 F1 Record',
    'La 1re flèche doit rapporter strictement plus de points que F2 et F3.',
    { kind: 'sequence', stepVals: [20, 10, 10], stepMults: [3, 1, 1] },
    (darts) => {
      if (darts.length < 3) {
        const f1 = darts[0] ? darts[0].pts : 0;
        return { okCount: f1 > 0 ? 1 : 0, success: false, liveTxt: `F1 = ${f1} pts` };
      }
      const win = darts[0].pts > darts[1].pts && darts[0].pts > darts[2].pts;
      return { okCount: win ? 3 : (darts[0].pts > 0 ? 1 : 0), success: win, liveTxt: '' };
    }
  );
  makeSequenceContract(
    'Festival Bonus (2 D/T)',
    '💎 2× Multi',
    'Touchez au moins 2 Doubles, Triples ou Bulles 50 sur vos 3 flèches.',
    { kind: 'maxScore', mult: 3 },
    (darts) => {
      const cnt = darts.filter((d) => d.mult >= 2).length;
      const okCount = Math.min(3, cnt + (cnt >= 2 ? 1 : 0));
      return { okCount, success: darts.length === 3 && cnt >= 2, liveTxt: `${cnt}/2 multi` };
    }
  );
  makeSequenceContract(
    'Double-Paire (2× Même)',
    '👯 Paire',
    'Touchez au moins 2 fois le même chiffre (1 à 20) dans la volée.',
    { kind: 'target', vals: [20], mult: 1 },
    (darts) => {
      const counts = {};
      darts.filter((d) => d.val >= 1 && d.val <= 20).forEach((d) => {
        counts[d.val] = (counts[d.val] || 0) + 1;
      });
      const best = Math.max(0, ...Object.values(counts));
      const win = darts.length === 3 && best >= 2;
      return { okCount: win ? 3 : best, success: win, liveTxt: `${best}/2 mêmes` };
    }
  );
  makeSequenceContract(
    'Triplé Exact (3× Même)',
    '🎯 Hat-Trick',
    'Touchez 3 fois le même chiffre (1 à 20) — Simple, Double ou Triple.',
    { kind: 'target', vals: [20], mult: 1 },
    (darts) => {
      const counts = {};
      darts.filter((d) => d.val >= 1 && d.val <= 20).forEach((d) => {
        counts[d.val] = (counts[d.val] || 0) + 1;
      });
      const best = Math.max(0, ...Object.values(counts));
      return { okCount: best, success: darts.length === 3 && best === 3, liveTxt: `${best}/3 mêmes` };
    }
  );
  makeSequenceContract(
    'Grand Écart (≥ 15)',
    '↔️ Écart ≥ 15',
    'Sans rater la cible, obtenez un écart d\'au moins 15 entre votre plus petit et plus grand chiffre (1–20).',
    { kind: 'sequence', stepVals: [20, 2, 19] },
    (darts) => {
      const vals = darts.filter((d) => d.val >= 1 && d.val <= 20).map((d) => d.val);
      if (vals.length === 0) return { okCount: 0, success: false, liveTxt: '0/3' };
      const span = Math.max(...vals) - Math.min(...vals);
      const allIn = darts.length === 3 && vals.length === 3;
      const win = allIn && span >= 15;
      return {
        okCount: win ? 3 : (span >= 15 ? 2 : (vals.length > 0 ? 1 : 0)),
        success: win,
        liveTxt: `Écart ${span}/15`
      };
    }
  );

  // 4. Chasse aux cibles dédiées (25 épreuves : 12 simples + 9 duos + 1 bulle + 3 trépieds)
  const makeTargetHunt = (title, badge, ruleShort, targets, bullOnly = false) => {
    const tSet = new Set(targets);
    add({
      title,
      category: 'target',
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
          bust: false,
          rankValue: failed ? -1 : marks * 100 + targetPts,
          perfect: marks >= 4,
          badgeTxt: `${marks} marque${marks > 1 ? 's' : ''}`,
          detailTxt: targetPts > 0 ? `${targetPts} pts cible` : '0 marque'
        };
      }
    });
  };

  [20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9].forEach((n) => {
    makeTargetHunt(
      `Chasse au ${n}`,
      `🎯 Cible ${n}`,
      `Marquez un maximum de touches sur le secteur ${n} (S=+1, D=+2, T=+3).`,
      [n]
    );
  });

  [
    [20, 19], [18, 16], [17, 15], [14, 12], [13, 10],
    [11, 8], [9, 7], [20, 25], [19, 25]
  ].forEach(([a, b]) => {
    const lblB = b === 25 ? 'Bulle' : String(b);
    makeTargetHunt(
      `Duo ${a} & ${lblB}`,
      `🎯 ${a} + ${lblB}`,
      `Cumulez les marques sur les cibles ${a} et ${lblB} (S=+1, D=+2, T=+3).`,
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
    { main: 16, sides: [16, 8, 11], name: '16 • 8 • 11' }
  ].forEach((tr) => {
    makeTargetHunt(
      `Trépied du ${tr.main}`,
      `🔱 ${tr.name}`,
      `Marquez un maximum de touches dans la zone ${tr.name}.`,
      tr.sides
    );
  });

  // 5. Zones & Multiplicateurs de points (20 épreuves)
  const makeFilterScoring = (title, category, badge, ruleShort, dartPtsFn, botHint, customOpts = {}) => {
    add({
      title,
      category,
      badge,
      ruleShort,
      botHint,
      evaluate(darts) {
        let total = 0;
        let hits = 0;
        darts.forEach((d, idx) => {
          const v = dartPtsFn(d, idx, darts);
          if (v > 0) hits++;
          total += v;
        });
        const done = darts.length >= 3;
        const extraFail = customOpts.requireFn ? !customOpts.requireFn(darts) : false;
        const failed = done && (total <= 0 || extraFail);
        return {
          valid: !failed,
          bust: done && extraFail,
          rankValue: failed ? -1 : (customOpts.rankByHits ? hits * 1000 + total : total),
          perfect: customOpts.perfectFn ? customOpts.perfectFn(darts, total, hits) : total >= 100,
          badgeTxt: (done && extraFail) ? '❌ Condition ratée' : `${customOpts.rankByHits ? `${hits}× (${total} pts)` : `${total} pts`}`,
          detailTxt: customOpts.rankByHits ? `${total} pts` : ''
        };
      }
    });
  };

  makeFilterScoring(
    'Gros Bras Libre',
    'scoring',
    '🔥 Score Max',
    'Faites tout simplement le plus gros score possible en 3 flèches.',
    (d) => d.pts,
    { kind: 'maxScore', mult: 3 },
    { perfectFn: (_, t) => t >= 120 }
  );

  add({
    title: 'Golf / Tortue (Mini)',
    category: 'scoring',
    badge: '🐢 Score Min',
    ruleShort: 'Faites le plus PETIT score sans jamais rater la cible (+25 pts de pénalité par 0 !).',
    botHint: { kind: 'pool', vals: [1, 2, 3], mult: 1 },
    evaluate(darts) {
      const misses = darts.filter((d) => d.val === 0).length;
      const raw = darts.reduce((s, d) => s + d.pts, 0);
      const total = raw + misses * 25;
      const done = darts.length >= 3;
      const failed = done && misses === 3;
      return {
        valid: !failed,
        bust: misses > 0,
        rankValue: failed ? -1 : (10000 - total),
        perfect: done && total === 3,
        badgeTxt: misses > 0 ? `${total} pts (dont ${misses}×0)` : `${total} pts`,
        detailTxt: 'min sans 0'
      };
    }
  });

  makeFilterScoring(
    'Doubles Uniquement',
    'scoring',
    '💎 Doubles ×2',
    'Seuls les Doubles (et Bulle 50) rapportent des points sur cette manche !',
    (d) => (d.mult === 2 ? d.pts : 0),
    { kind: 'target', vals: [20, 18, 16], mult: 2 },
    { perfectFn: (darts) => darts.filter((d) => d.mult === 2).length >= 2 }
  );
  makeFilterScoring(
    'Triples Uniquement',
    'scoring',
    '🔥 Triples ×3',
    'Seuls les Triples rapportent des points ! Simple ou Double = 0 pt.',
    (d) => (d.mult === 3 ? d.pts : 0),
    { kind: 'maxScore', mult: 3 },
    { perfectFn: (darts) => darts.some((d) => d.mult === 3) }
  );
  makeFilterScoring(
    'Simples Uniquement',
    'scoring',
    '🎯 Simples ×1',
    'Seuls les Simples (et Bulle 25) comptent : Double ou Triple = 0 pt !',
    (d) => (d.mult === 1 && d.val > 0 ? d.pts : 0),
    { kind: 'pool', vals: [20, 19, 18], mult: 1 },
    { perfectFn: (_, t) => t >= 57 }
  );
  makeFilterScoring(
    'Chasse aux Doubles',
    'target',
    '💎 Nb Doubles',
    'Nombre de Doubles (ou Bulle 50) touchés en 3 flèches.',
    (d) => (d.mult === 2 ? d.pts : 0),
    { kind: 'target', vals: [20, 16, 18], mult: 2 },
    { rankByHits: true, perfectFn: (_, __, h) => h >= 2 }
  );
  makeFilterScoring(
    'Chasse aux Triples',
    'target',
    '⚡ Nb Triples',
    'Nombre de Triples touchés en 3 flèches.',
    (d) => (d.mult === 3 ? d.pts : 0),
    { kind: 'maxScore', mult: 3 },
    { rankByHits: true, perfectFn: (_, __, h) => h >= 2 }
  );
  makeFilterScoring(
    'Bas du Cadran',
    'zone',
    '⬇️ Bas Cible',
    'Seuls les secteurs du bas (3, 19, 7, 16, 8, 2, 17, 15) marquent des points.',
    (d) => (BOTTOM_SECTORS.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [19, 17, 16], mult: 3 },
    { perfectFn: (_, t) => t >= 90 }
  );
  makeFilterScoring(
    'Haut du Cadran',
    'zone',
    '⬆️ Haut Cible',
    'Seuls les secteurs du haut (5, 20, 1, 18, 4, 12, 9) marquent des points.',
    (d) => (TOP_SECTORS.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [20, 18], mult: 3 },
    { perfectFn: (_, t) => t >= 95 }
  );
  makeFilterScoring(
    'Côté Gauche',
    'zone',
    '⬅️ Gauche',
    'Seule la moitié gauche (5, 12, 9, 14, 11, 8, 16, 7) rapporte des points.',
    (d) => (LEFT_SECTORS.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [16, 14, 12], mult: 3 }
  );
  makeFilterScoring(
    'Côté Droit',
    'zone',
    '➡️ Droite',
    'Seule la moitié droite (1, 18, 4, 13, 6, 10, 15, 2) rapporte des points.',
    (d) => (RIGHT_SECTORS.has(d.val) ? d.pts : 0),
    { kind: 'pool', vals: [18, 15, 13], mult: 3 }
  );
  makeFilterScoring(
    'Zone 1 à 10',
    'zone',
    '🔢 Secteurs 1–10',
    'Seuls les secteurs de 1 à 10 marquent des points (D/T inclus).',
    (d) => (d.val >= 1 && d.val <= 10 ? d.pts : 0),
    { kind: 'pool', vals: [10, 9, 8], mult: 3 }
  );
  makeFilterScoring(
    'Zone 11 à 20',
    'zone',
    '🔢 Secteurs 11–20',
    'Seuls les secteurs de 11 à 20 marquent des points.',
    (d) => (d.val >= 11 && d.val <= 20 ? d.pts : 0),
    { kind: 'pool', vals: [20, 19, 18], mult: 3 }
  );
  makeFilterScoring(
    'Zone Centrale 5–15',
    'zone',
    '🔢 Secteurs 5–15',
    'Seuls les secteurs de 5 à 15 rapportent des points.',
    (d) => (d.val >= 5 && d.val <= 15 ? d.pts : 0),
    { kind: 'pool', vals: [15, 14, 13], mult: 3 }
  );
  makeFilterScoring(
    'Points Pairs',
    'zone',
    '🎲 Pairs × D/T',
    'Seuls les chiffres pairs (2 à 20) marquent des points (D/T comptent).',
    (d) => (d.val >= 2 && d.val <= 20 && d.val % 2 === 0 ? d.pts : 0),
    { kind: 'pool', vals: [20, 18, 16], mult: 3 }
  );
  makeFilterScoring(
    'Points Impairs',
    'zone',
    '🎲 Impairs × D/T',
    'Seuls les chiffres impairs (1 à 19) marquent des points (D/T comptent).',
    (d) => (d.val >= 1 && d.val <= 19 && d.val % 2 === 1 ? d.pts : 0),
    { kind: 'pool', vals: [19, 17, 15], mult: 3 }
  );
  makeFilterScoring(
    'Doubles Pairs Uniquement',
    'zone',
    '💎 D2..D20',
    'Seuls les Doubles de chiffres pairs (D2 à D20) marquent des points.',
    (d) => (d.mult === 2 && d.val >= 2 && d.val <= 20 && d.val % 2 === 0 ? d.pts : 0),
    { kind: 'target', vals: [20, 18, 16], mult: 2 }
  );
  makeFilterScoring(
    'Triples Bas (T1–T10)',
    'zone',
    '🔥 T1..T10',
    'Seuls les Triples des chiffres 1 à 10 rapportent des points !',
    (d) => (d.mult === 3 && d.val >= 1 && d.val <= 10 ? d.pts : 0),
    { kind: 'target', vals: [10, 9, 8], mult: 3 }
  );
  makeFilterScoring(
    'Finish sur Double',
    'scoring',
    '🏁 Fin Double',
    'Score total validé UNIQUEMENT si votre 3e flèche est un Double (ou Bulle 50) !',
    (d) => d.pts,
    { kind: 'finishDouble' },
    {
      requireFn: (darts) => darts.length === 3 && darts[2].mult === 2,
      perfectFn: (darts, t) => darts.length === 3 && darts[2].mult === 2 && t >= 100
    }
  );
  makeFilterScoring(
    'Multiplicateur ×1 / ×2 / ×3',
    'scoring',
    '⚡ F1×1 F2×2 F3×3',
    'Vos points sont pondérés : 1re flèche ×1, 2e flèche ×2, 3e flèche ×3 !',
    (d, idx) => d.pts * (idx + 1),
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
  p.roundScore = liveEval.rankValue > 0 ? liveEval.rankValue : 0;

  const allDone = game.players.every((pl) => pl.roundDarts.length >= 3);
  if (allDone) {
    const n = game.players.length;
    const evals = game.players.map((pl, idx) => {
      const ev = ch.evaluate(pl.roundDarts);
      const visitPts = pl.roundDarts.reduce((s, d) => s + d.pts, 0);
      pl.lastVisit = [...pl.roundDarts];
      if (visitPts > pl.bestVisit) pl.bestVisit = visitPts;
      return { pl, idx, ev };
    });

    const ranked = [...evals].sort((a, b) => b.ev.rankValue - a.ev.rankValue);
    let currentRankIdx = 0;
    const roundResults = [];

    for (let i = 0; i < ranked.length; i++) {
      if (i > 0 && ranked[i].ev.rankValue < ranked[i - 1].ev.rankValue) {
        currentRankIdx = i;
      }
      const item = ranked[i];
      const awarded = item.ev.valid ? Math.max(1, n - currentRankIdx) : 0;
      const isWinner = item.ev.valid && currentRankIdx === 0;
      item.pl.score += awarded;
      if (isWinner) item.pl.legs += 1;
      if (item.ev.perfect) item.pl.perfectRounds = (item.pl.perfectRounds || 0) + 1;
      roundResults.push({
        idx: item.idx,
        name: item.pl.name,
        awarded,
        isWinner,
        badgeTxt: item.ev.badgeTxt,
        perfect: !!item.ev.perfect,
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
        if (pos > 0 && (
          item.pl.score < sorted[pos - 1].pl.score
          || item.pl.legs < sorted[pos - 1].pl.legs
        )) {
          finalRank = pos + 1;
        }
        item.pl.rank = finalRank;
      });
      game.finishedOrder = sorted.map((x) => x.idx);
      hooks.playSound('win');
      hooks.onFinishMatch();
      return;
    }

    if (winners.length === 1) {
      hooks.showToast(`🏅 Manche ${game.legNumber} : ${winners[0].name} (+${maxPtsRound} pts) !`);
    } else if (winners.length > 1) {
      hooks.showToast(`🤝 Manche ${game.legNumber} : ${winners.map((w) => w.name).join(' & ')} (+${maxPtsRound} pts) !`);
    } else {
      hooks.showToast(`😅 Manche ${game.legNumber} : aucun point marqué !`);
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
