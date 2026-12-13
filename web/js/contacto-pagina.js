/**
 * Página de Contacto (#89): suma el email y el horario de atención cuando las
 * dueñas los den (hoy son null en contacto.js y no se muestra nada, SPEC §9).
 * WhatsApp, Instagram y la zona de retiro ya están en el HTML.
 */
(function () {
  'use strict';

  var C = window.SisaContacto;
  var lista = document.querySelector('.contacto');
  if (!C || !lista) return;

  function item(titulo, texto, href) {
    var li = document.createElement('li');
    li.className = 'contacto__item';
    var h = document.createElement('h2');
    h.className = 'contacto__titulo';
    h.textContent = titulo;
    var p = document.createElement('p');
    if (href) {
      var a = document.createElement('a');
      a.href = href;
      a.textContent = texto;
      p.appendChild(a);
    } else {
      p.textContent = texto;
    }
    li.appendChild(h);
    li.appendChild(p);
    return li;
  }

  // El horario va después de WhatsApp (es el de atención por WhatsApp) y el email después.
  var whatsapp = lista.firstElementChild;
  if (C.EMAIL) whatsapp.insertAdjacentElement('afterend', item('Email', C.EMAIL, 'mailto:' + C.EMAIL));
  if (C.HORARIO) whatsapp.insertAdjacentElement('afterend', item('Horario de atención', C.HORARIO));
})();
