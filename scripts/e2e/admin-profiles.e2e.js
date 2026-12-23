require('../helpers/sin-secretos');
const assert=require('node:assert/strict');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-perfiles-admin-42',EAA_AGENTE2_PASSWORD:'Prueba-perfiles-agente2-42',EAA_CAJA_USERS:'agente2'});
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const db=require('../../lib/db');
const {createAppServer}=require('../../server');

(async()=>{
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('../helpers/postgres-local').crearPostgresLocal() : await require('../helpers/pglite-pool').crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  let browser;
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome',headless:true});
    const createContext=async username=>{
      const context=await browser.newContext();
      await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      const response=await context.request.post(origin+'/api/admin/login',{headers:{Origin:origin},
        data:{username,password:process.env['EAA_'+username.toUpperCase()+'_PASSWORD']}});
      assert.equal(response.status(),200);
      return context;
    };
    const admin=await createContext('admin');
    const cashier=await createContext('agente2');
    const page=await admin.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(10000);
    await page.goto(origin+'/admin/#/admin/configuracion?vista=usuarios');
    await page.getByRole('button',{name:'Editar cuenta agente2',exact:true}).click();
    const form=page.locator('[data-user-form]');
    const profiles=form.getByRole('combobox',{name:'Perfil',exact:true});
    assert.equal(await profiles.inputValue(),'');
    assert.equal(await profiles.locator('option[value=admin]').count(),0);
    for(const width of [1440,390,320]) {
      await page.setViewportSize({width,height:900});
      await profiles.focus();
      assert.equal(await profiles.evaluate(select=>document.activeElement===select),true);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      assert.ok(await profiles.evaluate(select=>select.getBoundingClientRect().right<=innerWidth));
    }
    console.log('ok | El selector de perfiles conserva el foco y su ancho en 1440px, 390px y 320px');
    await profiles.selectOption('administracion');
    await form.getByRole('button',{name:'Guardar cuenta',exact:true}).click();
    await page.getByText('Cuenta guardada. Se cerraron sus sesiones anteriores.',{exact:true}).waitFor();
    const accountRow=page.getByRole('table',{name:'Cuentas del panel'}).getByRole('row').filter({has:page.getByRole('rowheader',{name:'agente2',exact:true})});
    await accountRow.getByRole('cell').filter({hasText:'Administración'}).getByText('Definido en el panel',{exact:true}).waitFor();
    assert.equal((await (await cashier.request.get(origin+'/api/admin/me')).json()).authenticated,false);
    console.log('ok | Administración asigna un perfil existente y revoca la sesión anterior');

    const seller=await createContext('agente2');
    const sellerPage=await seller.newPage();
    await sellerPage.goto(origin+'/admin/#/admin/comercial');
    await sellerPage.getByRole('heading',{name:'Comercial estudiantil',exact:true}).waitFor();
    assert.equal((await seller.request.get(origin+'/api/admin/caja')).status(),403);
    const menu=await sellerPage.locator('.admin-category-nav').innerText();
    assert.match(menu,/Comercial/);
    assert.doesNotMatch(menu,/Finanzas y Caja|Configuración/);
    await page.goto(origin+'/admin/#/admin/comercial');
    await page.getByText('Nueva oportunidad',{exact:true}).click();
    const selector=page.getByRole('combobox',{name:'Vendedor',exact:true});
    await selector.locator('option[value=agente2]').waitFor({state:'attached'});
    console.log('ok | La cuenta con el perfil nuevo entra a Comercial y aparece como asignable para oportunidades');

    await page.goto(origin+'/admin/#/admin/configuracion?vista=perfiles');
    const current=page.locator('[data-system-users]').getByRole('row').filter({has:page.getByRole('rowheader',{name:'agente2',exact:true})});
    await current.getByRole('cell',{name:'Administración',exact:true}).waitFor();
    await current.getByRole('cell',{name:'Definido en el panel',exact:true}).waitFor();
    await page.goto(origin+'/admin/#/admin/configuracion?vista=usuarios');
    await page.getByRole('button',{name:'Editar cuenta agente2',exact:true}).click();
    await profiles.selectOption('');
    await form.getByRole('button',{name:'Guardar cuenta',exact:true}).click();
    await page.getByText('Cuenta guardada. Se cerraron sus sesiones anteriores.',{exact:true}).waitFor();
    await accountRow.getByRole('cell').filter({hasText:'Caja'}).getByText('Configuración del servidor',{exact:true}).waitFor();
    assert.equal((await (await seller.request.get(origin+'/api/admin/me')).json()).authenticated,false);
    const restored=await createContext('agente2');
    assert.equal((await (await restored.request.get(origin+'/api/admin/me')).json()).role,'caja');
    assert.equal((await restored.request.get(origin+'/api/admin/caja')).status(),200);
    assert.equal((await restored.request.get(origin+'/api/admin/comercial')).status(),403);
    await page.getByRole('button',{name:'Editar cuenta admin',exact:true}).click();
    assert.equal(await form.getByRole('combobox',{name:'Perfil',exact:true}).count(),0);
    assert.deepEqual(errors,[]);
    console.log('ok | Usuarios y Perfiles muestran el origen y quitar la asignación recupera Caja tras reingresar');
    await restored.close();
    await seller.close();
    await cashier.close();
    await admin.close();
    console.log('4/4 aprobados; base local ficticia.');
  } finally {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
