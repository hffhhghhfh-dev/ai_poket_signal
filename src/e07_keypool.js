/* ==== MODULE: keypool ==== */
/* Знания: token bucket и скользящее окно, приоритеты, зависимости задач,
   failover, sticky-хеш, обнаружение общего лимита. Выбор ключа не входит в хеш расчёта.
   Лимит: не более 8 кредитов на ключ в любом окне 61 с, суммарно не более 32.
   После 429 ключ 10 минут работает с потолком 7 и соблюдает Retry-After.
   Без прокси и маскировки клиента. */

const KEY_ROLES = [
  { id: "A", name: "Хронист", role: "history", color: "#3DDCFF" },
  { id: "B", name: "Архитектор", role: "timeframes", color: "#C58BFF" },
  { id: "C", name: "Разведчик", role: "context", color: "#FFB703" },
  { id: "D", name: "Страж", role: "guard", color: "#7CFFB2" }
];
const POOL = {
  windowMs: 61000,
  cap: 8,
  capAfter429: 7,
  cooldown429Ms: 10 * 60 * 1000,
  dailyLimit: 800,
  reserveDefault: 25,
  maxInFlight: 8,
  retryMax: 2
};

function createKeyPool(options) {
  const opt = options || {};
  const nowFn = opt.now || function () { return Date.now(); };
  const dailyLimit = opt.dailyLimit || POOL.dailyLimit;
  const reserve = opt.reserve == null ? POOL.reserveDefault : opt.reserve;
  const keys = (opt.keys || []).map((k, i) => ({
    id: k.id || KEY_ROLES[i].id,
    secret: k.secret || "",
    role: k.role || (KEY_ROLES[i] && KEY_ROLES[i].role) || "history",
    events: [],
    usedToday: k.usedToday || 0,
    day: k.day || utcDayStamp(nowFn()),
    health: k.health || (k.secret ? "unknown" : "empty"),
    cooldownUntil: 0,
    tempCapUntil: 0,
    invalid: false
  }));
  const state = {
    shared: false,
    sharedEvents: [],
    sharedReason: "",
    failoverLog: [],
    inflight: 0,
    spendLog: []
  };

  function dayRoll(key, t) {
    const d = utcDayStamp(t);
    if (key.day !== d) {
      key.day = d;
      key.usedToday = 0;
      if (key.health === "banned_day") key.health = "ok";
    }
  }
  function prune(key, t) {
    key.events = key.events.filter((e) => t - e.t < POOL.windowMs);
  }
  function usedWindow(key, t) {
    prune(key, t);
    let s = 0;
    for (let i = 0; i < key.events.length; i++) s += key.events[i].cost;
    return s;
  }
  function capOf(key, t) {
    if (state.shared) return POOL.cap;
    if (key.tempCapUntil && t < key.tempCapUntil) return POOL.capAfter429;
    return POOL.cap;
  }
  function activeKeys() {
    return keys.filter((k) => k.secret && !k.invalid && k.health !== "invalid");
  }
  function canSpend(key, cost, t, priority) {
    if (!key.secret || key.invalid || key.health === "invalid") return false;
    if (key.cooldownUntil && t < key.cooldownUntil) return false;
    dayRoll(key, t);
    if (key.health === "banned_day") return false;
    if (key.usedToday + cost > dailyLimit) return false;
    if (priority >= 3 && key.usedToday + cost > dailyLimit - reserve) return false;
    const used = state.shared ? sharedUsed(t) : usedWindow(key, t);
    if (used + cost > capOf(key, t)) return false;
    if (!state.shared && priority >= 3) {
      const leave = priority >= 4 ? 2 : 1;
      if (usedWindow(key, t) + cost > capOf(key, t) - leave) return false;
    }
    return true;
  }
  function sharedUsed(t) {
    state.sharedEvents = state.sharedEvents.filter((e) => t - e.t < POOL.windowMs);
    let s = 0;
    for (let i = 0; i < state.sharedEvents.length; i++) s += state.sharedEvents[i].cost;
    return s;
  }
  function stickyKey(taskKey) {
    const list = activeKeys();
    if (!list.length) return null;
    const h = hashString(taskKey);
    return list[h % list.length];
  }
  function orderFrom(startId) {
    const list = activeKeys();
    if (!list.length) return [];
    const idx = Math.max(0, list.findIndex((k) => k.id === startId));
    const out = [];
    for (let i = 0; i < list.length; i++) out.push(list[(idx + i) % list.length]);
    return out;
  }
  function pick(task, t) {
    const list = activeKeys();
    if (!list.length) return null;
    if (state.shared) {
      const k = list[0];
      if (canSpend(k, task.cost || 1, t, task.priority || 0)) return { key: k, failover: false };
      return null;
    }
    let first = null;
    if (task.role) {
      first = list.find((k) => k.role === task.role) || null;
    }
    if (!first && task.sticky !== false) first = stickyKey(task.cacheKey || task.id || "x");
    if (!first) first = list[0];
    const order = orderFrom(first.id);
    for (let i = 0; i < order.length; i++) {
      if (canSpend(order[i], task.cost || 1, t, task.priority || 0)) {
        const failover = order[i].id !== first.id;
        if (failover) {
          state.failoverLog.push({ t: t, from: first.id, to: order[i].id, task: task.id || "" });
        }
        return { key: order[i], failover: failover };
      }
    }
    return null;
  }
  function commit(key, cost, t, task) {
    const c = cost || 1;
    dayRoll(key, t);
    key.events.push({ t: t, cost: c });
    key.usedToday += c;
    if (key.health === "unknown") key.health = "ok";
    state.sharedEvents.push({ t: t, cost: c, key: key.id });
    state.spendLog.push({
      key: key.id,
      role: key.role,
      task: task && (task.label || task.id) || "",
      cost: c,
      t: t
    });
    if (key.usedToday >= dailyLimit) key.health = "banned_day";
  }
  function note429(keyId, retryAfterMs, t) {
    const key = keys.find((k) => k.id === keyId);
    if (!key) return;
    const wait = isNum(retryAfterMs) ? retryAfterMs : POOL.windowMs;
    key.cooldownUntil = t + wait;
    key.tempCapUntil = t + POOL.cooldown429Ms;
    key.health = "degraded";
    const localLeft = capOf(key, t) - usedWindow(key, t);
    if (localLeft > 1) {
      const others = activeKeys().filter((k) => k.id !== keyId && k.health === "degraded");
      if (others.length >= 1) {
        state.shared = true;
        state.sharedReason = "429 на ключах с локальным остатком — лимит похож на общий";
      }
    }
  }
  function noteCredits(keyId, left) {
    if (!isNum(left)) return;
    const key = keys.find((k) => k.id === keyId);
    if (!key) return;
    key.lastCreditsLeft = left;
    const peers = keys.filter((k) => k.secret && k.id !== keyId && isNum(k.lastCreditsLeft));
    for (let i = 0; i < peers.length; i++) {
      if (peers[i].lastCreditsLeft === left) {
        state.shared = true;
        state.sharedReason = "заголовки api-credits-left совпали у разных ключей";
      }
    }
  }
  function markInvalid(keyId) {
    const key = keys.find((k) => k.id === keyId);
    if (!key) return;
    key.invalid = true;
    key.health = "invalid";
  }
  function removeKey(keyId) {
    const i = keys.findIndex((k) => k.id === keyId);
    if (i >= 0) keys.splice(i, 1);
  }
  function snapshot(t) {
    const time = t == null ? nowFn() : t;
    return keys.map((k) => {
      dayRoll(k, time);
      return {
        id: k.id,
        role: k.role,
        health: k.secret ? k.health : "empty",
        usedToday: k.usedToday,
        dailyLimit: dailyLimit,
        reserve: reserve,
        windowUsed: usedWindow(k, time),
        cap: capOf(k, time),
        masked: maskKey(k.secret),
        hasSecret: !!k.secret
      };
    });
  }
  function waitMs(task, t) {
    const list = activeKeys();
    if (!list.length) return null;
    let best = null;
    for (let i = 0; i < list.length; i++) {
      const key = list[i];
      if (key.cooldownUntil && key.cooldownUntil > t && (task.priority || 0) > 0) {
        const w = key.cooldownUntil - t;
        if (best == null || w < best) best = w;
        continue;
      }
      prune(key, t);
      const used = usedWindow(key, t);
      const cap = capOf(key, t);
      if (used + (task.cost || 1) <= cap) return 0;
      if (key.events.length) {
        const w = POOL.windowMs - (t - key.events[0].t) + 50;
        if (best == null || w < best) best = w;
      }
    }
    return best == null ? 1000 : best;
  }
  return {
    keys: keys,
    state: state,
    now: nowFn,
    dailyLimit: dailyLimit,
    reserve: reserve,
    canSpend: canSpend,
    pick: pick,
    commit: commit,
    note429: note429,
    noteCredits: noteCredits,
    markInvalid: markInvalid,
    removeKey: removeKey,
    snapshot: snapshot,
    waitMs: waitMs,
    stickyKey: stickyKey,
    usedWindow: usedWindow,
    activeKeys: activeKeys
  };
}

function duplicateKeyError(secrets) {
  const seen = new Map();
  for (let i = 0; i < secrets.length; i++) {
    const s = String(secrets[i] || "").trim();
    if (!s) continue;
    if (seen.has(s)) return { ok: false, pair: [seen.get(s), KEY_ROLES[i].id] };
    seen.set(s, KEY_ROLES[i].id);
  }
  return { ok: true };
}

const CONTEXT_FOREX = ["EUR/USD", "GBP/USD", "USD/JPY", "USD/CHF", "AUD/USD", "USD/CAD", "NZD/USD", "EUR/GBP", "EUR/JPY", "GBP/JPY", "AUD/JPY", "EUR/CHF"];
const CONTEXT_CRYPTO = ["BTC/USD", "ETH/USD", "SOL/USD", "BNB/USD", "XRP/USD", "ADA/USD", "LTC/USD", "AVAX/USD"];

function planColdAnalysis(opts) {
  const symbol = opts.symbol;
  const interval = opts.interval;
  const mode = opts.mode || "standard";
  const cache = opts.cache || {};
  const x10 = mode === "max10";
  const x5 = mode === "max5" || x10;
  const tasks = [];
  function add(task) {
    const key = task.cacheKey;
    if (key && cache[key] && cache[key].fresh) return;
    tasks.push(task);
  }
  const pages = x10 ? 10 : x5 ? 5 : 1;
  for (let p = 1; p <= pages; p++) {
    const role = p <= 8 ? "history" : "guard";
    const priority = p === 1 ? 0 : 1;
    add({
      id: "base-" + p,
      label: "база стр. " + p,
      role: role,
      priority: priority,
      cost: 1,
      symbol: symbol,
      interval: interval,
      page: p,
      cacheKey: symbol + "|" + interval + "|page" + p,
      kind: "time_series"
    });
  }
  if (x10) {
    const others = ALL_INTERVALS.filter((iv) => iv !== interval);
    for (let i = 0; i < others.length && i < 8; i++) {
      add({
        id: "tf-" + others[i],
        label: "ТФ " + others[i],
        role: "timeframes",
        priority: 1,
        cost: 1,
        symbol: symbol,
        interval: others[i],
        cacheKey: symbol + "|" + others[i] + "|page1",
        kind: "time_series"
      });
    }
    const ctx = (isCryptoSymbol(symbol) ? CONTEXT_CRYPTO : CONTEXT_FOREX).filter((s) => s !== symbol);
    for (let i = 0; i < 8 && i < ctx.length; i++) {
      add({
        id: "ctx-" + ctx[i],
        label: "контекст " + ctx[i],
        role: "context",
        priority: 2,
        cost: 1,
        symbol: ctx[i],
        interval: interval,
        cacheKey: ctx[i] + "|" + interval + "|page1",
        kind: "time_series"
      });
    }
    add({
      id: "quote",
      label: "quote",
      role: "guard",
      priority: 2,
      cost: 1,
      symbol: symbol,
      cacheKey: symbol + "|quote",
      kind: "quote"
    });
    const htf = (HTF_MAP[interval] || ["1h"])[0];
    add({
      id: "htf-page2",
      label: "старший ТФ стр. 2",
      role: "guard",
      priority: 2,
      cost: 1,
      symbol: symbol,
      interval: htf,
      page: 2,
      cacheKey: symbol + "|" + htf + "|page2",
      kind: "time_series"
    });
    for (let i = 8; i < 10 && i < ctx.length; i++) {
      add({
        id: "ctx-extra-" + ctx[i],
        label: "доп. контекст " + ctx[i],
        role: "guard",
        priority: 2,
        cost: 1,
        symbol: ctx[i],
        interval: interval,
        cacheKey: ctx[i] + "|" + interval + "|page1",
        kind: "time_series"
      });
    }
  } else if (x5) {
    const extra = ["1h", "4h", "1day", "1week"].filter((iv) => iv !== interval);
    for (let i = 0; i < extra.length && i < 4; i++) {
      add({
        id: "tf-" + extra[i],
        label: "ТФ " + extra[i],
        role: "timeframes",
        priority: 1,
        cost: 1,
        symbol: symbol,
        interval: extra[i],
        cacheKey: symbol + "|" + extra[i] + "|page1",
        kind: "time_series"
      });
    }
    const ctx = (isCryptoSymbol(symbol) ? ["BTC/USD", "ETH/USD"] : MAJORS).filter((s) => s !== symbol).slice(0, 7);
    for (let i = 0; i < ctx.length; i++) {
      add({
        id: "ctx-" + ctx[i],
        label: "контекст " + ctx[i],
        role: "context",
        priority: 2,
        cost: 1,
        symbol: ctx[i],
        interval: "1h",
        cacheKey: ctx[i] + "|1h|page1",
        kind: "time_series"
      });
    }
  } else if (mode === "precision") {
    const extra = (HTF_MAP[interval] || []).concat(["1day"]);
    for (let i = 0; i < extra.length; i++) {
      add({
        id: "tf-" + extra[i],
        label: "точный ТФ " + extra[i],
        role: "timeframes",
        priority: 1,
        cost: 1,
        symbol: symbol,
        interval: extra[i],
        cacheKey: symbol + "|" + extra[i] + "|page1",
        kind: "time_series"
      });
    }
  } else if (mode === "standard" || mode === "economy") {
    add({
      id: "base-1",
      label: "база",
      role: "history",
      priority: 0,
      cost: 1,
      symbol: symbol,
      interval: interval,
      cacheKey: symbol + "|" + interval + "|page1",
      kind: "time_series"
    });
  }
  const confirm = {
    id: "confirm",
    label: "подтверждение входа",
    role: "guard",
    priority: 1,
    cost: 2,
    reserved: true,
    cacheKey: null,
    kind: "confirm"
  };
  const immediate = tasks.reduce((s, t) => s + t.cost, 0);
  const useful = usefulQueue(symbol, interval, cache);
  return {
    tasks: tasks,
    confirm: confirm,
    immediate: immediate,
    reservedConfirm: x10 || x5 ? 2 : 0,
    useful: useful,
    totalWithConfirm: immediate + (x10 ? 2 : 0)
  };
}

function usefulQueue(symbol, interval, cache) {
  const q = [];
  q.push({ id: "tail-" + interval, label: "свежий хвост " + interval, priority: 5, cost: 1, usefulRank: 1, cacheKey: symbol + "|" + interval + "|tail" });
  q.push({ id: "deep-htf", label: "глубина старшего ТФ", priority: 5, cost: 1, usefulRank: 2, cacheKey: symbol + "|1h|page2" });
  q.push({ id: "related", label: "связанная пара", priority: 5, cost: 1, usefulRank: 3, cacheKey: "GBP/USD|1h|page1" });
  q.push({ id: "diag-rsi", label: "сверка RSI (диагностика)", priority: 5, cost: 1, usefulRank: 4, cacheKey: symbol + "|rsi-check", diagnostic: true });
  q.push({ id: "fav-preload", label: "история избранного", priority: 5, cost: 1, usefulRank: 5, cacheKey: "fav|preload" });
  return q.filter((item) => !(cache && cache[item.cacheKey] && cache[item.cacheKey].fresh));
}

function scheduleTasks(pool, tasks, startT, opts) {
  const o = opts || {};
  const maxCredits = o.maxCredits == null ? 32 : o.maxCredits;
  let t = startT;
  let spent = 0;
  const assigned = [];
  const deferred = [];
  const waves = [{ t: startT, n: 0 }];
  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i];
    if (task.reserved) continue;
    if (spent + task.cost > maxCredits && !o.allowWaves) {
      deferred.push(task);
      continue;
    }
    let guard = 0;
    let pick = pool.pick(task, t);
    while (!pick && guard < 8) {
      const w = pool.waitMs(task, t);
      if (w == null) break;
      t += Math.max(50, w);
      if (t - startT > POOL.windowMs) {
        waves.push({ t: t, n: 0 });
      }
      pick = pool.pick(task, t);
      guard++;
    }
    if (!pick) {
      deferred.push(task);
      continue;
    }
    pool.commit(pick.key, task.cost || 1, t, task);
    spent += task.cost || 1;
    waves[waves.length - 1].n += task.cost || 1;
    assigned.push({ task: task.id, key: pick.key.id, t: t, failover: pick.failover, cost: task.cost || 1 });
  }
  return { assigned: assigned, deferred: deferred, spent: spent, endT: t, waves: waves };
}

function hourlyCost(mode, interval) {
  if (mode === "economy") return { low: 3, high: 65, text: "около 3–65 в час, зависит от опроса цены" };
  if (mode === "standard") return { low: 12, high: 132, text: "M5: около 12/ч плюс цена" };
  if (mode === "precision") return { low: 4, high: 20, text: "M15: около 4/ч база + около 5/ч старшие ТФ + 1/день дневной" };
  if (mode === "max5") return { low: 17, high: 17, text: "холодный анализ до 17, дальше только устаревшие данные" };
  if (mode === "max10") return { low: 32, high: 32, text: "холодный анализ до 32 с подтверждением, дальше только устаревшие данные" };
  return { low: 1, high: 2, text: "ручной запрос" };
}
