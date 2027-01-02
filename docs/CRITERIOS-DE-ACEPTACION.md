# Criterios de aceptación

- **Panel:** cambiar de unidad cambia los módulos. Los enlaces existentes
  siguen funcionando. Los permisos se verifican en cada operación de servidor.
- **Comercial:** documentar una reunión y propuesta, y convertirlas en contrato
  con colegio, producto, temporada, vendedor y dos suscriptores.
- **Identidad:** completar adhesión online y presencial con las mismas
  validaciones. Verificar aprobación concurrente e identificadores únicos.
- **Financiación:** congelar condiciones en la cuenta, verificar ambos
  vencimientos y cuadrar cupón, imputación, saldo individual y total grupal.
- **Caja:** abrir, cobrar sin duplicados, emitir comprobante, registrar egreso,
  anular y cerrar. Conciliar efectivo esperado y contado por moneda.
- **Administración:** verificar transferencias, mora, rehabilitación,
  refinanciación, bajas, devoluciones y liberados según contrato y permiso.
- **Portal:** consultar cada hijo autorizado, descargar documentos y
  comprobantes, y probar que los recursos de otro pasajero devuelven rechazo.
- **Operaciones:** consultar contingente, calendario y estado documental y
  financiero del pasajero ya registrado.
- **Entrega:** automatizaciones idempotentes y auditadas, reportes derivados de
  la base, importación con simulación y conciliación, revisión integral y
  pruebas con datos ficticios antes de validar con la empresa.

## Evidencia disponible y alcance

| Criterio | Evidencia en la rama local | Pendiente |
|---|---|---|
| Panel, navegación y permisos | [Panel en Chrome](../scripts/e2e/admin-workspace.e2e.js) y [matriz HTTP](../scripts/admin-role-matrix.test.js). La matriz inicia las seis sesiones vigentes y cruza rutas de trabajo | Definir el acceso separado de Gerencia y de Administración y Contabilidad. Comparación visual final con el sitio publicado |
| Comercial y contratos | [Circuito comercial en Chrome](../scripts/e2e/comercial.e2e.js), [Comercial y Atención](../scripts/attention.test.js), [firma, adendas y precio pactado](../scripts/documents.test.js), [catálogo operativo](../scripts/e2e/catalogo-operativo.e2e.js) | Contrastar datos firmados con contratos históricos y completar la revisión del proceso comercial tradicional |
| Identidad e inscripción | [Inscripción por contrato en Chrome](../scripts/e2e/inscripcion-contrato.e2e.js), [alta presencial y aprobación en Chrome](../scripts/e2e/alta-presencial.e2e.js) y [doble envío](../scripts/doble-envio.test.js) y [dos operadores y correlativos](../scripts/attention.test.js) | Contrastar la identidad y la numeración con fuentes históricas autorizadas |
| Ficha integral del pasajero | [Adhesión, contrato individual, primer cobro, comprobante en Mi viaje y arqueo](../scripts/e2e/alta-presencial.e2e.js), [Caja a chequera y de vuelta](../scripts/e2e/caja.e2e.js), [documentos](../scripts/e2e/documentos.e2e.js) y [ficha médica](../scripts/e2e/ficha-medica.e2e.js). Se sigue al mismo pasajero con permisos diferenciados | El editor administrativo anterior sigue disponible para la edición de datos. Falta comprobar el recorrido con el equipo en el contexto operativo real |
| Excel de pasajeros | [Descarga en Chrome](../scripts/e2e/admin-workspace.e2e.js). Comprueba filtros, división, plan, identificadores y el domicilio de la adhesión aprobada del viaje | Conciliar la numeración histórica antes de emitir correlativos definitivos |
| Financiación y saldos | [Cuentas en Chrome](../scripts/e2e/cuentas.e2e.js), [cartera e imputación](../scripts/student-accounts.test.js) y [planes del caso ficticio](../scripts/demo-estudiantil.test.js) | Validar las reglas de aplicación del recargo y contrastar la chequera con los ejemplos empresariales |
| Caja | [Turno y anulaciones de Caja en Chrome](../scripts/e2e/caja.e2e.js) y [pruebas de arqueo y conciliación](../scripts/cash-register.test.js) | Conciliar con extractos autorizados y verificar el formato definitivo de comprobantes |
| Turismo tradicional | [Caja en Chrome](../scripts/e2e/caja.e2e.js) comprueba el cobro de paquetes y el registro rápido de ventas que aún no figuran en el catálogo | Resolver el alcance de ventas, reservas y operaciones independientes de Caja |
| Conciliación bancaria | [Caja y extracto ficticio](../scripts/cash-register.test.js), [cobro, imputación y acreditación en la chequera](../scripts/e2e/cuentas.e2e.js) y [comprobante del tutor](../scripts/e2e/portal.e2e.js). Atención y Mi viaje consultan la misma fecha. La cuenta y la referencia bancaria quedan en Caja | Contrastar con extractos y cuentas receptoras autorizadas por la empresa |
| Bajas, mora y refinanciaciones | [Baja y devolución en Chrome](../scripts/e2e/bajas.e2e.js), [Baja y devolución](../scripts/attention.test.js), [suspensión y rehabilitación](../scripts/student-delinquency.test.js), [seguimiento presencial en Chrome](../scripts/e2e/atencion-mora.e2e.js), [cobro y rehabilitación en Chrome](../scripts/e2e/caja.e2e.js), [refinanciación en Chrome](../scripts/e2e/refinanciacion.e2e.js), [historial de refinanciación](../scripts/student-refinancing.test.js) | Validar cláusulas, vigencias, feriados y fórmulas con la empresa |
| Liberados | [Liberados en Chrome](../scripts/e2e/liberados.e2e.js), [Cálculo, confirmación y asignación](../scripts/student-benefits.test.js) | Confirmar la regla y el efecto sobre cuotas, saldos o reintegros de cada contrato |
| Mi viaje | [Portal en Chrome](../scripts/e2e/portal.e2e.js), [sesiones y recursos](../scripts/passenger-portal.test.js), [publicación de contrato y adendas](../scripts/documents.test.js) | Probar avisos externos si se habilita el canal de correo |
| Ficha médica impresa | [Descarga en Chrome](../scripts/e2e/ficha-medica.e2e.js) y [permisos, tamaño y anexos](../scripts/medical-record.test.js). Se revisaron el frente y el dorso rectificados en oficio de 216 × 330 mm | Validar una impresión física con la impresora y el papel de la agencia |
| Operaciones | [Organización académica en Chrome](../scripts/e2e/academico.e2e.js), [recorrido con perfil operativo](../scripts/e2e/operaciones.e2e.js), [permisos de documentos](../scripts/documents.test.js) | Validar calendarios, logística y documentación con el equipo antes de la primera salida real |
| Respaldo y restauración | [Restauración de una copia local](../scripts/restauracion-local.test.js). Verifica chequera, cobro, comprobante, arqueo, auditoría de Caja, ficha médica y aislamiento del portal después de restaurar | Validar la recuperación de la base administrada y del almacenamiento privado con una copia autorizada |
| Históricos y entrega | [Previsualización y contraste en PGlite](../scripts/historical-preview.test.js), resultados consolidados en [PROGRESO.md](PROGRESO.md) | Archivo histórico oficial, conciliación de correlativos y saldos, y validación empresarial. Las pruebas locales no acreditan despliegue ni migraciones de producción |


## Alcance de la revisión local

- La concurrencia se verificó con dos sesiones HTTP sobre un PostgreSQL local descartable, además de PGlite. Cada aprobación crea una cuenta completa con correlativos de cliente y contrato propios. La repetición de una misma ficha sigue cubierta por la prueba de aprobación única.
- La firma queda asociada a la financiación pactada. Se verificó que una nueva versión con un precio distinto no cambia el importe que ya quedó firmado.
- El contraste histórico coteja importes, cronogramas, movimientos e imputaciones en memoria. Para usar el archivo oficial hace falta identificar los datos autorizados y aprobar la conciliación.
- Las decisiones de reglas, responsables de autorización, roles, correo y producción se registran en [Decisiones pendientes](DECISIONES-PENDIENTES.md).
- La recuperación de una aprobación histórica sin financiación se verificó
  desde el filtro de Atención hasta el PDF aprobado, con el mismo pasajero.
  Las aprobaciones incompletas con financiación configurada requieren
  una revisión administrativa para conciliar el pasajero y su cuenta.
  El diagnóstico de vínculos incorrectos incluye las fichas aprobadas que
  apuntan a otra persona o viaje. Atención, Mi viaje y el Excel preservan
  la separación de esos registros.
- La comparación del acceso con Hostinger produjo imágenes idénticas
  a 1440 y 390 px. La comparación del panel autenticado requiere una
  sesión de la empresa y sigue pendiente.

## Automatizaciones del objetivo maestro

| Proceso | Cuándo se ejecuta y cómo se verificó | Pendiente de validación |
|---|---|---|
| Fichas, numeración, contrato individual y cuotas | El envío de ficha controla duplicados. La aprobación vincula pasajero y tutor, asigna correlativos y confirma la cuenta en una transacción. [Envío concurrente](../scripts/doble-envio.test.js), [aprobación HTTP](../scripts/attention.test.js) y [recorrido presencial](../scripts/e2e/alta-presencial.e2e.js) | Conciliar correlativos anteriores y resolver el tratamiento de aprobaciones históricas incompletas con financiación |
| Chequera, vencimientos, recargos y estados financieros | El cronograma confirmado alimenta la chequera y sus saldos. Las pruebas ejercitan ambos vencimientos, imputación, anulación y consulta individual. [Cuentas](../scripts/e2e/cuentas.e2e.js), [portal](../scripts/e2e/portal.e2e.js) y [cartera](../scripts/student-accounts.test.js) | Confirmar la regla empresarial del segundo vencimiento y contrastar la chequera contra documentos históricos |
| Cobranzas y arqueo | Caja registra el cobro, genera su comprobante y deriva los saldos y totales del turno. Se verifica el reintento con la misma operación. [Caja en Chrome](../scripts/e2e/caja.e2e.js) y [Caja en servidor](../scripts/cash-register.test.js) | Cotejar comprobantes, extractos y cierres con la agencia |
| Morosidad y alertas | La mora se calcula al consultar la cuenta con la misma fecha del recargo: el 16 del mes de la cuota. Atención, Caja, Mi viaje y el control de salida muestran el estado correspondiente. [Mora](../scripts/student-delinquency.test.js), [Atención](../scripts/e2e/atencion-mora.e2e.js) y [Operaciones](../scripts/e2e/operaciones.e2e.js) | Completar calendarios reales. El cálculo en pantalla acredita el aviso interno. El envío por correo queda pendiente |
| Liberados | Se proyectan por contrato. La confirmación exige la revisión vigente y la asignación queda registrada. [Verificación de reglas y asignación](../scripts/student-benefits.test.js) | Confirmar umbrales y efecto financiero por contrato |
| Documentación y control previo al viaje | Los requisitos publicados se comparan con la documentación del pasajero. El padrón operativo refleja pendientes y el estado del pasajero. [Información contractual](../scripts/contract-information.test.js) y [control previo](../scripts/e2e/operaciones.e2e.js) | Validar requisitos y formatos con el equipo operativo |
| Reportes | Los informes comerciales, financieros y operativos consultan los registros guardados y aplican filtros de acceso. [Comercial y contratos](../scripts/attention.test.js), [Caja](../scripts/cash-register.test.js) y [Operaciones](../scripts/e2e/operaciones.e2e.js) | Conciliar contra los registros históricos y reportes de la agencia |


## Quinta etapa paralela local

La entrega de código 89e803d conserva los criterios anteriores y el mismo
grupo ficticio hasta su cierre. Regresión general: 439 aprobadas; ocho
casos condicionados cubiertos por el ensayo separado de PostgreSQL
temporal, que aprobó 37/37. Chrome: 29/29 suites. Incluye Importaciones
en copia local con recuperación del último resultado, Liberados frente
a operaciones concurrentes, reenvío manual tras respuesta perdida y
sesión vencida, y diagnóstico del observador de mora. El correo se simuló.

La demo http://localhost:50568/admin/ usa una copia fija y datos ficticios.
No acredita reglas comerciales sin confirmar, históricos oficiales, DNS,
servicios externos ni preparación aceptada para producción. La evidencia
y los bloqueos siguen en AUDITORIA-INTEGRAL-ESTADO-ACTUAL.md y
DECISIONES-PENDIENTES.md.


## Sexta etapa paralela local

La aplicación b5a81e7 mantiene el mismo grupo ficticio de principio a fin
y aprueba 32 suites Chrome. Se verificaron grupos incompletos sin valores
inventados, 78 combinaciones informativas de acción/perfil contrastadas
contra API, detalles seguros de auditoría y ocho combinaciones reales
CLI XLS/XLSX, calendarios 1900/1904 y UTC/Tokyo.

El entorno de pruebas se corrigió en 79fd809 para esperar el cierre de
once conexiones antes de apagar PostgreSQL. La tanda final aprobó 43/43
pruebas PostgreSQL y 448 pruebas generales. Los nueve casos omitidos en
el modo general se ejecutaron en PostgreSQL. No se alteró la aplicación
posteriormente al ensayo Chrome.

Demo: http://localhost:57304/admin/. Los 41 pendientes no se cierran con
estos resultados. Su alcance e insumos faltantes están en
[PENDIENTES-Y-PRERREQUISITOS.md](PENDIENTES-Y-PRERREQUISITOS.md).


## Séptima etapa de integración

0b966f1 conserva la punta local ac09f83 y las correcciones de raíz. Se
contrastó 0076→0077 sin perder reenvíos ni rellenar fechas de liquidaciones
anteriores. Pasaron 453 pruebas generales y 83 de la tanda PostgreSQL
(incluidos nueve omitidos en el modo general). Chrome aprobó 32 suites y
se repitieron Bajas, Liberados, alta presencial, Cuentas y Caja sobre
PostgreSQL temporal: 5/5. El mismo grupo ficticio conserva cuentas,
comprobantes, devoluciones, Liberados y el cierre del viaje.

La demo fija es http://localhost:50409/admin/. La aplicación no requiere
activar recargos para recorrer esos casos. Los estados de los 251 requisitos
se mantienen y la publicación o carga de datos reales sigue fuera de esta
etapa autorizada.
