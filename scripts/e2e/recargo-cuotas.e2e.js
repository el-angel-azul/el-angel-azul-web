// Recargo por pago fuera de término: configuración, plan, cobro, cuenta, arqueo y portal, con datos ficticios.
require('../helpers/sin-secretos');
const PASSWORD='Prueba-local-recargo-42';
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:PASSWORD,EAA_USUARIO_PUESTO_TESORERIA_PASSWORD:PASSWORD});
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFile}=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const db=require('../../lib/db');
const accounts=require('../../lib/student-accounts');
const portal=require('../../lib/passenger-portal');
const {todayInCordoba}=require('../../lib/student-delinquency');
const {createAppServer}=require('../../server');

// Meses anteriores al actual: hoy ya pasó el 15 de esas cuotas, corra el día que corra la prueba.
const mesAnterior=cuantos=>{
  const day=new Date(todayInCordoba().slice(0,8)+'01T00:00:00Z');
  day.setUTCMonth(day.getUTCMonth()-cuantos);
  return day.toISOString().slice(0,8);
};
const plano=text=>text.replace(/\s/g,' ');

async function run() {
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ?await require('../helpers/postgres-local').crearPostgresLocal():await require('../helpers/pglite-pool').crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  let browser;
  try {
    const one=async(sql,params)=>(await pool.query(sql,params)).rows[0].id;
    const school=await one("insert into colegios(nombre) values('Colegio ficticio recargo') returning id");
    const trip=await one("insert into viajes(categoria,destino,titulo) values('estudiantil','Destino ficticio','Viaje ficticio recargo') returning id");
    const group=await one("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5','A') returning id",[trip,school]);
    const contract=await one("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,'RECARGO-E2E','activo') returning id",[trip,group]);
    const nuevoPlan=nombre=>one('insert into planes_pago(contrato_id,nombre,cuotas) values($1,$2,3) returning id',[contract,nombre]);
    const planId=await nuevoPlan('Plan con recargo'),vacio=await nuevoPlan('Plan sin cargar');
    const meses=[3,2,1].map(mesAnterior);
    const current=(await accounts.plans()).find(row=>row.id===planId);
    const plan=await accounts.configure(planId,{version:0,planVersion:current.planVersion,moneda:'ARS',total:'744000',condiciones:'',
      cuotas:meses.map((mes,i)=>({concepto:'Cuota '+(i+1),vencimiento:mes+'10',monto:'248000',segundoVencimiento:mes+'16',recargoSegundo:'20000'}))},'admin');
    const persona=await one("insert into personas(nombre,apellido,numero_documento) values('Pasajero','Recargo','46999001') returning id");
    const pax=await one(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado)
      values($1,$2,$3,$4,$5,'activo') returning id`,[persona,trip,group,contract,planId]);
    await accounts.confirm(pax,{planId,version:plan.version,planVersion:plan.planVersion},'admin');
    await require('../../lib/admin-users').create({id:randomUUID(),username:'puesto_tesoreria',nombre:'Puesto ficticio',perfil:'tesoreria',version:null},'admin');

    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
    const errors=[];
    const open=async()=>{
      const context=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
      await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      const page=await context.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror',error=>errors.push(error.message));
      return page;
    };
    const session=async username=>{
      const page=await open();
      assert.equal((await page.context().request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username,password:PASSWORD}})).status(),200);
      return page;
    };
    const sinDesborde=async page=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'sin desborde en celular');
    const descargar=async(page,button)=>{
      const [download]=await Promise.all([page.waitForEvent('download'),button.click()]);
      return readFile(await download.path(),'utf8');
    };

    const admin=await session('admin');
    await admin.goto(origin+'/admin/#/admin/configuracion?vista=reglas');
    const valor=admin.locator('[data-installment-surcharge]');
    const importe=valor.locator('[name=importe]');
    await importe.waitFor();
    assert.equal(await importe.inputValue(),'20000,00');
    await importe.fill('25.000');
    await valor.getByRole('button',{name:'Guardar recargo'}).click();
    await valor.getByText('Recargo guardado. Vale para las cuotas nuevas.').waitFor();
    await sinDesborde(admin);

    await admin.goto(origin+'/admin/#/admin/pagos');
    const planes=admin.locator('.admin-account-plans');
    await planes.locator('summary').first().click();
    await planes.locator('[data-account-plan]').selectOption(vacio);
    await planes.locator('[name=vencimiento_0]').fill('2027-03-10');
    await planes.locator('[name=vencimiento_0]').dispatchEvent('change');
    assert.equal(await planes.locator('[name=segundo_0]').inputValue(),'2027-03-16');
    assert.equal(await planes.locator('[name=recargo_0]').inputValue(),'25000.00');
    await planes.locator('[name=vencimiento_1]').fill('2027-05-17');
    await planes.locator('[name=vencimiento_1]').dispatchEvent('change');
    assert.equal(await planes.locator('[name=segundo_1]').inputValue(),'2027-05-18');
    console.log('ok | El valor general se configura y se propone solo en cuotas nuevas');

    const page=await session('puesto_tesoreria');
    await page.goto(origin+'/admin/#/admin/caja?id='+pax);
    await page.locator('[data-cash-action="/abrir"] [name=conteo]').fill('ARS 0');
    await page.locator('[data-cash-action="/abrir"] [type=submit]').click();
    await page.getByText('Caja abierta.',{exact:true}).waitFor();
    const collect=page.locator('[data-collect]');
    const quota=number=>collect.locator('[name=cuotaIds]').nth(number-1);
    const breakdown=collect.locator('[data-collect-breakdown]');
    const monto=collect.locator('[name=monto]');
    await quota(1).check();
    assert.equal(await monto.inputValue(),'268000,00','la cuota ya cargada conserva su recargo de 20.000');
    assert.match(plano(await breakdown.innerText()),/A pagar: \$ 268\.000,00, incluye \$ 20\.000,00 de recargo\./);
    await quota(2).check();
    assert.equal(await monto.inputValue(),'536000,00');
    await quota(2).uncheck();
    await monto.fill('100000');
    assert.match(plano(await breakdown.innerText()),/faltan \$ 168\.000,00/);
    await monto.fill('300000');
    assert.match(plano(await breakdown.innerText()),/Sobran \$ 32\.000,00/);
    await monto.fill('268000');
    await sinDesborde(page);
    await collect.locator('[type=submit]').click();
    const status=page.locator('[data-account-status]');
    await status.getByText(/Cobro registrado\. Incluye/).waitFor();
    assert.match(plano(await status.innerText()),/Incluye \$ 20\.000,00 de recargo/);
    const client=page.locator('[data-cash-client]');
    assert.match(plano(await client.innerText()),/Saldo pendiente: \$ 496\.000,00[\s\S]*Recargos cobrados: \$ 20\.000,00/);
    assert.match(plano(await page.locator('[data-cash-surcharges]').first().innerText()),/Efectivo: ARS 20\.000,00/);
    console.log('ok | Un solo cobro de 268.000 paga la cuota y el recargo, y el saldo baja 248.000');

    await quota(1).check();
    await collect.locator('[name=medio]').selectOption('transferencia');
    assert.equal(await collect.locator('[name=fechaTransferencia]').inputValue(),todayInCordoba());
    await collect.locator('[name=fechaTransferencia]').fill(meses[1]+'15');
    await collect.locator('[name=fechaTransferencia]').dispatchEvent('change');
    assert.equal(await monto.inputValue(),'248000,00','transferida el 15 va sin recargo aunque se cargue después');
    await collect.locator('[type=submit]').click();
    await status.getByText('Cobro registrado.',{exact:false}).waitFor();
    await page.waitForFunction(()=>/248\.000/.test(document.querySelector('[data-cash-client]').innerText.match(/Saldo pendiente:.*/)?.[0]));
    assert.equal((await accounts.summary(pax)).recargos_centavos,'2000000');
    console.log('ok | Vale la fecha de la transferencia');

    const last=client.locator('details').filter({hasText:'268.000,00'}).first();
    await last.locator('summary').first().click();
    assert.match(plano(await last.innerText()),/Viaje: \$ 248\.000,00 · Recargo por pago fuera de término: \$ 20\.000,00/);
    await last.locator('[data-annul] [name=motivo]').fill('Prueba ficticia de anulación');
    await last.locator('[data-annul] [type=submit]').click();
    await status.getByText('Registro anulado.').waitFor();
    assert.match(plano(await client.innerText()),/Saldo pendiente: \$ 496\.000,00/);
    assert.equal((await accounts.summary(pax)).recargos_centavos,'0');
    assert.equal(await page.locator('[data-cash-surcharges]').count(),0);
    console.log('ok | Anular deshace la cuota y el recargo');

    await quota(1).check();
    await collect.locator('[type=submit]').click();
    await status.getByText(/Incluye/).waitFor();
    await page.locator('[data-cash-action="/cerrar"] [name=conteo]').fill('ARS 268000');
    await page.locator('[data-cash-action="/cerrar"] [type=submit]').click();
    await page.getByText('Caja cerrada. Revisá el arqueo').waitFor();
    const closed=page.locator('[data-cash-closed]').first();
    await closed.locator('summary').first().click();
    assert.match(plano(await closed.locator('[data-cash-surcharges]').innerText()),/Efectivo: ARS 20\.000,00/);
    const arqueo=await descargar(page,closed.locator('[data-cash-shift-export]'));
    assert.match(arqueo,/"Recargos incluidos en los ingresos"/);
    assert.match(arqueo,/"20000,00"$/);
    console.log('ok | El arqueo y su CSV separan el recargo');

    await admin.goto(origin+'/admin/#/admin/atencion?vista=pasajeros&seccion=cuenta&id='+pax);
    await admin.getByText('Recargos cobrados, aparte del viaje').waitFor();
    assert.match(plano(await admin.locator('[data-chequera]').innerText()),/\$ 268\.000,00\s*Incluye \$ 20\.000,00 de recargo/);
    const cuenta=await descargar(admin,admin.locator('[data-export-account]'));
    assert.match(cuenta,/"Recargo incluido en el importe";"Fecha de la transferencia"/);
    assert.match(cuenta,new RegExp('"0,00";"'+meses[1]+'15"'));
    await admin.goto(origin+'/admin/#/admin/pagos?informe=cartera');
    const cartera=admin.getByRole('table',{name:'Cartera por contrato'});
    await cartera.waitFor();
    assert.match(plano(await cartera.innerText()),/Recargos cobrados[\s\S]*ARS 496\.000,00[\s\S]*ARS 20\.000,00/);
    assert.match(await descargar(admin,admin.locator('[data-export-portfolio]')),/"20000,00"$/);
    console.log('ok | La cuenta, la cartera y sus CSV muestran el recargo aparte');

    const familia=await open();
    const {enlace}=await portal.invite(pax,{tipo:'pasajero',destinatarioId:persona,canalVerificado:true},'admin');
    await familia.goto(origin+enlace);
    const plazos=familia.locator('[data-portal-account]');
    await plazos.getByText('Recargos pagados por cuotas fuera de término').waitFor();
    assert.match(plano(await plazos.innerText()),/Desde el 16 el recargo pasa a formar parte del precio[\s\S]*\$ 268\.000,00\s*Incluye \$ 20\.000,00 de recargo/);
    assert.match(plano(await familia.locator('[data-portal-details]').innerText()),/Incluye \$ 20\.000,00 de recargo/);
    await sinDesborde(familia);
    console.log('ok | La familia ve el recargo pagado y el que corre por cuota');

    // Ejemplo del dueño: 100.000 con 20.000 de recargo pasa a costar 120.000; con 50.000 pagados quedan 70.000.
    const ejemplo=await nuevoPlan('Plan de ejemplo');
    const base=(await accounts.plans()).find(row=>row.id===ejemplo);
    const plan100=await accounts.configure(ejemplo,{version:0,planVersion:base.planVersion,moneda:'ARS',total:'300000',condiciones:'',
      cuotas:[1,0,-1].map(mesAnterior).map((mes,i)=>({concepto:'Cuota '+(i+1),vencimiento:mes+(i===1?'28':'10'),monto:'100000',
        ...(i===1?{}:{segundoVencimiento:mes+'16',recargoSegundo:'20000'})}))},'admin');
    const persona2=await one("insert into personas(nombre,apellido,numero_documento) values('Ejemplo','Ficticio','46999002') returning id");
    const pax2=await one(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado)
      values($1,$2,$3,$4,$5,'activo') returning id`,[persona2,trip,group,contract,ejemplo]);
    await accounts.confirm(pax2,{planId:ejemplo,version:plan100.version,planVersion:plan100.planVersion},'admin');
    const caja=await session('puesto_tesoreria');
    await caja.setViewportSize({width:1280,height:1000});
    const fila=caja.getByRole('table',{name:'Cuotas pendientes'}).locator('tbody tr').first();
    const capturar=async nombre=>process.env.EAA_CAPTURAS&&caja.screenshot({path:process.env.EAA_CAPTURAS+'/'+nombre+'.png',fullPage:true});
    await caja.goto(origin+'/admin/#/admin/caja?id='+pax2);
    await fila.waitFor();
    assert.match(plano(await fila.innerText()),/\$ 120\.000,00\s*Incluye \$ 20\.000,00 de recargo\s*\$ 120\.000,00\s*Vencida/);
    const cobro=caja.locator('[data-collect]');
    assert.match(plano(await cobro.locator('[data-quota-label]').first().innerText()),/\$ 120\.000,00 \(incluye \$ 20\.000,00 de recargo\)/);
    await cobro.locator('[name=cuotaIds]').first().check();
    assert.equal(await cobro.locator('[name=monto]').inputValue(),'120000,00');
    await cobro.locator('[name=monto]').fill('50000');
    assert.match(plano(await cobro.locator('[data-collect-breakdown]').innerText()),/A pagar: \$ 120\.000,00, incluye \$ 20\.000,00 de recargo\. Con este importe faltan \$ 70\.000,00\./);
    await capturar('caja-120000');
    await require('../../lib/payments-ledger').create({id:randomUUID(),pasajeroId:pax2,fecha:todayInCordoba(),monto:'50000',medio:'transferencia',
      concepto:'Pago parcial ficticio',cuotaIds:[(await accounts.summary(pax2)).cuotas[0].id]},'admin');
    await caja.reload();
    await fila.getByText(/70[.]000,00/).waitFor();
    assert.match(plano(await fila.innerText()),/\$ 120\.000,00\s*Incluye \$ 20\.000,00 de recargo\s*\$ 70\.000,00\s*Vencida/);
    await capturar('caja-70000');
    await admin.goto(origin+'/admin/#/admin/atencion?vista=pasajeros&seccion=cuenta&id='+pax2);
    await admin.getByText(/Saldo de cuotas vencidas/).waitFor();
    assert.match(plano(await admin.locator('[data-chequera]').innerText()),/Saldo de cuotas vencidas: \$ 70\.000,00[\s\S]*\$ 120\.000,00\s*Incluye \$ 20\.000,00 de recargo[\s\S]*\$ 50\.000,00\s*\$ 70\.000,00/);
    const invitado=await open();
    await invitado.goto(origin+(await portal.invite(pax2,{tipo:'pasajero',destinatarioId:persona2,canalVerificado:true},'admin')).enlace);
    await invitado.getByText(/Saldo de cuotas vencidas/).waitFor();
    assert.match(plano(await invitado.locator('[data-portal-details]').innerText()),/Saldo de cuotas vencidas: \$ 70\.000,00[\s\S]*Incluye \$ 20\.000,00 de recargo[\s\S]*\$ 70\.000,00\s*Aplicado a la cuota: \$ 50\.000,00/);
    console.log('ok | La cuota de 100.000 pasa a costar 120.000 y con 50.000 pagados quedan 70.000 en Caja, la cuenta y Mi viaje');
    assert.deepEqual(errors,[]);
  } finally {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
    await pool.close?.();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
