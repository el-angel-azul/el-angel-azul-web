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
| Estudiantil | Contratos y grupos | Contratos grupales, Grupos activos, Contratos pendientes, Historial de contratos |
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

## Destinos existentes

- **Comercial.** La agenda, las propuestas y el informe por vendedor
  usan las oportunidades existentes. La propuesta se gestiona dentro
  de la oportunidad y la reunión se consulta en la agenda.
- **Contratos y grupos.** Los contratos pendientes se consultan con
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
  salida. Transporte, Hotelería y Coordinadores muestran el dato
  vigente de la ficha logística de cada salida y filtran las que no
  lo tienen cargado. La logística se sigue editando por contingente.
- **Tradicional.** El selector abre el catálogo existente o Cobranzas
  cuando se entra como Caja. Los accesos de clientes, ventas y reportes
  muestran el registro presencial, sus cobros y los importes por paquete.
  La Caja compartida conserva el historial de cierres por unidad.
  Reservas registra cliente, contacto y plazas vinculadas al paquete.
  Proveedores mantiene el directorio de contactos y servicios.
  Dashboard general, Destinos, Disponibilidad, Próximas salidas y el
  reporte de Reservas leen `/api/admin/turismo/resumen`, que deriva
  todo de los paquetes activos y sus reservas: las pendientes no ocupan
  cupo y un paquete sin cupo cargado no muestra plazas libres.
- **Configuración.** Usuarios, roles, numeraciones, reglas e integraciones
  llevan a la información disponible en Estado del sistema. Las
  asignaciones de perfiles siguen en la configuración del servidor.
  Auditoría conserva su consulta y filtros.

## Submódulos pendientes

- **Tradicional.** Pasajeros: depende de cómo se modelen las personas y los
  pagos del tradicional (a definir con el equipo A). Consultas ya tiene su
  bandeja (`#/admin/turismo?vista=consultas`). La disponibilidad de cada
  paquete se edita en el catálogo.
- **Configuración.** Pantallas para sucursales, medios de pago, cuentas
  financieras, plantillas documentales, automatizaciones e importaciones.
  Los accesos de diagnóstico se limitan a los datos que el sistema ya muestra.

El control de cada salida tiene la sección «Lista autorizada»: Operaciones o
Administración autoriza la lista actual (con observación si hay pendientes) y
queda quién, cuándo, qué pasajeros y cuántos con pendientes. Si la lista
cambia después, se marca «Desactualizada».

Reportes comerciales y Reporte operativo muestran la fecha de corte de sus
datos y exportan a Excel todas las filas filtradas, con una primera hoja que
deja a la vista la fecha de corte y los filtros aplicados.

El encabezado tiene un buscador global (`#/admin/buscar?q=`). Muestra hasta
cinco coincidencias de pasajeros, contratos, salidas, oportunidades y
reservas, solo de los módulos que el perfil ya puede abrir, y cada resultado
lleva a su pantalla.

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
