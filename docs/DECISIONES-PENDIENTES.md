# Decisiones pendientes

| Decisión | Evidencia y efecto |
|---|---|
| Mora | La suspensión a los diez días hábiles y la rehabilitación por Caja están acordadas. Falta cargar los feriados y la vigencia reales y confirmar si existe una regla distinta de pérdida del plan a los dos meses |
| Recargo | La rehabilitación requiere pagar solo las cuotas vencidas, sin recargo. Falta validar cuándo corresponde un importe diferente en el segundo vencimiento y cómo registrarlo |
| Liberados | Hay antecedentes de uno cada 100 y uno cada 10. Definir umbral, corte y condiciones por contrato |
| Bajas y devoluciones | Validar cláusulas, retenciones, exigibilidad de seña y visto bueno. Mantener las fórmulas sin valor definitivo |
| Cancelación de un viaje completo | El dueño debe ser consultado. Falta definir quién registra su decisión y qué corresponde hacer con las adhesiones, cuotas, cobros y devoluciones de todo el grupo |
| Turismo tradicional | El objetivo maestro incluye ventas, reservas y operaciones como módulos. La instrucción posterior limita el circuito a la venta presencial y su registro en Caja. Confirmar si los módulos independientes siguen dentro del alcance |
| Refinanciación | Definir vigencia del precio y niveles de autorización. Conservar historial |
| Fechas | Falta la correspondencia entre firma, salida y fecha límite de pago |
| Históricos | Validar los Excel, reglas de identidad, secuencias y saldos antes de reservar correlativos definitivos |
| Comprobantes | Confirmar serie y formato operativo antes de emitir numeración definitiva |
| Anticipo estudiantil | La primera cuota puede tener nombre, importe y vencimientos propios. Falta confirmar por contrato si se cobra un anticipo separado del plan y cuándo se descuenta del saldo. |
| Pagos parciales y anticipados | Caja admite la imputación manual a una cuota elegida. Falta confirmar si cada plan puede restringir los abonos parciales o anticipados y quién define esas condiciones. |
| Reapertura de Caja | Definir con el negocio quién autoriza, qué movimientos se permiten y cómo conservar el arqueo original. |
| Cargos | Definir conceptos de cargo, quién los autoriza, el vencimiento y si integran el cálculo de mora. |
| Bonificaciones | Definir elegibilidad, monto o porcentaje, quién autoriza y cómo se distribuye la bonificación entre cuotas. |
| Ajustes | Definir motivos admisibles, autorización, vigencia y reversión de ajustes al saldo. |
| Automatización de caja | Definir qué tarea de Caja se automatiza, cuándo se ejecuta y quién recibe el resultado. El conteo y la confirmación del arqueo se realizan en Caja. |
| Roles internos | Confirmar qué usuarios corresponden a Gerencia y Administración y Contabilidad, y qué acciones puede autorizar cada perfil. En la prueba local las decisiones del dueño quedan registradas por Administración |
| Correo y producción | Verificar remitente y DNS. Publicación y escrituras reales requieren autorización explícita |

Para habilitar el segundo importe en saldos reales hay que confirmar por
contrato cuándo se devenga la diferencia, cómo tratar cuotas parcialmente
cubiertas antes del corte, si se revierte al anular y cuándo corresponde
excluirla de la rehabilitación. La simulación usa fechas ficticias
explícitas. Para producción, se requiere [lectura de metadatos del
proyecto oficial](VERIFICACION-PRODUCCION.md).

Para el cierre operativo nuevo quedan por confirmar la delegación a
Operaciones y las condiciones de una eventual reapertura. Cerrar un viaje
no liquida saldos ni corrige documentación de manera automática.

## Respuestas del dueño (2026-12-07)

| Tema | Decisión | Requisitos que destraba |
|---|---|---|
| Liberados | El umbral (uno cada N pasajeros) lo define cada contrato grupal. | M-06, M-11 |
| Bajas y devoluciones | La retención de la seña o del anticipo y desde cuándo aplica los define la cláusula de cada contrato. | L-04, L-07, L-09 |
| Cargos, bonificaciones y ajustes | Solo el perfil Administrador los autoriza, con motivo y auditoría. | H-03, H-06, H-09, H-10 |
| Refinanciación | Se define por colegio: cada contrato indica si admite refinanciación y en qué condiciones. | K |
| Roles internos | Los perfiles se arman con cuentas nominales. Hugo, Elena, Fernando, Guille y Mano tienen acceso total con el perfil Administrador. No hacen falta perfiles separados de Gerencia ni de Contabilidad. | A-06, A-09 |
| Panel de Hugo | Hugo es el rango más alto. Su panel suma una sección propia para la caja que hoy lleva en Excel, de modo que el sistema le cierre sus números. La lógica se arma a partir de sus planillas; no se implementa antes de recibirlas. | A-06, P |
| Históricos | El dueño entrega los Excel originales en la próxima reunión. | D-04, Q |

Las decisiones por contrato requieren cargar el dato en cada contrato; no fijan un valor general.

## Preguntas para la próxima reunión

1. **Segundo vencimiento.** Si la familia paga después del primer vencimiento, ¿la diferencia es un importe fijo, un porcentaje de la cuota, ninguna, o la elige cada contrato?
2. **Pagos parciales y adelantados.** ¿La familia puede pagar menos que una cuota o adelantar cuotas futuras? ¿Lo decide cada plan?
3. **Reapertura de Caja.** Si un turno ya cerró y hay que corregir, ¿quién lo reabre: solo Administrador, Caja con autorización, o nunca se reabre y se corrige en el turno siguiente?
4. **Turismo tradicional.** ¿Alcanza con la venta presencial registrada en Caja o se suman módulos de reservas con cupos, operaciones y proveedores?
5. **Cancelación de un viaje completo.** ¿Quién registra la decisión y qué pasa con adhesiones, cuotas, cobros y devoluciones del grupo?
6. **Excel históricos.** Traer contratos, padrones, cuentas y pagos originales.
7. **Excel de Hugo.** Traer las planillas con las que Hugo lleva su caja, para relevar qué cuentas, columnas y cálculos usa y cómo cierra sus números.

## Requisitos sin implementar

| Matriz | Confirmación necesaria | Evidencia funcional requerida |
|---|---|---|
| I-13 · Reapertura autorizada | Quién autoriza y qué movimientos admite el turno reabierto. | Conservar el arqueo firmado del cierre y demostrar la trazabilidad de los movimientos y del nuevo cierre. |
| J-09 · Pérdida del precio congelado | Qué cláusulas permiten cambiar el precio y cómo se trata lo ya cobrado. | Verificar los contratos alcanzados y el saldo antes y después del cambio, con el precio anterior en el historial. |
| J-10 · Pérdida de reserva | Cuándo se cancela una reserva contractual y si Caja puede recuperarla al rehabilitar al pasajero. | Verificar los efectos sobre la reserva y el contingente separados del estado de viaje. |
| P-13 · Automatización de recargos | Fecha de devengamiento, tratamiento de abonos previos y reversión. | Conciliar un único cargo por cuota, con reintentos, pagos y anulaciones. |
| P-17 · Automatización de caja | Qué tarea se automatiza, cuándo y para qué perfil. | Verificar el resultado acordado con un turno ficticio y conservar el conteo manual. |


## Trazabilidad con la matriz completa

El [mapa de los 41 pendientes](PENDIENTES-Y-PRERREQUISITOS.md) conserva
sus identificadores originales, separa lo ya probado de lo que falta
implementar y explicita el insumo necesario para continuar. La existencia
de un ensayo local no sustituye un alta histórica contractual completa.

Para los históricos faltan los movimientos individuales, calendarios de
revisiones anteriores y referencias de Caja/divisas correspondientes a
las fuentes resumidas. La plantilla actual puede cotejar y aplicar a
cuentas vacías con identidad, contrato y plan ya presentes; no acredita
el alta histórica de todos los datos ausentes. No se rellena esa historia
asentando diferencias de saldo sin un origen identificable.

## Dependencias para cerrar la auditoría

Los identificadores remiten al [registro de tareas](TAREAS-AUDITORIA.md).
La evidencia local disponible está en cada fila.

| Decisión o insumo | Requisitos que dependen de ella |
|---|---|
| Atribuciones de Gerencia y Contabilidad y qué ajustes deben quedar disponibles en Configuración. | A-06, A-09 |
| Originales de contratos, padrones, cuentas, pagos y extractos. Respaldo autorizado para cotejar correspondencias, diferencias y numeración. | D-04, Q-01 a Q-10, Q-13 a Q-15 |
| Fecha de devengamiento del segundo importe, tratamiento de abonos, anulación y efecto contable. | F-15, H-08, J-02, J-03, P-13 |
| Restricciones o autorizaciones para pagar parcialmente o antes del vencimiento. | G-10, G-11 |
| Conceptos, autorizaciones, vigencias y efectos de cargos, bonificaciones y ajustes. | H-03, H-06, H-09, H-10, P-03 |
| Quién autoriza reabrir un turno y qué se registra después del cierre original. | I-13 |
| Cláusulas sobre pérdida del precio congelado y de la reserva y efecto de rehabilitar al pasajero. | J-09, J-10 |
| Cláusula completa aplicable, base de cálculo y tratamiento de la seña, retención y devolución. | L-04, L-07, L-09 |
| Criterios por contrato para incluir pasajeros suspendidos o rehabilitados, efecto financiero del beneficio y frecuencia de revisión. | M-06, M-11, P-16 |
| Qué estados de cuenta, acciones de Caja y avisos deben programarse, con qué frecuencia y para qué perfiles. La prevención de duplicados se debe verificar para cada operación que se habilite. | P-15, P-17, P-18, P-19 |
| Qué se devuelve de los opcionales pagados cuando un pasajero se da de baja. Hoy se conserva el registro y se avisa «Devolución a definir». | Opcionales, etapa B |
