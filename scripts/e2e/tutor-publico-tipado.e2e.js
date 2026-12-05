require('../helpers/sin-secretos');
const assert=require('node:assert/strict');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-ficticio',EAA_POSTGRES_MIGRATION_ENABLED:'true'});
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'/Users/agustinobregon/.npm/_npx/31e32ef8478fbf80/node_modules/playwright');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const db=require('../../lib/db');
(async()=>{
 const pool=await crearPoolLocal();let server,browser;
 db.__test.setPool(pool);
 try{
  server=require('../../server').createAppServer();
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:'chrome'});
  const context=await browser.newContext(),page=await context.newPage(),errors=[];
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(15000);
  for(const [tipo,numero]of [['DNI','00990076'],['Pasaporte','AB009976'],['LC','009976'],['LE','009976']]){
   await page.goto(origin+'/?caso='+encodeURIComponent(tipo)+'#/inscripcion/tutor');
   const form=page.locator('[data-ficha-tutor-form]');await form.waitFor();
   assert.equal(await form.locator('[name=pasajeroTipoDocumento]').inputValue(),'DNI');
   await form.locator('[name=pasajeroTipoDocumento]').selectOption(tipo);
   assert.equal(await form.locator('[name=pasajeroNumeroDocumento]').getAttribute('inputmode'),tipo==='Pasaporte'?'text':'numeric');
   for(const [name,value]of Object.entries({pasajeroNombre:'Persona ficticia',pasajeroApellido:'Prueba',pasajeroNumeroDocumento:numero,nombre:'María',apellido:'Prueba',numeroDocumento:'12345678',cuilCuit:'20123456786',celular:'3794123456',email:'familia@example.com'}))await form.locator(`[name=${name}]`).fill(value);
   await form.locator('[name=parentesco]').selectOption('Madre');await form.locator('[name=aceptaCondiciones]').check();
   if(tipo==='LC'){
    await form.locator('[name=pasajeroNumeroDocumento]').fill('123');
    await form.getByRole('button',{name:'Registrar tutor',exact:true}).click();
    await form.locator('[name=pasajeroNumeroDocumento][aria-invalid=true]').waitFor();
    assert.equal((await pool.query('select count(*)::int as n from fichas_tutor')).rows[0].n,2);
    await form.locator('[name=pasajeroNumeroDocumento]').fill(numero);
   }
   const request=page.waitForRequest(r=>r.url()===origin+'/api/public/fichas-tutor'&&r.method()==='POST');
   const response=page.waitForResponse(r=>r.url()===origin+'/api/public/fichas-tutor'&&r.request().method()==='POST');
   await form.getByRole('button',{name:'Registrar tutor',exact:true}).click();
   const sent=(await request).postDataJSON(),reply=await response;
   assert.equal(sent.pasajeroTipoDocumento,tipo);assert.equal(sent.pasajeroNumeroDocumento,numero);
   assert.equal(reply.status(),201,JSON.stringify(await reply.json()));
   await page.getByText('Registramos tus datos como tutor.',{exact:true}).waitFor();
  }
  const rows=(await pool.query('select pasajero_tipo_documento,pasajero_numero_documento,estado_revision,pasajero_id from fichas_tutor order by pasajero_tipo_documento')).rows;
  assert.equal(rows.length,4);
  for(const row of rows){assert.equal(row.estado_revision,'pendiente');assert.equal(row.pasajero_id,null);}
  assert.equal(rows.find(row=>row.pasajero_tipo_documento==='Pasaporte').pasajero_numero_documento,'AB009976');
  assert.equal(rows.find(row=>row.pasajero_tipo_documento==='LC').pasajero_numero_documento,'009976');
  assert.equal(rows.find(row=>row.pasajero_tipo_documento==='LE').pasajero_numero_documento,'009976');
  assert.equal((await pool.query('select count(*)::int as n from pasajero_responsables')).rows[0].n,0);
  assert.equal((await pool.query('select count(*)::int as n from portal_identidades')).rows[0].n,0);
  assert.deepEqual(errors,[]);
  console.log('ok | Formulario público real: DNI predeterminado, Pasaporte alfanumérico, LC/LE con ceros y validación incompatible; cuatro solicitudes pendientes sin vínculos ni verificación');
 }finally{
  if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));db.__test.setPool(null);await pool.close();
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
