require('../helpers/sin-secretos');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-local-reincorporacion-admin-42',
  EAA_AGENTE1_PASSWORD:'Prueba-local-reincorporacion-administracion-42'
});
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const {seedStudentDemo}=require('../helpers/demo-estudiantil');
const db=require('../../lib/db');
const accounts=require('../../lib/student-accounts');
const registry=require('../../lib/contract-registry');
const {createAppServer}=require('../../server');

async function run(){
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('../helpers/postgres-local').crearPostgresLocal() : await crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  let browser;
  try {
    await seedStudentDemo(pool,{withDeparture:true});
    await require('../helpers/cuenta-administracion').crearCuentaAdministracion(pool,'agente1');
    // El pasajero de demostración con un cobro, para ver lo pagado acreditado.
    const {rows:[target]}=await pool.query(`select p.id,p.contrato_id from pagos_manuales pm
      join pasajeros p on p.id=pm.pasajero_id where pm.estado='confirmado' order by pm.monto_centavos desc limit 1`);
    const before=await accounts.summary(target.id);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
    const context=await browser.newContext({viewport:{width:390,height:844}});
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const login=await context.request.post(origin+'/api/admin/login',{
      headers:{Origin:origin},data:{username:'agente1',password:process.env.EAA_AGENTE1_PASSWORD}
    });
    assert.equal(login.status(),200);
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const screen=origin+'/admin/#/admin/atencion?vista=pasajeros&id='+target.id+'&seccion=reincorporacion';

    // Sin precio en el registro se pide el monto a mano.
    await page.goto(screen);
    await page.getByLabel('Monto vigente acordado').waitFor();

    const registroId=randomUUID();
    await registry.save({id:registroId,revision:0,contratoId:target.contrato_id,anio:2027,mes:9,escaneado:false},'admin');
    await registry.savePrices(registroId,{revision:0,tramos:[{desde:'2020-01-01',monto:'2000000'}]},'admin');
    await page.reload();
    await page.getByText('Precio vigente',{exact:true}).waitFor();
    assert.equal(await page.getByLabel('Monto vigente acordado').count(),0);
    await page.getByLabel('Cantidad de cuotas').fill('2');
    await page.getByRole('button',{name:'Simular'}).click();
    const save=page.getByRole('button',{name:'Grabar reincorporación'});
    await save.waitFor();
    assert.equal((await accounts.summary(target.id)).cuenta.id,before.cuenta.id,'simular no graba');

    const amount=page.getByLabel('Importe de la cuota 1'),value=await amount.inputValue();
    await amount.fill('1');
    await page.getByText(/faltan/).waitFor();
    await page.getByLabel('Motivo conversado con la familia').fill('La familia vuelve a pagar');
    await page.getByRole('checkbox',{name:/Confirmo la reincorporación/}).check();
    await save.click();
    await page.getByRole('alert').filter({hasText:'La suma de las cuotas'}).waitFor();
    // Con coma decimal, como se escribe acá.
    await amount.fill(value.replace('.',','));
    await save.click();
    await page.getByText('Reincorporación grabada: chequera versión 2.').waitFor();
    const after=await accounts.summary(target.id);
    assert.equal(after.cuenta.total_centavos,'200000000');
    assert.equal(after.pagado_centavos,before.pagado_centavos);

    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'sin desborde en el celular');
    await page.getByRole('link',{name:'Ver chequera vigente'}).click();
    await page.getByText('Reincorporación · versión 2').waitFor();
    // El nombre del plan anterior no describe la chequera nueva.
    await page.getByText(/^Reincorporación en \d+ cuotas?$/).first().waitFor();

    // Vuelta después de una baja con deuda vencida y una devolución: primero se entrega y después vuelve.
    const withdrawals=require('../../lib/student-withdrawals'),cash=require('../../lib/cash-register');
    const shot=name=>process.env.E2E_SCREENSHOTS&&page.screenshot({path:process.env.E2E_SCREENSHOTS+'/'+name,fullPage:true});
    const request=randomUUID(),revision=randomUUID();
    await withdrawals.open(target.id,{id:request,canal:'presencial',motivo:'Baja ficticia'},'admin');
    await withdrawals.decide(target.id,request,{estado:'autorizada',nombreAutoriza:'Dueño ficticio',decision:'Autoriza la baja ficticia',decisionConfirmada:true},'admin');
    await withdrawals.prepare(target.id,request,{id:revision,revision:0,pagadoCentavos:after.pagado_centavos,saldoCentavos:after.saldo_centavos,
      clausula:'Cláusula ficticia',valorViaje:'2000000',retencion:'100000',devolucion:'75000'},'admin');
    await withdrawals.approve(target.id,request,{liquidacionId:revision,autoridad:'Dueño ficticio',autorizacionConfirmada:true},'admin');
    await withdrawals.execute(target.id,request,{liquidacionId:revision,ejecucionConfirmada:true},'admin');
    await page.goto(screen);
    await page.reload();
    await page.getByText(/devolución aprobada sin entregar/).waitFor();
    assert.equal(await page.getByRole('button',{name:'Simular'}).count(),0);
    await shot('vuelta-devolucion-pendiente.png');
    const session=randomUUID();
    await cash.open({id:session,inicial:{ARS:'0'}},'admin');
    await cash.refund({solicitudId:request,sesionId:session,medio:'transferencia',monto:'75000',referencia:'Devolución ficticia',entregaConfirmada:true},'admin');
    await page.setViewportSize({width:1440,height:900});
    await page.reload();
    await page.getByText('Ya devuelto, no cuenta como pagado',{exact:true}).waitFor();
    await page.getByLabel('Cantidad de cuotas').fill('3');
    await page.getByRole('button',{name:'Simular'}).click();
    await save.waitFor();
    await page.getByLabel('Motivo conversado con la familia').fill('La familia decidió volver al viaje');
    await page.getByRole('checkbox',{name:/Confirmo la reincorporación/}).check();
    await shot('vuelta-simulacion.png');
    await save.click();
    await page.getByText('Reincorporación grabada: chequera versión 3.').waitFor();
    await page.getByText('Volvió después de una baja').waitFor();
    const returned=await accounts.summary(target.id);
    assert.equal(returned.baja,null);
    assert.equal(BigInt(returned.pagado_centavos),BigInt(after.pagado_centavos)-7500000n);
    await page.getByRole('link',{name:'Ver chequera vigente'}).click();
    await page.getByText(/En una baja anterior se devolvieron/).waitFor();
    await page.locator('[data-at-passenger-state]').getByText('Activo').waitFor();
    await shot('vuelta-chequera.png');
    await page.goto(screen.replace('seccion=reincorporacion','seccion=bajas'));
    await page.getByText(/Volvió al viaje el .* Esta baja queda como historial/).waitFor();
    await page.getByRole('button',{name:'Registrar solicitud'}).waitFor();
    await shot('vuelta-historial-baja.png');
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'sin desborde en el celular');
    assert.deepEqual(errors,[]);
    console.log('Reincorporación: monto a mano, precio del registro, simulación, validación, grabado, chequera en 390 px y vuelta después de una baja.');
  } finally {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
    await pool.end?.();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
