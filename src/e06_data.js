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
