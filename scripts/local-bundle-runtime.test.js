require('./helpers/sin-secretos');
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {PDFDocument}=require('pdf-lib');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
 EAA_ADMIN_PASSWORD:randomUUID(),EAA_AGENTE1_PASSWORD:randomUUID()});
const db=require('../lib/db'),documents=require('../lib/documents');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const bundle=require('./helpers/local-bundle');
let pool,storage,server,origin,admin,agent,fixture,documentId,pdfBytes;
const request=(path,body,cookie=admin)=>fetch(origin+path,{method:body===undefined?'GET':'POST',
 headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),'Content-Type':'application/json'},
 ...(body===undefined?{}:{body:JSON.stringify(body)})});
const counts=async p=>(await p.query(`select (select count(*)::int from colegios) as colegios,
 (select count(*)::int from pasajeros) as pasajeros,(select count(*)::int from cuentas_pasajeros) as cuentas`)).rows[0];
test.before(async()=>{
 pool=await crearPoolLocal();db.__test.setPool(pool);storage=bundle.createMemoryStorage();
 documents.__test.setStorage(storage.forBucket('documentos'));
 fixture=await require('./helpers/local-import-fixture').seedLocalImportTarget(pool);
 const {rows:[p]}=await pool.query('select contrato_id from pasajeros where id=$1',[fixture.passengerId]);
 const pdf=await PDFDocument.create();pdf.addPage().drawText('PDF ficticio de restauracion local');pdfBytes=Buffer.from(await pdf.save());
 const upload=await documents.upload('contratos',p.contrato_id,{id:randomUUID(),nombre:'Archivo ficticio.pdf',mime:'application/pdf',tipo:'contrato_firmado',contenidoBase64:pdfBytes.toString('base64')},'admin');
 documentId=upload.documento.id;
 await documents.review(documentId,{version:upload.documento._version,estado:'aprobado',visibleFamilia:false,observaciones:''},'admin');
 server=require('../server').createAppServer({localBundleStorage:storage});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 origin='http://127.0.0.1:'+server.address().port;
 for(const username of ['admin','agente1']) {
  const response=await request('/api/admin/login',{username,password:process.env[username==='admin'?'EAA_ADMIN_PASSWORD':'EAA_AGENTE1_PASSWORD']},null);
  assert.equal(response.status,200);const cookie=response.headers.get('set-cookie').split(';')[0];
  if(username==='admin')admin=cookie;else agent=cookie;
 }
});
test.after(async()=>{if(server?.listening)await new Promise(resolve=>server.close(resolve));db.__test.setPool(null);await pool?.close();});

test('exportar exige Administración y pool local con storage registrado; descarga privada conserva PDF y base',async()=>{
 const endpoint='/api/admin/importaciones/local/copia';
 assert.equal((await request(endpoint,undefined,null)).status,401);
 assert.equal((await request(endpoint,undefined,agent)).status,403);
 const config=await(await request('/api/admin/importaciones/local')).json();assert.equal(config.paqueteCompleto,true);
 const response=await request(endpoint);assert.equal(response.status,200);
 assert.equal(response.headers.get('cache-control'),'no-store, private');assert.equal(response.headers.get('content-type'),'application/gzip');
 const bytes=Buffer.from(await response.arrayBuffer()),before=await counts(pool);
 const restored=await bundle.restoreLocalBundle(bytes);
 try {
  assert.deepEqual(await counts(restored.pool),before);
  const {rows:[doc]}=await restored.pool.query('select storage_path from documentos where id=$1',[documentId]);
  assert.deepEqual(await restored.storage.forBucket('documentos').get(doc.storage_path),pdfBytes);
 } finally {await restored.pool.close();}
 const originalPool=pool;
 db.__test.setPool({query:pool.query,connect:pool.connect});
 try {assert.equal((await request(endpoint)).status,409);}finally{db.__test.setPool(originalPool);}
});

test('ensayo desde paquete preserva documentos y base abierta; replay no duplica y base sin objetos rechaza',async()=>{
 const before=await counts(pool),objects=storage.entries();
 const exported=await request('/api/admin/importaciones/local/copia');const bytes=Buffer.from(await exported.arrayBuffer());
 const input={lote:'bundle-http-ficticio',hojas:fixture.hojas,paqueteBase64:bytes.toString('base64')};
 const response=await request('/api/admin/importaciones/local/ensayar',input);assert.equal(response.status,200);
 const result=await response.json();assert.equal(result.ok,true);assert.equal(result.cuentas,1);assert.equal(result.copiaBase64,undefined);
  const detected=await request('/api/admin/importaciones/local/ensayar',{lote:'bundle-detectado',hojas:fixture.hojas,copiaBase64:bytes.toString('base64')});
  const detectedResult=await detected.json();assert.equal(detected.status,200);assert.equal(detectedResult.ok,true);assert.equal(typeof detectedResult.paqueteBase64,'string');
 const {paqueteBase64,...diagnostic}=result;assert.doesNotMatch(JSON.stringify(diagnostic),/Archivo ficticio|privados|PDF ficticio/);
 const restored=await bundle.restoreLocalBundle(Buffer.from(paqueteBase64,'base64'));
 try {
  const summary=await require('../lib/student-accounts').summaryWithClient(restored.pool,fixture.passengerId,'2027-06-03');
  assert.equal(summary.saldo_centavos,'0');assert.equal(restored.storage.entries().length,1);
  assert.deepEqual(restored.storage.entries()[0].bytes,pdfBytes);
 } finally {await restored.pool.close();}
 const retry=await request('/api/admin/importaciones/local/ensayar',{...input,paqueteBase64});
 assert.equal((await retry.json()).reaplicado,true);
 assert.deepEqual(await counts(pool),before);assert.deepEqual(storage.entries(),objects);
 const ambiguous=await request('/api/admin/importaciones/local/ensayar',{...input,copiaBase64:bytes.toString('base64')});assert.equal(ambiguous.status,400);
 const dbOnly=Buffer.from(await(await pool.copiaLocal()).arrayBuffer());
 const missing=await request('/api/admin/importaciones/local/ensayar',{lote:'base-sin-objetos',hojas:fixture.hojas,copiaBase64:dbOnly.toString('base64')});
 assert.equal((await missing.json()).ok,false);assert.deepEqual(await counts(pool),before);
});

test('dev restaura el paquete sin sembrar ni migrar y vuelve a descargar el PDF',async t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process');
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-bundle-runtime-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const file=path.join(directory,'copia.eaa-local.gz');const exported=await bundle.exportLocalBundle(pool,storage);
 fs.writeFileSync(file,exported.bytes,{mode:0o600});const original=fs.readFileSync(file);
 const child=spawn(process.execPath,[path.join(__dirname,'dev-local.js'),'--libre','--restaurar-paquete',file],{env:{...process.env,PORT:'0'},stdio:['ignore','pipe','pipe']});
 t.after(()=>child.kill('SIGTERM'));
 let output='';const url=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('El servidor restaurado no inició.')),30000);
  child.once('exit',()=>{clearTimeout(timer);reject(new Error('El servidor restaurado terminó antes de iniciar.'));});
  child.stdout.on('data',chunk=>{output+=chunk;const found=output.match(/Local listo: (http:\/\/localhost:\d+)/);if(found){clearTimeout(timer);resolve(found[1]);}});
 });
 const detail=await fetch(url+'/api/admin/atencion/pasajeros/'+fixture.passengerId);assert.equal(detail.status,200);
 const pdf=await fetch(url+'/api/admin/documentos/'+documentId+'/archivo');assert.equal(pdf.status,200);
 assert.deepEqual(Buffer.from(await pdf.arrayBuffer()),pdfBytes);
 const config=await(await fetch(url+'/api/admin/importaciones/local')).json();assert.equal(config.paqueteCompleto,true);
 const again=await fetch(url+'/api/admin/importaciones/local/copia');const restored=await bundle.restoreLocalBundle(Buffer.from(await again.arrayBuffer()));
 try {assert.deepEqual(await counts(restored.pool),await counts(pool));}finally{await restored.pool.close();}
 assert.deepEqual(fs.readFileSync(file),original);
});

test('dev rechaza paquetes antiguos y combinaciones de restauración ambiguas sin sembrar ni modificar el archivo',async t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-bundle-incompatible-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const old=await crearPoolLocal({hasta:0});let bytes;
 try {bytes=(await bundle.exportLocalBundle(old,bundle.createMemoryStorage())).bytes;}finally{await old.close();}
 const file=path.join(directory,'esquema-antiguo.eaa-local.gz');fs.writeFileSync(file,bytes,{mode:0o600});
 const dev=path.join(__dirname,'dev-local.js');
 for(const args of [['--libre','--restaurar-paquete',file],['--libre','--nucleo','--restaurar-paquete',file],
  ['--libre','--restaurar-paquete='+file],['--restaurar-paquete']]) {
  const run=spawnSync(process.execPath,[dev,...args],{encoding:'utf8',timeout:30000,env:{...process.env,PORT:'0'}});
  assert.equal(run.status,1);assert.doesNotMatch(run.stdout,/Local listo|Datos de prueba/);
  assert.equal(run.stderr.includes(directory),false);
  assert.deepEqual(fs.readFileSync(file),bytes);
 }
});
