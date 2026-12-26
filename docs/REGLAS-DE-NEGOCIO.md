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
- Si la caja se cierra por error, ese mismo día (hora de Córdoba) Total o Caja
  con administración reabren el mismo turno, con motivo obligatorio (decisión
  del 23/12/2026). Ningún otro perfil puede, tampoco el Administrador. Sigue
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
