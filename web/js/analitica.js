/**
 * Medición con Google Analytics 4 (#61). Solo en producción y con un ID de
 * medición en js/config.js (`gaId`, lo escribe scripts/armar-sitio.js desde
 * ambientes.json). En pruebas, en local o sin ID no se carga nada de Google y
 * `SisaAnalitica.evento` no hace nada.
 *
 * Nunca se manda a GA4 un dato de la clienta (SPEC §7.4): los eventos solo
 * llevan prendas (id, nombre, color, talle, precio, cantidad), montos y el
 * número de pedido, que pasan por `itemsGa` y `parametrosGa`, que descartan
 * cualquier otra clave. La URL que ve GA4 no lleva parámetros salvo el `id`
 * de la prenda (pedido.html llega con los de Mercado Pago).
 */
(function (raiz) {
  'use strict';

  var ID_VALIDO = /^G-[A-Z0-9]{4,15}$/;
  var EVENTOS = ['view_item', 'add_to_cart', 'begin_checkout', 'purchase'];
  var CLAVE_COMPRA = 'sisa-analitica-compra';
  var CLAVE_ENVIADAS = 'sisa-analitica-enviadas';

  /** ID de medición si corresponde medir, o null. Lógica pura. */
  function idMedicion(config) {
    if (!config || config.ambiente !== 'produccion') return null;
    return ID_VALIDO.test(String(config.gaId || '')) ? config.gaId : null;
  }

  function numero(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  /** Prendas en el formato de GA4, solo con datos de la prenda. Lógica pura. */
  function itemsGa(lineas) {
    return (lineas || []).map(function (l) {
      var item = {
        item_id: String(l.producto_id || ''),
        item_name: String(l.nombre || ''),
        item_variant: [l.color, l.talle ? 'Talle ' + l.talle : ''].filter(Boolean).join(' · '),
        price: numero(l.precio),
        quantity: Math.max(1, Math.round(numero(l.cantidad)) || 1)
      };
      if (!item.item_variant) delete item.item_variant;
      return item;
    });
  }

  /** Una prenda ya en formato GA4, con solo las claves permitidas. Lógica pura. */
  function limpiarItem(it) {
    var item = { item_id: String(it.item_id || ''), item_name: String(it.item_name || ''), price: numero(it.price),
      quantity: Math.max(1, Math.round(numero(it.quantity)) || 1) };
    if (it.item_variant) item.item_variant = String(it.item_variant);
    return item;
  }

  /**
   * Parámetros de un evento: solo moneda, valor, número de pedido y prendas
   * (`lineas` del carrito o `items` ya en formato GA4). Lógica pura.
   */
  function parametrosGa(datos) {
    datos = datos || {};
    var items = Array.isArray(datos.items) ? datos.items.map(limpiarItem) : itemsGa(datos.lineas);
    var p = { currency: 'ARS', value: numero(datos.value), items: items };
    if (datos.transaction_id) p.transaction_id = String(datos.transaction_id);
    return p;
  }

  /** URL que ve GA4: sin parámetros, salvo el id de la prenda. Lógica pura. */
  function urlParaGa(href) {
    var u = new URL(href);
    var id = u.pathname.slice(-11) === 'prenda.html' ? u.searchParams.get('id') : null;
    return u.origin + u.pathname + (id ? '?id=' + encodeURIComponent(id) : '');
  }

  /** Referer que ve GA4 (#91): como urlParaGa; vacío o inválido = ''. Lógica pura. */
  function refererParaGa(href) {
    if (!href) return '';
    try {
      return urlParaGa(href);
    } catch (e) {
      return '';
    }
  }

  var gtag = null;

  function iniciar() {
    var id = idMedicion(raiz.SISA_CONFIG);
    if (!id || !raiz.document) return;
    raiz.dataLayer = raiz.dataLayer || [];
    gtag = function () { raiz.dataLayer.push(arguments); };
    raiz.gtag = gtag;
    gtag('js', new Date());
    gtag('config', id, {
      page_location: urlParaGa(raiz.location.href),
      // #91: la página anterior también sin parámetros (lo buscado en ?q= no va a Google).
      page_referrer: refererParaGa(raiz.document.referrer),
      allow_google_signals: false,
      allow_ad_personalization_signals: false
    });
    var s = raiz.document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
    raiz.document.head.appendChild(s);
  }

  /** Manda un evento de ecommerce. Sin GA4 activo, no hace nada. */
  function evento(nombre, datos) {
    if (!gtag || EVENTOS.indexOf(nombre) === -1) return;
    gtag('event', nombre, parametrosGa(datos));
  }

  /* La compra: el checkout guarda las prendas y el total al tocar Pagar (sin
     datos de la clienta; el total es el que mostró el checkout, porque
     `estado` no lo devuelve) y pedido.html manda `purchase` una sola vez por
     pedido, cuando la planilla dice pagado. */
  function guardarCompra(lineas, valor) {
    if (!gtag) return;
    try {
      raiz.sessionStorage.setItem(CLAVE_COMPRA, JSON.stringify({ items: itemsGa(lineas), value: numero(valor) }));
    } catch (e) { /* sin almacenamiento no se mide la compra */ }
  }

  function compraPagada(idPedido) {
    if (!gtag || !idPedido) return;
    try {
      var enviadas = JSON.parse(raiz.localStorage.getItem(CLAVE_ENVIADAS) || '[]');
      if (!Array.isArray(enviadas)) enviadas = [];
      if (enviadas.indexOf(idPedido) !== -1) return;
      // Sin la compra guardada (otra pestaña u otro dispositivo) no se manda:
      // un purchase en $ 0 y sin prendas ensuciaría la medición.
      var compra = JSON.parse(raiz.sessionStorage.getItem(CLAVE_COMPRA) || 'null');
      if (!compra || !Array.isArray(compra.items) || !compra.items.length) return;
      raiz.sessionStorage.removeItem(CLAVE_COMPRA);
      raiz.localStorage.setItem(CLAVE_ENVIADAS, JSON.stringify(enviadas.concat([idPedido]).slice(-20)));
      evento('purchase', { transaction_id: idPedido, value: compra.value, items: compra.items });
    } catch (e) { /* sin almacenamiento no se mide la compra */ }
  }

  var api = {
    idMedicion: idMedicion,
    itemsGa: itemsGa,
    parametrosGa: parametrosGa,
    urlParaGa: urlParaGa,
    refererParaGa: refererParaGa,
    evento: evento,
    guardarCompra: guardarCompra,
    compraPagada: compraPagada
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    raiz.SisaAnalitica = api;
    iniciar();
  }
})(this);
