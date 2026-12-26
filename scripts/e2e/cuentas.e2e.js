// Condiciones, cuotas, saldo y cobros: navegador y base local, sin servicios reales.
require('../helpers/sin-secretos');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:'Prueba-cuentas-local-42',EAA_CAJA_USERS:'agente4',EAA_AGENTE4_PASSWORD:'Prueba-cuentas-caja-local-42',EAA_AGENTE5_PASSWORD:'Prueba-cuentas-agencia-local-42'});
const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');const {crearPoolLocal}=require('../helpers/pglite-pool');const db=require('../../lib/db');const {createAppServer}=require('../../server');
let pool,server,browser,base,paxId;const results=[];const planId='11111111-2222-4333-8444-555555555555';
const testYear=new Date().getUTCFullYear()+1;
async function caso(name,fn){try{await fn();results.push(['ok',name]);}catch(error){results.push(['FALLA',name,error.message]);}console.log(results.at(-1).join(' | '));}
async function seed(context){
 const save=async(sheet,row)=>{const response=await context.request.post(base+'/api/google-sheets',{headers:{Origin:base},data:{sheet,rows:[row],expectedVersions:{[row.id]:null}}});assert.equal((await response.json()).ok,true);};
 const school=(await pool.query("insert into colegios(nombre) values('Colegio de prueba cuentas') returning id")).rows[0].id;
 await save('GRUPOS',{id:'grupo-cuentas-ui',colegio_id:school,nivel:'Secundaria',viaje:`Bariloche ${testYear}`,curso:'5°',division:'A',estado:'Activo'});await save('CONTRATOS',{id:'contrato-cuentas-ui',grupo_id:'grupo-cuentas-ui',codigo_contrato:'CUENTAS-UI-001',estado:'Activo'});await save('PLANES_PAGO',{id:planId,contrato_id:'contrato-cuentas-ui',nombre:'Dos cuotas configuradas',cuotas:'2',activo:'TRUE'});await save('PASAJEROS',{id:'pax-cuentas-ui',grupo_id:'grupo-cuentas-ui',contrato_id:'contrato-cuentas-ui',dni:'45111222',nombre:'Lucía',apellido:'González de Prueba',plan_pago_id:planId,estado:'Activo'});
 const {rows:[contract]}=await pool.query("select id,viaje_id from contratos where codigo_contrato='CUENTAS-UI-001'");
 await pool.query('update viajes set anio=$1 where id=$2',[testYear,contract.viaje_id]);
 await require('../../lib/group-contract').save(contract.id,{
  revision:0,fecha_limite_pago:`${testYear}-02-15`,
  suscriptores:[{nombre:'Suscriptor ficticio Uno',dni:'20202020'},{nombre:'Suscriptor ficticio Dos',dni:'30303030'}]
 },'admin');
 paxId=(await(await context.request.get(base+'/api/google-sheets?sheet=PASAJEROS')).json()).rows[0].id;
}
(async()=>{
 pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
  ?await require('../helpers/postgres-local').crearPostgresLocal()
  :await crearPoolLocal();
 db.__test.setPool(pool);server=createAppServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});const context=await browser.newContext();await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());assert.equal((await context.request.post(base+'/api/admin/login',{headers:{Origin:base},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}})).status(),200);await seed(context);const page=await context.newPage();page.setDefaultTimeout(8000);page.on('dialog',dialog=>dialog.accept());const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const widget=page.locator('[data-student-accounts]');
 await caso('Sin condiciones no se inventan importes ni se confirma una cuenta',async()=>{
  await page.goto(base+'/admin/#/admin/pagos');await widget.locator('[data-account-passenger]').selectOption(paxId);await widget.locator('[data-account-confirm]').waitFor();assert.equal(await widget.locator('[data-account-confirm]').isDisabled(),true);assert.match(await widget.innerText(),/todavía no tiene importes/);
 });
 // Agencia no entra a Cobros ni recibe las cuentas: configurar planes, confirmar cuentas e imputar es de Caja y Total.
 const agencyView=async check=>{const agency=await browser.newContext();try{
  await agency.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
  assert.equal((await agency.request.post(base+'/api/admin/login',{headers:{Origin:base},data:{username:'agente5',password:process.env.EAA_AGENTE5_PASSWORD}})).status(),200);
  const view=await agency.newPage();view.setDefaultTimeout(8000);await view.goto(base+'/admin/#/admin/pagos');
  await view.waitForURL(url=>!url.hash.startsWith('#/admin/pagos'));assert.equal(await view.locator('[data-student-accounts]').count(),0);await check(agency.request);
 }finally{await agency.close();}};
 await caso('Agencia no entra a Cobros ni recibe la lista de cuentas',()=>agencyView(async request=>{
  assert.equal((await request.get(base+'/api/admin/finanzas/cuentas')).status(),403);
 }));
 await caso('Configurar plan: los errores conservan campos y el guardado habilita la confirmación',async()=>{
  await widget.locator('.admin-account-plans summary').click();await widget.locator('[data-account-plan]').selectOption(planId);const form=widget.locator('[data-account-conditions]');await form.locator('[name="total"]').fill('100,01');for(const [i,date,monto] of [[0,`${testYear}-01-10`,'40'],[1,`${testYear}-02-10`,'60,01']]){await form.locator(`[name="vencimiento_${i}"]`).fill(date);await form.locator(`[name="monto_${i}"]`).fill(monto);}await form.locator('[name="condiciones"]').fill('Condiciones de prueba <img src=x onerror=window.__cuentaXss=1>');
  await form.getByLabel('Concepto de la primera cuota').fill('Cuota inicial');
  const balance=form.locator('[data-plan-balance]');
  await balance.getByText(/Coincide con el precio acordado/).waitFor();
  await form.locator('[name="monto_1"]').fill('80,01');
  await balance.getByText(/Excede el precio acordado en .*20,00/).waitFor();
  await form.locator('[type="submit"]').click();
  await form.getByRole('alert').getByText(/La suma de las cuotas debe coincidir/).waitFor();
  assert.equal(await form.locator('[name="monto_1"]').inputValue(),'80,01');
  await form.locator('[name="monto_1"]').fill('60');
  await balance.getByText(/Faltan .*0,01 para completar/).waitFor();
  await form.locator('[name="monto_1"]').fill('60,01');
  await balance.getByText(/Coincide con el precio acordado/).waitFor();
  const warning=form.locator('[data-plan-deadline]');
  assert.ok((await warning.innerText()).includes(`Fecha límite del contrato: 15/02/${testYear}`));
  await form.locator('[name="segundo_1"]').fill(`${testYear}-02-16`);
  await warning.getByText(new RegExp(`16/02/${testYear}.*es posterior`)).waitFor();
  await form.locator('[name="segundo_1"]').fill('');
  assert.doesNotMatch(await warning.innerText(),/es posterior/);
  await form.locator('[name="segundo_0"]').fill(`${testYear}-01-20`);
  await form.locator('[name="recargo_0"]').fill('0,20');
  await page.route('**/api/admin/finanzas/planes/'+planId,route=>route.fulfill({status:409,contentType:'application/json',body:JSON.stringify({ok:false,error:'El plan cambió en otra sesión.'})}));await form.locator('[type="submit"]').click();await form.locator('[role="alert"]').waitFor();assert.equal(await form.locator('[name="total"]').inputValue(),'100,01');await page.unroute('**/api/admin/finanzas/planes/'+planId);await form.locator('[type="submit"]').click();await widget.locator('[data-account-condition-message]').filter({hasText:'Condiciones guardadas'}).waitFor();await widget.locator('[data-account-confirm]:enabled').waitFor();
 });
 await caso('Confirmar genera dos cuotas exactas con saldo real y condiciones escapadas',async()=>{
  await widget.locator('[data-account-confirm]').click();await widget.locator('[data-account-balance]').filter({hasText:'100,01'}).waitFor();assert.equal(await widget.locator('.admin-account-table tbody tr').count(),2);assert.equal(await widget.locator('[data-account-result] img').count(),0);assert.equal(await page.evaluate(()=>window.__cuentaXss),undefined);
 });
 await caso('La simulación grupal usa fecha explícita, exige Administración y no contabiliza recargos',async()=>{
  const contractId=(await pool.query("select id from contratos where codigo_contrato='CUENTAS-UI-001'")).rows[0].id;
  const endpoint=base+'/api/admin/finanzas/contratos/'+contractId+'/simular-segundo-vencimiento';
  const counts=async()=> (await pool.query(`select (select count(*)::int from cuotas_pasajeros) as cuotas,
    (select count(*)::int from pagos_manuales) as cobros,(select count(*)::int from imputaciones_pagos) as imputaciones,
    (select count(*)::int from eventos_administrativos) as eventos`)).rows[0];
  const before=await counts();
  for(const [date,surcharge] of [[`${testYear}-01-15`,'0'],[`${testYear}-01-16`,'20']]) {
   const response=await context.request.get(endpoint+'?fecha='+date);assert.equal(response.status(),200);
   assert.deepEqual(await response.json(),{ok:true,cuotas_con_recargo:surcharge==='0'?0:1,
    principal_centavos:'10001',recargo_centavos:surcharge,pendiente_proyectado_centavos:String(10001n+BigInt(surcharge))});
  }
  assert.equal((await context.request.get(endpoint+`?fecha=${testYear}-02-30`)).status(),400);
  assert.deepEqual(await counts(),before);
  const guest=await browser.newContext();try{assert.equal((await guest.request.get(endpoint+`?fecha=${testYear}-01-20`)).status(),401);}finally{await guest.close();}
  const cashier=await browser.newContext();try{
   assert.equal((await cashier.request.post(base+'/api/admin/login',{headers:{Origin:base},data:{username:'agente4',password:process.env.EAA_AGENTE4_PASSWORD}})).status(),200);
   const beforeDenied=await counts();
   assert.equal((await cashier.request.get(endpoint+`?fecha=${testYear}-01-20`)).status(),403);
   assert.deepEqual(await counts(),beforeDenied);
  }finally{await cashier.close();}
 });
 async function simulate(date,expected){
  await widget.getByText('Simular segundo vencimiento',{exact:true}).click();
  const form=widget.locator('[data-second-due-simulation]');
  const output=widget.locator('[data-second-due-results]');
  await form.getByLabel('Fecha de simulación').fill(date);
  await form.getByRole('button',{name:'Simular',exact:true}).click();
  await output.getByText('Fecha evaluada: '+date.split('-').reverse().join('/'),{exact:true}).waitFor();
  await output.getByText(expected).waitFor();
 }
 await caso('El segundo vencimiento se simula sin modificar el saldo vigente',async()=>{
  await widget.getByText('Simular segundo vencimiento',{exact:true}).click();
  const form=widget.locator('[data-second-due-simulation]');
  const output=widget.locator('[data-second-due-results]');
  await form.getByLabel('Fecha de simulación').fill(`${testYear}-01-15`);
  await form.getByRole('button',{name:'Simular',exact:true}).click();
  await output.getByText(/Recargo simulado .*0,00.*Pendiente simulado .*40,00/s).waitFor();
  await form.getByLabel('Fecha de simulación').fill(`${testYear}-01-20`);
  assert.equal(await output.innerText(),'');
  const endpoint='**/api/admin/finanzas/pasajeros/*/simular-segundo-vencimiento?*';
  let finishRequest;
  const delayed=new Promise(resolve=>{finishRequest=resolve;});
  await page.route(endpoint,async route=>{
   await delayed;
   await route.continue();
  },{times:1});
  await form.getByRole('button',{name:'Simular',exact:true}).click();
  try {
   await output.getByText('Calculando simulación…',{exact:true}).waitFor();
   await form.getByLabel('Fecha de simulación').fill(`${testYear}-01-21`);
  } finally {
   finishRequest();
  }
  await form.locator('button:enabled').waitFor();
  assert.equal(await output.innerText(),'');
  await form.getByLabel('Fecha de simulación').fill(`${testYear}-01-20`);
  await form.getByRole('button',{name:'Simular',exact:true}).click();
  await output.getByText(/Recargo simulado .*0,20.*Pendiente simulado .*40,20/s).waitFor();
  await widget.locator('[data-account-balance]').getByText(/100,01/).waitFor();
  assert.equal((await pool.query('select count(*)::int as n from pagos_manuales')).rows[0].n,0);
 });
 await caso('Administración ve la rehabilitación pendiente sin un botón de Caja',async()=>{
  const endpoint='**/api/admin/finanzas/pasajeros/*';
  await page.route(endpoint,async route=>{
   const response=await route.fetch();
   const data=await response.json();
   await route.fulfill({response,json:{...data,mora:{estado:'pendiente_rehabilitacion'}}});
  },{times:1});
  const refresh=widget.getByRole('button',{name:'Actualizar cuenta',exact:true});
  await refresh.click();
  const notice=widget.getByRole('status').filter({hasText:'La rehabilitación queda pendiente en Caja.'});
  await notice.waitFor();
  assert.equal(await widget.getByRole('button',{name:'Rehabilitar viaje'}).count(),0);
  await refresh.click();
  await notice.waitFor({state:'hidden'});
 });
 await caso('La cuota inicial tiene nombre e importe propios en la cuenta confirmada',async()=>{
  const table=widget.locator('.admin-account-table');
  const initial=table.getByRole('row').filter({hasText:'Cuota inicial'});
  await initial.getByText(/40,00/).first().waitFor();
  await table.getByRole('row').filter({hasText:/Cuota 2/}).getByText(/60,01/).first().waitFor();
  const accounts=require('../../lib/student-accounts');
  const frozen=await accounts.summary(paxId);
  assert.equal(frozen.cuenta.cronograma[0].concepto,'Cuota inicial');
  assert.deepEqual(frozen.cuotas.map(row=>row.monto_centavos),['4000','6001']);
 });
 await caso('Un cobro registrado desde Pagos actualiza la cuenta y queda sin imputar',async()=>{
  const form=page.locator('[data-payment-form]');await form.locator('[name="pasajeroId"]').selectOption(paxId);await form.locator('[name="monto"]').fill('50');await form.locator('[name="medio"]').selectOption('transferencia');await form.locator('[name="concepto"]').fill('Cobro ficticio de revisión');await form.locator('[type="submit"]').click();await page.getByText('Pago guardado en la base de datos.',{exact:true}).waitFor();await widget.locator('[data-account-balance]').filter({hasText:'50,01'}).waitFor();assert.match(await widget.locator('.admin-account-totals').innerText(),/Cobros sin imputar\s*\$\s*50,00/);
 });
 await caso('Agencia no recibe los cobros ni puede imputarlos',()=>agencyView(async request=>{
  assert.equal((await request.get(base+'/api/admin/pagos')).status(),403);
  assert.equal((await request.post(base+'/api/admin/finanzas/imputaciones',{headers:{Origin:base},data:{}})).status(),403);
  assert.equal(await page.locator('[data-account-allocation]').count(),1,'Administración conserva el formulario en la misma cuenta');
 }));
 await caso('La imputación explícita paga la cuota elegida y conserva el saldo general',async()=>{
  await widget.locator('.admin-account-allocation summary').click();const form=widget.locator('[data-account-allocation]');await form.locator('[name="pagoId"]').selectOption({index:1});await form.locator('[name="cuotaId"]').selectOption({index:1});await form.locator('[name="monto"]').fill('40');
  await page.route('**/api/admin/finanzas/imputaciones',async route=>{const response=await route.fetch();assert.equal(response.status(),201);await route.abort();});
  await form.locator('[type="submit"]').click();await form.locator('[role="alert"]').waitFor();assert.equal(await form.locator('[name="monto"]').inputValue(),'40');await page.unroute('**/api/admin/finanzas/imputaciones');await form.locator('[type="submit"]').click();await widget.locator('.admin-account-table tbody tr').first().filter({hasText:'Pagada'}).waitFor();assert.equal((await pool.query('select count(*)::int as n from imputaciones_pagos')).rows[0].n,1);assert.match(await widget.locator('[data-account-balance]').innerText(),/50,01/);
 });
 await caso('La simulación excluye el recargo de una cuota saldada',async()=>{
  await simulate(`${testYear}-01-20`,/Pendiente vigente .*0,00.*Recargo simulado .*0,00.*Pendiente simulado .*0,00/s);
  assert.match(await widget.locator('[data-account-balance]').innerText(),/50,01/);
 });
 await caso('Anular conserva historial y resta el cobro del saldo y de la cuota',async()=>{
  await page.locator('[data-payment-annul]').first().click();await page.locator('[data-payment-annul-form] [name="motivo"]').fill('Anulación ficticia de revisión');await page.locator('[data-payment-annul-form] [type="submit"]').click();await widget.locator('[data-account-balance]').filter({hasText:'100,01'}).waitFor();assert.equal(await widget.locator('.admin-account-table tbody tr').first().getByText('Pagada',{exact:true}).count(),0);assert.match(await page.locator('.admin-payment-ledger').innerText(),/Anulado/);
 });
 await caso('La simulación recupera el pendiente al anular el cobro sin registrar el recargo',async()=>{
  await simulate(`${testYear}-01-20`,/Pendiente vigente .*40,00.*Recargo simulado .*0,20.*Pendiente simulado .*40,20/s);
  assert.match(await widget.locator('[data-account-balance]').innerText(),/100,01/);
  assert.equal((await pool.query('select count(*)::int as n from pagos_manuales')).rows[0].n,1);
 });
 await caso('Editar el plan conserva el calendario y el precio de la cuenta ya confirmada',async()=>{
  await widget.locator('.admin-account-plans').evaluate(node=>node.open=true);await widget.locator('[data-account-plan]').selectOption(planId);const form=widget.locator('[data-account-conditions]');await form.locator('[name="total"]').fill('120');await form.locator('[name="monto_0"]').fill('60');await form.locator('[name="monto_1"]').fill('60');await form.locator('[type="submit"]').click();await widget.locator('[data-account-condition-message]').filter({hasText:'Condiciones guardadas'}).waitFor();await widget.locator('[data-account-balance]').filter({hasText:'100,01'}).waitFor();assert.match(await widget.locator('.admin-account-table tbody tr').first().innerText(),/40,00/);
 });
 await caso('El historial de precios recupera las dos versiones sin borrar el borrador',async()=>{
  const history=widget.locator('[data-account-history]');
  const form=widget.locator('[data-account-conditions]');
  await form.locator('[name=total]').fill('135,00');
  const path=base+'/api/admin/finanzas/planes/'+planId+'/historial';
  await page.route(path,route=>route.fulfill({status:503,json:{error:'Historial temporalmente no disponible'}}),{times:1});
  await history.locator('summary').click();
  await history.getByRole('alert').getByText('Historial temporalmente no disponible').waitFor();
  const retried=page.waitForResponse(response=>response.url()===path);
  await history.getByRole('button',{name:'Reintentar historial'}).click();
  const response=await retried;
  assert.equal(response.status(),200,await response.text());
  assert.deepEqual((await response.json()).historial.map(row=>[row.version,row.total_centavos]),
    [[2,'12000'],[1,'10001']]);
  await history.getByRole('listitem').nth(1).waitFor();
  const entries=await history.getByRole('listitem').allTextContents();
  assert.equal(entries.length,2);
  assert.match(entries[0],/Versión 2\s*·\s*\$\s*120,00.*admin/s);
  assert.match(entries[1],/Versión 1\s*·\s*\$\s*100,01.*admin/s);
  assert.equal(await form.locator('[name=total]').inputValue(),'135,00');
  const guest=await browser.newContext();
  try {
    assert.equal((await guest.request.get(path)).status(),401);
    const login=await guest.request.post(base+'/api/admin/login',{headers:{Origin:base},
      data:{username:'agente4',password:process.env.EAA_AGENTE4_PASSWORD}});
    assert.equal(login.status(),200);
    assert.equal((await guest.request.get(path)).status(),403);
  } finally { await guest.close(); }
 });
 await caso('Mora permite revisar los feriados guardados en el calendario del contrato',async()=>{
  const panel=widget.locator('[data-mora-config]');
  await panel.evaluate(node=>node.open=true);
  await panel.locator('[data-mora-contract]').selectOption({label:'CUENTAS-UI-001'});
  const rule=panel.locator('[data-mora-rule]');
  await panel.getByText('Todavía no hay reglas de mora para este contrato.').waitFor();
  await rule.locator('[name=vigenteDesde]').fill(`${testYear}-01-01`);
  await rule.getByText(`Último vencimiento de las cuentas activas: ${testYear}-02-10.`).waitFor();
  await rule.locator('[name=calendarioHasta]').fill(`${testYear}-01-31`);
  await rule.getByText(/El calendario termina antes del último vencimiento/).waitFor();
  await rule.locator('[name=calendarioHasta]').fill(`${testYear}-02-10`);
  await rule.locator('[data-mora-coverage]').waitFor({state:'hidden'});
  await rule.locator('[name=feriados]').fill(`${testYear}-02-10\n${testYear}-01-11\n${testYear}-02-10`);
  await rule.getByRole('button',{name:'Guardar regla de mora'}).click();
  await panel.getByText('Feriados registrados (2)',{exact:true}).click();
  assert.deepEqual(await panel.locator('[data-mora-rules] details li').allTextContents(),
    [`${testYear}-01-11`,`${testYear}-02-10`]);
  await panel.getByText(`Falta cobertura para calcular el plazo de mora de la cuota del ${testYear}-02-10.`).waitFor();
  const accounts=require('../../lib/student-accounts');
  const {rows:[passenger]}=await pool.query('select id from pasajeros where legacy_id=$1',[paxId]);
  const current=await accounts.summary(passenger.id);
  const ledger=require('../../lib/payments-ledger');
  const {pago}=await ledger.create({
    id:require('node:crypto').randomUUID(),pasajeroId:passenger.id,fecha:`${testYear}-02-01`,
    monto:'60.01',medio:'transferencia',concepto:'Pago adelantado ficticio'
  },'admin');
  await accounts.allocate({id:require('node:crypto').randomUUID(),cuotaId:current.cuotas[1].id,
    pagoId:pago.id,monto:'60.01'},'admin');
  await panel.locator('[data-mora-contract]').selectOption('');
  await panel.locator('[data-mora-contract]').selectOption({label:'CUENTAS-UI-001'});
  await rule.getByText(`Último vencimiento de las cuentas activas: ${testYear}-02-10.`).waitFor();
  assert.equal(await panel.getByText(/Falta cobertura para calcular el plazo de mora/).count(),0);
  await ledger.annul(pago.id,{version:pago._version,motivo:'Corrección ficticia del cobro adelantado'},'admin');
  await panel.locator('[data-mora-contract]').selectOption('');
  await panel.locator('[data-mora-contract]').selectOption({label:'CUENTAS-UI-001'});
  await panel.getByText(`Falta cobertura para calcular el plazo de mora de la cuota del ${testYear}-02-10.`).waitFor();
  await panel.evaluate(node=>node.open=false);
 });
 for(const width of [1440,390,320])await caso(`${width}px: cronograma editable y cuenta legible sin controles cortados`,async()=>{
  await page.setViewportSize({width,height:960});await widget.locator('.admin-account-plans').evaluate(node=>node.open=true);await widget.locator('[data-account-plan]').selectOption(planId);const geometry=await widget.evaluate(node=>({pageOverflow:document.documentElement.scrollWidth>innerWidth+1,small:[...node.querySelectorAll('button,input,select')].filter(n=>n.getClientRects().length&&n.getBoundingClientRect().height<43.5).length,cut:[...node.querySelectorAll('input,select')].filter(n=>{const r=n.getBoundingClientRect();return r.width&&(r.left<0||r.right>innerWidth+1);}).map(n=>n.name)}));assert.equal(geometry.pageOverflow,false,JSON.stringify(geometry));assert.equal(geometry.small,0,JSON.stringify(geometry));assert.deepEqual(geometry.cut,[],JSON.stringify(geometry));await widget.scrollIntoViewIfNeeded();if(process.env.E2E_SCREENSHOTS){fs.mkdirSync(process.env.E2E_SCREENSHOTS,{recursive:true});await page.screenshot({path:path.join(process.env.E2E_SCREENSHOTS,'cuentas-'+width+'.png')});}
 });
 await caso('La cartera recupera la consulta sin perder los filtros',async()=>{
  const filtered=base+'/admin/#/admin/pagos?'+new URLSearchParams({
   informe:'cartera',q:'CUENTAS-UI-001',desde:`${testYear}-02-01`,hasta:`${testYear}-02-28`
  });
  const endpoint='**/api/admin/finanzas/cartera?*';
  await page.route(endpoint,request=>request.abort());
  try {
   await page.goto(filtered);
   await page.getByRole('button',{name:'Reintentar consulta'}).waitFor();
   await page.getByRole('alert').filter({hasText:'No pudimos completar la consulta. Revisá la conexión.'}).waitFor();
  } finally {
   await page.unroute(endpoint);
  }
  await page.getByRole('button',{name:'Reintentar consulta'}).click();
  await page.getByRole('table',{name:'Próximos vencimientos por mes'}).getByText('ARS 60,01').waitFor();
  assert.equal(page.url(),filtered);
  await page.goto(filtered.replace(`desde=${testYear}-02-01`,`desde=${testYear}-03-01`));
  await page.getByRole('alert').getByText('Revisá el período y el filtro del reporte.').waitFor();
  await page.getByRole('link',{name:'Restablecer filtros'}).click();
  await page.getByRole('button',{name:'Filtrar',exact:true}).waitFor();
  assert.equal(await page.getByLabel('Contrato, colegio o destino').inputValue(),'');
 });
 await caso('La cartera desglosa próximos vencimientos por mes y respeta el período',async()=>{
  await page.goto(base+'/admin/#/admin/pagos?'+new URLSearchParams({
   informe:'cartera',q:'CUENTAS-UI-001',desde:`${testYear}-01-01`,hasta:`${testYear}-02-28`
  }));
  const forecast=page.getByRole('table',{name:'Próximos vencimientos por mes'});
  const january=forecast.getByRole('row').filter({hasText:'enero'});
  await january.getByRole('cell',{name:'ARS 40,00',exact:true}).waitFor();
  await forecast.getByRole('row').filter({hasText:'febrero'}).getByRole('cell',{name:'ARS 60,01',exact:true}).waitFor();
  await page.getByLabel('Desde',{exact:true}).fill(`${testYear}-02-01`);
  await page.getByLabel('Temporada del viaje').fill(String(testYear));
  await page.getByRole('button',{name:'Filtrar',exact:true}).click();
  await january.waitFor({state:'hidden'});
  await forecast.getByRole('row').filter({hasText:'febrero'}).getByRole('cell',{name:'ARS 60,01',exact:true}).waitFor();
  assert.equal(await forecast.locator('tbody tr').count(),1);
  const portfolio=page.getByRole('table',{name:'Cartera por contrato'});
  await portfolio.getByRole('columnheader',{name:'Total por vencer'}).waitFor();
  const contract=portfolio.getByRole('row').filter({hasText:'CUENTAS-UI-001'});
  assert.deepEqual((await contract.getByRole('cell').allTextContents()).slice(-3),
    ['ARS 0,00','ARS 100,01','ARS 60,01']);
  await contract.getByRole('link',{name:'Colegio de prueba cuentas',exact:true}).click();
  await page.getByText(/Colegio seleccionado · Colegio de prueba cuentas/).waitFor();
  const filteredTotal=portfolio.getByRole('row').filter({has:page.getByRole('rowheader',{name:'Total filtrado'})});
  assert.deepEqual(await filteredTotal.getByRole('cell').allTextContents(),
    ['ARS','1','0','ARS 0,00','ARS 0,00','ARS 100,01','ARS 0,00','ARS 100,01','ARS 60,01']);
  const schoolParams=new URLSearchParams(new URL(page.url()).hash.split('?')[1]);
  assert.match(schoolParams.get('colegio'),/^[a-f0-9-]{36}$/);
  assert.equal(schoolParams.get('desde'),`${testYear}-02-01`);
  assert.equal(schoolParams.get('temporada'),String(testYear));
  const wrongSeason=await page.request.get(base+'/api/admin/finanzas/cartera?temporada='+(testYear+1)+'&q=CUENTAS-UI-001');
  assert.equal(wrongSeason.status(),200);
  assert.deepEqual((await wrongSeason.json()).filas,[]);
  assert.equal(schoolParams.has('q'),false);
  const otherSchool=require('node:crypto').randomUUID();
  const wrongSchool=await page.request.get(base+'/api/admin/finanzas/cartera?colegio='+otherSchool);
  assert.equal(wrongSchool.status(),200);
  assert.deepEqual((await wrongSchool.json()).filas,[]);
  await page.getByRole('link',{name:'Ver todos los colegios'}).click();
  await portfolio.getByRole('link',{name:'Colegio de prueba cuentas',exact:true}).waitFor();
  const {rows:[passenger]}=await pool.query('select id from pasajeros where legacy_id=$1',[paxId]);
  await require('../../lib/payments-ledger').create({
   id:require('node:crypto').randomUUID(),pasajeroId:passenger.id,fecha:`${testYear}-01-15`,
   monto:'15',medio:'transferencia',concepto:'Pago ficticio sin imputar'
  },'admin');
  await page.reload();
  const unapplied=page.getByRole('link',{name:'Sin imputar: ARS 15,00',exact:true});
  await unapplied.waitFor();
  await page.getByRole('cell',{name:/ARS 85,01.*Sin imputar/}).waitFor();
  await forecast.getByRole('row').filter({hasText:'febrero'}).getByRole('cell',{name:'ARS 60,01',exact:true}).waitFor();
  await unapplied.click();
  await page.getByText('Contrato seleccionado').getByText('CUENTAS-UI-001',{exact:true}).waitFor();
  const allContracts=page.getByRole('link',{name:'Ver todos los contratos'});
  assert.match(await allContracts.getAttribute('href'),/pendiente=imputacion/);
  assert.doesNotMatch(await allContracts.getAttribute('href'),/[?&]contrato=/);
  await page.getByText('1 resultados en esta página',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Filtrar pendientes').inputValue(),'imputacion');
  await page.getByRole('link',{name:/^Abrir /}).click();
  await page.getByText('Chequera del pasajero',{exact:true}).waitFor();
  await page.getByRole('link',{name:'Imputar en Caja',exact:true}).click();
  const allocation=page.locator('[data-allocate]');
  const paymentSelection=allocation.getByLabel('Cobro disponible');
  await paymentSelection.waitFor();
  assert.equal(await paymentSelection.evaluate(node=>node===document.activeElement),true);
  await page.getByRole('button',{name:'Imputar a la cuota 1',exact:true}).click();
  assert.equal(await allocation.getByLabel('Importe en pesos').inputValue(),'15,00');
  await allocation.getByRole('button',{name:'Guardar',exact:true}).click();
  await page.getByText('Cuota actualizada.',{exact:true}).waitFor();
  const payment=page.locator('[data-cash-client] details').filter({hasText:'Pago ficticio sin imputar'});
  await payment.locator('summary').click();
  await payment.getByRole('link',{name:'Ver conciliación bancaria'}).click();
  const transfers=page.locator('[data-cash-transfers][open]');
  const transferRows=transfers.getByRole('table',{name:/Transferencias pendientes primero/}).locator('tbody tr');
  await transferRows.first().waitFor();
  assert.equal(await transferRows.count(),1);
  assert.equal(await transfers.getByRole('searchbox').inputValue(),new URLSearchParams(page.url().split('?').at(-1)).get('transferencia'));
  await transfers.getByText('Conciliar transferencia',{exact:true}).click();
  const bank=transfers.locator('[data-verify-payment]');
  for (const [key,value] of Object.entries({cuenta:'Cuenta ficticia',referencia:'CUENTAS-UI-BANCO',
    fechaAcreditacion:`${testYear-1}-01-01`,moneda:'ARS',monto:'15,00'})) {
    await bank.locator(`[name="${key}"]`).fill(value);
  }
  await bank.getByRole('button',{name:'Guardar conciliación'}).click();
  await transfers.getByText('Transferencia conciliada.',{exact:true}).waitFor();
  await page.getByRole('link',{name:'Ver ficha del pasajero',exact:true}).click();
  await page.getByText('Chequera del pasajero',{exact:true}).waitFor();
  assert.equal(await page.getByRole('link',{name:'Imputar en Caja',exact:true}).count(),0);
  const historyRow=page.getByRole('row').filter({hasText:'Pago ficticio sin imputar'});
  await historyRow.getByText(/^Acreditación verificada el /).waitFor();
  assert.equal(await historyRow.getByText(/Cuenta ficticia|CUENTAS-UI-BANCO/).count(),0);
  const account=await require('../../lib/student-accounts').summary(passenger.id);
  assert.equal(account.sin_imputar_centavos,'0');
  assert.equal(account.saldo_centavos,'8501');
  assert.equal(account.cuotas[0].pendiente_centavos,'2500');
  await page.locator('a.at-back').getByText('Pasajeros',{exact:true}).click();
  await allContracts.click();
  await allContracts.waitFor({state:'hidden'});
  assert.equal(await page.getByRole('searchbox').inputValue(),'');
  await page.getByText('0 resultados en esta página',{exact:true}).waitFor();
 });
 await caso('Exporta la cartera filtrada y ambos estados de cuenta con importes exactos',async()=>{
  async function exportCsv(button,filename) {
   const requested=page.waitForEvent('download');
   await page.getByRole('button',{name:button,exact:true}).click();
   const download=await requested;
   assert.equal(download.suggestedFilename(),filename);
   const csv=fs.readFileSync(await download.path(),'utf8');
   assert.equal(csv.charCodeAt(0),0xFEFF);
   assert.doesNotMatch(csv,/45111222|González de Prueba/);
   return csv;
  }

  const {rows:[passenger]}=await pool.query('select id,contrato_id from pasajeros where legacy_id=$1',[paxId]);
  await pool.query("update colegios set nombre=$1 where nombre='Colegio de prueba cuentas'",['=1+1; "ficticio"']);
  await page.goto(base+'/admin/#/admin/pagos?'+new URLSearchParams({
   informe:'cartera',q:'CUENTAS-UI-001',desde:`${testYear}-02-01`,hasta:`${testYear}-02-28`
  }));
  const portfolio=await exportCsv('Exportar cartera en CSV','cartera-estudiantil.csv');
  assert.ok(portfolio.includes(`"CUENTAS-UI-001";"'=1+1; ""ficticio"""`));
  assert.ok(portfolio.includes('"85,01";"0,00";"0,00";"85,01";"60,01"'));
  assert.ok(portfolio.includes(`"${testYear}-02-01";"${testYear}-02-28"`));
  const interruptedExport='**/api/admin/finanzas/cartera?*exportar=vencimientos';
  await page.route(interruptedExport,request=>request.abort());
  try {
   await page.getByRole('button',{name:'Exportar próximos vencimientos en CSV',exact:true}).click();
   await page.getByRole('status').filter({hasText:'No pudimos completar la consulta. Revisá la conexión.'}).waitFor();
   assert.equal(await page.getByLabel('Desde',{exact:true}).inputValue(),`${testYear}-02-01`);
  } finally {
   await page.unroute(interruptedExport);
  }
  const forecast=await exportCsv('Exportar próximos vencimientos en CSV','vencimientos-cartera-estudiantil.csv');
  assert.ok(forecast.includes('"Mes";"Moneda";"Cuotas";"Pendiente"'));
  assert.ok(forecast.includes(`"${testYear}-02-01";"${testYear}-02-28";"${testYear}-02";"ARS";"1";"60,01"`));
  assert.equal(await page.getByRole('table',{name:'Anulaciones por contrato'}).count(),0);
  const today=require('../../lib/student-delinquency').todayInCordoba();
  await page.goto(base+'/admin/#/admin/pagos?'+new URLSearchParams({
   informe:'cartera',q:'CUENTAS-UI-001',desde:today,hasta:today
  }));
  const checkReversals=await page.request.get(base+"/api/admin/finanzas/cartera?q=CUENTAS-UI-001&desde="+today+"&hasta="+today);
  assert.equal(checkReversals.status(),200,await checkReversals.text());
  assert.deepEqual((await checkReversals.json()).anulaciones.map(row=>[row.cantidad,row.monto]),[[2,"11001"]]);
  const reversals=page.getByRole('table',{name:'Anulaciones por contrato'});
  const reversalRow=reversals.getByRole('row').filter({hasText:'CUENTAS-UI-001'});
  await reversalRow.getByRole('cell',{name:'ARS 110,01',exact:true}).waitFor();
  assert.deepEqual((await reversalRow.getByRole('cell').allTextContents()).slice(-3),['ARS','2','ARS 110,01']);
  const events=await exportCsv('Exportar movimientos de cartera en CSV','movimientos-cartera-estudiantil.csv');
  assert.ok(events.includes('"Cobros anulados";"Importe anulado"'));
  assert.ok(events.includes('"ARS";"2";"110,01"'));
  const reversalsCsv=await exportCsv('Exportar detalle de anulaciones en CSV','detalle-anulaciones-cartera.csv');
  const {rows:originals}=await pool.query(`select id,fecha::text,monto_centavos::text
    from pagos_manuales where pasajero_id=$1 and estado='anulado' order by id`,[passenger.id]);
  assert.equal(originals.length,2);
  for(const payment of originals) {
   const amount=(Number(payment.monto_centavos)/100).toFixed(2).replace('.',',');
   assert.ok(reversalsCsv.includes(`"CUENTAS-UI-001";"${payment.id}";"${payment.fecha}";"${today}";"Anulación";"ARS";"${amount}"`));
  }
  const {rows:portfolioExports}=await pool.query(`select actor_username,detalle from eventos_administrativos
    where entidad='reporte' and accion='exportar' order by id`);
  assert.deepEqual(portfolioExports.map(event=>event.detalle.reporte),['cartera_estudiantil','vencimientos_cartera','movimientos_cartera','detalle_anulaciones_cartera']);
  for (const [index,csv] of [portfolio,forecast,events,reversalsCsv].entries()) {
    const event=portfolioExports[index];
    const rows=csv.trim().split('\r\n\r\n').reduce((sum,section)=>sum+section.split('\r\n').length-1,0);
    assert.equal(event.actor_username,'admin');
    assert.equal(event.detalle.filas,rows);
    assert.equal(event.detalle.filtros.q,'CUENTAS-UI-001');
    assert.equal(event.detalle.filtros.desde,index<2?`${testYear}-02-01`:today);
  }


  await page.goto(base+'/admin/#/admin/atencion?vista=pasajeros&seccion=cuenta&id='+passenger.id);
  const groupLink=page.getByRole('link',{name:'Consultar cuenta grupal',exact:true});
  await groupLink.click();
  await page.getByRole('heading',{name:'Cuenta grupal · CUENTAS-UI-001'}).waitFor();
  await page.getByRole('link',{name:'Volver a la cuenta individual'}).click();
  await page.getByRole('heading',{name:'Chequera del pasajero'}).waitFor();
  await groupLink.click();
  const group=await exportCsv('Exportar cuenta grupal en CSV','cuenta-grupal.csv');
  assert.ok(group.includes('"CUENTAS-UI-001";"ARS";"1";"100,01";"15,00";"85,01";"0,00"'));
  assert.ok(group.includes('"Dos cuotas configuradas";"1";"ARS";"100,01";"15,00";"85,01";"0,00"'));
  const accounts=require('../../lib/student-accounts');
  const {rows:[person]}=await pool.query("insert into personas(nombre,numero_documento) values('Pasajero ficticio de detalle','45399998') returning id");
  const {rows:[other]}=await pool.query(`insert into pasajeros(persona_id,contrato_id,grupo_id,viaje_id,plan_pago_id,estado)
    select $1,contrato_id,grupo_id,viaje_id,plan_pago_id,'activo' from pasajeros where id=$2 returning id`,[person.id,passenger.id]);
  const plan=(await accounts.plans()).find(row=>row.id===planId);
  await accounts.confirm(other.id,{planId,version:plan.version,planVersion:plan.planVersion},'admin');
  await require('../../lib/payments-ledger').create({id:require('node:crypto').randomUUID(),
    pasajeroId:other.id,fecha:`${testYear}-01-25`,medio:'efectivo',monto:'125',concepto:'Saldo a favor ficticio'},'admin');
  await page.reload();
  await page.getByText(/Cobros sin imputar a cuotas: .*125,00/).waitFor();
  const updatedGroup=await exportCsv('Exportar cuenta grupal en CSV','cuenta-grupal.csv');
  assert.ok(updatedGroup.includes('"CUENTAS-UI-001";"ARS";"2";"220,01";"140,00";"85,01";"5,00"'));
  assert.ok(updatedGroup.includes('"Dos cuotas configuradas";"1";"ARS";"120,00";"125,00";"0,00";"5,00";"125,00"'));
  assert.doesNotMatch(updatedGroup,/45399998|Pasajero ficticio de detalle/);
  const {rows:groupExports}=await pool.query(`select entidad_id,actor_username,detalle
    from eventos_administrativos where entidad='reporte' and accion='exportar'
    and detalle->>'reporte'='cuenta_grupal' order by id`);
  assert.equal(groupExports.length,2);
  assert.ok(groupExports.every(event=>event.actor_username==='admin' &&
    page.url().includes(event.entidad_id) && Number.isFinite(Date.parse(event.detalle.corte))));
  assert.deepEqual(groupExports.map(event=>event.detalle.filas),[2,3]);
  await page.getByRole('link',{name:'Ver pasajeros con cobros sin imputar',exact:true}).click();
  await page.getByText('Contrato seleccionado').waitFor();
  assert.equal(await page.locator('select[name=pendiente]').inputValue(),'imputacion');
  const pendingRow=page.getByRole('row').filter({hasText:'Pasajero ficticio de detalle'});
  await pendingRow.waitFor();
  assert.equal(await page.getByRole('row').filter({hasText:'González de Prueba'}).count(),0);
  await pendingRow.getByRole('link',{name:/Abrir/}).click();
  await page.getByRole('heading',{name:'Chequera del pasajero'}).waitFor();

  await pool.query(`insert into pagos_manuales
    (id,pasajero_id,fecha,monto_centavos,medio,concepto,referencia,estado,actor_username,anulado_por,motivo_anulacion)
    select gen_random_uuid(),$1,make_date($2,1,25),100,'efectivo','Registro ficticio '||n,
      '=REF-FICTICIA-'||n,'anulado','admin','admin','Anulación de prueba'
    from generate_series(1,101) n`,[passenger.id,testYear]);
  await page.goto(base+'/admin/#/admin/atencion?vista=pasajeros&seccion=cuenta&id='+passenger.id);
  const individual=await exportCsv('Exportar cuenta individual en CSV','cuenta-individual.csv');
  assert.ok(individual.includes('"100,01";"15,00";"85,01";"0,00";"0,00"'));
  assert.ok(individual.includes('"Segundo vencimiento";"Segundo importe informado";"Imputado";"Pendiente"'));
  assert.ok(individual.includes(`"40,00";"${testYear}-01-20";"40,20";"15,00";"25,00";"Pendiente"`));
  assert.ok(individual.includes('"Pago ficticio sin imputar";"ARS";"15,00";"Confirmado"'));
  assert.equal((individual.match(/"Registro ficticio [0-9]+"/g)||[]).length,101);
  const {rows:[individualExport]}=await pool.query(`select entidad_id,actor_username,detalle
    from eventos_administrativos where entidad='reporte' and accion='exportar'
    and detalle->>'reporte'='cuenta_individual' order by id desc limit 1`);
  assert.equal(individualExport.entidad_id,passenger.id);
  assert.equal(individualExport.actor_username,'admin');
  assert.deepEqual(individualExport.detalle.filtros,{});
  const dataRows=individual.trim().split('\r\n\r\n')
    .reduce((count,section)=>count+section.split('\r\n').length-1,0);
  assert.equal(individualExport.detalle.filas,dataRows);
  assert.ok(Number.isFinite(Date.parse(individualExport.detalle.corte)));
  assert.ok(individual.includes(`"Anulado";"'=REF-FICTICIA-101";`));
  const profile=await (await context.request.get(base+'/api/admin/atencion/pasajeros/'+passenger.id)).json();
  assert.equal(profile.pagos.length,100);
  const movements=individual.split('\r\n');
  const movementHeader=movements.find(line=>line.startsWith('"Fecha de cobro"'));
  assert.ok(movementHeader.endsWith(';"Importe vigente del cobro";"Recargo incluido en el importe";"Fecha de la transferencia"'));
  const confirmed=movements.find(line=>line.includes('"Pago ficticio sin imputar";"ARS";"15,00";"Confirmado"'));
  const annulled=movements.find(line=>line.includes('"Cobro ficticio de revisión";"ARS";"50,00";"Anulado"'));
  assert.ok(confirmed.endsWith(';"15,00";"0,00";""'));
  assert.match(annulled||'',/;"0,00";"0,00";"\d{4}-\d{2}-\d{2}"$/);
  assert.ok(annulled.includes('"Anulación ficticia de revisión"'));
  await page.getByText('Los cobros anulados conservan el importe original',{exact:false}).waitFor();
 });
 for(const width of [390,320])await caso(`${width}px: la cuenta grupal se usa con el pulgar sin tablas cortadas`,async()=>{
  await page.setViewportSize({width,height:844});
  try {
   const {rows:[passenger]}=await pool.query('select id from pasajeros where legacy_id=$1',[paxId]);
   await page.goto(base+'/admin/#/admin/atencion?vista=pasajeros&seccion=cuenta&id='+passenger.id);
   await page.getByRole('link',{name:'Consultar cuenta grupal',exact:true}).click();
   await page.getByRole('heading',{name:'Cuenta grupal · CUENTAS-UI-001'}).waitFor();
   const geometry=await page.locator('main').evaluate(root=>{
    root.querySelectorAll('details').forEach(node=>{if(!node.closest('nav'))node.open=true;});
    const size=node=>node.getBoundingClientRect();
    const visible=node=>node.getClientRects().length>0&&!node.closest('nav');
    return {
     pageOverflow:document.documentElement.scrollWidth>innerWidth+1,
     narrowTables:[...root.querySelectorAll('.at-table-scroll')].filter(node=>node.querySelectorAll('thead th').length<=4&&node.scrollWidth>node.clientWidth+1)
      .map(node=>node.getAttribute('aria-label')),
     smallSummaries:[...root.querySelectorAll('summary')].filter(node=>visible(node)&&size(node).height<43.5).map(node=>node.textContent.trim()),
     smallCheckLabels:[...root.querySelectorAll('label:has(input[type=checkbox])')].filter(node=>visible(node)&&size(node).height<43.5).map(node=>node.textContent.trim())
    };
   });
   assert.equal(geometry.pageOverflow,false,JSON.stringify(geometry));
   assert.deepEqual(geometry.narrowTables,[],JSON.stringify(geometry));
   assert.deepEqual(geometry.smallSummaries,[],JSON.stringify(geometry));
   assert.deepEqual(geometry.smallCheckLabels,[],JSON.stringify(geometry));
  } finally {await page.setViewportSize({width:1440,height:960});}
 });
 await caso('El detalle de anulaciones distingue una corrección de caja cerrada',async()=>{
  const cash=require('../../lib/cash-register');
  const ledger=require('../../lib/payments-ledger');
  const {randomUUID}=require('node:crypto');
  const {rows:[passenger]}=await pool.query('select id from pasajeros where legacy_id=$1',[paxId]);
  const date=require('../../lib/student-delinquency').todayInCordoba();
  const sessionId=randomUUID();
  await cash.open({id:sessionId,inicial:{ARS:'0'}},'admin');
  const {pago}=await ledger.create({id:randomUUID(),pasajeroId:passenger.id,fecha:date,monto:'1.01',moneda:'USD',cotizacion:'1000.500001',cotizacionConfirmada:true,
   medio:'efectivo',concepto:'Cobro ficticio para corrección de caja cerrada',cajaSesionId:sessionId},'admin');
  const closed=await cash.close({sesionId:sessionId,contado:{ARS:'0',USD:'1.01'}},'admin');
  const current=(await ledger.list()).find(row=>row.id===pago.id);
  const correction={motivo:'Corrección ficticia sin devolución',version:current._version};
  await assert.rejects(ledger.annul(pago.id,correction,'admin'),/Confirmá que se trata de una corrección de registro sin devolución/);
  await ledger.annul(pago.id,{...correction,correccionSinDevolucion:true},'admin');
  const {rows:[stored]}=await pool.query('select arqueo from caja_sesiones where id=$1',[sessionId]);
  assert.deepEqual(stored.arqueo,closed.arqueo);
  assert.equal(stored.arqueo.contado.ARS,'0');
  assert.equal(stored.arqueo.contado.USD,'101');

  await page.goto(base+'/admin/#/admin/pagos?'+new URLSearchParams({
   informe:'cartera',q:'CUENTAS-UI-001',desde:date,hasta:date
  }));
  const downloaded=page.waitForEvent('download');
  await page.getByRole('button',{name:'Exportar detalle de anulaciones en CSV',exact:true}).click();
  const csv=fs.readFileSync(await (await downloaded).path(),'utf8');
  assert.ok(csv.includes(`"CUENTAS-UI-001";"${pago.id}";"${date}";"${date}";"Corrección de caja cerrada";"ARS";"1010,51";"USD";"1,01";"1000,500001"`));
  assert.equal(csv.split('\r\n').filter(line=>line.includes(pago.id)).length,1);
 });
 await caso('Cartera distingue las transferencias por acreditar de su total cobrado',async()=>{
  const {rows:[passenger]}=await pool.query('select id from pasajeros where legacy_id=$1',[paxId]);
  const date=`${testYear}-01-21`;
  const {pago}=await require('../../lib/payments-ledger').create({
   id:require('node:crypto').randomUUID(),pasajeroId:passenger.id,fecha:date,
   monto:'17.25',medio:'transferencia',concepto:'Conciliación ficticia de Cartera'
  },'admin');
  await page.goto(base+'/admin/#/admin/pagos?'+new URLSearchParams({
   informe:'cartera',q:'CUENTAS-UI-001',desde:date,hasta:date
  }));
  const pending=page.getByText('Transferencias por acreditar: ARS 17,25',{exact:true});
  await pending.waitFor();
  await page.getByRole('link',{name:'Abrir conciliaciones en Caja'}).waitFor();
  const exportEvent=page.waitForEvent('download');
  await page.getByRole('button',{name:'Exportar cartera en CSV',exact:true}).click();
  const csv=fs.readFileSync(await (await exportEvent).path(),'utf8').split('\r\n');
  assert.ok(csv[0].endsWith(';"Transferencias por acreditar en el período";"Recargos cobrados en el período"'));
  assert.ok(csv[1].endsWith(';"17,25";"0,00"'));
  const portfolioUrl=page.url();
  await page.getByRole('link',{name:'Transferencias por acreditar: ARS 17,25',exact:true}).click();
  const transfers=page.locator('[data-cash-transfers]');
  await transfers.getByText('CUENTAS-UI-001',{exact:true}).waitFor();
  await transfers.getByRole('row').filter({hasText:'ARS 17,25'}).waitFor();
  assert.equal(await transfers.getByRole('table',{name:/Transferencias pendientes primero/}).locator('tbody tr').count(),1);
  assert.equal(await transfers.getByLabel('Estado de la transferencia').inputValue(),'pendiente');
  await transfers.getByRole('button',{name:'Buscar transferencias'}).click();
  await transfers.getByRole('row').filter({hasText:'ARS 17,25'}).waitFor();
  assert.equal(await transfers.getByRole('table',{name:/Transferencias pendientes primero/}).locator('tbody tr').count(),1);
  const reconciliation=transfers.locator(`[data-verify-payment="${pago.id}"]`);
  await transfers.getByText('Conciliar transferencia',{exact:true}).click();
  await reconciliation.getByLabel('Cuenta receptora').fill('Banco ficticio');
  await reconciliation.getByLabel('Referencia bancaria').fill('EXTRACTO-FICTICIO-CARTERA');
  await reconciliation.getByLabel('Fecha de acreditación').fill(`${testYear-1}-01-01`);
  await reconciliation.getByLabel('Moneda del extracto').fill('ARS');
  await reconciliation.getByLabel('Importe del extracto').fill('17,25');
  await reconciliation.getByRole('button',{name:'Guardar conciliación'}).click();
  await transfers.getByRole('status').getByText('Transferencia conciliada.',{exact:true}).waitFor();
  await transfers.getByText('No hay transferencias con esa búsqueda.',{exact:true}).waitFor();
  await transfers.getByLabel('Estado de la transferencia').selectOption('conciliada');
  await transfers.getByRole('button',{name:'Buscar transferencias'}).click();
  await transfers.getByText('Totales conciliados por cuenta',{exact:true}).click();
  const reconciliationExport=page.waitForEvent('download');
  await transfers.getByRole('button',{name:'Descargar totales conciliados en CSV'}).click();
  const reconciliationCsv=fs.readFileSync(await (await reconciliationExport).path(),'utf8').split('\r\n');
  assert.ok(reconciliationCsv[0].endsWith(';"Contrato";"Cobros desde";"Cobros hasta"'));
  assert.ok(reconciliationCsv[1].endsWith(`;"Banco ficticio";"ARS";"1";"17,25";"Conciliada";"CUENTAS-UI-001";"${date}";"${date}"`));
  assert.equal(reconciliationCsv.length,2);
  await transfers.getByRole('link',{name:'Volver a Cartera',exact:true}).click();
  await page.waitForURL(url=>{
   const original=new URLSearchParams(new URL(portfolioUrl).hash.split('?')[1]);
   const current=new URLSearchParams(url.hash.split('?')[1]);
   return ['informe','q','desde','hasta'].every(key=>current.get(key)===original.get(key));
  });
  const table=page.getByRole('table',{name:'Cartera por contrato'});
  await table.getByRole('row').filter({hasText:'CUENTAS-UI-001'}).getByText('ARS 17,25',{exact:true}).waitFor();
  assert.equal(await pending.count(),0);
 });
 await caso('Cartera identifica anulaciones sin fecha sin mezclarlas con el total del período',async()=>{
  const paymentId=require('node:crypto').randomUUID();
  const date=`${testYear}-01-22`;
  await pool.query(`insert into pagos_manuales
    (id,pasajero_id,fecha,monto_centavos,medio,concepto,actor_username,estado,anulado_por,motivo_anulacion)
    select $1,id,$2,1250,'efectivo','Cobro histórico ficticio','importacion_historica_local',
      'anulado','importacion_historica_local','Anulado en la fuente ficticia'
    from pasajeros where legacy_id=$3`,[paymentId,date,paxId]);
  await page.goto(base+'/admin/#/admin/pagos?'+new URLSearchParams({
   informe:'cartera',q:'CUENTAS-UI-001',desde:date,hasta:date
  }));
  const historical=page.getByRole('table',{name:'Cobros anulados sin fecha de anulación'});
  await historical.getByRole('cell',{name:'ARS 12,50',exact:true}).waitFor();
  assert.equal(await page.getByRole('table',{name:'Anulaciones por contrato',exact:true}).count(),0);
  const ready=page.waitForEvent('download');
  await page.getByRole('button',{name:'Exportar detalle de anulaciones en CSV',exact:true}).click();
  const csv=fs.readFileSync(await (await ready).path(),'utf8');
  assert.ok(csv.includes(`"CUENTAS-UI-001";"${paymentId}";"${date}";"";"Anulación";"ARS";"12,50"`));
  const otherDate=`${testYear}-01-23`;
  await page.getByLabel('Hasta',{exact:true}).fill(otherDate);
  await page.getByLabel('Desde',{exact:true}).fill(otherDate);
  await page.getByRole('button',{name:'Filtrar',exact:true}).click();
  await historical.waitFor({state:'hidden'});
  assert.equal(await page.getByRole('button',{name:'Exportar detalle de anulaciones en CSV'}).count(),0);
 });
 assert.deepEqual(errors,[]);console.log(`${results.filter(r=>r[0]==='ok').length}/${results.length} aprobados; ${process.env.EAA_TEST_POSTGRES_LOCAL==='1'?'PostgreSQL temporal':'PGlite'}.`);if(results.some(r=>r[0]!=='ok'))process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await browser?.close();if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});
