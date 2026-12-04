require('../helpers/sin-secretos');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
 EAA_ADMIN_PASSWORD:'Prueba-notas-admin-42',EAA_AGENTE1_PASSWORD:'Prueba-notas-atencion-42',EAA_ATENCION_USERS:'agente1'});
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const db=require('../../lib/db');const {createAppServer}=require('../../server');
(async()=>{
 const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'?await require('../helpers/postgres-local').crearPostgresLocal():await require('../helpers/pglite-pool').crearPoolLocal();
 db.__test.setPool(pool);const server=createAppServer();let browser;
 try {
  await require('../helpers/demo-estudiantil').seedStudentDemo(pool);
  const {rows:[passenger]}=await pool.query("select p.id from pasajeros p join personas per on per.id=p.persona_id where per.nombre='Bruno'");
  const id=passenger.id;
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:950}});
  await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
  const login=async user=>assert.equal((await context.request.post(base+'/api/admin/login',{headers:{Origin:base},data:{username:user,password:process.env['EAA_'+user.toUpperCase()+'_PASSWORD']}})).status(),200);
  await login('agente1');const page=await context.newPage();page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const url=base+'/admin/#/admin/atencion?vista=pasajeros&id='+id+'&seccion=seguimiento';
  const endpoint=base+'/api/admin/atencion/pasajeros/'+id+'/notas';
  const key='eaa-attention-note:agente1:pasajeros:'+id;
  const text='PRUEBA ficticia: conversación presencial sobre el próximo pago.';
  const date=require('../../lib/student-delinquency').todayInCordoba();
  const notes=page.locator('[data-at-notes]');
  const form=notes.locator('form');
  const fill=async(value=text,reminder=date)=>{await form.locator('[name=texto]').fill(value);await form.locator('[name=recordarEl]').fill(reminder);};
  const stored=()=>page.evaluate(key=>sessionStorage.getItem(key),key);
  const assertSingle=async operation=>{
    assert.equal((await pool.query('select count(*)::int as n from atencion_seguimientos where id=$1',[operation])).rows[0].n,1);
    assert.equal((await pool.query('select count(*)::int as n from atencion_recordatorios where nota_id=$1',[operation])).rows[0].n,1);
    assert.equal((await pool.query("select count(*)::int as n from eventos_administrativos where entidad_id=$1 and accion='anotar'",[operation])).rows[0].n,1);
  };
  async function loseResponse() {
    let operation;
    await page.route(endpoint,async route=>{
      if(route.request().method()!=='POST')return route.continue();
      operation=route.request().postDataJSON().id;
      const response=await route.fetch();assert.equal(response.status(),201);await route.abort();
    },{times:1});
    await form.getByRole('button',{name:'Guardar nota',exact:true}).click();
    await notes.getByText('No se pudo confirmar el guardado. Reintentá para recuperar la misma nota.',{exact:true}).waitFor();
    return operation;
  }
  await page.goto(url);await fill();const operation=await loseResponse();
  assert.equal(await stored(),operation);await assertSingle(operation);
  const values=await page.evaluate(()=>Object.entries(sessionStorage).filter(([key])=>key.startsWith('eaa-attention-note:')));
  assert.deepEqual(values,[[key,operation]],'El storage contiene solo el nonce opaco, sin texto, fecha ni datos de familia');
  await page.goto(base+'/admin/#/admin/atencion?vista=inicio');await page.getByRole('heading',{name:'Solicitudes',exact:true}).waitFor();
  await page.goto(url);await notes.getByText(/Hay un guardado sin confirmar/).waitFor();
  await page.reload();await form.getByRole('button',{name:'Reintentar guardado',exact:true}).waitFor();
  await fill();let retryId;
  const retry=page.waitForRequest(request=>request.url()===endpoint&&request.method()==='POST');
  await form.getByRole('button',{name:'Reintentar guardado',exact:true}).click();retryId=(await retry).postDataJSON().id;
  assert.equal(retryId,operation);
  await notes.getByText('Se recuperó la nota ya guardada. No se duplicó el recordatorio.',{exact:true}).waitFor();
  assert.equal(await stored(),null);await assertSingle(operation);
  assert.equal(await notes.locator('[data-note-id="'+operation+'"]').count(),1);
  console.log('ok | Respuesta perdida, cambio de sector y recarga reutilizan UUID; una nota, recordatorio y auditoría');

  const original='PRUEBA ficticia: nota original pendiente de confirmación.';
  await fill(original);const changedOperation=await loseResponse();
  await page.reload();await form.getByRole('button',{name:'Reintentar guardado',exact:true}).waitFor();
  const changed='PRUEBA ficticia: contenido distinto con nueva intención.';
  await fill(changed);await form.getByRole('button',{name:'Reintentar guardado',exact:true}).click();
  await notes.getByText(/Ese identificador ya corresponde a otra nota.*prepará otra nota explícitamente/).waitFor();
  assert.equal(await stored(),changedOperation);await assertSingle(changedOperation);
  assert.equal(await form.locator('[name=texto]').inputValue(),changed);
  assert.equal(await form.getByRole('button',{name:'Reintentar guardado',exact:true}).isDisabled(),true);
  const discard=form.getByRole('button',{name:'Preparar otra nota',exact:true});
  page.once('dialog',dialog=>dialog.dismiss());await discard.click();assert.equal(await stored(),changedOperation);
  page.once('dialog',dialog=>dialog.accept());await discard.click();assert.equal(await stored(),null);
  assert.equal((await pool.query('select count(*)::int as n from atencion_seguimientos where texto=$1',[changed])).rows[0].n,0,'Preparar no debe guardar');
  await form.getByRole('button',{name:'Guardar nota',exact:true}).click();await notes.getByText('Nota guardada. El historial quedó actualizado.',{exact:true}).waitFor();
  assert.equal((await pool.query('select count(*)::int as n from atencion_seguimientos where texto=$1',[changed])).rows[0].n,1);
  await assertSingle(changedOperation);
  console.log('ok | Contenido distinto devuelve409, conserva borrador y exige descartar explícitamente antes de otro guardado');

  await fill('PRUEBA ficticia: intento del primer actor.');const actorOperation=await loseResponse();
  await login('admin');await page.goto(url);await page.reload();await form.getByRole('button',{name:'Guardar nota',exact:true}).waitFor();
  assert.equal(await stored(),null,'Ingresar con otro actor limpia el intento del anterior');
  const denied=await context.request.post(endpoint,{headers:{Origin:base},data:{id:actorOperation,texto:'PRUEBA ficticia: intento del primer actor.',recordarEl:date}});
  assert.equal(denied.status(),409);await assertSingle(actorOperation);
  await fill('PRUEBA ficticia: intento para limpiar al salir.');
  let adminOperation;
  await page.route(endpoint,async route=>{adminOperation=route.request().postDataJSON().id;const response=await route.fetch();assert.equal(response.status(),201);await route.abort();},{times:1});
  await form.getByRole('button',{name:'Guardar nota',exact:true}).click();await notes.getByText(/No se pudo confirmar el guardado/).waitFor();
  const adminKey='eaa-attention-note:admin:pasajeros:'+id;
  assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),adminKey),adminOperation);
  const unrelated='eaa-ficha-reenvio:admin:'+randomUUID();
  await page.evaluate(key=>sessionStorage.setItem(key,'marcador-ajeno'),unrelated);
  await page.evaluate(()=>window.ElAngelAzulAttention.clearNoteAttempts());
  assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),unrelated),'marcador-ajeno','La limpieza de notas no afecta otros intentos');
  await fill('PRUEBA ficticia: segundo intento pendiente para logout.');
  // Remontar recupera el estado del nonce borrado por la prueba de aislamiento.
  await page.reload();await fill('PRUEBA ficticia: segundo intento pendiente para logout.');
  await page.route(endpoint,async route=>{const response=await route.fetch();assert.equal(response.status(),201);await route.abort();},{times:1});
  await form.getByRole('button',{name:'Guardar nota',exact:true}).click();await notes.getByText(/No se pudo confirmar el guardado/).waitFor();
  assert.ok(await page.evaluate(key=>sessionStorage.getItem(key),adminKey));
  await page.goto(base+'/admin/#/admin');await page.reload();
  await page.locator('[data-admin-logout]').waitFor();
  assert.equal(await page.evaluate(()=>typeof window.ElAngelAzulAttention),'undefined','Inicio recién recargado no debe cargar Atención para limpiar intentos');
  await page.locator('[data-admin-logout]').click();await page.getByRole('button',{name:'Ingresar al panel',exact:true}).waitFor();
  assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),adminKey),null);
  await page.locator('[name=usuario]').fill('admin');await page.locator('[name=password]').fill(process.env.EAA_ADMIN_PASSWORD);
  await Promise.all([page.waitForResponse(response=>response.url().endsWith('/api/admin/login')),page.getByRole('button',{name:'Ingresar al panel',exact:true}).click()]);
  await page.goto(url);await page.reload();await form.getByRole('button',{name:'Guardar nota',exact:true}).waitFor();
  assert.equal(await form.getByRole('button',{name:'Reintentar guardado',exact:true}).count(),0);
  assert.deepEqual(errors,[]);
  console.log('ok | Cambio de actor, guardas del servidor y logout conservan autoría y aíslan los nonces');
  await context.close();
 } finally {await browser?.close();if(server.listening)await new Promise(resolve=>server.close(resolve));await pool.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
