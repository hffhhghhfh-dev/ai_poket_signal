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
