require('../helpers/sin-secretos');
const assert=require('node:assert/strict');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-identidad-admin-42'});
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const db=require('../../lib/db');
const {createAppServer}=require('../../server');
const variable='EAA_USUARIO_CAJA_DEMO_PASSWORD';
const dummy='Prueba-identidad-local-42';

(async()=>{
  delete process.env[variable];
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('../helpers/postgres-local').crearPostgresLocal() : await require('../helpers/pglite-pool').crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  let browser;
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome',headless:true});
    const admin=await browser.newContext();
    await admin.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    assert.equal((await admin.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}})).status(),200);
    const page=await admin.newPage();
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(origin+'/admin/#/admin/configuracion?vista=usuarios');
    await page.getByRole('button',{name:'Nueva cuenta',exact:true}).click();
    const create=page.locator('[data-user-create-form]');
    await create.getByRole('textbox',{name:'Usuario',exact:true}).fill('caja_demo');
    await create.getByRole('textbox',{name:'Nombre',exact:true}).fill('Caja nueva ficticia');
    await create.getByRole('combobox',{name:'Perfil',exact:true}).selectOption('tesoreria');
    assert.deepEqual(await create.getByRole('combobox',{name:'Perfil',exact:true}).locator('option').allTextContents(),['Elegí un perfil','Total','Caja con administración','Administración']);
    assert.equal(await create.locator('input[type=password]').count(),0);
    for(const width of [1440,390,320]) {
      await page.setViewportSize({width,height:900});
      await create.getByRole('textbox',{name:'Usuario',exact:true}).focus();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }
    await page.setViewportSize({width:1440,height:900});
    let savedId,releaseResponse,confirmCommit;
    const responseGate=new Promise(resolve=>{releaseResponse=resolve;});
    const committed=new Promise(resolve=>{confirmCommit=resolve;});
    await page.route('**/api/admin/usuarios',async route=>{
      if(route.request().method()!=='POST') return route.continue();
      savedId=route.request().postDataJSON().id;
      const response=await route.fetch();
      assert.equal(response.status(),201);
      confirmCommit();
      await responseGate;
      await route.abort();
    },{times:1});
    await create.getByRole('button',{name:'Crear cuenta',exact:true}).click();
    await committed;
    assert.equal(await page.getByRole('button',{name:'Nueva cuenta',exact:true}).isDisabled(),true);
    assert.equal(await page.getByRole('button',{name:'Editar cuenta admin',exact:true}).isDisabled(),true);
    releaseResponse();
    await create.getByText('No pudimos conectar con el servidor. Volvé a intentar.',{exact:true}).waitFor();
    assert.equal(await create.getByRole('textbox',{name:'Usuario',exact:true}).inputValue(),'caja_demo');
    assert.equal(await create.getByRole('combobox',{name:'Perfil',exact:true}).inputValue(),'tesoreria');
    const retry=page.waitForRequest(request=>request.url()===origin+'/api/admin/usuarios'&&request.method()==='POST');
    await create.getByRole('button',{name:'Crear cuenta',exact:true}).click();
    assert.equal((await retry).postDataJSON().id,savedId);
    await page.getByText('La cuenta ya estaba creada. Se recuperó su estado actual.',{exact:true}).waitFor();
    const row=page.locator('[data-user-row=caja_demo]');
    await row.getByText('Falta la clave',{exact:true}).waitFor();
    // El nombre de la variable solo aparece al abrir la cuenta a la que le falta la clave.
    assert.doesNotMatch(await page.locator('[data-system-users]').innerText(),/EAA_|servidor/);
    await page.getByRole('button',{name:'Editar cuenta caja_demo',exact:true}).click();
    await page.locator('[data-user-missing-key]').getByText(variable,{exact:true}).waitFor();
    await page.locator('[data-user-cancel]').click();
    const {rows:[count]}=await pool.query("select count(*)::int as n from admin_usuarios where username='caja_demo'");
    assert.equal(count.n,1);
    console.log('ok | Alta sin clave, formulario responsive y reintento de respuesta perdida conservan una identidad');

    const cash=await browser.newContext();
    const login=()=>cash.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username:'caja_demo',password:dummy}});
    assert.equal((await login()).status(),401);
    process.env[variable]=dummy;
    const opened=await login();
    assert.equal(opened.status(),200);
    assert.equal((await opened.json()).role,'tesoreria');
    assert.equal((await cash.request.get(origin+'/api/admin/caja')).status(),200);
    assert.equal((await cash.request.get(origin+'/api/admin/usuarios')).status(),403);
    await page.getByRole('button',{name:'Actualizar cuentas',exact:true}).click();
    await row.getByRole('cell',{name:'Puede entrar',exact:true}).waitFor();
    console.log('ok | La clave ficticia cargada solo en ENV habilita el ingreso de la cuenta nueva');

    await page.getByRole('button',{name:'Editar cuenta caja_demo',exact:true}).click();
    const edit=page.locator('[data-user-form]');
    assert.equal(await edit.locator('[data-user-missing-key]').count(),0);
    assert.equal(await edit.getByRole('textbox',{name:'Usuario',exact:true}).count(),0);
    assert.equal(await edit.getByRole('combobox',{name:'Perfil',exact:true}).locator('option[value=""]').count(),0);
    await edit.getByRole('combobox',{name:'Perfil',exact:true}).selectOption('administracion');
    await edit.getByRole('button',{name:'Guardar cuenta',exact:true}).click();
    await page.getByText('Cuenta guardada. Se cerraron sus sesiones anteriores.',{exact:true}).waitFor();
    assert.equal((await cash.request.get(origin+'/api/admin/caja')).status(),401);
    const operations=await login();
    assert.equal(operations.status(),200);
    assert.equal((await operations.json()).role,'administracion');
    assert.equal((await cash.request.get(origin+'/api/admin/academico/salidas')).status(),200);
    assert.equal((await cash.request.get(origin+'/api/admin/caja')).status(),403);
    console.log('ok | Editar el perfil mantiene el usuario estable y revoca la sesión de Caja');

    await page.getByRole('button',{name:'Editar cuenta caja_demo',exact:true}).click();
    await edit.getByRole('checkbox',{name:'Cuenta habilitada'}).uncheck();
    await edit.getByRole('button',{name:'Guardar cuenta',exact:true}).click();
    await page.locator('[data-users-disabled] summary').click();
    await row.getByRole('cell',{name:'Deshabilitada',exact:true}).waitFor();
    await page.getByText('Cuenta guardada. Se cerraron sus sesiones anteriores.',{exact:true}).waitFor();
    assert.equal((await login()).status(),401);
    assert.equal((await (await cash.request.get(origin+'/api/admin/me')).json()).authenticated,false);
    assert.equal(await page.locator('[data-system-users] input[type=password]').count(),0);
    // Dos cuentas habilitadas con el mismo nombre se avisan; las deshabilitadas no cuentan.
    await pool.query("update admin_usuarios set nombre='nora ficticia' where username='agente1'");
    await pool.query("update admin_usuarios set nombre='Nora Ficticia' where username='agente2'");
    await pool.query("update admin_usuarios set nombre='Nora Ficticia',activo=false where username='agente3'");
    assert.equal(await page.locator('[data-users-repeated]').count(),0);
    await page.getByRole('button',{name:'Actualizar cuentas',exact:true}).click();
    await page.locator('[data-users-repeated]').filter({hasText:/tiene 2 cuentas habilitadas: agente1, agente2\./}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('ok | Deshabilitar la identidad cierra el acceso y conserva su registro');
    await cash.close();
    await admin.close();
    console.log('4/4 aprobados; base local ficticia.');
  } finally {
    delete process.env[variable];
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
