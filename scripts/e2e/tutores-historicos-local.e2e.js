require('../helpers/sin-secretos');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-ficticio',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:randomUUID()});
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const db=require('../../lib/db'),bundle=require('../helpers/local-bundle');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-tutores-panel-'));
 const pool=await require('../helpers/pglite-pool').crearPoolLocal();db.__test.setPool(pool);
 let browser,server;
 try{
  const {source,passengerId}=await require('../helpers/historical-tutors-fixture').seedHistoricalTutorTarget(pool);
  server=require('../../server').createAppServer({localBundleStorage:bundle.createMemoryStorage()});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
  const context=await browser.newContext({viewport:{width:1440,height:1100}});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  assert.equal((await context.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}})).status(),200);
  const state=async p=>(await p.query(`select (select count(*)::int from fichas_tutor) as fichas,
    (select count(*)::int from responsables) as responsables,(select count(*)::int from pasajero_responsables) as vinculos,
    (select count(*)::int from portal_identidades) as identidades,(select count(*)::int from portal_invitaciones) as invitaciones,
    (select count(*)::int from portal_sesiones) as sesiones`)).rows[0];
  const before=await state(pool),raw=JSON.stringify(source),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/admin/#/admin/configuracion?vista=importaciones');
  await page.getByLabel('Tipo de importación',{exact:true}).selectOption('tutores');
  await page.getByLabel('Identificador de lote').fill('tutores-chrome-ficticios');
  const file=page.locator('input[name=planilla]'),submit=page.getByRole('button',{name:'Ensayar en una copia',exact:true});
  const set=s=>file.setInputFiles({name:'solicitudes.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(s))});
  await set(source);await submit.click();const success=page.locator('[data-import-success]');
  await success.getByRole('button',{name:'Descargar copia del ensayo',exact:true}).waitFor();
  assert.match(await success.innerText(),/Solicitudes pendientes/);assert.match(await success.innerText(),/no verifica identidad ni concede acceso/i);
  const save=async(root,label,name)=>{const pending=page.waitForEvent('download');await root.getByRole('button',{name:label,exact:true}).click();const download=await pending,target=path.join(dir,name);await download.saveAs(target);return fs.readFileSync(target);};
  const artifact=await save(success,'Descargar copia del ensayo','tutores.eaa-local.gz');
  const restored=await bundle.restoreLocalBundle(artifact);
  try{
   const after=await state(restored.pool);assert.equal(after.fichas,before.fichas+1);
   for(const key of ['responsables','vinculos','identidades','invitaciones','sesiones'])assert.equal(after[key],before[key]);
   const f=(await restored.pool.query('select pasajero_id,estado_revision,vinculo_verificado_por,vinculo_verificado_at from fichas_tutor')).rows[0];
   assert.equal(f.pasajero_id,passengerId);assert.equal(f.estado_revision,'pendiente');assert.equal(f.vinculo_verificado_por,null);assert.equal(f.vinculo_verificado_at,null);
  }finally{await restored.pool.close();}
  const report=JSON.parse((await save(success,'Descargar diagnóstico JSON','resumen.json')).toString('utf8'));
  assert.equal(report.pendientes,1);assert.equal(report.identidades_verificadas,0);assert.equal(report.vinculos_creados,0);assert.equal(report.accesos_creados,0);
  const backup=path.join(dir,'tutores.eaa-local.gz');await page.getByLabel('Copia PGlite opcional').setInputFiles(backup);
  await submit.click();await success.getByText('El mismo lote ya estaba aplicado. Se confirmó la conciliación de esa copia.',{exact:true}).waitFor();
  const last=await save(success,'Descargar copia del ensayo','replay.eaa-local.gz');
  const invalid=structuredClone(source);invalid.solicitudes[0].tutor.aceptaCondiciones=false;await set(invalid);await submit.click();
  const results=page.locator('[data-import-results]');await results.getByRole('heading',{name:'Diagnóstico del intento',exact:true}).waitFor();
  const failure=JSON.parse((await save(results,'Descargar diagnóstico del intento','error.json')).toString('utf8'));
  assert.equal(failure.observaciones[0].hoja,'TUTORES');assert.equal(failure.observaciones[0].fila,1);assert.equal(failure.observaciones[0].celda,'tutor.aceptaCondiciones');assert.equal(failure.paqueteBase64,undefined);
  assert.doesNotMatch(JSON.stringify([report,failure]),/00990070|12345678|familia@example|María|Referencia privada/);
  assert.deepEqual(await save(success,'Descargar copia del ensayo','conservada.eaa-local.gz'),last);
  assert.deepEqual(await state(pool),before);assert.equal(JSON.stringify(source),raw);assert.deepEqual(fs.readFileSync(backup),artifact);
  for(const width of [1440,390]){await page.setViewportSize({width,height:1100});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await page.locator('[data-import-form]').screenshot({path:require('node:os').tmpdir()+'/eaa-etapa16-tutores-'+width+'.png'});}
  assert.deepEqual(errors,[]);
  console.log('ok | Ensayo de tutor desde el menú descarga copia pendiente sin vínculos/acceso, coteja replay y conserva la última copia ante error; escritorio y móvil');
 }finally{await browser?.close();if(server?.listening)await new Promise(resolve=>server.close(resolve));db.__test.setPool(null);await pool.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1});
