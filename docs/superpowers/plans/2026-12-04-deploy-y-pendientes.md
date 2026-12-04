# Deploy del equipo B y pasos pendientes

**Objetivo:** publicar en producción el trabajo de #83 y #84 sin romper el sitio, y dejar ordenado lo que falta del plan maestro.

**Cómo se publica:** Hostinger despliega automáticamente cada push a `main`. Las migraciones **no** se aplican solas: se aplican a mano en Supabase, en el proyecto oficial «El Ángel Azul - Pruebas» (cuenta `turismoangelazul0`).

## Por qué no se desplegó todavía

- El código de #84 lee tablas nuevas: `autorizaciones_lista_contingente` (0053) y `consultas_turismo` (0054). Sin ellas, en producción fallan el buscador global (admin y agencia), el Dashboard del tradicional, la bandeja de Consultas y la Lista autorizada.
- El conector de Supabase de Claude sigue en la cuenta vieja («Angel Azul base»). No puede ver ni aplicar migraciones en la base oficial.
- Los números 0053 y 0054 están reservados por B «a confirmar con A». A tiene la 0052 sin publicar.
- No se sabe qué migraciones de 0001 a 0051 ya están aplicadas en producción.

## Deploy, en este orden

| # | Paso | Quién | Comprobación |
|---|---|---|---|
| 1 | Confirmar que 0052 (de A) no choca con 0053 y 0054. Si A ya usó alguno, renombrar los archivos de B y volver a correr `npm run check` | Agustín + Franco | Tabla de migraciones de `COORDINACION-EQUIPOS.md` actualizada |
| 2 | Ver qué migraciones tiene la base oficial: reconectar el conector de Supabase de Claude a la cuenta `turismoangelazul0`, o que Agustín corra «list migrations» con el suyo | Franco o Agustín | Lista aplicada coincide con `0001…0051` (más 0052 si A ya la publicó) |
| 3 | Revisar y mergear #83 en `main` (CI verde: `check` y `e2e`) | Franco (aprueba) | Hostinger publica; el sitio sigue funcionando (solo arreglos de pruebas y horas en 24 h) |
| 4 | Aplicar en la base oficial, en orden, las migraciones que falten, terminando en 0053 y 0054. Son tablas nuevas que el código actual no usa, así que aplicarlas antes del merge no rompe nada | Quien tenga acceso a la base oficial | Las dos tablas existen con RLS activo |
| 5 | Cambiar la base de #84 a `main`, esperar la CI (`check` y `e2e`) y sacarlo de borrador | Claude | CI verde en #84 |
| 6 | Mergear #84 en `main` | Franco (aprueba) | Hostinger publica la versión nueva |
| 7 | Verificar en producción con cada perfil: buscador del encabezado, Inicio (contratos por completar y reuniones), exportación a Excel de los tres reportes y su registro en Auditoría, Lista autorizada de una salida, Consultas del tradicional, menú de Atención y de Caja | Claude con QA (`agent-browser`) + Franco | Sin errores de consola ni respuestas 500 |

**Vuelta atrás:** revertir el merge de #84 en `main` (Hostinger vuelve a publicar la versión anterior). Las tablas 0053 y 0054 pueden quedar: el código anterior no las usa.

## Pendientes del plan maestro después del deploy

| Pendiente | Equipo | Bloqueo |
|---|---|---|
| Salida real, incidentes, regreso y cierre del viaje (p. 22) | B, con A | A tiene el cierre del viaje sin publicar |
| Pasajeros del Turismo Tradicional | B | Cómo modela A las personas y los pagos del tradicional |
| Configuración: sucursales, medios de pago, cuentas financieras, plantillas, automatizaciones, importaciones | A, con B en pantallas | Núcleo financiero de A |
| Registrar la exportación de Pasajeros a Excel | A + B | Pantalla compartida; pasar la exportación al servidor |
| Itinerario de la salida en el portal del tutor | B | Decisión del negocio: qué de la ficha logística ven las familias |
| Matriz de 251 funcionalidades, migración 0052, grupo ficticio completo | A | Sin publicar |
| Ataduras contractuales (inscripción solo con dos suscriptores y contrato firmado; estados del contrato) | A | Decisión con el dueño; afecta contratos existentes |
