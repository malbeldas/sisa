/**
 * Mail de confirmación a la clienta por cada pedido pagado (#59, SPEC §4
 * `webhook_mp`).
 *
 * Sale junto con el aviso a las dueñas (aviso.js), una sola vez, cuando el
 * pedido pasa a `pagado`, al email que la clienta escribió en el checkout
 * (también en pruebas, decisión de Maxi 10/12: ahí se prueba con emails
 * propios). No reemplaza el comprobante de Mercado Pago.
 *
 * Lleva el número de pedido, las prendas, el envío y el total, qué sigue y el
 * Botón de arrepentimiento, que abre `arrepentimiento.html` del ambiente con
 * el número de pedido cargado. Ningún link lleva datos de la clienta (SPEC
 * §7.4): el número de pedido no es un dato personal. El asunto no lleva datos
 * de la clienta. Mismo diseño que el aviso (#55) y texto plano de respaldo.
 */

var DIAS_ARREPENTIMIENTO = 10;

/** Link de WhatsApp de la tienda con un texto armado. Lógica pura. */
function whatsappClienta(numero, textoMensaje) {
  var n = String(numero || '').replace(/\D/g, '');
  if (!n) return '';
  // Igual que el sitio (web/js/contacto.js): número de área sin 0 ni 15.
  return 'https://wa.me/549' + n + (textoMensaje ? '?text=' + encodeURIComponent(textoMensaje) : '');
}

/** Qué sigue según el envío (los mismos textos de pedido.html, #12 y #30). Lógica pura. */
function queSigueClienta(metodo, hayFaltantes) {
  if (hayFaltantes) {
    return 'Una o más prendas se quedaron sin stock justo cuando pagaste. Te escribimos para contarte cómo seguimos y devolverte el dinero de lo que falte.';
  }
  if (metodo === 'retiro') {
    return 'Lo preparamos para retirar en Villa del Parque: está listo en 24/48 h hábiles, de lunes a viernes, y te avisamos por WhatsApp.';
  }
  if (metodo === 'moto') {
    return 'Te escribimos por WhatsApp para coordinar el día, el horario y el costo de la moto. El envío se paga aparte: Mercado Pago cobró solo las prendas.';
  }
  return 'Lo preparamos y te escribimos para coordinar la entrega.';
}

/**
 * Asunto, texto plano y HTML del mail a la clienta. Lógica pura.
 * - `contacto`: { sitioUrl (terminada en /), whatsapp, instagram }.
 * Devuelve { asunto, cuerpo, html }.
 */
function mailClientaPedido(pedido, items, faltantes, ambiente, contacto) {
  var id = lineaAviso(pedido.id);
  var metodo = lineaAviso(pedido.metodo_envio);
  var esMoto = metodo === 'moto';
  var hayFaltantes = faltantes.length > 0;
  var sitio = lineaAviso(contacto.sitioUrl);
  var urlArrepentimiento = sitio ? sitio + 'arrepentimiento.html?pedido=' + encodeURIComponent(id) : '';
  var wa = whatsappClienta(contacto.whatsapp, 'Hola, tengo una consulta por mi pedido ' + id);
  var instagram = lineaAviso(contacto.instagram).replace(/^@/, '');

  var asunto = 'Tu compra en SISA · pedido ' + id;
  if (ambiente !== 'produccion') asunto = '[PRUEBA] ' + asunto;

  var nombreEnvio = ENVIOS_AVISO[metodo] || metodo;
  var precioEnvio = Number(pedido.precio_envio);
  var envioTexto;
  if (esMoto) envioTexto = 'A convenir por WhatsApp (se paga aparte)';
  else if (precioEnvio > 0) envioTexto = pesosAviso(precioEnvio);
  else envioTexto = 'Sin cargo';
  var siguePaso = queSigueClienta(metodo, hayFaltantes);
  var prenda = function (it) {
    var partes = [lineaAviso(it.nombre_snapshot)];
    if (lineaAviso(it.color)) partes.push(lineaAviso(it.color));
    partes.push('talle ' + lineaAviso(it.talle));
    return partes.join(' · ');
  };
  var textoArrepentimiento = 'Tenés ' + DIAS_ARREPENTIMIENTO + ' días corridos desde que recibís la prenda para arrepentirte de la compra. La devolución corre por cuenta de SISA.';

  // Texto plano.
  var l = [];
  if (ambiente !== 'produccion') l.push('Este mail es del ambiente de pruebas: la compra y el pago son de prueba.', '');
  l.push('¡Gracias por tu compra!', '', 'Tu número de pedido es ' + id + '. Guardalo por si tenés que consultarnos.', '');
  l.push(siguePaso, '');
  l.push('TU PEDIDO');
  items.forEach(function (it) {
    l.push('- ' + lineaAviso(it.cantidad) + ' × ' + prenda(it) + ' · ' + pesosAviso(Number(it.cantidad) * Number(it.precio_unitario_snapshot)));
  });
  l.push('Subtotal: ' + pesosAviso(pedido.subtotal));
  l.push('Envío (' + nombreEnvio + '): ' + envioTexto);
  l.push('Total pagado: ' + pesosAviso(pedido.total), '');
  l.push('Mercado Pago te manda el comprobante del pago por email.', '');
  l.push('BOTÓN DE ARREPENTIMIENTO');
  l.push(textoArrepentimiento);
  if (urlArrepentimiento) l.push('Pedilo acá: ' + urlArrepentimiento);
  l.push('');
  l.push('¿Dudas? Escribinos' + (wa ? ' por WhatsApp: ' + wa : '') + (instagram ? (wa ? ' o' : '') + ' por Instagram: @' + instagram : '') + '.');
  l.push('', 'SISA');

  // HTML con el estilo de la web (mismos tokens que el aviso, #55).
  var c = COLORES_AVISO;
  var texto = 'font-family:' + FUENTE_TEXTO_AVISO + ';';
  var p = function (t, extra) {
    return '<p style="margin:0 0 12px;' + texto + 'font-size:16px;line-height:24px;color:' + c.espresso + ';' + (extra || '') + '">' + t + '</p>';
  };
  var rotulo = function (t) {
    return '<p style="margin:0 0 8px;' + texto + 'font-size:12px;line-height:16px;letter-spacing:0.08em;text-transform:uppercase;color:' + c.cacao + ';">' + t + '</p>';
  };
  var tabla = function (filas) {
    return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' + filas + '</table>';
  };
  var boton = function (href, etiqueta, primario) {
    var fondo = primario ? c.espresso : c.white;
    var color = primario ? c.lino : c.espresso;
    return '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:' + fondo + ';border:1px solid ' + c.espresso +
      ';border-radius:2px;"><a href="' + htmlAviso(href) + '" style="display:inline-block;padding:12px 24px;' + texto +
      'font-size:16px;line-height:20px;font-weight:500;color:' + color + ';text-decoration:none;">' + etiqueta + '</a></td></tr></table>';
  };
  var detalle = function (it) {
    var partes = [];
    if (lineaAviso(it.color)) partes.push(htmlAviso(it.color));
    partes.push('Talle ' + htmlAviso(it.talle));
    return partes.join(' · ');
  };

  var h = [];
  h.push('<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">',
    '<title>' + htmlAviso(asunto) + '</title>',
    '<link href="https://fonts.googleapis.com/css2?family=Italiana&family=Jost:wght@400;500;600&display=swap" rel="stylesheet">',
    '</head><body style="margin:0;padding:0;background:' + c.lino + ';">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="' + c.lino + '" style="background:' + c.lino + ';">',
    '<tr><td align="center" style="padding:24px 8px;">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:' + c.white +
      ';border:1px solid ' + c.khaki + ';">');
  if (ambiente !== 'produccion') {
    h.push('<tr><td style="padding:12px 24px;background:' + c.espresso + ';' + texto + 'font-size:14px;line-height:20px;color:' + c.lino + ';">' +
      '<strong>PRUEBA</strong> · Este mail es del ambiente de pruebas: la compra y el pago son de prueba.</td></tr>');
  }
  h.push('<tr><td align="center" style="padding:24px;border-bottom:1px solid ' + c.khaki + ';font-family:' + FUENTE_TITULO_AVISO +
    ';font-size:28px;line-height:32px;letter-spacing:0.3em;color:' + c.espresso + ';">SISA</td></tr>');
  h.push('<tr><td style="padding:32px 24px 8px;">' +
    '<h1 style="margin:0 0 16px;font-family:' + FUENTE_TITULO_AVISO + ';font-weight:400;font-size:32px;line-height:40px;color:' + c.espresso + ';">¡Gracias por tu compra!</h1>' +
    p('Tu número de pedido es <strong>' + htmlAviso(id) + '</strong>. Guardalo por si tenés que consultarnos.') +
    p(htmlAviso(siguePaso), hayFaltantes ? 'font-weight:600;color:' + c.error + ';' : '') + '</td></tr>');

  var filas = items.map(function (it) {
    return '<tr><td style="padding:12px 16px 12px 0;border-bottom:1px solid ' + c.khaki + ';vertical-align:top;">' +
      '<p style="margin:0;' + texto + 'font-size:16px;line-height:24px;font-weight:500;color:' + c.espresso + ';">' + htmlAviso(it.nombre_snapshot) + '</p>' +
      '<p style="margin:0;' + texto + 'font-size:14px;line-height:20px;color:' + c.cacao + ';">' + detalle(it) + ' · Cantidad ' + htmlAviso(it.cantidad) + '</p></td>' +
      '<td align="right" style="padding:12px 0;border-bottom:1px solid ' + c.khaki + ';vertical-align:top;white-space:nowrap;' + texto +
      'font-size:16px;line-height:24px;font-weight:600;color:' + c.espresso + ';">' + pesosAviso(Number(it.cantidad) * Number(it.precio_unitario_snapshot)) + '</td></tr>';
  }).join('');
  var total = function (etiqueta, valor, grande) {
    var estilo = grande ? 'border-top:1px solid ' + c.khaki + ';padding-top:12px;font-size:18px;line-height:28px;font-weight:600;' : 'padding-top:4px;font-size:16px;line-height:24px;';
    return '<tr><td style="' + estilo + 'padding-bottom:4px;padding-right:16px;' + texto + 'color:' + c.espresso + ';vertical-align:top;">' + etiqueta + '</td>' +
      '<td align="right" style="' + estilo + 'padding-bottom:4px;' + texto + 'color:' + c.espresso + ';' + (grande ? 'white-space:nowrap;' : '') + '">' + valor + '</td></tr>';
  };
  h.push('<tr><td style="padding:16px 24px 24px;">' + rotulo('Tu pedido') + tabla(filas) +
    '<div style="height:12px;line-height:12px;font-size:12px;">&nbsp;</div>' +
    tabla(total('Subtotal', pesosAviso(pedido.subtotal)) + total('Envío · ' + htmlAviso(nombreEnvio), htmlAviso(envioTexto)) +
      total('Total pagado', pesosAviso(pedido.total), true)) +
    '<p style="margin:12px 0 0;' + texto + 'font-size:14px;line-height:20px;color:' + c.cacao + ';">Mercado Pago te manda el comprobante del pago por email.</p></td></tr>');

  h.push('<tr><td style="padding:24px;border-top:1px solid ' + c.khaki + ';">' + rotulo('Botón de arrepentimiento') +
    p(htmlAviso(textoArrepentimiento)) + (urlArrepentimiento ? boton(urlArrepentimiento, 'Botón de arrepentimiento', false) : '') + '</td></tr>');

  var contactoHtml = [];
  if (wa) contactoHtml.push('<a href="' + htmlAviso(wa) + '" style="color:' + c.cacao + ';">WhatsApp</a>');
  if (instagram) contactoHtml.push('<a href="https://www.instagram.com/' + encodeURIComponent(instagram) + '/" style="color:' + c.cacao + ';">Instagram @' + htmlAviso(instagram) + '</a>');
  h.push('<tr><td style="padding:16px 24px;background:' + c.lino + ';border-top:1px solid ' + c.khaki + ';' + texto + 'font-size:14px;line-height:20px;color:' + c.cacao + ';">' +
    '¿Dudas? Escribinos' + (contactoHtml.length ? ': ' + contactoHtml.join(' · ') : '.') + '</td></tr>');
  h.push('</table></td></tr></table></body></html>');

  return { asunto: asunto, cuerpo: l.join('\n'), html: h.join('\n') };
}

/**
 * Manda el mail a la clienta. Nunca lanza: el pedido ya quedó pagado y el
 * aviso a las dueñas sale igual. Las respuestas de la clienta van a
 * `mail_avisos`. Los logs llevan solo el número de pedido.
 * Devuelve true si el mail salió.
 */
function mandarMailClienta(libro, datos, faltantes, mp) {
  var idPedido = lineaAviso(datos.pedido.id);
  try {
    var destino = destinatarioAvisos([['clave', 'valor'], ['mail_avisos', datos.pedido.email]]);
    if (!destino) {
      console.warn('Pedido ' + idPedido + ' pagado sin mail a la clienta: el email del pedido no es válido.');
      return false;
    }
    var config = hojaDelLibro(libro, 'config').getDataRange().getValues();
    var mail = mailClientaPedido(datos.pedido, datos.items, faltantes, mp.ambiente, {
      sitioUrl: mp.sitioUrl, whatsapp: valorConfig(config, 'whatsapp'), instagram: valorConfig(config, 'instagram')
    });
    var opciones = { to: destino, subject: mail.asunto, body: mail.cuerpo, htmlBody: mail.html, name: NOMBRE_REMITENTE_AVISO };
    var responder = destinatarioAvisos(config);
    if (responder) opciones.replyTo = responder;
    MailApp.sendEmail(opciones);
    return true;
  } catch (err) {
    // Sin el mensaje del error: podría repetir el email de la clienta.
    console.error('No se pudo mandar el mail a la clienta del pedido ' + idPedido + ' (' + (err && err.name) + ').');
    return false;
  }
}
