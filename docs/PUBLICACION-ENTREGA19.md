# Publicación de la entrega local — 05/12/2026

Rama de preparación: `agustin/publicacion-etapa19`. Integra la entrega
`d320c26` con `origin/main` publicado `ff229ca`, conservando el circuito
ficticio, la identidad documental, Caja y cierre del viaje. No modifica
la rama principal ni acredita un despliegue.

## Cambios adicionales revisados

- Adaptación del ajuste de Franco `038f672`: fecha de corte en hora argentina
  y singular de filas, conservando la proyección permitida y la validación
  estricta de fechas de esta entrega.
- Los ajustes de sesión y reintento de mora `15478c0` y `515f1cb` ya tenían
  equivalentes en la entrega; no se reemplazaron sus implementaciones.
- Formulario corto de tutor con tipo documental del pasajero: DNI,
  Pasaporte, LC y LE; mantiene DNI como valor inicial y compatibilidad previa.
- Adaptación de `20812c0`: Consultas representa los datos vacíos con «—»;
  Operaciones confirma el guardado y distingue autorizar de volver a autorizar,
  conservando huella, reintento, idempotencia y exportación de la implementación local.
- Versiones de los recursos cambiados actualizadas en todos los HTML de
  entrada. Los módulos nuevos mantienen las rutas y permisos existentes.
- Se conserva la preparación de PostgreSQL temporal y Excel de la rama de
  QA para GitHub Actions. Las herramientas de prueba se instalan fuera del
  proyecto y no usan credenciales ni bases externas.

## Condición previa obligatoria de base

Proyecto autorizado como oficial: `kfjtvazbcaypzuethxav`, El Ángel Azul - Pruebas.
En la lectura del panel de Supabase de hoy, `contingentes` tenía diez columnas
y carecía de `cerrado_at` y `cerrado_por`. La pantalla de migraciones mostraba
«Run your first migration»: el historial no acredita los SQL aplicados a mano.
Se ejecutaron SELECT de metadatos, sin leer filas personales ni ejecutar DDL,
migraciones o escrituras de datos de negocio. El editor guardó una consulta
privada de inspección. Una primera sustitución parcial del texto produjo
ERROR 42601; se corrigió la selección del editor y el SELECT posterior respondió.

El cotejo devolvió PostgreSQL 17.12 (`server_version_num=170012`). Confirmó
presentes las tablas de los prerrequisitos 0035/36/37/39/41/42/43/44/46/47/51.
Todos los marcadores consultados de 0052/53/54/55/56/57/58/59/67/69/70/71/72/
73/74/75/76/77/78 resultaron ausentes, incluidas las nuevas columnas de tutor.
No se infieren privilegios, políticas completas ni definiciones de índices
por la mera presencia de una tabla.

La rama añade los archivos 0052–0078 frente a main. Esto no prueba que todos
estén ausentes en el esquema real ni permite aplicarlos sin cotejo. Es preciso:

1. Obtener respaldo recuperable autorizado y cotejar el esquema efectivo.
2. Verificar también los prerrequisitos anteriores: oportunidades/actividad
   (0035), reuniones (0036), propuestas (0037), logística (0039), proveedores
   y reservas (0051). El listado de tablas de una pantalla no sustituye ese
   inventario completo.
3. Aplicar únicamente SQL ausentes y expresamente autorizados, en orden.
   Ante una migración parcial o una definición incompatible, frenar y
   preparar una reconciliación específica; no sobrescribir su historial.
4. La 0078 exige PostgreSQL 15 o posterior y rechaza vínculos heredados de
   tutor incompatibles; no corregirlos automáticamente para forzar el despliegue.
5. Comprobar metadatos posteriores antes de servir el código nuevo.

El inicio del servidor no aplica migraciones. Puede registrar historial de
mora si su bandera ya está activa y reintentar correos pendientes si el
proveedor ya está configurado. No cambiar banderas, reglas ni series para
publicar. Los recargos continúan como proyección, sin devengo automático.

## Aceptación y límites

Conservar las 251 filas de auditoría: 210 verificadas localmente, 36 parciales
y cinco faltantes. Las reglas comerciales, fuentes originales y aceptaciones
operativas abiertas siguen en PENDIENTES-Y-PRERREQUISITOS.md. Esta publicación
no convierte esas 41 condiciones en funcionalidades terminadas.

Validación del dominio tras autorización: identidad del SHA en Hostinger,
Home/colegios HTTP 200, CONFIG sin sesión HTTP 401, acceso del administrador,
menú por perfil y lecturas de Productos, Reservas, Proveedores, cuentas,
Caja, Atención y Operaciones. No crear cobros, pasajeros, vínculos ni correos
reales como parte de esa comprobación.

## Evidencia de esta preparación

- `npm run check` con `EAA_XLSX_PATH` local: 721 casos, 703 aprobados,
  18 omisiones condicionales, cero fallos. Log:
  `/private/tmp/eaa-publicacion-check-final.log`.
- Chrome sobre la rama consolidada: tutor tipado, espacio administrativo,
  directorios y Operaciones aprobados. La primera pasada integral detectó
  el selector anterior del checkbox que cambió su texto en Operaciones;
  se adaptó el selector accesible y la repetición del recorrido completo
  aprobó 5/5 escenarios, conservando grupo, cuentas, portal y cierre.
  Logs: `/private/tmp/eaa-publicacion-chrome-final.log` y
  `/private/tmp/eaa-publicacion-alta-final.log`.
- Agentes: perfiles/acciones 13/13; auditoría API 10/10 y PostgreSQL
  temporal 10/10; Excel y respaldo/0078, siete comprobaciones dirigidas.
- La ejecución general previa sin la variable del lector de Excel falló
  en dos pruebas por configuración ausente; la ejecución final incorpora
  esa dependencia local. No se ocultaron ni retiraron esas pruebas.
- No se reejecutaron las 49 suites anteriores completas; el alcance de
  esta repetición está limitado a las cinco suites afectadas. Se preserva
  la evidencia anterior de la entrega 19 sin atribuirla a un SHA nuevo.
