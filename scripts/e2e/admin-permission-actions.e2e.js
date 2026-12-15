require('../helpers/sin-secretos');
const assert=require('node:assert/strict');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:'Prueba-permisos-admin-42'});
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const db=require('../../lib/db');const {createAppServer}=require('../../server');
(async()=>{
 const pool=await require('../helpers/pglite-pool').crearPoolLocal();db.__test.setPool(pool);const server=createAppServer();let browser;
 try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome',headless:true});const context=await browser.newContext();
  await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
  assert.equal((await context.request.post(base+'/api/admin/login',{headers:{Origin:base},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}})).status(),200);
  const page=await context.newPage();page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
  for(const width of [1440,390]) {
   await page.setViewportSize({width,height:950});await page.goto(base+'/admin/#/admin/configuracion?vista=perfiles');
   const matrix=page.locator('[data-permission-matrix]');await matrix.waitFor();
   assert.equal(await matrix.locator('tbody tr').count(),20);
   assert.deepEqual(await matrix.locator('thead th').allTextContents(),['Acción','Administrador','Agencia','Atención','Atención y Turismo','Caja','Vendedor','Operaciones','Total','Caja (con administración)','Administración']);
   assert.deepEqual(await matrix.locator('[data-permission-action="anular"] td').allTextContents(),['Habilitado','Sin acceso','Sin acceso','Sin acceso','Habilitado','Sin acceso','Sin acceso','Habilitado','Habilitado','Habilitado']);
   assert.deepEqual(await matrix.locator('[data-permission-action="editar-logistica"] td').allTextContents(),['Habilitado','Sin acceso','Sin acceso','Sin acceso','Sin acceso','Sin acceso','Habilitado','Habilitado','Habilitado','Sin acceso']);
   assert.ok((await matrix.textContent()).includes('no concede permisos ni reemplaza la aprobación del dueño'));
   const region=matrix.getByRole('region');await region.focus();assert.equal(await region.evaluate(el=>el===document.activeElement),true);
   const layout=await region.evaluate(el=>({viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,width:el.clientWidth,content:el.scrollWidth}));
   assert.ok(layout.documentWidth<=width+1,JSON.stringify(layout));
   if(width===390) {
    assert.ok(layout.content>layout.width,'En móvil debe poder desplazarse la tabla para leer los diez perfiles');
    await region.press('End');await region.evaluate(el=>{el.scrollLeft=el.scrollWidth;});
    assert.ok(await region.evaluate(el=>el.scrollLeft>0));
   }
   assert.deepEqual(errors,[]);console.log('ok | '+width+'px: matriz de diez perfiles legible, sin desbordamiento de página y con tabla navegable');
  }
  await context.close();
 } finally {await browser?.close();if(server.listening)await new Promise(resolve=>server.close(resolve));await pool.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
