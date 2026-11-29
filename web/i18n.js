'use strict';
// Interface texts: lang/<code>.txt, one "key = text" per line (see pills/i18n.py).
const I18N = {code: 'en', texts: {}, en: {}};

function parseLang(txt) {
  const out = {};
  for (const line of txt.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#') || !line.includes('=')) continue;
    const i = line.indexOf('=');
    out[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/\\n/g, '\n');
  }
  return out;
}

async function loadLang(code) {
  const get = async c => {
    try { const r = await fetch('/lang/' + c + '.txt'); return r.ok ? parseLang(await r.text()) : {}; }
    catch (e) { return {}; }
  };
  I18N.en = await get('en');
  I18N.texts = code === 'en' ? I18N.en : await get(code);
  I18N.code = code;
  document.documentElement.lang = code;
  applyLang();
}

function t(key, ...args) {
  let s = I18N.texts[key] ?? I18N.en[key] ?? key;
  return s.replace(/\{(\d+)\}/g, (m, n) => args[n] ?? m);
}

// static texts of the page: data-t (content), data-tt (tooltip), data-tp (placeholder)
function applyLang(root) {
  root = root || document;
  root.querySelectorAll('[data-t]').forEach(e => { e.textContent = t(e.dataset.t); });
  root.querySelectorAll('[data-tt]').forEach(e => { e.title = t(e.dataset.tt); });
  root.querySelectorAll('[data-tp]').forEach(e => { e.placeholder = t(e.dataset.tp); });
}

// a label in the user's language from {en:..., it:...}
function loc(obj) {
  if (!obj) return '';
  return obj[I18N.code] || obj.en || Object.values(obj)[0] || '';
}
