// Issue #15: lo que cargan las dueñas se revisa antes de que lo lea la tienda.
// Issue #28: variantes por color y talle.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargarAppsScript } = require('../helpers/apps-script');

const gs = cargarAppsScript();
// Los objetos del contexto vm son de otro "realm": se comparan como JSON.
const plano = (v) => JSON.parse(JSON.stringify(v));

const CAB_PRODUCTOS = ['id', 'nombre', 'categoria', 'descripcion', 'precio', 'fotos', 'activo'];
const CAB_VARIANTES = ['id', 'producto_id', 'color', 'talle', 'stock'];
const CAB_ZONAS = ['cp_desde', 'cp_hasta', 'zona', 'metodo'];
const CAB_CONFIG = ['clave', 'valor'];

const FOTO = 'https://ejemplo.test/p001-1.jpg';

function datosValidos() {
  return {
    productos: [
      CAB_PRODUCTOS,
      ['P001', 'Remera básica', 'remeras', 'Algodón', 25000, `${FOTO}\nhttps://ejemplo.test/p001-2.jpg`, 'sí'],
      ['P002', 'Pantalón recto', 'pantalones', '', '41000', FOTO, 'no'],
    ],
    variantes: [
      CAB_VARIANTES,
      ['P001-S', 'P001', 'Negro', 'S', 3],
      ['P001-M', 'P001', 'Negro', 'M', 0],
      ['P002-L', 'P002', 'Negro', 'L', '2'],
    ],
    zonas_envio: [
      CAB_ZONAS,
      [1000, 1499, 'CABA', 'moto'],
      [1600, 1699, 'GBA', 'moto'],
    ],
    config: [
      CAB_CONFIG,
      ['mail_avisos', 'sisa.tiendaweb@gmail.com'],
      ['whatsapp', ''],
      ['envio_correo_domicilio', 9000],
      ['envio_correo_sucursal', '7000'],
    ],
  };
}

function errores(datos) {
  return plano(gs.validarPlanilla(datos));
}

test('una planilla bien cargada no tiene errores', () => {
  assert.deepEqual(errores(datosValidos()), []);
});

test('filas vacías en el medio se ignoran y el número de fila es el de la planilla', () => {
  const datos = datosValidos();
  datos.productos.splice(2, 0, ['', '', '', '', '', '', '']);
  datos.productos[3][4] = 'abc';
  const e = errores(datos);
  assert.equal(e.length, 1);
  assert.equal(e[0].fila, 4);
  assert.equal(e[0].columna, 'precio');
});

// Escenario 1: alta de prenda con fotos, precio, talles, stock y activa.
test('alta: precio, activo y fotos se validan', () => {
  const datos = datosValidos();
  datos.productos.push(['P003', 'Vestido', 'vestidos', '', '12.500', 'http://inseguro.test/a.jpg', 'tal vez']);
  const e = errores(datos);
  const porColumna = Object.fromEntries(e.map((x) => [x.columna, x]));
  assert.match(porColumna.precio.mensaje, /sin puntos ni signo \$/);
  assert.match(porColumna.fotos.mensaje, /https:\/\//);
  assert.match(porColumna.activo.mensaje, /sí o no/);
  assert.ok(e.every((x) => x.pestana === 'productos' && x.fila === 4));
});

test('alta: "Si" sin acento y con mayúscula cuenta como sí', () => {
  const datos = datosValidos();
  datos.productos[1][6] = ' Si ';
  assert.deepEqual(errores(datos), []);
});

test('alta: una prenda activa sin fotos es un error; una inactiva no', () => {
  const datos = datosValidos();
  datos.productos[1][5] = '';
  datos.productos[2][5] = '';
  const e = errores(datos);
  assert.equal(e.length, 1);
  assert.equal(e[0].fila, 2);
  assert.match(e[0].mensaje, /al menos una foto/);
});

test('alta: campos obligatorios vacíos', () => {
  const datos = datosValidos();
  datos.productos.push(['P003', '', '', '', '', '', '']);
  const columnas = errores(datos).map((x) => x.columna).sort();
  assert.deepEqual(columnas, ['activo', 'categoria', 'nombre', 'precio']);
});

test('alta: ids de prenda y de variante no se repiten', () => {
  const datos = datosValidos();
  datos.productos.push(['P001', 'Otra', 'remeras', '', 1000, FOTO, 'no']);
  datos.variantes.push(['P001-S', 'P002', 'Negro', 'M', 1]);
  const e = errores(datos);
  assert.equal(e.length, 2);
  assert.match(e[0].mensaje, /ya está en la fila 2/);
  assert.equal(e[1].pestana, 'variantes');
});

test('alta: talle fuera de S, M o L y stock negativo o con decimales', () => {
  const datos = datosValidos();
  datos.variantes.push(['P002-XL', 'P002', 'Negro', 'XL', -1]);
  datos.variantes.push(['P002-S', 'P002', 'Negro', 'S', 1.5]);
  const e = errores(datos);
  assert.deepEqual(e.map((x) => [x.fila, x.columna]), [[5, 'talle'], [5, 'stock'], [6, 'stock']]);
});

test('alta: la variante tiene que apuntar a una prenda existente', () => {
  const datos = datosValidos();
  datos.variantes.push(['P999-S', 'P999', 'Negro', 'S', 1]);
  const e = errores(datos);
  assert.equal(e.length, 1);
  assert.match(e[0].mensaje, /No hay ninguna prenda con id "P999"/);
});

// #28 escenario 1: una prenda no repite color y talle; el color es obligatorio.
test('alta: una prenda no puede tener dos filas del mismo color y talle', () => {
  const datos = datosValidos();
  datos.variantes.push(['P001-S2', 'P001', ' negro ', 's', 1]);
  const e = errores(datos);
  assert.equal(e.length, 1);
  assert.equal(e[0].columna, 'talle');
  assert.match(e[0].mensaje, /ya tiene el color negro en talle s en la fila 2/);
});

test('alta: el mismo talle en otro color es válido', () => {
  const datos = datosValidos();
  datos.variantes.push(['P001-BLA-S', 'P001', 'Blanco', 'S', 1]);
  assert.deepEqual(errores(datos), []);
});

test('alta: una variante sin color es un error', () => {
  const datos = datosValidos();
  datos.variantes.push(['P001-L', 'P001', '', 'L', 1]);
  const e = errores(datos);
  assert.deepEqual(e.map((x) => [x.pestana, x.fila, x.columna, x.mensaje]), [['variantes', 5, 'color', 'No puede quedar vacía.']]);
});

test('una pestaña variantes sin la columna color pide volver a armar la planilla', () => {
  const datos = datosValidos();
  datos.variantes = [['id', 'producto_id', 'talle', 'stock'], ['P001-S', 'P001', 'S', 3]];
  const e = errores(datos);
  assert.equal(e.length, 1);
  assert.equal(e[0].columna, 'color');
  assert.match(e[0].mensaje, /Armar planilla/);
});

// Escenario 2: baja con stock 0 o activo en no es una carga válida.
test('baja: stock 0 y activo en no son valores válidos', () => {
  const datos = datosValidos();
  datos.variantes[1][4] = 0;
  datos.productos[1][6] = 'no';
  assert.deepEqual(errores(datos), []);
});

// Escenario 3: tabla de zonas.
test('zonas: CP de 4 cifras, zona y método del desplegable', () => {
  const datos = datosValidos();
  datos.zonas_envio.push([999, 10000, 'Interior', 'correo']);
  const columnas = errores(datos).map((x) => x.columna);
  assert.deepEqual(columnas, ['cp_desde', 'cp_hasta', 'zona', 'metodo']);
});

// #30 escenario 5: la moto es a convenir, la pestaña no pide precio.
test('#30 escenario 5: zonas sin precio no da error', () => {
  const datos = datosValidos();
  assert.deepEqual(datos.zonas_envio[0], ['cp_desde', 'cp_hasta', 'zona', 'metodo']);
  assert.deepEqual(errores(datos), []);
});

test('zonas: cp_hasta menor que cp_desde', () => {
  const datos = datosValidos();
  datos.zonas_envio.push([1800, 1700, 'GBA', 'moto']);
  const e = errores(datos);
  assert.equal(e.length, 1);
  assert.equal(e[0].columna, 'cp_hasta');
});

test('zonas: rangos superpuestos se marcan; los contiguos no', () => {
  const datos = datosValidos();
  datos.zonas_envio.push([1500, 1599, 'CABA', 'moto']); // contiguo con 1000-1499
  datos.zonas_envio.push([1450, 1460, 'GBA', 'moto']); // dentro de 1000-1499
  const e = errores(datos);
  assert.equal(e.length, 1);
  assert.equal(e[0].fila, 5);
  assert.match(e[0].mensaje, /se superpone con el de la fila 2/);
});

test('zonas: un solo código postal (desde = hasta) es válido', () => {
  const datos = datosValidos();
  datos.zonas_envio.push([1700, 1700, 'GBA', 'moto']);
  assert.deepEqual(errores(datos), []);
});

test('config: claves repetidas', () => {
  const datos = datosValidos();
  datos.config.push(['whatsapp', '1100000000']);
  const e = errores(datos);
  assert.equal(e.length, 1);
  assert.equal(e[0].pestana, 'config');
});

test('encabezados cambiados se informan sin revisar las filas', () => {
  const datos = datosValidos();
  datos.productos[0] = ['id', 'Nombre', 'categoria', 'descripcion', 'precio', 'fotos', 'activo'];
  const e = errores(datos);
  assert.equal(e.length, 1);
  assert.equal(e[0].fila, 1);
  assert.match(e[0].mensaje, /tiene que llamarse "nombre"/);
});

test('falta una pestaña', () => {
  const datos = datosValidos();
  delete datos.zonas_envio;
  const e = errores(datos);
  assert.equal(e.length, 1);
  assert.equal(e[0].pestana, 'zonas_envio');
});

test('describirErrores corta en el máximo y avisa cuántos faltan', () => {
  const lista = Array.from({ length: 3 }, (_, i) => ({ pestana: 'productos', fila: i + 2, columna: 'precio', mensaje: 'x' }));
  const texto = gs.describirErrores(lista, 2);
  assert.equal(texto, 'productos, fila 2, columna precio: x\nproductos, fila 3, columna precio: x\nY 1 más. Corregí estos y volvé a revisar.');
});

test('separarFotos acepta saltos de línea y comas', () => {
  assert.deepEqual(plano(gs.separarFotos('https://a.test/1.jpg,\n https://a.test/2.jpg\n')), ['https://a.test/1.jpg', 'https://a.test/2.jpg']);
});

// Issue #10: precios fijos de Correo Argentino en config.
test('config: falta o error en los precios del correo se informa', () => {
  const datos = datosValidos();
  datos.config[3][1] = '';
  datos.config[4][1] = '7.000';
  let e = errores(datos);
  assert.deepEqual(e.map((x) => [x.pestana, x.fila, x.columna]), [['config', 4, 'valor'], ['config', 5, 'valor']]);
  assert.match(e[0].mensaje, /Falta el precio de envio_correo_domicilio/);
  assert.match(e[1].mensaje, /sin puntos ni signo \$/);

  const sinClave = datosValidos();
  sinClave.config.splice(4, 1);
  e = errores(sinClave);
  assert.equal(e.length, 1);
  assert.match(e[0].mensaje, /Falta la clave envio_correo_sucursal/);
});
