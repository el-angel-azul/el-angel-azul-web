// Cobros manuales: importes enteros en centavos, idempotencia y auditoría.
const db = require('./db');
const cash = require('./cash-register');
const {fold} = require('./search-fold');
const accounts = require('./student-accounts');
const surcharge = require('./installment-surcharge');
const {todayInCordoba} = require('./student-delinquency');
const { version } = require('./admin-write');
const dateRule = require('./payment-date-rule');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MEDIOS = Object.freeze(['efectivo', 'transferencia', 'tarjeta', 'mercado_pago', 'qr', 'otro']);
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const text = (value) => String(value ?? '').trim();
const COTIZACION_SCALE = 1000000n;
function foreignAmount(input, received, cajaSesionId) {
  const currency = text(input.moneda).toUpperCase() || 'ARS';
  if (currency === 'ARS') {
    if (text(input.cotizacion)) throw fail('La cotización solo se carga para moneda extranjera.');
    return {centavos:received, monedaRecibida:null, recibidoCentavos:null, cotizacionMicros:null};
  }
  if (!/^[A-Z]{3}$/.test(currency)) throw fail('Ingresá un código de moneda de tres letras.');
  if (!cajaSesionId) throw fail('El cobro en moneda extranjera requiere una Caja abierta.');
  const rate = text(input.cotizacion);
  if (input.cotizacionConfirmada !== true || !/^\d{1,9}(?:\.\d{1,6})?$/.test(rate)) {
    throw fail('Ingresá y confirmá la cotización acordada en pesos por unidad.');
  }
  const [whole, fraction = ''] = rate.split('.');
  const micros = BigInt(whole)*COTIZACION_SCALE + BigInt(fraction.padEnd(6,'0'));
  const converted = (BigInt(received)*micros+COTIZACION_SCALE/2n)/COTIZACION_SCALE;
  if (converted < 1n || converted > 99999999999n) throw fail('El equivalente en pesos debe ser positivo y menor a mil millones.');
  return {centavos:Number(converted), monedaRecibida:currency, recibidoCentavos:String(received), cotizacionMicros:String(micros)};
}
function validate(input, tourism = false) {
  input ||= {};
  const id = text(input.id), pasajeroId = text(input.pasajeroId), fecha = text(input.fecha);
  if (!UUID.test(id)) throw fail('Falta el identificador del pago. Recargá el formulario.');
  if (!tourism && (!pasajeroId || pasajeroId.length > 200)) throw fail('Elegí un pasajero guardado.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number(fecha.slice(0,4)) < 1 || !Number.isFinite(Date.parse(fecha)) || new Date(fecha).toISOString().slice(0,10) !== fecha) throw fail('Ingresá una fecha válida.');
  const monto = text(input.monto);
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(monto)) throw fail('El monto debe ser positivo, con hasta dos decimales.');
  const [entero, decimal = ''] = monto.split('.');
  const centavos = Number(entero) * 100 + Number(decimal.padEnd(2,'0'));
  if (!Number.isSafeInteger(centavos) || centavos <= 0 || centavos > 99999999999) throw fail('El monto debe ser mayor a cero y menor a mil millones.');
  const medio = text(input.medio), concepto = tourism ? (input.tipo === 'sena' ? 'Seña' : 'Pago total') : text(input.concepto), referencia = text(input.referencia);
  if (!MEDIOS.includes(medio)) throw fail('Elegí un medio de pago válido.');
  if (!concepto || concepto.length > 200) throw fail('Escribí un concepto de hasta 200 caracteres.');
  if (referencia.length > 120) throw fail('La referencia admite hasta 120 caracteres.');
  const cajaSesionId = text(input.cajaSesionId) || null;
  if (cajaSesionId && !UUID.test(cajaSesionId)) throw fail('Caja no válida.');
  const fechaTransferencia = text(input.fechaTransferencia) || null;
  if (fechaTransferencia && (medio !== 'transferencia' || !/^\d{4}-\d{2}-\d{2}$/.test(fechaTransferencia) || fechaTransferencia > fecha ||
      !Number.isFinite(Date.parse(fechaTransferencia)) || new Date(fechaTransferencia).toISOString().slice(0,10) !== fechaTransferencia)) {
    throw fail('Ingresá el día en que se hizo la transferencia. No puede ser posterior al cobro.');
  }
  const cuotaIds = input.cuotaIds ?? [];
  if (!Array.isArray(cuotaIds) || cuotaIds.length > 24 || (tourism && cuotaIds.length) ||
      new Set(cuotaIds).size !== cuotaIds.length || !cuotaIds.every(value => typeof value === 'string' && UUID.test(value))) {
    throw fail('Elegí cuotas válidas.');
  }
  const data = {id, pasajeroId, fecha, fechaTransferencia, cuotaIds, medio, concepto, referencia, cajaSesionId,
    ...foreignAmount(input,centavos,cajaSesionId), paqueteId:null, paquete:null, cliente:null, tipo:null};
  if (tourism) {
    data.pasajeroId = null;
    data.paqueteId = text(input.paqueteId) || null;
    data.paquete = text(input.paquete) || null;
    data.cliente = text(input.cliente) || null;
    data.tipo = text(input.tipo);
    if (!cajaSesionId) throw fail('Abrí Caja antes de registrar una venta de Turismo.');
    if (!['sena','total'].includes(data.tipo)) throw fail('Elegí seña o pago total.');
    if (data.paqueteId ? !UUID.test(data.paqueteId) || data.paquete : !data.paquete || data.paquete.length > 200) {
      throw fail('Elegí un paquete disponible o escribí su descripción (hasta 200 caracteres).');
    }
    if (data.cliente && data.cliente.length > 120) throw fail('El nombre del cliente admite hasta 120 caracteres.');
  }
  return data;
}
function rowForClient(row) {
  const { recargo_centavos, ...payment } = row;
  const result = { ...payment, fecha: String(row.fecha).slice(0,10), monto_centavos: String(row.monto_centavos) };
  return { ...result, recargo_centavos, _version: version(result) };
}
const PAYMENT_COLUMNS = `pm.*, pm.fecha::text as fecha, pm.fecha_transferencia::text as fecha_transferencia,
 (select coalesce(sum(r.monto_centavos),0) from recargos_cobrados r where r.pago_id=pm.id)::text as recargo_centavos, p.legacy_id as pasajero_legacy_id, pe.nombre as pasajero_nombre,
 pe.apellido as pasajero_apellido, pe.numero_documento as pasajero_dni, cs.cerrada_en is not null as caja_cerrada`;
const PAYMENT_FROM = `from pagos_manuales pm left join pasajeros p on p.id=pm.pasajero_id left join personas pe on pe.id=p.persona_id
 left join caja_sesiones cs on cs.id=pm.caja_sesion_id`;
const SELECT = `select ${PAYMENT_COLUMNS} ${PAYMENT_FROM}`;
const unitFilter = tourism => tourism ? 'pm.pasajero_id is null' : 'pm.pasajero_id is not null';
async function list(tourism = false) {
  const suffix = tourism ? ' limit 100' : '';
  const {rows} = await db.getPool().query(SELECT + ' where ' + unitFilter(tourism) + ' order by pm.fecha desc, pm.created_at desc, pm.id' + suffix);
  return rows.map(rowForClient);
}

async function tourismHistory(params) {
  const query=(params.get('q')||'').trim(),kind=params.get('tipo')||'',state=params.get('estado')||'';
  const clientName=(params.get('cliente')||'').trim();
  const offset=params.get('offset')||'0',size=25;
  const medium=params.get('medio')||'',currency=(params.get('moneda')||'').trim().toUpperCase();
  const from=params.get('desde')||null,until=params.get('hasta')||null;
  const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&!value.startsWith('0000')&&
    Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
  if((medium&&!MEDIOS.includes(medium))||(currency&&!/^[A-Z]{3}$/.test(currency))||clientName.length>120||query.length>120||!['','sena','total'].includes(kind)||!['','confirmado','anulado'].includes(state)||
     !/^\d{1,6}$/.test(offset)||(from&&!validDate(from))||(until&&!validDate(until))||(from&&until&&from>until)) {
    throw fail('Revisá los filtros del historial de Turismo.');
  }
  const movement=cash.movementSearchId(query);
  const where=`where ${unitFilter(true)}
    and ($1='' or strpos(${fold("concat_ws(' ',pm.cliente_turismo,pm.paquete_turismo,pm.referencia)")},${fold('$1')})>0 or pm.id=$6::uuid)
    and ($2='' or pm.tipo_cobro_turismo=$2)
    and ($3='' or pm.estado=$3)
    and ($4::date is null or pm.fecha>=$4)
    and ($5::date is null or pm.fecha<=$5)
    and ($7='' or pm.medio=$7)
    and ($8='' or coalesce(pm.moneda_recibida,pm.moneda)=$8)
    and ($9='' or lower(btrim(pm.cliente_turismo))=lower($9))`;
  const values=[query,kind,state,from,until,movement,medium,currency,clientName];
  const client=await db.getPool().connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const {rows}=await client.query(`${SELECT} ${where}
      order by pm.fecha desc,pm.created_at desc,pm.id limit $10 offset $11`,[...values,size+1,Number(offset)]);
    const {rows:resumen}=await client.query(`select pm.tipo_cobro_turismo as tipo,
      coalesce(pm.moneda_recibida,pm.moneda) as moneda,count(*)::int as cantidad,
      sum(coalesce(pm.recibido_centavos,pm.monto_centavos))::text as recibido_centavos
      from pagos_manuales pm ${where} and pm.estado='confirmado' group by 1,2 order by 2,1`,values);
    const {rows:clients}=await client.query(`select min(btrim(pm.cliente_turismo)) as nombre,count(*)::int as cobros
      from pagos_manuales pm ${where} and pm.estado='confirmado' and nullif(btrim(pm.cliente_turismo),'') is not null
      group by lower(btrim(pm.cliente_turismo)) order by lower(btrim(pm.cliente_turismo)) limit 26`,values);
    const {rows:packageTotals}=await client.query(`select
      coalesce(v.titulo,min(pm.paquete_turismo)) as paquete,pm.paquete_turismo_id as paquete_id,
      coalesce(pm.moneda_recibida,pm.moneda) as moneda,
      count(*)::int as cobros,
      coalesce(sum(coalesce(pm.recibido_centavos,pm.monto_centavos)) filter(where pm.tipo_cobro_turismo='sena'),0)::text as senas_centavos,
      coalesce(sum(coalesce(pm.recibido_centavos,pm.monto_centavos)) filter(where pm.tipo_cobro_turismo='total'),0)::text as pagos_totales_centavos
      from pagos_manuales pm left join viajes v on v.id=pm.paquete_turismo_id
      ${where} and pm.estado='confirmado'
      group by v.titulo,pm.paquete_turismo_id,case when pm.paquete_turismo_id is null then pm.paquete_turismo end,coalesce(pm.moneda_recibida,pm.moneda)
      order by paquete,paquete_id,moneda limit 26`,values);
    await client.query('COMMIT');
    return {pagos:rows.slice(0,size).map(rowForClient),siguiente:rows.length>size?Number(offset)+size:null,resumen,
      clientes:clients.slice(0,25),masClientes:clients.length>25,
      porPaquete:packageTotals.slice(0,25),masPaquetes:packageTotals.length>25};
  } catch(error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
const TOURISM_AVAILABLE = `from viajes v
  where v.categoria='turismo' and v.estado='activo'
  and not exists(select 1 from viajes_turismo_detalle d where d.viaje_id=v.id and d.archivado)
  and (v.fecha_salida is null or v.fecha_salida >= (now() at time zone 'America/Argentina/Cordoba')::date)`;
async function tourismCatalog() {
  return (await db.getPool().query(`
    select paquete.*,coalesce(d.precio_valor,d.precio_desde)::text as precio,d.moneda
    from (select v.id,v.titulo,v.destino,v.fecha_salida::text ${TOURISM_AVAILABLE}) paquete
    left join viajes_turismo_detalle d on d.viaje_id=paquete.id
    order by paquete.titulo,paquete.id`)).rows;
}
async function receipt(id, tourism = false, passengerId = null) {
  if (!UUID.test(id) || (passengerId !== null && !UUID.test(passengerId))) throw fail('No encontramos ese pago.',404);
  const passengerScope = passengerId === null ? '' : ` and pm.pasajero_id=$2
    and exists(select 1 from viajes v where v.id=p.viaje_id and v.categoria in ('estudiantil','mixto'))`;
  const receiptSelect = `select ${PAYMENT_COLUMNS}, ci.numero as contrato_individual, c.codigo_contrato
    ${PAYMENT_FROM}
    left join contratos_individuales ci on ci.pasajero_id=p.id
    left join contratos c on c.id=p.contrato_id`;
  const {rows} = await db.getPool().query(receiptSelect + ' where pm.id=$1 and ' + unitFilter(tourism) + passengerScope,
    passengerId === null ? [id] : [id,passengerId]);
  if (!rows.length) throw fail('No encontramos ese pago.',404);
  return rowForClient(rows[0]);
}
async function studentPayments(client, passengerId, {availableOnly=false}={}) {
  const {rows}=await client.query(`select ${PAYMENT_COLUMNS}, case when arr.aplicado or pm.opcional_pasajero_id is not null then '0' else (pm.monto_centavos-coalesce(i.usado,0)-(select coalesce(sum(r.monto_centavos),0) from recargos_cobrados r where r.pago_id=pm.id))::text end as disponible_centavos,
    arr.aplicado as arrastrado,coalesce(i.cuotas,'[]'::jsonb) as imputaciones
    ${PAYMENT_FROM}
    left join lateral (
      select sum(monto_centavos::bigint) as usado,jsonb_agg(to_jsonb(aplicada) order by revision,numero) as cuotas
      from (
        select c.revision_cuenta as revision,q.numero,q.concepto,sum(ip.monto_centavos)::text as monto_centavos
        from imputaciones_pagos ip
        join cuotas_pasajeros q on q.id=ip.cuota_id join cuentas_pasajeros c on c.id=q.cuenta_id
        where ip.pago_id=pm.id group by c.revision_cuenta,q.numero,q.concepto
      ) aplicada
    ) i on true
    cross join lateral (select exists(select 1 from pagos_arrastrados_refinanciacion where pago_id=pm.id) as aplicado) arr
    where pm.pasajero_id=$1
    ${availableOnly?"and pm.opcional_pasajero_id is null and pm.estado='confirmado' and not arr.aplicado and pm.monto_centavos>coalesce(i.usado,0)+(select coalesce(sum(r.monto_centavos),0) from recargos_cobrados r where r.pago_id=pm.id)":''}
    order by pm.fecha desc,pm.created_at desc,pm.id ${availableOnly?'':'limit 100'}`,[passengerId]);
  return rows.map(({disponible_centavos,arrastrado,imputaciones,...row})=>{
    const {_version,id,fecha,concepto,medio,estado,moneda,caja_cerrada,moneda_recibida,recibido_centavos,recargo_centavos,fecha_transferencia}=rowForClient(row);
    return {id,fecha,concepto,medio,estado,moneda,caja_cerrada,moneda_recibida,recibido_centavos,recargo_centavos,fecha_transferencia,
      monto_centavos:String(row.monto_centavos),disponible_centavos,arrastrado,imputaciones,_version,
      referencia:row.referencia,actor_username:row.actor_username,creado_en:row.created_at,
      ...(estado==='anulado'?{motivo_anulacion:row.motivo_anulacion,anulado_por:row.anulado_por}:{})};
  });
}
async function audit(client, id, action, actor, fields) {
  await client.query(`insert into eventos_administrativos (entidad,entidad_id,accion,actor_username,detalle)
    values ('pago_manual',$1,$2,$3,$4::jsonb)`, [id,action,actor,JSON.stringify({ campos: fields })]);
}
// reglaFecha: las rutas del panel la exigen; fixtures e importaciones cargan fechas históricas.
// Por el mismo motivo, solo los cobros del panel exigen turno para recibir efectivo.
// opcionalId: el cobro paga ese opcional y no la cuenta del viaje (lib/contract-extras-account.js; valida la base).
async function create(input, actor, tourism = false, cashier = false, {reglaFecha = false, opcionalId = null} = {}) {
  const data = validate(input,tourism);
  if (opcionalId && data.cuotaIds.length) throw fail('El cobro de un opcional no paga cuotas del viaje.');
  if ((cashier || (reglaFecha && data.medio === 'efectivo')) && !data.cajaSesionId) throw fail('Abrí Caja antes de registrar un cobro.');
  const rule = reglaFecha ? await dateRule.read() : null;
  const client = await db.getPool().connect();
  try {
    await client.query('BEGIN');
    let passengerId = null;
    if (!tourism) {
      const passenger = await client.query('select id from pasajeros where legacy_id=$1 or id::text=$1 for ' + (data.cuotaIds.length ? 'update' : 'share'), [data.pasajeroId]);
      if (!passenger.rows.length) throw fail('El pasajero ya no está disponible. Actualizá la lista.',404);
      passengerId = passenger.rows[0].id;
      const already = (await client.query('select 1 from pagos_manuales where id=$1',[data.id])).rows.length;
      if (!already && data.cajaSesionId && !opcionalId && !(await client.query(`select 1 from pasajeros p
        join viajes v on v.id=p.viaje_id and v.categoria in ('estudiantil','mixto')
        join cuentas_pasajeros_vigentes a on a.pasajero_id=p.id
        where p.id=$1 and p.estado='activo'`,[passengerId])).rows.length) {
        throw fail('El pasajero debe estar aprobado y tener un plan confirmado para cobrar en Caja.',409);
      }
      if(!already && (await client.query('select 1 from bajas_ejecutadas where pasajero_id=$1',[passengerId])).rows.length) {
        throw fail('La cuenta se cerró por baja. No admite nuevos cobros.',409);
      }
    }
    if (data.cajaSesionId) {
      const prior = (await client.query('select paquete_turismo_id,paquete_turismo from pagos_manuales where id=$1',[data.id])).rows[0];
      if (!prior) await cash.lockOpen(client, data.cajaSesionId);
      if (data.paqueteId) {
        if (prior?.paquete_turismo_id === data.paqueteId) data.paquete = prior.paquete_turismo;
        else {
          const {rows} = await client.query('select v.titulo '+TOURISM_AVAILABLE+' and v.id=$1 for share',[data.paqueteId]);
          if (!rows.length) throw fail('El paquete ya no está disponible. Actualizá el catálogo o usá la descripción manual.',409);
          data.paquete = rows[0].titulo.trim().slice(0,200);
        }
      }
    }
    // Un reintento del mismo cobro ya guardado no se rechaza si la regla o el día cambiaron.
    if (rule && !(await client.query('select 1 from pagos_manuales where id=$1',[data.id])).rows.length) dateRule.assertAllowed(rule,data.fecha);
    const inserted = await client.query(`insert into pagos_manuales
      (id,pasajero_id,fecha,monto_centavos,medio,concepto,referencia,actor_username,caja_sesion_id,moneda_recibida,recibido_centavos,cotizacion_micros,
       paquete_turismo_id,paquete_turismo,cliente_turismo,tipo_cobro_turismo,fecha_transferencia,opcional_pasajero_id)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) on conflict (id) do nothing returning id`,
      [data.id,passengerId,data.fecha,String(data.centavos),data.medio,data.concepto,data.referencia,actor,data.cajaSesionId,
       data.monedaRecibida,data.recibidoCentavos,data.cotizacionMicros,data.paqueteId,data.paquete,data.cliente,data.tipo,data.fechaTransferencia,opcionalId]);
    let row = (await client.query(SELECT+' where pm.id=$1',[data.id])).rows[0];
    if (!inserted.rows.length && (String(row.pasajero_id)!==String(passengerId) || row.opcional_pasajero_id!==opcionalId || String(row.fecha).slice(0,10)!==data.fecha || Number(row.monto_centavos)!==data.centavos || row.medio!==data.medio || row.fecha_transferencia!==data.fechaTransferencia || row.concepto!==data.concepto || row.referencia!==data.referencia || row.caja_sesion_id!==data.cajaSesionId ||
      row.moneda_recibida!==data.monedaRecibida || (row.recibido_centavos == null ? null : String(row.recibido_centavos))!==data.recibidoCentavos ||
      (row.cotizacion_micros == null ? null : String(row.cotizacion_micros))!==data.cotizacionMicros ||
      row.paquete_turismo_id!==data.paqueteId || (!data.paqueteId && row.paquete_turismo!==data.paquete) ||
      row.cliente_turismo!==data.cliente || row.tipo_cobro_turismo!==data.tipo)) {
      throw fail('Ese identificador ya corresponde a otro pago. Revisá el historial antes de reintentar.',409);
    }
    if (inserted.rows.length) {
      const fields = ['pasajero_id','fecha','monto_centavos','medio','concepto','referencia'];
      if (tourism) fields.push('paquete_turismo_id','paquete_turismo','cliente_turismo','tipo_cobro_turismo');
      if (opcionalId) fields.push('opcional_pasajero_id');
      if (data.cajaSesionId) fields.push('caja_sesion_id');
      if (data.fechaTransferencia) fields.push('fecha_transferencia');
      if (data.monedaRecibida) fields.push('moneda_recibida','recibido_centavos','cotizacion_micros');
      await audit(client,data.id,'crear',actor,fields);
      if (data.cuotaIds.length) {
        await accounts.allocateInOrder(client,row,passengerId,data.cuotaIds,actor);
        row = (await client.query(SELECT+' where pm.id=$1',[data.id])).rows[0];
      }
    }
    await client.query('COMMIT');
    return { pago: rowForClient(row), creado: Boolean(inserted.rows.length) };
  } catch(e) { await client.query('ROLLBACK'); throw e; }
  finally { client.release(); }
}
async function annul(id, input, actor, tourism = false) {
  if (!UUID.test(id)) throw fail('Pago no válido.');
  const motivo = text(input?.motivo);
  if (motivo.length < 3 || motivo.length > 500) throw fail('Escribí el motivo de anulación (entre 3 y 500 caracteres).');
  const client = await db.getPool().connect();
  try {
    await client.query('BEGIN');
    const linked = (await client.query('select caja_sesion_id,estado,pasajero_id from pagos_manuales pm where id=$1 and '+unitFilter(tourism),[id])).rows[0];
    if (!linked) throw fail('No encontramos ese pago.',404);
    const track=linked.pasajero_id&&accounts.automaticDelinquencyHistory();
    if (linked.pasajero_id) {
      await client.query(`select id from pasajeros where id=$1 ${track?'for update':'for share'}`,[linked.pasajero_id]);
      if (linked.estado !== 'anulado' && (await client.query('select 1 from pagos_arrastrados_refinanciacion where pago_id=$1',[id])).rows.length) {
        throw fail('El cobro integra una refinanciación aplicada o una reincorporación.',409);
      }
      if(linked.estado !== 'anulado' && (await client.query('select 1 from bajas_ejecutadas where pasajero_id=$1',[linked.pasajero_id])).rows.length) {
        throw fail('La cuenta se cerró por baja. Conservá su historial de cobros.',409);
      }
    }
    let closed = false, session = null;
    if (linked.caja_sesion_id && linked.estado !== 'anulado') {
      session = (await client.query('select * from caja_sesiones where id=$1 for update',[linked.caja_sesion_id])).rows[0];
      closed = Boolean(session.cerrada_en);
    }
    const row = (await client.query(SELECT+' where pm.id=$1 for update of pm',[id])).rows[0];
    if (!row) throw fail('No encontramos ese pago.',404);
    if (row.estado==='anulado') { await client.query('COMMIT'); return rowForClient(row); }
    if (input.version !== rowForClient(row)._version) throw fail('El pago cambió en otra sesión. Actualizá el historial y revisalo.',409);
    // Sin este cobro la cuota quedaría paga sin su recargo: el importe posterior ya se aplicó entero a la cuota.
    if (linked.pasajero_id && (await client.query(`select 1 from recargos_cobrados r
        join cuotas_pasajeros q on q.id=r.cuota_id join cuentas_pasajeros_vigentes c on c.id=q.cuenta_id
        cross join lateral (select coalesce(sum(i.monto_centavos),0) as total,
            coalesce(sum(i.monto_centavos) filter(where coalesce(p.fecha_transferencia,p.fecha)<${surcharge.startsOnSql('q.vencimiento')}),0) as en_termino
          from imputaciones_pagos i join pagos_manuales p on p.id=i.pago_id
          where i.cuota_id=q.id and p.estado='confirmado' and p.id<>$1) otros
        where r.pago_id=$1 and q.credito_arrastrado_centavos+otros.total>=q.monto_centavos
          and q.credito_arrastrado_centavos+otros.en_termino<q.monto_centavos`,[id])).rows.length) {
      throw fail('Este cobro pagó el recargo de una cuota que se terminó de pagar después. Anulá primero el cobro posterior de esa cuota.',409);
    }
    if (closed && input.correccionSinDevolucion !== true) {
      throw fail('Confirmá que se trata de una corrección de registro sin devolución de dinero.',409);
    }
    if (session && !closed && row.medio === 'efectivo') {
      const {esperado} = await cash.totals(client,session);
      if (BigInt(esperado[row.moneda_recibida || row.moneda] || 0) < BigInt(row.recibido_centavos ?? row.monto_centavos)) {
        throw fail('No queda suficiente efectivo en la caja para anular este cobro. Revisá los egresos del turno.',409);
      }
    }
    if (closed) {
      await client.query('insert into correcciones_caja(pago_id,actor,motivo) values($1,$2,$3)',[id,actor,motivo]);
    }
    const today=track?todayInCordoba():null;
    const before=track?(await accounts.summaryWithClient(client,linked.pasajero_id,today)).mora:null;
    await client.query(`update pagos_manuales set estado='anulado',anulado_por=$2,motivo_anulacion=$3 where id=$1`,[id,actor,motivo]);
    await audit(client,id,closed?'corregir_cobro_cerrado':'anular',actor,['estado','anulado_por','motivo_anulacion']);
    if(track) await accounts.recordDelinquencyTransition(client,linked.pasajero_id,today,before);
    const updated=(await client.query(SELECT+' where pm.id=$1',[id])).rows[0];
    await client.query('COMMIT');return rowForClient(updated);
  } catch(e) { await client.query('ROLLBACK');throw e; }
  finally { client.release(); }
}
async function passengerHistory(client,id,limit=null,offset=0,{includeAnnulment=false}={}) {
 return (await client.query(`select pm.id,pm.fecha::text,pm.fecha_transferencia::text,pm.monto_centavos::text,(select coalesce(sum(r.monto_centavos),0) from recargos_cobrados r where r.pago_id=pm.id)::text as recargo_centavos,pm.moneda,pm.moneda_recibida,
   pm.recibido_centavos::text,pm.cotizacion_micros::text,pm.medio,pm.concepto,pm.referencia,pm.estado,
   case when pm.medio='transferencia' and (pm.estado='confirmado' or $4::boolean) then c.fecha_acreditacion::text end as acreditacion
   ${includeAnnulment?`,pm.motivo_anulacion,pm.anulado_por,
     case when pm.estado='anulado' then (
       select to_char(e.created_at at time zone 'America/Argentina/Cordoba','YYYY-MM-DD HH24:MI:SS')
       from eventos_administrativos e
       where e.entidad='pago_manual' and e.entidad_id=pm.id and e.accion in ('anular','corregir_cobro_cerrado')
       order by e.id desc limit 1
     ) end as anulado_en`:''}
   from pagos_manuales pm left join conciliaciones_transferencia c on c.pago_id=pm.id
   where pm.pasajero_id=$1 order by pm.fecha desc,pm.created_at desc,pm.id limit $2 offset $3`,[id,limit,offset,includeAnnulment])).rows;
}
module.exports={MEDIOS,list,create,annul,validate,receipt,tourismCatalog,tourismHistory,studentPayments,passengerHistory};
