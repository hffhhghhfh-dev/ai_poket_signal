/* ==== MODULE: ui core ==== */
/* Энергетическое ядро: WebGL-слой частиц и свечения + Canvas 2D со своим видом для каждой темы.
   Один общий планировщик requestAnimationFrame. Скрытая вкладка и невидимая область — пауза. */
function createRafScheduler() {
  var subs = [];
  var running = false;
  var raf = null;
  var last = 0;
  var hidden = false;
  function frame(ts) {
    raf = null;
    if (hidden) {
      running = false;
      return;
    }
    var dt = last ? Math.min(80, ts - last) : 16;
    last = ts;
    for (var i = 0; i < subs.length; i++) {
      try {
        subs[i](ts, dt);
      } catch (e) {
        /* один сломанный слой не должен останавливать остальные */
      }
    }
    if (subs.length) {
      raf = requestAnimationFrame(frame);
    } else {
      running = false;
      last = 0;
    }
  }
  function ensure() {
    if (running || hidden) return;
    if (!subs.length) return;
    running = true;
    raf = requestAnimationFrame(frame);
  }
  return {
    add: function (fn) {
      if (subs.indexOf(fn) < 0) subs.push(fn);
      ensure();
    },
    remove: function (fn) {
      var i = subs.indexOf(fn);
      if (i >= 0) subs.splice(i, 1);
    },
    size: function () {
      return subs.length;
    },
    setHidden: function (v) {
      hidden = !!v;
      if (hidden) {
        if (raf) cancelAnimationFrame(raf);
        raf = null;
        running = false;
        last = 0;
      } else {
        ensure();
      }
    },
    isRunning: function () {
      return running;
    }
  };
}
var RAF = createRafScheduler();

function createGlowLayer(host, canvasMain) {
  /* WebGL-слой: аддитивные частицы и мягкое свечение. Если WebGL недоступен — null,
     и ядро рисует частицы на Canvas 2D. Визуальный результат сопоставим. */
  var gl = null;
  var canvas = null;
  try {
    canvas = document.createElement("canvas");
    canvas.className = "core-gl";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;mix-blend-mode:screen";
    gl = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: "low-power" });
    if (!gl) return null;
    host.insertBefore(canvas, canvasMain);
  } catch (e) {
    return null;
  }
  var vs = "attribute vec2 p; attribute float s; attribute vec3 c; varying vec3 vc; uniform float pt; void main(){ vc=c; gl_Position=vec4(p,0.0,1.0); gl_PointSize=s*pt; }";
  var fs = "precision mediump float; varying vec3 vc; void main(){ vec2 d=gl_PointCoord-vec2(0.5); float r=length(d); float a=smoothstep(0.5,0.0,r); gl_FragColor=vec4(vc*a*0.9, a); }";
  function sh(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
    return s;
  }
  var v = sh(gl.VERTEX_SHADER, vs);
  var f = sh(gl.FRAGMENT_SHADER, fs);
  if (!v || !f) return null;
  var prog = gl.createProgram();
  gl.attachShader(prog, v);
  gl.attachShader(prog, f);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
  var bufP = gl.createBuffer();
  var bufS = gl.createBuffer();
  var bufC = gl.createBuffer();
  var aP = gl.getAttribLocation(prog, "p");
  var aS = gl.getAttribLocation(prog, "s");
  var aC = gl.getAttribLocation(prog, "c");
  var uPt = gl.getUniformLocation(prog, "pt");
  var count = 0;
  var dataP = new Float32Array(3 * 2 * 900);
  var dataS = new Float32Array(3 * 900);
  var dataC = new Float32Array(3 * 3 * 900);
  return {
    canvas: canvas,
    resize: function (w, h) {
      try {
        var dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.max(1, Math.round(w * dpr));
        canvas.height = Math.max(1, Math.round(h * dpr));
        gl.viewport(0, 0, canvas.width, canvas.height);
      } catch (e) {
        /* пусто */
      }
    },
    draw: function (particles, pointScale) {
      if (!gl) return;
      var n = Math.min(particles.length, 900);
      for (var i = 0; i < n; i++) {
        var p = particles[i];
        dataP[i * 2] = p.x * 2 - 1;
        dataP[i * 2 + 1] = 1 - p.y * 2;
        dataS[i] = p.size;
        dataC[i * 3] = p.r;
        dataC[i * 3 + 1] = p.g;
        dataC[i * 3 + 2] = p.b;
      }
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufP);
      gl.bufferData(gl.ARRAY_BUFFER, dataP.subarray(0, n * 2), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(aP);
      gl.vertexAttribPointer(aP, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufS);
      gl.bufferData(gl.ARRAY_BUFFER, dataS.subarray(0, n), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(aS);
      gl.vertexAttribPointer(aS, 1, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufC);
      gl.bufferData(gl.ARRAY_BUFFER, dataC.subarray(0, n * 3), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(aC);
      gl.vertexAttribPointer(aC, 3, gl.FLOAT, false, 0, 0);
      gl.uniform1f(uPt, (pointScale || 1) * (window.devicePixelRatio || 1));
      gl.drawArrays(gl.POINTS, 0, n);
      count = n;
    },
    count: function () {
      return count;
    }
  };
}

function createEnergyCore(canvas, options) {
  var opt = options || {};
  var ctx = canvas.getContext("2d");
  var state = "idle";
  var theme = themeById(opt.themeId || 1);
  var progress = 0;
  var dirSign = 1;
  var quality = 1;
  var economy = false;
  var w = 320;
  var h = 320;
  var t0 = (typeof performance !== "undefined" ? performance.now() : Date.now());
  var glow = null;
  var particles = [];
  var seeds = {};
  var lastFrameMs = 0;
  var slowFrames = 0;
  var burstAt = 0;
  var raf = null;
  var visible = true;
  var countBase = 120;
  var host = canvas.parentElement;

  function rnd(key) {
    if (!seeds[key]) seeds[key] = mulberry32(hashString("core|" + theme.id + "|" + key));
    return seeds[key]();
  }

  function makeParticles() {
    var list = [];
    var n = Math.round(countBase * quality);
    var c1 = hexToRgb(theme.accent);
    var c2 = hexToRgb(theme.accent2);
    for (var i = 0; i < n; i++) {
      var mixT = rnd("m" + i);
      list.push({
        x: rnd("x" + i),
        y: rnd("y" + i),
        vx: (rnd("vx" + i) - 0.5) * 0.00022,
        vy: (rnd("vy" + i) - 0.5) * 0.00022,
        size: 1 + rnd("s" + i) * 2.4,
        phase: rnd("p" + i) * Math.PI * 2,
        r: (c1.r + (c2.r - c1.r) * mixT) / 255,
        g: (c1.g + (c2.g - c1.g) * mixT) / 255,
        b: (c1.b + (c2.b - c1.b) * mixT) / 255
      });
    }
    return list;
  }

  function resize() {
    try {
      var rect = canvas.getBoundingClientRect();
      var cssW = Math.max(180, Math.round(rect.width || 280));
      var cssH = Math.max(160, Math.round(rect.height || cssW));
      var dpr = economy ? 1 : Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      w = cssW;
      h = cssH;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (glow) glow.resize(cssW, cssH);
    } catch (e) {
      /* пусто */
    }
  }

  if (!glow && !opt.noGl) {
    try {
      glow = createGlowLayer(host, canvas);
    } catch (e) {
      glow = null;
    }
  }
  particles = makeParticles();
  resize();

  var drawFns = {
    hex: function (g, t, cx, cy, R) {
      for (var i = 0; i < 3; i++) {
        g.beginPath();
        for (var k = 0; k <= 6; k++) {
          var a = (Math.PI / 3) * k + t * 0.00018 * (i + 1);
          var rr = R * (0.52 + i * 0.16);
          var x = cx + Math.cos(a) * rr;
          var y = cy + Math.sin(a) * rr;
          if (k === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.strokeStyle = rgbaOf(i === 0 ? theme.accent2 : theme.accent, 0.36 - i * 0.08);
        g.lineWidth = 1.2;
        g.stroke();
      }
      g.beginPath();
      g.arc(cx, cy, R * 0.26, 0, Math.PI * 2);
      g.fillStyle = rgbaOf(theme.accent, 0.18);
      g.fill();
    },
    aurora: function (g, t, cx, cy, R) {
      for (var i = 0; i < 4; i++) {
        g.beginPath();
        for (var x = -R; x <= R; x += 6) {
          var y = Math.sin(x * 0.022 + t * 0.0009 + i) * R * 0.16 * Math.sin(x / R * Math.PI);
          var px = cx + x;
          var py = cy + y + (i - 1.5) * R * 0.12;
          if (x === -R) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.strokeStyle = rgbaOf(i % 2 ? theme.accent2 : theme.accent, 0.3);
        g.lineWidth = 4 - i * 0.6;
        g.lineCap = "round";
        g.stroke();
      }
    },
    planet: function (g, t, cx, cy, R) {
      var grad = g.createRadialGradient(cx - R * 0.2, cy - R * 0.25, R * 0.05, cx, cy, R * 0.45);
      grad.addColorStop(0, rgbaOf(theme.accent2, 0.9));
      grad.addColorStop(0.6, rgbaOf(theme.accent, 0.42));
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.beginPath();
      g.arc(cx, cy, R * 0.42, 0, Math.PI * 2);
      g.fillStyle = grad;
      g.fill();
      for (var i = 0; i < 3; i++) {
        g.save();
        g.translate(cx, cy);
        g.rotate(-0.4 + i * 0.28 + Math.sin(t * 0.0004 + i) * 0.04);
        g.beginPath();
        g.ellipse(0, 0, R * (0.6 + i * 0.08), R * 0.16, 0, 0, Math.PI * 2);
        g.strokeStyle = rgbaOf(i ? theme.accent2 : theme.accent, 0.34);
        g.lineWidth = 1.1;
        g.stroke();
        g.restore();
      }
    },
    crystal: function (g, t, cx, cy, R) {
      var sides = 6;
      for (var layer = 0; layer < 2; layer++) {
        g.beginPath();
        for (var i = 0; i <= sides; i++) {
          var a = (Math.PI * 2 * i) / sides + t * 0.0003 + layer * 0.4;
          var rr = R * (0.34 + layer * 0.18);
          var x = cx + Math.cos(a) * rr;
          var y = cy + Math.sin(a) * rr * 0.92;
          if (!i) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.closePath();
        var gr = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
        gr.addColorStop(0, rgbaOf(theme.accent, 0.26 + layer * 0.06));
        gr.addColorStop(0.5, rgbaOf(theme.accent2, 0.2));
        gr.addColorStop(1, rgbaOf(theme.accent, 0.1));
        g.fillStyle = gr;
        g.fill();
        g.strokeStyle = rgbaOf(theme.accent2, 0.4);
        g.lineWidth = 1;
        g.stroke();
      }
    },
    matrix: function (g, t, cx, cy, R) {
      g.font = Math.round(R * 0.13) + "px " + theme.mono;
      g.textAlign = "center";
      var chars = "01アイウエオカキクケコサシスセソ";
      for (var col = -4; col <= 4; col++) {
        for (var row = 0; row < 6; row++) {
          var idx = Math.floor((t * 0.0015 + col * 3 + row) % chars.length);
          var alpha = 0.08 + ((row + (t * 0.0004 + col) % 1) % 1) * 0.32;
          g.fillStyle = rgbaOf(theme.accent, alpha);
          g.fillText(chars[Math.abs(idx) % chars.length], cx + col * R * 0.13, cy - R * 0.4 + row * R * 0.14);
        }
      }
    },
    synth: function (g, t, cx, cy, R) {
      var sun = g.createLinearGradient(0, cy - R * 0.1, 0, cy - R * 0.7);
      sun.addColorStop(0, rgbaOf(theme.accent2, 0.85));
      sun.addColorStop(1, rgbaOf(theme.accent, 0.2));
      g.beginPath();
      g.arc(cx, cy - R * 0.12, R * 0.34, Math.PI, 0);
      g.fillStyle = sun;
      g.fill();
      for (var i = 0; i < 5; i++) {
        g.beginPath();
        g.moveTo(cx - R * 0.9, cy + R * 0.06 + i * i * 3 + i * R * 0.03);
        g.lineTo(cx + R * 0.9, cy + R * 0.06 + i * i * 3 + i * R * 0.03);
        g.strokeStyle = rgbaOf(theme.accent, 0.22 - i * 0.03);
        g.lineWidth = 1;
        g.stroke();
      }
    },
    jelly: function (g, t, cx, cy, R) {
      var bob = Math.sin(t * 0.0008) * R * 0.05;
      var grad = g.createRadialGradient(cx, cy + bob, R * 0.05, cx, cy + bob, R * 0.4);
      grad.addColorStop(0, rgbaOf(theme.accent2, 0.55));
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.beginPath();
      g.arc(cx, cy + bob, R * 0.36, Math.PI, 0);
      g.fillStyle = grad;
      g.fill();
      for (var k = 0; k < 5; k++) {
        g.beginPath();
        for (var i = -1; i <= 1; i += 0.25) {
          var x = cx + i * R * 0.2 + Math.sin(t * 0.0012 + k) * R * 0.02;
          var y = cy + bob + Math.abs(i) * R * 0.04 + k * R * 0.06;
          if (i === -1) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.strokeStyle = rgbaOf(theme.accent, 0.22);
        g.lineWidth = 1.2;
        g.stroke();
      }
      g.beginPath();
      g.arc(cx, cy + bob, R * 0.36, Math.PI, 0);
      g.strokeStyle = rgbaOf(theme.accent2, 0.45);
      g.lineWidth = 1.4;
      g.stroke();
    },
    astrolabe: function (g, t, cx, cy, R) {
      for (var i = 0; i < 4; i++) {
        g.beginPath();
        g.arc(cx, cy, R * (0.2 + i * 0.1), 0, Math.PI * 2);
        g.strokeStyle = rgbaOf(i % 2 ? theme.accent2 : theme.accent, 0.4);
        g.lineWidth = 1;
        g.stroke();
      }
      for (var k = 0; k < 8; k++) {
        var a = (k / 8) * Math.PI * 2 + t * 0.00012;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * R * 0.18, cy + Math.sin(a) * R * 0.18);
        g.lineTo(cx + Math.cos(a) * R * 0.52, cy + Math.sin(a) * R * 0.52);
        g.strokeStyle = rgbaOf(theme.accent, 0.28);
        g.lineWidth = 1;
        g.stroke();
        g.beginPath();
        g.arc(cx + Math.cos(a) * R * 0.52, cy + Math.sin(a) * R * 0.52, 2, 0, Math.PI * 2);
        g.fillStyle = rgbaOf(theme.accent2, 0.8);
        g.fill();
      }
    },
    sakura: function (g, t, cx, cy, R) {
      for (var i = 0; i < 6; i++) {
        g.save();
        g.translate(cx, cy);
        g.rotate((i / 6) * Math.PI * 2 + t * 0.0002);
        g.beginPath();
        g.ellipse(0, -R * 0.22, R * 0.11, R * 0.24, 0, 0, Math.PI * 2);
        g.fillStyle = rgbaOf(i % 2 ? theme.accent2 : theme.accent, 0.3);
        g.fill();
        g.restore();
      }
      g.beginPath();
      g.arc(cx, cy, R * 0.07, 0, Math.PI * 2);
      g.fillStyle = rgbaOf(theme.accent2, 0.8);
      g.fill();
    },
    lava: function (g, t, cx, cy, R) {
      var grad = g.createRadialGradient(cx, cy, R * 0.06, cx, cy, R * 0.5);
      grad.addColorStop(0, rgbaOf(theme.accent2, 0.8));
      grad.addColorStop(0.55, rgbaOf(theme.accent, 0.35));
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.beginPath();
      g.arc(cx, cy, R * 0.48, 0, Math.PI * 2);
      g.fillStyle = grad;
      g.fill();
      for (var k = 0; k < 7; k++) {
        g.beginPath();
        var a = (k / 7) * Math.PI * 2 + 0.3;
        g.moveTo(cx + Math.cos(a) * R * 0.12, cy + Math.sin(a) * R * 0.12);
        for (var s = 1; s <= 4; s++) {
          var aa = a + Math.sin(t * 0.0006 + k + s) * 0.3;
          g.lineTo(cx + Math.cos(aa) * R * (0.12 + s * 0.09), cy + Math.sin(aa) * R * (0.12 + s * 0.09));
        }
        g.strokeStyle = rgbaOf(theme.accent2, 0.28);
        g.lineWidth = 1.2;
        g.stroke();
      }
    },
    ice: function (g, t, cx, cy, R) {
      for (var i = 0; i < 3; i++) {
        g.beginPath();
        for (var k = 0; k <= 6; k++) {
          var a = (k / 6) * Math.PI * 2 + i * 0.3;
          var rr = R * (0.2 + i * 0.12);
          var x = cx + Math.cos(a) * rr;
          var y = cy + Math.sin(a) * rr;
          if (!k) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.closePath();
        g.fillStyle = rgbaOf(i === 0 ? theme.accent2 : theme.accent, 0.12);
        g.fill();
        g.strokeStyle = rgbaOf(theme.accent, 0.4);
        g.lineWidth = 1;
        g.stroke();
      }
    },
    rings: function (g, t, cx, cy, R) {
      for (var i = 0; i < 4; i++) {
        var rr = R * (0.16 + i * 0.09);
        g.beginPath();
        g.arc(cx, cy, rr, -0.6 + t * 0.0002 * (i + 1), Math.PI * 1.2 + t * 0.0002 * (i + 1));
        g.strokeStyle = rgbaOf(i % 2 ? theme.accent2 : theme.accent, 0.4 - i * 0.06);
        g.lineWidth = 1.4;
        g.stroke();
      }
    },
    reactor: function (g, t, cx, cy, R) {
      for (var i = 0; i < 3; i++) {
        g.save();
        g.translate(cx, cy);
        g.rotate(t * 0.0003 * (i % 2 ? -1 : 1) + i);
        g.beginPath();
        g.ellipse(0, 0, R * (0.3 + i * 0.09), R * (0.12 + i * 0.05), 0, 0, Math.PI * 2);
        g.strokeStyle = rgbaOf(i === 1 ? theme.accent2 : theme.accent, 0.38);
        g.lineWidth = 1.2;
        g.stroke();
        g.restore();
      }
      g.beginPath();
      g.arc(cx, cy, R * 0.13, 0, Math.PI * 2);
      g.fillStyle = rgbaOf(theme.accent2, 0.5);
      g.fill();
    },
    blackhole: function (g, t, cx, cy, R) {
      g.beginPath();
      g.arc(cx, cy, R * 0.22, 0, Math.PI * 2);
      g.fillStyle = "#000";
      g.fill();
      g.strokeStyle = rgbaOf(theme.accent, 0.75);
      g.lineWidth = 2;
      g.stroke();
      g.save();
      g.translate(cx, cy);
      g.rotate(-0.35);
      g.beginPath();
      g.ellipse(0, 0, R * 0.44, R * 0.09, 0, 0, Math.PI * 2);
      var gr = g.createLinearGradient(-R * 0.44, 0, R * 0.44, 0);
      gr.addColorStop(0, rgbaOf(theme.accent, 0.1));
      gr.addColorStop(0.5, rgbaOf(theme.accent2, 0.7));
      gr.addColorStop(1, rgbaOf(theme.accent, 0.1));
      g.strokeStyle = gr;
      g.lineWidth = 3;
      g.stroke();
      g.restore();
    },
    plasma: function (g, t, cx, cy, R) {
      var grad = g.createRadialGradient(cx, cy, R * 0.04, cx, cy, R * 0.42);
      grad.addColorStop(0, rgbaOf(theme.accent2, 0.6));
      grad.addColorStop(0.6, rgbaOf(theme.accent, 0.28));
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.beginPath();
      g.arc(cx, cy, R * 0.42, 0, Math.PI * 2);
      g.fillStyle = grad;
      g.fill();
      for (var k = 0; k < 5; k++) {
        g.beginPath();
        var a0 = (k / 5) * Math.PI * 2 + t * 0.0003;
        g.moveTo(cx + Math.cos(a0) * R * 0.12, cy + Math.sin(a0) * R * 0.12);
        for (var s = 1; s < 5; s++) {
          var a = a0 + Math.sin(t * 0.001 + k * 2 + s) * 0.5;
          g.lineTo(cx + Math.cos(a) * R * (0.12 + s * 0.06), cy + Math.sin(a) * R * (0.12 + s * 0.06));
        }
        g.strokeStyle = rgbaOf(theme.accent2, 0.3);
        g.lineWidth = 1;
        g.stroke();
      }
    },
    forest: function (g, t, cx, cy, R) {
      g.strokeStyle = rgbaOf(theme.accent, 0.4);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(cx, cy + R * 0.34);
      g.lineTo(cx, cy - R * 0.18);
      g.stroke();
      for (var i = 0; i < 4; i++) {
        var yy = cy + R * 0.16 - i * R * 0.11;
        var ww = R * (0.24 - i * 0.035);
        g.beginPath();
        g.moveTo(cx, yy - R * 0.1);
        g.lineTo(cx - ww, yy + R * 0.06);
        g.lineTo(cx + ww, yy + R * 0.06);
        g.closePath();
        g.fillStyle = rgbaOf(i % 2 ? theme.accent2 : theme.accent, 0.22);
        g.fill();
      }
      for (var k = 0; k < 12; k++) {
        var px = cx + Math.sin(t * 0.0006 + k * 1.7) * R * 0.34;
        var py = cy + Math.cos(t * 0.0005 + k * 2.1) * R * 0.3;
        g.beginPath();
        g.arc(px, py, 1.4, 0, Math.PI * 2);
        g.fillStyle = rgbaOf(theme.accent2, 0.5);
        g.fill();
      }
    },
    ruby: function (g, t, cx, cy, R) {
      g.save();
      g.translate(cx, cy);
      g.rotate(Math.sin(t * 0.0002) * 0.15);
      g.beginPath();
      g.moveTo(0, -R * 0.4);
      g.lineTo(R * 0.28, -R * 0.14);
      g.lineTo(R * 0.16, R * 0.36);
      g.lineTo(-R * 0.16, R * 0.36);
      g.lineTo(-R * 0.28, -R * 0.14);
      g.closePath();
      var gr = g.createLinearGradient(-R * 0.3, -R * 0.4, R * 0.3, R * 0.4);
      gr.addColorStop(0, rgbaOf(theme.accent2, 0.5));
      gr.addColorStop(0.5, rgbaOf(theme.accent, 0.4));
      gr.addColorStop(1, rgbaOf(theme.accent, 0.12));
      g.fillStyle = gr;
      g.fill();
      g.strokeStyle = rgbaOf(theme.accent2, 0.6);
      g.stroke();
      g.restore();
    },
    sapphire: function (g, t, cx, cy, R) {
      g.save();
      g.translate(cx, cy);
      g.rotate(t * 0.0002);
      for (var i = 0; i < 3; i++) {
        g.beginPath();
        g.moveTo(0, -R * 0.38);
        g.lineTo(R * (0.24 - i * 0.05), R * (0.24 - i * 0.04));
        g.lineTo(-R * (0.24 - i * 0.05), R * (0.24 - i * 0.04));
        g.closePath();
        g.strokeStyle = rgbaOf(i % 2 ? theme.accent2 : theme.accent, 0.38);
        g.lineWidth = 1.1;
        g.stroke();
      }
      g.restore();
    },
    mars: function (g, t, cx, cy, R) {
      g.beginPath();
      g.arc(cx, cy + R * 0.08, R * 0.36, Math.PI, 0);
      g.fillStyle = rgbaOf(theme.accent, 0.18);
      g.fill();
      g.strokeStyle = rgbaOf(theme.accent2, 0.5);
      g.stroke();
      g.beginPath();
      g.arc(cx, cy + R * 0.1, R * 0.1, Math.PI, 0);
      g.strokeStyle = rgbaOf(theme.accent2, 0.4);
      g.stroke();
      for (var i = 0; i < 3; i++) {
        g.beginPath();
        g.moveTo(cx - R * 0.9, cy + R * (0.2 + i * 0.06));
        g.lineTo(cx + R * 0.9, cy + R * (0.2 + i * 0.06));
        g.strokeStyle = rgbaOf(theme.accent, 0.14 + i * 0.04);
        g.stroke();
      }
    },
    tokyo: function (g, t, cx, cy, R) {
      g.fillStyle = rgbaOf(theme.accent, 0.1);
      for (var i = 0; i < 7; i++) {
        var bw = R * 0.1;
        var bh = R * (0.12 + ((i * 37) % 10) / 40);
        g.fillRect(cx - R * 0.45 + i * R * 0.14, cy + R * 0.34 - bh, bw, bh);
      }
      for (var k = 0; k < 8; k++) {
        g.fillStyle = rgbaOf(k % 2 ? theme.accent2 : theme.accent, 0.2 + (k % 3) * 0.12);
        g.fillRect(cx - R * 0.4 + ((k * 53) % Math.round(R * 0.8)), cy + R * 0.1 - ((k * 29) % Math.round(R * 0.3)), 3, 6);
      }
      for (var r = 0; r < 10; r++) {
        g.strokeStyle = rgbaOf(theme.accent2, 0.16);
        g.beginPath();
        var x = cx - R * 0.5 + ((r * 71) % R);
        g.moveTo(x, cy - R * 0.5 + ((t * 0.05 + r * 30) % (R * 0.7)));
        g.lineTo(x - 2, cy - R * 0.44 + ((t * 0.05 + r * 30) % (R * 0.7)));
        g.stroke();
      }
    },
    palace: function (g, t, cx, cy, R) {
      for (var i = 0; i < 3; i++) {
        g.save();
        g.translate(cx + (i - 1) * R * 0.2, cy);
        g.rotate((i - 1) * 0.3);
        g.beginPath();
        g.moveTo(0, -R * 0.3);
        g.lineTo(R * 0.1, 0);
        g.lineTo(0, R * 0.3);
        g.lineTo(-R * 0.1, 0);
        g.closePath();
        g.fillStyle = rgbaOf(i === 1 ? theme.accent : theme.accent2, 0.22);
        g.fill();
        g.strokeStyle = rgbaOf(theme.accent, 0.35);
        g.stroke();
        g.restore();
      }
      g.beginPath();
      g.arc(cx, cy, R * 0.46, 0, Math.PI * 2);
      g.strokeStyle = rgbaOf(theme.accent, 0.16);
      g.stroke();
    },
    dunes: function (g, t, cx, cy, R) {
      g.beginPath();
      g.arc(cx, cy - R * 0.1, R * 0.24, 0, Math.PI * 2);
      var gr = g.createRadialGradient(cx, cy - R * 0.1, 0, cx, cy - R * 0.1, R * 0.26);
      gr.addColorStop(0, rgbaOf(theme.accent2, 0.85));
      gr.addColorStop(1, rgbaOf(theme.accent, 0.1));
      g.fillStyle = gr;
      g.fill();
      for (var i = 0; i < 3; i++) {
        g.beginPath();
        for (var x = -R; x <= R; x += 5) {
          var y = Math.sin(x * 0.012 + i * 1.6) * R * 0.08 + i * R * 0.1;
          if (x === -R) g.moveTo(cx + x, cy + R * 0.08 + y);
          else g.lineTo(cx + x, cy + R * 0.08 + y);
        }
        g.strokeStyle = rgbaOf(i === 1 ? theme.accent2 : theme.accent, 0.3 - i * 0.06);
        g.lineWidth = 1.6;
        g.stroke();
      }
    },
    chrome: function (g, t, cx, cy, R) {
      var grd = g.createLinearGradient(cx - R * 0.3, cy - R * 0.3, cx + R * 0.3, cy + R * 0.3);
      grd.addColorStop(0, rgbaOf(theme.accent, 0.5));
      grd.addColorStop(0.45, rgbaOf(theme.accent2, 0.3));
      grd.addColorStop(1, rgbaOf(theme.accent, 0.12));
      g.beginPath();
      for (var i = 0; i <= 40; i++) {
        var a = (i / 40) * Math.PI * 2;
        var rr = R * (0.3 + Math.sin(a * 3 + t * 0.0007) * 0.035);
        var x = cx + Math.cos(a) * rr;
        var y = cy + Math.sin(a) * rr;
        if (!i) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
      g.fillStyle = grd;
      g.fill();
    },
    galaxy: function (g, t, cx, cy, R) {
      for (var arm = 0; arm < 2; arm++) {
        for (var i = 0; i < 26; i++) {
          var a = i * 0.24 + arm * Math.PI + t * 0.00016;
          var rr = R * 0.06 + i * R * 0.014;
          g.beginPath();
          g.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 1.3 + (i % 3) * 0.5, 0, Math.PI * 2);
          g.fillStyle = rgbaOf(i % 2 ? theme.accent : theme.accent2, 0.5 - i * 0.012);
          g.fill();
        }
      }
      g.beginPath();
      g.arc(cx, cy, R * 0.08, 0, Math.PI * 2);
      g.fillStyle = rgbaOf(theme.accent2, 0.6);
      g.fill();
    },
    phoenix: function (g, t, cx, cy, R) {
      var flap = Math.sin(t * 0.0012) * 0.22;
      for (var side = -1; side <= 1; side += 2) {
        g.beginPath();
        g.moveTo(cx, cy);
        g.quadraticCurveTo(cx + side * R * 0.3, cy - R * 0.32 + flap * R * 0.2, cx + side * R * 0.5, cy + R * 0.04);
        g.quadraticCurveTo(cx + side * R * 0.32, cy + R * 0.16, cx, cy + R * 0.06);
        g.closePath();
        var gr = g.createLinearGradient(cx, cy - R * 0.3, cx + side * R * 0.5, cy + R * 0.1);
        gr.addColorStop(0, rgbaOf(theme.accent2, 0.8));
        gr.addColorStop(1, rgbaOf(theme.accent, 0.15));
        g.fillStyle = gr;
        g.fill();
      }
      g.beginPath();
      g.arc(cx, cy - R * 0.1, R * 0.05, 0, Math.PI * 2);
      g.fillStyle = rgbaOf(theme.accent2, 0.9);
      g.fill();
    }
  };

  function drawParticles2d(g, t, cx, cy) {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      p.x += p.vx * (state === "scan" ? 2.4 : 1);
      p.y += p.vy * (state === "scan" ? 2.4 : 1) + (state === "buy" ? -0.00012 : state === "sell" ? 0.00012 : 0);
      if (p.x < 0) p.x += 1;
      if (p.x > 1) p.x -= 1;
      if (p.y < 0) p.y += 1;
      if (p.y > 1) p.y -= 1;
      var a = 0.16 + 0.14 * Math.sin(t * 0.001 + p.phase);
      g.beginPath();
      g.arc(p.x * w, p.y * h, p.size * (economy ? 0.7 : 1), 0, Math.PI * 2);
      g.fillStyle = "rgba(" + Math.round(p.r * 255) + "," + Math.round(p.g * 255) + "," + Math.round(p.b * 255) + "," + a.toFixed(3) + ")";
      g.fill();
    }
  }

  function render(ts, dt) {
    if (!visible) return;
    lastFrameMs = dt;
    if (dt > 34) slowFrames++;
    else slowFrames = Math.max(0, slowFrames - 0.2);
    if (slowFrames > 30 && quality > 0.4) {
      quality = Math.max(0.4, quality - 0.2);
      countBase = Math.round(120 * quality) + 40;
      particles = makeParticles();
      slowFrames = 0;
    }
    var t = ts - t0;
    ctx.clearRect(0, 0, w, h);
    var cx = w * 0.5;
    var cy = h * 0.5;
    var R = Math.min(w, h) * 0.42;
    if (theme.light) {
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.fillRect(0, 0, w, h);
    }
    if (glow) {
      glow.draw(particles, 1);
    } else {
      drawParticles2d(ctx, t, cx, cy);
    }
    var fn = drawFns[theme.core] || drawFns.rings;
    ctx.save();
    fn(ctx, t, cx, cy, R);
    ctx.restore();
    /* живость: дыхание, сканирование, результат */
    var scanBoost = state === "scan" ? 1 : state === "buy" || state === "sell" ? 0.7 : 0.35;
    for (var i = 0; i < 2; i++) {
      var ph = (t * 0.00025 * (i + 1) * (state === "scan" ? 2 : 1)) % 1;
      ctx.beginPath();
      ctx.arc(cx, cy, R * (0.3 + ph * 0.7), 0, Math.PI * 2);
      ctx.strokeStyle = rgbaOf(i ? theme.accent2 : theme.accent, (1 - ph) * 0.25 * scanBoost);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    /* светящееся ядро */
    var coreR = R * (0.1 + 0.012 * Math.sin(t * 0.0012));
    var gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR * 3.2);
    var coreColor = state === "buy" ? theme.buy : state === "sell" ? theme.sell : state === "error" ? "#ff2b52" : theme.accent;
    gr.addColorStop(0, rgbaOf(coreColor, 0.85));
    gr.addColorStop(0.35, rgbaOf(coreColor, 0.25));
    gr.addColorStop(1, "rgba(0,0,0,0)");
    ctx.beginPath();
    ctx.arc(cx, cy, coreR * 3.2, 0, Math.PI * 2);
    ctx.fillStyle = gr;
    ctx.fill();
    /* поток результата */
    if (state === "buy" || state === "sell" || state === "error") {
      var age = (t - burstAt) / 1200;
      if (age >= 0 && age <= 1) {
        var rr = R * (0.2 + age * 0.9);
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.strokeStyle = rgbaOf(coreColor, (1 - age) * 0.55);
        ctx.lineWidth = 3 * (1 - age) + 0.4;
        ctx.stroke();
      }
      var dir = state === "sell" ? 1 : -1;
      for (var k = 0; k < 18; k++) {
        var off = ((t * 0.0007 + k / 18) % 1);
        var yy = cy + dir * off * R * 1.2;
        ctx.beginPath();
        ctx.arc(cx + Math.sin(k * 2.1 + t * 0.001) * R * 0.22, yy, 1.6, 0, Math.PI * 2);
        ctx.fillStyle = rgbaOf(coreColor, (1 - off) * 0.6);
        ctx.fill();
      }
    }
    if (state === "scan") {
      var ang = t * 0.0016;
      var grad = ctx.createLinearGradient(cx, cy, cx + Math.cos(ang) * R, cy + Math.sin(ang) * R);
      grad.addColorStop(0, rgbaOf(theme.accent, 0.5));
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, R * 0.9, ang, ang + 0.5);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    }
    if (progress > 0 && progress < 1) {
      var ringR = R * 1.02;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      ctx.strokeStyle = rgbaOf(theme.accent2, 0.5);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function loop(ts, dt) {
    render(ts, dt);
  }

  return {
    canvas: canvas,
    themeId: function () {
      return theme.id;
    },
    renderer: function () {
      return glow ? "webgl" : "canvas2d";
    },
    setTheme: function (themeId) {
      theme = themeById(themeId);
      seeds = {};
      particles = makeParticles();
      if (glow) glow.draw(particles, 1);
      if (typeof opt.onTheme === "function") opt.onTheme(theme);
    },
    setState: function (next, params) {
      state = next || "idle";
      if (params && isNum(params.progress)) progress = params.progress;
      if (state === "buy" || state === "sell" || state === "error") burstAt = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
      if (typeof opt.onState === "function") opt.onState(state);
    },
    getState: function () {
      return state;
    },
    setProgress: function (p) {
      progress = Math.max(0, Math.min(1, p || 0));
    },
    resize: resize,
    start: function () {
      visible = true;
      RAF.add(loop);
    },
    stop: function () {
      visible = false;
      RAF.remove(loop);
    },
    setEconomy: function (v) {
      economy = !!v;
      quality = economy ? 0.5 : 1;
      countBase = economy ? 60 : 120;
      particles = makeParticles();
      resize();
    },
    frameMs: function () {
      return lastFrameMs;
    },
    internals: function () {
      return { particles: particles.length, quality: quality, w: w, h: h };
    }
  };
}
