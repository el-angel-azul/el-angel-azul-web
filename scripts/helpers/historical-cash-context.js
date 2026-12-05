// Contexto INTERNO de cobros originales; todavía NO es un importador de paquetes.
const {historicalDocument,historicalIdentityKey}=require('./historical-identity');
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
 if(!exact(p,['formato','procedencia','turno','historias','vinculosCobros','acreditaciones','bajas'])||![1,2].includes(p.formato)||
  !exact(p.procedencia,['fuente','referencia'])||!['fuente','referencia'].every(k=>typeof p.procedencia[k]==='string'&&p.procedencia[k].length>=2&&p.procedencia[k].length<=(k==='fuente'?200:1000))||
  !Array.isArray(p.historias)||p.historias.length<1||p.historias.length>100||!Array.isArray(p.vinculosCobros)||p.vinculosCobros.length>2000||
  !Array.isArray(p.acreditaciones)||p.acreditaciones.length>2000||!Array.isArray(p.bajas)||p.bajas.length>100||Buffer.byteLength(JSON.stringify(p))>8*1024*1024)throw fail();
 validateHistoricalCashSession(p.turno);
 const packageSource=require('./historical-cash-package-source').validateHistoricalCashPackageSource(p);
 const histories=new Map(),identities=new Set();
 for(const h of p.historias){
  if(!exact(h,['clave','fuente'])||!key(h.clave)||histories.has(h.clave))throw fail();
  require('./historical-revisions').validateHistoricalRevisions(h.fuente);
  const identity=historicalIdentityKey(h.fuente.pasajero,h.fuente.formato);if(identities.has(identity))throw fail();identities.add(identity);histories.set(h.clave,h.fuente);
 }
 if(!histories.has(context.historiaClave)||JSON.stringify(histories.get(context.historiaClave))!==JSON.stringify(source))throw fail();
 const movements=new Map(p.turno.movimientos.map(m=>[m.clave,m])),seen=new Set(),payments=new Set(),bindings=new Map();
 for(const link of p.vinculosCobros){
  if(!exact(link,['movimientoClave','historiaClave','pagoClave'])||typeof link.movimientoClave!=='string'||typeof link.pagoClave!=='string'||!histories.has(link.historiaClave))throw fail();
  const m=movements.get(link.movimientoClave),h=histories.get(link.historiaClave),q=h.movimientos.find(q=>q.tipo==='cobro'&&q.clave===link.pagoClave),paymentKey=JSON.stringify([link.historiaClave,link.pagoClave]);
  if(!m||m.tipo!=='cobro'||m.vinculo.unidad!=='estudiantil'||!q||seen.has(m.clave)||payments.has(paymentKey))throw fail();
  const i=h.pasajero;
  if(historicalIdentityKey(m.vinculo,p.turno.formato)!==historicalIdentityKey(i,h.formato)||m.vinculo.grupoId.toLowerCase()!==i.grupoId.toLowerCase()||m.vinculo.viajeId.toLowerCase()!==i.viajeId.toLowerCase()||
    q.fecha!==m.fecha||q.registradoEn!==m.registradoEn||q.medio!==m.medio||cents(q.monto)!==m.montoArsCentavos||q.concepto!==m.concepto||q.referencia!==m.referencia||q.operadorOriginal!==m.operadorOriginal)throw fail();
  seen.add(m.clave);payments.add(paymentKey);if(link.historiaClave===context.historiaClave)bindings.set(link.pagoClave,structuredClone(m));
 }
 if(p.turno.movimientos.some(m=>m.tipo==='cobro'&&m.vinculo.unidad==='estudiantil'&&!seen.has(m.clave)))throw fail();
 // Cada historia declarada debe participar; recibos ARS anteriores ajenos al turno
 // siguen explícitos en la historia y no se les inventa una sesión.
 if(p.historias.some(h=>!p.vinculosCobros.some(v=>v.historiaClave===h.clave)))throw fail();
 const sessionId=stable(context.lotePaquete,'sesion',p.turno.sesion.clave),loteHijo='hc_'+hash([context.lotePaquete,context.historiaClave]).slice(0,40),s=p.turno.sesion;
 const arqueo={contado:p.turno.arqueo.contado,esperado:p.turno.arqueo.esperado,diferencia:p.turno.arqueo.diferencia,ingresos:p.turno.arqueo.ingresos,ingresosPorUnidad:p.turno.arqueo.ingresosPorUnidad,
  egresos:p.turno.arqueo.egresos.map(e=>{const m=movements.get(e.clave);return {id:stable(context.lotePaquete,'movimiento',m.clave),moneda:m.moneda,monto_centavos:m.montoCentavos,tipo:m.clase,concepto:m.concepto,referencia:m.referencia,actor:ACTOR,creado_en:m.registradoEn};}),devoluciones:p.turno.movimientos.filter(m=>m.tipo==='devolucion').map(m=>({solicitud_id:m.solicitudId,moneda:'ARS',monto_centavos:m.montoCentavos,medio:m.medio,referencia:m.referencia,actor:ACTOR,creado_en:m.registradoEn})),...(s.observacion?{observacion:s.observacion}:{})};
 const metadata={lote_paquete:context.lotePaquete,historia_clave:context.historiaClave,paquete_huella:hash(p),sesion_id:sessionId};
 const movimientoIds=new Map(p.turno.movimientos.map(m=>[m.clave,stable(context.lotePaquete,'movimiento',m.clave)]));
 for(const link of p.vinculosCobros){const lote='hc_'+hash([context.lotePaquete,link.historiaClave]).slice(0,40),s=hash(['importacion_revisiones_local',lote,'pago',link.pagoClave]);movimientoIds.set(link.movimientoClave,`${s.slice(0,8)}-${s.slice(8,12)}-5${s.slice(13,16)}-a${s.slice(17,20)}-${s.slice(20,32)}`);}
 return {loteHijo,bindings,metadata,movimientoIds,accreditations:new Map([...packageSource.bankLinks].filter(([key])=>JSON.parse(key)[0]===context.historiaClave).map(([key,b])=>[JSON.parse(key)[1],structuredClone(b)])),annulments:new Map([...packageSource.annulments].filter(([key])=>JSON.parse(key)[0]===context.historiaClave).map(([key,m])=>[JSON.parse(key)[1],structuredClone(m)])),targets:p.historias.map(h=>({identity:structuredClone(h.fuente.pasajero),document:historicalDocument(h.fuente.pasajero,h.fuente.formato)})),childBatches:p.historias.map(h=>'hc_'+hash([context.lotePaquete,h.clave]).slice(0,40)).sort(),sesion:{id:sessionId,abierta_en:s.abiertaEn,abierta_por:s.abiertaPor,inicial:structuredClone(s.inicial),cerrada_en:s.cerradaEn,cerrada_por:s.cerradaPor,arqueo:structuredClone(arqueo)},reserva:{entidad:ACTOR,entidad_id:sessionId,accion:'preparar',actor_username:ACTOR,detalle:{lote:context.lotePaquete,huella:hash(p),fuente:structuredClone(p)}}};
}
async function lockHistoricalCashContext(client,prepared){
 await client.query('select pg_advisory_xact_lock(hashtext($1))',[ACTOR+':lote:'+prepared.metadata.lote_paquete]);
 // Todos los lotes hijos antes de cualquier pasajero: compatible con standalone.
 for(const lote of prepared.childBatches)await client.query('select pg_advisory_xact_lock(hashtext($1))',['importacion_revisiones_local:'+lote]);
 const ids=[];
 for(const target of prepared.targets){
  const t=target.identity,document=target.document;
  const {rows}=await client.query(`select p.id from pasajeros p join personas pe on pe.id=p.persona_id join contratos c on c.id=p.contrato_id where c.codigo_contrato=$1 and pe.tipo_documento=$5 and pe.numero_documento=$2 and p.grupo_id=$3 and p.viaje_id=$4 and c.grupo_id=p.grupo_id and c.viaje_id=p.viaje_id`,[t.contratoCodigo,document.numero,t.grupoId,t.viajeId,document.tipo]);
  if(rows.length!==1)throw fail();ids.push(rows[0].id);
 }
 if(new Set(ids).size!==ids.length)throw fail();
 const {rows}=await client.query('select id from pasajeros where id=any($1::uuid[]) order by id for update',[ids.sort()]);if(rows.length!==ids.length)throw fail();
}
async function verifyHistoricalCashMaterialization(client,prepared,{complete=false}={}){
 const source=prepared.reserva.detalle.fuente,expectedPayments=new Map(),expectedExpenses=new Map(),expectedCorrections=new Map(),expectedRefunds=new Map(),expectedBank=new Map(),required=new Set(),requiredBank=new Set();
 const histories=new Map(source.historias.map(h=>[h.clave,h.fuente])),links=new Map(source.vinculosCobros.map(v=>[v.movimientoClave,v])),applied=new Set();
 const {rows:done}=await client.query(`select actor_username,detalle from eventos_administrativos where entidad='importacion_revisiones_local' and accion='aplicar' and detalle->>'lote'=any($1::text[])`,[prepared.childBatches]);
 for(const event of done){const h=source.historias.find(h=>'hc_'+hash([prepared.metadata.lote_paquete,h.clave]).slice(0,40)===event.detalle.lote);if(!h||event.actor_username!=='importacion_revisiones_local'||event.detalle.huella!==hash(h.fuente)||!isDeepStrictEqual(event.detalle.contexto_caja,{...prepared.metadata,historia_clave:h.clave}))throw fail();applied.add(h.clave);}
 for(const m of source.turno.movimientos){
  const created=String(BigInt(Date.parse(m.registradoEn))*1000n),id=prepared.movimientoIds.get(m.clave);
  if(m.tipo==='egreso')expectedExpenses.set(id,{id,sesion_id:prepared.sesion.id,moneda:m.moneda,monto_centavos:m.montoCentavos,tipo:m.clase,concepto:m.concepto,referencia:m.referencia,actor:ACTOR,creado_micros:created});
  else if(m.tipo==='devolucion')expectedRefunds.set(m.solicitudId.toLowerCase(),{solicitud_id:m.solicitudId.toLowerCase(),sesion_id:prepared.sesion.id,monto_centavos:m.montoCentavos,medio:m.medio,referencia:m.referencia,actor:ACTOR,creado_micros:created});
  else if(m.tipo==='cobro'){
   let passenger=null,actor=ACTOR;
   if(m.vinculo.unidad==='estudiantil'){const link=links.get(m.clave),h=histories.get(link.historiaClave),i=h.pasajero,document=historicalDocument(i,h.formato);const {rows}=await client.query(`select p.id from pasajeros p join personas pe on pe.id=p.persona_id join contratos c on c.id=p.contrato_id where pe.tipo_documento=$5 and pe.numero_documento=$1 and c.codigo_contrato=$2 and p.grupo_id=$3 and p.viaje_id=$4`,[document.numero,i.contratoCodigo,i.grupoId,i.viajeId,document.tipo]);if(rows.length!==1)throw fail();passenger=rows[0].id;actor='importacion_revisiones_local';if(applied.has(link.historiaClave))required.add(id);}
   const tourism=m.vinculo.unidad==='turismo',cancel=source.turno.movimientos.find(e=>['anulacion','correccion'].includes(e.tipo)&&e.pagoClave===m.clave);
   expectedPayments.set(id,{row:{id,pasajero_id:passenger,fecha:m.fecha,monto_centavos:m.montoArsCentavos,moneda:'ARS',medio:m.medio,concepto:m.concepto,referencia:m.referencia,estado:'confirmado',actor_username:actor,anulado_por:null,motivo_anulacion:null,creado_micros:created,caja_sesion_id:prepared.sesion.id,moneda_recibida:m.conversion?.moneda??null,recibido_centavos:m.conversion?.recibidoCentavos??null,cotizacion_micros:m.conversion?.cotizacionMicros??null,paquete_turismo_id:tourism?(m.vinculo.paqueteId?.toLowerCase()??null):null,paquete_turismo:tourism?m.vinculo.paquete:null,cliente_turismo:tourism?m.vinculo.cliente:null,tipo_cobro_turismo:tourism?m.vinculo.tipoCobro:null},cancel});
   if(cancel?.tipo==='correccion')expectedCorrections.set(id,{pago_id:id,actor,motivo:cancel.motivo,creada_micros:String(BigInt(Date.parse(cancel.registradoEn))*1000n)});
  }
 }
 for(const b of source.acreditaciones){const id=prepared.movimientoIds.get(b.movimientoClave);expectedBank.set(id,{pago_id:id,cuenta:b.cuenta,referencia:b.referenciaExtracto,moneda:b.moneda,monto_centavos:b.montoCentavos,fecha_acreditacion:b.fechaAcreditacion,actor:ACTOR,creada_micros:String(BigInt(Date.parse(b.registradoEn))*1000n)});}
 for(const h of source.historias)if(applied.has(h.clave))for(const a of h.fuente.movimientos.filter(m=>m.tipo==='acreditacion')){const link=source.vinculosCobros.find(l=>l.historiaClave===h.clave&&l.pagoClave===a.pagoClave);if(!link)throw fail();requiredBank.add(prepared.movimientoIds.get(link.movimientoClave));}
 const ids=[...expectedPayments.keys()];
 const {rows:payments}=await client.query(`select id,pasajero_id,fecha::text,monto_centavos::text,moneda,medio,concepto,referencia,estado,actor_username,anulado_por,motivo_anulacion,round(extract(epoch from created_at)*1000000)::text as creado_micros,caja_sesion_id,moneda_recibida,recibido_centavos::text,cotizacion_micros::text,paquete_turismo_id,paquete_turismo,cliente_turismo,tipo_cobro_turismo from pagos_manuales where caja_sesion_id=$1 or id=any($2::uuid[])`,[prepared.sesion.id,ids]);
 for(const row of payments){const expected=expectedPayments.get(row.id);if(!expected)throw fail();const wanted={...expected.row};if(expected.cancel&&(row.estado==='anulado'||complete||required.has(row.id))){wanted.estado='anulado';wanted.anulado_por=wanted.actor_username;wanted.motivo_anulacion=expected.cancel.motivo;}if(!isDeepStrictEqual(row,wanted))throw fail();}
 if((complete&&payments.length!==expectedPayments.size)||[...required].some(id=>!payments.some(p=>p.id===id)))throw fail();
 async function subset(actual,expected,id){for(const row of actual)if(!isDeepStrictEqual(row,expected.get(row[id])))throw fail();if(complete&&actual.length!==expected.size)throw fail();}
 const {rows:expenses}=await client.query(`select id,sesion_id,moneda,monto_centavos::text,tipo,concepto,referencia,actor,round(extract(epoch from creado_en)*1000000)::text as creado_micros from caja_egresos where sesion_id=$1 or id=any($2::uuid[])`,[prepared.sesion.id,[...expectedExpenses.keys()]]);await subset(expenses,expectedExpenses,'id');
 const {rows:refunds}=await client.query(`select solicitud_id,sesion_id,monto_centavos::text,medio,referencia,actor,round(extract(epoch from creado_en)*1000000)::text as creado_micros from caja_devoluciones where sesion_id=$1 or solicitud_id=any($2::uuid[])`,[prepared.sesion.id,[...expectedRefunds.keys()]]);await subset(refunds,expectedRefunds,'solicitud_id');
 const {rows:corrections}=await client.query(`select c.pago_id,c.actor,c.motivo,round(extract(epoch from c.creada_en)*1000000)::text as creada_micros from correcciones_caja c join pagos_manuales p on p.id=c.pago_id where p.caja_sesion_id=$1 or c.pago_id=any($2::uuid[])`,[prepared.sesion.id,ids]);await subset(corrections,expectedCorrections,'pago_id');
 for(const row of payments)if(row.estado==='anulado'&&expectedCorrections.has(row.id)&&!corrections.some(c=>c.pago_id===row.id))throw fail();
 const {rows:bank}=await client.query(`select c.pago_id,c.cuenta,c.referencia,c.moneda,c.monto_centavos::text,c.fecha_acreditacion::text,c.actor,round(extract(epoch from c.creada_en)*1000000)::text as creada_micros from conciliaciones_transferencia c join pagos_manuales p on p.id=c.pago_id where p.caja_sesion_id=$1 or c.pago_id=any($2::uuid[]) or p.pasajero_id=any($3::uuid[])`,[prepared.sesion.id,ids,[...new Set([...expectedPayments.values()].map(e=>e.row.pasajero_id).filter(Boolean))]]);await subset(bank,expectedBank,'pago_id');if([...requiredBank].some(id=>!bank.some(b=>b.pago_id===id)))throw fail();
 return {paymentIds:ids,expenseIds:[...expectedExpenses.keys()],refundIds:[...expectedRefunds.keys()]};
}
async function verifyHistoricalCashSession(client,prepared){
 const {rows:[s]}=await client.query(`select id,abierta_por,inicial,cerrada_por,arqueo,
  round(extract(epoch from abierta_en)*1000000)::text as abierta_micros,
  round(extract(epoch from cerrada_en)*1000000)::text as cerrada_micros from caja_sesiones where id=$1 for update`,[prepared.sesion.id]);
 const e=prepared.sesion;
 if(!s||s.abierta_micros!==String(BigInt(Date.parse(e.abierta_en))*1000n)||s.cerrada_micros!==String(BigInt(Date.parse(e.cerrada_en))*1000n)||s.abierta_por!==e.abierta_por||s.cerrada_por!==e.cerrada_por||!isDeepStrictEqual(s.inicial,e.inicial)||!isDeepStrictEqual(s.arqueo,e.arqueo))throw fail();
 const {rows:events}=await client.query(`select entidad,entidad_id,accion,actor_username,detalle,round(extract(epoch from created_at)*1000000)::text as created_micros from eventos_administrativos where entidad=$1 and entidad_id=$2 and accion='preparar' order by id`,[ACTOR,e.id]);
 if(events.length!==1||events[0].actor_username!==ACTOR||!isDeepStrictEqual(events[0].detalle,prepared.reserva.detalle))throw fail();
 await verifyHistoricalCashMaterialization(client,prepared);
 return {sesion:s,reserva:events[0]};
}
module.exports={prepareHistoricalCashContext,lockHistoricalCashContext,verifyHistoricalCashSession,verifyHistoricalCashMaterialization};
