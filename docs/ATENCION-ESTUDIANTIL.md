# Atención y Administración Estudiantil

Alcance aprobado el 02/12/2026. Este cambio no incluye Caja, Turismo ni el rediseño público.

## Acceso y funciones

El administrador puede abrir Atención. Para restringir agentes existentes a este sector, el dueño configura en Hostinger `EAA_ATENCION_USERS` con sus nombres separados por comas (por ejemplo `agente1,agente2`). Es una opción no secreta; no crea contraseñas ni modifica las actuales. Se activa al reiniciar/desplegar. Los agentes no incluidos conservan su rol anterior; no se los convierte automáticamente.

Atención usa `/api/admin/atencion/`: inicio, búsqueda paginada de fichas y pasajeros, datos del tutor, cuenta, cuotas y últimos 100 pagos del pasajero, seguimiento presencial fechado y atribuido. Las notas se agregan; no se borran ni reemplazan. Un reintento con el mismo identificador y texto no duplica la nota. El historial de la ficha queda vinculado al pasajero aprobado.

La revisión permite marcar Revisada u Observada con explicación. Aprobar requiere confirmar la revisión con la familia, firma y consentimiento existentes, pertenencia académica válida, contrato activo y condiciones actuales del plan ya configuradas. Crea pasajero, tutor/vínculo y cuenta con cuotas en una transacción; un error revierte todo. El plan es el elegido en la ficha firmada: Atención no puede inventar importes ni sustituirlo. La aprobación no envía correos, no cobra y no genera acceso al portal.

La migración `supabase/migrations/0019_atencion_estudiantil.sql` agrega seguimiento privado (RLS sin políticas públicas, historial inmutable e índices de claves foráneas) y amplía a 24 el límite de cuotas de planes y cuentas. No modifica cronogramas ni registros existentes. Se prueba en PGlite; no se aplica a Supabase sin autorización explícita.

## Límites acordados y pendientes

- La carga presencial reutiliza la ficha existente del contrato y su firma; la revisión se hace en Atención. No crea un pasajero sin los datos y aceptación de la familia.
- Las fichas firmadas no se sobrescriben. Se puede observar el error y registrar la conversación. Falta acordar cómo la familia reconfirma una corrección antes de habilitar la modificación de esos datos.
- Los requisitos documentales son los ya configurados por contrato; no se inventa una lista obligatoria.
- Se consulta el cronograma de cuenta. La chequera oficial queda pendiente de formato y numeración.
- No se habilita suspensión automática sin calendario de feriados confirmado ni flujo de rehabilitación de Caja. La regla acordada es 10 días hábiles, sin recargo y con rehabilitación exclusiva de Caja después de pagar vencidas. Los cobros sin imputar se distinguen de cuotas vencidas; no justifican una suspensión automática.
- Cambios de plan, bajas y cancelaciones no se ofrecen a Atención hasta definir cómo registrar la autorización del dueño.
- El seguimiento es presencial: no se configuran avisos por correo ni WhatsApp.

## Publicación

Primero revisión del servidor y después de la interfaz. Antes de aplicar migración o integrar a main se requiere autorización del dueño. No se cambiaron variables de Hostinger ni la base oficial durante la implementación. Tras la autorización: aplicar solo la migración 0019 de Atención, integrar servidor e interfaz y desplegar; activar el rol para los agentes que el dueño elija. Verificar con cuentas distintas, sin registrar cobros de prueba en la base oficial.

Numeración coordinada el 02/12/2026: 0018 queda reservada para ficha médica (PR #81 de Fran); Atención usa 0019. Este cambio no integra los PR #77/#81 ni aplica sus migraciones. Ambas ampliaciones se verifican juntas solo en PGlite.
