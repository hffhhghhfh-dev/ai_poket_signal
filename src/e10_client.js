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
