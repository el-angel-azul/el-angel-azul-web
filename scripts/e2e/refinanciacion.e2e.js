require('../helpers/sin-secretos');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ATENCION_USERS:'agente1',EAA_AGENTE1_PASSWORD:'Prueba-local-atencion-42',EAA_AGENTE3_PASSWORD:'Prueba-local-administracion-42',
  EAA_ADMIN_PASSWORD:'Prueba-local-refinanciacion-42'
});
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const {seedStudentDemo}=require('../helpers/demo-estudiantil');
const db=require('../../lib/db');
const {createAppServer}=require('../../server');
const {crearCuentaAdministracion,cambiarCuenta}=require('../helpers/cuenta-administracion');

async function run(){
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('../helpers/postgres-local').crearPostgresLocal()
    : await crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  let browser;
  try {
    await seedStudentDemo(pool);
    await crearCuentaAdministracion(pool,'agente3');
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
    const errors=[];
    async function session(username,password) {
      const context=await browser.newContext({viewport:{width:390,height:844}});
      await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      const login=await context.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username,password}});
      assert.equal(login.status(),200);
      const page=await context.newPage();
      page.setDefaultTimeout(8000);
      page.on('pageerror',error=>errors.push(error.message));
      return page;
    }

    const {rows:[passenger]}=await pool.query("select p.id from pasajeros p join personas pe on pe.id=p.persona_id where pe.nombre='Lucía'");
    const path=origin+'/admin/#/admin/atencion?vista=pasajeros&seccion=refinanciaciones&id='+passenger.id;
    const attention=await session('agente1',process.env.EAA_AGENTE1_PASSWORD);
    await attention.goto(path);
    const create=attention.locator('[data-request-refinancing]');
    await attention.getByRole('link',{name:'Refinanciación',exact:true}).waitFor();
    await attention.waitForLoadState('networkidle');
    assert.equal(await create.count(),0,'Atención consulta las refinanciaciones sin poder pedirlas');
    await cambiarCuenta(attention,origin,'agente3');
    await create.getByLabel('Motivo conversado con la familia').fill('La familia solicita distribuir el saldo en seis cuotas.');
    await create.getByRole('button',{name:'Registrar solicitud'}).click();
    await attention.locator('summary').filter({hasText:'Pendiente de decisión'}).waitFor();
    await cambiarCuenta(attention,origin,'agente1');
    await attention.locator('summary').filter({hasText:'Pendiente de decisión'}).waitFor();
    assert.equal(await attention.locator('[data-decide-refinancing]').count(),0);

    const admin=await session('admin',process.env.EAA_ADMIN_PASSWORD);
    const start=origin+'/admin/#/admin?vista=resumen';
    const toDecide=admin.getByRole('link',{name:'Refinanciaciones por decidir'});
    const toApply=admin.getByRole('link',{name:'Refinanciaciones por aplicar'});
    const count=(locator,value)=>locator.locator('..').getByText(String(value),{exact:true}).waitFor();
    await admin.goto(start);
    await count(toDecide,1);
    await count(toApply,0);
    await toDecide.click();
    await admin.getByRole('link',{name:'Abrir solicitud'}).click();
    const decision=admin.locator('[data-decide-refinancing]');
    async function authorize(expected) {
      await decision.locator('[name=estado]').selectOption('autorizada');
      const plan=decision.locator('[name=planId]');
      await plan.selectOption({label:await plan.locator('option').filter({hasText:'6 cuotas'}).textContent()});
      await decision.locator('[data-refinancing-preview]').getByText('Nuevo saldo propuesto',{exact:true}).waitFor();
      assert.match(await decision.locator('[data-refinancing-preview]').innerText(),expected);
      await decision.locator('[name=autoridad]').fill('Dueño ficticio');
      await decision.locator('[name=decision]').fill('Autorizó el plan de seis cuotas.');
      await decision.getByRole('checkbox').check();
      await decision.getByRole('button',{name:'Guardar decisión'}).click();

    }
    // Un plan con cuotas que ya vencieron y el pago no cubre se avisa antes de autorizar.
    const offerRoute='**/api/admin/atencion/pasajeros/*/refinanciaciones';
    await admin.route(offerRoute,async route=>{
      const response=await route.fetch();
      const body=await response.json();
      body.oferta.pagado_centavos='0';
      for(const plan of body.oferta.planes) plan.cronograma[0].vencimiento='2020-01-10';
      await route.fulfill({response,json:body});
    });
    await admin.reload();
    await decision.locator('[name=estado]').selectOption('autorizada');
    await decision.locator('[name=planId]').selectOption({index:1});
    await decision.getByText(/\d+ de las \d+ cuotas de este plan ya venci/).waitFor();
    await admin.unroute(offerRoute);
    await admin.reload();
    await authorize(/813[.\s]000/);
    await admin.locator('[data-apply-refinancing]').waitFor();
    await admin.goto(start);
    await count(toDecide,0);
    await count(toApply,1);
    await toApply.click();
    await admin.getByRole('link',{name:'Abrir solicitud'}).click();

    const apply=admin.locator('[data-apply-refinancing]');
    await apply.getByRole('checkbox').waitFor();
    await attention.reload();
    await attention.getByText('Propuesta autorizada pendiente de aplicar.').waitFor();
    await attention.getByText(/Decisión registrada por admin el/).waitFor();
    const termsToggle=attention.getByText('Ver condiciones y cuotas autorizadas',{exact:true});
    await termsToggle.click();
    const authorizedTerms=termsToggle.locator('..');
    assert.equal(await authorizedTerms.locator('tbody tr').count(),6);
    await authorizedTerms.getByRole('row').filter({hasText:'Cuota 1'})
      .getByRole('cell',{name:/268[.\s]000/}).waitFor();
    assert.equal(await attention.locator('[data-apply-refinancing]').count(),0);
    await require('../../lib/payments-ledger').create({
      id:require('node:crypto').randomUUID(),pasajeroId:passenger.id,fecha:'2027-08-02',
      medio:'efectivo',monto:'20',concepto:'Cobro ficticio durante la autorización'
    },'admin');
    await apply.getByRole('checkbox').check();
    await apply.getByRole('button',{name:'Aplicar refinanciación'}).click();
    await admin.getByRole('status').filter({hasText:'La cuenta cambió después de la autorización.'}).waitFor();
    assert.equal(await apply.count(),0);
    await admin.getByText('Preparar una nueva autorización',{exact:true}).click();
    const replacement=admin.locator('[data-replace-refinancing]');
    await replacement.locator('[name=motivo]').fill('La familia pagó después de la primera autorización.');
    await replacement.getByRole('checkbox').check();
    await replacement.getByRole('button',{name:'Crear solicitud de revisión'}).click();
    await authorize(/812[.\s]980/);
    await apply.getByRole('checkbox').check();
    await apply.getByRole('button',{name:'Aplicar refinanciación'}).click();
    await admin.getByRole('link',{name:'Ver chequera vigente'}).waitFor();

    await attention.reload();
    await attention.getByRole('heading',{name:'Chequeras anteriores'}).waitFor();
    const previous=attention.locator('details').filter({has:attention.locator('summary').filter({hasText:'Versión 1 · 2 cuotas'})});
    await previous.locator('summary').click();
    await previous.getByRole('cell',{name:/675[.\s]000/}).first().waitFor();
    await attention.getByRole('link',{name:'Ver chequera vigente'}).click();
    const current=attention.locator('[data-chequera]');
    await current.getByText('Refinanciada · versión 2').waitFor();
    assert.equal(await current.locator('tbody tr').count(),6);
    assert.match(await current.innerText(),/812[.\s]980/);
    const ready=attention.waitForEvent('download');
    await current.getByRole('button',{name:'Exportar cuenta individual en CSV'}).click();
    const download=await ready;
    assert.equal(download.suggestedFilename(),'cuenta-individual.csv');
    const csv=fs.readFileSync(await download.path(),'utf8');
    assert.match(csv,/"675020,00";"812980,00";"0,00";"0,00";"2"/);
    assert.match(csv,/"Crédito de pagos anteriores";"Imputación directa"/);
    assert.match(csv,/"248000,00";"0,00";"Pagada";"248000,00";"0,00"/);
    const carried=csv.split('\r\n').filter(line=>/;"Sí";"[0-9,]+";"0,00";""$/.test(line));
    assert.equal(carried.length,2);
    assert.ok(carried.every(line=>/;"";"";"Sí";"[0-9,]+";"0,00";""$/.test(line)));
    assert.ok(carried.some(line=>line.includes('Cobro ficticio cuota 1')&&line.endsWith(';"675000,00";"0,00";""')));
    assert.ok(carried.some(line=>line.includes('Cobro ficticio durante la autorización')&&line.endsWith(';"20,00";"0,00";""')));

    assert.equal((await pool.query('select count(*)::int as n from pagos_manuales where pasajero_id=$1',[passenger.id])).rows[0].n,2);
    await admin.goto(start);
    await count(toDecide,0);
    await count(toApply,0);
    await admin.getByRole('link',{name:'Refinanciación · Aplicada',exact:true}).click();
    await admin.getByRole('link',{name:'Ver chequera vigente'}).waitFor();
    const pdfReady=admin.waitForEvent('download');
    const financingPdf=admin.getByRole('link',{name:'Descargar constancia de refinanciación'});
    await financingPdf.click();
    const refinancingDownload=await pdfReady;
    assert.equal(refinancingDownload.suggestedFilename(),'refinanciacion-v2.pdf');
    const bytes=require('node:fs').readFileSync(await refinancingDownload.path());
    assert.equal((await require('pdf-lib').PDFDocument.load(bytes)).getTitle(),'Constancia de refinanciación aplicada');
    const href=await financingPdf.getAttribute('href');
    const other=href.replace(passenger.id,require('node:crypto').randomUUID());
    assert.equal((await admin.context().request.get(origin+other)).status(),404);
    if(process.env.E2E_SCREENSHOTS) require('node:fs').writeFileSync(process.env.E2E_SCREENSHOTS+'/refinanciacion-v2.pdf',bytes);

    assert.deepEqual(errors,[]);
    console.log('ok | El cobro posterior exige renovar la autorización y ambos cobros quedan en la chequera conciliada');
  } finally {
    await browser?.close();
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
