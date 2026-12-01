'use strict';
/* ============ Seguridad: PIN + huella ============ */

const Sec = { hiddenAt: 0, fails: 0 };

const rnd = n => { const a = new Uint8Array(n); crypto.getRandomValues(a); return a; };
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function hashPin(pin, salt) {
  const data = new TextEncoder().encode(salt + ':' + pin);
  if (window.crypto && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  let x = 5381;                                   // respaldo si el navegador no tiene crypto.subtle
  for (const b of data) x = ((x * 33) ^ b) >>> 0;
  return 'f' + x.toString(16);
}

async function setPin(pin) {
  const salt = b64(rnd(12));
  DB.settings.salt = salt;
  DB.settings.pin = await hashPin(pin, salt);
  DB.settings.pinLen = pin.length;
  logOp('PIN guardado', '');
  saveDB();
}

async function checkPin(pin) { return (await hashPin(pin, DB.settings.salt)) === DB.settings.pin; }

/* La huella solo funciona si la app está en https (o instalada desde un https) */
const bioSupported = () => !!(window.PublicKeyCredential && navigator.credentials && window.isSecureContext);

async function enableBio() {
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: rnd(32),
      rp: { name: 'Alex Detailing' },
      user: { id: rnd(16), name: 'admin', displayName: 'Administrador' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
      timeout: 60000
    }
  });
  DB.settings.bio = b64(cred.rawId);
  logOp('Huella activada', '');
  saveDB();
}

async function bioCheck() {
  await navigator.credentials.get({
    publicKey: {
      challenge: rnd(32),
      allowCredentials: [{ type: 'public-key', id: unb64(DB.settings.bio) }],
      userVerification: 'required',
      timeout: 60000
    }
  });
  return true;
}

function disableBio() { DB.settings.bio = null; logOp('Huella desactivada', ''); saveDB(); }

/* Pantalla de PIN (crear o desbloquear) */
function showLock(mode, onDone) {
  const el = $('#lock');
  el.classList.remove('hidden');
  document.body.classList.add('noscroll');

  let pin = '', step = 1, first = '';
  const maxLen = mode === 'create' ? 6 : (DB.settings.pinLen || 4);
  const title = h('h2'), sub = h('p', { class: 'muted' }), dots = h('div', { class: 'dots' }), err = h('p', { class: 'err' });

  const text = () => {
    if (mode === 'create') {
      title.textContent = step === 1 ? 'Crea tu PIN' : 'Confirma tu PIN';
      sub.textContent = step === 1 ? 'De 4 a 6 números. Solo tú entras a la app.' : 'Escríbelo otra vez';
    } else {
      title.textContent = DB.settings.name;
      sub.textContent = 'Escribe tu PIN';
    }
  };
  const paint = () => dots.replaceChildren(...Array.from({ length: maxLen }, (_, i) => h('span', { class: 'dot' + (i < pin.length ? ' on' : '') })));

  function finish() {
    el.classList.add('hidden');
    el.replaceChildren();
    if ($('#modal').classList.contains('hidden')) document.body.classList.remove('noscroll');
    if (onDone) onDone();
  }

  async function submit() {
    err.textContent = '';
    if (mode === 'create') {
      if (pin.length < 4) { err.textContent = 'Mínimo 4 números'; return; }
      if (step === 1) { first = pin; pin = ''; step = 2; text(); paint(); return; }
      if (pin !== first) { err.textContent = 'No coinciden. Empieza otra vez.'; pin = ''; first = ''; step = 1; text(); paint(); return; }
      await setPin(pin);
      finish();
      return;
    }
    const wait = (+localStorage.getItem('ad_lockuntil') || 0) - Date.now();
    if (wait > 0) { err.textContent = 'Espera ' + Math.ceil(wait / 1000) + ' s'; pin = ''; paint(); return; }
    if (await checkPin(pin)) { Sec.fails = 0; finish(); return; }
    Sec.fails++;
    pin = ''; paint();
    err.textContent = 'PIN incorrecto';
    if (Sec.fails >= 5) { localStorage.setItem('ad_lockuntil', String(Date.now() + 30000)); Sec.fails = 0; err.textContent = 'Demasiados intentos. Espera 30 s.'; }
  }

  function press(k) {
    err.textContent = '';
    if (k === 'del') pin = pin.slice(0, -1);
    else if (pin.length < maxLen) pin += k;
    paint();
    if (mode === 'unlock' && pin.length === maxLen) submit();
  }

  async function tryBio() {
    try { await bioCheck(); finish(); }
    catch (e) { err.textContent = 'No se pudo con la huella. Usa tu PIN.'; }
  }

  const pad = h('div', { class: 'pad' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map(k =>
    k === '' ? h('span') : h('button', { class: 'key', onclick: () => press(k) }, k === 'del' ? '⌫' : k)));

  const canBio = mode === 'unlock' && DB.settings.bio && bioSupported();
  text(); paint();
  el.replaceChildren(h('div', { class: 'lock-box' },
    h('div', { class: 'logo' }, 'AD'),
    title, sub, dots, err, pad,
    mode === 'create' ? h('button', { class: 'btn primary wide', onclick: submit }, 'Continuar') : null,
    canBio ? h('button', { class: 'link', onclick: tryBio }, 'Usar huella') : null));
  if (canBio) tryBio();
}
