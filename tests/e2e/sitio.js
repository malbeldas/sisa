// Sirve web/ en un origen falso y responde la API del Apps Script con datos
// de prueba. Nada sale a la red (las fuentes de Google se cortan).
const fs = require('node:fs');
const path = require('node:path');

const ORIGEN = 'https://sisa.test/';
const API = 'https://api.test/exec';
const WEB = path.join(__dirname, '..', '..', 'web');

const TIPOS = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
// PNG de 1×1, para las fotos de prueba.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');

// `ambiente`: 'produccion' por defecto; 'pruebas' muestra la franja y cambia las claves (#18).
async function prepararSitio(page, respuestaApi, ambiente = 'produccion') {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.href.startsWith(ORIGEN)) {
      // Como en GitHub Pages (scripts/armar-sitio.js), /pruebas/ es una copia de web/ con su config.
      const enPruebas = url.pathname.startsWith('/pruebas/');
      let ruta = enPruebas ? url.pathname.slice('/pruebas'.length) : url.pathname;
      if (ruta.endsWith('/')) ruta += 'index.html';
      if (ruta === '/js/config.js') {
        const amb = enPruebas ? 'pruebas' : ambiente;
        return route.fulfill({ contentType: 'text/javascript', body: `window.SISA_CONFIG = { apiUrl: '${API}', ambiente: '${amb}' };` });
      }
      const archivo = path.join(WEB, path.normalize(ruta));
      if (!archivo.startsWith(WEB) || !fs.existsSync(archivo) || fs.statSync(archivo).isDirectory()) {
        // GitHub Pages responde cualquier dirección que no existe con el 404.html de la raíz (#71).
        if (route.request().resourceType() === 'document') {
          return route.fulfill({ status: 404, contentType: 'text/html', body: fs.readFileSync(path.join(WEB, '404.html')) });
        }
        return route.fulfill({ status: 404 });
      }
      return route.fulfill({ contentType: TIPOS[path.extname(archivo)] || 'application/octet-stream', body: fs.readFileSync(archivo) });
    }
    if (url.href.startsWith(API)) {
      const r = typeof respuestaApi === 'function' ? respuestaApi(url) : respuestaApi;
      if (r === 'falla') return route.abort();
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(r) });
    }
    if (url.hostname === 'img.test') return route.fulfill({ contentType: 'image/png', body: PNG });
    return route.abort();
  });
}

// Prenda de un solo color (Negro): ids de variante `${id}-${talle}`.
const prenda = (id, nombre, categoria, precio, talles, extra = {}) => ({
  id, nombre, categoria, descripcion: '', precio,
  fotos: [`https://img.test/${id}.png`],
  ...extra,
  colores: ['Negro'],
  talles: Object.entries(talles).map(([talle, stock]) => ({ id: `${id}-${talle}`, color: 'Negro', talle, stock })),
});

// Prenda de varios colores (#28): `stock` = { color: { talle: stock } }; ids `${id}-${color}-${talle}`.
const prendaColores = (id, nombre, categoria, precio, stock) => ({
  id, nombre, categoria, descripcion: '', precio,
  fotos: [`https://img.test/${id}.png`],
  colores: Object.keys(stock),
  talles: Object.entries(stock).flatMap(([color, porTalle]) =>
    Object.entries(porTalle).map(([talle, n]) => ({ id: `${id}-${color}-${talle}`, color, talle, stock: n }))),
});

// Datos de prueba, no son prendas reales.
const CATALOGO = {
  ok: true,
  prendas: [
    prenda('P1', 'Remera de lino', 'remeras', 25000, { S: 2, M: 1, L: 0 }, {
      descripcion: 'Lino liviano, calce recto.\nS: busto 92 cm, largo 64 cm\nM: busto 98 cm, largo 66 cm',
      fotos: ['https://img.test/P1.png', 'https://img.test/P1-2.png'],
    }),
    prenda('P2', 'Pantalón recto', 'pantalones', 41000, { M: 1, L: 3 }),
    prenda('P3', 'Camisa amplia', 'camisas', 38000, { S: 0, M: 0, L: 0 }),
    prenda('P4', 'Musculosa básica', 'remeras', 18000, { S: 1 }),
    prenda('P5', 'Falda midi', 'faldas', 33000, { M: 2 }),
  ],
};

// #28: una remera en tres colores; el rojo no tiene stock en ningún talle.
const CON_COLORES = prendaColores('P6', 'Remera rayada', 'remeras', 27000, {
  Negro: { S: 2, M: 0 },
  Blanco: { M: 1, L: 3 },
  Rojo: { S: 0, M: 0, L: 0 },
});

module.exports = { ORIGEN, CATALOGO, CON_COLORES, prepararSitio };
