# Opcionales contratados por pasajero: diseño

Fecha: 10/12/2026. Actualizado: 26/12/2026. Estado: etapa A en `main` (migración 0086 aplicada); etapa B programada en `fran/opcionales-cobro` (migración 0087, sin aplicar en Supabase). Las respuestas del dueño sobre pagos, moneda y perfiles están en `docs/REGLAS-DE-NEGOCIO.md`. La devolución ante una baja (pregunta 4) sigue pendiente. Donde la sección 7 dice «sin respuesta del dueño», vale lo escrito en las reglas.

## 1. Qué hay que reemplazar

El sistema anterior (STA Client 6.0) tiene la pantalla «Listado de Opcionales Contratados». Lo que se ve en una foto de esa pantalla:

- Columnas: Contrato (individual, con formato `90001-01`), Apellido y nombre, Opcional, Monto.
- Una fila por pasajero y opcional. Un pasajero puede tener varios.
- Opcionales del ejemplo: «Catamarán + bar» y «Seguro de hotel». Cada opcional tiene el mismo monto en todas las filas.
- Todas las filas son del mismo contrato grupal.
- Botones: Refrescar, Imprimir, Excel.
- La ventana se abre sobre la sección «Productos y servicios» de un producto estudiantil.

La foto no muestra cómo se cargan, cómo se cobran, ni si suman al saldo.

## 2. Qué existe hoy

No hay opcionales, extras ni adicionales en el código ni en las migraciones.

| Se reutiliza | Dónde | Para qué |
|---|---|---|
| Pasajero, contrato y número individual | `pasajeros`, `contratos`, `contratos_individuales` | Identificar cada fila del listado |
| Vista de contrato grupal y sus secciones (ej. liberados) | `assets/js/modules/attention.js`, rutas `/api/admin/atencion/contratos/:id/...` | Poner la sección «Opcionales» |
| Excel con hoja de filtros y fecha de corte | `assets/js/modules/report-export.js` | Exportar |
| Impresión desde el navegador | `window.print()` y `@media print` en `assets/css/attention.css` | Imprimir |
| Libro de cobros, Caja, recibo y anulación | `lib/payments-ledger.js`, `lib/cash-register.js`, `lib/payment-receipt.js` | Cobrar (etapa B) |
| Auditoría | `eventos_administrativos` | Quién cargó y quién anuló |

No sirven tal como están:

- **Cuenta y cuotas.** La cuenta confirmada es inmutable, las cuotas suman exactamente el precio y admiten hasta 18 (migración 0009). No se le puede agregar un renglón.
- **Concepto del cobro.** Es texto libre. No permite listar ni controlar qué se contrató.

## 3. Cuidado desde hoy: cobrar un opcional distorsiona el saldo del viaje

El saldo del pasajero se calcula como precio de la cuenta menos **todos** sus cobros confirmados en la misma moneda, estén imputados o no (`lib/student-accounts.js`, `summaryWithClient`). Si hoy Caja registra «Catamarán» como cobro de un pasajero:

- baja el saldo del viaje, aunque ese dinero no paga el viaje;
- puede aparecer como saldo a favor;
- entra en refinanciaciones, bajas y liberados como dinero cobrado del viaje.

Hasta que exista la etapa B, no conviene cobrar opcionales como cobro de pasajero en este sistema.

## 4. Enfoques

| Enfoque | Cómo funciona | A favor | En contra |
|---|---|---|---|
| **A. Solo registro y listado** | Se anota qué contrató cada pasajero y por cuánto. No toca dinero | Chico, sin reglas inventadas, reemplaza la pantalla vieja | No dice quién pagó. El cobro queda fuera |
| **B. Cargo aparte con saldo propio** | El opcional es una deuda separada del viaje. El cobro queda atado a ese opcional | No altera cuotas, mora ni saldo del viaje. Reutiliza Caja y recibos | Las sumas de cobros del viaje deben excluir los cobros de opcionales. Dos saldos por pasajero |
| ~~C. Cuota extra o nueva revisión de la cuenta~~ (descartado) | Cada alta o baja genera una nueva revisión de la cuenta | Un solo saldo | Pesado: cada cambio rehace el cronograma, choca con el tope de 18 cuotas y con refinanciación. Un opcional impago podría suspender el viaje |
| ~~D. Cargo que integra el saldo total~~ (descartado) | Saldo = cuotas + opcionales − cobros | Un solo saldo y un solo cobro | Hay que repartir cada cobro entre cuotas y opcionales: tabla de imputaciones nueva y cambios en el disparador que controla las actuales |

## 5. Decisión

**A primero y después B.**

- La etapa A no depende de ninguna respuesta de dinero y ya iguala lo que se ve del sistema viejo (listar, imprimir, Excel).
- La etapa B queda confirmada con el enfoque B (cargo aparte con saldo propio). El dueño decidió que los opcionales se cobran aparte de las cuotas del viaje.
- C y D quedan descartados: los dos mezclan el opcional con la cuenta del viaje.

## 6. Diseño de la etapa A: registro y listado

### Modelo

```
opcionales_contrato                       -- catálogo por contrato
  id uuid pk
  contrato_id uuid not null -> contratos
  nombre text not null                    -- 1 a 120 caracteres
  precio_centavos bigint not null         -- > 0
  moneda text not null default 'ARS'
  activo boolean not null default true
  actor_username, created_at, updated_at
  índice único (contrato_id, lower(nombre)) donde activo

opcionales_pasajero                       -- lo contratado
  id uuid pk                              -- lo genera el cliente: reintentar no duplica
  opcional_id uuid not null -> opcionales_contrato
  pasajero_id uuid not null -> pasajeros
  nombre text not null                    -- copia al contratar
  precio_centavos bigint not null         -- copia al contratar
  moneda text not null
  actor_username, created_at
  anulado_en, anulado_por, motivo_anulacion
  índice único (pasajero_id, opcional_id) donde anulado_en is null
```

Reglas de datos:

- El opcional tiene que ser del contrato del pasajero (disparador).
- Nombre y precio quedan copiados: cambiar el catálogo no cambia lo ya contratado.
- No se borra ni se edita lo contratado. Se anula con motivo y se carga de nuevo.
- RLS activo, como el resto de las tablas.
- Una cantidad mayor a uno por pasajero no se contempla (ver preguntas).

Catálogo **por contrato** porque el listado viejo y los precios se leen por contrato. Si el dueño quiere definirlos una vez por producto, se agrega una copia desde el producto.

No exige cuenta confirmada: alcanza con que el pasajero tenga contrato.

### Servidor

`lib/contract-extras.js` (nuevo), bajo `/api/admin/atencion/contratos/:id/opcionales`: leer catálogo y listado, alta y desactivación en el catálogo, contratar y anular. Cada escritura queda en `eventos_administrativos`.

Permisos (actualizados con los perfiles de puesto, 17/12/2026): Atención lee y exporta. Total, Caja y Administración cargan el catálogo con sus precios y contratan o anulan (decisión del dueño, 17/12/2026). Administración no ve sumas de plata. Ningún perfil registra cobros: eso llega con la etapa B. El rol agencia no elimina ni entra.

### Pantalla

Sección «Opcionales» dentro del contrato grupal, y un acceso en el menú junto a «Liberados»:

- Catálogo del contrato (nombre y precio).
- «Agregar a un pasajero».
- Listado: Contrato individual, Apellido y nombre, Opcional, Monto. Total por opcional y total general.
- Imprimir y Excel con las mismas columnas.
- Los pasajeros dados de baja se muestran marcados y no suman al total vigente.
- La pantalla aclara que el listado no registra cobros.

## 7. Diseño de la etapa B: cobro aparte (confirmado)

### Impacto en la cuenta del pasajero

- `pagos_manuales` suma la columna `opcional_pasajero_id` (nula en todos los cobros actuales). Un cobro paga como máximo un opcional.
- Saldo de un opcional = precio − cobros confirmados con ese vínculo. Anular el cobro lo revierte solo.
- El saldo del viaje, las cuotas y la mora no cambian.
- Un cobro de opcional no se puede imputar a cuotas (lo controla la base).
- Pagar cuota y opcional juntos genera dos cobros y dos recibos.

Para que ninguna suma del viaje incluya opcionales, se crea una vista `pagos_viaje` (cobros sin opcional, con `security_invoker`) y la usan los consumidores que hoy suman por pasajero:

- `lib/student-accounts.js`: resumen, listado, saldos por contrato y cartera.
- `lib/attention.js`: filtro «imputación» y datos del pasajero.
- `lib/student-benefits.js`: elegibilidad de liberados.
- `lib/student-refinancing.js`: crédito que se arrastra.
- `lib/student-dashboard.js`: a revisar si el tablero muestra lo cobrado del viaje o todo el ingreso.
- Las bajas usan el resumen de cuenta, así que quedan cubiertas.

La lista sale de una búsqueda de `pagos_manuales`. La implementación tiene que repetirla y agregar un caso de prueba por cada consumidor.

### Impacto en Caja

- Caja elige pasajero, después «Opcional» y cuál. El concepto se completa solo.
- Mismo turno, mismos medios, mismo arqueo, siempre en pesos. El dinero entra a la Caja única.
- El comprobante y Mi viaje muestran el cobro con el nombre del opcional.
- El reintento con el mismo identificador compara también el opcional.
- Un opcional con cobros confirmados no se anula: primero se anulan los cobros o se registra la devolución que defina el dueño.

Sin respuesta del dueño no se define: pagos parciales, devoluciones, vencimientos, recargos, otras monedas ni efecto en la habilitación para viajar. La fórmula de saldo admite varios cobros por opcional, pero eso no habilita pagos parciales: la regla sale de la pregunta 2.

B1 (vista y consumidores) no depende de esas respuestas. B2 (cobro) necesita antes las preguntas 2, 4 y 5.

## 8. Migraciones

| Etapa | Contenido | Número |
|---|---|---|
| A | `opcionales_contrato`, `opcionales_pasajero`, disparadores y RLS | El primero libre después de las de Contratos |
| B | Columna en `pagos_manuales`, vista `pagos_viaje`, ajuste de la validación de imputaciones | El siguiente libre al momento de escribirla |

La última usada en `main` es la 0082. El diseño de Contratos corre en paralelo y probablemente use varias desde la 0083: **no se reserva número acá**. Se reserva en `docs/COORDINACION-EQUIPOS.md` antes de escribir cada migración. Si Contratos cambia `contratos` o el vínculo del pasajero, la etapa A se revisa antes de empezar.

## 9. Partes en PRs chicos

1. **Servidor A:** migración, `lib/contract-extras.js`, rutas y pruebas con PGlite y datos ficticios (pertenencia al contrato, precio copiado, duplicado, reintento, anulación, permisos).
2. **Panel A:** sección, menú, impresión, Excel y recorrido en Chrome a 320, 390 y 1440 px.
3. **Carga inicial desde Excel o STA** (solo si el dueño la pide): importación con vista previa.
4. **Servidor B1:** vista `pagos_viaje` y cambio de consumidores, sin cambiar ningún resultado actual.
5. **Servidor B2:** cobro de opcional, anulación y arqueo.
6. **Panel B:** Caja, comprobante, Mi viaje y columnas «Pagado» y «Saldo» en el listado.

La migración de cada PR se aplica en Supabase antes de mergear, con OK propio del dueño. Esto toca archivos asignados a Codex en la coordinación (cuentas, cobros, Caja, `server.js`, migraciones): anotarlo en el tablero y avisar antes.

## 10. Preguntas para el dueño

De dinero:

1. ~~¿Cómo se cobran los opcionales: aparte, sumados a las cuotas del viaje o sumados al saldo total?~~ **Respondida:** se cobran aparte de las cuotas del viaje.
2. ¿Hay fecha límite para pagarlos? ¿Se pueden pagar en cuotas o de a partes?
3. Si un pasajero no paga un opcional, ¿puede viajar igual?
4. Si el pasajero se da de baja o se arrepiente, ¿se devuelve lo pagado del opcional, todo o una parte?
5. ~~¿Algún opcional se cobra en dólares u otra moneda?~~ **Respondida (26/12/2026):** no, siempre en pesos argentinos.
6. ¿Dónde se cobran hoy y adónde va esa plata (Caja de la agencia o proveedor)?

De funcionamiento (la etapa A usa el supuesto indicado):

7. ¿Los opcionales y precios se definen por contrato o por producto o destino? Supuesto: por contrato.
8. ¿Quién puede cargarlos y anularlos: solo Administrador o también Atención? Supuesto: solo Administrador.
9. ¿Un pasajero puede llevar dos unidades del mismo opcional? Supuesto: no.
10. ¿El precio puede variar de un pasajero a otro (descuento o liberado)? Supuesto: no.
11. ¿Hay que pasar los opcionales ya contratados en el sistema viejo? Si es así, ¿ese listado se puede exportar a Excel?
12. ¿La familia debe ver sus opcionales en Mi viaje o elegirlos en la ficha de adhesión? Supuesto: no en esta etapa.
