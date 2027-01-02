# Traspaso del proyecto – El Ángel Azul (24/11/2026)

Escrito para el programador que sigue el trabajo (con Codex, Claude Code u otro agente). Primero `AGENTS.md` (reglas, checklist de sesión y qué puede hacer un agente). Después leé este archivo entero, `docs/ARQUITECTURA.md`, y seguí desde el primer paso pendiente de la sección 5.

## En curso
Una fila por persona o agente. Cada uno edita solo su fila al empezar y al cerrar la sesión.

| Quién | Rama | Paso | Archivos que toca | Actualizado |
|---|---|---|---|---|
| Claude Code (baja automática) | `fran/baja-automatica` | Baja automática por mora, apagada de fábrica, con feriados, pausas, freno y tarea diaria; una sola fecha para recargo, suspensión, lista y baja, y liberados sin los atrasos ocurridos durante una baja. PR en borrador hacia `main`; incluye los PR 148 y 152 y se mergea después de ellos. La 0094 se aplica después de la 0093 y antes del código, con OK del dueño | Migración 0094, `lib/automatic-withdrawals.js`, `lib/student-planned-withdrawals.js`, `lib/installment-surcharge.js`, `lib/student-withdrawals.js`, `lib/student-accounts.js`, `lib/student-benefits.js`, `lib/attention.js`, `lib/admin-access.js`, `server.js` (cuatro rutas), `assets/js/modules/attention.js`, tests y docs | 01/01 |
| Claude Code (bajas previstas) | `fran/bajas-previstas` | Lista de solo lectura en Seguimiento de mora: a quién le correspondería la baja si la misma cuota sigue impaga. PR 148 en borrador hacia `main`; incluye el PR 150 y se mergea último. Sin migración. No da bajas | `lib/student-planned-withdrawals.js`, `lib/attention.js`, `server.js` (una ruta), `assets/js/modules/attention.js`, tests y docs | 26/12 |
| Claude Code (contratos, volver de una baja) | `fran/ronda2-volver` | Quien se dio de baja vuelve desde Reincorporación al precio vigente menos lo pagado: PR 151 en borrador hacia `main`; incluye el PR 147 y se mergea después de él. Falta: OK del dueño y aplicar la 0091, después de la 0090, antes de publicar. Ajuste al unirlo con Bajas previstas: `docs/PROGRESO-CLAUDE.md` | Migración 0091, `lib/student-reincorporation.js`, `lib/student-accounts.js`, `lib/student-withdrawals.js`, `lib/student-benefits.js`, `lib/attention.js`, `lib/payments-ledger.js`, `lib/passenger-portal.js`, `lib/admin-audit.js`, `lib/db.js`, `assets/js/modules/attention.js`, `accounts.js`, `portal-private.js`, tests y docs | 27/12 |
| Claude Code (contratos, ronda 2) | `fran/ronda2-bajas` | Baja con cuotas vencidas y cancelación de una baja autorizada: PR 147 en borrador hacia `main`; incluye los PR 144, 146 y 149 y se mergea después de ellos. Falta: OK del dueño y aplicar la 0090, después de la 0089, antes de publicar. Volver después de una baja está en `fran/ronda2-volver` | Migración 0090, `lib/student-withdrawals.js`, `lib/student-accounts.js`, `lib/attention.js`, `lib/admin-audit.js`, `lib/passenger-portal.js`, `server.js`, `assets/js/modules/attention.js`, `accounts.js`, `portal-private.js`, `student-dashboard.js`, tests y docs | 27/12 |
| Claude Code (integración ronda 1) | `fran/integracion-ronda1` | Reintegra las 4 ramas de Ronda 1 (#143 permisos, #140 plata, #141 pantallas, #142 contratos) y la reapertura de Caja (#145). La migración 0088 va antes que el código. Conflictos resueltos, arreglos de pruebas y Agencia sin la columna Pago. PR 144 en borrador: el dueño autorizó publicarlo junto con la 0088. Afuera: `0087` opcionales cobro | Integración de las 4 ramas, `?v=20261223-ronda1-integrada`, tests y docs | 23/12 |
| Claude Code (cuentas) | `fran/cuentas-simples` | Pantalla «Cuentas y perfiles» más simple y la cuenta `admin` con todo lo de Total. PR 152 en borrador hacia `main`; incluye el PR 148 y se mergea después de él. Sin migraciones propias. Detalle en `docs/PROGRESO-CLAUDE.md` | `lib/admin-access.js`, `lib/admin-users.js`, `assets/js/modules/admin-users.js`, `assets/js/modules/responsive-tables.js`, `assets/js/app.js`, `assets/css/admin-workspace.css`, versiones `?v=` en los HTML | 01/01 |
| Claude Code (permisos) | `fran/ronda1-permisos` | Ronda 1 de arreglos de permisos: Atención de consulta, Agencia sin cobros, actividad legible, perfiles vigentes al crear cuentas. PR en borrador, sin migraciones | `server.js`, `lib/admin-access.js`, `lib/admin-audit.js`, `lib/admin-users.js`, `lib/student-commercial.js`, `assets/js/app.js`, `assets/js/modules/attention.js`, `assets/js/modules/medical-record.js`, `assets/js/modules/admin-*.js`, tests y docs | 23/12 |
| Claude Code (Caja, ronda 1) | `fran/ronda1-plata` | Arreglos chicos de Caja, Pagos y Transferencias, sin migraciones: PR en borrador. Detalle en `docs/PROGRESO-CLAUDE.md` | `lib/payments-ledger.js`, `lib/cash-register.js`, `lib/student-accounts.js`, `assets/js/app.js` y módulos de Caja y Pagos | 23/12 |
| Claude Code (Caja, ronda 2) | `fran/ronda2-reapertura` | Reapertura de la caja cerrada por error: unida a `fran/integracion-ronda1` (PR 144). La migración 0088 se aplica antes de publicar, con OK del dueño | `supabase/migrations/0088_reapertura_caja.sql`, `lib/cash-register.js`, `lib/admin-access.js`, `lib/admin-audit.js`, `server.js` (una ruta), módulos de Caja, tests y docs | 23/12 |
| Claude Code (recargo, ronda 2) | `fran/ronda2-recargo` | Recargo por pago fuera de término, cobrado con la cuota y separado de la deuda del viaje: PR 149 en borrador hacia `main`; incluye los PR 144 y 146 y se mergea después de ellos. La 0089 se aplica antes de publicar, con OK del dueño. Para después, sin frenar: familias con fecha acordada el 20 o el 25 | `supabase/migrations/0089_recargo_cuotas.sql`, `lib/installment-surcharge.js`, cuentas, cobros, Caja, Atención y portal, `server.js` (una ruta y un campo), tests y docs | 25/12 |
| Claude Code (suspensión, ronda 2) | `fran/ronda2-suspension-16` | Suspensión desde el 16 del mes de la cuota, en lugar de diez días hábiles: PR 150 en borrador hacia `main`; incluye los PR 149 y 151 y se mergea después de ellos. La 0093 se aplica después de la 0091, el mismo día que se publica y antes del código, con OK del dueño | `supabase/migrations/0093_suspension_desde_el_16.sql`, `lib/student-delinquency.js`, `lib/installment-surcharge.js`, `lib/attention.js`, `server.js` (quita una ruta), cuentas, Atención, Caja y portal, tests y docs | 26/12 |
| Claude Code (contratos, ronda 1) | `fran/ronda1-contratos` | Arreglos chicos de Contratos, Inscripciones y Atención: PR en borrador hacia `main`, sin migraciones. Sigue: OK del dueño para mergear y para corregir los viajes anteriores que quedaron en borrador | `lib/db.js`, `lib/attention.js`, `lib/search-fold.js`, `lib/student-refinancing.js`, `lib/student-reincorporation.js`, `lib/student-withdrawals.js`, `assets/js/app.js`, `assets/js/modules/attention.js` | 23/12 |
| Claude Code (reincorporación) | `fran/reincorporacion` | Reincorporación al precio vigente: PR 139 hacia `main`; 0085 aplicada en la base oficial | `lib/student-reincorporation.js`, migración 0085, `server.js`, `lib/student-accounts.js`, `assets/js/modules/attention.js`, tests y docs | 16/12 |
| Claude Code (pantallas) | `fran/ronda1-pantallas` | Ronda 1 de arreglos, parte pantallas: PR en borrador hacia `main`, sin migraciones. Detalle en `docs/PROGRESO-CLAUDE.md` | `assets/js/app.js`, `assets/js/modules/admin-navigation.js`, `admin-search.js`, `persistence.js`, `lib/db.js` (un mensaje), HTML (versiones), `scripts/e2e/pantallas.e2e.js` | 23/12 |
| Agustín (Codex, usuarios nominales) | `agustin/usuarios-nominales` | Reemplazo de cuentas compartidas, solo desarrollo | 0079/0080 reservadas, 0081/0082 intactas; administradores nominales, Atención y Turismo para Juliana/Sergio, baja segura de admin y agentes sin borrar historial. Sin Supabase, Hostinger ni main. Main ba0eac32 conservado. Check 717 aprobados/18 condicionales, Chrome 7/7 suites y PostgreSQL temporal 8/8. Evidencia y pasos de corte en README y PROGRESO-CODEX | 08/12 |
| Agustín (Codex, coordinación paralela) | `agustin/pr87-espera-reactivacion` | Cierre de la espera de Usuarios en CI | PR #87 integrado y publicado en main `2e27c6d`; SQL 0052–0078 aplicado con autorización y cotejado. Se revisaron 67 rutas del dominio en lectura, sin registrar movimientos. La única falla de la repetición E2E fue la espera de reactivación en Usuarios: la corrección de cuatro líneas pasó sus cinco casos con PostgreSQL temporal. La matriz conserva 251 requisitos y sus 41 pendientes; recargos sin activar. Esta rama no cambia código de aplicación ni migraciones | 05/12 |
| Fran (Claude Code) | `fran/harness` | Harness: guardas, `AGENTS.md`, docs | `AGENTS.md`, `CLAUDE.md`, `package.json`, `scripts/guardas.test.js`, `scripts/helpers/sin-secretos.js`, docs | 25/11 |
| Fran (Claude Code) | `fran/inicio-aldena` | Paso 8: rediseño del inicio inspirado en la web de referencia (Agustín dio su OK sobre el PR #8) | `index.html`, `assets/css/home.css`, `assets/css/public-experience.css`, `assets/js/modules/home-motion.js`, `renderHome` en `assets/js/app.js` | 27/11 |
| Agustín (Codex) | `agustin/atencion-interfaz` | Atención y Administración Estudiantil, alcance aprobado | Servidor en PR #79; interfaz y acceso local en PR #80, validación 296/296. Atención renumerada a 0019; 0018 reservada para ficha médica de Fran (PR #81). Archivos: app.js, módulo attention.js, attention.css, dev-local.js y test de límite de cuotas. Sin rediseño público, Caja ni base oficial | 02/12 |
| Fran (Claude Code) | `fran/admin-simplificar` y `fran/ficha-medica` | Admin más simple (PR #77, sin mergear) y, encima, ficha médica del pasajero con tablas en tarjetas sin scroll lateral (PR #81, apunta a la rama del #77). Pendiente: mergear #77 y después #81; aplicar la migración `0018_ficha_medica.sql` en Supabase; revisar los textos legales del consentimiento; aviso por correo a la familia (hoy el aviso es un banner en Mi viaje y un mensaje de WhatsApp listo en el panel; el correo espera a Resend); textos internos («PAX», «Hugo»); doble selector de pasajero en Pagos; el PR #78 puede solaparse con el panel lateral del #77 | `assets/js/app.js`, `assets/css/admin-workspace.css`, `assets/css/medical-record.css`, `assets/css/tablas-responsivas.css`, `assets/js/modules/medical-record.js`, `assets/js/modules/medical-validation.js`, `assets/js/modules/responsive-tables.js`, `lib/medical-record.js`, `lib/medical-pdf.js`, `server.js`, `supabase/migrations/0018_ficha_medica.sql`, los `index.html` de `admin/`, `scripts/e2e/` | 02/12 |
| Agustín (Codex) | `agustin/correo-automatico` | Activación segura del correo de fichas | lib/email.js, PDF estable para reintentos, consulta de recuperación, pruebas y docs. Sin activar claves ni enviar correos todavía | 28/11 |
| Agustín (Codex) | `agustin/nucleo-estudiantil` | Cuenta grupal, segundo vencimiento, chequera y proyección en Mi viaje | [Seguimiento estudiantil](PROGRESO.md) | 02/12 |
| Claude Code (Contratos) | `fran/contratos-registro-api` y dos ramas encima (panel e importador) | Registro maestro de contratos y precios por fecha: API, panel e importador en simulación. Detalle en `docs/PROGRESO-CLAUDE.md`. PR 131, 132 y 133 hacia `main`; 0083 ya aplicada en la base oficial | Migración 0083, `lib/contract-registry.js`, `server.js` (rutas de Atención, zona de Codex), `lib/admin-audit.js` | 10/12 |
| Claude Code | `fran/menu-simple` | Perfiles Total, Caja y Administración (rediseño del 15/12): PR 137 en borrador, sin mergear ni aplicar 0084. Ver «Perfiles de puesto» abajo antes de mergear | `server.js`, `lib/admin-access.js`, `lib/admin-users.js`, `lib/admin-audit.js`, `supabase/migrations/0084_perfiles_de_puesto.sql` (reservada, sin aplicar), `docs/COTEJO-ESQUEMA-0052-0077.sql`, `assets/`, `scripts/` | 14/12 |
| Claude Code (Opcionales, cobro) | `fran/opcionales-cobro` | Cobro y financiación de opcionales con saldo propio (PR en borrador). Ya incluye la ronda 1 con la reapertura de caja. Orden, con OK del dueño: 0088, PR 144, 0087 y PR 146. Detalle en `docs/PROGRESO-CLAUDE.md` | Migración 0087, `lib/contract-extras-account.js`, `assets/js/modules/passenger-extras.js`; mínimos en `server.js`, `lib/payments-ledger.js`, `lib/student-accounts.js`, `assets/js/modules/student-cash.js` y `attention.js` | 23/12 |
| Claude Code (Opcionales) | `fran/opcionales-registro` | Opcionales por pasajero, etapa A (PR 135 en borrador): registro dentro de Contratos → cuenta grupal → Opcionales, sin cobros. Perfiles: Total, Caja y Administración cargan precios y contratan; Administración no ve sumas de plata; Atención solo lee. Detalle en `docs/PROGRESO-CLAUDE.md` | Migración 0086 (sin aplicar), `lib/contract-extras.js`, bloque de opcionales en `handleAttention` de `server.js`, `assets/js/modules/contract-extras.js`, `attention.js` | 17/12 |

## Perfiles de puesto — rediseño del 15/12/2026 (leer antes de mergear)

Rama `fran/menu-simple`, PR en borrador. El dueño cambió el diseño: tres
perfiles (Total, Caja y Administración; nombres provisorios) que reemplazan a
Oficina, Administración y Supervisión. Regla: solo se restringe la plata.
Toca zona compartida:

- `server.js`: después de las listas por rol, `adminAccess.access(...)` puede
  atender un pedido con otro rol (`req.actingRole`). `currentAdminSession`
  devuelve entonces `role` traducido y `perfil` real. Una guarda nueva que
  mire `session.role` vale también para estos perfiles; si tiene que
  excluirlos, mirá `session.perfil`. Total y Caja llegan como `admin`:
  una ruta nueva les queda abierta salvo que figure en las listas de
  `lib/admin-access.js`. Administración llega como `atencion`, `agencia` o
  `admin` según la ruta, y las rutas de plata están en la lista negra de ese
  archivo.
- `canAdminister(session)` (en `server.js`) deja a Administración hacer el
  trámite que antes era solo del Administrador.
- Un solo permiso: ¿Administración registra cobros? No: solo Caja (confirmado
  por el dueño el 15/12). Sigue apagado; `EAA_ADMINISTRACION_COBRA=1` lo habilitaría.
- Administración decide liberados, bajas, refinanciaciones y observaciones de
  mora (`canAdminister`); no ve totales de plata por contrato
  (`withoutTotals` en `server.js`). Total puede gestionar cuentas de usuario
  (`requireAdmin` en `lib/admin-users.js`).
- `/api/admin/me` agrega `registraCobros`.
- Administración ve la cuenta de un pasajero (`#/admin/caja?id=`) sin turno ni
  cobro: `student-cash.js` suma la opción `canCollect`.
- Ficha médica: Administración la carga y corrige (decisión del dueño,
  23/12/2026). `attention.js` usa `verFichaMedica`.
- Registro de contratos: el `GET` devuelve `puedeEditar` según el perfil y
  `puedeEditarPrecios` solo para roles de administrador (Caja y Total
  incluidos).
- Cuenta comercial: los tres perfiles entran en la lista de vendedores.
- `lib/admin-audit.js`: filtro `usuario`.
- Migración 0084 (reescrita, sin aplicar en ninguna base): amplía dos
  restricciones de `admin_usuarios` con `total`, `tesoreria` y
  `administracion`; no toca cuentas. Las firmas de esas restricciones en
  `docs/COTEJO-ESQUEMA-0052-0077.sql` se actualizaron.
- Reincorporación (PR 139, 0085 aplicada el 16/12): `canRecord`
  acepta a Total, Caja y Administración (15/12). Usa el número 0085, así que
  opcionales pasa a 0086.

Orden para publicar (cada paso de base o de `main` necesita OK del dueño). La
0083 del registro de contratos ya está en `main` y aplicada.

1. Avisar a quien usa Codex de los cambios de arriba.
2. Aplicar la 0084 de perfiles en Supabase.
3. Sacar el borrador y mergear el PR (Hostinger publica `main` solo).
4. Crear los usuarios en Configuración → Usuarios, con su clave cargada como
   variable en Hostinger.

Los perfiles no esperan a opcionales (decisión del dueño, 14/12/2026).

Detalle de permisos en `docs/ESTRUCTURA-PANEL.md`.

## Estado actual de la propuesta — 28/11/2026

Implementación integrada en `agustin/ecosistema-integracion`, basada en main `893217d` y en las ramas de revisión #39–#62. No está mergeada ni publicada. El inicio de auditoría de abajo es histórico: el estado actual y los límites se resumen en la matriz final de `docs/ECOSISTEMA-ANGEL-AZUL.md`.

Para recorrer todo: `PORT=3059 npm run dev -- --libre`, abrir `http://localhost:3059/admin/#/admin`. Este acceso libre solo existe en el servidor local enlazado a 127.0.0.1; la autenticación normal de producción se conserva. Hay 3 colegios, promoción/salida Bariloche 2027, un PAX con cuenta ficticia de 12 cuotas de $100, un requisito y un aviso de prueba, y un paquete turístico ficticio. Archivos en dos almacenes efímeros separados; todo desaparece al reiniciar. No usa servicios reales ni variables de claves exportadas.

Para probar Mi viaje, abrir el perfil del PAX y generar su enlace individual con destinatario ficticio verificado. Usar ese enlace en otra pestaña; no autentica por DNI. Para probar una adhesión nueva, copiar el enlace del contrato LOCAL-001; usar otro documento ficticio para no duplicar el PAX existente. Pagos se puede registrar/anular libremente en esta base local.

Antes de publicar: autorización para merge y migraciones 0009–0017; revisión de vínculos heredados/índices únicos/restricciones NOT VALID; CA TLS y conectividad, buckets privados y políticas de acceso, consentimiento/retención y requisitos de la empresa. No aplicar todas las migraciones automáticamente sin esa revisión. Correo/Resend, extracción de PDF y pasarela online no se implementaron como servicios activos. La confirmación de cuenta es administrativa y no reemplaza aceptación financiera de la familia.

## Ecosistema integral — nuevo encargo del 27/11/2026

- Auditoría, investigación con fuentes primarias, arquitectura, datos confirmados/propuestos y criterios de aceptación en `docs/ECOSISTEMA-ANGEL-AZUL.md`. No equivale a afirmar que el alcance integral esté terminado.
- Primer servidor: catálogo público separado (`/api/public/paquetes` y detalle por slug). La ruta pública heredada de TURISMO también filtra borradores, inactivos y salidas vencidas en servidor y no devuelve el DTO administrativo ni versiones. Publicar valida contenido, importes, fechas y multimedia; duplicar requiere sesión/origen/versión y genera borrador auditado.
- Prueba HTTP con PGlite: crear borrador, publicar desde admin y leer desde cliente anónimo, cambiar precio/contenido, filtros, rechazos, duplicación, despublicación y vencimiento. Sin Supabase, correos ni cambios en main/hosting.

- Interfaz del catálogo sobre el servidor anterior: acciones explícitas Guardar/Publicar/Despublicar/Duplicar, API pública sin caché heredada de previsualización, filtros de destino/fecha y orden de importes agrupado por moneda (sin conversión inventada). Los campos de fechas e importes ahora coinciden con la validación del servidor.
- Fotografías e itinerarios conservan el resto del formulario. El borrador en edición no se publica ni se inserta al abrir «Nuevo viaje». Si falla el guardado/conflicta, conserva los campos, revierte el modelo confirmado y permite corregir/reintentar. El precio y las condiciones comerciales opcionales no se inventan.
- Fichas, pasajeros y contratos dejan de persistir en localStorage: colecciones en memoria, limpieza de cachés antiguas al arrancar y al cerrar sesión. Se retira el acceso interno del pie público. En ese hito el portal seguía pendiente; quedó implementado en las etapas posteriores de esta misma propuesta.
- Verificación de esta interfaz: `npm run check`, 190 aprobadas, 0 fallas y 1 TODO previo de TLS; navegador local, 12/12 recorridos de catálogo (incluye filtros, conflictos y privacidad) y 37/37 de panel en escritorio/celular. Capturas revisadas en 320/390/1440 px; corregidos cabecera superpuesta y controles recortados en móvil.
- Acceso directo corregido en rama separada: `/admin/` y las entradas conocidas de sus módulos resuelven a su HTML, requieren sesión y conservan no-cache. Rutas desconocidas, código, docs y migraciones continúan bloqueados; las rutas codificadas tampoco eluden sesión. Prueba HTTP: 30/30. Después continuar con condiciones/cuotas y acceso privado individual, además de multimedia/disponibilidad del catálogo. El alcance integral del encargo sigue abierto.

- Servidor de cuentas y cuotas: migración aditiva 0009, condiciones versionadas de planes, cuenta confirmada inmutable, cuotas exactas e imputación manual con idempotencia y control de concurrencia. Saldo/saldo a favor se recalculan con cobros confirmados; anular no borra historia. Solo ARS, igual que el registro manual vigente. Confirmar no equivale a consentimiento de la familia. Interfaz en el siguiente PR. Prueba HTTP/PGlite: 8/8 (incluye concurrencia, integridad SQL y RLS).

- Interfaz de cuentas en Pagos: configura cada importe/fecha, conserva el borrador ante error o cambio de pantalla, permite revisar condiciones antes de confirmar y muestra cronograma, saldo, saldo a favor y cobros sin imputar. La imputación es explícita y reutiliza el mismo identificador ante un reintento. No guarda datos personales en el navegador. Pruebas locales: `npm run check`, 199 aprobadas y 1 TODO previo; 10/10 recorridos de cuentas (respuesta perdida/reintento sin duplicación, edición del plan sin alterar cuentas, errores y 320/390/1440 px) y 37/37 del panel. Capturas revisadas. Guion en `scripts/e2e/cuentas.e2e.js`.

- Servidor del portal individual: migración aditiva 0010, invitación de un uso por destinatario verificado por admin, tokens/sesiones solo como hashes, cookie HttpOnly/SameSite, revocación y control de pertenencia por recurso. Responsable con varios pasajeros, cuenta/cobros y PDF propio. No se envían correos ni se expone la API de pasajeros. Interfaz en el siguiente PR. Pruebas HTTP/PGlite: 8/8 (identidades separadas, permisos, PDF, expiración, concurrencia y RLS). Incluye lectura conjunta privada de cuentas para conectar los saldos del resto del panel; prueba financiera ampliada a 9/9.

- Interfaz privada conectada: acceso individual sin formulario DNI/código, retiro del valor de acceso de la dirección, varios pasajeros por responsable, cuentas/cuotas/cobros y PDF propio. Admin genera/revoca desde la ficha de Pasajeros, verificando destinatario/canal. Las cuentas alimentan además saldos y cuotas del panel general. Se retiraron los prototipos locales antiguos. Revisión de paleta, Poppins/Bebas y vistas 320/390/1440 px con fuentes reales. Verificación: `npm run check`, 209 aprobadas, 0 fallas y 1 TODO previo; portal 12/12 (incluye descarga de PDF y cierre de sesión), cuentas 10/10, catálogo 12/12 y panel 37/37. Integridad completada en el siguiente PR: migración 0011 bloquea cambios de contrato/plan/viaje y bajas físicas de pasajeros con cuenta, conserva el nombre del plan al confirmar y valida en SQL el origen/condiciones. No reescribe filas anteriores; las etiquetas antiguas desconocidas se muestran como «Plan confirmado». Prueba financiera ampliada a 11/11.

- Edición de Pasajeros alineada con la integridad de cuentas: contrato/plan confirmados se leen sin ofrecer cambios rechazados por el servidor, el estado de pago se muestra calculado y las correcciones personales siguen disponibles. Tabla y ficha muestran el nombre del plan guardado en la cuenta, aunque cambie el nombre para futuras cuentas. Verificación: 211 pruebas aprobadas, 1 TODO previo y portal 13/13 (incluye editar datos personales y conservar los vínculos).

- Servidor académico: migración 0012, promociones por colegio/nivel/año y salidas compartidas entre grupos. PAX se asigna explícitamente a una salida del mismo viaje vinculada a su grupo; no se toca su cuenta. Historial sin borrados, CAS/auditoría, restricciones por colegio/nivel/viaje y RLS. Las restricciones sobre datos heredados se añaden NOT VALID y requieren revisión/validación autorizada antes de publicar. Prueba HTTP/PGlite: 10/10 y comprobación de índices. Interfaz en el siguiente PR. Como integración de grupos numerosos, el portal cuenta intentos fallidos de acceso y no bloquea 35 enlaces válidos desde una conexión compartida; prueba agregada.

- Interfaz académica en Grupos: Promociones, Salidas, vínculos por grupo y asignación individual. Borradores en memoria, conflictos sin pisar cambios, consulta y descarte explícitos, desactivación con historia. El buscador de colegios limita las opciones del padrón sin perder la selección. Mi viaje muestra promoción y fechas de la salida asignada, sin mezclar pasajeros. Pruebas locales: 11 recorridos con Chrome/PGlite y revisión en 320/390/1440 px; ninguna escritura real.

- Servidor de inscripción por contrato: migración 0013 con enlace compartido renovable y pausa explícita. Un contrato activo con grupo/colegio activos habilita su contexto; varios contratos para un curso exigen enlace y nunca eligen el último automáticamente. El enlace no autentica personas ni da acceso a contratos/PDF/cuentas. El guardado verifica colegio/curso/viaje/plan y vuelve a bloquear/revalidar el contrato antes de insertar. Las solicitudes heredadas sin contrato se conservan como pendientes de revisión, sin afirmar inscripción confirmada. Pruebas nuevas con HTTP/PGlite; interfaz en el siguiente PR.

- Interfaz de inscripción por contrato: al editar un contrato se puede copiar su enlace, pausar o renovar. La familia revisa el grupo preseleccionado y completa la ficha; los campos del enlace vuelven a validarse en servidor. La selección manual con varios contratos informa el problema y no avanza arbitrariamente. Pausas, renovación y conflictos conservan solicitudes y campos. Prueba de navegador con servidor/PGlite y ficha completa firmada, más revisión en 320/390/1440 px.

- Servidor de documentos privados: migración 0014 amplía documentos con FK reales, metadatos completos y archivo/pertenencia inmutables, sin reemplazar datos heredados. PDF de contrato separado de condiciones operativas; archivos del PAX con revisión y visibilidad explícita. Bucket privado y descarga por servidor con sesión/pertenencia, adjunto, no-cache y hash verificado. Portal propio permite adjuntar documentos pendientes; un comprobante no crea cobros. Validación limitada a PDF/JPG/PNG de hasta 5 MB, trabajador con memoria/tiempo limitados y dos procesamientos simultáneos. Reintentos idempotentes, paginación y auditoría; pruebas solo con PGlite y objetos ficticios. Antes de producción: revisar políticas reales de storage, conservación/consentimientos, antivirus y conciliación de objetos sin referencia tras una interrupción.

- Interfaz de documentos conectada: PDF firmado en el editor de contrato, documentos del PAX en su perfil y carga/consulta propia en Mi viaje. Selección del archivo y tipo sobreviven a errores y cambios entre pasajeros; se limpian al cerrar sesión. Una respuesta perdida se reintenta con el mismo identificador. Revisión, mensaje de corrección, visibilidad y descarga real están integradas. Las fotos de celular se ajustan a un tamaño procesable; el original no cambia. La cabecera del portal deja de transparentar datos y el acceso flotante de WhatsApp no tapa sus controles. Pruebas Chrome/PGlite con objetos ficticios, revisión en 320/390/1440 px; no se cargaron archivos reales.

- Integridad de responsables: editar el PAX conserva responsables adicionales verificados/manuales. Una solicitud pública de tutor ya no concede vínculos automáticamente. Marcar «revisada» requiere seleccionar pasajero/viaje y verificar identidad/autorización; revocar esa revisión retira solo el vínculo creado por la solicitud y el portal comprueba la pertenencia nuevamente. Migración 0015 conserva datos heredados, permite verificar otro viaje mediante otra solicitud y protege un único principal. Antes de aplicarla: revisar vínculos heredados y posibles principales duplicados, sin revocaciones automáticas. Pruebas HTTP/PGlite; interfaz en el siguiente PR.

- Interfaz de tutores: revisión explícita con selección del viaje y confirmación de identidad/autorización. Conserva el borrador y su versión inicial aunque se consulte una versión posterior; un conflicto no pisa cambios ajenos y requiere descartar para adoptar lo actual. La lista se adapta al celular. Corrección integrada: el perfil y los accesos desde Pagos seleccionan al pasajero por su identificador de viaje, no solo por DNI; dos viajes del mismo alumno muestran tutores separados. Excel limita los datos de adhesión al viaje correcto y conserva el nombre del plan confirmado. Prueba de navegador: 8/8, incluidos conflictos después de volver a consultar y 320/390/1440 px.

- Catálogo operativo, servidor: migración 0016 con alojamiento, transporte, comidas, disponibilidad/cupos informativos, promoción, video y archivo. Las fotos se cargan como objetos privados y se vinculan mediante FK a paquetes: solo se sirven a visitantes si al menos un paquete vinculado está publicado/vigente; se revalida incluso la caché. Duplicar comparte el recurso sin duplicar objetos y restaura el borrador fuera del archivo. Cupos contradictorios, videos inseguros y fechas de filtros inválidas se rechazan. Las salidas vencen según el día de Argentina. El saneamiento conserva ceros y falsos. Pruebas HTTP/PGlite con objetos ficticios; interfaz en el siguiente PR.

- Interfaz del catálogo operativo: servicios, disponibilidad/cupos, promoción y video se editan y se leen en la página pública. Fotos desde archivo (incluye WebP convertido), portada elegida y archivo/restauración como borrador. Los textos escritos durante la carga no se pierden; se reutiliza el envío tras perder una respuesta. La nueva foto sigue privada hasta publicar el paquete. Se corrigen duración que confundía noches con días, portada que ignoraba la principal, filtros de fechas invertidas y caché de sesión que retenía precios/disponibilidad anteriores. El reproductor no carga terceros hasta abrirlo. Prueba local: 9/9 recorridos nuevos, 12/12 de catálogo previo y 11/11 de documentos tras compartir la preparación de archivos; revisión en 320/390/1440 px.

## Revisión funcional y pagos manuales — 27/11/2026

- El dueño pidió revisar y corregir cada sector del panel y autorizó preparar el registro manual de pagos (fecha, monto y medio). Trabajo sobre la propuesta local del PR #35, sin publicar en main ni escribir en Supabase.
- Primera entrega de servidor: `lib/payments-ledger.js`, rutas autenticadas de pagos en `server.js` y migración `supabase/migrations/0008_pagos_manuales.sql`. Registros en ARS y centavos enteros, identificador idempotente, pasajero vinculado, actor y auditoría transaccional. Agencia registra/consulta; solo admin anula con motivo y versión, conservando el movimiento original.
- Pruebas del servidor: 8 casos HTTP con PGlite (validación, exactitud, reintentos concurrentes, auditoría, permisos, anulación y migración faltante). Check tras la revisión funcional: 181 aprobadas, 0 fallas, 1 TODO conocido. La migración 0008 **solo se ejecutó en memoria**; requiere autorización para la base oficial.
- Corrección de servidor: editar nombre/apellido/DNI de un pasajero existente conserva su persona, identificador y cobros. Rechaza documentos que ya pertenecen a otra persona y cambios de viaje. Prueba HTTP con PGlite verifica identidad, cantidades de filas y pagos vinculados. El entorno local incluye un pasajero ficticio con tutor y plan para probar cobros.
- Interfaz terminada en `agustin/admin-funciones-conectadas`, apilada sobre el servidor del PR #36 (a su vez sobre la propuesta visual del PR #35). Pagos tiene formulario de fecha/importe/medio/concepto/referencia, búsqueda, historial completo, actualización y anulación con motivo solo para admin. Totales suman cobros confirmados; no inventa precios, saldos, cuotas ni vencimientos. El perfil muestra cobros y permite registrar otro con el pasajero preseleccionado. Las altas recientes resuelven el identificador persistido antes de cobrar.
- Se conservan formularios y borradores si falla el guardado de pasajeros, contratos y grupos. Los botones esperan la respuesta; se revierte el estado local fallido de planes y fichas de tutor. Una lectura inicial incompleta bloquea escrituras y muestra el problema en todo el panel. La aprobación espera el alta del pasajero; si falla la segunda escritura se informa el paso pendiente y se puede completar, incluso tras recargar, sin duplicar al pasajero.
- El buscador incluye apellidos separados y datos del tutor. Los grupos conservan su estado al normalizar; los inactivos ya no aparecen con indicador positivo. Se respeta la identidad visual y se actualiza la versión de recursos en todas las entradas, incluido `admin-turismo/index.html`. Excel muestra un error recuperable si no pudo cargar su herramienta.
- Verificación: 73/73 casos de navegador con Chrome y PGlite (nueve rutas, seis tamaños, guardados, fallos de red, respuesta perdida y reintento, pagos, anulación/permisos, aprobación parcialmente fallida con recarga, PDF y Excel descargados). Revisión adicional tras validación nativa: 37/37 casos en escritorio y celular. El E2E usa `PLAYWRIGHT_PATH`, `PLAYWRIGHT_CHANNEL=chrome` y `E2E_XLSX_PATH` para una copia local de la biblioteca XLSX existente y verificada contra el hash de `index.html`; no instala paquetes. Capturas revisadas en escritorio/celular. Check final: 182 aprobadas, 0 fallas, 1 TODO conocido de verificación TLS.
- Local: `http://localhost:3058/?vista=local-libre#/admin/pagos`, sin clave y con un pasajero ficticio para probar cobros. La memoria se reinicia al apagar el servidor. Pendiente para publicar: aprobar las entregas de código y autorizar la migración 0008 en la base oficial; no se modificaron main, Hostinger ni Supabase real. Precio/cronograma del contrato y cobros automáticos quedan fuera del registro manual.

## Espacio de trabajo del administrador — 27/11/2026

- Rama `agustin/admin-espacios-botones`, actualizada con main hasta `77098e4` (PR #34 integrado y ficha pública verificada en el dominio principal). Este cambio del administrador todavía no está publicado.
- Corrección del acceso solicitada al revisar la captura: tarjeta de ingreso hasta 1440 px, logo completo, dos columnas amplias, lista completa de módulos y controles de 56 px. El estado «Ingresando» ahora deshabilita el botón de envío correcto y conserva el control de visibilidad: ojo SVG para mostrar y ojo tachado para ocultar, con etiqueta accesible y área de 44 px. Verificados ingreso y pantalla en 1440/1158/390/320 px.
- Sistema interno aislado en `assets/css/admin-workspace.css`, cargado en todos los HTML de entrada. Tipografía del sistema, paleta de El Ángel Azul, ancho útil hasta 1920 px, lateral de 200 px y espaciado consistente. Los estilos públicos permanecen separados.
- Botones primarios, secundarios, destructivos, de foco y deshabilitados uniformes, con área mínima de 44 px. Menú compacto para celular con apertura/cierre, Escape y sección actual accesible. Acciones de filtros agrupadas. Desplegables simples con chevrón SVG uniforme, separado del borde y del texto; se conserva el selector nativo y se restaura su flecha en contraste forzado.
- Tablas con anchos según su contenido: Colegios ya no hereda 2200 px; las tablas más densas conservan desplazamiento dentro de su contenedor. Importes y acciones no se parten. Formulario de colegio en columnas; formularios y ventanas de edición adaptados al celular. Biblioteca de Turismo con miniaturas compactas.
- En Pagos, la explicación de la estructura futura está en un desplegable abierto por defecto y el aviso de datos de ejemplo sigue visible: este cambio no incorpora cobranza real.
- Verificación: `npm run check`, 167 aprobadas, 0 fallas y 1 TODO conocido de TLS. `scripts/e2e/admin-workspace.e2e.js`: 67/67 casos, nueve rutas en 1920/1440/1024/768/390/320 px, botones, importes, navegación móvil, guardado local de colegio, filtros, editor de contratos, alta de pasajeros, fichas, Turismo y permisos de agencia. Solo PGlite en memoria, sin servicios reales. Requiere Playwright externo indicado con `PLAYWRIGHT_PATH`; admite `PLAYWRIGHT_CHANNEL=chrome`.
- Observación previa fuera del alcance visual: el buscador de Pasajeros no incluye `passenger.apellido` cuando llega separado del nombre (módulo `assets/js/modules/passengers.js`). La prueba de esta mejora filtra por nombre; no se modificó esa lógica.

- Acceso libre local (pedido del dueño): `npm run dev -- --libre`. El servidor de revisión está en el puerto 3058 con esa opción, enlazado únicamente a 127.0.0.1 y con PGlite. Añade una sesión ficticia en memoria del servidor sin pedir contraseña al navegador. No toca `server.js`, el login de producción ni las variables de Hostinger. Sin `--libre`, el modo local conserva el acceso normal. Las variables reales se eliminan al arrancar y no se imprimen credenciales.
- `scripts/dev-local-access.test.js` comprueba el modo normal protegido, acceso libre sin cookie, cookies viejas, peticiones simultáneas, protección de origen y reingreso. `npm run check`: 169 aprobadas, 0 fallas y 1 TODO conocido. Navegador local: panel abierto, ocho secciones y ningún formulario de acceso.

## Ficha de Adhesión pública — 27/11/2026

- Rama `agustin/ficha-adhesion-clara`, creada desde la rama de integración y actualizada con los cambios ya integrados a main. No incluye el PR #33 de portada.
- El acceso público se llama «Ficha de adhesión». Distingue ficha del pasajero y tutor adicional; elimina el resumen intermedio duplicado y los porcentajes de avance inventados. Conserva las rutas públicas y el envío existente.
- Selección con controles nativos: nivel educativo, destino, año del viaje, colegio, grado/año y división. La vuelta desde la ficha conserva esa selección. La carga de colegios y la verificación del contrato tienen mensajes diferenciados de carga/error.
- Diseño con Poppins/Bebas y paleta existente, estilos aislados en `assets/css/adhesion.css`. Campos visibles sin animación de entrada, firma dibujada o escrita, campos de domicilio opcionales dentro de un desplegable y CTA sin solapamientos con WhatsApp.
- Verificación local: `npm run check` (167 aprobadas, 0 fallas, 1 TODO conocido de TLS), 58/58 casos en `scripts/e2e/ficha.e2e.js` con Chrome (`PLAYWRIGHT_CHANNEL=chrome`, Playwright instalado fuera del repo). Revisión visual con tipografías cargadas en escritorio y celular; pruebas de selección en 1280, 768, 390 y 320 px, validaciones, errores de red, reintentos, firma y tutor.
- Solo PGlite y dobles locales; no se accedió a Supabase real. Sin dependencias nuevas ni cambios al backend. Actualización posterior: el dueño autorizó integrar el PR #34 a main y publicarlo; se verificaron los archivos del commit `77098e4` y el formulario en el dominio principal, sin escrituras en la base oficial.

## Harness (25/11/2026)
- Las reglas del repo ahora se chequean en `npm run check` con `scripts/guardas.test.js`: secretos en archivos del repo, `.env` trackeados, docs con referencias rotas y `CLAUDE.md` → `AGENTS.md`.
- `npm test` carga `scripts/helpers/sin-secretos.js`: borra `DATABASE_URL`, claves de Supabase y Resend y contraseñas antes de cada test.
- La deuda del Paso 3 figura como `todo` en la salida del check. Quien la resuelve le saca el `todo`.

## Integración de Codex (24/11/2026)

- Se integró el traspaso `0c9d626` con el commit local `1c3bde0`: confirmación de correo pendiente y prueba HTTP completa de inscripción. Base integrada: 117 pruebas. Guardado concurrente terminado: 130 pruebas aprobadas.
- Hostinger fue verificado como hosting el 17/11. Se creó una previsualización independiente sin base conectada (`devoted-sienna-fox-25.hostingersite.com`), además de la vista previa automática del PR #3. No se modificó `main`.
- Se trabaja en `fix/admin-guardado-concurrente`, sin escrituras en la base real.

## Página pública (25/11/2026)

- Propuesta pedida por el dueño con referencia Maxdream en `feat/publica-experiencia`, basada en `fix/admin-guardado-concurrente`. Dirección y validación en `docs/DISENO-PUBLICO.md`.
- Portada nueva y navegación/footer públicos; `assets/css/public-experience.css` separa los estilos del admin y los formularios. Fotografías propias existentes, destinos, galería, preguntas frecuentes y accesos a consulta e inscripción.
- 130 pruebas aprobadas, revisión de escritorio/móvil y rutas públicas. Sin cambios en `main`, Supabase real ni el despliegue compartido.

## 1. Qué es y dónde está
- Web de viajes estudiantiles: sitio público, ficha de adhesión online (PAX y Tutor) y panel de administración. Node sin framework (`server.js`) + una SPA en `assets/js/app.js` (~9.500 líneas: **no la leas entera**, usá `grep -n` y leé el rango). Datos en Postgres (Supabase).
- Repo: https://github.com/Render-audiovisual/el-angel-azul-web (privado: pedí acceso a la organización).
- **Base de trabajo: `main`** (desde el 08/12/2026; `feat/colegios-padron` ya se integró). Un paso = una rama = un PR hacia `main`; el merge, con OK del dueño. Hostinger arma una vista previa por cada push: https://hushed-teal-stingray-74.hostingersite.com (no verificado a qué base apunta; confirmalo antes de usarla con datos).
- Producción: Hostinger despliega `main` automáticamente. El estado al 09/12/2026 está en `docs/HANDOFF-SESION.md`.
- Lo escrito antes de noviembre de 2026 está desactualizado (`contexto proyecto/*` habla de Railway). Vigentes: `AGENTS.md`, este archivo, `docs/ARQUITECTURA.md`, `docs/correcciones-del-angel.md` y `docs/CONSIGNAS-CLIENTE.md`. Referencia histórica: `docs/superpowers/plans/2026-11-10-plan-mejora-angel-azul.md`.

## 2. Reglas del dueño (no negociables)
- Toda escritura en Supabase y todo push o merge a `main` los aprueba el dueño antes.
- `DATABASE_URL` y demás secretos nunca se piden, se muestran ni pasan por chat.
- Respuestas al dueño en español, cortas. Textos de la web en español rioplatense (vos).
- `git add` por nombre de archivo, nunca `git add .`.
- Por ahora decide el dueño; el frontend (rediseño visual) va al final.

## 3. Arranque rápido
```bash
git clone https://github.com/Render-audiovisual/el-angel-azul-web.git
cd el-angel-azul-web
git checkout main
npm ci
npm run check     # tests y guardas, sin red ni base real (usa PGlite en memoria)
npm run dev       # web local en http://localhost:3057
```
`npm run dev` levanta el servidor real con una base en memoria y datos de prueba: 3 colegios, «Bariloche 2027» y un contrato `LOCAL-001` (5° B de «Escuela Normal N° 1») con 2 planes. Admin: usuario `admin`, clave `TestAdmin-123456` (solo local). Los datos se pierden al cortarlo. Ignora cualquier clave real de Supabase o Resend que tengas exportada.
- Ojo: el viaje se guarda como destino + año en un solo texto («Bariloche 2027»). Si cargás «Bariloche» a secas, el contrato no se encuentra.
- El buscador de colegio de la ficha es una lista nativa del navegador: hay que elegir la opción («Escuela Normal N° 1 — Goya»).
- Las secciones del formulario aparecen al hacer scroll (animación); si automatizás con Playwright, hacé scroll real con `mouse.wheel`.

## 4. Estado

**Corte verificado del 27/11:** main hasta `893217d` (PR #35/#36/#37) se publicó en el dominio principal y la migración 0008 se aplicó a la base oficial con autorización previa. Pagos se verificó en producción únicamente en lectura, por decisión del dueño. El trabajo nuevo del ecosistema integral está en ramas de revisión, sin integrar en main ni desplegar; 0009 solo se ejecutó en PGlite. El estado real actual no debe inferirse de los apuntes históricos siguientes.

### Apuntes históricos del 24–25/11
**Hecho en código (nada desplegado):** los 12 puntos del cliente tienen su parte hecha. El detalle punto por punto, con lo que falta de cada uno, está en `docs/correcciones-del-angel.md`.
**Verificado a mano en el navegador local (ficha PAX):** selector PAX/Tutor, curso/grado/división, nombre y apellido separados con aviso de tildes, validación (bloquea y lista los 20 datos faltantes), CUIL/correo/celular del tutor, plan de pago, dirección, envío 201 y ficha guardada con colegio, contrato y plan; el PDF sale con «APELLIDO, NOMBRE» y el plan.
**Revisado a mano el 25/11 (Paso 4):** formulario de Tutor, ficha PAX en celular (390 px), pantalla Fichas del admin, aprobación, exportación a Excel y PDF. Resultado y 9 fallas anotadas en `docs/correcciones-del-angel.md`. La principal: el PDF pierde las letras fuera de Latin-1 («Mićić» sale «MII»).
**Todavía sin revisar:** el buscador con ~2.900 colegios, un correo real y Safari/iPhone reales.
**Depende de configuración externa:** correo (Resend) apagado: faltan `RESEND_API_KEY`, `EAA_EMAIL_FROM`, `EAA_EMAIL_COPIA` y el DNS de `elangelazul.tur.ar` (la delegación a AWS está muerta). La base real está casi vacía (0 planes, 0 contratos, 0 inscripciones). Las migraciones 0005 y 0006 se aplicaron el 26/11.

## 5. Pasos para seguir (en orden)
Cada paso termina con `npm run check` en verde y un commit chico. Si tocás algo del admin, probalo con `npm run dev`.

**Paso 1 – Guardado del admin: resuelto en `fix/admin-guardado-concurrente` (24/11).**
- El navegador captura una base normalizada al hidratar y manda solo altas/filas modificadas y bajas explícitas. Cambios hechos durante un envío siguen pendientes; ante error no avanza la base local.
- Postgres devuelve `_version` por registro (incluye `updated_at` con microsegundos). Se verifica la versión bajo bloqueo y dentro de la misma transacción del guardado. Dos sesiones que editan la misma versión: una guarda y la otra recibe HTTP 409. Registros distintos pueden guardarse sin sobrescribir datos ajenos.
- Los lotes protegidos se confirman completos o se revierten completos; no quedan filas parcialmente guardadas si alguna falla. Las transacciones de los adaptadores existentes usan savepoints dentro del pedido protegido.
- Colegios conserva el borrador visible ante conflicto. La interfaz pide recargar y revisar la versión actual; no reintenta automáticamente con una versión ajena.
- Protegidos: Fichas PAX/Tutor, Grupos, Contratos, Pasajeros, Colegios, Planes y Turismo, con `EAA_POSTGRES_MIGRATION_ENABLED=true`. El adaptador legado de Google Sheets sigue disponible, sin garantía de concurrencia entre procesos; la protección descrita es para Postgres.
- No requiere migración de esquema. Publicar frontend y servidor juntos; un cliente anterior sin versión recibe 409 al editar registros existentes y debe recargar.
- Pruebas: `npm run check` 130/130; prueba HTTP con cuentas admin/agente distintas, envíos simultáneos, lotes, bajas obsoletas y todas las colecciones. Prueba del navegador con dos pestañas de Colegios: el primer cambio persiste, el segundo se bloquea y conserva el borrador. Prueba de 120 fichas: el POST contiene una fila (~12 KB), no la colección (>1 MB).
- `npm run dev` usa IDs legados en los datos de prueba y fuerza la contraseña local, sin heredar ni imprimir una contraseña real del entorno.

**Paso 2 – IP del visitante en Hostinger: código listo (26/11), falta medir en Hostinger.** `clientIp` (`server.js`) cuenta desde la derecha de `X-Forwarded-For` y ahora la cantidad de proxies es configurable con `EAA_PROXY_HOPS` (por defecto 1, igual que antes). Si Hostinger suma un proxy más, todos los visitantes comparten IP: 50 fichas por hora para todo el sitio y 5 contraseñas malas bloquean el login de todos. No hay documentación de Hostinger que confirme cuántos saltos hay; hay que medirlo en el servidor real:
1. Con la rama desplegada (vista previa o producción) y `EAA_ADMIN_PASSWORD` cargada, entrá al admin como `admin` (los agentes no ven el diagnóstico).
2. Abrí `/api/admin/diagnostico-ip` en el mismo navegador. Compará `ipCalculada` con tu IP pública (por ejemplo, la que muestra ifconfig.me).
3. Repetilo desde otra red (datos del celular). Tienen que dar IP distintas, cada una la tuya.
4. Si `ipCalculada` es la misma en las dos redes o no es la tuya: mirá `xForwardedFor`. Si tu IP aparece una posición antes del final, cargá `EAA_PROXY_HOPS=2` (o el número que corresponda, hasta 5) en Hostinger y repetí.
5. Si `xForwardedFor` viene vacío, el hosting no manda el encabezado: avisá antes de seguir, porque hace falta otra fuente (por ejemplo `xRealIp`).

**Paso 3 – Seguridad del servidor (parcial, 26/11).**
- **Hecho:**
  - `GET /api/google-sheets?sheet=CONFIG` ya no se lee sin sesión (y la pantalla Configuración, que ya era solo admin, ahora también lo es en el servidor: 403 para agencia).
  - Los 7 scripts y estilos de `cdn.jsdelivr.net` llevan `integrity` y versión exacta (`swiper@11.2.10`, mismo contenido que servía `swiper@11`). Hashes calculados bajando los archivos de jsDelivr el 26/11: si cambia una versión, hay que recalcularlos.
  - La ficha pública solo **busca** el viaje (`findViaje`); si el destino y año no están cargados, responde 400 «Ese viaje todavía no está habilitado…» y no crea ni viaje ni persona. **Antes de abrir inscripciones hay que cargar los viajes** (Paso 5).
  - Auditoría: crear, editar y eliminar en Grupos, Contratos, Pasajeros, Turismo, Tutores, Planes y Colegios escriben en `eventos_administrativos` (usuario, entidad, id y nombres de los campos cambiados, sin valores), en la misma transacción del guardado. Las fichas ya se auditaban.
  - `server.js`: el stream de archivos estáticos tiene manejador de error (antes un error de lectura tiraba el proceso).
  - Aviso en el log al arrancar en producción si el certificado de la base no se verifica.
- **Falta (necesita tu decisión o configuración):**
  - **Roles: resuelto el 27/11/2026** (decisión del dueño). La agencia (`agente1` a `agente5`) crea y edita todo (colegios, grupos, contratos, planes, pasajeros, fichas, Turismo) y puede dar de baja un colegio (es una edición reversible). **Solo el administrador elimina registros** y entra a Configuración y al diagnóstico de IP. El servidor responde 403 a cualquier eliminación de la agencia (`handleSheets`, `deleteIds`); el botón «Eliminar» de Turismo no se muestra a la agencia. Test: `scripts/server-routes.test.js`.
  - **Certificado de Supabase:** cargar `SUPABASE_DB_CA_CERT` (CA descargado del panel de Supabase) y `EAA_POSTGRES_TLS_VERIFY_FULL=true` en Hostinger. La nueva rama exige verificación por defecto y rechaza desactivarla; validar la CA y la conexión real desde Hostinger antes de publicar.

**Paso 4 – Revisar los 12 puntos en el navegador: hecho el 25/11.** Fallas anotadas en `docs/correcciones-del-angel.md` (sección «Revisión a mano»); falta corregirlas.

**Paso 5 – Datos reales (con OK del dueño).**
1. ~~Aplicar las migraciones 0005 y 0006 en Supabase.~~ Hecho el 26/11/2026 con OK del dueño: bucket `fichas` e índices `inscripciones_vigente_uk` y `fichas_tutor_vigente_uk` verificados, sin duplicados previos.
2. **Padrón de colegios (estado 27/11/2026).** Archivo del 07/09/2026 bajado de argentina.gob.ar (SHA-256 `f2949f0e…ef8799`): 2.929 establecimientos. Simulado en local con PGlite: 2.929 nuevos, 8 renombrados por nombre repetido, repetible, menos de 1 s; la lista pública pesaría ~400 KB (112 KB con gzip). En producción había 2 colegios cargados a mano, de prueba (Colegio San José y Escuela Normal Dr. Juan Pujol): desactivados el 27/11 con OK del dueño. **Falta** que el dueño corra la simulación y después `--aplicar` con su `DATABASE_URL` (ver sección 6) y probar el buscador con ~2.900 colegios en Safari/iPhone.
3. **Viajes: PENDIENTE, lo arma el dueño con la agencia.** En producción no hay ningún viaje estudiantil, así que la ficha no se puede enviar. Los 3 viajes que había eran de turismo y de prueba (`demo-bariloche`, `demo-brasil` y un borrador vacío): inactivos desde el 27/11. Hace falta la lista de viajes a abrir (nivel, destino con año, fechas) y un OK antes de insertar. La ficha los busca por nivel y destino con año (ej. `Secundaria` + `Bariloche 2027`); destinos que ofrece la web: Primaria, Carlos Paz; Secundaria, Bariloche, Carlos Paz y Camboriú.
5. **Migración 0007 (índices de claves foráneas): aplicada el 27/11/2026 con OK del dueño; los 8 índices están en Supabase.** Cubre las 8 claves sin índice que marcó el advisor de Supabase el 27/11 (`inscripciones`, `pasajeros`, `eventos_administrativos`); `scripts/indices-fk.test.js` falla si alguna clave nueva queda sin índice. Los 26 índices «sin uso» del advisor son normales con la base vacía: no se tocan.
   - **Turismo público (27/11):** la web ya no cae a viajes de demostración (`assets/data/turismo-paquetes.json` traía «Bariloche $890.000» y «Brasil $1.250.000»). Lo que devuelve la base es lo que se publica; sin viajes activos muestra «Estamos preparando nuestros próximos viajes». Los viajes de Turismo los carga el dueño desde el admin.
4. **Grupos, contratos y planes de pago: pendiente**, con datos reales de la agencia (no inventar precios ni condiciones). Todo registro lleva `legacy_id` (sin él el admin muestra `id: null`). Hoy hay 0 grupos, 0 contratos y 0 planes.

**Paso 6 – Correo.** Verificar el dominio en Resend, cargar las tres variables en Hostinger, probar un envío y revisar que la ficha llegue con todos los datos. El footer ya no muestra el mail de contacto (`contacto@elangelazul.com.ar` no existe): cuando haya un mail oficial, volver a ponerlo en `index.html`. Al arrancar, el servidor reenvía solo 25 correos atrasados por vez (`listFichaEmailsPendientes`).

**Paso 7 – Entrega.** Hosting real: Hostinger (confirmado por el dueño). El 26/11 se cambiaron README, comentarios y mensajes que decían Render o Railway. El archivo de configuración de Render se borró el 09/12/2026 (el servicio no se usa). Con OK del dueño: mergear el PR #3, cargar las variables en Hostinger (`EAA_POSTGRES_MIGRATION_ENABLED=true`), rotar `EAA_ADMIN_PASSWORD` y `EAA_AGENTE*_PASSWORD` (la vieja está en el historial público de git).

**Paso 8 – Al final: frontend.** La portada pública la rediseña el PR #8 (Agustín): no tocarla desde acá. Acordado con el dueño (26/11): solo detalles de accesibilidad y uso en admin y ficha, en PRs chicos.
- [x] Resumen de la inscripción duplicado en el segundo tramo (se oculta «Tu inscripción»; test en `scripts/frontend-regression.test.js`).
- [x] Contraste: la etiqueta «Admin» estaba en 2:1 (texto oscuro sobre azul), ahora 8,3:1; los placeholders ya pasaban (4,75:1 en el login del admin, 5,2:1 en la ficha) y se oscurecieron para dejar margen.
- [x] Admin en celular (390 px): Colegios se cortaba a la derecha (panel de 514 px en 355). Corregido con columnas `minmax(0, 1fr)` y `min-width: 0` en `.admin-main`, `.admin-turismo-panel` y los `fieldset` y `select` del formulario. Las tablas (920 a 2200 px de ancho) ya se desplazaban dentro de su contenedor y no cambiaron; si se prefieren tarjetas en vez de scroll lateral, es decisión de diseño del dueño. Queda un botón de Pasajeros que se pasa 12 px en escritorio (1280 px), ya existía.
- [x] Botón «Limpiar firma»: 34 px → 44 px (`min-height`). Era el único control de la ficha por debajo de 44 px en celular.
- [x] Teclado en la ficha (26/11): Domicilio, Condiciones y Firma tenían `visibility:hidden` hasta un scroll real (GSAP `autoAlpha`), así que con Tab se saltaban y no se podía completar ni enviar la ficha. Ahora el reveal anima solo `opacity` y el foco muestra el bloque. Probado con Tab en el navegador: se alcanzan todos los campos, la firma por texto, «Limpiar firma» y «Enviar ficha», con y sin «reducir movimiento».
- [x] Portada: rediseñada con Hallmark (27/11), sin `autoAlpha`; el movimiento nuevo (`home-motion.js`) no saca nada del orden de Tab. Pendiente el mismo patrón en encabezados y tarjetas de Turismo público (se rediseña a continuación). Falta probar con un lector de pantalla real (VoiceOver).

**Hecho el 26/11:** el PDF transliteró «Mićić» → «Micic» (`textoSeguro`, `lib/ficha-pdf.js`; lo exacto pide embeber una fuente con fontkit, dependencia nueva). Un 401 al guardar en el admin recarga y el login avisa que el cambio no se guardó.

**Limpieza menor:** manejador `error` en `fs.createReadStream` de `server.js` (~línea 872); retirar el adaptador de Google Sheets (~150 líneas) cuando la base esté estable.

## 6. Importar el Padrón de colegios
Fuente: «Padrón Oficial de Establecimientos Educativos» en argentina.gob.ar (Ministerio de Educación). Probado con la versión del 07/09/2026: 2.929 establecimientos (1.170 Corrientes, 1.759 Misiones). Entran los comunes con primario o secundario; el CUE queda como `codigo_oficial`.
```bash
node scripts/import-padron-colegios.js padron.xlsx                          # solo lee el archivo
DATABASE_URL=... node scripts/import-padron-colegios.js padron.xlsx         # simula y revierte
DATABASE_URL=... node scripts/import-padron-colegios.js padron.xlsx --aplicar   # guarda (pedir OK)
```
Un colegio cargado a mano con el mismo nombre se vincula; si el nombre ya existe con otro código se agrega la localidad; reimportar no pisa nombres editados ni reactiva bajas. Después de importar, el buscador público recibe ~2.900 colegios sin paginar: probarlo en celular.

## 7. Cómo trabajar (workflow)
Ramas, reparto, checklist de inicio y cierre y qué puede hacer un agente: ver `AGENTS.md`. Al cerrar la sesión, actualizá tu fila de «En curso» (arriba) y los pasos de la sección 5. La vista previa de Hostinger sirve para revisar los PR.

## 8. Mapa de ramas
| Rama | Qué es |
|---|---|
| `main` | Producción. Último commit 01/10/2026. |
| `feat/colegios-padron` | Histórica: sumó el importador del Padrón y los documentos de traspaso. Ya integrada en `main`. |
| `integracion/abc` | Reúne las ramas de noviembre (estabilización de la ficha, Colegios admin, firma en Storage, doble envío, accesibilidad). |
| `feat/ficha-estabilizacion` | Rama A; tiene docs de contexto (`b65f7ef`) que no están en `integracion/abc`. |
| `feat/colegios-admin`, `feat/storage-firma`, `feat/db-doble-envio`, `feat/frontend-pasajeros-a11y` | Ya incluidas en `integracion/abc`. |
| `fix/migracion-supabase-segura`, `feat/ficha-adhesion-v2`, `fix/ficha-v2-release` | Anteriores a noviembre; ignorar. |

## Inicio rediseñado, segunda versión (27/11/2026)
Se reemplazó la primera versión (PR #24) porque al dueño no le gustó. La nueva copia el **comportamiento y la estructura** de la web de referencia (https://aldena.framer.media/, una plantilla de agencia creativa), no sus textos, imágenes ni código. Marca intacta: paleta del sitio y Bebas Neue + Poppins.
- **Estructura:** hero con foto a pantalla completa, grano de película y el nombre «El Ángel Azul» ocupando todo el ancho · presentación con texto que se llena palabra por palabra al scrollear · tres destinos (Bariloche, Carlos Paz, Camboriú) como pantallas completas con el nombre gigante deslizándose detrás de una foto central · Turismo (tarjeta grande y, si hay viajes activos en la base, hasta 4 tarjetas) · inscripción en tres filas numeradas que se resaltan · cinta de destinos · momentos reales como tarjetas apiladas · preguntas · cierre con el titular sobre una foto.
- **Movimiento** (`assets/js/modules/home-motion.js`): Lenis afinado, hero que queda quieto mientras el resto lo cubre, titulares que suben palabra por palabra, parallax suave, tarjetas que se apilan. Todo es visible sin JS; con «reducir movimiento» no hay scroll suave ni apilado ni autoavance; nada sale del orden de Tab.
- **Encabezado** transparente sobre el hero (menú en píldora azul noche) y **pie** claro con el nombre como marca de agua de ancho completo (`assets/css/public-experience.css`, `index.html`). El pie es el mismo en todas las páginas públicas.
- **Fotos de reemplazo:** `homePhotos` en `renderHome` (`assets/js/app.js`) usa dos fotos de Brasil y de Cataratas que ya estaban en `assets/img/turismo/hero/` para Camboriú y Turismo. **No son de tus grupos**: cambialas por las tuyas poniendo la ruta del archivo.
- **Turismo en el inicio:** muestra viajes **activos de la base**; sin viajes no inventa ninguno.
- **Hallmark:** `sloplint --render` sobre `home.css` y `public-experience.css`: 0 FAIL, 0 REFLEX (2 excepciones registradas en el sello de `home.css`: fotos grandes a propósito y el nombre decorativo que se sale de la pantalla). Falta Safari/iPhone reales y VoiceOver.

## Turismo rediseñado (27/11/2026, segunda versión: venta rápida)
Pensado para gente que quiere ver los viajes enseguida y elegir rápido; el inicio es el que lleva la parte divertida. Código: `renderTurismo`, `renderTurismoPaquetes`, `renderTurismoPackageCard` y `renderPackageDetail` en `assets/js/app.js`; estilos en `assets/css/turismo.css` (tokens `--h-*` de `home.css`); movimiento de `home-motion.js`.
- **`#/turismo`:** hero con fotos de destinos (se conserva) · presentación corta con cuatro puntos · **6 paquetes destacados** · «Ver todos los paquetes» · «Te ayudamos a elegir sin vueltas» · pie. Los 6 son los primeros del orden que define el admin: **marcá «destacado» y el orden de cada viaje en el admin** (primero los destacados, después por orden).
- **`#/turismo/paquetes`:** todos los paquetes, estilo tienda: filtros a la izquierda (buscar destino, **¿Cuántos viajan?** pareja/familia/grupo, tipo de viaje, duración), orden por destacados, precio (menor a mayor y al revés) y duración, 24 por página con «Mostrar más viajes». Los filtros quedan en la URL (`?quien=familiar&orden=precio-asc`). Pensado para unos 60 paquetes.
- **«¿Cuántos viajan?»** usa las categorías del viaje (pareja, familiar, grupo): no hay un campo numérico de personas. Si se quiere filtrar por cantidad exacta, hay que agregar ese campo al admin.
- **Tarjeta** compacta: foto, etiqueta (destacado o categoría), días, destino, precio «desde … por persona» y flecha. Toda la tarjeta lleva al detalle. La vista previa del editor del admin usa la misma tarjeta (por eso `admin/` y `admin-turismo/` cargan `home.css` y `turismo.css`).
- **Detalle de cada viaje** (`#/turismo/<slug>`): ficha de producto. Hero a pantalla completa; a la izquierda descripción, fotos, qué incluye y no incluye, itinerario día por día, reserva y pago; a la derecha una tarjeta fija con el precio, los datos y «Consultar disponibilidad»; abajo, otros viajes. En celular, barra fija con el precio y WhatsApp.
- **Sin viajes publicados:** estado vacío con botón de WhatsApp; los viajes los carga el dueño desde el admin; no hay datos de demostración.
- Las fotos del hero son las de `assets/img/turismo/hero/` (no son de grupos de la agencia).

### Cierre de seguridad TLS — 28/11/2026

La conexión a Postgres verifica el certificado por defecto, utiliza las raíces del sistema o la CA opcional y elimina opciones SSL de la URL que sustituirían esa política. Configurar explícitamente la bandera en false produce un error de configuración. No se abrió una conexión real ni se inspeccionaron valores del hosting. El marcador TODO histórico de las guardas se conserva porque modificar ese archivo exige autorización; su aserción ahora pasa, y cuatro pruebas nuevas obligatorias verifican la política.

### Información operativa del contrato — servidor

Migración aditiva 0017: requisitos documentales seleccionados por el operador y avisos de texto con publicación explícita. Sin requisitos predeterminados, términos inventados ni efectos sobre cobros/cuentas. Las familias solo leen avisos publicados de sus propios pasajeros y el estado de los documentos requeridos. Guardado con revisión, bloqueo y auditoría anterior/posterior; avisos guardados no se eliminan, se despublican. Cinco pruebas HTTP/PGlite verifican permisos, concurrencia, privacidad, validación y seguimiento de archivos. Interfaz en el siguiente PR. Sin aplicar migraciones reales.

### Información operativa del contrato — interfaz

El editor de contrato configura documentos requeridos y avisos, con publicación explícita y conservación del historial. El borrador conserva su revisión al consultar una versión posterior; descartarlo es una acción separada. El perfil PAX y Mi viaje muestran requisitos/estados y avisos publicados del contrato correcto. Cargar o revisar un archivo actualiza el seguimiento. Siete recorridos de Chrome/PGlite verifican guardado, privacidad, texto seguro, red/conflictos, despublicación y 320/390/1440 px. La revisión visual corrigió la precedencia CSS de WhatsApp que todavía tapaba un campo del portal. Todo local, sin servicios reales.

### Verificación integrada de cierre

Check completo: 269 aprobadas, cero fallas y un TODO histórico TLS cuya aserción pasa (270 casos en total). Chrome/PGlite: 117/117 recorridos integrados, más los ocho accesos directos del panel comprobados en navegador. Los accesos tenían recursos divergentes; quedaron sincronizados con la entrada principal y una prueba evita repetirlo. Detalle y límites en la matriz final del informe. Main consultado otra vez: 893217d, sin cambios. No se tocó la base real ni el hosting. Servidor local 3059 abierto con acceso libre y datos ficticios para revisión.

## Activación del correo de adhesión — 28/11/2026

En rama `agustin/correo-automatico`, salida de main 0a05df2 (incluye la corrección reciente del PR #65): se prepara activación para nuevas fichas, sin recuperar fichas antiguas sin configuración ni pendientes de más de 23 horas. El correo conserva PDF adjunto y clave idempotente por ficha, con timeout de 15 s. Un test SQL/PGlite comprueba los estados/antigüedad reales de la selección de recuperación. Sin migraciones nuevas. No se activó el envío ni se copiaron claves.

DNS de elangelazul.tur.ar devuelve SERVFAIL en la revisión actual. Resend conectado solo muestra auth.rendercorrientes.com verificado. Se pidió al dueño elegir reparar el dominio propio o usar el remitente temporal. La clave Resend debe crearla/copiarla el dueño directamente al campo de Hostinger, sin pasar por chat ni archivos. Antes de habilitar: integrar esta protección con autorización y probar únicamente con destinatario controlado confirmado por el dueño; no reenviar las fichas ficticias existentes. El estado «enviado» significa aceptado por Resend, no acredita recepción en bandeja; comprobar entrega/recepción del correo de prueba.

El dueño eligió usar el dominio propio. Se creó el dominio elangelazul.tur.ar en Resend (pendiente de verificación, envío habilitado solo a nivel de dominio; web sin claves de correo). DNS público independiente confirma delegación defectuosa: los servidores autoritativos de AWS rechazan las consultas. Hostinger solo ofrece zonas bacoia.com, litoralmaq.com y rendercorrientes.com; no dispone de la del Ángel. El dueño no sabe quién conserva el acceso a NIC.ar/AWS. Se requiere al titular o su representante para recuperar esa administración; no cambiar delegación ni contratar otro dominio a ciegas.

También se estabilizan los metadatos del PDF con la fecha de creación de la ficha para que regenerarlo produzca los mismos bytes y el proveedor pueda reconocer el reintento. No cambia el diseño visual ni su cobertura tipográfica. Prueba que compara el adjunto completo y sus metadatos.
