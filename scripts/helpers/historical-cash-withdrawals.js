// Cadena original de baja. Solo SQL dentro de la transacción de copia del coordinador.
const {isDeepStrictEqual}=require('node:util');
const {readHistoricalAccountAt}=require('./historical-account-as-of');
const ACTOR='importacion_caja_historica_local';
const fail=()=>Object.assign(new Error('La cadena original de baja o devolución requiere revisión; se revirtió el paquete.'),{code:'EAA_HISTORICAL_CASH_WITHDRAWAL',statusCode:409});
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const text=(v,min,max)=>typeof v==='string'&&v===v.trim()&&v.length>=min&&v.length<=max&&!/\u0000/.test(v);
function instant(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)||v.startsWith('0000')||!Number.isFinite(Date.parse(v))||new Date(v).toISOString()!==v)throw fail();return Date.parse(v);}
function amount(v,max=99999999999n){if(typeof v!=='string'||!/^(0|[1-9]\d*)$/.test(v)||v.length>15||BigInt(v)>max)throw fail();return BigInt(v);}
const day=v=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Cordoba',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v));
function validateHistoricalWithdrawal(b,history){
 if(!exact(b,['clave','historiaClave','procedencia','solicitud','decision','liquidaciones','aprobacion','ejecucion'])||!text(b.clave,1,100)||!text(b.historiaClave,1,64)||!exact(b.procedencia,['fuente','referencia'])||!text(b.procedencia.fuente,2,200)||!text(b.procedencia.referencia,2,1000))throw fail();
 const s=b.solicitud,d=b.decision,a=b.aprobacion,e=b.ejecucion;
 if(!exact(s,['id','canal','motivo','registrada_en','registrada_por','escrito_documento_id'])||!uuid(s.id)||!['presencial','escrito'].includes(s.canal)||!text(s.motivo,3,2000)||!text(s.registrada_por,2,120)||(s.escrito_documento_id!==null&&(!uuid(s.escrito_documento_id)||s.canal!=='escrito')))throw fail();
 if(!exact(d,['decidida_en','decidida_por','decision','nombre_autoriza','cuenta_al_decidir'])||!text(d.decidida_por,2,120)||!text(d.decision,3,2000)||!text(d.nombre_autoriza,2,120)||!exact(d.cuenta_al_decidir,['moneda','total_centavos','pagado_centavos','saldo_centavos','saldo_favor_centavos','mora','vencido_centavos'])||d.cuenta_al_decidir.moneda!=='ARS'||typeof d.cuenta_al_decidir.mora!=='string')throw fail();
 for(const k of ['total_centavos','pagado_centavos','saldo_centavos','saldo_favor_centavos','vencido_centavos'])amount(d.cuenta_al_decidir[k],999999999999999n);
 const registered=instant(s.registrada_en),decided=instant(d.decidida_en);if(decided<registered)throw fail();
 if(!Array.isArray(b.liquidaciones)||b.liquidaciones.length<1||b.liquidaciones.length>100)throw fail();
 let previous=decided;const ids=new Set();
 for(const [i,l]of b.liquidaciones.entries()){
  if(!exact(l,['id','revision','clausula','valor_viaje_centavos','retencion_centavos','devolucion_centavos','cobrado_centavos','saldo_centavos','preparada_por','preparada_en','salida_al_preparar','dias_hasta_salida_al_preparar'])||!uuid(l.id)||ids.has(l.id.toLowerCase())||l.revision!==i+1||!text(l.clausula,3,2000)||!text(l.preparada_por,2,120))throw fail();ids.add(l.id.toLowerCase());
  if(amount(l.valor_viaje_centavos)===0n||amount(l.retencion_centavos)+amount(l.devolucion_centavos)>amount(l.cobrado_centavos,999999999999999n))throw fail();amount(l.saldo_centavos,999999999999999n);
  const time=instant(l.preparada_en);if(time<previous)throw fail();previous=time;
  if((l.salida_al_preparar===null)!==(l.dias_hasta_salida_al_preparar===null))throw fail();
  if(l.salida_al_preparar!==null){const date=l.salida_al_preparar;if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date.startsWith('0000')||!Number.isInteger(l.dias_hasta_salida_al_preparar)||l.dias_hasta_salida_al_preparar!==(Date.parse(date)-Date.parse(day(s.registrada_en)))/86400000)throw fail();}
 }
 const last=b.liquidaciones.at(-1);
 if(!exact(a,['liquidacion_id','autoridad','aprobada_por','aprobada_en'])||!uuid(a.liquidacion_id)||a.liquidacion_id.toLowerCase()!==last.id.toLowerCase()||!text(a.autoridad,2,120)||!text(a.aprobada_por,2,120)||instant(a.aprobada_en)<previous)throw fail();
 if(!exact(e,['ejecutada_por','ejecutada_en','saldo_cancelado_centavos','devolucion_pendiente_centavos'])||!text(e.ejecutada_por,2,120)||instant(e.ejecutada_en)<instant(a.aprobada_en)||amount(e.saldo_cancelado_centavos,999999999999999n)!==amount(last.saldo_centavos,999999999999999n)||amount(e.devolucion_pendiente_centavos)!==amount(last.devolucion_centavos))throw fail();
 return {solicitudId:s.id};
}
async function accountAt(client,pax,at){return readHistoricalAccountAt(client,{pasajeroId:pax,corteUtc:at});}
function finance(a){return {moneda:a.cuenta.moneda,total_centavos:a.cuenta.total_centavos,pagado_centavos:a.pagado_centavos,saldo_centavos:a.saldo_centavos,saldo_favor_centavos:a.saldo_favor_centavos,vencido_centavos:a.vencido_centavos};}
async function applyHistoricalWithdrawal(client,b,history,pax,{lote,packageHash}){
 validateHistoricalWithdrawal(b,history);const s=b.solicitud,d=b.decision,a=b.aprobacion,e=b.ejecucion;
 const {rows:[p]}=await client.query('select estado from pasajeros where id=$1 for update',[pax]);if(p?.estado!=='activo')throw fail();
 if((await client.query('select 1 from solicitudes_baja where id=$1 or pasajero_id=$2 and estado in(\'pendiente\',\'autorizada\')',[s.id,pax])).rows.length)throw fail();
 if(s.escrito_documento_id!==null&&!(await client.query("select id from documentos where id=$1 and pasajero_id=$2 and tipo_documento='otro' and nombre_original is not null and visible_familia=false for update",[s.escrito_documento_id,pax])).rows.length)throw fail();
 // La mora declarada se preserva como expediente; sin política histórica no se coteja ni causa efectos.
 const decided=await accountAt(client,pax,d.decidida_en),originalMoney={...d.cuenta_al_decidir};delete originalMoney.mora;if(!isDeepStrictEqual(finance(decided),originalMoney))throw fail();
 await client.query(`insert into solicitudes_baja(id,pasajero_id,canal,motivo,registrada_por,registrada_en,escrito_documento_id) values($1,$2,$3,$4,$5,$6,$7)`,[s.id,pax,s.canal,s.motivo,ACTOR,s.registrada_en,s.escrito_documento_id]);
 await client.query(`update solicitudes_baja set estado='autorizada',decidida_por=$2,decidida_en=$3,decision=$4,nombre_autoriza=$5,cuenta_al_decidir=$6::jsonb where id=$1`,[s.id,ACTOR,d.decidida_en,d.decision,d.nombre_autoriza,JSON.stringify(d.cuenta_al_decidir)]);
 for(const l of b.liquidaciones){const now=await accountAt(client,pax,l.preparada_en);if(now.pagado_centavos!==l.cobrado_centavos||now.saldo_centavos!==l.saldo_centavos)throw fail();await client.query(`insert into liquidaciones_baja(id,solicitud_id,revision,clausula,valor_viaje_centavos,retencion_centavos,devolucion_centavos,cobrado_centavos,saldo_centavos,preparada_por,preparada_en,salida_al_preparar,dias_hasta_salida_al_preparar) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,[l.id,s.id,l.revision,l.clausula,l.valor_viaje_centavos,l.retencion_centavos,l.devolucion_centavos,l.cobrado_centavos,l.saldo_centavos,ACTOR,l.preparada_en,l.salida_al_preparar,l.dias_hasta_salida_al_preparar]);}
 const latest=b.liquidaciones.at(-1);
 for(const time of [a.aprobada_en,e.ejecutada_en]){const now=await accountAt(client,pax,time);if(now.pagado_centavos!==latest.cobrado_centavos||now.saldo_centavos!==latest.saldo_centavos||now.cuotas.some(q=>q.estado==='vencida'))throw fail();}
 await client.query(`insert into aprobaciones_liquidacion_baja(liquidacion_id,autoridad,aprobada_por,aprobada_en) values($1,$2,$3,$4)`,[a.liquidacion_id,a.autoridad,ACTOR,a.aprobada_en]);
 await client.query(`insert into bajas_ejecutadas(solicitud_id,pasajero_id,liquidacion_id,saldo_cancelado_centavos,devolucion_pendiente_centavos,ejecutada_por,ejecutada_en) values($1,$2,$3,$4,$5,$6,$7)`,[s.id,pax,a.liquidacion_id,e.saldo_cancelado_centavos,e.devolucion_pendiente_centavos,ACTOR,e.ejecutada_en]);
 await client.query("update pasajeros set estado='baja' where id=$1",[pax]);
 await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle,created_at) values('solicitud_baja',$1,'importar_cadena_original',$2,$3::jsonb,$4)`,[s.id,ACTOR,JSON.stringify({lote,paquete_huella:packageHash,fuente_original:b,cotejo:{metodo:'evidencia_financiera_al_corte',alcance_financiero:decided.alcance,campos_cotejados:Object.keys(originalMoney),campos_preservados_no_cotejados:['decision.cuenta_al_decidir.mora'],politica_mora_historica_verificada:false,cuenta_al_decidir_totalmente_verificada:false,cortes:{decision:d.decidida_en,liquidaciones:b.liquidaciones.map(l=>l.preparada_en),aprobacion:a.aprobada_en,ejecucion:e.ejecutada_en}}}),e.ejecutada_en]);
}
module.exports={validateHistoricalWithdrawal,applyHistoricalWithdrawal};
