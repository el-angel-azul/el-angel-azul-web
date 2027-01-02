# Modelo de datos y fuentes de verdad

| Concepto | Fuente | Relación o restricción |
|---|---|---|
| Colegio y promoción | Colegios, promociones y grupos en Postgres | El grupo vincula colegio, curso, división y promoción |
| Viaje y contingente | Viajes y contingentes | El pasajero referencia el viaje y puede vincularse a una salida |
| Contrato | Contrato grupal, datos operativos e identificadores | Suscriptores grupales separados de tutores de pasajeros. Identificador individual único |
| Adhesión | Inscripción y ficha de adhesión | La aprobación de Atención vincula la ficha con el pasajero y crea la cuenta atómicamente |
| Identidad | Personas, responsables y sus vínculos | El portal comprueba titularidad y viaje en el servidor |
| Cuenta y cuotas | Cuenta confirmada, versión de condiciones y cuotas | El saldo deriva de las obligaciones y pagos vigentes. No se guarda un saldo editable |
| Cobros | Pagos manuales e imputaciones | Un pago se registra una sola vez, vinculado a un pasajero o identificado como cobro de Turismo. Solo los pagos de pasajeros admiten imputaciones |
| Catálogo tradicional | Paquetes del catálogo | Independiente de las cuentas estudiantiles |
| Comprobantes | Cobro original | El PDF usa su identificador y estado. El portal verifica titularidad y pertenencia del movimiento |
| Caja | Sesiones de Caja, egresos y referencia opcional en pagos manuales | Una sesión abierta por vez. El arqueo congela los efectivos esperados y contados, ingresos por medio y egresos |
| Opcionales | Precios por contrato, elección por pasajero, financiaciones por revisión y cobros en el libro de pagos (`pagos_manuales.opcional_pasajero_id`) | Saldo propio, siempre en pesos. La vista `pagos_viaje` excluye estos cobros de la cuenta del viaje (0087) |
| Firma grupal y adendas | `condiciones_contratos_firmados`, `adendas_contratos`, `documentos` | La firma conserva producto, temporada, financiación y suscriptores. Una adenda agrega historial. La familia descarga los documentos publicados y aprobados |
| Pertenencia familiar | `pasajero_responsables`, `portal_identidades`, `portal_sesiones` | Los enlaces de acceso son de un uso y los recursos del portal revalidan titularidad |
| Numeración | `numeracion_estudiantil`, `clientes_estudiantiles` y `contratos_individuales` | La aprobación reserva números dentro de la misma transacción que crea la cuenta |
| Conciliación de transferencias | `conciliaciones_transferencia` y documento asociado | Reconcilia el pago ya registrado. Adjuntar un comprobante no crea un cobro |
| Mora y rehabilitación | `reglas_mora_contrato`, cuotas vigentes, cobros e imputaciones, `rehabilitaciones_viaje` | La suspensión corre desde el 16 del mes de la cuota (`lib/installment-surcharge.js`). `reglas_mora_contrato` queda como historial: solo juzga lo pagado antes de `valor_recargo.suspension_desde`. Caja registra la rehabilitación después del pago de las vencidas |
| Refinanciaciones | `solicitudes_refinanciacion` y revisiones de `cuentas_pasajeros` | La nueva cuenta enlaza la autorización y conserva las cuotas e imputaciones de versiones previas |
| Bajas y devoluciones | `solicitudes_baja`, `liquidaciones_baja`, `bajas_ejecutadas`, `caja_devoluciones` | La baja ejecutada conserva el importe autorizado. Caja registra la devolución una sola vez. `reincorporaciones.baja_revertida_id` marca la baja de quien volvió: la vista `bajas_vigentes` la excluye y `devoluciones_revertidas` descuenta de lo pagado lo que se le devolvió |
| Baja automática | `configuracion_bajas_automaticas`, `calendarios_feriados`, `feriados`, `pausas_baja`, `corridas_bajas_automaticas`, `bajas_automaticas` | Apagada de fábrica. `bajas_automaticas` guarda cuota, fechas y deuda, una sola vez por cuota. La baja va en `solicitudes_baja` (canal `automatica`) y `bajas_ejecutadas`, sin liquidación hasta que una persona la carga |
| Liberados | `reglas_liberados`, `confirmaciones_liberados`, `asignaciones_liberados` | Se conserva una confirmación por contrato. Los cupos asignados referencian al pasajero y respetan el total confirmado |
| Reportes | Consultas sobre contratos, cuentas, cuotas, movimientos y salidas | Se calculan sobre los registros anteriores. Los arqueos cerrados conservan la foto original |
