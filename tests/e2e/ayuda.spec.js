// Issue #89: páginas de ayuda a 375 y 1280 px, con axe.
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const CAPTURAS = process.env.CAPTURAS;
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const PAGINAS = ['como-comprar.html', 'preguntas-frecuentes.html', 'contacto.html'];
const sinScrollHorizontal = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

async function axe(page) {
  await page.addScriptTag({ content: AXE });
  return page.evaluate(async () => {
    // `region` (buena práctica, no WCAG) marca la franja del arrepentimiento y el
    // WhatsApp flotante, que están en todas las páginas fuera de un landmark: queda anotado en el PR de #89.
    const r = await window.axe.run(document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'],
      rules: { region: { enabled: false } },
    });
    return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  });
}

for (const f of PAGINAS) {
  test(`${f}: pasa axe, sin scroll horizontal y con el pie enlazándola`, async ({ page }) => {
    await prepararSitio(page, CATALOGO);
    await page.goto(`${ORIGEN}${f}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('footer#pie a[href="' + f + '"]')).toHaveCount(1);
    expect(await sinScrollHorizontal(page)).toBe(true);
    // Con todas las preguntas abiertas, para revisar también las respuestas.
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
    expect(await axe(page)).toEqual([]);
    if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/${f.replace('.html', '')}-${page.viewportSize().width}.png`, fullPage: true });
  });
}

test('preguntas frecuentes: se abren y cierran con el teclado', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}preguntas-frecuentes.html`);
  const pregunta = page.locator('details.pregunta').first();
  const respuesta = pregunta.locator('.pregunta__respuesta');
  await expect(respuesta).toBeHidden();
  await pregunta.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(respuesta).toBeVisible();
  await expect(respuesta).toContainText('Mercado Pago');
  const alto = await pregunta.locator('summary').boundingBox();
  expect(alto.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Space');
  await expect(respuesta).toBeHidden();
  if (CAPTURAS) {
    await page.keyboard.press('Enter');
    await page.screenshot({ path: `${CAPTURAS}/preguntas-abierta-${page.viewportSize().width}.png` });
  }
});

test('contacto: hoy sin email ni horario; cuando estén en contacto.js aparecen', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}contacto.html`);
  const items = page.locator('.contacto__titulo');
  await expect(items).toHaveText(['WhatsApp', 'Instagram', 'Retiros']);
  await expect(page.locator('main a[href^="mailto:"]')).toHaveCount(0);

  // Simula que las dueñas dieron los datos.
  const original = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'js', 'contacto.js'), 'utf8');
  await page.route(`${ORIGEN}js/contacto.js`, (route) => route.fulfill({
    contentType: 'text/javascript',
    body: original.replace('var EMAIL = null;', "var EMAIL = 'hola@sisa.test';").replace('var HORARIO = null;', "var HORARIO = 'Lunes a viernes de 10 a 18';"),
  }));
  await page.reload();
  await expect(items).toHaveText(['WhatsApp', 'Horario de atención', 'Email', 'Instagram', 'Retiros']);
  await expect(page.locator('main a[href="mailto:hola@sisa.test"]')).toHaveText('hola@sisa.test');
});

// Maxi 13/12: el bloque de la portada repetía la franja de beneficios del pie (#88).
test('portada: Cómo comprar es un link a la página, sin repetir los beneficios del pie', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}index.html`);
  const seccion = page.locator('main section[aria-labelledby="como-titulo"]');
  await expect(seccion.getByRole('link', { name: 'Ver cómo comprar, paso a paso' })).toHaveAttribute('href', 'como-comprar.html');
  await expect(seccion.locator('h3')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('Tenés 5 días');
  if (CAPTURAS) {
    await page.locator('#pie').scrollIntoViewIfNeeded();
    await seccion.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${CAPTURAS}/portada-como-comprar-${page.viewportSize().width}.png` });
  }
});
