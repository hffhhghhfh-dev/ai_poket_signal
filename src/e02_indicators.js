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
