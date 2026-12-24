# Política de seguridad

## Versiones soportadas

La rama `desarrollo` recibe correcciones de seguridad y es la única rama de integración para cambios. `master` no se actualiza desde el entorno de desarrollo sin revisión.

## Cómo reportar una vulnerabilidad

No publiques detalles explotables en un issue público. Envía un reporte privado al mantenedor del repositorio o utiliza el canal de seguridad privado de GitHub (Security → Report a vulnerability) indicando:

- Componente afectado (API, panel administrativo o tienda).
- Pasos para reproducir el problema y el impacto esperado.
- Versión o commit donde lo observaste.
- Evidencia mínima necesaria (sin datos personales reales ni secretos).

Se acusará recibo lo antes posible y se coordinará la corrección y la divulgación responsable.

## Alcance y limitaciones conocidas

Las remediaciones técnicas aplicadas están documentadas en [`REMEDIACION-2026-12-24.md`](REMEDIACION-2026-12-24.md). Este repositorio no certifica el cumplimiento formal de ISO/IEC 27001 ni ISO/IEC 27701: los controles organizativos, la infraestructura, el pentest externo, el MFA y la operación continua deben verificarse y documentarse fuera del código.
