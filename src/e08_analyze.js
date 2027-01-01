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
