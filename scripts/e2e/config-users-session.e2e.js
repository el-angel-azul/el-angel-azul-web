require('../helpers/sin-secretos');
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-ficticio',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:randomUUID()});
const db=require('../../lib/db'),{chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
(async()=>{
 const pool=await require('../helpers/pglite-pool').crearPoolLocal();db.__test.setPool(pool);const server=require('../../server').createAppServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 let browser,failure,phase='inicio';const releases=new Set(),handlers=new Set(),routeErrors=[];
 let rejectRoute;const routeFailure=new Promise((_,reject)=>{rejectRoute=reject;});routeFailure.catch(()=>{});
 const tracked=handler=>route=>{
  const task=Promise.resolve().then(()=>handler(route));handlers.add(task);
  return task.catch(error=>{routeErrors.push(error);rejectRoute(error);}).finally(()=>handlers.delete(task));
 };
 const within=(p,label)=>{let timer;return Promise.race([p,routeFailure,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error(label)),20000))]).finally(()=>clearTimeout(timer));};
 try{
  browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
  for(const [view,endpoint,button] of [['usuarios','usuarios','Actualizar cuentas'],['automatizaciones','estado-sistema','Actualizar estado']]){
   const context=await browser.newContext();await context.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
   const login=async()=>assert.equal((await context.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}})).status(),200);
   const page=await context.newPage();page.setDefaultTimeout(8000);let navigations=0;const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.isNavigationRequest()&&r.resourceType()==='document')navigations++;});
   await page.addInitScript(()=>{window.__cancelled=0;const original=ReadableStream.prototype.cancel;ReadableStream.prototype.cancel=function(...args){window.__cancelled++;return original.apply(this,args);};});
   const open=async()=>{await login();await page.goto(origin+'/admin/#/admin/configuracion?vista='+view);await page.reload();await page.locator('[data-system-status]').filter({hasText:'Base verificada'}).waitFor();await page.getByRole('button',{name:button,exact:true}).waitFor();};
   for(const status of [401,200]){
    phase=view+' '+status+' montar';await open();let releaseOld,readyOld;const started=new Promise(r=>readyOld=r);const api=origin+'/api/admin/'+endpoint;
    let oldCalls=0,moduleCalls=0;
    const oldHandler=tracked(async route=>{oldCalls++;const response=status===200?await route.fetch():null;if(response)assert.equal(response.status(),200);readyOld();await new Promise(r=>{releaseOld=r;releases.add(r);});await route.fulfill(response?{response}:{status:401,contentType:'text/html',body:'<p>Contenido privado tardío</p>'});});
    await page.route(api,oldHandler);
    phase=view+' '+status+' actualización';await page.getByRole('button',{name:button,exact:true}).click();await within(started,'No comenzó la actualización anterior');
    let releaseModule,readyModule;const moduleStarted=new Promise(r=>readyModule=r);
    const moduleURL=origin+'/assets/js/modules/admin-audit.js**';
    const moduleHandler=tracked(async route=>{moduleCalls++;const response=await route.fetch();assert.equal(response.status(),200);readyModule();await new Promise(r=>{releaseModule=r;releases.add(r);});await route.fulfill({response});});
    await page.route(moduleURL,moduleHandler);
    phase=view+' '+status+' lazy';await page.evaluate(()=>location.hash='#/admin/configuracion?vista=auditoria');await within(moduleStarted,'No comenzó el módulo lazy real');
    const baseline=navigations,cancelled=await page.evaluate(()=>window.__cancelled),response=page.waitForResponse(r=>r.url()===api);phase=view+' '+status+' cancelar respuesta anterior';releaseOld();assert.equal((await within(response,'No llegó la respuesta anterior')).status(),status);await within(page.waitForFunction(n=>window.__cancelled>n,cancelled),'No se canceló el cuerpo anterior');
    assert.equal(navigations,baseline);assert.equal((await context.request.get(origin+'/api/admin/me')).status(),200);phase=view+' '+status+' montar auditoría';releaseModule();await within(page.getByRole('table',{name:'Eventos registrados'}).waitFor(),'No montó Auditoría');await within(Promise.all([...handlers]),'No terminaron los handlers');assert.equal(navigations,baseline);assert.equal(await page.getByText('Contenido privado tardío').count(),0);assert.equal(oldCalls,1);assert.equal(moduleCalls,1);
    await page.unroute(api,oldHandler);await page.unroute(moduleURL,moduleHandler);
    console.log('ok | '+view+' '+status+' tardío cancela cuerpo durante lazy real y conserva la sesión siguiente');
   }
   await open();await context.clearCookies();await page.getByRole('button',{name:button,exact:true}).click();await page.getByRole('button',{name:'Ingresar al panel',exact:true}).waitFor();await open();assert.equal((await context.request.get(origin+'/api/admin/me')).status(),200);console.log('ok | '+view+' 401 real vigente recupera sesión y permite consultar al reingresar');
   await page.route(origin+'/api/admin/'+endpoint,route=>route.fulfill({status:401,contentType:'text/html',body:'<p>Privado HTML</p>'}),{times:1});const reloaded=page.waitForEvent('framenavigated',frame=>frame===page.mainFrame());await page.getByRole('button',{name:button,exact:true}).click();await reloaded;await page.getByRole('button',{name:button,exact:true}).waitFor();assert.equal(await page.getByText('Privado HTML').count(),0);assert.deepEqual(errors,[]);await context.close();
  }
 }catch(error){failure=error;console.error('FASE:',phase,'ERROR:',error.message);}
 finally{
  for(const release of releases)release();
  await Promise.allSettled([...handlers]);
  await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));db.__test.setPool(null);await pool.close();
 }
 if(failure)throw failure;
 assert.deepEqual(routeErrors,[],'Fallaron handlers de red de la prueba');
})().catch(error=>{console.error(error);process.exitCode=1});
