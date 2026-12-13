/**
 * Header y franja (#90). El HTML está en cada página (para que nada salte al
 * cargar); acá se le da vida:
 *
 * - Avisos de la franja: uno a la vez, cambian solo con las flechas, nunca
 *   solos (WCAG 2.2.2).
 * - Desde 1024 px: "Prendas" con un desplegable de categorías. Las categorías
 *   salen del catálogo guardado en la visita (catalogo-cache.js, sin pedir
 *   nada al cargar) y se piden recién al abrir el desplegable o el menú, si
 *   faltan. Escape cierra y devuelve el foco al botón; también se cierra al
 *   salir con Tab o al tocar afuera.
 * - Antes de 1024 px: el botón "Menú" abre un panel lateral (<dialog>, mismo
 *   patrón que el carrito, #58/#78) que entra desde la izquierda. El <dialog>
 *   encierra el foco, cierra con Escape y devuelve el foco al botón.
 *
 * Va después de catalogo-logica.js y catalogo-cache.js.
 */
(function () {
  'use strict';

  var L = window.SisaCatalogo;
  var Cache = window.SisaCatalogoCache;

  function crear(tag, clase, texto) {
    var nodo = document.createElement(tag);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }

  /* ---------- Avisos de la franja ---------- */

  // Cambio suave (#101): el aviso actual se funde hacia el lado de la flecha y
  // recién después entra el nuevo (clases .anuncio--saliendo / .anuncio--entrando
  // en sisa.css). Con "reducir movimiento" el cambio es directo. Si tocan otra
  // flecha a mitad del fundido, se corta el anterior y se sigue desde ahí.
  var avisos = document.querySelectorAll('.anuncios__lista > li');
  var actual = 0;
  var espera = null;
  var quieto = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var SALIDA_MS = 200; // --mov-medio
  function limpiar(li) { li.classList.remove('anuncio--saliendo', 'anuncio--entrando'); li.removeAttribute('data-lado'); }
  function mostrarAviso(n, lado) {
    var anterior = avisos[actual];
    actual = (n + avisos.length) % avisos.length;
    var nuevo = avisos[actual];
    if (espera) { clearTimeout(espera); espera = null; }
    function entrar() {
      espera = null;
      for (var i = 0; i < avisos.length; i++) { limpiar(avisos[i]); avisos[i].hidden = i !== actual; }
      if (quieto && quieto.matches) return;
      nuevo.setAttribute('data-lado', lado);
      nuevo.classList.add('anuncio--entrando');
    }
    if (anterior.hidden || (quieto && quieto.matches)) { entrar(); return; }
    limpiar(anterior);
    anterior.setAttribute('data-lado', lado);
    anterior.classList.add('anuncio--saliendo');
    espera = setTimeout(entrar, SALIDA_MS);
  }
  Array.prototype.forEach.call(avisos, function (li) {
    li.addEventListener('animationend', function () { li.classList.remove('anuncio--entrando'); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('.anuncios__flecha'), function (b) {
    b.addEventListener('click', function () {
      var paso = Number(b.getAttribute('data-anuncio'));
      mostrarAviso(actual + paso, paso > 0 ? 'siguiente' : 'anterior');
    });
  });

  /* ---------- Categorías ---------- */

  var pagina = location.pathname.split('/').pop() || 'index.html';
  var categoriaActual = pagina === 'prendas.html' && L ? L.categoriaDeUrl(location.search) : '';
  var listas = []; // <ul> que muestran las categorías: desplegable y panel
  var categorias = null;

  function itemCategoria(texto, clave) {
    var li = crear('li');
    var a = crear('a', null, texto);
    a.href = L ? L.enlaceCategoria(clave) : 'prendas.html';
    if (pagina === 'prendas.html' && clave === categoriaActual) a.setAttribute('aria-current', 'page');
    li.appendChild(a);
    return li;
  }

  function dibujarCategorias(ul) {
    var items = [itemCategoria('Todas las prendas', '')];
    (categorias || []).forEach(function (c) { items.push(itemCategoria(c.texto, c.valor)); });
    // Conserva el foco si estaba en un link que sigue existiendo.
    var enfocado = ul.contains(document.activeElement) ? document.activeElement.getAttribute('href') : null;
    ul.replaceChildren.apply(ul, items);
    if (enfocado) {
      var mismo = ul.querySelector('a[href="' + enfocado + '"]');
      if (mismo) mismo.focus();
    }
  }

  function usarPrendas(prendas) {
    if (!L || !Array.isArray(prendas)) return;
    var nuevas = L.categorias(prendas);
    if (categorias && JSON.stringify(categorias) === JSON.stringify(nuevas)) return;
    categorias = nuevas;
    listas.forEach(dibujarCategorias);
  }

  var pedidas = false;
  function pedirCategorias() {
    if (pedidas || !Cache) return;
    pedidas = true;
    Cache.obtener({
      alDatos: function (prendas) { usarPrendas(prendas); },
      alError: function () { pedidas = false; }
    });
  }

  if (Cache && Cache.guardado) usarPrendas(Cache.guardado());

  /* ---------- Desplegable de escritorio ---------- */

  var desplegar = document.getElementById('desplegar-categorias');
  var desplegable = document.getElementById('nav-categorias');
  var itemPrendas = desplegar && desplegar.parentNode;

  function abrirDesplegable(abierto) {
    desplegar.setAttribute('aria-expanded', String(abierto));
    desplegable.hidden = !abierto;
    if (abierto) pedirCategorias();
  }

  if (desplegar && desplegable) {
    listas.push(desplegable);
    dibujarCategorias(desplegable);
    desplegar.addEventListener('click', function () {
      abrirDesplegable(desplegable.hidden);
    });
    itemPrendas.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || desplegable.hidden) return;
      e.preventDefault();
      abrirDesplegable(false);
      desplegar.focus();
    });
    // Abajo desde el botón abierto: al primer link.
    desplegar.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowDown') return;
      e.preventDefault();
      if (desplegable.hidden) abrirDesplegable(true);
      var primero = desplegable.querySelector('a');
      if (primero) primero.focus();
    });
    itemPrendas.addEventListener('focusout', function (e) {
      if (!desplegable.hidden && e.relatedTarget && !itemPrendas.contains(e.relatedTarget)) abrirDesplegable(false);
    });
    document.addEventListener('click', function (e) {
      if (!desplegable.hidden && !itemPrendas.contains(e.target)) abrirDesplegable(false);
    });
  }

  /* ---------- Panel del celular ---------- */

  var botonMenu = document.getElementById('abrir-menu');
  if (!botonMenu) return;

  var panel = crear('dialog', 'panel panel--menu');
  panel.id = 'menu';
  panel.setAttribute('aria-labelledby', 'menu-titulo');
  var interior = crear('div', 'panel__interior');
  var cabecera = crear('div', 'panel__cabecera');
  var titulo = crear('h2', 'panel__titulo', 'Menú');
  titulo.id = 'menu-titulo';
  titulo.tabIndex = -1;
  var cerrar = crear('button', 'panel__cerrar', 'Cerrar');
  cerrar.type = 'button';
  cabecera.appendChild(titulo);
  cabecera.appendChild(cerrar);

  var nav = crear('nav', 'menu');
  nav.setAttribute('aria-label', 'Menú');
  var lista = crear('ul', 'menu__lista');
  var grupo = crear('li', 'menu__grupo');
  grupo.appendChild(crear('p', 'menu__subtitulo', 'Prendas'));
  var subLista = crear('ul', 'menu__categorias');
  subLista.setAttribute('aria-label', 'Prendas');
  grupo.appendChild(subLista);
  lista.appendChild(grupo);
  listas.push(subLista);
  dibujarCategorias(subLista);

  // Los demás links salen del menú de escritorio, para no repetirlos.
  Array.prototype.forEach.call(document.querySelectorAll('.header__nav .nav > li:not(.nav__prendas) > a'), function (a) {
    var li = crear('li');
    li.appendChild(a.cloneNode(true));
    lista.appendChild(li);
  });
  nav.appendChild(lista);

  var cuerpo = crear('div', 'menu__cuerpo');
  cuerpo.appendChild(nav);
  interior.appendChild(cabecera);
  interior.appendChild(cuerpo);
  panel.appendChild(interior);
  document.body.appendChild(panel);

  function sinMovimiento() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function terminarSalida() {
    panel.classList.remove('panel--saliendo');
    if (panel.open) panel.close();
  }

  // Como el carrito (#78): sale hacia su lado en 200 ms y recién después se
  // cierra el <dialog>, que devuelve el foco al botón Menú.
  function cerrarPanel() {
    if (!panel.open || panel.classList.contains('panel--saliendo')) return;
    if (sinMovimiento()) return terminarSalida();
    var alTerminar = function (e) {
      if (e.target !== panel) return;
      panel.removeEventListener('animationend', alTerminar);
      terminarSalida();
    };
    panel.addEventListener('animationend', alTerminar);
    panel.classList.add('panel--saliendo');
  }

  function abrirPanel() {
    panel.classList.remove('panel--saliendo');
    if (!panel.open) panel.showModal();
    titulo.focus();
    pedirCategorias();
  }

  botonMenu.addEventListener('click', abrirPanel);
  cerrar.addEventListener('click', cerrarPanel);
  panel.addEventListener('cancel', function (e) {
    e.preventDefault();
    cerrarPanel();
  });
  // Tab no sale del panel: del último control vuelve al primero y al revés.
  panel.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    var focos = panel.querySelectorAll('a[href], button');
    var primero = focos[0];
    var ultimo = focos[focos.length - 1];
    if (e.shiftKey && (document.activeElement === primero || document.activeElement === titulo)) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault();
      primero.focus();
    }
  });
  panel.addEventListener('close', function () { panel.classList.remove('panel--saliendo'); });
  panel.addEventListener('click', function (e) {
    if (e.target === panel) cerrarPanel();
  });

  // Si la pantalla pasa a escritorio con el panel abierto, se cierra.
  if (window.matchMedia) {
    var escritorio = window.matchMedia('(min-width: 1024px)');
    var alCambiar = function () { if (escritorio.matches && panel.open) terminarSalida(); };
    if (escritorio.addEventListener) escritorio.addEventListener('change', alCambiar);
  }

  window.SisaMenu = { abrir: abrirPanel, cerrar: cerrarPanel };
})();
