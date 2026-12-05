// Contexto INTERNO de cobros originales; todavía NO es un importador de paquetes.
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {validateHistoricalCashSession}=require('./historical-cash-session');
const ACTOR='importacion_caja_historica_local';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fail=()=>Object.assign(new Error('El contexto original de Caja requiere revisión; este tramo no importa paquetes completos.'),{code:'EAA_HISTORICAL_CASH_CONTEXT',statusCode:409});
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(v);
function stable(lote,type,value){const s=hash([ACTOR,lote,type,value]);return `${s.slice(0,8)}-${s.slice(8,12)}-5${s.slice(13,16)}-a${s.slice(17,20)}-${s.slice(20,32)}`;}
function cents(v){const [a,b='']=v.split('.');return String(BigInt(a)*100n+BigInt(b.padEnd(2,'0')));}
function prepareHistoricalCashContext(source,context){
 if(!exact(context,['paquete','lotePaquete','historiaClave'])||!key(context.lotePaquete)||!key(context.historiaClave))throw fail();
 const p=context.paquete;
 if(!exact(p,['formato','procedencia','turno','historias','vinculosCobros','acreditaciones','bajas'])||p.formato!==1||
  !exact(p.procedencia,['fuente','referencia'])||!['fuente','referencia'].every(k=>typeof p.procedencia[k]==='string'&&p.procedencia[k].length>=2&&p.procedencia[k].length<=(k==='fuente'?200:1000))||
  !Array.isArray(p.historias)||p.historias.length<1||p.historias.length>100||!Array.isArray(p.vinculosCobros)||p.vinculosCobros.length>2000||
  !Array.isArray(p.acreditaciones)||p.acreditaciones.length||!Array.isArray(p.bajas)||p.bajas.length||Buffer.byteLength(JSON.stringify(p))>8*1024*1024)throw fail();
 validateHistoricalCashSession(p.turno);
 // Esta extensión no omite silenciosamente historia todavía no coordinada.
 if(p.turno.movimientos.some(m=>!['cobro','egreso'].includes(m.tipo)))throw fail();
 const histories=new Map(),identities=new Set();
 for(const h of p.historias){
  if(!exact(h,['clave','fuente'])||!key(h.clave)||histories.has(h.clave))throw fail();
  require('./historical-revisions').validateHistoricalRevisions(h.fuente);
  if(h.fuente.movimientos.some(m=>['anulacion','acreditacion'].includes(m.tipo)))throw fail();
  const identity=JSON.stringify([h.fuente.pasajero.contratoCodigo,h.fuente.pasajero.dni]);if(identities.has(identity))throw fail();identities.add(identity);histories.set(h.clave,h.fuente);
 }
 if(!histories.has(context.historiaClave)||JSON.stringify(histories.get(context.historiaClave))!==JSON.stringify(source))throw fail();
 const movements=new Map(p.turno.movimientos.map(m=>[m.clave,m])),seen=new Set(),payments=new Set(),bindings=new Map();
 for(const link of p.vinculosCobros){
  if(!exact(link,['movimientoClave','historiaClave','pagoClave'])||typeof link.movimientoClave!=='string'||typeof link.pagoClave!=='string'||!histories.has(link.historiaClave))throw fail();
  const m=movements.get(link.movimientoClave),h=histories.get(link.historiaClave),q=h.movimientos.find(q=>q.tipo==='cobro'&&q.clave===link.pagoClave),paymentKey=JSON.stringify([link.historiaClave,link.pagoClave]);
  if(!m||m.tipo!=='cobro'||m.vinculo.unidad!=='estudiantil'||!q||seen.has(m.clave)||payments.has(paymentKey))throw fail();
  const i=h.pasajero;
  if(m.vinculo.contratoCodigo!==i.contratoCodigo||m.vinculo.dni!==i.dni||m.vinculo.grupoId.toLowerCase()!==i.grupoId.toLowerCase()||m.vinculo.viajeId.toLowerCase()!==i.viajeId.toLowerCase()||
    q.fecha!==m.fecha||q.registradoEn!==m.registradoEn||q.medio!==m.medio||cents(q.monto)!==m.montoArsCentavos||q.concepto!==m.concepto||q.referencia!==m.referencia||q.operadorOriginal!==m.operadorOriginal)throw fail();
  seen.add(m.clave);payments.add(paymentKey);if(link.historiaClave===context.historiaClave)bindings.set(link.pagoClave,structuredClone(m));
 }
 if(p.turno.movimientos.some(m=>m.tipo==='cobro'&&m.vinculo.unidad==='estudiantil'&&!seen.has(m.clave)))throw fail();
 // Cada historia declarada debe participar; recibos ARS anteriores ajenos al turno
 // siguen explícitos en la historia y no se les inventa una sesión.
 if(p.historias.some(h=>!p.vinculosCobros.some(v=>v.historiaClave===h.clave)))throw fail();
 const sessionId=stable(context.lotePaquete,'sesion',p.turno.sesion.clave),loteHijo='hc_'+hash([context.lotePaquete,context.historiaClave]).slice(0,40),s=p.turno.sesion;
 const arqueo={contado:p.turno.arqueo.contado,esperado:p.turno.arqueo.esperado,diferencia:p.turno.arqueo.diferencia,ingresos:p.turno.arqueo.ingresos,ingresosPorUnidad:p.turno.arqueo.ingresosPorUnidad,
  egresos:p.turno.arqueo.egresos.map(e=>{const m=movements.get(e.clave);return {id:stable(context.lotePaquete,'movimiento',m.clave),moneda:m.moneda,monto_centavos:m.montoCentavos,tipo:m.clase,concepto:m.concepto,referencia:m.referencia,actor:ACTOR,creado_en:m.registradoEn};}),devoluciones:[],...(s.observacion?{observacion:s.observacion}:{})};
 const metadata={lote_paquete:context.lotePaquete,historia_clave:context.historiaClave,paquete_huella:hash(p),sesion_id:sessionId};
 return {loteHijo,bindings,metadata,movimientoIds:new Map(p.turno.movimientos.map(m=>[m.clave,stable(context.lotePaquete,'movimiento',m.clave)])),targets:p.historias.map(h=>structuredClone(h.fuente.pasajero)),childBatches:p.historias.map(h=>'hc_'+hash([context.lotePaquete,h.clave]).slice(0,40)).sort(),sesion:{id:sessionId,abierta_en:s.abiertaEn,abierta_por:s.abiertaPor,inicial:structuredClone(s.inicial),cerrada_en:s.cerradaEn,cerrada_por:s.cerradaPor,arqueo:structuredClone(arqueo)},reserva:{entidad:ACTOR,entidad_id:sessionId,accion:'preparar',actor_username:ACTOR,detalle:{lote:context.lotePaquete,huella:hash(p),fuente:structuredClone(p)}}};
}
async function lockHistoricalCashContext(client,prepared){
 await client.query('select pg_advisory_xact_lock(hashtext($1))',[ACTOR+':lote:'+prepared.metadata.lote_paquete]);
 // Todos los lotes hijos antes de cualquier pasajero: compatible con standalone.
 for(const lote of prepared.childBatches)await client.query('select pg_advisory_xact_lock(hashtext($1))',['importacion_revisiones_local:'+lote]);
 const ids=[];
 for(const t of prepared.targets){
  const {rows}=await client.query(`select p.id from pasajeros p join personas pe on pe.id=p.persona_id join contratos c on c.id=p.contrato_id where c.codigo_contrato=$1 and pe.tipo_documento='DNI' and pe.numero_documento=$2 and p.grupo_id=$3 and p.viaje_id=$4 and c.grupo_id=p.grupo_id and c.viaje_id=p.viaje_id`,[t.contratoCodigo,t.dni,t.grupoId,t.viajeId]);
  if(rows.length!==1)throw fail();ids.push(rows[0].id);
 }
 if(new Set(ids).size!==ids.length)throw fail();
 const {rows}=await client.query('select id from pasajeros where id=any($1::uuid[]) order by id for update',[ids.sort()]);if(rows.length!==ids.length)throw fail();
}
async function verifyMaterializedCashSubset(client,prepared){
 const source=prepared.reserva.detalle.fuente,expectedPayments=new Map(),expectedExpenses=new Map();
 const histories=new Map(source.historias.map(h=>[h.clave,h.fuente])),links=new Map(source.vinculosCobros.map(v=>[v.movimientoClave,v]));
 for(const m of source.turno.movimientos){
  const created=String(BigInt(Date.parse(m.registradoEn))*1000n);
  if(m.tipo==='egreso')expectedExpenses.set(prepared.movimientoIds.get(m.clave),{id:prepared.movimientoIds.get(m.clave),sesion_id:prepared.sesion.id,moneda:m.moneda,monto_centavos:m.montoCentavos,tipo:m.clase,concepto:m.concepto,referencia:m.referencia,actor:ACTOR,creado_micros:created});
  else if(m.tipo==='cobro'){
   let paymentId=prepared.movimientoIds.get(m.clave),passenger=null,actor=ACTOR;
   if(m.vinculo.unidad==='estudiantil'){
    const link=links.get(m.clave),h=histories.get(link.historiaClave),i=h.pasajero;
    const {rows}=await client.query(`select p.id from pasajeros p join personas pe on pe.id=p.persona_id join contratos c on c.id=p.contrato_id where pe.tipo_documento='DNI' and pe.numero_documento=$1 and c.codigo_contrato=$2 and p.grupo_id=$3 and p.viaje_id=$4`,[i.dni,i.contratoCodigo,i.grupoId,i.viajeId]);if(rows.length!==1)throw fail();passenger=rows[0].id;
    const lote='hc_'+hash([prepared.metadata.lote_paquete,link.historiaClave]).slice(0,40),s=hash(['importacion_revisiones_local',lote,'pago',link.pagoClave]);paymentId=`${s.slice(0,8)}-${s.slice(8,12)}-5${s.slice(13,16)}-a${s.slice(17,20)}-${s.slice(20,32)}`;actor='importacion_revisiones_local';
   }
   const tourism=m.vinculo.unidad==='turismo';
   expectedPayments.set(paymentId,{id:paymentId,pasajero_id:passenger,fecha:m.fecha,monto_centavos:m.montoArsCentavos,moneda:'ARS',medio:m.medio,concepto:m.concepto,referencia:m.referencia,estado:'confirmado',actor_username:actor,anulado_por:null,motivo_anulacion:null,creado_micros:created,caja_sesion_id:prepared.sesion.id,moneda_recibida:m.conversion?.moneda??null,recibido_centavos:m.conversion?.recibidoCentavos??null,cotizacion_micros:m.conversion?.cotizacionMicros??null,paquete_turismo_id:tourism?(m.vinculo.paqueteId?.toLowerCase()??null):null,paquete_turismo:tourism?m.vinculo.paquete:null,cliente_turismo:tourism?m.vinculo.cliente:null,tipo_cobro_turismo:tourism?m.vinculo.tipoCobro:null});
  }
 }
 const {rows:payments}=await client.query(`select id,pasajero_id,fecha::text,monto_centavos::text,moneda,medio,concepto,referencia,estado,actor_username,anulado_por,motivo_anulacion,round(extract(epoch from created_at)*1000000)::text as creado_micros,caja_sesion_id,moneda_recibida,recibido_centavos::text,cotizacion_micros::text,paquete_turismo_id,paquete_turismo,cliente_turismo,tipo_cobro_turismo from pagos_manuales where caja_sesion_id=$1`,[prepared.sesion.id]);
 for(const row of payments)if(!isDeepStrictEqual(row,expectedPayments.get(row.id)))throw fail();
 const {rows:expenses}=await client.query(`select id,sesion_id,moneda,monto_centavos::text,tipo,concepto,referencia,actor,round(extract(epoch from creado_en)*1000000)::text as creado_micros from caja_egresos where sesion_id=$1`,[prepared.sesion.id]);
 for(const row of expenses)if(!isDeepStrictEqual(row,expectedExpenses.get(row.id)))throw fail();
 const {rows:[extra]}=await client.query(`select exists(select 1 from caja_devoluciones where sesion_id=$1) or exists(select 1 from correcciones_caja c join pagos_manuales p on p.id=c.pago_id where p.caja_sesion_id=$1) or exists(select 1 from conciliaciones_transferencia c join pagos_manuales p on p.id=c.pago_id where p.caja_sesion_id=$1) as hay`,[prepared.sesion.id]);if(extra.hay)throw fail();
 // No se devuelve este subconjunto variable para incluirlo en el manifiesto hijo:
 // los demás hijos y movimientos declarados pueden materializarse legítimamente después.
}
async function verifyHistoricalCashSession(client,prepared){
 const {rows:[s]}=await client.query(`select id,abierta_por,inicial,cerrada_por,arqueo,
  round(extract(epoch from abierta_en)*1000000)::text as abierta_micros,
  round(extract(epoch from cerrada_en)*1000000)::text as cerrada_micros from caja_sesiones where id=$1 for update`,[prepared.sesion.id]);
 const e=prepared.sesion;
 if(!s||s.abierta_micros!==String(BigInt(Date.parse(e.abierta_en))*1000n)||s.cerrada_micros!==String(BigInt(Date.parse(e.cerrada_en))*1000n)||s.abierta_por!==e.abierta_por||s.cerrada_por!==e.cerrada_por||!isDeepStrictEqual(s.inicial,e.inicial)||!isDeepStrictEqual(s.arqueo,e.arqueo))throw fail();
 const {rows:events}=await client.query(`select entidad,entidad_id,accion,actor_username,detalle,round(extract(epoch from created_at)*1000000)::text as created_micros from eventos_administrativos where entidad=$1 and entidad_id=$2 and accion='preparar' order by id`,[ACTOR,e.id]);
 if(events.length!==1||events[0].actor_username!==ACTOR||!isDeepStrictEqual(events[0].detalle,prepared.reserva.detalle))throw fail();
 await verifyMaterializedCashSubset(client,prepared);
 return {sesion:s,reserva:events[0]};
}
module.exports={prepareHistoricalCashContext,lockHistoricalCashContext,verifyHistoricalCashSession};
