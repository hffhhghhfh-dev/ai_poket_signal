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
