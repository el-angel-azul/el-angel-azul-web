# Auditoría integral de El Ángel Azul

**Corte: 4 de diciembre de 2026.** Código auditado: `c3b40e2`.

## 1. Resumen ejecutivo

La web pública, el panel y el portal comparten un backend Node y una base PostgreSQL. Las pruebas locales cubren partes importantes de adhesión, contratos, cuentas, Caja y Operaciones. La competencia de cada circuito en producción queda pendiente de verificar en el panel autenticado y en el catálogo de migraciones del proyecto oficial. Hay una diferencia funcional importante entre mostrar el segundo importe y contabilizarlo como recargo. La suspensión operativa tampoco equivale a perder el plan comercial.

## 2. Estado actual

- Rama `agustin/nucleo-estudiantil`. El árbol estaba limpio al iniciar. `origin/main` y la rama local apuntaban a `c3b40e2` después de `git fetch --prune`. Última entrega: alta presencial guiada.
- Hostinger devolvió HTTP 200 en `/`, `/admin/` y `/api/public/colegios`. `/api/google-sheets?sheet=CONFIG` devolvió 401 sin sesión. SHA-256 de `assets/js/app.js` y `assets/css/adhesion.css` idénticos al checkout. Los tiempos de una muestra fueron 0,38 s, 0,34 s, 1,29 s y 0,29 s. Son tiempos HTTP, sin medición de navegación autenticada.
- Frontend SPA en JavaScript y CSS, rutas hash y entradas HTML separadas. Backend Node HTTP en `server.js`, módulos en `lib/`, cliente `pg`, PDFs con pdf-lib. Local usa PGlite y datos ficticios. La producción usa Supabase y Hostinger según configuración histórica. En el repositorio hay 51 migraciones, de 0001 a 0051. La consulta de historial al proyecto `kfjtvazbcaypzuethxav` respondió `MCP error -32600: You do not have permission to perform this action`. Identidad efectiva del enlace de producción, migraciones aplicadas, RLS efectiva, volumen real y backups remotos siguen sin verificar.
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
| Contrato Belgrano 51826, Excel numeración y Excel de cuenta grupal | Originales sin localizar bajo los nombres buscados | Sin contraste de cláusulas, último correlativo ni saldo grupal original. |
| Ejemplo de chequera | Se ubicaron el generador y pruebas del repo, sin identificar el original | Layout y reglas históricas pendientes de comparación. |
| Word de cancelación | Sin localizar bajo los nombres buscados | Sin verificación de retenciones ni plazos contractuales. |
| Fotos del proceso manuscrito, ficha de adhesión y captura del sistema previo | Sin original de trabajo confirmado en esta revisión | La conversación contiene fotos de ficha médica, con alcance distinto. Sin atribuir reglas de adhesión a esas fotos. |
| Bariloche 60927 y listado Nacional con Lib | `~/Downloads`, archivos localizados | Revisión previa: 24 filas y 24 valores distintos en la columna contrato, sin importar. PDF escaneado de tres páginas, sin texto extraíble reportado. OCR y reconciliación pendientes. |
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
| P1 | Circuito de anulación en Caja no terminó en navegador. | `scripts/e2e/caja.e2e.js:171`. Reproducir y distinguir selector obsoleto de bloqueo real con captura y respuesta de API. |
| P1 | Suspensión y pérdida contractual ambiguas. | 0028, 0050 y reglas informadas. Confirmar ambas transiciones con Gerencia y probar deuda, reserva y viaje. |
| P1 | El resumen filtrado de Operaciones devolvió cero celdas en el escenario esperado. | La suite falla en `scripts/e2e/operaciones.e2e.js:60`. Reproducir el filtro con carga terminada y cotejar el agregado antes de habilitar el control previo. |
| P2 | Alta guiada y Configuración tienen pruebas desalineadas con el recorrido visible. | Selectores de plan y “Consultar auditoría” en las suites. Rehacer las comprobaciones a través del menú y validar la ruta efectiva. |
| P2 | Histórico, cierres operativos y secciones de configuración incompletos. | Matriz Q/N/A y pendientes sin ruta. Validar fuentes originales y construir los tramos faltantes una vez confirmados. |
| P3 | Rendimiento de navegación sin línea base autenticada. | Solo muestra inicial HTTP. Medir latencias por pantalla y solicitudes repetidas con datos ficticios comparables. |

## 14. Funciones faltantes

La [matriz](AUDITORIA-MATRIZ.md) registra una fila por requisito. Abarca el cierre integral de viajes, las pantallas de Configuración sin ruta, Consultas y reporte de Reservas en Tradicional, la pérdida del plan según contrato, la incorporación histórica y automatizaciones que requieren reglas y pruebas adicionales.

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
