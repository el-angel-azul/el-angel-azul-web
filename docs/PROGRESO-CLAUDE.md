# Progreso de Franco y Claude Code

Registro para los avances de Franco. El punto de partida es el
[reparto de funcionalidades](COORDINACION-EQUIPOS.md). Al tomar una tarea,
anotar su ID, rama, archivos compartidos, prueba, evidencia y dependencia.

El PR #83 es el último trabajo de Franco identificado para esta
integración. Los detalles de la reconciliación están en el
[reporte integral](AUDITORIA-INTEGRAL-ESTADO-ACTUAL.md).

## Baja automática por mora (01/01/2027)

- **Estado:** rama `fran/baja-automatica`, PR 154 en borrador hacia `main`. Incluye
  los PR 148 y 152 y se mergea después de ellos. Migración **0094** sin aplicar en ninguna
  base real: va después de la 0093 y antes de publicar el código. La 0092 queda
  sin usar.
- **Nace apagada.** La enciende Total o la cuenta `admin` en Seguimiento de mora › Bajas previstas,
  confirmando cuántas bajas se darían ese día. Apagarla es inmediato.
- **Quién da las bajas:** solo `POST /api/tareas/bajas-automaticas`, con la clave
  `EAA_TAREAS_CLAVE` (32 caracteres o más) en `Authorization: Bearer`. Sin la
  variable rechaza todo. Ninguna pantalla da bajas.
- **Cada baja** bloquea al pasajero, vuelve a calcular y se firma «Sistema», con
  cuota, fechas y deuda. La liquidación queda pendiente y se carga después desde
  la misma solicitud.
- **Feriados:** 2026 sale del calendario oficial. 2027 no estaba publicado al
  programarla: hasta que Total lo cargue, el sistema no da bajas y lo avisa.
- **Fecha única:** `startsOnSql`, en `lib/installment-surcharge.js`. La usan
  recargo, suspensión, lista y baja.
- **Liberados:** lo que venció mientras estaba de baja ya no cuenta como atraso.
  La cuota del mes de una inscripción o vuelta posterior al 15 cuenta desde el 16
  del mes siguiente (`benefitDueSql`, sobre la fecha única).
- **Falta:** OK del dueño, aplicar la 0094, cargar los feriados y programar la
  tarea en el hosting.
- **Prueba:** `scripts/baja-automatica.test.js`, `scripts/e2e/baja-automatica.e2e.js`.

## Cuentas y perfiles más simple (28/12/2026)

- **Rama:** `fran/cuentas-simples`, salida de `fran/integracion-ronda1`
  (`e1963d7e`). PR 152 en borrador hacia `main`; ya incluye el PR 148 y se
  mergea después de él. No agrega migraciones.
- **La cuenta `admin` es Total** (decisión del 01/01/2027): `panelProfile`, en
  `lib/admin-access.js`, la traduce para todos los permisos y para el panel.
  Ahora reabre la caja, rehabilita para viajar y ve Comercial y Actividad en el
  menú. Como Total, para cobrar Turismo desde Caja necesita el turno abierto. No
  se puede deshabilitar ni cambiar de perfil.
- **Lista:** persona, usuario para entrar, perfil e ingreso («Puede entrar» o
  «Falta la clave»). Las deshabilitadas quedan plegadas al final. Dos cuentas
  habilitadas con el mismo nombre muestran un aviso. En celular, tarjetas.
- **Editor y alta:** solo Total, Caja con administración y Administración, con
  una línea cada uno. Un perfil viejo figura como «Perfil anterior» y no se
  manda al servidor si no se elige otro. La variable de la clave aparece solo al
  abrir una cuenta sin clave.
- **Se fue de la pantalla:** volver un agente a la configuración del servidor.
  La API lo sigue aceptando.
- **Prueba:** `admin-users`, `admin-profiles`, `admin-identities` y
  `admin-workspace` en `scripts/e2e/`, con datos ficticios. La cuenta `admin`:
  `scripts/ronda1-permisos.test.js` y las e2e de Caja.

## Bajas previstas (26/12/2026)

- **Estado:** rama `fran/bajas-previstas`, PR 148 en borrador hacia `main`.
  Incluye el PR 150 y se mergea último. Sin migración ni tarea programada.
- **Hecho:** pestaña «Bajas previstas» en Seguimiento de mora, de solo lectura.
  Muestra la cuota, desde cuándo está en mora, el 15 del segundo mes, la deuda
  con su recargo, la fecha prevista y el motivo si quedaría afuera o necesita
  revisión. El cálculo está solo en `lib/student-planned-withdrawals.js`.
- **Reglas del dueño (12/2026):** la fecha prevista es 5 días hábiles después del
  15 del segundo mes. Con una parte de la cuota paga, la decide una persona.
- **Mora:** usa la fecha del recargo y de la suspensión (`startsOn`). Ya no pide
  regla de mora del contrato.
- **Quien volvió de una baja:** su baja revertida no cuenta como trámite y las
  cuotas de antes no lo ponen en la lista. Una cuota nueva impaga sí.
- **Sigue:** la baja automática y los feriados están en la rama
  `fran/baja-automatica`.

## Suspensión desde el 16: ronda 2 (26/12/2026)

- **Rama:** `fran/ronda2-suspension-16`, PR 150 en borrador hacia `main`.
  Incluye los PR 149 y 151, que ya traen los PR 144, 146 y 147, y se mergea
  después de ellos.
  Migración `0093` sin aplicar en ninguna base real.
- **Orden al publicar:** 0088, PR 144, 0087, PR 146, 0089, PR 149, 0090,
  PR 147, 0091, PR 151, 0093 y PR 150. Al final, el PR 148.
- **Opcionales:** un opcional impago no suspende el viaje.
- **Qué hace:** la suspensión usa la fecha del recargo (`startsOn`) y el día de la
  transferencia. Ya no pide reglas de mora ni feriados: se quitaron el
  formulario, su ruta, el filtro de contratos sin cobertura y el indicador de
  Configuración.
- **0093:** guarda desde qué día rige (`valor_recargo.suspension_desde`) y permite
  rehabilitar una cuota que vence después del 15. Se aplica después de la `0091`,
  el mismo día que se publica el código y antes que él.
- **Lo guardado:** reglas, rehabilitaciones e historial no se tocan. Lo que se
  terminó de pagar antes del cambio conserva el plazo de su contrato.
- **Cola «próximos 3 días»:** avisa desde el 13 e incluye la cuota que todavía no
  venció.
- **Prueba:** `scripts/suspension-16.test.js`, `scripts/student-delinquency.test.js`
  y las e2e de mora, portal, Caja, cuentas y operaciones, con datos ficticios.
- **Con «volver de una baja»:** quien vuelve arranca al día. Las cuotas de antes
  de la baja no lo suspenden ni suman recargo; una cuota nueva impaga sí. Lo
  prueba `scripts/volver-de-baja.test.js`.

## Ronda 2: volver después de una baja (26/12/2026)

- **Estado:** rama `fran/ronda2-volver`, PR 151 en borrador hacia `main`.
  Incluye el PR 147. Migración **0091** sin aplicar en ninguna base real; va
  después de la 0090 y antes de publicar el código.
- **Orden al publicar:** 0088, PR 144, 0087, PR 146, 0089, PR 149, 0090,
  PR 147, 0091, PR 151, 0093 y PR 150. Al final, el PR 148.
- **Hecho:** Reincorporación acepta a quien tiene una baja vigente. Vuelve al
  precio vigente menos lo pagado, sin la deuda de la baja y sin contar lo
  devuelto. La baja queda como historial, con «Volvió al viaje el…». Después
  puede pagar y darse de baja otra vez.
- **Bloqueos:** devolución aprobada sin entregar, viaje que ya salió (desde el
  mismo día de la salida), contrato inactivo y dos personas a la vez.
- **Con el recargo (0089):** lo pagado sale de `pagos_viaje`, que ya viene sin
  recargo ni opcionales, menos las `devoluciones_revertidas`. No restar el
  recargo otra vez. La deuda de la baja y su recargo no se suman al volver.
- **Límites:** el criterio «sin atrasos previos» de Liberados todavía mira las
  cuotas que vencieron mientras el pasajero estaba de baja. El ensayo histórico
  sin conexión rechaza más de una baja por pasajero.

## Ronda 2: bajas con deuda y cancelación (23/12/2026)

- **Estado:** rama `fran/ronda2-bajas`, PR 147 en borrador hacia
  `main`. Incluye los PR 144, 146 y 149. Migración **0090** sin aplicar en
  ninguna base real; va después de la 0089 y antes de publicar el código.
- **Orden al publicar:** 0088, PR 144, 0087, PR 146, 0089, PR 149, 0090 y
  PR 147.
- **Con el recargo:** la deuda de la baja, la retención y la devolución se
  calculan sobre lo pagado del viaje. El recargo se ve aparte y no entra.
- **Hecho:** una baja con cuotas vencidas se aprueba y se ejecuta. La deuda
  vencida queda guardada en la baja y se ve en la solicitud, la chequera, la
  cuenta grupal, los dos CSV y la auditoría. «Cancelar solicitud autorizada»
  cierra una baja que no se concretó, con motivo y autor; después se puede pedir
  otra o reincorporar.
- **Cambio de regla:** la prueba que exigía pagar lo vencido antes de la baja
  ahora verifica la decisión nueva del dueño.
- **Resuelto el 26/12/2026:** la deuda de la baja no se cobra y se puede volver.
  Ver la sección anterior.

## Recargo por pago fuera de término: ronda 2 (25/12/2026)

- **Rama:** `fran/ronda2-recargo`, PR 149 en borrador hacia `main`.
  Incluye los PR 144 y 146 y se mergea después de ellos. Migración `0089` aditiva, sin aplicar en ninguna base real.
- **Qué hace:** el cobro conserva su importe completo y `recargos_cobrados`
  guarda qué parte pagó el recargo de cada cuota. La vista `pagos_viaje`
  devuelve cada cobro sin esa parte: la usan el saldo, la refinanciación, la
  reincorporación, la baja y los liberados.
- **Valor general:** Configuración, `valor_recargo`. Alcanza a planes y
  reincorporaciones nuevas.
- **Un solo importe:** desde el 16 las pantallas muestran `precio_centavos` y
  `a_pagar_centavos`, con el recargo adentro. `monto_centavos` y
  `pendiente_centavos` siguen siendo solo la deuda del viaje.
- **Para después:** la familia con fecha acordada el 20 o el 25 corre desde el 16.
- **Orden al publicar:** 0088, PR 144, 0087, PR 146, 0089 y PR 149. La `0089`
  exige la `0087`: conserva el filtro de opcionales de `pagos_viaje`.
- **Junto con opcionales:** la vista `pagos_viaje` sale sin opcionales y sin
  recargos. Un reporte que muestre el recargo aparte lee `pagos_manuales` con
  `opcional_pasajero_id is null`; si leyera la vista, lo restaría dos veces.
  El recargo de una financiación de opcionales se escribe a mano: no usa
  `valor_recargo` ni `recargos_cobrados`.
- **Prueba:** `scripts/recargo-cuotas.test.js` y
  `scripts/e2e/recargo-cuotas.e2e.js`, con datos ficticios.

## Opcionales por pasajero, etapa B: cobro (23/12/2026)

- **Estado:** rama `fran/opcionales-cobro`, PR en borrador. Migración **0087**
  sin aplicar en ninguna base; va antes que el código. La rama ya incluye
  `fran/integracion-ronda1` (`e1963d7e`): se mergea después de esa integración.
- **Orden al publicar:** 0088, PR 144, 0087 y PR 146. El código del 144 funciona
  con la 0087 ya aplicada, y el esquema final es igual en los dos órdenes.
- **Vuelta atrás:** revertir el merge y dejar la 0087 aplicada. Solo es seguro si
  todavía no hay cobros de opcionales: el código anterior los sumaría a la
  cuenta del viaje.
- **Dónde está:** sección «Opcionales» en Caja (pasajero), en la ficha del
  pasajero de Atención (Chequera y pagos, Bajas) y en el listado del contrato
  («Ver cuenta»). Es un solo módulo: `assets/js/modules/passenger-extras.js`.
- **Perfiles:** cobran Total, Caja con administración y el Administrador.
  Administración arma la financiación y ve la cuenta de cada pasajero.
  Atención mira. El perfil `caja` anterior no entra a opcionales, y
  `EAA_ADMINISTRACION_COBRA` no los alcanza.
- **Separación del viaje:** toda suma de la cuenta del viaje lee la vista
  `pagos_viaje`, no `pagos_manuales`. Una consulta nueva de saldo, cartera,
  liberados o refinanciación tiene que usar esa vista.
- **Moneda:** solo pesos (decisión del dueño, 26/12/2026). El servidor rechaza
  otra moneda y la base también. El viaje y Turismo conservan las suyas.
- **Pendiente del dueño:** qué se devuelve ante una baja. Hoy se conserva lo
  pagado y se muestra «Devolución a definir».
- **Pruebas:** `scripts/contract-extras-account.test.js`,
  `scripts/contract-extras-view.test.js`, `scripts/e2e/opcionales.e2e.js` y
  `scripts/e2e/opcionales-cobro.e2e.js`. Las pruebas que cobran sobre una base
  anterior a 0087 usan `scripts/helpers/cobro-previo-0087.js`.

## Reapertura de Caja: ronda 2 (23/12/2026)

- **Rama:** `fran/ronda2-reapertura`, sobre `fran/integracion-ronda1`, ya
  unida a esa rama. Migración `0088` aditiva, sin aplicar en ninguna base real.
- **Qué hace:** `caja_reaperturas` guarda el cierre anterior completo, el motivo,
  el usuario y la hora. La base solo deja reabrir un turno cuyo cierre ya se
  conservó. Las correcciones previas a la reapertura quedan dentro del arqueo nuevo.
- **Orden al publicar:** primero la `0088` y después el código. Sin la tabla,
  la pantalla de Caja no carga.
- **Prueba:** `scripts/caja-reapertura.test.js` y
  `scripts/e2e/caja-reapertura.e2e.js`, con datos ficticios.

## Integración Ronda 1 (23/12/2026)

- **Rama:** `fran/integracion-ronda1` (worktree `integracion-ronda1`), salida de
  `origin/main` (`ab08250c`). Reintegra **#143** (`fran/ronda1-permisos`),
  **#140** (`fran/ronda1-plata`), **#141** (`fran/ronda1-pantallas`) y **#142**
  (`fran/ronda1-contratos`). No se tocó `main`, Supabase
  ni los otros worktrees. Después se unió `fran/ronda2-reapertura` (#145, `0088`).
  Queda afuera `fran/opcionales-cobro` (`0087`), que se publica después.
- **Conflictos resueltos:** `attention.js` (conserva `readOnly` y suma
  `overdueNotice`), `app.js` (excluye a `agencia` y aplica `adminVeCobros()`),
  `admin-navigation.js` (`Reservas` sin `agencia` en `cobranzas`),
  `demo-estudiantil.js` (60 días y desde `2026-09-01`), `reincorporation.test.js`
  y versiones `?v=20261223-ronda1-integrada` sincronizadas en los 11 HTML y
  módulos modificados.
- **Arreglos de pruebas:**
  - `scripts/payments-ledger.test.js`: valida `400` con `admin` y `403` con
    `agencia` al cobrar efectivo sin turno abierto.
  - `scripts/e2e/admin-workspace.e2e.js`: el pasajero de la aprobación parcial
    se crea con `savePasajerosAdmin`, con su plan y su responsable.
  - `scripts/e2e/admin-identities.e2e.js`: espera el estado `Deshabilitada` en
    la fila en lugar del aviso de guardado previo.
- **Revisión de la unión:** se comparó cada rama contra el resultado. Solo
  difieren las líneas que dos ramas tocaban a la vez, y conservan ambas reglas.
  Faltaba un cruce: Agencia ya no recibe cobros, pero Pasajeros le mostraba la
  columna Pago con datos que no eran ciertos. `adminVeCobros()` ahora la incluye.
- **Pruebas:** `npm run check` (810/811 antes del ajuste de
  `payments-ledger.test.js`; luego `payments-ledger.test.js` 9/9 y
  `guardas.test.js` en verde). Chrome/PGlite: 25 suites aprobadas (`alta-presencial`
  5/5, `admin-identities` 4/4, `pantallas` 12/12, `caja-guardas` 6/6, `puestos`,
  `refinanciacion`, `reincorporacion`, `bajas`, `atencion-mora`, `caja` 14/14,
  `cuentas` 28/28, `opcionales`, `admin-profiles` 4/4, `admin-nominal-users`
  3/3, `admin-permission-actions` 2/2, `catalogo` 12/12, `colegios` 6/6,
  `comercial` 5/5, `ficha`, `liberados`, `portal` 21/21, `tutores` 10/10,
  `business-directory` 15/15, `pasajeros-tipados-edicion` 4/4 y
  `attention-note-retry` 6/6). `admin-workspace` 89/90 en local (solo falta
  `xlsx.full.min.js` en esta máquina).

## Ronda 1 de arreglos: pantallas (23/12/2026)

- **Estado:** rama `fran/ronda1-pantallas`, PR en borrador. Sin migraciones.
- **Turismo:** la URL interna se arma con el título al guardar y un choque
  nombra el campo. Eliminar informa el resultado. Lo escrito se conserva al
  cambiar de pestaña y un guardado fallido no cambia el estado mostrado.
- **Datos al día:** Inscripciones, Turismo, Contratos, Grupos y Colegios
  consultan al entrar. Un paquete abierto con cambios no se pisa.
- **Administración:** sin la pestaña Cobrar ni consultas de cobros, salvo que
  el servidor le habilite registrar cobros.
- **Sesión perdida:** la lectura rechazada lleva al ingreso con aviso.
- **Menú:** «Reservas» y «Productos y colegios».
- **Prueba:** `scripts/e2e/pantallas.e2e.js` y
  `scripts/admin-navigation.test.js`, con datos ficticios.

## Contratos e inscripciones, ronda 1 de arreglos (23/12/2026)

- **Estado:** `fran/ronda1-contratos`, PR en borrador. Sin migraciones ni
  cambios en `server.js`.
- **Viajes:** guardar un contrato en estado Activo activa su viaje estudiantil
  si estaba en borrador. No revive un viaje inactivo ni publica uno mixto. Los
  viajes ya cargados no se corrigen solos: esa escritura espera el OK del dueño.
- **Búsqueda:** `personMatches`, en `lib/search-fold.js`, es la única condición
  para Pasajeros, fichas, mora, contratos, bajas y refinanciaciones. Ignora
  tildes y comas, acepta el apellido primero y el DNI con puntos, y busca por
  número de cliente y contratos.
- **Inscripciones:** cambia la conducta anterior. Una ficha cuyo plan no tiene
  precio ya no se aprueba; se carga el precio y se aprueba desde Atención. La
  pantalla vieja solo completa aprobaciones que ya habían creado al pasajero.
- **Avisos:** al aprobar una ficha o refinanciar se informa cuántas cuotas del
  plan ya vencieron y por cuánto. No impide continuar.
- **Reincorporación:** el año sale del viaje, o de su destino si falta; el mes,
  del registro. «septiembre u octubre» vale septiembre.
- **Pantallas:** la cuenta grupal omite los importes que el perfil no recibe; un
  grupo sin contrato figura «Sin cargar»; la cuenta reincorporada muestra
  «Reincorporación en N cuotas».
- **Pruebas:** `scripts/contratos-fichas.test.js`,
  `scripts/busqueda-sin-acentos.test.js`, `scripts/reincorporation.test.js` y los
  recorridos `admin-workspace`, `puestos`, `refinanciacion` y `reincorporacion`.

## Opcionales por pasajero, etapa A (17/12/2026)

- **Estado:** PR 135 en borrador, rebasado sobre `main` con 0083, 0084 y 0085.
  La migración pasó de 0084 a **0086** y no está aplicada en ninguna base.
- **Dónde está:** Contratos → cuenta grupal del contrato → botón «Opcionales».
  No hay entrada propia en el menú y Contratos queda marcado como activo.
- **Perfiles:** Total, Caja y Administración cargan el catálogo con sus precios
  y contratan o anulan (decisión del dueño, 17/12). Administración no ve sumas
  de plata, ni en pantalla ni en la exportación. Atención solo consulta y exporta. Ningún perfil registra cobros: los opcionales se cobrarán
  aparte, con su propio saldo.
- **Sin programar (esperan al dueño):** fecha límite o pagos parciales, qué se
  devuelve ante una baja y si algún opcional es en dólares. La columna
  `moneda` queda fija en pesos hasta esa respuesta.
- **Pruebas:** `scripts/contract-extras.test.js`, `scripts/contract-extras-view.test.js`
  y `scripts/e2e/opcionales.e2e.js` (PGlite y datos inventados).
- **Archivos compartidos:** `server.js` (bloque de opcionales en `handleAttention`),
  `assets/js/app.js` y `assets/js/modules/attention.js` (versiones y el botón).

## Contratos: reincorporación al precio vigente (14/12/2026)

- **Publicado en `main` con el PR 139** (16/12): rama `fran/reincorporacion`.
  0085 aplicada en la base oficial antes del merge.
- **Hecho:** migración 0085, `lib/student-reincorporation.js` y la solapa
  «Reincorporación» de la ficha del pasajero en Atención. La deuda es el precio
  vigente menos lo pagado, en cuotas nuevas. Se simula y después se confirma,
  con motivo y auditoría. Graban Administrador y Atención. La rehabilitación de
  Caja no cambia. El título de esa pantalla de Caja pasa a «Rehabilitaciones».
- **Archivos compartidos:** `server.js`, `lib/student-accounts.js`,
  `lib/payments-ledger.js`, `lib/admin-audit.js`, `assets/js/app.js` y
  `assets/js/modules/attention.js`.
- **Prueba:** `scripts/reincorporation.test.js` y
  `scripts/e2e/reincorporacion.e2e.js`, con datos ficticios.
- **15/12, respuestas del dueño:** graban Total, Caja y Administración (más
  Administrador y Atención); se toma todo lo pagado, sin descontar seña ni
  retención.
- **16/12, respuestas del dueño:** quien debe elige libremente entre ponerse al
  día y reincorporarse; el precio no cambia por cantidad de cuotas; un viaje
  «septiembre u octubre» toma el primer mes; a un liberado se lo puede
  reincorporar. Sin cambios de código.
- **Dependencia:** el PR 137 (perfiles, migración 0084) ya está en `main`.
- **Pendiente:** reincorporar tras una baja ejecutada; contarlas en el informe
  de cartera; mostrar la solicitud en el historial de Mi viaje; respuestas 2, 3,
  4, 5, 6 y 8 del diseño.

## Contratos: registro maestro y precios (10/12/2026)

- **Publicado en `main` con los PR 131, 132 y 133:** ramas
  `fran/contratos-registro-api`, `fran/contratos-registro-panel` y
  `fran/contratos-registro-importador`. 0083 aplicada en la base oficial.
- **Hecho:** migración 0083, API, vista «Registro de contratos», precios con
  historial, CSV y simulación del importador.
- **Archivos compartidos:** `server.js` (rutas de Atención),
  `lib/admin-audit.js`, `assets/js/app.js`, `assets/js/modules/attention.js` y
  `assets/js/modules/admin-navigation.js`.
- **Prueba:** `scripts/contract-registry.test.js`,
  `scripts/contract-registry-view.test.js` y `scripts/registry-import.test.js`.
  Recorrido en Chrome con datos ficticios.
- **Pendiente:** confirmar en la oficina que la fecha de cada tramo es «desde»;
  carga real del Excel (hoy el importador no graba);
  serie por temporada y reincorporación.

## Perfiles de puesto: rediseño a tres perfiles (15/12/2026)

- **Rama y PR:** `fran/menu-simple`, PR 137 en borrador. Sin mergear ni
  aplicar la 0084.
- **Hecho:** Total, Caja (identificador `tesoreria`) y Administración
  reemplazan a Oficina, Administración y Supervisión. Menú, traducción de
  permisos en el servidor, búsqueda, pantalla de Usuarios y tabla de
  acciones por perfil. La 0084 se reescribió con el mismo número (no estaba
  aplicada en ninguna base). Un único permiso decide si Administración
  registra cobros (por defecto no).
- **Archivos compartidos:** `server.js`, `lib/admin-access.js`,
  `lib/admin-users.js`, `lib/admin-audit.js`, `assets/js/app.js` y
  `assets/js/modules/student-cash.js`.
- **Prueba:** `scripts/admin-perfiles-puesto.test.js`,
  `scripts/admin-permission-actions.test.js`,
  `scripts/admin-navigation.test.js` y el recorrido en Chrome
  `scripts/e2e/puestos.e2e.js`, con datos ficticios.
- **15/12, respuestas del dueño:** cobros solo de Caja; Total gestiona cuentas;
  Administración decide liberados, bajas, refinanciaciones y rehabilita, y no
  ve totales de plata (auditados Atención, mora y tablero).
- **Pendiente:**
  ocultar los totales de la pantalla de Caja si
  se habilita cobrar a Administración; revisar si Atención, mora y el tablero
  muestran totales que Administración no debería ver.

## Ronda 1: permisos, ingresos y actividad (23/12/2026)

- **Rama:** `fran/ronda1-permisos`, PR en borrador. Sin migraciones.
- **Hecho:** Atención y Atención y Turismo de solo consulta en el servidor;
  Agencia sin cobros ni totales; Administración carga y corrige la ficha
  médica; Caja usa la numeración automática y elimina paquetes de turismo;
  límite de ingresos fallidos por conexión y usuario; actividad con pasajero,
  importe y cambio; eventos de Comercial; solo perfiles vigentes al crear
  cuentas; `admin` se puede deshabilitar si queda otra cuenta con acceso
  completo.
- **Prueba:** `scripts/ronda1-permisos.test.js` y los recorridos de
  `scripts/e2e/`. Los que usaban Atención para escribir ahora usan una cuenta
  de Administración (`scripts/helpers/cuenta-administracion.js`).
- **Dato de prueba corregido:** la regla de mora de
  `scripts/helpers/demo-estudiantil.js` abarca 60 días; con 40,
  `scripts/e2e/alta-presencial.e2e.js` fallaba según el día del mes.

## Caja, Pagos y Transferencias: ronda 1 (23/12/2026)

- **Rama:** `fran/ronda1-plata`, PR en borrador. Sin migraciones ni cambios en
  `server.js`.
- **Hecho:** el efectivo cargado desde el panel siempre entra en un turno
  abierto; los cobros de turnos cerrados se pueden imputar; anular efectivo
  controla que siga en la caja; la acreditación no admite fechas futuras;
  Transferencias busca por DNI, cliente, contrato y nombre; Caja acepta punto
  de miles, avisa si se cobra más que el saldo y conserva el egreso sin
  guardar; Configuración enlaza la regla de fecha de cobro.
- **Reglas que cambian:** la imputación ya no depende del turno. Ver
  `docs/REGLAS-DE-NEGOCIO.md`.
- **Prueba:** `scripts/caja-guardas.test.js`,
  `scripts/caja-imputacion-turno.test.js`, `scripts/payments-ledger.test.js` y
  el recorrido en Chrome `scripts/e2e/caja-guardas.e2e.js`, con datos ficticios.
- **Pendiente:** quitar de `server.js` la opción `turnoCaja`, que ya no se usa;
  aceptar punto de miles en el conteo de apertura y cierre.
