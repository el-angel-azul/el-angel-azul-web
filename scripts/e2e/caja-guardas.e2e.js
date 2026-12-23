// Controles de Caja y Pagos en el panel, con datos ficticios.
require('../helpers/sin-secretos');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-local-guardas-admin-42',EAA_CAJA_USERS:'agente4',EAA_AGENTE4_PASSWORD:'Prueba-local-guardas-caja-42'
});
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const {seedStudentDemo}=require('../helpers/demo-estudiantil');
const db=require('../../lib/db');
const cash=require('../../lib/cash-register');
const {createAppServer}=require('../../server');

async function run() {
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ?await require('../helpers/postgres-local').crearPostgresLocal():await crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  let browser;
  try {
    await seedStudentDemo(pool);
    const passenger=(await pool.query(`select p.id from pasajeros p join personas pe on pe.id=p.persona_id
      where pe.numero_documento='45996702'`)).rows[0].id;
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
    const session=async(username,password)=>{
      const context=await browser.newContext();
      await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      assert.equal((await context.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username,password}})).status(),200);
      const page=await context.newPage();
      page.setDefaultTimeout(8000);
      page.on('pageerror',error=>errors.push(error.message));
      return page;
    };
    const errors=[];
    const count=async()=>(await pool.query('select count(*)::int as n from pagos_manuales')).rows[0].n;
    const last=async()=>(await pool.query('select monto_centavos::text as monto,caja_sesion_id from pagos_manuales order by created_at desc limit 1')).rows[0];
    const answer=(page,accept)=>new Promise(resolve=>page.once('dialog',async dialog=>{
      const message=dialog.message();
      await (accept?dialog.accept():dialog.dismiss());
      resolve(message);
    }));

    const admin=await session('admin',process.env.EAA_ADMIN_PASSWORD);
    await admin.goto(origin+'/admin/#/admin/pagos');
    const form=admin.locator('[data-payment-form]');
    const fill=async(monto,medio='efectivo')=>{
      const option=form.locator('[name=pasajeroId] option').filter({hasText:'Bruno'});
      await form.locator('[name=pasajeroId]').selectOption(await option.getAttribute('value'));
      await form.locator('[name=monto]').fill(monto);
      await form.locator('[name=medio]').selectOption(medio);
      await form.locator('[name=concepto]').fill('Cobro ficticio');
    };
    await form.waitFor();
    assert.equal(await form.getByRole('checkbox',{name:/Caja abierta/}).count(),0);
    const initial=await count();
    await fill('1.000');
    await form.locator('[type=submit]').click();
    await admin.locator('[data-payment-error]').getByText(/Abrí Caja/).waitFor();
    assert.equal(await count(),initial);
    console.log('ok | Pagos no registra efectivo sin un turno abierto');

    const shift=randomUUID();
    await cash.open({id:shift,inicial:{ARS:'0'}},'agente4');
    await admin.reload();
    await form.getByText('El cobro se registra en la Caja abierta.').waitFor();
    await fill('1.000');
    await form.locator('[type=submit]').click();
    await admin.getByRole('status').filter({hasText:'Pago guardado'}).waitFor();
    assert.deepEqual(await last(),{monto:'100000',caja_sesion_id:shift});
    await fill('900.000.000');
    const declinedInPayments=answer(admin,false);
    await form.locator('[type=submit]').click();
    assert.match(await declinedInPayments,/supera el saldo pendiente/);
    assert.equal(await count(),initial+1);
    assert.equal(await form.locator('[name=monto]').inputValue(),'900.000.000');
    console.log('ok | Pagos vincula el efectivo al turno y confirma los importes mayores al saldo');

    await admin.goto(origin+'/admin/#/admin/configuracion');
    await admin.getByRole('navigation',{name:'Secciones de Configuración'}).getByRole('link',{name:'Fecha de cobro'}).click();
    await admin.locator('[data-payment-date-rule] form').waitFor();
    assert.equal(await admin.locator('.admin-settings-tabs [aria-current=page]').innerText(),'Fecha de cobro');
    console.log('ok | Configuración enlaza la regla de fecha de cobro');

    const page=await session('agente4',process.env.EAA_AGENTE4_PASSWORD);
    await page.goto(origin+'/admin/#/admin/caja?id='+passenger);
    const desk=page.locator('[data-cash-desk]'),client=page.locator('[data-cash-client]');
    const expense=desk.locator('[data-cash-action="/egreso"]'),collect=client.locator('[data-collect]');
    await collect.waitFor();
    await expense.locator('[name=tipo]').selectOption('retiro');
    await expense.locator('[name=concepto]').fill('Retiro a medio cargar');
    await collect.locator('[name=monto]').fill('268.000,50');
    await collect.locator('[type=submit]').click();
    await client.getByText('Cobro registrado.').waitFor();
    assert.equal((await last()).monto,'26800050');
    assert.equal(await expense.locator('[name=concepto]').inputValue(),'Retiro a medio cargar');
    assert.equal(await expense.locator('[name=tipo]').inputValue(),'retiro');
    await expense.locator('[name=monto]').fill('1.500');
    await expense.locator('[type=submit]').click();
    await desk.getByText('Egreso guardado.').waitFor();
    assert.equal(await expense.locator('[name=concepto]').inputValue(),'');
    assert.equal((await pool.query('select monto_centavos::text as monto from caja_egresos')).rows[0].monto,'150000');
    console.log('ok | Caja acepta punto de miles y conserva el egreso sin guardar');

    const before=await count();
    await collect.locator('[name=monto]').fill('99.000.000');
    const declined=answer(page,false);
    await collect.locator('[type=submit]').click();
    assert.match(await declined,/supera el saldo pendiente/);
    assert.equal(await count(),before);
    assert.equal(await collect.locator('[name=monto]').inputValue(),'99.000.000');
    await collect.locator('[name=medio]').selectOption('transferencia');
    // El aviso del cobro anterior sigue en pantalla: se espera la respuesta de este y la cuenta actualizada.
    const accepted=answer(page,true);
    const saved=page.waitForResponse(response=>response.url().endsWith('/cobrar'));
    await collect.locator('[type=submit]').click();
    await accepted;
    assert.equal((await saved).status(),201);
    await client.getByText(/Saldo a favor:/).waitFor();
    assert.equal((await last()).monto,'9900000000');
    console.log('ok | Caja pide confirmación antes de cobrar más que el saldo');

    const allocation=client.locator('[data-allocate]');
    await client.locator('[data-allocate-quota]').first().click();
    await allocation.locator('[name=monto]').fill('1.000');
    await allocation.getByText(/Imputación parcial/).waitFor();
    await allocation.locator('[type=submit]').click();
    await client.getByText('Cuota actualizada.').waitFor();
    assert.equal((await pool.query('select monto_centavos::text as monto from imputaciones_pagos order by created_at desc limit 1')).rows[0].monto,'100000');
    await desk.locator('[data-cash-transfers] summary').first().click();
    await desk.locator('[data-transfer-search] [name=q]').fill('45.996.702');
    await desk.getByRole('button',{name:'Buscar transferencias'}).click();
    await desk.getByText('Conciliar transferencia',{exact:true}).click();
    const bank=desk.locator('[data-verify-payment]');
    for (const [name,value] of Object.entries({cuenta:'Cuenta ficticia',referencia:'GUARDAS-UI-1',fechaAcreditacion:'2099-01-01',moneda:'ARS',monto:'99.000.000,00'})) {
      await bank.locator(`[name=${name}]`).fill(value);
    }
    await bank.locator('[type=submit]').click();
    await bank.getByText(/no puede ser posterior a hoy/).waitFor();
    await bank.locator('[name=fechaAcreditacion]').fill('2026-01-02');
    await bank.locator('[type=submit]').click();
    await desk.getByText('Transferencia conciliada.').waitFor();
    console.log('ok | Imputación y conciliación aceptan punto de miles; la fecha futura se rechaza');
    assert.deepEqual(errors,[]);
  } finally {
    await browser?.close();
    if (server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
