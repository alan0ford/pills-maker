'use strict';
// Pills Maker - "Digits from a font" (web/font.html), opened by the Aa button
// of the Pictures of the editor, on the project open there (?p=folder).
//
// From a TrueType/OpenType font file it makes
//   - the digits list   images/<name>/0.png ... 9.png, minus.png, point.png
//                       (the order of the band: 0-9, minus, decimal sign);
//   - single words      images/<name>_<word>.png   (units: °, %, km ...);
//   - a list of words   images/<name>_<list>/00.png ...  (days of the week ...).
// The pictures of a list are all of one size, as the band wants. Everything
// made together has one height and one baseline: the pieces line up in a row
// (aligned at the top or in the centre) and as the unit of a Digits element.
//
// All the drawing is done here (FontFace + canvas). The server reads the font
// file (api/font) and writes the PNG files (api/font-images); the editor then
// reads its pictures again (BroadcastChannel "pills-maker").
//
// The notes compare the sizes with the digits of the 37 official watchfaces
// (32 of the Band 10, 5 of the Band 11), measured on 8/12/2026: height of the
// ink (alpha >= 96) of the digits 0-9 of every digits widget.

const $ = s => document.querySelector(s);
const h = (tag, attrs, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined) e.append(k.nodeType ? k : String(k));
  return e;
};

// ---------------------------------------------------------------- the band

const SCREEN = [212, 520];
const PILL_RADIUS = 106;                         // as web/model.js
// Xiaomi: 1.72" AMOLED, 212 × 520 px, the diagonal measured on the rectangle
// around the pill (Band 10 and Band 11): about 326 px per inch
const BAND_PPI = Math.hypot(SCREEN[0], SCREEN[1]) / 1.72;
const MM_PER_PX = 25.4 / BAND_PPI;               // about 0.078 mm

// digits of the official watchfaces (px of ink, see the head of this file)
const OFF = {
  timeMin10: 23,             // hours and minutes: smallest of the Band 10
  timeMin11: 50,             // ... of the Band 11 (AOD included)
  timeTypical: 70,           // median of the Band 10: 69
  dataMin: 10,               // other data: smallest (a year, Band 10)
  dataMin11: 15,             // ... of the Band 11
  dataP10: '16-17',          // one in ten is below (Band 10 - Band 11)
  dataTyp10: 20, dataTyp11: 26,   // medians
  oneLine: [36, 52],         // width of a digit, hours and minutes on one line
  twoLines: [38, 97],        // ... on two lines
};

// ---------------------------------------------------------------- state

const ST = {
  project: null, res: null, recent: [],
  font: null,                // {path, name, buf, info, id}
  faces: {}, famCount: 0, fontCount: 0,
  out: null, comp: null, run: 0,
};

const KEY = 'pills.font.v1';
const CALIB = 'pills.calib';
const DEF = {
  height: 40, color: '#ffffff', fill: true, outline: 0, outlineColor: '#000000',
  glow: 0, glowColor: '#5aa9ff', glowPct: 80, spacing: 0, decimal: ',', count: 12,
  name: '', words: '', wordsPct: 100, listName: '', listWords: '', listAlign: 'center',
  use: 'data', sample: '', zoom: '1', posY: null, guides: true, axes: {}, axesFont: '',
};
let SET = Object.assign({}, DEF, loadSettings());

function loadSettings() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
}

function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(SET)); } catch (e) { /* private window */ }
}

// ---------------------------------------------------------------- helpers

async function api(path, body) {
  const r = await fetch(path, {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Pills': '1'},
                               body: JSON.stringify(body || {})});
  const j = await r.json().catch(() => ({error: 'HTTP ' + r.status}));
  if (j.error) throw new Error(j.error);
  return j;
}

function toast(msg, ms) {
  const e = $('#toast');
  e.textContent = msg; e.style.display = 'block';
  clearTimeout(toast.tm);
  toast.tm = setTimeout(() => { e.style.display = 'none'; }, ms || 2200);
}

function status(msg, cls) {
  const e = $('#fdStatus');
  e.textContent = msg || '';
  e.className = cls || '';
}

function fail(e) {
  const msg = e.message || String(e);
  status('✕ ' + msg, 'bad');
  toast(msg, Math.max(4000, msg.length * 70));
}

function dialog(...content) {
  const d = $('#dialog');
  d.innerHTML = '';
  d.append(...content);
  $('#veil').classList.add('on');
}

function closeDialog() { $('#veil').classList.remove('on'); }

function canvas(w, hh) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(hh));
  return c;
}

// a number in the language of the page (decimal comma in Italian)
function num(v, d) {
  return Number(v).toLocaleString(I18N.code, {minimumFractionDigits: d || 0, maximumFractionDigits: d || 0});
}

const mm = (px, d) => num(px * MM_PER_PX, d === undefined ? 1 : d);

function words(s) {
  return String(s || '').split(',').map(w => w.trim()).filter(Boolean);
}

// name of picture k of a list of n (as pills/extract.py: 00.png ...)
function frameName(k, n) {
  return String(k).padStart(Math.max(2, String(n - 1).length), '0') + '.png';
}

// a safe file name from a word: km -> km, ° -> deg, km/h -> km_slash_h, LUNEDÌ -> LUNEDI
const SYMBOL = {'°': 'deg', '%': 'pct', ':': 'colon', '/': 'slash', '.': 'dot', ',': 'comma', '−': 'minus',
                '+': 'plus', '·': 'dot', '*': 'star', '#': 'hash', '&': 'and', '@': 'at', '?': 'q', '!': 'excl',
                '=': 'eq', '<': 'lt', '>': 'gt', '|': 'bar', '\\': 'bslash', '"': 'quote', "'": 'apos',
                '²': '2', '³': '3', 'µ': 'u', '×': 'x', '(': '', ')': '', '[': '', ']': ''};

function slug(s) {
  if (!String(s || '').trim()) return '';
  let out = '';
  for (const ch of String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '')) {
    if (/[A-Za-z0-9_-]/.test(ch)) out += ch;
    else if (ch in SYMBOL) out += '_' + SYMBOL[ch] + '_';
    else out += '_';
  }
  out = out.replace(/_+/g, '_').replace(/^_|_$/g, '');
  return out || 'u' + [...String(s)].map(c => c.codePointAt(0).toString(16)).join('_');
}

// ---------------------------------------------------------------- font file

function tag4(dv, p) {
  return String.fromCharCode(dv.getUint8(p), dv.getUint8(p + 1), dv.getUint8(p + 2), dv.getUint8(p + 3));
}

// what the page needs of a TrueType/OpenType file: names (family, licence),
// the characters it has (cmap), the axes of a variable font (fvar)
function parseFont(buf) {
  const dv = new DataView(buf);
  if (buf.byteLength < 12) throw new Error(t('fd.err.notfont'));
  const sig = tag4(dv, 0);
  if (sig === 'wOFF' || sig === 'wOF2') throw new Error(t('fd.err.woff'));
  if (sig === 'ttcf') throw new Error(t('fd.err.ttc'));
  if (dv.getUint32(0) !== 0x00010000 && sig !== 'OTTO' && sig !== 'true') throw new Error(t('fd.err.notfont'));
  const tables = {};
  const n = dv.getUint16(4);
  for (let i = 0; i < n && 12 + 16 * i + 16 <= buf.byteLength; i++) {
    const p = 12 + 16 * i;
    tables[tag4(dv, p)] = dv.getUint32(p + 8);
  }
  const info = {names: {}, cmap: null, axes: [], instances: []};
  // a damaged table is not a reason to refuse the font: the browser decides
  try { if (tables.name) info.names = parseName(dv, tables.name); } catch (e) { /* no names */ }
  try { if (tables.cmap) info.cmap = parseCmap(dv, tables.cmap); } catch (e) { info.cmap = null; }
  try { if (tables.fvar) parseFvar(dv, tables.fvar, info); } catch (e) { info.axes = []; info.instances = []; }
  return info;
}

function parseName(dv, off) {
  const count = dv.getUint16(off + 2), strings = off + dv.getUint16(off + 4);
  const best = {};
  for (let i = 0; i < count; i++) {
    const p = off + 6 + 12 * i;
    const plat = dv.getUint16(p), enc = dv.getUint16(p + 2), lang = dv.getUint16(p + 4), id = dv.getUint16(p + 6);
    const len = dv.getUint16(p + 8), o = strings + dv.getUint16(p + 10);
    let score, text = '';
    if (plat === 3 || plat === 0) {               // UTF-16 BE
      score = plat === 3 ? (lang === 0x409 ? 4 : 3) : 2;
      for (let k = 0; k + 1 < len; k += 2) text += String.fromCharCode(dv.getUint16(o + k));
    } else if (plat === 1 && enc === 0) {         // Mac Roman: the ASCII part is enough here
      score = 1;
      for (let k = 0; k < len; k++) text += String.fromCharCode(dv.getUint8(o + k));
    } else continue;
    if (!best[id] || best[id][0] < score) best[id] = [score, text];
  }
  const out = {};
  for (const id in best) out[id] = best[id][1].replace(/\u0000/g, '').trim();
  return out;
}

// returns a function: code point -> true if the font has a glyph for it
function parseCmap(dv, off) {
  const n = dv.getUint16(off + 2);
  const subs = [];
  for (let i = 0; i < n; i++) {
    const p = off + 4 + 8 * i;
    const o = off + dv.getUint32(p + 4);
    subs.push({plat: dv.getUint16(p), enc: dv.getUint16(p + 2), o: o, fmt: dv.getUint16(o)});
  }
  const rank = s => s.fmt === 12 && ((s.plat === 3 && s.enc === 10) || s.plat === 0) ? 3
    : s.fmt === 4 && ((s.plat === 3 && (s.enc === 1 || s.enc === 0)) || s.plat === 0) ? 2 : 0;
  subs.sort((a, b) => rank(b) - rank(a));
  const s = subs[0];
  if (!s || !rank(s)) return null;
  if (s.fmt === 12) {
    const groups = [];
    for (let i = 0, ng = dv.getUint32(s.o + 12); i < ng; i++) {
      const p = s.o + 16 + 12 * i;
      groups.push([dv.getUint32(p), dv.getUint32(p + 4), dv.getUint32(p + 8)]);
    }
    return cp => groups.some(([a, b, g]) => cp >= a && cp <= b && g + (cp - a) !== 0);
  }
  const segX2 = dv.getUint16(s.o + 6), seg = segX2 / 2;
  const ends = s.o + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
  return cp => {
    if (cp > 0xFFFF) return false;
    for (let i = 0; i < seg; i++) {
      if (cp > dv.getUint16(ends + 2 * i)) continue;
      const start = dv.getUint16(starts + 2 * i);
      if (cp < start) return false;
      const delta = dv.getInt16(deltas + 2 * i), ro = dv.getUint16(ranges + 2 * i);
      if (!ro) return ((cp + delta) & 0xFFFF) !== 0;
      const g = dv.getUint16(ranges + 2 * i + ro + 2 * (cp - start));
      return g !== 0 && ((g + delta) & 0xFFFF) !== 0;
    }
    return false;
  };
}

function parseFvar(dv, off, info) {
  const axesAt = off + dv.getUint16(off + 4), nAxes = dv.getUint16(off + 8), axisSize = dv.getUint16(off + 10);
  const nInst = dv.getUint16(off + 12), instSize = dv.getUint16(off + 14);
  const fixed = p => dv.getInt32(p) / 65536;
  for (let i = 0; i < nAxes; i++) {
    const p = axesAt + i * axisSize;
    info.axes.push({tag: tag4(dv, p), min: fixed(p + 4), def: fixed(p + 8), max: fixed(p + 12)});
  }
  const instAt = axesAt + nAxes * axisSize;
  for (let i = 0; i < nInst; i++) {
    const p = instAt + i * instSize;
    const coords = {};
    info.axes.forEach((a, k) => { coords[a.tag] = fixed(p + 4 + 4 * k); });
    info.instances.push({nameId: dv.getUint16(p), coords: coords});
  }
}

function hasChar(cp) {
  const c = ST.font && ST.font.info.cmap;
  return c ? c(cp) : true;          // no table that we can read: trust the font
}

function fontNames() {
  const nm = (ST.font && ST.font.info.names) || {};
  return {family: nm[16] || nm[1] || (ST.font ? ST.font.name.replace(/\.[^.]+$/, '') : ''),
          style: nm[17] || nm[2] || '', version: nm[5] || '', license: nm[13] || '', url: nm[14] || '',
          copyright: nm[0] || ''};
}

// the browser can set only the weight (wght) and the width (wdth) of a
// variable font: a FontFace whose weight/stretch is one value uses it
// (checked in Chromium on 8/12/2026); the other axes stay at their default
function settableAxes() {
  return ST.font ? ST.font.info.axes.filter(a => a.tag === 'wght' || a.tag === 'wdth') : [];
}

function axisValue(a) {
  const v = SET.axes[a.tag];
  return Math.max(a.min, Math.min(a.max, v === undefined || v === null || isNaN(v) ? a.def : +v));
}

async function family() {
  const f = ST.font;
  const ax = {};
  for (const a of settableAxes()) ax[a.tag] = axisValue(a);
  const key = f.id + '|' + (ax.wght ?? '') + '|' + (ax.wdth ?? '');
  if (ST.faces[key]) return ST.faces[key];
  const fam = 'PillsFont' + (++ST.famCount);
  const desc = {};
  if (ax.wght !== undefined) desc.weight = String(Math.round(ax.wght));
  if (ax.wdth !== undefined) desc.stretch = (Math.round(ax.wdth * 10) / 10) + '%';
  const face = new FontFace(fam, f.buf.slice(0), desc);
  try { await face.load(); } catch (e) { throw new Error(t('fd.err.load', e.message || e)); }
  document.fonts.add(face);
  ST.faces[key] = fam;
  return fam;
}

const fontStr = (px, fam) => px.toFixed(3) + 'px "' + fam + '"';
const MC = document.createElement('canvas').getContext('2d');     // for measuring

// ---------------------------------------------------------------- drawing

// alpha bounding box [x0, y0, x1, y1) of the pixels with alpha >= thr, or null
function alphaBox(ctx, w, hh, thr) {
  const d = ctx.getImageData(0, 0, w, hh).data;
  let x0 = w, y0 = hh, x1 = -1, y1 = -1;
  for (let y = 0; y < hh; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (d[row + x * 4 + 3] >= thr) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
    }
  }
  return x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1];
}

// one text with its glow, outline and fill, on a canvas of its own with the
// origin (start of the baseline) at the whole pixel ox, oy; l r t b: where the
// ink is, relative to the origin (whole pixels: the picture is moved by whole
// pixels only, so it stays exactly as measured)
function drawItem(text, px, fam, fx) {
  MC.font = fontStr(1000, fam);
  const big = MC.measureText(text);
  const gh = ((big.actualBoundingBoxAscent || 0) + (big.actualBoundingBoxDescent || 0)) * px / 1000;
  const font = fontStr(px, fam);
  MC.font = font;
  const m = MC.measureText(text);
  const pad = Math.ceil(fx.o + 3 * fx.g + 3);
  const L = Math.max(0, Math.ceil(m.actualBoundingBoxLeft || 0));
  const R = Math.ceil(Math.max(m.actualBoundingBoxRight || 0, m.width));
  const A = Math.ceil(m.actualBoundingBoxAscent || 0), D = Math.ceil(m.actualBoundingBoxDescent || 0);
  const W = L + R + 2 * pad + 2, H = Math.max(1, A + D) + 2 * pad + 2;
  const ox = pad + L + 1, oy = pad + A + 1;
  const c = canvas(W, H), x = c.getContext('2d');
  const shape = (g, dx, outline, fill) => {
    g.font = font;
    if (fx.o > 0) {
      g.lineJoin = 'round'; g.lineWidth = fx.fill ? 2 * fx.o : fx.o; g.strokeStyle = outline;
      g.strokeText(text, ox + dx, oy);
    }
    if (fx.fill) { g.fillStyle = fill; g.fillText(text, ox + dx, oy); }
  };
  if (fx.g > 0 && fx.gp > 0) {
    // glow: only the shadow of the text (drawn out of the canvas), sigma = radius
    const gc = canvas(W, H), gx = gc.getContext('2d');
    const away = W + 64;
    gx.shadowColor = fx.gc; gx.shadowBlur = 2 * fx.g; gx.shadowOffsetX = away;
    shape(gx, -away, '#000', '#000');
    for (let a = fx.gp / 100; a > 0.001; a -= 1) {
      x.globalAlpha = Math.min(1, a);
      x.drawImage(gc, 0, 0);
    }
    x.globalAlpha = 1;
  }
  shape(x, 0, fx.oc, fx.color);
  const bb = alphaBox(x, W, H, 4);
  return {text: text, c: c, ox: ox, oy: oy, adv: m.width, gh: gh,
          empty: !bb, l: bb ? bb[0] - ox : 0, r: bb ? bb[2] - ox : Math.ceil(m.width),
          t: bb ? bb[1] - oy : 0, b: bb ? bb[3] - oy : 0};
}

// one width for some items (a list has one size) and where each goes in it:
// centre = the advance of the character in the middle (the spacing of the font)
function layoutCell(items, base, align) {
  const vis = items.filter(it => !it.empty);
  let W = Math.max(1, Math.ceil(base - 1e-6), ...vis.map(it => it.r - it.l));
  for (let k = 0; k < 800; k++, W++) {
    let ok = true;
    for (const it of items) {
      const a = it.adv;
      if (align === 'center') it.X = Math.round((W - a) / 2);
      else if (align === 'right') it.X = W - Math.max(Math.ceil(a), it.empty ? 0 : it.r);
      else it.X = Math.max(0, it.empty ? 0 : -it.l);
      if (align === 'left' && it.X + Math.ceil(a) > W) { ok = false; break; }
      if (!it.empty && (it.X + it.l < 0 || it.X + it.r > W)) { ok = false; break; }
    }
    if (ok) return W;
  }
  return W;
}

function place(it, W, R) {
  it.img = canvas(W, R.H);
  it.img.getContext('2d').drawImage(it.c, it.X - it.ox, -R.top - it.oy);
}

// thinnest stroke of 0 and 1 in the middle of their height (px, with the
// partial pixels of the edges counted for what they cover)
function stemWidth(px, fam) {
  let best = Infinity;
  for (const ch of ['0', '1']) {
    MC.font = fontStr(px, fam);
    const m = MC.measureText(ch);
    const W = Math.ceil((m.actualBoundingBoxLeft || 0) + (m.actualBoundingBoxRight || m.width)) + 8;
    const H = Math.ceil((m.actualBoundingBoxAscent || 0) + (m.actualBoundingBoxDescent || 0)) + 8;
    const c = canvas(W, H), x = c.getContext('2d');
    x.font = MC.font; x.fillStyle = '#fff';
    x.fillText(ch, 4 + (m.actualBoundingBoxLeft || 0), 4 + (m.actualBoundingBoxAscent || 0));
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const y = Math.round(c.height / 2);
    let run = 0;
    for (let i = 0; i <= c.width; i++) {
      const a = i < c.width ? d[(y * c.width + i) * 4 + 3] : 0;
      if (a > 16) run += a / 255;
      else if (run > 0) { best = Math.min(best, run); run = 0; }
    }
  }
  return isFinite(best) ? best : 0;
}

function colourCount(c) {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  const s = new Set();
  for (let i = 0; i < d.length && s.size <= 256; i += 4) s.add(((d[i] << 24) | (d[i + 1] << 16) | (d[i + 2] << 8) | d[i + 3]) >>> 0);
  return s.size;
}

function luminance(hex) {
  const v = parseInt(String(hex).slice(1), 16) || 0;
  const ch = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map(c => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

// ---------------------------------------------------------------- the set

function autoName() {
  return (slug(fontNames().family).toLowerCase() || 'font') + '_' + SET.height;
}

function baseName() { return slug(SET.name) || autoName(); }

function listFolder() { return baseName() + '_' + (slug(SET.listName) || 'list'); }

// everything with the settings of the page: digits, single words, list of
// words, all with one height (H) and one baseline (-top from the top)
async function build() {
  const fam = await family();
  const fx = {fill: !!SET.fill, color: SET.color, oc: SET.outlineColor, gc: SET.glowColor, gp: +SET.glowPct || 0,
              o: SET.fill ? Math.max(0, +SET.outline || 0) : Math.max(1, +SET.outline || 0),
              g: Math.max(0, +SET.glow || 0)};
  if (!(fx.gp > 0)) fx.g = 0;
  // the size of the font: the tallest digit (as measured in the official faces) SET.height px
  MC.font = fontStr(1000, fam);
  let h1000 = 0;
  for (let k = 0; k < 10; k++) {
    const z = MC.measureText(String(k));
    h1000 = Math.max(h1000, (z.actualBoundingBoxAscent || 0) + (z.actualBoundingBoxDescent || 0));
  }
  const px = h1000 > 1 ? SET.height * 1000 / h1000 : SET.height * 1.4;
  const wpx = px * (+SET.wordsPct || 100) / 100;
  const R = {fam: fam, px: px, wpx: wpx, fx: fx, digits: [], singles: [], list: [], missing: [],
             noDigits: !hasChar(0x30), H: 0};
  const need = new Set();
  const minus = hasChar(0x2212) ? '−' : '-';
  for (let k = 0; k < +SET.count; k++) {
    const ch = k < 10 ? String(k) : k === 10 ? minus : SET.decimal;
    need.add(ch);
    R.digits.push(Object.assign(drawItem(ch, px, fam, fx),
      {file: k < 10 ? k + '.png' : k === 10 ? 'minus.png' : 'point.png', label: k < 10 ? String(k) : k === 10 ? '−' : SET.decimal}));
  }
  const used = new Set();
  for (const w of words(SET.words)) {
    for (const ch of w) need.add(ch);
    const s = slug(w);
    let name = s;
    for (let k = 2; used.has(name.toLowerCase()); k++) name = s + '_' + k;   // Windows: km = KM
    used.add(name.toLowerCase());
    R.singles.push(Object.assign(drawItem(w, wpx, fam, fx), {word: w, file: baseName() + '_' + name + '.png'}));
  }
  const lw = words(SET.listWords);
  lw.forEach((w, k) => {
    for (const ch of w) need.add(ch);
    R.list.push(Object.assign(drawItem(w, wpx, fam, fx), {word: w, file: frameName(k, lw.length)}));
  });
  need.delete(' ');
  R.missing = [...need].filter(ch => !hasChar(ch.codePointAt(0)));
  const all = R.digits.concat(R.singles, R.list).filter(it => !it.empty);
  if (!all.length) return R;
  R.top = Math.min(...all.map(it => it.t));
  R.bottom = Math.max(...all.map(it => it.b));
  R.H = R.bottom - R.top;
  const dg = R.digits.filter(it => !it.empty);
  R.Hdigits = dg.length ? Math.max(...dg.map(it => it.b)) - Math.min(...dg.map(it => it.t)) : 0;
  R.digitH = Math.round(Math.max(0, ...R.digits.slice(0, 10).map(it => it.gh)));
  R.wordH = Math.round(Math.max(0, ...R.singles.concat(R.list).map(it => it.gh)));
  if (R.digits.length) {
    const base = Math.max(...R.digits.map(it => it.adv)) + (+SET.spacing || 0);
    R.W = layoutCell(R.digits, base, 'center');
    R.spacingLimited = (+SET.spacing || 0) < 0 && R.W > Math.ceil(base - 1e-6);
    R.digits.forEach(it => place(it, R.W, R));
  }
  for (const it of R.singles) place(it, layoutCell([it], it.adv, 'left'), R);
  if (R.list.length) {
    R.WC = layoutCell(R.list, Math.max(...R.list.map(it => it.adv)), SET.listAlign);
    R.list.forEach(it => place(it, R.WC, R));
  }
  R.stem = R.digits.length ? stemWidth(px, fam) : 0;
  R.many = R.digits.concat(R.singles, R.list).filter(it => colourCount(it.img) > 256).length;
  return R;
}

// ---------------------------------------------------------------- trying it in the pill

function pillPath(ctx) {
  const [w, hh] = SCREEN, r = PILL_RADIUS;
  ctx.moveTo(0, r);
  ctx.arc(r, r, r, Math.PI, 0);
  ctx.lineTo(w, hh - r);
  ctx.arc(w - r, hh - r, r, 0, Math.PI);
  ctx.closePath();
}

function sampleFor(use, R) {
  const has = w => R.singles.some(it => it.word === w);
  const dec = SET.decimal;
  if (use === 'words' || !R.digits.length) {
    if (R.list.length) return R.list[Math.min(1, R.list.length - 1)].word + (R.digits.length ? ' 08' : '');
    return R.singles.map(it => it.word).slice(0, 3).join(' ');
  }
  if (use === 'hm1') return '08:45';
  if (use === 'hm2') return '08|45';
  if (use === 'dist') return '1' + (R.digits.length > 11 ? dec : '') + '7' + (has('km') ? 'km' : '');
  return (R.digits.length > 10 ? '-' : '') + '12' + (has('°') ? '°' : '');
}

// the text of the sample made of the pictures: digits, minus, decimal sign,
// the single words and the words of the list (the longest first); | = new line
function tokenizer(R) {
  const multi = R.singles.map(it => [it.word, it.img]).concat(R.list.map(it => [it.word, it.img]));
  multi.sort((a, b) => b[0].length - a[0].length);
  const dmap = {};
  R.digits.forEach((it, k) => {
    if (k < 10) dmap[String(k)] = it.img;
    else if (k === 10) { dmap['-'] = it.img; dmap['−'] = it.img; }
    else { dmap[','] = it.img; dmap['.'] = it.img; }
  });
  const space = Math.max(2, Math.round(R.H * 0.25));
  return s => {
    const out = [];
    for (let i = 0; i < s.length;) {
      let hit = multi.find(([w]) => w.length > 1 && s.startsWith(w, i)) || null;
      if (!hit && dmap[s[i]]) hit = [s[i], dmap[s[i]]];
      if (!hit) hit = multi.find(([w]) => w.length === 1 && s.startsWith(w, i)) || null;
      if (hit) { out.push({img: hit[1], w: hit[1].width}); i += hit[0].length; continue; }
      if (s[i] === ' ') out.push({w: space});
      else out.push({unknown: s[i], w: Math.max(4, Math.round(R.H / 2))});
      i++;
    }
    return out;
  };
}

function compose(R) {
  const tok = tokenizer(R);
  const text = SET.sample || sampleFor(SET.use, R);
  const lines = text.split('|').map(tok);
  const gap = Math.max(2, Math.round(R.H * 0.08));
  const widths = lines.map(l => l.reduce((s, p) => s + p.w, 0));
  const total = lines.length * R.H + (lines.length - 1) * gap;
  const maxY = Math.max(0, SCREEN[1] - total);
  const y0 = SET.posY === null || SET.posY === undefined ? Math.round(maxY / 2) : Math.max(0, Math.min(+SET.posY, maxY));
  const layer = canvas(SCREEN[0], SCREEN[1]), lx = layer.getContext('2d');
  const unknown = new Set();
  lines.forEach((l, i) => {
    let x = Math.round((SCREEN[0] - widths[i]) / 2);
    const y = y0 + i * (R.H + gap);
    for (const p of l) {
      if (p.img) lx.drawImage(p.img, x, y);
      else if (p.unknown) {
        unknown.add(p.unknown);
        lx.strokeStyle = '#ff6b6b'; lx.lineWidth = 1;
        lx.strokeRect(x + 0.5, y + 0.5, p.w - 1, R.H - 1);
      }
      x += p.w;
    }
  });
  // what falls out of the screen, in red
  const mask = canvas(SCREEN[0], SCREEN[1]), mx = mask.getContext('2d');
  mx.beginPath(); pillPath(mx); mx.fill();
  const md = mx.getImageData(0, 0, SCREEN[0], SCREEN[1]).data;
  const ld = lx.getImageData(0, 0, SCREEN[0], SCREEN[1]);
  let out = 0;
  for (let p = 3; p < ld.data.length; p += 4) {
    if (ld.data[p] > 24 && md[p] < 128) {
      out++;
      ld.data[p - 3] = 255; ld.data[p - 2] = 40; ld.data[p - 1] = 40; ld.data[p] = 255;
    }
  }
  lx.putImageData(ld, 0, 0);
  return {layer: layer, text: text, y0: y0, maxY: maxY, total: total, width: Math.max(0, ...widths),
          lines: lines.length, gap: gap, overflow: out, unknown: [...unknown]};
}

function calib() {
  try {
    const c = JSON.parse(localStorage.getItem(CALIB) || 'null');
    return c && c.dpmm > 0 ? c.dpmm : null;
  } catch (e) { return null; }
}

// CSS px of the page for one pixel of the band, at the real size
function realScale() {
  const dpmm = calib();
  const cssPerMm = dpmm ? dpmm / (window.devicePixelRatio || 1) : 96 / 25.4;
  return MM_PER_PX * cssPerMm;
}

function drawPill(comp) {
  const base = canvas(SCREEN[0], SCREEN[1]), bx = base.getContext('2d');
  bx.fillStyle = '#3a3b41';                         // around the screen
  bx.fillRect(0, 0, SCREEN[0], SCREEN[1]);
  bx.fillStyle = '#000';
  bx.beginPath(); pillPath(bx); bx.fill();
  if (SET.guides) {                                 // where the full width ends
    bx.save();
    bx.strokeStyle = '#ffffff30'; bx.setLineDash([3, 3]);
    for (const y of [PILL_RADIUS, SCREEN[1] - PILL_RADIUS]) {
      bx.beginPath(); bx.moveTo(0, y + 0.5); bx.lineTo(SCREEN[0], y + 0.5); bx.stroke();
    }
    bx.restore();
  }
  if (comp) bx.drawImage(comp.layer, 0, 0);
  const cv = $('#fdPill');
  const note = $('#fdRealNote');
  if (SET.zoom === 'real') {
    const s = realScale(), dpr = window.devicePixelRatio || 1;
    cv.width = Math.max(1, Math.round(SCREEN[0] * s * dpr));
    cv.height = Math.max(1, Math.round(SCREEN[1] * s * dpr));
    cv.style.width = SCREEN[0] * s + 'px';
    cv.style.height = SCREEN[1] * s + 'px';
    const c = cv.getContext('2d');
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.drawImage(base, 0, 0, cv.width, cv.height);
    cv.classList.remove('px');
    note.textContent = t('fd.real.note', mm(SCREEN[1], 1)) + (calib() ? '' : ' ' + t('fd.real.nocalib'));
  } else {
    const zf = +SET.zoom || 1;
    cv.width = SCREEN[0]; cv.height = SCREEN[1];
    cv.style.width = SCREEN[0] * zf + 'px';
    cv.style.height = SCREEN[1] * zf + 'px';
    cv.getContext('2d').drawImage(base, 0, 0);
    cv.classList.add('px');
    note.textContent = '';
  }
}

// ---------------------------------------------------------------- pictures

function tile(img, label, zf, R) {
  const c = canvas(img.width * zf, img.height * zf), x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  x.drawImage(img, 0, 0, c.width, c.height);
  if (SET.guides) {
    x.save();
    x.strokeStyle = '#5aa9ffa0'; x.lineWidth = 1;
    const by = -R.top * zf + 0.5;                    // the baseline
    x.beginPath(); x.moveTo(0, by); x.lineTo(c.width, by); x.stroke();
    x.strokeStyle = '#ffffff40'; x.setLineDash([2, 2]);
    x.strokeRect(0.5, 0.5, c.width - 1, c.height - 1);
    x.restore();
  }
  return h('div', {class: 'fdtile', title: label + '  ' + img.width + '×' + img.height},
    c, h('span', {class: 'fn'}, label), h('span', {}, img.width + '×' + img.height));
}

function renderTiles(R) {
  const box = $('#fdTiles');
  box.innerHTML = '';
  if (!R || !R.H) return;
  const zf = R.H <= 20 ? 4 : R.H <= 32 ? 3 : R.H <= 56 ? 2 : 1;
  const group = (title, items) => {
    box.append(h('h4', {}, title), h('div', {class: 'fdgrid'}, items.map(it => tile(it.img, it.label || it.file, zf, R))));
  };
  if (R.digits.length) group(t('fd.group.digits', 'images/' + baseName() + '/'), R.digits);
  if (R.singles.length) group(t('fd.group.words'), R.singles.map(it => ({img: it.img, label: it.file})));
  if (R.list.length) group(t('fd.group.list', 'images/' + listFolder() + '/'),
                           R.list.map(it => ({img: it.img, label: it.file + ' ' + it.word})));
}

// ---------------------------------------------------------------- the guide

function existing() {
  const res = ST.res || {images: [], lists: []};
  const have = new Set(res.images.map(i => i.path).concat(res.lists.map(l => l.path)));
  const want = [];
  if (+SET.count) want.push('images/' + baseName() + '/');
  if (ST.out) for (const it of ST.out.singles) want.push('images/' + it.file);
  if (words(SET.listWords).length) want.push('images/' + listFolder() + '/');
  return want.filter(p => have.has(p));
}

function notes(R, comp) {
  const N = [];
  const add = (lv, text) => N.push({lv: lv, text: text});
  if (!ST.font) { add('info', t('fd.start')); return N; }
  if (!R) return N;
  if (R.noDigits && R.digits.length) add('bad', t('fd.n.nodigits'));
  if (R.missing.length) add('bad', t('fd.n.missing', R.missing.join(' ')));
  if (!R.H) { add('info', t('fd.nothing')); return N; }
  if (!SET.fill && !(+SET.outline > 0)) add('warn', t('fd.n.nofill'));
  const use = SET.use;
  const dh = R.digitH;
  if (R.digits.length) {
    add('info', t('fd.n.sizes', R.digits.length, R.W, R.H) + '\n' +
        t('fd.n.real', dh, mm(dh), mm(1, 3), mm(SCREEN[1]), mm(SCREEN[0])));
    if (use === 'hm1' || use === 'hm2') {
      if (dh < OFF.timeMin10) add('bad', t('fd.n.time.bad', OFF.timeMin10));
      else if (dh < OFF.timeMin11) add('info', t('fd.n.time.info', OFF.timeMin11));
      else add('ok', t('fd.n.time.ok', OFF.timeTypical));
    } else if (use !== 'words') legibility(add, dh);
  }
  if (R.singles.length || R.list.length) {
    add('info', t('fd.n.words', R.wordH, mm(R.wordH)));
    if (!R.digits.length || use === 'words') legibility(add, R.wordH);
  }
  if (R.digits.length) {
    if (use === 'hm1') {
      const colon = R.singles.find(it => it.word === ':');
      const need = 4 * R.W + (colon ? colon.img.width : 0);
      const what = colon ? t('fd.n.4dc') : t('fd.n.4d');
      const hmax = Math.floor(dh * SCREEN[0] / need);
      if (need <= SCREEN[0]) add('ok', t('fd.n.hm1.ok', what, need, SCREEN[0] - need) + '\n' + t('fd.n.hm1.max', hmax));
      else add('bad', t('fd.n.hm1.bad', what, need, hmax));
      if (!colon) add('info', t('fd.n.nocolon'));
      if (R.W < OFF.oneLine[0] || R.W > OFF.oneLine[1]) add('info', t('fd.n.hm1.off', OFF.oneLine[0], OFF.oneLine[1], R.W));
    } else if (use === 'hm2') {
      const need = 2 * R.W;
      const hmax = Math.floor(dh * SCREEN[0] / need);
      if (need <= SCREEN[0]) add('ok', t('fd.n.hm2.ok', need, 2 * R.H + (comp ? comp.gap : 0)));
      else add('bad', t('fd.n.hm2.bad', need, hmax));
      if (R.W < OFF.twoLines[0] || R.W > OFF.twoLines[1]) add('info', t('fd.n.hm2.off', OFF.twoLines[0], OFF.twoLines[1], R.W));
    } else if (use === 'data') {
      const fit = Math.floor(SCREEN[0] / R.W);
      add(5 * R.W > SCREEN[0] ? 'warn' : 'info', t('fd.n.data.fit', fit, 5 * R.W));
    }
  }
  if (R.list.length) {
    add('info', t('fd.n.list', 'images/' + listFolder() + '/', R.list.length, R.WC, R.H));
    if (R.list.length === 7) add('info', t('fd.n.weekdays7'));
  }
  if (comp) {
    const timeUse = R.digits.length && (use === 'hm1' || use === 'hm2');     // the notes above say it
    if (comp.width > SCREEN[0] && !timeUse) add('bad', t('fd.n.sample.bad', comp.width));
    else if (!timeUse) add('info', t('fd.n.sample.w', comp.width));
    if (comp.overflow) add('warn', t('fd.n.outside', comp.overflow));
    if (comp.unknown.length) add('info', t('fd.n.sampleunk', comp.unknown.join(' ')));
  }
  if (R.Hdigits && R.H > R.Hdigits && (R.singles.length || R.list.length)) add('info', t('fd.n.accent', R.H, R.Hdigits));
  if (R.digits.length && SET.fill && R.stem > 0 && R.stem < 1.6) add('warn', t('fd.n.thin', num(R.stem, 1)));
  if (!SET.fill && (+SET.outline || 1) < 1.5) add('warn', t('fd.n.thinout', num(Math.max(1, +SET.outline || 0), 1)));
  const visible = SET.fill ? SET.color : SET.outlineColor;
  const ratio = (luminance(visible) + 0.05) / 0.05;
  if (ratio < 3) add('bad', t('fd.n.contrast.bad', num(ratio, 1)));
  else if (ratio < 4.5) add('warn', t('fd.n.contrast.warn', num(ratio, 1)));
  if (R.many) add('info', t('fd.n.colors', R.many));
  else add('ok', t('fd.n.colors.ok'));
  if (R.spacingLimited) add('info', t('fd.n.spacing'));
  if (!fontNames().license) add('warn', t('fd.license.none'));
  const ex = existing();
  if (ex.length) add('info', t('fd.n.exists', ex.join(', ')));
  const rank = {bad: 0, warn: 1};
  return N.map((n, i) => [n, i]).sort((a, b) => ((rank[a[0].lv] ?? 2) - (rank[b[0].lv] ?? 2)) || a[1] - b[1]).map(x => x[0]);
}

// height of digits or words for the other data, against the official faces
function legibility(add, px) {
  if (px < OFF.dataMin) add('bad', t('fd.n.data.bad', OFF.dataMin));
  else if (px < OFF.dataMin11) add('warn', t('fd.n.data.warn', OFF.dataMin11));
  else if (px < OFF.dataTyp10) add('info', t('fd.n.data.info', OFF.dataP10));
  else add('ok', t('fd.n.data.ok', OFF.dataTyp10, OFF.dataTyp11));
}

const ICON = {ok: '✓', info: 'i', warn: '!', bad: '✕'};

function renderNotes(N) {
  const box = $('#fdNotes');
  box.innerHTML = '';
  for (const n of N) box.append(h('div', {class: 'fdn lv-' + n.lv}, h('i', {}, ICON[n.lv]), h('span', {}, n.text)));
}

// ---------------------------------------------------------------- the panels

function refreshHeader() {
  const p = ST.project;
  $('#fdProj').textContent = p ? t('fd.project', p.replace(/[\\/]+$/, '').split(/[\\/]/).pop()) : t('fd.noproject');
  $('#fdProj').title = p || '';
}

function refreshRecent() {
  const sel = $('#fdRecent');
  sel.innerHTML = '';
  sel.append(h('option', {value: ''}, t('fd.recent')));
  for (const p of ST.recent) sel.append(h('option', {value: p, title: p}, p.split(/[\\/]/).pop()));
  sel.value = '';
}

function refreshFont() {
  const box = $('#fdFontInfo');
  box.innerHTML = '';
  const ax = $('#fdAxes');
  ax.innerHTML = '';
  ST.syncStyle = null;
  if (!ST.font) { box.append(h('div', {class: 'nota'}, t('fd.nofont'))); return; }
  const n = fontNames();
  const lic = n.license;
  const free = /open font licen[cs]e|scripts\.sil\.org\/ofl|openfontlicense|apache licen[cs]e|ubuntu font licen[cs]e|gnu general public|bitstream vera|creative commons|public domain/i.test(lic + ' ' + n.url);
  box.append(h('div', {class: 'fdinfo'},
    h('div', {}, h('b', {}, n.family), ' ', n.style, n.version ? h('span', {class: 'dim'}, '  ' + n.version) : null),
    h('div', {class: 'dim', title: ST.font.path || ST.font.name}, ST.font.name),
    lic ? h('div', {class: 'lic' + (free ? ' free' : ''), title: lic}, (free ? '✓ ' : '') + t('fd.license') + ': ' +
          (lic.length > 200 ? lic.slice(0, 200) + '…' : lic)) : h('div', {class: 'lic none'}, t('fd.license.none')),
    n.url ? h('div', {class: 'lic'}, n.url) : null,
    n.copyright ? h('div', {class: 'lic'}, n.copyright.length > 160 ? n.copyright.slice(0, 160) + '…' : n.copyright) : null));
  const axes = settableAxes();
  if (!axes.length) return;
  const inst = ST.font.info.instances;
  const names = ST.font.info.names;
  if (inst.length) {
    const sel = h('select', {});
    sel.append(h('option', {value: ''}, t('fd.instance.custom')));
    inst.forEach((it, i) => sel.append(h('option', {value: i}, names[it.nameId] || ('#' + (i + 1)))));
    // the named style with these weight and width (the other axes cannot be set)
    ST.syncStyle = () => {
      const cur = inst.findIndex(it => axes.every(a => Math.abs((it.coords[a.tag] ?? a.def) - axisValue(a)) < 0.01));
      sel.value = cur >= 0 ? String(cur) : '';
    };
    ST.syncStyle();
    sel.onchange = () => {
      if (sel.value === '') return;
      const it = inst[+sel.value];
      for (const a of axes) SET.axes[a.tag] = it.coords[a.tag] ?? a.def;
      refreshFont(); schedule();
    };
    ax.append(h('div', {class: 'row'}, h('label', {}, t('fd.instance')), sel));
  }
  for (const a of axes) {
    const v = axisValue(a);
    const step = a.max - a.min > 20 ? 1 : 0.1;
    const rng = h('input', {type: 'range', min: a.min, max: a.max, step: step, value: v, style: 'flex:1;min-width:0'});
    const box2 = h('input', {type: 'number', min: a.min, max: a.max, step: step, value: Math.round(v * 10) / 10});
    const set = val => {
      SET.axes[a.tag] = Math.max(a.min, Math.min(a.max, +val));
      rng.value = SET.axes[a.tag]; box2.value = Math.round(SET.axes[a.tag] * 10) / 10;
      if (ST.syncStyle) ST.syncStyle();
      schedule();
    };
    rng.oninput = () => set(rng.value);
    box2.onchange = () => set(box2.value);
    ax.append(h('div', {class: 'row', title: a.tag + ' ' + num(a.min) + '–' + num(a.max)},
      h('label', {}, t(a.tag === 'wght' ? 'fd.axis.wght' : 'fd.axis.wdth')), h('div', {class: 'pair'}, rng, box2)));
  }
  const other = ST.font.info.axes.filter(a => !axes.includes(a)).map(a => a.tag);
  if (other.length) ax.append(h('div', {class: 'nota'}, t('fd.axes.other', other.join(', '))));
}

const FIELDS = [
  ['#fdHeight', 'height', 'num', 6, 300], ['#fdColor', 'color'], ['#fdFill', 'fill', 'bool'],
  ['#fdOutline', 'outline', 'num', 0, 12], ['#fdOutlineColor', 'outlineColor'],
  ['#fdGlow', 'glow', 'num', 0, 30], ['#fdGlowColor', 'glowColor'], ['#fdGlowPct', 'glowPct', 'num', 0, 300],
  ['#fdSpacing', 'spacing', 'num', -30, 60], ['#fdDecimal', 'decimal'], ['#fdCount', 'count', 'num', 0, 12],
  ['#fdName', 'name'], ['#fdWords', 'words'], ['#fdWordsPct', 'wordsPct', 'num', 20, 200],
  ['#fdListName', 'listName'], ['#fdListWords', 'listWords'], ['#fdListAlign', 'listAlign'],
  ['#fdUse', 'use'], ['#fdSample', 'sample'], ['#fdZoom', 'zoom'], ['#fdGuides', 'guides', 'bool'],
];

function writeUI() {
  for (const [sel, key, kind] of FIELDS) {
    const e = $(sel);
    if (kind === 'bool') e.checked = !!SET[key];
    else e.value = SET[key] === null || SET[key] === undefined ? '' : SET[key];
  }
}

function readUI() {
  for (const [sel, key, kind, lo, hi] of FIELDS) {
    const e = $(sel);
    if (kind === 'bool') SET[key] = e.checked;
    else if (kind === 'num') {
      if (e.value === '' || isNaN(+e.value)) continue;        // still being written
      SET[key] = Math.max(lo, Math.min(hi, +e.value));
    } else SET[key] = e.value;
  }
}

function refreshState(R, comp) {
  $('#fdName').placeholder = ST.font ? autoName() : '';
  $('#fdSize').textContent = R && R.px ? t('fd.size', num(R.px, 1)) : '';
  $('#fdSample').placeholder = R && R.H ? sampleFor(SET.use, R) : '';
  const pos = $('#fdPos');
  if (comp) {
    pos.max = comp.maxY; pos.value = comp.y0; pos.disabled = false;
    $('#fdPosVal').textContent = 'y ' + comp.y0;
  } else { pos.disabled = true; $('#fdPosVal').textContent = ''; }
  $('#fdCreate').disabled = !ST.project || !R || !R.H;
  $('#fdCreate').title = !ST.project ? t('fd.noproject') : '';
}

// ---------------------------------------------------------------- running

let pending = 0;
function schedule() {
  clearTimeout(pending);
  pending = setTimeout(() => run().catch(fail), 60);
}

async function run() {
  const token = ++ST.run;
  readUI();
  saveSettings();
  let R = null, comp = null;
  if (ST.font) {
    R = await build();
    if (token !== ST.run) return;                     // a newer run started meanwhile
    comp = R.H ? compose(R) : null;
  }
  ST.out = R; ST.comp = comp;
  renderTiles(R);
  drawPill(comp);
  renderNotes(notes(R, comp));
  refreshState(R, comp);
}

function setFont(f) {
  f.info = parseFont(f.buf);
  f.id = ++ST.fontCount;
  if ((f.path || f.name) !== SET.axesFont) { SET.axes = {}; SET.axesFont = f.path || f.name; }
  ST.font = f;
  refreshFont();
  const n = fontNames();
  status(t('fd.loaded', n.family + (n.style ? ' ' + n.style : '')), 'ok');
  schedule();
}

function bufFromB64(b64) {
  const s = atob(b64);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u.buffer;
}

async function loadFontPath(p) {
  const r = await api('/api/font', {path: p});
  ST.recent = r.fonts || ST.recent;
  refreshRecent();
  setFont({path: r.path, name: r.name, buf: bufFromB64(r.b64)});
}

async function loadFontFile(file) {
  if (!/\.(ttf|otf)$/i.test(file.name)) throw new Error(t('srv.fontext'));
  setFont({path: null, name: file.name, buf: await file.arrayBuffer()});
}

async function chooseFont() {
  let r;
  try {
    r = await api('/api/choose', {kind: 'file', title: t('fd.choose.title'),
                                  types: [[t('fd.fonttypes'), '*.ttf *.otf'], ['*', '*.*']]});
  } catch (e) {                                       // no tkinter: the window of the browser
    $('#fdFile').click();
    return;
  }
  if (r.path) await loadFontPath(r.path);
}

async function create() {
  const R = ST.out;
  if (!ST.project) return toast(t('fd.noproject'));
  if (!R || !R.H) return toast(t('fd.nothing'));
  if (R.missing.length && !confirm(t('fd.missing.confirm', R.missing.join(' ')))) return;
  const files = {}, lists = [];
  const b64 = c => c.toDataURL('image/png').split(',')[1];
  if (R.digits.length) {
    const d = 'images/' + baseName() + '/';
    lists.push(d);
    for (const it of R.digits) files[d + it.file] = b64(it.img);
  }
  for (const it of R.singles) files['images/' + it.file] = b64(it.img);
  if (R.list.length) {
    const d = 'images/' + listFolder() + '/';
    lists.push(d);
    for (const it of R.list) files[d + it.file] = b64(it.img);
  }
  let r = await api('/api/font-images', {path: ST.project, files: files, lists: lists, replace: false});
  if (r.conflicts) {
    if (!confirm(t('fd.replace', r.conflicts.join('\n')))) return;
    r = await api('/api/font-images', {path: ST.project, files: files, lists: lists, replace: true});
  }
  ST.res = r.resources;
  const msg = t('fd.done', r.written, ST.project.replace(/[\\/]+$/, '').split(/[\\/]/).pop());
  status(msg, 'ok');
  toast(msg);
  try { new BroadcastChannel('pills-maker').postMessage({type: 'images', path: ST.project}); } catch (e) { /* old browser */ }
  schedule();
}

function calibDialog() {
  const dpr = window.devicePixelRatio || 1;
  const cur = calib();
  let len = cur ? cur * 50 / dpr : 50 * 96 / 25.4;   // px of the page for 50 mm
  const bar = h('div', {class: 'fdcal'});
  const lab = h('span', {class: 'dim'});
  const rng = h('input', {type: 'range', min: 80, max: 900, step: 0.5, style: 'flex:1'});
  const upd = () => { bar.style.width = len + 'px'; lab.textContent = t('fd.calib.len', num(len, 1)); rng.value = len; };
  rng.oninput = () => { len = +rng.value; upd(); };
  const step = d => () => { len = Math.max(80, Math.min(900, len + d)); upd(); };
  dialog(h('h2', {}, t('fd.calib.title')),
    h('div', {class: 'nota'}, t('fd.calib.text')), bar,
    h('div', {class: 'line'}, rng, h('button', {onclick: step(-0.5)}, '−'), h('button', {onclick: step(0.5)}, '+'), lab),
    h('div', {class: 'end'},
      h('button', {onclick: () => { try { localStorage.removeItem(CALIB); } catch (e) { /* */ } closeDialog(); schedule(); }}, t('fd.calib.reset')),
      h('button', {onclick: closeDialog}, t('dlg.cancel')),
      h('button', {class: 'primary', onclick: () => {
        try { localStorage.setItem(CALIB, JSON.stringify({dpmm: len * dpr / 50})); } catch (e) { /* */ }
        closeDialog();
        SET.zoom = 'real'; $('#fdZoom').value = 'real';
        schedule();
      }}, t('fd.calib.save'))));
  upd();
}

function bind() {
  for (const [sel, key] of FIELDS) {
    const e = $(sel);
    e.addEventListener(e.tagName === 'SELECT' || e.type === 'checkbox' ? 'change' : 'input', () => {
      if (key === 'use') { SET.sample = ''; $('#fdSample').value = ''; SET.posY = null; }
      schedule();
    });
  }
  $('#fdPos').addEventListener('input', e => { SET.posY = +e.target.value; schedule(); });
  $('#fdWeekdays').onclick = () => {
    $('#fdListWords').value = t('fd.weekdays.fill');
    if (!$('#fdListName').value) $('#fdListName').value = t('fd.listname.ph');
    $('#fdUse').value = 'words'; SET.sample = ''; $('#fdSample').value = ''; SET.posY = null;
    schedule();
  };
  $('#fdChoose').onclick = () => chooseFont().catch(fail);
  $('#fdRecent').onchange = e => { if (e.target.value) loadFontPath(e.target.value).catch(fail); };
  $('#fdFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadFontFile(f).catch(fail); };
  $('#fdCreate').onclick = () => create().catch(fail);
  $('#fdCalib').onclick = calibDialog;
  $('#fdHelp').onclick = () => window.open(I18N.code === 'it' ? '/manual/manuale.md#10-cifre-da-un-carattere'
                                                              : '/manual/manual.md#10-digits-from-a-font', 'pills-manual');
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDialog(); });
  document.addEventListener('dragover', e => {
    if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); document.body.classList.add('drop'); }
  });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
  document.addEventListener('drop', e => {
    e.preventDefault();
    document.body.classList.remove('drop');
    const f = e.dataTransfer.files[0];
    if (f) loadFontFile(f).catch(fail);
  });
  // the real size follows the zoom of the browser (devicePixelRatio changes)
  window.addEventListener('resize', () => { if (SET.zoom === 'real') schedule(); });
}

async function main() {
  const st = await api('/api/state');
  const want = st.lang || ((navigator.language || 'en').slice(0, 2) === 'it' ? 'it' : 'en');
  await loadLang(st.languages.some(l => l[0] === want) ? want : 'en');
  document.title = t('fd.title') + ' — Pills Maker';
  ST.recent = st.fonts || [];
  ST.project = new URLSearchParams(location.search).get('p') || null;
  if (ST.project) {
    try { ST.res = await api('/api/resources', {path: ST.project}); } catch (e) { ST.res = null; }
  }
  writeUI();
  bind();
  refreshHeader();
  refreshRecent();
  refreshFont();
  if (ST.recent.length) {
    try { await loadFontPath(ST.recent[0]); return; } catch (e) { /* moved or deleted: choose another one */ }
  }
  schedule();
}

main().catch(fail);
