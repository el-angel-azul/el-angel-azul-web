const db=require('./db');
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const SELECT=`select *,creada_en::text as fecha_operacion,
  creada_en < now()-interval '23 hours' as vencida from reenvios_ficha`;
const fail=(message,statusCode=400,newAttempt=false)=>Object.assign(new Error(message),{statusCode,nuevoIntentoRequerido:newAttempt});
const terminal=row=>['enviado','sin_configurar'].includes(row.estado);
const result=row=>({operacion_id:row.id,email_estado:row.estado,email_error:row.error||'',
  conservar_intento:!terminal(row)});

function check(row,fichaId,actor) {
  if(row.ficha_id!==fichaId || row.actor!==actor) throw fail('El intento ya corresponde a otra solicitud.',409);
  if(!terminal(row) && row.vencida) throw fail('El intento anterior venció. Confirmá un intento nuevo antes de reenviar.',409,true);
}
async function audit(client,row,action) {
  await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
    values('reenvio_ficha',$1,$2,$3,$4::jsonb)`,[row.id,action,row.actor,
    JSON.stringify({ficha_id:row.ficha_id,intentos:row.intentos})]);
}
async function updateFicha(client,row) {
  await client.query(`update fichas_adhesion f set email_estado=$2,email_error=$3,
      email_enviado_at=case when $2='enviado' then now() else email_enviado_at end
    where f.id=$1 and not exists(select 1 from reenvios_ficha posterior
      where posterior.ficha_id=f.id and (posterior.creada_en,posterior.id)>($4::timestamptz,$5::uuid))`,
    [row.ficha_id,row.estado,row.error,row.fecha_operacion,row.id]);
}
async function transaction(run) {
  const client=await db.getPool().connect();
  try {
    await client.query('BEGIN');
    const value=await run(client);
    await client.query('COMMIT');
    return value;
  } catch(error) {await client.query('ROLLBACK');throw error;}
  finally {client.release();}
}

async function reserve(id,fichaId,actor,hash,enabled) {
  return transaction(async client=>{
    await client.query('select pg_advisory_xact_lock(hashtext($1))',['reenvio_ficha:'+id]);
    const {rows:[previous]}=await client.query(SELECT+' where id=$1 for update',[id]);
    if(previous) {
      check(previous,fichaId,actor);
      if(!terminal(previous) && previous.firma_contenido!==hash) {
        throw fail('La ficha o el remitente cambiaron. Revisalos y confirmá un intento nuevo.',409,true);
      }
      return previous;
    }
    await client.query('select id from fichas_adhesion where id=$1 for update',[fichaId]);
    const {rows:[row]}=await client.query(`insert into reenvios_ficha(id,ficha_id,actor,firma_contenido,estado)
      values($1,$2,$3,$4,$5) returning *,creada_en::text as fecha_operacion`,
      [id,fichaId,actor,hash,enabled?'pendiente':'sin_configurar']);
    await audit(client,row,'solicitar');
    if(!enabled) await updateFicha(client,row);
    return row;
  });
}

async function resend(fichaId,input,actor,{configured,prepare,send}) {
  if(!UUID.test(fichaId||'') || !input || typeof input!=='object' || Array.isArray(input) ||
    Object.keys(input).some(key=>key!=='id') || !UUID.test(input.id||'')) {
    throw fail('Volvé a abrir la ficha para preparar el intento de reenvío.');
  }
  const id=input.id.toLowerCase();
  fichaId=fichaId.toLowerCase();
  try {
    const {rows:[previous]}=await db.getPool().query(SELECT+' where id=$1',[id]);
    if(previous) {
      check(previous,fichaId,actor);
      if(terminal(previous)) return result(previous);
    }
    const enabled=configured();
    if(previous && !enabled) return {...result(previous),email_estado:'sin_configurar'};
    const prepared=await prepare(enabled);
    const operation=await reserve(id,fichaId,actor,prepared.hash,enabled);
    if(terminal(operation)) return result(operation);
    return transaction(async client=>{
      const {rows:[row]}=await client.query(SELECT+' where id=$1 for update',[id]);
      check(row,fichaId,actor);
      if(terminal(row)) return result(row);
      if(row.firma_contenido!==prepared.hash) {
        throw fail('La ficha o el remitente cambiaron. Revisalos y confirmá un intento nuevo.',409,true);
      }
      let errorMessage=null;
      try {
        await send(prepared,'ficha-'+fichaId+'-reenvio-'+id);
      } catch(error) {
        errorMessage=typeof error.friendlyMessage==='string' && error.friendlyMessage.trim()
          ? error.friendlyMessage.trim().slice(0,500) : 'No se pudo confirmar el envío. Volvé a intentar con el mismo intento.';
      }
      const {rows:[saved]}=await client.query(`update reenvios_ficha set estado=$2,error=$3,
        intentos=intentos+1,actualizada_en=now(),enviada_en=case when $2='enviado' then now() end
        where id=$1 returning *,creada_en::text as fecha_operacion`,[id,errorMessage?'error':'enviado',errorMessage]);
      await updateFicha(client,saved);
      await audit(client,saved,errorMessage?'fallo':'enviado');
      return result(saved);
    });
  } catch(error) {
    if(error.code==='42P01') throw fail('Falta aplicar la migración de reenvíos para completar este intento.',503);
    throw error;
  }
}
module.exports={resend};
