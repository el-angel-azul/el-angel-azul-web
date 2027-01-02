const db=require('./db');
const accounts=require('./student-accounts');
const {todayInCordoba}=require('./student-delinquency');
const { version }=require('./admin-write');
const {personMatches}=require('./search-fold');
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});

function validateId(id) {
  if (typeof id!=='string'||!UUID.test(id)) throw fail('Identificador de refinanciación inválido.');
  return id.toLowerCase();
}

function text(value,max,message) {
  const cleaned=typeof value==='string'?value.trim():'';
  if(cleaned.length<3||cleaned.length>max) throw fail(message);
  return cleaned;
}

async function transaction(run,readOnly=false) {
  const client=await db.getPool().connect();
  try{
    await client.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');
    const result=await run(client);
    await client.query('COMMIT');
    return result;
  } catch(error){
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

async function passenger(client,id,lock=false) {
  const {rows:[row]}=await client.query(`select p.id,p.estado,p.contrato_id
    from pasajeros p join viajes v on v.id=p.viaje_id and v.categoria in ('estudiantil','mixto')
    where p.id=$1`+(lock?' for update of p':''),[validateId(id)]);
  if(!row) throw fail('No encontramos ese pasajero estudiantil.',404);
  return row;
}

async function offeredPlans(client,contract,lock=false,planId=null) {
  return (await client.query(`select p.id,p.nombre,p.cuotas,cp.version,cp.total_centavos::text,
    cp.cronograma,cp.condiciones from planes_pago p join condiciones_planes cp on cp.plan_id=p.id
    join contratos c on c.id=p.contrato_id and c.estado='activo'
    where p.contrato_id=$1 and p.activo and ($2::uuid is null or p.id=$2) order by p.nombre,p.id`+
    (lock?' for share of p,cp,c':''),[contract,planId])).rows;
}

async function accountFingerprint(client,passengerId,account) {
  const {rows}=await client.query(`select id from pagos_manuales
    where pasajero_id=$1 and moneda=$2 and estado='confirmado' order by id`,[passengerId,account.moneda]);
  return version({cuenta:account.id,pagos:rows.map(row=>row.id)});
}

async function audit(client,id,action,actor) {
  await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username)
    values('solicitud_refinanciacion',$1,$2,$3)`,[id,action,actor]);
}

async function queue(params) {
  const q=(params.get('q')||'').trim(),state=params.get('estado')||'pendiente';
  const offset=Number(params.get('offset')||0);
  if(q.length>100 || !['pendiente','autorizada','rechazada','aplicada','reemplazada'].includes(state) ||
     !Number.isInteger(offset)||offset<0||offset>100000) throw fail('Revisá los filtros de refinanciación.');
  const {rows}=await db.getPool().query(`select s.id,s.pasajero_id,s.registrada_en,s.estado,
    pe.nombre,pe.apellido,c.codigo_contrato,co.nombre as colegio
    from solicitudes_refinanciacion s join pasajeros p on p.id=s.pasajero_id join personas pe on pe.id=p.persona_id
    left join contratos c on c.id=p.contrato_id left join grupos g on g.id=p.grupo_id
    left join colegios co on co.id=g.colegio_id
    left join contratos_individuales ci on ci.pasajero_id=p.id left join clientes_estudiantiles ce on ce.persona_id=p.persona_id
    where s.estado=$1 and ($2='' or ${personMatches('$2',{nombre:'pe.nombre',apellido:'pe.apellido',documento:'pe.numero_documento',otros:['co.nombre','c.codigo_contrato','ci.numero','ce.numero']})})
    order by s.registrada_en desc,s.id limit 41 offset $3`,[state,q,offset]);
  return {rows:rows.slice(0,40),next:rows.length>40?offset+40:null};
}

async function read(id,{includeOffer=false}={}) {
  return transaction(async client=>{
    const pax=await passenger(client,id);
    const {rows:solicitudes}=await client.query(`select r.*,c.revision_cuenta,c.created_at as aplicada_en from solicitudes_refinanciacion r
      left join cuentas_pasajeros c on c.refinanciacion_id=r.id
      where r.pasajero_id=$1 order by r.registrada_en desc,r.id limit 100`,[pax.id]);
    const {rows:historial}=await client.query(`select c.revision_cuenta,c.plan_nombre,c.total_centavos::text,
      c.created_at,coalesce(jsonb_agg(to_jsonb(q) order by q.numero),'[]'::jsonb) as cuotas
      from cuentas_pasajeros c join cuentas_pasajeros_vigentes vigente on vigente.pasajero_id=c.pasajero_id
      cross join lateral (
        select cuota.numero,cuota.concepto,cuota.vencimiento::text,cuota.monto_centavos::text,
          (cuota.credito_arrastrado_centavos+coalesce(sum(i.monto_centavos) filter (where p.estado='confirmado'),0))::text as acreditado_centavos
        from cuotas_pasajeros cuota left join imputaciones_pagos i on i.cuota_id=cuota.id
        left join pagos_manuales p on p.id=i.pago_id where cuota.cuenta_id=c.id group by cuota.id
      ) q where c.pasajero_id=$1 and c.revision_cuenta<vigente.revision_cuenta
      group by c.id order by c.revision_cuenta desc limit 30`,[pax.id]);
    const authorized=solicitudes.find(row=>row.estado==='autorizada'&&row.propuesta?.huella_cuenta);
    if(authorized) {
      const {rows:[account]}=await client.query('select id,moneda from cuentas_pasajeros_vigentes where pasajero_id=$1',[pax.id]);
      authorized.cuenta_cambio=!account||authorized.propuesta.huella_cuenta!==await accountFingerprint(client,pax.id,account);
    }
    if (!includeOffer || pax.estado!=='activo' || !solicitudes.some(row=>row.estado==='pendiente')) return {solicitudes,historial};
    const balance=await accounts.summaryWithClient(client,pax.id);
    return {solicitudes,historial,oferta:balance.cuenta?{
      pagado_centavos:balance.pagado_centavos,saldo_centavos:balance.saldo_centavos,
      planes:(await offeredPlans(client,pax.contrato_id)).map(plan=>({...plan,huella:version(plan)}))
    }:null};
  },true);
}

async function create(id,input,actor) {
  const requestId=validateId(input?.id);
  const reason=text(input.motivo,2000,'Ingresá el motivo conversado con la familia.');
  return transaction(async client=>{
    const pax=await passenger(client,id,true);
    const prior=(await client.query('select * from solicitudes_refinanciacion where id=$1',[requestId])).rows[0];
    if(prior) {
      if(prior.pasajero_id===pax.id&&prior.motivo===reason&&prior.registrada_por===actor) return {solicitud:prior,creada:false};
      throw fail('La solicitud ya corresponde a otra operación.',409);
    }
    if(pax.estado!=='activo'||!(await accounts.summaryWithClient(client,pax.id)).cuenta) {
      throw fail('La refinanciación requiere una inscripción activa con cuenta confirmada.',409);
    }
    const {rows:[row]}=await client.query(`insert into solicitudes_refinanciacion(id,pasajero_id,motivo,registrada_por)
      values($1,$2,$3,$4) on conflict do nothing returning *`,[requestId,pax.id,reason,actor]);
    if(!row) throw fail('Ya hay una solicitud de refinanciación en trámite.',409);
    await audit(client,requestId,'registrar',actor);
    return {solicitud:row,creada:true};
  });
}

async function decide(id,requestId,input,actor) {
  const {estado,confirmada}=input||{};
  const authority=text(input?.autoridad,120,'Identificá a quien autorizó la decisión.');
  const reason=text(input?.decision,2000,'Ingresá el detalle de la decisión.');
  if (!['autorizada','rechazada'].includes(estado)||confirmada!==true) throw fail('Confirmá la decisión comunicada por el dueño.');
  return transaction(async client=>{
    const pax=await passenger(client,id,true);
    const old=(await client.query('select * from solicitudes_refinanciacion where id=$1 and pasajero_id=$2 for update',
      [validateId(requestId),pax.id])).rows[0];
    if(!old) throw fail('No encontramos esa solicitud.',404);
    if(old.estado!=='pendiente') {
      const samePlan=estado==='rechazada'||(old.propuesta?.plan.id===input.planId&&old.propuesta?.huella===input.huella&&
        old.propuesta?.pagado_centavos===input.pagadoCentavos&&old.propuesta?.saldo_anterior_centavos===input.saldoCentavos);
      if (old.estado===estado&&old.autoridad===authority&&old.decision===reason&&old.decidida_por===actor&&samePlan) return old;
      throw fail('La decisión ya quedó registrada.',409);
    }
    let proposal=null;
    if(estado==='autorizada') {
      const balance=await accounts.summaryWithClient(client,pax.id);
      if(pax.estado!=='activo'||!balance.cuenta) throw fail('La cuenta ya no está disponible para refinanciar.',409);
      const [plan]=await offeredPlans(client,pax.contrato_id,true,validateId(input.planId));
      if(!plan||version(plan)!==input.huella||balance.pagado_centavos!==input.pagadoCentavos||
        balance.saldo_centavos!==input.saldoCentavos) throw fail('El plan o la cuenta cambió. Volvé a consultar antes de autorizar.',409);
      const pending=BigInt(plan.total_centavos)-BigInt(balance.pagado_centavos);
      if(pending<=0n) throw fail('El precio actualizado debe superar lo ya cobrado para preparar cuotas pendientes.',409);
      proposal={plan,huella:input.huella,pagado_centavos:balance.pagado_centavos,
        saldo_anterior_centavos:balance.saldo_centavos,nuevo_saldo_centavos:String(pending),
        huella_cuenta:await accountFingerprint(client,pax.id,balance.cuenta)};
    }
    const {rows:[saved]}=await client.query(`update solicitudes_refinanciacion set estado=$2,autoridad=$3,decision=$4,
      decidida_por=$5,decidida_en=now(),propuesta=$6::jsonb where id=$1 returning *`,
      [old.id,estado,authority,reason,actor,proposal?JSON.stringify(proposal):null]);
    await audit(client,old.id,estado,actor);
    return saved;
  });
}

async function apply(id,requestId,input,actor) {
  if (input?.confirmada!==true) throw fail('Confirmá la aplicación del plan autorizado.');
  return transaction(async client=>{
    const pax=await passenger(client,id,true);
    const {rows:[request]}=await client.query(`select * from solicitudes_refinanciacion
      where id=$1 and pasajero_id=$2 for update`,[validateId(requestId),pax.id]);
    if (!request) throw fail('No encontramos esa solicitud.',404);
    if (request.estado==='aplicada') {
      const {rows:[prior]}=await client.query('select id,revision_cuenta from cuentas_pasajeros where refinanciacion_id=$1',[request.id]);
      return {...prior,creada:false};
    }
    if (request.estado!=='autorizada'||pax.estado!=='activo') throw fail('La refinanciación requiere una autorización y una inscripción activa.',409);
    const today=todayInCordoba();
    const balance=await accounts.summaryWithClient(client,pax.id,today);
    const proposal=request.propuesta;
    if (!balance.cuenta || balance.pagado_centavos!==proposal.pagado_centavos ||
        balance.saldo_centavos!==proposal.saldo_anterior_centavos ||
        (proposal.huella_cuenta&&proposal.huella_cuenta!==await accountFingerprint(client,pax.id,balance.cuenta))) {
      throw fail('La cuenta cambió después de la autorización. Revisá la propuesta.',409);
    }
    const {plan}=proposal;
    const nextRevision=balance.cuenta.revision_cuenta+1;
    const {rows:[next]}=await client.query(`insert into cuentas_pasajeros
      (pasajero_id,plan_id,contrato_id,plan_version,moneda,total_centavos,cronograma,condiciones,
       actor_username,revision_cuenta,refinanciacion_id)
      values($1,$2,$3,$4,'ARS',$5,$6::jsonb,$7,$8,$9,$10) returning id,revision_cuenta`,
      [pax.id,plan.id,pax.contrato_id,plan.version,plan.total_centavos,JSON.stringify(plan.cronograma),
        plan.condiciones,actor,nextRevision,request.id]);
    let credit=BigInt(proposal.pagado_centavos);
    for (const item of plan.cronograma) {
      const amount=BigInt(item.monto_centavos);
      const applied=credit<amount?credit:amount;
      await client.query(`insert into cuotas_pasajeros
        (cuenta_id,numero,concepto,vencimiento,monto_centavos,credito_arrastrado_centavos)
        values($1,$2,$3,$4,$5,$6)`,[next.id,item.numero,item.concepto,item.vencimiento,String(amount),String(applied)]);
      credit-=applied;
    }
    await client.query(`insert into pagos_arrastrados_refinanciacion(cuenta_id,pago_id)
      select $1,id from pagos_manuales where pasajero_id=$2 and moneda='ARS' and estado='confirmado'`,[next.id,pax.id]);
    await client.query("update solicitudes_refinanciacion set estado='aplicada' where id=$1",[request.id]);
    await audit(client,request.id,'aplicar',actor);
    if(accounts.automaticDelinquencyHistory()) await accounts.recordDelinquencyTransition(client,pax.id,today,balance.mora);
    return {...next,creada:true};
  });
}

async function replaceAuthorization(id,requestId,input,actor) {
  if (input?.confirmada!==true) throw fail('Confirmá que se volverá a consultar la propuesta con el dueño.');
  const successor=validateId(input.id);
  const reason=text(input.motivo,2000,'Ingresá el motivo por el que se revisa la autorización.');
  return transaction(async client=>{
    const pax=await passenger(client,id,true);
    const {rows:[prior]}=await client.query(`select * from solicitudes_refinanciacion
      where id=$1 and pasajero_id=$2 for update`,[validateId(requestId),pax.id]);
    if (!prior) throw fail('No encontramos esa solicitud.',404);
    if (prior.estado==='reemplazada'&&prior.reemplazada_por_id===successor&&
        prior.motivo_reemplazo===reason&&prior.reemplazo_actor===actor) return {id:successor,creada:false};
    if (prior.estado!=='autorizada'||pax.estado!=='activo'||prior.id===successor) {
      throw fail('Solo se puede revisar una autorización de una cuenta activa que todavía no se aplicó.',409);
    }
    await client.query(`update solicitudes_refinanciacion set estado='reemplazada',reemplazada_por_id=$2,
      motivo_reemplazo=$3,reemplazo_actor=$4,reemplazada_en=now() where id=$1`,[prior.id,successor,reason,actor]);
    const {rows:[row]}=await client.query(`insert into solicitudes_refinanciacion(id,pasajero_id,motivo,registrada_por)
      values($1,$2,$3,$4) on conflict do nothing returning id`,[successor,pax.id,prior.motivo,actor]);
    if (!row) throw fail('La solicitud nueva ya corresponde a otra operación.',409);
    await audit(client,prior.id,'reemplazar_autorizacion',actor);
    await audit(client,row.id,'registrar',actor);
    return {id:row.id,creada:true};
  });
}

async function appliedRecord(id,requestId) {
  const {rows:[row]}=await db.getPool().query(`select s.id,s.autoridad,s.decision,s.decidida_por,s.decidida_en,s.propuesta,
    next.revision_cuenta,next.created_at as aplicada_en,next.actor_username as aplicada_por,
    previous.plan_nombre as plan_anterior,concat_ws(' ',pe.nombre,pe.apellido) as nombre_completo,c.codigo_contrato
    from solicitudes_refinanciacion s join pasajeros p on p.id=s.pasajero_id join personas pe on pe.id=p.persona_id
    join cuentas_pasajeros next on next.refinanciacion_id=s.id and next.pasajero_id=p.id
    left join cuentas_pasajeros previous on previous.pasajero_id=p.id and previous.revision_cuenta=next.revision_cuenta-1
    left join contratos c on c.id=next.contrato_id
    where s.id=$1 and p.id=$2 and s.estado='aplicada'`,[validateId(requestId),validateId(id)]);
  if(!row) throw fail('No encontramos esa refinanciación aplicada.',404);
  return row;
}

module.exports={read,create,decide,queue,apply,replaceAuthorization,appliedRecord};
