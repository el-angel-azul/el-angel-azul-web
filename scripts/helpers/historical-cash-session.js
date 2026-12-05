// Valida exclusivamente una fuente explícita. NO importa, conecta, abre Caja ni acepta originales.
// La secuencia ORIGINAL explícita desempata instantes iguales (incluidos apertura/cierre).
// Todos los importes son strings de centavos; cotizacionMicros son ARS/unidad * 1.000.000.
const {historicalDocument}=require('./historical-identity');
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {createHistoricalDiagnostics}=require('./historical-diagnostics');
const MAX=99999999999n,RATE_MAX=999999999999999n,MAX_MOVEMENTS=2000;
// Inicial y cada movimiento conservan MAX. Los agregados pueden sumar el
// inicial y todos los movimientos; diferencia agrega además un contado MAX.
const EXPECTED_MAX=MAX*(BigInt(MAX_MOVEMENTS)+1n),DIFFERENCE_MAX=EXPECTED_MAX+MAX;
const means=new Set(['efectivo','transferencia','tarjeta','mercado_pago','qr','otro']);
const fail=()=>Object.assign(new Error('La fuente del turno histórico requiere revisión; no se importó ningún movimiento.'),{code:'EAA_HISTORICAL_CASH_SESSION',statusCode:409});
function exact(o,keys){if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))throw fail();}
function text(v,min=1,max=200){if(typeof v!=='string'||v.length<min||v.length>max||v!==v.trim()||/\u0000/.test(v))throw fail();}
function integer(v,{negative=false,zero=false,max=MAX}={}){if(typeof v!=='string'||!(negative?/^(?:0|[1-9]\d*|-[1-9]\d*)$/:/^(?:0|[1-9]\d*)$/).test(v)||v.length>18)throw fail();const n=BigInt(v);if((!zero&&n===0n)||n>max||n< -max)throw fail();return n;}
function currency(v){if(typeof v!=='string'||!/^[A-Z]{3}$/.test(v))throw fail();}
function uuid(v){if(typeof v!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v))throw fail();}
function sequence(v){if(!Number.isInteger(v)||v<1||v>2147483647)throw fail();return v;}
function compare(a,b){return a.time-b.time||a.sequence-b.sequence;}
function instant(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)||v.startsWith('0000')||!Number.isFinite(Date.parse(v))||new Date(v).toISOString()!==v)throw fail();return Date.parse(v);}
function date(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith('0000')||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw fail();}
function provenance(v){exact(v,['fuente','referencia']);text(v.fuente,2,200);text(v.referencia,2,1000);}
function amounts(v,{negative=false,max=MAX}={}){if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length<1||Object.keys(v).length>20)throw fail();for(const [code,n]of Object.entries(v)){currency(code);integer(n,{negative,zero:true,max});}return v;}
function student(v,formato){exact(v,['unidad','contratoCodigo',...(formato===1?['dni']:['tipoDocumento','numeroDocumento']),'grupoId','viajeId']);text(v.contratoCodigo,1,100);if(!historicalDocument(v,formato))throw fail();uuid(v.grupoId);uuid(v.viajeId);}
function tourism(v){exact(v,['unidad','paqueteId','paquete','cliente','tipoCobro']);if(v.paqueteId!==null)uuid(v.paqueteId);text(v.paquete,1,200);if(v.cliente!==null)text(v.cliente,1,120);if(!['sena','total'].includes(v.tipoCobro))throw fail();}
function add(map,key,value){map.set(key,(map.get(key)||0n)+value);}
function rows(map,fields){return [...map].map(([key,value])=>({...Object.fromEntries(JSON.parse(key).map((v,i)=>[fields[i],v])),centavos:String(value)})).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));}
function validateHistoricalCashSession(source){
 const diagnostic=createHistoricalDiagnostics('COPIA');let position={celda:'estructura',motivo:'validacion'};
 try{
  exact(source,['formato','procedencia','movimientosCompletos','sesion','movimientos','arqueo']);
  if(![1,2].includes(source.formato)||source.movimientosCompletos!==true)throw fail();provenance(source.procedencia);
  const s=source.sesion;exact(s,['clave','abiertaEn','abiertaPor','secuenciaApertura','cerradaEn','cerradaPor','secuenciaCierre','inicial','observacion']);
  text(s.clave,1,100);text(s.abiertaPor,2,120);text(s.cerradaPor,2,120);text(s.observacion,0,500);
  const opening={time:instant(s.abiertaEn),sequence:sequence(s.secuenciaApertura)},closing={time:instant(s.cerradaEn),sequence:sequence(s.secuenciaCierre)};if(compare(closing,opening)<=0||opening.sequence===closing.sequence)throw fail();amounts(s.inicial);
  if(!Array.isArray(source.movimientos)||source.movimientos.length>MAX_MOVEMENTS)throw fail();
  const keys=new Set(),sequences=new Set([opening.sequence,closing.sequence]),events=[];
  for(const [index,m] of source.movimientos.entries()){
   position={hoja:'MOVIMIENTOS',fila:index+1,celda:'estructura',motivo:'validacion'};
   if(!m||typeof m!=='object'||Array.isArray(m))throw fail();
   const base=['tipo','clave','registradoEn','secuencia','operadorOriginal','procedencia'];
   const fields={cobro:['fecha','vinculo','medio','montoArsCentavos','conversion','concepto','referencia'],egreso:['moneda','montoCentavos','clase','concepto','referencia'],devolucion:['solicitudId','moneda','montoCentavos','medio','referencia'],anulacion:['pagoClave','motivo'],correccion:['pagoClave','motivo','sinDevolucion']};
   if(!Object.hasOwn(fields,m.tipo))throw fail();exact(m,[...base,...fields[m.tipo]]);
   text(m.clave,1,100);if(keys.has(m.clave))throw fail();keys.add(m.clave);text(m.operadorOriginal,2,120);provenance(m.procedencia);
   const time=instant(m.registradoEn),order=sequence(m.secuencia),point={time,sequence:order};if(sequences.has(order)||compare(point,opening)<=0||(m.tipo==='correccion'?compare(point,closing)<=0:compare(point,closing)>=0))throw fail();sequences.add(order);
   if(m.tipo==='cobro'){
    date(m.fecha);
    if(!m.vinculo||!['estudiantil','turismo'].includes(m.vinculo.unidad)||!means.has(m.medio))throw fail();
    if(m.vinculo.unidad==='estudiantil')student(m.vinculo,source.formato);else tourism(m.vinculo);
    text(m.concepto,1,200);text(m.referencia,0,120);const ars=integer(m.montoArsCentavos);
    if(m.conversion!==null){exact(m.conversion,['moneda','recibidoCentavos','cotizacionMicros']);currency(m.conversion.moneda);if(m.conversion.moneda==='ARS')throw fail();const received=integer(m.conversion.recibidoCentavos),rate=integer(m.conversion.cotizacionMicros,{max:RATE_MAX});if((received*rate+500000n)/1000000n!==ars)throw fail();}
   }else if(m.tipo==='egreso'){
    currency(m.moneda);integer(m.montoCentavos);if(!['gasto','retiro'].includes(m.clase))throw fail();text(m.concepto,3,200);text(m.referencia,0,120);
   }else if(m.tipo==='devolucion'){
    uuid(m.solicitudId);if(m.moneda!=='ARS'||!['efectivo','transferencia'].includes(m.medio))throw fail();integer(m.montoCentavos);text(m.referencia,3,120);
   }else{text(m.pagoClave,1,100);text(m.motivo,3,500);if(m.tipo==='correccion'&&m.sinDevolucion!==true)throw fail();}
   events.push({m,time,sequence:order,index});
  }
  events.sort(compare);
  const payments=new Map(),refunds=new Set(),refundRefs=new Set();
  const expected=new Map(Object.entries(s.inicial).map(([c,n])=>[c,BigInt(n)]));
  const available=new Map(expected),expenses=[],returns=[];
  for(const {m,index}of events){
   position={hoja:'MOVIMIENTOS',fila:index+1,celda:'registro',motivo:'referencias'};
   if(m.tipo==='cobro'){
    const code=m.conversion?.moneda||'ARS',value=BigInt(m.conversion?.recibidoCentavos||m.montoArsCentavos);
    payments.set(m.clave,{m,code,value,anulado:false,corregido:false});if(m.medio==='efectivo'){add(expected,code,value);add(available,code,value);}
   }else if(m.tipo==='egreso'){
    const n=BigInt(m.montoCentavos);if((available.get(m.moneda)||0n)<n)throw fail();add(expected,m.moneda,-n);add(available,m.moneda,-n);expenses.push({clave:m.clave,moneda:m.moneda,centavos:m.montoCentavos,tipo:m.clase});
   }else if(m.tipo==='devolucion'){
    const id=m.solicitudId.toLowerCase(),ref=m.referencia.toLowerCase();if(refunds.has(id)||m.medio==='transferencia'&&refundRefs.has(ref))throw fail();refunds.add(id);if(m.medio==='transferencia')refundRefs.add(ref);
    const n=BigInt(m.montoCentavos);if(m.medio==='efectivo'){if((available.get('ARS')||0n)<n)throw fail();add(expected,'ARS',-n);add(available,'ARS',-n);}
    returns.push({solicitudId:m.solicitudId,moneda:'ARS',medio:m.medio,centavos:m.montoCentavos});
   }else{
    const p=payments.get(m.pagoClave);if(!p||p.anulado||p.corregido)throw fail();
    if(m.tipo==='correccion')p.corregido=true;
    else{p.anulado=true;if(p.m.medio==='efectivo'){add(expected,p.code,-p.value);add(available,p.code,-p.value);}}
   }
  }
  position={celda:'registro',motivo:'conflicto'};
  const income=new Map(),units=new Map();for(const p of payments.values())if(!p.anulado){add(income,JSON.stringify([p.code,p.m.medio]),p.value);add(units,JSON.stringify([p.code,p.m.medio,p.m.vinculo.unidad]),p.value);}
  const a=source.arqueo;exact(a,['ingresos','ingresosPorUnidad','egresos','devoluciones','esperado','contado','diferencia']);
  const incoming=rows(income,['moneda','medio']),byUnit=rows(units,['moneda','medio','unidad']);
  function sameRows(actual,wanted){if(!Array.isArray(actual))throw fail();const order=v=>[...v].sort((x,y)=>JSON.stringify(x).localeCompare(JSON.stringify(y)));if(!isDeepStrictEqual(order(actual),order(wanted)))throw fail();}
  sameRows(a.ingresos,incoming);sameRows(a.ingresosPorUnidad,byUnit);sameRows(a.egresos,expenses);sameRows(a.devoluciones,returns);
  amounts(a.contado);amounts(a.esperado,{negative:true,max:EXPECTED_MAX});amounts(a.diferencia,{negative:true,max:DIFFERENCE_MAX});
  if([...expected.keys()].some(c=>!Object.hasOwn(a.contado,c)))throw fail();
  for(const c of Object.keys(a.contado))if(!expected.has(c))expected.set(c,0n);
  const expectedObject=Object.fromEntries([...expected].map(([c,n])=>[c,String(n)])),diff=Object.fromEntries(Object.entries(a.contado).map(([c,n])=>[c,String(BigInt(n)-expected.get(c))]));
  if(!isDeepStrictEqual(a.esperado,expectedObject)||!isDeepStrictEqual(a.diferencia,diff))throw fail();
  return {estado:'fuente_validada_sin_importar',importado:false,fuente_documental_cotejada:false,vinculos_base_verificados:false,completitud_documental_verificada:false,huella:createHash('sha256').update(JSON.stringify(source)).digest('hex'),resumen:{movimientos:events.length,cobros:payments.size,egresos:expenses.length,devoluciones:returns.length,monedas:Object.keys(a.contado).length}};
 }catch(error){throw diagnostic.copy(fail(),error,position);}
}
module.exports={validateHistoricalCashSession};
