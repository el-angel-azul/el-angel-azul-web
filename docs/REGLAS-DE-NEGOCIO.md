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
- Regla informada para suspensión: diez días hábiles desde el vencimiento
  impago, de lunes a viernes y excluyendo feriados. Solo el perfil Caja rehabilita tras
  cobrar las cuotas vencidas, sin recargo para la rehabilitación ni nueva
  inscripción. La suspensión impide viajar. El sistema señala el caso y
  Administración registra lo conversado presencialmente con la familia. Para
  habilitar el cálculo en un período real se cargan sus feriados y vigencia.
- Caja única. Efectivo, transferencia, QR y otros medios se registran por
  separado. Si ingresa una moneda extranjera, permanece en Caja. El dueño
  determina el tipo de cambio presencialmente y Caja lo confirma; puede variar
  durante el día. El arqueo compara los montos de efectivo por moneda.
- Bajas y refinanciaciones conservan pagos, documentos y condiciones previas.
  Un pasajero con cuotas vencidas se puede dar de baja (dueño, 23/12/2026): la
  deuda vencida, menos lo cobrado sin imputar, queda registrada y visible, y lo
  pagado no cambia. Una baja autorizada se cancela con motivo mientras no se
  haya concretado.
- Volver después de una baja (dueño, 26/12/2026). Se registra desde
  Reincorporación, sobre el mismo pasajero y con la misma ficha.
  - La deuda de la baja no se suma: vuelve al precio vigente de ese día menos lo
    que pagó. Si no vuelve, esa deuda no se cobra; queda solo como registro.
  - Cuenta todo lo pagado, también lo retenido en la baja. Lo ya devuelto no
    cuenta. Una devolución aprobada sin entregar se entrega primero.
  - Se puede hasta el día anterior a la salida y con el contrato activo.
  - Lo registran Total, Caja con administración y Administración.
  - La baja, su deuda y su liquidación no se modifican: la reincorporación queda
    vinculada con la baja que revierte. Una baja vigente no admite cobros; quien
    volvió puede pagar y darse de baja otra vez.
  Los liberados y las liquidaciones dependen de las cláusulas confirmadas.

### Segundo vencimiento en la auditoría de finalización

El contrato puede pactar una segunda fecha y una diferencia por cuota.
La proyección local acepta una fecha de activación explícita y calcula
por separado el saldo principal y la diferencia en centavos. Se prueba
con cuotas impagas, parciales, ya cubiertas e importes personalizados.
Es un escenario de consulta. El importe contable sigue determinado por
el cronograma confirmado y los movimientos asentados.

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
- Anular un cobro en efectivo de un turno abierto exige que ese efectivo siga
  en la caja, por moneda.
- La fecha de acreditación de una transferencia no puede ser posterior a hoy en
  hora de Córdoba.
- Si un cobro supera el saldo pendiente, el panel pide confirmación. El
  excedente queda como saldo a favor.
- Configurar planes, confirmar cuentas e imputar
  desde Pagos es solo del administrador.
