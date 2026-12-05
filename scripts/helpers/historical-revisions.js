// Reconstrucción explícita en una transacción ya abierta por el integrador local.
// No abre conexiones, no usa configuración de entorno y no modifica triggers.
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {prepareHistoricalCashContext,lockHistoricalCashContext,verifyHistoricalCashSession}=require('./historical-cash-context');
const {historicalDocument}=require('./historical-identity');
const {schedule}=require('../../lib/student-accounts');
const {createHistoricalDiagnostics}=require('./historical-diagnostics');
const ACTOR='importacion_revisiones_local';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const failure=message=>Object.assign(new Error(message),{code:'EAA_HISTORICAL_REVISIONS',statusCode:409});
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const stableId=(lote,type,key)=>{const s=hash([ACTOR,lote,type,key]);return `${s.slice(0,8)}-${s.slice(8,12)}-5${s.slice(13,16)}-a${s.slice(17,20)}-${s.slice(20,32)}`;};
function exact(value,fields,optional=[]) {
 if(!value||typeof value!=='object'||Array.isArray(value)||fields.some(k=>!Object.hasOwn(value,k))||Object.keys(value).some(k=>!fields.includes(k)&&!optional.includes(k))) throw failure('La fuente tiene campos ausentes o desconocidos.');
}
function text(value,min=1,max=2000) {
 if(typeof value!=='string'||value.length<min||value.length>max||value!==value.trim()||/[\u0000-\u001f\u007f]/.test(value)) throw failure('La fuente requiere textos explícitos válidos.');
}
function instant(value) {
 if(typeof value!=='string'||value.startsWith('0000')||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value.slice(0,10)) throw failure('La fuente requiere fecha y hora UTC explícitas válidas.');
 return Date.parse(value);
}
function money(value,zero=false) {
 if(typeof value!=='string'||!/^\d{1,9}(?:\.\d{1,2})?$/.test(value)) throw failure('La fuente requiere importes decimales explícitos en pesos.');
 const [a,b='']=value.split('.'),n=BigInt(a)*100n+BigInt(b.padEnd(2,'0'));
 if((!zero&&n===0n)||n>99999999999n) throw failure('El importe está fuera de los límites admitidos.');
 return n;
}
function validateHistoricalRevisions(source) {
 const diagnostic=createHistoricalDiagnostics('REVISIONES');let position={celda:'estructura',motivo:'validacion'};
 try {
 exact(source,['formato','pasajero','procedencia','revisiones','movimientos']);
 if(![1,2].includes(source.formato)) throw failure('Formato histórico no admitido.');
 position={celda:'pasajero',motivo:'referencias'};
 exact(source.pasajero,['contratoCodigo',...(source.formato===1?['dni']:['tipoDocumento','numeroDocumento']),'grupoId','viajeId','planAsignadoId']);
 const identity=source.pasajero;
 text(identity.contratoCodigo,1,100);
 if(!historicalDocument(identity,source.formato)||!['grupoId','viajeId','planAsignadoId'].every(k=>typeof identity[k]==='string'&&UUID.test(identity[k]))) throw failure(source.formato===1?'La identidad necesita contrato, DNI y referencias explícitas.':'La identidad necesita contrato, tipo y número de documento y referencias explícitas.');
 position={celda:'procedencia',motivo:'validacion'};
 exact(source.procedencia,['fuente','referencia']);text(source.procedencia.fuente,2,200);text(source.procedencia.referencia,2,1000);
 position={celda:'revisiones',motivo:'validacion'};
 if(!Array.isArray(source.revisiones)||source.revisiones.length<1||source.revisiones.length>30||!Array.isArray(source.movimientos)||source.movimientos.length>2000) throw failure('La cantidad de revisiones o movimientos no es válida.');
 const keys=new Set(),take=key=>{text(key,1,100);if(keys.has(key))throw failure('Los identificadores de origen deben ser únicos.');keys.add(key);};
 const events=[];
 for(const [index,revision] of source.revisiones.entries()) {
  position={hoja:'REVISIONES',fila:index+1,celda:'estructura',motivo:'validacion'};
  exact(revision,['clave','numero','creadaEn','plan','autorizacion']);position.celda='clave';take(revision.clave);position.celda='numero';
  if(revision.numero!==index+1) throw failure('Las revisiones deben ser consecutivas desde uno.');
  position.celda='creadaEn';
  const time=instant(revision.creadaEn);if(index&&time<=instant(source.revisiones[index-1].creadaEn)) throw failure('Las revisiones requieren una cronología estricta.');
  position.celda='plan';
  exact(revision.plan,['nombre','version','moneda','total','condiciones','cuotas']);
  position.celda='plan.nombre';text(revision.plan.nombre,2,180);position.celda='plan.condiciones';text(revision.plan.condiciones,3,10000);position.celda='plan';
  if(!Number.isInteger(revision.plan.version)||revision.plan.version<1||revision.plan.version>2147483647||revision.plan.moneda!=='ARS'||!Array.isArray(revision.plan.cuotas)||revision.plan.cuotas.length<1||revision.plan.cuotas.length>24) throw failure('El plan necesita versión, moneda y cuotas explícitas válidas.');
  position.celda='plan.total';money(revision.plan.total);
  for(const [i,q]of revision.plan.cuotas.entries()) {
   position.celda=`plan.cuotas[${i}]`;
   exact(q,['numero','concepto','vencimiento','monto'],['segundoVencimiento','recargoSegundo']);
   position.celda=`plan.cuotas[${i}].numero`;if(q.numero!==i+1)throw failure('Las cuotas deben ser consecutivas.');position.celda=`plan.cuotas[${i}].concepto`;text(q.concepto,1,200);position.celda=`plan.cuotas[${i}].monto`;money(q.monto);
   position.celda=`plan.cuotas[${i}]`;
   if(Object.hasOwn(q,'segundoVencimiento')!==Object.hasOwn(q,'recargoSegundo'))throw failure('El segundo vencimiento requiere fecha e importe explícitos.');
   if(Object.hasOwn(q,'recargoSegundo')){position.celda=`plan.cuotas[${i}].recargoSegundo`;money(q.recargoSegundo,true);}
  }
  position.celda='plan';
  try {schedule(revision.plan,revision.plan.cuotas.length);}catch {throw failure('El calendario histórico no concilia con su plan.');}
  position.celda='autorizacion';
  if(index===0) {if(revision.autorizacion!==null)throw failure('La primera revisión no tiene autorización de refinanciación.');}
  else {
   const a=revision.autorizacion;exact(a,['clave','motivo','solicitadaEn','solicitadaPor','autoridad','decision','decididaEn','decididaPor','aplicadaPor','fuente','referencia','pagosArrastrados','creditoPorCuota','totalCobrado','saldoAnterior','nuevoSaldo']);position.celda='autorizacion.clave';take(a.clave);
   for(const k of ['motivo','decision']){position.celda='autorizacion.'+k;text(a[k],3,2000);}
   for(const k of ['solicitadaPor','autoridad','decididaPor','aplicadaPor']){position.celda='autorizacion.'+k;text(a[k],2,120);}
   position.celda='autorizacion.fuente';text(a.fuente,2,200);position.celda='autorizacion.referencia';text(a.referencia,2,1000);position.celda='autorizacion';
   if(instant(a.solicitadaEn)<instant(source.revisiones[index-1].creadaEn)||instant(a.solicitadaEn)>instant(a.decididaEn)||instant(a.decididaEn)>time)throw failure('La solicitud, autorización y aplicación no están en orden.');
   if(!Array.isArray(a.pagosArrastrados)||new Set(a.pagosArrastrados).size!==a.pagosArrastrados.length||!Array.isArray(a.creditoPorCuota)||a.creditoPorCuota.length!==revision.plan.cuotas.length)throw failure('El arrastre necesita cobros y distribución completos.');
   for(const [i,c]of a.creditoPorCuota.entries()) {position.celda=`autorizacion.creditoPorCuota[${i}]`;exact(c,['numero','monto']);position.celda=`autorizacion.creditoPorCuota[${i}].numero`;if(c.numero!==i+1)throw failure('La distribución de crédito no corresponde al calendario.');position.celda=`autorizacion.creditoPorCuota[${i}].monto`;if(money(c.monto,true)>money(revision.plan.cuotas[i].monto))throw failure('La distribución de crédito no corresponde al calendario.');}
   position.celda='autorizacion.totalCobrado';money(a.totalCobrado,true);position.celda='autorizacion.saldoAnterior';money(a.saldoAnterior,true);position.celda='autorizacion.nuevoSaldo';money(a.nuevoSaldo);
  }
  events.push({time,tipo:'revision',value:revision,position:{hoja:'REVISIONES',fila:index+1,celda:'plan',motivo:'validacion'}});
 }
 for(const [index,movement] of source.movimientos.entries()) {
  position={hoja:'MOVIMIENTOS',fila:index+1,celda:'tipo',motivo:'validacion'};
  if(!movement||typeof movement!=='object'||Array.isArray(movement))throw failure('Movimiento histórico inválido.');
  const base=['tipo','clave','registradoEn','operadorOriginal'];
  if(movement.tipo==='cobro') {
   position.celda='estructura';exact(movement,[...base,'fecha','monto','medio','concepto','referencia','acreditacion']);
   position.celda='monto';money(movement.monto);position.celda='concepto';text(movement.concepto,1,200);position.celda='referencia';text(movement.referencia,0,120);
   const invalidPayment=()=>failure('El cobro requiere medio y fecha válidos; solo transferencias pendientes explícitas.');
   position.celda='medio';if(!['efectivo','transferencia','tarjeta','mercado_pago','qr','otro'].includes(movement.medio))throw invalidPayment();
   position.celda='acreditacion';if(movement.acreditacion!==(movement.medio==='transferencia'?'pendiente':null))throw invalidPayment();
   position.celda='fecha';if(!/^\d{4}-\d{2}-\d{2}$/.test(movement.fecha)||!Number.isFinite(Date.parse(movement.fecha))||new Date(movement.fecha).toISOString().slice(0,10)!==movement.fecha||movement.fecha.startsWith('0000'))throw invalidPayment();
  } else if(movement.tipo==='acreditacion') {
   position.celda='estructura';exact(movement,[...base,'pagoClave','cuenta','referenciaExtracto','fechaAcreditacion','moneda','monto','procedencia']);
   position.celda='pagoClave';text(movement.pagoClave,1,100);position.celda='cuenta';text(movement.cuenta,2,120);position.celda='referenciaExtracto';text(movement.referenciaExtracto,2,120);position.celda='monto';money(movement.monto);
   position.celda='procedencia';exact(movement.procedencia,['fuente','referencia']);position.celda='procedencia.fuente';text(movement.procedencia.fuente,2,200);position.celda='procedencia.referencia';text(movement.procedencia.referencia,2,1000);
   position.celda='fechaAcreditacion';
   const date=movement.fechaAcreditacion;
   if(movement.moneda!=='ARS'||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date.startsWith('0000')||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)throw failure('La acreditación requiere moneda ARS y fecha original válidas.');
  } else if(movement.tipo==='imputacion') {
   position.celda='estructura';exact(movement,[...base,'pagoClave','revision','cuotaNumero','monto']);position.celda='monto';money(movement.monto);position.celda='referencias';
   if(!Number.isInteger(movement.revision)||!source.revisiones[movement.revision-1]||!Number.isInteger(movement.cuotaNumero)||!source.revisiones[movement.revision-1].plan.cuotas[movement.cuotaNumero-1]) throw failure('La imputación requiere revisión y cuota existentes.');
  } else if(movement.tipo==='anulacion') {position.celda='estructura';exact(movement,[...base,'pagoClave','motivo']);position.celda='motivo';text(movement.motivo,3,500);}
  else throw failure('Tipo de movimiento histórico no admitido.');
  position.celda='clave';take(movement.clave);position.celda='operadorOriginal';text(movement.operadorOriginal,2,120);position.celda='registradoEn';
  events.push({time:instant(movement.registradoEn),tipo:movement.tipo,value:movement,position:{hoja:'MOVIMIENTOS',fila:index+1,celda:'pagoClave',motivo:'referencias'}});
 }
 position={celda:'registradoEn',motivo:'validacion'};
 events.sort((a,b)=>a.time-b.time);
 if(events[0]?.tipo!=='revision'||events.some((e,i)=>i&&e.time===events[i-1].time))throw failure('Cada evento necesita un instante inequívoco y una cuenta anterior.');
 const collected=new Set(),payments=new Map(),extracts=new Set();let current=0;
 for(const event of events) {
  position={...event.position};
  const m=event.value;
  if(event.tipo==='revision') {
   position.celda='autorizacion';
   current=m.numero;
   if(current>1&&m.autorizacion.pagosArrastrados.some(k=>!collected.has(k)))throw failure('El arrastre referencia un cobro todavía no registrado.');
  } else if(event.tipo==='cobro') {collected.add(m.clave);payments.set(m.clave,{movement:m,anulado:false,acreditado:false});}
  else if(event.tipo==='acreditacion') {
   const p=payments.get(m.pagoClave),key=JSON.stringify([m.cuenta.toLowerCase(),m.referenciaExtracto.toLowerCase()]);
   if(!p||p.anulado||p.acreditado||p.movement.medio!=='transferencia'||money(p.movement.monto)!==money(m.monto)||m.fechaAcreditacion<p.movement.fecha||m.fechaAcreditacion>m.registradoEn.slice(0,10)||extracts.has(key))throw failure('La acreditación no coincide con una transferencia vigente o repite un extracto.');
   p.acreditado=true;extracts.add(key);
  } else if(!collected.has(m.pagoClave)||event.tipo==='imputacion'&&m.revision!==current)throw failure('El movimiento no corresponde a la historia vigente en ese instante.');
  else if(event.tipo==='anulacion')payments.get(m.pagoClave).anulado=true;
 }
 return {source,events};
 }catch(error){throw diagnostic.annotate(error,position);}
}
async function manifest(client,passengerId,planIds,lote,withAccreditations=false,cashState) {
 const {rows:[row]}=await client.query(`select jsonb_build_object(
  'vinculo',(select jsonb_build_array(persona_id,contrato_id,grupo_id,viaje_id,plan_pago_id) from pasajeros where id=$1),
  'cuentas',(select coalesce(jsonb_agg(to_jsonb(c) order by c.revision_cuenta),'[]') from cuentas_pasajeros c where c.pasajero_id=$1),
  'cuotas',(select coalesce(jsonb_agg(to_jsonb(q) order by q.id),'[]') from cuotas_pasajeros q join cuentas_pasajeros c on c.id=q.cuenta_id where c.pasajero_id=$1),
  'cobros',(select coalesce(jsonb_agg(to_jsonb(p) order by p.id),'[]') from pagos_manuales p where p.pasajero_id=$1),
  'imputaciones',(select coalesce(jsonb_agg(to_jsonb(i) order by i.id),'[]') from imputaciones_pagos i join pagos_manuales p on p.id=i.pago_id where p.pasajero_id=$1),
  'arrastres',(select coalesce(jsonb_agg(to_jsonb(a) order by a.cuenta_id,a.pago_id),'[]') from pagos_arrastrados_refinanciacion a join cuentas_pasajeros c on c.id=a.cuenta_id where c.pasajero_id=$1),
  'solicitudes',(select coalesce(jsonb_agg(to_jsonb(s) order by s.id),'[]') from solicitudes_refinanciacion s where s.pasajero_id=$1),
  'eventos',(select coalesce(jsonb_agg(to_jsonb(e) order by e.id),'[]') from eventos_administrativos e where e.actor_username=$3 and e.detalle->>'origen'=$3 and e.detalle->>'lote'=$4),
  'condiciones',(select coalesce(jsonb_agg(to_jsonb(cp) order by cp.plan_id),'[]') from condiciones_planes cp where cp.plan_id=any($2::uuid[])),
  'planes',(select coalesce(jsonb_agg(jsonb_build_array(p.id,p.contrato_id,p.nombre,p.cuotas,p.activo) order by p.id),'[]') from planes_pago p where p.id=any($2::uuid[]))
 ) as detalle`,[passengerId,planIds,ACTOR,lote]);
 if(withAccreditations)row.detalle.acreditaciones=(await client.query(`select to_jsonb(c) as detalle from conciliaciones_transferencia c join pagos_manuales p on p.id=c.pago_id where p.pasajero_id=$1 order by c.pago_id`,[passengerId])).rows.map(r=>r.detalle);
 if(cashState)row.detalle.contexto_caja=cashState;
 return hash(row.detalle);
}
async function applyHistoricalRevisions(client,source,{lote,cajaHistorica}={}) {
 const diagnostic=createHistoricalDiagnostics('REVISIONES');let position={celda:'estructura',motivo:'validacion'};
 if(!client||typeof client.query!=='function'||typeof lote!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(lote))throw failure('Se requiere un cliente transaccional y un lote válido.');
 const cash=cajaHistorica===undefined?null:prepareHistoricalCashContext(source,cajaHistorica);
 if(cash&&cash.loteHijo!==lote)throw failure('El lote de la historia no corresponde al paquete original de Caja.');
 if(cash)source=structuredClone(source);
 const {events}=validateHistoricalRevisions(source),withAccreditations=events.some(e=>e.tipo==='acreditacion'),sourceHash=hash(source),batchId=stableId(lote,'lote','');
 // SAVEPOINT falla si el integrador no abrió explícitamente una transacción.
 await client.query('SAVEPOINT historical_revisions');
 try {
  if(cash)await lockHistoricalCashContext(client,cash);
  // Serializar la identidad de lote antes de cualquier bloqueo de pasajero.
  // También funciona en la copia PGlite cuyo pool presta una única sesión.
  await client.query('select pg_advisory_xact_lock(hashtext($1))',[ACTOR+':'+lote]);
  position={celda:'pasajero',motivo:'referencias'};
  const i=source.pasajero,document=historicalDocument(i,source.formato);
  const {rows:targets}=await client.query(`select p.id,p.persona_id,p.plan_pago_id,p.estado,c.id as contrato_id,c.estado as contrato_estado,
   c.grupo_id,c.viaje_id,pe.numero_documento from pasajeros p join personas pe on pe.id=p.persona_id
   join contratos c on c.id=p.contrato_id join grupos g on g.id=p.grupo_id and g.viaje_id=p.viaje_id
   join viajes v on v.id=p.viaje_id and v.categoria in ('estudiantil','mixto')
   where c.codigo_contrato=$1 and pe.tipo_documento=$5 and pe.numero_documento=$2
    and p.grupo_id=$3 and p.viaje_id=$4 and c.grupo_id=p.grupo_id and c.viaje_id=p.viaje_id for update of p`,[i.contratoCodigo,document.numero,i.grupoId,i.viajeId,document.tipo]);
  if(targets.length!==1)throw failure('No existe un único pasajero con los vínculos de la fuente.');
  const p=targets[0],planIds=source.revisiones.map(r=>stableId(lote,'plan',r.clave));
  const cashState=cash?{metadata:cash.metadata,original:await verifyHistoricalCashSession(client,cash)}:undefined;
  const prior=(await client.query("select detalle from eventos_administrativos where entidad=$1 and entidad_id=$2 and accion='aplicar'",[ACTOR,batchId])).rows;
  if(prior.length) {
   position={celda:'replay',motivo:'replay'};
   if(!cash&&!withAccreditations&&(await client.query('select 1 from conciliaciones_transferencia c join pagos_manuales p on p.id=c.pago_id where p.pasajero_id=$1 limit 1',[p.id])).rows.length)throw failure('La historia tiene acreditaciones ausentes en la fuente.');
   if(prior.length!==1||prior[0].detalle.huella!==sourceHash||!isDeepStrictEqual(prior[0].detalle.contexto_caja,cash?.metadata)||prior[0].detalle.manifiesto!==await manifest(client,p.id,planIds,lote,withAccreditations&&!cash,cashState))throw failure('El lote, su fuente o la historia importada cambiaron.');
   await client.query('RELEASE SAVEPOINT historical_revisions');return {...prior[0].detalle.resumen,reaplicado:true};
  }
  if(p.estado!=='activo'||p.contrato_estado!=='activo'||p.plan_pago_id!==i.planAsignadoId.toLowerCase())throw failure('La asignación actual requiere revisión antes de reconstruir la historia.');
  const original=(await client.query('select id from planes_pago where id=$1 and contrato_id=$2',[i.planAsignadoId,p.contrato_id])).rows;
  if(original.length!==1)throw failure('El plan original no pertenece al contrato.');
  const foreign=(await client.query(`select exists(select 1 from cuentas_pasajeros where pasajero_id=$1)
    or exists(select 1 from pagos_manuales where pasajero_id=$1)
    or exists(select 1 from solicitudes_refinanciacion where pasajero_id=$1)
    or exists(select 1 from bajas_ejecutadas where pasajero_id=$1)
    or exists(select 1 from rehabilitaciones_viaje where pasajero_id=$1) as hay`,[p.id])).rows[0];
  if(foreign.hay)throw failure('El pasajero tiene historia ajena al lote; se requiere conciliación previa.');
  const summary={revisiones:0,cuotas:0,cobros:0,imputaciones:0,anulaciones:0,autorizaciones:0};
  if(withAccreditations)summary.acreditaciones=0;
  const paid=new Map();let previousTotal=0n;
  async function audit(entity,id,action,event,time) {
   await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle,created_at)
    values($1,$2,$3,$4,$5::jsonb,$6)`,[entity,id,action,ACTOR,JSON.stringify({origen:ACTOR,lote,fuente:source.procedencia,...(cash?{contexto_caja:cash.metadata}:{}),...event}),time]);
  }
  for(const event of events) {
   position={...event.position,motivo:'copia'};
   const m=event.value;
   if(event.tipo==='revision') {
    const data=schedule(m.plan,m.plan.cuotas.length),planId=planIds[m.numero-1],accountId=stableId(lote,'cuenta',m.clave);
    let requestId=null,credit=[];
    if(m.numero>1) {
     position.celda='autorizacion';position.motivo='conflicto';
     const a=m.autorizacion;requestId=stableId(lote,'solicitud',a.clave);
     const confirmed=[...paid].filter(([,v])=>!v.anulado),totalPaid=confirmed.reduce((n,[,v])=>n+v.amount,0n);
     const supplied=[...a.pagosArrastrados].sort();
     if(JSON.stringify(supplied)!==JSON.stringify(confirmed.map(([k])=>k).sort())||money(a.totalCobrado,true)!==totalPaid||money(a.saldoAnterior,true)!==(previousTotal>totalPaid?previousTotal-totalPaid:0n)||money(a.nuevoSaldo)!==BigInt(data.total)-totalPaid||a.creditoPorCuota.reduce((n,c)=>n+money(c.monto,true),0n)!==totalPaid)throw failure('La autorización y el arrastre no concilian con lo cobrado en ese instante.');
     const approvedPayments=new Set();
     for(const priorEvent of events.filter(e=>e.time<instant(a.decididaEn))) {
      if(priorEvent.tipo==='cobro')approvedPayments.add(priorEvent.value.clave);
      if(priorEvent.tipo==='anulacion')approvedPayments.delete(priorEvent.value.pagoClave);
     }
     if(events.some(e=>['cobro','anulacion'].includes(e.tipo)&&e.time===instant(a.decididaEn))||JSON.stringify([...approvedPayments].sort())!==JSON.stringify(supplied))throw failure('Los cobros cambiaron después de autorizar; se requiere otra autorización explícita.');
     credit=a.creditoPorCuota;
     await client.query(`insert into solicitudes_refinanciacion(id,pasajero_id,motivo,registrada_por,registrada_en)
      values($1,$2,$3,$4,$5)`,[requestId,p.id,a.motivo,ACTOR,a.solicitadaEn]);
     await audit('solicitud_refinanciacion',requestId,'registrar',{operadorOriginal:a.solicitadaPor,procedencia:{fuente:a.fuente,referencia:a.referencia}},a.solicitadaEn);
    }
    position.celda='plan';position.motivo='copia';
    await client.query('insert into planes_pago(id,contrato_id,nombre,cuotas,activo) values($1,$2,$3,$4,true)',[planId,p.contrato_id,m.plan.nombre,data.rows.length]);
    await client.query(`insert into condiciones_planes(plan_id,version,moneda,total_centavos,cronograma,condiciones,actor_username)
     values($1,$2,'ARS',$3,$4::jsonb,$5,$6)`,[planId,m.plan.version,String(data.total),JSON.stringify(data.rows),data.conditions,ACTOR]);
    await audit('condiciones_plan',planId,'configurar',{version:m.plan.version,total_centavos:String(data.total),cronograma:data.rows,condiciones:data.conditions},m.creadaEn);
    if(m.numero===1)await client.query('update pasajeros set plan_pago_id=$2 where id=$1',[p.id,planId]);
    else {
     const a=m.autorizacion,offer={id:planId,nombre:m.plan.nombre,version:m.plan.version,total_centavos:String(data.total),cronograma:data.rows,condiciones:data.conditions};
     await client.query(`update solicitudes_refinanciacion set estado='autorizada',autoridad=$2,decision=$3,decidida_por=$4,decidida_en=$5,propuesta=$6::jsonb where id=$1`,[requestId,a.autoridad,a.decision,ACTOR,a.decididaEn,JSON.stringify({plan:offer,pagado_centavos:String(money(a.totalCobrado,true)),saldo_anterior_centavos:String(money(a.saldoAnterior,true)),nuevo_saldo_centavos:String(money(a.nuevoSaldo))})]);
     await audit('solicitud_refinanciacion',requestId,'autorizada',{operadorOriginal:a.decididaPor,procedencia:{fuente:a.fuente,referencia:a.referencia}},a.decididaEn);
    }
    await client.query(`insert into cuentas_pasajeros(id,pasajero_id,plan_id,contrato_id,plan_version,moneda,total_centavos,cronograma,condiciones,actor_username,revision_cuenta,refinanciacion_id,created_at)
     values($1,$2,$3,$4,$5,'ARS',$6,$7::jsonb,$8,$9,$10,$11,$12)`,[accountId,p.id,planId,p.contrato_id,m.plan.version,String(data.total),JSON.stringify(data.rows),data.conditions,ACTOR,m.numero,requestId,m.creadaEn]);
    for(const term of data.rows) {
     await client.query(`insert into cuotas_pasajeros(id,cuenta_id,numero,concepto,vencimiento,monto_centavos,credito_arrastrado_centavos)
      values($1,$2,$3,$4,$5,$6,$7)`,[stableId(lote,'cuota',m.clave+':'+term.numero),accountId,term.numero,term.concepto,term.vencimiento,term.monto_centavos,credit.length?String(money(credit[term.numero-1].monto,true)):'0']);summary.cuotas++;
    }
    if(requestId) {
     for(const payment of m.autorizacion.pagosArrastrados)await client.query('insert into pagos_arrastrados_refinanciacion(cuenta_id,pago_id) values($1,$2)',[accountId,stableId(lote,'pago',payment)]);
     await client.query("update solicitudes_refinanciacion set estado='aplicada' where id=$1",[requestId]);
     await audit('solicitud_refinanciacion',requestId,'aplicar',{operadorOriginal:m.autorizacion.aplicadaPor},m.creadaEn);summary.autorizaciones++;
    }
    previousTotal=BigInt(data.total);summary.revisiones++;
   } else if(event.tipo==='cobro') {
    const paymentId=stableId(lote,'pago',m.clave),amount=money(m.monto);
    const originalCash=cash?.bindings.get(m.clave);
    if(originalCash) {
     const conversion=originalCash.conversion;
     await client.query(`insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,moneda,medio,concepto,referencia,actor_username,created_at,caja_sesion_id,moneda_recibida,recibido_centavos,cotizacion_micros)
      values($1,$2,$3,$4,'ARS',$5,$6,$7,$8,$9,$10,$11,$12,$13)`,[paymentId,p.id,m.fecha,String(amount),m.medio,m.concepto,m.referencia,ACTOR,m.registradoEn,cash.sesion.id,conversion?.moneda??null,conversion?.recibidoCentavos??null,conversion?.cotizacionMicros??null]);
    }else {
    await client.query(`insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,moneda,medio,concepto,referencia,actor_username,created_at)
     values($1,$2,$3,$4,'ARS',$5,$6,$7,$8,$9)`,[paymentId,p.id,m.fecha,String(amount),m.medio,m.concepto,m.referencia,ACTOR,m.registradoEn]);
    }
    paid.set(m.clave,{amount,anulado:false});summary.cobros++;
    await audit('pago_manual',paymentId,'crear',{operadorOriginal:m.operadorOriginal},m.registradoEn);
   } else if(event.tipo==='acreditacion') {
    const paymentId=stableId(lote,'pago',m.pagoClave);
    const originalBank=cash?.accreditations.get(m.clave);
    if(cash&&!originalBank)throw failure('La acreditación de la historia no coincide con el paquete original de Caja.');
    const alreadyOriginal=originalBank&&(await client.query('select 1 from conciliaciones_transferencia where pago_id=$1',[paymentId])).rows.length;
    if(!alreadyOriginal)await client.query(`insert into conciliaciones_transferencia(pago_id,cuenta,referencia,moneda,monto_centavos,fecha_acreditacion,actor,creada_en)
     values($1,$2,$3,'ARS',$4,$5,$6,$7)`,[paymentId,m.cuenta,m.referenciaExtracto,String(money(m.monto)),m.fechaAcreditacion,originalBank?'importacion_caja_historica_local':ACTOR,m.registradoEn]);
    await audit('pago_manual',paymentId,'conciliar_transferencia',{operadorOriginal:m.operadorOriginal,procedenciaAcreditacion:m.procedencia},m.registradoEn);summary.acreditaciones++;
   } else if(event.tipo==='imputacion') {
    const revision=source.revisiones[m.revision-1];
    await client.query(`insert into imputaciones_pagos(id,pago_id,cuota_id,monto_centavos,actor_username,created_at) values($1,$2,$3,$4,$5,$6)`,[stableId(lote,'imputacion',m.clave),stableId(lote,'pago',m.pagoClave),stableId(lote,'cuota',revision.clave+':'+m.cuotaNumero),String(money(m.monto)),ACTOR,m.registradoEn]);summary.imputaciones++;
    await audit('imputacion_pago',stableId(lote,'imputacion',m.clave),'imputar',{operadorOriginal:m.operadorOriginal},m.registradoEn);
   } else {
    const payment=paid.get(m.pagoClave);if(payment.anulado)throw failure('La fuente contiene una anulación duplicada.');
    const originalCancellation=cash?.annulments.get(m.pagoClave);
    if(originalCancellation?.tipo==='correccion')await client.query('insert into correcciones_caja(pago_id,actor,motivo,creada_en) values($1,$2,$3,$4)',[stableId(lote,'pago',m.pagoClave),ACTOR,m.motivo,m.registradoEn]);
    await client.query("update pagos_manuales set estado='anulado',anulado_por=$2,motivo_anulacion=$3 where id=$1",[stableId(lote,'pago',m.pagoClave),ACTOR,m.motivo]);payment.anulado=true;summary.anulaciones++;
    await audit('pago_manual',stableId(lote,'pago',m.pagoClave),originalCancellation?.tipo==='correccion'?'corregir_cobro_cerrado':'anular',{operadorOriginal:m.operadorOriginal,motivo:m.motivo},m.registradoEn);
   }
  }
  position={celda:'replay',motivo:'replay'};
  for(const planId of planIds)await client.query('update planes_pago set activo=false where id=$1',[planId]);
  const fingerprint=await manifest(client,p.id,planIds,lote,withAccreditations&&!cash,cashState);
  await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
   values($1,$2,'aplicar',$1,$3::jsonb)`,[ACTOR,batchId,JSON.stringify({lote,huella:sourceHash,manifiesto:fingerprint,resumen:summary,procedencia:source.procedencia,plan_asignado_original_id:i.planAsignadoId,...(cash?{contexto_caja:cash.metadata}:{})})]);
  await client.query('RELEASE SAVEPOINT historical_revisions');return {...summary,reaplicado:false};
 } catch(error) {await client.query('ROLLBACK TO SAVEPOINT historical_revisions');await client.query('RELEASE SAVEPOINT historical_revisions');if(error.code==='EAA_HISTORICAL_REVISIONS')throw diagnostic.annotate(error,position);throw diagnostic.copy(failure('La reconstrucción histórica falló y se revirtió; revisá referencias e importes.'),error,{...position,celda:'registro',motivo:'copia'});}
}
module.exports={validateHistoricalRevisions,applyHistoricalRevisions};
