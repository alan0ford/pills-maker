'use strict';
// The project model on the page side: catalogues, element types, helpers.
// The format of project.json is described in pills/project.py.

const SCREEN = [212, 520];
const PILL_RADIUS = 106;          // the Band 10/11 screen is a pill: ends of radius 106

const CAT = {data: [], dataById: {}, apps: {jumps: [], slot: [], row: []}};

async function loadCatalogs() {
  const d = await (await fetch('/catalog/data.json')).json();
  CAT.data = d.data;
  CAT.dataById = {};
  for (const x of d.data) CAT.dataById[x.id] = x;
  CAT.apps = await (await fetch('/catalog/apps.json')).json();
}

// fields shown in the properties panel, by element type
//   kinds: int num text bool img img? list data align unitrule thresholds point jump caps range
const TYPES = {
  image:      {fields: [['image', 'img']], defaults: {}},
  animation:  {fields: [['frames', 'list'], ['interval', 'int'], ['repeat', 'int']],
               defaults: {interval: 100, repeat: 0}},
  number:     {fields: [['data', 'data'], ['images', 'list'], ['digits', 'int'], ['align', 'align'],
                        ['zeros', 'bool'], ['spacing', 'int'], ['angle', 'num'], ['unit', 'img?'],
                        ['unit_rule', 'unitrule']],
               defaults: {data: 'hour', digits: 2, align: 'center', zeros: true, spacing: 0}},
  image_list: {fields: [['data', 'data'], ['images', 'list'], ['thresholds', 'thresholds']],
               defaults: {data: 'weather', thresholds: [0]}},
  hand:       {fields: [['data', 'data'], ['image', 'img'], ['gauge', 'gauge']],
               defaults: {data: 'second', pivot: [0, 0], turn_value: 60, turn_angle: 360}},
  arc:        {fields: [['data', 'data'], ['texture', 'img'], ['background', 'img?'], ['range', 'range'],
                        ['center', 'point'], ['radius', 'int'], ['start', 'num'], ['span', 'num'],
                        ['width', 'int'], ['flags', 'caps']],
               defaults: {data: 'battery', min: 0, max: 100, center: [106, 106], radius: 90, start: -110,
                          span: 220, width: 10, flags: 1}},
  bar:        {fields: [['data', 'data'], ['texture', 'img'], ['background', 'img?'], ['range', 'range'],
                        ['from', 'point'], ['to', 'point'], ['width', 'int'], ['flags', 'caps']],
               defaults: {data: 'battery', min: 0, max: 100, from: [10, 10], to: [110, 10], width: 10, flags: 1}},
  jump:       {fields: [['code', 'jump'], ['image', 'img'], ['image2', 'img?']], defaults: {name: '', code: ''}},
  row:        {fields: [], defaults: {name: 'row', app: 0x5000, w: 0, h: 0, flags: 0x120, children: []}},
  slot:       {fields: [], defaults: {}},
  system_widget: {fields: [], defaults: {hex: '00003000920c000000000000'}},
  raw:        {fields: [], defaults: {}},
  image_list_static: {fields: [['images', 'list']], defaults: {}},
};
// types that can be added from the + menu
const ADDABLE = ['image', 'number', 'image_list', 'hand', 'arc', 'bar', 'animation', 'jump', 'row',
                 'slot', 'system_widget'];
// types that can stay inside a row
const ROW_CHILD = ['number', 'image_list', 'image', 'row'];

const ALIGNS = ['left', 'center', 'right'];

function clone(o) { return JSON.parse(JSON.stringify(o)); }

function baseName(rel) {
  if (!rel) return '';
  return rel.replace(/\/$/, '').split('/').pop().replace(/\.png$/i, '');
}

function dataLabel(id) {
  if (!id) return '';
  const d = CAT.dataById[id];
  if (!d) return id;
  return loc(d.name);
}

function dataStatus(id) {
  if (!id) return null;
  if (id.startsWith('#')) return 'unknown';
  const d = CAT.dataById[id];
  return d ? d.status : 'unknown';
}

// --- numbers in the band's own font (MiSans) ------------------------------------
// "band_font" in a number element: the band writes the number with the font of
// its menus, no pictures (see pills/project.py). Size 18 as the official Band 10
// faces (the editor does not change it); the line of text is 4/3 of the size
// high, its baseline one size below its top (wrist, 09/12/2026, TXT4-TXT5).
const BAND_SIZE = 18;
// data with decimals: their format with the band font has not been tried yet
const BAND_DECIMAL = ['distance', 'sleep_duration'];
// what is written after the number when the band font is turned on (it can be changed)
const BAND_AFTER = {battery: '%', steps_pct: '%', calories_pct: '%', active_pct: '%', stand_pct: '%',
                    sleep_pct: '%', humidity: '%', spo2: '%', heart_rate: ' bpm', calories: ' kcal',
                    active_minutes: ' min', temperature: '°', temp_min: '°', temp_max: '°',
                    temperature_f: '°', temp_min_f: '°', temp_max_f: '°', pressure: ' hPa'};

function bandFont(el) {
  return el && el.type === 'number' && el.band_font && typeof el.band_font === 'object' ? el.band_font : null;
}
function bandSize(bf) { return bf.size || BAND_SIZE; }
function bandLine(bf) { return Math.round(bandSize(bf) * 4 / 3); }
function bandArc(el) { const bf = bandFont(el); return bf && bf.arc ? bf.arc : null; }

// a short description of an element, for the list
function describe(el) {
  switch (el.type) {
    case 'image': case 'jump': return baseName(el.image) + (el.type === 'jump' ? ' → ' + jumpLabel(el.code) : '');
    case 'animation': return baseName(el.frames);
    case 'number': return dataLabel(el.data) + (bandFont(el) ? ' · Aa' : '');
    case 'image_list': case 'hand': case 'arc': case 'bar': return dataLabel(el.data);
    case 'row': return el.name || '';
    case 'slot': return slotTag(face(), el.slot);
    case 'image_list_static': return baseName(el.images);
    case 'raw': return el.section;
  }
  return '';
}

function slotName(n) { return String.fromCharCode(65 + (n || 0)); }

// A complication of the AOD repeats one of the face ("follows": its number there): the
// band shows in the AOD the choice picked for the face (wrist, Band 11, 29/12/2026).
// Its choices hold only the elements: names, order and touch are those of the face.
function followed(f, n) {
  const s = f && f.aod ? (f.slots || [])[n] : null;
  return s && Number.isInteger(s.follows) ? s.follows : null;
}

// the number a complication is known by: in the AOD the one of the face it repeats
function slotKey(f, n) { const k = followed(f, n); return k === null ? n : k; }

function slotTag(f, n) { return slotName(slotKey(f, n)); }

function normalFaces() { return S.proj.faces.filter(f => !f.aod); }

// the names of choice k of complication n (in the AOD: those written on the face)
function choiceLabel(f, n, k) {
  const src = followed(f, n) === null ? f : normalFaces()[0];
  const slot = src && (src.slots || [])[slotKey(f, n)];
  const ch = slot && slot.choices[k];
  return ch ? ch.label : null;
}

// the complications of the AOD that repeat complication n of face f
function followers(f, n) {
  const normal = normalFaces();
  if (f.aod || normal.length !== 1) return [];
  return S.proj.faces.filter(x => x.aod).flatMap(x => (x.slots || []).filter(s => s.follows === n));
}

// complication n leaves the face: its copies in the AOD go too, the others are renumbered
function dropFollowers(f, n) {
  if (f.aod || normalFaces().length !== 1) return;
  for (const a of S.proj.faces.filter(x => x.aod && x.slots)) {
    for (let i = a.slots.length - 1; i >= 0; i--) if (a.slots[i].follows === n) removeSlot(a, i);
    for (const s of a.slots || []) if (s.follows > n) s.follows--;
  }
}

function removeSlot(f, n) {
  f.slots.splice(n, 1);
  f.elements = f.elements.filter(e => !(e.type === 'slot' && e.slot === n));
  for (const e of f.elements) if (e.type === 'slot' && e.slot > n) e.slot--;
  if (!f.slots.length) delete f.slots;
}

function jumpLabel(code) {
  const j = CAT.apps.jumps.find(x => x.code.toLowerCase() === (code || '').toLowerCase());
  return j ? loc(j.label) : (code || '');
}

function hex4(n) { return (n >>> 0).toString(16).toUpperCase().padStart(4, '0'); }

// every data id an element tree uses (for the values panel)
function dataUsed(elements, out) {
  out = out || new Set();
  for (const el of elements || []) {
    for (const k of ['data', 'min_data', 'max_data']) if (el[k]) out.add(el[k]);
    if (el.children) dataUsed(el.children, out);
  }
  return out;
}

// every picture path an element tree uses
function picturesUsed(elements, out) {
  out = out || new Set();
  for (const el of elements || []) {
    for (const k of ['image', 'image2', 'unit', 'texture', 'background', 'indicator', 'images', 'frames'])
      if (el[k]) out.add(el[k]);
    if (el.children) picturesUsed(el.children, out);
  }
  return out;
}

function facePictures(face) {
  const s = picturesUsed(face.elements);
  if (face.preview) s.add(face.preview);
  for (const slot of face.slots || []) for (const ch of slot.choices) {
    picturesUsed(ch.elements, s);
    if (ch.preview) s.add(ch.preview);
    if (ch.frame) s.add(ch.frame);
  }
  if (face.verbatim) for (const k of ['images', 'lists']) for (const r of face.verbatim[k] || []) s.add(r[2]);
  return s;
}

// row flags (see docs/bin-format.md): bit 0 column, bit 2 centred in width,
// bits 4-6 vertical alignment (2 = centre), bit 8 (seems) content centred
// across the row,
// bits 11-19 gap between children, bit 20 its sign
function rowFlags(f) {
  const mag = (f >>> 11) & 0x1FF;
  return {column: !!(f & 1), hcenter: !!(f & 4), valign: (f >>> 4) & 7, content: !!(f & 0x100),
          gap: (f & 0x100000) ? -mag : mag, rest: f & ~(1 | 4 | 0x70 | 0x100 | (0x3FF << 11))};
}

function makeRowFlags(o) {
  let f = o.rest || 0;
  if (o.column) f |= 1;
  if (o.hcenter) f |= 4;
  f |= (o.valign & 7) << 4;
  if (o.content) f |= 0x100;
  const g = Math.max(-511, Math.min(511, Math.round(o.gap || 0)));
  f |= (Math.abs(g) & 0x1FF) << 11;
  if (g < 0) f |= 0x100000;
  return f >>> 0;
}

// suggested digits and leading zeros for a data source: time and date with
// two digits and zeros ("09"), the others as many digits as their maximum
const ZERO_PADDED = ['hour', 'minute', 'second', 'day', 'month', 'sunrise_hour', 'sunrise_minute',
                     'sunset_hour', 'sunset_minute', 'alarm_hour', 'alarm_minute'];
function suggestDigits(id) {
  const d = CAT.dataById[id];
  if (!d || !d.sim) return null;
  if (/_low$|_high$/.test(id)) return {digits: 1, zeros: true};
  if (ZERO_PADDED.includes(id)) return {digits: 2, zeros: true};
  return {digits: Math.max(1, String(Math.abs(d.sim.max)).length), zeros: false};
}


// --- hand on a graduated scale -------------------------------------------------
// The band has no start angle: with the data at 0 the hand points as its picture
// is drawn; value v turns it by v * turn_angle / turn_value degrees (v taken
// modulo turn_value; turn_value is one byte, max 255). The start angle is given
// by "rotate": the compiler turns the picture by that many degrees.
// Angles: 0 = 12 o'clock, positive clockwise.

function normDeg(a) { a = ((a % 360) + 360) % 360; return Math.round((a > 180 ? a - 360 : a) * 10) / 10; }

// "from value a to value b the hand covers g degrees" -> turn_value, turn_angle
function handTurn(a, b, g) {
  const ratio = g / (b - a);                       // degrees per unit
  if (!isFinite(ratio) || ratio === 0) return null;
  // as large as possible (the hand restarts only after turn_value), at most 255,
  // and if possible no more than one full turn
  let tv = Math.min(255, Math.max(Math.ceil(Math.max(a, b)), Math.floor(360 / Math.abs(ratio))));
  tv = Math.max(1, Math.min(255, tv, Math.floor(6553 / Math.abs(ratio))));
  return {turn_value: tv, turn_angle: Math.round(ratio * tv * 10) / 10};
}

// where the hand points in its own picture: the opaque pixel farthest from the pivot
const _drawnCache = {};
function drawnAngle(el) {
  const p = typeof pic === 'function' ? pic(el.image) : null;
  if (!p || !p.width) return typeof el.drawn === 'number' ? el.drawn : null;
  const key = p.src + '|' + (el.pivot || [0, 0]).join(',');
  if (!(key in _drawnCache)) _drawnCache[key] = measureDrawn(p, el.pivot);
  const m = _drawnCache[key];
  // the user's angle wins over the measure when they differ by less than a degree
  // (the tip of a drawn hand is only a pixel); it is forgotten if the picture changes
  if (typeof el.drawn === 'number' && (m === null || Math.abs(normDeg(el.drawn - m)) < 1)) return el.drawn;
  return m;
}

function measureDrawn(p, pivot) {
  const c = document.createElement('canvas'); c.width = p.width; c.height = p.height;
  const x = c.getContext('2d'); x.drawImage(p, 0, 0);
  let d;
  try { d = x.getImageData(0, 0, p.width, p.height).data; } catch (e) { return null; }
  const [px, py] = pivot || [0, 0];
  let best = -1, bx = 0, by = 0;
  for (let y = 0; y < p.height; y++) for (let i = 0; i < p.width; i++) {
    if (d[(y * p.width + i) * 4 + 3] < 128) continue;
    const r = (i + .5 - px) ** 2 + (y + .5 - py) ** 2;
    if (r > best) { best = r; bx = i + .5; by = y + .5; }
  }
  return best > 0 ? normDeg(Math.atan2(bx - px, -(by - py)) * 180 / Math.PI) : null;
}

// the scale as the user thinks of it
function handScale(el) {
  const tv = el.turn_value || 60, ta = el.turn_angle ?? 360, ratio = ta / tv;
  const [a, b] = el.scale || [0, 100];
  const drawn = drawnAngle(el);
  const a0 = normDeg((drawn || 0) + (el.rotate || 0) + a * ratio);
  return {from: a, to: b, angFrom: a0, angTo: Math.round((a0 + (b - a) * ratio) * 10) / 10,
          tv: tv, ta: ta, drawn: drawn, rotate: el.rotate || 0};
}

// from value a at angle A to value b at angle B -> the numbers of the file and the turn of the picture
function handSet(el, a, b, A, B) {
  const r = handTurn(a, b, B - A);
  if (!r) return false;
  const ratio = r.turn_angle / r.turn_value;
  delete el.drawn;
  const want = normDeg(A - a * ratio);               // where the picture must point
  const rot = normDeg(want - (drawnAngle(el) || 0));
  el.scale = [a, b]; el.turn_value = r.turn_value; el.turn_angle = r.turn_angle;
  // less than a degree: no turn (it would only blur the picture), the picture is taken as pointing there
  if (Math.abs(rot) < 1) { delete el.rotate; if (rot) el.drawn = want; } else el.rotate = rot;
  return true;
}
