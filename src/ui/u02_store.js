/* ==== MODULE: ui store ==== */
/* Настройки и ключи — localStorage (с откатом в память), журнал/кэш/медиа — IndexedDB.
   Развлечения живут в отдельной базе aps_fun и не имеют доступа к анализу, весам,
   уровням, сигналам, бэктесту, калибровке и KeyPool. */
var LS_KEY = "aps.settings.v10";
var SCHEMA_VERSION = 10;

var DEFAULT_STATE = {
  schema: SCHEMA_VERSION,
  themeId: 1,
  mode: "standard",
  symbol: "EUR/USD",
  interval: "15min",
  tzOffsetMin: 300,
  tzDevice: false,
  keys: [],
  favorites: ["EUR/USD", "GBP/USD", "USD/JPY", "BTC/USD"],
  tosAccepted: false,
  sound: true,
  haptics: true,
  economy: false,
  analysisOnly: false,
  autoUpdate: false,
  modifiers: true,
  hurst: true,
  horizon: 1,
  payout: "",
  spread: "",
  reserve: 25,
  dailyLimit: 800,
  marathon: false,
  tapScroll: true,
  brand: "",
  journalLimit: 500,
  configCount: 1,
  examViews: {},
  lastDiagnostics: null,
  chartLayers: { ema: true, bb: false, zones: true, turns: true, structure: false, signals: false },
  musicStyle: 1,
  eqPreset: "Плоско",
  videoStoreFiles: false
};

function cloneState(s) {
  return JSON.parse(JSON.stringify(s));
}

function createStore() {
  var state = cloneState(DEFAULT_STATE);
  var subs = [];
  var storageOk = true;
  var warning = "";
  var saveTimer = null;

  function readRaw() {
    try {
      return window.localStorage.getItem(LS_KEY);
    } catch (e) {
      storageOk = false;
      warning = "Локальное хранилище недоступно: настройки живут только в памяти этой вкладки";
      return null;
    }
  }
  function writeRaw(v) {
    try {
      window.localStorage.setItem(LS_KEY, v);
      storageOk = true;
    } catch (e) {
      storageOk = false;
      warning = "Не удалось сохранить настройки: хранилище переполнено или запрещено";
    }
  }

  function migrate(raw) {
    var next = cloneState(DEFAULT_STATE);
    if (!raw || typeof raw !== "object") return next;
    /* Миграция со схемы двух ключей: A и B сохраняются, C и D добавляются пустыми. */
    Object.keys(next).forEach(function (k) {
      if (raw[k] !== undefined) next[k] = raw[k];
    });
    if (Array.isArray(raw.keys)) {
      var byId = {};
      raw.keys.forEach(function (k) {
        if (k && k.id) byId[k.id] = k;
      });
      next.keys = ["A", "B", "C", "D"].map(function (id) {
        var old = byId[id] || {};
        return { id: id, secret: old.secret || "", role: old.role || (id === "A" ? "history" : id === "B" ? "timeframes" : id === "C" ? "context" : "guard") };
      }).filter(function (k) {
        return k.secret;
      });
    } else if (raw.keyA || raw.keyB) {
      next.keys = [];
      if (raw.keyA) next.keys.push({ id: "A", secret: String(raw.keyA), role: "history" });
      if (raw.keyB) next.keys.push({ id: "B", secret: String(raw.keyB), role: "timeframes" });
    }
    if (!Array.isArray(next.favorites) || !next.favorites.length) next.favorites = DEFAULT_STATE.favorites.slice();
    next.schema = SCHEMA_VERSION;
    return next;
  }

  function load() {
    var raw = readRaw();
    if (!raw) return state;
    try {
      state = migrate(JSON.parse(raw));
    } catch (e) {
      state = cloneState(DEFAULT_STATE);
      warning = "Файл настроек повреждён: взяты значения по умолчанию";
    }
    return state;
  }

  function notify(kind) {
    for (var i = 0; i < subs.length; i++) {
      try {
        subs[i](state, kind);
      } catch (e) {
        /* подписчик не должен ломать остальных */
      }
    }
  }

  function save() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      saveTimer = null;
      writeRaw(JSON.stringify(state));
    }, 220);
  }

  function get(path) {
    if (!path) return state;
    var parts = String(path).split(".");
    var cur = state;
    for (var i = 0; i < parts.length; i++) {
      if (cur == null) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function set(path, value, kind) {
    var parts = String(path).split(".");
    var cur = state;
    for (var i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== "object") cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
    save();
    notify(kind || path);
    return value;
  }

  function patch(obj, kind) {
    Object.keys(obj || {}).forEach(function (k) {
      state[k] = obj[k];
    });
    save();
    notify(kind || "patch");
  }

  function keyList() {
    return (state.keys || []).filter(function (k) {
      return k && k.secret;
    });
  }

  function setKey(id, secret) {
    var list = (state.keys || []).filter(function (k) {
      return k.id !== id;
    });
    var clean = String(secret || "").trim();
    if (clean) {
      var dup = APS.duplicateKeyError(
        ["A", "B", "C", "D"].map(function (kid) {
          if (kid === id) return clean;
          var f = list.filter(function (k) { return k.id === kid; })[0];
          return f ? f.secret : "";
        })
      );
      if (!dup.ok) return { ok: false, error: "Это один и тот же ключ, лимит не удвоится (A и B совпали)" };
      var role = id === "A" ? "history" : id === "B" ? "timeframes" : id === "C" ? "context" : "guard";
      list.push({ id: id, secret: clean, role: role });
      list.sort(function (a, b) {
        return "ABCD".indexOf(a.id) - "ABCD".indexOf(b.id);
      });
    }
    state.keys = list;
    save();
    notify("keys");
    return { ok: true };
  }

  function removeKey(id) {
    state.keys = (state.keys || []).filter(function (k) {
      return k.id !== id;
    });
    save();
    notify("keys");
  }

  return {
    state: function () {
      return state;
    },
    get: get,
    set: set,
    patch: patch,
    save: save,
    load: load,
    subscribe: function (fn) {
      subs.push(fn);
      return function () {
        var i = subs.indexOf(fn);
        if (i >= 0) subs.splice(i, 1);
      };
    },
    storageOk: function () {
      return storageOk;
    },
    warning: function () {
      return warning;
    },
    keyList: keyList,
    setKey: setKey,
    removeKey: removeKey
  };
}

/* ---------- IndexedDB: журнал, кэш свечей, медиа, питомцы (отдельно) ---------- */
function openDb(name, version, upgrade) {
  return new Promise(function (resolve, reject) {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB недоступен"));
      return;
    }
    var req;
    try {
      req = indexedDB.open(name, version);
    } catch (e) {
      reject(e);
      return;
    }
    req.onupgradeneeded = function (ev) {
      try {
        upgrade(req.result, ev.oldVersion || 0);
      } catch (e) {
        /* пусто */
      }
    };
    req.onsuccess = function () {
      resolve(req.result);
    };
    req.onerror = function () {
      reject(req.error || new Error("не удалось открыть базу"));
    };
  });
}

function dbPut(db, store, key, value) {
  return new Promise(function (resolve, reject) {
    try {
      var tx = db.transaction(store, "readwrite");
      tx.objectStore(store).put({ key: key, value: value, at: Date.now() });
      tx.oncomplete = function () {
        resolve(true);
      };
      tx.onerror = function () {
        reject(tx.error || new Error("запись не удалась"));
      };
    } catch (e) {
      reject(e);
    }
  });
}
function dbGet(db, store, key) {
  return new Promise(function (resolve) {
    try {
      var tx = db.transaction(store, "readonly");
      var req = tx.objectStore(store).get(key);
      req.onsuccess = function () {
        resolve(req.result ? req.result.value : null);
      };
      req.onerror = function () {
        resolve(null);
      };
    } catch (e) {
      resolve(null);
    }
  });
}
function dbAll(db, store) {
  return new Promise(function (resolve) {
    try {
      var tx = db.transaction(store, "readonly");
      var req = tx.objectStore(store).getAll();
      req.onsuccess = function () {
        resolve((req.result || []).map(function (r) { return r.value; }));
      };
      req.onerror = function () {
        resolve([]);
      };
    } catch (e) {
      resolve([]);
    }
  });
}
function dbDelete(db, store, key) {
  return new Promise(function (resolve) {
    try {
      var tx = db.transaction(store, "readwrite");
      tx.objectStore(store).delete(key);
      tx.oncomplete = function () {
        resolve(true);
      };
      tx.onerror = function () {
        resolve(false);
      };
    } catch (e) {
      resolve(false);
    }
  });
}
function dbClear(db, store) {
  return new Promise(function (resolve) {
    try {
      var tx = db.transaction(store, "readwrite");
      tx.objectStore(store).clear();
      tx.oncomplete = function () {
        resolve(true);
      };
      tx.onerror = function () {
        resolve(false);
      };
    } catch (e) {
      resolve(false);
    }
  });
}

var APS_DB = null;
function openMainDb() {
  if (APS_DB) return Promise.resolve(APS_DB);
  return openDb("aps_main", 3, function (db, oldVersion) {
    if (!db.objectStoreNames.contains("journal")) db.createObjectStore("journal", { keyPath: "key" });
    if (!db.objectStoreNames.contains("candles")) db.createObjectStore("candles", { keyPath: "key" });
    if (!db.objectStoreNames.contains("models")) db.createObjectStore("models", { keyPath: "key" });
    if (!db.objectStoreNames.contains("music")) db.createObjectStore("music", { keyPath: "key" });
    if (!db.objectStoreNames.contains("video")) db.createObjectStore("video", { keyPath: "key" });
    if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "key" });
  }).then(function (db) {
    APS_DB = db;
    return db;
  }).catch(function () {
    return null;
  });
}

var FUN_DB = null;
function openFunDb() {
  /* Отдельная база для питомцев/игр: ошибки здесь не влияют на анализ. */
  if (FUN_DB) return Promise.resolve(FUN_DB);
  return openDb("aps_fun", 2, function (db) {
    if (!db.objectStoreNames.contains("pets")) db.createObjectStore("pets", { keyPath: "key" });
    if (!db.objectStoreNames.contains("game")) db.createObjectStore("game", { keyPath: "key" });
    if (!db.objectStoreNames.contains("lab")) db.createObjectStore("lab", { keyPath: "key" });
  }).then(function (db) {
    FUN_DB = db;
    return db;
  }).catch(function () {
    return null;
  });
}

function storageEstimate() {
  return new Promise(function (resolve) {
    try {
      if (navigator.storage && navigator.storage.estimate) {
        navigator.storage.estimate().then(function (e) {
          resolve({ usage: e.usage || 0, quota: e.quota || 0 });
        }).catch(function () {
          resolve({ usage: 0, quota: 0 });
        });
      } else resolve({ usage: 0, quota: 0 });
    } catch (e) {
      resolve({ usage: 0, quota: 0 });
    }
  });
}
function requestPersist() {
  try {
    if (navigator.storage && navigator.storage.persist) return navigator.storage.persist();
  } catch (e) {
    /* пусто */
  }
  return Promise.resolve(false);
}
