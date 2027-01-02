const db = require('./db');
const {personMatches}=require('./search-fold');
const accounts = require('./student-accounts');
const {todayInCordoba} = require('./student-delinquency');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail = (message,statusCode=400) => Object.assign(new Error(message),{statusCode});

function description(value,min,max,message) {
  const result = typeof value==='string' ? value.trim() : '';
  if (result.length<min || result.length>max) throw fail(message);
  return result;
}

async function transaction(run) {
  const client = await db.getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

async function passenger(client,id,lock=false) {
  if (!UUID.test(id||'')) throw fail('Pasajero no válido.');
  const row = (await client.query(`select p.id,p.estado from pasajeros p join viajes v on v.id=p.viaje_id
    where p.id=$1 and v.categoria in ('estudiantil','mixto')`+(lock?' for update of p':''),[id])).rows[0];
  if (!row) throw fail('No encontramos ese pasajero.',404);
  return row;
}

async function list(passengerId) {
  await passenger(db.getPool(),passengerId);
  return (await db.getPool().query(`select s.*,escrito.nombre_original as escrito_nombre,coalesce(l.revisiones,'[]'::jsonb) as liquidaciones,to_jsonb(b) as ejecucion,d.monto_centavos::text as devolucion_registrada_centavos,
    d.referencia as devolucion_referencia,d.actor as devolucion_operador,d.creado_en::text as devolucion_fecha,
    vuelta.creada_en as revertida_en,salida.fecha_salida::text as salida_programada,
    salida.fecha_salida-(s.registrada_en at time zone 'America/Argentina/Cordoba')::date as dias_entre_registro_y_salida
    from solicitudes_baja s
    join pasajeros p on p.id=s.pasajero_id
    left join contingentes salida on salida.id=p.contingente_id
    left join documentos escrito on escrito.id=s.escrito_documento_id
    left join bajas_ejecutadas b on b.solicitud_id=s.id
    left join caja_devoluciones d on d.solicitud_id=s.id
    left join reincorporaciones vuelta on vuelta.baja_revertida_id=s.id
    left join lateral (
      select jsonb_agg(to_jsonb(item) order by item.revision desc) as revisiones
      from (
        select x.id,x.revision,x.clausula,x.valor_viaje_centavos::text,x.retencion_centavos::text,x.devolucion_centavos::text,
          x.cobrado_centavos::text,x.saldo_centavos::text,x.preparada_por,x.preparada_en,
          x.salida_al_preparar::text,x.dias_hasta_salida_al_preparar,a.autoridad,a.aprobada_por,a.aprobada_en
        from liquidaciones_baja x left join aprobaciones_liquidacion_baja a on a.liquidacion_id=x.id
        where x.solicitud_id=s.id order by x.revision desc limit 100
      ) item
    ) l on true
    where s.pasajero_id=$1 order by s.registrada_en desc,s.id limit 100`,[passengerId])).rows;
}

async function approvedLiquidation(passengerId,requestId,revisionId) {
  if(![passengerId,requestId,revisionId].every(value=>UUID.test(value||''))) throw fail('Liquidación no válida.');
  const {rows:[row]}=await db.getPool().query(`select l.*,l.salida_al_preparar::text as salida_al_preparar,a.autoridad,a.aprobada_por,a.aprobada_en,
    concat_ws(' ',per.nombre,per.apellido) as nombre_completo,c.codigo_contrato
    from liquidaciones_baja l join aprobaciones_liquidacion_baja a on a.liquidacion_id=l.id
    join solicitudes_baja s on s.id=l.solicitud_id join pasajeros p on p.id=s.pasajero_id
    join personas per on per.id=p.persona_id join viajes v on v.id=p.viaje_id
    left join contratos c on c.id=p.contrato_id
    where v.categoria in ('estudiantil','mixto') and p.id=$1 and s.id=$2 and l.id=$3`,[passengerId,requestId,revisionId]);
  if(!row) throw fail('No encontramos esa revisión aprobada.',404);
  return row;
}

async function writtenDocument(passengerId,requestId) {
  await passenger(db.getPool(),passengerId);
  if (!UUID.test(requestId)) throw fail('No encontramos el escrito de la solicitud.',404);
  const {rows:[row]}=await db.getPool().query(`select d.id from solicitudes_baja s
    join documentos d on d.id=s.escrito_documento_id and not d.visible_familia
    where s.id=$1 and s.pasajero_id=$2`,[requestId,passengerId]);
  if(!row) throw fail('No encontramos el escrito de la solicitud.',404);
  return row.id;
}

async function queue(params) {
  const state = params.get('estado') || 'pendiente';
  const q = (params.get('q') || '').trim();
  const offset = Number(params.get('offset')||0);
  if (!['pendiente','autorizada','rechazada','cancelada'].includes(state) || q.length>100 || !Number.isSafeInteger(offset) || offset<0 || offset>100000) {
    throw fail('Revisá los filtros de solicitudes.');
  }
  const limit = 20;
  const {rows} = await db.getPool().query(`select s.id,s.pasajero_id,s.estado,s.canal,s.registrada_en,
      per.nombre,per.apellido,co.nombre as colegio,c.codigo_contrato
    from solicitudes_baja s join pasajeros p on p.id=s.pasajero_id join personas per on per.id=p.persona_id
    left join grupos g on g.id=p.grupo_id left join colegios co on co.id=g.colegio_id
    left join contratos c on c.id=p.contrato_id
    left join contratos_individuales ci on ci.pasajero_id=p.id left join clientes_estudiantiles ce on ce.persona_id=p.persona_id
    where s.estado=$1 and ($2='' or ${personMatches('$2',{nombre:'per.nombre',apellido:'per.apellido',documento:'per.numero_documento',otros:['co.nombre','c.codigo_contrato','ci.numero','ce.numero']})})
    order by s.registrada_en desc,s.id limit $3 offset $4`,[state,q,limit+1,offset]);
  return {rows:rows.slice(0,limit),next:rows.length>limit?offset+limit:null};
}

async function audit(client,id,action,actor) {
  await client.query(`insert into eventos_administrativos (entidad,entidad_id,accion,actor_username)
    values ('solicitud_baja',$1,$2,$3)`,[id,action,actor]);
}

async function open(passengerId,input,actor) {
  const {id,canal} = input || {};
  if (!UUID.test(id||'') || !['presencial','escrito'].includes(canal)) throw fail('Elegí cómo se recibió el pedido de baja.');
  const documentId=input.escritoDocumentoId||null;
  if(documentId && (canal!=='escrito'||!UUID.test(documentId))) throw fail('Elegí un escrito válido para esta solicitud.');
  const reason = description(input.motivo,3,2000,'Escribí el motivo del pedido (de 3 a 2.000 caracteres).');
  return transaction(async client=>{
    const pax = await passenger(client,passengerId,true);
    const existing = (await client.query('select * from solicitudes_baja where id=$1',[id])).rows[0];
    if (existing) {
      if (existing.pasajero_id===pax.id && existing.canal===canal && existing.motivo===reason && existing.registrada_por===actor && existing.escrito_documento_id===documentId) {
        return {solicitud:existing,creada:false};
      }
      throw fail('El identificador ya corresponde a otra solicitud.',409);
    }
    if (pax.estado!=='activo') throw fail('La solicitud requiere un pasajero activo.',409);
    if(documentId) {
      const {rows:[document]}=await client.query(`select id from documentos
        where id=$1 and pasajero_id=$2 and tipo_documento='otro' and nombre_original is not null
          and visible_familia=false for update`,[documentId,pax.id]);
      if(!document) throw fail('Elegí un documento privado de este pasajero.',409);
    }
    const busy = 'Ya hay una solicitud de baja en trámite para este pasajero.';
    // Una baja revertida conserva su solicitud «autorizada», pero ya no es un trámite abierto.
    if ((await client.query(`select 1 from solicitudes_baja s where s.pasajero_id=$1 and s.estado in ('pendiente','autorizada')
        and not exists(select 1 from reincorporaciones r where r.baja_revertida_id=s.id)`,[pax.id])).rows.length) throw fail(busy,409);
    const inserted = (await client.query(`insert into solicitudes_baja(id,pasajero_id,canal,motivo,registrada_por,escrito_documento_id)
      values($1,$2,$3,$4,$5,$6) on conflict do nothing returning *`,[id,pax.id,canal,reason,actor,documentId])).rows[0];
    if (!inserted) throw fail(busy,409);
    await audit(client,id,'registrar',actor);
    return {solicitud:inserted,creada:true};
  });
}

// La cuenta tal como estaba al decidir la baja.
const accountSnapshot = account => account.cuenta ? {
  moneda:account.cuenta.moneda,total_centavos:account.cuenta.total_centavos,
  pagado_centavos:account.pagado_centavos,saldo_centavos:account.saldo_centavos,
  saldo_favor_centavos:account.saldo_favor_centavos,mora:account.mora?.estado,
  vencido_centavos:String(account.cuotas.filter(q=>q.estado==='vencida').reduce((sum,q)=>sum+BigInt(q.pendiente_centavos),0n))
} : {sin_cuenta:true};

async function decide(passengerId,id,input,actor) {
  if (!UUID.test(id||'') || !['autorizada','rechazada'].includes(input?.estado)) throw fail('Elegí la decisión comunicada por el dueño.');
  const authority = description(input.nombreAutoriza,2,120,'Identificá al dueño que comunicó la decisión.');
  const reason = description(input.decision,3,2000,'Escribí el motivo de la decisión (de 3 a 2.000 caracteres).');
  if (input.decisionConfirmada!==true) throw fail('Confirmá que consultaste al dueño antes de registrar la decisión.');
  return transaction(async client=>{
    const pax = await passenger(client,passengerId,true);
    const old = (await client.query('select * from solicitudes_baja where id=$1 and pasajero_id=$2 for update',[id,pax.id])).rows[0];
    if (!old) throw fail('No encontramos esa solicitud de baja.',404);
    if (old.estado!=='pendiente') {
      if (old.estado===input.estado && old.decidida_por===actor && old.nombre_autoriza===authority && old.decision===reason) return old;
      throw fail('Esta solicitud ya tiene una decisión guardada.',409);
    }
    const snapshot = accountSnapshot(await accounts.summaryWithClient(client,pax.id));
    const saved = (await client.query(`update solicitudes_baja set estado=$2,decidida_por=$3,decidida_en=now(),
      nombre_autoriza=$4,decision=$5,cuenta_al_decidir=$6::jsonb where id=$1 returning *`,
      [id,input.estado,actor,authority,reason,JSON.stringify(snapshot)])).rows[0];
    await audit(client,id,input.estado==='autorizada'?'registrar_autorizacion':'registrar_rechazo',actor);
    return saved;
  });
}

function cents(value, allowZero=false) {
  if (typeof value!=='string' || !/^\d{1,9}(?:\.\d{1,2})?$/.test(value)) throw fail('Ingresá los importes en pesos con hasta dos decimales.');
  const [integer,fraction=''] = value.split('.');
  const amount = BigInt(integer)*100n+BigInt(fraction.padEnd(2,'0'));
  if (!allowZero && amount===0n) throw fail('El valor actualizado del viaje debe ser mayor a cero.');
  return amount;
}

// Una baja automática ya está dada y le falta la liquidación: se carga después, sobre el saldo que canceló.
async function unsettled(client,requestId) {
  return (await client.query(`select saldo_cancelado_centavos::text as saldo from bajas_vigentes
    where solicitud_id=$1 and liquidacion_id is null`,[requestId])).rows[0];
}

async function prepare(passengerId,requestId,input,actor) {
  const {id,revision,pagadoCentavos,saldoCentavos} = input || {};
  if (!UUID.test(id||'') || !UUID.test(requestId||'') || !Number.isSafeInteger(revision) || revision<0 ||
      typeof pagadoCentavos!=='string' || !/^\d{1,15}$/.test(pagadoCentavos) || typeof saldoCentavos!=='string' || !/^\d{1,15}$/.test(saldoCentavos)) {
    throw fail('Volvé a consultar la solicitud y su cuenta antes de preparar la liquidación.');
  }
  const clause = description(input.clausula,3,2000,'Indicá la cláusula aplicable a la liquidación.');
  const tripValue = cents(input.valorViaje);
  const retention = cents(input.retencion,true);
  const refund = cents(input.devolucion,true);
  return transaction(async client=>{
    const pax = await passenger(client,passengerId,true);
    const request = (await client.query('select estado from solicitudes_baja where id=$1 and pasajero_id=$2 for update',[requestId,pax.id])).rows[0];
    if (!request) throw fail('No encontramos esa solicitud de baja.',404);
    const existing = (await client.query('select * from liquidaciones_baja where id=$1',[id])).rows[0];
    if (existing) {
      if (existing.solicitud_id===requestId && existing.revision===revision+1 && existing.preparada_por===actor &&
          existing.clausula===clause && BigInt(existing.valor_viaje_centavos)===tripValue &&
          BigInt(existing.retencion_centavos)===retention && BigInt(existing.devolucion_centavos)===refund &&
          String(existing.cobrado_centavos)===pagadoCentavos && String(existing.saldo_centavos)===saldoCentavos) return {liquidacion:existing,creada:false};
      throw fail('El identificador ya corresponde a otra liquidación.',409);
    }
    const executed = await unsettled(client,requestId);
    if (request.estado!=='autorizada' || (pax.estado!=='activo' && !executed)) throw fail('Solo se liquida una solicitud autorizada de un pasajero activo.',409);
    const [latestRevision] = (await client.query('select revision from liquidaciones_baja where solicitud_id=$1 order by revision desc limit 1',[requestId])).rows;
    if ((latestRevision?.revision||0)!==revision) throw fail('La liquidación cambió. Volvé a consultar sus revisiones.',409);
    const account = await accounts.summaryWithClient(client,pax.id);
    if (!account.cuenta) throw fail('La liquidación requiere una cuenta confirmada.',409);
    if (account.pagado_centavos!==pagadoCentavos || (executed?.saldo??account.saldo_centavos)!==saldoCentavos) {
      throw fail('El saldo o los pagos cambiaron. Volvé a consultar la cuenta antes de liquidar.',409);
    }
    if (retention+refund>BigInt(account.pagado_centavos)) throw fail('La retención y la devolución previstas superan lo efectivamente cobrado.');
    const row = (await client.query(`insert into liquidaciones_baja
      (id,solicitud_id,revision,clausula,valor_viaje_centavos,retencion_centavos,devolucion_centavos,
        cobrado_centavos,saldo_centavos,preparada_por,salida_al_preparar,dias_hasta_salida_al_preparar)
      select $1,s.id,$3,$4,$5,$6,$7,$8,$9,$10,salida.fecha_salida,
        salida.fecha_salida-(s.registrada_en at time zone 'America/Argentina/Cordoba')::date
      from solicitudes_baja s join pasajeros p on p.id=s.pasajero_id
      left join contingentes salida on salida.id=p.contingente_id where s.id=$2 returning *`,
      [id,requestId,revision+1,clause,String(tripValue),String(retention),String(refund),pagadoCentavos,saldoCentavos,actor])).rows[0];
    await audit(client,requestId,'preparar_liquidacion',actor);
    return {liquidacion:row,creada:true};
  });
}

async function latestWithdrawal(client,passengerId,requestId,liquidationId) {
  const pax = await passenger(client,passengerId,true);
  const request = (await client.query('select estado from solicitudes_baja where id=$1 and pasajero_id=$2 for update',[requestId,pax.id])).rows[0];
  if (!request) throw fail('No encontramos esa solicitud de baja.',404);
  if (request.estado!=='autorizada') throw fail('La solicitud debe estar autorizada.',409);
  const liquid = (await client.query('select * from liquidaciones_baja where solicitud_id=$1 order by revision desc limit 1',[requestId])).rows[0];
  if (liquid?.id!==liquidationId) throw fail('La revisión ya no está vigente. Volvé a consultar la liquidación.',409);
  return {pax,liquid};
}

async function currentAccount(client,pax,liquid,today) {
  const executed = await unsettled(client,liquid.solicitud_id);
  const account = await accounts.summaryWithClient(client,pax.id,today);
  if ((pax.estado!=='activo' && !executed) || !account.cuenta ||
      account.pagado_centavos!==String(liquid.cobrado_centavos) || (executed?.saldo??account.saldo_centavos)!==String(liquid.saldo_centavos)) {
    throw fail('El pasajero o la cuenta cambiaron. Revisá los importes antes de continuar.',409);
  }
  return account;
}

// Lo cobrado sin imputar ya está pagado: se descuenta de las cuotas vencidas.
function overdueDebt(account) {
  const debt = account.cuotas.filter(row=>row.estado==='vencida')
    .reduce((sum,row)=>sum+BigInt(row.pendiente_centavos),0n)-BigInt(account.sin_imputar_centavos);
  return String(debt>0n?debt:0n);
}

async function approve(passengerId,requestId,input,actor) {
  const id = input?.liquidacionId;
  if (!UUID.test(requestId||'') || !UUID.test(id||'') || input.autorizacionConfirmada!==true) {
    throw fail('Seleccioná la revisión y confirmá la autorización del dueño.');
  }
  const authority = description(input.autoridad,2,120,'Identificá al dueño que autorizó esta revisión.');
  return transaction(async client=>{
    const {pax,liquid} = await latestWithdrawal(client,passengerId,requestId,id);
    const prior = (await client.query('select * from aprobaciones_liquidacion_baja where liquidacion_id=$1',[id])).rows[0];
    if (prior) {
      if (prior.autoridad===authority && prior.aprobada_por===actor) return prior;
      throw fail('Esta revisión ya está aprobada.',409);
    }
    await currentAccount(client,pax,liquid);
    const row = (await client.query(`insert into aprobaciones_liquidacion_baja(liquidacion_id,autoridad,aprobada_por)
      values($1,$2,$3) returning *`,[id,authority,actor])).rows[0];
    await audit(client,requestId,'aprobar_liquidacion',actor);
    return row;
  });
}

async function execute(passengerId,requestId,input,actor) {
  const id = input?.liquidacionId;
  if (!UUID.test(requestId||'') || !UUID.test(id||'') || input.ejecucionConfirmada!==true) {
    throw fail('Confirmá la ejecución de la baja con la revisión aprobada.');
  }
  return transaction(async client=>{
    const {pax,liquid} = await latestWithdrawal(client,passengerId,requestId,id);
    const previous = (await client.query('select * from bajas_ejecutadas where solicitud_id=$1',[requestId])).rows[0];
    if (previous?.liquidacion_id) return previous;
    const approval = (await client.query('select 1 from aprobaciones_liquidacion_baja where liquidacion_id=$1',[id])).rows[0];
    if (!approval) throw fail('Primero registrá la aprobación de esta revisión.',409);
    const today=todayInCordoba();
    const account = await currentAccount(client,pax,liquid,today);
    if (previous) {
      const {rows:[settled]} = await client.query(`update bajas_ejecutadas set liquidacion_id=$2,devolucion_pendiente_centavos=$3
        where solicitud_id=$1 returning *`,[requestId,id,String(liquid.devolucion_centavos)]);
      await audit(client,requestId,'completar_liquidacion',actor);
      return settled;
    }
    const row = (await client.query(`insert into bajas_ejecutadas
      (solicitud_id,pasajero_id,liquidacion_id,saldo_cancelado_centavos,devolucion_pendiente_centavos,ejecutada_por,deuda_vencida_centavos)
      values($1,$2,$3,$4,$5,$6,$7) returning *`,
      [requestId,pax.id,id,account.saldo_centavos,String(liquid.devolucion_centavos),actor,overdueDebt(account)])).rows[0];
    await client.query("update pasajeros set estado='baja' where id=$1",[pax.id]);
    await audit(client,requestId,'ejecutar_baja',actor);
    if(accounts.automaticDelinquencyHistory()) await accounts.recordDelinquencyTransition(client,pax.id,today,account.mora);
    return row;
  });
}

// Cierra una solicitud autorizada que no se concretó. La decisión y las liquidaciones quedan como historial.
async function cancel(passengerId,requestId,input,actor) {
  if (!UUID.test(requestId||'')) throw fail('No encontramos esa solicitud de baja.',404);
  const reason = description(input?.motivo,3,2000,'Escribí el motivo de la cancelación (de 3 a 2.000 caracteres).');
  if (input.cancelacionConfirmada!==true) throw fail('Confirmá que la baja no se va a concretar.');
  return transaction(async client=>{
    const pax = await passenger(client,passengerId,true);
    const old = (await client.query('select * from solicitudes_baja where id=$1 and pasajero_id=$2 for update',[requestId,pax.id])).rows[0];
    if (!old) throw fail('No encontramos esa solicitud de baja.',404);
    if (old.estado==='cancelada' && old.cancelada_por===actor && old.cancelacion_motivo===reason) return old;
    if (old.estado!=='autorizada') throw fail('Solo se cancela una solicitud de baja autorizada.',409);
    if ((await client.query('select 1 from bajas_ejecutadas where solicitud_id=$1',[requestId])).rows.length) {
      throw fail('La baja ya se concretó: no se puede cancelar.',409);
    }
    const saved = (await client.query(`update solicitudes_baja set estado='cancelada',cancelada_por=$2,cancelada_en=now(),
      cancelacion_motivo=$3 where id=$1 returning *`,[requestId,actor,reason])).rows[0];
    await audit(client,requestId,'cancelar_solicitud',actor);
    return saved;
  });
}

module.exports = {accountSnapshot,overdueDebt,approvedLiquidation,writtenDocument,list,queue,open,decide,prepare,approve,execute,cancel};
