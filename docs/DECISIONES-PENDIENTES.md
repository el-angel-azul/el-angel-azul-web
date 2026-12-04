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

## Precio y reserva en el contrato 60927

La regla operativa confirmada suspende el viaje al vencer el plazo de
diez días hábiles. Caja rehabilita al pasajero tras el pago de las
cuotas vencidas, sin recargo y con la misma inscripción. La prueba local
comprobó que se conservan el precio y el lugar en el contingente.

Las cláusulas Séptima y Octava del contrato 60927 mencionan dos cuotas
impagas, posible rescisión y reincorporación a tarifa vigente. Queda
por confirmar cuándo se aplica esa condición, quién registra la
decisión y cómo se reconoce lo ya cobrado. La posibilidad de cesión de
reserva de la cláusula Vigésimo Segunda también requiere su propia
confirmación. [Cotejo documental](AUDITORIA-INTEGRAL-ESTADO-ACTUAL.md#cotejo-documental-del-contrato-grupal-60927).

## Requisitos sin implementar

| Matriz | Confirmación necesaria | Evidencia funcional requerida |
|---|---|---|
| I-13 · Reapertura autorizada | Quién autoriza y qué movimientos admite el turno reabierto. | Conservar el arqueo firmado del cierre y demostrar la trazabilidad de los movimientos y del nuevo cierre. |
| J-09 · Pérdida del precio congelado | Qué cláusulas permiten cambiar el precio y cómo se trata lo ya cobrado. | Verificar los contratos alcanzados y el saldo antes y después del cambio, con el precio anterior en el historial. |
| J-10 · Pérdida de reserva | Cuándo se cancela una reserva contractual y si Caja puede recuperarla al rehabilitar al pasajero. | Verificar los efectos sobre la reserva y el contingente separados del estado de viaje. |
| P-13 · Automatización de recargos | Fecha de devengamiento, tratamiento de abonos previos y reversión. | Conciliar un único cargo por cuota, con reintentos, pagos y anulaciones. |
| P-17 · Automatización de caja | Qué tarea se automatiza, cuándo y para qué perfil. | Verificar el resultado acordado con un turno ficticio y conservar el conteo manual. |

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
