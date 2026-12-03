# Spec — SISA tienda web

> **Estado:** borrador (pendiente de revisión de Maxi y respuestas del cliente)
> **Última actualización:** 2026-12-03 (formulario del botón de arrepentimiento, #17)
> **Autor:** Maxi Albeldas (redacción asistida por Claude)
> **Nivel de spec:** `mini`, aprobado por Maxi el 25/11/2026. El proyecto completo es de nivel light, pero el plazo (unas 12 h hasta el 15/12) obliga a cubrir solo el alcance mínimo. Ver Apéndice.

---

> **Cómo leer este documento.**
> Cada dato lleva su origen: **[Maxi dd/mm]** = decidido por Maxi; **[Guía]** = guía de marca de SISA del 24/11/2026; **[A validar: Maxi]** o **[A validar: cliente]** = propuesta todavía no confirmada.
> Las propuestas marcadas "a validar" no se implementan hasta tener respuesta. La lista completa de preguntas está en §9.
>
> **Regla operativa:** ningún PR de un área afectada se mergea mientras su pregunta en §9 siga abierta.

---

## 1. Qué es esto

Tienda web propia de SISA, la marca de ropa femenina de Cintia y Sabrina (Villa del Parque, Buenos Aires), que revende prendas de proveedores [Guía]. La clienta ve el catálogo, arma el carrito, elige envío por código postal o retiro, y paga con Mercado Pago. El pedido queda en una planilla de Google y las dueñas reciben un mail de aviso. No es una plataforma de varios vendedores: hay dos vendedoras, que son las dueñas, y una sola bandeja de pedidos [Maxi 24/11].

**Fechas:** ambiente de pruebas el 15/12/2026, usado por las dueñas con pagos de prueba; en uso desde el 1/1/2027 [Maxi 24/11].

---

## 2. Quién lo usa y para qué

| Actor | Para qué |
|---|---|
| Clienta | Ve prendas, elige color y talle, calcula el envío con su código postal, compra sin crear cuenta y paga con Mercado Pago |
| Dueñas (Cintia y Sabrina) | Cargan prendas, precios y stock en la planilla; reciben el mail de pedido nuevo; ven los pedidos en la planilla |
| Sistema (Apps Script) | Valida stock y precio, crea el pedido y el pago, confirma el pago cuando vuelve de Mercado Pago, descuenta stock y avisa por mail |

---

## 3. Datos que persiste

Todo vive en una planilla de Google por ambiente (pruebas y producción). Las pestañas se diseñan como tablas de base de datos para que una migración futura sea barata [PRD, riesgos de la opción A].

Los encabezados de cada pestaña son exactamente los de abajo, en ese orden y sin acentos; el esquema vive en `apps-script/esquema.js`.

- `productos` (id, nombre, categoria, descripcion, precio, fotos, activo) — `descripcion`: tela, calce y medidas de cada talle, una por línea (la ficha respeta los saltos de línea); `precio` en pesos, entero mayor a 0; `fotos`: direcciones https, una por línea o separadas por coma; `activo`: sí | no. Una prenda activa necesita al menos una foto.
- `variantes` (id, producto_id, talle, stock) — `talle`: S | M | L, una sola fila por prenda y talle; `stock`: entero desde 0. Las prendas vienen generalmente en S, M y L [Cliente 01/12]. Una misma prenda viene en varios colores y se publica una sola vez: la clienta elige color y talle en la ficha [Cliente 02/12]. Por eso `variantes` es (id, producto_id, color, talle, stock): `color` es texto libre y obligatorio (por ejemplo "Negro"), con una sola fila por prenda, color y talle; el color se compara sin mayúsculas, acentos ni espacios de más. Las fotos siguen siendo de la prenda (#28).
- `zonas_envio` (cp_desde, cp_hasta, zona, metodo) — CP de 4 cifras (1000 a 9999), `cp_desde` ≤ `cp_hasta`, sin rangos superpuestos; `zona`: CABA | GBA; `metodo`: moto. Solo dice qué CP tienen moto: no lleva precio (#30). Solo moto para CABA y Gran Buenos Aires; el retiro es gratis y el correo es para el interior [Cliente 01/12]. La moto llega en 24/48 h y su precio es "a convenir": no tiene precio fijo porque varía según el barrio [Cliente 02/12]. Se muestra "A convenir por WhatsApp", no suma al total y se paga aparte, fuera del sistema [Maxi 02/12]. Si en una planilla vieja quedó la columna `precio` después de `metodo`, se ignora. Los CP que no están en la tabla van por Correo Argentino con el precio fijo de `config`.
- `pedidos` (id, fecha, estado, nombre, email, telefono, dni, metodo_envio, direccion, cp, zona, precio_envio, subtotal, total, mp_preference_id, mp_payment_id) — `estado`: pendiente_pago | pagado | rechazado | cancelado (`cancelado`: no se pudo crear el link de pago de Mercado Pago; `pagado`: Mercado Pago confirmó el pago y el stock ya bajó; `rechazado`: el pago no pasó). `mp_payment_id`: el último pago que cambió el estado. `id`: número de pedido de 6 caracteres sin I, L, O, 0 ni 1 (por ejemplo ABC234), para dictarlo por WhatsApp; `metodo_envio`: retiro | moto | correo_domicilio | correo_sucursal (con moto, `precio_envio` es 0 y `total` = `subtotal`: la moto se cobra aparte, #30); `direccion`: "calle altura, piso, localidad" en una celda, vacía si no hace falta. Los textos de la clienta se guardan con apóstrofo adelante para que la planilla no los tome como fórmula ni como número. La escribe el sistema.
- `items_pedido` (pedido_id, variante_id, nombre_snapshot, talle, precio_unitario_snapshot, cantidad) — la escribe el sistema. Lleva `color` después de `nombre_snapshot` (#28): (pedido_id, variante_id, nombre_snapshot, color, talle, precio_unitario_snapshot, cantidad).
- `arrepentimientos` (codigo, fecha, pedido_id, nombre, email) — una fila por solicitud del Botón de arrepentimiento (#17): una por pedido y email, hasta 3 por pedido. `codigo`: "ARR-" y 6 caracteres con el mismo alfabeto del número de pedido (por ejemplo ARR-K7M2QP); `nombre` y `email`: lo que escribió la clienta en el formulario, con apóstrofo adelante como en `pedidos`. La escribe el sistema; las dueñas la miran para gestionar cada solicitud.
- `config` (clave, valor): `mail_avisos` (sisa.tiendaweb@gmail.com [Cliente 01/12]), `whatsapp` (11 6424 4895 [Cliente 02/12]; en links, `wa.me/5491164244895`; **Armar planilla** lo carga si falta la clave), `instagram`, `texto_cambios`, `texto_arrepentimiento`, `envio_correo_domicilio` y `envio_correo_sucursal` (precio fijo en pesos del correo a domicilio y a sucursal, entero mayor a 0; **[A validar: cliente]** los montos, ver §9 preguntas 1 y 2 para el cliente). Las claves no se repiten. **Revisar planilla** informa si falta o está mal un precio del correo, porque sin él esa opción no se ofrece.
- `instrucciones`: texto para las dueñas sobre qué va en cada pestaña y cómo dar de alta, bajar stock o desactivar una prenda.

La planilla se arma desde el menú **SISA > Armar planilla** del Apps Script vinculado (`apps-script/planilla.js`): crea las pestañas que falten con encabezados, desplegables y validaciones de número, protege con advertencia los encabezados y las pestañas `pedidos` e `items_pedido`, completa las claves de `config` que falten y reescribe `instrucciones`. Nunca borra filas cargadas; si una pestaña existe con otros encabezados, no la toca y la informa. Excepción (#28): si `variantes` o `items_pedido` tienen exactamente los encabezados de antes de `color`, inserta esa columna vacía en su lugar, corriendo los datos, y avisa que hay que completar el color de cada variante (una variante sin color no sale en la tienda). Orden para pasar un ambiente a #28: primero `clasp push` y `clasp deploy` del Web App, después **Armar planilla** y completar los colores; mientras falten, esas variantes salen sin stock (la tienda falla cerrado, sin perder datos). Armar planilla no toma el lock: no correrlo mientras un deploy viejo atiende pagos. **SISA > Revisar planilla** muestra los errores de `productos`, `variantes`, `zonas_envio` y `config` con pestaña, fila, columna y cómo corregirlos (en `variantes`, también el color vacío y la misma prenda con color y talle repetidos); no lee las pestañas de pedidos. **SISA > Revisar ambiente** (#18, `apps-script/ambiente.js`) revisa las propiedades del script de §7.3: que el token de Mercado Pago sea del ambiente (puede consultar a Mercado Pago), que `SITIO_URL` apunte al sitio del ambiente (§6) y que `config` tenga `mail_avisos`; nunca muestra el token.

Las credenciales de Mercado Pago **no** van en la planilla: van en las propiedades del script (ver §7).

---

## 4. Endpoints / acciones del sistema

Un único Web App de Apps Script por ambiente, con acciones por parámetro `action`. El sitio estático lo llama con `fetch`. Toda respuesta es JSON: `{ ok: true, ... }` o `{ ok: false, error: '<codigo>' }` con `accion_desconocida`, `planilla_invalida` (falta una pestaña o cambiaron los encabezados) o `error_interno`; los errores no llevan datos de clientas (§7.4). Código en `apps-script/web-app.js`.

- `GET ?action=catalogo` → devuelve productos activos con variantes y stock (sin costos ni datos internos). Responde `{ ok: true, prendas: [{ id, nombre, categoria, descripcion, precio, fotos, colores, talles: [{ id, color, talle, stock }] }] }`, en el orden de la planilla. Cada prenda sale una sola vez: `colores` lista sus colores en el orden en que aparecen en `variantes` y `talles` tiene una entrada por variante (color y talle), ordenadas por color y dentro de cada color S, M, L (#28). Las filas mal cargadas (sin id o nombre, precio que no es entero mayor a 0, sin fotos https, id repetido, variante sin color o con color y talle repetidos) no salen: la dueña las ve con **Revisar planilla**. Un id de variante que está en más de una fila de `variantes` no sale en ninguna, aunque la otra fila sea de una prenda inactiva o mal cargada (#36): el carrito y el pedido solo mandan ese id, así que no se sabría qué prenda, precio y stock se eligió. Una prenda activa sin stock sale igual y la tienda la muestra como "Sin stock". Código en `apps-script/catalogo.js`.
- `GET ?action=envio&cp=XXXX` → devuelve las opciones y precios para ese CP: retiro en Villa del Parque (gratis, listo en 24/48 h hábiles, de lunes a viernes [Cliente 01/12]); moto si el CP está en `zonas_envio`; Correo Argentino a domicilio y a sucursal para el resto, con el precio fijo de `config` (§5). Nunca "a confirmar": si falta el precio de una opción de correo, esa opción no sale. Única excepción, la moto: sale con `precio` 0 y `a_convenir: true`, no suma al total y se paga aparte [Maxi 02/12, #30]. Acepta el CP de 4 cifras (1416) o el CPA (C1416ABC); otro formato responde `cp_invalido`. Responde `{ ok: true, cp: '1416', opciones: [{ id, precio, domicilio, zona?, a_convenir? }] }` con `id` retiro | moto | correo_domicilio | correo_sucursal, `precio` en pesos (0 = sin cargo), `domicilio` si hace falta la dirección y `zona` (CABA | GBA) y `a_convenir: true` solo en la moto. Las filas de `zonas_envio` mal cargadas se saltean. El CP no se guarda ni se loguea. Código en `apps-script/envio.js`; la acción `pedido` reusa `opcionesEnvio` para recalcular (§7.1). Si Maxi elige la API de MiCorreo (§9, pregunta 5 para Maxi), cambia solo el precio del correo.
- `POST ?action=pedido` → recibe datos de la clienta, ítems y envío. El checkout manda en el cuerpo (JSON como `text/plain`, para evitar la consulta previa de CORS) `{ items: [{ variante_id, cantidad }], envio: { cp, opcion }, clienta: { nombre, email, telefono, dni }, direccion: { calle, numero, piso, localidad } | null }`, sin precios ni totales, y espera `{ ok: true, url_pago }` con un link https de mercadopago.com.ar (otro link no se abre). Los datos de la clienta nunca van en la URL (§7.4). El servidor tiene que volver a validar esos datos con las mismas reglas del checkout. Vuelve a calcular precios y envío del lado del servidor, verifica stock con `LockService`, guarda el pedido como `pendiente_pago`, crea la preferencia de Mercado Pago y devuelve el link de pago. Detalle (#12): los precios salen de `catalogo` (solo prendas activas y bien cargadas) y el envío de `opcionesEnvio`; la dirección se exige si la opción calculada en el servidor lo pide; las variantes repetidas se suman; un id de variante ambiguo (en más de una prenda) es `sin_stock` (#36); hasta 20 líneas y 10 unidades por variante. No descuenta stock (§7.2). La preferencia lleva las prendas con su precio, el envío como ítem si cuesta (la moto nunca: el pedido la guarda con `precio_envio` 0 y el total es solo el de las prendas, #30), `external_reference` = número de pedido, `notification_url` = `WEBAPP_URL?action=webhook_mp&source_news=webhooks` y vuelve a `pedido.html?id=<pedido>&r=aprobado|rechazado|pendiente`; no lleva datos de la clienta. Errores: `pedido_invalido`, `cp_invalido`, `envio_invalido` (la opción no corresponde al CP), `datos_invalidos`, `sin_stock`, `ocupado` (lock tomado) y `pago_no_disponible` (falta configuración, credencial del ambiente equivocado o Mercado Pago falló; si falló al crear la preferencia, el pedido queda `cancelado`). El checkout explica en texto cada uno. Código en `apps-script/pedido.js`, `apps-script/clienta.js` (mismas reglas que `web/js/checkout-logica.js`) y `apps-script/mercadopago.js`.
- `POST ?action=webhook_mp` → recibe la notificación de Mercado Pago, consulta el pago a la API de Mercado Pago (no confía en el cuerpo de la notificación), marca el pedido `pagado` o `rechazado`, descuenta stock si se pagó y manda el mail a las dueñas. Detalle (#13): del aviso solo se usa el id del pago, que viene en la URL (`data.id` con `type=payment`, o `id` con `topic=payment`); el cuerpo puede venir vacío o no ser JSON. Se consulta `GET /v1/payments/{id}`: si el pago está aprobado, en pesos y por el total exacto del pedido (`external_reference`), con el lock del script el pedido pasa a `pagado`, se guarda `mp_payment_id` y baja el stock de cada variante de `items_pedido`; rechazado o cancelado con el pedido en `pendiente_pago` → `rechazado`, sin tocar stock; cualquier otro caso (en proceso, monto distinto, pago que no es de la cuenta, pedido inexistente) no cambia nada. Un pedido pagado no vuelve atrás y un aviso repetido no descuenta dos veces; un pedido rechazado pasa a pagado si la clienta reintenta y se aprueba. Si al pagar ya no alcanza el stock, el pedido queda pagado, el stock baja hasta 0 (si el id de la variante quedó en más de una fila de `variantes`, no se toca ninguna y cuenta como sin stock, #36) y el mail a las dueñas (y el log) avisa que hay que devolver el dinero (§8). Responde `{ ok: true }` aunque no cambie nada; errores: `ocupado`, `pago_no_disponible` (Mercado Pago no respondió o falta configuración) y `planilla_invalida`, sin cambiar nada. Los logs llevan solo números de pedido, pago y variante. Código en `apps-script/pago.js`.
  Mail a las dueñas (#14): sale una sola vez, cuando el pedido pasa a `pagado` (un aviso repetido o un segundo pago del mismo pedido no manda otro); pendiente, rechazado o cancelado nunca mandan mail. Va con `MailApp` a `config` > `mail_avisos`, de texto plano, con remitente "Tienda SISA". Asunto sin datos de la clienta: "Pedido ABC234 pagado", con "DEVOLVER DINERO · … sin stock suficiente" si al pagar no alcanzó el stock, "· moto a convenir" si el envío es en moto y "[PRUEBA]" adelante salvo con `AMBIENTE` = produccion. Cuerpo: número de pedido; si faltó stock, qué prendas (color, talle y cantidad) y que hay que devolver el dinero desde Mercado Pago; las prendas con cantidad, color, talle, precio unitario y subtotal de la línea; subtotal, envío (retiro sin cargo, correo con su precio, o moto "a convenir por WhatsApp, se cobra aparte, no está en el total") y total cobrado; qué hacer para la entrega, dirección y CP si hay envío; nombre, teléfono, email y DNI de la clienta; id del pago. Se manda después de soltar el lock; si falta `mail_avisos` o `MailApp` falla (por ejemplo, la cuota diaria), el pedido queda pagado igual, el mail no se reintenta y el log lo dice sin datos de la clienta ni el destinatario. Al primer deploy con #14, Google pide autorizar el permiso de mandar mails. Código en `apps-script/aviso.js`.
- `POST ?action=arrepentimiento` → el formulario del Botón de arrepentimiento (#17) manda en el cuerpo (JSON como `text/plain`) `{ pedido, nombre, email }`: número de pedido de 6 caracteres y nombre y email con las mismas reglas del checkout. Sin cuenta ni otros datos (Disposición 954/2025, §8). El pedido tiene que existir en `pedidos`, en cualquier estado. Con el lock del script, guarda la fila en `arrepentimientos` y responde `{ ok: true, codigo, repetida: false }`. Si el pedido ya tiene una solicitud con ese email (sin mayúsculas ni espacios de más), responde su mismo código con `repetida: true`, sin otra fila ni otro mail; con otro email se registra aparte, para que la clienta real no quede afuera si otra persona escribió antes su número de pedido, hasta 3 solicitudes por pedido (después, `demasiadas_solicitudes` y la página ofrece WhatsApp). Después de soltar el lock manda a `config` > `mail_avisos` (texto plano, remitente "Tienda SISA") el aviso "Arrepentimiento ARR-… · pedido ABC234" (con "[PRUEBA]" adelante salvo con `AMBIENTE` = produccion, sin datos de la clienta en el asunto): código, qué hacer (coordinar la devolución, a cargo de SISA, y devolver el dinero desde Mercado Pago), nombre y email de la solicitud, prendas, envío, total, contacto y pago del pedido, y una advertencia si el pedido no está pagado o si el email no es el del pedido. Si el mail falla, la solicitud queda igual y el log lo dice solo con el código y el número de pedido. Errores: `datos_invalidos`, `pedido_no_encontrado`, `demasiadas_solicitudes`, `ocupado` y `planilla_invalida` (también si falta la pestaña `arrepentimientos`: hay que correr **Armar planilla** después del deploy). Código en `apps-script/arrepentimiento.js`.
- `GET ?action=estado&id=XXX` → la página "Pedido confirmado" consulta si el pago ya se acreditó. Responde `{ ok: true, estado, metodo_envio }`, sin datos de la clienta, o `pedido_no_encontrado`.

Resultado del pago (`web/pedido.html`, #12): Mercado Pago vuelve con el número de pedido y el resultado en la URL (sin datos de la clienta); la página consulta `estado` y lo que dice la planilla manda (`pagado` → aprobado; `rechazado` o `cancelado` → rechazado); si sigue `pendiente_pago`, muestra lo que dijo Mercado Pago. Aprobado: "Gracias por tu compra", número de pedido, qué sigue (retiro: listo en 24/48 h hábiles y aviso por WhatsApp; moto: "te escribimos por WhatsApp para coordinar el día, el horario y el costo de la moto" y que el envío se paga aparte (#30); correo: "te escribimos para coordinar la entrega") y que Mercado Pago manda el comprobante; vacía el carrito. Pendiente: "Tu pago está en proceso", que Mercado Pago avisa por email cuando se acredite; vacía el carrito. Rechazado: "No se pudo hacer el pago", no se cobró nada, "Volver a intentar" (al checkout, con el carrito intacto) y "Modificar el carrito". Saca del historial los parámetros que agrega Mercado Pago. Lógica en `web/js/pedido-logica.js`.

Catálogo (`web/prendas.html`): grilla de 2 columnas en celular, 3 en tableta y 4 en escritorio; filtros por categoría y por talle (muestra las prendas con stock en ese talle) y orden por precio; cuenta los resultados. La URL del Web App de cada ambiente va en `ambientes.json` y se publica en `js/config.js` de cada sitio (§6).

Ficha de prenda (`web/prenda.html?id=<id de productos>`): se llega desde la card del catálogo. Usa la misma acción `catalogo` y busca la prenda por id; si no está activa o no existe, dice "No encontramos esta prenda" y ofrece volver a las prendas. Muestra fotos verticales 4:5 (en celular se deslizan de costado), nombre, precio, descripción y una guía de medidas fija que explica cómo medirse para comparar con las medidas de la descripción. La ficha muestra primero el color y después el talle (#28). Los colores son chips con el nombre; un color sin stock en ningún talle aparece tachado con "Sin stock" y no se puede elegir; si la prenda tiene un solo color, viene elegido. Con un color elegido, el stock de cada talle es el de ese color; sin color, un talle se puede elegir si algún color lo tiene, y al elegir un color que no lo tiene queda sin elegir. El selector de talle muestra siempre S, M y L: un talle sin fila en `variantes` o con stock 0 aparece tachado con "Sin stock" y no se puede elegir. El botón deshabilitado dice qué falta: "Elegí un color y un talle", "Elegí un color" o "Elegí un talle"; si ningún color tiene stock dice "Sin stock". La confirmación nombra prenda, color y talle. En celular el botón queda fijo abajo.

Carrito en el navegador: "Agregar al carrito" guarda en `localStorage` (clave `sisa-carrito`) solo `{ producto_id, variante_id, cantidad }` (la variante ya identifica color y talle), sin precios ni datos de la clienta; suma de a una unidad sin pasar el stock que mostró el catálogo, y confirma en texto. Ese stock es informativo: el servidor lo vuelve a verificar al crear el pedido (§7.1). Lógica en `web/js/carrito-logica.js`.

Carrito (`web/js/carrito.js`): el header de cada página muestra "Carrito" con la cantidad de unidades guardadas. Al tocarlo se abre "Tu carrito", panel lateral en escritorio (desde 768 px) y pantalla completa en celular. Cada vez que se abre pide la acción `catalogo` y cruza el carrito con ella: foto, nombre, color, talle, precio y stock salen del catálogo, nunca del navegador. Cada prenda muestra foto, nombre (link a la ficha), color y talle ("Negro · Talle M"), precio, cantidad con − y + entre 1 y el stock, y "Quitar". Si una cantidad guardada pasa el stock, se baja al stock y se avisa; si la prenda o el talle ya no está o no tiene stock, sale como "Sin stock: quitala del carrito" y no suma al subtotal. Debajo de las prendas va "Envío": campo "Código postal" con "Calcular" (también con Enter), que pide la acción `envio` y muestra las opciones como radios con nombre, precio ("Sin cargo", el monto o, en la moto, "A convenir") y detalle (cuándo está listo el retiro; en la moto, la zona, que llega en 24/48 h, que es a convenir por WhatsApp y que se paga aparte). El navegador solo acepta la moto con precio 0 y `a_convenir: true`, y nunca le suma un precio. Un CP mal formado muestra el error en texto debajo del campo sin consultar al servidor. El resumen muestra subtotal, envío ("Elegí una opción" hasta elegir) y total; el total aparece recién con una opción elegida. Con la moto, el envío dice "A convenir", el total es solo el de las prendas y debajo dice "El envío en moto se paga aparte: el costo lo arreglamos por WhatsApp." (#30). Todo es informativo (§7.1). El navegador guarda en `sessionStorage` (clave `sisa-envio`) solo `{ cp, opcion }`; al volver a abrir el carrito recalcula ese CP con los precios del servidor. Otro CP borra la opción elegida. Lógica en `web/js/envio-logica.js` y pantalla en `web/js/envio.js`. Sin prendas muestra "Tu carrito está vacío" y "Ver prendas". Debajo del resumen va "Iniciar compra", que lleva al checkout; si alguna prenda no tiene stock, el botón queda deshabilitado y dice "Quitá las prendas sin stock para seguir". `prendas.html#carrito` abre el panel al cargar.

Checkout (`web/checkout.html`): header solo con el logo (arriba, la franja del botón de arrepentimiento, y abajo el pie, #16). Compra sin cuenta, en una columna con labels arriba y tres pasos: 1 Datos (nombre y apellido, email, teléfono con código de área y DNI de 7 u 8 números), 2 Envío (la misma calculadora del carrito, con la opción guardada en `sisa-envio` ya elegida y editable; si la opción es moto o correo a domicilio pide calle, altura, piso y depto opcional y localidad, con el CP del envío, que solo cambia calculando otro) y 3 Pago ("Pagás con Mercado Pago" y el botón "Pagar $ total"). Mientras falte algo el botón se ve deshabilitado y dice qué falta ("Completá email, DNI y dirección"); al tocarlo muestra todos los errores en texto debajo de cada campo y lleva el foco al primero. Los errores de un campo aparecen al salir de él si ya escribió algo; los de campos vacíos, al tocar el botón. Enter en un campo no paga. El resumen (prendas con color, talle, cantidad y precio; subtotal, envío y total, con la moto igual que en el carrito) va a la derecha desde 1024 px y arriba, desplegable, en celular ("Ver resumen · $ total"), con el link "Modificar el carrito". Las prendas y precios salen de `catalogo` al abrir la página: las que se quedaron sin stock salen del carrito con un aviso y las cantidades que pasan el stock se bajan con aviso. Los datos de la clienta no se guardan en el navegador. Lógica en `web/js/checkout-logica.js` y pantalla en `web/js/checkout.js`.

Páginas del sitio estático: Inicio, Catálogo, Ficha de prenda, Carrito, Checkout, Pedido confirmado / pago rechazado, Cambios y devoluciones, Botón de arrepentimiento, Envíos, Nosotras. Diseño en Figma Make ("SISA Foundations y Home") con las guías de `/mnt/project-files/sisa/diseno/guidelines/`.

Portada, páginas informativas y pie (#16):
- Todas las páginas, también el checkout y la página del pedido, empiezan con una franja con el link "Botón de arrepentimiento" a `arrepentimiento.html`, antes del header, visible en la primera pantalla y sin registro (Disposición 954/2025, §8). Todas terminan con el pie: medios de pago (Mercado Pago: dinero en cuenta, transferencia, débito o crédito), Prendas, Envíos, Cambios y devoluciones, Botón de arrepentimiento, Nosotras, WhatsApp e Instagram @sisa.tienda. El pie lo dibuja `web/js/pie.js` con los datos de `web/js/contacto.js` (el WhatsApp de `config` está copiado ahí y en los links de las páginas; un test verifica que coincidan).
- Inicio (`index.html`): título "Prendas simples para todos tus días" [Maxi 03/12], texto de la marca, "Ver prendas" al catálogo, hasta 4 prendas con stock en el orden de la planilla (pide `catalogo`; si no carga o no hay prendas con stock, esa sección no aparece) y "Cómo comprar" (pago, envíos, cambios).
- Nosotras (`nosotras.html`): el texto "Nosotras" de la guía de marca.
- Envíos (`envios.html`): retiro sin cargo en Villa del Parque, listo en 24/48 h hábiles de lunes a viernes, con aviso por WhatsApp; moto en CABA y GBA en 24/48 h, a convenir por WhatsApp y pagada aparte; Correo Argentino a domicilio o sucursal con el precio que muestra el carrito por CP; pago con Mercado Pago, sin efectivo. Sin montos escritos: los precios salen siempre de `envio`.
- Cambios y devoluciones (`cambios.html`): el texto del cliente de `contenido/cambios.md` con el WhatsApp, y un link al arrepentimiento como derecho distinto.
- Botón de arrepentimiento (`arrepentimiento.html`): 10 días corridos desde que se recibe la prenda, sin registro, y la devolución corre por cuenta de SISA. "Pedilo acá" es el formulario de #17: número de pedido, nombre y apellido y email (el de la compra, si se acuerda), con los errores en texto debajo de cada campo (al salir de un campo con algo escrito, o todos al enviar, con el foco en el primero). Al enviarlo llama a la acción `arrepentimiento` y muestra en la misma pantalla "Registramos tu solicitud" con el código: así SISA informa el código por el mismo medio y en el momento, dentro de las 24 h que pide la Disposición 954/2025 (§8). No se le manda mail a la clienta (§5). Si el pedido no existe, lo explica y deja corregir; si el servidor falla, ofrece WhatsApp. Debajo, "Otras formas de pedirlo": WhatsApp con el número de pedido (link con texto armado, sin datos de la clienta) o Instagram; por esas vías SISA manda el código a mano dentro de las 24 h. Los datos del formulario no van en la URL, la consola ni el almacenamiento del navegador. Lógica en `web/js/arrepentimiento-logica.js` (nombre y email con `checkout-logica.js`) y pantalla en `web/js/arrepentimiento.js`. Textos pendientes de revisión profesional (§8, §9 pregunta 4 para el cliente).
- Los textos de las páginas están en el HTML: las claves `instagram`, `texto_cambios` y `texto_arrepentimiento` de `config` todavía no se usan.

---

## 5. Qué NO hace este sistema (para el 15/12)

- No tiene cuentas de clientas ni login: se compra como invitada [Maxi 25/11, alcance mínimo].
- No es multi-vendedor: sin alta de vendedoras, comisiones ni catálogos separados [Maxi 24/11].
- No tiene panel propio: los pedidos se ven en la planilla. El panel con estados queda para después del 1/1 [Maxi 25/11].
- No manda mails a la clienta: Mercado Pago manda su comprobante. Mails propios a la clienta quedan para después. El aviso de "pedido listo para retirar" lo mandan las dueñas por WhatsApp, a mano [Cliente 01/12].
- No cotiza en línea con Correo Argentino ni Andreani: el correo usa precio fijo de la tabla [Maxi 25/11]. Los envíos por correo salen con la cuenta propia de MiCorreo de las dueñas [Cliente 02/12]; la cotización en línea es #19.
- No acepta efectivo al retirar ni pagos fuera de Mercado Pago, salvo el envío en moto, que es a convenir y se arregla por WhatsApp fuera del sistema [Maxi 02/12]. Dentro de Mercado Pago se aceptan dinero en cuenta o transferencia, débito y crédito [Cliente 01/12].
- No pide seña: sin pago no hay compra; se paga el total al comprar [Maxi 27/11].
- No tiene cupones, reseñas, cuotas destacadas, envío gratis por monto, buscador avanzado ni contadores de urgencia.
- No sincroniza stock con Facebook Marketplace: si una prenda se vende ahí, las dueñas la bajan a mano en la planilla [Maxi 27/11].
- No emite facturas: por ahora no van a facturar [Cliente 02/12].
- No muestra fotos con modelo hechas con IA: por ahora, fotos de proveedores [Maxi 24/11].

---

## 6. Stack

- **Frontend:** HTML, CSS y JavaScript sin build, en GitHub Pages [Maxi 24/11, opción A].
- **Backend:** Google Apps Script (Web App) [Maxi 24/11].
- **Base de datos:** planilla de Google, una por ambiente [Maxi 24/11].
- **Auth:** ninguna para clientas. Las dueñas editan la planilla con su cuenta de Google.
- **Pagos:** Mercado Pago Checkout Pro; credenciales de prueba en el ambiente de pruebas [Maxi 24/11].
- **Email:** `MailApp` de Apps Script. Por ahora la planilla y el script son de la cuenta de Google de Maxi [Maxi 27/11]; antes de producción conviene pasarlos a una cuenta de SISA.
- **Hosting y dominio:** GitHub Pages [Maxi 24/11]. Dominio propio, que pagan las dueñas [Cliente 02/12]; propuesta: `.com.ar` en NIC Argentina con DNS en Cloudflare. **[A validar: cliente]** nombre y titular del dominio (CUIT y Clave Fiscal nivel 2).
- **Repo:** organización nueva en la cuenta personal de Maxi (malbeldas), con `base/` de malbeldas/prompts (guardas y `revisor-riesgo`) desde el día 1 [Maxi 24/11 y 27/11]. Público, para publicar el sitio con GitHub Pages: nada del repo es secreto (§7.3) [Maxi 03/12]. El sitio se publica desde `web/` con `.github/workflows/pages.yml` y el ambiente se arma con el README (#35). Un solo sitio de GitHub Pages sirve los dos ambientes (#18): producción en la raíz (con el dominio propio) y pruebas en `/pruebas/`. `scripts/armar-sitio.js` copia `web/` a cada lugar y escribe su `js/config.js` con la `apiUrl` de `ambientes.json` (no es secreta) y el ambiente; corta sin publicar si los dos ambientes apuntan al mismo Web App. El sitio de pruebas muestra arriba de todo "Ambiente de pruebas: los pagos no son reales y los pedidos no se envían.", guarda el carrito y el envío elegido con otra clave (`sisa-pruebas-carrito`, `sisa-pruebas-envio`) para que no se crucen con los de producción, y `robots.txt` pide no indexarlo. Producción es otra planilla, otro Apps Script y otra implementación, con credenciales reales de Mercado Pago (§7.3); los pasos están en el README. **[A validar: Maxi]** nombre de la organización y del repo.
- **Tests:** `node:test` para la lógica pura (precios, envío, carrito) y Playwright para el flujo de compra, como en catalogo-web [Maxi 27/11].

---

## 7. Reglas hard del proyecto

1. **El servidor es la única fuente de precio, envío y stock.** El Apps Script recalcula todo al crear el pedido; lo que manda el navegador solo indica qué se eligió.
2. **El stock se descuenta con `LockService` y solo cuando Mercado Pago confirma el pago,** consultando el pago a la API. Un pedido sin pago no reserva stock [Maxi 27/11].
3. **Secretos fuera del repo y de la planilla:** el access token de Mercado Pago va en las propiedades del script (`MP_ACCESS_TOKEN`, junto con `AMBIENTE` = pruebas | produccion, `SITIO_URL` y `WEBAPP_URL`, la dirección `/exec` del Web App del ambiente a la que Mercado Pago avisa los pagos). En pruebas solo se acepta una credencial de prueba (empieza con `TEST-` o es de una cuenta de prueba de Mercado Pago) y en producción al revés; si no coincide, no se crea el pedido. Las contraseñas de la página 10 de la guía de marca nunca se copian a ningún archivo.
4. **Datos de clientas** (nombre, email, teléfono, DNI, dirección) nunca en URLs, logs ni en la consola del navegador.
5. **Riesgo R2 con `revisor-riesgo` obligatorio antes del merge** en: carrito, checkout, pago, precios, stock, cálculo de envío, datos de clientas y secretos [Maxi 24/11].

---

## 8. Riesgos conocidos

- **Plazo:** 4 h por semana dan unas 12 h hasta el 15/12 [Maxi 24/11]. Cualquier pregunta del cliente que llegue tarde (pagos, envíos, variantes) frena el checkout.
- **Apps Script:** tarda más que un servidor propio y tiene cuotas diarias; aceptable con el volumen esperado al inicio. Si los pedidos crecen, se migra a Next.js + Supabase (opción B, descartada por plazo).
- **Moto a convenir:** las dueñas no quieren precio fijo para la moto [Cliente 02/12]. Maxi decidió cobrarla aparte [Maxi 02/12]: la clienta paga en Mercado Pago solo las prendas y el envío se arregla por WhatsApp, fuera del sistema. El pedido no refleja ese cobro, así que el carrito, el checkout y la página del pedido tienen que explicarlo bien (#30), y si la clienta no acepta el costo de la moto, el pedido ya está pago.
- **Precios de envío sin presupuesto real:** las referencias del PRD varían hasta 4 veces entre tiendas y mensajerías punto a punto. Sin presupuestos, la tabla de zonas no puede salir a producción.
- **Stock doble con Marketplace:** si se vende la misma prenda en los dos canales a la vez, una de las dos ventas falla y hay que devolver el dinero.
- **Cambios y arrepentimiento son cosas distintas.** La política de cambios de SISA es de 5 días con envíos a cargo de la clienta [Cliente 01/12]. El arrepentimiento por compra a distancia es otro derecho: según la Ley 24.240 art. 34, son 10 días corridos desde que la clienta recibe la prenda, y Tiendanube indica que el costo de devolución lo paga el vendedor. El botón hoy lo regula la Disposición 954/2025, que derogó la Resolución 424/2020: tiene que estar visible desde la primera pantalla, llamarse "Botón de arrepentimiento", no pedir registro, y SISA debe informar por el mismo medio, dentro de las 24 h, un código de la solicitud (el formulario de #17 lo muestra en el momento). Conviene que un profesional revise los dos textos antes del 1/1.
- **Webhook de Mercado Pago en Apps Script:** Apps Script no permite leer cabeceras, así que no se puede validar la firma `x-signature`. Se mitiga consultando siempre el pago a la API de Mercado Pago antes de marcarlo pagado. Además Apps Script no deja elegir el código HTTP de la respuesta (siempre contesta con una redirección), así que el webhook no puede pedirle a Mercado Pago que reintente un aviso que falló (lock ocupado, API caída); el pago queda sin registrar hasta el próximo aviso de ese pago. **[A validar: Maxi]** en el primer pago de prueba: que el aviso llegue al Web App y cuántas veces lo reintenta Mercado Pago. Las devoluciones y contracargos no cambian el pedido ni el stock: las manejan las dueñas a mano.

---

## 9. Pendientes / preguntas abiertas

### Resueltas el 27/11 (Maxi)
- Planilla, script y mail de aviso: cuenta de Google de Maxi por ahora.
- Repo: organización nueva en la cuenta personal de Maxi.
- Tests: `node:test` + Playwright.
- Stock: se descuenta solo cuando se confirma el pago.
- Cliente: no hay seña, se paga todo al comprar; tienen permiso del proveedor para usar sus fotos; si una prenda se vende en Marketplace, la bajan ellas de la planilla.

### Resueltas el 01/12 (cliente, vía Maxi)
- Talles: generalmente S, M y L.
- Pago: Mercado Pago (transferencia, débito y crédito); sin efectivo al retirar.
- Retiro en Villa del Parque: de lunes a viernes, listo en 24/48 h; avisan por WhatsApp cuando está armado.
- Cambios: 5 días desde que se recibe, sin uso, con etiqueta y en la bolsa SISA; se coordina por WhatsApp; los dos envíos los paga la clienta. Texto completo en `/mnt/project-files/sisa/contenido/cambios.md`.
- Mail de pedidos: sisa.tiendaweb@gmail.com.
- Envíos: moto en CABA y Gran Buenos Aires; Correo Argentino al interior, con la cuenta MiCorreo de las dueñas, a domicilio o sucursal, a cargo de la clienta. Referencia: el checkout de Amelí.

### Resueltas el 02/12 (cliente, vía Maxi)
- Colores: una misma prenda viene en varios colores y talles; se publica una vez y la clienta elige color y talle en la ficha (§3, #28).
- Moto: a convenir, llega en 24/48 h, cubre CABA y Gran Buenos Aires; no tiene precio fijo porque varía según el barrio. Maxi decidió el 02/12 que se muestra "A convenir por WhatsApp", no suma al total y se paga aparte (§3, #30).
- WhatsApp de la tienda: 11 6424 4895 (§3, `config`).
- Correo Argentino: con cuenta propia de MiCorreo de las dueñas.
- Factura: no van a facturar por ahora (§5).
- Dominio: quieren uno propio y lo pagan ellas (§6).

### Resueltas el 03/12 (Maxi)
- Título de la portada: "Prendas simples para todos tus días" (§4).
- Instagram de la tienda: @sisa.tienda (pie y páginas, §4).
- Textos de cambios y arrepentimiento: aprobados por Maxi; igual los tiene que revisar un profesional (pregunta 4 para el cliente, §8).

### Para Maxi
1. Nombre de la organización de GitHub y del repo.
2. Colores de error (#9A3B2E) y ok (#4F6B4A): son provisionales, la guía no los define.
4. Contraseñas en la página 10 de la guía: ¿les pedís a las dueñas que las cambien y las saquen del PDF?
5. Correo Argentino para el 15/12: ¿cotización en línea con la API de MiCorreo, o precio fijo y la API después? (decisión pendiente; #10 implementó el precio fijo de `config`, como dicen §5 y el issue)

### Para el cliente (Cintia y Sabrina) — bloquean el 15/12
1. Correo Argentino: ¿a nombre de quién (CUIT) quedó la cuenta de MiCorreo? Hace falta para pedir el acceso a la API con el formulario de Correo Argentino. Mientras tanto, ¿qué precio fijo cobramos por el correo a domicilio y a sucursal?
2. Medidas y peso aproximado del paquete típico (una prenda, dos prendas): el correo cotiza por tamaño y peso.

### Para el cliente — no bloquean el 15/12, sí la salida del 1/1
3. Dominio: ¿qué nombre quieren (por ejemplo sisa.com.ar, unos AR$ 8.500 por año) y quién figura como titular? Hace falta CUIT y Clave Fiscal nivel 2.
4. Revisión de los textos de cambios y arrepentimiento por un profesional (ver §8): lo están viendo [Cliente 02/12].

La lista completa de preguntas al cliente, incluidas las que no bloquean el 15/12, está en el PRD: https://claude.ai/artifact/SmqrLKZkfkJedjBc5GK8q3

---

## Apéndice — cuándo subir a `light`

Este spec cubre solo el alcance mínimo del 15/12. Se pasa a `SPEC-light` después del 1/1, cuando entren el panel con estados de pedido y los mails a la clienta. También si el proyecto pasa de 2 o 3 semanas de trabajo efectivo o si se suma otra persona al desarrollo.

---

*Este documento es la fuente de verdad del proyecto. Si el código contradice este spec, gana el spec o se actualiza el spec. Cada respuesta de Maxi o del cliente se incorpora acá y se saca de §9 antes de tocar código.*
