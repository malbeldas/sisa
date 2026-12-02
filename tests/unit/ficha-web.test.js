// Issue #8: talles, botón y textos de la ficha de prenda (web/js/ficha-logica.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../../web/js/ficha-logica.js');

const prenda = (talles, extra = {}) => ({
  id: 'P1', nombre: 'Remera de lino', categoria: 'remeras', descripcion: '', precio: 25000,
  fotos: ['https://ejemplo.test/a.jpg'],
  talles: Object.entries(talles).map(([talle, stock]) => ({ id: `P1-${talle}`, talle, stock })),
  ...extra,
});

test('busca la prenda por el id de la URL', () => {
  const lista = [prenda({ S: 1 }), { ...prenda({}), id: 'P2' }];
  assert.equal(F.buscarPrenda(lista, 'P2').id, 'P2');
  assert.equal(F.buscarPrenda(lista, ' P1 ').id, 'P1');
  assert.equal(F.buscarPrenda(lista, 'P9'), null);
  assert.equal(F.buscarPrenda(lista, ''), null);
  assert.equal(F.buscarPrenda(lista, null), null);
});

// Escenario 1 y 3: siempre S, M y L; los que no tienen stock no se ocultan.
test('las opciones son siempre S, M y L en orden, y marcan cuáles no tienen stock', () => {
  const opciones = F.opcionesTalle(prenda({ L: 3, S: 0 }));
  assert.deepEqual(opciones, [
    { talle: 'S', varianteId: 'P1-S', stock: 0, disponible: false },
    { talle: 'M', varianteId: null, stock: 0, disponible: false },
    { talle: 'L', varianteId: 'P1-L', stock: 3, disponible: true },
  ]);
});

// Escenario 2: sin talle elegido el botón está deshabilitado y lo dice.
test('sin talle elegido el botón dice "Elegí un talle" y está deshabilitado', () => {
  assert.deepEqual(F.estadoBoton(prenda({ S: 1 }), ''), { habilitado: false, texto: 'Elegí un talle' });
});

// Escenario 3: un talle sin stock no se puede elegir.
test('un talle sin stock no cuenta como elegido', () => {
  const p = prenda({ S: 0, M: 2 });
  assert.equal(F.opcionElegida(p, 'S'), null);
  assert.deepEqual(F.estadoBoton(p, 'S'), { habilitado: false, texto: 'Elegí un talle' });
  assert.deepEqual(F.estadoBoton(p, 'X'), { habilitado: false, texto: 'Elegí un talle' });
});

test('con un talle con stock el botón dice "Agregar al carrito"', () => {
  const p = prenda({ S: 0, M: 2 });
  assert.equal(F.opcionElegida(p, 'M').varianteId, 'P1-M');
  assert.deepEqual(F.estadoBoton(p, 'M'), { habilitado: true, texto: 'Agregar al carrito' });
});

test('una prenda sin stock en ningún talle deshabilita el botón con "Sin stock"', () => {
  const p = prenda({ S: 0, M: 0 });
  assert.equal(F.hayStock(p), false);
  assert.deepEqual(F.estadoBoton(p, ''), { habilitado: false, texto: 'Sin stock' });
  assert.deepEqual(F.estadoBoton(prenda({}), 'S'), { habilitado: false, texto: 'Sin stock' });
});

test('el texto alternativo de las fotos lleva el nombre y el número de foto', () => {
  assert.equal(F.textoFoto(prenda({}), 0), 'Remera de lino');
  const dos = prenda({}, { fotos: ['https://a.test/1.jpg', 'https://a.test/2.jpg'] });
  assert.equal(F.textoFoto(dos, 1), 'Remera de lino, foto 2 de 2');
});

// Escenario 4: confirmación en texto.
test('los textos de confirmación nombran la prenda y el talle', () => {
  const p = prenda({ M: 1 });
  assert.equal(F.textoConfirmacion(p, 'M', 'agregado'), 'Agregaste Remera de lino, talle M, al carrito.');
  assert.match(F.textoConfirmacion(p, 'M', 'tope'), /todas las unidades disponibles/);
  assert.match(F.textoConfirmacion(p, 'M', 'sin_stock'), /No hay stock/);
});
