# Pendientes y prerrequisitos de la auditoría

Corte local: demo 8a3a1fd, decimoquinta etapa; ver evidencia consolidada en la auditoría.
Este mapa conserva los 41 pendientes (36 parciales y cinco sin implementar)
de la matriz original de 251 requisitos. No la reemplaza ni declara que
lo pendiente sea únicamente configuración: identifica también circuitos
históricos y contables que todavía no están implementados completos.

Las funciones ya acreditadas usan datos ficticios. Las decisiones del dueño,
los originales incompletos y las autorizaciones de producción no se suplen
con una fórmula, un correlativo o una historia inventados. Si aparece una
brecha técnica independiente, se implementa y verifica antes de cerrar la
etapa. Fuente principal: AUDITORIA-MATRIZ.md y TAREAS-AUDITORIA.md.

| ID | Funcionalidad | Estado | Evidencia local y alcance | Falta funcional o prerrequisito |
|---|---|---|---|---|
| A-06 | Roles | PARCIAL | Perfiles actuales asignables y revocación de sesiones; 13 acciones de seis perfiles contrastadas contra la API. | Definir atribuciones de Gerencia y Administración/Contabilidad antes de crear esos perfiles. |
| A-09 | Configuración general | PARCIAL | Usuarios, bancos, sucursales, diagnósticos, plantillas vigentes, auditoría y ensayo histórico local. | Definir edición de medios, plantillas contractuales y procesos automáticos; no equivaler consulta con edición completa. |
| D-04 | Numeración histórica | PARCIAL | Contadores transaccionales, incremento y temporada; cotejo de originales con códigos repetidos. | Resolver duplicados y aprobar el próximo correlativo por serie; no inicializar desde el máximo de una planilla sin validar. |
| F-15 | Recargos configurables | PARCIAL | Segundo vencimiento y diferencia configurables, cronograma conservado y simulación de solo lectura. | Definir cuándo se devenga, el efecto en cuotas parciales y la reversión; falta contabilización del recargo. |
| G-10 | Pagos parciales, según configuración | PARCIAL | Caja registra e imputa abonos parciales sin duplicar cobros. | Definir si cada plan los restringe y qué perfil autoriza excepciones. |
| G-11 | Pagos anticipados, según configuración | PARCIAL | Caja admite anticipos e imputación a una cuota elegida. | Definir restricciones por plan y autoridad de excepción. |
| H-03 | Movimientos financieros | PARCIAL | Cobros, anulaciones, acreditaciones, revisiones de cuenta, bajas y devoluciones consultables. | Completar libro de movimientos para cargos, bonificaciones y ajustes una vez definidos sus efectos y autorizaciones. |
| H-06 | Cargos | PARCIAL | Saldo principal y pagos conservados. | Definir conceptos de cargo, autorización, vencimiento, reversión y participación en mora; falta ese circuito contable. |
| H-08 | Recargos | PARCIAL | Diferencia del segundo importe simulable sin asentar dinero. | Definir devengamiento y reversión antes de incorporar el recargo al saldo real. |
| H-09 | Bonificaciones | PARCIAL | Importes pactados y revisiones anteriores conservados. | Definir elegibilidad, monto/porcentaje, autorización y distribución; falta registro de bonificaciones con esa regla. |
| H-10 | Ajustes | PARCIAL | Anulaciones y reversiones conservan movimiento original. | Definir motivos, vigencia, autorización y reversión de ajustes independientes; no confundirlos con anular un cobro. |
| I-13 | Reapertura autorizada | NO IMPLEMENTADA | Cierre y arqueo conservados; no hay reapertura. | Definir quién autoriza, qué operaciones permite el turno reabierto y cómo conservar ambos cierres. |
| J-02 | Segundo vencimiento | PARCIAL | Dos fechas e importes en plan, cuenta, chequera y portal. | Confirmar cuándo el segundo importe integra deuda exigible; la fecha informada no genera un cargo por sí sola. |
| J-03 | Recargos | PARCIAL | Simulación por fecha y rehabilitación sin recargo. | Definir efecto contable, pagos previos y reversión por contrato. |
| J-09 | Pérdida del precio congelado | NO IMPLEMENTADA | La suspensión operativa impide viajar y conserva el precio. | Definir la cláusula de pérdida del precio congelado y el tratamiento de lo pagado; no hay implementación de ese cambio. |
| J-10 | Pérdida de reserva | NO IMPLEMENTADA | La suspensión y rehabilitación no cancelan una reserva contractual. | Definir cuándo se pierde la reserva y si puede recuperarse; falta modelar ese efecto separado. |
| L-04 | Control de condiciones contractuales | PARCIAL | Solicitud, revisión, autorización y ejecución vuelven a comprobar saldo. Cada liquidación conserva su fecha de salida y días de referencia, sin reconstruir las antiguas. | Obtener condiciones generales faltantes y definir cláusulas aplicables a la baja. |
| L-07 | Retenciones | PARCIAL | Liquidación permite documentar importes expresamente autorizados, sin fórmula universal. | Confirmar retenciones por contrato, corte y exigibilidad de seña. |
| L-09 | Cálculo de devolución según reglas confirmadas | PARCIAL | Devolución autorizada se registra en Caja y conserva trazabilidad. | Definir fórmula contractual y validar datos/documentos del expediente antes de calcular importes reales. |
| M-06 | Control de pasajeros fuera de plan | PARCIAL | Mora y elegibilidad del grupo se consultan; confirmación estable frente a cobros concurrentes. | Definir el efecto de estar fuera de plan en el beneficio y qué contratos usan cada regla. |
| M-11 | Estado de cuenta de liberados | PARCIAL | Cupo confirmado y asignación aparecen en la ficha sin alterar cuotas. | Definir si el beneficio condona, acredita o devuelve dinero y cómo queda en el estado de cuenta. |
| P-03 | Reportes financieros | PARCIAL | Reportes de cartera, Caja, transferencias, refinanciaciones y bajas derivados de registros. | Completar efectos de cargos, bonificaciones y recargos según reglas confirmadas y cotejar resultados operativos. |
| P-13 | Automatización de recargos | NO IMPLEMENTADA | Simulación de recargo, sin ejecución automática. | Definir fecha de devengamiento y reversión; falta automatización contable idempotente de la regla aprobada. |
| P-15 | Automatización de estados de cuenta | PARCIAL | Estados individuales y grupales se calculan y exportan desde la misma fuente. | Definir qué se emite automáticamente, cuándo, para quién y por qué canal; falta ese proceso programado. |
| P-16 | Automatización de liberados | PARCIAL | Proyección, observación, confirmación y asignación auditadas. | Definir qué parte se automatiza y el corte/regla por contrato; no asignar beneficios automáticamente sin acuerdo. |
| P-17 | Automatización de caja | NO IMPLEMENTADA | Registro, arqueo y cierre son operaciones explícitas de Caja. | Definir tarea, frecuencia y destinatario de la automatización; falta ese proceso y no se automatiza el conteo físico. |
| P-18 | Notificaciones | PARCIAL | Avisos internos y seguimiento presencial de mora; envío de adhesión preparado. | Definir otros avisos y periodicidad. Correo externo requiere remitente/DNS verificados y habilitación explícita. |
| P-19 | Prevención de ejecuciones duplicadas | PARCIAL | Operaciones existentes con UUID/huella, auditoría y pruebas de reintento/concurrencia. | Verificar idempotencia de los procesos automáticos todavía no definidos, sin dar el conjunto por terminado. |
| Q-01 | Importación XLS | PARCIAL | XLS ficticio importado en copia local, restaurado y cotejado. | Aceptar original autorizado, identidad y correspondencia de movimientos antes de una carga operativa. |
| Q-02 | Importación XLSX | PARCIAL | XLSX ficticio ensayado desde CLI y panel; copia y fuente preservadas. | Aceptar original autorizado y el inventario de entidades/condiciones que falta importar. |
| Q-03 | Importación CSV | PARCIAL | Cuatro CSV ensayados, con BOM, separadores, comillas y saltos multilínea. | Aceptar originales y correspondencias; no inferir entidades o cuotas ausentes del archivo. |
| Q-04 | Numeraciones históricas | PARCIAL | Ensayo JSON independiente en panel/API crea números explícitos en otra copia; individual exige adhesión aprobada coherente. Conserva series, autor/fecha y replay; concurrencia probada contra aprobación normal. | Resolver códigos repetidos y límites de series, y aceptar las correspondencias originales. No se habilitan ni avanzan correlativos reales. |
| Q-05 | Contratos históricos | PARCIAL | Panel y API ensayan contrato JSON explícito en otra copia: suscriptores, planes, grupo/producto y fechas coherentes; inscripción cerrada, sin firma inventada. Paquetes y cadena normal de PDF/firma/adhesión/cuenta conservados. | Falta cotejo y aceptación de originales y condiciones documentales; el JSON no acredita firma ni equivalencia del PDF. |
| Q-06 | Pasajeros históricos | PARCIAL | Alta optativa en copia local con nombre, apellido informado, estado activo, plan existente y declaración sin numeración. Reutiliza persona exacta por documento, rechaza conflictos y revierte el lote entero. CLI y panel descargan copia conciliada; replay coteja identidad y vínculos sin reconstruirlos. | Numeración explícita también ensayada para pasajero existente, sin inventar adhesión: el individual requiere ficha aprobada normal. Falta aceptar correspondencias y numeraciones comerciales originales; no se crean tutores ni historia ausentes. |
| Q-07 | Precios históricos | PARCIAL | Plan histórico explícito separado en copia, inactivo al commit; versión informada sin inventar anteriores. Conserva plan y condiciones originales. CLI tres formatos y panel concilian cuenta, cuotas y cobros; replay coteja snapshot y procedencia. | Falta historia de revisiones anteriores completa y correspondencias de los originales aceptados. No se reconstruyen versiones faltantes ni se aplican precios reales. |
| Q-08 | Cuotas históricas | PARCIAL | Helper reconstruye revisiones, cronogramas y créditos explícitos con triggers activos, rollback y replay integral en copia; concurrencia del lote probada en PostgreSQL temporal. | CLI y panel JSON integrados con conservación de documentos y copia original; falta aceptar fuentes completas. No inferir calendarios ni autorizaciones ausentes. |
| Q-09 | Pagos históricos | PARCIAL | CLI y panel reconstruyen eventos ARS de cobro, acreditación bancaria original entre revisiones, anulación e imputación/arrastre, con procedencia y manifest completo. No toca Caja actual. | Cadena JSON integrada a CLI y panel con copias nuevas; falta aceptar fuentes. Divisas requieren reconstruir el turno original completo, incluidos movimientos de otras personas/unidades y arqueo; no se inventan turnos ni tasas ni se relaja el esquema. |
| Q-10 | Saldos históricos | PARCIAL | Detalle de saldos se recalcula y contrasta; las filas de totales inconsistentes se señalan. | Conciliar movimientos y revisiones con respaldo aceptado; no reconstruir saldos asentando diferencias sin origen. |
| Q-13 | Conciliación | PARCIAL | Cotejo por componente y por cuenta identifica diferencias sin modificar la fuente. | Resolver cada diferencia con expediente/recibo autorizado, aprobar la conciliación operativa y su alcance. |
| Q-14 | Registro de errores | PARCIAL | Errores CSV y JSON por sección/fila/campo original, sin valores privados; CLI/API/panel descargan diagnósticos y conservan fuente, rollback y última copia válida. | Validar el diagnóstico y la recuperación con originales aceptados y estados históricos completos. |
| Q-15 | Respaldo de información | PARCIAL | Paquete local restaura DB, PDF/documentos y catálogo compatibles, firma contractual, firmas inline y PNG externos explícitos en v2 (v1 compatible). El panel ensaya otra copia conservando archivos; servidor restaurado no siembra ni migra y exige esquema compatible. | Obtener respaldo operativo autorizado y cubrir objetos fuera del alcance local; documentos antiguos incompletos y referencias externas con objeto o metadata ausentes/contradictorios se rechazan, no se omiten. No acredita restauración real. |

Los criterios para aceptar las reglas están en DECISIONES-PENDIENTES.md.
Las diferencias concretas de los originales, incluida la salida del contrato
51826 y los importes sin correspondencia, están documentadas en
AUDITORIA-INTEGRAL-ESTADO-ACTUAL.md. La regla de rehabilitación sin recargo
está confirmada y se conserva; no autoriza por sí sola otra cláusula de mora.
