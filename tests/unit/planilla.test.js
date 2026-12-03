// Issue #15: armado de la planilla de pruebas con dobles de SpreadsheetApp.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargarAppsScript } = require('../helpers/apps-script');
const { LibroFalso, spreadsheetAppFalso } = require('../helpers/planilla-falsa');

function preparar() {
  const libro = new LibroFalso();
  const gs = cargarAppsScript({ SpreadsheetApp: spreadsheetAppFalso(libro) });
  return { libro, gs };
}

const PESTANAS = ['productos', 'variantes', 'zonas_envio', 'pedidos', 'items_pedido', 'config'];

test('arma todas las pestañas de SPEC §3 con sus encabezados y deja instrucciones primero', () => {
  const { libro, gs } = preparar();
  const resumen = JSON.parse(JSON.stringify(gs.armarPlanilla()));
  assert.deepEqual(resumen.creadas, PESTANAS);
  assert.deepEqual(resumen.conProblemas, []);
  assert.equal(libro.nombres()[0], 'instrucciones');
  assert.deepEqual(libro.getSheetByName('productos').valores()[0], ['id', 'nombre', 'categoria', 'descripcion', 'precio', 'fotos', 'activo']);
  assert.deepEqual(libro.getSheetByName('variantes').valores()[0], ['id', 'producto_id', 'talle', 'stock']);
  assert.deepEqual(libro.getSheetByName('zonas_envio').valores()[0], ['cp_desde', 'cp_hasta', 'zona', 'metodo']);
  for (const nombre of PESTANAS) assert.equal(libro.getSheetByName(nombre).filasFijas, 1, nombre);
});

test('una planilla recién armada solo pide los precios del correo', () => {
  const { gs } = preparar();
  gs.armarPlanilla();
  const errores = JSON.parse(JSON.stringify(gs.revisarPlanilla()));
  assert.deepEqual(errores.map((e) => [e.pestana, e.fila, e.columna]), [['config', 7, 'valor'], ['config', 8, 'valor']]);
  assert.match(errores[0].mensaje, /envio_correo_domicilio/);
});

test('desplegables para talle, activo, zona y método; números enteros con mínimo', () => {
  const { libro, gs } = preparar();
  gs.armarPlanilla();
  const reglas = (nombre) => libro.getSheetByName(nombre).validaciones.map((v) => [v.col, JSON.parse(JSON.stringify(v.regla))]);

  const variantes = Object.fromEntries(reglas('variantes'));
  assert.deepEqual(variantes[3].lista, ['S', 'M', 'L']);
  assert.equal(variantes[4].min, 0);
  assert.equal(variantes[4].permiteInvalido, false);

  const productos = Object.fromEntries(reglas('productos'));
  assert.deepEqual(productos[7].lista, ['sí', 'no']);
  assert.equal(productos[5].min, 1);

  const zonas = Object.fromEntries(reglas('zonas_envio'));
  assert.deepEqual([zonas[1].min, zonas[1].max], [1000, 9999]);
  assert.deepEqual(zonas[3].lista, ['CABA', 'GBA']);
  assert.deepEqual(zonas[4].lista, ['moto']);

  assert.equal(libro.getSheetByName('pedidos').validaciones.length, 0);
});

test('pedidos e items_pedido quedan protegidas enteras con advertencia; las demás solo el encabezado', () => {
  const { libro, gs } = preparar();
  gs.armarPlanilla();
  const pedidos = libro.getSheetByName('pedidos').protecciones;
  assert.equal(pedidos.length, 1);
  assert.equal(pedidos[0].tipo, 'SHEET');
  assert.equal(pedidos[0].soloAviso, true);
  const productos = libro.getSheetByName('productos').protecciones;
  assert.equal(productos.length, 1);
  assert.equal(productos[0].tipo, 'RANGE');
});

test('config arranca con el mail de avisos, el WhatsApp y las claves pendientes vacías', () => {
  const { libro, gs } = preparar();
  gs.armarPlanilla();
  const config = libro.getSheetByName('config').valores();
  assert.deepEqual(config[1], ['mail_avisos', 'sisa.tiendaweb@gmail.com']);
  assert.deepEqual(config[2], ['whatsapp', '11 6424 4895']);
  assert.deepEqual(config.slice(1).map((f) => f[0]), ['mail_avisos', 'whatsapp', 'instagram', 'texto_cambios', 'texto_arrepentimiento', 'envio_correo_domicilio', 'envio_correo_sucursal']);
});

test('volver a armar no borra lo cargado ni duplica config ni protecciones', () => {
  const { libro, gs } = preparar();
  gs.armarPlanilla();
  const productos = libro.getSheetByName('productos');
  productos.getRange(2, 1, 1, 7).setValues([['P001', 'Remera', 'remeras', '', 25000, 'https://a.test/1.jpg', 'sí']]);
  const config = libro.getSheetByName('config');
  config.getRange(3, 2).setValues([['1100000000']]);

  gs.armarPlanilla();

  assert.deepEqual(productos.valores()[1], ['P001', 'Remera', 'remeras', '', 25000, 'https://a.test/1.jpg', 'sí']);
  assert.equal(config.valores().length, 8);
  assert.deepEqual(config.valores()[2], ['whatsapp', '1100000000']);
  assert.equal(productos.protecciones.length, 1);
  assert.equal(libro.nombres().filter((n) => n === 'instrucciones').length, 1);
});

test('si una pestaña existe con otros encabezados, no la toca y lo informa', () => {
  const { libro, gs } = preparar();
  const vieja = libro.insertSheet('productos');
  vieja.getRange(1, 1, 1, 2).setValues([['codigo', 'titulo']]);
  vieja.getRange(2, 1, 1, 2).setValues([['X', 'Algo']]);

  const resumen = JSON.parse(JSON.stringify(gs.armarPlanilla()));

  assert.deepEqual(resumen.conProblemas, ['productos']);
  assert.deepEqual(vieja.valores(), [['codigo', 'titulo'], ['X', 'Algo']]);
  assert.equal(vieja.validaciones.length, 0);
});

// Escenario 4: instrucciones que explican cada pestaña.
test('las instrucciones explican cada pestaña y las tareas de todos los días, sin signos de exclamación', () => {
  const { libro, gs } = preparar();
  gs.armarPlanilla();
  const texto = libro.getSheetByName('instrucciones').valores().map((f) => f[0]).join('\n');
  for (const nombre of PESTANAS) assert.match(texto, new RegExp(`PESTAÑA[S]? [^\\n]*${nombre}`), nombre);
  for (const pestana of ['productos', 'variantes', 'zonas_envio']) {
    const columnas = gs.encabezados(pestana);
    for (const col of columnas) assert.match(texto, new RegExp(`(^|\\n|y )${col}[: ]`), `${pestana}.${col}`);
  }
  assert.match(texto, /Revisar planilla/);
  assert.match(texto, /Marketplace/);
  assert.doesNotMatch(texto, /[!¡]/);
});

test('el menú SISA ofrece armar y revisar', () => {
  const items = [];
  const libro = new LibroFalso();
  const app = spreadsheetAppFalso(libro);
  app.getUi = () => {
    const menu = { addItem: (t, f) => { items.push([t, f]); return menu; }, addToUi: () => {} };
    return { createMenu: () => menu };
  };
  const gs = cargarAppsScript({ SpreadsheetApp: app });
  gs.onOpen();
  assert.deepEqual(items, [['Armar planilla', 'armarPlanillaDesdeMenu'], ['Revisar planilla', 'revisarPlanillaDesdeMenu']]);
  for (const [, f] of items) assert.equal(typeof gs[f], 'function');
});

test('las validaciones entran en una hoja nueva de Google (1000 filas) y en una más chica', () => {
  const { libro, gs } = preparar();
  const chica = libro.insertSheet('variantes');
  chica.maxFilas = 50;
  assert.doesNotThrow(() => gs.armarPlanilla());
  assert.ok(chica.getMaxRows() >= gs.FILAS_CON_VALIDACION + 1);
  assert.ok(libro.getSheetByName('productos').getMaxRows() >= gs.FILAS_CON_VALIDACION + 1);
});

test('si config tiene otros encabezados, no se le agregan claves', () => {
  const { libro, gs } = preparar();
  const config = libro.insertSheet('config');
  config.getRange(1, 1, 1, 2).setValues([['nombre', 'dato']]);
  const resumen = JSON.parse(JSON.stringify(gs.armarPlanilla()));
  assert.deepEqual(resumen.conProblemas, ['config']);
  assert.deepEqual(config.valores(), [['nombre', 'dato']]);
});

test('el armado desde el menú informa las pestañas creadas y las que no tocó', () => {
  const libro = new LibroFalso();
  const app = spreadsheetAppFalso(libro);
  const alertas = [];
  app.getUi = () => ({ alert: (titulo, texto) => alertas.push([titulo, texto]), ButtonSet: { OK: 'OK' } });
  libro.insertSheet('pedidos').getRange(1, 1, 1, 1).setValues([['otra cosa']]);
  const gs = cargarAppsScript({ SpreadsheetApp: app });
  gs.armarPlanillaDesdeMenu();
  assert.equal(alertas.length, 1);
  assert.match(alertas[0][1], /Pestañas creadas: productos, variantes, zonas_envio, items_pedido, config\./);
  assert.match(alertas[0][1], /No se tocaron estas pestañas .*: pedidos\./);
  assert.doesNotMatch(alertas[0][1], /[!¡]/);
});
