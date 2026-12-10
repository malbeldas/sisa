/**
 * Página "Pedido confirmado / pago rechazado" (issue #12).
 *
 * Lee la vuelta de Mercado Pago, consulta el estado del pedido con la acción
 * `estado` (SPEC §4) y muestra el resultado en texto. Con el pago aprobado o
 * en proceso vacía el carrito; con el pago rechazado lo deja para reintentar.
 *
 * Si el pago sigue en proceso, vuelve a consultar cada 5 s, hasta 3 veces (#51).
 *
 * Necesita config.js, espera.js, carrito-logica.js, envio-logica.js y pedido-logica.js antes que este.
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

  // #51: mientras reconsulta, debajo del texto de "en proceso" dice que sigue
  // revisando, con el spinner del botón cargando.
  function revisando() {
    var p = crear('p', 'resultado__texto resultado__buscando resultado__revisando');
    var spinner = crear('span', 'boton__spinner');
    spinner.setAttribute('aria-hidden', 'true');
    p.appendChild(spinner);
    p.appendChild(crear('span', '', 'Seguimos revisando el estado de tu pago…'));
    return p;
  }

  function mostrar(vuelta, estado, metodo, reconsultando) {
    var v = P.vista(vuelta.resultado, estado);
    var previo = resultado.querySelector('.resultado__revisando');
    if (resultado.dataset.vista === v) {
      // Misma vista: no se redibuja (el lector no repite todo cada 5 s); solo
      // se saca el "seguimos revisando" cuando termina.
      if (!reconsultando && previo) previo.remove();
      return;
    }
    var t = P.textos(v, vuelta.id, metodo);
    if (t.vaciarCarrito) vaciarCarrito();
    document.title = t.titulo + ' | SISA';
    titulo.textContent = t.titulo;
    var nodos = t.parrafos.map(function (p) { return crear('p', 'resultado__texto', p); });
    if (reconsultando) nodos.push(revisando());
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

  // Consulta `estado` con el corte de 30 s de espera.js. Si la vista queda en
  // "pendiente", vuelve a consultar cada 5 s, hasta 3 veces (#51). El id es el
  // número de pedido, sin datos de la clienta (SPEC §7.4).
  function consultar(hechas) {
    window.SisaEspera.pedir(url + '?action=estado&id=' + encodeURIComponent(vuelta.id)).promesa
      .then(function (datos) {
        if (!datos || !datos.ok) return { estado: null, metodo: '' };
        // #61: la compra se mide cuando la planilla dice pagado, una vez por pedido.
        if (datos.estado === 'pagado' && window.SisaAnalitica) window.SisaAnalitica.compraPagada(vuelta.id);
        return { estado: datos.estado, metodo: datos.metodo_envio };
      }, function () { return { estado: null, metodo: '' }; })
      .then(function (r) {
        var otra = P.reconsultar(P.vista(vuelta.resultado, r.estado), hechas);
        mostrar(vuelta, r.estado, r.metodo, otra);
        if (otra) window.setTimeout(function () { consultar(hechas + 1); }, P.RECONSULTA_MS);
      });
  }
  consultar(0);
})();
