/**
 * Pie de todas las páginas (#16): medios de pago, envíos, cambios, botón de
 * arrepentimiento, contacto e Instagram. Se dibuja en <footer id="pie">.
 * Los datos están en contacto.js.
 */
(function () {
  'use strict';

  var C = window.SisaContacto;
  var pie = document.getElementById('pie');
  if (!C || !pie) return;

  function crear(tag, clase, texto) {
    var nodo = document.createElement(tag);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }

  var interior = crear('div', 'pie__interior');

  var marca = crear('div', 'pie__marca');
  marca.appendChild(crear('p', 'pie__logo', 'SISA'));
  marca.appendChild(crear('h2', 'pie__titulo', 'Medios de pago'));
  marca.appendChild(crear('p', 'pie__texto', C.MEDIOS_DE_PAGO));
  var aviso = crear('p', 'pie__texto pie__aviso', C.AVISO_ANALITICA + ' ');
  var privacidad = crear('a', null, 'Privacidad');
  privacidad.href = 'privacidad.html';
  aviso.appendChild(privacidad);
  marca.appendChild(aviso);
  interior.appendChild(marca);

  C.PIE.forEach(function (columna) {
    var nav = crear('nav', 'pie__columna');
    nav.setAttribute('aria-label', columna.titulo);
    nav.appendChild(crear('h2', 'pie__titulo', columna.titulo));
    var lista = crear('ul', 'pie__lista');
    columna.enlaces.forEach(function (e) {
      var item = crear('li');
      var a = crear('a', null, e.texto);
      a.href = e.href;
      if (e.externo) a.rel = 'noopener';
      if (location.pathname.split('/').pop() === e.href) a.setAttribute('aria-current', 'page');
      item.appendChild(a);
      lista.appendChild(item);
    });
    nav.appendChild(lista);
    interior.appendChild(nav);
  });

  pie.replaceChildren(interior);
})();
