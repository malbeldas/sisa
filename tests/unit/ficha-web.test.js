// Issue #8: talles, botón y textos de la ficha de prenda (web/js/ficha-logica.js).
// Issue #28: la clienta elige color y talle en la misma ficha.
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../../web/js/ficha-logica.js');

// `stock` = { color: { talle: stock } }, en el orden en que vienen de la planilla.
const prenda = (stock, extra = {}) => {
  const talles = [];
  for (const [color, porTalle] of Object.entries(stock)) {
    for (const [talle, n] of Object.entries(porTalle)) talles.push({ id: `P1-${color}-${talle}`, color, talle, stock: n });
  }
  return {
    id: 'P1', nombre: 'Remera de lino', categoria: 'remeras', descripcion: '', precio: 25000,
    fotos: ['https://ejemplo.test/a.jpg'], colores: Object.keys(stock), talles, ...extra,
  };
};

test('busca la prenda por el id de la URL', () => {
  const lista = [prenda({ Negro: { S: 1 } }), { ...prenda({}), id: 'P2' }];
  assert.equal(F.buscarPrenda(lista, 'P2').id, 'P2');
  assert.equal(F.buscarPrenda(lista, ' P1 ').id, 'P1');
  assert.equal(F.buscarPrenda(lista, 'P9'), null);
  assert.equal(F.buscarPrenda(lista, ''), null);
  assert.equal(F.buscarPrenda(lista, null), null);
});

// #8 escenarios 1 y 3: siempre S, M y L; los que no tienen stock no se ocultan.
test('las opciones de talle son siempre S, M y L en orden, y marcan cuáles no tienen stock', () => {
  const opciones = F.opcionesTalle(prenda({ Negro: { L: 3, S: 0 } }), 'Negro');
  assert.deepEqual(opciones, [
    { talle: 'S', varianteId: 'P1-Negro-S', stock: 0, disponible: false },
    { talle: 'M', varianteId: null, stock: 0, disponible: false },
    { talle: 'L', varianteId: 'P1-Negro-L', stock: 3, disponible: true },
  ]);
});

// #28 escenario 3: el stock de cada talle es el del color elegido.
test('al elegir un color, el talle muestra el stock de ese color', () => {
  const p = prenda({ Negro: { S: 2, M: 0 }, Blanco: { M: 4 } });
  assert.deepEqual(F.opcionesTalle(p, 'Blanco').map((o) => [o.talle, o.varianteId, o.stock, o.disponible]), [
    ['S', null, 0, false], ['M', 'P1-Blanco-M', 4, true], ['L', null, 0, false],
  ]);
  assert.deepEqual(F.opcionesTalle(p, 'Negro').map((o) => [o.talle, o.disponible]), [['S', true], ['M', false], ['L', false]]);
});

test('sin color elegido, un talle está disponible si algún color lo tiene, pero no elige variante', () => {
  const p = prenda({ Negro: { S: 2, M: 0 }, Blanco: { M: 4 } });
  assert.deepEqual(F.opcionesTalle(p, '').map((o) => [o.talle, o.varianteId, o.disponible]), [
    ['S', null, true], ['M', null, true], ['L', null, false],
  ]);
});

// #28 escenario 3: sin color y talle el botón está deshabilitado y dice qué falta.
test('el botón dice qué falta: color, talle o los dos', () => {
  const p = prenda({ Negro: { S: 2 }, Blanco: { M: 4 } });
  assert.deepEqual(F.estadoBoton(p, '', ''), { habilitado: false, texto: 'Elegí un color y un talle' });
  assert.deepEqual(F.estadoBoton(p, '', 'S'), { habilitado: false, texto: 'Elegí un color' });
  assert.deepEqual(F.estadoBoton(p, 'Negro', ''), { habilitado: false, texto: 'Elegí un talle' });
  assert.deepEqual(F.estadoBoton(p, 'Negro', 'M'), { habilitado: false, texto: 'Elegí un talle' }, 'M no tiene stock en negro');
  assert.deepEqual(F.estadoBoton(p, 'Rojo', 'S'), { habilitado: false, texto: 'Elegí un color' });
  assert.deepEqual(F.estadoBoton(p, 'Negro', 'S'), { habilitado: true, texto: 'Agregar al carrito' });
});

test('la variante elegida es la del color y el talle', () => {
  const p = prenda({ Negro: { S: 2 }, Blanco: { S: 1 } });
  assert.equal(F.opcionElegida(p, 'Blanco', 'S').varianteId, 'P1-Blanco-S');
  assert.equal(F.opcionElegida(p, 'Blanco', 'S').stock, 1);
  assert.equal(F.opcionElegida(p, '', 'S'), null);
  assert.equal(F.opcionElegida(p, 'Negro', 'X'), null);
});

// #28 escenario 4: un color sin stock en ningún talle no se puede elegir.
test('un color sin stock en ningún talle sale como no disponible y no cuenta como elegido', () => {
  const p = prenda({ Negro: { S: 0, M: 0 }, Blanco: { M: 4 } });
  assert.deepEqual(F.opcionesColor(p), [{ color: 'Negro', disponible: false }, { color: 'Blanco', disponible: true }]);
  assert.equal(F.opcionElegida(p, 'Negro', 'S'), null);
  assert.deepEqual(F.estadoBoton(p, 'Negro', 'M'), { habilitado: false, texto: 'Elegí un color' });
});

// #28 escenario 6: con un solo color, ya viene elegido.
test('una prenda de un solo color lo trae elegido; con varios no', () => {
  assert.equal(F.colorInicial(prenda({ Negro: { S: 1 } })), 'Negro');
  assert.equal(F.colorInicial(prenda({ Negro: { S: 1 }, Blanco: { S: 1 } })), '');
  assert.equal(F.colorInicial(prenda({ Negro: { S: 0 } })), '', 'sin stock no se elige');
  const p = prenda({ Negro: { S: 0, M: 2 } });
  assert.deepEqual(F.estadoBoton(p, F.colorInicial(p), ''), { habilitado: false, texto: 'Elegí un talle' });
});

test('una prenda sin stock en ningún color deshabilita el botón con "Sin stock"', () => {
  const p = prenda({ Negro: { S: 0, M: 0 } });
  assert.equal(F.hayStock(p), false);
  assert.deepEqual(F.estadoBoton(p, 'Negro', 'S'), { habilitado: false, texto: 'Sin stock' });
  assert.deepEqual(F.estadoBoton(prenda({}), '', ''), { habilitado: false, texto: 'Sin stock' });
});

test('el texto alternativo de las fotos lleva el nombre y el número de foto', () => {
  assert.equal(F.textoFoto(prenda({}), 0), 'Remera de lino');
  const dos = prenda({}, { fotos: ['https://a.test/1.jpg', 'https://a.test/2.jpg'] });
  assert.equal(F.textoFoto(dos, 1), 'Remera de lino, foto 2 de 2');
});

test('los textos de confirmación nombran la prenda, el color y el talle', () => {
  const p = prenda({ Negro: { M: 1 } });
  assert.equal(F.textoConfirmacion(p, 'Negro', 'M', 'agregado'), 'Agregaste Remera de lino, Negro, talle M, al carrito.');
  assert.match(F.textoConfirmacion(p, 'Negro', 'M', 'tope'), /todas las unidades disponibles de Remera de lino, Negro, talle M/);
  assert.match(F.textoConfirmacion(p, 'Negro', 'M', 'sin_stock'), /No hay stock/);
});
