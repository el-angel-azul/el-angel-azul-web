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
