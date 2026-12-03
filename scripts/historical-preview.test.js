const test=require('node:test');
const assert=require('node:assert/strict');
const {preview}=require('./previsualizar-historicos');

const workbook=()=>({Sheets:{
  PASAJEROS:[
    ['contrato_codigo','pasajero_dni','grupo_codigo','viaje_codigo','total_personalizado'],
    ['CON-1','12345678','GR-1','V-1','']
  ],
  VIAJES_GRUPOS:[['grupo_codigo','viaje_codigo','total_viaje'],['GR-1','V-1','100,01']],
  CUOTAS:[
    ['contrato_codigo','pasajero_dni','cuota_numero','cuota_monto','cuota_vencimiento','cuota_estado'],
    ['CON-1','12345678','1','100,01','28/02/2026','pendiente']
  ],
  PAGOS:[
    ['contrato_codigo','pasajero_dni','pago_fecha','pago_monto','pago_medio','pago_estado','cuota_asociada'],
    ['CON-1','12345678','25/02/2026','50,01','Efectivo','confirmado','1'],
    ['CON-1','12345678','26/02/2026','50','Transferencia','en_revision','1']
  ]
}});
const xlsx={utils:{sheet_to_json:sheet=>sheet.map(row=>[...row])}};

test('la previsualización concilia importes exactos y excluye cobros en revisión',()=>{
  const report=preview(workbook(),xlsx);
  assert.deepEqual(report.cuentas,[{fila:2,total_centavos:'10001',cuotas_centavos:'10001',
    cobrado_centavos:'5001',saldo_centavos:'5000'}]);
  assert.deepEqual(report.observaciones,[]);
  assert.doesNotMatch(JSON.stringify(report),/12345678/);
});

test('duplicados, vínculos inválidos y diferencias se señalan en su hoja y fila',()=>{
  const input=workbook();
  input.Sheets.PAGOS.push([...input.Sheets.PAGOS[1]],['CON-2','12345678','25/02/2026','20','Efectivo','confirmado','1']);
  input.Sheets.CUOTAS[1][4]='30/02/2026';
  const report=preview(input,xlsx);
  assert.equal(report.cuentas[0].cobrado_centavos,'0');
  for(const [hoja,fila,message] of [
    ['PASAJEROS',2,/suma de cuotas/],['CUOTAS',2,/inválido/],['PAGOS',2,/duplicado/],
    ['PAGOS',4,/duplicado/],['PAGOS',5,/sin pasajero/]
  ]) assert.ok(report.observaciones.some(row=>row.hoja===hoja&&row.fila===fila&&message.test(row.motivo)));
});
