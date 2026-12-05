# Pruebas y medición de avance

Los resultados y el conteo de este documento corresponden a la línea base. La actualización se registra en el [seguimiento de finalización](AUDITORIA-INTEGRAL-ESTADO-ACTUAL.md#seguimiento-de-finalización).

`npm run check`: 354 aprobadas, 0 fallas, sintaxis correcta. `npm run test:e2e`: 18/22 suites verdes usando Chrome y PGlite. Se usó Playwright ya instalado en caché con `NODE_PATH`. El primer intento devolvió `Cannot find module 'playwright'`; el segundo requirió habilitar el puerto de loopback por `listen EPERM: operation not permitted 127.0.0.1`. No se instalaron dependencias ni se usaron datos reales.

| Suite con falla | Observación reproducida |
|---|---|
| admin-workspace | 79/81. Exportación pide `Indicá la copia local verificada de la biblioteca existente con E2E_XLSX_PATH`. Auditoría: `locator.click: Timeout 8000ms exceeded`, buscando el enlace “Consultar auditoría”. |
| alta-presencial | `locator.check: Timeout 8000ms exceeded`. El test selecciona plan cuando el radio aún no está visible en la carga guiada. |
| caja | Registro y recibo iniciales pasan. `locator.click: Timeout 8000ms exceeded` buscando Guardar dentro del bloque de anulación del cobro ficticio. |
| operaciones | `AssertionError [ERR_ASSERTION]`. El resumen esperado `['Villa Carlos Paz 2027','1','3']` produjo `[]`. El test se detiene antes de logística. |

Una copia temporal de `alta-presencial.e2e.js` esperó el primer paso, completó solo los campos visibles y avanzó tres veces antes de seleccionar plan. Resultado 5/5. Partió del contrato 66727, verificó el registro `admin_manual`, aprobación, contrato individual, chequera, cobro, comprobante, cierre con arqueo exacto y lectura desde el portal. Se conserva [la salida de la prueba](auditoria-evidencia/alta-presencial.log). La suite original del repo sigue requiriendo el ajuste de recorrido.

## Recorrido de 38 pasos

Las pruebas ejecutadas usan fixtures separados. **Pasó por tramo** acredita la conducta en su suite, **parcial** acredita un subconjunto, **pendiente** significa que no se acreditó el caso exacto. Se registra falla textual donde hubo un error reproducido.

| # | Esperado | Obtenido | Evidencia, error o dependencia |
|---|---|---|---|
| 1 | Crear colegio | Pasó por tramo | `colegios.e2e.js` conserva altas al recargar. |
| 2 | Registrar reunión | Pasó por tramo | `comercial.e2e.js` completa reunión de oportunidad. |
| 3 | Asignar vendedor | Parcial | Suite Comercial utiliza vendedor. Falta verificar alta y reasignación a otra cuenta. |
| 4 | Crear producto estudiantil | Pasó por tramo | `business-directory.e2e.js` crea, edita y recarga. |
| 5 | Crear propuesta | Pasó por tramo | `comercial.e2e.js` autoriza, imprime y liga contrato. |
| 6 | Definir tres financiaciones | Pasó por tramo | `demo-estudiantil.test.js` compara tres planes. |
| 7 | Crear contrato grupal | Pasó por tramo | `comercial.e2e.js` cierra propuesta con contrato ligado. |
| 8 | Registrar dos suscriptores | Parcial | Servicio y migración 0021. Falta constancia de ingreso manual de ambos en el mismo ejercicio. |
| 9 | Asignar número grupal | Parcial | Se usan números persistidos en demo y contrato Comercial. Sin carrera concurrente específica demostrada. |
| 10 | Registrar contrato firmado | Parcial | `documentos.e2e.js` prueba carga y acceso al archivo. Falta unificar la prueba documental con validación de firma grupal. |
| 11 | Habilitar inscripciones | Pasó por tramo | `inscripcion-contrato.e2e.js` habilita, pausa y renueva enlace. |
| 12 | Inscribir presencialmente | Pasó al repetir | Se adaptó el recorrido temporal a los cuatro pasos y se verificó el registro. |
| 13 | Inscribir online | Pasó por tramo | `inscripcion-contrato.e2e.js` guarda ficha firmada vinculada al grupo. |
| 14 | Validar las dos fichas | Parcial | Suites de Inscripción, Tutores y panel ejercitan validación. Falta probar ambas fichas juntas. |
| 15 | Número de cliente | Pasó por tramo | Pruebas de Atención con base PGlite y esquema 0020. |
| 16 | Contrato individual | Pasó por tramo | Pruebas de Atención y creación vinculada a adhesión. 0020. |
| 17 | Elegir planes distintos | Parcial | Fixture de tres planes y selección en fichas. Falta comparar dos altas simultáneas del mismo contrato. |
| 18 | Generar cuotas | Pasó por tramo | `cuentas.e2e.js` genera dos cuotas exactas y verifica saldo. |
| 19 | Generar chequeras | Pasó por tramo | `portal.e2e.js` descarga PDF en móvil. `atencion-mora.e2e.js` consulta chequera. |
| 20 | Abrir Caja | Pasó por tramo | `cash-register.test.js` y tramo inicial de `caja.e2e.js`. |
| 21 | Cobrar presencial | Pasó por tramo | `caja.e2e.js` registra cobro y emite recibo antes del fallo posterior. |
| 22 | Registrar transferencia | Pasó por tramo | `cash-register.test.js` y envío de comprobante en `portal.e2e.js`. |
| 23 | Verificar transferencia | Pasó por tramo | `portal.e2e.js` comprueba vinculación con transferencia conciliada. |
| 24 | Emitir recibos | Pasó por tramo | `caja.e2e.js` registra y consulta recibo. |
| 25 | Cuenta individual | Pasó por tramo | `cuentas.e2e.js` y `student-accounts.test.js`. |
| 26 | Cuenta grupal | Pasó por tramo | `demo-estudiantil.test.js` verifica total grupal. |
| 27 | Segundo vencimiento | Parcial | Monto alternativo en chequera, sin prueba de nuevo cargo aplicado. |
| 28 | Morosidad | Pasó por tramo | `student-delinquency.test.js` y `atencion-mora.e2e.js`. |
| 29 | Pérdida del plan | Pendiente | Se prueba suspensión y rehabilitación. Falta transición contractual y alcance confirmado. |
| 30 | Refinanciar | Pasó por tramo | `refinanciacion.e2e.js` y `student-refinancing.test.js` conservan pagos. |
| 31 | Procesar baja | Pasó por tramo | `bajas.e2e.js` registra solicitud, resolución y devolución. |
| 32 | Calcular liberados | Pasó por tramo | `liberados.e2e.js` y `student-benefits.test.js` con regla ficticia. |
| 33 | Cerrar Caja | Pasó por API | `cash-register.test.js`. La suite de Caja se detuvo, pero el alta presencial adaptada cerró la caja y comprobó el arqueo. |
| 34 | Arqueo | Pasó por API | `cash-register.test.js` compara diferencias por moneda. |
| 35 | Crear contingente | Pasó por tramo | `academico.e2e.js` verifica salidas compartidas entre grupos. |
| 36 | Asociar pasajeros | Pasó por tramo | `academico.e2e.js` persiste asignación individual. |
| 37 | Control previo | Parcial | Hay servicio y rutas. `operaciones.e2e.js:60` difiere en resumen, queda sin validar el tramo visual completo. |
| 38 | Finalizar viaje | Pendiente | Se comprueba desactivación de salida en Académico. Falta flujo integral de finalización. |

## Avance

Los estados se cuentan por renglón de la matriz. Implementación de algún alcance = (verificada + implementada sin verificar + parcial + solo interfaz + desconectada) / total. Implementación completa declarada = (verificada + implementada sin verificar) / total. Preparación por controles locales = verificada / total como referencia conservadora, sin homologación de producción. Las filas tienen el mismo peso para describir cobertura y no para determinar riesgo. Una brecha financiera crítica impide usar una proporción alta de cobertura como habilitación operativa.

- Completa y verificada: 118 de 251.
- Implementada sin verificar: 35 de 251.
- Parcial: 88 de 251.
- Solo interfaz: 0 de 251.
- Desconectada: 0 de 251.
- No implementada: 10 de 251.
- Bloqueada: 0 de 251.
- Alguna implementación: 96.0%. Alcance completo acreditado por código o prueba: 61.0%. Evidencia funcional local: 47.0%. Preparación operativa de producción: sin medición válida.

| Área | Secciones | Filas | Verificadas localmente |
|---|---|---:|---:|
| Comercial | B, C | 26 | 13 (50.0%) |
| Administración | A, D | 28 | 9 (32.1%) |
| Atención al Cliente | E, L | 29 | 17 (58.6%) |
| Finanzas | F, G, H, J, K, M | 86 | 48 (55.8%) |
| Caja | I | 16 | 12 (75.0%) |
| Operaciones | N | 16 | 6 (37.5%) |
| Portal del tutor | O | 16 | 8 (50.0%) |
| Reportes | P | 19 | 2 (10.5%) |
| Seguridad | A | 11 | 2 (18.2%) |
| Migración | Q | 15 | 2 (13.3%) |

Seguridad toma Arquitectura general como aproximación y comparte filas con Administración. El total general se calcula con la matriz, sin sumar los departamentos solapados.

## Reejecución de las cuatro suites observadas

| Suite | Causa identificada | Comprobación de seguimiento |
|---|---|---|
| Alta presencial | El test pedía el plan antes del paso correspondiente | Chrome recorrió los cuatro pasos y verificó en PGlite el alta, la revisión, el cobro y el recibo del portal. |
| Caja | El test buscaba un botón genérico Guardar. El formulario vigente exige Confirmar anulación | Chrome verificó anulación, historial, arqueo, corrección posterior al cierre y deuda coincidente. |
| Panel | Faltaba la biblioteca Excel local. También cambiaron la ruta visible de Auditoría y el momento de medir Pasajeros | Con la biblioteca existente y el menú vigente, 81/81. Se validaron las columnas del Excel descargado, el filtro real de Auditoría y el ancho tras cargar la tabla. |
| Operaciones | La prueba esperaba un enlace que las tarjetas ya no tienen. Podía leer el resumen anterior mientras cambiaba el filtro | Tras esperar que desapareciera la tarjeta excluida, se comprobaron 1 salida y 3 pasajeros en Villa Carlos Paz, permisos, documentos privados e historial logístico. |

Pruebas Node del seguimiento: 357/357. La proyección del segundo vencimiento agrega tres casos entre pruebas unitarias e integración. Se usaron PGlite, importes y fechas ficticios.

La ejecución completa de seguimiento cerró con 22/22 suites de Chrome. La
repetición de Operaciones con captura de pantalla pasó 3/3.


## Integración local de las etapas 12 y 13 — 04/12/2026

La matriz mantiene251 requisitos:210 verificados,36 parciales y5 faltantes.
Cierre de etapa 13:540 casos,530 aprobados,10 condicionales de PG,0 fallos; Chrome 36/36
más administrador 87/87 repetido tras ampliar las aserciones. Runtime de la
demo472dfef en http://localhost:52441/admin/. Fuente 83acc17 adaptada por bloques,
sin reemplazar la copia original ni los cambios posteriores de la rama local.

Logs en /private/tmp: eaa-etapa13-check-cierre.log, eaa-etapa13-chrome-final.log,
eaa-etapa13-admin-final.log y eaa-etapa13-restauracion-postgres.log.
Finanzas/Caja PG temporal 3/3: eaa-dbbff4f-finanzas-postgres.log. Inventario
0052–0077 de 91 objetos y 26 versiones; upgrade/restore PG 2/2 y PGlite 2/2.
La etapa12 añadió panel JSON de revisiones/contratos; sus 12 casos de PG temporal
están en eaa-etapa12-postgres.log, sin sumarlos como requisitos nuevos.

Se conservan dos pasajeros/planes/cuentas/chequeras, arqueo y logística después
del cierre del mismo grupo. El inventario incluye pruebas negativas de drift,
sin afirmar que comprueba toda la semántica de las migraciones. Los otros
condicionales de PG conservan evidencia previa; no se afirma que todos se
repitieron en esta tanda. No producción, fuentes reales aceptadas ni recargos.


Cierre de etapa 14: **563 casos, 550 aprobados, 13 condicionales omitidos, cero fallos**;
/private/tmp/eaa-etapa14-check-final.log. Los trece condicionales se distinguen
de los casos ejecutados con flag PG: 19/19, con ocho casos nativos y once
fixtures PGlite. Cuatro de los omitidos generales tienen cobertura nativa de
esta tanda; los nueve restantes conservan su evidencia anterior.

Chrome completo antes del fix de bucket: 38/38 suites. Tras el fix final de
bucket/DTO y las aclaraciones, se repitieron firmas, bundle, importaciones,
numeraciones, revisiones y portal: 6/6. Logs /private/tmp/eaa-etapa14-chrome.log
y /private/tmp/eaa-etapa14-chrome-final.log. No se presenta todo el agregado
anterior como repetido tras cambios que solo afectaron esas seis suites.
Pruebas de regresión del agente:27 HTTP y 8 reenvíos, más 11 bundle antes de
ensamblar; los casos nuevos de metadata también están en la general final.

Código 1ff3cd4, demo congelada en /private/tmp/eaa-demo-entrega-etapa14,
http://localhost:58963/admin/. Revisión visual a 1440/390 píxeles sin
desbordamiento ni errores de página; capturas /private/tmp/eaa-etapa14-importaciones-1440.png
y /private/tmp/eaa-etapa14-importaciones-390.png. Se conservan las demos
anteriores, incluida 52441. No producción, datos reales, migraciones nuevas,
correos, recargos, pushes ni merges a main. La auditoría sigue abierta con
251 requisitos originales y 41 pendientes; no se declara completo el sistema.


## Etapa 15 — diagnóstico JSON verificable, 04/12/2026

Código de la etapa 8a3a1fd; demo congelada independiente en
/private/tmp/eaa-demo-entrega-etapa15, http://localhost:64070/admin/.
No se reemplazaron fuentes, ramas de Franco ni demos previas.

Numeraciones, contratos y revisiones conservan sección, posición original
del registro (desde 1) y campo permitido. El índice de una cuota entre
corchetes empieza desde 0 y no equivale a la línea física del JSON. El
panel lo explica. Un error SQL señala registro cuando no demuestra qué
campo falló. No aparecen nombres, documentos, contactos, valores del
archivo ni texto SQL en los diagnósticos.

Se corrigieron dos errores durante la revisión cruzada: una validación de
totales podía conservar el campo de un crédito anterior; un contexto mutable
podía cambiar de fila durante un await. Los errores globales y de replay no
culpan a la última fila. Un validador compartido sin código propio mantiene
su posición segura, status HTTP previo y mensaje genérico. CSV conserva
su contrato anterior. No cambian fuentes, hashes ni manifests.

API, CLI y descarga JSON comprobadas con fallos tardíos y rollback; la última
copia exitosa permanece idéntica después de un rechazo. La CLI conserva
permisos 0600 y el informe coincide con stdout. En escritorio y móvil no
hay desbordamiento. Capturas revisadas en /private/tmp:
eaa-etapa15-diagnostico-revisiones-390.png y las variantes por modo/ancho.

Evidencia de la etapa:
- General: 584 casos, 571 aprobados, 13 condicionales omitidos y cero fallos.
  /private/tmp/eaa-etapa15-check-final.log. La primera ejecución sin permiso
  de servidores locales quedó esperando; se detuvo solo esa tanda propia y
  no se cuenta como aprobada.
- Chrome: 39/39 suites completas; /private/tmp/eaa-etapa15-chrome.log.
  Incluye el circuito del mismo grupo hasta el cierre. Diagnósticos dirigidos
  1/1 suite con tres modos: eaa-etapa15-diagnosticos-chrome-registro.log.
  El primer intento tuvo un error del test al contar el login como escritura
  de importación; se corrigió la línea base después del login.
- API final y transporte: 13/13; eaa-etapa15-api-final.log.
  CLI y transporte de la tanda anterior: 8/8; eaa-etapa15-cli.log.
- Tanda con flag PG: 30/30, mezcla pruebas PGlite con casos nativos de
  concurrencia; eaa-etapa15-postgres.log. Contratos nativos por separado:
  5/5 contando el contenedor y sus cuatro subpruebas;
  eaa-etapa15-contratos-postgres.log. No se presenta todo el agregado como
  ejecución nativa. Los demás condicionales conservan evidencia previa.
- Auditoría íntegra: 2/2; eaa-etapa15-auditoria.log.

251 requisitos originales: 210 verificados, 36 parciales y cinco faltantes.
Q14 conserva estado parcial por aceptación de originales. No hubo nuevas
migraciones, producción, servicios reales, correos, recargos, push ni main.

Siguiente tramo aislado: recuperación de sesión en Auditoría/Importaciones,
solicitudes históricas de tutor sin verificación automática y validación pura
del arqueo de turnos completos. No se presentan como importación operativa
terminada ni como funciones incluidas en esta demo congelada.


## Etapa 16 — sesión de Configuración y solicitudes históricas de tutor

Código 8d4c173, demo congelada /private/tmp/eaa-demo-entrega-etapa16,
http://localhost:49860/admin/. Las demos 64070, 58963 y anteriores se
conservan. La copia fuente permanece en 83acc17 con su edición local de
DECISIONES-PENDIENTES intacta. Sin push ni merge a main, despliegue,
Supabase, datos reales ni correos. No se añadieron migraciones: el esquema
local continúa hasta 0077. Recargos automáticos siguen desactivados.

Cambios integrados y límites:
- Administración: 8573b17→1b04b10. Auditoría e Importaciones tratan 401
  antes de JSON/blob, vuelven al login y recuperan su función al reingresar.
  Solo el montaje vigente puede perder sesión o descargar; respuestas
  tardías se cancelan. Los 403 conservan su tratamiento y no revocan sesión.
- Históricos: c484940→cd7b84e y 2940e1a→bc87efd. Solicitudes de tutor
  explícitas se ensayan únicamente en otra copia; quedan pendientes, con
  identidad/contacto, aceptación declarada, fecha y procedencia originales.
  No se crean responsables, vínculos, verificaciones, invitaciones ni
  sesiones automáticamente. La aceptación declarada no verifica identidad.
- El circuito normal de revisión exige confirmar identidad/autorización;
  recién después permite invitación y portal propios. Servidor verificado
  con PGlite y PostgreSQL temporal. Replay coteja el estado pendiente inicial;
  si luego hubo revisión legítima, rechaza sin revertirla ni borrar vínculos.
- Root integra el modo en Configuración → Importaciones, con el mismo
  componente/diseño. La descarga conserva archivos y DB compatibles; el
  origen sigue intacto. Un error conserva la última copia exitosa. Auditoría
  solo devuelve lote/contadores tipados, nunca el expediente familiar.
- Finanzas: dac700f/65a3799→879c9f2/9616d02. Validador PURO de la fuente
  completa de un turno cerrado, con BigInt, tasas originales y arqueo por
  moneda/unidad al cierre. Orden explícito original resuelve empates; no se
  infiere del orden del archivo. Correcciones posteriores conservan el
  arqueo. Todavía NO importa el turno ni verifica sus FK o completitud
  documental. Falta el coordinador de varios pasajeros, Turismo y bajas.
- Prueba cruzada b02e2af→54aeaeb: barreras PostgreSQL en ambos órdenes de
  replay y revisión normal. Revisión y vínculos legítimos permanecen intactos.

Evidencia consolidada:
- General: **608 casos, 592 aprobados, 16 condicionales omitidos, cero
  fallos**; /private/tmp/eaa-etapa16-check.log.
- Chrome completo: **41/41 suites**, eaa-etapa16-chrome.log. Incluye el
  grupo ficticio hasta el cierre, el ensayo de tutor y siete escenarios de
  recuperación de sesión. En el primer dirigido la expectativa textual del
  test de tutor pedía otra redacción equivalente; se corrigió la aserción,
  no el comportamiento. Ese intento fue 3/4 y no se cuenta aprobado.
- Tutor dirigido: 1/1, eaa-etapa16-tutores-chrome.log. Exportación tardía del
  bundle ahora espera cancelación real, no lectura completa de un cuerpo
  cancelado; conserva la prueba de cero descargas tras logout.
- Helper de tutores: seis aprobadas y una omisión condicional en PGlite,
  eaa-etapa16-tutores.log; siete/siete en PostgreSQL temporal,
  eaa-etapa16-tutores-postgres.log. Concurrencia con revisión normal 2/2
  nativas, eaa-etapa16-tutores-review-postgres.log. No todos los condicionales
  de la general se repitieron aquí; se conserva la evidencia anterior.
- API tutores: 3/3, eaa-etapa16-tutores-api.log. Auditoría segura 9/9,
  eaa-etapa16-auditoria.log. Diagnóstico común/transporte 11/11,
  eaa-etapa16-diagnosticos.log. Validador puro de Caja 10/10,
  eaa-etapa16-caja.log. Son subconjuntos de la general, no requisitos nuevos.
- Auditoría/guardas documentales: 14/14, eaa-etapa16-docs.log.
- Capturas revisadas 1440/390: /private/tmp/eaa-etapa16-tutores-1440.png
  y /private/tmp/eaa-etapa16-tutores-390.png; sin desbordamiento. Demo
  comprobada: /admin/ 200 y capability tutores=true con respuesta 200.

Se conservan los **251 requisitos: 210 verificados, 36 parciales y cinco
sin implementar**. No se cierran Q06/Q09/Q14 por fixtures ficticias ni se
afirma que lo único pendiente sean decisiones del dueño. Faltan fuentes
aceptadas y desarrollo técnico identificado en el mapa de prerrequisitos.

Continuidad aislada, fuera de esta demo: recuperación de sesión en Cuentas
financieras/Sucursales (reproducción antes de editar), contexto de Caja en
reconstrucción financiera antes de un coordinador completo e inventario de
referencias de catálogo en respaldos. Sin red para descargar recursos
externos ni nuevos comportamientos comerciales.


## Etapa 17 — sesiones, respaldo del catálogo y contexto de Caja

Código ecdb582, demo congelada /private/tmp/eaa-demo-entrega-etapa17,
http://localhost:57459/admin/. La demo 49860 y las anteriores se conservan.
La fuente 83acc17 continúa intacta, incluida su edición local de
DECISIONES-PENDIENTES.md. Ningún push, merge a main, Supabase, dato real,
despliegue ni correo. Sin migraciones nuevas: se mantiene hasta 0077.

Integración por deltas y revisión cruzada:
- Catálogo: 466dd36/1719c59 → 67ce9a5/8d4efb4. Galería API exige medio y
  relación del mismo paquete; faltantes o medios ajenos impiden exportar y
  restaurar. ASSETS y UUID API en mayúsculas respetan la validación normal
  sin cambiar el JSON original. Bytes, hashes y formatos v1/v2 conservados.
  Recursos del sitio/HTTPS/videos se cuentan como NO empaquetados, sin
  revelar rutas ni descargarlos. El panel aclara el alcance del respaldo.
- Sesión: 51938a4/e214878 → e46727d/9ee645f. Bancos, directorios (incluida
  Agencia/Reservas), Usuarios y diagnóstico tratan 401 vigente antes de
  JSON. Respuestas viejas se cancelan y no actúan sobre otra ruta/sesión,
  aunque el DOM anterior siga conectado mientras carga un módulo lazy.
  GET/POST, 403, borradores, reingreso y guardado único tardío verificados.
  En app.js solo cambia loadAdminSystemStatus, sin reemplazar trabajo ajeno.
- Caja: 958378c/a90b824 → 0acb811/34f4ebf. Extensión INTERNA de revisiones
  inserta sesión/divisa originales en el cobro; exige contexto/hash completo,
  reserva propietaria y sesión cerrada exacta. El primer review detectó
  que redondear timestamps permitía +1µs; se corrigió para comparar micros.
- 40178b6/e286bb4 → d44a091/1aac42e. La revisión independiente encontró
  que un cobro de otro pasajero podía contaminar una sesión sin fallar el
  replay de la primera historia. Ahora coteja TODOS los movimientos
  materializados de esa sesión contra el subconjunto declarado: extra,
  alteración o metadata ajena rechaza, sin reparar ni congelar los hijos
  todavía pendientes. Control positivo admite luego otro hijo legítimo.
- Esta extensión no es el importador completo. En la demo sigue rechazando
  acreditaciones, anulaciones, correcciones y bajas dentro del contexto
  nuevo de paquete; el modo independiente anterior conserva su soporte.
  El coordinador más amplio da6f28f permanece en copia aislada para revisión,
  sin API/UI y con dos casos aún pendientes (mapeo de banco ARS de hija y
  movimientos posteriores a la decisión de baja). No se declara cerrado Q09.

Evidencia consolidada:
- General: **623 casos, 606 aprobados, 17 condicionales omitidos, cero
  fallos**; /private/tmp/eaa-etapa17-check.log.
- Chrome: **43/43 suites completas**; /private/tmp/eaa-etapa17-chrome.log.
  Incluye el grupo único hasta su cierre y las nuevas pruebas de sesión.
  Dirigidas Bancos/directorios/bundle 4/4: eaa-etapa17-chrome-dirigido.log.
- El primer dirigido de Usuarios/Perfiles fue 2/3 por error del test, y la
  repetición intermedia 0/1; no se cuentan aprobados. Playwright de raíz usa
  1.66 alpha; el agente usó inicialmente 1.49. Con times:1, el alpha retiraba
  interceptores mientras otra ruta seguía retenida. El test ecdb582 mantiene
  handlers hasta finalizar y los retira explícitamente, sin ocultar errores
  ni cambiar producto. Pasó en la general Chrome con la versión de raíz.
- Contexto/TDD: 10 aprobadas y una omisión condicional en PGlite,
  eaa-etapa17-caja-contaminacion.log; 11/11 con PostgreSQL temporal,
  eaa-etapa17-caja-contaminacion-postgres.log. Las 11 son nativas en esta
  selección; no confundirlas con la selección mixta de abajo.
- Bundle + catálogo + revisiones/contexto, antes del refuerzo de contaminación:
  31 casos, 29 aprobados y dos condicionales; eaa-etapa17-integracion.log.
  Contexto/revisiones con flag PG 16/16 mezcla fixtures nativos y PGlite;
  eaa-etapa17-contexto-postgres.log. No se afirma que todos sean nativos.
- TDD independiente del agente: control positivo y cinco contaminaciones
  antes del fix daban 1 pass/6 fail contando contenedor; después 7/7 tanto
  en PGlite como PG. La prueba no repara alteraciones externas al SAVEPOINT.

La auditoría mantiene **251 requisitos: 210 verificados, 36 parciales y
cinco faltantes**. El mapa de prerrequisitos declara ahora otras brechas
técnicas reales que no son decisiones del dueño: nacimiento/tipo documental
en altas históricas y reconstrucción as-of del estado al corte.

Continuidad aislada: Históricos entregó beff6af/28ff384 para revisión
(nacimiento y tipos, todavía fuera de la demo); Administración desarrolla
lector as-of estricto sin tocar el previsualizador; Finanzas continúa el
coordinador completo y el mapeo bancario. Ninguna de esas tareas se cuenta
como integrada o verificada en esta entrega. Recargos siguen apagados.

Actualización del tramo siguiente, todavía NO integrado: la rama privada de
Caja entregó da6f28f → dce8653 → 5a4d080. El mapeo ARS de acreditación de
hija/global ya tiene pruebas privadas y un review encontró/corrigió el
rango de fecha bancaria respecto del cobro/registro. Esos resultados no se
suman a la entrega 17. Sigue pendiente el cotejo as-of de actividad posterior
a la decisión de baja, sin inventar política de mora. DOB/tipos también
permanecen aislados para revisión. La demo verificada se conserva.
