// Issues #8 y #9: lógica del carrito (web/js/carrito-logica.js).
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

// #9: cantidades, quitar, cruce con el catálogo y subtotal.
const CATALOGO = [
  { id: 'P1', nombre: 'Remera de lino', precio: 25000, fotos: ['https://img.test/P1.png'],
    colores: ['Crudo', 'Negro'],
    talles: [{ id: 'P1-S', color: 'Crudo', talle: 'S', stock: 2 }, { id: 'P1-M', color: 'Crudo', talle: 'M', stock: 1 },
      { id: 'P1-L', color: 'Crudo', talle: 'L', stock: 0 }, { id: 'P1-NEG-S', color: 'Negro', talle: 'S', stock: 1 }] },
  { id: 'P2', nombre: 'Pantalón recto', precio: 41000, fotos: ['https://img.test/P2.png'],
    colores: ['Negro'], talles: [{ id: 'P2-L', color: 'Negro', talle: 'L', stock: 3 }] },
];
const item = (producto_id, variante_id, cantidad) => ({ producto_id, variante_id, cantidad });

test('escenario 2: la cantidad no pasa el stock ni baja de 1', () => {
  const items = [item('P2', 'P2-L', 1)];
  assert.equal(C.cambiarCantidad(items, 'P2-L', 2, 3)[0].cantidad, 2);
  assert.equal(C.cambiarCantidad(items, 'P2-L', 4, 3)[0].cantidad, 3);
  assert.equal(C.cambiarCantidad(items, 'P2-L', 0, 3)[0].cantidad, 1);
  assert.equal(C.cambiarCantidad(items, 'P2-L', -5, 3)[0].cantidad, 1);
  assert.equal(C.cambiarCantidad(items, 'P2-L', 2.5, 3)[0].cantidad, 1);
  assert.equal(C.cambiarCantidad(items, 'P2-L', 2, 0)[0].cantidad, 1);
  assert.equal(items[0].cantidad, 1, 'no modifica la lista recibida');
});

test('cambiar la cantidad solo toca esa variante', () => {
  const items = [item('P1', 'P1-S', 1), item('P2', 'P2-L', 1)];
  assert.deepEqual(C.cambiarCantidad(items, 'P1-S', 2, 2), [item('P1', 'P1-S', 2), item('P2', 'P2-L', 1)]);
});

test('escenario 3: quitar saca la variante y el subtotal se actualiza', () => {
  const items = [item('P1', 'P1-S', 2), item('P2', 'P2-L', 1)];
  assert.equal(C.subtotal(C.armarLineas(items, CATALOGO).lineas), 2 * 25000 + 41000);
  const sinRemera = C.quitar(items, 'P1-S');
  assert.deepEqual(sinRemera, [item('P2', 'P2-L', 1)]);
  assert.equal(C.subtotal(C.armarLineas(sinRemera, CATALOGO).lineas), 41000);
  assert.equal(items.length, 2, 'no modifica la lista recibida');
  assert.deepEqual(C.quitar(sinRemera, 'P2-L'), []);
});

test('escenario 1: cada línea trae foto, nombre, color, talle, precio y cantidad del catálogo', () => {
  const { lineas } = C.armarLineas([item('P1', 'P1-S', 2)], CATALOGO);
  assert.deepEqual(lineas, [{
    producto_id: 'P1', variante_id: 'P1-S', nombre: 'Remera de lino', foto: 'https://img.test/P1.png',
    color: 'Crudo', talle: 'S', precio: 25000, stock: 2, cantidad: 2, disponible: true, ajustada: false,
  }]);
});

// #28 escenario 5: la misma prenda en dos colores son dos líneas, cada una con su color y talle.
test('la misma prenda y talle en otro color es otra línea, con su stock', () => {
  const r = C.agregar([item('P1', 'P1-S', 2)], 'P1', 'P1-NEG-S', 1);
  assert.equal(r.resultado, 'agregado');
  const { lineas } = C.armarLineas(r.items, CATALOGO);
  assert.deepEqual(lineas.map((l) => [l.color, l.talle, l.stock, l.cantidad]), [['Crudo', 'S', 2, 2], ['Negro', 'S', 1, 1]]);
  assert.deepEqual(lineas.map(C.textoVariante), ['Crudo · Talle S', 'Negro · Talle S']);
});

test('textoVariante sin color (carrito de antes de #28 con una variante vieja) dice solo el talle', () => {
  assert.equal(C.textoVariante({ color: '', talle: 'M' }), 'Talle M');
});

test('una cantidad guardada mayor al stock se baja al stock y se avisa', () => {
  const { lineas, items } = C.armarLineas([item('P2', 'P2-L', 5)], CATALOGO);
  assert.equal(lineas[0].cantidad, 3);
  assert.equal(lineas[0].ajustada, true);
  assert.deepEqual(items, [item('P2', 'P2-L', 3)]);
});

test('una prenda o talle que ya no está o no tiene stock queda no disponible y fuera del subtotal', () => {
  const items = [
    item('P1', 'P1-L', 1), // talle sin stock
    item('P9', 'P9-M', 1), // prenda que ya no está activa
    item('P2', 'P1-S', 1), // variante de otra prenda
    item('P2', 'P2-L', 1),
  ];
  const { lineas } = C.armarLineas(items, CATALOGO);
  assert.deepEqual(lineas.map((l) => l.disponible), [false, false, false, true]);
  assert.equal(C.subtotal(lineas), 41000);
});

test('el precio sale del catálogo, nunca de lo guardado en el navegador (SPEC §7.1)', () => {
  const guardado = C.leer(JSON.stringify([{ producto_id: 'P2', variante_id: 'P2-L', cantidad: 1, precio: 1 }]));
  assert.equal(C.subtotal(C.armarLineas(guardado, CATALOGO).lineas), 41000);
});

test('textoCantidad usa singular y plural', () => {
  assert.equal(C.textoCantidad(1), '1 prenda');
  assert.equal(C.textoCantidad(0), '0 prendas');
  assert.equal(C.textoCantidad(3), '3 prendas');
});
