/**
 * Datos de contacto públicos de la tienda y contenido del pie (#16, #88, #89).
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

  // #88: lo que todavía no dieron las dueñas queda en null y el pie omite esa
  // línea (no se inventa). Cuando lo den, se completa acá.
  var EMAIL = null;      // email público de atención
  var HORARIO = null;    // horario de atención por WhatsApp
  var ZONA = 'Villa del Parque, CABA';

  // Lugar previsto para los datos legales de #79: mientras sean null no se muestran.
  var LEGAL = {
    cuit: null,          // "CUIT 27-…" de la titular
    dataFiscal: null,    // { href, imagen } del QR de Data Fiscal (ARCA)
    terminos: null       // href de la página de términos y condiciones
  };

  // Ventanilla Federal Única de Reclamos (Res. 274/2021; opcional desde la Disp. 890/2025, se pone igual).
  var DEFENSA_CONSUMIDOR = 'https://www.argentina.gob.ar/produccion/defensadelconsumidor/formulario';

  /** Franja de beneficios arriba del pie (#88). */
  var BENEFICIOS = [
    { titulo: 'Envíos', texto: 'Retiro sin cargo en Villa del Parque, moto en CABA y GBA, Correo Argentino al resto del país.' },
    { titulo: 'Pagás con Mercado Pago', texto: 'Dinero en cuenta, transferencia, débito o crédito.' },
    { titulo: 'Cambios en 5 días', texto: 'Desde que recibís la prenda, sin uso y con su etiqueta.' }
  ];

  /** Columnas del pie, en orden. `href` relativo al sitio o absoluto. */
  var PIE = [
    {
      titulo: 'Comprá',
      enlaces: [
        { texto: 'Prendas', href: 'prendas.html' }
      ]
    },
    {
      titulo: 'Ayuda',
      enlaces: [
        { texto: 'Cómo comprar', href: 'como-comprar.html' },
        { texto: 'Preguntas frecuentes', href: 'preguntas-frecuentes.html' },
        { texto: 'Envíos', href: 'envios.html' },
        { texto: 'Cambios y devoluciones', href: 'cambios.html' },
        { texto: 'Botón de arrepentimiento', href: 'arrepentimiento.html' },
        { texto: 'Privacidad', href: 'privacidad.html' }
      ]
    },
    {
      titulo: 'SISA',
      enlaces: [
        { texto: 'Nosotras', href: 'nosotras.html' },
        { texto: 'Contacto', href: 'contacto.html' }
      ]
    }
  ];

  /**
   * Columna Contacto: WhatsApp, email y horario (si están), zona e Instagram.
   * `icono` lo dibuja pie.js; las líneas sin `href` son texto.
   */
  function lineasContacto() {
    var lineas = [{ texto: 'WhatsApp ' + WHATSAPP, href: enlaceWhatsapp(WHATSAPP), externo: true, icono: 'whatsapp' }];
    if (EMAIL) lineas.push({ texto: EMAIL, href: 'mailto:' + EMAIL });
    if (HORARIO) lineas.push({ texto: HORARIO });
    lineas.push({ texto: ZONA });
    lineas.push({ texto: 'Instagram @' + INSTAGRAM, href: enlaceInstagram(INSTAGRAM), externo: true, icono: 'instagram' });
    return lineas;
  }

  /** Logos de lo que se acepta (#88), en web/img/pagos/. Solo medios que existen (SPEC §5). */
  var LOGOS = [
    { archivo: 'img/pagos/mercadopago.svg', alt: 'Mercado Pago' },
    { archivo: 'img/pagos/visa.svg', alt: 'Visa' },
    { archivo: 'img/pagos/mastercard.svg', alt: 'Mastercard' },
    { archivo: 'img/pagos/amex.svg', alt: 'American Express' },
    { archivo: 'img/pagos/correo-argentino.svg', alt: 'Correo Argentino', ancho: 72 }
  ];

  /** Líneas legales que ya tienen dato, en orden. */
  function lineasLegales(legal) {
    var l = legal || LEGAL;
    var lineas = [];
    if (l.cuit) lineas.push({ texto: l.cuit });
    if (l.terminos) lineas.push({ texto: 'Términos y condiciones', href: l.terminos });
    return lineas;
  }

  /** Texto del botón flotante y el mensaje que abre en WhatsApp. */
  var WHATSAPP_FLOTANTE = {
    nombre: 'Escribinos por WhatsApp',
    texto: 'Hola, tengo una consulta.'
  };

  var MEDIOS_DE_PAGO = 'Pagás con Mercado Pago: dinero en cuenta, transferencia, débito o crédito.';
  // #61: aviso de Google Analytics (Ley 25.326: informar), con link a Privacidad.
  var AVISO_ANALITICA = 'Usamos Google Analytics para medir visitas.';

  var api = {
    WHATSAPP: WHATSAPP,
    INSTAGRAM: INSTAGRAM,
    EMAIL: EMAIL,
    HORARIO: HORARIO,
    ZONA: ZONA,
    LEGAL: LEGAL,
    DEFENSA_CONSUMIDOR: DEFENSA_CONSUMIDOR,
    BENEFICIOS: BENEFICIOS,
    PIE: PIE,
    LOGOS: LOGOS,
    WHATSAPP_FLOTANTE: WHATSAPP_FLOTANTE,
    lineasContacto: lineasContacto,
    lineasLegales: lineasLegales,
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
