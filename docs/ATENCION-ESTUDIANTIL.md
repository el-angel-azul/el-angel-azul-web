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

## Interfaz y verificación local

Entrada: `/admin/#/admin/atencion`. Se cargan sus recursos únicamente al abrir el sector, antes de hidratar las colecciones antiguas del panel. El administrador conserva su panel general; un agente asignado a Atención entra directamente en su sector. Secciones: Inicio, Inscripciones, Pasajeros y Nueva ficha; cada pasajero tiene Datos y tutor, Cuenta y cuotas, y Seguimiento. Se muestran errores y reintentos sin afirmar un guardado que no fue confirmado.

Para recorrer con datos ficticios y acceso libre restringido a Atención: `PORT=3062 npm run dev -- --atencion`, abrir `http://localhost:3062/admin/#/admin/atencion`. Usa exclusivamente PGlite y claves ficticias locales; el acceso libre existe solo en ese adaptador de desarrollo enlazado a 127.0.0.1. Agrega una ficha pendiente ficticia para revisar y aprobar. Al reiniciar se pierde todo lo escrito en la prueba.

Comprobación del 02/12: `npm run check`, 296 pruebas en verde. En navegador local: aprobación completa de ficha ficticia, nota presencial atribuida, ficha aprobada vinculada al pasajero, consulta de 12 cuotas y saldo, tutor, seguimiento previo a aprobación, filtros sin resultados y apertura de la ficha desde un contrato. Revisión en escritorio y ancho móvil de 390 px: página sin desbordamiento horizontal, controles de 44 px y tablas con desplazamiento propio. Sin errores de consola durante el recorrido. El servidor incluye pruebas de aprobación con 24 cuotas, permisos, doble envío, conflictos, rollback, cobros sin imputar y paginación del historial.

Numeración coordinada el 02/12/2026: 0018 queda reservada para ficha médica (PR #81 de Fran); Atención usa 0019. Este cambio no integra los PR #77/#81 ni aplica sus migraciones. Ambas ampliaciones se verifican juntas solo en PGlite.
