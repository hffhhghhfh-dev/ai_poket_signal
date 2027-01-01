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
