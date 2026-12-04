# Pruebas y medición de avance

Los resultados y el conteo de este documento corresponden a la línea base. La actualización se registra en el [seguimiento de finalización](AUDITORIA-INTEGRAL-ESTADO-ACTUAL.md#seguimiento-de-finalización).

`npm run check`: 354 aprobadas, 0 fallas, sintaxis correcta. `npm run test:e2e`: 18/22 suites verdes usando Chrome y PGlite. Se usó Playwright ya instalado en caché con `NODE_PATH`. El primer intento devolvió `Cannot find module 'playwright'`; el segundo requirió habilitar el puerto de loopback por `listen EPERM: operation not permitted 127.0.0.1`. No se instalaron dependencias ni se usaron datos reales.

| Suite con falla | Observación reproducida |
|---|---|
| admin-workspace | 79/81. Exportación pide `Indicá la copia local verificada de la biblioteca existente con E2E_XLSX_PATH`. Auditoría: `locator.click: Timeout 8000ms exceeded`, buscando el enlace “Consultar auditoría”. |
| alta-presencial | `locator.check: Timeout 8000ms exceeded`. El test selecciona plan cuando el radio aún no está visible en la carga guiada. |
| caja | Registro y recibo iniciales pasan. `locator.click: Timeout 8000ms exceeded` buscando Guardar dentro del bloque de anulación del cobro ficticio. |
| operaciones | `AssertionError [ERR_ASSERTION]`. El resumen esperado `['Villa Carlos Paz 2027','1','3']` produjo `[]`. El test se detiene antes de logística. |

Una copia temporal de `alta-presencial.e2e.js` esperó el primer paso, completó solo los campos visibles y avanzó tres veces antes de seleccionar plan. Resultado 5/5. Partió del contrato 66727, verificó el registro `admin_manual`, aprobación, contrato individual, chequera, cobro, comprobante, cierre con arqueo exacto y lectura desde el portal. Se conserva [la salida de la prueba](auditoria-evidencia/alta-presencial.log). La suite original del repo sigue requiriendo el ajuste de recorrido.

## Recorrido de 38 pasos

Las pruebas ejecutadas usan fixtures separados. **Pasó por tramo** acredita la conducta en su suite, **parcial** acredita un subconjunto, **pendiente** significa que no se acreditó el caso exacto. Se registra falla textual donde hubo un error reproducido.

| # | Esperado | Obtenido | Evidencia, error o dependencia |
|---|---|---|---|
| 1 | Crear colegio | Pasó por tramo | `colegios.e2e.js` conserva altas al recargar. |
| 2 | Registrar reunión | Pasó por tramo | `comercial.e2e.js` completa reunión de oportunidad. |
| 3 | Asignar vendedor | Parcial | Suite Comercial utiliza vendedor. Falta verificar alta y reasignación a otra cuenta. |
| 4 | Crear producto estudiantil | Pasó por tramo | `business-directory.e2e.js` crea, edita y recarga. |
| 5 | Crear propuesta | Pasó por tramo | `comercial.e2e.js` autoriza, imprime y liga contrato. |
| 6 | Definir tres financiaciones | Pasó por tramo | `demo-estudiantil.test.js` compara tres planes. |
| 7 | Crear contrato grupal | Pasó por tramo | `comercial.e2e.js` cierra propuesta con contrato ligado. |
| 8 | Registrar dos suscriptores | Parcial | Servicio y migración 0021. Falta constancia de ingreso manual de ambos en el mismo ejercicio. |
| 9 | Asignar número grupal | Parcial | Se usan números persistidos en demo y contrato Comercial. Sin carrera concurrente específica demostrada. |
| 10 | Registrar contrato firmado | Parcial | `documentos.e2e.js` prueba carga y acceso al archivo. Falta unificar la prueba documental con validación de firma grupal. |
| 11 | Habilitar inscripciones | Pasó por tramo | `inscripcion-contrato.e2e.js` habilita, pausa y renueva enlace. |
| 12 | Inscribir presencialmente | Pasó al repetir | Se adaptó el recorrido temporal a los cuatro pasos y se verificó el registro. |
| 13 | Inscribir online | Pasó por tramo | `inscripcion-contrato.e2e.js` guarda ficha firmada vinculada al grupo. |
| 14 | Validar las dos fichas | Parcial | Suites de Inscripción, Tutores y panel ejercitan validación. Falta probar ambas fichas juntas. |
| 15 | Número de cliente | Pasó por tramo | Pruebas de Atención con base PGlite y esquema 0020. |
| 16 | Contrato individual | Pasó por tramo | Pruebas de Atención y creación vinculada a adhesión. 0020. |
| 17 | Elegir planes distintos | Parcial | Fixture de tres planes y selección en fichas. Falta comparar dos altas simultáneas del mismo contrato. |
| 18 | Generar cuotas | Pasó por tramo | `cuentas.e2e.js` genera dos cuotas exactas y verifica saldo. |
| 19 | Generar chequeras | Pasó por tramo | `portal.e2e.js` descarga PDF en móvil. `atencion-mora.e2e.js` consulta chequera. |
| 20 | Abrir Caja | Pasó por tramo | `cash-register.test.js` y tramo inicial de `caja.e2e.js`. |
| 21 | Cobrar presencial | Pasó por tramo | `caja.e2e.js` registra cobro y emite recibo antes del fallo posterior. |
| 22 | Registrar transferencia | Pasó por tramo | `cash-register.test.js` y envío de comprobante en `portal.e2e.js`. |
| 23 | Verificar transferencia | Pasó por tramo | `portal.e2e.js` comprueba vinculación con transferencia conciliada. |
| 24 | Emitir recibos | Pasó por tramo | `caja.e2e.js` registra y consulta recibo. |
| 25 | Cuenta individual | Pasó por tramo | `cuentas.e2e.js` y `student-accounts.test.js`. |
| 26 | Cuenta grupal | Pasó por tramo | `demo-estudiantil.test.js` verifica total grupal. |
| 27 | Segundo vencimiento | Parcial | Monto alternativo en chequera, sin prueba de nuevo cargo aplicado. |
| 28 | Morosidad | Pasó por tramo | `student-delinquency.test.js` y `atencion-mora.e2e.js`. |
| 29 | Pérdida del plan | Pendiente | Se prueba suspensión y rehabilitación. Falta transición contractual y alcance confirmado. |
| 30 | Refinanciar | Pasó por tramo | `refinanciacion.e2e.js` y `student-refinancing.test.js` conservan pagos. |
| 31 | Procesar baja | Pasó por tramo | `bajas.e2e.js` registra solicitud, resolución y devolución. |
| 32 | Calcular liberados | Pasó por tramo | `liberados.e2e.js` y `student-benefits.test.js` con regla ficticia. |
| 33 | Cerrar Caja | Pasó por API | `cash-register.test.js`. La suite de Caja se detuvo, pero el alta presencial adaptada cerró la caja y comprobó el arqueo. |
| 34 | Arqueo | Pasó por API | `cash-register.test.js` compara diferencias por moneda. |
| 35 | Crear contingente | Pasó por tramo | `academico.e2e.js` verifica salidas compartidas entre grupos. |
| 36 | Asociar pasajeros | Pasó por tramo | `academico.e2e.js` persiste asignación individual. |
| 37 | Control previo | Parcial | Hay servicio y rutas. `operaciones.e2e.js:60` difiere en resumen, queda sin validar el tramo visual completo. |
| 38 | Finalizar viaje | Pendiente | Se comprueba desactivación de salida en Académico. Falta flujo integral de finalización. |

## Avance

Los estados se cuentan por renglón de la matriz. Implementación de algún alcance = (verificada + implementada sin verificar + parcial + solo interfaz + desconectada) / total. Implementación completa declarada = (verificada + implementada sin verificar) / total. Preparación por controles locales = verificada / total como referencia conservadora, sin homologación de producción. Las filas tienen el mismo peso para describir cobertura y no para determinar riesgo. Una brecha financiera crítica impide usar una proporción alta de cobertura como habilitación operativa.

- Completa y verificada: 118 de 251.
- Implementada sin verificar: 35 de 251.
- Parcial: 88 de 251.
- Solo interfaz: 0 de 251.
- Desconectada: 0 de 251.
- No implementada: 10 de 251.
- Bloqueada: 0 de 251.
- Alguna implementación: 96.0%. Alcance completo acreditado por código o prueba: 61.0%. Evidencia funcional local: 47.0%. Preparación operativa de producción: sin medición válida.

| Área | Secciones | Filas | Verificadas localmente |
|---|---|---:|---:|
| Comercial | B, C | 26 | 13 (50.0%) |
| Administración | A, D | 28 | 9 (32.1%) |
| Atención al Cliente | E, L | 29 | 17 (58.6%) |
| Finanzas | F, G, H, J, K, M | 86 | 48 (55.8%) |
| Caja | I | 16 | 12 (75.0%) |
| Operaciones | N | 16 | 6 (37.5%) |
| Portal del tutor | O | 16 | 8 (50.0%) |
| Reportes | P | 19 | 2 (10.5%) |
| Seguridad | A | 11 | 2 (18.2%) |
| Migración | Q | 15 | 2 (13.3%) |

Seguridad toma Arquitectura general como aproximación y comparte filas con Administración. El total general se calcula con la matriz, sin sumar los departamentos solapados.

## Reejecución de las cuatro suites observadas

| Suite | Causa identificada | Comprobación de seguimiento |
|---|---|---|
| Alta presencial | El test pedía el plan antes del paso correspondiente | Chrome recorrió los cuatro pasos y verificó en PGlite el alta, la revisión, el cobro y el recibo del portal. |
| Caja | El test buscaba un botón genérico Guardar. El formulario vigente exige Confirmar anulación | Chrome verificó anulación, historial, arqueo, corrección posterior al cierre y deuda coincidente. |
| Panel | Faltaba la biblioteca Excel local. También cambiaron la ruta visible de Auditoría y el momento de medir Pasajeros | Con la biblioteca existente y el menú vigente, 81/81. Se validaron las columnas del Excel descargado, el filtro real de Auditoría y el ancho tras cargar la tabla. |
| Operaciones | La prueba esperaba un enlace que las tarjetas ya no tienen. Podía leer el resumen anterior mientras cambiaba el filtro | Tras esperar que desapareciera la tarjeta excluida, se comprobaron 1 salida y 3 pasajeros en Villa Carlos Paz, permisos, documentos privados e historial logístico. |

Pruebas Node del seguimiento: 357/357. La proyección del segundo vencimiento agrega tres casos entre pruebas unitarias e integración. Se usaron PGlite, importes y fechas ficticios.

La ejecución completa de seguimiento cerró con 22/22 suites de Chrome. La
repetición de Operaciones con captura de pantalla pasó 3/3.

## Paso 17 en el grupo integrado

La suite `alta-presencial.e2e.js` selecciona el plan de dos cuotas
para la adhesión presencial y el de seis cuotas para la adhesión en
línea del mismo contrato ficticio. Atención aprueba ambas fichas. Se
compararon los identificadores de los planes y los precios de las dos
cuentas con las condiciones firmadas. Al cerrar el viaje, se verificó
que cada pasajero siguiera vinculado al plan y precio que le corresponde.
La suite pasó en Chromium con Node 22 y PostgreSQL temporal.

## Paso 19 en el grupo integrado

Atención descarga las dos chequeras desde la ficha de cada pasajero.
Chromium verificó dos páginas para el plan de dos cuotas y tres
páginas para el plan de seis, incluido el cupón número seis.
Ambas descargas y el cierre del viaje pasaron en la misma ejecución
con PostgreSQL temporal.

## Pasos 15 y 16 en el grupo integrado

Las dos aprobaciones generaron números de cliente distintos y
contratos individuales con el prefijo del contrato grupal 66727.
Atención devolvió los mismos identificadores antes y después del
cierre del viaje. Pasó en Chromium con Node 22 y PostgreSQL temporal.

## Cobertura vigente de los 38 pasos

La siguiente evidencia corresponde al contrato ficticio 66727. Se
mantiene el detalle de la línea base en esta misma página. El caso
integrado combina acciones en Chromium y solicitudes autenticadas.
Una preparación de datos explícita establece la serie ficticia,
el calendario de mora y el escenario histórico para los casos límite.

| Pasos iniciales | Evidencia del recorrido vigente |
|---|---|
| 1–5 · Colegio, reunión, vendedor, producto y propuesta | El alta crea colegio y producto por API. Comercial registra la reunión y la propuesta desde la cuenta de Ventas, comprueba la reasignación y conserva el enlace de la propuesta al contrato. [Tramo Comercial](../scripts/helpers/comercial-browser.js). |
| 6–11 · Financiación, contrato, suscriptores, numeración, firma y apertura de adhesiones | Se configuran tres planes y dos suscriptores. La serie ficticia emite el contrato 66727 y se prueban colisiones y altas concurrentes. El PDF firmado conserva producto, planes y suscriptores. La prueba pausa y vuelve a habilitar el enlace. [Preparación y firma](../scripts/e2e/alta-presencial.e2e.js). |
| 12–19 · Adhesiones, aprobación, identificadores, cuotas y chequeras | Atención aprueba la ficha presencial y la ficha en línea del mismo grupo. Comprueba números distintos, planes de dos y seis cuotas, corrección de identidad y las dos descargas de chequera. [Alta y aprobación](../scripts/e2e/alta-presencial.e2e.js). |
| 20–26 · Caja, cobro, transferencia, recibos y cuentas | Caja abre, cobra e imputa un anticipo. La transferencia queda pendiente hasta verificar el extracto y su confirmación admite reintento. El portal descarga el recibo de ese cobro. El saldo grupal coincide con las cuentas activas. [Tramo financiero](../scripts/helpers/circuito-financiero.js). |
| 27–29 · Segundo vencimiento, mora y pérdida del plan | Se comprueba la diferencia entre el segundo importe informado y la cuota adeudada. El grupo incluye un pasajero suspendido. La pérdida contractual del plan y el devengamiento del recargo siguen pendientes de definición. [Tramo financiero](../scripts/helpers/circuito-financiero.js), [decisiones](DECISIONES-PENDIENTES.md). |
| 30–34 · Refinanciación, baja, liberados, cierre de Caja y arqueo | La refinanciación conserva los pagos, la baja deja una devolución trazable, se asigna un liberado y el turno cierra con diferencia cero. [Tramo financiero](../scripts/helpers/circuito-financiero.js). |
| 35–38 · Contingente, pasajeros, control y cierre del viaje | Se crea el contingente, se vinculan los dos pasajeros aprobados, se emite el control previo y se comprueba la autorización de la lista, el cierre idempotente y la indicación «Viaje finalizado» en el portal. [Control y cierre](../scripts/e2e/alta-presencial.e2e.js). |

Las verificaciones de migración sobre datos ficticios y la conciliación
con respaldos autorizados tienen criterios propios en el
[registro de tareas](TAREAS-AUDITORIA.md).
