/* =====================================================================
   SOLVEURS DE CHECKOUT PRO (301/501 & COMBAT)
===================================================================== */
import { esc } from './ui/feedback.js';

export const PRO_DOUBLE_CO = {
  170: 'T20 T20 B50', 167: 'T20 T19 B50', 164: 'T20 T18 B50', 161: 'T20 T17 B50', 160: 'T20 T20 D20',
  158: 'T20 T20 D19', 157: 'T20 T19 D20', 156: 'T20 T20 D18', 155: 'T20 T19 D19', 154: 'T20 T18 D20',
  153: 'T20 T19 D18', 152: 'T20 T20 D16', 151: 'T20 T17 D20', 150: 'T20 T18 D18', 149: 'T20 T19 D16',
  148: 'T20 T16 D20', 147: 'T20 T17 D18', 146: 'T20 T18 D16', 145: 'T20 T15 D20', 144: 'T20 T20 D12',
  143: 'T20 T17 D16', 142: 'T20 T14 D20', 141: 'T20 T19 D12', 140: 'T20 T16 D16', 139: 'T19 T14 D20',
  138: 'T20 T18 D12', 137: 'T19 T16 D16', 136: 'T20 T20 D8', 135: 'B50 T15 D20', 134: 'T20 T14 D16',
  133: 'T20 T19 D8', 132: 'B50 B50 D16', 131: 'T20 T13 D16', 130: 'T20 T18 D8', 129: 'T19 T16 D12',
  128: 'T18 T14 D16', 127: 'T20 T17 D8', 126: 'T19 T19 D6', 125: 'B25 T20 D20', 124: 'T20 T16 D8',
  123: 'T19 T16 D9', 122: 'T18 T20 D4', 121: 'T20 T11 D14', 120: 'T20 20 D20', 119: 'T19 T12 D13',
  118: 'T20 18 D20', 117: 'T20 17 D20', 116: 'T20 16 D20', 115: 'T20 15 D20', 114: 'T20 14 D20',
  113: 'T20 13 D20', 112: 'T20 12 D20', 111: 'T20 19 D16', 110: 'T20 18 D16', 109: 'T20 17 D16',
  108: 'T20 16 D16', 107: 'T19 18 D16', 106: 'T20 14 D16', 105: 'T20 13 D16', 104: 'T18 18 D16',
  103: 'T20 3 D20', 102: 'T20 10 D16', 101: 'T20 9 D16', 100: 'T20 D20', 99: 'T19 10 D16',
  98: 'T20 D19', 97: 'T19 D20', 96: 'T20 D18', 95: 'T19 D19', 94: 'T18 D20', 93: 'T19 D18',
  92: 'T20 D16', 91: 'T17 D20', 90: 'T18 D18', 89: 'T19 D16', 88: 'T16 D20', 87: 'T17 D18',
  86: 'T18 D16', 85: 'T15 D20', 84: 'T20 D12', 83: 'T17 D16', 82: 'B50 D16', 81: 'T19 D12',
  80: 'T20 D10', 79: 'T19 D11', 78: 'T18 D12', 77: 'T19 D10', 76: 'T20 D8', 75: 'T17 D12',
  74: 'T14 D16', 73: 'T19 D8', 72: 'T16 D12', 71: 'T13 D16', 70: 'T18 D8', 69: 'T19 D6',
  68: 'T20 D4', 67: 'T17 D8', 66: 'T10 D18', 65: 'B25 D20', 64: 'T16 D8', 63: 'T13 D12',
  62: 'T10 D16', 61: 'B25 D18', 60: '20 D20', 59: '19 D20', 58: '18 D20', 57: '17 D20',
  56: '16 D20', 55: '15 D20', 54: '14 D20', 53: '13 D20', 52: '20 D16', 51: '19 D16',
  50: 'B50', 49: '17 D16', 48: '16 D16', 47: '15 D16', 46: '14 D16', 45: '13 D16',
  44: '12 D16', 43: '11 D16', 42: '10 D16', 41: '9 D16', 40: 'D20', 38: 'D19', 36: 'D18',
  34: 'D17', 32: 'D16', 30: 'D15', 28: 'D14', 26: 'D13', 24: 'D12', 22: 'D11', 20: 'D10',
  18: 'D9', 16: 'D8', 14: 'D7', 12: 'D6', 10: 'D5', 8: 'D4', 6: 'D3', 4: 'D2', 2: 'D1'
};

const CO_ALL = [];
for (let n = 20; n >= 1; n--) CO_ALL.push({ l: 'T' + n, p: n * 3 });
CO_ALL.push({ l: 'B50', p: 50 });
for (let n = 20; n >= 1; n--) CO_ALL.push({ l: 'D' + n, p: n * 2 });
CO_ALL.push({ l: 'B25', p: 25 });
for (let n = 20; n >= 1; n--) CO_ALL.push({ l: String(n), p: n });

const CO_DOUBLE_FIN = [20, 16, 18, 12, 10, 8, 4, 2, 19, 17, 15, 14, 13, 11, 9, 7, 6, 5, 3, 1]
  .map((n) => ({ l: 'D' + n, p: n * 2 }));
CO_DOUBLE_FIN.push({ l: 'B50', p: 50 });

const CO_STRAIGHT_FIN = [];
for (let n = 20; n >= 1; n--) CO_STRAIGHT_FIN.push({ l: String(n), p: n });
CO_STRAIGHT_FIN.push({ l: 'B25', p: 25 }, { l: 'B50', p: 50 });
for (let n = 20; n >= 1; n--) CO_STRAIGHT_FIN.push({ l: 'D' + n, p: n * 2 });
for (let n = 20; n >= 1; n--) CO_STRAIGHT_FIN.push({ l: 'T' + n, p: n * 3 });

export function getCheckoutRoute(score, dartsLeft, outMode) {
  if (score <= 0 || dartsLeft <= 0) return null;
  const mode = outMode === 'straight' ? 'straight' : 'double';
  if (score > (mode === 'double' ? 170 : 180)) return null;
  if (mode === 'double' && score < 2) return null;

  if (mode === 'double' && PRO_DOUBLE_CO[score]) {
    const toks = PRO_DOUBLE_CO[score].split(' ');
    if (toks.length <= dartsLeft) return toks;
  }

  const finList = mode === 'double' ? CO_DOUBLE_FIN : CO_STRAIGHT_FIN;
  const f1 = finList.find((d) => d.p === score);
  if (f1) return [f1.l];
  if (dartsLeft === 1) return null;

  for (let i = 0; i < CO_ALL.length; i++) {
    const rem = score - CO_ALL[i].p;
    if (rem <= 0) continue;
    const f2 = finList.find((d) => d.p === rem);
    if (f2) return [CO_ALL[i].l, f2.l];
  }
  if (dartsLeft === 2) return null;

  for (let i = 0; i < CO_ALL.length; i++) {
    const r1 = score - CO_ALL[i].p;
    if (r1 <= 0) continue;
    for (let j = 0; j < CO_ALL.length; j++) {
      const r2 = r1 - CO_ALL[j].p;
      if (r2 <= 0) continue;
      const f3 = finList.find((d) => d.p === r2);
      if (f3) return [CO_ALL[i].l, CO_ALL[j].l, f3.l];
    }
  }
  return null;
}

const ONE_DART_MIN_TARGETS = [
  { p: 21, l: 'T7' }, { p: 22, l: 'D11' }, { p: 24, l: 'D12' }, { p: 25, l: '25' },
  { p: 26, l: 'D13' }, { p: 27, l: 'T9' }, { p: 28, l: 'D14' }, { p: 30, l: 'D15' },
  { p: 32, l: 'D16' }, { p: 33, l: 'T11' }, { p: 34, l: 'D17' }, { p: 36, l: 'D18' },
  { p: 38, l: 'D19' }, { p: 39, l: 'T13' }, { p: 40, l: 'D20' }, { p: 42, l: 'T14' },
  { p: 45, l: 'T15' }, { p: 48, l: 'T16' }, { p: 50, l: '50' }, { p: 51, l: 'T17' },
  { p: 54, l: 'T18' }, { p: 57, l: 'T19' }, { p: 60, l: 'T20' }
];

const HIGH_SCORERS = [
  { p: 25, l: '25' }, { p: 45, l: 'T15' }, { p: 48, l: 'T16' }, { p: 50, l: '50' },
  { p: 51, l: 'T17' }, { p: 54, l: 'T18' }, { p: 57, l: 'T19' }, { p: 60, l: 'T20' }
];

function toExcludedSet(excludedNums) {
  const s = new Set();
  if (excludedNums instanceof Set) {
    excludedNums.forEach((n) => {
      if (typeof n === 'number' && !Number.isNaN(n)) s.add(n);
    });
  } else if (Array.isArray(excludedNums)) {
    excludedNums.forEach((n) => {
      if (typeof n === 'number' && !Number.isNaN(n)) s.add(n);
    });
  } else if (typeof excludedNums === 'number' && !Number.isNaN(excludedNums)) {
    s.add(excludedNums);
  }
  return s;
}

export function getBeatScoreCheckout(needed, dartsLeft, excludedNums) {
  const excluded = toExcludedSet(excludedNums);
  const isSafe = (tok) => !excluded.has(parseTokenTarget(tok).val);

  let maxSingleVal = 0;
  for (let n = 20; n >= 1; n--) {
    if (!excluded.has(n)) {
      maxSingleVal = n;
      break;
    }
  }
  let maxSingleDart = 0;
  for (let i = 0; i < CO_ALL.length; i++) {
    if (isSafe(CO_ALL[i].l) && CO_ALL[i].p > maxSingleDart) {
      maxSingleDart = CO_ALL[i].p;
    }
  }

  if (needed <= 0 || dartsLeft <= 0 || maxSingleDart === 0 || needed > dartsLeft * maxSingleDart) {
    return null;
  }
  if (dartsLeft === 1) {
    if (needed <= 20 && !excluded.has(needed)) return [String(needed)];
    if (needed <= 20) {
      for (let v = needed + 1; v <= 20; v++) {
        if (!excluded.has(v)) return [String(v)];
      }
    }
    const hit = ONE_DART_MIN_TARGETS.find((t) => t.p >= needed && isSafe(t.l));
    if (hit) return [hit.l];
    const fb = CO_ALL.find((c) => isSafe(c.l) && c.p === maxSingleDart);
    return fb ? [fb.l] : null;
  }
  if (maxSingleVal > 0 && needed <= dartsLeft * maxSingleVal) {
    const pickSafeSimple = (target, exactOrHigher = false) => {
      const top = Math.min(maxSingleVal, Math.max(1, target));
      for (let v = top; v >= 1; v--) {
        if (!excluded.has(v)) return v;
      }
      if (exactOrHigher) {
        for (let v = top + 1; v <= 20; v++) {
          if (!excluded.has(v)) return v;
        }
      }
      return maxSingleVal;
    };
    const res = [];
    let rem = needed;
    let left = dartsLeft;
    while (left > 1 && rem > maxSingleVal) {
      res.push(String(maxSingleVal));
      rem -= maxSingleVal;
      left -= 1;
    }
    while (left > 1 && rem > 0) {
      if (!excluded.has(rem)) {
        res.push(String(rem));
        rem = 0;
        break;
      }
      const chunk = pickSafeSimple(Math.min(maxSingleVal, rem - 1), false);
      res.push(String(chunk));
      rem -= chunk;
      left -= 1;
    }
    if (rem > 0) {
      let last = null;
      for (let v = rem; v <= 20; v++) {
        if (!excluded.has(v)) {
          last = String(v);
          break;
        }
      }
      if (!last) {
        const hit = ONE_DART_MIN_TARGETS.find((t) => t.p >= rem && isSafe(t.l));
        last = hit ? hit.l : String(maxSingleVal);
      }
      res.push(last);
    }
    return res.slice(0, dartsLeft);
  }
  const maxRemWithSingles = (dartsLeft - 1) * maxSingleVal;
  const safeHigh = HIGH_SCORERS.filter((h) => isSafe(h.l));
  const fallbackHigh = safeHigh[safeHigh.length - 1] || CO_ALL.find((c) => isSafe(c.l) && c.p === maxSingleDart);
  const chosen = safeHigh.find((h) => needed - h.p <= maxRemWithSingles) || fallbackHigh;
  if (!chosen) return null;
  const restNeeded = needed - chosen.p;
  if (restNeeded <= 0) return [chosen.l];
  const tail = getBeatScoreCheckout(restNeeded, dartsLeft - 1, excluded);
  return tail ? [chosen.l, ...tail] : [chosen.l];
}

export function parseTokenTarget(tok) {
  if (tok === 'B50' || tok === '50') return { val: 25, mult: 2 };
  if (tok === 'B25' || tok === '25') return { val: 25, mult: 1 };
  if (tok[0] === 'T') return { val: parseInt(tok.slice(1), 10), mult: 3 };
  if (tok[0] === 'D') return { val: parseInt(tok.slice(1), 10), mult: 2 };
  return { val: parseInt(tok, 10) || 20, mult: 1 };
}

export function renderCheckoutPills(tokens) {
  return tokens.map((t) => {
    const c = (t === 'B50' || t === 'B25' || t === '50' || t === '25')
      ? 'co-b'
      : (t[0] === 'D' ? 'co-d' : (t[0] === 'T' ? 'co-t' : 'co-s'));
    return `<span class="co-pill ${c}">${esc(t)}</span>`;
  }).join('');
}
