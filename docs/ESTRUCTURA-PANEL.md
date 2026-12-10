# Estructura del panel

El menú lateral reúne la identidad de El Ángel Azul, el selector de
unidad, las categorías de trabajo y la cuenta. Las categorías se
despliegan con teclado o clic. La unidad, las categorías abiertas y el
estado del menú se guardan por usuario y perfil en el navegador.
En pantallas pequeñas el menú empieza plegado.

| Unidad | Categoría | Submódulos en orden |
|---|---|---|
| Estudiantil | Inicio | Dashboard general |
| Estudiantil | Comercial | Colegios, Reuniones informativas, Oportunidades comerciales, Vendedores, Propuestas comerciales, Productos estudiantiles |
| Estudiantil | Contratos y grupos | Contratos grupales, Registro de contratos, Grupos activos, Contratos pendientes, Historial de contratos |
| Estudiantil | Atención al Cliente | Pasajeros, Nuevas inscripciones, Fichas de adhesión, Documentación, Solicitudes, Bajas, Reincorporaciones |
| Estudiantil | Finanzas y Caja | Cobranzas, Caja, Transferencias, Estados de cuenta individuales, Estados de cuenta grupales, Morosidad, Refinanciaciones, Liberados, Devoluciones, Conciliaciones |
| Estudiantil | Operaciones | Calendario de viajes, Próximas salidas, Contingentes, Transporte, Hotelería, Coordinadores, Control previo al viaje |
| Estudiantil | Reportes | Comerciales, Financieros, Operativos |
| Tradicional | Inicio | Dashboard general |
| Tradicional | Paquetes turísticos | Catálogo de paquetes, Destinos, Disponibilidad |
| Tradicional | Ventas y reservas | Clientes, Consultas, Reservas, Ventas, Pagos |
| Tradicional | Operaciones | Próximas salidas, Pasajeros, Proveedores |
| Tradicional | Reportes | Ventas, Reservas, Cobranzas |
| Compartida | Configuración | Usuarios, Roles y permisos, Sucursales, Numeraciones, Medios de pago, Cuentas financieras, Reglas de negocio, Plantillas documentales, Automatizaciones, Integraciones, Importaciones, Auditoría |

El encabezado incluye **Buscar en el panel**. Los resultados pertenecen a la
unidad activa y al perfil de quien consulta. Cada resultado enlaza con la
pantalla que administra ese registro.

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
- **Tradicional.** El selector abre el catálogo existente o Cobranzas
  cuando se entra como Caja. Los accesos de clientes, ventas y reportes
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
Los pendientes son texto dentro de su categoría. Las rutas anteriores del
panel siguen habilitadas, incluida la entrada directa a Configuración.
Los breadcrumbs indican la unidad y la página o categoría activa.

## Perfiles vigentes

| Perfil | Acciones habilitadas | Límites comprobados |
|---|---|---|
| Administrador | Acceso general, Configuración, reporte de cartera y gestión de accesos del portal | Las operaciones que cambian una cuenta siguen exigiendo las confirmaciones del flujo |
| Atención | Revisión de inscripciones, alta presencial, consulta de cuenta y seguimiento, solicitudes de baja y refinanciación | Los cobros se gestionan en Caja y las decisiones financieras se confirman con Administrador |
| Caja | Apertura, cobros y anulaciones, imputación, comprobantes y conciliación, egresos, cierre y rehabilitación cuando corresponde | Cartera administrativa y las demás áreas quedan fuera de su sesión |
| Vendedor | Cartera comercial propia, oportunidades, reuniones, propuestas y reportes de su cartera | La asignación de vendedores y las demás áreas quedan fuera de su sesión |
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
