// Lectura de evidencia financiera al instante indicado. El llamador conserva su transacción.
// El llamador aporta una transacción consistente (informe: REPEATABLE READ READ ONLY;
// coordinador: su transacción de escritura ya bloqueada). Este módulo solo emite SELECT.
// No consulta el resumen vigente ni infiere cronologías desde fechas comerciales o updated_at.
// Vencido es deuda base por fecha Córdoba; no determina suspensión ni activa recargos.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail=reason=>Object.assign(new Error('No se puede determinar el saldo histórico con la evidencia disponible.'),{code:'EAA_HISTORICAL_ASOF',statusCode:409,reason});
const reject=reason=>{throw fail(reason);};
function corte(value){
 if(typeof value!=='string')reject('corte_utc_requerido');
 const m=/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?Z$/.exec(value);
 const ms=m?Date.parse(m[1]+'Z'):NaN;
 if(!m||m[1].startsWith('0000')||!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,19)!==m[1])reject('corte_utc_invalido');
 return BigInt(ms)*1000n+BigInt((m[2]||'').padEnd(6,'0'));
}
function time(value){if(typeof value!=='string'||!(/^-?\d+$/).test(value))reject('cronologia_incompleta');return BigInt(value);}
function money(value,zero=true){if(typeof value!=='string'||!/^\d+$/.test(value)||BigInt(value)<(zero?0n:1n))reject('importe_invalido');return BigInt(value);}
const us=column=>`trunc(extract(epoch from ${column})*1000000)::text`;
const nativeLegacy=actor=>['importacion_historica_local'].includes(actor);
function unique(rows,key,reason){const out=new Map();for(const row of rows){if(out.has(row[key]))reject(reason);out.set(row[key],row);}return out;}
async function readAccount(client,{pasajeroId,corteUtc}){
 const at=corte(corteUtc);
 if(!client||typeof client.query!=='function'||!UUID.test(pasajeroId||''))reject('referencia_invalida');
 const {rows:[clock]}=await client.query(`select ($1::timestamptz at time zone 'America/Argentina/Cordoba')::date::text as fecha,${us('transaction_timestamp()')} as ahora`,[corteUtc]);
 if(at>time(clock.ahora))reject('corte_posterior_a_copia');
 const {rows:passengers}=await client.query('select estado from pasajeros where id=$1',[pasajeroId]);if(passengers.length!==1)reject('referencia_invalida');
 const {rows:accounts}=await client.query(`select id,plan_id,contrato_id,revision_cuenta,refinanciacion_id,moneda,total_centavos::text,cronograma,actor_username,${us('created_at')} as tiempo,to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as creada_utc from cuentas_pasajeros where pasajero_id=$1 order by revision_cuenta`,[pasajeroId]);
 if(!accounts.length)reject('cuenta_ausente');
 if(accounts.length>2000)reject('limite_historia');
 for(const [i,a]of accounts.entries()){
  a.time=time(a.tiempo);a.amount=money(a.total_centavos,false);
  if(a.revision_cuenta!==i+1||a.moneda!=='ARS'||a.contrato_id!==accounts[0].contrato_id||(i&&a.time<=accounts[i-1].time))reject('revisiones_incompletas');
  if(nativeLegacy(a.actor_username))reject('fuente_sin_cronologia_original');
 }
 const effective=accounts.filter(a=>a.time<=at).at(-1);
 const ids=accounts.map(a=>a.id),byAccount=unique(accounts,'id','cuenta_duplicada');
 const {rows:quotas}=await client.query(`select id,cuenta_id,numero,vencimiento::text,monto_centavos::text,credito_arrastrado_centavos::text from cuotas_pasajeros where cuenta_id=any($1::uuid[]) order by cuenta_id,numero`,[ids]);
 const {rows:payments}=await client.query(`select id,estado,moneda,medio,monto_centavos::text,moneda_recibida,recibido_centavos::text,cotizacion_micros::text,actor_username,${us('created_at')} as tiempo from pagos_manuales where pasajero_id=$1 order by id`,[pasajeroId]);
 const {rows:allocations}=await client.query(`select i.id,i.pago_id,i.cuota_id,i.monto_centavos::text,${us('i.created_at')} as tiempo from imputaciones_pagos i join pagos_manuales p on p.id=i.pago_id where p.pasajero_id=$1 order by i.id`,[pasajeroId]);
 const {rows:carry}=await client.query('select cuenta_id,pago_id from pagos_arrastrados_refinanciacion where cuenta_id=any($1::uuid[]) order by cuenta_id,pago_id',[ids]);
 const {rows:annulments}=await client.query(`select entidad_id as pago_id,${us('created_at')} as tiempo from eventos_administrativos where entidad='pago_manual' and accion in ('anular','corregir_cobro_cerrado') and entidad_id=any($1::uuid[]) order by id`,[payments.map(p=>p.id)]);
 const {rows:credits}=await client.query(`select c.pago_id,c.moneda,c.monto_centavos::text,${us('c.creada_en')} as tiempo from conciliaciones_transferencia c join pagos_manuales p on p.id=c.pago_id where p.pasajero_id=$1`,[pasajeroId]);
 const {rows:refis}=await client.query(`select id,estado,${us('decidida_en')} as decidida,propuesta->>'pagado_centavos' as pagado,propuesta->>'saldo_anterior_centavos' as saldo_anterior,propuesta->>'nuevo_saldo_centavos' as nuevo_saldo from solicitudes_refinanciacion where pasajero_id=$1`,[pasajeroId]);
 const {rows:evidence}=await client.query(`select entidad,entidad_id,accion,${us('created_at')} as tiempo from eventos_administrativos where entidad_id=any($1::uuid[]) and accion in ('crear','confirmar','configurar','imputar','aplicar','autorizada','conciliar_transferencia')`,[ids.concat(accounts.map(a=>a.plan_id),payments.map(p=>p.id),allocations.map(i=>i.id),refis.map(r=>r.id))]);
 const evidenced=(entity,id,action,t)=>{const rows=evidence.filter(e=>e.entidad===entity&&e.entidad_id===id&&e.accion===action&&(action!=='configurar'||time(e.tiempo)===t));if(rows.length!==1||time(rows[0].tiempo)!==t)reject('cronologia_sin_respaldo');};
 const {rows:withdrawals}=await client.query(`select b.solicitud_id,b.saldo_cancelado_centavos::text,b.devolucion_pendiente_centavos::text,${us('b.ejecutada_en')} as tiempo,d.monto_centavos::text as devuelto,${us('d.creado_en')} as devolucion_tiempo from bajas_ejecutadas b left join caja_devoluciones d using(solicitud_id) where b.pasajero_id=$1`,[pasajeroId]);
 if([quotas,payments,allocations,carry,annulments,credits,refis].some(rows=>rows.length>50000))reject('limite_historia');
 const qmap=unique(quotas,'id','cuota_duplicada'),pmap=unique(payments,'id','cobro_duplicado'),annul=unique(annulments,'pago_id','anulacion_ambigua'),cmap=unique(credits,'pago_id','acreditacion_ambigua'),rmap=unique(refis,'id','refinanciacion_ambigua');
 for(const p of payments){
  p.time=time(p.tiempo);p.amount=money(p.monto_centavos,false);p.annul=annul.has(p.id)?time(annul.get(p.id).tiempo):null;
  if(nativeLegacy(p.actor_username))reject('fuente_sin_cronologia_original');
  if(p.moneda!=='ARS'||!['confirmado','anulado'].includes(p.estado)||(p.estado==='anulado')!==(p.annul!==null)||(p.annul!==null&&p.annul<p.time))reject('anulacion_sin_evidencia');
  const conversion=[p.moneda_recibida,p.recibido_centavos,p.cotizacion_micros];
  if(conversion.some(v=>v!==null)){
   if(conversion.some(v=>v===null)||!(/^[A-Z]{3}$/).test(p.moneda_recibida)||p.moneda_recibida==='ARS')reject('conversion_incompleta');
   const received=money(p.recibido_centavos,false),rate=money(p.cotizacion_micros,false);
   if((received*rate+500000n)/1000000n!==p.amount)reject('conversion_inconsistente');
  }
  const receivedCurrency=p.moneda_recibida??p.moneda,receivedAmount=p.recibido_centavos===null?p.amount:money(p.recibido_centavos,false);
  evidenced('pago_manual',p.id,'crear',p.time);
  const credit=cmap.get(p.id);if(!credit&&evidence.some(e=>e.entidad==='pago_manual'&&e.entidad_id===p.id&&e.accion==='conciliar_transferencia'))reject('acreditacion_incompleta');if(credit){p.credit=time(credit.tiempo);evidenced('pago_manual',p.id,'conciliar_transferencia',p.credit);if(p.medio!=='transferencia'||credit.moneda!==receivedCurrency||money(credit.monto_centavos)!==receivedAmount||p.credit<p.time||(p.annul!==null&&p.credit>p.annul))reject('acreditacion_inconsistente');}
 }
 const activeAt=(p,t)=>p.time<=t&&(p.annul===null||p.annul>t);
 for(const a of accounts){
  const rows=quotas.filter(q=>q.cuenta_id===a.id),terms=a.cronograma;
  if(a.revision_cuenta===1)evidenced(a.actor_username==='importacion_revisiones_local'?'condiciones_plan':'cuenta_pasajero',a.actor_username==='importacion_revisiones_local'?a.plan_id:a.id,a.actor_username==='importacion_revisiones_local'?'configurar':'confirmar',a.time);
  else evidenced('solicitud_refinanciacion',a.refinanciacion_id,'aplicar',a.time);
  if(!Array.isArray(terms)||!rows.length||rows.length!==terms.length)reject('cronograma_incompleto');
  let total=0n,carried=0n;
  for(const [i,q]of rows.entries()){
   q.amount=money(q.monto_centavos,false);q.carried=money(q.credito_arrastrado_centavos);const t=terms[i];
   if(q.numero!==i+1||t.numero!==q.numero||t.vencimiento!==q.vencimiento||money(t.monto_centavos)!==q.amount||q.carried>q.amount)reject('cronograma_inconsistente');
   total+=q.amount;carried+=q.carried;
  }
  if(total!==a.amount)reject('cronograma_inconsistente');
  const links=carry.filter(c=>c.cuenta_id===a.id),seen=new Set();let carriedPayments=0n;
  for(const link of links){const p=pmap.get(link.pago_id);if(!p||seen.has(p.id)||!activeAt(p,a.time)||(p.annul!==null&&p.annul>=a.time))reject('arrastre_inconsistente');seen.add(p.id);carriedPayments+=p.amount;}
  if(a.revision_cuenta===1){if(a.refinanciacion_id||carried||links.length)reject('arrastre_inconsistente');}
  else{
   const r=rmap.get(a.refinanciacion_id),paid=payments.filter(p=>activeAt(p,a.time)).reduce((n,p)=>n+p.amount,0n),previous=accounts[a.revision_cuenta-2];
   if(r)evidenced('solicitud_refinanciacion',r.id,'autorizada',time(r.decidida));
   if(!r||r.estado!=='aplicada'||time(r.decidida)>a.time||payments.filter(p=>activeAt(p,time(r.decidida))).reduce((n,p)=>n+p.amount,0n)!==paid||carried!==paid||carriedPayments!==paid||money(r.pagado)!==paid||money(r.saldo_anterior)!==(previous.amount>paid?previous.amount-paid:0n)||money(r.nuevo_saldo)!==a.amount-paid)reject('refinanciacion_inconsistente');
  }
 }
 const assignedByPayment=new Map();
 for(const i of allocations){
  const p=pmap.get(i.pago_id),q=qmap.get(i.cuota_id);i.time=time(i.tiempo);i.amount=money(i.monto_centavos,false);
  evidenced('imputacion_pago',i.id,'imputar',i.time);
  if(!p||!q||!activeAt(p,i.time))reject('imputacion_inconsistente');
  const a=byAccount.get(q.cuenta_id),current=accounts.filter(a=>a.time<=i.time).at(-1);
  if(!current||current.id!==a.id||carry.some(c=>c.pago_id===p.id&&byAccount.get(c.cuenta_id).time<=i.time))reject('imputacion_inconsistente');
  assignedByPayment.set(p.id,(assignedByPayment.get(p.id)||0n)+i.amount);if(assignedByPayment.get(p.id)>p.amount)reject('imputacion_inconsistente');
 }
 if(!effective){const first=accounts[0];return {estado:'cuenta_posterior_al_corte',corte_utc:corteUtc,creada_utc:first.creada_utc,cuenta:{id:first.id,contrato_id:first.contrato_id,revision_cuenta:1}};}
 const paid=payments.filter(p=>activeAt(p,at)).reduce((n,p)=>n+p.amount,0n);
 const pendingCredit=payments.filter(p=>activeAt(p,at)&&p.medio==='transferencia'&&(p.credit===undefined||p.credit>at)).reduce((n,p)=>n+p.amount,0n);
 if(passengers[0].estado==='baja'&&!withdrawals.length)reject('baja_sin_evidencia');
 if(withdrawals.length>1)reject('baja_ambigua');const withdrawal=withdrawals[0];let baja=null;
 if(withdrawal){const date=time(withdrawal.tiempo);if(date<effective.time)reject('baja_inconsistente');if(date<=at){const cancelled=money(withdrawal.saldo_cancelado_centavos),refund=money(withdrawal.devolucion_pendiente_centavos);if(cancelled!==(effective.amount>paid?effective.amount-paid:0n))reject('baja_inconsistente');let returned=0n;if(withdrawal.devuelto!==null){if(time(withdrawal.devolucion_tiempo)<date||money(withdrawal.devuelto)!==refund)reject('baja_inconsistente');if(time(withdrawal.devolucion_tiempo)<=at)returned=refund;}baja={saldo_cancelado_centavos:String(cancelled),devolucion_pendiente_centavos:String(refund-returned),devolucion_registrada_centavos:String(returned)};}}
 let assigned=0n,overdue=0n;
 const rows=quotas.filter(q=>q.cuenta_id===effective.id).map(q=>{const amount=q.carried+allocations.filter(i=>i.cuota_id===q.id&&i.time<=at&&activeAt(pmap.get(i.pago_id),at)).reduce((n,i)=>n+i.amount,0n);if(amount>q.amount)reject('imputacion_inconsistente');assigned+=amount;const pending=baja?0n:q.amount-amount;if(q.vencimiento<clock.fecha)overdue+=pending;return {id:q.id,numero:q.numero,vencimiento:q.vencimiento,monto_centavos:String(q.amount),imputado_centavos:String(amount),pendiente_centavos:String(pending),estado:amount===q.amount?'pagada':baja?'cancelada':q.vencimiento<clock.fecha?'vencida':'pendiente'};});
 if(assigned>paid)reject('imputacion_inconsistente');
 return {alcance:'base_sin_recargos_automaticos',corte_utc:corteUtc,fecha_cordoba:clock.fecha,cuenta:{id:effective.id,revision_cuenta:effective.revision_cuenta,contrato_id:effective.contrato_id,moneda:effective.moneda,total_centavos:String(effective.amount)},pagado_centavos:String(paid),saldo_centavos:String(baja?0n:effective.amount>paid?effective.amount-paid:0n),saldo_favor_centavos:String(baja?0n:paid>effective.amount?paid-effective.amount:0n),sin_imputar_centavos:String(paid-assigned),vencido_centavos:String(overdue),pendiente_acreditar_centavos:String(pendingCredit),cuotas:rows,baja};
}
async function readHistoricalAccountAt(client,input){try{return await readAccount(client,input||{});}catch(error){if(error.code==='EAA_HISTORICAL_ASOF')throw error;throw fail('evidencia_no_disponible');}}
async function readHistoricalContractAt(client,{contratoId,corteUtc}={}){
 corte(corteUtc);if(!UUID.test(contratoId||'')||!client||typeof client.query!=='function')reject('referencia_invalida');
 try{
  const {rows}=await client.query(`select distinct pasajero_id from cuentas_pasajeros where contrato_id=$1 order by pasajero_id`,[contratoId]);if(!rows.length)reject('cuenta_ausente');if(rows.length>2000)reject('limite_historia');
  const cuentas=[];for(const p of rows)cuentas.push(await readHistoricalAccountAt(client,{pasajeroId:p.pasajero_id,corteUtc}));
  if(cuentas.every(a=>a.estado==='cuenta_posterior_al_corte'))return {estado:'cuentas_posteriores_al_corte',corte_utc:corteUtc,cuentas};
  const active=cuentas.filter(a=>a.estado!=='cuenta_posterior_al_corte'&&!a.baja),sum=key=>String(active.reduce((n,a)=>n+BigInt(key==='total_centavos'?a.cuenta[key]:a[key]),0n));
  return {corte_utc:corteUtc,moneda:'ARS',cuentas,total_centavos:sum('total_centavos'),pagado_centavos:sum('pagado_centavos'),saldo_centavos:sum('saldo_centavos'),saldo_favor_centavos:sum('saldo_favor_centavos'),vencido_centavos:sum('vencido_centavos'),sin_imputar_centavos:sum('sin_imputar_centavos'),pendiente_acreditar_centavos:sum('pendiente_acreditar_centavos')};
 }catch(error){if(error.code==='EAA_HISTORICAL_ASOF')throw error;throw fail('evidencia_no_disponible');}
}
module.exports={readHistoricalAccountAt,readHistoricalContractAt};
