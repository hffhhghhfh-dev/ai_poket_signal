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
