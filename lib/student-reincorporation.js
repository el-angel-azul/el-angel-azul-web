// Reincorporación al precio vigente (migración 0085): deuda = monto vigente menos lo ya pagado,
// en cuotas nuevas. Primero se simula; al grabar se crea una versión nueva de la cuenta.
// También es el camino para volver después de una baja (0091): la vuelta apunta a la baja que revierte,
// la deuda de esa baja no se suma y lo que ya se devolvió no cuenta como pagado.
const db=require('./db');
const accounts=require('./student-accounts');
const surcharge=require('./installment-surcharge');
const {priceInForce}=require('./contract-registry');
const {todayInCordoba}=require('./student-delinquency');
const {version}=require('./admin-write');
const {readOnly}=require('./admin-access');
const {BENEFIT_DEPARTURE_DATE_SQL}=require('./student-benefits');

const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const MAX_QUOTAS=23; // La cuenta admite 24 y una es «Pagos anteriores».
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});

// Atención solo consulta. Los perfiles Total, Caja y Administración llegan con el rol que
// les toca en esta pantalla (admin o atencion, lib/admin-access.js) y su perfil propio en «perfil».
function canRecord(session) {
  return ['admin','atencion'].includes(session.role) && !readOnly(session);
}

async function transaction(run,readOnly=false) {
  const client=await db.getPool().connect();
  try {
    await client.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');
    const result=await run(client);
    await client.query('COMMIT');
    return result;
  } catch(error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

const weekday=(year,month,day)=>{
  const date=new Date(Date.UTC(year,month,day));
  if(date.getUTCDay()===6) date.setUTCDate(date.getUTCDate()+2);
  if(date.getUTCDay()===0) date.setUTCDate(date.getUTCDate()+1);
  return date.toISOString().slice(0,10);
};

// Cuotas los días 15 (corridas al lunes si caen en fin de semana) hasta el mes anterior al viaje,
// en múltiplos de $5 y con la diferencia al final. Todo se puede editar antes de grabar.
function proposeSchedule({saldo,hoy,viaje,cuotas=null,segundoDia=null,recargoCentavos=null,recargoGeneral=0n}) {
  const [year,month,day]=hoy.split('-').map(Number);
  const first=year*12+month-1+(day<15?0:1);
  const until=viaje?Number(viaje.slice(0,4))*12+Number(viaje.slice(5,7))-1:first+1;
  const count=cuotas??Math.min(MAX_QUOTAS,Math.max(1,until-first));
  if(!Number.isInteger(count)||count<1||count>MAX_QUOTAS) throw fail(`La cantidad de cuotas va entre 1 y ${MAX_QUOTAS}.`);
  const n=BigInt(count);
  const base=saldo/n/500n*500n||saldo/n;
  if(!base) throw fail('El saldo es muy chico: elegí menos cuotas.');
  if(recargoCentavos!==null&&segundoDia===null) throw fail('Para cargar un recargo indicá el día del segundo vencimiento.');
  if(segundoDia!==null&&(!Number.isInteger(segundoDia)||segundoDia<1||segundoDia>28)) throw fail('El día del segundo vencimiento va de 1 a 28.');
  return Array.from({length:count},(_,i)=>{
    const y=Math.floor((first+i)/12),m=(first+i)%12;
    const row={concepto:`Reincorporación ${i+1}/${count}`,vencimiento:weekday(y,m,15),
      monto_centavos:String(i===count-1?saldo-base*(n-1n):base)};
    if(segundoDia===null) return recargoGeneral
      ?{...row,segundo_vencimiento:surcharge.secondDue(row.vencimiento),recargo_segundo_centavos:String(recargoGeneral)}:row;
    const second=weekday(y,m,segundoDia);
    if(second<=row.vencimiento) throw fail('El segundo vencimiento tiene que ser posterior al primero.');
    return {...row,segundo_vencimiento:second,recargo_segundo_centavos:String(recargoCentavos??recargoGeneral)};
  });
}

async function passenger(client,id,lock=false) {
  if(typeof id!=='string'||!UUID.test(id)) throw fail('Pasajero no válido.');
  const {rows:[row]}=await client.query(`select p.id,p.estado,p.contrato_id,v.fecha_salida::text,
      coalesce(ct.fecha_salida::text,${BENEFIT_DEPARTURE_DATE_SQL}) as salida,ct.cerrado_at is not null as salida_cerrada
    from pasajeros p join viajes v on v.id=p.viaje_id and v.categoria in ('estudiantil','mixto')
    left join contingentes ct on ct.id=p.contingente_id
    left join condiciones_contratos_firmados f on f.contrato_id=p.contrato_id
    where p.id=$1`+(lock?' for update of p':''),[id]);
  if(!row) throw fail('No encontramos ese pasajero estudiantil.',404);
  return row;
}

// «septiembre u octubre» o «SEP/OCT»: vale el primer mes que se nombra.
function firstMonth(text) {
  const name=/\b(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)/i.exec(text)?.[1].toLowerCase().replace('set','sep');
  return name?['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'].indexOf(name)+1:null;
}

// Precio vigente del contrato según el registro (0083). Bloquear la fila frena un cambio de precio en el medio.
async function registryPrice(client,contractId,today,lock=false) {
  const {rows:[row]}=await client.query(`select r.id,r.mes,r.mes_texto,
      coalesce(v.anio,substring(v.destino from '20[0-9]{2}')::int,r.anio) as anio
    from registro_contratos r join contratos c on c.id=r.contrato_id join viajes v on v.id=c.viaje_id
    where r.contrato_id=$1`+(lock?' for share of r':''),[contractId]);
  if(!row) return {viaje:null,precio:null};
  const {rows:[latest]}=await client.query('select tramos from registro_precios where registro_id=$1 order by revision desc limit 1',[row.id]);
  const month=row.mes||firstMonth(row.mes_texto);
  return {viaje:row.anio&&month?`${row.anio}-${String(month).padStart(2,'0')}-01`:null,
    precio:priceInForce(latest?.tramos||[],today)};
}

async function currentWithdrawal(client,pax) {
  if(pax.estado!=='baja') return null;
  const {rows:[row]}=await client.query(`select b.solicitud_id,b.ejecutada_en,b.deuda_vencida_centavos::text,
      coalesce(d.monto_centavos,0)::text as devuelto_centavos,
      case when d.solicitud_id is null then b.devolucion_pendiente_centavos else 0 end::text as por_entregar_centavos
    from bajas_vigentes b left join caja_devoluciones d using(solicitud_id) where b.pasajero_id=$1`,[pax.id]);
  return row||null;
}

// Lo que se acredita al volver: todo lo pagado, también lo retenido, menos lo que ya se devolvió.
const credited=(balance,baja)=>BigInt(balance.pagado_centavos??0)-BigInt(baja?.devuelto_centavos??0);

async function blocker(client,pax,account,baja,today,viaje) {
  if(pax.estado==='baja') {
    if(!baja) return 'El pasajero figura de baja sin una baja ejecutada en el sistema: lo resuelve Administración.';
    if(baja.por_entregar_centavos!=='0') return 'La baja tiene una devolución aprobada sin entregar: primero registrala en Caja y después reincorporá.';
    // Si solo se conoce el mes del viaje, vale hasta que ese mes termine.
    if(pax.salida_cerrada||(pax.salida?pax.salida<=today:viaje&&viaje.slice(0,7)<today.slice(0,7))) return 'El viaje ya salió: no se puede volver después de la baja.';
  } else if(pax.estado!=='activo') return 'La reincorporación requiere una inscripción activa.';
  if(!account) return 'El pasajero todavía no tiene una cuenta confirmada.';
  const {rows:[state]}=await client.query(`select
      exists(select 1 from contratos where id=$2 and id=$3 and estado='activo') as contrato,
      exists(select 1 from solicitudes_refinanciacion where pasajero_id=$1 and estado in ('pendiente','autorizada')) as refinanciacion,
      exists(select 1 from solicitudes_baja s where s.pasajero_id=$1 and s.estado in ('pendiente','autorizada')
        and not exists(select 1 from bajas_ejecutadas b where b.solicitud_id=s.id)) as baja`,
    [pax.id,pax.contrato_id,account.contrato_id]);
  if(!state.contrato) return 'El contrato de la cuenta tiene que estar activo y ser el del pasajero.';
  if(state.refinanciacion) return 'Hay una refinanciación abierta: cerrala antes de reincorporar.';
  if(state.baja) return 'Hay una solicitud de baja abierta: resolvela antes de reincorporar.';
  return null;
}

// Todo lo que define una reincorporación hoy. La huella cambia si cambian la cuenta, los cobros o el precio.
async function quote(client,passengerId,manual,lock=false) {
  const today=todayInCordoba();
  const pax=await passenger(client,passengerId,lock);
  const balance=await accounts.summaryWithClient(client,pax.id,today);
  const baja=await currentWithdrawal(client,pax);
  const {precio,viaje}=await registryPrice(client,pax.contrato_id,today,lock);
  const blocked=await blocker(client,pax,balance.cuenta,baja,today,viaje);
  if(blocked) throw fail(blocked,409);
  if(!precio&&!manual) throw fail('Este contrato no tiene precio vigente: escribí el monto acordado.');
  const total=BigInt(precio?precio.centavos:accounts.cents(manual));
  const paid=credited(balance,baja);
  if(total<=paid) throw fail('Lo pagado iguala o supera el monto vigente: lo resuelve Administración.',409);
  const {rows:payments}=await client.query(`select id from pagos_viaje
    where pasajero_id=$1 and moneda=$2 and estado='confirmado' order by id`,[pax.id,balance.cuenta.moneda]);
  return {pax,balance,baja,today,total,paid,saldo:total-paid,viaje:pax.fecha_salida||viaje,
    origen:precio?'tramo':'manual',desde:precio?.desde??null,
    huella:version({cuenta:balance.cuenta.id,total:String(total),desde:precio?.desde??null,pagos:payments.map(row=>row.id),paid:String(paid),baja:baja?.solicitud_id})};
}

async function read(passengerId,session) {
  return transaction(async client=>{
    const pax=await passenger(client,passengerId);
    const {rows:historial}=await client.query(`select r.id,r.creada_en,r.actor,r.motivo,r.monto_origen,
      r.monto_vigente_centavos::text,r.pagado_centavos::text,r.saldo_centavos::text,r.baja_revertida_id is not null as volvio_de_baja,c.revision_cuenta
      from reincorporaciones r join cuentas_pasajeros c on c.reincorporacion_id=r.id
      where r.pasajero_id=$1 order by c.revision_cuenta desc`,[pax.id]);
    if(!canRecord(session)) return {puedeGrabar:false,historial};
    const today=todayInCordoba();
    const balance=await accounts.summaryWithClient(client,pax.id,today);
    const {precio,viaje}=await registryPrice(client,pax.contrato_id,today);
    const baja=await currentWithdrawal(client,pax);
    return {puedeGrabar:true,historial,contexto:{
      bloqueo:await blocker(client,pax,balance.cuenta,baja,today,viaje),baja,
      precio,viaje:pax.fecha_salida||viaje,
      pagado_centavos:String(credited(balance,baja)),
      mora:balance.mora?.estado??null
    }};
  },true);
}

const integer=(params,name)=>params.get(name)?Number(params.get(name)):null;

async function simulate(passengerId,params) {
  return transaction(async client=>{
    const current=await quote(client,passengerId,params.get('monto'));
    const typed=(params.get('recargo')||'').trim();
    const cuotas=proposeSchedule({saldo:current.saldo,hoy:current.today,viaje:current.viaje,
      cuotas:integer(params,'cuotas'),segundoDia:integer(params,'segundoDia'),
      recargoCentavos:typed?BigInt(accounts.cents(typed)):null,
      recargoGeneral:BigInt((await surcharge.read(client)).importe_centavos)});
    return {monto_origen:current.origen,tramo_desde:current.desde,monto_vigente_centavos:String(current.total),
      pagado_centavos:String(current.paid),saldo_centavos:String(current.saldo),cuotas,huella:current.huella};
  },true);
}

const decimal=centavos=>`${centavos/100n}.${String(centavos%100n).padStart(2,'0')}`;

async function record(passengerId,input,actor) {
  const id=typeof input?.id==='string'&&UUID.test(input.id)?input.id.toLowerCase():null;
  if(!id) throw fail('Recargá la pantalla para identificar la operación.');
  const motivo=typeof input.motivo==='string'?input.motivo.trim():'';
  if(motivo.length<3||motivo.length>2000) throw fail('Ingresá el motivo, de 3 a 2.000 caracteres.');
  if(input.confirmada!==true) throw fail('Confirmá la reincorporación antes de grabar.');
  const rows=input.cuotas;
  if(!Array.isArray(rows)||rows.length<1||rows.length>MAX_QUOTAS) throw fail(`La cantidad de cuotas va entre 1 y ${MAX_QUOTAS}.`);
  return transaction(async client=>{
    const {id:passengerKey}=await passenger(client,passengerId,true);
    const {rows:[prior]}=await client.query(`select r.pasajero_id,r.motivo,r.actor,c.revision_cuenta
      from reincorporaciones r join cuentas_pasajeros c on c.reincorporacion_id=r.id where r.id=$1`,[id]);
    if(prior) {
      if(prior.pasajero_id===passengerKey&&prior.motivo===motivo&&prior.actor===actor) {
        return {id,revision_cuenta:prior.revision_cuenta,creada:false};
      }
      throw fail('Ese identificador corresponde a otra operación.',409);
    }
    const current=await quote(client,passengerKey,input.monto,true);
    if(input.huella!==current.huella) throw fail('El precio, los cobros o la cuenta cambiaron. Volvé a simular.',409);
    const {rows:schedule}=accounts.schedule({moneda:'ARS',total:decimal(current.saldo),cuotas:rows.map((row,index)=>({
      concepto:`Reincorporación ${index+1}/${rows.length}`,vencimiento:row?.vencimiento,monto:row?.monto,
      segundoVencimiento:row?.segundoVencimiento,recargoSegundo:row?.recargoSegundo}))},rows.length,'saldo a reincorporar');
    if(schedule.some((row,index)=>row.vencimiento<(schedule[index-1]?.vencimiento??current.today))) {
      throw fail('Las cuotas nuevas no pueden vencer antes de hoy y van en orden de fecha.');
    }
    // Lo ya pagado queda como primera cuota acreditada: así el total sigue siendo la suma de las cuotas.
    const previous=current.paid?[{concepto:'Pagos anteriores',vencimiento:current.today,monto_centavos:String(current.paid)}]:[];
    const cronograma=[...previous,...schedule].map((row,index)=>({...row,numero:index+1}));
    const account=current.balance.cuenta;
    const json=JSON.stringify(cronograma);
    await client.query(`insert into reincorporaciones(id,pasajero_id,cuenta_anterior_id,motivo,monto_origen,tramo_desde,
      monto_vigente_centavos,pagado_centavos,saldo_centavos,cronograma,actor,baja_revertida_id)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12)`,[id,passengerKey,account.id,motivo,current.origen,current.desde,
      String(current.total),String(current.paid),String(current.saldo),json,actor,current.baja?.solicitud_id??null]);
    if(current.baja) await client.query("update pasajeros set estado='activo' where id=$1",[passengerKey]);
    const {rows:[next]}=await client.query(`insert into cuentas_pasajeros
      (pasajero_id,plan_id,contrato_id,plan_version,moneda,total_centavos,cronograma,condiciones,
       actor_username,revision_cuenta,reincorporacion_id)
      values($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11) returning id,revision_cuenta`,
      [passengerKey,account.plan_id,account.contrato_id,account.plan_version,account.moneda,String(current.total),json,
        account.condiciones,actor,account.revision_cuenta+1,id]);
    for(const item of cronograma) {
      await client.query(`insert into cuotas_pasajeros(cuenta_id,numero,concepto,vencimiento,monto_centavos,credito_arrastrado_centavos)
        values($1,$2,$3,$4,$5,$6)`,[next.id,item.numero,item.concepto,item.vencimiento,item.monto_centavos,
        item.numero<=previous.length?item.monto_centavos:'0']);
    }
    await client.query(`insert into pagos_arrastrados_refinanciacion(cuenta_id,pago_id)
      select $1,id from pagos_viaje where pasajero_id=$2 and moneda=$3 and estado='confirmado'`,[next.id,passengerKey,account.moneda]);
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
      values('reincorporacion',$1,'grabar',$2,$3::jsonb)`,[id,actor,JSON.stringify({origen:'reincorporacion',
        pasajero_id:passengerKey,cuenta_anterior_id:account.id,revision_cuenta:next.revision_cuenta,motivo,
        mora_anterior:current.balance.mora?.estado??null,monto_origen:current.origen,tramo_desde:current.desde,
        monto_vigente_centavos:String(current.total),pagado_centavos:String(current.paid),
        saldo_centavos:String(current.saldo),cuotas:cronograma,
        ...(current.baja?{baja_revertida_id:current.baja.solicitud_id,deuda_no_sumada_centavos:current.baja.deuda_vencida_centavos,
          devuelto_centavos:current.baja.devuelto_centavos}:{})})]);
    if(accounts.automaticDelinquencyHistory()) await accounts.recordDelinquencyTransition(client,passengerKey,current.today,current.balance.mora);
    return {id,revision_cuenta:next.revision_cuenta,creada:true};
  });
}

module.exports={canRecord,proposeSchedule,read,simulate,record};
