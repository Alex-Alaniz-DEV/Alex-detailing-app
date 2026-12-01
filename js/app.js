'use strict';
/* ============ Arranque ============ */

document.addEventListener('DOMContentLoaded', () => {
  loadDB();

  // Pide al teléfono que no borre los datos por falta de espacio
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

  // App instalable y que abre sin internet (solo funciona publicada en https)
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => { });
  }

  // Se bloquea sola si la dejas más de 1 minuto en segundo plano
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { Sec.hiddenAt = Date.now(); return; }
    const locked = !$('#lock').classList.contains('hidden');
    if (DB.settings.pin && !locked && Sec.hiddenAt && Date.now() - Sec.hiddenAt > 60000) {
      closeModal();
      showLock('unlock', render);
    }
  });

  window.addEventListener('online', () => syncNow(false));

  showLock(DB.settings.pin ? 'unlock' : 'create', () => { render(); syncNow(false); });
});
