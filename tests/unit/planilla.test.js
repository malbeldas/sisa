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

const PESTANAS = ['productos', 'variantes', 'zonas_envio', 'pedidos', 'items_pedido', 'arrepentimientos', 'config'];

test('arma todas las pestañas de SPEC §3 con sus encabezados y deja instrucciones primero', () => {
  const { libro, gs } = preparar();
  const resumen = JSON.parse(JSON.stringify(gs.armarPlanilla()));
  assert.deepEqual(resumen.creadas, PESTANAS);
  assert.deepEqual(resumen.conProblemas, []);
  assert.equal(libro.nombres()[0], 'instrucciones');
  assert.deepEqual(libro.getSheetByName('productos').valores()[0], ['id', 'nombre', 'categoria', 'descripcion', 'precio', 'fotos', 'activo']);
  assert.deepEqual(libro.getSheetByName('variantes').valores()[0], ['id', 'producto_id', 'color', 'talle', 'stock']);
  assert.deepEqual(libro.getSheetByName('items_pedido').valores()[0], ['pedido_id', 'variante_id', 'nombre_snapshot', 'color', 'talle', 'precio_unitario_snapshot', 'cantidad']);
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
  assert.equal(variantes[3], undefined, 'color es texto libre');
  assert.deepEqual(variantes[4].lista, ['S', 'M', 'L']);
  assert.equal(variantes[5].min, 0);
  assert.equal(variantes[5].permiteInvalido, false);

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
  assert.deepEqual(config.slice(1).map((f) => f[0]), ['mail_avisos', 'whatsapp', 'instagram', 'texto_cambios', 'texto_arrepentimiento', 'envio_correo_domicilio', 'envio_correo_sucursal',
    'correo_cp_origen', 'paquete_peso_g', 'paquete_alto_cm', 'paquete_ancho_cm', 'paquete_largo_cm']);
  // #19: el paquete típico arranca vacío (SPEC §9, pregunta 2 para el cliente): no se inventan medidas.
  assert.ok(config.slice(8).every((f) => f[1] === ''));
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
  assert.equal(config.valores().length, 13);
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

// #28 escenario 1: una planilla armada antes de #28 recibe la columna color sin perder lo cargado.
test('volver a armar una planilla sin color inserta la columna en variantes e items_pedido', () => {
  const { libro, gs } = preparar();
  const variantes = libro.insertSheet('variantes');
  variantes.getRange(1, 1, 3, 4).setValues([
    ['id', 'producto_id', 'talle', 'stock'],
    ['P001-S', 'P001', 'S', 3],
    ['P001-M', 'P001', 'M', 0],
  ]);
  variantes.getRange(2, 3).setDataValidation({ lista: ['S', 'M', 'L'] });
  const items = libro.insertSheet('items_pedido');
  items.getRange(1, 1, 2, 6).setValues([
    ['pedido_id', 'variante_id', 'nombre_snapshot', 'talle', 'precio_unitario_snapshot', 'cantidad'],
    ['ABC234', 'P001-S', 'Remera', 'S', 25000, 1],
  ]);

  const resumen = JSON.parse(JSON.stringify(gs.armarPlanilla()));

  assert.deepEqual(resumen.actualizadas, ['variantes', 'items_pedido']);
  assert.deepEqual(resumen.conProblemas, []);
  assert.deepEqual(variantes.valores(), [
    ['id', 'producto_id', 'color', 'talle', 'stock'],
    ['P001-S', 'P001', '', 'S', 3],
    ['P001-M', 'P001', '', 'M', 0],
  ]);
  assert.deepEqual(items.valores(), [
    ['pedido_id', 'variante_id', 'nombre_snapshot', 'color', 'talle', 'precio_unitario_snapshot', 'cantidad'],
    ['ABC234', 'P001-S', 'Remera', '', 'S', 25000, 1],
  ]);
  // La columna nueva no hereda el desplegable de talle.
  const ultimaDeColor = variantes.validaciones.filter((v) => v.col === 3).at(-1);
  assert.equal(ultimaDeColor.regla, null);

  // Revisar planilla pide completar el color de las filas viejas.
  const errores = JSON.parse(JSON.stringify(gs.revisarPlanilla()));
  assert.deepEqual(errores.filter((e) => e.pestana === 'variantes' && e.columna === 'color').map((e) => [e.fila, e.columna]), [[2, 'color'], [3, 'color']]);

  // Una segunda vez no inserta de nuevo.
  const otra = JSON.parse(JSON.stringify(gs.armarPlanilla()));
  assert.deepEqual(otra.actualizadas, []);
  assert.equal(variantes.valores()[0].length, 5);
});

test('columnasParaAgregar solo actúa con los encabezados de antes exactos', () => {
  const { gs } = preparar();
  const def = gs.pestanaPorNombre('variantes');
  const plano = (v) => JSON.parse(JSON.stringify(v));
  assert.deepEqual(plano(gs.columnasParaAgregar(def, ['id', 'producto_id', 'talle', 'stock', ''])), [{ clave: 'color', posicion: 3 }]);
  assert.deepEqual(plano(gs.columnasParaAgregar(def, ['id', 'producto_id', 'color', 'talle', 'stock'])), []);
  assert.deepEqual(plano(gs.columnasParaAgregar(def, ['codigo', 'producto_id', 'talle', 'stock', ''])), []);
  assert.deepEqual(plano(gs.columnasParaAgregar(gs.pestanaPorNombre('productos'), ['id'])), []);
});

test('el armado desde el menú avisa que hay que completar el color', () => {
  const libro = new LibroFalso();
  const app = spreadsheetAppFalso(libro);
  const alertas = [];
  app.getUi = () => ({ alert: (titulo, texto) => alertas.push([titulo, texto]), ButtonSet: { OK: 'OK' } });
  libro.insertSheet('variantes').getRange(1, 1, 1, 4).setValues([['id', 'producto_id', 'talle', 'stock']]);
  const gs = cargarAppsScript({ SpreadsheetApp: app });
  gs.armarPlanillaDesdeMenu();
  assert.match(alertas[0][1], /Se agregaron columnas nuevas en: variantes\. En variantes, completá la columna color/);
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

test('el menú SISA ofrece armar y revisar la planilla y revisar el ambiente', () => {
  const items = [];
  const libro = new LibroFalso();
  const app = spreadsheetAppFalso(libro);
  app.getUi = () => {
    const menu = { addItem: (t, f) => { items.push([t, f]); return menu; }, addToUi: () => {} };
    return { createMenu: () => menu };
  };
  const gs = cargarAppsScript({ SpreadsheetApp: app });
  gs.onOpen();
  assert.deepEqual(items, [['Armar planilla', 'armarPlanillaDesdeMenu'], ['Revisar planilla', 'revisarPlanillaDesdeMenu'],
    ['Revisar ambiente', 'revisarAmbienteDesdeMenu']]);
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
  assert.match(alertas[0][1], /Pestañas creadas: productos, variantes, zonas_envio, items_pedido, arrepentimientos, config\./);
  assert.match(alertas[0][1], /No se tocaron estas pestañas .*: pedidos\./);
  assert.doesNotMatch(alertas[0][1], /[!¡]/);
});
