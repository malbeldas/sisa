/**
 * Página "Pedido confirmado / pago rechazado" (issue #12).
 *
 * Lee la vuelta de Mercado Pago, consulta el estado del pedido con la acción
 * `estado` (SPEC §4) y muestra el resultado en texto. Con el pago aprobado o
 * en proceso vacía el carrito; con el pago rechazado lo deja para reintentar.
 *
 * Necesita config.js, carrito-logica.js, envio-logica.js y pedido-logica.js antes que este.
 */
(function () {
  'use strict';

  var P = window.SisaPedido;
  var titulo = document.getElementById('titulo');
  var resultado = document.getElementById('resultado');

  function crear(tag, clase, texto) {
    var nodo = document.createElement(tag);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }

  function vaciarCarrito() {
    try {
      window.localStorage.removeItem(window.SisaCarrito.CLAVE);
    } catch (e) { /* sin almacenamiento no hay nada que vaciar */ }
    try {
      window.sessionStorage.removeItem(window.SisaEnvio.CLAVE);
    } catch (e) { /* idem */ }
  }

  function mostrar(vuelta, estado, metodo) {
    var v = P.vista(vuelta.resultado, estado);
    var t = P.textos(v, vuelta.id, metodo);
    if (t.vaciarCarrito) vaciarCarrito();
    document.title = t.titulo + ' | SISA';
    titulo.textContent = t.titulo;
    var nodos = t.parrafos.map(function (p) { return crear('p', 'resultado__texto', p); });
    var acciones = crear('div', 'resultado__acciones');
    t.acciones.forEach(function (a) {
      var link = crear('a', 'boton boton--' + a.tipo, a.texto);
      link.href = a.href;
      acciones.appendChild(link);
    });
    nodos.push(acciones);
    resultado.replaceChildren.apply(resultado, nodos);
    resultado.dataset.vista = v;
    titulo.focus();
  }

  var vuelta = P.leerVuelta(new URLSearchParams(window.location.search));
  try {
    // Saca del historial los parámetros que agrega Mercado Pago.
    window.history.replaceState(null, '', P.urlLimpia(vuelta));
  } catch (e) { /* no es grave */ }

  var url = window.SISA_CONFIG && window.SISA_CONFIG.apiUrl;
  if (!vuelta.id || !url) {
    mostrar(vuelta, null, '');
    return;
  }
  fetch(url + '?action=estado&id=' + encodeURIComponent(vuelta.id))
    .then(function (resp) { return resp.json(); })
    .then(function (datos) {
      if (datos && datos.ok) {
        // #61: la compra se mide cuando la planilla dice pagado, una vez por pedido.
        if (datos.estado === 'pagado' && window.SisaAnalitica) window.SisaAnalitica.compraPagada(vuelta.id);
        return mostrar(vuelta, datos.estado, datos.metodo_envio);
      }
      mostrar(vuelta, null, '');
    })
    .catch(function () { mostrar(vuelta, null, ''); });
})();
