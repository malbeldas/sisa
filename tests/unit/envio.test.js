// Issue #10: la acción `envio` devuelve las opciones y su precio para un CP (SPEC §4).
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargarAppsScript } = require('../helpers/apps-script');
const { LibroFalso, spreadsheetAppFalso } = require('../helpers/planilla-falsa');

const plano = (v) => JSON.parse(JSON.stringify(v));

const CAB_ZONAS = ['cp_desde', 'cp_hasta', 'zona', 'metodo'];
const CAB_CONFIG = ['clave', 'valor'];

// Issue #30: la tabla solo dice qué CP tienen moto; la moto es "a convenir".
const ZONAS = [
  CAB_ZONAS,
  [1000, 1499, 'CABA', 'moto'],
  [1600, 1699, 'GBA', 'moto'],
];
const moto = (zona) => ({ id: 'moto', zona, precio: 0, a_convenir: true, domicilio: true });
const CONFIG = [
  CAB_CONFIG,
  ['mail_avisos', 'sisa.tiendaweb@gmail.com'],
  ['envio_correo_domicilio', 9000],
  ['envio_correo_sucursal', '7000'],
];

const gs = cargarAppsScript();
const opciones = (cp, zonas = ZONAS, config = CONFIG) => plano(gs.opcionesEnvio(cp, zonas, config));
const ids = (r) => r.opciones.map((o) => o.id);

const RETIRO = { id: 'retiro', precio: 0, domicilio: false };

// Escenario 1: retiro sin cargo para cualquier CP.
test('escenario 1: el retiro sale siempre, sin cargo', () => {
  for (const cp of ['1416', '1650', '5000', '9999']) {
    assert.deepEqual(opciones(cp).opciones[0], RETIRO);
  }
});

// #30 escenario 1: moto a convenir, sin precio, con su zona.
test('#30 escenario 1: un CP de la tabla ve la moto a convenir (precio 0) y no ve el correo', () => {
  assert.deepEqual(opciones('1416'), { cp: '1416', opciones: [RETIRO, moto('CABA')] });
  assert.deepEqual(opciones('1650').opciones[1], moto('GBA'));
});

test('#30: si quedó una columna precio vieja en zonas_envio, se ignora y la moto sigue a convenir', () => {
  const vieja = [['cp_desde', 'cp_hasta', 'zona', 'metodo', 'precio'], [1000, 1499, 'CABA', 'moto', 12000]];
  assert.deepEqual(opciones('1416', vieja).opciones[1], moto('CABA'));
});

// #30 escenario 6: las demás opciones no cambian.
test('#30 escenario 6: retiro sin cargo y correo con precio; solo la moto es a convenir', () => {
  for (const cp of ['1416', '5000']) {
    const r = opciones(cp).opciones;
    assert.deepEqual(r.filter((o) => o.a_convenir).map((o) => o.id), r.some((o) => o.id === 'moto') ? ['moto'] : []);
  }
  assert.ok(opciones('5000').opciones.filter((o) => o.id !== 'retiro').every((o) => o.precio > 0));
});

test('escenario 2: los bordes del rango cuentan', () => {
  assert.deepEqual(ids(opciones('1000')), ['retiro', 'moto']);
  assert.deepEqual(ids(opciones('1499')), ['retiro', 'moto']);
  assert.deepEqual(ids(opciones('1500')), ['retiro', 'correo_domicilio', 'correo_sucursal']);
});

// Escenario 3: correo a domicilio y a sucursal, cada uno con precio.
test('escenario 3: un CP fuera de la tabla ve el correo a domicilio y a sucursal con precio', () => {
  assert.deepEqual(opciones('5000'), {
    cp: '5000',
    opciones: [
      RETIRO,
      { id: 'correo_domicilio', precio: 9000, domicilio: true },
      { id: 'correo_sucursal', precio: 7000, domicilio: false },
    ],
  });
});

// Escenario 4: ninguna opción sin precio.
test('escenario 4: si falta un precio de correo, esa opción no sale (nunca "a confirmar")', () => {
  const config = [CAB_CONFIG, ['envio_correo_domicilio', ''], ['envio_correo_sucursal', '7.000']];
  assert.deepEqual(ids(opciones('5000', ZONAS, config)), ['retiro']);
  const soloSucursal = [CAB_CONFIG, ['envio_correo_sucursal', 7000]];
  assert.deepEqual(ids(opciones('5000', ZONAS, soloSucursal)), ['retiro', 'correo_sucursal']);
});

test('escenario 4: toda opción tiene un precio entero desde 0; 0 solo el retiro o la moto a convenir', () => {
  for (const cp of ['1416', '1650', '5000']) {
    for (const o of opciones(cp).opciones) {
      assert.ok(Number.isInteger(o.precio) && o.precio >= 0, `${cp} ${o.id}`);
      assert.ok(o.precio > 0 || o.id === 'retiro' || (o.id === 'moto' && o.a_convenir === true));
    }
  }
});

test('una fila de zonas mal cargada se saltea', () => {
  const zonas = [
    CAB_ZONAS,
    [1000, 1499, 'CABA', ''],
    [1600, 1500, 'GBA', 'moto'],
    [1700, 1799, 'Interior', 'moto'],
    [1800, 1899, 'GBA', 'bici'],
  ];
  for (const cp of ['1416', '1550', '1750', '1850']) {
    assert.deepEqual(ids(opciones(cp, zonas)), ['retiro', 'correo_domicilio', 'correo_sucursal'], cp);
  }
});

test('zona y método aceptan minúsculas y espacios; el precio puede venir como texto', () => {
  const zonas = [CAB_ZONAS, ['1000', '1499', ' caba ', 'Moto']];
  assert.deepEqual(opciones('1416', zonas).opciones[1], moto('CABA'));
});

// Escenario 5: código mal formado.
test('escenario 5: un CP mal formado tira cp_invalido', () => {
  for (const cp of ['', '   ', '141', '14160', 'abcd', '0999', '14.16', null, undefined, 'C1416AB', '1416ABC']) {
    assert.throws(() => gs.opcionesEnvio(cp, ZONAS, CONFIG), (e) => e.codigo === 'cp_invalido', String(cp));
  }
});

test('acepta el CPA de 8 caracteres y espacios alrededor', () => {
  assert.equal(opciones(' c1416abc ').cp, '1416');
  assert.equal(opciones(' 5000 ').cp, '5000');
});

test('si cambiaron los encabezados, es un error de planilla', () => {
  assert.throws(() => gs.opcionesEnvio('1416', [['desde', 'hasta']], CONFIG), (e) => e.name === 'ErrorPlanilla');
  assert.throws(() => gs.opcionesEnvio('1416', ZONAS, [['nombre', 'dato']]), (e) => e.name === 'ErrorPlanilla');
});

// La acción completa, con la planilla falsa.
function webApp({ zonas = ZONAS, config = CONFIG } = {}) {
  const libro = new LibroFalso();
  const cargar = (nombre, valores) => {
    if (!valores) return;
    libro.insertSheet(nombre).getRange(1, 1, valores.length, valores[0].length).setValues(valores);
  };
  cargar('zonas_envio', zonas);
  cargar('config', config);
  const errores = [];
  const ctx = cargarAppsScript({
    SpreadsheetApp: spreadsheetAppFalso(libro),
    console: { error: (m) => errores.push(m), log: () => {}, warn: () => {} },
  });
  return { ctx, errores };
}

test('GET ?action=envio responde ok con las opciones', () => {
  const { ctx } = webApp();
  assert.deepEqual(plano(ctx.resolverGet({ action: 'envio', cp: '1650' })), {
    ok: true,
    cp: '1650',
    opciones: [RETIRO, moto('GBA')],
  });
});

test('GET ?action=envio con un CP mal formado responde cp_invalido sin repetir el CP ni loguearlo', () => {
  const { ctx, errores } = webApp();
  const r = plano(ctx.resolverGet({ action: 'envio', cp: 'Calle Falsa 123' }));
  assert.deepEqual(r, { ok: false, error: 'cp_invalido' });
  assert.deepEqual(errores, []);
  assert.deepEqual(plano(ctx.resolverGet({ action: 'envio' })), { ok: false, error: 'cp_invalido' });
});

test('GET ?action=envio sin la pestaña zonas_envio responde planilla_invalida sin el CP en el log', () => {
  const { ctx, errores } = webApp({ zonas: null });
  assert.deepEqual(plano(ctx.resolverGet({ action: 'envio', cp: '1416' })), { ok: false, error: 'planilla_invalida' });
  assert.equal(errores.length, 1);
  assert.doesNotMatch(errores[0], /1416/);
});
