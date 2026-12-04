# Progreso del equipo B (Franco / Claude Code)

Rama: `fran/panel-comercial-operaciones`. Coordinación en
[COORDINACION-EQUIPOS.md](COORDINACION-EQUIPOS.md).

## Cola de trabajo

Mientras la matriz de 251 funcionalidades no esté publicada, la cola sale del
[estructura del panel](ESTRUCTURA-PANEL.md) (submódulos pendientes) y de la
auditoría del 04/12 contra el plan maestro.

| Id provisorio | Tarea | Estado | Evidencia |
|---|---|---|---|
| B-01 | Operaciones: Transporte, Hotelería y Coordinadores con vistas reales | Hecho | `academic.test.js`, `operaciones.e2e.js` 4/4 |
| B-02 | Turismo tradicional: dashboard, destinos, disponibilidad, consultas, próximas salidas, pasajeros, reporte de reservas | Pendiente | — |
| B-03 | Configuración: pantallas sin función (sucursales, medios de pago, cuentas financieras, plantillas, automatizaciones, importaciones) | Pendiente; varias son compartidas con A | — |
| B-04 | Buscador global del panel | Pendiente | — |
| B-05 | Ancho de Pasajeros a 1920 px: doble render del shell al cargar | Pendiente | — |

## Registro

- 04/12: #83 deja 22/22 suites de navegador y 355/355 pruebas de Node.
- 04/12: B-01. El listado de salidas (`departureDirectory`) devuelve transporte,
  alojamiento y coordinación de la última revisión logística y acepta
  `sin=transporte|alojamiento|coordinacion`. Sin migración. Menú con las tres
  rutas. 356/356 Node; `admin-workspace`, `operaciones` y `academico` en Chrome.
