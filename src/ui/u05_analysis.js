/* ==== MODULE: ui analysis ==== */
/* Конечный автомат IDLE→LOADING→COMPUTING→RESULT→COUNTDOWN→CONFIRMING→ENTER_NOW→DONE.
   Каждая ошибка — свой экран с действиями. Таймер входа закреплён сверху и считается
   от абсолютного времени сервера, а не декрементом. */
var TF_ORDER = ["1min", "5min", "15min", "30min", "1h", "4h", "1day", "1week", "1month"];
var TF_LABEL = { "1min": "1м", "5min": "5м", "15min": "15м", "30min": "30м", "1h": "1ч", "4h": "4ч", "1day": "1д", "1week": "1н", "1month": "1мес" };
var TF_BUTTONS = ["1min", "5min", "15min", "30min", "1h", "4h"];
var HTF_FOR = {
  "1min": ["5min", "15min", "1h", "4h", "1day", "1week"],
  "5min": ["15min", "1h", "4h", "1day", "1week"],
  "15min": ["1h", "4h", "1day", "1week"],
  "30min": ["1h", "4h", "1day", "1week"],
  "1h": ["4h", "1day", "1week"],
  "4h": ["1day", "1week"],
  "1day": ["1week"],
  "1week": ["1month"],
  "1month": []
};
var MODE_INFO = {
  econom: { label: "Эконом", pages: 1, directHtf: 0, context: 0, windows: 5, needKeys: 1 },
  standard: { label: "Стандарт", pages: 1, directHtf: 0, context: 0, windows: 5, needKeys: 1 },
  precise: { label: "Точность+", pages: 1, directHtf: 3, context: 0, windows: 5, needKeys: 2 },
  max5: { label: "Максимум ×5", pages: 5, directHtf: 4, context: 3, windows: 5, needKeys: 2 },
  max10: { label: "Максимум ×10", pages: 10, directHtf: 6, context: 5, windows: 10, needKeys: 1 }
};

function stateLabel(s) {
  var map = { idle: "готов", loading: "загрузка", computing: "расчёт", result: "результат", countdown: "таймер", confirming: "подтверждение", enter: "ВХОД СЕЙЧАС", done: "готово", error: "ошибка" };
  return map[s] || s;
}
function setCore(state, meta) {
  if (APP.core) APP.core.setState(state);
  var stage = $("coreStage");
  var m = $("coreMeta");
  if (stage) stage.textContent = stateLabel(state);
  if (m) m.textContent = meta || "—";
}
function setAnalyzeBusy(busy, label) {
  APP.busy = busy;
  var btn = $("btnAnalyze");
  if (!btn) return;
  btn.classList.toggle("scanning", !!busy);
  btn.textContent = busy ? (label || "ОТМЕНА") : "АНАЛИЗИРОВАТЬ";
  btn.disabled = false;
}

/* ---------- Оценка стоимости ---------- */
function dataPlan(mode, symbol, interval) {
  var info = MODE_INFO[mode] || MODE_INFO.standard;
  var htf = HTF_FOR[interval] || [];
  var direct = info.directHtf ? htf.slice(0, Math.min(info.directHtf, htf.length)) : [];
  var contextSymbols = [];
  if (info.context) {
    var pool = APS.isCryptoSymbol(symbol) ? APS.CONTEXT_CRYPTO : APS.CONTEXT_FOREX;
    for (var i = 0; i < pool.length && contextSymbols.length < info.context; i++) {
      if (pool[i] !== symbol) contextSymbols.push(pool[i]);
    }
  }
  var credits = info.pages + direct.length + contextSymbols.length;
  return {
    mode: mode,
    label: info.label,
    pages: info.pages,
    htf: htf,
    directHtf: direct,
    contextSymbols: contextSymbols,
    credits: credits,
    windows: info.windows,
    waves: credits > 14 ? 2 : 1,
    needKeys: info.needKeys
  };
}

function renderModeChips() {
  var host = $("modeChips");
  if (!host) return;
  var mode = APP.store.get("mode");
  var keys = APP.store.keyList().length;
  Array.prototype.forEach.call(host.children, function (b) {
    var m = b.getAttribute("data-mode");
    b.classList.toggle("on", m === mode);
    var need = MODE_INFO[m] ? MODE_INFO[m].needKeys : 1;
    b.disabled = keys < need;
    b.title = keys < need ? "Нужно минимум " + need + " ключ(а)" : "";
  });
  var plan = dataPlan(mode, APP.store.get("symbol"), APP.store.get("interval"));
  var note = $("modeNote");
  if (note) {
    note.textContent =
      plan.label + ": история " + plan.pages * 5000 + " свечей, прямых старших ТФ " + plan.directHtf.length +
      ", контекстных пар " + plan.contextSymbols.length + ", до " + plan.credits + " кредитов" + (plan.waves > 1 ? " в две волны" : "");
  }
}

function renderCost() {
  var el = $("costLine");
  if (!el) return;
  var symbol = APP.store.get("symbol");
  var interval = APP.store.get("interval");
  var plan = dataPlan(APP.store.get("mode"), symbol, interval);
  var snap = APP.pool ? APP.pool.snapshot(nowMs()) : [];
  var left = snap.reduce(function (s, k) {
    return s + Math.max(0, k.dailyLimit - k.usedToday);
  }, 0);
  var keys = snap.length;
  if (!keys) {
    el.textContent = "Нет ключей: анализ невозможен, пока не добавлен хотя бы один.";
    return;
  }
  el.textContent = "Оценка: до " + plan.credits + " кредитов · остаток " + left + " · ключей " + keys + (plan.waves > 1 ? " · две волны по лимиту" : "");
}

/* ---------- Экран причины ---------- */
function reasonScreen(kind, detail) {
  var host = $("reasonHost");
  if (!host) return;
  host.hidden = false;
  clear(host);
  clear($("resultHost"));
  var map = {
    no_keys: { title: "Ни одного валидного ключа", text: "Добавьте ключ Twelve Data: без него нет котировок и сигнала.", actions: ["keys", "settings"] },
    invalid_key: { title: "Ключ не принят", text: "Проверьте ключ: провайдер вернул отказ. Остальные ключи продолжают работать.", actions: ["keys", "retry"] },
    limit_minute: { title: "Минутный лимит исчерпан на всех ключах", text: "Подождите освобождения окна: точный отсчёт ниже. Ключи не складываются в один лимитер.", actions: ["retry", "keys"] },
    limit_day: { title: "Дневной лимит исчерпан на всех ключах", text: "Сброс в 00:00 UTC. Пока нет свободных кредитов — анализ невозможен.", actions: ["keys", "retry"] },
    offline: { title: "Нет интернета", text: "Запрос к api.twelvedata.com не прошёл. Проверьте соединение и повторите.", actions: ["retry"] },
    market_closed: { title: "Forex закрыт на выходных", text: detail || "Рынок откроется в воскресенье 17:00 по Нью-Йорку. Можно выбрать криптопару.", actions: ["crypto", "pairs"] },
    stale: { title: "Данные устарели", text: detail || "Последняя закрытая свеча старше трёх интервалов. Сигнал по таким данным не выдаётся.", actions: ["retry", "pairs"] },
    short: { title: "Мало данных", text: detail || "Свечей меньше минимума для этого таймфрейма. Выберите старший ТФ или режим с большей историей.", actions: ["mode", "pairs"] },
    corrupt: { title: "Данные повреждены", text: detail || "Ответ не разобрался или большая часть свечей отброшена проверкой OHLC.", actions: ["retry", "pairs"] },
    symbol: { title: "Пара недоступна на тарифе", text: detail || "Провайдер отказал по символу. Пара помечена замком, её можно сбросить в списке пар.", actions: ["pairs", "crypto"] },
    worker: { title: "Расчёт не завершился", text: detail || "Worker упал или превысил время. Расчёт повторён в основном потоке.", actions: ["retry"] },
    generic: { title: "Анализ не выполнен", text: detail || "Причина не классифицирована.", actions: ["retry", "pairs"] }
  };
  var info = map[kind] || map.generic;
  var card = mk("div", "reason-card");
  card.appendChild(mk("h3", null, info.title));
  card.appendChild(mk("p", null, info.text));
  var extra = mk("p", "mono");
  if (kind === "limit_minute" || kind === "limit_day") {
    extra.textContent = "Сброс через " + countdownText(kind === "limit_day" ? APS.msUntilUtcMidnight(nowMs()) : (detail && detail.waitMs) || 60000);
  } else if (kind === "market_closed") {
    extra.textContent = "До открытия: " + countdownText(Math.max(0, APS.forexNextOpen(nowMs()) - nowMs()));
  } else if (detail && detail.message) {
    extra.textContent = String(detail.message);
  }
  card.appendChild(extra);
  var acts = mk("div", "reason-actions");
  info.actions.forEach(function (a) {
    var b = mk("button", a === "retry" ? "primary" : "", a === "retry" ? "Повторить" : a === "keys" ? "Добавить ключ" : a === "settings" ? "Настройки" : a === "pairs" ? "Сменить пару" : a === "mode" ? "Сменить режим" : "Криптопара");
    b.type = "button";
    b.onclick = function () {
      if (a === "retry") analyzeNow();
      else if (a === "keys") keysSheet();
      else if (a === "settings") settingsSheet();
      else if (a === "pairs") pairSheet();
      else if (a === "mode") settingsSheet();
      else if (a === "crypto") {
        APP.store.set("symbol", "BTC/USD");
        renderPair();
        analyzeNow();
      }
    };
    acts.appendChild(b);
  });
  card.appendChild(acts);
  host.appendChild(card);
  setCore("error", info.title);
  announce(info.title + ". " + info.text);
}

function countdownText(ms) {
  if (!isNum(ms) || ms < 0) ms = 0;
  var s = Math.ceil(ms / 1000);
  var h = Math.floor(s / 3600);
  var m = Math.floor((s % 3600) / 60);
  var ss = s % 60;
  return (h ? h + " ч " : "") + m + " мин " + (ss < 10 ? "0" : "") + ss + " с";
}

/* ---------- Пара и ТФ ---------- */
function renderPair() {
  var symbol = APP.store.get("symbol");
  var name = $("pairName");
  var meta = $("pairMeta");
  if (name) name.textContent = symbol;
  var digits = 5;
  var price = APP.prices[symbol];
  if (meta) {
    meta.textContent =
      (APS.isCryptoSymbol(symbol) ? "крипта · 24/7" : "forex · выходные по Нью-Йорку") +
      (price ? " · " + APS.fmtPrice(price, APS.inferDigits([price])) : "");
  }
  var favBtn = $("btnFav");
  if (favBtn) {
    var fav = (APP.store.get("favorites") || []).indexOf(symbol) >= 0;
    favBtn.textContent = fav ? "★" : "☆";
    favBtn.classList.toggle("on", fav);
  }
  renderTF();
  renderCost();
}

function renderTF() {
  var host = $("tfRow");
  if (!host) return;
  clear(host);
  var current = APP.store.get("interval");
  TF_BUTTONS.forEach(function (tf) {
    var b = mk("button", tf === current ? "on" : "", TF_LABEL[tf]);
    b.type = "button";
    b.onclick = function () {
      APP.store.set("interval", tf);
      renderTF();
      renderCost();
      renderPair();
      tapFeedback();
    };
    host.appendChild(b);
  });
}

function pairSheet() {
  var wrap = mk("div");
  var search = mk("input");
  search.type = "search";
  search.placeholder = "Поиск пары: EUR/USD, BTC…";
  var searchBox = mk("div", "search");
  searchBox.appendChild(search);
  wrap.appendChild(searchBox);
  var tabs = mk("div", "seg");
  var filter = "popular";
  ["популярные", "избранное", "forex", "крипто", "все"].forEach(function (f, i) {
    var b = mk("button", i === 0 ? "on" : "", f);
    b.type = "button";
    b.onclick = function () {
      Array.prototype.forEach.call(tabs.children, function (c) {
        c.classList.remove("on");
      });
      b.classList.add("on");
      filter = f;
      render();
    };
    tabs.appendChild(b);
  });
  wrap.appendChild(tabs);
  var list = mk("div", "pair-list");
  wrap.appendChild(list);
  function allPairs() {
    var fav = APP.store.get("favorites") || [];
    var pool = APS.POPULAR.concat(APS.FALLBACK_PAIRS, fav);
    var uniq = [];
    pool.forEach(function (p) {
      if (uniq.indexOf(p) < 0) uniq.push(p);
    });
    return uniq;
  }
  function render() {
    clear(list);
    var q = search.value.trim().toLowerCase();
    var favorite = APP.store.get("favorites") || [];
    allPairs()
      .filter(function (p) {
        if (q && p.toLowerCase().indexOf(q) < 0) return false;
        if (filter === "избранное") return favorite.indexOf(p) >= 0;
        if (filter === "forex") return !APS.isCryptoSymbol(p);
        if (filter === "крипто") return APS.isCryptoSymbol(p);
        if (filter === "популярные") return APS.POPULAR.indexOf(p) >= 0 || favorite.indexOf(p) >= 0;
        return true;
      })
      .slice(0, 200)
      .forEach(function (p) {
        var row = mk("div", "pair-item");
        var name = mk("span", "mono", p);
        var right = mk("span", "row gap8");
        var locked = (APP.store.get("lockedPairs") || []).indexOf(p) >= 0;
        if (locked) right.appendChild(mk("span", "badge", "🔒"));
        var star = mk("button", "fav", favorite.indexOf(p) >= 0 ? "★" : "☆");
        star.type = "button";
        star.setAttribute("aria-label", "Избранное");
        star.onclick = function (ev) {
          ev.stopPropagation();
          var cur = (APP.store.get("favorites") || []).slice();
          var idx = cur.indexOf(p);
          if (idx >= 0) cur.splice(idx, 1);
          else cur.push(p);
          APP.store.set("favorites", cur);
          star.textContent = idx >= 0 ? "☆" : "★";
          renderPair();
        };
        right.appendChild(star);
        row.appendChild(name);
        row.appendChild(right);
        row.onclick = function () {
          APP.store.set("symbol", p);
          renderPair();
          closeSheet();
          tapFeedback();
        };
        list.appendChild(row);
      });
  }
  search.oninput = render;
  render();
  return openSheet("Пары", wrap);
}

/* ---------- Загрузка и расчёт ---------- */
function reasonFromFailure(res) {
  if (!res) return { kind: "generic", detail: { message: "пустой ответ" } };
  if (res.reason === "limit") {
    var snap = APP.pool ? APP.pool.snapshot(nowMs()) : [];
    var allDay = snap.length > 0 && snap.every(function (k) {
      return k.usedToday >= k.dailyLimit - 1;
    });
    return { kind: allDay ? "limit_day" : "limit_minute", detail: { waitMs: res.waitMs, message: res.message } };
  }
  if (res.reason === "limit429") return { kind: "limit_minute", detail: { waitMs: 61000, message: res.message } };
  if (res.reason === "invalid_key") return { kind: "invalid_key", detail: res };
  if (res.reason === "network") return { kind: "offline", detail: res };
  if (res.reason === "symbol_unavailable") return { kind: "symbol", detail: res };
  if (res.reason === "bad_json" || res.reason === "empty") return { kind: "corrupt", detail: res };
  if (res.reason === "server" || res.reason === "api_error") return { kind: "generic", detail: res };
  return { kind: "generic", detail: res };
}

function setSteps(host, steps) {
  if (!host) return;
  clear(host);
  var box = mk("div", "loading-steps");
  steps.forEach(function (s) {
    var row = mk("div", "step" + (s.state === "on" ? " on" : s.state === "done" ? " done" : ""));
    row.appendChild(mk("span", "dot"));
    row.appendChild(mk("span", null, s.name + (s.detail ? " · " + s.detail : "")));
    box.appendChild(row);
  });
  host.appendChild(box);
}

async function loadCandles(symbol, interval, plan, myGen) {
  var res = await APP.client.loadHistory({ symbol: symbol, interval: interval, pages: plan.pages, priority: 0, role: "history", force: false });
  if (myGen !== APP.generation) return { cancelled: true };
  return res;
}

async function fetchOptional(symbol, interval, priority, role) {
  var r = await APP.client.loadSeries({ symbol: symbol, interval: interval, pages: 1, priority: priority, role: role, outputsize: 500 });
  return r && r.ok ? r : null;
}

async function analyzeNow() {
  if (APP.busy) {
    APP.generation++;
    setAnalyzeBusy(false);
    toast("Анализ отменён");
    setCore("idle");
    return;
  }
  var myGen = ++APP.generation;
  var symbol = APP.store.get("symbol");
  var interval = APP.store.get("interval");
  var mode = APP.store.get("mode");
  var N = APP.store.get("horizon") || 1;
  var host = $("reasonHost");
  var resultHost = $("resultHost");
  if (resultHost) clear(resultHost);
  if (host) {
    host.hidden = true;
    clear(host);
  }
  var keys = APP.store.keyList();
  if (!keys.length) {
    reasonScreen("no_keys");
    return;
  }
  refreshClient();
  if (!APS.isCryptoSymbol(symbol) && APS.forexClosed(nowMs())) {
    reasonScreen("market_closed");
    return;
  }
  var plan = dataPlan(mode, symbol, interval);
  setAnalyzeBusy(true, "ОТМЕНА");
  setCore("scan", symbol + " " + TF_LABEL[interval]);
  var progressHost = $("detailsHost");
  var steps = [
    { name: "загрузка", state: "on" },
    { name: "индикаторы", state: "" },
    { name: "структура", state: "" },
    { name: "контуры", state: "" },
    { name: "walk-forward", state: "" },
    { name: "калибровка", state: "" }
  ];
  if (progressHost) {
    clear(progressHost);
    setSteps(progressHost, steps);
  }
  var res;
  try {
    res = await loadCandles(symbol, interval, plan, myGen);
  } catch (e) {
    res = { ok: false, reason: "network", message: String(e && e.message ? e.message : e) };
  }
  if (myGen !== APP.generation) return;
  if (!res || !res.ok) {
    var why = reasonFromFailure(res);
    setAnalyzeBusy(false);
    reasonScreen(why.kind, why.detail);
    return;
  }
  var serverNow = nowMs();
  var closed = APS.closedOnly(res.candles, interval, serverNow);
  var fresh = APS.freshnessInfo(closed, interval, serverNow, symbol);
  if (fresh.marketClosed) {
    setAnalyzeBusy(false);
    reasonScreen("market_closed");
    return;
  }
  if (!fresh.fresh) {
    setAnalyzeBusy(false);
    reasonScreen("stale", { message: "Возраст последней закрытой свечи: " + countdownText(fresh.age || 0) + ", допустимо " + countdownText(fresh.limit || 0) });
    return;
  }
  var minLen = Math.max(120, (APS.INTERVALS[interval] || 60) > 0 ? 120 : 120);
  if (closed.length < minLen) {
    setAnalyzeBusy(false);
    reasonScreen("short", { message: "Получено " + closed.length + " закрытых свечей, нужно минимум " + minLen });
    return;
  }
  var dq = APS.dataQualityIndex(res.report || {});
  APP.lastCandles = closed;
  APP.lastReport = res.report || null;
  APP.lastDataInfo = {
    count: closed.length,
    rejected: (res.report && res.report.rejected) || 0,
    gaps: (res.report && res.report.gaps) || 0,
    volumeOk: !!(res.report && res.report.volumeOk),
    dq: dq
  };
  if (steps[0]) steps[0].state = "done";
  if (progressHost) setSteps(progressHost, steps);
  setCore("scan", "старшие ТФ и контекст");
  setAnalyzeBusy(true, "ОТМЕНА");
  var htf = {};
  for (var h = 0; h < plan.htf.length; h++) {
    var tf = plan.htf[h];
    var isDirect = plan.directHtf.indexOf(tf) >= 0;
    if (isDirect) {
      var got = await fetchOptional(symbol, tf, 1, "timeframes");
      if (myGen !== APP.generation) return;
      if (got) {
        htf[tf] = { candles: APS.closedOnly(got.candles, tf, nowMs()), interval: tf, source: "direct" };
        continue;
      }
    }
    var agg = APS.aggregateCandles(closed, interval, tf, interval === "4h" ? APS.closedOnly(res.candles, "4h", serverNow) : null);
    if (agg && agg.length >= 30) htf[tf] = { candles: agg, interval: tf, source: isDirect ? "aggregate-fallback" : "aggregate" };
  }
  var context = {};
  var contextPacks = [];
  for (var c = 0; c < plan.contextSymbols.length; c++) {
    var cs = plan.contextSymbols[c];
    var gotC = await fetchOptional(cs, interval, 1, "context");
    if (myGen !== APP.generation) return;
    if (gotC) {
      var cc = APS.closedOnly(gotC.candles, interval, nowMs());
      context[cs] = cc;
      contextPacks.push({ candles: cc, interval: interval, symbol: cs });
    }
  }
  if (steps[1]) steps[1].state = "on";
  if (progressHost) setSteps(progressHost, steps);
  setCore("computing", "контуры и проверка на истории");
  var options = {
    symbol: symbol,
    interval: interval,
    N: N,
    mode: mode,
    windows: plan.windows,
    modifiers: !!APP.store.get("modifiers"),
    settings: { symbol: symbol, mode: mode, modifiers: !!APP.store.get("modifiers"), hurst: !!APP.store.get("hurst") },
    htf: htf,
    context: context,
    contextPacks: contextPacks,
    dataQuality: dq,
    configCount: APP.store.get("configCount") || 1,
    bootstrapReps: 2000,
    stability: true,
    historyCompare: mode === "max5" || mode === "max10",
    spread: isNum(APP.store.get("spread")) ? Number(APP.store.get("spread")) : null,
    examReused: !!(APP.store.get("examViews") || {})[symbol + "|" + interval],
    source: "direct"
  };
  var run = await runAnalysisInWorker({ candles: closed.map(function (x) { return { t: x.t, o: x.o, h: x.h, l: x.l, c: x.c, v: isNum(x.v) ? x.v : null }; }), options: options });
  if (myGen !== APP.generation) return;
  if (!run.ok || !run.result || !run.result.ok) {
    setAnalyzeBusy(false);
    reasonScreen("worker", { message: (run.result && run.result.message) || run.error || "расчёт отклонён" });
    return;
  }
  var result = run.result;
  APP.lastResult = result;
  APP.lastAnalysisAt = Date.now();
  var views = Object.assign({}, APP.store.get("examViews") || {});
  var vkey = symbol + "|" + interval;
  views[vkey] = (views[vkey] || 0) + 1;
  APP.store.set("examViews", views);
  setAnalyzeBusy(false);
  setCore(result.dir > 0 ? "buy" : "sell", "расчёт завершён");
  renderResult(result, { closed: closed, report: res.report, plan: plan, serverNow: serverNow });
  await writeJournal(result, closed, res);
  scheduleEntry(closed[closed.length - 1], interval, result);
  announce((result.dir > 0 ? "Купить. " : "Продать. ") + "Согласие факторов " + result.agreementRounded + " процентов. Класс " + result.klass + ".");
}

/* ---------- Результат ---------- */
function renderResult(r, meta) {
  var host = $("resultHost");
  if (!host) return;
  clear(host);
  var card = mk("div", "result-card " + (r.dir > 0 ? "buy" : "sell"));
  var dir = mk("div", "result-dir");
  dir.appendChild(mk("span", null, r.dir > 0 ? "КУПИТЬ" : "ПРОДАТЬ"));
  dir.appendChild(mk("span", null, r.dir > 0 ? "▲" : "▼"));
  card.appendChild(dir);
  var sub = mk("div", "result-sub");
  var kl = mk("span", "klass");
  var crystal = mk("span", "klass-crystal", r.klass);
  crystal.setAttribute("data-k", r.klass);
  kl.appendChild(crystal);
  kl.appendChild(mk("span", null, "класс " + r.klass));
  sub.appendChild(kl);
  sub.appendChild(mk("span", null, r.symbol + " · " + TF_LABEL[r.interval] + " · N=" + r.N));
  var last = meta.closed[meta.closed.length - 1];
  sub.appendChild(mk("span", "mono", "закрытие " + fmtPriceShort(last.c, r.symbol) + " · " + fmtTime(last.t)));
  card.appendChild(sub);

  card.appendChild(mk("div", "agree-caption", "Согласие факторов"));
  var bar = mk("div", "agreement-bar");
  var fill = mk("div", "agreement-fill");
  fill.style.width = Math.max(0, Math.min(100, r.agreementRounded)) + "%";
  bar.appendChild(fill);
  card.appendChild(bar);
  var cap = mk("div", "agree-caption");
  cap.appendChild(mk("span", null, r.agreementRounded + "% · " + r.band + " · не вероятность"));
  cap.appendChild(mk("span", null, "E " + fmtNum(r.E, 3) + " · S " + fmtNum(r.S, 3)));
  card.appendChild(cap);

  var cal = mk("div", "calib-line");
  if (r.calibration && r.calibration.enabled && isNum(r.calibrated)) {
    cal.innerHTML =
      "Историческая частота похожих ситуаций: <b>≈ " + Math.round(r.calibrated * 100) + "%</b> (не прогноз и не гарантия).<br>Калибровка изотоническая, наблюдений: " + r.calibration.n + ".";
  } else {
    var w = r.exam && r.exam.wilson;
    cal.textContent =
      "Калибровка отключена (" + ((r.calibration && r.calibration.reason) || "мало наблюдений") + "). " +
      (w && isNum(w.low) ? "Историческая частота: " + pct(r.exam.rate) + ", интервал Уилсона " + pct(w.low) + "–" + pct(w.high) + "." : "Историческая частота недоступна.");
  }
  card.appendChild(cal);

  /* звезда консенсуса */
  var cone = mk("div", "cone");
  (r.contours || []).slice(0, 10).forEach(function (c) {
    var ray = mk("div", "cone-ray" + (c.score < 0 ? " neg" : "") + (c.weight ? "" : " shadow"));
    var barEl = mk("div", "bar");
    var span = mk("span");
    span.style.height = Math.max(2, Math.min(50, Math.abs(c.score || 0) * 50)) + "%";
    barEl.appendChild(span);
    ray.appendChild(barEl);
    ray.appendChild(mk("span", null, String(c.id)));
    ray.title = c.name + ": " + fmtNum(c.score, 2) + " · вес " + c.weight;
    ray.onclick = function () {
      showDetailsSheet(c.id);
    };
    cone.appendChild(ray);
  });
  card.appendChild(cone);

  /* лестница ТФ */
  var ladder = mk("div", "tf-ladder");
  ladder.appendChild(mk("div", "scale-caption", "Лестница таймфреймов"));
  var htfKeys = Object.keys(meta.plan ? {} : {});
  var ladderItems = [];
  ladderItems.push({ tf: r.interval, txt: "базовый" });
  (HTF_FOR[r.interval] || []).slice(0, 4).forEach(function (tf) {
    ladderItems.push({ tf: tf, txt: "старший" });
  });
  ladderItems.forEach(function (it) {
    var step = mk("div", "tf-step");
    step.appendChild(mk("span", "mono", TF_LABEL[it.tf]));
    step.appendChild(mk("span", null, it.tf === r.interval ? (r.dir > 0 ? "▲" : "▼") : "·"));
    step.appendChild(mk("span", "why", it.tf === r.interval ? "решение по закрытым свечам" : "учтён как контекст, если хватило истории"));
    ladder.appendChild(step);
  });
  card.appendChild(ladder);

  /* доводы */
  var reasons = mk("div", "reasons");
  ((r.reasons && r.reasons.pro) || []).forEach(function (x) {
    var row = mk("div", "reason-row for");
    row.appendChild(mk("span", "mark", "•"));
    row.appendChild(mk("span", null, x.name + ": " + x.text + " (" + fmtNum(x.value, 2) + ")"));
    reasons.appendChild(row);
  });
  ((r.reasons && r.reasons.con) || []).forEach(function (x) {
    var row = mk("div", "reason-row against");
    row.appendChild(mk("span", "mark", "•"));
    row.appendChild(mk("span", null, x.name + ": " + x.text + " (" + fmtNum(x.value, 2) + ")"));
    reasons.appendChild(row);
  });
  card.appendChild(reasons);

  /* паспорт сигнала */
  var pass = mk("div", "passport");
  var head = mk("div", "passport-head");
  head.appendChild(mk("strong", null, "Паспорт сигнала"));
  head.appendChild(mk("span", "mono", r.klass + " · " + r.stabilityRatio + "/1"));
  pass.appendChild(head);
  var verdict = mk("div", "passport-verdict",
    r.quality && r.quality.advantage
      ? "Есть ли на этой паре и ТФ подтверждённое преимущество: да, на закрытом экзамене."
      : "Есть ли на этой паре и ТФ подтверждённое преимущество: нет. Это не запрет направления, но статистика не подтверждена.");
  pass.appendChild(verdict);
  var body = mk("div", "passport-body");
  function addPass(k, v) {
    body.appendChild(mk("span", null, k));
    body.appendChild(mk("b", null, v));
  }
  addPass("устойчивость", r.stability ? r.stability.same + " из " + r.stability.total + " проверок" : "не считалась");
  addPass("индекс качества данных", String(r.dataQuality));
  addPass("эффективная выборка", String((r.exam && r.exam.nEff) || 0));
  addPass("интервал Уилсона", r.exam && r.exam.wilson && isNum(r.exam.wilson.low) ? pct(r.exam.wilson.low) + "–" + pct(r.exam.wilson.high) : "мало данных");
  addPass("точность экзамена", isNum(r.exam && r.exam.rate) ? pct(r.exam.rate) + " (Y=" + r.exam.n + ")" : "мало данных");
  addPass("лучшая базовая линия", r.baselines ? pct(r.baselines.best) + " (" + r.baselines.bestName + ")" : "—");
  addPass("охват истории", Math.round(r.coverageDays) + " дней");
  addPass("отягощено", r.exam && r.exam.reused ? "экзамен уже смотрели: повторно использованный" : "свежий экзамен");
  pass.appendChild(body);
  if (r.psi && r.psi.warn) pass.appendChild(mk("div", "warn-box", "PSI " + fmtNum(r.psi.value, 2) + " > 0.25: рынок изменился, доверие к историческим числам ниже."));
  if (r.spreadWarn) pass.appendChild(mk("div", "warn-box", "Издержки съедают большую часть движения: спред ≥ 25% медианного хода."));
  card.appendChild(pass);
  host.appendChild(card);

  /* быстрые кнопки */
  var row = mk("div", "key-actions");
  var detailsBtn = mk("button", "btn-ghost", "Детали");
  detailsBtn.type = "button";
  detailsBtn.onclick = function () {
    showDetailsSheet();
  };
  var journalBtn = mk("button", "btn-ghost", "Журнал");
  journalBtn.type = "button";
  journalBtn.onclick = function () {
    switchView("journal");
    renderJournal();
  };
  var againBtn = mk("button", "btn-ghost", "Обновить");
  againBtn.type = "button";
  againBtn.onclick = analyzeNow;
  row.appendChild(detailsBtn);
  row.appendChild(journalBtn);
  row.appendChild(againBtn);
  host.appendChild(row);
  if (APP.chart) APP.chart.setData(meta.closed, r);
}

function fmtPriceShort(x, symbol) {
  if (!isNum(x)) return "—";
  var digits = APS.inferDigits([x]);
  if (APS.isCryptoSymbol(symbol)) digits = Math.min(6, Math.max(2, digits));
  return APS.fmtPrice(x, digits);
}

/* ---------- Детали ---------- */
function showDetailsSheet(contourId) {
  var r = APP.lastResult;
  if (!r) {
    toast("Сначала выполните анализ");
    return;
  }
  var wrap = mk("div");
  var f = r.factors || {};
  var kv = mk("div", "kv");
  [
    ["Цена последней закрытой", fmtPriceShort(f.close, r.symbol)],
    ["RSI(14)", fmtNum(f.rsi, 2)],
    ["ADX(14)", fmtNum(f.adx, 2)],
    ["ATR(14)", fmtNum(f.atr, 6)],
    ["MACD / сигнал / гист", fmtNum(f.macd, 5) + " / " + fmtNum(f.macdSignal, 5) + " / " + fmtNum(f.macdHist, 5)],
    ["EMA 9/21/50", fmtNum(f.ema9, 5) + " / " + fmtNum(f.ema21, 5) + " / " + fmtNum(f.ema50, 5)],
    ["Bollinger", fmtNum(f.bbLower, 5) + " … " + fmtNum(f.bbUpper, 5)],
    ["R² регрессии", fmtNum(f.r2, 3)],
    ["Hurst (эксперим.)", fmtNum(f.hurst, 3)],
    ["KAMA", fmtNum(f.kama, 5)],
    ["Vortex +/−", fmtNum(f.vortexPlus, 3) + " / " + fmtNum(f.vortexMinus, 3)],
    ["Режим", String(r.regime || "—")],
    ["Хеш результата", r.hash],
    ["Версия", r.version + " · модель " + r.modelVersion],
    ["Манифест данных", r.manifest ? r.manifest.hash : "—"],
    ["Свечей в ряду", String(r.candles)],
    ["Охват", Math.round(r.coverageDays) + " дней"],
    ["Часы", APP.clock ? Math.round(APP.clock.offset / 1000) + " с" : "—"]
  ].forEach(function (row) {
    kv.appendChild(mk("span", null, row[0]));
    kv.appendChild(mk("b", null, row[1]));
  });
  wrap.appendChild(kv);

  var table = mk("table", "table");
  var thead = mk("thead");
  var hr = mk("tr");
  ["контур", "вес", "вклад", "доказал"].forEach(function (h) {
    hr.appendChild(mk("th", null, h));
  });
  thead.appendChild(hr);
  table.appendChild(thead);
  var tbody = mk("tbody");
  (r.contours || []).forEach(function (c) {
    var tr = mk("tr");
    if (contourId === c.id) tr.style.outline = "1px solid var(--accent)";
    tr.appendChild(mk("td", null, c.id + ". " + c.name));
    tr.appendChild(mk("td", "mono", String(c.weight)));
    tr.appendChild(mk("td", "mono", fmtNum(c.contribution, 3)));
    tr.appendChild(mk("td", null, c.proved ? "да" : "нет, в тени (" + c.reason + ")"));
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  wrap.appendChild(table);

  var wtable = mk("table", "table");
  var wh = mk("tr");
  ["окно", "свечей", "точность", "веса"].forEach(function (h) {
    wh.appendChild(mk("th", null, h));
  });
  wtable.appendChild(wh);
  (r.windows || []).forEach(function (w) {
    var tr = mk("tr");
    tr.appendChild(mk("td", null, String(w.k) + (w.warmup ? " (разогрев)" : "")));
    tr.appendChild(mk("td", "mono", String(w.n)));
    tr.appendChild(mk("td", "mono", w.warmup ? "—" : pct(w.rate)));
    tr.appendChild(mk("td", "mono", (w.alpha || []).map(function (a) { return a.toFixed(1); }).join(" ")));
    wtable.appendChild(tr);
  });
  wrap.appendChild(wtable);

  var boot = r.bootstrap;
  if (boot) {
    wrap.appendChild(mk("p", "hint", "Блочный bootstrap, " + boot.samples + " ресэмплов: 5-й и 95-й перцентили " + pct(boot.p05) + "–" + pct(boot.p95) + ". Это разброс при той же частоте, не границы будущего."));
  }
  if (r.history) {
    wrap.appendChild(mk("p", "hint", "Сравнение длины истории: " + (r.history.note || "—")));
  }
  if (r.ablation && r.ablation.length) {
    var ab = mk("table", "table");
    var abh = mk("tr");
    ["улучшение", "с ним", "без него", "решение"].forEach(function (h) {
      abh.appendChild(mk("th", null, h));
    });
    ab.appendChild(abh);
    r.ablation.forEach(function (x) {
      var tr = mk("tr");
      tr.appendChild(mk("td", null, x.name));
      tr.appendChild(mk("td", "mono", pct(x.withIt)));
      tr.appendChild(mk("td", "mono", pct(x.without)));
      tr.appendChild(mk("td", null, x.decision + " — " + x.reason));
      ab.appendChild(tr);
    });
    wrap.appendChild(ab);
  }
  if (APP.pool) {
    var routes = mk("div", "kv");
    APP.pool.state.spendLog.slice(-10).forEach(function (s) {
      routes.appendChild(mk("span", null, s.key + " · " + s.task));
      routes.appendChild(mk("b", null, s.cost + " кр."));
    });
    wrap.appendChild(routes);
  }
  return openSheet("Детали расчёта", wrap);
}

function methodSheet() {
  var wrap = mk("div");
  [
    ["Что считается", "Решение принимается только по закрытым свечам Twelve Data. Формирующаяся свеча, цена WS и /price в расчёт не входят."],
    ["Согласие факторов", "50 + 50·|E|. Это мера согласия контуров, а не вероятность выигрыша."],
    ["Историческая частота", "Доля успешных исходов похожих ситуаций на закрытом экзамене. Не прогноз и не гарантия."],
    ["Класс A/B/C", "A — данные полные, контуры с весом согласны, выборка ≥ 100, нижняя граница Уилсона выше 50% с поправкой Бонферрони. C — преимущество не подтверждено; направление при этом остаётся."],
    ["Проверка на истории", "Первые 80% — разработка, последние 20% — закрытый экзамен. Внутри разработки расширяющиеся walk-forward окна, первые 3 — разогрев. Embargo ≥ горизонта."],
    ["Улучшения", "Каждое усиление проверяется «с ним / без него». Помогло только на подборе — считается ошибкой и остаётся выключенным."],
    ["Ключи", "Ключ нужен только чтобы отправить запрос. Выбор ключа не влияет на расчёт и хеш."],
    ["Чего здесь нет", "OTC-пар, гарантий, «точности ×5» и «×10». ×N — это объём данных и проверок."]
  ].forEach(function (row) {
    var card = mk("div", "card");
    card.appendChild(mk("h3", null, row[0]));
    card.appendChild(mk("p", "hint", row[1]));
    wrap.appendChild(card);
  });
  return openSheet("Методика", wrap);
}

function aboutSheet() {
  var wrap = mk("div");
  wrap.appendChild(mk("p", "hint", "Версия " + APS.version + ". Один файл, без сервера. Внешние зависимости: Lightweight Charts 4.1.3 (если доступен) и Google Fonts; без них работает встроенный график на Canvas."));
  wrap.appendChild(mk("p", "hint", "Не гарантия результата. Котировки могут отличаться от брокерских, OTC-пар здесь нет."));
  wrap.appendChild(mk("p", "hint", "Не проверено без ваших ключей: реальные ответы API, WS, заголовки кредитов, выравнивание 4h и 1day у Forex, глубина доступной истории, общий или раздельный лимит ключей, поведение на iOS, фактический дневной лимит."));
  return openSheet("О приложении", wrap);
}

/* ---------- Таймер входа ---------- */
function scheduleEntry(lastClosed, interval, result) {
  stopTimer();
  var I = interval === "1month" ? 31 * 86400000 : (APS.INTERVALS[interval] || 60) * 1000;
  var target = lastClosed.t + I;
  while (target - nowMs() < 10000) target += I;
  APP.timer = {
    target: target,
    interval: interval,
    result: result,
    closed: lastClosed,
    phase: "countdown",
    confirmAt: target + 2500,
    secondAt: target + 9000,
    enterUntil: 0
  };
  var bar = $("timerBar");
  if (bar) bar.hidden = false;
  tickTimer();
}
function stopTimer() {
  if (APP.timer && APP.timer.handle) clearInterval(APP.timer.handle);
  APP.timer = null;
  var bar = $("timerBar");
  if (bar) bar.hidden = true;
}
function tickTimer() {
  if (!APP.timer) return;
  if (APP.timer.handle) clearInterval(APP.timer.handle);
  APP.timer.handle = setInterval(function () {
    var t = APP.timer;
    if (!t) return;
    var now = nowMs();
    var left = t.target - now;
    var arc = $("timerArc");
    var secs = $("timerSecs");
    var I = (APS.INTERVALS[t.interval] || 60) * 1000;
    if (t.phase === "countdown") {
      var frac = Math.max(0, Math.min(1, left / I));
      if (arc) arc.style.strokeDashoffset = String(119.4 * (1 - frac));
      if (secs) secs.textContent = String(Math.max(0, Math.ceil(left / 1000)));
      var title = $("timerTitle");
      var sub = $("timerSub");
      if (title) title.textContent = left > 0 ? "Вход через " + Math.max(0, Math.ceil(left / 1000)) + " с" : "Открытие свечи";
      if (sub) sub.textContent = "в " + fmtTime(t.target) + " · вход по открытию следующей свечи";
      var enterBtn = $("btnEnterNow");
      if (enterBtn) enterBtn.hidden = true;
      if (left <= 0) {
        t.phase = "confirming";
        confirmEntry();
      }
    } else if (t.phase === "enter") {
      var leftEnter = t.enterUntil - now;
      if (arc) arc.style.strokeDashoffset = String(119.4 * (1 - Math.max(0, leftEnter / 5000)));
      if (secs) secs.textContent = String(Math.max(0, Math.ceil(leftEnter / 1000)));
      if (leftEnter <= 0) {
        stopTimer();
        setCore(APP.lastResult && APP.lastResult.dir > 0 ? "buy" : "sell", "окно входа закрыто");
        toast("Окно входа закрыто. Следующий вход — на следующей свече.");
      }
    }
  }, 250);
  var hide = $("btnTimerCancel");
  if (hide) hide.onclick = stopTimer;
}

async function confirmEntry() {
  var t = APP.timer;
  if (!t) return;
  var title = $("timerTitle");
  var sub = $("timerSub");
  if (title) title.textContent = "Подтверждение…";
  if (sub) sub.textContent = "пересчёт по закрывшейся свече";
  setCore("computing", "подтверждение на открытии");
  var symbol = APP.store.get("symbol");
  var interval = APP.store.get("interval");
  var res = await APP.client.loadSeries({ symbol: symbol, interval: interval, pages: 1, priority: 1, role: "guard", force: true });
  if (!APP.timer || APP.timer !== t) return;
  if (!res || !res.ok) {
    if (sub) sub.textContent = "нет данных для подтверждения: сигнал остаётся предварительным";
    showEnterNow(null);
    return;
  }
  var closed = APS.closedOnly(res.candles, interval, nowMs());
  var fresh = APS.freshnessInfo(closed, interval, nowMs(), symbol);
  var run = await runAnalysisInWorker({
    candles: closed.map(function (x) { return { t: x.t, o: x.o, h: x.h, l: x.l, c: x.c, v: isNum(x.v) ? x.v : null }; }),
    options: {
      symbol: symbol,
      interval: interval,
      N: APP.store.get("horizon") || 1,
      mode: APP.store.get("mode"),
      windows: dataPlan(APP.store.get("mode"), symbol, interval).windows,
      modifiers: !!APP.store.get("modifiers"),
      settings: { symbol: symbol, mode: APP.store.get("mode"), modifiers: !!APP.store.get("modifiers") },
      dataQuality: APP.lastResult ? APP.lastResult.dataQuality : 100,
      bootstrapReps: 2000,
      stability: true
    }
  });
  if (!APP.timer || APP.timer !== t) return;
  if (!run.ok || !run.result || !run.result.ok) {
    if (sub) sub.textContent = "подтверждение не удалось: сигнал предварительный";
    return;
  }
  var fresh2 = run.result;
  var same = t.result && fresh2.dir === t.result.dir;
  APP.lastResult = fresh2;
  if (same) {
    if (title) title.textContent = "Подтверждено";
    if (sub) sub.textContent = "направление совпало после закрытия свечи";
    toast("Подтверждено: направление совпало");
  } else {
    if (title) title.textContent = "Направление изменилось на " + (fresh2.dir > 0 ? "КУПИТЬ" : "ПРОДАТЬ");
    if (sub) sub.textContent = "пересчёт по закрытой свече изменил решение";
    toast("Направление изменилось");
  }
  if (fresh && fresh.fresh) showEnterNow(fresh2);
  else if (sub) sub.textContent = "данные несвежие: «ВХОД СЕЙЧАС» не показывается";
  renderResult(fresh2, { closed: closed, report: res.report, plan: dataPlan(APP.store.get("mode"), symbol, interval), serverNow: nowMs() });
}

function showEnterNow(result) {
  var t = APP.timer;
  if (!t) return;
  t.phase = "enter";
  t.enterUntil = nowMs() + 5000;
  var btn = $("btnEnterNow");
  if (btn) {
    btn.hidden = false;
    btn.onclick = function () {
      toast("Вход отмечен в журнале как подтверждённый");
      markJournalConfirmed(result);
      stopTimer();
    };
  }
  try {
    if (APP.store.get("sound")) beepEnter();
    if (APP.store.get("haptics") && navigator.vibrate) navigator.vibrate([40, 60, 120]);
  } catch (e) {
    /* пусто */
  }
  setCore(result && result.dir < 0 ? "sell" : "buy", "окно входа 5 с");
  if (typeof duckMusic === "function") duckMusic();
}

function beepEnter() {
  try {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!APP.audio) APP.audio = new Ctx();
    var ctx = APP.audio;
    if (ctx.state === "suspended") ctx.resume();
    [440, 660].forEach(function (freq, i) {
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = freq;
      g.gain.value = 0.0001;
      o.connect(g);
      g.connect(ctx.destination);
      var t0 = ctx.currentTime + i * 0.14;
      g.gain.exponentialRampToValueAtTime(0.12, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      o.start(t0);
      o.stop(t0 + 0.24);
    });
  } catch (e) {
    /* звук не обязателен */
  }
}

/* ---------- Журнал ---------- */
function journalKey(row) {
  return row.symbol + "|" + row.interval + "|" + row.at;
}
async function writeJournal(result, closed, res) {
  var db = await openMainDb();
  if (!db) return;
  var row = {
    key: journalKey({ symbol: result.symbol, interval: result.interval, at: Date.now() }),
    at: Date.now(),
    symbol: result.symbol,
    interval: result.interval,
    dir: result.dir,
    agreement: result.agreementRounded,
    band: result.band,
    klass: result.klass,
    N: result.N,
    price: closed[closed.length - 1].c,
    entryPrice: null,
    status: "предварительный",
    version: result.version,
    mode: APP.store.get("mode"),
    hash: result.hash,
    manifest: result.manifest ? result.manifest.hash : "",
    modelVersion: result.modelVersion,
    contours: (result.contours || []).map(function (c) {
      return { id: c.id, score: c.score, weight: c.weight };
    }),
    outcomeIndex: closed.length - 1,
    lastOpen: closed[closed.length - 1].t,
    verified: false
  };
  try {
    await dbPut(db, "journal", row.key, row);
  } catch (e) {
    /* журнал не критичен для сигнала */
  }
  renderJournal();
}

async function markJournalConfirmed(result) {
  var db = await openMainDb();
  if (!db) return;
  var rows = await dbAll(db, "journal");
  var last = rows.sort(function (a, b) { return b.at - a.at; })[0];
  if (!last) return;
  last.status = "подтверждён";
  last.confirmedAt = Date.now();
  if (result) last.confirmedDir = result.dir;
  await dbPut(db, "journal", last.key, last);
  renderJournal();
}

async function verifyJournal() {
  var db = await openMainDb();
  if (!db || !APP.client) return;
  var rows = await dbAll(db, "journal");
  var pending = rows.filter(function (r) {
    return !r.verified && r.N;
  });
  var groups = {};
  pending.forEach(function (r) {
    var k = r.symbol + "|" + r.interval;
    (groups[k] = groups[k] || []).push(r);
  });
  var keys = Object.keys(groups).slice(0, 6);
  for (var i = 0; i < keys.length; i++) {
    var parts = keys[i].split("|");
    var got = await APP.client.loadSeries({ symbol: parts[0], interval: parts[1], pages: 1, priority: 2, role: null });
    if (!got || !got.ok) continue;
    var candles = got.candles;
    var list = groups[keys[i]];
    for (var j = 0; j < list.length; j++) {
      var r = list[j];
      var idx = -1;
      for (var c = 0; c < candles.length; c++) {
        if (candles[c].t === r.lastOpen) {
          idx = c;
          break;
        }
      }
      if (idx < 0 || idx + 1 + r.N >= candles.length) continue;
      var entry = candles[idx + 1].o;
      var exit = candles[idx + r.N].c;
      var win = r.dir > 0 ? exit > entry : exit < entry;
      r.entryPrice = entry;
      r.exitPrice = exit;
      r.verified = true;
      r.status = win ? "✅" : "❌";
      r.verifiedAt = Date.now();
      await dbPut(db, "journal", r.key, r);
    }
  }
  renderJournal();
}

async function renderJournal() {
  var list = $("journalList");
  var stats = $("journalStats");
  var empty = $("journalEmpty");
  if (!list || !stats) return;
  var db = await openMainDb();
  var rows = db ? await dbAll(db, "journal") : [];
  rows.sort(function (a, b) { return b.at - a.at; });
  clear(list);
  if (empty) empty.hidden = rows.length > 0;
  if (!rows.length) {
    stats.textContent = "Пока нет записей.";
    return;
  }
  var done = rows.filter(function (r) {
    return r.status === "✅" || r.status === "❌";
  });
  var wins = done.filter(function (r) {
    return r.status === "✅";
  }).length;
  var w = APS.wilsonInterval(wins, done.length);
  var parts = [];
  parts.push("Проверено " + done.length + " из " + rows.length + (done.length ? " · точность " + pct(done.length ? wins / done.length : NaN) : ""));
  if (done.length >= 30 && isNum(w.low)) parts.push("95% Уилсон " + pct(w.low) + "–" + pct(w.high) + " (интервал оптимистичен из-за перекрытия сигналов)");
  else if (done.length) parts.push("мало данных (нужно 30)");
  parts.push("Живая статистика отдельно от исторической.");
  stats.textContent = parts.join(" · ");
  rows.slice(0, 80).forEach(function (r) {
    var row = mk("div", "journal-row");
    var top = mk("div", "top");
    var left = mk("span", "mono", r.symbol + " · " + TF_LABEL[r.interval] + " · " + fmtTime(r.at));
    var badge = mk("span", "badge " + (r.dir > 0 ? "buy" : "sell"), r.dir > 0 ? "КУПИТЬ" : "ПРОДАТЬ");
    top.appendChild(left);
    top.appendChild(badge);
    row.appendChild(top);
    var bottom = mk("div", "bottom");
    bottom.appendChild(mk("span", null, "согласие " + r.agreement + "% · класс " + r.klass));
    bottom.appendChild(mk("span", null, "статус: " + r.status));
    bottom.appendChild(mk("span", null, "N=" + r.N + " · " + r.mode));
    if (isNum(r.entryPrice)) bottom.appendChild(mk("span", "mono", "вход " + fmtPriceShort(r.entryPrice, r.symbol) + " → " + fmtPriceShort(r.exitPrice, r.symbol)));
    bottom.appendChild(mk("span", "mono", r.hash));
    row.appendChild(bottom);
    list.appendChild(row);
  });
}

function journalCsv() {
  openMainDb().then(async function (db) {
    var rows = db ? await dbAll(db, "journal") : [];
    if (!rows.length) {
      toast("Журнал пуст");
      return;
    }
    var head = ["время UTC", "пара", "ТФ", "направление", "согласие", "полоса", "класс", "N", "статус", "цена анализа", "цена входа", "хеш", "версия", "режим"];
    var lines = [head.map(APS.csvCell).join(",")];
    rows.forEach(function (r) {
      lines.push(
        [
          new Date(r.at).toISOString(),
          r.symbol,
          r.interval,
          r.dir > 0 ? "КУПИТЬ" : "ПРОДАТЬ",
          r.agreement,
          r.band,
          r.klass,
          r.N,
          r.status,
          r.price,
          r.entryPrice,
          r.hash,
          r.version,
          r.mode
        ]
          .map(APS.csvCell)
          .join(",")
      );
    });
    var blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "journal.csv";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      a.remove();
    }, 500);
    toast("CSV готов: " + rows.length + " строк");
  });
}

async function clearJournal() {
  if (!window.confirm("Очистить журнал? Сначала лучше сделать экспорт CSV.")) return;
  var db = await openMainDb();
  if (!db) return;
  await dbClear(db, "journal");
  renderJournal();
  toast("Журнал очищен");
}

/* ---------- Сканер ---------- */
function scannerLimit() {
  var keys = APP.store.keyList().length;
  return keys >= 4 ? 24 : keys === 3 ? 18 : keys === 2 ? 12 : 8;
}
async function runScanner() {
  if (APP.scannerRun) {
    APP.scannerRun.cancel = true;
    APP.scannerRun = null;
    toast("Сканер остановлен");
    return;
  }
  var symbol = APP.store.get("symbol");
  var interval = APP.store.get("interval");
  var favorites = (APP.store.get("favorites") || []).slice();
  var max = scannerLimit();
  var pairs = favorites.filter(function (p) {
    return p !== symbol;
  }).slice(0, max - 1);
  pairs.unshift(symbol);
  var info = $("scannerInfo");
  var cost = pairs.length;
  if (!window.confirm("Сканер: " + pairs.length + " пар по очереди, до " + cost + " кредитов, остаток будет показан после. Запустить?")) return;
  APP.scannerRun = { cancel: false };
  var results = [];
  var list = $("scannerList");
  if (list) clear(list);
  for (var i = 0; i < pairs.length; i++) {
    if (!APP.scannerRun || APP.scannerRun.cancel) break;
    var p = pairs[i];
    if (info) info.textContent = "Сканер: " + (i + 1) + " из " + pairs.length + " · " + p;
    var got = await APP.client.loadSeries({ symbol: p, interval: interval, pages: 1, priority: 4, role: null });
    if (!got || !got.ok) continue;
    var closed = APS.closedOnly(got.candles, interval, nowMs());
    if (closed.length < 120) continue;
    var run = await runAnalysisInWorker({
      candles: closed.map(function (x) { return { t: x.t, o: x.o, h: x.h, l: x.l, c: x.c, v: isNum(x.v) ? x.v : null }; }),
      options: {
        symbol: p,
        interval: interval,
        N: APP.store.get("horizon") || 1,
        mode: "standard",
        windows: 5,
        modifiers: false,
        settings: { symbol: p, mode: "standard", modifiers: false },
        bootstrapReps: 200,
        stability: false
      }
    });
    if (!run.ok || !run.result || !run.result.ok) continue;
    results.push({ symbol: p, dir: run.result.dir, agreement: run.result.agreementRounded, klass: run.result.klass, exam: run.result.exam });
  }
  results.sort(function (a, b) {
    return b.agreement - a.agreement;
  });
  APP.scannerRun = null;
  if (list) {
    clear(list);
    results.forEach(function (r) {
      var row = mk("div", "scanner-row");
      row.appendChild(mk("span", "mono", r.symbol));
      row.appendChild(mk("span", "badge " + (r.dir > 0 ? "buy" : "sell"), (r.dir > 0 ? "▲ " : "▼ ") + r.agreement + "%"));
      row.appendChild(mk("span", "mono", r.klass + (r.exam && isNum(r.exam.rate) ? " · " + pct(r.exam.rate) : "")));
      row.onclick = function () {
        APP.store.set("symbol", r.symbol);
        renderPair();
        switchView("analysis");
        analyzeNow();
      };
      list.appendChild(row);
    });
  }
  if (info) info.textContent = "Сканер завершён: " + results.length + " пар. Тап по строке — полный анализ пары.";
}

/* ---------- Инициализация раздела ---------- */
function initAnalysisUI() {
  renderPair();
  renderModeChips();
  renderCost();
  var analyzeBtn = $("btnAnalyze");
  if (analyzeBtn) analyzeBtn.onclick = analyzeNow;
  var modeHost = $("modeChips");
  if (modeHost) {
    Array.prototype.forEach.call(modeHost.children, function (b) {
      b.onclick = function () {
        var m = b.getAttribute("data-mode");
        var need = MODE_INFO[m] ? MODE_INFO[m].needKeys : 1;
        var keys = APP.store.keyList().length;
        if (keys < need) {
          toast("Этот режим требует минимум " + need + " ключ(а). Ключи добавляют данные, не точность.");
          return;
        }
        APP.store.set("mode", m);
        renderModeChips();
        renderCost();
        tapFeedback();
      };
    });
  }
  var pairBtn = $("btnPairPick");
  if (pairBtn) pairBtn.onclick = pairSheet;
  var pairSheetBtn = $("btnPairSheet");
  if (pairSheetBtn) pairSheetBtn.onclick = pairSheet;
  var favBtn = $("btnFav");
  if (favBtn) {
    favBtn.onclick = function () {
      var symbol = APP.store.get("symbol");
      var cur = (APP.store.get("favorites") || []).slice();
      var i = cur.indexOf(symbol);
      if (i >= 0) cur.splice(i, 1);
      else cur.push(symbol);
      APP.store.set("favorites", cur);
      renderPair();
      toast(i >= 0 ? "Убрано из избранного" : "В избранном");
    };
  }
  var jc = $("btnJournalCsv");
  if (jc) jc.onclick = journalCsv;
  var jcl = $("btnJournalClear");
  if (jcl) jcl.onclick = clearJournal;
  var sc = $("btnScanner");
  if (sc) sc.onclick = runScanner;
  renderJournal();
  setInterval(function () {
    if (APP.view !== "analysis") return;
    renderCost();
    var rings = $("keyRings");
    if (!rings || !APP.pool) return;
    clear(rings);
    APP.pool.snapshot(nowMs()).slice(0, 4).forEach(function (k) {
      var box = mk("div", "key-ring");
      var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "ring-svg");
      svg.setAttribute("viewBox", "0 0 36 36");
      var bg = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      bg.setAttribute("class", "bg");
      bg.setAttribute("cx", "18");
      bg.setAttribute("cy", "18");
      bg.setAttribute("r", "15");
      var fg = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      fg.setAttribute("class", "fg");
      fg.setAttribute("cx", "18");
      fg.setAttribute("cy", "18");
      fg.setAttribute("r", "15");
      fg.setAttribute("stroke", k.id === "A" ? "var(--kA)" : k.id === "B" ? "var(--kB)" : k.id === "C" ? "var(--kC)" : "var(--kD)");
      var frac = Math.max(0, Math.min(1, k.windowUsed / Math.max(1, k.cap)));
      var circ = 2 * Math.PI * 15;
      fg.setAttribute("stroke-dasharray", String(circ));
      fg.setAttribute("stroke-dashoffset", String(circ * (1 - frac)));
      svg.appendChild(bg);
      svg.appendChild(fg);
      box.appendChild(svg);
      box.appendChild(mk("span", "ring-label", k.id + " " + k.windowUsed + "/" + k.cap));
      box.appendChild(mk("span", null, k.usedToday + "/" + k.dailyLimit));
      rings.appendChild(box);
    });
    var limitLine = $("limitLine");
    if (limitLine) {
      var snap = APP.pool.snapshot(nowMs());
      var total = snap.reduce(function (s, k) { return s + k.usedToday; }, 0);
      var maxDay = snap.reduce(function (s, k) { return s + k.dailyLimit; }, 0);
      limitLine.textContent = "Сегодня: " + snap.map(function (k) { return k.id + " " + k.usedToday + "/" + k.dailyLimit; }).join(" · ") + " · всего " + total + "/" + maxDay;
    }
  }, 1500);
  setInterval(function () {
    verifyJournal();
  }, 60000);
  if (!APP.store.keyList().length) {
    reasonScreen("no_keys");
  }
}

/* Отладочный доступ для встроенной самопроверки в «Диагностике» и для ручного QA.
   Развлечения к нему не обращаются: у них свои хранилища и PRNG. */
if (typeof globalThis !== "undefined") {
  globalThis.APS_UI = {
    app: APP,
    renderResult: renderResult,
    reasonScreen: reasonScreen,
    keysSheet: keysSheet,
    settingsSheet: settingsSheet,
    themeSheet: themeSheet,
    diagnosticsSheet: diagnosticsSheet,
    analyzeNow: analyzeNow,
    renderJournal: renderJournal
  };
}
