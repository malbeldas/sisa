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
 * El mail es de texto plano (nada de lo que escribió la clienta se interpreta
 * como HTML) y el asunto no lleva datos de la clienta. Los datos de la clienta
 * van solo en el cuerpo del mail a las dueñas: nunca en logs (SPEC §7.4).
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
 * Devuelve { asunto, cuerpo }.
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

  return { asunto: asunto, cuerpo: l.join('\n') };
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
    MailApp.sendEmail({ to: destino, subject: mail.asunto, body: mail.cuerpo, name: NOMBRE_REMITENTE_AVISO });
    return true;
  } catch (err) {
    // Sin el mensaje del error: podría repetir el destinatario o el cuerpo.
    console.error('No se pudo mandar el mail de aviso del pedido ' + idPedido +
      ' (' + (err && err.name) + '). Revisá mail_avisos y la cuota diaria de mails de Apps Script.');
    return false;
  }
}
