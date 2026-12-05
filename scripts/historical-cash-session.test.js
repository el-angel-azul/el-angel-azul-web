require('./helpers/sin-secretos');
const test=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {validateHistoricalCashSession:validate}=require('./helpers/historical-cash-session');
const origin={fuente:'Archivo ficticio original',referencia:'Folio ficticio'};
function fixture(){
 let next=2;const base=(tipo,clave,registradoEn)=>({tipo,clave,registradoEn,secuencia:next++,operadorOriginal:'Operador ficticio original',procedencia:{...origin}});
 const student={unidad:'estudiantil',contratoCodigo:'CTO-FICTICIO',dni:'00999111',grupoId:'11111111-2222-4333-8444-555555555555',viajeId:'22222222-2222-4333-8444-555555555555'};
 return {formato:1,procedencia:{...origin},movimientosCompletos:true,sesion:{clave:'turno-original-ficticio',abiertaEn:'2024-01-01T08:00:00.000Z',abiertaPor:'Apertura original',secuenciaApertura:1,cerradaEn:'2024-01-01T20:00:00.000Z',cerradaPor:'Cierre original',secuenciaCierre:9,inicial:{ARS:'10000',USD:'100'},observacion:'Diferencia original explícita'},movimientos:[
  {...base('cobro','cobro-ars','2024-01-01T09:00:00.000Z'),fecha:'2024-01-01',vinculo:student,medio:'efectivo',montoArsCentavos:'5000',conversion:null,concepto:'Cobro ARS ficticio',referencia:'REC-1'},
  {...base('cobro','cobro-usd','2024-01-01T10:00:00.000Z'),fecha:'2024-01-01',vinculo:{...student,dni:'00999222'},medio:'efectivo',montoArsCentavos:'100013',conversion:{moneda:'USD',recibidoCentavos:'100',cotizacionMicros:'1000125000'},concepto:'Cobro USD ficticio',referencia:'REC-2'},
  {...base('cobro','turismo-qr','2024-01-01T11:00:00.000Z'),fecha:'2024-01-01',vinculo:{unidad:'turismo',paqueteId:null,paquete:'Paquete ficticio',cliente:'Cliente ficticio',tipoCobro:'sena'},medio:'qr',montoArsCentavos:'2500',conversion:null,concepto:'Reserva ficticia',referencia:'QR-1'},
  {...base('egreso','retiro-usd','2024-01-01T12:00:00.000Z'),moneda:'USD',montoCentavos:'50',clase:'retiro',concepto:'Retiro ficticio original',referencia:'RET-1'},
  {...base('egreso','gasto-ars','2024-01-01T13:00:00.000Z'),moneda:'ARS',montoCentavos:'1000',clase:'gasto',concepto:'Combustible ficticio',referencia:'GAS-1'},
  {...base('devolucion','devolucion-original','2024-01-01T14:00:00.000Z'),solicitudId:'33333333-2222-4333-8444-555555555555',moneda:'ARS',montoCentavos:'500',medio:'efectivo',referencia:'DEV-1'},
  {...base('correccion','correccion-posterior','2024-01-02T10:00:00.000Z'),secuencia:10,pagoClave:'cobro-ars',motivo:'Corrección original sin devolución',sinDevolucion:true}
 ],arqueo:{ingresos:[{moneda:'ARS',medio:'efectivo',centavos:'5000'},{moneda:'USD',medio:'efectivo',centavos:'100'},{moneda:'ARS',medio:'qr',centavos:'2500'}],ingresosPorUnidad:[{moneda:'ARS',medio:'efectivo',unidad:'estudiantil',centavos:'5000'},{moneda:'USD',medio:'efectivo',unidad:'estudiantil',centavos:'100'},{moneda:'ARS',medio:'qr',unidad:'turismo',centavos:'2500'}],egresos:[{clave:'retiro-usd',moneda:'USD',centavos:'50',tipo:'retiro'},{clave:'gasto-ars',moneda:'ARS',centavos:'1000',tipo:'gasto'}],devoluciones:[{solicitudId:'33333333-2222-4333-8444-555555555555',moneda:'ARS',medio:'efectivo',centavos:'500'}],esperado:{ARS:'13500',USD:'150'},contado:{ARS:'13499',USD:'150'},diferencia:{ARS:'-1',USD:'0'}}};
}
function rejects(change){const source=fixture();change(source);assert.throws(()=>validate(source),e=>{assert.equal(e.code,'EAA_HISTORICAL_CASH_SESSION');assert.equal(e.statusCode,409);assert.doesNotMatch(JSON.stringify(e),/00999111|REC-2|Cliente ficticio|DATO-PRIVADO/);return true;});}
test('valida turno cerrado multimoneda completo, dos pasajeros y Turismo; no importa ni acepta documentos',()=>{
 const source=fixture(),raw=JSON.stringify(source),result=validate(source);
 assert.deepEqual(result,{estado:'fuente_validada_sin_importar',importado:false,fuente_documental_cotejada:false,vinculos_base_verificados:false,completitud_documental_verificada:false,huella:createHash('sha256').update(raw).digest('hex'),resumen:{movimientos:7,cobros:3,egresos:2,devoluciones:1,monedas:2}});assert.equal(JSON.stringify(source),raw);
 const reordered=structuredClone(source);reordered.movimientos.reverse();assert.equal(validate(reordered).estado,result.estado);assert.notEqual(validate(reordered).huella,result.huella);
});
test('rechaza falta de cierre, completitud, origen, tasas o importes originales y fechas ambiguas',()=>{
 for(const change of [s=>s.movimientosCompletos=false,s=>delete s.movimientosCompletos,s=>delete s.sesion.cerradaEn,s=>s.sesion.cerradaEn='2023-12-31T20:00:00.000Z',s=>s.procedencia.referencia='',s=>s.movimientos[1].conversion.cotizacionMicros=null,s=>s.movimientos[1].montoArsCentavos='100012',s=>s.movimientos[1].conversion.recibidoCentavos='0',s=>s.movimientos[1].conversion.moneda='ARS',s=>s.movimientos[1].conversion.cotizacionMicros='1000125000.1',s=>s.movimientos[0].registradoEn='2024-02-30T09:00:00.000Z',s=>s.movimientos[0].registradoEn='2024-01-01T09:00:00-03:00',s=>s.movimientos[0].montoArsCentavos=5000,s=>s.movimientos[0].vinculo.dni=999111,s=>s.movimientos[0].referencia='DATO-PRIVADO\u0000',s=>s.sesion.inicial.USD='01'])rejects(change);
});
test('un centavo, moneda o movimiento omitido impide declarar arqueo conciliado',()=>{
 for(const change of [s=>s.arqueo.esperado.ARS='13501',s=>s.arqueo.contado.ARS='13500',s=>s.arqueo.diferencia.USD='1',s=>delete s.arqueo.contado.USD,s=>s.arqueo.ingresos.pop(),s=>s.arqueo.ingresosPorUnidad[0].unidad='turismo',s=>s.arqueo.egresos.pop(),s=>s.arqueo.devoluciones.pop(),s=>s.movimientos.splice(4,1),s=>s.arqueo.extra='DATO-PRIVADO'])rejects(change);
});
test('conserva cierre previo a corrección; impide anulación posterior disfrazada y duplicados',()=>{
 for(const change of [s=>s.movimientos.at(-1).tipo='anulacion',s=>s.movimientos.at(-1).sinDevolucion=false,s=>s.movimientos.at(-1).registradoEn='2024-01-01T19:00:00.000Z',s=>s.movimientos.at(-1).pagoClave='no-existe',s=>s.movimientos.push({...s.movimientos.at(-1),clave:'otra',registradoEn:'2024-01-03T10:00:00.000Z'}),s=>s.movimientos.push({...s.movimientos[5],clave:'otra-devolucion',registradoEn:'2024-01-01T15:00:00.000Z'}),s=>s.movimientos[4].montoCentavos='999999',s=>s.movimientos[1].secuencia=s.movimientos[0].secuencia])rejects(change);
});
test('anulación antes del cierre elimina ingreso, preserva egresos y admite efectivo esperado negativo documentado',()=>{
 const s=fixture();s.movimientos.at(-1).tipo='anulacion';delete s.movimientos.at(-1).sinDevolucion;s.movimientos.at(-1).registradoEn='2024-01-01T19:00:00.000Z';s.arqueo.ingresos=s.arqueo.ingresos.filter(r=>r.moneda!=='ARS'||r.medio!=='efectivo');s.arqueo.ingresosPorUnidad=s.arqueo.ingresosPorUnidad.filter(r=>r.moneda!=='ARS'||r.medio!=='efectivo');s.sesion.inicial.ARS='0';s.arqueo.esperado.ARS='-1500';s.arqueo.diferencia.ARS='14999';assert.equal(validate(s).importado,false);
});
test('posiciones originales son seguras y no dependen de orden cronológico ni otra llamada',()=>{
 const s=fixture();s.movimientos.unshift(s.movimientos.pop());s.movimientos[0].pagoClave='DATO-PRIVADO';assert.throws(()=>validate(s),e=>{assert.equal(e.observaciones[0].fila,1);assert.equal(e.observaciones[0].hoja,'MOVIMIENTOS');assert.doesNotMatch(JSON.stringify(e),/DATO-PRIVADO/);return true;});assert.throws(()=>validate({}),e=>{assert.equal(Object.hasOwn(e.observaciones[0],'fila'),false);return true;});assert.equal(validate(fixture()).importado,false);
});

test('validación conserva exactitud fuera del entero seguro de Number y exige límites explícitos',()=>{
 const s=fixture();s.movimientos[1].conversion.cotizacionMicros='999999999999999';s.movimientos[1].conversion.recibidoCentavos='10';s.movimientos[1].montoArsCentavos='10000000000';s.arqueo.ingresos.find(r=>r.moneda==='USD').centavos='10';s.arqueo.ingresosPorUnidad.find(r=>r.moneda==='USD').centavos='10';s.arqueo.esperado.USD='60';s.arqueo.contado.USD='60';assert.equal(validate(s).importado,false);
 for(const change of [x=>x.movimientos[1].conversion.cotizacionMicros='1000000000000000',x=>x.movimientos[1].conversion.recibidoCentavos='100000000000',x=>x.movimientos[1].montoArsCentavos='99999999999',x=>x.movimientos[1].conversion.recibidoCentavos='1e2',x=>x.sesion.inicial={USD:'-1'},x=>x.movimientos.push({...x.movimientos[0],clave:'repetido',registradoEn:'2024-01-01T19:30:00.000Z',extra:'DATO-PRIVADO'})])rejects(change);
});

test('mismo milisegundo permite orden original explícito incluyendo apertura, cierre y corrección',()=>{
 const s=fixture();s.sesion.abiertaEn=s.sesion.cerradaEn='2024-01-01T10:00:00.000Z';for(const m of s.movimientos)m.registradoEn=s.sesion.abiertaEn;
 const raw=JSON.stringify(s);assert.equal(validate(s).importado,false);assert.equal(JSON.stringify(s),raw);
 const reversed=structuredClone(s);reversed.movimientos.reverse();assert.equal(validate(reversed).importado,false);
 for(const change of [x=>delete x.movimientos[1].secuencia,x=>x.movimientos[1].secuencia=x.movimientos[0].secuencia,x=>x.movimientos[1].secuencia=x.sesion.secuenciaCierre,x=>x.movimientos[0].secuencia=0,x=>x.movimientos[0].secuencia='2',x=>x.sesion.secuenciaCierre=x.sesion.secuenciaApertura,x=>x.movimientos.at(-1).secuencia=8]){const altered=structuredClone(s);change(altered);assert.throws(()=>validate(altered),e=>e.code==='EAA_HISTORICAL_CASH_SESSION');}
});
test('fondos se verifican por orden original antes de egresar, no por orden físico ni estado posterior',()=>{
 const s=fixture();s.sesion.inicial.ARS='0';s.movimientos[4].registradoEn=s.movimientos[0].registradoEn;s.arqueo.esperado.ARS='3500';s.arqueo.contado.ARS='3500';s.arqueo.diferencia.ARS='0';assert.equal(validate(s).importado,false);
 const reversed=structuredClone(s);reversed.movimientos.reverse();assert.equal(validate(reversed).importado,false);
 s.movimientos[0].secuencia=6;s.movimientos[4].secuencia=2;assert.throws(()=>validate(s),e=>e.code==='EAA_HISTORICAL_CASH_SESSION');
});

test('texto original con salto interno permitido por Caja no se modifica ni se rechaza por estética',()=>{
 const s=fixture();s.movimientos[4].concepto='Combustible ficticio\ncomprobante original';s.sesion.observacion='Observación original\nsegunda línea';const raw=JSON.stringify(s);assert.equal(validate(s).importado,false);assert.equal(JSON.stringify(s),raw);
});

function maximumReceipts(){
 const s=fixture(),max='99999999999',twice=String(BigInt(max)*2n),m=s.movimientos[0];s.sesion.inicial={ARS:'0'};s.movimientos=[{...structuredClone(m),clave:'maximo-uno',secuencia:2,montoArsCentavos:max},{...structuredClone(m),clave:'maximo-dos',secuencia:3,registradoEn:'2024-01-01T10:00:00.000Z',montoArsCentavos:max}];s.arqueo={ingresos:[{moneda:'ARS',medio:'efectivo',centavos:twice}],ingresosPorUnidad:[{moneda:'ARS',medio:'efectivo',unidad:'estudiantil',centavos:twice}],egresos:[],devoluciones:[],esperado:{ARS:twice},contado:{ARS:max},diferencia:{ARS:'-'+max}};return s;
}
test('agregados de dos cobros máximos conservan precisión y permiten esperado mayor al máximo individual',()=>{
 const s=maximumReceipts(),raw=JSON.stringify(s);assert.equal(validate(s).importado,false);assert.equal(JSON.stringify(s),raw);
 for(const change of [s=>s.movimientos[0].montoArsCentavos='100000000000',s=>s.sesion.inicial.ARS='100000000000',s=>s.arqueo.contado.ARS='100000000000',s=>s.arqueo.esperado.ARS='199999999997',s=>s.arqueo.ingresosPorUnidad[0].centavos='199999999997']){const changed=structuredClone(s);change(changed);const original=JSON.stringify(changed);assert.throws(()=>validate(changed),e=>e.code==='EAA_HISTORICAL_CASH_SESSION');assert.equal(JSON.stringify(changed),original);}
});
test('egresos y anulaciones originales pueden producir diferencia mayor a MAX sin relajar sus importes',()=>{
 const s=maximumReceipts(),max='99999999999',p1=s.movimientos[0],p2=s.movimientos[1],origin={...s.procedencia};s.sesion.inicial.ARS=max;
 s.movimientos.push({tipo:'egreso',clave:'gasto-maximo-uno',secuencia:4,registradoEn:'2024-01-01T11:00:00.000Z',operadorOriginal:'Caja original',procedencia:origin,moneda:'ARS',montoCentavos:max,clase:'gasto',concepto:'Gasto máximo original',referencia:'REF-1'},{tipo:'egreso',clave:'gasto-maximo-dos',secuencia:5,registradoEn:'2024-01-01T12:00:00.000Z',operadorOriginal:'Caja original',procedencia:origin,moneda:'ARS',montoCentavos:max,clase:'retiro',concepto:'Retiro máximo original',referencia:'REF-2'},...[p1,p2].map((p,i)=>({tipo:'anulacion',clave:'anulacion-maxima-'+i,secuencia:6+i,registradoEn:'2024-01-01T1'+(3+i)+':00:00.000Z',operadorOriginal:'Caja original',procedencia:origin,pagoClave:p.clave,motivo:'Anulación original documentada'})));
 s.arqueo.ingresos=[];s.arqueo.ingresosPorUnidad=[];s.arqueo.egresos=[{clave:'gasto-maximo-uno',moneda:'ARS',centavos:max,tipo:'gasto'},{clave:'gasto-maximo-dos',moneda:'ARS',centavos:max,tipo:'retiro'}];s.arqueo.esperado.ARS='-'+max;s.arqueo.diferencia.ARS=String(BigInt(max)*2n);const raw=JSON.stringify(s);assert.equal(validate(s).importado,false);assert.equal(JSON.stringify(s),raw);
 const invalid=structuredClone(s);invalid.movimientos[2].montoCentavos='100000000000';assert.throws(()=>validate(invalid),e=>e.code==='EAA_HISTORICAL_CASH_SESSION');
});
