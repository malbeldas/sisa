// Issue #10: lógica del envío en el sitio (web/js/envio-logica.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../../web/js/envio-logica.js');
const { formatearPrecio } = require('../../web/js/catalogo-logica.js');
const { cargarAppsScript } = require('../helpers/apps-script');

test('normaliza el CP igual que el Apps Script', () => {
  const gs = cargarAppsScript();
  const casos = ['1416', ' 1416 ', 'c1416abc', 'C1416ABC', '0999', '141', '14160', 'abcd', '', null, '1416 ABC', 'C1416AB', '9999', '1000'];
  for (const c of casos) assert.equal(E.normalizarCp(c), gs.normalizarCp(c), String(c));
  assert.equal(E.normalizarCp('c1416abc'), '1416');
  assert.equal(E.normalizarCp('999'), null);
});

test('escenario 1: el retiro dice "Sin cargo" y cuándo está listo', () => {
  const t = E.textos({ id: 'retiro', precio: 0 }, formatearPrecio);
  assert.equal(t.nombre, 'Retiro en Villa del Parque');
  assert.equal(t.precio, 'Sin cargo');
  assert.match(t.detalle, /24\/48 h hábiles, de lunes a viernes/);
});

const MOTO = { id: 'moto', zona: 'GBA', precio: 0, a_convenir: true, domicilio: true };

test('#30 escenario 1: moto "A convenir", 24/48 h, por WhatsApp y que se paga aparte', () => {
  const t = E.textos(MOTO, formatearPrecio);
  assert.equal(t.nombre, 'Moto a domicilio');
  assert.equal(t.precio, 'A convenir');
  assert.match(t.detalle, /^Gran Buenos Aires\. /);
  assert.match(t.detalle, /24\/48 h/);
  assert.match(t.detalle, /A convenir por WhatsApp/);
  assert.match(t.detalle, /se paga aparte/);
});

test('escenario 3: correo con su precio', () => {
  assert.equal(E.textos({ id: 'correo_sucursal', precio: 7000 }, formatearPrecio).precio, '$ 7.000');
  assert.equal(E.textos({ id: 'correo_domicilio', precio: 9000 }, formatearPrecio).nombre, 'Correo Argentino a domicilio');
});

test('escenario 4: una opción sin precio o desconocida no se muestra', () => {
  const r = E.opcionesValidas([
    { id: 'retiro', precio: 0 },
    { id: 'moto', zona: 'CABA', precio: null },
    { id: 'moto', zona: 'CABA', precio: 12000 },
    { id: 'moto', zona: 'CABA', precio: 12000, a_convenir: true },
    { id: 'moto', zona: 'CABA', precio: 0 },
    { id: 'correo_domicilio', precio: 0 },
    { id: 'correo_sucursal', precio: 'a confirmar' },
    { id: 'drone', precio: 100 },
    { id: 'correo_sucursal', precio: 7000.5 },
    null,
    { id: 'correo_domicilio', precio: 9000 },
  ]);
  assert.deepEqual(r.map((o) => o.id), ['retiro', 'correo_domicilio']);
  assert.deepEqual(E.opcionesValidas(undefined), []);
});

test('#30: la moto válida es la que viene con precio 0 y a_convenir', () => {
  assert.deepEqual(E.opcionesValidas([MOTO]), [MOTO]);
});

test('#30 escenario 2: con la moto el total es solo el de las prendas, el envío dice "A convenir" y hay nota', () => {
  assert.equal(E.total(66000, MOTO), 66000);
  // Aunque llegara un precio, la moto nunca suma en el navegador.
  assert.equal(E.total(66000, { ...MOTO, precio: 12000 }), 66000);
  assert.equal(E.textoPrecio(MOTO, formatearPrecio), 'A convenir');
  assert.match(E.notaTotal(MOTO), /moto se paga aparte/);
  assert.match(E.notaTotal(MOTO), /WhatsApp/);
});

test('#30 escenario 6: retiro y correo no llevan nota y siguen con su precio', () => {
  assert.equal(E.notaTotal({ id: 'retiro', precio: 0 }), '');
  assert.equal(E.notaTotal({ id: 'correo_domicilio', precio: 9000 }), '');
  assert.equal(E.notaTotal(null), '');
  assert.equal(E.textoPrecio({ id: 'retiro', precio: 0 }, formatearPrecio), 'Sin cargo');
  assert.equal(E.textoPrecio({ id: 'correo_domicilio', precio: 9000 }, formatearPrecio), '$ 9.000');
});

test('total = subtotal + envío; sin elección no hay total', () => {
  assert.equal(E.total(66000, { id: 'correo_domicilio', precio: 9000 }), 75000);
  assert.equal(E.total(66000, { id: 'retiro', precio: 0 }), 66000);
  assert.equal(E.total(66000, null), null);
});

test('guarda solo el CP y la opción, y descarta lo roto', () => {
  assert.equal(E.serializar({ cp: '1416', opcion: 'moto', precio: 1 }), '{"cp":"1416","opcion":"moto"}');
  assert.deepEqual(E.leer('{"cp":"1416","opcion":"moto"}'), { cp: '1416', opcion: 'moto' });
  assert.deepEqual(E.leer('{"cp":"1416","opcion":"drone"}'), { cp: '1416', opcion: null });
  assert.equal(E.leer('{"cp":"14"}'), null);
  assert.equal(E.leer('no es json'), null);
  assert.equal(E.leer('null'), null);
});

test('#99: con opciones a la vista y ninguna elegida, el error va al grupo', () => {
  assert.deepEqual(E.faltaEnvio({ hayOpciones: true, cpEscrito: '1431' }),
    { donde: 'opciones', texto: 'Elegí cómo querés recibir tu pedido.' });
  // Aunque el campo tenga otro CP escrito sin calcular, las opciones que se ven mandan.
  assert.equal(E.faltaEnvio({ hayOpciones: true, cpEscrito: '5000', conError: false }).donde, 'opciones');
});

test('#99: sin opciones, el error va al código postal y dice qué hacer', () => {
  assert.deepEqual(E.faltaEnvio({ hayOpciones: false, cpEscrito: '' }),
    { donde: 'cp', texto: 'Escribí tu código postal y tocá Calcular.' });
  assert.deepEqual(E.faltaEnvio({ hayOpciones: false, cpEscrito: '  ' }),
    { donde: 'cp', texto: 'Escribí tu código postal y tocá Calcular.' });
  assert.deepEqual(E.faltaEnvio({ hayOpciones: false, cpEscrito: '1416' }),
    { donde: 'cp', texto: 'Tocá Calcular para ver las opciones de envío.' });
  assert.deepEqual(E.faltaEnvio(), { donde: 'cp', texto: 'Escribí tu código postal y tocá Calcular.' });
});

test('#99: calculando o con el error del CP a la vista, no se pisa el mensaje', () => {
  assert.deepEqual(E.faltaEnvio({ hayOpciones: false, cpEscrito: '1416', calculando: true }), { donde: 'cp', texto: '' });
  assert.deepEqual(E.faltaEnvio({ hayOpciones: false, cpEscrito: '14', conError: true }), { donde: 'cp', texto: '' });
});
