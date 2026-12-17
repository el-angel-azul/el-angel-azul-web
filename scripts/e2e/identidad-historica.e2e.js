require('../helpers/sin-secretos');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-ficticio',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:randomUUID()});
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'/Users/agustinobregon/.npm/_npx/31e32ef8478fbf80/node_modules/playwright');
const xlsx=require(process.env.EAA_XLSX_PATH||'/private/tmp/eaa-e2e-deps/node_modules/xlsx');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const db=require('../../lib/db');
const types=['DNI','Pasaporte','LC','LE'];
async function source(pool){
 const f=await require('../helpers/local-import-fixture').seedLocalImportTarget(pool);
 const {rows:[p]}=await pool.query('select plan_pago_id from pasajeros where id=$1',[f.passengerId]);
 const tables=structuredClone(f.tables);
 tables.PASAJEROS[0].push('pasajero_nombre','pasajero_apellido','pasajero_estado','plan_id','pasajero_numeracion','pasajero_nacimiento');
 for(const name of ['CUOTAS','PAGOS'])tables[name][0].push('pasajero_tipo_doc');
 const originals=structuredClone(tables);
 for(const name of ['PASAJEROS','CUOTAS','PAGOS']){
  tables[name]=[tables[name][0]];
  for(const type of types)for(const input of originals[name].slice(1)){
   const row=[...input];row[1]='00990071';
   if(name==='PASAJEROS'){row[2]=type;row.push('Persona ficticia '+type,'Ensayo reservado','activo',p.plan_pago_id,'sin_numeracion','29/02/2012');}
   else row.push(type);
   tables[name].push(row);
  }
 }
 return tables;
}
function workbook(tables){
 const book=xlsx.utils.book_new();
 for(const [name,rows]of Object.entries(tables))xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet(rows),name);
 book.Workbook={WBProps:{date1904:true}};
 const birthColumn=tables.PASAJEROS[0].indexOf('pasajero_nacimiento');
 for(let r=1;r<tables.PASAJEROS.length;r++)book.Sheets.PASAJEROS[xlsx.utils.encode_cell({r,c:birthColumn})]={t:'n',v:(Date.UTC(2012,1,29)-Date.UTC(1904,0,1))/86400000,z:'dd/mm/yyyy'};
 for(const name of ['PASAJEROS','CUOTAS','PAGOS'])for(let r=1;r<tables[name].length;r++)book.Sheets[name][xlsx.utils.encode_cell({r,c:1})]={t:'n',v:990071,z:'00000000'};
 return book;
}
function csvFiles(directory,tables){
 fs.mkdirSync(directory);
 return Object.entries(tables).map(([name,rows])=>{
  const file=path.join(directory,name+'.csv'),separator=name==='PAGOS'?',':';';
  fs.writeFileSync(file,'\uFEFF'+rows.map(row=>row.map(value=>'"'+String(value??'').replaceAll('"','""')+'"').join(separator)).join('\r\n'));
  return file;
 });
}
async function state(pool){return (await pool.query(`select jsonb_build_object(
 'personas',(select jsonb_agg(to_jsonb(p) order by id) from personas p),
 'pasajeros',(select jsonb_agg(to_jsonb(p) order by id) from pasajeros p),
 'cuentas',(select jsonb_agg(to_jsonb(p) order by id) from cuentas_pasajeros p),
 'pagos',(select jsonb_agg(to_jsonb(p) order by id) from pagos_manuales p),
 'eventos',(select jsonb_agg(to_jsonb(p) order by id) from eventos_administrativos p)) as value`)).rows[0].value;}
async function verify(bytes){
 const clone=await crearPoolLocal({copia:new Blob([bytes])});
 try{
  const {rows}=await clone.query(`select pe.tipo_documento,pe.numero_documento,pe.nacimiento::text,p.id from personas pe
    join pasajeros p on p.persona_id=pe.id where pe.numero_documento='00990071' order by pe.tipo_documento`);
  assert.equal(rows.length,4);assert.deepEqual(new Set(rows.map(p=>p.tipo_documento)),new Set(types));
  assert.ok(rows.every(p=>p.numero_documento==='00990071'&&p.nacimiento==='2012-02-29'));
  for(const p of rows){const summary=await require('../../lib/student-accounts').summaryWithClient(clone,p.id,'2027-06-03');
   assert.equal(summary.saldo_centavos,'0');assert.equal(summary.pagado_centavos,'10001');}
  assert.equal((await clone.query('select count(*)::int as n from clientes_estudiantiles')).rows[0].n,0);
  assert.equal((await clone.query('select count(*)::int as n from contratos_individuales')).rows[0].n,0);
 }finally{await clone.close();}
}
(async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-identidad-chrome-'));
 const pool=await crearPoolLocal();let browser,server;
 db.__test.setPool(pool);
 try{
  const tables=await source(pool),book=workbook(tables),sources={};
  for(const format of ['xlsx','xls']){const file=path.join(directory,'identidades.'+format);fs.writeFileSync(file,Buffer.from(xlsx.write(book,{type:'buffer',bookType:format})));sources[format]=[file];}
  // JSON multilínea recorre el parser CSV real además de las identidades y fechas civiles.
  const allocation=tables.PAGOS[0].indexOf('pago_imputaciones');
  for(const row of tables.PAGOS.slice(1))if(row[allocation])row[allocation]=JSON.stringify(JSON.parse(row[allocation]),null,2);
  sources.csv=csvFiles(path.join(directory,'csv'),tables);
  const originalFiles=new Map(Object.values(sources).flat().map(file=>[file,fs.readFileSync(file)]));
  let baseline;
  server=require('../../server').createAppServer();
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:'chrome'});
  const context=await browser.newContext({viewport:{width:1440,height:1050},timezoneId:'Asia/Tokyo'});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const libraryPath=process.env.E2E_XLSX_PATH||'/private/tmp/eaa-e2e-deps/node_modules/xlsx/dist/xlsx.full.min.js';
  const integrity=fs.readFileSync(path.join(__dirname,'../../admin/index.html'),'utf8').match(/xlsx\.full\.min\.js" integrity="sha384-([^"]+)"/)[1];
  assert.equal(createHash('sha384').update(fs.readFileSync(libraryPath)).digest('base64'),integrity);
  // Interceptor persistente: cada navegación puede volver a solicitar la biblioteca.
  await context.route('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',route=>route.fulfill({path:libraryPath,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'}}));
  assert.equal((await context.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}})).status(),200);
  const page=await context.newPage(),errors=[];page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/admin/#/admin/configuracion');await page.waitForLoadState('networkidle');
  const sidebar=page.locator('.admin-business-sidebar');
  await sidebar.locator('[data-admin-category=configuracion] a').click();
  await page.getByRole('navigation',{name:'Secciones de Configuración',exact:true}).getByRole('link',{name:'Importaciones',exact:true}).click();
  await page.getByRole('heading',{name:'Ensayo local',exact:true}).waitFor();
  baseline=await state(pool);
  await page.getByLabel('Crear pasajeros faltantes solo en la copia del ensayo').check();
  let previousCopy;
  const download=async(name)=>{const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Descargar copia del ensayo',exact:true}).click();const file=path.join(directory,name);await(await pending).saveAs(file);return fs.readFileSync(file);};
  for(const [format,files]of Object.entries(sources)){
   const lote='identidad-browser-'+format;
   await page.getByLabel('Identificador de lote').fill(lote);
   await page.getByLabel('Planilla histórica').setInputFiles(files);
   const response=page.waitForResponse(r=>r.url()===origin+'/api/admin/importaciones/local/ensayar'&&r.request().method()==='POST');
   await page.getByRole('button',{name:'Ensayar en una copia',exact:true}).click();
   const reply=await response,data=await reply.json();
   const {copiaBase64,...diagnostic}=data;
   assert.equal(reply.status(),200);assert.equal(data.ok,true,JSON.stringify(diagnostic));
   assert.equal(data.personas_creadas,4);assert.equal(data.vinculos_creados,4);
   assert.doesNotMatch(JSON.stringify(diagnostic),/00990071|Persona ficticia|Ensayo reservado/);
   await page.locator('[data-import-success]').getByText('Lote '+lote,{exact:true}).waitFor();
   previousCopy=await download(format+'.tar.gz');
   assert.deepEqual(previousCopy,Buffer.from(copiaBase64,'base64'));await verify(previousCopy);
   assert.deepEqual(await state(pool),baseline);
   console.log('ok | Chrome '+format+': menú → alta opt-in → API real → descarga → cuatro tipos separados, DOB exacto y ceros; base abierta intacta');
  }
  const invalid=structuredClone(tables),typeColumn=invalid.PAGOS[0].indexOf('pasajero_tipo_doc');invalid.PAGOS[1][typeColumn]='';
  const badFiles=csvFiles(path.join(directory,'ambiguo'),invalid),badBytes=badFiles.map(file=>fs.readFileSync(file));
  await page.getByLabel('Planilla histórica').setInputFiles(badFiles);await page.getByLabel('Identificador de lote').fill('identidad-ambigua');
  const rejection=page.waitForResponse(r=>r.url()===origin+'/api/admin/importaciones/local/ensayar'&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Ensayar en una copia',exact:true}).click();const rejected=await(await rejection).json();
  assert.equal(rejected.ok,false);assert.equal(rejected.estado,'requiere_revision');assert.equal(rejected.copiaBase64,undefined);
  await page.locator('[data-import-results]').getByText('Lote identidad-ambigua',{exact:true}).waitFor();
  assert.match(await page.locator('[data-import-results]').innerText(),/varios tipos/);
  await page.locator('[data-import-success]').getByText('Lote identidad-browser-csv',{exact:true}).waitFor();
  assert.deepEqual(await download('ultima-copia-conservada.tar.gz'),previousCopy);
  assert.deepEqual(await state(pool),baseline);
  for(const [file,bytes]of originalFiles)assert.deepEqual(fs.readFileSync(file),bytes);
  badFiles.forEach((file,i)=>assert.deepEqual(fs.readFileSync(file),badBytes[i]));
  assert.deepEqual(errors,[]);
  console.log('ok | Chrome rechaza pago sin tipo ambiguo, conserva la descarga anterior, las fuentes y toda la base abierta');
 }finally{
  await browser?.close();if(server?.listening)await new Promise(resolve=>server.close(resolve));
  db.__test.setPool(null);await pool.close();fs.rmSync(directory,{recursive:true,force:true});
 }
})().catch(error=>{console.error(error.stack||error.message);process.exitCode=1;});
