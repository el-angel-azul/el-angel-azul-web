# Registro maestro de contratos: plan corto

**Objetivo:** reemplazar el Excel de números de contrato por la vista «Registro»,
con precios por fecha (3 tramos).

**Diseño:** [contratos](../specs/2026-12-10-contratos-design.md), PR 1 a 3. La
serie por temporada y la reincorporación quedan fuera.

**Aprobación:** el dueño aprobó programar esto el 10/12/2026. Todo local: sin
push, sin PR, sin tocar Supabase ni producción.

## Reglas para las tres partes

- Datos ficticios en pruebas y demo; PGlite.
- Sin dependencias nuevas.
- Fechas de los tramos «desde» (**supuesto a confirmar en la oficina**).
- Precios: solo Administrador. Registro: Administrador y Atención (pregunta 10,
  sin responder: es el valor por defecto del diseño).
- Importes en centavos enteros, pesos. «Hoy» en hora de Córdoba.

## PR 1: base y API — rama `fran/contratos-registro-api`

Archivos: `supabase/migrations/0083_registro_contratos.sql`,
`lib/contract-registry.js`, `server.js` (rutas bajo Atención),
`lib/admin-audit.js` (filtro `anio`), `scripts/contract-registry.test.js`.

| Pieza | Contrato |
|---|---|
| `registro_contratos` | Fila del Excel; `contrato_id` único u omitido; sin contrato exige año y colegio |
| `registro_precios` | `(registro_id, revision)`, solo se agrega; `tramos` jsonb de hasta 3 |
| `priceInForce(tramos, fecha)` | Último tramo con `desde <= fecha`, o `null` |
| `GET /api/admin/atencion/registro?anio&q&offset` | `{rows, siguiente, anios}`; incluye contratos sin fila |
| `GET .../registro/exportacion?anio&q` | Todas las filas, auditado |
| `POST .../registro` | Crea o edita una fila; `revision` evita pisarse |
| `GET .../registro/:id/precios` | `{precios, vigente, hoy}` |
| `POST .../registro/:id/precios` | Agrega revisión; reintentar no duplica |

Pruebas: antes, mismo día, después del último, sin tramos y primer tramo no
llegado; igual fecha con igual y con distinto monto; permisos; reintento;
revisión vieja; fila enlazada toma número, colegio y destino del contrato;
auditoría; los precios no se pueden modificar ni borrar.

## PR 2: panel — rama `fran/contratos-registro-panel` (sobre PR 1)

Vista «Registro» en Atención → Contratos y grupos: año, búsqueda, columnas de
trabajo, edición de fila, precios con historial y CSV de ocho columnas
(`assets/js/modules/contract-registry.js` y entrada en la navegación). Verificar
en Chrome y guardar capturas con datos ficticios.

## PR 3: importador, solo simulación — rama `fran/contratos-registro-importador`

`lib/registry-import.js` lee todas las hojas con año de un `.xlsx` (lector del
Padrón). `scripts/importar-registro-contratos.js` carga las filas en una base en
memoria y la descarta: **no tiene `--aplicar` ni lee `DATABASE_URL`**. Por
defecto muestra solo conteos; `--detalle` lista las filas con problemas.

Pruebas con un `.xlsx` ficticio armado en el test: varias hojas, número
repetido, mes en rango, fecha en texto, importe en texto, fila sin colegio.
