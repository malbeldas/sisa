/**
 * Acción `arrepentimiento` (SPEC §4, issue #17): el formulario del Botón de
 * arrepentimiento registra la solicitud y devuelve su código.
 *
 * La Disposición 954/2025 pide que el botón no exija registro ni trámites
 * adicionales y que SISA informe, dentro de las 24 h y por el mismo medio, un
 * código de la solicitud (SPEC §8). El medio es el formulario: el código se
 * muestra en la misma pantalla apenas se registra. No se manda mail a la
 * clienta (SPEC §5).
 *
 * La clienta manda { pedido, nombre, email }. El pedido tiene que existir en
 * la planilla (si no, `pedido_no_encontrado`, para que corrija un número mal
 * escrito). La misma solicitud (pedido y email) se registra una sola vez: si
 * ya está, se devuelve el mismo código, sin otra fila ni otro mail. Con otro
 * email se registra aparte (si alguien escribió antes el pedido de otra
 * persona, la clienta real igual queda registrada), hasta
 * MAX_SOLICITUDES_POR_PEDIDO por pedido: después, `demasiadas_solicitudes` y
 * la página ofrece WhatsApp. Así los mails a las dueñas quedan acotados.
 *
 * Las dueñas reciben un mail con el código, el pedido y los datos para
 * gestionarla. Nada de lo que manda la clienta se escribe en los logs ni
 * vuelve en la respuesta (SPEC §7.4).
 */

var PREFIJO_CODIGO_ARREPENTIMIENTO = 'ARR-';
var MAX_SOLICITUDES_POR_PEDIDO = 3;

/** Código de la solicitud: ARR- y 6 caracteres que se dictan bien. `azar` devuelve [0, 1). */
function generarCodigoArrepentimiento(azar) {
  return PREFIJO_CODIGO_ARREPENTIMIENTO + generarIdPedido(azar);
}

/**
 * Valida y normaliza lo que manda el formulario. Lógica pura.
 * Devuelve { pedido, nombre, email } o tira ErrorSolicitud('datos_invalidos').
 * Las reglas de nombre y email son las del checkout (clienta.js).
 */
function validarSolicitudArrepentimiento(cuerpo) {
  var c = cuerpo && typeof cuerpo === 'object' && !Array.isArray(cuerpo) ? cuerpo : {};
  var pedido = typeof c.pedido === 'string' ? normalizarIdPedido(c.pedido) : null;
  if (!pedido || !campoClientaValido('nombre', c.nombre) || !campoClientaValido('email', c.email)) {
    throw new ErrorSolicitud('datos_invalidos');
  }
  return { pedido: pedido, nombre: textoClienta(c.nombre), email: textoClienta(c.email).toLowerCase() };
}

/** Fila de `arrepentimientos` en el orden del esquema (SPEC §3). */
function filaArrepentimiento(codigo, fecha, solicitud) {
  var valores = {
    codigo: celdaTexto(codigo),
    fecha: fecha,
    pedido_id: celdaTexto(solicitud.pedido),
    nombre: celdaTexto(solicitud.nombre),
    email: celdaTexto(solicitud.email)
  };
  return encabezados('arrepentimientos').map(function (clave) { return valores[clave]; });
}

/**
 * Solicitudes ya registradas de un pedido. Lógica pura.
 * `valores`: la pestaña `arrepentimientos` con encabezados.
 * Devuelve { cantidad, codigo }: `codigo` es el de la solicitud con ese mismo
 * email (sin mayúsculas ni espacios de más), o null.
 */
function solicitudesDelPedido(valores, idPedido, email) {
  var columnas = encabezados('arrepentimientos');
  var colPedido = columnas.indexOf('pedido_id');
  var colCodigo = columnas.indexOf('codigo');
  var colEmail = columnas.indexOf('email');
  var cantidad = 0;
  var codigo = null;
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][colPedido]).trim() !== idPedido) continue;
    cantidad++;
    if (!codigo && String(valores[i][colEmail]).trim().toLowerCase() === email) codigo = String(valores[i][colCodigo]).trim();
  }
  return { cantidad: cantidad, codigo: codigo };
}

/**
 * Asunto y cuerpo del mail a las dueñas. Lógica pura.
 * - `codigo`, `solicitud`: lo registrado.
 * - `pedido`: la fila de `pedidos` como objeto; `items`: sus prendas.
 * - `ambiente`: 'pruebas' | 'produccion'.
 * El asunto no lleva datos de la clienta.
 */
function mailArrepentimiento(codigo, solicitud, pedido, items, ambiente) {
  var id = lineaAviso(pedido.id);
  var estado = lineaAviso(pedido.estado);
  var asunto = 'Arrepentimiento ' + codigo + ' · pedido ' + id;
  if (ambiente !== 'produccion') asunto = '[PRUEBA] ' + asunto;

  var l = [];
  if (ambiente !== 'produccion') {
    l.push('Esta solicitud es del ambiente de pruebas: no hay que devolver nada.', '');
  }
  l.push('Una clienta pidió arrepentirse de la compra del pedido ' + id + ' con el Botón de arrepentimiento.');
  l.push('Código de la solicitud: ' + codigo + '. La clienta ya lo vio en la pantalla al mandar el formulario.', '');

  l.push('QUÉ HACER');
  l.push('Escribirle para coordinar la devolución de la prenda y, cuando vuelva, devolverle el dinero desde Mercado Pago.');
  l.push('El costo de la devolución corre por cuenta de SISA (página Botón de arrepentimiento).');
  if (estado !== 'pagado') {
    l.push('ATENCIÓN: el pedido está en estado ' + (estado || 'desconocido') + ', no pagado. Confirmalo con la clienta antes de hacer nada.');
  }
  if (lineaAviso(pedido.email).toLowerCase() !== solicitud.email) {
    l.push('ATENCIÓN: el email de la solicitud no es el del pedido. Confirmá que sea la misma persona antes de devolver dinero.');
  }
  l.push('');

  l.push('SOLICITUD');
  l.push('Nombre: ' + lineaAviso(solicitud.nombre));
  l.push('Email: ' + lineaAviso(solicitud.email));
  l.push('');

  l.push('PEDIDO ' + id);
  l.push('Estado: ' + (estado || 'desconocido'));
  items.forEach(function (it) {
    var partes = [lineaAviso(it.nombre_snapshot)];
    if (lineaAviso(it.color)) partes.push(lineaAviso(it.color));
    partes.push('talle ' + lineaAviso(it.talle));
    l.push('- ' + lineaAviso(it.cantidad) + ' × ' + partes.join(' · ') + ' · ' + pesosAviso(it.precio_unitario_snapshot) + ' c/u');
  });
  var metodo = lineaAviso(pedido.metodo_envio);
  l.push('Envío: ' + (ENVIOS_AVISO[metodo] || metodo));
  l.push('Total cobrado: ' + pesosAviso(pedido.total));
  l.push('Clienta del pedido: ' + lineaAviso(pedido.nombre) + ' · ' + lineaAviso(pedido.telefono) + ' · ' + lineaAviso(pedido.email));
  if (lineaAviso(pedido.mp_payment_id)) l.push('Pago de Mercado Pago: ' + lineaAviso(pedido.mp_payment_id));
  l.push('');
  l.push('La solicitud está en la planilla, pestaña arrepentimientos.');

  return { asunto: asunto, cuerpo: l.join('\n') };
}

/** Ambiente del script; sin la propiedad, se trata como pruebas. */
function ambienteDelScript() {
  var valor = String(PropertiesService.getScriptProperties().getProperty('AMBIENTE') || '').trim();
  return valor === 'produccion' ? 'produccion' : 'pruebas';
}

/**
 * Manda el mail a las dueñas. Nunca lanza: la solicitud ya quedó registrada.
 * Los logs llevan solo el número de pedido y el código.
 */
function mandarAvisoArrepentimiento(libro, codigo, solicitud, datos) {
  try {
    var destino = destinatarioAvisos(hojaDelLibro(libro, 'config').getDataRange().getValues());
    if (!destino) {
      console.warn('Arrepentimiento ' + codigo + ' del pedido ' + solicitud.pedido + ' sin mail de aviso: falta o está mal mail_avisos en config.');
      return false;
    }
    var mail = mailArrepentimiento(codigo, solicitud, datos.pedido, datos.items, ambienteDelScript());
    MailApp.sendEmail({ to: destino, subject: mail.asunto, body: mail.cuerpo, name: NOMBRE_REMITENTE_AVISO });
    return true;
  } catch (err) {
    // Sin el mensaje del error: podría repetir el destinatario o el cuerpo.
    console.error('No se pudo mandar el mail del arrepentimiento ' + codigo + ' del pedido ' + solicitud.pedido +
      ' (' + (err && err.name) + '). Revisá mail_avisos y la cuota diaria de mails de Apps Script.');
    return false;
  }
}

/**
 * Acción `arrepentimiento`: registra la solicitud y devuelve { codigo, repetida }.
 * Errores: datos_invalidos, pedido_no_encontrado, demasiadas_solicitudes,
 * ocupado y planilla_invalida.
 */
function registrarArrepentimiento(cuerpo) {
  var solicitud = validarSolicitudArrepentimiento(cuerpo);
  var libro = SpreadsheetApp.getActiveSpreadsheet();
  var codigo;
  var datos = null;

  // El lock evita dos solicitudes del mismo pedido y dos códigos iguales.
  var lock = tomarLock();
  try {
    var hojaPedidos = hojaDelLibro(libro, 'pedidos');
    var hoja = hojaDelLibro(libro, 'arrepentimientos');
    revisarEncabezadosHoja(hojaPedidos, 'pedidos');
    revisarEncabezadosHoja(hoja, 'arrepentimientos');

    var fila = filaDelPedido(hojaPedidos, solicitud.pedido);
    if (!fila) throw new ErrorSolicitud('pedido_no_encontrado');

    var valores = hoja.getDataRange().getValues();
    var previas = solicitudesDelPedido(valores, solicitud.pedido, solicitud.email);
    if (previas.codigo) return { codigo: previas.codigo, repetida: true };
    if (previas.cantidad >= MAX_SOLICITUDES_POR_PEDIDO) throw new ErrorSolicitud('demasiadas_solicitudes');

    var columnaCodigo = encabezados('arrepentimientos').indexOf('codigo');
    var usados = valores.slice(1).map(function (f) { return String(f[columnaCodigo]).trim(); });
    do {
      codigo = generarCodigoArrepentimiento(Math.random);
    } while (usados.indexOf(codigo) !== -1);

    hoja.appendRow(filaArrepentimiento(codigo, new Date(), solicitud));
    SpreadsheetApp.flush();

    // La solicitud ya quedó: si leer los datos del mail falla, igual se responde el código.
    try {
      datos = datosAvisoPedido(hojaPedidos, fila, hojaDelLibro(libro, 'items_pedido').getDataRange().getValues(), solicitud.pedido);
    } catch (err) {
      console.error('Arrepentimiento ' + codigo + ' sin mail de aviso: no se pudieron leer los datos del pedido ' +
        solicitud.pedido + ' (' + (err && err.name) + ').');
    }
  } finally {
    lock.releaseLock();
  }
  if (datos) mandarAvisoArrepentimiento(libro, codigo, solicitud, datos);
  return { codigo: codigo, repetida: false };
}
