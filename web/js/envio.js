/**
 * Envío en el carrito (issue #10): campo "Código postal" con "Calcular" y las
 * opciones con su precio como radios. Diseño: prompt 04-carrito de Figma Make.
 *
 * Los precios salen de la acción `envio` del Apps Script (SPEC §4) cada vez
 * que se calcula; el navegador guarda en sessionStorage solo { cp, opcion }
 * (envio-logica.js). Es informativo: el servidor recalcula el envío al crear
 * el pedido (SPEC §7.1). El código postal no se escribe en la consola (SPEC §7.4).
 *
 * Uso (carrito.js, checkout.js): var s = SisaEnvioSeccion.crear({ alCambiar: fn, sinTitulo });
 * s.nodo va en el panel; s.elegida() devuelve la opción elegida o null;
 * s.restaurar() recalcula el CP guardado al abrir el panel; s.cp() devuelve
 * el CP calculado. `alMostrarOpciones(grupo)` (opcional) se llama cuando las
 * opciones aparecen después de tocar Calcular (no al restaurar), para que el
 * carrito las deje a la vista (#73). s.marcarFalta(enfocar) marca lo que
 * falta para elegir el envío (#99): el grupo de opciones si están a la vista,
 * o el código postal si todavía no se calculó.
 *
 * Mientras calcula (#48), "Calcular" muestra el spinner y "Calculando…"; a
 * los 6 s avisa que sigue en curso y a los 30 s corta con un error que deja
 * volver a calcular.
 *
 * Necesita config.js, catalogo-logica.js, envio-logica.js y espera.js antes que este.
 */
(function () {
  'use strict';

  var E = window.SisaEnvio;
  var W = window.SisaEspera;
  var AVISO_ENVIO_MS = 6000;
  var formatearPrecio = window.SisaCatalogo.formatearPrecio;

  function crear(tag, clase, texto) {
    var nodo = document.createElement(tag);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }

  function leerGuardado() {
    try {
      return E.leer(window.sessionStorage.getItem(E.CLAVE) || 'null');
    } catch (e) {
      return null;
    }
  }

  function guardar(eleccion) {
    try {
      window.sessionStorage.setItem(E.CLAVE, E.serializar(eleccion));
    } catch (e) {
      // Sin almacenamiento la elección vale mientras el panel está abierto.
    }
  }

  function borrarGuardado() {
    try {
      window.sessionStorage.removeItem(E.CLAVE);
    } catch (e) {
      // Nada que borrar.
    }
  }

  function crearSeccion(ajustes) {
    var alCambiar = (ajustes && ajustes.alCambiar) || function () {};
    var alMostrarOpciones = (ajustes && ajustes.alMostrarOpciones) || function () {};
    var opciones = [];
    var cpCalculado = null;
    var elegidaId = null;
    var pedidoEnCurso = 0;
    var llamada = null;

    var seccion = crear('section', 'envio');
    seccion.setAttribute('aria-labelledby', 'envio-titulo');
    var titulo = crear('h3', 'envio__titulo', 'Envío');
    titulo.id = 'envio-titulo';

    var form = crear('form', 'envio__form');
    form.noValidate = true;
    var campo = crear('div', 'campo');
    var label = crear('label', '', 'Código postal');
    label.htmlFor = 'envio-cp';
    var fila = crear('div', 'envio__fila');
    var input = crear('input', 'campo__entrada');
    input.id = 'envio-cp';
    input.name = 'cp';
    input.type = 'text';
    input.autocomplete = 'postal-code';
    input.maxLength = 8;
    input.spellcheck = false;
    var calcular = crear('button', 'boton boton--secundario', 'Calcular');
    calcular.type = 'submit';
    fila.appendChild(input);
    fila.appendChild(calcular);
    var error = crear('p', 'campo__error');
    error.id = 'envio-cp-error';
    error.hidden = true;
    campo.appendChild(label);
    campo.appendChild(fila);
    campo.appendChild(error);
    form.appendChild(campo);

    var estado = crear('p', 'envio__estado');
    estado.setAttribute('role', 'status');
    estado.setAttribute('aria-live', 'polite');

    var grupo = crear('fieldset', 'envio__opciones');
    grupo.id = 'envio-opciones';
    grupo.hidden = true;
    // Error del grupo (#99): va debajo de la leyenda, sobre las opciones.
    var errorGrupo = crear('p', 'campo__error envio__error');
    errorGrupo.id = 'envio-opciones-error';
    errorGrupo.hidden = true;

    // En el checkout el paso ya tiene su título ("2 Envío").
    if (ajustes && ajustes.sinTitulo) seccion.removeAttribute('aria-labelledby');
    else seccion.appendChild(titulo);
    seccion.appendChild(form);
    seccion.appendChild(estado);
    seccion.appendChild(grupo);

    function mostrarError(texto) {
      error.textContent = texto;
      error.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', error.id);
    }

    function limpiarError() {
      error.textContent = '';
      error.hidden = true;
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    }

    function marcarGrupo(texto) {
      errorGrupo.textContent = texto;
      errorGrupo.hidden = false;
      grupo.classList.add('envio__opciones--error');
      grupo.setAttribute('aria-describedby', errorGrupo.id);
    }

    function limpiarGrupo() {
      errorGrupo.textContent = '';
      errorGrupo.hidden = true;
      grupo.classList.remove('envio__opciones--error');
      grupo.removeAttribute('aria-describedby');
    }

    function limpiarOpciones() {
      limpiarGrupo();
      opciones = [];
      cpCalculado = null;
      grupo.replaceChildren();
      grupo.hidden = true;
      if (elegidaId !== null) {
        elegidaId = null;
        alCambiar(null);
      }
    }

    function dibujarOpciones() {
      var leyenda = crear('legend', 'envio__leyenda', 'Elegí cómo recibir tu pedido');
      grupo.replaceChildren(leyenda, errorGrupo);
      opciones.forEach(function (o) {
        var t = E.textos(o, formatearPrecio);
        var item = crear('label', 'opcion');
        var radio = crear('input', 'opcion__radio');
        radio.type = 'radio';
        radio.name = 'envio-opcion';
        radio.value = o.id;
        radio.checked = o.id === elegidaId;
        var cuerpo = crear('span', 'opcion__texto');
        var arriba = crear('span', 'opcion__fila');
        arriba.appendChild(crear('span', 'opcion__nombre', t.nombre));
        arriba.appendChild(crear('span', 'opcion__precio', t.precio));
        cuerpo.appendChild(arriba);
        if (t.detalle) cuerpo.appendChild(crear('span', 'opcion__detalle', t.detalle));
        item.appendChild(radio);
        item.appendChild(cuerpo);
        grupo.appendChild(item);
      });
      grupo.hidden = false;
    }

    /**
     * Pide las opciones del CP. `preferida` es la opción a dejar elegida si sigue
     * estando; `desdeBoton` si la pidió la clienta con Calcular.
     */
    function consultar(cp, preferida, desdeBoton) {
      var url = window.SISA_CONFIG && window.SISA_CONFIG.apiUrl;
      var numero = ++pedidoEnCurso;
      if (llamada) llamada.cancelar();
      llamada = null;
      limpiarError();
      W.cargando(calcular, 'Calculando…');
      estado.textContent = 'Calculando el envío…';
      var fallo = function (texto) {
        if (numero !== pedidoEnCurso) return;
        llamada = null;
        W.listo(calcular, 'Calcular');
        estado.textContent = '';
        limpiarOpciones();
        // Un CP que no se pudo calcular no queda guardado (otro CP borra la opción).
        borrarGuardado();
        mostrarError(texto);
      };
      if (!url) {
        console.warn('SISA: falta apiUrl en js/config.js');
        return Promise.resolve(fallo('No pudimos calcular el envío. Probá de nuevo en un rato.'));
      }
      llamada = W.pedir(url + '?action=envio&cp=' + encodeURIComponent(cp), {}, {
        aviso: AVISO_ENVIO_MS,
        alDemorar: function () {
          if (numero === pedidoEnCurso) estado.textContent = 'Sigue calculando el envío, puede tardar unos segundos más.';
        }
      });
      return llamada.promesa
        .then(function (datos) {
          if (numero !== pedidoEnCurso) return;
          llamada = null;
          if (datos && datos.ok === false && datos.error === 'cp_invalido') return fallo(E.ERROR_CP);
          var validas = datos && datos.ok ? E.opcionesValidas(datos.opciones) : [];
          if (!validas.length) throw new Error('respuesta');
          W.listo(calcular, 'Calcular');
          opciones = validas;
          cpCalculado = cp;
          var anterior = elegidaId;
          elegidaId = E.buscar(opciones, preferida) ? preferida : null;
          guardar({ cp: cp, opcion: elegidaId });
          dibujarOpciones();
          estado.textContent = opciones.length === 1
            ? 'Hay 1 opción de envío para ' + cp + '.'
            : 'Hay ' + opciones.length + ' opciones de envío para ' + cp + '.';
          // El precio puede haber cambiado aunque la opción sea la misma.
          if (elegidaId !== null || anterior !== null) alCambiar(elegida());
          if (desdeBoton) alMostrarOpciones(grupo);
        })
        .catch(function (e) {
          fallo(e && e.corte
            ? 'El cálculo del envío tardó demasiado. Tocá Calcular para probar de nuevo.'
            : 'No pudimos calcular el envío. Probá de nuevo en un rato.');
        });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      // Un segundo toque mientras calcula no manda otra consulta.
      if (llamada) return;
      var cp = E.normalizarCp(input.value);
      if (!cp) {
        pedidoEnCurso++;
        estado.textContent = '';
        limpiarOpciones();
        borrarGuardado();
        mostrarError(E.ERROR_CP);
        input.focus();
        return;
      }
      input.value = cp;
      consultar(cp, cp === cpCalculado ? elegidaId : null, true);
    });

    grupo.addEventListener('change', function (e) {
      if (!e.target.matches('input[type="radio"]')) return;
      elegidaId = e.target.value;
      limpiarGrupo();
      guardar({ cp: cpCalculado, opcion: elegidaId });
      alCambiar(elegida());
    });

    function elegida() {
      return elegidaId ? E.buscar(opciones, elegidaId) : null;
    }

    /** Al abrir el panel: vuelve a pedir los precios del CP guardado. */
    function restaurar() {
      var guardado = leerGuardado();
      if (!guardado) return Promise.resolve();
      input.value = guardado.cp;
      return consultar(guardado.cp, guardado.opcion);
    }

    /** CP con el que se calcularon las opciones (null si no hay). */
    function cp() {
      return cpCalculado;
    }

    /**
     * Al querer pagar sin envío elegido (#99): si hay opciones a la vista,
     * marca el grupo y, con `enfocar`, lleva el foco a la primera opción; si
     * no, el error va al código postal.
     */
    function marcarFalta(enfocar) {
      if (elegida()) return;
      var f = E.faltaEnvio({
        hayOpciones: opciones.length > 0 && !grupo.hidden,
        cpEscrito: input.value,
        calculando: Boolean(llamada),
        conError: !error.hidden
      });
      if (f.donde === 'opciones') {
        marcarGrupo(f.texto);
        if (enfocar) {
          var primera = grupo.querySelector('input[type="radio"]');
          if (primera) primera.focus();
        }
        return;
      }
      if (f.texto) mostrarError(f.texto);
      if (enfocar) input.focus();
    }

    return { nodo: seccion, elegida: elegida, restaurar: restaurar, cp: cp, marcarFalta: marcarFalta };
  }

  window.SisaEnvioSeccion = { crear: crearSeccion };
})();
