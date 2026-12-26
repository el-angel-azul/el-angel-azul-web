// Financiar y cobrar un opcional desde el panel. EAA_CAPTURAS=<carpeta> guarda capturas con datos ficticios.
require('../helpers/sin-secretos');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-local-cobro-admin-42',
  EAA_ATENCION_USERS:'agente1',EAA_AGENTE1_PASSWORD:'Prueba-local-cobro-atencion-42',
  EAA_AGENTE2_PASSWORD:'Prueba-local-cobro-caja-42',EAA_AGENTE3_PASSWORD:'Prueba-local-cobro-adm-42'
});
const assert=require('node:assert/strict');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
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
    const pages=[];
    const open=async(username,password)=>{
      const context=await browser.newContext({viewport:{width:1280,height:900}});
      await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      const login=await context.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username,password}});
      assert.equal(login.status(),200,username);
      const page=await context.newPage();
      page.setDefaultTimeout(8000);
      page.errors=[];
      page.on('pageerror',error=>page.errors.push(error.message));
      pages.push(page);
      return {context,page};
    };
    const post=async(context,url,data)=>{
      const response=await context.request.post(origin+url,{headers:{Origin:origin},data});
      assert.ok(response.ok(),url+' '+await response.text());
      return response.json();
    };
    const shot=(page,name)=>process.env.EAA_CAPTURAS&&page.screenshot({path:path.join(process.env.EAA_CAPTURAS,name+'.png'),fullPage:true});
    const {context:admin}=await open('admin',process.env.EAA_ADMIN_PASSWORD);
    for(const [user,perfil] of [['agente2','tesoreria'],['agente3','administracion']]) {
      const {cuentas}=await (await admin.request.get(origin+'/api/admin/usuarios')).json();
      const row=cuentas.find(account=>account.usuario===user);
      await post(admin,'/api/admin/usuarios/'+user,{nombre:row.nombre,activo:true,version:row.version,perfil});
    }
    const contract=(await pool.query("select id from contratos where codigo_contrato='66727'")).rows[0].id;
    const passenger=(await pool.query(`select p.id from pasajeros p join personas per on per.id=p.persona_id
      where p.contrato_id=$1 and per.nombre='Bruno'`,[contract])).rows[0].id;
    const base='/api/admin/atencion/contratos/'+contract+'/opcionales';
    for(const [nombre,precio] of [['Catamarán de prueba','25000'],['Excursión de prueba','9000']]) {
      const {opcional}=await post(admin,base,{nombre,precio});
      await post(admin,base+'/contratar',{id:randomUUID(),opcionalId:opcional.id,pasajeroId:passenger});
    }

    // Administración arma tres cuotas con recargo desde el listado del contrato. No ve «Cobrar».
    const {page:office}=await open('agente3',process.env.EAA_AGENTE3_PASSWORD);
    await office.goto(origin+'/admin/#/admin/atencion?vista=cuenta-grupal&seccion=opcionales&id='+contract);
    await office.getByRole('button',{name:/Ver cuenta de/}).first().click();
    const boat=page=>page.locator('[data-extra]').filter({hasText:'Catamarán de prueba'});
    await boat(office).waitFor();
    assert.equal(await office.locator('[data-collect-extra]').count(),0);
    await boat(office).getByText('Armar financiación').click();
    await boat(office).getByLabel('Recargo total en pesos').fill('1.000,00');
    await boat(office).getByLabel('Cantidad de cuotas').fill('3');
    await boat(office).getByText('Las cuotas suman exacto.').waitFor();
    const last=boat(office).getByLabel('Importe de la cuota 3');
    assert.equal(await last.inputValue(),'8666,68');
    await last.fill('8000');
    await boat(office).getByText(/quedan cortas por/).waitFor();
    await last.fill('8666,68');
    await shot(office,'1-administracion-arma-financiacion');
    await boat(office).getByRole('button',{name:'Guardar financiación'}).click();
    await office.getByText('Financiación guardada.').waitFor();
    assert.equal(await boat(office).locator('tbody tr').count(),3);
    await shot(office,'2-administracion-financiacion-guardada');

    // Caja cobra desde el pasajero: el importe de la próxima cuota ya viene cargado.
    const {context:cashContext,page:cash}=await open('agente2',process.env.EAA_AGENTE2_PASSWORD);
    await cash.goto(origin+'/admin/#/admin/caja?id='+passenger);
    const trip=await cash.getByText(/^Saldo pendiente:/).innerText();
    await boat(cash).getByText('Cobrar',{exact:true}).click();
    await boat(cash).getByRole('button',{name:'Registrar cobro'}).click();
    await boat(cash).getByText('Abrí Caja antes de cobrar un opcional.').waitFor();
    await post(cashContext,'/api/admin/caja/abrir',{id:randomUUID(),inicial:{ARS:'0',USD:'0'}});
    await boat(cash).getByRole('button',{name:'Registrar cobro'}).click();
    await cash.locator('[data-account-status]').getByText('Cobro registrado.').waitFor();
    await boat(cash).getByRole('cell',{name:'Pagada'}).waitFor();
    assert.equal(await cash.getByText(/^Saldo pendiente:/).innerText(),trip,'el saldo del viaje no cambia');
    await shot(cash,'3-caja-opcional-cobrado');

    // Pago parcial de otro opcional: solo pesos, sin moneda ni cotización.
    const trek=cash.locator('[data-extra]').filter({hasText:'Excursión de prueba'});
    await trek.getByText('Cobrar',{exact:true}).click();
    await cash.waitForTimeout(300); // Termina la transición de color.
    assert.equal(await trek.getByText('Cobrar',{exact:true}).evaluate(node=>getComputedStyle(node).color),'rgb(255, 255, 255)');
    assert.equal(await trek.locator('[name=moneda],[name=cotizacion]').count(),0);
    await trek.getByLabel('Importe en pesos').fill('4.000,00');
    await shot(cash,'4-caja-cobro-parcial');
    await trek.getByRole('button',{name:'Registrar cobro'}).click();
    await trek.getByText(/Falta pagar:.*5\.000,00/).waitFor();
    // El cobro del viaje conserva sus monedas.
    assert.equal(await cash.locator('[data-collect] [name=moneda]').count(),1);

    // Atención mira la cuenta y baja el comprobante, sin botones.
    const {context:attentionContext,page:attention}=await open('agente1',process.env.EAA_AGENTE1_PASSWORD);
    await attention.goto(origin+'/admin/#/admin/atencion?vista=pasajeros&seccion=cuenta&id='+passenger);
    await boat(attention).waitFor();
    assert.equal(await attention.locator('[data-extra-action]').count(),0);
    const receipt=await attentionContext.request.get(origin+await boat(attention).getByRole('link',{name:'Comprobante'}).first().getAttribute('href'));
    assert.equal(receipt.headers()['content-type'],'application/pdf');
    await shot(attention,'5-atencion-solo-lectura');

    await cash.goto(origin+'/admin/#/admin/atencion?vista=cuenta-grupal&seccion=opcionales&id='+contract);
    await cash.getByText('Total general').waitFor();
    assert.equal(await cash.getByText(/dólares|moneda/i).count(),0);
    await shot(cash,'6-listado-del-contrato');

    // Baja con opcionales pagados: se avisa y no se puede cobrar.
    await pool.query('alter table pasajeros disable trigger pasajero_baja_ejecutada');
    await pool.query("update pasajeros set estado='baja' where id=$1",[passenger]);
    await cash.goto(origin+'/admin/#/admin/caja?id='+passenger);
    await cash.getByText('Devolución a definir.').waitFor();
    assert.equal(await cash.locator('[data-extra-action]').count(),0);
    await shot(cash,'7-baja-devolucion-a-definir');

    for(const width of [390,320]) {
      for(const page of [office,cash]) {
        await page.setViewportSize({width,height:844});
        await page.waitForTimeout(300); // El panel reacomoda el menú al cambiar de ancho.
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'sin desborde a '+width);
      }
      // La ficha del pasajero ya desbordaba por la chequera: acá se controla solo la sección nueva.
      await attention.setViewportSize({width,height:844});
      assert.ok(await attention.locator('[data-passenger-extras]').evaluate(node=>node.getBoundingClientRect().right<=innerWidth),'opcionales a '+width);
    }
    await shot(office,'8-administracion-celular');
    assert.deepEqual(pages.flatMap(page=>page.errors),[]);
    console.log('Opcionales: financiación, cobro solo en pesos, saldo del viaje intacto, Atención en lectura y aviso de baja.');
  } finally {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
}
run().catch(error=>{console.error(error);process.exit(1);});
