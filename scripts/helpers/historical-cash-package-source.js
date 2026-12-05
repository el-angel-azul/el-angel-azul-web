// Contrato explícito del paquete; no transforma la fuente ni acepta originales.
const {historicalIdentityKey}=require('./historical-identity');
const {isDeepStrictEqual}=require('node:util');
const {validateHistoricalCashSession}=require('./historical-cash-session');
const {validateHistoricalWithdrawal}=require('./historical-cash-withdrawals');
const fail=()=>Object.assign(new Error('El paquete original de Caja está incompleto o no concilia; no se importó el lote.'),{code:'EAA_HISTORICAL_CASH_PACKAGE',statusCode:409});
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const text=(v,min,max)=>typeof v==='string'&&v===v.trim()&&v.length>=min&&v.length<=max&&!/\u0000/.test(v);
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(v);
function timestamp(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)||v.startsWith('0000')||!Number.isFinite(Date.parse(v))||new Date(v).toISOString()!==v)throw fail();return Date.parse(v);}
const compare=(a,b)=>timestamp(a.registradoEn)-timestamp(b.registradoEn)||a.secuencia-b.secuencia;
function validateHistoricalCashPackageSource(p){
 if(!exact(p,['formato','procedencia','turno','historias','vinculosCobros','acreditaciones','bajas'])||![1,2].includes(p.formato)||!exact(p.procedencia,['fuente','referencia'])||!text(p.procedencia.fuente,2,200)||!text(p.procedencia.referencia,2,1000)||!Array.isArray(p.historias)||p.historias.length<1||p.historias.length>100||!Array.isArray(p.vinculosCobros)||p.vinculosCobros.length>2000||!Array.isArray(p.acreditaciones)||p.acreditaciones.length>2000||!Array.isArray(p.bajas)||p.bajas.length>100||Buffer.byteLength(JSON.stringify(p))>8*1024*1024)throw fail();
 if(p.turno?.formato!==p.formato||p.formato===1&&p.historias.some(h=>h?.fuente?.formato!==1))throw fail();
 validateHistoricalCashSession(p.turno);
 const histories=new Map(),identities=new Set(),movements=new Map(p.turno.movimientos.map(m=>[m.clave,m]));
 for(const h of p.historias){if(!exact(h,['clave','fuente'])||!key(h.clave)||histories.has(h.clave))throw fail();require('./historical-revisions').validateHistoricalRevisions(h.fuente);const i=h.fuente.pasajero,id=historicalIdentityKey(i,h.fuente.formato);if(identities.has(id))throw fail();identities.add(id);histories.set(h.clave,h.fuente);}
 const links=new Map(),receiptKeys=new Set(),annulments=new Map();
 for(const l of p.vinculosCobros){if(!exact(l,['movimientoClave','historiaClave','pagoClave'])||!histories.has(l.historiaClave)||typeof l.movimientoClave!=='string'||typeof l.pagoClave!=='string'||links.has(l.movimientoClave))throw fail();const m=movements.get(l.movimientoClave),h=histories.get(l.historiaClave),q=h.movimientos.find(q=>q.tipo==='cobro'&&q.clave===l.pagoClave),pk=JSON.stringify([l.historiaClave,l.pagoClave]);if(!m||m.tipo!=='cobro'||m.vinculo.unidad!=='estudiantil'||!q||receiptKeys.has(pk))throw fail();receiptKeys.add(pk);links.set(m.clave,l);}
 if(p.turno.movimientos.some(m=>m.tipo==='cobro'&&m.vinculo.unidad==='estudiantil'&&!links.has(m.clave))||p.historias.some(h=>!p.vinculosCobros.some(l=>l.historiaClave===h.clave)))throw fail();
 for(const m of p.turno.movimientos.filter(m=>['anulacion','correccion'].includes(m.tipo))){const payment=movements.get(m.pagoClave);if(payment.vinculo.unidad==='estudiantil'){const l=links.get(payment.clave),h=histories.get(l.historiaClave),a=h.movimientos.filter(e=>e.tipo==='anulacion'&&e.pagoClave===l.pagoClave);if(a.length!==1||a[0].registradoEn!==m.registradoEn||a[0].operadorOriginal!==m.operadorOriginal||a[0].motivo!==m.motivo)throw fail();annulments.set(JSON.stringify([l.historiaClave,l.pagoClave]),m);}}
 for(const l of p.vinculosCobros){const h=histories.get(l.historiaClave);if(h.movimientos.some(m=>m.tipo==='anulacion'&&m.pagoClave===l.pagoClave)&&!annulments.has(JSON.stringify([l.historiaClave,l.pagoClave])))throw fail();}
 const bankPayments=new Set(),extracts=new Set(),bankKeys=new Set(),seqs=new Set([p.turno.sesion.secuenciaApertura,p.turno.sesion.secuenciaCierre,...p.turno.movimientos.map(m=>m.secuencia)]);
 for(const b of p.acreditaciones){
  if(!exact(b,['clave','movimientoClave','secuencia','registradoEn','operadorOriginal','procedencia','cuenta','referenciaExtracto','fechaAcreditacion','moneda','montoCentavos'])||!text(b.clave,1,100)||bankKeys.has(b.clave)||!text(b.operadorOriginal,2,120)||!exact(b.procedencia,['fuente','referencia'])||!text(b.procedencia.fuente,2,200)||!text(b.procedencia.referencia,2,1000)||!Number.isInteger(b.secuencia)||b.secuencia<1||b.secuencia>2147483647||seqs.has(b.secuencia)||!text(b.cuenta,2,120)||!text(b.referenciaExtracto,2,120)||!text(b.moneda,3,3)||!text(b.montoCentavos,1,11))throw fail();timestamp(b.registradoEn);seqs.add(b.secuencia);bankKeys.add(b.clave);
  const m=movements.get(b.movimientoClave),extract=JSON.stringify([b.cuenta.toLowerCase(),b.referenciaExtracto.toLowerCase()]);
  if(!m||m.tipo!=='cobro'||m.medio!=='transferencia'||bankPayments.has(m.clave)||extracts.has(extract)||compare(b,m)<=0||b.moneda!==(m.conversion?.moneda||'ARS')||b.montoCentavos!==(m.conversion?.recibidoCentavos||m.montoArsCentavos))throw fail();
  if(typeof b.fechaAcreditacion!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(b.fechaAcreditacion)||b.fechaAcreditacion.startsWith('0000')||!Number.isFinite(Date.parse(b.fechaAcreditacion))||new Date(b.fechaAcreditacion).toISOString().slice(0,10)!==b.fechaAcreditacion)throw fail();
  if(b.fechaAcreditacion<m.fecha||b.fechaAcreditacion>b.registradoEn.slice(0,10))throw fail();
  const cancellation=p.turno.movimientos.find(e=>['anulacion','correccion'].includes(e.tipo)&&e.pagoClave===m.clave);if(cancellation&&compare(b,cancellation)>=0)throw fail();bankPayments.add(m.clave);extracts.add(extract);
 }
 const bankLinks=new Map();
 for(const [historyKey,h]of histories)for(const a of h.movimientos.filter(m=>m.tipo==='acreditacion')){
  const l=p.vinculosCobros.find(l=>l.historiaClave===historyKey&&l.pagoClave===a.pagoClave),bank=l&&p.acreditaciones.filter(b=>b.movimientoClave===l.movimientoClave);
  const parts=a.monto.split('.'),amount=String(BigInt(parts[0])*100n+BigInt((parts[1]||'').padEnd(2,'0')));
  if(!l||bank.length!==1||a.moneda!=='ARS'||bank[0].moneda!=='ARS'||amount!==bank[0].montoCentavos||a.cuenta!==bank[0].cuenta||a.referenciaExtracto!==bank[0].referenciaExtracto||a.fechaAcreditacion!==bank[0].fechaAcreditacion||a.registradoEn!==bank[0].registradoEn||a.operadorOriginal!==bank[0].operadorOriginal||!isDeepStrictEqual(a.procedencia,bank[0].procedencia))throw fail();
  bankLinks.set(JSON.stringify([historyKey,a.clave]),bank[0]);
 }
 const requests=new Map(),withdrawn=new Set();for(const b of p.bajas){if(!histories.has(b.historiaClave)||withdrawn.has(b.historiaClave))throw fail();validateHistoricalWithdrawal(b,histories.get(b.historiaClave));const id=b.solicitud.id.toLowerCase();if(requests.has(id))throw fail();requests.set(id,b);withdrawn.add(b.historiaClave);}
 for(const m of p.turno.movimientos.filter(m=>m.tipo==='devolucion')){const b=requests.get(m.solicitudId.toLowerCase());if(!b||m.montoCentavos!==b.ejecucion.devolucion_pendiente_centavos||timestamp(m.registradoEn)<timestamp(b.ejecucion.ejecutada_en))throw fail();}
 // Sin una reincorporación documentada (fuera de este formato), Caja y las
 // cuentas normales no permiten nuevos cobros, imputaciones ni refinanciaciones
 // después de ejecutar la baja. El banco sí puede acreditar un cobro anterior.
 for(const b of p.bajas){const h=histories.get(b.historiaClave),end=timestamp(b.ejecucion.ejecutada_en);if(h.movimientos.some(m=>['cobro','imputacion','anulacion'].includes(m.tipo)&&timestamp(m.registradoEn)>end)||h.revisiones.some(r=>timestamp(r.creadaEn)>end))throw fail();}
 return {histories,movements,links,annulments,requests,bankLinks};
}
module.exports={validateHistoricalCashPackageSource};
