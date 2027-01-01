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
