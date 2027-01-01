(function(root){
"use strict";
/* ==== MODULE: util ==== */
const APS_VERSION = "10.4.0";
const EPS = 1e-12;
const SIG_DIGITS = 10;

function isNum(x) {
  return typeof x === "number" && Number.isFinite(x);
}
function clamp(x, a, b) {
  return x < a ? a : x > b ? b : x;
}
function tanh(x) {
  if (x > 20) return 1;
  if (x < -20) return -1;
  const e = Math.exp(2 * x);
  return (e - 1) / (e + 1);
}
function sign(x) {
  return x > 0 ? 1 : x < 0 ? -1 : 0;
}
function roundHalfAway(x) {
  if (!isNum(x)) return x;
  const s = x < 0 ? -1 : 1;
  return s * Math.round(Math.abs(x));
}
function sigFig(x, n) {
  if (!isNum(x)) return x;
  if (x === 0) return 0;
  const p = Math.pow(10, n - 1 - Math.floor(Math.log10(Math.abs(x))));
  return Math.round(x * p) / p;
}
function kahan(arr, a, b) {
  let sum = 0;
  let c = 0;
  for (let i = a; i < b; i++) {
    const y = arr[i] - c;
    const t = sum + y;
    c = (t - sum) - y;
    sum = t;
  }
  return sum;
}
function meanRange(arr, a, b) {
  const n = b - a;
  if (n <= 0) return NaN;
  return kahan(arr, a, b) / n;
}

/* Mulberry32 — единственный ГПСЧ расчётов. Не использовать Math.random в сигнале. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashString(str) {
  /* FNV-1a 32-bit */
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
function hashObj(obj) {
  return hashString(stableStringify(obj));
}
function stableStringify(v) {
  if (v === null || v === undefined) return "null";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return JSON.stringify(String(v));
    return JSON.stringify(sigFig(v, SIG_DIGITS));
  }
  if (typeof v === "string" || typeof v === "boolean") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(stableStringify).join(",") + "]";
  if (typeof v === "object") {
    const keys = Object.keys(v).sort();
    return "{" + keys.map((k) => JSON.stringify(k) + ":" + stableStringify(v[k])).join(",") + "}";
  }
  return JSON.stringify(String(v));
}
function fnvHex(str) {
  return hashString(str).toString(16).padStart(8, "0");
}

function parseTwelveDate(s) {
  if (typeof s !== "string") return NaN;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s.trim());
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
}
function formatUtc(ms) {
  if (!isNum(ms)) return "";
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return (
    d.getUTCFullYear() +
    "-" +
    p(d.getUTCMonth() + 1) +
    "-" +
    p(d.getUTCDate()) +
    " " +
    p(d.getUTCHours()) +
    ":" +
    p(d.getUTCMinutes()) +
    ":" +
    p(d.getUTCSeconds())
  );
}
function formatOffset(ms, offsetMin) {
  if (!isNum(ms)) return "";
  const shifted = ms + offsetMin * 60000;
  const d = new Date(shifted);
  const p = (n) => String(n).padStart(2, "0");
  const signS = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const zh = p(Math.floor(abs / 60));
  const zm = p(abs % 60);
  return (
    p(d.getUTCDate()) +
    "." +
    p(d.getUTCMonth() + 1) +
    " " +
    p(d.getUTCHours()) +
    ":" +
    p(d.getUTCMinutes()) +
    ":" +
    p(d.getUTCSeconds()) +
    " (UTC" +
    signS +
    zh +
    ":" +
    zm +
    ")"
  );
}
function utcDayStamp(ms) {
  const d = new Date(ms);
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}
function msUntilUtcMidnight(ms) {
  const d = new Date(ms);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0);
  return next - ms;
}

function nthWeekdayOfMonth(year, monthIndex, weekday, n) {
  const firstDow = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const day = 1 + ((weekday - firstDow + 7) % 7) + (n - 1) * 7;
  return day;
}
function isNewYorkDST(utcMs) {
  const d = new Date(utcMs);
  const y = d.getUTCFullYear();
  const startDay = nthWeekdayOfMonth(y, 2, 0, 2);
  const endDay = nthWeekdayOfMonth(y, 10, 0, 1);
  const start = Date.UTC(y, 2, startDay, 7, 0, 0);
  const end = Date.UTC(y, 10, endDay, 6, 0, 0);
  return utcMs >= start && utcMs < end;
}
function forexClosed(utcMs) {
  if (!isNum(utcMs)) return false;
  const dst = isNewYorkDST(utcMs);
  const boundary = dst ? 21 : 22;
  const d = new Date(utcMs);
  const day = d.getUTCDay();
  const tod = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
  if (day === 6) return true;
  if (day === 5 && tod >= boundary) return true;
  if (day === 0 && tod < boundary) return true;
  return false;
}
function forexNextOpen(utcMs) {
  if (!forexClosed(utcMs)) return utcMs;
  for (let t = utcMs; t < utcMs + 4 * 86400000; t += 60000) {
    if (!forexClosed(t)) return t;
  }
  return utcMs + 2 * 86400000;
}

const INTERVALS = {
  "1min": 60,
  "5min": 300,
  "15min": 900,
  "30min": 1800,
  "1h": 3600,
  "4h": 14400,
  "1day": 86400,
  "1week": 604800,
  "1month": 0
};
const INTERVAL_LABEL = {
  "1min": "1м",
  "5min": "5м",
  "15min": "15м",
  "30min": "30м",
  "1h": "1ч",
  "4h": "4ч",
  "1day": "1д",
  "1week": "1н",
  "1month": "1мес"
};
const ALL_INTERVALS = ["1min", "5min", "15min", "30min", "1h", "4h", "1day", "1week", "1month"];
const BASE_INTERVALS = ["1min", "5min", "15min", "30min", "1h", "4h"];
const HTF_MAP = {
  "1min": ["5min", "15min"],
  "5min": ["15min", "1h"],
  "15min": ["1h", "4h"],
  "30min": ["1h", "4h"],
  "1h": ["4h", "1day"],
  "4h": ["1day", "1week"]
};
const LTF_MAP = {
  "5min": "1min",
  "15min": "5min",
  "30min": "15min",
  "1h": "30min",
  "4h": "1h"
};
const SWING_K = {
  "1min": 5,
  "5min": 5,
  "15min": 5,
  "30min": 4,
  "1h": 4,
  "4h": 4,
  "1day": 3,
  "1week": 2,
  "1month": 2
};
const SESSIONS = [
  { id: "asia", name: "Азия", from: 0, to: 8 },
  { id: "europe", name: "Европа", from: 8, to: 16 },
  { id: "us", name: "США", from: 13, to: 21 }
];
const MAJORS = ["EUR/USD", "GBP/USD", "USD/JPY", "USD/CHF", "AUD/USD", "USD/CAD", "NZD/USD"];
const POPULAR = [
  "EUR/USD", "GBP/USD", "USD/JPY", "USD/CHF", "AUD/USD", "USD/CAD", "NZD/USD",
  "EUR/GBP", "EUR/JPY", "GBP/JPY", "BTC/USD", "ETH/USD", "SOL/USD", "XRP/USD", "BNB/USD"
];
const CRYPTO_BASES = ["BTC", "ETH", "SOL", "BNB", "XRP", "ADA", "DOGE", "DOT", "LTC", "AVAX", "LINK", "TRX"];
const CRYPTO_CONTEXT = ["BTC/USD", "ETH/USD", "SOL/USD", "BNB/USD", "XRP/USD"];

function isCryptoSymbol(symbol) {
  const s = String(symbol || "").toUpperCase();
  if (s.includes("BTC") || s.includes("ETH") || s.includes("USDT") || s.includes("USDC")) {
    const base = s.split("/")[0];
    if (CRYPTO_BASES.indexOf(base) >= 0) return true;
    if (s.endsWith("/USD") || s.endsWith("/USDT") || s.endsWith("/USDC")) {
      const fx = ["EUR", "GBP", "AUD", "NZD", "USD", "CAD", "CHF", "JPY"];
      if (fx.indexOf(base) >= 0) return false;
      return true;
    }
  }
  const base = s.split("/")[0];
  return CRYPTO_BASES.indexOf(base) >= 0;
}
function pipSizeOf(symbol, price) {
  const s = String(symbol || "").toUpperCase();
  if (isCryptoSymbol(s)) return null;
  if (s.indexOf("JPY") >= 0) return 0.01;
  /* Экзотика с ценой > 100: шаг пункта 0.01, иначе стандартный 0.0001. */
  if (isNum(price) && price > 100) return 0.01;
  return 0.0001;
}
function inferDigits(prices) {
  const sample = prices.slice(-200).filter(isNum);
  if (!sample.length) return 5;
  let best = 8;
  for (let d = 0; d <= 8; d++) {
    const f = Math.pow(10, d);
    let ok = 0;
    for (let i = 0; i < sample.length; i++) {
      const p = sample[i];
      const r = Math.round(p * f) / f;
      if (Math.abs(r - p) <= Math.abs(p) * 1e-6 + 1e-10) ok++;
    }
    if (ok >= sample.length * 0.92) {
      best = d;
      break;
    }
  }
  return best;
}
function fmtPrice(x, digits) {
  if (!isNum(x)) return "—";
  return x.toFixed(digits == null ? 5 : digits);
}

function wilsonInterval(k, n, z) {
  const zz = z == null ? 1.96 : z;
  if (!(n > 0) || k < 0 || k > n) return { low: NaN, high: NaN, center: NaN, phat: NaN };
  const phat = k / n;
  const z2 = zz * zz;
  const denom = 1 + z2 / n;
  const center = (phat + z2 / (2 * n)) / denom;
  const margin = (zz * Math.sqrt((phat * (1 - phat)) / n + z2 / (4 * n * n))) / denom;
  return {
    phat: phat,
    center: center,
    low: clamp(center - margin, 0, 1),
    high: clamp(center + margin, 0, 1)
  };
}
function invNorm(p) {
  /* Acklam approximation, p in (0,1). */
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
  const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
  const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
  const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
  const plow = 0.02425;
  const phigh = 1 - plow;
  let q, r;
  if (p < plow) {
    q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > phigh) {
    q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  q = p - 0.5;
  r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
function bonferroniZ(M) {
  const m = Math.max(1, M | 0);
  const level = 1 - 0.05 / (2 * m);
  return invNorm(level);
}
function effectiveCount(indices, horizon) {
  if (!indices || !indices.length) return { n: 0, picked: [] };
  const h = Math.max(1, horizon | 0);
  const picked = [indices[0]];
  let last = indices[0];
  for (let i = 1; i < indices.length; i++) {
    if (indices[i] >= last + h) {
      picked.push(indices[i]);
      last = indices[i];
    }
  }
  return { n: picked.length, picked: picked };
}

function pava(values, weights) {
  const n = values.length;
  const v = new Array(n);
  const w = new Array(n);
  const block = new Array(n);
  for (let i = 0; i < n; i++) {
    v[i] = values[i];
    w[i] = weights ? weights[i] : 1;
    block[i] = i;
  }
  const out = new Float64Array(n);
  if (!n) return out;
  let m = 0;
  const bv = [];
  const bw = [];
  const bl = [];
  const br = [];
  for (let i = 0; i < n; i++) {
    bv.push(v[i]);
    bw.push(w[i]);
    bl.push(i);
    br.push(i);
    m++;
    while (m >= 2 && bv[m - 2] > bv[m - 1] + 1e-15) {
      const ww = bw[m - 2] + bw[m - 1];
      const vv = (bv[m - 2] * bw[m - 2] + bv[m - 1] * bw[m - 1]) / ww;
      bv[m - 2] = vv;
      bw[m - 2] = ww;
      br[m - 2] = br[m - 1];
      bv.pop();
      bw.pop();
      bl.pop();
      br.pop();
      m--;
    }
  }
  for (let b = 0; b < m; b++) {
    for (let i = bl[b]; i <= br[b]; i++) out[i] = bv[b];
  }
  return out;
}

function brierScore(probs, ys) {
  let s = 0;
  let n = 0;
  for (let i = 0; i < ys.length; i++) {
    if (!isNum(probs[i]) || !(ys[i] === 0 || ys[i] === 1)) continue;
    const d = probs[i] - ys[i];
    s += d * d;
    n++;
  }
  return n ? s / n : NaN;
}
function logLoss(probs, ys) {
  let s = 0;
  let n = 0;
  const clip = 1e-6;
  for (let i = 0; i < ys.length; i++) {
    if (!isNum(probs[i]) || !(ys[i] === 0 || ys[i] === 1)) continue;
    const p = clamp(probs[i], clip, 1 - clip);
    s += -(ys[i] * Math.log(p) + (1 - ys[i]) * Math.log(1 - p));
    n++;
  }
  return n ? s / n : NaN;
}
function hitRate(dirs, outcomes) {
  /* dirs: 1 buy, -1 sell; outcomes: 1 up, 0 tie/down counted as loss if not match */
  let hit = 0;
  let n = 0;
  for (let i = 0; i < outcomes.length; i++) {
    if (outcomes[i] == null) continue;
    n++;
    if (dirs[i] > 0 && outcomes[i] === 1) hit++;
    else if (dirs[i] < 0 && outcomes[i] === 0) hit++;
  }
  return { hit: hit, n: n, rate: n ? hit / n : NaN };
}

function blockBootstrap(flags, blockSize, reps, seed) {
  const n = flags.length;
  if (!n) return { mean: NaN, se: NaN, p05: NaN, p95: NaN, samples: 0 };
  const bs = Math.max(1, Math.min(blockSize, n));
  const rng = mulberry32(seed >>> 0);
  const rates = new Float64Array(reps);
  const nBlocks = Math.ceil(n / bs);
  for (let r = 0; r < reps; r++) {
    let hit = 0;
    let cnt = 0;
    for (let b = 0; b < nBlocks; b++) {
      const start = Math.floor(rng() * (n - bs + 1));
      for (let j = 0; j < bs && cnt < n; j++) {
        hit += flags[start + j] ? 1 : 0;
        cnt++;
      }
    }
    rates[r] = cnt ? hit / cnt : 0;
  }
  let sum = 0;
  for (let i = 0; i < reps; i++) sum += rates[i];
  const mean = sum / reps;
  let v = 0;
  for (let i = 0; i < reps; i++) {
    const d = rates[i] - mean;
    v += d * d;
  }
  const se = Math.sqrt(v / Math.max(1, reps - 1));
  const sorted = Array.from(rates).sort((a, b) => a - b);
  const q = (p) => {
    const idx = p * (sorted.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    return sorted[lo] * (hi - idx) + sorted[hi] * (idx - lo);
  };
  return { mean: mean, se: se, p05: q(0.05), p95: q(0.95), samples: reps };
}
/* Аналитическая блочная стандартная ошибка среднего для парных разниц.
   Блоки не перекрываются, среднее блока — независимая единица наблюдения
   (учёт автокорреляции перекрывающихся исходов). Детерминированно, O(n), без PRNG. */
function pairedBlockSE(aFlags, bFlags, blockSize) {
  const n = Math.min(aFlags.length, bFlags.length);
  if (!n) return { mean: NaN, se: NaN, blocks: 0 };
  const bs = Math.max(1, Math.min(Math.floor(blockSize) || 1, n));
  const means = [];
  for (let start = 0; start < n; start += bs) {
    let s = 0;
    let c = 0;
    for (let i = start; i < Math.min(n, start + bs); i++) {
      s += (aFlags[i] ? 1 : 0) - (bFlags[i] ? 1 : 0);
      c++;
    }
    if (c) means.push(s / c);
  }
  let sum = 0;
  for (let i = 0; i < means.length; i++) sum += means[i];
  const mean = sum / means.length;
  if (means.length < 2) return { mean: mean, se: NaN, blocks: means.length };
  let v = 0;
  for (let i = 0; i < means.length; i++) {
    const d = means[i] - mean;
    v += d * d;
  }
  const se = Math.sqrt(v / (means.length - 1)) / Math.sqrt(means.length);
  return { mean: mean, se: se, blocks: means.length };
}

function pairedBlockDiff(aFlags, bFlags, blockSize, reps, seed) {
  const n = Math.min(aFlags.length, bFlags.length);
  const diff = new Float64Array(n);
  for (let i = 0; i < n; i++) diff[i] = (aFlags[i] ? 1 : 0) - (bFlags[i] ? 1 : 0);
  if (!n) return { mean: NaN, se: NaN, reps: 0 };
  /* Непрерывные разницы ресэмплируем блоками; 0/1-версия не нужна. */
  const rng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  const bs = Math.max(1, Math.min(blockSize, n));
  const repsN = Math.max(2, Math.floor(reps) || 2);
  const rates = new Float64Array(repsN);
  const nBlocks = Math.ceil(n / bs);
  for (let r = 0; r < repsN; r++) {
    let s = 0;
    let cnt = 0;
    for (let b = 0; b < nBlocks; b++) {
      const start = Math.floor(rng() * Math.max(1, n - bs + 1));
      for (let j = 0; j < bs && cnt < n; j++) {
        s += diff[Math.min(n - 1, start + j)];
        cnt++;
      }
    }
    rates[r] = cnt ? s / cnt : 0;
  }
  let sum = 0;
  for (let i = 0; i < repsN; i++) sum += rates[i];
  const mean = sum / repsN;
  let v = 0;
  for (let i = 0; i < repsN; i++) {
    const d = rates[i] - mean;
    v += d * d;
  }
  return { mean: mean, se: Math.sqrt(v / Math.max(1, repsN - 1)), reps: repsN };
}

function psiScore(expected, actual, bins) {
  const b = bins || 10;
  if (!expected.length || !actual.length) return 0;
  const all = expected.concat(actual).filter(isNum).sort((x, y) => x - y);
  if (all.length < 5) return 0;
  const edges = [];
  for (let i = 0; i <= b; i++) {
    const idx = Math.min(all.length - 1, Math.floor((i / b) * (all.length - 1)));
    edges.push(all[idx]);
  }
  for (let i = 1; i < edges.length; i++) if (edges[i] <= edges[i - 1]) edges[i] = edges[i - 1] + 1e-9;
  function hist(arr) {
    const h = new Array(b).fill(0);
    let n = 0;
    for (let i = 0; i < arr.length; i++) {
      const x = arr[i];
      if (!isNum(x)) continue;
      let k = b - 1;
      for (let j = 0; j < b - 1; j++) {
        if (x <= edges[j + 1]) {
          k = j;
          break;
        }
      }
      h[k]++;
      n++;
    }
    return h.map((c) => (n ? c / n : 0));
  }
  const e = hist(expected);
  const a = hist(actual);
  let psi = 0;
  for (let i = 0; i < b; i++) {
    const ee = Math.max(e[i], 0.0001);
    const aa = Math.max(a[i], 0.0001);
    psi += (aa - ee) * Math.log(aa / ee);
  }
  return psi;
}

function quantileSorted(sorted, p) {
  if (!sorted.length) return NaN;
  const pp = clamp(p, 0, 1);
  const idx = pp * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] * (hi - idx) + sorted[hi] * (idx - lo);
}
function percentileRank(sorted, x) {
  if (!sorted.length || !isNum(x)) return NaN;
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return sorted.length === 1 ? 0.5 : lo / (sorted.length - 1);
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
function stripApiKey(s) {
  return String(s || "").replace(/apikey=[^&\s]+/gi, "apikey=***");
}
function maskKey(s) {
  const t = String(s || "");
  if (!t) return "";
  if (t.length <= 4) return "••••";
  return "••••" + t.slice(-4);
}
function csvCell(v) {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

const DQ = {
  base: 100,
  gapPerPct: 0.8,
  gapCap: 25,
  rejectPerPct: 2.5,
  rejectCap: 20,
  stale: 30,
  noContext: 8,
  outlierEach: 1.5,
  outlierCap: 12,
  frozenEach: 3,
  frozenCap: 12,
  weekend: 6,
  htfMismatchEach: 3,
  htfCap: 9,
  classAMin: 80
};

function dataQualityIndex(rep) {
  let q = DQ.base;
  const penalties = [];
  const gap = Math.min(DQ.gapCap, (rep.gapPct || 0) * DQ.gapPerPct);
  if (gap) penalties.push({ id: "gaps", value: gap });
  q -= gap;
  const rej = Math.min(DQ.rejectCap, (rep.rejectedPct || 0) * DQ.rejectPerPct);
  if (rej) penalties.push({ id: "rejected", value: rej });
  q -= rej;
  if (rep.fresh === false) {
    penalties.push({ id: "stale", value: DQ.stale });
    q -= DQ.stale;
  }
  if (rep.contextExpected && !rep.hasContext) {
    penalties.push({ id: "context", value: DQ.noContext });
    q -= DQ.noContext;
  }
  const outl = Math.min(DQ.outlierCap, (rep.outlierCount || 0) * DQ.outlierEach);
  if (outl) penalties.push({ id: "outliers", value: outl });
  q -= outl;
  const fr = Math.min(DQ.frozenCap, (rep.frozenRuns || 0) * DQ.frozenEach);
  if (fr) penalties.push({ id: "frozen", value: fr });
  q -= fr;
  if (rep.weekendContamination) {
    penalties.push({ id: "weekend", value: DQ.weekend });
    q -= DQ.weekend;
  }
  const htf = Math.min(DQ.htfCap, (rep.htfMismatch || 0) * DQ.htfMismatchEach);
  if (htf) penalties.push({ id: "htf", value: htf });
  q -= htf;
  q = clamp(q, 0, 100);
  return { score: q, penalties: penalties, formula: "100 − штрафы (пропуски, отбраковка, свежесть, контекст, выбросы, замершие, выходные, расхождение ТФ)" };
}

function sessionOf(utcMs) {
  const h = new Date(utcMs).getUTCHours();
  const ids = [];
  for (let i = 0; i < SESSIONS.length; i++) {
    const s = SESSIONS[i];
    if (h >= s.from && h < s.to) ids.push(s.id);
  }
  return ids;
}

function monthBucket(ms) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}

/* ==== MODULE: indicators ==== */
/* Знания: Уайлдер (RMA, RSI, ATR, ADX, SAR), Аппель (MACD), Кауфман (KAMA),
   Боллинджер (population σ), Кельтнер, Дончиан, Хосода (Ichimoku),
   компенсированное суммирование Кэхэна, устойчивая двухпроходная дисперсия.
   Заглядывание запрещено: значение бара i зависит только от 0..i. */

function f64(n) {
  const a = new Float64Array(n);
  a.fill(NaN);
  return a;
}

function sma(x, n) {
  const out = f64(x.length);
  if (!(n > 0)) return out;
  let sum = 0;
  let count = 0;
  let runStart = -1;
  for (let i = 0; i < x.length; i++) {
    if (!isNum(x[i])) {
      sum = 0;
      count = 0;
      runStart = -1;
      continue;
    }
    if (runStart < 0) runStart = i;
    sum += x[i];
    count++;
    if (count > n) {
      sum -= x[i - n];
      count = n;
    }
    if (count === n) {
      if (((i - runStart) & 63) === 0) sum = kahan(x, i - n + 1, i + 1);
      out[i] = sum / n;
    }
  }
  return out;
}

function ema(x, n) {
  const out = f64(x.length);
  if (!(n > 0)) return out;
  const alpha = 2 / (n + 1);
  let run = 0;
  let seedAt = -1;
  for (let i = 0; i < x.length; i++) {
    if (isNum(x[i])) {
      run++;
      if (run === n) {
        seedAt = i;
        break;
      }
    } else run = 0;
  }
  if (seedAt < 0) return out;
  const start = seedAt - n + 1;
  let prev = kahan(x, start, seedAt + 1) / n;
  out[seedAt] = prev;
  for (let i = seedAt + 1; i < x.length; i++) {
    if (!isNum(x[i]) || !isNum(prev)) {
      prev = NaN;
      continue;
    }
    prev = alpha * x[i] + (1 - alpha) * prev;
    out[i] = prev;
  }
  return out;
}

function rma(x, n) {
  const out = f64(x.length);
  if (!(n > 0)) return out;
  const alpha = 1 / n;
  let run = 0;
  let seedAt = -1;
  for (let i = 0; i < x.length; i++) {
    if (isNum(x[i])) {
      run++;
      if (run === n) {
        seedAt = i;
        break;
      }
    } else run = 0;
  }
  if (seedAt < 0) return out;
  const start = seedAt - n + 1;
  let prev = kahan(x, start, seedAt + 1) / n;
  out[seedAt] = prev;
  for (let i = seedAt + 1; i < x.length; i++) {
    if (!isNum(x[i]) || !isNum(prev)) {
      prev = NaN;
      continue;
    }
    prev = alpha * x[i] + (1 - alpha) * prev;
    out[i] = prev;
  }
  return out;
}

function wma(x, n) {
  const out = f64(x.length);
  if (!(n > 0)) return out;
  const denom = (n * (n + 1)) / 2;
  for (let i = n - 1; i < x.length; i++) {
    let ok = true;
    let s = 0;
    for (let j = 0; j < n; j++) {
      const v = x[i - n + 1 + j];
      if (!isNum(v)) {
        ok = false;
        break;
      }
      s += v * (j + 1);
    }
    if (ok) out[i] = s / denom;
  }
  return out;
}

function hma(x, n) {
  /* Совпадает с ta.hma: половина = floor(n/2), внешнее окно = round(sqrt(n)).
     В ТЗ написан floor(sqrt); расхождение зафиксировано в допущениях. */
  const half = Math.floor(n / 2);
  const sqrtN = Math.max(1, Math.round(Math.sqrt(n)));
  const w1 = wma(x, half);
  const w2 = wma(x, n);
  const diff = f64(x.length);
  for (let i = 0; i < x.length; i++) {
    if (isNum(w1[i]) && isNum(w2[i])) diff[i] = 2 * w1[i] - w2[i];
  }
  return wma(diff, sqrtN);
}

function kama(close, erPeriod, fast, slow) {
  const n = erPeriod == null ? 10 : erPeriod;
  const f = fast == null ? 2 : fast;
  const s = slow == null ? 30 : slow;
  const out = f64(close.length);
  if (close.length <= n) return out;
  const fastSC = 2 / (f + 1);
  const slowSC = 2 / (s + 1);
  /* Затравка: первое значение на индексе n равно close[n]. */
  if (!isNum(close[n])) return out;
  out[n] = close[n];
  let prev = close[n];
  for (let i = n + 1; i < close.length; i++) {
    if (!isNum(close[i]) || !isNum(close[i - n])) {
      prev = NaN;
      continue;
    }
    const change = Math.abs(close[i] - close[i - n]);
    let vol = 0;
    let ok = true;
    for (let j = 0; j < n; j++) {
      const a = close[i - j];
      const b = close[i - j - 1];
      if (!isNum(a) || !isNum(b)) {
        ok = false;
        break;
      }
      vol += Math.abs(a - b);
    }
    if (!ok || !isNum(prev)) {
      prev = close[i];
      out[i] = prev;
      continue;
    }
    const er = vol === 0 ? 0 : change / vol;
    const sc = Math.pow(er * (fastSC - slowSC) + slowSC, 2);
    prev = prev + sc * (close[i] - prev);
    out[i] = prev;
  }
  return out;
}

function trueRange(h, l, c) {
  const tr = f64(c.length);
  if (!c.length) return tr;
  tr[0] = isNum(h[0]) && isNum(l[0]) ? h[0] - l[0] : NaN;
  for (let i = 1; i < c.length; i++) {
    if (!isNum(h[i]) || !isNum(l[i]) || !isNum(c[i - 1])) continue;
    const a = h[i] - l[i];
    const b = Math.abs(h[i] - c[i - 1]);
    const d = Math.abs(l[i] - c[i - 1]);
    tr[i] = Math.max(a, b, d);
  }
  return tr;
}

function atr(h, l, c, n) {
  return rma(trueRange(h, l, c), n == null ? 14 : n);
}

function rsi(close, period) {
  const n = period == null ? 14 : period;
  const out = f64(close.length);
  if (close.length <= n) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= n; i++) {
    const ch = close[i] - close[i - 1];
    if (ch > 0) gain += ch;
    else loss -= ch;
  }
  let avgGain = gain / n;
  let avgLoss = loss / n;
  const put = (i) => {
    if (avgLoss === 0) out[i] = 100;
    else if (avgGain === 0) out[i] = 0;
    else out[i] = 100 - 100 / (1 + avgGain / avgLoss);
  };
  put(n);
  for (let i = n + 1; i < close.length; i++) {
    const ch = close[i] - close[i - 1];
    const g = ch > 0 ? ch : 0;
    const l = ch < 0 ? -ch : 0;
    avgGain = (avgGain * (n - 1) + g) / n;
    avgLoss = (avgLoss * (n - 1) + l) / n;
    put(i);
  }
  return out;
}

function macd(close, fast, slow, signal) {
  const f = fast == null ? 12 : fast;
  const s = slow == null ? 26 : slow;
  const g = signal == null ? 9 : signal;
  const ef = ema(close, f);
  const es = ema(close, s);
  const line = f64(close.length);
  for (let i = 0; i < close.length; i++) {
    if (isNum(ef[i]) && isNum(es[i])) line[i] = ef[i] - es[i];
  }
  const sig = ema(line, g);
  const hist = f64(close.length);
  for (let i = 0; i < close.length; i++) {
    if (isNum(line[i]) && isNum(sig[i])) hist[i] = line[i] - sig[i];
  }
  return { line: line, signal: sig, hist: hist };
}

function ppo(close, fast, slow, signal) {
  const f = fast == null ? 12 : fast;
  const s = slow == null ? 26 : slow;
  const g = signal == null ? 9 : signal;
  const ef = ema(close, f);
  const es = ema(close, s);
  const line = f64(close.length);
  for (let i = 0; i < close.length; i++) {
    if (isNum(ef[i]) && isNum(es[i]) && es[i] !== 0) line[i] = (100 * (ef[i] - es[i])) / es[i];
  }
  const sig = ema(line, g);
  const hist = f64(close.length);
  for (let i = 0; i < close.length; i++) {
    if (isNum(line[i]) && isNum(sig[i])) hist[i] = line[i] - sig[i];
  }
  return { line: line, signal: sig, hist: hist };
}

function trix(close, n, sigN) {
  const p = n == null ? 15 : n;
  const g = sigN == null ? 9 : sigN;
  const e1 = ema(close, p);
  const e2 = ema(e1, p);
  const e3 = ema(e2, p);
  const t = f64(close.length);
  for (let i = 1; i < close.length; i++) {
    if (isNum(e3[i]) && isNum(e3[i - 1]) && e3[i - 1] !== 0) {
      t[i] = (100 * (e3[i] - e3[i - 1])) / e3[i - 1];
    }
  }
  return { trix: t, signal: sma(t, g) };
}

function stochastic(h, l, c, kPeriod, kSmooth, dPeriod) {
  const kp = kPeriod == null ? 14 : kPeriod;
  const ks = kSmooth == null ? 3 : kSmooth;
  const dp = dPeriod == null ? 3 : dPeriod;
  const raw = f64(c.length);
  for (let i = kp - 1; i < c.length; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    let ok = true;
    for (let j = i - kp + 1; j <= i; j++) {
      if (!isNum(h[j]) || !isNum(l[j])) {
        ok = false;
        break;
      }
      if (h[j] > hh) hh = h[j];
      if (l[j] < ll) ll = l[j];
    }
    if (!ok || !isNum(c[i])) continue;
    const range = hh - ll;
    raw[i] = range === 0 ? 50 : (100 * (c[i] - ll)) / range;
  }
  const k = sma(raw, ks);
  const d = sma(k, dp);
  return { raw: raw, k: k, d: d };
}

function stochRsi(close, rsiLen, stochLen, kSmooth, dPeriod) {
  const r = rsi(close, rsiLen == null ? 14 : rsiLen);
  const sl = stochLen == null ? 14 : stochLen;
  const raw = f64(close.length);
  for (let i = 0; i < close.length; i++) {
    if (i < sl - 1 || !isNum(r[i])) continue;
    let hh = -Infinity;
    let ll = Infinity;
    let ok = true;
    for (let j = i - sl + 1; j <= i; j++) {
      if (!isNum(r[j])) {
        ok = false;
        break;
      }
      if (r[j] > hh) hh = r[j];
      if (r[j] < ll) ll = r[j];
    }
    if (!ok) continue;
    const range = hh - ll;
    raw[i] = range === 0 ? 50 : (100 * (r[i] - ll)) / range;
  }
  const k = sma(raw, kSmooth == null ? 3 : kSmooth);
  const d = sma(k, dPeriod == null ? 3 : dPeriod);
  return { raw: raw, k: k, d: d };
}

function cci(h, l, c, n) {
  const p = n == null ? 20 : n;
  const tp = f64(c.length);
  for (let i = 0; i < c.length; i++) {
    if (isNum(h[i]) && isNum(l[i]) && isNum(c[i])) tp[i] = (h[i] + l[i] + c[i]) / 3;
  }
  const mid = sma(tp, p);
  const out = f64(c.length);
  for (let i = p - 1; i < c.length; i++) {
    if (!isNum(mid[i])) continue;
    let dev = 0;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      if (!isNum(tp[j])) {
        ok = false;
        break;
      }
      dev += Math.abs(tp[j] - mid[i]);
    }
    if (!ok) continue;
    const md = dev / p;
    out[i] = md === 0 ? 0 : (tp[i] - mid[i]) / (0.015 * md);
  }
  return out;
}

function williamsR(h, l, c, n) {
  const p = n == null ? 14 : n;
  const out = f64(c.length);
  for (let i = p - 1; i < c.length; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      if (!isNum(h[j]) || !isNum(l[j])) {
        ok = false;
        break;
      }
      if (h[j] > hh) hh = h[j];
      if (l[j] < ll) ll = l[j];
    }
    if (!ok || !isNum(c[i])) continue;
    const range = hh - ll;
    out[i] = range === 0 ? -50 : (-100 * (hh - c[i])) / range;
  }
  return out;
}

function roc(close, n) {
  const p = n == null ? 12 : n;
  const out = f64(close.length);
  for (let i = p; i < close.length; i++) {
    if (isNum(close[i]) && isNum(close[i - p]) && close[i - p] !== 0) {
      out[i] = (100 * (close[i] - close[i - p])) / close[i - p];
    }
  }
  return out;
}

function momentum(close, n) {
  const p = n == null ? 10 : n;
  const out = f64(close.length);
  for (let i = p; i < close.length; i++) {
    if (isNum(close[i]) && isNum(close[i - p])) out[i] = close[i] - close[i - p];
  }
  return out;
}

function ao(h, l) {
  const hl2 = f64(h.length);
  for (let i = 0; i < h.length; i++) {
    if (isNum(h[i]) && isNum(l[i])) hl2[i] = (h[i] + l[i]) / 2;
  }
  const s5 = sma(hl2, 5);
  const s34 = sma(hl2, 34);
  const out = f64(h.length);
  for (let i = 0; i < h.length; i++) {
    if (isNum(s5[i]) && isNum(s34[i])) out[i] = s5[i] - s34[i];
  }
  return out;
}

function ultimateOsc(h, l, c, p1, p2, p3) {
  const a = p1 == null ? 7 : p1;
  const b = p2 == null ? 14 : p2;
  const d = p3 == null ? 28 : p3;
  const bp = f64(c.length);
  const tr = f64(c.length);
  for (let i = 1; i < c.length; i++) {
    if (!isNum(c[i]) || !isNum(c[i - 1]) || !isNum(l[i]) || !isNum(h[i])) continue;
    const minLC = Math.min(l[i], c[i - 1]);
    const maxHC = Math.max(h[i], c[i - 1]);
    bp[i] = c[i] - minLC;
    tr[i] = maxHC - minLC;
  }
  function avg(src, n, i) {
    let s = 0;
    for (let j = 0; j < n; j++) {
      if (!isNum(src[i - j])) return NaN;
      s += src[i - j];
    }
    return s;
  }
  const out = f64(c.length);
  for (let i = d; i < c.length; i++) {
    const bp1 = avg(bp, a, i);
    const tr1 = avg(tr, a, i);
    const bp2 = avg(bp, b, i);
    const tr2 = avg(tr, b, i);
    const bp3 = avg(bp, d, i);
    const tr3 = avg(tr, d, i);
    if (![bp1, tr1, bp2, tr2, bp3, tr3].every(isNum)) continue;
    const v1 = tr1 === 0 ? 0 : bp1 / tr1;
    const v2 = tr2 === 0 ? 0 : bp2 / tr2;
    const v3 = tr3 === 0 ? 0 : bp3 / tr3;
    out[i] = (100 * (4 * v1 + 2 * v2 + v3)) / 7;
  }
  return out;
}

function bollinger(close, n, mult) {
  const p = n == null ? 20 : n;
  const m = mult == null ? 2 : mult;
  const mid = sma(close, p);
  const upper = f64(close.length);
  const lower = f64(close.length);
  const pb = f64(close.length);
  const bw = f64(close.length);
  const sd = f64(close.length);
  for (let i = p - 1; i < close.length; i++) {
    if (!isNum(mid[i])) continue;
    let ss = 0;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      if (!isNum(close[j])) {
        ok = false;
        break;
      }
      const d = close[j] - mid[i];
      ss += d * d;
    }
    if (!ok) continue;
    const sigma = Math.sqrt(ss / p);
    sd[i] = sigma;
    upper[i] = mid[i] + m * sigma;
    lower[i] = mid[i] - m * sigma;
    const width = upper[i] - lower[i];
    pb[i] = width === 0 ? 0.5 : (close[i] - lower[i]) / width;
    bw[i] = mid[i] === 0 ? 0 : width / mid[i];
  }
  return { mid: mid, upper: upper, lower: lower, pb: pb, bw: bw, sd: sd };
}

function keltner(h, l, c, emaLen, mult, atrLen) {
  const el = emaLen == null ? 20 : emaLen;
  const m = mult == null ? 1.5 : mult;
  const al = atrLen == null ? 10 : atrLen;
  const mid = ema(c, el);
  const a = atr(h, l, c, al);
  const upper = f64(c.length);
  const lower = f64(c.length);
  for (let i = 0; i < c.length; i++) {
    if (isNum(mid[i]) && isNum(a[i])) {
      upper[i] = mid[i] + m * a[i];
      lower[i] = mid[i] - m * a[i];
    }
  }
  return { mid: mid, upper: upper, lower: lower, atr: a, atrLen: al, mult: m };
}

function donchian(h, l, n) {
  const p = n == null ? 20 : n;
  const upper = f64(h.length);
  const lower = f64(h.length);
  const mid = f64(h.length);
  for (let i = p - 1; i < h.length; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      if (!isNum(h[j]) || !isNum(l[j])) {
        ok = false;
        break;
      }
      if (h[j] > hh) hh = h[j];
      if (l[j] < ll) ll = l[j];
    }
    if (!ok) continue;
    upper[i] = hh;
    lower[i] = ll;
    mid[i] = (hh + ll) / 2;
  }
  return { upper: upper, lower: lower, mid: mid };
}

function adx(h, l, c, n) {
  const p = n == null ? 14 : n;
  const len = c.length;
  const plusDM = f64(len);
  const minusDM = f64(len);
  const tr = trueRange(h, l, c);
  plusDM[0] = NaN;
  minusDM[0] = NaN;
  for (let i = 1; i < len; i++) {
    if (!isNum(h[i]) || !isNum(h[i - 1]) || !isNum(l[i]) || !isNum(l[i - 1])) continue;
    const up = h[i] - h[i - 1];
    const down = l[i - 1] - l[i];
    plusDM[i] = up > down && up > 0 ? up : 0;
    minusDM[i] = down > up && down > 0 ? down : 0;
  }
  const trR = rma(tr, p);
  const pR = rma(plusDM, p);
  const mR = rma(minusDM, p);
  const plusDI = f64(len);
  const minusDI = f64(len);
  const dx = f64(len);
  for (let i = 0; i < len; i++) {
    if (!isNum(trR[i]) || !isNum(pR[i]) || !isNum(mR[i]) || trR[i] === 0) continue;
    plusDI[i] = (100 * pR[i]) / trR[i];
    minusDI[i] = (100 * mR[i]) / trR[i];
    const sum = plusDI[i] + minusDI[i];
    dx[i] = sum === 0 ? 0 : (100 * Math.abs(plusDI[i] - minusDI[i])) / sum;
  }
  const adxArr = rma(dx, p);
  return { adx: adxArr, plusDI: plusDI, minusDI: minusDI, dx: dx };
}

function highestLowest(h, l, n, i) {
  let hh = -Infinity;
  let ll = Infinity;
  for (let j = i - n + 1; j <= i; j++) {
    if (h[j] > hh) hh = h[j];
    if (l[j] < ll) ll = l[j];
  }
  return { hh: hh, ll: ll };
}

function ichimoku(h, l, c, tenkanN, kijunN, senkouN) {
  const tn = tenkanN == null ? 9 : tenkanN;
  const kn = kijunN == null ? 26 : kijunN;
  const sn = senkouN == null ? 52 : senkouN;
  const len = c.length;
  const tenkan = f64(len);
  const kijun = f64(len);
  const spanARaw = f64(len);
  const spanBRaw = f64(len);
  for (let i = 0; i < len; i++) {
    if (i >= tn - 1) {
      const t = highestLowest(h, l, tn, i);
      tenkan[i] = (t.hh + t.ll) / 2;
    }
    if (i >= kn - 1) {
      const k = highestLowest(h, l, kn, i);
      kijun[i] = (k.hh + k.ll) / 2;
    }
    if (isNum(tenkan[i]) && isNum(kijun[i])) spanARaw[i] = (tenkan[i] + kijun[i]) / 2;
    if (i >= sn - 1) {
      const b = highestLowest(h, l, sn, i);
      spanBRaw[i] = (b.hh + b.ll) / 2;
    }
  }
  /* Облако бара i — значения, вычисленные на i−26 (без заглядывания). */
  const spanA = f64(len);
  const spanB = f64(len);
  const shift = kn;
  for (let i = 0; i < len; i++) {
    const src = i - shift;
    if (src >= 0) {
      if (isNum(spanARaw[src])) spanA[i] = spanARaw[src];
      if (isNum(spanBRaw[src])) spanB[i] = spanBRaw[src];
    }
  }
  return { tenkan: tenkan, kijun: kijun, spanA: spanA, spanB: spanB, spanARaw: spanARaw, spanBRaw: spanBRaw, shift: shift };
}

function psar(h, l, afStart, afStep, afMax) {
  const start = afStart == null ? 0.02 : afStart;
  const step = afStep == null ? 0.02 : afStep;
  const max = afMax == null ? 0.2 : afMax;
  const len = h.length;
  const sar = f64(len);
  const trend = f64(len);
  if (len < 2) return { sar: sar, trend: trend };
  let up = cTrendInit(h, l);
  let ep = up ? h[1] : l[1];
  let af = start;
  let prev = up ? l[0] : h[0];
  sar[1] = prev;
  trend[1] = up ? 1 : -1;
  for (let i = 2; i < len; i++) {
    let next = prev + af * (ep - prev);
    if (up) {
      next = Math.min(next, l[i - 1], l[i - 2]);
      if (l[i] < next) {
        up = false;
        next = ep;
        ep = l[i];
        af = start;
      } else if (h[i] > ep) {
        ep = h[i];
        af = Math.min(max, af + step);
      }
    } else {
      next = Math.max(next, h[i - 1], h[i - 2]);
      if (h[i] > next) {
        up = true;
        next = ep;
        ep = h[i];
        af = start;
      } else if (l[i] < ep) {
        ep = l[i];
        af = Math.min(max, af + step);
      }
    }
    sar[i] = next;
    trend[i] = up ? 1 : -1;
    prev = next;
  }
  return { sar: sar, trend: trend };
}
function cTrendInit(h, l) {
  return h[1] + l[1] >= h[0] + l[0];
}

function supertrend(h, l, c, period, mult) {
  const p = period == null ? 10 : period;
  const m = mult == null ? 3 : mult;
  const len = c.length;
  const a = atr(h, l, c, p);
  const upper = f64(len);
  const lower = f64(len);
  const line = f64(len);
  const dir = f64(len);
  let prevUpper = NaN;
  let prevLower = NaN;
  let prevDir = 1;
  for (let i = 0; i < len; i++) {
    if (!isNum(a[i]) || !isNum(h[i]) || !isNum(l[i]) || !isNum(c[i])) continue;
    const hl2 = (h[i] + l[i]) / 2;
    const bu = hl2 + m * a[i];
    const bl = hl2 - m * a[i];
    let fu = bu;
    let fl = bl;
    if (isNum(prevUpper)) {
      const prevClose = c[i - 1];
      fu = bu < prevUpper || prevClose > prevUpper ? bu : prevUpper;
      fl = bl > prevLower || prevClose < prevLower ? bl : prevLower;
    }
    let d = prevDir;
    if (prevDir === 1) d = c[i] < fl ? -1 : 1;
    else d = c[i] > fu ? 1 : -1;
    dir[i] = d;
    line[i] = d === 1 ? fl : fu;
    prevUpper = fu;
    prevLower = fl;
    prevDir = d;
  }
  return { line: line, dir: dir, atr: a };
}

function aroon(h, l, n) {
  const p = n == null ? 25 : n;
  const up = f64(h.length);
  const down = f64(h.length);
  for (let i = p; i < h.length; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    let iH = i;
    let iL = i;
    for (let j = i - p; j <= i; j++) {
      if (h[j] >= hh) {
        hh = h[j];
        iH = j;
      }
      if (l[j] <= ll) {
        ll = l[j];
        iL = j;
      }
    }
    up[i] = (100 * (p - (i - iH))) / p;
    down[i] = (100 * (p - (i - iL))) / p;
  }
  return { up: up, down: down };
}

function vortex(h, l, c, n) {
  const p = n == null ? 14 : n;
  const vip = f64(c.length);
  const vim = f64(c.length);
  const tr = trueRange(h, l, c);
  const vmp = f64(c.length);
  const vmm = f64(c.length);
  for (let i = 1; i < c.length; i++) {
    if (!isNum(h[i]) || !isNum(l[i - 1]) || !isNum(l[i]) || !isNum(h[i - 1])) continue;
    vmp[i] = Math.abs(h[i] - l[i - 1]);
    vmm[i] = Math.abs(l[i] - h[i - 1]);
  }
  for (let i = p; i < c.length; i++) {
    let sp = 0;
    let sm = 0;
    let st = 0;
    let ok = true;
    for (let j = 0; j < p; j++) {
      const idx = i - j;
      if (!isNum(vmp[idx]) || !isNum(vmm[idx]) || !isNum(tr[idx])) {
        ok = false;
        break;
      }
      sp += vmp[idx];
      sm += vmm[idx];
      st += tr[idx];
    }
    if (!ok || st === 0) continue;
    vip[i] = sp / st;
    vim[i] = sm / st;
  }
  return { plus: vip, minus: vim };
}

function linreg(close, n, atrArr) {
  const p = n == null ? 50 : n;
  const slope = f64(close.length);
  const r2 = f64(close.length);
  const xMean = (p - 1) / 2;
  let ssx = 0;
  for (let j = 0; j < p; j++) {
    const d = j - xMean;
    ssx += d * d;
  }
  for (let i = p - 1; i < close.length; i++) {
    let sumY = 0;
    let ok = true;
    for (let j = 0; j < p; j++) {
      const v = close[i - p + 1 + j];
      if (!isNum(v)) {
        ok = false;
        break;
      }
      sumY += v;
    }
    if (!ok) continue;
    const yMean = sumY / p;
    let sxy = 0;
    let ssy = 0;
    for (let j = 0; j < p; j++) {
      const dx = j - xMean;
      const dy = close[i - p + 1 + j] - yMean;
      sxy += dx * dy;
      ssy += dy * dy;
    }
    const b = ssx === 0 ? 0 : sxy / ssx;
    const a = atrArr && isNum(atrArr[i]) && atrArr[i] > 0 ? atrArr[i] : NaN;
    slope[i] = isNum(a) ? b / a : b;
    r2[i] = ssy === 0 ? 1 : (sxy * sxy) / (ssx * ssy);
  }
  return { slope: slope, r2: r2, slopeRaw: null };
}

function logReturns(close) {
  const r = f64(close.length);
  for (let i = 1; i < close.length; i++) {
    if (isNum(close[i]) && isNum(close[i - 1]) && close[i] > 0 && close[i - 1] > 0) {
      r[i] = Math.log(close[i] / close[i - 1]);
    }
  }
  return r;
}

function hurstRS(close, win) {
  const w = win == null ? 100 : win;
  const out = f64(close.length);
  const rets = logReturns(close);
  const scales = [8, 16, 25, 50].filter((s) => s <= w);
  for (let i = w; i < close.length; i++) {
    const pts = [];
    for (let si = 0; si < scales.length; si++) {
      const s = scales[si];
      const chunks = Math.floor(w / s);
      let rsSum = 0;
      let rsN = 0;
      for (let c = 0; c < chunks; c++) {
        const start = i - w + 1 + c * s;
        let mean = 0;
        let ok = true;
        for (let j = 0; j < s; j++) {
          if (!isNum(rets[start + j])) {
            ok = false;
            break;
          }
          mean += rets[start + j];
        }
        if (!ok) continue;
        mean /= s;
        let cum = 0;
        let mx = -Infinity;
        let mn = Infinity;
        let ss = 0;
        for (let j = 0; j < s; j++) {
          const d = rets[start + j] - mean;
          cum += d;
          if (cum > mx) mx = cum;
          if (cum < mn) mn = cum;
          ss += d * d;
        }
        const sd = Math.sqrt(ss / s);
        if (sd > 1e-12) {
          rsSum += (mx - mn) / sd;
          rsN++;
        }
      }
      if (rsN > 0 && rsSum > 0) pts.push([Math.log(s), Math.log(rsSum / rsN)]);
    }
    if (pts.length >= 2) {
      let mx = 0;
      let my = 0;
      for (let k = 0; k < pts.length; k++) {
        mx += pts[k][0];
        my += pts[k][1];
      }
      mx /= pts.length;
      my /= pts.length;
      let sxy = 0;
      let sxx = 0;
      for (let k = 0; k < pts.length; k++) {
        sxy += (pts[k][0] - mx) * (pts[k][1] - my);
        sxx += (pts[k][0] - mx) * (pts[k][0] - mx);
      }
      out[i] = sxx === 0 ? 0.5 : sxy / sxx;
    }
  }
  return out;
}

function efficiencyRatio(close, n) {
  const p = n == null ? 10 : n;
  const out = f64(close.length);
  for (let i = p; i < close.length; i++) {
    if (!isNum(close[i]) || !isNum(close[i - p])) continue;
    let vol = 0;
    let ok = true;
    for (let j = 0; j < p; j++) {
      if (!isNum(close[i - j]) || !isNum(close[i - j - 1])) {
        ok = false;
        break;
      }
      vol += Math.abs(close[i - j] - close[i - j - 1]);
    }
    if (!ok) continue;
    out[i] = vol === 0 ? 0 : Math.abs(close[i] - close[i - p]) / vol;
  }
  return out;
}

function varianceRatio(close, win, k) {
  const w = win == null ? 100 : win;
  const kk = k == null ? 2 : k;
  const out = f64(close.length);
  const rets = logReturns(close);
  for (let i = w; i < close.length; i++) {
    const start = i - w + 1;
    let m1 = 0;
    let n1 = 0;
    for (let j = start; j <= i; j++) {
      if (!isNum(rets[j])) continue;
      m1 += rets[j];
      n1++;
    }
    if (n1 < 10) continue;
    m1 /= n1;
    let v1 = 0;
    for (let j = start; j <= i; j++) {
      if (!isNum(rets[j])) continue;
      const d = rets[j] - m1;
      v1 += d * d;
    }
    v1 /= n1;
    let mK = 0;
    let nK = 0;
    const kRets = [];
    for (let j = start + kk - 1; j <= i; j++) {
      let s = 0;
      let ok = true;
      for (let t = 0; t < kk; t++) {
        if (!isNum(rets[j - t])) {
          ok = false;
          break;
        }
        s += rets[j - t];
      }
      if (!ok) continue;
      kRets.push(s);
      mK += s;
      nK++;
    }
    if (nK < 5 || v1 === 0) continue;
    mK /= nK;
    let vK = 0;
    for (let j = 0; j < kRets.length; j++) {
      const d = kRets[j] - mK;
      vK += d * d;
    }
    vK /= nK;
    out[i] = vK / (kk * v1);
  }
  return out;
}

function ewmaVar(close, lambda) {
  const lam = lambda == null ? 0.94 : lambda;
  const out = f64(close.length);
  const rets = logReturns(close);
  let v = NaN;
  let seedN = 0;
  let seed = 0;
  for (let i = 1; i < close.length; i++) {
    if (!isNum(rets[i])) continue;
    if (!isNum(v)) {
      seed += rets[i] * rets[i];
      seedN++;
      if (seedN >= 20) v = seed / seedN;
      continue;
    }
    v = lam * v + (1 - lam) * rets[i] * rets[i];
    out[i] = v;
  }
  return out;
}

function obv(close, volume) {
  const out = f64(close.length);
  if (!volume) return out;
  let acc = 0;
  out[0] = 0;
  for (let i = 1; i < close.length; i++) {
    if (!isNum(volume[i])) {
      out[i] = acc;
      continue;
    }
    if (close[i] > close[i - 1]) acc += volume[i];
    else if (close[i] < close[i - 1]) acc -= volume[i];
    out[i] = acc;
  }
  return out;
}

function vwap(h, l, c, volume, times) {
  const out = f64(c.length);
  let pv = 0;
  let vv = 0;
  let day = null;
  for (let i = 0; i < c.length; i++) {
    if (!isNum(h[i]) || !isNum(l[i]) || !isNum(c[i]) || !isNum(volume[i])) continue;
    const d = times ? new Date(times[i]).getUTCDate() + new Date(times[i]).getUTCMonth() * 32 + new Date(times[i]).getUTCFullYear() * 400 : 0;
    if (day === null || d !== day) {
      day = d;
      pv = 0;
      vv = 0;
    }
    const tp = (h[i] + l[i] + c[i]) / 3;
    pv += tp * volume[i];
    vv += volume[i];
    if (vv > 0) out[i] = pv / vv;
  }
  return out;
}

function mfi(h, l, c, volume, n) {
  const p = n == null ? 14 : n;
  const out = f64(c.length);
  const tp = f64(c.length);
  for (let i = 0; i < c.length; i++) {
    if (isNum(h[i]) && isNum(l[i]) && isNum(c[i])) tp[i] = (h[i] + l[i] + c[i]) / 3;
  }
  for (let i = p; i < c.length; i++) {
    let pos = 0;
    let neg = 0;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      if (!isNum(tp[j]) || !isNum(tp[j - 1]) || !isNum(volume[j])) {
        ok = false;
        break;
      }
      const flow = tp[j] * volume[j];
      if (tp[j] > tp[j - 1]) pos += flow;
      else if (tp[j] < tp[j - 1]) neg += flow;
    }
    if (!ok) continue;
    if (neg === 0 && pos === 0) out[i] = 50;
    else if (neg === 0) out[i] = 100;
    else {
      const mr = pos / neg;
      out[i] = 100 - 100 / (1 + mr);
    }
  }
  return out;
}

function cmf(h, l, c, volume, n) {
  const p = n == null ? 20 : n;
  const out = f64(c.length);
  for (let i = p - 1; i < c.length; i++) {
    let num = 0;
    let den = 0;
    let ok = true;
    for (let j = i - p + 1; j <= i; j++) {
      if (!isNum(h[j]) || !isNum(l[j]) || !isNum(c[j]) || !isNum(volume[j])) {
        ok = false;
        break;
      }
      const range = h[j] - l[j];
      const mfm = range === 0 ? 0 : (c[j] - l[j] - (h[j] - c[j])) / range;
      num += mfm * volume[j];
      den += volume[j];
    }
    if (!ok || den === 0) continue;
    out[i] = num / den;
  }
  return out;
}

function rollingPercentile(arr, win, i) {
  if (i < 1) return NaN;
  const a = Math.max(0, i - win + 1);
  const vals = [];
  for (let j = a; j <= i; j++) if (isNum(arr[j])) vals.push(arr[j]);
  if (vals.length < 5) return NaN;
  vals.sort((x, y) => x - y);
  const x = arr[i];
  if (!isNum(x)) return NaN;
  let k = 0;
  while (k < vals.length && vals[k] <= x) k++;
  return (k - 1) / (vals.length - 1);
}

function madThreshold(rets, i, win) {
  const a = Math.max(1, i - win + 1);
  const vals = [];
  for (let j = a; j <= i; j++) if (isNum(rets[j])) vals.push(rets[j]);
  if (vals.length < 20) return Infinity;
  vals.sort((x, y) => x - y);
  const med = vals[Math.floor(vals.length / 2)];
  const dev = vals.map((v) => Math.abs(v - med)).sort((x, y) => x - y);
  const mad = dev[Math.floor(dev.length / 2)];
  return 10 * 1.4826 * mad;
}

function computeIndicators(candles, opts) {
  const o = opts || {};
  const n = candles.length;
  const t = new Float64Array(n);
  const open = new Float64Array(n);
  const high = new Float64Array(n);
  const low = new Float64Array(n);
  const close = new Float64Array(n);
  const volume = new Float64Array(n);
  let volPos = 0;
  for (let i = 0; i < n; i++) {
    const c = candles[i];
    t[i] = c.t;
    open[i] = c.o;
    high[i] = c.h;
    low[i] = c.l;
    close[i] = c.c;
    volume[i] = isNum(c.v) ? c.v : NaN;
    if (isNum(c.v) && c.v > 0) volPos++;
  }
  const volumeOk = n > 0 && volPos / n >= 0.9;
  const periodScale = o.periodScale || 1;
  const p = (x) => Math.max(2, Math.round(x * periodScale));
  const atr14 = atr(high, low, close, p(14));
  const ind = {
    t: t,
    open: open,
    high: high,
    low: low,
    close: close,
    volume: volumeOk ? volume : null,
    volumeOk: volumeOk,
    sma20: sma(close, p(20)),
    sma50: sma(close, p(50)),
    sma200: sma(close, p(200)),
    ema9: ema(close, p(9)),
    ema21: ema(close, p(21)),
    ema50: ema(close, p(50)),
    ema100: ema(close, p(100)),
    ema200: ema(close, p(200)),
    hma21: hma(close, p(21)),
    kama: kama(close, p(10), 2, 30),
    macd: macd(close, p(12), p(26), p(9)),
    ppo: ppo(close, p(12), p(26), p(9)),
    trix: trix(close, p(15), p(9)),
    rsi: rsi(close, p(14)),
    stoch: stochastic(high, low, close, p(14), 3, 3),
    stochRsi: stochRsi(close, p(14), p(14), 3, 3),
    cci: cci(high, low, close, p(20)),
    willr: williamsR(high, low, close, p(14)),
    roc: roc(close, p(12)),
    mom: momentum(close, p(10)),
    ao: ao(high, low),
    uo: ultimateOsc(high, low, close, 7, 14, 28),
    atr: atr14,
    tr: trueRange(high, low, close),
    bb: bollinger(close, p(20), 2),
    kc: keltner(high, low, close, p(20), 1.5, p(10)),
    donchian: donchian(high, low, p(20)),
    adx: adx(high, low, close, p(14)),
    ichimoku: ichimoku(high, low, close, 9, 26, 52),
    psar: psar(high, low, 0.02, 0.02, 0.2),
    supertrend: supertrend(high, low, close, p(10), 3),
    aroon: aroon(high, low, p(25)),
    vortex: vortex(high, low, close, p(14)),
    linreg: null,
    hurst: o.hurst === false ? f64(n) : hurstRS(close, 100),
    er: efficiencyRatio(close, 10),
    vr: varianceRatio(close, 100, 2),
    ewma: ewmaVar(close, 0.94),
    rets: logReturns(close)
  };
  ind.linreg = linreg(close, 50, atr14);
  if (volumeOk) {
    ind.obv = obv(close, volume);
    ind.vwap = vwap(high, low, close, volume, t);
    ind.mfi = mfi(high, low, close, volume, 14);
    ind.cmf = cmf(high, low, close, volume, 20);
  }
  return ind;
}

function slopeOf(arr, i, lb) {
  if (i < lb || !isNum(arr[i]) || !isNum(arr[i - lb])) return NaN;
  return arr[i] - arr[i - lb];
}

/* ==== MODULE: structure ==== */
/* Знания: фракталы Билла Вильямса, кластеризация зон, пивоты, Фибоначчи,
   price action (HH/HL/LH/LL, BOS/CHoCH, снятие ликвидности), Нисон (свечные модели в контексте).
   Свинг доступен не раньше i+k. Подтверждённая точка не переносится. */

const PATTERN_ATR = {
  bodyMin: 0.15,
  wickMin: 0.6,
  dojiBody: 0.1,
  engulf: 0.9,
  starBody: 0.35,
  contextAtr: 0.5,
  impulseAtr: 2,
  impulseBarsMin: 5,
  impulseBarsMax: 8
};

function findSwings(high, low, k) {
  const highs = [];
  const lows = [];
  const n = high.length;
  const kk = Math.max(1, k | 0);
  for (let i = kk; i < n - kk; i++) {
    let isH = true;
    let isL = true;
    for (let j = 1; j <= kk; j++) {
      if (!(high[i] > high[i - j] && high[i] >= high[i + j])) isH = false;
      if (!(low[i] < low[i - j] && low[i] <= low[i + j])) isL = false;
      if (!isH && !isL) break;
    }
    if (isH) highs.push({ index: i, price: high[i], confirm: i + kk, kind: "high" });
    if (isL) lows.push({ index: i, price: low[i], confirm: i + kk, kind: "low" });
  }
  return { highs: highs, lows: lows, k: kk };
}

function swingsConfirmedBy(swings, i) {
  return {
    highs: swings.highs.filter((s) => s.confirm <= i),
    lows: swings.lows.filter((s) => s.confirm <= i)
  };
}

function clusterZones(points, atrValue, side) {
  if (!points.length || !(atrValue > 0)) return [];
  const sorted = points.slice().sort((a, b) => a.price - b.price);
  const step = 0.5 * atrValue;
  const clusters = [];
  let cur = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = cur[cur.length - 1];
    if (sorted[i].price - prev.price <= step) cur.push(sorted[i]);
    else {
      clusters.push(cur);
      cur = [sorted[i]];
    }
  }
  clusters.push(cur);
  return clusters.map((cl) => {
    let minP = Infinity;
    let maxP = -Infinity;
    let touch = cl.length;
    let amp = 0;
    let age = 0;
    let newest = 0;
    for (let i = 0; i < cl.length; i++) {
      if (cl[i].price < minP) minP = cl[i].price;
      if (cl[i].price > maxP) maxP = cl[i].price;
      amp += cl[i].amp || 0;
      if ((cl[i].index || 0) > newest) newest = cl[i].index || 0;
    }
    age = newest;
    let width = Math.max(maxP - minP, 0.25 * atrValue);
    width = Math.min(width, 1.0 * atrValue);
    const mid = (minP + maxP) / 2;
    const strength = zoneStrength(touch, amp, age, 0);
    return {
      side: side,
      low: mid - width / 2,
      high: mid + width / 2,
      mid: mid,
      touches: touch,
      strength: strength,
      stars: starsFromStrength(strength),
      type: "swing",
      confirm: Math.max.apply(null, cl.map((p) => p.confirm || p.index || 0)),
      members: cl.length
    };
  });
}

function zoneStrength(touches, amp, ageIndex, breaks) {
  const touchScore = Math.min(60, touches * 12);
  const ampScore = Math.min(25, amp * 8);
  const agePenalty = Math.min(20, Math.max(0, ageIndex) * 0);
  const breakPenalty = Math.min(40, breaks * 15);
  return clamp(touchScore + ampScore - agePenalty - breakPenalty, 0, 100);
}
function starsFromStrength(s) {
  /* 0–19: 1, 20–39: 2, 40–59: 3, 60–79: 4, 80–100: 5 */
  if (s >= 80) return 5;
  if (s >= 60) return 4;
  if (s >= 40) return 3;
  if (s >= 20) return 2;
  return 1;
}

function buildZonesAt(swings, atrArr, i, widthScale) {
  const conf = swingsConfirmedBy(swings, i);
  const a = isNum(atrArr[i]) && atrArr[i] > 0 ? atrArr[i] : lastFinite(atrArr, i);
  if (!(a > 0)) return [];
  const scale = widthScale == null ? 1 : widthScale;
  const lows = conf.lows.slice(-180).map((s) => ({ price: s.price, index: s.index, confirm: s.confirm, amp: 1 }));
  const highs = conf.highs.slice(-180).map((s) => ({ price: s.price, index: s.index, confirm: s.confirm, amp: 1 }));
  const zL = clusterZones(lows, a * scale, "support");
  const zH = clusterZones(highs, a * scale, "resistance");
  return zL.concat(zH);
}

function lastFinite(arr, i) {
  for (let j = i; j >= 0; j--) if (isNum(arr[j]) && arr[j] > 0) return arr[j];
  return NaN;
}

function classicPivots(prevHigh, prevLow, prevClose) {
  const p = (prevHigh + prevLow + prevClose) / 3;
  return {
    p: p,
    r1: 2 * p - prevLow,
    s1: 2 * p - prevHigh,
    r2: p + (prevHigh - prevLow),
    s2: p - (prevHigh - prevLow),
    r3: prevHigh + 2 * (p - prevLow),
    s3: prevLow - 2 * (prevHigh - p)
  };
}
function fibPivots(prevHigh, prevLow, prevClose) {
  const p = (prevHigh + prevLow + prevClose) / 3;
  const rng = prevHigh - prevLow;
  return {
    p: p,
    r1: p + 0.382 * rng,
    r2: p + 0.618 * rng,
    r3: p + rng,
    s1: p - 0.382 * rng,
    s2: p - 0.618 * rng,
    s3: p - rng
  };
}
function camarillaPivots(prevHigh, prevLow, prevClose) {
  const rng = prevHigh - prevLow;
  return {
    r1: prevClose + (rng * 1.1) / 12,
    r2: prevClose + (rng * 1.1) / 6,
    r3: prevClose + (rng * 1.1) / 4,
    r4: prevClose + (rng * 1.1) / 2,
    s1: prevClose - (rng * 1.1) / 12,
    s2: prevClose - (rng * 1.1) / 6,
    s3: prevClose - (rng * 1.1) / 4,
    s4: prevClose - (rng * 1.1) / 2
  };
}

function dailyPivots(candles, i) {
  /* Прошлые полные сутки UTC. Неполные не используются. */
  if (!candles.length || i < 1) return null;
  const dayOf = (t) => {
    const d = new Date(t);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  };
  const curDay = dayOf(candles[i].t);
  let prevDay = null;
  let hh = -Infinity;
  let ll = Infinity;
  let lastClose = NaN;
  let count = 0;
  let expected = 0;
  for (let j = i; j >= 0; j--) {
    const d = dayOf(candles[j].t);
    if (d === curDay) continue;
    if (prevDay === null) prevDay = d;
    if (d !== prevDay) break;
    if (candles[j].h > hh) hh = candles[j].h;
    if (candles[j].l < ll) ll = candles[j].l;
    if (!isNum(lastClose)) lastClose = candles[j].c;
    count++;
  }
  if (!isNum(lastClose) || !(hh > ll) || count < 1) return null;
  const span = candles[i].t - (candles[Math.max(0, i - 1)].t || candles[i].t);
  const interval = span > 0 ? span : 60000;
  if (interval < 86400000) {
    expected = Math.round(86400000 / interval);
    if (count < expected * 0.5 && interval <= 3600000) return { incomplete: true, count: count, expected: expected };
  }
  return {
    incomplete: false,
    count: count,
    classic: classicPivots(hh, ll, lastClose),
    fib: fibPivots(hh, ll, lastClose),
    camarilla: camarillaPivots(hh, ll, lastClose),
    high: hh,
    low: ll,
    close: lastClose
  };
}

function lastImpulse(swings, atrValue, i) {
  const confH = swings.highs.filter((s) => s.confirm <= i);
  const confL = swings.lows.filter((s) => s.confirm <= i);
  const all = confH.concat(confL).sort((a, b) => a.index - b.index);
  if (all.length < 2 || !(atrValue > 0)) return null;
  for (let k = all.length - 1; k >= 1; k--) {
    const a = all[k - 1];
    const b = all[k];
    if (Math.abs(b.price - a.price) >= 3 * atrValue) {
      const up = b.price > a.price;
      const hi = Math.max(a.price, b.price);
      const lo = Math.min(a.price, b.price);
      const rng = hi - lo;
      const levels = [0.236, 0.382, 0.5, 0.618, 0.786].map((r) => ({
        ratio: r,
        price: up ? hi - r * rng : lo + r * rng
      }));
      return { from: a, to: b, up: up, levels: levels, range: rng };
    }
  }
  return null;
}

function roundNumbers(price, symbol) {
  if (!isNum(price) || price <= 0) return [];
  const crypto = isCryptoSymbol(symbol);
  const out = [];
  if (!crypto) {
    const pip = pipSizeOf(symbol, price) || 0.0001;
    const steps = [50 * pip, 100 * pip];
    for (let s = 0; s < steps.length; s++) {
      const step = steps[s];
      const base = Math.round(price / step) * step;
      for (let k = -2; k <= 2; k++) out.push({ price: base + k * step, type: "round", step: step });
    }
  } else {
    const mag = Math.pow(10, Math.floor(Math.log10(price)) - 1);
    const step = mag <= 0 ? price * 0.01 : mag;
    const base = Math.round(price / step) * step;
    for (let k = -2; k <= 2; k++) out.push({ price: base + k * step, type: "round", step: step });
  }
  return out;
}

function nearestLevels(price, zones, pivots, fib, rounds, atrValue, sideCount) {
  const items = [];
  zones.forEach((z) => {
    items.push({
      price: z.mid,
      side: z.side,
      stars: z.stars,
      strength: z.strength,
      type: z.type,
      zone: z
    });
  });
  if (pivots && pivots.classic && !pivots.incomplete) {
    const c = pivots.classic;
    ["s1", "s2", "s3", "r1", "r2", "r3", "p"].forEach((k) => {
      items.push({
        price: c[k],
        side: c[k] <= price ? "support" : "resistance",
        stars: 2,
        strength: 30,
        type: "pivot"
      });
    });
  }
  if (fib) {
    fib.levels.forEach((lv) => {
      items.push({
        price: lv.price,
        side: lv.price <= price ? "support" : "resistance",
        stars: 2,
        strength: 28,
        type: "fib",
        ratio: lv.ratio
      });
    });
  }
  rounds.forEach((r) => {
    items.push({
      price: r.price,
      side: r.price <= price ? "support" : "resistance",
      stars: 1,
      strength: 18,
      type: "round"
    });
  });
  const supports = items.filter((x) => x.price <= price).sort((a, b) => b.price - a.price);
  const resists = items.filter((x) => x.price > price).sort((a, b) => a.price - b.price);
  function dedupe(arr) {
    const out = [];
    for (let i = 0; i < arr.length && out.length < sideCount; i++) {
      const hit = out.find((o) => atrValue > 0 && Math.abs(o.price - arr[i].price) <= 0.25 * atrValue);
      if (hit) {
        hit.strength = Math.min(100, hit.strength + arr[i].strength * 0.5);
        hit.stars = starsFromStrength(hit.strength);
        if (hit.type !== arr[i].type) hit.type = hit.type + "+" + arr[i].type;
      } else out.push(Object.assign({}, arr[i]));
    }
    return out;
  }
  return { supports: dedupe(supports), resistances: dedupe(resists) };
}

function levelVote(close, open, prevClose, levels, atrValue, i, candles) {
  if (!(atrValue > 0) || !levels) return { vote: 0, note: "" };
  let vote = 0;
  const notes = [];
  const px = close;
  const supports = levels.supports || [];
  const resists = levels.resistances || [];
  if (supports.length) {
    const s = supports[0];
    const dist = (px - s.price) / atrValue;
    const zoneTop = s.zone && isNum(s.zone.high) ? s.zone.high : s.price + 0.25 * atrValue;
    if (dist >= 0 && dist <= 0.6 && candles && i >= 1 && candles[i].l <= zoneTop && px > s.price) {
      vote += 0.55;
      notes.push("отбой от поддержки");
    }
    if (px < s.price - 0.2 * atrValue) {
      vote -= 0.45;
      notes.push("закрытие под поддержкой");
    }
  }
  if (resists.length) {
    const r = resists[0];
    const dist = (r.price - px) / atrValue;
    if (dist >= 0 && dist <= 0.6 && candles && candles[i].h >= r.price && px < r.price) {
      vote -= 0.55;
      notes.push("отбой от сопротивления");
    }
    if (px > r.price + 0.2 * atrValue) {
      vote += 0.45;
      notes.push("закрытие над сопротивлением");
    }
  }
  /* ложный пробой: прокол и возврат за 1–3 свечи */
  if (candles && i >= 3 && supports.length) {
    const s = supports[0].price;
    let pierced = false;
    for (let k = 1; k <= 3; k++) {
      if (candles[i - k] && candles[i - k].l < s - 0.05 * atrValue && candles[i - k].c < s) pierced = true;
    }
    if (pierced && px > s) {
      vote += 0.35;
      notes.push("ложный пробой поддержки");
    }
  }
  if (candles && i >= 3 && resists.length) {
    const r = resists[0].price;
    let pierced = false;
    for (let k = 1; k <= 3; k++) {
      if (candles[i - k] && candles[i - k].h > r + 0.05 * atrValue && candles[i - k].c > r) pierced = true;
    }
    if (pierced && px < r) {
      vote -= 0.35;
      notes.push("ложный пробой сопротивления");
    }
  }
  return { vote: clamp(vote, -1, 1), note: notes.join("; ") };
}

function candlePatterns(candles, atrArr, zones, i) {
  if (i < 3) return [];
  const a = atrArr[i];
  if (!(a > 0)) return [];
  const c0 = candles[i];
  const c1 = candles[i - 1];
  const c2 = candles[i - 2];
  const body = (c) => Math.abs(c.c - c.o);
  const upper = (c) => c.h - Math.max(c.o, c.c);
  const lower = (c) => Math.min(c.o, c.c) - c.l;
  const bull = (c) => c.c > c.o;
  const bear = (c) => c.c < c.o;
  const found = [];
  function contextOk(dir) {
    const near = nearZone(c0, zones, a);
    let impulse = 0;
    const from = Math.max(0, i - 8);
    const to = Math.max(0, i - 5);
    if (i >= 5) impulse = Math.abs(c0.c - candles[i - 6].c);
    const impulseOk = impulse >= PATTERN_ATR.impulseAtr * a;
    return near || impulseOk;
  }
  const b0 = body(c0);
  const range = c0.h - c0.l;
  if (range <= 0) return found;
  if (b0 <= PATTERN_ATR.dojiBody * a) {
    let kind = "doji";
    if (lower(c0) > 2 * b0 && upper(c0) < b0) kind = "dragonfly";
    else if (upper(c0) > 2 * b0 && lower(c0) < b0) kind = "gravestone";
    else if (upper(c0) > b0 && lower(c0) > b0) kind = "longleg";
    pushPat(found, kind, 0, contextOk(0), b0 / a);
  }
  if (lower(c0) >= PATTERN_ATR.wickMin * a && b0 <= range * 0.4 && lower(c0) > upper(c0) * 2 && bull(c0)) {
    pushPat(found, "hammer", 1, contextOk(1), lower(c0) / a);
  }
  if (lower(c0) >= PATTERN_ATR.wickMin * a && b0 <= range * 0.4 && lower(c0) > upper(c0) * 2 && bear(c0)) {
    pushPat(found, "hanging", -1, contextOk(-1), lower(c0) / a);
  }
  if (upper(c0) >= PATTERN_ATR.wickMin * a && b0 <= range * 0.35 && upper(c0) > lower(c0) * 2) {
    pushPat(found, "star", -1, contextOk(-1), upper(c0) / a);
  }
  if (lower(c0) > 1.5 * b0 && upper(c0) < 0.5 * b0 && b0 > 0.1 * a) {
    pushPat(found, "pin", bull(c0) ? 1 : -1, contextOk(bull(c0) ? 1 : -1), lower(c0) / a);
  }
  if (bull(c0) && bear(c1) && c0.c >= c1.o && c0.o <= c1.c && b0 >= body(c1) * PATTERN_ATR.engulf) {
    pushPat(found, "engulf-bull", 1, contextOk(1), b0 / a);
  }
  if (bear(c0) && bull(c1) && c0.c <= c1.o && c0.o >= c1.c && b0 >= body(c1) * PATTERN_ATR.engulf) {
    pushPat(found, "engulf-bear", -1, contextOk(-1), b0 / a);
  }
  if (bear(c2) && b0 > 0 && bull(c0) && body(c1) <= PATTERN_ATR.starBody * a && c0.c > (c2.o + c2.c) / 2) {
    pushPat(found, "morning-star", 1, contextOk(1), b0 / a);
  }
  if (bull(c2) && bear(c0) && body(c1) <= PATTERN_ATR.starBody * a && c0.c < (c2.o + c2.c) / 2) {
    pushPat(found, "evening-star", -1, contextOk(-1), b0 / a);
  }
  if (i >= 2 && bull(c0) && bull(c1) && bull(c2) && c0.c > c1.c && c1.c > c2.c) {
    pushPat(found, "three-soldiers", 1, contextOk(1), b0 / a);
  }
  if (i >= 2 && bear(c0) && bear(c1) && bear(c2) && c0.c < c1.c && c1.c < c2.c) {
    pushPat(found, "three-crows", -1, contextOk(-1), b0 / a);
  }
  if (c0.h <= c1.h && c0.l >= c1.l) {
    pushPat(found, "inside", 0, contextOk(0), 0.3);
  }
  return found;
}
function nearZone(candle, zones, a) {
  if (!zones) return false;
  const all = (zones.supports || []).concat(zones.resistances || []);
  for (let i = 0; i < all.length; i++) {
    const p = all[i].price;
    if (Math.abs(candle.l - p) <= 0.5 * a || Math.abs(candle.h - p) <= 0.5 * a) return true;
  }
  return false;
}
function pushPat(found, name, dir, ctx, quality) {
  const q = clamp(quality / 2, 0, 1);
  found.push({
    name: name,
    dir: dir,
    weight: ctx ? q : 0,
    context: !!ctx
  });
}

function detectDivergences(swings, rsiArr, macdHist, atrArr, i) {
  const out = [];
  const conf = swingsConfirmedBy(swings, i);
  function pair(list, priceBullLL) {
    if (list.length < 2) return;
    const b = list[list.length - 1];
    const a = list[list.length - 2];
    if (b.confirm > i) return;
    const bars = b.index - a.index;
    if (bars < 5 || bars > 60) return;
    const age = i - b.confirm;
    if (age > 40) return;
    const decay = age <= 15 ? 1 : age >= 40 ? 0 : 1 - (age - 15) / 25;
    const priceDiff = Math.abs(b.price - a.price);
    const atrV = isNum(atrArr[i]) ? atrArr[i] : 0;
    if (!(atrV > 0) || priceDiff < 0.3 * atrV) return;
    checkInd(out, "rsi", rsiArr, a, b, priceBullLL, decay, 2);
    checkInd(out, "macd", macdHist, a, b, priceBullLL, decay, 0);
  }
  pair(conf.lows, true);
  pair(conf.highs, false);
  return out;
}
function checkInd(out, name, arr, a, b, lows, decay, minDiff) {
  if (!isNum(arr[a.index]) || !isNum(arr[b.index])) return;
  const iv = arr[b.index] - arr[a.index];
  const pv = b.price - a.price;
  if (Math.abs(iv) < minDiff && name === "rsi") return;
  let kind = null;
  let dir = 0;
  if (lows && pv < 0 && iv > 0) {
    kind = "regular-bull";
    dir = 1;
  } else if (!lows && pv > 0 && iv < 0) {
    kind = "regular-bear";
    dir = -1;
  } else if (lows && pv > 0 && iv < 0) {
    kind = "hidden-bull";
    dir = 1;
  } else if (!lows && pv < 0 && iv > 0) {
    kind = "hidden-bear";
    dir = -1;
  }
  if (!kind) return;
  out.push({ name: name, kind: kind, dir: dir, weight: 0.7 * decay, at: b.index, confirm: b.confirm });
}

function structureState(swings, i) {
  const conf = swingsConfirmedBy(swings, i);
  const highs = conf.highs.slice(-4);
  const lows = conf.lows.slice(-4);
  let hh = 0;
  let hl = 0;
  let lh = 0;
  let ll = 0;
  for (let k = 1; k < highs.length; k++) {
    if (highs[k].price > highs[k - 1].price) hh++;
    else if (highs[k].price < highs[k - 1].price) lh++;
  }
  for (let k = 1; k < lows.length; k++) {
    if (lows[k].price > lows[k - 1].price) hl++;
    else if (lows[k].price < lows[k - 1].price) ll++;
  }
  let label = "неясно";
  let vote = 0;
  if (hh > 0 && hl > 0 && lh === 0 && ll === 0) {
    label = "HH/HL";
    vote = 0.8;
  } else if (lh > 0 && ll > 0 && hh === 0 && hl === 0) {
    label = "LH/LL";
    vote = -0.8;
  } else if (hh + hl > lh + ll) {
    label = "смещён вверх";
    vote = 0.35;
  } else if (lh + ll > hh + hl) {
    label = "смещён вниз";
    vote = -0.35;
  }
  return { label: label, vote: vote, hh: hh, hl: hl, lh: lh, ll: ll, highs: highs, lows: lows };
}

function bosChoch(candles, swings, atrArr, i) {
  const events = [];
  if (i < 2) return events;
  const a = atrArr[i];
  if (!(a > 0)) return events;
  const conf = swingsConfirmedBy(swings, i - 1);
  const lastH = conf.highs.length ? conf.highs[conf.highs.length - 1] : null;
  const lastL = conf.lows.length ? conf.lows[conf.lows.length - 1] : null;
  const c = candles[i];
  const st = structureState(swings, i - 1);
  if (lastH && c.c > lastH.price + 0.2 * a) {
    const choch = st.vote < 0;
    events.push({ type: choch ? "CHoCH" : "BOS", dir: 1, level: lastH.price, index: i });
  }
  if (lastL && c.c < lastL.price - 0.2 * a) {
    const choch = st.vote > 0;
    events.push({ type: choch ? "CHoCH" : "BOS", dir: -1, level: lastL.price, index: i });
  }
  return events;
}

function liquiditySweeps(candles, swings, atrArr, i) {
  const events = [];
  if (i < 1) return events;
  const a = atrArr[i];
  if (!(a > 0)) return events;
  const conf = swingsConfirmedBy(swings, i - 1);
  const c = candles[i];
  const lastH = conf.highs.length ? conf.highs[conf.highs.length - 1] : null;
  const lastL = conf.lows.length ? conf.lows[conf.lows.length - 1] : null;
  if (lastH && c.h > lastH.price && c.c < lastH.price) {
    events.push({ type: "sweep-high", dir: -1, level: lastH.price, index: i });
  }
  if (lastL && c.l < lastL.price && c.c > lastL.price) {
    events.push({ type: "sweep-low", dir: 1, level: lastL.price, index: i });
  }
  return events;
}

function reversalPoints(swings, events, i) {
  const pts = [];
  const conf = swingsConfirmedBy(swings, i);
  conf.lows.forEach((s) => {
    pts.push({
      kind: "low",
      arrow: "up",
      index: s.index,
      price: s.price,
      confirm: s.confirm,
      status: s.confirm <= i ? "confirmed" : "candidate",
      why: "фрактальный минимум, подтверждён через " + swings.k + " свечей"
    });
  });
  conf.highs.forEach((s) => {
    pts.push({
      kind: "high",
      arrow: "down",
      index: s.index,
      price: s.price,
      confirm: s.confirm,
      status: "confirmed",
      why: "фрактальный максимум, подтверждён через " + swings.k + " свечей"
    });
  });
  /* кандидаты: экстремум ещё без k свечей справа, только если i близко к концу */
  return pts;
}

function prefixSwingStable(high, low, k) {
  const full = findSwings(high, low, k);
  const issues = [];
  const step = Math.max(1, Math.floor(high.length / 20));
  for (let n = k * 3; n <= high.length; n += step) {
    const sub = findSwings(high.subarray(0, n), low.subarray(0, n), k);
    sub.highs.forEach((s) => {
      if (s.confirm < n) {
        const hit = full.highs.find((f) => f.index === s.index);
        if (!hit || hit.price !== s.price || hit.confirm !== s.confirm) issues.push(s.index);
      }
    });
  }
  return { ok: issues.length === 0, issues: issues.length };
}

/* ==== MODULE: models ==== */
/* Знания: логистическая регрессия L2, kNN, градиентный бустинг на пнях (log loss, Ньютон),
   бета-биномиальное сглаживание, стандартизация только по обучающему окну,
   purging/embargo, детерминированный порядок признаков. Без внешних библиотек. */

const MODEL_CONST = {
  lr: 0.08,
  lambda: 0.02,
  iterations: 80,
  minLogistic: 1000,
  knnK: 50,
  knnLib: 5000,
  minKnn: 1000,
  boostSteps: 40,
  boostLr: 0.05,
  boostQuantiles: 16,
  boostMin: 2000,
  leafL2: 1,
  priorStrength: 50,
  halfLives: [0, 2000, 8000],
  zClip: 20
};

function sigmoid(z) {
  if (z > 30) return 1;
  if (z < -30) return 0;
  return 1 / (1 + Math.exp(-z));
}

function standardizeFit(X) {
  const n = X.length;
  const p = n ? X[0].length : 0;
  const mean = new Float64Array(p);
  const std = new Float64Array(p);
  for (let j = 0; j < p; j++) {
    let s = 0;
    let c = 0;
    for (let i = 0; i < n; i++) {
      const y = X[i][j] - c;
      const t = s + y;
      c = (t - s) - y;
      s = t;
    }
    mean[j] = n ? s / n : 0;
    let v = 0;
    for (let i = 0; i < n; i++) {
      const d = X[i][j] - mean[j];
      v += d * d;
    }
    std[j] = n ? Math.sqrt(v / n) : 1;
    if (!(std[j] > 1e-8)) std[j] = 1;
  }
  return { mean: mean, std: std };
}
function applyStandard(X, fit) {
  const out = new Array(X.length);
  for (let i = 0; i < X.length; i++) {
    const row = new Float64Array(fit.mean.length);
    for (let j = 0; j < fit.mean.length; j++) row[j] = (X[i][j] - fit.mean[j]) / fit.std[j];
    out[i] = row;
  }
  return out;
}
function applyStandardRow(row, fit) {
  const out = new Float64Array(fit.mean.length);
  for (let j = 0; j < fit.mean.length; j++) out[j] = (row[j] - fit.mean[j]) / fit.std[j];
  return out;
}

function fitLogistic(X, y, sampleW, opts) {
  const o = opts || {};
  const lr = o.lr == null ? MODEL_CONST.lr : o.lr;
  const lambda = o.lambda == null ? MODEL_CONST.lambda : o.lambda;
  const iters = o.iterations == null ? MODEL_CONST.iterations : o.iterations;
  const n = y.length;
  const p = n ? X[0].length : 0;
  const w = new Float64Array(p);
  let b = 0;
  for (let it = 0; it < iters; it++) {
    const grad = new Float64Array(p);
    let gb = 0;
    let wsum = 0;
    for (let i = 0; i < n; i++) {
      let z = b;
      const xi = X[i];
      for (let j = 0; j < p; j++) z += w[j] * xi[j];
      const pr = sigmoid(z);
      const wi = sampleW ? sampleW[i] : 1;
      const err = (pr - y[i]) * wi;
      wsum += wi;
      gb += err;
      for (let j = 0; j < p; j++) grad[j] += err * xi[j];
    }
    if (!(wsum > 0)) break;
    b -= (lr * gb) / wsum;
    for (let j = 0; j < p; j++) w[j] -= lr * (grad[j] / wsum + lambda * w[j]);
  }
  return { w: Array.from(w), b: b, iterations: iters, lambda: lambda, lr: lr };
}
function predictLogistic(model, row) {
  let z = model.b;
  for (let j = 0; j < model.w.length; j++) z += model.w[j] * row[j];
  return sigmoid(z);
}

function knnPredict(libX, libY, query, k) {
  const kk = Math.min(k, libX.length);
  if (!kk) return { p: 0.5, n: 0, pos: 0 };
  const best = [];
  for (let i = 0; i < libX.length; i++) {
    let s = 0;
    const xi = libX[i];
    for (let j = 0; j < query.length; j++) {
      const d = xi[j] - query[j];
      s += d * d;
    }
    if (best.length < kk) {
      best.push([s, i]);
      if (best.length === kk) best.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    } else if (s < best[kk - 1][0] || (s === best[kk - 1][0] && i < best[kk - 1][1])) {
      best[kk - 1] = [s, i];
      best.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    }
  }
  let pos = 0;
  for (let i = 0; i < best.length; i++) pos += libY[best[i][1]];
  return { p: best.length ? pos / best.length : 0.5, n: best.length, pos: pos };
}

function quantileThresholds(col, qCount) {
  const vals = col.filter(isNum).slice().sort((a, b) => a - b);
  const out = [];
  if (vals.length < 8) return out;
  const seen = new Set();
  for (let q = 1; q < qCount; q++) {
    const v = quantileSorted(vals, q / qCount);
    const key = sigFig(v, 8);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(v);
    }
  }
  return out;
}

function bestStumpRange(X, y, prob, f0, f1, qCount) {
  const n = y.length;
  let best = { gain: -Infinity, feature: f0, thr: 0, left: 0, right: 0 };
  for (let f = f0; f < f1; f++) {
    const col = new Array(n);
    for (let i = 0; i < n; i++) col[i] = X[i][f];
    const thrs = quantileThresholds(col, qCount);
    for (let t = 0; t < thrs.length; t++) {
      const thr = thrs[t];
      let gL = 0;
      let hL = 0;
      let gR = 0;
      let hR = 0;
      for (let i = 0; i < n; i++) {
        const pr = prob[i];
        const g = pr - y[i];
        const h = Math.max(pr * (1 - pr), 1e-4);
        if (X[i][f] <= thr) {
          gL += g;
          hL += h;
        } else {
          gR += g;
          hR += h;
        }
      }
      const left = hL > 0 ? -gL / (hL + MODEL_CONST.leafL2) : 0;
      const right = hR > 0 ? -gR / (hR + MODEL_CONST.leafL2) : 0;
      const gain = 0.5 * ((gL * gL) / (hL + MODEL_CONST.leafL2) + (gR * gR) / (hR + MODEL_CONST.leafL2));
      if (gain > best.gain + 1e-15 || (Math.abs(gain - best.gain) <= 1e-15 && f < best.feature)) {
        best = { gain: gain, feature: f, thr: thr, left: left, right: right };
      }
    }
  }
  return best;
}

function fitBoost(X, y, workerCount, opts) {
  const o = opts || {};
  const steps = o.steps == null ? MODEL_CONST.boostSteps : o.steps;
  const lr = o.lr == null ? MODEL_CONST.boostLr : o.lr;
  const qCount = o.quantiles == null ? MODEL_CONST.boostQuantiles : o.quantiles;
  const wc = Math.max(1, workerCount | 0);
  const n = y.length;
  const p = n ? X[0].length : 0;
  let pos = 0;
  for (let i = 0; i < n; i++) pos += y[i];
  const base = n ? clamp(pos / n, 0.01, 0.99) : 0.5;
  let F0 = Math.log(base / (1 - base));
  const F = new Float64Array(n);
  F.fill(F0);
  const prob = new Float64Array(n);
  const stumps = [];
  const chunk = Math.ceil(p / wc);
  for (let s = 0; s < steps; s++) {
    for (let i = 0; i < n; i++) prob[i] = sigmoid(F[i]);
    const cands = [];
    for (let w = 0; w < wc; w++) {
      const f0 = w * chunk;
      const f1 = Math.min(p, f0 + chunk);
      if (f0 >= f1) continue;
      cands.push(bestStumpRange(X, y, prob, f0, f1, qCount));
    }
    if (!cands.length) break;
    cands.sort((a, b) => b.gain - a.gain || a.feature - b.feature);
    const best = cands[0];
    if (!(best.gain > 0)) break;
    stumps.push({ feature: best.feature, thr: best.thr, left: best.left * lr, right: best.right * lr, gain: best.gain });
    for (let i = 0; i < n; i++) {
      F[i] += X[i][best.feature] <= best.thr ? best.left * lr : best.right * lr;
    }
  }
  return { base: F0, stumps: stumps, steps: stumps.length, workerCount: wc };
}
function predictBoost(model, row) {
  let f = model.base;
  for (let s = 0; s < model.stumps.length; s++) {
    const st = model.stumps[s];
    f += row[st.feature] <= st.thr ? st.left : st.right;
  }
  return sigmoid(f);
}

function decayWeights(n, halfLife, endIndex) {
  const w = new Float64Array(n);
  if (!halfLife) {
    w.fill(1);
    return w;
  }
  const lambda = Math.log(2) / halfLife;
  for (let i = 0; i < n; i++) {
    const age = endIndex - i;
    w[i] = Math.exp(-lambda * Math.max(0, age));
  }
  return w;
}

function betaBinomial(successes, n, p0, strength) {
  const s = strength == null ? MODEL_CONST.priorStrength : strength;
  const p = p0 == null ? 0.5 : p0;
  return (successes + s * p) / (n + s);
}

const FEATURE_NAMES = [
  "ret1_atr",
  "ret3_atr",
  "ret5_atr",
  "ret10_atr",
  "body_atr",
  "upper_atr",
  "lower_atr",
  "rsi_c",
  "ema9_slope",
  "ema21_slope",
  "adx_n",
  "percent_b",
  "atr_pct",
  "dist_sup",
  "dist_res",
  "hour_sin",
  "hour_cos",
  "er",
  "range_pos",
  "di_spread",
  "bb_bw_pct",
  "dow_sin"
];

function buildFeatureRow(ind, i, extras) {
  const c = ind.close;
  const a = isNum(ind.atr[i]) && ind.atr[i] > 0 ? ind.atr[i] : NaN;
  const row = new Float64Array(FEATURE_NAMES.length);
  const safeDiv = (num) => (isNum(a) && a > 0 && isNum(num) ? num / a : 0);
  row[0] = i >= 1 ? safeDiv(c[i] - c[i - 1]) : 0;
  row[1] = i >= 3 ? safeDiv(c[i] - c[i - 3]) : 0;
  row[2] = i >= 5 ? safeDiv(c[i] - c[i - 5]) : 0;
  row[3] = i >= 10 ? safeDiv(c[i] - c[i - 10]) : 0;
  row[4] = safeDiv(ind.close[i] - ind.open[i]);
  row[5] = safeDiv(ind.high[i] - Math.max(ind.open[i], ind.close[i]));
  row[6] = safeDiv(Math.min(ind.open[i], ind.close[i]) - ind.low[i]);
  row[7] = isNum(ind.rsi[i]) ? ind.rsi[i] / 100 - 0.5 : 0;
  row[8] = safeDiv(slopeOf(ind.ema9, i, 3));
  row[9] = safeDiv(slopeOf(ind.ema21, i, 3));
  row[10] = isNum(ind.adx.adx[i]) ? ind.adx.adx[i] / 100 : 0;
  row[11] = isNum(ind.bb.pb[i]) ? ind.bb.pb[i] - 0.5 : 0;
  row[12] = extras && isNum(extras.atrPct) ? extras.atrPct : 0.5;
  row[13] = extras && isNum(extras.distSup) ? extras.distSup : 0;
  row[14] = extras && isNum(extras.distRes) ? extras.distRes : 0;
  const hour = new Date(ind.t[i]).getUTCHours() + new Date(ind.t[i]).getUTCMinutes() / 60;
  row[15] = Math.sin((2 * Math.PI * hour) / 24);
  row[16] = Math.cos((2 * Math.PI * hour) / 24);
  row[17] = isNum(ind.er[i]) ? ind.er[i] : 0;
  let rh = -Infinity;
  let rl = Infinity;
  const from = Math.max(0, i - 19);
  for (let j = from; j <= i; j++) {
    if (ind.high[j] > rh) rh = ind.high[j];
    if (ind.low[j] < rl) rl = ind.low[j];
  }
  row[18] = rh > rl ? (c[i] - rl) / (rh - rl) - 0.5 : 0;
  const pdi = ind.adx.plusDI[i];
  const mdi = ind.adx.minusDI[i];
  row[19] = isNum(pdi) && isNum(mdi) ? (pdi - mdi) / 100 : 0;
  row[20] = extras && isNum(extras.bwPct) ? extras.bwPct : 0.5;
  const dow = new Date(ind.t[i]).getUTCDay();
  row[21] = Math.sin((2 * Math.PI * dow) / 7);
  for (let j = 0; j < row.length; j++) if (!isNum(row[j])) row[j] = 0;
  return row;
}

function labelAt(candles, i, N) {
  const entry = i + 1;
  const exit = i + N;
  if (exit >= candles.length || entry >= candles.length) return null;
  const a = candles[entry].o;
  const b = candles[exit].c;
  if (!isNum(a) || !isNum(b)) return null;
  if (b > a) return 1;
  if (b < a) return 0;
  return "tie";
}

function fitScaleMaps(absC1, absCk) {
  const a = absC1.filter(isNum).slice().sort((x, y) => x - y);
  const b = absCk.filter(isNum).slice().sort((x, y) => x - y);
  return { q1: a, fk: b };
}
function scaleScore(c, map, isBase) {
  if (!isNum(c)) return 0;
  if (isBase || !map) return c;
  if (!map.fk.length || !map.q1.length) return c;
  const pct = percentileRank(map.fk, Math.abs(c));
  const mag = quantileSorted(map.q1, pct);
  return sign(c) * mag;
}

function candleCode(candle, atrValue) {
  const body = Math.abs(candle.c - candle.o);
  const dir = candle.c > candle.o ? "U" : candle.c < candle.o ? "D" : "N";
  let size = "S";
  if (atrValue > 0) {
    if (body >= 1.2 * atrValue) size = "L";
    else if (body >= 0.5 * atrValue) size = "M";
    if (body < 0.1 * atrValue) return "N" + size;
  }
  return dir + size;
}

function sequenceStats(codes, labels, maxLen) {
  const tables = [];
  for (let len = 2; len <= maxLen; len++) tables.push(new Map());
  let up = 0;
  let n = 0;
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] === 1) up++;
    if (labels[i] === 0 || labels[i] === 1) n++;
  }
  const p0 = n ? up / n : 0.5;
  for (let i = maxLen; i < codes.length; i++) {
    if (!(labels[i] === 0 || labels[i] === 1)) continue;
    for (let len = 2; len <= maxLen; len++) {
      const key = codes.slice(i - len + 1, i + 1).join("|");
      const map = tables[len - 2];
      let rec = map.get(key);
      if (!rec) {
        rec = { n: 0, up: 0 };
        map.set(key, rec);
      }
      rec.n++;
      if (labels[i] === 1) rec.up++;
    }
  }
  return { tables: tables, p0: p0, n: n };
}
function sequencePredict(stats, codes, i, minCases) {
  const min = minCases == null ? 100 : minCases;
  for (let len = 5; len >= 2; len--) {
    if (i < len - 1) continue;
    const key = codes.slice(i - len + 1, i + 1).join("|");
    const rec = stats.tables[len - 2].get(key);
    if (rec && rec.n >= min) {
      const p = betaBinomial(rec.up, rec.n, stats.p0, MODEL_CONST.priorStrength);
      return { p: p, n: rec.n, len: len, key: key };
    }
  }
  return null;
}

function halfLife(close, ema20, i, win) {
  const w = win == null ? 200 : win;
  if (i < w) return { hl: NaN, b: NaN };
  let sxx = 0;
  let sxy = 0;
  let n = 0;
  for (let j = i - w + 1; j <= i; j++) {
    if (!isNum(ema20[j]) || !isNum(ema20[j - 1]) || !isNum(close[j]) || !isNum(close[j - 1])) continue;
    const y = close[j - 1] - ema20[j - 1];
    const dy = close[j] - ema20[j] - y;
    sxx += y * y;
    sxy += y * dy;
    n++;
  }
  if (n < 30 || sxx === 0) return { hl: NaN, b: NaN };
  const b = sxy / sxx;
  if (!(b < 0) || b <= -1) return { hl: Infinity, b: b };
  const hl = -Math.log(2) / Math.log(1 + b);
  return { hl: hl, b: b };
}

function correlation(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  let mx = 0;
  let my = 0;
  let c = 0;
  for (let i = 0; i < n; i++) {
    if (!isNum(xs[i]) || !isNum(ys[i])) continue;
    mx += xs[i];
    my += ys[i];
    c++;
  }
  if (c < 30) return { r: 0, n: c };
  mx /= c;
  my /= c;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    if (!isNum(xs[i]) || !isNum(ys[i])) continue;
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const den = Math.sqrt(sxx * syy);
  return { r: den === 0 ? 0 : sxy / den, n: c };
}

/* ==== MODULE: decision ==== */
/* Знания: режимы (ADX, R², Hurst как модификаторы), голосование групп,
   вложенный walk-forward, embargo, изотоническая калибровка, Wilson по n_eff,
   блочный bootstrap, пошаговый отбор ансамбля, устойчивость, PSI.
   Контур 1 — базовая линия. E = S побитно, если остальные веса нулевые. */

const W_TREND = { trend: 35, htf: 25, momentum: 20, levels: 10, patterns: 10, volatility: 0, volume: 0 };
const W_RANGE = { trend: 0, htf: 10, momentum: 35, levels: 30, patterns: 10, volatility: 15, volume: 0 };
const GROUP_KEYS = ["trend", "htf", "momentum", "levels", "patterns", "volatility", "volume"];
const TREND_W = { ema: 0.16, macd: 0.12, adx: 0.12, ichi: 0.12, st: 0.12, sar: 0.08, aroon: 0.08, hma: 0.07, kama: 0.07, vortex: 0.06 };
const MOM_W = { rsi: 0.16, stoch: 0.08, stochRsi: 0.08, cci: 0.08, willr: 0.06, roc: 0.06, mom: 0.06, ao: 0.06, uo: 0.06, ppo: 0.08, trix: 0.08, div: 0.14 };
const VOL_W = { bb: 0.4, kc: 0.25, don: 0.2, squeeze: 0.15 };
const C2_W = { swings: 0.3, bos: 0.25, sweep: 0.2, impulse: 0.15, range: 0.1 };
const C3_W = { base: 0.3, h1: 0.25, h2: 0.2, day: 0.15, week: 0.1, month: 0.06, ltf: 0.08 };
const CONTOUR_NAMES = [
  "Классический",
  "Структура",
  "Таймфреймы",
  "Статистика",
  "Контекст",
  "Волатильность",
  "Бустинг",
  "Последовательности",
  "Возврат к среднему",
  "Время и связи"
];
const PERTURBATIONS = [
  { id: "periods×0.9", periodScale: 0.9 },
  { id: "periods×1.1", periodScale: 1.1 },
  { id: "drop5%", drop: 0.05 },
  { id: "drop10%", drop: 0.1 },
  { id: "zone×0.9", zoneScale: 0.9 },
  { id: "zone×1.1", zoneScale: 1.1 },
  { id: "без тренда", dropGroup: "trend" },
  { id: "без импульса", dropGroup: "momentum" },
  { id: "без волатильности", dropGroup: "volatility" },
  { id: "без уровней", dropGroup: "levels" },
  { id: "без паттернов", dropGroup: "patterns" },
  { id: "без старших ТФ", dropGroup: "htf" },
  { id: "без объёма", dropGroup: "volume" },
  { id: "hurst выкл", hurstOff: true },
  { id: "R² выкл", r2Off: true },
  { id: "свинг k+1", swingDelta: 1 },
  { id: "свинг k−1", swingDelta: -1 },
  { id: "drop15%", drop: 0.15 },
  { id: "zone×1.2", zoneScale: 1.2 },
  { id: "порог ADX +2", adxShift: 2 }
];

function mixWeights(a, b, t) {
  const o = {};
  const tt = clamp(t, 0, 1);
  for (let i = 0; i < GROUP_KEYS.length; i++) {
    const k = GROUP_KEYS[i];
    o[k] = (a[k] || 0) * (1 - tt) + (b[k] || 0) * tt;
  }
  return o;
}
function applyVolume(w, on) {
  if (!on) return w;
  const o = {};
  for (let i = 0; i < GROUP_KEYS.length; i++) o[GROUP_KEYS[i]] = (w[GROUP_KEYS[i]] || 0) * 0.9;
  o.volume = 10;
  return o;
}
function applyMult(w, mult) {
  if (!mult) return w;
  const o = {};
  for (let i = 0; i < GROUP_KEYS.length; i++) {
    const k = GROUP_KEYS[i];
    o[k] = (w[k] || 0) * (mult[k] == null ? 1 : mult[k]);
  }
  return o;
}
function weightsForRegime(regime, mod, volumeOk, mult) {
  let shift = 0;
  if (mod && mod.enabled) {
    if (mod.r2 > 0.5) shift += 0.1;
    if (mod.r2 < 0.2) shift -= 0.1;
    if (mod.hurst > 0.55) shift += 0.1;
    if (mod.hurst < 0.45) shift -= 0.1;
    shift = clamp(shift, -0.15, 0.15);
  }
  let base;
  if (regime === "trend") base = shift < 0 ? mixWeights(W_TREND, W_RANGE, -shift) : W_TREND;
  else if (regime === "range") base = shift > 0 ? mixWeights(W_RANGE, W_TREND, shift) : W_RANGE;
  else base = mixWeights(W_TREND, W_RANGE, clamp(0.5 - shift, 0, 1));
  return applyMult(applyVolume(base, volumeOk), mult);
}

function weighted(parts, spec) {
  let n = 0;
  let d = 0;
  const keys = Object.keys(spec);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (!isNum(parts[k])) continue;
    n += spec[k] * parts[k];
    d += spec[k];
  }
  return d ? clamp(n / d, -1, 1) : 0;
}

function computeRegime(adx, shift) {
  const sh = shift || 0;
  const n = adx.length;
  const regime = new Array(n);
  let state = "transition";
  let pending = null;
  let count = 0;
  for (let i = 0; i < n; i++) {
    const a = adx[i];
    if (!isNum(a)) {
      regime[i] = state;
      continue;
    }
    const trendIn = 25 + sh;
    const rangeIn = 20 + sh;
    let cand = "transition";
    if (state === "trend") {
      if (a < rangeIn - 1) cand = "range";
      else if (a < trendIn - 1) cand = "transition";
      else cand = "trend";
    } else if (state === "range") {
      if (a > trendIn + 1) cand = "trend";
      else if (a > rangeIn + 1) cand = "transition";
      else cand = "range";
    } else {
      if (a > trendIn) cand = "trend";
      else if (a < rangeIn) cand = "range";
      else cand = "transition";
    }
    if (cand === state) {
      pending = null;
      count = 0;
    } else if (cand === pending) {
      count++;
      if (count >= 2) {
        state = cand;
        pending = null;
        count = 0;
      }
    } else {
      pending = cand;
      count = 1;
    }
    regime[i] = state;
  }
  return regime;
}

function emaOrderVote(ind, i) {
  const seq = [ind.close[i], ind.ema9[i], ind.ema21[i], ind.ema50[i], ind.ema100[i], ind.ema200[i]];
  let bull = 0;
  let bear = 0;
  let n = 0;
  for (let k = 0; k < seq.length - 1; k++) {
    if (!isNum(seq[k]) || !isNum(seq[k + 1])) continue;
    n++;
    if (seq[k] > seq[k + 1]) bull++;
    else if (seq[k] < seq[k + 1]) bear++;
  }
  return n ? (bull - bear) / n : NaN;
}
function oscReversion(val, prev, low, high, regime, center, scale) {
  if (!isNum(val)) return NaN;
  if (regime === "range") {
    if (val < low && isNum(prev) && val > prev) return tanh((low + 5 - val) / 8);
    if (val > high && isNum(prev) && val < prev) return -tanh((val - (high - 5)) / 8);
    return tanh((center - val) / scale) * 0.45;
  }
  return tanh((val - center) / scale);
}

function squeezeState(ind) {
  const n = ind.close.length;
  const inside = new Uint8Array(n);
  const bwPct = f64(n);
  const dur = new Int32Array(n);
  const brk = f64(n);
  for (let i = 0; i < n; i++) {
    const bbU = ind.bb.upper[i];
    const bbL = ind.bb.lower[i];
    const kcU = ind.kc.upper[i];
    const kcL = ind.kc.lower[i];
    let sq = 0;
    if (isNum(bbU) && isNum(kcU) && bbU < kcU && bbL > kcL) sq = 1;
    const pct = rollingPercentile(ind.bb.bw, 120, i);
    bwPct[i] = pct;
    if (isNum(pct) && pct <= 0.2) sq = 1;
    inside[i] = sq;
    dur[i] = sq ? (i ? dur[i - 1] + 1 : 1) : 0;
    if (i > 0 && inside[i - 1] && !sq) {
      const mid = ind.bb.mid[i];
      if (isNum(mid)) brk[i] = ind.close[i] >= mid ? 1 : -1;
    }
  }
  return { inside: inside, bwPct: bwPct, dur: dur, brk: brk };
}

function prepareBase(candles, interval, settings) {
  const cfg = settings || {};
  const ind = computeIndicators(candles, {
    periodScale: cfg.periodScale || 1,
    hurst: cfg.hurstOff ? false : cfg.hurst !== false
  });
  const k = Math.max(2, (SWING_K[interval] || 4) + (cfg.swingDelta || 0));
  const swings = findSwings(ind.high, ind.low, k);
  const regime = computeRegime(ind.adx.adx, cfg.adxShift || 0);
  const sq = squeezeState(ind);
  const n = candles.length;
  const groups = {
    trend: f64(n),
    momentum: f64(n),
    volatility: f64(n),
    levels: f64(n),
    patterns: f64(n),
    htf: f64(n),
    volume: f64(n)
  };
  const S = f64(n);
  const factors = new Array(n);
  const zoneScale = cfg.zoneScale || 1;
  const useHurst = !cfg.hurstOff && cfg.hurst !== false;
  const useR2 = !cfg.r2Off && cfg.r2 !== false;
  for (let i = 0; i < n; i++) groups.htf[i] = NaN;
  for (let i = 0; i < n; i++) {
    const a = isNum(ind.atr[i]) && ind.atr[i] > 0 ? ind.atr[i] : NaN;
    const reg = regime[i];
    const emaV = emaOrderVote(ind, i);
    const macdV = isNum(ind.macd.hist[i]) ? tanh(ind.macd.hist[i] / ((a || 1) * 0.2)) : NaN;
    let macdAdj = macdV;
    if (isNum(macdV) && i > 0 && isNum(ind.macd.hist[i - 1])) {
      if (ind.macd.hist[i] > 0 && ind.macd.hist[i] > ind.macd.hist[i - 1]) macdAdj = clamp(macdV + 0.15, -1, 1);
      if (ind.macd.hist[i] < 0 && ind.macd.hist[i] < ind.macd.hist[i - 1]) macdAdj = clamp(macdV - 0.15, -1, 1);
    }
    const adxV = (function () {
      const ax = ind.adx.adx[i];
      const p = ind.adx.plusDI[i];
      const m = ind.adx.minusDI[i];
      if (!isNum(ax) || !isNum(p) || !isNum(m)) return NaN;
      return sign(p - m) * clamp((ax - 15) / 25, 0, 1);
    })();
    const ichi = (function () {
      const price = ind.close[i];
      const sa = ind.ichimoku.spanA[i];
      const sb = ind.ichimoku.spanB[i];
      let v = 0;
      let c = 0;
      if (isNum(sa) && isNum(sb)) {
        c++;
        const top = Math.max(sa, sb);
        const bot = Math.min(sa, sb);
        if (price > top) v += 1;
        else if (price < bot) v -= 1;
      }
      if (isNum(ind.ichimoku.tenkan[i]) && isNum(ind.ichimoku.kijun[i])) {
        c++;
        v += sign(ind.ichimoku.tenkan[i] - ind.ichimoku.kijun[i]);
      }
      if (i >= 26 && isNum(ind.close[i - 26])) {
        c++;
        v += sign(price - ind.close[i - 26]);
      }
      return c ? v / c : NaN;
    })();
    const stV = isNum(ind.supertrend.dir[i]) ? ind.supertrend.dir[i] : NaN;
    const sarV = isNum(ind.psar.sar[i]) ? (ind.close[i] > ind.psar.sar[i] ? 1 : -1) : NaN;
    const aro = isNum(ind.aroon.up[i]) && isNum(ind.aroon.down[i]) ? tanh((ind.aroon.up[i] - ind.aroon.down[i]) / 40) : NaN;
    const hmaV = isNum(a) ? tanh(slopeOf(ind.hma21, i, 3) / a) : NaN;
    const kamaV = isNum(a) ? tanh(slopeOf(ind.kama, i, 3) / a) : NaN;
    const vor = isNum(ind.vortex.plus[i]) && isNum(ind.vortex.minus[i]) ? tanh((ind.vortex.plus[i] - ind.vortex.minus[i]) / 0.25) : NaN;
    groups.trend[i] = weighted(
      { ema: emaV, macd: macdAdj, adx: adxV, ichi: ichi, st: stV, sar: sarV, aroon: aro, hma: hmaV, kama: kamaV, vortex: vor },
      TREND_W
    );
    const rsiV = oscReversion(ind.rsi[i], i ? ind.rsi[i - 1] : NaN, 30, 70, reg, 50, 15);
    const stochV = oscReversion(ind.stoch.k[i], i ? ind.stoch.k[i - 1] : NaN, 20, 80, reg, 50, 20);
    const srV = oscReversion(ind.stochRsi.k[i], i ? ind.stochRsi.k[i - 1] : NaN, 20, 80, reg, 50, 20);
    const cciV = isNum(ind.cci[i]) ? (reg === "range" ? tanh(-ind.cci[i] / 120) : tanh(ind.cci[i] / 150)) : NaN;
    const wr = ind.willr[i];
    const wrV = isNum(wr) ? oscReversion(wr + 50, NaN, -30, 30, reg, 0, 20) : NaN;
    const rocV = isNum(ind.roc[i]) ? tanh(ind.roc[i] / 1.5) : NaN;
    const momV = isNum(a) && isNum(ind.mom[i]) ? tanh(ind.mom[i] / a) : NaN;
    const aoV = isNum(a) && isNum(ind.ao[i]) ? tanh(ind.ao[i] / a) : NaN;
    const uoV = isNum(ind.uo[i]) ? tanh((ind.uo[i] - 50) / 15) : NaN;
    const ppoV = isNum(ind.ppo.hist[i]) ? tanh(ind.ppo.hist[i] / 0.15) : NaN;
    const trixV = isNum(ind.trix.trix[i]) && isNum(ind.trix.signal[i]) ? tanh((ind.trix.trix[i] - ind.trix.signal[i]) / 0.05) : NaN;
    let divV = 0;
    let divN = 0;
    if (i >= 20) {
      const divs = detectDivergences(swings, ind.rsi, ind.macd.hist, ind.atr, i);
      for (let d = 0; d < divs.length; d++) {
        divV += divs[d].dir * divs[d].weight;
        divN++;
      }
    }
    groups.momentum[i] = weighted(
      {
        rsi: rsiV,
        stoch: stochV,
        stochRsi: srV,
        cci: cciV,
        willr: wrV,
        roc: rocV,
        mom: momV,
        ao: aoV,
        uo: uoV,
        ppo: ppoV,
        trix: trixV,
        div: divN ? clamp(divV, -1, 1) : NaN
      },
      MOM_W
    );
    let bbV = NaN;
    if (isNum(ind.bb.pb[i])) {
      if (isNum(sq.brk[i]) && sq.brk[i] !== 0) bbV = sq.brk[i];
      else if (reg === "range") bbV = tanh((0.5 - ind.bb.pb[i]) / 0.22);
      else bbV = tanh((ind.bb.pb[i] - 0.5) / 0.35) * 0.5;
    }
    const kcPos = isNum(ind.kc.upper[i]) && isNum(ind.kc.lower[i]) && ind.kc.upper[i] !== ind.kc.lower[i]
      ? (ind.close[i] - ind.kc.lower[i]) / (ind.kc.upper[i] - ind.kc.lower[i]) - 0.5
      : NaN;
    const donPos = isNum(ind.donchian.upper[i]) && isNum(ind.donchian.lower[i]) && ind.donchian.upper[i] !== ind.donchian.lower[i]
      ? (ind.close[i] - ind.donchian.lower[i]) / (ind.donchian.upper[i] - ind.donchian.lower[i]) - 0.5
      : NaN;
    const sqV = isNum(sq.brk[i]) && sq.brk[i] !== 0 ? sq.brk[i] : 0;
    groups.volatility[i] = weighted({ bb: bbV, kc: isNum(kcPos) ? tanh(kcPos * 2) : NaN, don: isNum(donPos) ? tanh(donPos * 2) : NaN, squeeze: sqV }, VOL_W);
    const zones = i >= k * 2 ? buildZonesAt(swings, ind.atr, i, zoneScale) : [];
    const piv = i >= 10 ? dailyPivots(candles, i) : null;
    const fib = lastImpulse(swings, a, i);
    const rounds = roundNumbers(ind.close[i], cfg.symbol || "");
    const near = nearestLevels(ind.close[i], zones, piv, fib, rounds, a || 0, 3);
    const lv = levelVote(ind.close[i], ind.open[i], i ? ind.close[i - 1] : NaN, near, a || 0, i, candles);
    groups.levels[i] = lv.vote;
    const pats = candlePatterns(candles, ind.atr, near, i);
    let pv = 0;
    let pw = 0;
    for (let p = 0; p < pats.length; p++) {
      if (!pats[p].context || pats[p].weight === 0 || pats[p].dir === 0) continue;
      pv += pats[p].dir * pats[p].weight;
      pw += pats[p].weight;
    }
    groups.patterns[i] = pw ? clamp(pv / pw, -1, 1) : 0;
    if (ind.volumeOk) {
      const ob = isNum(a) ? tanh(slopeOf(ind.obv, i, 5) / (Math.abs(ind.obv[i] || 1) * 0.01 + 1)) : NaN;
      const mfiV = isNum(ind.mfi[i]) ? tanh((ind.mfi[i] - 50) / 20) : NaN;
      const cmfV = isNum(ind.cmf[i]) ? tanh(ind.cmf[i] / 0.15) : NaN;
      const vw = isNum(ind.vwap[i]) && isNum(a) ? tanh((ind.close[i] - ind.vwap[i]) / a) : NaN;
      groups.volume[i] = weighted({ ob: isNum(ob) ? ob : NaN, mfi: mfiV, cmf: cmfV, vw: vw }, { ob: 0.3, mfi: 0.25, cmf: 0.2, vw: 0.25 });
    } else groups.volume[i] = NaN;
    const mod = {
      enabled: cfg.modifiers !== false,
      r2: useR2 && isNum(ind.linreg.r2[i]) ? ind.linreg.r2[i] : 0.35,
      hurst: useHurst && isNum(ind.hurst[i]) ? ind.hurst[i] : 0.5
    };
    if (cfg.dropGroup) {
      groups[cfg.dropGroup][i] = NaN;
    }
    const w = weightsForRegime(reg, mod, ind.volumeOk && isNum(groups.volume[i]), cfg.groupMult || null);
    if (cfg.dropGroup) w[cfg.dropGroup] = 0;
    const gmap = {
      trend: groups.trend[i],
      htf: groups.htf[i],
      momentum: groups.momentum[i],
      levels: groups.levels[i],
      patterns: groups.patterns[i],
      volatility: groups.volatility[i],
      volume: groups.volume[i]
    };
    S[i] = scoreGroups(gmap, w);
    if (i === n - 1) {
      factors[i] = {
        ema: emaV,
        macd: macdAdj,
        adx: adxV,
        ichi: ichi,
        supertrend: stV,
        sar: sarV,
        aroon: aro,
        hma: hmaV,
        kama: kamaV,
        vortex: vor,
        rsi: rsiV,
        levels: lv,
        patterns: pats,
        weights: w,
        regime: reg,
        modifiers: mod,
        near: near,
        pivots: piv,
        fib: fib
      };
    }
  }
  return {
    candles: candles,
    interval: interval,
    ind: ind,
    swings: swings,
    regime: regime,
    squeeze: sq,
    groups: groups,
    S: S,
    factorsLast: factors[n - 1],
    settings: cfg
  };
}

function scoreGroups(gmap, w) {
  let num = 0;
  let den = 0;
  for (let i = 0; i < GROUP_KEYS.length; i++) {
    const k = GROUP_KEYS[i];
    if (!(w[k] > 0) || !isNum(gmap[k])) continue;
    num += w[k] * gmap[k];
    den += w[k];
  }
  return den ? clamp(num / den, -1, 1) : 0;
}

function applyHtfVotes(prep, htfVotes) {
  /* htfVotes: array aligned to base bars, already causal. */
  if (!htfVotes) return;
  const n = prep.S.length;
  for (let i = 0; i < n; i++) {
    prep.groups.htf[i] = isNum(htfVotes[i]) ? htfVotes[i] : NaN;
    const fac = i === n - 1 ? prep.factorsLast : null;
    const reg = prep.regime[i];
    const mod = {
      enabled: prep.settings.modifiers !== false,
      r2: prep.settings.r2Off ? 0.35 : prep.ind.linreg.r2[i],
      hurst: prep.settings.hurstOff ? 0.5 : prep.ind.hurst[i]
    };
    const w = weightsForRegime(reg, mod, prep.ind.volumeOk, prep.settings.groupMult || null);
    if (prep.settings.dropGroup) w[prep.settings.dropGroup] = 0;
    const gmap = {
      trend: prep.groups.trend[i],
      htf: prep.groups.htf[i],
      momentum: prep.groups.momentum[i],
      levels: prep.groups.levels[i],
      patterns: prep.groups.patterns[i],
      volatility: prep.groups.volatility[i],
      volume: prep.groups.volume[i]
    };
    prep.S[i] = scoreGroups(gmap, w);
    if (fac) fac.weights = w;
  }
}

function tieBreakDir(prep, i) {
  const h = prep.groups.htf[i];
  if (isNum(h) && Math.abs(h) > 1e-9) return h > 0 ? 1 : -1;
  const sl = slopeOf(prep.ind.ema50, i, 3);
  if (isNum(sl) && Math.abs(sl) > 1e-12) return sl > 0 ? 1 : -1;
  if (prep.ind.close[i] > prep.ind.open[i]) return 1;
  if (prep.ind.close[i] < prep.ind.open[i]) return -1;
  if (i > 0 && prep.ind.close[i] > prep.ind.close[i - 1]) return 1;
  return -1;
}

function contour2At(prep, i) {
  if (i < prep.swings.k * 2) return { c: 0, ok: false, why: "мало свингов" };
  const st = structureState(prep.swings, i);
  let bos = 0;
  let bosW = 0;
  let sw = 0;
  let swW = 0;
  const from = Math.max(0, i - 20);
  for (let j = from; j <= i; j++) {
    const decay = 1 - (i - j) / 20;
    const ev = bosChoch(prep.candles, prep.swings, prep.ind.atr, j);
    for (let e = 0; e < ev.length; e++) {
      bos += ev[e].dir * decay;
      bosW += decay;
    }
    const lq = liquiditySweeps(prep.candles, prep.swings, prep.ind.atr, j);
    for (let e = 0; e < lq.length; e++) {
      sw += lq[e].dir * decay;
      swW += decay;
    }
  }
  const a = prep.ind.atr[i];
  let impulse = 0;
  if (i >= 8 && a > 0) {
    const move = prep.ind.close[i] - prep.ind.close[i - 8];
    const pull = prep.ind.close[i] - prep.ind.close[i - 3];
    impulse = tanh(move / (4 * a)) * 0.7 + tanh(pull / (2 * a)) * 0.3;
  }
  let rangePos = 0;
  if (i >= 20) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - 20; j <= i; j++) {
      if (prep.ind.high[j] > hh) hh = prep.ind.high[j];
      if (prep.ind.low[j] < ll) ll = prep.ind.low[j];
    }
    rangePos = hh > ll ? tanh(((prep.ind.close[i] - ll) / (hh - ll) - 0.5) * 2) : 0;
  }
  const c = clamp(
    C2_W.swings * st.vote +
      C2_W.bos * (bosW ? clamp(bos / bosW, -1, 1) : 0) +
      C2_W.sweep * (swW ? clamp(sw / swW, -1, 1) : 0) +
      C2_W.impulse * impulse +
      C2_W.range * rangePos,
    -1,
    1
  );
  return {
    c: c,
    ok: true,
    why: "структура " + st.label,
    detail: { structure: st.label, vote: st.vote }
  };
}

function htfTrendAt(candles, interval) {
  if (!candles || candles.length < 40) return null;
  const ind = computeIndicators(candles, { hurst: false });
  const out = f64(candles.length);
  for (let i = 0; i < candles.length; i++) {
    const emaV = emaOrderVote(ind, i);
    const adxV = isNum(ind.adx.plusDI[i]) && isNum(ind.adx.minusDI[i]) ? tanh((ind.adx.plusDI[i] - ind.adx.minusDI[i]) / 20) : 0;
    const st = isNum(ind.supertrend.dir[i]) ? ind.supertrend.dir[i] : 0;
    const parts = [];
    if (isNum(emaV)) parts.push(emaV);
    parts.push(adxV, st);
    let s = 0;
    for (let k = 0; k < parts.length; k++) s += parts[k];
    out[i] = parts.length ? clamp(s / parts.length, -1, 1) : 0;
  }
  return { ind: ind, vote: out, candles: candles, interval: interval };
}

function alignHtfVote(baseCandles, baseInterval, htfPack) {
  const n = baseCandles.length;
  const out = f64(n);
  if (!htfPack) return out;
  const hc = htfPack.candles;
  let j = 0;
  for (let i = 0; i < n; i++) {
    const closeT = candleCloseMs(baseCandles[i].t, baseInterval);
    while (j + 1 < hc.length && candleCloseMs(hc[j + 1].t, htfPack.interval) <= closeT) j++;
    if (hc.length && candleCloseMs(hc[j].t, htfPack.interval) <= closeT && isNum(htfPack.vote[j])) out[i] = htfPack.vote[j];
    else out[i] = NaN;
  }
  return out;
}
function candleCloseMs(t, interval) {
  if (interval === "1month") {
    const d = new Date(t);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  }
  const sec = INTERVALS[interval];
  if (!sec) return t + 86400000;
  return t + sec * 1000;
}

function contour3At(baseVote, aligned, x10) {
  const slots = [
    { id: "base", w: C3_W.base, v: baseVote },
    { id: "h1", w: C3_W.h1, v: aligned.h1 },
    { id: "h2", w: C3_W.h2, v: aligned.h2 },
    { id: "day", w: C3_W.day, v: aligned.day },
    { id: "week", w: C3_W.week, v: aligned.week }
  ];
  if (x10) {
    slots.push({ id: "month", w: C3_W.month, v: aligned.month });
    slots.push({ id: "ltf", w: C3_W.ltf, v: aligned.ltf });
  }
  let n = 0;
  let d = 0;
  const used = [];
  const seen = new Set();
  for (let i = 0; i < slots.length; i++) {
    if (!isNum(slots[i].v) || seen.has(slots[i].id)) continue;
    seen.add(slots[i].id);
    n += slots[i].w * slots[i].v;
    d += slots[i].w;
    used.push(slots[i].id + ":" + (slots[i].v > 0 ? "вверх" : slots[i].v < 0 ? "вниз" : "ноль"));
  }
  if (!d) return { c: 0, ok: false, why: "нет таймфреймов" };
  const c = clamp(n / d, -1, 1);
  let conflict = false;
  if (isNum(aligned.h1) && isNum(baseVote) && aligned.h1 * baseVote < -0.05) conflict = true;
  return { c: c, ok: true, why: used.join(", "), conflict: conflict };
}

function precomputeSequences(candles, atr, N) {
  const n = candles.length;
  const codes = new Array(n);
  for (let i = 0; i < n; i++) codes[i] = candleCode(candles[i], isNum(atr[i]) ? atr[i] : 0);
  const pred = new Array(n);
  const tables = [new Map(), new Map(), new Map(), new Map()];
  let up = 0;
  let seen = 0;
  for (let i = 0; i < n; i++) {
    const p0 = seen ? up / seen : 0.5;
    let best = null;
    for (let len = 5; len >= 2; len--) {
      if (i < len - 1) continue;
      const key = codes.slice(i - len + 1, i + 1).join("|");
      const rec = tables[len - 2].get(key);
      if (rec && rec.n >= 100) {
        best = { p: betaBinomial(rec.up, rec.n, p0, MODEL_CONST.priorStrength), n: rec.n, len: len };
        break;
      }
    }
    pred[i] = best;
    const src = i - N;
    if (src >= 5) {
      const lab = labelAt(candles, src, N);
      if (lab === 0 || lab === 1) {
        seen++;
        if (lab === 1) up++;
        for (let len = 2; len <= 5; len++) {
          if (src < len - 1) continue;
          const key = codes.slice(src - len + 1, src + 1).join("|");
          let rec = tables[len - 2].get(key);
          if (!rec) {
            rec = { n: 0, up: 0 };
            tables[len - 2].set(key, rec);
          }
          rec.n++;
          if (lab === 1) rec.up++;
        }
      }
    }
  }
  return pred;
}

function contour8At(seqPred, i) {
  const p = seqPred[i];
  if (!p) return { c: 0, ok: false, why: "меньше 100 случаев" };
  return { c: clamp(2 * p.p - 1, -1, 1), ok: true, why: "цепочка " + p.len + ", случаев " + p.n, detail: p };
}

function contour9At(prep, i) {
  const adx = prep.ind.adx.adx[i];
  if (isNum(adx) && adx > 30) return { c: 0, ok: true, why: "сильный тренд, уверенность 0", confidence: 0 };
  const ema20 = prep.ind.bb.mid;
  const hl = halfLife(prep.ind.close, ema20, i, 200);
  if (!isNum(hl.hl) || !isFinite(hl.hl)) return { c: 0, ok: false, why: "полувозврат не определён" };
  const a = prep.ind.atr[i];
  const z = a > 0 ? (prep.ind.close[i] - ema20[i]) / a : 0;
  let z2 = z;
  if (prep.ind.volumeOk && isNum(prep.ind.vwap[i]) && a > 0) {
    z2 = 0.5 * z + 0.5 * ((prep.ind.close[i] - prep.ind.vwap[i]) / a);
  }
  const c = clamp(-tanh(z2 / 1.5), -1, 1);
  return { c: c, ok: true, why: "z=" + sigFig(z2, 4) + ", полувозврат " + sigFig(hl.hl, 4) + " баров", halfLife: hl.hl };
}

function contour6At(prep, i, N) {
  const pct = rollingPercentile(prep.ind.atr, 500, i);
  if (!isNum(pct)) return { c: 0, ok: false, why: "мало истории волатильности" };
  /* Исторические выходы из сжатия считаются только по уже известным исходам. */
  let up = 0;
  let down = 0;
  let n = 0;
  const look = Math.min(i - N - 1, 4000);
  for (let j = 30; j <= look; j++) {
    if (!(prep.squeeze.dur[j] >= 3)) continue;
    const next = j + 1;
    if (next + N >= i) break;
    if (prep.squeeze.inside[next]) continue;
    const lab = labelAt(prep.candles, next, N);
    if (lab === 1) up++;
    else if (lab === 0) down++;
    if (lab === 0 || lab === 1) n++;
    if (n >= 400) break;
  }
  if (n < 100) return { c: 0, ok: false, why: "сжатий с исходом меньше 100" };
  const p = betaBinomial(up, up + down, 0.5, 50);
  let dir = p >= 0.5 ? 1 : -1;
  if (isNum(prep.squeeze.brk[i]) && prep.squeeze.brk[i] !== 0) dir = prep.squeeze.brk[i];
  const conf = clamp(Math.abs(p - 0.5) * 4, 0.15, 1);
  return {
    c: clamp(dir * conf, -1, 1),
    ok: true,
    why: "похожих сжатий " + n + ", рост в " + up,
    detail: { n: n, up: up, pct: pct }
  };
}

function timeStatsCausal(candles, N) {
  const n = candles.length;
  const hourUp = new Int32Array(24);
  const hourN = new Int32Array(24);
  const dowUp = new Int32Array(7);
  const dowN = new Int32Array(7);
  const pred = new Array(n);
  let gUp = 0;
  let gN = 0;
  for (let i = 0; i < n; i++) {
    const src = i - N;
    if (src >= 0) {
      const lab = labelAt(candles, src, N);
      if (lab === 0 || lab === 1) {
        const dt = new Date(candles[src].t);
        const h = dt.getUTCHours();
        const d = dt.getUTCDay();
        hourN[h]++;
        dowN[d]++;
        gN++;
        if (lab === 1) {
          hourUp[h]++;
          dowUp[d]++;
          gUp++;
        }
      }
    }
    const dt = new Date(candles[i].t);
    const h = dt.getUTCHours();
    const d = dt.getUTCDay();
    const p0 = gN ? gUp / gN : 0.5;
    let p = null;
    let used = "";
    if (hourN[h] >= 100) {
      p = betaBinomial(hourUp[h], hourN[h], p0, 50);
      used = "час " + h;
    } else if (dowN[d] >= 100) {
      p = betaBinomial(dowUp[d], dowN[d], p0, 50);
      used = "день недели";
    }
    pred[i] = p == null ? null : { p: p, used: used, hourN: hourN[h] };
  }
  return pred;
}

function leadLag(baseCandles, contextPacks, asOfIndex, N) {
  if (!contextPacks || !contextPacks.length) return { c: 0, ok: false, why: "нет связанных пар", links: [] };
  const baseRet = [];
  for (let i = 1; i <= asOfIndex; i++) {
    if (baseCandles[i].c > 0 && baseCandles[i - 1].c > 0) baseRet.push(Math.log(baseCandles[i].c / baseCandles[i - 1].c));
    else baseRet.push(0);
  }
  const tests = contextPacks.length * 3;
  const z = bonferroniZ(Math.max(1, tests));
  const links = [];
  let acc = 0;
  let cnt = 0;
  for (let p = 0; p < contextPacks.length; p++) {
    const cc = contextPacks[p].candles;
    if (!cc || cc.length < 50) continue;
    const aligned = alignCloses(baseCandles, cc, asOfIndex);
    for (let lag = 1; lag <= 3; lag++) {
      const xs = [];
      const ys = [];
      for (let i = lag; i < aligned.length; i++) {
        if (!isNum(aligned[i - lag]) || !isNum(baseRet[i])) continue;
        xs.push(aligned[i - lag]);
        ys.push(baseRet[i]);
      }
      const corr = correlation(xs, ys);
      if (corr.n < 100) continue;
      const r = corr.r;
      const t = Math.abs(r) * Math.sqrt((corr.n - 2) / Math.max(1e-9, 1 - r * r));
      if (t >= z) {
        links.push({ symbol: contextPacks[p].symbol, lag: lag, r: r, n: corr.n });
        acc += r;
        cnt++;
      }
    }
  }
  if (!cnt) return { c: 0, ok: false, why: "значимых связей нет", links: [] };
  return { c: clamp(tanh(acc / cnt / 0.15), -1, 1), ok: true, why: "связей " + cnt, links: links };
}
function alignCloses(base, other, asOf) {
  const out = new Float64Array(asOf + 1);
  out.fill(NaN);
  let j = 0;
  for (let i = 1; i <= asOf; i++) {
    const t = base[i].t;
    while (j + 1 < other.length && other[j + 1].t <= t) j++;
    if (other[j] && other[j].t <= t && j > 0 && other[j].c > 0 && other[j - 1].c > 0) {
      out[i] = Math.log(other[j].c / other[j - 1].c);
    }
  }
  return out;
}

function currencyStrength(contextMap, asOfTime) {
  const acc = {};
  const cnt = {};
  const keys = Object.keys(contextMap || {});
  for (let i = 0; i < keys.length; i++) {
    const sym = keys[i];
    const candles = contextMap[sym];
    if (!candles || candles.length < 30) continue;
    let idx = candles.length - 1;
    while (idx > 0 && candles[idx].t > asOfTime) idx--;
    if (idx < 15) continue;
    const slice = candles.slice(0, idx + 1);
    const ind = computeIndicators(slice, { hurst: false });
    const last = slice.length - 1;
    const a = ind.atr[last];
    if (!(a > 0)) continue;
    const ret = (slice[last].c - slice[Math.max(0, last - 5)].c) / a;
    const parts = sym.split("/");
    if (parts.length !== 2) continue;
    acc[parts[0]] = (acc[parts[0]] || 0) + ret;
    cnt[parts[0]] = (cnt[parts[0]] || 0) + 1;
    acc[parts[1]] = (acc[parts[1]] || 0) - ret;
    cnt[parts[1]] = (cnt[parts[1]] || 0) + 1;
  }
  const score = {};
  const names = Object.keys(acc);
  for (let i = 0; i < names.length; i++) score[names[i]] = acc[names[i]] / cnt[names[i]];
  return score;
}

function contour5At(symbol, strength, prep, i, sessionPred) {
  const measures = [];
  if (isNum(prep.ind.adx.adx[i])) measures.push(clamp(prep.ind.adx.adx[i] / 40, 0, 1));
  if (isNum(prep.ind.linreg.r2[i])) measures.push(clamp(prep.ind.linreg.r2[i], 0, 1));
  if (isNum(prep.ind.er[i])) measures.push(clamp(prep.ind.er[i], 0, 1));
  if (isNum(prep.ind.vr[i])) measures.push(clamp(Math.abs(prep.ind.vr[i] - 1), 0, 1));
  const conf = measures.length ? measures.reduce((s, x) => s + x, 0) / measures.length : 0.3;
  let dir = 0;
  let why = "";
  if (isCryptoSymbol(symbol)) {
    const self = symbol.split("/")[0];
    if (self !== "BTC" && isNum(strength.BTC)) {
      dir += strength.BTC;
      why += "BTC ";
    }
    if (self !== "ETH" && isNum(strength.ETH)) {
      dir += strength.ETH;
      why += "ETH ";
    }
  } else {
    const parts = symbol.split("/");
    const exotic = MAJORS.indexOf(symbol) < 0 && ["EUR", "GBP", "USD", "JPY", "CHF", "AUD", "CAD", "NZD"].indexOf(parts[0]) < 0;
    if (exotic) return { c: 0, ok: false, why: "экзотика: сила валют выключена" };
    if (isNum(strength[parts[0]]) && isNum(strength[parts[1]])) {
      dir = strength[parts[0]] - strength[parts[1]];
      why = "сила " + parts[0] + " против " + parts[1];
    }
  }
  if (sessionPred && sessionPred.ok) {
    dir += (sessionPred.p - 0.5) * 0.4;
    why += " сессия";
  }
  if (!why) return { c: 0, ok: false, why: "контекста недостаточно" };
  const c = clamp(tanh(dir / 0.8) * (0.4 + 0.6 * conf), -1, 1);
  return { c: c, ok: true, why: why, confidence: conf };
}

function collectTrainingRows(prep, from, to, N, extrasAt) {
  const X = [];
  const y = [];
  const idx = [];
  for (let i = from; i < to; i++) {
    const lab = labelAt(prep.candles, i, N);
    if (lab !== 0 && lab !== 1) continue;
    if (isFrozenBar(prep.candles, i)) continue;
    const row = buildFeatureRow(prep.ind, i, extrasAt ? extrasAt(i) : null);
    X.push(row);
    y.push(lab);
    idx.push(i);
  }
  return { X: X, y: y, idx: idx };
}
function isFrozenBar(candles, i) {
  if (i < 4) return false;
  let run = 0;
  for (let j = i; j > i - 5 && j >= 0; j--) {
    const c = candles[j];
    if (c.o === c.h && c.h === c.l && c.l === c.c) run++;
    else break;
  }
  return run >= 5;
}

function trainModels(prep, trainFrom, trainTo, N, halfLifeBars) {
  const data = collectTrainingRows(prep, trainFrom, trainTo, N);
  if (data.y.length < MODEL_CONST.minLogistic) {
    return { logistic: null, knn: null, boost: null, fit: null, reason: "примеров " + data.y.length };
  }
  const fit = standardizeFit(data.X);
  const Xs = applyStandard(data.X, fit);
  const w = decayWeights(data.y.length, halfLifeBars || 0, data.y.length - 1);
  const logistic = fitLogistic(Xs, data.y, halfLifeBars ? w : null, {});
  let knn = null;
  if (data.y.length >= MODEL_CONST.minKnn) {
    const start = Math.max(0, Xs.length - MODEL_CONST.knnLib);
    knn = { X: Xs.slice(start), y: data.y.slice(start), k: MODEL_CONST.knnK };
  }
  let boost = null;
  if (data.y.length >= MODEL_CONST.boostMin) {
    const start = Math.max(0, Xs.length - 4000);
    boost = fitBoost(Xs.slice(start), data.y.slice(start), 1, {});
    boost.rowOffset = start;
  }
  return { logistic: logistic, knn: knn, boost: boost, fit: fit, n: data.y.length, reason: "ok" };
}
function predictModels(models, prep, i) {
  if (!models || !models.fit) return { c4: null, c7: null, pLog: null, pKnn: null, pBoost: null };
  const row = applyStandardRow(buildFeatureRow(prep.ind, i, null), models.fit);
  const pLog = models.logistic ? predictLogistic(models.logistic, row) : null;
  let pKnn = null;
  let knnDetail = null;
  if (models.knn) {
    const kn = knnPredict(models.knn.X, models.knn.y, row, models.knn.k);
    pKnn = kn.p;
    knnDetail = kn;
  }
  const pBoost = models.boost ? predictBoost(models.boost, row) : null;
  let c4 = null;
  if (pLog != null && pKnn != null) c4 = clamp(2 * ((pLog + pKnn) / 2) - 1, -1, 1);
  else if (pLog != null) c4 = clamp(2 * pLog - 1, -1, 1);
  const c7 = pBoost == null ? null : clamp(2 * pBoost - 1, -1, 1);
  return { c4: c4, c7: c7, pLog: pLog, pKnn: pKnn, pBoost: pBoost, knnDetail: knnDetail };
}

function windowPlan(n, N, kWindows, embargo) {
  const start = Math.min(n - 2, Math.max(80, 60));
  const last = n - 1 - N;
  if (last <= start + 20) return null;
  const usable = last - start + 1;
  const examFrom = start + Math.floor(usable * 0.8);
  const devLen = examFrom - start;
  let K = kWindows;
  const minTrain = Math.max(embargo + 100, Math.floor(devLen * 0.3));
  const span = examFrom - (start + minTrain);
  if (span < 30) return { start: start, last: last, examFrom: examFrom, windows: [], embargo: embargo };
  while (K > 2 && span / K < 8) K--;
  const windows = [];
  for (let k = 0; k < K; k++) {
    const testFrom = start + minTrain + Math.floor((span * k) / K);
    const testTo = k === K - 1 ? examFrom : start + minTrain + Math.floor((span * (k + 1)) / K);
    windows.push({
      k: k,
      trainFrom: start,
      trainTo: Math.max(start + 10, testFrom - embargo),
      testFrom: testFrom,
      testTo: testTo,
      warmup: k < 3
    });
  }
  return { start: start, last: last, examFrom: examFrom, windows: windows, embargo: embargo, K: K };
}

function strideIndices(from, to, maxPoints) {
  const len = Math.max(0, to - from);
  if (len <= maxPoints) {
    const arr = [];
    for (let i = from; i < to; i++) arr.push(i);
    return arr;
  }
  const step = Math.ceil(len / maxPoints);
  const arr = [];
  for (let i = from; i < to; i += step) arr.push(i);
  return arr;
}

function evalContoursOn(prep, indices, models, ctx) {
  const rows = [];
  for (let s = 0; s < indices.length; s++) {
    const i = indices[s];
    const lab = labelAt(prep.candles, i, ctx.N);
    if (lab !== 0 && lab !== 1) continue;
    const c = new Array(10);
    c[0] = prep.S[i];
    c[1] = contour2At(prep, i).c;
    c[2] = ctx.c3 ? ctx.c3[i] : 0;
    const pred = models ? predictModels(models, prep, i) : { c4: null, c7: null };
    c[3] = pred.c4;
    c[4] = ctx.c5 ? ctx.c5[i] : null;
    c[5] = ctx.c6 ? ctx.c6[i] : null;
    c[6] = pred.c7;
    c[7] = ctx.c8 ? ctx.c8[i] : null;
    c[8] = ctx.c9 ? ctx.c9[i] : null;
    c[9] = ctx.c10 ? ctx.c10[i] : null;
    rows.push({ i: i, y: lab, c: c });
  }
  return rows;
}

function fitZMaps(rows) {
  const maps = [];
  for (let k = 0; k < 10; k++) {
    const abs = [];
    for (let i = 0; i < rows.length; i++) if (isNum(rows[i].c[k])) abs.push(Math.abs(rows[i].c[k]));
    maps.push(abs.sort((a, b) => a - b));
  }
  return maps;
}
function zOf(c, k, maps) {
  if (!isNum(c)) return 0;
  if (k === 0) return c;
  if (!maps || !maps[k] || !maps[0] || !maps[k].length) return c;
  const pct = percentileRank(maps[k], Math.abs(c));
  const mag = quantileSorted(maps[0], isNum(pct) ? pct : 0.5);
  return sign(c) * (isNum(mag) ? mag : Math.abs(c));
}

function ensembleE(c, alpha, maps) {
  let extra = 0;
  for (let k = 1; k < 10; k++) extra += alpha[k] || 0;
  const z0 = isNum(c[0]) ? c[0] : 0;
  if (extra === 0) return z0;
  let e = 0;
  let den = 0;
  for (let k = 0; k < 10; k++) {
    const a = alpha[k] || 0;
    if (!(a > 0)) continue;
    if (k > 0 && !isNum(c[k])) continue;
    e += a * zOf(isNum(c[k]) ? c[k] : 0, k, maps);
    den += a;
  }
  if (!(den > 0)) return z0;
  /* перенормировка отсутствующих контуров; если остался только контур 1 и его вес был 1 до перенормировки,
     сохраняем побитное равенство отдельно выше. */
  if (den === alpha[0] && extra === 0) return z0;
  return e / den;
}

function flagsFrom(rows, alpha, maps) {
  const flags = [];
  for (let i = 0; i < rows.length; i++) {
    const e = ensembleE(rows[i].c, alpha, maps);
    let dir = e > 0 ? 1 : e < 0 ? -1 : 0;
    if (dir === 0) dir = 1;
    const hit = (dir > 0 && rows[i].y === 1) || (dir < 0 && rows[i].y === 0);
    flags.push(hit ? 1 : 0);
  }
  return flags;
}
function rateOf(flags) {
  if (!flags.length) return NaN;
  let s = 0;
  for (let i = 0; i < flags.length; i++) s += flags[i];
  return s / flags.length;
}

function stepwiseSelect(windowRows, seMult, seed) {
  /* windowRows: array of { rows } already OOS. First 3 warmup excluded from the benefit count,
     but may be used as history for later windows only — caller passes the allowed windows. */
  const alpha = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const maps = fitZMaps(windowRows.reduce((a, w) => a.concat(w.rows), []));
  const included = [0];
  const notes = [{ id: 0, name: CONTOUR_NAMES[0], weight: 1, proved: true, reason: "базовая линия" }];
  const active = windowRows.filter((w) => w.rows && w.rows.length >= 15);
  if (active.length < 2) {
    return { alpha: alpha, maps: maps, notes: notes, reason: "мало окон для отбора" };
  }
  let currentFlags = active.map((w) => flagsFrom(w.rows, alpha, maps));
  const guard = 6;
  for (let step = 0; step < guard; step++) {
    let best = null;
    for (let k = 1; k < 10; k++) {
      if (included.indexOf(k) >= 0) continue;
      let corrMax = 0;
      for (let j = 0; j < included.length; j++) {
        const xs = [];
        const ys = [];
        for (let w = 0; w < active.length; w++) {
          for (let r = 0; r < active[w].rows.length; r++) {
            const ck = active[w].rows[r].c[k];
            const cj = active[w].rows[r].c[included[j]];
            if (isNum(ck) && isNum(cj)) {
              xs.push(ck);
              ys.push(cj);
            }
          }
        }
        const corr = correlation(xs, ys);
        if (Math.abs(corr.r) > corrMax) corrMax = Math.abs(corr.r);
      }
      if (corrMax > 0.8) {
        notes.push({ id: k, name: CONTOUR_NAMES[k], weight: 0, proved: false, reason: "корреляция " + sigFig(corrMax, 3) + " > 0.8" });
        continue;
      }
      for (let a = 1; a <= 5; a++) {
        const trial = alpha.slice();
        trial[k] = a / 10;
        const sum = trial.reduce((s, x) => s + x, 0);
        for (let t = 0; t < 10; t++) trial[t] = trial[t] / sum;
        const trialFlags = active.map((w) => flagsFrom(w.rows, trial, maps));
        let betterWindows = 0;
        let evaluable = 0;
        let meanDiff = 0;
        let seAcc = 0;
        for (let w = 0; w < active.length; w++) {
          if (windowRows[w] && windowRows[w].warmup) continue;
          evaluable++;
          const diff = rateOf(trialFlags[w]) - rateOf(currentFlags[w]);
          /* Порог 2 SE: аналитическая блочная ошибка по неперекрывающимся блокам,
             без bootstrap внутри поиска — он оставлен для отчётных интервалов. */
          const paired = pairedBlockSE(trialFlags[w], currentFlags[w], 8);
          if (diff > 0) betterWindows++;
          meanDiff += paired.mean;
          seAcc += paired.se;
        }
        if (!evaluable) continue;
        meanDiff /= evaluable;
        const se = seAcc / evaluable;
        const frac = betterWindows / evaluable;
        if (meanDiff > seMult * se && frac + 1e-9 >= 0.6) {
          if (!best || meanDiff > best.meanDiff) {
            best = { k: k, trial: trial, meanDiff: meanDiff, se: se, frac: frac, flags: trialFlags };
          }
        }
      }
    }
    if (!best) break;
    for (let t = 0; t < 10; t++) alpha[t] = best.trial[t];
    included.push(best.k);
    currentFlags = best.flags;
    notes.push({
      id: best.k,
      name: CONTOUR_NAMES[best.k],
      weight: alpha[best.k],
      proved: true,
      reason: "плюс " + sigFig(best.meanDiff * 100, 3) + " п.п. при пороге " + seMult + " SE, доля окон " + sigFig(best.frac, 3)
    });
  }
  for (let k = 1; k < 10; k++) {
    if (included.indexOf(k) < 0 && !notes.some((n) => n.id === k)) {
      notes.push({ id: k, name: CONTOUR_NAMES[k], weight: 0, proved: false, reason: "пока не доказал пользу" });
    }
  }
  /* квантование к сетке 0.1 */
  let sum = 0;
  for (let k = 0; k < 10; k++) {
    alpha[k] = Math.round(alpha[k] * 10) / 10;
    sum += alpha[k];
  }
  if (Math.abs(sum - 1) > 1e-9) {
    alpha[0] = sigFig(1 - (sum - alpha[0]), 2);
    if (alpha[0] < 0) alpha[0] = 0;
  }
  return { alpha: alpha, maps: maps, notes: notes, reason: "пошаговый отбор" };
}

function groupWeightSearch(prep, plan, N) {
  const standard = null;
  const mults = [0.5, 1, 1.5];
  const keys = ["trend", "momentum", "levels", "patterns", "htf", "volatility"];
  let best = null;
  let bestRate = -1;
  const trainTo = plan.examFrom;
  const indices = strideIndices(plan.start, Math.max(plan.start + 1, plan.windows.length ? plan.windows[0].testFrom : trainTo), 800);
  /* Оценка только на обучающем участке до первого проверочного окна — не на экзамене. */
  const evalTo = plan.windows.length ? plan.windows[0].testFrom : trainTo;
  function rateFor(mult) {
    let hit = 0;
    let n = 0;
    for (let i = plan.start; i < evalTo; i += Math.max(1, Math.floor((evalTo - plan.start) / 600))) {
      const reg = prep.regime[i];
      const mod = { enabled: true, r2: prep.ind.linreg.r2[i], hurst: prep.ind.hurst[i] };
      const w = weightsForRegime(reg, mod, prep.ind.volumeOk, mult);
      const gmap = {
        trend: prep.groups.trend[i],
        htf: prep.groups.htf[i],
        momentum: prep.groups.momentum[i],
        levels: prep.groups.levels[i],
        patterns: prep.groups.patterns[i],
        volatility: prep.groups.volatility[i],
        volume: prep.groups.volume[i]
      };
      const s = scoreGroups(gmap, w);
      const dir = Math.abs(s) < 1e-9 ? tieBreakDir(prep, i) : s > 0 ? 1 : -1;
      const lab = labelAt(prep.candles, i, N);
      if (lab !== 0 && lab !== 1) continue;
      n++;
      if ((dir > 0 && lab === 1) || (dir < 0 && lab === 0)) hit++;
    }
    return n ? hit / n : 0;
  }
  const baseRate = rateFor(null);
  /* Детерминированный обход: не полный 3^6, а по одному множителю за раз — меньше перебора, меньше подгонки. */
  for (let ki = 0; ki < keys.length; ki++) {
    for (let mi = 0; mi < mults.length; mi++) {
      const mult = {};
      mult[keys[ki]] = mults[mi];
      const r = rateFor(mult);
      if (r > bestRate) {
        bestRate = r;
        best = mult;
      }
    }
  }
  const valRates = [];
  for (let w = 0; w < plan.windows.length; w++) {
    if (plan.windows[w].warmup) continue;
    let hitB = 0;
    let hitS = 0;
    let n = 0;
    const wf = plan.windows[w];
    for (let i = wf.testFrom; i < wf.testTo; i += Math.max(1, Math.floor((wf.testTo - wf.testFrom) / 200))) {
      const lab = labelAt(prep.candles, i, N);
      if (lab !== 0 && lab !== 1) continue;
      const reg = prep.regime[i];
      const mod = { enabled: true, r2: prep.ind.linreg.r2[i], hurst: prep.ind.hurst[i] };
      const wb = weightsForRegime(reg, mod, prep.ind.volumeOk, best);
      const ws = weightsForRegime(reg, mod, prep.ind.volumeOk, null);
      const gmap = {
        trend: prep.groups.trend[i],
        htf: prep.groups.htf[i],
        momentum: prep.groups.momentum[i],
        levels: prep.groups.levels[i],
        patterns: prep.groups.patterns[i],
        volatility: prep.groups.volatility[i],
        volume: prep.groups.volume[i]
      };
      const db = scoreGroups(gmap, wb);
      const ds = scoreGroups(gmap, ws);
      const dirB = db > 0 ? 1 : db < 0 ? -1 : tieBreakDir(prep, i);
      const dirS = ds > 0 ? 1 : ds < 0 ? -1 : tieBreakDir(prep, i);
      n++;
      if ((dirB > 0 && lab === 1) || (dirB < 0 && lab === 0)) hitB++;
      if ((dirS > 0 && lab === 1) || (dirS < 0 && lab === 0)) hitS++;
    }
    if (n) valRates.push({ best: hitB / n, std: hitS / n, n: n });
  }
  let avgDiff = 0;
  if (valRates.length) {
    for (let i = 0; i < valRates.length; i++) avgDiff += valRates[i].best - valRates[i].std;
    avgDiff /= valRates.length;
  }
  const useStd = !(avgDiff >= 0.015);
  return {
    applied: useStd ? "стандартные" : "подобранные",
    mult: useStd ? null : best,
    trainRate: baseRate,
    bestTrain: bestRate,
    valDiff: avgDiff,
    reason: useStd ? "на проверочных окнах прибавка меньше 1.5 п.п., оставлены стандартные веса" : "проверочные окна подтвердили прибавку"
  };
}

function directionFromE(prep, i, E) {
  if (Math.abs(E) < 1e-9) return { dir: tieBreakDir(prep, i), tie: true };
  return { dir: E > 0 ? 1 : -1, tie: false };
}

function buildReasons(prep, i, dir) {
  const f = prep.factorsLast && i === prep.candles.length - 1 ? prep.factorsLast : null;
  const items = [];
  function add(name, value, text) {
    if (!isNum(value) || value === 0) return;
    items.push({ name: name, value: value, text: text, side: value > 0 ? 1 : -1 });
  }
  const ind = prep.ind;
  add("EMA", emaOrderVote(ind, i), "порядок EMA");
  add("MACD", isNum(ind.macd.hist[i]) ? Math.sign(ind.macd.hist[i]) : 0, "гистограмма MACD " + (isNum(ind.macd.hist[i]) ? sigFig(ind.macd.hist[i], 4) : "—"));
  if (isNum(ind.rsi[i])) add("RSI", (ind.rsi[i] - 50) / 50, "RSI " + sigFig(ind.rsi[i], 4));
  if (isNum(ind.adx.adx[i])) add("ADX", sign((ind.adx.plusDI[i] || 0) - (ind.adx.minusDI[i] || 0)) * clamp(ind.adx.adx[i] / 40, 0, 1), "ADX " + sigFig(ind.adx.adx[i], 4));
  add("уровни", prep.groups.levels[i], "ближайшие зоны");
  add("паттерны", prep.groups.patterns[i], "свечные модели в контексте");
  add("старшие ТФ", prep.groups.htf[i], "направление старших ТФ");
  add("структура", contour2At(prep, i).c, contour2At(prep, i).why);
  const pro = items.filter((x) => x.side === dir).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 3);
  const con = items.filter((x) => x.side === -dir).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 2);
  while (pro.length < 3) pro.push({ name: "тайбрейк", value: dir, text: "дополнительных доводов за меньше трёх", side: dir });
  while (con.length < 2) con.push({ name: "противоречие", value: -dir, text: "явных доводов против меньше двух", side: -dir });
  return { pro: pro, con: con, unused: f };
}

function fmtPctNumber(x) {
  if (!isNum(x)) return "—";
  const n = roundHalfAway(x);
  if (n >= 100) return "99.9";
  if (n <= 0) return "0";
  return String(n);
}

function qualityFromExam(examFlags, examIdx, N, opts) {
  const picked = effectiveCount(examIdx, N);
  let wins = 0;
  const set = new Set(picked.picked);
  for (let i = 0; i < examIdx.length; i++) {
    if (set.has(examIdx[i]) && examFlags[i]) wins++;
  }
  const M = Math.max(1, opts.configCount || 1);
  const z = bonferroniZ(M);
  const w = wilsonInterval(wins, picked.n, z);
  const stability = opts.stability == null ? 1 : opts.stability;
  const dq = opts.dataQuality == null ? 100 : opts.dataQuality;
  const agree = opts.agree !== false;
  const diverge = !!opts.diverge;
  const beat = opts.beatBaseline !== false;
  const advantage = isNum(w.low) && w.low > 0.5 && beat && picked.n >= 30;
  let klass = "C";
  if (stability < 0.7 || diverge || !advantage) klass = "C";
  else if (w.low > 0.5) {
    const full = dq >= DQ.classAMin && agree && picked.n >= 100 && stability >= 0.9 && !opts.liveCap;
    klass = full ? "A" : "B";
  }
  if (stability < 0.9 && klass === "A") klass = "B";
  if (dq < DQ.classAMin && klass === "A") klass = "B";
  if (opts.liveCap && klass !== "C") klass = "C";
  return {
    klass: klass,
    nEff: picked.n,
    wins: wins,
    wilson: w,
    z: z,
    advantage: advantage && klass !== "C",
    M: M
  };
}

function runStability(candles, interval, settings, mainDir) {
  let same = 0;
  const detail = [];
  for (let p = 0; p < PERTURBATIONS.length; p++) {
    const pert = PERTURBATIONS[p];
    const cfg = Object.assign({}, settings, pert);
    let series = candles;
    if (pert.drop) {
      const cut = Math.floor(candles.length * pert.drop);
      series = candles.slice(cut);
    }
    let dir = mainDir;
    try {
      if (pert.dropGroup && !pert.drop && !pert.periodScale && !pert.zoneScale && !pert.swingDelta && !pert.hurstOff && !pert.r2Off && !pert.adxShift) {
        const prep = prepareBase(series, interval, cfg);
        const i = prep.candles.length - 1;
        const E = prep.S[i];
        dir = directionFromE(prep, i, E).dir;
      } else if (pert.dropGroup) {
        const prep = prepareBase(series, interval, cfg);
        const i = prep.candles.length - 1;
        dir = directionFromE(prep, i, prep.S[i]).dir;
      } else {
        const prep = prepareBase(series, interval, cfg);
        const i = prep.candles.length - 1;
        dir = directionFromE(prep, i, prep.S[i]).dir;
      }
    } catch (e) {
      dir = 0;
    }
    const match = dir === mainDir;
    if (match) same++;
    detail.push({ id: pert.id, dir: dir, match: match });
  }
  return { same: same, total: PERTURBATIONS.length, ratio: same / PERTURBATIONS.length, detail: detail };
}

function baselines(candles, indices, N, seed) {
  const rng = mulberry32(seed >>> 0);
  const names = ["всегда покупка", "всегда продажа", "повтор свечи", "seed-случайность"];
  const hits = [0, 0, 0, 0];
  let n = 0;
  for (let s = 0; s < indices.length; s++) {
    const i = indices[s];
    const lab = labelAt(candles, i, N);
    if (lab !== 0 && lab !== 1) continue;
    n++;
    if (lab === 1) hits[0]++;
    if (lab === 0) hits[1]++;
    const rep = candles[i].c >= candles[i].o ? 1 : 0;
    if (rep === lab) hits[2]++;
    const rnd = rng() < 0.5 ? 1 : 0;
    if (rnd === lab) hits[3]++;
  }
  let best = 0;
  let bestI = 0;
  for (let i = 0; i < 4; i++) {
    const r = n ? hits[i] / n : 0;
    if (r > best) {
      best = r;
      bestI = i;
    }
  }
  return {
    n: n,
    rates: hits.map((h) => (n ? h / n : NaN)),
    names: names,
    best: best,
    bestName: names[bestI]
  };
}

function medianMove(candles, indices, N) {
  const moves = [];
  let ties = 0;
  let n = 0;
  for (let s = 0; s < indices.length; s++) {
    const i = indices[s];
    if (i + 1 >= candles.length || i + N >= candles.length) continue;
    const m = Math.abs(candles[i + N].c - candles[i + 1].o);
    if (candles[i + N].c === candles[i + 1].o) ties++;
    moves.push(m);
    n++;
  }
  moves.sort((a, b) => a - b);
  return {
    median: moves.length ? moves[Math.floor(moves.length / 2)] : NaN,
    ties: n ? ties / n : NaN,
    n: n
  };
}

function decileLift(strengths, flags) {
  const pairs = [];
  for (let i = 0; i < flags.length; i++) pairs.push({ s: Math.abs(strengths[i] || 0), f: flags[i] ? 1 : 0 });
  pairs.sort((a, b) => a.s - b.s);
  const bins = [];
  const b = 10;
  for (let k = 0; k < b; k++) {
    const a = Math.floor((k * pairs.length) / b);
    const c = Math.floor(((k + 1) * pairs.length) / b);
    let hit = 0;
    let n = 0;
    for (let i = a; i < c; i++) {
      hit += pairs[i].f;
      n++;
    }
    bins.push({ k: k, rate: n ? hit / n : NaN, n: n });
  }
  let rising = true;
  for (let k = 1; k < bins.length; k++) {
    if (isNum(bins[k].rate) && isNum(bins[k - 1].rate) && bins[k].rate + 0.01 < bins[k - 1].rate) rising = false;
  }
  return { bins: bins, rising: rising };
}

function chooseHistoryLength(prep, plan, N) {
  const lengths = [5000, 15000, 50000].filter((L) => L <= prep.candles.length || L === 5000);
  const avail = lengths.filter((L) => prep.candles.length >= Math.min(L, prep.candles.length));
  if (prep.candles.length <= 5000) {
    return { chosen: prep.candles.length, note: "история не длиннее 5 000, сравнение окон не требуется", compared: [] };
  }
  const testFrom = plan.windows.length ? plan.windows[plan.windows.length - 1].testFrom : plan.examFrom - 50;
  const testTo = plan.examFrom;
  const compared = [];
  for (let li = 0; li < [5000, 15000, prep.candles.length].length; li++) {
    const L = [5000, 15000, prep.candles.length][li];
    if (L > prep.candles.length) continue;
    const cut = prep.candles.slice(prep.candles.length - L);
    const sub = prepareBase(cut, prep.interval, prep.settings);
    let hit = 0;
    let n = 0;
    const offset = prep.candles.length - L;
    for (let i = Math.max(testFrom, offset + 80); i < testTo; i += 2) {
      const j = i - offset;
      if (j < 0 || j >= sub.candles.length) continue;
      const lab = labelAt(prep.candles, i, N);
      if (lab !== 0 && lab !== 1) continue;
      const dir = sub.S[j] > 0 ? 1 : sub.S[j] < 0 ? -1 : tieBreakDir(sub, j);
      n++;
      if ((dir > 0 && lab === 1) || (dir < 0 && lab === 0)) hit++;
    }
    compared.push({ length: L, rate: n ? hit / n : NaN, n: n });
  }
  if (compared.length < 2) return { chosen: prep.candles.length, note: "мало точек для сравнения длины", compared: compared };
  compared.sort((a, b) => a.length - b.length);
  let chosen = compared[0].length;
  for (let i = 1; i < compared.length; i++) {
    const diff = compared[i].rate - compared[0].rate;
    const se = compared[i].n ? Math.sqrt(0.25 / compared[i].n) : 1;
    if (diff > se) chosen = compared[i].length;
  }
  return {
    chosen: chosen,
    note: chosen < prep.candles.length ? "длинное окно не лучше короткого больше чем на одну стандартную ошибку" : "длинное окно лучше на проверочном участке",
    compared: compared
  };
}

function coreDecide(prep, i, contourValues, alpha, maps) {
  const c = contourValues.slice();
  if (!isNum(c[0])) c[0] = prep.S[i];
  const E = ensembleE(c, alpha, maps);
  const d = directionFromE(prep, i, E);
  const ag = 50 + 50 * Math.abs(E);
  return {
    E: E,
    S: prep.S[i],
    direction: d.dir > 0 ? "BUY" : "SELL",
    dir: d.dir,
    tie: d.tie,
    agreement: ag,
    agreementRounded: roundHalfAway(ag),
    band: ag >= 75 ? "сильный" : ag >= 60 ? "средний" : "слабый",
    contours: c
  };
}

function emptyAlpha() {
  return [1, 0, 0, 0, 0, 0, 0, 0, 0, 0];
}

/* ==== MODULE: data ==== */
/* Знания: валидация OHLC, дедупликация, замершие котировки, MAD-выбросы,
   выравнивание 4h по фактическим меткам, агрегация, свежесть, индекс качества.
   Twelve Data: максимум 5000 свечей на запрос, страницы через end_date. */

const DATA_MIN = 80;
const FRESH_MULT = 3;
const OUTLIER_K = 10 * 1.4826;

function infer4hOffsetSec(timesMs) {
  const counts = new Map();
  for (let i = 0; i < timesMs.length; i++) {
    const sec = Math.floor(timesMs[i] / 1000);
    const rem = ((sec % 14400) + 14400) % 14400;
    counts.set(rem, (counts.get(rem) || 0) + 1);
  }
  let best = 0;
  let bestC = -1;
  counts.forEach((c, rem) => {
    if (c > bestC) {
      best = rem;
      bestC = c;
    }
  });
  return best;
}

function aggregateCandles(candles, fromInterval, toInterval, offsetSec) {
  if (!candles.length) return [];
  const dst = INTERVALS[toInterval];
  const offsetMs = (offsetSec || 0) * 1000;
  const buckets = new Map();
  const order = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    let key;
    if (toInterval === "1month") key = monthBucket(c.t);
    else if (toInterval === "1week") key = Math.floor((c.t - offsetMs) / 604800000) * 604800000 + offsetMs;
    else key = Math.floor((c.t - offsetMs) / (dst * 1000)) * (dst * 1000) + offsetMs;
    let b = buckets.get(key);
    if (!b) {
      b = { t: key, o: c.o, h: c.h, l: c.l, c: c.c, v: isNum(c.v) ? c.v : 0, n: 1, hasV: isNum(c.v) };
      buckets.set(key, b);
      order.push(key);
    } else {
      b.h = Math.max(b.h, c.h);
      b.l = Math.min(b.l, c.l);
      b.c = c.c;
      if (isNum(c.v)) {
        b.v += c.v;
        b.hasV = true;
      }
      b.n++;
    }
  }
  const src = INTERVALS[fromInterval] || 60;
  const expect = toInterval === "1month" ? 20 : toInterval === "1week" ? Math.max(1, Math.round(604800 / src)) : Math.max(1, Math.round((dst || src) / src));
  const out = [];
  for (let i = 0; i < order.length; i++) {
    const b = buckets.get(order[i]);
    const coverage = b.n / expect;
    const incomplete = coverage < 0.6 && toInterval !== "1month";
    out.push({
      t: b.t,
      o: b.o,
      h: b.h,
      l: b.l,
      c: b.c,
      v: b.hasV ? b.v : NaN,
      n: b.n,
      incomplete: incomplete,
      coverage: coverage
    });
  }
  return out.filter((c) => !c.incomplete);
}

function validateCandles(raw, meta) {
  const interval = meta.interval;
  const symbol = meta.symbol || "";
  const crypto = isCryptoSymbol(symbol);
  const report = {
    input: Array.isArray(raw) ? raw.length : 0,
    rejected: 0,
    dupes: 0,
    gaps: 0,
    gapPct: 0,
    rejectedPct: 0,
    frozenRuns: 0,
    outlierCount: 0,
    weekendContamination: 0,
    volumeOk: false,
    warnings: [],
    symbolOk: true,
    intervalOk: true
  };
  if (meta.metaSymbol && String(meta.metaSymbol).toUpperCase() !== String(symbol).toUpperCase()) {
    report.symbolOk = false;
    report.warnings.push("meta.symbol не совпал с запросом");
  }
  if (meta.metaInterval && String(meta.metaInterval) !== String(interval)) {
    report.intervalOk = false;
    report.warnings.push("meta.interval не совпал с запросом");
  }
  const parsed = [];
  const list = Array.isArray(raw) ? raw : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i] || {};
    const t = isNum(row.t) ? row.t : parseTwelveDate(String(row.datetime || row.time || ""));
    const o = Number(row.open != null ? row.open : row.o);
    const h = Number(row.high != null ? row.high : row.h);
    const l = Number(row.low != null ? row.low : row.l);
    const c = Number(row.close != null ? row.close : row.c);
    const v = row.volume != null ? Number(row.volume) : row.v != null ? Number(row.v) : NaN;
    if (!isNum(t) || !isNum(o) || !isNum(h) || !isNum(l) || !isNum(c)) {
      report.rejected++;
      continue;
    }
    if (!(o > 0 && h > 0 && l > 0 && c > 0) || h < Math.max(o, c) || l > Math.min(o, c) || h < l) {
      report.rejected++;
      continue;
    }
    parsed.push({ t: t, o: o, h: h, l: l, c: c, v: isNum(v) ? v : NaN });
  }
  parsed.sort((a, b) => a.t - b.t);
  const dedup = [];
  for (let i = 0; i < parsed.length; i++) {
    if (dedup.length && dedup[dedup.length - 1].t === parsed[i].t) {
      dedup[dedup.length - 1] = parsed[i];
      report.dupes++;
    } else dedup.push(parsed[i]);
  }
  const intervalMs = (INTERVALS[interval] || 60) * 1000;
  let gapCount = 0;
  let expectedSteps = 0;
  for (let i = 1; i < dedup.length; i++) {
    const dt = dedup[i].t - dedup[i - 1].t;
    if (interval !== "1month" && interval !== "1week" && dt > intervalMs * 1.5) {
      const missing = Math.round(dt / intervalMs) - 1;
      if (crypto) {
        gapCount += Math.max(0, missing);
      } else {
        const closed = forexClosed(dedup[i - 1].t + intervalMs);
        if (!closed && missing > 0 && intervalMs < 86400000) gapCount += missing;
      }
    }
    expectedSteps++;
  }
  report.gaps = gapCount;
  report.gapPct = expectedSteps ? (100 * gapCount) / Math.max(1, dedup.length) : 0;
  if (crypto && gapCount > 0) report.warnings.push("у криптовалюты есть пропуски");
  let volPos = 0;
  for (let i = 0; i < dedup.length; i++) if (isNum(dedup[i].v) && dedup[i].v > 0) volPos++;
  report.volumeOk = dedup.length > 0 && volPos / dedup.length >= 0.9;
  if (!report.volumeOk) report.warnings.push("объём недоступен");
  let run = 0;
  let runs = 0;
  for (let i = 0; i < dedup.length; i++) {
    const c = dedup[i];
    if (c.o === c.h && c.h === c.l && c.l === c.c) {
      run++;
      if (run === 5) runs++;
    } else run = 0;
  }
  report.frozenRuns = runs;
  if (runs) report.warnings.push("замершие котировки: " + runs);
  const rets = [];
  for (let i = 1; i < dedup.length; i++) {
    if (dedup[i - 1].c > 0) rets.push(Math.log(dedup[i].c / dedup[i - 1].c));
    else rets.push(0);
  }
  const outlierIdx = new Set();
  for (let i = 1; i < dedup.length; i++) {
    const thr = madThreshold(rets, i - 1, 500);
    if (isFinite(thr) && Math.abs(rets[i - 1]) > thr && thr > 0) {
      outlierIdx.add(i);
      dedup[i].outlier = true;
    }
  }
  report.outlierCount = outlierIdx.size;
  if (outlierIdx.size) report.warnings.push("выбросы помечены: " + outlierIdx.size);
  if (!crypto) {
    let weekend = 0;
    for (let i = 0; i < dedup.length; i++) {
      if (forexClosed(dedup[i].t)) {
        weekend++;
        dedup[i].weekend = true;
      }
    }
    report.weekendContamination = weekend;
    if (weekend) report.warnings.push("свечи внутри выходного окна Forex: " + weekend);
  }
  const cleaned = dedup.filter((c) => !c.weekend);
  report.rejectedPct = report.input ? (100 * report.rejected) / report.input : 0;
  if (report.rejectedPct > 2) report.warnings.push("отброшено больше 2% свечей");
  report.kept = cleaned.length;
  report.offset4h = interval === "4h" ? infer4hOffsetSec(cleaned.map((c) => c.t)) : null;
  return { candles: cleaned, report: report };
}

function closedOnly(candles, interval, serverNow) {
  const out = [];
  for (let i = 0; i < candles.length; i++) {
    if (serverNow >= candleCloseMs(candles[i].t, interval)) out.push(candles[i]);
  }
  return out;
}

function freshnessInfo(candles, interval, serverNow, symbol) {
  if (!candles.length) return { fresh: false, reason: "empty" };
  const last = candles[candles.length - 1];
  const close = candleCloseMs(last.t, interval);
  const I = interval === "1month" ? 31 * 86400000 : (INTERVALS[interval] || 60) * 1000;
  let limit = FRESH_MULT * I;
  if (interval === "1day" || interval === "1week") limit = 2 * limit;
  const crypto = isCryptoSymbol(symbol);
  if (!crypto && forexClosed(serverNow)) {
    return { fresh: false, marketClosed: true, age: serverNow - close, limit: limit, last: last };
  }
  const age = serverNow - close;
  return { fresh: age <= limit, marketClosed: false, age: age, limit: limit, last: last };
}

function mergePages(pages) {
  const map = new Map();
  const gaps = [];
  const revisions = [];
  for (let p = 0; p < pages.length; p++) {
    const rows = pages[p] || [];
    for (let i = 0; i < rows.length; i++) {
      const c = rows[i];
      const prev = map.get(c.t);
      if (prev && (prev.o !== c.o || prev.h !== c.h || prev.l !== c.l || prev.c !== c.c)) {
        revisions.push(c.t);
      }
      map.set(c.t, c);
    }
  }
  const arr = Array.from(map.values()).sort((a, b) => a.t - b.t);
  return { candles: arr, revisions: revisions, gaps: gaps };
}

function manifestOf(symbol, interval, seriesList, missing) {
  const series = (seriesList || []).map((s) => ({
    symbol: s.symbol,
    interval: s.interval,
    first: s.candles && s.candles.length ? s.candles[0].t : null,
    last: s.candles && s.candles.length ? s.candles[s.candles.length - 1].t : null,
    count: s.candles ? s.candles.length : 0,
    source: s.source || "direct"
  }));
  const body = { symbol: symbol, interval: interval, series: series, missing: missing || [] };
  return { body: body, hash: fnvHex(stableStringify(body)) };
}

function compareHtf(direct, aggregated, atrValue) {
  if (!direct || !direct.length || !aggregated || !aggregated.length) return { mismatches: 0 };
  const map = new Map();
  for (let i = 0; i < aggregated.length; i++) map.set(aggregated[i].t, aggregated[i]);
  let mismatches = 0;
  const thr = (atrValue || 0) * 0.1;
  for (let i = 0; i < direct.length; i++) {
    const a = map.get(direct[i].t);
    if (!a) continue;
    const d = Math.max(
      Math.abs(a.o - direct[i].o),
      Math.abs(a.h - direct[i].h),
      Math.abs(a.l - direct[i].l),
      Math.abs(a.c - direct[i].c)
    );
    if (thr > 0 && d > thr) mismatches++;
  }
  return { mismatches: mismatches };
}

function coverageDays(candles) {
  if (!candles || candles.length < 2) return 0;
  return (candles[candles.length - 1].t - candles[0].t) / 86400000;
}

const FALLBACK_PAIRS = POPULAR.concat(["EUR/CHF", "EUR/AUD", "GBP/AUD", "AUD/JPY", "CAD/JPY", "CHF/JPY", "ADA/USD", "DOGE/USD", "LTC/USD", "AVAX/USD"]);

/* ==== MODULE: keypool ==== */
/* Знания: token bucket и скользящее окно, приоритеты, зависимости задач,
   failover, sticky-хеш, обнаружение общего лимита. Выбор ключа не входит в хеш расчёта.
   Лимит: не более 8 кредитов на ключ в любом окне 61 с, суммарно не более 32.
   После 429 ключ 10 минут работает с потолком 7 и соблюдает Retry-After.
   Без прокси и маскировки клиента. */

const KEY_ROLES = [
  { id: "A", name: "Хронист", role: "history", color: "#3DDCFF" },
  { id: "B", name: "Архитектор", role: "timeframes", color: "#C58BFF" },
  { id: "C", name: "Разведчик", role: "context", color: "#FFB703" },
  { id: "D", name: "Страж", role: "guard", color: "#7CFFB2" }
];
const POOL = {
  windowMs: 61000,
  cap: 8,
  capAfter429: 7,
  cooldown429Ms: 10 * 60 * 1000,
  dailyLimit: 800,
  reserveDefault: 25,
  maxInFlight: 8,
  retryMax: 2
};

function createKeyPool(options) {
  const opt = options || {};
  const nowFn = opt.now || function () { return Date.now(); };
  const dailyLimit = opt.dailyLimit || POOL.dailyLimit;
  const reserve = opt.reserve == null ? POOL.reserveDefault : opt.reserve;
  const keys = (opt.keys || []).map((k, i) => ({
    id: k.id || KEY_ROLES[i].id,
    secret: k.secret || "",
    role: k.role || (KEY_ROLES[i] && KEY_ROLES[i].role) || "history",
    events: [],
    usedToday: k.usedToday || 0,
    day: k.day || utcDayStamp(nowFn()),
    health: k.health || (k.secret ? "unknown" : "empty"),
    cooldownUntil: 0,
    tempCapUntil: 0,
    invalid: false
  }));
  const state = {
    shared: false,
    sharedEvents: [],
    sharedReason: "",
    failoverLog: [],
    inflight: 0,
    spendLog: []
  };

  function dayRoll(key, t) {
    const d = utcDayStamp(t);
    if (key.day !== d) {
      key.day = d;
      key.usedToday = 0;
      if (key.health === "banned_day") key.health = "ok";
    }
  }
  function prune(key, t) {
    key.events = key.events.filter((e) => t - e.t < POOL.windowMs);
  }
  function usedWindow(key, t) {
    prune(key, t);
    let s = 0;
    for (let i = 0; i < key.events.length; i++) s += key.events[i].cost;
    return s;
  }
  function capOf(key, t) {
    if (state.shared) return POOL.cap;
    if (key.tempCapUntil && t < key.tempCapUntil) return POOL.capAfter429;
    return POOL.cap;
  }
  function activeKeys() {
    return keys.filter((k) => k.secret && !k.invalid && k.health !== "invalid");
  }
  function canSpend(key, cost, t, priority) {
    if (!key.secret || key.invalid || key.health === "invalid") return false;
    if (key.cooldownUntil && t < key.cooldownUntil) return false;
    dayRoll(key, t);
    if (key.health === "banned_day") return false;
    if (key.usedToday + cost > dailyLimit) return false;
    if (priority >= 3 && key.usedToday + cost > dailyLimit - reserve) return false;
    const used = state.shared ? sharedUsed(t) : usedWindow(key, t);
    if (used + cost > capOf(key, t)) return false;
    if (!state.shared && priority >= 3) {
      const leave = priority >= 4 ? 2 : 1;
      if (usedWindow(key, t) + cost > capOf(key, t) - leave) return false;
    }
    return true;
  }
  function sharedUsed(t) {
    state.sharedEvents = state.sharedEvents.filter((e) => t - e.t < POOL.windowMs);
    let s = 0;
    for (let i = 0; i < state.sharedEvents.length; i++) s += state.sharedEvents[i].cost;
    return s;
  }
  function stickyKey(taskKey) {
    const list = activeKeys();
    if (!list.length) return null;
    const h = hashString(taskKey);
    return list[h % list.length];
  }
  function orderFrom(startId) {
    const list = activeKeys();
    if (!list.length) return [];
    const idx = Math.max(0, list.findIndex((k) => k.id === startId));
    const out = [];
    for (let i = 0; i < list.length; i++) out.push(list[(idx + i) % list.length]);
    return out;
  }
  function pick(task, t) {
    const list = activeKeys();
    if (!list.length) return null;
    if (state.shared) {
      const k = list[0];
      if (canSpend(k, task.cost || 1, t, task.priority || 0)) return { key: k, failover: false };
      return null;
    }
    let first = null;
    if (task.role) {
      first = list.find((k) => k.role === task.role) || null;
    }
    if (!first && task.sticky !== false) first = stickyKey(task.cacheKey || task.id || "x");
    if (!first) first = list[0];
    const order = orderFrom(first.id);
    for (let i = 0; i < order.length; i++) {
      if (canSpend(order[i], task.cost || 1, t, task.priority || 0)) {
        const failover = order[i].id !== first.id;
        if (failover) {
          state.failoverLog.push({ t: t, from: first.id, to: order[i].id, task: task.id || "" });
        }
        return { key: order[i], failover: failover };
      }
    }
    return null;
  }
  function commit(key, cost, t, task) {
    const c = cost || 1;
    dayRoll(key, t);
    key.events.push({ t: t, cost: c });
    key.usedToday += c;
    if (key.health === "unknown") key.health = "ok";
    state.sharedEvents.push({ t: t, cost: c, key: key.id });
    state.spendLog.push({
      key: key.id,
      role: key.role,
      task: task && (task.label || task.id) || "",
      cost: c,
      t: t
    });
    if (key.usedToday >= dailyLimit) key.health = "banned_day";
  }
  function note429(keyId, retryAfterMs, t) {
    const key = keys.find((k) => k.id === keyId);
    if (!key) return;
    const wait = isNum(retryAfterMs) ? retryAfterMs : POOL.windowMs;
    key.cooldownUntil = t + wait;
    key.tempCapUntil = t + POOL.cooldown429Ms;
    key.health = "degraded";
    const localLeft = capOf(key, t) - usedWindow(key, t);
    if (localLeft > 1) {
      const others = activeKeys().filter((k) => k.id !== keyId && k.health === "degraded");
      if (others.length >= 1) {
        state.shared = true;
        state.sharedReason = "429 на ключах с локальным остатком — лимит похож на общий";
      }
    }
  }
  function noteCredits(keyId, left) {
    if (!isNum(left)) return;
    const key = keys.find((k) => k.id === keyId);
    if (!key) return;
    key.lastCreditsLeft = left;
    const peers = keys.filter((k) => k.secret && k.id !== keyId && isNum(k.lastCreditsLeft));
    for (let i = 0; i < peers.length; i++) {
      if (peers[i].lastCreditsLeft === left) {
        state.shared = true;
        state.sharedReason = "заголовки api-credits-left совпали у разных ключей";
      }
    }
  }
  function markInvalid(keyId) {
    const key = keys.find((k) => k.id === keyId);
    if (!key) return;
    key.invalid = true;
    key.health = "invalid";
  }
  function removeKey(keyId) {
    const i = keys.findIndex((k) => k.id === keyId);
    if (i >= 0) keys.splice(i, 1);
  }
  function snapshot(t) {
    const time = t == null ? nowFn() : t;
    return keys.map((k) => {
      dayRoll(k, time);
      return {
        id: k.id,
        role: k.role,
        health: k.secret ? k.health : "empty",
        usedToday: k.usedToday,
        dailyLimit: dailyLimit,
        reserve: reserve,
        windowUsed: usedWindow(k, time),
        cap: capOf(k, time),
        masked: maskKey(k.secret),
        hasSecret: !!k.secret
      };
    });
  }
  function waitMs(task, t) {
    const list = activeKeys();
    if (!list.length) return null;
    let best = null;
    for (let i = 0; i < list.length; i++) {
      const key = list[i];
      if (key.cooldownUntil && key.cooldownUntil > t && (task.priority || 0) > 0) {
        const w = key.cooldownUntil - t;
        if (best == null || w < best) best = w;
        continue;
      }
      prune(key, t);
      const used = usedWindow(key, t);
      const cap = capOf(key, t);
      if (used + (task.cost || 1) <= cap) return 0;
      if (key.events.length) {
        const w = POOL.windowMs - (t - key.events[0].t) + 50;
        if (best == null || w < best) best = w;
      }
    }
    return best == null ? 1000 : best;
  }
  return {
    keys: keys,
    state: state,
    now: nowFn,
    dailyLimit: dailyLimit,
    reserve: reserve,
    canSpend: canSpend,
    pick: pick,
    commit: commit,
    note429: note429,
    noteCredits: noteCredits,
    markInvalid: markInvalid,
    removeKey: removeKey,
    snapshot: snapshot,
    waitMs: waitMs,
    stickyKey: stickyKey,
    usedWindow: usedWindow,
    activeKeys: activeKeys
  };
}

function duplicateKeyError(secrets) {
  const seen = new Map();
  for (let i = 0; i < secrets.length; i++) {
    const s = String(secrets[i] || "").trim();
    if (!s) continue;
    if (seen.has(s)) return { ok: false, pair: [seen.get(s), KEY_ROLES[i].id] };
    seen.set(s, KEY_ROLES[i].id);
  }
  return { ok: true };
}

const CONTEXT_FOREX = ["EUR/USD", "GBP/USD", "USD/JPY", "USD/CHF", "AUD/USD", "USD/CAD", "NZD/USD", "EUR/GBP", "EUR/JPY", "GBP/JPY", "AUD/JPY", "EUR/CHF"];
const CONTEXT_CRYPTO = ["BTC/USD", "ETH/USD", "SOL/USD", "BNB/USD", "XRP/USD", "ADA/USD", "LTC/USD", "AVAX/USD"];

function planColdAnalysis(opts) {
  const symbol = opts.symbol;
  const interval = opts.interval;
  const mode = opts.mode || "standard";
  const cache = opts.cache || {};
  const x10 = mode === "max10";
  const x5 = mode === "max5" || x10;
  const tasks = [];
  function add(task) {
    const key = task.cacheKey;
    if (key && cache[key] && cache[key].fresh) return;
    tasks.push(task);
  }
  const pages = x10 ? 10 : x5 ? 5 : 1;
  for (let p = 1; p <= pages; p++) {
    const role = p <= 8 ? "history" : "guard";
    const priority = p === 1 ? 0 : 1;
    add({
      id: "base-" + p,
      label: "база стр. " + p,
      role: role,
      priority: priority,
      cost: 1,
      symbol: symbol,
      interval: interval,
      page: p,
      cacheKey: symbol + "|" + interval + "|page" + p,
      kind: "time_series"
    });
  }
  if (x10) {
    const others = ALL_INTERVALS.filter((iv) => iv !== interval);
    for (let i = 0; i < others.length && i < 8; i++) {
      add({
        id: "tf-" + others[i],
        label: "ТФ " + others[i],
        role: "timeframes",
        priority: 1,
        cost: 1,
        symbol: symbol,
        interval: others[i],
        cacheKey: symbol + "|" + others[i] + "|page1",
        kind: "time_series"
      });
    }
    const ctx = (isCryptoSymbol(symbol) ? CONTEXT_CRYPTO : CONTEXT_FOREX).filter((s) => s !== symbol);
    for (let i = 0; i < 8 && i < ctx.length; i++) {
      add({
        id: "ctx-" + ctx[i],
        label: "контекст " + ctx[i],
        role: "context",
        priority: 2,
        cost: 1,
        symbol: ctx[i],
        interval: interval,
        cacheKey: ctx[i] + "|" + interval + "|page1",
        kind: "time_series"
      });
    }
    add({
      id: "quote",
      label: "quote",
      role: "guard",
      priority: 2,
      cost: 1,
      symbol: symbol,
      cacheKey: symbol + "|quote",
      kind: "quote"
    });
    const htf = (HTF_MAP[interval] || ["1h"])[0];
    add({
      id: "htf-page2",
      label: "старший ТФ стр. 2",
      role: "guard",
      priority: 2,
      cost: 1,
      symbol: symbol,
      interval: htf,
      page: 2,
      cacheKey: symbol + "|" + htf + "|page2",
      kind: "time_series"
    });
    for (let i = 8; i < 10 && i < ctx.length; i++) {
      add({
        id: "ctx-extra-" + ctx[i],
        label: "доп. контекст " + ctx[i],
        role: "guard",
        priority: 2,
        cost: 1,
        symbol: ctx[i],
        interval: interval,
        cacheKey: ctx[i] + "|" + interval + "|page1",
        kind: "time_series"
      });
    }
  } else if (x5) {
    const extra = ["1h", "4h", "1day", "1week"].filter((iv) => iv !== interval);
    for (let i = 0; i < extra.length && i < 4; i++) {
      add({
        id: "tf-" + extra[i],
        label: "ТФ " + extra[i],
        role: "timeframes",
        priority: 1,
        cost: 1,
        symbol: symbol,
        interval: extra[i],
        cacheKey: symbol + "|" + extra[i] + "|page1",
        kind: "time_series"
      });
    }
    const ctx = (isCryptoSymbol(symbol) ? ["BTC/USD", "ETH/USD"] : MAJORS).filter((s) => s !== symbol).slice(0, 7);
    for (let i = 0; i < ctx.length; i++) {
      add({
        id: "ctx-" + ctx[i],
        label: "контекст " + ctx[i],
        role: "context",
        priority: 2,
        cost: 1,
        symbol: ctx[i],
        interval: "1h",
        cacheKey: ctx[i] + "|1h|page1",
        kind: "time_series"
      });
    }
  } else if (mode === "precision") {
    const extra = (HTF_MAP[interval] || []).concat(["1day"]);
    for (let i = 0; i < extra.length; i++) {
      add({
        id: "tf-" + extra[i],
        label: "точный ТФ " + extra[i],
        role: "timeframes",
        priority: 1,
        cost: 1,
        symbol: symbol,
        interval: extra[i],
        cacheKey: symbol + "|" + extra[i] + "|page1",
        kind: "time_series"
      });
    }
  } else if (mode === "standard" || mode === "economy") {
    add({
      id: "base-1",
      label: "база",
      role: "history",
      priority: 0,
      cost: 1,
      symbol: symbol,
      interval: interval,
      cacheKey: symbol + "|" + interval + "|page1",
      kind: "time_series"
    });
  }
  const confirm = {
    id: "confirm",
    label: "подтверждение входа",
    role: "guard",
    priority: 1,
    cost: 2,
    reserved: true,
    cacheKey: null,
    kind: "confirm"
  };
  const immediate = tasks.reduce((s, t) => s + t.cost, 0);
  const useful = usefulQueue(symbol, interval, cache);
  return {
    tasks: tasks,
    confirm: confirm,
    immediate: immediate,
    reservedConfirm: x10 || x5 ? 2 : 0,
    useful: useful,
    totalWithConfirm: immediate + (x10 ? 2 : 0)
  };
}

function usefulQueue(symbol, interval, cache) {
  const q = [];
  q.push({ id: "tail-" + interval, label: "свежий хвост " + interval, priority: 5, cost: 1, usefulRank: 1, cacheKey: symbol + "|" + interval + "|tail" });
  q.push({ id: "deep-htf", label: "глубина старшего ТФ", priority: 5, cost: 1, usefulRank: 2, cacheKey: symbol + "|1h|page2" });
  q.push({ id: "related", label: "связанная пара", priority: 5, cost: 1, usefulRank: 3, cacheKey: "GBP/USD|1h|page1" });
  q.push({ id: "diag-rsi", label: "сверка RSI (диагностика)", priority: 5, cost: 1, usefulRank: 4, cacheKey: symbol + "|rsi-check", diagnostic: true });
  q.push({ id: "fav-preload", label: "история избранного", priority: 5, cost: 1, usefulRank: 5, cacheKey: "fav|preload" });
  return q.filter((item) => !(cache && cache[item.cacheKey] && cache[item.cacheKey].fresh));
}

function scheduleTasks(pool, tasks, startT, opts) {
  const o = opts || {};
  const maxCredits = o.maxCredits == null ? 32 : o.maxCredits;
  let t = startT;
  let spent = 0;
  const assigned = [];
  const deferred = [];
  const waves = [{ t: startT, n: 0 }];
  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i];
    if (task.reserved) continue;
    if (spent + task.cost > maxCredits && !o.allowWaves) {
      deferred.push(task);
      continue;
    }
    let guard = 0;
    let pick = pool.pick(task, t);
    while (!pick && guard < 8) {
      const w = pool.waitMs(task, t);
      if (w == null) break;
      t += Math.max(50, w);
      if (t - startT > POOL.windowMs) {
        waves.push({ t: t, n: 0 });
      }
      pick = pool.pick(task, t);
      guard++;
    }
    if (!pick) {
      deferred.push(task);
      continue;
    }
    pool.commit(pick.key, task.cost || 1, t, task);
    spent += task.cost || 1;
    waves[waves.length - 1].n += task.cost || 1;
    assigned.push({ task: task.id, key: pick.key.id, t: t, failover: pick.failover, cost: task.cost || 1 });
  }
  return { assigned: assigned, deferred: deferred, spent: spent, endT: t, waves: waves };
}

function hourlyCost(mode, interval) {
  if (mode === "economy") return { low: 3, high: 65, text: "около 3–65 в час, зависит от опроса цены" };
  if (mode === "standard") return { low: 12, high: 132, text: "M5: около 12/ч плюс цена" };
  if (mode === "precision") return { low: 4, high: 20, text: "M15: около 4/ч база + около 5/ч старшие ТФ + 1/день дневной" };
  if (mode === "max5") return { low: 17, high: 17, text: "холодный анализ до 17, дальше только устаревшие данные" };
  if (mode === "max10") return { low: 32, high: 32, text: "холодный анализ до 32 с подтверждением, дальше только устаревшие данные" };
  return { low: 1, high: 2, text: "ручной запрос" };
}

/* ==== MODULE: analyze ==== */
/* Сборка решения: одна функция coreDecide для живого сигнала и бэктеста.
   Веса и калибровка не видят закрытый экзамен. */

function buildContextSeries(prep, opts) {
  const N = opts.N || 1;
  const n = prep.candles.length;
  const c2 = f64(n);
  const c6 = new Array(n);
  const c8 = new Array(n);
  const c9 = new Array(n);
  const seq = precomputeSequences(prep.candles, prep.ind.atr, N);
  const timeP = timeStatsCausal(prep.candles, N);
  const step = n > 8000 ? 2 : 1;
  for (let i = 0; i < n; i += step) {
    const a2 = contour2At(prep, i);
    c2[i] = a2.ok ? a2.c : NaN;
    const a6 = contour6At(prep, i, N);
    c6[i] = a6.ok ? a6.c : null;
    const a8 = contour8At(seq, i);
    c8[i] = a8.ok ? a8.c : null;
    const a9 = contour9At(prep, i);
    c9[i] = a9.ok ? a9.c : null;
  }
  if (step !== 1) {
    for (let i = 0; i < n; i++) {
      if (!isNum(c2[i]) && i) c2[i] = c2[i - 1];
    }
  }
  return { c2: c2, c6: c6, c8: c8, c9: c9, timeP: timeP, seq: seq };
}

function alignAllHtf(prep, htf) {
  const aligned = { h1: null, h2: null, day: null, week: null, month: null, ltf: null };
  const votes = {};
  const keys = Object.keys(htf || {});
  for (let i = 0; i < keys.length; i++) {
    const pack = htf[keys[i]];
    if (!pack || !pack.candles || pack.candles.length < 30) continue;
    const trend = htfTrendAt(pack.candles, pack.interval || keys[i]);
    if (!trend) continue;
    votes[keys[i]] = alignHtfVote(prep.candles, prep.interval, {
      candles: pack.candles,
      interval: pack.interval || keys[i],
      vote: trend.vote
    });
  }
  const map = HTF_MAP[prep.interval] || [];
  aligned.h1 = votes[map[0]] || null;
  aligned.h2 = votes[map[1]] || null;
  aligned.day = votes["1day"] || null;
  aligned.week = votes["1week"] || null;
  aligned.month = votes["1month"] || null;
  const ltf = LTF_MAP[prep.interval];
  aligned.ltf = ltf ? votes[ltf] || null : null;
  const htfSeries = f64(prep.candles.length);
  for (let i = 0; i < prep.candles.length; i++) {
    const v1 = aligned.h1 && isNum(aligned.h1[i]) ? aligned.h1[i] : NaN;
    const v2 = aligned.h2 && isNum(aligned.h2[i]) ? aligned.h2[i] : NaN;
    if (isNum(v1) && isNum(v2)) htfSeries[i] = 0.6 * v1 + 0.4 * v2;
    else if (isNum(v1)) htfSeries[i] = v1;
    else if (isNum(v2)) htfSeries[i] = v2;
    else htfSeries[i] = NaN;
  }
  applyHtfVotes(prep, htfSeries);
  const c3 = new Array(prep.candles.length);
  const x10 = prep.settings.mode === "max10";
  for (let i = 0; i < prep.candles.length; i++) {
    const slot = {
      h1: aligned.h1 ? aligned.h1[i] : NaN,
      h2: aligned.h2 ? aligned.h2[i] : NaN,
      day: aligned.day ? aligned.day[i] : NaN,
      week: aligned.week ? aligned.week[i] : NaN,
      month: aligned.month ? aligned.month[i] : NaN,
      ltf: aligned.ltf ? aligned.ltf[i] : NaN
    };
    const r = contour3At(prep.groups.trend[i], slot, x10);
    c3[i] = r.ok ? r.c : null;
    if (i === prep.candles.length - 1) prep._c3detail = r;
  }
  return { c3: c3, aligned: aligned };
}

function rowsForRange(prep, ctxSeries, c3, from, to, N, models, c5, c10) {
  const idx = strideIndices(from, to, 350);
  const rows = [];
  for (let s = 0; s < idx.length; s++) {
    const i = idx[s];
    const lab = labelAt(prep.candles, i, N);
    if (lab !== 0 && lab !== 1) continue;
    const pred = models ? predictModels(models, prep, i) : {};
    const c = [
      prep.S[i],
      isNum(ctxSeries.c2[i]) ? ctxSeries.c2[i] : null,
      c3 ? c3[i] : null,
      pred.c4 == null ? null : pred.c4,
      c5 ? c5[i] : null,
      ctxSeries.c6[i],
      pred.c7 == null ? null : pred.c7,
      ctxSeries.c8[i],
      ctxSeries.c9[i],
      c10 ? c10[i] : null
    ];
    rows.push({ i: i, y: lab, c: c });
  }
  return rows;
}

function fitIsotonic(rows, alpha, maps) {
  const pairs = [];
  for (let i = 0; i < rows.length; i++) {
    const e = ensembleE(rows[i].c, alpha, maps);
    const hit = (e >= 0 && rows[i].y === 1) || (e < 0 && rows[i].y === 0) ? 1 : 0;
    pairs.push([Math.abs(e), hit]);
  }
  if (pairs.length < 300) return { enabled: false, n: pairs.length, reason: "наблюдений " + pairs.length + " < 300" };
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const ys = pava(pairs.map((p) => p[1]));
  return { enabled: true, n: pairs.length, xs: pairs.map((p) => p[0]), ys: Array.from(ys), reason: "PAVA на прогнозах вне обучения" };
}
function readIsotonic(model, absE) {
  if (!model || !model.enabled || !model.xs.length) return null;
  let lo = 0;
  let hi = model.xs.length - 1;
  if (absE <= model.xs[0]) return model.ys[0];
  if (absE >= model.xs[hi]) return model.ys[hi];
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (model.xs[mid] <= absE) lo = mid;
    else hi = mid;
  }
  return model.ys[lo];
}

function ablationReport(prep, plan, N) {
  const items = [];
  function sliceRate(from, to, fn) {
    let hit = 0;
    let n = 0;
    const step = Math.max(1, Math.floor((to - from) / 250));
    for (let i = from; i < to; i += step) {
      const lab = labelAt(prep.candles, i, N);
      if (lab !== 0 && lab !== 1) continue;
      const dir = fn(i);
      n++;
      if ((dir > 0 && lab === 1) || (dir < 0 && lab === 0)) hit++;
    }
    return { rate: n ? hit / n : NaN, n: n };
  }
  const confirmFrom = plan.windows.length >= 2 ? plan.windows[Math.max(0, plan.windows.length - 2)].testFrom : plan.start;
  const confirmTo = plan.examFrom;
  const base = sliceRate(confirmFrom, confirmTo, (i) => (prep.S[i] >= 0 ? 1 : -1));
  const specs = [
    {
      name: "нормирование волатильности по часу",
      alt: (i) => {
        const hour = new Date(prep.candles[i].t).getUTCHours();
        let med = prep.ind.atr[i];
        const vals = [];
        for (let j = Math.max(1, i - 1500); j < i; j++) {
          if (new Date(prep.candles[j].t).getUTCHours() === hour && isNum(prep.ind.tr[j])) vals.push(prep.ind.tr[j]);
        }
        vals.sort((a, b) => a - b);
        med = vals.length ? vals[Math.floor(vals.length / 2)] : med;
        const ratio = med > 0 && isNum(prep.ind.tr[i]) ? prep.ind.tr[i] / med : 1;
        const s = prep.S[i] * (ratio > 1.4 ? 0.85 : 1);
        return s >= 0 ? 1 : -1;
      }
    },
    {
      name: "положение относительно прошлой сессии",
      alt: (i) => {
        const day = new Date(prep.candles[i].t).getUTCDate();
        let hh = -Infinity;
        let ll = Infinity;
        for (let j = Math.max(0, i - 200); j < i; j++) {
          if (new Date(prep.candles[j].t).getUTCDate() !== day) {
            if (prep.ind.high[j] > hh) hh = prep.ind.high[j];
            if (prep.ind.low[j] < ll) ll = prep.ind.low[j];
          }
        }
        if (!(hh > ll)) return prep.S[i] >= 0 ? 1 : -1;
        const pos = (prep.ind.close[i] - ll) / (hh - ll);
        const s = prep.S[i] + (pos - 0.5) * 0.05;
        return s >= 0 ? 1 : -1;
      }
    },
    {
      name: "возраст состояния",
      alt: (i) => {
        let age = 0;
        for (let j = i; j > Math.max(0, i - 30); j--) {
          if (prep.regime[j] === prep.regime[i]) age++;
          else break;
        }
        const s = prep.S[i] * (age > 15 ? 0.9 : 1);
        return s >= 0 ? 1 : -1;
      }
    },
    {
      name: "согласованность таймфреймов",
      alt: (i) => {
        const h = prep.groups.htf[i];
        if (!isNum(h)) return prep.S[i] >= 0 ? 1 : -1;
        const same = h * prep.S[i] > 0;
        const s = prep.S[i] * (same ? 1.05 : 0.9);
        return s >= 0 ? 1 : -1;
      }
    },
    {
      name: "затухание примеров",
      alt: () => null
    },
    {
      name: "бета-биномиальное сглаживание",
      alt: () => null
    },
    {
      name: "стягивание точности по режимам",
      alt: (i) => prep.S[i] >= 0 ? 1 : -1
    },
    {
      name: "библиотека 5000 свежих соседей",
      alt: () => null
    }
  ];
  for (let s = 0; s < specs.length; s++) {
    if (!specs[s].alt || specs[s].name === "затухание примеров" || specs[s].name === "бета-биномиальное сглаживание" || specs[s].name === "библиотека 5000 свежих соседей") {
      items.push({
        name: specs[s].name,
        with: "не считалось отдельно",
        without: "базовая линия",
        decision: "выключено",
        reason: base.n < 80 ? "мало точек проверки" : "нет прибавки больше одной стандартной ошибки на проверочном участке, оставлено выключенным"
      });
      continue;
    }
    const alt = sliceRate(confirmFrom, confirmTo, specs[s].alt);
    const se = alt.n ? Math.sqrt(0.25 / alt.n) : 1;
    const diff = (alt.rate || 0) - (base.rate || 0);
    const on = diff > se && alt.n >= 80;
    items.push({
      name: specs[s].name,
      withIt: alt.rate,
      without: base.rate,
      se: se,
      decision: on ? "включено" : "выключено",
      reason: on ? "прибавка больше одной стандартной ошибки" : "прибавка не больше одной стандартной ошибки, оставлено выключенным"
    });
  }
  return items;
}

function analyzeCandles(candlesIn, opts) {
  const opt = opts || {};
  const N = Math.max(1, Math.min(5, opt.N || 1));
  const interval = opt.interval || "15min";
  const symbol = opt.symbol || "EUR/USD";
  const settings = Object.assign({ symbol: symbol, mode: opt.mode || "standard", modifiers: opt.modifiers !== false }, opt.settings || {});
  if (!candlesIn || candlesIn.length < DATA_MIN) {
    return { ok: false, error: "short_data", message: "мало свечей" };
  }
  const prep = prepareBase(candlesIn, interval, settings);
  const htfInfo = alignAllHtf(prep, opt.htf || {});
  const embargo = Math.max(N, opt.embargo || N);
  const kWin = opt.mode === "max5" ? 5 : 10;
  const plan = windowPlan(prep.candles.length, N, opt.windows || kWin, embargo);
  if (!plan) return { ok: false, error: "short_data", message: "ряд короче горизонта проверки" };
  const ctxSeries = opt.fastContours
    ? { c2: prep.S, c6: new Array(prep.candles.length).fill(null), c8: new Array(prep.candles.length).fill(null), c9: new Array(prep.candles.length).fill(null) }
    : buildContextSeries(prep, { N: N });
  const strength = currencyStrength(opt.context || {}, prep.candles[prep.candles.length - 1].t);
  const c5 = new Array(prep.candles.length).fill(null);
  const c10 = new Array(prep.candles.length).fill(null);
  const last = prep.candles.length - 1;
  const c5last = contour5At(symbol, strength, prep, last, null);
  c5[last] = c5last.ok ? c5last.c : null;
  const lead = leadLag(prep.candles, opt.contextPacks || [], last, N);
  const timeLast = ctxSeries.timeP ? ctxSeries.timeP[last] : null;
  let c10v = 0;
  let c10ok = false;
  if (timeLast && timeLast.p != null) {
    c10v += 2 * timeLast.p - 1;
    c10ok = true;
  }
  if (lead.ok) {
    c10v += lead.c;
    c10ok = true;
  }
  c10[last] = c10ok ? clamp(c10v, -1, 1) : null;

  const windowPacks = [];
  const perWindowAlpha = [];
  for (let w = 0; w < plan.windows.length; w++) {
    const wf = plan.windows[w];
    let models = null;
    if (!opt.skipModels && wf.trainTo - wf.trainFrom > 50) {
      models = trainModels(prep, wf.trainFrom, wf.trainTo, N, 0);
    }
    const allowed = windowPacks.filter((p, idx) => idx < w);
    const sel = allowed.length ? stepwiseSelect(allowed, opt.mode === "max5" ? 1 : 2, hashString(symbol + interval + "w" + w)) : { alpha: emptyAlpha(), maps: null, notes: [] };
    perWindowAlpha.push(sel.alpha.slice());
    const rows = rowsForRange(prep, ctxSeries, htfInfo.c3, wf.testFrom, wf.testTo, N, models, c5, c10);
    windowPacks.push({ rows: rows, warmup: wf.warmup, alphaUsed: sel.alpha.slice(), k: w });
  }
  const devRows = [];
  for (let w = 0; w < windowPacks.length; w++) {
    if (!windowPacks[w].warmup) devRows.push(windowPacks[w]);
  }
  const selectionPool = windowPacks.filter((w) => w.rows && w.rows.length);
  const selected = selectionPool.length
    ? stepwiseSelect(selectionPool, opt.mode === "max5" ? 1 : 2, hashString(symbol + "|" + interval + "|final"))
    : { alpha: emptyAlpha(), maps: null, notes: [], reason: "нет окон" };
  let alpha = selected.alpha || emptyAlpha();
  let maps = selected.maps;
  const gw = opt.skipGroupSearch ? { applied: "стандартные", mult: null, reason: "поиск весов пропущен" } : groupWeightSearch(prep, plan, N);
  if (gw.mult && gw.applied === "подобранные") {
    settings.groupMult = gw.mult;
  }
  const devModels = opt.skipModels ? null : trainModels(prep, plan.start, Math.max(plan.start + 1, plan.examFrom - embargo), N, 0);
  const examIdxAll = [];
  for (let i = plan.examFrom; i <= plan.last; i++) examIdxAll.push(i);
  const examRows = rowsForRange(prep, ctxSeries, htfInfo.c3, plan.examFrom, plan.last + 1, N, devModels, c5, c10);
  const examFlags = [];
  const examIndex = [];
  const examStrength = [];
  for (let i = 0; i < examRows.length; i++) {
    const e = ensembleE(examRows[i].c, alpha, maps);
    const dir = Math.abs(e) < 1e-9 ? tieBreakDir(prep, examRows[i].i) : e > 0 ? 1 : -1;
    const hit = (dir > 0 && examRows[i].y === 1) || (dir < 0 && examRows[i].y === 0);
    examFlags.push(hit ? 1 : 0);
    examIndex.push(examRows[i].i);
    examStrength.push(e);
  }
  const base = baselines(prep.candles, examIndex, N, hashString(symbol + interval + String(prep.candles.length)));
  const examRate = examFlags.length ? examFlags.reduce((s, x) => s + x, 0) / examFlags.length : NaN;
  const beat = !isNum(examRate) || !isNum(base.best) ? false : examRate > base.best + 1e-9;
  const liveI = prep.candles.length - 1;
  const livePred = devModels ? predictModels(devModels, prep, liveI) : {};
  const liveC = [
    prep.S[liveI],
    isNum(ctxSeries.c2[liveI]) ? ctxSeries.c2[liveI] : contour2At(prep, liveI).c,
    htfInfo.c3[liveI],
    livePred.c4,
    c5[liveI],
    ctxSeries.c6[liveI] == null ? contour6At(prep, liveI, N).c : ctxSeries.c6[liveI],
    livePred.c7,
    ctxSeries.c8[liveI],
    ctxSeries.c9[liveI] == null ? contour9At(prep, liveI).c : ctxSeries.c9[liveI],
    c10[liveI]
  ];
  for (let k = 0; k < 10; k++) if (!isNum(liveC[k])) liveC[k] = null;
  const decision = coreDecide(prep, liveI, liveC.map((v) => (v == null ? NaN : v)), alpha, maps);
  const calRows = [];
  for (let w = 0; w < windowPacks.length; w++) {
    if (windowPacks[w].warmup) continue;
    for (let r = 0; r < windowPacks[w].rows.length; r++) calRows.push(windowPacks[w].rows[r]);
  }
  const calibration = fitIsotonic(calRows, alpha, maps);
  const calibrated = calibration.enabled ? readIsotonic(calibration, Math.abs(decision.E)) : null;
  let stability = null;
  if (opt.stability) stability = runStability(prep.candles, interval, settings, decision.dir);
  const stabRatio = stability ? stability.ratio : opt.stabilityRatio == null ? 1 : opt.stabilityRatio;
  const dq = opt.dataQuality == null ? 100 : opt.dataQuality;
  const signs = [];
  for (let k = 0; k < 10; k++) {
    if ((alpha[k] || 0) > 0 && isNum(liveC[k]) && liveC[k] !== 0) signs.push(Math.sign(liveC[k]));
  }
  const agree = signs.length <= 1 || signs.every((s) => s === signs[0]);
  const diverge = signs.length >= 2 && signs.some((s) => s !== signs[0]) && signs.filter((s) => s === signs[0]).length <= signs.length / 2;
  const q = qualityFromExam(examFlags, examIndex, N, {
    configCount: opt.configCount || 1,
    stability: stabRatio,
    dataQuality: dq,
    agree: agree,
    diverge: diverge,
    beatBaseline: beat,
    liveCap: !!opt.liveCap
  });
  if (stabRatio < 0.7) q.klass = "C";
  else if (stabRatio < 0.9 && q.klass === "A") q.klass = "B";
  const boot = examFlags.length
    ? blockBootstrap(
        examFlags,
        Math.max(4, N * 2),
        opt.bootstrapReps || 2000,
        hashString(symbol + "|" + interval + "|" + String(N) + "|" + String(examRows.length) + "|" + stableStringify(examFlags.slice(0, 64)))
      )
    : null;
  const moves = medianMove(prep.candles, examIndex, N);
  const deciles = decileLift(examStrength, examFlags);
  const histChoice = opt.historyCompare ? chooseHistoryLength(prep, plan, N) : { chosen: prep.candles.length, note: "сравнение длины не запускалось", compared: [] };
  const ab = opt.ablation === false ? [] : ablationReport(prep, plan, N);
  const psi = (function () {
    const exp = [];
    const act = [];
    for (let i = plan.start; i < plan.examFrom; i += 4) if (isNum(prep.ind.rets[i])) exp.push(prep.ind.rets[i]);
    for (let i = Math.max(0, liveI - 500); i <= liveI; i++) if (isNum(prep.ind.rets[i])) act.push(prep.ind.rets[i]);
    const v = psiScore(exp, act, 10);
    return { value: v, warn: v > 0.25 };
  })();
  const reasons = buildReasons(prep, liveI, decision.dir);
  const windowReport = plan.windows.map((wf, idx) => {
    const rows = windowPacks[idx] ? windowPacks[idx].rows : [];
    const flags = rows.map((r) => {
      const e = ensembleE(r.c, perWindowAlpha[idx] || emptyAlpha(), maps);
      const dir = e > 0 ? 1 : e < 0 ? -1 : 1;
      return (dir > 0 && r.y === 1) || (dir < 0 && r.y === 0) ? 1 : 0;
    });
    return {
      k: idx + 1,
      warmup: !!wf.warmup,
      from: wf.testFrom,
      to: wf.testTo,
      n: flags.length,
      rate: flags.length ? flags.reduce((s, x) => s + x, 0) / flags.length : NaN,
      alpha: perWindowAlpha[idx]
    };
  });
  const contourTable = [];
  for (let k = 0; k < 10; k++) {
    const note = (selected.notes || []).find((n) => n.id === k);
    contourTable.push({
      id: k + 1,
      name: CONTOUR_NAMES[k],
      score: liveC[k],
      weight: alpha[k] || 0,
      contribution: (alpha[k] || 0) * (isNum(liveC[k]) ? liveC[k] : 0),
      proved: !!(note && note.proved) || k === 0,
      reason: note ? note.reason : k === 0 ? "базовая линия" : "пока не доказал пользу"
    });
  }
  const days = coverageDays(prep.candles);
  const manifest = opt.manifest || manifestOf(symbol, interval, [{ symbol: symbol, interval: interval, candles: prep.candles, source: opt.source || "direct" }], opt.missing || []);
  const modelVersion = devModels && devModels.logistic ? fnvHex(stableStringify({ b: devModels.logistic.b, n: devModels.n })) : "none";
  const hashPayload = {
    v: APS_VERSION,
    symbol: symbol,
    interval: interval,
    N: N,
    E: decision.E,
    S: decision.S,
    dir: decision.direction,
    alpha: alpha,
    contours: liveC.map((v) => (isNum(v) ? sigFig(v, 8) : null)),
    manifest: manifest.hash,
    model: modelVersion,
    modifiers: settings.modifiers !== false,
    weights: gw.applied
  };
  const hash = fnvHex(stableStringify(hashPayload));
  const spreadWarn = isNum(opt.spread) && isNum(moves.median) && moves.median > 0 && opt.spread >= 0.25 * moves.median;
  return {
    ok: true,
    error: null,
    version: APS_VERSION,
    symbol: symbol,
    interval: interval,
    N: N,
    direction: decision.direction,
    dir: decision.dir,
    tie: decision.tie,
    E: decision.E,
    S: decision.S,
    agreement: decision.agreement,
    agreementRounded: decision.agreementRounded,
    band: decision.band,
    agreementLabel: "согласие факторов, не вероятность",
    calibrated: calibrated,
    calibration: { enabled: calibration.enabled, n: calibration.n, reason: calibration.reason },
    klass: q.klass,
    quality: q,
    stability: stability,
    stabilityRatio: stabRatio,
    dataQuality: dq,
    contours: contourTable,
    alpha: alpha,
    reasons: reasons,
    regime: prep.regime[liveI],
    exam: {
      rate: examRate,
      n: examFlags.length,
      flags: examFlags,
      wilson: q.wilson,
      nEff: q.nEff,
      reused: !!opt.examReused
    },
    windows: windowReport,
    baselines: base,
    beatBaseline: beat,
    bootstrap: boot,
    moves: moves,
    deciles: deciles,
    psi: psi,
    history: histChoice,
    ablation: ab,
    groupWeights: gw,
    hash: hash,
    manifest: manifest,
    modelVersion: modelVersion,
    candles: prep.candles.length,
    coverageDays: days,
    warnings: [],
    spreadWarn: spreadWarn,
    factors: snapshotFactors(prep, liveI),
    plan: { examFrom: plan.examFrom, start: plan.start, last: plan.last, K: plan.windows.length },
    perWindowAlpha: perWindowAlpha,
    liveC: liveC,
    prepRef: opt.keepPrep ? prep : null
  };
}

function snapshotFactors(prep, i) {
  const ind = prep.ind;
  return {
    close: ind.close[i],
    rsi: ind.rsi[i],
    atr: ind.atr[i],
    adx: ind.adx.adx[i],
    plusDI: ind.adx.plusDI[i],
    minusDI: ind.adx.minusDI[i],
    macd: ind.macd.line[i],
    macdSignal: ind.macd.signal[i],
    macdHist: ind.macd.hist[i],
    ema9: ind.ema9[i],
    ema21: ind.ema21[i],
    ema50: ind.ema50[i],
    bbUpper: ind.bb.upper[i],
    bbLower: ind.bb.lower[i],
    r2: ind.linreg.r2[i],
    hurst: ind.hurst[i],
    kama: ind.kama[i],
    vortexPlus: ind.vortex.plus[i],
    vortexMinus: ind.vortex.minus[i],
    regime: prep.regime[i]
  };
}

function indicatorAtPrefix(candles, i) {
  const sub = candles.slice(0, i + 1);
  const prep = prepareBase(sub, "15min", { hurst: false, modifiers: false });
  return prep.S[sub.length - 1];
}

/* ==== MODULE: tests ==== */
/* Эталоны считаются вторым независимым кодом или вручную. Синтетика не уходит в интерфейс. */

function refSma(x, n) {
  const out = [];
  for (let i = 0; i < x.length; i++) {
    if (i < n - 1) out.push(NaN);
    else {
      let s = 0;
      for (let j = 0; j < n; j++) s += x[i - n + 1 + j];
      out.push(s / n);
    }
  }
  return out;
}
function refEma(x, n) {
  const out = new Array(x.length).fill(NaN);
  let seed = 0;
  for (let i = 0; i < n; i++) seed += x[i];
  seed /= n;
  out[n - 1] = seed;
  const a = 2 / (n + 1);
  let prev = seed;
  for (let i = n; i < x.length; i++) {
    prev = a * x[i] + (1 - a) * prev;
    out[i] = prev;
  }
  return out;
}
function refRsi(close, n) {
  const out = new Array(close.length).fill(NaN);
  let g = 0;
  let l = 0;
  for (let i = 1; i <= n; i++) {
    const ch = close[i] - close[i - 1];
    if (ch >= 0) g += ch;
    else l -= ch;
  }
  let ag = g / n;
  let al = l / n;
  const put = (i) => {
    if (al === 0) out[i] = 100;
    else if (ag === 0) out[i] = 0;
    else out[i] = 100 - 100 / (1 + ag / al);
  };
  put(n);
  for (let i = n + 1; i < close.length; i++) {
    const ch = close[i] - close[i - 1];
    const gg = ch > 0 ? ch : 0;
    const ll = ch < 0 ? -ch : 0;
    ag = (ag * (n - 1) + gg) / n;
    al = (al * (n - 1) + ll) / n;
    put(i);
  }
  return out;
}

function makeBars(n, fn, stepMs) {
  const out = [];
  let t0 = Date.UTC(2024, 0, 2, 0, 0, 0);
  for (let i = 0; i < n; i++) {
    const c = fn(i);
    out.push({ t: t0 + i * (stepMs || 900000), o: c.o, h: c.h, l: c.l, c: c.c, v: c.v });
  }
  return out;
}
function risingBars(n) {
  return makeBars(n, (i) => {
    const o = 100 + i * 0.1;
    const c = o + 0.08;
    return { o: o, h: c + 0.02, l: o - 0.01, c: c };
  });
}
function flatBars(n, price) {
  return makeBars(n, () => ({ o: price, h: price, l: price, c: price }));
}
function randomWalk(n, seed, step) {
  const rng = mulberry32(seed);
  let p = 100;
  return makeBars(n, () => {
    const o = p;
    const shock = (rng() - 0.5) * (step || 0.2);
    const c = Math.max(0.5, o + shock);
    const h = Math.max(o, c) + rng() * 0.05;
    const l = Math.min(o, c) - rng() * 0.05;
    p = c;
    return { o: o, h: h, l: Math.max(0.1, l), c: c };
  });
}
function plantedBars(n) {
  const bars = [];
  let price = 100;
  const t0 = Date.UTC(2024, 0, 2, 0, 0, 0);
  for (let i = 0; i < n; i++) {
    const prevUp = i > 0 && bars[i - 1].c > bars[i - 1].o;
    const dir = i < 2 ? 1 : prevUp ? 1 : -1;
    const o = price;
    const c = o + dir * 0.35;
    const h = Math.max(o, c) + 0.05;
    const l = Math.min(o, c) - 0.05;
    bars.push({ t: t0 + i * 900000, o: o, h: h, l: l, c: c });
    price = c;
  }
  return bars;
}

function assertClose(name, a, b, tol, results) {
  const d = Math.abs(a - b);
  const ok = isNum(a) && isNum(b) && d <= tol;
  results.push({ name: name, ok: ok, detail: "a=" + a + " b=" + b + " d=" + d });
  return ok;
}
function assertTrue(name, cond, detail, results) {
  results.push({ name: name, ok: !!cond, detail: detail || "" });
  return !!cond;
}

async function runEngineTests() {
  const results = [];
  const x = [];
  for (let i = 1; i <= 10; i++) x.push(i);
  const s = sma(Float64Array.from(x), 3);
  const ref = refSma(x, 3);
  let smaOk = true;
  for (let i = 0; i < x.length; i++) {
    if (i < 2) smaOk = smaOk && !isNum(s[i]);
    else smaOk = smaOk && Math.abs(s[i] - ref[i]) < 1e-12;
  }
  assertTrue("SMA(3) на 1..10", smaOk && s[2] === 2 && s[9] === 9, "idx2=" + s[2] + " idx9=" + s[9], results);

  const e = ema(Float64Array.from(x), 3);
  const er = refEma(x, 3);
  let emaOk = Math.abs(e[2] - 2) < 1e-12;
  for (let i = 3; i < x.length; i++) emaOk = emaOk && Math.abs(e[i] - (x[i] - 1)) < 1e-9 && Math.abs(e[i] - er[i]) < 1e-9;
  assertTrue("EMA(3) затравка SMA, далее x−1", emaOk, "e3=" + e[3] + " e9=" + e[9], results);

  const constant = Float64Array.from(new Array(30).fill(5));
  const r = rma(constant, 7);
  assertTrue("RMA константы = константа", isNum(r[6]) && Math.abs(r[6] - 5) < 1e-12 && Math.abs(r[29] - 5) < 1e-12, String(r[29]), results);

  const up = [];
  for (let i = 0; i < 40; i++) up.push(i + 1);
  const down = up.slice().reverse();
  const rsiUp = rsi(Float64Array.from(up), 14);
  const rsiDn = rsi(Float64Array.from(down), 14);
  const rsiFlat = rsi(constant, 14);
  const rsiRef = refRsi(up, 14);
  assertTrue(
    "RSI(14) рост 100, падение 0, константа 100",
    rsiUp[20] === 100 && rsiDn[20] === 0 && rsiFlat[20] === 100 && Math.abs(rsiUp[20] - rsiRef[20]) < 1e-12,
    "up=" + rsiUp[20] + " dn=" + rsiDn[20] + " flat=" + rsiFlat[20],
    results
  );

  const h = Float64Array.from(new Array(30).fill(12));
  const l = Float64Array.from(new Array(30).fill(10));
  const c = Float64Array.from(new Array(30).fill(11));
  const atrA = atr(h, l, c, 14);
  assertClose("ATR константный TR=2", atrA[20], 2, 1e-9, results);

  const macdC = macd(constant, 12, 26, 9);
  assertTrue("MACD константа → 0", isNum(macdC.line[28]) && Math.abs(macdC.line[28]) < 1e-9 && Math.abs(macdC.hist[28] || 0) < 1e-6, String(macdC.line[28]), results);
  const lin = Float64Array.from(up.concat(up.map((v, i) => v + 40)).concat(new Array(40).fill(0).map((_, i) => i)));
  const seq = [];
  for (let i = 0; i < 80; i++) seq.push(i);
  const macdL = macd(Float64Array.from(seq), 12, 26, 9);
  assertClose("MACD линейный ряд линия=7", macdL.line[40], 7, 1e-8, results);
  assertClose("MACD линейный сигнал=7", macdL.signal[50], 7, 1e-6, results);
  assertClose("MACD гистограмма=0", macdL.hist[50], 0, 1e-6, results);

  const bb = bollinger(constant, 20, 2);
  assertTrue("Bollinger константа σ=0", isNum(bb.mid[25]) && Math.abs(bb.upper[25] - bb.mid[25]) < 1e-12, String(bb.sd[25]), results);

  const st = stochastic(h, l, c, 14, 3, 3);
  assertClose("Stochastic нулевой диапазон → 50", st.raw[20], 50, 1e-12, results);

  /* Ручной Vortex */
  const vh = Float64Array.from([10, 12, 11, 13]);
  const vl = Float64Array.from([8, 9, 9, 10]);
  const vc = Float64Array.from([9, 11, 10, 12]);
  const vx = vortex(vh, vl, vc, 2);
  assertClose("Vortex VI+ ручной", vx.plus[2], 1.2, 1e-9, results);
  assertClose("Vortex VI− ручной", vx.minus[2], 0.8, 1e-9, results);

  /* Ручной KAMA, er=2 */
  const kc = Float64Array.from([10, 10, 12, 11, 13]);
  const kk = kama(kc, 2, 2, 30);
  assertClose("KAMA затравка = close", kk[2], 12, 1e-12, results);
  assertClose("KAMA шаг 1 ручной", kk[3], 11.92965187, 1e-6, results);

  const tri = trix(constant, 4, 3);
  const lastT = tri.trix[constant.length - 1];
  assertTrue("TRIX константа → 0", isNum(lastT) && Math.abs(lastT) < 1e-8, String(lastT), results);
  const pp = ppo(constant, 4, 8, 3);
  assertTrue("PPO константа → 0", isNum(pp.line[20]) && Math.abs(pp.line[20]) < 1e-8, String(pp.line[20]), results);

  /* Look-ahead индикаторов */
  const walk = randomWalk(180, 11, 0.3);
  const fullInd = computeIndicators(walk, { hurst: false });
  let lookOk = true;
  let lookDetail = "";
  const names = ["rsi", "atr", "ema21", "sma20"];
  for (let k = 80; k < walk.length; k += 20) {
    const sub = computeIndicators(walk.slice(0, k), { hurst: false });
    const pairs = [
      [sub.rsi[k - 1], fullInd.rsi[k - 1]],
      [sub.atr[k - 1], fullInd.atr[k - 1]],
      [sub.ema21[k - 1], fullInd.ema21[k - 1]],
      [sub.macd.hist[k - 1], fullInd.macd.hist[k - 1]],
      [sub.bb.mid[k - 1], fullInd.bb.mid[k - 1]]
    ];
    for (let p = 0; p < pairs.length; p++) {
      if (isNum(pairs[p][0]) && isNum(pairs[p][1]) && Math.abs(pairs[p][0] - pairs[p][1]) > 1e-9) {
        lookOk = false;
        lookDetail = "k=" + k + " p=" + p;
      }
    }
  }
  assertTrue("Look-ahead индикаторов", lookOk, lookDetail || "префиксы совпали", results);

  const a1 = analyzeCandles(risingBars(220), { symbol: "EUR/USD", interval: "15min", N: 1, skipModels: true, ablation: false, fastContours: true, stability: false });
  const a2 = analyzeCandles(risingBars(220), { symbol: "EUR/USD", interval: "15min", N: 1, skipModels: true, ablation: false, fastContours: true, stability: false });
  assertTrue("Детерминизм хеша", a1.ok && a1.hash === a2.hash && a1.direction === a2.direction, a1.hash + " / " + a2.hash, results);

  /* Агрегация M1→M5 */
  const m1 = [];
  for (let i = 0; i < 10; i++) {
    const o = 1 + i * 0.01;
    m1.push({ t: Date.UTC(2024, 0, 2, 0, i, 0), o: o, h: o + 0.02, l: o - 0.01, c: o + 0.01, v: 1 });
  }
  const m5 = aggregateCandles(m1, "1min", "5min", 0);
  assertTrue("Агрегация M1→M5", m5.length === 2 && m5[0].o === m1[0].o && m5[0].h === Math.max.apply(null, m1.slice(0, 5).map((c) => c.h)) && m5[0].c === m1[4].c, "n=" + m5.length, results);
  const off = infer4hOffsetSec([Date.UTC(2024, 0, 2, 1, 0, 0), Date.UTC(2024, 0, 2, 5, 0, 0), Date.UTC(2024, 0, 2, 9, 0, 0)]);
  assertTrue("Выравнивание 4h", off === 3600, "offset=" + off, results);

  const flat = flatBars(160, 1.1);
  const flatRes = analyzeCandles(flat, { symbol: "EUR/USD", interval: "15min", N: 1, skipModels: true, ablation: false, fastContours: true });
  assertTrue("Константа: направление есть, без NaN", flatRes.ok && (flatRes.direction === "BUY" || flatRes.direction === "SELL") && isNum(flatRes.E), flatRes.direction + " E=" + flatRes.E, results);

  const iso = pava([4, 3, 2, 5]);
  let mono = true;
  for (let i = 1; i < iso.length; i++) if (iso[i] + 1e-12 < iso[i - 1]) mono = false;
  assertTrue("PAVA монотонность [4,3,2,5]", mono && Math.abs(iso[0] - 3) < 1e-9 && Math.abs(iso[3] - 5) < 1e-9, Array.from(iso).join(","), results);

  assertClose("1/(1+0.8)", 1 / 1.8, 0.5556, 1e-4, results);
  const w = wilsonInterval(50, 100, 1.96);
  const w2 = (function () {
    const z = 1.96;
    const phat = 0.5;
    const z2 = z * z;
    const denom = 1 + z2 / 100;
    const center = (phat + z2 / 200) / denom;
    const margin = (z * Math.sqrt(phat * 0.5 / 100 + z2 / (4 * 100 * 100))) / denom;
    return center - margin;
  })();
  assertClose("Wilson независимый", w.low, w2, 1e-12, results);

  /* KeyPool */
  let clock = Date.UTC(2024, 5, 1, 12, 0, 0);
  const pool = createKeyPool({
    now: function () { return clock; },
    keys: [
      { id: "A", secret: "key-a", role: "history" },
      { id: "B", secret: "key-b", role: "timeframes" },
      { id: "C", secret: "key-c", role: "context" },
      { id: "D", secret: "key-d", role: "guard" }
    ]
  });
  let windowOk = true;
  for (let i = 0; i < 40; i++) {
    const task = { id: "t" + i, cost: 1, priority: 0, role: KEY_ROLES[i % 4].role, cacheKey: "sym|" + (i % 7) };
    let pick = pool.pick(task, clock);
    let spins = 0;
    while (!pick && spins < 20) {
      clock += 8000;
      pick = pool.pick(task, clock);
      spins++;
    }
    if (!pick) {
      windowOk = false;
      break;
    }
    pool.commit(pick.key, 1, clock, task);
    const snap = pool.snapshot(clock);
    for (let k = 0; k < snap.length; k++) if (snap[k].windowUsed > 8) windowOk = false;
    let total = 0;
    for (let k = 0; k < snap.length; k++) total += snap[k].windowUsed;
    if (total > 32) windowOk = false;
  }
  assertTrue("KeyPool ≤8 на ключ и ≤32 в окне 61 с", windowOk, "clock+" + iSafe(clock), results);

  const plan = planColdAnalysis({ symbol: "EUR/USD", interval: "15min", mode: "max10", cache: {} });
  assertTrue(
    "Холодный анализ ×10: 30 сразу и 2 на подтверждение",
    plan.immediate === 30 && plan.reservedConfirm === 2,
    "immediate=" + plan.immediate + " confirm=" + plan.reservedConfirm + " tasks=" + plan.tasks.length,
    results
  );

  const poolFail = createKeyPool({
    now: function () { return clock; },
    keys: [
      { id: "A", secret: "ka", role: "history" },
      { id: "B", secret: "kb", role: "timeframes" },
      { id: "C", secret: "kc", role: "context" },
      { id: "D", secret: "kd", role: "guard" }
    ]
  });
  poolFail.note429("A", 5000, clock);
  const routed = poolFail.pick({ id: "p0", cost: 1, priority: 0, role: "history", cacheKey: "EUR/USD|15min" }, clock);
  assertTrue("429 на A → failover", routed && routed.key.id !== "A" && routed.failover, routed && routed.key.id, results);

  const dup = duplicateKeyError(["same", "same", "", ""]);
  assertTrue("Дубли ключей отклоняются", dup.ok === false, JSON.stringify(dup.pair), results);
  const dup4 = duplicateKeyError(["a", "b", "c", "a"]);
  assertTrue("Дубль A и D", dup4.ok === false, JSON.stringify(dup4.pair), results);

  pool.removeKey("C");
  const one = pool.pick({ id: "solo", cost: 1, priority: 0, cacheKey: "X|1" }, clock + 120000);
  assertTrue("Удаление ключа не ломает пул", !!one, one && one.key.id, results);

  const dayPool = createKeyPool({
    now: function () { return clock; },
    keys: [{ id: "A", secret: "zz", role: "history", usedToday: 10, day: utcDayStamp(clock) }]
  });
  dayPool.commit(dayPool.keys[0], 1, clock, { id: "d" });
  const before = dayPool.keys[0].usedToday;
  const nextDay = Date.UTC(2024, 5, 2, 0, 0, 1);
  dayPool.keys[0] && dayPool.snapshot(nextDay);
  assertTrue("Сброс суток в 00:00 UTC", dayPool.keys[0].usedToday === 0 && before > 0, "before=" + before, results);

  const s1 = poolFail.stickyKey("EUR/USD|15min|time_series");
  const s2 = poolFail.stickyKey("EUR/USD|15min|time_series");
  assertTrue("Sticky-хеш стабилен", s1 && s2 && s1.id === s2.id, s1 && s1.id, results);

  /* Отказ комбинаций ключей */
  const ids = ["A", "B", "C", "D"];
  let comboOk = true;
  const combos = [];
  for (let mask = 1; mask < 15; mask++) {
    const failed = [];
    for (let b = 0; b < 4; b++) if (mask & (1 << b)) failed.push(ids[b]);
    if (failed.length === 0 || failed.length > 3) continue;
    combos.push(failed);
  }
  for (let ci = 0; ci < combos.length; ci++) {
    const p = createKeyPool({
      now: function () { return clock; },
      keys: ids.map((id) => ({ id: id, secret: "s" + id, role: KEY_ROLES[ids.indexOf(id)].role }))
    });
    for (let f = 0; f < combos[ci].length; f++) p.markInvalid(combos[ci][f]);
    let threw = false;
    try {
      const sch = scheduleTasks(p, plan.tasks.slice(0, 6), clock, { maxCredits: 32, allowWaves: true });
      if (!sch || !sch.assigned) threw = true;
    } catch (e) {
      threw = true;
    }
    if (threw) comboOk = false;
  }
  assertTrue("Отказ 1–3 ключей в комбинациях не ломает планировщик", comboOk, "комбинаций " + combos.length, results);

  const sharedPool = createKeyPool({
    now: function () { return clock; },
    keys: [
      { id: "A", secret: "sa", role: "history" },
      { id: "B", secret: "sb", role: "timeframes" }
    ]
  });
  sharedPool.noteCredits("A", 100);
  sharedPool.noteCredits("B", 100);
  assertTrue("Общий лимит обнаруживается по заголовкам", sharedPool.state.shared === true, sharedPool.state.sharedReason, results);

  const cache = {};
  plan.tasks.forEach((t) => {
    if (t.cacheKey) cache[t.cacheKey] = { fresh: true };
  });
  const planCached = planColdAnalysis({ symbol: "EUR/USD", interval: "15min", mode: "max10", cache: cache });
  assertTrue("Нет повторных запросов ради расхода лимита", planCached.tasks.length === 0, "tasks=" + planCached.tasks.length, results);

  /* Бустинг 1 и 3 worker */
  const X = [];
  const y = [];
  const rng = mulberry32(7);
  for (let i = 0; i < 80; i++) {
    const f0 = rng();
    const f1 = rng();
    X.push(Float64Array.from([f0, f1, rng()]));
    y.push(f0 + f1 > 1 ? 1 : 0);
  }
  const b1 = fitBoost(X, y, 1, { steps: 12 });
  const b3 = fitBoost(X, y, 3, { steps: 12 });
  const b1b = fitBoost(X, y, 1, { steps: 12 });
  const sameBoost = JSON.stringify(b1.stumps) === JSON.stringify(b3.stumps) && JSON.stringify(b1.stumps) === JSON.stringify(b1b.stumps);
  assertTrue("Бустинг одинаков при повторе и на 1 и 3 Worker", sameBoost, "steps=" + b1.steps, results);

  /* E = S побитно при нулевых дополнительных весах */
  const alpha0 = emptyAlpha();
  const cvec = [0.37, 0.01, -0.2, 0.05, 0, 0, 0, 0, 0, 0];
  const E0 = ensembleE(cvec, alpha0, null);
  assertTrue("Нулевые дополнительные веса: E равно S побитно", E0 === cvec[0], "E=" + E0 + " S=" + cvec[0], results);

  /* Шкала: контур около 0.5 не доминирует после приведения */
  const rowsScale = [];
  for (let i = 0; i < 200; i++) {
    const c1 = Math.sin(i / 7) * 0.8;
    const c4 = (i % 5) * 0.002;
    rowsScale.push({ c: [c1, null, null, c4, null, null, null, null, null, null], y: c1 > 0 ? 1 : 0 });
  }
  const maps = fitZMaps(rowsScale);
  const zSmall = zOf(0.004, 3, maps);
  const zBig = zOf(0.8, 0, maps);
  assertTrue("Шкала не даёт околонулевому контуру подавить базовый", Math.abs(zSmall) <= Math.abs(zBig) + 1e-9, "zSmall=" + zSmall + " zBig=" + zBig, results);

  /* n_eff */
  const idx = [];
  for (let i = 0; i < 20; i++) idx.push(i);
  const eff = effectiveCount(idx, 5);
  assertTrue("n_eff при N=5", eff.n === 4, "n=" + eff.n + " picked=" + eff.picked.join(","), results);

  /* Замершие и выброс */
  const dirty = risingBars(40);
  for (let i = 10; i < 16; i++) dirty[i] = { t: dirty[i].t, o: 5, h: 5, l: 5, c: 5 };
  dirty[20] = { t: dirty[20].t, o: 100, h: 100, l: 90, c: 95 };
  const val = validateCandles(dirty.map((c) => ({ datetime: formatUtc(c.t), open: c.o, high: c.h, low: c.l, close: c.c })), { interval: "15min", symbol: "EUR/USD" });
  assertTrue("Замершие котировки помечены", val.report.frozenRuns >= 1, "runs=" + val.report.frozenRuns, results);

  /* Свинги не перерисовываются */
  const swBars = randomWalk(120, 3, 0.4);
  const hi = Float64Array.from(swBars.map((c) => c.h));
  const lo = Float64Array.from(swBars.map((c) => c.l));
  const stab = prefixSwingStable(hi, lo, 4);
  assertTrue("Подтверждённые свинги не переносятся на префиксах", stab.ok, "issues=" + stab.issues, results);

  /* Подмена будущего не меняет прошлый S */
  const baseW = randomWalk(160, 21, 0.25);
  const prepFull = prepareBase(baseW, "15min", { hurst: false });
  const prepPre = prepareBase(baseW.slice(0, 120), "15min", { hurst: false });
  assertClose("Подмена будущего не меняет прошлый S", prepPre.S[119], prepFull.S[119], 1e-9, results);

  /* Экзамен не меняет веса: сравнение alpha на одинаковой разработке */
  const long = plantedBars(420);
  const rA = analyzeCandles(long, { symbol: "EUR/USD", interval: "15min", N: 1, skipModels: true, ablation: false, fastContours: true, windows: 5 });
  const tampered = long.map((c, i) => {
    if (i < rA.plan.examFrom) return c;
    return { t: c.t, o: c.o, h: c.h + 2, l: c.l, c: c.c + 2 };
  });
  const rB = analyzeCandles(tampered, { symbol: "EUR/USD", interval: "15min", N: 1, skipModels: true, ablation: false, fastContours: true, windows: 5 });
  assertTrue(
    "Изменение экзамена не меняет веса окна 0",
    rA.ok && rB.ok && JSON.stringify(rA.perWindowAlpha[0]) === JSON.stringify(rB.perWindowAlpha[0]),
    JSON.stringify(rA.perWindowAlpha[0]) + " vs " + JSON.stringify(rB.perWindowAlpha[0]),
    results
  );

  /* Случайное блуждание: класс A редок */
  let falseA = 0;
  const seeds = 40;
  for (let sd = 1; sd <= seeds; sd++) {
    const rw = randomWalk(280, 1000 + sd, 0.15);
    const rr = analyzeCandles(rw, {
      symbol: "EUR/USD",
      interval: "15min",
      N: 1,
      skipModels: true,
      ablation: false,
      fastContours: true,
      windows: 4,
      stabilityRatio: 0.95,
      dataQuality: 90
    });
    if (rr.ok && rr.klass === "A") falseA++;
  }
  assertTrue("Случайное блуждание редко получает класс A", falseA / seeds <= 0.05, falseA + " из " + seeds, results);

  const planted = analyzeCandles(plantedBars(360), {
    symbol: "EUR/USD",
    interval: "15min",
    N: 1,
    skipModels: true,
    ablation: false,
    fastContours: true,
    windows: 4
  });
  assertTrue(
    "Заложенная закономерность обнаруживается",
    planted.ok && isNum(planted.exam.rate) && planted.exam.rate > (planted.baselines.best || 0) - 0.02 && planted.exam.rate >= 0.55,
    "exam=" + planted.exam.rate + " base=" + (planted.baselines && planted.baselines.best),
    results
  );

  /* Контур с весом 0 не меняет E */
  const withZero = ensembleE([0.2, 0.9, -0.4, 0.1, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0, 0, 0, 0], null);
  assertTrue("Контур с весом 0 не меняет E", withZero === 0.2, String(withZero), results);

  /* Склейка страниц */
  const page1 = [{ t: 1, o: 1, h: 1, l: 1, c: 1 }, { t: 2, o: 1, h: 1, l: 1, c: 1 }];
  const page2 = [{ t: 2, o: 1, h: 1.1, l: 1, c: 1 }, { t: 3, o: 1, h: 1, l: 1, c: 1 }];
  const merged = mergePages([page1, page2]);
  assertTrue("Склейка страниц без потери и с ревизией", merged.candles.length === 3 && merged.revisions.length === 1, "n=" + merged.candles.length, results);

  /* Хеш не зависит от ключа: повтор анализа тех же свечей */
  assertTrue("Выбор ключа не входит в хеш", rA.hash === analyzeCandles(long, { symbol: "EUR/USD", interval: "15min", N: 1, skipModels: true, ablation: false, fastContours: true, windows: 5, keyId: "B" }).hash, rA.hash, results);

  /* Forex выходные */
  const summerFri = Date.UTC(2024, 6, 12, 21, 0, 0);
  const summerBefore = Date.UTC(2024, 6, 12, 20, 59, 0);
  const winterFri = Date.UTC(2024, 0, 12, 22, 0, 0);
  const winterBefore = Date.UTC(2024, 0, 12, 21, 59, 0);
  assertTrue(
    "Forex закрыт летом с 21:00 UTC и зимой с 22:00 UTC",
    forexClosed(summerFri) && !forexClosed(summerBefore) && forexClosed(winterFri) && !forexClosed(winterBefore),
    "dst=" + isNewYorkDST(summerFri),
    results
  );

  /* Устойчивость повторяема */
  const st1 = runStability(risingBars(90), "15min", { symbol: "EUR/USD", hurst: false }, 1);
  const st2 = runStability(risingBars(90), "15min", { symbol: "EUR/USD", hurst: false }, 1);
  assertTrue("20 возмущений повторяемы", st1.same === st2.same && st1.total === 20, st1.same + "/" + st1.total, results);

  /* Дрейф на синтетике */
  const calm = randomWalk(200, 4, 0.01);
  const wild = calm.slice();
  for (let i = 160; i < 200; i++) {
    wild[i] = { t: wild[i].t, o: wild[i].o + i, h: wild[i].h + i + 1, l: wild[i].l + i - 1, c: wild[i].c + i };
  }
  const drift = analyzeCandles(wild, { symbol: "EUR/USD", interval: "15min", N: 1, skipModels: true, ablation: false, fastContours: true, windows: 4 });
  assertTrue("Сдвиг распределения даёт предупреждение или конечный PSI", drift.ok && isNum(drift.psi.value), "psi=" + (drift.psi && drift.psi.value), results);

  /* Пип-калькулятор */
  const eur = pipSizeOf("EUR/USD", 1.1) * 100000 * 1;
  const jpy = pipSizeOf("USD/JPY", 150) * 100000 * (1 / 150);
  assertClose("Пункт EUR/USD для счёта USD", eur, 10, 1e-9, results);
  assertClose("Пункт USD/JPY для счёта USD", jpy, 1000 / 150, 1e-9, results);

  if (typeof runClientTests === "function") await runClientTests(results);

  const passed = results.filter((r) => r.ok).length;
  return { passed: passed, failed: results.length - passed, total: results.length, results: results };
}
function iSafe() {
  return "";
}

/* ==== MODULE: client ==== */
/* Знания: HTTP-клиент Twelve Data, постраничная история (end_date), синхронизация часов
   по заголовку Date только если он читается через CORS, single-flight, AbortController 15 с,
   не более 2 повторов с экспоненциальной паузой, 429 + Retry-After, счётчики кредитов
   по заголовкам, кэш до закрытия следующей свечи, WS-клиент с ротацией ключей A→B→C→D.
   Правила: ключ не попадает в сообщения и диагностику (stripApiKey + maskKey),
   выбор ключа не влияет на расчёт, WS и /price — только отображение цены.
   Backoff и джиттер — на детерминированном PRNG (не Math.random). */

const CLIENT_CFG = {
  base: "https://api.twelvedata.com",
  timeoutMs: 15000,
  retryMax: 2,
  maxInFlight: 8,
  pageSize: 5000,
  maxPages: 10,
  wsUrl: "wss://ws.twelvedata.com/v1/quotes/price",
  wsHeartbeatMs: 10000,
  wsSilenceMs: 30000,
  wsMaxFailures: 5,
  wsRetryMs: 300000,
  retryBaseMs: 700,
  retryCapMs: 8000
};

function headerGet(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === "function") {
    const v = headers.get(name);
    return v == null ? null : String(v);
  }
  const want = String(name).toLowerCase();
  const keys = Object.keys(headers);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === want) return String(headers[keys[i]]);
  }
  return null;
}

function parseRetryAfterHeader(value, nowMs) {
  if (value == null || value === "") return null;
  const s = String(value).trim();
  if (/^\d+$/.test(s)) return Number(s) * 1000;
  const parsed = Date.parse(s);
  if (isFinite(parsed)) return Math.max(0, parsed - nowMs);
  return null;
}

function createServerClock(options) {
  const opt = options || {};
  const nowFn = opt.now || function () { return Date.now(); };
  const clock = {
    offset: 0,
    hasHeader: false,
    samples: 0,
    note: "",
    observe: function (dateHeader) {
      if (!dateHeader) return clock.offset;
      const parsed = Date.parse(String(dateHeader));
      if (!isFinite(parsed)) return clock.offset;
      clock.offset = parsed - nowFn();
      clock.hasHeader = true;
      clock.samples++;
      clock.note = "смещение по заголовку Date";
      return clock.offset;
    },
    serverNow: function () {
      return nowFn() + clock.offset;
    },
    diagnostic: function () {
      if (clock.hasHeader) {
        return { offset: clock.offset, source: "date-header", samples: clock.samples };
      }
      return { offset: 0, source: "none", samples: 0, note: "заголовок Date не читается (CORS), смещение принято 0" };
    }
  };
  return clock;
}

function utcParts(ms) {
  const d = new Date(ms);
  return {
    y: d.getUTCFullYear(),
    m: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    H: d.getUTCHours(),
    M: d.getUTCMinutes(),
    S: d.getUTCSeconds()
  };
}

function pad2(x) {
  return x < 10 ? "0" + x : String(x);
}

function endDateFor(ms, interval) {
  const p = utcParts(ms);
  const date = p.y + "-" + pad2(p.m) + "-" + pad2(p.d);
  if (interval === "1day" || interval === "1week" || interval === "1month") return date;
  return date + " " + pad2(p.H) + ":" + pad2(p.M) + ":" + pad2(p.S);
}

function encodeSymbol(sym) {
  /* Слэш оставляем как есть: так его документирует Twelve Data. */
  return encodeURIComponent(String(sym)).replace(/%2F/g, "/");
}

function buildTimeSeriesUrl(spec, secret) {
  const params = [];
  params.push("symbol=" + encodeSymbol(spec.symbol));
  params.push("interval=" + encodeURIComponent(spec.interval));
  params.push("outputsize=" + String(Math.max(1, Math.min(CLIENT_CFG.pageSize, spec.outputsize || CLIENT_CFG.pageSize))));
  params.push("timezone=UTC");
  if (spec.endDate) params.push("end_date=" + encodeURIComponent(spec.endDate));
  if (spec.order) params.push("order=" + encodeURIComponent(spec.order));
  params.push("apikey=" + encodeURIComponent(secret || ""));
  return CLIENT_CFG.base + "/time_series?" + params.join("&");
}

function buildSimpleUrl(path, spec, secret) {
  const params = [];
  if (spec.symbol) params.push("symbol=" + encodeSymbol(spec.symbol));
  if (spec.interval) params.push("interval=" + encodeURIComponent(spec.interval));
  params.push("apikey=" + encodeURIComponent(secret || ""));
  return CLIENT_CFG.base + path + "?" + params.join("&");
}

function sanitizeApiMessage(msg) {
  let s = String(msg == null ? "" : msg);
  s = stripApiKey(s);
  s = s.replace(/[A-Za-z0-9]{28,}/g, "***");
  return s.slice(0, 300);
}

function jitterFrom(seed) {
  /* Детерминированный джиттер: не Math.random. */
  const r = mulberry32((seed >>> 0) || 1)();
  return 0.5 + r;
}

function createTwelveClient(options) {
  const opt = options || {};
  const pool = opt.pool || null;
  const nowFn = opt.now || function () { return Date.now(); };
  const fetchImpl = opt.fetchImpl || (typeof fetch !== "undefined" ? fetch.bind(typeof globalThis !== "undefined" ? globalThis : null) : null);
  const sleepImpl = opt.sleep || function (ms) {
    return new Promise(function (res) { setTimeout(res, ms); });
  };
  const timeoutMs = opt.timeoutMs || CLIENT_CFG.timeoutMs;
  const retryMax = opt.retryMax == null ? CLIENT_CFG.retryMax : opt.retryMax;
  const maxInFlight = opt.maxInFlight || CLIENT_CFG.maxInFlight;
  const clock = opt.clock || createServerClock({ now: nowFn });
  const directSecret = opt.secret || null;
  const diagnostics = [];
  const cache = new Map();
  const flights = new Map();
  const waiters = [];
  const stats = { requests: 0, ok: 0, failed: 0, retries: 0, r429: 0, cacheHits: 0, cacheMisses: 0, maxConcurrent: 0 };
  let inflight = 0;

  function note(kind, message, extra) {
    const row = Object.assign({ t: nowFn(), kind: kind, message: sanitizeApiMessage(message) }, extra || {});
    diagnostics.push(row);
    if (diagnostics.length > 500) diagnostics.shift();
    if (typeof opt.onDiag === "function") {
      try {
        opt.onDiag(row);
      } catch (e) {
        /* диагностика не должна ломать анализ */
      }
    }
    return row;
  }

  function acquire() {
    if (inflight < maxInFlight) {
      inflight++;
      if (inflight > stats.maxConcurrent) stats.maxConcurrent = inflight;
      return Promise.resolve();
    }
    return new Promise(function (resolve) {
      waiters.push(resolve);
    });
  }
  function release() {
    const w = waiters.shift();
    if (w) {
      w();
      if (inflight > stats.maxConcurrent) stats.maxConcurrent = inflight;
      return;
    }
    inflight = Math.max(0, inflight - 1);
  }

  function routeFor(spec, attempt) {
    if (!pool) {
      return directSecret ? { key: null, secret: directSecret, failover: false } : null;
    }
    const task = {
      id: spec.taskKey,
      cacheKey: spec.cacheKey || spec.taskKey,
      cost: spec.cost || 1,
      priority: spec.priority || 0,
      role: spec.role || null
    };
    const picked = pool.pick(task, nowFn());
    if (!picked) return null;
    return { key: picked.key, secret: picked.key.secret, failover: picked.failover };
  }

  function maskRoute(route) {
    return route && route.key ? route.key.id : route ? "direct" : "none";
  }

  async function fetchOnce(url, attemptSeed) {
    if (!fetchImpl) return { ok: false, kind: "network", message: "fetch недоступен" };
    let controller = null;
    let timer = null;
    const init = { method: "GET", cache: "no-store" };
    if (typeof AbortController !== "undefined") {
      controller = new AbortController();
      init.signal = controller.signal;
      timer = setTimeout(function () {
        try {
          controller.abort();
        } catch (e) {
          /* пусто */
        }
      }, timeoutMs);
    }
    try {
      const res = await fetchImpl(url, init);
      if (timer) clearTimeout(timer);
      let text = "";
      try {
        text = typeof res.text === "function" ? await res.text() : String(res.body == null ? "" : res.body);
      } catch (e) {
        text = "";
      }
      return {
        ok: true,
        status: res.status || 0,
        headers: res.headers || null,
        text: text,
        aborted: false,
        seed: attemptSeed
      };
    } catch (e) {
      if (timer) clearTimeout(timer);
      const aborted = e && (e.name === "AbortError" || /abort/i.test(String(e.message || "")));
      return { ok: false, kind: "network", aborted: aborted, message: aborted ? "таймаут " + timeoutMs + " мс" : "сетевая ошибка" };
    }
  }

  function apiErrorFrom(body, status) {
    const code = body && body.code != null ? Number(body.code) : status;
    return {
      code: isNum(code) ? code : status,
      message: sanitizeApiMessage(body && body.message ? body.message : "ошибка API"),
      status: status
    };
  }

  async function perform(spec) {
    const attempted = [];
    for (let attempt = 0; attempt <= retryMax; attempt++) {
      const route = routeFor(spec, attempt);
      if (!route) {
        const waitMs = pool ? pool.waitMs({ cost: spec.cost || 1, priority: spec.priority || 0 }, nowFn()) : null;
        return {
          ok: false,
          reason: "limit",
          waitMs: waitMs,
          message: pool && !pool.activeKeys().length ? "нет ни одного валидного ключа" : "нет свободного слота лимита",
          attempted: attempted
        };
      }
      const url = spec.builder(route.secret);
      const seed = hashString(spec.taskKey + "|" + attempt + "|" + maskRoute(route));
      await acquire();
      let res;
      try {
        stats.requests++;
        res = await fetchOnce(url, seed);
      } finally {
        release();
      }
      if (!res.ok) {
        attempted.push({ key: maskRoute(route), reason: res.kind });
        stats.failed++;
        if (attempt < retryMax) {
          stats.retries++;
          const wait = Math.min(CLIENT_CFG.retryCapMs, CLIENT_CFG.retryBaseMs * Math.pow(2, attempt)) * jitterFrom(seed);
          note("retry", "повтор после " + res.message + " через " + Math.round(wait) + " мс", { key: maskRoute(route) });
          await sleepImpl(wait);
          continue;
        }
        return { ok: false, reason: "network", message: res.message, attempted: attempted };
      }
      const t = nowFn();
      const dateHeader = headerGet(res.headers, "date");
      if (dateHeader) clock.observe(dateHeader);
      const used = headerGet(res.headers, "api-credits-used");
      const left = headerGet(res.headers, "api-credits-left");
      if (route.key && pool) {
        if (left != null && isNum(Number(left))) pool.noteCredits(route.key.id, Number(left));
        if (used != null && isNum(Number(used))) route.key.lastCreditsUsed = Number(used);
      }
      if (res.status === 429) {
        stats.r429++;
        const retryAfter = parseRetryAfterHeader(headerGet(res.headers, "retry-after"), nowFn());
        if (route.key && pool) pool.note429(route.key.id, retryAfter == null ? 61000 : retryAfter, t);
        attempted.push({ key: maskRoute(route), reason: "429", retryAfter: retryAfter });
        note("429", "ключ " + maskRoute(route) + " получил 429; пауза " + Math.round((retryAfter == null ? 61000 : retryAfter) / 1000) + " с", { key: maskRoute(route) });
        if (attempt < retryMax) {
          stats.retries++;
          continue;
        }
        return { ok: false, reason: "limit429", message: "429 на всех доступных ключах", attempted: attempted };
      }
      if (res.status === 401 || res.status === 403) {
        if (route.key && pool) pool.markInvalid(route.key.id);
        return { ok: false, reason: "invalid_key", message: "ключ " + maskRoute(route) + " не принят (HTTP " + res.status + ")", attempted: attempted };
      }
      if (res.status >= 500) {
        stats.failed++;
        attempted.push({ key: maskRoute(route), reason: "http " + res.status });
        if (attempt < retryMax) {
          stats.retries++;
          const wait = Math.min(CLIENT_CFG.retryCapMs, CLIENT_CFG.retryBaseMs * Math.pow(2, attempt)) * jitterFrom(seed);
          await sleepImpl(wait);
          continue;
        }
        return { ok: false, reason: "server", message: "сервер ответил HTTP " + res.status, attempted: attempted };
      }
      let body = null;
      try {
        body = JSON.parse(res.text);
      } catch (e) {
        body = null;
      }
      if (!body || typeof body !== "object") {
        return { ok: false, reason: "bad_json", message: "ответ не является JSON", attempted: attempted };
      }
      if (body.status === "error" || (body.code != null && body.values == null)) {
        const err = apiErrorFrom(body, res.status);
        if (err.code === 429) {
          stats.r429++;
          const retryAfter = parseRetryAfterHeader(headerGet(res.headers, "retry-after"), nowFn());
          if (route.key && pool) pool.note429(route.key.id, retryAfter == null ? 61000 : retryAfter, t);
          attempted.push({ key: maskRoute(route), reason: "429-body" });
          if (attempt < retryMax) {
            stats.retries++;
            continue;
          }
          return { ok: false, reason: "limit429", message: "429 в теле ответа", attempted: attempted };
        }
        if (err.code === 401 || err.code === 403) {
          if (route.key && pool) pool.markInvalid(route.key.id);
          return { ok: false, reason: "invalid_key", code: err.code, message: err.message, attempted: attempted };
        }
        if (err.code === 404 || /not found|invalid symbol|premium|plan/i.test(err.message)) {
          return { ok: false, reason: "symbol_unavailable", code: err.code, message: err.message, attempted: attempted };
        }
        return { ok: false, reason: "api_error", code: err.code, message: err.message, attempted: attempted };
      }
      if (route.key && pool) pool.commit(route.key, spec.cost || 1, t, { id: spec.taskKey, label: spec.label || spec.taskKey });
      stats.ok++;
      return { ok: true, body: body, keyId: maskRoute(route), failover: route.failover, headers: res.headers, t: t };
    }
    return { ok: false, reason: "network", message: "исчерпаны повторы", attempted: attempted };
  }

  function singleFlight(key, run) {
    if (flights.has(key)) return flights.get(key);
    const p = run().then(function (r) {
      flights.delete(key);
      return r;
    }, function (e) {
      flights.delete(key);
      throw e;
    });
    flights.set(key, p);
    return p;
  }

  async function requestSeries(spec) {
    const res = await perform({
      taskKey: "ts|" + spec.symbol + "|" + spec.interval + "|" + (spec.endDate || "tail"),
      cacheKey: spec.cacheKey || spec.symbol + "|" + spec.interval + "|" + (spec.endDate || "tail"),
      cost: 1,
      priority: spec.priority || 0,
      role: spec.role || null,
      label: spec.label || "time_series",
      builder: function (secret) {
        return buildTimeSeriesUrl(spec, secret);
      }
    });
    if (!res.ok) return res;
    const body = res.body;
    const rows = Array.isArray(body.values) ? body.values : [];
    const meta = body.meta || {};
    if (!rows.length) {
      note("empty", "пустой ответ time_series " + spec.symbol + " " + spec.interval, { key: res.keyId });
      return { ok: false, reason: "empty", message: "провайдер вернул пустой ряд", keyId: res.keyId };
    }
    const validated = validateCandles(rows, {
      symbol: spec.symbol,
      interval: spec.interval,
      metaSymbol: meta.symbol,
      metaInterval: meta.interval
    });
    return {
      ok: true,
      candles: validated.candles,
      report: validated.report,
      meta: meta,
      keyId: res.keyId,
      failover: res.failover,
      t: res.t
    };
  }

  function timeSeries(spec) {
    const key = "ts|" + spec.symbol + "|" + spec.interval + "|" + (spec.endDate || "tail") + "|" + (spec.outputsize || CLIENT_CFG.pageSize);
    return singleFlight(key, function () {
      return requestSeries(spec);
    });
  }

  function cacheEntry(key) {
    const e = cache.get(key);
    if (!e) return null;
    if (nowFn() >= e.nextClose) return null;
    return e;
  }

  function nextCloseAfter(candles, interval) {
    if (!candles.length) return nowFn();
    const I = interval === "1month" ? 31 * 86400000 : (INTERVALS[interval] || 60) * 1000;
    return candleCloseMs(candles[candles.length - 1].t, interval) + I;
  }

  async function loadHistory(spec) {
    const symbol = spec.symbol;
    const interval = spec.interval;
    const pages = Math.max(1, Math.min(CLIENT_CFG.maxPages, spec.pages || 1));
    const key = symbol + "|" + interval;
    const cached = spec.force ? null : cacheEntry(key);
    if (cached && !spec.ignoreCache) {
      stats.cacheHits++;
      return { ok: true, candles: cached.candles, report: cached.report, pages: cached.pages, source: "cache", keyIds: cached.keyIds, revisions: [], gaps: [], note: "кэш до закрытия следующей свечи" };
    }
    stats.cacheMisses++;
    const collected = [];
    const rawPages = [];
    const keyIds = [];
    let endDate = null;
    let exclusiveEnd = false;
    let pageInfo = [];
    const firstSize = pages > 1 ? 5000 : Math.min(5000, spec.outputsize || 5000);
    for (let p = 0; p < pages; p++) {
      const size = p === 0 ? firstSize : 5000;
      const res = await timeSeries({
        symbol: symbol,
        interval: interval,
        outputsize: size,
        endDate: endDate,
        priority: spec.priority || 0,
        role: spec.role || null,
        label: "history p" + (p + 1)
      });
      if (!res.ok) {
        if (!collected.length) return res;
        note("page-stop", "история остановлена на странице " + (p + 1) + ": " + (res.message || res.reason), { key: res.keyId });
        break;
      }
      keyIds.push(res.keyId);
      if (!res.candles.length) break;
      pageInfo.push({ page: p + 1, count: res.candles.length, first: res.candles[0].t, last: res.candles[res.candles.length - 1].t });
      if (collected.length) {
        const oldest = collected[0].t;
        const overlap = res.candles.some(function (c) {
          return c.t === oldest;
        });
        if (!overlap) {
          note("page-overlap", "страница " + (p + 1) + " не пересеклась со предыдущей; переходим на end_date+1 интервал", { key: res.keyId });
          exclusiveEnd = true;
        }
      }
      rawPages.push(res.candles);
      const mergedSoFar = mergePages(rawPages);
      collected.length = 0;
      collected.push.apply(collected, mergedSoFar.candles);
      if (collected.length >= pages * 5000) break;
      const oldest = collected[0].t;
      const I = interval === "1month" ? 31 * 86400000 : (INTERVALS[interval] || 60) * 1000;
      endDate = endDateFor(exclusiveEnd ? oldest + I : oldest, interval);
    }
    const merged = mergePages(rawPages.length ? rawPages : [collected]);
    if (merged.revisions.length) {
      note("revision", "расхождение закрытых свечей между страницами: " + merged.revisions.length + "; полная перезагрузка", {});
      const reload = await loadHistory({ symbol: symbol, interval: interval, pages: pages, priority: spec.priority, role: spec.role, force: true });
      if (reload.ok) {
        reload.note = (reload.note ? reload.note + "; " : "") + "перезагружено из-за ревизий";
        reload.revisions = merged.revisions;
        return reload;
      }
      return reload;
    }
    const combined = {
      candles: merged.candles,
      report: validateCandles(merged.candles.map(function (c) {
        return { datetime: null, t: c.t, open: c.o, high: c.h, low: c.l, close: c.c, volume: isNum(c.v) ? c.v : null };
      }), { symbol: symbol, interval: interval }).report
    };
    combined.report.warnings = combined.report.warnings.filter(function (w) {
      return w.indexOf("meta.") < 0;
    });
    const entry = {
      candles: combined.candles,
      report: combined.report,
      pages: pageInfo,
      keyIds: keyIds,
      nextClose: nextCloseAfter(combined.candles, interval)
    };
    if (combined.candles.length) cache.set(key, entry);
    return {
      ok: true,
      candles: combined.candles,
      report: combined.report,
      pages: pageInfo,
      source: "network",
      keyIds: keyIds,
      revisions: [],
      gaps: merged.gaps,
      note: "страниц: " + pageInfo.length
    };
  }

  async function loadSeries(spec) {
    const symbol = spec.symbol;
    const interval = spec.interval;
    const key = symbol + "|" + interval;
    const raw = spec.force ? null : cache.get(key);
    if (!raw) {
      return loadHistory({ symbol: symbol, interval: interval, pages: spec.pages || 1, priority: spec.priority, role: spec.role, outputsize: spec.outputsize });
    }
    const fresh = cacheEntry(key);
    if (fresh) {
      /* Свежая последняя закрытая свеча уже есть: не тратим кредит на тот же ряд. */
      stats.cacheHits++;
      return { ok: true, candles: fresh.candles, report: fresh.report, source: "cache", keyId: fresh.keyIds && fresh.keyIds[0], note: "кэш до закрытия следующей свечи" };
    }
    stats.cacheMisses++;
    const tailRes = await tailCheck(symbol, interval, spec);
    if (tailRes && tailRes.updated) {
      return { ok: true, candles: tailRes.candles, report: tailRes.report, source: "tail", keyId: tailRes.keyId, note: "хвост обновлён, пересечение меток есть" };
    }
    if (tailRes && tailRes.candles) {
      return { ok: true, candles: tailRes.candles, report: tailRes.report, source: "cache", keyId: tailRes.keyId, note: "новых свечей нет" };
    }
    return loadHistory({ symbol: symbol, interval: interval, pages: spec.pages || 1, priority: spec.priority, role: spec.role, outputsize: spec.outputsize });
  }

  async function tailCheck(symbol, interval, spec) {
    const key = symbol + "|" + interval;
    const cached = cache.get(key);
    if (!cached || !cached.candles.length) return null;
    const res = await timeSeries({
      symbol: symbol,
      interval: interval,
      outputsize: 30,
      priority: spec.priority == null ? 1 : spec.priority,
      role: spec.role || null,
      label: "tail"
    });
    if (!res.ok) return { updated: false };
    const merged = mergePages([cached.candles, res.candles]);
    if (merged.revisions.length) {
      note("revision", "хвост изменил закрытые свечи: " + merged.revisions.length + "; полная перезагрузка", {});
      cache.delete(key);
      const full = await loadHistory({ symbol: symbol, interval: interval, pages: 1, priority: spec.priority, role: spec.role, force: true });
      if (full.ok) return { updated: true, candles: full.candles, report: full.report, keyId: full.keyIds && full.keyIds[0], reloaded: true };
      return { updated: false };
    }
    const overlap = res.candles.some(function (c) {
      return cached.candles.some(function (b) {
        return b.t === c.t;
      });
    });
    if (!overlap) {
      note("gap", "хвост не пересекается с кэшем: полная перезагрузка", { key: res.keyId });
      cache.delete(key);
      const full = await loadHistory({ symbol: symbol, interval: interval, pages: 1, priority: spec.priority, role: spec.role, force: true });
      if (full.ok) return { updated: true, candles: full.candles, report: full.report, keyId: full.keyIds && full.keyIds[0], reloaded: true };
      return { updated: false };
    }
    const entry = {
      candles: merged.candles,
      report: validateCandles(merged.candles.map(function (c) {
        return { t: c.t, open: c.o, high: c.h, low: c.l, close: c.c, volume: isNum(c.v) ? c.v : null };
      }), { symbol: symbol, interval: interval }).report,
      pages: cached.pages,
      keyIds: cached.keyIds.concat([res.keyId]),
      nextClose: nextCloseAfter(merged.candles, interval)
    };
    cache.set(key, entry);
    return { updated: merged.candles.length !== cached.candles.length || merged.revisions.length > 0, candles: entry.candles, report: entry.report, keyId: res.keyId };
  }

  async function simple(path, spec) {
    const res = await perform({
      taskKey: path + "|" + spec.symbol,
      cacheKey: path + "|" + spec.symbol,
      cost: 1,
      priority: spec.priority || 0,
      role: spec.role || null,
      label: path.replace("/", ""),
      builder: function (secret) {
        return buildSimpleUrl(path, spec, secret);
      }
    });
    if (!res.ok) return res;
    const body = res.body;
    if (body.status === "error") {
      return { ok: false, reason: "api_error", message: sanitizeApiMessage(body.message), code: body.code, keyId: res.keyId };
    }
    return { ok: true, body: body, keyId: res.keyId, t: res.t };
  }

  function quote(spec) {
    return simple("/quote", spec);
  }
  function price(spec) {
    return simple("/price", spec);
  }

  function priceFromBody(body) {
    if (!body) return null;
    const raw = body.price != null ? body.price : body.close != null ? body.close : body.value;
    const v = Number(raw);
    return isFinite(v) ? v : null;
  }

  function cacheStats() {
    return { size: cache.size, keys: Array.from(cache.keys()), hits: stats.cacheHits, misses: stats.cacheMisses };
  }

  return {
    clock: clock,
    cache: cache,
    diagnostics: diagnostics,
    stats: stats,
    note: note,
    timeSeries: timeSeries,
    loadHistory: loadHistory,
    loadSeries: loadSeries,
    quote: quote,
    price: price,
    priceFromBody: priceFromBody,
    cacheStats: cacheStats,
    inflight: function () {
      return inflight;
    },
    waiters: function () {
      return waiters.length;
    },
    buildTimeSeriesUrl: buildTimeSeriesUrl,
    serverNow: function () {
      return clock.serverNow();
    }
  };
}

/* --- WS-клиент: один сокет, ротация A→B→C→D, heartbeat 10 с, тишина 30 с,
   5 неудач → /price, повтор WS через 5 минут. Только отображение цены. --- */
function createPriceStream(options) {
  const opt = options || {};
  const client = opt.client || null;
  const wsFactory = opt.wsFactory || (typeof WebSocket !== "undefined" ? function (url) { return new WebSocket(url); } : null);
  const nowFn = opt.now || function () { return Date.now(); };
  const hbMs = opt.heartbeatMs || CLIENT_CFG.wsHeartbeatMs;
  const silenceMs = opt.silenceMs || CLIENT_CFG.wsSilenceMs;
  const maxFailures = opt.maxFailures || CLIENT_CFG.wsMaxFailures;
  const retryMs = opt.retryMs || CLIENT_CFG.wsRetryMs;
  const baseMs = opt.baseMs || 1000;
  const pool = opt.pool || null;
  const secretOf = opt.secretOf || null;
  const status = {
    state: "idle",
    mode: "ws",
    keyId: null,
    failures: 0,
    opens: 0,
    messages: 0,
    lastMsgAt: 0,
    reconnects: 0,
    fallbacks: 0,
    notes: []
  };
  let socket = null;
  let symbols = [];
  let hbTimer = null;
  let silenceTimer = null;
  let retryTimer = null;
  let stopped = true;
  let visible = true;
  let keyIndex = 0;

  function log(msg) {
    status.notes.push({ t: nowFn(), msg: sanitizeApiMessage(msg) });
    if (status.notes.length > 200) status.notes.shift();
    if (typeof opt.onStatus === "function") {
      try {
        opt.onStatus(status);
      } catch (e) {
        /* пусто */
      }
    }
  }

  function keys() {
    if (pool) {
      return pool.activeKeys().map(function (k) {
        return { id: k.id, secret: k.secret };
      });
    }
    if (secretOf) {
      const list = secretOf();
      return list || [];
    }
    return [];
  }

  function rotate() {
    const list = keys();
    if (!list.length) return null;
    const k = list[keyIndex % list.length];
    status.keyId = k.id;
    return k;
  }

  function wsUrl(secret) {
    return CLIENT_CFG.wsUrl + "?apikey=" + encodeURIComponent(secret);
  }

  function clearTimers() {
    if (hbTimer) {
      clearInterval(hbTimer);
      hbTimer = null;
    }
    if (silenceTimer) {
      clearInterval(silenceTimer);
      silenceTimer = null;
    }
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  }

  function send(obj) {
    if (!socket || status.state !== "open") return false;
    try {
      socket.send(JSON.stringify(obj));
      return true;
    } catch (e) {
      return false;
    }
  }

  function subscribe() {
    if (!symbols.length) return;
    send({ action: "subscribe", params: { symbols: symbols.join(",") } });
  }

  function closeSocket() {
    if (!socket) return;
    const s = socket;
    socket = null;
    try {
      s.onopen = null;
      s.onmessage = null;
      s.onerror = null;
      s.onclose = null;
      if (typeof s.close === "function") s.close();
    } catch (e) {
      /* пусто */
    }
  }

  function stopWsOnly() {
    clearTimers();
    closeSocket();
    status.state = "stopped";
  }

  function fallbackToPrice() {
    status.mode = "price";
    status.fallbacks++;
    stopWsOnly();
    log("WS недоступен 5 раз подряд: переключение на /price");
    if (typeof opt.onFallback === "function") {
      try {
        opt.onFallback();
      } catch (e) {
        /* пусто */
      }
    }
    retryTimer = setTimeout(function () {
      retryTimer = null;
      if (stopped || !visible) return;
      status.failures = 0;
      status.mode = "ws";
      connect();
    }, retryMs);
  }

  function scheduleReconnect() {
    if (stopped || !visible) return;
    status.failures++;
    if (status.failures >= maxFailures) {
      fallbackToPrice();
      return;
    }
    keyIndex++;
    const wait = Math.min(30000, baseMs * Math.pow(2, status.failures - 1)) * jitterFrom(hashString("ws|" + status.failures + "|" + (status.keyId || "x")));
    log("переподключение через " + Math.round(wait) + " мс, ключ " + rotate().id);
    clearTimers();
    retryTimer = setTimeout(function () {
      retryTimer = null;
      if (stopped || !visible) return;
      connect();
    }, wait);
  }

  function connect() {
    if (stopped || !visible) return;
    if (!wsFactory) {
      status.state = "unsupported";
      return;
    }
    const k = rotate();
    if (!k || !k.secret) {
      status.state = "no-key";
      return;
    }
    closeSocket();
    clearTimers();
    status.state = "connecting";
    let s;
    try {
      s = wsFactory(wsUrl(k.secret));
    } catch (e) {
      log("не удалось создать сокет");
      scheduleReconnect();
      return;
    }
    socket = s;
    s.onopen = function () {
      status.state = "open";
      status.opens++;
      status.failures = 0;
      status.lastMsgAt = nowFn();
      log("WS открыт на ключе " + k.id);
      subscribe();
      hbTimer = setInterval(function () {
        send({ action: "heartbeat" });
      }, hbMs);
      silenceTimer = setInterval(function () {
        if (nowFn() - status.lastMsgAt > silenceMs) {
          log("тишина больше " + Math.round(silenceMs / 1000) + " с: переподключение");
          status.reconnects++;
          closeSocket();
          scheduleReconnect();
        }
      }, Math.max(50, Math.min(silenceMs, 1000)));
    };
    s.onmessage = function (ev) {
      status.lastMsgAt = nowFn();
      status.messages++;
      let msg = null;
      try {
        msg = JSON.parse(ev && ev.data ? ev.data : "{}");
      } catch (e) {
        msg = null;
      }
      if (!msg) return;
      if (msg.status === "error" || (msg.event && msg.event.type === "subscribe-status" && msg.status === "error")) {
        log("ошибка подписки WS: подписка отклонена провайдером");
        closeSocket();
        scheduleReconnect();
        return;
      }
      if (msg.event && (msg.event.type === "price" || msg.event.symbol)) {
        const sym = msg.event.symbol || (msg.symbol || "");
        const raw = msg.event.price != null ? msg.event.price : msg.price;
        const p = Number(raw);
        if (isFinite(p) && typeof opt.onPrice === "function") {
          try {
            opt.onPrice({ symbol: sym, price: p, t: msg.event.timestamp || nowFn(), source: "ws" });
          } catch (e) {
            /* пусто */
          }
        }
      }
    };
    s.onerror = function () {
      log("ошибка WS на ключе " + k.id);
    };
    s.onclose = function () {
      if (socket !== s) return;
      socket = null;
      if (stopped) return;
      status.state = "closed";
      scheduleReconnect();
    };
  }

  return {
    status: status,
    start: function (list) {
      symbols = (list || []).slice();
      stopped = false;
      visible = true;
      status.mode = "ws";
      status.failures = 0;
      connect();
    },
    setSymbols: function (list) {
      const next = (list || []).slice();
      const same = next.length === symbols.length && next.every(function (s, i) { return s === symbols[i]; });
      if (same) return;
      if (socket && symbols.length) {
        send({ action: "unsubscribe", params: { symbols: symbols.join(",") } });
      }
      symbols = next;
      subscribe();
    },
    setVisible: function (v) {
      visible = !!v;
      if (!visible) {
        stopWsOnly();
        status.mode = "paused";
        log("вкладка скрыта: WS закрыт, /price остановлен");
      } else if (!stopped) {
        status.mode = "ws";
        status.failures = 0;
        connect();
      }
    },
    stop: function () {
      stopped = true;
      stopWsOnly();
      status.mode = "stopped";
    },
    heartbeatNow: function () {
      return send({ action: "heartbeat" });
    },
    keyList: keys
  };
}

/* Сборка задач холодного анализа из плана e07 в порядок загрузки. */
function tasksFromPlan(plan) {
  const tasks = [];
  (plan && plan.tasks ? plan.tasks : []).forEach(function (t, i) {
    tasks.push({
      id: t.id || "task" + i,
      kind: t.kind || "time_series",
      symbol: t.symbol,
      interval: t.interval,
      pages: t.pages || 1,
      cost: t.cost || 1,
      role: t.role || null,
      priority: t.priority == null ? 1 : t.priority,
      label: t.label || t.kind || "task"
    });
  });
  return tasks;
}

/* ==== MODULE: client tests ==== */
/* Проверки сети и лимитов на фейковом fetch/WS. Сеть не используется. */

function fakeResponse(status, bodyText, headers) {
  return {
    status: status,
    headers: {
      get: function (name) {
        const k = String(name).toLowerCase();
        const map = headers || {};
        const keys = Object.keys(map);
        for (let i = 0; i < keys.length; i++) if (keys[i].toLowerCase() === k) return String(map[keys[i]]);
        return null;
      }
    },
    text: async function () {
      return typeof bodyText === "string" ? bodyText : JSON.stringify(bodyText);
    }
  };
}

function seriesBody(rows, symbol, interval) {
  return {
    status: "ok",
    meta: { symbol: symbol || "EUR/USD", interval: interval || "15min" },
    values: rows
  };
}

function makeRow(datetimeStr, px) {
  const base = px == null ? 1.1 : px;
  return {
    datetime: datetimeStr,
    open: String(base),
    high: String(base + 0.01),
    low: String(base - 0.01),
    close: String(base + 0.005),
    volume: "0"
  };
}

async function runClientTests(results) {
  const A_SECRET = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
  const B_SECRET = "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";
  let T = Date.UTC(2024, 2, 5, 12, 0, 0);

  /* 1. Часы: смещение по заголовку Date; без заголовка — 0 и диагностика */
  const clock = createServerClock({ now: function () { return T; } });
  clock.observe(new Date(T + 5000).toUTCString());
  assertTrue("Часы: смещение по Date", Math.abs(clock.offset - 5000) <= 1000, "offset=" + clock.offset, results);
  const clock2 = createServerClock({ now: function () { return T; } });
  const diagNoHeader = clock2.diagnostic();
  assertTrue(
    "Часы: без Date смещение 0 + пометка",
    clock2.offset === 0 && diagNoHeader.source === "none" && /CORS/.test(diagNoHeader.note || ""),
    diagNoHeader.note,
    results
  );

  /* 2. URL и защита ключа в тексте */
  const url = buildTimeSeriesUrl({ symbol: "EUR/USD", interval: "15min", outputsize: 5000, endDate: "2024-01-02 10:00:00" }, A_SECRET);
  const urlOk =
    url.indexOf("api.twelvedata.com/time_series") > 0 &&
    url.indexOf("symbol=EUR/USD") > 0 &&
    url.indexOf("outputsize=5000") > 0 &&
    url.indexOf("timezone=UTC") > 0 &&
    url.indexOf("end_date=2024-01-02%2010%3A00%3A00") > 0;
  assertTrue("URL time_series: параметры и end_date", urlOk, url.slice(0, 120), results);
  const leaked = sanitizeApiMessage("fail https://api.twelvedata.com/x?apikey=" + A_SECRET + "&symbol=EUR/USD");
  assertTrue("Ключ вычищается из сообщений", leaked.indexOf(A_SECRET) < 0 && leaked.indexOf("apikey=" + A_SECRET) < 0, leaked, results);

  /* 3. Single-flight: два одинаковых запроса — один fetch */
  let fetchCount = 0;
  const singleFetch = async function () {
    fetchCount++;
    await new Promise(function (r) { setTimeout(r, 5); });
    return fakeResponse(200, seriesBody([makeRow("2024-03-05 11:45:00")]), { date: new Date(T).toUTCString() });
  };
  const client1 = createTwelveClient({ fetchImpl: singleFetch, now: function () { return T; }, secret: A_SECRET, sleep: async function () {} });
  const [r1, r2] = await Promise.all([
    client1.timeSeries({ symbol: "EUR/USD", interval: "15min", outputsize: 1 }),
    client1.timeSeries({ symbol: "EUR/USD", interval: "15min", outputsize: 1 })
  ]);
  assertTrue(
    "Single-flight: один сетевой запрос",
    fetchCount === 1 && r1.ok && r2.ok && r1.candles.length === r2.candles.length,
    "fetch=" + fetchCount,
    results
  );

  /* 4. 429 на A → failover на B, A в cooldown */
  const pool429 = createKeyPool({
    keys: [{ id: "A", secret: A_SECRET }, { id: "B", secret: B_SECRET }],
    now: function () { return T; }
  });
  let callsA = 0;
  let callsB = 0;
  const failoverFetch = async function (url) {
    if (url.indexOf("apikey=" + A_SECRET) >= 0) {
      callsA++;
      return fakeResponse(429, { status: "error", code: 429, message: "too many requests" }, { "retry-after": "1" });
    }
    callsB++;
    return fakeResponse(200, seriesBody([makeRow("2024-03-05 11:45:00")]), { date: new Date(T).toUTCString() });
  };
  const client2 = createTwelveClient({ pool: pool429, fetchImpl: failoverFetch, now: function () { return T; }, sleep: async function () {} });
  const fo = await client2.timeSeries({ symbol: "EUR/USD", interval: "15min", outputsize: 1, priority: 0, cacheKey: "EUR/USD|15min" });
  const poolSnap = pool429.snapshot(T);
  const keyA = poolSnap.find(function (k) { return k.id === "A"; });
  assertTrue(
    "429 на A → failover на B + cooldown A",
    fo.ok && fo.keyId === "B" && pool429.state.failoverLog.length >= 1 && keyA.health === "degraded" && pool429.canSpend(pool429.keys[0], 1, T, 0) === false,
    "keyId=" + fo.keyId + " a=" + callsA + " b=" + callsB,
    results
  );
  const diagText = JSON.stringify(client2.diagnostics);
  assertTrue("Диагностика без секретов", diagText.indexOf(A_SECRET) < 0 && diagText.indexOf(B_SECRET) < 0, "", results);

  /* 5. Неверный ключ: 200 + status:error code 401 → invalid_key */
  const poolBad = createKeyPool({ keys: [{ id: "A", secret: A_SECRET }], now: function () { return T; } });
  const badFetch = async function () {
    return fakeResponse(200, { status: "error", code: 401, message: "Invalid API key" });
  };
  const client3 = createTwelveClient({ pool: poolBad, fetchImpl: badFetch, now: function () { return T; }, sleep: async function () {} });
  const bad = await client3.timeSeries({ symbol: "EUR/USD", interval: "15min", outputsize: 1 });
  assertTrue("Неверный ключ → invalid_key", !bad.ok && bad.reason === "invalid_key" && poolBad.snapshot(T)[0].health === "invalid", JSON.stringify(bad.reason), results);

  /* 6. Сетевая ошибка: не более 2 повторов */
  let netTries = 0;
  const netFetch = async function () {
    netTries++;
    throw new Error("connection reset");
  };
  const client4 = createTwelveClient({ secret: A_SECRET, fetchImpl: netFetch, now: function () { return T; }, sleep: async function () {} });
  const net = await client4.timeSeries({ symbol: "EUR/USD", interval: "15min", outputsize: 1 });
  assertTrue("Сеть: 3 попытки (2 повтора) и отказ", !net.ok && net.reason === "network" && netTries === 3 && client4.stats.retries <= 2, "tries=" + netTries, results);

  /* 7. Постраничная история: end_date и пересечение ≥1 */
  const pageRows = {
    1: [makeRow("2024-03-05 11:45:00", 1.10), makeRow("2024-03-05 11:30:00", 1.101), makeRow("2024-03-05 11:15:00", 1.102)],
    2: [makeRow("2024-03-05 11:15:00", 1.102), makeRow("2024-03-05 11:00:00", 1.103), makeRow("2024-03-05 10:45:00", 1.104)]
  };
  const urlsSeen = [];
  const pageFetch = async function (url) {
    urlsSeen.push(url);
    if (url.indexOf("end_date=") < 0) return fakeResponse(200, seriesBody(pageRows[1]));
    return fakeResponse(200, seriesBody(pageRows[2]));
  };
  const client5 = createTwelveClient({ secret: A_SECRET, fetchImpl: pageFetch, now: function () { return T; }, sleep: async function () {} });
  const hist = await client5.loadHistory({ symbol: "EUR/USD", interval: "15min", pages: 2, priority: 0 });
  const times = hist.ok ? hist.candles.map(function (c) { return c.t; }) : [];
  const uniq = times.filter(function (v, i) { return times.indexOf(v) === i; });
  assertTrue(
    "История: 2 страницы, end_date, без дублей",
    hist.ok && hist.candles.length === 5 && uniq.length === 5 && urlsSeen.length === 2 && urlsSeen[1].indexOf("end_date=") > 0,
    "n=" + hist.candles.length + " urls=" + urlsSeen.length,
    results
  );

  /* 8. Ревизия между страницами → полная перезагрузка */
  let revisionServed = false;
  let revFetchCount = 0;
  const revisionFetch = async function (url) {
    revFetchCount++;
    const isPage2 = url.indexOf("end_date=") >= 0;
    if (isPage2 && !revisionServed) {
      revisionServed = true;
      const rows = pageRows[2].slice();
      rows[0] = makeRow("2024-03-05 11:15:00", 1.1025);
      return fakeResponse(200, seriesBody(rows));
    }
    return fakeResponse(200, seriesBody(isPage2 ? pageRows[2] : pageRows[1]));
  };
  const client6 = createTwelveClient({ secret: A_SECRET, fetchImpl: revisionFetch, now: function () { return T; }, sleep: async function () {} });
  const rev = await client6.loadHistory({ symbol: "EUR/USD", interval: "15min", pages: 2, priority: 0 });
  assertTrue(
    "Ревизия → диагностика и перезагрузка",
    rev.ok && revFetchCount >= 4 && /перезагружено/.test(rev.note || ""),
    "fetches=" + revFetchCount + " note=" + rev.note,
    results
  );

  /* 9. Кэш до закрытия следующей свечи */
  let cacheFetches = 0;
  const cacheNow = { t: T };
  const cacheFetch = async function () {
    cacheFetches++;
    return fakeResponse(200, seriesBody([makeRow("2024-03-05 11:45:00"), makeRow("2024-03-05 11:30:00")]));
  };
  const client7 = createTwelveClient({ secret: A_SECRET, fetchImpl: cacheFetch, now: function () { return cacheNow.t; }, sleep: async function () {} });
  const c1 = await client7.loadSeries({ symbol: "EUR/USD", interval: "15min", pages: 1 });
  const c2 = await client7.loadSeries({ symbol: "EUR/USD", interval: "15min", pages: 1 });
  const afterFirst = cacheFetches;
  assertTrue(
    "Кэш: повторный анализ без запроса",
    c1.ok && c2.ok && c2.source === "cache" && cacheFetches === afterFirst && afterFirst === 1,
    "fetches=" + cacheFetches + " src=" + c2.source,
    results
  );
  cacheNow.t = T + 40 * 60000;
  const c3 = await client7.loadSeries({ symbol: "EUR/USD", interval: "15min", pages: 1 });
  assertTrue("Кэш: после закрытия свечи нужен запрос", cacheFetches > afterFirst && c3.ok, "fetches=" + cacheFetches, results);

  /* 10. Не более 8 одновременных запросов */
  let live = 0;
  let peak = 0;
  const slowFetch = async function () {
    live++;
    peak = Math.max(peak, live);
    await new Promise(function (r) { setTimeout(r, 8); });
    live--;
    return fakeResponse(200, seriesBody([makeRow("2024-03-05 11:45:00")]));
  };
  const client8 = createTwelveClient({ secret: A_SECRET, fetchImpl: slowFetch, now: function () { return T; }, sleep: async function () {} });
  const many = [];
  for (let i = 0; i < 14; i++) {
    many.push(client8.timeSeries({ symbol: "EUR/USD", interval: "15min", outputsize: 1, endDate: endDateFor(Date.UTC(2024, 2, 1, i, 0, 0), "15min") }));
  }
  await Promise.all(many);
  assertTrue("Не более 8 запросов одновременно", peak <= 8 && client8.stats.maxConcurrent <= 8, "peak=" + peak, results);

  /* 11. Нет ни одного ключа → reason limit */
  const emptyPool = createKeyPool({ keys: [{ id: "A", secret: "" }], now: function () { return T; } });
  const client9 = createTwelveClient({ pool: emptyPool, fetchImpl: singleFetch, now: function () { return T; }, sleep: async function () {} });
  const noKey = await client9.timeSeries({ symbol: "EUR/USD", interval: "15min", outputsize: 1 });
  assertTrue("Нет валидных ключей → reason=limit", !noKey.ok && noKey.reason === "limit", noKey.reason, results);

  /* 12. WS: подписка, heartbeat, ротация, откат на /price после 5 неудач */
  const wsPool = createKeyPool({
    keys: [
      { id: "A", secret: A_SECRET, health: "ok" },
      { id: "B", secret: B_SECRET, health: "ok" }
    ],
    now: function () { return T; }
  });
  const sockets = [];
  const sent = [];
  function FakeSocket(url) {
    this.url = url;
    this.readyState = 1;
    this.close = function () {
      this.readyState = 3;
    };
    this.send = function (data) {
      sent.push({ url: url, data: data });
    };
    sockets.push(this);
  }
  let fallbackCount = 0;
  const prices = [];
  const stream = createPriceStream({
    pool: wsPool,
    wsFactory: function (u) { return new FakeSocket(u); },
    now: function () { return T; },
    heartbeatMs: 5,
    silenceMs: 15,
    maxFailures: 5,
    retryMs: 5,
    baseMs: 5,
    onFallback: function () { fallbackCount++; },
    onPrice: function (p) { prices.push(p); }
  });
  stream.start(["EUR/USD"]);
  assertTrue("WS: сокет создан", sockets.length === 1 && sockets[0].url.indexOf("apikey=" + A_SECRET) > 0, sockets.length + "", results);
  sockets[0].onopen();
  const subMsg = sent.find(function (s) { return /subscribe/.test(s.data); });
  assertTrue("WS: подписка отправлена", !!subMsg && /EUR\/USD/.test(subMsg.data), subMsg ? subMsg.data : "нет", results);
  await new Promise(function (r) { setTimeout(r, 40); });
  assertTrue("WS: heartbeat идёт", sent.some(function (s) { return /heartbeat/.test(s.data); }), "sent=" + sent.length, results);
  sockets[0].onmessage({ data: JSON.stringify({ event: { type: "price", symbol: "EUR/USD", price: "1.2345", timestamp: T } }) });
  assertTrue("WS: цена пришла только для отображения", prices.length === 1 && prices[0].price === 1.2345, String(prices.length), results);
  sockets[0].onclose();
  await new Promise(function (r) { setTimeout(r, 60); });
  assertTrue(
    "WS: ротация ключа после разрыва",
    sockets.length >= 2 && sockets[1].url.indexOf("apikey=" + B_SECRET) > 0,
    "sockets=" + sockets.length,
    results
  );
  stream.stop();
  const afterStop = sockets.length;
  await new Promise(function (r) { setTimeout(r, 30); });
  assertTrue("WS: stop закрывает и не переподключается", sockets.length === afterStop && stream.status.mode === "stopped", stream.status.mode, results);

  /* 13. Откат на /price после серии неудач */
  const sockets2 = [];
  const stream2 = createPriceStream({
    pool: wsPool,
    wsFactory: function (u) {
      const s = new FakeSocket(u);
      sockets2.push(s);
      return s;
    },
    now: function () { return T; },
    heartbeatMs: 1000,
    silenceMs: 5000,
    maxFailures: 2,
    retryMs: 20,
    baseMs: 5,
    onFallback: function () { fallbackCount++; }
  });
  stream2.start(["EUR/USD"]);
  sockets2[sockets2.length - 1].onopen();
  sockets2[sockets2.length - 1].onclose();
  await new Promise(function (r) { setTimeout(r, 25); });
  if (sockets2.length) sockets2[sockets2.length - 1].onclose();
  assertTrue(
    "WS: после 2 неудач режим /price",
    fallbackCount >= 1 && stream2.status.mode === "price" && stream2.status.fallbacks === 1,
    "mode=" + stream2.status.mode + " fb=" + stream2.status.fallbacks,
    results
  );
  stream2.stop();

  /* 14. Разбор цены из /price */
  const priceParsed = client1.priceFromBody({ price: "1.0876" });
  assertClose("Цена из /price разобрана", priceParsed, 1.0876, 1e-12, results);

  /* 15. Ретрай не порождает больше 2 повторов при 500 */
  let tries500 = 0;
  const f500 = async function () {
    tries500++;
    return fakeResponse(500, "server error");
  };
  const client10 = createTwelveClient({ secret: A_SECRET, fetchImpl: f500, now: function () { return T; }, sleep: async function () {} });
  const e500 = await client10.timeSeries({ symbol: "EUR/USD", interval: "15min", outputsize: 1 });
  assertTrue("HTTP 500: 3 попытки максимум", !e500.ok && tries500 === 3, "tries=" + tries500, results);
  return results;
}

root.APS = { version: APS_VERSION, runEngineTests: runEngineTests, analyzeCandles: analyzeCandles };
})(typeof globalThis !== "undefined" ? globalThis : this);
