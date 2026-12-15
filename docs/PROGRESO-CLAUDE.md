# Progreso de Franco y Claude Code

Registro para los avances de Franco. El punto de partida es el
[reparto de funcionalidades](COORDINACION-EQUIPOS.md). Al tomar una tarea,
anotar su ID, rama, archivos compartidos, prueba, evidencia y dependencia.

El PR #83 es el último trabajo de Franco identificado para esta
integración. Los detalles de la reconciliación están en el
[reporte integral](AUDITORIA-INTEGRAL-ESTADO-ACTUAL.md).

## Contratos: reincorporación al precio vigente (14/12/2026)

- **Rama:** `fran/reincorporacion`, solo local. Sin PR, sin push y sin aplicar
  la 0085 en la base oficial.
- **Hecho:** migración 0085, `lib/student-reincorporation.js` y la solapa
  «Reincorporación» de la ficha del pasajero en Atención. La deuda es el precio
  vigente menos lo pagado, en cuotas nuevas. Se simula y después se confirma,
  con motivo y auditoría. Graban Administrador y Atención. La rehabilitación de
  Caja no cambia. El título de esa pantalla de Caja pasa a «Rehabilitaciones».
- **Archivos compartidos:** `server.js`, `lib/student-accounts.js`,
  `lib/payments-ledger.js`, `lib/admin-audit.js`, `assets/js/app.js` y
  `assets/js/modules/attention.js`.
- **Prueba:** `scripts/reincorporation.test.js` y
  `scripts/e2e/reincorporacion.e2e.js`, con datos ficticios.
- **Dependencia:** integrar primero el PR 137 (migración 0084); sin él,
  `npm run check` marca el salto de numeración.
- **Pendiente:** reincorporar tras una baja ejecutada; contarlas en el informe
  de cartera; mostrar la solicitud en el historial de Mi viaje; respuestas 2, 3,
  4, 5, 6 y 8 del diseño.

## Contratos: registro maestro y precios (10/12/2026)

- **Publicado en `main` con los PR 131, 132 y 133:** ramas
  `fran/contratos-registro-api`, `fran/contratos-registro-panel` y
  `fran/contratos-registro-importador`. 0083 aplicada en la base oficial.
- **Hecho:** migración 0083, API, vista «Registro de contratos», precios con
  historial, CSV y simulación del importador.
- **Archivos compartidos:** `server.js` (rutas de Atención),
  `lib/admin-audit.js`, `assets/js/app.js`, `assets/js/modules/attention.js` y
  `assets/js/modules/admin-navigation.js`.
- **Prueba:** `scripts/contract-registry.test.js`,
  `scripts/contract-registry-view.test.js` y `scripts/registry-import.test.js`.
  Recorrido en Chrome con datos ficticios.
- **Pendiente:** confirmar en la oficina que la fecha de cada tramo es «desde»;
  carga real del Excel (hoy el importador no graba);
  serie por temporada y reincorporación.
