# Progreso de Agustín y Codex

## Usuarios personales del panel — 08/12/2026

Rama `agustin/usuarios-nominales`, base `origin/main` d32c9ac1. El dueño
confirmó Mano=Manito, Denise=Sergio Denis; Maca y Maira usan Atención,
Juliana y Sergio usan Atención y Turismo; Hugo, Elena, Fernando, Guille y
Manito tienen acceso total. Admin no se conserva como emergencia. Sigue
pendiente únicamente el apellido de Manito, sin inventar un dato.

0079 permite administradores personales y el perfil combinado; 0080 conserva
las identidades provisorias y referencia al vendedor por admin_usuarios.
No modifica los vendedores de oportunidades existentes. Se preservan nombres,
estados y perfiles que ya estuvieran cargados. Las altas personales se hacen
explícitamente desde Usuarios después de preparar sus variables en Hostinger.
La aplicación permite retirar admin solo cuando queda otro administrador
activo con clave configurada, y bloquea el retiro del último administrador.
Los cambios quedan auditados y revocan las sesiones afectadas.

Comercial asigna cualquier cuenta activa y muestra su nombre, también en
exportaciones. Atención obtiene los vendedores del mismo directorio. El
perfil combinado no recibe Caja, Configuración ni eliminación de registros.
El corte real y las deshabilitaciones siguen pendientes: no se conectó a
Supabase/Hostinger ni se desplegó. No se cambió lib/db.js, el login, el bloqueo
de acceso, staticFile, las pruebas históricas reservadas ni Caja de Hugo.
0081 y 0082 continúan reservadas para Franco. README y ESTRUCTURA-PANEL
incluyen las cuentas confirmadas y el orden obligatorio de producción.
Se mantienen los 251 requisitos de la auditoría sin declararlos completos.


Verificación final de la rama integrada con main ba0eac32: `npm run check`
735 casos, 717 aprobados, 18 condicionales y cero fallos. XLSX se toma de
la herramienta local externa, sin agregar dependencias. Ocho casos nominales
adicionales pasaron en PostgreSQL temporal, incluida la concurrencia entre
los dos últimos administradores y la conservación exacta del usuario heredado.
Siete suites Chrome aprobadas: admin-users, admin-identities, comercial,
admin-nominal-users, admin-profiles, admin-permission-actions y ficha (66/66).
La prueba de restauración usa la versión persistida, preserva chequera,
comprobantes, arqueo y ficha médica, sin relajar su control de concurrencia.
El PR es de desarrollo: migraciones, variables, altas y corte real pendientes.

## Preparación de publicación — 05/12/2026

Rama `agustin/publicacion-etapa19`: integra `d320c26` y el main publicado
`ff229ca`, sin sustituir el circuito ficticio ni los cambios posteriores.
Incorpora de manera compatible los ajustes nuevos de auditoría, Consultas y
Operaciones de Franco y corrige el tipo documental en el formulario corto de
tutor. Versiona los recursos modificados en todas las entradas del panel.

Check final local: 721 casos, 703 aprobados, 18 condicionales y cero fallos.
Cinco suites de Chrome afectadas aprobadas; la repetición de alta presencial
conserva el mismo grupo hasta el cierre. Se conserva la matriz de 251 filas
con sus estados (210 verificados, 36 parciales y cinco faltantes).

La lectura de metadatos del proyecto oficial confirmó PostgreSQL 17.12,
los prerrequisitos de tablas hasta 0051 y la ausencia de los marcadores
consultados de la secuencia nueva. No se aplicaron migraciones ni cambios de
datos de negocio. La publicación queda condicionada al cotejo completo,
respaldo y autorización específica de las migraciones ausentes. Ver el
[expediente de publicación](PUBLICACION-ENTREGA19.md) para evidencia y límites.

Rama de integración actual: `agustin/paralelo-etapa2`. La fuente `agustin/integracion-pr83-circuito` se conserva separada.
Objetivo y reparto: [coordinación de equipos](COORDINACION-EQUIPOS.md).

## Plan de finalización

1. Consolidar el PR #83, la auditoría base y la prueba del grupo único en una revisión reproducible.
2. Verificar el núcleo contractual y financiero hasta el cierre. Registrar evidencia por requisito y aislar las reglas que necesitan confirmación.
3. Resolver las tareas de Codex por dependencia. Trabajar primero altas contractuales e integridad financiera, después migración histórica, permisos y casos límite.
4. Revisar con Franco los contratos de API, las migraciones y las tareas compartidas. Unificar las pruebas sobre el mismo conjunto ficticio antes de dar por cerrados los módulos.
5. Contrastar las mismas 251 filas, ejecutar las regresiones, revisar migraciones y documentar los bloqueos de producción.

## Trabajo conservado

- Integración local de los cambios compatibles del PR #83, incluidas las esperas de navegador y el reloj de 24 horas.
- Migración 0052 y cierre operativo local. Sin despliegue ni escrituras en Supabase.
- Prueba del mismo grupo con transferencia, baja y devolución, arqueo, refinanciación, liberado y cierre del contingente.
- Los recargos siguen informativos. Quedan por confirmar el devengamiento y la pérdida contractual del plan.

El registro registra evidencia de Codex. Los estados funcionales se mantienen en la [matriz integral](AUDITORIA-MATRIZ.md).

## Evidencia de la etapa

- PR #83 combinado en la rama de desarrollo. Regresión Chrome de la
  integración: 22/22 suites aprobadas.
- Circuito del grupo ampliado y repetido en Chrome/PGlite. Se distinguió
  una transferencia pendiente de una acreditada, se cotejó el saldo
  grupal con las cuentas activas y el cierre de Caja quedó en cero.
- Pendiente siguiente: crear producto, contrato y condiciones desde sus
  rutas vigentes en el mismo escenario. Actualmente se precargan.

### Alta de estructura por API

La prueba integrada ahora crea el colegio, el producto, el grupo y el
contrato grupal mediante las rutas autenticadas del panel. Comprueba que
la asignación reutiliza el producto y que hay un solo viaje en PGlite.
El circuito financiero y el cierre volvieron a pasar. Se mantienen
como preparación de datos los suscriptores, la numeración inicial y las
opciones de financiación. La siguiente etapa debe convertir esos
preparativos en operaciones verificadas del escenario cuando exista una
ruta de alta confirmada.

### Suscriptores y financiación por API

Los dos suscriptores, las tres opciones de financiación y sus cronogramas
ya se guardan desde las rutas autenticadas en la misma prueba. El
circuito pasó de nuevo. La numeración inicial sigue usando un correlativo
ficticio, ya que en operación depende del Excel histórico.

### Firma y habilitación en el mismo escenario

La prueba genera un PDF ficticio y lo guarda en memoria. Rechaza
registrarlo como contrato firmado antes de la aprobación, valida que
repetir el registro no lo duplique y comprueba que conserva propuesta,
producto, dos suscriptores y tres planes. Después vuelve a habilitar el
mismo enlace de inscripción y recorre el alta, Caja y cierre de viaje.
Chrome pasó la suite integrada.

### Cartera y recibos

Se distingue deuda vencida, total de cuotas por vencer y próximas cuotas
del período. Los documentos de Caja, Atención y Mi viaje corresponden al
mismo cobro y contrato individual en el recorrido integrado. Pasaron
358 pruebas Node y las suites dirigidas Cuentas y Alta presencial. Los
requisitos H-05, H-13, H-14 y H-15 se verificaron localmente.

### Exportación financiera H-17

Atención exporta la cuenta grupal y el detalle individual con cuotas y
pagos recientes. Cartera exporta los resultados del filtro vigente.
Los tres CSV preservan los centavos y se verificaron en Chrome. El
exportador compartido se reutiliza desde Caja y su suite pasó.

### Liquidaciones y devoluciones H-04 y H-11

El estado grupal muestra las bajas ejecutadas, los saldos cancelados,
las devoluciones pendientes y las registradas por Caja. Atención puede
abrir las solicitudes autorizadas del contrato y ver su liquidación y
referencia de devolución. El CSV grupal incluye los mismos totales.
El circuito ficticio comprobó el cambio de pendiente a registrada sin
duplicar el reintegro en el saldo grupal.

### Integridad del contrato grupal

El escenario de extremo a extremo rechaza un segundo contrato con el
mismo código, verifica la fecha de firma y conserva servicios, condiciones
y fecha límite de pago. El intento de reemplazar servicios después de la
firma devuelve conflicto. Se cerraron D-05, D-07, D-08, D-09 y D-11 con
evidencia local. Fecha de viaje y numeración histórica siguen abiertas.

### Correlativos, fechas firmadas y condiciones versionadas

Dos operadores intentaron aprobar la misma ficha. Persistió un pasajero,
una cuenta, un contrato individual y un evento de aprobación. Una
aprobación con versión de plan vencida no consumió correlativos. El
código grupal y la serie histórica siguen pendientes de conciliación
con Excel. También se verificó la conservación de las fechas de salida
y regreso al editar el catálogo, el historial exacto de dos condiciones
financieras y el estado «Viaje finalizado» en Atención y en el portal.

### Diagnóstico de archivos históricos XLS, XLSX y CSV

El lector procesa los tres formatos con las cuatro tablas vigentes.
Probado con archivos binarios XLS y XLSX y un directorio de CSV
generados con datos ficticios. Conserva ceros iniciales, compara
centavos, detecta faltantes y rechaza CSV con codificación inválida.
Los tres formatos producen el mismo informe. No se cargaron datos
históricos. Queda contrastar originales y definir identidades antes de
una importación.

### Conciliación histórica sobre una copia local

La CLI verificó con datos ficticios que una copia PGlite restaurada conserva cuotas y cobros. Un cambio de un peso en el segundo vencimiento quedó identificado en el informe JSON. Falta conciliar los originales y verificar el respaldo operativo.

### Fecha de control de Liberados

La API bloquea la confirmación a 61 días de la salida y la habilita
al llegar a 60 días, con la fecha local de Córdoba. Prueba con contrato
ficticio en `student-benefits.test.js` (M-03). La matriz de 251 requisitos
queda en 144 verificadas, 12 sin verificar, 86 parciales y 9 faltantes.

### Pasajeros fuera de plan en Liberados

El panel de Liberados muestra cuántos pasajeros están suspendidos por mora o esperan rehabilitación de Caja. La cifra usa el mismo cálculo que Atención. Prueba con pagos ficticios y posterior rehabilitación en `student-delinquency.test.js`. Queda definir si esos estados afectan elegibilidad, cumplimiento grupal o asignación de cupos.

En Atención también se comprobó que la cola distingue suspensión y
rehabilitación pendiente, y retira el caso cuando Caja lo rehabilita (J-08).
La matriz queda en 145 verificadas, 10 sin verificar, 87 parciales y 9 faltantes.

### Historial de rehabilitaciones en Atención

Chequera y pagos muestra fecha, usuario, motivo y el incumplimiento
cubierto por cada rehabilitación de Caja. La prueba simula dos
rehabilitaciones tras anular y reponer un cobro y verifica el historial
individual. En Chrome, el agente de Atención pudo abrir el historial
desde la chequera. Queda registrar las transiciones automáticas (J-12).
La matriz queda en 145 verificadas, 9 sin verificar, 88 parciales y 9 faltantes.

### Baja voluntaria, cobros anteriores y suspensión por mora

Con dos pasajeros ficticios del mismo grupo se verificó que la baja voluntaria
conserva el pago y su imputación y que la decisión deja constancia del importe
cobrado (L-08). La suspensión del segundo pasajero conserva su inscripción activa
y no genera una solicitud de baja (L-14). Chrome aprobó las suites bajas y
atencion-mora. La matriz queda en 147 verificadas, 7 sin verificar, 88 parciales
y 9 faltantes.

### Regresión completa en Chrome y documentación del pasajero

Las 22 suites pasaron sobre el mismo código local. La primera corrida
aprobó 21 de 22. Se repitió admin-workspace con E2E_XLSX_PATH y aprobó
sus 81 casos, incluida la exportación. El mismo grupo ficticio llegó al
cierre del viaje con cobranzas, arqueo e historial conservados. Se
verificó la documentación del pasajero (E-06) con archivos ficticios,
revisión, visibilidad familiar y permisos de Atención. La matriz conserva
251 requisitos: 148 verificados, 6 sin verificar, 88 parciales y 9 faltantes.

### Adhesión y financiación en Mi viaje

Chrome verificó una nueva adhesión firmada desde el portal y vinculada al
contrato correcto (O-03), y la consulta del plan confirmado con sus importes
y segundo vencimiento (O-06). Pasaron los 20 casos de portal.e2e.js.
Se actualizaron 27 filas rezagadas de TAREAS-AUDITORIA con la evidencia
de la matriz, además de registrar estas dos verificaciones. La matriz
conserva 251 requisitos: 150 verificados, 4 sin verificar, 88 parciales y 9 faltantes.

### Fechas y cobros de Turismo e historial comercial

Chrome verificó que las fechas del paquete aparecen en el detalle público
y que el filtro incluye la fecha exacta de salida (B-08). Caja verificó
seña en USD, pago total por QR, filtros y comprobantes de Turismo (B-14).
La oportunidad conserva el contacto, la reunión y el cierre al recargar
(C-11). La matriz queda en 153 verificadas, 1 sin verificar, 88 parciales
y 9 faltantes.

### Reporte operativo

Chrome verificó el reporte de Operaciones con rol de Operaciones y salidas
ficticias. El reporte agrega ocupación por destino, filtra por colegio,
identifica documentación pendiente, conserva los filtros al volver desde
Logística y actualiza el aviso si cambian las fechas. Los importes quedan
reservados a los perfiles financieros. Pasaron los 3 casos de operaciones.e2e.js.
La matriz queda en 154 verificadas, 88 parciales y 9 faltantes.

### Reporte diario de Caja y política de reapertura

En Chrome se verificaron los cierres del día de Córdoba, la exclusión de otros
días, el arqueo por moneda y el CSV con ingresos por unidad y correcciones
posteriores. Pasaron los 9 casos de Caja (I-15). Para I-13 queda pendiente
confirmar la autorización y el tratamiento de los movimientos posteriores
al cierre. La matriz queda en 155 verificadas, 87 parciales y 9 faltantes.

### Conciliación manual de transferencias

Caja verifica importe y moneda, evita duplicar una referencia bancaria y
registra una sola auditoría ante reintentos. La anulación conserva la
referencia en el historial y retira el importe del resumen confirmado,
incluso tras reintentar la conciliación. Pasaron Caja en PostgreSQL temporal
y PGlite, y los 20 casos de Mi viaje en Chrome, incluido el comprobante
familiar y el CSV de conciliaciones (I-16). La matriz queda en
156 verificadas, 86 parciales y 9 faltantes.

### Retiros de efectivo de Caja

El formulario de egresos permite elegir Retiro de efectivo. El retiro
descuenta efectivo de su moneda y queda identificado en el turno y en el
arqueo, con referencia y usuario. La migración 0053 asigna Gasto a los
egresos existentes y conserva la lectura de arqueos anteriores. La prueba
verifica que un reintento no duplica el retiro y que el tipo no puede
cambiarse usando el mismo identificador. La matriz queda en 157 verificadas,
85 parciales y 9 faltantes.

### Desglose de retiros en el reporte de Caja

El reporte diario y su CSV muestran los retiros por moneda como subtotal
de los egresos. PostgreSQL temporal verificó un período con arqueos
antiguos, gastos y retiros, incluido el mismo total en distintas páginas.
Chrome aprobó los nueve casos de Caja y verificó el retiro exportado.
La matriz conserva 157 verificadas, 85 parciales y 9 faltantes.

### Imputación manual de abonos parciales y anticipados

El selector de Caja muestra el vencimiento y saldo de cada cuota. En Chrome
se imputó una parte de un cobro ficticio fechado antes del vencimiento,
se comprobó que solo bajó el saldo de la cuota y que, al anular, se
restauraron los saldos de la cuota y de la cuenta. Pasaron los nueve
casos de Caja. G-10 y G-11 siguen parciales hasta confirmar restricciones
por plan. La matriz conserva 157 verificadas, 85 parciales y 9 faltantes.

### Cupones impresos de la chequera

El PDF conserva su resumen al comienzo y agrega un cupón por cuota con
fechas, importes pactados, importe aplicado, saldo y contrato. Usa los
datos de la misma cuenta en Atención y Mi viaje. Se comprobó la descarga
con roles autorizados, la paginación y los importes con datos ficticios
(F-17). La matriz queda en 158 verificadas, 84 parciales y 9 faltantes.

### Historial de precios del plan

Administración puede consultar el precio, la versión, la fecha y el autor
en Planes, cuotas y saldos. La consulta reutiliza los eventos existentes,
conserva el borrador ante un error y no modifica las cuentas confirmadas.
En Chrome y PostgreSQL temporal se probaron dos versiones, el reintento,
el acceso sin sesión y el rechazo del perfil Caja (F-02). La matriz queda
en 159 verificadas, 83 parciales y 9 faltantes.

### Elección de financiación en la ficha de adhesión

La ficha muestra el importe total configurado junto a cada plan activo
del contrato, sin inventar importes en planes sin condiciones. En el
circuito ficticio se cotejaron las tres opciones con la firma grupal y
se verificó que la cuenta confirmada conserva la opción elegida y su
precio (F-04). El número de opciones sigue dependiendo del contrato.
La matriz queda en 160 verificadas, 82 parciales y 9 faltantes.

### Cuota inicial del plan

El editor identifica el concepto de la primera cuota. Se verificó una
cuota inicial de $40 y una segunda de $60,01 en la cuenta confirmada,
además del concepto en el primer cupón PDF. El anticipo separado del
plan sigue pendiente de definición por contrato. La matriz queda en
161 verificadas, 81 parciales y 9 faltantes.

### Historial completo en el CSV de cuenta individual

El CSV obtiene saldo, cuotas y todos los cobros desde la misma lectura
de base. Incluye anulaciones, referencias e identificadores, aunque el
panel solo muestre los 100 registros recientes. Chrome con PostgreSQL
temporal verificó un pasajero con 101 movimientos adicionales y comprobó
que se conservan el saldo y los movimientos más antiguos. H-03 queda
parcial por los cargos, ajustes y bonificaciones aún pendientes. La matriz
conserva 161 verificadas, 81 parciales y 9 faltantes.

### Liquidaciones y devoluciones en el CSV individual

La exportación incluye la revisión de la baja ejecutada, el saldo
cancelado, la retención y el estado de la devolución. Si Caja ya la
registró, se incluye su importe, fecha, medio, referencia y usuario.
Chrome verificó ambos estados con el mismo pasajero ficticio y el
cobro original conservado. H-03 sigue parcial por los demás cargos,
bonificaciones y ajustes. La matriz conserva 161 verificadas, 81 parciales
y 9 faltantes.

### Créditos de refinanciación en el CSV individual

El archivo identifica la versión de la cuenta y los cobros que se aplicaron
como crédito. En cada cuota distingue lo arrastrado de una imputación
directa, conservando el importe total aplicado. Chrome verificó dos cobros
ficticios, la revisión 2 y el saldo del nuevo plan. La matriz conserva
161 verificadas, 81 parciales y 9 faltantes.

### Detalle de cuentas en el CSV grupal

El CSV incluye el resumen del contrato y un renglón por cuenta confirmada
vigente. Comparten una lectura de la base y los mismos criterios de suma.
Se verificó que el saldo a favor de un pasajero no compensa la deuda de
otro y que una baja queda fuera del detalle vigente mientras su devolución
permanece en el resumen. La auditoría conserva 161 verificadas, 81 parciales
y 9 faltantes.

### Bajas y devoluciones en el detalle del contrato

El CSV grupal detalla cada baja ejecutada con su saldo cancelado y la
devolución pendiente o registrada, incluida la referencia y el usuario
de Caja cuando existe. El detalle y el resumen comparten los criterios
de suma y una lectura consistente de la base. La prueba usa una baja y
una devolución ficticias. La matriz conserva 161 verificadas, 81 parciales
y 9 faltantes.

### Directorio de sucursales

Configuración incorpora Sucursales para Administración. El directorio
permite alta, edición, búsqueda e inactivación y registra la autoría. La
prueba de navegador comprobó persistencia, filtros, permisos, conflictos
de edición y duplicados en PostgreSQL temporal. El alta de sucursales
es un directorio compartido; la asignación de operaciones y turnos se
definirá cuando exista una regla de negocio. La migración 0054 quedó
verificada en local. La matriz queda en 162 verificadas, 81 parciales
y 8 faltantes.

### Buscador del panel por unidad y perfil

El botón de búsqueda consulta los módulos permitidos para la unidad
activa y abre sus rutas existentes. Chrome verificó un pasajero, un
proveedor, el cobro exacto de Turismo y que Ventas solo consulta
Oportunidades y Productos. La regresión del encabezado pasó en
escritorio y móvil. La matriz queda en 163 verificadas, 81 parciales
y 7 faltantes.

### Recordatorios internos de Atención

Las notas presenciales admiten una fecha opcional de seguimiento. Atención
ve los recordatorios programados y un contador de los que requieren
atención hoy, incluidos vencidos. Se comprobó con datos ficticios que los
reintentos conservan una sola nota y un solo recordatorio, y que al
completarlo desaparece de pendientes sin perder la nota. El seguimiento
sigue siendo presencial. Migración 0055 verificada en local. La matriz
queda en 164 verificadas, 81 parciales y 6 faltantes.

### Consulta de Liberados

- La proyección consulta juntas las cuotas y las imputaciones de las cuentas
  candidatas. Conserva la evaluación de mora y rehabilitación de Caja.
- PostgreSQL temporal comprobó una sola consulta de cuotas para dos cuentas,
  una sola lectura de reglas y los mismos conteos antes y después de la
  rehabilitación. La regresión general aprobó 364 pruebas.


### Selector y navegación por unidad

Chrome y PostgreSQL temporal verificaron el cambio desde el encabezado,
la persistencia tras recargar y las rutas de ambas unidades. El vendedor
solo vio su navegación estudiantil y las API mantuvieron sus permisos.
Se verificaron A-02 y A-03. La matriz conserva 251 requisitos y queda en
166 verificados en local, 79 parciales y 6 faltantes.

### Ventas presenciales de Turismo Tradicional

- Chrome reprodujo un cambio de foco al entrar desde el menú. El encabezado
  del contenido ahora cede el foco si la pantalla ya lo asignó.
- Clientes, Ventas y Pagos abren sus secciones del mismo registro de Caja.
  La suite de Caja cubrió seña, pago total, paquete de catálogo y descripción
  manual. Los requisitos B-11 y B-13 conservan evidencia verificable y el
  alcance de módulos independientes sigue pendiente de confirmación.

### Estado del sistema en Configuración

Administración puede actualizar la consulta en el panel. Si falla, la
pantalla retira los datos de la comprobación anterior y permite reintentar.
Chrome comprobó la recuperación de cuentas y conteos tras el fallo,
además de los 81 casos de la suite del panel. A-09 sigue parcial mientras
queden ajustes administrativos pendientes.

### Vencimientos en Seguimiento de mora

Atención ve ambas fechas de la cuota impaga más antigua en el listado.
Chrome comprobó que se muestran $268.000 como segundo importe pactado y
$248.000 como saldo vencido del ejemplo. PostgreSQL temporal conservó la
suspensión a diez días hábiles y la rehabilitación de Caja. J-02 sigue
parcial por la definición comercial pendiente del devengamiento.


### Creación de la cuenta en la aprobación de la ficha

Las 22 pruebas de Atención pasaron en PostgreSQL temporal. La aprobación
concurrente creó un solo pasajero y una cuenta de 24 cuotas. Un plan
desactualizado revirtió la transacción. En Chrome se aprobó una ficha,
se descargó la chequera, Caja cobró y el mismo grupo llegó al cierre del
viaje. Se corrigió la búsqueda ambigua de la prueba después de incorporar
el buscador global. E-14 queda verificado y la matriz registra 167
verificados, 78 parciales y 6 faltantes.

### Informes de errores de migración histórica

La CLI valida la estructura del archivo antes de abrir la copia local.
Con `--informe` guarda el primer error estructural con su ubicación y
motivo, omite los valores de la hoja y conserva el código de salida 1.
Pasaron las diez pruebas de previsualización y conciliación ficticia,
incluidas XLS, XLSX y CSV. Q-14 sigue parcial hasta verificar los originales
y una carga autorizada.

### Cierre de Caja bajo solicitudes simultáneas

En PostgreSQL temporal, dos solicitudes equivalentes devolvieron el
mismo arqueo y dejaron un único evento de cierre. Cambiar el conteo o la
observación en el reintento devolvió 409. También pasó la carrera entre
cobro y cierre y los nueve casos de Caja en Chrome, incluida la pérdida
de la respuesta del cierre. Se amplió la evidencia de I-09.

### Precio y condiciones de la refinanciación

El historial muestra quién registró la decisión, la fecha y el cronograma
autorizado con ambos vencimientos. Las pruebas locales comprobaron que la
cuenta usa la versión autorizada después de cambiar el catálogo, y que un
nuevo cobro exige revisar la autorización. K-04 queda verificado. K-09
conserva pendiente el requisito documental definitivo. La matriz registra
168 verificados, 77 parciales y 6 faltantes.

### Evidencia de las revisiones de baja

Atención puede pasar de la solicitud al contrato y ver la cláusula y la
autorización de cada revisión anterior. Chrome verificó un pedido escrito,
dos revisiones aprobadas, la ejecución de la última y una única devolución
asentada en Caja. La fuente definitiva del pedido y las cláusulas reales
siguen pendientes de cotejo.

### Historial de recordatorios de Atención

La agenda permite volver a consultar los recordatorios realizados, con el
operador, la fecha y el vínculo a la nota. Chrome y PostgreSQL temporal
comprobaron que el recordatorio sale de pendientes, aparece en Realizados
y conserva su estado después de recargar. El contador de vencidos y del día
excluye los completados. J-06 sigue parcial por los avisos automáticos.

### Cuotas saldadas y rehabilitación en Atención

El conteo de cuentas con cuotas vencidas ahora incluye solo pasajeros
activos. En el seguimiento, una cuenta sin cuotas vencidas que aún
requiere intervención indica «Rehabilitación pendiente de Caja».
Chrome y PostgreSQL temporal verificaron el pago de la cuota vencida,
el cambio de estado y la reversión del cobro ficticio. Se amplió la
evidencia de J-08; los avisos automáticos siguen pendientes.

### Cobertura del calendario de mora

La configuración por contrato identifica por separado el vencimiento
impago más antiguo sin cobertura y el próximo vencimiento sin cobertura.
PostgreSQL temporal comprobó que guardar la regla elimina el aviso cuando
cubre el plazo. Pasaron los 15 casos de Cuentas en Chrome y las dos pruebas
de mora. J-11 queda verificado. La matriz registra 169 verificados, 76
parciales y 6 faltantes. Quedan por confirmar los calendarios reales.

### Fecha y versión del cálculo confirmado de Liberados

La ficha muestra la fecha de corte de los datos y la versión de la regla
del cálculo confirmado. Si un registro anterior carece del conteo de
pasajeros fuera de plan, se muestra «Sin datos». Chrome comprobó que
reprogramar una salida cambia la proyección y conserva el cálculo, el cupo
y la asignación. La evidencia queda en M-05.

### Cuenta del pasajero con cupo liberado

Atención puede abrir la chequera y los pagos de un pasajero desde su
asignación en Liberados. Chrome comprobó el vínculo al cobro original
y que la asignación conserva un único movimiento registrado. M-11
sigue parcial hasta definir el tratamiento financiero del beneficio.

### Conciliación de la auditoría y regresión general

Se cotejaron los 251 requisitos de la matriz y del reparto de equipos
con las filas correspondientes del registro de tareas. El selector de
unidad y la navegación independiente ya figuraban como verificados en
la matriz y ahora coinciden con el reparto. Se incorporó evidencia de
Liberados y de los recordatorios de Atención. La revisión conserva 169
verificados, 76 parciales y 6 faltantes. La regresión general local
aprobó 365 pruebas con PostgreSQL temporal.

### Regresión de navegador de la rama integrada

Las 22 suites de Chrome aprobaron en el código de `fcf2129`, con PGlite
o PostgreSQL temporal según la suite y con datos ficticios. Se volvió a
recorrer el mismo grupo desde Comercial hasta el cierre del viaje,
incluidos el arqueo, la conciliación, la refinanciación, la baja y
devolución, Liberados y el recibo en Mi viaje. Las adaptaciones del
PR #83 permanecen en el commit local `61b52d5` y sus escenarios
continúan pasando. La matriz conserva 169 verificados, 76 parciales
y 6 faltantes.

### Historial paginado de pagos individuales

Atención puede consultar pagos más antiguos desde la chequera. Chrome
verificó el paso al segundo tramo y el regreso con 101 movimientos
ficticios. El CSV conserva su consulta completa. Amplía la evidencia de
H-03, que sigue parcial hasta completar los demás movimientos financieros.

### Anulaciones en el historial de Atención

La chequera muestra el motivo y el operador cuando Caja anula un cobro.
Las suites locales de Atención y portal pasaron. La prueba confirma que
la consulta compartida con las familias conserva únicamente los campos
de pago. Esto amplía la evidencia de movimientos financieros de H-03.

### Anulaciones en el CSV de la cuenta individual

El CSV interno incluye motivo y operador de cada anulación. Las pruebas
de Chrome comprobaron los datos de una anulación ficticia y las columnas
vacías en cobros confirmados. Pasaron Atención, Refinanciación y Bajas.

### Navegación entre la cuenta individual y la grupal

Atención puede abrir la cuenta del contrato desde la chequera y volver
al pasajero desde esa cuenta grupal. Chrome y PostgreSQL temporal
comprobaron la ida, la vuelta y la descarga del CSV del grupo.
Pasaron los 15 casos de Cuentas.

### Cobros sin imputar en la cuenta grupal

En la cuenta grupal se muestra cuánto de lo cobrado sigue sin imputar a
cuotas. El CSV incluye el importe grupal y por cuenta vigente. Un ejemplo
de 125 pesos sin imputar y 5 pesos a favor comprobó que los indicadores
representan conceptos distintos y que la deuda grupal conserva su importe.
Pasaron Cuentas, Refinanciación y Bajas en Chrome.

### Restauración en PostgreSQL temporal

La prueba de respaldo corre tanto con PGlite como con pg_dump y pg_restore
en un clúster descartable. En ambos entornos recuperó chequera, recibos,
cierre, conciliación, ficha médica y recordatorios pendientes y realizados.
Completar un recordatorio en la copia conservó su estado en el origen.
Q-15 sigue parcial hasta verificar el respaldo operativo.

### Cuentas con cobros sin imputar por contrato

El aviso del estado grupal abre los pasajeros con cobros sin imputar del
contrato seleccionado. El enlace general también usa el identificador
del contrato como filtro. Chrome comprobó que aparece la cuenta con un
cobro pendiente de asignar, que la cuenta ya imputada queda fuera y que
el resultado abre su chequera. Pasaron los 15 casos de Cuentas.

### Historial paginado de transferencias

Caja puede revisar transferencias más allá de los primeros 100
movimientos. Se conservan los filtros al avanzar y volver. Los totales
conciliados siguen calculándose sobre toda la búsqueda. La prueba
de Chrome cargó 101 transferencias ficticias y verificó ambas páginas.
Pasaron los diez casos de Caja.

### Total pendiente de conciliación

Caja muestra el importe recibido y la cantidad de transferencias
pendientes por moneda, calculados sobre toda la búsqueda. Chrome
verificó que la segunda página, con un solo movimiento visible,
conserva el total de los 101 movimientos ficticios.

### Mora con feriados consecutivos y cambio de calendario

PGlite y PostgreSQL temporal comprobaron que una cuota ficticia que vence
el 19 de junio de 2024 conserva sus diez días hábiles aunque el calendario
siguiente defina otro plazo. Se excluyen los feriados consecutivos y el
fin de semana. Al 5 de julio todavía admite pago dentro del plazo y el
6 pasa a suspendida si sigue impaga.

### Cartera financiera por colegio

El nombre del colegio abre la cartera del establecimiento con un
filtro exacto por identificador y conserva el período. La búsqueda
sigue disponible dentro del colegio. Chrome y PostgreSQL temporal
comprobaron el enlace, la exclusión de un identificador ajeno y
el regreso a todos los colegios. Pasaron los 15 casos de Cuentas.

### Totales de la cartera filtrada

La cartera muestra totales exactos por moneda para el conjunto filtrado.
Se separan los cobros del período, el saldo actual, las cuotas vencidas,
el total por vencer y las cuotas próximas del período. Chrome verificó
los importes al combinar colegio, temporada y fechas. Pasaron los 15
casos de Cuentas.

### Seguimiento de mora desde la cartera

El contador de cuentas con cuotas vencidas abre el seguimiento del
contrato exacto. Atención conserva ese filtro al buscar y al avanzar de
página. Chrome y PostgreSQL temporal comprobaron el acceso desde la
cartera, la búsqueda por pasajero y la exclusión de otro contrato.

### Lectura de reglas en el seguimiento de mora

El listado de Atención reutiliza el calendario para todos los pasajeros
de un contrato dentro de la misma consulta. PostgreSQL temporal confirmó
una única lectura de reglas al evaluar dos cuentas, con ambos casos
presentes en el resultado.

### Regresión después de los cambios de Cartera, Caja y Atención

La regresión detectó que la prueba de Villa Carlos Paz esperaba la
respuesta de cuenta grupal anterior. La expectativa ahora verifica
también el importe sin imputar. Pasaron 365 pruebas de la regresión
general y los cinco casos del circuito de alta presencial en Chrome
y PostgreSQL temporal. Se actualizó la evidencia de movimientos,
conciliaciones y reportes en la matriz. Se conservan 251 requisitos.

### Exportación de movimientos de cartera

La cartera ofrece un CSV de refinanciaciones, devoluciones y cupos
liberados con los filtros activos. La descarga identifica los conteos
actuales y los movimientos del período. El circuito del mismo grupo en
Chrome y PostgreSQL temporal comprobó una refinanciación aplicada,
una devolución de 25 pesos y cuatro cupos confirmados con uno asignado.

### Cobros reemplazados después de autorizar una refinanciación

Las autorizaciones nuevas guardan una huella de la cuenta y de los
cobros confirmados. Si se reemplaza un cobro por otro del mismo importe,
Atención muestra que la cuenta cambió y la API exige revisar la
autorización. Las solicitudes anteriores conservan el control por
importes. Pasaron Refinanciación y el circuito de alta presencial.

### Ensayo de actualización desde 0051

PostgreSQL temporal aplicó 0052 a 0055 sobre una base con datos
ficticios ya existentes en 0051. La prueba conservó una cuenta con
cuotas, una nota de Atención, una salida y el arqueo de un turno
cerrado. El egreso anterior se mantuvo clasificado como gasto y
las tablas nuevas de Sucursales y Recordatorios tienen RLS habilitada.

### Segundo vencimiento ante pago y anulación

PostgreSQL temporal verificó que al imputar el principal completo
desaparece el recargo de la simulación y que anular el cobro restaura
la proyección original. La API operativa vuelve al saldo principal
sin incorporar el recargo simulado. Pasaron 16 pruebas de Cuentas y
del segundo vencimiento. Sigue pendiente la regla de contabilización.

### Alerta interna de suspensión próxima

Seguimiento de mora resalta las suspensiones previstas dentro de los
próximos tres días calendario, según la fecha de Córdoba del servidor.
La fecha de suspensión proviene de la regla de días hábiles del contrato.
Chrome verificó el aviso para el día siguiente. Pasaron las suites de
Atención y Bajas. Quedan pendientes los avisos automáticos fuera del panel.

### Duplicados por escritura del medio de cobro

La previsualización y el contraste normalizan del mismo modo el medio
de pago. Un par ficticio con «Mercado Pago» y «mercado_pago» queda para
revisión y fuera del total confirmado al coincidir los demás campos.
El contraste por cuota ya identifica una imputación distinta aunque
coincida el total del contrato. Pasaron las 11 pruebas históricas.

### Conciliación histórica con copia local

El cotejo de XLS, XLSX y CSV compara contrato, pasajero, grupo, viaje,
numeraciones opcionales, los dos vencimientos, cobros e imputaciones.
La prueba restaura una copia ficticia y verifica que el archivo y la
copia permanezcan intactos. En la planilla detecta numeraciones
incompatibles y contratos asignados a varios grupos. También señala
cuentas vigentes omitidas si el padrón se declara completo.
Pasaron las 13 pruebas históricas sobre el commit `a4e8acb`.
La conciliación de originales autorizados sigue pendiente en Q-01 a Q-10
y Q-13 a Q-15.

La regresión general del mismo código aprobó 367 pruebas. El caso
condicionado a PostgreSQL nativo se ejecutó después con el clúster
temporal, junto con la prueba de restauración. Pasaron ambas y quedó
verificada la conservación de datos de 0051 al aplicar 0052–0055.

La nueva ejecución en Chrome volvió a pasar el circuito de
`alta-presencial.e2e.js`. El mismo grupo conservó sus dos pasajeros,
sus cuentas y el historial del cierre del viaje.

La suite de panel pasó sus 81 casos en Chrome, incluida la descarga con
las columnas reales y el filtrado de pasajeros. Se usó la copia local de
`xlsx.full.min.js` 0.18.5 con el mismo SHA-384 de `admin/index.html`.

En la regresión de navegador, 21 suites aprobaron en la primera pasada.
La única pendiente fue `admin-workspace` por la configuración XLSX.
Su repetición con la biblioteca correcta aprobó los 81 casos, lo que
acredita las 22 suites sobre el mismo código en dos ejecuciones.

### Reintento sobre un cierre histórico

Un cierre antiguo sin efectivo contado devuelve el conflicto de Caja ya
cerrada y conserva el arqueo histórico. La prueba de Caja en PostgreSQL
temporal verificó ese caso y el reintento simultáneo de un cierre vigente.

### Actualización de propuestas comerciales

PostgreSQL temporal verificó la actualización de 0051 a 0056 con una
propuesta ficticia previamente autorizada. La revisión original conservó
sus condiciones y su autorización. Ventas pudo crear una segunda revisión
con precio en centavos. La cuenta confirmada, su arqueo histórico y los
demás datos de la prueba de actualización conservaron sus valores.

La regresión general del commit `29b9bbc` pasó 369 pruebas sin omisiones,
con los clústeres PostgreSQL temporales habilitados. La prueba de Alta
presencial en Chrome verificó además que Atención puede consultar el
importe registrado al firmar el contrato grupal del mismo escenario.

La actualización de 0051 a 0057 en PostgreSQL temporal conservó una
solicitud escrita anterior con su autor, motivo y estado. Chrome
comprobó que una descarga con otro pasajero devuelve 404 y que el
vínculo al original queda protegido por el historial de la base.
Pasaron Bajas y el circuito de Alta presencial hasta el cierre.

### Historial de estados observados de mora

La ruta autenticada de Administración
`POST /api/admin/finanzas/mora/pasajeros/:id/observar` guarda el estado
calculado y la fecha de observación. Atención consulta ese historial en
la chequera. Dos observaciones simultáneas del mismo estado guardan
una sola fila. Los estados observados no cambian el cálculo de mora ni
generan cobros o avisos. Con `EAA_MORA_HISTORIAL_AUTOMATICO=true` y
la base habilitada, el servidor realiza una pasada al iniciar y luego
cada 15 minutos. Por defecto la captura está desactivada. PostgreSQL
temporal verificó que la pasada es repetible, conserva el saldo y
registra el paso a inactivo una sola vez. La prueba del servidor
confirma la frecuencia, evita solapamientos y detiene el programador
al cerrar. Los cambios ocurridos entre pasadas requieren registrarse
también cuando se aplica la operación que los origina.

La regresión detectó un índice faltante para la clave foránea compuesta
del escrito de baja. La migración 0060 agrega ese índice y la prueba
de cobertura de claves foráneas pasó sobre la secuencia final.

### Proveedores de la ficha logística

Operaciones reutiliza el catálogo de proveedores para vincular
transporte y alojamiento. Cada revisión conserva el ID y el nombre
registrado del proveedor. Chrome con PostgreSQL temporal verificó
que cambiar o desactivar el proveedor conserva la revisión previa
y permite seguir editando una salida que ya lo tenía asignado.
Migración 0062 probada en local.

### Nueva verificación del circuito integral

El mismo grupo ficticio conserva el control de Liberados, la confirmación y el cupo asignado después del cierre. Chrome y PostgreSQL temporal verificaron el recorrido integral con esa comprobación adicional. La suite de Caja aprobó sus 11 escenarios en PGlite. La suite general con PostgreSQL temporal registró 369 pruebas aprobadas y 3 omitidas. La auditoría mantiene 208 requisitos verificados de 251.

### Integridad de la auditoría y regresión local

El cotejo por posición y nombre conserva los 251 requisitos de la auditoría inicial. Los 133 elementos del registro de finalización coinciden con su requisito y estado en la matriz vigente. El repositorio tiene 69 migraciones consecutivas, de 0001 a 0069. Esta comprobación corresponde al repositorio local.

La regresión detectó una expectativa desactualizada en la cuenta grupal del escenario Villa Carlos Paz. La prueba ahora comprueba que retenciones y cobros sin distribuir valen cero cuando no hay bajas. Con PostgreSQL temporal y la biblioteca de Excel local se aprobaron las 373 pruebas de `npm run check`.

Para reproducir la prueba de exportación en Chrome, `E2E_XLSX_PATH` debe apuntar al archivo `dist/xlsx.full.min.js` de la biblioteca local. Para las pruebas de importación, `EAA_XLSX_PATH` apunta al módulo de Node.

La corrida de Chrome aprobó 20 suites. El panel se repitió con la biblioteca de exportación y aprobó sus 83 casos. En Refinanciación la prueba todavía esperaba que la marca de crédito arrastrado fuera la última columna del CSV. Se actualizó para comprobar también el importe vigente de cada cobro arrastrado y aprobó al repetirla. Las 22 suites cuentan con una ejecución aprobada en esta etapa, incluidas Caja y la del mismo grupo ficticio hasta el cierre del viaje.

### Regresión después de numeración, cotejo y avisos de Atención

Aprobaron 373 pruebas generales con PostgreSQL temporal y la biblioteca local de Excel. La corrida de Chrome aprobó 21 suites y encontró una lectura durante el redibujado del reporte de Operaciones. La prueba ahora espera la fila filtrada y lee sus tres celdas juntas. Operaciones aprobó al repetirse en PostgreSQL temporal, por lo que las 22 suites tienen una ejecución aprobada en esta etapa. La restauración ampliada también aprobó por separado. Los 209 requisitos verificados, 37 parciales y 5 faltantes siguen registrados en la matriz.


### Correcciones locales con agentes aislados

Tres agentes trabajaron desde el commit común aa041e5 en ramas y worktrees
separados. Se revisaron sus commits antes de incorporarlos a desarrollo.
Se conservaron los cambios simultáneos presentes en la copia de integración.

- Comercial y Liberados admiten los contratos estudiantiles de viajes mixtos.
  Las pruebas rechazan el vínculo de un contrato de turismo tradicional y
  conservan las reglas explícitas del contrato para calcular Liberados.
- El menú asigna las rutas alternativas al perfil correspondiente. Chrome
  verificó Atención y Caja con los enlaces de sus áreas y sin errores JavaScript.
- Caja recupera créditos confirmados disponibles aunque el cobro quede fuera
  de los cien últimos movimientos. La prueba HTTP cubre reparto parcial,
  reintento, cuota ajena, agotamiento, anulación y refinanciación. PGlite,
  PostgreSQL temporal y Chrome verificaron el caso. La suite de Caja aprobó
  doce comprobaciones en Chrome.
- La cuenta grupal histórica detecta fórmulas y errores de Excel antes de
  usar sus resultados. El diagnóstico indica hoja, fila y celda. Las pruebas
  con XLS y XLSX ficticios conservaron intacta la fuente.

Los 251 requisitos originales se conservan en el mismo orden. La matriz
mantiene 209 verificados, 37 parciales y 5 faltantes. Estas correcciones
amplían la evidencia de circuitos existentes. Las reglas comerciales y la
aceptación de los históricos continúan pendientes.


### Integración verificada de créditos y repartos históricos

La columna opcional `pago_imputaciones` de PAGOS permite cotejar el reparto
explícito de un cobro entre varias cuotas. Sus elementos indican cuota_numero,
monto decimal como texto y revision_anterior opcional. Al usarla quedan
vacías cuota_asociada y cuota_revision_anterior. Se admite remanente y se
rechazan cuotas repetidas dentro de la misma revisión, montos superiores
al cobro y JSON inválido. La plantilla incluye el formato y sus límites.
Las 21 pruebas históricas verificaron reparto, orden, revisión anterior,
anulación y una diferencia de un centavo, con compatibilidad de la fuente
anterior. La aplicación integral de archivos históricos continúa pendiente.

La copia fija c6c7a4f aprobó 383 pruebas generales, con una omitida de
migraciones que requiere PostgreSQL temporal. Caja y el recorrido del grupo
ficticio hasta el cierre aprobaron en Chrome desde esa copia. La nueva demo
está en http://localhost:54583/admin/#/admin/caja, con acceso libre local y
datos ficticios en memoria. Chrome verificó la pantalla sin errores JavaScript.
Los estados de la matriz se conservan. No se agregaron migraciones en esta etapa.


### Gestión de cuentas e importación aplicada en copia local

Usuarios permite administrar el nombre y la habilitación de las seis cuentas
configuradas, con versión, auditoría y revocación de sesiones. La reactivación
requiere un nuevo ingreso y Admin permanece habilitado. El cambio de nombre
de la propia cuenta también cierra su sesión. Las credenciales y los perfiles
efectivos conservan su configuración del servidor. PGlite, PostgreSQL temporal
y Chrome verificaron el recorrido y sus límites por perfil. A-05 conserva
pendiente la provisión de nuevas cuentas. A-06 conserva pendiente la definición
de los perfiles adicionales y la administración de sus asignaciones.

El nuevo scripts/aplicar-historicos-local.js aplica una plantilla sobre una
copia PGlite y publica otra copia, con cotejo antes del commit, transacción de
lote, reintento idempotente, huella de la fuente y publicación exclusiva de
archivos. El ensayo ficticio verificó cuentas, cuotas, cobros confirmados y
anulados, imputaciones repartidas, chequera PDF y conciliación posterior.
Los fallos tardíos revierten todo el lote. Un fallo de publicación retira las
salidas nuevas. Los archivos originales se conservaron byte a byte.

La aplicación exige pasajeros, contratos y planes activos ya existentes,
coincidencia exacta del calendario y total, DNI y ARS. La fuente no contiene
información para reconstruir revisiones anteriores. La restricción vigente
de pagos en divisas exige una sesión de Caja y la tabla de cobros admite
solo confirmado y anulado. Esos casos se rechazan. El informe JSON se
publica en éxito y los errores se informan por stdout. Las tareas Q conservan
su alcance pendiente de históricos completos y aceptación de los originales.

Los 251 requisitos originales se conservan. El corte posterior a Usuarios
registra 209 verificados, 37 parciales y 5 faltantes. La verificación general
de la integración aprobó 401 pruebas con una omitida. Las nueve pruebas de
Usuarios y restauración en PostgreSQL temporal pasaron por separado.


### Verificación consolidada de la etapa paralela

Se reunieron los avances simultáneos de la rama de desarrollo con Usuarios
y la aplicación histórica local. Los cruces de documentación se resolvieron
conservando la evidencia de ambos lados. La provisión de nuevas identidades
y la asignación de perfiles continúan pendientes, por lo que A-05 y A-06
conservan estado parcial.

El aplicador y el cotejo admiten ahora el calendario anterior con segundo
vencimiento y sin campo de recargo, interpretándolo como cero, igual que la
cuenta vigente. El ensayo verifica importación, chequera y reintento. Las
33 pruebas históricas pasaron.

La versión consolidada aprobó 402 pruebas generales, con una omitida por
necesitar PostgreSQL temporal. Las nueve pruebas de Usuarios y restauración
pasaron en PostgreSQL temporal. Se verificaron las 23 suites de Chrome antes
de reunir los cambios simultáneos y se repitieron Panel, Cuentas y Mora
sobre la versión consolidada, con 3 de 3 suites aprobadas. Usuarios abre
con seis cuentas y sin errores JavaScript en la nueva demo local.

Demo de esta etapa, con datos ficticios en memoria y acceso local directo:
http://localhost:59133/admin/#/admin/configuracion?vista=usuarios

La rama de entrega local es agustin/paralelo-etapa2. La matriz mantiene los
251 requisitos originales, con 209 verificados, 37 parciales y 5 faltantes.


### Perfiles efectivos, informes de error y conciliación histórica

La migración 0073 agrega perfil_asignado opcional a las cuentas existentes.
El valor ausente conserva el perfil del servidor. Administración puede
asignar Agencia, Atención, Caja, Vendedor u Operaciones a los agentes,
y volver al perfil del servidor. El cambio revoca las sesiones. La API y
la restricción de la base impiden elevar un agente a Administración.
Comercial usa los vendedores efectivos habilitados, conservando el
historial de las oportunidades. La lectura de metadatos funciona antes
de aplicar 0073. Una asignación que requiere esa columna devuelve 503
hasta disponer del esquema. Esta migración se ensayó solo en local.

El CLI de aplicación guarda los diagnósticos de error en el informe nuevo
solicitado, con permisos 0600 y contenido igual a stdout. Si el informe
no puede guardarse, conserva el motivo principal y marca el fallo del
informe. Las pruebas preservan los originales y evitan publicar una copia
parcial. También verifican la copia importada a través de la API de Caja.

La fuente histórica admite cuenta y referencia de extracto junto a fecha
de acreditación. El lote local conserva esa conciliación, incluso después
de anular el cobro, y rechaza referencias bancarias duplicadas. El cotejo
usa el importe y la moneda recibidos de una conversión ya existente y
el mismo criterio de igualdad de referencias que Caja. Las diferencias
se informan sin publicar los valores bancarios.

La versión consolidada aprobó 412 pruebas generales con una omitida.
PostgreSQL temporal aprobó las 13 pruebas de Usuarios, Perfiles y
restauración. Chrome aprobó cuatro suites finales de Caja, recorrido del
grupo ficticio hasta el cierre, Perfiles y Usuarios. En la integración previa
también pasaron Panel y Comercial. El panel se repitió en forma aislada
tras un timeout de navegación y aprobó sus 86 comprobaciones.

La demo actualizada está en
http://localhost:65115/admin/#/admin/configuracion?vista=usuarios
con acceso local directo y datos ficticios en memoria. La lectura del
formulario mostró los cinco perfiles y la opción del servidor, sin errores
JavaScript. La rama local de entrega es agustin/paralelo-etapa2.

Los 251 requisitos originales conservan su orden y sus estados. La matriz
mantiene 209 verificados, 37 parciales y 5 faltantes. La provisión de nuevas
identidades, los perfiles adicionales y la aceptación de los originales
conservan sus dependencias documentadas.

### Copia local de revisión de la rama integrada

Se fijó la copia `el-angel-azul-integrado` en a7d40f3 dentro del espacio de
trabajo. La rama de desarrollo sigue separada. La instalación sin red
detectó una dependencia ausente en la caché y la copia reutiliza las
dependencias instaladas de la misma versión del archivo de bloqueo.
El panel de prueba usa `PORT=0 npm run dev -- --libre --mora`, un puerto
local y una base en memoria con pasajeros ficticios. La copia incluye
perfiles, migraciones hasta 0073, arqueos históricos y los cambios del
PR #83 cotejados en la auditoría.

### Consulta documental del contingente

El control previo agrupa los documentos una sola vez por pasajero antes
de evaluar los requisitos. Conserva la consulta financiera compartida y
las restricciones de privacidad del listado. Pasaron 14 pruebas de la
API y cuatro casos de Operaciones en Chrome con PostgreSQL temporal.

En PostgreSQL temporal se comparó e2e0fb9 con su padre sobre la misma
base ficticia de 903 pasajeros y 3.600 documentos agregados. Diez
mediciones por versión, alternando el orden tras un calentamiento, dieron
medianas de 32,3 ms antes y 8,5 ms después. Las respuestas coincidieron
íntegramente. La medición abarca la función de listado, sin red HTTP ni
renderizado del navegador. Solo la cuenta de la demo tenía financiación.

Chrome en la copia local a7d40f3, a 1440 × 900 y con la sesión ya abierta,
midió siete cambios de ruta por sector después de una vuelta inicial.
Medianas hasta el encabezado visible: Caja 4 ms, Seguimiento de mora
27 ms y Reporte operativo 26 ms. Máximos: 7, 28 y 28 ms. Se observaron
33 respuestas de API sin errores y ningún error de JavaScript. La
medición cubre la transición del panel, no la carga completa de cada
tabla ni la latencia de Hostinger.

En una segunda corrida de Chrome con la misma demo, cada cambio esperó
una respuesta 200 de su API y la aparición del formulario de apertura,
la tabla o estado vacío de Mora, o la lista de salidas. Las medianas de
siete cambios por sector fueron 10,4 ms para Caja, 12,5 ms para Mora y
11,7 ms para Operaciones. Los máximos fueron 27,3, 14,5 y 13,9 ms. Son
corridas independientes sobre una base en memoria con pocos registros.

### Regresión financiera en PostgreSQL temporal

Cuentas, Bajas y Liberados pasaron con PostgreSQL temporal. Caja y
Refinanciación usaban PGlite aunque se indicara el entorno de PostgreSQL.
Los dos guiones ahora admiten la misma opción que Cuentas. La repetición
aprobó 12 casos de Caja y el caso de Refinanciación en Chrome y
PostgreSQL temporal. Se conservó el modo PGlite por defecto.

La regresión de 6a78db6 aprobó 413 pruebas sin fallos ni omisiones, con
los formatos históricos y el PostgreSQL temporal habilitados. La
automatización de Caja sigue a la espera de elegir entre el resumen
diario para Administración y un aviso interno por turno sin cerrar, o
definir otra tarea. El arqueo permanece a cargo del cajero.

La restauración con PostgreSQL temporal preservó la asignación de perfil
y la versión de la cuenta administrativa ficticia. Al quitar la asignación
en la copia, recuperó su perfil configurado en el servidor y el origen
conservó su perfil anterior. Pasaron las dos pruebas de restauración y
migración.

La actualización 0073 conservó el aislamiento por fila de la tabla de
usuarios. Dos roles ficticios sin privilegios de propietario, con permisos
temporales de consulta y actualización, no vieron ni modificaron filas.
Los roles y permisos de prueba se revirtieron al terminar la transacción.
Pasaron las cuatro pruebas de perfiles en PostgreSQL temporal.

La API también invalida una sesión previa cuando el perfil cambia por una
escritura persistida fuera de su propio controlador HTTP. Tras ingresar
con una sesión nueva, el usuario ficticio de Caja pasó a Comercial y
recibió 403 al intentar abrir Caja. Pasaron las cinco pruebas de perfiles
en PostgreSQL temporal.

El importador local rechaza el respaldo de salida y el informe dentro de
la carpeta CSV de origen, incluso si el destino usa un enlace a esa
carpeta. La prueba verificó que la carpeta quedó intacta. Pasaron las
cinco pruebas de aplicación y restauración local.

El Excel de Reservas suma reservas y plazas por destino y estado usando
las filas filtradas producidas por el servidor. Chrome y PostgreSQL
temporal verificaron la hoja Destinos junto al detalle, el CSV y la
fecha de corte registrada en Auditoría.

Los reportes de Comercial y Operaciones muestran la fecha de corte del
servidor en hora de Córdoba, también cuando el filtro no devuelve filas.
Pasaron ambas suites de Chrome con las exportaciones CSV y Excel.

Los reportes prueban la disponibilidad de Excel antes de pedir el archivo
al servidor. Cuando falta la biblioteca, Operaciones muestra el aviso y
la auditoría no suma una exportación. Comercial, Operaciones y Reservas
aprobaron sus suites de Chrome con datos ficticios y ambos formatos.

Configuración → Importaciones reutiliza Auditoría con un filtro fijo al
abrir. Los lotes aplicados por la herramienta local muestran su
identificador y los conteos de cuentas, cuotas, cobros e imputaciones.
Los datos personales y la huella de la fuente quedan fuera del resumen.
Pasaron las cinco pruebas de importación local y los 86 casos del panel
en Chrome, incluido el acceso desde el menú móvil. La aplicación del
lote sigue en la herramienta de copia local.

Configuración → Cuentas financieras consulta los totales de transferencias
conciliadas por cuenta y moneda. Reutiliza la tabla y el cálculo de Caja.
La consulta agregada no incluye movimientos individuales. Pasaron la
prueba HTTP y 13 casos de Chrome con PostgreSQL temporal, incluido el
estado vacío y el acceso a Conciliaciones. El alta y la configuración de
cuentas bancarias siguen pendientes.

Configuración → Plantillas documentales ofrece los PDF en blanco de
adhesión y ficha médica. Se inspeccionaron las tres páginas originales.
La ficha médica conserva sus dos caras en Oficio. El servidor entrega
solo los archivos permitidos en esa ruta y requiere Administración.
Pasaron la matriz HTTP de seis perfiles y los 86 casos del panel en
Chrome, incluida la descarga íntegra del PDF médico.

Se integró el catálogo bancario de la rama paralela con la migración
0075. Administración puede crear, editar e inactivar cuentas. El enlace
a totales conciliados conserva la consulta de Caja y su historial.
Pasaron la prueba HTTP y las suites de Cuentas bancarias y Caja en
Chrome. La migración se aplicó únicamente en entornos ficticios locales.

### Alta de cuentas administrativas

A-05 pasa a verificado. La migración 0074 conserva las cuentas existentes y habilita el alta desde Configuración. PostgreSQL local aprobó 20 pruebas y Chromium aprobó las 3 suites de cuentas y perfiles. La auditoría conserva sus 251 requisitos: 210 verificados, 36 parciales y 5 faltantes.

### Regresión del panel y del recorrido estudiantil

La rama de desarrollo aprobó 424 pruebas sin omisiones y 26 de 26 suites de Chromium. La suite de alta presencial recorrió el mismo grupo ficticio desde Comercial hasta el cierre del viaje con PostgreSQL temporal. Verificó transferencia conciliada, refinanciación, baja, devolución, arqueo y Liberados. La CLI verificó carga histórica en XLS, XLSX y CSV con restauración de chequera e idempotencia.

El repositorio conserva 75 migraciones consecutivas y las 251 filas de auditoría. Hay 210 verificadas, 36 parciales y 5 faltantes. Permanecen pendientes las reglas y los originales documentados en DECISIONES-PENDIENTES.md. El segundo vencimiento sigue disponible en simulación. La activación contable de recargos requiere aprobación de la regla contractual.

### Avisos de mora con datos del circuito local

P-18 ahora comprueba el aviso con una adhesión ficticia aprobada y una cuota confirmada próxima a la suspensión. Chromium consulta la API real y sigue el aviso desde Inicio hasta la fila de Seguimiento. Se conserva el cronograma confirmado del pasajero del escenario de mora. La emisión programada sigue pendiente de definición.


### Alta de identidades y catálogo de cuentas bancarias

La migración 0074 incorpora identidades administrativas provisionadas, con
usuario permanente, solicitud idempotente y nombre de variable de credencial
generado en ASCII. El valor de la contraseña permanece en el entorno. La
misma identidad aparece en Usuarios, Estado del sistema y los consumidores
del perfil efectivo. El alta repetida recupera el registro actual y conserva
las ediciones posteriores. La API y la base protegen la identidad y su
historial. La migración se verificó desde 0073 conservando las cuentas y
sesiones previas. A-05 queda completa y verificada en local. Los perfiles
adicionales de Gerencia y Contabilidad siguen pendientes en A-06.

El catálogo bancario tiene alta, edición, inactivación, reactivación, búsqueda,
filtros de estado y moneda y paginación. Solo Administración accede a la API.
Los conflictos de versión se rechazan y una falla de auditoría revierte la
operación. Se verificó que las conciliaciones existentes conservan su cuenta
y referencia después de renombrar o inactivar el registro del catálogo. La
migración 0075 habilita este subsector de Configuración. A-09 conserva los
otros ajustes pendientes.

La aplicación histórica recorrió XLSX, XLS y CSV hasta la copia restaurada,
la chequera PDF, la API autenticada de Caja, el cotejo y el reintento. La
fixture conserva el documento con ceros iniciales. El CSV incluye BOM,
separadores, saltos y comillas, además de una transferencia acreditada con
cuenta y referencia de extracto explícitas. Las fuentes y el respaldo se
conservaron byte a byte. Los originales operativos mantienen su aceptación
pendiente.

La entrega consolidada aprobó 423 pruebas generales con una omitida. Las
22 pruebas seleccionadas de Usuarios, Perfiles, Identidades, Cuentas bancarias
y restauración pasaron con PostgreSQL temporal. Las 26 suites completas de
Chrome aprobaron. El mismo grupo ficticio volvió a completar el cierre del
viaje. Se incorporaron las exportaciones locales revisadas de Franco y la
protección del directorio CSV desde la punta 48e76b8, conservando las ediciones
abiertas de la otra copia.

La matriz conserva las 251 funcionalidades originales y registra 210
verificadas, 36 parciales y 5 faltantes. Las migraciones 0074 y 0075 se
aplicaron exclusivamente en las bases temporales de prueba.


### Quinta etapa paralela: importaciones y consistencia de los reintentos

Se integraron los aportes a898b87 (ensayo de importaciones), 75c1df5
(concurrencia de Liberados), ca5060a (reenvío manual) y 3ea21f9
(supervisión de mora) en la rama local de entrega. También se conservó la
punta 6c30983 de la otra copia, incluidos reportes, plantillas, consultas de
cuentas conciliadas y la prueba de avisos de mora. Los conflictos se
resolvieron en la rama de entrega, sin modificar los worktrees de origen.

Configuración → Importaciones recibe un XLS/XLSX o cuatro CSV y ensaya en
otra instancia PGlite. Una instantánea de la demo espera el commit o
rollback de las operaciones en curso. Solo Administración accede; un pool
PostgreSQL sin copiaLocal rechaza el ensayo. Se reutilizan la plantilla,
el lector y el aplicador previos. Los originales no se modifican. Se
verificaron fechas de Excel de 1900 y 1904 con seriales explícitos y zona
Asia/Tokyo, evitando desplazamientos de día en el transporte. Una falla
posterior conserva la copia descargable del último lote conciliado.

La revisión de Liberados reprodujo tres carreras reales con cobro,
anulación e imputación. Observe y confirm bloquean primero los pasajeros
ordenados y después el contrato; assign conserva el mismo orden. Una
adhesión nueva entre ambas lecturas exige reconsultar con 409. Las siete
pruebas de PostgreSQL temporal cubren además refinanciación, primera
asignación concurrente y reintentos sin duplicar confirmaciones o eventos.
Las reglas comerciales del beneficio permanecen pendientes.

La migración 0076 registra intentos manuales de correo sin almacenar el
cuerpo, el PDF ni credenciales. Una clave estable de proveedor, la huella
del sobre y una reserva confirmada permiten recuperar una respuesta
perdida o un commit fallido dentro de 23 horas. Si cambia el contenido o
vence la ventana se requiere una decisión explícita para otro intento.
El nonce opaco sobrevive a la sesión vencida del mismo usuario y se borra
al cerrar sesión explícitamente o ingresar con otra cuenta. Un resultado
automático anterior queda en Auditoría sin tapar el último manual. La
compatibilidad sin 0076 se probó. Todo correo de prueba usó un transporte
simulado; no se activaron envíos reales.

Configuración también consulta el estado y resumen real del observador de
mora de esa instancia, con fechas de Córdoba, contadores y errores seguros.
El diagnóstico se reinicia con el servidor y lo aclara en pantalla. No se
alteraron el intervalo, el flag, la rehabilitación ni los recargos.

La aceptación de originales y las reglas del dueño conservan sus estados
pendientes. Esta etapa no acredita migraciones, correo ni datos de
producción.


#### Evidencia consolidada de la quinta etapa

Código verificado: 89e803d, integrado en agustin/paralelo-etapa2.

- `npm run check`: 447 casos, 439 aprobados, 8 omitidos en el modo general,
  cero fallos. Los ocho casos condicionados a PostgreSQL se ejecutaron en
  la tanda separada.
- PostgreSQL temporal: 37/37, incluyendo restauración/migraciones,
  identidades, perfiles, bancos, las siete carreras de Liberados y los ocho
  escenarios de reenvío. Sin omisiones ni fallos.
- `npm run test:e2e`: 29/29 suites Chrome, incluido el mismo grupo ficticio
  desde Colegio hasta cierre del viaje, PDF y portal.
- Demo fija: http://localhost:50568/admin/, copia
  `/private/tmp/eaa-demo-entrega-etapa5` desde 89e803d. Usuarios, bancos,
  Importaciones y Plantillas abren sin errores de página. Importaciones
  también se revisó en 390 px sin desbordamiento.

Logs reproducibles de esta sesión: /private/tmp/eaa-etapa5-check.log,
/private/tmp/eaa-etapa5-postgres.log y /private/tmp/eaa-etapa5-chrome.log.
Las capturas están en /private/tmp/eaa-etapa5-demo-importaciones-1440.png
y /private/tmp/eaa-etapa5-demo-importaciones-390.png.

La matriz mantiene 251 requisitos: 210 verificados en local, 36 parciales y
5 sin implementar. Se conserva su orden y denominación originales. Las
migraciones 0001–0076 son consecutivas y solo se ensayaron en bases
ficticias. No hay autorización implícita para publicar esta entrega ni
para aplicar reglas o escrituras en datos reales.


### Sexta etapa de revisión cruzada local

Se integraron 067b3e8 (detalles seguros de Auditoría), f97cfcd (fechas
civiles en CLI histórica), a507eaa (datos incompletos de grupos) y c4aaf7d
(matriz informativa de acciones por perfil). No cambian las reglas ni
permisos. La revisión conserva explícitamente los circuitos históricos
incompletos y sus insumos faltantes en PENDIENTES-Y-PRERREQUISITOS.md.
La evidencia consolidada está al final de esta sección. La demo anterior permanece sin cambios.


#### Verificación consolidada de la sexta etapa

La aplicación b5a81e7 aprobó las 32 suites de Chrome, incluido el mismo
grupo ficticio hasta el cierre. Después solo cambió el helper de pruebas
PostgreSQL: 79fd809 espera Client.end de los pools principal y restaurados
antes de detener el clúster y hace close idempotente. No hay diferencias
en server.js, assets/ o lib/ entre ambos commits.

La primera tanda PostgreSQL pasó los 42 casos funcionales pero falló al
terminar por actividad asíncrona: `terminating connection due to administrator command`.
La reproducción mostró cero de ocho clientes cerrados al resolver el helper
anterior. La nueva prueba exige once cierres reales y cero errores. No se
ocultaron excepciones con un listener genérico en el helper.

Comprobación final:

- `npm run check`: 457 casos, 448 aprobados, nueve omitidos por requerir
  PostgreSQL. Cero fallos.
- PostgreSQL temporal: 43/43 aprobados, incluidos los nueve casos omitidos
  en el modo general y el ciclo de vida del clúster. Sin errores tardíos.
- Chrome: 32/32 suites aprobadas. El arreglo posterior de pruebas no
  modifica el código de aplicación probado en navegador.
- Demo fija de aplicación: http://localhost:57304/admin/, copia
  `/private/tmp/eaa-demo-entrega-etapa6` de b5a81e7. Se revisó en Chrome la
  matriz de 13 acciones/seis perfiles en 1440 y 390 px, sin errores de página
  ni desbordamiento horizontal de la página.

Logs: /private/tmp/eaa-etapa6-check-final.log,
/private/tmp/eaa-etapa6-postgres-final.log y /private/tmp/eaa-etapa6-chrome.log.
Las capturas de permisos están en /private/tmp/eaa-etapa6-demo-perfiles-1440.png
y /private/tmp/eaa-etapa6-demo-perfiles-390.png. La imagen de grupos
incompletos está en /private/tmp/eaa-groups-source-evidence/grupos-sin-datos-inventados.png.

Se conservan los 251 requisitos: 210 verificados, 36 parciales y cinco sin
implementar. Los 41 pendientes y los insumos para continuar están en
PENDIENTES-Y-PRERREQUISITOS.md. No se autorizaron ni efectuaron despliegues,
pushes, escrituras de producción o activación de recargos en esta etapa.

### Pago de mora, rehabilitación y Liberados

M-06 verifica en Chromium y PostgreSQL temporal que el cobro de una cuota vencida mantiene al pasajero visible como pendiente de rehabilitación. Atención recibe 403 al intentar rehabilitar. Después de que Caja rehabilita, los demás casos conservan su estado y el cupo ya asignado permanece vigente. Falta confirmar las reglas comerciales de elegibilidad.

### Diagnóstico de Configuración ante una falla parcial

A-09 conserva la verificación de la base, los conteos y las reglas cuando falla la consulta de cuentas. El panel indica que las cuentas están sin verificar y retoma la consulta al actualizar. Pasaron los 86 escenarios de la suite del panel en Chromium y las 20 pruebas de cuentas, perfiles y permisos en PostgreSQL temporal.

### Vencimientos mensuales exportables

P-03 permite descargar los próximos vencimientos por mes y moneda con los filtros vigentes de Cartera. La exportación registra operador, período y número de filas en Auditoría. Chromium y PostgreSQL temporal aprobaron los 18 casos de Cuentas, incluido el cotejo del importe exacto, el período y la cantidad de filas de la descarga.

### Recuperación de Cartera

P-03 recupera fallas de consulta con los filtros vigentes. Los enlaces con períodos inválidos ofrecen restablecerlos. Chromium y PostgreSQL temporal aprobaron 19 casos de Cuentas, incluida la recuperación de la consulta y el reintento de la descarga mensual con trazabilidad en Auditoría.

### Reintento del cierre operativo

El circuito del grupo ficticio simula perder la respuesta después de guardar el cierre. Chromium verifica que se conserva la confirmación y que el reintento recupera la misma fecha de cierre, una sola entrada de auditoría, la lista autorizada, los saldos y el estado final en Mi viaje. Pasó la suite completa con PostgreSQL temporal.

### Conciliación de anulaciones desde Cartera

El detalle CSV permite cotejar cada anulación del período con su cobro original mediante el identificador, las fechas, la acción, la moneda y el importe. El reporte requiere Administración y registra su exportación en Auditoría. Pasaron los 19 casos de Cuentas en Chromium y PostgreSQL temporal, incluido el cotejo de ambos cobros ficticios anulados.

### Correcciones de caja cerrada en Cartera

Chromium y PostgreSQL temporal aprobaron 20 casos de Cuentas. El nuevo escenario comprobó que la corrección de un cobro exige confirmación expresa de que no hay devolución, deja intacto el arqueo del turno y aparece una sola vez con su tipo e importe en el CSV de anulaciones.

### Regresión cruzada y control de la matriz

La revisión de código 49b983d aprobó 424 pruebas generales y 26 suites de Chromium con datos ficticios. El recorrido integral pasó en PostgreSQL temporal, con el reintento de cierre, la misma lista autorizada y los saldos conservados. Cuentas aprobó 20 escenarios, incluida la corrección de caja cerrada en el CSV de anulaciones. Los commits 61b52d5, 48e76b8 y 799ed76 correspondientes a las adaptaciones de Franco permanecen en la rama.

La prueba de integridad agregada a continuación verifica por ID y nombre las 251 filas de la auditoría original, las 251 asignaciones de coordinación y el estado de las 133 filas del registro de tareas. La matriz vigente mantiene 210 verificadas, 36 parciales y 5 sin implementar.

### Moneda original en el detalle de anulaciones

H-03 y P-03 conservan en el CSV la moneda recibida, el importe original y la cotización aplicada con seis decimales. Chromium con PostgreSQL temporal cotejó una corrección de caja cerrada de USD 1,01 a una cotización de 1000,500001, con ARS 1010,51 en Cartera y el arqueo original en dólares. Pasaron los 20 casos de Cuentas.

### Comprobante de una corrección desde Caja

Caja muestra un enlace al comprobante anulado junto al motivo y operador de la corrección. El enlace usa la ruta de cobros de la unidad correspondiente. Chromium y PostgreSQL temporal aprobaron los 13 casos de Caja, incluido el PDF del cobro estudiantil corregido y la conservación del arqueo original. Queda pendiente la decisión comercial de reapertura del turno.

El mismo flujo quedó verificado en Turismo Tradicional. Chromium corrigió
una seña ficticia de un turno cerrado, descargó el PDF desde Caja por la
ruta de Turismo y confirmó que el identificador no abre un comprobante
estudiantil. PostgreSQL temporal conservó el arqueo original. Caja aprobó
sus 14 escenarios.

### Actualización de cuentas bancarias con conciliaciones previas

La prueba bancaria crea un cobro y su conciliación en el esquema 0074. Después de aplicar 0075, coteja íntegramente la fila original y comprueba que el catálogo nace vacío. Pasaron PostgreSQL temporal y PGlite. La comprobación corresponde a datos ficticios locales.

### Perfiles e identidades durante una actualización

Las pruebas de 0073 y 0074 usan ahora el esquema previo real de cada
migración tanto en PostgreSQL temporal como en PGlite. Eliminamos de la
prueba de PGlite la simulación que borraba una columna de un esquema
actualizado. Pasaron 12 pruebas en PGlite y 14 en PostgreSQL temporal,
incluidas la restauración y la actualización desde 0051 hasta 0075.

### Corte de vencimiento compartido

La prueba HTTP con PostgreSQL temporal fijó tres fechas ficticias y cotejó Chequera, Mora y Cartera. La cuota vence al día siguiente de su primera fecha. El segundo importe pactado sigue visible y en esa fecha el saldo permanece igual. Pasaron las 15 pruebas de Cuentas. El devengamiento automático sigue pendiente de una regla contractual aprobada.

### Simulación de segundo vencimiento al cambiar la fecha

Cambiar la fecha limpia el resultado anterior e invalida cualquier respuesta
que siga en camino. Chromium verificó con una respuesta demorada que el
panel solo muestra el cálculo de la fecha enviada de nuevo y conserva el
saldo vigente. Pasaron los 20 escenarios de Cuentas con PostgreSQL temporal.

### Permisos de rehabilitación visibles en Chequera

El panel de Pagos de Administración muestra que la rehabilitación queda pendiente en Caja. La acción coincide con el permiso exigido por la API. Aprobaron los 21 casos de Cuentas y 14 de Caja en Chromium con PostgreSQL temporal.

### Transferencias pendientes de acreditar en Cartera

Cartera muestra y exporta el importe de las transferencias registradas en el período que siguen pendientes de acreditar. La consulta enlaza a Conciliaciones de Caja. Chromium y PostgreSQL temporal comprobaron el importe antes y después de conciliar el cobro ficticio. El total cobrado se conserva. Pasaron los 22 casos de Cuentas.

### De Cartera a las transferencias pendientes del contrato

El importe por acreditar enlaza a Conciliaciones con contrato, unidad, estado pendiente y período de cobro. Caja conserva ese alcance al buscar, paginar o conciliar. Chromium verificó que el enlace aísla el cobro del período. Pasaron 22 casos de Cuentas y 14 de Caja en PostgreSQL temporal.

### Regreso a Cartera después de conciliar

La conciliación abierta desde Cartera ofrece un enlace de regreso que
conserva los filtros originales. Chromium registró la conciliación
desde el formulario de Caja, comprobó que la transferencia desapareció
de la lista pendiente y volvió al mismo informe con el total cobrado
intacto. Pasaron 22 casos de Cuentas y 14 de Caja en PostgreSQL temporal.

### Contexto del CSV de conciliaciones

El CSV de totales conciliados identifica el contrato y el período
de cobro cuando Caja se abrió con ese alcance desde Cartera. Chromium
cotejó que el CSV contiene el contrato correcto, una sola transferencia y
el importe exacto conciliado. Pasaron 22 casos de Cuentas y 14 de Caja.

### Copia de revisión disponible en local

La revisión ad519c2 quedó copiada en `el-angel-azul-revision-local`
dentro del espacio de trabajo. Se inició el panel con el perfil de
Administración en modo local y datos ficticios. La comprobación HTTP
cotejó los bytes del módulo de Cartera con el archivo de la revisión
y verificó la sesión, la base local y la lectura del contrato LOCAL-001.
La copia anterior y sus procesos permanecen disponibles.

### Fecha de salida conservada por revisión de baja

0077 (0076 en la copia de origen) conserva la salida programada y los días corridos desde la solicitud al preparar cada liquidación. Una prueba reprogramó el viaje entre dos revisiones y corroboró ambos valores sin reescribir el historial. Pasaron Bajas y el circuito integral en Chromium y PostgreSQL temporal, además de la restauración de una liquidación previa. La regla de cálculo comercial sigue pendiente de validación.

El PDF aprobado usa la fecha guardada en su propia revisión. La prueba
descargó ambas revisiones del mismo caso y comprobó los textos de cinco
días después de la salida y 45 días antes de la salida, respectivamente.
Se revisó el render de ambos archivos ficticios.

Cuando la salida programada difiere de la que quedó en la liquidación,
el panel de Bajas muestra ambas referencias para que Administración
pueda revisar la cláusula y los importes. Chromium y PostgreSQL temporal
comprobaron que el aviso aparece al reprogramar y desaparece al preparar
una revisión con la nueva fecha.

### Cotejo de Franco y menú por perfil

La prueba de navegación comprueba todos los destinos visibles en ambas
unidades para los seis perfiles. Pasaron los cuatro casos de navegación
y las dos suites de Chromium del panel y directorio. Los PR #83 y #84
siguen en las mismas revisiones cotejadas.

### Resultados vigentes del buscador del panel

Editar la consulta cancela la búsqueda anterior y limpia sus resultados.
Chromium verificó el cambio mientras una respuesta de pasajeros estaba
demorada. La siguiente consulta mostró su propio resultado y el enlace
del pasajero siguió abriendo la ficha correcta. Pasó la suite del
directorio en PostgreSQL temporal.

### Regresión de la copia de origen hasta su migración 0076 (fechas renumerada 0077 aquí)

La revisión de código 2141854 aprobó las 427 pruebas de `npm run check`
sin omisiones y las 26 suites de Chromium. La prueba del grupo único pasó
en PostgreSQL temporal con conciliación, refinanciación, baja, devolución,
arqueo, Liberados y cierre. La secuencia local conserva las 76 migraciones.
La matriz mantiene 210 requisitos verificados, 36 parciales y cinco sin
implementar. Los 41 abiertos tienen su decisión o insumo enlazados en
[Decisiones pendientes](DECISIONES-PENDIENTES.md).

### Última ejecución de observaciones de mora

Configuración muestra la última ejecución terminada de las observaciones
automáticas en la instancia que responde, con los conteos y el resultado.
La información se reinicia con el proceso. Iniciar el observador dos veces
en la misma instancia conserva un solo temporizador. Pasaron las 39
pruebas de rutas y perfiles, el caso específico de arranque duplicado y
41 escenarios del panel en Chromium, incluida una ejecución local real.

### Consulta vigente de transferencias

Una respuesta demorada de paginación ya no reemplaza la búsqueda
posterior en Caja. Al registrar una conciliación, la actualización usa
los filtros que estén vigentes. Chromium verificó la competencia entre
una página demorada y una búsqueda más específica. Pasaron los 14
escenarios de Caja y los 22 de Cuentas en PostgreSQL temporal.

### Resumen de pagos del lote histórico

Las aplicaciones nuevas en una copia local registran cuántas
acreditaciones históricas y cobros anulados incluyó el lote. El panel de
Importaciones muestra los conteos y excluye los datos del extracto. Los
eventos anteriores conservan el resumen original. Pasaron diez pruebas
del importador y 41 escenarios del panel en Chromium con datos ficticios.

### Anulaciones históricas sin fecha de anulación

Cartera muestra estos cobros en una sección separada, filtrada por la fecha del cobro original. Quedan fuera del total de anulaciones registradas en el período. El detalle CSV conserva vacía la fecha de anulación. Chromium y PostgreSQL temporal aprobaron los 23 casos de Cuentas.

### Contratos pendientes de control de Liberados

El filtro del listado de contratos muestra los activos cuya fecha de control ya llegó según la regla y que siguen sin confirmación. Usa la misma fecha de salida que la ficha del contrato. Chromium con PostgreSQL temporal verificó la exclusión previa al control, la aparición cuando corresponde y la salida del listado al confirmar. El seguimiento programado permanece pendiente.

### Aviso de Liberados en Inicio de Atención

Inicio calcula los controles pendientes con la misma condición que el
listado de contratos y abre ese filtro. Chromium verificó que un
contrato aparece el día en que le corresponde el control y que el
contador desaparece al confirmar. Pasaron Liberados y Atención/Mora
en PostgreSQL temporal. La periodicidad de las notificaciones fuera
del panel sigue pendiente.

El listado filtrado por control de Liberados muestra la fecha de salida
del contrato firmado cuando está disponible. Dos pruebas HTTP, para
viajes estudiantil y mixto, firmaron un contrato ficticio, cambiaron
después el catálogo y comprobaron que Inicio, el listado y la ficha
coinciden con la fecha firmada.

### Regresión del circuito tras el control de Liberados

La revisión `f7763b7` pasó el circuito de alta presencial en Chromium con
PostgreSQL temporal. El escenario conserva el mismo grupo, sus dos
pasajeros, las cuentas y el historial del cierre. La prueba específica
de Liberados cubre solicitudes simultáneas y un reintento después de un
fallo de auditoría, con una sola entrada por control registrado.

Para reproducir la regresión completa, configurar `EAA_XLSX_PATH` con
la ruta al módulo local de Excel y `E2E_XLSX_PATH` con la ruta a su
`dist/xlsx.full.min.js`. Las pruebas históricas usan el módulo y las de
navegador usan también el archivo que sirve como recurso local. Ejecutar
`npm run check` y `npm run test:e2e` con Playwright disponible.
`EAA_TEST_POSTGRES_LOCAL=1` selecciona PostgreSQL temporal en las suites
que admiten ese modo.

La regresión general del panel aprobó **26 de 26 suites de navegador**
con el recurso local de Excel y PostgreSQL temporal en las suites
compatibles. La prueba de restauración conservó chequera, comprobantes,
arqueo y ficha médica, y verificó los datos existentes al aplicar las
migraciones posteriores a 0051 en PostgreSQL temporal.

La prueba de importación de XLSX, XLS y CSV coteja el resumen visible
de Auditoría, con una acreditación en el CSV que contiene una
transferencia acreditada y una anulación en cada formato.


### Séptima etapa: unión de los avances locales hasta ac09f83

Se integró la punta ac09f83 de la otra copia sin modificar su rama ni sus
archivos. El resultado de aplicación está en 0b966f1. Se conservan los
aportes anteriores de Franco, la prueba del mismo grupo y las correcciones
posteriores de identidades, reenvío, fechas Excel y grupos incompletos.

La unión incorpora:

- Cartera: próximos vencimientos y detalle de anulaciones exportables,
  moneda/cotización originales y separación de anulaciones sin fecha.
  El acceso a transferencias conserva contrato, período y filtros al volver.
- Caja: las consultas anteriores no pisan una búsqueda nueva. Las
  correcciones conservan moneda recibida y comprobante sin alterar el arqueo.
- Bajas: cada revisión conserva su salida programada y los días de referencia
  en la misma inserción; el PDF usa ese snapshot. Una reprogramación se
  advierte y no modifica revisiones anteriores. No se aplica una fórmula
  comercial nueva.
- Liberados: alertas de controles pendientes y fecha contractual compartida
  entre proyección, cola y cuenta grupal. Se conservó protectedProjectionTarget
  y el orden de bloqueos de raíz, sin reemplazarlos por la versión anterior.
- Configuración: una falla del catálogo de cuentas mantiene los diagnósticos
  y conteos disponibles. Las acciones por perfil siguen consultables.
  Un solo supervisor de mora conserva tanto la ejecución actual como el
  último resultado terminado; una ejecución interrumpida no lo borra.
- Auditoría: el lote histórico informa acreditaciones y anulaciones agregadas,
  conservando la proyección tipada de identidades y reenvíos sin contenido.
- Pruebas: PGlite permite actualización incremental de una copia nueva para
  contrastar esquemas anteriores; una copia restaurada sigue sin modificarse
  automáticamente. Se incorpora el control de integridad de los 251 requisitos.

La copia de origen tenía una migración 0076 de fechas de liquidación. La raíz
ya tenía 0076 de reenvíos. Se conservaron ambas, renumerando la primera como
0077_fecha_salida_liquidacion_baja.sql solo en la integración. La prueba de
0076→0077 conserva un reenvío previo y una liquidación anterior con ambas
fechas nuevas vacías. No hay reconstrucción retroactiva ni escritura real.

#### Evidencia de la integración

- `npm run check`: 462 casos, 453 aprobados y nueve omitidos por requerir
  PostgreSQL. Cero fallos.
- Tanda PostgreSQL temporal: 83/83, incluyendo los nueve casos omitidos,
  concurrencia financiera y las migraciones de ambas ramas. Sin omisiones.
- Chrome con PGlite: 32/32 suites. Incluye el mismo colegio, grupo y contrato
  ficticios hasta cierre del viaje.
- Cinco de esas suites además se repitieron con PostgreSQL temporal:
  Bajas, Liberados, alta presencial, Cuentas y Caja. 5/5 aprobadas. Se
  corroboraron PDF y contexto de fechas, reintentos y conciliación.
- Demo fija: http://localhost:50409/admin/, copia
  `/private/tmp/eaa-demo-entrega-etapa7` desde 0b966f1. Atención y Configuración
  se comprobaron sin errores de página ni escrituras nuevas.

Logs: /private/tmp/eaa-etapa7-check.log, /private/tmp/eaa-etapa7-postgres.log,
/private/tmp/eaa-etapa7-chrome.log y /private/tmp/eaa-etapa7-chrome-postgres.log.
La captura de Atención está en /private/tmp/eaa-etapa7-demo-atencion-1440.png.

La secuencia es 0001–0077, única y consecutiva. La matriz mantiene 251
requisitos: 210 verificados, 36 parciales y cinco sin implementar. Los
pendientes comerciales y de fuentes se mantienen explícitos. La entrega
no acredita producción ni activa recargos, correo o reglas reales.


## Avances de la copia de origen hasta ee306c1 (evidencia de origen)

### Actualización de un control de Liberados desactualizado

Si otro operador cobra una cuota y el pasajero pasa a rehabilitación
pendiente, el panel actualiza Liberados al intentar registrar el control,
enfoca el aviso y pide revisar los datos. Chromium con PostgreSQL
temporal verificó el nuevo estado y comprobó que el intento anterior
no agregó una entrada al historial ni modificó el cupo confirmado.

Los controles nuevos guardan por separado los totales de suspendidos
por mora y de pasajeros pendientes de rehabilitación. Se conservan los
controles anteriores con el total agregado. Chromium con PostgreSQL
temporal confirmó que registrar el control actualizado agrega una
observación al historial aunque el total fuera de plan permanezca igual.

En la revisión `43731f6`, las suites `alta-presencial` y `liberados`
aprobaron juntas en Chromium con PostgreSQL temporal. El circuito
conservó el vínculo entre propuesta y contrato y cerró el viaje del
mismo grupo con sus cuentas, mientras la prueba de Liberados confirmó
el registro de la transición de suspensión a rehabilitación pendiente.

### Saldo vigente y segundo vencimiento

Caja, Atención y Mi viaje identifican el segundo importe como
informativo y señalan el saldo vigente. La regresión de portal verificó
en una cuota ficticia que se muestra el segundo importe de $65,00 y se
conserva el saldo de cuenta de $87,67 después del cobro ya registrado.
Pasaron las tres suites de portal, Caja y cuentas en Chromium.

### Datos faltantes en el arqueo

El informe de cierres señala como incompleto un turno histórico sin
conteo, saldo esperado o diferencia por moneda, incluso cuando otro
campo contiene cero. Un cierre nuevo registra esperado cero para una
moneda encontrada recién al contar y conserva el sobrante. Se verificó
el histórico en Chromium y PostgreSQL temporal y el cierre nuevo por API
en un escenario con un cobro simultáneo.

Caja muestra una comparación preliminar al ingresar el conteo manual.
Chromium con PostgreSQL temporal verificó el faltante de ARS, el aviso
de USD sin contar y el resultado sin diferencia de USD una vez ingresado
el conteo. El servidor sigue recalculando contra los movimientos
registrados cuando el cajero confirma el cierre.

El cierre del panel envía la revisión del efectivo esperado. Si difiere
del cálculo bajo el bloqueo del turno, Caja conserva el conteo y la
observación, vuelve a consultar y pide confirmación. Chromium y
PostgreSQL temporal verificaron el 409, el borrador recuperado y el
reintento idempotente si se pierde la respuesta al cierre.

El botón «Actualizar Caja» conserva el conteo y la observación del turno
en curso antes del primer intento de cierre. Chromium verificó el
reemplazo del formulario, la recuperación de ambos campos y el nuevo
cálculo preliminar. La suite de alta presencial también completó de
nuevo el viaje del mismo grupo ficticio en PostgreSQL temporal.

### Revisión de la integración con Franco

GitHub sigue mostrando el PR #83 abierto en `6d97b2d` y el PR #84 en
borrador en `db7e98f`, basado en la rama del #83. Son las revisiones
cuyos cambios compatibles se adaptaron en desarrollo. La comparación
se hizo en lectura y la prueba de alta presencial conserva el recorrido
del mismo grupo ficticio.

La revisión de código `0e72dec` completó **26/26 suites de navegador**
y **427/427 pruebas de Node** en secuencia, sin omisiones. Incluye el
mismo grupo ficticio hasta el cierre del viaje y las migraciones
sobre PostgreSQL temporal. La primera ejecución concurrente de ambas
regresiones perdió una conexión de PostgreSQL en la prueba de altas
sobre la migración 0074. Pasó al aislarla y volvió a pasar en la
regresión completa secuencial.

La bandeja de Mora pagina sobre los pasajeros que requieren seguimiento.
Un caso con 21 cuotas pagadas durante la gracia y una cuota impaga al
final comprobó que Atención ve la impaga en la primera página. La suite
Atención/Mora pasó en Chromium con PostgreSQL temporal.

La búsqueda de candidatos avanza por apellido, nombre e identificador
dentro de cada consulta, evitando desplazamientos crecientes en SQL.
La prueba de Mora incluye nombres repetidos y un pasajero sin apellido
después del primer bloque. La navegación pública de la API conserva
los números de página.

Atención carga cuotas e importes cobrados por bloque, reutilizando
el cálculo de estado de cuenta. La prueba de 22 candidatos verificó
dos consultas de cuotas y dos de totales de pagos. El estado y los
datos visibles de la bandeja se conservaron. Pasaron Atención/Mora,
Cuentas y Alta presencial en Chromium con PostgreSQL temporal.

Inicio de Atención solicita cinco suspensiones próximas usando el
mismo filtro de la bandeja de Mora. La bandeja completa conserva sus
páginas de veinte. Las pruebas verificaron límites y pasos de página
sin saltar casos, y el acceso desde Inicio en Chromium con PostgreSQL
temporal.


### Octava etapa: revisión paralela hasta ee306c1

Se integra la punta congelada ee306c1 de la otra copia en 7001163, sin
modificar su rama. Tres agentes revisaron Administración, Finanzas e
Históricos en lectura; Finanzas reprodujo y corrigió una brecha independiente
en su propia worktree. La corrección se integró en e0edb22 conservando
protectedProjectionTarget y el orden de bloqueos de pasajeros y contrato.

Caja conserva el borrador del conteo al actualizar y compara la revisión
del efectivo esperado al cerrar; un 409 obliga a revisar, sin reenviar el
cierre automáticamente. Los arqueos históricos incompletos no se completan
con ceros. Mora pagina resultados efectivos y precarga cuotas y pagos por
bloque; Inicio pide cinco casos. Las páginas profundas todavía recorren
candidatos anteriores dentro de la consulta: no se afirma costo constante.
El segundo importe se identifica como informativo en cuenta, chequera y
portal; no genera recargos reales.

Liberados ahora distingue personas y estados en la huella y en la clave
del control registrado. Se reprodujo el fallo con dos pasajeros ficticios
que intercambian suspensión y rehabilitación pendiente sin alterar los
totales. El nuevo control se registra una vez, rechaza la revisión vieja
y conserva el historial anterior.

Evidencia sobre la unión: 453 pruebas generales aprobadas y nueve omitidas
por requerir PostgreSQL; tanda dirigida PostgreSQL 13/13. Chrome 6/6 suites:
Caja, Liberados, Atención/Mora, Cuentas, Portal y Alta presencial, esta última
con el mismo grupo hasta cierre del viaje. Después de la corrección adicional,
PostgreSQL 8/8 de Liberados y concurrencia, incluyendo siete escenarios ya
cubiertos por la tanda anterior (no se suman como casos únicos). Los logs:
/private/tmp/eaa-etapa8-check.log, /private/tmp/eaa-etapa8-postgres.log,
/private/tmp/eaa-etapa8-chrome.log y /private/tmp/eaa-etapa8-benefits-final.log.
La demo fija e0edb22 está en http://localhost:54025/admin/ y conserva las
anteriores. No se agregaron migraciones: secuencia 0001–0077. Se mantienen
251 requisitos, 210 verificados, 36 parciales y cinco sin implementar.
Sin producción, datos reales, recargos automáticos ni publicación.


### Evidencia de origen: portabilidad de pruebas

La revisión `ee306c1` aprobó en secuencia 427 pruebas de Node y 26
suites de Chromium, incluida la prueba del mismo grupo hasta el cierre.
Se publicó la rama de desarrollo y se abrió el [PR #85 en borrador](https://github.com/el-angel-azul/el-angel-azul-web/pull/85)
para revisar esa revisión. GitHub confirmó que está abierto y sin
integrar. La copia local de demostración sigue en `c76876d`.

La revisión del PR #85 arrancó también desde el entorno local, con
el perfil Administración y datos ficticios. La comprobación de código
de GitHub aprobó en Node 22 para el SHA `ee306c1`. La verificación
de navegador en GitHub sigue su propia ejecución.

El primer navegador de GitHub falló en dos suites. Las capturas de
Cuentas bancarias usaban una ruta de macOS. Ahora se guardan solo si
se configura `E2E_SCREENSHOTS`, como otras suites. En Caja, la espera
tras actualizar el formulario usa el estado del elemento y evita
evaluar código incompatible con la política de contenido. Pasaron
ambas suites localmente con la misma configuración de datos en
memoria que usa GitHub.


### Novena etapa: altas históricas explícitas y notas sin duplicados

La entrega de aplicación queda fija en 729f226. Se preserva la copia de
Franco, la raíz y los aportes anteriores. La punta 1190160 solo incorpora
portabilidad de las pruebas de Caja y bancos; ambas suites pasaron.
Históricos implementó Q06 en su worktree y Finanzas revisó sus invariantes;
raíz conectó la misma aplicación a la API y al panel. Administración
corrigió las notas en otra worktree, con revisión de la limpieza por sesión.

Q06: un opt-in permite crear personas y vínculos faltantes exclusivamente
sobre otra copia PGlite, con nombre, apellido informado, estado activo,
plan existente y declaración sin numeración. Contrato, grupo y viaje deben
coincidir. Se conservan identidades existentes sin editar ni inferir nombres.
Los conflictos y el error del segundo pasajero revierten el lote completo.
La CLI y el panel descargan copia conciliada y conservan los originales y
la base abierta. Replay valida identidad/vínculo y la cuenta congelada;
no recrea ausentes ni exige que el plan siga comercialmente activo.
No se crean números comerciales, tutores, contratos o planes históricos
faltantes. Q06 permanece parcial por esas dependencias y fuentes pendientes.

P19: Atención conserva solo un UUID opaco por actor y destino para recuperar
una nota tras perder la respuesta, cambiar de sector y recargar. El servidor
comprueba contenido y autoría; contenido distinto exige descartar el intento
explícitamente. Logout limpia aun desde Inicio sin cargar Atención; otro
usuario no reutiliza el intento. No se guarda texto familiar en storage.

Evidencia:
- Regresión general sobre e76d850: 470 casos, 461 aprobados y 9 omitidos por
  requerir PostgreSQL. Sin fallos. Esos9 ya estaban cubiertos en la tanda
  anterior de 83; no se atribuye una nueva ejecución completa a esta revisión.
- Histórico/HTTP:13/13 en la primera unión; la general posterior cubre también
  el sexto caso de replay sin condiciones vigentes. CLI, copia restaurada,
  Caja, privacidad y fuentes inalteradas están incluidos.
- Chrome: notas, Atención/Mora e Importaciones pasaron en la tanda inicial;
  Alta presencial detectó una expectativa anterior al detalle de personas
  revisadas de Liberados. Se reforzó el test para comprobar métricas y cada
  identidad/estado y se repitió con éxito hasta cierre del mismo grupo.
  No se eliminó ninguna comprobación del circuito.
- Notas y Alta presencial pasaron también con PostgreSQL temporal: 2/2 suites.
  Notas incluye respuesta perdida, cambio de contenido, cambio de actor y
  logout desde Inicio sin módulo cargado. API Atención 23/23 en la worktree.
- Caja y bancos:2/2 suites de portabilidad aprobadas.
- Demo final: http://localhost:59778/admin/, copia
  /private/tmp/eaa-demo-entrega-etapa9-final desde 729f226. Mantiene las anteriores.

Logs: /private/tmp/eaa-etapa9-check.log, /private/tmp/eaa-etapa9-import-api.log,
/private/tmp/eaa-etapa9-final-chrome.log (incluye el fallo diagnosticado),
/private/tmp/eaa-etapa9-circuito-final.log (repetición corregida),
/private/tmp/eaa-etapa9-postgres-chrome.log y /private/tmp/eaa-etapa9-portabilidad.log.

Se conservan 251 requisitos: 210 verificados, 36 parciales y 5 sin implementar.
Migraciones 0001–0077 sin cambios. No se toca producción ni se activan
recargos o correo. Q07 tiene un contrato de entrada técnico definido para
plan histórico separado; su implementación sigue en worktree aislada y
no forma parte de la demo ni de las verificaciones anteriores.

Comprobación visual final de la demo: Importaciones sin errores de página ni
scroll horizontal a 1440 y 390 píxeles, checkbox desmarcado y etiqueta alineada
con separación 10 px. La primera revisión detectó una regla posterior de grid;
se corrigió la especificidad y se agregó una comprobación de composición al
test de Importaciones. Capturas: /private/tmp/eaa-etapa9-final-importaciones-1440.png
y /private/tmp/eaa-etapa9-final-importaciones-390.png.

La unión final completó 4/4 suites Chrome: Notas, Atención/Mora, Alta presencial e Importaciones. Log: /private/tmp/eaa-etapa9-union-final.log. El test visual también comprueba casilla y etiqueta alineadas a 1440 y 390 píxeles.


### Décima etapa: planes históricos separados y notas recuperables

Entrega de aplicación bc45c6c en agustin/paralelo-etapa2. Demo fija:
http://localhost:50641/admin/, /private/tmp/eaa-demo-entrega-etapa10.
La copia de Franco, las ramas de agentes y las demos anteriores se conservan.
No hay nuevas migraciones ni escritura en producción: sigue 0001–0077.

Q07 avanza con crearPlanesHistoricos explícito, apagado por defecto y separado
de crearPasajeros. La entrada exige un pasajero existente sin historial
financiero, referencia a su plan asignado, total, cronograma y conceptos,
nombre, versión, moneda ARS, condiciones y procedencia. Crea otro plan solo
en la copia; termina inactivo y conserva el plan y condiciones anteriores.
No inventa las versiones previas. Replay coteja la cuenta congelada y la
procedencia, no reconstruye faltantes ni depende de condiciones actuales;
si el plan histórico fue reactivado, rechaza sin cambiarlo silenciosamente.
La CLI acepta XLS, XLSX y CSV, y el panel descarga la copia conciliada.

Un caso adicional probó deuda histórica pendiente: cobro, imputación,
anulación y cierre exacto en Caja. Conserva los cobros importados y el plan
histórico inactivo. La primera ejecución del test omitía la versión vigente
para anular y obtuvo el 409 esperado; el recorrido corregido consulta esa
versión, preservando la guarda de concurrencia.

Atención exige conservar y releer el UUID del intento antes de enviar una
nota. Si el navegador bloquea almacenamiento, no hace POST y conserva texto
y recordatorio en el formulario. Al restaurarlo, adopta un UUID anterior
persistido y no lo sobrescribe. Normaliza UUID de la ruta antes de consultar
la API; la ruta mayúscula antes devolvía 404 (no se acreditó duplicación por
esa ruta anterior). Todos los remontajes de ficha, contrato y revisión
conservan el actor. Solo el identificador opaco queda en sessionStorage.

Evidencia de la unión:
- General final: 479 casos; 470 aprobados, nueve omitidos por exigir
  PostgreSQL, cero fallos. Log /private/tmp/eaa-etapa10-final-check.log.
- Regresión histórica inicial: 43/43; API/planes: 16/16; después, el caso
  adicional de Caja junto a los siete previos: 8/8. No se suman como casos
  únicos por el solapamiento. Los tres CLI conservan fuente y respaldo.
- Regresión Chrome completa tras Q07: 33/33 suites. Después de la última
  corrección de Notas se repitieron las cuatro afectadas (Notas,
  Atención/Mora, Alta presencial, Importaciones): 4/4. Alta presencial
  conserva el mismo grupo hasta el cierre del viaje.
- La suite final de Notas se repitió con PostgreSQL temporal: seis escenarios,
  una suite aprobada. La regresión de API/navegación del agente aprobó 27/27.
- La tanda previa de 83 PostgreSQL cubrió los nueve condicionales del modo
  general; no se presenta como una ejecución completa nueva en esta etapa.
- Demo revisada a 1440 y 390 píxeles: dos opciones desmarcadas, sin errores
  de página ni desbordamiento; el cambio de opción desmarca la alternativa.

Logs: /private/tmp/eaa-etapa10-historicos.log, /private/tmp/eaa-etapa10-api.log,
/private/tmp/eaa-etapa10-plan-caja.log, /private/tmp/eaa-etapa10-chrome.log,
/private/tmp/eaa-etapa10-final-chrome.log y /private/tmp/eaa-etapa10-notas-postgres.log.
Capturas /private/tmp/eaa-etapa10-importaciones-1440.png y
/private/tmp/eaa-etapa10-importaciones-390.png.

Se mantienen 251 requisitos, 210 verificados, 36 parciales y cinco faltantes.
Q07 conserva alcance pendiente: historia completa de revisiones y aceptación
de originales. Q05 necesita copias con documentos restaurables; otro agente
prepara ese prerequisito en una rama aislada. Finanzas prepara una entrada
cronológica explícita de revisiones, autorizaciones, cobros y arrastres en
otra rama. Ninguno de esos dos trabajos está todavía integrado ni verificado
en esta demo. No se activan recargos ni correos.


### Undécima etapa: paquetes restaurables y CLI de revisiones explícitas

Entrega de aplicación a4da788. Demo fija http://localhost:58951/admin/,
/private/tmp/eaa-demo-entrega-etapa11. Se conservan las demás copias y
los cambios anteriores; no se publica ni se usa una base real.

El panel local ofrece Descargar copia local con documentos. El paquete
incluye PGlite, documentos modernos y catálogo privados compatibles y
conserva firmas inline dentro de DB. Valida hashes, tamaños, rutas y
correspondencia exacta entre manifiesto y base. Rechaza documentos antiguos
sin metadatos completos y firmas externas; no los omite ni usa red para
recuperarlos. El ensayo trabaja en otra copia y conserva los PDF.

Dev admite --restaurar-paquete sin combinarlo con sembrado. Abre otra
sesión con la base y los objetos originales; no migra ni siembra. La guarda
compara estructura completa con un esquema actual fresco y rechaza copias
antiguas o alteradas sin repararlas. Cambios de datos, contadores u OIDs
no se confunden con un cambio de esquema. El archivo original no se escribe.

El recorrido Chrome exportó un contrato y PDF aprobados mediante los flujos
normales, ensayó las cuentas en otra copia, la descargó, la restauró en otro
servidor y comprobó chequera, cuenta, firma contractual y el mismo PDF.
La demo actual también exportó y restauró sus cuatro colegios y cuatro
pasajeros, sin migraciones ni errores de página. No tiene PDF privados
sembrados; su paquete conserva las firmas inline y el resto de la base.

Dos fallos finales detectados y corregidos:
- La exportación tardía producía un download después de logout (reproducción
  roja:1 frente a0 esperado). Ahora espera el blob y comprueba montaje y ruta
  activos antes de descargar; no publica un archivo desde una pantalla abandonada.
- El panel clasificaba por sufijo, aunque la CLI permitía nombres distintos.
  Ahora detecta el formato por contenido acotado. Un paquete .out.gz se
  ensaya y conserva documentos como uno .eaa-local.gz.

Finanzas implementó la reconstrucción cronológica explícita de revisiones,
autorizaciones, cobros, imputaciones, anulaciones y crédito arrastrado, con
triggers activos y SAVEPOINT del integrador. Se corrigieron coerciones de
DNI/UUID, cotejo incompleto de condiciones e importación simultánea de un
lote entre personas. El bloqueo advisory se adquiere antes del pasajero.

La CLI scripts/aplicar-revisiones-local.js recibe JSON completo y una copia
PGlite o paquete, exige esquema actual y genera un archivo nuevo. Conserva
PDF, fuente y respaldo; publica copia e informe 0600 de forma exclusiva y
atómica, sin valores privados en el diagnóstico. No inventa autorización,
fecha o reparto; solo ARS y transferencias pendientes explícitas en este
contrato de entrada. Aún falta su entrada de revisiones desde el panel.
No habilita recargos ni constituye aceptación de originales operativos.

Evidencia:
- General final: 513 casos, 503 aprobados,10 omitidos por requerir PostgreSQL,
  cero fallos. /private/tmp/eaa-etapa11-check-final.log.
- Nueva tanda de revisiones con PostgreSQL temporal: 6/6. Incluye la prueba
  concurrente nueva omitida por modo general: dos personas con mismo lote,
  una importación y un 409, un solo evento, dos reintentos iguales recuperados.
  Los otros nueve condicionales conservan cobertura de la tanda previa de 83;
  no se presenta esa tanda anterior como ejecutada nuevamente aquí.
- Chrome completo antes de los dos ajustes finales: 34/34 suites. Bundle e
  Importaciones se repitieron después: 2/2. Incluye mismo grupo hasta cierre
  del viaje, permisos, catálogos y portal, más restauración con PDF.
- Tanda CLI/compatibilidad/runtime final: 15/15. CLI real DB y paquete,
  replay, rollback tardío, inputs intactos, informe sin PII, archivos 0600,
  rechazo de fuente/objeto/esquema/UTF8/límite/URL/FIFO y publicación parcial.
- Bundle unitario: 9/9; guarda de esquema: 11/11, incluidos datos/OIDs/contadores
  diferentes, ocho alteraciones y cierre de recursos. Esos casos están
  incluidos en la general final, no se suman como nuevos requisitos.
- Revisión visual de Importaciones a 1440 y 390 píxeles, sin desbordamiento.
  Capturas /private/tmp/eaa-etapa11-importaciones-1440.png y
  /private/tmp/eaa-etapa11-importaciones-390.png.

Logs adicionales: /private/tmp/eaa-etapa11-revisiones.log,
/private/tmp/eaa-etapa11-chrome.log, /private/tmp/eaa-etapa11-chrome-final.log,
/private/tmp/eaa-etapa11-integracion-final.log y
/private/tmp/eaa-etapa11-export-tardia-rojo.log (fallo reproducido, corregido).

No hay nuevas migraciones: 0001–0077. Se conservan 251 requisitos,
210 verificados, 36 parciales y cinco faltantes. Históricos ya prepara en
otra rama el contrato tipado, suscriptores y planes, con el recorrido completo
de firma documental y nueva adhesión; ese trabajo no está en esta demo.
No se modificó producción ni se enviaron correos o mensajes externos.


### Duodécima etapa: revisiones y contratos desde el panel local

Entrega de código 212459f, congelada en /private/tmp/eaa-demo-entrega-etapa12-final.
Demo http://localhost:65445/admin/, acceso local libre con datos ficticios.
Las demos anteriores 58951/63719 y todas las ramas fuente se conservan.

- Importaciones ofrece Cuentas (Excel/CSV), Revisiones (JSON) y Contrato
  histórico (JSON). Cada ensayo clona la base o paquete elegido, exige el
  esquema actual y objetos completos, aplica en una transacción y devuelve
  otro archivo. Nunca reemplaza el pool vivo ni los archivos de origen.
- Las revisiones conservan dos cuentas, cuotas, arrastre explícito de 25+15,
  saldo de 60 y cobro sin imputar de 5 en el caso ficticio. El mismo lote
  reintentado coteja la fuente y toda la historia, sin duplicar registros.
- Contratos exige producto y grupo coherentes, dos suscriptores y planes
  explícitos. El caso ficticio incluye 6/12/24 cuotas, condiciones y procedencia.
  No inicializa numeraciones, no abre inscripción ni genera firma/PDF falsos.
  La firma se registra después por Documentación y el flujo habitual, aun
  si sus condiciones verificadas difieren de las pendientes del JSON.
- La cadena contractual probada conserva contrato/planes → paquete A → PDF
  aprobado y firma normal → paquete B → pasajero histórico/cuenta/cobro →
  paquete C, con cuenta y chequera consultables y PDF idéntico. El replay
  conserva una reprogramación posterior del producto y la firma normal;
  no afirma que la fuente documental original haya sido cotejada.
- Límites de fuente 8 MiB, copia 16 MiB y cuerpo 28 MiB, UTF-8 estricto,
  conflictos y fallos tardíos no publican artefactos parciales. La pantalla
  mantiene la última descarga exitosa; salir mientras lee el archivo no
  envía una petición tardía. Solo Administración y origen del panel.
- Auditoría reutiliza su página y el alias importaciones_locales para los
  tres tipos; devuelve lote/contadores/estados tipados, sin suscriptores,
  cláusulas, fuente, autorización, hash ni manifiesto privados.
- Se corrigieron comparaciones sensibles a mayúsculas en UUID de plan actual
  y plan asignado. La fuente, hash y procedencia originales no se normalizan;
  un cambio real de fuente después de aplicar el lote sigue rechazado.

Evidencia de esta etapa:
- General final: 529 casos, 518 aprobados, 11 omitidos condicionales, cero fallos.
  /private/tmp/eaa-etapa12-check-final.log.
- PostgreSQL temporal: 12/12, cero omitidos. Revisiones y contratos con
  conexiones independientes, bloqueos advisory reales, lote/código en
  competencia y rollback tardío/exterior. Los nueve condicionales previos
  conservan evidencia anterior; no se afirma que se repitieron aquí.
  /private/tmp/eaa-etapa12-postgres.log.
- API nueva y auditoría: 11/11 antes de ampliar el caso de tipos contractuales;
  Auditoría ampliada: 6/6. Estas pruebas también están en la general final.
  /private/tmp/eaa-etapa12-api-contratos-final.log y eaa-etapa12-audit.log.
- Chrome afectado antes de integrar contratos: revisiones, bundle e importaciones
  3/3 suites. Administración probó además contratos+revisiones+importaciones,
  17 escenarios. Batería completa integrada: 35/36 suites; falló el título
  del historial al usar el alias compartido de lotes. Corregido en212459f,
  las cuatro afectadas pasaron (admin-workspace86/86,admin-audit-detail,
  contratos-local,revisiones-local). Las otras35 incluyen el grupo único
  hasta el cierre del viaje. Logs eaa-etapa12-chrome-final.log y
  eaa-etapa12-chrome-corregido.log en /private/tmp.
- Revisión visual a 1440 y 390 píxeles sin desbordamiento. Capturas:
  /private/tmp/eaa-etapa12-importaciones-1440.png y -390.png.

Se mantienen 251 requisitos: 210 verificados, 36 parciales y cinco faltantes.
Q05/Q08/Q09 siguen parciales por originales, aceptación y alcance histórico
faltante; no se cierran por superar un ensayo ficticio. Las reglas comerciales
pendientes no se activaron. No hay nuevas migraciones, push, merge a main,
despliegue, datos reales ni correos. La fuente consultada 83acc17 incorpora
49 commits posteriores a 1190160 y conserva un archivo documental sin commit;
se adapta por bloques en otras worktrees, sin pisar la fuente ni esta entrega.


### Decimotercera etapa: adaptación de los cambios posteriores de la otra copia

Fuente congelada 83acc17, delta desde 1190160:49 commits/40 archivos. Se adaptó
el código compatible por bloques, sin reemplazar archivos enteros, el trabajo
anterior del PR83, las notas durables, la auditoría de251 filas ni el helper
del grupo ficticio. La copia fuente y su cambio documental sin commit siguen
intactos. Inventario: [INTEGRACION-ORIGEN-83ACC17.md](INTEGRACION-ORIGEN-83ACC17.md).

Código de la demo 472dfef, http://localhost:52441/admin/, congelado en
/private/tmp/eaa-demo-entrega-etapa13. Las demos de etapas anteriores se
conservan. El último agregado posterior solo amplía pruebas y un SQL de lectura;
no modifica el comportamiento servido por esta demo.

Cambios integrados y comprobados:
- Simulación grupal del segundo vencimiento, solo lectura y Administrador.
  Resume principal/proyección por fecha y excluye bajas; no crea cargos,
  imputaciones ni eventos. Reglas de negocio abre el editor existente.
- Precarga financiera por lote para Mora y control previo. Se mantiene la
  paginación efectiva después de evaluar el estado:23 candidatos se consultan
  en lotes20+3 también para los pagos, sin devolver cuentas internas.
- Atención conserva centavos y cotizaciones exactos; chequera, recibo y
  resumen contractual reutilizan formato decimal sin conversión a Number.
  La prueba incluye9007199254740993centavos, negativos y seis decimales.
  Respuestas401HTML regresan al ingreso antes de parsearJSON; avisos fallados
  permiten reintentar. Notas durables, nonce y autoría originales conservados.
- Caja mantiene sus controles de arqueo/revisión y mejora los encabezados
  accesibles del resumen histórico. Cuentas bancarias espera el resultado
  real del filtro y el buscador comercial prueba su enlace aProductos.
- Operaciones conserva logística y vínculos de grupos después del cierre.
  Los reintentos recuperan el mismo cierre; la rama tradicional no puede
  cerrar una salida estudiantil. La autorización incluye1001 activos y su
  exportación descarga una revisión histórica concreta, aun si los nombres
  actuales cambiaron. La exportación ordinaria conserva su límite1000.
- Auditoría permite consultar revisión/filas/corte de la lista autorizada
  con tipos estrictos, sin volcar filtros ni pasajeros. El caso adicional
  del administrador detectó la dependencia faltante y se adaptó en21727a2.
- Planillas rechaza importes con formato de fecha y exige texto para
  referencias numéricas de16 dígitos. Conserva ceros iniciales, fechas civiles
  1900/1904 y metadatos de altas/planes. El padrón distingue contrato ausente,
  ambiguo y existente sin pasajeros. El estado grupal declara que no coteja
  vencido sin fecha de corte e historia de imputaciones compatibles.
- La guarda documental exige los251 requisitos originales y un mapa exacto
  de cada pendiente con estado, avance técnico y decisión/insumo restante.

Verificación acumulada de esta integración:
- General anterior al inventario y la guarda final:539 casos,528 aprobados,
  11 condicionales,0 fallos. /private/tmp/eaa-etapa13-check-final.log.
- Chrome integrado:36/36suites, incluye mismo grupo hasta cierre del viaje,
  importaciones conPDF y portal. La suite adicional del administrador se
  repitió en raíz tras integrar sus aserciones:87/87.
  Logs eaa-etapa13-chrome-final.log y eaa-etapa13-admin-final.log en /private/tmp.
- Finanzas/Caja sobrePostgreSQL temporal,3/3; incluye consultas20+3,
  rehabilitación, concurrencia y rechazo de cierre con arqueo desactualizado.
  /private/tmp/eaa-dbbff4f-finanzas-postgres.log.
- Operaciones en copia del agente:17API; Chrome5/5con PGlite y5/5conPG temporal.
  Histórico:49pruebas de lector, CLI, alta de identidad y plan separado.
- RootAPI financiero/contractual14/14 yChrome afectado4/4. Se actualizó la
  instrumentación antigua de pagos para exigir lotes20+3 en lugar de buscar
  el aliasSQL previo; las comprobaciones funcionales se mantuvieron.
- Auditoría7/7 API y guarda de pendientes2/2; todas las comprobaciones nuevas
  usan datos ficticios. No se suman como requisitos nuevos.
- Revisión visual de Regla/Operaciones a1440y390sin desbordamiento ni errores
  de página. Capturas eaa-etapa13-reglas-1440.png, eaa-etapa13-reglas-390.png,
  eaa-etapa13-operaciones-1440.png y eaa-etapa13-operaciones-390.png en /private/tmp.

Inventario 0052–0077 adaptado en ded3680, no copiado con numeración antigua:
0076 sigue siendo reenvíos idempotentes y0077 fechas de liquidación. SQL de
solo lectura sobre91 objetos y26 versiones:0051sin ellos,upgrade con ellos y
restore sin migrate con el mismo resultado y datos. Se detectan índice
inválido, trigger deshabilitado, CHECK no validado/sustituido, columna y
función alteradas; cada alteración ficticia revierte por rollback. Se aceptan
solo las dos firmas exactas conocidas de un CHECK0070 antes/después de
pg_dump, por aplanamiento de AND; no se normalizan expresiones arbitrarias.
Esto verifica un inventario seleccionado, no la semántica completa de todas
las migraciones ni el estado de una base remota.

Se conservan251 requisitos:210 verificados,36 parciales y5 faltantes. No se
modificaron migraciones, producción, datos reales ni configuración deGitHub;
los workflows del origen quedan fuera de esta integración local. Las reglas
comerciales y la aceptación/reconciliación de fuentes reales siguen pendientes.
Los pendientes técnicos restantes están individualizados; no se afirma que
lo único restante sea configuración.


Cierre de la tanda final integrada: **540 casos, 530 aprobados, 10 omitidos
condicionales, cero fallos**. Log /private/tmp/eaa-etapa13-check-cierre.log.
Upgrade/restauración repetidos en raíz con PostgreSQL temporal: **2/2**,
/private/tmp/eaa-etapa13-restauracion-postgres.log. Los dos casos también
pasaron en PGlite dentro de la general; el upgrade ya no se omite por defecto.
La batería Chrome integrada mantiene 36/36 y la suite del administrador se
repitió después con 87/87. No se repitió la batería completa por cambios
posteriores exclusivamente en pruebas/documentación. Los otros condicionales
conservan su evidencia PG anterior, sin afirmar que todos se repitieron ahora.


### Decimocuarta etapa: números explícitos, acreditaciones y firmas privadas

Se amplía el ensayo local; todas las escrituras ocurren en copias nuevas con
datos ficticios. No hay cambios en main, producción ni migraciones 0001–0077.
Las 251 filas conservan sus estados:210 verificadas,36 parciales y5 faltantes.

Numeraciones Q04/Q06:
- Helper JSON independiente con origen, identidad y números explícitos. El
  cliente se vincula a un pasajero existente; el contrato individual exige
  una ficha aprobada por el flujo normal de la demo y vínculos coherentes.
- Cliente y correlativo son strings canónicos positivos validados con BigInt,
  hasta int64; no se deducen del DNI ni del sufijo. No se inicializan o
  avanzan series. Si una serie existe, una alta nueva no puede alcanzar su
  siguiente número; si falta, sigue ausente y queda informada en el resumen.
- Autor y fecha de un individual nuevo vienen explícitos. Si ya existía,
  conserva su metadata real: la fuente declarada se archiva por separado y
  no se afirma equivalencia documental. Nombres corregidos posteriormente
  no rompen replay; sí lo hacen IDs, número, ficha, actor o fecha alterados.
- La revisión nativa reprodujo dos deadlocks 40P01 contra assign/review
  normales. Se corrigió tomando todas las referencias del lote antes de
  clientes/contadores, en el orden de aprobación normal. Un fallo tardío
  revierte el lote y conserva el trabajo anterior de la transacción caller.
- API y cuarto modo de Importaciones generan una copia descargable. Admin,
  mismo origen, schema y objetos completos, fuente de 8 MiB, copia de 16 MiB y cuerpo de 28 MiB.
  La auditoría comparte el filtro de lotes y solo muestra contadores; no
  devuelve números, documentos, operador ni origen privados.

Acreditaciones Q09:
- Nuevo evento cronológico ARS con pago, cuenta, extracto, fecha de banco,
  registro UTC, operador y procedencia explícitos. Puede existir entre dos
  revisiones; exige transferencia previa vigente y monto completo exacto.
- Acreditar después de anular se rechaza; anular después conserva el extracto
  con efecto financiero cero del cobro. Un extracto ajeno duplicado revierte
  toda la reconstrucción, sin eliminar el registro anterior.
- Manifest y replay cotejan todas las conciliaciones. Las fuentes antiguas
  conservan su hash/resumen anterior, pero no admiten acreditaciones que no
  figuren en su historia. Caja actual y turnos permanecen intactos.
- CLI existente y panel reutilizan el helper; el resumen muestra contador de
  acreditaciones. El detalle de Atención conserva la fecha bancaria. El
  comprobante PDF actual no imprime cuenta/extracto/fecha de acreditación;
  no se afirma esa cobertura.

Firmas Q15:
- Bundle v2 incorpora el bucket ficticio fichas, PNG, MIME, tamaño y SHA-256
  comprobables. Mantiene lectura v1 y firmas inline sin cambiar referencias.
  No certifica autenticidad contra originales externos no aportados.
- Cada referencia externa exige firma_bucket=fichas antes de deduplicar:
  fila con bucket ausente o contradictorio se rechaza también si otra ficha
  comparte el mismo path. No se normalizan metadatos ni se omiten firmas.
- Un lector por instancia de servidor sirve PNG/PDF a admin y familia propia
  desde memoria, sin fallback REST. El segundo servidor con otro almacén no
  obtiene el objeto del primero. La restauración abre otra demo sin seed ni
  migrate, con la misma firma y documento; fuentes/copia originales intactas.
- Metadata de firma opt-in solo para preparación de PNG/PDF. Las filas del
  panel/Sheets y sus versiones no cambian; se elimina metadata antes del
  PDF/envelope de correo. Correo sigue apagado; la preparación ficticia no
  envía nada. Los documentos antiguos incompletos siguen rechazados.

Trazabilidad: fixture4bfa4c4→251ebd4; helper57cc320→302fd73 y fixe03f489→
bc60950. Finanzas6a99e1c→53e6e45. Root integra API/UI/pruebasca509bd.
Administraciónade11ac/6a00d95/5f4ce5c→80cf3eb/746f21a/e8f45e0;
bucket36b1cbd→ec3133c y runtime a9b1741→616760c. AclaracionesUI1ff3cd4.
Las worktrees de cada agente y la demo previa permanecen intactas.

Evidencia previa al último endurecimiento de metadata:
- General: 561 casos, 548 aprobados, 13 condicionales y cero fallos, log
  /private/tmp/eaa-etapa14-check.log. Chrome 38/38, eaa-etapa14-chrome.log.
- Tanda con flag PG: 19/19, /private/tmp/eaa-etapa14-postgres.log. Incluye ocho
  casos con PostgreSQL nativo (tres de numeración, cinco de revisiones) y
  once fixtures base PGlite; no se presenta todo el agregado como nativo.
- Cuatro de los trece condicionales de la general se ejecutaron en esa tanda;
  los otros nueve conservan evidencia nativa anterior, no repetida aquí.
- Antes del fix de locks: seis de ocho casos y dos 40P01 reales en
  /private/tmp/eaa-identifiers-deadlock-before.log; después ocho de ocho en
  /private/tmp/eaa-identifiers-deadlock-after.log (copia del agente).
- API en raíz: numeraciones/contratos 6/6 y revisiones 4/4; auditoría 8/8. Logs
  eaa-etapa14-numeraciones-api.log, eaa-etapa14-revisiones-api.log y
  eaa-etapa14-audit.log en /private/tmp. Son subconjuntos de la general.
- El cierre de la tanda posterior a los fixes de metadata se registra abajo.

No se cierran Q04/Q06/Q09/Q15 por ensayos ficticios: faltan correspondencias,
fuentes completas y aceptación de originales. La divisa histórica requiere
el turno original completo, con todos los movimientos y arqueos; no se
crea una sesión inventada ni se relaja el esquema para cargar un cobro aislado.
Sigue pendiente diagnóstico JSON por posición/campo sin PII (Q14), además de
reglas comerciales y los demás elementos del mapa de prerrequisitos.


Cierre de etapa 14: **563 casos, 550 aprobados, 13 condicionales omitidos, cero fallos**;
/private/tmp/eaa-etapa14-check-final.log. Los trece condicionales se distinguen
de los casos ejecutados con flag PG: 19/19, con ocho casos nativos y once
fixtures PGlite. Cuatro de los omitidos generales tienen cobertura nativa de
esta tanda; los nueve restantes conservan su evidencia anterior.

Chrome completo antes del fix de bucket: 38/38 suites. Tras el fix final de
bucket/DTO y las aclaraciones, se repitieron firmas, bundle, importaciones,
numeraciones, revisiones y portal: 6/6. Logs /private/tmp/eaa-etapa14-chrome.log
y /private/tmp/eaa-etapa14-chrome-final.log. No se presenta todo el agregado
anterior como repetido tras cambios que solo afectaron esas seis suites.
Pruebas de regresión del agente:27 HTTP y 8 reenvíos, más 11 bundle antes de
ensamblar; los casos nuevos de metadata también están en la general final.

Código 1ff3cd4, demo congelada en /private/tmp/eaa-demo-entrega-etapa14,
http://localhost:58963/admin/. Revisión visual a 1440/390 píxeles sin
desbordamiento ni errores de página; capturas /private/tmp/eaa-etapa14-importaciones-1440.png
y /private/tmp/eaa-etapa14-importaciones-390.png. Se conservan las demos
anteriores, incluida 52441. No producción, datos reales, migraciones nuevas,
correos, recargos, pushes ni merges a main. La auditoría sigue abierta con
251 requisitos originales y 41 pendientes; no se declara completo el sistema.


## Etapa 15 — diagnóstico JSON verificable, 04/12/2026

Código de la etapa 8a3a1fd; demo congelada independiente en
/private/tmp/eaa-demo-entrega-etapa15, http://localhost:64070/admin/.
No se reemplazaron fuentes, ramas de Franco ni demos previas.

Numeraciones, contratos y revisiones conservan sección, posición original
del registro (desde 1) y campo permitido. El índice de una cuota entre
corchetes empieza desde 0 y no equivale a la línea física del JSON. El
panel lo explica. Un error SQL señala registro cuando no demuestra qué
campo falló. No aparecen nombres, documentos, contactos, valores del
archivo ni texto SQL en los diagnósticos.

Se corrigieron dos errores durante la revisión cruzada: una validación de
totales podía conservar el campo de un crédito anterior; un contexto mutable
podía cambiar de fila durante un await. Los errores globales y de replay no
culpan a la última fila. Un validador compartido sin código propio mantiene
su posición segura, status HTTP previo y mensaje genérico. CSV conserva
su contrato anterior. No cambian fuentes, hashes ni manifests.

API, CLI y descarga JSON comprobadas con fallos tardíos y rollback; la última
copia exitosa permanece idéntica después de un rechazo. La CLI conserva
permisos 0600 y el informe coincide con stdout. En escritorio y móvil no
hay desbordamiento. Capturas revisadas en /private/tmp:
eaa-etapa15-diagnostico-revisiones-390.png y las variantes por modo/ancho.

Evidencia de la etapa:
- General: 584 casos, 571 aprobados, 13 condicionales omitidos y cero fallos.
  /private/tmp/eaa-etapa15-check-final.log. La primera ejecución sin permiso
  de servidores locales quedó esperando; se detuvo solo esa tanda propia y
  no se cuenta como aprobada.
- Chrome: 39/39 suites completas; /private/tmp/eaa-etapa15-chrome.log.
  Incluye el circuito del mismo grupo hasta el cierre. Diagnósticos dirigidos
  1/1 suite con tres modos: eaa-etapa15-diagnosticos-chrome-registro.log.
  El primer intento tuvo un error del test al contar el login como escritura
  de importación; se corrigió la línea base después del login.
- API final y transporte: 13/13; eaa-etapa15-api-final.log.
  CLI y transporte de la tanda anterior: 8/8; eaa-etapa15-cli.log.
- Tanda con flag PG: 30/30, mezcla pruebas PGlite con casos nativos de
  concurrencia; eaa-etapa15-postgres.log. Contratos nativos por separado:
  5/5 contando el contenedor y sus cuatro subpruebas;
  eaa-etapa15-contratos-postgres.log. No se presenta todo el agregado como
  ejecución nativa. Los demás condicionales conservan evidencia previa.
- Auditoría íntegra: 2/2; eaa-etapa15-auditoria.log.

251 requisitos originales: 210 verificados, 36 parciales y cinco faltantes.
Q14 conserva estado parcial por aceptación de originales. No hubo nuevas
migraciones, producción, servicios reales, correos, recargos, push ni main.

Siguiente tramo aislado: recuperación de sesión en Auditoría/Importaciones,
solicitudes históricas de tutor sin verificación automática y validación pura
del arqueo de turnos completos. No se presentan como importación operativa
terminada ni como funciones incluidas en esta demo congelada.


## Etapa 16 — sesión de Configuración y solicitudes históricas de tutor

Código 8d4c173, demo congelada /private/tmp/eaa-demo-entrega-etapa16,
http://localhost:49860/admin/. Las demos 64070, 58963 y anteriores se
conservan. La copia fuente permanece en 83acc17 con su edición local de
DECISIONES-PENDIENTES intacta. Sin push ni merge a main, despliegue,
Supabase, datos reales ni correos. No se añadieron migraciones: el esquema
local continúa hasta 0077. Recargos automáticos siguen desactivados.

Cambios integrados y límites:
- Administración: 8573b17→1b04b10. Auditoría e Importaciones tratan 401
  antes de JSON/blob, vuelven al login y recuperan su función al reingresar.
  Solo el montaje vigente puede perder sesión o descargar; respuestas
  tardías se cancelan. Los 403 conservan su tratamiento y no revocan sesión.
- Históricos: c484940→cd7b84e y 2940e1a→bc87efd. Solicitudes de tutor
  explícitas se ensayan únicamente en otra copia; quedan pendientes, con
  identidad/contacto, aceptación declarada, fecha y procedencia originales.
  No se crean responsables, vínculos, verificaciones, invitaciones ni
  sesiones automáticamente. La aceptación declarada no verifica identidad.
- El circuito normal de revisión exige confirmar identidad/autorización;
  recién después permite invitación y portal propios. Servidor verificado
  con PGlite y PostgreSQL temporal. Replay coteja el estado pendiente inicial;
  si luego hubo revisión legítima, rechaza sin revertirla ni borrar vínculos.
- Root integra el modo en Configuración → Importaciones, con el mismo
  componente/diseño. La descarga conserva archivos y DB compatibles; el
  origen sigue intacto. Un error conserva la última copia exitosa. Auditoría
  solo devuelve lote/contadores tipados, nunca el expediente familiar.
- Finanzas: dac700f/65a3799→879c9f2/9616d02. Validador PURO de la fuente
  completa de un turno cerrado, con BigInt, tasas originales y arqueo por
  moneda/unidad al cierre. Orden explícito original resuelve empates; no se
  infiere del orden del archivo. Correcciones posteriores conservan el
  arqueo. Todavía NO importa el turno ni verifica sus FK o completitud
  documental. Falta el coordinador de varios pasajeros, Turismo y bajas.
- Prueba cruzada b02e2af→54aeaeb: barreras PostgreSQL en ambos órdenes de
  replay y revisión normal. Revisión y vínculos legítimos permanecen intactos.

Evidencia consolidada:
- General: **608 casos, 592 aprobados, 16 condicionales omitidos, cero
  fallos**; /private/tmp/eaa-etapa16-check.log.
- Chrome completo: **41/41 suites**, eaa-etapa16-chrome.log. Incluye el
  grupo ficticio hasta el cierre, el ensayo de tutor y siete escenarios de
  recuperación de sesión. En el primer dirigido la expectativa textual del
  test de tutor pedía otra redacción equivalente; se corrigió la aserción,
  no el comportamiento. Ese intento fue 3/4 y no se cuenta aprobado.
- Tutor dirigido: 1/1, eaa-etapa16-tutores-chrome.log. Exportación tardía del
  bundle ahora espera cancelación real, no lectura completa de un cuerpo
  cancelado; conserva la prueba de cero descargas tras logout.
- Helper de tutores: seis aprobadas y una omisión condicional en PGlite,
  eaa-etapa16-tutores.log; siete/siete en PostgreSQL temporal,
  eaa-etapa16-tutores-postgres.log. Concurrencia con revisión normal 2/2
  nativas, eaa-etapa16-tutores-review-postgres.log. No todos los condicionales
  de la general se repitieron aquí; se conserva la evidencia anterior.
- API tutores: 3/3, eaa-etapa16-tutores-api.log. Auditoría segura 9/9,
  eaa-etapa16-auditoria.log. Diagnóstico común/transporte 11/11,
  eaa-etapa16-diagnosticos.log. Validador puro de Caja 10/10,
  eaa-etapa16-caja.log. Son subconjuntos de la general, no requisitos nuevos.
- Auditoría/guardas documentales: 14/14, eaa-etapa16-docs.log.
- Capturas revisadas 1440/390: /private/tmp/eaa-etapa16-tutores-1440.png
  y /private/tmp/eaa-etapa16-tutores-390.png; sin desbordamiento. Demo
  comprobada: /admin/ 200 y capability tutores=true con respuesta 200.

Se conservan los **251 requisitos: 210 verificados, 36 parciales y cinco
sin implementar**. No se cierran Q06/Q09/Q14 por fixtures ficticias ni se
afirma que lo único pendiente sean decisiones del dueño. Faltan fuentes
aceptadas y desarrollo técnico identificado en el mapa de prerrequisitos.

Continuidad aislada, fuera de esta demo: recuperación de sesión en Cuentas
financieras/Sucursales (reproducción antes de editar), contexto de Caja en
reconstrucción financiera antes de un coordinador completo e inventario de
referencias de catálogo en respaldos. Sin red para descargar recursos
externos ni nuevos comportamientos comerciales.


## Etapa 17 — sesiones, respaldo del catálogo y contexto de Caja

Código ecdb582, demo congelada /private/tmp/eaa-demo-entrega-etapa17,
http://localhost:57459/admin/. La demo 49860 y las anteriores se conservan.
La fuente 83acc17 continúa intacta, incluida su edición local de
DECISIONES-PENDIENTES.md. Ningún push, merge a main, Supabase, dato real,
despliegue ni correo. Sin migraciones nuevas: se mantiene hasta 0077.

Integración por deltas y revisión cruzada:
- Catálogo: 466dd36/1719c59 → 67ce9a5/8d4efb4. Galería API exige medio y
  relación del mismo paquete; faltantes o medios ajenos impiden exportar y
  restaurar. ASSETS y UUID API en mayúsculas respetan la validación normal
  sin cambiar el JSON original. Bytes, hashes y formatos v1/v2 conservados.
  Recursos del sitio/HTTPS/videos se cuentan como NO empaquetados, sin
  revelar rutas ni descargarlos. El panel aclara el alcance del respaldo.
- Sesión: 51938a4/e214878 → e46727d/9ee645f. Bancos, directorios (incluida
  Agencia/Reservas), Usuarios y diagnóstico tratan 401 vigente antes de
  JSON. Respuestas viejas se cancelan y no actúan sobre otra ruta/sesión,
  aunque el DOM anterior siga conectado mientras carga un módulo lazy.
  GET/POST, 403, borradores, reingreso y guardado único tardío verificados.
  En app.js solo cambia loadAdminSystemStatus, sin reemplazar trabajo ajeno.
- Caja: 958378c/a90b824 → 0acb811/34f4ebf. Extensión INTERNA de revisiones
  inserta sesión/divisa originales en el cobro; exige contexto/hash completo,
  reserva propietaria y sesión cerrada exacta. El primer review detectó
  que redondear timestamps permitía +1µs; se corrigió para comparar micros.
- 40178b6/e286bb4 → d44a091/1aac42e. La revisión independiente encontró
  que un cobro de otro pasajero podía contaminar una sesión sin fallar el
  replay de la primera historia. Ahora coteja TODOS los movimientos
  materializados de esa sesión contra el subconjunto declarado: extra,
  alteración o metadata ajena rechaza, sin reparar ni congelar los hijos
  todavía pendientes. Control positivo admite luego otro hijo legítimo.
- Esta extensión no es el importador completo. En la demo sigue rechazando
  acreditaciones, anulaciones, correcciones y bajas dentro del contexto
  nuevo de paquete; el modo independiente anterior conserva su soporte.
  El coordinador más amplio da6f28f permanece en copia aislada para revisión,
  sin API/UI y con dos casos aún pendientes (mapeo de banco ARS de hija y
  movimientos posteriores a la decisión de baja). No se declara cerrado Q09.

Evidencia consolidada:
- General: **623 casos, 606 aprobados, 17 condicionales omitidos, cero
  fallos**; /private/tmp/eaa-etapa17-check.log.
- Chrome: **43/43 suites completas**; /private/tmp/eaa-etapa17-chrome.log.
  Incluye el grupo único hasta su cierre y las nuevas pruebas de sesión.
  Dirigidas Bancos/directorios/bundle 4/4: eaa-etapa17-chrome-dirigido.log.
- El primer dirigido de Usuarios/Perfiles fue 2/3 por error del test, y la
  repetición intermedia 0/1; no se cuentan aprobados. Playwright de raíz usa
  1.66 alpha; el agente usó inicialmente 1.49. Con times:1, el alpha retiraba
  interceptores mientras otra ruta seguía retenida. El test ecdb582 mantiene
  handlers hasta finalizar y los retira explícitamente, sin ocultar errores
  ni cambiar producto. Pasó en la general Chrome con la versión de raíz.
- Contexto/TDD: 10 aprobadas y una omisión condicional en PGlite,
  eaa-etapa17-caja-contaminacion.log; 11/11 con PostgreSQL temporal,
  eaa-etapa17-caja-contaminacion-postgres.log. Las 11 son nativas en esta
  selección; no confundirlas con la selección mixta de abajo.
- Bundle + catálogo + revisiones/contexto, antes del refuerzo de contaminación:
  31 casos, 29 aprobados y dos condicionales; eaa-etapa17-integracion.log.
  Contexto/revisiones con flag PG 16/16 mezcla fixtures nativos y PGlite;
  eaa-etapa17-contexto-postgres.log. No se afirma que todos sean nativos.
- TDD independiente del agente: control positivo y cinco contaminaciones
  antes del fix daban 1 pass/6 fail contando contenedor; después 7/7 tanto
  en PGlite como PG. La prueba no repara alteraciones externas al SAVEPOINT.

La auditoría mantiene **251 requisitos: 210 verificados, 36 parciales y
cinco faltantes**. El mapa de prerrequisitos declara ahora otras brechas
técnicas reales que no son decisiones del dueño: nacimiento/tipo documental
en altas históricas y reconstrucción as-of del estado al corte.

Continuidad aislada: Históricos entregó beff6af/28ff384 para revisión
(nacimiento y tipos, todavía fuera de la demo); Administración desarrolla
lector as-of estricto sin tocar el previsualizador; Finanzas continúa el
coordinador completo y el mapeo bancario. Ninguna de esas tareas se cuenta
como integrada o verificada en esta entrega. Recargos siguen apagados.

Actualización del tramo siguiente, todavía NO integrado: la rama privada de
Caja entregó da6f28f → dce8653 → 5a4d080. El mapeo ARS de acreditación de
hija/global ya tiene pruebas privadas y un review encontró/corrigió el
rango de fecha bancaria respecto del cobro/registro. Esos resultados no se
suman a la entrega 17. Sigue pendiente el cotejo as-of de actividad posterior
a la decisión de baja, sin inventar política de mora. DOB/tipos también
permanecen aislados para revisión. La demo verificada se conserva.

## Etapa 18 — integración local en curso

La demo de la etapa 17 permanece congelada. Esta etapa integra deltas en
`agustin/paralelo-etapa2`; no modifica producción ni la copia fuente 83acc17.
Se mantienen los 251 requisitos y sus estados: 210 verificados, 36 parciales,
cinco sin implementar. Las pruebas siguientes acreditan componentes, no la
aceptación de archivos históricos reales ni el cierre de requisitos completos.

- Identidad histórica: beff6af/28ff384 incorporados como 7b00d60/e2b3ec2.
  Nacimiento informado opcional, sin sobrescribir personas existentes;
  DNI, Pasaporte, LC y LE con claves por contrato/tipo/número. Las cuotas
  y cobros ambiguos requieren tipo explícito. Se conservan ceros y formatos.
  Pruebas dirigidas: 67/67, eaa-etapa18-identidad.log.
- Navegador: dada34e incorporado como 4aecb49. Menú Importaciones, alta
  optativa, API real, descarga y restauración en otra base. XLS/XLSX con
  calendario Excel 1904 y CSV multilínea conservan nacimiento y cuatro
  identidades diferentes con el mismo número. Rechazo ambiguo conserva
  fuentes, última descarga y base abierta. Chrome 1/1 suite con cuatro
  comprobaciones, eaa-etapa18-identidad-chrome.log, repetida por integración.
- Saldos al corte: c92a137/907cc52/696b7bb incorporados como
  69391e3/6928562/e37245b. Lector interno de solo lectura con corte UTC
  explícito, cronología original y microsegundos. No confunde fecha bancaria
  con registro de acreditación ni ARS con la moneda recibida. Cuentas
  posteriores al corte se informan sin inventarles importes. Evidencia:
  16/16 PGlite incluyendo planes (eaa-etapa18-corte.log) y 7/7 del lector
  con PostgreSQL efímero nativo (eaa-etapa18-corte-postgres.log).
- Agregados de arqueo: 964ec55 incorporado como 00dd005. Límite por
  movimiento conservado; el total y diferencia usan límites derivados del
  máximo de movimientos admitido, con BigInt, evitando rechazar sumas válidas.

Todavía en copias aisladas: contraste grupal CLI con corte explícito y
coordinador completo de Caja/bajas. La revisión cruzada reprodujo aceptación
incorrecta de cobro e imputación posteriores a la ejecución de baja; Finanzas
lo corrige antes de integrar. La actividad legítima entre decisión y ejecución
debe conservarse. No hay endpoint nuevo para ese coordinador ni regla de
mora histórica inventada. Recargos automáticos siguen apagados.


## Consolidación de la etapa 18 — identidad, corte histórico y Caja

Código de la demo: 9a1a4b0. Copia congelada independiente:
/private/tmp/eaa-demo-entrega-etapa18, http://localhost:61423/admin/.
Libre, con datos ficticios y sin servicios reales. Se conserva la demo 17
57459 y la fuente 83acc17 con su modificación de decisiones sin sobrescribir.
No se tocó main, producción, datos reales ni correo; sin migraciones nuevas.

Integración revisada:
- 7b00d60/e2b3ec2 y 4aecb49: nacimiento explícito y documento tipado en
  importación tabular, con pruebas reales de Excel/CSV, copia y restauración.
- 69391e3/6928562/e37245b: reconstrucción financiera de solo lectura al corte
  UTC explícito. Diferencia fecha de registro bancario de fecha de acreditación,
  moneda recibida de ARS y cuentas futuras de importes cero inventados.
- 026962a/af72f12/fdb89c4/6696ac0/9a3a64a: coordinador privado de turno
  completo. Conserva movimientos de Estudiantil y Turismo, divisas/tasas
  originales, egresos, banco, anulaciones, correcciones posteriores al cierre,
  bajas/liquidaciones versionadas y devoluciones. Arqueo original congelado;
  el replay coteja manifiesto global y no repara filas borradas o movidas.
- El primer review bancario detectó fechas fuera del rango original; se
  corrigieron. Un segundo review reprodujo cobro/imputación después de una
  baja ejecutada: la aplicación y replay antes aceptaban pero el lector fallaba.
  Ahora rechaza sin alterar 20 tablas ni la transacción del llamador. Mantiene
  el pago legítimo entre decisión y ejecución con snapshots 4000/8000 y
  6000/6000. Reproducción independiente antes falla, después 2/2 verdes.
- Las bajas se cotejan por cada instante original, nunca con el saldo actual.
  La mora declarada queda preservada como expediente NO cotejado y no causa
  efectos nuevos. La auditoría y resumen lo declaran expresamente; no afirman
  que la cuenta al decidir esté totalmente verificada.
- 29d0f7e: CLI grupal con --corte-utc y copia explícita; RR READ ONLY,
  cuatro campos y deuda firmada. Historia, identidad, cobertura o baja
  insuficientes son no_determinable. Sin corte mantiene contraste actual parcial.
- 3635b6b: el review reprodujo falso sin_diferencias_asof cuando una fila
  individual se descartaba como totales. Ahora CI en fila2 rechaza la estructura
  con diagnóstico fijo, sin publicar el número ni inferir nuevos totales.
- 9a1a4b0: ensayar-caja-historica.js conecta el paquete a CLI sobre otra copia.
  Fuente/backup obligatorios y acotados; esquema y objetos comprobados antes
  de importar. Salidas nuevas exclusivas 0600; rollback de artefactos ante
  fallo de publicación. Conserva PDF, copia original, Caja abierta y fuentes.
  No tiene endpoint de paquete ni sustituye aceptación documental.

Evidencia dirigida de integración (archivos en /private/tmp):
- eaa-etapa18-identidad.log: 67/67; identidad-historica en Chrome: 1/1 suite,
  cuatro comprobaciones (XLS, XLSX, CSV y rechazo ambiguo).
- eaa-etapa18-corte.log: 16/16 PGlite con planes; corte-postgres.log: 7/7
  nativos del lector. No confundir selecciones con contadores de funciones.
- eaa-etapa18-integracion-postgres.log: 27 casos, 26 aprobados y una omisión
  explícita de CLI que restaura PGlite. Lector, paquete y contraste grupal.
- eaa-etapa18-replay-postgres.log: 19/19, contaminación y revisiones; la
  selección combina casos nativos y fixtures que siguen en PGlite.
- eaa-etapa18-estructura.log: 38/38, parser original, corte y estructura nueva.
- eaa-etapa18-caja-cli.log: cinco pruebas de procesos CLI aprobadas, incluidos tar/bundle,
  documentos, monedas, arqueo, bajas, replay, errores y destinos exclusivos.
- eaa-etapa18-chrome-final.log: 44/44 suites, grupo ficticio hasta el cierre.
  La pasada comenzó en 29d0f7e; las últimas dos incorporaciones son CLI/parser
  y tienen las verificaciones dirigidas anteriores, sin cambios de interfaz.
- Regresión intermedia 29d0f7e: 663 casos, 645 aprobados y 18 omisiones;
  eaa-etapa18-check-final.log. La regresión con ambas últimas incorporaciones
  terminó con 672 casos, 654 aprobados y 18 omisiones condicionales, cero
  fallos; eaa-etapa18-check-entrega.log.

Se mantienen 251 requisitos: 210 verificados, 36 parciales y cinco faltantes.
Matriz y tareas agregan evidencia sin alterar nombres, orden ni estados por
una prueba ficticia. Fuentes comerciales originales siguen pendientes.

Próxima etapa aislada: Administración conecta el contraste grupal al panel
sobre copia obligatoria; Finanzas amplía identidad tipada en formatos JSON
sin cambiar V1/hash/replay; Históricos revisa numeraciones/tutores y sus
vínculos. No se cuentan entregados por estar en una rama o tener tests core.


## Etapa 19 en curso — posterior a la demo congelada

La entrega verificada sigue siendo 9a1a4b0 en 61423. El código de integración
avanzó a 499703f sin alterar esa demo, main ni la copia de Franco.

Integrado, con verificación dirigida:
- Formatos V2 tipados de revisiones/turnos/paquetes: bb05ec7/48f68ce.
  Con flag PostgreSQL temporal, 55/55 casos; eaa-etapa19-identidad-postgres.log.
- Migración LOCAL 0078 y revisión de tutores por tipo+número: 4671e96/e538587.
  Preflight rechaza relaciones heredadas incompatibles sin corregirlas ni
  desverificarlas. fe31203 habilita la prueba nativa: 6/6 con PostgreSQL16,
  incluidos 77→78, unicidad tipada y replay V1 exacto.
- API/Interfaz de estado grupal: 0657df0/647d89f/a91f7bd. Copia explícita,
  cuatro importes al corte, sin escritura ni nueva copia. Índices de presencia
  conservan filas incompletas al excluir columnas privadas. API/parser 17/17;
  Chrome dirigido con revisiones tipadas e importaciones 3/3 suites.
- f34ae27 agrega consumidores reales de V2, CLI y Chrome. No transforma fuentes.
- fadb53f corrige fusión DNI/Pasaporte al crear persona y colisión del identificador
  al aprobar. DNI conserva formato anterior; no-DNI nuevo incluye el tipo.
- 499703f agrega V2 en numeraciones/tutores con fuentes, hashes y replay V1
  preservados. Selección SQL con flag PostgreSQL temporal: 28/28,
  eaa-etapa19-relaciones-postgres.log. Aprobaciones normales, no simuladas.

Trabajo aún aislado y NO contado como entrega:
- Finanzas: edición legacy con identificador estable ya conserva Pasaporte
  (3725ac1; cuatro pruebas). Todavía debe resolver UUID explícito cuando falta
  legacy_id, transportarlo en la UI y evitar claves de Pagos basadas solo en
  grupo/número. Se reprodujo cambio de otro DNI por fallback; no se declara
  cerrado mientras ese caso y Chrome real estén pendientes.
- Históricos: listPasajerosAdmin expone tipo y revisión visual de tutores usa
  tipo+número; cuatro puntos acotados de app.js y nueva prueba Chrome.
- Administración: API de paquete Caja integrada en 7cba12b y dirigida
  API/edición 9/9, incluyendo diagnóstico seguro. Interfaz/Chrome ya probados
  en copia aislada; faltan revisión e integración de su commit final.

No se suman estas ramas al conteo verificado por existir. Pendientes generales
siguen 41 de 251. La migración 0078 no fue aplicada a Supabase ni a datos reales.
Recargos y correo continúan sin activar. Falta regresión completa de etapa 19.


## Etapa 19 — entrega local verificada del trabajo paralelo

Corte: 5 de diciembre de 2026. Rama agustin/paralelo-etapa2, repositorio común
conservado en el-angel-azul-web del workspace. Candidata congelada 00753fa:
/private/tmp/eaa-demo-entrega-etapa19, http://localhost:53135/admin/.
Acceso local libre y datos ficticios. Se conservan la demo 18 (61423), las
anteriores, la fuente 83acc17 y su edición local de decisiones. No se modificó
producción, main, Supabase real, correo ni las credenciales del administrador.
No hubo push ni despliegue.

### Cambios integrados y comprobados

- Identidad financiera V2: aa0d692/91b3bf9 incorporados como bb05ec7/48f68ce.
  Revisiones, turnos y paquetes admiten DNI, Pasaporte, LC y LE por tipo/número.
  V1 conserva fuente, huella, IDs y replay; convertir una fuente bajo el mismo
  lote sigue siendo conflicto. Fuente original no se normaliza ni se completa.
- Contraste grupal: f233238/fed0376/8fe746b incorporados como
  0657df0/647d89f/a91f7bd. CLI, API y panel comparten parser y lector al corte.
  La copia y el instante son obligatorios; cuatro importes y deuda firmada.
  Índices de presencia conservan filas incompletas al excluir columnas privadas,
  sin fabricar valores. No usa la base abierta ni genera otra copia.
- Paquete completo de Caja: 8654d4d/ceb88be incorporados como 7cba12b/b6666cd.
  CLI, API y panel exigen copia explícita para el turno completo; preservan PDF,
  arqueo multimoneda, banco, anulaciones, correcciones, bajas y devoluciones.
  Reintentos cotejan todo el manifiesto; error tardío revierte el lote y conserva
  la última descarga. Cotejo documental, mora histórica y verificación completa
  al decidir siguen expresamente pendientes; no los sustituye un JSON válido.
- Tutores: 84c5e3f/f9acc6d/7928adc incorporados como
  4671e96/e538587/fe31203. Migración 0078 aditiva, SOLO LOCAL: tipo del PAX,
  unicidad tipada y preflight que rechaza herencias incompatibles sin asignar
  tipos, reparar datos ni conceder acceso. Prueba incremental 77→78 conserva
  eventos, instantes y replay V1 exactos. PostgreSQL temporal: 6/6 sin omisiones.
- b089165 → fadb53f corrige dos fallos normales reproducidos: la adhesión
  fusionaba DNI/Pasaporte con igual número y la aprobación colisionaba el
  legacy_id. Ahora la persona conserva el tipo; DNI conserva su identificador
  anterior y solo las altas no-DNI nuevas incorporan un prefijo tipado.
- 7445db3 → 499703f conecta numeración y solicitudes de tutor V2 a aprobaciones
  reales, sin simular fichas aprobadas ni inferir números o vínculos.
- 40815ad/672ecfc → 6716f40/123facf: DTO con tipo y UUID para legacy nulo;
  revisión visual elige exclusivamente el pasajero correcto y exige verificación
  humana antes del vínculo y de la invitación. Cuatro tipos/igual número pasan
  por Importaciones, dos restauraciones, revisión, invitación y portal normal.
- 45fcffc → 405b700 corrige otro falso estado: una adhesión pendiente sin PAX
  mostraba Pasajero registrado. Ahora exige un pasajero real; aprobar la ficha
  actualiza el estado pero no vincula automáticamente al tutor.
- d41de6f/90fc521/4a4c6a9 → 3725ac1/04010b0/775da80: el editor preserva letras
  y ceros, resuelve UUID persistido y no adopta otro DNI cuando falta legacy.
  SCHEMA, transporte, guardas, bloqueos, versiones y auditoría comparten la
  misma identidad. UUID inválido/contradictorio, stale o alias ambiguo rechazan.
  DELETE respeta las restricciones anteriores y no declara éxito sin borrar.
- Pagos usa identidad estable en selección, medicina, cuenta, historial y
  contador; dos legacy nulos ya no se mezclan. Alta legacy seguida de Pagos
  sin recargar conserva la resolución por mapa tipado antes del ID temporal.
  Revisión cruzada sobre 775da80 confirmó las funciones reales sin nuevos fallos.

### Evidencia final

Los logs están en /private/tmp; no contienen valores de configuración real.

- eaa-etapa19-check-entrega.log: 720 casos, 702 aprobados, 18 omisiones
  condicionales, cero fallos y cero TODO. Son pruebas, no 720 funcionalidades.
- eaa-etapa19-chrome-final.log: 49/49 suites. Incluye el mismo grupo ficticio
  desde Colegio hasta cierre del viaje y los nuevos circuitos tipados.
- eaa-etapa19-identidad-postgres.log: 55/55 con flag PostgreSQL temporal;
  combina validadores puros y pruebas SQL. No se afirma que todos abran una DB.
- eaa-etapa19-tutores-postgres.log: 6/6 del esquema/revisión, incluido 77→78.
- eaa-etapa19-relaciones-postgres.log: 28/28 de relaciones, alta y aprobación.
- eaa-etapa19-uuid-integracion.log: 8/8, incluyendo HTTP real y control optimista.
- eaa-etapa19-grupal-api.log: 17/17 parser/API; edición y paquete API 9/9 en
  eaa-etapa19-edicion-caja-api.log. CLI V2 y Chrome de revisiones tipadas también
  verifican restauración, fuentes y última descarga ante conflicto.
- eaa-etapa19-caja-grupal-chrome.log: 2/2 suites dirigidas; tutores-chrome-final:
  1/1 suite con cuatro comprobaciones del circuito real y registro pendiente.
- La primera general (eaa-etapa19-check-final.log) dio 701 aprobados, un fallo
  y 18 omisiones: una prueba de ALTA NUEVA copiaba el UUID del registro usado
  como plantilla. El rechazo 409 era correcto. 00753fa vacía solo ese campo
  en la entrada nueva; no cambia aserciones, permisos ni código del producto.
  payments-ledger dirigido pasó 8/8 y la repetición completa dio el verde final.
- eaa-etapa19-docs-final.log: 14/14 guardas e integridad de auditoría; los
  251 requisitos originales se conservan con sus estados vigentes. Demo responde 200 en
  admin, cuentas bancarias, diagnóstico e Importaciones; estadoGrupal y
  cajaHistorica disponibles únicamente en el entorno local.
- Vista escritorio 1440 y móvil 390 inspeccionadas. El fullPage móvil repetido
  era un artefacto de captura: se verificaron scroll real, boundingRects y
  elementFromPoint para archivo/resumen/descarga. Capturas de viewport correctas
  en eaa-caja-panel-capturas; ninguna corrección CSS ficticia se contabiliza.

### Auditoría y preparación para el siguiente paso

Se conservan los 251 requisitos originales: 210 verificados en local,
36 parciales y cinco no implementados. No se declara terminado el sistema
ni se convierte una prueba ficticia en aceptación de datos reales.

Los 41 pendientes están íntegros en PENDIENTES-Y-PRERREQUISITOS.md y la matriz.
Requieren reglas comerciales/autoridades todavía no definidas, correspondencia
con fuentes originales completas, DNS/remitente o autorización de operación
real. Los circuitos contables de cargos, bonificaciones, recargos y ajustes y
las automatizaciones no definidas continúan pendientes: no son solo un campo
por configurar. Se mantiene la rehabilitación sin recargo confirmada.

No queda un fallo técnico independiente conocido de los escenarios locales
comprobados en esta entrega. La autorización para reglas/datos reales o
producción no se presume. Antes de una publicación futura corresponde revisar
los 41 pendientes, comprobar el catálogo real de migraciones y aplicar solo las
migraciones explícitamente autorizadas. 0078 no fue aplicada a Supabase real.
Recargos automáticos y correo siguen sin habilitar. Ningún agente conserva una
edición de producto pendiente de esta etapa.


### Campaña VSL — preparación local para publicar

Rama `agustin/landing-vsl`, desde main `ab08250c`. Nueva ruta `/viaje-egresados/` con diseño aprobado, video MP4 con rangos y API de consultas persistentes. Tabla privada separada, SQL reservado 0094 en `supabase/pendientes/` para no colisionar con 0087–0093 de Franco. No se cambiaron Home, panel ni cuentas. Prueba móvil integrada con PGlite: video reproduciendo/pausando y formulario completo con datos ficticios. Detalle y bloqueo en [publicación VSL](CAMPANA-VSL-PUBLICACION.md). Sin despliegue ni escritura oficial: revisión automática exige autorización específica para reconectar Hostinger a GitHub; también falta autorizar el alta de la tabla.

Validación final campaña: `npm run check` con 792 aprobadas, 0 fallidas y 62 omitidas (854 en total). Push a GitHub rechazado por revisión automática; se conserva rama y commits locales, sin PR ni cambios remotos.
