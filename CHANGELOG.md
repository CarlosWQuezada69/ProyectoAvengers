# TODO - Próxima sesión: Mejoras de calidad

> Estado actualizado tras la sesión de refactor: las tareas de calidad (OnPush, DomSanitizer, JSON.parse, confirm(), lógica de negocio en Application, encapsulación, Value Objects e integración de los mismos, centralización de DTOs y JWT en variables de entorno) están completadas. A continuación quedan las pendientes restantes.

## Historial de sesiones

### 2026-12-24 - Remediación de auditoría (seguridad, privacidad y calidad)

**Backend**
- Roles: jerarquía estricta, protección del último SuperAdmin, permisos filtrados y prohibición de elevar privilegios (CR-01/AL-01).
- Cuentas: bloqueo de usuarios inactivos/eliminados en login, refresh y cada petición JWT mediante `security_stamp`; revocación de sesiones en cambios sensibles; `logout-all`.
- Tokens: refresh/reset/cambio de correo almacenados como hash SHA-256; validación de refresh tolerante a concurrencia; limpieza de tokens expirados.
- Correo: normalización y unicidad insensible a mayúsculas (`lower(email)`); confirmación de cambio de correo por `POST` autenticado y con token por hash; sin token en la respuesta.
- Uploads: validación por firma mágica y lista blanca jpg/jpeg/png/webp; nombre aleatorio; CSP sandbox, `nosniff` y borrado canonicalizado contra path traversal.
- Protección: rate limiting particionado por IP/usuario, CORS con credenciales, HSTS/HTTPS en producción, ForwardedHeaders, cabeceras CSP y `Cache-Control: no-store` en auth/perfil, fail-fast si falta SMTP o configuración obligatoria en producción.
- Analítica: lista blanca de páginas, validación de producto, claves tolerantes a `_` y zona horaria de negocio `America/Santo_Domingo`.
- Auditoría: redacción de PII/valores sensibles, registro de valores estructurados, filtrado por jerarquía del actor y `BusinessRuleException` sin filtrar detalles internos.
- Cotizaciones: registro centralizado con UUID y número secuencial único (`COT-AAAA-####`), endpoint `POST /api/v1/quotes` y migración `AddQuoteRegistry`.
- Migración `SecurityHardening` (stamps, índices únicos, metadatos de sesión, ampliación de tokens).

**Panel administrativo**
- Access token solo en memoria, refresh por cookie `HttpOnly`, interceptor con `refresh$` compartido, guards que verifican `/auth/me` y `exp`, logout real y cierre de todas las sesiones.
- Inter que antes se cargaba de Google Fonts ahora es `@fontsource/inter` autoalojado; CSP y `Referrer-Policy` en `index.html`.

**Tienda**
- Inter autoalojado, sin scripts inline (preferencias de accesibilidad movidas al bundle) y CSP en `index.html`.
- Páginas reales de Aviso legal, Privacidad y Cookies (Ley 172-13, 126-02 y 358-05), enlaces corregidos en el footer y banner de consentimiento de analítica con lista blanca de rutas.
- Cotizaciones numeradas por el servidor (UUID + secuencia única) en lugar de `localStorage`; se conservan solo los datos por defecto no sensibles.

**Calidad y gobierno**
- 63 pruebas xUnit en verde; `npm run build` y `npm audit --omit=dev` sin vulnerabilidades en ambos frontends.
- CI `.github/workflows/ci.yml` con builds, tests, SCA NuGet, CodeQL y Gitleaks; `SECURITY.md` y `REMEDIACION-2026-12-24.md`.
- Dependencias actualizadas (.NET 8.0.34/8.0.11/System.Text.Json 8.0.6; Angular 22.3.x; zod 4.6.7).


### 2026-12-23 - Auditoría funcional completa (tienda, panel y API) y correcciones

**Backend (API)**
- Restricciones de producto: `config` se persiste/devuelve como string JSON (el panel enviaba un objeto y se guardaba doblemente serializado). Se mantiene `string` en el contrato.
- Fechas UTC: nuevo `UtcDateTimeUtils.Normalize` interpreta fechas sin zona (`YYYY-MM-DD` desde inputs `date`) como UTC y convierte `Local` a UTC. Aplicado a restricciones de producto, slider y filtro de auditoría (`from`/`to`; `to` con hora 00:00 incluye el día completo). Evita errores 500 de Npgsql en columnas `timestamptz`.
- Imágenes de producto: al eliminar la imagen principal, la siguiente pasa a serlo automáticamente; al reordenar se garantiza una única imagen principal y órdenes coherentes (`ProductImage.UpdateOrder/SetPrimary`).
- Tests de validadores: casos `AllowedTaxRate_Passes`/`InvalidTaxRate_Fails` corregidos (xUnit convertía `double` de `InlineData` a decimal inexacto); ahora usan strings + `decimal.Parse` invariante. Suite unitaria: 36/36.

**Panel administrativo**
- `product-form`: `ProductRestriction.config` tipado como `string`; al abrir se formatea el JSON sin doble codificación; al guardar se valida que sea un objeto JSON válido (toasts de error), se envía `config` como string y fechas vacías como `null`; manejo de error al eliminar restricciones; `ChangeDetectorRef.markForCheck` en todos los callbacks HTTP.
- `profile`, `change-password`, `confirm-email`: `markForCheck` en callbacks HTTP (con `OnPush` la UI no refrescaba campos ni reactivaba botones tras error).
- `product-form` (imágenes): al eliminar se recarga la lista desde la API (la imagen principal se recalcula en backend); `markForCheck` en subida, principal y eliminación.
- Dashboard: si el usuario no tiene `stats.view` se muestra «Sin acceso a estadísticas» en lugar de lanzar peticiones y acumular toasts de «No tienes permiso».

**Verificación**
- Navegador: tienda completa; panel (login, dashboard, categorías, productos CRUD + imágenes + restricciones con JSON/fechas, slider CRUD, usuarios CRUD, roles y permisos, auditoría con filtros de fecha, configuración, perfil, cambio de contraseña, Acerca de con galería, recuperación/restablecimiento de contraseña, confirmación de correo con token inválido, guard de permisos con usuario limitado).
- `npm run build` del panel OK; `dotnet test` (unitarios) 36/36; residuos de pruebas eliminados de BD y uploads.
- Observación corregida después: `POST /api/v1/account/change-email/request` con el mismo correo propio (comparación normalizada sin mayúsculas/espacios) ahora devuelve 400 con detalle «El nuevo correo debe ser diferente al correo actual.» y no crea solicitud ni envía correo; el panel muestra el mensaje del backend.
- Tests de integración: 50/50 (36 unitarios + 13 integración + 1 nuevo de correo actual). Se añadió en `CustomWebApplicationFactory` un `IStartupFilter` solo para runtime .NET 9+ que sustituye la feature de respuesta por `StreamResponseBodyFeature` (TestHost 8.0.4 no implementa `UnflushedBytes` exigido por System.Text.Json en runtime nuevo).
- Limpieza de residuos QA previos de la BD local: producto `QA-001`, usuarios `qa.temporal@example.com` y `test.*@example.com`, sus tokens/roles/auditoría y la fila de analítica `ruta-inexistente-xyz`. BD: 15 productos, 1 usuario, 1 rol.

### 2026-09-22 — Integración tienda ↔ panel admin, stats de vistas y carrito-cotización
> Commit: `3838d0d`

**Backend (API)**
- Slider: uploader conectado para crear y reemplazar imágenes desde el panel (`PUT /api/v1/admin/slider/{id}` acepta `IFormFile? image` + `[FromForm]`; `SliderItem.UpdateImage`).
- Stats de vistas por página (sin ventas): entidad `PageViewDaily` + configuración + migración `AddPageViewStats` aplicada; `TrackPageView` en `IViewTracker`/`InMemoryViewTracker` con flush a `page_view_daily`; endpoint público `POST /api/v1/analytics/page-view`.
- Fix de bug pre-existente: el `CancellationToken` se pasaba como parámetro SQL, por lo que las vistas de producto nunca se persistían (corregido en los upserts).
- Stats redefinidas: eliminados `TotalOrders`, `MonthlyPurchases` y `TopSellers`; nuevas `DailyViewsStat`, `PageViewsStat`, `TodayPageViews`, `MonthlyPageViews`.
- Settings: `PublicKeys` ampliado con `rnc` y `address`. Tests: 28/28 en verde.

**Panel administrativo**
- Dashboard: gráfico donut (visitas por página, SVG) y de barras (últimos 7 días); KPIs actualizados; eliminada la tarjeta "Más vendidos".
- Slider: subir/reemplazar imagen correctamente (crear y editar) con previews.
- Pipe `assetUrl` (`core/utils/asset-url.ts` + `core/pipes/asset-url.pipe.ts`) aplicado a slider-list, product-form y product-list.
- Settings → Legal: campos **RNC** y **Dirección**.
- Sobre nosotros: módulo de administración de la página "Acerca de".

**Tienda (Vista-clientes)**
- Tracking de vistas de página por navegación (`app.ts` → `sendPageView`; `catalog.service.trackPageView`).
- Header: eliminada la barra de búsqueda (la búsqueda vive en el catálogo). Logo + carrito + menú.
- Footer: enlace discreto al panel (icono de escudo, `target=_blank`) que se oculta si `adminUrl` está vacío.
- Carrito como cotización: botón **"Imprimir cotización (PDF)"** con plantilla imprimible (`@media print`): logo, nombre de empresa, RNC, dirección, N.º de cotización, fecha, tabla de artículos (cantidad, precio unitario, total), subtotal y nota "sin valor de pago". WhatsApp queda como acción secundaria.
- Icono `printer` añadido al set de iconos.
- `PublicSettings`: nuevos campos `rnc` y `address`; environments con `adminUrl` (dev `http://localhost:4200`).
- SEO: servicio que aplica título/descripción por navegación.

**Verificación**: builds OK (backend, panel y tienda); migración aplicada y tabla `page_view_daily` verificada; stats verificadas end-to-end; push a GitHub `3838d0d`.

### 2026-09-23 — Slider con imágenes, formato RD, seeder demo y animaciones fluidas
> Commits: `d0b4d6c`, `3fae817`, `03ba40f`

**Tienda (Vista-clientes)**
- **Hero del slider corregido**: la imagen del slide no se veía porque `z-index: -1` la pintaba detrás del fondo del hero. Ahora se apilan imagen (z-index 0) → velo (1) → texto (2), con velo oscuro uniforme sobre toda la imagen (antes quedaba a la mitad) y texto siempre legible.
- Intervalo del carrusel a **8 s** por slide (antes 6 s).
- Slider con **4 slides con imagen**: la cargada por el usuario + 3 fondos de muestra generados con ImageMagick (oro, rosado, platino) asociados por API a las slides del seed.
- Slug en el formulario de producto: label "URL del producto (slug)", placeholder y hint explicativo (componente `app-input` con nuevo `hint`).

**Panel administrativo**
- Formato de fecha RD: locale `es-DO` registrado (`main.ts` + `LOCALE_ID`) y etiquetas del gráfico de stats en cultura `es-DO` (`StatsService` → "jue 17/09"…).
- Fix TS7053: el FormGroup de Settings incluye ahora `rnc` y `address`.

**Backend / datos**
- `DateTime?` nullable en slider (sin fechas obligatorias); se verifica por API que subir imagen (200) y borrar (204) funcionan y eliminan el archivo.
- **Seeder de datos demo solo en Development** e idempotente: catálogo (3 categorías + 5 productos en DOP), settings con 10 claves por defecto (incluye RNC/dirección) y 3 slides sin imagen; limpieza de 7 imágenes huérfanas en `uploads/slider`.

**Animaciones fluidas (tienda + panel)**
- Directiva `[reveal]` (IntersectionObserver) compartida con variantes `up/left/right/fade/scale` y `revealDelay`; aplicada a home, catálogo, detalle de producto, about, 404 y footer (tienda) y a dashboard, productos, slider, usuarios, categorías y settings (panel).
- Utilidades CSS globales `.anim-*` y `.stagger` (aparición en cascada) con `prefers-reduced-motion` respetado.
- Panel: se retiran las View Transitions API (ocasionaban un **flasheo blanco** al navegar en dark mode con `backdrop-filter`); se mantiene el fade de ruta (`pageFadeIn`) + reveals.

**Verificación**: builds OK (backend con 28/28 tests, panel y tienda); slider con 4 ítems verificado por API; navegación del panel probada con Chromium sin recargas ni parpadeo; push `03ba40f`.

### 2026-12-11 — Cotización en PDF real (jsPDF) y fix de filtros en móvil

**Tienda (Vista-clientes)**
- Se reemplazó la plantilla HTML imprimible de la cotización (se perdía al cerrar el carrito por estar dentro de `@if (isOpen())`) por un **PDF real generado en el navegador** con `jsPDF` + `jspdf-autotable` + `qrcode`.
- El PDF (tamaño carta) incluye:
  - Encabezado con logo, nombre comercial, razón social, RNC, dirección, teléfono/WhatsApp, correo y web/redes.
  - Número secuencial `COT-AAAA-0001`, fecha, vigencia, moneda (DOP/USD) con tasa, referencia y tipo de cliente.
  - Datos del cliente: nombre/razón social, RNC/cédula, contacto, dirección, teléfono y correo.
  - Tabla con código/SKU, descripción, cantidad, unidad, precio unitario, descuento, ITBIS e importe.
  - Totales: subtotal, descuentos, monto gravado, monto exento, ITBIS (18 %, 16 % y exento por línea) y total general.
  - Total en letras, condiciones comerciales, notas y datos bancarios.
  - Cláusulas legales: no es comprobante fiscal, Ley 172-13 y aceptación electrónica Ley 126-02.
  - Bloque de aceptación (nombre, firma, sello, fecha) y QR con enlace de aceptación por WhatsApp.
- Reglas aplicadas: consumidor final con ITBIS incluido (Ley 358-05); empresa con ITBIS discriminado; agente de retención con nota de retención. Los datos faltantes se imprimen entre corchetes `[...]`.
- Nuevo `QuoteDialogComponent` (ReactiveForms) con totales en vivo, descuento e ITBIS editables por producto, validación de tasa USD y diseño responsive.
- Formulario simplificado: para **consumidor final** solo pide nombre, teléfono/WhatsApp y correo; RNC/cédula, dirección y persona de contacto quedan en un desplegable opcional. Referencia, vendedor, condiciones comerciales y datos bancarios pasan a **Opciones avanzadas** (plegadas por defecto).
- Bloque **Emisor** de solo lectura en el diálogo con los datos de empresa que se imprimirán en el PDF y enlace a Ajustes.
- En el PDF, el consumidor final ya no muestra corchetes de RNC, dirección o contacto si están vacíos, ni datos bancarios cuando no aplican.
- La numeración se guarda en `localStorage` y solo avanza cuando el PDF se genera correctamente.
- `jsPDF`, `autotable` y `qrcode` se cargan de forma diferida para no inflar el bundle inicial (se eliminó la advertencia de presupuesto de 500 kB).
- Fix móvil del catálogo: en la barra de filtros en columna, `.filters__search` conservaba `flex: 1 1 280px`, lo que producía un buscador de ~280 px de alto. Ahora usa `flex: 0 0 auto; width: 100%` y el resto de filtros ocupa el ancho disponible.
- Se añadió el icono `download` y se retiraron `printQuote`, la plantilla `.quote-print` y su CSS de impresión.

**Verificación**
- `npm run build` OK. PDF probado con consumidor final (ITBIS incluido) y con empresa + USD + 3 líneas (ITBIS 18 %, 16 % y exento, descuentos 10 %, 0 % y 5 %): los totales cuadran al centavo y el total en letras corresponde.
- Capturas a 400 × 614 del catálogo y del diálogo de cotización: buscador y formulario ya no se deforman.
- Datos pendientes de completar en Settings: logo, web/redes, razón social real y datos de contacto reales (RNC y teléfonos actuales son demo). La numeración es local al navegador; si se requiere numeración oficial habría que generarla en el backend.

### 2026-12-11 — Pulido visual de la tienda: header, hero, catálogo y ficha de producto

**Tienda (Vista-clientes)**
- **Header rediseñado** en una sola fila (logo · navegación centrada · acciones): `Productos` agrupa las categorías en un desplegable y se retiraron `Inicio` (lo cubre el logo) y `Colecciones` como ítem aparte.
- El logo y el padding se encogen al hacer scroll (`is-scrolled`) y el header se mantiene sticky; `--header-h` quedó en `84px` y `html` usa `scroll-padding-top` para que los enlaces a anclas (p. ej. `/#contacto`) no queden bajo el header.
- Desplegable de `Productos`: apertura inmediata al hover/click, cierre diferido de 180 ms para cruzar al panel sin parpadeos, soporte de teclado/foco, puente invisible, dos columnas con `minmax(0, 1fr)` y descripciones limitadas a 2 líneas para que ningún texto se salga.
- **Hero rediseñado**: escena abstracta (sin imagen), kicker, título con palabra destacada, descripción y CTA escalonados; dots con progreso, pausa/reanudación al interactuar, swipe táctil y `prefers-reduced-motion`. Se añadió un ajuste para pantallas bajas y se verificó que el kicker ya no se recorta bajo el header a 390, 1440 y 1920 px.
- Se eliminó el enlace secundario `Ver catálogo` del hero para dejar una sola llamada a la acción.
- **Catálogo**: nueva barra de filtros con etiquetas (`Buscar`, `Categoría`, `Ordenar`, `Disponibilidad`) alineadas a una misma línea base; buscador tipo píldora con botón integrado, selects con chevron propio, switch de disponibilidad y botón `Limpiar`; distribución en 4 columnas en escritorio y 2 en móvil, sin desbordes.
- **Tarjetas de producto**: overlay `Ver pieza` al hover, etiqueta de categoría, precio actual/comparativo y nota `ITBIS incluido`.
- **Ficha de producto editorial**: galería grande con badges (`-X%`), contador y miniaturas; panel de información sticky con colección, título, precio final y comparativo, descripción, datos (referencia y colección), compra (cantidad y CTA), WhatsApp contextual, condiciones de envío/garantía y tarjetas de confianza. Responsive de una columna en móvil, sin desbordes horizontales.
- La directiva `reveal` usa un umbral más tolerante (`0.01`, margen inferior `-48px`) para que el contenido no se quede oculto tras recargas o saltos de scroll.
- El logo/imagen de producto 404 cae al placeholder con fade-in y reintento al cambiar de URL.

**Panel administrativo**
- Tablas con scroll horizontal y paginación táctil; precios con `CurrencyPipe`; formularios de usuario/producto y ajustes responsive.
- Miniaturas del slider con placeholder cuando no hay imagen y vista previa 16:9.

**Backend**
- Se eliminó `[ResponseCache]` de los GET públicos (categorías, productos, slider, about): era la causa de las respuestas cacheadas que hacían desaparecer categorías recién creadas.
- `LocalFileStorage.SaveAsync` sanea el nombre con `Path.GetFileName` antes de escribir en `uploads`.
- `UserService.DeleteAsync` limpia los roles del usuario antes del `SoftDelete`; `RolesController` responde `409` al intentar borrar un rol con usuarios asignados.
- Tracking de vistas normalizado: `/acerca` → `about`, `/productos/:slug` → `product` y `#contacto` → `contact`; `StatsService` unifica además claves históricas (`acerca`, `#contacto`) para que el panel no muestre filas duplicadas.

**Verificación**
- `npm run build` OK en tienda y panel (sin warnings de presupuesto de estilos; los umbrales de advertencia se ajustaron a 12 kB, por debajo del error de 16 kB); backend compila y **28/28 tests** en verde con el SDK 8 aislado.
- Pruebas en navegador real (Brave): hero y dropdown a 1920/1440/390 px, ficha de producto en escritorio y móvil, filtros del catálogo, ancla `/#contacto`, cotización PDF y API pública.
- Dashboard del panel verificado tras normalizar el tracking: Inicio, Catálogo, Contacto, Acerca de y Detalle de producto, sin filas duplicadas.
- Pendiente de contenido real en Settings: logo, redes, razón social y datos de contacto (RNC y teléfonos siguen siendo demo).

### 2026-12-11 — Responsive móvil/tableta y recuperación de contraseña

**Tienda (Vista-clientes)**
- Header: la navegación de escritorio ahora se muestra desde **901 px** y por debajo se usa el botón de menú. Antes el corte estaba en 1024 px y en tablet horizontal el menú móvil aparecía aunque hubiera espacio para la navegación completa.
- Menú móvil alineado con el escritorio: `Productos` es un acordeón con las categorías y la opción **Ver todo el catálogo**; se retiraron `Inicio` y el acordeón `Colecciones` independiente. El chevron rota al abrir.
- Catálogo: 4 columnas en escritorio, **3 columnas entre 901–1024 px** y 2 por debajo. Se comprobó que el precio comparativo no se desborda en 641, 768, 901 y 1024 px.
- Ficha de producto: galería limitada a **520 px** en pantallas ≤960 px para que el panel de información gane protagonismo en tablet; se mantiene una columna en móvil sin overflow.

**Panel administrativo**
- Sidebar cerrada por defecto en móvil/tableta (≤768 px), **riel colapsado entre 769–1100 px** y abierta en escritorio amplio; se ajusta al cruzar el breakpoint.
- La marca de la sidebar hace salto de línea en móvil y ya no se trunca (`THE AVENGERS JOYERIA`); en teléfonos ≤480 px la sidebar ocupa el ancho completo.
- Dashboard sin scroll horizontal a 360/390 px: `.charts-grid` usa `minmax(0, 1fr)`, las tarjetas permiten encogerse (`min-width: 0`) y las etiquetas de los días pasan a dos líneas.
- **Fix del gráfico de barras**: los grupos no tenían altura (el contenedor alineaba al final), por lo que las barras quedaban en 0; ahora los grupos se estiran y se ven las visitas de los últimos 7 días.
- Verificado que las tablas de productos, categorías, slider, usuarios, roles y auditoría hacen scroll dentro de `.table-scroll` sin desbordar la página.

**Autenticación (panel)**
- `ForgotPasswordComponent` y `ResetPasswordComponent` usaban `OnPush` con campos planos mutados en los callbacks HTTP; el botón quedaba en “Enviando…” y no aparecía el enlace de recuperación. Se migraron a `signal()` y se verificó el flujo completo.
- En Development sin SMTP el enlace de restablecimiento se muestra en pantalla (MockEmailSender); en producción requiere `Email:SmtpHost`/`Email:SmtpUser` o las variables `EMAIL_SMTP_*` para enviarlo por correo.
- Probado: solicitar enlace → abrir con token → establecer nueva contraseña → login correcto. Se restauró `Admin123!` al finalizar.

**Verificación**
- `npm run build` OK en tienda y panel (la advertencia de `qrcode` CommonJS es informativa y corresponde al PDF de carga diferida).
- Navegador real a 390/768/1024 px: sin overflow horizontal en home, catálogo, detalle, acerca, carrito, dashboard, productos, categorías, slider, settings, about, usuarios, roles y auditoría.

### 2026-12-13 — Correos HTML y seguridad en la recuperación de contraseña

**Backend**
- **Correo HTML con branding**: nueva plantilla `EmailTemplates` (tablas + estilos inline para Gmail/Outlook/móvil) con el wordmark de The Avengers Joyeria, paleta negra/dorada, botón **Restablecer contraseña**, enlace de respaldo y aviso de vigencia de 1 hora. El nombre comercial se toma de `site_settings.business_name`.
- **Invalidación de tokens anteriores**: al solicitar un nuevo enlace se marcan como usados todos los tokens activos de la cuenta, de modo que solo el último enlace puede restablecer la contraseña.
- **Correo de confirmación**: después de cambiar la contraseña se envía un segundo correo HTML con la fecha del cambio (es-DO) y una advertencia por si no fue el usuario.
- El correo se normaliza (`Trim` + minúsculas) en `ForgotPasswordAsync`, igual que en el login.
- El límite de intentos de `Auth` ahora es configurable (`RateLimiting:AuthPermitLimit`, por defecto 10/min) para no bloquear la batería de pruebas.

**Panel administrativo**
- La pantalla de recuperación indica que se revise la carpeta de spam, que el enlace vence en 1 hora y que solo puede usarse una vez.

**Verificación**
- Backend compila y **30/30 tests** en verde con el SDK 8 aislado (nuevos tests: invalidación del token anterior, cambio de contraseña con token válido, correo HTML de recuperación y correo de confirmación).
- Prueba end-to-end contra PostgreSQL real: dos solicitudes seguidas → el primer token responde **400**, el segundo **200**, login con la contraseña restablecida **200**. Los dos correos HTML quedaron registrados por `MockEmailSender` (sin SMTP configurado).
- Para envíos reales sigue haciendo falta configurar `Email:SmtpHost`/`Email:SmtpUser` (o `EMAIL_SMTP_*`) y `App:FrontendUrl` con el dominio de producción.

### 2026-12-13 — Inicio en la navegación y referencia oculta en la tienda

**Tienda (Vista-clientes)**
- Se restauró **Inicio** como primer enlace de la navegación de escritorio y del menú móvil, con estado activo y coincidencia exacta para que no se marque en las demás rutas.
- Verificado a 901, 1024 y 1440 px: la navegación (Inicio · Productos · Acerca de · Contacto) no se solapa con el logo ni con el carrito/menú. En móvil el menú muestra Inicio, Productos, Acerca de y Contacto sin overflow.
- La ficha de producto ya no muestra el bloque **Referencia / SKU** al público; solo queda la colección. El SKU sigue disponible en el panel y en la cotización PDF.

### 2026-12-13 — Cotización solo para consumidor final y empresa

**Tienda (Vista-clientes)**
- Se eliminó la opción **Agente de retención** del diálogo de cotización. Ahora solo quedan **Consumidor final** y **Empresa**, con el selector en dos columnas en escritorio y una en móvil.
- El tipo `QuoteCustomerType` quedó en `'final' | 'business'`; el PDF ya no imprime la etiqueta "Empresa / agente de retención" ni la nota de retención de ITBIS.
- Se mantiene el comportamiento existente: consumidor final con ITBIS incluido y empresa con ITBIS discriminado por producto.
- Verificado en navegador real a 1440 y 390 px: dos opciones, sin textos de agente/retención, sin overflow horizontal en el diálogo.

### 2026-12-17 — Rediseño de formularios, contacto/redes múltiples, PDF robusto y pulido de marca

**Panel administrativo**
- Sistema global de formularios en `styles.scss` (`.form-page`, `.form-layout`, `.form-section`, `.form-grid`, `.field`, `.form-actions-bar`): jerarquía clara, ayudas por campo y una única barra de acciones al final (apilada a ancho completo en móvil, sin sticky).
- Ajustes, Producto, Usuario y Acerca de rediseñados con el sistema compartido; nuevo componente `app-textarea`; configuración con un solo botón **Guardar cambios**.
- Fix CVA con `OnPush`: `ChangeDetectorRef.markForCheck()` en `writeValue` de `app-input`, `app-select` y `app-textarea`.
- Logo del panel sin desbordamiento; branding aplicado desde Ajustes con fallback.
- Contacto: `FormArray` de correos y teléfonos (`{value, showOnQuote}`), con opción por ítem de aparecer en la cotización; el primero se sincroniza a `contact_email`/`contact_phone`.
- Redes: Instagram, Facebook, TikTok y YouTube fijas con casilla `quote_*`, más filas dinámicas nombre/URL/`showOnQuote`; se guardan en `social_links` como array JSON `[{name,url,showOnQuote}]`.

**Backend (API)**
- `SettingsController` expone `contact_emails` y `contact_phones` entre las claves públicas.

**Tienda (Vista-clientes)**
- Store parsea `social_links` en formato array y también el formato antiguo; icono de respaldo `link` para redes nuevas (p. ej. Pinterest).
- Branding, contacto y redes consistentes con el panel; WhatsApp funcional con mensaje contextual y enlaces limitados en el PDF.
- Se eliminó el enlace **Editar en Ajustes** del diálogo de cotización; la tienda ya no ofrece accesos al panel desde la cotización (se conserva el icono discreto del footer cuando `adminUrl` está configurado).
- Brillo parpadeante en blanco y dorado (intensidad atenuada) con rebote elástico al hover en el logo y texto de marca (header/footer de tienda, sidebar/login del panel), respetando `prefers-reduced-motion`.
- Texto de marca en dorado con ligero efecto 3D: la cara conserva el degradado dorado y la capa trasera/extrusión es blanca (tienda y panel).
- Fix en gestión de usuarios: `UserService` calcula `GetHighestRoleLevel` (nivel 0 si el usuario no tiene roles) para que un SuperAdmin pueda eliminar/editar cualquier otro usuario, incluido `Test SinRol`, que antes fallaba con 409 `Sequence contains no elements`. Se bloquea la autoeliminación con un mensaje claro, se oculta la papelera del usuario actual, se muestra toast al eliminar y el formulario de edición marca los roles actuales del usuario.

**Cotización PDF (jsPDF) robusta**
- Totales y "Total en letras" medidos con la fuente real antes de paginar; bloque de cierre medido con alturas reales (sin `150` fijo); aceptación con `ensure()` dinámico.
- Fuente fijada antes de `splitTextToSize` en totales, condiciones, notas y cláusulas (sin desbordes a la derecha); columnas de tabla suman 187.9 mm.
- Encabezado acotado (máx. 2 valores y 2 líneas por grupo de contacto; 6 líneas máx.), con `joinLimited`/`shorten`/`fitLines`; si hay datos pero ninguno marcado, se omite la fila.
- Caja del cliente con separación vertical corregida (consumidor final y empresa) y enlace de aceptación por WhatsApp bajo el QR centrado y limitado al margen.
- Harness de estrés con esbuild + jsPDF en Node: 5 escenarios (normal, empresa, 80 ítems/6 páginas, 150 ítems/9 páginas y placeholders) sin desbordes ni solapamientos (>3 pt).

**Verificación**
- `npm run build` OK en tienda y panel; backend compila y 30/30 tests en verde; datos de prueba de Ajustes restaurados en la BD.

### 2026-12-20 — Auditoría de seguridad, nota ISO pendiente y simetría en cotización y Acerca de

**Documentación y auditoría**
- Se agregó el informe [`AUDITORIA-2026-12-20.md`](AUDITORIA-2026-12-20.md) con hallazgos críticos, altos, medios y bajos, evidencia `archivo:línea`, remediación, matriz de cumplimiento y hoja de ruta.
- Se documentó en `README.md` la nota **«Antes de la implementación de las ISO»** con las normas que se implementarán: ISO/IEC 27001:2022, 27002:2022, 27034, 27040, 27017, 27018 y 27701.

**Tienda (Vista-clientes)**
- Diálogo de cotización: la columna **Importe** usa `minmax(136px, auto)` en `.quote-items__head` y `.quote-item`, por lo que encabezados y filas comparten columnas alineadas y montos como `RD$19,500.00` ya no se superponen con **ITBIS**.
- Diálogo de cotización: se reserva el ancho del scrollbar y se compensa el padding del cuerpo para alinear la tabla y el resumen con la cabecera y las acciones; los botones **Cancelar / Enviar por WhatsApp / Descargar PDF** tienen el mismo ancho en escritorio y ancho completo en móvil.
- Página **Acerca de**: se eliminó el texto estático no editable «Desde la Tierra, para héroes.» y se ajustó el hero a una sola columna, conservando los datos dinámicos de Ajustes y de la API.
- Navegación móvil: al entrar a un producto desde el catálogo desplazado, la página ahora restaura el scroll al inicio de forma inmediata; antes el desplazamiento suave global dejaba la galería recortada y el icono de la imagen fuera del área visible.
- Sin cambios en el cálculo de ITBIS ni en el formato del PDF.

**Verificación**
- `npm run build` OK en la tienda; alineación del diálogo, hero y apertura de ficha de producto desde el catálogo verificadas en navegador a 1536 px y 375 px.

### 2026-12-23 — Textos editables del slider, menú de acciones, pie móvil y redes sociales

**Backend (API)**
- `slider_items` amplía su modelo con `description` y `cta_label` (entidad, configuración EF, DTOs, validadores, mapeo y servicio); migración `AddSliderTexts` aplicada en PostgreSQL.

**Panel administrativo**
- **Slider**: el formulario de crear/editar permite ahora editar antetítulo, título, descripción, texto del botón y enlace; el `FormData` envía todos los campos y la tabla mantiene su menú de acciones.
- **Menú de acciones por fila (`app-row-menu`)**: el panel se monta en un overlay fijo dentro de `<body>` (portal) para que las animaciones de entrada de las páginas no desplacen el menú fuera de la fila; posición alineada al borde derecho del botón, con cierre por clic externo/Escape. Los botones **Editar** del carrusel abren su modal correctamente.
- **Configuración → Redes sociales**: la sección pasa a ancho completo con las cuatro redes en una fila horizontal y simétrica (4 columnas en escritorio, 2 en tablet y 1 en móvil); los enlaces «Otras redes» también alinean nombre y URL en dos columnas.

**Tienda (Vista-clientes)**
- La portada muestra la descripción y el texto del botón de cada slide, con textos por defecto si están vacíos.
- **Pie de página móvil**: estructura simétrica de dos columnas (Explorar + Contacto / Colecciones), una columna en pantallas `<=350px`, pie inferior centrado y espacio reservado para la barra fija de producto (`padding-bottom: 148px` aplicado desde estilos globales para que el selector `body:has(.detail__mobile-bar)` sí coincida).

**Verificación**
- `npm run build` OK en panel y tienda; backend compila; migración `AddSliderTexts` aplicada; guardado del formulario de slider verificado en navegador y API; redes sociales y pie móvil medidos en 1440, 1280, 1024 y 390 px sin desbordamiento horizontal.

### 2026-12-23 — Scroll reveal en las tarjetas del catálogo de productos

**Tienda (Vista-clientes)**
- **Catálogo (`/productos`)**: las tarjetas de producto usan ahora la directiva `RevealDirective` (`IntersectionObserver`) en lugar de la animación de entrada única: aparecen con un desplazamiento suave (`translateY` + fade) a medida que se desplazan hacia el viewport, con retraso escalonado por columna (2 columnas en móvil, 3 en tablet, 4 en escritorio, 70 ms por tarjeta).
- Se eliminó la animación `catalog-card-in` que ocultaba las tarjetas fuera de pantalla sin animarlas al hacer scroll; las tarjetas ahora se revelan una sola vez y respetan `prefers-reduced-motion` y el ajuste de accesibilidad de movimiento reducido.
- Al cambiar filtros, orden o página las nuevas tarjetas vuelven a animarse al entrar en pantalla.

**Verificación**
- `npm run build` OK en la tienda; comprobado en navegador a 1440 px y 390 px: la primera fila aparece al cargar, las filas inferiores permanecen ocultas y se revelan al hacer scroll; sin desbordamiento horizontal (`overflowX: 0`).

### 2026-12-23 — Textos del slider editables de extremo a extremo y scroll reveal más fluido

**Backend (API)**
- Seeder demo: los slides iniciales guardan `description` y `cta_label` con los textos por defecto que antes solo existían en la tienda.
- Migración `BackfillSliderTexts`: rellena `description` y `cta_label` de los slides existentes que estaban vacíos para que el panel muestre exactamente los textos que se ven en la portada.

**Panel administrativo**
- **Slider**: al editar un slide, el formulario precarga la descripción y el texto del botón efectivos (los guardados o, si están vacíos, los que la tienda muestra por defecto) para poder modificarlos tal como aparecen en la portada.
- Se conserva `displayOrder` al editar (se envía en el `FormData`) para que guardar textos no altere el orden del carrusel.

**Tienda (Vista-clientes)**
- **Scroll reveal del catálogo más fluido**: `IntersectionObserver` dispara al entrar la tarjeta por el borde inferior (`rootMargin -24px`), curva de easing más suave (`cubic-bezier(0.25, 0.8, 0.25, 1)`), duración 640 ms, desplazamiento `translate3d` + escala sutil y escalonado por columna reducido a 45 ms.
- Al terminar la transición (`transitionend`, con respaldo por timeout) se libera `will-change` en la tarjeta para que el scroll no pierda fluidez; aplica a toda la directiva `reveal` de la tienda.

**Verificación**
- Edición de descripción y texto del botón desde el panel guardada, confirmada en API/PostgreSQL (manteniendo `displayOrder`) y renderizada en la portada de la tienda; textos restaurados a los valores por defecto.
- `npm run build` OK en panel y tienda; backend compila; migración `BackfillSliderTexts` aplicada.

## Frontend (Angular) — Prioridades

### Alta
- [ ] Refactorizar `ProductFormComponent` extrayendo sub-componentes (imágenes, restricciones)
- [ ] Extraer SVG icons del `LayoutComponent` a archivo separado
- [ ] Usar `TableComponent` compartido en las 6 listas o crear `PaginationComponent`
- [ ] Reemplazar emojis como iconos (✏️, 🗑️) por SVGs inline
- [ ] Crear servicios dedicados para forgot-password, reset-password, confirm-email

### Media
- [ ] Revisar el resto de componentes con estado `loading: boolean` sin signal (forgot/reset ya se migraron a signals y se verificaron)

---

## Backend (.NET) — Prioridades

### Crítica
- [ ] Integrar Value Objects (Email, Slug, Money, PhoneNumber) dentro de las entidades (usar en vez de `string`/`decimal` directos)
- [ ] Mover lógica de negocio de controladores restantes (públicos: Products, Categories, Slider, Settings, About, SEO) a capa Application

### Alta
- [ ] Implementar Repository Pattern
- [ ] Configurar CORS estricto en producción (sin AllowAnyOrigin)
- [ ] Extraer regex de slug a constante compartida (ya existe en `Constants.SlugPattern`, validar coherencia)
- [ ] Agregar validación de `IFormFile` de forma unificada para todos los controladores (ya usan `ImageFileValidator`, verificar cobertura total)
- [ ] Escribir tests de integración para el resto de controladores (Products, Users, Roles, Categories, Slider)
- [ ] Tests para autorización y audit trail

### Media
- [ ] Remover default password de `AppDbContextFactory`

---

## Notas
- Backend corre en `http://localhost:5167` (no Docker)
- Frontend apunta a `http://localhost:5167/api/v1`
- Admin: `admin@example.com` / `Admin123!`
- PostgreSQL local sin Docker
- `JWT_SECRET` se lee de variable de entorno o User Secrets (mínimo 32 caracteres), no está en appsettings
- `UseQueryTrackingBehavior(NoTracking)` global ya configurado en Infrastructure
- Tests de integración (`WebApplicationFactory` + EF Core InMemory) añadidos en `tests/ProyectoAvengers.Tests/Integration`
- `AppDbContext.SerializeChanges` ya no usa `GetColumnType()` (compatible con InMemory)
