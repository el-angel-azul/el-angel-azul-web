// Turno presencial compartido por las dos unidades, con datos ficticios.
require('../helpers/sin-secretos');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-local-admin-caja-42',EAA_CAJA_USERS:'agente4',EAA_AGENTE4_PASSWORD:'Prueba-local-caja-42',
  EAA_OPERACIONES_USERS:'agente5',EAA_AGENTE5_PASSWORD:'Prueba-local-operaciones-42',
  EAA_AGENTE1_PASSWORD:'Prueba-local-agencia-42'
});
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const {pasarTurnosAlDiaAnterior}=require('../helpers/adulterar');
const {seedStudentDemo}=require('../helpers/demo-estudiantil');
const db=require('../../lib/db');
const {createAppServer}=require('../../server');

async function run() {
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('../helpers/postgres-local').crearPostgresLocal()
    : await crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  let browser;
  try {
    await seedStudentDemo(pool,{withDeparture:true,withDelinquency:true});
    const phoneSeed=await pool.query(`update responsables set telefono='+54 (379) 555-1234'
      where regexp_replace(cuil_cuit,'[^0-9]','','g')='20123456786'`);
    assert.equal(phoneSeed.rowCount,1);
    const {rows:[catalogPackage]}=await pool.query(`insert into viajes(categoria,destino,titulo,estado,fecha_salida)
      values('turismo','Iguazú','Escapada de catálogo ficticia','activo',current_date+30) returning id`);
    await pool.query("insert into viajes_turismo_detalle(viaje_id,precio_valor,moneda) values($1,85,'ARS')",[catalogPackage.id]);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
    const context=await browser.newContext({viewport:{width:390,height:844}});
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const login=await context.request.post(origin+'/api/admin/login',{
      headers:{Origin:origin},data:{username:'agente4',password:process.env.EAA_AGENTE4_PASSWORD}
    });
    assert.equal(login.status(),200);
    assert.equal((await context.request.get(origin+'/api/admin/finanzas/cartera')).status(),403);
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const desk=page.locator('[data-cash-desk]');
    const client=page.locator('[data-cash-client]');
    await page.goto(origin+'/admin/#/admin/caja');
    const searchPath=url=>url.pathname==='/api/admin/caja/pasajeros'&&url.searchParams.has('q');
    const failedSearch=route=>route.fulfill({status:503,json:{error:'Búsqueda ficticia no disponible'}});
    await page.route(searchPath,failedSearch);
    await client.getByRole('searchbox').fill('20-12345678-6');
    await client.getByRole('button',{name:'Buscar'}).click();
    await client.getByRole('alert').filter({hasText:'Búsqueda ficticia no disponible'}).waitFor();
    await page.unroute(searchPath,failedSearch);
    await client.getByRole('button',{name:'Volver a consultar'}).click();
    assert.equal(await client.getByRole('searchbox').inputValue(),'20-12345678-6');
    await client.getByRole('link',{name:/Lucía/}).waitFor();
    assert.equal(await client.getByRole('link',{name:/Demo Villa Carlos Paz/}).count(),3);
    const tutorPhone='+54 379 555 1234';
    await client.getByRole('searchbox',{name:/teléfono/}).fill(tutorPhone);
    const phoneResults=page.waitForResponse(response=>searchPath(new URL(response.url()))&&
      new URL(response.url()).searchParams.get('q')===tutorPhone);
    await client.getByRole('button',{name:'Buscar'}).click();
    assert.equal((await phoneResults).status(),200);
    await client.getByRole('link',{name:/Lucía/}).waitFor();
    await client.getByRole('link',{name:/Bruno/}).waitFor();
    assert.equal(await client.getByRole('link',{name:/Demo Villa Carlos Paz/}).count(),3);
    const oldQuery='20-12345678-6';
    const oldSearch=url=>searchPath(url)&&url.searchParams.get('q')===oldQuery;
    let releaseOldSearch;
    const gate=new Promise(resolve=>{releaseOldSearch=resolve;});
    await page.route(oldSearch,async route=>{
      const response=await route.fetch();
      await gate;
      await route.fulfill({response});
    });
    await client.getByRole('searchbox').fill(oldQuery);
    await client.getByRole('button',{name:'Buscar'}).click();
    await client.getByText('Buscando pasajeros…',{exact:true}).waitFor();
    await client.getByRole('searchbox').fill('66727-01');
    await client.getByRole('button',{name:'Buscar'}).click();
    await client.getByRole('link',{name:/Bruno/}).waitFor({state:'hidden'});
    await client.getByRole('link',{name:/Lucía/}).waitFor();
    assert.equal(await client.getByRole('link',{name:/Demo Villa Carlos Paz/}).count(),1);
    const oldResponse=page.waitForResponse(response=>oldSearch(new URL(response.url())));
    releaseOldSearch();
    assert.equal((await oldResponse).status(),200);
    assert.equal(await client.getByRole('searchbox').inputValue(),'66727-01');
    assert.equal(await client.getByRole('link',{name:/Demo Villa Carlos Paz/}).count(),1);
    await page.unroute(oldSearch);
    const displayName=await client.getByRole('link',{name:/Lucía/}).innerText();
    await client.getByRole('searchbox').fill(displayName);
    await client.getByRole('button',{name:'Buscar'}).click();
    await page.waitForURL(url=>new URLSearchParams(url.hash.split('?')[1]).get('q')===displayName);
    await client.getByRole('link',{name:displayName,exact:true}).waitFor();
    await client.getByText(/Colegio ficticio Villa Carlos Paz 6° A · Villa Carlos Paz Primaria 2027 · 66727-01/).waitFor();
    const studentDetail=url=>/^\/api\/admin\/caja\/pasajeros\/[a-f0-9-]+$/i.test(url.pathname);
    const failedDetail=route=>route.fulfill({status:503,json:{error:'Cuenta ficticia no disponible'}});
    await page.route(studentDetail,failedDetail);
    await client.getByRole('link',{name:/Lucía/}).click();
    await client.getByRole('alert').filter({hasText:'Cuenta ficticia no disponible'}).waitFor();
    await page.unroute(studentDetail,failedDetail);
    await client.getByRole('button',{name:'Volver a consultar'}).click();
    const collection=client.locator('[data-collect]');
    await collection.waitFor();
    await client.getByText(/Documento .* · Colegio ficticio Villa Carlos Paz 6° A · Contrato 66727-01/).waitFor();
    assert.equal(await collection.getByRole('button').isDisabled(),true);
    assert.equal(await client.getByRole('link',{name:'Ver ficha del pasajero'}).count(),0);

    const opening=desk.locator('[data-cash-action="/abrir"]');
    const openingEndpoint=origin+'/api/admin/caja/abrir';
    const loseOpeningResponse=async route=>{
      assert.equal((await route.fetch()).status(),200);
      await route.abort();
    };
    await page.route(openingEndpoint,loseOpeningResponse,{times:1});
    await opening.locator('[name="conteo"]').fill('ARS 1000');
    await opening.getByRole('button',{name:'Abrir Caja'}).click();
    await opening.getByRole('alert').filter({hasText:/\S/}).waitFor();
    assert.equal(await opening.locator('[name="conteo"]').inputValue(),'ARS 1000');
    await opening.getByRole('button',{name:'Abrir Caja'}).click();
    await desk.getByText('Caja abierta.',{exact:true}).waitFor();
    const {rows:[openingCount]}=await pool.query(`select
      (select count(*)::int from caja_sesiones) as turnos,
      (select count(*)::int from eventos_administrativos where entidad='caja' and accion='abrir') as aperturas`);
    assert.deepEqual(openingCount,{turnos:1,aperturas:1});
    assert.equal(await collection.getByRole('button').isEnabled(),true);
    await collection.getByLabel('Importe recibido').fill('100');
    await collection.getByLabel('Concepto').fill('Cobro presencial ficticio');
    await collection.getByLabel('Referencia').fill('REC-EST-01');
    await page.route(studentDetail,failedDetail);
    const charge=url=>url.pathname.endsWith('/cobrar');
    let releaseResponse;
    const pausedResponse=new Promise(resolve=>{releaseResponse=resolve;});
    const lostConfirmation=async route=>{
      assert.equal((await route.fetch()).status(),201);
      await pausedResponse;
      await route.abort();
    };
    await page.route(charge,lostConfirmation);
    await collection.getByRole('button',{name:'Guardar'}).click();
    try {
      assert.equal(await collection.getByLabel('Importe recibido').isDisabled(),true);
      assert.equal(await collection.getByLabel('Referencia').isDisabled(),true);
    } finally {
      releaseResponse();
    }
    await collection.getByRole('alert').getByText(/No recibimos la confirmación/).waitFor();
    assert.equal(await collection.getByLabel('Importe recibido').inputValue(),'100');
    assert.equal(await collection.getByLabel('Referencia').inputValue(),'REC-EST-01');
    await page.unroute(charge,lostConfirmation);


    await collection.getByRole('button',{name:'Guardar'}).click();
    const receipt=client.getByRole('status').getByRole('link',{name:'Descargar comprobante'});
    await receipt.waitFor();
    const downloaded=page.waitForEvent('download');
    await receipt.click();
    const pdf=await downloaded;
    const studentMovement=pdf.suggestedFilename().match(/^comprobante-([a-f0-9-]+)\.pdf$/i)[1];
    assert.equal(fs.readFileSync(await pdf.path()).subarray(0,5).toString(),'%PDF-');
    assert.equal(await collection.getByLabel('Importe recibido').inputValue(),'');
    assert.equal(await collection.getByRole('button').isDisabled(),true);
    await page.unroute(studentDetail,failedDetail);
    await client.getByRole('button',{name:'Actualizar cuenta'}).click();
    await client.getByText(/Cobro presencial ficticio.*Confirmado/).waitFor();
    assert.equal(await client.getByText(/Cobro presencial ficticio.*Confirmado/).count(),1);
    const {rows:[{movimientos}]}=await pool.query("select count(*)::int as movimientos from pagos_manuales where referencia='REC-EST-01'");
    assert.equal(movimientos,1);

    const recorded=client.locator('details').filter({hasText:'Cobro presencial ficticio'});
    await recorded.locator('summary').click();
    await recorded.getByText('Movimiento: '+studentMovement+' · Ref. REC-EST-01',{exact:true}).waitFor();
    await recorded.getByText(/Registró: agente4 · /).waitFor();


    console.log('ok | Estudiantil: búsqueda, bloqueo con Caja cerrada, cobro y recibo');

    await collection.getByLabel('Importe recibido').fill('20');
    await collection.getByLabel('Concepto').fill('Cobro ficticio a corregir');
    await collection.getByRole('button',{name:'Guardar'}).click();
    const wrong=client.locator('details').filter({hasText:'Cobro ficticio a corregir'});
    await wrong.locator('summary').click();
    const annul=wrong.locator('[data-annul]');
    await annul.getByLabel('Motivo').fill('Importe de prueba cargado por error');
    await page.route(studentDetail,failedDetail);
    await annul.getByRole('button',{name:'Confirmar anulación',exact:true}).click();
    await client.getByRole('status').getByText(/Registro anulado.*No pudimos actualizar/).waitFor();
    assert.equal(await collection.getByRole('button').isDisabled(),true);
    await page.unroute(studentDetail,failedDetail);
    await client.getByRole('button',{name:'Actualizar cuenta'}).click();
    await wrong.locator('summary').filter({hasText:'Anulado'}).waitFor();
    await wrong.locator('summary').click();
    await wrong.getByText(/Importe de prueba cargado por error.*agente4/).waitFor();
    assert.equal(await wrong.locator('[data-annul]').count(),0);
    const openCash=desk.getByRole('table',{name:'Efectivo del turno'});
    assert.deepEqual(await openCash.getByRole('row').filter({hasText:'ARS'}).getByRole('cell').allTextContents(),['1.000,00','1.100,00']);
    console.log('ok | La anulación en turno abierto descuenta el cobro y conserva el registro');

    const tourismEndpoint=origin+'/api/admin/caja/turismo?*';
    const failHistory=route=>route.fulfill({status:503,json:{error:'Historial ficticio no disponible'}});
    await page.route(tourismEndpoint,failHistory);
    await page.getByRole('navigation',{name:'Cobranzas'}).getByRole('link',{name:'Turismo tradicional'}).click();
    await client.getByRole('alert').filter({hasText:'Historial ficticio no disponible'}).waitFor();
    await page.unroute(tourismEndpoint,failHistory);
    await client.getByRole('button',{name:'Volver a consultar'}).click();
    const tourism=client.locator('[data-tourism-payment]');
    const packageChoice=tourism.locator('[name=paqueteId]');
    const todayInCordoba=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Cordoba',dateStyle:'short'}).format(new Date());
    assert.equal(await tourism.locator('[name=fecha]').inputValue(),todayInCordoba);
    await packageChoice.locator('option').filter({hasText:/Escapada de catálogo ficticia · Iguazú ·/}).waitFor({state:'attached'});
    const tourismCharge=origin+'/api/admin/caja/turismo';
    const lostTourismConfirmation=async route=>{
      assert.equal((await route.fetch()).status(),201);
      await route.abort();
    };
    for (const [tipo,medio,monto] of [['sena','mercado_pago','35'],['total','qr','85']]) {
      await packageChoice.selectOption(catalogPackage.id);
      await tourism.getByText('Precio de catálogo por persona desde ARS 85,00. Ingresá el importe recibido.',{exact:true}).waitFor();
      assert.equal(await tourism.getByLabel('Importe recibido').inputValue(),'');
      assert.equal(await tourism.getByLabel('Descripción del paquete').isVisible(),false);
      await tourism.locator('[name=tipo]').selectOption(tipo);
      await tourism.locator('[name=cliente]').fill('Cliente López ficticio');
      await tourism.getByLabel('Importe recibido').fill(monto);
      await tourism.getByLabel('Medio de pago').selectOption(medio);
      if (tipo==='total') {
        await page.route(tourismCharge,lostTourismConfirmation);
        await tourism.getByRole('button',{name:'Guardar cobro'}).click();
        await tourism.getByRole('alert').filter({hasText:/\S/}).waitFor();
        assert.equal(await tourism.getByLabel('Importe recibido').inputValue(),monto);
        assert.equal(await packageChoice.inputValue(),catalogPackage.id);
        await page.unroute(tourismCharge,lostTourismConfirmation);
      }
      if (tipo==='sena') await page.route(tourismEndpoint,failHistory);
      await tourism.getByRole('button',{name:'Guardar cobro'}).click();
      await client.getByText('Cobro guardado.',{exact:true}).waitFor();
      if (tipo==='sena') {
        await client.getByText('Historial ficticio no disponible',{exact:true}).waitFor();
        assert.equal(await tourism.getByLabel('Importe recibido').inputValue(),'');
        assert.equal(await tourism.getByRole('alert').textContent(),'');
        await page.unroute(tourismEndpoint,failHistory);
        await client.getByRole('button',{name:'Volver a consultar'}).click();
        await client.getByRole('row').filter({hasText:'Escapada de catálogo ficticia'}).waitFor();
      }
    }
    const {rows:catalogPayments}=await pool.query(`select tipo_cobro_turismo as tipo,medio,monto_centavos::text as monto,
      paquete_turismo as titulo from pagos_manuales where paquete_turismo_id=$1 order by tipo`,[catalogPackage.id]);
    assert.deepEqual(catalogPayments,[
      {tipo:'sena',medio:'mercado_pago',monto:'3500',titulo:'Escapada de catálogo ficticia'},
      {tipo:'total',medio:'qr',monto:'8500',titulo:'Escapada de catálogo ficticia'}
    ]);
    await desk.getByText('Mercado Pago · ARS 35,00',{exact:true}).waitFor();
    await desk.getByText('QR de otro proveedor · ARS 85,00',{exact:true}).waitFor();
    await tourism.getByLabel('Descripción del paquete').fill('Escapada ficticia de mostrador');
    await tourism.getByLabel('Referencia (opcional)').fill('REC-TUR-11');
    await tourism.getByLabel('Código de moneda').fill('USD');
    await tourism.getByLabel('Importe recibido').fill('10');
    await tourism.getByLabel('Cotización en pesos por unidad').fill('1000');
    await tourism.getByText('Equivalente en pesos: ARS 10.000,00',{exact:true}).waitFor();
    const confirmedRate=tourism.getByLabel('Confirmo la cotización acordada con el dueño');
    await confirmedRate.check();
    await tourism.getByLabel('Cotización en pesos por unidad').fill('1000,500001');
    await tourism.getByText('Equivalente en pesos: ARS 10.005,00',{exact:true}).waitFor();
    assert.equal(await confirmedRate.isChecked(),false);
    await tourism.getByLabel('Cotización en pesos por unidad').fill('1000');
    await confirmedRate.check();
    await tourism.getByLabel('Medio de pago').selectOption('efectivo');
    await tourism.getByRole('button',{name:'Guardar cobro'}).click();
    await client.getByText('Cobro guardado.',{exact:true}).waitFor();
    const cashCounts=desk.getByRole('table',{name:'Efectivo del turno'});
    const usd=cashCounts.getByRole('row').filter({hasText:'USD'});
    await usd.getByRole('cell',{name:'10,00',exact:true}).waitFor();
    assert.deepEqual(await usd.getByRole('cell').allTextContents(),['0,00','10,00']);
    const history=client.getByRole('region',{name:'Historial de Turismo'});
    await history.getByText('Clientes con cobros registrados',{exact:true}).click();
    await history.getByRole('button',{name:'Cliente López ficticio',exact:true}).click();
    await history.getByRole('button',{name:'Quitar filtro de cliente'}).waitFor();
    assert.equal(await history.getByRole('row').filter({hasText:'Escapada de catálogo ficticia'}).count(),2);
    await history.getByText('Cobros confirmados por paquete',{exact:true}).click();
    const byPackage=history.getByRole('table',{name:'Importes recibidos por paquete'});
    const packageRow=byPackage.getByRole('row').filter({hasText:'Escapada de catálogo ficticia'});
    assert.deepEqual(await packageRow.getByRole('cell').allTextContents(),
      ['Escapada de catálogo ficticia','ARS','2','35,00','85,00']);
    assert.equal(await history.getByRole('row').filter({hasText:'Escapada ficticia de mostrador'}).count(),0);
    await history.getByRole('button',{name:'Quitar filtro de cliente'}).click();
    await history.getByRole('row').filter({hasText:'Escapada ficticia de mostrador'}).waitFor();
    const filter=history.locator('[data-tourism-filter]');
    await tourism.getByLabel('Descripción del paquete').fill('Borrador de otra venta ficticia');
    await filter.getByRole('searchbox').fill('Lopez');
    await filter.getByRole('button',{name:'Buscar cobros'}).click();
    await history.getByRole('row').filter({hasText:'Escapada ficticia de mostrador'}).waitFor({state:'hidden'});
    const lopezRows=history.getByRole('row').filter({hasText:'Cliente López ficticio'});
    await lopezRows.nth(1).waitFor();
    assert.equal(await lopezRows.count(),2);
    await filter.getByRole('searchbox').fill('no coincide');
    await filter.getByRole('button',{name:'Buscar cobros'}).click();
    await history.getByText('No hay cobros con estos filtros.').waitFor();
    assert.equal(await tourism.getByLabel('Descripción del paquete').inputValue(),'Borrador de otra venta ficticia');
    await filter.getByRole('searchbox').fill('REC-TUR-11');
    await filter.getByLabel('Tipo',{exact:true}).selectOption('sena');
    await filter.getByRole('button',{name:'Buscar cobros'}).click();
    await history.getByRole('row').filter({hasText:'Escapada ficticia de mostrador'}).waitFor();
    await history.getByText('Referencia: REC-TUR-11',{exact:true}).waitFor();
    await history.getByRole('row').filter({hasText:'REC-TUR-11'}).getByText(/Registró: agente4 · /).waitFor();
    const summary=history.getByRole('table',{name:'Cobros confirmados de todos los resultados'});
    await summary.getByRole('row').filter({hasText:'USD'}).getByRole('cell',{name:'10,00',exact:true}).waitFor();
    const tourismRow=history.getByRole('row').filter({hasText:'Escapada ficticia de mostrador'});
    await filter.getByLabel('Medio de pago',{exact:true}).selectOption('qr');
    await filter.getByRole('searchbox').fill('');
    await filter.getByLabel('Tipo',{exact:true}).selectOption('');
    await filter.getByLabel('Moneda recibida').fill('ARS');
    await filter.getByRole('button',{name:'Buscar cobros'}).click();
    const qr=history.getByRole('row').filter({hasText:'QR de otro proveedor'});
    await qr.getByText('Escapada de catálogo ficticia').waitFor();
    assert.equal(await tourismRow.count(),0);
    await summary.getByRole('row').filter({hasText:'Pago total'}).getByRole('cell',{name:'85,00',exact:true}).waitFor();
    await filter.getByLabel('Medio de pago',{exact:true}).selectOption('efectivo');
    await filter.getByLabel('Moneda recibida').fill('USD');
    await filter.getByRole('button',{name:'Buscar cobros'}).click();
    await tourismRow.waitFor();
    const tourismReceipt=await tourismRow.getByRole('link',{name:'Descargar comprobante'}).getAttribute('href');
    const movement=tourismReceipt.split('/').at(-2);
    await filter.getByRole('searchbox').fill('Movimiento: '+movement);
    await filter.getByRole('button',{name:'Buscar cobros'}).click();
    await tourismRow.getByText('Movimiento: '+movement,{exact:true}).waitFor();
    assert.equal(await tourismRow.count(),1);
    console.log('ok | Turismo: seña en dólares y búsqueda que conserva el borrador');

    const expense=desk.locator('[data-cash-action="/egreso"]');
    await expense.getByLabel('Moneda').selectOption('ARS');
    await expense.getByLabel('Tipo de egreso').selectOption('retiro');
    await expense.getByLabel('Importe').fill('30');
    await expense.getByLabel('Concepto').fill('Entrega ficticia de efectivo');
    await expense.getByLabel('Referencia o número de comprobante (opcional)').fill('REC-FICTICIO-011');
    const expenseEndpoint=origin+'/api/admin/caja/egreso';
    await page.route(expenseEndpoint,async route=>{
      assert.equal((await route.fetch()).status(),200);
      await route.abort();
    },{times:1});
    await expense.getByRole('button',{name:'Guardar egreso'}).click();
    await expense.getByRole('alert').filter({hasText:/\S/}).waitFor();
    assert.equal(await expense.getByLabel('Tipo de egreso').inputValue(),'retiro');
    assert.equal(await expense.getByLabel('Importe').inputValue(),'30');
    assert.equal(await expense.getByLabel('Concepto').inputValue(),'Entrega ficticia de efectivo');
    await expense.getByRole('button',{name:'Guardar egreso'}).click();
    await desk.getByText('Egreso guardado.',{exact:true}).waitFor();
    const activeExpense=desk.getByRole('listitem').filter({hasText:'Entrega ficticia de efectivo'});
    const expenseMovement=await activeExpense.getByText(/^Movimiento: /).innerText();
    assert.match(expenseMovement,/^Movimiento: [a-f0-9-]{36}$/i);
    const closing=desk.locator('[data-cash-action="/cerrar"]');
    await closing.locator('[name="conteo"]').fill('ARS 1069');
    await closing.getByRole('status').getByText(/ARS faltante 1,00.*Falta contar USD/).waitFor();
    await closing.getByRole('button',{name:'Confirmar cierre'}).click();
    await closing.getByRole('alert').getByText('Contá el efectivo en todas las monedas de la caja.').waitFor();
    await closing.locator('[name="conteo"]').fill('ARS 1069\nUSD 10');
    await closing.getByRole('status').getByText(/ARS faltante 1,00.*USD sin diferencia/).waitFor();
    await closing.getByLabel('Observación del cierre (opcional)').fill('= Faltante ficticio de un peso al contar.');
    const previousForm=await closing.elementHandle();
    await desk.getByRole('button',{name:'Actualizar Caja',exact:true}).click();
    await previousForm.waitForElementState('hidden');
    assert.equal(await closing.locator('[name="conteo"]').inputValue(),'ARS 1069\nUSD 10');
    assert.equal(await closing.getByLabel('Observación del cierre (opcional)').inputValue(),'= Faltante ficticio de un peso al contar.');
    await closing.getByRole('status').getByText(/ARS faltante 1,00.*USD sin diferencia/).waitFor();
    await page.route(origin+'/api/admin/caja/cerrar',async route=>{
      const rejected=await route.fetch({postData:{...route.request().postDataJSON(),revisionArqueo:'revision-vencida'}});
      assert.equal(rejected.status(),409);
      await route.fulfill({response:rejected});
    },{times:1});
    await closing.getByRole('button',{name:'Confirmar cierre'}).click();
    await desk.getByRole('status').getByText(/El efectivo esperado cambió/).waitFor();
    assert.equal(await closing.locator('[name="conteo"]').inputValue(),'ARS 1069\nUSD 10');
    assert.equal(await closing.getByLabel('Observación del cierre (opcional)').inputValue(),'= Faltante ficticio de un peso al contar.');
    const closingHistoryEndpoint=origin+'/api/admin/caja/cierres?*';
    const failedClosingHistory=route=>route.fulfill({status:503,json:{error:'Cierres temporalmente no disponibles'}});
    await page.route(closingHistoryEndpoint,failedClosingHistory);
    await page.route(origin+'/api/admin/caja/cerrar',async route=>{
      assert.equal((await route.fetch()).status(),200);
      await route.abort();
    },{times:1});
    await closing.getByRole('button',{name:'Confirmar cierre'}).click();
    await closing.getByRole('alert').filter({hasText:/\S/}).waitFor();
    assert.equal(await closing.locator('[name="conteo"]').inputValue(),'ARS 1069\nUSD 10');
    assert.equal(await closing.getByLabel('Observación del cierre (opcional)').inputValue(),
      '= Faltante ficticio de un peso al contar.');
    await closing.getByRole('button',{name:'Confirmar cierre'}).click();
    await desk.getByRole('button',{name:'Abrir Caja'}).waitFor();
    await desk.locator('[data-cash-history][open]').waitFor();
    await desk.getByRole('alert').getByText('Cierres temporalmente no disponibles',{exact:true}).waitFor();
    await page.unroute(closingHistoryEndpoint,failedClosingHistory);
    await desk.getByRole('button',{name:'Reintentar consulta'}).click();
    await desk.getByText('Diferencias de efectivo por moneda',{exact:true}).waitFor();
    const {rows:[closingAudit]}=await pool.query(`
      select count(*)::int as cantidad from eventos_administrativos
      where entidad='caja' and accion='cerrar' and entidad_id=(
        select id from caja_sesiones where arqueo->>'observacion'='= Faltante ficticio de un peso al contar.'
      )`);
    assert.equal(closingAudit.cantidad,1);
    assert.equal((await pool.query(`select count(*)::int as cantidad
      from caja_egresos where concepto='Entrega ficticia de efectivo'`)).rows[0].cantidad,1);
    const cashHistory=desk.locator('[data-cash-history]');
    const searchClosings=async day=>{
      await cashHistory.getByLabel('Desde',{exact:true}).fill(day);
      await cashHistory.getByLabel('Hasta',{exact:true}).fill(day);
      const response=page.waitForResponse(result=>{
        const url=new URL(result.url());
        return url.pathname==='/api/admin/caja/cierres' &&
          url.searchParams.get('desde')===day && url.searchParams.get('hasta')===day;
      });
      await cashHistory.getByRole('button',{name:'Buscar cierres'}).click();
      const result=await response;
      assert.equal(result.status(),200);
      return result.json();
    };
    const tomorrow=new Date(todayInCordoba+'T12:00:00Z');
    tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
    const outside=await searchClosings(tomorrow.toISOString().slice(0,10));
    assert.deepEqual(outside.cierres,[]);
    assert.deepEqual(outside.resumen,[]);
    const currentDay=await searchClosings(todayInCordoba);
    assert.equal(currentDay.cierres.length,1);
    assert.deepEqual(currentDay.cierres[0].arqueo.diferencia,{ARS:'-100',USD:'0'});
    const expensesARS=currentDay.resumen.find(row=>row.moneda==='ARS'&&row.medio==='efectivo');
    assert.equal(expensesARS.egresos,'3000');
    assert.equal(expensesARS.retiros,'3000');
    const summaryTable=cashHistory.getByRole('table',{name:'Totales de los cierres del período',exact:true});
    await summaryTable.getByRole('columnheader',{name:'De los cuales, retiros',exact:true}).waitFor();
    const exportPromise=page.waitForEvent('download');
    await desk.getByRole('button',{name:'Descargar resumen de cierres en CSV'}).click();
    const exported=await exportPromise;
    assert.equal(exported.suggestedFilename(),'resumen-cierres-caja.csv');
    const summaryCsv=fs.readFileSync(await exported.path(),'utf8');
    assert.match(summaryCsv,/"Ingresos";"USD";"Efectivo";"";"10,00"/);
    assert.match(summaryCsv,/"Desglose de ingresos";"USD";"Efectivo";"";"10,00";"Turismo tradicional"/);
    assert.match(summaryCsv,/"Desglose de ingresos";"ARS";"Efectivo";"";"100,00";"Estudiantil"/);
    assert.ok(summaryCsv.includes(`"${todayInCordoba}";"${todayInCordoba}";"Ingresos"`));
    assert.match(summaryCsv,/"De los cuales, retiros";"ARS";"Efectivo";"";"30,00"/);
    assert.match(summaryCsv,/"Faltantes de efectivo";"ARS";"Efectivo";"1";"1,00"/);
    assert.doesNotMatch(summaryCsv,/Entrega ficticia de efectivo|REC-FICTICIO-011/);

    const shift=desk.locator('[data-cash-closed]').first();
    await desk.getByText('Ingresos por unidad del período',{exact:true}).click();
    await desk.getByRole('listitem').filter({hasText:/Turismo tradicional ·\s*Efectivo · USD 10,00/}).waitFor();
    await desk.getByText('Ingresos por unidad del período',{exact:true}).click();
    await shift.locator(':scope > summary').click();
    await shift.getByText('Observación del cierre · = Faltante ficticio de un peso al contar.',{exact:true}).waitFor();
    const expenseRecord=shift.getByRole('listitem').filter({hasText:'Entrega ficticia de efectivo'});
    assert.match(await expenseRecord.innerText(),/Retiro · Entrega ficticia de efectivo.*REC-FICTICIO-011.*agente4/s);
    await expenseRecord.getByText(expenseMovement,{exact:true}).waitFor();
    const ars=shift.getByRole('table',{name:'Arqueo del turno'}).getByRole('row').filter({hasText:'ARS'});
    assert.deepEqual(await ars.getByRole('cell').allTextContents(),['1.000,00','1.070,00','1.069,00','-1,00']);
    const shiftExport=page.waitForEvent('download');
    await shift.getByRole('button',{name:'Descargar arqueo del turno en CSV'}).click();
    const downloadedShift=await shiftExport;
    assert.match(downloadedShift.suggestedFilename(),/^arqueo-caja-[a-f0-9-]+\.csv$/i);
    const shiftCsv=fs.readFileSync(await downloadedShift.path(),'utf8');
    assert.match(shiftCsv,/"ARS";"1000,00";"1070,00";"1069,00";"-1,00"/);
    assert.match(shiftCsv,/"USD";"0,00";"10,00";"10,00";"0,00"/);
    assert.match(shiftCsv,/"Abierta por";"Cerrada por";"Observación del cierre"/);
    assert.match(shiftCsv,/"agente4";"agente4";"'= Faltante ficticio de un peso al contar\."/);
    await shift.getByText('Ingresos por unidad',{exact:true}).click();
    await shift.getByText(/Estudiantil ·\s*Efectivo · ARS 100,00/).waitFor();
    await shift.getByText(/Turismo tradicional ·\s*Efectivo · USD 10,00/).waitFor();


    await pool.query(`insert into caja_sesiones(id,abierta_en,abierta_por,inicial,cerrada_en,cerrada_por,arqueo)
      values(gen_random_uuid(),'2001-08-03 14:00Z','cajero-historico','{"ARS":"500"}','2001-08-03 15:00Z',
        'cajero-historico','{"ingresos":{},"devoluciones":"sin registro","contado":null,"diferencia":{"ARS":"sin registro"}}')`);
    const onlyDifferences=cashHistory.getByLabel('Solo cierres con diferencias');
    await onlyDifferences.check();
    const differenceReport=await searchClosings(todayInCordoba);
    assert.equal(differenceReport.cierres.length,1);
    assert.equal(differenceReport.cierres[0].arqueo.diferencia.ARS,'-100');
    const filteredDownload=page.waitForEvent('download');
    await cashHistory.getByRole('button',{name:'Descargar resumen de cierres en CSV'}).click();
    assert.match(fs.readFileSync(await (await filteredDownload).path(),'utf8'),/Filtro: solo cierres con diferencias/);
    const filteredLegacy=await searchClosings('2001-08-03');
    assert.equal(filteredLegacy.cierres.length,0);
    assert.equal(filteredLegacy.incompletos,0);
    await cashHistory.getByText('No hay cierres con diferencias para estas fechas.',{exact:true}).waitFor();
    await onlyDifferences.uncheck();
    const legacy=await searchClosings('2001-08-03');
    assert.equal(legacy.cierres.length,1);
    assert.equal(legacy.incompletos,1);
    await cashHistory.getByText(/Totales calculados.*Cierres con datos incompletos: 1/).waitFor();
    const legacySummary=page.waitForEvent('download');
    await cashHistory.getByRole('button',{name:'Descargar resumen de cierres en CSV'}).click();
    assert.match(fs.readFileSync(await (await legacySummary).path(),'utf8'),/"Cierres con datos incompletos";"";"";"1";""/);
    const legacyShift=cashHistory.locator('[data-cash-closed]').filter({hasText:'cajero-historico'});
    await legacyShift.locator('summary').click();
    await legacyShift.getByText('Sin registro de ingresos.',{exact:true}).waitFor();
    assert.deepEqual(await legacyShift.locator('tbody td').allTextContents(),['5,00','Sin registro','Sin registro','Sin registro']);
    const legacyDownload=page.waitForEvent('download');
    await legacyShift.getByRole('button',{name:'Descargar arqueo del turno en CSV'}).click();
    assert.match(fs.readFileSync(await (await legacyDownload).path(),'utf8'),/"ARS";"5,00";"";"";""/);
    await pool.query(`insert into caja_sesiones(id,abierta_en,abierta_por,inicial,cerrada_en,cerrada_por,arqueo)
      values(gen_random_uuid(),'2001-08-04 14:00Z','cajero-historico','{"ARS":"500"}','2001-08-04 15:00Z',
        'cajero-historico','{"ingresos":[],"egresos":[],"devoluciones":[],"esperado":{"ARS":"500"},"contado":{},"diferencia":{"ARS":"0"}}')`);
    const missingCount=await searchClosings('2001-08-04');
    assert.equal(missingCount.cierres.length,1);
    assert.equal(missingCount.incompletos,1);
    await cashHistory.getByText(/Cierres con datos incompletos: 1/).waitFor();
    await searchClosings(todayInCordoba);
    console.log('ok | El cierre histórico conserva sin registro los importes ausentes en pantalla y CSV');

    const {actual,historial}=await (await context.request.get(origin+'/api/admin/caja')).json();
    assert.equal(actual,null);
    assert.deepEqual(historial[0].arqueo.esperado,{ARS:'107000',USD:'1000'});
    assert.deepEqual(historial[0].arqueo.diferencia,{ARS:'-100',USD:'0'});
    console.log('ok | Egreso, conteo obligatorio por moneda, cierre y diferencia persistida');

    await page.getByRole('navigation',{name:'Cobranzas'}).getByRole('link',{name:'Estudiantil',exact:true}).click();
    await client.getByRole('heading',{name:'Buscar pasajero para cobrar'}).waitFor();
    await client.getByRole('searchbox').fill('Bruno');
    await client.getByRole('button',{name:'Buscar',exact:true}).click();
    await client.getByRole('link',{name:/Bruno/}).click();
    await client.getByText('Viaje suspendido por mora.',{exact:true}).waitFor();
    const operationsContext=await browser.newContext();
    await operationsContext.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    assert.equal((await operationsContext.request.post(origin+'/api/admin/login',{
      headers:{Origin:origin},data:{username:'agente5',password:process.env.EAA_AGENTE5_PASSWORD}
    })).status(),200);
    const {rows:[departure]}=await pool.query("select id from contingentes where nombre='Salida ficticia Villa Carlos Paz'");
    const operationsPage=await operationsContext.newPage();
    operationsPage.setDefaultTimeout(8000);
    await operationsPage.goto(origin+'/admin/#/admin/operaciones?salida='+departure.id);
    const bruno=operationsPage.locator('[data-departure-result]').getByRole('row').filter({hasText:'Bruno Demo Villa Carlos Paz'});
    await bruno.getByText('Bloqueado',{exact:true}).waitFor();
    await bruno.getByText('Debe resolverlo Caja',{exact:true}).waitFor();
    const due=client.getByRole('table',{name:'Cuotas pendientes'});
    const overdue=due.getByRole('row').filter({has:page.getByRole('rowheader',{name:'1 · Cuota 1',exact:true})});
    await overdue.getByRole('cell',{name:'Vencida',exact:true}).waitFor();
    assert.match(await overdue.innerText(),/268[.\s]000,00\s*Incluye.*20[.\s]000,00 de recargo.*268[.\s]000.*Vencida/s);

    assert.equal(await client.locator('[data-release]').count(),0);
    await pasarTurnosAlDiaAnterior(pool);
    await desk.locator('[data-cash-action="/abrir"] [name="conteo"]').fill('ARS 0');
    await desk.getByRole('button',{name:'Abrir Caja'}).click();
    await desk.getByText('Caja abierta.',{exact:true}).waitFor();
    await collection.getByRole('button',{name:'Usar total vencido en pesos'}).click();
    assert.equal(await collection.getByLabel('Importe recibido').inputValue(),'268000,00','incluye el recargo de la cuota');
    // Se registra a cuenta para probar la imputación posterior.
    for(const box of await collection.locator('[name=cuotaIds]:checked').all()) await box.uncheck();
    await collection.getByLabel('Importe recibido').fill('268000');
    await collection.getByLabel('Concepto').fill('Cuota vencida ficticia');
    await collection.getByRole('button',{name:'Guardar'}).click();
    await client.getByText('Cobro registrado.',{exact:false}).waitFor();
    await client.getByText('Viaje suspendido por mora.',{exact:true}).waitFor();
    const allocation=client.locator('[data-allocate]');
    await client.getByText(/Revisá e imputá los cobros registrados antes de volver a cobrar/).waitFor();
    // Agencia no entra a Caja ni consulta la plata de sus cuentas.
    const agencyContext=await browser.newContext();
    try {
      await agencyContext.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      assert.equal((await agencyContext.request.post(origin+'/api/admin/login',{
        headers:{Origin:origin},data:{username:'agente1',password:process.env.EAA_AGENTE1_PASSWORD}
      })).status(),200);
      const agencyPage=await agencyContext.newPage();agencyPage.setDefaultTimeout(8000);
      await agencyPage.goto(origin+'/admin/'+new URL(page.url()).hash);
      await agencyPage.waitForLoadState('networkidle');
      assert.equal(await agencyPage.locator('[data-cash-client]').count(),0);
      assert.equal((await agencyContext.request.get(origin+'/api/admin/caja')).status(),403);
      assert.ok(await client.locator('[data-allocate-quota]').count()>0);
    } finally {await agencyContext.close();}
    assert.equal(await collection.getByRole('button',{name:'Usar total vencido en pesos'}).count(),0);
    await overdue.getByRole('button',{name:'Imputar a la cuota 1',exact:true}).click();
    const amount=allocation.getByLabel('Importe en pesos');
    assert.equal(await amount.inputValue(),'268000,00');
    assert.equal(await amount.evaluate(node=>node===document.activeElement),true);
    assert.equal(await overdue.count(),1);
    await amount.fill('200000');
    await allocation.locator('[data-allocation-preview]').getByText(/Imputación parcial.*68[.\s]000/).waitFor();
    await allocation.getByRole('button',{name:'Guardar'}).click();
    await client.locator('.at-notice').filter({hasText:'Cobros sin imputar'}).getByText(/68[.\s]000/).waitFor();
    await overdue.getByRole('cell',{name:/^\$\s68[.\s]000/}).waitFor();
    const paymentDetail=client.locator('details').filter({hasText:'Cuota vencida ficticia'});
    await paymentDetail.locator('summary').click();
    await paymentDetail.getByRole('listitem').filter({hasText:/Chequera versión 1.*Cuota 1.*180[.\s]000/}).waitFor();
    await client.getByText('Viaje suspendido por mora.',{exact:true}).waitFor();
    await overdue.getByRole('button',{name:'Imputar a la cuota 1',exact:true}).click();
    assert.equal(await amount.inputValue(),'68000,00');
    await allocation.getByRole('button',{name:'Guardar'}).click();
    await client.getByText('Cuotas vencidas pagadas. Falta rehabilitar al pasajero para viajar.').waitFor();
    await operationsPage.reload();
    await bruno.getByText('Bloqueado',{exact:true}).waitFor();
    await bruno.getByText('Debe resolverlo Caja',{exact:true}).waitFor();
    assert.equal(await overdue.count(),0);
    await paymentDetail.locator('summary').click();
    await paymentDetail.getByRole('listitem').filter({hasText:/Chequera versión 1.*Cuota 1.*248[.\s]000/}).waitFor();
    assert.equal(await paymentDetail.getByRole('listitem').count(),1);
    const adminContext=await browser.newContext();
    await adminContext.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const adminLogin=await adminContext.request.post(origin+'/api/admin/login',{
      headers:{Origin:origin},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}
    });
    assert.equal(adminLogin.status(),200);
    const adminPage=await adminContext.newPage();
    await adminPage.goto(origin+'/admin/#/admin?vista=resumen');
    const differencesLink=adminPage.getByRole('link',{name:'Cierres de Caja con diferencias',exact:true});
    await differencesLink.locator('..').getByText('1',{exact:true}).waitFor();
    const filteredReport=adminPage.waitForResponse(response=>{
      const url=new URL(response.url());
      return url.pathname==='/api/admin/caja/cierres' && url.searchParams.get('diferencia')==='1';
    });
    await differencesLink.click();
    assert.equal((await filteredReport).status(),200);
    const dashboardHistory=adminPage.locator('[data-cash-history][open]');
    assert.equal(await dashboardHistory.getByLabel('Solo cierres con diferencias').isChecked(),true);
    await dashboardHistory.getByText('Diferencias de efectivo por moneda',{exact:true}).waitFor();

    const brunoId=new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('id');
    const unauthorized=await operationsContext.request.post(origin+'/api/admin/finanzas/mora/pasajeros/'+brunoId+'/rehabilitar',{
      headers:{Origin:origin},data:{motivo:'Intento ficticio con perfil de operaciones'}
    });
    assert.equal(unauthorized.status(),403);
    await adminPage.goto(page.url());
    await adminPage.getByText('Cuotas vencidas pagadas. Falta rehabilitar al pasajero para viajar.',{exact:true}).waitFor();
    assert.equal(await adminPage.locator('[data-release]').count(),1,'la cuenta admin rehabilita igual que Total');
    const release=client.locator('[data-release]');
    const releasePath=origin+'/api/admin/finanzas/mora/pasajeros/'+brunoId+'/rehabilitar';
    const lostRelease=async route=>{
      assert.equal((await route.fetch()).status(),201);
      await route.abort();
    };
    await page.route(releasePath,lostRelease);
    await release.getByLabel('Motivo').fill('Cuota vencida ficticia ya imputada.');
    await release.getByRole('button',{name:'Guardar'}).click();
    await release.getByRole('alert').getByText(/No recibimos la confirmación/).waitFor();
    assert.equal(await release.getByLabel('Motivo').inputValue(),'Cuota vencida ficticia ya imputada.');
    await page.unroute(releasePath,lostRelease);
    await release.getByRole('button',{name:'Guardar'}).click();
    await client.getByText('Pasajero rehabilitado.',{exact:false}).waitFor();
    const {rows:[releaseCount]}=await pool.query(`select
      (select count(*)::int from rehabilitaciones_viaje where pasajero_id=$1) as registros,
      (select count(*)::int from eventos_administrativos where entidad_id=$1 and accion='rehabilitar_viaje') as eventos`,[brunoId]);
    assert.deepEqual(releaseCount,{registros:1,eventos:1});
    await operationsPage.reload();
    await bruno.getByText('Requiere revisión',{exact:true}).waitFor();
    assert.equal(await bruno.getByText('Debe resolverlo Caja',{exact:true}).count(),0);
    await bruno.getByText('Revisar la ficha médica',{exact:true}).waitFor();
    await operationsContext.close();
    await page.reload();
    await client.getByRole('heading',{name:/Bruno/}).waitFor();
    assert.equal(await client.locator('[data-release]').count(),0);
    assert.equal(await client.getByText('Viaje suspendido por mora.',{exact:true}).count(),0);
    console.log('ok | Caja cobra e imputa la cuota vencida y rehabilita al pasajero');
    await page.goto(origin+'/admin/#/admin/caja');
    await client.getByRole('heading',{name:'Buscar pasajero para cobrar'}).waitFor();
    await client.getByRole('searchbox').fill('Movimiento: '+studentMovement);
    await client.getByRole('button',{name:'Buscar',exact:true}).click();
    await client.getByRole('link',{name:/Lucía/}).click();
    await client.getByRole('heading',{name:/Lucía/}).waitFor();
    const original=client.locator('details').filter({hasText:'Cobro presencial ficticio'});
    await original.locator('summary').click();
    const correct=original.locator('[data-annul]');
    await correct.getByLabel('Motivo').fill('Corrección ficticia posterior al cierre');
    const confirmation=correct.getByLabel(/Confirmo que fue un error/);
    assert.equal(await confirmation.evaluate(input=>input.validity.valueMissing),true);
    await correct.getByRole('button',{name:'Confirmar anulación',exact:true}).click();
    assert.equal(await correct.count(),1);
    await confirmation.check();
    await correct.getByRole('button',{name:'Confirmar anulación',exact:true}).click();
    await original.locator('summary').filter({hasText:'Anulado'}).waitFor();
    await desk.getByText('Correcciones posteriores al cierre',{exact:true}).click();
    await desk.getByText(/Corrección ficticia posterior al cierre.*agente4/).waitFor();
    const correctionItem=desk.getByRole('listitem').filter({hasText:'Corrección ficticia posterior al cierre'});
    const correctionReceipt=correctionItem.getByRole('link',{name:'Descargar comprobante anulado'});
    const receiptPath=await correctionReceipt.getAttribute('href');
    assert.equal(receiptPath,'/api/admin/pagos/'+studentMovement+'/comprobante.pdf');
    const correctedPdf=await context.request.get(origin+receiptPath);
    assert.equal(correctedPdf.status(),200);
    assert.equal(correctedPdf.headers()['content-type'],'application/pdf');
    assert.equal((await correctedPdf.body()).subarray(0,5).toString(),'%PDF-');
    const after=await (await context.request.get(origin+'/api/admin/caja')).json();
    assert.deepEqual(after.historial.find(row=>row.id===historial[0].id).arqueo,historial[0].arqueo);
    assert.deepEqual(after.actual.esperado,{ARS:'26800000'});
    const closedHistory=desk.locator('[data-cash-history]');
    if (await closedHistory.getAttribute('open')===null) await closedHistory.locator(':scope > summary').click();
    const adjustedExport=page.waitForEvent('download');
    await closedHistory.getByRole('button',{name:'Descargar resumen de cierres en CSV'}).click();
    assert.match(fs.readFileSync(await (await adjustedExport).path(),'utf8'),/"Anulaciones posteriores";"ARS";"Efectivo";"1";"100,00"/);
    console.log('ok | Una corrección posterior conserva el arqueo y queda identificada aparte');
    const cashURL=new URL(page.url());
    const cashQuery=new URLSearchParams(cashURL.hash.split('?')[1]);
    cashQuery.set('q','Villa Carlos Paz');
    cashQuery.set('offset','20');
    cashURL.hash='/admin/caja?'+cashQuery;
    await adminPage.goto(cashURL.href);
    await adminPage.getByRole('link',{name:'Ver ficha del pasajero'}).click();
    await adminPage.getByRole('heading',{name:'Pagos registrados por Caja'}).waitFor();
    const passengerQuery=new URLSearchParams(new URL(adminPage.url()).hash.split('?')[1]);
    assert.equal(passengerQuery.get('id'),cashQuery.get('id'));
    await adminPage.getByRole('link',{name:'Resumen',exact:true}).click();
    await adminPage.getByRole('heading',{name:'Resumen del pasajero'}).waitFor();
    await adminPage.getByRole('link',{name:'Datos y tutor',exact:true}).click();
    await adminPage.getByRole('link',{name:'Chequera y pagos',exact:true}).click();
    await adminPage.getByRole('link',{name:'Abrir en Caja'}).click();
    await adminPage.getByRole('heading',{name:/Lucía/}).waitFor();
    const returnedQuery=new URLSearchParams(new URL(adminPage.url()).hash.split('?')[1]);
    for(const name of ['id','q','offset']) assert.equal(returnedQuery.get(name),cashQuery.get(name));
    const tourismPage=await context.newPage();
    await tourismPage.goto(origin+'/admin/#/admin/caja?unidad=turismo');
    const pendingTourism=tourismPage.locator('[data-tourism-payment]');
    await tourismPage.locator('main h1',{hasText:'Caja de Turismo'}).waitFor();
    assert.equal(await tourismPage.locator('main h1').count(),1,'Caja de Turismo tiene un solo h1');
    await pendingTourism.locator('[name=paqueteId]').selectOption(catalogPackage.id);
    await pendingTourism.getByLabel('Importe recibido').fill('2,34');
    await pendingTourism.getByLabel('Medio de pago').selectOption('efectivo');
    await pendingTourism.getByLabel('Referencia (opcional)').fill('REC-TUR-TURNO-CERRADO');
    const staleCollection=client.locator('[data-collect]');
    await staleCollection.getByLabel('Importe recibido').fill('1,23');
    await staleCollection.getByLabel('Concepto').fill('Borrador de cobro después del cierre');
    assert.equal((await context.request.post(origin+'/api/admin/caja/cerrar',{
      headers:{Origin:origin},data:{sesionId:after.actual.id,contado:{ARS:'248000'}}
    })).status(),200);
    await staleCollection.getByRole('button',{name:'Guardar'}).click();
    await staleCollection.getByRole('alert').getByText(/La caja ya no está abierta/).waitFor();
    await desk.getByRole('button',{name:'Abrir Caja'}).waitFor();
    assert.equal(await staleCollection.getByLabel('Importe recibido').inputValue(),'1,23');
    assert.equal(await staleCollection.getByRole('button',{name:'Guardar'}).isDisabled(),true);
    const saveTourism=pendingTourism.getByRole('button',{name:'Guardar cobro'});
    await saveTourism.click();
    await pendingTourism.getByRole('alert').getByText(/La caja ya no está abierta/).waitFor();
    await tourismPage.getByRole('button',{name:'Abrir Caja'}).waitFor();
    assert.equal(await pendingTourism.getByLabel('Importe recibido').inputValue(),'2,34');
    assert.equal(await pendingTourism.locator('[name=paqueteId]').inputValue(),catalogPackage.id);
    assert.equal(await saveTourism.isDisabled(),true);
    assert.equal((await pool.query('select id from pagos_manuales where referencia=$1',['REC-TUR-TURNO-CERRADO'])).rows.length,0);
    await tourismPage.close();
    const {rows:[unfunded]}=await pool.query(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,estado)
      select i.persona_id,i.viaje_id,i.grupo_id,i.contrato_id,'activo' from fichas_adhesion f
      join inscripciones i on i.id=f.inscripcion_id where f.pasajero_nombre='Mateo' returning id`);
    await page.goto(origin+'/admin/#/admin/caja?'+new URLSearchParams({id:unfunded.id}));
    await client.getByText(/falta confirmar su plan. Derivalo a Atención/).waitFor();
    assert.equal(await client.locator('[data-collect]').count(),0);
    await pool.query(`with nuevas_personas as (
      insert into personas(numero_documento,nombre,apellido)
      select (58000000+n)::text,'Pasajero ficticio','Segunda página '||lpad(n::text,2,'0')
      from generate_series(1,21) n returning id
    )
    insert into pasajeros(persona_id,viaje_id)
    select np.id,p.viaje_id from nuevas_personas np cross join pasajeros p where p.id=$1`,[unfunded.id]);
    await page.goto(origin+'/admin/#/admin/caja?'+new URLSearchParams({q:'segunda pagina'}));
    await client.getByRole('link',{name:'Siguiente',exact:true}).click();
    const passenger=client.getByRole('link',{name:/Segunda página 21/});
    await passenger.click();
    await client.getByRole('heading',{name:/Segunda página 21/}).waitFor();
    await client.getByRole('link',{name:'Volver a buscar'}).click();
    await passenger.waitFor();
    assert.equal(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('offset'),'20');
    assert.equal(await client.getByRole('searchbox').inputValue(),'segunda pagina');
    assert.equal(await client.getByRole('link',{name:/Segunda página 01/}).count(),0);
    console.log('ok | Volver de un pasajero conserva la página de resultados');
    const passengerId=cashQuery.get('id');
    const accounts=require('../../lib/student-accounts');
    const beforeExtra=await accounts.summary(passengerId);
    assert.ok(BigInt(beforeExtra.saldo_centavos)>0n);
    const received=BigInt(beforeExtra.saldo_centavos)+500n;
    const entered=`${received/100n},${String(received%100n).padStart(2,'0')}`;
    await page.goto(origin+'/admin/#/admin/caja?'+new URLSearchParams({id:passengerId}));
    await pasarTurnosAlDiaAnterior(pool);
    await desk.locator('[data-cash-action="/abrir"] [name="conteo"]').fill('ARS 0');
    await desk.getByRole('button',{name:'Abrir Caja'}).click();
    await desk.getByText('Caja abierta.',{exact:true}).waitFor();
    const futureQuota=beforeExtra.cuotas.find(row=>BigInt(row.pendiente_centavos)>500n);
    assert.ok(futureQuota);
    const extraPayment=client.locator('[data-collect]');
    // Abono anticipado: con la regla por defecto (solo hoy, 0082) el cobro lleva la fecha de hoy, anterior al vencimiento.
    const paidOn=await extraPayment.getByLabel('Fecha',{exact:true}).inputValue();
    assert.ok(paidOn<futureQuota.vencimiento,paidOn+' debe ser anterior al vencimiento '+futureQuota.vencimiento);
    await extraPayment.getByLabel('Importe recibido').fill(entered);
    await extraPayment.getByLabel('Concepto').fill('Pago ficticio con excedente');
    page.once('dialog',dialog=>dialog.accept());
    await extraPayment.getByRole('button',{name:'Guardar'}).click();
    await client.getByText(/Saldo a favor:.*5,00/).waitFor();
    await client.getByText(/Saldo pendiente:.*0,00/).waitFor();
    await client.getByText(/Este importe ya está descontado del saldo general/).waitFor();
    const credited=await accounts.summary(passengerId);
    assert.equal(credited.saldo_favor_centavos,'500');
    assert.equal(credited.saldo_centavos,'0');
    console.log('ok | Caja distingue el saldo a favor del cobro sin imputar');
    const attentionPath='/admin/#/admin/atencion?'+new URLSearchParams({
      vista:'pasajeros',id:passengerId,seccion:'cuenta'
    });
    await adminPage.goto(origin+attentionPath);
    await adminPage.getByText(/Saldo a favor:.*5,00/).waitFor();
    const earlyAllocation=client.locator('[data-allocate]');
    const extraCredit=earlyAllocation.getByLabel('Cobro disponible');
    await extraCredit.selectOption({label:await extraCredit.locator('option').filter({hasText:'Pago ficticio con excedente'}).textContent()});
    const targetQuota=earlyAllocation.locator('[name=cuotaId]');
    await targetQuota.selectOption(futureQuota.id);
    const dueLabel=futureQuota.vencimiento.split('-').reverse().join('/');
    assert.match(await targetQuota.locator('option:checked').innerText(),new RegExp(dueLabel));
    await earlyAllocation.getByLabel('Importe en pesos').fill('5');
    const allocationResponse=page.waitForResponse(response=>response.url().endsWith('/api/admin/finanzas/imputaciones'));
    await earlyAllocation.getByRole('button',{name:'Guardar'}).click();
    const allocationResult=await allocationResponse;
    assert.equal(allocationResult.status(),201,await allocationResult.text());
    await client.locator('[data-account-status]').filter({hasText:'Cuota actualizada.'}).waitFor();
    const applied=await accounts.summary(passengerId);
    assert.equal(applied.saldo_centavos,credited.saldo_centavos);
    assert.equal(applied.cuotas.find(row=>row.id===futureQuota.id).pendiente_centavos,
      String(BigInt(futureQuota.pendiente_centavos)-500n));
    const surplusReceipt=client.locator('details').filter({hasText:'Pago ficticio con excedente'});
    await surplusReceipt.locator('summary').click();
    const cancelSurplus=surplusReceipt.locator('[data-annul]');
    await cancelSurplus.getByLabel('Motivo').fill('Anulación ficticia del cobro con excedente');
    await cancelSurplus.getByRole('button',{name:'Confirmar anulación',exact:true}).click();
    await surplusReceipt.locator('summary').filter({hasText:'Anulado'}).waitFor();
    assert.equal(await client.getByText(/Saldo a favor:/).count(),0);
    const saldoOriginal=new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'})
      .format(Number(beforeExtra.saldo_centavos)/100);
    assert.equal(await client.getByText(/^Saldo pendiente:/).locator('strong').innerText(),saldoOriginal);
    await adminPage.reload();
    const attentionBalance=adminPage.locator('.at-account-summary > div').filter({hasText:'Saldo pendiente'});
    await attentionBalance.getByText(saldoOriginal,{exact:true}).waitFor();
    assert.equal(await adminPage.getByText(/Saldo a favor:/).count(),0);
    await adminPage.getByRole('row').filter({hasText:'Pago ficticio con excedente'}).getByText('Anulado',{exact:true}).waitFor();
    const afterAnnul=await accounts.summary(passengerId);
    assert.equal(afterAnnul.saldo_centavos,beforeExtra.saldo_centavos);
    assert.equal(afterAnnul.sin_imputar_centavos,beforeExtra.sin_imputar_centavos);
    assert.equal(afterAnnul.cuotas.find(row=>row.id===futureQuota.id).pendiente_centavos,futureQuota.pendiente_centavos);
    console.log('ok | Anular el excedente restaura la misma deuda en Caja y Atención y conserva el cobro');
    await pool.query(`insert into pagos_manuales
      (id,pasajero_id,fecha,monto_centavos,medio,concepto,referencia,actor_username)
      select gen_random_uuid(),$1,'2027-01-01'::date+n,100,'transferencia','Prueba de paginación',
        'PAG-TRANSFER-'||n,'admin' from generate_series(1,101) n`,[passengerId]);
    await page.goto(origin+'/admin/#/admin/caja?panel=transferencias');
    await page.getByRole('searchbox',{name:'Cuenta, referencia, pasajero, DNI, cliente o contrato'}).fill('PAG-TRANSFER-');
    await page.getByLabel('Estado de la transferencia').selectOption('pendiente');
    await page.getByRole('button',{name:'Buscar transferencias'}).click();
    const transfers=page.getByRole('table',{name:/Transferencias pendientes primero/});
    await transfers.getByText('Referencia de cobro: PAG-TRANSFER-101',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Página siguiente',exact:true}).click();
    await transfers.getByText('Referencia de cobro: PAG-TRANSFER-1',{exact:true}).waitFor();
    const pendingTotals=page.getByRole('table',{name:'Totales pendientes de conciliación de la búsqueda'});
    assert.deepEqual(await pendingTotals.locator('tbody td').allTextContents(),['ARS','101','101,00']);
    assert.equal(await transfers.locator('tbody tr').count(),1);
    assert.equal(await page.getByLabel('Estado de la transferencia').inputValue(),'pendiente');
    await page.getByRole('button',{name:'Página anterior',exact:true}).click();
    await transfers.getByText('Referencia de cobro: PAG-TRANSFER-101',{exact:true}).waitFor();
    const delayedPage='**/api/admin/caja/transferencias?*offset=100';
    let releasePage;
    const pageGate=new Promise(resolve=>{releasePage=resolve;});
    await page.route(delayedPage,async route=>{
      await pageGate;
      await route.continue();
    },{times:1});
    try {
      const requested=page.waitForRequest(delayedPage,{timeout:8000});
      await page.getByRole('button',{name:'Página siguiente',exact:true}).click();
      await requested;
      await page.getByRole('searchbox',{name:'Cuenta, referencia, pasajero, DNI, cliente o contrato'}).fill('PAG-TRANSFER-101');
      await page.getByRole('button',{name:'Buscar transferencias'}).click();
      await pendingTotals.getByRole('cell',{name:'1,00',exact:true}).waitFor();
      const oldResponse=page.waitForResponse(delayedPage,{timeout:8000});
      releasePage();
      await (await oldResponse).finished();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await page.getByRole('searchbox',{name:'Cuenta, referencia, pasajero, DNI, cliente o contrato'}).inputValue(),'PAG-TRANSFER-101');
      assert.equal(await transfers.getByText('Referencia de cobro: PAG-TRANSFER-1',{exact:true}).count(),0);
    } finally {
      releasePage();
    }
    console.log('ok | Las transferencias conservan la búsqueda al avanzar y volver de página');
    const oldCredit=(await require('../../lib/payments-ledger').create({
      id:require('node:crypto').randomUUID(),pasajeroId:passengerId,fecha:'2000-01-01',monto:'7.00',
      medio:'efectivo',concepto:'Crédito antiguo fuera del historial'
    },'admin')).pago;
    await page.goto(origin+'/admin/#/admin/caja?'+new URLSearchParams({id:passengerId}));
    const oldAllocation=client.locator('[data-allocate]');
    const availablePayments=oldAllocation.getByLabel('Cobro disponible');
    await availablePayments.locator('option').filter({hasText:'Crédito antiguo fuera del historial'}).waitFor({state:'attached'});
    assert.equal(await client.locator('details > summary').filter({hasText:'Crédito antiguo fuera del historial'}).count(),0);
    await availablePayments.selectOption(oldCredit.id);
    await oldAllocation.locator('[name=cuotaId]').selectOption(futureQuota.id);
    await oldAllocation.getByLabel('Importe en pesos').fill('2');
    await oldAllocation.locator('[data-allocation-preview]').getByText(/Imputación parcial/).waitFor();
    await oldAllocation.getByRole('button',{name:'Guardar'}).click();
    await client.getByText('Cuota actualizada.',{exact:true}).waitFor();
    const remainingCredit=availablePayments.locator('option').filter({hasText:'Crédito antiguo fuera del historial'});
    assert.match(await remainingCredit.innerText(),/5,00/);
    const {rows:oldAllocations}=await pool.query('select monto_centavos::text from imputaciones_pagos where pago_id=$1',[oldCredit.id]);
    assert.deepEqual(oldAllocations,[{monto_centavos:'200'}]);
    console.log('ok | Caja imputa parcialmente un crédito antiguo fuera de los últimos cien cobros');
    const accountsPath='/admin/#/admin/configuracion?vista=cuentas-financieras';
    await adminPage.goto(origin+accountsPath);
    await adminPage.getByRole('link',{name:'Consultar totales conciliados'}).click();
    await adminPage.getByText('Todavía no hay transferencias conciliadas.',{exact:true}).waitFor();
    const {rows:[transfer]}=await pool.query("select id from pagos_manuales where referencia='PAG-TRANSFER-101'");
    await require('../../lib/cash-register').reconcile({
      pagoId:transfer.id,cuenta:'Cuenta ficticia de Caja',referencia:'PRUEBA-CUENTAS-101',
      moneda:'ARS',monto:'1',fechaAcreditacion:'2026-04-13'
    },'admin');
    await adminPage.reload();
    const accountsTable=adminPage.getByRole('table',{name:'Transferencias conciliadas por cuenta'});
    await accountsTable.getByText('Cuenta ficticia de Caja',{exact:true}).waitFor();
    assert.deepEqual(await accountsTable.locator('tbody td').allTextContents(),['Cuenta ficticia de Caja','ARS','1','1,00']);
    await adminPage.getByRole('link',{name:'Abrir conciliaciones en Caja'}).click();
    await adminPage.getByText('Totales conciliados por cuenta',{exact:true}).waitFor();
    await adminContext.close();
    console.log('ok | Configuración reutiliza los totales conciliados por cuenta de Caja');
    const tourismCorrectionHistory=await context.request.get(tourismCharge+'?q=REC-TUR-11');
    assert.equal(tourismCorrectionHistory.status(),200);
    const tourismPayment=(await tourismCorrectionHistory.json()).pagos.find(row=>row.id===movement);
    assert.equal(tourismPayment.caja_cerrada,true);
    const tourismCorrection=await context.request.post(tourismCharge+'/'+movement+'/anular',{
      headers:{Origin:origin},data:{motivo:'Corrección ficticia de seña de Turismo',
        version:tourismPayment._version,correccionSinDevolucion:true}
    });
    assert.equal(tourismCorrection.status(),200,await tourismCorrection.text());
    await page.goto(origin+'/admin/#/admin/caja?unidad=turismo');
    await desk.getByText('Correcciones posteriores al cierre',{exact:true}).click();
    const tourismCorrectionItem=desk.getByRole('listitem').filter({hasText:'Corrección ficticia de seña de Turismo'});
    const tourismCorrectedReceipt=tourismCorrectionItem.getByRole('link',{name:'Descargar comprobante anulado'});
    assert.equal(await tourismCorrectedReceipt.getAttribute('href'),tourismReceipt);
    const tourismDownload=page.waitForEvent('download');
    await tourismCorrectedReceipt.click();
    const tourismPdf=await tourismDownload;
    assert.equal(tourismPdf.suggestedFilename(),'comprobante-'+movement+'.pdf');
    assert.equal(fs.readFileSync(await tourismPdf.path()).subarray(0,5).toString(),'%PDF-');
    assert.equal((await context.request.get(origin+'/api/admin/pagos/'+movement+'/comprobante.pdf')).status(),404);
    const afterTourismCorrection=await (await context.request.get(origin+'/api/admin/caja')).json();
    assert.deepEqual(afterTourismCorrection.historial.find(row=>row.id===historial[0].id).arqueo,historial[0].arqueo);
    console.log('ok | Turismo descarga el comprobante de su corrección sin alterar el arqueo');
    assert.deepEqual(errors,[]);
    console.log('14/14 aprobados; '+(process.env.EAA_TEST_POSTGRES_LOCAL==='1'?'PostgreSQL temporal.':'PGlite.'));
  } finally {
    await browser?.close();
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
