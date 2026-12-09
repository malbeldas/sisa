/**
 * Cotización en línea de Correo Argentino con la API de MiCorreo (#19, SPEC §4
 * acción `envio`).
 *
 * Para un código postal que no tiene moto, la tienda pide a MiCorreo el precio
 * del paquete típico a domicilio (D) y a sucursal (S). Si algo falta o falla,
 * esa opción sale con el precio fijo de `config` (respaldo): nunca "a confirmar".
 *
 * Se activa sola cuando están las dos partes:
 * - Propiedades del script (SPEC §7.3, nunca en el repo ni en la planilla):
 *   MICORREO_USUARIO y MICORREO_CLAVE (el usuario y la contraseña de la API que
 *   da Correo Argentino), MICORREO_CUSTOMER_ID (el número de cliente de la
 *   cuenta MiCorreo) y MICORREO_AMBIENTE (pruebas | produccion: qué API usar).
 * - Pestaña `config`: correo_cp_origen (CP desde donde salen los paquetes) y
 *   paquete_peso_g, paquete_alto_cm, paquete_ancho_cm, paquete_largo_cm (el
 *   paquete típico, SPEC §9 pregunta 2 para el cliente).
 *
 * Flujo de la API: POST /token con Basic (usuario:clave) devuelve un JWT; POST
 * /rates con Bearer devuelve rates[] con deliveredType D | S y price.
 *
 * Caché (CacheService del script):
 * - el JWT, hasta un minuto antes de que venza (como mucho 50 minutos);
 * - la cotización de cada CP, 6 horas (o hasta validTo), para que el carrito,
 *   el checkout y el pedido vean el mismo precio;
 * - si MiCorreo falla, 5 minutos sin volver a llamarla (respaldo directo),
 *   porque UrlFetchApp no deja poner un tiempo máximo de espera.
 *
 * Los logs nunca llevan el código postal, el usuario, la clave ni el token
 * (SPEC §7.3 y §7.4). Las funciones de este archivo nunca tiran error: ante
 * cualquier problema devuelven null y la opción usa el precio fijo.
 */

var MICORREO_URLS = {
  pruebas: 'https://apitest.correoargentino.com.ar/micorreo/v1',
  produccion: 'https://api.correoargentino.com.ar/micorreo/v1'
};

/** Claves de `config` del paquete típico, con sus límites (los de MiCorreo). */
var CLAVES_PAQUETE = [
  { clave: 'correo_cp_origen', campo: 'cpOrigen', min: 1000, max: 9999, nombre: 'un código postal de 4 cifras' },
  { clave: 'paquete_peso_g', campo: 'peso', min: 1, max: 25000, nombre: 'el peso en gramos, de 1 a 25000' },
  { clave: 'paquete_alto_cm', campo: 'alto', min: 1, max: 150, nombre: 'el alto en centímetros, de 1 a 150' },
  { clave: 'paquete_ancho_cm', campo: 'ancho', min: 1, max: 150, nombre: 'el ancho en centímetros, de 1 a 150' },
  { clave: 'paquete_largo_cm', campo: 'largo', min: 1, max: 150, nombre: 'el largo en centímetros, de 1 a 150' }
];

/** Precio más alto que se acepta de MiCorreo; uno mayor se toma como error. */
var MICORREO_PRECIO_MAXIMO = 1000000;

var MICORREO_CACHE_COTIZACION_S = 21600; // 6 h, el máximo de CacheService
var MICORREO_CACHE_TOKEN_S = 3000; // 50 min
var MICORREO_CACHE_CAIDO_S = 300; // 5 min
var MICORREO_CLAVE_TOKEN = 'micorreo_token';
var MICORREO_CLAVE_CAIDO = 'micorreo_caido';

/** Tipo de entrega de MiCorreo de cada opción de envío. */
var MICORREO_TIPOS = { D: 'correo_domicilio', S: 'correo_sucursal' };

/**
 * Lee las propiedades del script. Devuelve { usuario, clave, customerId,
 * ambiente, url } si están todas, o null (la cotización queda apagada). Con
 * AMBIENTE = produccion, MICORREO_AMBIENTE tiene que ser produccion.
 */
function configMiCorreo(propiedades) {
  var leer = function (nombre) { return String(propiedades.getProperty(nombre) || '').trim(); };
  var usuario = leer('MICORREO_USUARIO');
  var clave = leer('MICORREO_CLAVE');
  var customerId = leer('MICORREO_CUSTOMER_ID');
  var ambiente = leer('MICORREO_AMBIENTE');
  if (!usuario || !clave || !customerId || !MICORREO_URLS.hasOwnProperty(ambiente)) return null;
  // La tienda real nunca cobra un precio de la API de prueba: sin la API de
  // producción, usa el precio fijo (como Mercado Pago, SPEC §7.3).
  if (leer('AMBIENTE') === 'produccion' && ambiente !== 'produccion') return null;
  return { usuario: usuario, clave: clave, customerId: customerId, ambiente: ambiente, url: MICORREO_URLS[ambiente] };
}

/** Propiedades de MiCorreo que faltan o están mal (nombres, sin valores). */
function faltantesMiCorreo(propiedades) {
  var faltan = [];
  ['MICORREO_USUARIO', 'MICORREO_CLAVE', 'MICORREO_CUSTOMER_ID'].forEach(function (n) {
    if (!String(propiedades.getProperty(n) || '').trim()) faltan.push(n);
  });
  if (!MICORREO_URLS.hasOwnProperty(String(propiedades.getProperty('MICORREO_AMBIENTE') || '').trim())) {
    faltan.push('MICORREO_AMBIENTE');
  }
  return faltan;
}

/** Valor de una clave de `config` como texto (vacío si no está). */
function valorConfig(valoresConfig, clave) {
  var filas = filasAObjetos(valoresConfig);
  for (var i = 0; i < filas.length; i++) {
    if (texto(filas[i].clave) === clave) return texto(filas[i].valor);
  }
  return '';
}

/**
 * Paquete típico desde `config`: { cpOrigen, peso, alto, ancho, largo }, o
 * null si falta un dato o está fuera de rango.
 */
function paqueteDesdeConfig(valoresConfig) {
  var paquete = {};
  for (var i = 0; i < CLAVES_PAQUETE.length; i++) {
    var c = CLAVES_PAQUETE[i];
    var n = aEntero(valorConfig(valoresConfig, c.clave));
    if (n === null || n < c.min || n > c.max) return null;
    paquete[c.campo] = n;
  }
  paquete.cpOrigen = String(paquete.cpOrigen);
  return paquete;
}

/** Cuerpo de POST /rates. Sin deliveredType, MiCorreo cotiza domicilio y sucursal. */
function cuerpoCotizacionMiCorreo(config, paquete, cp) {
  return {
    customerId: config.customerId,
    postalCodeOrigin: paquete.cpOrigen,
    postalCodeDestination: cp,
    dimensions: { weight: paquete.peso, height: paquete.alto, width: paquete.ancho, length: paquete.largo }
  };
}

/**
 * De la respuesta de /rates saca { correo_domicilio, correo_sucursal }: el
 * precio más barato de cada tipo, redondeado hacia arriba al peso, o null si
 * no vino o no es un número válido. Devuelve null si no sirve ninguno.
 */
function preciosDeCotizacion(respuesta) {
  if (!respuesta || !Array.isArray(respuesta.rates)) return null;
  var precios = { correo_domicilio: null, correo_sucursal: null };
  respuesta.rates.forEach(function (r) {
    if (!r || !MICORREO_TIPOS.hasOwnProperty(r.deliveredType)) return;
    var precio = typeof r.price === 'number' ? r.price : Number(r.price);
    if (typeof r.price !== 'number' && typeof r.price !== 'string') return;
    if (!isFinite(precio) || precio <= 0 || precio > MICORREO_PRECIO_MAXIMO) return;
    precio = Math.ceil(precio);
    var id = MICORREO_TIPOS[r.deliveredType];
    if (precios[id] === null || precio < precios[id]) precios[id] = precio;
  });
  return precios.correo_domicilio === null && precios.correo_sucursal === null ? null : precios;
}

/** Segundos que se guarda el token: hasta un minuto antes de `expires`, con tope. */
function segundosToken(expires, ahoraMs) {
  var vence = Date.parse(String(expires || ''));
  if (isNaN(vence)) return 600;
  var s = Math.floor((vence - ahoraMs) / 1000) - 60;
  return Math.max(0, Math.min(s, MICORREO_CACHE_TOKEN_S));
}

/** Segundos que se guarda la cotización: 6 h o hasta validTo, lo que pase antes. */
function segundosCotizacion(validTo, ahoraMs) {
  var vence = Date.parse(String(validTo || ''));
  if (isNaN(vence)) return MICORREO_CACHE_COTIZACION_S;
  var s = Math.floor((vence - ahoraMs) / 1000);
  return Math.max(0, Math.min(s, MICORREO_CACHE_COTIZACION_S));
}

/** Clave de caché de la cotización: cambia si cambia el paquete o la cuenta. */
function claveCacheCotizacion(config, paquete, cp) {
  return ['micorreo_cot', config.ambiente, config.customerId, paquete.cpOrigen, paquete.peso,
    paquete.alto, paquete.ancho, paquete.largo, cp].join('_');
}

function leerJsonMiCorreo(respuesta) {
  try {
    return JSON.parse(respuesta.getContentText());
  } catch (e) {
    return null;
  }
}

/** Error al hablar con MiCorreo. El mensaje nunca lleva datos (va al log). */
function ErrorMiCorreo(motivo, codigo) {
  this.name = 'ErrorMiCorreo';
  this.message = motivo;
  this.codigo = codigo || 0;
}

function pedirMiCorreo(servicios, url, opciones) {
  var respuesta;
  try {
    respuesta = servicios.fetch(url, opciones);
  } catch (e) {
    throw new ErrorMiCorreo('sin conexión');
  }
  return respuesta;
}

/** JWT desde la caché o desde POST /token. */
function tokenMiCorreo(config, servicios, ahoraMs) {
  var guardado = servicios.cache.get(MICORREO_CLAVE_TOKEN);
  if (guardado) return guardado;
  var respuesta = pedirMiCorreo(servicios, config.url + '/token', {
    method: 'post',
    headers: { Authorization: 'Basic ' + servicios.base64(config.usuario + ':' + config.clave) },
    muteHttpExceptions: true
  });
  var codigo = respuesta.getResponseCode();
  if (codigo !== 200) throw new ErrorMiCorreo('el token respondió ' + codigo, codigo);
  var datos = leerJsonMiCorreo(respuesta);
  if (!datos || typeof datos.token !== 'string' || !datos.token) throw new ErrorMiCorreo('respuesta de token inválida');
  var segundos = segundosToken(datos.expires, ahoraMs);
  if (segundos > 0) servicios.cache.put(MICORREO_CLAVE_TOKEN, datos.token, segundos);
  return datos.token;
}

function pedirCotizacion(config, servicios, token, cuerpo) {
  return pedirMiCorreo(servicios, config.url + '/rates', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify(cuerpo),
    muteHttpExceptions: true
  });
}

/**
 * Cotiza el paquete típico para el CP (4 cifras ya normalizadas).
 * `servicios` = { propiedades, fetch, cache, base64, ahora, log }.
 * Devuelve { correo_domicilio, correo_sucursal } (cada uno precio o null) o
 * null si la cotización está apagada o falló. Nunca tira error.
 */
function cotizarMiCorreo(cp, valoresConfig, servicios) {
  try {
    var config = configMiCorreo(servicios.propiedades);
    var paquete = paqueteDesdeConfig(valoresConfig);
    if (!config || !paquete) return null;

    var clave = claveCacheCotizacion(config, paquete, cp);
    var guardada = servicios.cache.get(clave);
    if (guardada) return JSON.parse(guardada);
    if (servicios.cache.get(MICORREO_CLAVE_CAIDO)) return null;

    var ahoraMs = servicios.ahora();
    var cuerpo = cuerpoCotizacionMiCorreo(config, paquete, cp);
    var respuesta = pedirCotizacion(config, servicios, tokenMiCorreo(config, servicios, ahoraMs), cuerpo);
    if (respuesta.getResponseCode() === 401) {
      // El token guardado venció antes de lo esperado: uno nuevo, una sola vez.
      servicios.cache.remove(MICORREO_CLAVE_TOKEN);
      respuesta = pedirCotizacion(config, servicios, tokenMiCorreo(config, servicios, ahoraMs), cuerpo);
    }
    var codigo = respuesta.getResponseCode();
    if (codigo !== 200) throw new ErrorMiCorreo('la cotización respondió ' + codigo, codigo);
    var datos = leerJsonMiCorreo(respuesta);
    var precios = preciosDeCotizacion(datos);
    if (!precios) throw new ErrorMiCorreo('cotización sin precios válidos');

    var segundos = segundosCotizacion(datos.validTo, ahoraMs);
    if (segundos > 0) servicios.cache.put(clave, JSON.stringify(precios), segundos);
    return precios;
  } catch (err) {
    // Un CP que MiCorreo no cotiza (400/402/404) no es una caída: no se corta para los demás.
    var codigoError = err instanceof ErrorMiCorreo ? err.codigo : 0;
    if (!(codigoError >= 400 && codigoError < 500 && codigoError !== 401 && codigoError !== 403 && codigoError !== 429)) {
      try { servicios.cache.put(MICORREO_CLAVE_CAIDO, '1', MICORREO_CACHE_CAIDO_S); } catch (e) { /* sin caché, sigue */ }
    }
    var motivo = err instanceof ErrorMiCorreo ? err.message : 'error inesperado';
    servicios.log('MiCorreo no cotizó (' + motivo + '): se usa el precio fijo del correo.');
    return null;
  }
}

/** Servicios reales de Google para `cotizarMiCorreo`. */
function serviciosMiCorreo() {
  return {
    propiedades: PropertiesService.getScriptProperties(),
    fetch: function (url, opciones) { return UrlFetchApp.fetch(url, opciones); },
    cache: CacheService.getScriptCache(),
    base64: function (t) { return Utilities.base64Encode(t, Utilities.Charset.UTF_8); },
    ahora: function () { return Date.now(); },
    log: function (m) { console.warn(m); }
  };
}
