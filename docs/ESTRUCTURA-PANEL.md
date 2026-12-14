# Estructura del panel

Menú corto aprobado por el dueño el 13/12/2026. Es una sola lista, sin
selector de unidad. Cada perfil ve solo lo de su puesto y **su primera
entrada es su inicio**. El estado del menú se guarda por usuario y perfil
en el navegador; en pantallas pequeñas empieza plegado.

| Entrada | Abre | Perfiles |
|---|---|---|
| Buscar cliente | Atención → Pasajeros (Agencia: padrón de pasajeros) | Administrador, Oficina, Administración, Supervisión, Atención, Atención y Turismo, Agencia |
| Contratos | Atención → Cuenta grupal (Agencia: Contratos; Oficina suma Cargar contratos) y Registro de contratos (no Agencia) | Administrador, Oficina, Administración, Supervisión, Atención, Atención y Turismo, Agencia |
| Inscripciones | Fichas de adhesión (Atención: Inscripciones) | Administrador, Oficina, Supervisión, Atención, Atención y Turismo, Agencia |
| Caja | Caja | Administrador, Oficina, Administración, Supervisión, Agencia, Caja |
| Cobranza y mora | Morosidad y Cartera | Administrador, Administración, Supervisión |
| Precios y colegios | Colegios y Productos estudiantiles | Administrador, Supervisión |
| Salidas | Operaciones | Administrador, Supervisión, Operaciones |
| Comercial | Oportunidades | Oficina, Supervisión, Vendedor |
| Turismo | Cobrar, Reservas y Paquetes (Oficina: Reservas y Cobros de turismo en Caja) | Administrador, Oficina, Supervisión, Agencia, Atención y Turismo (sin Cobrar), Caja (cobros en Caja) |
| Configuración | Pestañas de Configuración | Administrador |
| Actividad | Auditoría, con filtro por usuario | Supervisión |

El registro de contratos lista los números por año, con precios por fecha.
Atención, Atención y Turismo, Oficina y el Administrador agregan y editan
filas; Supervisión y Administración solo consultan y exportan. Los precios los
cambia solo el Administrador.

`#/admin` lleva al inicio del perfil. El resumen anterior sigue en
`#/admin?vista=resumen`.

El encabezado incluye **Buscar en el panel**. En las pantallas de Turismo
busca registros de turismo; en el resto, estudiantiles.

## Perfiles de puesto

El dueño confirmó los puestos el 13/12/2026 y aprobó programarlos el
14/12/2026. El Administrador es el dueño. Los otros tres se asignan desde
Configuración → Usuarios y requieren la migración 0084.

| Perfil | Puede | No puede |
|---|---|---|
| Oficina | Buscar por DNI, número de cliente o número de contrato; inscribir; vender (oportunidades propias); cargar contratos, colegios, pasajeros y turismo; cobrar y anular con las reglas de Caja (turno abierto); imputar y rehabilitar; imprimir chequera, fichas, contratos firmados y ficha operativa; ver e imprimir la ficha médica; agregar y editar el registro de contratos | Eliminar registros; cambiar precios del registro; modificar la ficha médica; Configuración; usuarios; auditoría; Cartera; configurar planes, mora o fecha de cobro; confirmar cuentas; editar el contrato grupal; decidir bajas y refinanciaciones; rechazar fichas; importar; registrar cobros fuera de Caja |
| Administración (lleva la caja) | Todo lo de Caja: abrir y cerrar turno, cobrar, anular, imputar, rehabilitar, egresos, devoluciones, conciliar transferencias y revisar comprobantes. Consultar y descargar pagos, cuentas, Cartera, planes, mora, contratos, registro de contratos y pasajeros | Inscribir, vender o cargar viajes; cargar cualquier dato fuera de Caja; comercial; fichas; ficha médica; usuarios; auditoría; abrir documentos que no sean comprobantes de pago |
| Supervisión | Consultar todo, incluidas auditoría, cuentas de usuario y fichas médicas, y filtrar la actividad por usuario | Cargar o modificar cualquier dato; importaciones |

El dueño confirmó el 14/12/2026 que Oficina anula cobros, rehabilita y ve la
ficha operativa, y pidió la Caja para Administración y la consulta de la
ficha médica para Oficina.

El servidor decide: `lib/admin-access.js` traduce cada pedido de estos
perfiles al rol que ya cubre la tarea. Para Supervisión rechaza todo lo que
no sea lectura; para Administración, toda escritura que no sea de Caja; para
Oficina, los cambios en la ficha médica. Los perfiles anteriores no cambiaron.
Las pantallas de consulta ocultan los botones de carga y lo avisan arriba.

La ficha médica de Supervisión se abre desde el padrón (`/admin/pasajeros`);
la ficha del pasajero en Buscar cliente no se la muestra.

La actividad sale de `eventos_administrativos`, que guarda usuario y fecha
de cada escritura registrada. Las consultas y búsquedas no quedan
registradas, salvo las exportaciones y los ingresos al panel.

Para probar en local: `npm run dev -- --perfil=oficina --nucleo` (también
`administracion` y `supervision`).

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
| Administrador | Acceso general, Configuración, reporte de cartera y gestión de accesos del portal | Las operaciones que cambian una cuenta siguen exigiendo las confirmaciones del flujo |
| Atención | Revisión de inscripciones, alta presencial, consulta de cuenta y seguimiento, solicitudes de baja y refinanciación | Los cobros se gestionan en Caja y las decisiones financieras se confirman con Administrador |
| Caja | Apertura, cobros y anulaciones, imputación, comprobantes y conciliación, egresos, cierre y rehabilitación cuando corresponde | Cartera administrativa y las demás áreas quedan fuera de su sesión |
| Vendedor | Cartera comercial propia, oportunidades, reuniones, propuestas y reportes de su cartera | La asignación de vendedores y las demás áreas quedan fuera de su sesión |
| Oficina, Administración y Supervisión | Ver «Perfiles de puesto» | Ver «Perfiles de puesto» |
| Operaciones | Salidas, control, logística y archivos operativos | Puede consultar el estado de habilitación. El control omite montos y las rutas financieras están restringidas |
| Agencia | Perfil general anterior para operación del panel. Consulta salidas y puede operar Caja | Configuración, Cartera, Comercial y Atención especializada requieren sus perfiles. La eliminación queda reservada a Administrador |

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
