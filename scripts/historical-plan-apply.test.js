require('./helpers/sin-secretos');
process.env.NODE_ENV='test';
process.env.DATABASE_URL='pglite-en-memoria';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash,randomUUID}=require('node:crypto');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {seedLocalImportTarget}=require('./helpers/local-import-fixture');
const {applyHistoricalTables}=require('./helpers/aplicar-historicos-db');
const {sourceHistoricalPlan,readTables,contrastTables}=require('./previsualizar-historicos');
const xlsx=process.env.EAA_XLSX_PATH?require(process.env.EAA_XLSX_PATH):null;
function workbook(tables) {
  const book=xlsx.utils.book_new();
  for(const [name,rows] of Object.entries(tables))xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet(rows),name);
  return book;
}
async function source(pool) {
  const fixture=await seedLocalImportTarget(pool);
  const {rows:[passenger]}=await pool.query('select * from pasajeros where id=$1',[fixture.passengerId]);
  const metadata={nombre:'Plan histórico ficticio separado',version:7,moneda:'ARS',condiciones:'Condiciones explícitas del documento ficticio',
    fuente:'Documento reservado de ensayo',referencia:'Referencia privada ficticia 001',plan_actual_id:passenger.plan_pago_id};
  const tables=structuredClone(fixture.tables);
  tables.PASAJEROS[0].push('plan_historico');tables.PASAJEROS[1][5]='200,03';tables.PASAJEROS[1].push(JSON.stringify(metadata,null,2));
  tables.VIAJES_GRUPOS[1][2]='200,03';
  tables.CUOTAS[0].push('cuota_concepto');
  tables.CUOTAS[1][3]='80';tables.CUOTAS[1][6]='21/06/2027';tables.CUOTAS[1][7]='80,25';tables.CUOTAS[1].push('Anticipo histórico explícito');
  tables.CUOTAS[2][3]='120,03';tables.CUOTAS[2].push('Saldo histórico explícito');
  tables.PAGOS[2][3]='200,03';tables.PAGOS[2][7]=JSON.stringify([{cuota_numero:'1',monto:'80'},{cuota_numero:'2',monto:'120,03'}]);
  const normalized=xlsx?readTables(workbook(tables),xlsx):Object.fromEntries(Object.entries(tables).map(([hoja,rows])=>[hoja,
    rows.slice(1).map((values,index)=>({hoja,fila:index+2,...Object.fromEntries(rows[0].map((field,i)=>[field,values[i]??'']))}))]));
  return {fixture,metadata,tables,normalized,passenger};
}
const apply=(pool,tables,options={})=>applyHistoricalTables(pool,tables,{lote:'plan-ficticio',
  huella:createHash('sha256').update(JSON.stringify(tables)).digest('hex'),crearPlanesHistoricos:true,...options});
async function original(pool,planId) {
  return {plan:(await pool.query('select * from planes_pago where id=$1',[planId])).rows,
    condiciones:(await pool.query('select * from condiciones_planes where plan_id=$1',[planId])).rows};
}
const counts=async pool=>(await pool.query(`select (select count(*)::int from planes_pago) as planes,
  (select count(*)::int from condiciones_planes) as condiciones,(select count(*)::int from cuentas_pasajeros) as cuentas,
  (select count(*)::int from cuotas_pasajeros) as cuotas,(select count(*)::int from pagos_manuales) as pagos,
  (select count(*)::int from eventos_administrativos) as eventos`)).rows[0];

test('la deuda histórica permite cobrar, imputar y anular en Caja sin reactivar el plan ni alterar cobros importados',async()=>{
  const pool=await crearPoolLocal();
  const db=require('../lib/db');
  try {
    const {normalized,passenger}=await source(pool);
    normalized.CUOTAS[1].cuota_estado='pendiente';
    normalized.PAGOS[1].pago_monto='80';
    normalized.PAGOS[1].pago_imputaciones=JSON.stringify([{cuota_numero:'1',monto:'80'}]);
    await apply(pool,normalized);
    const accounts=require('../lib/student-accounts'),cash=require('../lib/cash-register'),ledger=require('../lib/payments-ledger');
    const before=await accounts.summaryWithClient(pool,passenger.id,'2027-06-03');
    assert.equal(before.saldo_centavos,'12003');assert.equal(before.pagado_centavos,'8000');
    const imported=(await pool.query('select * from pagos_manuales order by id')).rows;
    db.__test.setPool(pool);
    const sessionId=randomUUID(),paymentId=randomUUID();
    await cash.open({id:sessionId,inicial:{ARS:'0'}},'caja');
    const payment={id:paymentId,pasajeroId:passenger.id,cajaSesionId:sessionId,fecha:'2027-06-03',monto:'120.03',
      medio:'efectivo',concepto:'Saldo ficticio posterior a la importación'};
    await ledger.create(payment,'caja',false,true);
    await accounts.allocate({id:randomUUID(),pagoId:paymentId,cuotaId:before.cuotas[1].id,monto:'120.03'},'caja');
    assert.equal((await cash.studentDetail(passenger.id)).saldo_centavos,'0');
    const savedPayment=(await ledger.list()).find(row=>row.id===paymentId);
    await ledger.annul(paymentId,{motivo:'Anulación ficticia del cobro posterior',version:savedPayment._version},'caja');
    assert.equal((await cash.studentDetail(passenger.id)).saldo_centavos,'12003');
    assert.deepEqual((await pool.query('select * from pagos_manuales where id<>$1 order by id',[paymentId])).rows,imported);
    assert.equal((await pool.query('select activo from planes_pago where id=$1',[before.cuenta.plan_id])).rows[0].activo,false);
    const closing=await cash.close({sesionId:sessionId,contado:{ARS:'0'}},'caja');
    assert.deepEqual(closing.arqueo.diferencia,{ARS:'0'});
  } finally {db.__test.setPool(null);await pool.close();}
});

test('plan explícito separado queda inactivo y conserva el original; cuenta, chequera, Caja y precios concilian',async()=>{
  const pool=await crearPoolLocal();
  try {
    const {normalized,passenger,metadata}=await source(pool);
    const before=await original(pool,passenger.plan_pago_id);
    const result=await apply(pool,normalized);assert.equal(result.planes_historicos_creados,1);
    assert.deepEqual(await original(pool,passenger.plan_pago_id),before);
    const {rows:[account]}=await pool.query('select * from cuentas_pasajeros');
    assert.notEqual(account.plan_id,passenger.plan_pago_id);assert.equal(account.plan_version,7);
    assert.equal(account.plan_nombre,metadata.nombre);assert.equal(account.condiciones,metadata.condiciones);
    assert.equal((await pool.query('select activo from planes_pago where id=$1',[account.plan_id])).rows[0].activo,false);
    assert.equal((await pool.query('select plan_pago_id from pasajeros where id=$1',[passenger.id])).rows[0].plan_pago_id,account.plan_id);
    assert.equal((await contrastTables(normalized,pool,{moneda:'ARS',tipoDocumento:'DNI'})).contraste.estado,'sin_diferencias');
    const summary=await require('../lib/student-accounts').summaryWithClient(pool,passenger.id);
    assert.equal(summary.cuenta.total_centavos,'20003');assert.equal(summary.saldo_centavos,'0');
    assert.deepEqual(summary.cuotas.map(row=>row.concepto),['Anticipo histórico explícito','Saldo histórico explícito']);
    assert.equal(summary.cuotas[0].segundo_importe_centavos,'8025');
    const pdf=await require('../lib/installment-booklet').generate({nombre:'Prueba ficticia'},summary);assert.ok(pdf.length>500);
    const db=require('../lib/db');db.__test.setPool(pool);
    try {
      const cash=await require('../lib/cash-register').studentDetail(passenger.id);
      assert.equal(cash.saldo_centavos,'0');assert.equal(cash.sin_imputar_centavos,'0');assert.deepEqual(cash.creditos,[]);
      assert.deepEqual(cash.pagos.map(row=>[row.estado,row.monto_centavos]),[['confirmado','20003'],['anulado','1000']]);
      const prices=await require('../lib/student-accounts').priceHistory(account.plan_id);
      assert.equal(prices.length,1);assert.equal(prices[0].version,7);assert.equal(prices[0].total_centavos,'20003');
      assert.doesNotMatch(JSON.stringify(prices),/Documento reservado|Referencia privada/);
      const audit=await require('../lib/admin-audit').list(new URLSearchParams());
      assert.doesNotMatch(JSON.stringify(audit),/Documento reservado|Referencia privada|huella|Condiciones explícitas/);
    } finally {db.__test.setPool(null);}
    const {rows:[event]}=await pool.query("select detalle from eventos_administrativos where entidad='importacion_historica_local'");
    assert.equal(event.detalle.planes_historicos[0].referencia,metadata.referencia);
    assert.doesNotMatch(JSON.stringify(result),/Documento reservado|Referencia privada|Condiciones explícitas/);
  } finally {await pool.close();}
});

test('replay usa snapshot y vínculo creado, sin condiciones actuales ni reasignar, y rechaza fuente cambiada',async()=>{
  const pool=await crearPoolLocal();
  try {
    const {normalized,passenger}=await source(pool);
    await apply(pool,normalized);
    const {rows:[account]}=await pool.query('select * from cuentas_pasajeros');
    await pool.query('delete from condiciones_planes where plan_id=$1',[account.plan_id]);
    await pool.query("update contratos set estado='inactivo' where id=$1",[passenger.contrato_id]);
    const before=await counts(pool);
    assert.equal((await apply(pool,normalized)).reaplicado,true);assert.deepEqual(await counts(pool),before);
    await pool.query('update planes_pago set activo=true where id=$1',[account.plan_id]);
    await assert.rejects(apply(pool,normalized),/snapshot del lote/);
    assert.equal((await pool.query('select activo from planes_pago where id=$1',[account.plan_id])).rows[0].activo,true);
    assert.deepEqual(await counts(pool),before);
    await pool.query('update planes_pago set activo=false where id=$1',[account.plan_id]);
    const inactivePlan=(await pool.query('select * from planes_pago where id=$1',[account.plan_id])).rows;
    assert.equal((await apply(pool,normalized)).reaplicado,true);
    assert.deepEqual((await pool.query('select * from planes_pago where id=$1',[account.plan_id])).rows,inactivePlan);
    assert.deepEqual((await pool.query('select * from cuentas_pasajeros')).rows,[account]);
    assert.equal((await pool.query('select plan_pago_id from pasajeros where id=$1',[passenger.id])).rows[0].plan_pago_id,account.plan_id);
    for(const field of ['plan_nombre','condiciones','referencia']) {
      const altered={...pool,async connect(){const client=await pool.connect();return {...client,async query(sql,args){
        const result=await client.query(sql,args);
        if(field==='referencia'&&sql.includes('select detalle from eventos_administrativos')) {
          const rows=structuredClone(result.rows);rows[0].detalle.planes_historicos[0].referencia='Referencia ficticia alterada';return {...result,rows};
        }
        if(field!=='referencia'&&sql.includes('select p.plan_pago_id,p.grupo_id')) {
          const rows=structuredClone(result.rows);rows[0][field]='Valor ficticio alterado';return {...result,rows};
        }
        return result;
      }};}};
      await assert.rejects(apply(altered,normalized),field==='referencia'?/referencia documental/:/snapshot del lote/);
    }
    assert.deepEqual(await counts(pool),before);
    const changed=structuredClone(normalized);changed.CUOTAS[0].cuota_concepto='Otro concepto explícito';
    await assert.rejects(apply(pool,changed),/otra fuente/);
    const missingSnapshot={...pool,async connect(){const client=await pool.connect();return {...client,async query(sql,args){
      if(sql.includes('select p.plan_pago_id,p.grupo_id'))return {rows:[]};
      if(sql.includes('insert into planes_pago')||sql.includes('update pasajeros set plan_pago_id'))assert.fail('Un replay no crea ni reasigna');
      return client.query(sql,args);
    }};}};
    await assert.rejects(apply(missingSnapshot,normalized),/snapshot del lote/);assert.deepEqual(await counts(pool),before);
  } finally {await pool.close();}
});

test('opt-in, metadatos, conceptos, total y plan actual deben ser explícitos y válidos',async()=>{
  const pool=await crearPoolLocal();
  try {
    const {normalized,passenger,metadata}=await source(pool);
    const before=await counts(pool),originalPlan=await original(pool,passenger.plan_pago_id);
    await assert.rejects(apply(pool,normalized,{crearPlanesHistoricos:false}),/habilitar explícitamente/);
    await assert.rejects(apply(pool,normalized,{crearPasajeros:true}),/ensayos separados/);
    const variants=[];
    for(const patch of [{referencia:''},{fuente:''},{moneda:'USD'},{version:0},{version:'7'},{plan_actual_id:randomUUID()},
      {condiciones:null},{dato_inventado:true}]) {
      const row=structuredClone(normalized);row.PASAJEROS[0].plan_historico=JSON.stringify({...metadata,...patch});variants.push(row);
    }
    for(const value of ['[]','{"nombre":','null']) {const row=structuredClone(normalized);row.PASAJEROS[0].plan_historico=value;variants.push(row);}
    const noTotal=structuredClone(normalized);noTotal.PASAJEROS[0].total_personalizado='';variants.push(noTotal);
    const noConcept=structuredClone(normalized);noConcept.CUOTAS[0].cuota_concepto='';variants.push(noConcept);
    const gap=structuredClone(normalized);gap.CUOTAS[1].cuota_numero='3';variants.push(gap);
    const mismatch=structuredClone(normalized);mismatch.PASAJEROS[0].total_personalizado='200,04';variants.push(mismatch);
    for(const tables of variants) {
      await assert.rejects(apply(pool,tables),error=>error.code==='EAA_HISTORICAL_IMPORT');
      assert.deepEqual(await counts(pool),before);assert.deepEqual(await original(pool,passenger.plan_pago_id),originalPlan);
      assert.equal((await pool.query('select plan_pago_id from pasajeros where id=$1',[passenger.id])).rows[0].plan_pago_id,passenger.plan_pago_id);
    }
    assert.equal(sourceHistoricalPlan({plan_historico:JSON.stringify(metadata)}).version,7);
  } finally {await pool.close();}
});

test('segundo pasajero sin correspondencia revierte plan nuevo, reasignación, cuotas y cobros del primero',async()=>{
  const pool=await crearPoolLocal();
  try {
    const {normalized,passenger}=await source(pool);
    const before=await counts(pool),originalPlan=await original(pool,passenger.plan_pago_id);
    normalized.PASAJEROS.push({...normalized.PASAJEROS[0],fila:3,pasajero_dni:'00990079'});
    for(const name of ['CUOTAS','PAGOS'])normalized[name].push(...normalized[name].map(row=>({...row,fila:row.fila+2,pasajero_dni:'00990079'})));
    await assert.rejects(apply(pool,normalized),/único pasajero/);
    assert.deepEqual(await counts(pool),before);assert.deepEqual(await original(pool,passenger.plan_pago_id),originalPlan);
    assert.equal((await pool.query('select plan_pago_id from pasajeros where id=$1',[passenger.id])).rows[0].plan_pago_id,passenger.plan_pago_id);
  } finally {await pool.close();}
});

for(const format of ['xlsx','xls','csv'])test('CLI '+format.toUpperCase()+' conserva originales y publica snapshot conciliado con plan histórico inactivo',{skip:!xlsx},async t=>{
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path');const {spawnSync}=require('node:child_process');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-planes-cli-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const pool=await crearPoolLocal();let fixture,input,backup;
  try {fixture=await source(pool);input=format==='csv'?null:Buffer.from(xlsx.write(workbook(fixture.tables),{type:'buffer',bookType:format==='xls'?'biff8':'xlsx',bookSST:true}));
    backup=Buffer.from(await(await pool.copiaLocal()).arrayBuffer());} finally {await pool.close();}
  const file=path.join(dir,format==='csv'?'fuente-csv':'fuente.'+format),copy=path.join(dir,'origen.tar.gz'),output=path.join(dir,'salida.tar.gz'),report=path.join(dir,'informe.json');
  if(format==='csv') {
    fs.mkdirSync(file);input={};
    for(const [name,rows] of Object.entries(fixture.tables)) {
      const bytes=Buffer.from(rows.map(row=>row.map(value=>'"'+String(value).replaceAll('"','""')+'"').join(',')).join('\r\n'));
      fs.writeFileSync(path.join(file,name+'.csv'),bytes);input[name]=bytes;
    }
  } else fs.writeFileSync(file,input);
  fs.writeFileSync(copy,backup);
  const args=[path.join(__dirname,'aplicar-historicos-local.js'),file,'--copia',copy,'--lote','plan-ficticio','--salida',output,'--informe',report,'--crear-planes-historicos'];
  const run=spawnSync(process.execPath,args,{encoding:'utf8',timeout:30000,env:process.env});
  assert.equal(run.status,0,run.stdout+'\n'+run.stderr);assert.equal(run.stdout,fs.readFileSync(report,'utf8'));
  assert.equal(JSON.parse(run.stdout).planes_historicos_creados,1);
  assert.doesNotMatch(run.stdout,/Documento reservado|Referencia privada|00990070|Condiciones explícitas/);
  if(format==='csv')for(const [name,bytes] of Object.entries(input))assert.deepEqual(fs.readFileSync(path.join(file,name+'.csv')),bytes);
  else assert.deepEqual(fs.readFileSync(file),input);
  assert.deepEqual(fs.readFileSync(copy),backup);
  const restored=await crearPoolLocal({copia:new Blob([fs.readFileSync(output)])});
  try {assert.equal((await contrastTables(fixture.normalized,restored,{moneda:'ARS',tipoDocumento:'DNI'})).contraste.estado,'sin_diferencias');
    assert.deepEqual((await restored.query('select activo from planes_pago order by activo')).rows,[{activo:false},{activo:true}]);
  } finally {await restored.close();}
});

test('plan actual UUID en mayúsculas se compara canónicamente sin cambiar fuente ni huella',async()=>{
 const pool=await crearPoolLocal();try{
  const {normalized,metadata,passenger}=await source(pool);
  metadata.plan_actual_id=metadata.plan_actual_id.toUpperCase();normalized.PASAJEROS[0].plan_historico=JSON.stringify(metadata,null,2);
  assert.equal(sourceHistoricalPlan(normalized.PASAJEROS[0]).plan_actual_id,metadata.plan_actual_id);
  const raw=JSON.stringify(normalized),fingerprint=createHash('sha256').update(raw).digest('hex');
  const before=await original(pool,passenger.plan_pago_id);
  const invalid=structuredClone(normalized);invalid.PASAJEROS[0].plan_historico=JSON.stringify({...metadata,plan_actual_id:[metadata.plan_actual_id]});
  const empty=await counts(pool);await assert.rejects(apply(pool,invalid),error=>error.code==='EAA_HISTORICAL_IMPORT');assert.deepEqual(await counts(pool),empty);
  assert.equal((await apply(pool,normalized)).reaplicado,false);assert.equal(JSON.stringify(normalized),raw);
  assert.deepEqual(await original(pool,passenger.plan_pago_id),before);
  const event=(await pool.query("select detalle from eventos_administrativos where entidad='importacion_historica_local'")).rows[0].detalle;assert.equal(event.huella,fingerprint);
  const baseline=await counts(pool);assert.equal((await apply(pool,normalized)).reaplicado,true);assert.deepEqual(await counts(pool),baseline);assert.equal(JSON.stringify(normalized),raw);
  const changed=structuredClone(normalized);changed.PASAJEROS[0].plan_historico=JSON.stringify({...metadata,plan_actual_id:metadata.plan_actual_id.toLowerCase()},null,2);
  if(JSON.stringify(changed)!==raw)await assert.rejects(apply(pool,changed),/otra fuente/);
 }finally{await pool.close();}
});
