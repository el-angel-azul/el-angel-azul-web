# Integración local del origen 83acc17

Corte de este inventario: adaptación funcional hasta `b69288d`, guarda documental `472dfef` e inventario SQL `ded3680`, 4 de diciembre de 2026.
Origen consultado: `/private/tmp/eaa-nucleo`, rama `agustin/integracion-pr83-circuito`.
Se comparan los commits `1190160..83acc17`: 49 commits y 40 archivos modificados.
La adaptación conserva el trabajo posterior de la rama receptora: son parches
seleccionados, no sustituciones de archivos completos ni una integración a `main`.

No se hizo push, despliegue, conexión a una base real ni validación de producción.
Los documentos del origen que mencionan producción son antecedentes por cotejar,
no evidencia nueva de este trabajo. El cambio sin commit existente en
`docs/DECISIONES-PENDIENTES.md` del origen permanece intacto y fuera del delta.

## Inventario completo: código y pruebas adaptados (29 archivos)

Cada ruta de la columna izquierda conserva su ubicación en la rama receptora.
Los hashes corresponden a commits locales de integración, no al origen.

| Archivo | Estado y alcance en la rama receptora | Commit receptor |
|---|---|---|
| `assets/js/app.js` | Parche adaptado: acceso al editor de reglas de mora; conserva navegación y contratos locales de importación. | `dbbff4f` |
| `assets/js/modules/academic.js` | Parche adaptado: cierre operativo y exportación de revisiones autorizadas completas. | `a1021cd` |
| `assets/js/modules/accounts.js` | Parche adaptado: opción explícita para abrir el editor de reglas. | `3364132` |
| `assets/js/modules/attention.js` | Parche adaptado: simulación grupal, precisión monetaria y recuperación de sesión sin perder borradores. | `53ec62b` |
| `assets/js/modules/cash-register.js` | Parche adaptado: encabezados accesibles del resumen histórico; conserva revisión de arqueo y cierre desactualizado. | `012b186` |
| `lib/academic.js` | Parche adaptado: precarga financiera, cierre que conserva logística y consulta de revisión autorizada. | `a1021cd` |
| `lib/admin-audit.js` | Parche adaptado: resumen seguro de exportaciones autorizadas, sin datos privados. | `21727a2` |
| `lib/attention.js` | Parche adaptado: consumo de la precarga financiera; conserva protecciones y notas existentes. | `53ec62b` |
| `lib/format-money.js` | Ayuda de formato exacto incorporada sin sustituir el módulo receptor. | `53ec62b` |
| `lib/group-contract.js` | Parche adaptado: precisión contractual; conserva las exportaciones y normalizadores receptores. | `dbbff4f` |
| `lib/installment-booklet.js` | Parche adaptado: formato monetario exacto de la chequera. | `53ec62b` |
| `lib/payment-receipt.js` | Parche adaptado: formato monetario exacto del comprobante. | `53ec62b` |
| `lib/student-accounts.js` | Parche adaptado: simulación grupal de segundo vencimiento y precarga por cuenta. Solo proyección, sin activar recargos. | `3364132` |
| `scripts/auditoria-integridad.test.js` | Idea fuente adaptada a `docs/PENDIENTES-Y-PRERREQUISITOS.md`: cobertura exacta de los 41 pendientes, estados, tareas técnicas y prerrequisitos contra la matriz receptora; no utiliza la lista desactualizada del origen. | `472dfef` |
| `scripts/academic.test.js` | Pruebas portadas: cierre e historial autorizado; preserva pruebas receptoras. | `a1021cd` |
| `scripts/e2e/admin-workspace.e2e.js` | Pruebas portadas: acceso a reglas y exportaciones autorizadas. | `b69288d` |
| `scripts/e2e/alta-presencial.e2e.js` | Pruebas portadas: contratos y logística del mismo grupo conservados al cerrar. | `0076a24` |
| `scripts/e2e/atencion-mora.e2e.js` | Pruebas portadas: precisión, simulación y recuperación de sesión. | `53ec62b` |
| `scripts/e2e/bank-accounts.e2e.js` | Prueba portada: espera del resultado real del filtro bancario. | `b5805a6` |
| `scripts/e2e/business-directory.e2e.js` | Prueba portada: búsqueda y navegación reutilizables. | `b5805a6` |
| `scripts/e2e/caja.e2e.js` | Prueba portada: tabla histórica identificada por su título y encabezados semánticos; no vuelca el historial al log. | `012b186` |
| `scripts/e2e/cuentas.e2e.js` | Pruebas portadas: simulación grupal, fecha y permisos; distingue auditoría legítima de login de escrituras financieras. | `3364132`, `ff70d5f` |
| `scripts/e2e/operaciones.e2e.js` | Pruebas portadas: cierre operativo y revisiones completas. | `a1021cd` |
| `scripts/historical-preview.test.js` | Pruebas portadas y ampliadas para el parser receptor: identidades, celdas y alcance del cotejo. | `0d8eaf3` |
| `scripts/payment-receipt.test.js` | Pruebas portadas: importes exactos en comprobantes. | `53ec62b` |
| `scripts/previsualizar-historicos.js` | Parche adaptado: validación de celdas y diagnósticos del cotejo; conserva el pipeline histórico receptor. | `0d8eaf3` |
| `scripts/student-delinquency.test.js` | Pruebas portadas: simulación y precarga; instrumentación actualizada al agrupamiento por cuenta, lotes de 20 y 3 pasajeros. | `3364132`, `dbbff4f` |
| `server.js` | Dos parches delimitados: endpoint financiero grupal solo administrador y exportación auditada de revisión autorizada. Conserva endpoints locales previos. | `3364132`, `f5d9d98` |
| `scripts/restauracion-local.test.js` | Adaptado en ded3680: upgrade y restore, inventario 0052–0077 sobre91 objetos, negativos de definición/validez y datos conservados; bases ficticias únicamente. | `ded3680` |

## Documentación reconciliada o conservada (9 archivos)

No se copian los estados ni los conteos del origen sobre los de la rama receptora.
La auditoría vigente conserva sus 251 requisitos. Esta tabla registra el destino
documental al cierre. Se conserva toda decisión pendiente y no se importan
como propias las comprobaciones remotas mencionadas por la fuente.

| Archivo del delta | Destino y estado al corte |
|---|---|
| `docs/AUDITORIA-INTEGRAL-ESTADO-ACTUAL.md` | Mismo documento receptor como fuente principal. Etapa13 y evidencia local registradas sin reemplazar la auditoría vigente. |
| `docs/AUDITORIA-MATRIZ.md` | Mismas 251 filas receptoras; evidencia ampliada por requisito sin importar estados globales del origen. |
| `docs/AUDITORIA-PRUEBAS.md` | Evidencia local de etapa 13 agregada al registro; los resultados externos no se atribuyen a esta copia. |
| `docs/COORDINACION-EQUIPOS.md` | Reservas y commits receptores registrados por etapa, sin reemplazar el reparto original. |
| `docs/COTEJO-ESQUEMA-0052-0076.sql` | Adaptado con nombre COTEJO-ESQUEMA-0052-0077.sql:0076 reenvíos y0077 fechas,91 objetos / 26 versiones; no se ejecutó en ninguna base real. |
| `docs/DECISIONES-PENDIENTES.md` | Conservar bloqueos y reglas receptoras; reconciliar decisiones confirmadas. El cambio sin commit del origen no se modifica ni incorpora implícitamente. |
| `docs/PROGRESO-CODEX.md` | Integración por bloques y resultados propios registrados, sin trasplantar todo el progreso fuente. |
| `docs/TAREAS-AUDITORIA.md` | Tareas y evidencia propia actualizadas, sin cerrar pendientes por mera presencia de un parche. |
| `docs/VERIFICACION-PRODUCCION.md` | Conservar como protocolo y registro pendiente de verificación autorizada. Ninguna prueba local valida hosting, DNS ni datos reales. |

## Dependencias de CI no aplicadas (2 archivos)

| Archivo del delta | Estado y motivo |
|---|---|
| `.github/workflows/check.yml` | No aplicado: adaptación CI PostgreSQL/XLSX pendiente de revisión específica; las pruebas temporales locales no acreditan una ejecución de GitHub Actions. |
| `.github/workflows/e2e.yml` | No aplicado: mismo alcance CI pendiente. No se cambiaron permisos ni configuración remota. |

## Evidencia y límites del corte

- Último cierre consolidado documentado anterior: etapa 12, 529 casos,
  518 aprobados y 11 omisiones condicionales, sin fallos. Es una referencia
  previa; no es el resultado final de la etapa 13.
- Adaptación financiera: Chrome Cuentas 24/24, Chrome Caja 14/14,
  mora PGlite 2/2 y PostgreSQL temporal 2/2 en las copias de adaptación.
- Comprobación receptora en `dbbff4f`: `student-delinquency.test.js` y
  `cash-register.test.js`, PostgreSQL temporal, 3/3, sin fallos ni omisiones.
  Registro: `/private/tmp/eaa-dbbff4f-finanzas-postgres.log`.
- Guarda documental adaptada en `472dfef`: 2/2 aprobadas.
- Cierre consolidado de etapa 13: 540 casos, 530 aprobados, 10 condicionales,
  cero fallos; Chrome 36/36 y administrador 87/87 repetido tras su ampliación.
  Upgrade/restauración en raíz: PostgreSQL temporal2/2; también pasa en PGlite.
- No hay validación de producción, activación de recargos automáticos,
  aplicación remota de migraciones ni aceptación de fuentes históricas reales.

Trazabilidad de la adaptación receptora de esta etapa:
`3364132`, `ff70d5f`, `53ec62b`, `012b186`, `dbbff4f`, `a1021cd`,
`f5d9d98`, `0d8eaf3`, `b5805a6`, `21727a2`, `0076a24`, `b69288d`,
`472dfef` (guarda documental posterior al corte base).
