/**
 * Mercado Pago Checkout Pro (SPEC §4 y §6, issue #12).
 *
 * Configuración en las propiedades del script, nunca en el repo ni en la
 * planilla (SPEC §7.3):
 * - MP_ACCESS_TOKEN: access token de Mercado Pago del ambiente.
 * - AMBIENTE: pruebas | produccion.
 * - SITIO_URL: dirección https del sitio (GitHub Pages), terminada en /.
 * - WEBAPP_URL: dirección del Web App de este ambiente
 *   (https://script.google.com/macros/s/<id>/exec), a la que Mercado Pago
 *   avisa cada pago (acción webhook_mp, issue #13).
 *
 * En el ambiente de pruebas solo se aceptan credenciales de prueba (issue #12,
 * escenario 5): un token que empieza con TEST- o el de una cuenta de prueba
 * (Mercado Pago la marca con la etiqueta test_user). En producción es al revés.
 *
 * Los mensajes de error que van al log nunca llevan el token ni datos de la
 * clienta (SPEC §7.3 y §7.4).
 */

var MP_API = 'https://api.mercadopago.com';
var AMBIENTES = ['pruebas', 'produccion'];

/** Problema con Mercado Pago o su configuración: la respuesta es pago_no_disponible. */
function ErrorPago(motivo) {
  this.name = 'ErrorPago';
  this.message = motivo;
}

/** Lee y revisa la configuración. Tira ErrorPago si falta algo. */
function configMercadoPago(propiedades) {
  var token = String(propiedades.getProperty('MP_ACCESS_TOKEN') || '').trim();
  var ambiente = String(propiedades.getProperty('AMBIENTE') || '').trim();
  var sitio = String(propiedades.getProperty('SITIO_URL') || '').trim();
  if (!token) throw new ErrorPago('Falta la propiedad MP_ACCESS_TOKEN.');
  if (AMBIENTES.indexOf(ambiente) === -1) throw new ErrorPago('La propiedad AMBIENTE tiene que ser pruebas o produccion.');
  if (!/^https:\/\/[^\s?#]+$/.test(sitio)) throw new ErrorPago('La propiedad SITIO_URL tiene que ser una dirección https.');
  if (sitio.charAt(sitio.length - 1) !== '/') sitio += '/';
  var webApp = String(propiedades.getProperty('WEBAPP_URL') || '').trim();
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(webApp)) {
    throw new ErrorPago('La propiedad WEBAPP_URL tiene que ser la dirección /exec del Web App.');
  }
  return { token: token, ambiente: ambiente, sitioUrl: sitio, webAppUrl: webApp };
}

function opcionesFetch(token, metodo, cuerpo) {
  var opciones = {
    method: metodo,
    headers: { Authorization: 'Bearer ' + token },
    muteHttpExceptions: true
  };
  if (cuerpo !== undefined) {
    opciones.contentType = 'application/json';
    opciones.payload = JSON.stringify(cuerpo);
  }
  return opciones;
}

/** UrlFetchApp.fetch, con los errores de red como ErrorPago (pago_no_disponible). */
function pedirMp(ruta, opciones) {
  try {
    return UrlFetchApp.fetch(MP_API + ruta, opciones);
  } catch (err) {
    throw new ErrorPago('No se pudo conectar con Mercado Pago.');
  }
}

function leerJson(respuesta) {
  try {
    return JSON.parse(respuesta.getContentText());
  } catch (e) {
    return null;
  }
}

/** true si el token es de prueba: empieza con TEST- o es de una cuenta de prueba. */
function tokenEsDePrueba(token) {
  if (token.indexOf('TEST-') === 0) return true;
  var respuesta = pedirMp('/users/me', opcionesFetch(token, 'get'));
  var codigo = respuesta.getResponseCode();
  if (codigo !== 200) throw new ErrorPago('Mercado Pago respondió ' + codigo + ' al revisar la cuenta del token.');
  var usuario = leerJson(respuesta);
  var etiquetas = usuario && Array.isArray(usuario.tags) ? usuario.tags : [];
  return etiquetas.indexOf('test_user') !== -1;
}

/** Corta si el token no corresponde al ambiente (issue #12, escenario 5). */
function verificarAmbienteMp(config) {
  var dePrueba = tokenEsDePrueba(config.token);
  if (config.ambiente === 'pruebas' && !dePrueba) {
    throw new ErrorPago('El ambiente es de pruebas y MP_ACCESS_TOKEN no es una credencial de prueba.');
  }
  if (config.ambiente === 'produccion' && dePrueba) {
    throw new ErrorPago('El ambiente es de producción y MP_ACCESS_TOKEN es una credencial de prueba.');
  }
}

// La moto no está: es "a convenir", precio 0, y se paga aparte (#30, SPEC §3).
var NOMBRES_ENVIO = {
  correo_domicilio: 'Correo Argentino a domicilio',
  correo_sucursal: 'Correo Argentino a sucursal'
};

/**
 * Título del ítem en Mercado Pago: "nombre · Negro · Talle M", sin el color si
 * la variante no tiene (#38, el color es el de #28). Mercado Pago acepta hasta
 * 256 caracteres.
 */
function tituloItemMp(linea) {
  var color = String(linea.color == null ? '' : linea.color).trim();
  var partes = [linea.nombre];
  if (color) partes.push(color);
  partes.push('Talle ' + linea.talle);
  return partes.join(' · ').slice(0, 250);
}

/**
 * Preferencia de Checkout Pro para el pedido. Lógica pura.
 * Los montos salen del cálculo del servidor (SPEC §7.1). No se mandan datos
 * de la clienta: Mercado Pago se los pide en su página.
 * `notification_url` lleva source_news=webhooks para recibir un solo formato
 * de aviso (issue #13).
 */
function preferenciaMp(id, calculo, sitioUrl, webAppUrl) {
  var items = calculo.lineas.map(function (l) {
    return {
      id: l.variante_id,
      title: tituloItemMp(l),
      quantity: l.cantidad,
      unit_price: l.precio,
      currency_id: 'ARS'
    };
  });
  if (calculo.envio.precio > 0) {
    items.push({
      id: 'envio',
      title: NOMBRES_ENVIO[calculo.envio.id] || 'Envío',
      quantity: 1,
      unit_price: calculo.envio.precio,
      currency_id: 'ARS'
    });
  }
  var vuelta = function (resultado) {
    return sitioUrl + 'pedido.html?id=' + encodeURIComponent(id) + '&r=' + resultado;
  };
  return {
    items: items,
    external_reference: id,
    back_urls: { success: vuelta('aprobado'), failure: vuelta('rechazado'), pending: vuelta('pendiente') },
    auto_return: 'approved',
    notification_url: webAppUrl + '?action=webhook_mp&source_news=webhooks',
    statement_descriptor: 'SISA'
  };
}

/** El link de pago tiene que ser https de mercadopago.com.ar. */
function urlMercadoPagoValida(url) {
  return typeof url === 'string' && /^https:\/\/([a-z0-9-]+\.)*mercadopago\.com\.ar(\/[^\s]*)?$/.test(url);
}

/**
 * Crea la preferencia y devuelve { id, url }. Con un token TEST- el link es
 * el del sandbox. Tira ErrorPago si Mercado Pago no responde bien.
 */
function crearPreferenciaMp(config, preferencia) {
  var opciones = opcionesFetch(config.token, 'post', preferencia);
  // Si el pedido se reintenta, Mercado Pago no crea dos preferencias iguales.
  opciones.headers['X-Idempotency-Key'] = 'sisa-' + preferencia.external_reference;
  var respuesta = pedirMp('/checkout/preferences', opciones);
  var codigo = respuesta.getResponseCode();
  if (codigo !== 200 && codigo !== 201) throw new ErrorPago('Mercado Pago respondió ' + codigo + ' al crear la preferencia.');
  var datos = leerJson(respuesta) || {};
  var url = config.token.indexOf('TEST-') === 0 ? datos.sandbox_init_point : datos.init_point;
  if (!datos.id || !urlMercadoPagoValida(url)) throw new ErrorPago('La preferencia de Mercado Pago no trajo un link de pago válido.');
  return { id: String(datos.id), url: url };
}
