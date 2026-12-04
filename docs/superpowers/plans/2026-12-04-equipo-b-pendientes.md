# Equipo B: pendientes del plan maestro — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cerrar lo que el plan maestro pide al Equipo B y todavía falta: ver qué se exportó desde Auditoría, registrar quién autorizó la lista de pasajeros de cada salida y dar al Turismo Tradicional una bandeja de consultas.

**Architecture:** Node `http` (`server.js`) + PostgreSQL (migraciones en `supabase/migrations/`, PGlite en pruebas) + panel SPA con módulos en `assets/js/modules/`. Cada registro nuevo es de solo agregar (historial protegido por trigger) y se versiona con `revision` para rechazar escrituras concurrentes, como `logistica_contingentes`.

**Tech Stack:** Node 26, PGlite, Playwright (Chrome), `node:test`.

**Spec:** `/Users/fran/Documents/Plan_maestro_El_Angel_Azul_Estudiantil.pdf` (p. 22 Operaciones, p. 23 menú, p. 24 datos y auditoría) y [COORDINACION-EQUIPOS.md](../../COORDINACION-EQUIPOS.md).

## Global Constraints

- Migraciones: reservar el número en `docs/COORDINACION-EQUIPOS.md` antes de crearla. 0052 es de A. B usa 0053 y 0054, «a confirmar con A»; no se mergean a `main` sin esa confirmación.
- B no calcula saldos, mora ni habilitación financiera: consume `departureControl` y lo que A expone.
- Autorizar la lista no cambia el estado de ningún pasajero ni concede excepciones financieras.
- Datos de prueba ficticios; nada de DNI reales.
- Cada asset cambiado sube su `?v=` (CDN de Hostinger sin 304).
- Formateadores de hora con `timeStyle` fijan `hourCycle:'h23'`.
- Nuevas pruebas acotan `getByRole('searchbox')` y «Buscar» al contenido (`.admin-main`).
- Verificación por tarea: `npm run check` y la suite e2e tocada; al final `npm run test:e2e` completo.

## Review Focus

- Dos personas autorizan la misma lista a la vez: una gana (201) y la otra recibe 409, sin revisión duplicada.
- La lista cambia después de autorizarla (alta o baja de un pasajero): la pantalla la marca «Desactualizada», no «Vigente».
- Hay pasajeros con pendientes y la observación viene vacía: 400 con motivo claro.
- Un perfil sin acceso a Operaciones (caja, vendedor) intenta autorizar o leer: 403.
- Auditoría de un evento que no es `reporte`: no expone su `detalle`.

---

### Task 1: Auditoría muestra el resumen de cada exportación

**Files:**
- Modify: `lib/admin-audit.js`, `assets/js/modules/admin-audit.js`, `assets/js/app.js` (versión del import)
- Test: `scripts/report-export.test.js`, `scripts/e2e/admin-workspace.e2e.js`

**Interfaces:**
- Produces: cada evento de `GET /api/admin/auditoria` trae `resumen: string|null`. Solo para `entidad='reporte'`: `"<reporte> · <filas> filas · corte <ISO> · filtros: k=v, …"` (o «sin filtros»). Para el resto, `null`.

- [ ] Prueba Node: tras exportar, `/api/admin/auditoria?entidad=reporte` trae `resumen` con `comercial`, `6 filas` y `q=EXP-04`; un evento `sesion_admin` trae `resumen:null`.
- [ ] Verla fallar; implementar en el `select` de `list()`; verla pasar.
- [ ] Pantalla: columna «Detalle» con `resumen` o «—». Caso e2e: filtrar entidad `reporte` y ver el resumen.
- [ ] `npm run check`, suite `admin-workspace`, commit.

### Task 2: Lista autorizada de la salida (migración 0053)

**Files:**
- Create: `supabase/migrations/0053_autorizaciones_lista_contingente.sql`
- Modify: `lib/academic.js`, `server.js` (bloque de `handleAcademic`), `assets/js/modules/academic.js`, `docs/COORDINACION-EQUIPOS.md`
- Test: `scripts/academic.test.js`, `scripts/e2e/operaciones.e2e.js`

**Interfaces:**
- Tabla `autorizaciones_lista_contingente(id uuid pk, contingente_id uuid fk restrict, revision int >0, pasajeros jsonb array, pendientes int >=0, observaciones text <=2000, actor text, creada_en timestamptz, unique(contingente_id,revision))`, RLS activado, trigger `proteger_actividad_comercial()` contra update/delete.
- `departureList(departureId) -> {salida, autorizacion|null, vigente:boolean|null, actuales:[{id,apellido,nombre,control,motivos_control}]}` en `lib/academic.js`: todos los pasajeros activos con el mismo cálculo de control que `departureControl` (extraer ese cálculo a una función compartida, sin cambiar su resultado).
- `authorizeDepartureList(departureId, {id, revision, observaciones, confirmada}, actor) -> {autorizacion}`: exige `confirmada===true`, `revision` = última (0 si no hay), observación de 3+ caracteres si hay pendientes (`control!=='sin_bloqueo_registrado'`). Guarda la foto `pasajeros` y `pendientes`. Conflicto de revisión: 409. Reintento con el mismo `id`: devuelve la existente.
- Rutas: `GET|POST /api/admin/academico/contingentes/:id/lista` para `admin`, `agencia`, `operaciones`; resto 403. POST pide mismo origen.
- `vigente`: los ids activos actuales son exactamente los de la foto.

- [ ] Reservar 0053 en la tabla de migraciones (B, «a confirmar con A»).
- [ ] Pruebas Node: autorizar con pendientes sin observación → 400; con observación → 201, foto con los activos y `pendientes` correcto; dos POST concurrentes con revisión 0 → `[201,409]`; baja de un pasajero → `vigente:false`; caja → 403; update directo de la fila → error `historial`.
- [ ] Verlas fallar; migración + lib + rutas; verlas pasar.
- [ ] Pantalla: en el control de la salida, sección «Lista autorizada» con la última autorización (quién, cuándo, pasajeros, pendientes, observación, «Vigente»/«Desactualizada») y formulario «Autorizar lista» con casilla de confirmación. Caso e2e en `operaciones.e2e.js`.
- [ ] `npm run check`, suite `operaciones`, commit.

### Task 3: Consultas del Turismo Tradicional (migración 0054)

**Files:**
- Create: `supabase/migrations/0054_consultas_turismo.sql`
- Modify: `lib/business-directory.js`, `server.js` (directorio de turismo), `assets/js/modules/business-directory.js`, `assets/js/modules/admin-navigation.js`, `docs/ESTRUCTURA-PANEL.md`
- Test: `scripts/business-directory.test.js` o nuevo `scripts/tourism-inquiries.test.js`, `scripts/e2e/business-directory.e2e.js`

**Interfaces:**
- Tabla `consultas_turismo(id uuid pk, paquete_id uuid null fk viajes restrict, cliente text 3..120, telefono text 6..30, email text null, mensaje text 3..2000, estado text in ('nueva','en_curso','convertida','descartada') default 'nueva', version int, actor text, created_at, updated_at)`.
- Mismo patrón que `reservas_turismo` en `business-directory.js` (`list`/`save` con `kind='consultas'`, `version` optimista). Paquete opcional y solo `turismo|mixto`.
- Menú tradicional: «Consultas» deja de ser texto y abre `#/admin/turismo?vista=consultas`.

- [ ] Reservar 0054; pruebas (alta, cambio de estado con versión vieja → 409, paquete estudiantil → 400, operaciones → 403); implementar; e2e de alta y filtro por estado; commit.

## Fuera de este plan (bloqueado)

- **Salida real, incidentes y regreso / cierre del viaje (p. 22):** A tiene el cierre del viaje sin publicar; hacerlo ahora duplicaría su trabajo.
- **Pasajeros del Turismo Tradicional:** depende de cómo A modele personas y pagos del tradicional.
- **Configuración (sucursales, medios de pago, cuentas financieras, plantillas, automatizaciones, importaciones):** núcleo financiero o compartido con A.
- **Exportación de Pasajeros registrada:** pantalla compartida; pasarla al servidor se decide con A.
