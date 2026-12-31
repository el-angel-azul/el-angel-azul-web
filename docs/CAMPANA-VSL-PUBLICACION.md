# Campaña VSL: preparación para Hostinger

## Cambio

Ruta nueva `/viaje-egresados/`, aislada del Home, la adhesión y el panel. Diseño aprobado en local: título blanco con VIAJE/VIDA rosa, video con play/pausa sin duración, formulario debajo sin botón intermedio, encabezado ni pie. Destinos: Camboriú, Carlos Paz y Bariloche. Formulario: viaje, colegio y contacto.

La integración sale de main `ab08250c`. No incorpora los PR pendientes de Franco. La migración nueva se reserva como **0094** porque las ramas abiertas ya reservan 0087–0093. El SQL se prepara en `supabase/pendientes/0094_consultas_campana_estudiantil.sql`: queda fuera del ejecutor secuencial para no ocupar números de Franco ni introducir huecos en las migraciones actuales. Se valida explícitamente en PGlite. Antes de integrar a main, acordar su registro definitivo en el historial; no debilitar la prueba de prefijos consecutivos ni incorporar migraciones ajenas.

## Guardado

`POST /api/public/campana/consultas` valida origen, tamaño, campos, autorización, antispam y límites. Guarda datos y versión del consentimiento en `consultas_campana_estudiantil`. Un reintento idéntico no duplica; reutilizar el identificador con datos distintos devuelve conflicto. No crea colegios, pasajeros, contratos, cuotas, reservas ni cobros. No envía WhatsApp ni email: el contacto posterior lo hace el equipo.

La tabla tiene RLS y ningún permiso público. No existe lectura pública de consultas. El equipo autorizado puede consultarla desde su acceso privado a la base; esta entrega no agrega una bandeja al panel.

## Video móvil

MP4 H.264/AAC 720p, aproximadamente 15 MB, procedente de la edición local del usuario. El servidor entrega `video/mp4`, longitud, HEAD y rangos HTTP 206/416, necesarios para reproducción móvil. No expone controles de duración o avance interactivo.

## Verificación

- Prueba HTTP/PGlite: página y recursos, MIME/rangos del video, rechazo de origen ajeno, consentimiento ausente, destino/teléfono inválidos, guardado, reintento y conflicto. Solo datos ficticios.
- Vista móvil 390 × 844 sobre la aplicación integrada: video reproduciendo con readyState 4, pausa y duración oculta; tres pasos completos y confirmación de guardado en base ficticia. Sin desbordamiento.
- El contraste específico de esta campaña se prueba sin alterar el diseño del resto del sitio.

Control final completo: `npm run check`, 854 pruebas; 792 aprobadas, 0 fallidas y 62 omitidas por requerir PostgreSQL/lector Excel del entorno CI.

## Estado de publicación

**Sin publicar. Sin escrituras en la base oficial.** La inspección de Hostinger muestra Git desconectado y último despliegue `ab08250c` del 23/12/2026. La revisión automática bloqueó la reconexión por requerir autorización específica para el vínculo persistente Hostinger–GitHub.

Para publicar: autorizar reconexión al repositorio `el-angel-azul/el-angel-azul-web`, integración a main y aplicación exclusiva de `0094_consultas_campana_estudiantil.sql` en El Ángel Azul - Pruebas (`kfjtvazbcaypzuethxav`). Aplicar solo esta migración tras comprobar que no exista; no aplicar las pendientes de otras ramas. Comprobar en el dominio final la página, el video y una consulta ficticia identificada, sin mensajes ni cobros.

La revisión automática también rechazó el push de la rama a GitHub por requerir autorización explícita de ese destino de código. La rama solo existe localmente y no se abrió PR.
