'use strict';
/* ============ Datos y reglas del negocio ============ */

const DB_KEY = 'alexdetailing_v1';
let DB = null;

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const nowISO = () => new Date().toISOString();
const round3 = n => Math.round(n * 1000) / 1000;

const inv = id => DB.inventory.find(i => i.id === id);
const cat = id => DB.catalog.find(c => c.id === id);
const client = id => DB.clients.find(c => c.id === id);
const unitCost = i => (i.content > 0 ? i.cost / i.content : 0);
const sizeIdx = v => { const n = parseInt(v, 10); return n >= 0 && n < DB.settings.sizes.length ? n : 1; };

/* ---------- Datos iniciales (edita precios en Catálogo e Inventario) ---------- */
function defaultData() {
  return {
    v: 1,
    settings: { pin: null, salt: null, pinLen: 4, bio: null, prefix: 'AD-', nextFolio: 1, gas: 0, goal: 10, name: 'Alex Detailing',
      hourRate: 0, sizes: ['Pequeño', 'Mediano', 'Grande', 'Extra grande'], sizeFactor: [1, 1, 1, 1], sheetUrl: '', sheetToken: '', lastSync: '' },
    clients: [],
    cards: [],
    inventory: [
      { id: 'i_shampoo', name: 'Shampoo', unit: 'ml', content: 1000, cost: 0, stock: 1000 }
    ],
    catalog: [
      { id: 'c_basico', name: 'Básico exterior', kind: 'paquete', stamp: true, price: 0, prices: [0, 0, 0, 0], bySize: true, hours: 3, includes: 'Lavado exterior', recipe: [{ itemId: 'i_shampoo', qty: 30 }], active: true },
      { id: 'c_completo', name: 'Completo', kind: 'paquete', stamp: true, price: 0, prices: [0, 0, 0, 0], bySize: true, hours: 5, includes: 'Lavado exterior e interior', recipe: [], active: true },
      { id: 'c_premium', name: 'Premium', kind: 'paquete', stamp: true, price: 0, prices: [0, 0, 0, 0], bySize: true, hours: 7, includes: 'Completo con acabado extra', recipe: [], active: true },
      { id: 'c_vidrio', name: 'Limpieza de cristal', kind: 'extra', stamp: false, price: 0, prices: [0, 0, 0, 0], bySize: true, hours: 0, includes: 'Limpieza de cristales', recipe: [], active: true },
      { id: 'c_faros', name: 'Restauración de faros', kind: 'extra', stamp: false, price: 0, prices: [0, 0, 0, 0], bySize: false, hours: 0, includes: '', recipe: [], active: true }
    ],
    services: [],
    log: []
  };
}

function loadDB() {
  const raw = localStorage.getItem(DB_KEY);
  if (raw) {
    try { DB = JSON.parse(raw); }
    catch (e) { localStorage.setItem(DB_KEY + '_dañado', raw); DB = defaultData(); }
  } else DB = defaultData();
  fillMissing();
  DB.clients.forEach(recalcClient);
  saveDB(true);
}

function fillMissing() {
  const d = defaultData();
  for (const k of Object.keys(d)) if (DB[k] === undefined) DB[k] = d[k];
  for (const k of Object.keys(d.settings)) if (DB.settings[k] === undefined) DB.settings[k] = d.settings[k];
  // Mejoras nuevas: precios por tamaño, horas y tamaño del cliente
  DB.catalog.forEach(c => {
    if (!Array.isArray(c.prices)) { c.prices = [0, 1, 2, 3].map(() => num(c.price)); c.bySize = !c.custom; }
    if (c.hours === undefined) c.hours = { c_basico: 3, c_completo: 5, c_premium: 7 }[c.id] || 0;
    if (!Array.isArray(c.hoursBySize)) c.hoursBySize = [0, 1, 2, 3].map(() => num(c.hours));
  });
  if (!DB.catalog.some(c => c.id === 'c_faros')) DB.catalog.push({ id: 'c_faros', name: 'Restauración de faros', kind: 'extra', stamp: false, price: 0, prices: [0, 0, 0, 0], bySize: false, hours: 0, includes: '', recipe: [], active: true });
  DB.clients.forEach(c => { if (c.size === undefined) c.size = 1; });
}

function saveDB(quiet) {
  localStorage.setItem(DB_KEY, JSON.stringify(DB));
  if (!quiet && typeof queueSync === 'function') queueSync();   // avisa a Google Sheets
}

function logOp(action, detail) {
  DB.log.unshift({ ts: nowISO(), action, detail: detail || '' });
  if (DB.log.length > 500) DB.log.length = 500;
}

/* ---------- Folios (nunca se repiten) ---------- */
const folioFormat = n => DB.settings.prefix + String(n).padStart(5, '0');
const folioTaken = f => DB.cards.some(c => c.folio.toUpperCase() === f.toUpperCase());

function peekFolio() {
  let n = DB.settings.nextFolio;
  while (folioTaken(folioFormat(n))) n++;
  return folioFormat(n);
}

function takeFolio(custom) {
  if (custom && custom.trim()) {
    const f = custom.trim().toUpperCase();
    if (folioTaken(f)) throw new Error('Ese folio ya existe. Usa otro.');
    const m = f.match(/^(.*?)(\d+)$/);
    if (m && m[1] === DB.settings.prefix) {
      const n = parseInt(m[2], 10);
      if (n >= DB.settings.nextFolio) DB.settings.nextFolio = n + 1;
    }
    return f;
  }
  let n = DB.settings.nextFolio;
  while (folioTaken(folioFormat(n))) n++;
  DB.settings.nextFolio = n + 1;
  return folioFormat(n);
}

/* ---------- Clientes y tarjetas ---------- */
function recalcClient(c) {
  // Los sellos y premios se calculan siempre desde los servicios: así nunca se descuadran.
  const goal = DB.settings.goal;
  let total = c.baseStamps || 0, redeemed = 0;
  DB.services.forEach(s => {
    if (s.clientId !== c.id || s.voided) return;
    total += s.stampGiven || 0;
    if (s.type === 'canje') redeemed++;
  });
  c.stamps = total % goal;
  c.premios = Math.floor(total / goal) - redeemed;
  return c;
}

function cleanPhone(p) {
  const d = String(p || '').replace(/\D/g, '');
  if (d && d.length < 10) throw new Error('El teléfono debe tener 10 dígitos');
  return d;
}

function addClient({ name, phone, car, notes, baseStamps, folio, size }) {
  name = (name || '').trim();
  if (name.length < 2) throw new Error('Escribe el nombre del cliente');
  phone = cleanPhone(phone);
  if (phone && DB.clients.some(c => c.phone === phone)) throw new Error('Ya hay un cliente con ese teléfono');
  const base = Math.max(0, Math.min(DB.settings.goal - 1, parseInt(baseStamps, 10) || 0));
  const c = { id: uid(), name, phone, car: (car || '').trim(), notes: (notes || '').trim(), baseStamps: base, size: sizeIdx(size), stamps: 0, premios: 0, createdAt: nowISO(), folio: null };
  const f = takeFolio(folio);
  DB.cards.push({ folio: f, clientId: c.id, active: true, createdAt: nowISO(), reason: 'alta' });
  c.folio = f;
  DB.clients.push(c);
  recalcClient(c);
  logOp('Cliente nuevo', c.name + ' · ' + f);
  saveDB();
  return c;
}

function updateClient(id, { name, phone, car, notes, size }) {
  const c = client(id);
  name = (name || '').trim();
  if (name.length < 2) throw new Error('Escribe el nombre del cliente');
  phone = cleanPhone(phone);
  if (phone && DB.clients.some(x => x.id !== id && x.phone === phone)) throw new Error('Ya hay otro cliente con ese teléfono');
  Object.assign(c, { name, phone, car: (car || '').trim(), notes: (notes || '').trim(), size: sizeIdx(size === undefined ? c.size : size) });
  logOp('Cliente editado', c.name);
  saveDB();
  return c;
}

function replaceCard(id, customFolio) {
  const c = client(id);
  const nf = takeFolio(customFolio);          // si el folio está repetido, falla antes de cambiar nada
  const old = DB.cards.find(k => k.folio === c.folio && k.active);
  if (old) { old.active = false; old.deactivatedAt = nowISO(); old.replacedBy = nf; }
  DB.cards.push({ folio: nf, clientId: id, active: true, createdAt: nowISO(), reason: 'reposición de ' + c.folio });
  const prev = c.folio;
  c.folio = nf;
  logOp('Reposición de tarjeta', c.name + ': ' + prev + ' → ' + nf);
  saveDB();
  return nf;
}

function searchClients(q) {
  q = norm(q);
  const digits = q.replace(/\D/g, '');
  const sorted = DB.clients.slice().sort((a, b) => a.name.localeCompare(b.name, 'es'));
  if (!q) return sorted;
  return sorted.filter(c =>
    norm(c.name).includes(q) ||
    (digits.length >= 3 && c.phone.includes(digits)) ||
    DB.cards.some(k => k.clientId === c.id && norm(k.folio).includes(q)));
}

/* ---------- Inventario ---------- */
function saveInvItem(d) {
  const name = (d.name || '').trim();
  if (!name) throw new Error('Escribe el nombre del artículo');
  const content = num(d.content), cost = Math.max(0, num(d.cost));
  if (content <= 0) throw new Error('Escribe cuánto trae la presentación (ejemplo: 1000 ml)');
  let it = d.id && inv(d.id);
  if (it) {
    Object.assign(it, { name, unit: d.unit, content, cost, stock: d.stock === '' ? it.stock : num(d.stock) });
  } else {
    it = { id: 'i_' + uid(), name, unit: d.unit, content, cost, stock: d.stock === '' || d.stock === undefined ? content : num(d.stock) };
    DB.inventory.push(it);
  }
  logOp('Inventario', name);
  saveDB();
  return it;
}

function restock(id, packs, cost) {
  const i = inv(id);
  packs = num(packs);
  if (packs <= 0) throw new Error('Escribe cuántas presentaciones compraste');
  i.stock = round3(i.stock + packs * i.content);
  if (cost !== '' && cost !== undefined) i.cost = Math.max(0, num(cost));
  logOp('Reabastecido', i.name + ' +' + packs * i.content + ' ' + i.unit);
  saveDB();
}

function deleteInvItem(id) {
  const used = DB.catalog.find(c => (c.recipe || []).some(r => r.itemId === id));
  if (used) throw new Error('Este artículo está en la receta de "' + used.name + '". Quítalo de ahí primero.');
  DB.inventory = DB.inventory.filter(i => i.id !== id);
  logOp('Artículo eliminado', id);
  saveDB();
}

/* ---------- Catálogo de servicios (paquetes con sello y extras sin sello) ---------- */
function saveCatalogItem(d) {
  const name = (d.name || '').trim();
  if (!name) throw new Error('Escribe el nombre del servicio');
  if (DB.catalog.some(c => c.id !== d.id && c.active !== false && norm(c.name) === norm(name)))
    throw new Error('Ya tienes un servicio con ese nombre');
  const recipe = (d.recipe || []).filter(r => r.itemId && num(r.qty) > 0).map(r => ({ itemId: r.itemId, qty: num(r.qty) }));
  const fields = {
    name, price: Math.max(0, num(d.price)), prices: [0, 1, 2, 3].map(i => Math.max(0, num((d.prices || [])[i]))),
    bySize: !!d.bySize, hours: Math.max(0, num(d.hours)), hoursBySize: [0, 1, 2, 3].map(i => Math.max(0, num((d.hoursBySize || [])[i]))), stamp: !!d.stamp, kind: d.stamp ? 'paquete' : 'extra',
    includes: (d.includes || '').trim(), recipe, active: d.active !== false
  };
  let it = d.id && cat(d.id);
  if (it) Object.assign(it, fields);
  else { it = { id: 'c_' + uid(), ...fields, custom: true }; DB.catalog.push(it); }
  logOp('Catálogo', name + ' · ' + money(fields.price));
  saveDB();
  return it;
}

/* Cuánto producto gasta un cobro (según la receta de cada servicio) */
function calcConsumption(lines, size) {
  const map = {};
  lines.forEach(l => {
    const c = l.catalogId && cat(l.catalogId);
    if (!c) return;
    const m = c.bySize ? ((DB.settings.sizeFactor || [])[size] || 1) : 1;
    (c.recipe || []).forEach(r => { map[r.itemId] = (map[r.itemId] || 0) + r.qty * (l.qty || 1) * m; });
  });
  return Object.entries(map).map(([itemId, qty]) => {
    const i = inv(itemId);
    return { itemId, qty: round3(qty), cost: i ? qty * unitCost(i) : 0 };
  });
}

/* Cuánto te cuesta un servicio: producto que gasta + tu trabajo por horas */
function itemCosts(c, size) {
  const f = c.bySize ? ((DB.settings.sizeFactor || [])[size] || 1) : 1;
  const prod = (c.recipe || []).reduce((a, r) => { const i = inv(r.itemId); return a + (i ? num(r.qty) * unitCost(i) : 0); }, 0) * f;
  const hrs = c.bySize && c.hoursBySize ? num(c.hoursBySize[size]) : num(c.hours);
  const labor = hrs * num(DB.settings.hourRate);
  return { prod, labor, total: prod + labor };
}
const priceFor = (c, size) => (c.bySize ? num((c.prices || [])[size]) : num(c.price));

/* ---------- Cobros ---------- */
function registerService({ clientId, lines, gas, type, note, size }) {
  const c = client(clientId);
  if (!c) throw new Error('Elige un cliente');
  if (!lines.length) throw new Error('Agrega al menos un servicio');
  recalcClient(c);
  if (type === 'canje' && c.premios < 1) throw new Error('Este cliente no tiene premios pendientes');

  const items = lines.map(l => ({
    catalogId: l.catalogId || null, name: l.name,
    price: Math.max(0, num(l.price)), qty: Math.max(1, parseInt(l.qty, 10) || 1),
    stamp: !!l.stamp, premio: !!l.premio
  }));
  const sum = items.reduce((a, i) => a + i.price * i.qty, 0);
  const total = type === 'cortesia' ? 0 : sum;
  const consumption = calcConsumption(items, size);
  const productCost = consumption.reduce((a, x) => a + x.cost, 0);
  gas = Math.max(0, num(gas));
  // Solo un sello por visita, y solo si hay un paquete con sello cobrado. Los extras (vidrios, etc.) no suman sello.
  const stampGiven = type === 'normal' && items.some(i => i.stamp && i.price > 0) ? 1 : 0;
  const gavePremio = !!stampGiven && c.stamps + 1 >= DB.settings.goal;

  const svc = {
    id: uid(), ts: nowISO(), clientId: c.id, clientName: c.name, folio: c.folio, items, type,
    total, gas, productCost, gain: total - gas - productCost, stampGiven, gavePremio,
    consumption, size: sizeIdx(size), note: (note || '').trim(), voided: false
  };
  consumption.forEach(x => { const i = inv(x.itemId); if (i) i.stock = round3(i.stock - x.qty); });
  DB.services.push(svc);
  DB.settings.gas = gas;
  c.size = sizeIdx(size);
  recalcClient(c);
  logOp('Cobro', c.name + ' · ' + money(total));
  saveDB();
  return svc;
}

function voidService(id, reason) {
  const s = DB.services.find(x => x.id === id);
  if (!s) throw new Error('No encontré ese servicio');
  if (s.voided) throw new Error('Ese servicio ya estaba anulado');
  const c = client(s.clientId);
  s.voided = true;
  recalcClient(c);
  if (c.premios < 0) {                          // el premio que dio este servicio ya se canjeó
    s.voided = false;
    recalcClient(c);
    throw new Error('Este servicio completó un premio que ya se canjeó. Anula primero el canje.');
  }
  s.voidedAt = nowISO();
  s.voidReason = (reason || '').trim();
  s.consumption.forEach(x => { const i = inv(x.itemId); if (i) i.stock = round3(i.stock + x.qty); });
  logOp('Servicio anulado', s.clientName + ' · ' + money(s.total) + (s.voidReason ? ' · ' + s.voidReason : ''));
  saveDB();
}

/* ---------- Totales ---------- */
function statsFor(filterFn) {
  const list = DB.services.filter(s => !s.voided && filterFn(s));
  const sum = k => list.reduce((a, s) => a + (s[k] || 0), 0);
  return { n: list.length, total: sum('total'), gas: sum('gas'), prod: sum('productCost'), gain: sum('gain') };
}

/* ---------- Respaldo y Excel ---------- */
function exportJSON() { return JSON.stringify(DB, null, 2); }

function importJSON(text) {
  let d;
  try { d = JSON.parse(text); } catch (e) { throw new Error('El archivo no es un respaldo válido'); }
  if (!d || !Array.isArray(d.clients) || !Array.isArray(d.services) || !d.settings) throw new Error('El archivo no parece un respaldo de Alex Detailing');
  DB = d;
  fillMissing();
  DB.clients.forEach(recalcClient);
  logOp('Respaldo importado', '');
  saveDB();
}

function csvCell(v) {
  let s = String(v === null || v === undefined ? '' : v);
  if (/^[=+\-@]/.test(s)) s = "'" + s;          // evita que Excel lo tome como fórmula
  return '"' + s.replace(/"/g, '""') + '"';
}

function servicesCSV(filterFn) {
  const rows = [['Fecha', 'Hora', 'Folio', 'Cliente', 'Teléfono', 'Servicios', 'Tipo', 'Cobrado', 'Gasolina', 'Costo producto', 'Ganancia', 'Sello', 'Estado', 'Nota']];
  DB.services.filter(filterFn).sort((a, b) => a.ts.localeCompare(b.ts)).forEach(s => {
    const c = client(s.clientId) || {};
    const d = new Date(s.ts);
    rows.push([
      d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()), pad2(d.getHours()) + ':' + pad2(d.getMinutes()),
      s.folio, s.clientName, c.phone || '',
      s.items.map(i => (i.qty > 1 ? i.qty + 'x ' : '') + i.name).join(' + '),
      { normal: 'Normal', cortesia: 'Cortesía', canje: 'Premio canjeado' }[s.type],
      s.total.toFixed(2), s.gas.toFixed(2), s.productCost.toFixed(2), s.gain.toFixed(2),
      s.stampGiven ? 'Sí' : 'No', s.voided ? 'Anulado' : 'Válido', s.note
    ]);
  });
  return '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
}
