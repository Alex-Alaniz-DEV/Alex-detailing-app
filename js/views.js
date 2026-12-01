'use strict';
/* ============ Pantallas ============ */

const V = { tab: 'inicio', param: null };
const Cart = { clientId: null, lines: [], gas: null, type: 'normal', note: '', size: 1 };
const Quote = { name: '', sel: {}, size: 1 };

const TABS = [['inicio', '🏠', 'Inicio'], ['clientes', '👥', 'Clientes'], ['cobrar', '＋', 'Cobrar'], ['inventario', '📦', 'Inventario'], ['mas', '☰', 'Más']];
const GROUP = { cliente: 'clientes', catalogo: 'mas', cotizar: 'mas', reporte: 'mas', ajustes: 'mas' };

function go(tab, param) { V.tab = tab; V.param = param || null; render(); window.scrollTo(0, 0); }
function refresh() { const y = window.scrollY; render(); window.scrollTo(0, y); }

function render() {
  const views = { inicio: vInicio, clientes: vClientes, cliente: vCliente, cobrar: vCobrar, inventario: vInventario, mas: vMas, catalogo: vCatalogo, cotizar: vCotizar, reporte: vReporte, ajustes: vAjustes };
  $('#view').replaceChildren(views[V.tab]());
  const active = GROUP[V.tab] || V.tab;
  $('#nav').replaceChildren(...TABS.map(([id, icon, label]) =>
    h('button', { class: 'tab' + (id === active ? ' on' : '') + (id === 'cobrar' ? ' main' : ''), onclick: () => go(id) },
      h('span', { class: 'ico' }, icon), h('span', {}, label))));
}

/* ---------- Piezas comunes ---------- */
function pageHead(title, opts = {}) {
  return h('header', { class: 'head' },
    opts.back ? h('button', { class: 'icon-btn', onclick: opts.back, 'aria-label': 'Volver' }, '←') : null,
    h('h1', {}, title), h('div', { class: 'grow' }), opts.right || null);
}

const tile = (label, value, sub, tone) => h('div', { class: 'tile ' + (tone || '') }, h('span', { class: 'muted small' }, label), h('b', {}, value), sub ? h('span', { class: 'muted small' }, sub) : null);

function clientRow(c) {
  return h('button', { class: 'row', onclick: () => go('cliente', c.id) },
    h('div', { class: 'grow' }, h('b', {}, c.name), h('div', { class: 'muted small' }, c.folio + (c.car ? ' · ' + c.car : ''))),
    c.premios > 0 ? h('span', { class: 'badge gift' }, '🎁 ' + c.premios) : null,
    h('span', { class: 'count' }, c.stamps + '/' + DB.settings.goal));
}

function serviceRow(s) {
  const txt = s.items.map(i => (i.qty > 1 ? i.qty + '× ' : '') + i.name).join(' + ');
  const tipo = { normal: '', cortesia: 'Cortesía', canje: 'Premio canjeado' }[s.type];
  return h('div', { class: 'svc' + (s.voided ? ' voided' : '') },
    h('div', { class: 'grow' },
      h('b', {}, s.clientName),
      h('div', { class: 'muted small' }, txt),
      h('div', { class: 'muted small' }, fmtDateTime(s.ts) + ' · ' + s.folio)),
    h('div', { class: 'right' },
      h('b', {}, money(s.total)),
      s.stampGiven ? h('span', { class: 'badge' }, '+1 sello') : null,
      tipo ? h('span', { class: 'badge alt' }, tipo) : null,
      s.voided ? h('span', { class: 'badge off' }, 'Anulado') : h('button', { class: 'link', onclick: () => askVoid(s) }, 'Anular')));
}

function askVoid(s) {
  const reason = h('input', { class: 'input', placeholder: 'Motivo (opcional)' });
  openModal('Anular servicio', h('div', { class: 'form' },
    h('p', {}, 'Se anula el cobro de ' + s.clientName + ' por ' + money(s.total) + '. Se regresan el sello y el producto descontado.'), reason), [
    { label: 'Cancelar', onClick: () => { } },
    { label: 'Anular', class: 'danger', onClick: () => { try { voidService(s.id, reason.value); toast('Servicio anulado'); refresh(); } catch (e) { toast(e.message); return false; } } }
  ]);
}

/* ---------- Inicio ---------- */
function vInicio() {
  const now = nowISO();
  const hoy = statsFor(s => dayKey(s.ts) === dayKey(now));
  const mes = statsFor(s => monthKey(s.ts) === monthKey(now));
  const page = h('div', { class: 'page' }, pageHead(DB.settings.name, {
    right: h('button', { class: 'icon-btn', onclick: () => showLock('unlock', render), 'aria-label': 'Bloquear' }, '🔒')
  }));

  const results = h('div', { class: 'list' });
  const paint = q => {
    results.replaceChildren();
    if (!q.trim()) return;
    const r = searchClients(q).slice(0, 8);
    if (!r.length) results.append(h('p', { class: 'muted pad' }, 'Sin resultados'));
    else r.forEach(c => results.append(clientRow(c)));
  };
  page.append(h('input', { class: 'input search', type: 'search', placeholder: 'Buscar por nombre, teléfono o folio', oninput: e => paint(e.target.value) }), results);

  page.append(h('div', { class: 'tiles' },
    tile('Hoy', money(hoy.total), hoy.n + ' servicios'),
    tile('Este mes', money(mes.total), mes.n + ' servicios'),
    tile('Gasolina del mes', money(mes.gas)),
    tile('Te queda este mes', money(mes.gain), 'cobrado − gasolina − producto', mes.gain < 0 ? 'neg' : 'pos')));

  const premios = DB.clients.filter(c => c.premios > 0);
  const bajos = DB.inventory.filter(i => i.stock <= i.content * 0.2);
  if (premios.length || bajos.length) {
    page.append(h('section', { class: 'card' }, h('h3', {}, 'Pendientes'),
      premios.map(c => h('button', { class: 'row', onclick: () => go('cliente', c.id) }, h('span', {}, '🎁'), h('div', { class: 'grow' }, h('b', {}, c.name), h('div', { class: 'muted small' }, 'Tiene ' + c.premios + ' lavado' + (c.premios > 1 ? 's' : '') + ' gratis por canjear')))),
      bajos.map(i => h('button', { class: 'row', onclick: () => go('inventario') }, h('span', {}, '⚠️'), h('div', { class: 'grow' }, h('b', {}, i.name), h('div', { class: 'muted small' }, 'Quedan ' + round3(i.stock) + ' ' + i.unit))))));
  }

  const last = DB.services.slice().sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 8);
  page.append(h('section', { class: 'card' }, h('h3', {}, 'Últimos servicios'),
    last.length ? last.map(serviceRow) : h('p', { class: 'muted' }, 'Aún no hay cobros. Toca "Cobrar" para registrar el primero.')));
  return page;
}

/* ---------- Clientes ---------- */
function vClientes() {
  const page = h('div', { class: 'page' }, pageHead('Clientes', { right: h('button', { class: 'btn small primary', onclick: () => clientForm(null, c => go('cliente', c.id)) }, '＋ Nuevo') }));
  const list = h('div', { class: 'list' });
  const paint = q => {
    const r = searchClients(q);
    list.replaceChildren(...(r.length ? r.map(clientRow) : [h('p', { class: 'muted pad' }, DB.clients.length ? 'Sin resultados' : 'Todavía no tienes clientes. Toca "＋ Nuevo".')]));
  };
  page.append(h('input', { class: 'input search', type: 'search', placeholder: 'Buscar por nombre, teléfono o folio', oninput: e => paint(e.target.value) }), list);
  paint('');
  return page;
}

function clientForm(c, onSaved) {
  const isNew = !c;
  const f = {
    name: h('input', { class: 'input', value: c ? c.name : '', placeholder: 'Nombre' }),
    phone: h('input', { class: 'input', type: 'tel', inputmode: 'numeric', value: c ? c.phone : '', placeholder: '10 dígitos' }),
    car: h('input', { class: 'input', value: c ? c.car : '', placeholder: 'Ej. Nissan Versa gris' }),
    notes: h('textarea', { class: 'input', rows: '2', value: c ? c.notes : '', placeholder: 'Notas (opcional)' }),
    base: h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: '0', max: String(DB.settings.goal - 1), value: '0' }),
    folio: h('input', { class: 'input', value: peekFolio() }),
    size: h('select', { class: 'input' }, DB.settings.sizes.map((s, i) => h('option', { value: i, selected: i === (c ? c.size : 1) }, s)))
  };
  const body = h('div', { class: 'form' },
    field('Nombre', f.name), field('Teléfono', f.phone), field('Vehículo', f.car), field('Tamaño del auto', f.size), field('Notas', f.notes),
    isNew ? field('Sellos que ya trae en su tarjeta', f.base, 'Solo si ya tenía sellos antes de usar la app') : null,
    isNew ? field('Folio de la tarjeta', f.folio, 'Se asigna solo. Cámbialo si ya traes la tarjeta impresa con otro folio.') : null);
  openModal(isNew ? 'Cliente nuevo' : 'Editar cliente', body, [
    { label: 'Cancelar', onClick: () => { } },
    {
      label: 'Guardar', class: 'primary', onClick: () => {
        try {
          const data = { name: f.name.value, phone: f.phone.value, car: f.car.value, notes: f.notes.value, baseStamps: f.base.value, folio: f.folio.value, size: f.size.value };
          const saved = isNew ? addClient(data) : updateClient(c.id, data);
          toast(isNew ? 'Cliente guardado · ' + saved.folio : 'Cambios guardados');
          if (onSaved) onSaved(saved); else refresh();
        } catch (e) { toast(e.message); return false; }
      }
    }
  ]);
}

function vCliente() {
  const c = client(V.param);
  if (!c) { setTimeout(() => go('clientes')); return h('div'); }
  recalcClient(c);
  const goal = DB.settings.goal;
  const page = h('div', { class: 'page' }, pageHead(c.name, { back: () => go('clientes'), right: h('button', { class: 'btn small', onclick: () => clientForm(c) }, 'Editar') }));

  page.append(h('section', { class: 'card hero' },
    h('div', { class: 'folio' }, c.folio),
    stampsView(c.stamps, goal, true),
    h('p', { class: 'muted' }, c.stamps + ' de ' + goal + ' sellos'),
    c.premios > 0 ? h('div', { class: 'badge gift big' }, '🎁 ' + c.premios + ' lavado' + (c.premios > 1 ? 's' : '') + ' exterior gratis por canjear') : null));

  const wa = c.phone ? 'https://wa.me/' + (c.phone.length === 10 ? '52' : '') + c.phone : null;
  page.append(h('div', { class: 'actions' },
    h('button', { class: 'btn primary', onclick: () => startCobro(c.id, false) }, 'Cobrar'),
    c.premios > 0 ? h('button', { class: 'btn gift', onclick: () => startCobro(c.id, true) }, '🎁 Canjear premio') : null,
    h('button', { class: 'btn', onclick: () => replaceForm(c) }, 'Reponer tarjeta'),
    c.phone ? h('a', { class: 'btn', href: 'tel:' + c.phone }, 'Llamar') : null,
    wa ? h('a', { class: 'btn', href: wa, target: '_blank', rel: 'noopener' }, 'WhatsApp') : null));

  if (true) {
    page.append(h('section', { class: 'card' },
      c.phone ? h('div', {}, '📞 ' + c.phone) : null, h('div', {}, '🚗 ' + (c.car ? c.car + ' · ' : '') + DB.settings.sizes[c.size]),
      c.notes ? h('div', { class: 'muted' }, c.notes) : null));
  }

  const cards = DB.cards.filter(k => k.clientId === c.id).slice().reverse();
  if (cards.length > 1) {
    page.append(h('section', { class: 'card' }, h('h3', {}, 'Tarjetas de este cliente'),
      cards.map(k => h('div', { class: 'row static' }, h('b', {}, k.folio), h('div', { class: 'grow muted small' }, fmtDate(k.createdAt)), h('span', { class: 'badge' + (k.active ? '' : ' off') }, k.active ? 'Activa' : 'Desactivada')))));
  }

  const hist = DB.services.filter(s => s.clientId === c.id).sort((a, b) => b.ts.localeCompare(a.ts));
  page.append(h('section', { class: 'card' }, h('h3', {}, 'Historial'), hist.length ? hist.map(serviceRow) : h('p', { class: 'muted' }, 'Sin servicios todavía.')));
  return page;
}

function replaceForm(c) {
  const folio = h('input', { class: 'input', value: peekFolio() });
  openModal('Reponer tarjeta', h('div', { class: 'form' },
    h('p', {}, 'El folio ' + c.folio + ' se desactiva y se crea uno nuevo. Conserva sus ' + c.stamps + ' sellos y todo su historial.'),
    field('Folio nuevo', folio, 'Se asigna solo. Cámbialo si ya imprimiste la tarjeta con otro folio.')), [
    { label: 'Cancelar', onClick: () => { } },
    { label: 'Reponer', class: 'primary', onClick: () => { try { const nf = replaceCard(c.id, folio.value); toast('Nuevo folio: ' + nf); refresh(); } catch (e) { toast(e.message); return false; } } }
  ]);
}

/* ---------- Cobrar ---------- */
function addLine(x) {
  const ex = Cart.lines.find(l => l.catalogId === x.id && !l.premio);
  if (ex) ex.qty++;
  else Cart.lines.push({ key: uid(), catalogId: x.id, name: x.name, price: priceFor(x, Cart.size), qty: 1, stamp: x.stamp });
}

function setType(t) {
  Cart.type = t;
  Cart.lines = Cart.lines.filter(l => !l.premio);
  if (t === 'canje') {
    const b = cat('c_basico');
    Cart.lines.unshift({ key: uid(), catalogId: b ? b.id : null, name: 'Lavado exterior básico (premio)', price: 0, qty: 1, stamp: false, premio: true });
  }
}

function resetCart() { Cart.clientId = null; Cart.lines = []; Cart.gas = null; Cart.type = 'normal'; Cart.note = ''; Cart.size = 1; }
function startCobro(id, canje) { resetCart(); Cart.clientId = id; Cart.size = client(id).size; if (canje) setType('canje'); go('cobrar'); }
const cartGas = () => (Cart.gas !== null ? num(Cart.gas) : num(DB.settings.gas));

function cartCalc() {
  const sum = Cart.lines.reduce((a, l) => a + num(l.price) * l.qty, 0);
  const total = Cart.type === 'cortesia' ? 0 : sum;
  const prod = calcConsumption(Cart.lines, Cart.size).reduce((a, x) => a + x.cost, 0);
  const gas = cartGas();
  const gives = Cart.type === 'normal' && Cart.lines.some(l => l.stamp && num(l.price) > 0);
  return { total, prod, gas, gain: total - gas - prod, gives };
}

function clientPicker(onPick) {
  const list = h('div', { class: 'list' });
  const paint = q => list.replaceChildren(...searchClients(q).slice(0, 30).map(c =>
    h('button', { class: 'row', onclick: () => onPick(c.id) },
      h('div', { class: 'grow' }, h('b', {}, c.name), h('div', { class: 'muted small' }, c.folio + (c.phone ? ' · ' + c.phone : ''))),
      h('span', { class: 'count' }, c.stamps + '/' + DB.settings.goal))));
  const card = h('section', { class: 'card' }, h('h3', {}, '¿A quién le cobras?'),
    h('input', { class: 'input search', type: 'search', placeholder: 'Buscar por nombre, teléfono o folio', oninput: e => paint(e.target.value) }),
    list, h('button', { class: 'btn ghost wide', onclick: () => clientForm(null, c => onPick(c.id)) }, '＋ Cliente nuevo'));
  paint('');
  return card;
}

function otherServiceForm() {
  const name = h('input', { class: 'input', placeholder: 'Ej. Vidrios, Motor, Faros' });
  const price = h('input', { class: 'input', type: 'number', inputmode: 'decimal', min: '0', placeholder: '0' });
  const tipo = h('select', { class: 'input' }, h('option', { value: 'extra' }, 'Extra (no da sello)'), h('option', { value: 'paquete' }, 'Paquete (da sello)'));
  const save = h('input', { type: 'checkbox', checked: true });
  openModal('Otro servicio', h('div', { class: 'form' },
    field('Nombre', name), field('Precio', price), field('Tipo', tipo),
    h('label', { class: 'check' }, save, ' Guardar para próximos clientes')), [
    { label: 'Cancelar', onClick: () => { } },
    {
      label: 'Agregar', class: 'primary', onClick: () => {
        try {
          const nm = name.value.trim();
          if (!nm) throw new Error('Escribe el nombre del servicio');
          const stamp = tipo.value === 'paquete';
          if (save.checked) addLine(saveCatalogItem({ name: nm, price: price.value, bySize: false, stamp, includes: '', recipe: [] }));
          else Cart.lines.push({ key: uid(), catalogId: null, name: nm, price: num(price.value), qty: 1, stamp });
          refresh();
        } catch (e) { toast(e.message); return false; }
      }
    }
  ]);
}

function vCobrar() {
  const page = h('div', { class: 'page' }, pageHead('Cobrar'));
  const c = Cart.clientId && client(Cart.clientId);
  if (!c) { Cart.clientId = null; page.append(clientPicker(id => { Cart.clientId = id; Cart.size = client(id).size; refresh(); })); return page; }
  recalcClient(c);
  const goal = DB.settings.goal;

  page.append(h('section', { class: 'card client-mini' },
    h('div', { class: 'grow' }, h('b', {}, c.name), h('div', { class: 'muted small' }, c.folio), stampsView(c.stamps, goal)),
    h('div', { class: 'right' }, c.premios > 0 ? h('span', { class: 'badge gift' }, '🎁 ' + c.premios) : null,
      h('button', { class: 'link', onclick: () => { Cart.clientId = null; setType('normal'); refresh(); } }, 'Cambiar'))));

  page.append(h('div', { class: 'segs four' }, DB.settings.sizes.map((s, i) => h('button', {
    class: 'seg' + (Cart.size === i ? ' on' : ''),
    onclick: () => { Cart.size = i; Cart.lines.forEach(l => { const it = l.catalogId && cat(l.catalogId); if (it && !l.premio) l.price = priceFor(it, i); }); refresh(); }
  }, s))));
  const active = DB.catalog.filter(x => x.active !== false);
  const chips = list => h('div', { class: 'chips' }, list.map(x =>
    h('button', { class: 'chip' + (x.stamp ? ' stamp' : ''), onclick: () => { addLine(x); refresh(); } }, h('span', {}, x.name), h('small', {}, money(priceFor(x, Cart.size))))));
  page.append(h('section', { class: 'card' },
    h('h3', {}, 'Paquetes ', h('small', { class: 'muted' }, 'dan sello')), chips(active.filter(x => x.stamp)),
    h('h3', {}, 'Extras ', h('small', { class: 'muted' }, 'no dan sello')), chips(active.filter(x => !x.stamp)),
    h('button', { class: 'btn ghost wide', onclick: otherServiceForm }, '＋ Otro servicio (se guarda para después)')));

  const summary = h('section', { class: 'card summary' });
  function paint() {
    const k = cartCalc();
    let sello;
    if (k.gives) sello = c.stamps + 1 >= goal ? '🎉 Con este sello completa la tarjeta: gana un lavado exterior gratis' : '✓ Da 1 sello (llevará ' + (c.stamps + 1) + '/' + goal + ')';
    else if (Cart.type === 'cortesia') sello = 'Cortesía: no da sello';
    else if (Cart.type === 'canje') sello = 'Canje de premio: no da sello';
    else if (Cart.lines.some(l => l.stamp)) sello = 'Pon precio al paquete para que dé sello';
    else sello = 'Sin paquete con sello: no suma sello';
    summary.replaceChildren(
      h('div', { class: 'sum-row big' }, h('span', {}, 'Total a cobrar'), h('b', {}, money(k.total))),
      h('div', { class: 'sum-row' }, h('span', { class: 'muted' }, 'Gasolina'), h('span', {}, '− ' + money(k.gas))),
      h('div', { class: 'sum-row' }, h('span', { class: 'muted' }, 'Producto que se gasta'), h('span', {}, '− ' + money(k.prod))),
      h('div', { class: 'sum-row' }, h('span', { class: 'muted' }, 'Te queda'), h('b', { class: k.gain < 0 ? 'neg' : 'pos' }, money(k.gain))),
      h('div', { class: 'stamp-note' + (k.gives ? ' yes' : '') }, sello));
  }

  const lineRow = l => h('div', { class: 'line' },
    h('div', { class: 'grow' }, h('b', {}, l.name), h('div', { class: 'muted small' }, l.stamp ? 'Da sello' : 'Sin sello')),
    h('input', { class: 'input num', type: 'number', inputmode: 'decimal', min: '0', value: l.price, disabled: !!l.premio, 'aria-label': 'Precio', oninput: e => { l.price = e.target.value; paint(); } }),
    l.premio ? null : h('div', { class: 'stepper' },
      h('button', { onclick: () => { l.qty = Math.max(1, l.qty - 1); refresh(); } }, '−'), h('span', {}, l.qty),
      h('button', { onclick: () => { l.qty++; refresh(); } }, '+')),
    h('button', { class: 'icon-btn', 'aria-label': 'Quitar', onclick: () => { if (l.premio) setType('normal'); else Cart.lines = Cart.lines.filter(x => x !== l); refresh(); } }, '✕'));

  page.append(h('section', { class: 'card' }, h('h3', {}, 'Servicios de este cobro'),
    Cart.lines.length ? Cart.lines.map(lineRow) : h('p', { class: 'muted' }, 'Toca un servicio de arriba para agregarlo. Puedes sumar varios, por ejemplo un paquete y los vidrios.')));

  const seg = (t, label, dis) => h('button', { class: 'seg' + (Cart.type === t ? ' on' : ''), disabled: !!dis, onclick: () => { setType(t); refresh(); } }, label);
  page.append(h('div', { class: 'segs' }, seg('normal', 'Normal'), seg('cortesia', 'Cortesía'), seg('canje', '🎁 Canje', c.premios < 1 && Cart.type !== 'canje')));

  page.append(h('section', { class: 'card form' },
    field('Gasolina de este servicio', h('input', { class: 'input', type: 'number', inputmode: 'decimal', min: '0', placeholder: '0', value: Cart.gas !== null ? Cart.gas : (DB.settings.gas || ''), oninput: e => { Cart.gas = e.target.value; paint(); } })),
    field('Nota (opcional)', h('input', { class: 'input', value: Cart.note, oninput: e => { Cart.note = e.target.value; } }))));

  page.append(summary);
  page.append(h('button', {
    class: 'btn primary wide big', onclick: () => {
      try {
        const id = c.id;
        const s = registerService({ clientId: id, lines: Cart.lines, gas: cartGas(), type: Cart.type, note: Cart.note, size: Cart.size });
        toast(s.stampGiven ? 'Cobro guardado · +1 sello' : 'Cobro guardado');
        resetCart();
        go('cliente', id);
      } catch (e) { toast(e.message); }
    }
  }, 'Guardar cobro'));
  paint();
  return page;
}

/* ---------- Inventario ---------- */
function vInventario() {
  const page = h('div', { class: 'page' }, pageHead('Inventario', { right: h('button', { class: 'btn small primary', onclick: () => invForm(null) }, '＋ Nuevo') }));
  page.append(h('section', { class: 'card' },
    DB.inventory.length ? DB.inventory.map(i => {
      const low = i.stock <= i.content * 0.2;
      return h('div', { class: 'row' },
        h('div', { class: 'grow', onclick: () => invForm(i) },
          h('b', {}, i.name), h('div', { class: 'muted small' }, 'Quedan ' + round3(i.stock) + ' ' + i.unit + ' · ' + money(unitCost(i)) + ' por ' + i.unit)),
        low ? h('span', { class: 'badge warn' }, 'Poco') : null,
        h('button', { class: 'btn small', onclick: () => restockForm(i) }, 'Reabastecer'));
    }) : h('p', { class: 'muted' }, 'Agrega tus utensilios y productos para llevar el costo y el gasto por servicio.')));
  return page;
}

function invForm(i) {
  const isNew = !i;
  const name = h('input', { class: 'input', value: i ? i.name : '', placeholder: 'Ej. Shampoo, Microfibra, Cera' });
  const unit = h('select', { class: 'input' }, ['ml', 'g', 'pza'].map(u => h('option', { value: u, selected: i ? i.unit === u : u === 'ml' }, u)));
  const content = h('input', { class: 'input', type: 'number', inputmode: 'decimal', min: '0', value: i ? i.content : '', placeholder: 'Ej. 1000' });
  const cost = h('input', { class: 'input', type: 'number', inputmode: 'decimal', min: '0', value: i ? i.cost : '', placeholder: '0' });
  const stock = h('input', { class: 'input', type: 'number', inputmode: 'decimal', min: '0', value: i ? round3(i.stock) : '', placeholder: 'Igual a una presentación' });
  const buttons = [
    { label: 'Cancelar', onClick: () => { } },
    {
      label: 'Guardar', class: 'primary', onClick: () => {
        try { saveInvItem({ id: i && i.id, name: name.value, unit: unit.value, content: content.value, cost: cost.value, stock: stock.value }); toast('Guardado'); refresh(); }
        catch (e) { toast(e.message); return false; }
      }
    }
  ];
  if (!isNew) buttons.unshift({
    label: 'Eliminar', class: 'danger', onClick: async () => {
      if (!(await confirmBox('¿Eliminar "' + i.name + '" del inventario?', 'Eliminar', true))) return false;
      try { deleteInvItem(i.id); toast('Eliminado'); refresh(); } catch (e) { toast(e.message); return false; }
    }
  });
  openModal(isNew ? 'Artículo nuevo' : 'Editar artículo', h('div', { class: 'form' },
    field('Nombre', name), field('Unidad', unit),
    field('Cuánto trae la presentación', content, 'Ejemplo: 1 litro de shampoo = 1000 ml'),
    field('Lo que costó la presentación ($)', cost),
    field('Cuánto tienes ahorita', stock, isNew ? 'Déjalo vacío si apenas la compraste' : null)), buttons);
}

function restockForm(i) {
  const packs = h('input', { class: 'input', type: 'number', inputmode: 'decimal', min: '0', value: '1' });
  const cost = h('input', { class: 'input', type: 'number', inputmode: 'decimal', min: '0', value: i.cost });
  openModal('Reabastecer ' + i.name, h('div', { class: 'form' },
    field('Presentaciones que compraste', packs, 'Cada una trae ' + i.content + ' ' + i.unit),
    field('Costo de cada una ($)', cost)), [
    { label: 'Cancelar', onClick: () => { } },
    { label: 'Sumar al inventario', class: 'primary', onClick: () => { try { restock(i.id, packs.value, cost.value); toast('Inventario actualizado'); refresh(); } catch (e) { toast(e.message); return false; } } }
  ]);
}

/* ---------- Más ---------- */
function vMas() {
  const item = (icon, title, sub, to) => h('button', { class: 'row big-row', onclick: () => go(to) }, h('span', { class: 'ico-lg' }, icon), h('div', { class: 'grow' }, h('b', {}, title), h('div', { class: 'muted small' }, sub)));
  return h('div', { class: 'page' }, pageHead('Más'), h('section', { class: 'card' },
    item('🧾', 'Catálogo de servicios', 'Precios, extras, lo que incluye y el producto que gasta', 'catalogo'),
    item('💬', 'Cotización', 'Arma una cotización para mandar por WhatsApp', 'cotizar'),
    item('📊', 'Reporte del mes', 'Cuánto cobraste y cuánto te queda', 'reporte'),
    item('⚙️', 'Ajustes', 'PIN, huella, respaldo y Excel', 'ajustes')));
}

/* ---------- Catálogo ---------- */
function priceLabel(x) {
  if (!x.bySize) return money(x.price);
  const p = (x.prices || []).filter(n => n > 0);
  return p.length ? money(Math.min(...p)) + (Math.max(...p) > Math.min(...p) ? '+' : '') : money(0);
}

function recipeText(x) {
  const r = (x.recipe || []).map(r => { const i = inv(r.itemId); return i ? r.qty + ' ' + i.unit + ' de ' + i.name : null; }).filter(Boolean);
  return r.length ? ' · Gasta ' + r.join(', ') : '';
}

function vCatalogo() {
  const page = h('div', { class: 'page' }, pageHead('Catálogo', { back: () => go('mas'), right: h('button', { class: 'btn small primary', onclick: () => catalogForm(null) }, '＋ Nuevo') }));
  const row = x => h('button', { class: 'row' + (x.active === false ? ' dim' : ''), onclick: () => catalogForm(x) },
    h('div', { class: 'grow' }, h('b', {}, x.name), h('div', { class: 'muted small' }, (x.stamp ? 'Paquete · da sello' : 'Extra · sin sello') + (x.hours ? ' · ' + x.hours + ' h' : '') + recipeText(x))),
    h('b', {}, priceLabel(x)));
  const act = DB.catalog.filter(x => x.active !== false), old = DB.catalog.filter(x => x.active === false);
  page.append(h('section', { class: 'card' }, h('h3', {}, 'Paquetes'), act.filter(x => x.stamp).map(row)));
  page.append(h('section', { class: 'card' }, h('h3', {}, 'Extras'), act.filter(x => !x.stamp).length ? act.filter(x => !x.stamp).map(row) : h('p', { class: 'muted' }, 'Sin extras. Agrégalos aquí o desde "Cobrar".')));
  if (old.length) page.append(h('section', { class: 'card' }, h('h3', {}, 'Ocultos'), old.map(row)));
  return page;
}

function catalogForm(x) {
  const sz = DB.settings.sizes;
  const num$ = (v, ph) => h('input', { class: 'input num', type: 'number', inputmode: 'decimal', min: '0', step: '0.5', placeholder: ph || '$', value: v || '', oninput: () => paintCost() });
  const name = h('input', { class: 'input', value: x ? x.name : '' });
  const tipo = h('select', { class: 'input' },
    h('option', { value: 'paquete', selected: x ? x.stamp : false }, 'Paquete (da sello)'),
    h('option', { value: 'extra', selected: x ? !x.stamp : true }, 'Extra (no da sello)'));
  const hours = num$(x ? x.hours : '', 'h');
  hours.classList.remove('num');
  const hoursField = field('Horas de trabajo', hours);
  const hoursIn = sz.map((_, i) => num$(x && x.hoursBySize ? x.hoursBySize[i] : '', 'h'));
  const bySize = h('input', { type: 'checkbox', checked: x ? !!x.bySize : true, onchange: () => paintCost() });
  const single = num$(x ? x.price : '');
  const prices = sz.map((_, i) => num$(x ? x.prices[i] : ''));
  const inc = h('textarea', { class: 'input', rows: '3', value: x ? x.includes : '', placeholder: 'Lo que incluye (sale en la cotización)' });
  const active = h('input', { type: 'checkbox', checked: x ? x.active !== false : true });
  const recipe = x ? x.recipe.map(r => ({ ...r })) : [];
  const recBox = h('div', { class: 'rec' });
  const paintRec = () => recBox.replaceChildren(...recipe.map((r, idx) => h('div', { class: 'rec-row' },
    h('select', { class: 'input', onchange: e => { r.itemId = e.target.value; paintRec(); paintCost(); } },
      h('option', { value: '' }, '— producto —'), DB.inventory.map(i => h('option', { value: i.id, selected: i.id === r.itemId }, i.name))),
    h('input', { class: 'input num', type: 'number', inputmode: 'decimal', min: '0', placeholder: 'cant.', value: r.qty || '', oninput: e => { r.qty = e.target.value; paintCost(); } }),
    h('span', { class: 'muted small unit' }, (inv(r.itemId) || {}).unit || ''),
    h('button', { class: 'icon-btn', 'aria-label': 'Quitar', onclick: () => { recipe.splice(idx, 1); paintRec(); paintCost(); } }, '✕'))));

  // Cotización: lo que te cuesta vs. lo que cobras
  const mkRow = (label, input, hin) => { const cost = h('span'), gain = h('b'); return { el: h('div', { class: 'cost-row five' }, h('span', {}, label), hin || h('span'), cost, input, gain), cost, gain, input }; };
  const rows = sz.map((s, i) => mkRow(s, prices[i], hoursIn[i]));
  const one = mkRow('Precio', single);
  const note = h('p', { class: 'muted small' });
  const fill = (r, c) => { r.cost.textContent = money(c.total); const g = num(r.input.value) - c.total; r.gain.textContent = money(g); r.gain.className = g < 0 ? 'neg' : 'pos'; };
  function paintCost() {
    const by = bySize.checked;
    const tmp = { recipe: recipe.map(r => ({ itemId: r.itemId, qty: num(r.qty) })), hours: num(hours.value), hoursBySize: hoursIn.map(i => num(i.value)), bySize: by };
    hoursField.classList.toggle('hidden', by);
    rows.forEach((r, i) => { r.el.classList.toggle('hidden', !by); fill(r, itemCosts(tmp, i)); });
    one.el.classList.toggle('hidden', by); fill(one, itemCosts(tmp, 0));
    note.textContent = DB.settings.hourRate ? 'Te cuesta = producto + horas × ' + money(DB.settings.hourRate) + ' por hora' : 'Pon cuánto vale tu hora en Ajustes > Mis costos';
  }
  const table = h('div', { class: 'cost-table' },
    h('div', { class: 'cost-row five head muted small' }, h('span', {}, 'Tamaño'), h('span', {}, 'Horas'), h('span', {}, 'Te cuesta'), h('span', {}, 'Cobras'), h('span', {}, 'Te queda')),
    rows.map(r => r.el), one.el);

  openModal(x ? 'Editar servicio' : 'Servicio nuevo', h('div', { class: 'form' },
    field('Nombre', name), field('Tipo', tipo), hoursField,
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Producto que gasta cada vez'), recBox,
      DB.inventory.length ? h('button', { class: 'btn ghost small', onclick: () => { recipe.push({ itemId: '', qty: '' }); paintRec(); } }, '＋ Agregar producto') : h('small', { class: 'muted' }, 'Primero agrega productos en Inventario.')),
    h('label', { class: 'check' }, bySize, ' El precio cambia según el tamaño del auto'),
    table, note, field('Qué incluye', inc),
    h('label', { class: 'check' }, active, ' Activo (aparece al cobrar)')), [
    { label: 'Cancelar', onClick: () => { } },
    {
      label: 'Guardar', class: 'primary', onClick: () => {
        try {
          saveCatalogItem({ id: x && x.id, name: name.value, stamp: tipo.value === 'paquete', hours: hours.value, hoursBySize: hoursIn.map(p => p.value), bySize: bySize.checked, price: single.value, prices: prices.map(p => p.value), includes: inc.value, recipe, active: active.checked });
          toast('Guardado'); refresh();
        } catch (e) { toast(e.message); return false; }
      }
    }
  ]);
  paintRec(); paintCost();
}

/* ---------- Cotización (aparte, no registra cobros) ---------- */
function quoteBuild() {
  const lines = [];
  let total = 0;
  DB.catalog.filter(x => x.active !== false && Quote.sel[x.id]).forEach(x => {
    const q = Quote.sel[x.id];
    const pr = priceFor(x, Quote.size);
    total += pr * q;
    lines.push('• ' + x.name + (q > 1 ? ' ×' + q : '') + ' — ' + money(pr * q));
    if (x.includes) lines.push('   Incluye: ' + x.includes);
  });
  const text = [DB.settings.name + ' — Cotización', Quote.name ? 'Cliente: ' + Quote.name : null, 'Auto: ' + DB.settings.sizes[Quote.size], '', ...lines, '', 'Total: ' + money(total)].filter(l => l !== null).join('\n');
  return { text, total, count: Object.keys(Quote.sel).length };
}

function vCotizar() {
  const page = h('div', { class: 'page' }, pageHead('Cotización', { back: () => go('mas') }));
  page.append(h('section', { class: 'card form' }, field('Para quién (opcional)', h('input', { class: 'input', value: Quote.name, oninput: e => { Quote.name = e.target.value; paintPreview(); } }))));
  page.append(h('div', { class: 'segs four' }, DB.settings.sizes.map((s, i) => h('button', { class: 'seg' + (Quote.size === i ? ' on' : ''), onclick: () => { Quote.size = i; refresh(); } }, s))));
  const list = DB.catalog.filter(x => x.active !== false);
  page.append(h('section', { class: 'card' }, h('h3', {}, 'Elige los servicios'), list.map(x => {
    const q = Quote.sel[x.id] || 0;
    return h('div', { class: 'line' },
      h('label', { class: 'check grow' }, h('input', { type: 'checkbox', checked: q > 0, onchange: e => { if (e.target.checked) Quote.sel[x.id] = 1; else delete Quote.sel[x.id]; refresh(); } }),
        h('span', {}, h('b', {}, ' ' + x.name), h('div', { class: 'muted small' }, x.includes || '', ' · ', money(priceFor(x, Quote.size))))),
      q > 0 ? h('div', { class: 'stepper' }, h('button', { onclick: () => { Quote.sel[x.id] = Math.max(1, q - 1); refresh(); } }, '−'), h('span', {}, q), h('button', { onclick: () => { Quote.sel[x.id] = q + 1; refresh(); } }, '+')) : null);
  })));
  const preview = h('pre', { class: 'preview' });
  function paintPreview() { preview.textContent = quoteBuild().text; }
  paintPreview();
  const q = quoteBuild();
  page.append(h('section', { class: 'card' }, h('h3', {}, 'Vista previa'), preview,
    h('div', { class: 'actions' },
      h('button', { class: 'btn', disabled: !q.count, onclick: async () => { await copyText(quoteBuild().text); toast('Copiada'); } }, 'Copiar'),
      h('a', { class: 'btn primary' + (q.count ? '' : ' disabled'), href: 'https://wa.me/?text=' + encodeURIComponent(q.text), target: '_blank', rel: 'noopener' }, 'Enviar por WhatsApp'))));
  return page;
}

/* ---------- Reporte ---------- */
function vReporte() {
  const mk = V.param || monthKey(nowISO());
  const inMonth = s => monthKey(s.ts) === mk;
  const st = statsFor(inMonth);
  const page = h('div', { class: 'page' }, pageHead('Reporte del mes', { back: () => go('mas') }));
  page.append(h('input', { class: 'input', type: 'month', value: mk, onchange: e => { if (e.target.value) { V.param = e.target.value; refresh(); } } }));
  page.append(h('div', { class: 'tiles' },
    tile('Cobrado', money(st.total), st.n + ' servicios'), tile('Gasolina', money(st.gas)),
    tile('Producto', money(st.prod)), tile('Te queda', money(st.gain), null, st.gain < 0 ? 'neg' : 'pos')));

  const by = {};
  DB.services.filter(s => !s.voided && inMonth(s)).forEach(s => s.items.forEach(i => {
    const o = by[i.name] || (by[i.name] = { qty: 0, sum: 0 });
    o.qty += i.qty; o.sum += s.type === 'cortesia' ? 0 : i.price * i.qty;
  }));
  const names = Object.keys(by).sort((a, b) => by[b].sum - by[a].sum);
  page.append(h('section', { class: 'card' }, h('h3', {}, 'Por servicio'),
    names.length ? names.map(n => h('div', { class: 'row static' }, h('div', { class: 'grow' }, h('b', {}, n), h('div', { class: 'muted small' }, by[n].qty + ' vez' + (by[n].qty > 1 ? 'es' : ''))), h('b', {}, money(by[n].sum)))) : h('p', { class: 'muted' }, 'Sin servicios este mes.')));

  const list = DB.services.filter(inMonth).sort((a, b) => b.ts.localeCompare(a.ts));
  page.append(h('section', { class: 'card' }, h('h3', {}, 'Servicios del mes'), list.length ? list.map(serviceRow) : h('p', { class: 'muted' }, 'Nada por aquí.')));
  page.append(h('button', { class: 'btn wide', disabled: !list.length, onclick: () => download('alex-detailing-' + mk + '.csv', servicesCSV(inMonth), 'text/csv') }, 'Descargar este mes para Excel'));
  return page;
}

/* ---------- Ajustes ---------- */
function pinForm() {
  const mk = ph => h('input', { class: 'input', type: 'password', inputmode: 'numeric', maxlength: '6', placeholder: ph });
  const a = mk('PIN actual'), b = mk('PIN nuevo (4 a 6 números)'), c = mk('Repite el PIN nuevo');
  openModal('Cambiar PIN', h('div', { class: 'form' }, a, b, c), [
    { label: 'Cancelar', onClick: () => { } },
    {
      label: 'Guardar', class: 'primary', onClick: async () => {
        if (!(await checkPin(a.value))) { toast('El PIN actual no es correcto'); return false; }
        if (!/^\d{4,6}$/.test(b.value)) { toast('El PIN nuevo debe tener de 4 a 6 números'); return false; }
        if (b.value !== c.value) { toast('Los PIN nuevos no coinciden'); return false; }
        await setPin(b.value);
        toast('PIN cambiado');
      }
    }
  ]);
}

function vAjustes() {
  const page = h('div', { class: 'page' }, pageHead('Ajustes', { back: () => go('mas') }));
  const file = h('input', {
    type: 'file', accept: '.json,application/json', class: 'hidden',
    onchange: async e => {
      const f = e.target.files[0];
      if (!f) return;
      try { importJSON(await f.text()); toast('Respaldo cargado'); render(); } catch (err) { toast(err.message); }
      e.target.value = '';
    }
  });

  const bioBtn = !bioSupported()
    ? h('p', { class: 'muted small' }, 'La huella funciona cuando la app está publicada con https (como la de 27granos) e instalada en el teléfono.')
    : DB.settings.bio
      ? h('button', { class: 'btn wide', onclick: () => { disableBio(); toast('Huella desactivada'); refresh(); } }, 'Quitar huella')
      : h('button', { class: 'btn wide', onclick: async () => { try { await enableBio(); toast('Huella activada'); refresh(); } catch (e) { toast('No se pudo activar la huella'); } } }, 'Activar huella');

  page.append(h('section', { class: 'card' }, h('h3', {}, 'Seguridad'),
    h('button', { class: 'btn wide', onclick: pinForm }, 'Cambiar PIN'), bioBtn,
    h('button', { class: 'btn wide', onclick: () => showLock('unlock', render) }, '🔒 Bloquear ahora')));

  page.append(h('section', { class: 'card' }, h('h3', {}, 'Respaldo'),
    h('p', { class: 'muted small' }, 'Tus datos viven en este teléfono. Haz un respaldo seguido.'),
    h('button', { class: 'btn wide primary', onclick: () => download('alex-detailing-respaldo-' + dayKey(nowISO()) + '.json', exportJSON(), 'application/json') }, 'Descargar respaldo'),
    h('button', {
      class: 'btn wide', onclick: async () => {
        if (await confirmBox('Esto reemplaza todo lo que hay ahora en este teléfono con el contenido del respaldo.', 'Elegir archivo', true)) file.click();
      }
    }, 'Cargar respaldo'),
    h('button', { class: 'btn wide', onclick: () => download('alex-detailing-todo-' + dayKey(nowISO()) + '.csv', servicesCSV(() => true), 'text/csv') }, 'Descargar todo para Excel (una hoja)'), file));

  const hr = h('input', { class: 'input', type: 'number', inputmode: 'decimal', min: '0', value: DB.settings.hourRate || '', placeholder: '0' });
  const fac = DB.settings.sizes.map((s, i) => h('input', { class: 'input num', type: 'number', inputmode: 'decimal', min: '0', step: '0.1', value: DB.settings.sizeFactor[i], 'aria-label': s }));
  page.append(h('section', { class: 'card form' }, h('h3', {}, 'Mis costos'),
    field('Cuánto vale mi hora de trabajo ($)', hr, 'Con esto se calcula cuánto te cuesta cada servicio'),
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Producto que gasta cada tamaño (1 = lo normal, 1.5 = 50% más)'),
      h('div', { class: 'fac' }, DB.settings.sizes.map((s, i) => h('label', { class: 'fac-i' }, h('small', { class: 'muted' }, s), fac[i])))),
    h('button', { class: 'btn primary', onclick: () => { DB.settings.hourRate = Math.max(0, num(hr.value)); fac.forEach((f, i) => { DB.settings.sizeFactor[i] = num(f.value) > 0 ? num(f.value) : 1; }); logOp('Costos', ''); saveDB(); toast('Guardado'); } }, 'Guardar costos')));

  const su = h('input', { class: 'input', value: DB.settings.sheetUrl, placeholder: 'https://script.google.com/macros/s/.../exec' });
  const st = h('input', { class: 'input', value: DB.settings.sheetToken, placeholder: 'La clave que pusiste en la hoja' });
  page.append(h('section', { class: 'card form' }, h('h3', {}, 'Google Sheets'),
    h('p', { class: 'muted small' }, 'Catálogo, precios, inventario y clientes se actualizan en los dos lados. Los cobros solo van de la app a la hoja.'),
    field('Enlace de la hoja', su), field('Clave', st),
    h('button', { class: 'btn primary', onclick: async () => { DB.settings.sheetUrl = su.value.trim(); DB.settings.sheetToken = st.value.trim(); saveDB(true); await syncNow(true); refresh(); } }, 'Guardar y sincronizar'),
    DB.settings.lastSync ? h('p', { class: 'muted small' }, 'Última vez: ' + fmtDateTime(DB.settings.lastSync)) : null));

  page.append(h('section', { class: 'card' }, h('h3', {}, 'Tarjetas'),
    h('p', {}, 'Siguiente folio: ', h('b', {}, peekFolio())),
    h('p', { class: 'muted small' }, 'Los folios se asignan solos y nunca se repiten, aunque repongas tarjetas.')));

  page.append(h('section', { class: 'card' }, h('details', {}, h('summary', {}, 'Historial de operaciones'),
    DB.log.slice(0, 60).map(l => h('div', { class: 'row static' }, h('div', { class: 'grow' }, h('b', {}, l.action), h('div', { class: 'muted small' }, l.detail)), h('span', { class: 'muted small' }, fmtDateTime(l.ts)))))));
  return page;
}
