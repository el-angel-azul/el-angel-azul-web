// Registro maestro de contratos y precios de incorporación por fecha (migración 0083).
// La fecha de cada tramo es «desde»: supuesto a confirmar en la oficina.
const db = require('./db');
const delinquency = require('./student-delinquency');
const {fold} = require('./search-fold');
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const fail = (message, statusCode = 400) => Object.assign(new Error(message), {statusCode});
const PAGE = 50;
const TEXTS = {numero: 40, colegio: 200, destino: 200, mesTexto: 60, localidad: 120, vendedor: 120, observaciones: 2000};
const columnName = field => ({mesTexto: 'mes_texto', contratoId: 'contrato_id'})[field] || field;
const ROW_FIELDS = ['contratoId', 'anio', 'mes', 'escaneado', ...Object.keys(TEXTS)];

function priceInForce(tramos, date) {
  return tramos.filter(tramo => tramo.desde <= date).at(-1) || null;
}

function dateOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value) throw fail('Usá fechas válidas.');
  return value;
}

function centsOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const text = String(value).trim();
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(text)) throw fail('Usá importes positivos con hasta dos decimales.');
  const [whole, fraction = ''] = text.split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (amount <= 0 || amount > 99999999999) throw fail('El importe debe ser mayor a cero y menor a mil millones.');
  return String(amount);
}

function optionalInteger(value, min, max, message) {
  if (value === null || value === undefined || value === '') return null;
  if (!Number.isInteger(value) || value < min || value > max) throw fail(message);
  return value;
}

function validateRow(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || !UUID.test(input.id || '')) {
    throw fail('Recargá el formulario para identificar la fila.');
  }
  const row = {id: input.id.toLowerCase()};
  for (const [field, max] of Object.entries(TEXTS)) {
    const value = input[field] ?? '';
    if (typeof value !== 'string' || value.trim().length > max) throw fail('Revisá los textos del registro: hay uno demasiado largo o inválido.');
    row[field] = value.trim();
  }
  if (input.contratoId && !UUID.test(input.contratoId)) throw fail('Contrato no válido.');
  row.contratoId = input.contratoId ? input.contratoId.toLowerCase() : null;
  row.anio = optionalInteger(input.anio, 2000, 2100, 'El año de viaje va de 2000 a 2100.');
  row.mes = optionalInteger(input.mes, 1, 12, 'El mes de viaje va de 1 a 12.');
  if (typeof input.escaneado !== 'boolean') throw fail('Indicá si el contrato está escaneado.');
  row.escaneado = input.escaneado;
  if (!Number.isInteger(input.revision) || input.revision < 0) throw fail('Volvé a consultar la fila antes de guardar.');
  row.revision = input.revision;
  return row;
}

function validatePrices(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || !Number.isInteger(input.revision) || input.revision < 0) {
    throw fail('Volvé a consultar los precios antes de guardar.');
  }
  const tramos = input.tramos ?? [];
  if (!Array.isArray(tramos) || tramos.length > 3) throw fail('Cargá hasta 3 tramos de incorporación.');
  const clean = tramos.map(tramo => {
    const desde = dateOrNull(tramo?.desde), centavos = centsOrNull(tramo?.monto);
    if (!desde || !centavos) throw fail('Cada tramo necesita la fecha desde la que rige y su monto.');
    return {desde, centavos};
  });
  clean.forEach((tramo, index) => {
    const previous = clean[index - 1];
    if (previous && previous.desde > tramo.desde) throw fail('Ordená los tramos por fecha.');
    if (previous && previous.desde === tramo.desde && previous.centavos !== tramo.centavos) {
      throw fail('Dos tramos con la misma fecha tienen que tener el mismo monto.');
    }
  });
  return {revision: input.revision, precioCentavos: centsOrNull(input.precio), precioFecha: dateOrNull(input.precioFecha),
    contadoCentavos: centsOrNull(input.contado), contadoHasta: dateOrNull(input.contadoHasta), tramos: clean};
}

// Contratos del panel sin fila propia aparecen igual: el registro es la lista completa.
const ROWS = `
  with base as (
    select r.id as registro_id, r.contrato_id from registro_contratos r
    union all
    select null::uuid, c.id from contratos c join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto')
    where not exists (select 1 from registro_contratos r where r.contrato_id=c.id)
  ), filas as (
    select r.id, b.contrato_id as "contratoId",
      case when b.contrato_id is null then r.numero else coalesce(c.codigo_contrato,'') end as numero,
      case when b.contrato_id is null then r.anio else v.anio end::int as anio,
      case when b.contrato_id is null then r.colegio else coalesce(co.nombre,'') end as colegio,
      case when b.contrato_id is null then r.destino else coalesce(v.destino,'') end as destino,
      r.mes::int as mes, coalesce(r.mes_texto,'') as "mesTexto", coalesce(r.localidad,'') as localidad,
      coalesce(nullif(r.vendedor,''), o.vendedor, '') as vendedor, coalesce(r.vendedor,'') as "vendedorCargado",
      coalesce(r.observaciones,'') as observaciones, coalesce(r.escaneado,false) as "escaneadoManual",
      coalesce(r.escaneado,false) or exists (select 1 from documentos d where d.contrato_id=b.contrato_id
        and d.tipo_documento='contrato_firmado' and d.estado='aprobado') as escaneado,
      coalesce(r.revision,0) as revision,
      case when p.registro_id is null then null else jsonb_build_object('revision',p.revision,
        'precioCentavos',p.precio_centavos::text,'precioFecha',p.precio_fecha,
        'contadoCentavos',p.contado_centavos::text,'contadoHasta',p.contado_hasta,'tramos',p.tramos) end as precios
    from base b
    left join registro_contratos r on r.id=b.registro_id
    left join contratos c on c.id=b.contrato_id
    left join viajes v on v.id=c.viaje_id
    left join grupos g on g.id=c.grupo_id
    left join colegios co on co.id=g.colegio_id
    left join lateral (select vendedor from oportunidades_estudiantiles where contrato_id=c.id limit 1) o on true
    left join lateral (select * from registro_precios where registro_id=r.id order by revision desc limit 1) p on true
  )`;

async function list(params, {all = false} = {}) {
  const year = params.get('anio') || '', query = (params.get('q') || '').trim(), offset = params.get('offset') || '0';
  if (!/^(\d{4})?$/.test(year) || query.length > 100 || !/^\d{1,6}$/.test(offset)) throw fail('Revisá los filtros del registro.');
  const pool = db.getPool();
  const {rows} = await pool.query(`${ROWS} select * from filas
    where ($1='' or anio=nullif($1,'')::int)
      and ($2='' or strpos(${fold("concat_ws(' ',numero,colegio,destino,localidad,vendedor)")},${fold('$2')})>0)
    order by anio desc nulls last, numero='', numero, colegio, "contratoId", id
    limit $3 offset $4`, [year, query, all ? 10000 : PAGE + 1, all ? 0 : Number(offset)]);
  const today = delinquency.todayInCordoba();
  for (const row of rows) row.vigente = row.precios ? priceInForce(row.precios.tramos, today) : null;
  if (all) return {rows};
  const {rows: years} = await pool.query(`${ROWS} select distinct anio from filas where anio is not null order by anio desc`);
  return {rows: rows.slice(0, PAGE), siguiente: rows.length > PAGE ? Number(offset) + PAGE : null, anios: years.map(row => row.anio)};
}

async function transaction(work) {
  const client = await db.getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

const audit = (client, id, action, actor, detail) => client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
  values('registro_contrato',$1,$2,$3,$4::jsonb)`, [id, action, actor, JSON.stringify(detail)]);

async function save(input, actor) {
  const data = validateRow(input);
  try {
    return await transaction(async client => {
      const {rows: [current]} = await client.query(`select contrato_id as "contratoId",anio::int,mes::int,escaneado,revision,
        ${Object.keys(TEXTS).map(field => `${columnName(field)} as "${field}"`).join(',')}
        from registro_contratos where id=$1 for update`, [data.id]);
      if (current?.contratoId && data.contratoId !== current.contratoId) throw fail('La fila ya está enlazada a un contrato.', 409);
      if (data.contratoId) {
        const {rows} = await client.query(`select 1 from contratos c join viajes v on v.id=c.viaje_id
          where c.id=$1 and v.categoria in ('estudiantil','mixto')`, [data.contratoId]);
        if (!rows.length) throw fail('No encontramos ese contrato.', 404);
        // Número, colegio, destino y año se leen del contrato: se conserva lo ya guardado.
        for (const field of ['numero', 'colegio', 'destino']) data[field] = current?.[field] ?? '';
        data.anio = current?.anio ?? null;
      } else if (!data.colegio || data.anio === null) {
        throw fail('Completá el colegio y el año de viaje.');
      }
      const changed = ROW_FIELDS.filter(field => !current || current[field] !== data[field]);
      if (current && !changed.length) return {registro: {id: data.id, revision: current.revision}, creada: false};
      if (data.revision !== (current?.revision ?? 0)) throw fail('La fila cambió en otra sesión. Volvé a consultarla antes de guardar.', 409);
      const revision = (current?.revision ?? 0) + 1;
      const columns = [...ROW_FIELDS.map(columnName), 'revision', 'actor'];
      const values = [data.id, ...ROW_FIELDS.map(field => data[field]), revision, actor];
      await client.query(current
        ? `update registro_contratos set ${columns.map((column, index) => `${column}=$${index + 2}`).join(',')} where id=$1`
        : `insert into registro_contratos(id,${columns.join(',')}) values(${values.map((_, index) => '$' + (index + 1)).join(',')})`, values);
      await audit(client, data.id, current ? 'editar' : 'crear', actor, {campos: changed});
      return {registro: {id: data.id, revision}, creada: !current};
    });
  } catch (error) {
    if (error.code === '23505') throw fail('Ese contrato ya tiene una fila en el registro. Volvé a consultarlo.', 409);
    throw error;
  }
}

const PRICE_COLUMNS = `revision,precio_centavos::text as "precioCentavos",precio_fecha::text as "precioFecha",
  contado_centavos::text as "contadoCentavos",contado_hasta::text as "contadoHasta",tramos,actor,created_at as "creadoEn"`;
const priceContent = row => JSON.stringify([row?.precioCentavos ?? null, row?.precioFecha ?? null, row?.contadoCentavos ?? null,
  row?.contadoHasta ?? null, (row?.tramos ?? []).map(tramo => [tramo.desde, tramo.centavos])]);

async function prices(id) {
  if (!UUID.test(id)) throw fail('Fila no válida.');
  const pool = db.getPool();
  if (!(await pool.query('select 1 from registro_contratos where id=$1', [id])).rows.length) throw fail('No encontramos esa fila del registro.', 404);
  const {rows} = await pool.query(`select ${PRICE_COLUMNS} from registro_precios where registro_id=$1 order by revision desc`, [id]);
  const today = delinquency.todayInCordoba();
  return {precios: rows, vigente: rows[0] ? priceInForce(rows[0].tramos, today) : null, hoy: today};
}

async function savePrices(id, input, actor) {
  if (!UUID.test(id)) throw fail('Fila no válida.');
  const data = validatePrices(input);
  return transaction(async client => {
    // El bloqueo de la fila ordena las revisiones de dos personas a la vez.
    if (!(await client.query('select 1 from registro_contratos where id=$1 for update', [id])).rows.length) {
      throw fail('No encontramos esa fila del registro.', 404);
    }
    const {rows: [latest]} = await client.query(`select ${PRICE_COLUMNS} from registro_precios
      where registro_id=$1 order by revision desc limit 1`, [id]);
    const revision = latest?.revision ?? 0;
    if (priceContent(latest) === priceContent(data)) return {revision, creada: false};
    if (data.revision !== revision) throw fail('Los precios cambiaron en otra sesión. Volvé a consultarlos antes de guardar.', 409);
    await client.query(`insert into registro_precios(registro_id,revision,precio_centavos,precio_fecha,contado_centavos,contado_hasta,tramos,actor)
      values($1,$2,$3,$4,$5,$6,$7::jsonb,$8)`, [id, revision + 1, data.precioCentavos, data.precioFecha, data.contadoCentavos,
      data.contadoHasta, JSON.stringify(data.tramos), actor]);
    await audit(client, id, 'precios', actor, {revision: revision + 1});
    return {revision: revision + 1, creada: true};
  });
}

module.exports = {priceInForce, list, save, prices, savePrices};
