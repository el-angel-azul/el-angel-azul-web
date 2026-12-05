# Auditoría integral de El Ángel Azul

**Corte inicial: 4 de diciembre de 2026.** Código publicado auditado: `c3b40e2`. Las secciones numeradas describen el corte inicial. El [seguimiento](#seguimiento-de-finalización) documenta las correcciones y la evidencia posterior.

## Entrega local vigente

La matriz conserva los **251 requisitos originales**: **210 verificados en
local, 36 parciales y 5 sin implementar**. La rama de entrega es
`agustin/paralelo-etapa2`; conserva las adaptaciones revisadas de Franco y
la prueba del mismo grupo ficticio hasta el cierre del viaje.

La entrega local verificada es 00753fa (etapa 19): identidad documental,
UUID, revisión de tutores y portal, contraste de saldos al corte y paquete de
Caja sobre otra copia, además del trabajo anterior de Franco y el circuito integral.
Demo: http://localhost:53135/admin/, libre y con datos ficticios.
General final: 720 casos, 702 aprobados y 18 omisiones condicionales; cero fallos.
Chrome: 49/49 suites. La consolidación de etapa 19 al final detalla fallos,
correcciones, pruebas dirigidas y límites. Esquema local hasta 0078, sin
migraciones remotas, recargos automáticos ni correo habilitados. Fuentes y
demos anteriores permanecen intactas. Los 41 pendientes siguen explícitos;
esta entrega no equivale a sistema completo ni aprobación de producción.

Los estados actuales están en [la matriz](AUDITORIA-MATRIZ.md) y la
evidencia acumulada, en [el seguimiento](#seguimiento-de-finalización).
Las secciones numeradas de abajo conservan el corte inicial para no
perder la comparación con el estado auditado. El
[mapa de pendientes y prerrequisitos](PENDIENTES-Y-PRERREQUISITOS.md)
distingue las decisiones externas de los circuitos históricos todavía
incompletos.

## 1. Resumen ejecutivo

La web pública, el panel y el portal comparten un backend Node y una base PostgreSQL. Las pruebas locales cubren partes importantes de adhesión, contratos, cuentas, Caja y Operaciones. La competencia de cada circuito en producción queda pendiente de verificar en el panel autenticado y en el catálogo de migraciones del proyecto oficial. Hay una diferencia funcional importante entre mostrar el segundo importe y contabilizarlo como recargo. La suspensión operativa tampoco equivale a perder el plan comercial.

## 2. Estado actual

- Rama `agustin/nucleo-estudiantil`. El árbol estaba limpio al iniciar. `origin/main` y la rama local apuntaban a `c3b40e2` después de `git fetch --prune`. Última entrega: alta presencial guiada.
- Hostinger devolvió HTTP 200 en `/`, `/admin/` y `/api/public/colegios`. `/api/google-sheets?sheet=CONFIG` devolvió 401 sin sesión. SHA-256 de `assets/js/app.js` y `assets/css/adhesion.css` idénticos al checkout. Los tiempos de una muestra fueron 0,38 s, 0,34 s, 1,29 s y 0,29 s. Son tiempos HTTP, sin medición de navegación autenticada.
- Frontend SPA en JavaScript y CSS, rutas hash y entradas HTML separadas. Backend Node HTTP en `server.js`, módulos en `lib/`, cliente `pg`, PDFs con pdf-lib. Local usa PGlite y datos ficticios. La producción usa Supabase y Hostinger según configuración histórica. La rama de desarrollo contiene migraciones de 0001 a 0072. La consulta histórica de historial al proyecto `kfjtvazbcaypzuethxav` respondió `MCP error -32600: You do not have permission to perform this action`. Identidad efectiva del enlace de producción, migraciones aplicadas, RLS efectiva, volumen real y backups remotos siguen sin verificar.
- PR abiertos por GitHub: #25, #38, #64, #70–76, #78, #80 y #82. PR integrados: #1–7, #9–24, #26–32, #34–37, #39, #63, #65–69, #77, #79 y #81.
- `git cherry origin/main` encuentra equivalencia de parches en `agustin/ficha-medica-oficio` y `fix/migracion-supabase-segura`. Quedan commits sin equivalente en `agustin/home-carrusel-azul`, `agustin/inicio-sin-panel-fotos`, `agustin/integracion-franco-hostinger`, `agustin/publicacion-pr63`, `agustin/registro-publicacion-admin`, `feat/ficha-estabilizacion`, `feat/publica-experiencia` y las siete ramas `fran/` de ficha o tutor. Un parche distinto puede haber sido reimplementado. La lista no acredita funcionalidades ausentes. Ejemplos a comparar antes de integrar: foco al abrir ficha (#78), recorte de firma (#75), comprobante (#74) y conservación de borrador (#71).
- Objetivo vigente: conectar las dos unidades y cerrar el circuito estudiantil manteniendo trazabilidad. Próxima tarea: reproducir y resolver las divergencias observadas de navegador y validar las reglas financieras con documentos originales.

## 3. Contexto del negocio

| Tema | Fuente y clasificación | Regla o interpretación |
|---|---|---|
| Unidades | Confirmada por el usuario | Estudiantil opera colegios, contratos, pasajeros y viajes. Tradicional vende paquetes. Caja registra presencialmente total o seña, con paquete del catálogo o una referencia rápida si falta. |
| Colegios y reunión | Inferida del desarrollo y del flujo pedido | Colegio y contacto alimentan oportunidades. Se agenda y registra reunión informativa. Falta confirmar quién da de alta y qué datos exige la reunión real. |
| Vendedor, propuesta y producto | Confirmada por el usuario en el pedido de auditoría | El vendedor define principalmente el precio y propone. El producto vincula lo ofrecido con el contrato. Circuito exacto de aprobaciones comerciales pendiente. |
| Contratos | Confirmada por el usuario | Contrato grupal con dos suscriptores. Cada pasajero tiene su tutor y adhesión. Las condiciones firmadas deben quedar históricas. |
| Numeración | Confirmada por el usuario. Formato pendiente | Excel es el origen histórico. Ejemplos 35324, 51826 y 66727. Individual deriva del grupal, como 66727-01. Cliente independiente. La separación correlativo/año queda pendiente. |
| Inscripción | Confirmada por el usuario | Presencial u online. Atención corrige con la familia y aprueba. Con pasajero aprobado y plan elegido se habilita cobro. |
| Precios, financiación y cuotas | Confirmada por el usuario. Opciones por contrato | Precio individual congelado mientras se cumple. Se mencionaron planes de 6, 12 y 24. El escenario contado en dos pagos hasta 30/10/2026, 6×248.000 y 12×134.000 desde septiembre es un ejemplo de contrato. Una cuota distinta y cambios de plan requieren el circuito de autorización. |
| Vencimientos | Confirmada por el usuario. Alcance pendiente | Segundo importe configurable, habitualmente $20.000 de diferencia. Falta confirmar cuándo se devenga en la cuenta y cómo convive con la regla de rehabilitación sin recargo. |
| Cobranzas y estado de cuenta | Confirmada por el usuario | Presencial o transferencia. Atención consulta el pago, saldo y cuotas. Caja imputa y confirma. El asiento pendiente se distingue del acreditado. |
| Caja | Confirmada por el usuario | Una caja con apertura, efectivo inicial, ingresos y gastos presenciales, cierre y recuento contra lo esperado. Monedas separadas, tipo de cambio confirmado por dueño durante el día. Caja puede anular y el efectivo queda en Caja. |
| Mora y pérdida de plan | Contradictoria si se tratan como un único estado | Suspensión operativa a 10 hábiles sin fines de semana ni feriados, sin viajar hasta pagar vencidas y rehabilitar en Caja sin recargo ni reinscripción. El pedido también cita pérdida del plan alrededor de dos meses con pérdida de precio/reserva y refinanciación. Confirmar que son etapas distintas y qué contratos aplican. Atención registra el seguimiento presencial. |
| Refinanciación y baja | Confirmada por el usuario. Fórmulas pendientes | Consultar al dueño antes de cambiar plan o tramitar baja. Solicitud presencial o escrita. Precio al reincorporar y retención/devolución según contrato, con historia de pagos. |
| Liberados | Confirmada por el usuario. Posible contradicción sin original | 1 cada 100 totalmente pagados, corte a 60 días con cumplimiento. La proporción histórica diferente está mencionada en el pedido. Falta documento para establecer el alcance. |
| Fechas y viaje | Confirmada parcialmente e inferida | Mes de firma influye en el de viaje. Para septiembre normalmente se termina en agosto. Tabla de correspondencias pendiente. Operaciones agrupa contratos y pasajeros en contingentes, asigna logística y controla habilitación. Criterios de cierre del viaje y responsabilidades pendientes. |

## 4. Documentación

| Documento | Disponibilidad y revisión | Información incorporada o pendiente |
|---|---|---|
| Contrato Belgrano 51826, Excel numeración y Excel de cuenta grupal | Originales localizados en una carpeta de trabajo del 04/12 | Numeración, cuenta y dos páginas del contrato cotejadas. Falta el dorso de condiciones generales y contrastar movimientos contra un respaldo autorizado. |
| Ejemplo de chequera | Se ubicaron el generador y pruebas del repo, sin identificar el original | Layout y reglas históricas pendientes de comparación. |
| Word de cancelación | Sin localizar bajo los nombres buscados | Sin verificación de retenciones ni plazos contractuales. |
| Fotos del proceso manuscrito, ficha de adhesión y captura del sistema previo | Sin original de trabajo confirmado en esta revisión | La conversación contiene fotos de ficha médica, con alcance distinto. Sin atribuir reglas de adhesión a esas fotos. |
| Bariloche 60927 y listado Nacional con Lib | `~/Downloads`, archivos localizados | Revisión previa: 24 filas y 24 valores distintos en la columna contrato, sin importar. PDF escaneado de tres páginas. Condiciones y anexos leídos visualmente. Previsualización del padrón: 23 contratos individuales compatibles y una fila por revisar. Conciliación de saldos pendiente. |
| Prompt maestro, reestructura y reglas de conversación | Conversación, `docs/OBJETIVO-MAESTRO.md`, `docs/ESTRUCTURA-PANEL.md`, `docs/REGLAS-DE-NEGOCIO.md` | Sirven de alcance y contraste. La definición del menú en código prevalece para el estado actual. |
| Auditorías y planes anteriores | `docs/superpowers/plans/`, `contexto proyecto/` | Se usa el plan de 02/12 para rastrear alcance. Los documentos antiguos describen estados históricos. |
| Portales de ejemplo | `portal_pasajeros_excel_simulado_v1.xlsx` | Archivo de simulación. No se usó como prueba de saldos históricos. |

## 5. Matriz de cumplimiento

[251 filas con estado, superficie, código, migración y pruebas](AUDITORIA-MATRIZ.md).

## 6. Reglas de negocio contra código

| Regla | Implementación y prueba | Consecuencia y condición pendiente |
|---|---|---|
| Numeración | `lib/student-identifiers.js`, 0020. Identificadores independientes y restricciones en base. | Contrastar Excel y carrera concurrente de número automático. Un correlativo incorrecto rompe el cotejo documental. |
| Contrato y dos suscriptores | `lib/group-contract.js`, 0021, 0041, 0042. Contrato y condiciones firmadas versionadas. | Confirmar requisitos al firmar y equivalencia del PDF original. Una edición retroactiva altera evidencia contractual. |
| Precio y plan | `lib/student-commercial.js`, `lib/student-accounts.js`. Parámetros por contrato y condiciones congeladas al confirmar cuenta. Pruebas de precio y centavos. | Confirmar cuándo se congela y quién autoriza una excepción. Los valores de ejemplo no son una tarifa general. |
| Segundo vencimiento | `lib/student-accounts.js:24–33,78,92–99`. El cronograma permite fecha e importe, la chequera los muestra. El pendiente consultado usa el monto base menos imputaciones. | Definir devengamiento, redondeo y reflejo uniforme en deuda, Caja y portal. Falta probar aplicación única del recargo. |
| Mora y pérdida de plan | `lib/student-delinquency.js`, 0028 y 0050. Configurable por contrato con calendario, hábiles y feriados. Test de 10 días y rehabilitación. | Falta confirmar y modelar la segunda etapa contractual de pérdida de precio/reserva si es independiente. Sin calendario vigente no se demuestra aplicación real de feriados. |
| Liberados | `lib/student-benefits.js`, 0046–0047. Parámetros por contrato, confirmación y asignación probadas con regla ficticia. | Cotejar originales antes de parametrizar 1/100 y 60 días. Una fórmula errónea cambia cupos y beneficios. |
| Bajas | `lib/student-withdrawals.js`, 0029–0032. Solicitud, liquidación autorizada, ejecución y devolución. | Validar estar al día, retenciones y valor actualizado contra cada contrato. Una fórmula universal puede devolver importes incorrectos. |
| Caja y pagos | `lib/cash-register.js`, `lib/payments-ledger.js`, 0022–0027. Arqueo y conciliación por moneda probados en API. | Verificar navegador en anulación y trazabilidad. Pendiente homologar comprobantes históricos y criterio de pagos parciales/anticipados. |
| Inscripción | `lib/enrollment.js`, 0003, 0013. Entrada pública y asistida, aprobación y vínculo con contrato. | El test de navegador del alta presencial intenta seleccionar un plan antes de llegar al paso correspondiente. La repetición con una copia temporal del test que recorre los cuatro pasos pasó 5/5, incluyendo cobro, arqueo y comprobante en el portal. |
| Fechas | `lib/academic.js`, 0012 y 0039. Fecha explícita de salida/regreso por contingente. | No hay tabla validada firma → mes de viaje ni automatización acreditada de última cuota en agosto para salida en septiembre. |

## 7. Menú administrativo y tres centros de trabajo

[Árbol exacto de navegación por rol y rutas](AUDITORIA-MENU.md). La comparación se deriva de `assets/js/modules/admin-navigation.js`. Las categorías siguen la estructura objetivo. El selector está arriba, en el encabezado. Se retiró la línea de breadcrumbs según el pedido posterior. Hay accesos que reutilizan un listado con filtros. Los ítems sin ruta se muestran como pendientes a perfiles generales donde corresponde.

- **Contrato grupal.** El listado y detalle de contrato agrupan datos y condiciones firmadas. Operaciones, saldo grupal, liberados y documentos conservan pantallas vinculadas. No se verificó un único centro con las doce secciones solicitadas.
- **Pasajero.** Coexisten el detalle de Atención y la ficha administrativa, con acceso entre ambos. La cuenta de Atención reutiliza el servicio de cuentas y chequera. Hay adjuntos, mora, refinanciación y baja en vistas especializadas. Pendiente comprobar de forma sistemática que cada vínculo carga el mismo pasajero y versión, y que no se dupliquen historias.
- **Estado de cuenta.** `lib/student-accounts.js` calcula cuentas y cuotas, con pagos confirmados e imputaciones. Caja usa servicios propios y los reportes comparten fuentes PostgreSQL. El cálculo de cuotas vencidas, saldo y cierre se verifica en escenarios locales. Falta cotejar libro único para cargos, ajustes, devoluciones y segundo vencimiento.

Capturas de navegador local con datos ficticios: [panel](auditoria-evidencia/acceso-completo.png), [contrato](auditoria-evidencia/contrato-modal.png), [ficha](auditoria-evidencia/ficha-detalle.png) y [pagos](auditoria-evidencia/pagos-1440.png).

## 8. Mapas de funcionamiento y datos

```mermaid
flowchart LR
  Colegio --> Reunión --> Propuesta --> Contrato
  Contrato --> Adhesión --> Pasajero --> Individual --> Plan --> Cuotas --> Cobro --> Cuenta
  Cobro --> Arqueo --> Operaciones --> CierreViaje
  Cuotas -. segunda fecha informada .-> Recargo
  Historicos -. previsualización .-> Contrato
  SupabaseProd -. permiso de auditoría .-> Cuenta
  classDef parcial fill:#fff1c8,stroke:#89620b
  classDef falta fill:#fce5e5,stroke:#963838
  classDef bloqueado fill:#eee,stroke:#555
  class Operaciones,Arqueo,Historicos parcial
  class CierreViaje,Recargo falta
  class SupabaseProd bloqueado
```

```mermaid
erDiagram
  COLEGIOS ||--o{ GRUPOS : agrupa
  CONTRATOS ||--o{ INSCRIPCIONES : habilita
  INSCRIPCIONES ||--o{ FICHAS_ADHESION : documenta
  CONTRATOS ||--o{ CONTRATOS_INDIVIDUALES : origina
  PASAJEROS ||--o{ CONTRATOS_INDIVIDUALES : firma
  PASAJEROS ||--o{ CUENTAS_PASAJEROS : financia
  CUENTAS_PASAJEROS ||--o{ CUOTAS_PASAJEROS : programa
  CUOTAS_PASAJEROS ||--o{ IMPUTACIONES_PAGOS : recibe
  PAGOS_MANUALES ||--o{ IMPUTACIONES_PAGOS : distribuye
  CAJA_SESIONES ||--o{ PAGOS_MANUALES : registra
  CAJA_SESIONES ||--o{ CAJA_EGRESOS : registra
  CONTINGENTES ||--o{ CONTINGENTE_GRUPOS : incluye
  GRUPOS ||--o{ CONTINGENTE_GRUPOS : integra
```

El mapa representa relaciones operativas principales. La nulabilidad y las claves exactas se consultan en las migraciones.

## 9. Prueba integral

[Resultado por paso y evidencia de ejecución](AUDITORIA-PRUEBAS.md). Las suites levantan bases independientes. Sus resultados cubren tramos del recorrido y no acreditan que los 38 pasos hayan pasado con un único conjunto de registros.

## 10. Integridad financiera

| Control | Resultado de esta revisión |
|---|---|
| Suma exacta de cuotas y saldo | Pasó `student-accounts.test.js`. Centavos enteros y pruebas de sumas y validaciones. |
| Pagos duplicados y doble imputación | Pasaron `payments-ledger.test.js`, `cash-register.test.js` y `student-accounts.test.js`. |
| Recargo duplicado | Sin prueba de aplicación como movimiento. El segundo importe pactado sí aparece en el cálculo de presentación. |
| Consolidación grupal | Sumas probadas en fixtures de `demo-estudiantil.test.js` y cuentas. Sin cotejo con saldos históricos. |
| Caja y transferencia pendiente | API probada con conciliación por moneda. Suite de navegador de Caja se detuvo al buscar Guardar en anulación. |
| Congelamiento y refinanciación | Pasaron pruebas de edición de condiciones sin reescritura y conservación de cuotas y pagos anteriores. |
| Baja, devolución y trazabilidad | Suite de bajas pasó el circuito de solicitud, aprobación y devolución. Las pruebas de pagos comprueban anulación e historial. |
| Correlativo concurrente | Hay restricciones de unicidad. `attention.test.js:507` prueba dos aprobaciones concurrentes con correlativos individuales y números de cliente distintos. Falta el caso equivalente de número grupal. |
| Aprobación repetida | Hay pruebas de doble envío, restricciones 0006 y recuperación tras fallos. Falta acreditar en la matriz una carrera de aprobación doble con dos sesiones. |
| Permisos financieros | Pasó `admin-role-matrix.test.js` en PGlite. Pendiente cotejo con roles efectivos de producción. |

## 11. Seguridad y calidad técnica

`npm run check` pasó 354/354, incluyendo sintaxis de `server.js` y `assets/js/app.js`. Este proyecto no declara compilación de frontend ni comprobación de tipos. Las pruebas cargan `scripts/helpers/sin-secretos.js` y construyen PGlite. No se corroboró una restauración de un respaldo remoto. El test `restauracion-local.test.js` acredita el escenario local. Las pruebas por rol, pertenencia del portal, documentos privados, TLS y auditoría cubren controles locales. Faltan comprobaciones de permisos efectivos en producción, copias, métricas de consultas y versión de dependencias con avisos vigentes. Valores de demostración separados mediante los scripts locales. Se deben revisar vistas con fuentes superpuestas, especialmente /admin/pagos y Caja, antes de consolidarlas.

## 12. Avance

[Conteo derivado de la matriz y metodología](AUDITORIA-PRUEBAS.md#avance). La proporción verificada mide evidencia funcional local. La preparación operativa de producción no es certificable con los permisos y evidencia actuales.

## 13. Problemas y prioridades

| Prioridad | Problema e impacto | Evidencia y solución |
|---|---|---|
| P0 condicional | Si el contrato exige cobrar el segundo importe, la deuda base puede quedar subestimada. | `lib/student-accounts.js:92–99`. Confirmar devengamiento e implementar un único asiento idempotente con pruebas multirol. |
| P0 de verificación | Esquema, políticas y restauración remota sin cotejar. | Error de permisos de Supabase. Conseguir inspección autorizada de metadatos y ensayo de restauración en copia ficticia. |
| Verificado en local | Anulación en Caja y conservación del historial. | La suite de Caja y la regresión del grupo ficticio verificaron cobros, reversión y arqueo. |
| P1 | Suspensión y pérdida contractual ambiguas. | 0028, 0050 y reglas informadas. Confirmar ambas transiciones con Gerencia y probar deuda, reserva y viaje. |
| Verificado en local | Resumen filtrado de Operaciones y cierre del viaje. | La suite de Operaciones verificó el resumen por destino y colegio. La prueba integral llegó al cierre del mismo contingente. |
| P2 | Alta guiada y Configuración tienen pruebas desalineadas con el recorrido visible. | Selectores de plan y “Consultar auditoría” en las suites. Rehacer las comprobaciones a través del menú y validar la ruta efectiva. |
| P2 | Histórico, cierres operativos y secciones de configuración incompletos. | Matriz Q/N/A y pendientes sin ruta. Validar fuentes originales y construir los tramos faltantes una vez confirmados. |
| P3 | Rendimiento de navegación sin línea base autenticada. | Solo muestra inicial HTTP. Medir latencias por pantalla y solicitudes repetidas con datos ficticios comparables. |

## 14. Funciones faltantes

La [matriz](AUDITORIA-MATRIZ.md) registra una fila por requisito. Los cinco requisitos sin implementar son reapertura autorizada de Caja, pérdida del precio congelado, pérdida de reserva, automatización de recargos y automatización de Caja. Los requisitos parciales siguen detallados en la matriz. El cierre integral de viajes, Consultas y el reporte de Reservas cuentan con pruebas locales registradas en esta auditoría.

## 15. Plan de finalización

1. **Validación financiera y remota.** Contrastar migraciones y políticas contra la base oficial en lectura. Aprobar cláusulas de segundo vencimiento, mora, baja y liberados. Aceptación: controles concurrentes y conciliación exacta por pasajero, grupo y caja.
2. **Recorrido de operador.** Reproducir Caja y alta guiada navegando por los formularios actuales. Verificar admin y perfiles especializados y repetir las pruebas de menú. Aceptación: una suite de navegador verde con captura y trace de cada acción fallida corregida.
3. **Unificar puntos de entrada.** Enlazar contrato, pasajero y cuenta mediante los identificadores canónicos. Preservar rutas anteriores y servicios. Aceptación: los tres centros coinciden con el mismo libro y documentos para dos planes y dos perfiles.
4. **Completar Operaciones, portal y reportes pendientes.** Definir cierre, alcance de visibilidad y exportaciones. Aceptación: flujo probado con contingente, pasajeros habilitados y documentos obligatorios.
5. **Migración histórica.** Obtener originales, ejecutar ensayo en copia aislada, reconciliar importes y correlativos, revisar errores y restauración. Aceptación: diferencia cero en totales conciliados y trazabilidad de excepciones.
6. **Validación final.** Ejecutar los 38 pasos en una misma base ficticia. En producción verificar navegación y metadatos autorizados. Acreditar permisos, respaldo recuperable y plan operativo antes del uso financiero.

## 16. Decisiones pendientes

Gerencia debe confirmar la relación entre los diez hábiles y los dos meses, fuentes de correlativos, feriados, reglas por contrato de liberados, fechas y retenciones, devengamiento del segundo importe y momento de habilitar una cuenta. Administración debe facilitar los originales y acceso de lectura al proyecto de Supabase. Se puede avanzar autónomamente en reproducir fallos de navegador, inspeccionar fuentes, preparar pruebas concurrentes y ensayar restauración local.

## 17. Preparación operativa

El sistema admite demostraciones y pruebas internas con datos ficticios. La firma de conformidad para operar dinero y datos de menores requiere cerrar las pruebas de integridad faltantes, contrastar las reglas contractuales y acreditar el control de producción. Esta auditoría generó documentación y capturas locales. No ejecutó despliegues ni escrituras en Supabase.

## Seguimiento de finalización

La [copia inicial](auditoria-inicial/AUDITORIA-INTEGRAL-ESTADO-ACTUAL.md) conserva el corte del commit publicado. Esta revisión incorpora cambios de la rama local sin despliegue. El [registro de tareas](TAREAS-AUDITORIA.md) contiene las 133 filas originales pendientes y marca la evidencia de las cerradas.

| Estado | Auditoría inicial | Revisión local |
|---|---:|---:|
| Completa y verificada | 118 | 128 |
| Implementada sin verificar | 35 | 25 |
| Parcial | 88 | 88 |
| Solo interfaz | 0 | 0 |
| Desconectada | 0 | 0 |
| No implementada | 10 | 10 |
| Bloqueada | 0 | 0 |

- **Finanzas.** La simulación del segundo importe recibe una fecha efectiva explícita por cuota. Distingue principal pendiente y recargo proyectado. `scripts/second-due-projection.test.js` y `scripts/student-accounts.test.js` verifican fechas de corte, pagos parciales, montos personalizados, idempotencia de lectura y que el saldo y la API vigente no cambian.
- **Alta, Caja y Operaciones.** La suite de alta recorre los cuatro pasos. Caja pulsa la acción real de confirmar anulación, verifica historia, egresos, divisas y arqueo. Operaciones espera que desaparezca la salida excluida por el filtro. Valida el conteo por destino, cobertura documental y bloqueo por mora sin exponer importes. El fallo del resumen anterior era de sincronización del test. El backend y la tabla entregan los valores esperados una vez aplicado el filtro. [Captura del resumen filtrado](auditoria-evidencia/operaciones-destinos.png).
- **Panel.** Se comprobó la sección Auditoría por el enlace del menú vigente, la exportación con la biblioteca fijada en la suite y la tabla de pasajeros tras cargarse, conservando el criterio de ancho. Verificados selector, roles, rutas y teclado según la suite. Las entradas sin ruta y las fuentes múltiples quedan en el registro de tareas.
- **Producción.** En nueva lectura, `/`, `/admin/` y `/api/public/colegios` devolvieron 200 y Config sin sesión devolvió 401. El hash SHA-256 del JavaScript público coincide con `c3b40e2`. [Evidencia y accesos pendientes](VERIFICACION-PRODUCCION.md).
- **Regresión completa.** 357/357 pruebas Node y 22/22 suites de Chrome con PGlite. La comprobación adicional de Operaciones con captura pasó 3/3.
- **Preparación.** Quedan 123 requisitos sin cierre completo. Financiamiento real, conciliación histórica, cierre integral de viaje y acreditación de producción siguen abiertos. No se completaron los 38 pasos sobre una única cohorte ficticia.

## Grupo único y cierre del viaje

Se comprobó un colegio ficticio enlazado al contrato 66727 en una sola
base PGlite. En la misma ejecución se registró reunión, autorizó propuesta,
vinculó el contrato, envió una adhesión presencial y otra online, revisó
identidad, aprobó, generó cuenta y chequera, cobró, emitió recibo, cerró Caja,
consultó el portal, vinculó una salida con sus dos pasajeros y cerró el
viaje. El producto, el contrato grupal y las opciones de financiación se
precargaron, con comprobación de sus vínculos. Falta unir sus altas desde
interfaz y los escenarios independientes de transferencias, mora,
refinanciación, baja y liberados al mismo recorrido.

El cierre operativo exige confirmación de Administración y fecha de
regreso pasada. Se prueban rechazo a un rol sin autorización y a una fecha
futura, registro único al repetir, conservación de las cuentas y del
contingente, y la etiqueta «Viaje finalizado» con fechas en el portal.
La migración 0052 solo corrió en local y el recargo sigue desactivado.
[Captura del cierre](auditoria-evidencia/cierre-grupo-ficticio.png).

Resultado acumulado: 129 verificadas, 25 sin verificar, 87 parciales y
10 faltantes. Quedan 122 sin cierre. Node pasó 357/357. Pasaron las
suites dirigidas de Alta, Comercial, Académico, Operaciones y Portal, con
una repetición del alta para verificar la vista final del tutor.

## Revisión de la nueva rama de Franco

GitHub muestra `fran/e2e-suites-rotas` en `6d97b2d`, con cinco commits sobre
`main` (`c3b40e2`) y el [PR #83 abierto](https://github.com/el-angel-azul/el-angel-azul-web/pull/83).

La rama corrige el reloj de 24 horas y ajusta las pruebas de Alta presencial,
Caja, Operaciones, Auditoría y Ficha de adhesión. Comparte cuatro archivos
con nuestro trabajo local: `admin-workspace.e2e.js`, `alta-presencial.e2e.js`,
`caja.e2e.js` y `operaciones.e2e.js`. Al integrar, conservar en especial
la prueba local que lleva al mismo grupo ficticio desde Comercial hasta el
cierre del viaje y su consulta desde el portal.

Se revisaron los commits y los archivos modificados de la rama. La prueba
dirigida del grupo ficticio corresponde a la copia local y la rama de
Franco requiere su propia validación. Esta revisión se hizo en lectura.
La migración 0052 y el nuevo cierre permanecen en local.

## Coordinación e integración financiera del grupo

Se registró el [reparto de los 251 requisitos](COORDINACION-EQUIPOS.md)
y se incorporaron en la rama de desarrollo los cambios compatibles del
PR #83. Las suites de Chrome de esa integración pasaron 22/22.
Se conservaron el caso de alta guiada, la migración 0052 y el cierre.

La prueba ampliada del mismo grupo pasó con una transferencia registrada
sin fecha de acreditación, rechazo de importe incorrecto, conciliación
idempotente, suspensión por mora y refinanciación autorizada. También
pasaron la baja con liquidación previa, devolución, arqueo sin diferencia,
asignación de liberado y suma exacta de las cuentas vigentes frente al
estado grupal. El segundo importe se muestra aparte del saldo exigible.
La prueba concluye con el cierre del contingente ya existente en desarrollo.

Se mantienen los 251 requisitos y 129 verificadas. Esta ampliación aporta
evidencia sobre filas ya verificadas. La pérdida contractual del plan,
el devengamiento del recargo y las fórmulas históricas conservan su
dependencia de reglas confirmadas.

### Alta del colegio, producto y contrato en el escenario integrado

La ejecución local posterior creó los cuatro registros por las rutas
autenticadas del panel. La prueba comprobó el UUID del producto en el
contrato, su vínculo con el colegio y que no se generó un viaje duplicado.
Las opciones de financiación y la numeración de partida todavía se
preparan con datos ficticios. El recorrido ampliado pasó en Chrome.

### Cartera y recibos del mismo pasajero

Cartera distingue los saldos vigentes por contrato del intervalo de
próximos vencimientos. El total de cuotas por vencer incluye las que
vencen hoy y permanece estable al filtrar fechas. Los pagos sin imputar
reducen el saldo general, mientras que cada cuota conserva su pendiente
hasta la imputación. Chrome verificó los importes con la proyección
mensual y el caso de un período vacío. Atención descarga el mismo recibo
que Caja y el portal para el pasajero del circuito. Quedan 133
funcionalidades verificadas, 21 implementadas sin verificar, 87 parciales
y 10 faltantes. La matriz conserva sus 251 filas.

### Exportación de estados de cuenta

Se agregó CSV para la cartera filtrada, la cuenta grupal y la individual.
Se probaron el período, los importes, los pagos visibles y el tratamiento
del texto en las celdas. La exportación individual conserva el alcance
de la vista, con cuotas y los últimos movimientos visibles; no incluye
DNI, nombres de pasajeros ni documentación privada. Se reutiliza el
exportador de Caja y su regresión pasó. La matriz queda en 134 verificadas,
21 sin verificar, 86 parciales y 10 faltantes.

### Liquidaciones y devoluciones en la cuenta grupal

La cuenta grupal y su CSV exponen los totales históricos de las bajas
ejecutadas por separado de las cuentas vigentes. La prueba verifica que
una devolución de $25 pasa de pendiente a registrada y que el saldo
grupal conserva el mismo importe. Desde la cuenta, Atención abre la
solicitud autorizada y ve la referencia registrada por Caja. Las fórmulas
históricas de retención permanecen pendientes de confirmar por contrato.
La matriz queda en 136 verificadas, 21 sin verificar, 84 parciales y 10
faltantes.

### Verificación de la integridad contractual

El mismo escenario de Chrome comprobó que no se duplica un contrato
grupal por código, que conserva servicios, condiciones, fecha de firma
y fecha límite pactada, y que se rechazan cambios sobre el registro
firmado. Se consultó la instantánea persistida, además de ejecutar las
rutas de firma y alta. La matriz queda en 141 verificadas, 16 sin
verificar, 84 parciales y 10 faltantes.

### Concurrencia de aprobación, fechas y condiciones

Se verificó que una aprobación con condiciones desactualizadas revierte
los números reservados y que dos sesiones no duplican pasajero, contrato
individual, cliente, cuenta ni evento al aprobar la misma ficha. La
numeración automática grupal se registra como parcial porque el código
grupal se carga explícitamente y queda pendiente validar la serie
histórica. El contrato firmado conserva las fechas de viaje y la auditoría
de financiación guarda ambas revisiones con sus importes exactos. Atención
muestra el cierre como «Viaje finalizado», igual que Mi viaje. La matriz
queda en 143 verificadas, 13 sin verificar, 85 parciales y 10 faltantes.

### Entradas para la conciliación histórica

El diagnóstico local admite XLS, XLSX y un directorio con los cuatro CSV
de la plantilla. Las pruebas con archivos ficticios en los tres formatos
probaron equivalencia de resultados, preservación de ceros a la izquierda
y conservación de los archivos originales. La prueba aislada de contraste
en PGlite sigue verificando coincidencias y diferencias en cuentas, cuotas
y pagos. La carga histórica queda parcial. Se requieren los archivos
originales y la reconciliación de las identidades y series. La matriz queda
en 143 verificadas, 13 sin verificar, 86 parciales y 9 faltantes.

### Conciliación histórica sobre una copia local

La CLI verificó con datos ficticios que una copia PGlite restaurada conserva cuotas y cobros. Un cambio de un peso en el segundo vencimiento quedó identificado en el informe JSON. Falta conciliar los originales y verificar el respaldo operativo.

### Fecha de control de Liberados

La API bloquea la confirmación a 61 días de la salida y la habilita
al llegar a 60 días, con la fecha local de Córdoba. Prueba con contrato
ficticio en `student-benefits.test.js` (M-03). La matriz de 251 requisitos
queda en 144 verificadas, 12 sin verificar, 86 parciales y 9 faltantes.

### Historial de cumplimiento en Liberados

Administración puede registrar el cálculo observado. La sección muestra los últimos 50 controles con fecha, operador, versión de regla y métricas. La prueba en Chrome verificó el registro, que repetir el mismo cálculo no crea otra entrada y que reprogramar una salida genera un segundo control sin cambiar el cupo confirmado. Usa la tabla de eventos administrativos existente. Chrome también verificó que Atención puede consultar las dos entradas y recibe 403 al intentar registrar otra, y que un cálculo desactualizado devuelve 409. Dos solicitudes simultáneas del mismo control devolvieron 201 y 200 en PostgreSQL temporal y dejaron una sola entrada nueva. M-05 quedó verificado. P-16 conserva el seguimiento periódico pendiente.

### Pasajeros fuera de plan en Liberados

El panel de Liberados muestra cuántos pasajeros están suspendidos por mora o esperan rehabilitación de Caja. Atención puede desplegar la lista, distinguir los dos estados y abrir la chequera. Chrome comprobó el caso suspendido. La prueba de mora verificó que el pago cambia el estado a rehabilitación pendiente y que rehabilitar al pasajero lo retira de la lista. La cifra usa el mismo cálculo que Atención. Prueba con pagos ficticios y posterior rehabilitación en `student-delinquency.test.js`. Queda definir si esos estados afectan elegibilidad, cumplimiento grupal o asignación de cupos.

En Atención también se comprobó que la cola distingue suspensión y
rehabilitación pendiente, y retira el caso cuando Caja lo rehabilita (J-08).
La matriz queda en 145 verificadas, 10 sin verificar, 87 parciales y 9 faltantes.

### Historial de rehabilitaciones en Atención

Chequera y pagos muestra fecha, usuario, motivo y el incumplimiento
cubierto por cada rehabilitación de Caja. La prueba simula dos
rehabilitaciones tras anular y reponer un cobro y verifica el historial
individual. Queda pendiente registrar las transiciones automáticas (J-12).
La matriz queda en 145 verificadas, 9 sin verificar, 88 parciales y 9 faltantes.

### Baja voluntaria, cobros anteriores y suspensión por mora

Con dos pasajeros ficticios del mismo grupo se verificó que la baja voluntaria
conserva el pago y su imputación y que la decisión deja constancia del importe
cobrado (L-08). La suspensión del segundo pasajero conserva su inscripción activa
y no genera una solicitud de baja (L-14). Chrome aprobó las suites bajas y
atencion-mora. La matriz queda en 147 verificadas, 7 sin verificar, 88 parciales
y 9 faltantes.

### Regresión completa en Chrome y documentación del pasajero

Las 22 suites pasaron sobre el mismo código local. La primera corrida
aprobó 21 de 22. Se repitió admin-workspace con E2E_XLSX_PATH y aprobó
sus 81 casos, incluida la exportación. El mismo grupo ficticio llegó al
cierre del viaje con cobranzas, arqueo e historial conservados. Se
verificó la documentación del pasajero (E-06) con archivos ficticios,
revisión, visibilidad familiar y permisos de Atención. La matriz conserva
251 requisitos: 148 verificados, 6 sin verificar, 88 parciales y 9 faltantes.

### Adhesión y financiación en Mi viaje

Chrome verificó una nueva adhesión firmada desde el portal y vinculada al
contrato correcto (O-03), y la consulta del plan confirmado con sus importes
y segundo vencimiento (O-06). Pasaron los 20 casos de portal.e2e.js.
Se actualizaron 27 filas rezagadas de TAREAS-AUDITORIA con la evidencia
de la matriz, además de registrar estas dos verificaciones. La matriz
conserva 251 requisitos: 150 verificados, 4 sin verificar, 88 parciales y 9 faltantes.

### Fechas y cobros de Turismo e historial comercial

Chrome verificó que las fechas del paquete aparecen en el detalle público
y que el filtro incluye la fecha exacta de salida (B-08). Caja verificó
seña en USD, pago total por QR, filtros y comprobantes de Turismo (B-14).
La oportunidad conserva el contacto, la reunión y el cierre al recargar
(C-11). La matriz queda en 153 verificadas, 1 sin verificar, 88 parciales
y 9 faltantes.

### Reporte operativo

Chrome verificó el reporte de Operaciones con rol de Operaciones y salidas
ficticias. El reporte agrega ocupación por destino, filtra por colegio,
identifica documentación pendiente, conserva los filtros al volver desde
Logística y actualiza el aviso si cambian las fechas. Los importes quedan
reservados a los perfiles financieros. Pasaron los 3 casos de operaciones.e2e.js.
La matriz queda en 154 verificadas, 88 parciales y 9 faltantes.

### Reporte diario de Caja y política de reapertura

En Chrome se verificaron los cierres del día de Córdoba, la exclusión de otros
días, el arqueo por moneda y el CSV con ingresos por unidad y correcciones
posteriores. Pasaron los 9 casos de Caja (I-15). Para I-13 queda pendiente
confirmar la autorización y el tratamiento de los movimientos posteriores
al cierre. La matriz queda en 155 verificadas, 87 parciales y 9 faltantes.

### Conciliación manual de transferencias

Caja verifica importe y moneda, evita duplicar una referencia bancaria y
registra una sola auditoría ante reintentos. La anulación conserva la
referencia en el historial y retira el importe del resumen confirmado,
incluso tras reintentar la conciliación. Pasaron Caja en PostgreSQL temporal
y PGlite, y los 20 casos de Mi viaje en Chrome, incluido el comprobante
familiar y el CSV de conciliaciones (I-16). La matriz queda en
156 verificadas, 86 parciales y 9 faltantes.

### Retiros de efectivo de Caja

El formulario de egresos permite elegir Retiro de efectivo. El retiro
descuenta efectivo de su moneda y queda identificado en el turno y en el
arqueo, con referencia y usuario. La migración 0053 asigna Gasto a los
egresos existentes y conserva la lectura de arqueos anteriores. La prueba
verifica que un reintento no duplica el retiro y que el tipo no puede
cambiarse usando el mismo identificador. La matriz queda en 157 verificadas,
85 parciales y 9 faltantes.

### Desglose de retiros en el reporte de Caja

El reporte diario y su CSV muestran los retiros por moneda como subtotal
de los egresos. PostgreSQL temporal verificó un período con arqueos
antiguos, gastos y retiros, incluido el mismo total en distintas páginas.
Chrome aprobó los nueve casos de Caja y verificó el retiro exportado.
La matriz conserva 157 verificadas, 85 parciales y 9 faltantes.

### Imputación manual de abonos parciales y anticipados

El selector de Caja muestra el vencimiento y saldo de cada cuota. En Chrome
se imputó una parte de un cobro ficticio fechado antes del vencimiento,
se comprobó que solo bajó el saldo de la cuota y que, al anular, se
restauraron los saldos de la cuota y de la cuenta. Pasaron los nueve
casos de Caja. G-10 y G-11 siguen parciales hasta confirmar restricciones
por plan. La matriz conserva 157 verificadas, 85 parciales y 9 faltantes.

### Cupones impresos de la chequera

El PDF conserva su resumen al comienzo y agrega un cupón por cuota con
fechas, importes pactados, importe aplicado, saldo y contrato. Usa los
datos de la misma cuenta en Atención y Mi viaje. Se comprobó la descarga
con roles autorizados, la paginación y los importes con datos ficticios
(F-17). La matriz queda en 158 verificadas, 84 parciales y 9 faltantes.

### Historial de precios del plan

Administración puede consultar el precio, la versión, la fecha y el autor
en Planes, cuotas y saldos. La consulta reutiliza los eventos existentes,
conserva el borrador ante un error y no modifica las cuentas confirmadas.
En Chrome y PostgreSQL temporal se probaron dos versiones, el reintento,
el acceso sin sesión y el rechazo del perfil Caja (F-02). La matriz queda
en 159 verificadas, 83 parciales y 9 faltantes.

### Elección de financiación en la ficha de adhesión

La ficha muestra el importe total configurado junto a cada plan activo
del contrato, sin inventar importes en planes sin condiciones. En el
circuito ficticio se cotejaron las tres opciones con la firma grupal y
se verificó que la cuenta confirmada conserva la opción elegida y su
precio (F-04). El número de opciones sigue dependiendo del contrato.
La matriz queda en 160 verificadas, 82 parciales y 9 faltantes.

### Cuota inicial del plan

El editor identifica el concepto de la primera cuota. Se verificó una
cuota inicial de $40 y una segunda de $60,01 en la cuenta confirmada,
además del concepto en el primer cupón PDF. El anticipo separado del
plan sigue pendiente de definición por contrato. La matriz queda en
161 verificadas, 81 parciales y 9 faltantes.

### Historial completo en el CSV de cuenta individual

El CSV obtiene saldo, cuotas y todos los cobros desde la misma lectura
de base. Incluye anulaciones, referencias e identificadores, aunque el
panel solo muestre los 100 registros recientes. Chrome con PostgreSQL
temporal verificó un pasajero con 101 movimientos adicionales y comprobó
que se conservan el saldo y los movimientos más antiguos. H-03 queda
parcial por los cargos, ajustes y bonificaciones aún pendientes. La matriz
conserva 161 verificadas, 81 parciales y 9 faltantes.

### Liquidaciones y devoluciones en el CSV individual

La exportación incluye la revisión de la baja ejecutada, el saldo
cancelado, la retención y el estado de la devolución. Si Caja ya la
registró, se incluye su importe, fecha, medio, referencia y usuario.
Chrome verificó ambos estados con el mismo pasajero ficticio y el
cobro original conservado. H-03 sigue parcial por los demás cargos,
bonificaciones y ajustes. La matriz conserva 161 verificadas, 81 parciales
y 9 faltantes.

### Créditos de refinanciación en el CSV individual

El archivo identifica la versión de la cuenta y los cobros que se aplicaron
como crédito. En cada cuota distingue lo arrastrado de una imputación
directa, conservando el importe total aplicado. Chrome verificó dos cobros
ficticios, la revisión 2 y el saldo del nuevo plan. La matriz conserva
161 verificadas, 81 parciales y 9 faltantes.

### Detalle de cuentas en el CSV grupal

El CSV incluye el resumen del contrato y un renglón por cuenta confirmada
vigente. Comparten una lectura de la base y los mismos criterios de suma.
Se verificó que el saldo a favor de un pasajero no compensa la deuda de
otro y que una baja queda fuera del detalle vigente mientras su devolución
permanece en el resumen. La auditoría conserva 161 verificadas, 81 parciales
y 9 faltantes.

### Bajas y devoluciones en el detalle del contrato

El CSV grupal detalla cada baja ejecutada con su saldo cancelado y la
devolución pendiente o registrada, incluida la referencia y el usuario
de Caja cuando existe. El detalle y el resumen comparten los criterios
de suma y una lectura consistente de la base. La prueba usa una baja y
una devolución ficticias. La matriz conserva 161 verificadas, 81 parciales
y 9 faltantes.

### Directorio de sucursales

Configuración incorpora Sucursales para Administración. El directorio
permite alta, edición, búsqueda e inactivación y registra la autoría. La
prueba de navegador comprobó persistencia, filtros, permisos, conflictos
de edición y duplicados en PostgreSQL temporal. El alta de sucursales
es un directorio compartido; la asignación de operaciones y turnos se
definirá cuando exista una regla de negocio. La migración 0054 quedó
verificada en local. La matriz queda en 162 verificadas, 81 parciales
y 8 faltantes.

### Buscador del panel por unidad y perfil

El botón de búsqueda consulta los módulos permitidos para la unidad
activa y abre sus rutas existentes. Chrome verificó un pasajero, un
proveedor, el cobro exacto de Turismo y que Ventas solo consulta
Oportunidades y Productos. La regresión del encabezado pasó en
escritorio y móvil. La matriz queda en 163 verificadas, 81 parciales
y 7 faltantes.

### Recordatorios internos de Atención

Las notas presenciales admiten una fecha opcional de seguimiento. Atención
ve los recordatorios programados y un contador de los que requieren
atención hoy, incluidos vencidos. Se comprobó con datos ficticios que los
reintentos conservan una sola nota y un solo recordatorio, y que al
completarlo desaparece de pendientes sin perder la nota. El seguimiento
sigue siendo presencial. Migración 0055 verificada en local. La matriz
queda en 164 verificadas, 81 parciales y 6 faltantes.


### Selector y navegación por unidad

Chrome y PostgreSQL temporal verificaron el cambio desde el encabezado,
la persistencia tras recargar y las rutas de ambas unidades. El vendedor
solo vio su navegación estudiantil y las API mantuvieron sus permisos.
Se verificaron A-02 y A-03. La matriz conserva 251 requisitos y queda en
166 verificados en local, 79 parciales y 6 faltantes.


### Creación de la cuenta en la aprobación de la ficha

Las 22 pruebas de Atención pasaron en PostgreSQL temporal. La aprobación
concurrente creó un solo pasajero y una cuenta de 24 cuotas. Un plan
desactualizado revirtió la transacción. En Chrome se aprobó una ficha,
se descargó la chequera, Caja cobró y el mismo grupo llegó al cierre del
viaje. Se corrigió la búsqueda ambigua de la prueba después de incorporar
el buscador global. E-14 queda verificado y la matriz registra 167
verificados, 78 parciales y 6 faltantes.

### Precio y condiciones de la refinanciación

El historial muestra quién registró la decisión, la fecha y el cronograma
autorizado con ambos vencimientos. Las pruebas locales comprobaron que la
cuenta usa la versión autorizada después de cambiar el catálogo, y que un
nuevo cobro exige revisar la autorización. K-04 queda verificado. K-09
conserva pendiente el requisito documental definitivo. La matriz registra
168 verificados, 77 parciales y 6 faltantes.

### Cobertura del calendario de mora

La configuración por contrato identifica por separado el vencimiento
impago más antiguo sin cobertura y el próximo vencimiento sin cobertura.
PostgreSQL temporal comprobó que guardar la regla elimina el aviso cuando
cubre el plazo. Pasaron los 15 casos de Cuentas en Chrome y las dos pruebas
de mora. J-11 queda verificado. La matriz registra 169 verificados, 76
parciales y 6 faltantes. Quedan por confirmar los calendarios reales.

### Precio definido por Ventas

La revisión autorizada de la propuesta conserva el precio en centavos.
En el circuito de Chrome, Administración copió ese precio al plan,
guardó dos cuotas que suman exactamente el total, firmó el contrato y
confirmó una cuenta nueva con la misma financiación. La cuenta previa
conservó su importe. F-01 queda verificado. La matriz mantiene los 251
requisitos y pasa a 170 verificados, 75 parciales y 6 faltantes.

### Anticipo de la cuenta estudiantil

En el mismo grupo ficticio, el plan autorizado incluyó una primera
cuota identificada como anticipo. Caja la cobró antes del vencimiento,
emitió el recibo y la imputó. La chequera mostró esa cuota pagada y el
saldo restante exacto. El arqueo y el cierre del viaje volvieron a pasar.
F-07 queda verificado. Las restricciones de pagos anticipados por plan
siguen pendientes en G-11. La matriz queda en 171 verificados, 74
parciales y 6 faltantes.

### Original escrito de una solicitud de baja

Administración incorpora el archivo privado en Documentación. Atención
puede vincularlo al registrar el pedido escrito y descargarlo desde el
historial de esa solicitud. Chrome verificó la recuperación del PDF
original y el rechazo de un archivo de otro pasajero o del cambio a
visible para la familia. Pasaron Bajas y Documentos. La migración 0057
se aplicó en local. L-01 queda verificado. La matriz conserva 251
requisitos, con 172 verificados, 73 parciales y 6 faltantes.

### Valor actualizado del viaje en una baja

Administración consulta el precio confirmado de la cuenta como
referencia e ingresa el valor actualizado aplicable a la cláusula
al preparar cada revisión. Chrome comprobó dos valores distintos,
su historial, la ejecución con autorización y la exportación del valor
final en centavos exactos. El precio de la cuenta se conserva. L-06
queda verificado. La matriz registra 173 verificados, 72 parciales y 6
faltantes.

### Historial de mora

El historial optativo registra el estado observado periódicamente y el
cambio al imputar o anular un cobro, rehabilitar, refinanciar, ejecutar
una baja o guardar una nueva vigencia de calendario. PostgreSQL temporal
verificó la transición por calendario y Chrome verificó el historial de
la chequera y el circuito financiero. J-12 queda verificado en local.
La activación sigue pendiente en producción. La matriz conserva 251
requisitos, con 174 verificados, 71 parciales y 6 faltantes.

### Alertas internas de mora para Atención

Inicio muestra hasta cinco alertas de hoy al habilitar la captura
automática. Cada pasajero aparece una vez según su último estado
observado del día. Chrome y PostgreSQL temporal verificaron que el
aviso desaparece al rehabilitar, vuelve si se anula el cobro y abre
la chequera correcta. Seguimiento de mora conserva el listado completo
y Atención registra el contacto presencial. J-06 queda verificado en
local. La matriz registra 175 verificados, 70 parciales y 6 faltantes.

### Itinerario de Operaciones

La ficha muestra las fechas completas en formato día, mes y año.
Chrome y PostgreSQL temporal verificaron la ordenación por horario,
la recuperación de una revisión y la corrección requerida después
de reprogramar la salida. Se comprobó además la persistencia de
alojamiento, transporte y coordinación como datos de logística.
N-11 queda verificado. La matriz registra 176 verificados, 69
parciales y 6 faltantes.

### Listado operativo del contingente

El control previo exporta a CSV con los filtros de la consulta y las
mismas reglas de acceso. Chrome y PostgreSQL temporal verificaron la
descarga de 21 pasajeros ficticios desde una vista paginada y que el
listado excluye importes financieros. La exportación admite hasta 1.000
resultados filtrados y pide acotar la búsqueda si se supera ese límite.
N-12 queda verificado. La matriz registra 177 verificados, 68 parciales
y 6 faltantes.

### Transporte del contingente

Operaciones puede registrar los vehículos y sus plazas en cada revisión
de la ficha logística. El panel compara el total con los pasajeros
activos. Chrome y PostgreSQL temporal verificaron el rechazo de un
vehículo repetido, el aviso de plazas insuficientes y la conservación
del valor anterior cuando se edita la capacidad. N-07 queda verificado
en local. La matriz registra 178 verificados, 67 parciales y 6 faltantes.

### Habitaciones del contingente

La ficha logística registra habitaciones, plazas y asignaciones de
pasajeros activos de la salida. Chrome y PostgreSQL temporal verificaron
el rechazo de una habitación sobreocupada y de una duplicación entre
habitaciones, así como la conservación de la distribución anterior.
N-09 queda verificado en local con la migración 0064. La matriz registra
179 verificados, 66 parciales y 6 faltantes.

### Hotelería y reserva del contingente

La migración 0065 registra la referencia y las fechas de alojamiento por revisión de logística. La prueba en Chrome con PostgreSQL temporal comprobó la persistencia, el aviso al reprogramar, el rechazo de fechas fuera de la salida y la descarga privada del comprobante ficticio. Operaciones aprobó 3 de 3 comprobaciones.

180 verificados, 65 parciales y 6 faltantes.

### Coordinadores y accesos de Operaciones

La migración 0066 guarda responsables y acompañantes por revisión de cada salida. Chrome con PostgreSQL temporal verificó la persistencia, el rechazo de duplicados y la conservación de una asignación quitada en el historial. Las rutas de Transporte, Hotelería y Coordinadores llevan a la ficha logística existente y conservan el acceso de retorno.

181 verificados, 64 parciales y 6 faltantes.

El calendario también avisa cuando solo la reserva de alojamiento queda fuera de fecha. Chrome con PostgreSQL temporal verificó el caso al adelantar el regreso y dejar vigentes todas las actividades.

La regresión posterior aprobó `alta-presencial` (5/5, Chrome con PostgreSQL temporal) y `caja` (11/11, Chrome con PGlite). El mismo grupo ficticio conservó las cuentas de sus dos pasajeros y el historial del cierre del viaje. Caja comprobó anulaciones, arqueo por moneda y conservación de diferencias. La cobertura reforzada corresponde a requisitos ya verificados.

### Consultas de Turismo Tradicional

La migración 0067 incorpora el registro y seguimiento de consultas recibidas. Chrome con PostgreSQL temporal verificó el alta desde el menú, la edición con paquete opcional, la búsqueda por texto y estado, y la persistencia al recargar. Ventas estudiantiles recibió 403 y la reserva ficticia conservó su registro.

182 verificados, 64 parciales y 5 faltantes.

### Reporte de reservas de Turismo Tradicional

Reportes → Reservas agrupa reservas y plazas por paquete y estado desde la fuente vigente. Chrome con PostgreSQL temporal verificó el acceso desde el menú, los totales y el filtro sin coincidencias. La verificación amplía la evidencia de Reservas dentro de los 251 requisitos existentes.

La regresión detectó que faltaba indexar la clave foránea del paquete en Consultas. Se incorporó el índice a la migración local 0067. La segunda ejecución de `npm test` dejó 365 pruebas aprobadas, 4 omitidas y 0 fallos.

### Disponibilidad de Turismo Tradicional

La vista del panel consulta cupos del catálogo y plazas de Reservas. Chrome con PostgreSQL temporal verificó el acceso desde el menú, el rechazo de una confirmación que excedía el cupo y la liberación de las plazas al cancelar. Las solicitudes pendientes se muestran por separado. La edición de cupos sigue en el catálogo.

183 verificados, 63 parciales y 5 faltantes.

### Destinos de Turismo Tradicional

La vista agrupa los paquetes turísticos existentes por destino y distingue los activos. Chrome con PostgreSQL temporal verificó el acceso desde el menú, la agrupación que ignora mayúsculas, la exclusión de otros destinos al abrir Disponibilidad y la conservación del destino al filtrar por estado.

184 verificados, 62 parciales y 5 faltantes.

### Próximas salidas de Turismo Tradicional

Chrome con PostgreSQL temporal verificó el orden por fecha, la exclusión de viajes pasados y estudiantiles y el acceso a Reservas con el paquete preseleccionado. Esta vista amplía la cobertura de B-15. El listado nominal de pasajeros sigue pendiente.

### Pasajeros de Turismo Tradicional

La migración local 0068 permite registrar nombres desde Reservas y limita las asignaciones a las plazas reservadas. Los registros anteriores conservan sus plazas con la lista nominal vacía. Chrome con PostgreSQL temporal verificó la distinción entre titular y pasajero, el rechazo al superar plazas y la exclusión de reservas canceladas. Operaciones de Turismo Tradicional queda verificada junto con Próximas salidas y Proveedores.

185 verificados, 61 parciales y 5 faltantes.

### Inicio de Turismo Tradicional

El selector de unidad abre el tablero de Turismo con paquetes activos, consultas y reservas pendientes y próximas salidas. Cada contador abre su pantalla de origen. Chrome con PostgreSQL temporal verificó los conteos, la persistencia de la unidad y el filtro de reservas pendientes. Es una mejora de navegación dentro del alcance existente.

### Clientes y ventas presenciales de Turismo en Caja

El alcance confirmado usa Caja para clientes con cobros y para ventas presenciales. Chrome verificó los accesos de Clientes y Ventas al mismo registro, el historial filtrado, la seña, el pago total y la conservación del arqueo. Las cuatro suites de navegador pasaron. El recorrido integral conservó el mismo grupo ficticio hasta el cierre del viaje. La regresión general aprobó 365 pruebas, con 4 omitidas y 0 fallos.

187 verificados, 59 parciales y 5 faltantes.

### Filtros de colegio y temporada en Operaciones

El reporte permite combinar colegio exacto y temporada del viaje. Chrome con PostgreSQL temporal verificó el conteo del colegio elegido en un contingente compartido y la conservación de ambos filtros al volver de Logística. P-06 y P-07 siguen parciales mientras falta la cobertura comercial.

### Reportes comerciales por colegio y temporada

Comercial combina el filtro exacto de colegio con la temporada de los contratos y permite descargar todos los contratos del filtro en CSV, hasta 10.000. La conversión conserva su cálculo sobre oportunidades cerradas del colegio seleccionado. Chrome verificó el filtro y el contenido descargado. Las 22 pruebas de Atención y Comercial aprobaron, incluido el alcance de vendedor y la exportación independiente de la página visible.

189 verificados, 57 parciales y 5 faltantes.

### Exportación del reporte operativo

El CSV de salidas respeta colegio, temporada, fechas y estado. Incluye cantidades agregadas, sin nombres de pasajeros ni importes, y abarca las páginas del filtro hasta 10.000 salidas. Chrome con PostgreSQL temporal verificó el contenido descargado y la independencia respecto de la página visible. Se agrega a las exportaciones ya verificadas de Comercial, Cartera, Caja y listados operativos.

190 verificados, 56 parciales y 5 faltantes.

### Alertas de mora persistentes

Atención muestra la última observación de cada caso activo aunque corresponda a una jornada anterior. Chrome con PostgreSQL temporal verificó la alerta, su vínculo a la chequera, la rehabilitación y la reaparición tras anular un cobro. Las 40 pruebas de mora y servidor comprobaron calendario hábil, observaciones sin duplicados y el ciclo automático configurable. La cobertura general de alertas y deduplicación sigue parcial.

191 verificados, 55 parciales y 5 faltantes.

### Alertas en la agenda comercial

La agenda distingue las reuniones programadas que ya pasaron y las próximas. Chrome verificó que un vendedor abra una reunión pendiente desde el aviso y que el aviso desaparezca al registrar el resultado. Las oportunidades cerradas quedan fuera de la agenda general y conservan su historial. P-09 sigue parcial hasta verificar la cobertura operativa.

### Alertas de Operaciones

El reporte permite filtrar las salidas activas y abiertas con documentación pendiente, capacidad excedida o fechas logísticas por revisar. El filtro se aplica al resumen, a la navegación y al CSV. Chrome con PostgreSQL temporal verificó la exclusión de una salida sin incidencias y el conjunto exportado por el perfil Operaciones. Se completa P-09 junto con las pruebas de Mora y Comercial.

192 verificados, 54 parciales y 5 faltantes.

### Estado de cuenta compartido con Mi viaje

Chrome con PGlite verificó que el portal y la cuenta interna reflejan el mismo importe tras un cobro ficticio y su anulación. El saldo pasó de $87,67 a $86,44 y volvió a $87,67. El historial familiar conserva el cobro anulado. La suite del portal aprobó 21 de 21 comprobaciones. P-15 sigue parcial mientras falte definir el alcance de una posible emisión programada.

### Divergencia entre liberados proyectados y confirmados

Chrome con PGlite verificó que, al reducir temporalmente el grupo ficticio a un pasajero activo, la proyección pase de uno a cero y el panel muestre la diferencia. El cálculo confirmado y el cupo asignado se conservaron. Al reactivar el grupo ficticio, la alerta desapareció. El seguimiento periódico de P-16 continúa pendiente de definición.

### Concurrencia en Caja y transferencias

La suite de Caja con conexiones independientes a PostgreSQL temporal confirmó que, si dos operadores concilian cobros distintos con la misma referencia bancaria escrita con distintas mayúsculas, solo uno guarda el vínculo. El otro recibe 409. Repetir la conciliación exitosa devuelve el registro original y conserva el operador inicial y un solo evento de auditoría. La evidencia amplía I-16 y P-19.

### Hora de anulación en la cuenta individual

Atención y el CSV muestran la fecha y hora de anulación en horario argentino a partir del evento de auditoría. En una cuenta histórica sin evento, la fecha queda vacía. Chrome con PostgreSQL temporal verificó el movimiento, el motivo, el operador y el momento de anulación en pantalla y en la descarga. H-03 sigue parcial por cargos, bonificaciones y ajustes.

### Anulaciones por período en Cartera

Cartera agrupa los cobros anulados por contrato y moneda usando el día del evento de Auditoría en Argentina. Los importes tienen una sección propia en pantalla y en el CSV de movimientos. Los registros históricos sin evento quedan fuera de ese resumen. Chrome con PostgreSQL temporal verificó dos anulaciones por ARS 110,01 y su exclusión en otro período. Pasaron 15 de 15 comprobaciones de Cuentas. H-03 y P-03 conservan su estado parcial por los restantes tipos de movimientos.

### Segundo vencimiento e imputación parcial

PostgreSQL temporal aprobó 16 pruebas de cuentas y proyección. En la simulación, una cuota ficticia de ARS 40,00 quedó con ARS 30,00 de principal tras imputar ARS 10,00. La lectura aislada proyectó ARS 37,50 y la API operativa conservó el principal de ARS 30,00. La prueba verificó el reintento, la imputación del resto y la restauración tras anular el cobro. F-15 y H-08 siguen parciales hasta confirmar el devengamiento contractual.

### Vista previa de imputaciones parciales y anticipadas

Caja indica si el importe termina de saldar la cuota o deja un remanente. El aviso identifica como anticipado el cobro registrado antes del vencimiento de la cuota elegida. Chrome verificó el remanente de ARS 48.000,00 en Caja y el anticipo completo en el circuito integral con PostgreSQL temporal. Las dos suites aprobaron y el grupo ficticio llegó al cierre del viaje. G-10 y G-11 siguen parciales hasta definir restricciones por plan.

### PDF de liquidación aprobada por revisión

Atención permite descargar un PDF interno de cada revisión aprobada. El documento identifica solicitud, contrato, pasajero, cláusula, importes y responsables. Chrome con PostgreSQL temporal verificó la descarga de la revisión 1 luego de ejecutar la revisión 2 y el rechazo de un pasajero ajeno a la solicitud. PDFKit confirmó los datos de la revisión descargada. La validación de cláusulas reales y fórmulas de retención conserva su estado pendiente.

193 verificados, 53 parciales y 5 faltantes.

### Constancia de refinanciación aplicada

Atención permite descargar un PDF interno que conserva el plan previo, el plan aplicado, los pagos reconocidos, el saldo al refinanciar, la autorización y el cronograma aprobado. Chrome verificó la descarga vinculada a la chequera versión 2 y el rechazo de un pasajero ajeno. PDFKit comprobó los dos planes, los importes y las seis cuotas del caso ficticio. También pasó la descarga de Bajas con el generador compartido.

194 verificados, 52 parciales y 5 faltantes.

### Recibos del portal del tutor

Chrome verificó la descarga del mismo movimiento como confirmado y como anulado. La ruta rechaza la combinación con otro pasajero, requiere sesión del portal y devuelve el PDF con una política que evita su almacenamiento en caché. La suite del portal aprobó 21 de 21 comprobaciones.

195 verificados, 51 parciales y 5 faltantes.

### Contrato firmado y adenda en Mi viaje

El mismo circuito ficticio registró y aprobó el contrato y una adenda. Chrome con PostgreSQL temporal verificó que los documentos no estén disponibles para el tutor antes de publicarlos y que después pueda descargar desde Mi viaje exactamente los PDF cargados. El grupo llegó al cierre del viaje. Se completa O-05.

196 verificados, 50 parciales y 5 faltantes.

### Alta del tutor y recuperación de acceso

Las 15 pruebas de portal en PostgreSQL temporal confirmaron que la invitación se consume una sola vez, la revocación invalida sesiones y enlaces y una nueva invitación restaura el acceso únicamente a los pasajeros vinculados. La reemisión conserva la identidad y registra el operador de ambos enlaces. Se verifica el alcance de alta por invitación individual de O-01.

197 verificados, 49 parciales y 5 faltantes.

### Solicitudes visibles al tutor

El grupo ficticio permitió verificar en Chrome con PostgreSQL temporal que las familias consulten una baja registrada y una refinanciación aplicada, con fecha de registro y último cambio. La vista no expone notas, cláusulas de liquidación ni el nombre de quien autorizó. Las solicitudes se registran presencialmente en Atención. El circuito llegó al cierre del viaje y aprobó 5 de 5 comprobaciones.

198 verificados, 48 parciales y 5 faltantes.

### Tableros y accesos a tareas pendientes

Inicio estudiantil abre la conciliación con los filtros de transferencias estudiantiles pendientes. El enlace de devoluciones dirige a esa sección de Caja y Próximas salidas conserva su vista al navegar. Chrome verificó el filtro, el cambio de estado tras conciliar y la consulta del tablero tradicional desde el selector de unidad. Las dos suites de navegador aprobaron.

199 verificados, 47 parciales y 5 faltantes.

### Contactos de colegios en Comercial

La migración local 0069 vincula referentes al colegio del padrón. Se adoptó edición por Administración y consulta de Ventas limitada a colegios de su cartera. Chrome verificó alta, edición y exclusión de un contacto de otra cartera. El grupo ficticio volvió a completar el circuito en PostgreSQL temporal hasta el cierre del viaje.

200 verificados, 46 parciales y 5 faltantes.

### Asignación de vendedores y consulta de cartera

Chrome verificó C-04 desde Comercial con una oportunidad ficticia. Administración la creó y reasignó, Ventas pudo abrirla según su nueva cartera y la opción de reasignar quedó reservada a Administración. El filtro de Vendedores conservó su ruta y el reporte mostró una oportunidad abierta y una ganada para la misma cuenta.

201 verificados, 45 parciales y 5 faltantes.

### Temporada comercial del contrato

Chrome con PGlite verificó C-10. Los reportes y el CSV toman el año del catálogo antes de la firma. Después de firmar, una corrección del catálogo de 2027 a 2028 mantuvo el contrato en los resultados y totales de 2027. La simulación restauró el dato del catálogo y el mismo grupo completó el cierre del viaje.

202 verificados, 44 parciales y 5 faltantes.

### Destinos en Comercial

El reporte de contratos ganados muestra el destino, permite combinarlo con el colegio y la temporada y agrega el dato al CSV. C-09 se verificó en Chrome y PGlite con una búsqueda que excluye el grupo, otra que lo encuentra y una corrección del catálogo que conserva el destino firmado.

203 verificados, 43 parciales y 5 faltantes.

### Historial del contrato grupal

La cuenta grupal muestra cuándo se registraron el contrato original y las adendas, y quién lo hizo. Para D-16, Chrome verificó la consulta desde Atención con el mismo grupo ficticio. La API conservó una sola adenda al repetir el registro, rechazó una modificación posterior y guardó un evento para la firma y otro para la adenda. El circuito completó el cierre del viaje.

204 verificados, 42 parciales y 5 faltantes.

### Ficha operativa del contrato grupal

Administración puede descargar desde la cuenta grupal un PDF de uso interno con el destino y temporada pactados, las condiciones registradas, los planes y las adendas. Para D-12 se verificó en Chrome la descarga, el 409 antes de registrar la firma y el 403 para Atención. Se revisó visualmente el PDF del grupo ficticio.

205 verificados, 41 parciales y 5 faltantes.

### Resumen de la ficha del pasajero

La ficha de Atención incorpora Resumen con la última adhesión, plan, saldo, salida y estados documentales. Chrome verificó el resumen al recargar, que las pestañas apuntan al mismo pasajero y que Atención conserva sus permisos. E-15 permanece parcial hasta cotejar los accesos desde los demás módulos y la ficha administrativa anterior. D-03 y D-04 requieren confirmar la serie grupal y conciliar los códigos históricos con sus originales.

205 verificados, 41 parciales y 5 faltantes.

### Accesos a la ficha del pasajero

El buscador del panel y el acceso desde el perfil administrativo llegan a Resumen. Caja abre Chequera y pagos y, tras consultar otras pestañas, recupera la búsqueda y la página del listado original. Inscripciones abre al pasajero creado por la aprobación. Chrome verificó la identidad del pasajero y la lectura del mismo documento desde Atención. E-15 permanece parcial porque aún hay consultas en el perfil administrativo anterior que deben concentrarse en la ficha principal.

El padrón administrativo ofrece «Ver ficha» para abrir Resumen y «Gestión administrativa» para abrir la edición existente. Chrome verificó que el mismo pasajero abre desde el padrón, que el vínculo de regreso se conserva al cambiar de pestaña y que el formulario administrativo sigue accesible.

La pestaña «Datos y tutor» ya reúne los datos personales y de contacto, el grupo y las observaciones internas. Chrome cotejó el documento y la fecha de nacimiento ingresados en la adhesión y el correo y CUIL del tutor. Se reutilizaron los registros de personas, responsables, grupos y viajes, sin crear una segunda fuente de datos.

Para Administración, la consulta de pagos de pasajeros estudiantiles con registro vinculado ahora abre «Chequera y pagos» de la ficha principal. Chrome comprobó el saldo, el cobro y el retorno al editor, además del saldo que ve el tutor en Mi viaje. Los perfiles sin acceso a Atención conservan su consulta anterior. E-15 sigue parcial por la duplicación en otras pestañas del perfil administrativo.

Documentación y Acceso a Mi viaje de Administración abren sus pestañas en la ficha principal. Se mantiene la consulta anterior para perfiles sin acceso a Atención y queda pendiente llevar la ficha médica a la misma entrada administrativa con su actualización de estado.

Administración abre también la ficha médica desde la ficha principal. Chrome verificó la consulta al abrir, el PDF oficio, el estado al guardar y la navegación en 390 y 320 px. La prueba retuvo la respuesta de un guardado hasta abrir la ficha de otro pasajero y comprobó que su estado no cambió. El perfil administrativo anterior conserva el editor y queda pendiente consolidar su consulta de datos.

### Ficha principal del pasajero estudiantil

E-15 verificado para los pasajeros vinculados. Administración consulta datos, tutores, chequera, documentos, ficha médica y acceso a Mi viaje desde Atención. Gestión administrativa conserva el editor. Chrome verificó que una corrección se refleja en la ficha principal y que un tutor adicional de un viaje no aparece en otro viaje del mismo pasajero. Los registros sin vínculo y los perfiles sin acceso a Atención conservan su ruta anterior.

206 verificados, 40 parciales y 5 faltantes.

### Importe vigente de los cobros en el estado de cuenta

La chequera explica cómo se muestran las anulaciones. El CSV individual conserva el importe original, el motivo y el operador, y agrega el importe vigente del cobro. El caso ficticio exporta $50,00 de importe original y $0,00 vigentes para un cobro anulado, y $15,00 vigentes para el cobro confirmado. H-03 sigue parcial por los cargos, bonificaciones y ajustes pendientes.

### Filtro de diferencias en cierres de Caja

El informe de cierres permite consultar solo turnos con faltantes o sobrantes de efectivo. Los totales y la exportación usan el mismo filtro. Chrome verificó la inclusión del arqueo ficticio con faltante, la exclusión del arqueo histórico sin comparación y su recuperación al quitar el filtro. Es una consulta sobre arqueos guardados. P-17 sigue pendiente de definir y verificar las automatizaciones de Caja.

Inicio estudiantil muestra el total de cierres con diferencias y abre el informe con el filtro activo. El tablero y el informe usan la misma condición sobre el arqueo guardado. Es una alerta interna de consulta y no cambia los cierres ni el efectivo registrado.

### Separación de las unidades de negocio

A-01 verificado con seis perfiles locales. Productos Estudiantiles y las opciones de Reservas excluyen la categoría de la otra unidad y comparten los viajes mixtos. Chrome verificó que un enlace directo a Reservas devuelve a Ventas a Comercial y que Caja puede cambiar de unidad. Las API también comprobaron los permisos para Productos, Reservas y Disponibilidad.

209 verificados, 37 parciales y 5 faltantes.

### Cuentas y navegación por perfil

Configuración muestra en Roles y permisos las categorías disponibles por perfil y unidad, generadas con las mismas reglas que el menú lateral. Usuarios conserva el listado de cuentas habilitadas y deshabilitadas. La asignación de perfiles y la habilitación se administran en el servidor. A-05 y A-06 permanecen parciales mientras no haya administración de cuentas y roles desde el panel.

### Reintentos independientes en Caja

La apertura y cada egreso conservan identificadores independientes. El identificador de un egreso se reutiliza al reintentar en el mismo turno y se renueva al confirmar. Chrome simuló la pérdida de respuesta al registrar un retiro y al cerrar, comprobó que los formularios conservaron sus datos y verificó un solo retiro y un solo evento de cierre en la base ficticia. La prueba de devolución perdió la respuesta inicial y comprobó el reintento desde el formulario y después del cierre. PostgreSQL temporal conservó una sola devolución y un evento, y rechazó la referencia distinta con 409. P-19 sigue parcial para las demás automatizaciones.

### Recordatorios vencidos en Inicio estudiantil

Inicio y Atención enlazan los recordatorios de hoy y vencidos a la agenda filtrada. Chrome comprobó que una tarea futura queda fuera de la alerta y se puede abrir en Pendientes. Marcar el recordatorio realizado lo retira del contador y conserva su historial. P-18 sigue parcial para las notificaciones programadas.

### Condiciones contractuales al preparar una baja

Atención muestra las condiciones y adendas firmadas del contrato grupal en la pestaña de Baja. También permite abrir el contrato y volver a la solicitud. Chrome probó el contrato ficticio con firma y adenda y el caso sin condiciones firmadas registradas. L-04 permanece parcial hasta cotejar los originales y la aplicación de las cláusulas de liquidación.


### Cotejo documental del contrato grupal 60927

Fuente: copia escaneada aportada por el usuario, `CTO Nº 60927 NACIONAL CON LIB.pdf`. Se inspeccionaron las tres páginas renderizadas. El OCR local falló y se usó lectura visual. El documento se mantuvo fuera del repositorio y el cotejo omite datos personales y firmas.

| Referencia | Dato observado | Consecuencia para la implementación |
|---|---|---|
| Págs. 1 y 2, carátula y observaciones | Bariloche, temporada 2027, agosto o septiembre, sin fecha exacta de salida en la carátula. El anexo lista contado y 12 o 22 cuotas. | La fecha de corte requiere confirmar salida o quincena aplicable. Las opciones pertenecen a este contrato. |
| Pág. 2, importes | Contado ARS 2.190.000. Doce cuotas de ARS 204.990 suman ARS 2.459.880. Veintidós cuotas de ARS 134.990 suman ARS 2.969.780, frente al precio final impreso de ARS 2.969.760. | Hay una diferencia de ARS 20 en el plan de 22 cuotas. Confirmar el total o el cronograma pactado antes de habilitar la cuenta. |
| Pág. 2, Otros Servicios, puntos 8 y 12 | Figura un liberado por cada 10 pasajeros y un cupo extra de tutor acompañante por cada 20. Menciona pago al 100 % y situación del plan 60 días antes del inicio de temporada. | Confirmar el conjunto exacto que cuenta al corte, el redondeo y la fecha operativa. El cupo de acompañante requiere distinguirse del cupo para pasajero. |
| Pág. 3, Séptima y Octava | Primer período de pago del 1 al 15 y segundo del 16 al 30. Menciona dos cuotas impagas, posible rescisión y reincorporación a tarifa vigente. | Cotejar esa condición por contrato con la regla operativa confirmada de suspensión a diez días hábiles y rehabilitación por Caja. El documento no determina un recargo por segundo vencimiento. |
| Pág. 3, Décimo Primera | Exige solicitud escrita para la cancelación individual. El texto prevé retenciones de 30 % y 40 % sobre el valor actualizado según días antes de salida, y criterio del operador desde el día 29. Describe un reintegro excepcional del 90 % de lo abonado y un plazo de 15 días para devolver. | Confirmar la fecha aplicable, el tramo exacto, la base de valor actualizado y los comprobantes requeridos. La liquidación existente registra cláusula e importes autorizados. |
| Pág. 3, Vigésimo Segunda | Prevé cesión de la reserva bajo condiciones y menciona una posible retención de hasta el 10 % del total pagado para cesión posterior al plazo. | Registrar este supuesto por separado de la baja del pasajero antes de automatizar importes. |

El cotejo aporta evidencia para L-04, L-07, L-09, M-06 y M-11. La vigencia de estas condiciones en cada cuenta y las referencias internas entre cláusulas requieren validación. Los estados de verificación se mantienen y las reglas reales siguen desactivadas.

### Referencia de fechas en la liquidación de baja

El borrador indica la fecha programada del contingente y los días corridos desde el registro de la solicitud, usando la fecha local de Córdoba. Chrome verificó tres casos con el mismo pasajero ficticio: sin salida asignada, registro 45 días antes de la salida y registro 5 días después. La fecha permite cotejar la cláusula. La liquidación conserva sus importes manuales y su autorización. L-04 sigue parcial hasta confirmar la fecha aplicable y los tramos contractuales.

### Importe cobrado sin distribuir en una baja

Las revisiones muestran la diferencia entre el cobro original y la suma de la retención y la devolución aprobadas. La cuenta individual exporta esa diferencia en el CSV y conserva el valor después de que Caja registra la entrega. Chrome verificó un caso ficticio de ARS 675.000 cobrados, ARS 20 retenidos, ARS 50 devueltos y ARS 674.930 sin distribuir. La cuenta grupal también muestra el total de retenciones aprobadas y lo cobrado sin distribuir. Su CSV detalla esos importes por cada baja ejecutada. Las suites de Bajas y Cuentas aprobaron en Chrome. La diferencia es informativa. L-07 sigue parcial hasta confirmar cómo se debe tratar ese importe según el contrato.

### Diferencias entre precio acordado y cuotas

El editor de financiación compara en centavos el precio acordado y la suma de las cuotas con primer vencimiento. Indica la diferencia exacta al editar y conserva la validación del servidor. Chrome verificó un excedente ficticio de ARS 20, un faltante de ARS 0,01 y el guardado después de cuadrar los totales. El contrato 60927 sigue pendiente de confirmar con sus condiciones originales.


### Previsualización de la nómina del contrato 60927

La CLI admite el modo de solo lectura `listado.csv --padron 60927` con `EAA_XLSX_PATH` apuntando a la biblioteca local. El informe incluye conteos y números de fila. Los nombres, documentos y teléfonos permanecen en el archivo fuente.

Las dos copias del listado aportadas por el usuario son idénticas. Hay 24 filas con documentos distintos. En 23 filas el número individual tiene el prefijo 60927 y un correlativo numérico. La fila 25 contiene una etiqueta en la columna de contrato y requiere revisión antes de reconciliar. El listado no contiene cuotas ni pagos y no se importó. Q-03, Q-04 y Q-06 siguen parciales.

El modo padrón admite agregar `--comparar-copia copia.tar.gz`. Restaura una copia local aislada y coteja documento y contrato individual, con conteos y filas observadas. La prueba con un respaldo ficticio comprobó una coincidencia y dos pasajeros que estaban en la copia pero faltaban en el listado. Queda pendiente el cotejo de la nómina 60927 contra un respaldo autorizado.

### Simulación de segundo vencimiento

Administración puede simular por cuota desde Pagos. Usa las imputaciones actuales y, para el escenario, supone que el recargo pactado se aplica desde el segundo vencimiento si queda saldo. La consulta muestra el pendiente vigente, el recargo simulado y el pendiente simulado. Se corrigió la aceptación de coma decimal al configurar un recargo. Chrome verificó el día anterior y el día del segundo vencimiento con importes ficticios y sin registrar cargos. La regla real de devengamiento sigue pendiente.

### Cambios posteriores a la confirmación de liberados

La cuenta grupal indica qué datos del cálculo cambiaron, aunque la cantidad de liberados siga igual. Chrome verificó un cambio de fecha con un cupo confirmado, un cambio posterior de pasajeros activos y la desaparición del aviso al restaurar los datos de la simulación. La comparación usa las cifras guardadas, sin identificar cambios de personas que dejen iguales todos los totales. M-05 y P-16 siguen parciales para seguimiento periódico.

### Segundo vencimiento después de un cobro y su anulación

Chrome verificó que imputar el total deja la cuota sin recargo simulado y que anular el mismo cobro vuelve a mostrar la diferencia proyectada sin registrarla en la cuenta. El simulador muestra la fecha evaluada y la de segundo vencimiento. La suite de Cuentas aprobó 18 casos con PGlite.

### Diagnóstico local de padrones históricos

El modo padrón puede guardar un informe JSON si falta o se duplica una columna obligatoria. La prueba con un CSV ficticio verificó el diagnóstico antes de restaurar la copia, sin divulgar los valores de entrada. Pasaron las 15 pruebas de previsualización histórica. Q-14 sigue parcial hasta verificar la carga histórica autorizada.

### Reversiones en la conciliación histórica

El cotejo local verifica estado e imputación de cobros confirmados y anulados. La prueba con PGlite confirmó la coincidencia de una anulación, detectó si el archivo la marcaba como confirmada o la omitía y comprobó que la reversión no incrementa lo cobrado. Pasaron las 15 pruebas históricas con archivos ficticios. La conciliación de los originales autorizados sigue pendiente.

Tras refinanciar una cuenta ficticia, el cotejo distinguió las imputaciones de la revisión anterior en dos cobros, uno confirmado y otro anulado. El informe identifica el número de cuota y la revisión de origen para revisar la diferencia. La plantilla admite la columna opcional `cuota_revision_anterior`. El cotejo mantiene la compatibilidad con archivos sin esa columna y señala la revisión cuando difiere. Los pagos confirmados de revisiones anteriores cuentan en lo cobrado y sus imputaciones no se atribuyen a cuotas vigentes. Pasaron las 15 pruebas históricas.

### Conciliación de créditos arrastrados

La plantilla histórica acepta el crédito arrastrado por cuota. El cotejo de una refinanciación ficticia verificó coincidencia de cuotas, cobros y total con los créditos informados. También detectó un crédito omitido y un exceso sobre lo cobrado. Los créditos se aplican a la cuota informada y el saldo total cuenta cada cobro confirmado una sola vez. Pasaron las 15 pruebas históricas.

### Conservación del código grupal tras emitir contratos

El guardado bloquea el código grupal cuando ya identifica contratos individuales. El circuito del grupo ficticio verificó el rechazo del cambio y el guardado de una observación con el código original. La lectura con bloqueo y la escritura se hacen en la misma transacción que valida el grupo. D-03 sigue parcial para la numeración grupal automática.

### Numeración grupal optativa

Administración puede asignar el siguiente código a un contrato sin número desde el editor. La opción usa la serie explícita `contrato_grupal` en la tabla de numeración existente. Se verificó en PostgreSQL temporal el rechazo sin serie y dos altas simultáneas con números consecutivos. Chrome mostró el código nuevo al guardar el borrador. D-03 queda verificado en local. La serie real requiere conciliación antes de habilitarse (D-04).

Configuración → Numeraciones muestra el próximo código grupal y señala si ya está asignado. En el circuito ficticio, una colisión rechazó el alta y mantuvo tanto el contrato existente como el próximo número. D-04 conserva pendiente el cotejo de originales.

### Conciliación histórica de viajes mixtos

El cotejo financiero admite contratos estudiantiles de viajes mixtos, igual que el cotejo del padrón. Con un respaldo ficticio restaurado se verificó una cuenta conciliada y dos cuentas omitidas al declarar completo el contrato. Pasaron las 15 pruebas históricas. El cotejo con los originales autorizados sigue pendiente.

### Bajas en el cotejo histórico

Cuando la cuenta está dada de baja en la copia, el informe identifica esa condición y muestra por separado saldo cancelado, retención y devolución. La prueba ejecutó una baja ficticia y comprobó que registrar su devolución en Caja mueve el importe de pendiente a registrado. El caso queda para revisión si la planilla no trae la liquidación original. Pasaron las 15 pruebas históricas.

### Referencias de cobros históricos

La planilla admite `pago_referencia` para distinguir cobros con igual fecha, importe y medio. El contraste prioriza las coincidencias con referencia explícita y señala las diferencias sin mostrar la referencia en el informe. Pasaron las 15 pruebas con archivos ficticios.

### Conversión en los movimientos de la cuenta individual

Atención muestra la cotización junto al importe recibido. El CSV conserva un detalle de las conversiones por movimiento, con moneda recibida, cotización, importe convertido e importe vigente. La prueba registró USD 1,01 a ARS 1.000,500001 por dólar. La conversión de ARS 1.010,51 se conservó al anular el cobro y el importe vigente pasó a cero. Aprobaron las suites de Liberados, Bajas y Refinanciación.

### Conversión de divisas en el cotejo histórico

La plantilla acepta moneda recibida, importe original y cotización. El cotejo valida el importe en pesos con el mismo redondeo de Caja y distingue diferencias de una millonésima en la cotización aunque el importe en pesos coincida. Las columnas son opcionales para archivos anteriores. Pasaron las 15 pruebas históricas.

### Acreditación bancaria en el estado de cuenta

El CSV de Atención incluye el estado de conciliación y la fecha de acreditación por movimiento. Chrome y PostgreSQL temporal comprobaron los estados pendiente, acreditado y anulado después de la acreditación. El archivo conserva la fecha de la acreditación histórica y no incluye el identificador de la cuenta receptora ni la referencia del extracto. La suite del portal aprobó en PGlite.

### Acreditación de transferencias en el cotejo histórico

Si la planilla informa la fecha de acreditación, el cotejo la compara con Caja. La prueba verificó una transferencia todavía pendiente, la coincidencia al conciliarla, una fecha distinta y la conservación de la acreditación después de anular el cobro. Pasaron las 15 pruebas con datos ficticios.

### Prioridad de seguimiento de mora

Atención puede filtrar la cola por suspensiones previstas dentro de tres días corridos, suspensiones vigentes y rehabilitación pendiente. El filtro usa la fecha calculada con los días hábiles y feriados del contrato. Chrome con PostgreSQL temporal verificó la navegación y la prueba de mora comprobó que el caso deja el filtro de suspensión próxima cuando vence el plazo. P-18 conserva pendiente el alcance de avisos programados.

Inicio de Atención presenta hasta cinco suspensiones próximas cuando la cola filtrada encuentra casos. Cada aviso enlaza al seguimiento del pasajero y el último enlace abre la cola completa del mismo filtro. Chrome verificó el aviso y su navegación con una respuesta simulada. La prueba de calendario comprueba por separado el cambio de estado al alcanzar la suspensión.

### Regresión de respaldo y migraciones

La restauración con PostgreSQL temporal conservó ARS y USD por separado, la cotización original con seis decimales, la acreditación de la transferencia y el arqueo. También se actualizó una copia ficticia desde 0051 hasta 0071. Se comprobaron la conservación de cuentas, arqueos, propuestas autorizadas y solicitudes de baja, la protección por fila de las tablas nuevas cubiertas por la prueba y la compatibilidad de la numeración anterior. Las dos pruebas de respaldo y migración pasaron en PostgreSQL temporal. Q-15 sigue parcial hasta verificar un respaldo operativo.


### Originales de numeración y estado de cuenta Belgrano

Se leyeron los Excel originales de la carpeta de trabajo del 04/12 sin modificarlos ni incorporarlos al repositorio.

- **Numeración.** Las 16 hojas, de 2013 a 2028, tienen 1.574 filas numeradas y 1.569 códigos distintos. Los cinco códigos repetidos aparecen en 2023, 2024, 2025 y 2026 y requieren revisión. El código grupal 51826 aparece una vez en 2026. Las series recientes suben de cien en cien y conservan el sufijo de la hoja. Los rangos observados son 50126–55826 para 2026, 60127–67327 para 2027 y 70128–71728 para 2028. El máximo de una hoja describe el archivo. Queda por confirmar cuál es la serie vigente y su próximo número.
- **Cuenta grupal 51826.** Hay 33 contratos individuales distintos. Sumando las filas de detalle, el importe contratado es 41.216.822,00, los pagos 34.058.456,00 y la deuda total 7.158.366,00. Cada fila cumple importe menos pagos igual a deuda. La columna de vencimientos suma 5.573.986,00 netos, con 6.866.015,00 en valores positivos y 1.292.029,00 en valores negativos absolutos. La columna de cantidad de cuotas vencidas suma 132. La previsualización local con `--estado-grupal 51826` reproduce estos totales e informa la discrepancia de la fila 2 sin emitir datos personales. La fila de totales del archivo figura en cero en las columnas monetarias, por lo que se usó el detalle. Faltan los movimientos individuales para contrastar fechas, medios y anulaciones.
- **Migración local 0070.** Agrega un incremento configurable a la serie grupal. Los correlativos de cliente y contrato individual conservan el paso uno. El circuito ficticio comprueba que dos altas simultáneas con paso cien conservan el sufijo y que una colisión mantiene el próximo número intacto. La actualización de una copia desde 0051 comprueba que una serie existente conserva su valor y recibe paso uno por defecto. D-04 y la conciliación de saldos operativos siguen pendientes.


### Cotejo del contrato Belgrano 51826 con sus dos planillas

Se revisaron las dos páginas escaneadas del contrato, la hoja 2026 del libro de numeración y las 33 filas del estado de cuenta grupal. Se omitieron los datos personales y las firmas.

| Fuente | Dato comprobado | Consecuencia |
|---|---|---|
| PDF, pág. 1, carátula y salida | Número 51826, firma fechada el 11/04/2025, temporada 2026, Villa Carlos Paz, cinco noches y 40 pasajeros estimados. Se lee diciembre en la salida. | En este caso el sufijo 26 coincide con la temporada de viaje. La fecha de firma corresponde al año anterior. |
| Libro de numeración, hoja 2026, fila 19 | El mismo número figura con octubre/noviembre y cinco noches. | La fecha de salida requiere confirmación documental. La diferencia afecta también el corte de liberados. |
| PDF, pág. 2, observaciones | Contado de 899.990,00, 10 cuotas de 114.990,00 y 20 cuotas de 63.390,00. Los totales son 899.990,00, 1.149.900,00 y 1.267.800,00. | El precio impreso coincide con el total del plan de 20 cuotas. La hoja grupal contiene cinco cuentas por el importe de contado, cinco por el de 10 cuotas y doce por el de 20. Los importes de otras once cuentas requieren cotejo individual. Conservar el importe de cada cuenta. |
| PDF, pág. 2, otros servicios | Un liberado cada diez pasajeros con pago completo y cuotas al día 60 días antes de la salida. | El dato respalda una regla por contrato. El cálculo requiere confirmar la salida y cotejar quién reúne las condiciones. |
| PDF, págs. 1–2 | El texto remite al dorso de condiciones generales. Las páginas disponibles no incluyen ese dorso. | Sigue pendiente obtener las condiciones de cancelación y devolución del expediente. |

El contrato firmado, el padrón y la cuenta grupal tienen propósitos distintos. Los 40 pasajeros son un estimado contractual y los 33 son las cuentas incluidas en el archivo disponible. Esto deja pendientes D-04, L-04, L-07, L-09 y la conciliación operativa de los 11 importes que difieren de las opciones impresas. No se cargaron esas condiciones en una cuenta real.

### Validación de la temporada en la serie grupal

La migración local 0071 permite vincular la serie a la temporada del viaje. Con temporada configurada, el siguiente número debe terminar con los dos dígitos del año y el incremento debe conservar ese sufijo. Configuración muestra la temporada. El circuito ficticio comprobó que una serie de 2026 rechaza un alta para un viaje de 2027 sin consumir el número y que una serie de 2027 conserva su sufijo en altas concurrentes. Las configuraciones anteriores conservan su comportamiento hasta que se les asigne una temporada.

### Regresión de chequera, morosidad y cierre en Chrome

El mismo grupo ficticio completó el recorrido en PostgreSQL temporal hasta
el cierre del viaje, con transferencia conciliada, baja, devolución y arqueo.
La suite de Cuentas aprobó 18 comprobaciones, incluidas la simulación del
segundo vencimiento y la anulación de un cobro. En Atención y Mora se retiró
la respuesta simulada apenas terminó la comprobación del aviso, antes de
navegar al nuevo filtro. La suite pasó al repetirla con PostgreSQL temporal.
Se mantienen los estados de los 251 requisitos.

La regresión completa de Chrome con PGlite aprobó 21 de 22 suites en la
primera ejecución. La restante, Panel administrativo, requería la copia
local de XLSX. La prueba ahora acepta el mismo módulo local que usan los
ensayos históricos y coteja el SHA-384 con el del panel. Al repetirla con
esa configuración aprobó 83 de 83 comprobaciones, incluida la descarga
Excel. Las 22 suites quedaron verificadas entre ambas ejecuciones.

### Auditoría de exportaciones de Comercial y Operaciones

Se adaptó el registro de exportaciones del PR #84 a las rutas y filtros de
la rama local. Al entregar los datos para el CSV, el servidor registra el
reporte, actor, filtros admitidos, cantidad de filas y el momento de la
consulta. Chrome con PostgreSQL temporal verificó ambas descargas, con
Administración en Comercial y el perfil Operaciones para salidas.
El mismo grupo ficticio llegó de nuevo al cierre del viaje. El resto del
borrador #84 continúa en revisión.

### Integración de las ramas locales del 04/12

La integración incorporó las rutas alternativas de navegación por perfil,
el vínculo comercial y Liberados para contratos estudiantiles de viajes
mixtos, y la validación de celdas fijas en los estados grupales históricos.
La regresión general aprobó 380 pruebas. La prueba de actualización que
requiere PostgreSQL temporal se ejecuta por separado. La lectura del Excel
original de Belgrano reprodujo los 33 contratos y la discrepancia de la
fila de totales. Los archivos originales se mantuvieron fuera del repositorio.

Auditoría muestra el resumen de las exportaciones en Configuración. El
panel verifica reporte, corte y filtros. La prueba de perfiles confirmó
que los demás eventos conservan su detalle fuera de la respuesta de la API.
Pasaron los 83 casos del panel en Chrome y la matriz de permisos HTTP.

El listado nominal de control de salida también deja un evento al
entregar el CSV. Guarda el identificador de la salida, el operador, el
filtro de pendientes, la cantidad de filas y el corte. Se omite el texto
de búsqueda porque puede contener nombres de pasajeros. Chrome y
PostgreSQL temporal verificaron que consultar el listado o usar un
filtro inválido no registra una exportación.

La exportación del estado de cuenta individual registra el identificador
del pasajero, el operador, el corte y la cantidad de filas de datos.
Chrome con PostgreSQL temporal cotejó la cantidad con el CSV descargado,
incluidos más de cien movimientos y sus secciones adicionales. Pasaron
los 18 casos de Cuentas.

El CSV de la cuenta grupal registra el contrato, el operador, el corte y
el total de filas de datos. Consultar la cuenta sigue siendo una lectura
sin evento de exportación. Chrome con PostgreSQL temporal comprobó dos
descargas antes y después de agregar una cuenta y verificó los conteos.
También pasó la suite de Bajas.

### Inicio estudiantil y agenda comercial

Se adaptaron del PR #84 el indicador de contratos en borrador y las cinco
próximas reuniones programadas. Sus enlaces reutilizan la lista de
contratos pendientes y el detalle de la oportunidad. Chrome verificó el
contador, el enlace comercial y la exclusión de reuniones pasadas o
canceladas. Con un contrato en borrador por categoría se verificó que el contador y la lista incluyan los estudiantiles y mixtos, y excluyan Turismo Tradicional. Pasaron los 84 casos del panel.

### Consultas en la búsqueda de Turismo Tradicional

Se adaptó la búsqueda de Consultas del PR #84 a la bandeja de la
migración local 0067. Administración y Agencia pueden abrir la bandeja
filtrada desde el buscador del panel de Turismo Tradicional. Chrome
con PostgreSQL temporal encontró la consulta «Familia Núñez ficticia»
al buscar «Nunez» y comprobó el filtro «Iguazu» en el directorio.
La prueba conserva la separación de unidades y los permisos de Ventas.

El reporte de Reservas muestra la fecha de corte y exporta los resultados
filtrados en CSV por paquete, destino y estado, con los totales de reservas
y plazas. Chrome con PostgreSQL temporal verificó el archivo y su evento
en Auditoría. El evento conserva los filtros de estado y paquete. El
texto de búsqueda puede contener nombres o teléfonos y queda fuera.

### Filtros de preparación logística

Se adaptaron los filtros del PR #84 a la última revisión de logística de
la rama local. Transporte, Hotelería y Coordinadores distinguen las
salidas con datos registrados y permiten listar las que todavía no los
tienen. El cálculo reconoce los datos estructurados y el texto de las
revisiones anteriores. Chrome con PostgreSQL temporal comprobó los tres
filtros y el regreso desde la ficha logística.


### Correcciones locales con agentes aislados

Tres agentes trabajaron desde el commit común aa041e5 en ramas y worktrees
separados. Se revisaron sus commits antes de incorporarlos a desarrollo.
Se conservaron los cambios simultáneos presentes en la copia de integración.

- Comercial y Liberados admiten los contratos estudiantiles de viajes mixtos.
  Las pruebas rechazan el vínculo de un contrato de turismo tradicional y
  conservan las reglas explícitas del contrato para calcular Liberados.
- El menú asigna las rutas alternativas al perfil correspondiente. Chrome
  verificó Atención y Caja con los enlaces de sus áreas y sin errores JavaScript.
- Caja recupera créditos confirmados disponibles aunque el cobro quede fuera
  de los cien últimos movimientos. La prueba HTTP cubre reparto parcial,
  reintento, cuota ajena, agotamiento, anulación y refinanciación. PGlite,
  PostgreSQL temporal y Chrome verificaron el caso. La suite de Caja aprobó
  doce comprobaciones en Chrome.
- La cuenta grupal histórica detecta fórmulas y errores de Excel antes de
  usar sus resultados. El diagnóstico indica hoja, fila y celda. Las pruebas
  con XLS y XLSX ficticios conservaron intacta la fuente.

Los 251 requisitos originales se conservan en el mismo orden. La matriz
mantiene 209 verificados, 37 parciales y 5 faltantes. Estas correcciones
amplían la evidencia de circuitos existentes. Las reglas comerciales y la
aceptación de los históricos continúan pendientes.

### Regresión cruzada de los cambios del PR #84

La verificación general aprobó 381 pruebas. La prueba de migraciones
omitida en la corrida general pasó por separado en PostgreSQL temporal,
junto con la restauración del respaldo ficticio. En Chrome con
PostgreSQL temporal pasaron Alta presencial, Operaciones y Directorios.
El mismo grupo conservó sus cuentas, el arqueo y el cierre. Los estados
siguen en 209 verificados, 37 parciales y 5 faltantes.


### Historial de la lista autorizada de salida

La migración local 0072 adapta la tabla que propuso Franco en el PR #84.
PostgreSQL temporal verificó que la actualización desde 0051 conserva
los contingentes y sus datos. La tabla protege el acceso por fila,
rechaza revisiones duplicadas y exige observación si hay pendientes.
Las revisiones guardadas son inmutables. La API registra la lista de
pasajeros activos y su control, sin copiar importes. El circuito en
PostgreSQL temporal verificó el rechazo de una lista desactualizada, la
observación obligatoria ante pendientes, el reintento sin duplicación y
la lectura del historial después del cierre. Chrome verificó en el panel una segunda revisión autorizada y su consulta después de cerrar el mismo viaje. La autorización registra la revisión sin conceder excepciones a los bloqueos de salida.


### Integración verificada de créditos y repartos históricos

La columna opcional `pago_imputaciones` de PAGOS permite cotejar el reparto
explícito de un cobro entre varias cuotas. Sus elementos indican cuota_numero,
monto decimal como texto y revision_anterior opcional. Al usarla quedan
vacías cuota_asociada y cuota_revision_anterior. Se admite remanente y se
rechazan cuotas repetidas dentro de la misma revisión, montos superiores
al cobro y JSON inválido. La plantilla incluye el formato y sus límites.
Las 21 pruebas históricas verificaron reparto, orden, revisión anterior,
anulación y una diferencia de un centavo, con compatibilidad de la fuente
anterior. La aplicación integral de archivos históricos continúa pendiente.

La copia fija c6c7a4f aprobó 383 pruebas generales, con una omitida de
migraciones que requiere PostgreSQL temporal. Caja y el recorrido del grupo
ficticio hasta el cierre aprobaron en Chrome desde esa copia. La nueva demo
está en http://localhost:54583/admin/#/admin/caja, con acceso libre local y
datos ficticios en memoria. Chrome verificó la pantalla sin errores JavaScript.
Los estados de la matriz se conservan. No se agregaron migraciones en esta etapa.


Chrome con PostgreSQL temporal verificó que Operaciones puede autorizar
y Agencia puede consultar la revisión con edición bloqueada por la API.
Cambiar el apellido de un pasajero después de consultar impide guardar
esa revisión anterior. Un cambio después de autorizar marca la lista
guardada como desactualizada y conserva un solo evento de autorización.

Los CSV de Comercial y Operaciones incluyen la misma fecha de corte que
el evento de exportación. Chrome con PostgreSQL temporal cotejó ambos
archivos con sus eventos y repitió el cierre del grupo ficticio. La
regresión general aprobó 383 pruebas. La prueba de actualización,
omitida en esa corrida, ya pasó por separado con PostgreSQL temporal
hasta 0072.


### Gestión de cuentas e importación aplicada en copia local

Usuarios permite administrar el nombre y la habilitación de las seis cuentas
configuradas, con versión, auditoría y revocación de sesiones. La reactivación
requiere un nuevo ingreso y Admin permanece habilitado. El cambio de nombre
de la propia cuenta también cierra su sesión. Las credenciales y los perfiles
efectivos conservan su configuración del servidor. PGlite, PostgreSQL temporal
y Chrome verificaron el recorrido y sus límites por perfil. A-05 conserva
pendiente la provisión de nuevas cuentas. A-06 conserva pendiente la definición
de los perfiles adicionales y la administración de sus asignaciones.

El nuevo scripts/aplicar-historicos-local.js aplica una plantilla sobre una
copia PGlite y publica otra copia, con cotejo antes del commit, transacción de
lote, reintento idempotente, huella de la fuente y publicación exclusiva de
archivos. El ensayo ficticio verificó cuentas, cuotas, cobros confirmados y
anulados, imputaciones repartidas, chequera PDF y conciliación posterior.
Los fallos tardíos revierten todo el lote. Un fallo de publicación retira las
salidas nuevas. Los archivos originales se conservaron byte a byte.

La aplicación exige pasajeros, contratos y planes activos ya existentes,
coincidencia exacta del calendario y total, DNI y ARS. La fuente no contiene
información para reconstruir revisiones anteriores. La restricción vigente
de pagos en divisas exige una sesión de Caja y la tabla de cobros admite
solo confirmado y anulado. Esos casos se rechazan. El informe JSON se
publica en éxito y los errores se informan por stdout. Las tareas Q conservan
su alcance pendiente de históricos completos y aceptación de los originales.

Los 251 requisitos originales se conservan. El corte posterior a Usuarios
registra 209 verificados, 37 parciales y 5 faltantes. La verificación general
de la integración aprobó 401 pruebas con una omitida. Las nueve pruebas de
Usuarios y restauración en PostgreSQL temporal pasaron por separado.

La prueba de diseño de escritorio y móvil incorpora el ajuste del PR
#84 para esperar el panel correspondiente a la ruta nueva antes de
medirlo. Chrome aprobó los 86 casos del panel, incluidos los anchos de
320 a 1920 píxeles.

El modo de estado grupal histórico admite `--comparar-copia`. Coteja los
importes contratado, pagado y pendiente con las cuentas vigentes del
contrato en una copia restaurada. El informe señala filas y diferencias,
sin publicar nombres ni números individuales. Los vencimientos de la
planilla se informan por separado porque su fecha de corte puede diferir
de la copia. Pasaron 21 pruebas de históricos con un respaldo ficticio.

### Aplicación histórica en una copia local

Se integró la primera etapa del aplicador de la plantilla histórica.
Solo opera con el entorno de una copia PGlite local. Comprueba la huella
del lote y concilia antes de confirmar la transacción. Las pruebas
ficticias cubrieron repartos entre cuotas, cobros anulados, solicitudes
concurrentes y reversión completa ante un error de datos o de auditoría.
Pasaron 29 pruebas de históricos en esa etapa. El comando de aplicación en copia local quedó integrado luego y verificó que se pueda restaurar el respaldo generado, leer la chequera y repetir el lote sin cambios en el origen. Pasaron 32 pruebas conjuntas. Queda verificar la importación con un respaldo autorizado y datos operativos.

### Gestión local de cuentas existentes

Administración puede editar el nombre y habilitar o deshabilitar cuentas
existentes. La modificación queda auditada y revoca la sesión afectada.
La cuenta principal conserva su acceso administrativo. Los perfiles y
las credenciales se gestionan en la configuración del servidor.
Chrome verificó los cinco casos de Usuarios y el circuito integral. Una
primera ejecución de Panel se interrumpió por «Route is already handled!»
en Playwright. Al repetirla por separado aprobó los 86 casos. La
regresión general aprobó 401 pruebas con una omitida por requerir
PostgreSQL temporal.

Se ajustó la prueba de Pagos para hacer una sola navegación al simular
la base indisponible y para tolerar peticiones que Chromium ya resolvió
durante una recarga. Pasaron los 86 casos del panel en la corrida posterior.


### Verificación consolidada de la etapa paralela

Se reunieron los avances simultáneos de la rama de desarrollo con Usuarios
y la aplicación histórica local. Los cruces de documentación se resolvieron
conservando la evidencia de ambos lados. La provisión de nuevas identidades
y la asignación de perfiles continúan pendientes, por lo que A-05 y A-06
conservan estado parcial.

El aplicador y el cotejo admiten ahora el calendario anterior con segundo
vencimiento y sin campo de recargo, interpretándolo como cero, igual que la
cuenta vigente. El ensayo verifica importación, chequera y reintento. Las
33 pruebas históricas pasaron.

La versión consolidada aprobó 402 pruebas generales, con una omitida por
necesitar PostgreSQL temporal. Las nueve pruebas de Usuarios y restauración
pasaron en PostgreSQL temporal. Se verificaron las 23 suites de Chrome antes
de reunir los cambios simultáneos y se repitieron Panel, Cuentas y Mora
sobre la versión consolidada, con 3 de 3 suites aprobadas. Usuarios abre
con seis cuentas y sin errores JavaScript en la nueva demo local.

Demo de esta etapa, con datos ficticios en memoria y acceso local directo:
http://localhost:59133/admin/#/admin/configuracion?vista=usuarios

La rama de entrega local es agustin/paralelo-etapa2. La matriz mantiene los
251 requisitos originales, con 209 verificados, 37 parciales y 5 faltantes.

En Auditoría, Administración puede consultar la cuenta, el operador y
si se actualizó el nombre o cambió la habilitación. Chrome verificó la
deshabilitación y la reactivación, sin mostrar el nombre editado en el
resumen de auditoría. La asignación de perfiles conserva el origen
acordado en la configuración del servidor.

### Recuperación de correos de adhesión

La prueba local de recuperación de correo confirmó que un error automático tardío conserva el envío confirmado y que un reenvío manual conserva su propio resultado. Pasaron siete pruebas con PGlite y un proveedor simulado.

La recuperación al iniciar recorre los pendientes recientes en lotes de
25. La prueba de persistencia verificó que dos fichas con la misma fecha
se recorren sin repetir ni omitir filas. La ventana y los estados de
recuperación siguen cubiertos por las siete pruebas locales de correo.

La prueba del recuperador completo simuló 27 fichas. Un error en la
última ficha del primer lote no interrumpió el segundo lote. El proveedor
simulado recibió una clave estable por ficha, en el orden esperado.
Pasaron las ocho pruebas del correo.

### Regresión del grupo ficticio con la recuperación de correo integrada

Chrome y PGlite aprobaron los cinco casos de la suite de alta presencial
en 01f129e. Se repitieron la propuesta y el contrato, el anticipo, la
imputación, el arqueo, la transferencia, la refinanciación, la baja con
devolución, la asignación de un liberado y el cierre del mismo viaje.
El portal conservó el acceso del tutor a su documentación y comprobante.

Las tres suites de navegador de mora, bajas y refinanciación aprobaron
sobre a0de137 con datos ficticios. Verificaron la nota presencial de
Atención con autor, el circuito de autorización y devolución en Caja, y
la renovación de la autorización de refinanciación tras un nuevo cobro.

La regresión general con puertos locales aprobó 394 pruebas y omitió
nueve optativas de formatos históricos y actualización de PostgreSQL.
La prueba HTTP adicional del segundo vencimiento pasó con las 14 pruebas
de cuentas. Verificó el cambio de importe proyectado en la fecha exacta,
la validación de fechas y la sesión obligatoria. Después de anular el
cobro, la simulación conservó intacta la respuesta de la cuenta.

### Regresión optativa de importaciones y migraciones

Se ejecutaron las nueve pruebas omitidas de la regresión general junto
con las demás pruebas de sus tres archivos. Pasaron las 26 pruebas con
hojas ficticias, PGlite y PostgreSQL temporal. Los formatos XLS, XLSX y
CSV dieron la misma conciliación. La copia restaurada conservó chequera,
comprobantes, arqueo y ficha médica. También pasó la actualización desde
0051 con datos preexistentes. La conciliación con un respaldo operativo
autorizado sigue pendiente.

Chrome aprobó también los 18 casos de Cuentas en la rama integrada. Desde
Pagos, Administración puede abrir la cuenta y simular antes o en la
segunda fecha. Se cotejó el resultado con la cuota saldada y después de
anular el cobro. La suite verificó además los CSV de cartera y estados
individual y grupal, y el cronograma a 320, 390 y 1440 píxeles.

### Arqueos históricos incompletos

El resumen de Caja tolera campos históricos con formato incompatible.
La pantalla y el CSV conservan el turno y muestran la ausencia de datos,
sin convertirla en cero. La prueba HTTP pasó con PostgreSQL temporal y
Chrome aprobó los 12 casos de Caja con PGlite, incluido ese cierre.

PostgreSQL temporal verificó un arqueo con diferencia ausente en pesos y
un faltante de 25 centavos en dólares. El reporte avisó que había un cierre
incompleto y conservó el faltante válido en su moneda.

### Aprobación mientras se actualiza el estado del correo

La regresión en PostgreSQL temporal reprodujo un 409 al aprobar una ficha
si se actualizaba el estado del correo después de abrirla. La versión de
revisión ahora se calcula sobre los datos de la ficha y su inscripción,
sin los campos de entrega ni la marca de actualización general de la
ficha. La prueba modificó el estado de entrega entre lectura y aprobación.
También se verificó que dos operadores con la misma versión sigan sin
poder sobrescribir sus revisiones. Pasaron las 23 pruebas de Atención.

La regresión completa en 1d77e26 aprobó 404 pruebas sin fallos ni
omisiones, con XLSX y PostgreSQL temporal habilitados. Chrome con
PostgreSQL temporal aprobó también los cinco casos del grupo ficticio
hasta el cierre del viaje.

El reporte también detecta una moneda esperada que no figura en el
desglose de diferencias. La prueba HTTP en PostgreSQL temporal verificó el
aviso y la conservación del faltante válido en otra moneda.

La aplicación histórica en copia local ahora guarda un informe de rechazo
cuando falla el lote. Se integró el cambio de la rama de diagnósticos.
Pasaron cinco pruebas con datos ficticios. Verificaron el rechazo del
segundo pasajero con reversión del lote, la conservación del respaldo de
origen y del destino preexistente, y un informe sin valores de las celdas.

### Extractos bancarios en una copia histórica

Se integró el cotejo de cuenta, referencia de extracto, fecha, moneda e
importe acreditado. Los formatos anteriores conservan compatibilidad.
La comparación de referencias sigue el criterio de Caja. Pasaron 37
pruebas locales, incluidas la duplicación de extracto con reversión del
lote, la transferencia anulada y la restauración de la copia. Los
extractos y respaldos operativos autorizados siguen pendientes.


### Perfiles efectivos, informes de error y conciliación histórica

La migración 0073 agrega perfil_asignado opcional a las cuentas existentes.
El valor ausente conserva el perfil del servidor. Administración puede
asignar Agencia, Atención, Caja, Vendedor u Operaciones a los agentes,
y volver al perfil del servidor. El cambio revoca las sesiones. La API y
la restricción de la base impiden elevar un agente a Administración.
Comercial usa los vendedores efectivos habilitados, conservando el
historial de las oportunidades. La lectura de metadatos funciona antes
de aplicar 0073. Una asignación que requiere esa columna devuelve 503
hasta disponer del esquema. Esta migración se ensayó solo en local.

El CLI de aplicación guarda los diagnósticos de error en el informe nuevo
solicitado, con permisos 0600 y contenido igual a stdout. Si el informe
no puede guardarse, conserva el motivo principal y marca el fallo del
informe. Las pruebas preservan los originales y evitan publicar una copia
parcial. También verifican la copia importada a través de la API de Caja.

La fuente histórica admite cuenta y referencia de extracto junto a fecha
de acreditación. El lote local conserva esa conciliación, incluso después
de anular el cobro, y rechaza referencias bancarias duplicadas. El cotejo
usa el importe y la moneda recibidos de una conversión ya existente y
el mismo criterio de igualdad de referencias que Caja. Las diferencias
se informan sin publicar los valores bancarios.

La versión consolidada aprobó 412 pruebas generales con una omitida.
PostgreSQL temporal aprobó las 13 pruebas de Usuarios, Perfiles y
restauración. Chrome aprobó cuatro suites finales de Caja, recorrido del
grupo ficticio hasta el cierre, Perfiles y Usuarios. En la integración previa
también pasaron Panel y Comercial. El panel se repitió en forma aislada
tras un timeout de navegación y aprobó sus 86 comprobaciones.

La demo actualizada está en
http://localhost:65115/admin/#/admin/configuracion?vista=usuarios
con acceso local directo y datos ficticios en memoria. La lectura del
formulario mostró los cinco perfiles y la opción del servidor, sin errores
JavaScript. La rama local de entrega es agustin/paralelo-etapa2.

Los 251 requisitos originales conservan su orden y sus estados. La matriz
mantiene 209 verificados, 37 parciales y 5 faltantes. La provisión de nuevas
identidades, los perfiles adicionales y la aceptación de los originales
conservan sus dependencias documentadas.

### Asignación local de perfiles

Se integró la migración 0073 en la rama de desarrollo. Administración
puede asignar perfiles existentes, consultar su origen y restaurar la
asignación del servidor. El cambio exige una sesión nueva y deja los
perfiles anterior y nuevo en Auditoría. Pasaron 12 pruebas HTTP y nueve
casos de Chrome. También se probó la actualización de una copia con
cuentas anteriores. Queda confirmar las asignaciones reales de Gerencia
y Contabilidad y sus atribuciones.

La regresión completa de 1e83705 aprobó 413 pruebas sin fallos ni
omisiones. Incluyó la actualización de una base temporal desde 0051
hasta 0073, el perfil anterior en cuentas existentes, la revocación de
sesiones y las importaciones históricas. La demo local se verificó con
HTTP 200 en http://localhost:64888/admin/ y datos ficticios.

### Regresión de las suites del PR #83

Se cotejaron las puntas locales conocidas de los PR #83 y #84. El
formato horario y los ajustes de Panel, Caja, Operaciones y Ficha de
Franco se incorporaron en 61b52d5. El guion de alta conserva el asistente
y el recorrido ampliado del grupo. La lista autorizada del PR #84 se
adaptó con la migración 0072 y una huella que comprueba identidad y estado
de control, además de pertenencia al contingente.

En 6844b5a, Chrome aprobó Alta presencial (5), Caja (12), Operaciones
(4) y Ficha (58). El primer intento de Panel aprobó 85 de 86 casos y
quedó pendiente Excel porque faltaba indicar la biblioteca local.
Al repetir con la biblioteca indicada, aprobó los 86 casos.

### Regresión completa de navegador

Chrome aprobó las 24 suites de navegador en e4ded79 con datos ficticios,
PGlite y la biblioteca local de Excel. Se verificó el circuito integral,
los controles de Caja y Operaciones, los permisos, la documentación y
el portal familiar, además de los cambios de perfiles.

PostgreSQL temporal verificó que la suspensión por mora conserva el
contingente, el contrato, el plan y el precio pactado. Tras pagar las
cuotas vencidas y rehabilitar en Caja, el pasajero recupera el estado al
día con la misma cuenta. Pasaron dos pruebas de mora y la suite de
Atención en Chrome. La pérdida contractual de precio o reserva queda
pendiente de sus reglas específicas.

### Excel en reportes de Comercial y Operaciones

Se incorporó el exportador XLSX del PR #84 al circuito vigente de
reportes. Conserva el CSV y usa el mismo conjunto filtrado y auditado.
El archivo Excel contiene la hoja Filtros con la fecha de corte y una
hoja de datos. Chrome abrió ambos archivos generados, cotejó su contenido
filtrado y comparó la fecha de corte operativa con el evento guardado.
Pasaron Comercial y Operaciones. Excel usa la biblioteca que ya carga el
panel y el CSV sigue disponible si la biblioteca no responde.

El reporte de Reservas de Turismo Tradicional incorporó también el Excel
del PR #84. Chrome verificó el CSV y el XLSX con el filtro de reservas
confirmadas, un paquete y dos plazas. El XLSX conservó el estado filtrado
y la fecha de corte del evento de auditoría. Pasó la suite de Turismo.

La revisión del PR #84 recuperó las hojas de Conversión y Temporadas
para Comercial y de Destinos para Operaciones. El servidor obtiene
resúmenes y detalle en una misma lectura y solo carga los agregados
de exportación cuando se solicita Excel. Chrome comprobó el contenido
de esas hojas y que los CSV conservaron su formato.

La regresión general de 9b19dab aprobó 414 pruebas sin fallos ni
omisiones. Chrome con PostgreSQL temporal aprobó los cinco casos del
grupo ficticio hasta el cierre. La demo actualizada con Excel y los
resúmenes de reportes abre en http://localhost:54382/admin/ con datos
ficticios.

### Alta de cuentas administrativas

A-05 pasa a verificado. La migración 0074 conserva las cuentas existentes y habilita el alta desde Configuración. PostgreSQL local aprobó 20 pruebas y Chromium aprobó las 3 suites de cuentas y perfiles. La auditoría conserva sus 251 requisitos: 210 verificados, 36 parciales y 5 faltantes.


### Alta de identidades y catálogo de cuentas bancarias

La migración 0074 incorpora identidades administrativas provisionadas, con
usuario permanente, solicitud idempotente y nombre de variable de credencial
generado en ASCII. El valor de la contraseña permanece en el entorno. La
misma identidad aparece en Usuarios, Estado del sistema y los consumidores
del perfil efectivo. El alta repetida recupera el registro actual y conserva
las ediciones posteriores. La API y la base protegen la identidad y su
historial. La migración se verificó desde 0073 conservando las cuentas y
sesiones previas. A-05 queda completa y verificada en local. Los perfiles
adicionales de Gerencia y Contabilidad siguen pendientes en A-06.

El catálogo bancario tiene alta, edición, inactivación, reactivación, búsqueda,
filtros de estado y moneda y paginación. Solo Administración accede a la API.
Los conflictos de versión se rechazan y una falla de auditoría revierte la
operación. Se verificó que las conciliaciones existentes conservan su cuenta
y referencia después de renombrar o inactivar el registro del catálogo. La
migración 0075 habilita este subsector de Configuración. A-09 conserva los
otros ajustes pendientes.

La aplicación histórica recorrió XLSX, XLS y CSV hasta la copia restaurada,
la chequera PDF, la API autenticada de Caja, el cotejo y el reintento. La
fixture conserva el documento con ceros iniciales. El CSV incluye BOM,
separadores, saltos y comillas, además de una transferencia acreditada con
cuenta y referencia de extracto explícitas. Las fuentes y el respaldo se
conservaron byte a byte. Los originales operativos mantienen su aceptación
pendiente.

La entrega consolidada aprobó 423 pruebas generales con una omitida. Las
22 pruebas seleccionadas de Usuarios, Perfiles, Identidades, Cuentas bancarias
y restauración pasaron con PostgreSQL temporal. Las 26 suites completas de
Chrome aprobaron. El mismo grupo ficticio volvió a completar el cierre del
viaje. Se incorporaron las exportaciones locales revisadas de Franco y la
protección del directorio CSV desde la punta 48e76b8, conservando las ediciones
abiertas de la otra copia.

La matriz conserva las 251 funcionalidades originales y registra 210
verificadas, 36 parciales y 5 faltantes. Las migraciones 0074 y 0075 se
aplicaron exclusivamente en las bases temporales de prueba.


### Quinta etapa paralela: importaciones y consistencia de los reintentos

Se integraron los aportes a898b87 (ensayo de importaciones), 75c1df5
(concurrencia de Liberados), ca5060a (reenvío manual) y 3ea21f9
(supervisión de mora) en la rama local de entrega. También se conservó la
punta 6c30983 de la otra copia, incluidos reportes, plantillas, consultas de
cuentas conciliadas y la prueba de avisos de mora. Los conflictos se
resolvieron en la rama de entrega, sin modificar los worktrees de origen.

Configuración → Importaciones recibe un XLS/XLSX o cuatro CSV y ensaya en
otra instancia PGlite. Una instantánea de la demo espera el commit o
rollback de las operaciones en curso. Solo Administración accede; un pool
PostgreSQL sin copiaLocal rechaza el ensayo. Se reutilizan la plantilla,
el lector y el aplicador previos. Los originales no se modifican. Se
verificaron fechas de Excel de 1900 y 1904 con seriales explícitos y zona
Asia/Tokyo, evitando desplazamientos de día en el transporte. Una falla
posterior conserva la copia descargable del último lote conciliado.

La revisión de Liberados reprodujo tres carreras reales con cobro,
anulación e imputación. Observe y confirm bloquean primero los pasajeros
ordenados y después el contrato; assign conserva el mismo orden. Una
adhesión nueva entre ambas lecturas exige reconsultar con 409. Las siete
pruebas de PostgreSQL temporal cubren además refinanciación, primera
asignación concurrente y reintentos sin duplicar confirmaciones o eventos.
Las reglas comerciales del beneficio permanecen pendientes.

La migración 0076 registra intentos manuales de correo sin almacenar el
cuerpo, el PDF ni credenciales. Una clave estable de proveedor, la huella
del sobre y una reserva confirmada permiten recuperar una respuesta
perdida o un commit fallido dentro de 23 horas. Si cambia el contenido o
vence la ventana se requiere una decisión explícita para otro intento.
El nonce opaco sobrevive a la sesión vencida del mismo usuario y se borra
al cerrar sesión explícitamente o ingresar con otra cuenta. Un resultado
automático anterior queda en Auditoría sin tapar el último manual. La
compatibilidad sin 0076 se probó. Todo correo de prueba usó un transporte
simulado; no se activaron envíos reales.

Configuración también consulta el estado y resumen real del observador de
mora de esa instancia, con fechas de Córdoba, contadores y errores seguros.
El diagnóstico se reinicia con el servidor y lo aclara en pantalla. No se
alteraron el intervalo, el flag, la rehabilitación ni los recargos.

La aceptación de originales y las reglas del dueño conservan sus estados
pendientes. Esta etapa no acredita migraciones, correo ni datos de
producción.


#### Evidencia consolidada de la quinta etapa

Código verificado: 89e803d, integrado en agustin/paralelo-etapa2.

- `npm run check`: 447 casos, 439 aprobados, 8 omitidos en el modo general,
  cero fallos. Los ocho casos condicionados a PostgreSQL se ejecutaron en
  la tanda separada.
- PostgreSQL temporal: 37/37, incluyendo restauración/migraciones,
  identidades, perfiles, bancos, las siete carreras de Liberados y los ocho
  escenarios de reenvío. Sin omisiones ni fallos.
- `npm run test:e2e`: 29/29 suites Chrome, incluido el mismo grupo ficticio
  desde Colegio hasta cierre del viaje, PDF y portal.
- Demo fija: http://localhost:50568/admin/, copia
  `/private/tmp/eaa-demo-entrega-etapa5` desde 89e803d. Usuarios, bancos,
  Importaciones y Plantillas abren sin errores de página. Importaciones
  también se revisó en 390 px sin desbordamiento.

Logs reproducibles de esta sesión: /private/tmp/eaa-etapa5-check.log,
/private/tmp/eaa-etapa5-postgres.log y /private/tmp/eaa-etapa5-chrome.log.
Las capturas están en /private/tmp/eaa-etapa5-demo-importaciones-1440.png
y /private/tmp/eaa-etapa5-demo-importaciones-390.png.

La matriz mantiene 251 requisitos: 210 verificados en local, 36 parciales y
5 sin implementar. Se conserva su orden y denominación originales. Las
migraciones 0001–0076 son consecutivas y solo se ensayaron en bases
ficticias. No hay autorización implícita para publicar esta entrega ni
para aplicar reglas o escrituras en datos reales.


### Sexta etapa: verificación de datos y trazabilidad

La revisión de cumplimiento encontró y reprodujo errores independientes
de las reglas comerciales:

- Un grupo válido para la API podía tener nivel, viaje, curso y división
  vacíos. El normalizador los reemplazaba en pantalla por Secundaria,
  Bariloche 2026, 5to y A. Se conservan ahora los vacíos y se usan las
  etiquetas pendientes existentes. La prueba real de Chrome verifica
  lectura, creación de otro grupo, edición de cupo y recarga sin completar
  silenciosamente el registro anterior.
- La CLI histórica convertía fechas Excel mediante Date. Se reprodujeron
  seis discrepancias en ocho combinaciones de XLS/XLSX, calendarios
  1900/1904 y UTC/Asia-Tokyo. El lector usa ahora el día civil del serial,
  conserva las fórmulas para rechazarlas y mantiene las máscaras de DNI.
  Los ocho casos con la CLI real, copia restaurada e informe JSON concilian
  sin modificar los archivos de entrada.
- Auditoría mostraba sin detalle el alta de identidades, los reenvíos y el
  resultado automático anterior. Se proyectan solo campos permitidos y
  tipados; no se entrega el JSON bruto ni el contenido del correo.
- Roles y permisos incorpora una matriz informativa de 13 acciones para
  los seis perfiles existentes. Las 78 combinaciones se contrastan con las
  guardas HTTP actuales, con lecturas reales o mensajes de validación
  específicos del handler. Las sondas no crean operaciones. La tabla no
  otorga permisos ni sustituye los requisitos de estado o del dueño.

Los aportes originales son 067b3e8, f97cfcd, a507eaa y c4aaf7d, revisados e
integrados en la rama local. No se agregan migraciones en esta etapa. El
mapa de los 41 pendientes no reemplaza las 251 filas ni cierra requisitos
por la sola existencia de una pantalla.


#### Verificación consolidada de la sexta etapa

La aplicación b5a81e7 aprobó las 32 suites de Chrome, incluido el mismo
grupo ficticio hasta el cierre. Después solo cambió el helper de pruebas
PostgreSQL: 79fd809 espera Client.end de los pools principal y restaurados
antes de detener el clúster y hace close idempotente. No hay diferencias
en server.js, assets/ o lib/ entre ambos commits.

La primera tanda PostgreSQL pasó los 42 casos funcionales pero falló al
terminar por actividad asíncrona: `terminating connection due to administrator command`.
La reproducción mostró cero de ocho clientes cerrados al resolver el helper
anterior. La nueva prueba exige once cierres reales y cero errores. No se
ocultaron excepciones con un listener genérico en el helper.

Comprobación final:

- `npm run check`: 457 casos, 448 aprobados, nueve omitidos por requerir
  PostgreSQL. Cero fallos.
- PostgreSQL temporal: 43/43 aprobados, incluidos los nueve casos omitidos
  en el modo general y el ciclo de vida del clúster. Sin errores tardíos.
- Chrome: 32/32 suites aprobadas. El arreglo posterior de pruebas no
  modifica el código de aplicación probado en navegador.
- Demo fija de aplicación: http://localhost:57304/admin/, copia
  `/private/tmp/eaa-demo-entrega-etapa6` de b5a81e7. Se revisó en Chrome la
  matriz de 13 acciones/seis perfiles en 1440 y 390 px, sin errores de página
  ni desbordamiento horizontal de la página.

Logs: /private/tmp/eaa-etapa6-check-final.log,
/private/tmp/eaa-etapa6-postgres-final.log y /private/tmp/eaa-etapa6-chrome.log.
Las capturas de permisos están en /private/tmp/eaa-etapa6-demo-perfiles-1440.png
y /private/tmp/eaa-etapa6-demo-perfiles-390.png. La imagen de grupos
incompletos está en /private/tmp/eaa-groups-source-evidence/grupos-sin-datos-inventados.png.

Se conservan los 251 requisitos: 210 verificados, 36 parciales y cinco sin
implementar. Los 41 pendientes y los insumos para continuar están en
PENDIENTES-Y-PRERREQUISITOS.md. No se autorizaron ni efectuaron despliegues,
pushes, escrituras de producción o activación de recargos en esta etapa.


### Séptima etapa: unión de los avances locales hasta ac09f83

Se integró la punta ac09f83 de la otra copia sin modificar su rama ni sus
archivos. El resultado de aplicación está en 0b966f1. Se conservan los
aportes anteriores de Franco, la prueba del mismo grupo y las correcciones
posteriores de identidades, reenvío, fechas Excel y grupos incompletos.

La unión incorpora:

- Cartera: próximos vencimientos y detalle de anulaciones exportables,
  moneda/cotización originales y separación de anulaciones sin fecha.
  El acceso a transferencias conserva contrato, período y filtros al volver.
- Caja: las consultas anteriores no pisan una búsqueda nueva. Las
  correcciones conservan moneda recibida y comprobante sin alterar el arqueo.
- Bajas: cada revisión conserva su salida programada y los días de referencia
  en la misma inserción; el PDF usa ese snapshot. Una reprogramación se
  advierte y no modifica revisiones anteriores. No se aplica una fórmula
  comercial nueva.
- Liberados: alertas de controles pendientes y fecha contractual compartida
  entre proyección, cola y cuenta grupal. Se conservó protectedProjectionTarget
  y el orden de bloqueos de raíz, sin reemplazarlos por la versión anterior.
- Configuración: una falla del catálogo de cuentas mantiene los diagnósticos
  y conteos disponibles. Las acciones por perfil siguen consultables.
  Un solo supervisor de mora conserva tanto la ejecución actual como el
  último resultado terminado; una ejecución interrumpida no lo borra.
- Auditoría: el lote histórico informa acreditaciones y anulaciones agregadas,
  conservando la proyección tipada de identidades y reenvíos sin contenido.
- Pruebas: PGlite permite actualización incremental de una copia nueva para
  contrastar esquemas anteriores; una copia restaurada sigue sin modificarse
  automáticamente. Se incorpora el control de integridad de los 251 requisitos.

La copia de origen tenía una migración 0076 de fechas de liquidación. La raíz
ya tenía 0076 de reenvíos. Se conservaron ambas, renumerando la primera como
0077_fecha_salida_liquidacion_baja.sql solo en la integración. La prueba de
0076→0077 conserva un reenvío previo y una liquidación anterior con ambas
fechas nuevas vacías. No hay reconstrucción retroactiva ni escritura real.

#### Evidencia de la integración

- `npm run check`: 462 casos, 453 aprobados y nueve omitidos por requerir
  PostgreSQL. Cero fallos.
- Tanda PostgreSQL temporal: 83/83, incluyendo los nueve casos omitidos,
  concurrencia financiera y las migraciones de ambas ramas. Sin omisiones.
- Chrome con PGlite: 32/32 suites. Incluye el mismo colegio, grupo y contrato
  ficticios hasta cierre del viaje.
- Cinco de esas suites además se repitieron con PostgreSQL temporal:
  Bajas, Liberados, alta presencial, Cuentas y Caja. 5/5 aprobadas. Se
  corroboraron PDF y contexto de fechas, reintentos y conciliación.
- Demo fija: http://localhost:50409/admin/, copia
  `/private/tmp/eaa-demo-entrega-etapa7` desde 0b966f1. Atención y Configuración
  se comprobaron sin errores de página ni escrituras nuevas.

Logs: /private/tmp/eaa-etapa7-check.log, /private/tmp/eaa-etapa7-postgres.log,
/private/tmp/eaa-etapa7-chrome.log y /private/tmp/eaa-etapa7-chrome-postgres.log.
La captura de Atención está en /private/tmp/eaa-etapa7-demo-atencion-1440.png.

La secuencia es 0001–0077, única y consecutiva. La matriz mantiene 251
requisitos: 210 verificados, 36 parciales y cinco sin implementar. Los
pendientes comerciales y de fuentes se mantienen explícitos. La entrega
no acredita producción ni activa recargos, correo o reglas reales.


### Octava etapa: revisión paralela hasta ee306c1

Se integra la punta congelada ee306c1 de la otra copia en 7001163, sin
modificar su rama. Tres agentes revisaron Administración, Finanzas e
Históricos en lectura; Finanzas reprodujo y corrigió una brecha independiente
en su propia worktree. La corrección se integró en e0edb22 conservando
protectedProjectionTarget y el orden de bloqueos de pasajeros y contrato.

Caja conserva el borrador del conteo al actualizar y compara la revisión
del efectivo esperado al cerrar; un 409 obliga a revisar, sin reenviar el
cierre automáticamente. Los arqueos históricos incompletos no se completan
con ceros. Mora pagina resultados efectivos y precarga cuotas y pagos por
bloque; Inicio pide cinco casos. Las páginas profundas todavía recorren
candidatos anteriores dentro de la consulta: no se afirma costo constante.
El segundo importe se identifica como informativo en cuenta, chequera y
portal; no genera recargos reales.

Liberados ahora distingue personas y estados en la huella y en la clave
del control registrado. Se reprodujo el fallo con dos pasajeros ficticios
que intercambian suspensión y rehabilitación pendiente sin alterar los
totales. El nuevo control se registra una vez, rechaza la revisión vieja
y conserva el historial anterior.

Evidencia sobre la unión: 453 pruebas generales aprobadas y nueve omitidas
por requerir PostgreSQL; tanda dirigida PostgreSQL 13/13. Chrome 6/6 suites:
Caja, Liberados, Atención/Mora, Cuentas, Portal y Alta presencial, esta última
con el mismo grupo hasta cierre del viaje. Después de la corrección adicional,
PostgreSQL 8/8 de Liberados y concurrencia, incluyendo siete escenarios ya
cubiertos por la tanda anterior (no se suman como casos únicos). Los logs:
/private/tmp/eaa-etapa8-check.log, /private/tmp/eaa-etapa8-postgres.log,
/private/tmp/eaa-etapa8-chrome.log y /private/tmp/eaa-etapa8-benefits-final.log.
La demo fija e0edb22 está en http://localhost:54025/admin/ y conserva las
anteriores. No se agregaron migraciones: secuencia 0001–0077. Se mantienen
251 requisitos, 210 verificados, 36 parciales y cinco sin implementar.
Sin producción, datos reales, recargos automáticos ni publicación.


### Novena etapa: altas históricas explícitas y notas sin duplicados

La entrega de aplicación queda fija en 729f226. Se preserva la copia de
Franco, la raíz y los aportes anteriores. La punta 1190160 solo incorpora
portabilidad de las pruebas de Caja y bancos; ambas suites pasaron.
Históricos implementó Q06 en su worktree y Finanzas revisó sus invariantes;
raíz conectó la misma aplicación a la API y al panel. Administración
corrigió las notas en otra worktree, con revisión de la limpieza por sesión.

Q06: un opt-in permite crear personas y vínculos faltantes exclusivamente
sobre otra copia PGlite, con nombre, apellido informado, estado activo,
plan existente y declaración sin numeración. Contrato, grupo y viaje deben
coincidir. Se conservan identidades existentes sin editar ni inferir nombres.
Los conflictos y el error del segundo pasajero revierten el lote completo.
La CLI y el panel descargan copia conciliada y conservan los originales y
la base abierta. Replay valida identidad/vínculo y la cuenta congelada;
no recrea ausentes ni exige que el plan siga comercialmente activo.
No se crean números comerciales, tutores, contratos o planes históricos
faltantes. Q06 permanece parcial por esas dependencias y fuentes pendientes.

P19: Atención conserva solo un UUID opaco por actor y destino para recuperar
una nota tras perder la respuesta, cambiar de sector y recargar. El servidor
comprueba contenido y autoría; contenido distinto exige descartar el intento
explícitamente. Logout limpia aun desde Inicio sin cargar Atención; otro
usuario no reutiliza el intento. No se guarda texto familiar en storage.

Evidencia:
- Regresión general sobre e76d850: 470 casos, 461 aprobados y 9 omitidos por
  requerir PostgreSQL. Sin fallos. Esos9 ya estaban cubiertos en la tanda
  anterior de 83; no se atribuye una nueva ejecución completa a esta revisión.
- Histórico/HTTP:13/13 en la primera unión; la general posterior cubre también
  el sexto caso de replay sin condiciones vigentes. CLI, copia restaurada,
  Caja, privacidad y fuentes inalteradas están incluidos.
- Chrome: notas, Atención/Mora e Importaciones pasaron en la tanda inicial;
  Alta presencial detectó una expectativa anterior al detalle de personas
  revisadas de Liberados. Se reforzó el test para comprobar métricas y cada
  identidad/estado y se repitió con éxito hasta cierre del mismo grupo.
  No se eliminó ninguna comprobación del circuito.
- Notas y Alta presencial pasaron también con PostgreSQL temporal: 2/2 suites.
  Notas incluye respuesta perdida, cambio de contenido, cambio de actor y
  logout desde Inicio sin módulo cargado. API Atención 23/23 en la worktree.
- Caja y bancos:2/2 suites de portabilidad aprobadas.
- Demo final: http://localhost:59778/admin/, copia
  /private/tmp/eaa-demo-entrega-etapa9-final desde 729f226. Mantiene las anteriores.

Logs: /private/tmp/eaa-etapa9-check.log, /private/tmp/eaa-etapa9-import-api.log,
/private/tmp/eaa-etapa9-final-chrome.log (incluye el fallo diagnosticado),
/private/tmp/eaa-etapa9-circuito-final.log (repetición corregida),
/private/tmp/eaa-etapa9-postgres-chrome.log y /private/tmp/eaa-etapa9-portabilidad.log.

Se conservan 251 requisitos: 210 verificados, 36 parciales y 5 sin implementar.
Migraciones 0001–0077 sin cambios. No se toca producción ni se activan
recargos o correo. Q07 tiene un contrato de entrada técnico definido para
plan histórico separado; su implementación sigue en worktree aislada y
no forma parte de la demo ni de las verificaciones anteriores.

La unión final completó 4/4 suites Chrome: Notas, Atención/Mora, Alta presencial e Importaciones. Log: /private/tmp/eaa-etapa9-union-final.log. El test visual también comprueba casilla y etiqueta alineadas a 1440 y 390 píxeles.


### Décima etapa: planes históricos separados y notas recuperables

Entrega de aplicación bc45c6c en agustin/paralelo-etapa2. Demo fija:
http://localhost:50641/admin/, /private/tmp/eaa-demo-entrega-etapa10.
La copia de Franco, las ramas de agentes y las demos anteriores se conservan.
No hay nuevas migraciones ni escritura en producción: sigue 0001–0077.

Q07 avanza con crearPlanesHistoricos explícito, apagado por defecto y separado
de crearPasajeros. La entrada exige un pasajero existente sin historial
financiero, referencia a su plan asignado, total, cronograma y conceptos,
nombre, versión, moneda ARS, condiciones y procedencia. Crea otro plan solo
en la copia; termina inactivo y conserva el plan y condiciones anteriores.
No inventa las versiones previas. Replay coteja la cuenta congelada y la
procedencia, no reconstruye faltantes ni depende de condiciones actuales;
si el plan histórico fue reactivado, rechaza sin cambiarlo silenciosamente.
La CLI acepta XLS, XLSX y CSV, y el panel descarga la copia conciliada.

Un caso adicional probó deuda histórica pendiente: cobro, imputación,
anulación y cierre exacto en Caja. Conserva los cobros importados y el plan
histórico inactivo. La primera ejecución del test omitía la versión vigente
para anular y obtuvo el 409 esperado; el recorrido corregido consulta esa
versión, preservando la guarda de concurrencia.

Atención exige conservar y releer el UUID del intento antes de enviar una
nota. Si el navegador bloquea almacenamiento, no hace POST y conserva texto
y recordatorio en el formulario. Al restaurarlo, adopta un UUID anterior
persistido y no lo sobrescribe. Normaliza UUID de la ruta antes de consultar
la API; la ruta mayúscula antes devolvía 404 (no se acreditó duplicación por
esa ruta anterior). Todos los remontajes de ficha, contrato y revisión
conservan el actor. Solo el identificador opaco queda en sessionStorage.

Evidencia de la unión:
- General final: 479 casos; 470 aprobados, nueve omitidos por exigir
  PostgreSQL, cero fallos. Log /private/tmp/eaa-etapa10-final-check.log.
- Regresión histórica inicial: 43/43; API/planes: 16/16; después, el caso
  adicional de Caja junto a los siete previos: 8/8. No se suman como casos
  únicos por el solapamiento. Los tres CLI conservan fuente y respaldo.
- Regresión Chrome completa tras Q07: 33/33 suites. Después de la última
  corrección de Notas se repitieron las cuatro afectadas (Notas,
  Atención/Mora, Alta presencial, Importaciones): 4/4. Alta presencial
  conserva el mismo grupo hasta el cierre del viaje.
- La suite final de Notas se repitió con PostgreSQL temporal: seis escenarios,
  una suite aprobada. La regresión de API/navegación del agente aprobó 27/27.
- La tanda previa de 83 PostgreSQL cubrió los nueve condicionales del modo
  general; no se presenta como una ejecución completa nueva en esta etapa.
- Demo revisada a 1440 y 390 píxeles: dos opciones desmarcadas, sin errores
  de página ni desbordamiento; el cambio de opción desmarca la alternativa.

Logs: /private/tmp/eaa-etapa10-historicos.log, /private/tmp/eaa-etapa10-api.log,
/private/tmp/eaa-etapa10-plan-caja.log, /private/tmp/eaa-etapa10-chrome.log,
/private/tmp/eaa-etapa10-final-chrome.log y /private/tmp/eaa-etapa10-notas-postgres.log.
Capturas /private/tmp/eaa-etapa10-importaciones-1440.png y
/private/tmp/eaa-etapa10-importaciones-390.png.

Se mantienen 251 requisitos, 210 verificados, 36 parciales y cinco faltantes.
Q07 conserva alcance pendiente: historia completa de revisiones y aceptación
de originales. Q05 necesita copias con documentos restaurables; otro agente
prepara ese prerequisito en una rama aislada. Finanzas prepara una entrada
cronológica explícita de revisiones, autorizaciones, cobros y arrastres en
otra rama. Ninguno de esos dos trabajos está todavía integrado ni verificado
en esta demo. No se activan recargos ni correos.


### Undécima etapa: paquetes restaurables y CLI de revisiones explícitas

Entrega de aplicación a4da788. Demo fija http://localhost:58951/admin/,
/private/tmp/eaa-demo-entrega-etapa11. Se conservan las demás copias y
los cambios anteriores; no se publica ni se usa una base real.

El panel local ofrece Descargar copia local con documentos. El paquete
incluye PGlite, documentos modernos y catálogo privados compatibles y
conserva firmas inline dentro de DB. Valida hashes, tamaños, rutas y
correspondencia exacta entre manifiesto y base. Rechaza documentos antiguos
sin metadatos completos y firmas externas; no los omite ni usa red para
recuperarlos. El ensayo trabaja en otra copia y conserva los PDF.

Dev admite --restaurar-paquete sin combinarlo con sembrado. Abre otra
sesión con la base y los objetos originales; no migra ni siembra. La guarda
compara estructura completa con un esquema actual fresco y rechaza copias
antiguas o alteradas sin repararlas. Cambios de datos, contadores u OIDs
no se confunden con un cambio de esquema. El archivo original no se escribe.

El recorrido Chrome exportó un contrato y PDF aprobados mediante los flujos
normales, ensayó las cuentas en otra copia, la descargó, la restauró en otro
servidor y comprobó chequera, cuenta, firma contractual y el mismo PDF.
La demo actual también exportó y restauró sus cuatro colegios y cuatro
pasajeros, sin migraciones ni errores de página. No tiene PDF privados
sembrados; su paquete conserva las firmas inline y el resto de la base.

Dos fallos finales detectados y corregidos:
- La exportación tardía producía un download después de logout (reproducción
  roja:1 frente a0 esperado). Ahora espera el blob y comprueba montaje y ruta
  activos antes de descargar; no publica un archivo desde una pantalla abandonada.
- El panel clasificaba por sufijo, aunque la CLI permitía nombres distintos.
  Ahora detecta el formato por contenido acotado. Un paquete .out.gz se
  ensaya y conserva documentos como uno .eaa-local.gz.

Finanzas implementó la reconstrucción cronológica explícita de revisiones,
autorizaciones, cobros, imputaciones, anulaciones y crédito arrastrado, con
triggers activos y SAVEPOINT del integrador. Se corrigieron coerciones de
DNI/UUID, cotejo incompleto de condiciones e importación simultánea de un
lote entre personas. El bloqueo advisory se adquiere antes del pasajero.

La CLI scripts/aplicar-revisiones-local.js recibe JSON completo y una copia
PGlite o paquete, exige esquema actual y genera un archivo nuevo. Conserva
PDF, fuente y respaldo; publica copia e informe 0600 de forma exclusiva y
atómica, sin valores privados en el diagnóstico. No inventa autorización,
fecha o reparto; solo ARS y transferencias pendientes explícitas en este
contrato de entrada. Aún falta su entrada de revisiones desde el panel.
No habilita recargos ni constituye aceptación de originales operativos.

Evidencia:
- General final: 513 casos, 503 aprobados,10 omitidos por requerir PostgreSQL,
  cero fallos. /private/tmp/eaa-etapa11-check-final.log.
- Nueva tanda de revisiones con PostgreSQL temporal: 6/6. Incluye la prueba
  concurrente nueva omitida por modo general: dos personas con mismo lote,
  una importación y un 409, un solo evento, dos reintentos iguales recuperados.
  Los otros nueve condicionales conservan cobertura de la tanda previa de 83;
  no se presenta esa tanda anterior como ejecutada nuevamente aquí.
- Chrome completo antes de los dos ajustes finales: 34/34 suites. Bundle e
  Importaciones se repitieron después: 2/2. Incluye mismo grupo hasta cierre
  del viaje, permisos, catálogos y portal, más restauración con PDF.
- Tanda CLI/compatibilidad/runtime final: 15/15. CLI real DB y paquete,
  replay, rollback tardío, inputs intactos, informe sin PII, archivos 0600,
  rechazo de fuente/objeto/esquema/UTF8/límite/URL/FIFO y publicación parcial.
- Bundle unitario: 9/9; guarda de esquema: 11/11, incluidos datos/OIDs/contadores
  diferentes, ocho alteraciones y cierre de recursos. Esos casos están
  incluidos en la general final, no se suman como nuevos requisitos.
- Revisión visual de Importaciones a 1440 y 390 píxeles, sin desbordamiento.
  Capturas /private/tmp/eaa-etapa11-importaciones-1440.png y
  /private/tmp/eaa-etapa11-importaciones-390.png.

Logs adicionales: /private/tmp/eaa-etapa11-revisiones.log,
/private/tmp/eaa-etapa11-chrome.log, /private/tmp/eaa-etapa11-chrome-final.log,
/private/tmp/eaa-etapa11-integracion-final.log y
/private/tmp/eaa-etapa11-export-tardia-rojo.log (fallo reproducido, corregido).

No hay nuevas migraciones: 0001–0077. Se conservan 251 requisitos,
210 verificados, 36 parciales y cinco faltantes. Históricos ya prepara en
otra rama el contrato tipado, suscriptores y planes, con el recorrido completo
de firma documental y nueva adhesión; ese trabajo no está en esta demo.
No se modificó producción ni se enviaron correos o mensajes externos.


### Duodécima etapa: revisiones y contratos desde el panel local

Entrega de código 212459f, congelada en /private/tmp/eaa-demo-entrega-etapa12-final.
Demo http://localhost:65445/admin/, acceso local libre con datos ficticios.
Las demos anteriores 58951/63719 y todas las ramas fuente se conservan.

- Importaciones ofrece Cuentas (Excel/CSV), Revisiones (JSON) y Contrato
  histórico (JSON). Cada ensayo clona la base o paquete elegido, exige el
  esquema actual y objetos completos, aplica en una transacción y devuelve
  otro archivo. Nunca reemplaza el pool vivo ni los archivos de origen.
- Las revisiones conservan dos cuentas, cuotas, arrastre explícito de 25+15,
  saldo de 60 y cobro sin imputar de 5 en el caso ficticio. El mismo lote
  reintentado coteja la fuente y toda la historia, sin duplicar registros.
- Contratos exige producto y grupo coherentes, dos suscriptores y planes
  explícitos. El caso ficticio incluye 6/12/24 cuotas, condiciones y procedencia.
  No inicializa numeraciones, no abre inscripción ni genera firma/PDF falsos.
  La firma se registra después por Documentación y el flujo habitual, aun
  si sus condiciones verificadas difieren de las pendientes del JSON.
- La cadena contractual probada conserva contrato/planes → paquete A → PDF
  aprobado y firma normal → paquete B → pasajero histórico/cuenta/cobro →
  paquete C, con cuenta y chequera consultables y PDF idéntico. El replay
  conserva una reprogramación posterior del producto y la firma normal;
  no afirma que la fuente documental original haya sido cotejada.
- Límites de fuente 8 MiB, copia 16 MiB y cuerpo 28 MiB, UTF-8 estricto,
  conflictos y fallos tardíos no publican artefactos parciales. La pantalla
  mantiene la última descarga exitosa; salir mientras lee el archivo no
  envía una petición tardía. Solo Administración y origen del panel.
- Auditoría reutiliza su página y el alias importaciones_locales para los
  tres tipos; devuelve lote/contadores/estados tipados, sin suscriptores,
  cláusulas, fuente, autorización, hash ni manifiesto privados.
- Se corrigieron comparaciones sensibles a mayúsculas en UUID de plan actual
  y plan asignado. La fuente, hash y procedencia originales no se normalizan;
  un cambio real de fuente después de aplicar el lote sigue rechazado.

Evidencia de esta etapa:
- General final: 529 casos, 518 aprobados, 11 omitidos condicionales, cero fallos.
  /private/tmp/eaa-etapa12-check-final.log.
- PostgreSQL temporal: 12/12, cero omitidos. Revisiones y contratos con
  conexiones independientes, bloqueos advisory reales, lote/código en
  competencia y rollback tardío/exterior. Los nueve condicionales previos
  conservan evidencia anterior; no se afirma que se repitieron aquí.
  /private/tmp/eaa-etapa12-postgres.log.
- API nueva y auditoría: 11/11 antes de ampliar el caso de tipos contractuales;
  Auditoría ampliada: 6/6. Estas pruebas también están en la general final.
  /private/tmp/eaa-etapa12-api-contratos-final.log y eaa-etapa12-audit.log.
- Chrome afectado antes de integrar contratos: revisiones, bundle e importaciones
  3/3 suites. Administración probó además contratos+revisiones+importaciones,
  17 escenarios. Batería completa integrada: 35/36 suites; falló el título
  del historial al usar el alias compartido de lotes. Corregido en212459f,
  las cuatro afectadas pasaron (admin-workspace86/86,admin-audit-detail,
  contratos-local,revisiones-local). Las otras35 incluyen el grupo único
  hasta el cierre del viaje. Logs eaa-etapa12-chrome-final.log y
  eaa-etapa12-chrome-corregido.log en /private/tmp.
- Revisión visual a 1440 y 390 píxeles sin desbordamiento. Capturas:
  /private/tmp/eaa-etapa12-importaciones-1440.png y -390.png.

Se mantienen 251 requisitos: 210 verificados, 36 parciales y cinco faltantes.
Q05/Q08/Q09 siguen parciales por originales, aceptación y alcance histórico
faltante; no se cierran por superar un ensayo ficticio. Las reglas comerciales
pendientes no se activaron. No hay nuevas migraciones, push, merge a main,
despliegue, datos reales ni correos. La fuente consultada 83acc17 incorpora
49 commits posteriores a 1190160 y conserva un archivo documental sin commit;
se adapta por bloques en otras worktrees, sin pisar la fuente ni esta entrega.


### Decimotercera etapa: adaptación de los cambios posteriores de la otra copia

Fuente congelada 83acc17, delta desde 1190160:49 commits/40 archivos. Se adaptó
el código compatible por bloques, sin reemplazar archivos enteros, el trabajo
anterior del PR83, las notas durables, la auditoría de251 filas ni el helper
del grupo ficticio. La copia fuente y su cambio documental sin commit siguen
intactos. Inventario: [INTEGRACION-ORIGEN-83ACC17.md](INTEGRACION-ORIGEN-83ACC17.md).

Código de la demo 472dfef, http://localhost:52441/admin/, congelado en
/private/tmp/eaa-demo-entrega-etapa13. Las demos de etapas anteriores se
conservan. El último agregado posterior solo amplía pruebas y un SQL de lectura;
no modifica el comportamiento servido por esta demo.

Cambios integrados y comprobados:
- Simulación grupal del segundo vencimiento, solo lectura y Administrador.
  Resume principal/proyección por fecha y excluye bajas; no crea cargos,
  imputaciones ni eventos. Reglas de negocio abre el editor existente.
- Precarga financiera por lote para Mora y control previo. Se mantiene la
  paginación efectiva después de evaluar el estado:23 candidatos se consultan
  en lotes20+3 también para los pagos, sin devolver cuentas internas.
- Atención conserva centavos y cotizaciones exactos; chequera, recibo y
  resumen contractual reutilizan formato decimal sin conversión a Number.
  La prueba incluye9007199254740993centavos, negativos y seis decimales.
  Respuestas401HTML regresan al ingreso antes de parsearJSON; avisos fallados
  permiten reintentar. Notas durables, nonce y autoría originales conservados.
- Caja mantiene sus controles de arqueo/revisión y mejora los encabezados
  accesibles del resumen histórico. Cuentas bancarias espera el resultado
  real del filtro y el buscador comercial prueba su enlace aProductos.
- Operaciones conserva logística y vínculos de grupos después del cierre.
  Los reintentos recuperan el mismo cierre; la rama tradicional no puede
  cerrar una salida estudiantil. La autorización incluye1001 activos y su
  exportación descarga una revisión histórica concreta, aun si los nombres
  actuales cambiaron. La exportación ordinaria conserva su límite1000.
- Auditoría permite consultar revisión/filas/corte de la lista autorizada
  con tipos estrictos, sin volcar filtros ni pasajeros. El caso adicional
  del administrador detectó la dependencia faltante y se adaptó en21727a2.
- Planillas rechaza importes con formato de fecha y exige texto para
  referencias numéricas de16 dígitos. Conserva ceros iniciales, fechas civiles
  1900/1904 y metadatos de altas/planes. El padrón distingue contrato ausente,
  ambiguo y existente sin pasajeros. El estado grupal declara que no coteja
  vencido sin fecha de corte e historia de imputaciones compatibles.
- La guarda documental exige los251 requisitos originales y un mapa exacto
  de cada pendiente con estado, avance técnico y decisión/insumo restante.

Verificación acumulada de esta integración:
- General anterior al inventario y la guarda final:539 casos,528 aprobados,
  11 condicionales,0 fallos. /private/tmp/eaa-etapa13-check-final.log.
- Chrome integrado:36/36suites, incluye mismo grupo hasta cierre del viaje,
  importaciones conPDF y portal. La suite adicional del administrador se
  repitió en raíz tras integrar sus aserciones:87/87.
  Logs eaa-etapa13-chrome-final.log y eaa-etapa13-admin-final.log en /private/tmp.
- Finanzas/Caja sobrePostgreSQL temporal,3/3; incluye consultas20+3,
  rehabilitación, concurrencia y rechazo de cierre con arqueo desactualizado.
  /private/tmp/eaa-dbbff4f-finanzas-postgres.log.
- Operaciones en copia del agente:17API; Chrome5/5con PGlite y5/5conPG temporal.
  Histórico:49pruebas de lector, CLI, alta de identidad y plan separado.
- RootAPI financiero/contractual14/14 yChrome afectado4/4. Se actualizó la
  instrumentación antigua de pagos para exigir lotes20+3 en lugar de buscar
  el aliasSQL previo; las comprobaciones funcionales se mantuvieron.
- Auditoría7/7 API y guarda de pendientes2/2; todas las comprobaciones nuevas
  usan datos ficticios. No se suman como requisitos nuevos.
- Revisión visual de Regla/Operaciones a1440y390sin desbordamiento ni errores
  de página. Capturas eaa-etapa13-reglas-1440.png, eaa-etapa13-reglas-390.png,
  eaa-etapa13-operaciones-1440.png y eaa-etapa13-operaciones-390.png en /private/tmp.

Inventario 0052–0077 adaptado en ded3680, no copiado con numeración antigua:
0076 sigue siendo reenvíos idempotentes y0077 fechas de liquidación. SQL de
solo lectura sobre91 objetos y26 versiones:0051sin ellos,upgrade con ellos y
restore sin migrate con el mismo resultado y datos. Se detectan índice
inválido, trigger deshabilitado, CHECK no validado/sustituido, columna y
función alteradas; cada alteración ficticia revierte por rollback. Se aceptan
solo las dos firmas exactas conocidas de un CHECK0070 antes/después de
pg_dump, por aplanamiento de AND; no se normalizan expresiones arbitrarias.
Esto verifica un inventario seleccionado, no la semántica completa de todas
las migraciones ni el estado de una base remota.

Se conservan251 requisitos:210 verificados,36 parciales y5 faltantes. No se
modificaron migraciones, producción, datos reales ni configuración deGitHub;
los workflows del origen quedan fuera de esta integración local. Las reglas
comerciales y la aceptación/reconciliación de fuentes reales siguen pendientes.
Los pendientes técnicos restantes están individualizados; no se afirma que
lo único restante sea configuración.


Cierre de la tanda final integrada: **540 casos, 530 aprobados, 10 omitidos
condicionales, cero fallos**. Log /private/tmp/eaa-etapa13-check-cierre.log.
Upgrade/restauración repetidos en raíz con PostgreSQL temporal: **2/2**,
/private/tmp/eaa-etapa13-restauracion-postgres.log. Los dos casos también
pasaron en PGlite dentro de la general; el upgrade ya no se omite por defecto.
La batería Chrome integrada mantiene 36/36 y la suite del administrador se
repitió después con 87/87. No se repitió la batería completa por cambios
posteriores exclusivamente en pruebas/documentación. Los otros condicionales
conservan su evidencia PG anterior, sin afirmar que todos se repitieron ahora.


### Decimocuarta etapa: números explícitos, acreditaciones y firmas privadas

Se amplía el ensayo local; todas las escrituras ocurren en copias nuevas con
datos ficticios. No hay cambios en main, producción ni migraciones 0001–0077.
Las 251 filas conservan sus estados:210 verificadas,36 parciales y5 faltantes.

Numeraciones Q04/Q06:
- Helper JSON independiente con origen, identidad y números explícitos. El
  cliente se vincula a un pasajero existente; el contrato individual exige
  una ficha aprobada por el flujo normal de la demo y vínculos coherentes.
- Cliente y correlativo son strings canónicos positivos validados con BigInt,
  hasta int64; no se deducen del DNI ni del sufijo. No se inicializan o
  avanzan series. Si una serie existe, una alta nueva no puede alcanzar su
  siguiente número; si falta, sigue ausente y queda informada en el resumen.
- Autor y fecha de un individual nuevo vienen explícitos. Si ya existía,
  conserva su metadata real: la fuente declarada se archiva por separado y
  no se afirma equivalencia documental. Nombres corregidos posteriormente
  no rompen replay; sí lo hacen IDs, número, ficha, actor o fecha alterados.
- La revisión nativa reprodujo dos deadlocks 40P01 contra assign/review
  normales. Se corrigió tomando todas las referencias del lote antes de
  clientes/contadores, en el orden de aprobación normal. Un fallo tardío
  revierte el lote y conserva el trabajo anterior de la transacción caller.
- API y cuarto modo de Importaciones generan una copia descargable. Admin,
  mismo origen, schema y objetos completos, fuente de 8 MiB, copia de 16 MiB y cuerpo de 28 MiB.
  La auditoría comparte el filtro de lotes y solo muestra contadores; no
  devuelve números, documentos, operador ni origen privados.

Acreditaciones Q09:
- Nuevo evento cronológico ARS con pago, cuenta, extracto, fecha de banco,
  registro UTC, operador y procedencia explícitos. Puede existir entre dos
  revisiones; exige transferencia previa vigente y monto completo exacto.
- Acreditar después de anular se rechaza; anular después conserva el extracto
  con efecto financiero cero del cobro. Un extracto ajeno duplicado revierte
  toda la reconstrucción, sin eliminar el registro anterior.
- Manifest y replay cotejan todas las conciliaciones. Las fuentes antiguas
  conservan su hash/resumen anterior, pero no admiten acreditaciones que no
  figuren en su historia. Caja actual y turnos permanecen intactos.
- CLI existente y panel reutilizan el helper; el resumen muestra contador de
  acreditaciones. El detalle de Atención conserva la fecha bancaria. El
  comprobante PDF actual no imprime cuenta/extracto/fecha de acreditación;
  no se afirma esa cobertura.

Firmas Q15:
- Bundle v2 incorpora el bucket ficticio fichas, PNG, MIME, tamaño y SHA-256
  comprobables. Mantiene lectura v1 y firmas inline sin cambiar referencias.
  No certifica autenticidad contra originales externos no aportados.
- Cada referencia externa exige firma_bucket=fichas antes de deduplicar:
  fila con bucket ausente o contradictorio se rechaza también si otra ficha
  comparte el mismo path. No se normalizan metadatos ni se omiten firmas.
- Un lector por instancia de servidor sirve PNG/PDF a admin y familia propia
  desde memoria, sin fallback REST. El segundo servidor con otro almacén no
  obtiene el objeto del primero. La restauración abre otra demo sin seed ni
  migrate, con la misma firma y documento; fuentes/copia originales intactas.
- Metadata de firma opt-in solo para preparación de PNG/PDF. Las filas del
  panel/Sheets y sus versiones no cambian; se elimina metadata antes del
  PDF/envelope de correo. Correo sigue apagado; la preparación ficticia no
  envía nada. Los documentos antiguos incompletos siguen rechazados.

Trazabilidad: fixture4bfa4c4→251ebd4; helper57cc320→302fd73 y fixe03f489→
bc60950. Finanzas6a99e1c→53e6e45. Root integra API/UI/pruebasca509bd.
Administraciónade11ac/6a00d95/5f4ce5c→80cf3eb/746f21a/e8f45e0;
bucket36b1cbd→ec3133c y runtime a9b1741→616760c. AclaracionesUI1ff3cd4.
Las worktrees de cada agente y la demo previa permanecen intactas.

Evidencia previa al último endurecimiento de metadata:
- General: 561 casos, 548 aprobados, 13 condicionales y cero fallos, log
  /private/tmp/eaa-etapa14-check.log. Chrome 38/38, eaa-etapa14-chrome.log.
- Tanda con flag PG: 19/19, /private/tmp/eaa-etapa14-postgres.log. Incluye ocho
  casos con PostgreSQL nativo (tres de numeración, cinco de revisiones) y
  once fixtures base PGlite; no se presenta todo el agregado como nativo.
- Cuatro de los trece condicionales de la general se ejecutaron en esa tanda;
  los otros nueve conservan evidencia nativa anterior, no repetida aquí.
- Antes del fix de locks: seis de ocho casos y dos 40P01 reales en
  /private/tmp/eaa-identifiers-deadlock-before.log; después ocho de ocho en
  /private/tmp/eaa-identifiers-deadlock-after.log (copia del agente).
- API en raíz: numeraciones/contratos 6/6 y revisiones 4/4; auditoría 8/8. Logs
  eaa-etapa14-numeraciones-api.log, eaa-etapa14-revisiones-api.log y
  eaa-etapa14-audit.log en /private/tmp. Son subconjuntos de la general.
- El cierre de la tanda posterior a los fixes de metadata se registra abajo.

No se cierran Q04/Q06/Q09/Q15 por ensayos ficticios: faltan correspondencias,
fuentes completas y aceptación de originales. La divisa histórica requiere
el turno original completo, con todos los movimientos y arqueos; no se
crea una sesión inventada ni se relaja el esquema para cargar un cobro aislado.
Sigue pendiente diagnóstico JSON por posición/campo sin PII (Q14), además de
reglas comerciales y los demás elementos del mapa de prerrequisitos.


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


## Consolidación de la etapa 18 — identidad, corte histórico y Caja

Código de la demo: 9a1a4b0. Copia congelada independiente:
/private/tmp/eaa-demo-entrega-etapa18, http://localhost:61423/admin/.
Libre, con datos ficticios y sin servicios reales. Se conserva la demo 17
57459 y la fuente 83acc17 con su modificación de decisiones sin sobrescribir.
No se tocó main, producción, datos reales ni correo; sin migraciones nuevas.

Integración revisada:
- 7b00d60/e2b3ec2 y 4aecb49: nacimiento explícito y documento tipado en
  importación tabular, con pruebas reales de Excel/CSV, copia y restauración.
- 69391e3/6928562/e37245b: reconstrucción financiera de solo lectura al corte
  UTC explícito. Diferencia fecha de registro bancario de fecha de acreditación,
  moneda recibida de ARS y cuentas futuras de importes cero inventados.
- 026962a/af72f12/fdb89c4/6696ac0/9a3a64a: coordinador privado de turno
  completo. Conserva movimientos de Estudiantil y Turismo, divisas/tasas
  originales, egresos, banco, anulaciones, correcciones posteriores al cierre,
  bajas/liquidaciones versionadas y devoluciones. Arqueo original congelado;
  el replay coteja manifiesto global y no repara filas borradas o movidas.
- El primer review bancario detectó fechas fuera del rango original; se
  corrigieron. Un segundo review reprodujo cobro/imputación después de una
  baja ejecutada: la aplicación y replay antes aceptaban pero el lector fallaba.
  Ahora rechaza sin alterar 20 tablas ni la transacción del llamador. Mantiene
  el pago legítimo entre decisión y ejecución con snapshots 4000/8000 y
  6000/6000. Reproducción independiente antes falla, después 2/2 verdes.
- Las bajas se cotejan por cada instante original, nunca con el saldo actual.
  La mora declarada queda preservada como expediente NO cotejado y no causa
  efectos nuevos. La auditoría y resumen lo declaran expresamente; no afirman
  que la cuenta al decidir esté totalmente verificada.
- 29d0f7e: CLI grupal con --corte-utc y copia explícita; RR READ ONLY,
  cuatro campos y deuda firmada. Historia, identidad, cobertura o baja
  insuficientes son no_determinable. Sin corte mantiene contraste actual parcial.
- 3635b6b: el review reprodujo falso sin_diferencias_asof cuando una fila
  individual se descartaba como totales. Ahora CI en fila2 rechaza la estructura
  con diagnóstico fijo, sin publicar el número ni inferir nuevos totales.
- 9a1a4b0: ensayar-caja-historica.js conecta el paquete a CLI sobre otra copia.
  Fuente/backup obligatorios y acotados; esquema y objetos comprobados antes
  de importar. Salidas nuevas exclusivas 0600; rollback de artefactos ante
  fallo de publicación. Conserva PDF, copia original, Caja abierta y fuentes.
  No tiene endpoint de paquete ni sustituye aceptación documental.

Evidencia dirigida de integración (archivos en /private/tmp):
- eaa-etapa18-identidad.log: 67/67; identidad-historica en Chrome: 1/1 suite,
  cuatro comprobaciones (XLS, XLSX, CSV y rechazo ambiguo).
- eaa-etapa18-corte.log: 16/16 PGlite con planes; corte-postgres.log: 7/7
  nativos del lector. No confundir selecciones con contadores de funciones.
- eaa-etapa18-integracion-postgres.log: 27 casos, 26 aprobados y una omisión
  explícita de CLI que restaura PGlite. Lector, paquete y contraste grupal.
- eaa-etapa18-replay-postgres.log: 19/19, contaminación y revisiones; la
  selección combina casos nativos y fixtures que siguen en PGlite.
- eaa-etapa18-estructura.log: 38/38, parser original, corte y estructura nueva.
- eaa-etapa18-caja-cli.log: cinco pruebas de procesos CLI aprobadas, incluidos tar/bundle,
  documentos, monedas, arqueo, bajas, replay, errores y destinos exclusivos.
- eaa-etapa18-chrome-final.log: 44/44 suites, grupo ficticio hasta el cierre.
  La pasada comenzó en 29d0f7e; las últimas dos incorporaciones son CLI/parser
  y tienen las verificaciones dirigidas anteriores, sin cambios de interfaz.
- Regresión intermedia 29d0f7e: 663 casos, 645 aprobados y 18 omisiones;
  eaa-etapa18-check-final.log. La regresión con ambas últimas incorporaciones
  terminó con 672 casos, 654 aprobados y 18 omisiones condicionales, cero
  fallos; eaa-etapa18-check-entrega.log.

Se mantienen 251 requisitos: 210 verificados, 36 parciales y cinco faltantes.
Matriz y tareas agregan evidencia sin alterar nombres, orden ni estados por
una prueba ficticia. Fuentes comerciales originales siguen pendientes.

Próxima etapa aislada: Administración conecta el contraste grupal al panel
sobre copia obligatoria; Finanzas amplía identidad tipada en formatos JSON
sin cambiar V1/hash/replay; Históricos revisa numeraciones/tutores y sus
vínculos. No se cuentan entregados por estar en una rama o tener tests core.


## Etapa 19 — entrega local verificada del trabajo paralelo

Corte: 5 de diciembre de 2026. Rama agustin/paralelo-etapa2, repositorio común
conservado en el-angel-azul-web del workspace. Candidata congelada 00753fa:
/private/tmp/eaa-demo-entrega-etapa19, http://localhost:53135/admin/.
Acceso local libre y datos ficticios. Se conservan la demo 18 (61423), las
anteriores, la fuente 83acc17 y su edición local de decisiones. No se modificó
producción, main, Supabase real, correo ni las credenciales del administrador.
No hubo push ni despliegue.

### Cambios integrados y comprobados

- Identidad financiera V2: aa0d692/91b3bf9 incorporados como bb05ec7/48f68ce.
  Revisiones, turnos y paquetes admiten DNI, Pasaporte, LC y LE por tipo/número.
  V1 conserva fuente, huella, IDs y replay; convertir una fuente bajo el mismo
  lote sigue siendo conflicto. Fuente original no se normaliza ni se completa.
- Contraste grupal: f233238/fed0376/8fe746b incorporados como
  0657df0/647d89f/a91f7bd. CLI, API y panel comparten parser y lector al corte.
  La copia y el instante son obligatorios; cuatro importes y deuda firmada.
  Índices de presencia conservan filas incompletas al excluir columnas privadas,
  sin fabricar valores. No usa la base abierta ni genera otra copia.
- Paquete completo de Caja: 8654d4d/ceb88be incorporados como 7cba12b/b6666cd.
  CLI, API y panel exigen copia explícita para el turno completo; preservan PDF,
  arqueo multimoneda, banco, anulaciones, correcciones, bajas y devoluciones.
  Reintentos cotejan todo el manifiesto; error tardío revierte el lote y conserva
  la última descarga. Cotejo documental, mora histórica y verificación completa
  al decidir siguen expresamente pendientes; no los sustituye un JSON válido.
- Tutores: 84c5e3f/f9acc6d/7928adc incorporados como
  4671e96/e538587/fe31203. Migración 0078 aditiva, SOLO LOCAL: tipo del PAX,
  unicidad tipada y preflight que rechaza herencias incompatibles sin asignar
  tipos, reparar datos ni conceder acceso. Prueba incremental 77→78 conserva
  eventos, instantes y replay V1 exactos. PostgreSQL temporal: 6/6 sin omisiones.
- b089165 → fadb53f corrige dos fallos normales reproducidos: la adhesión
  fusionaba DNI/Pasaporte con igual número y la aprobación colisionaba el
  legacy_id. Ahora la persona conserva el tipo; DNI conserva su identificador
  anterior y solo las altas no-DNI nuevas incorporan un prefijo tipado.
- 7445db3 → 499703f conecta numeración y solicitudes de tutor V2 a aprobaciones
  reales, sin simular fichas aprobadas ni inferir números o vínculos.
- 40815ad/672ecfc → 6716f40/123facf: DTO con tipo y UUID para legacy nulo;
  revisión visual elige exclusivamente el pasajero correcto y exige verificación
  humana antes del vínculo y de la invitación. Cuatro tipos/igual número pasan
  por Importaciones, dos restauraciones, revisión, invitación y portal normal.
- 45fcffc → 405b700 corrige otro falso estado: una adhesión pendiente sin PAX
  mostraba Pasajero registrado. Ahora exige un pasajero real; aprobar la ficha
  actualiza el estado pero no vincula automáticamente al tutor.
- d41de6f/90fc521/4a4c6a9 → 3725ac1/04010b0/775da80: el editor preserva letras
  y ceros, resuelve UUID persistido y no adopta otro DNI cuando falta legacy.
  SCHEMA, transporte, guardas, bloqueos, versiones y auditoría comparten la
  misma identidad. UUID inválido/contradictorio, stale o alias ambiguo rechazan.
  DELETE respeta las restricciones anteriores y no declara éxito sin borrar.
- Pagos usa identidad estable en selección, medicina, cuenta, historial y
  contador; dos legacy nulos ya no se mezclan. Alta legacy seguida de Pagos
  sin recargar conserva la resolución por mapa tipado antes del ID temporal.
  Revisión cruzada sobre 775da80 confirmó las funciones reales sin nuevos fallos.

### Evidencia final

Los logs están en /private/tmp; no contienen valores de configuración real.

- eaa-etapa19-check-entrega.log: 720 casos, 702 aprobados, 18 omisiones
  condicionales, cero fallos y cero TODO. Son pruebas, no 720 funcionalidades.
- eaa-etapa19-chrome-final.log: 49/49 suites. Incluye el mismo grupo ficticio
  desde Colegio hasta cierre del viaje y los nuevos circuitos tipados.
- eaa-etapa19-identidad-postgres.log: 55/55 con flag PostgreSQL temporal;
  combina validadores puros y pruebas SQL. No se afirma que todos abran una DB.
- eaa-etapa19-tutores-postgres.log: 6/6 del esquema/revisión, incluido 77→78.
- eaa-etapa19-relaciones-postgres.log: 28/28 de relaciones, alta y aprobación.
- eaa-etapa19-uuid-integracion.log: 8/8, incluyendo HTTP real y control optimista.
- eaa-etapa19-grupal-api.log: 17/17 parser/API; edición y paquete API 9/9 en
  eaa-etapa19-edicion-caja-api.log. CLI V2 y Chrome de revisiones tipadas también
  verifican restauración, fuentes y última descarga ante conflicto.
- eaa-etapa19-caja-grupal-chrome.log: 2/2 suites dirigidas; tutores-chrome-final:
  1/1 suite con cuatro comprobaciones del circuito real y registro pendiente.
- La primera general (eaa-etapa19-check-final.log) dio 701 aprobados, un fallo
  y 18 omisiones: una prueba de ALTA NUEVA copiaba el UUID del registro usado
  como plantilla. El rechazo 409 era correcto. 00753fa vacía solo ese campo
  en la entrada nueva; no cambia aserciones, permisos ni código del producto.
  payments-ledger dirigido pasó 8/8 y la repetición completa dio el verde final.
- eaa-etapa19-docs-final.log: 14/14 guardas e integridad de auditoría; los
  251 requisitos originales se conservan con sus estados vigentes. Demo responde 200 en
  admin, cuentas bancarias, diagnóstico e Importaciones; estadoGrupal y
  cajaHistorica disponibles únicamente en el entorno local.
- Vista escritorio 1440 y móvil 390 inspeccionadas. El fullPage móvil repetido
  era un artefacto de captura: se verificaron scroll real, boundingRects y
  elementFromPoint para archivo/resumen/descarga. Capturas de viewport correctas
  en eaa-caja-panel-capturas; ninguna corrección CSS ficticia se contabiliza.

### Auditoría y preparación para el siguiente paso

Se conservan los 251 requisitos originales: 210 verificados en local,
36 parciales y cinco no implementados. No se declara terminado el sistema
ni se convierte una prueba ficticia en aceptación de datos reales.

Los 41 pendientes están íntegros en PENDIENTES-Y-PRERREQUISITOS.md y la matriz.
Requieren reglas comerciales/autoridades todavía no definidas, correspondencia
con fuentes originales completas, DNS/remitente o autorización de operación
real. Los circuitos contables de cargos, bonificaciones, recargos y ajustes y
las automatizaciones no definidas continúan pendientes: no son solo un campo
por configurar. Se mantiene la rehabilitación sin recargo confirmada.

No queda un fallo técnico independiente conocido de los escenarios locales
comprobados en esta entrega. La autorización para reglas/datos reales o
producción no se presume. Antes de una publicación futura corresponde revisar
los 41 pendientes, comprobar el catálogo real de migraciones y aplicar solo las
migraciones explícitamente autorizadas. 0078 no fue aplicada a Supabase real.
Recargos automáticos y correo siguen sin habilitar. Ningún agente conserva una
edición de producto pendiente de esta etapa.
