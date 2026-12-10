/**
 * Datos de contacto públicos de la tienda y enlaces del pie (#16).
 * Sin DOM, para poder testearlo con node:test.
 *
 * El WhatsApp es el de `config` > `whatsapp` (SPEC §3). Si cambia, se cambia
 * acá y en los links de cambios.html y arrepentimiento.html (un test lo verifica).
 */
(function (raiz) {
  'use strict';

  var WHATSAPP = '11 6424 4895';
  var INSTAGRAM = 'sisa.tienda';

  /** "11 6424 4895" -> "https://wa.me/5491164244895", con texto opcional. */
  function enlaceWhatsapp(numero, texto) {
    var digitos = String(numero).replace(/\D/g, '');
    var url = 'https://wa.me/549' + digitos;
    return texto ? url + '?text=' + encodeURIComponent(texto) : url;
  }

  function enlaceInstagram(usuario) {
    return 'https://www.instagram.com/' + usuario + '/';
  }

  /** Columnas del pie, en orden. `href` relativo al sitio o absoluto. */
  var PIE = [
    {
      titulo: 'Comprá',
      enlaces: [
        { texto: 'Prendas', href: 'prendas.html' },
        { texto: 'Envíos', href: 'envios.html' },
        { texto: 'Cambios y devoluciones', href: 'cambios.html' },
        { texto: 'Botón de arrepentimiento', href: 'arrepentimiento.html' }
      ]
    },
    {
      titulo: 'SISA',
      enlaces: [
        { texto: 'Nosotras', href: 'nosotras.html' },
        { texto: 'Privacidad', href: 'privacidad.html' },
        { texto: 'WhatsApp ' + WHATSAPP, href: enlaceWhatsapp(WHATSAPP), externo: true },
        { texto: 'Instagram @' + INSTAGRAM, href: enlaceInstagram(INSTAGRAM), externo: true }
      ]
    }
  ];

  var MEDIOS_DE_PAGO = 'Pagás con Mercado Pago: dinero en cuenta, transferencia, débito o crédito.';
  // #61: aviso de Google Analytics (Ley 25.326: informar), con link a Privacidad.
  var AVISO_ANALITICA = 'Usamos Google Analytics para medir visitas.';

  var api = {
    WHATSAPP: WHATSAPP,
    INSTAGRAM: INSTAGRAM,
    PIE: PIE,
    MEDIOS_DE_PAGO: MEDIOS_DE_PAGO,
    AVISO_ANALITICA: AVISO_ANALITICA,
    enlaceWhatsapp: enlaceWhatsapp,
    enlaceInstagram: enlaceInstagram
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    raiz.SisaContacto = api;
  }
})(this);
