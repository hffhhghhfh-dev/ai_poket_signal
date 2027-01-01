/* ==== MODULE: ui app ==== */
/* Каркас: навигация, шторки, настройки, ключи, темы, диагностика, Worker.
   Ничего не считает сам: расчёты в Worker или в ядре, данные — в u05_analysis. */
var APP = {
  store: null,
  theme: null,
  core: null,
  client: null,
  pool: null,
  clock: null,
  els: {},
  sheetStack: [],
  worker: null,
  workerBroken: false,
  generation: 0,
  lastResult: null,
  lastCandles: [],
  lastReport: null,
  lastDataInfo: null,
  lastAnalysisAt: 0,
  scannerRun: null,
  prices: {},
  timer: null,
  busy: false,
  view: "analysis",
  scrollMemo: {},
  toastTimer: null
};

function $(id) {
  return document.getElementById(id);
}
function mk(tag, cls, text) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = String(text);
  return e;
}
function clear(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}
function toast(msg, ms) {
  var t = $("toast");
  if (!t) return;
  t.textContent = String(msg);
  t.classList.add("show");
  if (APP.toastTimer) clearTimeout(APP.toastTimer);
  APP.toastTimer = setTimeout(function () {
    t.classList.remove("show");
  }, ms || 2600);
}
function announce(msg) {
  var live = $("live");
  if (!live) return;
  live.textContent = "";
  setTimeout(function () {
    live.textContent = String(msg);
  }, 30);
}
function nowMs() {
  return APP.clock ? APP.clock.serverNow() : Date.now();
}
function fmtTime(ms, offsetMin) {
  var off = isNum(offsetMin) ? offsetMin : (APP.store ? APP.store.get("tzOffsetMin") : 300);
  return APS.formatOffset(ms, off);
}
function fmtNum(x, digits) {
  if (!isNum(x)) return "—";
  return Number(x).toFixed(digits == null ? 2 : digits);
}
function pct(x, digits) {
  if (!isNum(x)) return "—";
  return (x * 100).toFixed(digits == null ? 1 : digits) + "%";
}
function tapFeedback() {
  if (!APP.store || !APP.store.get("haptics")) return;
  try {
    if (navigator.vibrate) navigator.vibrate(8);
  } catch (e) {
    /* пусто */
  }
}

/* ---------- Шторки ---------- */
function openSheet(title, bodyNode, opts) {
  var host = $("sheets");
  if (!host) return;
  var sheet = mk("div", "sheet");
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  var head = mk("div", "sheet-head");
  var h = mk("h2", null, title);
  var close = mk("button", "sheet-close", "✕");
  close.type = "button";
  close.setAttribute("aria-label", "Закрыть");
  close.onclick = closeSheet;
  head.appendChild(h);
  head.appendChild(close);
  var body = mk("div", "sheet-body");
  if (bodyNode) body.appendChild(bodyNode);
  sheet.appendChild(mk("div", "sheet-grab"));
  sheet.appendChild(head);
  sheet.appendChild(body);
  var backdrop = host.querySelector(".sheet-backdrop");
  if (!backdrop) {
    backdrop = mk("div", "sheet-backdrop");
    backdrop.onclick = closeSheet;
    host.appendChild(backdrop);
  }
  clear(host.querySelectorAll(".sheet").length ? host : host);
  host.appendChild(backdrop);
  host.appendChild(sheet);
  host.classList.add("open");
  APP.sheetStack.push(sheet);
  /* свайп вниз закрывает */
  var startY = 0;
  var moved = 0;
  sheet.addEventListener("touchstart", function (ev) {
    if (ev.touches.length !== 1) return;
    startY = ev.touches[0].clientY;
    moved = 0;
    sheet.style.transition = "none";
  }, { passive: true });
  sheet.addEventListener("touchmove", function (ev) {
    if (!startY) return;
    moved = ev.touches[0].clientY - startY;
    if (moved > 0 && sheet.scrollTop <= 0) {
      sheet.style.transform = "translateY(" + moved + "px)";
    }
  }, { passive: true });
  sheet.addEventListener("touchend", function () {
    sheet.style.transition = "";
    sheet.style.transform = "";
    if (moved > 90) closeSheet();
    startY = 0;
  });
  if (opts && opts.onOpen) opts.onOpen(body, sheet);
  return body;
}
function closeSheet() {
  var host = $("sheets");
  if (!host) return;
  host.classList.remove("open");
  var sheet = host.querySelector(".sheet");
  if (sheet) {
    sheet.style.transform = "translateY(102%)";
    setTimeout(function () {
      if (sheet.parentNode) sheet.parentNode.removeChild(sheet);
    }, 320);
  }
  APP.sheetStack = [];
}

/* ---------- Навигация ---------- */
function switchView(name) {
  if (!name) return;
  if (APP.view === name) return;
  APP.scrollMemo[APP.view] = window.scrollY || 0;
  APP.view = name;
  var views = document.querySelectorAll(".view");
  for (var i = 0; i < views.length; i++) {
    views[i].hidden = views[i].getAttribute("data-view") !== name;
  }
  var tabs = document.querySelectorAll(".tab");
  for (var j = 0; j < tabs.length; j++) {
    tabs[j].classList.toggle("on", tabs[j].getAttribute("data-tab") === name);
  }
  try {
    window.scrollTo({ top: APP.scrollMemo[name] || 0, behavior: "smooth" });
  } catch (e) {
    window.scrollTo(0, APP.scrollMemo[name] || 0);
  }
  document.dispatchEvent(new CustomEvent("aps:view", { detail: { view: name } }));
}

/* ---------- Тема ---------- */
function setTheme(id) {
  var t = applyTheme(id);
  APP.theme = t;
  APP.store.set("themeId", id, "theme");
  if (APP.core) APP.core.setTheme(id);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", t.bg);
}

function themeSheet() {
  var wrap = mk("div");
  var search = mk("input");
  search.type = "search";
  search.placeholder = "Поиск темы";
  search.className = "search-input";
  var searchBox = mk("div", "search");
  searchBox.appendChild(search);
  wrap.appendChild(searchBox);
  var filters = mk("div", "seg");
  ["все", "тёмные", "светлые", "спокойные", "яркие"].forEach(function (f, i) {
    var b = mk("button", i === 0 ? "on" : "", f);
    b.type = "button";
    b.onclick = function () {
      Array.prototype.forEach.call(filters.children, function (c) {
        c.classList.remove("on");
      });
      b.classList.add("on");
      render(filter);
    };
    var filter = f;
    filters.appendChild(b);
  });
  wrap.appendChild(filters);
  var grid = mk("div", "theme-grid");
  wrap.appendChild(grid);
  function render(filter) {
    clear(grid);
    THEMES.filter(function (t) {
      var q = search.value.trim().toLowerCase();
      if (q && t.name.toLowerCase().indexOf(q) < 0) return false;
      if (filter === "тёмные") return !t.light;
      if (filter === "светлые") return t.light;
      if (filter === "спокойные") return t.mood.indexOf("calm") >= 0;
      if (filter === "яркие") return t.mood.indexOf("bright") >= 0;
      return true;
    }).forEach(function (t) {
      var tile = mk("button", "theme-tile" + (APP.store.get("themeId") === t.id ? " on" : ""));
      tile.type = "button";
      tile.innerHTML = themeSwatch(t);
      tile.appendChild(mk("span", null, t.name));
      tile.onclick = function () {
        setTheme(t.id);
        tapFeedback();
        Array.prototype.forEach.call(grid.children, function (c) {
          c.classList.remove("on");
        });
        tile.classList.add("on");
        toast("Тема: " + t.name);
      };
      grid.appendChild(tile);
    });
  }
  search.oninput = function () {
    render("все");
  };
  render("все");
  return openSheet("Темы — 25", wrap);
}

/* ---------- Ключи ---------- */
function keyStatusText(entry) {
  if (!entry) return "не проверен";
  if (entry.health === "invalid") return "неверный";
  if (entry.health === "banned_day") return "лимит на сегодня исчерпан";
  if (entry.health === "degraded") return "ограничен после 429";
  if (entry.health === "ok" || entry.health === "unknown") return "активен";
  if (entry.health === "empty") return "не задан";
  return String(entry.health);
}

function buildPool() {
  var list = APP.store.keyList().map(function (k) {
    return { id: k.id, secret: k.secret, role: k.role };
  });
  if (!list.length) return null;
  var daily = APP.store.get("dailyLimit") || 800;
  var reserve = APP.store.get("reserve");
  if (!isNum(reserve)) reserve = 25;
  return APS.createKeyPool({ keys: list, dailyLimit: daily, reserve: reserve });
}

function refreshClient() {
  APP.pool = buildPool();
  APP.clock = APS.createServerClock({ now: function () { return Date.now(); } });
  APP.client = APS.createTwelveClient({
    pool: APP.pool,
    clock: APP.clock,
    onDiag: function (row) {
      if (APP.diagLog) {
        APP.diagLog.push(row);
        if (APP.diagLog.length > 200) APP.diagLog.shift();
      }
    }
  });
  if (typeof onClientReady === "function") onClientReady(APP.client);
}

function mask(secret) {
  return secret ? APS.maskKey(secret) : "—";
}

function keysSheet() {
  var wrap = mk("div");
  var intro = mk("p", "hint", "Один ключ уже работает. Остальные добавляют историю, контекст и скорость обновления, но не повышают точность модели.");
  wrap.appendChild(intro);
  var statusBox = mk("div", "key-status");
  wrap.appendChild(statusBox);
  var roles = {
    A: "Хронист — страницы истории базового ТФ",
    B: "Архитектор — старшие таймфреймы",
    C: "Разведчик — рыночный контекст",
    D: "Страж — глубина, /quote, резерв на подтверждение"
  };
  var cards = {};
  ["A", "B", "C", "D"].forEach(function (id) {
    var existing = APP.store.keyList().filter(function (k) { return k.id === id; })[0];
    var card = mk("div", "key-card");
    var head = mk("div", "head");
    var dot = mk("span", "key-dot");
    dot.style.background = id === "A" ? "var(--kA)" : id === "B" ? "var(--kB)" : id === "C" ? "var(--kC)" : "var(--kD)";
    var title = mk("strong", null, "Ключ " + id + (id === "A" ? " (основной)" : ""));
    var left = mk("div", "row");
    left.appendChild(dot);
    left.appendChild(title);
    head.appendChild(left);
    var summary = mk("span", "key-status", existing ? mask(existing.secret) : "не задан");
    head.appendChild(summary);
    card.appendChild(head);
    card.appendChild(mk("div", "hint", roles[id]));
    var input = mk("input");
    input.type = "password";
    input.autocomplete = "off";
    input.autocapitalize = "off";
    input.spellcheck = false;
    input.placeholder = "вставьте ключ " + id;
    input.className = "key-input";
    card.appendChild(input);
    var actions = mk("div", "key-actions");
    var show = mk("button", "btn-ghost tiny", "Показать");
    show.type = "button";
    show.onclick = function () {
      input.type = input.type === "password" ? "text" : "password";
      show.textContent = input.type === "password" ? "Показать" : "Скрыть";
    };
    var check = mk("button", "btn-ghost tiny", "Проверить (1 кредит)");
    check.type = "button";
    check.onclick = function () {
      var secret = (input.value || "").trim() || (existing ? existing.secret : "");
      checkKey(id, secret, statusBox);
    };
    var save = mk("button", "btn-ghost tiny", "Сохранить");
    save.type = "button";
    save.onclick = function () {
      var secret = (input.value || "").trim();
      if (!secret) {
        APP.store.removeKey(id);
        refreshClient();
        toast("Ключ " + id + " удалён");
        renderAll();
        return;
      }
      var res = APP.store.setKey(id, secret);
      if (!res.ok) {
        toast(res.error);
        return;
      }
      if (id !== "A" && !APP.store.get("tosAccepted")) {
        tosDialog(function () {
          APP.store.set("tosAccepted", true, "tos");
          refreshClient();
          toast("Ключ " + id + " сохранён");
          renderAll();
        });
        return;
      }
      refreshClient();
      toast("Ключ " + id + " сохранён");
      renderAll();
    };
    var del = mk("button", "btn-ghost tiny", "Удалить");
    del.type = "button";
    del.onclick = function () {
      APP.store.removeKey(id);
      input.value = "";
      refreshClient();
      toast("Ключ " + id + " удалён, соединения закрыты");
      renderAll();
    };
    actions.appendChild(show);
    actions.appendChild(check);
    actions.appendChild(save);
    actions.appendChild(del);
    card.appendChild(actions);
    cards[id] = card;
    wrap.appendChild(card);
  });
  var checkAll = mk("button", "btn-ghost", "Проверить все");
  checkAll.type = "button";
  checkAll.onclick = async function () {
    var list = ["A", "B", "C", "D"].filter(function (id) {
      return (cards[id].querySelector(".key-input").value || "").trim() || APP.store.keyList().some(function (k) { return k.id === id; });
    });
    if (!list.length) {
      toast("Нет ключей для проверки");
      return;
    }
    var cost = list.length;
    toast("Проверка " + list.length + " ключ(ей), стоимость " + cost + " кредит(ов)");
    for (var i = 0; i < list.length; i++) {
      var id = list[i];
      var sec = (cards[id].querySelector(".key-input").value || "").trim() || (APP.store.keyList().filter(function (k) { return k.id === id; })[0] || {}).secret;
      if (sec) await checkKey(id, sec, statusBox);
    }
  };
  wrap.appendChild(checkAll);
  var counters = mk("div", "key-status");
  wrap.appendChild(counters);
  function renderCounters() {
    clear(counters);
    if (!APP.pool) return;
    var snap = APP.pool.snapshot(nowMs());
    snap.forEach(function (k) {
      var line = mk("div", "mono", k.id + ": " + k.usedToday + "/" + k.dailyLimit + " за сутки · " + k.windowUsed + "/" + k.cap + " в минуту · " + keyStatusText(k));
      counters.appendChild(line);
    });
    if (APP.pool.state.shared) counters.appendChild(mk("div", "warn-box", "Похоже, лимит общий на аккаунт: " + APP.pool.state.sharedReason));
  }
  renderCounters();
  var tick = setInterval(renderCounters, 2000);
  var body = openSheet("Ключи Twelve Data", wrap, {
    onOpen: function () {},
  });
  var closeBtn = document.querySelector(".sheets.open .sheet-close");
  if (closeBtn) {
    var old = closeBtn.onclick;
    closeBtn.onclick = function () {
      clearInterval(tick);
      if (old) old();
    };
  }
  return body;
}

async function checkKey(id, secret, statusBox) {
  if (!secret) {
    toast("Введите ключ " + id);
    return false;
  }
  var temp = APS.createTwelveClient({
    secret: secret,
    timeoutMs: 15000
  });
  var res = await temp.timeSeries({ symbol: "EUR/USD", interval: "1min", outputsize: 1 });
  var line = mk("div", res.ok ? "mono" : "warn-box");
  if (res.ok) {
    line.textContent = "Ключ " + id + ": OK, стоимость 1 кредит";
    toast("Ключ " + id + " принят");
  } else if (res.reason === "limit429") {
    line.textContent = "Ключ " + id + ": 429, лимит на минуту исчерпан";
  } else if (res.reason === "invalid_key") {
    line.textContent = "Ключ " + id + ": неверный ключ";
  } else if (res.reason === "symbol_unavailable") {
    line.textContent = "Ключ " + id + ": тариф не позволяет этот символ";
  } else {
    line.textContent = "Ключ " + id + ": " + (res.message || res.reason);
  }
  if (statusBox) statusBox.appendChild(line);
  return !!res.ok;
}

function tosDialog(onAccept) {
  var wrap = mk("div", "modal-center");
  var card = mk("div", "modal-card");
  card.appendChild(mk("h3", null, "Использование нескольких ключей"));
  card.appendChild(
    mk(
      "p",
      "tos-text",
      "Использование нескольких ключей для увеличения лимитов может нарушать условия Twelve Data. Вы используете ключи на свой риск. Приложение не использует прокси, смену IP и маскировку клиента."
    )
  );
  var b = mk("button", "btn-ghost", "Понятно");
  b.type = "button";
  b.onclick = function () {
    wrap.remove();
    if (onAccept) onAccept();
  };
  card.appendChild(b);
  wrap.appendChild(card);
  document.body.appendChild(wrap);
}

/* ---------- Настройки ---------- */
function settingsSheet() {
  var wrap = mk("div");
  var st = APP.store;

  var modeNote = mk("p", "hint", "Режим задаёт объём данных и проверок. Это не точность.");
  wrap.appendChild(modeNote);
  var modes = mk("div", "mode-chips");
  [["econom", "Эконом"], ["standard", "Стандарт"], ["precise", "Точность+"], ["max5", "Максимум ×5"], ["max10", "Максимум ×10"]].forEach(function (m) {
    var b = mk("button", st.get("mode") === m[0] ? "on" : "", m[1]);
    b.type = "button";
    b.onclick = function () {
      var keys = st.keyList().length;
      if ((m[0] === "precise" || m[0] === "max5") && keys < 2) {
        toast("Нужно два валидных ключа: этот режим добавляет данные, не точность");
        return;
      }
      if (m[0] === "max10" && keys < 1) {
        toast("Нужен хотя бы один ключ");
        return;
      }
      st.set("mode", m[0], "mode");
      Array.prototype.forEach.call(modes.children, function (c) {
        c.classList.remove("on");
      });
      b.classList.add("on");
      if (typeof renderModeChips === "function") renderModeChips();
      toast("Режим: " + m[1]);
    };
    modes.appendChild(b);
  });
  wrap.appendChild(modes);

  function numberField(label, path, min, max, step, hint) {
    var f = mk("div", "field");
    f.appendChild(mk("label", null, label));
    var i = mk("input");
    i.type = "number";
    i.min = String(min);
    i.max = String(max);
    i.step = String(step || 1);
    i.value = String(st.get(path) == null ? "" : st.get(path));
    i.onchange = function () {
      var v = Number(i.value);
      if (!isFinite(v)) return;
      st.set(path, Math.max(min, Math.min(max, v)));
      if (typeof refreshClient === "function") refreshClient();
      toast("Сохранено");
    };
    f.appendChild(i);
    if (hint) f.appendChild(mk("span", "hint", hint));
    return f;
  }

  var grid = mk("div", "grid2");
  grid.appendChild(numberField("Резерв кредитов на ключ", "reserve", 0, 200, 1, "по умолчанию 25"));
  grid.appendChild(numberField("Дневной лимит ключа", "dailyLimit", 1, 100000, 1, "сброс в 00:00 UTC"));
  grid.appendChild(numberField("Горизонт исхода N", "horizon", 1, 5, 1, "вход i+1, выход close i+N"));
  grid.appendChild(numberField("Пояс, минут от UTC", "tzOffsetMin", -720, 840, 30, "по умолчанию +300 (UTC+5)"));
  wrap.appendChild(grid);

  var spread = mk("div", "field");
  spread.appendChild(mk("label", null, "Спред, пунктов (для проверки издержек)"));
  var si = mk("input");
  si.type = "number";
  si.min = "0";
  si.step = "0.1";
  si.value = String(st.get("spread") || "");
  si.onchange = function () {
    st.set("spread", si.value === "" ? "" : Number(si.value));
  };
  spread.appendChild(si);
  wrap.appendChild(spread);

  var payout = mk("div", "field");
  payout.appendChild(mk("label", null, "Выплата брокера, % (необязательно)"));
  var pi = mk("input");
  pi.type = "number";
  pi.min = "0";
  pi.max = "100";
  pi.step = "1";
  pi.value = String(st.get("payout") || "");
  pi.onchange = function () {
    st.set("payout", pi.value === "" ? "" : Number(pi.value));
  };
  payout.appendChild(pi);
  wrap.appendChild(payout);

  [["sound", "Звук"], ["haptics", "Вибрация"], ["economy", "Экономия батареи"], ["autoUpdate", "Автообновление хвоста"], ["modifiers", "Модификаторы R² и Hurst"], ["hurst", "Приближённый Hurst"], ["analysisOnly", "Только анализ (без игр и питомцев)"], ["tapScroll", "Тап по свободному месту листает раздел"]].forEach(function (row) {
    var sw = mk("label", "switch");
    sw.appendChild(mk("span", null, row[1]));
    var cb = mk("input");
    cb.type = "checkbox";
    cb.checked = !!st.get(row[0]);
    cb.onchange = function () {
      st.set(row[0], cb.checked);
      document.body.setAttribute("data-economy", st.get("economy") ? "1" : "0");
      document.body.setAttribute("data-analysis-only", st.get("analysisOnly") ? "1" : "0");
      if (APP.core) APP.core.setEconomy(st.get("economy") || st.get("analysisOnly"));
      document.dispatchEvent(new CustomEvent("aps:settings", { detail: { key: row[0], value: cb.checked } }));
    };
    sw.appendChild(cb);
    wrap.appendChild(sw);
  });

  var marathon = mk("label", "switch");
  marathon.appendChild(mk("span", null, "Марафон — полезные задачи до лимита"));
  var mb = mk("input");
  mb.type = "checkbox";
  mb.checked = !!st.get("marathon");
  mb.onchange = function () {
    if (mb.checked) {
      toast("Марафон: ~100 минут в сутки при 4 ключах. Остановится на резерве.");
    }
    st.set("marathon", mb.checked);
    if (typeof setMarathon === "function") setMarathon(mb.checked);
  };
  marathon.appendChild(mb);
  wrap.appendChild(marathon);

  var actions = mk("div", "key-actions");
  var keysBtn = mk("button", "btn-ghost", "Ключи");
  keysBtn.type = "button";
  keysBtn.onclick = function () {
    keysSheet();
  };
  var themesBtn = mk("button", "btn-ghost", "Темы");
  themesBtn.type = "button";
  themesBtn.onclick = themeSheet;
  actions.appendChild(keysBtn);
  actions.appendChild(themesBtn);
  wrap.appendChild(actions);
  if (!st.storageOk()) wrap.appendChild(mk("div", "warn-box", st.warning()));
  return openSheet("Настройки", wrap);
}

/* ---------- Диагностика ---------- */
var DIAG = { results: null, running: false };
async function diagnosticsSheet() {
  var wrap = mk("div");
  var testsBox = mk("div");
  wrap.appendChild(testsBox);
  var btn = mk("button", "btn-ghost", DIAG.running ? "Идут тесты…" : "Запустить встроенные тесты");
  btn.type = "button";
  btn.disabled = DIAG.running;
  btn.onclick = async function () {
    if (DIAG.running) return;
    DIAG.running = true;
    btn.disabled = true;
    btn.textContent = "Идут тесты…";
    clear(testsBox);
    testsBox.appendChild(mk("p", "hint", "Синтетические данные. В интерфейс анализа они не попадают."));
    var report;
    try {
      report = await APS.runEngineTests();
    } catch (e) {
      report = { passed: 0, total: 0, results: [{ name: "запуск тестов", ok: false, detail: String(e) }], failed: 1 };
    }
    DIAG.results = report;
    DIAG.running = false;
    btn.disabled = false;
    btn.textContent = "Запустить встроенные тесты";
    clear(testsBox);
    var sum = mk("div", report.failed ? "warn-box" : "kv");
    sum.textContent = "Пройдено " + report.passed + " из " + report.total;
    testsBox.appendChild(sum);
    var list = mk("div", "details-host");
    report.results.forEach(function (r) {
      var row = mk("div", "kv");
      row.appendChild(mk("span", null, (r.ok ? "✓ " : "✗ ") + r.name));
      row.appendChild(mk("b", null, r.ok ? "пройден" : "провален"));
      list.appendChild(row);
    });
    testsBox.appendChild(list);
  };
  testsBox.appendChild(btn);

  var dataBox = mk("div", "card");
  dataBox.appendChild(mk("h2", "card-title", "Данные и часы"));
  var kv = mk("div", "kv");
  var cd = APP.lastDataInfo || {};
  [
    ["Свечей в расчёте", cd.count == null ? "—" : cd.count],
    ["Отброшено", cd.rejected == null ? "—" : cd.rejected],
    ["Пропуски", cd.gaps == null ? "—" : cd.gaps],
    ["Объём", cd.volumeOk ? "есть" : "нет"],
    ["Смещение часов", APP.clock ? Math.round(APP.clock.offset / 1000) + " с (" + APP.clock.diagnostic().source + ")" : "—"],
    ["Версия", APP.lastResult ? APP.lastResult.version : APS.version]
  ].forEach(function (row) {
    kv.appendChild(mk("span", null, row[0]));
    kv.appendChild(mk("b", null, String(row[1])));
  });
  dataBox.appendChild(kv);
  wrap.appendChild(dataBox);

  var keysBox = mk("div", "card");
  keysBox.appendChild(mk("h2", "card-title", "Ключи и расход"));
  var kbox = mk("div", "kv");
  if (APP.pool) {
    APP.pool.snapshot(nowMs()).forEach(function (k) {
      kbox.appendChild(mk("span", null, "Ключ " + k.id + " (" + k.role + ")"));
      kbox.appendChild(mk("b", null, k.usedToday + "/" + k.dailyLimit + " · " + k.windowUsed + "/" + k.cap + " · " + keyStatusText(k)));
    });
    if (APP.pool.state.spendLog.length) {
      var last = APP.pool.state.spendLog.slice(-8).reverse();
      last.forEach(function (s) {
        kbox.appendChild(mk("span", null, "Кредит " + s.t + " · " + s.key));
        kbox.appendChild(mk("b", null, s.task + " (" + s.cost + ")"));
      });
    }
  } else {
    kbox.appendChild(mk("span", null, "Ключи"));
    kbox.appendChild(mk("b", null, "нет ни одного"));
  }
  keysBox.appendChild(kbox);
  wrap.appendChild(keysBox);

  var logBox = mk("div", "card");
  logBox.appendChild(mk("h2", "card-title", "Сеть и кэш"));
  var lbox = mk("div", "kv");
  var logs = APP.diagLog || [];
  lbox.appendChild(mk("span", null, "Запросов"));
  lbox.appendChild(mk("b", null, APP.client ? String(APP.client.stats.requests) : "0"));
  lbox.appendChild(mk("span", null, "Кэш"));
  lbox.appendChild(mk("b", null, APP.client ? APP.client.cacheStats().size + " рядов" : "—"));
  logBox.appendChild(lbox);
  logs.slice(-12).forEach(function (row) {
    logBox.appendChild(mk("div", "hint", fmtTime(row.t) + " · " + row.kind + " · " + row.message));
  });
  wrap.appendChild(logBox);

  return openSheet("Диагностика", wrap, {
    onOpen: function () {
      if (!DIAG.results && !DIAG.running) {
        setTimeout(function () {
          btn.click();
        }, 120);
      }
    }
  });
}

/* ---------- Детерминированный Worker ---------- */
function coreSourceText() {
  var node = $("aps-core-src");
  if (!node) return "";
  return node.textContent || "";
}
function ensureWorker() {
  if (APP.worker || APP.workerBroken) return APP.worker;
  try {
    var src = coreSourceText();
    if (!src) throw new Error("ядро для Worker недоступно");
    var blob = new Blob([src], { type: "text/javascript" });
    var url = URL.createObjectURL(blob);
    APP.worker = new Worker(url);
    APP.worker.onerror = function () {
      /* откат на главный поток, без падения интерфейса */
      APP.workerBroken = true;
      try {
        APP.worker.terminate();
      } catch (e) {
        /* пусто */
      }
      APP.worker = null;
    };
  } catch (e) {
    APP.workerBroken = true;
    APP.worker = null;
  }
  return APP.worker;
}
function runAnalysisInWorker(payload, onProgress) {
  var w = ensureWorker();
  if (!w) {
    return new Promise(function (resolve) {
      setTimeout(function () {
        try {
          var r = APS.analyzeCandles(payload.candles, payload.options);
          resolve({ ok: true, result: r });
        } catch (e) {
          resolve({ ok: false, error: String(e && e.message ? e.message : e) });
        }
      }, 0);
    });
  }
  return new Promise(function (resolve) {
    var id = ++APP.generation;
    var done = false;
    function handler(ev) {
      var msg = ev.data || {};
      if (msg.id !== id) return;
      done = true;
      w.removeEventListener("message", handler);
      if (msg.type === "progress" && onProgress) {
        onProgress(msg.payload);
        return;
      }
      resolve(msg);
    }
    w.addEventListener("message", handler);
    w.postMessage({ id: id, type: "analyze", payload: payload });
    setTimeout(function () {
      if (done) return;
      w.removeEventListener("message", handler);
      APP.workerBroken = true;
      try {
        w.terminate();
      } catch (e) {
        /* пусто */
      }
      APP.worker = null;
      try {
        resolve({ ok: true, result: APS.analyzeCandles(payload.candles, payload.options), fellBack: true });
      } catch (e) {
        resolve({ ok: false, error: String(e && e.message ? e.message : e) });
      }
    }, 45000);
  });
}

/* ---------- Мелочи интерфейса ---------- */
function wireChrome() {
  var tabs = document.querySelectorAll(".tab");
  for (var i = 0; i < tabs.length; i++) {
    tabs[i].addEventListener("click", function (ev) {
      var name = ev.currentTarget.getAttribute("data-tab");
      switchView(name);
      tapFeedback();
    });
  }
  function on(id, fn) {
    var node = $(id);
    if (node) node.addEventListener("click", fn);
  }
  on("btnThemeQuick", function () {
    themeSheet();
  });
  on("btnThemes", function () {
    themeSheet();
  });
  on("btnSettings", function () {
    settingsSheet();
  });
  on("btnKeys", function () {
    keysSheet();
  });
  on("btnDiagnostics", function () {
    diagnosticsSheet();
  });
  on("btnDetails", function () {
    if (typeof showDetailsSheet === "function") showDetailsSheet();
    else toast("Сначала выполните анализ");
  });
  on("btnMethod", function () {
    if (typeof methodSheet === "function") methodSheet();
  });
  on("btnAbout", function () {
    if (typeof aboutSheet === "function") aboutSheet();
  });
  on("btnAnalysisOnly", function () {
    var next = !APP.store.get("analysisOnly");
    APP.store.set("analysisOnly", next);
    document.body.setAttribute("data-analysis-only", next ? "1" : "0");
    if (APP.core) APP.core.setEconomy(next || APP.store.get("economy"));
    document.dispatchEvent(new CustomEvent("aps:settings", { detail: { key: "analysisOnly", value: next } }));
    toast(next ? "Режим «Только анализ»: игры и питомцы отключены" : "Развлечения снова доступны");
  });
  document.addEventListener("visibilitychange", function () {
    var hidden = document.hidden;
    RAF.setHidden(hidden);
    document.dispatchEvent(new CustomEvent("aps:visibility", { detail: { hidden: hidden } }));
  });
  window.addEventListener("resize", function () {
    if (APP.core) APP.core.resize();
  });
  document.addEventListener("aps:view", function (ev) {
    if (APP.core) {
      if (ev.detail.view === "analysis") APP.core.start();
      else APP.core.stop();
    }
  });
  /* тап по свободному месту листает раздел */
  document.addEventListener(
    "touchend",
    function (ev) {
      if (!APP.store || !APP.store.get("tapScroll")) return;
      var t = ev.target;
      if (!t || t.closest("button, input, select, textarea, canvas, video, .sheet, .tabbar, .chart-host, #timerBar, .mini-player, a")) return;
      var touch = ev.changedTouches && ev.changedTouches[0];
      if (!touch) return;
      var y = touch.clientY;
      var h = window.innerHeight;
      if (y > h * 0.66) window.scrollBy({ top: h * 0.7, behavior: "smooth" });
      else if (y < h * 0.33) window.scrollBy({ top: -h * 0.7, behavior: "smooth" });
    },
    { passive: true }
  );
  /* отклик на касание: волна и сжатие */
  document.addEventListener(
    "touchstart",
    function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      var btn = t.closest("button, .tile, .pair-item, .chip");
      if (!btn) return;
      var flash = $("flash");
      if (flash && !APP.store.get("economy")) {
        var touch = ev.touches[0];
        flash.style.setProperty("--fx", touch.clientX + "px");
        flash.style.setProperty("--fy", touch.clientY + "px");
        flash.classList.add("on");
        setTimeout(function () {
          flash.classList.remove("on");
        }, 90);
      }
    },
    { passive: true }
  );
}

function boot() {
  APP.store = createStore();
  APP.store.load();
  APP.diagLog = [];
  setTheme(APP.store.get("themeId") || 1);
  APP.core = createEnergyCore($("coreCanvas"), { themeId: APP.store.get("themeId") || 1 });
  APP.core.start();
  document.body.setAttribute("data-economy", APP.store.get("economy") ? "1" : "0");
  document.body.setAttribute("data-analysis-only", APP.store.get("analysisOnly") ? "1" : "0");
  if (APP.store.get("economy") || APP.store.get("analysisOnly")) APP.core.setEconomy(true);
  refreshClient();
  wireChrome();
  openMainDb();
  if (typeof initAnalysisUI === "function") initAnalysisUI();
  if (typeof initChart === "function") initChart();
  if (typeof initMedia === "function") initMedia();
  if (typeof initPets === "function") initPets();
  if (typeof initLab === "function") initLab();
  var about = $("aboutLimits");
  if (about) {
    about.textContent =
      "Только закрытые свечи Twelve Data. " +
      "Выбор ключа не влияет на расчёт. Согласие факторов — не вероятность. " +
      "Котировки могут отличаться от брокерских. OTC-пар здесь нет. Версия " + APS.version + ".";
  }
  if (!APP.store.storageOk()) toast(APP.store.warning(), 5000);
  if (!APP.store.keyList().length) {
    setTimeout(function () {
      keysSheet();
    }, 500);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
