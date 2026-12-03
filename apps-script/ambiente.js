/**
 * Revisión del ambiente (#18, SPEC §6 y §7.3): menú SISA > Revisar ambiente.
 *
 * Antes de abrir producción (o después de tocar las propiedades del script),
 * las dueñas o Maxi corren esta revisión para confirmar que el script no
 * mezcla nada del otro ambiente:
 * - AMBIENTE, SITIO_URL y WEBAPP_URL tienen el formato correcto.
 * - El access token de Mercado Pago es del ambiente (de prueba en pruebas,
 *   real en producción). Para saberlo puede consultar /users/me.
 * - SITIO_URL apunta al sitio del ambiente: producción en la raíz y pruebas
 *   en /pruebas/ (scripts/armar-sitio.js).
 * - La pestaña config tiene mail_avisos.
 *
 * Nunca muestra ni registra el token (SPEC §7.3).
 */

/**
 * Devuelve { ambiente, errores }. `valoresConfig` es la pestaña config con
 * encabezados (o null si no existe). Llama a Mercado Pago solo si el token
 * no empieza con TEST-.
 */
function revisarAmbiente(propiedades, valoresConfig) {
  var errores = [];
  var config;
  try {
    config = configMercadoPago(propiedades);
  } catch (err) {
    if (!(err instanceof ErrorPago)) throw err;
    errores.push(err.message);
  }
  var ambiente = config ? config.ambiente : String(propiedades.getProperty('AMBIENTE') || '').trim();

  if (config) {
    try {
      verificarAmbienteMp(config);
    } catch (err) {
      if (!(err instanceof ErrorPago)) throw err;
      errores.push(err.message);
    }
    var enPruebas = /\/pruebas\/$/.test(config.sitioUrl);
    if (config.ambiente === 'pruebas' && !enPruebas) {
      errores.push('SITIO_URL tiene que ser la dirección del sitio de pruebas, terminada en /pruebas/.');
    }
    if (config.ambiente === 'produccion' && config.sitioUrl.indexOf('/pruebas/') !== -1) {
      errores.push('SITIO_URL apunta al sitio de pruebas: en producción va la dirección de la tienda.');
    }
  }

  if (!valoresConfig || !destinatarioAvisos(valoresConfig)) {
    errores.push('Falta o está mal mail_avisos en la pestaña config: las dueñas no recibirían los pedidos.');
  }
  return { ambiente: ambiente, errores: errores };
}

/** Texto de la ventana con el resultado de la revisión. */
function describirRevisionAmbiente(resultado) {
  var nombre = resultado.ambiente === 'produccion' ? 'PRODUCCIÓN (pagos reales)'
    : resultado.ambiente === 'pruebas' ? 'pruebas (pagos de prueba)' : 'sin definir';
  var lineas = ['Ambiente: ' + nombre + '.'];
  if (resultado.errores.length === 0) {
    lineas.push('Todo en orden: el token, las direcciones y el mail de avisos corresponden a este ambiente.');
  } else {
    lineas.push('Hay que corregir en Configuración del proyecto > Propiedades del script o en config:');
    resultado.errores.forEach(function (e) { lineas.push('- ' + e); });
  }
  return lineas.join('\n');
}

function revisarAmbienteDesdeMenu() {
  var hoja = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('config');
  var resultado = revisarAmbiente(PropertiesService.getScriptProperties(), hoja ? hoja.getDataRange().getValues() : null);
  var ui = SpreadsheetApp.getUi();
  ui.alert('Revisión del ambiente', describirRevisionAmbiente(resultado), ui.ButtonSet.OK);
}
