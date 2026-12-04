# Verificación de producción

La referencia oficial indicada por el dueño es `kfjtvazbcaypzuethxav`. La última auditoría comprobó `main` en `c3b40e2`, coincidencia de hashes de los archivos públicos y respuestas 200 en Home, Admin y colegios y 401 en Config sin sesión. La entrega local posterior requiere una nueva comparación antes de cualquier publicación.

| Control | Evidencia exigida |
|---|---|
| Hostinger | Lectura del panel de Node con repositorio, rama, SHA, versión de Node, estado del último despliegue y horario. Comprobar los hashes públicos contra ese SHA. |
| Supabase | Acceso de lectura al proyecto indicado con permiso para listar migraciones, tablas, restricciones, RLS, privilegios y metadatos de almacenamiento. Si el conector carece de acceso, el dueño puede habilitar lectura en el proyecto correcto o proporcionar una exportación de estos metadatos sin filas personales ni secretos. No es necesaria una clave de servicio para este cotejo. |
| Variables | Verificar nombres, presencia y alcance por entorno desde Hostinger. No copiar, imprimir ni solicitar valores. Corroborar el proyecto efectivo mediante metadatos y comprobaciones no sensibles. |
| Autenticación del panel | El administrador abre una sesión de cada rol autorizado y se comprueba acceso a su menú, acciones de lectura, cierre y rechazo de rutas fuera del rol. |
| Portal | Familia ficticia autorizada, comprobación de pertenencia, estado de cuenta, documentos y revocación. Reutilizar un acceso de prueba vigente o pedir permiso para crear uno. |
| Automatizaciones | Inventariar tareas, remitente, verificación DNS, última ejecución y deduplicación. Usar entorno aislado para envíos y ejecuciones ficticias. |
| Seguridad y recuperación | Leer permisos de almacenamiento y políticas, verificar configuración TLS sin secretos, y probar restauración en un ambiente aislado. |

El conector de Supabase devolvió `MCP error -32600: You do not have permission to perform this action` en la auditoría original. Una respuesta 200 en colegios no demuestra cuál es el proyecto efectivo ni el estado del historial de migraciones.

## Evidencia local de la rama integrada

- La rama `agustin/integracion-pr83-circuito` conserva el cierre del viaje
  de 0052, incorpora la lista autorizada en 0072 y la asignación de perfiles
  existentes en 0073. PostgreSQL temporal verificó la actualización desde
  0051 con datos ficticios. Esa prueba fija lo que debe conservarse al
  cotejar una copia autorizada de la base oficial.
- El panel anterior puede seguir leyendo perfiles del servidor antes de
  0073. La versión nueva permite guardarlos desde Usuarios una vez aplicada
  la migración. Para validar la compatibilidad, cotejar nombre,
  habilitación y perfil de las cuentas existentes sin consultar claves.
- Una copia de la rama en el espacio de trabajo permite repetir la
  demostración con datos ficticios. Las pruebas locales no acreditan
  el SHA, las políticas, el historial de migraciones ni el respaldo
  recuperable del entorno oficial.
- El cotejo histórico de cobros y extractos está ensayado en copias
  aisladas. Para cerrar ese punto, comparar un respaldo operativo
  autorizado y los originales con el reporte agregado de diferencias.

### Migraciones de cuentas, catálogos y bajas

La secuencia local abarca 0001–0076. La prueba de 0074 comienza en el
esquema anterior, coteja las seis cuentas existentes y verifica el alta
de una nueva identidad con una credencial ficticia del entorno. La
suite de cuentas bancarias aplica 0075 desde el esquema 0074, conserva
una conciliación previa sin modificar sus campos y verifica la edición
del catálogo. La suite de Caja comprueba el enlace a los totales
conciliados.

0076 agrega el contexto de fecha a las nuevas revisiones de liquidación
de baja. La prueba de actualización conserva la fila anterior y verifica
que sus dos valores nuevos quedan vacíos. Chromium verificó dos
revisiones separadas por una reprogramación y cotejó las fechas en sus
PDF. La nueva versión del panel usa estas columnas al consultar
liquidaciones, por lo que 0076 debe estar aplicada antes de servir esa
versión en el entorno que se vaya a publicar.

Estas pruebas usan PostgreSQL temporal o PGlite. Para una publicación
futura, cotejar el historial del proyecto oficial y validar sus
políticas y datos de referencia en una copia autorizada.

### Cotejo de solo lectura del 04/12/2026

El conector volvió a denegar la lista de migraciones. El panel de
Supabase sí permitió consultar el proyecto `kfjtvazbcaypzuethxav`,
«El Ángel Azul - Pruebas», dentro de la organización El Ángel Azul.
Database → Migrations mostró «Run your first migration». Ese historial
vacío no permite determinar qué SQL se ejecutó manualmente.

Database → Tables mostró `contingentes`, `cuentas_pasajeros`,
`cuotas_pasajeros` y `liquidaciones_baja` en `public`. En las columnas de
`contingentes` figuraba `fecha_regreso` y no figuraban `cerrado_at` ni
`cerrado_por`, que requiere el cierre de la rama de desarrollo. Antes
de publicar, hay que reconciliar el historial y el esquema efectivo con
una copia autorizada. La consulta del panel fue de solo lectura.

El [inventario de solo lectura](COTEJO-ESQUEMA-0052-0076.sql) devuelve
61 comprobaciones agrupadas por migración. Incluye tablas, columnas,
índices válidos, restricciones validadas y RLS habilitado. PostgreSQL
temporal confirmó que todas pasan en 0076 y detectó tres diferencias
introducidas en esa copia: un índice eliminado, una restricción retirada
y RLS deshabilitado. Queda cotejar las definiciones de las políticas,
los privilegios, las transformaciones y el registro de migraciones.
La consulta del inventario completo en el proyecto oficial está pendiente.

La pantalla de políticas mostró RLS habilitado y Data API deshabilitada
para `contingentes`, `pasajeros`, `cuentas_pasajeros`, `cuotas_pasajeros`,
`liquidaciones_baja` y `admin_usuarios`. El indicador «Disabled» en la
tabla de metadatos corresponde a Realtime. Esta lectura no comprueba los
privilegios del usuario efectivo de Hostinger.
