require('../helpers/sin-secretos');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-bancos-Chrome-local-42',EAA_AGENTE1_PASSWORD:'Prueba-agencia-bancos-Chrome-42'
});
const assert=require('node:assert/strict');
const {join}=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const db=require('../../lib/db');
const {createAppServer}=require('../../server');

async function run() {
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ?await require('../helpers/postgres-local').crearPostgresLocal():await crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  let browser;
  try {
    await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject));
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
    const context=await browser.newContext({viewport:{width:1440,height:1000}});
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    assert.equal((await context.request.post(origin+'/api/admin/login',{
      headers:{Origin:origin},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}
    })).status(),200);
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const route=origin+'/admin/#/admin/configuracion?vista=cuentas-financieras';
    const root=page.locator('[data-bank-accounts]');
    await page.goto(route);
    await root.getByRole('heading',{name:'Cuentas financieras'}).waitFor();
    const settingsTabs=page.getByRole('navigation',{name:'Secciones de Configuración'});
    assert.equal(await settingsTabs.getByRole('link',{name:'Cuentas financieras',exact:true}).getAttribute('aria-current'),'page');
    assert.equal(await settingsTabs.getByRole('link',{name:'Estado del sistema',exact:true}).getAttribute('aria-current'),null);
    await settingsTabs.getByRole('link',{name:'Estado del sistema',exact:true}).click();
    const configuration=page.locator('[data-admin-category="configuracion"]');
    await configuration.getByRole('link',{name:'Configuración',exact:true}).click();
    await page.getByRole('navigation',{name:'Secciones de Configuración',exact:true}).getByRole('link',{name:'Cuentas financieras',exact:true}).click();
    await root.getByRole('heading',{name:'Cuentas financieras'}).waitFor();
    await root.getByRole('button',{name:'Nueva cuenta bancaria',exact:true}).click();
    const form=root.locator('[data-bank-form]');
    await form.getByLabel('Nombre',{exact:true}).fill('Cuenta ficticia principal');
    await form.getByLabel('Moneda',{exact:true}).fill('ars');
    await form.getByLabel('Banco (opcional)',{exact:true}).fill('Banco ficticio');
    await form.getByLabel('Referencia (opcional)',{exact:true}).fill('Referencia ficticia reservada');
    await form.getByRole('button',{name:'Guardar cuenta'}).click();
    await root.getByText('Cuenta guardada.',{exact:true}).waitFor();
    let row=root.getByRole('row').filter({hasText:'Cuenta ficticia principal'});
    await row.getByText('ARS',{exact:true}).waitFor();
    console.log('ok | Administración crea una cuenta desde Configuración con moneda normalizada');
    await root.getByRole('button',{name:'Nueva cuenta bancaria',exact:true}).click();
    await form.getByLabel('Nombre',{exact:true}).fill('CUENTA FICTICIA PRINCIPAL');
    await form.getByRole('button',{name:'Guardar cuenta'}).click();
    await form.getByRole('alert').getByText(/Ya existe una cuenta/).waitFor();
    assert.equal(await form.getByLabel('Nombre',{exact:true}).inputValue(),'CUENTA FICTICIA PRINCIPAL');
    await form.getByRole('button',{name:'Cancelar',exact:true}).click();
    await row.getByRole('button',{name:'Editar Cuenta ficticia principal',exact:true}).click();
    await form.getByLabel('Nombre',{exact:true}).fill('Cuenta bancaria corregida');
    await form.getByLabel('Estado',{exact:true}).selectOption('false');
    await form.getByRole('button',{name:'Guardar cuenta'}).click();
    row=root.getByRole('row').filter({hasText:'Cuenta bancaria corregida'});
    await row.getByText('Inactiva',{exact:true}).waitFor();
    await page.reload();
    await row.getByText('Inactiva',{exact:true}).waitFor();
    console.log('ok | La edición permite inactivar y conservar la misma cuenta al recargar');
    await row.getByRole('button',{name:'Editar Cuenta bancaria corregida',exact:true}).click();
    const endpoint=origin+'/api/admin/configuracion/cuentas-bancarias';
    const {cuentas}=await (await context.request.get(endpoint)).json();
    const current=cuentas[0];
    assert.equal((await context.request.post(endpoint,{
      headers:{Origin:origin},data:{...current,banco:'Actualización concurrente ficticia'}
    })).status(),200);
    await form.getByLabel('Banco (opcional)',{exact:true}).fill('Borrador a conservar');
    await form.getByRole('button',{name:'Guardar cuenta'}).click();
    await form.getByRole('alert').getByText(/cambió en otra sesión/).waitFor();
    assert.equal(await form.getByLabel('Banco (opcional)',{exact:true}).inputValue(),'Borrador a conservar');
    await page.reload();
    await row.getByRole('button',{name:'Editar Cuenta bancaria corregida',exact:true}).click();
    await form.getByLabel('Estado',{exact:true}).selectOption('true');
    await form.getByRole('button',{name:'Guardar cuenta'}).click();
    await row.getByText('Activa',{exact:true}).waitFor();
    console.log('ok | Un conflicto conserva el borrador y la reactivación usa la versión actualizada');
    const filter=root.locator('[data-bank-filter]');
    await filter.getByLabel('Nombre, banco o referencia').fill('corregida');
    await filter.getByLabel('Moneda',{exact:true}).fill('ARS');
    await filter.getByLabel('Estado',{exact:true}).selectOption('activa');
    const previousRow=await row.elementHandle();
    await filter.getByRole('button',{name:'Buscar',exact:true}).click();
    await page.waitForURL(/q=corregida/);
    await previousRow.waitForElementState('hidden');
    await row.getByText('Activa',{exact:true}).waitFor();
    assert.equal(await root.locator('tbody tr').count(),1);
    if(process.env.E2E_SCREENSHOTS) await page.screenshot({path:join(process.env.E2E_SCREENSHOTS,'eaa-cuentas-bancarias-1440.png'),fullPage:true});
    await page.setViewportSize({width:390,height:844});
    if(process.env.E2E_SCREENSHOTS) await page.screenshot({path:join(process.env.E2E_SCREENSHOTS,'eaa-cuentas-bancarias-390.png'),fullPage:true});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
    console.log('ok | Filtros persistentes y composición legible en escritorio y celular');
    const agency=await browser.newContext();
    await agency.route('**/*',request=>new URL(request.request().url()).origin===origin?request.continue():request.abort());
    await agency.request.post(origin+'/api/admin/login',{
      headers:{Origin:origin},data:{username:'agente1',password:process.env.EAA_AGENTE1_PASSWORD}
    });
    assert.equal((await agency.request.get(endpoint)).status(),403);
    const agencyPage=await agency.newPage();
    await agencyPage.goto(route);
    await agencyPage.waitForLoadState('networkidle');
    assert.equal(await agencyPage.locator('[data-bank-accounts]').count(),0);
    assert.equal(await agencyPage.getByRole('link',{name:'Cuentas financieras',exact:true}).count(),0);
    await agency.close();
    assert.deepEqual(errors,[]);
    console.log('ok | Agencia carece de acceso al catálogo y a su enlace de configuración');
    console.log('5/5 aprobados; solo datos ficticios locales.');
  } finally {
    await browser?.close();
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
