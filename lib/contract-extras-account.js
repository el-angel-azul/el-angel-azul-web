// Cuenta de opcionales de un pasajero: lo que debe por cada uno, su financiación y su cobro.
// Es una deuda aparte de la del viaje. Los topes y la pertenencia también los controla la base (migración 0087).
const db = require('./db');
const {cents} = require('./student-accounts');
const {todayInCordoba} = require('./student-delinquency');
const ledger = require('./payments-ledger');
const {transaction} = require('./contract-extras');
const fail = (message,statusCode=400) => Object.assign(new Error(message),{statusCode});
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const MAX_CUOTAS = 24;
const uuid = (value,message) => {
  if (typeof value!=='string'||!UUID.test(value)) throw fail(message);
  return value.toLowerCase();
};
const validDate = value => typeof value==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(value)&&
  Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const databaseError = error => {
  throw error.constraint==='eaa_opcional'?fail(error.message,409):error;
};

// Los cobros se aplican a las cuotas en orden. Sin financiación hay una sola cuota, sin vencimiento.
function balance({precio_centavos,recargo_centavos,total_centavos,cuotas,pagado_centavos},{today,closed=false}) {
  const paid=BigInt(pagado_centavos);
  let left=paid;
  return {precio_centavos,recargo_centavos,total_centavos,pagado_centavos,
    saldo_centavos:closed?'0':String(BigInt(total_centavos)-paid),
    cuotas:(cuotas||[{numero:1,vencimiento:null,importe_centavos:total_centavos}]).map(row=>{
      const amount=BigInt(row.importe_centavos),applied=left<amount?left:amount;
      left-=applied;
      return {...row,pagado_centavos:String(applied),pendiente_centavos:closed?'0':String(amount-applied),
        estado:applied===amount?'pagada':closed?'cancelada':row.vencimiento&&row.vencimiento<today?'vencida':'pendiente'};
    })};
}

const EXTRAS = `select t.id,t.nombre,t.moneda,t.precio_centavos::text,coalesce(f.recargo_centavos,0)::text as recargo_centavos,
    coalesce(f.total_centavos,t.precio_centavos)::text as total_centavos,f.cuotas,coalesce(f.revision,0) as revision,
    cobrado_opcional(t.id)::text as pagado_centavos
  from opcionales_pasajero t left join lateral (select * from financiaciones_opcionales
    where opcional_pasajero_id=t.id order by revision desc limit 1) f on true
  where t.pasajero_id=$1 and t.anulado_en is null`;

async function passenger(client,id) {
  const {rows:[row]}=await client.query(`select p.id,p.estado,per.nombre,per.apellido from pasajeros p
    join personas per on per.id=p.persona_id join viajes v on v.id=p.viaje_id and v.categoria in ('estudiantil','mixto')
    where p.id=$1`,[id]);
  if (!row) throw fail('No encontramos ese pasajero.',404);
  return row;
}

async function read(passengerId) {
  const client=db.getPool();
  const person=await passenger(client,passengerId),baja=person.estado!=='activo',today=todayInCordoba();
  const {rows}=await client.query(EXTRAS+' order by t.created_at,t.id',[person.id]);
  const {rows:payments}=await client.query(`select id,opcional_pasajero_id,fecha::text,medio,estado,moneda,monto_centavos::text,
      moneda_recibida,recibido_centavos::text from pagos_manuales
    where pasajero_id=$1 and opcional_pasajero_id is not null order by fecha desc,created_at desc,id`,[person.id]);
  const opcionales=rows.map(row=>({id:row.id,nombre:row.nombre,moneda:row.moneda,revision:row.revision,
    ...balance(row,{today,closed:baja}),
    pagos:payments.filter(item=>item.opcional_pasajero_id===row.id).map(({opcional_pasajero_id,...item})=>item)}));
  return {pasajero:{id:person.id,nombre:person.nombre,apellido:person.apellido,baja},opcionales,
    // Qué se devuelve ante una baja no está decidido: lo pagado queda registrado y se avisa.
    devolucionADefinir:baja&&opcionales.some(row=>row.pagado_centavos!=='0')};
}

async function owned(client,passengerId,extraId) {
  const {rows:[row]}=await client.query(EXTRAS+' and t.id=$2',[passengerId,extraId]);
  if (!row) throw fail('Ese opcional no es de este pasajero.',404);
  return row;
}

// input.cuotas reparte lo que falta pagar. Lo ya pagado se conserva tal cual al principio del plan.
async function finance(passengerId,input,actor) {
  const id=uuid(input?.id,'Volvé a abrir la pantalla e intentá de nuevo.');
  const extraId=uuid(input.opcionalId,'Elegí un opcional.');
  const surcharge=/^0*(?:\.0*)?$/.test(String(input.recargo??''))?0:cents(input.recargo);
  if (!Array.isArray(input.cuotas)||!input.cuotas.length||input.cuotas.length>MAX_CUOTAS) {
    throw fail(`La financiación va de 1 a ${MAX_CUOTAS} cuotas.`);
  }
  const next=input.cuotas.map(row=>{
    if (!validDate(row?.vencimiento)) throw fail('Cada cuota necesita un vencimiento válido.');
    return {vencimiento:row.vencimiento,importe_centavos:String(cents(row.monto))};
  });
  if (next.some((row,index)=>index&&row.vencimiento<=next[index-1].vencimiento)) {
    throw fail('Los vencimientos van en orden y sin repetir fechas.');
  }
  return transaction(async client=>{
    await passenger(client,passengerId);
    await client.query('select id from opcionales_pasajero where id=$1 and pasajero_id=$2 for update',[extraId,passengerId]);
    const current=await owned(client,passengerId,extraId);
    const {rows:[prior]}=await client.query(`select opcional_pasajero_id,recargo_centavos::text,cuotas
      from financiaciones_opcionales where id=$1`,[id]);
    if (prior) {
      const tail=prior.cuotas.slice(-next.length).map(({vencimiento,importe_centavos})=>({vencimiento,importe_centavos}));
      if (prior.opcional_pasajero_id===extraId&&prior.recargo_centavos===String(surcharge)&&
          tail.length===next.length&&next.every((row,index)=>row.vencimiento===tail[index].vencimiento&&
            row.importe_centavos===tail[index].importe_centavos)) return {creado:false};
      throw fail('Esa financiación ya se guardó con otros datos. Volvé a consultarla.',409);
    }
    if (input.revision!==current.revision) throw fail('La financiación cambió. Volvé a consultarla.',409);
    const today=todayInCordoba(),total=BigInt(current.precio_centavos)+BigInt(surcharge);
    const kept=balance(current,{today}).cuotas.filter(row=>row.pagado_centavos!=='0')
      .map(row=>({vencimiento:row.vencimiento||today,importe_centavos:row.pagado_centavos}));
    const missing=total-BigInt(current.pagado_centavos);
    if (missing<=0n) throw fail('Este opcional ya está pagado: no queda nada para financiar.',409);
    if (next.reduce((sum,row)=>sum+BigInt(row.importe_centavos),0n)!==missing) {
      throw fail('Las cuotas tienen que sumar exactamente lo que falta pagar, con el recargo incluido.',409);
    }
    const cuotas=[...kept,...next].map((row,index)=>({numero:index+1,...row}));
    await client.query(`insert into financiaciones_opcionales
      (id,opcional_pasajero_id,revision,recargo_centavos,total_centavos,cuotas,actor_username)
      values($1,$2,$3,$4,$5,$6::jsonb,$7)`,[id,extraId,current.revision+1,surcharge,String(total),JSON.stringify(cuotas),actor]);
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
      values('pasajero',$1,'financiar_opcional',$2,$3::jsonb)`,
    [passengerId,actor,JSON.stringify({registroId:extraId,revision:current.revision+1})]);
    return {creado:true};
  }).catch(databaseError);
}

// Usa el libro y el turno abierto de la Caja: comprobante, arqueo, conciliación y anulación son los de siempre.
async function collect(passengerId,input,actor) {
  const extraId=uuid(input?.opcionalId,'Elegí un opcional.');
  const pool=db.getPool();
  await passenger(pool,passengerId);
  const extra=await owned(pool,passengerId,extraId);
  const {rows:[session]}=await pool.query(`select coalesce(
    (select caja_sesion_id from pagos_manuales where id=$1),
    (select id from caja_sesiones where cerrada_en is null)) as id`,[uuid(input.id,'Volvé a abrir la pantalla e intentá de nuevo.')]);
  if (!session.id) throw fail('Abrí Caja antes de cobrar un opcional.',409);
  return ledger.create({...input,pasajeroId:passengerId,cajaSesionId:session.id,concepto:'Opcional: '+extra.nombre},
    actor,false,true,{reglaFecha:true,opcionalId:extraId}).catch(databaseError);
}

module.exports={read,finance,collect,balance};
