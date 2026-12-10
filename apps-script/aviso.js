/**
 * Mail de aviso a las dueñas por cada pedido pagado (SPEC §3 `config`, §4
 * `webhook_mp`, issue #14).
 *
 * `registrarPagoMp` (pago.js) lo manda una sola vez, cuando el pedido pasa a
 * `pagado`: un pedido pagado no vuelve atrás, así que un aviso repetido de
 * Mercado Pago no manda otro mail. Un pedido pendiente, rechazado o cancelado
 * nunca genera mail.
 *
 * El mail va a la dirección de `config` > `mail_avisos` y lleva lo necesario
 * para preparar el pedido: número, prendas con color, talle y cantidad, envío,
 * total y datos de contacto de la clienta. Avisa además:
 * - si al pagar no alcanzó el stock: hay que devolver el dinero (SPEC §8);
 * - si el envío es en moto: es a convenir por WhatsApp y se cobra aparte,
 *   no está en el total (#30).
 *
 * El mail va en HTML con el estilo de la web (#55: colores, tipografías y
 * bordes de visual-system.md, estilos en línea y tablas para que lo muestren
 * Gmail, Apple Mail y Outlook) y con el mismo contenido en texto plano como
 * respaldo. Todo lo que escribió la clienta o sale de la planilla se escapa
 * antes de ir al HTML, así nunca se interpreta como marcado. El asunto no
 * lleva datos de la clienta. Los datos de la clienta van solo en el cuerpo
 * del mail a las dueñas: nunca en el asunto, URLs ni logs (SPEC §7.4).
 */

var NOMBRE_REMITENTE_AVISO = 'Tienda SISA';

var ENVIOS_AVISO = {
  retiro: 'Retiro en Villa del Parque',
  moto: 'Moto',
  correo_domicilio: 'Correo Argentino a domicilio',
  correo_sucursal: 'Correo Argentino a sucursal'
};

/** Pesos con punto de miles: 91000 → "$ 91.000". Lógica pura. */
function pesosAviso(valor) {
  var n = Math.round(Number(valor));
  if (!isFinite(n)) return '$ ?';
  var signo = n < 0 ? '-' : '';
  return '$ ' + signo + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Texto de una celda en una sola línea (sin saltos ni espacios de más). Lógica pura. */
function lineaAviso(valor) {
  return String(valor == null ? '' : valor).replace(/\s+/g, ' ').trim();
}

/**
 * Dirección de `mail_avisos` en la pestaña `config` (con encabezados), o null
 * si falta o no parece un mail. Lógica pura.
 */
function destinatarioAvisos(valoresConfig) {
  for (var i = 1; i < valoresConfig.length; i++) {
    if (lineaAviso(valoresConfig[i][0]) !== 'mail_avisos') continue;
    var mail = lineaAviso(valoresConfig[i][1]);
    return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(mail) ? mail : null;
  }
  return null;
}

/**
 * Asunto y cuerpo del mail. Lógica pura.
 * - `pedido`: la fila de `pedidos` como objeto (claves del esquema).
 * - `items`: filas de `items_pedido` del pedido como objetos.
 * - `faltantes`: variante_id sin stock suficiente al pagar.
 * - `ambiente`: 'pruebas' | 'produccion'.
 * Devuelve { asunto, cuerpo, html }: cuerpo en texto plano y html con el mismo contenido (#55).
 */
function mailPedidoPagado(pedido, items, faltantes, ambiente) {
  var id = lineaAviso(pedido.id);
  var metodo = lineaAviso(pedido.metodo_envio);
  var esMoto = metodo === 'moto';
  var sinStock = items.filter(function (it) { return faltantes.indexOf(lineaAviso(it.variante_id)) !== -1; });
  // Una variante que falta y no está entre las prendas (no debería pasar) igual se avisa.
  var faltaSinPrenda = faltantes.filter(function (v) {
    return !items.some(function (it) { return lineaAviso(it.variante_id) === v; });
  });
  var hayFaltantes = faltantes.length > 0;

  var asunto = 'Pedido ' + id + ' pagado';
  if (hayFaltantes) asunto = 'DEVOLVER DINERO · ' + asunto + ' sin stock suficiente';
  else if (esMoto) asunto += ' · moto a convenir';
  if (ambiente !== 'produccion') asunto = '[PRUEBA] ' + asunto;

  var prenda = function (it) {
    var partes = [lineaAviso(it.nombre_snapshot)];
    if (lineaAviso(it.color)) partes.push(lineaAviso(it.color));
    partes.push('talle ' + lineaAviso(it.talle));
    return partes.join(' · ');
  };

  var l = [];
  if (ambiente !== 'produccion') {
    l.push('Este pedido es del ambiente de pruebas: el pago es de prueba y no hay que preparar nada.', '');
  }
  l.push('Pedido ' + id + ' pagado con Mercado Pago.', '');

  if (hayFaltantes) {
    l.push('ATENCIÓN: al pagar no alcanzó el stock de estas prendas:');
    sinStock.forEach(function (it) { l.push('- ' + prenda(it) + ' (pidió ' + lineaAviso(it.cantidad) + ')'); });
    faltaSinPrenda.forEach(function (v) { l.push('- Variante ' + v); });
    l.push('Hay que devolverle el dinero de lo que falta desde Mercado Pago y avisarle a la clienta.',
      'El stock de esas prendas quedó en 0.', '');
  }

  l.push('PRENDAS');
  items.forEach(function (it) {
    var cantidad = Number(it.cantidad);
    var precio = Number(it.precio_unitario_snapshot);
    l.push('- ' + lineaAviso(it.cantidad) + ' × ' + prenda(it) + ' · ' + pesosAviso(precio) + ' c/u = ' + pesosAviso(cantidad * precio));
  });
  l.push('');

  var nombreEnvio = ENVIOS_AVISO[metodo] || metodo;
  var zona = lineaAviso(pedido.zona);
  if (zona) nombreEnvio += ' (' + zona + ')';
  var precioEnvio = Number(pedido.precio_envio);
  var envio;
  if (esMoto) envio = nombreEnvio + ': a convenir por WhatsApp. Se cobra aparte, no está en el total.';
  else if (precioEnvio > 0) envio = nombreEnvio + ': ' + pesosAviso(precioEnvio);
  else envio = nombreEnvio + ': sin cargo';

  l.push('Subtotal: ' + pesosAviso(pedido.subtotal));
  l.push('Envío: ' + envio);
  l.push('Total cobrado: ' + pesosAviso(pedido.total));
  l.push('');

  l.push('ENTREGA');
  if (esMoto) l.push('Moto a convenir: escribirle por WhatsApp para coordinar día, horario y costo de la moto.');
  else if (metodo === 'retiro') l.push('Retira en Villa del Parque: avisarle por WhatsApp cuando esté listo (24/48 h hábiles).');
  else l.push('Escribirle para coordinar la entrega por Correo Argentino.');
  var direccion = lineaAviso(pedido.direccion);
  if (direccion) l.push('Dirección: ' + direccion);
  if (metodo !== 'retiro') l.push('CP: ' + lineaAviso(pedido.cp));
  l.push('');

  l.push('CLIENTA');
  l.push('Nombre: ' + lineaAviso(pedido.nombre));
  l.push('Teléfono: ' + lineaAviso(pedido.telefono));
  l.push('Email: ' + lineaAviso(pedido.email));
  l.push('DNI: ' + lineaAviso(pedido.dni));
  l.push('');

  l.push('Pago de Mercado Pago: ' + lineaAviso(pedido.mp_payment_id));
  l.push('El pedido está en la planilla, pestaña pedidos.');

  var html = htmlPedidoPagado({
    asunto: asunto, id: id, pedido: pedido, items: items, ambiente: ambiente, metodo: metodo,
    esMoto: esMoto, faltantes: faltantes, sinStock: sinStock, faltaSinPrenda: faltaSinPrenda,
    nombreEnvio: nombreEnvio, precioEnvio: precioEnvio, direccion: direccion
  });

  return { asunto: asunto, cuerpo: l.join('\n'), html: html };
}

// Tokens de visual-system.md. Los de error y ok son provisionales.
var COLORES_AVISO = {
  lino: '#F5F1EA', white: '#FFFFFF', khaki: '#D7C9B8', cacao: '#7D5A44', espresso: '#4A342A', error: '#9A3B2E', ok: '#4F6B4A'
};
// Gmail y Outlook no cargan fuentes web: cada familia lleva su respaldo.
var FUENTE_TITULO_AVISO = "'Italiana', Georgia, 'Times New Roman', serif";
var FUENTE_TEXTO_AVISO = "'Jost', 'Helvetica Neue', Helvetica, Arial, sans-serif";

/** Texto de una celda listo para HTML: una sola línea y escapado. Lógica pura. */
function htmlAviso(valor) {
  return lineaAviso(valor)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * Cuerpo HTML del mail de un pedido pagado (#55). Recibe lo que ya calculó
 * `mailPedidoPagado`, así el HTML y el texto plano dicen lo mismo. Lógica pura.
 */
function htmlPedidoPagado(d) {
  var c = COLORES_AVISO;
  var texto = 'font-family:' + FUENTE_TEXTO_AVISO + ';';
  var rotulo = function (t) {
    return '<p style="margin:0 0 8px;' + texto + 'font-size:12px;line-height:16px;letter-spacing:0.08em;' +
      'text-transform:uppercase;color:' + c.cacao + ';">' + t + '</p>';
  };
  var seccion = function (titulo, contenido) {
    return '<tr><td style="padding:24px;border-top:1px solid ' + c.khaki + ';">' + rotulo(titulo) + contenido + '</td></tr>';
  };
  var parrafo = function (t, ultimo) {
    return '<p style="margin:' + (ultimo ? '0' : '0 0 8px') + ';' + texto + 'font-size:16px;line-height:24px;color:' + c.espresso + ';">' + t + '</p>';
  };
  var fila = function (etiqueta, valor, extra) {
    return '<tr><td width="96" style="width:96px;padding:4px 16px 4px 0;' + texto + 'font-size:14px;line-height:20px;color:' + c.cacao + ';white-space:nowrap;vertical-align:top;">' +
      etiqueta + '</td><td style="padding:4px 0;' + texto + 'font-size:16px;line-height:20px;color:' + c.espresso + ';' + (extra || '') + '">' + valor + '</td></tr>';
  };
  var tabla = function (filas) {
    return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' + filas + '</table>';
  };
  var detalle = function (it) {
    var partes = [];
    if (lineaAviso(it.color)) partes.push(htmlAviso(it.color));
    partes.push('Talle ' + htmlAviso(it.talle));
    return partes.join(' · ');
  };
  var aviso = function (borde, fondo, titulo, contenido) {
    return '<tr><td style="padding:0 24px 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ' +
      'style="border:2px solid ' + borde + ';background:' + fondo + ';"><tr><td style="padding:16px;">' +
      '<p style="margin:0 0 8px;' + texto + 'font-size:16px;line-height:24px;font-weight:600;color:' + borde + ';">' + titulo + '</p>' +
      contenido + '</td></tr></table></td></tr>';
  };

  var h = [];
  h.push('<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">',
    '<title>' + htmlAviso(d.asunto) + '</title>',
    '<link href="https://fonts.googleapis.com/css2?family=Italiana&family=Jost:wght@400;500;600&display=swap" rel="stylesheet">',
    '</head><body style="margin:0;padding:0;background:' + c.lino + ';">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="' + c.lino + '" style="background:' + c.lino + ';">',
    '<tr><td align="center" style="padding:24px 8px;">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:' + c.white +
      ';border:1px solid ' + c.khaki + ';">');

  if (d.ambiente !== 'produccion') {
    h.push('<tr><td style="padding:12px 24px;background:' + c.espresso + ';' + texto + 'font-size:14px;line-height:20px;color:' + c.lino + ';">' +
      '<strong>PRUEBA</strong> · Este pedido es del ambiente de pruebas: el pago es de prueba y no hay que preparar nada.</td></tr>');
  }

  // Encabezado: logo como en la web y rótulo del aviso.
  h.push('<tr><td style="padding:20px 24px;border-bottom:1px solid ' + c.khaki + ';">' + tabla('<tr>' +
    '<td style="font-family:' + FUENTE_TITULO_AVISO + ';font-size:28px;line-height:32px;letter-spacing:0.3em;color:' + c.espresso + ';">SISA</td>' +
    '<td align="right" style="' + texto + 'font-size:12px;line-height:16px;letter-spacing:0.08em;text-transform:uppercase;color:' + c.cacao + ';">Aviso de pedido</td>' +
    '</tr>') + '</td></tr>');

  h.push('<tr><td style="padding:24px 24px 16px;">' +
    '<p style="margin:0 0 8px;' + texto + 'font-size:14px;line-height:20px;font-weight:500;color:' + c.ok + ';">&#10003; Pagado con Mercado Pago</p>' +
    '<h1 style="margin:0;font-family:' + FUENTE_TITULO_AVISO + ';font-weight:400;font-size:32px;line-height:40px;color:' + c.espresso + ';">Pedido ' + htmlAviso(d.id) + '</h1>' +
    '</td></tr>');

  if (d.faltantes.length > 0) {
    var lista = d.sinStock.map(function (it) {
      return '<li style="margin:0 0 4px;">' + htmlAviso(it.nombre_snapshot) + ' · ' + detalle(it) + ' (pidió ' + htmlAviso(it.cantidad) + ')</li>';
    }).concat(d.faltaSinPrenda.map(function (v) { return '<li style="margin:0 0 4px;">Variante ' + htmlAviso(v) + '</li>'; }));
    h.push(aviso(c.error, c.white, 'Atención: hay que devolver dinero',
      parrafo('Al pagar no alcanzó el stock de estas prendas:') +
      '<ul style="margin:0 0 8px;padding-left:20px;' + texto + 'font-size:16px;line-height:24px;color:' + c.espresso + ';">' + lista.join('') + '</ul>' +
      parrafo('Hay que devolverle el dinero de lo que falta desde Mercado Pago y avisarle a la clienta. El stock de esas prendas quedó en 0.', true)));
  }
  if (d.esMoto) {
    h.push(aviso(c.espresso, c.lino, 'Envío en moto a convenir',
      parrafo('Escribirle por WhatsApp para coordinar día, horario y costo de la moto. Se cobra aparte: no está en el total.', true)));
  }

  // Prendas: nombre, detalle y total de la línea.
  var prendas = d.items.map(function (it) {
    var cantidad = Number(it.cantidad);
    var precio = Number(it.precio_unitario_snapshot);
    var falta = d.faltantes.indexOf(lineaAviso(it.variante_id)) !== -1;
    return '<tr><td style="padding:12px 16px 12px 0;border-bottom:1px solid ' + c.khaki + ';vertical-align:top;">' +
      '<p style="margin:0;' + texto + 'font-size:16px;line-height:24px;font-weight:500;color:' + c.espresso + ';">' + htmlAviso(it.nombre_snapshot) + '</p>' +
      '<p style="margin:0;' + texto + 'font-size:14px;line-height:20px;color:' + c.cacao + ';">' + detalle(it) + ' · ' +
        htmlAviso(it.cantidad) + ' × ' + pesosAviso(precio) + '</p>' +
      (falta ? '<p style="margin:4px 0 0;' + texto + 'font-size:14px;line-height:20px;font-weight:600;color:' + c.error + ';">Sin stock suficiente</p>' : '') +
      '</td><td align="right" style="padding:12px 0;border-bottom:1px solid ' + c.khaki + ';vertical-align:top;white-space:nowrap;' + texto +
        'font-size:16px;line-height:24px;font-weight:600;color:' + c.espresso + ';">' + pesosAviso(cantidad * precio) + '</td></tr>';
  }).join('');

  var envio;
  if (d.esMoto) envio = 'A convenir por WhatsApp<br><span style="font-size:14px;font-weight:400;color:' + c.cacao + ';">Se cobra aparte, no está en el total.</span>';
  else if (d.precioEnvio > 0) envio = pesosAviso(d.precioEnvio);
  else envio = 'Sin cargo';
  var total = function (etiqueta, valor, grande) {
    var tam = grande ? 'font-size:18px;line-height:28px;font-weight:600;' : 'font-size:16px;line-height:24px;';
    var borde = grande ? 'border-top:1px solid ' + c.khaki + ';padding-top:12px;' : 'padding-top:4px;';
    return '<tr><td style="' + borde + 'padding-bottom:4px;padding-right:16px;' + texto + tam + 'color:' + c.espresso + ';vertical-align:top;">' + etiqueta + '</td>' +
      '<td align="right" style="' + borde + 'padding-bottom:4px;' + texto + tam + 'color:' + c.espresso + ';">' + valor + '</td></tr>';
  };
  h.push('<tr><td style="padding:0 24px 24px;">' + rotulo('Prendas') + tabla(prendas) +
    '<div style="height:12px;line-height:12px;font-size:12px;">&nbsp;</div>' +
    tabla(total('Subtotal', pesosAviso(d.pedido.subtotal)) +
      total('Envío · ' + htmlAviso(d.nombreEnvio), envio) +
      total('Total cobrado', pesosAviso(d.pedido.total), true)) + '</td></tr>');

  var entrega;
  if (d.esMoto) entrega = 'Moto a convenir: escribirle por WhatsApp para coordinar día, horario y costo de la moto.';
  else if (d.metodo === 'retiro') entrega = 'Retira en Villa del Parque: avisarle por WhatsApp cuando esté listo (24/48 h hábiles).';
  else entrega = 'Escribirle para coordinar la entrega por Correo Argentino.';
  var filasEntrega = '';
  if (d.direccion) filasEntrega += fila('Dirección', htmlAviso(d.direccion));
  if (d.metodo !== 'retiro') filasEntrega += fila('CP', htmlAviso(d.pedido.cp));
  h.push(seccion('Entrega', parrafo(entrega, !filasEntrega) + (filasEntrega ? tabla(filasEntrega) : '')));

  h.push(seccion('Clienta', tabla(
    fila('Nombre', htmlAviso(d.pedido.nombre), 'font-weight:500;') +
    fila('Teléfono', htmlAviso(d.pedido.telefono)) +
    fila('Email', htmlAviso(d.pedido.email), 'word-break:break-all;') +
    fila('DNI', htmlAviso(d.pedido.dni)))));

  h.push('<tr><td style="padding:16px 24px;background:' + c.lino + ';border-top:1px solid ' + c.khaki + ';' + texto + 'font-size:14px;line-height:20px;color:' + c.cacao + ';">' +
    'Pago de Mercado Pago: ' + htmlAviso(d.pedido.mp_payment_id) + '<br>El pedido está en la planilla, pestaña pedidos.</td></tr>');

  h.push('</table></td></tr></table></body></html>');
  return h.join('\n');
}

/** Filas de una pestaña como objetos, con las claves del esquema. Lógica pura. */
function filasComoObjetos(nombre, filas) {
  var columnas = encabezados(nombre);
  return filas.map(function (f) {
    var o = {};
    columnas.forEach(function (c, i) { o[c] = f[i]; });
    return o;
  });
}

/**
 * Lee lo que el mail necesita. Se llama con el lock tomado, después de
 * escribir el pago, así lee lo mismo que quedó en la planilla.
 * Devuelve { pedido, items } o lanza ErrorPlanilla.
 */
function datosAvisoPedido(hojaPedidos, fila, valoresItems, idPedido) {
  var columnas = encabezados('pedidos');
  var pedido = filasComoObjetos('pedidos', hojaPedidos.getRange(fila, 1, 1, columnas.length).getValues())[0];
  var colPedido = encabezados('items_pedido').indexOf('pedido_id');
  var items = filasComoObjetos('items_pedido', valoresItems.slice(1).filter(function (f) {
    return String(f[colPedido]).trim() === idPedido;
  }));
  return { pedido: pedido, items: items };
}

/**
 * Manda el mail a las dueñas. Nunca lanza: el pedido ya quedó pagado y un
 * error del mail no lo puede cambiar. Los logs llevan solo el número de pedido.
 * Devuelve true si el mail salió.
 */
function mandarAvisoPedido(libro, datos, faltantes, ambiente) {
  var idPedido = lineaAviso(datos.pedido.id);
  try {
    var destino = destinatarioAvisos(hojaDelLibro(libro, 'config').getDataRange().getValues());
    if (!destino) {
      console.warn('Pedido ' + idPedido + ' pagado sin mail de aviso: falta o está mal mail_avisos en config.');
      return false;
    }
    var mail = mailPedidoPagado(datos.pedido, datos.items, faltantes, ambiente);
    MailApp.sendEmail({ to: destino, subject: mail.asunto, body: mail.cuerpo, htmlBody: mail.html, name: NOMBRE_REMITENTE_AVISO });
    return true;
  } catch (err) {
    // Sin el mensaje del error: podría repetir el destinatario o el cuerpo.
    console.error('No se pudo mandar el mail de aviso del pedido ' + idPedido +
      ' (' + (err && err.name) + '). Revisá mail_avisos y la cuota diaria de mails de Apps Script.');
    return false;
  }
}
