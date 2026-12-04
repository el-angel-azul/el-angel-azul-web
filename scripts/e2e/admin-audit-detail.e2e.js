require('../helpers/sin-secretos');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:'Prueba-audit-admin-42'});
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const db=require('../../lib/db');
const {createAppServer}=require('../../server');
(async()=>{
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'?await require('../helpers/postgres-local').crearPostgresLocal():await require('../helpers/pglite-pool').crearPoolLocal();
  db.__test.setPool(pool);const server=createAppServer();let browser;
  const privateValue='privado-nunca-visible-en-auditoria';
  try {
    const ficha=randomUUID();
    const records=[['admin_usuario','provisionar',{usuario:'cuenta_ficticia',perfil:'caja',activo:true},'cuenta_ficticia · Perfil: caja · Habilitada'],
      ['reenvio_ficha','solicitar',{ficha_id:ficha,intentos:0},'Ficha: '+ficha+' · Intentos: 0'],
      ['reenvio_ficha','fallo',{ficha_id:ficha,intentos:1},'Ficha: '+ficha+' · Intentos: 1'],
      ['reenvio_ficha','enviado',{ficha_id:ficha,intentos:2},'Ficha: '+ficha+' · Intentos: 2'],
      ['ficha_adhesion','resultado_automatico_anterior',{estado:'enviado'},'Estado automático: enviado'],
      ['admin_usuario','provisionar',{usuario:{privado:privateValue},perfil:['caja'],activo:'true'},'—']];
    for(const record of records) {
      record.push(randomUUID());
      await pool.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
        values($1,$2,$3,'admin',$4::jsonb)`,[record[0],record[4],record[1],JSON.stringify({...record[2],contenido:privateValue,password:privateValue})]);
    }
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome',headless:true});
    const context=await browser.newContext({viewport:{width:1440,height:1000}});
    await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    const auth=await context.request.post(base+'/api/admin/login',{headers:{Origin:base},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}});assert.equal(auth.status(),200);
    const page=await context.newPage();page.setDefaultTimeout(10000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto(base+'/admin/#/admin/configuracion?vista=auditoria');
    await page.getByRole('table',{name:'Eventos registrados'}).waitFor();
    for(const record of records) {
      const row=page.getByRole('row').filter({has:page.getByRole('cell',{name:record[4],exact:true})});
      assert.equal(await row.getByRole('cell').last().textContent(),record[3]);
    }
    assert.ok(!(await page.locator('body').textContent()).includes(privateValue));
    await page.getByLabel('Entidad',{exact:true}).fill('reenvio_ficha');
    await Promise.all([page.waitForResponse(response=>response.url().includes('/api/admin/auditoria?entidad=reenvio_ficha')),page.getByRole('button',{name:'Buscar cambios',exact:true}).click()]);
    await page.waitForFunction(()=>document.querySelectorAll('[data-audit-results] tbody tr').length===3);
    assert.equal(await page.locator('[data-audit-results] tbody tr').count(),3);
    assert.ok(!(await page.locator('body').textContent()).includes(privateValue));
    const response=await context.request.get(base+'/api/admin/auditoria?entidad=reenvio_ficha');
    assert.ok(!(await response.text()).includes(privateValue));
    assert.deepEqual(errors,[]);
    console.log('ok | Chrome muestra alta, tres estados de reenvío y resultado automático; filtra sin exponer campos privados ni tipos malformados');
    await context.close();
  } finally {await browser?.close();if(server.listening)await new Promise(resolve=>server.close(resolve));await pool.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
