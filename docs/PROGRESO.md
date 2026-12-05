# Seguimiento del sistema estudiantil

Entrega consolidada en `agustin/paralelo-etapa2`, que conserva los cambios integrados de `agustin/integracion-pr83-circuito` y `agustin/nucleo-estudiantil`. Se usan PGlite y PostgreSQL temporal con datos ficticios.

La auditoría de 251 requisitos registra 210 verificados en local, 36 parciales y 5 faltantes. El circuito del mismo grupo ficticio volvió a completar el cierre del viaje en Chrome. Las migraciones 0001–0077 se verificaron solo en bases ficticias locales; la actualización y restauración se ensayaron sin datos reales. Los estados y sus dependencias están en la [auditoría integral](AUDITORIA-INTEGRAL-ESTADO-ACTUAL.md) y en las [tareas](TAREAS-AUDITORIA.md).
Prerrequisitos por requisito: [41 pendientes conservados](PENDIENTES-Y-PRERREQUISITOS.md).

Fuentes: [auditoría del prompt maestro](superpowers/plans/2026-12-02-auditoria-prompt-maestro.md)
y [núcleo estudiantil](NUCLEO-ESTUDIANTIL.md).

| Área | Estado | Dependencia o próxima verificación |
|---|---|---|
| Turismo tradicional y estudiantil | Navegación diferenciada y Caja compartida con registro por unidad | Confirmar el alcance de reservas y operaciones fuera de Caja |
| CRM, colegios y vendedores | Cartera por vendedor, reuniones, propuestas y conversión a contrato | Contrastar procesos con vendedores y fuentes históricas |
| Productos y temporadas | Catálogo operativo y versión conservada en el contrato firmado | Contrastar contratos históricos |
| Contratos, suscriptores y numeración | Firma, adendas, contrato individual y contador transaccional | Conciliar correlativos históricos antes de una importación |
| Adhesión web y presencial | Recorridos web y presencial probados en Chrome con revisión en Atención, aprobación y cuenta | Validación operativa con el equipo |
| Financiación y chequeras | Versiones, ambos vencimientos, imputación y descarga privada | Validar el tratamiento del recargo y el formato histórico |
| Cobranzas y estados de cuenta | Cobros, anulación, recibos y conciliación. Cartera por contrato | Verificar saldos al importar históricos |
| Caja | Apertura, egresos, divisas, ventas, devoluciones, arqueo y reportes por período | Validar conciliación con extractos reales cuando se autorice |
| Mora, refinanciaciones, bajas y liberados | Suspensión y rehabilitación, revisiones de refinanciación, baja y devolución, cupos por contrato | Validar calendarios, cláusulas y efecto financiero de liberados |
| Portal del tutor | Viaje, varias personas vinculadas, contrato publicado, chequera, recibos, documentos y solicitudes probadas en Chrome | Probar avisos externos si se habilita el correo |
| Operaciones | Calendario, contingentes, ocupación, logística y control documental probados con perfil operativo | Validación con el equipo antes de una salida real |
| Reportes | Comercial, cartera, cierres y salidas con datos de los registros vigentes | Comparar cifras y criterios de negocio con fuentes reales |
| Usuarios y auditoría | Alta de identidades, edición y habilitación de cuentas, perfiles efectivos y trazabilidad. Las claves permanecen en el entorno | Definir accesos separados de Gerencia y Administración y Contabilidad |
| Automatizaciones | Avisos de mora en panel y portal. Correo preparado | Validar remitente y DNS antes de habilitar envíos |
| Importación histórica | Padrón de colegios con herramienta local. Los históricos financieros requieren revisión | Validar fuente, identidad, correlativos y saldos |
| Documentación y entrega | Objetivo, reglas, arquitectura y seguimiento versionados | Contrastar los criterios de aceptación al cerrar cada pendiente |


## Estado actual de la entrega local

- La aprobación de fichas con financiación configurada se hace en
  Atención. El panel anterior conserva la aprobación de fichas sin
  financiación configurada, con guardados separados de pasajero y ficha.
  Consolidar esa ruta requiere decidir el tratamiento de fichas antiguas
  sin plan, con asignación incompleta o con aprobación parcial.
- Integración congelada en `a4da788`, copia
  `/private/tmp/eaa-demo-entrega-etapa11`. Demo: http://localhost:58951/admin/,
  acceso libre y datos ficticios. Conserva la punta ac09f83 de la otra copia
  y las correcciones posteriores de raíz. Las fechas de cada liquidación
  quedan preservadas y las consultas conservan sus filtros y origen.
- Regresión: 453 pruebas generales aprobadas; nueve condicionadas a
  PostgreSQL cubiertas en la tanda de 83/83. Chrome: 32/32 suites con el
  mismo grupo hasta el cierre; Bajas, Liberados, alta presencial, Cuentas
  y Caja también pasaron con PostgreSQL temporal (5/5).
- La colisión de migraciones se resolvió solo en la integración:
  0076 conserva reenvíos y 0077 agrega fechas históricas de liquidación.
  Se probó actualizar de una a otra sin alterar los registros anteriores.
  Las copias de origen y demos anteriores permanecen intactas.

- Verificado con casos ficticios: aprobación web y presencial, cuenta y
  chequera, comprobantes, Caja con arqueo, acceso del tutor y control de
  salida. Los recorridos y su alcance figuran en
  [criterios de aceptación](CRITERIOS-DE-ACEPTACION.md).
- La comparación con Hostinger cubrió la primera pantalla pública en
  escritorio y celular. El panel publicado con sesión queda por comparar.
- Queda trabajo de producto en la cobertura de Turismo tradicional y en la
  configuración compartida. Los cobros de catálogo o manuales, el historial
  y los resúmenes de Caja ya se probaron. Eso no acredita un circuito
  independiente de consultas y reservas. Se verificó la restauración local
  de PGlite; queda pendiente el procedimiento de respaldo en producción.
- Quedan decisiones de El Ángel Azul sobre Gerencia, Administración y
  Contabilidad, cláusulas financieras y archivos históricos. La simulación
  histórica no acredita la conciliación de datos oficiales. Consultá
  [decisiones pendientes](DECISIONES-PENDIENTES.md) antes de habilitar reglas
  o escrituras reales.

## Registro del punto de partida

- Completado localmente: plan con segundo vencimiento opcional y cronograma congelado. Atención muestra el importe imputado y el saldo por cuota.
- Implementado y verificado en la API: Mi viaje muestra el mismo segundo vencimiento del plan confirmado. Pagos lo muestra antes de confirmar una cuenta.
- Decisión: los importes pactados del segundo vencimiento son informativos. El saldo usa cargos y pagos registrados. Los recargos automáticos necesitan reglas comerciales vigentes por contrato.
- Escenario 66727: tres financiaciones y tres cuentas, con un pago de $675.000 imputado. La prueba de aislamiento comprueba que el titular del portal recibe la información de su cuota y que un pasajero ajeno devuelve 404.
- Pruebas: `npm run check` pasó 305/305. La demo actualizada se abrió en el puerto 3065 para conservar la sesión anterior en 3064.
- Siguiente tarea: formalizar el comprobante de un cobro a partir del movimiento confirmado, y seguir con apertura, egresos y arqueo de una Caja única. Conservar el historial ante anulaciones y no reintegrar movimientos al volver a abrir una sesión.
- Autorizaciones externas: los despliegues y las escrituras en la base oficial siguen el procedimiento del proyecto.

## Objetivo maestro y reorganización

Fuentes y decisiones se registran en los documentos enlazados por
`AGENTS.md`. Se conserva el alcance completo en `docs/OBJETIVO-MAESTRO.md`.

- Fase actual: consolidación de rutas y panel. Se revisó la navegación y la
  coexistencia de ficha de pasajero en Atención y en administración. Las
  variantes se conservan hasta verificar equivalencia de permisos y acciones.
- Implementado: selector de unidad y filtros de navegación que reutilizan el
  panel, las rutas y permisos existentes. Turismo tradicional abre el catálogo.
- Archivos del cambio: `assets/js/app.js`, `assets/css/admin-workspace.css`,
  `AGENTS.md` y documentación enlazada.
- Medición: 0 de 8 fases declaradas cerradas (0% de cierre integral). Hay
  implementaciones parciales en varias fases, detalladas en la tabla anterior.
- Próximo trabajo: unificar el acceso a la ficha del pasajero con permisos
  equivalentes y continuar comprobantes y Caja. La validación de la matriz
  completa de roles, documentos históricos y reglas comerciales sigue pendiente.

### Acceso entre fichas

Atención abre la ficha administrativa del mismo pasajero para el rol
administrador, usando el identificador único del registro. Las altas, la
edición y los documentos siguen en la ficha existente. Se comprobó en el
navegador el recorrido de Lucía en la demo del puerto 3066 y la presencia
de la pestaña Documentos. La suite pasó 305/305. Falta consolidar las vistas
comunes y ampliar la verificación por rol. El próximo tramo independiente
es emitir un comprobante desde el cobro confirmado con su estado de anulación.

### Comprobante de cobro

Pagos y Mi viaje ofrecen la descarga del comprobante interno en PDF. Se
genera con el pago original, sin duplicar movimientos ni consumir una serie
de numeración. La descarga vuelve a verificar la sesión y, en el portal, la
pertenencia simultánea del pasajero y del pago. Una nueva descarga después
de anular identifica el comprobante como anulado. Las copias ya descargadas
conservan el estado que tenían al emitirse. Falta validar la serie y el
formato definitivo con la agencia.

Se renderizó una muestra ficticia anulada con Poppler y se revisó su diseño.
El enlace de Pagos se verificó en la demo 3067; la entrega binaria y los
permisos se verificaron mediante HTTP de prueba (306/306 en la suite). Siguiente tramo: sesión única de
Caja, movimientos por moneda, egresos y arqueo. Vincular cobros por su
identificador original.

### Caja local

La migración 0022 agrega una única sesión abierta y un historial de aperturas,
egresos y cierres con actor y fecha. Pagos puede vincular el cobro existente
a la Caja abierta. Transferencia y tarjeta aparecen por separado en ingresos.
El esperado de efectivo se deriva del fondo inicial más los pagos en efectivo
vigentes y menos los egresos. El arqueo congela el esperado, contado y diferencia
por moneda. Una anulación de cobro vinculado a un cierre se rechaza para
preservar la conciliación hasta implementar ajustes posteriores al cierre.

Verificado en el navegador en 3068: abrir en ARS y USD, registrar un egreso
ficticio en USD, cerrar con diferencia de ARS -1 y USD 0, y consultar el
historial. HTTP cubre concurrencia, reintentos, transferencias y auditoría.
Suite local 307/307. El registro de cobros actual sigue en ARS. Próximo tramo:
registrar divisas y cotización confirmada presencialmente, conservar el
importe original y aplicar el equivalente ARS al estado de cuenta. Luego
incorporar los cobros de paquetes tradicionales al mismo arqueo.

### Cobros en moneda extranjera

La migración local 0023 guarda código de moneda recibida, centavos originales
y cotización en pesos por unidad con hasta seis decimales. Requiere una Caja
abierta y confirmación de la cotización acordada para cada cobro. La cuenta,
las imputaciones y la consolidación siguen en ARS. La conversión usa enteros,
con redondeo al centavo más próximo y mitad hacia arriba. Caja usa el valor
original por moneda y medio. Los pagos históricos en ARS permanecen válidos.

Pruebas: 307/307. Se verificó por HTTP la conversión, el reintento y el
rechazo de una cotización cambiada con el mismo identificador. En la demo
3069, USD 1,01 a ARS 1.000,50 quedó en Caja como USD 1,01 y acreditó
ARS 1.010,51. El comprobante reúne el importe recibido y la cotización.
Próxima tarea: incorporar cobros de paquetes de Turismo tradicional a la
misma Caja, con seña o pago total y opción de registrar un paquete fuera del catálogo.

### Cobranzas de Turismo

Turismo tradicional → Cobranzas usa la misma sesión y el mismo registro de
pagos. La migración local 0024 permite un cobro vinculado a un pasajero o un
cobro de Turismo, nunca ambos. Turismo exige Caja abierta y admite un paquete
activo del catálogo o una descripción manual, seña o pago total y un nombre
de cliente opcional. Conserva el título cobrado aunque cambie el catálogo.
Los paquetes con movimientos vinculados admiten inactivación y se conservan
como referencia histórica. Los cobros de Turismo quedan fuera de la cuenta
estudiantil, incluso al intentar una imputación directa en SQL.

La demo 3070 verificó un pago total anónimo de ARS 35.000 en efectivo por
paquete manual y una seña de ARS 5.000 por transferencia para un paquete
activo. La prueba HTTP comprobó también reintentos, cierre consolidado,
anulación y aislamiento de ambos comprobantes. Suite 307/307. Quedan
pendientes la gestión completa de reservas de Turismo, verificación de
transferencias y ajustes posteriores al cierre.

### Conciliación de transferencias registradas

Caja lista las transferencias registradas de ambas unidades, con las
pendientes primero. La migración 0025 guarda una conciliación por pago con
moneda, importe, fecha de acreditación, cuenta, referencia y operador.
Compara monto y moneda originales y rechaza reusar la referencia de una
cuenta. El identificador de cuenta debe ser el mismo en todas las cargas.
Conciliar es una verificación manual contra el extracto. El cobro, saldo y
arqueo se conservan; una anulación posterior queda visible con su conciliación.
La prueba HTTP cubre referencias repetidas, permisos, reintentos simultáneos,
diferencias de monto, moneda y registro único de auditoría. Suite 307/307.
En la demo 3071 se concilió una transferencia ficticia de ARS 1.234,50 desde
Cobranzas de Turismo. Quedan por incorporar la recepción de comprobantes
desde el portal y las decisiones de aprobación, rechazo y corrección.

### Comprobantes de transferencia desde Mi viaje

Historial de pagos ofrece un acceso a la carga privada de comprobante.
Se reutilizan la validación de PDF/JPG/PNG, el almacenamiento privado y la
sesión del pasajero. En Caja → Comprobantes recibidos, el operador descarga
el archivo y puede rechazarlo con un mensaje visible para la familia o
aprobarlo contra una transferencia confirmada y conciliada del mismo pasajero.
La migración 0026 garantiza que un cobro solo se vincule una vez. La revisión
no crea pagos ni altera saldos. Para un depósito nuevo, Caja registra el
cobro tras verificar el extracto y luego lo concilia antes de aprobar el archivo.
Los comprobantes revisados antes de 0026 conservan su estado anterior.

Se comprobó en navegador, en la demo 3072, la aprobación de un archivo
ficticio contra una transferencia previamente conciliada. HTTP cubre carga
desde la sesión privada, rechazo con motivo, cobros ajenos, dos revisiones
concurrentes, duplicados y acceso al archivo. Próximo tramo: correcciones o
reversiones después del cierre y, en paralelo, avanzar con estados de mora
configurables por contrato.

### Correcciones posteriores al cierre

La migración 0027 registra las correcciones de cobros que pertenecen a una
Caja cerrada. El administrador indica el motivo y confirma que fue un error
de registro sin devolución de dinero. En una sola transacción se anula el
cobro, se actualiza el saldo vivo y se audita al operador. El cierre original
y el efectivo de una Caja nueva se conservan. La Caja compartida muestra
la corrección con fecha, importe y referencia al cierre.

Verificado en la demo 3073 con un cobro ficticio de ARS 50 y por HTTP con
reintentos concurrentes, confirmación obligatoria, saldo vigente y comparación
exacta del arqueo histórico. Suite local 308/308. Las devoluciones reales
mantienen su flujo separado pendiente, junto con la mora por contrato.

### Mora por contrato y rehabilitación

La migración local 0028 agrega reglas con vigencia y calendario verificado
por contrato. Pagos permite cargarlas. El plazo se cuenta desde el día
posterior al primer vencimiento, de lunes a viernes y descontando los
feriados configurados. La suspensión financiera se calcula desde el día
posterior al último día de gracia. Cuando falta cobertura, el servicio
informa calendario incompleto. Las condiciones del segundo vencimiento no
se usan como recargo automático.

La cuenta, Atención y Mi viaje muestran el estado calculado sin cambiar
la inscripción. Caja puede rehabilitar tras imputar todas las cuotas vencidas.
La rehabilitación registra el motivo y el operador. La fecha de cobro
registrada determina si una imputación cubrió a tiempo la cuota. Si se
anula ese cobro, se reevalúa la suspensión. La vista de Operaciones y la
emisión de alertas externas quedan pendientes.

Verificado en la demo 3074 al guardar la regla de diez días y en la suite
local 309/309 con feriado, cobro tardío, doble rehabilitación, anulación y
nueva acreditación. Siguiente tramo: exponer estado financiero y documental
en la operación previa a la salida, y conectar el seguimiento de mora.

### Control previo por contingente

En Colegios y grupos → Grupos → Promociones y salidas → Control previo a la
salida, el operador elige un contingente y busca en su padrón. El servidor
devuelve hasta 20 filas por página con saldo, mora, documentación general,
requisitos vigentes y estado de carga de la ficha médica. No entrega datos
clínicos. Consulta las fuentes de la cuenta y los documentos privados sin
copiar registros.

Una suspensión, la espera de rehabilitación, una inscripción inactiva o
un contingente inactivo aparecen bloqueados en el padrón. La información
financiera o documental incompleta requiere revisión. El control no
registra embarques ni reemplaza la confirmación operativa de la empresa.
Verificado en la demo 3076 con los tres pasajeros ficticios de Villa Carlos
Paz. Las pruebas cubren los filtros, el aislamiento por contingente, los
requisitos faltantes y el cambio de bloqueo tras rehabilitar en Caja.

### Seguimiento de mora y aviso en Mi viaje

Atención → Seguimiento de mora reúne cuotas vencidas y rehabilitaciones
pendientes. Desde cada fila se abre la cuenta o la nota presencial del
mismo pasajero. Las filas distinguen deuda vencida y cobros sin imputar.
El portal muestra automáticamente un aviso destacado en la cuenta privada
del pasajero, con saldo vencido o el aviso de rehabilitación pendiente.
El aviso cambia con la cuenta y no genera avisos externos ni modifica pagos.

La demo 3077 con `--mora` incorpora un caso ficticio con suspensión y una
nota presencial. Se verificaron en el navegador la fila y su enlace a la
nota. La suite local pasó 310/310; la prueba de mora también cubre la
proyección privada del aviso, el rechazo a otro pasajero y la salida de
la bandeja al rehabilitar. Pendientes: entrega externa cuando se configure
el canal y procesos de liquidación y devoluciones.

### Solicitudes de baja

Atención → Bajas lista pedidos pendientes, autorizados y rechazados. Desde
la ficha del pasajero, Atención registra el pedido escrito o presencial con
motivo. Administración documenta la decisión comunicada por el dueño y
conserva la cuenta al decidir, incluido el importe vencido. Un pedido
autorizado queda pendiente de ejecución. El registro no modifica la
inscripción, los pagos, el saldo ni el contingente.

La migración 0029 protege el pedido original y su decisión, evita dos casos
en trámite y conserva la atribución. En la demo local 3078 se verificó el
pedido y el registro de una decisión ficticia. La suite local pasó 311/311,
con concurrencia, reintentos, permisos y conservación del saldo. Próximo
tramo: preparar la liquidación con importes y cláusula autorizados, y
vincular su ejecución a las reglas vigentes de baja y devolución.

### Borradores de liquidación de baja

En solicitudes autorizadas, Administración registra la cláusula, el valor
actualizado, la retención sobre lo cobrado y la devolución prevista. Se
conservan pagos, saldo, operador y fecha de cada revisión. La migración
0030 hace inmutables las revisiones. El servidor rechaza saldos que hayan
cambiado desde la consulta, revisiones superadas y montos de retención más
devolución mayores a lo cobrado. Los importes se ingresan de forma expresa
sin porcentajes automáticos. El borrador no aplica la baja ni crea un egreso.

Prueba visual en la demo 3079: se guardó y consultó una liquidación ficticia
con valor del viaje, retención y devolución. Suite local 312/312, con
idempotencia, concurrencia, cálculo exacto de centavos y conservación de
la cuenta. Próximo tramo: aprobación de una revisión concreta y ejecución
auditada del cambio de estado y del registro de la devolución, según el
procedimiento que corresponda al contrato.

### Aprobación y ejecución de la baja

Administración registra la autorización del dueño sobre una revisión concreta.
Al ejecutar se vuelve a comprobar el saldo, lo cobrado y que no queden cuotas
vencidas impagas. La migración 0031 conserva la aprobación y la ejecución,
y protege el cambio de estado de las cuentas confirmadas. La chequera conserva
los pagos y las cuotas originales, identifica las canceladas y muestra la
devolución pendiente. El saldo cancelado deja de integrar la deuda activa del
grupo. La ejecución no genera un egreso de Caja.

Suite local 313/313. En la demo 3080 se aprobó y ejecutó una baja ficticia
y se verificó la devolución pendiente. Queda conectar el registro de la
devolución efectiva a Caja y a su arqueo.

### Registro de devoluciones en Caja

Caja lista las devoluciones pendientes de bajas ejecutadas. Con un turno
abierto, registra el importe exacto autorizado en pesos, su medio y la
referencia, una vez confirmada la entrega o transferencia. La migración
0032 conserva una devolución por solicitud, sus datos de auditoría y el
vínculo con el cierre. El efectivo reduce el arqueo en pesos y una
transferencia queda identificada en el cierre como movimiento no efectivo.
La chequera y el portal informan la devolución registrada y conservan los
cobros originales. El sistema registra el movimiento ya realizado.

Suite local 314/314. La prueba recorre la API con un pago ficticio, verifica
saldo de efectivo insuficiente, concurrencia, reintentos, permisos, cuenta y
cierre. La demo 3081 queda con una devolución ficticia pendiente en Caja.

### Mercado Pago y QR en Caja

Los cobros estudiantiles y de Turismo ofrecen Mercado Pago y QR de otro
proveedor. La migración 0033 amplía los medios permitidos sin reclasificar
registros históricos. Caja y el cierre muestran los ingresos separados por
medio y moneda, y el arqueo físico sigue contando solo el efectivo. Los
comprobantes identifican el medio registrado. Esto registra cobros
presenciales ya realizados y no inicia transacciones con los proveedores.

### Historial de cierres de Caja

Caja permite buscar los cierres por fecha local de Argentina, con un extremo
o con ambos, y recorrerlos de a 20. Conserva el arqueo de cada turno con sus
medios de cobro, egresos y devoluciones. El índice 0034 cubre el orden del
historial. La suite local pasó 314/314 y comprueba acceso, fechas inválidas,
límite de medianoche y paginación sin duplicados con cierres simultáneos.
La demo 3083 incluye un cierre ficticio creado desde la API local.

### Totales de Caja por período

Historial de cierres muestra ingresos, egresos y devoluciones por moneda
y medio para todas las fechas seleccionadas. Los totales salen de los
arqueos guardados, abarcan todas las páginas y conservan centavos exactos.
Las correcciones posteriores se siguen consultando en su historial.
La suite local pasó 314/314. Demo 3084 con dos cierres ficticios que muestran
Mercado Pago, QR y egresos en efectivo.

### Comprobantes desde Atención

La pestaña Chequera y pagos permite descargar el comprobante de un cobro
del pasajero desde Atención y muestra el medio y la moneda recibida.
La ruta verifica el vínculo entre pasajero y pago, reutiliza el PDF de
Caja y conserva la marca de anulación. La consulta no concede acceso al
libro de Caja ni acciones de cobro. Suite local 314/314 y descarga ficticia
comprobada en la demo 3085.

### Cartera comercial estudiantil

Comercial reúne oportunidades por colegio y vendedor, con búsqueda, filtros
y registro de contactos, reuniones, propuestas y cierre. Administración
puede asignar una cartera. Las cuentas asignadas a Ventas por
`EAA_VENTAS_USERS` ven solo sus oportunidades y quedan restringidas a
Comercial. Una oportunidad ganada se vincula a un contrato grupal activo
del mismo colegio, sin modificar sus precios ni financiación.

La migración 0035 vincula el padrón y los contratos existentes y protege
el historial de actividades. La suite local cubre permisos, origen,
reintentos, versiones, cierre y pertenencia del contrato. En la demo 3086
se verificó en el navegador la creación de una oportunidad y el registro
de una reunión ficticia. Queda desarrollar la agenda de reuniones y los
documentos de propuesta dentro del mismo circuito.

### Agenda de reuniones comerciales

Comercial muestra las reuniones programadas de la cartera y permite
programar, reprogramar, marcar como realizadas o cancelar desde la
oportunidad. Se guarda fecha y hora de Argentina, lugar o modalidad y
detalle. La migración 0036 conserva el estado actual de cada reunión. El
historial comercial guarda cada cambio con su autor. Una reunión realizada
avanza una oportunidad en contacto a reunión y conserva etapas posteriores.

Suite local 316/316. Se verificaron permisos, horarios, conflictos de
versiones y reintentos. La demo 3087 muestra una reunión ficticia verificada
en el navegador. Queda integrar documentos de propuesta con versiones.

### Propuestas comerciales con versiones

Comercial prepara versiones de alcance, condiciones y vigencia. Solo
Administración autoriza la última versión vigente. La migración 0037
protege las revisiones y sus autorizaciones. Cuando hay una propuesta
documentada, el cierre ganado requiere que la última versión esté
autorizada y vigente. Las propuestas no escriben precios del contrato.
Las versiones autorizadas tienen una vista imprimible, con el estado
actual indicado también para versiones archivadas o vencidas.

Suite local 317/317. Se verificaron la concurrencia, el cierre y la
preservación de la primera versión. En el navegador se verificó la vista
de una propuesta ficticia autorizada en la demo 3088.

### Origen comercial del contrato grupal

Al ganar una oportunidad con propuesta, la migración 0038 permite fijar
la revisión autorizada exacta. Las claves foráneas protegen la pertenencia
a la misma oportunidad y el vínculo con la autorización. El origen
comercial ganado conserva vendedor, colegio y contrato. Los cierres
históricos sin vínculo explícito siguen sin propuesta asignada.

La cuenta grupal informa el origen comercial y permite a Administración
abrir la oportunidad o la propuesta. Desde Comercial, Administración
puede volver a la cuenta. Suite local 317/317. Recorrido entre las pantallas
verificado con un contrato ficticio en la demo 3089.

### Listado de contratos grupales

Cuenta grupal lista los contratos estudiantiles con paginación y filtros por
código, colegio, viaje, estado y vendedor. Incluye contratos con adhesión
cerrada y muestra cantidad de pasajeros y activos. La selección para una
ficha nueva mantiene sus reglas de elegibilidad independientes.

Suite local 318/318. Se comprobó un contrato inactivo con adhesiones
cerradas y su filtro por vendedor. En la demo 3090 se verificó la búsqueda
por código y el acceso al detalle.

### Estado financiero en el listado de contratos

El listado muestra saldo pendiente, cobrado y crédito de cada contrato.
Comparte el cálculo de la cuenta grupal y distingue contratos sin cuentas
vigentes. Suma deuda y crédito por separado por pasajero y excluye bajas
ejecutadas. Suite local 318/318. En la demo 3091 se comprobó que el saldo
del contrato ficticio 66727 coincide en ambas pantallas.

### Puesto de Caja y búsqueda de tutores

Caja tiene una entrada propia para cobranzas estudiantiles y de Turismo.
Busca por tutor, pasajero, documento, colegio o contrato, y presenta la
cuenta y sus últimos cobros. El circuito exige una caja abierta y un
pasajero activo con plan confirmado. Usa la misma Caja, los comprobantes,
las imputaciones, la rehabilitación y la corrección auditada existentes.

`EAA_CAJA_USERS` permite asignar el rol Cajero a cuentas existentes de
forma optativa. El servidor restringe ese rol a las operaciones de Caja,
sin acceso al padrón masivo, a otras clases de documentos ni a la
configuración de planes. La suite 318/318 comprobó permisos, reintentos y
anulación. En la demo 3093 se buscó un contrato, se abrió la Caja y se
registró un cobro ficticio desde el nuevo puesto.

### Inicio estudiantil para Administración

Inicio consulta la base antes de mostrar contratos activos, pasajeros,
inscripciones por resolver, cobros del día y del mes, saldo de cuotas
vencidas, falta de plan, transferencias por conciliar y documentación.
Incluye próximas salidas, actividad reciente y alertas de bajas y
devoluciones. Los cobros cuentan importes acreditados en pesos, por
fecha local, y solo movimientos estudiantiles confirmados. Los indicadores
enlazan a los módulos de trabajo. Las cuentas con rol específico mantienen
sus entradas de Comercial, Caja o Atención.

Suite local 318/318, con pruebas de acceso, cobro, separación de Turismo
y transferencias. Demo 3094 verificada en el navegador, incluido el
enlace a contratos activos.

### Calendario y padrón de Operaciones

Operaciones consulta las salidas por fecha, estado y texto, con cantidad
de pasajeros asignados. Tanto el calendario como Inicio enlazan al
control del contingente seleccionado. El padrón usa el control existente
y consulta los estados financieros y documentales sin duplicar pasajeros.
El rol optativo `EAA_OPERACIONES_USERS` ve el calendario y los estados de
control, sin saldos individuales, documentos privados ni permisos de edición.

La demo 3095 permitió verificar el recorrido Inicio → control de salida →
calendario con datos ficticios. Queda integrar la asignación operativa de
transporte, hotelería, coordinadores e itinerarios.
Suite local 319/319, con filtros de fechas, salidas inactivas y permisos.

### Ficha logística por contingente

El calendario y el control previo enlazan a Logística. Administración
y el rol Operaciones pueden cargar transporte, alojamiento, coordinación
y un itinerario con fecha y hora local. La API valida las fechas contra
la salida y regreso del contingente cuando están definidos. Agencia
puede consultar. La migración 0039 conserva cada revisión y su autor
sin modificar la asignación de pasajeros ni la cuenta.

Suite local 320/320, con validación, reintentos, permisos y guardados
simultáneos. En la demo 3096 se verificó en el navegador la carga y
visualización de logística ficticia. Queda adjuntar documentación
operativa al contingente.

### Documentación operativa por contingente

Logística adjunta órdenes de transporte, reservas de alojamiento,
itinerarios y otros documentos operativos. Administración y Operaciones
pueden cargar archivos; Agencia puede consultarlos. Se reutilizan el
almacenamiento privado, la validación y la auditoría existentes. La
migración 0040 vincula cada archivo con su contingente y evita que se
comparta por el portal familiar. La descarga verifica el contingente
y pasa por el servidor.

Suite local 321/321. Se verificaron reintentos, permisos, rechazo de
descargas cruzadas e integridad del archivo. En la demo 3097 se adjuntó
y descargó una orden ficticia por API y se verificó su vista de Logística
en el navegador.

### Condiciones originales del contrato firmado

Desde la cuenta grupal, Administración adjunta y aprueba el PDF y confirma
la fecha de firma, los servicios y las condiciones. El registro exige los
dos suscriptores y un documento aprobado del mismo contrato. La migración
0041 conserva la copia inmutable del producto, colegio, temporada, fechas,
suscriptores, vendedor y financiaciones que estaban configuradas, con su
cronograma y condiciones. La operación es explícita: no crea acuerdos
históricos automáticamente ni cambia el saldo de los pasajeros.

La demo 3098 permitió abrir el contrato ficticio 66727, consultar la
revisión firmada, desplegar la financiación y ubicar el PDF vinculado.
Suite local 322/322. La prueba modifica el catálogo y el nombre del plan
después de firmar y comprueba que la copia conserva sus valores y fechas.
Queda registrar adendas firmadas sin reemplazar las condiciones originales.

### Adendas firmadas del contrato

Administración adjunta la adenda como PDF, la aprueba y registra su
fecha y cambios acordados desde la cuenta grupal. El documento debe
pertenecer al contrato original y la fecha no puede anteceder su firma.
La migración 0042 asigna un número por contrato y conserva las adendas
en un historial inmutable. El registro no reemplaza las condiciones
originales ni aplica cambios automáticos en cuotas o cobros.

Suite local 323/323, con numeración simultánea, reintentos, permisos y
descarga. En la demo 3099 se verificó en el navegador el historial y el
enlace al PDF de una adenda ficticia del contrato 66727.

### Reportes comerciales

Comercial muestra oportunidades abiertas, ganadas y perdidas y calcula
la conversión sobre las cerradas. Lista contratos ganados por temporada
y colegio, con estimados del grupo e inscritos activos por contrato.
La temporada toma el dato firmado cuando está registrado. Los filtros
de vendedor y texto alcanzan a la cartera. La temporada solo filtra
contratos ganados, ya que una oportunidad abierta puede no tener viaje
asignado. El vendedor solo consulta su cartera.

Suite local 325/325. En la demo 3100 se comprobó la conversión del 50 %
de un caso ficticio y el filtro por temporada en el navegador.

### Solicitudes de refinanciación

Atención registra el pedido de la familia desde la ficha del pasajero.
La bandeja lista pendientes, autorizadas y rechazadas. Administración
documenta la decisión del dueño y, al autorizar, conserva el plan de
precio actualizado, sus condiciones, lo pagado y el saldo resultante.
Si el plan o la cuenta cambiaron desde la consulta, exige revisarlos
otra vez. La migración 0043 protege la solicitud y su decisión.

Suite local 326/326. En la demo 3101 se consultó en el navegador una
propuesta ficticia autorizada. La autorización aún no aplica la
refinanciación. Queda crear el nuevo cronograma vigente sin reemplazar
las cuotas ni las imputaciones originales.

### Aplicación de una refinanciación

Administración aplica una propuesta autorizada si la cuenta conserva los
importes revisados. La migración 0044 crea una versión vigente de la
chequera y mantiene las versiones anteriores. Acredita el principal
ya pagado desde las primeras cuotas del nuevo cronograma y conserva
intactas las imputaciones de la chequera original. Los cobros usados
como crédito no se pueden imputar otra vez ni anular directamente.
Las consultas de Caja, portal, mora, tablero y cuenta grupal usan la
versión vigente. Atención puede consultar la chequera anterior.
La aplicación no reactiva una baja ni registra cobros por su cuenta.

Suite local 327/327. La demo 3102 verificó en el navegador un cambio de
dos a seis cuotas, con $675.000 acreditados y $813.000 de saldo. Queda
permitir reemplazar una autorización que haya quedado desactualizada
por un cobro posterior, conservando la decisión original.

### Revisión de una autorización desactualizada

Cuando un cobro cambia la cuenta antes de aplicar una refinanciación,
Administración puede reemplazar la autorización y abrir una solicitud
pendiente con el saldo actualizado. La migración 0045 enlaza ambas
solicitudes del mismo pasajero y conserva la decisión y el motivo
anteriores. La sucesora exige aprobación explícita antes de aplicar.

Suite local 327/327. Se verificó el reemplazo simultáneo, el rechazo de
una aplicación desactualizada y la aplicación de la sucesora después de
una autorización nueva. En la demo 3103 se verificó el reemplazo en el
navegador después de un cobro ficticio.

### Liberados por contrato

La migración 0046 guarda versiones de la regla y una confirmación
inmutable por contrato. Atención consulta la proyección. Administración
configura la proporción, el plazo de control y los requisitos de pago,
puntualidad, historial y cumplimiento grupal. La confirmación exige
revisar la proyección vigente una vez alcanzada la fecha de control.
Quedan pendientes la asignación de cupos y sus efectos contractuales.

Suite local 328/328. La prueba cubre un cobro ficticio, el cambio de
proyección, la confirmación simultánea y la conservación del historial.

### Asignación de cupos de liberados

Administración puede asignar un cupo confirmado a un pasajero activo del
mismo contrato, con referencia y auditoría. El contrato y la ficha de
Atención, incluida su chequera, consultan el mismo historial. La migración
0047 limita las asignaciones al total confirmado y evita duplicados.
La asignación queda registrada como beneficio contractual. El tratamiento
de saldos, cuotas y reintegros necesita una regla contractual explícita.

Suite local 328/328. Se verificaron reintentos simultáneos, rechazo al
agotar los cupos y consulta desde la ficha del pasajero.

### Diferencias y correcciones de Caja por período

El historial de cierres suma los faltantes y sobrantes por moneda por
separado para que las diferencias de distintos turnos sigan visibles.
También muestra las anulaciones registradas después del cierre, agrupadas
por moneda recibida y medio del movimiento original. Ambos totales cubren
todo el rango, con independencia de la página. Los arqueos históricos
conservan sus importes originales y las devoluciones mantienen su columna.

Suite local 328/328. Se contrastaron dos páginas del mismo período,
la separación por moneda y una anulación de un cierre anterior.

### Reporte operativo de salidas

Operaciones muestra pasajeros activos agrupados por destino para todo el
resultado filtrado, con ocupación y pendientes documentales por salida.
La capacidad opcional se carga al editar la salida en Promociones y
salidas. Si se supera, el reporte lo señala. Las asignaciones existentes
se conservan para que el equipo pueda resolver la sobreocupación. Los
requisitos usan los documentos aprobados del contrato y el estado de
ficha médica del pasajero. El reporte entrega conteos y evita exponer
información clínica o financiera.

Suite local 328/328. Verificados el total por destino, una salida
sobreocupada y los requisitos documentales faltantes.

### Reporte de cartera estudiantil

Desde Inicio estudiantil, Administración abre el reporte por contrato,
colegio o destino y período. Separa cobros confirmados del período, saldo
actual, cuotas vencidas actuales y cuotas pendientes que vencen en el
período seleccionado. Conserva la moneda de cada cuenta o cobro. Usa las
cuentas vigentes y sus imputaciones y enlaza al contrato grupal.
El conteo de cuentas con cuotas vencidas se distingue de la suspensión
operativa de pasajeros, que sigue las reglas de mora del contrato.

Suite local 329/329. La integración compara el reporte con la cuenta
individual y verifica los filtros de cobro y contrato.

### Seguimiento financiero por contrato

El reporte de cartera también muestra refinanciaciones pendientes,
autorizadas y aplicadas, devoluciones pendientes y pagadas, y cupos
confirmados y asignados. Los filtros de contrato, colegio y destino se
aplican a todo el reporte. El período acota las refinanciaciones
aplicadas y las devoluciones pagadas. Las gestiones abiertas y los cupos
se muestran según su estado actual. La consulta usa los registros de
Atención, Caja y Contratos y conserva el acceso exclusivo de Administración.

Suite local 329/329. Se verificó el reporte con una autorización de
refinanciación, una devolución antes y después de pagarla y un cupo
confirmado y asignado.

### Aviso de suspensión en Atención

La cola de mora muestra la primera suspensión prevista de las cuotas ya
vencidas y el último incumplimiento de los casos suspendidos. La fecha
se calcula al consultar con el calendario del contrato, sin depender de
una actualización manual. Las notas de seguimiento presencial siguen en
la ficha. El cálculo de mora toma el crédito de apertura que el pasajero
ya tenía acreditado al refinanciar. También identifica cuotas impagas
anteriores a la primera regla vigente. El aviso de esta etapa es visible
dentro de Atención y no se envía a la familia.

Suite local 329/329. Verificados el aviso antes del umbral, la fecha de
incumplimiento, el crédito arrastrado y una cuota sin regla vigente.

### Chequera descargable en Mi viaje

El tutor puede descargar la cuenta confirmada de cada pasajero vinculado.
El PDF muestra el contrato, la versión del plan, el saldo, los dos
vencimientos disponibles y el estado de cada cuota. También se muestra
la fecha prevista de suspensión cuando corresponda. La descarga exige
sesión del portal, pertenencia y cuenta confirmada.

Suite local 330/330. Se comprobó la descarga propia y el rechazo sin
sesión del portal, sin pertenencia y sin cuenta. Se renderizaron y
revisaron ambas páginas de un ejemplo ficticio de 24 cuotas.

### Solicitudes en el portal del tutor

Mi viaje muestra las últimas 30 solicitudes de baja y refinanciación
registradas para el pasajero elegido. Los estados provienen de Atención
y de la ejecución de la baja o de la nueva cuenta confirmada. Las fechas
se muestran en hora de Argentina. El portal entrega únicamente tipo,
estado y fechas. El seguimiento presencial, sus notas internas y las
decisiones de Administración quedan en el panel del equipo.

Suite local 331/331. Verificadas las solicitudes propias, el rechazo
de una sesión ajena y la fecha local alrededor de medianoche UTC.

### Contrato publicado en Mi viaje

El portal muestra el código del contrato y enlaza el original firmado y
las adendas publicadas. La identificación del producto y la temporada
proviene de la versión firmada. Los enlaces reutilizan la descarga
privada de documentos. Para aparecer en la sección, cada archivo
requiere aprobación y visibilidad para la familia. El portal no recibe
los datos de suscriptores ni las notas internas del contrato.

Suite local 332/332. Se verificaron publicación, pertenencia, descarga,
retiro de visibilidad y conservación del producto firmado.

### Verificación de recorridos en Chrome

57 casos aprobados con PGlite y archivos ficticios: portal 14/14,
documentos 11/11, cuentas 10/10, inscripción por contrato 11/11 y
organización académica 11/11. Se probó la descarga real de chequera
desde un viewport móvil, la consulta de solicitudes y la revisión
de comprobantes desde Caja. El guion anterior apuntaba esa revisión
a Pasajeros. También se corrigió la espera del caso de foto para
verificar la respuesta de subida y evitar leer un aviso anterior.

### Validación adicional de formularios, Turismo y panel

179 casos adicionales en Chrome: ficha de adhesión 58/58,
ficha médica 6/6, colegios 6/6, catálogo 12/12, catálogo operativo
9/9, información del contrato 7/7, tutores 8/8 y panel 73/73.
Con los 57 del tramo previo, los 13 guiones registran 236 casos
aprobados. El guion de adhesión simula el almacenamiento para
forzar fallas de red y de guardado. La inscripción por contrato
también se verificó con PGlite en el tramo previo.

La prueba de acceso conservaba el número de módulos de una versión
anterior. Ahora verifica los nombres y destinos de las secciones,
el acceso a Configuración desde la cabecera, la apertura de sesión
y las dimensiones de los controles. La exportación usa una copia
temporal de la versión de XLSX que ya usa el proyecto.

### Turno presencial de Caja verificado en Chrome

El recorrido nuevo cubre el perfil Caja en pantalla móvil, la búsqueda
de un pasajero por contrato, el bloqueo antes de abrir, el cobro con su
recibo, la seña anónima de Turismo en USD y el egreso en ARS. Verifica
que el cierre exija contar ambas monedas y que el historial conserve
el faltante de ARS sin alterar el arqueo de USD. El perfil tampoco
tiene acceso al reporte de cartera de Administración.

3/3 casos nuevos en PGlite. El conjunto de navegador acumula 239 casos
aprobados en 14 guiones, con las verificaciones de los tramos previos.

### Previsualización de históricos

`scripts/previsualizar-historicos.js` lee el formato de cuatro hojas del
Excel simulado y compara totales individuales, cronograma y cobros
confirmados. Muestra pagos o cuotas sin vínculo, posibles duplicados e
inconsistencias, usando hoja y fila sin imprimir DNI ni nombres. Los
pagos en revisión quedan fuera del saldo conciliado. Los importes se
comparan en centavos dentro del archivo, que no indica moneda.

Para verificar el ejemplo local se usó XLSX 0.18.5, la misma versión de
las pruebas existentes, instalada fuera del repositorio.

```sh
EAA_XLSX_PATH=/ruta/a/node_modules/xlsx node scripts/previsualizar-historicos.js portal_pasajeros_excel_simulado_v1.xlsx
```

El ejemplo contiene 3 cuentas, 2 grupos, 11 cuotas y 8 pagos. Hace falta
el archivo oficial, confirmar la moneda y los correlativos y conciliar
contra la base antes de autorizar una importación. El diagnóstico lee
solo el archivo y no abre ninguna conexión de base de datos.

Suite local 334/334, más lectura del Excel simulado con la biblioteca
real. La prueba agrega duplicados y vínculos inválidos para comprobar
que el diagnóstico no los toma como cobros conciliados.

### Contraste histórico contra la demo

La previsualización admite `--comparar-demo`. Levanta PGlite en memoria
con el escenario ficticio del núcleo y contrasta por código de contrato
estudiantil y número de DNI, en ARS. Informa coincidencias de total y
cobros, diferencias y cuentas o vínculos ausentes. Otros tipos de
documento se señalan para revisión. La coincidencia de totales no
certifica que cada cobro o cuota individual corresponda a la misma
operación. El Excel simulado trae otros códigos y sus tres contratos
quedan señalados sin coincidencia con la demo.

Pruebas de integración con coincidencia exacta, diferencia de cobros,
contrato ausente y tipo de documento distinto. El contraste no escribe
en las cuentas ni los cobros. El comando no se conecta a la base oficial.

### Matriz de perfiles del panel

La documentación de navegación y perfiles quedó actualizada en
[ESTRUCTURA-PANEL.md](ESTRUCTURA-PANEL.md). La prueba HTTP inicia sesión
como Administrador, Atención, Caja, Vendedor, Operaciones y Agencia.
Comprueba la ruta de trabajo de cada perfil, el alcance de Agencia
y la restricción sobre las rutas de las demás áreas.

Suite local 336/336, con 36 consultas cruzadas entre roles y rutas.

### Evidencia de entrega local

Actualizados [arquitectura](ARQUITECTURA.md), [modelo de datos](MODELO-DE-DATOS.md)
y [criterios de aceptación](CRITERIOS-DE-ACEPTACION.md) con las rutas
vigentes, las fuentes de verdad y las pruebas que acreditan cada área.
Se eliminaron del mapa técnico las afirmaciones antiguas acerca de la
rama y las migraciones de producción. Falta confirmar el estado oficial
cuando se autorice la publicación.

Suite local 336/336 y 29 enlaces internos verificados. Siguiente prueba
integrada: alta presencial, revisión y aprobación desde Atención.

### Alta presencial con origen y auditoría

Nueva ficha de Atención abre el formulario compartido con modalidad
presencial, exige sesión de Atención o Administrador y usa el enlace
vigente del contrato. La transacción registra el origen presencial y
el actor junto con la ficha firmada. Atención ve el canal al revisar.

Chrome verificó la ficha firmada en una pantalla móvil, el rechazo
sin sesión, la confirmación obligatoria de las condiciones, la creación
del contrato individual y la chequera, y la habilitación para cobrar
con el perfil Caja. El circuito aprobado no crea un cobro.

Suite local 336/336, alta presencial en Chrome 2/2 y regresión de
inscripción web por contrato 11/11.

### Inscripción iniciada desde Mi viaje

En Contrato del viaje, el tutor puede iniciar otra ficha para el mismo
grupo si la inscripción sigue habilitada. El acceso usa el enlace
vigente de ese contrato y el formulario público, que vuelve a validar
el grupo y los planes. El enlace no precarga los datos de otro pasajero.
La adhesión queda como solicitud hasta que Atención revise y apruebe
el vínculo correspondiente.

Suite local 337/337 y portal en Chrome 15/15. Se verificó la firma y
recepción de otra ficha del mismo contrato, la desaparición del acceso
al pausar el grupo y el rechazo para un pasajero ajeno.

### Recorrido de Operaciones en Chrome

Con el perfil Operaciones, el guion comprueba ocupación y sobrecupo,
revisión de ficha médica pendiente sin exponer montos, búsqueda de
pasajeros, dos revisiones de logística y descarga del PDF privado del
contingente. Usa una pantalla móvil y almacenamiento ficticio.
Se explicitó el nombre accesible de los campos de logística para que
siga siendo el mismo después de cargar su contenido guardado.

Chrome 3/3. Al volver a abrir una ficha guardada, Transporte conserva
su nombre accesible y se puede editar desde el mismo control.

### Historial de Turismo en Caja

El historial de cobros permite buscar por cliente, descripción del
paquete o referencia y filtrar señas, pagos totales y estado. Consulta
páginas de 25 movimientos del libro de cobros. Los registros anónimos
siguen disponibles por paquete o referencia. La búsqueda conserva el
formulario de un cobro que todavía se está cargando.

Suite local 337/337 y turno de Caja en Chrome 3/3. Se verificó el filtro
combinado, la búsqueda de un cobro anónimo y la conservación del borrador.

### Resumen de cobranzas de Turismo

El historial admite fechas desde y hasta. Su resumen muestra cantidad
e importe de cobros confirmados de todo el período filtrado, por moneda
recibida y por tipo de cobro. La tabla separa señas de pagos totales.
Los movimientos anulados pueden consultarse en el historial y quedan
fuera de los totales. Las páginas y el resumen se leen en la misma
transacción sobre el libro de Caja.

Suite local 337/337 y Caja en Chrome 3/3. Se comprobaron el rango
inclusivo, el total independiente de la página y el importe en USD.

### Consulta de auditoría en Configuración

Administración puede buscar eventos por entidad, acción e identificador
del registro. El historial usa un cursor por identificador de evento
y muestra la fecha local, el actor y la acción. La consulta omite los
detalles internos guardados en cada evento. Las operaciones de una
familia se identifican como Familia en esta pantalla.

Suite local 337/337 y panel en Chrome 74/74. Verificados el acceso
exclusivo, los filtros, dos páginas sin duplicados y la omisión del
contenido privado.

### Estado comprobable en Configuración

Estado del sistema consulta Postgres y muestra los conteos de la base
activa. Un error deja explícitamente los conteos sin verificar. La misma
pantalla indica el entorno, la duración de sesión, la cantidad de cuentas
habilitadas y si se detectó configuración de correo o firmas. Esos dos
indicadores revisan configuración, sin probar los proveedores ni enviar
mensajes. Se retiraron las afirmaciones fijas de alojamiento y cuotas
pendientes. El diagnóstico exige acceso de Administración.

Suite local 337/337 y panel en Chrome 75/75. Verificados el acceso
exclusivo, los conteos de PGlite y el estado ante un error de red.

### Circuito comercial en Chrome

- Tres comprobaciones con PGlite y datos ficticios en pantalla móvil. Ventas crea la oportunidad a partir del padrón y marca la reunión realizada. Administración autoriza la propuesta y Ventas obtiene la opción de imprimirla. El cierre conserva la propuesta autorizada asociada al contrato grupal y muestra el vínculo en los reportes.
- La prueba usa dos sesiones separadas y bloquea solicitudes externas. El cotejo con contratos históricos sigue pendiente.

### Mora y rehabilitación en Caja

Caja muestra si el pasajero está suspendido, el importe de las cuotas vencidas y cuándo corresponde rehabilitarlo. Si falta cobertura de feriados, muestra ese estado en la ficha.

En Chrome con datos ficticios, el registro de un cobro deja la suspensión vigente. Imputar el cobro a la cuota vencida habilita la acción de rehabilitar. Caja ingresa el motivo y confirma. La salida del estado de mora se verifica al recargar. El turno de Caja pasó 4/4 comprobaciones.

### Seguimiento presencial de mora en Atención

En Chrome, la cuenta de Atención encontró al pasajero ficticio suspendido, consultó la cuota vencida y agregó una nota de la conversación presencial. Al recargar quedaron accesibles la nota anterior y la nueva con su autor y la indicación de atención presencial. Desde la misma ficha se abrió la chequera con acceso de consulta. La comprobación usó PGlite en memoria.

### Saldo vencido en la chequera de Atención

La chequera muestra el saldo de cuotas vencidas y, cuando corresponde, la suspensión, la fecha prevista, la falta de una regla o de cobertura de feriados, o la rehabilitación pendiente. Se verificó en Chrome con el mismo pasajero ficticio suspendido y luego con deuda vencida sin regla aplicable. La prueba conservó el importe y siguió pasando el recorrido de notas presenciales.

### Aviso de suspensión para la familia

Mi viaje explica que para volver a estar habilitado hay que regularizar las cuotas vencidas y pedir la rehabilitación a Caja. La prueba en Chrome siguió el aviso desde la suspensión hasta su retiro después de la rehabilitación. También comprobó el saldo vencido y que el botón del aviso lleva el foco al plan de pago. Portal en Chrome 16/16 con datos ficticios.

### Saldo de apertura y arqueo por moneda

Caja muestra el efectivo inicial y esperado por moneda durante el turno. El historial recupera el saldo inicial guardado y lo muestra junto con el esperado, el contado y la diferencia. La prueba en Chrome verificó que una moneda incorporada durante el turno abre en cero y que el historial conserva la apertura de ARS 1.000,00, un efectivo esperado de ARS 1.070,00 y un faltante de ARS 1,00. Pasaron las cuatro comprobaciones de Caja en Chrome y la prueba de conciliación en PGlite.

### Referencia de los egresos de Caja

Caja permite anotar una referencia o número de comprobante al registrar un egreso. El turno abierto y su cierre muestran el concepto, importe, referencia, operador y fecha. La migración 0049 agrega el campo con valor vacío para los egresos anteriores. Se aplicó únicamente en PGlite. En Chrome, el egreso ficticio de combustible conservó su referencia y operador en el cierre, y las cuatro comprobaciones de Caja pasaron.

### Anulaciones de Caja en Chrome

Se verificaron dos correcciones con el perfil Caja. Durante el turno abierto, el cobro queda marcado como anulado y su importe se resta del efectivo esperado. Después del cierre, el formulario exige confirmar que fue un error de registro sin devolución. El historial muestra el motivo y el operador, conserva el arqueo original y no cambia el efectivo del turno siguiente. Pasaron las seis comprobaciones en Chrome con datos ficticios.

### Motivo de anulación en la ficha de Caja

El detalle de un cobro anulado muestra el motivo registrado y el operador que lo anuló. La consulta usa el historial del pasajero en Caja. En Chrome se verificó el motivo, el operador y que el movimiento anulado ya no presenta la acción de anular. Pasaron las seis comprobaciones de Caja con datos ficticios.

### Comprobantes de transferencias en el portal y Caja

En Chrome, el tutor adjuntó un PDF ficticio. Caja intentó conciliar con una diferencia de un centavo, recibió el rechazo y volvió a intentar con el importe correcto. Después vinculó el comprobante al cobro conciliado y el portal mostró la aprobación con el mismo saldo previo. El panel deja de ofrecer la conciliación para un cobro anulado sin conciliación. Portal en Chrome 17/17 con PGlite y archivos en memoria.

### Comprobante de cobro con referencias largas

El PDF distribuye el concepto, la referencia y los datos del pago según su longitud. Conserva el identificador del movimiento y amplía la página cuando hace falta espacio. El comprobante descargado por Caja muestra el motivo interno de una anulación. Se comprobó que la versión del portal conserva el estado anulado y omite el motivo interno.

Se renderizó un comprobante ficticio con descripción y referencia de longitud máxima y se revisó que sus bloques no se superpusieran. Pasaron las 33 pruebas de Caja, Atención y el portal. La serie operativa definitiva sigue pendiente de confirmación.

### Búsqueda de cobros por el código del comprobante

El identificador del movimiento del PDF permite buscar el cobro en Turismo o abrir la ficha correspondiente en Caja estudiantil. Los dos historiales muestran el mismo código. En Turismo, la búsqueda incluye cobros anónimos sin referencia y el resumen respeta el filtro. Las seis comprobaciones de Caja en Chrome y la prueba de conciliación en PGlite pasaron con datos ficticios.

### Baja autorizada y devolución en Chrome

Con tres sesiones independientes se verificó la solicitud presencial en Atención, la decisión del dueño y su liquidación aprobada en Administración, y la devolución registrada por Caja. La devolución de ARS 50 se registró una sola vez, quedó en la cuenta y conservó su comprobante en el arqueo. El turno cerró con diferencia cero en PGlite. Los importes y la cláusula usados fueron ficticios.

### Seguimiento de una devolución desde Atención

El historial de baja muestra el importe devuelto que registró Caja, junto con la referencia, la fecha y el operador. Si la liquidación no prevé una devolución, el historial lo indica. Chrome verificó el paso de devolución pendiente a registrada y la consulta desde la sesión de Atención. Pasaron también las 19 pruebas de Atención en PGlite.

### Refinanciación autorizada en Chrome

Atención registró el pedido y consultó el resultado. Administración registró la autorización del dueño y aplicó un plan ficticio de seis cuotas. La revisión aplicada queda abierta para acceder a la chequera vigente. En la prueba, el cobro previo se conservó una sola vez, el saldo coincidió con la propuesta y la chequera anterior quedó accesible. Pasaron el recorrido de Chrome y la prueba de refinanciación en PGlite.

### Cambio de saldo después de autorizar una refinanciación

Si el saldo cambió, aplicar la autorización anterior muestra el conflicto, actualiza los importes y deja disponible la revisión para volver a consultar al dueño. En Chrome se registró un cobro ficticio entre autorización y aplicación. La autorización anterior quedó reemplazada, el saldo de la nueva propuesta se redujo por el importe recibido y ambos cobros se conservaron en la cuenta.

### Liberados por contrato en Chrome

El panel explica cuándo puede confirmarse el cálculo de liberados y qué falta si el control aún no está habilitado. Chrome verificó una regla ficticia antes y después de la fecha de control. Administración confirmó y asignó un cupo, y Atención lo consultó desde la ficha sin permisos de edición. La asignación conservó los cobros existentes. El efecto económico definitivo sigue sujeto a la regla que confirme la empresa.

### Historial del cálculo de liberados

El panel distingue la proyección actual del cálculo guardado al confirmar los cupos. En Chrome se reprogramó una salida ficticia después de la confirmación y asignación. La proyección mostró la nueva fecha de control, mientras que el cálculo confirmado conservó la fecha original y el cupo asignado. Pasaron el recorrido en Chrome y la prueba de confirmación en PGlite.

### Ejecución local consolidada

El comando `npm run test:e2e` ejecuta las suites de navegador y admite nombres para repetir un circuito. En esta revisión pasaron los 337 tests de `npm run check` y las 21 suites de Chrome. La demo actual se inició en el puerto 3111 con PGlite, acceso local y el escenario de mora. Los comandos y dependencias de prueba quedaron en [Núcleo estudiantil](NUCLEO-ESTUDIANTIL.md).

### Motivos en el control previo a la salida

El servidor deriva el estado y sus motivos de las mismas condiciones. Operaciones distingue cuándo debe revisar la ficha médica o la documentación, consultar la cuenta con Administración o derivar un bloqueo a Caja. Chrome verificó un pasajero pendiente de revisión médica y otro suspendido por mora con el perfil operativo. Pasaron las tres comprobaciones de Operaciones y los 14 tests de organización académica y mora.

### Filtros de documentación para Operaciones

Desde el control de salida se puede filtrar por fichas médicas para revisar o por estado general de documentación incompleto. El servidor aplica el filtro junto con la búsqueda antes de paginar. En Chrome se verificó que el filtro deja de incluir a una pasajera cuando su ficha médica pasa a cargada y conserva los casos pendientes. Pasaron las tres comprobaciones de Operaciones y los 13 tests de organización académica.

### Fechas de salida para la familia

Mi viaje muestra las fechas de la salida asignada. Si la fecha de regreso de esa salida está vacía, queda a confirmar. Cuando la salida está inactiva, el portal indica que la familia debe consultar con la agencia. En Chrome se verificaron la fecha incompleta, la reprogramación y el aviso de inactividad con datos ficticios. Pasaron las 18 comprobaciones de navegador y los 13 tests del portal.

### Itinerario después de reprogramar una salida

Operaciones ve cuántas actividades del itinerario vigente quedaron fuera de las nuevas fechas. El aviso usa la misma regla con la que el servidor valida el guardado. En Chrome se verificó que la revisión incompatible se conserva, el guardado exige corregir la fecha y el aviso desaparece al guardar la revisión corregida. Pasaron las tres comprobaciones de Operaciones y los 13 tests de organización académica.

### Estado de logística en el calendario de salidas

La agenda muestra si cada salida tiene ficha de logística y si su itinerario requiere revisar las fechas. La consulta lee la última revisión de los contingentes de la página y conserva el alcance de los permisos. En Chrome, una salida ficticia pasó por los estados Sin ficha, Revisar fechas y Ficha cargada. Pasaron las tres comprobaciones de Operaciones y los 13 tests de organización académica.

### Contraste de históricos con observaciones

El contraste de solo lectura ahora señala en cada cuenta si hay observaciones en sus filas de origen, incluso cuando el total y lo cobrado coinciden con el sistema. Se verificó con un XLSX ficticio que vinculaba un pago a una cuota inexistente y con las tres pruebas del contraste en PGlite. El informe conserva la ubicación de la observación por hoja y fila. La conciliación oficial sigue pendiente del archivo histórico.

### Contraste de cronogramas históricos

El diagnóstico compara por separado los totales de la cuenta y los números, importes y primeros vencimientos de las cuotas confirmadas. Identifica cuotas faltantes en el archivo o en la base y señala la fila de las cuotas distintas. Si las cuotas de origen tienen observaciones, indica que requieren revisión. Las tres pruebas locales pasaron, incluido un caso con totales iguales y un vencimiento distinto por un día.

### Contraste histórico de cobros individuales

El diagnóstico coteja los cobros confirmados por fecha, importe y medio en la moneda de la cuenta. Señala los cobros sin coincidencia en la base o en el Excel y conserva la cantidad cuando hay movimientos equivalentes. La prueba local detectó que un cobro figuraba como transferencia en el Excel y como efectivo en la base, aunque coincidían los importes totales. Pasaron las tres pruebas de históricos en PGlite.

### Contraste histórico de imputaciones

Cuando el Excel indica una cuota para un cobro, el contraste verifica el número y el importe aplicado en la chequera vigente. Si no se declara una cuota, compara el cobro por fecha, importe y medio. Las tres pruebas de históricos pasaron, incluido un caso en que coinciden el cobro, las cuotas y los totales, pero la imputación apunta a una cuota distinta. El informe identifica la fila del Excel y la imputación que figura en la base local.

### Salida asignada en la ficha de Atención

Datos y tutor muestra la salida asignada, su vigencia y las fechas del contingente. Indica si todavía no se asignó salida o si falta confirmar una fecha. En Chrome se comprobó la consulta desde Atención tras dejar inactiva una salida ficticia y retirar su fecha de regreso. También pasaron los 19 tests de Atención.

### Búsqueda del pasajero desde los datos del tutor

Atención encuentra pasajeros por nombre, apellido, DNI o CUIL del responsable vinculado. Los documentos admiten el formato con separadores. También se incorporaron el contrato individual y el número de cliente a la búsqueda. En Chrome se comprobó que el CUIL ficticio con guiones devuelve los tres pasajeros vinculados sin duplicarlos. Pasaron los 19 tests de Atención.

### Búsqueda en Caja por tutor y contrato individual

Caja admite el CUIL o DNI con separadores y el nombre del tutor en ambos órdenes. El contrato individual y el número de cliente permiten acotar la búsqueda. Con datos ficticios, Chrome encontró los tres pasajeros de una familia por CUIL y abrió solo a la pasajera del contrato 66727-01. Pasaron las seis comprobaciones de Caja y la prueba de conciliación.

### Cuotas pendientes visibles antes del cobro en Caja

La ficha de Caja muestra los vencimientos, el segundo importe pactado, el saldo y el estado de las cuotas pendientes antes de registrar un cobro. En Chrome se comprobó que una cuota vencida muestra el saldo y el segundo importe por separado, y desaparece de pendientes al imputar el pago completo. Pasaron las seis comprobaciones de Caja y la prueba de conciliación con datos ficticios.

### Imputación desde las cuotas pendientes

Cuando hay un cobro disponible para imputar, Caja puede elegir la cuota directamente en la tabla de pendientes. La acción selecciona la cuota, propone el menor importe entre su saldo y el cobro disponible y enfoca el campo para revisarlo. El movimiento se confirma al guardar. En Chrome se verificaron el importe propuesto, el foco y el saldo de la cuota antes y después de confirmar. Pasaron las seis comprobaciones de Caja.

### Imputación parcial en Caja

Caja muestra el total de cobros sin imputar y el importe disponible por movimiento. La ficha explica que ese dinero ya está descontado del saldo general. En Chrome, imputar una parte dejó visible el remanente de ARS 48.000 y mantuvo suspendido al pasajero ficticio. La imputación del resto habilitó la rehabilitación. Pasaron las seis comprobaciones de Caja.

### Cuotas asociadas a cada cobro en Caja

El historial de Caja muestra a qué cuotas se imputó cada cobro, cuánto se aplicó y a qué versión de la chequera pertenece la cuota. Los cobros anulados conservan sus imputaciones como antecedente. En Chrome se verificó que dos imputaciones de un mismo cobro a una misma cuota se muestran sumadas. Pasaron las seis comprobaciones de Caja y las pruebas de conciliación y refinanciación.

### Revisión integral de accesos, numeración y precios pactados

La revisión detectó versiones distintas de los módulos de Operaciones y del portal en los accesos directos del panel. Se sincronizaron las entradas y se repitieron los 75 casos del panel en Chrome. También se comprobó que dos sesiones HTTP puedan aprobar fichas distintas del mismo contrato y generar correlativos distintos, y que cambiar el precio vigente de una financiación conserve el importe pactado en el contrato firmado.

Resultados locales con datos ficticios: 338 tests de Node y 21 suites de navegador aprobadas. Quedan registradas las decisiones de la empresa sobre los roles internos, las reglas comerciales y la conciliación histórica.

### Alertas de refinanciación en el tablero

El inicio estudiantil cuenta las solicitudes por decidir y las autorizadas que aún deben aplicarse. Cada alerta abre su listado filtrado. Chrome verificó el cambio de los contadores desde la solicitud hasta la aplicación, incluido el reemplazo de una autorización después de un cobro ficticio. También pasó la prueba del tablero y conciliación de Caja.

### Acceso directo a transferencias desde el tablero

Inicio estudiantil muestra cuántos comprobantes de transferencia esperan revisión. La alerta abre Comprobantes recibidos en Caja, y el indicador de transferencias abre Conciliación. Chrome verificó ambos accesos y que un comprobante ficticio deja de contarse como pendiente al aprobarlo. Pasaron las 18 comprobaciones del portal.

### Actividad administrativa reciente

El tablero incorpora los eventos de bajas, refinanciaciones y rehabilitaciones por Caja y enlaza al expediente o cuenta correspondiente. La consulta usa los eventos guardados por cada operación. En Chrome se verificaron los enlaces de una baja ejecutada y una refinanciación aplicada. Pasó también la prueba de conciliación y tablero en PGlite.

### Listados de pasajeros pendientes desde el tablero

Los indicadores de documentación general pendiente y pasajeros sin plan confirmado abren el listado de Atención con el filtro correspondiente. Los filtros se aplican a pasajeros activos y se combinan con la búsqueda por tutor antes de paginar. Chrome verificó la búsqueda por CUIL y que solo queden los casos pendientes del tipo seleccionado. Pasaron los 21 tests de Atención y Caja.

### Regreso al listado de Atención

Al abrir un pasajero o una inscripción desde la lista, el enlace de regreso conserva la búsqueda, el filtro y la página. Se verificó en Chrome que una búsqueda ficticia por CUIL con filtro de documentación se mantiene al abrir un pasajero, consultar la chequera y volver.

### Datos de ejemplo fuera del panel operativo

Se retiraron los generadores en desuso de pasajeros, contratos y saldos ficticios del código del panel. La demo local sigue usando su semilla explícita en PGlite. Ante un error de lectura, el panel indica que conserva la última consulta de la sesión. Pasaron los 338 tests de Node y los 75 casos de Chrome del panel administrativo.

### Cobros de paquetes del catálogo en Caja

El selector de Turismo identifica cada paquete por título, destino y fecha de salida cuando está disponible. En Chrome se registraron una seña por Mercado Pago y un pago total por QR para un paquete ficticio del catálogo. Cada registro conservó el paquete, el tipo de cobro y su medio. El arqueo mantuvo separados esos ingresos del efectivo. Pasaron las seis comprobaciones de Caja en Chrome y la prueba de conciliación.

### Historial de Turismo por medio de pago y moneda

Caja puede filtrar el historial de Turismo por medio y moneda recibida. El filtro se aplica a los movimientos y al resumen antes de paginar. En Chrome se comprobó que el filtro de QR en pesos devuelve el pago total ficticio y su importe, y que efectivo en dólares recupera la seña correspondiente. Pasaron las pruebas de Caja y conciliación.

### Clientes con cobros registrados en Turismo

El historial de Turismo incluye una lista de nombres anotados en cobros confirmados. Elegir un nombre filtra sus movimientos y quitar el filtro vuelve a incluir cobros sin identificar. Los nombres se agrupan por texto para la consulta. En Chrome se verificó que al elegir un cliente aparecen su seña y pago total ficticios. Pasaron las pruebas de Caja y conciliación.

### Cobranzas de Turismo por paquete

El historial muestra por paquete y moneda recibida cuántos cobros se confirmaron y cuánto se recibió en señas y pagos totales. Los filtros se aplican a todo el período consultado, también cuando el historial tiene varias páginas. En Chrome se comprobó el resumen de una seña y un pago total ficticios del mismo paquete. Pasaron las pruebas de Caja y conciliación.

### Demo actualizada en un puerto libre

Se inició la rama actual en una demo nueva con PGlite, acceso local y el escenario de mora. Se verificaron la portada, el panel, el tablero y el resumen de cobranzas de Turismo. Si se intenta reutilizar un puerto ocupado, el arranque ahora indica cómo elegir uno libre sin cerrar la otra demo. Pasaron también los dos tests de acceso local.

### Equivalente en pesos antes de cobrar

Caja muestra el equivalente en pesos en las cobranzas estudiantiles y de Turismo cuando se registra una moneda extranjera. El cálculo redondea a centavos con la misma regla del servidor. Si cambia la cotización, se requiere confirmarla de nuevo. En Chrome se verificó una seña ficticia en dólares y que editar la cotización cambia el equivalente y desmarca la confirmación. Pasaron Caja y conciliación.

### Precio de catálogo al seleccionar un paquete en Caja

Al seleccionar un paquete, Caja muestra el precio publicado desde por persona y su moneda como referencia. El cajero carga el importe que recibió. Chrome verificó que una seña ficticia puede cargarse por un importe inferior al precio mostrado y que el campo de cobro comienza vacío. Pasaron las pruebas de Caja y conciliación.

### Aprobaciones concurrentes sobre PostgreSQL

Dos operadores que aprobaban fichas distintas del mismo contrato podían provocar
un interbloqueo (`40P01`). El servidor y la migración 0050 coordinan las
validaciones y las ediciones del plan con `FOR NO KEY UPDATE`, compatible con
las referencias de nuevos pasajeros. Las 20 pruebas de Atención pasaron en
PostgreSQL local, incluidas las dos aprobaciones simultáneas con correlativos
distintos y la aprobación única de una misma ficha.

### Verificación integral en Chrome después de la migración 0050

En la rama local con la corrección de concurrencia se verificaron las 21 suites
de navegador con datos ficticios. El recorrido inicial pasó 20 suites; la
exportación del panel requería indicar la copia local de XLSX. Al repetir
`admin-workspace` con `E2E_XLSX_PATH` configurado, pasaron sus 75 casos,
incluida la descarga y la comprobación de las columnas del Excel.
La demo del circuito completo arranca con
`npm run dev -- --libre --nucleo --mora`.

### Comparación con la portada publicada en Hostinger

En Chrome, la portada de Hostinger y la demo respondieron 200. A 1440 × 900
y 390 × 844 coincidieron la geometría medida del titular y de la imagen
principal, sus tipografías, colores y la ruta de la foto. En escritorio
también coincidió la geometría del menú. Las capturas fueron visualmente
equivalentes, con diferencias de píxeles en la imagen y controles dinámicos.
En el HTML inicial solo cambiaron los parámetros de versión de archivos.
La comprobación cubre la primera pantalla pública, sin sesión administrativa.

### Trazabilidad visible en el historial de Caja

El cierre muestra quién abrió la caja y cuándo. Cada devolución muestra la
fecha y hora junto al operador, importe, medio y referencia, usando los datos
ya guardados en el arqueo. Las suites de Bajas y Caja pasaron en Chrome.

### Continuidad del calendario de mora

Una cuota que vence al final de un calendario puede completar sus días
hábiles con el siguiente calendario vigente. Conserva el plazo de la regla
original y aplica los feriados del tramo siguiente. Si queda algún día sin
cobertura durante el conteo, el sistema informa calendario incompleto.
Se verificaron el corte de diciembre a enero con feriado y la ausencia de
suspensión ante un hueco en el calendario, con datos ficticios.

La verificación completa posterior a los cambios de Caja y calendario pasó
339 pruebas. La demo con `--libre --nucleo --mora` inició en el puerto 52671.

### Confirmación de cobro de Turismo ante un fallo de lectura

Cuando el servidor confirma un cobro, Caja muestra la confirmación y limpia el
formulario antes de consultar el historial. Si falla esa lectura, el mensaje
aparece en el historial y el cobro confirmado no queda precargado para volver
a enviarlo. Chrome simuló un fallo de lectura después de una seña y comprobó
que se guardó una sola vez. Pasó la suite de Caja.

En Caja Estudiantil, un fallo al volver a consultar la cuenta después del
cobro mantiene disponible el comprobante, limpia el importe y bloquea el
reenvío del formulario hasta actualizar la cuenta. La prueba de Chrome
descargó el PDF durante el fallo y recuperó el historial con un único cobro.

### Identificación de un cobro estudiantil

En los cobros del pasajero, Caja muestra la referencia registrada, el
operador y la hora de registro en el detalle del movimiento. En Chrome se
verificó que el identificador visible corresponde al comprobante descargado
y que la referencia y el operador persisten después de recuperar la cuenta.

### Documentación pendiente en el control de salida

El filtro de Operaciones incluye pasajeros con requisitos del contrato sin
aprobar, aunque el estado general de documentación figure completo. Se aplica
antes de paginar. La fila muestra los pendientes documentales junto a un
bloqueo financiero si coinciden. Chrome verificó un pasajero ficticio
suspendido por mora al que también le faltaba la autorización del contrato.
Pasaron las tres comprobaciones de Operaciones.

El filtro y el motivo de revisión usan la misma condición de la base.
Al aprobar la autorización ficticia, el pasajero dejó de aparecer con
el filtro documental activo. Las tres comprobaciones de Operaciones
volvieron a pasar.

### Restauración de una copia local ficticia

La prueba `scripts/restauracion-local.test.js` genera una copia en memoria y
la restaura en otra instancia de PGlite. Comprueba que la chequera conserve
sus cuotas e imputaciones, que el arqueo mantenga la diferencia original y que
se pueda volver a descargar el comprobante del cobro vinculado al turno.
El alcance es la base local. El procedimiento de recuperación de la base
productiva y de su almacenamiento de archivos queda pendiente de validación.

La misma prueba comprobó que tras restaurar se conservan el operador de
apertura y cierre, la sesión del tutor y el alcance de sus vínculos. Un
pasajero sin vínculo devuelve 404 y una invitación ya usada sigue devolviendo
401. Se usaron exclusivamente identidades ficticias.

### Regresión posterior a la prueba de restauración

Sobre el commit local `c6c6325` pasaron 340 pruebas de Node y las 21 suites
de Chrome en ejecuciones completas, con la biblioteca local de Excel
configurada. Se inició una demo de esa revisión con acceso directo y el
escenario de mora en el puerto 53191.

### Trazabilidad de cobros en Turismo

El historial muestra el operador y la hora de registro. Cuando hay una
anulación, incluye el motivo y quién la realizó. En Chrome se encontró por
referencia una seña ficticia en dólares registrada sin identificar al cliente
y se comprobó que su comprobante correspondía al mismo movimiento.
Pasó la suite de Caja.

### Consulta de reglas de mora en Operaciones

El control de salida lee una sola vez las reglas de mora de cada contrato
por consulta. Mantiene el cálculo de cuotas y bloqueos por pasajero. La
prueba local verificó dos pasajeros del mismo contrato, una sola lectura
de reglas y la conservación del bloqueo por mora.

La chequera y la imputación hacen el cálculo de importes y saldos con
enteros en centavos. Los resultados de la API conservan su formato.
Pasaron 16 pruebas específicas de cuentas, mora, refinanciación y restauración.

### Ingresos por unidad dentro de la Caja única

El turno y su cierre muestran un desglose de ingresos por Estudiantil y
Turismo tradicional, medio de pago y moneda. El conteo físico conserva los
totales del turno. Los nuevos cierres congelan el desglose; los anteriores
siguen mostrando sus totales originales. Chrome verificó un cobro
estudiantil en pesos y una seña de Turismo en dólares en el mismo arqueo.
Pasaron Caja y Bajas en Chrome, y las pruebas de conciliación y restauración.

El informe por período suma el mismo desglose de unidad, medio y moneda
sobre todos los cierres filtrados. Los importes de cierres anteriores
aparecen como «Cierre sin desglose» y siguen sumando al total. La prueba
local contrastó 22 cierres en dos páginas, incluido un cierre anterior.
Caja y Bajas pasaron en Chrome.

Inicio estudiantil enlaza directamente al informe de cierres de Caja.
Al abrir el enlace se despliegan el filtro y los resultados. En Chrome se
verificó el acceso desde el tablero y el estado de un período sin cierres.
La suite del administrador pasó sus 76 comprobaciones.

### Enlaces entre Caja y la ficha de Atención

Administración puede abrir desde Caja la pestaña «Chequera y pagos» de la
ficha de Atención y volver a la cobranza del mismo pasajero. El perfil Caja
conserva su acceso operativo. Chrome verificó la ida y vuelta con el mismo
identificador y que el enlace a Atención no aparece para el cajero.

### Comprobante de una cobranza en moneda extranjera

El PDF identifica el importe principal en pesos como «Equivalente en pesos»
cuando se recibió otra moneda. Se renderizó un ejemplo ficticio y se verificó
el texto extraído: USD 10,00 recibidos, cotización ARS 1.000,500001 por unidad,
equivalente ARS 10.005,00 y referencia del movimiento.

La ejecución completa de `npm run check` posterior a los cambios de Caja
pasó 340 pruebas. La demo actualizada con el núcleo y el caso de mora
está disponible en el puerto 54363.

### Visibilidad de Caja en Configuración

Estado del sistema incluye los recuentos de movimientos de cobro y cierres
guardados. Configuración identifica la descarga existente como exportación
operativa a Excel y explica qué hace falta para recuperar el sistema.
Pasaron la matriz de permisos y las 76 comprobaciones del panel en Chrome.

### Documentación en la ficha de Atención

La ficha del pasajero incorpora la pestaña «Documentación». Atención
consulta los requisitos y su estado, mientras que Administración puede
ver y gestionar allí los mismos archivos privados de la ficha existente.
Chrome verificó un requisito faltante con el perfil Atención, la
denegación del acceso a archivos para ese perfil y la vista del mismo
archivo desde Administración. Pasaron Atención y las 12 comprobaciones
de Documentos.

### Contrato e inscripción desde la ficha de Atención

La ficha reúne el número de cliente, el contrato individual, el enlace al
contrato grupal y hasta 20 fichas de adhesión vinculadas por la inscripción.
Muestra el canal y estado de cada ficha y permite volver a la revisión
original. En Chrome se verificó el recorrido de ida y vuelta desde un alta
presencial aprobada. Pasaron Alta presencial e Inscripción por contrato.

### Ficha médica desde Atención

Administración puede abrir la ficha médica guardada y su PDF desde la
ficha del pasajero en Atención. El perfil Atención solo ve el estado.
Las pruebas de Chrome comprobaron que el formulario y el PDF apuntan
al mismo pasajero y que Atención recibe 403 al solicitar los datos de
salud. Pasaron ambas suites con expedientes ficticios.

### Acceso a Mi viaje desde la ficha de Atención

La ficha ofrece al administrador la gestión de invitaciones y revocaciones
del portal para los destinatarios vinculados. Reutiliza las verificaciones
existentes. En Chrome se generó un enlace ficticio desde esta pestaña y se
comprobó que el perfil Atención no la ve. Pasaron las 19 comprobaciones de
Mi viaje y la suite de Atención.

### Desde el listado administrativo hasta Atención

La ficha que se abre desde Pasajeros ofrece al administrador un enlace
a Atención con el identificador del mismo registro. En Chrome se siguió
el enlace y se comprobó que Documentación muestra el archivo previamente
cargado. Pasaron las 12 comprobaciones de Documentos.

### Regresión de la ficha integral

Pasaron 340 pruebas de Node y las 21 suites de Chrome con los cambios de
Contrato e inscripción, Documentación, Ficha médica y Acceso a Mi viaje.
La demo actualizada con datos ficticios y acceso directo está en el puerto
54914. La ficha anterior sigue disponible para editar datos administrativos.

### Cobranza operativa desde la ficha administrativa

«Registrar pago en Caja» abre el flujo de Caja con el mismo pasajero
seleccionado. Chrome verificó que una aprobación del flujo anterior
sin cuenta confirmada no habilita el cobro desde ese botón. La ruta
histórica de Pagos sigue disponible. Pasaron la suite de Caja y las
76 comprobaciones del panel.

En Caja Estudiantil, Chrome simuló que el servidor guardaba el cobro y la
respuesta se perdía. El formulario conservó importe y referencia y el
reintento del mismo envío recuperó el comprobante. La base conservó un solo
movimiento. La pantalla anterior de Pagos todavía tiene un formulario de
registro manual. Queda pendiente acordar el tratamiento de movimientos
históricos antes de retirar ese acceso.

Mientras Caja Estudiantil espera la confirmación, el formulario bloquea
importe, referencia y los demás campos. Si se pierde la respuesta,
reactiva los campos con los datos originales y conserva el identificador
del envío. Chrome mantuvo una respuesta en espera, comprobó los controles
bloqueados y recuperó un solo cobro al reintentar.

### Imputaciones en la conciliación histórica

El contraste advierte cuando un cobro figura sin cuota asociada en el Excel
y tiene una imputación en la base de prueba, aunque el saldo total coincida.
Una celda vacía se interpreta como cobro sin imputar en el formato actual.
El informe señala la fila y las cuotas encontradas. Pasaron las tres pruebas
de conciliación con datos ficticios.

Se probó el comando de previsualización con un XLSX ficticio real que tenía
importes numéricos con símbolo monetario y separadores, y fechas de Excel.
La lectura usa el valor de la celda y normaliza las fechas. El ejemplo
concilió un total de 1.000,01, un cobro de 500,01 y un saldo de 500,00.
Los identificadores que requieran ceros iniciales deben venir como texto.
Pasaron las cuatro pruebas de previsualización y contraste.

La simulación histórica permite generar una plantilla XLSX sin sobrescribir
una existente. La plantilla contiene instrucciones y las cuatro hojas con
sus encabezados. Se comprobó que la herramienta vuelve a leer el archivo
generado y reconoce todas las hojas.

El contraste histórico suma cuentas conciliadas, cuentas a revisar y filas
sin cuenta comparable. Una cuenta solo se cuenta como conciliada si coinciden
totales, cronograma, cobros e imputaciones y no tiene observaciones de origen.
Las cuatro pruebas locales pasaron, incluido el caso de un total coincidente
con una imputación distinta.

### Control de salida con varias páginas

Con 65 pasajeros ficticios, el filtro de documentación devolvió los 44 que
tenían requisitos pendientes, en páginas de 20, 20 y 4 sin repetidos. El
perfil Operaciones recibió el estado documental sin importes. Pasaron las
14 pruebas de organización académica y control de salida.

En Mi viaje se verificó que una cuota ficticia recién vencida muestra la
fecha de suspensión prevista mientras transcurre el plazo de gracia. El
portal mantiene el aviso como una cuota vencida hasta que se cumple la
regla de mora. Pasaron las 19 comprobaciones del portal.

### Vencimientos frente a la fecha límite del contrato

La cuenta grupal y la revisión de una adhesión avisan cuando un plan activo
tiene vencimientos posteriores a la fecha límite de pago del contrato. Se
considera el segundo vencimiento cuando está pactado. El aviso es informativo
y muestra ambas fechas para revisarlas con la familia. En Chrome se verificó
en un alta presencial ficticia antes de aprobar.

### Cuentas y perfiles en Configuración

El administrador puede consultar qué cuentas están habilitadas y el perfil
configurado para cada una. La respuesta contiene usuario, perfil y estado.
La matriz verificó los seis perfiles vigentes y el acceso exclusivo de
Administración. Chrome comprobó una cuenta habilitada y otra deshabilitada.
Pasaron sus 76 comprobaciones.

### Búsqueda de transferencias en Caja

Conciliación permite buscar por cuenta receptora, referencia bancaria,
referencia de cobro, pasajero o paquete. Busca sobre los registros antes de
aplicar el límite de resultados y conserva el filtro tras guardar una
conciliación. Se verificó una transferencia ficticia conciliada en Chrome
y la búsqueda de una transferencia anulada en la prueba de Caja.

Caja muestra los totales conciliados por cuenta receptora y moneda para
toda la búsqueda. El resumen incluye transferencias confirmadas y
conciliadas, con el importe en centavos. La prueba de Caja verificó la
exclusión de una anulación y Chrome comprobó una acreditación ficticia
filtrada por referencia. Pasaron Caja y las 19 comprobaciones del portal.

El resumen de conciliación también filtra por fecha de acreditación del
extracto. El rango incluye ambos extremos. La prueba verifica un cobro con
fecha de acreditación posterior al cobro, la inclusión del día exacto y el
rechazo de fechas invertidas. Chrome comprobó la búsqueda combinada por
referencia y fecha. Pasaron Caja y las 19 comprobaciones del portal.

La verificación completa de Node después de incorporar el rango de
acreditación pasó 342 pruebas. La demo local del núcleo estudiantil y
Caja se actualizó en el puerto 56398 con datos ficticios y acceso directo.

El editor de planes muestra la fecha límite del contrato y actualiza el
aviso mientras Administración carga primeros y segundos vencimientos.
Chrome comprobó que el aviso aparece al cargar un segundo vencimiento
posterior y desaparece al retirarlo. Pasaron las diez comprobaciones de
Cuentas, incluida la conservación de los planes ya confirmados.

### Observación en el cierre de Caja

El cajero puede anotar una explicación al cerrar. La observación queda
guardada en el arqueo histórico junto con el conteo y su diferencia. Se
verificó que el mismo cierre puede reintentarse, que cambiar la nota
después del cierre devuelve conflicto y que el historial la muestra.
Pasaron Caja y Bajas en Chrome, junto con conciliación y restauración.

### Verificación de la demo actualizada

`npm run check` pasó las 342 pruebas después de incorporar el aviso de
vencimiento y la observación de cierre. El panel de la demo local con
ambos cambios respondió HTTP 200 en `/admin/`. La demo arrancó con
`PORT=0 npm run dev -- --libre --nucleo --mora` y datos ficticios.
Chrome completó las 21 suites de extremo a extremo sobre datos ficticios,
incluidos adhesión, Caja, Atención, documentos, ficha médica y Mi viaje.

### Autorizaciones del dueño

Las pruebas HTTP verificaron que una refinanciación pendiente conserva la
cuenta y que la baja requiere aprobar y ejecutar la revisión vigente. El
registro de la decisión identifica al dueño consultado y al usuario que la
cargó. Pasaron las 20 pruebas de Atención y la prueba de refinanciación.
Operaciones distingue salidas activas e inactivas para la elegibilidad de
viaje. El cierre de adhesiones y la inactividad operativa tienen efectos
distintos de la cancelación grupal. Queda pendiente definir el tratamiento
de adhesiones, deudas y devoluciones de un viaje cancelado.

El control de salida explica sus tres estados y señala a Caja como
responsable de la rehabilitación por mora. Pasaron las tres comprobaciones
de Operaciones en Chrome con datos y archivos ficticios.

Caja de Turismo completa la fecha local del cobro en formato ISO, con la
zona de Córdoba. La suite de Caja en Chrome comprobó ese valor y pasó sus
seis recorridos con datos ficticios.
La prueba de Turismo también simula una respuesta perdida después de
registrar un pago total. El formulario conserva el paquete y el importe,
y el reintento deja un único movimiento confirmado en Caja.

El historial de Caja permite reintentar la consulta de la misma página y
período. Chrome simuló un 503 justo después del cierre y comprobó que el
reintento recupera el arqueo y su observación. Pasaron los seis recorridos.

### Revisión de la rama después de los cambios de Caja

`npm run check` volvió a pasar las 342 pruebas sobre `ac517b0`.
La demo del puerto 57651 entregó el módulo de Caja con el reintento de
cierres. Los cobros se verificaron con la suite específica de Chrome.
Para la aceptación general siguen pendientes las decisiones de alcance,
reglas, permisos y datos detalladas en [Decisiones pendientes](DECISIONES-PENDIENTES.md).

PostgreSQL 16 temporal aprobó las 20 pruebas de Atención y el recorrido
HTTP de Caja. Se comprobaron correlativos concurrentes, apertura de turno
único, arqueo y correcciones posteriores con datos ficticios.
El recorrido de Caja también enfrenta un cobro en efectivo y un cierre
simultáneos. Verifica que un cobro confirmado integre el efectivo esperado
y que un cobro rechazado por el cierre no deje movimiento. Pasó en PGlite
y PostgreSQL 16 temporal.

Ante un conflicto al cobrar, el panel consulta el turno actual sin borrar
el formulario. Chrome cerró el turno por HTTP mientras el formulario
estaba abierto y verificó que el monto se conserva y Guardar se deshabilita.
La suite de Caja pasó con datos ficticios.
También se verificó el cierre concurrente con Turismo abierto en otra
pestaña. El paquete y el importe permanecen en el formulario, Guardar
queda deshabilitado y la referencia del borrador no aparece en el libro.

La matriz HTTP comprobó siete acciones de autorización y ejecución de
bajas y refinanciaciones con los seis perfiles locales. Los cinco agentes
reciben 403 y la sesión administradora llega a la validación del pedido.

### Comparación del diseño con la base integrada

Frente a `origin/main` local (`002580b`), las hojas `home.css`, `turismo.css`
y `public-experience.css` coinciden byte a byte. Los HTML de entrada
cambian versiones de recursos. En el panel, las hojas nuevas y modificadas
estilizan los flujos integrados de Atención y otros sectores, el estado de
conexión y el aviso de pagos del portal. Esta comparación se hizo contra
Git. La comparación previa de Chrome con Hostinger cubrió la portada
pública. Falta cotejar el panel autenticado de Hostinger con la demo.

El panel publicado abrió en la pantalla de ingreso en la pestaña de
Hostinger. La comparación de las vistas autenticadas queda pendiente de
una sesión vigente del administrador.

En `5d5ed67` volvieron a pasar las 21 suites de Chrome, incluidos los
conflictos de turno de ambos circuitos de Caja. Pasaron también las cinco
pruebas de previsualización histórica y restauración, con datos ficticios.

La búsqueda de Caja admite «Apellido, Nombre» de pasajeros y tutores.
La prueba HTTP local comprobó la búsqueda por el nombre mostrado y que
una consulta de solo comas no trae pasajeros. Pasó en PGlite y PostgreSQL 16.
Cuando la búsqueda coincide con un tutor secundario, Caja lo muestra en
la fila del pasajero. La búsqueda por contrato conserva el tutor principal.
Ambos casos pasaron en PGlite y PostgreSQL 16 con datos ficticios.
La búsqueda de Caja muestra curso, división y viaje junto al tutor y al
contrato individual. Chrome verificó esos datos en el resultado de Lucía
y aprobó los seis recorridos de Caja.
El formulario de cobro conserva a la vista documento, colegio, curso,
división y contrato del pasajero. El recorrido de Caja en Chrome verificó
los datos después de abrir la ficha desde el buscador.

La previsualización histórica detiene la conciliación si una columna de
importación contiene una fórmula o error de Excel. El aviso identifica
hoja, celda y columna. Pasaron cinco pruebas y se verificó con un XLSX
ficticio que incluía una fórmula con valor guardado en PAGOS!D2.

La conciliación histórica por CLI admite una copia local de PGlite. Un
XLSX y una copia ficticios produjeron el mismo diagnóstico que la demo y
la copia conservó sus bytes. Pasaron las seis pruebas de previsualización
y restauración.

La revisión general de `af73631` aprobó 343 pruebas con `npm run check`.
La demo actualizada se inició en el puerto 59346 y `/admin/` respondió 200.

La pantalla anterior de fichas ya no puede devolver a pendiente una
adhesión aprobada. El servidor bloquea el cambio y conserva la cuenta.
Pasaron 41 pruebas de Atención, el adaptador anterior, colegios y envíos
simultáneos. La consolidación completa de la aprobación anterior sigue
pendiente de validar con las fichas históricas.
Una edición documental de una ficha aprobada conserva su asignación
si ya tiene pasajero vinculado. Pasaron 32 pruebas en PGlite y las 20
de Atención en PostgreSQL 16 temporal.

El detalle de una ficha pendiente de resolución ofrece a Administración
un enlace directo a Atención. Chrome abrió la ficha desde ese enlace y
pasó las 76 comprobaciones de `admin-workspace`. El flujo anterior sigue
presente para las fichas con asignaciones históricas.

Las fichas con un plan configurado se aprueban en Atención. La pantalla
anterior muestra el acceso a Atención al administrador y el servidor
rechaza una aprobación directa desde esa ruta. Se conservó la revisión
histórica para las fichas sin contrato individual generado en Atención.
Pasaron 343 pruebas de Node y las suites de alta presencial y panel en Chrome.

El aviso de suspensión en Mi viaje precisa que la rehabilitación exige
pagar solo las cuotas vencidas, sin recargo, y pedir confirmación en Caja.
Pasaron las suites de portal y seguimiento presencial de mora en Chrome.
Mi viaje usa el saldo vencido calculado por el servidor cuando existe.
Chrome verificó que una cuota ficticia de $40 con segundo importe de
$65 sigue mostrando $40 para rehabilitar. Pasaron Portal, Caja y Atención
mora con datos ficticios.
La suite de Mi viaje coteja por HTTP el saldo vencido y estado de la misma
cuenta en Caja, Atención y Portal, antes del cobro, tras imputarlo y tras
la rehabilitación. Pasaron las 19 comprobaciones con datos ficticios.

Caja permite cargar al formulario el total vencido en pesos para una
cuenta suspendida. El operador revisa el importe y guarda el cobro. Chrome
comprobó que el atajo usa $248.000 del saldo vencido, conserva el proceso
separado de imputación y permite después rehabilitar. Pasaron los seis recorridos.
Con cobros sin imputar, Caja prioriza el aviso para revisar esos cobros y
oculta el atajo de cargar el total vencido. Chrome verificó el cambio al
registrar el cobro y completó los seis recorridos de Caja.

Inicio de Atención enlaza a Seguimiento de mora y menciona los casos
pendientes de rehabilitación. La prueba HTTP del recorrido del portal
comprobó la presencia del pasajero en la cola aun con saldo vencido cero
y su retiro después de rehabilitarlo. Pasaron Portal y Atención mora.

Atención, contratos, planes, refinanciación e Inicio estudiantil incluyen
viajes mixtos, que Caja y Operaciones ya podían consultar. La prueba
reclasificó un viaje ficticio y comprobó que conserva sus pasajeros,
contrato, chequeras e indicadores. Pasaron 52 pruebas locales.
El envío por contrato utiliza el identificador del viaje vinculado al
contrato. Se verificó una adhesión para un viaje mixto con otro viaje del
mismo destino y nivel. Quedó en el viaje del contrato y Atención generó
las 24 cuotas. Pasaron las 21 pruebas de Atención en PostgreSQL 16.

Un viaje inactivo pausa sus enlaces de adhesión. El envío vuelve a
comprobar el estado dentro de la transacción, incluso si el formulario
resolvió el contrato antes del cambio. Pasaron 35 pruebas de adhesión,
Atención y envíos simultáneos con datos ficticios.

Persona, inscripción y ficha se guardan en la misma transacción. Si se
pausa el viaje después de resolver el contexto, la solicitud rechazada
no deja una persona suelta. Pasaron 345 pruebas de Node y las 21 de
Atención en PostgreSQL 16 temporal.
Se simuló un fallo al insertar la ficha después de escribir persona e
inscripción. La base revirtió ambos registros y el reintento válido
creó una sola ficha. Pasaron las diez pruebas de inscripción por enlace.
Chrome comprobó que una familia con la ficha abierta ve el aviso al
desactivar el viaje, conserva sus datos y guarda una sola ficha al
reactivarlo y reintentar. Pasaron Inscripción por contrato y Alta presencial.

Alta presencial ahora se verifica en Chrome hasta el cobro de la ficha
recién aprobada. Dos perfiles completaron la ficha y cobraron $100
ficticios. El comprobante PDF respondió 200, Atención leyó el cobro de la
misma cuenta y el cierre arrojó diferencia cero. Pasaron los tres pasos.
El recorrido de alta presencial también genera un acceso individual para
el tutor ficticio. Se verificó que al elegir al pasajero recién aprobado
puede consultar y descargar el mismo comprobante que Caja. Pasaron los
cuatro pasos en Chrome, con servicios ficticios locales.

### Revisión integral de la demostración

En `26f5449` pasaron las 346 pruebas de Node y las 21 suites de Chrome.
La demo actualizada en el puerto 60971 respondió HTTP 200 en `/admin/`.
La prueba integrada cubre alta presencial, aprobación, Caja, arqueo y
comprobante de Mi viaje para el mismo pasajero ficticio.

El panel muestra el enlace de adhesión como pausado si el viaje está
inactivo, y Mi viaje deja de ofrecerlo hasta que vuelva a estar disponible.
Pasaron 23 pruebas HTTP y las suites de Inscripción por contrato y Portal
en Chrome con datos ficticios.
La prueba de viajes mixtos también comprobó que un pasajero ficticio
asignado a turismo individual no aparece en la búsqueda estudiantil y
sus rutas de Atención y Caja estudiantil responden 404. Pasaron las 22
pruebas conjuntas de Atención y Caja.

### PDF de ficha médica en oficio

Se integraron las dos caras preparadas en la rama de ficha médica. La
plantilla rectificada se usa en la descarga del panel y el portal. El
PDF mide 216 × 330 mm y agrega anexos si los datos no caben en los
campos impresos. Se revisaron el frente y el dorso renderizados de una
muestra ficticia. Se conserva el arte de las fotos, con pequeñas
irregularidades del original en el dorso. Pasaron ocho pruebas de
servidor y siete comprobaciones de la ficha médica en Chrome.
La descarga del panel en Chrome confirmó el tamaño oficio en cada página.
La muestra ficticia habitual salió en exactamente dos páginas y se
revisaron ambas caras renderizadas.
El dorso tacha la opción de medicación que no corresponde, según la
instrucción del impreso. Se revisaron visualmente las respuestas Sí y No
renderizadas y pasaron ocho pruebas de servidor y siete en Chrome.
El PDF completa sexo y domicilio desde la adhesión aprobada vinculada al
mismo pasajero, persona y viaje. El teléfono se usa cuando está guardado
en el pasajero. Se revisó el frente renderizado desde la descarga del
panel y pasaron las siete comprobaciones de Chrome.
Las páginas del anexo médico incluyen nombre, documento y numeración.
Una sección que continúa en otra hoja repite su título. Se revisaron
las páginas del ejemplo extenso y pasaron las ocho pruebas del servidor.

La revisión integral de `0b14a28` pasó 346 pruebas en Node y 21 suites de
Chrome. La demo actualizada en el puerto 62198 respondió HTTP 200 en
`/admin/`. La revisión visual del PDF médico fue digital y se hizo con
datos ficticios en papel oficio de 216 × 330 mm.

### Excel de pasajeros

La exportación agrega el contrato individual y el número de cliente en dos
columnas junto al contrato grupal. Los registros históricos sin numeración
conservan esas celdas vacías. En Chrome se abrió el Excel descargado de un
pasajero ficticio y se verificaron los identificadores y las columnas
operativas. Pasaron 76 comprobaciones del panel y 346 pruebas de Node.
La demo actualizada usa datos ficticios en `http://localhost:63173/admin/`.

El domicilio y los datos complementarios del Excel provienen de la adhesión
aprobada del mismo pasajero, persona y viaje. Cuando existe contrato individual,
se usa su ficha asociada. Los pasajeros históricos sin una ficha vinculada
conservan sus datos propios y las celdas complementarias quedan vacías. Chrome
verificó el domicilio y los identificadores en el Excel descargado y la ausencia
de una adhesión prestada en el registro histórico. Pasaron 76 comprobaciones
del panel y 346 pruebas de Node.

### Recuperación de la consulta de cobros de Turismo

Caja permite volver a consultar tras un fallo de lectura al entrar en
Cobranzas de Turismo o al actualizar el historial. El reintento del
historial conserva los filtros y el formulario de cobro. En Chrome se
simuló un 503 al entrar y otro después de guardar una seña ficticia.
La consulta volvió a cargar el movimiento confirmado y el arqueo lo
contabilizó una vez. Pasaron los seis casos de Caja y 346 pruebas de Node.

### Guía de entrega local

El README explica cómo iniciar la demo aislada y recorrer el contrato
66727, Caja, Mi viaje y la exportación de pasajeros. La matriz de aceptación
enlaza la prueba de descarga del Excel con la adhesión aprobada.
La demo del puerto 63540 respondió HTTP 200 en inicio, administrador y
listado público de colegios. Pasaron las 346 pruebas automatizadas.

### Regresión integral de navegador

Sobre `18f2412`, pasaron las 21 suites de Chrome con PGlite y datos
ficticios. La misma revisión incluye el alta presencial, la aprobación,
el primer cobro, el comprobante entregado al tutor y el arqueo exacto.
También pasaron la descarga del Excel con la adhesión vinculada, los
reintentos de Cobranzas de Turismo y la ficha médica. El resultado
corresponde al entorno local.

La demo abierta en el puerto 63540 se verificó también por sus rutas de
trabajo. Atención devolvió los tres contratos individuales del 66727 y
la ficha de Mateo pendiente. Caja encontró a Bruno con el mismo contrato
individual que figura en Atención. Fue una consulta sobre datos ficticios.

### Reintento de consulta de Caja estudiantil

Ante un fallo al buscar o abrir una cuenta, Caja ofrece volver a consultar
en el mismo contexto. En Chrome, un 503 al buscar por tutor preservó la
búsqueda y otro 503 al abrir la cuenta permitió recuperar al mismo
pasajero. Después se completó el cobro y el arqueo con datos ficticios.
Pasaron los seis casos de Caja y 346 pruebas de Node.

Cuando Caja confirma una operación y después falla la consulta de la
cuenta, el panel informa el resultado confirmado, bloquea temporalmente
las acciones sobre el saldo anterior y ofrece actualizar sin reenviar
la operación. La recuperación abarca cobro, imputación, anulación y
rehabilitación. En Chrome se forzó el fallo de lectura después de un
cobro y de una anulación. Se comprobó el recibo, el estado confirmado
de cada operación y el arqueo. Pasaron seis casos de Caja y 346 pruebas.

### Reintento de contrato y solicitudes en Mi viaje

Cuando falla la consulta del contrato o de las solicitudes, Mi viaje
permite volver a consultar esa sección del pasajero seleccionado. La
chequera y el saldo siguen disponibles. En Chrome se simuló un 503 y
se recuperó una refinanciación ficticia en revisión con el mismo saldo.
La suite del portal también cotejó suspensión y rehabilitación entre
Mi viaje, Atención y Caja. Pasaron los 20 casos del portal y 346 pruebas.

### Estado de ficha médica al cambiar de pasajero

Una confirmación de guardado en Mi viaje actualiza el estado del pasajero
correspondiente aunque su familia haya cambiado de selección. En Chrome se
retuvo la respuesta del guardado para simular ese cambio. La otra ficha
conservó Pendiente y la ficha guardada mostró Cargada al volver a ella.
Pasaron siete pruebas de ficha médica en Chrome y 346 pruebas de Node.

El panel de agencia también mantiene el estado médico asociado al pasajero
que se guardó. En Chrome se retuvo la respuesta del guardado de Lucía
mientras se abría la ficha de Mateo. Mateo conservó Pendiente y Lucía
mostró Cargada al reabrirla. Pasaron ocho comprobaciones de ficha médica
en Chrome y 346 pruebas de Node.

Una edición general del pasajero conserva Cargada u Observada cuando
existe la ficha médica digital y el editor manda Pendiente. Se mantiene
la edición de datos personales y el panel vuelve a leer el estado
confirmado. La prueba comprobó que la revisión y el contenido médico
siguen intactos. Pasaron 347 pruebas de Node y las suites de ficha
médica y panel administrativo en Chrome.

### Concurrencia en PostgreSQL 16 local

Pasaron las 22 pruebas conjuntas de Atención y Caja sobre PostgreSQL 16
descartable, incluida la asignación de números sin duplicados, el cobro
vinculado y el arqueo. Pasaron nueve pruebas de ficha médica en el mismo
motor. La nueva comprobación guarda una ficha médica al mismo tiempo
que una edición general del pasajero y confirma que se conserva la
revisión nueva con estado Cargada. La suite normal pasó 347 pruebas.

### Numeración y calendario en Configuración

Estado del sistema muestra si está configurada la numeración de clientes,
cuántos contratos estudiantiles activos tienen serie individual y cuántos
tienen cobertura de calendario de mora para la fecha local. Son consultas
de Administración. En Chrome se verificaron los indicadores antes y después
de cargar una regla y una serie ficticias. Pasaron 76 comprobaciones del
panel y 347 pruebas de Node.

El indicador de Configuración comprueba el fin del calendario de la
última regla de mora iniciada a la fecha local. En Chrome, una regla
ficticia más nueva y vencida retiró el contrato del recuento aunque una
regla anterior aún incluyera el día. El indicador es de cobertura a la
fecha de consulta. La suspensión de un pasajero se calcula a partir de
su cuota y su propio calendario. Pasaron 76 comprobaciones del panel
y 347 pruebas de Node.

Configuración abre el listado de contratos activos con el filtro de
numeración o calendario pendiente. Los recuentos y filtros consultan
los mismos criterios. Al abrir la cuenta y volver al listado, se
conservan los filtros. Chrome comprobó que un contrato ficticio con
numeración pero sin cobertura de mora aparece solo en la lista de mora.
Pasaron las 76 comprobaciones del panel y 347 pruebas de Node.

### Guardado administrativo del pasajero

La identidad, el pasajero y su responsable se guardan en una sola
transacción. Si falla el vínculo, la edición conserva el DNI y el nombre
anteriores. Un alta fallida tampoco deja una persona permanente sin su
pasajero. Se simuló el fallo en ambos recorridos por HTTP. Pasaron 347
pruebas de Node y las suites de Chrome del panel y del alta presencial.

La auditoría administrativa registra los campos que efectivamente
cambiaron en la base y vincula los eventos de pasajeros con su UUID
persistente. Los datos personales no se duplican en el evento. Una
prueba HTTP verificó el vínculo tras corregir un DNI y confirmó que un
fallo de auditoría revierte la modificación. Pasaron 347 pruebas.

### Acceso a la auditoría desde Pasajeros

Desde el perfil, Administración puede abrir la auditoría con el
identificador permanente del pasajero ya aplicado. Chrome verificó que
el enlace abre sus eventos y que el filtro por entidad de Configuración
sigue disponible. La ruta conserva el permiso administrativo comprobado
por la matriz HTTP. Pasaron 76 comprobaciones del panel y 347 pruebas.

### Cuenta e historial en Mi viaje

El portal lee las cuotas, el saldo y el historial en la misma
transacción de lectura, con el permiso del pasajero comprobado en esa
consulta. Así, una actualización de Caja entre lecturas no puede
mezclar dos versiones en la pantalla. La comparación HTTP confirmó
los mismos movimientos que la consulta individual y el rechazo para
otro pasajero. Pasaron 347 pruebas y las suites de portal y alta
presencial en Chrome.

En PostgreSQL 16 local se confirmó un cobro ficticio en una segunda
conexión entre la lectura del saldo y el historial. La respuesta en
curso conservó los importes y movimientos anteriores. La consulta
siguiente mostró el nuevo cobro y el saldo actualizado. Pasaron los
14 casos del portal en PostgreSQL y los 13 habituales en PGlite.

### Selección de la adhesión descargable en Mi viaje

Mi viaje usa el mismo criterio para mostrar el enlace y descargar la
ficha. Prioriza la adhesión asociada al contrato individual y después
la aprobada vinculada al pasajero. Conserva el acceso a fichas enviadas
compatibles y excluye las rechazadas, duplicadas o asociadas a otro
pasajero. Se comprobó por HTTP el rechazo de una ficha descartada y la
selección de una aprobación vinculada frente a una entrega posterior.
Pasaron 347 pruebas y las suites de portal y alta presencial en Chrome.

Mi viaje muestra el contrato grupal y el número de contrato individual
asignado al pasajero. El plan visible se toma de la cuenta confirmada.
En Chrome se comparó el número que ve Caja con el que ve el tutor de
un alta presencial ficticia, se verificó el plan y se descargó el mismo
comprobante. Pasaron ambas suites de navegador y 347 pruebas de Node.

La chequera PDF muestra el número de contrato individual y el código
grupal en el encabezado de cada página cuando están disponibles.
Se renderizaron las dos páginas de una chequera ficticia de 24 cuotas
y se comprobaron ambos números en el contenido del PDF. Pasaron las
347 pruebas, incluida la descarga privada de la chequera.

### Chequera PDF desde Atención

La cuenta del pasajero permite descargar la chequera con la misma plantilla
de Mi viaje. Atención y Administración tienen acceso cuando la cuenta
está confirmada. Se comprobó un PDF de dos páginas con el perfil Atención,
el rechazo a otros perfiles y la descarga de una nueva cuenta en Chrome.
Pasaron 347 pruebas y el recorrido de alta presencial en el navegador.

### Demostración y regresión integral actualizadas

La revisión `33a8e1d` pasó las 21 suites de Chrome con PGlite y datos
ficticios. La demo de esa versión quedó abierta en
`http://localhost:51301/admin/`. Se comprobó el inicio, el listado
público de colegios, el contrato 66727 en Atención y la descarga de
una chequera de esa misma cuenta. La comparación del panel autenticado
publicado y las validaciones empresariales siguen pendientes.

### Contrato en el comprobante de cobro

El comprobante estudiantil identifica el contrato individual cuando
existe y el grupal para registros sin número individual. Chrome verificó
el mismo número dentro de los PDF de Caja y Mi viaje para un cobro
ficticio. Atención también pudo descargar un comprobante de un viaje
mixto. Se revisó un recibo renderizado con cobro en USD y equivalente
en ARS. Pasaron 347 pruebas y las suites de Caja y alta presencial.

### Exportación del resumen de cierres

El Historial de cierres permite descargar el resumen del período en CSV.
El archivo conserva las fechas, monedas, medios e importes del resumen.
Los sobrantes, faltantes y anulaciones posteriores tienen filas propias.
En Chrome se verificaron una seña ficticia en USD, un faltante en ARS,
el rango de fechas y una anulación posterior. Pasaron los seis casos
de Caja y 347 pruebas automatizadas.

Cada cierre permite descargar su arqueo en CSV con el identificador del
turno, fecha de apertura y cierre y una fila por moneda. El archivo toma
los importes del cierre guardado. En Chrome se comprobó el faltante de
ARS 1,00 y el arqueo sin diferencia de USD 10,00 en el mismo turno
ficticio. Pasaron los seis casos de Caja y 347 pruebas.

### Copia local de demostración

La revisión `f8c8c05` quedó disponible en la carpeta
`/Users/agustinobregon/Documents/Codex/2026-11-17/vam/el-angel-azul-local`.
La demo está separada de la rama de desarrollo y se puede iniciar con
`PORT=0 npm run dev -- --libre --nucleo --mora`.
En el puerto 52596 se verificaron el inicio, el administrador, las tres
cuentas ficticias del contrato 66727, la chequera y la búsqueda de Bruno
en Caja. Desde esa misma carpeta pasaron las 347 pruebas.

### Demo por perfil

El arranque local permite elegir el perfil de trabajo con
`--perfil=caja`, `--perfil=atencion`, `--perfil=vendedor`,
`--perfil=operaciones`, `--perfil=agencia` o `--perfil=admin`.
Usa cuentas ficticias y los controles de acceso normales del servidor.
La demo de Caja del puerto 52773 encontró a Bruno y su contrato
66727-02. Atención y Configuración quedaron fuera de ese acceso.
Pasaron las 348 pruebas.

### Rehabilitación exclusiva del perfil Caja

El servidor y el formulario reservan la rehabilitación al perfil Caja.
Administración y Atención pueden consultar el estado de la deuda.
En Chrome, Administración obtuvo 403 al intentar ejecutar la acción y
no vio el botón. Caja imputó las cuotas vencidas y rehabilitó al pasajero
ficticio. Pasaron las suites de Caja y seguimiento de mora en Chrome
y las 348 pruebas automatizadas.

Caja puede volver a enviar la misma rehabilitación si pierde la confirmación
del servidor. El identificador del intento conserva un único registro y un
único evento de auditoría. Chrome simuló un corte después del guardado y
comprobó el reintento, el motivo conservado y la rehabilitación efectiva.
Pasaron seis casos de Caja y 348 pruebas.

### Control de salida durante el cobro y la rehabilitación

Con sesiones independientes de Caja y Operaciones, Chrome verificó
el control de salida del mismo pasajero ficticio. Operaciones lo vio
bloqueado por mora y lo mantuvo bloqueado después de imputar el pago
de las cuotas vencidas. Al rehabilitarlo desde Caja, desapareció el
bloqueo financiero y se mantuvo la revisión de la ficha médica.
Pasaron las suites de Caja y Operaciones.

### Caso ficticio de Ventas

La demo con `--perfil=vendedor --nucleo` incluye una oportunidad
asignada al vendedor local, con su primer contacto, una reunión próxima
y una propuesta pendiente de aprobación. Se generó con las mismas
operaciones que usa Comercial. Se comprobó que el vendedor puede ver
su caso y que Caja permanece fuera de su acceso. La demo quedó en
el puerto 53185. Pasaron las 349 pruebas.

### Reintento de propuesta en Ventas

Comercial informa cuando no llega la confirmación y conserva el
formulario para reenviar el mismo intento. En Chrome se perdió la
respuesta tras guardar una propuesta ficticia. El reintento abrió la
versión ya guardada y se comprobó que existía una sola propuesta.
Administración la autorizó y Ventas la vinculó al contrato grupal.
Pasó la suite de Comercial y las 349 pruebas automatizadas.

### Conciliación histórica del segundo vencimiento

- La plantilla de cuotas admite fecha e importe del segundo vencimiento.
  La previsualización señala datos incompletos o inválidos y compara ambos
  vencimientos contra la chequera guardada. Si el Excel usa el formato
  anterior y la cuenta tiene segundo vencimiento, queda para revisión.
- Verificado con la generación de plantilla, el Excel ficticio y PGlite.

### Regresión integral de navegador

- Sobre `915c46d` se verificaron las 21 suites de Chrome con datos
  ficticios. Dieciocho pasaron en la primera corrida. Las otras tres
  usaban Chromium cuando faltaba el canal explícito y no llegaron a
  arrancar. Después de corregir el lanzador pasaron
  `admin-workspace`, `colegios` y `ficha`.
- `npm run test:e2e` usa Chrome por defecto y respeta el canal que se
  indique en `PLAYWRIGHT_CHANNEL`.

### Confirmación de egresos tras el cierre

- Si se perdió la respuesta de un egreso registrado, el mismo cajero
  puede confirmar el registro al repetir la solicitud idéntica, incluso
  después del cierre. El arqueo queda intacto. Un egreso nuevo o con
  cambios sigue rechazado. La suite HTTP verifica los tres casos y un
  único evento de auditoría. Pasaron las 349 pruebas de `npm run check`.
- En Chrome se simuló la pérdida de la respuesta después de guardar
  combustible. El formulario conservó importe y concepto, el reintento
  confirmó el egreso y el arqueo mostró un único descuento. Pasaron
  los seis recorridos de la suite de Caja.
- En Chrome también se interrumpió la respuesta de un cierre ya guardado.
  El cajero recuperó la confirmación con el mismo conteo y observación,
  y pudo consultar el arqueo tras un fallo temporal del historial.

### Responsables y observación en el arqueo descargable

- El CSV del turno incluye quién abrió y cerró la caja y la observación
  registrada al contar. Se verificó en Chrome con un cierre ficticio y
  una observación que empieza con un signo igual, exportada como texto.
  Pasaron los seis recorridos de Caja.
- Caja muestra el identificador de cada egreso junto al concepto y su
  referencia. En Chrome se comprobó que el mismo identificador aparece
  en el turno abierto y en el arqueo histórico.

### Búsqueda de pasajeros en Caja

- Caja tolera espacios adicionales en los nombres de pasajeros y tutores.
  Los símbolos de la consulta se buscan literalmente, de modo que `%%`
  ya no muestra una lista de pasajeros sin coincidencia. La prueba HTTP
  conserva las búsquedas por contrato, nombre invertido y tutor vinculado.
  Pasaron las 349 pruebas locales.
- La búsqueda también encuentra vocales con tilde o diéresis aunque se
  escriban sin acento. La prueba HTTP local encuentra a Ángela Secundário
  por apellido y nombre sin tildes y devuelve la grafía registrada.
  Pasaron las 349 pruebas de `npm run check`.
- Caja encuentra a los pasajeros vinculados al teléfono de un tutor.
  La búsqueda usa el número completo registrado y admite cambios de
  espacios, signos y paréntesis. Se verificó con un tutor secundario
  ficticio y las 349 pruebas locales.
- El recorrido de Caja en Chrome también buscó los tres pasajeros
  vinculados al teléfono de un tutor ficticio. Luego pasó al contrato
  individual, abrió la cuenta de Lucía y registró su cobro y recibo.
  Pasaron los seis recorridos de Caja.

### Recuperación de una ficha histórica con aprobación parcial

- El panel confirma cuándo completa la aprobación usando el pasajero
  que ya se había registrado. En Chrome se simuló el fallo de la
  segunda escritura, se recargó y se completó la ficha con el mismo
  registro. Pasaron los 76 casos del panel con PGlite.
- El botón muestra **Completar aprobación** cuando el panel reconoce
  al pasajero del intento anterior por ficha, DNI, grupo y contrato.
  La prueba recarga la bandeja, comprueba el botón y confirma que queda
  un solo pasajero. Pasaron los 76 casos del panel.
- Atención distingue un posible duplicado de una ficha que coincide con
  el pasajero guardado por el circuito anterior. En este último caso
  indica revisar el registro y la cuenta con Administración. La prueba
  HTTP verifica ambos rechazos y que se conserva la revisión original.
  Pasaron las 349 pruebas locales.

### Regresión de concurrencia en PostgreSQL

- En `47b5ca3` pasaron las 45 pruebas de Atención, Caja, ficha médica
  y portal en clústeres PostgreSQL locales descartables. La aprobación
  simultánea dejó un pasajero, un contrato individual y 24 cuotas en
  una única cuenta. También se verificaron reintentos de Caja y el uso
  único de un enlace individual ante dos solicitudes simultáneas.
- El servidor vincula la ficha histórica al pasajero de la persona y
  el viaje registrados en la inscripción. Rechaza un DNI enviado desde
  el panel que pertenece a otro pasajero del mismo viaje. Se verificó
  el rechazo y la aprobación correcta antes de abrir la ficha médica.
  Pasaron las suites de ficha médica y panel en Chrome.
- Antes de aprobar una ficha histórica, el servidor también contrasta el
  grupo y el contrato con el pasajero ya guardado. En Chrome se verificó
  que un grupo distinto del mismo viaje se rechaza y que la asignación
  original permite completar la ficha. Pasaron ambas suites del panel
  y ficha médica con PGlite.
- Si el grupo del pasajero tiene colegio asignado, el servidor también
  exige que el colegio de la ficha coincida. Se verificó el rechazo de
  un colegio ajeno y la aprobación correcta en las suites de ficha
  médica y panel de Chrome con PGlite.

### Ficha histórica y médica en PostgreSQL

- Con `EAA_TEST_POSTGRES_LOCAL=1`, la suite de ficha médica de Chrome
  usa un PostgreSQL temporal. Pasaron los ocho recorridos y sus
  comprobaciones previas de aprobación histórica. Se rechazaron el
  documento de otro pasajero, un grupo distinto y un colegio ajeno.
  Luego la ficha válida quedó disponible en el panel y en Mi viaje.
- El panel anterior preserva el estado y la vinculación de toda ficha
  aprobada que ya tiene pasajero, incluso sin contrato individual.
  PostgreSQL rechazó volver a pendiente y conservó el identificador
  original. Pasaron los ocho recorridos de ficha médica en Chrome.

### Regresión integral tras la protección de fichas históricas

- La prueba de concurrencia del rechazo crea ahora una ficha pendiente.
  Antes reutilizaba una ficha ya aprobada, cuyo estado está protegido.
  La prueba verifica que el rechazo de un administrador se conserva
  frente a la edición desactualizada de otro.
- Pasaron las 349 pruebas de Node y las 21 suites de Chrome con datos
  ficticios después de los cambios de Caja y fichas históricas.

### Importe aplicado a la cuota en Mi viaje

- La familia puede consultar el importe que se aplicó a cada cuota junto
  a su saldo. Chrome verifica la cuota pagada después de imputar
  el cobro y antes de rehabilitar el viaje. Pasaron los 20 casos del portal.

### Cotización del cobro en Mi viaje

- Los cobros en divisas muestran la cotización registrada por Caja
  junto a la moneda recibida y el equivalente en pesos. Chrome verificó
  el registro ficticio de USD 1 a ARS 1.234,50, su cierre de Caja y su
  visualización por el tutor autorizado. Pasaron los 20 casos del portal.

### Bandeja de aprobaciones incompletas

- Atención incorpora el filtro **Aprobación incompleta** en Inscripciones.
  Encuentra fichas abiertas cuando existe un pasajero del mismo grupo y
  contrato con la referencia del intento anterior. La prueba HTTP local
  verificó que una coincidencia de identidad por sí sola queda fuera del
  filtro. Pasaron las 349 pruebas de Node.
- En el detalle de una aprobación incompleta, Atención enlaza al
  pasajero que ya está registrado y mantiene las opciones de revisión.
  El servidor devuelve el vínculo exacto. La suite de Atención pasó
  sus 21 casos en PostgreSQL temporal y se comprobó la sintaxis de la
  interfaz. Queda por verificar este enlace en el navegador.
- Chrome verificó el recorrido de **Aprobación incompleta** desde
  Inscripciones, el aviso en el detalle y el enlace al pasajero
  existente. La opción de aprobar y habilitar la cuenta se oculta
  mientras el caso necesita revisión. Pasó la suite de alta presencial.
- El inicio de Atención muestra el número de aprobaciones incompletas
  y abre la bandeja filtrada cuando hay casos pendientes. El conteo
  y el listado usan la misma condición. Chrome comprobó el aviso
  y la apertura del pasajero ficticio desde el inicio.
- Administración puede abrir la misma ficha en el panel de revisión
  anterior desde el detalle de una aprobación incompleta. Chrome
  verificó el acceso para Administración y su ausencia para Atención.
  Las fichas con financiación configurada mantienen su derivación a
  Atención y requieren revisar el caso antes de habilitar la cuenta.
- La prueba completa del panel recuperó un fallo real simulado entre el
  guardado del pasajero y la aprobación. Desde el filtro de Atención
  abrió la revisión administrativa, completó la ficha, comprobó un
  único pasajero y descargó su PDF. Pasaron los 76 casos del panel.

### Desglose por unidad en el CSV de cierres

- El resumen descargable incluye los ingresos de Estudiantil y Turismo
  tradicional como renglones de desglose, con moneda y medio de pago.
  Los totales del período se mantienen como renglones independientes.
  Chrome verificó ambas unidades en el mismo cierre de Caja ficticio.
  Pasaron los seis recorridos de Caja.
- Si un cierre antiguo tiene el desglose por unidad ausente, vacío o
  nulo, el reporte incluye sus ingresos como **Cierre sin desglose**.
  PostgreSQL verificó que las sumas por unidad coinciden con todos
  los totales agregados por moneda y medio de pago.

### Transferencias por unidad en Caja

- La conciliación filtra Estudiantil y Turismo tradicional en la misma
  Caja. Los totales por cuenta y moneda respetan la unidad elegida y
  mantienen fuera los cobros anulados. Se verificó en PostgreSQL con
  ambas unidades y en Chrome con el recorrido del comprobante del tutor.
- El resumen de transferencias conciliadas se descarga en CSV con
  período de acreditación, unidad, búsqueda, cuenta, moneda, cantidad y
  total. Chrome comprobó el archivo de Estudiantil desde la pestaña de
  Caja en el recorrido del tutor. Pasaron los 20 casos del portal.
- Chrome simuló que Caja guarda la conciliación y se pierde la
  respuesta. El cajero conservó el importe y la referencia, repitió
  la solicitud y recuperó la confirmación con un solo evento de
  auditoría. El comprobante del tutor quedó asociado al mismo cobro.
- En PostgreSQL temporal, Caja y Administración intentaron vincular
  simultáneamente la misma referencia bancaria a cobros de dos unidades.
  Solo se registró una conciliación. El segundo operador recibió 409
  y la auditoría conservó un único evento con el actor del guardado.

### Comparación del acceso público al panel con Hostinger

- El dominio principal redirige `/admin/` a `/#/admin` con HTTP 302 y
  responde 200 en el destino. La plantilla de acceso del JavaScript
  publicado coincide por SHA-256 con la local. Las 76 reglas con
  selectores `admin-login` de la hoja principal son idénticas.
  El panel con sesión todavía requiere una comparación visual.
- En Chrome, el acceso publicado y el local compartían dimensiones pero
  la lista de módulos del escritorio había crecido en la rama local.
  La lista previa al inicio de sesión vuelve a mostrar los seis módulos
  de Hostinger. Las capturas del recuadro coinciden por SHA-256 a
  1440 y 390 px. La comparación del panel autenticado sigue pendiente.

### Diagnóstico de vínculos históricos de fichas aprobadas

- Atención cuenta y filtra fichas aprobadas cuyo pasajero falta o
  corresponde a otra persona o viaje. El detalle indica que
  Administración debe revisarlo y retira el acceso directo al vínculo
  inconsistente. En PostgreSQL temporal se introdujo una vinculación
  ficticia incorrecta, se comprobó su detección y se restauró.
  Pasaron las 21 pruebas de Atención.
- La ficha y su seguimiento aparecen en el expediente de Atención solo
  si el vínculo coincide con la persona y el viaje. También se verificó
  que Mi viaje mantenga oculta la ficha y rechace su PDF frente a un
  vínculo incorrecto, aun si el tutor puede consultar a ambos pasajeros.
  Pasaron 35 pruebas de Atención y portal en PostgreSQL temporal.
- Chrome verificó que el Excel de pasajeros deja vacío el domicilio si
  una ficha aprobada apunta a otra persona. En el recorrido normal el
  domicilio y los identificadores correctos permanecen. La suite
  comprobó también los seis módulos del acceso público de Hostinger
  en cuatro anchos. Pasaron los 76 casos del panel.

### Domicilio contractual en el PDF médico

- La ficha médica impresa usa la misma adhesión que el Excel cuando
  existe contrato individual. En PostgreSQL temporal, dos adhesiones
  ficticias de la misma persona y del mismo viaje tenían domicilios
  distintos. La ruta imprimible eligió el domicilio del contrato,
  generó el PDF y pasó la suite de ocho casos de Chrome.

### Regresión integral de la rama

- En `fd5e2c7` pasaron las 349 pruebas de Node y las 21 suites de
  Chrome con datos ficticios. La corrida incluye el acceso con el
  diseño publicado, el diagnóstico de fichas, la conciliación por
  unidad, los importes aplicados del portal y la ficha médica.
- La cobertura local y los criterios que dependen de validación
  operativa figuran en [Criterios de aceptación](CRITERIOS-DE-ACEPTACION.md).

### Demostración de aprobación incompleta

- La demo tiene un escenario optativo con Alicia, un pasajero guardado
  y una ficha pendiente de completar. La prueba local verificó el
  acceso a la ficha, el vínculo detectado y que el plan de ejemplo
  carece de financiación configurada.
- La prueba de la demo completó la aprobación de Alicia desde el
  guardado administrativo, confirmó el mismo identificador de pasajero
  y verificó que la bandeja de incompletas queda vacía. La instancia
  abierta para revisión conserva el caso inicial.

### Motivo del bloqueo de cobro

- Caja distingue una ficha pendiente de aprobación, un pasajero activo
  sin plan confirmado y una baja. En Chrome se comprobó que al consultar
  al pasajero activo de prueba sin cuenta se indica derivarlo a Atención
  y el formulario de cobro queda oculto.
- La API de Caja devuelve 409 si se intenta cobrar con turno abierto a
  un pasajero activo sin cuenta confirmada. En PostgreSQL temporal se
  comprobó que el intento no registra un movimiento ni cambia el
  efectivo esperado del arqueo.
- El servidor aplica la misma validación de pasajero activo y cuenta
  confirmada al vincular un cobro desde el puesto de Caja o desde
  Pagos. PostgreSQL temporal comprobó el rechazo en ambas rutas y que
  el efectivo esperado se conserva. El registro administrativo
  anterior fuera de un turno sigue disponible.
- El historial de Pagos identifica cobros con Caja abierta o cerrada y
  registros sin turno. El texto aclara el alcance del arqueo. Chrome
  confirmó la etiqueta en un cobro ficticio sin turno y el aviso de
  derivación a Atención para un pasajero sin plan. Pasaron los 76
  casos del panel.
- El total confirmado de Pagos muestra cuánto se registró con turno y
  cuánto sin turno cuando existen cobros confirmados fuera de Caja.
  Chrome verificó el desglose con un cobro ficticio y que desaparece
  al anularlo. Pasaron los 76 casos del panel.

### Saldo vencido con regla de mora pendiente

- Sin regla aplicable, la cuenta conserva el importe de las cuotas
  vencidas y deja vacía la fecha de suspensión. Caja avisa que falta
  configurar la regla del contrato. La prueba local distingue una
  deuda de prueba de la fecha de suspensión aún sin calcular.
- El control de salida indica si Administración debe confirmar la
  cuenta, configurar la regla de mora o completar los feriados. La
  prueba local distingue la revisión pendiente sin regla del bloqueo
  por mora ya confirmado que debe resolver Caja.
- Chrome verificó que un calendario de feriados incompleto deja el
  pasajero en revisión por Administración en el control de salida.
  La vista de Operaciones conserva la privacidad de los importes.
  Pasaron los tres recorridos de Operaciones con datos ficticios.
- Administración puede desplegar el listado de feriados guardados
  junto a la vigencia y el fin de cobertura de cada regla. En Chrome
  se guardaron fechas ficticias repetidas y desordenadas y se verificó
  que el calendario muestra cada fecha una sola vez, en orden.
  Pasaron los once casos de Cuentas.
- Al configurar la mora, Cuentas muestra el último primer vencimiento
  de las cuotas de pasajeros activos del contrato. Si la fecha de fin
  propuesta es anterior, avisa que falta cubrir otro tramo. La referencia
  no certifica que estén cargados todos los feriados ni que se cubra el
  plazo posterior al último vencimiento. Pasaron los 11 casos en Chrome.
- Cuentas comprueba el calendario guardado con el mismo cálculo de días
  hábiles que usa la suspensión. Muestra el próximo primer vencimiento
  cuyo plazo no puede calcularse con las reglas registradas. Chrome
  verificó el aviso cuando el calendario termina el mismo día de la
  última cuota ficticia. Pasaron los 11 casos de Cuentas.
- La prueba de Cuentas usa vencimientos del año siguiente al momento
  de ejecución para seguir verificando la cobertura de cuotas futuras.
  Los once casos pasaron en Chrome.
- El aviso de cobertura considera cuotas con saldo pendiente. Chrome
  verificó que al imputar por completo un pago adelantado desaparece
  la alerta de esa cuota, mientras se conserva la referencia del
  último vencimiento del contrato. Pasaron los once casos de Cuentas.
- Al anular el pago adelantado se vuelve a mostrar el aviso para la
  cuota que recuperó saldo pendiente. Los once casos de Cuentas
  pasaron en Chrome con PostgreSQL temporal y datos ficticios.

### Verificación integral con el control de cobros de Caja

- La prueba del portal registra el cobro en dólares después de confirmar
  la cuenta. Conserva los casos independientes de cuenta sin confirmar y de
  cuota vencida dentro del plazo de gracia, y verifica la cotización en Mi viaje.
- Pasaron las 350 pruebas de `npm run check` y las 21 suites de Chrome con
  datos ficticios. La exportación usó la copia local de la biblioteca de Excel.
- En la rama verificada también pasaron las 45 pruebas de Atención, Caja,
  ficha médica y Mi viaje con PostgreSQL local descartable. Se volvió a
  comprobar el rechazo de una aprobación incompleta en Atención, la
  unicidad de cobros y la pertenencia del tutor antes de descargar archivos.

### Diagnóstico del archivo histórico

- El diagnóstico distingue una plantilla sin filas, un archivo que
  requiere revisión y un archivo con cuentas previsualizadas. Una hoja
  de grupos sola requiere revisión. Este resultado se refiere a la
  lectura del archivo. El contraste con la copia local se informa aparte.
- La exportación de pasajeros encontrada trae dos filas y carece de
  cronogramas e importes de cobros. La conciliación oficial sigue pendiente.
  Pasaron las seis pruebas del diagnóstico.
- El contraste requiere revisión si hay observaciones en el archivo o
  pasajeros sin coincidencia. Se probó un cobro huérfano con una cuenta
  que coincidía en total, cuotas y pagos. El informe conservó esa
  coincidencia individual y marcó el archivo para revisión.

### Criterios de automatización

- Los [criterios de aceptación](CRITERIOS-DE-ACEPTACION.md) vinculan las
  automatizaciones del objetivo maestro con sus pruebas y los insumos
  pendientes. El aviso de mora en pantalla y el envío por correo quedan
  registrados como verificaciones diferentes.

### Paginación de búsqueda en Caja

- Con 45 pasajeros ficticios y una sesión de Caja, una búsqueda sin
  tildes devolvió tres páginas ordenadas sin filas repetidas ni perdidas.
  El resultado mantuvo el bloqueo de cobro de los pasajeros sin cuenta.
  Pasó en PostgreSQL temporal y PGlite.
- El buscador de Caja conserva el formulario disponible durante la
  consulta y después de un error. Chrome verificó que el cajero puede
  enviar otra búsqueda con la anterior pendiente, y que la respuesta
  tardía no reemplaza los resultados actuales. Pasaron los seis recorridos.
- Al abrir un pasajero desde la segunda página y volver a buscar, Caja
  conserva la consulta y la página. Se verificó con 21 pasajeros
  ficticios en Chrome. Pasaron los siete recorridos de Caja.

### Copia local verificada de la entrega

- En `f758e93` pasaron las 351 pruebas de Node y las 21 suites de Chrome.
  Se extrajo ese commit a la carpeta local `el-angel-azul-local-f758e93`
  y se instalaron las dependencias con `npm ci --offline`.
- Chrome abrió Mi viaje y el detalle de Bruno en Caja desde esa copia.
  En 390 px, Caja mostró su suspensión y las cuotas vencidas ficticias.

### Medición local de la búsqueda de Caja

- Con un PostgreSQL descartable y 10.000 pasajeros ficticios, la API
  autenticada encontró un DNI con puntos, dos pasajeros por teléfono
  del tutor y los últimos 20 registros de una búsqueda por apellido.
  Se hicieron diez solicitudes HTTP secuenciales por caso. Las medianas
  locales fueron 40, 40 y 32 ms, con un máximo general de 43 ms.
- La medición usó un solo viaje ficticio y no estima tráfico concurrente
  ni latencia de Hostinger.

### Muestra de ficha médica para impresión

- Se descargó desde el panel de prueba con datos ficticios y se revisó
  el frente y el dorso renderizados. Las dos páginas miden 216 × 330 mm.
  La plantilla conserva irregularidades de la imagen rectificada,
  especialmente en el pie del dorso.
- Pasaron los ocho casos de ficha médica en Chrome con PostgreSQL
  temporal. Queda la comprobación física con el papel y la impresora
  de la agencia.
- El pie del dorso se reconstruyó con el logotipo blanco existente y
  texto de la ficha original. La muestra se volvió a descargar y revisar
  en dos páginas oficio. Pasaron los ocho casos en Chrome con PostgreSQL
  temporal. Resta validar la impresión física y confirmar el domicilio
  comercial, que figura distinto en la configuración del sitio público.
- Las condiciones de salud declaradas aparecen con su etiqueta en
  Información extra o en el anexo si hace falta. Chrome comprobó el
  guardado y la reapertura con asma ficticia. La revisión del PDF
  descargado confirmó la condición en el frente y el campo de
  enfermedades de la niñez quedó vacío en el dorso. Pasaron los ocho
  casos de Chrome y los nueve casos de servidor con PostgreSQL temporal.

### Regreso de la ficha integral a Caja

- El enlace autorizado de Caja a la ficha integral conserva la búsqueda
  y el desplazamiento de origen. Chrome verificó que Administración abre
  la chequera, consulta Datos y tutor y vuelve al mismo pasajero de Caja
  con la búsqueda y la página originales. Pasaron los siete recorridos de Caja.

### Saldo a favor en Caja

- Caja muestra el saldo a favor calculado por la misma cuenta que
  consulta Atención. El cobro sin imputar se informa por separado.
  Chrome registró un cobro ficticio de cinco pesos por encima del
  saldo y verificó que Caja muestre saldo pendiente cero, saldo a
  favor de cinco pesos y el aviso de imputación. Pasaron los ocho recorridos.
- Chrome verificó el saldo a favor desde una sesión independiente de
  Administración en Atención. Tras anular el cobro ficticio en Caja,
  ambas pantallas volvieron a mostrar el saldo anterior. Atención
  conservó el cobro como anulado. Pasaron los nueve recorridos de Caja.

### Permisos de fichas médicas y comprobantes

- La matriz HTTP de los seis perfiles verifica el acceso directo a la
  ficha médica, su PDF y el comprobante de Caja. Se usó un registro
  inexistente: los perfiles habilitados reciben 404 y los que carecen
  del permiso reciben 403. Pasó en PGlite y PostgreSQL descartable.
- Los roles definitivos de Gerencia y Administración y Contabilidad
  siguen pendientes de confirmación de la agencia.

### Recuperación de la ficha médica desde una copia local

- La restauración ficticia de PGlite conserva el contenido y la versión
  de la ficha médica. La sesión restaurada descarga el PDF propio y
  recibe 404 para el pasajero ajeno. El mismo recorrido recupera la
  chequera, los comprobantes, el arqueo y la auditoría del turno.

### Búsqueda con la línea completa del comprobante

- Estudiantil y Turismo aceptan el identificador del cobro con o sin
  el rótulo «Movimiento:». Chrome probó la búsqueda pegando la línea
  completa en ambas unidades. Pasaron los nueve recorridos y la prueba
  de Caja en PostgreSQL temporal.

### Búsqueda de clientes de Turismo por nombre

- El historial busca nombres, paquetes y referencias sin exigir tildes.
  En PostgreSQL local, «zarate» encontró el cobro de un cliente ficticio
  que quedaba fuera de los primeros 25 nombres. Chrome encontró los dos
  cobros de «López» al buscar «Lopez». Pasaron los nueve recorridos de Caja.

### Entrega local actualizada

- En `f036ab7` pasaron las 351 pruebas de Node y las 21 suites de Chrome.
  La copia `el-angel-azul-local-f036ab7` se preparó con el código de ese
  commit y las dependencias del lockfile. Chrome recorrió Caja, la
  chequera de Atención y Mi viaje desde esa copia, con datos ficticios.
- Sigue pendiente el archivo de la agencia para conciliar los históricos.

### Fechas del caso de mora de la demo

- El plan ficticio de Bruno genera una cuota vencida y cinco futuras
  respecto de la fecha de inicio de la demo. La prueba usó diciembre de
  2030 y comprobó que la suspensión sigue debiéndose a una sola cuota.
  Pasaron las dos pruebas de la demo y las suites de Caja, Atención y
  Operaciones en Chrome.

### Mora con imputación parcial y segundo vencimiento

- Con una cuota ficticia de 100 pesos y un segundo importe pactado de
  120, imputar 40 deja 60 vencidos y mantiene la suspensión. Al imputar
  los 60 restantes, la cuenta queda pendiente de rehabilitación por Caja.
  Se verificó en PGlite y PostgreSQL temporal.
- La verificación en PostgreSQL encontró consultas simultáneas sobre
  una sola conexión en los metadatos académicos. Se ordenaron dentro
  de la misma transacción. La prueba volvió a pasar con advertencias
  de obsolescencia tratadas como errores, y pasaron los 16 casos
  combinados de academia y mora en PGlite.

### Regresión de los recorridos críticos en PostgreSQL

- Se habilitó PostgreSQL temporal en la matriz de roles. La corrida
  anterior de esa matriz usó PGlite en ambas ejecuciones porque la
  variable aún no se leía en ese archivo.
- Pasaron 48 pruebas de servidor sobre roles, Atención, Caja, ficha médica,
  portal y mora. En Chrome pasaron los 11 casos de Cuentas y los ocho de
  ficha médica con el mismo motor. Las ejecuciones trataron los avisos de
  obsolescencia como errores.

### Demo presencial de Caja de Turismo

- `--turismo-caja` agrega dos clientes con cobros de catálogo, una seña
  anónima de mostrador en dólares y un turno histórico con diferencia
  cero en pesos y dólares. Se puede abrir un turno propio para practicar.
- Pasaron las cinco pruebas de acceso local. Chrome abrió el historial
  con perfil de Caja y filtró el cobro de Sofía López a 390 px.

### Búsqueda por colegio en Operaciones

- El calendario filtra por nombre del colegio de los grupos vinculados
  a la salida, además del nombre del viaje, el destino y la salida.
  Chrome encontró a San José sin tildes, excluyó otra salida del mismo
  viaje y confirmó el resumen de una salida con tres pasajeros.
- Pasaron los 14 casos de organización académica y los tres recorridos
  de Operaciones en Chrome con datos ficticios.
- Los enlaces entre calendario, padrón y ficha logística conservan la
  búsqueda, el estado, el rango y la página de origen. Chrome comprobó
  que después de guardar y recargar la ficha logística se puede volver
  a la lista filtrada por San José. Pasaron los tres recorridos de
  Operaciones y los 11 de organización académica.

### Padrón detrás del conteo de documentación

- En el calendario de Operaciones, el conteo de documentación pendiente
  abre el padrón de pasajeros activos con ficha médica o requisitos
  documentales por resolver. El reporte y el padrón comparten la regla
  de documentación. Chrome verificó dos pendientes y excluyó a la
  pasajera que tenía la documentación completa.
- Pasaron los 14 casos académicos y los tres de Operaciones en Chrome
  con PGlite y PostgreSQL temporal.
- El padrón del control de salida también encuentra a la pasajera por
  «Lucia» o por su DNI con puntos. El perfil de Operaciones sigue viendo
  solo a los pasajeros de la salida y sus estados, sin mostrar el DNI
  ni los importes. Pasaron los 14 casos de organización académica y
  los tres recorridos de Operaciones en Chrome con PostgreSQL temporal.

### Reenvío de una ficha observada

- Administración puede habilitar el reenvío desde Atención cuando una
  ficha fue observada y aún no existe un pasajero registrado para el viaje.
  El motivo y la firma original se conservan. La inscripción anterior
  queda cancelada y la nueva ficha se revisa por separado.
- Chrome verificó que Atención sola recibe 403 al intentar liberar el
  reenvío, que la familia puede corregir el domicilio después de la
  habilitación y que rechazar por esta vía una ficha aprobada devuelve 409.
  Pasaron cinco recorridos de alta presencial y 26 pruebas de Atención
  y doble envío. El recorrido de Chrome pasó en PostgreSQL temporal.
- Atención muestra otros envíos del mismo pasajero y viaje, con fecha,
  estado y enlace al documento correspondiente. La prueba en Chrome
  abrió desde el envío corregido la ficha rechazada con el domicilio
  original y volvió al envío pendiente con el domicilio correcto,
  antes de aprobarlo. Pasaron los cinco recorridos en PostgreSQL
  temporal y las 21 pruebas de Atención en PGlite.
- Para el reenvío con nombre corregido y el mismo documento,
  Administración puede cotejarlo y aprobarlo en una transacción si la
  persona carece de otros vínculos vigentes. La firma y los datos escritos
  en la ficha anterior se conservan. Chrome verificó el bloqueo sin el
  cotejo, el bloqueo desde Atención y el alta con el nombre corregido.
  Pasaron cinco recorridos en PostgreSQL temporal y 21 pruebas de
  Atención en PGlite.
- La prueba del cotejo añade un pasajero ficticio con el mismo documento
  en otro viaje. Administración tampoco puede cambiar ese nombre desde
  la ficha reenviada. La API devuelve 409 y el pasajero anterior mantiene
  su nombre. Pasaron los cinco recorridos con PostgreSQL temporal.

### Verificación integrada de Atención, Caja y Operaciones

- En `7457f78` pasaron las 352 pruebas de Node y las 21 suites de Chrome.
  Se preparó la copia local `el-angel-azul-local-7457f78` con las
  dependencias del lockfile y la demo ficticia de los dos sectores.
- Se abrió en Chrome la bandeja de Atención, la lista de clientes de
  Caja de Turismo, el padrón documental de Operaciones y Mi viaje
  desde esa copia. Los archivos históricos oficiales siguen pendientes.
- Con el nombre ya cotejado y las condiciones del plan desactualizadas,
  la aprobación devuelve 409. PostgreSQL revierte el cambio de nombre,
  el alta del pasajero y el evento de auditoría. La ficha sigue pendiente
  y se puede aprobar con el plan vigente. Pasaron los cinco recorridos.
- Si una aprobación devuelve un conflicto, Atención ofrece **Actualizar
  ficha y plan**. Conserva el resultado elegido, si sigue disponible,
  y la nota escrita. Las confirmaciones del plan y la identidad se
  solicitan nuevamente. Chrome modificó un plan con la ficha abierta,
  verificó la recuperación y completó la aprobación con el plan vigente.
  Pasaron los cinco recorridos en PostgreSQL temporal.
- El cotejo administrativo también incluye la fecha de nacimiento
  corregida con el mismo documento. Antes de aprobar se muestra la fecha
  anterior y solo se actualizan los datos de identidad que cambiaron.
  El recorrido comprobó la fecha en el pasajero final y los campos
  anotados en auditoría. Pasaron 352 pruebas de servidor, las suites
  de alta, inscripción y portal en Chrome, y el alta con PostgreSQL temporal.

### Proyección mensual de la cartera

- El reporte separa por mes y moneda las próximas cuotas pendientes.
  Usa los mismos importes y filtros que el proyectado por contrato.
  Las cuotas vencidas siguen en su propia columna. Chrome comprobó
  enero y febrero y luego acotó el período a febrero.
- Pasaron los 12 casos de Cuentas con PostgreSQL temporal y las 33
  pruebas de cuentas y Atención en PGlite.
- Al filtrar la cartera, las consultas leen cuentas, cuotas y cobros
  de los contratos encontrados. Con dos contratos ficticios se verificó
  la selección en cada consulta y que un filtro sin coincidencias no
  lea cuentas. Pasaron las 13 pruebas de cuentas en PGlite y los 12
  recorridos de Cuentas en Chrome con PostgreSQL temporal.
- Cartera distingue el saldo actual de los cobros ya recibidos que Caja
  todavía no imputó. La prueba registró 15 pesos sin imputar y comprobó
  que el saldo bajó de 100,01 a 85,01 mientras febrero conservó su cuota
  pendiente de 60,01. Pasaron las 13 pruebas de cuentas y los 12 casos
  de Chrome con PostgreSQL temporal.
- El importe sin imputar de Cartera abre los pasajeros del contrato
  con cobros pendientes de asociar a sus cuotas. Desde el listado se
  abre directamente la chequera. Chrome verificó el recorrido con
  PostgreSQL temporal dentro de los 12 casos de Cuentas.

### Verificación integral de la versión 110ee04

- `npm run check` aprobó las 353 pruebas. Chrome aprobó las 21
  suites de navegador con datos ficticios. Alta presencial, Cuentas,
  Ficha médica y Operaciones usaron un PostgreSQL temporal y las
  demás suites usaron sus entornos de prueba.
- La demo responde en [localhost:50659/admin/](http://localhost:50659/admin/)
  con acceso local directo y datos descartables. Incluye el circuito
  estudiantil, mora, aprobaciones incompletas y Caja de Turismo.
- El cotejo con archivos históricos, la comparación del panel
  autenticado en Hostinger y las reglas de negocio pendientes
  requieren los insumos indicados en el registro de decisiones.
- Atención muestra qué contrato limita la búsqueda al abrir cobros
  sin imputar. Se puede quitar ese filtro y conservar el de cobros.
  Pasaron 21 pruebas de Atención y 12 recorridos de Cuentas en Chrome
  con PostgreSQL temporal, incluido volver de la chequera y quitar
  el contrato sin perder el motivo de la consulta.
- La opción local `--cartera` carga una transferencia ficticia de
  $25 en Caja para LOCAL-001 y deja el turno cerrado con arqueo sin
  diferencia. La transferencia reduce el saldo a $1.175 y la primera
  cuota sigue pendiente por $100 hasta imputarla. La demo combinada
  está disponible en [Pagos → Cartera](http://localhost:51530/admin/#/admin/pagos?informe=cartera&q=LOCAL-001).
  `npm run check` pasó las 354 pruebas.
- Desde la chequera, Administración puede abrir la imputación en
  Caja para el mismo pasajero. Al regresar conserva el contrato y
  los filtros de Atención. Chrome asignó $15 a la primera cuota,
  comprobó que el saldo general no volvió a descontarse y que el
  pasajero salió del filtro de cobros sin imputar. Pasaron 12
  recorridos de Cuentas y 9 de Caja.
- Desde un cobro por transferencia en Caja Estudiantil se abre
  Conciliación con la búsqueda del movimiento ya cargada. Se conserva
  el pasajero y el contexto de Atención para volver a la chequera.
  Chrome verificó la acreditación de $15 contra un extracto ficticio
  y comprobó que conciliar conserva el saldo y la imputación. Pasaron
  12 recorridos de Cuentas y 20 de Mi viaje, incluido el comprobante
  enviado por el tutor y revisado por Caja.
- Mi viaje muestra si Caja aún debe verificar una transferencia o
  la fecha de acreditación verificada. La conciliación y la revisión
  del archivo del tutor quedan identificadas por separado. Pasaron
  20 recorridos de portal en Chrome y 14 pruebas de la API en
  PostgreSQL temporal, incluido el aislamiento de familias y la
  lectura consistente frente a un cobro concurrente.
- Atención consulta la misma acreditación bancaria que Mi viaje,
  desde el historial de la chequera. Se comparte la consulta del
  libro de cobros y la fecha, sin incluir la cuenta ni la referencia
  bancaria de Caja. Pasaron 35 pruebas de API en PostgreSQL temporal
  y 32 recorridos de Chrome en Cuentas y Mi viaje.

### Validación de la entrega local 1c67b36

- La demo actualizada está abierta en [Cartera de LOCAL-001](http://localhost:52093/admin/#/admin/pagos?informe=cartera&q=LOCAL-001).
  Se verificó que el contrato tiene una transferencia ficticia de $25
  pendiente de imputar y acreditar. El recorrido se puede recrear con
  la opción `--cartera` del servidor de desarrollo.
- El Excel simulado de cuatro hojas se leyó y produjo tres cuentas
  sin observaciones de formato. Al compararlo contra la semilla de
  la demo, sus tres códigos de contrato quedaron sin coincidencia.
  La conciliación histórica requiere el archivo oficial y una copia
  autorizada de los datos correspondientes.
- Pasaron las 354 pruebas de `npm run check` y las 21 suites de
  navegador en Chrome. Alta presencial, Cuentas, Ficha médica y
  Operaciones usaron PostgreSQL temporal. Las demás suites usaron
  sus entornos de prueba.
- Revisé la disponibilidad de archivos para el contraste. La
  plantilla local está vacía. Encontré una exportación de pasajeros
  de noviembre con una sola hoja y dos filas de datos. La revisión
  se limitó a la estructura del archivo. Hace falta el histórico
  que incluya viajes y grupos, cuotas con vencimientos y movimientos
  de pago, y una copia autorizada del período que se quiere cotejar.

### Copia de entrega reproducible

- La copia `el-angel-azul-entrega-local-1757608` quedó en el espacio
  de trabajo, creada a partir de los archivos de ese commit y
  preparada con las dependencias locales. La portada, el panel y
  la cuenta de prueba respondieron en el puerto 52881.
- En la copia pasaron 351 pruebas. Las tres comprobaciones que
  dependen de un repositorio Git se omitieron al validar la copia
  y ya habían pasado en la rama de trabajo. La demo guarda los
  datos ficticios en memoria y los recrea al reiniciar.

### Menú administrativo por unidad

- El selector bajo el logo alterna Turismo Estudiantil y Turismo
  Tradicional. Las categorías empiezan plegadas y guardan su estado
  por usuario y perfil. Configuración y la cuenta quedan al final.
- Los enlaces reutilizan el catálogo, las fichas, los contratos,
  Atención, Caja y Operaciones. El breadcrumb y el indicador activo
  distinguen las vistas por filtro. El servidor conserva el control
  de cada operación y la interfaz redirige las rutas ajenas al rol.
- La jerarquía y los submódulos pendientes están en
  [Estructura del panel](ESTRUCTURA-PANEL.md). Los pendientes aparecen
  como texto sin enlace.
- Pasaron las 354 pruebas de `npm run check` y los 78 recorridos
  del espacio de trabajo. Se verificaron en Chrome los 46 enlaces
  distintos, el ancho desde 320 px y los perfiles de Caja y Ventas.
  La [demo local](http://localhost:52431/admin/#/admin) usa datos ficticios.
- La batería integral de Chrome aprobó las 21 suites. Se repitieron
  Espacio de trabajo, Caja y Comercial después del ajuste de acceso
  directo por perfil.

### Auditoría de los recorridos del menú

- Se revisaron en paralelo Estudiantil, Turismo Tradicional y
  accesibilidad y permisos. La auditoría siguió enlaces, búsquedas,
  filtros, cambios de unidad y vuelta desde fichas con datos ficticios.
- Chequera individual, Liberados, Vendedores, Operaciones y
  Reincorporaciones conservan el contexto al filtrar o paginar.
  En Turismo, Clientes conserva su estado vacío, Ventas abre el
  historial, Pagos apunta al formulario y Reportes abre el resumen
  por paquete.
- En móvil el menú se pliega al elegir un destino y el foco pasa
  al contenido. El panel ofrece un enlace de salto y tiene un
  único landmark principal. El scroll interno del menú se conserva
  en escritorio. Una consulta demorada ya no reemplaza la vista
  activa al cambiar de unidad.
- Grupos activos calcula sus indicadores sobre el mismo conjunto
  que muestra el listado.
- Chrome aprobó los 81 casos del espacio de trabajo. Las pruebas
  reproducen el acceso por teclado en móvil, el cambio de unidad
  con red demorada y la conservación de sección en cinco filtros.
  También se probaron Caja, Comercial, Operaciones, Liberados y
  Catálogo, y se recorrieron los destinos de Turismo con y sin cobros.

### Productos estudiantiles, Reservas y Proveedores

- Los tres accesos están conectados al menú. Productos reutiliza
  `viajes` y el catálogo que lee Operaciones. Conserva la regla
  vigente de un producto estudiantil por destino y nivel. Los
  productos mixtos se consultan y se editan desde el catálogo
  de Turismo Tradicional.
- Reservas vincula el cliente, teléfono y cantidad de plazas con
  un paquete. Las reservas pendientes no consumen cupo. Confirmar
  valida el cupo configurado y mantiene los cobros en Caja. Los
  proveedores guardan contacto, servicio, observaciones y estado.
- La migración `0051` está preparada y se ejecutó en PGlite.
  Chrome verificó altas, cambios de estado, persistencia al recargar,
  vista móvil, acceso por rol, separación de unidades y el límite
  de plazas. Ventas tiene acceso de lectura a Productos.

## Finalización iniciada a partir de la auditoría integral

La [línea base](auditoria-inicial/AUDITORIA-INTEGRAL-ESTADO-ACTUAL.md)
conserva el corte de las 251 funcionalidades. El [registro de 133
tareas](TAREAS-AUDITORIA.md) conserva sus requisitos y prioridades.
Se verificaron alta guiada, caja y arqueo, anulación y filtro de
Operaciones por destino en Chrome con datos ficticios. La proyección
del segundo vencimiento sigue separada del saldo exigible hasta que
se defina el devengamiento. Consultá el [estado de la verificación
remota](VERIFICACION-PRODUCCION.md).

Seguimiento verificado: 357 pruebas Node y 22 suites de Chrome. La matriz
queda en 128 verificadas, 25 sin verificar, 88 parciales y 10 faltantes.

### Cierre de un mismo grupo ficticio

La suite de alta presencial usa el colegio ficticio Villa Carlos Paz y el
contrato 66727 para recorrer Comercial, adhesión y revisión, cuenta,
chequera, Caja, recibo, portal y Operaciones sobre una sola base PGlite.
Producto, contrato grupal y planes se preparan como fixtures. El flujo
comprueba sus vínculos y no acredita su alta completa desde la interfaz.
Al regresar, Administración puede registrar el cierre definitivo de la
salida. Se conserva la fecha de regreso, el historial del contingente y
los saldos. El portal muestra «Viaje finalizado».

La migración 0052 se probó únicamente en local. El recargo automático
sigue desactivado.

Octava etapa: integrada ee306c1 y corregido el control de Liberados con personas intercambiadas. Evidencia y límites en PROGRESO-CODEX.md. Sin cambios de estado en los 251 requisitos.

Novena etapa: altas históricas explícitas sin numeración solo en copias y notas de Atención recuperables sin duplicados. General 461 aprobadas, 9 condicionales; pruebas de navegador afectadas y circuito completo con PGlite y PostgreSQL temporal aprobados. Detalles y límites en PROGRESO-CODEX.md. Q07 en desarrollo aislado, fuera de la demo.

Décima etapa: planes históricos separados en copias y notas con UUID recuperable verificados. General 470 aprobadas, 9 condicionales. Chrome 33 suites y cuatro afectadas repetidas tras la corrección final; Notas también pasó seis escenarios en PostgreSQL temporal. Documentos y cadena de revisiones siguen aislados; no están en la demo.

Undécima etapa: paquete DB y documentos restaurable, guarda de esquema y CLI JSON de revisiones verificados. General 503 aprobadas, 10 condicionales; nueva tanda PG 6/6; Chrome 34/34 y 2 afectadas repetidas tras ajustes. Importador contractual siguiente aislado; sin producción.

Duodécima etapa: revisiones y contratos históricos JSON disponibles desde el panel sobre copias nuevas. Cadena contractual/PDF/firma habitual/adhesión/cuenta conservada. General 518 aprobadas y 11 condicionales; PostgreSQL temporal 12/12. Demo 65445. Se conservan los 251 requisitos y 41 pendientes. Adaptaciones posteriores de la otra copia en worktrees aisladas; sin producción.

Decimotercera etapa: adaptado el código compatible del origen 83acc17 por deltas, sin reemplazar fuentes. Simulación grupal solo lectura, precisión monetaria, consultas por lote, cierres/logística, listas históricas autorizadas y lector reforzado. Chrome 36/36 y administrador 87/87; inventario 0052–0077 sobre91 objetos verificado en bases ficticias. Demo 52441. Detalles y límites en PROGRESO-CODEX.md; siguen251 requisitos/41 pendientes, sin producción.

Cierre integrado de etapa 13: 540 casos, 530 aprobados, 10 condicionales; Chrome 36/36 y administrador 87/87. Upgrade y restauración PG temporal2/2. Sin nuevas migraciones ni producción.

Etapa 14: numeraciones explícitas, acreditaciones históricas ARS y firmas PNG externas en copias v2, sin consumir series ni tocar Caja actual. General: 563 casos, 550 aprobados, 13 condicionales; Chrome 38/38 y seis afectadas repetidas tras el arreglo final. Demo 1ff3cd4 http://localhost:58963/admin/. Siguen 251 requisitos y 41 pendientes; sin producción. Evidencia en PROGRESO-CODEX.md.

Etapa 15: diagnósticos JSON seguros por posición original integrados en API, CLI y panel. 571 aprobadas, 13 condicionales; Chrome 39/39. Demo 8a3a1fd http://localhost:64070/admin/. Se mantienen 251 requisitos y 41 pendientes. Detalles, errores corregidos y evidencia en PROGRESO-CODEX.md. Sin producción.

Etapa 16: recuperación de sesión y respuestas tardías de Configuración; solicitudes históricas de tutor pendientes desde panel/API y revisión normal posterior verificadas. Validador puro de arqueo histórico, todavía sin importador de turno. General 592 aprobadas y 16 condicionales; Chrome 41/41. Demo 8d4c173 http://localhost:49860/admin/. Se conservan 251 requisitos y 41 pendientes, sin producción. Evidencia y límites en PROGRESO-CODEX.md.

Etapa 17: sesiones Bancos/directorios/Usuarios/diagnóstico y respaldo de catálogo verificados; contexto interno Caja conserva divisa/microsegundos y rechaza contaminación sin congelar hijos pendientes. Aún no importador completo de turno. General 606 aprobadas, 17 condicionales; Chrome 43/43. Demo ecdb582 http://localhost:57459/admin/. Nuevas brechas de identidad y as-of declaradas, trabajo siguiente aislado. Siguen 251 requisitos/41 pendientes; sin producción.

Etapa 18 verificada: demo 9a1a4b0 http://localhost:61423/admin/. General final 654 aprobadas, 18 condicionales, cero fallos; Chrome 44/44. Importación tabular con identidad/nacimiento; corte UTC explícito; coordinador y CLI de Caja multimoneda sobre otra copia, con bajas/devoluciones/replay. Revisión cruzada corrigió actividad posterior a baja y primera fila individual descartada como totales. Auditoría conserva 251 requisitos y 41 pendientes. Etapa 19 aislada: contraste grupal en panel e identidades JSON/tutores; ninguna producción.

Etapa 19 verificada (05/12): demo 00753fa http://localhost:53135/admin/. General final 702 aprobadas, 18 condicionales, cero fallos; Chrome 49/49. V2 tipado en historia financiera/numeraciones/tutores; 0078 local con preflight; altas y aprobaciones normales sin fusión; edición y Pagos por UUID sin perder legacy; panel grupal y paquete Caja completos sobre otra copia. Auditoría conserva 251 requisitos: 210 verificados y 41 pendientes de reglas/fuentes/autorizaciones externas, sin simularlos. Sin producción ni datos reales.
