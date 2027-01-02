// Cuentas confirmadas: calendario explícito, centavos enteros y reparto manual.
const {randomUUID} = require('node:crypto');
const db = require('./db');
const delinquency = require('./student-delinquency');
const surcharge = require('./installment-surcharge');
const {version} = require('./admin-write');
const fail = (message,statusCode=400) => Object.assign(new Error(message),{statusCode});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function cents(value){
 const text=String(value??'').trim();
 if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(text))throw fail('Usá importes positivos con hasta dos decimales.');
 const [whole,fraction='']=text.split('.');const amount=Number(whole)*100+Number(fraction.padEnd(2,'0'));
 if(!Number.isSafeInteger(amount)||amount<=0||amount>99999999999)throw fail('El importe debe ser mayor a cero y menor a mil millones.');
 return amount;
}
function schedule(input,number,totalName='precio acordado'){
 if(input.moneda!=='ARS')throw fail('Las cuentas del registro manual utilizan pesos argentinos (ARS).');
 const total=cents(input.total);
 if(!Array.isArray(input.cuotas)||input.cuotas.length!==number)throw fail(`Configurá exactamente ${number} vencimientos e importes.`);
 const rows=input.cuotas.map((row,index)=>{
  const date=String(row.vencimiento||'');const concept=String(row.concepto||'').trim();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)throw fail('Cada cuota necesita un vencimiento válido.');
  if(!concept||concept.length>200)throw fail('Cada cuota necesita un concepto de hasta 200 caracteres.');
  const amount = cents(row.monto);
  const secondDate = String(row.segundoVencimiento ?? '').trim();
  const surcharge = String(row.recargoSegundo ?? '').trim();
  const installment = {numero:index+1,concepto:concept,vencimiento:date,monto_centavos:String(amount)};
  if (!secondDate && !surcharge) return installment;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(secondDate) || !Number.isFinite(Date.parse(secondDate)) ||
      new Date(secondDate).toISOString().slice(0,10) !== secondDate || secondDate <= date) {
    throw fail(`El segundo vencimiento de la cuota ${index+1} debe ser posterior al primero.`);
  }
  const extra = !surcharge || /^0+(?:\.0{1,2})?$/.test(surcharge) ? 0 : cents(surcharge);
  if (amount + extra > 99999999999) throw fail(`El segundo importe de la cuota ${index+1} supera el máximo permitido.`);
  return {...installment, segundo_vencimiento:secondDate, recargo_segundo_centavos:String(extra)};

 });
 if(rows.reduce((sum,row)=>sum+Number(row.monto_centavos),0)!==total)throw fail(`La suma de las cuotas debe coincidir exactamente con el ${totalName}.`);
 const conditions=String(input.condiciones||'').trim();if(conditions.length>10000)throw fail('Las condiciones admiten hasta 10.000 caracteres.');
 return {total,rows,conditions};
}
async function transaction(run,readOnly=false){const client=await db.getPool().connect();try{await client.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');const result=await run(client);await client.query('COMMIT');return result;}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}}
async function audit(client,entity,id,action,actor,details={}){await client.query('insert into eventos_administrativos (entidad,entidad_id,accion,actor_username,detalle) values ($1,$2,$3,$4,$5::jsonb)',[entity,id,action,actor,JSON.stringify({origen:'cuentas_y_cuotas',...details})]);}
function planRow(row){const {condiciones_version,total_centavos,moneda,cronograma,condiciones,fecha_limite_pago,precio_propuesta_centavos,...base}=row;return {...base,planVersion:version(base),fecha_limite_pago,precio_propuesta_centavos,version:Number(condiciones_version||0),total_centavos:total_centavos===null?null:String(total_centavos),moneda:moneda||'ARS',cronograma:cronograma||[],condiciones:condiciones||''};}
// El precio de la propuesta es opcional también al leer planes en esquemas anteriores a 0056.
const PLAN_SELECT=`select p.id,p.contrato_id,c.codigo_contrato,p.nombre,p.cuotas,p.activo,p.updated_at::text as plan_updated_at,
 cp.version as condiciones_version,cp.total_centavos,cp.moneda,cp.cronograma,cp.condiciones,d.fecha_limite_pago::text,case when ap.propuesta_id is not null then to_jsonb(pc)->>'precio_pasajero_centavos' end as precio_propuesta_centavos
 from planes_pago p join contratos c on c.id=p.contrato_id left join condiciones_planes cp on cp.plan_id=p.id
 left join datos_contrato_grupal d on d.contrato_id=c.id
 left join oportunidades_estudiantiles o on o.contrato_id=c.id
 left join propuestas_comerciales pc on pc.id=o.propuesta_cierre_id
 left join autorizaciones_propuestas_comerciales ap on ap.propuesta_id=pc.id`;
async function plans(){return (await db.getPool().query(PLAN_SELECT+' order by p.nombre,p.id')).rows.map(planRow);}
async function priceHistory(planId){
  if(!UUID.test(planId)) throw fail('Plan no válido.');
  const {rows:[result]}=await db.getPool().query(`select p.id,coalesce((
    select jsonb_agg(jsonb_build_object('version',e.detalle->'version',
      'total_centavos',e.detalle->>'total_centavos','actor',e.actor_username,
      'fecha',e.created_at) order by e.detalle->'version' desc nulls last,e.id desc)
    from eventos_administrativos e
    where e.entidad_id=p.id and e.entidad='condiciones_plan' and e.accion='configurar'
  ),'[]'::jsonb) as historial from planes_pago p where p.id=$1`,[planId]);
  if(!result) throw fail('No encontramos ese plan.',404);
  return result.historial;
}
async function configure(planId,input,actor){
 if(!UUID.test(planId))throw fail('Plan no válido.');
 return transaction(async client=>{
  const row=(await client.query(PLAN_SELECT+' where p.id=$1 for no key update of p',[planId])).rows[0];if(!row)throw fail('No encontramos ese plan.',404);
  const current=planRow(row);
  if(input.version!==current.version||input.planVersion!==current.planVersion)throw fail('El plan cambió en otra sesión. Volvé a consultarlo antes de guardar.',409);
  const data=schedule(input,Number(row.cuotas));
  const saved=await client.query(`insert into condiciones_planes (plan_id,version,moneda,total_centavos,cronograma,condiciones,actor_username)
   values ($1,$2,'ARS',$3,$4::jsonb,$5,$6) on conflict(plan_id) do update set version=excluded.version,total_centavos=excluded.total_centavos,cronograma=excluded.cronograma,condiciones=excluded.condiciones,actor_username=excluded.actor_username,updated_at=now() where condiciones_planes.version=$7 returning plan_id`,[planId,current.version+1,String(data.total),JSON.stringify(data.rows),data.conditions,actor,current.version]);
  if(!saved.rows.length)throw fail('Las condiciones cambiaron en otra sesión. Volvé a consultarlas.',409);
  await audit(client,'condiciones_plan',planId,'configurar',actor,{version:current.version+1,total_centavos:String(data.total),cronograma:data.rows,condiciones:data.conditions});
  return planRow((await client.query(PLAN_SELECT+' where p.id=$1',[planId])).rows[0]);
 });
}
async function passenger(client,id,lock=false){const row=(await client.query('select id,contrato_id,plan_pago_id,estado from pasajeros where id::text=$1 or legacy_id=$1'+(lock?' for update':''),[id])).rows[0];if(!row)throw fail('No encontramos ese pasajero.',404);return row;}
async function confirmWithClient(client,passengerId,input,actor){
  const pax=await passenger(client,passengerId,true);
  const existing=(await client.query('select * from cuentas_pasajeros_vigentes where pasajero_id=$1',[pax.id])).rows[0];
  if(existing){if(existing.plan_id!==input.planId)throw fail('El pasajero ya tiene una cuenta confirmada. No se reemplaza su historial.',409);return {creada:false,cuenta:existing};}
  if(!pax.plan_pago_id||pax.plan_pago_id!==input.planId)throw fail('Asigná primero al pasajero un plan de su contrato.');
  // La adhesión ya tomó el bloqueo de clave foránea al crear el pasajero.
  // Este bloqueo permite esas referencias y ordena las ediciones del plan.
  const plan=(await client.query(PLAN_SELECT+' where p.id=$1 for no key update of p',[input.planId])).rows[0];
  if(!plan||plan.contrato_id!==pax.contrato_id||!plan.activo)throw fail('El plan no está habilitado para el contrato del pasajero.');
  if(!plan.condiciones_version||Number(plan.condiciones_version)!==input.version||planRow(plan).planVersion!==input.planVersion)throw fail('Revisá y confirmá las condiciones actuales del plan.',409);
  const contract=(await client.query('select estado from contratos where id=$1 for share',[pax.contrato_id])).rows[0];
  if(contract?.estado!=='activo')throw fail('El contrato debe estar activo para confirmar la cuenta.');
  if(plan.cronograma.length!==Number(plan.cuotas))throw fail('La cantidad de cuotas cambió. Revisá las condiciones del plan.',409);
  const account=(await client.query(`insert into cuentas_pasajeros (pasajero_id,plan_id,contrato_id,plan_version,moneda,total_centavos,cronograma,condiciones,actor_username)
   values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9) returning *`,[pax.id,plan.id,pax.contrato_id,plan.condiciones_version,plan.moneda,String(plan.total_centavos),JSON.stringify(plan.cronograma),plan.condiciones,actor])).rows[0];
  for(const item of plan.cronograma)await client.query('insert into cuotas_pasajeros (cuenta_id,numero,concepto,vencimiento,monto_centavos) values ($1,$2,$3,$4,$5)',[account.id,item.numero,item.concepto,item.vencimiento,item.monto_centavos]);
  await audit(client,'cuenta_pasajero',account.id,'confirmar',actor);return {creada:true,cuenta:account};
}
async function confirm(passengerId,input,actor){
 return transaction(client=>confirmWithClient(client,passengerId,input,actor));
}
// Proyección de lectura. La fecha de activación debe venir de una regla
// aprobada. Evaluar la proyección nunca genera un cargo ni una imputación.
function projectSecondDue(installment, { asOf, effectiveOn }) {
 const base = BigInt(installment.monto_centavos);
 const assigned = BigInt(installment.imputado_centavos);
 const extra = BigInt(installment.recargo_segundo_centavos ?? 0) - BigInt(installment.recargo_cobrado_centavos ?? 0);
 const balance = base > assigned ? base - assigned : 0n;
 const applies = Boolean(installment.segundo_vencimiento && effectiveOn &&
   asOf >= effectiveOn && balance > 0n);
 return {
  pendiente_base_centavos: String(balance),
  recargo_proyectado_centavos: String(applies ? extra : 0n),
  pendiente_proyectado_centavos: String(balance + (applies ? extra : 0n))
 };
}
async function summaryWithClient(pool,passengerId,today=delinquency.todayInCordoba(),{
 policiesByContract,secondDueEffectiveOnByInstallment,precarga
}={}){
 const pax=precarga?.pasajero??await passenger(pool,passengerId);
 const account=precarga?.cuenta??(await pool.query('select * from cuentas_pasajeros_vigentes where pasajero_id=$1',[pax.id])).rows[0];
 if(!account)return {cuenta:null,cuotas:[],planId:pax.plan_pago_id};
 // Lo devuelto en una baja ya revertida salió de Caja: no cuenta como pagado. «precarga» ya lo trae descontado.
 const returned=BigInt(precarga?0:(await pool.query('select monto_centavos::text as n from devoluciones_revertidas where pasajero_id=$1',[pax.id])).rows[0]?.n??0);
 const paid=BigInt(precarga?.pagado??(await pool.query(
  "select coalesce(sum(monto_centavos),0)::text as n from pagos_viaje where pasajero_id=$1 and estado='confirmado' and moneda=$2",
  [pax.id,account.moneda])).rows[0].n)-returned;
 const rows=precarga?.cuotas??await installmentBalances(pool,[account.id]);
 const installments=rows.map(row=>{const assigned=BigInt(row.imputado_centavos),due=BigInt(row.monto_centavos);return {...row,monto_centavos:String(due),pendiente_centavos:String(due-assigned),estado:assigned>=due?'pagada':row.vencida_desde<=today?'vencida':'pendiente'};});
 const termsByNumber = new Map(account.cronograma.map(q => [q.numero, q]));
 for (const row of installments) {
  const terms = termsByNumber.get(row.numero);
  if (!terms?.segundo_vencimiento) continue;
  // Con la fecha corrida por la inscripción, el segundo vencimiento del plan ya no es el que vale.
  row.segundo_vencimiento = row.corre_desde.slice(0,7)>row.vencimiento.slice(0,7) ? row.corre_desde : terms.segundo_vencimiento;
  row.recargo_segundo_centavos = terms.recargo_segundo_centavos ?? '0';
  const owed = {corre_desde:row.corre_desde,pendiente:BigInt(row.pendiente_centavos),
   pactado:BigInt(row.recargo_segundo_centavos),cobrado:BigInt(row.recargo_cobrado_centavos)};
  if (owed.pactado) {
   row.recargo_desde = row.corre_desde;
   row.recargo_restante_centavos = String(surcharge.due(owed,row.recargo_desde));
  }
  row.segundo_importe_centavos = String(BigInt(row.monto_centavos) + BigInt(row.recargo_segundo_centavos));
  if (secondDueEffectiveOnByInstallment) {
   row.proyeccion_segundo_vencimiento = projectSecondDue(row, {
    asOf: today,
    effectiveOn: secondDueEffectiveOnByInstallment.get(row.numero)
   });
  }
 }
 const total=BigInt(account.total_centavos),assigned=installments.reduce((s,q)=>s+BigInt(q.imputado_centavos),0n);
 const mora = await delinquency.status(pool,pax,account,installments,today,policiesByContract);
 const baja = pax.estado==='baja' ? (await pool.query(`select ejecutada_en::text,b.liquidacion_id is null as liquidacion_pendiente,saldo_cancelado_centavos::text,deuda_vencida_centavos::text,case when d.solicitud_id is null then b.devolucion_pendiente_centavos::text else '0' end as devolucion_pendiente_centavos,
   d.monto_centavos::text as devolucion_registrada_centavos
   from bajas_vigentes b left join caja_devoluciones d using(solicitud_id) where b.pasajero_id=$1`,[pax.id])).rows[0] : null;
 const recargos = precarga ? null : (await pool.query(`select coalesce(sum(r.monto_centavos),0)::text as n from recargos_cobrados r
   join pagos_manuales p on p.id=r.pago_id where p.pasajero_id=$1 and p.estado='confirmado'`,[pax.id])).rows[0].n;
 if(baja) {
  for(const quota of installments) if(quota.estado!=='pagada') {
   quota.estado='cancelada';
   quota.pendiente_centavos='0';
  }
 }
 // Desde el 16 el recargo forma parte del precio de la cuota: esto es lo que se muestra y se cobra hoy.
 // «monto» y «pendiente» siguen siendo solo la deuda del viaje.
 for(const row of installments) {
  const extra=!baja&&row.recargo_desde&&today>=row.recargo_desde?BigInt(row.recargo_restante_centavos):0n;
  const included=BigInt(row.recargo_cobrado_centavos??0)+extra;
  row.recargo_incluido_centavos=String(included);
  row.precio_centavos=String(BigInt(row.monto_centavos)+included);
  row.a_pagar_centavos=String(BigInt(row.pendiente_centavos)+extra);
 }
 return {cuenta:{...account,plan_nombre:account.plan_nombre||"Plan confirmado",total_centavos:String(total)},cuotas:installments,mora,baja:baja||null,pagado_centavos:String(paid),...(returned?{devuelto_centavos:String(returned)}:{}),recargos_centavos:recargos,saldo_centavos:String(!baja&&total>paid?total-paid:0n),saldo_favor_centavos:String(!baja&&paid>total?paid-total:0n),sin_imputar_centavos:String(paid-assigned)};
}
async function summary(passengerId,today){
 return transaction(pool=>summaryWithClient(pool,passengerId,today),true);
}
async function simulateSecondDue(passengerId,asOf) {
 if(!reportDate(asOf||'')) {
  throw fail('Elegí una fecha válida para la simulación.');
 }
 const account=await summary(passengerId);
 if(!account.cuenta||account.baja) throw fail('La simulación requiere una cuenta vigente.',409);
 return account.cuotas.filter(row=>row.segundo_vencimiento).map(row=>({
  numero:row.numero, segundo_vencimiento:row.segundo_vencimiento,
  ...projectSecondDue(row,{asOf,effectiveOn:row.corre_desde})
 }));
}
async function simulateGroupSecondDue(contractId,asOf) {
 if(typeof contractId!=='string'||!UUID.test(contractId)) throw fail('Contrato no válido.');
 if(!reportDate(asOf||'')) throw fail('Elegí una fecha válida para la simulación.');
 return transaction(async client=>{
  const {rowCount}=await client.query(`select c.id from contratos c join viajes v on v.id=c.viaje_id
    where c.id=$1 and v.categoria in ('estudiantil','mixto')`,[contractId]);
  if(!rowCount) throw fail('No encontramos ese contrato estudiantil.',404);
  const {rows:accounts}=await client.query(`select a.id,a.cronograma from cuentas_pasajeros_vigentes a
    join pasajeros p on p.id=a.pasajero_id
    where p.contrato_id=$1 and not exists(select 1 from bajas_vigentes b where b.pasajero_id=p.id)`,[contractId]);
  const terms=new Map(accounts.map(account=>[account.id,new Map(account.cronograma.map(row=>[row.numero,row]))]));
  const installments=await installmentBalances(client,accounts.map(account=>account.id));
  let principal=0n, extras=0n, affected=0;
  for(const row of installments) {
   const installment=terms.get(row.cuenta_id).get(row.numero);
   const projected=projectSecondDue({...installment,...row},{asOf,effectiveOn:row.corre_desde});
   principal+=BigInt(projected.pendiente_base_centavos);
   const extra=BigInt(projected.recargo_proyectado_centavos);
   extras+=extra;
   if(extra>0n) affected++;
  }
  return {cuotas_con_recargo:affected,principal_centavos:String(principal),recargo_centavos:String(extras),
   pendiente_proyectado_centavos:String(principal+extras)};
 },true);
}

function sameDelinquencyState(state, other) {
  return state?.estado===other?.estado &&
    (state?.ultimo_incumplimiento??null)===(other?.ultimo_incumplimiento??null) &&
    (state?.cuota_incumplimiento?.numero??null)===(other?.cuota_incumplimiento?.numero??null) &&
    (state?.cuota_incumplimiento?.vencimiento??null)===(other?.cuota_incumplimiento?.vencimiento??null);
}

async function recordDelinquencySnapshot(client,passengerId,today,mora) {
  const {estado,ultimo_incumplimiento,cuota_incumplimiento}=mora||{estado:'sin_cuenta'};
  const {rows:[previous]}=await client.query(`select estado,datos from historial_estados_mora
    where pasajero_id=$1 order by id desc limit 1`,[passengerId]);
  if(previous && sameDelinquencyState({...previous.datos,estado:previous.estado},
    {estado,ultimo_incumplimiento,cuota_incumplimiento})) {
    return {registrado:false,estado};
  }
  const data={ultimo_incumplimiento:ultimo_incumplimiento??null,cuota_incumplimiento:cuota_incumplimiento??null,
    vencido_centavos:mora?.vencido_centavos??null};
  await client.query(`insert into historial_estados_mora(pasajero_id,estado,observado_el,datos)
    values($1,$2,$3,$4::jsonb)`,[passengerId,estado,today,JSON.stringify(data)]);
  return {registrado:true,estado};
}

async function recordDelinquency(passengerId) {
  return transaction(async client=>{
    const pax=await passenger(client,passengerId,true);
    const today=delinquency.todayInCordoba();
    const account=await summaryWithClient(client,pax.id,today);
    return recordDelinquencySnapshot(client,pax.id,today,account.mora);
  });
}

const automaticDelinquencyHistory=()=>process.env.EAA_MORA_HISTORIAL_AUTOMATICO==='true';

async function recordDelinquencyTransition(client,passengerId,today,before,options) {
  const {mora:after}=await summaryWithClient(client,passengerId,today,options);
  if(sameDelinquencyState(before,after)) return;
  await recordDelinquencySnapshot(client,passengerId,today,before);
  await recordDelinquencySnapshot(client,passengerId,today,after);
}

async function observeDelinquency({shouldStop=()=>false}={}) {
  const pageSize=100;
  const result={observados:0,registrados:0,errores:0};
  let cursor=null;
  while(!shouldStop()) {
    const {rows}=await db.getPool().query(`select p.id from pasajeros p
      join viajes v on v.id=p.viaje_id and v.categoria in ('estudiantil','mixto')
      where ($1::uuid is null or p.id>$1) and (
        (p.estado='activo' and exists(select 1 from cuentas_pasajeros_vigentes c where c.pasajero_id=p.id))
        or (select h.estado from historial_estados_mora h
          where h.pasajero_id=p.id order by h.id desc limit 1) not in ('no_activo','sin_cuenta')
      ) order by p.id limit $2`,[cursor,pageSize]);
    for(const row of rows) {
      if(shouldStop()) return result;
      try {
        const observation=await recordDelinquency(row.id);
        result.observados++;
        if(observation.registrado) result.registrados++;
      } catch {
        result.errores++;
      }
    }
    if(rows.length<pageSize) return result;
    cursor=rows.at(-1).id;
  }
  return result;
}

async function rehabilitate(passengerId,input,actor){
 const reason = typeof input?.motivo==='string' ? input.motivo.trim() : '';
 const operationId=input?.id??null;
 if (reason.length<3 || reason.length>500) throw fail('Indicá el motivo de la rehabilitación.');
 if (operationId!==null&&(typeof operationId!=='string'||!UUID.test(operationId))) throw fail('Identificador de rehabilitación inválido.');
 return transaction(async client=>{
  const pax = await passenger(client,passengerId,true);
  if (operationId) {
   const {rows:[previous]}=await client.query('select id,pasajero_id,actor,motivo from rehabilitaciones_viaje where id=$1',[operationId]);
   if(previous) {
    if(previous.pasajero_id!==pax.id||previous.actor!==actor||previous.motivo!==reason) {
     throw fail('Ese identificador corresponde a otra rehabilitación.',409);
    }
    return {id:previous.id};
   }
  }
  const today=delinquency.todayInCordoba();
  const {mora} = await summaryWithClient(client,pax.id,today);
  if (mora?.estado!=='pendiente_rehabilitacion') {
   throw fail('La rehabilitación exige que todas las cuotas vencidas estén pagadas e imputadas.',409);
  }
  const cause=mora.cuota_incumplimiento;
  const row = (await client.query(`insert into rehabilitaciones_viaje(id,pasajero_id,hasta_incumplimiento,actor,motivo,
    cuota_incumplimiento_numero,cuota_incumplimiento_vencimiento)
    values(coalesce($1::uuid,gen_random_uuid()),$2,$3,$4,$5,$6,$7)
    on conflict(id) do nothing returning id`,[operationId,pax.id,mora.ultimo_incumplimiento,actor,reason,cause.numero,cause.vencimiento])).rows[0];
  if(!row) throw fail('Ese identificador corresponde a otra rehabilitación.',409);
  await audit(client,'pasajero',pax.id,'rehabilitar_viaje',actor,{rehabilitacion_id:row.id});
  if(automaticDelinquencyHistory()) await recordDelinquencyTransition(client,pax.id,today,mora);
  return row;
 });
}
// El importe incluye el recargo si el cobro llegó tarde: el reparto lo hace el servidor.
async function allocate(input,actor){
 if(!UUID.test(input.id)||!UUID.test(input.pagoId)||!UUID.test(input.cuotaId))throw fail('Elegí un pago y una cuota válidos.');
 const amount=BigInt(cents(input.monto));
 return transaction(client=>allocateWithClient(client,input,amount,actor));
}
async function allocateWithClient(client,input,amount,actor){
  const target=(await client.query('select pasajero_id,coalesce(fecha_transferencia,fecha)<$2::date as retroactivo from pagos_manuales where id=$1',
   [input.pagoId,delinquency.todayInCordoba()])).rows[0];
  const track=automaticDelinquencyHistory()&&!!target?.pasajero_id;
  // CR-2: un cobro transferido otro día puede cambiar una suspensión ya ocurrida; ese cambio siempre queda en el historial.
  const retroactive=!!target?.retroactivo&&!!target?.pasajero_id;
  if(target?.pasajero_id) {
   await client.query(`select id from pasajeros where id=$1 ${track||retroactive?'for update':'for share'}`,[target.pasajero_id]);
   if((await client.query('select 1 from bajas_vigentes where pasajero_id=$1',[target.pasajero_id])).rows.length) {
    throw fail('La cuenta se cerró por baja. Conservá su historial de imputaciones.',409);
   }
  }
  // Importe completo: el recargo ya cobrado se descuenta abajo. Por eso no lee «pagos_viaje», que viene sin él.
  const payment=(await client.query('select *,coalesce(fecha_transferencia,fecha)::text as fecha_pago from pagos_manuales where id=$1 and opcional_pasajero_id is null for update',[input.pagoId])).rows[0];
  if(!payment||payment.estado!=='confirmado')throw fail('El pago no está disponible para imputar.');
  // Imputar no mueve efectivo: vale para cobros de cualquier turno, abierto o cerrado.
  const old=(await client.query('select * from imputaciones_pagos where id=$1',[input.id])).rows[0];
  const oldCharge=(await client.query('select * from recargos_cobrados where id=$1',[input.id])).rows[0];
  if(old||oldCharge) {
   const {pago_id,cuota_id}=old||oldCharge;
   const total=BigInt(old?.monto_centavos||0)+BigInt(oldCharge?.monto_centavos||0);
   if(pago_id!==input.pagoId||cuota_id!==input.cuotaId||total!==amount) throw fail('Ese identificador corresponde a otra imputación.',409);
   return {creada:false,imputacion:old||null,recargo_centavos:String(oldCharge?.monto_centavos||0)};
  }
  const quota=(await client.query(`select q.*,q.vencimiento::text,${surcharge.startsOnSql('q.vencimiento','c')}::text as corre_desde,c.pasajero_id,c.moneda,c.cronograma from cuotas_pasajeros q join cuentas_pasajeros_vigentes c on c.id=q.cuenta_id where q.id=$1 for update of q`,[input.cuotaId])).rows[0];
  if(!quota||quota.pasajero_id!==payment.pasajero_id||quota.moneda!==payment.moneda)throw fail('El pago y la cuota vigente deben pertenecer al mismo pasajero y moneda.');
  const usedPayment=BigInt((await client.query(`select (select coalesce(sum(monto_centavos),0) from imputaciones_pagos where pago_id=$1)
    +(select coalesce(sum(monto_centavos),0) from recargos_cobrados where pago_id=$1) as n`,[payment.id])).rows[0].n);
  const usedQuota=BigInt((await client.query("select coalesce(sum(i.monto_centavos),0)::text as n from imputaciones_pagos i join pagos_manuales p on p.id=i.pago_id where i.cuota_id=$1 and p.estado='confirmado'",[quota.id])).rows[0].n);
  const charged=BigInt((await client.query("select coalesce(sum(r.monto_centavos),0)::text as n from recargos_cobrados r join pagos_manuales p on p.id=r.pago_id where r.cuota_id=$1 and p.estado='confirmado'",[quota.id])).rows[0].n);
  if((await client.query('select 1 from pagos_arrastrados_refinanciacion where pago_id=$1',[payment.id])).rows.length) {
   throw fail('El cobro ya se aplicó como crédito en una refinanciación o reincorporación.',409);
  }
  const pending=BigInt(quota.monto_centavos)-BigInt(quota.credito_arrastrado_centavos)-usedQuota;
  const pactado=BigInt(quota.cronograma.find(row=>row.numero===quota.numero)?.recargo_segundo_centavos??0);
  const parts=surcharge.split(amount,pending,surcharge.due({corre_desde:quota.corre_desde,pendiente:pending,pactado,cobrado:charged},payment.fecha_pago));
  if(amount>BigInt(payment.monto_centavos)-usedPayment||!parts||!pending)throw fail('El importe supera el pago disponible o el saldo de esa cuota.',409);
  const today=track||retroactive?delinquency.todayInCordoba():null;
  const before=track||retroactive?(await summaryWithClient(client,quota.pasajero_id,today)).mora:null;
  const save=async(table,value)=>{
   const {rows:[saved]}=await client.query(`insert into ${table} (id,pago_id,cuota_id,monto_centavos,actor_username)
    values ($1,$2,$3,$4,$5) on conflict (id) do nothing returning *`,[input.id,payment.id,quota.id,String(value),actor]);
   if(!saved) throw fail('Ese identificador corresponde a otra imputación.',409);
   return saved;
  };
  if(parts.recargo) {
   await save('recargos_cobrados',parts.recargo);
   await audit(client,'recargo_cobrado',input.id,'cobrar',actor);
  }
  const row=parts.cuota?await save('imputaciones_pagos',parts.cuota):null;
  if(row) await audit(client,'imputacion_pago',row.id,'imputar',actor);
  if(track||(retroactive&&['suspendido','pendiente_rehabilitacion'].includes(before?.estado))) {
   await recordDelinquencyTransition(client,quota.pasajero_id,today,before);
  }
  return {creada:true,imputacion:row,recargo_centavos:String(parts.recargo)};
}
// Reparte un cobro nuevo entre las cuotas elegidas, de la primera a la última. Lo que sobre queda sin imputar.
async function allocateInOrder(client,payment,passengerId,quotaIds,actor){
 const account=await summaryWithClient(client,passengerId);
 const quotas=account.cuotas.filter(row=>quotaIds.includes(row.id));
 if(quotas.length!==quotaIds.length||quotas.some(row=>row.estado==='pagada')) throw fail('Las cuotas elegidas cambiaron. Actualizá la cuenta y volvé a elegirlas.',409);
 let left=BigInt(payment.monto_centavos);
 for(const row of quotas) {
  const late=row.recargo_desde&&(payment.fecha_transferencia||payment.fecha)>=row.recargo_desde;
  const owed=BigInt(row.pendiente_centavos)+(late?BigInt(row.recargo_restante_centavos):0n);
  const amount=left<owed?left:owed;
  if(!amount) break;
  await allocateWithClient(client,{id:randomUUID(),pagoId:payment.id,cuotaId:row.id},amount,actor);
  left-=amount;
 }
}
function groupRows(rows,key) {
 const groups=new Map();
 for(const row of rows) {
  const value=row[key];
  if(!groups.has(value)) groups.set(value,[]);
  groups.get(value).push(row);
 }
 return groups;
}

async function installmentBalances(client,accountIds){
  if (!accountIds.length) return [];
  const {rows:quotas}=await client.query(`select q.*,q.vencimiento::text,
    ${surcharge.startsOnSql('q.vencimiento','c')}::text as corre_desde,${surcharge.overdueFromSql('q.vencimiento','c')}::text as vencida_desde,
    (q.credito_arrastrado_centavos+coalesce(sum(case when pm.estado='confirmado' then ip.monto_centavos else 0 end),0))::text as imputado_centavos,
    (select coalesce(sum(r.monto_centavos),0) from recargos_cobrados r join pagos_manuales p on p.id=r.pago_id
      where r.cuota_id=q.id and p.estado='confirmado')::text as recargo_cobrado_centavos
    from cuotas_pasajeros q join cuentas_pasajeros c on c.id=q.cuenta_id left join imputaciones_pagos ip on ip.cuota_id=q.id left join pagos_manuales pm on pm.id=ip.pago_id
    where q.cuenta_id=any($1::uuid[]) group by q.id,c.id order by q.numero`,[accountIds]);
  return quotas;
}

async function loadAccountBalances(client,accounts){
  if(!accounts.length) return {quotasByAccount:new Map(),paidByAccount:new Map()};
  const ids=accounts.map(account=>account.id);
  const quotasByAccount=groupRows(await installmentBalances(client,ids),'cuenta_id');
  const {rows:payments}=await client.query(`select ca.id as cuenta_id,(sum(pm.monto_centavos)
      -coalesce((select v.monto_centavos from devoluciones_revertidas v where v.pasajero_id=ca.pasajero_id),0))::text as total
    from cuentas_pasajeros_vigentes ca join pagos_viaje pm on pm.pasajero_id=ca.pasajero_id and pm.moneda=ca.moneda
    where pm.estado='confirmado' and ca.id=any($1::uuid[]) group by ca.id,ca.pasajero_id`,[ids]);
  return {quotasByAccount,paidByAccount:new Map(payments.map(row=>[row.cuenta_id,row.total]))};
}

async function listWithClient(client,today,contractIds=null){
  const {rows:accounts}=await client.query(`select c.*,p.legacy_id,b.pasajero_id is not null as baja,
    p.contrato_id,coalesce(nullif(c.plan_nombre,''),'Plan confirmado') as plan_nombre
    from cuentas_pasajeros_vigentes c join pasajeros p on p.id=c.pasajero_id
    left join bajas_vigentes b on b.pasajero_id=p.id
    where ($1::uuid[] is null or p.contrato_id=any($1)) order by c.created_at`,[contractIds]);
  if(!accounts.length) return [];
  const quotas=await installmentBalances(client,accounts.map(row=>row.id));
  const {rows:payments}=await client.query(`select pasajero_id,moneda,(sum(monto_centavos)
      -coalesce((select v.monto_centavos from devoluciones_revertidas v where v.pasajero_id=pagos_viaje.pasajero_id),0))::text as total
    from pagos_viaje where estado='confirmado' and pasajero_id=any($1::uuid[])
    group by pasajero_id,moneda`,[accounts.map(row=>row.pasajero_id)]);
  const paid=new Map(payments.map(row=>[row.pasajero_id+':'+row.moneda,BigInt(row.total)]));
  const byAccount=groupRows(quotas,'cuenta_id');
  return accounts.map(row=>{const collected=paid.get(row.pasajero_id+':'+row.moneda)||0n,total=BigInt(row.total_centavos);return {
   pasajero_id:row.pasajero_id,contrato_id:row.contrato_id,legacy_id:row.legacy_id,plan_nombre:row.plan_nombre,moneda:row.moneda,total_centavos:String(total),pagado_centavos:String(collected),saldo_centavos:String(!row.baja&&total>collected?total-collected:0n),saldo_favor_centavos:String(!row.baja&&collected>total?collected-total:0n),baja:row.baja,
   cuotas:(byAccount.get(row.id)||[]).map(q=>({...q,monto_centavos:String(q.monto_centavos),pendiente_centavos:String(row.baja?0n:BigInt(q.monto_centavos)-BigInt(q.imputado_centavos)),estado:BigInt(q.imputado_centavos)>=BigInt(q.monto_centavos)?'pagada':row.baja?'cancelada':q.vencida_desde<=today?'vencida':'pendiente'}))
  };});
}
async function list(today=delinquency.todayInCordoba()){
 return transaction(client=>listWithClient(client,today),true);
}

function reportDate(value) {
 return typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000') &&
   Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
}

async function portfolioEvents(client,ids,from,until) {
 const {rows}=await client.query(`
  with limites as (
    select $2::date::timestamp at time zone 'America/Argentina/Cordoba' as inicio,
      ($3::date+1)::timestamp at time zone 'America/Argentina/Cordoba' as fin
  ), refinanciaciones as (
    select p.contrato_id,count(*) filter(where r.estado='pendiente')::int as pendientes,
      count(*) filter(where r.estado='autorizada')::int as autorizadas,
      count(*) filter(where a.created_at>=l.inicio and a.created_at<l.fin)::int as aplicadas
    from solicitudes_refinanciacion r join pasajeros p on p.id=r.pasajero_id
    left join cuentas_pasajeros a on a.refinanciacion_id=r.id cross join limites l
    where p.contrato_id=any($1::uuid[]) group by p.contrato_id
  ), devoluciones as (
    select p.contrato_id,
      coalesce(sum(b.devolucion_pendiente_centavos) filter(where d.solicitud_id is null),0)::text as pendiente,
      coalesce(sum(d.monto_centavos) filter(where d.creado_en>=l.inicio and d.creado_en<l.fin),0)::text as pagado
    from bajas_ejecutadas b join pasajeros p on p.id=b.pasajero_id
    left join caja_devoluciones d using(solicitud_id) cross join limites l
    where p.contrato_id=any($1::uuid[]) group by p.contrato_id
  ), cupos as (
    select f.contrato_id,f.cantidad,count(a.cupo)::int as asignados
    from confirmaciones_liberados f left join asignaciones_liberados a using(contrato_id)
    where f.contrato_id=any($1::uuid[]) group by f.contrato_id,f.cantidad
  )
  select c.id,r.pendientes,r.autorizadas,r.aplicadas,d.pendiente,d.pagado,l.cantidad as liberados,l.asignados
  from contratos c left join refinanciaciones r on r.contrato_id=c.id
  left join devoluciones d on d.contrato_id=c.id left join cupos l on l.contrato_id=c.id
  where c.id=any($1::uuid[]) and (
    r.pendientes>0 or r.autorizadas>0 or r.aplicadas>0 or d.pendiente<>'0' or d.pagado<>'0' or l.cantidad is not null
  )`,[ids,from,until]);
 return new Map(rows.map(row=>[row.id,row]));
}

async function portfolio(params) {
 const today=delinquency.todayInCordoba();
 const query=(params.get('q')||'').trim();
 const school=params.get('colegio')||null, season=params.get('temporada')||null;
 const from=params.get('desde')||today.slice(0,7)+'-01',until=params.get('hasta')||today;
 if((school&&!UUID.test(school))||(season&&!/^[1-9][0-9]{3}$/.test(season))||query.length>100||!reportDate(from)||!reportDate(until)||from>until) throw fail('Revisá el período y el filtro del reporte.');
 return transaction(async client=>{
  const {rows:contracts}=await client.query(`select c.id,c.codigo_contrato,v.titulo,co.nombre as colegio,co.id as colegio_id,v.anio as temporada
    from contratos c join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto')
    left join grupos g on g.id=c.grupo_id left join colegios co on co.id=g.colegio_id
    where ($1='' or concat_ws(' ',c.codigo_contrato,co.nombre,v.titulo,v.destino) ilike '%'||$1||'%')
    and ($2::uuid is null or co.id=$2)
    and ($3::integer is null or v.anio=$3)
    order by co.nombre,c.codigo_contrato,c.id`,[query,school,season]);
  if(!contracts.length) return {fecha:today,desde:from,hasta:until,filas:[],proyeccionMensual:[],movimientos:[],anulaciones:[],anulacionesSinFecha:[],detalleAnulaciones:[]};
  const contractIds=contracts.map(row=>row.id);
  // «cobrado» es lo que pagó el viaje; el recargo se informa aparte. Lo pendiente de acreditar es la transferencia completa.
  // Lee el libro sin los opcionales, y no «pagos_viaje», porque esa vista ya viene sin el recargo.
  const {rows:receipts}=await client.query(`select p.contrato_id,pm.moneda,sum(pm.monto_centavos-coalesce(r.monto,0))::text as monto,
      coalesce(sum(r.monto),0)::text as recargos,
      coalesce(sum(pm.monto_centavos) filter(where pm.medio='transferencia' and c.pago_id is null),0)::text as pendiente_acreditar
    from pagos_manuales pm join pasajeros p on p.id=pm.pasajero_id
    left join conciliaciones_transferencia c on c.pago_id=pm.id
    left join lateral (select sum(monto_centavos) as monto from recargos_cobrados where pago_id=pm.id) r on true
    where pm.estado='confirmado' and pm.opcional_pasajero_id is null and p.contrato_id=any($1::uuid[]) and pm.fecha between $2 and $3
    group by p.contrato_id,pm.moneda`,[contractIds,from,until]);
  const events=await portfolioEvents(client,contractIds,from,until);
  const {rows:reversals}=await client.query(`with eventos as (
    select distinct on (entidad_id) entidad_id,created_at,accion
    from eventos_administrativos
    where entidad='pago_manual' and accion in ('anular','corregir_cobro_cerrado')
    order by entidad_id,id desc
  ), detalle as (
    select p.contrato_id,pm.id as pago_id,pm.moneda,pm.monto_centavos,
      pm.moneda_recibida,pm.recibido_centavos::text,pm.cotizacion_micros::text,
      pm.fecha::text as fecha_cobro,(e.created_at at time zone 'America/Argentina/Cordoba')::date::text as fecha_anulacion,e.accion
    from pagos_manuales pm left join eventos e on pm.id=e.entidad_id
    join pasajeros p on p.id=pm.pasajero_id and p.contrato_id=any($1::uuid[])
    where pm.estado='anulado' and pm.opcional_pasajero_id is null and (
      (e.created_at>=($2::date::timestamp at time zone 'America/Argentina/Cordoba')
        and e.created_at<(($3::date+1)::timestamp at time zone 'America/Argentina/Cordoba'))
      or (e.entidad_id is null and pm.fecha between $2::date and $3::date)
    )
  )
  ${params.get('exportar')==='anulaciones'
    ? 'select contrato_id,pago_id,moneda,monto_centavos::text as monto,fecha_cobro,fecha_anulacion,accion,moneda_recibida,recibido_centavos,cotizacion_micros from detalle order by fecha_anulacion nulls last,fecha_cobro,pago_id'
    : 'select contrato_id,moneda,count(*)::int as cantidad,sum(monto_centavos)::text as monto,fecha_anulacion is null as sin_fecha from detalle group by contrato_id,moneda,sin_fecha order by contrato_id,moneda'}`,
  [contractIds,from,until]);
  const contractsById=new Map(contracts.map(row=>[row.id,row]));

  const accounts=groupRows(await listWithClient(client,today,contractIds),'contrato_id');
  const payments=groupRows(receipts,'contrato_id');
  const months=new Map();
  const rows=[];
  for(const contract of contracts) {
   const totals=new Map();
   const bucket=moneda=>{
    if(!totals.has(moneda)) totals.set(moneda,{moneda,cuentas:0,con_vencidas:0,saldo:0n,vencido:0n,por_vencer:0n,proyectado:0n,cobrado:0n,recargos:0n,sin_imputar:0n,pendiente_acreditar:0n});
    return totals.get(moneda);
   };
   for(const account of accounts.get(contract.id)||[]) {
    if(account.baja) continue;
    const total=bucket(account.moneda);
    total.cuentas++;
    total.saldo+=BigInt(account.saldo_centavos);
    let hasOverdue=false;
    let assigned=0n;
    for(const installment of account.cuotas) {
     assigned+=BigInt(installment.imputado_centavos);
     const due=BigInt(installment.pendiente_centavos);
     if(installment.estado==='vencida') {
      total.vencido+=due;
      hasOverdue=true;
     } else if(installment.estado==='pendiente') {
      total.por_vencer+=due;
      if(installment.vencimiento<from||installment.vencimiento>until) continue;
      total.proyectado+=due;
      const month=installment.vencimiento.slice(0,7);
      const key=month+' '+account.moneda;
      if(!months.has(key)) months.set(key,{mes:month,moneda:account.moneda,cuotas:0,pendiente:0n});
      const forecast=months.get(key);
      forecast.cuotas++;
      forecast.pendiente+=due;
     }
    }
    const unapplied=BigInt(account.pagado_centavos)-assigned;
    if(unapplied>0n) total.sin_imputar+=unapplied;
    if(hasOverdue) total.con_vencidas++;
   }
   for(const receipt of payments.get(contract.id)||[]) {
    const total=bucket(receipt.moneda);
    total.cobrado=BigInt(receipt.monto);
    total.recargos=BigInt(receipt.recargos);
    total.pendiente_acreditar=BigInt(receipt.pendiente_acreditar);
   }
   for(const summary of totals.values()) {
    rows.push({...contract,...Object.fromEntries(Object.entries(summary).map(([key,value])=>[key,typeof value==='bigint'?String(value):value]))});
   }
  }
  const proyeccionMensual=[...months.values()]
   .sort((a,b)=>a.mes.localeCompare(b.mes)||a.moneda.localeCompare(b.moneda))
   .map(row=>({...row,pendiente:String(row.pendiente)}));
  return {fecha:today,desde:from,hasta:until,filas:rows,proyeccionMensual,
   ...(params.get('exportar')==='anulaciones'
    ? {detalleAnulaciones:reversals.map(({contrato_id,...row})=>({...row,codigo_contrato:contractsById.get(contrato_id).codigo_contrato}))}
    : {
        anulaciones:reversals.filter(row=>!row.sin_fecha).map(({sin_fecha,...row})=>({...contractsById.get(row.contrato_id),...row})),
        anulacionesSinFecha:reversals.filter(row=>row.sin_fecha).map(({sin_fecha,...row})=>({...contractsById.get(row.contrato_id),...row}))
      }),
   movimientos:contracts.filter(row=>events.has(row.id)).map(row=>({...row,...events.get(row.id)}))};
 },true);
}
module.exports={observeDelinquency,recordDelinquency,recordDelinquencyTransition,automaticDelinquencyHistory,installmentBalances,loadAccountBalances,portfolio,rehabilitate,summaryWithClient,confirmWithClient,list,plans,priceHistory,configure,confirm,summary,allocate,allocateInOrder,schedule,cents,projectSecondDue,simulateSecondDue,simulateGroupSecondDue};
