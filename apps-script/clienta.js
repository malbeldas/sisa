/**
 * Datos de la clienta en la acción `pedido` (SPEC §4): el servidor vuelve a
 * validarlos con las mismas reglas del checkout (web/js/checkout-logica.js).
 * Un test compara las dos versiones con los mismos casos: si cambia una regla
 * en el checkout, hay que cambiarla acá también.
 *
 * Nada de esto escribe en los logs ni devuelve los datos (SPEC §7.4): el
 * resultado es solo la lista de campos con error.
 */

var MAXIMOS_CLIENTA = { nombre: 100, email: 254, telefono: 30, dni: 12, calle: 100, numero: 10, piso: 20, localidad: 60 };
var CAMPOS_CLIENTA = ['nombre', 'email', 'telefono', 'dni'];
var CAMPOS_DIRECCION = ['calle', 'numero', 'piso', 'localidad'];

/** Texto sin espacios de más, como el checkout. Solo acepta texto o número. */
function textoClienta(valor) {
  if (typeof valor !== 'string' && typeof valor !== 'number') return '';
  return String(valor).trim().replace(/\s+/g, ' ');
}

function soloNumerosClienta(valor) {
  return textoClienta(valor).replace(/[\s.\-()+]/g, '');
}

/** true si el campo cumple la regla del checkout. */
function campoClientaValido(campo, valor) {
  var v = textoClienta(valor);
  var largoOk = v.length <= MAXIMOS_CLIENTA[campo];
  switch (campo) {
    case 'nombre':
      return v !== '' && v.split(' ').length >= 2 && largoOk;
    case 'email':
      return v !== '' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && largoOk;
    case 'telefono':
      return v !== '' && /^\d{8,15}$/.test(soloNumerosClienta(v)) && largoOk;
    case 'dni':
      return /^\d{7,8}$/.test(soloNumerosClienta(v));
    case 'piso':
      return largoOk;
    case 'calle':
    case 'numero':
    case 'localidad':
      return v !== '' && largoOk;
    default:
      return false;
  }
}

/**
 * Valida y normaliza los datos de la clienta y, si la opción de envío lo pide,
 * la dirección. `domicilio` sale de la opción calculada en el servidor, no de
 * lo que dice el navegador.
 *
 * Devuelve { clienta, direccion } normalizados (como los arma el checkout) o
 * tira ErrorSolicitud('datos_invalidos').
 */
function validarDatosClienta(clienta, direccion, domicilio) {
  var c = clienta && typeof clienta === 'object' ? clienta : {};
  var d = direccion && typeof direccion === 'object' ? direccion : {};
  var malos = CAMPOS_CLIENTA.filter(function (campo) { return !campoClientaValido(campo, c[campo]); });
  if (domicilio) {
    malos = malos.concat(CAMPOS_DIRECCION.filter(function (campo) { return !campoClientaValido(campo, d[campo]); }));
  }
  if (malos.length) throw new ErrorSolicitud('datos_invalidos');

  return {
    clienta: {
      nombre: textoClienta(c.nombre),
      email: textoClienta(c.email).toLowerCase(),
      telefono: textoClienta(c.telefono),
      dni: soloNumerosClienta(c.dni)
    },
    direccion: domicilio
      ? {
          calle: textoClienta(d.calle),
          numero: textoClienta(d.numero),
          piso: textoClienta(d.piso),
          localidad: textoClienta(d.localidad)
        }
      : null
  };
}

/** Dirección en una sola celda: "Calle 742, 3 B, Localidad". */
function direccionEnTexto(direccion) {
  if (!direccion) return '';
  var partes = [direccion.calle + ' ' + direccion.numero];
  if (direccion.piso) partes.push(direccion.piso);
  partes.push(direccion.localidad);
  return partes.join(', ');
}
