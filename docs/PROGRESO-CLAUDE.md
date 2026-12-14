# Progreso de Franco y Claude Code

Registro para los avances de Franco. El punto de partida es el
[reparto de funcionalidades](COORDINACION-EQUIPOS.md). Al tomar una tarea,
anotar su ID, rama, archivos compartidos, prueba, evidencia y dependencia.

El PR #83 es el último trabajo de Franco identificado para esta
integración. Los detalles de la reconciliación están en el
[reporte integral](AUDITORIA-INTEGRAL-ESTADO-ACTUAL.md).

## Opcionales por pasajero, etapa A (13/12/2026)

- **PR en borrador, no mergear todavía:** rama `fran/opcionales-registro`. El diseño está en
  [opcionales](superpowers/specs/2026-12-10-opcionales-design.md).
- **Hecho:** catálogo por contrato, alta y anulación con motivo, listado con
  totales, impresión, Excel y CSV. Escribe Administrador y lee Atención.
  No registra cobros ni toca cuentas o Caja.
- **Archivos compartidos:** `server.js` (rutas de Atención),
  `assets/js/app.js`, `assets/js/modules/attention.js`,
  `assets/js/modules/admin-navigation.js` y
  `assets/js/modules/responsive-tables.js`.
- **Prueba:** `scripts/contract-extras.test.js` y
  `scripts/contract-extras-view.test.js`. Recorrido en Chrome con datos
  ficticios.
- **Pendiente:** mergear antes la 0083 de Contratos (sin ella falla la guarda de
  migraciones consecutivas); aplicar 0084 en Supabase con OK propio; etapa B
  (cobro aparte).
