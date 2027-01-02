# Estructura del panel

Menú corto aprobado por el dueño el 13/12/2026. Es una sola lista, sin
selector de unidad. Cada perfil ve solo lo de su puesto y **su primera
entrada es su inicio**. El estado del menú se guarda por usuario y perfil
en el navegador; en pantallas pequeñas empieza plegado.

| Entrada | Abre | Perfiles |
|---|---|---|
| Buscar cliente | Atención → Pasajeros (Agencia: padrón de pasajeros) | Administrador, Total, Caja, Administración, Atención, Atención y Turismo, Agencia |
| Contratos | Atención → Cuenta grupal, con «Opcionales» dentro de cada contrato (Agencia: Contratos; Administración suma Cargar contratos) y Registro de contratos (no Agencia) | Administrador, Total, Caja, Administración, Atención, Atención y Turismo, Agencia |
| Inscripciones | Fichas de adhesión (Atención: Inscripciones) | Administrador, Total, Caja, Administración, Atención, Atención y Turismo, Agencia |
| Caja | Caja | Administrador, Total, Caja (perfil de puesto), Caja (perfil anterior); Administración solo si se le habilita registrar cobros |
| Cobranza y mora | Morosidad (Administración) y Cartera | Administrador, Total, Caja (perfil de puesto): ambas; Administración: solo Morosidad |
| Productos y colegios | Colegios y Productos estudiantiles | Administrador, Total, Caja (perfil de puesto) |
| Salidas | Operaciones | Administrador, Total, Caja (perfil de puesto), Operaciones |
| Comercial | Oportunidades | Administrador, Total, Caja (perfil de puesto), Administración, Vendedor |
| Turismo | Cobrar, Reservas y Paquetes (Administración: Reservas y Paquetes) | Administrador, Total, Caja (perfil de puesto), Administración, Agencia y Atención y Turismo (sin Cobrar), Caja (cobros en Caja) |
| Configuración | Pestañas de Configuración | Administrador, Total |
| Actividad | Auditoría, con filtro por usuario | Administrador, Total |

El registro de contratos lista los números por año, con precios por fecha.
Administración, Caja, Total y el Administrador agregan y editan filas;
Atención y Atención y Turismo lo consultan. Los precios los cambian Caja, Total y el
Administrador.

`#/admin` lleva al inicio del perfil. El resumen anterior sigue en
`#/admin?vista=resumen`.

El encabezado incluye **Buscar en el panel**. En las pantallas de Turismo
busca registros de turismo; en el resto, estudiantiles.

## Perfiles de puesto

Rediseño del 15/12/2026, a pedido del dueño: tres perfiles, sin perfiles de
vendedor ni de solo lectura. Regla: no se sacan funciones por puesto, porque
eso traba al equipo; solo se restringe lo de la plata. Se asignan desde
Configuración → Cuentas y perfiles y requieren la migración 0084. Los nombres son
provisorios: cambian en un solo lugar por pantalla (los rótulos de
`assets/js/modules/admin-users.js` y de `assets/js/app.js`). Los
identificadores guardados son `total`, `tesoreria` (el perfil «Caja», con
otro nombre interno para no confundirlo con el perfil anterior `caja`, que
solo cobra) y `administracion`.

| Perfil | Puede | No puede |
|---|---|---|
| Total | Ver y hacer todo, incluida la plata (Caja, cobros, egresos, cartera, planes), cargar contratos y alumnos, cambiar precios del registro, Configuración, importaciones y la ficha médica. Crea y administra las cuentas de usuario. Es el único que supervisa lo que hace el resto (Actividad: auditoría con filtro por usuario) | Nada |
| Caja | La plata: abrir y cerrar turno, cobrar, anular, imputar, rehabilitar, egresos, devoluciones, conciliar transferencias, comprobantes, transferencias y la información para el contador. Además toda la administración (aunque en la práctica no carga), incluidos los precios del registro | Configuración, cuentas de usuario, auditoría, importaciones y cambiar la regla de mora de un contrato (son de Total) |
| Administración | Todo el trámite, sin límites por rol de venta: buscar por DNI, número de cliente o de contrato; inscribir; cargar contratos y alumnos; vender turismo estudiantil y tradicional; reincorporar; decidir liberados, bajas y refinanciaciones; anular cobros y rehabilitar; imprimir chequera, fichas, contratos firmados y ficha operativa; ver, cargar, corregir e imprimir la ficha médica; usar el Registro de contratos (agregar y editar); ver la cuenta y las cuotas de cada pasajero | La plata: pantalla de Caja, pagos, cartera, ingresos, egresos, saldos de caja ni lo cobrado por contrato; registrar cobros (solo Caja, confirmado por el dueño el 15/12/2026); imputar pagos; cambiar precios del registro, productos, planes ni la regla de mora; Configuración, cuentas de usuario, auditoría |

Los cobros los registra solo Caja (el dueño lo confirmó el 15/12/2026).
Si alguna vez cambia, está detrás de un solo permiso, `administracionRegistraCobros` en
`lib/admin-access.js`, con valor por defecto «deriva» (no cobra). Para
habilitarlo basta definir `EAA_ADMINISTRACION_COBRA=1` en el servidor: entonces
Administración cobra, imputa y abre Caja con las reglas de Caja (turno
abierto incluido) y aparece la entrada Caja. Con el permiso, la pantalla de
Caja muestra también los totales del turno; ocultarlos no está hecho.
`/api/admin/me` informa el permiso (`registraCobros`) para que el menú lo
refleje.

La cuenta `admin` es Total: `panelProfile` la traduce una sola vez, para los
permisos y para el perfil que recibe el panel. Lo mismo vale para una cuenta
que conserve el perfil anterior Administrador.

El servidor decide: `lib/admin-access.js` traduce cada pedido de estos
perfiles al rol que ya cubre la tarea (Total y Caja, al Administrador; las
escrituras de plata, al rol Caja; Administración, al de Atención, Agencia o
Administrador según la ruta). En
`server.js`, `canAdminister(session)` deja a Administración registrar
adendas y contratos firmados, editar el contrato grupal, rechazar una ficha
y descargar la ficha operativa; lo que mueve plata sigue pidiendo el rol de
administrador.

**Totales de plata.** Administración ve la cuenta y las cuotas de cada
pasajero, pero no los totales: el servidor saca `total`, `pagado`,
`pendiente`, `favor`, `sin_imputar` y los de bajas del listado de contratos
y de la cuenta grupal, y rechaza exportarla, el detalle y la simulación de
segundo vencimiento del grupo. Revisado el 15/12/2026: Inicio, mora, bajas y
refinanciaciones solo traen datos por pasajero o conteos; el tablero
estudiantil, Caja, pagos y cartera están cerrados; las hojas de
`/api/google-sheets` no suman plata. Un total nuevo en una ruta de Atención
debe sumarse a esa lista.

Administración no tiene pantalla de Caja, pero sí abre la cuenta de un
pasajero (`#/admin/caja?id=…`) para ver cuotas y pagos, anular un cobro y
rehabilitar. Esa vista no abre turno ni ofrece cobrar.

La ficha médica la ven, cargan, corrigen e imprimen los tres perfiles de
puesto (decisión del dueño, 23/12/2026). Atención no la abre.

**Atención y Atención y Turismo solo consultan** (23/12/2026). El servidor
rechaza sus escrituras en `lib/admin-access.js` mirando el perfil real, porque
Administración llega a esas pantallas con el mismo rol interno. El panel no les
ofrece nueva ficha, revisión, notas, recordatorios, bajas, refinanciaciones ni
reincorporación.

**Agencia** (perfil anterior) no cobra ni recibe cobros, cuentas generales ni
cobranzas de Turismo. Conserva pasajeros, contratos, inscripciones, reservas y
la cuenta de un pasajero.

**Al crear una cuenta** se ofrecen Total, Caja, Administración, Atención y
Atención y Turismo. Los perfiles anteriores se conservan en las cuentas que ya
los tienen. La cuenta `admin` no se deshabilita ni cambia de perfil. De las demás
cuentas Total o Administrador, siempre queda una habilitada y con clave.

**Ingresos fallidos.** Se cuentan por conexión y usuario (5), por usuario (20) y
por conexión (30), así una oficina que comparte internet no se bloquea por el
error de una persona.

**Reincorporación** (rama `fran/reincorporacion`, sin integrar): graban
Administración, Caja y Total. Cuando se integre, `canRecord` de
`lib/student-reincorporation.js` debe dejar de exigir `!session.perfil`, que
hoy bloquea a los perfiles de puesto. Con ese cambio, Administración llega
como rol `atencion`, y Caja y Total como `admin`, que ya están en su lista.
`scripts/admin-perfiles-puesto.test.js` prueba que la traducción deja pasar
esas rutas.

La actividad sale de `eventos_administrativos`, que guarda usuario y fecha
de cada escritura registrada. El resumen dice pasajero, importe y cambio; se
arma al consultar, por lo que vale también para eventos anteriores, y no
muestra datos médicos ni textos libres. Comercial registra eventos desde el
23/12/2026. Las consultas y búsquedas no quedan
registradas, salvo las exportaciones y los ingresos al panel.

Para probar en local: `npm run dev -- --perfil=administracion --nucleo`
(también `tesoreria` y `total`).

## Fuera del menú

Ninguna pantalla se borró. Lo que no tiene entrada propia se alcanza así:

- **Por las pestañas de Atención:** nueva ficha, recordatorios,
  refinanciaciones y bajas.
- **Dentro de Caja:** comprobantes, conciliación, devoluciones e historial.
- **Por las pestañas de Colegios:** grupos y contratos.
- **Por las pestañas de Configuración:** cuentas y perfiles, cuentas
  financieras, importaciones y auditoría.
- **Solo por dirección:** resumen de inicio (`?vista=resumen`), Cobranzas
  (`/admin/pagos`), padrón de pasajeros para el Administrador
  (`/admin/pasajeros`), Comercial para el Administrador (`/admin/comercial`),
  rehabilitaciones (`/admin/caja?seccion=rehabilitaciones`), resumen,
  destinos, disponibilidad, consultas, salidas, pasajeros y proveedores de
  Turismo (`/admin/turismo?vista=…`) y, en
  `/admin/configuracion?vista=…`, sucursales, numeraciones, medios de pago,
  reglas (incluye la fecha permitida de los cobros), plantillas,
  automatizaciones e integraciones.

Pendiente, con preguntas abiertas al dueño: cobro en un paso y ficha única
del cliente.

## Destinos existentes

- **Comercial.** La agenda, las propuestas y el informe por vendedor
  usan las oportunidades existentes. La propuesta se gestiona dentro
  de la oportunidad y la reunión se consulta en la agenda.
- **Contratos y grupos.** El registro de contratos (Atención y
  Administrador) lista todos los números por año, con precios por fecha
  que solo cambia el Administrador. Los contratos pendientes se consultan con
  el filtro Borrador y el historial con el filtro Inactivo. Los grupos
  activos usan el listado anterior con filtro de estado.
- **Atención.** Las solicitudes de baja y refinanciación se alcanzan
  desde el inicio de Atención. La revisión especializada, la chequera,
  los documentos y el alta reutilizan sus fuentes actuales. El perfil
  general conserva el listado administrativo y el de Atención ve
  los accesos de su puesto.
- **Finanzas.** Transferencias abre comprobantes y Conciliaciones abre
  el cotejo bancario. Para reincorporar, Caja busca al pasajero y
  revisa su cuenta. Para liberados se elige el contrato existente.
- **Operaciones.** Calendario, próximas salidas, contingentes,
  control e informe usan el listado operativo y las fichas de cada
  salida. La logística por contingente sigue disponible.
- **Tradicional.** La entrada Turismo abre Cobrar. Los cobros
  muestran el registro presencial, sus cobros y los importes por paquete.
  La Caja compartida conserva el historial de cierres por unidad.
  Reservas registra cliente, contacto y plazas vinculadas al paquete.
  Proveedores mantiene el directorio de contactos y servicios.
- **Configuración.** Usuarios permite crear identidades y editar nombres,
  habilitación y perfiles existentes, con auditoría y revocación de sesiones.
  Las contraseñas se configuran en el entorno. Roles y permisos muestra
  13 acciones contrastadas para seis perfiles, sin conceder permisos.
  Cuentas financieras abre el
  catálogo bancario, con alta, edición, inactivación, búsqueda y filtros.
  Sucursales permite cargar, editar e inactivar domicilios y contactos.
  Numeraciones, reglas e integraciones conservan su información y enlaces.
  Auditoría conserva su consulta y filtros. Importaciones permite ensayar
  XLS/XLSX o cuatro CSV en otra copia local, descargar diagnóstico y
  respaldo, y consultar el historial de lotes con sus totales agregados.
  El ensayo puede habilitar explícitamente «Crear pasajeros faltantes solo
  en la copia del ensayo». La plantilla exige pasajero_nombre, apellido
  informado si corresponde, pasajero_estado=activo, plan_id de un plan
  existente y pasajero_numeracion=sin_numeracion. Contrato, grupo y viaje
  deben existir y coincidir; no se modifican personas ni se asignan números
  comerciales. La opción vuelve a estar apagada al reabrir. La CLI usa
  --crear-pasajeros con el mismo contrato de entrada y las mismas guardas.
  Otra opción permite crear un plan histórico separado para un pasajero
  existente sin historia financiera, con plan_historico explícito y
  cuota_concepto por cuota. Se conserva el plan anterior y el nuevo queda
  inactivo fuera de la oferta comercial. Se ensaya por separado de las altas
  de personas; la CLI usa --crear-planes-historicos. Ambas opciones vuelven
  a estar apagadas al reabrir el panel y se limitan a copias locales.
  En la demo con almacenamiento en memoria, «Descargar copia local con
  documentos» exporta un paquete .eaa-local.gz. Los ensayos preservan sus
  documentos compatibles. Se puede abrir otra sesión con
  `PORT=0 node scripts/dev-local.js --libre --restaurar-paquete archivo.eaa-local.gz`.
  No se combina con opciones de sembrado. No modifica el archivo, no migra
  el esquema ni reconstruye documentos ausentes. La app exige esquema
  compatible; las herramientas de copia pueden conservar un esquema antiguo
  sin prometer que la aplicación actual funcione con él. Firmas externas y
  documentos anteriores sin metadatos completos requieren revisión.
  Cuentas financieras también consulta los importes conciliados por cuenta
  y moneda desde Caja. Plantillas documentales permite descargar los
  modelos vigentes de adhesión y ficha médica.

## Submódulos pendientes

- **Estudiantil.** Gestión transversal de transporte, hotelería y coordinadores. Los datos logísticos actuales
  se registran por salida.
- **Configuración.** Edición de medios de pago, edición de plantillas
  documentales y alcance administrativo de las automatizaciones. La
  importación histórica tiene herramientas de lectura, cotejo y aplicación
  a copias y un ensayo local integrado al panel. La aceptación de originales
  y su respaldo operativo siguen pendientes.

La definición de navegación está en
[`assets/js/modules/admin-navigation.js`](../assets/js/modules/admin-navigation.js).
Las rutas anteriores del panel siguen habilitadas.

## Perfiles vigentes

| Perfil | Acciones habilitadas | Límites comprobados |
|---|---|---|
| Administrador | Lo mismo que Total: acceso general, Configuración, reporte de cartera y gestión de accesos del portal | Las operaciones que cambian una cuenta siguen exigiendo las confirmaciones del flujo |
| Atención | Consulta de inscripciones, cuentas, seguimiento, bajas y refinanciaciones | No registra ni modifica: los cambios los hace Administración |
| Caja | Apertura, cobros y anulaciones, imputación, comprobantes y conciliación, egresos, cierre y rehabilitación cuando corresponde | Cartera administrativa y las demás áreas quedan fuera de su sesión |
| Vendedor | Cartera comercial propia, oportunidades, reuniones, propuestas y reportes de su cartera | La asignación de vendedores y las demás áreas quedan fuera de su sesión |
| Total, Caja y Administración | Ver «Perfiles de puesto» | Ver «Perfiles de puesto» |
| Operaciones | Salidas, control, logística y archivos operativos | Puede consultar el estado de habilitación. El control omite montos y las rutas financieras están restringidas |
| Agencia | Perfil general anterior para operación del panel. Consulta salidas | Caja, cobros, Configuración, Cartera, Comercial y Atención especializada requieren sus perfiles. La eliminación queda reservada a Administrador |

Los perfiles especializados se asignan a los agentes existentes mediante
configuración del servidor. Las decisiones del negocio que requieren
autorización de Gerencia se registran con el usuario Administrador y la
autoridad que decidió. La separación de Gerencia y Administración y
Contabilidad en perfiles propios queda pendiente de definir sus permisos
por acción. La sesión de Mi viaje es independiente y limita cada consulta
al pasajero y viaje vinculados.


## Usuarios internos nominales

Cada persona usa su propia cuenta. Los perfiles confirmados el 08/12/2026 son:

| Usuario | Nombre | Perfil |
|---|---|---|
| hugo | Hugo Sanchez | Administrador |
| elena | Elena Ojeda | Administrador |
| fernando | Fernando Lacuanza | Administrador |
| guille | Guille Gilbert | Administrador |
| manito | Manito (apellido pendiente) | Administrador |
| maira | Maira Cubilla | Atención |
| maca | Maca Viesca | Atención |
| juliana | Juliana Gargano | Atención y Turismo |
| sergio | Sergio Denis | Atención y Turismo |

Mano y Manito son la misma persona; Denise corresponde a Sergio Denis.
Los administradores tienen el mismo rango de acceso total. Atención y Turismo
combina la atención estudiantil con catálogo, consultas, reservas y proveedores;
no habilita Caja, Configuración ni la eliminación de registros.
No se implementa la Caja de Hugo, pendiente de sus planillas.

**Alta:** un administrador entra a Configuración → Usuarios → Nueva cuenta,
indica usuario permanente, nombre y perfil. La clave se carga exclusivamente
en Hostinger mediante `EAA_USUARIO_<USUARIO>_PASSWORD`; nunca en el panel,
la base, archivos ni el repositorio. Sin esa variable no puede iniciar sesión.
El perfil Administrador solo lo asigna otro administrador. Las altas, cambios
de perfil y deshabilitaciones quedan en `eventos_administrativos`.

**Puesta en producción, solo con autorización:**

1. Aplicar 0079 y 0080 antes de integrar a main (Hostinger publica main automáticamente).
2. El administrador carga las variables de las cuentas personales en Hostinger.
3. Integrar el PR y comprobar el despliegue.
4. Crear las identidades desde Configuración → Usuarios y comprobar cada acceso.
5. Deshabilitar agente1–agente5 y después admin, sin borrarlos. Para retirar
   admin debe existir otro administrador activo con clave configurada. La
   aplicación también impide deshabilitar o degradar al último administrador
   disponible. Guardar cambios cierra las sesiones de la cuenta modificada.

El dueño confirmó que admin no quedará como emergencia. Hasta completar el
reemplazo se conserva para evitar el bloqueo del equipo. Las variables antiguas
`EAA_*_USERS` y `EAA_AGENTE*_PASSWORD` siguen siendo compatibles; retirarlas
requiere el corte confirmado y otro PR. No modificar identidades ni actividades
históricas: una oportunidad antigua conserva su vendedor aunque esté inactivo.
Las nuevas asignaciones solo aceptan cuentas activas y muestran sus nombres.
