# Estructura del panel

La cabecera permite pasar de Estudiantil a Turismo tradicional. La
navegación se arma según el perfil y cada servicio comprueba el acceso
en el servidor. Configuración se abre desde la cabecera con perfil
Administrador.

| Unidad | Navegación actual |
|---|---|
| Estudiantil | Inicio, Comercial, Atención, Operaciones, Caja, Inscripciones, Colegios y grupos, Pasajeros y Pagos |
| Turismo tradicional | Paquetes turísticos, con pestañas de catálogo y cobranzas. El perfil Caja accede a Turismo desde su propio módulo |
| Compartida | Sesión, Configuración para Administrador y Caja con movimientos diferenciados por unidad |

**Atención estudiantil** reúne inscripciones, pasajeros, cuenta grupal,
mora, refinanciaciones y bajas. En la ficha del pasajero se consultan
tutores, inscripciones vinculadas, contrato, chequera, cobros, documentación
y seguimiento. Administración también puede abrir la ficha médica y gestionar
el acceso a Mi viaje. Atención ve el estado de la ficha médica y los requisitos
documentales sin acceder a los archivos desde ese perfil. El contrato grupal enlaza sus
condiciones firmadas, adendas, financiaciones, inscripciones, cuenta y
liberados. **Operaciones** reúne calendario, ocupación, requisitos,
control de salida y ficha logística. **Inicio estudiantil** enlaza
al reporte de cartera.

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
