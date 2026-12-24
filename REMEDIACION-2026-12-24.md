# Remediación de auditoría — 2026-12-24

Este documento resume las correcciones aplicadas sobre los hallazgos de [`AUDITORIA-2026-12-20.md`](AUDITORIA-2026-12-20.md), separando lo verificado en el repositorio de lo que requiere operación, infraestructura o auditoría externa.

> **Alcance:** las remediaciones son técnicas y verificables en el código y pruebas automatizadas. No constituyen por sí solas una certificación ISO/IEC 27001, 27701, 27034, 27040 ni 27018; estas requieren alcance, políticas, declaración de aplicabilidad, auditoría interna, revisión por la dirección y evidencia operativa.

## Hallazgos críticos

| ID | Remediación aplicada | Evidencia principal |
|----|----------------------|---------------------|
| **CR-01** | Operaciones de roles (`crear`, `editar`, `eliminar`, `asignar permisos`) comparan nivel del actor contra rol destino, limitan permisos a niveles accesibles, impiden elevar privilegios, protegen el último SuperAdmin y filtran `GetPermissions` por nivel del usuario. | `RolesController.cs`, `RoleDeletionRulesTests.cs`, `SecurityRegressionTests.cs` |
| **CR-02** | Cambio de correo normalizado y único; solicitud anterior invalidada; token de un solo uso guardado como hash; confirmación `POST /api/v1/account/change-email/confirm` autenticada; sin token ni enlace en la respuesta; reinicio de `EmailConfirmed`; revocación de sesiones y correo verificado al confirmar. | `AccountController.cs`, `AccountService.cs`, `EmailChangeRequestConfiguration.cs`, `AuthIntegrationTests.cs` |
| **CR-03** | Validación de imágenes por firma mágica y extensión derivada del formato detectado (solo jpg/jpeg/png/webp); nombre aleatorio; `/uploads` servido con `X-Content-Type-Options: nosniff`, CSP sandbox y sin scripts; se rechaza SVG/HTML/JS. | `ImageFileValidator.cs`, `LocalFileStorage.cs`, `SecurityHeadersMiddleware.cs`, `SecurityRegressionTests.cs` |
| **CR-04** | Login y refresh rechazan usuarios inactivos o eliminados lógicamente; `GetMeAsync` valida estado; cada petición JWT valida `stamp` y usuario activo/no borrado; desactivar/eliminar revoca refresh tokens. | `AuthService.cs`, `TokenService.cs`, `UserService.cs`, `Program.cs`, `AuthIntegrationTests.cs` |

## Hallazgos altos

| ID | Remediación aplicada | Evidencia principal |
|----|----------------------|---------------------|
| **AL-01** | Jerarquía estricta para operar sobre terceros; impide auto-desactivarse, editarse roles o gestionar pares del mismo nivel; bloquea eliminar/desactivar al último administrador activo de máximo nivel; visibilidad y acceso usan el nivel máximo. | `UserService.cs`, `SecurityRegressionTests.cs` |
| **AL-02** | Lista blanca de claves de configuración y validación de URL; `DeleteAsync` canonicaliza con `Path.GetFullPath` y exige prefijo estricto del directorio de uploads. | `SettingsService.cs`, `LocalFileStorage.cs`, `SecurityRegressionTests.cs` |
| **AL-03** | `Production` falla al arrancar si SMTP no está configurado; `MockEmailSender` no registra cuerpo ni asunto completo; el envío SMTP propaga errores, usa TLS según puerto y timeout. | `Program.cs`, `InfrastructureServiceRegistration.cs`, `MockEmailSender.cs`, `SmtpEmailSender.cs` |
| **AL-04** | Rate limiting particionado por IP/usuario con políticas `Auth`, `Admin`, `Catalog`; `ForwardedHeaders` para proxies de confianza; `Retry-After`. | `Program.cs` |
| **AL-05** | Tokens de refresh, reset y cambio de correo guardados como hash SHA-256; `security_stamp` en JWT; revocación de tokens en reset, cambio de contraseña/correo, desactivación, eliminación y cambio de roles; `logout-all`; refresh tolerante a concurrencia y usuario eliminado. | `TokenHasher.cs`, `TokenService.cs`, `AuthService.cs`, `AuthController.cs`, migración `SecurityHardening`, `AuthIntegrationTests.cs` |
| **AL-06** | Política de contraseña única (8–128, letra y número) en login/reset/cambio/alta; longitud máxima en login; respuesta genérica y hash ficticio para uniformar tiempos; bloqueo y rate limit por IP/cuenta. MFA queda como control pendiente de infraestructura (ver brechas). | `AuthValidators.cs`, `AdminValidators.cs`, `AuthService.cs`, tests de validadores |
| **AL-07** | Logout usa cookie HttpOnly de refresh y el backend revoca el refresh real; interceptor comparte un único `refresh$` con `shareReplay`; refresh concurrente seguro; panel ofrece `logout-all`. | `AuthController.cs`, `auth.service.ts`, `auth.interceptor.ts`, `layout.ts` |
| **AL-08** | Access token solo en memoria; refresh en cookie HttpOnly/Secure/SameSite=Strict; sin tokens en `localStorage`; CSP/meta y cabeceras de seguridad en SPA y API; Google Fonts reemplazado por `@fontsource/inter` autoalojado; script inline de accesibilidad eliminado y movido al bundle. | `AuthController.cs`, `auth.service.ts`, `index.html`, `main.ts`, `angular.json`, `SecurityHeadersMiddleware.cs` |

## Hallazgos medios

| ID | Remediación aplicada | Evidencia principal |
|----|----------------------|---------------------|
| **ME-01** | Fechas normalizadas a UTC (`UtcDateTimeUtils.Normalize`), serialización correcta de restricciones `Config`, `ChangeDetectorRef.markForCheck`, carga de imágenes y `OnPush` del panel. | Commits `111b3fc`, `c3b1dc8`; tests existentes |
| **ME-02** | Correo normalizado (trim + minúsculas) y unicidad con índice `uq_users_email_lower` sobre `lower(email)`; una solicitud pendiente por usuario; revalidación en confirmación. | `UserConfiguration.cs`, migración `SecurityHardening`, `UserService.cs`, `AccountService.cs` |
| **ME-03** | `RowVersion` validado con `TryFromBase64String` y longitud esperada; SKU normalizado en mayúsculas; unicidad y manejo de colisiones de índice. | `ProductService.cs`, `CategoryService.cs` |
| **ME-04** | `Cache-Control: no-store` en endpoints de autenticación/perfil; URLs de correo desde configuración `App:*` (no `Request.Host`); CSP en SPA y API; `AllowedHosts` configurable; `launchSettings` solo desarrollo. | `SecurityHeadersMiddleware.cs`, `Program.cs`, `AuthController.cs`, `AccountController.cs` |
| **ME-05** | Analítica con lista blanca de páginas, validación de producto, tracker tolerante a `_`, zona horaria de negocio (`America/Santo_Domingo` vía `BusinessClock`), umbral acotado y flush con manejo de errores. | `AnalyticsController.cs`, `InMemoryViewTracker.cs`, `StatsService.cs`, `BusinessClock.cs`, `SecurityRegressionTests.cs` |
| **ME-06** | Auditoría redacta PII y valores sensibles, registra cambios estructurados sin volcar strings completos, filtra logs por jerarquía/nivel del actor y excluye acciones de usuarios de nivel superior. | `AppDbContext.cs`, `AuditService.cs`, tests de regresión |
| **ME-07** | TLS SMTP según puerto, timeout/cancelación, propagación de fallos, plantillas codificadas y remitente configurable. SPF/DKIM/DMARC queda como tarea operativa. | `SmtpEmailSender.cs`, `EmailTemplates.cs` |
| **ME-08** | Páginas reales de Aviso legal, Privacidad y Cookies con Ley 172-13, 126-02 y 358-05; canal de derechos; banner de consentimiento y analítica desactivada por defecto; enlaces del footer corregidos; cotizaciones registradas en servidor con UUID y número único `COT-AAAA-####`. | `legal-page.ts`, `cookie-banner.ts`, `consent.service.ts`, `QuoteRegistryService.cs`, `QuotesController.cs`, migración `AddQuoteRegistry` |
| **ME-09** | Secretos JWT fuera del repositorio; fail-fast de producción para conexión/URLs/SMTP; documentación de variables y propósito de `dev.py`; revisión de `informacion-proyecto.xlsx` (contiene esquema/documentación, sin credenciales ni PII). | `Program.cs`, `JwtOptions.cs`, `README.md`, `SECURITY.md` |
| **ME-10** | Metadatos de sesión (`last_used_at`, `revoked_reason`, `user_agent`, `invalidated_at`), revocación en cascada, purga de tokens expirados en job y eventos de autenticación auditables. | migración `SecurityHardening`, `RefreshToken.cs`, `AuthService.cs`, `StatsFlushJob`/jobs de mantenimiento |

## Hallazgos bajos

| ID | Remediación aplicada |
|----|----------------------|
| **BA-01** | Guards validan sesión contra `/auth/me`, decodifican `exp` del access token y esperan los permisos del servidor antes de activar rutas. |
| **BA-02** | `AboutService` valida `section` contra lista blanca y no usa el nombre original del archivo como texto alternativo. |
| **BA-03** | Suite de pruebas de seguridad/regresión (63 pruebas) y workflow CI con build, tests, `npm audit`, SCA NuGet, CodeQL y escaneo de secretos. |
| **BA-04** | `dev.py` documentado como herramienta local con conexión configurable por entorno; Excel revisado sin secretos; `SECURITY.md` añadido. |
| **BA-05** | Excepciones de negocio tipadas (`BusinessRuleException`) y `ExceptionHandlingMiddleware` solo expone esos mensajes; el resto devuelve 500 genérico con identificador de correlación. |

## Verificación ejecutada

- `dotnet test Backend/tests/ProyectoAvengers.Tests/ProyectoAvengers.Tests.csproj`: **63 superadas, 0 errores**.
- `npm run build` en `Frontend/Panel-administrativo` y `Frontend/Vista-clientes`: correcto.
- `npm audit --omit=dev`: **0 vulnerabilidades** en ambos frontends.
- `dotnet list ... package --include-transitive --vulnerable`: sin paquetes vulnerables.
- Migraciones `SecurityHardening` y `AddQuoteRegistry` aplicadas en PostgreSQL local.

## Brechas que requieren acciones fuera del repositorio

1. **MFA (TOTP/WebAuthn)**: no implementado; requiere decisión de producto, gestión de secretos y pruebas con usuarios reales.
2. **Pentest externo y prueba de carga**: el código y las pruebas automatizadas no sustituyen una evaluación independiente.
3. **Infraestructura y despliegue**: TLS del proxy, HSTS en el borde, CSP de servidor web/CDN para los SPA, cabeceras en producción, gestión de secretos (Vault/KMS), backups cifrados y restauración probada.
4. **Correo transaccional**: configurar dominio remitente real con SPF, DKIM y DMARC; proveedor con reintentos/outbox si se requiere garantía de entrega.
5. **ISO/IEC 27001/27701/27018/27040**: definir alcance, SoA, análisis de riesgos, políticas, roles, auditoría interna, revisión por la dirección, retención/borrado documentados y evidencias operativas.
6. **Protección de datos**: revisar bases legales con asesoría legal dominicana, registrar actividades de tratamiento y designar responsable/encargado cuando aplique.
