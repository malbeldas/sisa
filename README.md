# SISA — tienda web

Tienda web de SISA (ropa femenina). Sitio estático + Google Apps Script + planilla de Google + Mercado Pago.

La especificación está en `specs/SPEC.md` y las reglas para agentes en `CLAUDE.md`.

## Tests

```sh
npm test
```

Corre los tests de `node:test` de `tests/unit/`. No hace falta instalar dependencias.

```sh
npm ci
npx playwright install chromium   # la primera vez
npm run test:e2e
```

Corre los tests de Playwright de `tests/e2e/` a 375 y 1280 px. Sirven `web/` y responden la API con datos de prueba, sin red ni planilla.

## Ambiente de pruebas (15/12)

Un ambiente = una planilla de Google + su Apps Script + el sitio publicado (SPEC §3 y §6). Pasos en orden; el de producción (#18) repite lo mismo con credenciales reales.

### 1. Planilla y Apps Script

1. Crear una planilla de Google nueva en la cuenta del proyecto, por ejemplo "SISA pruebas".
2. Abrir **Extensiones > Apps Script** y copiar **todos** los archivos de `apps-script/`, uno por archivo con el mismo nombre: `aviso.js`, `catalogo.js`, `clienta.js`, `envio.js`, `esquema.js`, `mercadopago.js`, `pago.js`, `pedido.js`, `planilla.js`, `validacion.js` y `web-app.js`. Comparten el ámbito global, así que no importa el orden. En **Configuración del proyecto** activar "Mostrar el archivo de manifiesto" y pegar `appsscript.json`. Con `clasp push` se sube todo junto (pide confirmación por guarda).
3. Recargar la planilla: aparece el menú **SISA**.

### 2. Publicar el Web App

1. **Implementar > Nueva implementación > Aplicación web**, ejecutar como "Yo" y acceso "Cualquier usuario" (el manifiesto ya lo declara; Mercado Pago necesita llamar sin iniciar sesión). Con `clasp deploy` pide confirmación por guarda.
2. Google pide autorizar los permisos: planilla, servicios externos (Mercado Pago) y **enviar mails** (`MailApp`, #14).
3. Guardar la URL que termina en `/exec`.

> Cada vez que cambia el código hay que **actualizar la misma implementación** (Implementar > Gestionar implementaciones > editar > versión nueva). Una implementación nueva cambia la URL y rompe `apiUrl` y `WEBAPP_URL`.

### 3. Propiedades del script

En **Configuración del proyecto > Propiedades del script** (nunca en el repo ni en la planilla, SPEC §7.3):

| Propiedad | Valor en pruebas |
|---|---|
| `MP_ACCESS_TOKEN` | Access token **de prueba** de Mercado Pago (empieza con `TEST-`, o el de una cuenta de prueba). Con uno real, el pedido se corta. |
| `AMBIENTE` | `pruebas` |
| `SITIO_URL` | La dirección del sitio publicado, con `/` al final (paso 5), por ejemplo `https://malbeldas.github.io/sisa/` |
| `WEBAPP_URL` | La URL `/exec` del paso 2 |

### 4. Datos de la planilla

1. **SISA > Armar planilla**: crea las pestañas, desplegables, `instrucciones` y las claves de `config` que falten. Se puede volver a correr cuando cambie el esquema: no borra lo cargado.
2. En `config`: revisar `mail_avisos` y cargar `envio_correo_domicilio` y `envio_correo_sucursal` (enteros, sin puntos). Sin ellos, los CP del interior solo ven el retiro. Montos provisorios hasta tener los reales: SPEC §9.
3. Cargar prendas en `productos`, una fila por color y talle en `variantes` (el color es obligatorio, #28) y los rangos de CP con moto en `zonas_envio`.
4. **SISA > Revisar planilla** hasta que no muestre errores.

### 5. Publicar el sitio (GitHub Pages)

1. Copiar la URL `/exec` en `apiUrl` de `web/js/config.js` (no es un secreto) y mergear a `main`.
2. En GitHub: **Settings > Pages > Build and deployment > Source: GitHub Actions** (una sola vez). El workflow `.github/workflows/pages.yml` publica `web/` en cada push a `main` que toque `web/`; también se puede correr a mano desde **Actions**.
3. Probar `<sitio>/prendas.html`. La API sola se prueba con `<URL /exec>?action=catalogo`: tiene que responder `{"ok":true,"prendas":[...]}`.

En local se puede abrir el sitio con `python3 -m http.server -d web`.

### 6. Primer pago de prueba

1. Comprar en el sitio con una tarjeta de prueba de Mercado Pago (como comprador de prueba, no con la cuenta vendedora).
2. Verificar: el pedido pasa de `pendiente_pago` a `pagado` en `pedidos`, baja el stock en `variantes` y llega a `mail_avisos` el mail "[PRUEBA] Pedido … pagado".
3. Si queda en `pendiente_pago`: el aviso de Mercado Pago no llegó. Revisar `WEBAPP_URL`, que la implementación tenga acceso "Cualquier usuario" y las ejecuciones del Apps Script (**Ejecuciones**). Anotar el resultado en SPEC §8 (aviso del webhook, [A validar: Maxi]).
