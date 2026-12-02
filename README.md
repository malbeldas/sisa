# SISA — tienda web

Tienda web de SISA (ropa femenina). Sitio estático + Google Apps Script + planilla de Google + Mercado Pago.

La especificación está en `specs/SPEC.md` y las reglas para agentes en `CLAUDE.md`.

## Tests

```sh
npm test
```

Corre los tests de `node:test` de `tests/unit/`. No hace falta instalar dependencias.

## Armar la planilla de pruebas

Una planilla por ambiente (SPEC §3 y §6). Para la de pruebas:

1. Crear una planilla de Google nueva en la cuenta de Google del proyecto, por ejemplo "SISA pruebas".
2. Abrir **Extensiones > Apps Script** y copiar los archivos de `apps-script/` (`esquema.js`, `validacion.js`, `planilla.js`, uno por archivo, y el contenido de `appsscript.json` en el manifiesto). Con `clasp` se puede hacer `clasp push`, que pide confirmación por guarda.
3. Volver a la planilla y recargarla. Aparece el menú **SISA**.
4. **SISA > Armar planilla**. La primera vez Google pide autorizar el script. Crea las pestañas, los desplegables y la pestaña `instrucciones`.
5. Cargar las prendas y usar **SISA > Revisar planilla** para ver si hay errores.

Se puede volver a correr **Armar planilla** cuando cambie el esquema: no borra lo cargado.
