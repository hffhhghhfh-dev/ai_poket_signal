/* ==== MODULE: ui chart ==== */
/* График: Lightweight Charts 4.1.3, если CDN доступен; иначе — собственный Canvas-график
   с теми же слоями (свечи, EMA, Bollinger, зоны S/R, развороты, BOS/CHoCH, сигналы). */
var LWC_URL = "https://unpkg.com/lightweight-charts@4.1.3/dist/lightweight-charts.standalone.production.js";

function createChartController(canvas, opts) {
  var opt = opts || {};
  var ctx = canvas.getContext("2d");
  var state = {
    candles: [],
    result: null,
    ema: null,
    bb: null,
    zonesSup: [],
    zonesRes: [],
    turns: [],
    events: [],
    view: { start: 0, count: 120 },
    hover: null,
    layers: { ema: true, bb: false, zones: true, turns: true, structure: false, signals: false },
    lwc: null,
    drag: null,
    pinch: null
  };
  var w = 600;
  var h = 320;
  var dpr = 1;

  function resize() {
    try {
      var rect = canvas.getBoundingClientRect();
      var cssW = Math.max(240, Math.round(rect.width || 320));
      var cssH = Math.max(160, Math.round(rect.height || cssW * 0.56));
      dpr = Math.min(2.5, Math.max(1, window.devicePixelRatio || 1));
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      w = cssW;
      h = cssH;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    } catch (e) {
      /* пусто */
    }
  }

  function visible() {
    var n = state.candles.length;
    var start = Math.max(0, Math.min(n - 5, state.view.start));
    var count = Math.max(10, Math.min(n - start, state.view.count));
    return { start: start, end: start + count, count: count };
  }

  function priceRange(start, end) {
    var lo = Infinity;
    var hi = -Infinity;
    for (var i = start; i < end; i++) {
      var c = state.candles[i];
      if (!c) continue;
      if (c.l < lo) lo = c.l;
      if (c.h > hi) hi = c.h;
    }
    if (!isFinite(lo) || !isFinite(hi)) {
      lo = 0;
      hi = 1;
    }
    var pad = (hi - lo) * 0.08 || 0.001;
    return { lo: lo - pad, hi: hi + pad };
  }

  function computeOverlays() {
    var candles = state.candles;
    if (!candles.length) return;
    var closes = Float64Array.from(candles.map(function (c) { return c.c; }));
    var highs = Float64Array.from(candles.map(function (c) { return c.h; }));
    var lows = Float64Array.from(candles.map(function (c) { return c.l; }));
    state.ema = { e9: ema(closes, 9), e21: ema(closes, 21), e50: ema(closes, 50) };
    state.bb = bollinger(closes, 20, 2);
    try {
      var atrArr = atr(highs, lows, closes, 14);
      var k = state.result && (state.result.interval === "1min" || state.result.interval === "5min" || state.result.interval === "15min") ? 5 : 4;
      var swings = findSwings(highs, lows, k);
      var i = candles.length - 1;
      var zones = buildZonesAt(swings, atrArr, i, 1);
      state.zonesSup = (zones.support || []).slice(0, 3);
      state.zonesRes = (zones.resistance || []).slice(0, 3);
      state.turns = reversalPoints(swings, bosChoch(candles, swings, atrArr, i) ? [] : [], i).slice(-12);
      var structureEvents = bosChoch(candles, swings, atrArr, i);
      state.events = (structureEvents || []).slice(-12);
    } catch (e) {
      state.zonesSup = [];
      state.zonesRes = [];
      state.turns = [];
      state.events = [];
    }
  }

  function draw() {
    ctx.clearRect(0, 0, w, h);
    var css = getComputedStyle(document.documentElement);
    var bg = css.getPropertyValue("--bg2") || "#0b0a1a";
    var line = css.getPropertyValue("--line") || "rgba(255,255,255,0.12)";
    var text3 = css.getPropertyValue("--text-3") || "rgba(255,255,255,0.4)";
    var buy = css.getPropertyValue("--buy") || "#00ff9c";
    var sell = css.getPropertyValue("--sell") || "#ff3b6b";
    var accent = css.getPropertyValue("--accent") || "#00f0ff";
    ctx.fillStyle = bg.trim();
    ctx.fillRect(0, 0, w, h);
    if (!state.candles.length) return;
    var v = visible();
    var pr = priceRange(v.start, v.end);
    var padRight = 58;
    var plotW = Math.max(40, w - padRight);
    var barW = plotW / v.count;
    function yOf(price) {
      return h - 18 - ((price - pr.lo) / (pr.hi - pr.lo)) * (h - 28);
    }
    function xOf(idx) {
      return ((idx - v.start) + 0.5) * barW;
    }
    /* сетка и цены */
    ctx.strokeStyle = line.trim();
    ctx.fillStyle = text3.trim();
    ctx.font = "10px ui-monospace, monospace";
    ctx.lineWidth = 1;
    for (var g = 0; g <= 4; g++) {
      var price = pr.lo + ((pr.hi - pr.lo) * g) / 4;
      var y = yOf(price);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();
      ctx.fillText(price.toFixed(price > 100 ? 2 : 5), plotW + 4, y + 3);
    }
    /* зоны */
    if (state.layers.zones) {
      [{ list: state.zonesRes, color: sell }, { list: state.zonesSup, color: buy }].forEach(function (group) {
        group.list.forEach(function (z) {
          if (!z) return;
          var top = yOf(Math.max(z.high, z.low));
          var bot = yOf(Math.min(z.high, z.low));
          ctx.fillStyle = "rgba(255,255,255,0.06)";
          ctx.fillRect(0, top, plotW, Math.max(2, bot - top));
          ctx.strokeStyle = group.color.trim();
          ctx.globalAlpha = 0.35;
          ctx.strokeRect(0, top, plotW, Math.max(2, bot - top));
          ctx.globalAlpha = 1;
          ctx.fillStyle = group.color.trim();
          ctx.fillText("★" + (z.stars || 1), plotW - 22, top - 2);
        });
      });
    }
    /* Bollinger */
    if (state.layers.bb && state.bb) {
      [state.bb.upper, state.bb.lower].forEach(function (arr) {
        ctx.beginPath();
        var started = false;
        for (var i = v.start; i < v.end; i++) {
          var val = arr[i];
          if (!isNum(val)) continue;
          var xx = xOf(i);
          var yy = yOf(val);
          if (!started) {
            ctx.moveTo(xx, yy);
            started = true;
          } else ctx.lineTo(xx, yy);
        }
        ctx.strokeStyle = accent.trim();
        ctx.globalAlpha = 0.22;
        ctx.stroke();
        ctx.globalAlpha = 1;
      });
    }
    /* свечи */
    state.turns = state.turns || [];
    for (var i = v.start; i < v.end; i++) {
      var c = state.candles[i];
      if (!c) continue;
      var up = c.c >= c.o;
      var col = up ? buy.trim() : sell.trim();
      var x = xOf(i);
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = Math.max(1, Math.min(2, barW * 0.12));
      ctx.beginPath();
      ctx.moveTo(x, yOf(c.h));
      ctx.lineTo(x, yOf(c.l));
      ctx.stroke();
      var bw = Math.max(1.2, barW * 0.62);
      var yo = yOf(c.o);
      var yc = yOf(c.c);
      ctx.fillRect(x - bw / 2, Math.min(yo, yc), bw, Math.max(1, Math.abs(yc - yo)));
    }
    /* EMA */
    if (state.layers.ema && state.ema) {
      [
        [state.ema.e9, accent.trim(), 0.9],
        [state.ema.e21, sell.trim(), 0.7],
        [state.ema.e50, buy.trim(), 0.7]
      ].forEach(function (pair) {
        var arr = pair[0];
        ctx.beginPath();
        var started = false;
        for (var i = v.start; i < v.end; i++) {
          if (!isNum(arr[i])) continue;
          var xx = xOf(i);
          var yy = yOf(arr[i]);
          if (!started) {
            ctx.moveTo(xx, yy);
            started = true;
          } else ctx.lineTo(xx, yy);
        }
        ctx.strokeStyle = pair[1];
        ctx.globalAlpha = pair[2];
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.globalAlpha = 1;
      });
    }
    /* развороты */
    if (state.layers.turns) {
      (state.turns || []).forEach(function (t) {
        if (!t || t.i < v.start || t.i >= v.end) return;
        var c = state.candles[t.i];
        if (!c) return;
        var x = xOf(t.i);
        ctx.fillStyle = t.side > 0 ? buy.trim() : sell.trim();
        ctx.font = "12px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(t.side > 0 ? "▲" : "▼", x, t.side > 0 ? yOf(c.l) + 14 : yOf(c.h) - 6);
        if (!t.confirmed) {
          ctx.globalAlpha = 0.5;
          ctx.fillText("·", x, t.side > 0 ? yOf(c.l) + 24 : yOf(c.h) - 16);
          ctx.globalAlpha = 1;
        }
        ctx.textAlign = "left";
      });
    }
    /* структура */
    if (state.layers.structure) {
      (state.events || []).forEach(function (ev) {
        if (!ev || ev.i < v.start || ev.i >= v.end) return;
        var c = state.candles[ev.i];
        if (!c) return;
        ctx.fillStyle = ev.dir > 0 ? buy.trim() : sell.trim();
        ctx.font = "9px ui-monospace, monospace";
        ctx.fillText(String(ev.type || "BOS"), xOf(ev.i) - 10, ev.dir > 0 ? yOf(c.l) + 26 : yOf(c.h) - 18);
      });
    }
    /* перекрестие */
    if (state.hover != null) {
      var hc = state.candles[state.hover];
      if (hc) {
        var hx = xOf(state.hover);
        ctx.strokeStyle = accent.trim();
        ctx.globalAlpha = 0.4;
        ctx.beginPath();
        ctx.moveTo(hx, 0);
        ctx.lineTo(hx, h);
        ctx.stroke();
        ctx.globalAlpha = 1;
        var label =
          fmtTime(hc.t) + "  O " + fmtPriceShort(hc.o, state.result ? state.result.symbol : "") +
          " H " + fmtPriceShort(hc.h, state.result ? state.result.symbol : "") +
          " L " + fmtPriceShort(hc.l, state.result ? state.result.symbol : "") +
          " C " + fmtPriceShort(hc.c, state.result ? state.result.symbol : "");
        ctx.fillStyle = "rgba(0,0,0,0.55)";
        var tw = ctx.measureText(label).width + 12;
        ctx.fillRect(4, 4, tw, 18);
        ctx.fillStyle = text3.trim();
        ctx.fillText(label, 10, 17);
      }
    }
    var legend = $("chartLegend");
    if (legend) {
      legend.textContent =
        "свечей " + state.candles.length + " · видно " + v.count + " · " +
        "EMA 9/21/50" + (state.layers.bb ? " · Bollinger 20/2" : "") +
        (state.layers.zones ? " · зоны " + (state.zonesSup.length + state.zonesRes.length) : "") +
        (state.layers.turns ? " · развороты " + (state.turns || []).length : "");
    }
  }

  function attach() {
    canvas.addEventListener("wheel", function (ev) {
      ev.preventDefault();
      var f = ev.deltaY > 0 ? 1.15 : 0.87;
      state.view.count = Math.max(20, Math.min(state.candles.length || 20, Math.round(state.view.count * f)));
      draw();
    }, { passive: false });
    canvas.addEventListener("pointerdown", function (ev) {
      if (ev.pointerType === "touch" && ev.isPrimary) {
        state.drag = { x: ev.clientX, start: state.view.start, moved: 0 };
        return;
      }
      state.drag = { x: ev.clientX, start: state.view.start, moved: 0 };
      try {
        canvas.setPointerCapture(ev.pointerId);
      } catch (e) {
        /* пусто */
      }
    });
    canvas.addEventListener("pointermove", function (ev) {
      var rect = canvas.getBoundingClientRect();
      var v = visible();
      var idx = v.start + Math.round(((ev.clientX - rect.left) / rect.width) * v.count);
      state.hover = Math.max(v.start, Math.min(v.end - 1, idx));
      if (state.drag) {
        var dx = ev.clientX - state.drag.x;
        state.drag.moved = Math.abs(dx);
        var shift = Math.round((dx / rect.width) * v.count);
        state.view.start = Math.max(0, Math.min(state.candles.length - v.count, state.drag.start - shift));
      }
      draw();
    });
    canvas.addEventListener("pointerup", function () {
      state.drag = null;
    });
    canvas.addEventListener("pointerleave", function () {
      state.hover = null;
      state.drag = null;
      draw();
    });
    /* pinch */
    canvas.addEventListener("touchmove", function (ev) {
      if (ev.touches.length !== 2) return;
      var d = Math.hypot(ev.touches[0].clientX - ev.touches[1].clientX, ev.touches[0].clientY - ev.touches[1].clientY);
      if (state.pinch) {
        var ratio = state.pinch / d;
        state.view.count = Math.max(20, Math.min(state.candles.length || 20, Math.round(state.view.count * ratio)));
        state.pinch = d;
        draw();
      } else state.pinch = d;
    }, { passive: true });
    canvas.addEventListener("touchend", function () {
      state.pinch = null;
    });
  }

  /* Lightweight Charts, если библиотека доступна: тот же набор слоёв через price lines и markers. */
  function tryLwc() {
    if (!window.LightweightCharts || !window.LightweightCharts.createChart) return false;
    try {
      var host = canvas.parentElement;
      var div = document.createElement("div");
      div.style.cssText = "position:absolute;inset:0";
      host.appendChild(div);
      var css = getComputedStyle(document.documentElement);
      var chart = window.LightweightCharts.createChart(div, {
        width: host.clientWidth,
        height: host.clientHeight || 260,
        layout: {
          background: { color: css.getPropertyValue("--bg2").trim() || "#0b0a1a" },
          textColor: css.getPropertyValue("--text-2").trim() || "#ccc"
        },
        grid: { vertLines: { color: css.getPropertyValue("--line").trim() }, horzLines: { color: css.getPropertyValue("--line").trim() } },
        rightPriceScale: { borderColor: css.getPropertyValue("--line").trim() },
        timeScale: { borderColor: css.getPropertyValue("--line").trim(), timeVisible: true, secondsVisible: false }
      });
      var series = chart.addCandlestickSeries({
        upColor: css.getPropertyValue("--buy").trim(),
        downColor: css.getPropertyValue("--sell").trim(),
        borderVisible: false,
        wickUpColor: css.getPropertyValue("--buy").trim(),
        wickDownColor: css.getPropertyValue("--sell").trim()
      });
      var ema9 = chart.addLineSeries({ color: css.getPropertyValue("--accent").trim(), lineWidth: 1 });
      var ema21 = chart.addLineSeries({ color: css.getPropertyValue("--sell").trim(), lineWidth: 1 });
      var ema50 = chart.addLineSeries({ color: css.getPropertyValue("--buy").trim(), lineWidth: 1 });
      state.lwc = { chart: chart, div: div, series: series, ema9: ema9, ema21: ema21, ema50: ema50, lines: [], markers: [] };
      canvas.style.display = "none";
      var ro = new ResizeObserver(function () {
        try {
          chart.applyOptions({ width: host.clientWidth, height: host.clientHeight || 260 });
        } catch (e) {
          /* пусто */
        }
      });
      ro.observe(host);
      return true;
    } catch (e) {
      state.lwc = null;
      canvas.style.display = "";
      return false;
    }
  }

  function renderLwc() {
    var l = state.lwc;
    if (!l || !state.candles.length) return;
    var data = state.candles.map(function (c) {
      return { time: Math.floor(c.t / 1000), open: c.o, high: c.h, low: c.l, close: c.c };
    });
    l.series.setData(data);
    if (state.ema) {
      function line(arr) {
        var out = [];
        for (var i = 0; i < arr.length; i++) if (isNum(arr[i])) out.push({ time: Math.floor(state.candles[i].t / 1000), value: arr[i] });
        return out;
      }
      l.ema9.setData(line(state.ema.e9));
      l.ema21.setData(line(state.ema.e21));
      l.ema50.setData(line(state.ema.e50));
    }
    l.lines.forEach(function (pl) {
      try {
        l.series.removePriceLine(pl);
      } catch (e) {
        /* пусто */
      }
    });
    l.lines = [];
    if (state.layers.zones) {
      var css = getComputedStyle(document.documentElement);
      state.zonesSup.concat(state.zonesRes).forEach(function (z, i) {
        try {
          l.lines.push(
            l.series.createPriceLine({
              price: (z.high + z.low) / 2,
              color: i < state.zonesSup.length ? css.getPropertyValue("--buy").trim() : css.getPropertyValue("--sell").trim(),
              lineWidth: 1,
              lineStyle: 2,
              axisLabelVisible: true,
              title: "★" + (z.stars || 1)
            })
          );
        } catch (e) {
          /* пусто */
        }
      });
    }
    var markers = [];
    if (state.layers.turns) {
      (state.turns || []).forEach(function (t) {
        var c = state.candles[t.i];
        if (!c) return;
        markers.push({ time: Math.floor(c.t / 1000), position: t.side > 0 ? "belowBar" : "aboveBar", color: t.side > 0 ? "#2ee59d" : "#ff5470", shape: t.side > 0 ? "arrowUp" : "arrowDown", text: t.confirmed ? "" : "кандидат" });
      });
    }
    if (state.layers.structure) {
      (state.events || []).forEach(function (ev) {
        var c = state.candles[ev.i];
        if (!c) return;
        markers.push({ time: Math.floor(c.t / 1000), position: "aboveBar", color: "#9aa4b2", shape: "circle", text: String(ev.type || "BOS") });
      });
    }
    try {
      l.series.setMarkers(markers.sort(function (a, b) { return a.time - b.time; }));
    } catch (e) {
      /* пусто */
    }
  }

  function setData(candles, result) {
    state.candles = candles || [];
    state.result = result || null;
    state.view = { start: Math.max(0, state.candles.length - 120), count: Math.min(120, state.candles.length || 120) };
    computeOverlays();
    var empty = $("chartEmpty");
    if (empty) empty.hidden = state.candles.length > 0;
    if (state.lwc) renderLwc();
    else draw();
  }

  attach();
  resize();
  return {
    setData: setData,
    redraw: function () {
      if (state.lwc) renderLwc();
      else draw();
    },
    setLayer: function (name, on) {
      state.layers[name] = !!on;
      if (state.lwc) renderLwc();
      else draw();
    },
    toLast: function () {
      state.view.start = Math.max(0, state.candles.length - state.view.count);
      if (state.lwc) {
        try {
          state.lwc.chart.timeScale().scrollToRealTime();
        } catch (e) {
          /* пусто */
        }
      } else draw();
    },
    resize: resize,
    tryLwc: tryLwc,
    state: state
  };
}

function initChart() {
  var canvas = $("chartCanvas");
  if (!canvas) return;
  APP.chart = createChartController(canvas);
  var loaded = false;
  function loadLwc() {
    if (loaded || typeof document === "undefined") return;
    loaded = true;
    try {
      var s = document.createElement("script");
      s.src = LWC_URL;
      s.async = true;
      s.onload = function () {
        if (APP.chart && APP.chart.state.candles.length) {
          if (APP.chart.tryLwc()) APP.chart.setData(APP.chart.state.candles, APP.chart.state.result);
        }
      };
      s.onerror = function () {
        /* CDN недоступен: остаётся Canvas-график */
      };
      document.head.appendChild(s);
    } catch (e) {
      /* пусто */
    }
  }
  loadLwc();
  var host = $("chartLayers");
  if (host) {
    Array.prototype.forEach.call(host.children, function (b) {
      b.onclick = function () {
        var layer = b.getAttribute("data-layer");
        var on = !b.classList.contains("on");
        b.classList.toggle("on", on);
        APP.chart.setLayer(layer, on);
        APP.store.set("chartLayers", Object.assign({}, APP.store.get("chartLayers") || {}, (function () {
          var o = {};
          o[layer] = on;
          return o;
        })()));
      };
      var saved = (APP.store.get("chartLayers") || {})[b.getAttribute("data-layer")];
      if (saved != null) {
        b.classList.toggle("on", !!saved);
        APP.chart.setLayer(b.getAttribute("data-layer"), !!saved);
      }
    });
  }
  var last = $("btnChartLast");
  if (last) last.onclick = function () { APP.chart.toLast(); };
  var full = $("btnChartFull");
  if (full) {
    full.onclick = function () {
      var hostEl = $("chartHost");
      if (!hostEl) return;
      function pseudo() {
        var on = hostEl.classList.toggle("chart-pseudo-full");
        if (full) full.textContent = on ? "Выйти из полного экрана" : "Полный экран";
        if (on) toast("Полный экран недоступен: используется увеличенный вид");
      }
      if (hostEl.classList.contains("chart-pseudo-full")) { pseudo(); return; }
      if (document.fullscreenElement) {
        if (document.exitFullscreen) { try { document.exitFullscreen(); } catch (e) { pseudo(); } }
        return;
      }
      if (hostEl.requestFullscreen) {
        try {
          var pr = hostEl.requestFullscreen();
          if (pr && pr.catch) pr.catch(pseudo);
        } catch (e) { pseudo(); }
      } else pseudo();
    };
    document.addEventListener("keydown", function (ev) {
      if (ev.key !== "Escape") return;
      var hostEl = $("chartHost");
      if (hostEl && hostEl.classList.contains("chart-pseudo-full")) {
        hostEl.classList.remove("chart-pseudo-full");
        if (full) full.textContent = "Полный экран";
      }
    });
  }
  var fast = $("btnChartTfFast");
  if (fast) {
    fast.onclick = function () {
      var candles = APP.chart.state.candles;
      if (!candles.length) {
        toast("Сначала выполните анализ");
        return;
      }
      var cur = APP.store.get("interval");
      var idx = TF_ORDER.indexOf(cur);
      var next = TF_ORDER[(idx + 1) % TF_ORDER.length];
      var agg = APS.aggregateCandles(candles, cur, next);
      if (!agg || agg.length < 20) {
        toast("Для " + TF_LABEL[next] + " слишком мало данных в загруженном ряду");
        return;
      }
      APP.chart.setData(agg, null);
      toast("График перестроен в " + TF_LABEL[next] + " из уже загруженных данных, без новых запросов");
    };
  }
  document.addEventListener("aps:view", function (ev) {
    if (ev.detail.view === "chart") {
      APP.chart.resize();
      APP.chart.redraw();
    }
  });
  window.addEventListener("resize", function () {
    if (APP.chart) APP.chart.resize();
  });
}
