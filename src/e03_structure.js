/* ==== MODULE: structure ==== */
/* Знания: фракталы Билла Вильямса, кластеризация зон, пивоты, Фибоначчи,
   price action (HH/HL/LH/LL, BOS/CHoCH, снятие ликвидности), Нисон (свечные модели в контексте).
   Свинг доступен не раньше i+k. Подтверждённая точка не переносится. */

const PATTERN_ATR = {
  bodyMin: 0.15,
  wickMin: 0.6,
  dojiBody: 0.1,
  engulf: 0.9,
  starBody: 0.35,
  contextAtr: 0.5,
  impulseAtr: 2,
  impulseBarsMin: 5,
  impulseBarsMax: 8
};

function findSwings(high, low, k) {
  const highs = [];
  const lows = [];
  const n = high.length;
  const kk = Math.max(1, k | 0);
  for (let i = kk; i < n - kk; i++) {
    let isH = true;
    let isL = true;
    for (let j = 1; j <= kk; j++) {
      if (!(high[i] > high[i - j] && high[i] >= high[i + j])) isH = false;
      if (!(low[i] < low[i - j] && low[i] <= low[i + j])) isL = false;
      if (!isH && !isL) break;
    }
    if (isH) highs.push({ index: i, price: high[i], confirm: i + kk, kind: "high" });
    if (isL) lows.push({ index: i, price: low[i], confirm: i + kk, kind: "low" });
  }
  return { highs: highs, lows: lows, k: kk };
}

function swingsConfirmedBy(swings, i) {
  return {
    highs: swings.highs.filter((s) => s.confirm <= i),
    lows: swings.lows.filter((s) => s.confirm <= i)
  };
}

function clusterZones(points, atrValue, side) {
  if (!points.length || !(atrValue > 0)) return [];
  const sorted = points.slice().sort((a, b) => a.price - b.price);
  const step = 0.5 * atrValue;
  const clusters = [];
  let cur = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = cur[cur.length - 1];
    if (sorted[i].price - prev.price <= step) cur.push(sorted[i]);
    else {
      clusters.push(cur);
      cur = [sorted[i]];
    }
  }
  clusters.push(cur);
  return clusters.map((cl) => {
    let minP = Infinity;
    let maxP = -Infinity;
    let touch = cl.length;
    let amp = 0;
    let age = 0;
    let newest = 0;
    for (let i = 0; i < cl.length; i++) {
      if (cl[i].price < minP) minP = cl[i].price;
      if (cl[i].price > maxP) maxP = cl[i].price;
      amp += cl[i].amp || 0;
      if ((cl[i].index || 0) > newest) newest = cl[i].index || 0;
    }
    age = newest;
    let width = Math.max(maxP - minP, 0.25 * atrValue);
    width = Math.min(width, 1.0 * atrValue);
    const mid = (minP + maxP) / 2;
    const strength = zoneStrength(touch, amp, age, 0);
    return {
      side: side,
      low: mid - width / 2,
      high: mid + width / 2,
      mid: mid,
      touches: touch,
      strength: strength,
      stars: starsFromStrength(strength),
      type: "swing",
      confirm: Math.max.apply(null, cl.map((p) => p.confirm || p.index || 0)),
      members: cl.length
    };
  });
}

function zoneStrength(touches, amp, ageIndex, breaks) {
  const touchScore = Math.min(60, touches * 12);
  const ampScore = Math.min(25, amp * 8);
  const agePenalty = Math.min(20, Math.max(0, ageIndex) * 0);
  const breakPenalty = Math.min(40, breaks * 15);
  return clamp(touchScore + ampScore - agePenalty - breakPenalty, 0, 100);
}
function starsFromStrength(s) {
  /* 0–19: 1, 20–39: 2, 40–59: 3, 60–79: 4, 80–100: 5 */
  if (s >= 80) return 5;
  if (s >= 60) return 4;
  if (s >= 40) return 3;
  if (s >= 20) return 2;
  return 1;
}

function buildZonesAt(swings, atrArr, i, widthScale) {
  const conf = swingsConfirmedBy(swings, i);
  const a = isNum(atrArr[i]) && atrArr[i] > 0 ? atrArr[i] : lastFinite(atrArr, i);
  if (!(a > 0)) return [];
  const scale = widthScale == null ? 1 : widthScale;
  const lows = conf.lows.slice(-180).map((s) => ({ price: s.price, index: s.index, confirm: s.confirm, amp: 1 }));
  const highs = conf.highs.slice(-180).map((s) => ({ price: s.price, index: s.index, confirm: s.confirm, amp: 1 }));
  const zL = clusterZones(lows, a * scale, "support");
  const zH = clusterZones(highs, a * scale, "resistance");
  return zL.concat(zH);
}

function lastFinite(arr, i) {
  for (let j = i; j >= 0; j--) if (isNum(arr[j]) && arr[j] > 0) return arr[j];
  return NaN;
}

function classicPivots(prevHigh, prevLow, prevClose) {
  const p = (prevHigh + prevLow + prevClose) / 3;
  return {
    p: p,
    r1: 2 * p - prevLow,
    s1: 2 * p - prevHigh,
    r2: p + (prevHigh - prevLow),
    s2: p - (prevHigh - prevLow),
    r3: prevHigh + 2 * (p - prevLow),
    s3: prevLow - 2 * (prevHigh - p)
  };
}
function fibPivots(prevHigh, prevLow, prevClose) {
  const p = (prevHigh + prevLow + prevClose) / 3;
  const rng = prevHigh - prevLow;
  return {
    p: p,
    r1: p + 0.382 * rng,
    r2: p + 0.618 * rng,
    r3: p + rng,
    s1: p - 0.382 * rng,
    s2: p - 0.618 * rng,
    s3: p - rng
  };
}
function camarillaPivots(prevHigh, prevLow, prevClose) {
  const rng = prevHigh - prevLow;
  return {
    r1: prevClose + (rng * 1.1) / 12,
    r2: prevClose + (rng * 1.1) / 6,
    r3: prevClose + (rng * 1.1) / 4,
    r4: prevClose + (rng * 1.1) / 2,
    s1: prevClose - (rng * 1.1) / 12,
    s2: prevClose - (rng * 1.1) / 6,
    s3: prevClose - (rng * 1.1) / 4,
    s4: prevClose - (rng * 1.1) / 2
  };
}

function dailyPivots(candles, i) {
  /* Прошлые полные сутки UTC. Неполные не используются. */
  if (!candles.length || i < 1) return null;
  const dayOf = (t) => {
    const d = new Date(t);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  };
  const curDay = dayOf(candles[i].t);
  let prevDay = null;
  let hh = -Infinity;
  let ll = Infinity;
  let lastClose = NaN;
  let count = 0;
  let expected = 0;
  for (let j = i; j >= 0; j--) {
    const d = dayOf(candles[j].t);
    if (d === curDay) continue;
    if (prevDay === null) prevDay = d;
    if (d !== prevDay) break;
    if (candles[j].h > hh) hh = candles[j].h;
    if (candles[j].l < ll) ll = candles[j].l;
    if (!isNum(lastClose)) lastClose = candles[j].c;
    count++;
  }
  if (!isNum(lastClose) || !(hh > ll) || count < 1) return null;
  const span = candles[i].t - (candles[Math.max(0, i - 1)].t || candles[i].t);
  const interval = span > 0 ? span : 60000;
  if (interval < 86400000) {
    expected = Math.round(86400000 / interval);
    if (count < expected * 0.5 && interval <= 3600000) return { incomplete: true, count: count, expected: expected };
  }
  return {
    incomplete: false,
    count: count,
    classic: classicPivots(hh, ll, lastClose),
    fib: fibPivots(hh, ll, lastClose),
    camarilla: camarillaPivots(hh, ll, lastClose),
    high: hh,
    low: ll,
    close: lastClose
  };
}

function lastImpulse(swings, atrValue, i) {
  const confH = swings.highs.filter((s) => s.confirm <= i);
  const confL = swings.lows.filter((s) => s.confirm <= i);
  const all = confH.concat(confL).sort((a, b) => a.index - b.index);
  if (all.length < 2 || !(atrValue > 0)) return null;
  for (let k = all.length - 1; k >= 1; k--) {
    const a = all[k - 1];
    const b = all[k];
    if (Math.abs(b.price - a.price) >= 3 * atrValue) {
      const up = b.price > a.price;
      const hi = Math.max(a.price, b.price);
      const lo = Math.min(a.price, b.price);
      const rng = hi - lo;
      const levels = [0.236, 0.382, 0.5, 0.618, 0.786].map((r) => ({
        ratio: r,
        price: up ? hi - r * rng : lo + r * rng
      }));
      return { from: a, to: b, up: up, levels: levels, range: rng };
    }
  }
  return null;
}

function roundNumbers(price, symbol) {
  if (!isNum(price) || price <= 0) return [];
  const crypto = isCryptoSymbol(symbol);
  const out = [];
  if (!crypto) {
    const pip = pipSizeOf(symbol, price) || 0.0001;
    const steps = [50 * pip, 100 * pip];
    for (let s = 0; s < steps.length; s++) {
      const step = steps[s];
      const base = Math.round(price / step) * step;
      for (let k = -2; k <= 2; k++) out.push({ price: base + k * step, type: "round", step: step });
    }
  } else {
    const mag = Math.pow(10, Math.floor(Math.log10(price)) - 1);
    const step = mag <= 0 ? price * 0.01 : mag;
    const base = Math.round(price / step) * step;
    for (let k = -2; k <= 2; k++) out.push({ price: base + k * step, type: "round", step: step });
  }
  return out;
}

function nearestLevels(price, zones, pivots, fib, rounds, atrValue, sideCount) {
  const items = [];
  zones.forEach((z) => {
    items.push({
      price: z.mid,
      side: z.side,
      stars: z.stars,
      strength: z.strength,
      type: z.type,
      zone: z
    });
  });
  if (pivots && pivots.classic && !pivots.incomplete) {
    const c = pivots.classic;
    ["s1", "s2", "s3", "r1", "r2", "r3", "p"].forEach((k) => {
      items.push({
        price: c[k],
        side: c[k] <= price ? "support" : "resistance",
        stars: 2,
        strength: 30,
        type: "pivot"
      });
    });
  }
  if (fib) {
    fib.levels.forEach((lv) => {
      items.push({
        price: lv.price,
        side: lv.price <= price ? "support" : "resistance",
        stars: 2,
        strength: 28,
        type: "fib",
        ratio: lv.ratio
      });
    });
  }
  rounds.forEach((r) => {
    items.push({
      price: r.price,
      side: r.price <= price ? "support" : "resistance",
      stars: 1,
      strength: 18,
      type: "round"
    });
  });
  const supports = items.filter((x) => x.price <= price).sort((a, b) => b.price - a.price);
  const resists = items.filter((x) => x.price > price).sort((a, b) => a.price - b.price);
  function dedupe(arr) {
    const out = [];
    for (let i = 0; i < arr.length && out.length < sideCount; i++) {
      const hit = out.find((o) => atrValue > 0 && Math.abs(o.price - arr[i].price) <= 0.25 * atrValue);
      if (hit) {
        hit.strength = Math.min(100, hit.strength + arr[i].strength * 0.5);
        hit.stars = starsFromStrength(hit.strength);
        if (hit.type !== arr[i].type) hit.type = hit.type + "+" + arr[i].type;
      } else out.push(Object.assign({}, arr[i]));
    }
    return out;
  }
  return { supports: dedupe(supports), resistances: dedupe(resists) };
}

function levelVote(close, open, prevClose, levels, atrValue, i, candles) {
  if (!(atrValue > 0) || !levels) return { vote: 0, note: "" };
  let vote = 0;
  const notes = [];
  const px = close;
  const supports = levels.supports || [];
  const resists = levels.resistances || [];
  if (supports.length) {
    const s = supports[0];
    const dist = (px - s.price) / atrValue;
    const zoneTop = s.zone && isNum(s.zone.high) ? s.zone.high : s.price + 0.25 * atrValue;
    if (dist >= 0 && dist <= 0.6 && candles && i >= 1 && candles[i].l <= zoneTop && px > s.price) {
      vote += 0.55;
      notes.push("отбой от поддержки");
    }
    if (px < s.price - 0.2 * atrValue) {
      vote -= 0.45;
      notes.push("закрытие под поддержкой");
    }
  }
  if (resists.length) {
    const r = resists[0];
    const dist = (r.price - px) / atrValue;
    if (dist >= 0 && dist <= 0.6 && candles && candles[i].h >= r.price && px < r.price) {
      vote -= 0.55;
      notes.push("отбой от сопротивления");
    }
    if (px > r.price + 0.2 * atrValue) {
      vote += 0.45;
      notes.push("закрытие над сопротивлением");
    }
  }
  /* ложный пробой: прокол и возврат за 1–3 свечи */
  if (candles && i >= 3 && supports.length) {
    const s = supports[0].price;
    let pierced = false;
    for (let k = 1; k <= 3; k++) {
      if (candles[i - k] && candles[i - k].l < s - 0.05 * atrValue && candles[i - k].c < s) pierced = true;
    }
    if (pierced && px > s) {
      vote += 0.35;
      notes.push("ложный пробой поддержки");
    }
  }
  if (candles && i >= 3 && resists.length) {
    const r = resists[0].price;
    let pierced = false;
    for (let k = 1; k <= 3; k++) {
      if (candles[i - k] && candles[i - k].h > r + 0.05 * atrValue && candles[i - k].c > r) pierced = true;
    }
    if (pierced && px < r) {
      vote -= 0.35;
      notes.push("ложный пробой сопротивления");
    }
  }
  return { vote: clamp(vote, -1, 1), note: notes.join("; ") };
}

function candlePatterns(candles, atrArr, zones, i) {
  if (i < 3) return [];
  const a = atrArr[i];
  if (!(a > 0)) return [];
  const c0 = candles[i];
  const c1 = candles[i - 1];
  const c2 = candles[i - 2];
  const body = (c) => Math.abs(c.c - c.o);
  const upper = (c) => c.h - Math.max(c.o, c.c);
  const lower = (c) => Math.min(c.o, c.c) - c.l;
  const bull = (c) => c.c > c.o;
  const bear = (c) => c.c < c.o;
  const found = [];
  function contextOk(dir) {
    const near = nearZone(c0, zones, a);
    let impulse = 0;
    const from = Math.max(0, i - 8);
    const to = Math.max(0, i - 5);
    if (i >= 5) impulse = Math.abs(c0.c - candles[i - 6].c);
    const impulseOk = impulse >= PATTERN_ATR.impulseAtr * a;
    return near || impulseOk;
  }
  const b0 = body(c0);
  const range = c0.h - c0.l;
  if (range <= 0) return found;
  if (b0 <= PATTERN_ATR.dojiBody * a) {
    let kind = "doji";
    if (lower(c0) > 2 * b0 && upper(c0) < b0) kind = "dragonfly";
    else if (upper(c0) > 2 * b0 && lower(c0) < b0) kind = "gravestone";
    else if (upper(c0) > b0 && lower(c0) > b0) kind = "longleg";
    pushPat(found, kind, 0, contextOk(0), b0 / a);
  }
  if (lower(c0) >= PATTERN_ATR.wickMin * a && b0 <= range * 0.4 && lower(c0) > upper(c0) * 2 && bull(c0)) {
    pushPat(found, "hammer", 1, contextOk(1), lower(c0) / a);
  }
  if (lower(c0) >= PATTERN_ATR.wickMin * a && b0 <= range * 0.4 && lower(c0) > upper(c0) * 2 && bear(c0)) {
    pushPat(found, "hanging", -1, contextOk(-1), lower(c0) / a);
  }
  if (upper(c0) >= PATTERN_ATR.wickMin * a && b0 <= range * 0.35 && upper(c0) > lower(c0) * 2) {
    pushPat(found, "star", -1, contextOk(-1), upper(c0) / a);
  }
  if (lower(c0) > 1.5 * b0 && upper(c0) < 0.5 * b0 && b0 > 0.1 * a) {
    pushPat(found, "pin", bull(c0) ? 1 : -1, contextOk(bull(c0) ? 1 : -1), lower(c0) / a);
  }
  if (bull(c0) && bear(c1) && c0.c >= c1.o && c0.o <= c1.c && b0 >= body(c1) * PATTERN_ATR.engulf) {
    pushPat(found, "engulf-bull", 1, contextOk(1), b0 / a);
  }
  if (bear(c0) && bull(c1) && c0.c <= c1.o && c0.o >= c1.c && b0 >= body(c1) * PATTERN_ATR.engulf) {
    pushPat(found, "engulf-bear", -1, contextOk(-1), b0 / a);
  }
  if (bear(c2) && b0 > 0 && bull(c0) && body(c1) <= PATTERN_ATR.starBody * a && c0.c > (c2.o + c2.c) / 2) {
    pushPat(found, "morning-star", 1, contextOk(1), b0 / a);
  }
  if (bull(c2) && bear(c0) && body(c1) <= PATTERN_ATR.starBody * a && c0.c < (c2.o + c2.c) / 2) {
    pushPat(found, "evening-star", -1, contextOk(-1), b0 / a);
  }
  if (i >= 2 && bull(c0) && bull(c1) && bull(c2) && c0.c > c1.c && c1.c > c2.c) {
    pushPat(found, "three-soldiers", 1, contextOk(1), b0 / a);
  }
  if (i >= 2 && bear(c0) && bear(c1) && bear(c2) && c0.c < c1.c && c1.c < c2.c) {
    pushPat(found, "three-crows", -1, contextOk(-1), b0 / a);
  }
  if (c0.h <= c1.h && c0.l >= c1.l) {
    pushPat(found, "inside", 0, contextOk(0), 0.3);
  }
  return found;
}
function nearZone(candle, zones, a) {
  if (!zones) return false;
  const all = (zones.supports || []).concat(zones.resistances || []);
  for (let i = 0; i < all.length; i++) {
    const p = all[i].price;
    if (Math.abs(candle.l - p) <= 0.5 * a || Math.abs(candle.h - p) <= 0.5 * a) return true;
  }
  return false;
}
function pushPat(found, name, dir, ctx, quality) {
  const q = clamp(quality / 2, 0, 1);
  found.push({
    name: name,
    dir: dir,
    weight: ctx ? q : 0,
    context: !!ctx
  });
}

function detectDivergences(swings, rsiArr, macdHist, atrArr, i) {
  const out = [];
  const conf = swingsConfirmedBy(swings, i);
  function pair(list, priceBullLL) {
    if (list.length < 2) return;
    const b = list[list.length - 1];
    const a = list[list.length - 2];
    if (b.confirm > i) return;
    const bars = b.index - a.index;
    if (bars < 5 || bars > 60) return;
    const age = i - b.confirm;
    if (age > 40) return;
    const decay = age <= 15 ? 1 : age >= 40 ? 0 : 1 - (age - 15) / 25;
    const priceDiff = Math.abs(b.price - a.price);
    const atrV = isNum(atrArr[i]) ? atrArr[i] : 0;
    if (!(atrV > 0) || priceDiff < 0.3 * atrV) return;
    checkInd(out, "rsi", rsiArr, a, b, priceBullLL, decay, 2);
    checkInd(out, "macd", macdHist, a, b, priceBullLL, decay, 0);
  }
  pair(conf.lows, true);
  pair(conf.highs, false);
  return out;
}
function checkInd(out, name, arr, a, b, lows, decay, minDiff) {
  if (!isNum(arr[a.index]) || !isNum(arr[b.index])) return;
  const iv = arr[b.index] - arr[a.index];
  const pv = b.price - a.price;
  if (Math.abs(iv) < minDiff && name === "rsi") return;
  let kind = null;
  let dir = 0;
  if (lows && pv < 0 && iv > 0) {
    kind = "regular-bull";
    dir = 1;
  } else if (!lows && pv > 0 && iv < 0) {
    kind = "regular-bear";
    dir = -1;
  } else if (lows && pv > 0 && iv < 0) {
    kind = "hidden-bull";
    dir = 1;
  } else if (!lows && pv < 0 && iv > 0) {
    kind = "hidden-bear";
    dir = -1;
  }
  if (!kind) return;
  out.push({ name: name, kind: kind, dir: dir, weight: 0.7 * decay, at: b.index, confirm: b.confirm });
}

function structureState(swings, i) {
  const conf = swingsConfirmedBy(swings, i);
  const highs = conf.highs.slice(-4);
  const lows = conf.lows.slice(-4);
  let hh = 0;
  let hl = 0;
  let lh = 0;
  let ll = 0;
  for (let k = 1; k < highs.length; k++) {
    if (highs[k].price > highs[k - 1].price) hh++;
    else if (highs[k].price < highs[k - 1].price) lh++;
  }
  for (let k = 1; k < lows.length; k++) {
    if (lows[k].price > lows[k - 1].price) hl++;
    else if (lows[k].price < lows[k - 1].price) ll++;
  }
  let label = "неясно";
  let vote = 0;
  if (hh > 0 && hl > 0 && lh === 0 && ll === 0) {
    label = "HH/HL";
    vote = 0.8;
  } else if (lh > 0 && ll > 0 && hh === 0 && hl === 0) {
    label = "LH/LL";
    vote = -0.8;
  } else if (hh + hl > lh + ll) {
    label = "смещён вверх";
    vote = 0.35;
  } else if (lh + ll > hh + hl) {
    label = "смещён вниз";
    vote = -0.35;
  }
  return { label: label, vote: vote, hh: hh, hl: hl, lh: lh, ll: ll, highs: highs, lows: lows };
}

function bosChoch(candles, swings, atrArr, i) {
  const events = [];
  if (i < 2) return events;
  const a = atrArr[i];
  if (!(a > 0)) return events;
  const conf = swingsConfirmedBy(swings, i - 1);
  const lastH = conf.highs.length ? conf.highs[conf.highs.length - 1] : null;
  const lastL = conf.lows.length ? conf.lows[conf.lows.length - 1] : null;
  const c = candles[i];
  const st = structureState(swings, i - 1);
  if (lastH && c.c > lastH.price + 0.2 * a) {
    const choch = st.vote < 0;
    events.push({ type: choch ? "CHoCH" : "BOS", dir: 1, level: lastH.price, index: i });
  }
  if (lastL && c.c < lastL.price - 0.2 * a) {
    const choch = st.vote > 0;
    events.push({ type: choch ? "CHoCH" : "BOS", dir: -1, level: lastL.price, index: i });
  }
  return events;
}

function liquiditySweeps(candles, swings, atrArr, i) {
  const events = [];
  if (i < 1) return events;
  const a = atrArr[i];
  if (!(a > 0)) return events;
  const conf = swingsConfirmedBy(swings, i - 1);
  const c = candles[i];
  const lastH = conf.highs.length ? conf.highs[conf.highs.length - 1] : null;
  const lastL = conf.lows.length ? conf.lows[conf.lows.length - 1] : null;
  if (lastH && c.h > lastH.price && c.c < lastH.price) {
    events.push({ type: "sweep-high", dir: -1, level: lastH.price, index: i });
  }
  if (lastL && c.l < lastL.price && c.c > lastL.price) {
    events.push({ type: "sweep-low", dir: 1, level: lastL.price, index: i });
  }
  return events;
}

function reversalPoints(swings, events, i) {
  const pts = [];
  const conf = swingsConfirmedBy(swings, i);
  conf.lows.forEach((s) => {
    pts.push({
      kind: "low",
      arrow: "up",
      index: s.index,
      price: s.price,
      confirm: s.confirm,
      status: s.confirm <= i ? "confirmed" : "candidate",
      why: "фрактальный минимум, подтверждён через " + swings.k + " свечей"
    });
  });
  conf.highs.forEach((s) => {
    pts.push({
      kind: "high",
      arrow: "down",
      index: s.index,
      price: s.price,
      confirm: s.confirm,
      status: "confirmed",
      why: "фрактальный максимум, подтверждён через " + swings.k + " свечей"
    });
  });
  /* кандидаты: экстремум ещё без k свечей справа, только если i близко к концу */
  return pts;
}

function prefixSwingStable(high, low, k) {
  const full = findSwings(high, low, k);
  const issues = [];
  const step = Math.max(1, Math.floor(high.length / 20));
  for (let n = k * 3; n <= high.length; n += step) {
    const sub = findSwings(high.subarray(0, n), low.subarray(0, n), k);
    sub.highs.forEach((s) => {
      if (s.confirm < n) {
        const hit = full.highs.find((f) => f.index === s.index);
        if (!hit || hit.price !== s.price || hit.confirm !== s.confirm) issues.push(s.index);
      }
    });
  }
  return { ok: issues.length === 0, issues: issues.length };
}
