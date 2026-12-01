'use strict';
/* ============ Utilidades generales ============ */

const $ = (s, r = document) => r.querySelector(s);

/* Crea elementos sin usar innerHTML (así nada de lo que escribas puede romper la app) */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  let valueProp;
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') valueProp = v;
    else if (k === 'checked' || k === 'selected') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  kids.flat(Infinity).forEach(c => {
    if (c === null || c === undefined || c === false) return;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  });
  if (valueProp !== undefined) el.value = valueProp;
  return el;
}

const money = n => (Number(n) || 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
const num = v => { const n = parseFloat(String(v === null || v === undefined ? '' : v).replace(',', '.')); return isNaN(n) ? 0 : n; };
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const pad2 = n => String(n).padStart(2, '0');
const monthKey = iso => { const d = new Date(iso); return d.getFullYear() + '-' + pad2(d.getMonth() + 1); };
const dayKey = iso => { const d = new Date(iso); return monthKey(iso) + '-' + pad2(d.getDate()); };
const fmtDateTime = iso => new Date(iso).toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const fmtDate = iso => new Date(iso).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });

/* Aviso corto abajo */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

/* Ventana que sube desde abajo */
let modalCloseCb = null;
function openModal(title, body, buttons = []) {
  const m = $('#modal');
  modalCloseCb = null;
  m.replaceChildren(
    h('div', { class: 'sheet' },
      h('div', { class: 'sheet-head' },
        h('h3', {}, title),
        h('button', { class: 'icon-btn', onclick: closeModal, 'aria-label': 'Cerrar' }, '✕')),
      h('div', { class: 'sheet-body' }, body),
      buttons.length ? h('div', { class: 'sheet-foot' }, buttons.map(b =>
        h('button', {
          class: 'btn ' + (b.class || ''),
          onclick: async () => { const r = await b.onClick(); if (r !== false) closeModal(); }
        }, b.label))) : null));
  m.onclick = e => { if (e.target === m) closeModal(); };
  m.classList.remove('hidden');
  document.body.classList.add('noscroll');
}

function closeModal() {
  const cb = modalCloseCb;
  modalCloseCb = null;
  $('#modal').classList.add('hidden');
  $('#modal').replaceChildren();
  if ($('#lock').classList.contains('hidden')) document.body.classList.remove('noscroll');
  if (cb) cb();
}

function confirmBox(msg, okLabel = 'Confirmar', danger = false) {
  return new Promise(res => {
    let done = false;
    const fin = v => { if (!done) { done = true; res(v); } };
    openModal('Confirmar', h('p', {}, msg), [
      { label: 'Cancelar', onClick: () => fin(false) },
      { label: okLabel, class: danger ? 'danger' : 'primary', onClick: () => fin(true) }
    ]);
    modalCloseCb = () => fin(false);
  });
}

function download(name, text, mime = 'text/plain') {
  const blob = new Blob([text], { type: mime + ';charset=utf-8' });
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

async function copyText(t) {
  try { await navigator.clipboard.writeText(t); }
  catch (e) {
    const ta = h('textarea', { value: t });
    document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove();
  }
}

/* Los circulitos de sellos, igual que la tarjeta física */
function stampsView(n, goal, big) {
  return h('div', { class: 'stamps' + (big ? ' big' : '') },
    Array.from({ length: goal }, (_, i) => h('span', { class: 'stamp' + (i < n ? ' on' : '') }, i < n ? '✓' : i + 1)));
}

function field(label, input, hint) {
  return h('label', { class: 'field' }, h('span', { class: 'lbl' }, label), input, hint ? h('small', { class: 'muted' }, hint) : null);
}
