/**
 * Acción `catalogo` (SPEC §4): prendas activas con sus variantes y stock.
 *
 * `armarCatalogo` es lógica pura: recibe los valores de las pestañas
 * `productos` y `variantes` (matriz con la fila de encabezados primero, como
 * devuelve `Range.getValues()`) y devuelve la lista que ve la tienda.
 *
 * Solo sale lo que la tienda necesita mostrar: no hay costos ni datos internos
 * en la planilla, y las pestañas de pedidos no se leen (SPEC §7.4).
 *
 * Las filas con errores de carga no rompen el catálogo: se saltean, y la dueña
 * las ve con "SISA > Revisar planilla". Así, una prenda mal cargada no aparece
 * con precio o fotos rotos.
 */

var TALLES_ORDEN = ['S', 'M', 'L'];

/** Error de la planilla que impide armar el catálogo (encabezados cambiados). */
function ErrorPlanilla(mensaje) {
  this.name = 'ErrorPlanilla';
  this.message = mensaje;
}

function revisarEncabezados(nombre, valores) {
  var esperada = encabezados(nombre);
  var cabecera = valores && valores.length ? valores[0].map(function (c) { return String(c).trim(); }) : [];
  var iguales = esperada.every(function (clave, i) { return cabecera[i] === clave; });
  if (!iguales) throw new ErrorPlanilla('Los encabezados de la pestaña ' + nombre + ' no coinciden con el esquema.');
}

function texto(valor) {
  return estaVacio(valor) ? '' : String(valor).trim();
}

/** Devuelve el talle en mayúscula si es uno de S, M o L; si no, null. */
function talleValido(valor) {
  var talle = texto(valor).toUpperCase();
  return TALLES_ORDEN.indexOf(talle) === -1 ? null : talle;
}

/**
 * Arma el catálogo: prendas activas, en el orden de la planilla, cada una con
 * sus talles ordenados S, M, L.
 *
 * Una prenda se saltea si le falta id o nombre, si el precio no es un entero
 * mayor a 0, si no tiene ninguna foto https o si repite un id anterior.
 * Una variante se saltea si su talle o su stock no son válidos, o si repite el
 * talle de la misma prenda. Una prenda activa sin variantes válidas aparece
 * sin talles (sin stock).
 */
function armarCatalogo(valoresProductos, valoresVariantes) {
  revisarEncabezados('productos', valoresProductos);
  revisarEncabezados('variantes', valoresVariantes);

  var prendas = [];
  var porId = {};
  var vistos = {};

  filasAObjetos(valoresProductos).forEach(function (fila) {
    var id = texto(fila.id);
    if (!id || vistos[id]) return;
    vistos[id] = true;

    if (normalizarTexto(fila.activo) !== 'si') return;
    var nombre = texto(fila.nombre);
    var precio = aEntero(fila.precio);
    var fotos = separarFotos(fila.fotos).filter(function (u) { return /^https:\/\/\S+$/.test(u); });
    if (!nombre || precio === null || precio < 1 || fotos.length === 0) return;

    var prenda = {
      id: id,
      nombre: nombre,
      categoria: texto(fila.categoria),
      descripcion: texto(fila.descripcion),
      precio: precio,
      fotos: fotos,
      talles: []
    };
    prendas.push(prenda);
    porId[id] = prenda;
  });

  filasAObjetos(valoresVariantes).forEach(function (fila) {
    var prenda = porId[texto(fila.producto_id)];
    var id = texto(fila.id);
    var talle = talleValido(fila.talle);
    var stock = aEntero(fila.stock);
    if (!prenda || !id || !talle || stock === null || stock < 0) return;
    var repetido = prenda.talles.some(function (t) { return t.talle === talle; });
    if (repetido) return;
    prenda.talles.push({ id: id, talle: talle, stock: stock });
  });

  prendas.forEach(function (prenda) {
    prenda.talles.sort(function (a, b) { return TALLES_ORDEN.indexOf(a.talle) - TALLES_ORDEN.indexOf(b.talle); });
  });
  return prendas;
}

/** Lee la planilla vinculada y arma el catálogo. */
function catalogoDesdePlanilla() {
  var libro = SpreadsheetApp.getActiveSpreadsheet();
  var leer = function (nombre) {
    var hoja = libro.getSheetByName(nombre);
    if (!hoja) throw new ErrorPlanilla('Falta la pestaña ' + nombre + '.');
    return hoja.getDataRange().getValues();
  };
  return armarCatalogo(leer('productos'), leer('variantes'));
}
