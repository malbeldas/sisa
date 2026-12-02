// Issue #8: agregar al carrito (web/js/carrito-logica.js). El resto del carrito llega con #9.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../web/js/carrito-logica.js');

test('agrega una unidad de una variante nueva', () => {
  const r = C.agregar([], 'P1', 'P1-M', 2);
  assert.equal(r.resultado, 'agregado');
  assert.deepEqual(r.items, [{ producto_id: 'P1', variante_id: 'P1-M', cantidad: 1 }]);
});

test('la misma variante suma cantidad sin pasar el stock', () => {
  let r = C.agregar([], 'P1', 'P1-M', 2);
  r = C.agregar(r.items, 'P1', 'P1-M', 2);
  assert.equal(r.resultado, 'agregado');
  assert.deepEqual(r.items, [{ producto_id: 'P1', variante_id: 'P1-M', cantidad: 2 }]);
  r = C.agregar(r.items, 'P1', 'P1-M', 2);
  assert.equal(r.resultado, 'tope');
  assert.equal(r.items[0].cantidad, 2);
});

test('otro talle de la misma prenda es otro ítem', () => {
  let r = C.agregar([], 'P1', 'P1-M', 2);
  r = C.agregar(r.items, 'P1', 'P1-S', 1);
  assert.deepEqual(r.items.map((i) => i.variante_id), ['P1-M', 'P1-S']);
  assert.equal(C.cantidadTotal(r.items), 2);
});

test('sin stock no agrega', () => {
  const r = C.agregar([], 'P1', 'P1-L', 0);
  assert.equal(r.resultado, 'sin_stock');
  assert.deepEqual(r.items, []);
});

test('no modifica la lista recibida', () => {
  const items = [{ producto_id: 'P1', variante_id: 'P1-M', cantidad: 1 }];
  const copia = JSON.stringify(items);
  C.agregar(items, 'P1', 'P1-M', 5);
  assert.equal(JSON.stringify(items), copia);
});

test('guarda solo qué se eligió: sin precios ni datos de la clienta (SPEC §7.1 y §7.4)', () => {
  const { items } = C.agregar([], 'P1', 'P1-M', 2);
  assert.deepEqual(Object.keys(JSON.parse(C.serializar(items))[0]).sort(), ['cantidad', 'producto_id', 'variante_id']);
});

test('leer descarta texto roto e ítems mal formados', () => {
  assert.deepEqual(C.leer('no es json'), []);
  assert.deepEqual(C.leer('{"a":1}'), []);
  assert.deepEqual(C.leer(null), []);
  const texto = JSON.stringify([
    { producto_id: 'P1', variante_id: 'P1-M', cantidad: 2, precio: 1 },
    { producto_id: 'P1', variante_id: 'P1-M', cantidad: 1 },
    { producto_id: 'P2', variante_id: '', cantidad: 1 },
    { producto_id: 'P3', variante_id: 'P3-S', cantidad: 0 },
    { producto_id: 'P4', variante_id: 'P4-S', cantidad: 1.5 },
    null,
  ]);
  assert.deepEqual(C.leer(texto), [{ producto_id: 'P1', variante_id: 'P1-M', cantidad: 2 }]);
});
