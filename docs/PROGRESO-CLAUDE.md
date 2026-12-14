# Progreso de Franco y Claude Code

Registro para los avances de Franco. El punto de partida es el
[reparto de funcionalidades](COORDINACION-EQUIPOS.md). Al tomar una tarea,
anotar su ID, rama, archivos compartidos, prueba, evidencia y dependencia.

El PR #83 es el último trabajo de Franco identificado para esta
integración. Los detalles de la reconciliación están en el
[reporte integral](AUDITORIA-INTEGRAL-ESTADO-ACTUAL.md).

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
