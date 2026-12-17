// Opcionales por contrato: catálogo y qué pasajero tomó cuál. No mueve dinero.
const db = require('./db');
const {cents} = require('./student-accounts');
const fail = (message,statusCode=400) => Object.assign(new Error(message),{statusCode});
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const uuid = (value,message) => {
  if (!UUID.test(value||'')) throw fail(message);
  return value.toLowerCase();
};

async function transaction(run) {
  const client=await db.getPool().connect();
  try {
    await client.query('BEGIN');
    const value=await run(client);
    await client.query('COMMIT');
    return value;
  } catch(error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

async function contract(client,id) {
  const {rows:[row]}=await client.query(`select c.id,c.codigo_contrato from contratos c
    join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto') where c.id=$1`,
  [uuid(id,'Contrato no válido.')]);
  if (!row) throw fail('No encontramos ese contrato estudiantil.',404);
  return row;
}

const audit = (client,entity,id,action,actor,detail) => client.query(`insert into eventos_administrativos
  (entidad,entidad_id,accion,actor_username,detalle) values($1,$2,$3,$4,$5::jsonb)`,
[entity,id,action,actor,JSON.stringify(detail)]);

// Las bajas se listan marcadas y no suman.
function totals(rows) {
  const byName=new Map();
  for (const {opcional,precio_centavos,baja} of rows) {
    if (baja) continue;
    const current=byName.get(opcional)||{cantidad:0,total:0n};
    byName.set(opcional,{cantidad:current.cantidad+1,total:current.total+BigInt(precio_centavos)});
  }
  const list=[...byName].sort(([a],[b])=>a.localeCompare(b,'es'));
  return {totales:list.map(([opcional,{cantidad,total}])=>({opcional,cantidad,total_centavos:String(total)})),
    total_centavos:String(list.reduce((sum,[,row])=>sum+row.total,0n))};
}

// access: take (contratar y anular), catalog (cargar y quitar opcionales con precio), totals (sumas de plata).
async function read(id,access) {
  const {take=false,catalog=false,totals:showTotals=true}=access;
  const pool=db.getPool();
  const contrato=await contract(pool,id);
  const {rows:catalogo}=await pool.query(`select id,nombre,precio_centavos::text from opcionales_contrato
    where contrato_id=$1 and activo order by lower(nombre),id`,[contrato.id]);
  const {rows:filas}=await pool.query(`select t.id,ci.numero as contrato_individual,per.apellido,per.nombre,
      t.nombre as opcional,t.precio_centavos::text,p.estado<>'activo' as baja
    from opcionales_pasajero t join opcionales_contrato o on o.id=t.opcional_id
    join pasajeros p on p.id=t.pasajero_id join personas per on per.id=p.persona_id
    left join contratos_individuales ci on ci.pasajero_id=p.id
    where o.contrato_id=$1 and t.anulado_en is null
    order by lower(per.apellido),lower(per.nombre),p.id,lower(t.nombre),t.id`,[contrato.id]);
  const {rows:pasajeros}=take?await pool.query(`select p.id,per.apellido,per.nombre,ci.numero as contrato_individual
    from pasajeros p join personas per on per.id=p.persona_id
    left join contratos_individuales ci on ci.pasajero_id=p.id
    where p.contrato_id=$1 and p.estado='activo' order by lower(per.apellido),lower(per.nombre),p.id`,[contrato.id]):{rows:[]};
  const sums=totals(filas);
  // Sin totales de plata solo queda cuántos tomó cada opcional.
  const summary=showTotals?sums:{totales:sums.totales.map(({opcional,cantidad})=>({opcional,cantidad}))};
  return {contrato,catalogo,filas,...summary,pasajeros,puedeEditar:take,puedeEditarCatalogo:catalog,sinTotales:!showTotals};
}

async function add(id,input,actor) {
  const nombre=typeof input?.nombre==='string'?input.nombre.trim():'';
  if (!nombre||nombre.length>120) throw fail('Escribí el nombre del opcional, hasta 120 caracteres.');
  const price=cents(input.precio);
  return transaction(async client=>{
    const target=await contract(client,id);
    const {rows:[opcional]}=await client.query(`insert into opcionales_contrato(contrato_id,nombre,precio_centavos,actor_username)
      values($1,$2,$3,$4) returning id,nombre,precio_centavos::text`,[target.id,nombre,price,actor]);
    await audit(client,'contrato_grupal',target.id,'alta_opcional',actor,{opcionalId:opcional.id});
    return {creada:true,opcional};
  }).catch(error=>{
    if (error.code==='23505') throw fail('Ese opcional ya está cargado en el contrato.',409);
    throw error;
  });
}

async function deactivate(id,input,actor) {
  const extraId=uuid(input?.opcionalId,'Elegí un opcional.');
  return transaction(async client=>{
    const target=await contract(client,id);
    const {rows:[current]}=await client.query(`select activo from opcionales_contrato
      where id=$1 and contrato_id=$2 for update`,[extraId,target.id]);
    if (!current) throw fail('Ese opcional no es de este contrato.',404);
    if (!current.activo) return {desactivada:false};
    await client.query('update opcionales_contrato set activo=false where id=$1',[extraId]);
    await audit(client,'contrato_grupal',target.id,'desactivar_opcional',actor,{opcionalId:extraId});
    return {desactivada:true};
  });
}

async function take(id,input,actor) {
  const takenId=uuid(input?.id,'Volvé a abrir la pantalla e intentá de nuevo.');
  const extraId=uuid(input?.opcionalId,'Elegí un opcional.');
  const passengerId=uuid(input?.pasajeroId,'Elegí un pasajero.');
  return transaction(async client=>{
    const target=await contract(client,id);
    const {rows:[passenger]}=await client.query('select contrato_id,estado from pasajeros where id=$1 for update',[passengerId]);
    const {rows:[previous]}=await client.query('select opcional_id,pasajero_id,anulado_en from opcionales_pasajero where id=$1',[takenId]);
    if (previous) {
      if (previous.opcional_id===extraId&&previous.pasajero_id===passengerId&&!previous.anulado_en) return {creada:false};
      throw fail('Ese registro ya se usó. Volvé a consultar antes de cargarlo de nuevo.',409);
    }
    if (passenger?.contrato_id!==target.id||passenger.estado!=='activo') throw fail('Elegí un pasajero activo de este contrato.',409);
    const {rows:[extra]}=await client.query(`select nombre,precio_centavos,moneda from opcionales_contrato
      where id=$1 and contrato_id=$2 and activo for share`,[extraId,target.id]);
    if (!extra) throw fail('Ese opcional no está vigente en este contrato.',409);
    await client.query(`insert into opcionales_pasajero(id,opcional_id,pasajero_id,nombre,precio_centavos,moneda,actor_username)
      values($1,$2,$3,$4,$5,$6,$7)`,[takenId,extraId,passengerId,extra.nombre,extra.precio_centavos,extra.moneda,actor]);
    await audit(client,'pasajero',passengerId,'contratar_opcional',actor,{opcionalId:extraId});
    return {creada:true};
  }).catch(error=>{
    if (error.code==='23505') throw fail('El pasajero ya tiene ese opcional.',409);
    throw error;
  });
}

async function annul(id,input,actor) {
  const takenId=uuid(input?.id,'Elegí qué opcional anular.');
  const reason=typeof input?.motivo==='string'?input.motivo.trim():'';
  if (reason.length<3||reason.length>500) throw fail('Escribí el motivo de la anulación.');
  return transaction(async client=>{
    const target=await contract(client,id);
    const {rows:[current]}=await client.query(`select t.pasajero_id,t.anulado_en from opcionales_pasajero t
      join opcionales_contrato o on o.id=t.opcional_id where t.id=$1 and o.contrato_id=$2 for update of t`,[takenId,target.id]);
    if (!current) throw fail('No encontramos ese opcional en el contrato.',404);
    if (current.anulado_en) return {anulada:false};
    await client.query('update opcionales_pasajero set anulado_en=now(),anulado_por=$2,motivo_anulacion=$3 where id=$1',
      [takenId,actor,reason]);
    await audit(client,'pasajero',current.pasajero_id,'anular_opcional',actor,{registroId:takenId});
    return {anulada:true};
  });
}

module.exports={read,add,deactivate,take,annul};
