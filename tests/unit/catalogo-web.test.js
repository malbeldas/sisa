// Issue #7: filtros, orden y textos de la pantalla de catálogo (web/js/catalogo-logica.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../../web/js/catalogo-logica.js');

const prenda = (id, categoria, precio, talles) => ({
  id, nombre: `Prenda ${id}`, categoria, descripcion: '', precio, fotos: ['https://ejemplo.test/a.jpg'],
  talles: Object.entries(talles).map(([talle, stock]) => ({ id: `${id}-${talle}`, talle, stock })),
});

const PRENDAS = [
  prenda('P1', 'Remeras', 25000, { S: 2, M: 0 }),
  prenda('P2', 'pantalones', 41000, { M: 1, L: 3 }),
  prenda('P3', 'remeras ', 18000, { S: 0, M: 0, L: 0 }),
  prenda('P4', 'Camisas', 25000, { L: 1 }),
];
const ids = (lista) => lista.map((p) => p.id);

test('sin filtros muestra todas en el orden de la planilla', () => {
  assert.deepEqual(ids(L.filtrarYOrdenar(PRENDAS, {})), ['P1', 'P2', 'P3', 'P4']);
  assert.equal(L.hayFiltros({ categoria: '', talle: '', orden: '' }), false);
});

test('las categorías se juntan sin importar mayúsculas ni espacios y salen ordenadas', () => {
  assert.deepEqual(L.categorias(PRENDAS), [
    { valor: 'camisas', texto: 'Camisas' },
    { valor: 'pantalones', texto: 'Pantalones' },
    { valor: 'remeras', texto: 'Remeras' },
  ]);
});

test('filtra por categoría', () => {
  assert.deepEqual(ids(L.filtrarYOrdenar(PRENDAS, { categoria: 'remeras' })), ['P1', 'P3']);
});

test('filtra por talle mostrando solo las prendas con stock en ese talle', () => {
  assert.deepEqual(ids(L.filtrarYOrdenar(PRENDAS, { talle: 'M' })), ['P2']);
  assert.deepEqual(ids(L.filtrarYOrdenar(PRENDAS, { talle: 'L' })), ['P2', 'P4']);
});

test('ordena por precio; ante igual precio respeta el orden de la planilla', () => {
  assert.deepEqual(ids(L.filtrarYOrdenar(PRENDAS, { orden: 'precio-asc' })), ['P3', 'P1', 'P4', 'P2']);
  assert.deepEqual(ids(L.filtrarYOrdenar(PRENDAS, { orden: 'precio-desc' })), ['P2', 'P1', 'P4', 'P3']);
});

test('combina filtros y orden', () => {
  const lista = L.filtrarYOrdenar(PRENDAS, { categoria: 'remeras', orden: 'precio-asc' });
  assert.deepEqual(ids(lista), ['P3', 'P1']);
});

test('sin resultados devuelve una lista vacía y avisa que hay filtros', () => {
  const filtros = { categoria: 'camisas', talle: 'S' };
  assert.deepEqual(L.filtrarYOrdenar(PRENDAS, filtros), []);
  assert.equal(L.hayFiltros(filtros), true);
});

test('una prenda sin stock en ningún talle se marca sin stock', () => {
  assert.equal(L.sinStock(PRENDAS[2]), true);
  assert.equal(L.sinStock({ talles: [] }), true);
  assert.equal(L.sinStock(PRENDAS[0]), false);
  assert.deepEqual(L.tallesConStock(prenda('X', 'a', 1, { L: 1, S: 1, M: 0 })), ['S', 'L']);
});

// #28: con varios colores, el talle se cuenta una vez si tiene stock en algún color.
test('los talles con stock no se repiten entre colores y el filtro mira todos los colores', () => {
  const p = {
    id: 'P5', categoria: 'remeras', precio: 1, colores: ['Negro', 'Blanco'],
    talles: [
      { id: 'a', color: 'Negro', talle: 'S', stock: 1 }, { id: 'b', color: 'Negro', talle: 'M', stock: 0 },
      { id: 'c', color: 'Blanco', talle: 'S', stock: 2 }, { id: 'd', color: 'Blanco', talle: 'M', stock: 3 },
    ],
  };
  assert.deepEqual(L.tallesConStock(p), ['S', 'M']);
  assert.deepEqual(ids(L.filtrarYOrdenar([p], { talle: 'M' })), ['P5']);
  assert.deepEqual(ids(L.filtrarYOrdenar([p], { talle: 'L' })), []);
});

test('formatea el precio en pesos y cuenta resultados', () => {
  assert.equal(L.formatearPrecio(25000), '$ 25.000');
  assert.equal(L.formatearPrecio(1250000), '$ 1.250.000');
  assert.equal(L.formatearPrecio(900), '$ 900');
  assert.equal(L.textoResultados(1), '1 prenda');
  assert.equal(L.textoResultados(0), '0 prendas');
});

test('no modifica la lista original', () => {
  const copia = JSON.stringify(PRENDAS);
  L.filtrarYOrdenar(PRENDAS, { orden: 'precio-desc' });
  assert.equal(JSON.stringify(PRENDAS), copia);
});

test('#78: el botón plegado de los filtros cuenta los filtros y el orden elegidos', () => {
  assert.equal(L.textoFiltrosActivos({}), '');
  assert.equal(L.textoFiltrosActivos(undefined), '');
  assert.equal(L.textoFiltrosActivos({ categoria: 'remeras' }), '(1)');
  assert.equal(L.textoFiltrosActivos({ categoria: 'remeras', talle: 'M', orden: 'precio-asc' }), '(3)');
});

// Issue #92: categorías de la portada con la foto de su primera prenda.
test('categoriasConFoto: una por categoría, en orden alfabético, con la foto de la primera prenda de la planilla', () => {
  const prendas = [
    { id: 'A', categoria: 'Remeras', fotos: ['https://f.test/a1.jpg', 'https://f.test/a2.jpg'] },
    { id: 'B', categoria: 'pantalones', fotos: ['https://f.test/b.jpg'] },
    { id: 'C', categoria: ' remeras', fotos: ['https://f.test/c.jpg'] },
    { id: 'D', categoria: 'Camisas y blusas', fotos: ['https://f.test/d.jpg'] },
  ];
  assert.deepEqual(L.categoriasConFoto(prendas), [
    { valor: 'camisas y blusas', texto: 'Camisas y blusas', foto: 'https://f.test/d.jpg', href: 'prendas.html?categoria=camisas%20y%20blusas' },
    { valor: 'pantalones', texto: 'Pantalones', foto: 'https://f.test/b.jpg', href: 'prendas.html?categoria=pantalones' },
    { valor: 'remeras', texto: 'Remeras', foto: 'https://f.test/a1.jpg', href: 'prendas.html?categoria=remeras' },
  ]);
});

test('categoriasConFoto: una prenda sin stock también da la foto (la categoría tiene prendas activas)', () => {
  assert.deepEqual(L.categoriasConFoto(PRENDAS).map((c) => [c.valor, c.foto]), [
    ['camisas', 'https://ejemplo.test/a.jpg'],
    ['pantalones', 'https://ejemplo.test/a.jpg'],
    ['remeras', 'https://ejemplo.test/a.jpg'],
  ]);
});

test('categoriasConFoto: saltea prendas sin foto o sin categoría, y sin prendas no hay categorías', () => {
  const prendas = [
    { id: 'A', categoria: 'Faldas', fotos: [] },
    { id: 'B', categoria: 'faldas', fotos: ['https://f.test/b.jpg'] },
    { id: 'C', categoria: '', fotos: ['https://f.test/c.jpg'] },
    { id: 'D', categoria: 'Calzado' },
  ];
  assert.deepEqual(L.categoriasConFoto(prendas).map((c) => [c.texto, c.foto]), [['Faldas', 'https://f.test/b.jpg']]);
  assert.deepEqual(L.categoriasConFoto([]), []);
  assert.deepEqual(L.categoriasConFoto(undefined), []);
});

test('categoriasConFoto: el link sirve para volver a leer la categoría de la dirección', () => {
  const [c] = L.categoriasConFoto([{ id: 'A', categoria: 'Accesorios & más', fotos: ['https://f.test/a.jpg'] }]);
  assert.equal(L.categoriaDeUrl('?' + c.href.split('?')[1]), c.valor);
});
