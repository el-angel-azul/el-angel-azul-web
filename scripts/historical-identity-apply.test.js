require('./helpers/sin-secretos');
process.env.NODE_ENV='test';
process.env.DATABASE_URL='pglite-en-memoria';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {seedLocalImportTarget}=require('./helpers/local-import-fixture');
const {applyHistoricalTables}=require('./helpers/aplicar-historicos-db');
const {readTables,contrastTables}=require('./previsualizar-historicos');
const xlsx=process.env.EAA_XLSX_PATH?require(process.env.EAA_XLSX_PATH):null;
const headers=['pasajero_nombre','pasajero_apellido','pasajero_estado','plan_id','pasajero_numeracion'];
function workbook(tables) {
  const book=xlsx.utils.book_new();
  for(const [name,rows] of Object.entries(tables)) xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet(rows),name);
  return book;
}
async function source(pool,{document='00990071',name='Nombre ficticio nuevo',surname='Apellido explícito'}={}) {
  const fixture=await seedLocalImportTarget(pool);
  const {rows:[passenger]}=await pool.query('select plan_pago_id from pasajeros where id=$1',[fixture.passengerId]);
  const tables=structuredClone(fixture.tables);
  for(const name of ['PASAJEROS','CUOTAS','PAGOS']) for(const row of tables[name].slice(1)) row[1]=document;
  tables.PASAJEROS[0].push(...headers);
  tables.PASAJEROS[1].push(name,surname,'activo',passenger.plan_pago_id,'sin_numeracion');
  return {fixture,tables,normalized:xlsx?readTables(workbook(tables),xlsx):Object.fromEntries(Object.entries(tables).map(([hoja,rows])=>[hoja,rows.slice(1).map((values,index)=>({hoja,fila:index+2,...Object.fromEntries(rows[0].map((field,i)=>[field,values[i]??'']))}))])),planId:passenger.plan_pago_id};
}
const apply=(pool,tables,options={})=>applyHistoricalTables(pool,tables,{lote:'alta-ficticia',
  huella:createHash('sha256').update(JSON.stringify(tables)).digest('hex'),crearPasajeros:true,...options});
const counts=async pool=>(await pool.query(`select (select count(*)::int from personas) as personas,
  (select count(*)::int from pasajeros) as pasajeros,(select count(*)::int from cuentas_pasajeros) as cuentas,
  (select count(*)::int from eventos_administrativos) as eventos`)).rows[0];

test('alta explícita crea persona y vínculo en copia, concilia y permite replay sin numeración',async()=>{
  const pool=await crearPoolLocal();
  try {
    const {normalized}=await source(pool);
    const result=await apply(pool,normalized);
    assert.equal(result.personas_creadas,1);assert.equal(result.vinculos_creados,1);
    assert.equal((await contrastTables(normalized,pool,{moneda:'ARS',tipoDocumento:'DNI'})).contraste.estado,'sin_diferencias');
    const {rows:[person]}=await pool.query("select nombre,apellido,nacimiento from personas where numero_documento='00990071'");
    assert.deepEqual(person,{nombre:'Nombre ficticio nuevo',apellido:'Apellido explícito',nacimiento:null});
    assert.equal((await pool.query('select count(*)::int as n from numeracion_estudiantil')).rows[0].n,0);
    assert.equal((await pool.query('select count(*)::int as n from contratos_individuales')).rows[0].n,0);
    assert.equal((await pool.query('select count(*)::int as n from clientes_estudiantiles')).rows[0].n,0);
    const before=await counts(pool);
    assert.equal((await apply(pool,normalized)).reaplicado,true);assert.deepEqual(await counts(pool),before);
    await pool.query("update personas set nombre='Identidad modificada ficticia' where numero_documento='00990071'");
    await assert.rejects(apply(pool,normalized),/identidad existente difiere/);
    await pool.query("update personas set nombre='Nombre ficticio nuevo' where numero_documento='00990071'");
    const {rows:[link]}=await pool.query("select p.id,p.grupo_id,p.viaje_id from pasajeros p join personas pe on pe.id=p.persona_id where pe.numero_documento='00990071'");
    const {rows:[otherGroup]}=await pool.query("insert into grupos(viaje_id,colegio_id,curso,division) select viaje_id,colegio_id,'Otro curso','B' from grupos where id=$1 returning id",[link.grupo_id]);
    await pool.query('update pasajeros set grupo_id=$2 where id=$1',[link.id,otherGroup.id]);
    await assert.rejects(apply(pool,normalized),/vínculo distinto/);
    await pool.query('update pasajeros set grupo_id=$2 where id=$1',[link.id,link.grupo_id]);
    assert.equal((await apply(pool,normalized)).reaplicado,true);
    const missingIdentity={...pool,async connect(){
      const client=await pool.connect();
      return {...client,async query(sql,args){
        if(sql.includes('select id,nombre,apellido,nacimiento::text as nacimiento from personas'))return {rows:[]};
        if(sql.includes('insert into personas'))assert.fail('Un reintento no puede recrear identidades');
        return client.query(sql,args);
      }};
    }};
    await assert.rejects(apply(missingIdentity,normalized),/identidad del lote ya no está disponible/);
    assert.deepEqual(await counts(pool),before);
    await assert.rejects(apply(pool,normalized,{crearPasajeros:false}),/habilitar explícitamente/);
    const changed=structuredClone(normalized);changed.PASAJEROS[0].pasajero_nombre='Otro nombre ficticio';
    await assert.rejects(apply(pool,changed),/otra fuente/);assert.deepEqual(await counts(pool),before);
  } finally {await pool.close();}
});

test('el reintento coteja el snapshot aunque contrato y plan estén inactivos y no haya condiciones vigentes',async()=>{
  const pool=await crearPoolLocal();
  try {
    const {normalized,planId}=await source(pool);
    await apply(pool,normalized);
    const before=await counts(pool);
    const {rows:[account]}=await pool.query('select * from cuentas_pasajeros');
    await pool.query('update planes_pago set activo=false where id=$1',[planId]);
    await pool.query("update contratos set estado='inactivo' where id=$1",[account.contrato_id]);
    await pool.query('delete from condiciones_planes where plan_id=$1',[planId]);
    assert.equal((await apply(pool,normalized)).reaplicado,true);
    assert.deepEqual((await pool.query('select * from cuentas_pasajeros')).rows,[account]);
    assert.deepEqual(await counts(pool),before);
    const fresh=structuredClone(normalized);
    for(const name of ['PASAJEROS','CUOTAS','PAGOS'])for(const row of fresh[name])row.pasajero_dni='00990073';
    await assert.rejects(apply(pool,fresh,{lote:'otro-lote-ficticio'}),/contrato, grupo, viaje y plan existentes/);
    assert.deepEqual(await counts(pool),before);
    const changedName=structuredClone(normalized);
    await pool.query("update personas set nombre='Cambio ficticio posterior' where numero_documento='00990071'");
    await assert.rejects(apply(pool,changedName),/identidad existente difiere/);
  } finally {await pool.close();}
});

test('identidad existente se reutiliza exactamente sin editar ni separar nombres',async()=>{
  const pool=await crearPoolLocal();
  try {
    const {normalized}=await source(pool,{document:'00990072',name:'Nombre compuesto explícito',surname:''});
    await pool.query("insert into personas(nombre,apellido,numero_documento) values('Nombre compuesto explícito',null,'00990072')");
    const {rows:before}=await pool.query('select * from personas order by id');
    const result=await apply(pool,normalized);
    assert.equal(result.personas_creadas,0);assert.equal(result.vinculos_creados,1);
    assert.deepEqual((await pool.query('select * from personas order by id')).rows,before);
  } finally {await pool.close();}
});

test('falta de opt-in, datos incompletos, numeración o referencias inconsistentes rechazan sin altas',async()=>{
  const pool=await crearPoolLocal();
  try {
    const {normalized}=await source(pool);
    const before=await counts(pool);
    await assert.rejects(apply(pool,normalized,{crearPasajeros:false}),/habilitar explícitamente/);
    for(const [field,value] of [['pasajero_nombre',''],['pasajero_estado',''],['pasajero_estado','pendiente'],
      ['pasajero_numeracion',''],['plan_id',''],['numero_cliente','123'],['contrato_individual','70027-001'],
      ['grupo_codigo','grupo-ficticio-ausente'],['viaje_codigo','viaje-ficticio-ausente'],
      ['plan_id','00000000-0000-4000-8000-000000000000']]) {
      const changed=structuredClone(normalized);changed.PASAJEROS[0][field]=value;
      await assert.rejects(apply(pool,changed),error=>error.code==='EAA_HISTORICAL_IMPORT');
      assert.deepEqual(await counts(pool),before);
    }
    const wrongName=structuredClone(normalized);
    wrongName.PASAJEROS[0].pasajero_dni='00990070';
    for(const table of ['CUOTAS','PAGOS']) for(const row of wrongName[table])row.pasajero_dni='00990070';
    await assert.rejects(apply(pool,wrongName),/identidad existente difiere/);
    assert.deepEqual(await counts(pool),before);
  } finally {await pool.close();}
});

test('un vínculo existente a otro contrato no se reasigna; el segundo pasajero revierte el lote entero',async()=>{
  const pool=await crearPoolLocal();
  try {
    const {normalized,fixture}=await source(pool);
    const {rows:[current]}=await pool.query('select * from pasajeros where id=$1',[fixture.passengerId]);
    const {rows:[other]}=await pool.query("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,'70028','activo') returning id",[current.viaje_id,current.grupo_id]);
    await pool.query('update pasajeros set contrato_id=$2,plan_pago_id=null where id=$1',[fixture.passengerId,other.id]);
    const before=await counts(pool);
    const second={...normalized.PASAJEROS[0],fila:3,pasajero_dni:'00990070',pasajero_nombre:'Pasajero ficticio',pasajero_apellido:'Ensayo reservado'};
    normalized.PASAJEROS.push(second);
    for(const name of ['CUOTAS','PAGOS']) normalized[name].push(...normalized[name].map(row=>({...row,fila:row.fila+2,pasajero_dni:'00990070'})));
    await assert.rejects(apply(pool,normalized),/vínculo distinto/);
    assert.deepEqual(await counts(pool),before);
    assert.equal((await pool.query("select id from personas where numero_documento='00990071'")).rows.length,0);
    assert.equal((await pool.query('select contrato_id from pasajeros where id=$1',[fixture.passengerId])).rows[0].contrato_id,other.id);
  } finally {await pool.close();}
});

for(const format of ['xlsx','xls','csv'])test(`CLI ${format} conserva nacimiento civil, fuente y respaldo; errores no publican copia`,{skip:!xlsx},async t=>{
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
  const {spawnSync}=require('node:child_process');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-altas-cli-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const pool=await crearPoolLocal();let input,backup;
  try {
    const {tables}=await source(pool);
    tables.PASAJEROS[0].push('pasajero_nacimiento');tables.PASAJEROS[1].push('29/02/2012');
    const book=workbook(tables);
    input=format==='csv'?Object.fromEntries(Object.keys(tables).map(name=>[name,Buffer.from(xlsx.utils.sheet_to_csv(book.Sheets[name]))])):
      Buffer.from(xlsx.write(book,{type:'buffer',bookType:format}));
    backup=Buffer.from(await(await pool.copiaLocal()).arrayBuffer());
  } finally {await pool.close();}
  const file=path.join(dir,'fuente.'+format),copy=path.join(dir,'origen.tar.gz');
  if(format==='csv'){fs.mkdirSync(file);for(const [name,bytes] of Object.entries(input))fs.writeFileSync(path.join(file,name+'.csv'),bytes);}
  else fs.writeFileSync(file,input);
  fs.writeFileSync(copy,backup);
  const execute=(name,optIn)=>spawnSync(process.execPath,[path.join(__dirname,'aplicar-historicos-local.js'),file,
    '--copia',copy,'--lote','alta-ficticia','--salida',path.join(dir,name+'.tar.gz'),
    '--informe',path.join(dir,name+'.json'),...(optIn?['--crear-pasajeros']:[])],
    {encoding:'utf8',timeout:30000,env:{...process.env,EAA_XLSX_PATH:process.env.EAA_XLSX_PATH||require.resolve('xlsx')}});
  const denied=execute('rechazo',false);assert.equal(denied.status,1);assert.equal(fs.existsSync(path.join(dir,'rechazo.tar.gz')),false);
  const run=execute('resultado',true);assert.equal(run.status,0,run.stdout+'\n'+run.stderr);
  assert.equal(run.stdout,fs.readFileSync(path.join(dir,'resultado.json'),'utf8'));
  const report=JSON.parse(run.stdout);assert.equal(report.personas_creadas,1);assert.equal(report.vinculos_creados,1);
  assert.doesNotMatch(run.stdout,/00990071|Nombre ficticio|Apellido explícito/);
  if(format==='csv')for(const [name,bytes] of Object.entries(input))assert.deepEqual(fs.readFileSync(path.join(file,name+'.csv')),bytes);
  else assert.deepEqual(fs.readFileSync(file),input);
  assert.deepEqual(fs.readFileSync(copy),backup);
  const restored=await crearPoolLocal({copia:new Blob([fs.readFileSync(path.join(dir,'resultado.tar.gz'))])});
  try {
    assert.equal((await restored.query("select nacimiento::text as n from personas where numero_documento='00990071'")).rows[0].n,'2012-02-29');
    const tables=readTables(require('./previsualizar-historicos').readHistoricalInput(file,xlsx),xlsx);
    assert.equal((await contrastTables(tables,restored,{moneda:'ARS',tipoDocumento:'DNI'})).contraste.estado,'sin_diferencias');
    const {rows:[passenger]}=await restored.query("select p.id from pasajeros p join personas pe on pe.id=p.persona_id where pe.numero_documento='00990071'");
    const db=require('../lib/db');db.__test.setPool(restored);
    try {
      const detail=await require('../lib/cash-register').studentDetail(passenger.id);
      assert.equal(detail.saldo_centavos,'0');
      assert.equal(detail.pagos.length,2);assert.equal(detail.sin_imputar_centavos,'0');assert.deepEqual(detail.creditos,[]);
    } finally {db.__test.setPool(null);}
  } finally {await restored.close();}
});


test('nacimiento civil opcional crea solo dato explícito, preserva fuente y coteja replay sin editar existentes',async()=>{
  const pool=await crearPoolLocal();
  try {
    const {normalized}=await source(pool);
    normalized.PASAJEROS[0].pasajero_nacimiento='29/02/2012';
    const original=structuredClone(normalized);
    const before=await counts(pool);
    const invalid=structuredClone(normalized);invalid.PASAJEROS[0].pasajero_nacimiento='2011-02-29';
    await assert.rejects(apply(pool,invalid),/fecha civil válida/);
    assert.deepEqual(await counts(pool),before);
    await apply(pool,normalized);
    assert.equal((await pool.query("select nacimiento::text as n from personas where numero_documento='00990071'")).rows[0].n,'2012-02-29');
    assert.deepEqual(normalized,original);
    assert.equal((await apply(pool,normalized)).reaplicado,true);
    await pool.query("update personas set nacimiento='2012-03-01' where numero_documento='00990071'");
    await assert.rejects(apply(pool,normalized),/nacimiento existente difiere/);
    assert.equal((await pool.query("select nacimiento::text as n from personas where numero_documento='00990071'")).rows[0].n,'2012-03-01');
    await pool.query("update personas set nacimiento='2012-02-29' where numero_documento='00990071'");
    const changed=structuredClone(normalized);changed.PASAJEROS[0].pasajero_nacimiento='2012-03-01';
    await assert.rejects(apply(pool,changed),/otra fuente/);
    assert.equal((await apply(pool,normalized)).reaplicado,true);
  } finally {await pool.close();}
});

test('nacimiento explícito no completa persona existente y el conflicto tardío revierte todo el lote',async()=>{
  const pool=await crearPoolLocal();
  try {
    const {normalized}=await source(pool);
    normalized.PASAJEROS[0].pasajero_nacimiento='2012-02-29';
    normalized.PASAJEROS.push({...normalized.PASAJEROS[0],fila:3,pasajero_dni:'00990070',pasajero_nombre:'Pasajero ficticio',pasajero_apellido:'Ensayo reservado'});
    for(const name of ['CUOTAS','PAGOS'])normalized[name].push(...normalized[name].map(row=>({...row,fila:row.fila+2,pasajero_dni:'00990070'})));
    const original=structuredClone(normalized),before=await counts(pool);
    await assert.rejects(apply(pool,normalized),/nacimiento existente difiere/);
    assert.deepEqual(await counts(pool),before);assert.deepEqual(normalized,original);
    assert.equal((await pool.query("select nacimiento from personas where numero_documento='00990070'")).rows[0].nacimiento,null);
    assert.equal((await pool.query("select id from personas where numero_documento='00990071'")).rows.length,0);
  } finally {await pool.close();}
});
