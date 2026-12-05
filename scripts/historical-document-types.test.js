require('./helpers/sin-secretos');
process.env.NODE_ENV='test';process.env.DATABASE_URL='pglite-en-memoria';
const test=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {seedLocalImportTarget}=require('./helpers/local-import-fixture');
const {applyHistoricalTables}=require('./helpers/aplicar-historicos-db');
const {readTables,readHistoricalInput,previewTables,contrastTables}=require('./previsualizar-historicos');
const xlsx=process.env.EAA_XLSX_PATH?require(process.env.EAA_XLSX_PATH):null;
const types=['DNI','Pasaporte','LC','LE'];
function workbook(tables) {
  const book=xlsx.utils.book_new();
  for(const [name,rows] of Object.entries(tables))xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet(rows),name);
  return book;
}
async function source(pool) {
  const fixture=await seedLocalImportTarget(pool);
  const {rows:[passenger]}=await pool.query('select plan_pago_id from pasajeros where id=$1',[fixture.passengerId]);
  const tables=structuredClone(fixture.tables);
  tables.PASAJEROS[0].push('pasajero_nombre','pasajero_apellido','pasajero_estado','plan_id','pasajero_numeracion','pasajero_nacimiento');
  for(const name of ['CUOTAS','PAGOS'])tables[name][0].push('pasajero_tipo_doc');
  const originals=structuredClone(tables);
  for(const name of ['PASAJEROS','CUOTAS','PAGOS']) {
    tables[name]=[tables[name][0]];
    for(const type of types)for(const input of originals[name].slice(1)) {
      const row=[...input];row[1]='00990071';
      if(name==='PASAJEROS') {
        row[2]=type;row.push('Nombre ficticio '+type,'Apellido explícito','activo',passenger.plan_pago_id,'sin_numeracion','2012-02-29');
      } else row.push(type);
      tables[name].push(row);
    }
  }
  return tables;
}
const apply=(pool,tables)=>applyHistoricalTables(pool,tables,{lote:'documentos-explicitos',
  huella:createHash('sha256').update(JSON.stringify(tables)).digest('hex'),crearPasajeros:true});
async function check(pool,tables) {
  const {rows}=await pool.query(`select pe.tipo_documento,pe.numero_documento,pe.nacimiento::text,p.id
    from personas pe join pasajeros p on p.persona_id=pe.id where pe.numero_documento='00990071' order by pe.tipo_documento`);
  assert.equal(rows.length,4);assert.deepEqual(new Set(rows.map(row=>row.tipo_documento)),new Set(types));
  assert.ok(rows.every(row=>row.numero_documento==='00990071'&&row.nacimiento==='2012-02-29'));
  assert.equal((await contrastTables(tables,pool,{moneda:'ARS',tipoDocumento:'por_fila'})).contraste.estado,'sin_diferencias');
  const db=require('../lib/db');db.__test.setPool(pool);
  try {for(const row of rows) {
    const detail=await require('../lib/cash-register').studentDetail(row.id);
    assert.equal(detail.saldo_centavos,'0');assert.equal(detail.sin_imputar_centavos,'0');assert.equal(detail.pagos.length,2);
  }} finally {db.__test.setPool(null);}
}
const counts=async pool=>(await pool.query(`select (select count(*)::int from personas) as personas,
  (select count(*)::int from cuentas_pasajeros) as cuentas,(select count(*)::int from pagos_manuales) as pagos,
  (select count(*)::int from eventos_administrativos) as eventos`)).rows[0];

test('mismo número y cuatro tipos: cuentas, cobros, cotejo y replay separados sin cambiar fuente',{skip:!xlsx},async()=>{
  const pool=await crearPoolLocal();
  try {
    const tables=readTables(workbook(await source(pool)),xlsx),original=structuredClone(tables);
    assert.equal(previewTables(tables).estado,'previsualizado');
    assert.equal((await apply(pool,tables)).personas_creadas,4);await check(pool,tables);
    const before=await counts(pool);assert.equal((await apply(pool,tables)).reaplicado,true);
    assert.deepEqual(await counts(pool),before);assert.deepEqual(tables,original);
    await pool.query("update personas set tipo_documento='Otro' where tipo_documento='LE' and numero_documento='00990071'");
    await assert.rejects(apply(pool,tables),/identidad del lote ya no está disponible/);
    assert.deepEqual(await counts(pool),before);
    await pool.query("update personas set tipo_documento='LE' where tipo_documento='Otro' and numero_documento='00990071'");
    assert.equal((await apply(pool,tables)).reaplicado,true);
  } finally {await pool.close();}
});

test('Pasaporte alfanumérico y LC/LE de seis dígitos conservan valores canónicos y ceros', {skip:!xlsx},async()=>{
  const pool=await crearPoolLocal();
  try {
    const tables=readTables(workbook(await source(pool)),xlsx);
    const numbers={DNI:'00990071',Pasaporte:'AB009971',LC:'009971',LE:'009972'};
    for(const name of ['PASAJEROS','CUOTAS','PAGOS'])for(const row of tables[name])row.pasajero_dni=numbers[row.pasajero_tipo_doc];
    const original=structuredClone(tables);
    assert.equal((await apply(pool,tables)).personas_creadas,4);
    const {rows}=await pool.query("select tipo_documento,numero_documento from personas where numero_documento<>'00990070'");
    assert.deepEqual(Object.fromEntries(rows.map(row=>[row.tipo_documento,row.numero_documento])),numbers);
    assert.equal((await contrastTables(tables,pool,{moneda:'ARS',tipoDocumento:'por_fila'})).contraste.estado,'sin_diferencias');
    assert.equal((await apply(pool,tables)).reaplicado,true);assert.deepEqual(tables,original);
    const invalid=structuredClone(tables);invalid.PASAJEROS[1].pasajero_dni='ab009971';
    assert.equal(previewTables(invalid).estado,'requiere_revision');
    await assert.rejects(apply(pool,invalid),/otra fuente/);
  } finally {await pool.close();}
});

test('tipos faltantes ambiguos, inválidos y números no canónicos se rechazan; conflicto tardío revierte identidades anteriores',{skip:!xlsx},async()=>{
  const pool=await crearPoolLocal();
  try {
    const tables=readTables(workbook(await source(pool)),xlsx),before=await counts(pool);
    for(const [sheet,field,value] of [['CUOTAS','pasajero_tipo_doc',''],['PAGOS','pasajero_tipo_doc',''],
      ['PASAJEROS','pasajero_tipo_doc','Otro'],['PASAJEROS','pasajero_dni','00.990.071']]) {
      const bad=structuredClone(tables);bad[sheet][0][field]=value;
      assert.equal(previewTables(bad).estado,'requiere_revision');await assert.rejects(apply(pool,bad),/requiere revisión/);
      assert.deepEqual(await counts(pool),before);
    }
    await pool.query("insert into personas(tipo_documento,numero_documento,nombre,apellido) values('LE','00990071','Conflicto ficticio','Apellido explícito')");
    const original=structuredClone(tables),conflictBefore=await counts(pool);
    await assert.rejects(apply(pool,tables),/identidad existente difiere/);
    assert.deepEqual(await counts(pool),conflictBefore);assert.deepEqual(tables,original);
    assert.equal((await pool.query("select id from personas where numero_documento='00990071' and tipo_documento<>'LE'")).rows.length,0);
  } finally {await pool.close();}
});

for(const format of ['xlsx','xls','csv'])test(`CLI ${format} lleva tipos explícitos a copia, Caja y cotejo sin modificar originales`,{skip:!xlsx},async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-documentos-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const pool=await crearPoolLocal();let book,backup;
  try {book=workbook(await source(pool));backup=Buffer.from(await(await pool.copiaLocal()).arrayBuffer());}
  finally {await pool.close();}
  const file=path.join(directory,'fuente.'+format),copy=path.join(directory,'origen.tar.gz'),output=path.join(directory,'salida.tar.gz');
  const bytes=format==='csv'?Object.fromEntries(Object.entries(book.Sheets).map(([name,sheet])=>[name,Buffer.from(xlsx.utils.sheet_to_csv(sheet))])):
    Buffer.from(xlsx.write(book,{bookType:format,type:'buffer'}));
  if(format==='csv'){fs.mkdirSync(file);for(const [name,data]of Object.entries(bytes))fs.writeFileSync(path.join(file,name+'.csv'),data);}
  else fs.writeFileSync(file,bytes);
  fs.writeFileSync(copy,backup);
  const execute=(inputCopy,destination)=>spawnSync(process.execPath,[path.join(__dirname,'aplicar-historicos-local.js'),file,
    '--copia',inputCopy,'--lote','documentos-explicitos','--salida',destination,'--crear-pasajeros'],
    {encoding:'utf8',timeout:30000,env:process.env});
  const run=execute(copy,output);assert.equal(run.status,0,run.stdout+run.stderr);
  assert.doesNotMatch(run.stdout,/00990071|Nombre ficticio|Apellido explícito/);
  const result=JSON.parse(run.stdout);assert.equal(result.personas_creadas,4);
  const restored=await crearPoolLocal({copia:new Blob([fs.readFileSync(output)])});
  try {await check(restored,readTables(readHistoricalInput(file,xlsx),xlsx));} finally {await restored.close();}
  const replay=execute(output,path.join(directory,'replay.tar.gz'));
  assert.equal(replay.status,0,replay.stdout+replay.stderr);assert.equal(JSON.parse(replay.stdout).reaplicado,true);
  if(format==='csv')for(const [name,data]of Object.entries(bytes))assert.deepEqual(fs.readFileSync(path.join(file,name+'.csv')),data);
  else assert.deepEqual(fs.readFileSync(file),bytes);
  assert.deepEqual(fs.readFileSync(copy),backup);
});

test('API del panel ensaya tipos y nacimiento en copia descargable; conserva base abierta y fuente',{skip:!xlsx},async()=>{
  process.env.EAA_ADMIN_PASSWORD=require('node:crypto').randomUUID();
  const db=require('../lib/db');
  const {createAppServer}=require('../server');
  const pool=await crearPoolLocal();let server;
  try {
    const book=workbook(await source(pool));
    const hojas=Object.fromEntries(Object.entries(book.Sheets).map(([name,sheet])=>[name,
      Object.fromEntries(Object.entries(sheet).filter(([address])=>!address.startsWith('!')).map(([address,cell])=>[address,
        Object.fromEntries(Object.entries(cell).filter(([key])=>['t','v','w','f','F'].includes(key)))]))]));
    const body={lote:'documentos-panel',crearPasajeros:true,hojas};
    const original=structuredClone(body),before=await counts(pool);
    db.__test.setPool(pool);server=createAppServer();
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    const origin='http://127.0.0.1:'+server.address().port;
    const request=(endpoint,payload,cookie)=>fetch(origin+endpoint,{method:'POST',headers:{Origin:origin,
      'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(payload)});
    const login=await request('/api/admin/login',{username:'admin',password:process.env.EAA_ADMIN_PASSWORD});
    assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
    const response=await request('/api/admin/importaciones/local/ensayar',body,cookie);
    const data=await response.json();assert.equal(response.status,200,JSON.stringify(data));
    assert.equal(data.ok,true);assert.equal(data.personas_creadas,4);
    assert.deepEqual(await counts(pool),before);assert.deepEqual(body,original);
    const {copiaBase64,...diagnostic}=data;
    assert.doesNotMatch(JSON.stringify(diagnostic),/00990071|Nombre ficticio|Apellido explícito/);
    const restored=await crearPoolLocal({copia:new Blob([Buffer.from(copiaBase64,'base64')])});
    try {await check(restored,readTables(book,xlsx));} finally {await restored.close();db.__test.setPool(pool);}
    const retry=await request('/api/admin/importaciones/local/ensayar',{...body,copiaBase64},cookie);
    assert.equal(retry.status,200);assert.equal((await retry.json()).reaplicado,true);
    const ambiguous=structuredClone(body);
    const columns=Object.entries(ambiguous.hojas.PAGOS).filter(([address])=>address.endsWith('1'));
    const [header]=columns.find(([,cell])=>cell.v==='pasajero_tipo_doc');
    delete ambiguous.hojas.PAGOS[header.replace(/1$/,'2')];
    const rejected=await request('/api/admin/importaciones/local/ensayar',ambiguous,cookie);
    const rejectedBody=await rejected.json();assert.equal(rejectedBody.ok,false);
    assert.equal(rejectedBody.estado,'requiere_revision');assert.equal(rejectedBody.copiaBase64,undefined);
    assert.deepEqual(await counts(pool),before);
  } finally {
    if(server?.listening)await new Promise(resolve=>server.close(resolve));
    db.__test.setPool(null);await pool.close();
  }
});
