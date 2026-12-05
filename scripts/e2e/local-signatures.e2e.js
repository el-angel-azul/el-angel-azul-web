require('../helpers/sin-secretos');
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),fs=require('node:fs');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-ficticio',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:randomUUID()});
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright'),{PDFDocument}=require('pdf-lib');
const db=require('../../lib/db'),bundle=require('../helpers/local-bundle');
(async()=>{
 const pool=await require('../helpers/pglite-pool').crearPoolLocal();db.__test.setPool(pool);const storage=bundle.createMemoryStorage();
 const fixture=await require('../helpers/local-signatures-fixture').seedLocalSignatures(pool,storage);
 const server=require('../../server').createAppServer({localBundleStorage:storage});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;let browser;const blocked=[];
 try{
  browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
  const makeContext=async()=>{const context=await browser.newContext({viewport:{width:1440,height:1000}});await context.route('**/*',route=>{if(route.request().url().startsWith(origin+'/'))return route.continue();blocked.push(route.request().url());return route.abort();});return context;};
  const admin=await makeContext();assert.equal((await admin.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}})).status(),200);
  const page=await admin.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/admin/#/admin/atencion?vista=fichas&id='+fixture.first.ficha_id);
  const adminLink=page.getByRole('link',{name:'Abrir PDF firmado',exact:true});await adminLink.waitFor();
  const pending=page.waitForEvent('download');await adminLink.click();const download=await pending;
  const bytes=fs.readFileSync(await download.path());assert.ok((await PDFDocument.load(bytes)).getPageCount()>0);
  const signature=await admin.request.get(origin+'/api/admin/fichas/'+fixture.first.ficha_id+'/firma');assert.equal(signature.status(),200);assert.deepEqual(await signature.body(),fixture.png);
  console.log('ok | Administrador abre la ficha y descarga PDF con firma PNG externa de memoria');
  const family=await makeContext(),other=await makeContext();
  const invite=async(passenger,context)=>{const targets=await(await admin.request.get(origin+'/api/admin/portal/pasajeros/'+passenger)).json();const target=targets.destinatarios.find(item=>item.tipo==='responsable');const result=await(await admin.request.post(origin+'/api/admin/portal/pasajeros/'+passenger+'/invitar',{headers:{Origin:origin},data:{tipo:'responsable',destinatarioId:target.id,canalVerificado:true}})).json();const client=await context.newPage();client.on('pageerror',error=>errors.push(error.message));await client.goto(origin+result.enlace);await client.locator('[data-portal-passenger]').first().waitFor();return client;};
  const client=await invite(fixture.first.passenger_id,family);await invite(fixture.other.passenger_id,other);
  await client.locator('[data-portal-passenger]').selectOption(fixture.first.passenger_id);
  const card=client.locator('[data-portal-details]');
  await card.getByRole('link',{name:'Descargar ficha de adhesión en PDF',exact:true}).waitFor();
  const familyDownload=client.waitForEvent('download');await card.getByRole('link',{name:'Descargar ficha de adhesión en PDF',exact:true}).click();
  const familyPDF=fs.readFileSync(await(await familyDownload).path());assert.ok((await PDFDocument.load(familyPDF)).getPageCount()>0);
  assert.equal((await other.request.get(origin+'/api/portal/pasajeros/'+fixture.first.passenger_id+'/ficha.pdf')).status(),404);
  assert.equal((await family.request.get(origin+'/api/admin/fichas/'+fixture.first.ficha_id+'/firma')).status(),401);
  for(const width of [1440,390]){await client.setViewportSize({width,height:1000});assert.equal(await client.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);}
  assert.deepEqual(errors,[]);assert.equal(blocked.some(url=>/\/storage\/v1\/|\/firmas\/|api\.resend\.com/.test(url)),false);
  console.log('ok | Familia descarga su ficha firmada; otra familia no accede, sin objetos públicos ni red externa');
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));db.__test.setPool(null);await pool.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
