const test=require('node:test'),assert=require('node:assert/strict');
const {diagnostic}=require('../lib/local-historical-import');
const {createHistoricalDiagnostics}=require('./helpers/historical-diagnostics');
const secret='Valor reservado de fuente y SQL';
const position=createHistoricalDiagnostics('NUMERACIONES').annotate(new Error('Mensaje público fijo'),{fila:2,celda:'individual.correlativo',motivo:'conflicto'}).observaciones[0];
test('transporta solo posiciones JSON permitidas conservando el mensaje y excluyendo metadata ajena',()=>{
 for(const code of ['EAA_HISTORICAL_IDENTIFIERS','EAA_HISTORICAL_REVISIONS','EAA_HISTORICAL_CONTRACT','EAA_HISTORICAL_TUTORS']){
  const error=Object.assign(new Error('Mensaje público fijo'),{code,statusCode:409,observaciones:[position,{...position,celda:secret},{...position,motivo:secret},{...position,valor:secret}],observation:{dato:secret},detail:secret});
  const result=diagnostic(error);assert.equal(result.error,error.message);assert.equal(result.estado,'error');assert.deepEqual(result.observaciones,[position]);assert.doesNotMatch(JSON.stringify(result),new RegExp(secret));assert.notEqual(result.observaciones[0],position);
 }
});
test('descarta observaciones JSON malformadas y limita veinte sin confiar solo en code',()=>{
 for(const value of [null,secret,{},[{...position,fila:0}],[{...position,hoja:secret}]]){
  const result=diagnostic(Object.assign(new Error('Mensaje fijo'),{code:'EAA_HISTORICAL_REVISIONS',observaciones:value}));assert.equal(Object.hasOwn(result,'observaciones'),false);assert.doesNotMatch(JSON.stringify(result),new RegExp(secret));
 }
 assert.equal(diagnostic(Object.assign(new Error('Mensaje fijo'),{code:'EAA_HISTORICAL_REVISIONS',observaciones:Array(25).fill(position)})).observaciones.length,20);
 const unknown=diagnostic(Object.assign(new Error(secret),{code:'SQL_PRIVADO',observaciones:[position],detail:secret}));assert.deepEqual(unknown.observaciones,[position]);assert.doesNotMatch(JSON.stringify(unknown),new RegExp(secret));
});
test('conserva el contrato anterior de observaciones CSV y errores globales',()=>{
 const observation={hoja:'PASAJEROS',fila:2,celda:'A2',motivo:'Completá un identificador válido.'};
 assert.deepEqual(diagnostic({observation}),{ok:false,estado:'entrada_invalida',observaciones:[observation]});
 assert.deepEqual(diagnostic(Object.assign(new Error('La copia requiere revisión.'),{code:'EAA_LOCAL_SCHEMA'})),{ok:false,estado:'error',error:'La copia requiere revisión.'});
});
