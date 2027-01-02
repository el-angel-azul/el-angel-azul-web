# Reglas de negocio

- El código grupal concatena correlativo y año. Ejemplo histórico 66727.
  El contrato individual deriva de ese código, por ejemplo 66727-01.
  El número de cliente es independiente. El historial debe validarse antes
  de iniciar correlativos reales.
- El contrato grupal requiere dos suscriptores. El pasajero puede elegir
  las opciones habilitadas para su contrato. Los planes de 2, 6 y 12 cuotas
  de Villa Carlos Paz son ejemplos. La empresa también indicó planes de 6,
  12 y 24 cuotas. Cada contrato define cuáles ofrece. El cronograma confirmado
  preserva el precio y Atención consulta al dueño antes de cambiar el plan.
- Cada cuota puede tener segundo vencimiento e importe configurable. El
  recargo, la suspensión, la pérdida de plan y la cancelación son hechos distintos.
- Suspensión (dueño, 12/2026): un pasajero con una cuota impaga queda suspendido
  desde el 16 del mes de esa cuota. Reemplaza los diez días hábiles; el detalle
  está más abajo. Solo el perfil Caja rehabilita tras
  cobrar las cuotas vencidas, cada una con su recargo, sin nueva inscripción. La suspensión impide viajar. El sistema señala el caso y
  Administración registra lo conversado presencialmente con la familia.
- Baja por mora (dueño, 12/2026): si la misma cuota sigue impaga, la baja se
  prevé 5 días hábiles después del 15 del segundo mes. El primer mes es el de la
  cuota, el mismo que la suspende. Si pagaron una parte de esa cuota, no se da
  sola: la decide una persona. Hoy el sistema solo muestra la lista «Bajas
  previstas», no da bajas, y cuenta de lunes a viernes sin descontar feriados.
- Caja única. Efectivo, transferencia, QR y otros medios se registran por
  separado. Si ingresa una moneda extranjera, permanece en Caja. El dueño
  determina el tipo de cambio presencialmente y Caja lo confirma; puede variar
  durante el día. El arqueo compara los montos de efectivo por moneda.
- Bajas y refinanciaciones conservan pagos, documentos y condiciones previas.
  Un pasajero con cuotas vencidas se puede dar de baja (dueño, 23/12/2026): la
  deuda vencida, menos lo cobrado sin imputar, queda registrada y visible, y lo
  pagado no cambia. Una baja autorizada se cancela con motivo mientras no se
  haya concretado.
  El recargo cobrado no cuenta: ni en esa deuda, ni en lo pagado, ni en lo que
  se retiene o se devuelve.
- Volver después de una baja (dueño, 26/12/2026). Se registra desde
  Reincorporación, sobre el mismo pasajero y con la misma ficha.
  - La deuda de la baja no se suma: vuelve al precio vigente de ese día menos lo
    que pagó. Si no vuelve, esa deuda no se cobra; queda solo como registro.
  - Cuenta todo lo pagado del viaje, también lo retenido en la baja. Lo ya
    devuelto y el recargo cobrado no cuentan. Una devolución aprobada sin entregar se entrega primero.
  - Se puede hasta el día anterior a la salida y con el contrato activo.
  - Lo registran Total, Caja con administración y Administración.
  - La baja, su deuda y su liquidación no se modifican: la reincorporación queda
    vinculada con la baja que revierte. Una baja vigente no admite cobros; quien
    volvió puede pagar y darse de baja otra vez.
  Los liberados y las liquidaciones dependen de las cláusulas confirmadas.

### Recargo por pago fuera de término (migración 0089, sin aplicar)

Reglas definidas por el dueño en diciembre de 2026. Reemplazan la rehabilitación
sin recargo.

- Hasta el 15 inclusive del mes de la cuota no hay recargo. Desde el 16 sí,
  aunque el primer o el segundo vencimiento impreso sea posterior.
- Una cuota pagada en parte antes del 15 y completada después paga el recargo
  entero. Se cobra una sola vez por cuota, aunque se deba varios meses.
- En una transferencia vale el día en que se transfirió, no el de la carga.
- Para rehabilitar un viaje suspendido se paga el recargo de cada cuota vencida.
- El recargo cobrado no baja la deuda del viaje ni cuenta como pago en una
  refinanciación, una reincorporación o una baja. Un recargo impago no se suma
  al reincorporarse.
- El valor general se carga en Configuración y alcanza a las cuotas nuevas. Las
  ya cargadas conservan el suyo.
- Anular un cobro deshace la parte de la cuota y la del recargo.
- Desde el 16 el recargo forma parte del precio de la cuota: una de $100.000 con
  $20.000 de recargo cuesta $120.000. Se muestra un solo importe, con el detalle
  de lo que incluye, y la cuota no está paga hasta cubrirlo.
- Un pago tardío incompleto cubre primero el recargo y con el resto la cuota.
- No se anula un cobro que pagó el recargo si la cuota se terminó de pagar
  después: primero se anula el cobro posterior.
- **Para más adelante:** la familia con una fecha acordada el 20 o el 25. Por
  ahora su recargo corre desde el 16, como el de todos.

### Suspensión desde el 16 (migración 0093, sin aplicar)

- El 15 inclusive está en término. Desde el 16 la cuota impaga suspende el viaje
  y lleva recargo: es la misma fecha y se calcula en un solo lugar,
  `lib/installment-surcharge.js`. No importa si el 16 es feriado o fin de semana.
- Vale para todos los contratos, sin cargar reglas de mora ni feriados.
- Una cuota que vence después del 15 también suspende el 16 de su mes. Desde ese
  día figura como vencida en todas las pantallas.
- En una transferencia vale el día en que se transfirió. Si se cargó después, la
  suspensión se levanta sola y queda en el historial.
- Para volver a viajar se paga lo vencido con su recargo y Caja rehabilita.
- Las reglas por contrato ya cargadas quedan guardadas y no se editan más. Solo
  se leen para las cuotas que se terminaron de pagar antes de que rija el cambio:
  esas conservan el plazo que tenían. Lo que siga impago toma la regla nueva.
- La regla rige desde el día en que se aplica la 0093. Las rehabilitaciones y el
  historial guardados no se modifican.
- La suspensión no da de baja a nadie: eso lo hace la baja automática.

### Baja automática por mora (migración 0094, sin aplicar)

Reglas del dueño, 01/2027:

- Si la misma cuota sigue impaga, la baja corresponde 5 días hábiles después del
  15 del segundo mes. No cuentan sábados, domingos ni feriados. Ejemplo: cuota
  del 10/07/2026, segundo 15 el sábado 15/08, feriado el 17/08, baja el 24/08.
- Pagar el 15 está en término. Vale el día de la transferencia, no el de carga.
- Si pagó una parte de la cuota, la decide una persona y figura en la lista. Si
  además debe entera otra cuota que llega a la fecha, recibe la baja por esa.
- Un pago en término cargado después de la baja no la anula: la persona se
  reincorpora. Por eso las transferencias se cargan antes de la hora de la tarea
  diaria, y la pantalla de encendido lo recuerda.
- Quien ya debía dos meses al encenderla también recibe la baja.
- Quien se inscribe o se reincorpora después del 15 tiene hasta el 16 del mes
  siguiente para la cuota de ese mes: se corren juntos recargo, suspensión,
  lista y baja. Refinanciar no corre la fecha.
- La fecha de inscripción es la de la primera cuenta del pasajero. Una cuenta
  importada no corre ninguna fecha. La cuota de un mes anterior a la inscripción
  queda a revisar.
- No se da con un comprobante sin revisar, plata sin imputar, cupo de liberado,
  viaje ya salido, contrato inactivo, una baja o refinanciación en trámite, o
  una pausa vigente. Cada caso figura en la lista con su motivo.
- La pausa lleva motivo y fecha, y vale hasta ese día inclusive. La cargan Total,
  la cuenta `admin` y Caja con administración.
- Solo Total y la cuenta `admin` la encienden, la apagan y cargan los feriados. Encender exige confirmar
  el número de bajas de ese día.
- Freno: si una corrida supera el límite (10 por defecto), no da ninguna y avisa.
  Solo lo pasa el número que Total confirmó, hasta una semana y en una corrida.
- Sin el calendario de feriados del año en curso no se da ninguna baja.
- Lo pagado queda registrado. La retención y la devolución no se inventan: la
  liquidación queda pendiente y se carga después. Si la persona vuelve antes, ya
  no se liquida.
- Para volver paga el precio de hoy menos lo pagado: 1.900.000 menos 700.000 son
  1.200.000. La deuda vieja queda como registro.
- Liberados: a quien volvió le cuentan los atrasos de antes de la baja y los de
  después de volver, no los que vencieron mientras estaba de baja. A quien se
  inscribe o se reincorpora después del 15, la cuota de ese mes le cuenta como
  atraso desde el 16 del mes siguiente. Para el resto cuenta desde el vencimiento
  impreso.

### Segundo vencimiento en la auditoría de finalización

El contrato puede pactar una segunda fecha y una diferencia por cuota.
La proyección local acepta una fecha de activación explícita y calcula
por separado el saldo principal y la diferencia en centavos. Se prueba
con cuotas impagas, parciales, ya cubiertas e importes personalizados.
Es un escenario de consulta: no registra dinero. El recargo se registra al
cobrar, con las reglas de la sección anterior.

### Cierre operativo local

Administración confirma que el viaje terminó una vez pasada la fecha de
regreso. El cierre registra quién y cuándo, conserva el contingente y sus
pasajeros y mantiene las cuentas consultables. Es distinto de desactivar
una salida. Se usó la fecha de Córdoba y se reservó el permiso a
Administración hasta que se confirme la delegación para Operaciones.
- Fecha de un cobro cargado desde el panel (Pagos y Caja). La regla la configura
  el administrador en Configuración: solo hoy (por defecto), hasta N días atrás
  o fecha futura hasta N días adelante, con N entre 1 y 90 y «hoy» en hora de
  Córdoba. No aplica a importaciones. Cada cambio de modalidad queda auditado.
  Si un cobro con fecha anterior cambia una suspensión por mora ya ocurrida,
  queda registrado en el historial de mora.
- Todo cobro en efectivo cargado desde el panel entra en un turno de Caja
  abierto, también desde Pagos. Los demás medios se pueden registrar sin turno.
- Caja imputa cualquier cobro confirmado, con o sin turno abierto y aunque su
  turno ya esté cerrado (decisión del 23/12/2026). Imputar no cambia el
  efectivo ni el arqueo.
- La cuenta `admin` puede todo lo que puede Total y no se puede deshabilitar ni
  cambiar de perfil (decisión del 01/01/2027).
- Si la caja se cierra por error, ese mismo día (hora de Córdoba) Total, la
  cuenta `admin` o Caja con administración reabren el mismo turno, con motivo
  obligatorio (decisión del 23/12/2026). Ningún otro perfil puede. Sigue
  habiendo un turno por día. El cierre anterior se conserva con sus números y
  quién, cuándo y por qué se reabrió. Al cerrar de nuevo, el arqueo se calcula
  completo. Un turno anterior no se reabre si ya hubo otro después.
- Anular un cobro en efectivo de un turno abierto exige que ese efectivo siga
  en la caja, por moneda.
- La fecha de acreditación de una transferencia no puede ser posterior a hoy en
  hora de Córdoba.
- Si un cobro supera el saldo pendiente, el panel pide confirmación. El
  excedente queda como saldo a favor.
- Configurar planes, confirmar cuentas e imputar
  desde Pagos es solo del administrador.
- Opcionales (decisión del dueño, 23 y 26/12/2026): se cobran aparte del viaje,
  con saldo propio por opcional y siempre en pesos argentinos: no se acepta otra
  moneda ni se pide cotización. Se debe el precio más el
  recargo que Administración escribe a mano; no hay recargo automático.
  Administración define cantidad de cuotas, fechas e importes, y la suma tiene
  que dar exacta. Los cobros se aplican a las cuotas en orden y se aceptan
  pagos parciales. Cambiar la financiación conserva lo ya pagado. Todo cobro de
  opcional exige un turno de Caja abierto. Cobrar un opcional no cambia cuotas, saldo, mora ni reincorporación
  del viaje, y al revés. Un opcional con cobros confirmados no se anula.
