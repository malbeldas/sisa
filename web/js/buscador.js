/**
 * Buscador del header (#91). El HTML está en cada página (header de #90);
 * acá se le da vida. La lógica está en buscador-logica.js.
 *
 * - Desde 1280 px es una caja "¿Qué estás buscando?" en el header; antes, la
 *   lupa abre la misma caja en una barra debajo del header (Cerrar o Escape
 *   la cierran y devuelven el foco a la lupa).
 * - Desde 2 letras muestra hasta 5 prendas (foto, nombre y precio) y "Ver
 *   todos los resultados". Patrón combobox de ARIA: el foco queda en la caja,
 *   las flechas recorren la lista (aria-activedescendant), Enter abre la
 *   prenda elegida o, sin ninguna elegida, los resultados; Escape cierra la
 *   lista y, con la lista cerrada, borra el texto. La cantidad se anuncia en
 *   una región polite.
 * - Busca sobre el catálogo guardado en la visita (catalogo-cache.js); si no
 *   hay, lo pide al enfocar la caja. El texto buscado no se manda al Apps
 *   Script, no se guarda y no se escribe en la consola (SPEC §5, §7.4).
 *
 * Va después de catalogo-logica.js, catalogo-cache.js y buscador-logica.js.
 */
(function () {
  'use strict';

  var B = window.SisaBuscador;
  var L = window.SisaCatalogo;
  var Cache = window.SisaCatalogoCache;
  var caja = document.getElementById('header-buscador');
  var form = document.getElementById('buscador');
  var entrada = document.getElementById('buscador-texto');
  var contenedor = document.getElementById('buscador-sugerencias');
  if (!B || !L || !caja || !form || !entrada || !contenedor) return;

  var lupa = document.getElementById('abrir-buscador');
  var cerrar = form.querySelector('.buscador__cerrar');

  function crear(tag, clase, texto) {
    var nodo = document.createElement(tag);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }

  var lista = crear('ul', 'buscador__lista');
  lista.id = 'buscador-lista';
  lista.setAttribute('role', 'listbox');
  lista.setAttribute('aria-label', 'Prendas encontradas');
  var estado = crear('p', 'buscador__estado');
  contenedor.appendChild(lista);
  contenedor.appendChild(estado);

  // Fuera del contenedor que se oculta, para que el anuncio siempre se lea.
  var anuncio = crear('p', 'visualmente-oculto');
  anuncio.setAttribute('role', 'status');
  anuncio.setAttribute('aria-live', 'polite');
  caja.appendChild(anuncio);

  entrada.setAttribute('role', 'combobox');
  entrada.setAttribute('aria-autocomplete', 'list');
  entrada.setAttribute('aria-expanded', 'false');
  entrada.setAttribute('aria-controls', 'buscador-lista');

  /* ---------- Catálogo ---------- */

  var prendas = Cache && Cache.guardado ? Cache.guardado() : null;
  var falla = false;
  var pedido = false;

  function pedirCatalogo() {
    if (pedido || !Cache) return;
    pedido = true;
    Cache.obtener({
      alDatos: function (datos) {
        prendas = datos;
        falla = false;
        if (!contenedor.hidden) dibujar();
      },
      alError: function () {
        pedido = false;
        falla = true;
        if (!contenedor.hidden) dibujar();
      }
    });
  }

  /* ---------- Lista de sugerencias ---------- */

  var opciones = []; // { nodo, href }
  var activa = -1;
  var temporizador = null;

  function anunciar(texto) {
    clearTimeout(temporizador);
    // Espera a que la clienta deje de escribir un momento para no anunciar cada letra.
    temporizador = setTimeout(function () { anuncio.textContent = texto; }, 500);
  }

  function marcar(n) {
    if (activa >= 0 && opciones[activa]) opciones[activa].nodo.setAttribute('aria-selected', 'false');
    activa = n;
    if (activa >= 0 && opciones[activa]) {
      var nodo = opciones[activa].nodo;
      nodo.setAttribute('aria-selected', 'true');
      entrada.setAttribute('aria-activedescendant', nodo.id);
      if (nodo.scrollIntoView) nodo.scrollIntoView({ block: 'nearest' });
    } else {
      entrada.removeAttribute('aria-activedescendant');
    }
  }

  function opcion(id, clase, href) {
    var li = crear('li', 'buscador__opcion' + (clase ? ' ' + clase : ''));
    li.id = id;
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', 'false');
    opciones.push({ nodo: li, href: href });
    return li;
  }

  function opcionPrenda(prenda, n) {
    var li = opcion('buscador-op-' + n, null, 'prenda.html?id=' + encodeURIComponent(prenda.id));
    var foto = crear('img', 'buscador__foto');
    foto.alt = '';
    foto.width = 48;
    foto.height = 48;
    foto.decoding = 'async';
    foto.src = prenda.fotos && prenda.fotos[0] ? prenda.fotos[0] : '';
    li.appendChild(foto);
    var texto = crear('span', 'buscador__texto');
    texto.appendChild(crear('span', 'buscador__nombre', prenda.nombre));
    var precio = crear('span', 'buscador__precio', L.formatearPrecio(prenda.precio));
    texto.appendChild(precio);
    if (!B.tieneStock(prenda)) texto.appendChild(crear('span', 'buscador__sin-stock', 'Sin stock'));
    li.appendChild(texto);
    return li;
  }

  function abrirLista(si) {
    contenedor.hidden = !si;
    entrada.setAttribute('aria-expanded', String(si && opciones.length > 0));
    if (!si) marcar(-1);
  }

  function mostrarEstado(texto) {
    estado.textContent = texto;
    estado.hidden = !texto;
  }

  function dibujar() {
    var texto = entrada.value;
    opciones = [];
    activa = -1;
    entrada.removeAttribute('aria-activedescendant');
    lista.replaceChildren();
    if (!B.alcanza(texto)) {
      abrirLista(false);
      anunciar('');
      return;
    }
    if (!prendas) {
      mostrarEstado(falla ? 'No pudimos cargar las prendas. Probá de nuevo en un rato.' : 'Buscando…');
      abrirLista(true);
      pedirCatalogo();
      return;
    }
    var r = B.sugerencias(prendas, texto);
    r.prendas.forEach(function (p, n) { lista.appendChild(opcionPrenda(p, n)); });
    if (r.total > 0) {
      lista.appendChild(opcion('buscador-op-todos', 'buscador__opcion--todos', B.enlaceBusqueda(texto)));
      opciones[opciones.length - 1].nodo.textContent = B.textoVerTodos(r.total);
      mostrarEstado('');
    } else {
      mostrarEstado(B.textoSinResultados(texto));
    }
    abrirLista(true);
    anunciar(B.textoAnuncio(r.total));
  }

  function ir(href) {
    abrirLista(false);
    location.href = href;
  }

  /* ---------- Barra del celular y la tablet ---------- */

  var conBarra = window.matchMedia ? window.matchMedia('(max-width: 1279px)') : { matches: false };

  function abrirBarra(si, devolverFoco) {
    if (!lupa) return;
    form.setAttribute('data-abierto', String(si));
    lupa.setAttribute('aria-expanded', String(si));
    if (si) {
      entrada.focus();
      if (B.alcanza(entrada.value)) dibujar();
    } else {
      abrirLista(false);
      if (devolverFoco) lupa.focus();
    }
  }

  function barraAbierta() {
    return conBarra.matches && form.getAttribute('data-abierto') === 'true';
  }

  if (lupa) {
    lupa.addEventListener('click', function () { abrirBarra(form.getAttribute('data-abierto') !== 'true', false); });
  }
  if (cerrar) cerrar.addEventListener('click', function () { abrirBarra(false, true); });
  if (conBarra.addEventListener) {
    conBarra.addEventListener('change', function () {
      if (!conBarra.matches) abrirBarra(false, false);
    });
  }

  /* ---------- Eventos ---------- */

  entrada.addEventListener('focus', pedirCatalogo);
  entrada.addEventListener('input', dibujar);

  entrada.addEventListener('keydown', function (e) {
    var abierta = !contenedor.hidden;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!B.alcanza(entrada.value)) return;
      e.preventDefault();
      if (!abierta) dibujar();
      if (!opciones.length) return;
      var paso = e.key === 'ArrowDown' ? 1 : -1;
      var siguiente = activa === -1 ? (paso === 1 ? 0 : opciones.length - 1) : (activa + paso + opciones.length) % opciones.length;
      marcar(siguiente);
    } else if (e.key === 'Enter') {
      if (abierta && activa >= 0 && opciones[activa]) {
        e.preventDefault();
        ir(opciones[activa].href);
      }
      // Sin opción elegida, Enter envía el formulario (ver submit).
    } else if (e.key === 'Escape') {
      if (abierta) {
        e.preventDefault();
        abrirLista(false);
      } else if (entrada.value) {
        e.preventDefault();
        entrada.value = '';
        anunciar('');
      } else if (barraAbierta()) {
        e.preventDefault();
        abrirBarra(false, true);
      }
    }
  });

  form.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && e.target !== entrada && barraAbierta()) {
      e.preventDefault();
      abrirBarra(false, true);
    }
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!B.alcanza(entrada.value)) {
      if (B.limpiar(entrada.value)) {
        lista.replaceChildren();
        opciones = [];
        mostrarEstado('Escribí al menos 2 letras.');
        abrirLista(true);
        anunciar('Escribí al menos 2 letras.');
      }
      return;
    }
    ir(B.enlaceBusqueda(entrada.value));
  });

  // Con mouse o dedo: la opción tocada abre su prenda; el foco no sale de la caja.
  lista.addEventListener('mousedown', function (e) { e.preventDefault(); });
  lista.addEventListener('click', function (e) {
    var li = e.target.closest ? e.target.closest('[role="option"]') : null;
    if (!li) return;
    for (var i = 0; i < opciones.length; i++) {
      if (opciones[i].nodo === li) return ir(opciones[i].href);
    }
  });

  form.addEventListener('focusout', function (e) {
    if (e.relatedTarget && !form.contains(e.relatedTarget)) abrirLista(false);
  });
  document.addEventListener('click', function (e) {
    if (caja.contains(e.target)) return;
    abrirLista(false);
    if (barraAbierta()) abrirBarra(false, false);
  });

  // En los resultados (prendas.html?q=), la caja muestra lo buscado.
  var pagina = location.pathname.split('/').pop() || 'index.html';
  if (pagina === 'prendas.html') entrada.value = B.textoDeUrl(location.search);
})();
