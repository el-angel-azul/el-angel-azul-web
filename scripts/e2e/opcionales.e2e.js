require('../helpers/sin-secretos');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-local-opcionales-admin-42',
  EAA_ATENCION_USERS:'agente1',EAA_AGENTE1_PASSWORD:'Prueba-local-opcionales-adm-42'
});
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const {seedStudentDemo}=require('../helpers/demo-estudiantil');
const db=require('../../lib/db');
const {createAppServer}=require('../../server');

async function run(){
  const pool=await crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  let browser;
  try {
    await seedStudentDemo(pool);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
    const open=async(username,password)=>{
      const context=await browser.newContext({viewport:{width:1280,height:900},acceptDownloads:true});
      await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      const login=await context.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username,password}});
      assert.equal(login.status(),200,username);
      const page=await context.newPage();
      page.setDefaultTimeout(8000);
      page.errors=[];
      page.on('pageerror',error=>page.errors.push(error.message));
      return {context,page};
    };
    const {context:adminContext,page}=await open('admin',process.env.EAA_ADMIN_PASSWORD);
    const content=page.locator('.attention .at-content');

    // Se llega desde Contratos, sin entrada propia en el menú.
    await page.goto(origin+'/admin/#/admin/atencion?vista=cuenta-grupal');
    await page.getByRole('link',{name:'66727',exact:true}).click();
    assert.equal(await page.locator('.admin-category-nav').getByText('Opcionales',{exact:true}).count(),0);
    await content.getByRole('link',{name:'Opcionales',exact:true}).click();
    await page.getByRole('heading',{name:/Opcionales · Contrato 66727/}).waitFor();
    await page.reload();
    await page.getByRole('heading',{name:/Opcionales · Contrato 66727/}).waitFor();
    await page.locator('.admin-category-nav a[aria-current=page]').filter({hasText:'Contratos'}).waitFor({state:'attached'});

    for(const [name,price] of [['Catamarán + bar','25000'],['Seguro de hotel','8500.50']]) {
      await content.getByLabel('Nombre').fill(name);
      await content.getByLabel('Precio en pesos').fill(price);
      await content.getByRole('button',{name:'Cargar opcional'}).click();
      await content.getByRole('cell',{name,exact:true}).waitFor();
    }
    await content.locator('select[name=opcionalId] option').nth(2).waitFor({state:'attached'});
    const passenger=content.locator('select[name=pasajeroId]'),extra=content.locator('select[name=opcionalId]');
    const values=await passenger.locator('option').evaluateAll(list=>list.map(item=>item.value).filter(Boolean));
    const extras=await extra.locator('option').evaluateAll(list=>list.map(item=>item.value).filter(Boolean));
    await passenger.selectOption(values[0]);
    await extra.selectOption(extras[0]);
    await content.getByRole('button',{name:'Agregar'}).click();
    await page.waitForFunction(()=>document.querySelectorAll('[data-annul]').length===1);
    // Al agregar se recarga la pantalla: el duplicado se elige de nuevo.
    await passenger.selectOption(values[0]);
    await extra.selectOption(extras[0]);
    await content.getByRole('button',{name:'Agregar'}).click();
    await content.getByText('El pasajero ya tiene ese opcional.').waitFor();
    await content.getByText('Total general').waitFor();
    const [download]=await Promise.all([page.waitForEvent('download'),content.getByRole('button',{name:'CSV',exact:true}).click()]);
    assert.match(download.suggestedFilename(),/^opcionales-66727/);

    // Administración contrata y anula, pero no ve sumas de plata ni cambia precios.
    const users=await (await adminContext.request.get(origin+'/api/admin/usuarios')).json();
    const row=users.cuentas.find(account=>account.usuario==='agente1');
    const assign=await adminContext.request.post(origin+'/api/admin/usuarios/agente1',{headers:{Origin:origin},
      data:{nombre:row.nombre,activo:true,version:row.version,perfil:'administracion'}});
    assert.equal(assign.status(),200);
    const {context:officeContext,page:office}=await open('agente1',process.env.EAA_AGENTE1_PASSWORD);
    await office.goto(origin+'/admin/#/admin/atencion?vista=cuenta-grupal&seccion=opcionales&id='+page.url().match(/id=([\w-]+)/)[1]);
    await office.getByRole('heading',{name:/Opcionales · Contrato 66727/}).waitFor();
    await office.getByRole('heading',{name:'Cantidades'}).waitFor();
    assert.equal(await office.getByText('Total general').count(),0);
    assert.equal(await office.getByRole('button',{name:'Cargar opcional'}).count(),0);
    assert.equal(await office.getByRole('button',{name:'Agregar'}).count(),1);
    assert.equal(await office.locator('[data-annul]').count(),1);

    await office.setViewportSize({width:390,height:844});
    assert.ok(await office.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'sin desborde en el celular');
    assert.deepEqual([...page.errors,...office.errors],[]);
    await officeContext.close();
    console.log('Opcionales: acceso desde Contratos, alta, contratación, duplicado, CSV y perfil Administración sin totales.');
  } finally {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
    await pool.end?.();
  }
}
run().catch(error=>{console.error(error);process.exit(1);});
