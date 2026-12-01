// ===== Alex Detailing · puente con Google Sheets =====
// 1) Cambia la clave de abajo por una que tú inventes (la misma que pondrás en la app).
const TOKEN = 'PON-AQUI-TU-CLAVE';

const EDITABLES = ['Catalogo', 'Inventario', 'Clientes', 'Ajustes'];

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// La app manda sus datos y la hoja se actualiza
function doPost(e) {
  try {
    const b = JSON.parse(e.postData.contents);
    if (b.token !== TOKEN) return out({ ok: false, error: 'Clave incorrecta' });
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    Object.keys(b.tabs).forEach(function (name) {
      const rows = b.tabs[name];
      const sh = ss.getSheetByName(name) || ss.insertSheet(name);
      sh.clearContents();
      if (!rows.length) return;
      if (name === 'Clientes') sh.getRange(1, 4, rows.length, 1).setNumberFormat('@'); // teléfono como texto
      sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, rows[0].length).setFontWeight('bold');
    });
    return out({ ok: true });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

// La app pide lo que cambiaste en la hoja
function doGet(e) {
  if (e.parameter.token !== TOKEN) return out({ ok: false, error: 'Clave incorrecta' });
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tabs = {};
  EDITABLES.forEach(function (n) {
    const sh = ss.getSheetByName(n);
    if (sh && sh.getLastRow() > 0) tabs[n] = sh.getDataRange().getValues();
  });
  return out({ ok: true, tabs: tabs });
}
