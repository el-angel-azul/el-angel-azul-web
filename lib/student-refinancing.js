const db=require('./db');
const accounts=require('./student-accounts');
const { version }=require('./admin-write');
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
    from pasajeros p join viajes v on v.id=p.viaje_id and v.categoria='estudiantil'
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

async function audit(client,id,action,actor) {
  await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username)
    values('solicitud_refinanciacion',$1,$2,$3)`,[id,action,actor]);
}

async function queue(params) {
  const q=(params.get('q')||'').trim(),state=params.get('estado')||'pendiente';
  const offset=Number(params.get('offset')||0);
  if(q.length>100 || !['pendiente','autorizada','rechazada'].includes(state) ||
     !Number.isInteger(offset)||offset<0||offset>100000) throw fail('Revisá los filtros de refinanciación.');
  const {rows}=await db.getPool().query(`select s.id,s.pasajero_id,s.registrada_en,s.estado,
    pe.nombre,pe.apellido,c.codigo_contrato,co.nombre as colegio
    from solicitudes_refinanciacion s join pasajeros p on p.id=s.pasajero_id join personas pe on pe.id=p.persona_id
    left join contratos c on c.id=p.contrato_id left join grupos g on g.id=p.grupo_id
    left join colegios co on co.id=g.colegio_id
    where s.estado=$1 and ($2='' or concat_ws(' ',pe.nombre,pe.apellido,co.nombre,c.codigo_contrato) ilike '%'||$2||'%')
    order by s.registrada_en desc,s.id limit 41 offset $3`,[state,q,offset]);
  return {rows:rows.slice(0,40),next:rows.length>40?offset+40:null};
}

async function read(id,{includeOffer=false}={}) {
  return transaction(async client=>{
    const pax=await passenger(client,id);
    const {rows:solicitudes}=await client.query(`select * from solicitudes_refinanciacion
      where pasajero_id=$1 order by registrada_en desc,id limit 100`,[pax.id]);
    if (!includeOffer || pax.estado!=='activo' || !solicitudes.some(row=>row.estado==='pendiente')) return {solicitudes};
    const balance=await accounts.summaryWithClient(client,pax.id);
    return {solicitudes,oferta:balance.cuenta?{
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
        saldo_anterior_centavos:balance.saldo_centavos,nuevo_saldo_centavos:String(pending)};
    }
    const {rows:[saved]}=await client.query(`update solicitudes_refinanciacion set estado=$2,autoridad=$3,decision=$4,
      decidida_por=$5,decidida_en=now(),propuesta=$6::jsonb where id=$1 returning *`,
      [old.id,estado,authority,reason,actor,proposal?JSON.stringify(proposal):null]);
    await audit(client,old.id,estado,actor);
    return saved;
  });
}

module.exports={read,create,decide,queue};
