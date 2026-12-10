/**
 * Formulario del Botón de arrepentimiento (issue #17, SPEC §4).
 *
 * Manda { pedido, nombre, email } a la acción `arrepentimiento` como
 * text/plain (sin consulta previa de CORS) y muestra en la misma pantalla el
 * código de la solicitud. Los datos de la clienta no van en la URL, no se
 * escriben en la consola y no se guardan en el navegador (SPEC §7.4).
 *
 * Mientras espera (#48) el botón muestra el spinner y "Enviando…"; a los 8 s
 * avisa que sigue en curso y a los 30 s corta con un error que deja reintentar
 * (el servidor no duplica: la misma solicitud devuelve el mismo código).
 */
(function () {
  'use strict';

  var A = window.SisaArrepentimiento;
  var W = window.SisaEspera;
  var form = document.getElementById('form-arrepentimiento');
  if (!form || !A) return;

  var boton = document.getElementById('arrepentimiento-enviar');
  var aviso = document.getElementById('arrepentimiento-aviso');
  var resultado = document.getElementById('arrepentimiento-resultado');
  var espera = document.getElementById('arrepentimiento-espera');
  var tocados = {};
  var enviando = false;
  var llamada = null;
  // Al tocar el botón, el campo pierde el foco antes del click: si su error
  // apareciera ahí, el botón se correría y el click no llegaría. El envío
  // muestra todos los errores igual.
  var tocandoBoton = false;
  boton.addEventListener('pointerdown', function () { tocandoBoton = true; });
  document.addEventListener('pointerup', function () { setTimeout(function () { tocandoBoton = false; }, 0); });

  function entrada(campo) {
    return document.getElementById('arr-' + campo);
  }

  function leerDatos() {
    var datos = {};
    A.CAMPOS.forEach(function (c) { datos[c] = entrada(c).value; });
    return datos;
  }

  function mostrarError(campo, mensaje) {
    var input = entrada(campo);
    var error = document.getElementById('arr-' + campo + '-error');
    var descripcion = (input.getAttribute('aria-describedby') || '').split(' ').filter(function (id) {
      return id && id !== error.id;
    });
    if (mensaje) {
      error.textContent = mensaje;
      error.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      descripcion.push(error.id);
    } else {
      error.textContent = '';
      error.hidden = true;
      input.removeAttribute('aria-invalid');
    }
    if (descripcion.length) input.setAttribute('aria-describedby', descripcion.join(' '));
    else input.removeAttribute('aria-describedby');
  }

  function revisar() {
    var r = A.validar(leerDatos());
    A.CAMPOS.forEach(function (c) { mostrarError(c, tocados[c] ? r.errores[c] || '' : ''); });
    return r;
  }

  A.CAMPOS.forEach(function (c) {
    var input = entrada(c);
    input.addEventListener('blur', function () {
      if (input.value.trim()) tocados[c] = true;
      if (!tocandoBoton) revisar();
    });
    input.addEventListener('input', function () {
      if (tocados[c]) revisar();
    });
  });

  function mostrarAviso(texto) {
    aviso.textContent = texto;
    aviso.hidden = !texto;
  }

  function terminar() {
    if (llamada) llamada.cancelar();
    llamada = null;
    enviando = false;
    espera.textContent = '';
    W.listo(boton, 'Pedir el arrepentimiento');
  }

  function fallo(codigo) {
    terminar();
    mostrarAviso(A.mensajeError(typeof codigo === 'string' ? codigo : ''));
    aviso.focus();
  }

  function exito(codigo, repetida) {
    terminar();
    form.reset();
    form.hidden = true;
    document.getElementById('arrepentimiento-codigo').textContent = codigo;
    document.getElementById('arrepentimiento-repetida').hidden = !repetida;
    resultado.hidden = false;
    var titulo = document.getElementById('arrepentimiento-resultado-titulo');
    titulo.focus();
  }

  // Si la página vuelve con "atrás" desde la caché mientras enviaba, el botón se suelta.
  window.addEventListener('pageshow', function (e) {
    if (e.persisted && enviando) terminar();
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (enviando) return;
    A.CAMPOS.forEach(function (c) { tocados[c] = true; });
    var r = revisar();
    if (r.primero) {
      entrada(r.primero).focus();
      return;
    }
    var url = window.SISA_CONFIG && window.SISA_CONFIG.apiUrl;
    mostrarAviso('');
    enviando = true;
    W.cargando(boton, 'Enviando…');
    if (!url) {
      console.warn('SISA: falta apiUrl en js/config.js');
      fallo('');
      return;
    }
    var esta = W.pedir(url + '?action=arrepentimiento', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(A.armarSolicitud(leerDatos()))
    }, {
      alDemorar: function () {
        if (enviando) espera.textContent = 'Seguimos enviando tu solicitud. No cierres esta página.';
      }
    });
    llamada = esta;
    esta.promesa
      .then(function (datos) {
        if (llamada !== esta) return;
        if (datos && datos.ok && A.codigoValido(datos.codigo)) {
          exito(datos.codigo, datos.repetida === true);
          return;
        }
        fallo(datos && !datos.ok ? datos.error : '');
      })
      .catch(function (e) {
        if (llamada !== esta) return;
        fallo(e && e.corte ? 'demora' : '');
      });
  });

  // #59: el mail de confirmación abre esta página con ?pedido=ABC234 (no es un
  // dato personal). Se carga en el campo y se saca de la URL.
  try {
    var pedidoUrl = A.normalizarPedido(new URLSearchParams(window.location.search).get('pedido') || '');
    if (pedidoUrl && !entrada('pedido').value) entrada('pedido').value = pedidoUrl;
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  } catch (e) { /* no es grave: la clienta lo escribe */ }
})();
