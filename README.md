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

Un ambiente = una planilla de Google + su Apps Script + su sitio (SPEC §3 y §6). El sitio de GitHub Pages publica uno solo, en la raíz: el que dice `publicar` en `ambientes.json` (`pruebas` hasta la salida, `produccion` desde el 1/1, #85). No hay sección `/pruebas/`. Pasos en orden; producción repite lo mismo con credenciales reales (ver más abajo).

### 1. Planilla y Apps Script

**Antes de actualizar el webhook en cada ambiente**, aplicar también el manifiesto incluido. Verificar en Servicios que esté Google Sheets API v4 con identificador `Sheets`. Si se usa un proyecto estándar de Google Cloud, habilitar allí Google Sheets API y revisar la autorización de la cuenta que ejecuta el script. Sin ese servicio no se podrán registrar aprobaciones. [Guía de servicios avanzados](https://developers.google.com/apps-script/guides/services/advanced).

Validar primero en una copia de pruebas aislada con datos ficticios y correo interceptado. Verificar que un lote rechazado deje intactos pedido y stock, y que al reintentar se descuenten todas las variantes una sola vez. No habilitar el cambio en producción sin esta comprobación. Ante un error de confirmación, comparar estado, identificador de pago y stock con los registros previos. No descontar a mano a ciegas ni forzar otro cobro.

1. Crear una planilla de Google nueva en la cuenta del proyecto, por ejemplo "SISA pruebas".
2. Abrir **Extensiones > Apps Script** y copiar **todos** los archivos de `apps-script/`, uno por archivo con el mismo nombre: `ambiente.js`, `arrepentimiento.js`, `aviso.js`, `catalogo.js`, `clienta.js`, `envio.js`, `esquema.js`, `mercadopago.js`, `pago.js`, `pedido.js`, `planilla.js`, `validacion.js` y `web-app.js`. Comparten el ámbito global, así que no importa el orden. En **Configuración del proyecto** activar "Mostrar el archivo de manifiesto" y pegar `appsscript.json`. Con `clasp push` se sube todo junto (pide confirmación por guarda).
3. Recargar la planilla: aparece el menú **SISA**.

### 2. Publicar el Web App

1. **Implementar > Nueva implementación > Aplicación web**, ejecutar como "Yo" y acceso "Cualquier usuario" (el manifiesto ya lo declara; Mercado Pago necesita llamar sin iniciar sesión). Con `clasp deploy` pide confirmación por guarda.
2. Google pide autorizar los permisos: planilla, servicios externos (Mercado Pago y, si se configura, MiCorreo) y **enviar mails** (`MailApp`, #14).
3. Guardar la URL que termina en `/exec`.

> Cada vez que cambia el código hay que **actualizar la misma implementación** (Implementar > Gestionar implementaciones > editar > versión nueva). Una implementación nueva cambia la URL y rompe la `apiUrl` de `ambientes.json` y `WEBAPP_URL`.

### 3. Propiedades del script

En **Configuración del proyecto > Propiedades del script** (nunca en el repo ni en la planilla, SPEC §7.3):

| Propiedad | Valor en pruebas |
|---|---|
| `MP_ACCESS_TOKEN` | Access token **de prueba** de Mercado Pago (empieza con `TEST-`, o el de una cuenta de prueba). Con uno real, el pedido se corta. |
| `AMBIENTE` | `pruebas` |
| `SITIO_URL` | La dirección del sitio, en la raíz y con `/` al final (paso 5): `https://malbeldas.github.io/sisa/`. Sin `/pruebas/` (#85). |
| `WEBAPP_URL` | La URL `/exec` del paso 2 |

Opcional, para cotizar el correo en línea (#19, SPEC §4). Sin estas propiedades, el correo se cobra con el precio fijo de `config`:

| Propiedad | Valor |
|---|---|
| `MICORREO_USUARIO` y `MICORREO_CLAVE` | Usuario y contraseña de la API que da Correo Argentino a la cuenta MiCorreo de las dueñas (formulario de MiCorreo). Los pega quien tenga acceso a la cuenta, directo acá: nunca por chat, mail, planilla ni repo. |
| `MICORREO_CUSTOMER_ID` | Número de cliente de la cuenta MiCorreo. |
| `MICORREO_AMBIENTE` | `pruebas` (API de prueba de Correo) o `produccion` (API real; solo cotiza, no genera envíos). Las credenciales de cada API son distintas. |

### 4. Datos de la planilla

1. **SISA > Armar planilla**: crea las pestañas, desplegables, `instrucciones` y las claves de `config` que falten. Se puede volver a correr cuando cambie el esquema: no borra lo cargado.
2. En `config`: revisar `mail_avisos` y cargar `envio_correo_domicilio` y `envio_correo_sucursal` (enteros, sin puntos). Sin ellos, los CP del interior solo ven el retiro. Montos provisorios hasta tener los reales: SPEC §9. Son el respaldo cuando MiCorreo no cotiza.
   Para la cotización en línea (#19), cargar también `correo_cp_origen` (CP desde donde salen los paquetes) y el paquete típico: `paquete_peso_g`, `paquete_alto_cm`, `paquete_ancho_cm` y `paquete_largo_cm` (enteros). Con todo eso y las propiedades de MiCorreo, un CP del interior ve el precio de Correo Argentino; si Correo no responde, ve el precio fijo.
3. Cargar prendas en `productos`, una fila por color y talle en `variantes` (el color es obligatorio, #28) y los rangos de CP con moto en `zonas_envio`.
4. **SISA > Revisar planilla** hasta que no muestre errores.
5. **SISA > Revisar ambiente**: confirma que el token, `SITIO_URL` y `mail_avisos` corresponden a este ambiente, y dice si el correo se cotiza con MiCorreo o con precio fijo. Nunca muestra el token ni la clave de MiCorreo.

### 5. Publicar el sitio (GitHub Pages)

1. Copiar la URL `/exec` en `pruebas.apiUrl` de `ambientes.json` (no es un secreto), dejar `"publicar": "pruebas"` y mergear a `main`.
2. En GitHub: **Settings > Pages > Build and deployment > Source: GitHub Actions** (una sola vez). El workflow `.github/workflows/pages.yml` corre `scripts/armar-sitio.js` y publica en cada push a `main` que toque `web/` o `ambientes.json`; también se puede correr a mano desde **Actions**. Si `ambientes.json` está mal (por ejemplo, la misma URL en los dos ambientes, o `publicar` apunta a un ambiente sin `apiUrl`), el workflow falla y no publica.
3. Probar `<sitio>/prendas.html`: tienen que salir las prendas de la planilla de pruebas. El sitio se ve como la tienda final (sin franja de aviso); los mails sí dicen "[PRUEBA]". La API sola se prueba con `<URL /exec>?action=catalogo`: tiene que responder `{"ok":true,"prendas":[...]}`.

En local se puede abrir el sitio con `python3 -m http.server -d web` (usa `web/js/config.js`, en modo pruebas). Para ver lo que se publica: `node scripts/armar-sitio.js` y servir `_site/`.

### 6. Primer pago de prueba

1. Comprar en el sitio con una tarjeta de prueba de Mercado Pago (como comprador de prueba, no con la cuenta vendedora).
2. Verificar: el pedido pasa de `pendiente_pago` a `pagado` en `pedidos`, baja el stock en `variantes` y llega a `mail_avisos` el mail "[PRUEBA] Pedido … pagado".
3. Si queda en `pendiente_pago`: el aviso de Mercado Pago no llegó. Revisar `WEBAPP_URL`, que la implementación tenga acceso "Cualquier usuario" y las ejecuciones del Apps Script (**Ejecuciones**). Anotar el resultado en SPEC §8 (aviso del webhook, [A validar: Maxi]).

## Producción (1/1, #18)

Producción es **otra** planilla, **otro** Apps Script y **otra** implementación, con credenciales reales de Mercado Pago. Nada se copia del ambiente de pruebas salvo el código y las prendas (SPEC §6 y §7.3).

### Antes de empezar

- **Cuenta de Google de SISA:** conviene crear la planilla y el script de producción en una cuenta de las dueñas (por ejemplo la de `sisa.tiendaweb@gmail.com`), no en la de Maxi (SPEC §6). El Web App se ejecuta "como Yo", así que los mails de aviso y la cuota diaria salen de esa cuenta.
- **Mercado Pago:** las credenciales de producción de la cuenta de las dueñas (Tus integraciones > la aplicación > Credenciales de producción). El access token empieza con `APP_USR-`. Lo pega quien tenga acceso a la cuenta, directo en las propiedades del script: nunca por chat, mail, planilla ni repo.
- **Precios del correo y zonas de moto reales** (SPEC §8: sin presupuesto real, la tabla no puede salir a producción).
- **Dominio** (SPEC §9, pregunta 3 para el cliente): comprado y con acceso al DNS.

### Pasos

1. Repetir los pasos 1 a 4 del ambiente de pruebas en una planilla nueva, por ejemplo "SISA" (sin "pruebas" en el nombre), con estas propiedades del script:

   | Propiedad | Valor en producción |
   |---|---|
   | `MP_ACCESS_TOKEN` | Access token **de producción** de la cuenta de las dueñas. Con uno de prueba, el pedido se corta. |
   | `AMBIENTE` | `produccion` |
   | `SITIO_URL` | La dirección de la tienda, con `/` al final, por ejemplo `https://sisa.com.ar/` (sin `/pruebas/`) |
   | `WEBAPP_URL` | La URL `/exec` del Web App **de producción** |
   | `MICORREO_*` | Opcional, como en pruebas, con `MICORREO_AMBIENTE` = `produccion` y las credenciales de la API real. |

2. En `config`: `mail_avisos` = `sisa.tiendaweb@gmail.com`, los precios reales del correo y el WhatsApp. Cargar las prendas reales con su stock real.
3. **SISA > Revisar planilla** y **SISA > Revisar ambiente** hasta que los dos digan que está todo en orden. Revisar ambiente tiene que decir "Ambiente: PRODUCCIÓN (pagos reales)".
4. Copiar la URL `/exec` de producción en `produccion.apiUrl` de `ambientes.json`, cambiar `publicar` a `"produccion"` y mergear a `main`. El workflow publica la tienda real en la misma raíz; el ambiente de pruebas queda sin sitio público (se prueba en local).
5. **Dominio:** en GitHub, **Settings > Pages > Custom domain**, escribir el dominio y guardar; en el DNS, los registros que indica GitHub (para el dominio raíz, los `A` de GitHub Pages; para `www`, un `CNAME` a `malbeldas.github.io`). Cuando el certificado esté listo, tildar **Enforce HTTPS**. Con el dominio, actualizar `SITIO_URL` del script de producción y `produccion.sitioUrl`.
6. **Primer pago real controlado:** una de las dueñas compra una prenda barata con retiro, con una tarjeta propia (no la de la cuenta vendedora). Verificar: el pago aparece en su cuenta de Mercado Pago, el pedido pasa a `pagado` en la planilla de producción, baja el stock y llega el mail "Pedido … pagado" **sin** "[PRUEBA]". Después devolver el dinero desde Mercado Pago y reponer el stock a mano en `variantes`.
7. Desde ahí, cada cambio de código se sube a los **dos** scripts (pruebas primero) actualizando la misma implementación de cada uno.

### Para no mezclar ambientes

- La planilla de pruebas nunca recibe el token real y la de producción nunca el de prueba: el pedido se corta si no coinciden (SPEC §7.3) y **Revisar ambiente** lo marca.
- `ambientes.json` no deja publicar la misma URL en los dos ambientes.
- Mientras se publica pruebas, el sitio guarda su carrito aparte y no se indexa; los mails dicen "[PRUEBA]". La tienda se ve como la final, así que no hay que compartir su dirección fuera de las dueñas.
