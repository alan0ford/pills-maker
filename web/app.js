'use strict';
// Pills Maker - the editor page. The document is project.json as it is
// (see pills/project.py); the server (pills/server.py) reads and writes it.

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

const S = {
  path: null, proj: null, res: {images: [], lists: []}, face: 0,
  ctx: null,                 // null = the face; {slot, choice} = elements of a complication choice
  sel: [], sub: [],          // selected indices in the current list; path inside a row
  choice: {}, undo: [], redo: [], dirty: false, values: {}, clock: false, live: true, full: false,
  zoom: 1, grid: 2, edges: true, guides: true, overlay: '', boxes: [], resSel: [], clip: null, version: '', previews: true,
  editing: false,
};

// ---------------------------------------------------------------- server

async function api(path, body) {
  const r = await fetch(path, {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Pills': '1'},
                               body: JSON.stringify(body || {})});
  const j = await r.json().catch(() => ({error: 'HTTP ' + r.status}));
  if (j.error) throw new Error(j.error);
  return j;
}

function log(msg, cls) {
  const pre = $('#log');
  pre.append(h('div', {class: cls || ''}, msg));
  pre.scrollTop = pre.scrollHeight;
}

function toast(msg, ms) {
  const e = $('#toast');
  e.textContent = msg; e.style.display = 'block';
  clearTimeout(toast.tm);
  toast.tm = setTimeout(() => { e.style.display = 'none'; }, ms || 2200);
}

function fail(e) {
  log('✕ ' + (e.message || e), 'bad');
  $('#foot').classList.add('logon');
  const msg = e.message || String(e);
  toast(msg, Math.max(4000, msg.length * 70));   // long messages stay long enough to be read
}

// ---------------------------------------------------------------- project helpers

function face() { return S.proj ? S.proj.faces[S.face] : null; }

function curList() {
  const f = face();
  if (!f) return [];
  if (S.ctx) {
    const slot = (f.slots || [])[S.ctx.slot];
    const ch = slot && slot.choices[S.ctx.choice];
    if (!ch) { S.ctx = null; return f.elements; }
    ch.elements = ch.elements || [];
    return ch.elements;
  }
  return f.elements;
}

function selected() { const l = curList(); return S.sel.map(i => l[i]).filter(Boolean); }

function snapshot() { return JSON.stringify({p: S.proj, f: S.face, c: S.ctx, s: S.sel}); }

function pushUndo() {
  S.undo.push(snapshot());
  if (S.undo.length > 200) S.undo.shift();
  S.redo = [];
  setDirty(true);
}

function restore(from, to) {
  if (!from.length) return;
  to.push(snapshot());
  const st = JSON.parse(from.pop());
  S.proj = st.p; S.face = st.f; S.ctx = st.c; S.sel = st.s || []; S.sub = [];
  setDirty(true);
  refreshAll();
}

function setDirty(v) { S.dirty = v; $('#dirty').textContent = v ? ' •' : ''; }

// one change of a value, with a single undo step per field edit
function change(fn, structural) {
  if (!S.editing) { pushUndo(); S.editing = true; }
  fn();
  setDirty(true);
  if (structural) markMoving();      // a new animation or seconds hand must move at once
  draw();
  if (structural) { S.editing = false; refreshHeader(); refreshList(); refreshProps(); }
}
document.addEventListener('focusin', () => { S.editing = false; });

// ---------------------------------------------------------------- drawing

function draw() {
  const cv = $('#canvas');
  const ctx = cv.getContext('2d');
  const f = face();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (!f) return;
  const opts = {editor: S.guides, live: S.live, full: S.full, outlineRows: S.guides};
  const boxes = drawFace(ctx, f, opts);
  if (S.ctx) {
    // the face dimmed, the choice on top
    ctx.fillStyle = '#00000080'; ctx.fillRect(0, 0, SCREEN[0], SCREEN[1]);
    S.boxes = curList().map(el => drawElement(ctx, el, el.x || 0, el.y || 0, Object.assign({face: f}, opts)));
  } else {
    S.boxes = boxes;
  }
  drawOverlay(ctx, S.overlay);
  if (S.edges) edgesOverlay(ctx);
  if (S.guides) drawSlotAnchors(ctx, f);   // after the edges: a start in the dark corner must show too
  if (S.snapLines) {
    ctx.save(); ctx.strokeStyle = '#ff5fd2'; ctx.lineWidth = 1;
    if (S.snapLines.x !== null) { ctx.beginPath(); ctx.moveTo(S.snapLines.x + .5, 0); ctx.lineTo(S.snapLines.x + .5, SCREEN[1]); ctx.stroke(); }
    if (S.snapLines.y !== null) { ctx.beginPath(); ctx.moveTo(0, S.snapLines.y + .5); ctx.lineTo(SCREEN[0], S.snapLines.y + .5); ctx.stroke(); }
    ctx.restore();
  }
  ctx.save();
  const list = curList();
  for (const i of S.sel) {
    const b = S.boxes[i];
    if (!b) continue;
    ctx.strokeStyle = '#5aa9ff'; ctx.lineWidth = 1;
    ctx.strokeRect(b[0] + .5, b[1] + .5, Math.max(1, b[2] - 1), Math.max(1, b[3] - 1));
    const el = list[i];
    if (el && el.x !== undefined) { ctx.fillStyle = '#5aa9ff'; ctx.fillRect(el.x - 2, el.y - 2, 4, 4); }
    if (el && el.type === 'arc' && el.center) {
      ctx.strokeStyle = '#ffb454';
      const cx = el.x + el.center[0], cy = el.y + el.center[1];
      ctx.beginPath(); ctx.moveTo(cx - 5, cy); ctx.lineTo(cx + 5, cy); ctx.moveTo(cx, cy - 5); ctx.lineTo(cx, cy + 5); ctx.stroke();
    }
    if (el && bandArc(el) && S.sel.length === 1) drawBandGuides(ctx, el);
    if (el && el.type === 'hand' && el.pivot) {
      // the hand at the start and at the end of its scale, see-through
      const p = pic(el.image), sc = handScale(el);
      const px = el.x + el.pivot[0], py = el.y + el.pivot[1];
      if (p && S.sel.length === 1) {
        for (const [v, al] of [[sc.from, 0.45], [sc.to, 0.45], [(sc.from + sc.to) / 2, 0.2]]) {
          ctx.save(); ctx.globalAlpha = al;
          ctx.translate(px, py); ctx.rotate(((v % sc.tv) / sc.tv * sc.ta + sc.rotate) * Math.PI / 180);
          ctx.drawImage(p, -el.pivot[0], -el.pivot[1]); ctx.restore();
        }
      }
      ctx.strokeStyle = '#ffb454'; ctx.beginPath();
      ctx.arc(px, py, 3, 0, 7); ctx.moveTo(px - 7, py); ctx.lineTo(px + 7, py); ctx.moveTo(px, py - 7); ctx.lineTo(px, py + 7); ctx.stroke();
    }
  }
  ctx.restore();
}

function setZoom() {
  const cv = $('#canvas');
  cv.style.width = SCREEN[0] * S.zoom + 'px';
  cv.style.height = SCREEN[1] * S.zoom + 'px';
}

// animation loop: redraws only when something moves
let lastTick = 0;
function tick(ts) {
  requestAnimationFrame(tick);
  if (!S.proj || !S.live || ts - lastTick < 100) return;
  lastTick = ts;
  const f = face();
  if (!f || drag) return;
  if (S.clock || f._moving) draw();
}

function markMoving() {
  for (const f of (S.proj ? S.proj.faces : [])) {
    Object.defineProperty(f, '_moving', {value: /"animation"|"second"/.test(JSON.stringify(f.elements)) ||
      JSON.stringify(f.slots || []).includes('"animation"'), enumerable: false, configurable: true, writable: true});
  }
}

// ---------------------------------------------------------------- header

function refreshHeader() {
  $('#title').textContent = S.proj ? (S.proj.name || '') : t('tb.noproject');
  const fb = $('#faces'); fb.innerHTML = '';
  const ss = $('#slotPick'); ss.innerHTML = '';
  if (!S.proj) return;
  let nStyle = 0;
  const many = S.proj.faces.filter(x => !x.aod).length > 1;
  S.proj.faces.forEach((f, i) => {
    let label;
    if (f.aod) label = t('face.aod');
    else { nStyle++; label = many ? (f.title || t('face.style', nStyle)) : t('face.normal'); }
    fb.append(h('button', {class: i === S.face ? 'on' : '', onclick: () => selectFace(i), title: f.title || ''}, label));
  });
  fb.append(h('button', {onclick: e => faceMenu(e), title: t('face.add')}, '+'));
  const f = face();
  (f.slots || []).forEach((slot, n) => {
    const sel = h('select', {title: t('slot.show'), onchange: e => { S.choice[slotKey(f, n)] = +e.target.value; draw(); refreshProps(); }});
    slot.choices.forEach((ch, k) => sel.append(h('option', {value: k}, slotTag(f, n) + (k + 1) + ' ' + loc(labelTexts(choiceLabel(f, n, k))))));
    sel.value = Math.min(S.choice[slotKey(f, n)] || 0, slot.choices.length - 1);
    ss.append(h('span', {class: 'dim'}, slotTag(f, n)), sel);
  });
}

function labelTexts(lab) {
  if (!lab) return {};
  const o = {};
  for (const [k, v] of Object.entries(lab)) if (!k.startsWith('_') && k !== 'bin') o[k] = v;
  return o;
}

function selectFace(i) {
  S.face = i; S.ctx = null; S.sel = []; S.sub = [];
  refreshAll();
}

function faceMenu(ev) {
  const items = [[t('face.addstyle'), addStyle]];
  if (!S.proj.faces.some(f => f.aod)) items.push([t('face.addaod'), addAod]);
  if (S.proj.faces.length > 1) items.push([t('face.delete'), deleteFace]);
  popup(ev, items);
}

function addStyle() {
  const f = face();
  if (f.aod) return toast(t('face.choosenormal'));
  pushUndo();
  const copy = clone(f);
  delete copy.preview;
  if (!f.title) f.title = t('face.style', 1);
  copy.title = t('face.style', S.proj.faces.filter(x => !x.aod).length + 1);
  S.proj.faces.splice(S.face + 1, 0, copy);
  markMoving();
  selectFace(S.face + 1);
}

function addAod() {
  pushUndo();
  S.proj.faces.push({aod: true, elements: []});
  markMoving();
  selectFace(S.proj.faces.length - 1);
}

function deleteFace() {
  if (!confirm(t('face.confirmdelete'))) return;
  pushUndo();
  S.proj.faces.splice(S.face, 1);
  selectFace(Math.max(0, S.face - 1));
}

function popup(ev, items) {
  closeMenu();
  const m = h('div', {class: 'menu', id: 'menu'});
  for (const [label, fn] of items) m.append(h('button', {onclick: () => { closeMenu(); fn(); }}, label));
  document.body.append(m);
  const r = ev.target.getBoundingClientRect();
  m.style.left = Math.min(r.left, innerWidth - 240) + 'px';
  m.style.top = Math.min(r.bottom + 2, innerHeight - m.offsetHeight - 8) + 'px';
  setTimeout(() => document.addEventListener('mousedown', closeMenuOutside), 0);
}
function closeMenuOutside(e) { if (!e.target.closest('#menu')) closeMenu(); }
function closeMenu() {
  const m = $('#menu'); if (m) m.remove();
  document.removeEventListener('mousedown', closeMenuOutside);
}

// ---------------------------------------------------------------- element list

function typeName(type) { return t('type.' + type); }

function refreshList() {
  const box = $('#elList'); box.innerHTML = '';
  const bar = $('#ctxBar'); bar.innerHTML = '';
  const f = face();
  if (!f) return;
  if (f.verbatim) {
    box.append(h('div', {class: 'nota', style: 'padding:8px'}, t('face.verbatim')));
    return;
  }
  const banner = $('#ctxBanner'); banner.innerHTML = ''; banner.style.display = 'none';
  if (S.ctx) {
    const tag = slotTag(f, S.ctx.slot), name = loc(labelTexts(choiceLabel(f, S.ctx.slot, S.ctx.choice)));
    const back = () => { S.ctx = null; S.sel = []; refreshAll(); };
    bar.append(t('ctx.choice', tag, S.ctx.choice + 1, name),
               h('button', {onclick: back}, t('ctx.back')));
    banner.append(h('span', {}, t('ctx.banner', tag + (S.ctx.choice + 1), name || t('slot.nolabel'))),
                  h('button', {onclick: back}, t('ctx.back')));
    banner.style.display = '';
  }
  const list = curList();
  // the top of the list is the element drawn last, as with layers
  for (let i = list.length - 1; i >= 0; i--) {
    const el = list[i];
    const touch = el.type === 'jump' || (el.type === 'row' && el.app && el.app !== 0x5000 && el.app !== 0x1000);
    const row = h('div', {class: 'el' + (S.sel.includes(i) ? ' sel' : '')},
      h('span', {class: 't'}, typeName(el.type)),
      h('span', {class: 'n'}, describe(el)),
      touch ? h('span', {class: 'k', title: t('el.touch')}, '↗') : null);
    row.addEventListener('mousedown', e => selectEl(i, e.shiftKey || e.ctrlKey));
    box.append(row);
    if (el.type === 'slot' && !S.ctx) {
      const slot = (f.slots || [])[el.slot];
      (slot ? slot.choices : []).forEach((ch, k) => {
        box.append(h('div', {class: 'el sub', onclick: () => enterChoice(el.slot, k)},
          h('span', {class: 't'}, '↳ ' + slotTag(f, el.slot) + (k + 1)),
          h('span', {class: 'n'}, loc(labelTexts(choiceLabel(f, el.slot, k))) || t('slot.nolabel'))));
      });
    }
  }
}

function selectEl(i, add) {
  if (add) {
    if (S.sel.includes(i)) S.sel = S.sel.filter(x => x !== i); else S.sel.push(i);
  } else if (!S.sel.includes(i) || S.sel.length > 1) {
    S.sel = [i];
  }
  S.sub = [];
  refreshList(); refreshProps(); draw();
}

function enterChoice(slot, k) {
  S.ctx = {slot: slot, choice: k}; S.choice[slotKey(face(), slot)] = k; S.sel = []; S.sub = [];
  refreshAll();
}

function addMenu(ev) {
  const f = face();
  if (!f || f.verbatim) return;
  const types = S.ctx ? ['image', 'number', 'image_list', 'hand', 'arc', 'bar', 'animation', 'row'] :
    ADDABLE.filter(ty => !f.aod || !['jump', 'slot', 'system_widget'].includes(ty));
  popup(ev, types.map(ty => [typeName(ty), () => addElement(ty)]).concat(S.ctx ? [] : followItems()));
}

// AOD: the complications of the face that it does not repeat yet, as [text, action]
function followItems() {
  const f = face(), normal = normalFaces();
  if (!f || !f.aod || f.verbatim || normal.length !== 1 || normal[0].verbatim) return [];
  return (normal[0].slots || []).map((_, n) => n)
    .filter(n => !(f.slots || []).some(s => s.follows === n))
    .map(n => [t('aod.addslot', slotName(n)), () => followSlot(n)]);
}

// the AOD repeats complication n of the face: same place, same choices with a copy of
// their elements, to be changed at will (other pictures, other positions)
function followSlot(n) {
  const f = face(), src = normalFaces()[0];
  const box = src.elements.find(e => e.type === 'slot' && e.slot === n);
  if (!box) return;
  pushUndo();
  f.slots = f.slots || [];
  f.slots.push({follows: n, choices: src.slots[n].choices.map(ch => ({elements: clone(ch.elements || [])}))});
  f.elements.push({x: box.x, y: box.y, type: 'slot', slot: f.slots.length - 1});
  S.sel = [f.elements.length - 1]; S.sub = [];
  setDirty(true);
  markMoving();
  refreshAll();
}

function addElement(type, at, extra) {
  const f = face();
  if (!f || f.verbatim) return;
  pushUndo();
  const el = Object.assign({x: 0, y: 0, type: type}, clone(TYPES[type].defaults), extra || {});
  if (at) { el.x = at[0]; el.y = at[1]; } else { el.x = 76; el.y = 230; }
  // a picture selected in the resources goes into the new element
  const pick = S.resSel[0];
  if (pick && !extra) {
    const isList = pick.endsWith('/');
    for (const [k, kind] of TYPES[type].fields) {
      if ((kind === 'img' && !isList) || (kind === 'list' && isList)) { el[k] = pick; break; }
    }
  }
  if (type === 'slot') {
    f.slots = f.slots || [];
    el.slot = f.slots.length;
    f.slots.push({choices: [{label: {en: 'Choice 1', it: 'Scelta 1'}, app: 4, elements: []}]});
  }
  if (type === 'system_widget') { el.x = 0; el.y = 309; }
  const list = curList();
  list.push(el);
  S.sel = [list.length - 1]; S.sub = [];
  markMoving();
  refreshAll();
}

function duplicate() {
  const list = curList();
  if (!S.sel.length) return;
  pushUndo();
  const news = [];
  for (const i of S.sel.slice().sort((a, b) => a - b)) {
    const c = clone(list[i]);
    if (c.type === 'slot') continue;
    c.x += 4; c.y += 4;
    list.push(c); news.push(list.length - 1);
  }
  S.sel = news;
  refreshAll();
}

function removeSel() {
  const list = curList();
  if (!S.sel.length) return;
  pushUndo();
  const f = face();
  for (const i of S.sel.slice().sort((a, b) => b - a)) {
    const el = list[i];
    list.splice(i, 1);
    if (el.type === 'slot' && !S.ctx && f.slots) {
      dropFollowers(f, el.slot);
      f.slots.splice(el.slot, 1);
      for (const e of f.elements) if (e.type === 'slot' && e.slot > el.slot) e.slot--;
      if (!f.slots.length) delete f.slots;
    }
  }
  S.sel = []; S.sub = [];
  refreshAll();
}

function moveLayer(d) {
  const list = curList();
  if (S.sel.length !== 1) return;
  const i = S.sel[0], j = i + d;
  if (j < 0 || j >= list.length) return;
  pushUndo();
  [list[i], list[j]] = [list[j], list[i]];
  S.sel = [j];
  refreshAll();
}

// ---------------------------------------------------------------- properties

function fieldRow(label, ...inputs) {
  return h('div', {class: 'row'}, h('label', {}, label),
           inputs.length > 1 ? h('div', {class: 'pair'}, ...inputs) : inputs[0]);
}

function numInput(obj, key, opts) {
  opts = opts || {};
  const get = () => opts.idx !== undefined ? (obj[key] || [0, 0])[opts.idx] : obj[key];
  const inp = h('input', {type: 'number', step: opts.step && opts.step < 1 ? 'any' : 1, value: get() ?? '',
                          max: key === 'turn_value' ? 255 : undefined, min: opts.min ?? (key === 'turn_value' ? 1 : undefined)});
  inp.addEventListener('input', () => {
    if (inp.value === '') return;
    const v = opts.step && opts.step < 1 ? parseFloat(inp.value) : parseInt(inp.value, 10);
    if (isNaN(v)) return;
    if (opts.min !== undefined && v < opts.min) return;
    change(() => {
      if (opts.idx !== undefined) { obj[key] = (obj[key] || [0, 0]).slice(); obj[key][opts.idx] = v; }
      else obj[key] = v;
    });
    if (opts.after) opts.after();
  });
  inp.addEventListener('wheel', e => {
    if (document.activeElement !== inp) return;
    e.preventDefault();
    const st = e.shiftKey && opts.step && opts.step < 1 ? 0.1 : 1;
    inp.value = Math.round(((parseFloat(inp.value) || 0) + (e.deltaY < 0 ? st : -st)) * 10) / 10;
    inp.dispatchEvent(new Event('input'));
  });
  return inp;
}

function textInput(obj, key, after) {
  const inp = h('input', {type: 'text', value: obj[key] ?? ''});
  inp.addEventListener('input', () => { change(() => { obj[key] = inp.value; }); if (after) after(); });
  return inp;
}

function checkInput(obj, key) {
  const inp = h('input', {type: 'checkbox'});
  inp.checked = !!obj[key];
  inp.addEventListener('change', () => change(() => { obj[key] = inp.checked; }));
  return inp;
}

function selectInput(obj, key, options, conv, structural) {
  const sel = h('select', {});
  for (const [v, label] of options) sel.append(h('option', {value: v}, label));
  const cur = obj[key] === undefined || obj[key] === null ? '' : String(obj[key]);
  if (cur !== '' && !options.some(o => String(o[0]) === cur)) sel.append(h('option', {value: cur}, cur));
  sel.value = cur;
  sel.addEventListener('change', () => change(() => {
    const v = conv ? conv(sel.value) : sel.value;
    if (v === '' || v === null) delete obj[key]; else obj[key] = v;
  }, structural));
  return sel;
}

function dataOptions(cur) {
  const opts = [];
  for (const st of ['verified', 'official', 'unverified']) {
    for (const d of CAT.data) {
      if (d.status === st) opts.push([d.id, loc(d.name) + (st === 'verified' ? '' : ' (' + t('status.' + st) + ')')]);
    }
  }
  if (cur && !CAT.dataById[cur]) opts.push([cur, cur + ' (' + t('status.unknown') + ')']);
  return opts;
}

// picker of a picture (kind 'img') or of a list ('list'); also a drop target
function picker(obj, key, kind, optional) {
  const rel = obj[key];
  const isList = kind === 'list';
  const box = h('div', {class: 'pick'});
  const show = isList ? frames(rel)[0] : rel;
  const missing = rel && (isList ? !frames(rel).length : !S.res.images.some(x => x.path === rel));
  box.append(h('div', {class: 'th'}, show ? h('img', {src: picUrl(show)}) : ''),
             h('span', {class: 'nm' + (missing ? ' miss' : '')},
               rel ? baseName(rel) + (isList ? ' (' + frames(rel).length + ')' : '') : t('pick.none')));
  if (S.resSel.length) {
    box.append(h('button', {title: t('pick.use'), onclick: () => {
      const r = S.resSel[0];
      if (r.endsWith('/') !== isList) return toast(t(isList ? 'pick.needlist' : 'pick.needimage'));
      change(() => { obj[key] = r; }, true);
    }}, '⇐'));
  }
  if (optional && rel) box.append(h('button', {title: t('pick.clear'), onclick: () => change(() => { delete obj[key]; }, true)}, '✕'));
  box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('drop'); });
  box.addEventListener('dragleave', () => box.classList.remove('drop'));
  box.addEventListener('drop', e => {
    e.preventDefault(); box.classList.remove('drop');
    const r = e.dataTransfer.getData('text/pills');
    if (!r) return;
    if (r.endsWith('/') !== isList) return toast(t(isList ? 'pick.needlist' : 'pick.needimage'));
    change(() => { obj[key] = r; }, true);
  });
  const wrap = h('div', {}, box);
  if (isList && rel) {
    const strip = h('div', {class: 'frames'});
    const roles = obj.type === 'number';
    frames(rel).forEach((f, i) => {
      const im = h('img', {src: picUrl(f), title: (roles ? digitRole(i) + ' · ' : i + ' · ') + baseName(f)});
      // for digits: under each picture what it is for (0-9, minus, decimal point), as the list of Maker 10
      strip.append(roles ? h('span', {class: 'fr' + (i > 11 ? ' bad' : '')}, im, h('b', {}, digitRole(i))) : im);
    });
    wrap.append(strip);
    const sz = listSizes(rel);
    if (sz.length > 1) wrap.append(h('div', {class: 'warn'}, t('pick.sizes', sz.join(', '))));
  }
  return wrap;
}

// one small box per picture: thumbnail with its "from value" next to it
function thresholdsInput(obj) {
  const fr = frames(obj.images);
  const n = fr.length;
  const thr = obj.thresholds || [];
  const grid = h('div', {class: 'thr-grid'});
  for (let i = 0; i < Math.max(n, thr.length); i++) {
    const inp = h('input', {type: 'text', inputmode: 'numeric', value: thr[i] !== undefined ? thr[i] : ''});
    inp.addEventListener('input', () => {
      if (inp.value.trim() === '' || isNaN(+inp.value)) return;
      change(() => {
        const a = (obj.thresholds || []).slice();
        while (a.length <= i) a.push(a.length ? a[a.length - 1] + 1 : 0);
        a[i] = +inp.value;
        obj.thresholds = a;
      });
    });
    const nm = i < n ? baseName(fr[i]) : '–';
    const cell = h('div', {class: 'thr' + (i >= n ? ' bad' : '')},
      i < n ? h('img', {src: picUrl(fr[i]), title: nm}) : h('span', {class: 'im'}, '–'),
      h('span', {class: 'fn', title: nm}, nm), inp);
    if (i >= thr.length) cell.classList.add('missing');
    grid.append(cell);
  }
  const wrap = h('div', {}, grid);
  if (n && n !== (obj.thresholds || []).length) wrap.append(h('div', {class: 'warn'}, t('chk.thresholds', n, (obj.thresholds || []).length)));
  const btns = h('div', {class: 'thr-btns'});
  if (n) btns.append(h('button', {onclick: () => change(() => { obj.thresholds = Array.from({length: n}, (_, i) => i); }, true)}, t('pick.thr.seq', n - 1)));
  // values taken from the file names (e.g. 07.png -> 7): only if every name starts with a number
  const fromNames = fr.map(f => { const m = baseName(f).match(/^-?\d+/); return m ? parseInt(m[0], 10) : null; });
  if (n && fromNames.every(v => v !== null)) {
    const same = fromNames.length === thr.length && fromNames.every((v, i) => v === thr[i]);
    btns.append(h('button', {disabled: same, title: t('pick.thr.names.tip'),
      onclick: () => change(() => { obj.thresholds = fromNames.slice(); }, true)}, t('pick.thr.names')));
  }
  wrap.append(btns);
  return wrap;
}

// hand on a scale: centre of rotation on the face, then two points of the scale (value, angle)
function gaugeInputs(el) {
  const out = [];
  const box = v => h('input', {type: 'number', step: 'any', value: v});
  const num = i => parseFloat(i.value);
  const piv = () => el.pivot || [0, 0];
  // centre of rotation on the face (the element position is the top-left corner of the picture)
  const cx = box(el.x + piv()[0]), cy = box(el.y + piv()[1]);
  const moveCentre = () => {
    if (isNaN(num(cx)) || isNaN(num(cy))) return;
    change(() => { el.x = Math.round(num(cx)) - piv()[0]; el.y = Math.round(num(cy)) - piv()[1]; });
  };
  cx.addEventListener('input', moveCentre); cy.addEventListener('input', moveCentre);
  out.push(fieldRow(t('hand.centre'), cx, cy));
  // pivot inside the picture: the hand stays where it is on the face
  const ix = box(piv()[0]), iy = box(piv()[1]);
  const movePivot = (nx, ny) => {
    const [ox, oy] = piv();
    const sc = handScale(el);
    // keep the scale: seen from the new pivot the hand may point elsewhere
    change(() => { el.x += ox - nx; el.y += oy - ny; el.pivot = [nx, ny]; handSet(el, sc.from, sc.to, sc.angFrom, sc.angTo); });
  };
  const onPivot = () => { if (!isNaN(num(ix)) && !isNaN(num(iy))) movePivot(Math.round(num(ix)), Math.round(num(iy))); };
  ix.addEventListener('input', onPivot); iy.addEventListener('input', onPivot);
  out.push(fieldRow(t('hand.pivot'), ix, iy));
  out.push(fieldRow('', h('button', {onclick: () => {
    const p = pic(el.image);
    if (!p || !p.width) return;
    movePivot(Math.round(p.width / 2), Math.round(p.height / 2)); refreshProps();
  }}, t('hand.pivot.centre'))));
  // the scale: two points
  const sc = handScale(el);
  const va = box(sc.from), aa = box(sc.angFrom), vb = box(sc.to), ab = box(sc.angTo);
  const info = h('div', {class: 'nota'});
  const msg = h('div', {class: 'warn'});
  const show = () => {
    const s2 = handScale(el);
    info.textContent = (s2.rotate ? t('hand.file', s2.tv, s2.ta, s2.rotate) : t('hand.file0', s2.tv, s2.ta)) + (s2.drawn === null ? '' : ' ' + t('hand.drawn', s2.drawn));
    msg.textContent = Math.max(s2.from, s2.to) > s2.tv ? t('hand.over', s2.tv) : '';
  };
  const apply = () => {
    const a = num(va), b = num(vb), A = num(aa), B = num(ab);
    if ([a, b, A, B].some(isNaN) || a === b || A === B) return;
    change(() => { handSet(el, a, b, A, B); });
    show();
  };
  [va, aa, vb, ab].forEach(i => i.addEventListener('input', apply));
  out.push(h('div', {class: 'nota'}, t('hand.note')));
  out.push(fieldRow(t('hand.start'), va, aa), fieldRow(t('hand.end'), vb, ab), msg, info);
  show();
  return out;
}

// fields of a number that the band font does not use (or that bandForm shows itself)
const BAND_SKIP = ['images', 'digits', 'align', 'zeros', 'spacing', 'angle', 'unit', 'unit_rule'];

// the form of one element (also used for the children of a row)
function elementForm(el, isChild) {
  const out = [];
  const ty = TYPES[el.type] || {fields: []};
  const band = bandFont(el);
  if (isChild) {
    // empty px before this piece of the row (written as the official files do: a group of its own)
    const sp = numInput(el, 'space_before', {min: 0});
    sp.addEventListener('change', () => refreshProps());   // the list of the row shows it (↦ n)
    out.push(fieldRow(t('f.space_before'), sp), h('div', {class: 'nota'}, t('row.space.note')));
  }
  if (!isChild && el.x !== undefined && el.type !== 'hand') {
    out.push(fieldRow(t('f.pos'), numInput(el, 'x'), numInput(el, 'y')));
  }
  for (const [key, kind] of ty.fields) {
    if (band && BAND_SKIP.includes(key)) continue;
    const label = t('f.' + key);
    switch (kind) {
      case 'int': out.push(fieldRow(label, numInput(el, key))); break;
      case 'num': out.push(fieldRow(label, numInput(el, key, {step: 0.1}))); break;
      case 'bool': out.push(fieldRow(label, checkInput(el, key))); break;
      case 'img': out.push(fieldRow(label, picker(el, key, 'img'))); break;
      case 'img?': out.push(fieldRow(label, picker(el, key, 'img', true))); break;
      case 'list': {
        out.push(fieldRow(label, picker(el, key, 'list')));
        if (el.type === 'number' && !isChild) out.push(h('div', {class: 'btnrow'},
          h('button', {title: t('num.prefix.tip'), onclick: () => digitsFromPrefix(el)}, t('num.prefix'))));
        if (el.type === 'number' && el[key]) {
          const fr = frames(el[key]);
          if (fr.length < 10) out.push(h('div', {class: 'warn'}, t('num.need10', fr.length)));
          if (fr.length > 12) out.push(h('div', {class: 'warn'}, t('num.over12', fr.length)));
          if (fr.length >= 11) out.push(h('div', {class: 'nota'}, t('num.minus.is', baseName(fr[10]))));
          else if (canBeNegative(el.data)) out.push(h('div', {class: 'warn'}, t('num.minus.need')));
          // distance: the 12th picture is the decimal point, shown only with "digits" 20 or more (as in Today: 30)
          if (el.data === 'distance') {
            if (fr.length < 12) out.push(h('div', {class: 'nota'}, t('num.dist.how')));
            else if ((el.digits || 0) < 20) out.push(h('div', {class: 'warn'}, t('num.dist.digits', baseName(fr[11]))));
            else out.push(h('div', {class: 'nota'}, t('num.dist.ok', baseName(fr[11]))));
          } else if (fr.length >= 12) out.push(h('div', {class: 'nota'}, t('num.decimal')));
        }
        break;
      }
      case 'data': {
        const dsel = selectInput(el, key, dataOptions(el[key]), null, true);
        if (el.type === 'number' && key === 'data') {
          // changing the data of a number also proposes its digits and zeros
          dsel.addEventListener('change', () => setTimeout(() => {
            const sg = suggestDigits(el.data);
            if (sg) { el.digits = sg.digits; el.zeros = sg.zeros; refreshProps(); draw(); }
          }, 0));
        }
        out.push(fieldRow(label, dsel));
        const st = dataStatus(el[key]);
        if (st === 'unverified') out.push(h('div', {class: 'warn'}, t('chk.unverified')));
        if (st === 'unknown') out.push(h('div', {class: 'warn'}, t('chk.unknowndata')));
        if (el.type === 'number' && key === 'data') {
          out.push(bandToggle(el));
          if (band) out.push(...bandForm(el, isChild));
        }
        break;
      }
      case 'align':
        // in a row the digits are always aligned left (as in the official files; the compiler writes so)
        if (isChild) { out.push(h('div', {class: 'nota'}, t('row.align.note'))); break; }
        out.push(fieldRow(label, selectInput(el, key, ALIGNS.map(a => [a, t('align.' + a)])))); break;
      case 'unitrule': out.push(fieldRow(label, selectInput(el, key, [['', t('unit.always')], ['2', t('unit.only')]],
                                                       v => v === '' ? '' : +v))); break;
      case 'thresholds': out.push(fieldRow(label, thresholdsInput(el))); break;
      case 'point': out.push(fieldRow(label, numInput(el, key, {idx: 0}), numInput(el, key, {idx: 1}))); break;
      case 'gauge': out.push(...gaugeInputs(el)); break;
      case 'caps': {
        const cb = h('input', {type: 'checkbox'}); cb.checked = !!((el.flags || 0) & 1);
        cb.addEventListener('change', () => change(() => { el.flags = ((el.flags || 0) & ~1) | (cb.checked ? 1 : 0); }));
        out.push(fieldRow(t('f.round'), cb));
        break;
      }
      case 'jump': {
        const opts = [['', t('pick.none')]].concat(CAT.apps.jumps.map(j => [j.code.toLowerCase(), loc(j.label) + (j.status === 'dead' ? ' ✕' : '')]));
        const sel = selectInput(el, 'code', opts, v => v, true);
        sel.addEventListener('change', () => {
          const j = CAT.apps.jumps.find(x => x.code.toLowerCase() === el.code);
          if (j) el.name = j.name;
          // no app any more: back to a plain picture (as in Maker 10)
          if (!el.code) change(() => { el.type = 'image'; delete el.code; delete el.name; delete el.image2; }, true);
        });
        out.push(fieldRow(label, sel));
        break;
      }
      case 'range': {
        const ranged = !!el.min_data;
        const cb = h('input', {type: 'checkbox'}); cb.checked = ranged;
        cb.addEventListener('change', () => change(() => {
          if (cb.checked) {
            el.min_data = 'temp_min'; el.max_data = 'temp_max'; el.indicator_radius = el.indicator_radius || 0;
            delete el.min; delete el.max; el.flags = 0x0e | ((el.flags || 0) & 1);
          } else {
            delete el.min_data; delete el.max_data; delete el.indicator; delete el.indicator_radius;
            el.min = 0; el.max = 100; el.flags = 1;
          }
        }, true));
        out.push(fieldRow(t('f.ranged'), cb));
        if (ranged) {
          out.push(fieldRow(t('f.min_data'), selectInput(el, 'min_data', dataOptions(el.min_data), null, true)));
          out.push(fieldRow(t('f.max_data'), selectInput(el, 'max_data', dataOptions(el.max_data), null, true)));
          out.push(fieldRow(t('f.indicator'), picker(el, 'indicator', 'img', true)));
          if (!el.indicator) out.push(h('div', {class: 'warn'}, t('chk.indicator')));
          out.push(fieldRow(t('f.indicator_radius'), numInput(el, 'indicator_radius')));
        } else {
          out.push(fieldRow(t('f.minmax'), numInput(el, 'min'), numInput(el, 'max')));
          if ((el.max || 0) > 255 || (el.min || 0) > 255) out.push(h('div', {class: 'warn'}, t('chk.max255')));
        }
        break;
      }
    }
  }
  if (el.type === 'number' && !isChild) out.push(...numberTools(el));
  if (el.type === 'arc') out.push(h('div', {class: 'nota'}, t('arc.note')));
  if (el.type === 'bar') out.push(...barWarnings(el));
  if (!isChild && ROW_CHILD.includes(el.type) && el.type !== 'row') out.push(...rowMembership(el));
  if (el.type === 'image' && !isChild && !S.ctx && !face().aod) out.push(jumpChooser(el));
  if (el.type === 'jump' && face().aod) out.push(h('div', {class: 'warn'}, t('jump.aod')));
  if (el.type === 'row') out.push(...rowForm(el));
  if (el.type === 'slot') out.push(...slotForm(el));
  if (el.type === 'raw') out.push(h('div', {class: 'nota'}, t('raw.note', el.section)));
  if (el.type === 'system_widget') out.push(h('div', {class: 'nota'}, t('sys.note')));
  if (el.bin) out.push(h('div', {class: 'nota'}, t('f.bin', Object.keys(el.bin).join(', '))));
  return out;
}

// --- numbers in the band's own font (MiSans) --------------------------------------
// The band writes the number with the font of its menus: no pictures. Size 18,
// as the official Band 10 faces (not changed here). See pills/project.py.

function bandToggle(el) {
  const cb = h('input', {type: 'checkbox'});
  cb.checked = !!bandFont(el);
  cb.addEventListener('change', () => change(() => {
    if (cb.checked) {
      el.band_font = {font: 'misans', color: '#ffffff', before: '', after: BAND_AFTER[el.data] || ''};
      if (el.align === 'right') el.align = 'left';
      // what pictures only can do (the folder of the digits stays, for going back)
      delete el.angle; delete el.unit; delete el.unit_rule; delete el.spacing;
    } else delete el.band_font;
  }, true));
  return fieldRow(t('band.use'), h('div', {class: 'line'}, cb, h('span', {class: 'dim'}, t('band.use.tip'))));
}

// the middle of a text along an arc: where a straight text goes when the arc is turned off
function bandArcMiddle(el) {
  const lay = bandArcLayout(el, el.x || 0, el.y || 0), g = lay.g;
  const a = (lay.from + lay.to) / 2 * Math.PI / 180;
  return [Math.round(g.cx + g.base * Math.sin(a)), Math.round(g.cy - g.base * Math.cos(a) - g.s)];
}

function bandForm(el, isChild) {
  const bf = el.band_font, out = [];
  const warn = h('div', {class: 'warn'});
  const showWarn = () => {
    const w = [];
    if (BAND_DECIMAL.includes(el.data)) w.push(t('band.decimal'));
    if (bf.font === 'misansf' && /(?!µ)\p{L}/u.test((bf.before || '') + (bf.after || ''))) w.push(t('band.noletters'));
    warn.textContent = w.join(' ');
    warn.style.display = w.length ? '' : 'none';
  };
  out.push(fieldRow(t('band.font'), selectInput(bf, 'font', [['misans', t('band.misans')], ['misansf', t('band.misansf')]],
                                                 null, true)));
  const col = h('input', {type: 'color', value: /^#[0-9a-f]{6}$/i.test(bf.color || '') ? bf.color : '#ffffff'});
  col.addEventListener('input', () => change(() => { bf.color = col.value; }));
  out.push(fieldRow(t('band.color'), col));
  out.push(fieldRow(t('band.before'), textInput(bf, 'before', showWarn)));
  out.push(fieldRow(t('band.after'), textInput(bf, 'after', showWarn)));
  out.push(warn);
  showWarn();
  // leading zeros: %02d… (the band writes them, the number is never cut)
  const zc = h('input', {type: 'checkbox'}); zc.checked = !!el.zeros;
  zc.addEventListener('change', () => change(() => { el.zeros = zc.checked; if (zc.checked && !(el.digits > 1)) el.digits = 2; }, true));
  out.push(fieldRow(t('f.zeros'), zc));
  if (el.zeros) out.push(fieldRow(t('band.digits'), numInput(el, 'digits', {min: 1})));
  if (isChild) {
    out.push(h('div', {class: 'nota'}, t('row.align.note')));
  } else {
    const shape = h('select', {}, h('option', {value: 'straight'}, t('band.straight')), h('option', {value: 'arc'}, t('band.arc')));
    shape.value = bf.arc ? 'arc' : 'straight';
    shape.addEventListener('change', () => change(() => {
      const L = bandSize(bf) * 4 / 3;
      if (shape.value === 'arc') {
        // on the nearer curve of the pill, 6 px from the edge, in its middle (as the official faces)
        const low = (el.y || 0) > SCREEN[1] / 2;
        const r = Math.max(0, Math.round(PILL_RADIUS - 6 - L));
        bf.arc = {radius: r, angle: low ? 180 : 0, span: 180, reversed: low};
        el.align = 'center';
        el.x = Math.round(PILL_RADIUS - r - L);
        el.y = Math.round((low ? SCREEN[1] - PILL_RADIUS : PILL_RADIUS) - r - L);
      } else {
        const [mx, my] = bandArcMiddle(el);
        delete bf.arc;
        el.align = 'center'; el.x = mx; el.y = my;
      }
    }, true));
    out.push(fieldRow(t('band.shape'), shape));
  }
  if (!bf.arc) {
    if (!isChild) out.push(fieldRow(t('f.align'), selectInput(el, 'align', [['left', t('align.left')], ['center', t('align.center')]],
                                                               null, true)));
  } else if (!isChild) out.push(...bandArcForm(el));
  out.push(h('div', {class: 'nota'}, t('band.note')));
  if (BANDFONT.found === false) out.push(h('div', {class: 'nota'}, t('band.preview.similar')));
  if (BANDFONT.found === true) out.push(h('div', {class: 'nota'}, t('band.preview.misans')));
  return out;
}

// a text along an arc: the circle (centre, radius) and where the text goes on it
function bandArcForm(el) {
  const bf = el.band_font, a = bf.arc, out = [];
  const L = () => bandSize(bf) * 4 / 3;
  const centre = () => [Math.round((el.x || 0) + (a.radius || 0) + L()), Math.round((el.y || 0) + (a.radius || 0) + L())];
  const box = v => h('input', {type: 'number', value: v});
  const [c0x, c0y] = centre();
  const cx = box(c0x), cy = box(c0y);
  const info = h('div', {class: 'nota'});
  const edge = box('');
  const showInfo = () => {
    const lay = bandArcLayout(el, el.x || 0, el.y || 0);
    const [x, y] = centre();
    const pill = x === PILL_RADIUS && (y === PILL_RADIUS || y === SCREEN[1] - PILL_RADIUS);
    edge.disabled = !pill;
    if (document.activeElement !== edge) edge.value = pill ? PILL_RADIUS - (a.radius || 0) - Math.round(L()) : '';
    info.textContent = t('band.arc.info', Math.round(lay.total), Math.round(normDeg(Math.min(lay.from, lay.to))),
                         Math.round(normDeg(Math.max(lay.from, lay.to))), (a.radius || 0), (a.radius || 0) + Math.round(L()));
  };
  const setCentre = (x, y, structural) => change(() => {
    el.x = Math.round(x - (a.radius || 0) - L()); el.y = Math.round(y - (a.radius || 0) - L());
  }, structural);
  const onCentre = () => {
    const x = parseFloat(cx.value), y = parseFloat(cy.value);
    if (!isNaN(x) && !isNaN(y)) { setCentre(x, y); showInfo(); }
  };
  cx.addEventListener('input', onCentre); cy.addEventListener('input', onCentre);
  out.push(fieldRow(t('band.centre'), cx, cy));
  out.push(h('div', {class: 'btnrow'},
    h('button', {title: t('band.top.tip'), onclick: () => setCentre(PILL_RADIUS, PILL_RADIUS, true)}, t('band.top')),
    h('button', {title: t('band.bottom.tip'), onclick: () => setCentre(PILL_RADIUS, SCREEN[1] - PILL_RADIUS, true)}, t('band.bottom'))));
  // the radius: the centre stays where it is
  const setRadius = v => {
    const d = v - (a.radius || 0);
    change(() => { el.x -= d; el.y -= d; a.radius = v; });
    showInfo();
  };
  const rr = box(a.radius || 0);
  rr.min = 0;
  rr.addEventListener('input', () => { const v = parseInt(rr.value, 10); if (!isNaN(v) && v >= 0) { setRadius(v); edge.value = ''; showInfo(); } });
  out.push(fieldRow(t('band.radius'), rr));
  // or the distance of the outer edge of the text from the edge of the screen (on a curve of the pill)
  edge.addEventListener('input', () => {
    const m = parseInt(edge.value, 10);
    if (isNaN(m)) return;
    const v = PILL_RADIUS - m - Math.round(L());
    if (v < 0) return;
    rr.value = v; setRadius(v);
  });
  out.push(fieldRow(t('band.edge'), edge));
  const rev = h('input', {type: 'checkbox'}); rev.checked = !!a.reversed;
  rev.addEventListener('change', () => { change(() => { a.reversed = rev.checked; }); showInfo(); });
  out.push(fieldRow(t('band.reversed'), h('div', {class: 'line'}, rev, h('span', {class: 'dim'}, t('band.reversed.tip')))));
  out.push(fieldRow(t('band.align'), selectInput(el, 'align', [['left', t('band.arc.from')], ['center', t('band.arc.mid')]],
                                                 null, true)));
  out.push(fieldRow(t(el.align === 'center' ? 'band.angle.mid' : 'band.angle.from'),
                    numInput(a, 'angle', {step: 0.1, after: showInfo})));
  out.push(fieldRow(t('band.span'), numInput(a, 'span', {step: 0.1, min: 0.1, after: showInfo})));
  out.push(info);
  out.push(h('div', {class: 'nota'}, t('band.arc.note')));
  showInfo();
  return out;
}

// --- tools of the digits (from Maker 10) ---------------------------------------

// the left edge of a number field along its writing, from its anchor X,Y
function numberLeft(el, w) { return el.align === 'center' ? -Math.floor(w / 2) : el.align === 'right' ? -w : 0; }
function numberWidth(el) { return bandFont(el) ? bandTextWidth(el) : numberLayout(el, simValue(el.data))[0]; }

function numberTools(el) {
  const bf = bandFont(el);
  const out = [h('div', {class: 'nota'}, t(bf ? (bf.arc ? 'band.anchor.arc' : 'band.anchor') : 'num.anchor'))];
  out.push(h('div', {class: 'btnrow'}, h('button', {title: t('num.mirror.tip'), onclick: mirrorNumbers}, t('num.mirror'))));
  const list = curList();
  // "follows the field": along a straight line only
  const others = bandArc(el) ? [] : list.filter(e => e.type === 'number' && e !== el && !bandArc(e));
  if (others.length) {
    const sel = h('select', {}, ...others.map((e, k) => h('option', {value: k},
      dataLabel(e.data) + '  (' + e.x + ',' + e.y + (e.angle ? ', ' + e.angle + '°' : '') + ')')));
    out.push(fieldRow(t('num.after'), h('div', {class: 'line'}, sel,
      h('button', {title: t('num.after.tip'), onclick: () => numberAfter(el, others[+sel.value])}, t('num.after.do')))));
  }
  return out;
}

// puts the number el just after the number prev, on the same line (also when turned):
// for a turned time, the hours with the colon as unit and then the minutes
function numberAfter(el, prev) {
  if (!prev) return;
  const wp = numberWidth(prev), ws = numberWidth(el);
  let ax = numberLeft(prev, wp) + wp + (prev.spacing || 0);          // where el starts, along the line
  ax -= numberLeft(el, ws);                                            // its anchor
  const r = (prev.angle || 0) * Math.PI / 180;
  change(() => {
    el.x = Math.round(prev.x + ax * Math.cos(r)); el.y = Math.round(prev.y + ax * Math.sin(r));
    if (prev.angle && !bandFont(el)) el.angle = prev.angle; else delete el.angle;
  }, true);
  toast(t('num.after.done', dataLabel(prev.data)));
}

// MIRROR COPY of the selected numbers, for a left/right pair on the edge: the
// fields with the same angle are one line ("06:" + "42"); the line is mirrored
// about the vertical axis of the screen and the angle changes sign, but the
// reading order stays (hours, then minutes). As "copia speculare" of Maker 10.
function mirrorNumbers() {
  const list = curList();
  const chosen = S.sel.slice().sort((a, b) => a - b).map(i => list[i]).filter(e => e && e.type === 'number');
  if (!chosen.length) return toast(t('num.mirror.need'));
  pushUndo();
  const groups = new Map(), news = [];
  // a text along an arc: the circle mirrored, the text at the mirrored angle, still
  // readable (not reversed). Centred texts exactly; texts from the start of the arc
  // with the length of the preview (the font of the band may differ a little)
  for (const e of chosen.filter(x => bandArc(x))) {
    const lay = bandArcLayout(e, e.x || 0, e.y || 0), g = lay.g;
    const c = clone(e);
    c.x = Math.round(SCREEN[0] - g.cx - g.r - g.L);
    const a = g.centred ? -g.angle : -g.angle - (g.rev ? -1 : 1) * lay.total;
    c.band_font.arc.angle = Math.round(normDeg(a) * 10) / 10;
    list.push(c); news.push(list.length - 1);
  }
  for (const e of chosen.filter(x => !bandArc(x))) { const k = (e.angle || 0).toFixed(1); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
  for (const g of groups.values()) {
    const a = g[0].angle || 0, r = a * Math.PI / 180, co = Math.cos(r), si = Math.sin(r), O = [g[0].x, g[0].y];
    const info = g.map(e => {
      const w = numberWidth(e), L = numberLeft(e, w);
      const dx = e.x - O[0], dy = e.y - O[1];
      const u = dx * co + dy * si, v = -dx * si + dy * co;
      return {e: e, s: u + L, f: u + L + w, L: L, v: v};
    });
    const S0 = Math.min(...info.map(i => i.s)), E = Math.max(...info.map(i => i.f));
    const M = [SCREEN[0] - O[0], O[1]], co2 = Math.cos(-r), si2 = Math.sin(-r);
    for (const i of info) {
      const ua = (-E + (i.s - S0)) - i.L;
      const c = clone(i.e);
      c.x = Math.round(M[0] + ua * co2 - i.v * si2); c.y = Math.round(M[1] + ua * si2 + i.v * co2);
      if (a) c.angle = -a; else delete c.angle;
      list.push(c); news.push(list.length - 1);
    }
  }
  S.sel = news; S.sub = [];
  refreshAll();
  toast(t('num.mirror.done'));
}

// "0-9 from a prefix": ten single pictures prefix0 … prefix9 (and, if there are,
// the minus and the decimal point) become a digits folder, in the right order
async function digitsFromPrefix(el) {
  const pre = prompt(t('num.prefix.ask'), '');
  if (pre === null || !pre.trim()) return;
  const p0 = pre.trim();
  const singles = S.res.images.map(i => i.path);
  const find = n => singles.find(p => baseName(p).toLowerCase() === n.toLowerCase());
  const ten = [];
  for (let d = 0; d < 10; d++) {
    const r = find(p0 + d);
    if (!r) return toast(t('num.prefix.missing', p0 + d), 5000);
    ten.push(r);
  }
  const rest = singles.filter(p => baseName(p).toLowerCase().startsWith(p0.toLowerCase()) && !ten.includes(p));
  const guess = re => { const r = rest.find(p => re.test(baseName(p).slice(p0.length))); return r ? baseName(r) : ''; };
  const ask = (key, g) => { const v = prompt(t(key), g); return v === null ? null : v.trim(); };
  const mName = ask('num.prefix.minus', guess(/meno|minus|neg|^-/i));
  if (mName === null) return;
  const cName = ask('num.prefix.point', el.data === 'distance' ? guess(/virgola|comma|punto|point|dot|dec/i) : '');
  if (cName === null) return;
  const frs = ten.slice();
  for (const [n, what] of [[mName, 'minus'], [cName, 'point']]) {
    if (!n) continue;
    const r = find(n);
    if (!r) return toast(t('num.prefix.missing', n), 5000);
    if (what === 'point' && frs.length < 11) return toast(t('num.prefix.needminus'), 6000);
    frs.push(r);
  }
  const name = prompt(t('res.makelist.name'), 'digits_' + p0.replace(/[_\-.]+$/, ''));
  if (!name) return;
  try {
    const r = await api('/api/make-list', {path: S.path, name: name, frames: frs});
    S.res = r.resources;
    change(() => { el.images = r.list; }, true);
    refreshRes();
    log(t('res.makelist.done', r.list, frs.length));
  } catch (e) { fail(e); }
}

// the bar: oblique, or an end outside its fill picture (from Maker 10)
function barWarnings(el) {
  const out = [];
  const [x1, y1] = el.from || [0, 0], [x2, y2] = el.to || [0, 0];
  if (Math.abs(x2 - x1) > 0.5 && Math.abs(y2 - y1) > 0.5) out.push(h('div', {class: 'warn'}, t('bar.oblique')));
  const tx = pic(el.texture);
  if (tx && tx.width < SCREEN[0]) {
    const inside = (px, py) => px >= -1 && py >= -1 && px <= tx.width + 1 && py <= tx.height + 1;
    if (!inside(x1, y1) || !inside(x2, y2)) out.push(h('div', {class: 'warn'}, t('bar.outside', tx.width, tx.height)));
  }
  out.push(h('div', {class: 'nota'}, t('bar.note')));
  return out;
}

// "Opens on touch" on a picture, as the "jump" menu of Maker 10: the
// picture becomes a touch zone (a jump also draws its picture, even a
// fully transparent one)
function jumpChooser(el) {
  const opts = [['', t('pick.none')]].concat(CAT.apps.jumps.map(j => [j.code.toLowerCase(), loc(j.label) + (j.status === 'dead' ? ' ✕' : '')]));
  const sel = h('select', {}, ...opts.map(([v, l]) => h('option', {value: v}, l)));
  sel.value = '';
  sel.addEventListener('change', () => {
    if (!sel.value) return;
    const j = CAT.apps.jumps.find(x => x.code.toLowerCase() === sel.value);
    change(() => { el.type = 'jump'; el.code = sel.value; el.name = j ? j.name : ''; }, true);
  });
  return h('div', {}, fieldRow(t('f.code'), sel), h('div', {class: 'nota'}, t('jump.note')));
}

// "In the row": moves a free element into a row (as in Maker 10), at the end
function rowMembership(el) {
  const list = curList();
  const rows = list.filter(r => r.type === 'row');
  if (!rows.length) return [];
  const sel = h('select', {}, h('option', {value: ''}, t('pick.none')),
    ...rows.map((r, k) => h('option', {value: k}, r.name || ('row ' + (k + 1)))));
  sel.addEventListener('change', () => {
    if (sel.value === '') return;
    const row = rows[+sel.value];
    change(() => {
      const i = list.indexOf(el);
      if (i < 0) return;
      list.splice(i, 1);
      const c = clone(el); delete c.x; delete c.y;
      if (bandArc(c)) delete c.band_font.arc;          // in a row a text is straight
      row.children = row.children || [];
      row.children.push(c);
      S.sel = [list.indexOf(row)]; S.sub = [row.children.length - 1];
    }, true);
  });
  return [fieldRow(t('row.member'), sel)];
}

// takes a child out of its row: it becomes a free element where the row starts
function leaveRow(row, i) {
  const list = curList();
  change(() => {
    const c = row.children.splice(i, 1)[0];
    c.x = row.x || 0; c.y = row.y || 0;
    delete c.space_before;
    const at = list.indexOf(row) + 1;
    list.splice(at, 0, c);
    S.sel = [at]; S.sub = [];
  }, true);
}

function rowForm(el) {
  const out = [];
  const apps = CAT.apps.row.map(a => [String(parseInt(a.code, 16)),
    loc(a.label) + ' · ' + a.code + (a.status === 'verified' ? '' : ' (' + t('status.' + a.status) + ')')]);
  out.push(fieldRow(t('f.name'), textInput(el, 'name', refreshList)));
  out.push(fieldRow(t('f.app'), selectInput(el, 'app', apps, v => +v, true)));
  out.push(fieldRow(t('f.size'), numInput(el, 'w'), numInput(el, 'h')));
  const fl = rowFlags(el.flags || 0);
  const setF = (k, v) => change(() => { const o = rowFlags(el.flags || 0); o[k] = v; el.flags = makeRowFlags(o); });
  const col = h('select', {}, h('option', {value: 0}, t('row.horizontal')), h('option', {value: 1}, t('row.vertical')));
  col.value = fl.column ? 1 : 0; col.addEventListener('change', () => setF('column', col.value === '1'));
  out.push(fieldRow(t('row.direction'), col));
  const hc = h('input', {type: 'checkbox'}); hc.checked = fl.hcenter; hc.addEventListener('change', () => setF('hcenter', hc.checked));
  out.push(fieldRow(t('row.hcenter'), hc));
  const va = h('select', {}, h('option', {value: 0}, t('row.top')), h('option', {value: 2}, t('row.middle')));
  va.value = fl.valign === 2 ? 2 : 0; va.addEventListener('change', () => setF('valign', +va.value));
  out.push(fieldRow(t('row.valign'), va));
  const gap = h('input', {type: 'number', value: fl.gap});
  gap.addEventListener('input', () => { if (gap.value !== '') setF('gap', +gap.value); });
  out.push(fieldRow(t('row.gap'), gap));
  el.children = el.children || [];
  out.push(h('div', {class: 'group'}, t('row.children'), h('span', {class: 'sp'}),
    h('button', {onclick: e => popup(e, ROW_CHILD.map(ty => [typeName(ty), () => change(() => {
      el.children.push(Object.assign({type: ty}, clone(TYPES[ty].defaults)));
      S.sub = [el.children.length - 1];
    }, true)]))}, '+')));
  const lst = h('div', {class: 'sublist'});
  el.children.forEach((c, i) => {
    const on = S.sub[0] === i;
    lst.append(h('div', {class: 'el' + (on ? ' sel' : ''), onclick: () => { S.sub = on ? [] : [i]; refreshProps(); }},
      h('span', {class: 't'}, typeName(c.type)), h('span', {class: 'n'}, (c.space_before > 0 ? '↦' + c.space_before + ' · ' : '') + describe(c)),
      h('button', {title: t('el.up'), onclick: e => { e.stopPropagation(); if (i) change(() => { [el.children[i - 1], el.children[i]] = [el.children[i], el.children[i - 1]]; S.sub = [i - 1]; }, true); }}, '▲'),
      h('button', {title: t('row.leave'), onclick: e => { e.stopPropagation(); leaveRow(el, i); }}, '⇱'),
      h('button', {title: t('el.del'), onclick: e => { e.stopPropagation(); change(() => { el.children.splice(i, 1); S.sub = []; }, true); }}, '✕')));
  });
  out.push(lst);
  if (S.sub.length && el.children[S.sub[0]]) {
    const c = el.children[S.sub[0]];
    out.push(h('div', {class: 'subedit'}, h('div', {class: 'nota'}, typeName(c.type)), ...elementForm(c, true)));
  }
  out.push(h('div', {class: 'nota'}, t('row.note')));
  return out;
}

function slotForm(el) {
  const f = face();
  const slot = (f.slots || [])[el.slot];
  const out = [];
  if (!slot) return out;
  out.push(h('div', {class: 'nota'}, f.aod ? t('aod.slot.note', slotTag(f, el.slot)) : t('slot.note')));
  // the corner where the elements of the choices start: the smallest x and y
  const starts = slot.choices.flatMap(ch => (ch.elements || []).map(c => [c.x || 0, c.y || 0]));
  if (starts.length) {
    const mx = Math.min(...starts.map(p => p[0])), my = Math.min(...starts.map(p => p[1]));
    if (mx !== el.x || my !== el.y)
      out.push(h('div', {class: 'btnrow'}, h('button', {title: t('slot.fitcorner.tip'),
        onclick: () => change(() => { el.x = mx; el.y = my; }, true)}, t('slot.fitcorner', mx, my))));
  }
  if (f.aod) {
    slot.choices.forEach((ch, k) => out.push(...followRows(el.slot, k)));
    return out;
  }
  const apps = CAT.apps.slot.map(a => [String(parseInt(a.code, 16)),
    loc(a.label) + (a.status === 'verified' ? '' : ' (' + t('status.' + a.status) + ')')]);
  // a change to the choices (order, copy, removal, a new one) is made in the AOD too
  const both = fn => change(() => {
    const same = followers(f, el.slot).filter(s => s.choices.length === slot.choices.length);
    fn(slot.choices);
    for (const s of same) fn(s.choices, true);
  }, true);
  slot.choices.forEach((ch, k) => {
    out.push(h('div', {class: 'group'}, slotName(el.slot) + (k + 1) + (k === 0 ? ' · ' + t('slot.default') : ''),
      h('span', {class: 'sp'}),
      h('button', {onclick: () => enterChoice(el.slot, k)}, t('slot.edit')),
      h('button', {title: t('el.up'), onclick: () => { if (k) both(l => { [l[k - 1], l[k]] = [l[k], l[k - 1]]; }); }}, '▲'),
      h('button', {title: t('slot.dupchoice'), onclick: () => both(l => { const c = clone(l[k]); delete c.preview; l.splice(k + 1, 0, c); })}, '⧉'),
      h('button', {title: t('el.del'), onclick: () => { if (slot.choices.length > 1) both(l => l.splice(k, 1)); }}, '✕')));
    ch.label = ch.label || {};
    out.push(fieldRow(t('slot.label.it'), textInput(ch.label, 'it', refreshHeader)));
    out.push(fieldRow(t('slot.label.en'), textInput(ch.label, 'en', refreshHeader)));
    out.push(fieldRow(t('f.app'), selectInput(ch, 'app', apps, v => +v, true)));
    if (ch.app && ch.app !== 4) out.push(h('div', {class: 'nota'}, t('slot.touch')));
    out.push(h('div', {class: 'nota'}, t('slot.count', (ch.elements || []).length)));
  });
  out.push(h('button', {onclick: () => both((l, aod) => {
    const n = l.length + 1;
    l.push(aod ? {elements: []} : {label: {en: 'Choice ' + n, it: 'Scelta ' + n}, app: 4, elements: []});
  })}, t('slot.addchoice')));
  return out;
}

// one choice of a complication of the AOD: only its elements can be changed here
function followRows(n, k) {
  const f = face(), ch = f.slots[n].choices[k];
  const name = loc(labelTexts(choiceLabel(f, n, k))) || t('slot.nolabel');
  return [h('div', {class: 'lstrow sub'},
    h('span', {class: 'nm', onclick: () => enterChoice(n, k)}, slotTag(f, n) + (k + 1) + ' · ' + name),
    h('span', {class: 'dim'}, t('slot.count', (ch.elements || []).length)),
    h('button', {onclick: () => enterChoice(n, k)}, t('slot.edit')))];
}

function projectForm() {
  const p = S.proj, f = face();
  const out = [h('h2', {}, t('proj.title'))];
  out.push(fieldRow(t('proj.name'), textInput(p, 'name', refreshHeader)));
  out.push(fieldRow(t('proj.id'), textInput(p, 'id')));
  if (p.name_table) out.push(h('div', {class: 'nota'}, t('proj.nametable')));
  // format 0x0903 only comes from official Band 11 files: no choice for our own faces
  if (p.format === '0903') {
    out.push(fieldRow(t('proj.format'), h('span', {}, '0903')));
    out.push(h('div', {class: 'warn'}, t('proj.f0903.note')));
    if (!p.faces.some(x => x.verbatim)) {
      out.push(h('div', {class: 'btnrow'}, h('button', {onclick: () => change(() => { p.format = '0800'; }, true)}, t('proj.to0800'))));
    }
  }
  out.push(...stylesPanel(), ...slotsPanel());
  out.push(h('div', {class: 'group'}, t('proj.face')));
  if (!f.aod && p.faces.filter(x => !x.aod).length > 1) out.push(fieldRow(t('proj.styletitle'), textInput(f, 'title', refreshHeader)));
  const pv = h('input', {type: 'checkbox'}); pv.checked = S.previews;
  pv.addEventListener('change', () => { S.previews = pv.checked; });
  out.push(fieldRow(t('proj.previews'), pv));
  if (f.preview) out.push(h('div', {class: 'pick'}, h('div', {class: 'th'}, h('img', {src: picUrl(f.preview)})), h('span', {class: 'nm'}, baseName(f.preview))));
  if (f.verbatim) out.push(h('div', {class: 'warn'}, t('face.verbatim')));
  out.push(h('div', {class: 'group'}, t('chk.title')));
  const box = h('div', {id: 'checks'});
  fillChecks(box);
  out.push(box);
  return out;
}

// the checks; written again when pictures finish loading (some checks look at them)
function fillChecks(box) {
  box.innerHTML = '';
  const checks = runChecks();
  if (!checks.length) box.append(h('div', {class: 'ok'}, t('chk.none')));
  for (const c of checks) box.append(h('div', {class: 'warn'}, c));
}

// Watchface panel: the styles (normal faces) in one place, as in Maker 10
function stylesPanel() {
  const p = S.proj;
  const out = [h('div', {class: 'group'}, t('pan.styles'))];
  const normal = p.faces.map((f, i) => [f, i]).filter(([f]) => !f.aod);
  normal.forEach(([f, i], k) => {
    const name = normal.length > 1 ? (f.title || t('face.style', k + 1)) : t('face.normal');
    out.push(h('div', {class: 'lstrow' + (i === S.face ? ' on' : '')},
      h('span', {class: 'nm', onclick: () => selectFace(i)}, name),
      h('button', {title: t('pan.open'), onclick: () => selectFace(i)}, '→')));
  });
  const aod = p.faces.findIndex(f => f.aod);
  if (aod >= 0) out.push(h('div', {class: 'lstrow' + (aod === S.face ? ' on' : '')},
    h('span', {class: 'nm dim', onclick: () => selectFace(aod)}, t('face.aod')),
    h('button', {title: t('pan.open'), onclick: () => selectFace(aod)}, '→')));
  const bar = h('div', {class: 'btnrow'});
  if (!face().aod) bar.append(h('button', {onclick: addStyle}, t('pan.addstyle')));
  if (aod < 0) bar.append(h('button', {onclick: addAod}, t('pan.addaod')));
  out.push(bar);
  out.push(h('div', {class: 'nota'}, t('pan.styles.note')));
  return out;
}

// Watchface panel: the complications of this face, with their choices
function slotsPanel() {
  const f = face();
  if (!f || f.verbatim) return [];
  const out = [h('div', {class: 'group'}, t('pan.slots'))];
  if (f.aod) {
    (f.slots || []).forEach((slot, n) => {
      const i = f.elements.findIndex(e => e.type === 'slot' && e.slot === n);
      out.push(h('div', {class: 'lstrow'},
        h('span', {class: 'nm', onclick: () => { S.sel = [i]; refreshAll(); }}, t('type.slot') + ' ' + slotTag(f, n)),
        h('span', {class: 'dim'}, t('slot.nchoices', slot.choices.length))));
      slot.choices.forEach((ch, k) => out.push(...followRows(n, k)));
    });
    const add = followItems();
    if (add.length) out.push(h('div', {class: 'btnrow'}, ...add.map(([txt, fn]) => h('button', {onclick: fn}, txt))));
    out.push(h('div', {class: 'nota'}, t(normalFaces().length > 1 ? 'aod.slots.styles' : 'aod.slots.note')));
    return out;
  }
  (f.slots || []).forEach((slot, n) => {
    const i = f.elements.findIndex(e => e.type === 'slot' && e.slot === n);
    out.push(h('div', {class: 'lstrow'},
      h('span', {class: 'nm', onclick: () => { S.sel = [i]; refreshAll(); }}, t('type.slot') + ' ' + slotName(n)),
      h('span', {class: 'dim'}, t('slot.nchoices', slot.choices.length))));
    const apps = CAT.apps.slot.map(a => [String(parseInt(a.code, 16)),
      loc(a.label) + (a.status === 'verified' ? '' : ' (' + t('status.' + a.status) + ')')]);
    slot.choices.forEach((ch, k) => {
      out.push(h('div', {class: 'lstrow sub'},
        h('span', {class: 'nm', onclick: () => enterChoice(n, k)}, slotName(n) + (k + 1) + ' · ' + (loc(labelTexts(ch.label)) || t('slot.nolabel'))),
        h('button', {onclick: () => enterChoice(n, k)}, t('slot.edit'))));
      const sel = selectInput(ch, 'app', apps, v => +v, true);
      out.push(h('div', {class: 'lstrow sub2'}, h('span', {class: 'dim'}, '↳ ' + t('f.app')), sel));
    });
  });
  out.push(h('div', {class: 'btnrow'}, h('button', {onclick: () => { addElement('slot', [16, 16]); }}, t('pan.addslot'))));
  out.push(h('div', {class: 'nota'}, t('pan.slots.note')));
  return out;
}

function refreshProps() {
  const box = $('#props'); box.innerHTML = '';
  if (!S.proj) { box.append(h('div', {class: 'nota'}, t('props.empty'))); return; }
  const sel = selected();
  if (!sel.length) { box.append(...projectForm()); return; }
  if (sel.length > 1) {
    box.append(h('h2', {}, t('props.many', sel.length)));
    if (sel.every(e => e.type === 'number'))
      box.append(h('div', {class: 'btnrow'}, h('button', {title: t('num.mirror.tip'), onclick: mirrorNumbers}, t('num.mirror'))));
    return;
  }
  const el = sel[0];
  box.append(h('h2', {}, typeName(el.type), h('span', {class: 'tipo'}, describe(el))));
  box.append(...elementForm(el));
  // the element as it is written in project.json (as "JSON dell'elemento" in Maker 10)
  box.append(h('details', {class: 'adv'}, h('summary', {}, t('props.json')),
    h('pre', {class: 'json'}, JSON.stringify(el, null, 1))));
}

// ---------------------------------------------------------------- checks

// data that can go below zero (temperatures): the digits need the minus sign
// the sizes ("16×26") of the pictures of a list, as the server measured them
function listSizes(rel) {
  const l = rel && (S.res.lists || []).find(x => x.path === rel);
  return l && l.sizes ? l.sizes : [];
}

function canBeNegative(id) {
  const d = CAT.dataById[id];
  return !!(d && d.sim && d.sim.min < 0);
}

// Pictures that hide a bar or an arc. The band draws the elements in the
// order of the list, the later ones on top: an opaque picture placed after a
// bar or an arc, over its stroke, hides the fill (Dashboard_pills, 29/11/2026:
// the bar "did not move" in the preview and would not have on the wrist).
const ALPHA = {};
function alphaMap(rel) {
  const a = ALPHA[rel];
  if (a && a.stamp === PIC.stamp) return a;
  const p = pic(rel);
  if (!p) return null;
  const c = document.createElement('canvas');
  c.width = p.width; c.height = p.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(p, 0, 0);
  let data;
  try { data = ctx.getImageData(0, 0, p.width, p.height).data; } catch (e) { return null; }
  return (ALPHA[rel] = {stamp: PIC.stamp, w: p.width, h: p.height, data: data});
}

// points along the stroke of a bar or an arc (absolute)
function strokePoints(el) {
  const pts = [], n = 24, x = el.x || 0, y = el.y || 0;
  if (el.type === 'bar') {
    const [x1, y1] = el.from || [0, 0], [x2, y2] = el.to || [0, 0];
    for (let i = 0; i <= n; i++) pts.push([x + x1 + (x2 - x1) * i / n, y + y1 + (y2 - y1) * i / n]);
  } else if (el.type === 'arc') {
    const [cx, cy] = el.center || [0, 0], r = el.radius || 0, a0 = el.start || 0, sp = el.span || 0;
    for (let i = 0; i <= n; i++) {
      const a = rad(a0 + sp * i / n);
      pts.push([x + cx + r * Math.cos(a), y + cy + r * Math.sin(a)]);
    }
  }
  return pts;
}

function coveredFills(els, where, out) {
  (els || []).forEach((el, i) => {
    if (el.type !== 'bar' && el.type !== 'arc') return;
    const pts = strokePoints(el);
    if (!pts.length) return;
    for (const o of els.slice(i + 1)) {
      if (o.type !== 'image' || !o.image) continue;
      const m = alphaMap(o.image);
      if (!m) continue;
      let hit = 0;
      for (const [px, py] of pts) {
        const ix = Math.floor(px - (o.x || 0)), iy = Math.floor(py - (o.y || 0));
        if (ix >= 0 && iy >= 0 && ix < m.w && iy < m.h && m.data[(iy * m.w + ix) * 4 + 3] > 200) hit++;
      }
      if (hit >= pts.length / 2) {
        out.push(t('chk.covered', where, baseName(o.image), typeName(el.type) + (el.data ? ' ' + dataLabel(el.data) : '')));
        break;
      }
    }
  });
}

// pictures that Pills Maker makes by itself when the project is saved
function autoPicture(rel) {
  return /^images\/(preview_\d+|slot_\d+[A-Z]+(\d+|_frame))\.png$/.test(rel || '');
}

function runChecks() {
  const out = [];
  const f = face();
  if (!f || f.verbatim) return out;
  const walk = (els, where, inRow) => {
    for (const el of els || []) {
      const band = bandFont(el);
      for (const k of ['data', 'min_data', 'max_data']) {
        const st = dataStatus(el[k]);
        if (st === 'unverified') out.push(t('chk.unverified.el', where, dataLabel(el[k])));
        if (st === 'unknown' && el[k]) out.push(t('chk.unknown.el', where, el[k]));
      }
      for (const k of ['image', 'texture', 'unit', 'indicator', 'background', 'image2']) {
        if (el[k] && !S.res.images.some(x => x.path === el[k]))
          out.push(t(autoPicture(el[k]) ? 'chk.missing.auto' : 'chk.missing', where, el[k]));
      }
      for (const k of ['images', 'frames']) {
        if (el[k] && !frames(el[k]).length && !band) out.push(t('chk.missing', where, el[k]));
      }
      if (el.type === 'image_list' && el.images) {
        const n = frames(el.images).length, v = (el.thresholds || []).length;
        if (n && n !== v) out.push(t('chk.thresholds.el', where, baseName(el.images), n, v));
      }
      if (el.min_data && !el.indicator) out.push(t('chk.indicator.el', where));
      const need = {image: 'image', jump: 'image', hand: 'image', arc: 'texture', bar: 'texture',
                    number: 'images', image_list: 'images', animation: 'frames'}[el.type];
      if (need && !el[need] && !band) out.push(t('chk.nopic', where, typeName(el.type)));
      if (el.type === 'row' && ((el.app ?? 0x5000) >> 12) !== 5) out.push(t('chk.rowapp', where, el.name || ''));
      if (el.type === 'number' && !band && el.images && frames(el.images).length < 11 && canBeNegative(el.data))
        out.push(t('chk.minus', where, dataLabel(el.data)));
      if (el.type === 'animation' && S.proj.format === '0903') out.push(t('chk.anim0903', where));
      if (el.type === 'number' && el.images && !band) {
        const fr = frames(el.images);
        if (fr.length && fr.length < 10) out.push(t('chk.need10', where, dataLabel(el.data), fr.length));
        if (el.data === 'distance' && fr.length >= 12 && (el.digits || 0) < 20) out.push(t('chk.distdigits', where));
      }
      if (band) {
        // the band font: no data with decimals yet, no letters in misansf, no arc in a row
        if (BAND_DECIMAL.includes(el.data)) out.push(t('chk.band.decimal', where, dataLabel(el.data)));
        if (band.font === 'misansf' && /(?!µ)\p{L}/u.test((band.before || '') + (band.after || '')))
          out.push(t('chk.band.letters', where, dataLabel(el.data)));
        if (inRow && band.arc) out.push(t('chk.band.arcrow', where, dataLabel(el.data)));
      }
      if (el.type === 'number' && !band && el.data && el.data !== 'distance' && el.digits > 0 && el.digits < 20) {
        const d = CAT.dataById[el.data];
        if (d && d.sim) {
          const big = Math.trunc(Math.max(Math.abs(d.sim.max || 0), Math.abs(d.sim.min || 0)));
          if (el.digits < String(big).length) out.push(t('chk.fewdigits', where, dataLabel(el.data), el.digits, big));
        }
      }
      // the .bin has one width and one height per list: all its pictures of one size
      for (const k of ['images', 'frames']) {
        if (band) continue;
        const sz = listSizes(el[k]);
        if (sz.length > 1) out.push(t('chk.sizes', where, baseName(el[k]), sz.join(', ')));
      }
      if (el.type === 'bar') {
        const [x1, y1] = el.from || [0, 0], [x2, y2] = el.to || [0, 0];
        if (Math.abs(x2 - x1) > 0.5 && Math.abs(y2 - y1) > 0.5) out.push(t('chk.oblique', where));
      }
      if (el.type === 'jump' && f.aod) out.push(t('chk.jumpaod', where));
      if (el.type === 'row') {
        if (!(el.children || []).length) out.push(t('chk.rowempty', where, el.name || ''));
        if (new TextEncoder().encode(el.name || '').length > 40) out.push(t('chk.rowname40', where, el.name));
      }
      if (el.children) walk(el.children, where, true);
    }
  };
  walk(f.elements, t('chk.face'));
  coveredFills(f.elements, t('chk.face'), out);
  (f.slots || []).forEach((slot, n) => {
    const corner = f.elements.find(e => e.type === 'slot' && e.slot === n);
    slot.choices.forEach((ch, k) => {
      const where = slotTag(f, n) + (k + 1);
      walk(ch.elements, where);
      coveredFills(ch.elements, where, out);
      for (const key of ['preview', 'frame']) {
        if (ch[key] && !S.res.images.some(x => x.path === ch[key]))
          out.push(t(autoPicture(ch[key]) ? 'chk.missing.auto' : 'chk.missing', where, ch[key]));
      }
      for (const el of ch.elements || []) {
        if (corner && (el.x < corner.x || el.y < corner.y))
          out.push(t('chk.slotcorner', where, typeName(el.type) +
                     (el.data ? ' ' + dataLabel(el.data) : el.image ? ' ' + baseName(el.image) : ''),
                     el.x, el.y, corner.x, corner.y));
      }
      if (!(ch.elements || []).length) out.push(t('chk.emptychoice', where));
    });
  });
  // complication zones that overlap (from Maker 10)
  const zones = (f.slots || []).map((_, n) => slotZone(f, n));
  zones.forEach((a, n) => {
    if (!a || f.aod) return;        // no touch in the AOD
    zones.forEach((b, m) => {
      if (m > n && b && a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3])
        out.push(t('chk.slotoverlap', slotTag(f, n), slotTag(f, m)));
    });
  });
  if (f.elements.filter(e => e.type === 'system_widget').length > 1) out.push(t('chk.twographs'));
  const rowNames = f.elements.filter(e => e.type === 'row').map(e => e.name || '');
  for (const n of new Set(rowNames.filter((n, i) => rowNames.indexOf(n) !== i))) out.push(t('chk.rowtwice', n));
  if (!S.proj.id) out.push(t('chk.noid'));
  // the complications of the AOD must match those of the only face
  for (const a of S.proj.faces.filter(x => x.aod && !x.verbatim && (x.slots || []).length)) {
    const normal = normalFaces();
    if (normal.length !== 1) { out.push(t('chk.aodstyles')); continue; }
    a.slots.forEach((s, n) => {
      const src = (normal[0].slots || [])[s.follows];
      if (!src) out.push(t('chk.aodlink', slotName(n)));
      else if (src.choices.length !== s.choices.length)
        out.push(t('chk.aodchoices', slotName(s.follows), s.choices.length, src.choices.length));
    });
  }
  // an empty AOD: the band takes the file but does not show the face (Band 11,
  // 29/11/2026) or restarts when it goes to AOD (Band 10, 29/10/2026)
  if (S.proj.faces.some(x => x.aod && !x.verbatim && !(x.elements || []).length)) out.push(t('chk.aodempty'));
  return Array.from(new Set(out));
}

// ---------------------------------------------------------------- resources

function refreshRes() {
  const g = $('#resGrid'); g.innerHTML = '';
  if (!S.proj) return;
  const q = ($('#search').value || '').toLowerCase();
  const used = new Set();
  for (const f of S.proj.faces) for (const r of facePictures(f)) used.add(r);
  const add = (rel, thumb, extra, wh) => {
    if (q && !rel.toLowerCase().includes(q)) return;
    const d = h('div', {class: 'ris' + (used.has(rel) ? ' used' : '') + (S.resSel.includes(rel) ? ' sel' : ''),
                        draggable: 'true', title: rel},
      h('div', {class: 'th'}, thumb ? h('img', {src: picUrl(thumb), loading: 'lazy'}) : ''),
      h('div', {class: 'nm'}, baseName(rel)), wh ? h('div', {class: 'wh'}, wh) : null, extra || null);
    d.addEventListener('click', e => {
      if (e.ctrlKey || e.shiftKey) {
        S.resSel = S.resSel.includes(rel) ? S.resSel.filter(x => x !== rel) : S.resSel.concat([rel]);
      } else S.resSel = S.resSel[0] === rel && S.resSel.length === 1 ? [] : [rel];
      refreshRes(); refreshProps();
    });
    d.addEventListener('dblclick', () => {
      if (rel.endsWith('/')) dropList(rel, [60, 200]); else addElement('image', [0, 0], {image: rel});
    });
    d.addEventListener('dragstart', e => { e.dataTransfer.setData('text/pills', rel); });
    g.append(d);
  };
  const size = o => o.w ? o.w + '×' + o.h : '';
  for (const l of S.res.lists) add(l.path, l.frames.length ? l.path + l.frames[0] : null, h('span', {class: 'cnt'}, l.frames.length), size(l));
  for (const i of S.res.images) add(i.path, i.path, null, size(i));
  if (!S.res.lists.length && !S.res.images.length) g.append(h('div', {class: 'nota'}, t('res.empty')));
}

async function reloadRes() {
  if (!S.path) return;
  try {
    S.res = await api('/api/resources', {path: S.path});
    PIC.stamp++; PIC.cache = {};
    refreshRes(); refreshProps(); draw();
    toast(t('res.reloaded'));
  } catch (e) { fail(e); }
}

function readFileB64(file) {
  return new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1]);
    r.onerror = ko;
    r.readAsDataURL(file);
  });
}

async function importFiles(files) {
  if (!S.path) return;
  const out = {};
  for (const f of files) {
    if (!/\.png$/i.test(f.name)) continue;
    out['images/' + f.name.replace(/[\\/:*?"<>|]/g, '_')] = await readFileB64(f);
  }
  if (!Object.keys(out).length) return;
  try {
    S.res = await api('/api/png', {path: S.path, files: out});
    PIC.stamp++; PIC.cache = {};
    log(t('res.imported', Object.keys(out).length));
    refreshRes(); draw();
  } catch (e) { fail(e); }
}

async function makeList() {
  const singles = S.resSel.filter(r => !r.endsWith('/'));
  if (singles.length < 2) return toast(t('res.makelist.need'));
  const name = prompt(t('res.makelist.name'), 'list_' + baseName(singles[0]));
  if (!name) return;
  try {
    const r = await api('/api/make-list', {path: S.path, name: name, frames: singles});
    S.res = r.resources; S.resSel = [r.list];
    refreshRes(); refreshProps();
    log(t('res.makelist.done', r.list, singles.length));
  } catch (e) { fail(e); }
}

// ---------------------------------------------------------------- outline pictures (AOD)
// From the pictures of a list (or single ones) the same shapes with only their
// edge lit: same size and same place, so the AOD digits fall exactly on those
// of the face, and far fewer pixels are lit. Colours stay as they are.

// px: RGBA bytes, changed in place. What stays is the ink minus the ink eroded
// by th px; the last ring is weighted, so the inner edge is smooth. (The edge
// lies half a pixel from the centre of the first pixel without ink: hence + 1.)
// Out of the picture there is no ink: a shape that touches the border is closed.
function outlinePixels(px, w, h, th) {
  const a = new Float32Array(w * h), near = [], R = Math.ceil(th + 1);
  for (let i = 0; i < a.length; i++) a[i] = px[4 * i + 3] / 255;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const k = Math.min(1, th + 1 - Math.hypot(dx, dy));
    if (k > 0) near.push([dx, dy, k]);
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!a[i]) continue;
    let inner = 1;
    for (const [dx, dy, k] of near) {
      const X = x + dx, Y = y + dy;
      const v = X < 0 || Y < 0 || X >= w || Y >= h ? 0 : a[Y * w + X];
      inner = Math.min(inner, 1 - k * (1 - v));
      if (inner <= 0) break;
    }
    px[4 * i + 3] = Math.round(255 * a[i] * (1 - inner));
  }
}

function alphaSum(px) { let s = 0; for (let i = 3; i < px.length; i += 4) s += px[i]; return s; }

function loadPixels(rel) {
  return new Promise((ok, ko) => {
    const im = new Image();
    im.onload = () => {
      const c = h('canvas', {width: im.naturalWidth, height: im.naturalHeight});
      const x = c.getContext('2d', {willReadFrequently: true});
      x.drawImage(im, 0, 0);
      ok({rel: rel, c: c, x: x, data: x.getImageData(0, 0, c.width, c.height)});
    };
    im.onerror = () => ko(new Error(t('outl.unreadable', rel)));
    im.src = picUrl(rel);
  });
}

async function outlineDialog() {
  if (!S.path) return;
  const src = S.resSel.filter(r => !r.endsWith('/') || frames(r).length);
  if (!src.length) return toast(t('outl.need'), 4000);
  let pics;
  try { pics = await Promise.all(src.flatMap(r => r.endsWith('/') ? frames(r).map(loadPixels) : [loadPixels(r)])); }
  catch (e) { return fail(e); }
  // without transparency there is no shape to follow: only the border would stay
  const full = pics.find(p => { const d = p.data.data; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return false; return true; });
  if (full) return fail(new Error(t('outl.opaque', full.rel)));
  const th = h('input', {type: 'number', min: 0.5, max: 12, step: 0.5, value: 2});
  const suffix = h('input', {type: 'text', value: '_aod'});
  const view = h('div', {class: 'outl'}), note = h('div', {class: 'nota'});
  const make = () => {
    const n = Math.max(0.5, Math.min(12, +th.value || 2));
    let before = 0, after = 0;
    for (const p of pics) {
      const d = new ImageData(new Uint8ClampedArray(p.data.data), p.c.width, p.c.height);
      before += alphaSum(d.data);
      outlinePixels(d.data, d.width, d.height, n);
      after += alphaSum(d.data);
      p.x.putImageData(d, 0, 0);
    }
    const pct = before ? Math.round(100 * after / before) : 0;
    note.textContent = t('outl.lit', pct) + (pct > 85 ? ' ' + t('outl.thin') : '');
  };
  for (const p of pics.slice(0, 12)) view.append(p.c);
  th.addEventListener('input', make);
  const create = async () => {
    const sfx = suffix.value.trim().replace(/[\\/:*?"<>|.]/g, '_');
    if (!sfx) return toast(t('outl.suffix.need'));
    make();
    const target = r => r.endsWith('/') ? r.slice(0, -1) + sfx + '/' : r.replace(/\.png$/i, '') + sfx + '.png';
    const lists = src.filter(r => r.endsWith('/')).map(target), files = {};
    for (const p of pics) {
      const list = src.find(r => r.endsWith('/') && p.rel.startsWith(r));
      files[list ? target(list) + p.rel.slice(list.length) : target(p.rel)] = p.c.toDataURL('image/png').split(',')[1];
    }
    try {
      let r = await api('/api/font-images', {path: S.path, files: files, lists: lists});
      if (r.conflicts) {
        if (!confirm(t('fd.replace', r.conflicts.join('\n')))) return;
        r = await api('/api/font-images', {path: S.path, files: files, lists: lists, replace: true});
      }
      closeDialog();
      S.res = r.resources; S.resSel = src.map(target);
      PIC.stamp++; PIC.cache = {};
      refreshRes(); refreshProps(); draw();
      log(t('outl.done', r.written, S.resSel.join(', ')), 'ok');
      toast(t('outl.done', r.written, S.resSel.join(', ')), 4000);
    } catch (e) { fail(e); }
  };
  dialog(h('h2', {}, t('outl.title')),
    h('div', {class: 'nota'}, t('outl.note')),
    fieldRow(t('outl.width'), th), fieldRow(t('outl.suffix'), suffix), view, note,
    h('div', {class: 'end'}, h('button', {onclick: closeDialog}, t('dlg.cancel')),
      h('button', {class: 'primary', onclick: create}, t('fd.create'))));
  make();
}

// a list dropped on the face: digits if it has 10-12 pictures, else an image list
function dropList(rel, at) {
  const n = frames(rel).length;
  if (n >= 10 && n <= 12) addElement('number', at, {images: rel, data: 'hour', digits: 2, align: 'left', zeros: true, spacing: 0});
  else addElement('image_list', at, {images: rel, data: 'weather', thresholds: Array.from({length: n}, (_, i) => i)});
}

// ---------------------------------------------------------------- copy and paste
// The clipboard is a file kept by the server, not the system clipboard: it works
// between two windows (two watchfaces) and survives closing the page. Pasting
// into another watchface copies the pictures the elements need.

async function copySel(cut) {
  const els = selected().filter(x => x.type !== 'slot');
  if (!els.length) return;
  try {
    await api('/api/clip-copy', {path: S.path, elements: clone(els)});
    toast(t('clip.copied', els.length));
    if (cut === true) removeSel();
  } catch (e) { fail(e); }
}

async function paste() {
  const f = face();
  if (!f || f.verbatim) return;
  try {
    const r = await api('/api/clip-paste', {path: S.path});
    if (!r.elements.length) return toast(t('clip.empty'));
    pushUndo();
    const list = curList();
    let els = r.elements;
    if (f.aod) els = els.filter(x => x.type !== 'jump');
    S.sel = els.map(x => { list.push(x); return list.length - 1; });
    S.res = r.resources;
    if (r.copied) { PIC.stamp++; PIC.cache = {}; log(t('clip.pictures', r.copied)); }
    markMoving();
    toast(t('clip.pasted', els.length));
    refreshAll();
  } catch (e) { fail(e); }
}

// ---------------------------------------------------------------- canvas interaction

function canvasPoint(e) {
  const r = $('#canvas').getBoundingClientRect();
  return [Math.floor((e.clientX - r.left) / S.zoom), Math.floor((e.clientY - r.top) / S.zoom)];
}

function hit(p) {
  for (let i = S.boxes.length - 1; i >= 0; i--) {
    const b = S.boxes[i];
    if (b && p[0] >= b[0] && p[0] < b[0] + b[2] && p[1] >= b[1] && p[1] < b[1] + b[3]) return i;
  }
  return -1;
}

let drag = null;

function snap(v) { return S.grid > 1 ? Math.round(v / S.grid) * S.grid : v; }

function moveEls(indices, dx, dy, origin, gridX, gridY) {
  const list = curList(), f = face();
  if (gridX === undefined) gridX = gridY = true;
  indices.forEach((i, k) => {
    const el = list[i];
    const [ox, oy] = origin[k];
    // whole pixels only: the magnets can stick to the half-pixel centre of an odd-sized box
    const nx = Math.round(gridX ? snap(ox + dx) : ox + dx), ny = Math.round(gridY ? snap(oy + dy) : oy + dy);
    const ddx = nx - el.x, ddy = ny - el.y;
    el.x = nx; el.y = ny;
    // moving a slot moves its choices too: their positions are absolute
    if (el.type === 'slot' && !S.ctx && f.slots && f.slots[el.slot]) {
      for (const ch of f.slots[el.slot].choices) for (const c of ch.elements || []) { c.x += ddx; c.y += ddy; }
    }
  });
}

// --- magnets: while dragging, the edges and centres of the moving elements
// stick to those of the other elements and of the screen (pink lines).
// They win over the grid; Alt moves freely.
const MAGNET = 4;           // pixels of the screen

function unionBox(boxes) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const b of boxes) {
    if (!b) continue;
    x1 = Math.min(x1, b[0]); y1 = Math.min(y1, b[1]);
    x2 = Math.max(x2, b[0] + b[2]); y2 = Math.max(y2, b[1] + b[3]);
  }
  return x1 === Infinity ? null : [x1, y1, x2 - x1, y2 - y1];
}

function magnetTargets(skip) {
  const xs = [0, SCREEN[0] / 2, SCREEN[0]], ys = [0, SCREEN[1] / 2, SCREEN[1]];
  S.boxes.forEach((b, i) => {
    if (!b || skip.includes(i)) return;
    xs.push(b[0], b[0] + b[2] / 2, b[0] + b[2]);
    ys.push(b[1], b[1] + b[3] / 2, b[1] + b[3]);
  });
  return {xs: xs, ys: ys};
}

function magnet(box, dx, dy, targets) {
  const best = (vals, targets) => {
    let d = null;
    for (const v of vals) for (const tv of targets) {
      const diff = tv - v;
      if (Math.abs(diff) <= MAGNET && (d === null || Math.abs(diff) < Math.abs(d[0]))) d = [diff, tv];
    }
    return d;
  };
  const x = box[0] + dx, y = box[1] + dy;
  const bx = best([x, x + box[2] / 2, x + box[2]], targets.xs);
  const by = best([y, y + box[3] / 2, y + box[3]], targets.ys);
  return {dx: bx ? dx + bx[0] : dx, dy: by ? dy + by[0] : dy, lx: bx ? bx[1] : null, ly: by ? by[1] : null};
}

function setupCanvas() {
  const cv = $('#canvas');
  // double click on a complication: edit the choice shown on the face
  cv.addEventListener('dblclick', e => {
    if (!S.proj || face().verbatim || S.ctx) return;
    const i = hit(canvasPoint(e));
    const el = i >= 0 ? curList()[i] : null;
    if (el && el.type === 'slot') enterChoice(el.slot, Math.min(S.choice[slotKey(face(), el.slot)] || 0, face().slots[el.slot].choices.length - 1));
  });
  cv.addEventListener('mousedown', e => {
    if (!S.proj || face().verbatim) return;
    const p = canvasPoint(e);
    const i = hit(p);
    if (i < 0) { if (!e.shiftKey) { S.sel = []; S.sub = []; refreshList(); refreshProps(); draw(); } return; }
    if (e.shiftKey || e.ctrlKey) { selectEl(i, true); return; }
    if (!S.sel.includes(i)) selectEl(i, false);
    const list = curList();
    drag = {start: p, idx: S.sel.slice(), origin: S.sel.map(j => [list[j].x, list[j].y]), moved: false,
            box: unionBox(S.sel.map(j => S.boxes[j])), targets: magnetTargets(S.sel)};
  });
  window.addEventListener('mousemove', e => {
    if (!S.proj) return;
    const p = canvasPoint(e);
    if (p[0] >= 0 && p[1] >= 0 && p[0] < SCREEN[0] && p[1] < SCREEN[1]) $('#coord').textContent = p[0] + ', ' + p[1];
    if (!drag) return;
    const dx = p[0] - drag.start[0], dy = p[1] - drag.start[1];
    if (!drag.moved && (Math.abs(dx) + Math.abs(dy) < 2)) return;
    if (!drag.moved) { pushUndo(); drag.moved = true; }
    S.snapLines = null;
    if (e.altKey || !drag.box) {
      const g = S.grid; if (e.altKey) S.grid = 1;
      moveEls(drag.idx, dx, dy, drag.origin);
      S.grid = g;
    } else {
      const m = magnet(drag.box, dx, dy, drag.targets);
      moveEls(drag.idx, m.dx, m.dy, drag.origin, m.lx === null, m.ly === null);
      S.snapLines = {x: m.lx, y: m.ly};
    }
    draw();
  });
  window.addEventListener('mouseup', () => {
    if (drag && drag.moved) refreshProps();
    if (S.snapLines) { S.snapLines = null; draw(); }
    drag = null;
  });
  cv.addEventListener('dragover', e => { e.preventDefault(); cv.classList.add('drop'); });
  cv.addEventListener('dragleave', () => cv.classList.remove('drop'));
  cv.addEventListener('drop', e => {
    e.preventDefault(); cv.classList.remove('drop');
    if (!S.proj || face().verbatim) return;
    if (e.dataTransfer.files.length) return importFiles(e.dataTransfer.files);
    const rel = e.dataTransfer.getData('text/pills');
    if (!rel) return;
    const p = canvasPoint(e);
    if (rel.endsWith('/')) dropList(rel, p); else addElement('image', p, {image: rel});
  });
}

function nudge(dx, dy, e) {
  if (!S.sel.length) return;
  const st = e.shiftKey ? 1 : e.ctrlKey ? 10 : Math.max(1, S.grid);
  pushUndo();
  const list = curList();
  const g = S.grid; S.grid = 1;
  moveEls(S.sel, dx * st, dy * st, S.sel.map(i => [list[i].x, list[i].y]));
  S.grid = g;
  draw(); refreshProps();
}

// ---------------------------------------------------------------- values panel

function refreshValues() {
  const box = $('#valPanel'); box.innerHTML = '';
  const f = face();
  if (!f) return;
  const used = dataUsed(f.elements);
  for (const slot of f.slots || []) for (const ch of slot.choices) dataUsed(ch.elements, used);
  for (const id of ['hour', 'minute', 'weekday', 'day', 'month']) used.add(id);
  for (const id of Array.from(used)) {
    const d = CAT.dataById[id];
    if (!d || !d.sim) continue;
    const val = h('span', {class: 'val'}, simValue(id));
    const r = h('input', {type: 'range', min: d.sim.min, max: d.sim.max, step: d.sim.step || 1, value: simValue(id)});
    r.addEventListener('input', () => { S.values[id] = +r.value; val.textContent = r.value; draw(); });
    box.append(h('div', {class: 'v'}, h('label', {title: id}, loc(d.name)), r, val));
  }
  box.append(h('div', {}, h('button', {onclick: () => { S.values = {}; refreshValues(); draw(); }}, t('val.reset'))));
}

// ---------------------------------------------------------------- dialogs

function dialog(...content) {
  const d = $('#dialog'); d.innerHTML = '';
  d.append(...content);
  $('#veil').classList.add('on');
  const first = d.querySelector('input,button');
  if (first) first.focus();
}
function closeDialog() { $('#veil').classList.remove('on'); }

async function choose(kind, title, types) {
  try { return (await api('/api/choose', {kind: kind, title: title, types: types})).path; }
  catch (e) { fail(e); return ''; }
}

async function openDialog() {
  const st = await api('/api/state');
  const path = h('input', {type: 'text', value: S.path || ''});
  const recs = st.recent.map(p => h('div', {class: 'line'},
    h('button', {class: 'rec', onclick: () => { closeDialog(); openProject(p); }}, p),
    h('button', {title: t('dlg.newtab.tip'), onclick: () => { closeDialog(); openInNewTab(p); }}, '↗')));
  dialog(h('h2', {}, t('dlg.open.title')),
    ...(recs.length ? [h('div', {class: 'nota'}, t('dlg.recent')), ...recs] : []),
    h('div', {class: 'line'}, path, h('button', {onclick: async () => { const r = await choose('folder', t('dlg.open.title')); if (r) path.value = r; }}, t('dlg.browse'))),
    h('div', {class: 'end'}, h('button', {onclick: closeDialog}, t('dlg.cancel')),
      h('button', {title: t('dlg.newtab.tip'), onclick: () => { if (path.value.trim()) { closeDialog(); openInNewTab(path.value.trim()); } }}, t('dlg.newtab')),
      h('button', {class: 'primary', onclick: () => { closeDialog(); openProject(path.value.trim()); }}, t('dlg.open'))));
}

// every tab is an editor of its own: two tabs keep two watchfaces open
function openInNewTab(p) { window.open(location.origin + '/?p=' + encodeURIComponent(p), '_blank'); }

// reads project.json again from the disk: the changes not saved are lost (Ctrl+F5)
async function reopen() {
  if (!S.path) return openDialog();
  if (S.dirty && !confirm(t('dlg.reopen'))) return;
  const fi = S.face, se = S.sel.slice();
  try {
    loaded(await api('/api/open', {path: S.path}));
    if (fi < S.proj.faces.length) { S.face = fi; S.sel = se.filter(i => i < curList().length); refreshAll(); }
    toast(t('log.reopened'));
  } catch (e) { fail(e); }
}

function newDialog() {
  const name = h('input', {type: 'text', value: ''});
  const root = h('input', {type: 'text', value: S.path ? S.path.replace(/[\\/][^\\/]*$/, '') : ''});
  dialog(h('h2', {}, t('dlg.new.title')),
    fieldRow(t('dlg.new.name'), name),
    fieldRow(t('dlg.new.root'), h('div', {class: 'line'}, root, h('button', {onclick: async () => { const r = await choose('folder', t('dlg.new.root')); if (r) root.value = r; }}, t('dlg.browse')))),
    h('div', {class: 'nota'}, t('dlg.new.note')),
    h('div', {class: 'end'}, h('button', {onclick: closeDialog}, t('dlg.cancel')),
      h('button', {class: 'primary', onclick: async () => {
        if (!name.value.trim() || !root.value.trim()) return toast(t('dlg.new.need'));
        if (S.dirty && !confirm(t('dlg.unsaved'))) return;
        try { closeDialog(); loaded(await api('/api/new', {root: root.value.trim(), name: name.value.trim()})); }
        catch (e) { fail(e); }
      }}, t('dlg.create'))));
}

// A .bin: what it contains, and its pictures as PNG files, as the "File .bin"
// of Maker 10. It is never turned into a project: a face taken from a .bin is
// put together again here, from its pictures.
function binDialog() {
  const path = h('input', {type: 'text', value: binDialog.last || ''});
  const dest = h('input', {type: 'text'});
  const info = h('pre', {style: 'white-space:pre-wrap;color:#cfd2d8;font-size:12px;min-height:3em'});
  const clean = v => v.trim().replace(/^"|"$/g, '');
  const suggest = () => {
    const p = clean(path.value);
    if (!p) return;
    let base = p.replace(/\.bin$/i, '');
    // an official resource.bin: name the folder after the id of the face
    if (/[\\/]resource$/i.test(base)) base = base.replace(/[\\/][^\\/]*[\\/]resource$/i, '');
    dest.value = base + '_images';
  };
  const showInfo = async () => {
    try {
      const r = await api('/api/bin-info', {path: clean(path.value)});
      info.textContent = t('bin.info', r.name || '—', r.id, r.bytes, r.format, r.gear === 6 ? t('yes') : t('no')) + '\n' +
        r.faces.map((f, i) => t('bin.face', i + 1, f.aod ? ' ' + t('face.aod') : '', f.elements, f.images, f.lists, f.widgets)).join('\n');
      if (r.scripts.length) info.append(h('div', {style: 'color:var(--acc2);font-weight:bold;margin-top:6px'}, '⚠ ' + t('xwarn.scripts', ...r.scripts)));
    } catch (e) { info.textContent = e.message; }
  };
  const picked = () => { binDialog.last = clean(path.value); suggest(); showInfo(); };
  path.addEventListener('change', picked);
  const go = h('button', {class: 'primary', onclick: async () => {
    const p = clean(path.value), d = clean(dest.value);
    if (!p || !d) return toast(t('dlg.bin.need'));
    go.disabled = true; go.textContent = t('dlg.bin.working');
    try {
      const r = await api('/api/extract-bin', {path: p, dest: d});
      closeDialog();
      log(t('bin.extracted', r.images, r.lists, r.frames, r.faces, r.folder), 'ok');
      log(t('bin.extracted.how') + (r.faces > 1 ? ' ' + t('bin.extracted.faces') : ''));
      for (const w of r.warnings || []) log('! ' + w, 'warn');
      $('#foot').classList.add('logon');
      toast(t('bin.extracted.short', r.images + r.frames + r.previews));
      api('/api/show', {path: r.folder}).catch(() => {});
    } catch (e) { go.disabled = false; go.textContent = t('dlg.bin.extract'); fail(e); }
  }}, t('dlg.bin.extract'));
  dialog(h('h2', {}, t('dlg.bin.title')),
    h('div', {class: 'nota'}, t('dlg.bin.note')),
    h('div', {class: 'line'}, path, h('button', {onclick: async () => {
      const r = await choose('file', t('dlg.bin.title'), [['bin', '*.bin']]);
      if (r) { path.value = r; picked(); }
    }}, t('dlg.browse'))),
    info,
    fieldRow(t('dlg.bin.dest'), h('div', {class: 'line'}, dest, h('button', {onclick: async () => {
      // a folder chosen by hand gets its own sub-folder: the pictures never spill into it
      const r = await choose('folder', t('dlg.bin.dest'));
      if (!r) return;
      const leaf = clean(dest.value).split(/[\\/]/).pop() || 'images';
      dest.value = r.replace(/[\\/]+$/, '') + (r.includes('\\') ? '\\' : '/') + leaf;
    }}, t('dlg.browse')))),
    h('div', {class: 'end'}, h('button', {onclick: closeDialog}, t('dlg.cancel')), go));
  if (path.value) picked();
}

// ---------------------------------------------------------------- open, save, compile

async function openProject(path) {
  if (!path) return;
  if (S.dirty && !confirm(t('dlg.unsaved'))) return;
  try { loaded(await api('/api/open', {path: path})); } catch (e) { fail(e); }
}

function loaded(r) {
  S.path = r.path; S.proj = r.project; S.res = r.resources;
  S.face = 0; S.ctx = null; S.sel = []; S.sub = []; S.undo = []; S.redo = []; S.choice = {}; S.resSel = [];
  PIC.path = S.path; PIC.cache = {}; PIC.stamp++;
  markMoving();
  setDirty(false);
  document.title = 'Pills Maker · ' + (S.proj.name || '');
  log(t('log.opened', r.path));
  refreshAll();
}

// pictures written with the project: face previews and the pictures of the
// complication menu (each choice drawn alone, at 63 % of the slot). The frame, empty, is
// as large as the slot: it seems to be what the finger must hit in the gear menu. At 63 %
// a small slot was hard to pick; as large as the slot, as in the official Band 11 faces,
// it is easy (wrist, Band 11, 29/12/2026).
async function makePreviews() {
  const pngs = {};
  // no preview is made for the AOD: forget one of ours whose file is gone
  for (const f of S.proj.faces) {
    if (f.aod && !f.verbatim && autoPicture(f.preview) && !S.res.images.some(x => x.path === f.preview)) delete f.preview;
  }
  if (!S.previews) return pngs;
  for (const [i, f] of S.proj.faces.entries()) {
    if (f.verbatim || f.aod) continue;
    const rel = f.preview || 'images/preview_' + (i + 1) + '.png';
    pngs[rel] = renderPreview(f);
    f.preview = rel;
    for (const [n, slot] of (f.slots || []).entries()) {
      const z = slotZone(f, n);
      for (const [k, ch] of slot.choices.entries()) {
        const pv = renderChoicePreview(f, n, ch);
        if (!pv) continue;
        const r1 = 'images/slot_' + (i + 1) + slotName(n) + (k + 1) + '.png';
        pngs[r1] = pv.png; ch.preview = r1;
        // the frame: made the first time, and made again if our own transparent one went
        // missing or if the zone has another size now
        const fr = 'images/slot_' + (i + 1) + slotName(n) + '_frame.png';
        if (!ch.frame || (ch.frame === fr && !pngs[fr] && await staleFrame(fr, z[2], z[3]))) {
          pngs[fr] = transparentPng(z[2], z[3]); ch.frame = fr;
        }
        if (ch.app && ch.app !== 4 && z) ch.touch = [z[2], z[3]];
        if (!ch.app || ch.app === 4) delete ch.touch;
      }
    }
  }
  return pngs;
}

// Our own frame has to be made again: it is missing, or it is empty (transparent) and
// not w×h. A frame drawn by hand over ours is kept.
async function staleFrame(rel, w, h) {
  const im = S.res.images.find(x => x.path === rel);
  if (!im) return true;
  if (im.w === w && im.h === h) return false;
  try {
    const px = (await loadPixels(rel)).data.data;
    for (let i = 3; i < px.length; i += 4) if (px[i]) return false;
  } catch (e) { /* unreadable: make it again */ }
  return true;
}

async function save() {
  if (!S.proj) return false;
  try {
    const pngs = await makePreviews();
    const r = await api('/api/save', {path: S.path, project: S.proj, pngs: pngs});
    S.res = r.resources;
    PIC.cache = {}; PIC.stamp++;
    setDirty(false);
    log(t('log.saved', S.path));
    toast(t('log.saved.short'));
    refreshRes(); refreshProps(); draw();
    return true;
  } catch (e) { fail(e); return false; }
}

async function compile() {
  if (!S.proj) return;
  if (!await save()) return;
  try {
    const r = await api('/api/compile', {path: S.path});
    for (const w of r.warnings) log('! ' + w, 'warn');
    log(t('log.compiled', r.bin, r.bytes), 'ok');
    toast(t('log.compiled.short', Math.round(r.bytes / 1024)));
    if (r.warnings.length) $('#foot').classList.add('logon');
  } catch (e) { fail(e); }
}

// ---------------------------------------------------------------- language

async function setupLang(st) {
  const sel = $('#lang');
  sel.innerHTML = '';
  for (const [code, name] of st.languages) sel.append(h('option', {value: code}, name));
  const want = st.lang || ((navigator.language || 'en').slice(0, 2) === 'it' ? 'it' : 'en');
  sel.value = st.languages.some(l => l[0] === want) ? want : 'en';
  await loadLang(sel.value);
  sel.addEventListener('change', async () => {
    await loadLang(sel.value);
    api('/api/settings', {lang: sel.value}).catch(() => {});
    refreshAll();
  });
}

// ---------------------------------------------------------------- everything

function refreshAll() {
  refreshHeader(); refreshList(); refreshProps(); refreshRes(); refreshValues(); draw();
}

async function main() {
  const st = await api('/api/state');
  S.version = st.version;
  await setupLang(st);
  await loadCatalogs();
  // MiSans for the preview of the numbers in the band font, if it is installed
  loadBandFonts().then(() => { draw(); if (selected().some(e => bandFont(e))) refreshProps(); }).catch(() => {});
  PIC.onload = () => {
    clearTimeout(main.tm);
    main.tm = setTimeout(() => { draw(); const b = $('#checks'); if (b) fillChecks(b); }, 30);
  };
  setZoom();
  setupCanvas();
  $('#bOpen').onclick = openDialog;
  $('#bNew').onclick = newDialog;
  $('#bBin').onclick = binDialog;
  $('#bSave').onclick = save;
  $('#bCompile').onclick = compile;
  $('#bFolder').onclick = () => S.path && api('/api/show', {path: S.path}).catch(fail);
  // the manual, from the disk (works offline): Italian for the Italian interface, else English
  $('#bHelp').onclick = () => window.open('/manual/' + (I18N.code === 'it' ? 'manuale.md' : 'manual.md'), 'pills-manual');
  $('#bUndo').onclick = () => restore(S.undo, S.redo);
  $('#bRedo').onclick = () => restore(S.redo, S.undo);
  $('#bAdd').onclick = addMenu;
  $('#bDup').onclick = duplicate;
  $('#bDel').onclick = removeSel;
  $('#bUp').onclick = () => moveLayer(1);
  $('#bDown').onclick = () => moveLayer(-1);
  $('#bImport').onclick = () => $('#fileInput').click();
  $('#fileInput').onchange = e => { importFiles(e.target.files); e.target.value = ''; };
  $('#bMakeList').onclick = makeList;
  $('#bOutline').onclick = outlineDialog;
  // "Digits from a font", in a tab of its own, on this project (web/font.html)
  $('#bFont').onclick = () => window.open('/web/font.html' + (S.path ? '?p=' + encodeURIComponent(S.path) : ''),
                                          'pills-font');
  $('#bImgFolder').onclick = () => S.path && api('/api/show', {path: S.path + '/images'}).catch(fail);
  $('#bRefresh').onclick = reloadRes;
  $('#search').oninput = refreshRes;
  $('#zoom').onchange = e => { S.zoom = +e.target.value; setZoom(); };
  $('#grid').onchange = e => { S.grid = +e.target.value; };
  $('#chkEdges').onchange = e => { S.edges = e.target.checked; draw(); };
  $('#overlay').onchange = e => { S.overlay = e.target.value; draw(); };
  $('#chkGuides').onchange = e => { S.guides = e.target.checked; draw(); };
  $('#bCopy').onclick = copySel;
  $('#bPaste').onclick = paste;
  $('#chkClock').onchange = e => { S.clock = e.target.checked; refreshValues(); draw(); };
  $('#chkLive').onchange = e => { S.live = e.target.checked; draw(); };
  $('#chkFull').onchange = e => { S.full = e.target.checked; draw(); };
  $('#logBar').onclick = () => { $('#foot').classList.toggle('logon'); $('#foot').classList.remove('valon'); };
  $('#valBar').onclick = () => { $('#foot').classList.toggle('valon'); $('#foot').classList.remove('logon'); };
  const rb = $('#resBox');
  rb.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); rb.classList.add('drop'); } });
  rb.addEventListener('dragleave', () => rb.classList.remove('drop'));
  rb.addEventListener('drop', e => { e.preventDefault(); rb.classList.remove('drop'); importFiles(e.dataTransfer.files); });
  document.addEventListener('keydown', e => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (e.ctrlKey && e.key === 's') { e.preventDefault(); save(); return; }
    if (e.key === 'F5') { e.preventDefault(); if (e.ctrlKey) reopen(); else reloadRes(); return; }
    // Esc closes a dialog also while typing in it
    if (e.key === 'Escape' && $('#veil').classList.contains('on')) { closeDialog(); return; }
    if (typing || $('#veil').classList.contains('on')) return;
    if (e.ctrlKey && e.key === 'z') { e.preventDefault(); restore(S.undo, S.redo); }
    else if (e.ctrlKey && e.key === 'y') { e.preventDefault(); restore(S.redo, S.undo); }
    else if (e.ctrlKey && e.key === 'd') { e.preventDefault(); duplicate(); }
    else if (e.ctrlKey && e.key === 'a') { e.preventDefault(); S.sel = curList().map((_, i) => i); S.sub = []; refreshList(); refreshProps(); draw(); }
    else if (e.ctrlKey && e.key === 'c') { e.preventDefault(); copySel(false); }
    else if (e.ctrlKey && e.key === 'x') { e.preventDefault(); copySel(true); }
    else if (e.ctrlKey && e.key === 'v') { e.preventDefault(); paste(); }
    else if (e.key === 'Delete') removeSel();
    else if (e.key === 'Escape') {
      closeDialog(); closeMenu();
      if (S.ctx && !S.sel.length) S.ctx = null;
      S.sel = []; S.sub = []; refreshAll();
    }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); nudge(-1, 0, e); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); nudge(1, 0, e); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); nudge(0, -1, e); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); nudge(0, 1, e); }
  });
  window.addEventListener('beforeunload', e => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
  // pictures written into this project by "Digits from a font": read them again
  try {
    S.channel = new BroadcastChannel('pills-maker');
    S.channel.onmessage = e => {
      const m = e.data || {};
      if (m.type === 'images' && S.path && m.path === S.path) reloadRes();
    };
  } catch (e) { /* a browser without BroadcastChannel: the ↻ button does it */ }
  refreshAll();
  log(t('log.ready', S.version));
  requestAnimationFrame(tick);
  const want = new URLSearchParams(location.search).get('p');
  if (want) openProject(want);
  else if (st.recent.length) openDialog();
}

main().catch(fail);
