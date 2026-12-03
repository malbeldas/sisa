/**
 * Web App de SISA: una sola URL por ambiente, con la acción en el parámetro
 * `action` (SPEC §4). El sitio estático la llama con `fetch`.
 *
 * Toda respuesta es JSON:
 * - éxito: { ok: true, ...datos }
 * - error: { ok: false, error: '<codigo>' }; los códigos son accion_desconocida,
 *   planilla_invalida, error_interno y los de cada acción (envio: cp_invalido;
 *   pedido: pedido_invalido, cp_invalido, envio_invalido, datos_invalidos,
 *   sin_stock, ocupado, pago_no_disponible; estado: pedido_no_encontrado;
 *   webhook_mp: ocupado, pago_no_disponible; arrepentimiento: datos_invalidos,
 *   pedido_no_encontrado, demasiadas_solicitudes, ocupado).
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
  },
  estado: function (parametros) {
    return estadoPedido(parametros.id);
  }
};

/** Acciones POST: el cuerpo es JSON mandado como text/plain (SPEC §4). */
var ACCIONES_POST = {
  pedido: function (parametros, cuerpo) {
    return crearPedido(cuerpo);
  },
  webhook_mp: function (parametros, cuerpo) {
    return registrarPagoMp(parametros, cuerpo);
  },
  arrepentimiento: function (parametros, cuerpo) {
    return registrarArrepentimiento(cuerpo);
  }
};

/**
 * Acciones POST que aceptan un cuerpo vacío o que no es JSON: el aviso de
 * Mercado Pago trae el id del pago en la URL y el cuerpo no se usa para
 * decidir nada (SPEC §4).
 */
var POST_SIN_CUERPO = { webhook_mp: true };

function responderJson(objeto) {
  return ContentService
    .createTextOutput(JSON.stringify(objeto))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Resuelve una acción y devuelve el objeto de respuesta (sin serializar). */
function resolverAccion(acciones, parametros, cuerpo) {
  var accion = parametros && parametros.action;
  var manejador = Object.prototype.hasOwnProperty.call(acciones, accion) ? acciones[accion] : null;
  if (!manejador) return { ok: false, error: 'accion_desconocida' };
  try {
    var datos = manejador(parametros, cuerpo);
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
    if (err instanceof ErrorPago) {
      console.error('Mercado Pago: ' + err.message);
      return { ok: false, error: 'pago_no_disponible' };
    }
    console.error('Error en ' + accion + ': ' + (err && err.message));
    return { ok: false, error: 'error_interno' };
  }
}

function resolverGet(parametros) {
  return resolverAccion(ACCIONES_GET, parametros);
}

/**
 * Resuelve una acción POST. `contenido` es el texto del cuerpo; si no es un
 * JSON razonable, la respuesta es pedido_invalido (sin repetir el cuerpo),
 * salvo en las acciones de POST_SIN_CUERPO, que reciben null.
 */
function resolverPost(parametros, contenido) {
  var accion = parametros && parametros.action;
  if (!Object.prototype.hasOwnProperty.call(ACCIONES_POST, accion)) return { ok: false, error: 'accion_desconocida' };
  var cuerpo = null;
  if (typeof contenido === 'string' && contenido.length <= MAX_CUERPO_PEDIDO) {
    try {
      cuerpo = JSON.parse(contenido);
    } catch (e) {
      cuerpo = null;
    }
  }
  if (!cuerpo || typeof cuerpo !== 'object') {
    if (!POST_SIN_CUERPO[accion]) return { ok: false, error: 'pedido_invalido' };
    cuerpo = null;
  }
  return resolverAccion(ACCIONES_POST, parametros, cuerpo);
}

function doGet(e) {
  return responderJson(resolverGet(e && e.parameter));
}

function doPost(e) {
  return responderJson(resolverPost(e && e.parameter, e && e.postData ? e.postData.contents : null));
}
