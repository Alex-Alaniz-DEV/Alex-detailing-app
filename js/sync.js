'use strict';
/* ============ Google Sheets (ida y vuelta) ============
   - Catálogo, Inventario, Clientes y Ajustes: lo que cambies en la hoja se refleja en la app, y al revés.
   - Cobros: solo van de la app a la hoja (así nunca se descuadran los sellos).
   Regla: si hiciste cambios en la app sin internet, esos ganan y se mandan a la hoja. */

const Sync = { busy: false, timer: null };
const syncOn = () => !!(DB.settings.sheetUrl && DB.settings.sheetToken);
const yn = v => (v ? 'SI' : 'NO');
const isYes = v => /^\s*s/i.test(String(v));
const blank = v => v === '' || v === null || v === undefined;

function buildTabs() {
  const sz = DB.settings.sizes;
  const tipo = { normal: 'Normal', cortesia: 'Cortesía', canje: 'Premio canjeado' };
  return {
    Catalogo: [['id', 'Servicio', 'Tipo (paquete o extra)', 'Horas de trabajo', 'Cobra por tamaño (SI/NO)', 'Precio único', ...sz, ...sz.map(s => 'Horas ' + s), 'Activo (SI/NO)', 'Qué incluye']]
      .concat(DB.catalog.map(c => [c.id, c.name, c.stamp ? 'paquete' : 'extra', c.hours || 0, yn(c.bySize), c.price || 0, ...sz.map((_, i) => (c.prices || [])[i] || 0), ...sz.map((_, i) => (c.hoursBySize || [])[i] || 0), yn(c.active !== false), c.includes || ''])),
    Inventario: [['id', 'Artículo', 'Unidad', 'Contenido de la presentación', 'Costo de la presentación', 'Existencia']]
      .concat(DB.inventory.map(i => [i.id, i.name, i.unit, i.content, i.cost, i.stock])),
    Clientes: [['id', 'Folio (no editar)', 'Nombre', 'Teléfono', 'Vehículo', 'Tamaño del auto', 'Sellos (no editar)', 'Premios (no editar)']]
      .concat(DB.clients.map(c => [c.id, c.folio, c.name, c.phone, c.car, sz[c.size] || sz[1], c.stamps, c.premios])),
    Cobros: [['Fecha', 'Folio', 'Cliente', 'Tamaño', 'Servicios', 'Tipo', 'Cobrado', 'Gasolina', 'Producto', 'Ganancia', 'Sello', 'Estado']]
      .concat(DB.services.slice().sort((a, b) => b.ts.localeCompare(a.ts)).map(s => [
        fmtDateTime(s.ts), s.folio, s.clientName, sz[s.size] || '', s.items.map(i => (i.qty > 1 ? i.qty + 'x ' : '') + i.name).join(' + '),
        tipo[s.type], s.total, s.gas, s.productCost, s.gain, s.stampGiven ? 'Sí' : 'No', s.voided ? 'Anulado' : 'Válido'])),
    Ajustes: [['Ajuste', 'Valor'], ['Mi hora vale ($)', DB.settings.hourRate]]
      .concat(sz.map((s, i) => ['Producto en ' + s + ' (multiplicador)', DB.settings.sizeFactor[i]]))
  };
}

const sizeFrom = v => { const i = DB.settings.sizes.findIndex(s => norm(s) === norm(v)); return i < 0 ? undefined : i; };

/* Aplica lo que cambiaste en la hoja. Devuelve cuántas filas no se pudieron usar. */
function applyPull(t) {
  let bad = 0;
  const rows = k => (t[k] || []).slice(1).filter(r => r.some(v => !blank(v)));

  (t.Ajustes || []).slice(1).forEach((r, i) => {
    if (blank(r[1])) return;
    if (i === 0) DB.settings.hourRate = Math.max(0, num(r[1]));
    else if (i <= DB.settings.sizes.length) DB.settings.sizeFactor[i - 1] = num(r[1]) > 0 ? num(r[1]) : 1;
  });

  rows('Inventario').forEach(r => {
    try { saveInvItem({ id: r[0] || undefined, name: r[1], unit: r[2] || 'ml', content: r[3], cost: r[4], stock: blank(r[5]) ? '' : r[5] }); }
    catch (e) { bad++; }
  });

  // Si la hoja tiene el formato anterior, se salta esta vez y se reescribe con el nuevo
  (((t.Catalogo || [])[0] || []).length >= 16 ? rows('Catalogo') : []).forEach(r => {
    try {
      const ex = r[0] && cat(String(r[0]));
      saveCatalogItem({
        id: ex ? ex.id : undefined, name: r[1], stamp: /^\s*p/i.test(String(r[2])), hours: r[3],
        bySize: blank(r[4]) ? true : isYes(r[4]), price: r[5], prices: [r[6], r[7], r[8], r[9]], hoursBySize: [r[10], r[11], r[12], r[13]],
        active: blank(r[14]) ? true : isYes(r[14]), includes: r[15], recipe: ex ? ex.recipe : []
      });
    } catch (e) { bad++; }
  });

  rows('Clientes').forEach(r => {
    try {
      const ex = r[0] && client(String(r[0]));
      const data = { name: r[2], phone: String(blank(r[3]) ? '' : r[3]).replace(/\D/g, ''), car: r[4], size: sizeFrom(r[5]) };
      if (ex) updateClient(ex.id, { ...data, notes: ex.notes });
      else addClient(data);
    } catch (e) { bad++; }
  });
  DB.clients.forEach(recalcClient);
  return bad;
}

async function callSheet(init, query) {
  let r;
  try { r = await fetch(DB.settings.sheetUrl + (query || ''), init); } catch (e) { throw new Error('Sin internet'); }
  let j;
  try { j = await r.json(); } catch (e) { throw new Error('La hoja no respondió. Revisa el enlace y que esté publicada para "Cualquier persona".'); }
  if (!j.ok) throw new Error(j.error || 'Error en la hoja');
  return j;
}

async function syncNow(manual) {
  if (!syncOn() || Sync.busy) return;
  Sync.busy = true;
  try {
    let pulled = false;
    if (localStorage.getItem('ad_dirty') !== '1') {
      const j = await callSheet({}, '?token=' + encodeURIComponent(DB.settings.sheetToken));
      const bad = applyPull(j.tabs || {});
      pulled = true;
      if (bad && manual) toast(bad + ' fila(s) de la hoja no se pudieron usar (revisa nombres repetidos o datos vacíos)');
    }
    await callSheet({ method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: DB.settings.sheetToken, tabs: buildTabs() }) });
    localStorage.removeItem('ad_dirty');
    DB.settings.lastSync = nowISO();
    saveDB(true);
    if (manual) toast('Sincronizado con Google Sheets');
    else if (pulled && $('#modal').classList.contains('hidden') && $('#lock').classList.contains('hidden')) refresh();
  } catch (e) {
    if (manual) toast(e.message);
  } finally { Sync.busy = false; }
}

/* Cada vez que guardas algo, se manda a la hoja a los 4 segundos */
function queueSync() {
  if (Sync.busy || !syncOn()) return;
  localStorage.setItem('ad_dirty', '1');
  clearTimeout(Sync.timer);
  Sync.timer = setTimeout(() => syncNow(false), 4000);
}
