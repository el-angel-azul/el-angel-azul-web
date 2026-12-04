# Núcleo estudiantil

El estado de todas las áreas y la próxima tarea se registran en el
[seguimiento estudiantil](PROGRESO.md).

## Integración inicial

Se integraron en la rama de desarrollo las bases de los PR #79 (servidor) y #80 (interfaz) con el panel simplificado y la ficha médica de main. El único conflicto fue documental. La ficha médica conserva 0018, Atención 0019 y los identificadores usan 0020. Atención tiene rutas propias con control de sesión y de rol. Los permisos del panel general y portal conservan sus rutas.

Los PR de Atención reutilizan una ficha firmada, validan contrato, colegio, plan y estado, y crean pasajero, vínculo con su tutor, cuenta y cuotas en una transacción. Antes de este cambio no generaban un contrato individual ni un número de cliente. La aprobación de Atención es la entrada que incorpora los nuevos identificadores. Queda por consolidar el acceso antiguo del administrador para que use la misma operación.

## Modelo y reglas

La migración agrega un registro de cliente por persona y un contrato individual por ficha y pasajero, con número único y referencia al contrato grupal. Un contador de cliente independiente y otro por contrato avanzan en la transacción de aprobación. La configuración es optativa por contrato para conservar el flujo histórico. Los contratos habilitados requieren un contador de cliente al asignar el primer número. Los números emitidos se guardan aparte del código grupal para que una edición posterior no los cambie. No hay valores iniciales, importación histórica ni asignación retroactiva. Atención solo consulta los números.

Los dos meses y los $20.000 son referencias que requieren validación de la empresa. Primer vencimiento, segundo vencimiento, gracia, recargo, mora, pérdida de plan y cancelación son conceptos distintos. El umbral de liberados varía por contrato. La refinanciación conserva el plan anterior y sus pagos. Las bajas esperan cláusulas validadas para calcular importes y las fechas esperan la tabla de correspondencia. La suspensión por mora y la rehabilitación usan la regla vigente de cada contrato. Los importes de bajas y refinanciaciones requieren autorización registrada.

## Verificación y avance

La prueba HTTP de Atención usa un contrato ficticio 66727, aprueba dos veces en simultáneo y comprueba que el pasajero conserve 66727-01 y el cliente 43187 junto con sus cuotas. También verifica rechazo por permisos y reversión ante condiciones desactualizadas. Las pruebas de navegador y de servidor por circuito están enlazadas en [Criterios de aceptación](CRITERIOS-DE-ACEPTACION.md).

## Demostración local 66727

Desde esta rama: `PORT=3111 npm run dev -- --libre --nucleo --mora`. Abrir
[Atención local](http://localhost:3111/admin/#/admin/atencion). Si el puerto está ocupado, iniciá con
`PORT=0 npm run dev -- --libre --nucleo --mora` y abrí la dirección que aparece en la terminal.
En Cuenta grupal abrir 66727. En Inscripciones queda Mateo para ensayar la
aprobación. En Pasajeros buscar 66727 para consultar los tres contratos
individuales y las cuentas. En Caja podés abrir un turno, buscar un pasajero, registrar un cobro ficticio y cerrar con arqueo. Reiniciar descarta los cambios de la base en memoria.

El caso de prueba genera tres planes (2, 6 y 12 cuotas), tres cuentas,
un cobro imputado de $675.000 y un saldo grupal de $3.771.000. Verifica
que cambiar el plan futuro mantenga el total de las cuentas confirmadas.
Los vencimientos de la demo son ficticios. La demo incluye dos suscriptores y un segundo vencimiento por cuota.
Con `--mora`, el vencimiento ficticio de Bruno permite revisar la suspensión, la imputación y la rehabilitación por Caja. El escenario de mora ajusta una fecha para que los días vencidos se puedan probar al iniciar la demo.

### Recorrido de revisión

1. En **Atención → Inscripciones**, buscá a Mateo. Revisá y aprobá su ficha.
   Abrí **Pasajeros** y comprobá el vínculo con su tutor, contrato y chequera.
2. En **Caja**, abrí un turno y registrá un cobro ficticio en efectivo para
   Mateo. Descargá el comprobante y volvé a su chequera para ver la imputación.
3. En **Caja → Cerrar**, ingresá el efectivo contado y comparalo con el
   efectivo esperado. Si anotás una diferencia, consultala en el historial.
4. Desde **Atención → Pasajeros → Acceso a Mi viaje**, generá un enlace de
   prueba y abrilo en un perfil separado del navegador. Consultá la chequera
   del pasajero y descargá su comprobante.
5. En **Operaciones**, abrí la salida de Villa Carlos Paz y revisá el control
   de Bruno. Con `--mora`, el motivo del bloqueo remite a Caja.

## Ficha del contrato grupal en la demo

En Atención → Cuenta grupal → 66727 se muestran producto, colegio, fecha de salida, fecha límite de pago, financiación, suscriptores y saldo. Administración puede editar los dos suscriptores y la fecha límite. Atención conserva acceso de consulta. La migración 0021 protege estos datos con RLS y la edición exige dos DNI distintos y la revisión vigente. La auditoría registra quién cambió el contrato y su revisión. Los suscriptores no son los tutores individuales ni representan una firma digital. Esta ficha todavía no bloquea la activación de contratos históricos incompletos.


## Ejecutar las verificaciones

`npm run check` verifica el servidor y ejecuta las pruebas de Node con
datos ficticios. Para probar interfaces en Chrome, instalá Playwright
localmente o indicá la ruta de una instalación existente con
`PLAYWRIGHT_PATH`. Por defecto se usa Chrome. Podés cambiar el canal con
`PLAYWRIGHT_CHANNEL`.

```sh
npm run test:e2e -- caja atencion-mora bajas refinanciacion portal
```

Sin nombres, `npm run test:e2e` ejecuta todos los archivos de
`scripts/e2e`. Para `admin-workspace`, usá `EAA_XLSX_PATH` con la ruta del
módulo local de XLSX o `E2E_XLSX_PATH` con la ruta directa de
`xlsx@0.18.5/dist/xlsx.full.min.js`. La prueba verifica su SHA-384 contra
el que figura en `admin/index.html`. Los escenarios
abren servidores propios en loopback.

### Concurrencia de Atención, Caja, ficha médica y portal en PostgreSQL local

Con `initdb` y `pg_ctl` instalados, ejecutar
`EAA_TEST_POSTGRES_LOCAL=1 node --test --import ./scripts/helpers/sin-secretos.js scripts/attention.test.js scripts/cash-register.test.js scripts/medical-record.test.js scripts/passenger-portal.test.js`.
Cada archivo aplica las migraciones en un clúster temporal con socket Unix privado
y datos ficticios. Si los binarios no están en PATH, indicar su carpeta con
`EAA_TEST_POSTGRES_BIN`.

### Planilla histórica

Para generar una plantilla vacía con encabezados e instrucciones, indicá la
ruta de la instalación local de XLSX y un destino nuevo.

```sh
EAA_XLSX_PATH=/ruta/a/node_modules/xlsx node scripts/previsualizar-historicos.js --plantilla historicos.xlsx
```

Para revisar los datos completados, pasá el archivo `.xlsx` o `.xls` sin
`--plantilla`. También podés indicar un directorio con `PASAJEROS.csv`,
`VIAJES_GRUPOS.csv`, `CUOTAS.csv` y `PAGOS.csv`, con los encabezados de la
plantilla. Los CSV usan UTF-8 y separador coma o punto y coma. La vista
previa conserva los ceros iniciales y devuelve observaciones por hoja y
fila. La opción `--comparar-demo` coteja una planilla ficticia con una base
local descartable.

Con `--comparar-copia copia.tar.gz` se puede cotejar contra una copia
local generada por PGlite mediante `dumpDataDir()`. La herramienta carga
la copia en memoria y conserva los archivos de entrada. Agregá
`--informe resultado.json` para guardar el mismo diagnóstico que se muestra
en la terminal. El archivo se crea con permisos de lectura y escritura solo
para su propietario y debe tener un nombre que todavía no exista.
Ante un error estructural, el informe registra `entrada_invalida` con
la ubicación disponible y el motivo. La herramienta termina con código 1
antes de abrir la copia local.
Si la planilla contiene el padrón completo de cada contrato incluido,
agregá `--contratos-completos` para detectar cuentas vigentes que existen
en la copia y no figuran en la planilla. El informe indica la primera fila
del contrato en la hoja PASAJEROS y la cantidad ausente, sin publicar
documentos ni identificadores de pasajeros. El cotejo de viaje y grupo
acepta el ID de la copia o su identificador histórico. Si la copia carece
de referencia histórica y el ID no coincide, la cuenta queda para revisión.

En PASAJEROS podés incluir las columnas opcionales `contrato_individual` y
`numero_cliente`. Conservá la numeración original como texto. El contraste
informa qué campo difiere, sin publicar los identificadores. La vista previa
marca asignaciones incompatibles aunque se ejecute sin una copia de la base.

```sh
node scripts/previsualizar-historicos.js historicos.xls --comparar-copia copia.tar.gz --informe resultado.json
```

### Aplicar una plantilla histórica en una copia local

Para ensayar el lote a partir de un respaldo PGlite, indicá una plantilla
validada, un identificador de lote y un destino nuevo:

```sh
EAA_XLSX_PATH=/ruta/a/node_modules/xlsx node scripts/aplicar-historicos-local.js \
  historicos.xlsx --copia origen.tar.gz --lote ensayo-01 \
  --salida conciliada.tar.gz --informe conciliacion.json
```

El programa restaura el respaldo en local, concilia el lote en una
transacción y publica un respaldo nuevo solo si termina correctamente.
El origen se conserva. Con --informe, los errores también se guardan en un
JSON nuevo, con el mismo contenido que stdout e informe_guardado true.
Si ese destino ya existe o no puede publicarse, el error principal se
conserva en stdout con informe_guardado false. Un fallo nunca publica
una copia de éxito. Los pasajeros deben existir en la copia y sus planes
asignados tienen que coincidir con los importes y fechas.

Para importar una transferencia acreditada, informá pago_fecha_acreditacion,
pago_cuenta_acreditacion y pago_referencia_extracto. Se valida el conjunto
completo y se conserva al anular el cobro. Las referencias usan el mismo
criterio de igualdad que Caja. Los archivos anteriores con solo la fecha
siguen sirviendo para cotejo. La aplicación de divisas requiere identificar
la Caja original. Los créditos de revisiones previas requieren reconstruir
esas revisiones y conservan su conciliación específica.

### Practicar la recuperación de una aprobación incompleta

Con `PORT=0 npm run dev -- --libre --aprobacion-parcial`, abrí Atención
y elegí **Aprobaciones incompletas**. La ficha ficticia de Alicia tiene
un pasajero guardado y un plan sin financiación configurada. Entrá en
**Abrir revisión administrativa** y elegí **Completar aprobación**.


### Cuentas del panel y catálogo bancario

En Configuración, Usuarios permite crear una identidad con usuario permanente
y uno de los perfiles existentes. La aplicación muestra el nombre determinista
de la variable que el administrador configurará en el entorno del servidor.
El formulario no recibe contraseñas. La identidad queda pendiente de clave
hasta que esa variable esté disponible. Los cambios de perfil o habilitación
revocan sesiones. La migración local 0074 conserva las cuentas anteriores y
protege el usuario y su alta frente a modificaciones o eliminación.

Cuentas financieras abre el catálogo bancario compartido. Administración
puede crear, editar, inactivar y reactivar una cuenta, consultar por nombre,
banco o referencia, filtrar por moneda y recorrer las páginas. La migración
local 0075 conserva los registros con versión y auditoría de campos. El
catálogo mantiene la conciliación textual y los valores históricos existentes.

La aplicación de archivos se verificó de principio a fin en XLSX, XLS y
carpetas CSV. Los tres formatos conservan el documento textual con ceros
iniciales, los archivos de entrada y el respaldo. El ensayo CSV incluye
acreditación bancaria, comillas, saltos y reparto JSON entre cuotas.
