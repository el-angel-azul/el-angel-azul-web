# Coordinación del desarrollo paralelo

## Equipos y ramas

**Codex / Agustín** mantiene contratos, identidad, adhesión, pasajeros, cuentas, Caja, cobros, morosidad, refinanciaciones, bajas, liberados, migración histórica financiera y sus pruebas. **Claude Code / Franco** mantiene panel, navegación, Comercial, catálogo tradicional, Operaciones, portal, buscador, reportes e interfaces de esos módulos. La matriz de abajo asigna un responsable principal por requisito. La revisión cruzada corresponde a los elementos compartidos.

| Uso | Rama |
|---|---|
| Referencia de producción | main en `c3b40e2` al consultar GitHub |
| Agustín y Codex | `agustin/integracion-pr83-circuito`, ya activa y con la migración 0052 y el circuito local |
| Franco y Claude Code | `fran/e2e-suites-rotas` para el PR #83. `fran/panel-comercial-operaciones` contiene el PR #84 en borrador |

Los cambios compatibles del #83 se incorporan en desarrollo. Los cuatro archivos de prueba superpuestos se reconcilian con ambas versiones y con el recorrido local. Abrir PR revisables por etapa. El responsable de cada archivo compartido coordina una ventana de edición antes de modificar su contrato. Cada equipo edita su registro de progreso. Los cambios en la auditoría se consolidan al revisar la integración.

## Ejecución local paralela del 04/12

El administrador autorizó agentes en paralelo y avances locales. Cada agente
trabaja desde el commit común `aa041e5` en su propia rama y worktree.

| Agente | Rama | Archivos reservados |
|---|---|---|
| Finanzas | `agustin/paralelo-finanzas` | `lib/student-accounts.js`, `lib/student-benefits.js`, `lib/payments-ledger.js` y pruebas específicas |
| Administración | `agustin/paralelo-admin` | Navegación, configuración y auditoría administrativa, con revisión previa de archivos adicionales |
| Históricos | `agustin/paralelo-historicos` | `scripts/previsualizar-historicos.js` y `scripts/historical-preview.test.js` |
| Integración | `agustin/integracion-pr83-circuito` | Consolidación de documentación, revisión de commits y pruebas cruzadas |

Los agentes comunican los archivos adicionales antes de editarlos. La
integración revisa cada diff y sus pruebas antes de incorporar el commit.
Las decisiones comerciales abiertas conservan su estado pendiente.

## Archivos compartidos y contratos

| Superficie | Responsable principal | Dependencia o compatibilidad |
|---|---|---|
| `server.js` y middleware de sesión | Codex | Revisar con Franco cambios en roles o endpoints de Comercial, Operaciones y portal. Coordinar una edición a la vez. |
| `assets/js/app.js`, envoltorio de navegación y módulos del panel | Claude Code | Coordinar cambios en alta, Caja y contratos que usan ese envoltorio. |
| `lib/student-accounts.js`, `lib/student-delinquency.js`, `lib/payments-ledger.js` y `lib/student-benefits.js` | Codex | Son la fuente de cuotas, saldos, pagos y elegibilidad. Los consumidores mantienen centavos enteros y estados de origen. |
| `lib/academic.js`, módulo académico y `lib/passenger-portal.js` | Claude Code | Reutilizar cuentas y control de habilitación. Separar lectura para Operaciones y pertenencia del tutor. |
| `supabase/migrations/` y orden de aplicación | Codex | Reservar número y publicar tablas, dependencias y alcance antes de editar. Operaciones revisa las propuestas operativas. |
| `scripts/e2e/alta-presencial.e2e.js` y helpers del recorrido integral | Codex | Franco revisa los tramos Comercial, Operaciones y portal. Conservar el mismo colegio, grupo y contrato durante la prueba. |
| Auditoría, permisos y configuración compartida | Codex para contratos de API y seguridad | Franco revisa efecto en interfaz. Los equipos registran avances en archivos separados. |

### Contratos de integración

- Pasajero y contrato: las vistas de Atención consultan `GET /api/admin/atencion/pasajeros/:id` y `/contratos/:id/cuenta`. Conservar UUID, relación de grupo y pertenencia. El identificador visible del contrato no sustituye el UUID.
- Cuenta y cobranzas: `GET /api/admin/finanzas/pasajeros/:id` devuelve cuenta, cuotas, pagos imputados, saldo y mora. Los clientes formatean los centavos, sin recalcular el saldo ni devengar el segundo importe.
- Habilitación: `GET /api/admin/academico/contingentes/:id/control` entrega estado y motivos. Operaciones recibe los estados sin importes. El portal consulta sus rutas por sesión y pertenencia.
- Liberados y documentación: usar las rutas de Atención y las rutas de documentos autorizadas. Las proporciones son por contrato. El portal debe usar los permisos y el acceso privado existentes.

### Revisión del PR #84

El borrador [#84](https://github.com/el-angel-azul/el-angel-azul-web/pull/84)
se revisó en `bd4c8e3` y apunta a la rama del #83. La numeración de sus dos
migraciones coincide con migraciones de desarrollo de finalidad distinta.
Se necesita reconciliar el orden antes de incorporar esos archivos.

- La lista autorizada del PR se adaptó como 0072 y su API quedó en
  `799ed76`. El panel y el circuito ficticio comprobaron la consulta de la
  revisión después del cierre local 0052. El 0053 local sigue dedicado a Caja.
- La bandeja local de Consultas usa 0067 y el Inicio de Turismo muestra sus
  pendientes. El buscador del PR #84 se adaptó a ese flujo en `35aa587`.
  El 0054 local corresponde a Sucursales.
- Ya se adaptaron el Inicio estudiantil (`991e108`), el filtro de preparación
  logística (`ae46cd4`), las exportaciones de Comercial y Operaciones
  (`3dafe7f`), su resumen en Auditoría (`be13c49`) y el CSV de Reservas
  (`9f87608`). Las verificaciones por módulo constan en la
  [auditoría integral](AUDITORIA-INTEGRAL-ESTADO-ACTUAL.md).

### Migraciones y bloqueos

- `0094_baja_automatica.sql` reservada para el frente Contratos (01/01/2027). Crea `calendarios_feriados`, `feriados`, `configuracion_bajas_automaticas`, `pausas_baja`, `corridas_bajas_automaticas` y `bajas_automaticas`; admite el canal `automatica` en `solicitudes_baja` y una baja de «Sistema» sin liquidación en `bajas_ejecutadas`. No cambia filas existentes y nace apagada. Sin aplicar en Supabase: va después de la 0093 y antes de publicar el código. La 0092 queda sin usar: la baja automática necesita la 0093 y el número respeta el orden de aplicación.

- `0091_volver_de_baja.sql` reservada para el frente Contratos (26/12/2026). Agrega `reincorporaciones.baja_revertida_id` y las vistas `bajas_vigentes` y `devoluciones_revertidas`; reemplaza la unicidad de baja por pasajero por la de baja vigente. No cambia filas existentes. Toca `supabase/migrations/` y `lib/` (zona de Codex). Sin aplicar en Supabase: va después de la 0090 y antes de publicar el código. La baja automática usa la 0094.

- `0090_cancelar_baja_y_deuda.sql` reservada para el frente Contratos (23/12/2026). Agrega el estado `cancelada` y sus tres datos a `solicitudes_baja`, y `deuda_vencida_centavos` a `bajas_ejecutadas`; reemplaza la función que protege el historial de solicitudes. No cambia filas existentes. Toca `supabase/migrations/`, `lib/student-withdrawals.js`, `lib/student-accounts.js`, `lib/attention.js` y `server.js` (zona de Codex). Sin aplicar en Supabase: va antes de publicar el código. Las 0087, 0088 y 0089 están reservadas por otras ramas.

- `0085_reincorporaciones.sql` reservada para el frente Contratos (14/12/2026). Tabla nueva `reincorporaciones`, columna `cuentas_pasajeros.reincorporacion_id` y nueva validación de versiones de cuenta. Toca `supabase/migrations/`, `lib/student-accounts.js` y `server.js` (zona de Codex). La 0084 es la de perfiles de puesto (PR 137, ya en `main`); opcionales por pasajero pasa a la 0086. Aplicada en la base oficial el 16/12/2026, antes del merge del PR 139.

- `0083_registro_contratos.sql` reservada por Franco (frente Contratos) para el registro maestro de contratos y sus precios. Tablas nuevas, sin cambios en las existentes. Toca `supabase/migrations/` y rutas de Atención en `server.js` (zona de Codex). Aplicada en la base oficial antes del merge del PR 131. Opcionales por pasajero usa la 0084 o la siguiente libre; la serie por temporada y la reincorporación del diseño de Contratos toman número cuando se programen.

- `0055_recordatorios_atencion.sql` agrega la agenda interna de Atención. Verificada solo en bases locales.

- `0054_sucursales.sql` agrega el directorio de Configuración. Verificada en PostgreSQL temporal local.

- `0053_tipo_egreso_caja.sql` agrega los tipos gasto y retiro al registro de egresos. Verificada solo en bases locales.

- `0052_cierre_contingentes.sql` reservada para el cierre de Operaciones. Agrega fecha y autor del cierre a `public.contingentes` y una restricción de consistencia. Depende del esquema hasta 0051. Verificada en PGlite. Sigue pendiente en producción. Franco es responsable del flujo operativo y Codex coordina la secuencia de migración.
- Parámetros de recargo, pérdida contractual del plan, retenciones históricas y política de reapertura se confirman con el negocio. El recargo definido en diciembre de 2026 espera la publicación de la 0089. Mantener las cancelaciones automáticas desactivadas sobre cuentas reales.
- Los originales históricos y la lectura de metadatos de Supabase oficial siguen pendientes. No se modifica la base real ni se despliega en este trabajo.
- `0087_cobro_opcionales.sql` reservada por Franco (frente Opcionales, 23/12/2026). Agrega la tabla `financiaciones_opcionales`, la columna `pagos_manuales.opcional_pasajero_id` y la vista `pagos_viaje`. Opcionales solo en pesos: no cambia las tablas de 0086. En la base oficial va después de 0088; ese orden se probó en local. Toca `lib/payments-ledger.js`, `lib/student-accounts.js` y `server.js` (zona de Codex). Sin aplicar en Supabase.
- `0086_opcionales_contrato.sql` reservada por Franco (frente Opcionales; antes 0084, usada por perfiles). Tablas nuevas, sin cambios en las existentes. Toca `supabase/migrations/` y rutas de Atención en `server.js` (zona de Codex). Sin aplicar en Supabase. Las 0083, 0084 y 0085 ya están en `main` y aplicadas.

## PR abiertos

- [#83 · Arregla las 5 suites de navegador rotas en main](https://github.com/el-angel-azul/el-angel-azul-web/pull/83) · `fran/e2e-suites-rotas`.
- [#82 · Ficha médica imprimible con diseño original en oficio](https://github.com/el-angel-azul/el-angel-azul-web/pull/82) · `agustin/ficha-medica-oficio`.
- [#80 · Atención estudiantil: fichas, pasajeros, cuentas y seguimiento](https://github.com/el-angel-azul/el-angel-azul-web/pull/80) · `agustin/atencion-interfaz`.
- [#78 · test(admin): «Ver ficha» deja el detalle a la vista y el foco en su título](https://github.com/el-angel-azul/el-angel-azul-web/pull/78) · `fran/admin-ver-ficha-foco`.
- [#76 · feat(admin): confirmar con resumen antes de aprobar una ficha y crear el pasajero](https://github.com/el-angel-azul/el-angel-azul-web/pull/76) · `fran/ficha-aprobar-confirmar`.
- [#75 · fix(ficha): la firma del PDF sale recortada al trazo y apoyada sobre la línea](https://github.com/el-angel-azul/el-angel-azul-web/pull/75) · `fran/ficha-pdf`.
- [#74 · feat(ficha): comprobante con número de ficha y resumen al enviar](https://github.com/el-angel-azul/el-angel-azul-web/pull/74) · `fran/ficha-comprobante`.
- [#73 · fix(ficha): rechazar tutor con el mismo documento que el pasajero y avisar edad fuera de curso](https://github.com/el-angel-azul/el-angel-azul-web/pull/73) · `fran/ficha-coherencia`.
- [#72 · fix(tutores): avisar nombre distinto y no marcar como registrado a quien solo tiene ficha](https://github.com/el-angel-azul/el-angel-azul-web/pull/72) · `fran/tutor-verificacion`.
- [#71 · fix(ficha): ofrecer solo viajes habilitados y conservar el borrador](https://github.com/el-angel-azul/el-angel-azul-web/pull/71) · `fran/ficha-viaje-borrador`.
- [#70 · Web pública: fotos reales, navegación y diseño coherente](https://github.com/el-angel-azul/el-angel-azul-web/pull/70) · `agustin/home-carrusel-azul`.
- [#64 · Registra publicación y verificación del PR63](https://github.com/el-angel-azul/el-angel-azul-web/pull/64) · `agustin/publicacion-pr63`.
- [#38 · Documentar publicación y verificación del administrador](https://github.com/el-angel-azul/el-angel-azul-web/pull/38) · `agustin/registro-publicacion-admin`.
- [#25 · Conservar admin independiente al publicar la versión de Franco](https://github.com/el-angel-azul/el-angel-azul-web/pull/25) · `agustin/integracion-franco-hostinger`.

## Matriz de responsables

Los identificadores se basan en la sección y posición de la matriz integral. Los campos de dependencias y pruebas remiten a los archivos vigentes o a la verificación por preparar si la funcionalidad todavía falta. El estado refleja el último cotejo con la matriz integral. La fuente operativa de estados sigue siendo la [matriz integral](AUDITORIA-MATRIZ.md).

| ID | Departamento | Funcionalidad | Responsable | Estado | Prioridad | Dependencias | Archivos o superficie | Aceptación | Pruebas |
|---|---|---|---|---|---|---|---|---|---|
| A-01 | Arquitectura general | Separación de Turismo Tradicional y Turismo Estudiantil | Claude Code | COMPLETA Y VERIFICADA | P1 | 0001 · admin_usuarios, eventos_administrativos | admin-navigation.js; /admin/configuracion · server.js; lib/admin-audit.js | Separación de Turismo Tradicional y Turismo Estudiantil comprobada con datos ficticios y roles correspondientes | admin-role-matrix |
| A-02 | Arquitectura general | Selector de unidad de negocio | Claude Code | COMPLETA Y VERIFICADA | P1 | 0001 · admin_usuarios, eventos_administrativos | admin-navigation.js; /admin/configuracion · server.js; lib/admin-audit.js | Selector de unidad de negocio comprobada con datos ficticios y roles correspondientes | business-directory.e2e.js · Selector persistente y navegación por unidad y perfil en Chrome |
| A-03 | Arquitectura general | Navegación independiente | Claude Code | COMPLETA Y VERIFICADA | P1 | 0001 · admin_usuarios, eventos_administrativos | admin-navigation.js; /admin/configuracion · server.js; lib/admin-audit.js | Navegación independiente comprobada con datos ficticios y roles correspondientes | business-directory.e2e.js · Selector persistente y navegación por unidad y perfil en Chrome |
| A-04 | Arquitectura general | Autenticación | Codex | COMPLETA Y VERIFICADA | P1 | 0001 · admin_usuarios, eventos_administrativos | admin-navigation.js; /admin/configuracion · server.js; lib/admin-audit.js | Comprobar autenticación con datos ficticios y permisos del flujo | admin-role-matrix |
| A-05 | Arquitectura general | Usuarios | Codex | COMPLETA Y VERIFICADA | P1 | 0001, 0073 y 0074, admin_usuarios y eventos_administrativos | /admin/configuracion?vista=usuarios, server.js, lib/admin-users.js, assets/js/modules/admin-users.js | Usuarios comprobada con datos ficticios y roles correspondientes | admin-identities.test.js, admin-users.test.js, admin-profiles.test.js, admin-identities.e2e.js, PGlite, PostgreSQL temporal y Chrome |
| A-06 | Arquitectura general | Roles | Codex | PARCIAL | P1 | 0001 · admin_usuarios, eventos_administrativos | admin-navigation.js; /admin/configuracion · server.js; lib/admin-audit.js | Roles comprobada con datos ficticios y roles correspondientes | admin-role-matrix |
| A-07 | Arquitectura general | Permisos | Codex | COMPLETA Y VERIFICADA | P1 | 0001 · admin_usuarios, eventos_administrativos | admin-navigation.js; /admin/configuracion · server.js; lib/admin-audit.js | Comprobar permisos con datos ficticios y permisos del flujo | admin-role-matrix |
| A-08 | Arquitectura general | Sucursales | Codex | COMPLETA Y VERIFICADA | P1 | 0054 · sucursales | /admin/configuracion?vista=sucursales · lib/business-directory.js | Sucursales comprobada con datos ficticios y roles correspondientes | business-directory.e2e.js con PostgreSQL temporal · Alta, edición, inactivación, búsqueda, permisos de Administración y auditoría. Conflictos y duplicados verificados. |
| A-09 | Arquitectura general | Configuración general | Codex | PARCIAL | P1 | 0001 · admin_usuarios, eventos_administrativos | admin-navigation.js; /admin/configuracion · server.js; lib/admin-audit.js | Configuración general comprobada con datos ficticios y roles correspondientes | admin-role-matrix Etapa 16: Auditoría e Importaciones recuperan sesión vencida antes de leer JSON/blob, cancelan respuestas obsoletas y preservan 403. Chrome config-session-recovery.e2e.js cubre siete escenarios y el reingreso con ensayo real. El alcance de edición de configuración aún requiere definiciones. Etapa 17: Cuentas financieras, directorios, Usuarios y diagnóstico recuperan 401 vigente antes de JSON, cancelan respuestas de montajes obsoletos y conservan 403/borradores. Chrome verifica GET/POST, reingreso y la transición lazy real sin recargar otra sesión. Se conserva el alcance de cada perfil. |
| A-10 | Arquitectura general | Auditoría | Codex | COMPLETA Y VERIFICADA | P1 | 0001 · admin_usuarios, eventos_administrativos | admin-navigation.js; /admin/configuracion · server.js; lib/admin-audit.js | Auditoría comprobada con datos ficticios y roles correspondientes | admin-workspace.e2e.js · consulta, filtro y enlace desde ficha |
| A-11 | Arquitectura general | Buscador global | Claude Code | COMPLETA Y VERIFICADA | P1 | APIs de módulos existentes | Barra superior del panel · assets/js/modules/admin-search.js | Buscador global comprobada con datos ficticios y roles correspondientes | business-directory.e2e.js; admin-workspace.e2e.js · Búsqueda desde el encabezado, limitada a la unidad y al perfil, con navegación a registros existentes. |
| B-01 | Turismo tradicional | Catálogo de paquetes | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0016, 0024, 0051 · viajes_turismo_detalle, reservas_turismo, proveedores_turismo | /admin/turismo; catálogo público · lib/catalog.js; lib/business-directory.js; lib/cash-register.js | Comprobar catálogo de paquetes con datos ficticios y permisos del flujo | catalogo; business-directory |
| B-02 | Turismo tradicional | Creación de paquetes | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0016, 0024, 0051 · viajes_turismo_detalle, reservas_turismo, proveedores_turismo | /admin/turismo; catálogo público · lib/catalog.js; lib/business-directory.js; lib/cash-register.js | Comprobar creación de paquetes con datos ficticios y permisos del flujo | catalogo; business-directory |
| B-03 | Turismo tradicional | Destinos | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0016, 0024, 0051 · viajes_turismo_detalle, reservas_turismo, proveedores_turismo | /admin/turismo?vista=destinos · lib/catalog.js; lib/business-directory.js; lib/cash-register.js | Destinos comprobada con datos ficticios y roles correspondientes | business-directory.e2e.js |
| B-04 | Turismo tradicional | Fotografías | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0016, 0024, 0051 · viajes_turismo_detalle, reservas_turismo, proveedores_turismo | /admin/turismo; catálogo público · lib/catalog.js; lib/business-directory.js; lib/cash-register.js | Comprobar fotografías con datos ficticios y permisos del flujo | catalogo; business-directory |
| B-05 | Turismo tradicional | Descripciones | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0016, 0024, 0051 · viajes_turismo_detalle, reservas_turismo, proveedores_turismo | /admin/turismo; catálogo público · lib/catalog.js; lib/business-directory.js; lib/cash-register.js | Comprobar descripciones con datos ficticios y permisos del flujo | catalogo; business-directory |
| B-06 | Turismo tradicional | Precios por persona | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0016, 0024, 0051 · viajes_turismo_detalle, reservas_turismo, proveedores_turismo | /admin/turismo; catálogo público · lib/catalog.js; lib/business-directory.js; lib/cash-register.js | Comprobar precios por persona con datos ficticios y permisos del flujo | catalogo; business-directory |
| B-07 | Turismo tradicional | Disponibilidad | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0016, 0024, 0051 · viajes_turismo_detalle, reservas_turismo, proveedores_turismo | /admin/turismo?vista=disponibilidad · lib/catalog.js; lib/business-directory.js; lib/cash-register.js | Disponibilidad comprobada con datos ficticios y roles correspondientes | business-directory.e2e.js |
| B-08 | Turismo tradicional | Fechas de salida | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0016, 0024, 0051 · viajes_turismo_detalle, reservas_turismo, proveedores_turismo | /admin/turismo; catálogo público · lib/catalog.js; lib/business-directory.js; lib/cash-register.js | Fechas de salida comprobada con datos ficticios y roles correspondientes | catalogo.e2e.js · Fechas de salida y regreso del detalle público y límites inclusivos del filtro de salidas. |
| B-09 | Turismo tradicional | Publicación en la web | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0016, 0024, 0051 · viajes_turismo_detalle, reservas_turismo, proveedores_turismo | /admin/turismo; catálogo público · lib/catalog.js; lib/business-directory.js; lib/cash-register.js | Comprobar publicación en la web con datos ficticios y permisos del flujo | catalogo; business-directory |
| B-10 | Turismo tradicional | Consultas | Claude Code | COMPLETA Y VERIFICADA | P2 | 0067 · consultas_turismo | /admin/turismo?vista=consultas · lib/business-directory.js | Registro y seguimiento con paquete opcional | business-directory.e2e.js |
| B-11 | Turismo tradicional | Clientes | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0016, 0024, 0051 · viajes_turismo_detalle, reservas_turismo, proveedores_turismo | /admin/turismo; catálogo público · lib/catalog.js; lib/business-directory.js; lib/cash-register.js | Clientes comprobada con datos ficticios y roles correspondientes | business-directory.e2e.js; caja.e2e.js |
| B-12 | Turismo tradicional | Reservas | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0016, 0024, 0051 · viajes_turismo_detalle, reservas_turismo, proveedores_turismo | /admin/turismo; catálogo público · lib/catalog.js; lib/business-directory.js; lib/cash-register.js | Comprobar reservas con datos ficticios y permisos del flujo | catalogo; business-directory |
| B-13 | Turismo tradicional | Ventas | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0016, 0024, 0051 · viajes_turismo_detalle, reservas_turismo, proveedores_turismo | /admin/turismo; catálogo público · lib/catalog.js; lib/business-directory.js; lib/cash-register.js | Ventas comprobada con datos ficticios y roles correspondientes | business-directory.e2e.js; caja.e2e.js |
| B-14 | Turismo tradicional | Pagos | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0016, 0024, 0051 · viajes_turismo_detalle, reservas_turismo, proveedores_turismo | /admin/turismo; catálogo público · lib/catalog.js; lib/business-directory.js; lib/cash-register.js | Pagos comprobada con datos ficticios y roles correspondientes | caja.e2e.js · Seña en USD, pago total por QR, historial filtrable y comprobantes en Caja de Turismo. |
| B-15 | Turismo tradicional | Operaciones | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0016, 0024, 0051, 0068 · viajes_turismo_detalle, reservas_turismo, proveedores_turismo | /admin/turismo; catálogo público · lib/catalog.js; lib/business-directory.js; lib/cash-register.js | Operaciones comprobada con datos ficticios y roles correspondientes | business-directory.e2e.js |
| C-01 | Comercial estudiantil | Colegios | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0035–0038 · colegios, reuniones_comerciales, propuestas_comerciales | /admin/comercial; /admin/colegios · lib/student-commercial.js; lib/academic.js | Comprobar colegios con datos ficticios y permisos del flujo | comercial; colegios |
| C-02 | Comercial estudiantil | Contactos | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0035–0038 · colegios, reuniones_comerciales, propuestas_comerciales | /admin/comercial?vista=contactos · lib/student-commercial.js; lib/academic.js | Contactos comprobada con datos ficticios y roles correspondientes | comercial.e2e.js; alta-presencial.e2e.js |
| C-03 | Comercial estudiantil | Reuniones informativas | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0035–0038 · colegios, reuniones_comerciales, propuestas_comerciales | /admin/comercial; /admin/colegios · lib/student-commercial.js; lib/academic.js | Comprobar reuniones informativas con datos ficticios y permisos del flujo | comercial; colegios |
| C-04 | Comercial estudiantil | Vendedores | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0035–0038 · colegios, reuniones_comerciales, propuestas_comerciales | /admin/comercial; /admin/colegios · lib/student-commercial.js; lib/academic.js | Vendedores comprobada con datos ficticios y roles correspondientes | comercial; colegios |
| C-05 | Comercial estudiantil | Oportunidades comerciales | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0035–0038 · colegios, reuniones_comerciales, propuestas_comerciales | /admin/comercial; /admin/colegios · lib/student-commercial.js; lib/academic.js | Comprobar oportunidades comerciales con datos ficticios y permisos del flujo | comercial; colegios |
| C-06 | Comercial estudiantil | Propuestas | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0035–0038 · colegios, reuniones_comerciales, propuestas_comerciales | /admin/comercial; /admin/colegios · lib/student-commercial.js; lib/academic.js | Comprobar propuestas con datos ficticios y permisos del flujo | comercial; colegios |
| C-07 | Comercial estudiantil | Seguimiento comercial | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0035–0038 · colegios, reuniones_comerciales, propuestas_comerciales | /admin/comercial; /admin/colegios · lib/student-commercial.js; lib/academic.js | Comprobar seguimiento comercial con datos ficticios y permisos del flujo | comercial; colegios |
| C-08 | Comercial estudiantil | Productos | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0035–0038 · colegios, reuniones_comerciales, propuestas_comerciales | /admin/comercial; /admin/colegios · lib/student-commercial.js; lib/academic.js | Comprobar productos con datos ficticios y permisos del flujo | comercial; colegios |
| C-09 | Comercial estudiantil | Destinos | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0035–0038 · colegios, reuniones_comerciales, propuestas_comerciales | /admin/comercial; /admin/colegios · lib/student-commercial.js; lib/academic.js | Destinos comprobada con datos ficticios y roles correspondientes | comercial; colegios |
| C-10 | Comercial estudiantil | Temporadas | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0035–0038 · colegios, reuniones_comerciales, propuestas_comerciales | /admin/comercial; /admin/colegios · lib/student-commercial.js; lib/academic.js | Temporadas comprobada con datos ficticios y roles correspondientes | comercial; colegios |
| C-11 | Comercial estudiantil | Historial comercial | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0035–0038 · colegios, reuniones_comerciales, propuestas_comerciales | /admin/comercial; /admin/colegios · lib/student-commercial.js; lib/academic.js | Historial comercial comprobada con datos ficticios y roles correspondientes | comercial.e2e.js · Historial conservado tras recargar la oportunidad, con contacto, reunión y cierre vinculado al contrato. |
| D-01 | Contratos grupales | Creación de contratos | Codex | COMPLETA Y VERIFICADA | P1 | 0001, 0020–0021, 0038, 0041–0042 · contratos, condiciones_contratos_firmados, adendas_contratos | /admin/contratos; /admin/grupos · lib/group-contract.js; lib/student-identifiers.js; lib/contract-information.js | Comprobar creación de contratos con datos ficticios y permisos del flujo | comercial; informacion |
| D-02 | Contratos grupales | Asignación de productos | Codex | COMPLETA Y VERIFICADA | P1 | 0001, 0020–0021, 0038, 0041–0042 · contratos, condiciones_contratos_firmados, adendas_contratos | /admin/contratos; /admin/grupos · lib/group-contract.js; lib/student-identifiers.js; lib/contract-information.js | Comprobar asignación de productos con datos ficticios y permisos del flujo | comercial; informacion |
| D-03 | Contratos grupales | Numeración automática | Codex | COMPLETA Y VERIFICADA | P1 | 0001, 0020–0021, 0038, 0041–0042 · contratos, condiciones_contratos_firmados, adendas_contratos | /admin/contratos; /admin/grupos · lib/group-contract.js; lib/student-identifiers.js; lib/contract-information.js | Numeración automática comprobada con datos ficticios y roles correspondientes | attention.test.js |
| D-04 | Contratos grupales | Numeración histórica | Codex | PARCIAL | P1 | 0001, 0020–0021, 0038, 0041–0042 · contratos, condiciones_contratos_firmados, adendas_contratos | /admin/contratos; /admin/grupos · lib/group-contract.js; lib/student-identifiers.js; lib/contract-information.js | Numeración histórica comprobada con datos ficticios y roles correspondientes | comercial; informacion |
| D-05 | Contratos grupales | Prevención de duplicados | Codex | COMPLETA Y VERIFICADA | P1 | 0001, 0020–0021, 0038, 0041–0042 · contratos, condiciones_contratos_firmados, adendas_contratos | /admin/contratos; /admin/grupos · lib/group-contract.js; lib/student-identifiers.js; lib/contract-information.js | Prevención de duplicados comprobada con datos ficticios y roles correspondientes | alta-presencial.e2e.js; documents.test.js |
| D-06 | Contratos grupales | Dos tutores suscriptores obligatorios | Codex | COMPLETA Y VERIFICADA | P1 | 0001, 0020–0021, 0038, 0041–0042 · contratos, condiciones_contratos_firmados, adendas_contratos | /admin/contratos; /admin/grupos · lib/group-contract.js; lib/student-identifiers.js; lib/contract-information.js | Comprobar dos tutores suscriptores obligatorios con datos ficticios y permisos del flujo | comercial; informacion |
| D-07 | Contratos grupales | Condiciones comerciales | Codex | COMPLETA Y VERIFICADA | P1 | 0001, 0020–0021, 0038, 0041–0042 · contratos, condiciones_contratos_firmados, adendas_contratos | /admin/contratos; /admin/grupos · lib/group-contract.js; lib/student-identifiers.js; lib/contract-information.js | Condiciones comerciales comprobada con datos ficticios y roles correspondientes | alta-presencial.e2e.js; documents.test.js |
| D-08 | Contratos grupales | Servicios contratados | Codex | COMPLETA Y VERIFICADA | P1 | 0001, 0020–0021, 0038, 0041–0042 · contratos, condiciones_contratos_firmados, adendas_contratos | /admin/contratos; /admin/grupos · lib/group-contract.js; lib/student-identifiers.js; lib/contract-information.js | Servicios contratados comprobada con datos ficticios y roles correspondientes | alta-presencial.e2e.js; documents.test.js |
| D-09 | Contratos grupales | Fecha de firma | Codex | COMPLETA Y VERIFICADA | P1 | 0001, 0020–0021, 0038, 0041–0042 · contratos, condiciones_contratos_firmados, adendas_contratos | /admin/contratos; /admin/grupos · lib/group-contract.js; lib/student-identifiers.js; lib/contract-information.js | Fecha de firma comprobada con datos ficticios y roles correspondientes | alta-presencial.e2e.js; documents.test.js |
| D-10 | Contratos grupales | Fecha de viaje | Codex | COMPLETA Y VERIFICADA | P1 | 0001, 0020–0021, 0038, 0041–0042 · contratos, condiciones_contratos_firmados, adendas_contratos | /admin/contratos; /admin/grupos · lib/group-contract.js; lib/student-identifiers.js; lib/contract-information.js | Fecha de viaje comprobada con datos ficticios y roles correspondientes | documents.test.js; alta-presencial.e2e.js |
| D-11 | Contratos grupales | Fecha límite de pago | Codex | COMPLETA Y VERIFICADA | P1 | 0001, 0020–0021, 0038, 0041–0042 · contratos, condiciones_contratos_firmados, adendas_contratos | /admin/contratos; /admin/grupos · lib/group-contract.js; lib/student-identifiers.js; lib/contract-information.js | Fecha límite de pago comprobada con datos ficticios y roles correspondientes | alta-presencial.e2e.js; documents.test.js |
| D-12 | Contratos grupales | Generación documental | Codex | COMPLETA Y VERIFICADA | P1 | 0001, 0020–0021, 0038, 0041–0042 · contratos, condiciones_contratos_firmados, adendas_contratos | /admin/contratos; /admin/grupos · lib/group-contract.js; lib/student-identifiers.js; lib/contract-information.js | Generación documental comprobada con datos ficticios y roles correspondientes | comercial; informacion |
| D-13 | Contratos grupales | Contratos firmados | Codex | COMPLETA Y VERIFICADA | P1 | 0001, 0020–0021, 0038, 0041–0042 · contratos, condiciones_contratos_firmados, adendas_contratos | /admin/contratos; /admin/grupos · lib/group-contract.js; lib/student-identifiers.js; lib/contract-information.js | Comprobar contratos firmados con datos ficticios y permisos del flujo | comercial; informacion |
| D-14 | Contratos grupales | Versionado | Codex | COMPLETA Y VERIFICADA | P1 | 0001, 0020–0021, 0038, 0041–0042 · contratos, condiciones_contratos_firmados, adendas_contratos | /admin/contratos; /admin/grupos · lib/group-contract.js; lib/student-identifiers.js; lib/contract-information.js | Comprobar versionado con datos ficticios y permisos del flujo | comercial; informacion |
| D-15 | Contratos grupales | Adendas | Codex | COMPLETA Y VERIFICADA | P1 | 0001, 0020–0021, 0038, 0041–0042 · contratos, condiciones_contratos_firmados, adendas_contratos | /admin/contratos; /admin/grupos · lib/group-contract.js; lib/student-identifiers.js; lib/contract-information.js | Comprobar adendas con datos ficticios y permisos del flujo | comercial; informacion |
| D-16 | Contratos grupales | Historial | Codex | COMPLETA Y VERIFICADA | P1 | 0001, 0020–0021, 0038, 0041–0042 · contratos, condiciones_contratos_firmados, adendas_contratos | /admin/contratos; /admin/grupos · lib/group-contract.js; lib/student-identifiers.js; lib/contract-information.js | Historial comprobada con datos ficticios y roles correspondientes | comercial; informacion |
| D-17 | Contratos grupales | Vinculación con pasajeros | Codex | COMPLETA Y VERIFICADA | P1 | 0001, 0020–0021, 0038, 0041–0042 · contratos, condiciones_contratos_firmados, adendas_contratos | /admin/contratos; /admin/grupos · lib/group-contract.js; lib/student-identifiers.js; lib/contract-information.js | Comprobar vinculación con pasajeros con datos ficticios y permisos del flujo | comercial; informacion |
| E-01 | Pasajeros e inscripciones | Inscripción presencial | Codex | COMPLETA Y VERIFICADA | P1 | 0003, 0006, 0013–0015, 0018–0020 · inscripciones, pasajeros, fichas_adhesion, contratos_individuales | /admin/atencion; /admin/fichas; /inscripcion · lib/enrollment.js; lib/attention.js; lib/student-identifiers.js | Comprobar inscripción presencial con datos ficticios y permisos del flujo | alta-presencial con recorrido actualizado |
| E-02 | Pasajeros e inscripciones | Inscripción online | Codex | COMPLETA Y VERIFICADA | P1 | 0003, 0006, 0013–0015, 0018–0020 · inscripciones, pasajeros, fichas_adhesion, contratos_individuales | /admin/atencion; /admin/fichas; /inscripcion · lib/enrollment.js; lib/attention.js; lib/student-identifiers.js | Comprobar inscripción online con datos ficticios y permisos del flujo | alta-presencial; ficha; inscripcion-contrato; atencion-mora |
| E-03 | Pasajeros e inscripciones | Ficha de adhesión | Codex | COMPLETA Y VERIFICADA | P1 | 0003, 0006, 0013–0015, 0018–0020 · inscripciones, pasajeros, fichas_adhesion, contratos_individuales | /admin/atencion; /admin/fichas; /inscripcion · lib/enrollment.js; lib/attention.js; lib/student-identifiers.js | Comprobar ficha de adhesión con datos ficticios y permisos del flujo | alta-presencial; ficha; inscripcion-contrato; atencion-mora |
| E-04 | Pasajeros e inscripciones | Datos personales | Codex | COMPLETA Y VERIFICADA | P1 | 0003, 0006, 0013–0015, 0018–0020 · inscripciones, pasajeros, fichas_adhesion, contratos_individuales | /admin/atencion; /admin/fichas; /inscripcion · lib/enrollment.js; lib/attention.js; lib/student-identifiers.js | Comprobar datos personales con datos ficticios y permisos del flujo | alta-presencial; ficha; inscripcion-contrato; atencion-mora |
| E-05 | Pasajeros e inscripciones | Datos del tutor | Codex | COMPLETA Y VERIFICADA | P1 | 0003, 0006, 0013–0015, 0018–0020 · inscripciones, pasajeros, fichas_adhesion, contratos_individuales | /admin/atencion; /admin/fichas; /inscripcion · lib/enrollment.js; lib/attention.js; lib/student-identifiers.js | Comprobar datos del tutor con datos ficticios y permisos del flujo | alta-presencial; ficha; inscripcion-contrato; atencion-mora |
| E-06 | Pasajeros e inscripciones | Documentación | Codex | COMPLETA Y VERIFICADA | P1 | 0003, 0006, 0013–0015, 0018–0020 · inscripciones, pasajeros, fichas_adhesion, contratos_individuales | /admin/atencion; /admin/fichas; /inscripcion · lib/enrollment.js; lib/attention.js; lib/student-identifiers.js | Documentación comprobada con datos ficticios y roles correspondientes | Chrome local · archivo del pasajero, revisión, visibilidad familiar y permisos de Atención |
| E-07 | Pasajeros e inscripciones | Firma o aceptación | Codex | COMPLETA Y VERIFICADA | P1 | 0003, 0006, 0013–0015, 0018–0020 · inscripciones, pasajeros, fichas_adhesion, contratos_individuales | /admin/atencion; /admin/fichas; /inscripcion · lib/enrollment.js; lib/attention.js; lib/student-identifiers.js | Comprobar firma o aceptación con datos ficticios y permisos del flujo | alta-presencial; ficha; inscripcion-contrato; atencion-mora |
| E-08 | Pasajeros e inscripciones | Validación administrativa | Codex | COMPLETA Y VERIFICADA | P1 | 0003, 0006, 0013–0015, 0018–0020 · inscripciones, pasajeros, fichas_adhesion, contratos_individuales | /admin/atencion; /admin/fichas; /inscripcion · lib/enrollment.js; lib/attention.js; lib/student-identifiers.js | Comprobar validación administrativa con datos ficticios y permisos del flujo | alta-presencial; ficha; inscripcion-contrato; atencion-mora |
| E-09 | Pasajeros e inscripciones | Aprobación de fichas | Codex | COMPLETA Y VERIFICADA | P1 | 0003, 0006, 0013–0015, 0018–0020 · inscripciones, pasajeros, fichas_adhesion, contratos_individuales | /admin/atencion; /admin/fichas; /inscripcion · lib/enrollment.js; lib/attention.js; lib/student-identifiers.js | Comprobar aprobación de fichas con datos ficticios y permisos del flujo | alta-presencial; ficha; inscripcion-contrato; atencion-mora |
| E-10 | Pasajeros e inscripciones | Número de cliente | Codex | COMPLETA Y VERIFICADA | P1 | 0003, 0006, 0013–0015, 0018–0020 · inscripciones, pasajeros, fichas_adhesion, contratos_individuales | /admin/atencion; /admin/fichas; /inscripcion · lib/enrollment.js; lib/attention.js; lib/student-identifiers.js | Comprobar número de cliente con datos ficticios y permisos del flujo | alta-presencial; ficha; inscripcion-contrato; atencion-mora |
| E-11 | Pasajeros e inscripciones | Número de contrato individual | Codex | COMPLETA Y VERIFICADA | P1 | 0003, 0006, 0013–0015, 0018–0020 · inscripciones, pasajeros, fichas_adhesion, contratos_individuales | /admin/atencion; /admin/fichas; /inscripcion · lib/enrollment.js; lib/attention.js; lib/student-identifiers.js | Comprobar número de contrato individual con datos ficticios y permisos del flujo | alta-presencial; ficha; inscripcion-contrato; atencion-mora |
| E-12 | Pasajeros e inscripciones | Prevención de pasajeros duplicados | Codex | COMPLETA Y VERIFICADA | P1 | 0003, 0006, 0013–0015, 0018–0020 · inscripciones, pasajeros, fichas_adhesion, contratos_individuales | /admin/atencion; /admin/fichas; /inscripcion · lib/enrollment.js; lib/attention.js; lib/student-identifiers.js | Comprobar prevención de pasajeros duplicados con datos ficticios y permisos del flujo | alta-presencial; ficha; inscripcion-contrato; atencion-mora |
| E-13 | Pasajeros e inscripciones | Vinculación con contrato grupal | Codex | COMPLETA Y VERIFICADA | P1 | 0003, 0006, 0013–0015, 0018–0020 · inscripciones, pasajeros, fichas_adhesion, contratos_individuales | /admin/atencion; /admin/fichas; /inscripcion · lib/enrollment.js; lib/attention.js; lib/student-identifiers.js | Comprobar vinculación con contrato grupal con datos ficticios y permisos del flujo | alta-presencial; ficha; inscripcion-contrato; atencion-mora |
| E-14 | Pasajeros e inscripciones | Creación automática de cuenta financiera | Codex | COMPLETA Y VERIFICADA | P1 | 0003, 0006, 0013–0015, 0018–0020 · inscripciones, pasajeros, fichas_adhesion, contratos_individuales | /admin/atencion; /admin/fichas; /inscripcion · lib/enrollment.js; lib/attention.js; lib/student-identifiers.js | Creación automática de cuenta financiera comprobada con datos ficticios y roles correspondientes | attention.test.js; alta-presencial.e2e.js · La aprobación confirmada genera la cuenta y sus cuotas en la misma transacción. La prueba concurrente conserva una sola cuenta y la prueba en Chrome cobra desde Caja. |
| E-15 | Pasajeros e inscripciones | Ficha centralizada del pasajero | Codex | COMPLETA Y VERIFICADA | P1 | 0003, 0006, 0013–0015, 0018–0020 · inscripciones, pasajeros, fichas_adhesion, contratos_individuales | /admin/atencion; /admin/fichas; /inscripcion · lib/enrollment.js; lib/attention.js; lib/student-identifiers.js | Ficha centralizada del pasajero comprobada con datos ficticios y roles correspondientes | alta-presencial; ficha; inscripcion-contrato; atencion-mora |
| F-01 | Precios y financiaciones | Precio definido por vendedor | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0011, 0041, 0044–0045, 0056 · propuestas_comerciales, condiciones_planes, cuotas_pasajeros, cuentas_pasajeros | /admin/atencion; chequera · lib/student-accounts.js; lib/installment-booklet.js | Precio definido por vendedor comprobada con datos ficticios y roles correspondientes | alta-presencial.e2e.js |
| F-02 | Precios y financiaciones | Historial de precios | Codex | COMPLETA Y VERIFICADA | P0 | 0001, 0009, 0041 · eventos_administrativos, condiciones_planes | /admin/pagos · Planes, cuotas y saldos · lib/student-accounts.js | Historial de precios comprobada con datos ficticios y roles correspondientes | cuentas.e2e.js con PostgreSQL temporal; documents.test.js · Versiones, precio, fecha y autor consultables por Administración. El precio confirmado y el borrador se conservan. |
| F-03 | Precios y financiaciones | Versionado de condiciones | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0011, 0041, 0044–0045 · condiciones_planes, cuotas_pasajeros, cuentas_pasajeros | /admin/atencion; chequera · lib/student-accounts.js; lib/installment-booklet.js | Versionado de condiciones comprobada con datos ficticios y roles correspondientes | documents.test.js; student-accounts.test.js |
| F-04 | Precios y financiaciones | Tres opciones de financiación | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0011, 0041, 0044–0045 · condiciones_planes, cuotas_pasajeros, cuentas_pasajeros | /admin/atencion; chequera · lib/student-accounts.js; lib/installment-booklet.js | Tres opciones de financiación comprobada con datos ficticios y roles correspondientes | alta-presencial.e2e.js; portal.e2e.js · Tres opciones del contrato con importe total, elección en la adhesión y precio conservado en la cuenta confirmada |
| F-05 | Precios y financiaciones | Selección individual del plan | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0011, 0041, 0044–0045 · condiciones_planes, cuotas_pasajeros, cuentas_pasajeros | /admin/atencion; chequera · lib/student-accounts.js; lib/installment-booklet.js | Comprobar selección individual del plan con datos ficticios y permisos del flujo | cuentas; student-accounts.test.js |
| F-06 | Precios y financiaciones | Precio congelado | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0011, 0041, 0044–0045 · condiciones_planes, cuotas_pasajeros, cuentas_pasajeros | /admin/atencion; chequera · lib/student-accounts.js; lib/installment-booklet.js | Comprobar precio congelado con datos ficticios y permisos del flujo | cuentas; student-accounts.test.js |
| F-07 | Precios y financiaciones | Anticipo | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0011, 0041, 0044–0045 · condiciones_planes, cuotas_pasajeros, cuentas_pasajeros | /admin/atencion; chequera · lib/student-accounts.js; lib/installment-booklet.js | Anticipo comprobada con datos ficticios y roles correspondientes | alta-presencial.e2e.js |
| F-08 | Precios y financiaciones | Cuota inicial | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0011, 0041, 0044–0045 · condiciones_planes, cuotas_pasajeros, cuentas_pasajeros | /admin/atencion; chequera · lib/student-accounts.js; lib/installment-booklet.js | Cuota inicial comprobada con datos ficticios y roles correspondientes | cuentas.e2e.js; installment-booklet.test.js · Primera cuota con concepto e importe propios, conservados en el calendario confirmado y en el cupón PDF. |
| F-09 | Precios y financiaciones | Generación automática de cuotas | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0011, 0041, 0044–0045 · condiciones_planes, cuotas_pasajeros, cuentas_pasajeros | /admin/atencion; chequera · lib/student-accounts.js; lib/installment-booklet.js | Comprobar generación automática de cuotas con datos ficticios y permisos del flujo | cuentas; student-accounts.test.js |
| F-10 | Precios y financiaciones | Importes personalizados | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0011, 0041, 0044–0045 · condiciones_planes, cuotas_pasajeros, cuentas_pasajeros | /admin/atencion; chequera · lib/student-accounts.js; lib/installment-booklet.js | Comprobar importes personalizados con datos ficticios y permisos del flujo | cuentas; student-accounts.test.js |
| F-11 | Precios y financiaciones | Cálculos monetarios precisos | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0011, 0041, 0044–0045 · condiciones_planes, cuotas_pasajeros, cuentas_pasajeros | /admin/atencion; chequera · lib/student-accounts.js; lib/installment-booklet.js | Comprobar cálculos monetarios precisos con datos ficticios y permisos del flujo | cuentas; student-accounts.test.js |
| F-12 | Precios y financiaciones | Fechas de vencimiento | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0011, 0041, 0044–0045 · condiciones_planes, cuotas_pasajeros, cuentas_pasajeros | /admin/atencion; chequera · lib/student-accounts.js; lib/installment-booklet.js | Comprobar fechas de vencimiento con datos ficticios y permisos del flujo | cuentas; student-accounts.test.js |
| F-13 | Precios y financiaciones | Primer vencimiento | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0011, 0041, 0044–0045 · condiciones_planes, cuotas_pasajeros, cuentas_pasajeros | /admin/atencion; chequera · lib/student-accounts.js; lib/installment-booklet.js | Comprobar primer vencimiento con datos ficticios y permisos del flujo | cuentas; student-accounts.test.js |
| F-14 | Precios y financiaciones | Segundo vencimiento | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0011, 0041, 0044–0045 · condiciones_planes, cuotas_pasajeros, cuentas_pasajeros | /admin/atencion; chequera · lib/student-accounts.js; lib/installment-booklet.js | Comprobar segundo vencimiento con datos ficticios y permisos del flujo | cuentas; student-accounts.test.js |
| F-15 | Precios y financiaciones | Recargos configurables | Codex | PARCIAL | P0 | 0009, 0011, 0041, 0044–0045 · condiciones_planes, cuotas_pasajeros, cuentas_pasajeros | /admin/atencion; chequera · lib/student-accounts.js; lib/installment-booklet.js | Recargos configurables conciliada entre cuota, cobro y saldo con fechas, anulación y sin duplicaciones | cuentas; student-accounts.test.js |
| F-16 | Precios y financiaciones | Chequera | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0011, 0041, 0044–0045 · condiciones_planes, cuotas_pasajeros, cuentas_pasajeros | /admin/atencion; chequera · lib/student-accounts.js; lib/installment-booklet.js | Comprobar chequera con datos ficticios y permisos del flujo | cuentas; student-accounts.test.js |
| F-17 | Precios y financiaciones | Cupones | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0011, 0041, 0044–0045 · condiciones_planes, cuotas_pasajeros, cuentas_pasajeros | /admin/atencion; chequera · lib/student-accounts.js; lib/installment-booklet.js | Cupones comprobada con datos ficticios y roles correspondientes | installment-booklet.test.js; alta-presencial.e2e.js; portal.e2e.js · Un cupón imprimible por cuota con ambos vencimientos, importe aplicado, saldo, estado y referencias contractuales |
| F-18 | Precios y financiaciones | Historial de planes | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0011, 0041, 0044–0045 · condiciones_planes, cuotas_pasajeros, cuentas_pasajeros | /admin/atencion; chequera · lib/student-accounts.js; lib/installment-booklet.js | Comprobar historial de planes con datos ficticios y permisos del flujo | cuentas; student-accounts.test.js |
| G-01 | Cobranzas | Búsqueda del pasajero | Codex | COMPLETA Y VERIFICADA | P0 | 0008–0009, 0022–0027, 0033 · pagos_manuales, imputaciones_pagos, conciliaciones_transferencia | /admin/caja; /admin/pagos · lib/cash-register.js; lib/payments-ledger.js; lib/payment-receipt.js | Búsqueda del pasajero comprobada con datos ficticios y roles correspondientes | caja.e2e.js · búsqueda con navegación y conservación de página |
| G-02 | Cobranzas | Consulta de deuda | Codex | COMPLETA Y VERIFICADA | P0 | 0008–0009, 0022–0027, 0033 · pagos_manuales, imputaciones_pagos, conciliaciones_transferencia | /admin/caja; /admin/pagos · lib/cash-register.js; lib/payments-ledger.js; lib/payment-receipt.js | Consulta de deuda comprobada con datos ficticios y roles correspondientes | caja.e2e.js · saldo, imputación y deuda tras anulación |
| G-03 | Cobranzas | Registro de cobro presencial | Codex | COMPLETA Y VERIFICADA | P0 | 0008–0009, 0022–0027, 0033 · pagos_manuales, imputaciones_pagos, conciliaciones_transferencia | /admin/caja; /admin/pagos · lib/cash-register.js; lib/payments-ledger.js; lib/payment-receipt.js | Comprobar registro de cobro presencial con datos ficticios y permisos del flujo | caja; cash-register.test.js; payments-ledger.test.js |
| G-04 | Cobranzas | Transferencias | Codex | COMPLETA Y VERIFICADA | P0 | 0008–0009, 0022–0027, 0033 · pagos_manuales, imputaciones_pagos, conciliaciones_transferencia | /admin/caja; /admin/pagos · lib/cash-register.js; lib/payments-ledger.js; lib/payment-receipt.js | Comprobar transferencias con datos ficticios y permisos del flujo | caja; cash-register.test.js; payments-ledger.test.js |
| G-05 | Cobranzas | Carga de comprobantes | Codex | COMPLETA Y VERIFICADA | P0 | 0008–0009, 0022–0027, 0033 · pagos_manuales, imputaciones_pagos, conciliaciones_transferencia | /admin/caja; /admin/pagos · lib/cash-register.js; lib/payments-ledger.js; lib/payment-receipt.js | Comprobar carga de comprobantes con datos ficticios y permisos del flujo | caja; cash-register.test.js; payments-ledger.test.js |
| G-06 | Cobranzas | Validación de transferencias | Codex | COMPLETA Y VERIFICADA | P0 | 0008–0009, 0022–0027, 0033 · pagos_manuales, imputaciones_pagos, conciliaciones_transferencia | /admin/caja; /admin/pagos · lib/cash-register.js; lib/payments-ledger.js; lib/payment-receipt.js | Comprobar validación de transferencias con datos ficticios y permisos del flujo | caja; cash-register.test.js; payments-ledger.test.js |
| G-07 | Cobranzas | Acreditación | Codex | COMPLETA Y VERIFICADA | P0 | 0008–0009, 0022–0027, 0033 · pagos_manuales, imputaciones_pagos, conciliaciones_transferencia | /admin/caja; /admin/pagos · lib/cash-register.js; lib/payments-ledger.js; lib/payment-receipt.js | Comprobar acreditación con datos ficticios y permisos del flujo | caja; cash-register.test.js; payments-ledger.test.js |
| G-08 | Cobranzas | Aplicación de pagos a cuotas | Codex | COMPLETA Y VERIFICADA | P0 | 0008–0009, 0022–0027, 0033 · pagos_manuales, imputaciones_pagos, conciliaciones_transferencia | /admin/caja; /admin/pagos · lib/cash-register.js; lib/payments-ledger.js; lib/payment-receipt.js | Comprobar aplicación de pagos a cuotas con datos ficticios y permisos del flujo | caja; cash-register.test.js; payments-ledger.test.js |
| G-09 | Cobranzas | Recibos | Codex | COMPLETA Y VERIFICADA | P0 | 0008–0009, 0022–0027, 0033 · pagos_manuales, imputaciones_pagos, conciliaciones_transferencia | /admin/caja; /admin/pagos · lib/cash-register.js; lib/payments-ledger.js; lib/payment-receipt.js | Comprobar recibos con datos ficticios y permisos del flujo | caja; cash-register.test.js; payments-ledger.test.js |
| G-10 | Cobranzas | Pagos parciales, según configuración | Codex | PARCIAL | P0 | 0008–0009, 0022–0027, 0033 · pagos_manuales, imputaciones_pagos, conciliaciones_transferencia | /admin/caja; /admin/pagos · lib/cash-register.js; lib/payments-ledger.js; lib/payment-receipt.js | Pagos parciales, según configuración comprobada con datos ficticios y roles correspondientes | caja.e2e.js · imputación manual comprobada. Falta definir restricciones por plan |
| G-11 | Cobranzas | Pagos anticipados, según configuración | Codex | PARCIAL | P0 | 0008–0009, 0022–0027, 0033 · pagos_manuales, imputaciones_pagos, conciliaciones_transferencia | /admin/caja; /admin/pagos · lib/cash-register.js; lib/payments-ledger.js; lib/payment-receipt.js | Pagos anticipados, según configuración comprobada con datos ficticios y roles correspondientes | caja.e2e.js · imputación manual comprobada. Falta definir restricciones por plan |
| G-12 | Cobranzas | Prevención de pagos duplicados | Codex | COMPLETA Y VERIFICADA | P0 | 0008–0009, 0022–0027, 0033 · pagos_manuales, imputaciones_pagos, conciliaciones_transferencia | /admin/caja; /admin/pagos · lib/cash-register.js; lib/payments-ledger.js; lib/payment-receipt.js | Comprobar prevención de pagos duplicados con datos ficticios y permisos del flujo | caja; cash-register.test.js; payments-ledger.test.js |
| G-13 | Cobranzas | Reversiones | Codex | COMPLETA Y VERIFICADA | P0 | 0008–0009, 0022–0027, 0033 · pagos_manuales, imputaciones_pagos, conciliaciones_transferencia | /admin/caja; /admin/pagos · lib/cash-register.js; lib/payments-ledger.js; lib/payment-receipt.js | Comprobar reversiones con datos ficticios y permisos del flujo | caja; cash-register.test.js; payments-ledger.test.js |
| G-14 | Cobranzas | Historial financiero | Codex | COMPLETA Y VERIFICADA | P0 | 0008–0009, 0022–0027, 0033 · pagos_manuales, imputaciones_pagos, conciliaciones_transferencia | /admin/caja; /admin/pagos · lib/cash-register.js; lib/payments-ledger.js; lib/payment-receipt.js | Comprobar historial financiero con datos ficticios y permisos del flujo | caja; cash-register.test.js; payments-ledger.test.js |
| H-01 | Estados de cuenta | Estado de cuenta individual | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Comprobar estado de cuenta individual con datos ficticios y permisos del flujo | cuentas; bajas; student-accounts.test.js |
| H-02 | Estados de cuenta | Estado de cuenta grupal | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Comprobar estado de cuenta grupal con datos ficticios y permisos del flujo | cuentas; bajas; student-accounts.test.js |
| H-03 | Estados de cuenta | Movimientos financieros | Codex | PARCIAL | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Movimientos financieros comprobada con datos ficticios y roles correspondientes | cuentas.e2e.js; bajas.e2e.js; refinanciacion.e2e.js · CSV individual con cobros, créditos de refinanciación, liquidación de baja y devolución. Pendiente integrar otros cargos, bonificaciones y ajustes. |
| H-04 | Estados de cuenta | Liquidaciones | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Liquidaciones comprobada con datos ficticios y roles correspondientes | alta-presencial.e2e.js; bajas.e2e.js |
| H-05 | Estados de cuenta | Recibos | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Recibos comprobada con datos ficticios y roles correspondientes | alta-presencial.e2e.js |
| H-06 | Estados de cuenta | Cargos | Codex | PARCIAL | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Cargos comprobada con datos ficticios y roles correspondientes | cuentas; bajas; student-accounts.test.js |
| H-07 | Estados de cuenta | Pagos | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Comprobar pagos con datos ficticios y permisos del flujo | cuentas; bajas; student-accounts.test.js |
| H-08 | Estados de cuenta | Recargos | Codex | PARCIAL | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Recargos conciliada entre cuota, cobro y saldo con fechas, anulación y sin duplicaciones | cuentas; bajas; student-accounts.test.js |
| H-09 | Estados de cuenta | Bonificaciones | Codex | PARCIAL | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Bonificaciones comprobada con datos ficticios y roles correspondientes | cuentas; bajas; student-accounts.test.js |
| H-10 | Estados de cuenta | Ajustes | Codex | PARCIAL | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Ajustes comprobada con datos ficticios y roles correspondientes | cuentas; bajas; student-accounts.test.js |
| H-11 | Estados de cuenta | Devoluciones | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Devoluciones comprobada con datos ficticios y roles correspondientes | alta-presencial.e2e.js; bajas.e2e.js |
| H-12 | Estados de cuenta | Saldo pendiente | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Comprobar saldo pendiente con datos ficticios y permisos del flujo | cuentas; bajas; student-accounts.test.js |
| H-13 | Estados de cuenta | Deuda vencida | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Deuda vencida comprobada con datos ficticios y roles correspondientes | alta-presencial.e2e.js; student-accounts.test.js |
| H-14 | Estados de cuenta | Deuda futura | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Deuda futura comprobada con datos ficticios y roles correspondientes | cuentas.e2e.js; student-accounts.test.js |
| H-15 | Estados de cuenta | Próximos vencimientos | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Próximos vencimientos comprobada con datos ficticios y roles correspondientes | cuentas.e2e.js; student-accounts.test.js |
| H-16 | Estados de cuenta | Consolidación grupal | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Comprobar consolidación grupal con datos ficticios y permisos del flujo | cuentas; bajas; student-accounts.test.js |
| H-17 | Estados de cuenta | Exportación | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Exportación comprobada con datos ficticios y roles correspondientes | cuentas.e2e.js; caja.e2e.js |
| H-18 | Estados de cuenta | Consistencia de saldos | Codex | COMPLETA Y VERIFICADA | P0 | 0009, 0030, 0032 · cuotas_pasajeros, liquidaciones_baja, caja_devoluciones | /admin/atencion?vista=cuenta-grupal; /admin/pagos · lib/student-accounts.js; lib/student-withdrawals.js | Comprobar consistencia de saldos con datos ficticios y permisos del flujo | cuentas; bajas; student-accounts.test.js |
| I-01 | Caja | Apertura | Codex | COMPLETA Y VERIFICADA | P0 | 0022–0027, 0033–0034, 0049 · caja_sesiones, caja_egresos, correcciones_caja | /admin/caja · lib/cash-register.js | Comprobar apertura con datos ficticios y permisos del flujo | caja; cash-register.test.js |
| I-02 | Caja | Saldo inicial | Codex | COMPLETA Y VERIFICADA | P0 | 0022–0027, 0033–0034, 0049 · caja_sesiones, caja_egresos, correcciones_caja | /admin/caja · lib/cash-register.js | Comprobar saldo inicial con datos ficticios y permisos del flujo | caja; cash-register.test.js |
| I-03 | Caja | Caja activa | Codex | COMPLETA Y VERIFICADA | P0 | 0022–0027, 0033–0034, 0049 · caja_sesiones, caja_egresos, correcciones_caja | /admin/caja · lib/cash-register.js | Comprobar caja activa con datos ficticios y permisos del flujo | caja; cash-register.test.js |
| I-04 | Caja | Ingresos | Codex | COMPLETA Y VERIFICADA | P0 | 0022–0027, 0033–0034, 0049 · caja_sesiones, caja_egresos, correcciones_caja | /admin/caja · lib/cash-register.js | Comprobar ingresos con datos ficticios y permisos del flujo | caja; cash-register.test.js |
| I-05 | Caja | Egresos | Codex | COMPLETA Y VERIFICADA | P0 | 0022–0027, 0033–0034, 0049 · caja_sesiones, caja_egresos, correcciones_caja | /admin/caja · lib/cash-register.js | Comprobar egresos con datos ficticios y permisos del flujo | caja; cash-register.test.js |
| I-06 | Caja | Retiros | Codex | COMPLETA Y VERIFICADA | P0 | 0022, 0049, 0053 · caja_egresos | /admin/caja · lib/cash-register.js | Retiros comprobada con datos ficticios y roles correspondientes | caja.e2e.js; cash-register.test.js · Retiro de efectivo identificado en el turno y en su arqueo, con referencia, actor e importe por moneda |
| I-07 | Caja | Efectivo | Codex | COMPLETA Y VERIFICADA | P0 | 0022–0027, 0033–0034, 0049 · caja_sesiones, caja_egresos, correcciones_caja | /admin/caja · lib/cash-register.js | Comprobar efectivo con datos ficticios y permisos del flujo | caja; cash-register.test.js |
| I-08 | Caja | Medios electrónicos | Codex | COMPLETA Y VERIFICADA | P0 | 0022–0027, 0033–0034, 0049 · caja_sesiones, caja_egresos, correcciones_caja | /admin/caja · lib/cash-register.js | Comprobar medios electrónicos con datos ficticios y permisos del flujo | caja; cash-register.test.js |
| I-09 | Caja | Cierre | Codex | COMPLETA Y VERIFICADA | P0 | 0022–0027, 0033–0034, 0049 · caja_sesiones, caja_egresos, correcciones_caja | /admin/caja · lib/cash-register.js | Comprobar cierre con datos ficticios y permisos del flujo | caja; cash-register.test.js |
| I-10 | Caja | Arqueo | Codex | COMPLETA Y VERIFICADA | P0 | 0022–0027, 0033–0034, 0049 · caja_sesiones, caja_egresos, correcciones_caja | /admin/caja · lib/cash-register.js | Comprobar arqueo con datos ficticios y permisos del flujo | caja; cash-register.test.js |
| I-11 | Caja | Efectivo contado | Codex | COMPLETA Y VERIFICADA | P0 | 0022–0027, 0033–0034, 0049 · caja_sesiones, caja_egresos, correcciones_caja | /admin/caja · lib/cash-register.js | Comprobar efectivo contado con datos ficticios y permisos del flujo | caja; cash-register.test.js |
| I-12 | Caja | Diferencias | Codex | COMPLETA Y VERIFICADA | P0 | 0022–0027, 0033–0034, 0049 · caja_sesiones, caja_egresos, correcciones_caja | /admin/caja · lib/cash-register.js | Comprobar diferencias con datos ficticios y permisos del flujo | caja; cash-register.test.js |
| I-13 | Caja | Reapertura autorizada | Codex | NO IMPLEMENTADA | P0 | Alcance y permisos del módulo | Módulo por implementar | Reapertura autorizada comprobada con datos ficticios y roles correspondientes | Definir con el negocio quién autoriza, qué movimientos se permiten y cómo conservar el arqueo original. |
| I-14 | Caja | Historial | Codex | COMPLETA Y VERIFICADA | P0 | 0022–0027, 0033–0034, 0049 · caja_sesiones, caja_egresos, correcciones_caja | /admin/caja · lib/cash-register.js | Comprobar historial con datos ficticios y permisos del flujo | caja; cash-register.test.js |
| I-15 | Caja | Reportes diarios | Codex | COMPLETA Y VERIFICADA | P0 | 0022–0027, 0033–0034, 0049 · caja_sesiones, caja_egresos, correcciones_caja | /admin/caja · lib/cash-register.js | Reportes diarios comprobada con datos ficticios y roles correspondientes | caja.e2e.js · Chrome local · día de Córdoba, exclusión de otros días, totales por unidad y moneda, diferencias y correcciones posteriores en CSV |
| I-16 | Caja | Conciliaciones | Codex | COMPLETA Y VERIFICADA | P0 | 0022–0027, 0033–0034, 0049 · caja_sesiones, caja_egresos, correcciones_caja | /admin/caja · lib/cash-register.js | Conciliaciones comprobada con datos ficticios y roles correspondientes | cash-register.test.js; portal.e2e.js · Reintentos, unicidad de referencia, anulación con historial, filtros, CSV y comprobante familiar |
| J-01 | Morosidad | Control de vencimientos | Codex | COMPLETA Y VERIFICADA | P1 | 0028, 0050 · reglas_mora_contrato, rehabilitaciones_viaje | /admin/atencion?vista=mora · lib/student-delinquency.js; lib/student-accounts.js | Comprobar control de vencimientos con datos ficticios y permisos del flujo | atencion-mora; student-delinquency.test.js |
| J-02 | Morosidad | Segundo vencimiento | Codex | PARCIAL | P1 | 0028, 0050 · reglas_mora_contrato, rehabilitaciones_viaje | /admin/atencion?vista=mora · lib/student-delinquency.js; lib/student-accounts.js | Segundo vencimiento conciliada entre cuota, cobro y saldo con fechas, anulación y sin duplicaciones | atencion-mora; student-delinquency.test.js |
| J-03 | Morosidad | Recargos | Codex | PARCIAL | P1 | 0028, 0050 · reglas_mora_contrato, rehabilitaciones_viaje | /admin/atencion?vista=mora · lib/student-delinquency.js; lib/student-accounts.js | Recargos conciliada entre cuota, cobro y saldo con fechas, anulación y sin duplicaciones | atencion-mora; student-delinquency.test.js |
| J-04 | Morosidad | Períodos de gracia | Codex | COMPLETA Y VERIFICADA | P1 | 0028, 0050 · reglas_mora_contrato, rehabilitaciones_viaje | /admin/atencion?vista=mora · lib/student-delinquency.js; lib/student-accounts.js | Comprobar períodos de gracia con datos ficticios y permisos del flujo | atencion-mora; student-delinquency.test.js |
| J-05 | Morosidad | Cuotas vencidas | Codex | COMPLETA Y VERIFICADA | P1 | 0028, 0050 · reglas_mora_contrato, rehabilitaciones_viaje | /admin/atencion?vista=mora · lib/student-delinquency.js; lib/student-accounts.js | Comprobar cuotas vencidas con datos ficticios y permisos del flujo | atencion-mora; student-delinquency.test.js |
| J-06 | Morosidad | Alertas | Codex | COMPLETA Y VERIFICADA | P1 | 0028, 0050 · reglas_mora_contrato, rehabilitaciones_viaje | /admin/atencion?vista=mora · lib/student-delinquency.js; lib/student-accounts.js | Alertas comprobada con datos ficticios y roles correspondientes | atencion-mora; student-delinquency.test.js |
| J-07 | Morosidad | Pasajeros en mora | Codex | COMPLETA Y VERIFICADA | P1 | 0028, 0050 · reglas_mora_contrato, rehabilitaciones_viaje | /admin/atencion?vista=mora · lib/student-delinquency.js; lib/student-accounts.js | Comprobar pasajeros en mora con datos ficticios y permisos del flujo | atencion-mora; student-delinquency.test.js |
| J-08 | Morosidad | Pasajeros fuera de plan | Codex | COMPLETA Y VERIFICADA | P1 | 0028, 0050 · reglas_mora_contrato, rehabilitaciones_viaje | /admin/atencion?vista=mora · lib/student-delinquency.js; lib/student-accounts.js | Pasajeros fuera de plan comprobada con datos ficticios y roles correspondientes | student-delinquency.test.js · Atención distingue suspensión y rehabilitación pendiente, y retira el caso al rehabilitar |
| J-09 | Morosidad | Pérdida del precio congelado | Codex | NO IMPLEMENTADA | P1 | Alcance y permisos del módulo | Módulo por implementar | Pérdida del precio congelado comprobada con datos ficticios y roles correspondientes | Prueba funcional del criterio pendiente |
| J-10 | Morosidad | Pérdida de reserva | Codex | NO IMPLEMENTADA | P1 | Alcance y permisos del módulo | Módulo por implementar | Pérdida de reserva comprobada con datos ficticios y roles correspondientes | Prueba funcional del criterio pendiente |
| J-11 | Morosidad | Reglas configurables | Codex | COMPLETA Y VERIFICADA | P1 | 0028, 0050 · reglas_mora_contrato, rehabilitaciones_viaje | /admin/atencion?vista=mora · lib/student-delinquency.js; lib/student-accounts.js | Reglas configurables comprobada con datos ficticios y roles correspondientes | cuentas.e2e.js; student-delinquency.test.js · Vigencia y feriados configurables por contrato. Pruebas locales cubren continuidad del plazo y detección de cuotas vencidas o futuras sin cobertura. |
| J-12 | Morosidad | Historial de cambios de estado | Codex | COMPLETA Y VERIFICADA | P1 | 0028, 0050, 0058–0059 · reglas_mora_contrato, rehabilitaciones_viaje, historial_estados_mora | /admin/atencion?vista=mora · lib/student-delinquency.js; lib/student-accounts.js | Historial de cambios de estado comprobada con datos ficticios y roles correspondientes | Verificado en PostgreSQL temporal y Chrome. Captura automática optativa, calendario y operaciones financieras. |
| K-01 | Refinanciaciones | Solicitud de reincorporación | Codex | COMPLETA Y VERIFICADA | P1 | 0043–0045 · solicitudes_refinanciacion, pagos_arrastrados_refinanciacion | /admin/atencion?vista=refinanciaciones · lib/student-refinancing.js | Comprobar solicitud de reincorporación con datos ficticios y permisos del flujo | refinanciacion; student-refinancing.test.js |
| K-02 | Refinanciaciones | Consulta del plan anterior | Codex | COMPLETA Y VERIFICADA | P1 | 0043–0045 · solicitudes_refinanciacion, pagos_arrastrados_refinanciacion | /admin/atencion?vista=refinanciaciones · lib/student-refinancing.js | Comprobar consulta del plan anterior con datos ficticios y permisos del flujo | refinanciacion; student-refinancing.test.js |
| K-03 | Refinanciaciones | Consulta de pagos anteriores | Codex | COMPLETA Y VERIFICADA | P1 | 0043–0045 · solicitudes_refinanciacion, pagos_arrastrados_refinanciacion | /admin/atencion?vista=refinanciaciones · lib/student-refinancing.js | Comprobar consulta de pagos anteriores con datos ficticios y permisos del flujo | refinanciacion; student-refinancing.test.js |
| K-04 | Refinanciaciones | Precio actualizado | Codex | COMPLETA Y VERIFICADA | P1 | 0043–0045 · solicitudes_refinanciacion, pagos_arrastrados_refinanciacion | /admin/atencion?vista=refinanciaciones · lib/student-refinancing.js | Precio actualizado comprobada con datos ficticios y roles correspondientes | refinanciacion.e2e.js; student-refinancing.test.js · Se autorizó el precio vigente del contrato, se mantuvo la versión acordada tras cambiar el catálogo y se conciliaron los cobros anteriores. |
| K-05 | Refinanciaciones | Tratamiento de créditos anteriores | Codex | COMPLETA Y VERIFICADA | P1 | 0043–0045 · solicitudes_refinanciacion, pagos_arrastrados_refinanciacion | /admin/atencion?vista=refinanciaciones · lib/student-refinancing.js | Comprobar tratamiento de créditos anteriores con datos ficticios y permisos del flujo | refinanciacion; student-refinancing.test.js |
| K-06 | Refinanciaciones | Nuevo saldo | Codex | COMPLETA Y VERIFICADA | P1 | 0043–0045 · solicitudes_refinanciacion, pagos_arrastrados_refinanciacion | /admin/atencion?vista=refinanciaciones · lib/student-refinancing.js | Comprobar nuevo saldo con datos ficticios y permisos del flujo | refinanciacion; student-refinancing.test.js |
| K-07 | Refinanciaciones | Nuevo plan | Codex | COMPLETA Y VERIFICADA | P1 | 0043–0045 · solicitudes_refinanciacion, pagos_arrastrados_refinanciacion | /admin/atencion?vista=refinanciaciones · lib/student-refinancing.js | Comprobar nuevo plan con datos ficticios y permisos del flujo | refinanciacion; student-refinancing.test.js |
| K-08 | Refinanciaciones | Autorizaciones | Codex | COMPLETA Y VERIFICADA | P1 | 0043–0045 · solicitudes_refinanciacion, pagos_arrastrados_refinanciacion | /admin/atencion?vista=refinanciaciones · lib/student-refinancing.js | Comprobar autorizaciones con datos ficticios y permisos del flujo | refinanciacion; student-refinancing.test.js |
| K-09 | Refinanciaciones | Documentación | Codex | COMPLETA Y VERIFICADA | P1 | 0043–0045 · solicitudes_refinanciacion, pagos_arrastrados_refinanciacion | /admin/atencion?vista=refinanciaciones · lib/student-refinancing.js | Documentación comprobada con datos ficticios y roles correspondientes | refinanciacion; student-refinancing.test.js |
| K-10 | Refinanciaciones | Historial | Codex | COMPLETA Y VERIFICADA | P1 | 0043–0045 · solicitudes_refinanciacion, pagos_arrastrados_refinanciacion | /admin/atencion?vista=refinanciaciones · lib/student-refinancing.js | Comprobar historial con datos ficticios y permisos del flujo | refinanciacion; student-refinancing.test.js |
| K-11 | Refinanciaciones | Conservación de los planes anteriores | Codex | COMPLETA Y VERIFICADA | P1 | 0043–0045 · solicitudes_refinanciacion, pagos_arrastrados_refinanciacion | /admin/atencion?vista=refinanciaciones · lib/student-refinancing.js | Comprobar conservación de los planes anteriores con datos ficticios y permisos del flujo | refinanciacion; student-refinancing.test.js |
| L-01 | Bajas y cancelaciones | Solicitud escrita | Codex | COMPLETA Y VERIFICADA | P1 | 0029–0032 · solicitudes_baja, liquidaciones_baja, bajas_ejecutadas, caja_devoluciones | /admin/atencion?vista=bajas; /admin/caja?panel=devoluciones · lib/student-withdrawals.js; lib/cash-register.js | Solicitud escrita comprobada con datos ficticios y roles correspondientes | bajas |
| L-02 | Bajas y cancelaciones | Solicitud presencial | Codex | COMPLETA Y VERIFICADA | P1 | 0029–0032 · solicitudes_baja, liquidaciones_baja, bajas_ejecutadas, caja_devoluciones | /admin/atencion?vista=bajas; /admin/caja?panel=devoluciones · lib/student-withdrawals.js; lib/cash-register.js | Comprobar solicitud presencial con datos ficticios y permisos del flujo | bajas |
| L-03 | Bajas y cancelaciones | Verificación del estado de cuenta | Codex | COMPLETA Y VERIFICADA | P1 | 0029–0032 · solicitudes_baja, liquidaciones_baja, bajas_ejecutadas, caja_devoluciones | /admin/atencion?vista=bajas; /admin/caja?panel=devoluciones · lib/student-withdrawals.js; lib/cash-register.js | Comprobar verificación del estado de cuenta con datos ficticios y permisos del flujo | bajas |
| L-04 | Bajas y cancelaciones | Control de condiciones contractuales | Codex | PARCIAL | P1 | 0029–0032 · solicitudes_baja, liquidaciones_baja, bajas_ejecutadas, caja_devoluciones | /admin/atencion?vista=bajas; /admin/caja?panel=devoluciones · lib/student-withdrawals.js; lib/cash-register.js | Control de condiciones contractuales comprobada con datos ficticios y roles correspondientes | bajas |
| L-05 | Bajas y cancelaciones | Documentación | Codex | COMPLETA Y VERIFICADA | P1 | 0029–0032 · solicitudes_baja, liquidaciones_baja, bajas_ejecutadas, caja_devoluciones | /admin/atencion?vista=bajas; /admin/caja?panel=devoluciones · lib/student-withdrawals.js; lib/cash-register.js | Documentación comprobada con datos ficticios y roles correspondientes | bajas |
| L-06 | Bajas y cancelaciones | Valor actualizado del viaje | Codex | COMPLETA Y VERIFICADA | P1 | 0029–0032 · solicitudes_baja, liquidaciones_baja, bajas_ejecutadas, caja_devoluciones | /admin/atencion?vista=bajas; /admin/caja?panel=devoluciones · lib/student-withdrawals.js; lib/cash-register.js | Valor actualizado del viaje comprobada con datos ficticios y roles correspondientes | bajas |
| L-07 | Bajas y cancelaciones | Retenciones | Codex | PARCIAL | P1 | 0029–0032 · solicitudes_baja, liquidaciones_baja, bajas_ejecutadas, caja_devoluciones | /admin/atencion?vista=bajas; /admin/caja?panel=devoluciones · lib/student-withdrawals.js; lib/cash-register.js | Retenciones comprobada con datos ficticios y roles correspondientes | bajas |
| L-08 | Bajas y cancelaciones | Pagos anteriores | Codex | COMPLETA Y VERIFICADA | P1 | 0029–0032 · solicitudes_baja, liquidaciones_baja, bajas_ejecutadas, caja_devoluciones | /admin/atencion?vista=bajas; /admin/caja?panel=devoluciones · lib/student-withdrawals.js; lib/cash-register.js | Pagos anteriores comprobada con datos ficticios y roles correspondientes | bajas.e2e.js · La baja y la devolución conservan el cobro anterior y su imputación. La decisión guarda el importe cobrado. |
| L-09 | Bajas y cancelaciones | Cálculo de devolución según reglas confirmadas | Codex | PARCIAL | P1 | 0029–0032 · solicitudes_baja, liquidaciones_baja, bajas_ejecutadas, caja_devoluciones | /admin/atencion?vista=bajas; /admin/caja?panel=devoluciones · lib/student-withdrawals.js; lib/cash-register.js | Cálculo de devolución según reglas confirmadas comprobada con datos ficticios y roles correspondientes | bajas |
| L-10 | Bajas y cancelaciones | Aprobación | Codex | COMPLETA Y VERIFICADA | P1 | 0029–0032 · solicitudes_baja, liquidaciones_baja, bajas_ejecutadas, caja_devoluciones | /admin/atencion?vista=bajas; /admin/caja?panel=devoluciones · lib/student-withdrawals.js; lib/cash-register.js | Comprobar aprobación con datos ficticios y permisos del flujo | bajas |
| L-11 | Bajas y cancelaciones | Registro de devolución | Codex | COMPLETA Y VERIFICADA | P1 | 0029–0032 · solicitudes_baja, liquidaciones_baja, bajas_ejecutadas, caja_devoluciones | /admin/atencion?vista=bajas; /admin/caja?panel=devoluciones · lib/student-withdrawals.js; lib/cash-register.js | Comprobar registro de devolución con datos ficticios y permisos del flujo | bajas |
| L-12 | Bajas y cancelaciones | Estado contractual | Codex | COMPLETA Y VERIFICADA | P1 | 0029–0032 · solicitudes_baja, liquidaciones_baja, bajas_ejecutadas, caja_devoluciones | /admin/atencion?vista=bajas; /admin/caja?panel=devoluciones · lib/student-withdrawals.js; lib/cash-register.js | Comprobar estado contractual con datos ficticios y permisos del flujo | bajas |
| L-13 | Bajas y cancelaciones | Historial | Codex | COMPLETA Y VERIFICADA | P1 | 0029–0032 · solicitudes_baja, liquidaciones_baja, bajas_ejecutadas, caja_devoluciones | /admin/atencion?vista=bajas; /admin/caja?panel=devoluciones · lib/student-withdrawals.js; lib/cash-register.js | Comprobar historial con datos ficticios y permisos del flujo | bajas |
| L-14 | Bajas y cancelaciones | Diferenciación entre baja voluntaria y pérdida del plan | Codex | COMPLETA Y VERIFICADA | P1 | 0029–0032 · solicitudes_baja, liquidaciones_baja, bajas_ejecutadas, caja_devoluciones | /admin/atencion?vista=bajas; /admin/caja?panel=devoluciones · lib/student-withdrawals.js; lib/cash-register.js | Diferenciación entre baja voluntaria y pérdida del plan comprobada con datos ficticios y roles correspondientes | bajas.e2e.js · La baja requiere solicitud y autorización. La suspensión por mora mantiene la inscripción activa y no genera solicitudes de baja. |
| M-01 | Liberados | Regla configurable por contrato | Codex | COMPLETA Y VERIFICADA | P2 | 0046–0047 · reglas_liberados, confirmaciones_liberados, asignaciones_liberados | /admin/atencion?vista=cuenta-grupal&seccion=liberados · lib/student-benefits.js | Comprobar regla configurable por contrato con datos ficticios y permisos del flujo | liberados; student-benefits.test.js |
| M-02 | Liberados | Fecha de corte | Codex | COMPLETA Y VERIFICADA | P2 | 0046–0047 · reglas_liberados, confirmaciones_liberados, asignaciones_liberados | /admin/atencion?vista=cuenta-grupal&seccion=liberados · lib/student-benefits.js | Comprobar fecha de corte con datos ficticios y permisos del flujo | liberados; student-benefits.test.js |
| M-03 | Liberados | Control 60 días antes de la salida | Codex | COMPLETA Y VERIFICADA | P2 | 0046–0047 · reglas_liberados, confirmaciones_liberados, asignaciones_liberados | /admin/atencion?vista=cuenta-grupal&seccion=liberados · lib/student-benefits.js | Control 60 días antes de la salida comprobada con datos ficticios y roles correspondientes | student-benefits.test.js · rechaza a 61 días y habilita a 60 días |
| M-04 | Liberados | Pasajeros totalmente pagados | Codex | COMPLETA Y VERIFICADA | P2 | 0046–0047 · reglas_liberados, confirmaciones_liberados, asignaciones_liberados | /admin/atencion?vista=cuenta-grupal&seccion=liberados · lib/student-benefits.js | Comprobar pasajeros totalmente pagados con datos ficticios y permisos del flujo | liberados; student-benefits.test.js |
| M-05 | Liberados | Historial de cumplimiento | Codex | COMPLETA Y VERIFICADA | P2 | 0046–0047 · reglas_liberados, confirmaciones_liberados, asignaciones_liberados | /admin/atencion?vista=cuenta-grupal&seccion=liberados · lib/student-benefits.js | Historial de cumplimiento comprobada con datos ficticios y roles correspondientes | liberados; student-benefits.test.js |
| M-06 | Liberados | Control de pasajeros fuera de plan | Codex | PARCIAL | P2 | 0046–0047 · reglas_liberados, confirmaciones_liberados, asignaciones_liberados | /admin/atencion?vista=cuenta-grupal&seccion=liberados · lib/student-benefits.js | Control de pasajeros fuera de plan comprobada con datos ficticios y roles correspondientes | El panel de Liberados muestra cuántos pasajeros están suspendidos por mora o esperan rehabilitación de Caja. La cifra usa el mismo cálculo que Atención. Prueba con pagos ficticios y posterior rehabilitación en `student-delinquency.test.js`. Queda definir si esos estados afectan elegibilidad, cumplimiento grupal o asignación de cupos. |
| M-07 | Liberados | Elegibilidad | Codex | COMPLETA Y VERIFICADA | P2 | 0046–0047 · reglas_liberados, confirmaciones_liberados, asignaciones_liberados | /admin/atencion?vista=cuenta-grupal&seccion=liberados · lib/student-benefits.js | Comprobar elegibilidad con datos ficticios y permisos del flujo | liberados; student-benefits.test.js |
| M-08 | Liberados | Proyección | Codex | COMPLETA Y VERIFICADA | P2 | 0046–0047 · reglas_liberados, confirmaciones_liberados, asignaciones_liberados | /admin/atencion?vista=cuenta-grupal&seccion=liberados · lib/student-benefits.js | Comprobar proyección con datos ficticios y permisos del flujo | liberados; student-benefits.test.js |
| M-09 | Liberados | Confirmación | Codex | COMPLETA Y VERIFICADA | P2 | 0046–0047 · reglas_liberados, confirmaciones_liberados, asignaciones_liberados | /admin/atencion?vista=cuenta-grupal&seccion=liberados · lib/student-benefits.js | Comprobar confirmación con datos ficticios y permisos del flujo | liberados; student-benefits.test.js |
| M-10 | Liberados | Asignación | Codex | COMPLETA Y VERIFICADA | P2 | 0046–0047 · reglas_liberados, confirmaciones_liberados, asignaciones_liberados | /admin/atencion?vista=cuenta-grupal&seccion=liberados · lib/student-benefits.js | Comprobar asignación con datos ficticios y permisos del flujo | liberados; student-benefits.test.js |
| M-11 | Liberados | Estado de cuenta de liberados | Codex | PARCIAL | P2 | 0046–0047 · reglas_liberados, confirmaciones_liberados, asignaciones_liberados | /admin/atencion?vista=cuenta-grupal&seccion=liberados · lib/student-benefits.js | Estado de cuenta de liberados comprobada con datos ficticios y roles correspondientes | liberados; student-benefits.test.js |
| M-12 | Liberados | Historial | Codex | COMPLETA Y VERIFICADA | P2 | 0046–0047 · reglas_liberados, confirmaciones_liberados, asignaciones_liberados | /admin/atencion?vista=cuenta-grupal&seccion=liberados · lib/student-benefits.js | Comprobar historial con datos ficticios y permisos del flujo | liberados; student-benefits.test.js |
| M-13 | Liberados | Autorizaciones | Codex | COMPLETA Y VERIFICADA | P2 | 0046–0047 · reglas_liberados, confirmaciones_liberados, asignaciones_liberados | /admin/atencion?vista=cuenta-grupal&seccion=liberados · lib/student-benefits.js | Comprobar autorizaciones con datos ficticios y permisos del flujo | liberados; student-benefits.test.js |
| N-01 | Operaciones | Calendario de viajes | Claude Code | COMPLETA Y VERIFICADA | P1 | 0012, 0039–0040, 0048 · contingentes, contingente_grupos, logistica_contingentes | /admin/operaciones · lib/academic.js; lib/documents.js | Calendario de viajes comprobada con datos ficticios y roles correspondientes | operaciones.e2e.js · filtro por colegio, resumen exacto por destino y navegación |
| N-02 | Operaciones | Fechas de salida | Claude Code | COMPLETA Y VERIFICADA | P1 | 0012, 0039–0040, 0048 · contingentes, contingente_grupos, logistica_contingentes | /admin/operaciones · lib/academic.js; lib/documents.js | Comprobar fechas de salida con datos ficticios y permisos del flujo | operaciones; academico |
| N-03 | Operaciones | Fechas de regreso | Claude Code | COMPLETA Y VERIFICADA | P1 | 0012, 0039–0040, 0048 · contingentes, contingente_grupos, logistica_contingentes | /admin/operaciones · lib/academic.js; lib/documents.js | Comprobar fechas de regreso con datos ficticios y permisos del flujo | operaciones; academico |
| N-04 | Operaciones | Contingentes | Claude Code | COMPLETA Y VERIFICADA | P1 | 0012, 0039–0040, 0048 · contingentes, contingente_grupos, logistica_contingentes | /admin/operaciones · lib/academic.js; lib/documents.js | Comprobar contingentes con datos ficticios y permisos del flujo | operaciones; academico |
| N-05 | Operaciones | Asociación de contratos | Claude Code | COMPLETA Y VERIFICADA | P1 | 0012, 0039–0040, 0048 · contingentes, contingente_grupos, logistica_contingentes | /admin/operaciones · lib/academic.js; lib/documents.js | Comprobar asociación de contratos con datos ficticios y permisos del flujo | operaciones; academico |
| N-06 | Operaciones | Asociación de pasajeros | Claude Code | COMPLETA Y VERIFICADA | P1 | 0012, 0039–0040, 0048 · contingentes, contingente_grupos, logistica_contingentes | /admin/operaciones · lib/academic.js; lib/documents.js | Comprobar asociación de pasajeros con datos ficticios y permisos del flujo | operaciones; academico |
| N-07 | Operaciones | Transporte | Claude Code | COMPLETA Y VERIFICADA | P1 | 0012, 0039–0040, 0048 · contingentes, contingente_grupos, logistica_contingentes | /admin/operaciones · lib/academic.js; lib/documents.js | Transporte comprobada con datos ficticios y roles correspondientes | operaciones; academico |
| N-08 | Operaciones | Hotelería | Claude Code | COMPLETA Y VERIFICADA | P1 | 0012, 0039–0040, 0048, 0062, 0065 · contingentes, contingente_grupos, logistica_contingentes | /admin/operaciones · lib/academic.js; lib/documents.js | Hotelería comprobada con datos ficticios y roles correspondientes | operaciones; academico |
| N-09 | Operaciones | Habitaciones | Claude Code | COMPLETA Y VERIFICADA | P1 | 0012, 0039–0040, 0048 · contingentes, contingente_grupos, logistica_contingentes | /admin/operaciones · lib/academic.js; lib/documents.js | Habitaciones comprobada con datos ficticios y roles correspondientes | operaciones; academico |
| N-10 | Operaciones | Coordinadores | Claude Code | COMPLETA Y VERIFICADA | P1 | 0012, 0039–0040, 0048, 0066 · contingentes, contingente_grupos, logistica_contingentes | /admin/operaciones · lib/academic.js; lib/documents.js | Coordinadores comprobada con datos ficticios y roles correspondientes | operaciones; academico |
| N-11 | Operaciones | Itinerarios | Claude Code | COMPLETA Y VERIFICADA | P1 | 0012, 0039–0040, 0048 · contingentes, contingente_grupos, logistica_contingentes | /admin/operaciones · lib/academic.js; lib/documents.js | Itinerarios comprobada con datos ficticios y roles correspondientes | operaciones; academico |
| N-12 | Operaciones | Listados | Claude Code | COMPLETA Y VERIFICADA | P1 | 0012, 0039–0040, 0048 · contingentes, contingente_grupos, logistica_contingentes | /admin/operaciones · lib/academic.js; lib/documents.js | Listados comprobada con datos ficticios y roles correspondientes | operaciones; academico |
| N-13 | Operaciones | Documentación | Claude Code | COMPLETA Y VERIFICADA | P1 | 0012, 0039–0040, 0048 · contingentes, contingente_grupos, logistica_contingentes | /admin/operaciones · lib/academic.js; lib/documents.js | Comprobar documentación con datos ficticios y permisos del flujo | operaciones; academico |
| N-14 | Operaciones | Control financiero previo a la salida | Claude Code | COMPLETA Y VERIFICADA | P1 | 0012, 0039–0040, 0048 · contingentes, contingente_grupos, logistica_contingentes | /admin/operaciones · lib/academic.js; lib/documents.js | Control financiero previo a la salida comprobada con datos ficticios y roles correspondientes | operaciones.e2e.js · bloqueo de viaje por mora sin exponer importes al rol Operaciones |
| N-15 | Operaciones | Control operativo | Claude Code | COMPLETA Y VERIFICADA | P1 | 0012, 0039–0040, 0048 · contingentes, contingente_grupos, logistica_contingentes | /admin/operaciones · lib/academic.js; lib/documents.js | Control operativo comprobada con datos ficticios y roles correspondientes | operaciones.e2e.js · documentación, ocupación, filtros y revisión logística |
| N-16 | Operaciones | Finalización del viaje | Claude Code | COMPLETA Y VERIFICADA | P1 | 0052 · contingentes, eventos_administrativos | /admin/operaciones y Mi viaje · lib/academic.js; lib/passenger-portal.js; POST /api/admin/academico/contingentes/:id/cierre | Finalización del viaje comprobada con datos ficticios y roles correspondientes | alta-presencial.e2e.js · mismo grupo y dos pasajeros |
| O-01 | Portal del tutor | Registro | Claude Code | COMPLETA Y VERIFICADA | P2 | 0010, 0014–0015 · portal_identidades, portal_invitaciones, portal_sesiones | Mi viaje; /api/portal/me · lib/passenger-portal.js; lib/documents.js | Registro comprobada con datos ficticios y roles correspondientes | portal.e2e.js; passenger-portal.test.js |
| O-02 | Portal del tutor | Inicio de sesión | Claude Code | COMPLETA Y VERIFICADA | P2 | 0010, 0014–0015 · portal_identidades, portal_invitaciones, portal_sesiones | Mi viaje; /api/portal/me · lib/passenger-portal.js; lib/documents.js | Comprobar inicio de sesión con datos ficticios y permisos del flujo | portal; documentos; tutores |
| O-03 | Portal del tutor | Inscripción online | Claude Code | COMPLETA Y VERIFICADA | P2 | 0010, 0014–0015 · portal_identidades, portal_invitaciones, portal_sesiones | Mi viaje; /api/portal/me · lib/passenger-portal.js; lib/documents.js | Inscripción online comprobada con datos ficticios y roles correspondientes | portal.e2e.js · El tutor firma otra adhesión desde Mi viaje y queda vinculada al mismo contrato, pendiente de revisión. |
| O-04 | Portal del tutor | Acceso a pasajeros autorizados | Claude Code | COMPLETA Y VERIFICADA | P2 | 0010, 0014–0015 · portal_identidades, portal_invitaciones, portal_sesiones | Mi viaje; /api/portal/me · lib/passenger-portal.js; lib/documents.js | Comprobar acceso a pasajeros autorizados con datos ficticios y permisos del flujo | portal; documentos; tutores |
| O-05 | Portal del tutor | Consulta de contratos | Claude Code | COMPLETA Y VERIFICADA | P2 | 0010, 0014–0015 · portal_identidades, portal_invitaciones, portal_sesiones | Mi viaje; /api/portal/me · lib/passenger-portal.js; lib/documents.js | Consulta de contratos comprobada con datos ficticios y roles correspondientes | alta-presencial.e2e.js; documents.test.js |
| O-06 | Portal del tutor | Consulta de financiación | Claude Code | COMPLETA Y VERIFICADA | P2 | 0010, 0014–0015 · portal_identidades, portal_invitaciones, portal_sesiones | Mi viaje; /api/portal/me · lib/passenger-portal.js; lib/documents.js | Consulta de financiación comprobada con datos ficticios y roles correspondientes | portal.e2e.js · La familia consulta el plan confirmado, el total y las dos cuotas con el segundo vencimiento pactado. |
| O-07 | Portal del tutor | Consulta de cuotas | Claude Code | COMPLETA Y VERIFICADA | P2 | 0010, 0014–0015 · portal_identidades, portal_invitaciones, portal_sesiones | Mi viaje; /api/portal/me · lib/passenger-portal.js; lib/documents.js | Comprobar consulta de cuotas con datos ficticios y permisos del flujo | portal; documentos; tutores |
| O-08 | Portal del tutor | Consulta de vencimientos | Claude Code | COMPLETA Y VERIFICADA | P2 | 0010, 0014–0015 · portal_identidades, portal_invitaciones, portal_sesiones | Mi viaje; /api/portal/me · lib/passenger-portal.js; lib/documents.js | Comprobar consulta de vencimientos con datos ficticios y permisos del flujo | portal; documentos; tutores |
| O-09 | Portal del tutor | Estado de cuenta | Claude Code | COMPLETA Y VERIFICADA | P2 | 0010, 0014–0015 · portal_identidades, portal_invitaciones, portal_sesiones | Mi viaje; /api/portal/me · lib/passenger-portal.js; lib/documents.js | Comprobar estado de cuenta con datos ficticios y permisos del flujo | portal; documentos; tutores |
| O-10 | Portal del tutor | Chequera | Claude Code | COMPLETA Y VERIFICADA | P2 | 0010, 0014–0015 · portal_identidades, portal_invitaciones, portal_sesiones | Mi viaje; /api/portal/me · lib/passenger-portal.js; lib/documents.js | Chequera comprobada con datos ficticios y roles correspondientes | portal.e2e.js · descarga real desde el portal móvil |
| O-11 | Portal del tutor | Recibos | Claude Code | COMPLETA Y VERIFICADA | P2 | 0010, 0014–0015 · portal_identidades, portal_invitaciones, portal_sesiones | Mi viaje; /api/portal/me · lib/passenger-portal.js; lib/documents.js | Recibos comprobada con datos ficticios y roles correspondientes | portal.e2e.js; alta-presencial.e2e.js |
| O-12 | Portal del tutor | Comprobantes de transferencia | Claude Code | COMPLETA Y VERIFICADA | P2 | 0010, 0014–0015 · portal_identidades, portal_invitaciones, portal_sesiones | Mi viaje; /api/portal/me · lib/passenger-portal.js; lib/documents.js | Comprobar comprobantes de transferencia con datos ficticios y permisos del flujo | portal; documentos; tutores |
| O-13 | Portal del tutor | Documentación | Claude Code | COMPLETA Y VERIFICADA | P2 | 0010, 0014–0015 · portal_identidades, portal_invitaciones, portal_sesiones | Mi viaje; /api/portal/me · lib/passenger-portal.js; lib/documents.js | Comprobar documentación con datos ficticios y permisos del flujo | portal; documentos; tutores |
| O-14 | Portal del tutor | Solicitudes | Claude Code | COMPLETA Y VERIFICADA | P2 | 0010, 0014–0015 · portal_identidades, portal_invitaciones, portal_sesiones | Mi viaje; /api/portal/me · lib/passenger-portal.js; lib/documents.js | Solicitudes comprobada con datos ficticios y roles correspondientes | alta-presencial.e2e.js; passenger-portal.test.js |
| O-15 | Portal del tutor | Adaptación a celulares | Claude Code | COMPLETA Y VERIFICADA | P2 | 0010, 0014–0015 · portal_identidades, portal_invitaciones, portal_sesiones | Mi viaje; /api/portal/me · lib/passenger-portal.js; lib/documents.js | Adaptación a celulares comprobada con datos ficticios y roles correspondientes | portal.e2e.js · pruebas a 390 y 320 px |
| O-16 | Portal del tutor | Privacidad | Claude Code | COMPLETA Y VERIFICADA | P2 | 0010, 0014–0015 · portal_identidades, portal_invitaciones, portal_sesiones | Mi viaje; /api/portal/me · lib/passenger-portal.js; lib/documents.js | Comprobar privacidad con datos ficticios y permisos del flujo | portal; documentos; tutores |
| P-01 | Reportes y automatizaciones | Dashboard | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0009, 0020, 0035–0037 | /admin; comercial, cartera y operaciones · lib/student-dashboard.js; lib/student-commercial.js; lib/email.js | Dashboard comprobada con datos ficticios y roles correspondientes | portal.e2e.js; business-directory.e2e.js; cash-register.test.js |
| P-02 | Reportes y automatizaciones | Reportes comerciales | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0009, 0020, 0035–0037 | /admin; comercial, cartera y operaciones · lib/student-dashboard.js; lib/student-commercial.js; lib/email.js | Reportes comerciales comprobada con datos ficticios y roles correspondientes | comercial.e2e.js · oportunidad ganada y contrato aparecen en reportes |
| P-03 | Reportes y automatizaciones | Reportes financieros | Claude Code | PARCIAL | P2 | 0001, 0009, 0020, 0035–0037 | /admin; comercial, cartera y operaciones · lib/student-dashboard.js; lib/student-commercial.js; lib/email.js | Reportes financieros comprobada con datos ficticios y roles correspondientes | comercial; operaciones; email.test.js |
| P-04 | Reportes y automatizaciones | Reportes operativos | Claude Code | COMPLETA Y VERIFICADA | P2 | 0012, 0039–0040, 0048, 0052 · contingentes, contingente_grupos, logistica_contingentes | /admin/operaciones?seccion=reporte · lib/academic.js | Reportes operativos comprobada con datos ficticios y roles correspondientes | operaciones.e2e.js · agrega pasajeros por destino, filtra salidas y conserva el retorno desde la ficha logística |
| P-05 | Reportes y automatizaciones | Reportes por vendedor | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0009, 0020, 0035–0037 | /admin; comercial, cartera y operaciones · lib/student-dashboard.js; lib/student-commercial.js; lib/email.js | Reportes por vendedor comprobada con datos ficticios y roles correspondientes | attention.test.js · agregación de vendedores y límites por cartera |
| P-06 | Reportes y automatizaciones | Reportes por colegio | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0009, 0020, 0035–0037 | /admin; comercial, cartera y operaciones · lib/student-dashboard.js; lib/student-commercial.js; lib/email.js | Reportes por colegio comprobada con datos ficticios y roles correspondientes | cuentas.e2e.js; comercial.e2e.js; operaciones.e2e.js |
| P-07 | Reportes y automatizaciones | Reportes por temporada | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0009, 0020, 0035–0037 | /admin; comercial, cartera y operaciones · lib/student-dashboard.js; lib/student-commercial.js; lib/email.js | Reportes por temporada comprobada con datos ficticios y roles correspondientes | cuentas.e2e.js; comercial.e2e.js; operaciones.e2e.js |
| P-08 | Reportes y automatizaciones | Exportaciones | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0009, 0020, 0035–0037 | /admin; comercial, cartera y operaciones · lib/student-dashboard.js; lib/student-commercial.js; lib/email.js | Exportaciones comprobada con datos ficticios y roles correspondientes | comercial.e2e.js; operaciones.e2e.js; cuentas.e2e.js; caja.e2e.js |
| P-09 | Reportes y automatizaciones | Alertas | Claude Code | COMPLETA Y VERIFICADA | P2 | 0001, 0009, 0020, 0035–0037 | /admin; comercial, cartera y operaciones · lib/student-dashboard.js; lib/student-commercial.js; lib/email.js | Alertas comprobada con datos ficticios y roles correspondientes | atencion-mora.e2e.js; comercial.e2e.js; operaciones.e2e.js |
| P-10 | Reportes y automatizaciones | Recordatorios | Claude Code | COMPLETA Y VERIFICADA | P2 | 0019, 0055 · atencion_seguimientos, atencion_recordatorios | /admin/atencion?vista=recordatorios · lib/attention.js | Recordatorios comprobada con datos ficticios y roles correspondientes | atencion-mora.e2e.js con PostgreSQL temporal · Agenda interna con próximos seguimientos, contador de hoy y vencidos, cierre auditado y reintentos sin duplicados. |
| P-11 | Reportes y automatizaciones | Automatización de numeraciones | Codex | COMPLETA Y VERIFICADA | P2 | 0001, 0009, 0020, 0035–0037 | /admin; comercial, cartera y operaciones · lib/student-dashboard.js; lib/student-commercial.js; lib/email.js | Comprobar automatización de numeraciones con datos ficticios y permisos del flujo | comercial; operaciones; email.test.js |
| P-12 | Reportes y automatizaciones | Automatización de cuotas | Codex | COMPLETA Y VERIFICADA | P2 | 0001, 0009, 0020, 0035–0037 | /admin; comercial, cartera y operaciones · lib/student-dashboard.js; lib/student-commercial.js; lib/email.js | Comprobar automatización de cuotas con datos ficticios y permisos del flujo | comercial; operaciones; email.test.js |
| P-13 | Reportes y automatizaciones | Automatización de recargos | Codex | NO IMPLEMENTADA | P2 | Alcance y permisos del módulo | Módulo por implementar | Automatización de recargos conciliada entre cuota, cobro y saldo con fechas, anulación y sin duplicaciones | Prueba funcional del criterio pendiente |
| P-14 | Reportes y automatizaciones | Automatización de morosidad | Codex | COMPLETA Y VERIFICADA | P2 | 0001, 0009, 0020, 0035–0037 | /admin; comercial, cartera y operaciones · lib/student-dashboard.js; lib/student-commercial.js; lib/email.js | Automatización de morosidad comprobada con datos ficticios y roles correspondientes | atencion-mora.e2e.js; student-delinquency.test.js; server-routes.test.js |
| P-15 | Reportes y automatizaciones | Automatización de estados de cuenta | Codex | PARCIAL | P2 | 0001, 0009, 0020, 0035–0037 | /admin; comercial, cartera y operaciones · lib/student-dashboard.js; lib/student-commercial.js; lib/email.js | Automatización de estados de cuenta comprobada con datos ficticios y roles correspondientes | comercial; operaciones; email.test.js |
| P-16 | Reportes y automatizaciones | Automatización de liberados | Codex | PARCIAL | P2 | 0001, 0009, 0020, 0035–0037 | /admin; comercial, cartera y operaciones · lib/student-dashboard.js; lib/student-commercial.js; lib/email.js | Automatización de liberados comprobada con datos ficticios y roles correspondientes | comercial; operaciones; email.test.js |
| P-17 | Reportes y automatizaciones | Automatización de caja | Codex | NO IMPLEMENTADA | P2 | Alcance y permisos del módulo | Módulo por implementar | Automatización de caja comprobada con datos ficticios y roles correspondientes | Prueba funcional del criterio pendiente |
| P-18 | Reportes y automatizaciones | Notificaciones | Claude Code | PARCIAL | P2 | 0001, 0009, 0020, 0035–0037 | /admin; comercial, cartera y operaciones · lib/student-dashboard.js; lib/student-commercial.js; lib/email.js | Notificaciones comprobada con datos ficticios y roles correspondientes | comercial; operaciones; email.test.js |
| P-19 | Reportes y automatizaciones | Prevención de ejecuciones duplicadas | Claude Code | PARCIAL | P2 | 0001, 0009, 0020, 0035–0037 | /admin; comercial, cartera y operaciones · lib/student-dashboard.js; lib/student-commercial.js; lib/email.js | Prevención de ejecuciones duplicadas comprobada con datos ficticios y roles correspondientes | comercial; operaciones; email.test.js |
| Q-01 | Migración histórica | Importación XLS | Codex | PARCIAL | P2 | Alcance y permisos del módulo | scripts/previsualizar-historicos.js | Importación XLS conciliada con un archivo autorizado, sin duplicados y con registro de diferencias | historical-preview.test.js |
| Q-02 | Migración histórica | Importación XLSX | Codex | PARCIAL | P2 | 0001 · legacy_id_map; 0020 · numeracion_estudiantil | Sin panel unificado · scripts/previsualizar-historicos.js; import-padron-colegios.js | Importación XLSX conciliada con un archivo autorizado, sin duplicados y con registro de diferencias | historical-preview.test.js |
| Q-03 | Migración histórica | Importación CSV | Codex | PARCIAL | P2 | 0001 · legacy_id_map; 0020 · numeracion_estudiantil | Sin panel unificado · scripts/previsualizar-historicos.js; import-padron-colegios.js | Importación CSV conciliada con un archivo autorizado, sin duplicados y con registro de diferencias | historical-preview.test.js |
| Q-04 | Migración histórica | Numeraciones históricas | Codex | PARCIAL | P2 | 0001 · legacy_id_map; 0020 · numeracion_estudiantil | Sin panel unificado · scripts/previsualizar-historicos.js; import-padron-colegios.js | Numeraciones históricas conciliada con un archivo autorizado, sin duplicados y con registro de diferencias | historical-preview.test.js; restauracion-local.test.js |
| Q-05 | Migración histórica | Contratos históricos | Codex | PARCIAL | P2 | 0001 · legacy_id_map; 0020 · numeracion_estudiantil | Sin panel unificado · scripts/previsualizar-historicos.js; import-padron-colegios.js | Contratos históricos conciliada con un archivo autorizado, sin duplicados y con registro de diferencias | historical-preview.test.js; restauracion-local.test.js |
| Q-06 | Migración histórica | Pasajeros históricos | Codex | PARCIAL | P2 | 0001 · legacy_id_map; 0020 · numeracion_estudiantil | Sin panel unificado · scripts/previsualizar-historicos.js; import-padron-colegios.js | Pasajeros históricos conciliada con un archivo autorizado, sin duplicados y con registro de diferencias | historical-preview.test.js; restauracion-local.test.js Etapa 16: solicitudes históricas de tutor explícitas ensayadas en otra copia desde panel/API; quedan pendientes, sin responsables, vínculos, verificación ni acceso automáticos. Fechas, procedencia, identidad, contactos y replay cotejados; verificación humana normal habilita recién después invitación/portal ficticios. Dos órdenes de concurrencia con revisión normal probados en PostgreSQL. Falta cotejo y aceptación de los originales. |
| Q-07 | Migración histórica | Precios históricos | Codex | PARCIAL | P2 | 0001 · legacy_id_map; 0020 · numeracion_estudiantil | Sin panel unificado · scripts/previsualizar-historicos.js; import-padron-colegios.js | Precios históricos conciliada con un archivo autorizado, sin duplicados y con registro de diferencias | historical-preview.test.js; restauracion-local.test.js |
| Q-08 | Migración histórica | Cuotas históricas | Codex | PARCIAL | P2 | 0001 · legacy_id_map; 0020 · numeracion_estudiantil | Sin panel unificado · scripts/previsualizar-historicos.js; import-padron-colegios.js | Cuotas históricas conciliada con un archivo autorizado, sin duplicados y con registro de diferencias | historical-preview.test.js; restauracion-local.test.js |
| Q-09 | Migración histórica | Pagos históricos | Codex | PARCIAL | P2 | 0001 · legacy_id_map; 0020 · numeracion_estudiantil | Sin panel unificado · scripts/previsualizar-historicos.js; import-padron-colegios.js | Pagos históricos conciliada con un archivo autorizado, sin duplicados y con registro de diferencias | historical-preview.test.js; restauracion-local.test.js Etapa 16: validador puro de fuente de turno cerrado contrasta arqueo por moneda, desglose por unidad, conversión exacta y correcciones posteriores sin modificar el cierre. Requiere secuencia original explícita para empates, sin inferirla. NO importa el turno ni verifica FK o completitud documental. Falta coordinador completo de varios pasajeros y Turismo, bajas/devoluciones y fuentes aceptadas. Etapa 17: extensión interna inserta sesión cerrada y conversión originales desde el primer cobro; no parchea pagos después. Exige reserva propietaria, fuente/hash exactos, todos los pasajeros bloqueados y snapshot preciso a microsegundos. Replay rechaza movimientos materializados ajenos o alterados y permite hijos declarados pendientes. No hay endpoint de paquete completo: coordinador, acreditaciones y bajas siguen en copia aislada. |
| Q-10 | Migración histórica | Saldos históricos | Codex | PARCIAL | P2 | 0001 · legacy_id_map; 0020 · numeracion_estudiantil | Sin panel unificado · scripts/previsualizar-historicos.js; import-padron-colegios.js | Saldos históricos conciliada con un archivo autorizado, sin duplicados y con registro de diferencias | historical-preview.test.js; restauracion-local.test.js |
| Q-11 | Migración histórica | Validación de registros | Codex | COMPLETA Y VERIFICADA | P2 | 0001 · legacy_id_map; 0020 · numeracion_estudiantil | Sin panel unificado · scripts/previsualizar-historicos.js; import-padron-colegios.js | Comprobar validación de registros con datos ficticios y permisos del flujo | historical-preview.test.js; restauracion-local.test.js |
| Q-12 | Migración histórica | Detección de duplicados | Codex | COMPLETA Y VERIFICADA | P2 | 0001 · legacy_id_map; 0020 · numeracion_estudiantil | Sin panel unificado · scripts/previsualizar-historicos.js; import-padron-colegios.js | Comprobar detección de duplicados con datos ficticios y permisos del flujo | historical-preview.test.js; restauracion-local.test.js |
| Q-13 | Migración histórica | Conciliación | Codex | PARCIAL | P2 | 0001 · legacy_id_map; 0020 · numeracion_estudiantil | Sin panel unificado · scripts/previsualizar-historicos.js; import-padron-colegios.js | Conciliación conciliada con un archivo autorizado, sin duplicados y con registro de diferencias | historical-preview.test.js; restauracion-local.test.js |
| Q-14 | Migración histórica | Registro de errores | Codex | PARCIAL | P2 | 0001 · legacy_id_map; 0020 · numeracion_estudiantil | Configuración → Importaciones, API local y CLI · scripts/helpers/historical-diagnostics.js; scripts/previsualizar-historicos.js | Registro de errores conciliada con un archivo autorizado, sin duplicados y con registro de diferencias | historical-diagnostics.test.js; historical-diagnostics-transport.test.js; diagnosticos-local.e2e.js; historical-preview.test.js; restauracion-local.test.js Diagnóstico JSON por sección, posición original (fila desde 1) y campo permitido para numeraciones, contratos y revisiones. Los errores SQL señalan el registro sin atribuir un campo no demostrado. API, CLI e informe descargado conservan las posiciones sin valores privados; un fallo tardío revierte el lote y mantiene la última copia válida. Pruebas: historical-diagnostics.test.js, historical-diagnostics-transport.test.js, local-identifiers-api.test.js, local-contract-api.test.js, local-revisions-api.test.js, historical-revisions-cli.test.js y diagnosticos-local.e2e.js. La aceptación de originales sigue pendiente. Etapa 16: solicitudes de tutor también conservan sección TUTORES, posición original y campo permitido sin incluir datos familiares. La última copia exitosa permanece descargable tras un rechazo. |
| Q-15 | Migración histórica | Respaldo de información | Codex | PARCIAL | P2 | 0001 · legacy_id_map; 0020 · numeracion_estudiantil | Sin panel unificado · scripts/previsualizar-historicos.js; import-padron-colegios.js | Respaldo de información conciliada con un archivo autorizado, sin duplicados y con registro de diferencias | historical-preview.test.js; restauracion-local.test.js Etapa 17: export/restauración cotejan galería API con medio y relación del mismo paquete. Referencias faltantes o ajenas rechazan sin omitir. Resumen cuenta recursos del sitio, HTTPS y videos no empaquetados, sin exponer URL/path ni descargarlos; formatos v1/v2 y bytes originales conservados. |


### Segunda etapa local paralela

La siguiente etapa parte del commit 799ed76, con una copia por agente.

| Agente | Rama | Superficie reservada |
|---|---|---|
| Administración | agustin/usuarios-local | Metadatos de cuentas existentes, sesión, API de Usuarios y módulo de interfaz |
| Históricos | agustin/importacion-local | CLI local, lectura y cotejo de la plantilla, respaldo resultante y pruebas de archivo |
| Finanzas | agustin/importacion-db-local | scripts/helpers/aplicar-historicos-db.js y sus pruebas de transacción |

La administración conserva las credenciales y los perfiles configurados.
El alcance nuevo permite editar nombre y habilitación de las cuentas que
ya existen. La revocación se verifica al cambiar el metadato. La cuenta
admin conserva acceso.

La importación se aplica exclusivamente a una copia PGlite hacia pasajeros,
contratos y planes existentes. La fuente debe coincidir con el calendario
y los importes configurados. Una transacción por lote, huella de origen,
reintento idempotente y cotejo posterior protegen el resultado. Los datos
insuficientes para reconstruir una revisión anterior se rechazan.

La integración revisa los aportes por archivo. Las ediciones simultáneas
que estén presentes en la rama principal de desarrollo se preservan.


### Tercera etapa local paralela

Base común 52c5f00. Se mantiene una rama y un worktree por agente.

| Agente | Rama | Archivos reservados |
|---|---|---|
| Administración | agustin/perfiles-local | Usuarios, sesión, consumidores de perfiles, migración 0073 y pruebas específicas |
| Finanzas | agustin/historicos-banco-local | Lector y cotejo históricos, aplicador DB y sus pruebas |
| Históricos | agustin/importacion-errores-local | CLI de aplicación y pruebas de informes y archivos |

Se reserva 0073 para un perfil operativo opcional en las cuentas existentes.
El valor ausente conserva la configuración del servidor. La edición será
exclusiva de Administración y revocará sesiones. Los perfiles de Gerencia
y Contabilidad conservan su definición pendiente.

La ampliación bancaria exige cuenta, referencia de extracto y fecha
explícitas en el archivo. La recuperación del JSON de errores conserva la
publicación exclusiva de archivos y el diagnóstico agregado.

La tercera etapa se integró con los informes de error, la conciliación bancaria y la migración local 0073. La evidencia consolidada está en AUDITORIA-INTEGRAL-ESTADO-ACTUAL.md.


### Cuarta etapa local paralela

Base común a1095b0. Cada agente conserva una rama y un worktree aislados.

| Agente | Rama | Archivos reservados |
|---|---|---|
| Administración | agustin/identidades-local | Alta de identidades y credencial de entorno, Usuarios, sesión y migración 0074 |
| Finanzas | agustin/cuentas-bancarias-local | Catálogo bancario, API, módulo de Configuración y migración 0075 |
| Históricos | agustin/importacion-formatos-local | Prueba parametrizada de aplicación integral XLSX, XLS y CSV |

Se reservan 0074 para la provisión de identidades y 0075 para el catálogo
bancario. Los puntos compartidos de server.js y app.js se reúnen en la
integración con revisión de los dos aportes. Las credenciales permanecen
en el entorno del servidor. El catálogo conserva la conciliación textual
existente y sus valores históricos.

### Integración de la segunda etapa

La rama integrada incorporó las correcciones de navegación por perfil y
los créditos de Caja de más de cien movimientos. También incorporó los
diagnósticos y el cotejo de extractos en copias históricas locales. El
cambio de asignación reversible de perfiles usa la migración 0073.
Los ensayos de PostgreSQL temporal y Chrome se registran en la auditoría.
Gerencia y Contabilidad conservan pendientes sus atribuciones reales.

La consulta de GitHub confirmó que el PR #83 sigue abierto en 6d97b2d y
apunta a main. El PR #84 sigue en borrador en db7e98f y apunta a la rama
del #83. Ambas puntas coinciden con las revisadas localmente y no tienen
hilos de revisión en línea. El cotejo de las adaptaciones de ambos PR y
las cinco suites relacionadas con #83 están registrados en la auditoría.

La cuarta etapa integró el alta de identidades (0074), el catálogo bancario (0075) y la prueba integral de los tres formatos históricos. A-05 quedó verificada en local. Las cuentas del dueño, las fuentes originales y la definición de los perfiles adicionales conservan sus pasos de configuración y aceptación.


### Quinta etapa local paralela integrada

Base de código 1064dfb. La documentación consolidada quedó en d823a12.
La demo de entrega usa una copia fija y no recibe cambios en caliente.

| Agente | Rama o alcance | Archivos reservados |
|---|---|---|
| Históricos | agustin/importaciones-panel-local | API y UI de ensayo histórico local, adaptador de copia y pruebas; enlaces mínimos en server.js, app.js y admin-navigation.js |
| Administración | agustin/reenvio-idempotente | Reenvío manual de ficha con intento estable, módulo de correo, migración 0076 y pruebas; endpoint específico y handler de reenvío |
| Finanzas | agustin/liberados-concurrencia | Reproducción de concurrencia de Liberados frente a cobros; lib/student-benefits.js y pruebas específicas |
| Coordinación | agustin/paralelo-etapa2 | Documentación, integración revisada y demo congelada |

Cada aporte se integra después de revisar su diff y sus pruebas. No se
sobrescriben worktrees ajenos ni se modifican main, Hostinger o datos reales.

Criterios de la quinta etapa:

- Importar desde el panel significa ensayar en otra copia, nunca escribir
  en el pool activo. Solo Administración puede usarlo en el servidor local.
  Los fallos y límites no alteran originales ni entregan una copia incompleta.
- Un reintento del mismo reenvío debe conservar su identificador, resultado
  y contenido ante una respuesta perdida. Las pruebas usan correo simulado.
- Una confirmación de Liberados debe corresponder a una lectura financiera
  consistente. Primero se reproduce la concurrencia con PostgreSQL temporal;
  después se corrige si la evidencia lo confirma, sin definir otra regla.
- Los cierres se acreditan con pruebas específicas, regresión consolidada,
  navegación Chrome y actualización de las 251 filas originales.

La quinta etapa reunió importaciones a898b87, reenvío ca5060a, Liberados
75c1df5 y supervisión de mora 3ea21f9. La integración revisó los puntos
compartidos de servidor, rutas y menú. Conserva los cambios de 6c30983
sin alterar su copia de origen. La única migración nueva es 0076 y solo
se ensayó con bases ficticias. La regresión conjunta se registra en la
auditoría vigente antes de congelar una nueva demo.

La regresión consolidada de 89e803d aprobó 439 casos generales, 37 de
PostgreSQL temporal y 29 suites Chrome. Las omisiones del modo general
están cubiertas por PostgreSQL. La demo fija de esta etapa está en
http://localhost:50568/admin/. Se conservan los 251 requisitos y sus
pendientes de reglas y aceptación de fuentes originales.


### Sexta etapa local integrada: revisión de cumplimiento y datos de origen

Base común 8d369e4. La demo fija anterior no se modifica en caliente.

| Agente | Rama | Archivos reservados |
|---|---|---|
| Administración, detalle de eventos | agustin/audit-detail-local | lib/admin-audit.js y pruebas API/Chrome propias |
| Históricos | agustin/historicos-fechas-local | scripts/previsualizar-historicos.js y prueba real CLI de calendarios/TZ |
| Datos de grupos | agustin/revision-grupos-datos | assets/js/modules/groups.js y pruebas de fuente/renderizado |
| Administración, permisos informativos | agustin/permission-matrix-local | Módulo informativo nuevo, hunk de vista perfiles en app.js y pruebas de guardas actuales |
| Coordinación | agustin/paralelo-etapa2 | Documentación, revisión e integración de aportes |

El diagnóstico de grupos se reasignó como corrección acotada de datos de
origen a una copia aislada; no reconstruye el módulo de Franco ni edita su
rama. Los detalles de Auditoría solo usan campos permitidos y tipados. La
matriz informativa no cambia autorizaciones ni sustituye las guardas del
servidor. No se agregan reglas comerciales ni migraciones en esta etapa.

La sexta etapa queda verificada: aplicación b5a81e7, 32 suites Chrome.
La coordinación tomó el arreglo de cierre del clúster en la copia aislada
agustin/postgres-cierre-local (scripts/helpers/postgres-local.js y prueba
propia). El aporte 171ed09 fue revisado y se integró como 79fd809; no se
usó el worktree de diagnóstico de Finanzas, que quedó intacto. Regresión
final: 448 generales y 43 PostgreSQL sin fallos. Las decisiones y fuentes
pendientes conservan los 41 IDs del mapa de prerrequisitos.

La copia de origen reservó 0076 para fechas de bajas. En la integración
se usa 0077 para ese contexto, porque 0076 ya identifica los reenvíos manuales. La migración no reconstruye fechas para liquidaciones anteriores. Verificada únicamente en PostgreSQL temporal.

El cotejo posterior confirmó las mismas puntas de los PR #83 (6d97b2d)
y #84 (db7e98f). La rama integrada adopta la espera del panel nuevo antes
de medir la navegación de Franco. Para las listas de salida usa su propia
huella de identidades y condiciones, que también detecta cambios de
documentación. Se incorporó la comprobación transversal del menú contra
las rutas permitidas de los seis perfiles y se repitieron las suites del
panel y del directorio, incluido el buscador.


### Séptima etapa: integración local de la punta ac09f83

Se integra en agustin/paralelo-etapa2 sin modificar la copia de origen.
La migración de bajas se renumera como 0077 para conservar 0076 de reenvíos.
Se mantiene protectedProjectionTarget y el orden pasajero→contrato, las
fechas civiles del lector, las credenciales fuera de la base y los detalles
seguros de Auditoría. Un solo supervisor de mora informa la ejecución
actual y el último resultado terminado; no se crean dos procesos.

Las revisiones de Administración, Finanzas e Históricos fueron de lectura;
la coordinación resuelve los hunks compartidos y ejecuta las pruebas sobre
la unión. La verificación incluye actualizar una copia desde 0076 hasta
0077 conservando un reenvío existente y una liquidación anterior sin fechas.

La unión se guardó en 0b966f1. Pasaron 453 pruebas generales, 83 de la tanda
PostgreSQL, 32 suites Chrome y cinco suites financieras repetidas con
PostgreSQL. La secuencia local es 0001–0077 sin prefijos repetidos; 0076
sigue siendo reenvíos y 0077 es el snapshot de fechas de baja. La demo fija
está en http://localhost:50409/admin/. No se modificó el origen ac09f83 ni
se publicó ningún cambio.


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


### Novena etapa: alcances independientes de reglas comerciales

Se integra la punta congelada1190160 de la otra copia, solo portabilidad de
pruebas de navegador y su evidencia. Históricos reserva CLI, parser, helper
de aplicación y historical-identity-apply.test.js en su propia worktree; raíz
reserva lib/local-historical-import.js, historical-import.js y tests de API
y navegador. Administración reserva attention.js, el hunk de limpieza de
intentos en app.js y attention-note-retry.e2e.js en worktree aislada.
Finanzas revisa las invariantes sin editar archivos compartidos. Sin nuevas
migraciones ni modificaciones a la copia de Franco o producción.

Q06 avanza con altas explícitas sin numeración únicamente en copia. No se
cierra la fila por faltar numeraciones históricas y correspondencias reales.
El siguiente alcance histórico independiente identificado es Q07: plan
histórico explícito separado, preservando el plan y las cuentas vigentes.


### Décima etapa: plan histórico separado y recuperación de notas

Históricos trabajó Q07 en su worktree desde 0a44f15; raíz integró bd6aa32
como 90d0dd3 y la comprobación de plan inactivo 0761487 como 47c4ba8.
Finanzas revisó invariantes y Administración detectó el reintento con plan
reactivado. Raíz reservó local-historical-import.js, historical-import.js,
sus tests HTTP/Chrome y un caso de cobro posterior en historical-plan-apply.
La interfaz y la evidencia de cobro se guardaron en 23f985b.

Administración reserva attention.js y attention-note-retry.e2e.js en
agustin/note-storage-local para UUID canónico, actor conservado en todos los
remontajes y bloqueo de POST si no puede conservar el intento recuperable.
No se modifican el backend ni los archivos de importación en esa worktree.
No se agregaron migraciones ni se tocó producción. Los 251 requisitos y sus
41 pendientes se conservan; Q07 no se cierra por una sola versión explícita.


### Undécima etapa: copias con documentos y base para revisiones históricas

Históricos creó local-bundle y local-schema en ramas aisladas; raíz integró
8a5447f como 5246715 y d984f6d como 8cbb65d. Administración revisó alcance y
pidió rechazar firmas externas sin omitirlas. La firma inline viaja en DB;
los documentos modernos y el catálogo viajan como objetos con manifiesto.
Raíz reservó server.js, local-historical-import.js, historical-import.js,
dev-local.js y las pruebas nuevas de API/runtime y navegador. La unión está
en 63d79cd, sin cambiar las copias de origen.

Finanzas creó historical-revisions y su prueba; raíz integró 7be1368 como
68d0f3a. Administración detectó tipos permisivos, ausencia de condiciones en
el manifiesto y competencia entre pasajeros por lote;208e9cf se integró como
389fc6c. Se verificó bloqueo advisory transaccional antes del pasajero con
PostgreSQL temporal. El helper mantiene BEGIN/COMMIT a cargo del integrador.

Finanzas preparó la CLI JSON en 9bfc711, integrada como 8936e7b. Solo agrega
exportaciones de las utilidades de archivos de la CLI anterior para reutilizarlas.
Su proceso real se probó con fuente completa, DB y paquete con PDF. No hay migraciones nuevas,
producción, correos ni recargos activados. Las 251 filas mantienen sus estados.

Administración detectó descarga después de logout y un paquete válido con
nombre distinto rechazado por la selección de formato del panel. Raíz
reprodujo la descarga tardía (un evento frente a cero esperado), agregó
verificación de montaje activo y detección de paquete por contenido. Las
dos suites afectadas pasaron; ajustes guardados en a4da788. Históricos
continúa en otra rama con el importador contractual tipado y su circuito
completo de firma y adhesión; todavía no está integrado.


### Duodécima etapa y siguiente adaptación aislada

Raíz integró contratos ddafaf6 como6817a1c; API de revisiones3a9fc04,
fixture65aa756 comoc967e27 y testAPIe70c988. Administración aportó UI265365f
comod5b386f. Finanzas corrigió UUID883c9f6 comocd69e0b yQ078eb593f como886c833.
Fixturecontractualfdfe120→9192209; raízAPI8836165; HistóricoPG0079967→62c0117;
AdministraciónUI628d474→8e5c4e1. No hay archivos compartidos editados en paralelo.
La demo65445 está congelada, sin modificar demos anteriores.

Fuente posterior consultada83acc17:49 commits desde 1190160,40 archivos y docs
DECISIONES-PENDIENTES sin commit conservado. No se copian archivos enteros ni
docs de estado ni numeración de migraciones. Próximas ramas parten8e5c4e1:
Finanzas reserva student-accounts/group-contract/accounts y endpoints
financieros; Administración attention,format-money,booklet/receipt y pruebas;
Históricos academic y su UI/pruebas, más delta del lector histórico. Raíz
coordina docs, app.js y ensamblaje. Los endpoints académicos se entregan como
commit separado; cambios de cada agente se revisan antes de integrarse.
Sin producción, secretos, nuevas dependencias, correos ni activación de recargos.


### Decimotercera etapa: deltas posteriores de la fuente

Finanzas03994a9/0995723→3364132/ff70d5f: simulación grupal, precarga y pruebas;
Administración2f79b22→53ec62b: Atención, precisión y sesiones conservando notas.
Raíz enlazó app/reglas, group-contract/formatMoney e instrumentación20+3 en
 dbbff4f; Financeaff84c6→012b186: accesibilidadCaja. Históricosabb1ae3/3666245/
4c555a5→a1021cd/f5d9d98/0d8eaf3: Operaciones/endpoint/lector, con archivos
reservados y dependencias explícitas. Administraciónd8c6d87/de8e398/33965b6→
b5805a6/0076a24/b69288d: cuatro suites sin cambiar el helper del grupo.
Raíz agregó auditoría tipada21727a2 y guarda documental472dfef.
Finanzascda46f3/d399de4→3567da3/5752212: inventario40 archivos. Históricos
9cf6bd5→ded3680: inventarioSQL0052–0077 y testrestauración, sinCI ni migraciones.
La demo 472dfef se conserva congelada; los últimos cambios solo son pruebas/docs.
Cada fuente/worktree anterior permanece intacta. Sin push ni merge a main,
secretos, producción o recargos activados. Mantener251 filas y los41 pendientes.


### Decimocuarta etapa: numeración, acreditación y firmas externas

Históricos reserva solo helper/tests/fixture nuevos de numeraciones en
agustin/identificadores-local. Root integra 251ebd4/302fd73/bc60950, con prueba
PG del orden de locks frente a assign y review normales. Finanzas reserva
historical-revisions.js y su test en agustin/revisiones-acreditacion-local;
6a99e1c integrado 53e6e45. Root reserva local-historical-import, endpoints
importaciones de server, UI histórica/auditoría y pruebasAPI/Chrome nuevas.
La conexión completa queda en ca509bd.

Administración trabaja bundle/storage y reader local por servidor en
agustin/firmas-locales: ade11ac/6a00d95/5f4ce5c integrados 80cf3eb/746f21a/e8f45e0.
Server se integra por hunk separado, sin reemplazo del endpoint numérico.
Crossreview de Históricos encuentra bucket omitido:36b1cbd→ec3133c y
runtime a9b1741→616760c, con db metadata opt-in sin alterar DTO/versiones.
Root 1ff3cd4 aclara alcance documental en la UI. Ningún agente escribe la
rama del otro; fuentes y demos previas quedan intactas. Sin producción,
main, nuevas migraciones, correos, recargos ni datos reales.

## Etapa 15 y tareas siguientes aisladas — 04/12

Diagnósticos integrados en desarrollo hasta 8a3a1fd: común 10a2471→2a89c4a,
numeraciones 9c3127c→a23aa54, revisiones 6e6df33→cdf935e,
contratos e186d59→b94152e; correcciones de posición y async
cf6e7d6/f3ff69d/4c32b12→ca38417/825eefb/c7993c1. API, CLI y panel
consolidados por integración en 8a3a1fd. La matriz conserva sus 251 filas.

| Agente | Copia aislada | Reserva actual |
|---|---|---|
| Administración | /private/tmp/eaa-config-sesion-local | admin-audit.js, historical-import.js y prueba nueva config-session-recovery; base 8a3a1fd. Integración no edita esos módulos durante el tramo |
| Históricos | /private/tmp/eaa-tutores-historicos-local | nuevos historical-tutors.js y pruebas; solo solicitudes pendientes, sin vínculos ni acceso automáticos |
| Finanzas | /private/tmp/eaa-caja-historica-local | validador puro historical-cash-session.js y pruebas; no importador ni escritura |
| Integración | /private/tmp/eaa-paralelo-etapa2 | transporte, CLI, pruebas cruzadas, whitelist de diagnóstico y documentación; revisa antes de incorporar |

No se reemplaza ninguna copia de Franco, fuente o demo anterior. Sin main,
push, producción, datos reales ni reglas comerciales inventadas. La etapa 15 cerró con 571 pruebas aprobadas, 13 condicionales y Chrome 39/39.
La etapa siguiente permanece aislada hasta revisar e integrar cada diff.

## Cierre etapa 16 y reservas siguientes

Demo congelada 8d4c173 http://localhost:49860/admin/. 592 pruebas aprobadas,
16 condicionales y Chrome 41/41. Se conserva íntegra la fuente 83acc17.
Los deltas incorporados están detallados en PROGRESO-CODEX.md.

Administración continúa en copia aislada con reproducción de sesión en
Cuentas financieras y Sucursales; no editará otros módulos sin comunicar
un fallo. Finanzas reserva su copia para el contexto explícito de Caja en
el helper de revisiones y pruebas específicas; el coordinador completo
sigue pendiente y no hay endpoint nuevo de turno. Históricos trabaja en
/private/tmp/eaa-bundle-catalogo-local: helper local-bundle y pruebas
específicas de referencias de catálogo, sin servidor/frontend ni descarga
de recursos externos. Integración no edita esas superficies mientras dure
la reserva y revisará cada commit antes de incorporarlo. Nada de ese tramo
posterior se cuenta como incluido o verificado en la demo de etapa 16.

## Etapa 17 — integración y revisión en curso

Integrados por deltas: bundle 466dd36 / 1719c59 → 67ce9a5 / 8d4efb4;
sesión 51938a4 / e214878 → e46727d / 9ee645f; contexto 958378c / a90b824 →
0acb811 / 34f4ebf; contaminación 40178b6 / e286bb4 → d44a091 / 1aac42e.
La revisión cruzada descubrió y corrigió clasificación ASSETS y precisión
de +1 microsegundo, además del replay con movimientos ajenos.

General integrada: 623 casos, 606 aprobados, 17 condicionales;
/private/tmp/eaa-etapa17-check.log. Chrome Bancos/directorios/bundle 4/4.
La nueva suite Usuarios/diagnóstico tiene un error de manejo de rutas de
Playwright en integración (Route is already handled), aún bajo diagnóstico;
no se declara verde esa suite. Las regresiones Usuarios 5/5 y Perfiles 4/4
pasan. Históricos conserva solo su test de contaminación independiente;
Finanzas continúa coordinador completo en su copia, fuera de la integración.
Administración reserva solo la prueba de Usuarios para investigar, sin
cambiar producto salvo fallo demostrado. Root mantiene documentación y
revisión; demo 16 congelada sin modificaciones.

Continuidad después de ecdb582, en copias aisladas: Históricos reserva el
aplicador de históricos y previsualizador, más tests específicos, para
nacimiento explícito y claves por tipo documental. Primero entrega DOB
opcional en un commit revisable. Administración investiga el saldo as-of
con nuevos helpers, sin editar el previsualizador reservado por Históricos
ni el servicio financiero. Finanzas mantiene el coordinador completo y sus
utilidades de contexto/bajas. No se incorporan esas ampliaciones antes de
verificar cada diff y cruzar la evidencia.

La suite Usuarios/diagnóstico ya pasó en integración dentro de la tanda
Chrome en curso. Causa del error anterior: Playwright 1.66 alpha retiraba
interceptores times:1 mientras otra ruta seguía retenida; el test ahora
conserva sus handlers hasta terminar y los retira explícitamente, sin
cambiar producto ni tolerar errores. La regresión completa sigue en curso.

Cierre etapa 17: general 606 aprobadas/17 condicionales y Chrome 43/43,
código ecdb582 / demo 57459. La prueba pendiente quedó resuelta sin cambio
de producto. Auditoría y límites en PROGRESO-CODEX.md. Las reservas de
identidad, as-of y coordinador continúan aisladas; no se mezclan en la demo.


## Reservas vigentes después de la etapa 18

Integración local: 9a1a4b0, rama agustin/paralelo-etapa2. Demo congelada
61423; general 654 aprobadas/18 condicionales y Chrome 44/44. Tres agentes
continúan en nuevas copias; ningún cambio se incorpora sin revisión y pruebas.

| Responsable | Copia/rama aislada | Reserva |
|---|---|---|
| Administración | agustin/estado-grupal-panel-local | lib/local-historical-import.js; server.js solo ruta/listas de importación local; assets/js/modules/historical-import.js; nuevas pruebas API/Chrome y fixture grupal |
| Finanzas | agustin/identidad-historica-v2-local | historical-identity.js puro, historical-revisions, historical-cash-session/context/package-source/package y nuevas pruebas de identidad; conservar formato1/hash/replay |
| Históricos | Nueva copia desde 9a1a4b0 y core de identidad coordinado | 0078 reservada para identidad documental en fichas_tutor; ficha-validation solo fichaTutor; lib/db.js solo insert/list/saveFichasTutorAdmin; historical-identifiers/tutors y nuevas pruebas |
| Raíz | agustin/paralelo-etapa2 | Revisión, integración, auditoría y demos congeladas; no editar archivos reservados mientras el agente trabaje |

**0078 fue integrada solo en la etapa 19 en pruebas**, con preflight de
identidades heredadas y sin aplicación remota. El esquema de la demo
congelada 18 continúa hasta 0077. La revisión de tutores reprodujo que comparar
solo número permite asociar otro tipo documental con el mismo número;
el agente corrige y verifica en copia ficticia, sin datos reales. Los cambios
V2 deben conservar fuentes, huellas, IDs y replay V1 sin reescribirlos.
No hay push, main, despliegue ni conexión a la base oficial en este alcance.


## Cierre de la etapa 19 — 05/12

Los deltas de las tres copias se revisaron e integraron. General final: 720 casos,
702 aprobados, 18 condicionales y cero fallos; Chrome 49/49. Demo 00753fa en
53135, con esquema 0078 únicamente local. Fuente 83acc17 y sus cambios sin confirmar
preservados. No hay archivo de producto reservado para una edición inconclusa.
Se conservan los responsables por requisito de la matriz original.

La revisión cruzada comprobó fuente y replay V1/V2, UUID sin legacy, historial y
contador, alta temporal sin recarga, tutores e invitación/portal reales con datos
ficticios. No se simularon reglas del dueño ni aceptación de originales. Los
41 pendientes requieren definiciones/fuentes/autorización externa antes del
trabajo que dependa de ellas. Ninguna migración remota, main, push o despliegue.


## Usuarios nominales — reserva del 08/12/2026

Codex trabaja en `agustin/usuarios-nominales` desde `origin/main` d32c9ac1.
Reserva 0079 para administradores nominales y el perfil combinado Atención/Turismo
confirmado por el dueño; 0080 para la referencia de vendedor a admin_usuarios.
0081 (permisos/Caja) y 0082 (fecha de cobro) siguen reservadas para Franco.
Se editarán admin-users, Comercial, filtros de Atención y sus interfaces/pruebas.
En server.js: configuración de cuentas, permisos del perfil combinado y retiro
seguro de admin; se conservan el handler, login, bloqueo y staticFile de Franco.
El menú/app.js solo se ajustan para ese perfil y la carga del catálogo.
No se edita lib/db.js, pruebas históricas ni Caja de Hugo.
Decisión confirmada: Mano=Manito, Denise=Sergio Denis; Maca/Maira Atención,
Juliana/Sergio Atención y Turismo. Admin será reemplazada, sin borrarla ni
deshabilitarla hasta comprobar otro administrador nominal habilitado.
Solo código y pruebas ficticias locales; sin Supabase, Hostinger ni main.

Revisión de integración con main f026e416: la única modificación adicional a
pruebas de restauración es usar la versión persistida de agente2 en
restauracion-local.test.js, ya que 0080 materializa las cuentas heredadas.
No se elimina ni se relaja el control de versiones ni se editan las dos
pruebas históricas reservadas para Franco.

Integración adicional de main ba0eac32 (PR #100, PDF de ficha de Franco).
Se conserva íntegro su cambio de PDF y sus pruebas. Se usan sus versiones
de entrada HTML; no se mantienen cambios propios sobre esos once archivos.
El servidor revalida app.js con ETag/no-cache y los módulos nominales tienen
su propia versión. Así no se bloquean próximos PR por sellos de recursos.

## Estado al 09/12/2026

- Las ramas de Agustín `usuarios-nominales` (#108) y `rendimiento-carga-panel` (#93) se continuaron en `main` con sus commits intactos (#118 y #123).
- Migraciones: 0079 y 0080 (usuarios nominales), 0081 (permisos y Caja) y 0082 (regla de fecha de cobro) están en `main`. Las cuatro están aplicadas en la base oficial desde el 09/12/2026. 0083 (registro de contratos) también está aplicada. La siguiente libre es 0084.
- La base de trabajo pasó a `main`. Ver `AGENTS.md`.

