/**
 * Acción `envio` (SPEC §4): opciones de envío y su precio para un código postal.
 *
 * `opcionesEnvio` es lógica pura: recibe el código postal y los valores de las
 * pestañas `zonas_envio` y `config` (matriz con la fila de encabezados primero)
 * y devuelve las opciones. La acción `pedido` (#12) la vuelve a usar para
 * recalcular el envío en el servidor (SPEC §7.1).
 *
 * Reglas:
 * - El retiro en Villa del Parque sale siempre y es sin cargo.
 * - Si el CP cae en un rango de `zonas_envio`, sale la moto "a convenir" (#30):
 *   precio 0 y `a_convenir: true`. No suma al total ni a Mercado Pago; el día,
 *   el horario y el costo se arreglan por WhatsApp y se paga aparte (SPEC §3, §5).
 * - Si no, sale Correo Argentino a domicilio y a sucursal. El precio de cada
 *   una es el que cotizó MiCorreo para ese CP (#19, `apps-script/micorreo.js`)
 *   o, si no hay cotización, el precio fijo de `config` (respaldo).
 * - Nunca sale una opción sin precio ("a confirmar"): si falta un precio de
 *   correo, esa opción no sale y la dueña lo ve con "Revisar planilla". La moto
 *   es la única excepción (SPEC §4, acción `envio`).
 *
 * El código postal no se guarda ni se escribe en los logs (SPEC §7.4).
 */

/** Claves de `config` con el precio fijo de cada opción de Correo Argentino. */
var CLAVES_CORREO = [
  { id: 'correo_domicilio', clave: 'envio_correo_domicilio', domicilio: true },
  { id: 'correo_sucursal', clave: 'envio_correo_sucursal', domicilio: false }
];

var ZONAS_MOTO = ['CABA', 'GBA'];

/**
 * Error en lo que mandó el navegador: la respuesta es { ok: false, error: codigo }.
 * El código nunca lleva datos de la clienta.
 */
function ErrorSolicitud(codigo) {
  this.name = 'ErrorSolicitud';
  this.message = codigo;
  this.codigo = codigo;
}

/**
 * Normaliza un código postal argentino: acepta 4 cifras (1416) o el CPA de 8
 * caracteres (C1416ABC), con espacios alrededor. Devuelve las 4 cifras como
 * texto, o null si está mal formado o fuera de 1000 a 9999.
 */
function normalizarCp(valor) {
  var t = String(valor == null ? '' : valor).trim().toUpperCase();
  var m = /^(\d{4})$/.exec(t) || /^[A-Z](\d{4})[A-Z]{3}$/.exec(t);
  if (!m) return null;
  var n = parseInt(m[1], 10);
  return n >= 1000 && n <= 9999 ? m[1] : null;
}

/** Devuelve la zona de moto del CP (CABA | GBA) o null. */
function zonaMoto(cp, valoresZonas) {
  revisarEncabezados('zonas_envio', valoresZonas);
  var n = parseInt(cp, 10);
  var filas = filasAObjetos(valoresZonas);
  for (var i = 0; i < filas.length; i++) {
    var f = filas[i];
    var desde = aEntero(f.cp_desde);
    var hasta = aEntero(f.cp_hasta);
    var zona = texto(f.zona).toUpperCase();
    // Una fila mal cargada se saltea, como en el catálogo; "Revisar planilla" la informa.
    var valida = desde !== null && hasta !== null && desde >= 1000 && hasta <= 9999 && desde <= hasta &&
      ZONAS_MOTO.indexOf(zona) !== -1 &&
      normalizarTexto(f.metodo) === 'moto';
    if (valida && n >= desde && n <= hasta) return zona;
  }
  return null;
}

/** Precio fijo de una clave de `config`, o null si falta o no es un entero mayor a 0. */
function precioConfig(valoresConfig, clave) {
  var filas = filasAObjetos(valoresConfig);
  for (var i = 0; i < filas.length; i++) {
    if (texto(filas[i].clave) === clave) {
      var precio = aEntero(texto(filas[i].valor));
      return precio !== null && precio >= 1 ? precio : null;
    }
  }
  return null;
}

/**
 * Devuelve { cp, opciones } para el código postal.
 * `cotizacion` (opcional) = { correo_domicilio, correo_sucursal } con el precio
 * de MiCorreo de cada opción o null; la que no tiene precio usa el de `config`. Cada opción tiene
 * id (retiro | moto | correo_domicilio | correo_sucursal), precio en pesos
 * (0 = sin cargo o, en la moto, a convenir) y domicilio (si hace falta la
 * dirección de la clienta); la moto lleva además su zona (CABA | GBA) y
 * `a_convenir: true`.
 * Tira ErrorSolicitud('cp_invalido') si el código está mal formado.
 */
function opcionesEnvio(valorCp, valoresZonas, valoresConfig, cotizacion) {
  var cp = normalizarCp(valorCp);
  if (!cp) throw new ErrorSolicitud('cp_invalido');
  revisarEncabezados('config', valoresConfig);

  var opciones = [{ id: 'retiro', precio: 0, domicilio: false }];
  var zona = zonaMoto(cp, valoresZonas);
  if (zona) {
    opciones.push({ id: 'moto', zona: zona, precio: 0, a_convenir: true, domicilio: true });
  } else {
    CLAVES_CORREO.forEach(function (c) {
      var cotizado = cotizacion ? cotizacion[c.id] : null;
      var valido = typeof cotizado === 'number' && Number.isInteger(cotizado) && cotizado >= 1;
      var precio = valido ? cotizado : precioConfig(valoresConfig, c.clave);
      if (precio !== null) opciones.push({ id: c.id, precio: precio, domicilio: c.domicilio });
    });
  }
  return { cp: cp, opciones: opciones };
}

/**
 * Cotización de MiCorreo para el CP (#19), o null si el CP es inválido, tiene
 * moto o MiCorreo no cotizó. `cotizar(cp, valoresConfig)` hace la llamada.
 * Se llama antes de tomar el lock: la API externa nunca lo retiene.
 */
function cotizacionCorreo(valorCp, valoresZonas, valoresConfig, cotizar) {
  var cp = normalizarCp(valorCp);
  if (!cp || zonaMoto(cp, valoresZonas)) return null;
  return cotizar(cp, valoresConfig);
}

/** Cotiza con MiCorreo usando los servicios de Google; ante cualquier falla, null (precio fijo). */
function cotizarConGoogle(cp, valoresConfig) {
  try {
    return cotizarMiCorreo(cp, valoresConfig, serviciosMiCorreo());
  } catch (err) {
    console.warn('MiCorreo no cotizó (servicios de Google no disponibles): se usa el precio fijo del correo.');
    return null;
  }
}

/** Lee la planilla vinculada y calcula las opciones del CP. */
function envioDesdePlanilla(valorCp) {
  // El CP se valida antes de leer la planilla.
  if (!normalizarCp(valorCp)) throw new ErrorSolicitud('cp_invalido');
  var libro = SpreadsheetApp.getActiveSpreadsheet();
  var leer = function (nombre) {
    var hoja = libro.getSheetByName(nombre);
    if (!hoja) throw new ErrorPlanilla('Falta la pestaña ' + nombre + '.');
    return hoja.getDataRange().getValues();
  };
  var zonas = leer('zonas_envio');
  var config = leer('config');
  revisarEncabezados('config', config);
  return opcionesEnvio(valorCp, zonas, config, cotizacionCorreo(valorCp, zonas, config, cotizarConGoogle));
}
