require('../helpers/sin-secretos');
const assert=require('node:assert/strict');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
 EAA_ADMIN_PASSWORD:'Prueba-supervision-local',EAA_AGENTE1_PASSWORD:'Prueba-supervision-agente',EAA_MORA_HISTORIAL_AUTOMATICO:'true'});
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const db=require('../../lib/db');
const accounts=require('../../lib/student-accounts');
const {createAppServer,__test}=require('../../server');
(async()=>{
 const pool=await require('../helpers/pglite-pool').crearPoolLocal();db.__test.setPool(pool);
 const server=createAppServer();let browser;
 const original=accounts.observeDelinquency;
 try{
  let finish;
  accounts.observeDelinquency=()=>new Promise(resolve=>{finish=resolve;});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  __test.startDelinquencyObservations(server,{databaseEnabled:true});
  const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const login=async(ctx,user,key)=>assert.equal((await ctx.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username:user,password:process.env[key]}})).status(),200);
  await login(context,'admin','EAA_ADMIN_PASSWORD');
  const page=await context.newPage();page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/admin/#/admin/configuracion?vista=automatizaciones');
  await page.locator('[data-system-field="ejecucion-mora"]').getByText('En ejecución',{exact:true}).waitFor();
  finish({observados:7,registrados:3,errores:2});await Promise.resolve();
  await page.locator('[data-system-refresh]:not([aria-disabled="true"])').waitFor();
  await page.getByRole('button',{name:'Actualizar estado',exact:true}).click();
  await page.locator('[data-system-field="ejecucion-mora"]').getByText('Última ejecución con errores; se reintentará',{exact:true}).waitFor();
  await page.locator('[data-system-field="resultado-mora"]').getByText('Observados: 7 · Registrados: 3 · Errores: 2',{exact:true}).waitFor();
  assert.match(await page.locator('[data-system-field="fecha-mora"]').innerText(),/Inicio:.*Fin:/i);
  await page.getByText('El diagnóstico corresponde a esta instancia y se reinicia con el servidor. El historial de mora se conserva.',{exact:true}).waitFor();
  assert.deepEqual((await(await context.request.get(origin+'/api/admin/estado-sistema')).json()).automatizaciones.ejecucion_mora.resultado,{observados:7,registrados:3,errores:2});
  console.log('ok | Configuración consulta ejecución real y resumen seguro de mora sin modificar el proceso');
  const agent=await browser.newContext();await login(agent,'agente1','EAA_AGENTE1_PASSWORD');
  assert.equal((await agent.request.get(origin+'/api/admin/estado-sistema')).status(),403);await agent.close();
  console.log('ok | La supervisión está limitada a Administración');
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:'/private/tmp/eaa-mora-supervision-390.png',fullPage:true});
  assert.deepEqual(errors,[]);
  console.log('ok | Diagnóstico legible en móvil, sin desbordamiento ni errores de página');
 }finally{accounts.observeDelinquency=original;if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));await pool.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
