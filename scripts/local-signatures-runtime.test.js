require('./helpers/sin-secretos');
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process');
const {PDFDocument,PDFName}=require('pdf-lib');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-ficticio',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:randomUUID(),EAA_AGENTE1_PASSWORD:randomUUID(),EAA_AGENTE2_PASSWORD:randomUUID(),EAA_OPERACIONES_USERS:'agente2'});
const db=require('../lib/db'),bundle=require('./helpers/local-bundle'),email=require('../lib/email');
let pool,storage,server,otherServer,emptyServer,origin,otherOrigin,emptyOrigin,fixture,admin,operations,originalFetch,network=0;
const allowed=new Set();
const cookie=response=>response.headers.get('set-cookie')?.split(';')[0]||'';
async function request(base,route,body,session=admin) {return fetch(base+route,{method:body?'POST':'GET',headers:{Origin:base,...(session?{Cookie:session}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});}
const listen=async instance=>{await new Promise((resolve,reject)=>{instance.once('error',reject);instance.listen(0,'127.0.0.1',resolve);});const base='http://127.0.0.1:'+instance.address().port;allowed.add(base);return base;};
async function portal(passenger,base=origin) {
 const targets=await(await request(base,'/api/admin/portal/pasajeros/'+passenger)).json();
 const target=targets.destinatarios.find(item=>item.tipo==='responsable');
 const invited=await request(base,'/api/admin/portal/pasajeros/'+passenger+'/invitar',{tipo:'responsable',destinatarioId:target.id,canalVerificado:true});assert.equal(invited.status,201);
 const invite=await invited.json(),token=new URLSearchParams(invite.enlace.split('?')[1]).get('acceso');
 const response=await request(base,'/api/portal/acceso',{token},null);assert.equal(response.status,200);return cookie(response);
}
test.before(async()=>{
 pool=await require('./helpers/pglite-pool').crearPoolLocal();db.__test.setPool(pool);storage=bundle.createMemoryStorage();
 fixture=await require('./helpers/local-signatures-fixture').seedLocalSignatures(pool,storage);
 originalFetch=globalThis.fetch;globalThis.fetch=(input,options)=>{const url=new URL(typeof input==='string'?input:input.url);if(!allowed.has(url.origin)){network++;throw Error('Red externa prohibida en pruebas');}return originalFetch(input,options);};
 const create=require('../server').createAppServer;
 server=create({localBundleStorage:storage});origin=await listen(server);
 const second=bundle.createMemoryStorage();await second.forBucket('fichas').put(fixture.path,fixture.alternatePng,'image/png');
 otherServer=create({localBundleStorage:second});otherOrigin=await listen(otherServer);
 emptyServer=create();emptyOrigin=await listen(emptyServer);
 admin=cookie(await request(origin,'/api/admin/login',{username:'admin',password:process.env.EAA_ADMIN_PASSWORD},null));
 operations=cookie(await request(origin,'/api/admin/login',{username:'agente2',password:process.env.EAA_AGENTE2_PASSWORD},null));
});
test.after(async()=>{globalThis.fetch=originalFetch;await Promise.all([server,otherServer,emptyServer].map(instance=>new Promise(resolve=>instance?.close(resolve))));db.__test.setPool(null);await pool?.close();});

test('firma y PDF de admin conservan PNG; readers de dos servidores no se mezclan ni hacen fallback de red',async()=>{
 const route='/api/admin/fichas/'+fixture.first.ficha_id+'/firma';
 for(const [base,expected]of [[origin,fixture.png],[otherOrigin,fixture.alternatePng],[origin,fixture.png]]) {
  const response=await request(base,route);assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');assert.deepEqual(Buffer.from(await response.arrayBuffer()),expected);
 }
 assert.equal((await request(emptyOrigin,route)).status,502);
 assert.equal((await request(origin,route,null,null)).status,401);
 assert.equal((await request(origin,route,null,operations)).status,403);
 const pdfResponse=await request(origin,'/api/admin/fichas/'+fixture.first.ficha_id+'/pdf');assert.equal(pdfResponse.status,200);
 const bytes=Buffer.from(await pdfResponse.arrayBuffer()),pdf=await PDFDocument.load(bytes);
 assert.ok(pdf.context.enumerateIndirectObjects().some(([,object])=>object.dict?.get(PDFName.of('Subtype'))?.toString()==='/Image'&&object.dict.get(PDFName.of('Width'))?.asNumber()===1&&object.dict.get(PDFName.of('Height'))?.asNumber()===1),'El PDF debe contener la imagen de firma, además de la plantilla.');
 const [row]=await db.listFichasAdmin(fixture.first.ficha_id);
 const payload=email.armarCorreoFicha(row,bytes,{EAA_EMAIL_FROM:'ensayo@example.invalid'});
 assert.equal(payload.attachments[0].content,bytes.toString('base64'));assert.equal(email.correoConfigurado(),false);
 const resend=await request(origin,'/api/admin/fichas/'+fixture.first.ficha_id+'/reenviar-correo',{id:randomUUID()});assert.equal(resend.status,200);assert.equal((await resend.json()).email_estado,'sin_configurar');
 assert.equal(network,0);
});

test('portal entrega PDF solo a la familia vinculada y nunca expone ruta ni firma como objeto público',async()=>{
 const own=await portal(fixture.first.passenger_id),other=await portal(fixture.other.passenger_id);
 const route='/api/portal/pasajeros/'+fixture.first.passenger_id+'/ficha.pdf';
 const response=await request(origin,route,null,own);assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'application/pdf');assert.ok((await response.arrayBuffer()).byteLength>1000);
 assert.equal((await request(origin,route,null,other)).status,404);
 assert.equal((await request(origin,'/api/admin/fichas/'+fixture.first.ficha_id+'/firma',null,own)).status,401);
 const me=await(await request(origin,'/api/portal/me',null,own)).json();assert.doesNotMatch(JSON.stringify(me),/firmas\/|sha256|base64/);assert.equal(network,0);
});

test('paquete v2 y dev restaurado sirven la misma firma y PDF sin sembrar/migrar ni alterar fuente',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-firmas-runtime-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'firma.eaa-local.gz'),exported=await bundle.exportLocalBundle(pool,storage);fs.writeFileSync(file,exported.bytes,{mode:0o600});
 const signatureBefore=(await pool.query('select firma_storage_path from fichas_adhesion where id=$1',[fixture.first.ficha_id])).rows[0].firma_storage_path;
 const child=spawn(process.execPath,[path.join(__dirname,'dev-local.js'),'--libre','--restaurar-paquete',file],{env:{...process.env,PORT:'0'},stdio:['ignore','pipe','pipe']});t.after(()=>child.kill('SIGTERM'));
 let output='';const base=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('No inició restauración local')),30000);child.once('exit',()=>{clearTimeout(timer);reject(Error('Falló restauración local'));});child.stdout.on('data',chunk=>{output+=chunk;const match=output.match(/Local listo: (http:\/\/localhost:\d+)/);if(match){clearTimeout(timer);resolve(match[1]);}});});allowed.add(base);
 const signature=await request(base,'/api/admin/fichas/'+fixture.first.ficha_id+'/firma',null,null);assert.equal(signature.status,200);assert.deepEqual(Buffer.from(await signature.arrayBuffer()),fixture.png);
 const pdf=await request(base,'/api/admin/fichas/'+fixture.first.ficha_id+'/pdf',null,null);assert.equal(pdf.status,200);assert.ok((await pdf.arrayBuffer()).byteLength>1000);
 assert.deepEqual(fs.readFileSync(file),exported.bytes);assert.equal(signatureBefore,fixture.path);
 assert.equal((await pool.query('select firma_storage_path from fichas_adhesion where id=$1',[fixture.first.ficha_id])).rows[0].firma_storage_path,fixture.path);assert.equal(network,0);
});

test('metadato opt-in no cambia DTO, versión ni JSON del panel; bucket contradictorio o ausente bloquea firma y PDF antes de leer objetos',async()=>{
 const [normal]=await db.listFichasAdmin(fixture.first.ficha_id);
 const [internal]=await db.listFichasAdmin(fixture.first.ficha_id,{includeFirmaMetadata:true});
 const {firma_bucket,...expected}=internal;assert.equal(firma_bucket,'fichas');assert.deepEqual(normal,expected);assert.equal(Object.hasOwn(normal,'firma_bucket'),false);
 assert.equal(require('../lib/admin-write').version(normal),require('../lib/admin-write').version(expected));
 const response=await request(origin,'/api/google-sheets?sheet=FICHAS_ADHESION');assert.equal(response.status,200);const data=await response.json();
 assert.equal(data.rows.find(row=>row.id===fixture.first.ficha_id)._version,require('../lib/admin-write').version(normal));
 assert.equal(data.rows.some(row=>Object.hasOwn(row,'firma_bucket')),false);
 let reads=0;const reader=require('../lib/storage').createLocalSignatureReader({get:async()=>{reads++;return fixture.png;}});
 for(const options of [undefined,{}, {bucket:'firmas'},{bucket:null}])await assert.rejects(reader.bytesFirma(fixture.path,options),error=>error.statusCode===502);
 assert.equal(reads,0);assert.deepEqual(await reader.bytesFirma(fixture.path,{bucket:'fichas'}),fixture.png);assert.equal(reads,1);
 assert.deepEqual(await reader.bytesFirma(require('./helpers/ficha-ficticia')({}).firma),fixture.alternatePng);
 const objects=storage.entries(),route='/api/admin/fichas/'+fixture.first.ficha_id;
 try {
  await pool.query("update fichas_adhesion set firma_bucket='firmas' where id=$1",[fixture.first.ficha_id]);
  for(const suffix of ['/firma','/pdf']){const rejected=await request(origin,route+suffix);assert.equal(rejected.status,502);assert.equal(rejected.headers.get('content-type'),'application/json; charset=utf-8');assert.doesNotMatch(await rejected.text(),/firmas\/|sha256|base64/);}
  assert.equal((await pool.query('select firma_bucket from fichas_adhesion where id=$1',[fixture.first.ficha_id])).rows[0].firma_bucket,'firmas');
 }finally{await pool.query("update fichas_adhesion set firma_bucket='fichas' where id=$1",[fixture.first.ficha_id]);}
 const copy=await require('./helpers/pglite-pool').crearPoolLocal({copia:await pool.copiaLocal()});
 try {
  await copy.query('alter table fichas_adhesion drop column firma_bucket');db.__test.setPool(copy);
  for(const suffix of ['/firma','/pdf'])assert.equal((await request(origin,route+suffix)).status,502);
  assert.equal((await copy.query("select to_jsonb(f)->>'firma_bucket' as bucket from fichas_adhesion f where id=$1",[fixture.first.ficha_id])).rows[0].bucket,null);
 }finally{db.__test.setPool(pool);await copy.close();}
 assert.deepEqual(storage.entries(),objects);assert.equal(network,0);
});
