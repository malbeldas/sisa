// Issue #7: la acción `catalogo` devuelve solo prendas activas con variantes y stock (SPEC §4).
// Issue #28: cada prenda sale una sola vez, con sus colores y el stock de cada talle por color.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargarAppsScript } = require('../helpers/apps-script');
const { LibroFalso, spreadsheetAppFalso } = require('../helpers/planilla-falsa');

const plano = (v) => JSON.parse(JSON.stringify(v));

const CAB_PRODUCTOS = ['id', 'nombre', 'categoria', 'descripcion', 'precio', 'fotos', 'activo'];
const CAB_VARIANTES = ['id', 'producto_id', 'color', 'talle', 'stock'];
const FOTO = 'https://ejemplo.test/p001-1.jpg';

function productos(...filas) { return [CAB_PRODUCTOS, ...filas]; }
function variantes(...filas) { return [CAB_VARIANTES, ...filas]; }

const gs = cargarAppsScript();
const catalogo = (p, v) => plano(gs.armarCatalogo(p, v));

test('devuelve las prendas activas con sus talles, en el orden de la planilla', () => {
  const salida = catalogo(
    productos(
      ['P002', 'Pantalón recto', 'pantalones', 'Lino', 41000, FOTO, 'sí'],
      ['P001', 'Remera básica', 'remeras', '', '25000', `${FOTO}\nhttps://ejemplo.test/p001-2.jpg`, 'Si'],
    ),
    variantes(
      ['P001-L', 'P001', 'Negro', 'L', 1],
      ['P001-S', 'P001', 'Negro', 's', '3'],
      ['P002-M', 'P002', 'Crudo', 'M', 0],
    ),
  );
  assert.deepEqual(salida, [
    {
      id: 'P002', nombre: 'Pantalón recto', categoria: 'pantalones', descripcion: 'Lino', precio: 41000,
      fotos: [FOTO], colores: ['Crudo'], talles: [{ id: 'P002-M', color: 'Crudo', talle: 'M', stock: 0 }],
    },
    {
      id: 'P001', nombre: 'Remera básica', categoria: 'remeras', descripcion: '', precio: 25000,
      fotos: [FOTO, 'https://ejemplo.test/p001-2.jpg'], colores: ['Negro'],
      talles: [{ id: 'P001-S', color: 'Negro', talle: 'S', stock: 3 }, { id: 'P001-L', color: 'Negro', talle: 'L', stock: 1 }],
    },
  ]);
});

// #28 escenario 2.
test('una prenda con dos colores sale una sola vez, con sus colores y el stock de cada talle por color', () => {
  const salida = catalogo(
    productos(['P001', 'Remera', 'remeras', '', 25000, FOTO, 'sí']),
    variantes(
      ['P001-BLA-M', 'P001', 'Blanco', 'M', 0],
      ['P001-NEG-S', 'P001', 'Negro', 'S', 2],
      ['P001-BLA-S', 'P001', 'Blanco', 'S', 4],
      ['P001-NEG-L', 'P001', ' negro ', 'L', 1],
    ),
  );
  assert.equal(salida.length, 1);
  assert.deepEqual(salida[0].colores, ['Blanco', 'Negro']);
  assert.deepEqual(salida[0].talles, [
    { id: 'P001-BLA-S', color: 'Blanco', talle: 'S', stock: 4 },
    { id: 'P001-BLA-M', color: 'Blanco', talle: 'M', stock: 0 },
    { id: 'P001-NEG-S', color: 'Negro', talle: 'S', stock: 2 },
    { id: 'P001-NEG-L', color: 'Negro', talle: 'L', stock: 1 },
  ]);
});

test('no devuelve las prendas inactivas ni sus variantes', () => {
  const salida = catalogo(
    productos(
      ['P001', 'Remera', 'remeras', '', 25000, FOTO, 'no'],
      ['P002', 'Camisa', 'camisas', '', 30000, FOTO, ''],
      ['P003', 'Falda', 'faldas', '', 30000, FOTO, 'sí'],
    ),
    variantes(['P001-S', 'P001', 'Negro', 'S', 3], ['P003-S', 'P003', 'Negro', 'S', 1]),
  );
  assert.deepEqual(salida.map((p) => p.id), ['P003']);
});

test('una prenda activa sin variantes aparece sin colores ni talles', () => {
  const salida = catalogo(productos(['P001', 'Remera', 'remeras', '', 25000, FOTO, 'sí']), variantes());
  assert.deepEqual(salida[0].colores, []);
  assert.deepEqual(salida[0].talles, []);
});

test('saltea las prendas mal cargadas en vez de mostrarlas rotas', () => {
  const salida = catalogo(
    productos(
      ['', 'Sin id', 'remeras', '', 25000, FOTO, 'sí'],
      ['P002', '', 'remeras', '', 25000, FOTO, 'sí'],
      ['P003', 'Precio cero', 'remeras', '', 0, FOTO, 'sí'],
      ['P004', 'Precio con punto', 'remeras', '', '25.000', FOTO, 'sí'],
      ['P005', 'Sin foto', 'remeras', '', 25000, '', 'sí'],
      ['P006', 'Foto http', 'remeras', '', 25000, 'http://ejemplo.test/a.jpg', 'sí'],
      ['P007', 'Bien', 'remeras', '', 25000, `http://ejemplo.test/a.jpg, ${FOTO}`, 'sí'],
      ['P007', 'Id repetido', 'remeras', '', 99000, FOTO, 'sí'],
    ),
    variantes(),
  );
  assert.deepEqual(salida.map((p) => [p.id, p.nombre, p.fotos]), [['P007', 'Bien', [FOTO]]]);
});

test('saltea variantes inválidas, sin color, de otras prendas o con color y talle repetidos', () => {
  const salida = catalogo(
    productos(['P001', 'Remera', 'remeras', '', 25000, FOTO, 'sí']),
    variantes(
      ['P001-XL', 'P001', 'Negro', 'XL', 2],
      ['P001-S', 'P001', 'Negro', 'S', -1],
      ['P001-S2', 'P001', 'Negro', 'S', 'dos'],
      ['P001-M', 'P001', 'Negro', 'M', 2],
      ['P001-M2', 'P001', 'NEGRO', 'M', 5],
      ['P001-L0', 'P001', '', 'L', 5],
      ['', 'P001', 'Negro', 'L', 5],
      ['P009-S', 'P009', 'Negro', 'S', 1],
      ['P001-BLA-M', 'P001', 'Blanco', 'M', 1],
    ),
  );
  assert.deepEqual(salida[0].colores, ['Negro', 'Blanco']);
  assert.deepEqual(salida[0].talles, [
    { id: 'P001-M', color: 'Negro', talle: 'M', stock: 2 },
    { id: 'P001-BLA-M', color: 'Blanco', talle: 'M', stock: 1 },
  ]);
});

test('un id de variante repetido no sale en ninguna fila, aunque la otra sea de otra prenda o esté inactiva (#36)', () => {
  const salida = catalogo(
    productos(
      ['P1', 'Remera', 'remeras', '', 10000, FOTO, 'sí'],
      ['P2', 'Tapado', 'abrigos', '', 90000, FOTO, 'sí'],
      ['P3', 'Vieja', 'remeras', '', 5000, FOTO, 'no'],
    ),
    variantes(
      ['V1', 'P1', 'Negro', 'S', 4],
      ['V1', 'P2', 'Rojo', 'M', 1],
      ['V7', 'P3', 'Negro', 'S', 0],
      [' V7 ', 'P1', 'Negro', 'M', 3],
      ['V8', 'P1', 'Negro', 'L', 2],
      ['', 'P1', 'Blanco', 'S', 1],
      ['', 'P2', 'Blanco', 'S', 1],
    ),
  );
  assert.deepEqual(salida.map((p) => p.talles), [
    [{ id: 'V8', color: 'Negro', talle: 'L', stock: 2 }],
    [],
  ]);
});

test('una planilla vieja de variantes sin la columna color no arma el catálogo', () => {
  assert.throws(
    () => gs.armarCatalogo(productos(), [['id', 'producto_id', 'talle', 'stock'], ['P001-S', 'P001', 'S', 1]]),
    (err) => err.name === 'ErrorPlanilla',
  );
});

test('con los encabezados cambiados no arma el catálogo', () => {
  assert.throws(
    () => gs.armarCatalogo([['id', 'nombre', 'precio']], variantes()),
    (err) => err.name === 'ErrorPlanilla',
  );
});

// --- Web App (doGet) con dobles de SpreadsheetApp y ContentService ---

function contentServiceFalso() {
  return {
    MimeType: { JSON: 'application/json' },
    createTextOutput(texto) {
      return { texto, tipo: null, setMimeType(t) { this.tipo = t; return this; } };
    },
  };
}

function webApp(libro) {
  const errores = [];
  const ctx = cargarAppsScript({
    SpreadsheetApp: spreadsheetAppFalso(libro),
    ContentService: contentServiceFalso(),
    console: { error: (m) => errores.push(m), log() {} },
  });
  const get = (parameter) => {
    const salida = ctx.doGet({ parameter });
    assert.equal(salida.tipo, 'application/json');
    return JSON.parse(salida.texto);
  };
  return { get, errores };
}

function libroCon(valores) {
  const libro = new LibroFalso();
  for (const [nombre, filas] of Object.entries(valores)) {
    libro.insertSheet(nombre).getRange(1, 1, filas.length, filas[0].length).setValues(filas);
  }
  return libro;
}

test('GET ?action=catalogo responde las prendas en JSON', () => {
  const libro = libroCon({
    productos: productos(['P001', 'Remera', 'remeras', '', 25000, FOTO, 'sí']),
    variantes: variantes(['P001-S', 'P001', 'Negro', 'S', 3]),
    pedidos: [['id', 'nombre', 'email'], ['X1', 'Clienta', 'clienta@ejemplo.test']],
  });
  const { get } = webApp(libro);
  const respuesta = get({ action: 'catalogo' });
  assert.equal(respuesta.ok, true);
  assert.deepEqual(respuesta.prendas.map((p) => p.id), ['P001']);
  assert.ok(!JSON.stringify(respuesta).includes('clienta@'), 'no expone pedidos');
});

test('una acción desconocida o ausente responde accion_desconocida', () => {
  const { get } = webApp(new LibroFalso());
  assert.deepEqual(get({ action: 'borrar' }), { ok: false, error: 'accion_desconocida' });
  assert.deepEqual(get({ action: 'toString' }), { ok: false, error: 'accion_desconocida' });
  assert.deepEqual(get({}), { ok: false, error: 'accion_desconocida' });
});

test('si falta una pestaña o cambió el esquema responde planilla_invalida', () => {
  const sinVariantes = webApp(libroCon({ productos: productos() }));
  assert.deepEqual(sinVariantes.get({ action: 'catalogo' }), { ok: false, error: 'planilla_invalida' });
  assert.equal(sinVariantes.errores.length, 1);

  const cambiada = webApp(libroCon({ productos: [['nombre', 'precio']], variantes: variantes() }));
  assert.deepEqual(cambiada.get({ action: 'catalogo' }), { ok: false, error: 'planilla_invalida' });
});
