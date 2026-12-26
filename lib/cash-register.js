const db = require('./db');
const {version} = require('./admin-write');
const {fold} = require('./search-fold');
const {todayInCordoba} = require('./student-delinquency');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail = (message, statusCode = 400) => Object.assign(new Error(message), {statusCode});

function id(value) {
  if (typeof value !== 'string' || !UUID.test(value)) throw fail('Identificador de Caja inválido.');
  return value;
}

function currency(value) {
  if (typeof value !== 'string' || !/^[A-Z]{3}$/.test(value)) throw fail('Ingresá un código de moneda de tres letras.');
  return value;
}

function cents(value) {
  if (typeof value !== 'string' || !/^\d{1,9}(?:\.\d{1,2})?$/.test(value)) {
    throw fail('Ingresá un importe sin separador de miles y con hasta dos decimales.');
  }
  const [whole, decimal = ''] = value.split('.');
  return String(BigInt(whole) * 100n + BigInt(decimal.padEnd(2, '0')));
}

function counts(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw fail('Ingresá el efectivo por moneda.');
  const entries = Object.entries(values).sort(([a], [b]) => a.localeCompare(b));
  if (!entries.length || entries.length > 20) throw fail('Indicá entre una y veinte monedas.');
  return Object.fromEntries(entries.map(([code, value]) => [currency(code), cents(value)]));
}

async function transaction(run, readOnly = false) {
  const client = await db.getPool().connect();
  try {
    await client.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function audit(client, sessionId, action, actor, details = {}) {
  await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
    values ('caja',$1,$2,$3,$4::jsonb)`, [sessionId, action, actor, JSON.stringify(details)]);
}

async function lockOpen(client, sessionId) {
  const row = (await client.query('select * from caja_sesiones where id=$1 for update', [id(sessionId)])).rows[0];
  if (!row || row.cerrada_en) throw fail('La caja ya no está abierta. Actualizá la pantalla.',409);
  return row;
}

async function totals(client, session) {
  const {rows:income}=await client.query(`with movimientos as (
    select coalesce(moneda_recibida,moneda) as moneda,medio,
      case when pasajero_id is null then 'turismo' else 'estudiantil' end as unidad,
      coalesce(recibido_centavos,monto_centavos) as centavos
    from pagos_manuales where caja_sesion_id=$1 and estado='confirmado'
  )
  select moneda,medio,unidad,sum(centavos)::text as centavos
  from movimientos group by grouping sets ((moneda,medio),(moneda,medio,unidad))
  order by moneda,medio,unidad`,[session.id]);
  const payments=[];
  const ingresosPorUnidad=[];
  for (const {unidad,...row} of income) {
    if (unidad) ingresosPorUnidad.push({...row,unidad});
    else payments.push(row);
  }
  const expenses = (await client.query(`select id,moneda,monto_centavos::text,tipo,concepto,referencia,actor,creado_en
    from caja_egresos where sesion_id=$1 order by creado_en desc,id`, [session.id])).rows;
  const refunds = (await client.query(`select solicitud_id,'ARS' as moneda,monto_centavos::text,
    medio,referencia,actor,creado_en from caja_devoluciones where sesion_id=$1 order by creado_en desc,solicitud_id`,[session.id])).rows;
  const expected = new Map(Object.entries(session.inicial).map(([code, amount]) => [code, BigInt(amount)]));
  for (const payment of payments) {
    if (payment.medio === 'efectivo') expected.set(payment.moneda, (expected.get(payment.moneda) || 0n) + BigInt(payment.centavos));
  }
  for (const expense of expenses) {
    expected.set(expense.moneda, (expected.get(expense.moneda) || 0n) - BigInt(expense.monto_centavos));
  }
  for (const refund of refunds) {
    if (refund.medio === 'efectivo') expected.set('ARS', (expected.get('ARS') || 0n) - BigInt(refund.monto_centavos));
  }
  // Dentro de los ingresos, lo que fue recargo de cuotas (siempre en pesos o su equivalente).
  const recargos=(await client.query(`select pm.medio,sum(r.monto_centavos)::text as centavos
    from recargos_cobrados r join pagos_manuales pm on pm.id=r.pago_id
    where pm.caja_sesion_id=$1 and pm.estado='confirmado' group by pm.medio order by pm.medio`,[session.id])).rows;
  return {ingresos:payments, ingresosPorUnidad, recargos, egresos:expenses, devoluciones:refunds, esperado:Object.fromEntries(Array.from(expected, ([key, value]) => [key, String(value)]))};
}

function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !value.startsWith('0000') && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0,10) === value;
}

function dateRange(params) {
  const from=params.get('desde')||null;
  const until=params.get('hasta')||null;
  if ((from&&!validDate(from))||(until&&!validDate(until))||(from&&until&&from>until)) {
    throw fail('Ingresá un rango de fechas válido.');
  }
  return {from,until};
}

const hasClosingDifference = `exists (
      select 1 from jsonb_each_text(case when jsonb_typeof(arqueo->'diferencia')='object'
        then arqueo->'diferencia' else '{}'::jsonb end) as valor
      where valor.value ~ '^-?[0-9]+$' and valor.value !~ '^-?0+$'
    )`;

// Un cierre por error se reabre el mismo día (hora argentina) y solo si no hubo otro turno después.
const REOPENABLE = `s.cerrada_en is not null
  and (s.cerrada_en at time zone 'America/Argentina/Cordoba')::date=(now() at time zone 'America/Argentina/Cordoba')::date
  and not exists (select 1 from caja_sesiones o where o.id<>s.id and (o.cerrada_en is null or o.abierta_en>s.abierta_en))`;
const REOPENINGS = `(select coalesce(jsonb_agg(jsonb_build_object('cerrada_en',r.cerrada_en,'cerrada_por',r.cerrada_por,
  'arqueo',r.arqueo,'motivo',r.motivo,'actor',r.actor,'creada_en',r.creada_en) order by r.creada_en desc),'[]'::jsonb)
  from caja_reaperturas r where r.sesion_id=s.id)`;
// Lo corregido antes de una reapertura ya está dentro del arqueo que se cerró después.
const AFTER_CLOSING = `not exists (select 1 from caja_reaperturas r where r.sesion_id=pm.caja_sesion_id and r.creada_en>=c.creada_en)`;

async function closedSessions(params) {
  const {from,until}=dateRange(params);
  const page=params.get('pagina')??'1';
  if (!/^[1-9]\d{0,5}$/.test(page)) throw fail('Página de cierres inválida.');
  const pageSize = 20;
  const difference=params.get('diferencia')||'';
  if (difference && difference!=='1') throw fail('Filtro de diferencia inválido.');
  const filters=[from,until,difference==='1'];
  const range = `cerrada_en is not null
    and ($1::date is null or cerrada_en >= ($1::date::timestamp at time zone 'America/Argentina/Cordoba'))
    and ($2::date is null or cerrada_en < (($2::date+1)::timestamp at time zone 'America/Argentina/Cordoba'))
    and (not $3::boolean or ${hasClosingDifference})`;
  return transaction(async client => {
    const rows = (await client.query(`select id,abierta_en,abierta_por,cerrada_en,cerrada_por,inicial,arqueo,${REOPENINGS} as reaperturas
      from caja_sesiones s where ${range}
      order by cerrada_en desc,id desc limit $4 offset $5`,[...filters,pageSize+1,(Number(page)-1)*pageSize])).rows;
    const resumen = (await client.query(`with cierres as (
        select arqueo from caja_sesiones where ${range}
      ), movimientos as (
        select item->>'moneda' as moneda,item->>'medio' as medio,'ingresos' as tipo,(item->>'centavos')::bigint as monto
        from cierres cross join lateral jsonb_array_elements(
          case when jsonb_typeof(arqueo->'ingresos')='array' then arqueo->'ingresos' end) item
        union all
        select item->>'moneda','efectivo',case when item->>'tipo'='retiro' then 'retiros' else 'egresos' end,
          (item->>'monto_centavos')::bigint
        from cierres cross join lateral jsonb_array_elements(
          case when jsonb_typeof(arqueo->'egresos')='array' then arqueo->'egresos' end) item
        union all
        select item->>'moneda',item->>'medio','devoluciones',(item->>'monto_centavos')::bigint
        from cierres cross join lateral jsonb_array_elements(
          case when jsonb_typeof(arqueo->'devoluciones')='array' then arqueo->'devoluciones' end) item
      )
      select moneda,medio,coalesce(sum(monto) filter (where tipo='ingresos'),0)::text as ingresos,
        coalesce(sum(monto) filter (where tipo in ('egresos','retiros')),0)::text as egresos,
        coalesce(sum(monto) filter (where tipo='retiros'),0)::text as retiros,
        coalesce(sum(monto) filter (where tipo='devoluciones'),0)::text as devoluciones
      from movimientos group by moneda,medio order by moneda,medio`,filters)).rows;
    const ingresosPorUnidad = (await client.query(`with cierres as (
        select arqueo from caja_sesiones where ${range}
      )
      select coalesce(item->>'unidad','sin_desglose') as unidad, item->>'moneda' as moneda,
        item->>'medio' as medio, sum((item->>'centavos')::bigint)::text as centavos
      from cierres cross join lateral jsonb_array_elements(
        case when jsonb_typeof(arqueo->'ingresosPorUnidad')='array'
          and arqueo->'ingresosPorUnidad'<>'[]'::jsonb then arqueo->'ingresosPorUnidad'
          when jsonb_typeof(arqueo->'ingresos')='array' then arqueo->'ingresos' end
      ) item group by 1,2,3 order by 1,2,3`,filters)).rows;
    const arqueos = (await client.query(`select diff.key as moneda,
        count(*)::int as cierres,
        coalesce(sum(diff.value::bigint) filter(where diff.value::bigint>0),0)::text as sobrante,
        coalesce(-sum(diff.value::bigint) filter(where diff.value::bigint<0),0)::text as faltante
      from caja_sesiones cross join lateral jsonb_each_text(
        case when jsonb_typeof(arqueo->'diferencia')='object' then arqueo->'diferencia' end) diff
      where ${range} and diff.value ~ '^-?[0-9]+$' group by diff.key order by diff.key`,filters)).rows;
    const correcciones = (await client.query(`with cierres as (
        select id from caja_sesiones where ${range}
      )
      select coalesce(pm.moneda_recibida,pm.moneda) as moneda,pm.medio,count(*)::int as cantidad,
        sum(coalesce(pm.recibido_centavos,pm.monto_centavos))::text as centavos
      from cierres join pagos_manuales pm on pm.caja_sesion_id=cierres.id
      join correcciones_caja c on c.pago_id=pm.id
      where ${AFTER_CLOSING}
      group by 1,2 order by 1,2`,filters)).rows;
    const {rows:[{incompletos}]}=await client.query(`select count(*)::int as incompletos
      from caja_sesiones where ${range} and (
        jsonb_typeof(arqueo->'ingresos') is distinct from 'array'
        or jsonb_typeof(arqueo->'egresos') is distinct from 'array'
        or jsonb_typeof(arqueo->'devoluciones') is distinct from 'array'
        or jsonb_typeof(arqueo->'esperado') is distinct from 'object'
        or jsonb_typeof(arqueo->'contado') is distinct from 'object'
        or jsonb_typeof(arqueo->'diferencia') is distinct from 'object'
        or exists (
          select 1 from (values (inicial),(arqueo->'esperado'),(arqueo->'contado'),(arqueo->'diferencia')) as campos(datos)
          cross join lateral jsonb_object_keys(
            case when jsonb_typeof(campos.datos)='object' then campos.datos end
          ) as monedas(moneda)
          where (arqueo->'esperado'->>monedas.moneda ~ '^-?[0-9]+$') is not true
             or (arqueo->'contado'->>monedas.moneda ~ '^[0-9]+$') is not true
             or (arqueo->'diferencia'->>monedas.moneda ~ '^-?[0-9]+$') is not true
        )
      )`,filters);
    return {cierres:rows.slice(0,pageSize),pagina:Number(page),haySiguiente:rows.length>pageSize,resumen,ingresosPorUnidad,arqueos,correcciones,incompletos};
  },true);
}

async function status() {
  return transaction(async client => {
    const current = (await client.query(`select s.*,${REOPENINGS} as reaperturas from caja_sesiones s where cerrada_en is null`)).rows[0];
    const reopenable = (await client.query(`select s.id,s.cerrada_en,s.cerrada_por from caja_sesiones s where ${REOPENABLE}`)).rows[0];
    const history = (await client.query(`select s.*,${REOPENINGS} as reaperturas from caja_sesiones s where cerrada_en is not null order by cerrada_en desc,id desc limit 30`)).rows;
    const corrections = (await client.query(`
      select c.pago_id,c.actor,c.motivo,c.creada_en,cs.cerrada_en,
        case when pm.pasajero_id is null then 'turismo' else 'estudiantil' end as unidad,
        coalesce(pm.moneda_recibida,pm.moneda) as moneda,
        coalesce(pm.recibido_centavos,pm.monto_centavos)::text as monto_centavos,
        pm.concepto,pm.paquete_turismo
      from correcciones_caja c join pagos_manuales pm on pm.id=c.pago_id
      join caja_sesiones cs on cs.id=pm.caja_sesion_id
      where ${AFTER_CLOSING}
      order by c.creada_en desc,c.pago_id limit 30`)).rows;
    const currentTotals=current ? await totals(client,current) : null;
    return {actual:current ? {...current,...currentTotals,revision_arqueo:version(currentTotals.esperado)} : null,
      reabrible:reopenable||null,historial:history,correcciones:corrections};
  }, true);
}

async function open(input, actor) {
  const sessionId = id(input?.id);
  const initial = counts(input.inicial);
  return transaction(async client => {
    // Un solo turno por día en hora de Córdoba (regla de Administración del 09/12/2026).
    // El lock serializa aperturas concurrentes; el reintento de la misma apertura sigue idempotente.
    await client.query("select pg_advisory_xact_lock(hashtext('caja_apertura'))");
    const sameDay = (await client.query(`select 1 from caja_sesiones where id<>$1
      and (abierta_en at time zone 'America/Argentina/Cordoba')::date=(now() at time zone 'America/Argentina/Cordoba')::date
      and not exists (select 1 from caja_sesiones where id=$1)
      limit 1`, [sessionId])).rows[0];
    if (sameDay) throw fail('Ya se abrió la caja hoy: hay un solo turno por día.',409);
    const inserted = (await client.query(`insert into caja_sesiones(id,abierta_por,inicial)
      values($1,$2,$3::jsonb) on conflict do nothing returning *`, [sessionId, actor, JSON.stringify(initial)])).rows[0];
    if (!inserted) {
      const existing = (await client.query('select * from caja_sesiones where id=$1', [sessionId])).rows[0];
      if (existing && existing.abierta_por === actor &&
          Object.keys(initial).length === Object.keys(existing.inicial).length &&
          Object.entries(initial).every(([key, value]) => existing.inicial[key] === value)) return existing;
      throw fail('Ya hay una caja abierta o esta solicitud se usó antes.',409);
    }
    await audit(client, sessionId, 'abrir', actor);
    return inserted;
  });
}

async function expense(input, actor) {
  const expenseId = id(input?.id);
  const sessionId = id(input.sesionId);
  const code = currency(input.moneda);
  const amount = cents(input.monto);
  const type = input.tipo ?? 'gasto';
  if (!['gasto', 'retiro'].includes(type)) throw fail('Elegí gasto o retiro de efectivo.');
  const concept = typeof input.concepto === 'string' ? input.concepto.trim() : '';
  if (input.referencia != null && typeof input.referencia !== 'string') throw fail('Ingresá una referencia válida.');
  const reference = (input.referencia || '').trim();
  if (reference.length > 120) throw fail('La referencia admite hasta 120 caracteres.');
  if (amount === '0' || concept.length < 3 || concept.length > 200) throw fail('Ingresá un importe positivo y un concepto de 3 a 200 caracteres.');
  return transaction(async client => {
    const session = (await client.query('select * from caja_sesiones where id=$1 for update', [sessionId])).rows[0];
    const prior = (await client.query('select *, monto_centavos::text from caja_egresos where id=$1', [expenseId])).rows[0];
    if (prior) {
      if (prior.sesion_id === sessionId && prior.moneda === code && prior.tipo === type && prior.monto_centavos === amount && prior.concepto === concept && prior.referencia === reference && prior.actor === actor) return prior;
      throw fail('La solicitud ya corresponde a otro egreso.',409);
    }
    if (!session || session.cerrada_en) throw fail('La caja ya no está abierta. Actualizá la pantalla.',409);
    const {esperado} = await totals(client, session);
    if (BigInt(esperado[code] || 0) < BigInt(amount)) throw fail('El egreso supera el efectivo esperado en esa moneda.',409);
    const row = (await client.query(`insert into caja_egresos(id,sesion_id,moneda,monto_centavos,concepto,referencia,actor,tipo)
      values($1,$2,$3,$4,$5,$6,$7,$8) returning *, monto_centavos::text`, [expenseId, sessionId, code, amount, concept, reference, actor, type])).rows[0];
    await audit(client, sessionId, 'egreso', actor, {egreso_id:expenseId,tipo:type});
    return row;
  });
}

async function pendingRefunds() {
  return (await db.getPool().query(`select b.solicitud_id,b.devolucion_pendiente_centavos::text as monto_centavos,
    concat_ws(' ',person.apellido,person.nombre) as pasajero,v.titulo as viaje
    from bajas_ejecutadas b join pasajeros p on p.id=b.pasajero_id
    join personas person on person.id=p.persona_id join viajes v on v.id=p.viaje_id
    where b.devolucion_pendiente_centavos>0 and not exists
      (select 1 from caja_devoluciones d where d.solicitud_id=b.solicitud_id)
    order by b.ejecutada_en,b.solicitud_id`)).rows;
}

async function refund(input, actor) {
  const requestId = id(input?.solicitudId);
  const sessionId = id(input.sesionId);
  const method = input.medio;
  const amount = cents(input.monto);
  const reference = typeof input.referencia === 'string' ? input.referencia.trim().replace(/\s+/g,' ') : '';
  if (input.entregaConfirmada !== true || !['efectivo','transferencia'].includes(method) ||
      reference.length < 3 || reference.length > 120) throw fail('Confirmá la devolución realizada, su medio y referencia.');
  return transaction(async client => {
    const approved = (await client.query(`select devolucion_pendiente_centavos::text as monto from bajas_ejecutadas
      where solicitud_id=$1 for update`,[requestId])).rows[0];
    if (!approved || approved.monto === '0') throw fail('La baja no tiene una devolución autorizada.',404);
    if (approved.monto !== amount) throw fail('El importe debe coincidir con la devolución autorizada.',409);
    const prior = (await client.query(`select *,monto_centavos::text from caja_devoluciones where solicitud_id=$1`,[requestId])).rows[0];
    if (prior) {
      if (prior.sesion_id === sessionId && prior.medio === method && prior.referencia === reference && prior.actor === actor) return prior;
      throw fail('La devolución ya fue registrada.',409);
    }
    const session = await lockOpen(client, sessionId);
    if (method === 'efectivo') {
      const {esperado} = await totals(client, session);
      if (BigInt(esperado.ARS || 0) < BigInt(amount)) throw fail('La devolución supera el efectivo esperado en pesos.',409);
    }
    const row = (await client.query(`insert into caja_devoluciones(solicitud_id,sesion_id,monto_centavos,medio,referencia,actor)
      values($1,$2,$3,$4,$5,$6) on conflict do nothing returning *,monto_centavos::text`,
      [requestId,sessionId,amount,method,reference,actor])).rows[0];
    if (!row) throw fail('La referencia bancaria ya corresponde a otra devolución.',409);
    await audit(client, sessionId, 'registrar_devolucion', actor, {solicitud_id:requestId});
    return row;
  });
}

async function close(input, actor) {
  const sessionId = id(input?.sesionId);
  const counted = counts(input.contado);
  if (input.observacion!=null&&(typeof input.observacion!=='string'||input.observacion.length>500)) {
    throw fail('Ingresá una observación de hasta 500 caracteres.');
  }
  const note=input.observacion?.trim()||'';

  return transaction(async client => {
    const session = (await client.query('select * from caja_sesiones where id=$1 for update', [sessionId])).rows[0];
    if (!session) throw fail('No encontramos la caja.',404);
    if (session.cerrada_en) {
      const old = session.arqueo?.contado;
      if (old && session.cerrada_por === actor && (session.arqueo.observacion||'')===note && Object.keys(old).length === Object.keys(counted).length &&
          Object.entries(counted).every(([code, amount]) => old[code] === amount)) return session;
      throw fail('La caja ya fue cerrada. Consultá su arqueo.',409);
    }
    const {ingresos, ingresosPorUnidad, recargos, egresos, devoluciones, esperado} = await totals(client, session);
    if (input.revisionArqueo!==undefined&&input.revisionArqueo!==version(esperado)) {
      throw fail('El efectivo esperado cambió. Revisá el conteo antes de confirmar el cierre.',409);
    }
    if (Object.keys(esperado).some(code => !Object.hasOwn(counted, code))) throw fail('Contá el efectivo en todas las monedas de la caja.');
    for (const code of Object.keys(counted)) esperado[code] ??= '0';
    const diff = Object.fromEntries(Object.entries(counted).map(([code, amount]) => [code, String(BigInt(amount) - BigInt(esperado[code]))]));
    const result = (await client.query(`update caja_sesiones set cerrada_en=now(),cerrada_por=$2,arqueo=$3::jsonb
      where id=$1 returning *`, [sessionId, actor, JSON.stringify({contado:counted, esperado, diferencia:diff, ingresos, ingresosPorUnidad, recargos, egresos, devoluciones,...(note?{observacion:note}:{})})])).rows[0];
    await audit(client, sessionId, 'cerrar', actor);
    return result;
  });
}

async function reopen(input, actor) {
  const sessionId = id(input?.sesionId);
  const reason = typeof input.motivo === 'string' ? input.motivo.trim() : '';
  if (reason.length < 3 || reason.length > 500) throw fail('Escribí el motivo de la reapertura (entre 3 y 500 caracteres).');
  return transaction(async client => {
    // El mismo lock que abrir: no puede quedar un turno nuevo y otro reabierto a la vez.
    await client.query("select pg_advisory_xact_lock(hashtext('caja_apertura'))");
    const session = (await client.query('select * from caja_sesiones where id=$1 for update', [sessionId])).rows[0];
    if (!session) throw fail('No encontramos la caja.',404);
    if (!session.cerrada_en) throw fail('La caja ya está abierta. Actualizá la pantalla.',409);
    const saved = await client.query(`insert into caja_reaperturas(sesion_id,cerrada_en,cerrada_por,arqueo,motivo,actor,creada_en)
      select s.id,s.cerrada_en,s.cerrada_por,s.arqueo,$2,$3,clock_timestamp() from caja_sesiones s where s.id=$1 and ${REOPENABLE} returning id`, [sessionId, reason, actor]);
    if (!saved.rows.length) throw fail('Solo se puede reabrir el último turno, el mismo día en que se cerró.',409);
    const row = (await client.query(`update caja_sesiones set cerrada_en=null,cerrada_por=null,arqueo=null
      where id=$1 returning *`, [sessionId])).rows[0];
    await audit(client, sessionId, 'reabrir', actor, {motivo:reason,cerrada_por:session.cerrada_por,cerrada_en:session.cerrada_en});
    return row;
  });
}

async function transfers(params = new URLSearchParams()) {
  const search=(params.get('q')||'').trim();
  const summaryOnly=params.get('resumen')==='1';
  const unit=params.get('unidad')||'',status=params.get('estado')||'';
  if(!['','pendiente','conciliada','anulada'].includes(status)) throw fail('Elegí un estado de transferencia válido.');
  const offset=Number(params.get('offset')||0),limit=100;
  if(!Number.isSafeInteger(offset)||offset<0||offset>100000) throw fail('La página no es válida.');
  if (!['','estudiantil','turismo'].includes(unit)) throw fail('Elegí una unidad de negocio válida.');
  const {from,until}=dateRange(params);
  const contract=params.get('contrato')||null;
  if(contract&&!UUID.test(contract)) throw fail('Contrato no válido.');
  const {from:receivedFrom,until:receivedUntil}=dateRange(new URLSearchParams({
    desde:params.get('cobradoDesde')||'',hasta:params.get('cobradoHasta')||''
  }));
  const digits=/^[0-9. -]+$/.test(search)?search.replace(/[^0-9]/g,''):'';
  if (search.length>120) throw fail('La búsqueda admite hasta 120 caracteres.');
  const {rows:[result]} = await db.getPool().query(`with filtradas as (
    select pm.id,pm.fecha::text,pm.estado,pm.referencia as referencia_pago,
      coalesce(pm.paquete_turismo,concat_ws(' ',p.nombre,p.apellido)) as detalle,
      case when pm.pasajero_id is null then 'turismo' else 'estudiantil' end as unidad,
      coalesce(pm.moneda_recibida,pm.moneda) as moneda,
      coalesce(pm.recibido_centavos,pm.monto_centavos)::text as monto_centavos,
      c.cuenta,c.referencia,c.fecha_acreditacion::text,c.actor
    from pagos_manuales pm
    left join pasajeros pax on pax.id=pm.pasajero_id
    left join personas p on p.id=pax.persona_id
    left join contratos co on co.id=pax.contrato_id
    left join contratos_individuales ci on ci.pasajero_id=pax.id
    left join clientes_estudiantiles ce on ce.persona_id=pax.persona_id
    left join conciliaciones_transferencia c on c.pago_id=pm.id
    where pm.medio='transferencia' and (pm.estado='confirmado' or c.pago_id is not null)
      and ($1='' or strpos(${fold(`concat_ws(' ',c.cuenta,c.referencia,pm.referencia,
        pm.id,pm.paquete_turismo,p.nombre,p.apellido,p.numero_documento,co.codigo_contrato,ci.numero,ce.numero)`)},${fold('$1')})>0
        or strpos(${fold("concat_ws(' ',p.apellido,p.nombre)")},${fold("regexp_replace($1,',\\s*',' ','g')")})>0
        or ($11<>'' and p.numero_documento=$11))
      and ($4='' or ($4='turismo' and pm.pasajero_id is null)
        or ($4='estudiantil' and pm.pasajero_id is not null))
      and ($7='' or ($7='pendiente' and pm.estado='confirmado' and c.pago_id is null)
        or ($7='conciliada' and pm.estado='confirmado' and c.pago_id is not null)
        or ($7='anulada' and pm.estado='anulado'))
      and ($8::uuid is null or pax.contrato_id=$8)
      and ($9::date is null or pm.fecha >= $9::date)
      and ($10::date is null or pm.fecha <= $10::date)
      and ($2::date is null or c.fecha_acreditacion >= $2::date)
      and ($3::date is null or c.fecha_acreditacion <= $3::date)
    ), pagina as (
      select * from filtradas order by (cuenta is null) desc,fecha desc,id limit $5 offset $6
    ), resumen as (
      select min(cuenta) as cuenta,moneda,count(*)::int as cantidad,
        sum(monto_centavos::bigint)::text as centavos
      from filtradas where cuenta is not null and estado='confirmado'
      group by lower(cuenta),moneda
    ), pendientes as (
      select moneda,count(*)::int as cantidad,sum(monto_centavos::bigint)::text as centavos
      from filtradas where cuenta is null and estado='confirmado'
      group by moneda
    )
    select coalesce((select jsonb_agg(p order by (p.cuenta is null) desc,p.fecha desc,p.id) from pagina p),'[]'::jsonb)
      as transferencias,
      coalesce((select jsonb_agg(r order by lower(r.cuenta),r.moneda) from resumen r),'[]'::jsonb)
      as resumen,
      coalesce((select jsonb_agg(p order by p.moneda) from pendientes p),'[]'::jsonb) as pendientes,
      (select codigo_contrato from contratos where id=$8) as contrato
      `,[search,from,until,unit,summaryOnly?0:limit+1,offset,status,contract,receivedFrom,receivedUntil,digits]);
  return {...result,transferencias:result.transferencias.slice(0,limit),
    siguiente:result.transferencias.length>limit?offset+limit:null};
}

function bankText(value, message) {
  const result = typeof value === 'string' ? value.trim().replace(/\s+/g,' ') : '';
  if (result.length < 2 || result.length > 120) throw fail(message);
  return result;
}

async function reconcile(input, actor) {
  const paymentId = id(input?.pagoId);
  const account = bankText(input.cuenta,'Ingresá el identificador de la cuenta receptora.');
  const reference = bankText(input.referencia,'Ingresá la referencia del movimiento bancario.');
  const code = currency(input.moneda);
  const amount = cents(input.monto);
  const date = input.fechaAcreditacion;
  if (!validDate(date)) {
    throw fail('Ingresá una fecha de acreditación válida.');
  }
  if (date > todayInCordoba()) throw fail('La fecha de acreditación no puede ser posterior a hoy.');
  return transaction(async client => {
    const payment = (await client.query(`select estado,medio,coalesce(moneda_recibida,moneda) as moneda,
      coalesce(recibido_centavos,monto_centavos)::text as monto from pagos_manuales where id=$1 for update`,[paymentId])).rows[0];
    if (!payment || payment.medio !== 'transferencia') throw fail('No encontramos esa transferencia.',404);
    const prior = (await client.query(`select *,fecha_acreditacion::text,monto_centavos::text
      from conciliaciones_transferencia where pago_id=$1`,[paymentId])).rows[0];
    if (prior) {
      if (prior.cuenta.toLowerCase() === account.toLowerCase() && prior.referencia.toLowerCase() === reference.toLowerCase() &&
          prior.moneda === code && prior.monto_centavos === amount && prior.fecha_acreditacion === date) return prior;
      throw fail('La transferencia ya fue conciliada. Consultá el movimiento bancario registrado.',409);
    }
    if (payment.estado !== 'confirmado') throw fail('La transferencia está anulada.',409);
    if (payment.moneda !== code || payment.monto !== amount) throw fail('El importe y la moneda del extracto deben coincidir con el cobro registrado.',409);
    const row = (await client.query(`insert into conciliaciones_transferencia
      (pago_id,cuenta,referencia,moneda,monto_centavos,fecha_acreditacion,actor)
      values($1,$2,$3,$4,$5,$6,$7) on conflict do nothing
      returning *,fecha_acreditacion::text,monto_centavos::text`,[paymentId,account,reference,code,amount,date,actor])).rows[0];
    if (!row) throw fail('La referencia bancaria ya está conciliada en esa cuenta.',409);
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username)
      values ('pago_manual',$1,'conciliar_transferencia',$2)`,[paymentId,actor]);
    return row;
  });
}

function movementSearchId(search) {
  const candidate=search.replace(/^movimiento:\s*/i,'');
  return UUID.test(candidate)?candidate:null;
}

async function findPassengers(params) {
  const q=(params.get('q')||'').trim();
  const offset=Number(params.get('offset')||0);
  if (q.length<2 || q.length>100 || !Number.isInteger(offset) || offset<0 || offset>100000) {
    throw fail('Ingresá entre 2 y 100 caracteres para buscar en Caja.');
  }
  const digits=/^[0-9. -]+$/.test(q)?q.replace(/[^0-9]/g,''):'';
  const phone=/^[0-9+(). -]+$/.test(q)?q.replace(/[^0-9]/g,''):'';
  const nameQuery=q.replace(/,\s*/g,' ').replace(/\s+/g,' ').trim();
  const needle=fold("nullif($1,'')");
  const rows=(await db.getPool().query(`
    select p.id,pe.nombre,pe.apellido,pe.numero_documento,c.nombre as colegio,g.curso,g.division,
      co.codigo_contrato,ci.numero as contrato_individual,v.titulo as viaje,p.estado,
      a.id is not null and p.estado='activo' as habilitado,
      respons.nombre as tutor
    from pasajeros p join personas pe on pe.id=p.persona_id
    join viajes v on v.id=p.viaje_id and v.categoria in ('estudiantil','mixto')
    left join grupos g on g.id=p.grupo_id left join colegios c on c.id=g.colegio_id
    left join contratos co on co.id=p.contrato_id left join cuentas_pasajeros_vigentes a on a.pasajero_id=p.id
    left join contratos_individuales ci on ci.pasajero_id=p.id
    left join clientes_estudiantiles ce on ce.persona_id=p.persona_id
    left join lateral (
      select concat_ws(' ',r.nombre,r.apellido) as nombre,
        (strpos(${fold("concat_ws(' ',r.nombre,r.apellido,r.numero_documento,r.cuil_cuit)")},${needle})>0
          or strpos(${fold("concat_ws(' ',r.apellido,r.nombre)")},${needle})>0
          or ($4<>'' and ($4=r.numero_documento or $4=regexp_replace(r.cuil_cuit,'[^0-9]','','g')))
          or (length($5)>=7 and $5=regexp_replace(r.telefono,'[^0-9]','','g'))) is true as coincide
      from pasajero_responsables pr
      join responsables r on r.id=pr.responsable_id where pr.pasajero_id=p.id
      order by coincide desc,pr.es_principal desc,r.id limit 1
    ) respons on true
    where strpos(${fold("concat_ws(' ',pe.nombre,pe.apellido,pe.numero_documento,c.nombre,co.codigo_contrato,ci.numero,ce.numero)")},${needle})>0
      or strpos(${fold("concat_ws(' ',pe.apellido,pe.nombre)")},${needle})>0
      or ($4<>'' and pe.numero_documento=$4)
      or respons.coincide
      or exists(select 1 from pagos_manuales pm where pm.pasajero_id=p.id and pm.id=$3::uuid)
    order by lower(pe.apellido),lower(pe.nombre),p.id limit 21 offset $2`,[nameQuery,offset,movementSearchId(q),digits,phone])).rows;
  return {pasajeros:rows.slice(0,20),next:rows.length>20?offset+20:null};
}

async function studentDetail(passengerId) {
  return transaction(async client=>{
    const passenger=(await client.query(`select p.id,p.estado,pe.nombre,pe.apellido,pe.numero_documento,v.titulo as viaje,
      c.nombre as colegio,g.curso,g.division,co.codigo_contrato,ci.numero as contrato_individual
      from pasajeros p join personas pe on pe.id=p.persona_id join viajes v on v.id=p.viaje_id
      left join grupos g on g.id=p.grupo_id left join colegios c on c.id=g.colegio_id
      left join contratos co on co.id=p.contrato_id left join contratos_individuales ci on ci.pasajero_id=p.id
      where p.id=$1 and v.categoria in ('estudiantil','mixto')`,[id(passengerId)])).rows[0];
    if (!passenger) throw fail('No encontramos ese pasajero.',404);
    const account=await require('./student-accounts').summaryWithClient(client,passengerId);
    const ledger=require('./payments-ledger');
    const payments=await ledger.studentPayments(client,passengerId);
    const credits=account.cuenta&&!account.baja
      ? (await ledger.studentPayments(client,passengerId,{availableOnly:true}))
        .filter(payment=>payment.moneda===account.cuenta.moneda)
      : [];
    return {pasajero:passenger,plan:account.cuenta?.plan_nombre||null,moneda:account.cuenta?.moneda||null,cuotas:account.cuotas,
      saldo_centavos:account.saldo_centavos,saldo_favor_centavos:account.saldo_favor_centavos,
      sin_imputar_centavos:account.sin_imputar_centavos,recargos_centavos:account.recargos_centavos,
      mora:account.mora,baja:account.baja,pagos:payments,creditos:credits};
  },true);
}

module.exports = {status, totals, open, expense, close, reopen, lockOpen, transfers, reconcile, pendingRefunds, refund, closedSessions, hasClosingDifference, movementSearchId, findPassengers, studentDetail};
