// Issue #89: páginas de ayuda (Cómo comprar, Preguntas frecuentes, Contacto).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const C = require('../../web/js/contacto.js');
const { PAGINAS_PUBLICAS } = require('../../scripts/armar-sitio.js');

const WEB = path.join(__dirname, '..', '..', 'web');
const leer = (f) => fs.readFileSync(path.join(WEB, f), 'utf8');
const AYUDA = ['como-comprar.html', 'preguntas-frecuentes.html', 'contacto.html'];
const sinEtiquetas = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('el pie enlaza Cómo comprar y Preguntas frecuentes en Ayuda y Contacto en SISA', () => {
  const [, ayuda, sisa] = C.PIE;
  assert.deepEqual(ayuda.enlaces.slice(0, 2).map((e) => e.href), ['como-comprar.html', 'preguntas-frecuentes.html']);
  assert.deepEqual(sisa.enlaces.map((e) => e.href), ['nosotras.html', 'contacto.html']);
});

test('las tres páginas están en el sitemap', () => {
  for (const f of AYUDA) assert.ok(PAGINAS_PUBLICAS.includes(f), f);
});

test('la portada enlaza a Cómo comprar', () => {
  assert.match(leer('index.html'), /<a href="como-comprar\.html">/);
});

for (const f of AYUDA) {
  test(`${f}: título, descripción y ningún "envío a confirmar"`, () => {
    const html = leer(f);
    assert.match(html, /<title>[^<]+ \| SISA<\/title>/);
    assert.match(html, /<meta name="description" content="[^"]{30,}">/);
    assert.equal((html.match(/<h1/g) || []).length, 1);
    assert.doesNotMatch(sinEtiquetas(html), /a confirmar/i);
    // Sin formulario: no se guardan datos de clientas (SPEC §7.4). El del
    // header es el buscador (#91), que no guarda nada.
    assert.doesNotMatch(html.slice(html.indexOf('</header>')), /<form|<input|<textarea/);
    // Sin datos que las dueñas no dieron.
    assert.doesNotMatch(html, /mailto:|CUIT|horario de atención/i);
  });
}

test('Cómo comprar: 7 pasos en orden, de la prenda a la entrega', () => {
  const html = leer('como-comprar.html');
  const pasos = [...html.matchAll(/<h2 class="pasos__titulo">([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(pasos, [
    'Elegí la prenda, el color y el talle', 'Revisá tu carrito', 'Calculá el envío con tu código postal',
    'Completá tus datos', 'Pagá con Mercado Pago', 'Recibí la confirmación', 'Coordinamos la entrega']);
  assert.match(html, /<ol class="pasos">/);
});

test('Preguntas frecuentes: cada pregunta en un <details> con su <summary>, agrupadas por tema', () => {
  const html = leer('preguntas-frecuentes.html');
  const details = (html.match(/<details class="pregunta">/g) || []).length;
  assert.equal((html.match(/<summary class="pregunta__titulo">/g) || []).length, details);
  assert.ok(details >= 15, `hay ${details}`);
  const temas = [...html.matchAll(/<h2 id="faq-[a-z]+">([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(temas, ['Pagos', 'Envíos', 'Talles', 'Cambios y arrepentimiento', 'Tu pedido']);
});

// Cada respuesta coincide con la SPEC (§3, §4, §5) y con envios.html y cambios.html.
test('las respuestas usan los mismos plazos y condiciones que la SPEC y las páginas de políticas', () => {
  const faq = sinEtiquetas(leer('preguntas-frecuentes.html'));
  const envios = sinEtiquetas(leer('envios.html'));
  const cambios = sinEtiquetas(leer('cambios.html'));
  const arrep = sinEtiquetas(leer('arrepentimiento.html'));
  for (const t of ['24/48 h hábiles, de lunes a viernes', 'dinero en cuenta, transferencia, débito o crédito', 'se paga aparte']) {
    assert.ok(faq.includes(t), `FAQ: ${t}`);
    assert.ok(envios.includes(t), `envios.html: ${t}`);
  }
  for (const t of ['5 días', 'sin uso, con su etiqueta y en su bolsa SISA', 'a cargo']) {
    assert.ok(faq.includes(t), `FAQ: ${t}`);
    assert.ok(cambios.includes(t), `cambios.html: ${t}`);
  }
  assert.ok(faq.includes('10 días corridos desde que recibís la prenda') && arrep.includes('10 días corridos desde que recibís la prenda'));
  // §5: sin efectivo, sin cuentas, sin cuotas ni envío gratis.
  assert.match(faq, /¿Puedo pagar en efectivo\? No/);
  assert.match(faq, /¿Tengo que crear una cuenta en SISA\? No/);
  assert.doesNotMatch(faq, /cuotas|envío gratis/i);
  // §7.2: el stock se reserva recién con el pago.
  assert.match(faq, /reservada para vos recién cuando Mercado Pago aprueba el pago/);
});

test('Contacto: WhatsApp e Instagram de contacto.js y la zona de retiro', () => {
  const html = leer('contacto.html');
  assert.ok(html.includes(`href="${C.enlaceWhatsapp(C.WHATSAPP, C.WHATSAPP_FLOTANTE.texto)}"`));
  assert.ok(html.includes(`>${C.WHATSAPP}</a>`));
  assert.ok(html.includes(`href="${C.enlaceInstagram(C.INSTAGRAM)}"`));
  assert.ok(html.includes('Villa del Parque, CABA'));
  assert.ok(html.indexOf('js/contacto.js') < html.indexOf('js/contacto-pagina.js'));
});

// contacto-pagina.js con un DOM mínimo: email y horario solo si están.
function correrPagina(datos) {
  const hijos = [];
  const nodo = (tag) => ({
    tag, hijos: [], textContent: '', className: '', href: '',
    appendChild(h) { this.hijos.push(h); return h; },
    insertAdjacentElement(_, h) { hijos.splice(hijos.indexOf(this) + 1, 0, h); },
  });
  const wa = nodo('li');
  hijos.push(wa);
  const lista = { get firstElementChild() { return hijos[0]; } };
  const document = { querySelector: () => lista, createElement: nodo };
  vm.runInNewContext(fs.readFileSync(path.join(WEB, 'js/contacto-pagina.js'), 'utf8'), { window: { SisaContacto: { ...C, ...datos } }, document });
  return hijos.map((li) => (li === wa ? 'WhatsApp' : li.hijos[0].textContent));
}

test('contacto-pagina.js: hoy no agrega nada; con email y horario los suma después de WhatsApp', () => {
  assert.deepEqual(correrPagina({}), ['WhatsApp']);
  assert.deepEqual(correrPagina({ EMAIL: 'hola@sisa.test', HORARIO: 'Lunes a viernes de 10 a 18' }), ['WhatsApp', 'Horario de atención', 'Email']);
  assert.deepEqual(correrPagina({ EMAIL: 'hola@sisa.test' }), ['WhatsApp', 'Email']);
});
