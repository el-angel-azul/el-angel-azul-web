const db = require('./db');
const accounts = require('./student-accounts');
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
  return (await db.getPool().query(`select s.* from solicitudes_baja s
    where pasajero_id=$1 order by registrada_en desc,id limit 100`,[passengerId])).rows;
}

async function queue(params) {
  const state = params.get('estado') || 'pendiente';
  const q = (params.get('q') || '').trim();
  const offset = Number(params.get('offset')||0);
  if (!['pendiente','autorizada','rechazada'].includes(state) || q.length>100 || !Number.isSafeInteger(offset) || offset<0 || offset>100000) {
    throw fail('Revisá los filtros de solicitudes.');
  }
  const limit = 20;
  const {rows} = await db.getPool().query(`select s.id,s.pasajero_id,s.estado,s.canal,s.registrada_en,
      per.nombre,per.apellido,co.nombre as colegio,c.codigo_contrato
    from solicitudes_baja s join pasajeros p on p.id=s.pasajero_id join personas per on per.id=p.persona_id
    left join grupos g on g.id=p.grupo_id left join colegios co on co.id=g.colegio_id
    left join contratos c on c.id=p.contrato_id
    where s.estado=$1 and ($2='' or concat_ws(' ',per.nombre,per.apellido,per.numero_documento,co.nombre,c.codigo_contrato) ilike '%'||$2||'%')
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
  const reason = description(input.motivo,3,2000,'Escribí el motivo del pedido (de 3 a 2.000 caracteres).');
  return transaction(async client=>{
    const pax = await passenger(client,passengerId,true);
    const existing = (await client.query('select * from solicitudes_baja where id=$1',[id])).rows[0];
    if (existing) {
      if (existing.pasajero_id===pax.id && existing.canal===canal && existing.motivo===reason && existing.registrada_por===actor) {
        return {solicitud:existing,creada:false};
      }
      throw fail('El identificador ya corresponde a otra solicitud.',409);
    }
    if (pax.estado!=='activo') throw fail('La solicitud requiere un pasajero activo.',409);
    const inserted = (await client.query(`insert into solicitudes_baja(id,pasajero_id,canal,motivo,registrada_por)
      values($1,$2,$3,$4,$5) on conflict do nothing returning *`,[id,pax.id,canal,reason,actor])).rows[0];
    if (!inserted) throw fail('Ya hay una solicitud de baja en trámite para este pasajero.',409);
    await audit(client,id,'registrar',actor);
    return {solicitud:inserted,creada:true};
  });
}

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
    const account = await accounts.summaryWithClient(client,pax.id);
    const snapshot = account.cuenta ? {
      moneda:account.cuenta.moneda,total_centavos:account.cuenta.total_centavos,
      pagado_centavos:account.pagado_centavos,saldo_centavos:account.saldo_centavos,
      saldo_favor_centavos:account.saldo_favor_centavos,mora:account.mora?.estado,
      vencido_centavos:String(account.cuotas.filter(q=>q.estado==='vencida').reduce((sum,q)=>sum+BigInt(q.pendiente_centavos),0n))
    } : {sin_cuenta:true};
    const saved = (await client.query(`update solicitudes_baja set estado=$2,decidida_por=$3,decidida_en=now(),
      nombre_autoriza=$4,decision=$5,cuenta_al_decidir=$6::jsonb where id=$1 returning *`,
      [id,input.estado,actor,authority,reason,JSON.stringify(snapshot)])).rows[0];
    await audit(client,id,input.estado==='autorizada'?'registrar_autorizacion':'registrar_rechazo',actor);
    return saved;
  });
}

module.exports = {list,queue,open,decide};
