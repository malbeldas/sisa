/**
 * Formulario del Botón de arrepentimiento (issue #17, SPEC §4).
 *
 * Manda { pedido, nombre, email } a la acción `arrepentimiento` como
 * text/plain (sin consulta previa de CORS) y muestra en la misma pantalla el
 * código de la solicitud. Los datos de la clienta no van en la URL, no se
 * escriben en la consola y no se guardan en el navegador (SPEC §7.4).
 */
(function () {
  'use strict';

  var A = window.SisaArrepentimiento;
  var form = document.getElementById('form-arrepentimiento');
  if (!form || !A) return;

  var boton = document.getElementById('arrepentimiento-enviar');
  var aviso = document.getElementById('arrepentimiento-aviso');
  var resultado = document.getElementById('arrepentimiento-resultado');
  var tocados = {};
  var enviando = false;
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
    enviando = false;
    boton.textContent = 'Pedir el arrepentimiento';
    boton.removeAttribute('aria-disabled');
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
    boton.textContent = 'Enviando…';
    boton.setAttribute('aria-disabled', 'true');
    if (!url) {
      console.warn('SISA: falta apiUrl en js/config.js');
      fallo('');
      return;
    }
    fetch(url + '?action=arrepentimiento', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(A.armarSolicitud(leerDatos()))
    })
      .then(function (resp) { return resp.json(); })
      .then(function (datos) {
        if (datos && datos.ok && A.codigoValido(datos.codigo)) {
          exito(datos.codigo, datos.repetida === true);
          return;
        }
        fallo(datos && !datos.ok ? datos.error : '');
      })
      .catch(function () { fallo(''); });
  });
})();
