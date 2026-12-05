require('./helpers/sin-secretos');
const test=require('node:test'),assert=require('node:assert/strict');
const xlsx=process.env.EAA_XLSX_PATH?require(process.env.EAA_XLSX_PATH):null;
const {readGroupedStatement}=require('./previsualizar-historicos');
const headers=['Contrato|Numero','Contrato|Importe','Montos|Pagos','Montos|Deuda Total','Vencidas|Deuda'];
function workbook(summary,detail=[['70027-07','100','40','60','0']]){
 const book=xlsx.utils.book_new();
 xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet([headers,summary,...detail]),'Cuenta');return book;
}
for(const historic of [false,true])test(`fila2 individual nunca se oculta como totales (historico=${historic})`,{skip:!xlsx},()=>{
 for(const number of ['70027-07','70027-99','60927-01',' 70027-07 ','0-0','00070027-000007','999999999999999999999-0001']){
  const book=workbook([number,'100','40','60','0']),before=structuredClone(book);
  assert.throws(()=>readGroupedStatement(book,xlsx,'70027',{historico:historic}),error=>{
   assert.equal(error.name,'Error');assert.deepEqual(error.observation,{hoja:'Cuenta',fila:2,columna:'Contrato|Numero',motivo:error.message});
   assert.match(error.message,/fila 2.*contrato individual.*totales/i);
   assert.ok(!error.message.includes(number.trim()));return true;
  });assert.deepEqual(book,before);
 }
});
test('resumen original explícito, vacío o rotulado conserva el detalle y no se reconstruye desde otras filas',{skip:!xlsx},()=>{
 for(const label of ['', 'TOTAL GENERAL','Totales - Grupo 70027','70027','Total 2024-2025']){
  const book=workbook([label,'100','40','60','0']),before=structuredClone(book);
  const parsed=readGroupedStatement(book,xlsx,'70027',{historico:true});
  assert.equal(parsed.report.estado,'previsualizado');assert.equal(parsed.entries.length,1);
  assert.equal(parsed.entries[0].fila,3);assert.equal(parsed.entries[0].code,'70027-07');
  assert.deepEqual(parsed.report.totales_centavos,{contratado:'10000',pagado:'4000',deuda:'6000',vencido:'0'});
  assert.deepEqual(book,before);
 }
 const empty=readGroupedStatement(workbook([]),xlsx,'70027',{historico:true});assert.equal(empty.entries.length,1);
 const mismatched=readGroupedStatement(workbook(['TOTAL','101','40','61','0']),xlsx,'70027',{historico:true});
 assert.equal(mismatched.report.estado,'requiere_revision');
 assert.deepEqual(mismatched.report.observaciones.at(-1).campos,['contratado','deuda']);
});
test('rechazo estructural conserva fórmulas/errores como datos no ejecutados y no publica el CI',{skip:!xlsx},()=>{
 const book=workbook(['60927-01','100','40','60','0']);book.Sheets.Cuenta.A2={t:'s',v:'60927-01',f:'"60927-01"'};
 const before=structuredClone(book);
 assert.throws(()=>readGroupedStatement(book,xlsx,'70027',{historico:true}),error=>{
  assert.equal(error.observation.hoja,'Cuenta');assert.equal(error.observation.fila,2);assert.equal(error.observation.celda,'A2');
  assert.doesNotMatch(JSON.stringify(error),/60927-01/);return true;
 });assert.deepEqual(book,before);
});
