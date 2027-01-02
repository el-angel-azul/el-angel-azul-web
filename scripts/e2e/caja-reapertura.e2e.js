// Reapertura de la caja cerrada por error, en el panel y con datos ficticios.
require('../helpers/sin-secretos');
const PASSWORD='Prueba-local-reapertura-42';
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:PASSWORD,EAA_CAJA_USERS:'agente4',EAA_AGENTE4_PASSWORD:PASSWORD,
  EAA_USUARIO_PUESTO_TESORERIA_PASSWORD:PASSWORD,EAA_USUARIO_PUESTO_TOTAL_PASSWORD:PASSWORD});
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {seedStudentDemo}=require('../helpers/demo-estudiantil');
const db=require('../../lib/db');
const adminUsers=require('../../lib/admin-users');
const {createAppServer}=require('../../server');

async function run() {
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ?await require('../helpers/postgres-local').crearPostgresLocal():await require('../helpers/pglite-pool').crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  let browser;
  try {
    await seedStudentDemo(pool);
    for(const perfil of ['tesoreria','total']) {
      await adminUsers.create({id:randomUUID(),username:'puesto_'+perfil,nombre:'Puesto ficticio',perfil,version:null},'admin');
    }
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
    const errors=[];
    const session=async username=>{
      const context=await browser.newContext({viewport:{width:390,height:844}});
      await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      assert.equal((await context.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username,password:PASSWORD}})).status(),200);
      const page=await context.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror',error=>errors.push(error.message));
      return page;
    };
    const openCash=async page=>{
      await page.goto(origin+'/admin/#/admin/caja');
      await page.getByRole('button',{name:'Actualizar Caja'}).waitFor();
    };
    const close=async(page,count,note='')=>{
      const form=page.locator('[data-cash-action="/cerrar"]');
      await form.locator('[name=conteo]').fill(count);
      await form.locator('[name=observacion]').fill(note);
      await form.locator('[type=submit]').click();
      await page.getByText('Caja cerrada. Revisá el arqueo').waitFor();
    };

    const page=await session('puesto_tesoreria');
    await openCash(page);
    assert.equal(await page.getByRole('button',{name:'Reabrir Caja'}).count(),0,'sin un cierre de hoy no se ofrece');
    await page.locator('[data-cash-action="/abrir"] [name=conteo]').fill('ARS 1000');
    await page.locator('[data-cash-action="/abrir"] [type=submit]').click();
    await page.getByText('Caja abierta.',{exact:true}).waitFor();
    await close(page,'ARS 900','Conteo apurado');

    const other=await session('agente4');
    await openCash(other);
    assert.equal(await other.getByRole('button',{name:'Reabrir Caja'}).count(),0,'otro perfil no ve la reapertura');
    const {id}=(await pool.query('select id from caja_sesiones')).rows[0];
    const refused=await other.context().request.post(origin+'/api/admin/caja/reabrir',{headers:{Origin:origin},data:{sesionId:id,motivo:'Intento ficticio'}});
    assert.equal(refused.status(),403);
    console.log('ok | Solo los perfiles autorizados reabren la caja');

    const reopen=page.locator('[data-cash-action="/reabrir"]');
    await reopen.locator('[type=submit]').click();
    assert.equal((await pool.query('select count(*)::int as n from caja_reaperturas')).rows[0].n,0,'el motivo es obligatorio');
    await reopen.locator('[name=motivo]').fill('Se cerró antes del último cobro');
    await reopen.locator('[type=submit]').click();
    await page.getByText('Caja reabierta.').waitFor();
    const previous=page.locator('[data-cash-reopening]').first();
    await previous.locator('summary').click();
    assert.match(await previous.innerText(),/puesto_tesoreria · Se cerró antes del último cobro[\s\S]*Conteo apurado/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'sin desborde en celular');
    await close(page,'ARS 1000');
    const history=page.locator('[data-cash-history]');
    const closed=history.locator('[data-cash-closed]');
    await closed.waitFor();
    assert.equal(await closed.count(),1,'sigue siendo un solo turno');
    await closed.locator('summary').first().click();
    await closed.getByText('Reabierta el').waitFor();
    console.log('ok | El turno se reabre con motivo, conserva el cierre anterior y cierra con el arqueo completo');

    const supervisor=await session('puesto_total');
    await openCash(supervisor);
    await supervisor.getByRole('button',{name:'Reabrir Caja'}).waitFor();
    await supervisor.goto(origin+'/admin/#/admin/configuracion?vista=auditoria&entidad=caja&accion=reabrir');
    await supervisor.getByText('Motivo: Se cerró antes del último cobro').waitFor();
    console.log('ok | La reapertura aparece en Actividad con usuario y motivo');

    // La cuenta admin es Total: figura así en el menú, ve Comercial y Actividad, y reabre la caja.
    const owner=await session('admin');
    await openCash(owner);
    assert.equal(await owner.locator('.admin-menu-account span').textContent(),'Total');
    for(const category of ['comercial','actividad']) assert.equal(await owner.locator(`[data-admin-category="${category}"]`).count(),1,category);
    const again=owner.locator('[data-cash-action="/reabrir"]');
    await again.locator('[name=motivo]').fill('Se cerró por error otra vez');
    await again.locator('[type=submit]').click();
    await owner.getByText('Caja reabierta.').waitFor();
    assert.equal((await pool.query("select count(*)::int as n from caja_reaperturas where actor='admin'")).rows[0].n,1);
    console.log('ok | La cuenta admin figura como Total y reabre la caja desde la pantalla');
    assert.deepEqual(errors,[]);
  } finally {
    await browser?.close();
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
