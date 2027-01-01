/* ==== MODULE: ui media ==== */
/* Музыка и видео: локальные файлы, отдельные хранилища, свой PRNG, свои обработчики ошибок.
   Развлечения не вызывают Twelve Data и не пишут в данные анализа, веса, уровни, сигналы,
   бэктест, калибровку и KeyPool. */
var MEDIA = {
  audio: null,
  audioCtx: null,
  source: null,
  analyser: null,
  filters: [],
  gain: null,
  tracks: [],
  current: -1,
  shuffle: false,
  repeat: "none",
  style: 1,
  vizRaf: null,
  videos: [],
  videoEl: null,
  videoUrl: null,
  currentVideo: -1,
  sleepAt: 0,
  duckTimer: null,
  eq: [0, 0, 0, 0, 0],
  pressing: null
};
var VIZ_STYLES = [
  "Винил", "Кассета", "Неон", "Кольцо", "Волны", "Галактика", "Радио", "Синтвейв", "Огонь", "Куб", "Аврора", "Стекло"
];
var EQ_FREQS = [60, 250, 1000, 4000, 12000];
var EQ_PRESETS = {
  "Плоско": [0, 0, 0, 0, 0],
  "Рок": [5, 3, -1, 2, 4],
  "Вокал": [-2, 1, 5, 3, 0],
  "Бас": [8, 5, 0, -1, -2]
};

function safeUrl(url) {
  try {
    return url ? new URL(url).protocol : "";
  } catch (e) {
    return "";
  }
}

function initMedia() {
  var fileAudio = $("fileAudio");
  if (fileAudio) {
    fileAudio.onchange = function () {
      addAudioFiles(Array.prototype.slice.call(fileAudio.files || []));
      fileAudio.value = "";
    };
  }
  var fileVideo = $("fileVideo");
  if (fileVideo) {
    fileVideo.onchange = function () {
      addVideoFiles(Array.prototype.slice.call(fileVideo.files || []));
      fileVideo.value = "";
    };
  }
  buildVizButtons();
  buildEq();
  loadTracksFromDb();
  var play = $("btnPlay");
  if (play) play.onclick = togglePlay;
  var next = $("btnNext");
  if (next) next.onclick = function () { playNext(1); };
  var prev = $("btnPrev");
  if (prev) prev.onclick = function () { playNext(-1); };
  var sh = $("btnShuffle");
  if (sh) {
    sh.onclick = function () {
      MEDIA.shuffle = !MEDIA.shuffle;
      sh.textContent = MEDIA.shuffle ? "Перемешать: да" : "Перемешать";
      toast(MEDIA.shuffle ? "Порядок случайный (только для музыки)" : "Порядок по списку");
    };
  }
  var rep = $("btnRepeat");
  if (rep) {
    rep.onclick = function () {
      MEDIA.repeat = MEDIA.repeat === "none" ? "all" : MEDIA.repeat === "all" ? "one" : "none";
      rep.textContent = "Повтор: " + (MEDIA.repeat === "none" ? "нет" : MEDIA.repeat === "all" ? "плейлист" : "трек");
    };
  }
  var vol = $("volume");
  if (vol) {
    vol.oninput = function () {
      if (MEDIA.gain && MEDIA.audioCtx) {
        try {
          MEDIA.gain.gain.value = Number(vol.value) / 100;
        } catch (e) {
          /* пусто */
        }
      }
      if (MEDIA.audio) MEDIA.audio.volume = Number(vol.value) / 100;
    };
  }
  var sleep = $("btnSleep");
  if (sleep) {
    sleep.onclick = function () {
      if (MEDIA.sleepAt) {
        MEDIA.sleepAt = 0;
        sleep.textContent = "Таймер сна";
        toast("Таймер сна отменён");
      } else {
        MEDIA.sleepAt = Date.now() + 30 * 60000;
        sleep.textContent = "Сон: 30 мин";
        toast("Музыка остановится через 30 минут");
      }
    };
  }
  var miniPlay = $("miniPlay");
  if (miniPlay) miniPlay.onclick = togglePlay;
  var miniNext = $("miniNext");
  if (miniNext) miniNext.onclick = function () { playNext(1); };
  setInterval(function () {
    if (MEDIA.sleepAt && Date.now() > MEDIA.sleepAt) {
      MEDIA.sleepAt = 0;
      if (MEDIA.audio) MEDIA.audio.pause();
      toast("Таймер сна: музыка остановлена");
    }
  }, 5000);
  document.addEventListener("aps:settings", function (ev) {
    if (ev.detail && ev.detail.key === "analysisOnly" && ev.detail.value) {
      if (MEDIA.audio) MEDIA.audio.pause();
      if (MEDIA.videoEl) MEDIA.videoEl.pause();
    }
  });
  document.addEventListener("aps:view", function (ev) {
    if (ev.detail.view !== "music" && MEDIA.styleRaf) {
      /* визуализатор скрыт — не рисуем */
    }
    if (ev.detail.view === "music") renderPlaylist();
  });
  document.addEventListener("aps:analysis-busy", function () {
    if (MEDIA.videoEl) MEDIA.videoEl.pause();
  });
}

/* ---------- Музыка ---------- */
function fmtDur(sec) {
  if (!isFinite(sec)) return "—";
  var m = Math.floor(sec / 60);
  var s = Math.round(sec % 60);
  return m + ":" + (s < 10 ? "0" : "") + s;
}

function parseId3(buffer) {
  /* Читаем только текст ID3v2 и обложку APIC, если они есть. Ошибки не критичны. */
  try {
    var view = new DataView(buffer);
    if (view.getUint8(0) !== 0x49 || view.getUint8(1) !== 0x44 || view.getUint8(2) !== 0x33) return null;
    var ver = view.getUint8(3);
    var size = ((view.getUint8(6) & 0x7f) << 21) | ((view.getUint8(7) & 0x7f) << 14) | ((view.getUint8(8) & 0x7f) << 7) | (view.getUint8(9) & 0x7f);
    var offset = 10;
    var end = Math.min(buffer.byteLength, 10 + size);
    var tags = {};
    var picture = null;
    while (offset + 10 < end) {
      var id = String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));
      if (!/^[A-Z0-9]{4}$/.test(id)) break;
      var fsize = ver === 4
        ? ((view.getUint8(offset + 4) & 0x7f) << 21) | ((view.getUint8(offset + 5) & 0x7f) << 14) | ((view.getUint8(offset + 6) & 0x7f) << 7) | (view.getUint8(offset + 7) & 0x7f)
        : view.getUint32(offset + 4);
      var start = offset + 10;
      if (fsize <= 0 || start + fsize > end) break;
      var bytes = new Uint8Array(buffer, start, fsize);
      if (id === "TIT2" || id === "TPE1") {
        var enc = bytes[0];
        var text = "";
        try {
          if (enc === 3) text = new TextDecoder("utf-8").decode(bytes.subarray(1)).replace(/\0+$/, "");
          else if (enc === 0) text = new TextDecoder("windows-1251").decode(bytes.subarray(1)).replace(/\0+$/, "");
          else if (enc === 1) text = new TextDecoder("utf-16").decode(bytes.subarray(1)).replace(/\0+$/, "");
        } catch (e) {
          text = "";
        }
        tags[id === "TIT2" ? "title" : "artist"] = text.trim();
      } else if (id === "APIC" && !picture) {
        var enc2 = bytes[0];
        var p = 1;
        while (p < bytes.length && bytes[p] !== 0) p++;
        p++;
        var mime = "";
        while (p < bytes.length && bytes[p] !== 0) {
          mime += String.fromCharCode(bytes[p]);
          p++;
        }
        p++;
        var imgStart = p + 1;
        var sub = bytes.subarray(imgStart);
        try {
          picture = URL.createObjectURL(new Blob([sub], { type: mime || "image/jpeg" }));
        } catch (e) {
          picture = null;
        }
      }
      offset = start + fsize;
    }
    tags.cover = picture;
    return tags;
  } catch (e) {
    return null;
  }
}

async function addAudioFiles(files) {
  if (!files.length) return;
  var db = await openMainDb();
  var est = await storageEstimate();
  var total = files.reduce(function (s, f) { return s + f.size; }, 0);
  if (est.quota && est.usage + total > est.quota * 0.9) {
    toast("Мало места: часть треков не сохранится");
  }
  requestPersist();
  for (var i = 0; i < files.length; i++) {
    var f = files[i];
    if (!/^audio\//.test(f.type || "")) continue;
    var track = { id: "t" + Date.now() + "_" + i, name: f.name.replace(/\.[^.]+$/, ""), size: f.size, type: f.type, addedAt: Date.now(), cover: null, artist: "" };
    try {
      var head = await f.slice(0, Math.min(f.size, 512 * 1024)).arrayBuffer();
      var tags = parseId3(head);
      if (tags) {
        if (tags.title) track.name = tags.title;
        if (tags.artist) track.artist = tags.artist;
        if (tags.cover) track.cover = tags.cover;
      }
    } catch (e) {
      /* метаданные не обязательны */
    }
    track.blob = f;
    track.url = URL.createObjectURL(f);
    MEDIA.tracks.push(track);
    if (db) {
      try {
        await dbPut(db, "music", track.id, { id: track.id, name: track.name, artist: track.artist, type: track.type, size: track.size, addedAt: track.addedAt, blob: f, cover: null });
      } catch (e) {
        toast("Трек не сохранён в базу: останется до перезагрузки");
      }
    }
  }
  renderPlaylist();
  toast("Добавлено треков: " + files.length);
}

async function loadTracksFromDb() {
  var db = await openMainDb();
  if (!db) return;
  var rows = await dbAll(db, "music");
  rows.sort(function (a, b) { return (a.addedAt || 0) - (b.addedAt || 0); });
  MEDIA.tracks = rows.map(function (r) {
    var url = null;
    try {
      url = r.blob ? URL.createObjectURL(r.blob) : null;
    } catch (e) {
      url = null;
    }
    return { id: r.id, name: r.name, artist: r.artist || "", url: url, size: r.size, addedAt: r.addedAt, cover: null };
  }).filter(function (t) { return t.url; });
  renderPlaylist();
}

function ensureAudio() {
  if (MEDIA.audio) return MEDIA.audio;
  var a = document.createElement("audio");
  a.preload = "metadata";
  a.crossOrigin = "anonymous";
  document.body.appendChild(a);
  MEDIA.audio = a;
  a.addEventListener("ended", function () {
    if (MEDIA.repeat === "one") {
      a.currentTime = 0;
      a.play().catch(function () {});
    } else playNext(1);
  });
  a.addEventListener("timeupdate", function () {
    var mini = $("miniSub");
    if (mini) mini.textContent = fmtDur(a.currentTime) + " / " + fmtDur(a.duration);
  });
  a.addEventListener("error", function () {
    toast("Не удалось воспроизвести трек: формат не поддержан браузером");
  });
  setupAudioGraph(a);
  return a;
}

function setupAudioGraph(a) {
  try {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    var ctx = new Ctx();
    var src = ctx.createMediaElementSource(a);
    var gain = ctx.createGain();
    gain.gain.value = Number(($("volume") && $("volume").value) || 70) / 100;
    MEDIA.filters = EQ_FREQS.map(function (freq, i) {
      var f = ctx.createBiquadFilter();
      f.type = i === 0 ? "lowshelf" : i === EQ_FREQS.length - 1 ? "highshelf" : "peaking";
      f.frequency.value = freq;
      f.Q.value = 1;
      f.gain.value = MEDIA.eq[i] || 0;
      return f;
    });
    var analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    var node = src;
    MEDIA.filters.forEach(function (f) {
      node.connect(f);
      node = f;
    });
    node.connect(gain);
    gain.connect(analyser);
    analyser.connect(ctx.destination);
    MEDIA.audioCtx = ctx;
    MEDIA.source = src;
    MEDIA.gain = gain;
    MEDIA.analyser = analyser;
    startViz();
  } catch (e) {
    /* Web Audio недоступен: раздел эквалайзера скрывается, музыка играет напрямую */
    var eq = $("eqPanel");
    if (eq) eq.hidden = true;
    var viz = document.querySelector(".visualizer-wrap");
    if (viz) viz.hidden = true;
  }
}

function renderPlaylist() {
  var list = $("playlist");
  var empty = $("musicEmpty");
  if (!list) return;
  clear(list);
  if (empty) empty.hidden = MEDIA.tracks.length > 0;
  MEDIA.tracks.forEach(function (t, i) {
    var row = mk("div", "track-row" + (i === MEDIA.current ? " on" : ""));
    var left = mk("div");
    left.appendChild(mk("div", null, t.name + (t.artist ? " — " + t.artist : "")));
    left.appendChild(mk("small", "hint", (t.size ? (t.size / 1048576).toFixed(1) + " МБ" : "") + (t.url ? "" : " · нет файла")));
    row.appendChild(left);
    var acts = mk("div", "acts");
    var play = mk("button", null, "▶");
    play.type = "button";
    play.onclick = function () {
      playTrack(i);
    };
    var del = mk("button", null, "✕");
    del.type = "button";
    del.setAttribute("aria-label", "Удалить трек");
    del.onclick = async function () {
      if (!window.confirm("Удалить трек «" + t.name + "»?")) return;
      try {
        if (t.url) URL.revokeObjectURL(t.url);
      } catch (e) {
        /* пусто */
      }
      MEDIA.tracks.splice(i, 1);
      var db = await openMainDb();
      if (db) await dbDelete(db, "music", t.id);
      if (MEDIA.current === i) {
        MEDIA.current = -1;
        if (MEDIA.audio) MEDIA.audio.pause();
      }
      renderPlaylist();
    };
    acts.appendChild(play);
    acts.appendChild(del);
    row.appendChild(acts);
    list.appendChild(row);
  });
}

function playTrack(i) {
  if (i < 0 || i >= MEDIA.tracks.length) return;
  if (MEDIA.videoEl && !MEDIA.videoEl.paused) MEDIA.videoEl.pause();
  var t = MEDIA.tracks[i];
  var a = ensureAudio();
  MEDIA.current = i;
  try {
    a.src = t.url;
    a.play().catch(function () {
      toast("Браузер заблокировал автозапуск: нажмите ▶ ещё раз");
    });
  } catch (e) {
    toast("Трек не открылся");
  }
  var meta = $("trackMeta");
  if (meta) meta.textContent = t.name + (t.artist ? " — " + t.artist : "") + " · " + (t.url ? "локальный файл" : "");
  var mini = $("miniPlayer");
  if (mini) mini.hidden = false;
  var mt = $("miniTitle");
  if (mt) mt.textContent = t.name;
  var ms = $("miniSub");
  if (ms) ms.textContent = "играет";
  var play = $("btnPlay");
  if (play) play.textContent = "⏸";
  try {
    if ("mediaSession" in navigator && navigator.mediaSession) {
      navigator.mediaSession.metadata = new window.MediaMetadata({ title: t.name, artist: t.artist || "Локальный файл", album: "Моя музыка" });
      navigator.mediaSession.setActionHandler("previoustrack", function () { playNext(-1); });
      navigator.mediaSession.setActionHandler("nexttrack", function () { playNext(1); });
    }
  } catch (e) {
    /* пусто */
  }
  renderPlaylist();
  if (MEDIA.audioCtx && MEDIA.audioCtx.state === "suspended") MEDIA.audioCtx.resume();
}

function togglePlay() {
  if (!MEDIA.tracks.length) {
    toast("Добавьте аудиофайлы");
    return;
  }
  var a = ensureAudio();
  if (!a.src) {
    playTrack(MEDIA.current >= 0 ? MEDIA.current : 0);
    return;
  }
  if (a.paused) {
    a.play().catch(function () {
      toast("Не удалось запустить воспроизведение");
    });
    var play = $("btnPlay");
    if (play) play.textContent = "⏸";
  } else {
    a.pause();
    var play2 = $("btnPlay");
    if (play2) play2.textContent = "▶";
  }
}

function playNext(step) {
  if (!MEDIA.tracks.length) return;
  var next;
  if (MEDIA.shuffle) {
    if (MEDIA.tracks.length === 1) next = 0;
    else {
      do {
        next = Math.floor(Math.random() * MEDIA.tracks.length);
      } while (next === MEDIA.current);
    }
  } else {
    next = MEDIA.current + step;
    if (next < 0) next = MEDIA.tracks.length - 1;
    if (next >= MEDIA.tracks.length) next = 0;
  }
  playTrack(next);
}

function duckMusic() {
  try {
    if (!MEDIA.gain || !MEDIA.audioCtx || !MEDIA.audio || MEDIA.audio.paused) return;
    var g = MEDIA.gain.gain;
    g.cancelScheduledValues(MEDIA.audioCtx.currentTime);
    g.setValueAtTime(g.value, MEDIA.audioCtx.currentTime);
    g.linearRampToValueAtTime(0.25, MEDIA.audioCtx.currentTime + 1.2);
    if (MEDIA.duckTimer) clearTimeout(MEDIA.duckTimer);
    MEDIA.duckTimer = setTimeout(function () {
      try {
        var vol = Number(($("volume") && $("volume").value) || 70) / 100;
        g.linearRampToValueAtTime(vol, MEDIA.audioCtx.currentTime + 2);
      } catch (e) {
        /* пусто */
      }
    }, 8000);
  } catch (e) {
    /* приглушение не критично */
  }
}

function buildVizButtons() {
  var host = $("vizStyles");
  if (!host) return;
  clear(host);
  VIZ_STYLES.forEach(function (name, i) {
    var b = mk("button", i + 1 === MEDIA.style ? "on" : "", String(i + 1));
    b.type = "button";
    b.title = name;
    b.setAttribute("aria-label", "Стиль " + name);
    b.onclick = function () {
      MEDIA.style = i + 1;
      APP.store.set("musicStyle", MEDIA.style);
      Array.prototype.forEach.call(host.children, function (c) {
        c.classList.remove("on");
      });
      b.classList.add("on");
      toast("Стиль плеера: " + name);
    };
    host.appendChild(b);
  });
  var saved = APP.store.get("musicStyle");
  if (saved) MEDIA.style = Number(saved) || 1;
}

function buildEq() {
  var host = $("eqBands");
  if (!host) return;
  clear(host);
  EQ_FREQS.forEach(function (freq, i) {
    var band = mk("div", "eq-band");
    var input = mk("input");
    input.type = "range";
    input.min = "-12";
    input.max = "12";
    input.step = "1";
    input.value = String(MEDIA.eq[i] || 0);
    input.oninput = function () {
      MEDIA.eq[i] = Number(input.value);
      if (MEDIA.filters[i]) {
        try {
          MEDIA.filters[i].gain.value = Number(input.value);
        } catch (e) {
          /* пусто */
        }
      }
    };
    band.appendChild(input);
    band.appendChild(mk("span", null, freq >= 1000 ? freq / 1000 + " кГц" : freq + " Гц"));
    host.appendChild(band);
  });
  var presets = $("eqPresets");
  if (presets) {
    clear(presets);
    Object.keys(EQ_PRESETS).forEach(function (name) {
      var b = mk("button", "chip" + (APP.store.get("eqPreset") === name ? " on" : ""), name);
      b.type = "button";
      b.onclick = function () {
        var vals = EQ_PRESETS[name];
        MEDIA.eq = vals.slice();
        APP.store.set("eqPreset", name);
        Array.prototype.forEach.call(host.children, function (band, i) {
          var input = band.querySelector("input");
          if (input) input.value = String(vals[i]);
        });
        MEDIA.filters.forEach(function (f, i) {
          try {
            f.gain.value = vals[i];
          } catch (e) {
            /* пусто */
          }
        });
        Array.prototype.forEach.call(presets.children, function (c) {
          c.classList.remove("on");
        });
        b.classList.add("on");
      };
      presets.appendChild(b);
    });
  }
}

function startViz() {
  var canvas = $("vizCanvas");
  if (!canvas || !MEDIA.analyser) return;
  var ctx2 = canvas.getContext("2d");
  if (!ctx2) return;
  var data = new Uint8Array(MEDIA.analyser.frequencyBinCount);
  function frame() {
    MEDIA.vizFrame = requestAnimationFrame(frame);
    if (document.hidden || APP.view !== "music") return;
    var rect = canvas.getBoundingClientRect();
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(rect.width * dpr)) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    }
    var w = rect.width;
    var h = rect.height;
    ctx2.setTransform(dpr, 0, 0, dpr, 0, 0);
    var css = getComputedStyle(document.documentElement);
    ctx2.clearRect(0, 0, w, h);
    ctx2.fillStyle = (css.getPropertyValue("--bg2") || "#0b0a1a").trim();
    ctx2.fillRect(0, 0, w, h);
    try {
      MEDIA.analyser.getByteFrequencyData(data);
    } catch (e) {
      return;
    }
    var accent = (css.getPropertyValue("--accent") || "#00f0ff").trim();
    var accent2 = (css.getPropertyValue("--accent-2") || "#ff2bd6").trim();
    var style = MEDIA.style;
    if (style === 1) {
      /* винил */
      var cxx = w / 2;
      var cyy = h / 2;
      var r = Math.min(w, h) * 0.34;
      ctx2.beginPath();
      ctx2.arc(cxx, cyy, r, 0, Math.PI * 2);
      ctx2.fillStyle = "rgba(20,20,26,0.95)";
      ctx2.fill();
      for (var i = 0; i < 20; i++) {
        ctx2.beginPath();
        ctx2.arc(cxx, cyy, r * (0.3 + i * 0.034), 0, Math.PI * 2);
        ctx2.strokeStyle = "rgba(255,255,255,0.05)";
        ctx2.stroke();
      }
      var avg = 0;
      for (var k = 0; k < data.length; k++) avg += data[k];
      avg /= data.length;
      var label = mk("span");
      ctx2.beginPath();
      ctx2.arc(cxx, cyy, r * 0.3 + (avg / 255) * 4, 0, Math.PI * 2);
      ctx2.fillStyle = accent;
      ctx2.fill();
      var ang = Date.now() / 900;
      ctx2.strokeStyle = accent2;
      ctx2.lineWidth = 3;
      ctx2.beginPath();
      ctx2.moveTo(cxx + Math.cos(ang) * r * 1.25, cyy + Math.sin(ang) * r * 1.25);
      ctx2.lineTo(cxx + Math.cos(ang) * r * 0.35, cyy + Math.sin(ang) * r * 0.35);
      ctx2.stroke();
    } else if (style === 2) {
      /* кассета */
      var bw = w * 0.26;
      var bh = h * 0.4;
      ctx2.fillStyle = "rgba(255,255,255,0.08)";
      ctx2.fillRect(w / 2 - bw, h / 2 - bh, bw * 2, bh * 2);
      [-1, 1].forEach(function (s, idx) {
        ctx2.beginPath();
        ctx2.arc(w / 2 + s * bw * 0.55, h / 2, bh * 0.35, 0, Math.PI * 2);
        ctx2.strokeStyle = idx ? accent2 : accent;
        ctx2.lineWidth = 2;
        ctx2.stroke();
        var a2 = Date.now() / 400;
        ctx2.beginPath();
        ctx2.moveTo(w / 2 + s * bw * 0.55, h / 2);
        ctx2.lineTo(w / 2 + s * bw * 0.55 + Math.cos(a2) * bh * 0.3, h / 2 + Math.sin(a2) * bh * 0.3);
        ctx2.stroke();
      });
      for (var b2 = 0; b2 < 24; b2++) {
        var val = data[b2 * 4] / 255;
        ctx2.fillStyle = accent;
        ctx2.globalAlpha = 0.6;
        ctx2.fillRect(w * 0.2 + b2 * (w * 0.6 / 24), h * 0.78 - val * h * 0.18, w * 0.6 / 30, val * h * 0.18);
        ctx2.globalAlpha = 1;
      }
    } else if (style === 4 || style === 11) {
      /* кольцо или аврора */
      var cx2 = w / 2;
      var cy2 = h / 2;
      var base = Math.min(w, h) * 0.18;
      for (var j = 0; j < 64; j++) {
        var v = data[j] / 255;
        var a3 = (j / 64) * Math.PI * 2 + Date.now() / 4000;
        var rr = base + v * Math.min(w, h) * 0.22;
        ctx2.beginPath();
        ctx2.arc(cx2 + Math.cos(a3) * rr, cy2 + Math.sin(a3) * rr, 1.5 + v * 3, 0, Math.PI * 2);
        ctx2.fillStyle = style === 11 ? (j % 2 ? accent2 : accent) : accent;
        ctx2.globalAlpha = 0.35 + v * 0.6;
        ctx2.fill();
      }
      ctx2.globalAlpha = 1;
    } else if (style === 5) {
      /* жидкие волны */
      for (var wv = 0; wv < 3; wv++) {
        ctx2.beginPath();
        for (var x = 0; x <= w; x += 4) {
          var idx = Math.floor((x / w) * data.length * 0.5);
          var amp = (data[idx] / 255) * (h * 0.16) * (1 - wv * 0.25);
          var y = h / 2 + Math.sin(x * 0.02 + Date.now() / 500 + wv) * amp;
          if (!x) ctx2.moveTo(x, y);
          else ctx2.lineTo(x, y);
        }
        ctx2.strokeStyle = wv % 2 ? accent2 : accent;
        ctx2.globalAlpha = 0.5 - wv * 0.12;
        ctx2.lineWidth = 2;
        ctx2.stroke();
        ctx2.globalAlpha = 1;
      }
    } else if (style === 6 || style === 11) {
      /* галактика частиц */
      ctx2.fillStyle = accent;
      for (var p2 = 0; p2 < 90; p2++) {
        var vv = data[p2 % data.length] / 255;
        var ang2 = p2 * 0.3 + Date.now() / 2500;
        var rad = Math.min(w, h) * (0.1 + (p2 % 12) / 40) * (0.8 + vv * 0.4);
        ctx2.globalAlpha = 0.25 + vv * 0.5;
        ctx2.beginPath();
        ctx2.arc(w / 2 + Math.cos(ang2) * rad, h / 2 + Math.sin(ang2) * rad, 1 + vv * 2, 0, Math.PI * 2);
        ctx2.fill();
      }
      ctx2.globalAlpha = 1;
    } else if (style === 7) {
      /* ретро-радио */
      ctx2.fillStyle = "rgba(255,255,255,0.06)";
      ctx2.fillRect(w * 0.1, h * 0.3, w * 0.8, h * 0.5);
      var needle = data[2] / 255;
      ctx2.strokeStyle = accent2;
      ctx2.lineWidth = 2;
      ctx2.beginPath();
      ctx2.moveTo(w * 0.2, h * 0.72);
      ctx2.lineTo(w * 0.2 + needle * w * 0.6, h * 0.72 - needle * h * 0.2);
      ctx2.stroke();
      ctx2.strokeStyle = accent;
      ctx2.beginPath();
      ctx2.arc(w * 0.5, h * 0.55, Math.min(w, h) * 0.18, Math.PI * 0.2, Math.PI * 0.8);
      ctx2.stroke();
    } else if (style === 8) {
      /* синтвейв-горизонт */
      for (var g2 = 0; g2 < 8; g2++) {
        ctx2.beginPath();
        ctx2.moveTo(0, h * 0.5 + g2 * g2 * 1.6);
        ctx2.lineTo(w, h * 0.5 + g2 * g2 * 1.6);
        ctx2.strokeStyle = accent2;
        ctx2.globalAlpha = 0.18;
        ctx2.stroke();
      }
      ctx2.globalAlpha = 1;
      for (var bx = 0; bx < 24; bx++) {
        var hh = (data[bx * 3] / 255) * h * 0.3;
        ctx2.fillStyle = accent;
        ctx2.fillRect(w * 0.08 + bx * (w * 0.84 / 24), h * 0.5 - hh, w * 0.84 / 30, hh);
      }
    } else if (style === 9) {
      /* огненный эквалайзер */
      for (var bx2 = 0; bx2 < 32; bx2++) {
        var v3 = data[bx2 * 2] / 255;
        var grad = ctx2.createLinearGradient(0, h, 0, h * (1 - v3));
        grad.addColorStop(0, accent2);
        grad.addColorStop(1, accent);
        ctx2.fillStyle = grad;
        ctx2.fillRect(w * 0.05 + bx2 * (w * 0.9 / 32), h * 0.92 - v3 * h * 0.8, w * 0.9 / 36, v3 * h * 0.8);
      }
    } else if (style === 10) {
      /* 3D-куб из столбиков */
      for (var c3 = 0; c3 < 10; c3++) {
        var v4 = data[c3 * 6] / 255;
        var x3 = w * 0.1 + c3 * (w * 0.8 / 10);
        var hhh = v4 * h * 0.5 + 4;
        ctx2.fillStyle = accent;
        ctx2.globalAlpha = 0.75;
        ctx2.fillRect(x3, h * 0.8 - hhh, w * 0.8 / 14, hhh);
        ctx2.globalAlpha = 0.4;
        ctx2.fillStyle = accent2;
        ctx2.fillRect(x3 + 4, h * 0.8 - hhh - 4, w * 0.8 / 14, 4);
      }
      ctx2.globalAlpha = 1;
    } else {
      /* стеклянная обложка с неоновым спектром */
      for (var bx3 = 0; bx3 < 48; bx3++) {
        var v5 = data[bx3] / 255;
        ctx2.fillStyle = bx3 % 2 ? accent2 : accent;
        ctx2.globalAlpha = 0.4 + v5 * 0.5;
        ctx2.fillRect(w * 0.05 + bx3 * (w * 0.9 / 48), h * 0.5 - v5 * h * 0.38, w * 0.9 / 56, v5 * h * 0.76);
      }
      ctx2.globalAlpha = 1;
    }
  }
  if (MEDIA.vizFrame) cancelAnimationFrame(MEDIA.vizFrame);
  frame();
}

/* ---------- Видео ---------- */
async function addVideoFiles(files) {
  if (!files.length) return;
  var grid = $("videoGrid");
  var empty = $("videoEmpty");
  if (empty) empty.hidden = true;
  for (var i = 0; i < files.length; i++) {
    var f = files[i];
    if (!/^video\//.test(f.type || "")) {
      toast("Файл «" + f.name + "» не похож на видео");
      continue;
    }
    var item = {
      id: "v" + Date.now() + "_" + i,
      name: f.name.replace(/\.[^.]+$/, ""),
      size: f.size,
      type: f.type,
      addedAt: Date.now(),
      blob: f,
      url: URL.createObjectURL(f),
      thumb: null,
      duration: 0
    };
    MEDIA.videos.push(item);
    renderVideoGrid();
    captureThumb(item);
  }
  toast("Добавлено видео: " + files.length);
}

function captureThumb(item) {
  try {
    var v = document.createElement("video");
    v.src = item.url;
    v.muted = true;
    v.preload = "metadata";
    v.onloadedmetadata = function () {
      item.duration = v.duration || 0;
      try {
        v.currentTime = Math.min(1.5, (v.duration || 2) / 3);
      } catch (e) {
        /* пусто */
      }
    };
    v.onseeked = function () {
      try {
        var c = document.createElement("canvas");
        c.width = 320;
        c.height = 180;
        c.getContext("2d").drawImage(v, 0, 0, 320, 180);
        item.thumb = c.toDataURL("image/jpeg", 0.6);
      } catch (e) {
        item.thumb = null;
      }
      renderVideoGrid();
    };
    v.onerror = function () {
      item.broken = true;
      renderVideoGrid();
    };
  } catch (e) {
    /* превью не обязательно */
  }
}

function renderVideoGrid() {
  var grid = $("videoGrid");
  if (!grid) return;
  clear(grid);
  var empty = $("videoEmpty");
  if (empty) empty.hidden = MEDIA.videos.length > 0;
  MEDIA.videos.forEach(function (item, idx) {
    var btn = mk("button", "video-item");
    btn.type = "button";
    var thumb = mk("div", "video-thumb");
    if (item.thumb) {
      var img = document.createElement("img");
      img.src = item.thumb;
      img.alt = "";
      thumb.appendChild(img);
    } else thumb.textContent = item.broken ? "формат не поддержан" : "превью…";
    btn.appendChild(thumb);
    var meta = mk("div", "meta");
    meta.appendChild(mk("span", null, item.name));
    meta.appendChild(mk("small", null, fmtDur(item.duration) + " · " + (item.size / 1048576).toFixed(1) + " МБ"));
    var progress = getVideoProgress(item.id);
    if (progress > 0 && item.duration) {
      var bar = mk("div", "progress");
      var fill = mk("div", "progress-fill");
      fill.style.width = Math.min(100, (progress / item.duration) * 100) + "%";
      bar.appendChild(fill);
      meta.appendChild(bar);
    }
    btn.appendChild(meta);
    btn.onclick = function () {
      playVideo(idx);
    };
    grid.appendChild(btn);
  });
}

function getVideoProgress(id) {
  try {
    return Number(window.localStorage.getItem("aps.video." + id) || 0);
  } catch (e) {
    return 0;
  }
}
function setVideoProgress(id, t) {
  try {
    window.localStorage.setItem("aps.video." + id, String(t));
  } catch (e) {
    /* пусто */
  }
}

function playVideo(idx) {
  var item = MEDIA.videos[idx];
  if (!item) return;
  if (MEDIA.audio && !MEDIA.audio.paused) MEDIA.audio.pause();
  MEDIA.currentVideo = idx;
  var card = $("videoPlayerCard");
  if (card) card.hidden = false;
  var el = $("videoEl");
  if (!el) return;
  MEDIA.videoEl = el;
  try {
    el.src = item.url;
    el.load();
    var saved = getVideoProgress(item.id);
    el.currentTime = saved > 5 ? saved : 0;
    el.play().catch(function () {
      toast("Нажмите ▶ для запуска видео");
    });
  } catch (e) {
    toast("Видео не открылось: формат не поддержан");
  }
  var title = $("videoTitle");
  if (title) title.textContent = item.name + (item.broken ? " · формат не поддержан" : "");
  var overlay = $("videoOverlay");
  if (overlay) overlay.textContent = "";
  wireVideoOnce();
  el.onsubtitle = null;
  var subInput = $("fileSubs");
  if (!subInput) {
    var sub = mk("input");
    sub.type = "file";
    sub.accept = ".vtt,.srt,text/vtt";
    sub.id = "fileSubs";
    sub.hidden = true;
    sub.onchange = function () {
      attachSubtitles(sub.files && sub.files[0]);
      sub.value = "";
    };
    var label = mk("label", "ctrl", "Субтитры");
    label.setAttribute("for", "fileSubs");
    var controls = document.querySelector(".video-controls");
    if (controls) {
      controls.appendChild(label);
      controls.appendChild(sub);
    }
  }
}

function attachSubtitles(file) {
  if (!file) return;
  var el = $("videoEl");
  if (!el) return;
  var path = String(file.name).toLowerCase();
  var track = document.getElementById("subsTrack");
  if (track) track.remove();
  if (/\.srt$/.test(path)) {
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result || "");
      var vtt = "WEBVTT\n\n" + text.replace(/\r/g, "").replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
      addTrackEl(new Blob([vtt], { type: "text/vtt" }));
    };
    reader.readAsText(file);
  } else {
    addTrackEl(file);
  }
  function addTrackEl(blob) {
    var url = URL.createObjectURL(blob);
    var t = document.createElement("track");
    t.id = "subsTrack";
    t.kind = "subtitles";
    t.label = "Субтитры";
    t.srclang = "ru";
    t.src = url;
    t.default = true;
    el.appendChild(t);
    toast("Субтитры подключены");
  }
}

var videoWired = false;
function wireVideoOnce() {
  if (videoWired) return;
  videoWired = true;
  var el = $("videoEl");
  if (!el) return;
  var bPlay = $("btnVidPlay");
  if (bPlay) {
    bPlay.onclick = function () {
      if (el.paused) el.play().catch(function () {});
      else el.pause();
    };
  }
  el.onplay = function () {
    if (bPlay) bPlay.textContent = "Пауза";
    if (MEDIA.audio && !MEDIA.audio.paused) MEDIA.audio.pause();
  };
  el.onpause = function () {
    if (bPlay) bPlay.textContent = "Играть";
  };
  var bBack = $("btnVidBack");
  if (bBack) bBack.onclick = function () { el.currentTime = Math.max(0, el.currentTime - 10); };
  var bFwd = $("btnVidFwd");
  if (bFwd) bFwd.onclick = function () { el.currentTime = Math.min(el.duration || 0, el.currentTime + 10); };
  var bMute = $("btnVidMute");
  if (bMute) {
    bMute.onclick = function () {
      el.muted = !el.muted;
      bMute.textContent = el.muted ? "Без звука" : "Звук";
    };
  }
  var speed = $("vidSpeed");
  if (speed) speed.onchange = function () { el.playbackRate = Number(speed.value); };
  var bFull = $("btnVidFull");
  if (bFull) {
    bFull.onclick = function () {
      try {
        if (el.requestFullscreen) el.requestFullscreen();
        else if (el.webkitEnterFullscreen) el.webkitEnterFullscreen();
        else toast("Полный экран недоступен");
      } catch (e) {
        toast("Полный экран недоступен");
      }
    };
  }
  var bClose = $("btnVidClose");
  if (bClose) {
    bClose.onclick = function () {
      var card = $("videoPlayerCard");
      if (card) card.hidden = true;
      el.pause();
    };
  }
  el.ontimeupdate = function () {
    if (!el.duration) return;
    var fill = $("vidProgress");
    if (fill) fill.style.width = ((el.currentTime / el.duration) * 100).toFixed(1) + "%";
    if (MEDIA.currentVideo >= 0) setVideoProgress(MEDIA.videos[MEDIA.currentVideo].id, el.currentTime);
  };
  el.onerror = function () {
    var hint = $("videoHint");
    if (hint) hint.textContent = "Этот формат браузер не поддерживает. Надёжнее всего MP4 (H.264 + AAC).";
    toast("Формат видео не поддержан");
  };
  var lastTap = 0;
  var stage = $("videoStage");
  if (stage) {
    stage.addEventListener("click", function (ev) {
      var now = Date.now();
      if (now - lastTap < 300) {
        var rect = stage.getBoundingClientRect();
        if (ev.clientX < rect.left + rect.width / 2) el.currentTime = Math.max(0, el.currentTime - 10);
        else el.currentTime = Math.min(el.duration || 0, el.currentTime + 10);
        lastTap = 0;
      } else lastTap = now;
    });
    var ty = 0;
    stage.addEventListener("touchstart", function (ev) {
      ty = ev.touches[0].clientY;
    }, { passive: true });
    stage.addEventListener("touchend", function (ev) {
      var dy = (ev.changedTouches[0] || {}).clientY - ty;
      if (dy > 90) {
        var card = $("videoPlayerCard");
        if (card) card.hidden = true;
        el.pause();
        var mini = $("miniPlayer");
        if (mini) mini.hidden = false;
      }
    }, { passive: true });
  }
}
