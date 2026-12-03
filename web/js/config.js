/**
 * Configuración del sitio para probarlo en local (python3 -m http.server -d web).
 *
 * Al publicar, scripts/armar-sitio.js reescribe este archivo con los datos de
 * ambientes.json: producción en la raíz y pruebas en /pruebas/ (#18).
 *
 * - apiUrl: la URL /exec del Web App de Apps Script del ambiente. No es un
 *   secreto: el navegador la usa igual.
 * - ambiente: 'pruebas' o 'produccion'. Todo lo que no sea 'produccion' se
 *   muestra como pruebas (js/ambiente.js).
 */
window.SISA_CONFIG = {
  apiUrl: '',
  ambiente: 'pruebas'
};
