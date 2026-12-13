/**
 * Pantalla de catálogo (issue #7). Pide las prendas al Apps Script
 * (`?action=catalogo`, SPEC §4) y arma la grilla con filtros y orden.
 * La lógica de filtros está en catalogo-logica.js.
 *
 * Mientras carga (#49) muestra tarjetas esqueleto en la grilla y los filtros
 * deshabilitados; "Cargando prendas…" queda solo para lector de pantalla y a
 * los 8 s se ve el aviso de demora. La llamada usa SisaEspera.pedir (#48):
 * a los 30 s se corta y aparece el error con Reintentar.
 *
 * Desde #50 el catálogo sale de catalogo-cache.js: si la visita ya lo tiene,
 * la grilla se dibuja al instante y se vuelve a dibujar (con los mismos
 * filtros) si el refresco trae otra cosa.
 */
(function () {
  'use strict';

  var L = window.SisaCatalogo;
  var prendas = [];
  // #90: `prendas.html?categoria=…` (menú del header) entra ya filtrado.
  var categoriaPedida = L.categoriaDeUrl(location.search);
  // #91: `prendas.html?q=…` (buscador del header) muestra solo lo que coincide.
  var B = window.SisaBuscador;
  var busqueda = B ? B.textoDeUrl(location.search) : '';
  var buscando = Boolean(B && B.alcanza(busqueda));

  var el = {
    form: document.getElementById('filtros'),
    caja: document.getElementById('filtros-caja'),
    alternar: document.getElementById('filtros-alternar'),
    activos: document.getElementById('filtros-activos'),
    categoria: document.getElementById('filtro-categoria'),
    talle: document.getElementById('filtro-talle'),
    orden: document.getElementById('filtro-orden'),
    resultados: document.getElementById('resultados'),
    grilla: document.getElementById('grilla'),
    estado: document.getElementById('estado'),
    titulo: document.getElementById('titulo'),
    busqueda: document.getElementById('busqueda')
  };

  function crear(tag, clase, texto) {
    var nodo = document.createElement(tag);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }

  function opcion(valor, texto) {
    var o = document.createElement('option');
    o.value = valor;
    o.textContent = texto;
    return o;
  }

  // Talles y orden no dependen del catálogo: se ven ya en el esqueleto (#49).
  function llenarFiltrosFijos() {
    L.TALLES.forEach(function (t) { el.talle.appendChild(opcion(t, t)); });
    L.ORDENES.forEach(function (o) { el.orden.appendChild(opcion(o.valor, o.texto)); });
  }

  // Se puede llamar otra vez con un catálogo refrescado (#50): no duplica y
  // conserva la categoría elegida si sigue estando.
  // La categoría del link (#90) espera a la respuesta del servidor si no está
  // en el catálogo guardado, que puede estar viejo (#50).
  function llenarCategorias(delServidor) {
    var elegida = el.categoria.value || categoriaPedida;
    Array.prototype.slice.call(el.categoria.options).forEach(function (o) {
      if (o.value !== '') o.remove();
    });
    L.categorias(prendas).forEach(function (c) { el.categoria.appendChild(opcion(c.valor, c.texto)); });
    el.categoria.value = elegida;
    if (el.categoria.value !== elegida) el.categoria.value = '';
    if (el.categoria.value === categoriaPedida || delServidor) categoriaPedida = '';
  }

  function filtrosActuales() {
    return { categoria: el.categoria.value, talle: el.talle.value, orden: el.orden.value };
  }

  function mostrarEstado(mensaje, accion, extra) {
    el.estado.replaceChildren();
    el.estado.hidden = false;
    el.estado.appendChild(crear('p', 'estado__texto', mensaje));
    if (extra) el.estado.appendChild(extra);
    if (accion) {
      var boton = crear('button', 'boton boton--secundario', accion.texto);
      boton.type = 'button';
      boton.addEventListener('click', accion.alHacer);
      el.estado.appendChild(boton);
    }
  }

  function ocultarEstado() {
    el.estado.hidden = true;
    el.estado.replaceChildren();
  }

  /* La dirección sigue a la categoría elegida (#90), para que volver o
     compartir el link mantenga el filtro. Solo cambia `categoria`; `q` (#91)
     queda como vino. */
  function actualizarUrl(categoria) {
    if (!window.history || !history.replaceState) return;
    var params = new URLSearchParams(location.search);
    if (categoria) params.set('categoria', categoria);
    else params.delete('categoria');
    var q = params.toString();
    var nueva = location.pathname + (q ? '?' + q : '') + location.hash;
    if (nueva !== location.pathname + location.search + location.hash) history.replaceState(history.state, '', nueva);
  }

  /* #91: sin resultados, las categorías como atajo y "Ver todas las prendas". */
  function atajos() {
    var nav = crear('nav', 'atajos');
    nav.setAttribute('aria-label', 'Categorías');
    var ul = crear('ul', 'atajos__lista');
    L.categorias(prendas).forEach(function (c) {
      var li = crear('li');
      var a = crear('a', 'atajos__link', c.texto);
      a.href = L.enlaceCategoria(c.valor);
      li.appendChild(a);
      ul.appendChild(li);
    });
    var li = crear('li');
    var todas = crear('a', 'atajos__link', 'Ver todas las prendas');
    todas.href = 'prendas.html';
    li.appendChild(todas);
    ul.appendChild(li);
    nav.appendChild(ul);
    return nav;
  }

  function render() {
    var filtros = filtrosActuales();
    // Mientras la categoría del link espera al servidor, la dirección la conserva.
    actualizarUrl(filtros.categoria || categoriaPedida);
    var base = buscando ? B.buscar(prendas, busqueda) : prendas;
    var lista = L.filtrarYOrdenar(base, filtros);
    if (buscando) lista = B.sinStockAlFinal(lista);
    mostrarFiltros(!buscando || base.length > 0);
    el.resultados.textContent = L.textoResultados(lista.length);
    el.activos.textContent = L.textoFiltrosActivos(filtros);
    el.grilla.replaceChildren.apply(el.grilla, lista.map(function (p) { return window.SisaTarjeta(p, 'h2'); }));

    if (lista.length > 0) {
      ocultarEstado();
    } else if (buscando && base.length === 0) {
      el.resultados.textContent = '';
      mostrarEstado(B.textoSinResultados(busqueda) + '.', null, prendas.length ? atajos() : null);
    } else if (L.hayFiltros(filtros)) {
      mostrarEstado('No hay prendas con estos filtros.', { texto: 'Limpiar filtros', alHacer: limpiar });
    } else {
      mostrarEstado('Todavía no hay prendas cargadas. Volvé a mirar en unos días.');
    }
  }

  /* #78 (D7): en celular los filtros se pliegan detrás de "Filtrar y ordenar";
     desde 768 px el botón no se ve y los filtros quedan siempre a la vista. */
  function abrirFiltros(abierto) {
    el.caja.setAttribute('data-abierto', String(abierto));
    el.alternar.setAttribute('aria-expanded', String(abierto));
  }

  function mostrarFiltros(si) {
    el.form.hidden = !si;
    el.alternar.hidden = !si;
  }

  function limpiar() {
    abrirFiltros(true);
    el.form.reset();
    render();
    el.categoria.focus();
  }

  var ESQUELETOS = 6;
  var TEXTO_DEMORA = 'Está tardando más de lo normal…';

  function linea(clase, ancho) {
    var p = crear('p', clase);
    var barra = crear('span', 'esqueleto esqueleto--texto');
    barra.style.width = ancho;
    p.appendChild(barra);
    return p;
  }

  /* Tarjeta esqueleto con las medidas de SisaTarjeta: foto 1:1 (visual-system.md)
     y las líneas de nombre, precio y talles. */
  function tarjetaEsqueleto() {
    var item = crear('li', 'card card--esqueleto');
    item.setAttribute('aria-hidden', 'true');
    item.appendChild(crear('span', 'esqueleto esqueleto--foto'));
    item.appendChild(linea('card__nombre', '75%'));
    item.appendChild(linea('card__precio', '40%'));
    item.appendChild(linea('card__talles', '55%'));
    return item;
  }

  function habilitarFiltros(si) {
    [el.categoria, el.talle, el.orden].forEach(function (s) { s.disabled = !si; });
  }

  function mostrarCargando(texto, visible) {
    el.resultados.textContent = texto;
    el.resultados.classList.toggle('visualmente-oculto', !visible);
  }

  function terminarCarga() {
    el.grilla.removeAttribute('aria-busy');
    el.resultados.classList.remove('visualmente-oculto');
  }

  function cargar() {
    var url = window.SISA_CONFIG && window.SISA_CONFIG.apiUrl;
    ocultarEstado();
    if (!url) console.warn('SISA: falta apiUrl en js/config.js');
    mostrarFiltros(true);
    habilitarFiltros(false);
    var esqueletos = [];
    for (var i = 0; i < ESQUELETOS; i++) esqueletos.push(tarjetaEsqueleto());
    el.grilla.replaceChildren.apply(el.grilla, esqueletos);
    el.grilla.setAttribute('aria-busy', 'true');
    mostrarCargando('Cargando prendas…', false);
    return window.SisaCatalogoCache.obtener({
      alDemorar: function () { mostrarCargando(TEXTO_DEMORA, true); },
      alDatos: function (datos, info) {
        prendas = datos;
        llenarCategorias(!(info && info.guardado));
        terminarCarga();
        habilitarFiltros(true);
        render();
      },
      // El servidor trajo lo mismo que lo guardado: si la categoría del link
      // seguía esperando, ya se sabe que no existe y sale de la dirección.
      alConfirmado: function () {
        if (!categoriaPedida) return;
        llenarCategorias(true);
        render();
      },
      alError: errorDeCarga
    });
  }

  function errorDeCarga() {
    terminarCarga();
    mostrarFiltros(false);
    el.grilla.replaceChildren();
    el.resultados.textContent = '';
    mostrarEstado('No pudimos cargar las prendas. Probá de nuevo en un rato.', {
      texto: 'Reintentar',
      alHacer: function () { cargar(); }
    });
  }

  if (buscando) {
    el.titulo.textContent = 'Resultados para ‘' + busqueda + '’';
    el.busqueda.hidden = false;
  }
  llenarFiltrosFijos();
  el.alternar.addEventListener('click', function () {
    var abierto = el.caja.getAttribute('data-abierto') !== 'true';
    abrirFiltros(abierto);
    if (abierto && !el.categoria.disabled) el.categoria.focus();
  });
  // Si la clienta cambia un filtro mientras la categoría del link espera al
  // servidor, manda lo que eligió: la pedida se olvida (revisión de #91).
  el.form.addEventListener('change', function () {
    categoriaPedida = '';
    render();
  });
  el.form.addEventListener('submit', function (e) { e.preventDefault(); });
  cargar();
})();
