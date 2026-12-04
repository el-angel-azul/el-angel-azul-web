require('../helpers/sin-secretos');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-buscador-e2e-admin-42',EAA_AGENTE4_PASSWORD:'Prueba-buscador-e2e-operaciones-42',
  EAA_OPERACIONES_USERS:'agente4'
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
    await seedStudentDemo(pool,{withDeparture:true});
    const {rows:[sofia]}=await pool.query(`select p.id from pasajeros p join personas per on per.id=p.persona_id where per.nombre='Sofía'`);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
    const open=async(username,password,width)=>{
      const context=await browser.newContext({viewport:{width,height:900}});
      await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      const login=await context.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username,password}});
      assert.equal(login.status(),200);
      const page=await context.newPage();
      page.setDefaultTimeout(8000);
      const errors=[];page.on('pageerror',error=>errors.push(error.message));
      return {page,errors};
    };

    for (const width of [1440,390]) {
      const {page,errors}=await open('admin',process.env.EAA_ADMIN_PASSWORD,width);
      await page.goto(origin+'/admin/#/admin/colegios');
      const box=page.getByRole('search',{name:'Buscar en el panel'});
      await box.getByRole('searchbox').fill('sofia demo');
      await box.getByRole('button',{name:'Buscar'}).click();
      await page.waitForURL(url=>new URL(url).hash==='#/admin/buscar?q=sofia+demo');
      const results=page.locator('[data-global-search-results]');
      await results.getByRole('heading',{name:'Resultados para «sofia demo»'}).waitFor();
      const passengers=results.getByRole('region',{name:'Pasajeros'});
      const link=passengers.getByRole('link',{name:/Sofía Demo Villa Carlos Paz/});
      assert.equal(await link.getAttribute('href'),'#/admin/atencion?vista=pasajeros&id='+sofia.id);
      assert.equal(await results.getByRole('region',{name:'Salidas'}).getByText('Sin resultados.').count(),1);
      assert.equal(await box.getByRole('searchbox').inputValue(),'sofia demo','la caja conserva la búsqueda');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'sin scroll lateral a '+width);
      await link.click();
      await page.waitForURL(url=>new URL(url).hash.startsWith('#/admin/atencion?vista=pasajeros&id='));
      await page.getByText('Sofía',{exact:false}).first().waitFor();
      assert.deepEqual(errors,[]);
      await page.context().close();
      console.log(`ok | ${width}px: la búsqueda desde el encabezado lleva a la ficha del pasajero en Atención`);
    }

    const {page,errors}=await open('agente4',process.env.EAA_AGENTE4_PASSWORD,1440);
    await page.goto(origin+'/admin/#/admin/buscar?q=villa+carlos');
    const results=page.locator('[data-global-search-results]');
    await results.getByRole('region',{name:'Salidas'}).getByRole('link',{name:/Salida ficticia Villa Carlos Paz/}).click();
    await page.waitForURL(url=>new URL(url).hash.startsWith('#/admin/operaciones?salida='));
    await page.goto(origin+'/admin/#/admin/buscar?q=villa+carlos');
    await results.getByRole('region',{name:'Salidas'}).waitFor();
    assert.equal(await results.getByRole('region',{name:'Pasajeros'}).count(),0,'Operaciones no busca pasajeros');
    await page.goto(origin+'/admin/#/admin/buscar?q=a');
    await results.getByRole('alert').getByText('Escribí entre 2 y 100 caracteres para buscar.').waitFor();
    assert.deepEqual(errors,[]);
    console.log('ok | Operaciones ve solo salidas y una búsqueda corta muestra el motivo');
    console.log('3/3 aprobados; solo PGlite.');
  } finally {
    await browser?.close();
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
