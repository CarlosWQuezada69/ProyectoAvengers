# Auditoría integral de seguridad y calidad — Pro-Avengers

**Fecha:** 20 de diciembre de 2026  
**Alcance:** Backend .NET 8 (`Backend/src`), Frontend Angular 22 (`Frontend/Panel-administrativo` y `Frontend/Vista-clientes`), configuración, dependencias, esquema de base de datos, pruebas y empaquetado.  
**Modalidad:** auditoría de solo lectura (revisión estática de código y configuración, escaneo de dependencias con `npm audit --omit=dev` y `dotnet list package --vulnerable --include-transitive`, revisión de pruebas). No se ejecutaron pruebas dinámicas destructivas ni explotación real contra el entorno.

---

## 1. Resumen ejecutivo

La aplicación cuenta con bases técnicas razonables: contraseñas con BCrypt, JWT con validación estricta (issuer, audience, lifetime y `ClockSkew = Zero`), tokens aleatorios de 64 bytes, validadores FluentValidation, auditoría automática vía `SaveChangesAsync`, borrado lógico, bloqueo tras intentos fallidos, recuperación de contraseña que evita enumeración y solo expone el enlace en `Development`, Swagger limitado a `Development`, HTTPS/HSTS en producción, y una intención correcta de privacidad en las plantillas de cotización (PII de clientes no se persiste en `localStorage`).

Sin embargo, la auditoría identificó **4 hallazgos críticos, 9 altos, 10 medios y 5 bajos**, además de brechas sustanciales frente a los estándares ISO solicitados. Los riesgos más graves son:

1. **Escalada vertical de privilegios** en la API de roles: cualquier usuario con permisos de gestión de roles puede editar/asignar permisos a roles superiores o crear un rol con todos los permisos y escalar a administrador total.
2. **Bypass de verificación de correo** en el cambio de correo: el token de confirmación se devuelve en la respuesta HTTP y el endpoint de confirmación es público, permitiendo cambiar la cuenta a un correo arbitrario sin demostrar propiedad.
3. **Carga de archivos sin validación de contenido real**: se confía en el `Content-Type` enviado por el cliente y se conserva la extensión original; los archivos se sirven estáticamente desde `/uploads`, habilitando XSS almacenado y phishing en el origen de la API/panel.
4. **Cuentas desactivadas conservan acceso**: el login, el refresh token y `/auth/me` no verifican `IsActive`, por lo que un usuario desactivado sigue autenticándose y renovando sesión indefinidamente.

**Recomendación:** no exponer el sistema a producción con datos reales hasta resolver los 4 hallazgos críticos y los altos de seguridad. Los hallazgos críticos son corregibles en su mayoría con cambios acotados en controladores/servicios (1–3 días de trabajo técnico), pero el cumplimiento formal de ISO/IEC 27001, 27002, 27034, 27040 y 27701 requiere un programa de gobierno, políticas, gestión de riesgos y evidencias que hoy no existe.

### Distribución de hallazgos

| Severidad | Cantidad | IDs |
|---|---:|---|
| Crítica | 4 | CR-01 … CR-04 |
| Alta | 9 | AL-01 … AL-09 |
| Media | 10 | ME-01 … ME-10 |
| Baja | 5 | BA-01 … BA-05 |

---

## 2. Alcance y metodología

- **Código backend:** todos los controladores de `Backend/src/Api/Controllers`, middleware, `Program.cs`, servicios de `Backend/src/Infrastructure/Services`, validadores y DTOs, `AppDbContext`, configuración de entidades/migraciones, `appsettings.json`, Dockerfile y `docker-compose.yml`.
- **Código frontend:** `Panel-administrativo` (auth, guards, interceptores, layout, features de roles/usuarios/ajustes/auditoría/slider/about) y `Vista-clientes` (rutas, layout, footer, home, detalle de producto, servicios de carrito/cotización/PDF/SEO, `index.html`, entornos y `angular.json`).
- **Dependencias:** `npm audit --omit=dev` en ambos frontends; `dotnet list <csproj> package --vulnerable --include-transitive` en los proyectos .NET 8.
- **Pruebas:** inventario de la suite existente en `Backend/tests/ProyectoAvengers.Tests`.
- **Limitaciones:** no se realizó prueba dinámica, pentest, revisión de infraestructura/nginx/despliegue real, ni análisis de la base de datos en ejecución. Las afirmaciones sobre comportamiento en runtime se basan en la lectura del código; donde existe una condición de carrera o un caso límite no verificado se indica explícitamente.

### Criterios de severidad

- **Crítica:** compromiso directo de cuentas/privilegios o ejecución de código/scripts con impacto inmediato y alcance amplio.
- **Alta:** acceso no autorizado relevante, bypass de control de seguridad importante, pérdida de confidencialidad/integridad o indisponibilidad explotable.
- **Media:** debilidad que requiere condiciones adicionales, fuga de información limitada, fallo funcional/operativo con impacto de seguridad o cumplimiento.
- **Baja:** higiene, defensa en profundidad, documentación o mantenibilidad con impacto limitado.

---

## 3. Hallazgos críticos

### CR-01 — Escalada vertical de privilegios en la gestión de roles

- **Severidad:** Crítica
- **Ubicación:** `Backend/src/Api/Controllers/RolesController.cs:79-104` (`GetPermissions`), `:113-147` (`CreateRole`), `:150-175` (`UpdateRole`), `:178-210` (`DeleteRole`), `:213-236` (`AssignPermissions`); `Backend/src/Domain/Entities/Role.cs:12` (nivel por defecto 10).
- **Descripción:** Aunque `GetRoles()` filtra por `HierarchyLevel <= currentLevel` (`RolesController.cs:41-47`), las operaciones de escritura no calculan ni comparan el nivel del usuario actual:
  - `CreateRole` no limita `permissionIds` ni asigna un nivel controlado (elige el nivel por defecto 10) y permite incluir cualquier permiso existente, incluidos los administrativos.
  - `UpdateRole`, `DeleteRole` y `AssignPermissions` cargan el rol por `id` sin comprobar que su `HierarchyLevel` sea inferior al del actor.
  - `GetPermissions` devuelve el catálogo completo a cualquier usuario con `roles.view`, independientemente de su nivel.
- **Impacto:** Un usuario con `roles.create`, `roles.update` o `roles.delete` (por ejemplo, un rol intermedio con permiso de edición de roles) puede:
  1. Crear un rol con todos los permisos del sistema.
  2. Modificar un rol propio o de un par para concederse permisos que no tenía (incluidos `users.assign-roles`, `settings.update`, `audit.view`, etc.).
  3. Editar rol/permisos de un rol superior, degradar a administradores o eliminar roles sin usuarios activos (incluido el rol de máximo nivel si quedara vacío).
- **Reproducción (conceptual):** autenticarse con un usuario que tenga `roles.update`; `GET /api/v1/admin/permissions`; `PUT /api/v1/admin/roles/{idAsignadoAlAtacante}/permissions` enviando todos los IDs; o `POST /api/v1/admin/roles` con todos los permisos y luego asignar ese rol a su propia cuenta si posee `users.assign-roles`/`users.create`.
- **Remediación:** centralizar una comprobación de jerarquía (`role.HierarchyLevel > currentLevel` → `403`) en `UpdateRole`, `DeleteRole` y `AssignPermissions`; en `CreateRole`, fijar `HierarchyLevel = currentLevel` (o permitir solo `<= currentLevel`) y validar cada permiso contra una lista permitida para ese nivel; filtrar `GetPermissions`; proteger explícitamente el rol de máximo nivel (no editable/eliminable por actores inferiores); registrar en auditoría los cambios de permisos con actor y estado anterior. Añadir pruebas de integración de escalada.
- **ISO:** 27001 A.5.15, A.5.18, A.8.2, A.8.3; 27002 5.15, 5.18, 8.2, 8.3; 27034 (control de autorización).

### CR-02 — Cambio de correo sin prueba de propiedad (token expuesto en la respuesta)

- **Severidad:** Crítica
- **Ubicación:** `Backend/src/Api/Controllers/AccountController.cs:60-83` (devuelve `confirmationUrl`), `:86-103` (confirmación `GET` anónima); `Backend/src/Infrastructure/Services/AccountService.cs:81-112` (solicitud), `:115-130` (confirmación); `Backend/src/Domain/Entities/User.cs:72-75` (`ChangeEmail`).
- **Descripción:** `POST /api/v1/account/change-email/request` crea la solicitud y responde, en todos los entornos, con `confirmationUrl: "/api/v1/account/change-email/confirm?token=…"` (a diferencia de `forgot-password`, que solo devuelve el enlace en `Development`). `GET /api/v1/account/change-email/confirm` es anónimo y ejecuta el cambio. El flujo nunca valida que el usuario controle el buzón destino; simplemente confía en el token.
- **Impacto:** Cualquier usuario autenticado puede cambiar el correo de su cuenta a una dirección que no controla sin acceder al buzón, obteniendo la confirmación en la misma respuesta. Además:
  - El enlace no está vinculado a la sesión ni requiere POST → CSRF/prefetch/escáneres de correo pueden disparar la confirmación.
  - `EmailConfirmed` no se reinicia; las sesiones/refresh tokens no se revocan; las solicitudes pendientes anteriores no se invalidan.
  - No se normaliza el correo (mayúsculas/minúsculas) y la unicidad solo se comprueba en la solicitud (posible colisión con el índice único al confirmar → error 500, o inconsistencia entre solicitud y confirmación).
  - Si el token se filtra (logs, historial, referrer), permite tomar el control del cambio de identidad.
- **Reproducción (conceptual):** login → `POST /api/v1/account/change-email/request {"newEmail":"atacante@dominio.tld"}` → leer `confirmationUrl` de la respuesta → `GET` a esa URL → la cuenta queda con el nuevo correo sin verificación alguna.
- **Remediación:** no devolver `confirmationUrl` ni el token en la respuesta (solo en `Development` con bandera explícita); exigir confirmación por el buzón destino; convertir la confirmación en `POST` autenticado o con token de un solo uso no adivinable fuera de la URL; normalizar (trim + lowercase) y comprobar unicidad en solicitud y confirmación dentro de una transacción; invalidar solicitudes pendientes previas; reiniciar `EmailConfirmed = false`; revocar todos los refresh tokens y forzar reautenticación tras el cambio; expiración corta; no registrar el token.
- **ISO:** 27001 A.5.16, A.8.5; 27002 5.16, 5.17, 8.5; 27701 7.2/8.x (exactitud y control de PII); 27034.

### CR-03 — Carga de archivos sin validación de contenido real → XSS almacenado en `/uploads`

- **Severidad:** Crítica
- **Ubicación:** `Backend/src/Infrastructure/Validation/ImageFileValidator.cs:9-31` (solo comprueba el string `ContentType` y el tamaño); `Backend/src/Infrastructure/Services/LocalFileStorage.cs:17-33` (usa `Path.GetFileName(fileName)` y conserva la extensión original); `Backend/src/Api/Program.cs:160-165` (sirve `/uploads` con `UseStaticFiles`); `Backend/src/Domain/Constants.cs:7` (permite `image/jpeg`, `image/png`, `image/webp`, `image/gif`); puntos de entrada: `SettingsService.cs:167-196`, `AboutService.cs:67-84`, `SliderService.cs:41-44` y `:65-71`, `ProductService.cs:168-171`.
- **Descripción:** La validación de imágenes se basa exclusivamente en el `Content-Type` declarado por el cliente (falsificable en una petición multipart) y en el tamaño. No se inspeccionan los magic bytes ni se decodifica/re-codifica la imagen, y el nombre de archivo del cliente se conserva (solo se le antepone un GUID). Un atacante con permiso de subida (`settings.update`, `about.update`, `slider.update`, `products.update`) puede enviar un archivo `payload.html` (o `.js`, `.svg`) declarando `Content-Type: image/png`; el archivo se guarda como `uploads/<folder>/<guid>_payload.html` y se sirve estáticamente desde el mismo origen de la API con `text/html`.
- **Impacto:** XSS almacenado en el origen de la API y, si el despliegue sirve `/uploads` bajo el mismo origen que el panel o la tienda (proxy inverso típico), robo de los tokens `access_token`/`refresh_token` almacenados en `localStorage` (ver AL-08), suplantación de administradores, phishing y contenido malicioso persistente. La CSP de la API (`SecurityHeadersMiddleware.cs:40-49`) permite `script-src 'self'`, por lo que un HTML subido puede cargar JavaScript también subido a `/uploads/*.js` y eludir la CSP. Los archivos `.svg` con scripts también son vectores cuando se navega directamente a ellos.
- **Remediación:** validar el contenido real (firmas mágicas + decodificación/re-codificación con una librería de imágenes), derivar la extensión del formato detectado e ignorar nombre y `Content-Type` del cliente, generar nombres aleatorios sin extensión controlada, rechazar SVG/HTML/JS; servir los archivos desde un dominio o bucket distinto sin cookies ni sesión, o con `Content-Disposition: attachment` y `Content-Type` fijo por tipo detectado; aplicar `X-Content-Type-Options: nosniff` y una CSP restrictiva también a `/uploads`; considerar almacenamiento de objetos con URLs firmadas.
- **ISO:** 27001 A.8.2, A.8.9, A.8.28, A.5.15; 27002 8.28, 8.9, 8.24; 27034 (validación de entradas y manejo seguro de archivos); 27040 (protección de datos almacenados).

### CR-04 — Cuentas desactivadas mantienen el acceso y pueden renovar sesión

- **Severidad:** Crítica
- **Ubicación:** `Backend/src/Infrastructure/Services/AuthService.cs:30-42` (login sin `IsActive`), `:81-123` (refresh sin `IsActive`), `:219-243` (`GetMeAsync` solo comprueba `DeletedAt`); `Backend/src/Infrastructure/Services/UserService.cs:151-170` (borrado lógico sin revocar tokens); `Backend/src/Domain/Entities/User.cs:40-46` (`IsActive`).
- **Descripción:** `LoginAsync` autentica correctamente la contraseña y emite tokens sin verificar `user.IsActive`. `RefreshTokenAsync` carga el usuario y emite nuevos tokens sin comprobar `IsActive` (ni `DeletedAt` de forma explícita). `GetMeAsync` solo exige `DeletedAt == null`. Desactivar una cuenta (`IsActive = false`) desde la administración no invalida sus sesiones ni impide nuevos inicios de sesión.
- **Impacto:** Un empleado dado de baja o una cuenta comprometida que se pretenda desactivar conserva acceso completo indefinidamente: puede iniciar sesión con su contraseña, renovar el refresh token cada 7 días y seguir consultando/modificando datos según sus permisos. Un borrado lógico (`SoftDelete`, que sí fija `DeletedAt`) revoca el login por el filtro global, pero los refresh tokens emitidos no se revocan (ver AL-05).
- **Reproducción (conceptual):** un administrador pone `IsActive = false` en un usuario; el usuario ejecuta `POST /api/v1/auth/login` con sus credenciales → 200 con tokens; `POST /api/v1/auth/refresh-token` → 200 con nuevos tokens.
- **Remediación:** rechazar el login con 401 genérico si `!user.IsActive`; en `RefreshTokenAsync`, cargar el usuario incluyendo filtros (`IgnoreQueryFilters`) y rechazar/revocar si `DeletedAt != null` o `!IsActive` (y evitar el posible `NullReferenceException` cuando el usuario fue eliminado lógicamente y el filtro deja `storedToken.User` nulo); comprobar estado activo en `GetMeAsync` y en el handler de autorización; revocar todos los refresh tokens al desactivar/eliminar; añadir `security_stamp`/`token_version` para invalidar JWT activos.
- **ISO:** 27001 A.5.16, A.5.18, A.8.2, A.8.5; 27002 5.16, 5.18, 8.2, 8.5; 27034.

---

## 4. Hallazgos altos

### AL-01 — Jerarquía de usuarios permisiva: pares del mismo nivel y autogestión

- **Severidad:** Alta
- **Ubicación:** `Backend/src/Infrastructure/Services/UserService.cs:35` (`CanAccessUser` usa `targetLevel <= currentLevel`), `:133-148` (`UpdateAsync` no impide editarse a sí mismo ni modificar `IsActive`), `:151-170` (`DeleteAsync`), `:174-206` (`AssignRolesAsync`, solo bloquea roles de nivel `>`), `:97-130` (`CreateAsync`), `:41-80` (listado); `Backend/src/Api/Controllers/RolesController.cs:41-47`.
- **Descripción:** La comprobación de jerarquía considera accesible a cualquier usuario cuyo nivel sea **menor o igual** al del actor. Por tanto:
  - Un administrador puede editar/desactivar/eliminar a otro administrador del mismo nivel, incluida la reasignación de sus roles.
  - `UpdateAsync` permite que un usuario se edite a sí mismo y se ponga `IsActive = false` (autobloqueo) o cambie `IsActive` de un par.
  - `AssignRolesAsync` permite asignar roles del mismo nivel; no hay salvaguarda sobre el último SuperAdmin ni sobre el rol de máximo nivel.
  - El listado filtra por «algún rol ≤ nivel», mientras que las comprobaciones de acceso usan el rol de mayor nivel (`GetHighestRoleLevel`, `:37`), lo que genera inconsistencias de visibilidad/gestión.
- **Impacto:** Un administrador intermedio puede tomar control o bloquear cuentas de sus pares del mismo nivel, incluyendo la única cuenta de máximo nivel si el atacante comparte nivel, y autobloquearse. Se debilita la segregación de funciones y la continuidad operativa.
- **Remediación:** usar `<` estricto para operar sobre terceros (o prohibir modificar usuarios de nivel igual/superior salvo el propio perfil, con campos restringidos); impedir cambiar el propio `IsActive`/roles; no permitir eliminar/desactivar al último usuario activo de máximo nivel; unificar el criterio de visibilidad y de acceso usando el nivel máximo; comprobar también la jerarquía del rol destino al asignar roles; pruebas de integración para pares y SuperAdmin.
- **ISO:** 27001 A.5.15, A.5.18, A.8.2; 27002 5.15, 5.18, 8.2.

### AL-02 — Path traversal en el borrado de archivos desde `logo_url`

- **Severidad:** Alta
- **Ubicación:** `Backend/src/Infrastructure/Services/LocalFileStorage.cs:36-46`; `Backend/src/Infrastructure/Services/SettingsService.cs:43-74` (`UpdateSettingAsync` acepta cualquier clave y valor) y `:167-196` (`UploadLogoAsync` llama a `DeleteAsync(setting.Value)`).
- **Descripción:** `DeleteAsync` comprueba `url.StartsWith(_baseUrl)`, resta el prefijo y llama a `Path.Combine(_basePath, relativePath)` sin canonicalizar ni verificar que la ruta resultante permanezca dentro de `_basePath`. Como `SettingsService.UpdateSettingAsync` no restringe las claves ni valida el valor, un usuario con `settings.update` puede fijar `logo_url` a `<baseUrl>/../appsettings.json` (o `../../...`), subir un logo nuevo y provocar que `UploadLogoAsync` borre el archivo referenciado fuera de `uploads`.
- **Impacto:** Borrado arbitrario de archivos con los permisos del proceso de la API (configuración, otros uploads, archivos del aplicación), denegación de servicio y corrupción de configuración. Requiere `settings.update`, pero ese permiso suele recaer en administradores y el fallo rompe el principio de que la configuración no puede afectar a archivos arbitrarios.
- **Remediación:** permitir solo claves de configuración en lista blanca con validación de formato/URL; canonicalizar con `Path.GetFullPath` y comprobar que el resultado empieza por `_basePath + Path.DirectorySeparatorChar` antes de borrar; almacenar la clave relativa generada por `SaveAsync` en lugar de una URL libre; comprobar también la existencia; pruebas de traversal con `..`, rutas absolutas y separadores alternativos.
- **ISO:** 27001 A.8.9, A.8.28, A.5.15; 27002 8.9, 8.28, 5.15; 27040 (integridad y protección del almacenamiento).

### AL-03 — Tokens de recuperación y cambio de correo registrados en logs

- **Severidad:** Alta
- **Ubicación:** `Backend/src/Infrastructure/Services/MockEmailSender.cs:14-22`; `Backend/src/Infrastructure/DependencyInjection/InfrastructureServiceRegistration.cs:44-68`; `Backend/src/Infrastructure/Services/AuthService.cs:172-181` (el cuerpo incluye el enlace con token); `Backend/src/Infrastructure/Services/AccountService.cs:103-110` (cuerpo con enlace de confirmación); `Backend/src/Api/appsettings.json:3-6` (nivel `Information`).
- **Descripción:** Si `Email:SmtpHost` o `Email:SmtpUser` no están configurados, el registro de servicios usa `MockEmailSender` en **cualquier entorno**, incluido `Production`, registrando solo un warning. `MockEmailSender` registra el cuerpo HTML completo del correo a nivel `Information`, incluyendo los tokens de restablecimiento de contraseña (1 h de vigencia) y de cambio de correo (24 h de vigencia). Los logs suelen centralizarse y ser accesibles a más personas que las que pueden ver la base de datos.
- **Impacto:** Fuga de tokens de un solo uso a logs: un lector de logs puede restablecer contraseñas o confirmar cambios de correo de cualquier usuario que haya solicitado el flujo, y los cuerpos contienen además PII (correo, nombre). En un despliegue con SMTP mal configurado, todos los flujos de recuperación quedan además inservibles de forma silenciosa.
- **Remediación:** en `Production`, fallar el arranque o rechazar el envío si SMTP no está configurado; no registrar nunca el cuerpo del correo (solo destinatario enmascarado y asunto); redactar tokens en logs; rotar los tokens que hayan podido quedar en logs; revisar la retención y acceso a logs; considerar un proveedor de correo transaccional con plantillas y auditoría.
- **ISO:** 27001 A.8.15, A.8.12, A.5.15, A.8.2; 27002 8.15, 8.12, 5.15; 27701 8.5 (registro de eventos con PII).

### AL-04 — Rate limiting global no particionado (bloqueo de login y API para todos)

- **Severidad:** Alta
- **Ubicación:** `Backend/src/Api/Program.cs:125-151`; `Backend/src/Api/Controllers/AuthController.cs` (`[EnableRateLimiting("Auth")]`), `AccountController.cs` (`change-password`, `change-email/request`), todos los controladores admin (`Admin`) y públicos (`Catalog`).
- **Descripción:** Los limitadores usan `AddFixedWindowLimiter` sin partición (no `PartitionedRateLimiter`), por lo que el cupo es global para todo el proceso: `Auth` 10 peticiones/minuto, `Admin` 60/minuto, `Catalog` 120/minuto. No se configura `UseForwardedHeaders`, por lo que detrás de un proxy inverso la IP detectada podría ser la del proxy (afecta también a la IP registrada en auditoría).
- **Impacto:**
  - Cualquier atacante anónimo puede consumir las 10 peticiones/minuto del limitador `Auth` para bloquear con 429 el login, refresh, forgot-password, reset-password y change-password de todos los usuarios (denegación de servicio trivial y persistente).
  - El limitador `Admin` es compartido por todos los administradores: tráfico normal o un atacante con un token de bajo privilegio puede agotarlo y bloquear la administración.
  - `Catalog` compartido permite degradar la tienda para todos los visitantes.
- **Remediación:** usar `AddPolicy` con `PartitionedRateLimiter` por IP de cliente (respetando proxies de confianza) y por usuario autenticado, con límites por endpoint (login/reset más estrictos, ventanas deslizantes y cola 0); configurar `ForwardedHeaders` con proxies conocidos; devolver `Retry-After` y registrar/alertar picos de 429.
- **ISO:** 27001 A.8.6, A.5.15; 27002 8.6, 8.20? (capacidad), 5.15; 27034.

### AL-05 — Revocación de sesiones incompleta y tokens en claro en base de datos

- **Severidad:** Alta
- **Ubicación:** `Backend/src/Infrastructure/Services/AuthService.cs:185-217` (`ResetPasswordAsync` no revoca refresh tokens), `:60` y `:119` (refresh de 7 días), `:92-102` (detección de reutilización); `Backend/src/Infrastructure/Services/AccountService.cs:52-79` (cambio de contraseña sí revoca, por contraste), `:115-130` (cambio de correo no revoca); `Backend/src/Infrastructure/Services/UserService.cs:151-170` (eliminación no revoca); `Backend/src/Infrastructure/Services/TokenService.cs:26-54` (JWT sin `jti`/versión); `Backend/src/Infrastructure/Persistence/Configurations/RefreshTokenConfiguration.cs:25`, `PasswordResetTokenConfiguration.cs:25`, `EmailChangeRequestConfiguration.cs:25` (tokens guardados en claro).
- **Descripción:**
  - Restablecer la contraseña cambia el hash pero no invalida los refresh tokens existentes: si un atacante tenía una sesión activa, esta sobrevive al cambio de contraseña de la víctima.
  - Desactivar, eliminar o cambiar el correo/roles de un usuario no revoca sus tokens ni invalida los JWT vigentes (los permisos viajan como claims y duran hasta 15 minutos). No existe versión/stamp de seguridad ni `jti` para revocación.
  - `LogoutAsync` revoca únicamente el refresh token recibido; no hay “cerrar todas las sesiones”.
  - Refresh, reset y solicitudes de cambio de correo se almacenan en texto plano; una lectura de la BD o un backup filtrado permite suplantar sesiones o restablecer contraseñas.
  - `RefreshTokenAsync` incluye `User` con filtro global de soft-delete: si el usuario fue eliminado lógicamente, la navegación puede quedar nula y provocar una excepción no controlada (500) en lugar de un 401; conviene verificarlo con prueba. Además, dos refresh concurrentes con el mismo token pueden desencadenar la detección de robo y revocar todos los tokens del usuario.
- **Impacto:** Sesiones robadas persisten tras la remediación (cambio de contraseña/correo, baja del usuario); permisos revocados siguen vigentes hasta 15 minutos; fuga de tokens desde BD/backups; errores 500 en flujos de eliminación.
- **Remediación:** revocar todos los refresh tokens en reset-password, cambio de correo, desactivación, eliminación y cambio de roles; almacenar hash SHA-256 de los tokens (comparar por hash); añadir tabla de sesiones/familias con IP, dispositivo, último uso y expiración; añadir `security_stamp`/`token_version` en el JWT validado en cada petición (con caché corta) para invalidación inmediata; manejar `User == null` en refresh; hacer idempotente/atómica la rotación (transacción/serialización) o aceptar un margen de gracia controlado; añadir endpoint de cierre de todas las sesiones.
- **ISO:** 27001 A.5.16, A.8.5, A.8.24; 27002 8.5, 8.24; 27040 (protección de credenciales/tokens almacenados); 27034.

### AL-06 — Controles de autenticación débiles: fuerza bruta, enumeración y política de contraseñas

- **Severidad:** Alta
- **Ubicación:** `Backend/src/Infrastructure/Services/AuthService.cs:37-53` (BCrypt antes del bloqueo, mensajes diferenciados); `Backend/src/Domain/Entities/User.cs:46-51` (bloqueo tras 5 fallos/15 min); `Backend/src/Application/Validators/AuthValidators.cs:11-12` (login sin longitud máxima), `:37` (reset mínimo 6, sin máximo); `Backend/src/Application/Validators/AdminValidators.cs:14` (creación mínimo 6), `:45` (cambio de correo sin máximo); `Backend/src/Application/Validators/AccountValidators.cs:20-22` (cambio mínimo 8).
- **Descripción:**
  - La contraseña se verifica con BCrypt antes de comprobar si la cuenta está bloqueada; el mensaje «Cuenta bloqueada» y la latencia permiten distinguir cuentas existentes/bloqueadas de inexistentes.
  - Un atacante que conozca un correo puede provocar 5 fallos y bloquear la cuenta 15 minutos repetidamente (DoS de cuenta).
  - No hay longitud máxima en contraseña de login/reset: cadenas enormes pueden consumir CPU en BCrypt (la validación solo exige `NotEmpty`), y `ResetPasswordRequest` admite cualquier longitud ≥ 6.
  - Políticas inconsistentes y débiles: 6 caracteres para reset y alta administrativa, 8 para cambio; sin complejidad, sin comprobación de contraseñas filtradas, sin MFA para el panel.
- **Impacto:** Fuerza bruta/rociado de credenciales facilitado en ausencia de rate limiting por IP/cuenta (combinado con AL-04), enumeración de cuentas, bloqueo malicioso de usuarios legítimos y contraseñas débiles en cuentas administrativas.
- **Remediación:** respuesta genérica y tiempos uniformes (verificar contra hash ficticio si el usuario no existe; comprobar bloqueo antes o después con el mismo mensaje); limitación por cuenta+IP y retardo progresivo/CAPTCHA tras fallos; no usar bloqueo duro como único control (o desbloqueo automático con notificación); limitar longitud de contraseña (p. ej. 12–128 bytes), alinear política a mínimo 12 y comprobar filtraciones (k-anonymity); MFA TOTP/WebAuthn obligatorio para roles administrativos y para cambios sensibles; limpiar contadores en reset; pruebas de carga/tiempo.
- **ISO:** 27001 A.5.17, A.8.5; 27002 5.17, 8.5; 27034.

### AL-07 — Logout no revoca el token en el servidor y el refresh concurrente cierra la sesión

- **Severidad:** Alta
- **Ubicación:** `Frontend/Panel-administrativo/src/app/core/services/auth.service.ts:70-72` (envía `{}`), `Frontend/Panel-administrativo/src/app/shared/layout/layout.ts:101-113`; `Backend/src/Api/Controllers/AuthController.cs:58-64`; `Backend/src/Application/Validators/AuthValidators.cs:19-21`; `Frontend/Panel-administrativo/src/app/core/interceptors/auth.interceptor.ts:20-36`.
- **Descripción:**
  - El frontend llama a `POST /api/v1/auth/logout` con cuerpo `{}`. El backend exige `RefreshTokenRequest` con `RefreshToken` no vacío (validado por FluentValidation), por lo que responde 400 y no revoca nada. El componente `layout.ts` borra los tokens locales incluso en el callback de error: el usuario cree haber cerrado sesión, pero el refresh token sigue válido 7 días en el servidor (quien lo haya copiado puede seguir renovando).
  - El interceptor no comparte la operación de refresh: ante varios 401 simultáneos (varias peticiones al cargar una página), cada una llama a `/auth/refresh-token` con el mismo refresh token. La primera rota el token y revoca el anterior; las siguientes llegan con un token ya revocado y activan la detección de robo (`AuthService.cs:92-102`), que revoca todos los tokens del usuario y lo expulsa.
- **Impacto:** Cierre de sesión incompleto (token vivo 7 días) y cierres de sesión involuntarios/aleatorios que afectan la disponibilidad del panel; experiencia de usuario degradada y falsa sensación de seguridad.
- **Remediación:** enviar el `refreshToken` real en el logout y limpiar el estado local tras la confirmación del servidor (o mantener limpieza local pero reintentar/registrar el fallo); implementar un `refresh$` compartido (`shareReplay` + cola de peticiones fallidas) en el interceptor; en backend, tolerar idempotencia/pequeña ventana de gracia o devolver el nuevo par correctamente y no revocar toda la familia por una carrera legítima; añadir `logout-all`.
- **ISO:** 27001 A.8.5, A.8.15; 27002 8.5, 8.15.

### AL-08 — Tokens en `localStorage` y ausencia de CSP/headers en los SPA

- **Severidad:** Alta
- **Ubicación:** `Frontend/Panel-administrativo/src/app/core/services/auth.service.ts:29-58` (`localStorage.setItem` de `access_token` y `refresh_token`); `Frontend/Panel-administrativo/src/index.html` y `Frontend/Vista-clientes/src/index.html` (sin CSP, Google Fonts externo, script inline en la tienda `index.html:17-34`); `Frontend/Panel-administrativo/src/app/core/guards/auth.guard.ts:8-14` (solo presencia de token); `Backend/src/Api/Middleware/SecurityHeadersMiddleware.cs:31-49` (solo aplica a respuestas de la API).
- **Descripción:** Los tokens de acceso y refresco se guardan en `localStorage`, accesibles a cualquier JavaScript del origen. El SPA no define CSP (ni meta ni cabeceras desde el backend, que solo protege sus propias respuestas), carga fuentes de Google sin SRI y contiene un script inline en la tienda. `auth.guard` considera autenticado a cualquiera con una cadena en `localStorage` (no verifica expiración). Complementariamente, CR-03 permite inyectar scripts en el origen de la API y, si `/uploads` comparte origen con el panel, robar esos tokens.
- **Impacto:** Ante un XSS (propio o de terceros/dependencia), los tokens de administrador quedan expuestos inmediatamente; un token caducado o manipulado supera el guard y provoca estados inconsistentes; sin CSP no hay defensa en profundidad contra inyección de scripts.
- **Remediación:** migrar a cookies `HttpOnly; Secure; SameSite` (con CSRF) o, como mínimo, access token en memoria y refresh en cookie HttpOnly; añadir CSP estricta con nonces/hashes en el SPA (y en el servidor que lo sirve), eliminar el script inline o aplicar hash/nonce, autoalojar fuentes o usar SRI; cabeceras de seguridad en el servidor web/CDN que sirve los SPA; validar expiración en el guard y bootstrap vía `/auth/me`; `Cache-Control: no-store` en endpoints de autenticación.
- **ISO:** 27001 A.8.5, A.8.9, A.8.28; 27002 8.5, 8.9, 8.28; 27034.

### AL-09 — Dependencias con vulnerabilidades conocidas (backend y frontend)

- **Severidad:** Alta
- **Ubicación:** `Backend/src/Api/ProyectoAvengers.Api.csproj`, `Backend/src/Infrastructure/ProyectoAvengers.Infrastructure.csproj` (paquetes transitivos); `Frontend/Vista-clientes/package-lock.json`, `Frontend/Panel-administrativo/package-lock.json`.
- **Evidencia:**
  - **Backend** (`dotnet list … package --vulnerable --include-transitive`, net8.0): `Microsoft.Extensions.Caching.Memory 8.0.0` — **High** GHSA-qj66-m88j-hmgj; `System.Text.Json 8.0.0` — **High** GHSA-hh2w-p6rv-4g7w y GHSA-8g4q-xg66-9fp4 (presentes en Api e Infrastructure).
  - **Tienda** (`npm audit --omit=dev`): 2 High — `@angular/router 22.1.7` (rango afectado 22.0.0–22.2.0; GHSA-ff3f-86qr-9cv3, GHSA-62vg-58rm-qff7, GHSA-57xq-rjx2-v5xh) y `zod 4.4.3` (<4.6.6; GHSA-mrhx-c7xc-m3w5).
  - **Panel admin** (`npm audit --omit=dev`): 7 vulnerabilidades de producción — 2 High (`@angular/router 22.0.8`, `zod 4.4.2`) y 5 Moderate (incluye `@angular/compiler` — bypass de sanitización GHSA-hh8m-fm6v-7cvg, `@angular/common` — fuga de información en `HttpTransferCache` GHSA-p297-fm68-3q8c, y transitivas `@angular/core`, `@angular/forms`, `@angular/platform-browser`).
- **Impacto:** Las vulnerabilidades High del backend afectan componentes usados por la API (caché y serialización JSON). En frontend, las tres advertencias de `@angular/router` afectan a SSR y los proyectos parecen ser CSR (sin entrada SSR en `angular.json`), lo que reduce su explotabilidad directa; no obstante, el bypass de sanitización de `@angular/compiler` y la fuga de `HttpTransferCache` son relevantes si se usan esas APIs, y `zod` queda expuesto en la cadena de dependencias. La falta de actualización y de monitoreo continuo permite que futuras CVE pasen inadvertidas.
- **Remediación:** actualizar `System.Text.Json` y `Microsoft.Extensions.Caching.Memory` a versiones parcheadas de la línea 8.0.x (revisar también el runtime .NET 8 al último parche); actualizar Angular a la última 22.x corregida (≥22.2.x con los parches) y `zod` ≥ 4.6.6, ejecutar `npm audit fix`; fijar versiones (`npm ci`, lock files), activar Dependabot/Renovate y un gate de SCA (`npm audit`, `dotnet list package --vulnerable`) en CI; revisar también la auditoría de dependencias de desarrollo.
- **ISO:** 27001 A.8.8, A.8.28; 27002 8.8, 8.28; 27034 (verificación y gestión de vulnerabilidades); 27002 8.25/8.31 (ciclo de vida y pruebas en desarrollo).

---

## 5. Hallazgos medios

### ME-01 — Validación de entrada incompleta y límites ausentes

- **Severidad:** Media
- **Ubicación:** `Backend/src/Application/Validators/AdminValidators.cs` (roles :41-59, categorías :67-80, productos :87-109, restricciones :117-128, slider :137-152), `AuthValidators.cs` (:11-12, :37, :45), `AccountValidators.cs` (:10-12, :20-22); `Backend/src/Infrastructure/Services/SettingsService.cs:43-74`.
- **Descripción:** Varios DTOs carecen de longitudes máximas o validación de formato:
  - `UpdateSiteSettingRequest` sin validación; `UpdateSettingAsync` acepta cualquier clave y valor sin longitud.
  - `UpdateAboutInfoRequest` sin longitudes máximas; slider: solo `Title` (200) y `Order >= 0`, sin límites para subtítulo/enlace; categoría: descripción/imageUrl/order sin límites; producto: descripción sin límite (SKU 50, nombre 500, slug 500, `TaxRate` validado a 0/0.16/0.18); restricciones: `Config` sin validación de JSON/longitud; `UpdateUserRequest` sin máximo de teléfono; `ChangeEmailRequest` sin máximo; login/reset sin máximo de contraseña.
- **Impacto:** Payloads grandes pueden inflar la base de datos, degradar el rendimiento y la auditoría; valores arbitrarios de configuración pueden afectar el frontend (p. ej. claves/claves SEO inesperadas, configuración sin validar); errores de validación tardíos se convierten en excepciones 409/500.
- **Remediación:** definir reglas FluentValidation de longitud/rango/formato para todos los DTOs; lista blanca de claves de configuración y validación de URLs (solo http/https/rutas internas); validar cada `RestrictionType.Config` con un esquema tipado; límites de tamaño de petición y de columnas; pruebas de validadores.
- **ISO:** 27001 A.8.26, A.8.28; 27002 8.26, 8.28; 27034.

### ME-02 — Inconsistencias de correo e identidad (normalización, unicidad, confirmación)

- **Severidad:** Media
- **Ubicación:** `Backend/src/Infrastructure/Services/UserService.cs:119-122`; `Backend/src/Infrastructure/Services/AuthService.cs:33-37`; `Backend/src/Infrastructure/Services/AccountService.cs:89, :98, :115-130`; `Backend/src/Domain/Entities/User.cs:72-75`.
- **Descripción:**
  - `CreateAsync` guarda `request.Email` tal cual y comprueba duplicados con comparación sensible a mayúsculas (`u.Email == request.Email`), mientras el login normaliza a minúsculas. Un usuario creado con mayúsculas no puede iniciar sesión ni recuperar contraseña; en PostgreSQL el índice único por defecto también es sensible a mayúsculas, permitiendo `A@x` y `a@x` como cuentas distintas.
  - `ChangeEmailRequestAsync` usa `request.NewEmail` sin normalizar; no invalida solicitudes pendientes anteriores; el confirm no revalida unicidad ni estado del usuario; `User.ChangeEmail` no reinicia `EmailConfirmed` ni revoca tokens.
- **Impacto:** Cuentas inutilizables, duplicados lógicos, colisiones al confirmar (posible 500 por violación de índice único) y estado de verificación de correo incorrecto.
- **Remediación:** normalización centralizada (trim + minúsculas; considerar IDN) en un value object/método de dominio; unicidad insensible a mayúsculas (índice único sobre `lower(email)` o tipo `citext`) con migración de datos; una única solicitud pendiente por usuario; revalidación transaccional en confirmación; reiniciar `EmailConfirmed`; revocar sesiones; pruebas con mayúsculas/espacios/duplicados.
- **ISO:** 27001 A.5.16, A.5.17, A.8.5; 27002 5.16, 5.17, 8.5.

### ME-03 — `ProductService.UpdateAsync` con `FormatException` no controlada y unicidad sensible a mayúsculas

- **Severidad:** Media
- **Ubicación:** `Backend/src/Infrastructure/Services/ProductService.cs:123` (`Convert.FromBase64String(request.RowVersion)`), `:80-83` y `:115-118` (comparaciones `Sku ==`/`Slug ==`); `Backend/src/Infrastructure/Services/CategoryService.cs:48, :66`.
- **Descripción:** Un `RowVersion` mal formado (no Base64, longitud incorrecta) lanza `FormatException` que el middleware genérico convierte en 500 en lugar de 400/409. Las comprobaciones de unicidad de SKU/slug y slug de categoría son sensibles a mayúsculas y no se apoyan en restricciones normalizadas, permitiendo valores casi duplicados y errores 500 por violación de índice en carreras.
- **Impacto:** Errores 500 explotables para ruido/DoS ligero, datos duplicados confusos y colisiones de concurrencia.
- **Remediación:** `Convert.TryFromBase64String` + validar longitud esperada (devolver 400); normalizar SKU a mayúsculas y validar slug; índices únicos insensibles a mayúsculas; capturar `DbUpdateException` por violación única y devolver 409 con mensaje de negocio.
- **ISO:** 27001 A.8.26, A.8.28; 27002 8.26, 8.28.

### ME-04 — Cabeceras de seguridad, CSP y caché de respuestas de autenticación

- **Severidad:** Media
- **Ubicación:** `Backend/src/Api/Middleware/SecurityHeadersMiddleware.cs:16-49`; `Backend/src/Api/Program.cs:109, :172-187`; `Frontend/Vista-clientes/src/index.html:17-40`; `Frontend/Panel-administrativo/src/index.html:11-13`; `Backend/src/Api/appsettings.json:8`.
- **Descripción:**
  - Las cabeceras (incluida CSP) solo se aplican a respuestas del backend; los SPA servidos por otro servidor no las reciben.
  - En desarrollo, la CSP apunta `connect-src` a `http://localhost:4200`, pero la tienda se ejecuta en `4201`; en producción la CSP de la API es razonable pero permite `script-src 'self'`, insuficiente frente a JS subido al propio origen (ver CR-03).
  - `index.html` de la tienda incluye un script inline y Google Fonts externo sin SRI; el panel también carga Google Fonts sin SRI.
  - No se envía `Cache-Control: no-store` en `/auth/login`, `/auth/refresh-token`, `/auth/me`, perfil ni cambio de contraseña; `AddResponseCaching` está habilitado globalmente. Cualquier caché intermedia podría almacenar respuestas con tokens/PII.
  - `AllowedHosts: "*"`; `Request.Host` se usa para construir URLs base en correos (`AccountController.cs:62`, `AuthController.cs:71`), con riesgo de host header injection en imágenes/enlaces si se confía en proxies.
- **Impacto:** Defensa en profundidad insuficiente frente a XSS/clickjacking en los SPA, posible fuga de tokens por cachés y envenenamiento de enlaces en correos mediante Host manipulado.
- **Remediación:** cabeceras y CSP en el servidor web/CDN que sirve los SPA; eliminar el script inline o usar hash/nonce; autoalojar fuentes o usar SRI; `[ResponseCache(NoStore = true, Location = None)]` o middleware `Cache-Control: no-store` en endpoints autenticados/sensibles; `AllowedHosts` restringido; generar URLs con configuración de dominio público en lugar de `Request.Host`.
- **ISO:** 27001 A.8.9, A.8.20, A.8.23? (filtrado web), A.5.14?; 27002 8.9, 8.20, 8.23; 27034.

### ME-05 — Analítica pública manipulable, pérdida de claves con `_` y desfase de zona horaria

- **Severidad:** Media
- **Ubicación:** `Backend/src/Api/Controllers/ProductsController.cs:162-174`; `Backend/src/Api/Controllers/AnalyticsController.cs:20-29`; `Backend/src/Infrastructure/Services/InMemoryViewTracker.cs:22, :28, :50-54, :85-89`; `Backend/src/Infrastructure/Services/StatsService.cs:20, :64-65, :88-91, :110, :145-170`.
- **Descripción:**
  - `POST /api/v1/products/{id}/track-view` y `POST /api/v1/analytics/page-view` son anónimos; `page-view` acepta cualquier cadena de 1–40 caracteres, permitiendo inflar contadores, contaminar las estadísticas con claves arbitrarias y crear filas en `PageViewDailies` (clave única `PageKey+Date`).
  - El tracker concatena `pageKey + "_" + fecha` y al volcar hace `key.Split('_')` exigiendo exactamente 2 partes; cualquier clave con `_` se descarta silenciosamente (pérdida de datos).
  - Las fechas de «hoy», diarias y mensuales usan `DateTime.UtcNow`/`DateOnly.FromDateTime(UtcNow)` aunque el negocio opera en República Dominicana (UTC-4): las vistas de la tarde/noche se contabilizan en el día siguiente y los límites mensuales se desplazan 4 horas.
  - `GetLowStockAsync(threshold)` no limita el umbral (valores negativos o enormes); `GetPageViewsAsync` devuelve claves arbitrarias enviadas por el cliente.
  - El buffer en memoria pierde lo acumulado si el proceso se reinicia antes del flush y no se observa manejo de fallos/reintentos del flush.
- **Impacto:** Métricas de negocio poco fiables y manipulables por cualquiera; decisiones basadas en datos erróneos; crecimiento de datos no controlado.
- **Remediación:** validar `page` contra una lista blanca de claves de ruta y comprobar que el producto existe; limitar/particionar el tracking y considerar autenticación o al menos rate limit por IP; usar una zona horaria de negocio configurable (`America/Santo_Domingo`) en claves y consultas; sustituir el delimitador o usar `LastIndexOf('_')`/clase dedicada; acotar `threshold` (p. ej. 1–1000); persistir el buffer de forma durable o aceptar pérdida documentada; pruebas de claves con `_` y cambio de día.
- **ISO:** 27001 A.8.26, A.8.16, A.8.15; 27002 8.26, 8.16, 8.15; 27034.

### ME-06 — Auditoría con PII en claro, sin valores anteriores y sin integridad/retención

- **Severidad:** Media
- **Ubicación:** `Backend/src/Infrastructure/Persistence/AppDbContext.cs:107-143` (`GenerateAuditLogs`), `:175-202` (`SerializeChanges`); `Backend/src/Infrastructure/Services/AuditService.cs:14-70`; `Backend/src/Api/Controllers/AuditController.cs:22-27`.
- **Descripción:**
  - `SerializeChanges` guarda el valor actual en claro de toda propiedad modificada de tipo string con longitud ≤ 20 (nombres, teléfonos, IPs, correos cortos, nombres de rol, etc.); los valores > 20 se sustituyen por `[truncated]` y los `byte[]` por `[truncated]`, perdiendo el detalle del cambio y sin registrar valores anteriores.
  - En entidades creadas (`Added`) `Changes` es `null`: no hay evidencia de los valores iniciales.
  - Cualquier usuario con `audit.view` ve todos los registros, `Changes` e `IpAddress`, sin filtrado por jerarquía/ámbito.
  - No hay protección de integridad (append-only/WORM, hash encadenado o envío externo), retención definida ni alertas sobre eventos sensibles (cambios de roles/permisos, borrados, logins fallidos).
- **Impacto:** Exposición de PII a más personas de las necesarias (privacidad), imposibilidad de reconstruir cambios, auditoría manipulable por un administrador de BD y retención arbitraria.
- **Remediación:** política de auditoría con catálogo de eventos y campos permitidos; redactar/enmascarar PII o usar hashes; registrar `oldValue`/`newValue` de forma estructurada y controlada (o IDs de referencia); registrar creación; restringir acceso por rol/jerarquía; almacenamiento append-only/encadenado y exportación a SIEM; retención y purga definidas; alertas en eventos críticos.
- **ISO:** 27001 A.8.15, A.8.16, A.5.34; 27002 8.15, 8.16, 5.34; 27701 8.5 / 7.2.x (PII en logs).

### ME-07 — Envío de correo poco fiable y TLS condicionado al puerto

- **Severidad:** Media
- **Ubicación:** `Backend/src/Infrastructure/Services/SmtpEmailSender.cs:30-49`; `Backend/src/Infrastructure/DependencyInjection/InfrastructureServiceRegistration.cs:46-68`; `Backend/src/Infrastructure/Services/EmailTemplates.cs` (revisar codificación HTML de nombre/marca).
- **Descripción:** `EnableSsl = _port == 587` supone STARTTLS solo en 587; en 465 (SMTPS) o puertos alternativos no negocia TLS correctamente, pudiendo fallar el envío o transmitir credenciales/datos sin la protección esperada. El `catch` registra y **traga** la excepción: la API responde «correo enviado» aunque el envío haya fallado, sin reintentos ni alertas. El envío es síncrono en la petición HTTP (latencia y timeout). `FromEmail` por defecto es `noreply@avengers.com`, ajeno a la marca configurada. Debe verificarse en las plantillas la codificación HTML de `FirstName`/`businessName` para evitar inyección HTML en correos.
- **Impacto:** Usuarios bloqueados fuera de su cuenta sin saberlo; fallos silenciosos de recuperación/cambio de correo; riesgo de TLS incorrecto; correos mal clasificados como spam por remitente/dominio no alineado.
- **Remediación:** usar MailKit (o `SmtpClient` con `EnableSsl` correcto y `ServicePointManager`/`SslProtocols` modernos) con `SecureSocketOptions` (`SslOnConnect` para 465, `StartTls` para 587); no silenciar errores: devolver fallo, encolar en outbox con reintentos y alertas; configurar SPF/DKIM/DMARC para el dominio remitente; usar el correo de la marca; codificar valores con `HtmlEncoder`; timeout y cancelación.
- **ISO:** 27001 A.8.20, A.8.24; 27002 8.20, 8.24; 27701 (notificaciones y comunicaciones con titulares).

### ME-08 — Privacidad/legal: enlaces vacíos, sin consentimiento ni derechos de titulares; numeración local de cotizaciones

- **Severidad:** Media
- **Ubicación:** `Frontend/Vista-clientes/src/app/shared/layout/site-footer.html:45-46` (Aviso legal y Privacidad apuntan a `/acerca`); `Frontend/Vista-clientes/src/app/app.routes.ts` (sin rutas de privacidad/términos); `Frontend/Vista-clientes/src/app/core/services/quote.service.ts:24-33, :56-64` (secuencia y numeración en `localStorage`); `Frontend/Vista-clientes/src/app/core/services/quote-pdf.service.ts` (cláusulas legales en el PDF); `Frontend/Vista-clientes/src/index.html` (Google Fonts y analítica).
- **Descripción:** No existe página real de aviso legal ni de política de privacidad; ambos enlaces conducen a «Acerca de». No hay mecanismo para ejercer derechos de acceso, rectificación, supresión, oposición, portabilidad ni canal de contacto de privacidad; no hay banner/consentimiento para cookies, fuentes de terceros o analítica (aunque la analítica es propia y anónima, conviene evaluar base legal y transparencia). El PDF de cotización cita Ley 172-13 (Protección de Datos Personales), Ley 126-02 (Comercio Electrónico, Documentos y Firmas Digitales) y Ley 358-05 (Protección al Consumidor), lo que evidencia intención de cumplimiento, pero no hay políticas ni procesos que lo respalden. La numeración de cotizaciones se genera en el navegador (secuencia en `localStorage`), por lo que distintos dispositivos o la limpieza de almacenamiento producen números duplicados y no auditables.
- **Impacto:** Incumplimiento normativo en materia de protección de datos/consumidor y de las expectativas de ISO 27701/27018; pérdida de confianza; riesgo legal; trazabilidad comercial deficiente (cotizaciones duplicadas sin registro central).
- **Remediación:** publicar aviso legal, términos, política de privacidad y de cookies/analítica; habilitar canal de derechos de titulares y procedimiento documentado; evaluar si la analítica requiere consentimiento y documentar base legal; registrar cotizaciones en servidor con secuencia global única (UUID + número secuencial) o al menos UUID y control de duplicados; conservar evidencia de aceptación/versión de términos; definir retención y borrado.
- **ISO:** 27701 7.2, 7.3, 7.4, 8.2-8.5; 27018 8, 9, 10, 11; 27001 A.5.31, A.5.34; 27002 5.31, 5.34, 8.10.

### ME-09 — Configuración y credenciales por defecto en el repositorio

- **Severidad:** Media
- **Ubicación:** `Backend/src/Api/appsettings.json:8-27`; `Backend/src/Api/Properties/launchSettings.json`; `Backend/src/Infrastructure/Services/JwtOptions.cs:18-27` (aspecto positivo).
- **Descripción:** `appsettings.json` versiona `AllowedHosts: "*"`, cadena de conexión `Host=localhost;Database=proyecto_avengers;Username=postgres;Password=postgres`, `App:FrontendUrl`/`ApiUrl` en localhost y CORS limitado a `http://localhost:4200`/`4201`. `Jwt:Secret` no se versiona y `JwtOptions` falla rápido si falta o mide menos de 32 caracteres (correcto). `launchSettings.json` también está versionado (solo desarrollo). El riesgo es que un despliegue sin sobrescritura de configuración use las credenciales/URLs por defecto o que el repositorio se comparta con esas credenciales.
- **Impacto:** Si producción se configura por copia/herencia de `appsettings.json`, credenciales de BD triviales, enlaces de correo apuntando a localhost y CORS incorrecto; fuga de configuración interna.
- **Remediación:** usar `appsettings.Production.json` no versionado o variables de entorno/gestor de secretos; fail-fast en producción si la cadena de conexión, `AllowedHosts`, `App:FrontendUrl`/`ApiUrl` o SMTP contienen valores por defecto; eliminar credenciales del archivo o usar `dotnet user-secrets`/`.env` local; documentar variables requeridas; revisar `informacion-proyecto.xlsx` y `dev.py` por si contienen datos internos antes de compartir el repositorio.
- **ISO:** 27001 A.5.9, A.5.17, A.8.9, A.8.24; 27002 5.9, 5.17, 8.9, 8.24.

### ME-10 — Tokens y secretos operativos sin protección adicional en BD; trazabilidad de accesos

- **Severidad:** Media
- **Ubicación:** `Backend/src/Infrastructure/Persistence/Configurations/RefreshTokenConfiguration.cs:23-25`, `PasswordResetTokenConfiguration.cs:25`, `EmailChangeRequestConfiguration.cs:28-33`; `Backend/src/Infrastructure/Services/AuditService.cs`.
- **Descripción:** Complementando AL-05, el modelo de datos no incluye metadatos de sesión (dispositivo, última actividad), no hay política de limpieza de tokens expirados (crecen indefinidamente) y la trazabilidad de accesos se limita a `LastLoginAt`/`FailedLoginAttempts`. No consta auditoría explícita de eventos de autenticación (login exitoso/fallido, logout, cambio de contraseña) como eventos de seguridad consultables, ni alertas por accesos anómalos.
- **Impacto:** Dificultad para detectar y responder a incidentes de cuenta, acumulación de datos innecesarios y ausencia de evidencia forense.
- **Remediación:** modelo de sesiones con metadatos y purga programada de tokens expirados/revocados; registrar eventos de autenticación (con PII minimizada) en un registro de seguridad; alertas por múltiples fallos, viajes imposibles, cambios de privilegios; revisión periódica de accesos.
- **ISO:** 27001 A.8.15, A.8.16, A.5.16; 27002 8.15, 8.16, 5.16; 27701 8.5.

---

## 6. Hallazgos bajos y aspectos positivos

### BA-01 — Guards de frontend basados solo en la presencia de token

- **Severidad:** Baja
- **Ubicación:** `Frontend/Panel-administrativo/src/app/core/guards/auth.guard.ts:8-14`; `permission.guard.ts:15-23`; `Frontend/Panel-administrativo/src/app/core/services/auth.service.ts:76-100`.
- **Descripción:** `authGuard` devuelve `true` si existe cualquier valor en `localStorage['access_token']` (aunque esté caducado o manipulado); `permissionGuard` depende de los permisos cargados en memoria. La seguridad real recae en el backend (correcto), pero la UX y la defensa en profundidad mejoran si el guard valida expiración (`exp`) y espera a `loadUser()`/`/auth/me` antes de activar rutas.
- **Remediación:** decodificar `exp` (sin confiar en su firma), redirigir a login si expiró, resolver el bootstrap de usuario antes de activar rutas protegidas y manejar 401 de forma centralizada.
- **ISO:** 27002 8.5; 27001 A.8.5.

### BA-02 — `AboutService`: `section` arbitraria y nombre de archivo como texto alternativo

- **Severidad:** Baja
- **Ubicación:** `Backend/src/Infrastructure/Services/AboutService.cs:67-84`.
- **Descripción:** `section` se guarda tal cual en la entidad (el carpeta solo se normaliza para tres valores y el resto cae en `about`), y `file.FileName` original se almacena como `AltText`. No hay XSS por el binding de Angular, pero sí datos sucios y posibilidad de caracteres/etiquetas en atributos `alt` generados desde el nombre del archivo.
- **Remediación:** validar `section` contra una lista blanca; aceptar un texto alternativo explícito del formulario o limpiar el nombre; ignorar el nombre original para el almacenamiento.
- **ISO:** 27002 8.26, 8.28; 27001 A.8.26.

### BA-03 — Ausencia de pruebas de seguridad y de pipeline CI con controles

- **Severidad:** Baja
- **Ubicación:** `Backend/tests/ProyectoAvengers.Tests/` (solo 8 archivos de prueba: auth integration, public endpoints, branding dinámico, view tracker, reglas de borrado de roles, token service, validadores, factory). No se encontró configuración de CI/CD (`.github/workflows`, etc.).
- **Descripción:** Hay buena cobertura funcional básica, pero no existen pruebas para los fallos críticos/altos de esta auditoría (jerarquía de roles, escalada, uploads, cambio de correo, rate limiting, refresh concurrente, usuarios desactivados), ni pipeline que ejecute tests, SAST, SCA (`npm audit`/`dotnet list --vulnerable`) o escaneo de secretos.
- **Remediación:** añadir pruebas de regresión para cada hallazgo; pipeline CI con `dotnet test`, `npm ci` + `npm audit --omit=dev`, `dotnet list package --vulnerable`, SAST (CodeQL/Semgrep) y detección de secretos; gate de despliegue.
- **ISO:** 27001 A.8.25, A.8.29, A.8.31; 27002 8.25, 8.29, 8.31; 27034 (verificación).

### BA-04 — Archivos auxiliares y datos en la raíz del repositorio

- **Severidad:** Baja
- **Ubicación:** raíz del repositorio: `dev.py`, `informacion-proyecto.xlsx`, `CHANGELOG.md`, `README.md`.
- **Descripción:** `dev.py` (automatización local) e `informacion-proyecto.xlsx` están versionados. No se determinó su contenido; si el Excel contiene datos de negocio/personales o credenciales, su distribución con el repositorio sería una fuga. `.gitignore` sí excluye correctamente `uploads/`, `.env`, `appsettings.Local.json` y artefactos de build (positivo).
- **Remediación:** revisar y, si procede, retirar del control de versiones los archivos con datos internos o secretos; documentar el propósito de `dev.py` y sus requisitos.
- **ISO:** 27001 A.5.9, A.5.12, A.5.13; 27002 5.9, 5.12, 5.13.

### BA-05 — `ExceptionHandlingMiddleware`: mensajes de negocio expuestos como detalle 409

- **Severidad:** Baja
- **Ubicación:** `Backend/src/Api/Middleware/ExceptionHandlingMiddleware.cs:24-42`.
- **Descripción:** Toda `InvalidOperationException` se devuelve como 409 con `Detail = ex.Message`. Hoy los servicios lanzan esa excepción con mensajes de negocio controlados, pero si una librería o código futuro lanza `InvalidOperationException` con detalles internos, se filtrarán al cliente. El resto de excepciones devuelve un 500 genérico (correcto) y registra el detalle.
- **Remediación:** crear una excepción de dominio específica (p. ej. `BusinessRuleException`) para los mensajes destinados al usuario y tratar `InvalidOperationException` como error interno genérico; incluir un identificador de correlación en logs y respuesta.
- **ISO:** 27001 A.8.26, A.8.28; 27002 8.26, 8.28.

### Aspectos positivos verificados

- JWT con validación estricta de issuer, audience, lifetime y `ClockSkew = Zero`; secreto obligatorio de ≥ 32 caracteres (`JwtOptions.cs:18-27`).
- Contraseñas con BCrypt; tokens aleatorios de 64 bytes generados con `RandomNumberGenerator`.
- Recuperación de contraseña sin enumeración de usuarios, un único token activo por cuenta (invalida los anteriores), 1 hora de vigencia y enlace solo devuelto en `Development`.
- El cambio de contraseña revoca los refresh tokens activos (`AccountService.cs:68-76`) — patrón a replicar en el resto de flujos.
- Swagger habilitado solo en `Development`; HSTS y redirección HTTPS en entornos no-Development (`Program.cs:167-180`).
- Validación de `TaxRate` restringida a 0/0.16/0.18; PII de clientes en cotizaciones no se persiste en `localStorage` (solo líneas de productos, ajustes de cotización y secuencia local).
- `.gitignore` excluye `uploads/`, `.env`, `appsettings.Local.json`; no se encontró la contraseña de ejemplo de test en el historial como secreto real.
- Cabeceras de seguridad razonables en respuestas de la API (`X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, CSP con nonce).
- Marca dinámica desde administración (`business_name`, `logo_url`) aplicada a tienda, panel, correos y favicon.

---

## 7. Matriz de cumplimiento ISO/IEC

> Nota: ISO/IEC 27001:2022 define los requisitos del SGSI y los controles del Anexo A; ISO/IEC 27002:2022 proporciona la guía de implementación de esos controles. La evaluación es de escritorio sobre el repositorio; no sustituye una auditoría de certificación.

| Estándar | Resultado | Justificación principal |
|---|---|---|
| **ISO/IEC 27001:2022** | **No cumple** | No existe un Sistema de Gestión de Seguridad de la Información documentado: faltan alcance, política de seguridad, metodología y evaluación de riesgos, declaración de aplicabilidad (SoA), objetivos, roles/responsabilidades, competencia, auditoría interna, revisión por la dirección y mejora continua (cláusulas 4–10). Controles técnicos del Anexo A existen parcialmente (autenticación, RBAC, auditoría, validación), pero con brechas críticas (CR-01, CR-02, CR-03, CR-04) y sin evidencias de operación (revisión de accesos, gestión de incidentes, continuidad, proveedores). |
| **ISO/IEC 27002:2022** | **Parcial** | Implementado/parcial: 5.15 (control de acceso con fallos de jerarquía), 8.2 (RBAC con CR-01/AL-01, sin MFA), 8.3 (parcial), 8.5 (BCrypt, bloqueo; faltan MFA, política consistente y límites), 8.9 (configuración con secretos por defecto y CORS), 8.15 (auditoría automática, pero con PII en claro y sin integridad/retención), 8.24 (BCrypt; sin cifrado en reposo), 8.26/8.28 (validación parcial, uploads sin validación real), 8.8 (dependencias vulnerables), 8.23 (sin filtrado web/headers SPA). No cumple: 8.16 (monitoreo/alertas), 8.25 (SDLC seguro formal), 8.29 (pruebas de seguridad formales), 8.10 (eliminación de información), 5.34 (privacidad desde el diseño), 5.31/5.33–5.34 (gestión legal/privacidad), 5.23–5.30 (seguridad en uso de nube/servicios si aplica). |
| **ISO/IEC 27034** | **No cumple** | No hay proceso de seguridad de aplicaciones: inventario de aplicaciones y entorno, requisitos de seguridad, controles por capa, evaluación de riesgos de la aplicación, verificación y validación sistemáticas (SAST/DAST/SCA), gestión de vulnerabilidades del ciclo de vida ni madurez de controles. Existen controles puntuales (autenticación, validación de DTOs, manejo de errores) pero no un sistema 27034. |
| **ISO/IEC 27040** | **No cumple** | No hay política de seguridad de almacenamiento ni clasificación de datos; sin cifrado en reposo (base de datos, backups, `uploads`), sin gestión de claves, sin retención/eliminación segura ni sanitización de medios, sin copias de seguridad verificadas ni pruebas de restauración. Los tokens están en claro en BD, hay path traversal en borrado (AL-02) y uploads sin validación real (CR-03). |
| **ISO/IEC 27017** | **No aplica (estado actual) / brecha si se despliega en nube** | No hay servicios cloud ni configuración de nube en el repositorio (despliegue local/Docker). Si se aloja en nube, faltan: inventario de servicios y responsabilidad compartida, hardening de configuración, aislamiento de inquilinos, gestión de accesos privilegiados cloud, registro/monitoreo, gestión de imágenes y secretos, procedimientos de borrado portabilidad. |
| **ISO/IEC 27018** | **No aplica (sin nube pública) / brecha si aplica** | Trata PII de usuarios administrativos y datos de clientes en cotizaciones/WhatsApp. Sin nube pública no aplica directamente; si se despliega en nube, faltan inventario de PII, base legal/consentimiento, acuerdos de encargado, derechos de titulares, notificación de brechas, retorno/eliminación al finalizar, transparencia sobre subprocesadores y registros de acceso a PII. |
| **ISO/IEC 27701** | **No cumple** | No existe Sistema de Gestión de Privacidad (PIMS): roles controlador/encargado, base legal, inventario de PII, minimización y exactitud, consentimiento, derechos de titulares (acceso, rectificación, supresión, oposición, portabilidad), retención, DPO/responsable de privacidad, evaluación de impacto (EIPD), gestión de incidentes con PII, contratos con terceros/transferencias internacionales y privacidad desde el diseño y por defecto. El sitio no publica política de privacidad real y los enlaces legales apuntan a «Acerca de». |

### Síntesis de controles del Anexo A (27001:2022) evaluados

| Control | Estado | Observación |
|---|---|---|
| A.5.15 Control de acceso | Parcial | RBAC y jerarquía existen, pero CR-01/AL-01 permiten escalada y gestión entre pares. |
| A.5.16 Gestión de identidades | Parcial | Sin normalización robusta, sin MFA, sin revocación completa. |
| A.5.17 Credenciales | Parcial | BCrypt y tokens aleatorios; política débil y tokens en claro en BD. |
| A.5.18 Derechos de acceso | Parcial | Rol/permisos existen; fallos de jerarquía y claims obsoletos hasta 15 min. |
| A.5.24–5.26 Gestión de incidentes | No cumple | Sin procedimientos, monitoreo ni alertas documentadas. |
| A.5.29–5.30 Continuidad | No cumple | Sin planes de continuidad/recuperación documentados. |
| A.5.31–5.34 Legal/privacidad | No cumple | Sin políticas de privacidad reales ni registro de bases legales. |
| A.8.2 Privilegios | Parcial | Ver CR-01/AL-01. |
| A.8.5 Autenticación segura | Parcial | BCrypt y bloqueo; faltan MFA, política y revocación. |
| A.8.8 Vulnerabilidades | Parcial | Escaneos manuales evidencian CVE; sin proceso continuo. |
| A.8.9 Configuración | Parcial | Secretos por defecto, CORS localhost, AllowedHosts abierto. |
| A.8.15 Registro | Parcial | Auditoría automática; PII en claro, sin integridad/retención. |
| A.8.16 Monitoreo | No cumple | Sin monitoreo/alertas/SIEM. |
| A.8.24 Criptografía | Parcial | BCrypt/JWT; sin cifrado en reposo ni gestión de claves. |
| A.8.25 Ciclo de vida seguro | No cumple | Sin SDLC seguro formal. |
| A.8.26 Requisitos de seguridad | Parcial | Validaciones incompletas; uploads y settings débiles. |
| A.8.28 Codificación segura | Parcial | Buenas prácticas puntuales; CR-03, AL-02, ME-03. |
| A.8.29 Pruebas de seguridad | No cumple | Sin pruebas de seguridad ni SAST/DAST/SCA automatizados. |

---

## 8. Hoja de ruta de remediación priorizada

### Fase 0 — Inmediata (≤ 72 horas): bloqueantes críticos

1. **CR-01:** añadir comprobaciones de jerarquía en `RolesController` (Update/Delete/AssignPermissions/Create) y filtrar `GetPermissions`; proteger SuperAdmin.
2. **CR-02:** eliminar `confirmationUrl` de la respuesta; confirmación POST autenticada/por correo; normalizar y revalidar unicidad; reiniciar `EmailConfirmed`; revocar sesiones.
3. **CR-03:** validar magic bytes/re-codificar imágenes, generar nombre/extensión seguros, servir `/uploads` con cabeceras seguras/dominio separado; bloquear HTML/JS/SVG.
4. **CR-04:** rechazar login/refresh/me de usuarios con `IsActive == false` o `DeletedAt != null`; revocar tokens al desactivar/eliminar; manejar `User == null`.
5. **AL-02:** canonicalizar y contener rutas en `DeleteAsync`; lista blanca de claves de configuración.
6. **AL-03:** fail-fast sin SMTP en producción; no registrar cuerpos de correo; redactar tokens.

### Fase 1 — 1 a 2 semanas: altos y endurecimiento

7. **AL-01:** jerarquía estricta en usuarios (sin pares ni autodesactivación), protección del último SuperAdmin.
8. **AL-04:** rate limiting particionado por IP/usuario/endpoint y `ForwardedHeaders`.
9. **AL-05/ME-10:** revocación de tokens en todos los cambios sensibles; hash de tokens en BD; `security_stamp`/versión; sesiones con metadatos; limpieza de expirados.
10. **AL-06:** mensajes/tiempos uniformes, límites de longitud, política de contraseñas, MFA para administradores.
11. **AL-07:** logout con refresh token real; `refresh$` compartido en el interceptor; pruebas de concurrencia.
12. **AL-08:** migrar tokens a cookies HttpOnly o memoria + refresh HttpOnly; CSP/headers para los SPA; nonce/hash para script inline; SRI/fuentes autoalojadas; `no-store` en auth.
13. **AL-09:** actualizar paquetes .NET y Angular/zod; activar Dependabot y SCA en CI.
14. **ME-01/02/03/04/07/09:** validaciones completas, normalización de correo con índice case-insensitive, `TryFromBase64String`, cabeceras/caché, SMTP con TLS correcto y outbox, configuración por entorno sin secretos por defecto.

### Fase 2 — 2 a 4 semanas: medios restantes y base de cumplimiento

15. **ME-05:** analítica con claves permitidas, zona horaria de negocio y tracker robusto/durable.
16. **ME-06:** rediseño de auditoría (PII minimizada, old/new, integridad, retención, acceso restringido, alertas).
17. **ME-08:** publicar aviso legal, privacidad, cookies; canal de derechos; numeración global de cotizaciones; consentimiento/transparencia de analítica.
18. **BA-01 a BA-05:** guards, `section`/alt de galería, excepciones de dominio, limpieza de archivos auxiliares y pruebas de regresión.
19. **Gobierno:** inventario de activos y datos (PII/mapa de flujos), matriz de roles y revisión de accesos, política de contraseñas/sesiones, gestión de backups cifrados y prueba de restauración, gestión de logs y retención, procedimiento de respuesta a incidentes, política de privacidad y bases legales.

### Fase 3 — 1 a 3 meses: certificación y madurez

20. **ISO/IEC 27001:** definición del SGSI (alcance, política, metodología de riesgos, SoA, objetivos, auditoría interna, revisión por dirección); implantación de controles faltantes y recolección de evidencias.
21. **ISO/IEC 27701 / 27018:** PIMS, EIPD, acuerdos de procesamiento, registro de actividades de tratamiento, derechos de titulares; si se usa nube, controles 27017/27018.
22. **ISO/IEC 27034 / 27040:** SDLC seguro con requisitos de seguridad, threat modeling, SAST/DAST/SCA en CI, gestión de vulnerabilidades; política de almacenamiento con cifrado en reposo, gestión de claves, retención y borrado seguro.
23. **Validación externa:** pentest independiente, escaneo de infraestructura, revisión de configuración del servidor web/CDN y prueba de continuidad/recuperación.

---

## 9. Anexo: evidencia de dependencias

### Backend (`dotnet list package --vulnerable --include-transitive`, net8.0)

| Proyecto | Paquete | Versión | Gravedad | Advisory |
|---|---|---:|---|---|
| Api, Infrastructure | Microsoft.Extensions.Caching.Memory | 8.0.0 | High | GHSA-qj66-m88j-hmgj |
| Api, Infrastructure | System.Text.Json | 8.0.0 | High | GHSA-hh2w-p6rv-4g7w, GHSA-8g4q-xg66-9fp4 |

### Frontend (`npm audit --omit=dev`)

| Proyecto | Paquete | Versión bloqueada | Gravedad | Advisory |
|---|---|---:|---|---|
| Vista-clientes | @angular/router | 22.1.7 | High | GHSA-ff3f-86qr-9cv3, GHSA-62vg-58rm-qff7, GHSA-57xq-rjx2-v5xh |
| Vista-clientes | zod | 4.4.3 | High | GHSA-mrhx-c7xc-m3w5 |
| Panel-administrativo | @angular/router | 22.0.8 | High | GHSA-ff3f-86qr-9cv3, GHSA-62vg-58rm-qff7, GHSA-57xq-rjx2-v5xh |
| Panel-administrativo | zod | 4.4.2 | High | GHSA-mrhx-c7xc-m3w5 |
| Panel-administrativo | @angular/compiler | 22.0.8 | Moderate | GHSA-hh8m-fm6v-7cvg |
| Panel-administrativo | @angular/common (+ @angular/core, @angular/forms, @angular/platform-browser) | 22.0.8 | Moderate | GHSA-p297-fm68-3q8c |

> Nota: las advertencias de `@angular/router` afectan a Server-Side Rendering; ambos proyectos están configurados como aplicaciones CSR sin entrada SSR en `angular.json`, por lo que su explotabilidad directa es baja, pero se recomienda actualizar igualmente.

---

*Informe generado en modalidad de auditoría de solo lectura. No se modificó código de la aplicación ni se ejecutaron cambios en base de datos o despliegue.*

