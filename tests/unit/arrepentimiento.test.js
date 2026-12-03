// Issue #17: acción `arrepentimiento` del Apps Script. Registra la solicitud
// sin cuenta ni trámites, devuelve el código y avisa a las dueñas
// (SPEC §3, §4, §7.4 y §8).
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargarAppsScript } = require('../helpers/apps-script');
const { LibroFalso, spreadsheetAppFalso } = require('../helpers/planilla-falsa');

const plano = (v) => JSON.parse(JSON.stringify(v));

// Datos de prueba: no son clientas ni pedidos reales.
const CAB_PEDIDOS = ['id', 'fecha', 'estado', 'nombre', 'email', 'telefono', 'dni', 'metodo_envio', 'direccion', 'cp', 'zona',
  'precio_envio', 'subtotal', 'total', 'mp_preference_id', 'mp_payment_id'];
const CAB_ITEMS = ['pedido_id', 'variante_id', 'nombre_snapshot', 'color', 'talle', 'precio_unitario_snapshot', 'cantidad'];
const CAB_ARR = ['codigo', 'fecha', 'pedido_id', 'nombre', 'email'];
const PEDIDO = ['ABC234', new Date(2026, 11, 20), 'pagado', 'Ana Pérez', 'ana@ejemplo.com', '11 2345 6789', '30123456',
  'retiro', '', '1416', '', 0, 50000, 50000, 'pref-1', '999'];
const ITEM = ['ABC234', 'P1-S', 'Remera de lino', 'Crudo', 'S', 25000, 2];
const SOLICITUD = { pedido: 'abc234', nombre: '  Ana   Pérez ', email: 'Ana@Ejemplo.com' };

function entorno({ lockLibre = true, sinPestana = false, mail = 'avisos@ejemplo.test', ambiente = 'pruebas', pedido = PEDIDO } = {}) {
  const libro = new LibroFalso();
  const cargar = (nombre, valores) => libro.insertSheet(nombre).getRange(1, 1, valores.length, valores[0].length).setValues(valores);
  cargar('pedidos', [CAB_PEDIDOS, pedido]);
  cargar('items_pedido', [CAB_ITEMS, ITEM]);
  cargar('config', [['clave', 'valor'], ['mail_avisos', mail]]);
  if (!sinPestana) cargar('arrepentimientos', [CAB_ARR]);

  const logs = [];
  const mails = [];
  const lock = { libre: lockLibre, tomado: 0, liberado: 0 };
  const registrar = (...m) => logs.push(m.join(' '));
  const ctx = cargarAppsScript({
    SpreadsheetApp: spreadsheetAppFalso(libro),
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => ({ AMBIENTE: ambiente })[k] || null }) },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => { if (lock.libre) lock.tomado++; return lock.libre; },
        releaseLock: () => { lock.liberado++; },
      }),
    },
    MailApp: {
      sendEmail: (m) => {
        if (mails.falla) throw new Error('Service invoked too many times for one day: email. ' + m.to);
        mails.push({ ...m, lockTomado: lock.tomado > lock.liberado });
      },
    },
    console: { error: registrar, log: registrar, warn: registrar, info: registrar },
  });
  const pedir = (cuerpo = SOLICITUD) => plano(ctx.resolverPost({ action: 'arrepentimiento' }, JSON.stringify(cuerpo)));
  const filas = () => (libro.getSheetByName('arrepentimientos') ? libro.getSheetByName('arrepentimientos').valores().slice(1) : []);
  return { ctx, libro, logs, mails, lock, pedir, filas };
}

const sinDatosDeClienta = (texto) => {
  for (const v of ['Ana', 'Pérez', 'ana@ejemplo.com', 'Ejemplo', '30123456', '2345']) assert.ok(!texto.includes(v), `${v} en ${texto}`);
};

test('escenario 1 y 2: registra la solicitud sin cuenta y devuelve el código', () => {
  const e = entorno();
  const r = e.pedir();
  assert.equal(r.ok, true);
  assert.match(r.codigo, /^ARR-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
  assert.equal(r.repetida, false);
  assert.deepEqual(Object.keys(r).sort(), ['codigo', 'ok', 'repetida']);
  const filas = e.filas();
  assert.equal(filas.length, 1);
  const [codigo, fecha, pedido, nombre, email] = filas[0];
  assert.equal(codigo, r.codigo);
  assert.equal(Object.prototype.toString.call(fecha), '[object Date]');
  assert.deepEqual([pedido, nombre, email], ['ABC234', 'Ana Pérez', 'ana@ejemplo.com']);
  assert.equal(e.lock.tomado, 1);
  assert.equal(e.lock.liberado, 1);
});

test('escenario 3: las dueñas reciben un aviso, después de soltar el lock y sin datos de la clienta en el asunto', () => {
  const e = entorno();
  const r = e.pedir();
  assert.equal(e.mails.length, 1);
  const m = e.mails[0];
  assert.equal(m.to, 'avisos@ejemplo.test');
  assert.equal(m.name, 'Tienda SISA');
  assert.equal(m.lockTomado, false);
  assert.equal(m.subject, `[PRUEBA] Arrepentimiento ${r.codigo} · pedido ABC234`);
  sinDatosDeClienta(m.subject);
  assert.ok(m.body.includes(`Código de la solicitud: ${r.codigo}.`));
  assert.ok(m.body.includes('Nombre: Ana Pérez\nEmail: ana@ejemplo.com'));
  assert.ok(m.body.includes('- 2 × Remera de lino · Crudo · talle S · $ 25.000 c/u'));
  assert.ok(m.body.includes('Total cobrado: $ 50.000'));
  assert.ok(m.body.includes('Clienta del pedido: Ana Pérez · 11 2345 6789 · ana@ejemplo.com'));
  assert.ok(!m.body.includes('ATENCIÓN'));
  assert.ok(m.body.includes('pestaña arrepentimientos'));
});

test('en producción el asunto va sin [PRUEBA]', () => {
  const e = entorno({ ambiente: 'produccion' });
  const r = e.pedir();
  assert.equal(e.mails[0].subject, `Arrepentimiento ${r.codigo} · pedido ABC234`);
  assert.ok(!e.mails[0].body.includes('ambiente de pruebas'));
});

test('el mail avisa si el email no es el del pedido o si el pedido no está pagado', () => {
  const e = entorno({ pedido: PEDIDO.map((v, i) => (i === 2 ? 'pendiente_pago' : v)) });
  assert.equal(e.pedir({ ...SOLICITUD, email: 'otra@ejemplo.com' }).ok, true);
  const cuerpo = e.mails[0].body;
  assert.ok(cuerpo.includes('ATENCIÓN: el pedido está en estado pendiente_pago, no pagado.'));
  assert.ok(cuerpo.includes('ATENCIÓN: el email de la solicitud no es el del pedido.'));
});

test('la misma solicitud (pedido y email) devuelve el mismo código, sin otra fila ni otro mail', () => {
  const e = entorno();
  const primera = e.pedir();
  const segunda = e.pedir({ ...SOLICITUD, nombre: 'Otra Persona', email: ' ANA@ejemplo.com' });
  assert.deepEqual(segunda, { ok: true, codigo: primera.codigo, repetida: true });
  assert.equal(e.filas().length, 1);
  assert.equal(e.mails.length, 1);
  assert.equal(e.lock.liberado, e.lock.tomado);
});

test('con otro email se registra aparte (alguien pudo escribir antes el pedido de otra), hasta 3 por pedido', () => {
  const e = entorno();
  const codigos = ['ana@ejemplo.com', 'b@ejemplo.com', 'c@ejemplo.com'].map((email) => e.pedir({ ...SOLICITUD, email }));
  assert.ok(codigos.every((r) => r.ok && !r.repetida));
  assert.equal(new Set(codigos.map((r) => r.codigo)).size, 3);
  assert.equal(e.filas().length, 3);
  assert.equal(e.mails.length, 3);
  assert.deepEqual(e.pedir({ ...SOLICITUD, email: 'd@ejemplo.com' }), { ok: false, error: 'demasiadas_solicitudes' });
  // Una de las ya registradas sigue devolviendo su código.
  assert.deepEqual(e.pedir({ ...SOLICITUD, email: 'b@ejemplo.com' }), { ok: true, codigo: codigos[1].codigo, repetida: true });
  assert.equal(e.filas().length, 3);
  assert.equal(e.mails.length, 3);
  assert.equal(e.lock.liberado, e.lock.tomado);
});

test('pedido que no existe: pedido_no_encontrado, sin fila ni mail', () => {
  const e = entorno();
  assert.deepEqual(e.pedir({ ...SOLICITUD, pedido: 'ZZZ234' }), { ok: false, error: 'pedido_no_encontrado' });
  assert.equal(e.filas().length, 0);
  assert.equal(e.mails.length, 0);
  assert.equal(e.lock.liberado, e.lock.tomado);
});

test('datos que no cumplen las reglas del checkout: datos_invalidos, sin tocar la planilla', () => {
  const e = entorno();
  for (const malo of [
    { ...SOLICITUD, pedido: 'ABC23' },
    { ...SOLICITUD, pedido: 'ABCI23' },
    { ...SOLICITUD, pedido: 234567 },
    { ...SOLICITUD, nombre: 'Ana' },
    { ...SOLICITUD, nombre: 'Ana ' + 'x'.repeat(100) },
    { ...SOLICITUD, email: 'ana@ejemplo' },
    { ...SOLICITUD, email: ['ana@ejemplo.com'] },
    { pedido: 'ABC234' },
    [],
  ]) {
    const r = e.pedir(malo);
    assert.deepEqual(r, { ok: false, error: 'datos_invalidos' }, JSON.stringify(malo));
  }
  assert.equal(e.lock.tomado, 0);
  assert.equal(e.filas().length, 0);
  assert.deepEqual(plano(e.ctx.resolverPost({ action: 'arrepentimiento' }, 'no es json')), { ok: false, error: 'pedido_invalido' });
});

test('lock ocupado: ocupado, sin fila ni mail', () => {
  const e = entorno({ lockLibre: false });
  assert.deepEqual(e.pedir(), { ok: false, error: 'ocupado' });
  assert.equal(e.filas().length, 0);
  assert.equal(e.mails.length, 0);
});

test('sin la pestaña arrepentimientos (falta Armar planilla): planilla_invalida', () => {
  const e = entorno({ sinPestana: true });
  assert.deepEqual(e.pedir(), { ok: false, error: 'planilla_invalida' });
  assert.equal(e.mails.length, 0);
});

test('si falta mail_avisos o MailApp falla, la solicitud queda igual y el log no lleva datos de la clienta', () => {
  const sinMail = entorno({ mail: '' });
  const r1 = sinMail.pedir();
  assert.equal(r1.ok, true);
  assert.equal(sinMail.filas().length, 1);
  assert.equal(sinMail.mails.length, 0);
  assert.match(sinMail.logs.join('\n'), /mail_avisos/);

  const falla = entorno();
  falla.mails.falla = true;
  const r2 = falla.pedir();
  assert.equal(r2.ok, true);
  assert.equal(falla.filas().length, 1);
  const log = falla.logs.join('\n');
  assert.match(log, new RegExp(r2.codigo));
  assert.ok(!log.includes('avisos@ejemplo.test'));
  for (const e of [sinMail, falla]) sinDatosDeClienta(e.logs.join('\n'));
});

test('los textos de la clienta se guardan con apóstrofo para que la planilla no los tome como fórmula', () => {
  const gs = cargarAppsScript();
  const fila = gs.filaArrepentimiento('ARR-ABC234', 'fecha', { pedido: 'ABC234', nombre: '=HYPERLINK("x") Ana', email: 'a@b.com' });
  assert.deepEqual(plano(fila), ["'ARR-ABC234", 'fecha', "'ABC234", "'=HYPERLINK(\"x\") Ana", "'a@b.com"]);
});

test('el nombre con saltos de línea queda en una línea en el mail', () => {
  const gs = cargarAppsScript();
  const pedido = Object.fromEntries(CAB_PEDIDOS.map((c, i) => [c, PEDIDO[i]]));
  const m = gs.mailArrepentimiento('ARR-ABC234', { pedido: 'ABC234', nombre: 'Ana\nBcc: x@y.com', email: 'ana@ejemplo.com' }, pedido, [], 'pruebas');
  assert.ok(m.cuerpo.includes('Nombre: Ana Bcc: x@y.com\n'));
  sinDatosDeClienta(m.asunto);
});
