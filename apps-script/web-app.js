/**
 * Web App de SISA: una sola URL por ambiente, con la acción en el parámetro
 * `action` (SPEC §4). El sitio estático la llama con `fetch`.
 *
 * Toda respuesta es JSON:
 * - éxito: { ok: true, ...datos }
 * - error: { ok: false, error: '<codigo>' }; los códigos son accion_desconocida,
 *   planilla_invalida, error_interno y los de cada acción (envio: cp_invalido).
 *
 * Los códigos de error no llevan datos de clientas (SPEC §7.4).
 */

/** Acciones GET. Las que faltan se suman con su issue (SPEC §4). */
var ACCIONES_GET = {
  catalogo: function () {
    return { prendas: catalogoDesdePlanilla() };
  },
  envio: function (parametros) {
    return envioDesdePlanilla(parametros.cp);
  }
};

function responderJson(objeto) {
  return ContentService
    .createTextOutput(JSON.stringify(objeto))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Resuelve una acción GET y devuelve el objeto de respuesta (sin serializar). */
function resolverGet(parametros) {
  var accion = parametros && parametros.action;
  var manejador = Object.prototype.hasOwnProperty.call(ACCIONES_GET, accion) ? ACCIONES_GET[accion] : null;
  if (!manejador) return { ok: false, error: 'accion_desconocida' };
  try {
    var datos = manejador(parametros);
    var respuesta = { ok: true };
    Object.keys(datos).forEach(function (k) { respuesta[k] = datos[k]; });
    return respuesta;
  } catch (err) {
    if (err instanceof ErrorSolicitud) {
      // El código de error no repite lo que mandó el navegador (SPEC §7.4).
      return { ok: false, error: err.codigo };
    }
    if (err instanceof ErrorPlanilla) {
      console.error('Planilla: ' + err.message);
      return { ok: false, error: 'planilla_invalida' };
    }
    console.error('Error en ' + accion + ': ' + (err && err.message));
    return { ok: false, error: 'error_interno' };
  }
}

function doGet(e) {
  return responderJson(resolverGet(e && e.parameter));
}
