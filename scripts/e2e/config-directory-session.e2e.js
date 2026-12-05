require('../helpers/sin-secretos');
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-ficticio',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:randomUUID(),EAA_AGENTE1_PASSWORD:randomUUID()});
const db=require('../../lib/db'),{chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
(async()=>{
 const within=(promise,label)=>{let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),12000);})]).finally(()=>clearTimeout(timer));};
 const pool=await require('../helpers/pglite-pool').crearPoolLocal();db.__test.setPool(pool);
 const server=require('../../server').createAppServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 let browser;const releases=new Set();
 try{
  browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
  const descriptors=[{view:'cuentas-financieras',endpoint:'/api/admin/configuracion/cuentas-bancarias',create:'Nueva cuenta bancaria',form:'[data-bank-form]',save:'Guardar cuenta',table:'cuentas_bancarias',message:'Cuenta guardada.'},
   {view:'sucursales',endpoint:'/api/admin/configuracion/sucursales',create:'Crear sucursal',form:'[data-directory-form]',save:'Guardar',table:'sucursales',message:'Cambios guardados.'}];
  for(const spec of descriptors){
   const context=await browser.newContext();await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
   const login=async()=>assert.equal((await context.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}})).status(),200);
   await login();const page=await context.newPage();page.setDefaultTimeout(8000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(()=>{window.__cancelled=0;const original=ReadableStream.prototype.cancel;ReadableStream.prototype.cancel=function(...args){window.__cancelled++;return original.apply(this,args);};window.addEventListener('eaa-admin-session-lost',()=>sessionStorage.setItem('test-session-lost',String(Number(sessionStorage.getItem('test-session-lost')||0)+1)));});
   const href='#/admin/configuracion?vista='+spec.view,api=origin+spec.endpoint;
   const open=async()=>{await login();await page.goto(origin+'/admin/'+href);await page.getByRole('button',{name:spec.create,exact:true}).waitFor();};
   const events=()=>page.evaluate(()=>Number(sessionStorage.getItem('test-session-lost')||0));
   const count=async()=>Number((await pool.query('select count(*)::int as n from '+spec.table)).rows[0].n);
   const fill=async name=>{await page.getByRole('button',{name:spec.create,exact:true}).click();const form=page.locator(spec.form);await form.getByLabel('Nombre',{exact:true}).fill(name);if(spec.view==='sucursales'){await form.getByLabel('Localidad',{exact:true}).fill('Localidad ficticia');await form.getByLabel('Domicilio',{exact:true}).fill('Domicilio ficticio');}return form;};
   await login();await page.goto(origin+'/admin/#/admin/configuracion?vista=automatizaciones');await page.locator('[data-system-status]').filter({hasText:'Base verificada'}).waitFor();
   let baseline=await events();
   await page.route(api+'**',async route=>{await context.clearCookies();const response=await route.fetch({headers:{...route.request().headers(),cookie:''}});assert.equal(response.status(),401);await route.fulfill({response});},{times:1});
   await page.evaluate(h=>location.hash=h,href);await page.getByRole('button',{name:'Ingresar al panel',exact:true}).waitFor();assert.equal(await events(),baseline+1);
   console.log('ok | '+spec.view+' GET 401 real recupera sesión');
   await login();await page.goto(origin+'/admin/#/admin/configuracion?vista=plantillas');baseline=await events();await context.clearCookies();await page.route(api+'**',route=>route.fulfill({status:401,contentType:'text/html',body:'<p>HTML privado no mostrable</p>'}),{times:1});await page.evaluate(h=>location.hash=h,href);await page.getByRole('button',{name:'Ingresar al panel',exact:true}).waitFor();assert.equal(await events(),baseline+1);assert.equal(await page.getByText('HTML privado no mostrable').count(),0);
   await open();let form=await fill('No guardado por sesión ficticia'),before=await count();baseline=await events();
   await context.clearCookies();await page.route(api,route=>route.fulfill({status:401,contentType:'text/html',body:'<p>HTML privado no mostrable</p>'}),{times:1});
   await form.getByRole('button',{name:spec.save,exact:true}).click();await page.getByRole('button',{name:'Ingresar al panel',exact:true}).waitFor();assert.equal(await events(),baseline+1);assert.equal(await count(),before);assert.equal(await page.getByText('HTML privado no mostrable').count(),0);
   await open();form=await fill('Prueba reingreso '+spec.view);await form.getByRole('button',{name:spec.save,exact:true}).click();await page.getByText(spec.message,{exact:true}).waitFor();assert.equal(await count(),before+1);
   console.log('ok | '+spec.view+' POST 401 HTML no guarda; reingreso permite guardado real explícito');
   form=await fill('Borrador conservado '+spec.view);baseline=await events();
   await page.route(api,route=>route.fulfill({status:403,json:{ok:false,error:'Operación denegada ficticia'}}),{times:1});await form.getByRole('button',{name:spec.save,exact:true}).click();await form.getByRole('alert').filter({hasText:'Operación denegada ficticia'}).waitFor();assert.equal(await form.getByLabel('Nombre',{exact:true}).inputValue(),'Borrador conservado '+spec.view);assert.equal(await events(),baseline);assert.equal(await count(),before+1);
   console.log('ok | '+spec.view+' 403 conserva borrador y sesión sin escritura');
   // El POST ya recibido no se repite: su respuesta tardía no vuelve a montar ni consultar el módulo.
   let release,ready;const started=new Promise(r=>ready=r);let calls=0;
   await page.route(api,async route=>{calls++;const response=await route.fetch();assert.equal(response.status(),spec.view==='cuentas-financieras'?201:200);ready();await new Promise(r=>{release=r;releases.add(r);});await route.fulfill({response});},{times:1});
   await form.getByRole('button',{name:spec.save,exact:true}).click();await within(started,'No comenzó POST real');await page.evaluate(()=>location.hash='#/admin/configuracion?vista=auditoria');await page.getByRole('table',{name:'Eventos registrados'}).waitFor();const cancelled=await page.evaluate(()=>window.__cancelled);const late=page.waitForResponse(r=>r.url()===api);release();await late;await page.waitForFunction(n=>window.__cancelled>n,cancelled);assert.equal(calls,1);assert.equal(await events(),baseline);assert.equal(await count(),before+2);assert.equal(await page.getByRole('table',{name:'Eventos registrados'}).count(),1);
   console.log('ok | '+spec.view+' POST real tardío queda una sola vez y no remonta otro sector');
   // GET viejo 401 mientras el siguiente módulo lazy conserva conectado el DOM previo.
   await open();let releaseGet,startGet;const getStarted=new Promise(r=>startGet=r);
   await page.route(api+'**',async route=>{startGet();await new Promise(r=>{releaseGet=r;releases.add(r);});await route.fulfill({status:401,contentType:'text/html',body:'<p>Sesión anterior</p>'});},{times:1});
   await page.evaluate(h=>location.hash=h+'&q=retardo',href);await within(getStarted,'No comenzó GET diferido');await page.evaluate(()=>location.hash='#/admin/configuracion?vista=plantillas');await page.getByRole('heading',{name:'Plantillas documentales',exact:true}).waitFor();const prior=await page.evaluate(()=>window.__cancelled),response=page.waitForResponse(r=>r.url().startsWith(api));releaseGet();await response;await page.waitForFunction(n=>window.__cancelled>n,prior);assert.equal(await events(),baseline);assert.equal(await page.getByRole('heading',{name:'Plantillas documentales',exact:true}).count(),1);assert.deepEqual(errors,[]);await context.close();
   console.log('ok | '+spec.view+' GET 401 tardío se cancela sin cerrar sesión actual');
  }
  const context=await browser.newContext();await context.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());assert.equal((await context.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username:'agente1',password:process.env.EAA_AGENTE1_PASSWORD}})).status(),200);const page=await context.newPage();page.setDefaultTimeout(8000);await page.goto(origin+'/admin/#/admin/turismo?vista=reservas');await page.getByRole('heading',{name:'Reservas',exact:true}).waitFor();await context.clearCookies();await page.locator('[data-directory-filter] input[name=q]').fill('consulta ficticia');await page.getByRole('button',{name:'Filtrar',exact:true}).click();await page.getByRole('button',{name:'Ingresar al panel',exact:true}).waitFor();await context.close();console.log('ok | Agencia mantiene permisos de Reservas y recupera su sesión vencida');
 }finally{for(const release of releases)release();await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));db.__test.setPool(null);await pool.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
