/* ==== MODULE: ui themes ==== */
/* 25 тем: своя палитра, фон, вид ядра, шрифт, анимация перехода.
   Шрифт грузится только для активной темы; при ошибке сети остаётся системный. */
var THEMES = [
  { id: 1, name: "Неон-киберпанк", bg: "#07060F", panel: "#0F0D1D", accent: "#00F0FF", accent2: "#FF2BD6", buy: "#00FF9C", sell: "#FF3B6B", font: "Orbitron", fallback: "Rajdhani", mono: "Rajdhani", core: "hex", mood: ["dark", "bright"], light: false },
  { id: 2, name: "Северное сияние", bg: "#04121A", panel: "#08202C", accent: "#5CFFC8", accent2: "#7A8CFF", buy: "#4DFFB0", sell: "#FF6B8A", font: "Exo 2", fallback: "Exo 2", mono: "Exo 2", core: "aurora", mood: ["dark", "calm"], light: false },
  { id: 3, name: "Глубокий космос", bg: "#05060D", panel: "#0C1020", accent: "#8AB4FF", accent2: "#C58BFF", buy: "#5BFFB5", sell: "#FF5E7E", font: "Space Grotesk", fallback: "Space Grotesk", mono: "Space Mono", core: "planet", mood: ["dark", "calm"], light: false },
  { id: 4, name: "Голографическое стекло", bg: "#0B0F1A", panel: "#131A2A", accent: "#7DF9FF", accent2: "#C0A6FF", buy: "#3DFFB4", sell: "#FF4D7A", font: "Sora", fallback: "Sora", mono: "Sora", core: "crystal", mood: ["dark", "calm"], light: false },
  { id: 5, name: "Матрица", bg: "#000A03", panel: "#04170A", accent: "#00FF41", accent2: "#008F11", buy: "#00FF41", sell: "#FF3030", font: "Share Tech Mono", fallback: "ui-monospace", mono: "Share Tech Mono", core: "matrix", mood: ["dark", "bright"], light: false },
  { id: 6, name: "Синтвейв", bg: "#12002B", panel: "#210548", accent: "#FF3DF2", accent2: "#00E5FF", buy: "#00FFC2", sell: "#FF3D7F", font: "Michroma", fallback: "Inter", mono: "Inter", core: "synth", mood: ["dark", "bright"], light: false },
  { id: 7, name: "Бездна океана", bg: "#00131F", panel: "#012435", accent: "#00B4D8", accent2: "#48CAE4", buy: "#3DFFB0", sell: "#FF6B7A", font: "Manrope", fallback: "Manrope", mono: "Manrope", core: "jelly", mood: ["dark", "calm"], light: false },
  { id: 8, name: "Золотая роскошь", bg: "#0B0905", panel: "#181206", accent: "#D4AF37", accent2: "#F5E6A8", buy: "#7BE3A0", sell: "#FF7A6B", font: "Cormorant", fallback: "Montserrat", mono: "Montserrat", core: "astrolabe", mood: ["dark", "calm"], light: false },
  { id: 9, name: "Сакура", bg: "#1A0B14", panel: "#2A1420", accent: "#FF9ECB", accent2: "#FFD1E8", buy: "#7CF0B5", sell: "#FF6F91", font: "Zen Maru Gothic", fallback: "Inter", mono: "Inter", core: "sakura", mood: ["dark", "calm"], light: false },
  { id: 10, name: "Лавовое ядро", bg: "#120503", panel: "#24100A", accent: "#FF5A1F", accent2: "#FFB100", buy: "#7DFF9A", sell: "#FF3B2F", font: "Oswald", fallback: "Inter", mono: "Inter", core: "lava", mood: ["dark", "bright"], light: false },
  { id: 11, name: "Арктика", bg: "#EEF6FB", panel: "#FFFFFF", accent: "#0077B6", accent2: "#00B4D8", buy: "#0B8F5A", sell: "#C62839", font: "Inter", fallback: "Inter", mono: "ui-monospace", core: "ice", mood: ["light", "calm"], light: true },
  { id: 12, name: "Графит", bg: "#0E0F11", panel: "#181A1D", accent: "#9AA4B2", accent2: "#E6E9EE", buy: "#3CCB7F", sell: "#E5484D", font: "IBM Plex Sans", fallback: "IBM Plex Sans", mono: "IBM Plex Mono", core: "rings", mood: ["dark", "calm"], light: false },
  { id: 13, name: "Квантовый реактор", bg: "#03080F", panel: "#07131F", accent: "#00E0FF", accent2: "#7CFF00", buy: "#52FF9A", sell: "#FF4D5E", font: "Audiowide", fallback: "Inter", mono: "Inter", core: "reactor", mood: ["dark", "bright"], light: false },
  { id: 14, name: "Чёрная дыра", bg: "#030205", panel: "#0B0810", accent: "#FF9A3C", accent2: "#8E5CFF", buy: "#5CFFB0", sell: "#FF5470", font: "Unbounded", fallback: "Inter", mono: "Inter", core: "blackhole", mood: ["dark", "calm"], light: false },
  { id: 15, name: "Плазменная буря", bg: "#0A0620", panel: "#150F33", accent: "#9D4DFF", accent2: "#3DD6FF", buy: "#48FFB8", sell: "#FF4F81", font: "Russo One", fallback: "Inter", mono: "Inter", core: "plasma", mood: ["dark", "bright"], light: false },
  { id: 16, name: "Изумрудный лес", bg: "#04130C", panel: "#0A2317", accent: "#2EE59D", accent2: "#C6FF6B", buy: "#5DFF8F", sell: "#FF6B5E", font: "Nunito", fallback: "Nunito", mono: "ui-monospace", core: "forest", mood: ["dark", "calm"], light: false },
  { id: 17, name: "Рубиновая ночь", bg: "#12030A", panel: "#22060F", accent: "#FF2E63", accent2: "#FFB3C1", buy: "#4FE3A0", sell: "#FF4444", font: "Playfair Display", fallback: "Inter", mono: "Inter", core: "ruby", mood: ["dark", "calm"], light: false },
  { id: 18, name: "Сапфир", bg: "#030A1F", panel: "#08142F", accent: "#3B82F6", accent2: "#93C5FD", buy: "#34E39B", sell: "#FF5C72", font: "Outfit", fallback: "Outfit", mono: "Outfit", core: "sapphire", mood: ["dark", "calm"], light: false },
  { id: 19, name: "Марсианская база", bg: "#170A05", panel: "#28140C", accent: "#E8743B", accent2: "#FFD1A8", buy: "#6EE7A0", sell: "#FF4B3E", font: "Jura", fallback: "Inter", mono: "Inter", core: "mars", mood: ["dark", "calm"], light: false },
  { id: 20, name: "Неоновый Токио", bg: "#0A0314", panel: "#170829", accent: "#FF007A", accent2: "#00F5D4", buy: "#00F59B", sell: "#FF3355", font: "M PLUS 1p", fallback: "Inter", mono: "Inter", core: "tokyo", mood: ["dark", "bright"], light: false },
  { id: 21, name: "Хрустальный дворец", bg: "#F7F5FF", panel: "#FFFFFF", accent: "#6D4AFF", accent2: "#C2410C", buy: "#087F4F", sell: "#C01F3A", font: "Raleway", fallback: "Raleway", mono: "ui-monospace", core: "palace", mood: ["light", "calm"], light: true },
  { id: 22, name: "Закат в пустыне", bg: "#1C0D12", panel: "#2C1620", accent: "#FF8C42", accent2: "#FFD166", buy: "#6DE89B", sell: "#FF5A5F", font: "Comfortaa", fallback: "Inter", mono: "Inter", core: "dunes", mood: ["dark", "calm"], light: false },
  { id: 23, name: "Жидкий хром", bg: "#0C0D10", panel: "#17191D", accent: "#C9D1DC", accent2: "#7DF9FF", buy: "#45E6A0", sell: "#FF5566", font: "Montserrat Alternates", fallback: "Montserrat", mono: "Montserrat", core: "chrome", mood: ["dark", "calm"], light: false },
  { id: 24, name: "Галактика-вихрь", bg: "#070314", panel: "#110828", accent: "#B388FF", accent2: "#FF80AB", buy: "#69F0AE", sell: "#FF5252", font: "Philosopher", fallback: "Inter", mono: "Inter", core: "galaxy", mood: ["dark", "calm"], light: false },
  { id: 25, name: "Королевский феникс", bg: "#140704", panel: "#26100A", accent: "#FFB703", accent2: "#FB5607", buy: "#70F5A8", sell: "#FF3D3D", font: "El Messiri", fallback: "Inter", mono: "Inter", core: "phoenix", mood: ["dark", "bright"], light: false }
];

function hexToRgb(hex) {
  var h = String(hex || "").replace("#", "");
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  var n = parseInt(h.slice(0, 6), 16);
  if (!isFinite(n)) return { r: 255, g: 255, b: 255 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function rgbToHex(c) {
  var f = function (v) { return Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"); };
  return "#" + f(c.r) + f(c.g) + f(c.b);
}
function mixHex(a, b, t) {
  var x = hexToRgb(a);
  var y = hexToRgb(b);
  return rgbToHex({ r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t });
}
function rgbaOf(hex, a) {
  var c = hexToRgb(hex);
  return "rgba(" + c.r + "," + c.g + "," + c.b + "," + a + ")";
}
function luminanceOf(hex) {
  var c = hexToRgb(hex);
  var f = function (v) {
    v = v / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}
function themeById(id) {
  for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === Number(id)) return THEMES[i];
  return THEMES[0];
}

var fontLinkEl = null;
var loadedFonts = {};
function loadThemeFont(theme) {
  var family = theme.font || "Inter";
  if (loadedFonts[family]) return;
  loadedFonts[family] = true;
  try {
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=" + encodeURIComponent(family).replace(/%20/g, "+") + ":wght@400;600;700&display=swap";
    link.crossOrigin = "anonymous";
    link.onerror = function () {
      /* нет сети — остаётся системный шрифт, ничего не ломается */
    };
    document.head.appendChild(link);
    if (fontLinkEl) {
      /* предыдущая тема освобождает ресурсы: ссылка остаётся, но не используется */
      fontLinkEl = link;
    } else fontLinkEl = link;
  } catch (e) {
    /* пусто */
  }
}

function applyTheme(themeId, opts) {
  var t = themeById(themeId);
  var light = !!t.light;
  var text = light ? "#0B1F2E" : "#F2F4FF";
  var text2 = light ? "rgba(11,31,46,0.72)" : "rgba(242,244,255,0.66)";
  var text3 = light ? "rgba(11,31,46,0.5)" : "rgba(242,244,255,0.42)";
  var panel = light ? "rgba(11,31,46,0.06)" : "rgba(255,255,255,0.055)";
  var panel2 = light ? "rgba(11,31,46,0.1)" : "rgba(255,255,255,0.09)";
  var line = light ? "rgba(11,31,46,0.16)" : "rgba(255,255,255,0.12)";
  var solid = t.panel || (light ? "#FFFFFF" : "#121122");
  var s = document.documentElement.style;
  s.setProperty("--bg", t.bg);
  s.setProperty("--bg2", mixHex(t.bg, light ? "#FFFFFF" : "#FFFFFF", light ? 0.5 : 0.06));
  s.setProperty("--panel", panel);
  s.setProperty("--panel-2", panel2);
  s.setProperty("--panel-solid", solid);
  s.setProperty("--text", text);
  s.setProperty("--text-2", text2);
  s.setProperty("--text-3", text3);
  s.setProperty("--line", line);
  s.setProperty("--accent", t.accent);
  s.setProperty("--accent-2", t.accent2);
  s.setProperty("--buy", t.buy);
  s.setProperty("--sell", t.sell);
  s.setProperty("--font-ui", '"' + (t.fallback || "Inter") + '", "Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif');
  s.setProperty("--font-display", '"' + (t.font || "Orbitron") + '", "Inter", system-ui, sans-serif');
  s.setProperty("--font-mono", '"' + (t.mono || "ui-monospace") + '", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace');
  s.setProperty("--core-glow", rgbaOf(t.accent, 0.42));
  s.setProperty("--glow", "0 0 32px " + rgbaOf(t.accent, 0.35));
  s.setProperty("--shadow", light ? "0 14px 34px rgba(11,31,46,0.14)" : "0 18px 45px rgba(0,0,0,0.45)");
  document.body.setAttribute("data-light", light ? "1" : "0");
  document.body.setAttribute("data-theme", String(t.id));
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", t.bg);
  loadThemeFont(t);
  if (typeof opts === "function") opts(t);
  return t;
}

function themeSwatch(theme) {
  return (
    '<div class="theme-preview" style="background:' + escapeHtml(theme.bg) + '">' +
    '<div class="pv-core" style="background:radial-gradient(circle at 35% 30%, ' + escapeHtml(theme.accent2) + ', ' + escapeHtml(theme.accent) + ' 60%, transparent 72%); box-shadow:0 0 18px ' + escapeHtml(theme.accent) + '"></div>' +
    "</div>"
  );
}
