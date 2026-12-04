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
