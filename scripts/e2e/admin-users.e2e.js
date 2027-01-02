require('../helpers/sin-secretos');
const assert=require('node:assert/strict');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-usuarios-admin-42',EAA_AGENTE1_PASSWORD:'Prueba-usuarios-agente1-42',
  EAA_AGENTE2_PASSWORD:'Prueba-usuarios-agente2-42',EAA_CAJA_USERS:'agente2'});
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
    const context=await browser.newContext();
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const login=async (session,username)=>{
      const response=await session.request.post(origin+'/api/admin/login',{headers:{Origin:origin},
        data:{username,password:process.env['EAA_'+username.toUpperCase()+'_PASSWORD']}});
      assert.equal(response.status(),200);
    };
    await login(context,'admin');
    const agent=await browser.newContext();
    await login(agent,'agente1');
    assert.equal((await agent.request.get(origin+'/api/admin/usuarios')).status(),403);
    const page=await context.newPage();
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(origin+'/admin/#/admin/configuracion?vista=usuarios');
    await page.getByRole('button',{name:'Editar cuenta agente1',exact:true}).waitFor();
    const accounts=page.getByRole('table',{name:'Cuentas del panel'});
    assert.equal(await accounts.locator('tbody tr').count(),6);
    await accounts.getByRole('row').filter({hasText:'agente4'}).getByRole('cell',{name:'Falta la clave',exact:true}).waitFor();
    await page.getByRole('button',{name:'Editar cuenta agente1',exact:true}).click();
    const form=page.locator('[data-user-form]');
    await form.getByRole('textbox',{name:'Nombre',exact:true}).fill('Atención ficticia <segura>');
    await form.getByRole('checkbox',{name:'Cuenta habilitada'}).uncheck();
    await form.getByRole('button',{name:'Guardar cuenta',exact:true}).click();
    await page.getByText('Cuenta guardada. Se cerraron sus sesiones anteriores.',{exact:true}).waitFor();
    assert.equal(await page.locator('[data-users-message]').evaluate(node=>document.activeElement===node),true);
    const disabled=page.locator('[data-users-disabled]');
    assert.equal(await disabled.evaluate(details=>details.open),false);
    assert.equal(await accounts.getByText('agente1',{exact:true}).count(),0);
    await disabled.getByText('Cuentas deshabilitadas (1)',{exact:true}).focus();
    await page.keyboard.press('Enter');
    await disabled.getByText('Atención ficticia <segura>',{exact:true}).waitFor();
    await disabled.getByRole('row').filter({hasText:'agente1'}).getByRole('cell',{name:'Deshabilitada',exact:true}).waitFor();
    assert.equal((await (await agent.request.get(origin+'/api/admin/me')).json()).authenticated,false);
    console.log('ok | Administración edita y deshabilita una cuenta, conserva el nombre literal y revoca su sesión');

    await page.getByRole('button',{name:'Editar cuenta agente1',exact:true}).click();
    await form.getByRole('checkbox',{name:'Cuenta habilitada'}).check();
    await form.getByRole('button',{name:'Guardar cuenta',exact:true}).click();
    // El mensaje de la primera edición puede seguir visible mientras se guarda esta.
    // Esperar el estado actualizado antes de intentar el nuevo ingreso.
    await accounts.getByRole('row').filter({hasText:'agente1'})
      .getByRole('cell',{name:'Puede entrar',exact:true}).waitFor();
    assert.equal(await disabled.count(),0);
    await page.getByText('Cuenta guardada. Se cerraron sus sesiones anteriores.',{exact:true}).waitFor();
    assert.equal((await (await agent.request.get(origin+'/api/admin/me')).json()).authenticated,false);
    await login(agent,'agente1');
    const me=await (await agent.request.get(origin+'/api/admin/me')).json();
    assert.equal(me.authenticated,true);
    assert.equal(me.label,'Atención ficticia <segura>');
    console.log('ok | La cuenta reactivada requiere ingresar de nuevo y conserva su perfil');
    await page.goto(origin+'/admin/#/admin/configuracion?vista=auditoria&entidad=admin_usuario');
    const audit=page.getByRole('table',{name:'Eventos registrados'});
    await audit.getByText('agente1 · Nombre actualizado · Deshabilitada',{exact:true}).waitFor();
    await audit.getByText('agente1 · Habilitada',{exact:true}).waitFor();
    assert.doesNotMatch(await audit.innerText(),/Atención ficticia <segura>/);
    await page.goto(origin+'/admin/#/admin/configuracion?vista=usuarios');


    await page.getByRole('button',{name:'Editar cuenta agente2',exact:true}).click();
    await form.getByRole('textbox',{name:'Nombre',exact:true}).fill('Borrador conservado');
    await pool.query("update admin_usuarios set nombre='Edición concurrente' where username='agente2'");
    await form.getByRole('button',{name:'Guardar cuenta',exact:true}).click();
    await form.getByText('La cuenta cambió en otra sesión. Actualizá la lista antes de guardar.',{exact:true}).waitFor();
    assert.equal(await form.getByRole('textbox',{name:'Nombre',exact:true}).inputValue(),'Borrador conservado');
    await form.getByRole('button',{name:'Cancelar',exact:true}).click();
    await page.getByRole('button',{name:'Actualizar cuentas',exact:true}).click();
    await accounts.getByText('Edición concurrente',{exact:true}).waitFor();
    console.log('ok | Un conflicto conserva el formulario y actualizar recupera la versión vigente');

    await page.getByRole('button',{name:'Editar cuenta admin',exact:true}).click();
    await accounts.locator('[data-user-row="admin"]').getByRole('cell',{name:'Total',exact:true}).waitFor();
    assert.equal(await form.getByRole('checkbox',{name:'Cuenta habilitada'}).count(),0);
    assert.equal(await form.getByRole('combobox',{name:'Perfil',exact:true}).count(),0);
    await form.getByText('Esta cuenta no cambia de perfil ni se puede deshabilitar.').waitFor();
    for(const width of [1440,390,320]) {
      await page.setViewportSize({width,height:900});
      await form.getByRole('textbox',{name:'Nombre',exact:true}).focus();
      assert.equal(await form.getByRole('textbox',{name:'Nombre',exact:true}).evaluate(input=>document.activeElement===input),true);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      // En celular cada cuenta es una tarjeta: nada queda fuera del ancho visible.
      await page.waitForFunction(cards=>Boolean(document.querySelector('.admin-users-table').closest('.es-tarjetas'))===cards,width<680);
      assert.equal(await accounts.evaluate(table=>table.parentElement.scrollWidth<=table.parentElement.clientWidth),true);
    }
    console.log('ok | 1440px, 390px y 320px muestran todas las columnas sin desplazar de costado y conservan el foco del formulario');
    await form.getByRole('textbox',{name:'Nombre',exact:true}).fill('Administración ficticia');
    await form.getByRole('button',{name:'Guardar cuenta',exact:true}).click();
    await page.getByRole('button',{name:'Ingresar al panel',exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('ok | Administración permanece habilitada y su autoedición vuelve al ingreso');
    await agent.close();
    await context.close();
    console.log('5/5 aprobados; base local ficticia.');
  } finally {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
