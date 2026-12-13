// Issue #99: el error de envío sin elegir va al grupo de opciones y los
// errores del sitio se ven en rojo (--error), a 375 y 1280 px.
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const ROJO = 'rgb(179, 38, 30)'; // --error #B3261E
const pagar = (page) => page.locator('#pagar');

// Datos de prueba, no son de una clienta real.
const CLIENTA = { nombre: 'Ana Pérez', email: 'ana@ejemplo.com', telefono: '11 2345 6789', dni: '30123456' };
const RETIRO = { id: 'retiro', precio: 0, domicilio: false };
const MOTO = { id: 'moto', zona: 'CABA', precio: 0, a_convenir: true, domicilio: true };

async function preparar(page, envio) {
  await prepararSitio(page, (url) => {
    const accion = url.searchParams.get('action');
    if (accion === 'envio') return { ok: true, cp: url.searchParams.get('cp'), opciones: [RETIRO, MOTO] };
    return CATALOGO;
  });
  await page.addInitScript((envio) => {
    if (!sessionStorage.getItem('sembrado')) {
      localStorage.setItem('sisa-carrito', JSON.stringify([{ producto_id: 'P1', variante_id: 'P1-S', cantidad: 1 }]));
      if (envio) sessionStorage.setItem('sisa-envio', JSON.stringify(envio));
      sessionStorage.setItem('sembrado', '1');
    }
  }, envio);
  await page.goto(`${ORIGEN}checkout.html`);
  await expect(page.locator('#checkout')).toBeVisible();
}

async function completarDatos(page) {
  await page.getByLabel('Nombre y apellido').fill(CLIENTA.nombre);
  await page.getByLabel('Email').fill(CLIENTA.email);
  await page.getByLabel('Teléfono').fill(CLIENTA.telefono);
  await page.getByLabel('DNI').fill(CLIENTA.dni);
}

test('escenario 1: CP calculado sin opción elegida → el error va al grupo de opciones, no al CP', async ({ page }) => {
  await preparar(page, { cp: '1431', opcion: null });
  await completarDatos(page);
  const grupo = page.getByRole('group', { name: 'Elegí cómo recibir tu pedido' });
  await expect(grupo.getByRole('radio')).toHaveCount(2);
  await expect(pagar(page)).toHaveText('Completá envío');
  await pagar(page).click({ force: true });

  await expect(page.getByRole('radio', { name: /Retiro en Villa del Parque/ })).toBeFocused();
  await expect(page.locator('#envio-opciones-error')).toHaveText('Elegí cómo querés recibir tu pedido.');
  await expect(page.locator('#envio-opciones-error')).toHaveCSS('color', ROJO);
  await expect(grupo).toHaveAccessibleDescription('Elegí cómo querés recibir tu pedido.');
  await expect(grupo.locator('.opcion').first()).toHaveCSS('border-top-color', ROJO);
  await expect(page.getByLabel('Código postal')).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#envio-cp-error')).toBeHidden();

  // Al elegir, el error se va y se puede pagar.
  await page.getByRole('radio', { name: /Retiro en Villa del Parque/ }).check();
  await expect(page.locator('#envio-opciones-error')).toBeHidden();
  await expect(grupo.locator('.opcion').nth(1)).not.toHaveCSS('border-top-color', ROJO);
  await expect(pagar(page)).toHaveText(/^Pagar /);
});

test('escenario 2: CP escrito sin calcular → el error va al CP y pide tocar Calcular', async ({ page }) => {
  await preparar(page, null);
  await completarDatos(page);
  await page.getByLabel('Código postal').fill('1416');
  await pagar(page).click({ force: true });
  await expect(page.getByLabel('Código postal')).toBeFocused();
  await expect(page.locator('#envio-cp-error')).toHaveText('Tocá Calcular para ver las opciones de envío.');
  await expect(page.getByLabel('Código postal')).toHaveCSS('border-top-color', ROJO);
  // Al calcular, el error se va.
  await page.getByRole('button', { name: 'Calcular' }).click();
  await expect(page.locator('#envio-cp-error')).toBeHidden();
});

test('escenario 3: faltan datos y envío → foco al primer dato, el grupo de envío también marcado', async ({ page }) => {
  await preparar(page, { cp: '1431', opcion: null });
  await expect(page.getByRole('radio')).toHaveCount(2);
  await pagar(page).click({ force: true });
  await expect(page.getByLabel('Nombre y apellido')).toBeFocused();
  await expect(page.getByLabel('Nombre y apellido')).toHaveCSS('border-top-color', ROJO);
  await expect(page.locator('#nombre-error')).toHaveCSS('color', ROJO);
  await expect(page.locator('#envio-opciones-error')).toBeVisible();
});

test('escenario 4: los errores del arrepentimiento también se ven en rojo', async ({ page }) => {
  await prepararSitio(page, () => CATALOGO);
  await page.goto(`${ORIGEN}arrepentimiento.html`);
  await page.locator('#arrepentimiento-enviar').click();
  const campo = page.getByLabel('Número de pedido');
  await expect(campo).toHaveAttribute('aria-invalid', 'true');
  await expect(campo).toHaveCSS('border-top-color', ROJO);
  await expect(page.locator('#arr-pedido-error')).toHaveCSS('color', ROJO);
});

test('escenario 4: el CP mal escrito en el carrito se ve en rojo', async ({ page }) => {
  await prepararSitio(page, () => CATALOGO);
  await page.addInitScript(() => {
    localStorage.setItem('sisa-carrito', JSON.stringify([{ producto_id: 'P1', variante_id: 'P1-S', cantidad: 1 }]));
  });
  await page.goto(`${ORIGEN}prendas.html#carrito`);
  const dialogo = page.getByRole('dialog', { name: 'Tu carrito' });
  await dialogo.getByLabel('Código postal').fill('14');
  await dialogo.getByRole('button', { name: 'Calcular' }).click();
  await expect(dialogo.locator('#envio-cp-error')).toHaveCSS('color', ROJO);
  await expect(dialogo.getByLabel('Código postal')).toHaveCSS('border-top-color', ROJO);
});

test('escenario 4: el campo inválido pasa a borde de 2 px (no solo cambia el color)', async ({ page }) => {
  await preparar(page, { cp: '1431', opcion: null });
  await expect(page.getByLabel('Email')).toHaveCSS('border-top-width', '1px');
  await page.getByLabel('Email').fill('ana@');
  await page.getByLabel('Email').blur();
  await expect(page.getByLabel('Email')).toHaveCSS('border-top-width', '2px');
});

test('escenario 4: el aviso de error de pago se ve en rojo', async ({ page }) => {
  await prepararSitio(page, (url) => {
    const accion = url.searchParams.get('action');
    if (accion === 'envio') return { ok: true, cp: '1416', opciones: [RETIRO] };
    if (accion === 'pedido') return { ok: false, error: 'sin_stock' };
    return CATALOGO;
  });
  await page.addInitScript(() => {
    localStorage.setItem('sisa-carrito', JSON.stringify([{ producto_id: 'P1', variante_id: 'P1-S', cantidad: 1 }]));
    sessionStorage.setItem('sisa-envio', JSON.stringify({ cp: '1416', opcion: 'retiro' }));
  });
  await page.goto(`${ORIGEN}checkout.html`);
  await completarDatos(page);
  await pagar(page).click();
  const aviso = page.locator('#pagar-error .aviso--error');
  await expect(aviso).toBeVisible();
  await expect(aviso).toHaveCSS('border-left-color', ROJO);
});

test('escenario 4: "Sin stock: quitala del carrito." se ve en rojo', async ({ page }) => {
  await prepararSitio(page, () => CATALOGO);
  await page.addInitScript(() => {
    localStorage.setItem('sisa-carrito', JSON.stringify([{ producto_id: 'P9', variante_id: 'P9-M', cantidad: 1 }, { producto_id: 'P1', variante_id: 'P1-S', cantidad: 1 }]));
  });
  await page.goto(`${ORIGEN}prendas.html#carrito`);
  const aviso = page.getByRole('dialog', { name: 'Tu carrito' }).locator('.linea__aviso');
  await expect(aviso).toHaveText('Sin stock: quitala del carrito.');
  await expect(aviso).toHaveCSS('color', ROJO);
});
