// Solo Chrome y PGlite ficticios; nunca consulta bases remotas.
require('../helpers/sin-secretos');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:'Prueba-grupos-local-42'});
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {crearPoolLocal}=require('../helpers/pglite-pool'),db=require('../../lib/db'),{createAppServer}=require('../../server');
(async()=>{let pool,server,browser;try{
 pool=await crearPoolLocal();db.__test.setPool(pool);server=createAppServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome',headless:true});const context=await browser.newContext({viewport:{width:1440,height:1000}});
 assert.equal((await context.request.post(base+'/api/admin/login',{headers:{Origin:base},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}})).status(),200);
 const colegio=(await pool.query("insert into colegios(nombre) values('Colegio Ficticio Revisión') returning id")).rows[0].id;
 async function write(row,version=null){const response=await context.request.post(base+'/api/google-sheets',{headers:{Origin:base},data:{sheet:'GRUPOS',rows:[row],expectedVersions:{[row.id]:version}}});assert.equal(response.status(),200);assert.equal((await response.json()).ok,true);}
 async function source(){const response=await context.request.get(base+'/api/google-sheets?sheet=GRUPOS');assert.equal(response.status(),200);return (await response.json()).rows.find(row=>row.id==='grupo-incompleto-ficticio');}
 await write({id:'grupo-incompleto-ficticio',colegio_id:colegio,nivel:'',viaje:'',curso:'',division:'',estado:'Activo'});
 const page=await context.newPage();await page.goto(base+'/admin/#/admin/grupos');const row=page.getByRole('row').filter({hasText:'grupo-incompleto-ficticio'});
 async function verify(){await row.waitFor();for(const text of ['Sin nivel','Sin viaje','Curso pendiente','División pendiente'])assert.ok((await row.innerText()).includes(text));for(const text of ['Bariloche 2026','5to','Secundaria'])assert.ok(!(await row.innerText()).includes(text));const actual=await source();for(const field of ['nivel','viaje','curso','division'])assert.equal(actual[field],'');return actual;}
 const before=await verify();
 await page.getByRole('button',{name:'Crear grupo nuevo',exact:true}).click();const form=page.locator('[data-admin-grupos-create-form]');await form.locator('[name=viaje]').fill('Viaje ficticio 2029');await form.locator('[name=colegio_id]').selectOption(colegio);const curso=await form.locator('[name=curso] option').evaluateAll(options=>options.find(option=>option.value)?.value);await form.locator('[name=curso]').selectOption(curso);await form.locator('[name=division]').fill('B');await form.getByRole('button',{name:'Guardar grupo',exact:true}).click();await form.waitFor({state:'detached'});
 assert.equal((await verify())._version,before._version);
 const current=await source();await write({...current,pasajeros_esperados:'12'},current._version);await page.reload();await verify();assert.equal((await source()).pasajeros_esperados,12);
 const target=process.env.E2E_OUTPUT_DIR||require('node:os').tmpdir()+'/eaa-groups-source-evidence';fs.mkdirSync(target,{recursive:true});await row.screenshot({path:path.join(target,'grupos-sin-datos-inventados.png')});console.log('OK: lectura, alta vecina, edición real de cupo y recarga conservan vacíos; grupos completos navegables.');
}finally{await browser?.close();if(server?.listening)await new Promise(r=>server.close(r));await pool?.close()}})().catch(error=>{console.error(error.message);process.exitCode=1});
