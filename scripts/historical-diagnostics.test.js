const test=require('node:test'),assert=require('node:assert/strict');
const {createHistoricalDiagnostics:create,safeHistoricalObservations}=require('./helpers/historical-diagnostics');
const fail=()=>Object.assign(new Error('Mensaje existente'),{code:'EAA_HISTORICAL_IDENTIFIERS',statusCode:409});
test('conserva retorno sync, Promise, mensaje, código y status con observación fija',async()=>{
  const diagnostic=create('NUMERACIONES'),context={fila:2,celda:'individual.correlativo',motivo:'conflicto'};
  assert.equal(diagnostic.at(context,()=>4),4);assert.equal(await diagnostic.at(context,async()=>5),5);
  const error=fail();assert.throws(()=>diagnostic.at(context,()=>{throw error;}),actual=>{
    assert.equal(actual,error);assert.equal(actual.message,'Mensaje existente');assert.equal(actual.statusCode,409);
    assert.equal(actual.code,'EAA_HISTORICAL_IDENTIFIERS');assert.deepEqual(actual.observaciones,[{
      hoja:'NUMERACIONES',fila:2,celda:'individual.correlativo',motivo:'Este dato entra en conflicto con otro registro o con la historia existente.'}]);return true;
  });
  await assert.rejects(diagnostic.at(context,async()=>{throw fail();}),error=>error.observaciones[0].fila===2);
});
test('wrappers anidados conservan la primera posición incluso entre validadores independientes',()=>{
  const inner=create('PLANES'),outer=create('CONTRATO');
  assert.throws(()=>outer.at({celda:'estructura'},()=>inner.at({fila:2,celda:'cuotas[1].monto'},()=>{throw fail();})),
    error=>error.observaciones[0].hoja==='PLANES'&&error.observaciones[0].fila===2&&error.observaciones[0].celda==='cuotas[1].monto');
});
test('no devuelve claves desconocidas, valores, SQL, procedencia ni índices inválidos',()=>{
  const privateValue='Nombre privado ficticio SELECT secreto 00000000-0000-0000-0000-000000000001';
  for(const context of [{hoja:privateValue,fila:privateValue,celda:privateValue,motivo:privateValue},
    {hoja:'MOVIMIENTOS',fila:-1,celda:'cuotas[2000].monto',motivo:'copia'},
    {fila:0,celda:'plan.__proto__.nombre'}, {fila:Infinity,celda:'plan.cuotas[-1].monto'}]) {
    const error=fail();error.observaciones=[{hoja:privateValue,fila:3,celda:'nombre',motivo:privateValue,sql:privateValue}];
    const result=create(privateValue).annotate(error,context);
    assert.doesNotMatch(JSON.stringify(result.observaciones),/Nombre privado|SELECT|secreto|00000000|__proto__|2000/);
    assert.equal(result.observaciones[0].celda,'estructura');assert.equal(Object.hasOwn(result.observaciones[0],'fila'),false);
  }
});
test('contextos concurrentes no se pisan y replay/global no conserva última fila',async()=>{
  const diagnostic=create('REVISIONES');let unlock;
  const gate=new Promise(resolve=>{unlock=resolve;});
  const first=diagnostic.at({hoja:'MOVIMIENTOS',fila:4,celda:'pagoClave'},async()=>{await gate;throw fail();}).catch(error=>error);
  const second=await diagnostic.at({fila:2,celda:'autorizacion.creditoPorCuota[1].monto'},async()=>{throw fail();}).catch(error=>error);
  unlock();const error=await first;
  assert.equal(error.observaciones[0].fila,4);assert.equal(second.observaciones[0].fila,2);
  const replay=diagnostic.annotate(fail(),{celda:'replay',motivo:'replay'});
  assert.equal(Object.hasOwn(replay.observaciones[0],'fila'),false);assert.equal(replay.observaciones[0].celda,'replay');
});

test('serializador puro limita veinte y copia solo observaciones permitidas sin confiar en code',()=>{
  const diagnostic=create('NUMERACIONES'),safe=diagnostic.annotate(fail(),{fila:2,celda:'numeroCliente'}).observaciones[0];
  const input=[safe,{...safe,sql:'SQL privado'},...Array.from({length:25},()=>({...safe}))];
  const result=safeHistoricalObservations(input);assert.equal(result.length,19);
  assert.notEqual(result[0],safe);assert.deepEqual(input[1],{...safe,sql:'SQL privado'});
  assert.deepEqual(safeHistoricalObservations(null),[]);
  assert.deepEqual(safeHistoricalObservations([{...safe,celda:'clave_privada_ficticia'}]),[]);
  assert.doesNotMatch(JSON.stringify(result),/SQL privado|sql/);
});
test('normalizar error SQL conserva posición segura sin copiar mensaje ni metadatos privados',()=>{
  const diagnostic=create('PLANES'),raw=new Error('SQL privado con valor ficticio');raw.detail='Dato privado';
  diagnostic.annotate(raw,{fila:2,celda:'condiciones',motivo:'copia'});
  const normalized=diagnostic.copy(fail(),raw);
  assert.equal(normalized.message,'Mensaje existente');assert.equal(normalized.observaciones[0].fila,2);
  assert.equal(normalized.observaciones[0].celda,'condiciones');assert.equal(normalized.detail,undefined);
  assert.doesNotMatch(JSON.stringify(normalized),/SQL privado|Dato privado/);
});

test('at captura contexto al entrar aunque caller mute el mismo objeto durante dos awaits',async()=>{
  const diagnostic=create('NUMERACIONES'),context={fila:1,celda:'numeroCliente',motivo:'conflicto',extra:'dato privado'};
  let rejectFirst,rejectSecond;
  const first=diagnostic.at(context,()=>new Promise((resolve,reject)=>{rejectFirst=reject;})).catch(error=>error);
  context.fila=2;context.celda='individual.correlativo';context.motivo='referencias';
  const second=diagnostic.at(context,()=>new Promise((resolve,reject)=>{rejectSecond=reject;})).catch(error=>error);
  context.hoja='Dato privado';context.fila=999;context.celda='clave_privada';context.motivo='SQL privado';
  rejectSecond(fail());rejectFirst(fail());const [one,two]=await Promise.all([first,second]);
  assert.deepEqual(one.observaciones,[{hoja:'NUMERACIONES',fila:1,celda:'numeroCliente',
    motivo:'Este dato entra en conflicto con otro registro o con la historia existente.'}]);
  assert.deepEqual(two.observaciones,[{hoja:'NUMERACIONES',fila:2,celda:'individual.correlativo',
    motivo:'La referencia no coincide con un registro válido de la copia.'}]);
  assert.doesNotMatch(JSON.stringify([one.observaciones,two.observaciones]),/privado|999|extra|SQL/);
});

test('diagnóstico de solicitudes de tutor admite solo nombres de campo, nunca identidad o contacto',()=>{
 const d=create('TUTORES');
 const e=d.annotate(fail(),{fila:2,celda:'tutor.numeroDocumento'});
 assert.equal(e.observaciones[0].hoja,'TUTORES');assert.equal(e.observaciones[0].celda,'tutor.numeroDocumento');
 assert.deepEqual(safeHistoricalObservations(e.observaciones),e.observaciones);
 for(const celda of ['tutor.00999111','tutor.nombrePrivado','tutor.email@dominio.test']){
  const x=d.annotate(fail(),{fila:2,celda});assert.equal(x.observaciones[0].celda,'estructura');
 }
});
