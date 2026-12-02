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

## Armar la planilla de pruebas

Una planilla por ambiente (SPEC §3 y §6). Para la de pruebas:

1. Crear una planilla de Google nueva en la cuenta de Google del proyecto, por ejemplo "SISA pruebas".
2. Abrir **Extensiones > Apps Script** y copiar los archivos de `apps-script/` (`esquema.js`, `validacion.js`, `planilla.js`, `catalogo.js`, `web-app.js`, uno por archivo, y el contenido de `appsscript.json` en el manifiesto). Con `clasp` se puede hacer `clasp push`, que pide confirmación por guarda.
3. Volver a la planilla y recargarla. Aparece el menú **SISA**.
4. **SISA > Armar planilla**. La primera vez Google pide autorizar el script. Crea las pestañas, los desplegables y la pestaña `instrucciones`.
5. Cargar las prendas y usar **SISA > Revisar planilla** para ver si hay errores.

Se puede volver a correr **Armar planilla** cuando cambie el esquema: no borra lo cargado.

## Publicar la API y ver el catálogo

1. En el Apps Script de la planilla: **Implementar > Nueva implementación > Aplicación web**, ejecutar como "Yo" y acceso "Cualquier usuario". Con `clasp deploy` pide confirmación por guarda.
2. Copiar la URL que termina en `/exec` en `apiUrl` de `web/js/config.js`. No es un secreto.
3. Probar la URL con `?action=catalogo` en el navegador: tiene que responder `{"ok":true,"prendas":[...]}`.
4. Abrir `web/prendas.html` (GitHub Pages o un servidor local, por ejemplo `python3 -m http.server -d web`).
