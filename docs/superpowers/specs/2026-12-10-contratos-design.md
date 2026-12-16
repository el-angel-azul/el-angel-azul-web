# Contratos: registro maestro, precios por fecha y reincorporación

Diseño del 10/12/2026. **Aprobado para programar solo el registro y los precios
(PR 1 a 3)**, ver el [plan](../plans/2026-12-10-contratos-registro.md). El resto
espera las respuestas del final. Todos los ejemplos son ficticios.

## Para qué

Que el panel reemplace al sistema viejo (STA) y al Excel maestro de números de
contrato. Tres piezas:

1. Registro maestro de contratos grupales.
2. Precios de incorporación por fecha (3 tramos).
3. Reincorporación de quien dejó de pagar o se bajó y vuelve.

**Fuera de alcance:** opcionales por pasajero (otro diseño), recargos
automáticos, código de barras de la chequera y cambiar la rehabilitación de
Caja.

## Cómo funciona hoy

### Excel maestro

Una hoja por año de viaje, de 2013 a 2028, con unas 1.400 filas con colegio.
Columnas: número, colegio, destino, mes, localidad, vendedor, precio, fecha,
contado, hasta y escaneado.

- Número = bloque de la temporada + correlativo + año en dos dígitos. Es el
  formato que ya genera la migración 0071.
- Se cargan a la vez contratos de varias temporadas (2026, 2027 y 2028).
- El mes suele ser un rango escrito a mano (por ejemplo, «SEP/OCT»).
- El título de la última columna dice otra cosa («PRECIO AL»), pero desde 2026
  guarda «escaneado / falta escanear». En 2020 y 2021 se anotaba el estado de
  la firma.
- «Hasta» a veces es una fecha y a veces un texto.
- Hay 5 números repetidos entre las hojas 2023 y 2026.

### Sistema viejo

- Cada contrato tiene 3 tramos «fecha + monto» de incorporación, el día de
  primer y segundo vencimiento y un recargo fijo del segundo.
- El precio de contado y su «hasta» van como texto libre en «Financiación».
- Reincorporación: muestra mes y año de viaje, monto actual y pagos anteriores,
  y pide la cantidad de cuotas. Genera cuotas mensuales el día 15 (corrido al
  día hábil) hasta el mes anterior al viaje, redondeadas, editables antes de
  grabar. El saldo es monto menos pagos anteriores.

### Panel actual

| Tema | Qué hay | Qué falta |
|---|---|---|
| Contratos | Número, viaje, grupo, estado; listado en Atención con colegio, vendedor y saldos | Mes, localidad, precio, contado, hasta, escaneado, histórico |
| Vendedor | Solo si el contrato nació de una oportunidad comercial | Cargarlo en cualquier contrato |
| Escaneado | PDF «contrato firmado» en documentos | Marca para los viejos sin PDF cargado |
| Precio | Total por plan, versionado | Contado y tramos por fecha |
| Cuenta | Cuotas inmutables (hasta 24); la refinanciación crea una versión nueva y arrastra lo pagado | Reincorporación al precio vigente con cuotas a medida |
| Caja «Reincorporaciones» | Es la rehabilitación: pagar lo vencido, sin recargo | Nada; no se toca |
| Baja ejecutada | Es definitiva: no se puede volver atrás ni crear otro pasajero para el mismo viaje | Camino para volver |

**Falla que bloquea el reemplazo:** la numeración grupal tiene **una sola
serie y una sola temporada**. Con la serie en 2027, un contrato 2028 se rechaza.
Hace falta una serie por temporada (PR 4).

## Enfoques

### Registro maestro

| Enfoque | A favor | En contra |
|---|---|---|
| A. Sumar columnas a los contratos e importar todo el Excel como contratos reales | Una sola tabla | Cada fila vieja exige viaje, colegio, curso y división; ensucia listados, inscripción pública y reportes; los números repetidos chocan |
| **B. Tabla de registro: las filas viejas viven ahí como texto; las vivas se enlazan al contrato** | Importa el Excel tal cual; no toca lo operativo; lo viejo se busca junto con lo nuevo | Una tabla más y una consulta que combina |
| C. Subir el Excel como archivo de consulta | Casi sin trabajo | No reemplaza nada: se sigue cargando en Excel |

**Recomiendo B.** En una fila enlazada, número, colegio y destino salen del
contrato (una sola fuente); el registro guarda solo lo que el contrato no tiene.

### Precios por fecha

| Enfoque | A favor | En contra |
|---|---|---|
| A. Un plan de pago por tramo | Sin tablas nuevas | Triplica los planes y no guarda contado |
| **B. Tabla de precios, con una revisión por cambio** | Histórico gratis; sirve para viejos y nuevos | Los planes no se actualizan solos |
| C. Campos sueltos en el contrato | Muy simple | Pierde el histórico |

**Recomiendo B.**

### Reincorporación

| Enfoque | A favor | En contra |
|---|---|---|
| **A. Nueva versión de la cuenta con origen «reincorporación»** | Reusa cuotas, chequera, mora, portal y Caja; el historial queda | Toca la validación de cuentas |
| B. Usar la refinanciación con un cronograma a medida | Reusa pantallas y autorización | Pide un plan, tiene dos pasos y mezcla dos trámites distintos |
| C. Dar de baja y cargar un pasajero nuevo | Sin cambios de base | No se puede (mismo viaje) y pierde los pagos |

**Recomiendo A.**

## Diseño

### Modelo de datos

**Registro de contratos** (una fila por línea del Excel)

- `id` y `contrato_id` (único, vacío en las filas históricas).
- Número, año de viaje, colegio y destino como texto, solo si no hay contrato.
  En ese caso la base exige año y colegio; el Excel tiene filas sin número o sin
  destino.
- Mes de viaje (1 a 12) y el texto original del mes.
- Localidad, vendedor y observaciones.
- Escaneado manual. Se muestra «escaneado» si está la marca **o** hay un PDF
  firmado y aprobado.
- Origen de importación (hoja y fila, únicos) para reimportar sin duplicar.
- Revisión, para que dos personas no se pisen.
- El número **no** es único: el histórico tiene repetidos.

**Precios** (solo se agregan revisiones, nunca se pisan)

- Registro, número de revisión, autor y fecha de carga.
- Precio y su fecha (las columnas «Precio» y «Fecha»).
- Contado y «contado hasta».
- Hasta 3 tramos de incorporación: «desde» y monto, en orden de fecha. Dos
  tramos pueden tener la misma fecha solo si tienen el mismo monto (en el
  sistema viejo pasa).

> **Supuesto a confirmar en la oficina:** la fecha de cada tramo es «desde». El
> dueño lo cree así, pero no es una regla confirmada (pregunta 6). Si fuera
> «hasta», cambian la regla de abajo, el nombre del campo y las pruebas:
> confirmarlo antes del PR 1.

Precio vigente a una fecha = el monto del último tramo cuyo «desde» es esa
fecha o anterior. Por ejemplo (ficticio), con «desde 01/03» $900.000 y «desde
01/06» $1.000.000: el 31/05 rige $900.000 y el 01/06 rige $1.000.000. El último
tramo sigue vigente hasta que se cargue otro. Antes del primero, o sin tramos,
no hay precio vigente: se escribe a mano, con motivo.

«Contado hasta» es otro dato y sigue siendo «hasta».

**Reincorporaciones**

- Id de operación (reintentar no duplica), pasajero, cuenta anterior y motivo.
- Monto vigente y de dónde salió (tramo o manual), pagos anteriores y saldo.
- Cronograma grabado, autor y fecha.
- La cuenta nueva apunta a la reincorporación, igual que hoy apunta a una
  refinanciación (nunca a las dos).

### Cómo se calcula

Ejemplo ficticio: monto vigente $1.000.000, pagos anteriores $300.000, 7 cuotas.

| Cuota | Concepto | Importe | Estado |
|---|---|---|---|
| 1 | Pagos anteriores | $300.000 | Ya acreditada |
| 2 a 8 | Reincorporación 1/7 a 7/7 | $100.000 cada una | Pendiente |

- La cuota «Pagos anteriores» mantiene la regla actual (total = suma de cuotas)
  sin tocar el cálculo de saldos. Con cero pagos no se crea.
- Con esa cuota quedan como máximo 23 cuotas nuevas.
- Se proponen cuotas hasta el mes anterior al viaje, el día 15, corridas al
  lunes si caen en fin de semana; importes en múltiplos de $5 y la diferencia
  al final. Todo editable antes de grabar; la suma tiene que dar el saldo.
- Si los pagos igualan o superan el monto vigente, no se genera: lo resuelve
  Administración.
- Si hay una refinanciación pendiente o autorizada, primero se cierra.
- Si la cuenta cambió entre la simulación y el grabado, se rechaza y se recalcula.
- Después de grabar, la mora arranca limpia sobre las cuotas nuevas:
  reincorporar saltea la rehabilitación.

### Permisos y controles

Decisión del dueño (10/12/2026): **Atención y Administrador** pueden grabar una
reincorporación. Se toma «Atención» como los perfiles de Atención, incluido el
combinado Atención y Turismo. Los demás perfiles, Caja incluida, no graban; el
servidor lo controla.

Como reincorporar saltea la rehabilitación de Caja, quedan dos controles:

- **Motivo obligatorio**, de 3 a 2.000 caracteres.
- **Auditoría**, grabada en la misma operación y sin edición posterior: quién,
  cuándo, motivo, pasajero, estado de mora anterior, monto vigente y su origen
  (tramo o manual), pagos anteriores, saldo y cuotas.

No hay segunda aprobación. La diferencia con la refinanciación, que aplica solo
el Administrador, es intencional.

### Baja ejecutada (segunda etapa)

El caso «dejó de pagar» no tiene baja ejecutada y entra en la primera etapa.
El caso «se bajó con liquidación y vuelve» necesita además:

- Marcar la baja como revertida por la reincorporación, sin borrarla.
- Que saldos, mora, Caja y reportes ignoren las bajas revertidas.
- Permitir una segunda baja más adelante.
- Restar de «pagos anteriores» lo devuelto (y la retención, si el dueño dice).

Toca siete módulos, así que va en un PR aparte, después de las respuestas 3 y 4.

### Pantallas

- **Atención → Contratos y grupos:** vista «Registro» con selector de año (como
  las hojas), solo las columnas de trabajo (el resto en Editar y Precios), búsqueda,
  edición y exportación CSV corta.
- **Ficha del contrato:** contado y tramos, con su historial.
- **Cuenta del pasajero:** «Reincorporar al precio actual» (Atención y
  Administrador) → simulación → editar cuotas → motivo → grabar → chequera
  nueva. Si el pasajero está suspendido por mora, la pantalla avisa que grabar
  saltea la rehabilitación.
- Propongo renombrar el acceso de Caja «Reincorporaciones» a
  «Rehabilitaciones» (la dirección ya dice eso) para que no se confundan.

### Importación del Excel

El PR 3 solo simula (sin `--aplicar`); grabar queda para un paso posterior.

Guardar una copia como `.xlsx` fuera del repo y leerla adaptando el lector del
Padrón a varias hojas (sin dependencias nuevas). Simula por defecto y solo graba con
`--aplicar` y OK del dueño. Informa números repetidos y los meses y fechas que
no entiende, sin inventar datos. El archivo nunca entra al repo.

El registro **no** crea contratos operativos. Los de 2027 y 2028 que van a
cobrar cuotas en el panel necesitan la migración de contratos y cuentas (ya hay
herramientas de históricos); al crearlos se enlazan a su fila.

## Migraciones

Números provisorios: la próxima libre era 0083 y el diseño de opcionales
también necesita. Los confirma quien coordina antes de crear los archivos.

Actualizado el 14/12/2026: la 0084 quedó para los perfiles de puesto (PR 137) y
opcionales por pasajero toma la 0086. La serie por temporada y la reversión de
baja toman número cuando se programen.

| Número | Contenido |
|---|---|
| 0083 | Registro de contratos y precios (tablas nuevas, con RLS) |
| 0085 | Reincorporaciones y origen nuevo de cuenta |

Todas conservan los datos existentes, se prueban en PGlite y se aplican en
Supabase solo con OK.

## Partes en PRs chicos

| PR | Contenido | Zona |
|---|---|---|
| 1 | 0083 y API del registro y de precios, con permisos y auditoría | Servidor |
| 2 | Vista «Registro», edición de precios y CSV | Panel |
| 3 | Importador del Excel con simulación | Servidor |
| 4 | Serie por temporada | Servidor y Configuración |
| 5 | 0085: simulación y grabado de reincorporación (sin baja ejecutada), con permisos, motivo y auditoría | Servidor |
| 6 | Pantalla de reincorporación, chequera y nombre del menú | Panel |
| 7 | Reincorporar tras baja ejecutada | Servidor y panel |

Si la numeración urge, el PR 4 va primero. Antes de empezar hay que anotar la
reserva en [coordinación](../../COORDINACION-EQUIPOS.md): contratos, cuentas y
migraciones son zona de Codex; el panel, de Claude Code.

Pruebas mínimas: cálculo y redondeo del plan, suma exacta, reintento sin
duplicar, cuenta que cambió, permisos (graban Atención y Administrador; el
resto recibe rechazo), rechazo sin motivo, registro de auditoría,
rehabilitación de Caja sin cambios, dos temporadas numerando a la vez e
importación repetida.

Del precio vigente (con el supuesto «desde», en hora de Córdoba): el día
anterior y el mismo día de un cambio de tramo, antes del primer tramo, sin
tramos, después del último, dos tramos con igual fecha y monto, y rechazo de
igual fecha con montos distintos.

## Preguntas para el dueño

Entre paréntesis, lo que haríamos si no hay otra indicación.

1. ¿Quién puede reincorporar? **Respondida (10/12/2026): Atención y
   Administrador**, con motivo y auditoría. El 15/12/2026 el dueño confirmó que
   los perfiles Administración, Caja y Total también graban.
2. ¿Cuándo se rehabilita y cuándo se reincorpora? ¿Hay un plazo o una cantidad
   de cuotas impagas a partir de la cual se pierde el precio? (Lo decide quien
   graba, con motivo.)
3. De lo ya pagado, ¿se descuenta alguna retención o recargo antes de tomarlo
   como «pagos anteriores»? **Respondida (15/12/2026): se toma todo lo pagado,
   sin descontar seña ni retención.**
4. Si por la baja ya se devolvió plata o se retuvo la seña, ¿cómo cuenta eso
   al volver? (Lo devuelto se resta; la retención, a definir.)
5. ¿El «monto vigente» es el tramo de incorporación del día? ¿Cambia según la
   cantidad de cuotas? (Tramo del día, sin cambio por cuotas.)
6. **A confirmar en la oficina.** En los 3 tramos, ¿la fecha es «desde cuándo
   rige»? El dueño cree que sí. ¿El último precio sigue vigente hasta que se
   cargue otro? Cuando no hay precio vigente, ¿puede Atención escribirlo a mano
   al reincorporar? (Desde; sigue vigente; sí, con motivo y auditoría.)
7. Quien se inscribe tarde, ¿paga el tramo del día aunque el plan diga otro
   total? (El panel avisa la diferencia y no cambia nada solo.)
8. ¿El último vencimiento es el mes anterior al viaje? Si el viaje es
   «septiembre u octubre», ¿cuál mes cuenta? (Mes anterior; el primero.)
9. En el Excel, ¿«Precio» y «Fecha» son el precio financiado y el día de la
   venta? ¿Qué relación tiene el contado con ese precio?
10. ¿Quién puede cambiar precios y editar el registro? (Precios: Administrador.
    Registro: Administrador y Atención.)
11. ¿Se importan todos los años desde 2013 o desde alguno en particular?
    (Todos, como consulta.)
12. ¿Cómo se elige el bloque de numeración de cada temporada nueva y qué número
    sigue hoy en 2027 y 2028? (Se carga a mano en Configuración.)
