'use strict';
// Drawing a face with simulated values, as the band would show it (as far
// as we know). Used for the editor, for the previews written on save and
// for the previews of the complication menu.

const PIC = {cache: {}, stamp: 0, path: '', onload: null};

function picUrl(rel) {
  return '/proj?p=' + encodeURIComponent(PIC.path) + '&f=' + encodeURIComponent(rel) + '&v=' + PIC.stamp;
}

// an <img> for a project picture; null until it is loaded
function pic(rel) {
  if (!rel) return null;
  let e = PIC.cache[rel];
  if (!e) {
    e = PIC.cache[rel] = new Image();
    e.onload = () => { e.ok = true; if (PIC.onload) PIC.onload(); };
    e.onerror = () => { e.bad = true; };
    e.src = picUrl(rel);
  }
  return e.ok ? e : null;
}

function picMissing(rel) {
  const e = PIC.cache[rel];
  return e && e.bad;
}

// the frames (relative paths) of a picture list "images/name/"
function frames(rel) {
  if (!rel) return [];
  const l = (S.res.lists || []).find(x => x.path === rel);
  return l ? l.frames.map(f => rel + f) : [];
}

// --- simulated values ------------------------------------------------------

function simValue(id) {
  if (!id) return 0;
  if (S.clock) {
    const d = new Date();
    const h = d.getHours(), m = d.getMinutes(), s = d.getSeconds();
    const map = {hour: h, hour_low: h % 10, hour_high: Math.floor(h / 10), minute: m, minute_low: m % 10,
                 minute_high: Math.floor(m / 10), second: s, second_low: s % 10, second_high: Math.floor(s / 10),
                 year: d.getFullYear(), month: d.getMonth() + 1, month_low: (d.getMonth() + 1) % 10,
                 month_high: Math.floor((d.getMonth() + 1) / 10), day: d.getDate(), day_low: d.getDate() % 10,
                 day_high: Math.floor(d.getDate() / 10), weekday: d.getDay(), is_pm: h >= 12 ? 1 : 0};
    if (id in map) return map[id];
  }
  if (id in S.values) return S.values[id];
  const c = CAT.dataById[id];
  return c && c.sim ? c.sim.value : 0;
}

// --- helpers -------------------------------------------------------------------

function rad(deg) { return (deg - 90) * Math.PI / 180; }       // 0 = 12 o'clock, clockwise

// The text of a number field: {digits, neg}; digits may hold a "." (the
// decimal point, drawn with the 12th picture).
// - Distance with the decimal point (as Today_wfc, verified on the wrist): 12
//   pictures (0-9, minus, point) and Digits 20 or more -> one decimal. From
//   Mi-Create issue #103: the tens of Digits seem to give the decimals (20 = 1;
//   for 30/40 the sources disagree, Edoardo sees one): here always one.
// - Otherwise whole numbers: the distance rounded (562 m -> "1", wrist
//   28/08/2026), the rest truncated; at most "digits" digits, the last ones
//   (as Maker 10).
function numberText(el, v) {
  const n = el.digits || 0;
  if (el.data === 'distance' && frames(el.images).length >= 12 && n >= 20) {
    return {digits: (Math.round(Math.abs(v) * 10) / 10).toFixed(1), neg: v < 0};
  }
  const w = el.data === 'distance' ? Math.round(v) : Math.trunc(v);
  let s = String(Math.abs(w));
  if (n > 0 && n < 20 && s.length > n) s = s.slice(-n);
  if (el.zeros && n && n < 20) s = s.padStart(n, '0');
  return {digits: s, neg: w < 0};
}

// what each picture of a digits folder is for: 0-9, minus, decimal point
function digitRole(i) { return i < 10 ? String(i) : i === 10 ? '−' : i === 11 ? ',' : '·'; }

// size of a number field: [w, h, glyphs]
function numberLayout(el, v) {
  const fr = frames(el.images);
  const {digits, neg} = numberText(el, v);
  const glyphs = [];
  if (neg && fr[10]) glyphs.push(fr[10]);
  for (const ch of digits) glyphs.push(ch === '.' ? fr[11] : fr[+ch]);
  if (el.unit) glyphs.push(el.unit);
  let w = 0, h = 0;
  const sp = el.spacing || 0;
  glyphs.forEach((g, i) => {
    const p = pic(g);
    const gw = p ? p.width : 0;
    w += gw + (i ? sp : 0);
    if (p) h = Math.max(h, p.height);
  });
  return [Math.max(w, 1), Math.max(h, 1), glyphs];
}

// --- numbers in the band's own font (MiSans): the band writes them ------------------
// The preview uses MiSans if it is installed on this computer (free from Xiaomi,
// hyperos.mi.com/font), else a similar font. misans is drawn demibold (as the
// official editor calls it), misansf a little thinner: an approximation.
const BANDFONT = {
  misans: {face: 'Pills MiSans', weight: 600,
           local: ['MiSans Demibold', 'MiSans-Demibold', 'MiSans Semibold', 'MiSans-Semibold']},
  misansf: {face: 'Pills MiSans F', weight: 400,
            local: ['MiSans Regular', 'MiSans-Regular', 'MiSans Normal', 'MiSans-Normal']},
  found: null,          // true: MiSans found on this computer; false: a similar font
};

async function loadBandFonts() {
  let found = false;
  for (const k of ['misans', 'misansf']) {
    const f = BANDFONT[k];
    try {
      const ff = new FontFace(f.face, f.local.map(n => 'local("' + n + '")').join(', '), {weight: String(f.weight)});
      await ff.load();
      document.fonts.add(ff);
      found = true;
    } catch (e) { /* not installed under these names: the fallback fonts of bandCanvasFont */ }
  }
  // MiSans installed under another name: the family "MiSans" of the fallback list draws it
  if (!found) {
    const c = document.createElement('canvas').getContext('2d'), probe = '0123456789 %min';
    c.font = '600 40px monospace'; const mono = c.measureText(probe).width;
    c.font = '600 40px MiSans, monospace';
    found = Math.abs(c.measureText(probe).width - mono) > 0.5;
  }
  BANDFONT.found = found;
}

function bandCanvasFont(bf) {
  const f = BANDFONT[bf.font === 'misansf' ? 'misansf' : 'misans'];
  return f.weight + ' ' + bandSize(bf) + 'px "' + f.face + '", MiSans, "Segoe UI", Roboto, Arial, sans-serif';
}

// the text the band writes, as the compiler writes its format: before, the
// number (printf %d, or %02d… with the leading zeros), after
function bandText(el, v) {
  const bf = bandFont(el);
  const w = Math.trunc(v);
  let s = String(Math.abs(w));
  const n = el.digits || 1;
  if (el.zeros && n > 1 && n <= 9) s = s.padStart(n - (w < 0 ? 1 : 0), '0');
  let txt = (bf.before || '') + (w < 0 ? '-' : '') + s + (bf.after || '');
  // misansf has no letters: the band draws an empty box instead (wrist, TXT2)
  if (bf.font === 'misansf') txt = txt.replace(/(?!µ)\p{L}/gu, '□');
  return txt;
}

let _bandCtx = null;
function bandMeasure(bf, txt) {
  if (!_bandCtx) _bandCtx = document.createElement('canvas').getContext('2d');
  _bandCtx.font = bandCanvasFont(bf);
  return _bandCtx.measureText(txt).width;
}

function bandTextWidth(el) { return Math.ceil(bandMeasure(bandFont(el), bandText(el, simValue(el.data)))); }

// Along an arc (wrist, TXT5): x, y is the top-left corner of the square around
// the outer circle of the text; the centre is at x + r + L, y + r + L (L = 4/3 of
// the size, the height of the line), the line of text lies between r and r + L.
// Normal: letters standing outwards, baseline at r + 1/3 size, clockwise.
// Reversed (negative span): upside down, baseline at r + size, anticlockwise
// (readable on the bottom curve). Centred: in the middle of start … start + span.
function bandArcGeom(el, x, y) {
  const bf = bandFont(el), a = bf.arc, s = bandSize(bf), L = s * 4 / 3, r = a.radius || 0;
  const rev = !!a.reversed;
  const span = Math.abs(a.span ?? 180) * (rev ? -1 : 1);
  const centred = el.align === 'center';
  const angle = a.angle || 0;
  return {cx: x + r + L, cy: y + r + L, r: r, L: L, s: s, rev: rev, span: span, angle: angle, centred: centred,
          start: centred ? angle - span / 2 : angle, base: rev ? r + s : r + s / 3};
}

// where the band puts each letter: [{ch, w, a (degrees, centre of the letter)}], and the
// angle the whole text takes. The letters advance along the baseline (seems: not measured)
function bandArcLayout(el, x, y) {
  const bf = bandFont(el), g = bandArcGeom(el, x, y);
  const txt = bandText(el, simValue(el.data));
  const chars = Array.from(txt);
  const deg = len => len / Math.max(g.base, 1) * 180 / Math.PI;
  let prev = 0;
  const items = chars.map((ch, i) => {
    const upto = bandMeasure(bf, chars.slice(0, i + 1).join(''));
    const it = {ch: ch, w: upto - prev, at: prev};
    prev = upto;
    return it;
  });
  const total = deg(prev), dir = g.rev ? -1 : 1;
  const a0 = g.centred ? g.angle - dir * total / 2 : g.start;
  for (const it of items) it.a = a0 + dir * deg(it.at + it.w / 2);
  return {g: g, items: items, total: total, from: a0, to: a0 + dir * total};
}

function drawBandText(ctx, el, x, y) {
  const bf = bandFont(el), s = bandSize(bf), L = bandLine(bf);
  ctx.save();
  ctx.font = bandCanvasFont(bf);
  ctx.fillStyle = bf.color || '#ffffff';
  ctx.textBaseline = 'alphabetic';
  if (!bf.arc) {
    // straight: x, y = top left of the line (or its middle, centred); baseline at y + size
    const txt = bandText(el, simValue(el.data));
    const w = ctx.measureText(txt).width;
    const x0 = el.align === 'center' ? x - w / 2 : x;
    ctx.fillText(txt, x0, y + s);
    ctx.restore();
    return [Math.floor(x0), y, Math.max(1, Math.ceil(w)), L];
  }
  const lay = bandArcLayout(el, x, y), g = lay.g;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const it of lay.items) {
    const t = it.a * Math.PI / 180;
    const px = g.cx + g.base * Math.sin(t), py = g.cy - g.base * Math.cos(t);
    const rot = t + (g.rev ? Math.PI : 0);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rot);
    ctx.fillText(it.ch, -it.w / 2, 0);
    ctx.restore();
    // the box of the letter (its part of the line: 1 size above the baseline, 1/3 below)
    const co = Math.cos(rot), si = Math.sin(rot);
    for (const [u, v] of [[-it.w / 2, -s], [it.w / 2, -s], [it.w / 2, s / 3], [-it.w / 2, s / 3]]) {
      const qx = px + u * co - v * si, qy = py + u * si + v * co;
      x1 = Math.min(x1, qx); y1 = Math.min(y1, qy); x2 = Math.max(x2, qx); y2 = Math.max(y2, qy);
    }
  }
  ctx.restore();
  if (x1 === Infinity) return [x, y, 10, 10];
  return [Math.floor(x1), Math.floor(y1), Math.max(1, Math.ceil(x2 - x1)), Math.max(1, Math.ceil(y2 - y1))];
}

// Editor only: the circle of a text along an arc (centre, the two edges of the
// line of text) and the part of it where the text goes, for the selected element
function drawBandGuides(ctx, el) {
  if (!bandArc(el)) return;
  const lay = bandArcLayout(el, el.x || 0, el.y || 0), g = lay.g;
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#ffb45470'; ctx.setLineDash([2, 3]);
  for (const r of [g.r, g.r + g.L]) { ctx.beginPath(); ctx.arc(g.cx, g.cy, r, 0, 2 * Math.PI); ctx.stroke(); }
  ctx.setLineDash([]);
  ctx.strokeStyle = '#ffb454';
  const a = Math.min(g.start, g.start + g.span), b = Math.max(g.start, g.start + g.span);
  ctx.beginPath(); ctx.arc(g.cx, g.cy, g.base, rad(a), rad(b)); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(g.cx - 5, g.cy); ctx.lineTo(g.cx + 5, g.cy); ctx.moveTo(g.cx, g.cy - 5); ctx.lineTo(g.cx, g.cy + 5);
  // the angle given in the panel: where the text starts, or its middle
  const t = g.angle * Math.PI / 180;
  ctx.moveTo(g.cx, g.cy); ctx.lineTo(g.cx + (g.r + g.L + 4) * Math.sin(t), g.cy - (g.r + g.L + 4) * Math.cos(t));
  ctx.stroke();
  ctx.restore();
}

function drawGlyphs(ctx, glyphs, x, y, sp) {
  for (const g of glyphs) {
    const p = pic(g);
    if (p) { ctx.drawImage(p, x, y); x += p.width + (sp || 0); }
  }
}

function listIndex(thr, v) {
  let k = -1;
  (thr || []).forEach((t, i) => { if (t <= v) k = i; });
  return k;
}

// fill fraction of arcs and bars
function fillFraction(el, opts) {
  if (opts.full && !el.min_data) return 1;
  const v = simValue(el.data);
  const lo = el.min_data ? simValue(el.min_data) : (el.min || 0);
  const hi = el.max_data ? simValue(el.max_data) : (el.max ?? 100);
  if (hi === lo) return 0;
  return Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
}

// texture masked by a stroke
function drawStroked(ctx, el, x, y, pathFn) {
  const tex = pic(el.texture);
  const tmp = document.createElement('canvas');
  tmp.width = SCREEN[0]; tmp.height = SCREEN[1];
  const c = tmp.getContext('2d');
  c.lineWidth = el.width || 1;
  c.lineCap = (el.flags & 1) ? 'round' : 'butt';
  c.strokeStyle = '#fff';
  c.beginPath();
  pathFn(c);
  c.stroke();
  c.globalCompositeOperation = 'source-in';
  if (tex) c.drawImage(tex, x, y); else { c.fillStyle = '#5aa9ff'; c.fillRect(0, 0, tmp.width, tmp.height); }
  ctx.drawImage(tmp, 0, 0);
}

// --- one element ----------------------------------------------------------------
// returns the bounding box [x, y, w, h] (absolute) or null

function drawElement(ctx, el, x, y, opts) {
  switch (el.type) {
    case 'image': {
      const p = pic(el.image);
      if (p) { ctx.drawImage(p, x, y); return [x, y, p.width, p.height]; }
      return [x, y, 20, 20];
    }
    case 'image_list_static': {
      const fr = frames(el.images); const p = pic(fr[0]);
      if (p) { ctx.drawImage(p, x, y); return [x, y, p.width, p.height]; }
      return [x, y, 20, 20];
    }
    case 'animation': {
      const fr = frames(el.frames);
      if (!fr.length) return [x, y, 20, 20];
      // still: the last frame, the state at rest (as Maker 10); live: all of them in turn
      const k = opts.live ? Math.floor(performance.now() / (el.interval || 100)) % fr.length : fr.length - 1;
      const p = pic(fr[k]) || pic(fr[0]);
      if (p) { ctx.drawImage(p, x, y); return [x, y, p.width, p.height]; }
      return [x, y, 20, 20];
    }
    case 'number': {
      if (bandFont(el)) return drawBandText(ctx, el, x, y);
      if (el.unit_rule === 2 && hideForUnit(el.data)) return null;
      const v = simValue(el.data);
      const [w, h, glyphs] = numberLayout(el, v);
      const al = el.align || 'left';
      const dx = al === 'center' ? -w / 2 : (al === 'right' ? -w : 0);
      ctx.save();
      ctx.translate(x, y);
      if (el.angle) ctx.rotate(el.angle * Math.PI / 180);
      drawGlyphs(ctx, glyphs, Math.round(dx), 0, el.spacing);
      ctx.restore();
      if (el.angle) return [x - 6, y - 6, 12, 12];
      return [x + Math.round(dx), y, w, h];
    }
    case 'image_list': {
      const fr = frames(el.images);
      const k = listIndex(el.thresholds, simValue(el.data));
      const p = k >= 0 ? pic(fr[k]) : null;
      const p0 = pic(fr[0]);
      if (p) ctx.drawImage(p, x, y);
      const ref = p || p0;
      return [x, y, ref ? ref.width : 20, ref ? ref.height : 20];
    }
    case 'hand': {
      const p = pic(el.image);
      const [px, py] = el.pivot || [0, 0];
      const tv = el.turn_value || 60;
      let v = simValue(el.data);
      if (opts.live && el.data === 'second' && !S.clock) v = Math.floor(performance.now() / 1000) % 60;
      const ang = (v % tv) / tv * (el.turn_angle ?? 360) + (el.rotate || 0);   // rotate: done by the compiler
      if (p) {
        ctx.save();
        ctx.translate(x + px, y + py);
        ctx.rotate(ang * Math.PI / 180);
        ctx.drawImage(p, -px, -py);
        ctx.restore();
        return [x, y, p.width, p.height];
      }
      return [x, y, 20, 20];
    }
    case 'arc': {
      if (el.unit_rule === 2 && hideForUnit(el.data)) return null;
      const bg = pic(el.background);
      if (bg) ctx.drawImage(bg, x, y);
      const [cx, cy] = el.center || [0, 0];
      const f = fillFraction(el, opts);
      const a0 = el.start || 0, a1 = a0 + (el.span || 0) * f;
      const r = el.radius || 0;
      if (f > 0 && el.width) {
        drawStroked(ctx, el, x, y, c => {
          c.arc(x + cx, y + cy, r, rad(Math.min(a0, a1)), rad(Math.max(a0, a1)));
        });
      }
      if (el.min_data) {
        const ind = pic(el.indicator);
        if (ind) {
          ctx.save();
          ctx.translate(x + cx, y + cy);
          ctx.rotate(a1 * Math.PI / 180);
          ctx.drawImage(ind, x - (x + cx), y - (y + cy));
          ctx.restore();
        }
      }
      const tex = pic(el.texture);
      const w = tex ? tex.width : 2 * r, h = tex ? tex.height : 2 * r;
      return [x, y, w, h];
    }
    case 'bar': {
      if (el.unit_rule === 2 && hideForUnit(el.data)) return null;
      const bg = pic(el.background);
      if (bg) ctx.drawImage(bg, x, y);
      const [x1, y1] = el.from || [0, 0], [x2, y2] = el.to || [0, 0];
      const f = fillFraction(el, opts);
      const ex = x1 + (x2 - x1) * f, ey = y1 + (y2 - y1) * f;
      if (f > 0 && el.width) {
        drawStroked(ctx, el, x, y, c => { c.moveTo(x + x1, y + y1); c.lineTo(x + ex, y + ey); });
      }
      if (el.min_data) {
        const ind = pic(el.indicator);
        // Where the band puts the indicator (two wrist photos of Paper_pills, 04/12/2026):
        // along the bar it is centred on the end of the fill; across the bar it is not centred,
        // its edge goes to the edge of the bar (end of the fill minus half the bar width), as if
        // it were as wide as the bar. Seen on a vertical bar; a horizontal one is assumed alike.
        const hwi = (el.width || 0) / 2;
        if (ind) {
          const vertical = Math.abs(x2 - x1) <= Math.abs(y2 - y1);
          const ix = vertical ? ex - hwi : ex - ind.width / 2;
          const iy = vertical ? ey - ind.height / 2 : ey - hwi;
          ctx.drawImage(ind, Math.round(x + ix), Math.round(y + iy));
        }
      }
      const hw = (el.width || 0) / 2;
      const bx = Math.min(x1, x2) - hw, by = Math.min(y1, y2) - hw;
      return [x + bx, y + by, Math.abs(x2 - x1) + 2 * hw, Math.abs(y2 - y1) + 2 * hw];
    }
    case 'jump': {
      const p = pic(el.image);
      if (p) ctx.drawImage(p, x, y);
      const w = p ? p.width : 30, h = p ? p.height : 30;
      if (opts.editor) {
        ctx.save(); ctx.setLineDash([3, 3]); ctx.strokeStyle = '#7bd88f';
        ctx.strokeRect(x + .5, y + .5, w - 1, h - 1); ctx.restore();
      }
      return [x, y, w, h];
    }
    case 'row': return drawRow(ctx, el, x, y, opts);
    case 'slot': return drawSlot(ctx, el, opts);
    case 'system_widget': {
      ctx.save();
      ctx.fillStyle = '#ffffff10'; ctx.fillRect(x, y, 212, 68);
      ctx.fillStyle = '#ffffff55';
      for (let i = 0; i < 24; i++) {
        const h = 8 + ((i * 37) % 45);
        ctx.fillRect(x + 10 + i * 8, y + 60 - h, 5, h);
      }
      if (opts.editor) {
        // label only in the editor, not in the saved preview
        ctx.fillStyle = '#ffffffb0'; ctx.font = '10px sans-serif';
        ctx.textBaseline = 'top'; ctx.fillText(t('widget.placeholder'), x + 8, y + 4);
      }
      ctx.restore();
      return [x, y, 212, 68];
    }
    case 'raw': {
      if (opts.editor) {
        ctx.save(); ctx.setLineDash([2, 3]); ctx.strokeStyle = '#ffb454';
        ctx.strokeRect(x + .5, y + .5, 30, 20); ctx.restore();
      }
      return [x, y, 31, 21];
    }
  }
  return null;
}

// the °C/°F rule: a temperature in the other unit is hidden
function hideForUnit(id) {
  const f = ['temperature_f', 'temp_min_f', 'temp_max_f'].includes(id);
  const c = ['temperature', 'temp_min', 'temp_max'].includes(id);
  const unit = simValue('temperature_unit');
  return (f && unit === 0) || (c && unit === 1);
}

// --- rows: the band places the children one after the other ---------------------

function childSize(el) {
  switch (el.type) {
    case 'image': { const p = pic(el.image); return p ? [p.width, p.height] : [0, 0]; }
    case 'number': {
      if (bandFont(el)) return [bandTextWidth(el), bandLine(bandFont(el))];
      const [w, h] = numberLayout(Object.assign({}, el, {align: 'left'}), simValue(el.data)); return [w, h];
    }
    case 'image_list': {
      const fr = frames(el.images); const k = listIndex(el.thresholds, simValue(el.data));
      const p = pic(fr[Math.max(k, 0)]); return k >= 0 && p ? [p.width, p.height] : [0, 0];
    }
    case 'row': return rowSize(el);
  }
  return [0, 0];
}

// the pieces of a row as the band sees them: a "space before" is a piece of its own
// (a transparent picture n px long, 4 px across: see docs/bin-format.md),
// so the gap of the row comes before and after it as for any piece
function rowItems(el) {
  const column = rowFlags(el.flags || 0).column;
  const out = [];
  for (const c of el.children || []) {
    const n = Math.max(0, Math.round(c.space_before || 0));
    if (n) out.push({space: column ? [4, n] : [n, 4]});
    out.push({child: c});
  }
  return out;
}

function itemSize(it) { return it.space || childSize(it.child); }

function rowSize(el) {
  const f = rowFlags(el.flags || 0);
  let a = 0, b = 0;
  rowItems(el).forEach((it, i) => {
    const [w, h] = itemSize(it);
    if (f.column) { a += h + (i ? f.gap : 0); b = Math.max(b, w); }
    else { a += w + (i ? f.gap : 0); b = Math.max(b, h); }
  });
  const w = f.column ? b : a, h = f.column ? a : b;
  return [el.w || w, el.h || h];
}

function drawRow(ctx, el, x, y, opts) {
  const f = rowFlags(el.flags || 0);
  const items = rowItems(el);
  const sizes = items.map(itemSize);
  let total = 0;
  sizes.forEach((s, i) => { total += (f.column ? s[1] : s[0]) + (i ? f.gap : 0); });
  const [W, H] = [el.w || 0, el.h || 0];
  let pos = 0;
  if (f.hcenter) pos = Math.round(((f.column ? H : W) - total) / 2);
  const mid = f.valign === 2 || f.content;          // centred across the row
  items.forEach((it, i) => {
    const [w, h] = sizes[i];
    const c = it.child;
    let cx, cy;
    if (f.column) {
      cy = y + pos; cx = x + (mid ? Math.round((W - w) / 2) : 0);
      pos += h + f.gap;
    } else {
      cx = x + pos; cy = y + (mid ? Math.round((H - h) / 2) : 0);
      pos += w + f.gap;
    }
    if (!c) return;                                   // a space: nothing to draw
    if (c.type === 'number') drawElement(ctx, Object.assign({}, c, {align: 'left'}), cx, cy, opts);
    else drawElement(ctx, c, cx, cy, opts);
  });
  const sz = rowSize(el);
  if (opts.editor && opts.outlineRows) {
    ctx.save(); ctx.setLineDash([2, 2]); ctx.strokeStyle = '#7bd88f80';
    ctx.strokeRect(x + .5, y + .5, Math.max(sz[0], 4) - 1, Math.max(sz[1], 4) - 1); ctx.restore();
  }
  return [x, y, Math.max(sz[0], 8), Math.max(sz[1], 8)];
}

// --- complication slots -------------------------------------------------------------

function slotOf(face, n) { return (face.slots || [])[n]; }

function activeChoice(face, n) {
  const slot = slotOf(face, n);
  if (!slot || !slot.choices.length) return null;
  const k = Math.min(S.choice[slotKey(face, n)] || 0, slot.choices.length - 1);
  return slot.choices[k];
}

// the zone of a slot: from its corner to the far edge of every choice
function slotZone(face, n) {
  const slot = slotOf(face, n);
  const el = (face.elements || []).find(e => e.type === 'slot' && e.slot === n);
  if (!slot || !el) return null;
  let x2 = el.x + 20, y2 = el.y + 20;
  const tmp = document.createElement('canvas').getContext('2d');
  for (const ch of slot.choices) for (const c of ch.elements || []) {
    const b = drawElement(tmp, c, c.x, c.y, {full: true});
    if (b) { x2 = Math.max(x2, b[0] + b[2]); y2 = Math.max(y2, b[1] + b[3]); }
  }
  return [el.x, el.y, x2 - el.x, y2 - el.y];
}

function drawSlot(ctx, el, opts) {
  const face = opts.face;
  const ch = activeChoice(face, el.slot);
  if (ch) for (const c of ch.elements || []) drawElement(ctx, c, c.x, c.y, opts);
  const z = slotZone(face, el.slot) || [el.x, el.y, 20, 20];
  if (opts.editor) {
    ctx.save(); ctx.setLineDash([4, 3]); ctx.strokeStyle = '#ffb454';
    ctx.strokeRect(z[0] + .5, z[1] + .5, z[2] - 1, z[3] - 1);
    ctx.fillStyle = '#ffb454'; ctx.font = '10px sans-serif';
    ctx.fillText(slotTag(face, el.slot), z[0] + 3, z[1] + 11);
    ctx.restore();
  }
  return z;
}

// Editor only: where each complication starts (its corner, orange) and where
// its elements start. The start of an element is its x, y: for pictures and
// numbers it is the corner of the drawing, but for arcs and hands it is only
// the point the centre (or pivot) is measured from, so it can be far from what
// you see. In the .bin the start is stored as a distance from the corner of the
// complication, right and down only: an element that starts above or left of
// the corner cannot be written (red, with the missing part outlined).
function drawSlotAnchors(ctx, face) {
  const tag = (txt, x, y, col) => {
    ctx.font = '9px sans-serif'; ctx.textBaseline = 'top';
    const w = ctx.measureText(txt).width + 4;
    x = Math.max(1, Math.min(SCREEN[0] - w - 1, x)); y = Math.max(1, y);
    ctx.fillStyle = '#000000c0'; ctx.fillRect(x, y, w, 11);
    ctx.fillStyle = col; ctx.fillText(txt, x + 2, y + 1);
  };
  for (const el of face.elements || []) {
    if (el.type !== 'slot') continue;
    const sx = el.x || 0, sy = el.y || 0;
    const ch = activeChoice(face, el.slot);
    ctx.save();
    ctx.lineWidth = 1;
    const marks = [];
    for (const c of (ch && ch.elements) || []) {
      const x = c.x || 0, y = c.y || 0;
      const bad = x < sx || y < sy;
      const far = c.type === 'arc' || c.type === 'hand' || !!bandArc(c);
      if (!bad && !far) continue;
      const col = bad ? '#ff4d4d' : '#5aa9ff';
      ctx.strokeStyle = col; ctx.fillStyle = col;
      let cx = null, cy = null;
      if (c.type === 'arc' && c.center) { cx = x + c.center[0]; cy = y + c.center[1]; }
      if (c.type === 'hand' && c.pivot) { cx = x + c.pivot[0]; cy = y + c.pivot[1]; }
      if (bandArc(c)) { const g = bandArcGeom(c, x, y); cx = g.cx; cy = g.cy; }
      if (cx !== null) {
        ctx.setLineDash([2, 2]); ctx.beginPath(); ctx.moveTo(x + .5, y + .5); ctx.lineTo(cx + .5, cy + .5); ctx.stroke();
        ctx.setLineDash([]); ctx.beginPath(); ctx.arc(cx + .5, cy + .5, 2, 0, 7); ctx.stroke();
      }
      if (bad) {
        ctx.setLineDash([3, 2]);
        ctx.strokeRect(Math.min(x, sx) + .5, Math.min(y, sy) + .5, Math.max(1, Math.abs(sx - x)), Math.max(1, Math.abs(sy - y)));
        ctx.setLineDash([]);
      }
      ctx.beginPath(); ctx.arc(x + .5, y + .5, 3, 0, 7); ctx.fill();
      marks.push([t(bad ? 'anchor.bad' : 'anchor.ok', typeName(c.type), x, y), x + 5, y + 5, col]);
    }
    // the corner of the complication
    ctx.fillStyle = '#ffb454';
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 9, sy); ctx.lineTo(sx, sy + 9); ctx.closePath(); ctx.fill();
    tag(t('anchor.corner', slotTag(face, el.slot), sx, sy), sx + 10, sy + 1, '#ffb454');
    marks.forEach((m, i) => tag(m[0], m[1], m[2] + 12 + i * 12, m[3]));
    ctx.restore();
  }
}

// --- a whole face -------------------------------------------------------------------
// opts: face, editor, live, full, outlineRows, only (list of elements to draw instead)
// returns the boxes of the drawn elements

function drawFace(ctx, face, opts) {
  opts = Object.assign({face: face}, opts);
  ctx.clearRect(0, 0, SCREEN[0], SCREEN[1]);
  const boxes = [];
  if (face.verbatim) {
    const p = pic(face.preview);
    if (p) ctx.drawImage(p, 0, 0);
    return boxes;
  }
  const list = opts.only || face.elements || [];
  list.forEach((el, i) => {
    boxes[i] = drawElement(ctx, el, el.x || 0, el.y || 0, opts);
  });
  return boxes;
}

// transparent corners like the screen
function pillMask(ctx) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.beginPath();
  pillPath(ctx);
  ctx.fill();
  ctx.restore();
}

function pillPath(ctx) {
  const [w, h] = SCREEN, r = PILL_RADIUS;
  ctx.moveTo(0, r);
  ctx.arc(r, r, r, Math.PI, 0);
  ctx.lineTo(w, h - r);
  ctx.arc(w - r, h - r, r, 0, Math.PI);
  ctx.closePath();
}

// the corners outside the screen: grey, not black, and with a thin line along the
// curve, to be seen also over a black picture as large as the screen
function edgesOverlay(ctx) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, SCREEN[0], SCREEN[1]);
  pillPath(ctx);
  ctx.fillStyle = '#4a4d55d0';
  ctx.fill('evenodd');
  ctx.clip('evenodd');               // the line stays outside: no pixel of the face is covered
  ctx.beginPath();
  pillPath(ctx);
  ctx.strokeStyle = '#a0a5b0';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

// PNG (base64, no prefix) of a face as the band would show it, for the preview
function renderPreview(face) {
  const c = document.createElement('canvas');
  c.width = SCREEN[0]; c.height = SCREEN[1];
  const ctx = c.getContext('2d');
  drawFace(ctx, face, {live: false, full: false});   // (it clears the canvas first)
  // then black under the face, and transparent corners, as the official previews
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.restore();
  pillMask(ctx);
  return c.toDataURL('image/png').split(',')[1];
}

// previews of the complication menu: the choice drawn alone, at 63 % of the zone
const SLOT_PREVIEW_SCALE = 0.63;

function renderChoicePreview(face, n, choice) {
  const z = slotZone(face, n);
  if (!z) return null;
  const full = document.createElement('canvas');
  full.width = SCREEN[0]; full.height = SCREEN[1];
  const fc = full.getContext('2d');
  for (const c of choice.elements || []) drawElement(fc, c, c.x, c.y, {face: face});
  const w = Math.max(1, Math.round(z[2] * SLOT_PREVIEW_SCALE)), h = Math.max(1, Math.round(z[3] * SLOT_PREVIEW_SCALE));
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const oc = out.getContext('2d');
  oc.imageSmoothingQuality = 'high';
  oc.drawImage(full, z[0], z[1], z[2], z[3], 0, 0, w, h);
  return {png: out.toDataURL('image/png').split(',')[1], w: w, h: h};
}

function transparentPng(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w); c.height = Math.max(1, h);
  return c.toDataURL('image/png').split(',')[1];
}

// What the band draws over the face (positions measured on photos of the
// wrist: Band 10 on 16/10/2026, Band 11 on 25/11/2026; about 2-3 px of
// uncertainty).
//   b10   unread notifications, Band 10: red dot, centre 104,18, diameter 13
//   b11   unread notifications, Band 11: red dot, centre 107,14, diameter 19
//   dnd11 do not disturb, Band 11: blue moon, centre about 108,23, about 30 px
function drawOverlay(ctx, mode) {
  if (!mode) return;
  ctx.save();
  if (mode === 'b10' || mode === 'b11') {
    const [cx, cy, d] = mode === 'b10' ? [104, 18, 13] : [107, 14, 19];
    ctx.fillStyle = '#e8261c';
    ctx.beginPath(); ctx.arc(cx, cy, d / 2, 0, 2 * Math.PI); ctx.fill();
  } else if (mode === 'dnd11') {
    const cx = 108, cy = 23, r = 15;
    const m = document.createElement('canvas');
    m.width = SCREEN[0]; m.height = SCREEN[1];
    const c = m.getContext('2d');
    c.fillStyle = '#6f8ff0';
    c.beginPath(); c.arc(cx, cy, r, 0, 2 * Math.PI); c.fill();
    c.globalCompositeOperation = 'destination-out';
    c.beginPath(); c.arc(cx + r * 0.55, cy - r * 0.45, r * 0.85, 0, 2 * Math.PI); c.fill();
    ctx.drawImage(m, 0, 0);
  }
  ctx.restore();
}
