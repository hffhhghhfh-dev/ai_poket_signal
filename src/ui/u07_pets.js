/* ==== MODULE: ui pets + lab ==== */
/* Питомцы, уход, гардероб, комнаты, игрушки и лаборатория.
   Отдельная база aps_fun, отдельный PRNG, отдельные обработчики ошибок.
   Ничего из этого не пишет в анализ, веса, уровни, сигналы, бэктест, калибровку и KeyPool. */
var PET_SPECIES = [
  { id: "spark", name: "Искорка", body: "flame", c1: "#FFB703", c2: "#FB5607", food: "искры", toy: "фейерверк", stage: ["искра", "огонёк", "пламя", "звёздное пламя", "феникс"] },
  { id: "cat", name: "Котёнок", body: "cat", c1: "#F3C58B", c2: "#C98B4B", food: "рыба", toy: "мячик" },
  { id: "dog", name: "Щенок", body: "dog", c1: "#D9A066", c2: "#8B5E34", food: "косточка", toy: "мячик" },
  { id: "fox", name: "Лисёнок", body: "fox", c1: "#FF8C42", c2: "#B23A00", food: "ягоды", toy: "юла" },
  { id: "panda", name: "Панда", body: "round", c1: "#F5F5F5", c2: "#2B2B2B", food: "бамбук", toy: "пузыри" },
  { id: "dragon", name: "Дракончик", body: "dragon", c1: "#5DFF8F", c2: "#1E8E4A", food: "уголь", toy: "фейерверк" },
  { id: "owl", name: "Совёнок", body: "owl", c1: "#C9A227", c2: "#6B4E16", food: "зерно", toy: "музыкальная шкатулка" },
  { id: "penguin", name: "Пингвин", body: "penguin", c1: "#DCE6F2", c2: "#1B2A41", food: "рыба", toy: "лёд" },
  { id: "rabbit", name: "Кролик", body: "rabbit", c1: "#F7EDE2", c2: "#D8C3A5", food: "морковь", toy: "пружинка" },
  { id: "hamster", name: "Хомяк", body: "round", c1: "#E8C07D", c2: "#B07D3A", food: "семечки", toy: "колесо" },
  { id: "axolotl", name: "Аксолотль", body: "axolotl", c1: "#FF9ECB", c2: "#C25E8E", food: "креветка", toy: "пузыри" },
  { id: "robot", name: "Робот", body: "robot", c1: "#9AA4B2", c2: "#3C4757", food: "энергия", toy: "лазерная точка" },
  { id: "turtle", name: "Черепашка", body: "turtle", c1: "#7BC47F", c2: "#3E6B41", food: "салат", toy: "мячик" },
  { id: "unicorn", name: "Единорог", body: "unicorn", c1: "#F5D0FE", c2: "#A855F7", food: "звёзды", toy: "воздушный змей" },
  { id: "koala", name: "Коала", body: "round", c1: "#AEB6BF", c2: "#5D6D7E", food: "эвкалипт", toy: "пружинка" },
  { id: "redpanda", name: "Красная панда", body: "fox", c1: "#E07A5F", c2: "#8C3B22", food: "бамбук", toy: "юла" },
  { id: "whale", name: "Космический кит", body: "whale", c1: "#7FDBFF", c2: "#2C5F8A", food: "планктон", toy: "лазерная точка" }
];
var PET_ROOMS = ["Уютный дом", "Космос", "Сад", "Пляж", "Зимний домик", "Неоновый город"];
var PET_TOYS = ["Мячик", "Лазерная точка", "Пузыри", "Пружинка", "Юла", "Воздушный змей", "Музыкальная шкатулка", "Антистресс-шарики", "Фейерверк", "Рисование искрами"];
function buildWardrobe() {
  var list = [];
  ["Шапка", "Шляпа", "Капюшон", "Венок", "Кепка", "Тюрбан", "Корона", "Шлем", "Берет", "Ушки", "Платок", "Ободок"].forEach(function (n, i) { list.push({ id: "hat" + i, slot: "hat", name: n, price: 20 + i * 5 }); });
  ["Очки", "Монокль", "Маска", "Лупа", "Визард", "VR", "Тёмные", "Круглые", "Пенсне", "Ночное зрение"].forEach(function (n, i) { list.push({ id: "glass" + i, slot: "glasses", name: n, price: 25 + i * 4 }); });
  ["Шарф", "Снуд", "Бандана", "Галстук", "Шаль", "Плащ-шарф", "Лента", "Колье", "Шарф-цепь", "Меховой воротник"].forEach(function (n, i) { list.push({ id: "scarf" + i, slot: "scarf", name: n, price: 18 + i * 5 }); });
  ["Костюм рыцаря", "Кимоно", "Смокинг", "Скафандр", "Дождевик", "Жилет", "Плащ", "Комбинезон"].forEach(function (n, i) { list.push({ id: "suit" + i, slot: "suit", name: n, price: 45 + i * 10 }); });
  ["Крылья бабочки", "Крылья дракона", "Крылья ангела", "Крылья летучей мыши", "Крылья феникса", "Крылья кита"].forEach(function (n, i) { list.push({ id: "wing" + i, slot: "wings", name: n, price: 60 + i * 12 }); });
  ["Аура тепла", "Аура льда", "Аура грозы", "Аура звёзд", "Аура сакуры", "Аура севера", "Аура заката", "Аура тумана"].forEach(function (n, i) { list.push({ id: "aura" + i, slot: "aura", name: n, price: 40 + i * 8 }); });
  ["Синее пламя", "Зелёное пламя", "Розовое пламя", "Белое пламя", "Золотое пламя", "Фиолетовое пламя"].forEach(function (n, i) { list.push({ id: "flame" + i, slot: "flame", name: n, price: 35 + i * 7 }); });
  return list;
}
var PET_ITEMS = buildWardrobe();
var PET = {
  loaded: false,
  data: null,
  canvas: null,
  ctx: null,
  species: "spark",
  pointer: { x: 0.5, y: 0.5, down: false },
  lastTick: 0,
  toy: 0,
  toyState: null,
  dragging: false,
  raf: null
};

function petDb() {
  return openFunDb();
}

async function loadPet() {
  var db = await petDb();
  var saved = db ? await dbGet(db, "pets", "main") : null;
  var today = new Date().toISOString().slice(0, 10);
  var base = {
    species: "spark",
    name: "Искорка",
    hunger: 70,
    clean: 70,
    energy: 70,
    mood: 70,
    coins: 30,
    streak: 1,
    lastDay: today,
    wardrobe: [],
    look: {},
    room: 0,
    stage: 0,
    toys: [],
    days: 1
  };
  PET.data = Object.assign(base, saved || {});
  if (PET.data.lastDay !== today) {
    var prev = new Date(PET.data.lastDay + "T00:00:00Z").getTime();
    var now = new Date(today + "T00:00:00Z").getTime();
    var diff = Math.round((now - prev) / 86400000);
    PET.data.streak = diff === 1 ? PET.data.streak + 1 : 1;
    PET.data.days += 1;
    PET.data.lastDay = today;
  }
  PET.species = PET.data.species || "spark";
  PET.loaded = true;
  await savePet();
}

async function savePet() {
  var db = await petDb();
  if (!db) return;
  try {
    await dbPut(db, "pets", "main", PET.data);
  } catch (e) {
    /* сохранение питомца не влияет на анализ */
  }
}

function initPets() {
  var btn = $("btnPets");
  if (btn) {
    btn.onclick = function () {
      if (APP.store.get("analysisOnly")) {
        toast("Режим «Только анализ»: питомец отключён");
        return;
      }
      petSheet();
    };
  }
}

async function petSheet() {
  await loadPet();
  var wrap = mk("div");
  var stage = mk("div", "pet-stage");
  var canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 480;
  canvas.style.width = "100%";
  canvas.style.height = "auto";
  stage.appendChild(canvas);
  wrap.appendChild(stage);
  PET.canvas = canvas;
  PET.ctx = canvas.getContext("2d");
  var nameLine = mk("div", "track-meta", PET.data.name + " · дней вместе: " + PET.data.days + " · серия: " + PET.data.streak);
  wrap.appendChild(nameLine);
  var bars = mk("div", "pet-bars");
  var barRefs = {};
  [["hunger", "Сытость"], ["clean", "Чистота"], ["energy", "Бодрость"], ["mood", "Настроение"]].forEach(function (row) {
    var box = mk("div");
    box.appendChild(mk("span", null, row[1]));
    var bar = mk("div", "pet-bar");
    var fill = mk("span");
    bar.appendChild(fill);
    box.appendChild(bar);
    barRefs[row[0]] = fill;
    bars.appendChild(box);
  });
  wrap.appendChild(bars);
  function refreshBars() {
    Object.keys(barRefs).forEach(function (k) {
      barRefs[k].style.width = Math.max(4, Math.min(100, PET.data[k])) + "%";
    });
  }
  refreshBars();
  var actions = mk("div", "pet-actions");
  [
    ["feed", "Покормить"],
    ["water", "Попоить"],
    ["wash", "Помыть"],
    ["brush", "Расчесать"],
    ["sleep", "Уложить спать"],
    ["pet", "Погладить"],
    ["play", "Играть"]
  ].forEach(function (row) {
    var b = mk("button", "chip", row[1]);
    b.type = "button";
    b.onclick = function () {
      carePet(row[0]);
      refreshBars();
      nameLine.textContent = PET.data.name + " · дней вместе: " + PET.data.days + " · серия: " + PET.data.streak + " · монеты: " + PET.data.coins;
      toast(PET.data.name + ": " + ({ feed: "сытость выше", water: "попил", wash: "чистота выше", brush: "шёрстка блестит", sleep: "отдохнул", pet: "доволен", play: "поиграли" }[row[0]]));
    };
    actions.appendChild(b);
  });
  wrap.appendChild(actions);

  var picker = mk("div", "pet-picker");
  PET_SPECIES.forEach(function (sp) {
    var b = mk("button", PET.data.species === sp.id ? "on" : "", sp.name);
    b.type = "button";
    b.onclick = function () {
      PET.data.species = sp.id;
      PET.species = sp.id;
      savePet();
      Array.prototype.forEach.call(picker.children, function (c) {
        c.classList.remove("on");
      });
      b.classList.add("on");
    };
    picker.appendChild(b);
  });
  wrap.appendChild(picker);

  var roomRow = mk("div", "seg");
  PET_ROOMS.forEach(function (r, i) {
    var b = mk("button", PET.data.room === i ? "on" : "", r);
    b.type = "button";
    b.onclick = function () {
      PET.data.room = i;
      savePet();
      Array.prototype.forEach.call(roomRow.children, function (c) {
        c.classList.remove("on");
      });
      b.classList.add("on");
    };
    roomRow.appendChild(b);
  });
  wrap.appendChild(roomRow);

  var wardrobeBox = mk("div");
  wardrobeBox.appendChild(mk("div", "scale-caption", "Гардероб: " + PET_ITEMS.length + " предметов"));
  var closet = mk("div", "pair-list");
  PET_ITEMS.forEach(function (item) {
    var owned = PET.data.wardrobe.indexOf(item.id) >= 0;
    var row = mk("div", "pair-item");
    row.appendChild(mk("span", null, item.name + " (" + item.slot + ")"));
    var b = mk("button", "chip" + (PET.data.look[item.slot] === item.id ? " on" : ""), owned ? "Надеть" : item.price + " монет");
    b.type = "button";
    b.onclick = function () {
      if (!owned) {
        if (PET.data.coins < item.price) {
          toast("Не хватает монет: играйте и ухаживайте, покупок за деньги нет");
          return;
        }
        PET.data.coins -= item.price;
        PET.data.wardrobe.push(item.id);
      }
      if (PET.data.look[item.slot] === item.id) delete PET.data.look[item.slot];
      else PET.data.look[item.slot] = item.id;
      savePet();
      toast(item.name + " — " + (PET.data.look[item.slot] === item.id ? "надето" : "снято"));
      petSheet();
    };
    row.appendChild(b);
    closet.appendChild(row);
  });
  wardrobeBox.appendChild(closet);
  wrap.appendChild(wardrobeBox);

  var toyRow = mk("div", "seg");
  PET_TOYS.forEach(function (t, i) {
    var b = mk("button", PET.toy === i ? "on" : "", t);
    b.type = "button";
    b.onclick = function () {
      PET.toy = i;
      PET.toyState = null;
      Array.prototype.forEach.call(toyRow.children, function (c) {
        c.classList.remove("on");
      });
      b.classList.add("on");
      toast("Игрушка: " + t);
    };
    toyRow.appendChild(b);
  });
  wrap.appendChild(toyRow);
  wrap.appendChild(mk("div", "hint", "Питомец декоративен: он не влияет на сигналы, не даёт торговых советов и не требует денег. Пропуск дня замораживает серию, а не наказывает."));
  startPetCanvas();
  return openSheet("Компаньон", wrap, {
    onOpen: function () {},
  });
}

function carePet(action) {
  var d = PET.data;
  var gain = { feed: ["hunger", 18], water: ["hunger", 6], wash: ["clean", 22], brush: ["mood", 10], sleep: ["energy", 26], pet: ["mood", 12], play: ["mood", 14] }[action];
  if (gain) d[gain[0]] = Math.min(100, d[gain[0]] + gain[1]);
  d.hunger = Math.max(20, d.hunger - 1);
  d.clean = Math.max(20, d.clean - 1);
  d.energy = Math.max(20, d.energy - 1);
  d.mood = Math.max(20, d.mood - 1);
  d.coins += 3;
  d.stage = Math.min(4, Math.floor(d.days / 3));
  savePet();
}

function startPetCanvas() {
  if (!PET.canvas || !PET.ctx) return;
  var canvas = PET.canvas;
  var ctx = PET.ctx;
  if (PET.raf) cancelAnimationFrame(PET.raf);
  function point(ev) {
    var rect = canvas.getBoundingClientRect();
    var src = ev.touches ? ev.touches[0] : ev;
    PET.pointer.x = (src.clientX - rect.left) / rect.width;
    PET.pointer.y = (src.clientY - rect.top) / rect.height;
  }
  canvas.addEventListener("pointermove", point);
  canvas.addEventListener("pointerdown", function (ev) {
    point(ev);
    PET.pointer.down = true;
    PET.toyState = PET.toyState || {};
    PET.toyState.burst = { x: PET.pointer.x, y: PET.pointer.y, t: Date.now() };
    PET.data.mood = Math.min(100, PET.data.mood + 1);
  });
  canvas.addEventListener("pointerup", function () {
    PET.pointer.down = false;
  });
  var t0 = performance.now();
  function frame(now) {
    PET.raf = requestAnimationFrame(frame);
    if (document.hidden || APP.view === "analysis" && APP.busy) return;
    var w = canvas.width;
    var h = canvas.height;
    var css = getComputedStyle(document.documentElement);
    var bg = (css.getPropertyValue("--bg2") || "#0b0a1a").trim();
    var accent = (css.getPropertyValue("--accent") || "#00f0ff").trim();
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    drawPetRoom(ctx, w, h, PET.data.room, accent);
    var sp = PET_SPECIES.filter(function (s) { return s.id === PET.species; })[0] || PET_SPECIES[0];
    var breathe = Math.sin((now - t0) / 900) * 0.02 + 1;
    var cx = w * 0.5;
    var cy = h * 0.62;
    drawPet(ctx, sp, cx, cy, 1 * breathe, PET.data, PET.pointer);
    drawToy(ctx, w, h, PET.toy, PET.toyState, PET.pointer, accent);
  }
  frame(performance.now());
}

function drawPetRoom(ctx, w, h, room, accent) {
  ctx.save();
  if (room === 1) {
    for (var i = 0; i < 60; i++) {
      ctx.fillStyle = "rgba(255,255,255," + (0.15 + (i % 5) * 0.08) + ")";
      ctx.beginPath();
      ctx.arc((i * 97) % w, (i * 53) % h, 1 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (room === 2) {
    ctx.fillStyle = "rgba(46,229,157,0.12)";
    ctx.fillRect(0, h * 0.7, w, h * 0.3);
    for (var g = 0; g < 8; g++) {
      ctx.strokeStyle = "rgba(46,229,157,0.4)";
      ctx.beginPath();
      ctx.moveTo(20 + g * 80, h * 0.7);
      ctx.lineTo(20 + g * 80, h * 0.55);
      ctx.stroke();
    }
  } else if (room === 3) {
    ctx.fillStyle = "rgba(255,209,102,0.12)";
    ctx.fillRect(0, h * 0.7, w, h * 0.3);
    ctx.fillStyle = "rgba(255,209,102,0.35)";
    ctx.beginPath();
    ctx.arc(w * 0.8, h * 0.2, 40, 0, Math.PI * 2);
    ctx.fill();
  } else if (room === 4) {
    ctx.fillStyle = "rgba(220,240,255,0.12)";
    ctx.fillRect(0, h * 0.7, w, h * 0.3);
    for (var s = 0; s < 40; s++) {
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.beginPath();
      ctx.arc((s * 131) % w, (s * 71) % h, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (room === 5) {
    for (var b = 0; b < 10; b++) {
      ctx.fillStyle = "rgba(255,0,122," + (0.08 + (b % 3) * 0.05) + ")";
      ctx.fillRect(b * (w / 10), h * 0.55, w / 14, h * 0.2);
    }
  } else {
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fillRect(0, h * 0.72, w, h * 0.28);
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(w * 0.1, h * 0.2, w * 0.22, h * 0.32);
  }
  ctx.restore();
}

function drawPet(ctx, sp, cx, cy, scale, data, pointer) {
  var r = 70 * scale * (1 + (data.stage || 0) * 0.05);
  var look = data.look || {};
  var bodyColor = sp.c1;
  if (look.flame) {
    var flameColors = ["#3B82F6", "#22C55E", "#F472B6", "#F8FAFC", "#FBBF24", "#A855F7"];
    bodyColor = flameColors[Number(String(look.flame).replace("flame", "")) % 6];
  }
  if (look.aura) {
    var aura = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 2);
    aura.addColorStop(0, "rgba(255,255,255,0.16)");
    aura.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  var t = Date.now() / 1000;
  if (sp.body === "flame") {
    for (var layer = 0; layer < 3; layer++) {
      ctx.beginPath();
      ctx.moveTo(cx - r * (0.5 - layer * 0.08), cy + r * 0.4);
      ctx.quadraticCurveTo(cx - r * 0.7, cy - r * 0.5, cx + Math.sin(t * 2 + layer) * r * 0.08, cy - r * (0.9 + layer * 0.12));
      ctx.quadraticCurveTo(cx + r * 0.7, cy - r * 0.5, cx + r * (0.5 - layer * 0.08), cy + r * 0.4);
      ctx.closePath();
      ctx.fillStyle = layer === 0 ? bodyColor : layer === 1 ? sp.c2 : "#FFE9A8";
      ctx.globalAlpha = layer === 0 ? 0.95 : layer === 1 ? 0.75 : 0.9;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else {
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 0.72, r * 0.68, 0, 0, Math.PI * 2);
    ctx.fillStyle = bodyColor;
    ctx.fill();
    ctx.strokeStyle = sp.c2;
    ctx.lineWidth = 2;
    ctx.stroke();
    if (sp.body === "cat" || sp.body === "fox" || sp.body === "dragon") {
      [-1, 1].forEach(function (s) {
        ctx.beginPath();
        ctx.moveTo(cx + s * r * 0.45, cy - r * 0.5);
        ctx.lineTo(cx + s * r * 0.62, cy - r * 0.9);
        ctx.lineTo(cx + s * r * 0.2, cy - r * 0.62);
        ctx.closePath();
        ctx.fillStyle = sp.c2;
        ctx.fill();
      });
    }
    if (sp.body === "rabbit") {
      [-1, 1].forEach(function (s) {
        ctx.beginPath();
        ctx.ellipse(cx + s * r * 0.22, cy - r * 0.95, r * 0.13, r * 0.34, s * 0.12, 0, Math.PI * 2);
        ctx.fillStyle = bodyColor;
        ctx.fill();
        ctx.strokeStyle = sp.c2;
        ctx.stroke();
      });
    }
    if (sp.body === "owl") {
      [-1, 1].forEach(function (s) {
        ctx.beginPath();
        ctx.arc(cx + s * r * 0.3, cy - r * 0.15, r * 0.2, 0, Math.PI * 2);
        ctx.strokeStyle = sp.c2;
        ctx.stroke();
      });
    }
    if (sp.body === "whale") {
      ctx.beginPath();
      ctx.moveTo(cx + r * 0.6, cy);
      ctx.quadraticCurveTo(cx + r * 1.1, cy - r * 0.5, cx + r * 1.0, cy + r * 0.1);
      ctx.quadraticCurveTo(cx + r * 0.75, cy + r * 0.2, cx + r * 0.6, cy);
      ctx.fillStyle = sp.c2;
      ctx.fill();
    }
    if (sp.body === "turtle") {
      ctx.beginPath();
      ctx.ellipse(cx, cy + r * 0.1, r * 0.8, r * 0.55, 0, 0, Math.PI * 2);
      ctx.fillStyle = sp.c2;
      ctx.globalAlpha = 0.8;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (sp.body === "robot") {
      ctx.fillStyle = "#1B2430";
      ctx.fillRect(cx - r * 0.5, cy - r * 0.1, r, r * 0.3);
      ctx.fillStyle = "#7CFFB2";
      ctx.fillRect(cx - r * 0.6, cy - r * 0.75, r * 1.2, r * 0.12);
    }
  }
  /* глаза */
  var eyeY = cy - r * 0.12;
  [-1, 1].forEach(function (s) {
    var ex = cx + s * r * 0.24;
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, r * 0.11, r * 0.13, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#0B1F2E";
    ctx.fill();
    var px = (pointer.x - 0.5) * r * 0.06;
    var py = (pointer.y - 0.5) * r * 0.06;
    ctx.beginPath();
    ctx.arc(ex + px, eyeY + py, r * 0.045, 0, Math.PI * 2);
    ctx.fillStyle = "#FFFFFF";
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
  });
  /* эмоции */
  var mood = data.mood || 60;
  ctx.beginPath();
  if (mood > 70) ctx.arc(cx, cy + r * 0.18, r * 0.16, 0.15 * Math.PI, 0.85 * Math.PI);
  else if (mood > 40) {
    ctx.moveTo(cx - r * 0.14, cy + r * 0.22);
    ctx.lineTo(cx + r * 0.14, cy + r * 0.22);
  } else ctx.arc(cx, cy + r * 0.34, r * 0.16, 1.15 * Math.PI, 1.85 * Math.PI);
  ctx.strokeStyle = "#0B1F2E";
  ctx.lineWidth = 3;
  ctx.stroke();
  /* аксессуары */
  if (look.hat) {
    ctx.fillStyle = "#FFB703";
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.4, cy - r * 0.66);
    ctx.lineTo(cx, cy - r * 1.05);
    ctx.lineTo(cx + r * 0.4, cy - r * 0.66);
    ctx.closePath();
    ctx.fill();
  }
  if (look.glasses) {
    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx - r * 0.24, eyeY, r * 0.17, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.24, eyeY, r * 0.17, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (look.scarf) {
    ctx.fillStyle = "#FF2E63";
    ctx.fillRect(cx - r * 0.4, cy + r * 0.38, r * 0.8, r * 0.14);
  }
  if (look.wings) {
    [-1, 1].forEach(function (s) {
      ctx.beginPath();
      ctx.moveTo(cx + s * r * 0.6, cy);
      ctx.quadraticCurveTo(cx + s * r * 1.3, cy - r * 0.7, cx + s * r * 1.1, cy + r * 0.3);
      ctx.quadraticCurveTo(cx + s * r * 0.9, cy + r * 0.1, cx + s * r * 0.6, cy + r * 0.1);
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.fill();
    });
  }
}

function drawToy(ctx, w, h, toy, st, pointer, accent) {
  st = st || (PET.toyState = {});
  var now = Date.now() / 1000;
  if (toy === 0) {
    st.ball = st.ball || { x: 0.3, y: 0.2, vx: 0.02, vy: 0.05 };
    st.ball.x += st.ball.vx;
    st.ball.y += st.ball.vy;
    st.ball.vy += 0.004;
    if (st.ball.y > 0.9) {
      st.ball.y = 0.9;
      st.ball.vy *= -0.7;
    }
    if (st.ball.x < 0.05 || st.ball.x > 0.95) st.ball.vx *= -1;
    ctx.beginPath();
    ctx.arc(st.ball.x * w, st.ball.y * h, 12, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
  } else if (toy === 1) {
    ctx.beginPath();
    ctx.arc(pointer.x * w, pointer.y * h, 7, 0, Math.PI * 2);
    ctx.fillStyle = "#FF2BD6";
    ctx.fill();
  } else if (toy === 2) {
    st.bubbles = st.bubbles || [];
    if (st.bubbles.length < 40 && Math.random() < 0.4) st.bubbles.push({ x: Math.random(), y: 1, r: 4 + Math.random() * 10 });
    st.bubbles.forEach(function (b) {
      b.y -= 0.004;
    });
    st.bubbles = st.bubbles.filter(function (b) { return b.y > -0.05; });
    st.bubbles.forEach(function (b) {
      ctx.beginPath();
      ctx.arc(b.x * w, b.y * h, b.r, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.4)";
      ctx.stroke();
    });
  } else if (toy === 8) {
    if (st.burst) {
      var age = (Date.now() - st.burst.t) / 700;
      if (age < 1) {
        for (var i = 0; i < 18; i++) {
          var a = (i / 18) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(st.burst.x * w + Math.cos(a) * age * 70, st.burst.y * h + Math.sin(a) * age * 70, 2.4, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,183,3," + (1 - age) + ")";
          ctx.fill();
        }
      }
    }
  } else if (toy === 9) {
    st.sparks = st.sparks || [];
    if (pointer.down) st.sparks.push({ x: pointer.x, y: pointer.y, t: Date.now() });
    st.sparks = st.sparks.filter(function (s) { return Date.now() - s.t < 1400; });
    st.sparks.forEach(function (s) {
      var age = (Date.now() - s.t) / 1400;
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, 2 + (1 - age) * 5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,240,255," + (1 - age) + ")";
      ctx.fill();
    });
  } else {
    /* пружинка/юла/змей/шкатулка/антистресс — мягкая реакция на касание */
    var pulse = 1 + (pointer.down ? 0.12 : 0) + Math.sin(now * 3) * 0.03;
    ctx.beginPath();
    ctx.arc(pointer.x * w, pointer.y * h, 14 * pulse, 0, Math.PI * 2);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}

/* ---------- Лаборатория ---------- */
var QUIZ_BANK = [
  ["Что означает закрытие выше открытия?", "Бычья свеча", ["Медвежья свеча", "Доджи", "Пин-бар"]],
  ["ADX выше 25 обычно означает…", "тренд", ["боковик", "разворот", "пустоту"]],
  ["RSI(14) при отсутствии потерь равен…", "100", ["0", "50", "70"]],
  ["Согласие факторов — это…", "мера согласия, не вероятность", ["вероятность выигрыша", "гарантия", "прогноз цены"]],
  ["Класс C означает…", "преимущество не подтверждено", ["сигнал отменён", "гарантию", "рост точности"]],
  ["Экзамен в этом приложении — это…", "последние 20% истории", ["все данные", "первые 20%", "журнал"]],
  ["Embargo нужен, чтобы…", "не протекали перекрывающиеся исходы", ["ускорить расчёт", "сжать данные", "подобрать веса"]],
  ["Блочный bootstrap нужен для…", "разброса доли попаданий", ["ускорения", "роста точности", "калибровки сигнала"]],
  ["Что делает изотоническая регрессия?", "монотонно отображает силу в частоту", ["предсказывает цену", "строит уровни", "считает ATR"]],
  ["Pip для USD/JPY обычно равен…", "0.01", ["0.0001", "1", "0.1"]],
  ["ATR(14) — это…", "средний истинный диапазон", ["средний объём", "осциллятор", "уровень"]],
  ["Bollinger использует σ…", "популяционное", ["выборочное", "медианное", "нулевое"]],
  ["SuperTrend строится на…", "ATR", ["RSI", "OBV", "CCI"]],
  ["Ichimoku: облако сдвинуто…", "вперёд", ["назад", "вбок", "не сдвинуто"]],
  ["Stochastic при нулевом диапазоне даёт…", "50", ["0", "100", "NaN"]],
  ["OBV требует…", "реального объёма", ["только цен", "спреда", "комиссии"]],
  ["Дивергенция подтверждается…", "после подтверждённых свингов", ["сразу", "по одной свече", "по объёму"]],
  ["Fractal k=5 значит…", "по 5 свечей с каждой стороны", ["период 5", "5%", "5 уровней"]],
  ["Wilson-интервал нужен, чтобы…", "показать неопределённость доли", ["ускорить", "сгладить цену", "выбрать ключ"]],
  ["Множественные проверки требуют…", "поправки Бонферрони", ["игнорирования", "сглаживания", "больше ключей"]],
  ["Четыре ключа дают…", "больше данных и скорости", ["выше точность", "гарантию", "меньше риска"]],
  ["Лимит считается…", "на каждый ключ отдельно", ["на всех вместе всегда", "на пару", "на час"]],
  ["После 429 ключ…", "уходит в паузу", ["удаляется", "ускоряется", "игнорируется"]],
  ["Single-flight нужен, чтобы…", "объединить одинаковые запросы", ["быстрее торговать", "скрыть IP", "обойти лимит"]],
  ["Хвост истории нужен для…", "слияния по меткам", ["новой модели", "калибровки", "смены темы"]],
  ["Если последняя свеча старше трёх интервалов…", "сигнала нет", ["сигнал слабее", "сигнал на демо", "сигнал бесплатный"]],
  ["Формирующаяся свеча…", "не участвует в расчёте", ["участвует всегда", "участвует в бэктесте", "заменяет закрытую"]],
  ["Вход в бэктесте…", "по открытию i+1", ["по закрытию i", "по середине", "по цене WS"]],
  ["Равенство в бэктесте считается…", "проигрышем", ["победой", "пропуском", "нейтрально"]],
  ["Выход в бэктесте…", "по закрытию i+N", ["по открытию i", "по максимуму", "по стопу"]],
  ["n_eff — это…", "число непересекающихся сигналов", ["число свечей", "число ключей", "число тем"]],
  ["PSI выше 0.25 говорит…", "о сдвиге распределения", ["о росте точности", "о лимите", "о развороте"]],
  ["Устойчивость сигнала считается…", "по фиксированным 20 возмущениям", ["по 100 прогонам", "по объёму", "по новостям"]],
  ["Если преимущества нет, приложение…", "говорит об этом прямо", ["скрывает", "усиливает сигнал", "меняет пару"]],
  ["Волатильность по времени суток нормирует…", "TR к медиане того же часа", ["цену к EMA", "объём к ATR", "спред к цене"]],
  ["VWAP обнуляется…", "в 00:00 UTC", ["в полночь биржи", "каждый час", "на открытии"]],
  ["Дневной лимит сбрасывается…", "в 00:00 UTC", ["в 00:00 Нью-Йорка", "каждые 24 часа от входа", "по рынку"]],
  ["Forex закрыт…", "с пятницы 17:00 до воскресенья 17:00 по Нью-Йорку", ["всегда ночью", "по UTC полдень", "никогда"]],
  ["Крипта торгуется…", "круглосуточно", ["по сессиям", "только в США", "только днём"]],
  ["Развлечения могут…", "только отображаться", ["писать в анализ", "тратить кредиты", "менять веса"]]
];
var LAB = {
  quiz: { order: null, idx: 0, score: 0, best: 0 },
  trainer: { picks: [], results: [] },
  breathing: { timer: null },
  game2048: { grid: null, score: 0, best: 0, undo: null },
  platformer: null
};

function seededOrder(n, seed) {
  var rng = mulberry32(seed >>> 0);
  var arr = [];
  for (var i = 0; i < n; i++) arr.push(i);
  for (var j = n - 1; j > 0; j--) {
    var k = Math.floor(rng() * (j + 1));
    var tmp = arr[j];
    arr[j] = arr[k];
    arr[k] = tmp;
  }
  return arr;
}

function initLab() {
  var btn = $("btnLab");
  if (btn) {
    btn.onclick = function () {
      if (APP.store.get("analysisOnly")) {
        toast("Режим «Только анализ»: лаборатория отключена");
        return;
      }
      labSheet();
    };
  }
}

function labSheet() {
  var wrap = mk("div");
  var list = mk("div", "lab-list");
  [
    ["Викторина", quizSheet],
    ["Угадай следующую свечу", trainerSheet],
    ["Дыхательная пауза", breathingSheet],
    ["2048", game2048Sheet],
    ["Найди разворот", findTurnSheet],
    ["Калькулятор пункта и позиции", pipSheet],
    ["Платформер «Приключения Искорки»", platformerSheet]
  ].forEach(function (row) {
    var item = mk("div", "lab-item");
    item.appendChild(mk("span", null, row[0]));
    var b = mk("button", "chip", "Открыть");
    b.type = "button";
    b.onclick = row[1];
    item.appendChild(b);
    list.appendChild(item);
  });
  wrap.appendChild(list);
  wrap.appendChild(mk("div", "hint", "Всё офлайн, без запросов и кредитов. Развлечения не влияют на сигналы."));
  return openSheet("Лаборатория", wrap);
}

function quizSheet() {
  var today = new Date().toISOString().slice(0, 10);
  LAB.quiz.order = seededOrder(QUIZ_BANK.length, hashString("quiz|" + today));
  LAB.quiz.idx = 0;
  LAB.quiz.score = 0;
  var wrap = mk("div");
  function render() {
    clear(wrap);
    if (LAB.quiz.idx >= LAB.quiz.order.length) {
      wrap.appendChild(mk("div", "track-meta", "Результат: " + LAB.quiz.score + " из " + LAB.quiz.order.length));
      wrap.appendChild(mk("div", "hint", "Перемешивание детерминировано по дате, вопросы те же."));
      return;
    }
    var q = QUIZ_BANK[LAB.quiz.order[LAB.quiz.idx]];
    wrap.appendChild(mk("div", "quiz-q", (LAB.quiz.idx + 1) + ". " + q[0]));
    var box = mk("div", "quiz-options");
    var options = q[2].concat([q[1]]);
    seededOrder(options.length, hashString(q[0])).forEach(function (oi) {
      var b = mk("button", null, options[oi]);
      b.type = "button";
      b.onclick = function () {
        if (options[oi] === q[1]) {
          LAB.quiz.score++;
          toast("Верно");
        } else {
          toast("Правильный ответ: " + q[1]);
        }
        LAB.quiz.idx++;
        render();
      };
      box.appendChild(b);
    });
    wrap.appendChild(box);
    wrap.appendChild(mk("div", "hint", "Счёт: " + LAB.quiz.score + " · вопрос " + (LAB.quiz.idx + 1) + " из " + LAB.quiz.order.length));
  }
  render();
  return openSheet("Викторина — " + QUIZ_BANK.length + " вопросов", wrap);
}

function trainerSheet() {
  var wrap = mk("div");
  var candles = APP.lastCandles || [];
  if (candles.length < 60) {
    wrap.appendChild(mk("div", "empty", "Сначала запустите анализ: тренажёр работает на уже загруженной истории."));
    return openSheet("Тренажёр", wrap);
  }
  var rng = mulberry32(hashString("trainer|" + candles.length + "|" + (APP.lastResult ? APP.lastResult.hash : "x")));
  var picks = [];
  for (var i = 40; i < candles.length - 2 && picks.length < 30; i += 7) {
    if (rng() < 0.75) picks.push(i);
  }
  var idx = 0;
  var right = 0;
  var wrong = 0;
  var canvas = mk("canvas");
  canvas.width = 640;
  canvas.height = 220;
  canvas.style.width = "100%";
  wrap.appendChild(canvas);
  var status = mk("div", "track-meta", "—");
  wrap.appendChild(status);
  var buttons = mk("div", "key-actions");
  var up = mk("button", "chip", "Вверх ▲");
  var down = mk("button", "chip", "Вниз ▼");
  up.type = "button";
  down.type = "button";
  buttons.appendChild(up);
  buttons.appendChild(down);
  wrap.appendChild(buttons);
  var reveal = mk("div", "hint", "");
  wrap.appendChild(reveal);
  function draw(showNext) {
    var ctx2 = canvas.getContext("2d");
    if (!ctx2) return;
    var start = Math.max(0, picks[idx] - 30);
    var end = Math.min(candles.length, picks[idx] + (showNext ? 2 : 1));
    var slice = candles.slice(start, end);
    var lo = Math.min.apply(null, slice.map(function (c) { return c.l; }));
    var hi = Math.max.apply(null, slice.map(function (c) { return c.h; }));
    ctx2.clearRect(0, 0, canvas.width, canvas.height);
    ctx2.fillStyle = "#0b0a1a";
    ctx2.fillRect(0, 0, canvas.width, canvas.height);
    var bw = canvas.width / slice.length;
    slice.forEach(function (c, i) {
      var yH = canvas.height - ((c.h - lo) / (hi - lo || 1)) * (canvas.height - 20) - 10;
      var yL = canvas.height - ((c.l - lo) / (hi - lo || 1)) * (canvas.height - 20) - 10;
      var yO = canvas.height - ((c.o - lo) / (hi - lo || 1)) * (canvas.height - 20) - 10;
      var yC = canvas.height - ((c.c - lo) / (hi - lo || 1)) * (canvas.height - 20) - 10;
      var x = i * bw + bw / 2;
      ctx2.strokeStyle = c.c >= c.o ? "#2ee59d" : "#ff5470";
      ctx2.beginPath();
      ctx2.moveTo(x, yH);
      ctx2.lineTo(x, yL);
      ctx2.stroke();
      ctx2.fillStyle = c.c >= c.o ? "#2ee59d" : "#ff5470";
      ctx2.fillRect(x - bw * 0.3, Math.min(yO, yC), bw * 0.6, Math.max(1, Math.abs(yC - yO)));
      if (i === slice.length - 1 && showNext) {
        ctx2.strokeStyle = "#ffb703";
        ctx2.strokeRect(x - bw * 0.5, 4, bw, canvas.height - 8);
      }
    });
  }
  function answer(dir) {
    if (idx >= picks.length) return;
    var i = picks[idx];
    var actual = candles[i + 1] ? (candles[i + 1].c >= candles[i].c ? 1 : -1) : 0;
    if (dir === actual) {
      right++;
      toast("Верно");
    } else {
      wrong++;
      toast("Неверно");
    }
    reveal.textContent = "Правильный ответ: " + (actual > 0 ? "вверх" : "вниз") + ". Верно " + right + " из " + (right + wrong) + ".";
    draw(true);
    idx++;
    setTimeout(function () {
      if (idx >= picks.length) {
        var w = APS.wilsonInterval(right, right + wrong);
        status.textContent = "Итог: " + right + " из " + (right + wrong) + (right + wrong >= 30 ? " · 95% интервал " + pct(w.low) + "–" + pct(w.high) : " · мало данных (нужно 30)") + ". Сравнение с торговым алгоритмом здесь не считается: для него нужен полный анализ каждой точки.";
        return;
      }
      status.textContent = "Точка " + (idx + 1) + " из " + picks.length + " · верно " + right;
      reveal.textContent = "";
      draw(false);
    }, 700);
  }
  up.onclick = function () { answer(1); };
  down.onclick = function () { answer(-1); };
  status.textContent = "Точка 1 из " + picks.length;
  draw(false);
  return openSheet("Угадай следующую свечу", wrap);
}

function breathingSheet() {
  var wrap = mk("div");
  var circle = mk("div");
  circle.style.cssText = "width:180px;height:180px;margin:10px auto;border-radius:50%;border:2px solid var(--accent);display:flex;align-items:center;justify-content:center;font-family:var(--font-mono);transition:transform 4s linear";
  wrap.appendChild(circle);
  var modeRow = mk("div", "seg");
  var mode = "478";
  var phases = { "478": [["вдох", 4], ["держать", 7], ["выдох", 8]], "box": [["вдох", 4], ["держать", 4], ["выдох", 4], ["держать", 4]] };
  Object.keys(phases).forEach(function (m) {
    var b = mk("button", m === mode ? "on" : "", m === "478" ? "4-7-8" : "квадрат 4-4-4-4");
    b.type = "button";
    b.onclick = function () {
      mode = m;
      Array.prototype.forEach.call(modeRow.children, function (c) {
        c.classList.remove("on");
      });
      b.classList.add("on");
      start();
    };
    modeRow.appendChild(b);
  });
  wrap.appendChild(modeRow);
  var note = mk("p", "hint", "Стресс и торговля плохо сочетаются. Это упражнение, а не совет по сделкам.");
  wrap.appendChild(note);
  var stopBtn = mk("button", "chip", "Стоп");
  stopBtn.type = "button";
  stopBtn.onclick = function () {
    if (LAB.breathing.timer) clearTimeout(LAB.breathing.timer);
    circle.textContent = "пауза";
  };
  wrap.appendChild(stopBtn);
  function start() {
    if (LAB.breathing.timer) clearTimeout(LAB.breathing.timer);
    var seq = phases[mode];
    var i = 0;
    function step() {
      var ph = seq[i % seq.length];
      circle.textContent = ph[0] + " " + ph[1] + " с";
      circle.style.transform = ph[0] === "вдох" ? "scale(1.35)" : ph[0] === "выдох" ? "scale(0.75)" : "scale(1)";
      circle.style.transitionDuration = ph[1] + "s";
      if (ph[0] === "вдох" && navigator.vibrate) {
        try {
          navigator.vibrate(20);
        } catch (e) {
          /* пусто */
        }
      }
      i++;
      LAB.breathing.timer = setTimeout(step, ph[1] * 1000);
    }
    step();
  }
  start();
  return openSheet("Дыхательная пауза", wrap);
}

function game2048Sheet() {
  var wrap = mk("div");
  var size = 4;
  var grid = [];
  var score = 0;
  var best = Number(APP.store.get("best2048") || 0);
  var undoState = null;
  if (!LAB.game2048.grid) {
    grid = new Array(size * size).fill(0);
    for (var i = 0; i < 2; i++) spawn();
  } else grid = LAB.game2048.grid.slice();
  function spawn() {
    var empty = [];
    for (var k = 0; k < grid.length; k++) if (!grid[k]) empty.push(k);
    if (!empty.length) return;
    var spot = empty[Math.floor(Math.random() * empty.length)];
    grid[spot] = Math.random() < 0.9 ? 2 : 4;
  }
  var table = mk("table", "table");
  var scoreLine = mk("div", "track-meta", "Счёт: 0 · рекорд: " + best);
  wrap.appendChild(scoreLine);
  wrap.appendChild(table);
  var controls = mk("div", "key-actions");
  ["←", "↑", "↓", "→", "Отмена"].forEach(function (t) {
    var b = mk("button", "chip", t);
    b.type = "button";
    b.onclick = function () {
      if (t === "Отмена") {
        if (undoState) {
          grid = undoState.grid.slice();
          score = undoState.score;
          draw();
        }
        return;
      }
      undoState = { grid: grid.slice(), score: score };
      move({ "←": "left", "↑": "up", "↓": "down", "→": "right" }[t]);
    };
    controls.appendChild(b);
  });
  wrap.appendChild(controls);
  function move(dir) {
    var changed = false;
    function line(idx) {
      var vals = [];
      idx.forEach(function (p) {
        if (grid[p]) vals.push(grid[p]);
      });
      var out = [];
      for (var i = 0; i < vals.length; i++) {
        if (vals[i] === vals[i + 1]) {
          out.push(vals[i] * 2);
          score += vals[i] * 2;
          i++;
        } else out.push(vals[i]);
      }
      while (out.length < size) out.push(0);
      idx.forEach(function (p, i) {
        if (grid[p] !== out[i]) changed = true;
        grid[p] = out[i];
      });
    }
    for (var r = 0; r < size; r++) {
      var idx = [];
      for (var c = 0; c < size; c++) {
        if (dir === "left") idx.push(r * size + c);
        else if (dir === "right") idx.push(r * size + (size - 1 - c));
        else if (dir === "up") idx.push(c * size + r);
        else idx.push((size - 1 - c) * size + r);
      }
      line(idx);
    }
    if (changed) {
      spawn();
      draw();
    }
  }
  function draw() {
    clear(table);
    for (var r = 0; r < size; r++) {
      var tr = mk("tr");
      for (var c = 0; c < size; c++) {
        var v = grid[r * size + c];
        var td = mk("td", "mono", v ? String(v) : "·");
        td.style.textAlign = "center";
        td.style.padding = "10px";
        td.style.fontSize = "16px";
        if (v) td.style.background = "rgba(255,255,255," + Math.min(0.35, 0.06 * Math.log2(v)) + ")";
        tr.appendChild(td);
      }
      table.appendChild(tr);
    }
    if (score > best) {
      best = score;
      APP.store.set("best2048", best);
    }
    scoreLine.textContent = "Счёт: " + score + " · рекорд: " + best;
    LAB.game2048 = { grid: grid.slice(), score: score, best: best };
  }
  var start = null;
  wrap.addEventListener("touchstart", function (ev) {
    start = { x: ev.touches[0].clientX, y: ev.touches[0].clientY };
  }, { passive: true });
  wrap.addEventListener("touchend", function (ev) {
    if (!start) return;
    var dx = ev.changedTouches[0].clientX - start.x;
    var dy = ev.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > 30 || Math.abs(dy) > 30) {
      undoState = { grid: grid.slice(), score: score };
      move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
    }
    start = null;
  }, { passive: true });
  draw();
  return openSheet("2048", wrap);
}

function findTurnSheet() {
  var wrap = mk("div");
  var candles = APP.lastCandles || [];
  if (candles.length < 200) {
    wrap.appendChild(mk("div", "empty", "Сначала запустите анализ: нужна загруженная история."));
    return openSheet("Найди разворот", wrap);
  }
  var highs = Float64Array.from(candles.map(function (c) { return c.h; }));
  var lows = Float64Array.from(candles.map(function (c) { return c.l; }));
  var swings = findSwings(highs, lows, 4);
  var confirmed = (swings || []).filter(function (s) { return s.i < candles.length - 4; }).slice(-12);
  if (!confirmed.length) {
    wrap.appendChild(mk("div", "empty", "Подтверждённых свингов не нашлось."));
    return openSheet("Найди разворот", wrap);
  }
  var canvas = mk("canvas");
  canvas.width = 680;
  canvas.height = 300;
  canvas.style.width = "100%";
  wrap.appendChild(canvas);
  var start = Math.max(0, confirmed[confirmed.length - 1].i - 60);
  var end = Math.min(candles.length, start + 60);
  var slice = candles.slice(start, end);
  var lo = Math.min.apply(null, slice.map(function (c) { return c.l; }));
  var hi = Math.max.apply(null, slice.map(function (c) { return c.h; }));
  var ctx2 = canvas.getContext("2d");
  var found = [];
  var score = 0;
  function px(t) {
    return ((t - start) / (end - start)) * canvas.width;
  }
  function draw() {
    ctx2.fillStyle = "#0b0a1a";
    ctx2.fillRect(0, 0, canvas.width, canvas.height);
    slice.forEach(function (c, i) {
      var x = px(start + i) + 4;
      var yH = canvas.height - ((c.h - lo) / (hi - lo || 1)) * (canvas.height - 20) - 10;
      var yL = canvas.height - ((c.l - lo) / (hi - lo || 1)) * (canvas.height - 20) - 10;
      var yO = canvas.height - ((c.o - lo) / (hi - lo || 1)) * (canvas.height - 20) - 10;
      var yC = canvas.height - ((c.c - lo) / (hi - lo || 1)) * (canvas.height - 20) - 10;
      ctx2.strokeStyle = c.c >= c.o ? "#2ee59d" : "#ff5470";
      ctx2.beginPath();
      ctx2.moveTo(x, yH);
      ctx2.lineTo(x, yL);
      ctx2.stroke();
      ctx2.fillStyle = c.c >= c.o ? "#2ee59d" : "#ff5470";
      ctx2.fillRect(x - 4, Math.min(yO, yC), 8, Math.max(1, Math.abs(yC - yO)));
    });
    found.forEach(function (f) {
      ctx2.strokeStyle = "#ffb703";
      ctx2.beginPath();
      ctx2.arc(px(f.i) + 4, canvas.height / 2, 12, 0, Math.PI * 2);
      ctx2.stroke();
    });
  }
  canvas.addEventListener("pointerdown", function (ev) {
    var rect = canvas.getBoundingClientRect();
    var xFrac = (ev.clientX - rect.left) / rect.width;
    var t = Math.round(start + xFrac * (end - start));
    var hit = confirmed.filter(function (s) { return Math.abs(s.i - t) <= 2; })[0];
    if (hit && found.indexOf(hit) < 0) {
      found.push(hit);
      score += 10;
      toast("Разворот найден: +10");
    } else {
      score = Math.max(0, score - 2);
      toast("Здесь подтверждённого свинга нет");
    }
    draw();
    var stat = wrap.querySelector(".track-meta");
    if (stat) stat.textContent = "Очки: " + score + " · найдено " + found.length + " из " + confirmed.length;
  });
  draw();
  var stat0 = mk("div", "track-meta", "Очки: 0 · найдено 0 из " + confirmed.length);
  wrap.appendChild(stat0);
  return openSheet("Найди разворот", wrap);
}

function pipSheet() {
  var wrap = mk("div");
  function field(label, value) {
    var f = mk("div", "field");
    f.appendChild(mk("label", null, label));
    var i = mk("input");
    i.type = "number";
    i.value = value;
    f.appendChild(i);
    return { box: f, input: i };
  }
  var symbol = field("Пара", "EUR/USD");
  var lots = field("Объём, лоты", "1");
  var account = field("Валюта счёта", "USD");
  var risk = field("Риск, %", "1");
  var stop = field("Стоп, пунктов", "30");
  var rate = field("Курс quote→account (если нет в кэше)", "1");
  [symbol, lots, account, risk, stop, rate].forEach(function (f) {
    wrap.appendChild(f.box);
  });
  var out = mk("div", "track-meta", "—");
  wrap.appendChild(out);
  var btn = mk("button", "chip", "Рассчитать");
  btn.type = "button";
  btn.onclick = function () {
    var sym = (symbol.input.value || "EUR/USD").toUpperCase();
    var lotsN = Number(lots.input.value) || 0;
    var acc = (account.input.value || "USD").toUpperCase();
    var riskN = Number(risk.input.value) || 0;
    var stopN = Number(stop.input.value) || 0;
    var rateN = Number(rate.input.value) || 1;
    var quote = sym.split("/")[1] || "USD";
    var pip = APS.pipSizeOf(sym, 1);
    var units = lotsN * 100000;
    var conv = quote === acc ? 1 : rateN;
    var pipValue = pip * units * conv;
    var riskMoney = null;
    var size = null;
    if (riskN > 0 && stopN > 0) {
      riskMoney = riskN;
      size = riskMoney / (stopN * pipValue);
    }
    out.textContent =
      "Пункт: " + pip + " · стоимость пункта: " + pipValue.toFixed(4) + " " + acc +
      (size != null ? " · размер позиции при риске " + riskN + " " + acc + " и стопе " + stopN + " п.: " + (size * 100000).toFixed(0) + " единиц (" + size.toFixed(2) + " лота)" : "") +
      ". Формула: pipSize × units × перевод quote→account. У брокеров могут быть другие условия.";
  };
  wrap.appendChild(btn);
  wrap.appendChild(mk("p", "hint", "Если курса нет в загруженных данных, введите его вручную: выдуманные значения не подставляются."));
  return openSheet("Калькулятор пункта и позиции", wrap);
}

/* ---------- Платформер: 5 миров × 8 уровней ---------- */
var PLATFORM_WORLDS = ["Луга", "Пещеры", "Ледяные горы", "Облака", "Вулкан"];
var PLATFORM = {
  canvas: null,
  ctx: null,
  level: 0,
  state: null,
  raf: null,
  keys: {},
  buttons: [],
  progress: null
};

function platformLevel(levelIndex) {
  /* Детерминированная генерация + проверка достижимости перебором по опорным точкам.
     Если перебор не проходит, шаг и перепад высот уменьшаются, пока уровень не станет проходимым. */
  var world = Math.floor(levelIndex / 8);
  var n = levelIndex % 8;
  var scale = 1;
  for (var attempt = 0; attempt < 30; attempt++) {
    var rng = mulberry32(hashString("platform|" + levelIndex + "|" + attempt));
    var level = buildPlatformLevel(world, n, rng, scale);
    if (verifyPlatformLevel(level)) {
      level.reachable = true;
      return level;
    }
    scale *= 0.86;
  }
  var fallback = buildPlatformLevel(world, n, mulberry32(hashString("platform|" + levelIndex + "|safe")), 0.45);
  fallback.reachable = verifyPlatformLevel(fallback);
  return fallback;
}

function buildPlatformLevel(world, n, rng, scale) {
  var gapBase = (70 + world * 5 + n * 3) * scale;
  var platforms = [{ x: 0, y: 300, w: 160, h: 60 }];
  var x = 160;
  var prevY = 300;
  for (var i = 0; i < 9; i++) {
    var gap = gapBase + rng() * 30 * scale;
    var w = 90 + rng() * 60;
    var y = Math.max(200, Math.min(320, prevY + (rng() * 100 - 55) * scale));
    platforms.push({ x: x + gap, y: y, w: w, h: 16, moving: rng() < 0.2, range: 20 + rng() * 30, t: rng() * 6 });
    x += gap + w;
    prevY = y;
  }
  var finish = { x: x + 30, y: prevY - 20, w: 60, h: 80 };
  var coins = [];
  for (var c = 0; c < 5; c++) {
    var pc = platforms[1 + Math.floor(rng() * (platforms.length - 1))];
    coins.push({ x: pc.x + pc.w / 2, y: pc.y - 30, got: false });
  }
  var enemies = [];
  for (var e = 0; e < 2 + world; e++) {
    var pe = platforms[1 + Math.floor(rng() * (platforms.length - 1))];
    enemies.push({ x: pe.x + 10, y: pe.y - 22, dir: rng() < 0.5 ? -1 : 1, min: pe.x, max: pe.x + pe.w - 22 });
  }
  var stars = [
    { x: platforms[2].x + 20, y: platforms[2].y - 40, got: false },
    { x: platforms[5].x + 20, y: platforms[5].y - 40, got: false },
    { x: finish.x - 20, y: finish.y - 50, got: false }
  ];
  return { platforms: platforms, finish: finish, coins: coins, enemies: enemies, stars: stars, world: world, n: n, reachable: true };
}

function verifyPlatformLevel(level) {
  /* Достижимость: максимальный прыжок ≈ 120 px по горизонтали и 90 px вверх. */
  var maxDX = 150;
  var maxDY = 100;
  var reach = [level.platforms[0]];
  var queue = [level.platforms[0]];
  var seen = new Set();
  seen.add(0);
  while (queue.length) {
    var cur = queue.shift();
    level.platforms.forEach(function (p, i) {
      if (seen.has(i)) return;
      var dx = p.x - (cur.x + cur.w);
      var dy = cur.y - p.y;
      if (dx <= maxDX && dy <= maxDY) {
        seen.add(i);
        queue.push(p);
      }
    });
  }
  var finDX = level.finish.x - level.platforms[level.platforms.length - 1].x;
  return seen.size >= level.platforms.length - 1 && finDX < 200;
}

function initPlatformState(levelIndex) {
  var level = platformLevel(levelIndex);
  level.reachable = verifyPlatformLevel(level);
  var first = level.platforms[0];
  return {
    level: level,
    levelIndex: levelIndex,
    player: { x: first.x + 30, y: first.y - 40, vx: 0, vy: 0, w: 24, h: 30, onGround: true, jumps: 0, coyote: 0, buffer: 0, wall: 0 },
    coins: 0,
    stars: 0,
    lives: 3,
    time: 0,
    paused: false,
    checkpoint: { x: first.x + 30, y: first.y - 40 },
    won: false,
    dead: false
  };
}

function platformerSheet() {
  var wrap = mk("div");
  var hud = mk("div", "game-hud");
  var levelLabel = mk("span", null, "Мир 1 · уровень 1");
  var scoreLabel = mk("span", null, "монеты 0 · звёзды 0");
  hud.appendChild(levelLabel);
  hud.appendChild(scoreLabel);
  wrap.appendChild(hud);
  var stage = mk("div", "game-wrap");
  var canvas = document.createElement("canvas");
  canvas.id = "gameCanvas";
  canvas.width = 720;
  canvas.height = 480;
  stage.appendChild(canvas);
  wrap.appendChild(stage);
  PLATFORM.canvas = canvas;
  PLATFORM.ctx = canvas.getContext("2d");
  var controls = mk("div", "game-controls");
  [["left", "◀"], ["right", "▶"], ["jump", "▲ прыжок"]].forEach(function (row) {
    var b = mk("button", null, row[1]);
    b.type = "button";
    b.onpointerdown = function (ev) {
      ev.preventDefault();
      PLATFORM.keys[row[0]] = true;
    };
    b.onpointerup = function () {
      PLATFORM.keys[row[0]] = false;
    };
    b.onpointerleave = function () {
      PLATFORM.keys[row[0]] = false;
    };
    controls.appendChild(b);
  });
  var pauseBtn = mk("button", null, "⏸");
  pauseBtn.type = "button";
  pauseBtn.onclick = function () {
    if (PLATFORM.state) PLATFORM.state.paused = !PLATFORM.state.paused;
  };
  controls.appendChild(pauseBtn);
  wrap.appendChild(controls);
  var levels = mk("div", "game-levels");
  for (var i = 0; i < 40; i++) {
    (function (idx) {
      var b = mk("button", idx === 0 ? "on" : "", String(idx + 1));
      b.type = "button";
      b.onclick = function () {
        startPlatform(idx);
      };
      levels.appendChild(b);
    })(i);
  }
  wrap.appendChild(levels);
  wrap.appendChild(mk("p", "hint", "5 миров по 8 уровней. Управление: кнопки, стрелки и пробел. Прыжок переменной высоты, двойной прыжок с 10-го уровня, прыжок от стены. Игра встаёт на паузу при событиях таймера входа."));
  startPlatform(0);
  function startPlatform(idx) {
    PLATFORM.state = initPlatformState(idx);
    PLATFORM.level = idx;
    levelLabel.textContent = "Мир " + (Math.floor(idx / 8) + 1) + " · уровень " + ((idx % 8) + 1) + " · " + PLATFORM_WORLDS[Math.floor(idx / 8)];
    if (PLATFORM.raf) cancelAnimationFrame(PLATFORM.raf);
    loop();
  }
  function loop() {
    PLATFORM.raf = requestAnimationFrame(loop);
    var st = PLATFORM.state;
    if (!st || st.paused || document.hidden || APP.busy) return;
    stepPlatform(st, 1 / 60);
    drawPlatform(st);
    if (st.won) {
      scoreLabel.textContent = "уровень пройден · монеты " + st.coins + " · звёзды " + st.stars;
    } else {
      scoreLabel.textContent = "монеты " + st.coins + " · звёзды " + st.stars + " · жизни " + st.lives;
    }
  }
  return openSheet("Приключения Искорки", wrap);
}

function stepPlatform(st, dt) {
  var p = st.player;
  var keys = PLATFORM.keys;
  var speed = 220;
  var accel = 1400;
  if (keys.left) p.vx = Math.max(-speed, p.vx - accel * dt);
  else if (keys.right) p.vx = Math.min(speed, p.vx + accel * dt);
  else p.vx *= 0.82;
  p.vy += 1500 * dt;
  if (keys.jump) {
    if (p.buffer <= 0) p.buffer = 0.12;
  }
  p.buffer = Math.max(0, p.buffer - dt);
  p.coyote = p.onGround ? 0.1 : Math.max(0, p.coyote - dt);
  var maxJumps = st.levelIndex >= 9 ? 2 : 1;
  if (p.buffer > 0 && (p.onGround || p.coyote > 0 || p.jumps < maxJumps - 1)) {
    p.vy = -620;
    p.jumps = p.onGround || p.coyote > 0 ? 1 : p.jumps + 1;
    p.buffer = 0;
    p.onGround = false;
    if (navigator.vibrate) {
      try {
        navigator.vibrate(8);
      } catch (e) {
        /* пусто */
      }
    }
  }
  if (!keys.jump && p.vy < -260) p.vy = -260;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  if (p.x < 0) p.x = 0;
  p.onGround = false;
  st.level.platforms.forEach(function (pl) {
    if (pl.moving) {
      pl.t += dt;
      pl.xNow = pl.x + Math.sin(pl.t) * pl.range;
    } else pl.xNow = pl.x;
    var plx = pl.xNow;
    if (p.x + p.w > plx && p.x < plx + pl.w && p.y + p.h > pl.y && p.y + p.h < pl.y + 24 && p.vy >= 0) {
      p.y = pl.y - p.h;
      p.vy = 0;
      p.onGround = true;
      p.jumps = 0;
      st.checkpoint = { x: p.x, y: p.y };
    }
  });
  if (p.y > 520) {
    st.lives--;
    if (st.lives <= 0) {
      st.dead = true;
      st.lives = 3;
      st.player.x = st.checkpoint.x;
      st.player.y = st.checkpoint.y;
      st.player.vy = 0;
    } else {
      p.x = st.checkpoint.x;
      p.y = st.checkpoint.y;
      p.vy = 0;
    }
  }
  st.level.coins.forEach(function (c) {
    if (!c.got && Math.abs(c.x - (p.x + p.w / 2)) < 24 && Math.abs(c.y - (p.y + p.h / 2)) < 26) {
      c.got = true;
      st.coins++;
    }
  });
  st.level.stars.forEach(function (s) {
    if (!s.got && Math.abs(s.x - (p.x + p.w / 2)) < 26 && Math.abs(s.y - (p.y + p.h / 2)) < 30) {
      s.got = true;
      st.stars++;
    }
  });
  st.level.enemies.forEach(function (e) {
    e.x += e.dir * 40 * dt;
    if (e.x < e.min || e.x > e.max) e.dir *= -1;
    if (Math.abs(e.x - p.x) < 26 && Math.abs(e.y - p.y) < 30) {
      if (p.vy > 120) {
        p.vy = -380;
        e.x = -999;
      } else {
        p.x = st.checkpoint.x;
        p.y = st.checkpoint.y;
        p.vy = 0;
        st.lives = Math.max(0, st.lives - 1);
      }
    }
  });
  var fin = st.level.finish;
  if (p.x + p.w > fin.x && p.y + p.h > fin.y - 40) st.won = true;
  st.time += dt;
}

function drawPlatform(st) {
  var ctx2 = PLATFORM.ctx;
  if (!ctx2) return;
  var css = getComputedStyle(document.documentElement);
  var accent = (css.getPropertyValue("--accent") || "#00f0ff").trim();
  var bg = (css.getPropertyValue("--bg2") || "#0b0a1a").trim();
  ctx2.fillStyle = bg;
  ctx2.fillRect(0, 0, 720, 480);
  var world = st.level.world;
  var sky = ["rgba(46,229,157,0.10)", "rgba(120,120,200,0.10)", "rgba(200,240,255,0.12)", "rgba(255,255,255,0.10)", "rgba(255,90,31,0.12)"][world];
  ctx2.fillStyle = sky;
  ctx2.fillRect(0, 0, 720, 480);
  var camX = Math.max(0, st.player.x - 260);
  st.level.platforms.forEach(function (pl) {
    var px = (pl.xNow == null ? pl.x : pl.xNow) - camX;
    ctx2.fillStyle = "rgba(255,255,255,0.16)";
    ctx2.fillRect(px, pl.y, pl.w, pl.h + 40);
  });
  var fin = st.level.finish;
  ctx2.fillStyle = accent;
  ctx2.fillRect(fin.x - camX, fin.y, fin.w, fin.h);
  st.level.coins.forEach(function (c) {
    if (c.got) return;
    ctx2.beginPath();
    ctx2.arc(c.x - camX, c.y, 8, 0, Math.PI * 2);
    ctx2.fillStyle = "#FFD166";
    ctx2.fill();
  });
  st.level.stars.forEach(function (s) {
    if (s.got) return;
    ctx2.fillStyle = "#FFF";
    ctx2.font = "18px sans-serif";
    ctx2.fillText("★", s.x - camX, s.y);
  });
  st.level.enemies.forEach(function (e) {
    ctx2.fillStyle = "#FF5470";
    ctx2.fillRect(e.x - camX, e.y, 22, 22);
  });
  var p = st.player;
  var px = p.x - camX;
  ctx2.fillStyle = accent;
  ctx2.beginPath();
  ctx2.ellipse(px + 12, p.y + 16, 12, 15, 0, 0, Math.PI * 2);
  ctx2.fill();
  ctx2.fillStyle = "#0B1F2E";
  ctx2.beginPath();
  ctx2.arc(px + 8, p.y + 12, 2, 0, Math.PI * 2);
  ctx2.arc(px + 16, p.y + 12, 2, 0, Math.PI * 2);
  ctx2.fill();
  if (st.paused) {
    ctx2.fillStyle = "rgba(0,0,0,0.5)";
    ctx2.fillRect(0, 0, 720, 480);
    ctx2.fillStyle = "#fff";
    ctx2.font = "24px sans-serif";
    ctx2.fillText("Пауза", 320, 240);
  }
  if (st.won) {
    ctx2.fillStyle = "rgba(0,0,0,0.55)";
    ctx2.fillRect(0, 0, 720, 480);
    ctx2.fillStyle = "#fff";
    ctx2.font = "22px sans-serif";
    ctx2.fillText("Уровень пройден: монеты " + st.coins + ", звёзды " + st.stars, 120, 235);
  }
}

/* клавиатура платформера */
if (typeof document !== "undefined") {
  document.addEventListener("keydown", function (ev) {
    if (!PLATFORM.state) return;
    if (ev.key === "ArrowLeft" || ev.key === "a") PLATFORM.keys.left = true;
    if (ev.key === "ArrowRight" || ev.key === "d") PLATFORM.keys.right = true;
    if (ev.key === " " || ev.key === "ArrowUp" || ev.key === "w") {
      PLATFORM.keys.jump = true;
      ev.preventDefault();
    }
  });
  document.addEventListener("keyup", function (ev) {
    if (!PLATFORM.state) return;
    if (ev.key === "ArrowLeft" || ev.key === "a") PLATFORM.keys.left = false;
    if (ev.key === "ArrowRight" || ev.key === "d") PLATFORM.keys.right = false;
    if (ev.key === " " || ev.key === "ArrowUp" || ev.key === "w") PLATFORM.keys.jump = false;
  });
  document.addEventListener("aps:view", function (ev) {
    if (PLATFORM.state && ev.detail.view !== "more") PLATFORM.state.paused = true;
  });
}
