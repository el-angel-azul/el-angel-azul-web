# Arquitectura de El Ángel Azul

## Entornos y límites

La aplicación usa Node.js y un frontend con módulos JavaScript. El servidor
entrega los archivos estáticos, valida las sesiones y consulta Postgres.
La [estructura del panel](ESTRUCTURA-PANEL.md) describe las dos unidades
y el alcance de cada perfil.

El entorno local usa PGlite y las migraciones versionadas en
`supabase/migrations`. El servidor de demo escucha únicamente en loopback.
Su modo de acceso libre usa una base ficticia en memoria. Las claves de
proveedores exportadas se descartan en la demo. Reiniciar pierde los
cambios de la sesión local.

Hostinger aloja el sistema publicado y Supabase aloja la base oficial.
El estado de publicación y las migraciones aplicadas en producción
requieren comprobación en esos servicios. Las pruebas locales solo
acreditan el estado de la rama probada.

## Servicios y rutas

| Área | Entrada | Servicio principal |
|---|---|---|
| Inscripción | `/api/public/fichas`, `/api/public/fichas-tutor` y el contexto público del contrato | `lib/enrollment.js`, `lib/db.js` y validación compartida en `ficha-validation.js` |
| Atención | `/api/admin/atencion/` | `lib/attention.js`, contratos, refinanciaciones, bajas y liberados |
| Registro de contratos | `/api/admin/atencion/registro` | `lib/contract-registry.js` (filas y precios por fecha) y `lib/registry-import.js` (importador del Excel, solo simulación) |
| Reincorporación al precio vigente | `/api/admin/atencion/pasajeros/{id}/reincorporaciones` | `lib/student-reincorporation.js` (simular y grabar una versión nueva de la cuenta) |
| Baja automática por mora | `/api/tareas/bajas-automaticas` (tarea diaria, con clave) y `/api/admin/atencion/mora/{bajas-automaticas,feriados,pausas}` | `lib/automatic-withdrawals.js` (encendido, feriados, pausas y corrida) y `lib/student-planned-withdrawals.js` (a quién le corresponde) |
| Comercial estudiantil | `/api/admin/comercial` | `lib/student-commercial.js` y `lib/group-contract.js` |
| Contratos y salidas | `/api/admin/atencion/contratos/` y `/api/admin/academico/` | `lib/group-contract.js`, `lib/academic.js` y documentos |
| Finanzas | `/api/admin/finanzas/` y `/api/admin/pagos` | `lib/student-accounts.js`, `lib/student-delinquency.js` y `lib/payments-ledger.js` |
| Caja estudiantil y tradicional | `/api/admin/caja` y `/api/admin/caja/turismo` | `lib/cash-register.js` y el mismo libro de pagos |
| Portal privado | `/api/portal/` | `lib/passenger-portal.js`, cuenta, documentos, recibo y chequera |
| Documentos y ficha médica | `/api/admin/documentos/` y rutas por pasajero en el portal | `lib/documents.js`, `lib/medical-record.js`, `lib/medical-pdf.js` |
| Catálogo tradicional | Rutas públicas de turismo y adaptador administrativo | `lib/catalog.js`, `lib/catalog-visibility.js` y `lib/catalog-media.js` |

El frontend parte de `assets/js/app.js` y distribuye cada flujo entre
módulos de `assets/js/modules`. Para el guardado administrativo de
registros existentes, `lib/admin-write.js` comprueba versiones y
`persistence.js` envía las filas cambiadas. La ruta histórica
`/api/google-sheets?sheet=X` conserva la compatibilidad del panel y
deriva entidades migradas a Postgres cuando la configuración está
habilitada. Pagos e imputaciones se gestionan por sus servicios propios.

La sesión privada de Mi viaje es independiente de la administrativa.
El servidor verifica la pertenencia del pasajero en cada recurso. Las
firmas, fichas, documentos y datos médicos tienen rutas privadas.
El correo de adhesión se integra con Resend únicamente cuando están
configurados el remitente y la clave del proveedor.

## Fuentes de verdad y verificación

Las [entidades y restricciones](MODELO-DE-DATOS.md), los
[criterios de aceptación](CRITERIOS-DE-ACEPTACION.md) y el
[seguimiento](PROGRESO.md) describen el estado de cada área.

- `npm run dev -- --nucleo --libre` abre la demo local del circuito estudiantil.
- `npm run check` verifica sintaxis y ejecuta las pruebas en local.
- `PLAYWRIGHT_PATH=<node_modules/playwright> node scripts/e2e/caja.e2e.js`
  ejecuta un turno ficticio en Chrome. Los otros guiones están en
  `scripts/e2e/`. Para el caso de Excel del panel se usa
  `E2E_XLSX_PATH=<ruta a xlsx.full.min.js de xlsx 0.18.5>`.
- `npm run db:check` comprueba la conexión que esté configurada. Los
  guiones de pruebas y la demo usan la base aislada.
