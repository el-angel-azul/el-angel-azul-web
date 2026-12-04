# Progreso del equipo B (Franco / Claude Code)

Rama: `fran/panel-comercial-operaciones`. Coordinación en
[COORDINACION-EQUIPOS.md](COORDINACION-EQUIPOS.md).

## Cola de trabajo

Workflow vigente: [plan de pendientes](superpowers/plans/2026-12-04-equipo-b-pendientes.md)
y [deploy y pendientes](superpowers/plans/2026-12-04-deploy-y-pendientes.md).
Mientras la matriz de 251 funcionalidades no esté publicada, la cola sale del
[estructura del panel](ESTRUCTURA-PANEL.md) (submódulos pendientes) y de la
auditoría del 04/12 contra el plan maestro.

| Id provisorio | Tarea | Estado | Evidencia |
|---|---|---|---|
| B-01 | Operaciones: Transporte, Hotelería y Coordinadores con vistas reales | Hecho | `academic.test.js`, `operaciones.e2e.js` 4/4 |
| B-02 | Turismo tradicional: dashboard, destinos, disponibilidad, próximas salidas, reporte de reservas | Hecho | `tourism-overview.test.js`, `business-directory.e2e.js` |
| B-02b | Turismo tradicional: consultas y pasajeros | Consultas hecho (B-12); pasajeros bloqueado: depende del modelo de personas y pagos de A | — |
| B-03 | Configuración: pantallas sin función (sucursales, medios de pago, cuentas financieras, plantillas, automatizaciones, importaciones) | Pendiente; varias son compartidas con A | — |
| B-04 | Buscador global del panel | Hecho | `global-search.test.js`, `buscador.e2e.js` 3/3 |
| B-06 | Reportes comerciales y operativos: exportación a Excel con fecha de corte y filtros | Hecho | `report-export.test.js`, `comercial.e2e.js`, `operaciones.e2e.js` 5/5 |
| B-07 | Dashboard general: contratos por completar y próximas reuniones | Hecho | `student-dashboard.test.js`, `admin-workspace.e2e.js` 82/82 |
| B-08 | Auditoría de las exportaciones de reportes | Hecho | `report-export.test.js` 3/3 |
| B-09 | Turismo Tradicional: exportar el reporte de reservas | Hecho | `tourism-overview.test.js`, `business-directory.e2e.js` |
| B-10 | Auditoría: resumen de cada exportación | Hecho | `report-export.test.js`, `admin-workspace.e2e.js` |
| B-11 | Lista autorizada de cada salida (migración 0053, a confirmar con A) | Hecho en rama | `departure-list.test.js`, `operaciones.e2e.js` 6/6 |
| B-12 | Consultas del Turismo Tradicional (migración 0054, a confirmar con A) | Hecho en rama | `tourism-inquiries.test.js`, `business-directory.e2e.js` |
| B-13 | Consultas en el buscador global y en el Dashboard del tradicional; la ñ en el buscador | Hecho | `global-search.test.js`, `tourism-overview.test.js` |
| B-14 | Menú sin enlaces muertos por perfil | Hecho | `admin-menu-access.test.js` |
| B-05 | Ancho de Pasajeros a 1920 px | Hecho: no era doble render | `admin-workspace.e2e.js` 81/81 ×4; rojo sin el arreglo 2/3 |

## Registro

- 04/12: #83 deja 22/22 suites de navegador y 355/355 pruebas de Node.
- 04/12: B-01. El listado de salidas (`departureDirectory`) devuelve transporte,
  alojamiento y coordinación de la última revisión logística y acepta
  `sin=transporte|alojamiento|coordinacion`. Sin migración. Menú con las tres
  rutas. 356/356 Node; `admin-workspace`, `operaciones` y `academico` en Chrome.
- 04/12: B-02. `GET /api/admin/turismo/resumen` (admin y agencia) deriva
  paquetes activos, disponibilidad, destinos y totales de `viajes`,
  `viajes_turismo_detalle` y `reservas_turismo`. Sin migración. Nuevo módulo
  `tourism-overview.js` y cinco opciones del menú tradicional. 357/357 Node,
  22/22 suites de Chrome.
- 04/12: B-05. Pasajeros se dibuja una sola vez. Al navegar solo por hash, el
  panel de la ruta anterior sigue visible hasta que la nueva carga sus datos y
  la prueba medía ese panel (0×0 al reemplazarse). La prueba marca el panel
  anterior y espera uno nuevo; se quitó el reintento de #83, que podía validar
  el layout de la ruta equivocada.
- 04/12: B-04. Buscador en el encabezado del panel y vista `#/admin/buscar?q=`.
  `GET /api/admin/buscar` devuelve hasta 5 resultados por grupo (pasajeros,
  contratos, salidas, oportunidades, reservas). Cada grupo se habilita con los
  perfiles de su menú; el vendedor ve solo su cartera. Los enlaces abren la
  pantalla que ya resuelve cada registro. 361/361 Node, 23/23 Chrome.
- 04/12: B-06. El plan maestro (p. 23) pide exportaciones con fecha de corte y
  filtros visibles. Reportes comerciales y Reporte operativo muestran «Datos al
  …» y exportan a Excel con `exportar=1`, que trae todas las filas filtradas
  (tope 5000 contratos y 2000 salidas; si se supera, pide acotar filtros). La
  primera hoja del archivo lista la fecha de corte y los filtros. Sin
  migración. 363/363 Node, 23/23 Chrome.
- 04/12: B-07. El plan (p. 23) pide en el Dashboard general reuniones y
  contratos por completar. `GET /api/admin/inicio-estudiantil` suma
  `contratos_por_completar` (contratos estudiantiles en borrador, el mismo
  criterio que «Contratos pendientes» del menú) y `reuniones` (las cinco
  próximas programadas, con enlace a su oportunidad). Sin migración. Los
  indicadores financieros del tablero no se tocaron. 364/364 Node, 23/23 Chrome.
- 04/12: B-08. El plan (p. 24) pide registrar las descargas. Cada exportación
  de Reportes comerciales y Reporte operativo deja un evento
  `reporte/exportar` con autor, filtros, cantidad de filas y fecha de corte.
  Consultar el reporte en pantalla no registra nada. Si el registro falla, la
  exportación no se entrega. Sin migración. 365/365 Node, 23/23 Chrome.
  Pendiente compartido: la exportación de Pasajeros (`app.js`) se arma en el
  navegador y no queda registrada.
- 04/12: B-09. El reporte «Reservas» del tradicional (Reportes) muestra la
  fecha de corte y exporta a Excel (paquetes y destinos). `GET
  /api/admin/turismo/resumen?exportar=1` registra `reporte/exportar` con
  `turismo_reservas`. La pantalla de Auditoría lista el evento pero no muestra
  su detalle (filtros, filas, corte), que queda en la base. Sin migración.
  366/366 Node, 23/23 Chrome.
- 04/12: B-10. Configuración → Auditoría muestra en «Detalle» el resumen de
  cada `reporte/exportar` (reporte, filas, corte, filtros). El detalle de los
  demás eventos sigue oculto; `admin-role-matrix.test.js` lo fija.
- 04/12: B-11. Lista autorizada (plan p. 22). Migración 0053
  `autorizaciones_lista_contingente`, de solo agregar. `GET|POST
  /api/admin/academico/contingentes/:id/lista`: lee admin, agencia y
  operaciones; autorizan admin y operaciones. Guarda la foto de los pasajeros
  activos con su control previo, la cantidad con pendientes (observación
  obligatoria si hay), quién y cuándo. Marca «Desactualizada» si la lista
  cambió. No cambia estados ni concede excepciones. El cálculo de control se
  extrajo a funciones compartidas sin cambiar el resultado del padrón.
  370/370 Node, 23/23 Chrome.
- 04/12: B-12. Consultas del tradicional. Migración 0054 `consultas_turismo`
  (paquete opcional y solo del tradicional, al menos teléfono o correo, estados
  nueva / en curso / convertida / descartada). Mismo recurso genérico que
  reservas y proveedores, con versión optimista. «Consultas» del menú deja de
  ser texto. La búsqueda del directorio ahora ignora tildes en los tres
  recursos. 372/372 Node, 23/23 Chrome.
- 04/12: B-13. El buscador global suma el grupo «Consultas de Turismo
  Tradicional» (admin y agencia) y el Dashboard general del tradicional la
  tarjeta «Consultas nuevas». Corrige un error de B-04: la consulta se
  normaliza en JS (la ñ queda «n») pero el `translate` de SQL no plegaba la
  ñ, así que un nombre con ñ nunca se encontraba. 372/372 Node, 23/23 Chrome.
- 04/12: B-14. Prueba nueva que cruza el menú de cada perfil con
  `adminCanAccessPath`: toda opción visible abre y ninguna oculta se abre por
  dirección (salvo el módulo propio, que el servidor acota). Encontró 7
  enlaces muertos: Atención veía Cobranzas y las opciones de cobro del
  tradicional (van a Caja) y Caja veía Pasajeros y Fichas de adhesión (van a
  Atención). El destino alternativo ahora se muestra solo al perfil dueño de
  ese módulo; Atención deja de ver la unidad Tradicional, que no podía usar.
  374/374 Node, 23/23 Chrome.
- 04/12: revisión de la rama antes del deploy (permisos, SQL con parámetros,
  escape en pantalla, mismo origen en POST). Se corrigió `sameIds`, que
  reordenaba la lista en cada comparación. Deploy no hecho: el conector de
  Supabase no ve la base oficial y 0053/0054 no están confirmadas con A; pasos
  en el workflow de deploy. 375/375 Node.
