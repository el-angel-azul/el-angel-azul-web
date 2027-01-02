require('../helpers/sin-secretos');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-local-cartera-mora-42',
  EAA_ATENCION_USERS:'agente1',EAA_AGENTE1_PASSWORD:'Prueba-local-atencion-42',EAA_AGENTE3_PASSWORD:'Prueba-local-administracion-42'
});
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const {seedStudentDemo}=require('../helpers/demo-estudiantil');
const db=require('../../lib/db');
const {createAppServer}=require('../../server');
const {crearCuentaAdministracion,cambiarCuenta}=require('../helpers/cuenta-administracion');

async function seedPlannedWithdrawals(pool,contract) {
  const {randomUUID}=require('node:crypto');
  const accounts=require('../../lib/student-accounts'),ledger=require('../../lib/payments-ledger');
  const day=offset=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
  const {secondDue}=require('../../lib/installment-surcharge'),{inscriptoEl}=require('../helpers/inscripto-el');
  const overdue=day(-75),plans=[];
  // Hace 15 días siempre cae en una cuota que ya está en mora y todavía no llegó a su segundo 15.
  for(const [index,[apellido,vencimiento,pagado]] of [['Impaga Ficticia',overdue],['Parcial Ficticia',overdue,'50000'],['Prevista Ficticia',day(-15)]].entries()) {
    const {rows:[{id:plan}]}=await pool.query("insert into planes_pago(contrato_id,nombre,cuotas) values($1,$2,2) returning id",[contract.contrato_id,'Plan ficticio previstas '+index]);
    plans.push(plan);
    const current=(await accounts.plans()).find(row=>row.id===plan);
    const cuota=(numero,vence)=>({concepto:'Cuota '+numero,vencimiento:vence,monto:'150000',segundoVencimiento:secondDue(vence),recargoSegundo:'20000'});
    const configured=await accounts.configure(plan,{version:current.version,planVersion:current.planVersion,moneda:'ARS',total:'300000',
      cuotas:[cuota(1,vencimiento),cuota(2,day(60))]},'admin');
    const {rows:[pax]}=await pool.query(`with persona as (insert into personas(nombre,apellido,numero_documento) values('Prueba',$1,$2) returning id)
      insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado)
      select persona.id,c.viaje_id,c.grupo_id,c.id,$3,'activo' from persona,contratos c where c.id=$4 returning id`,
      [apellido,String(47990001+index),plan,contract.contrato_id]);
    await inscriptoEl(pool,day(-400),()=>accounts.confirm(pax.id,{planId:plan,version:configured.version,planVersion:configured.planVersion},'admin'));
    if(pagado) {
      const {pago}=await ledger.create({id:randomUUID(),pasajeroId:pax.id,fecha:day(-1),monto:pagado,medio:'transferencia',concepto:'Cobro ficticio parcial'},'admin');
      await accounts.allocate({id:randomUUID(),pagoId:pago.id,cuotaId:(await accounts.summary(pax.id)).cuotas[0].id,monto:pagado},'admin');
    }
  }
  return {plans,overdue};
}

async function run(){
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('../helpers/postgres-local').crearPostgresLocal() : await crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  let browser;
  try {
    await seedStudentDemo(pool,{withDelinquency:true,withDeparture:true});
    await crearCuentaAdministracion(pool,'agente3');
    const {rows:[contract]}=await pool.query(`select p.contrato_id, g.colegio_id, c.inscripcion_codigo from pasajeros p
      join personas pe on pe.id=p.persona_id join contratos c on c.id=p.contrato_id
      join grupos g on g.id=c.grupo_id where pe.nombre='Bruno'`);
    await require('../../lib/contract-information').save(contract.contrato_id,{
      revision:0,requisitos:['autorizacion'],avisos:[]
    },'admin');

    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
    const context=await browser.newContext({viewport:{width:390,height:844}});
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const login=await context.request.post(origin+'/api/admin/login',{
      headers:{Origin:origin},data:{username:'agente1',password:process.env.EAA_AGENTE1_PASSWORD}
    });
    assert.equal(login.status(),200);
    assert.equal((await context.request.get(origin+'/api/admin/finanzas/cartera')).status(),403);
    // La cola de próximas suspensiones se consulta en un día fijo del mes que viene, sin depender de hoy.
    const attention=require('../../lib/attention');
    const nextMonth=(months,day)=>{
      const [year,month]=require('../../lib/student-delinquency').todayInCordoba().split('-').map(Number);
      return new Date(Date.UTC(year,month-1+months,day)).toISOString().slice(0,10);
    };
    let queueDay=nextMonth(1,5);
    const readQueue=attention.delinquencyQueue;
    attention.delinquencyQueue=params=>readQueue(params,params.get('estado')==='proxima'?{today:queueDay}:undefined);
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const manager=await browser.newContext();
    await manager.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    try {
      const adminLogin=await manager.request.post(origin+'/api/admin/login',{
        headers:{Origin:origin},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}
      });
      assert.equal(adminLogin.status(),200);
      const portfolio=await manager.newPage();
      portfolio.setDefaultTimeout(8000);
      await portfolio.goto(origin+'/admin/#/admin/pagos?informe=cartera&q=66727');
      await portfolio.getByRole('link',{name:/con cuotas vencidas del contrato 66727/}).click();
      await portfolio.getByText(/Contrato seleccionado · 66727/).waitFor();
      await portfolio.goto(origin+'/admin/#/admin/atencion?vista=cuenta-grupal&id='+contract.contrato_id);
      await portfolio.getByText('Simular segundo vencimiento del grupo',{exact:true}).click();
      const simulation=portfolio.locator('[data-group-simulation]');
      const simulatedDate='2027-03-20';
      const expectedResponse=await manager.request.get(origin+'/api/admin/finanzas/contratos/'+contract.contrato_id+'/simular-segundo-vencimiento?fecha='+simulatedDate);
      assert.equal(expectedResponse.status(),200);const expected=await expectedResponse.json();
      await simulation.getByLabel('Fecha de simulación').fill(simulatedDate);
      await simulation.getByRole('button',{name:'Calcular simulación'}).click();
      await simulation.getByText('Pendiente de cuotas simulado',{exact:true}).waitFor();
      const formatted=new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format((BigInt(expected.pendiente_proyectado_centavos)/100n).toString()+'.'+String(BigInt(expected.pendiente_proyectado_centavos)%100n).padStart(2,'0'));
      assert.equal(await simulation.locator('dt').filter({hasText:'Pendiente de cuotas simulado'}).locator('..').locator('dd').textContent(),formatted);
      await simulation.getByLabel('Fecha de simulación').fill('2027-03-21');
      assert.equal(await simulation.getByText('Pendiente de cuotas simulado',{exact:true}).count(),0);

    } finally {
      await manager.close();
    }
    // Bajas previstas: tres pasajeros ficticios, dos con la primera cuota vencida hace más de dos meses.
    const {plans,overdue:expectedDue}=await seedPlannedWithdrawals(pool,contract);
    const activos=async()=>(await pool.query("select count(*)::int as n from pasajeros where estado='activo'")).rows[0].n;
    const activeBefore=await activos();
    await page.goto(origin+'/admin/#/admin/atencion?vista=mora');
    await page.getByRole('link',{name:'Bajas previstas',exact:true}).click();
    await page.getByText(/La baja automática está apagada.*Consultar esta pantalla no da bajas/).waitFor();
    const entera=page.getByRole('row').filter({hasText:'Impaga Ficticia'}),parcial=page.getByRole('row').filter({hasText:'Parcial Ficticia'});
    await entera.getByText('Correspondería la baja',{exact:true}).waitFor();
    const expectedDates=await (async({dates,calendar})=>dates(expectedDue.slice(0,8)+'16',(await calendar(pool)).holidays))(require('../../lib/student-planned-withdrawals'));
    const shortDate=iso=>new Intl.DateTimeFormat('es-AR',{timeZone:'America/Argentina/Cordoba',dateStyle:'short'}).format(new Date(iso+'T12:00:00Z'));
    await entera.getByText('En mora desde el '+shortDate(expectedDates.mora_desde),{exact:true}).waitFor();
    await entera.getByText('15 del segundo mes: '+shortDate(expectedDates.segundo_15),{exact:true}).waitFor();
    await entera.getByRole('cell',{name:shortDate(expectedDates.baja_desde)}).waitFor();
    await entera.getByText(/Incluye \$\s20[.\s]000,00 de recargo/).waitFor();
    await page.getByRole('row').filter({hasText:'Prevista Ficticia'}).getByText('Prevista si no paga',{exact:true}).waitFor();
    await parcial.getByText('A revisar',{exact:true}).waitFor();
    await parcial.getByText('Pagó una parte de la cuota: la baja la decide una persona.',{exact:true}).waitFor();
    assert.equal(await page.locator('.at-content').getByRole('button',{name:/baja/i}).count(),0,'la lista no ofrece dar bajas');
    assert.equal(await page.locator('[data-automatic-withdrawals],[data-withdrawal-pause]').count(),0,'Atención solo consulta');
    if(process.env.E2E_SCREENSHOTS) {
      await page.screenshot({path:process.env.E2E_SCREENSHOTS+'/bajas-previstas-celular.png',fullPage:true});
      await page.setViewportSize({width:1440,height:1400});
      await page.screenshot({path:process.env.E2E_SCREENSHOTS+'/bajas-previstas.png'});
      await page.setViewportSize({width:390,height:844});
    }
    await page.getByLabel('Buscar por pasajero, colegio o contrato').fill('Parcial');
    await page.getByRole('button',{name:'Buscar',exact:true}).click();
    await entera.waitFor({state:'detached'});
    await parcial.waitFor();
    assert.equal(await page.getByRole('link',{name:'Bajas previstas',exact:true}).getAttribute('aria-current'),'page');
    await parcial.getByRole('link',{name:'Ver cuenta'}).click();
    await page.getByRole('heading',{name:/Parcial Ficticia/}).waitFor();
    assert.equal(await activos(),activeBefore);
    assert.equal((await pool.query('select count(*)::int as n from solicitudes_baja')).rows[0].n,0);
    // Quedan inactivos para que el resto del recorrido conserve sus cantidades.
    await pool.query("update pasajeros set estado='pendiente' where plan_pago_id=any($1::uuid[])",[plans]);

    const wrongContract=await context.request.get(origin+'/api/admin/atencion/mora?contrato='+require('node:crypto').randomUUID());
    assert.deepEqual((await wrongContract.json()).rows,[]);
    await page.goto(origin+'/admin/#/admin/atencion?vista=mora&contrato='+contract.contrato_id);
    await page.getByText(/Contrato seleccionado · 66727/).waitFor();
    await page.getByRole('heading',{name:'Seguimiento de mora'}).waitFor();
    await page.getByRole('searchbox').fill('Bruno');
    await page.getByRole('button',{name:'Buscar',exact:true}).click();
    await page.waitForURL(url=>new URLSearchParams(url.hash.split('?')[1]).get('q')==='Bruno');
    assert.match(page.url(),new RegExp('contrato='+contract.contrato_id));
    const row=page.getByRole('row').filter({hasText:'Bruno'});
    await row.getByRole('cell',{name:/Suspendido por mora/}).waitFor();
    await row.getByText('1 cuota',{exact:true}).waitFor();
    const states=page.getByRole('navigation',{name:'Estado de mora'});
    await states.getByRole('link',{name:'Suspendidos'}).click();
    await page.waitForURL(/estado=suspendido/);
    await row.getByRole('cell',{name:/Suspendido por mora/}).waitFor();
    await states.getByRole('link',{name:'Suspensión en los próximos 3 días'}).click();
    await page.getByText('No hay casos para revisar en esta página',{exact:true}).waitFor();
    await states.getByRole('link',{name:'Todos',exact:true}).click();
    await row.getByRole('cell',{name:/Suspendido por mora/}).waitFor();
    queueDay=nextMonth(1,14);
    {
      const alertAccounts=require('../../lib/student-accounts');
      const plan=(await alertAccounts.plans()).find(item=>item.contrato_id===contract.contrato_id&&item.cuotas===6);
      const updated=await alertAccounts.configure(plan.id,{
        version:plan.version,planVersion:plan.planVersion,total:plan.total_centavos,moneda:'ARS',
        cuotas:plan.cronograma.map((quota,index)=>({
          concepto:quota.concepto,monto:quota.monto_centavos,vencimiento:nextMonth(1+index,15)
        }))
      },'admin');
      const fixture=require('../helpers/ficha-ficticia');
      const data=fixture({colegioId:contract.colegio_id,planPagoId:updated.id,documento:'45996755'});
      const publicContext=await db.contextoInscripcion({codigo:contract.inscripcion_codigo});
      const form=await db.insertFichaPublica({
        ...data,pasajeroNombre:'Pasajero de prueba',pasajeroApellido:'Aviso ficticio',
        responsableNumeroDocumento:'22345678',responsableCuilCuit:'20223456785',
        responsableEmail:'aviso-mora@example.com',
        pasajeroNacimiento:'2015-03-14',nivel:'Primaria',destino:'Villa Carlos Paz',grado:'6°',
        inscripcionCodigo:contract.inscripcion_codigo
      },publicContext);
      const detail=await attention.ficha(form.id);
      await attention.review(form.id,{
        estado:'aprobada',familiaConfirmo:true,version:detail.version,
        planVersion:updated.planVersion,planCondicionesVersion:updated.version
      },'admin');
    }
    const queueUrl=page.url();
    await page.route('**/api/admin/atencion/mora?estado=proxima&limite=5',route=>route.fulfill({
      status:503,json:{error:'Indisponibilidad ficticia'}
    }),{times:1});
    await page.goto(origin+'/admin/#/admin/atencion?vista=inicio');
    await page.getByText('No pudimos consultar las suspensiones próximas.',{exact:false}).waitFor();
    await page.getByRole('button',{name:'Reintentar suspensiones próximas'}).click();
    assert.equal(page.url().split('#')[1],'/admin/atencion?vista=inicio');
    const upcomingAlerts=page.getByRole('region',{name:'Suspensiones próximas'});
    await upcomingAlerts.getByRole('link',{name:'Aviso ficticio, Pasajero de prueba'}).waitFor();
    await upcomingAlerts.getByRole('link',{name:'Ver suspensiones previstas en los próximos 3 días'}).click();
    await page.waitForURL(/vista=mora&estado=proxima/);
    await page.getByRole('row').filter({hasText:'Aviso ficticio'})
      .getByText('Suspensión prevista en 2 días',{exact:true}).waitFor();
    await page.getByRole('row').filter({hasText:'Aviso ficticio'}).getByText('Cuota por vencer').waitFor();
    await page.getByRole('row').filter({hasText:'Aviso ficticio'}).getByText('Todavía sin vencer',{exact:true}).waitFor();
    await page.goto(queueUrl);
    await page.reload();
    await row.getByRole('cell',{name:/Suspendido por mora/}).waitFor();
    const debtCell=row.getByRole('cell').filter({hasText:'Primer vencimiento:'});
    await debtCell.getByText(/Segundo vencimiento pactado: .*268[.\s]000/).waitFor();
    assert.match(await debtCell.innerText(),/^\$\s*268[.\s]000,00\s*Incluye \$\s*20[.\s]000,00 de recargo/);
    await row.getByRole('link',{name:'Ver o anotar seguimiento'}).click();
    await page.getByRole('link',{name:'Documentación',exact:true}).click();
    const requirements=page.locator('[data-at-document-requirements]');
    await requirements.getByText('Falta adjuntar',{exact:true}).waitFor();
    await requirements.getByText('Autorización',{exact:true}).waitFor();
    const id=new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('id');
    assert.equal((await context.request.get(origin+'/api/admin/documentos/pasajeros/'+id)).status(),403);
    assert.equal(await page.locator('[data-at-documents]').count(),0);
    await page.getByRole('link',{name:'Ficha médica',exact:true}).click();
    await page.getByText('Los datos de salud se consultan con un perfil autorizado.').waitFor();
    assert.equal(await page.getByRole('link',{name:'Acceso a Mi viaje',exact:true}).count(),0);
    assert.equal((await context.request.get(origin+'/api/admin/pasajeros/'+id+'/ficha-medica')).status(),403);
    await page.getByRole('link',{name:'Seguimiento',exact:true}).click();
    const notes=page.locator('[data-at-notes]');
    await notes.getByText(/la familia consultó en persona/).waitFor();
    assert.equal(await notes.locator('form').isVisible(),false,'Atención lee el seguimiento sin poder anotar');
    await cambiarCuenta(page,origin,'agente3');
    const note='La familia vino en persona y acordó consultar a Caja el lunes.';
    await notes.getByRole('textbox',{name:'Nueva nota de atención presencial'}).fill(note);
    const today=require('../../lib/student-delinquency').todayInCordoba();
    await notes.getByLabel('Recordar el (opcional)').fill(today);
    const noteResponse=page.waitForResponse(response=>response.url().endsWith('/notas')&&response.request().method()==='POST');

    await notes.getByRole('button',{name:'Guardar nota'}).click();
    await notes.getByText('Nota guardada. El historial quedó actualizado.').waitFor();
    await page.reload();
    const saved=notes.locator('article').filter({hasText:note});
    await saved.getByText('agente3',{exact:true}).waitFor();
    assert.match(await saved.innerText(),/Presencial/);
    assert.equal(await saved.count(),1);
    const written=await noteResponse;
    const notePath=written.url();
    const noteInput=written.request().postDataJSON();
    const repeat=body=>context.request.post(notePath,{headers:{Origin:origin},data:body});
    assert.equal((await repeat(noteInput)).status(),200);
    assert.equal((await repeat({...noteInput,recordarEl:''})).status(),409);
    const futureNote='Seguimiento futuro ficticio';
    const futureId=require('node:crypto').randomUUID();
    assert.equal((await repeat({...noteInput,id:futureId,texto:futureNote,recordarEl:'2099-01-05'})).status(),201);
    const administrator=await browser.newContext();
    await administrator.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    try {
      const adminLogin=await administrator.request.post(origin+'/api/admin/login',{
        headers:{Origin:origin},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}
      });
      assert.equal(adminLogin.status(),200);
      const start=await administrator.newPage();
      await start.goto(origin+'/admin/#/admin?vista=resumen');
      const alert=start.getByRole('link',{name:'Recordatorios de Atención para hoy',exact:true});
      await alert.locator('..').getByText('1',{exact:true}).waitFor();
      await alert.click();
      await start.getByText(note,{exact:true}).waitFor();
      assert.equal(await start.getByText(futureNote,{exact:true}).count(),0);
    } finally {
      await administrator.close();
    }
    const profilePath=page.url();
    await page.goto(origin+'/admin/#/admin/atencion');
    const due=page.getByRole('link',{name:/Recordatorios para hoy/});
    await due.getByText('1',{exact:true}).waitFor();
    await due.click();
    const pending=page.getByRole('row').filter({hasText:note});
    await pending.getByText('Hoy',{exact:true}).waitFor();
    assert.equal(await page.getByText(futureNote,{exact:true}).count(),0);
    const noteLink=pending.getByRole('link',{name:/Bruno/});
    assert.ok((await noteLink.getAttribute('href')).includes('seccion=seguimiento'));
    await pending.getByRole('button',{name:'Marcar realizado'}).click();
    await page.getByText('Recordatorio realizado.',{exact:true}).waitFor();
    await page.getByText('No hay recordatorios pendientes en esta página.',{exact:true}).waitFor();
    const complete=await context.request.post(origin+'/api/admin/atencion/recordatorios/'+noteInput.id+'/completar',
      {headers:{Origin:origin},data:{}});
    assert.equal(complete.status(),200);
    assert.equal((await complete.json()).completado,false);
    const {rows:[reminder]}=await pool.query(
      'select completado_por from atencion_recordatorios where nota_id=$1',[noteInput.id]);
    assert.equal(reminder.completado_por,'agente3');
    const overview=await (await context.request.get(origin+'/api/admin/atencion/inicio')).json();
    assert.equal(overview.recordatorios_hoy,0);
    await page.getByRole('link',{name:'Pendientes',exact:true}).click();
    await page.getByText(futureNote,{exact:true}).waitFor();
    await page.getByRole('link',{name:'Realizados',exact:true}).click();
    const completed=page.getByRole('row').filter({hasText:note});
    await completed.getByRole('link',{name:/Bruno/}).waitFor();
    assert.match(await completed.getByRole('cell').last().innerText(),/^agente3/);
    assert.equal(await completed.getByRole('button',{name:'Marcar realizado'}).count(),0);
    await page.reload();
    await completed.waitFor();
    assert.equal((await context.request.get(origin+'/api/admin/atencion/recordatorios?estado=invalido')).status(),400);
    await cambiarCuenta(page,origin,'agente1');
    await page.goto(profilePath);
    await saved.waitFor();


    await page.getByRole('link',{name:'Chequera y pagos'}).click();
    const chequera=page.locator('[data-chequera]');
    await chequera.getByText(/cuota 1/i).first().waitFor();
    assert.equal(await page.getByRole('button',{name:/registrar cobro|rehabilitar/i}).count(),0);
    const notice=chequera.locator('.at-notice').filter({hasText:'Saldo de cuotas vencidas'});
    await notice.getByText('Viaje suspendido por mora.',{exact:true}).waitFor();
    assert.match(await notice.innerText(),/268[.\s]000,00, incluye \$\s20[.\s]000,00 de recargo/);
    const {mora}=await require('../../lib/student-accounts').summary(id);
    const localized=iso=>new Intl.DateTimeFormat('es-AR',{timeZone:'America/Argentina/Cordoba',dateStyle:'short'}).format(new Date(iso+'T12:00:00Z'));
    await chequera.getByText(`Último incumplimiento el ${localized(mora.ultimo_incumplimiento)}. Cuota ${mora.cuota_incumplimiento.numero} con vencimiento el ${localized(mora.cuota_incumplimiento.vencimiento)}.`,
      {exact:true}).waitFor();
    await pool.query(`insert into rehabilitaciones_viaje(pasajero_id,hasta_incumplimiento,actor,motivo)
      select p.id,'2024-06-19','caja1','Rehabilitación ficticia anterior'
      from pasajeros p join personas x on x.id=p.persona_id where x.nombre='Bruno'`);
    await page.reload();
    await chequera.getByText('Rehabilitaciones registradas por Caja',{exact:true}).click();
    const history=chequera.getByRole('row').filter({hasText:'Rehabilitación ficticia anterior'});
    await history.getByText('caja1',{exact:true}).waitFor();
    assert.equal(await history.count(),1);
    await history.getByText('Sin registro',{exact:true}).waitFor();
    const accountPath=page.url();
    const accounts=require('../../lib/student-accounts');
    const ledger=require('../../lib/payments-ledger');
    const overdue=(await accounts.summary(id)).cuotas.find(q=>q.estado==='vencida');
    const observer=await browser.newContext();
    await observer.request.post(origin+'/api/admin/login',{
      headers:{Origin:origin},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}
    });
    const observePath=origin+'/api/admin/finanzas/mora/pasajeros/'+id+'/observar';
    const options={headers:{Origin:origin},data:{}};
    assert.equal((await context.request.post(observePath,options)).status(),403);
    const observe=async()=> (await observer.request.post(observePath,options)).json();
    const checks=await Promise.all([observe(),observe()]);
    assert.equal(checks.filter(check=>check.registrado).length,1);
    assert.ok(checks.every(check=>check.estado==='suspendido'));
    process.env.EAA_MORA_HISTORIAL_AUTOMATICO='true';

    const recargo=overdue.recargo_desde&&today>=overdue.recargo_desde?Number(overdue.recargo_restante_centavos)/100:0;
    const monto=String(248000+recargo);
    const {pago}=await ledger.create({
      id:require('node:crypto').randomUUID(),pasajeroId:id,fecha:today,monto,
      medio:'efectivo',concepto:'Pago ficticio de cuota vencida'
    },'admin');
    await accounts.allocate({
      id:require('node:crypto').randomUUID(),pagoId:pago.id,cuotaId:overdue.id,monto
    },'admin');
    await page.goto(origin+'/admin/#/admin/atencion?vista=mora&q=Bruno');
    assert.equal((await accounts.summary(id)).mora.estado,'pendiente_rehabilitacion');
    assert.deepEqual(await observe(),{ok:true,registrado:false,estado:'pendiente_rehabilitacion'});
    await row.getByRole('cell',{name:/Rehabilitación pendiente de Caja/}).waitFor();
    await row.getByText('Cuotas vencidas saldadas',{exact:true}).waitFor();
    assert.equal(await row.getByText(/Segundo vencimiento pactado/).count(),0);
    const restored=await accounts.rehabilitate(id,{motivo:'Rehabilitación ficticia con cuota identificada'},'caja1');
    const {rows:[storedCause]}=await pool.query(`select cuota_incumplimiento_numero,
      cuota_incumplimiento_vencimiento::text from rehabilitaciones_viaje where id=$1`,[restored.id]);
    assert.deepEqual(storedCause,{
      cuota_incumplimiento_numero:mora.cuota_incumplimiento.numero,
      cuota_incumplimiento_vencimiento:mora.cuota_incumplimiento.vencimiento
    });
    assert.equal((await accounts.summary(id)).mora.estado,'al_dia');
    assert.deepEqual(await observe(),{ok:true,registrado:false,estado:'al_dia'});
    const beforeAnnulment=await context.request.get(origin+'/api/admin/atencion/inicio');
    assert.ok(!(await beforeAnnulment.json()).alertas_mora.some(alert=>alert.id===id));
    const {rows:transitions}=await pool.query('select estado,datos from historial_estados_mora where pasajero_id=$1 order by id',[id]);
    assert.deepEqual(transitions.map(row=>row.estado),['suspendido','pendiente_rehabilitacion','al_dia']);
    assert.deepEqual(transitions[0].datos.cuota_incumplimiento,mora.cuota_incumplimiento);

    await page.goto(accountPath);
    await chequera.getByText('Estados de mora observados',{exact:true}).click();
    const observed=chequera.locator('details').filter({has:page.getByText('Estados de mora observados',{exact:true})});
    await observed.getByRole('cell',{name:'Suspendido',exact:true}).waitFor();
    await observed.getByRole('cell',{name:'Al día',exact:true}).waitFor();
    await observer.close();
    await chequera.getByText('Rehabilitaciones registradas por Caja',{exact:true}).click();
    await chequera.getByRole('row').filter({hasText:'Rehabilitación ficticia con cuota identificada'})
      .getByText(`Cuota ${overdue.numero} · ${localized(overdue.vencimiento)}`,{exact:true}).waitFor();
    const annulment={version:pago._version,motivo:'Anulación de pago ficticio'};
    await ledger.annul(pago.id,annulment,'admin');
    await ledger.annul(pago.id,annulment,'admin');
    const {rows:afterAnnulment}=await pool.query(
      'select estado from historial_estados_mora where pasajero_id=$1 order by id',[id]);
    assert.deepEqual(afterAnnulment.map(row=>row.estado),['suspendido','pendiente_rehabilitacion','al_dia','suspendido']);
    await pool.query('update historial_estados_mora set observado_el=$2::date-1 where pasajero_id=$1',[id,today]);
    const {alertas_mora:olderAlerts}=await (await context.request.get(origin+'/api/admin/atencion/inicio')).json();
    const olderAlert=olderAlerts.find(alert=>alert.id===id);
    assert.equal(olderAlert.estado,'suspendido');
    assert.ok(olderAlert.observado_el<today);
    const alertsPage=await context.newPage();
    await alertsPage.goto(origin+'/admin/#/admin/atencion?vista=inicio');
    const alerts=alertsPage.getByRole('region',{name:'Alertas de mora activas'});
    const renewedAlert=alerts.getByRole('listitem').filter({hasText:'Bruno'});
    await renewedAlert.getByText(/Suspendido por mora/).waitFor();
    assert.equal(await renewedAlert.count(),1);
    await renewedAlert.getByRole('link',{name:/Bruno/}).click();
    await alertsPage.locator('[data-chequera]').getByText('Viaje suspendido por mora.',{exact:true}).waitFor();
    await alertsPage.close();
    await page.reload();
    const annulled=page.getByRole('row').filter({hasText:'Pago ficticio de cuota vencida'});
    await annulled.getByText('Anulación de pago ficticio · admin',{exact:true}).waitFor();
    await annulled.getByText(/Anulado el .* a las \d{2}:\d{2}/).waitFor();
    const download=page.waitForEvent('download');
    await page.getByRole('button',{name:'Exportar cuenta individual en CSV'}).click();
    const csv=require('node:fs').readFileSync(await (await download).path(),'utf8');
    assert.match(csv,/"Motivo de anulación";"Anulado por"/);
    assert.match(csv,/"Anulado por";"Fecha y hora de anulación \(Argentina\)"/);
    assert.match(csv,/"Anulación de pago ficticio";"admin";"\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}"/);
    assert.match(csv,/"Pago ficticio de cuota vencida";[^\r\n]*"Anulado";[^\r\n]*"Anulación de pago ficticio";"admin"/);
    const familyPayments=await ledger.passengerHistory(pool,id);
    assert.ok(familyPayments.every(row=>!Object.hasOwn(row,'motivo_anulacion')&&!Object.hasOwn(row,'anulado_por')));
    await notice.getByText('Viaje suspendido por mora.',{exact:true}).waitFor();
    assert.match(await notice.innerText(),/268[.\s]000/);
    await page.getByRole('link',{name:'Datos y tutor'}).click();
    const profile=page.locator('.at-section').filter({has:page.getByRole('heading',{name:'Pertenencia del pasajero'})});
    await profile.getByText('Salida ficticia Villa Carlos Paz',{exact:true}).waitFor();
    await profile.getByText('Fecha de regreso',{exact:true}).waitFor();
    await pool.query("update contingentes set activo=false,fecha_regreso=null where nombre='Salida ficticia Villa Carlos Paz'");
    await page.reload();
    await profile.getByText('Inactiva',{exact:true}).waitFor();
    await profile.getByText('A confirmar',{exact:true}).waitFor();
    await page.getByRole('link',{name:'Pasajeros',exact:true}).last().click();
    await page.getByRole('heading',{name:'Pasajeros',exact:true}).waitFor();
    await page.getByRole('searchbox').fill('20-12345678-6');
    const familyQuery=page.waitForResponse(response=>response.url().includes('/atencion/pasajeros?') &&
      new URL(response.url()).searchParams.get('q')==='20-12345678-6');
    await page.getByRole('button',{name:'Buscar',exact:true}).click();
    assert.equal((await familyQuery).status(),200);
    const family=page.getByRole('region',{name:'Tabla de pasajero'});
    await family.getByRole('link',{name:/Demo Villa Carlos Paz, Bruno/}).waitFor();
    assert.equal(await family.locator('tbody tr').count(),3);
    await pool.query("update pasajeros set documentacion_estado='completa' where persona_id=(select id from personas where nombre='Bruno')");
    const select=page.locator('select[name=pendiente]');
    await select.selectOption('documentacion');
    const result=page.waitForResponse(response=>response.url().includes('/atencion/pasajeros?') &&
      new URL(response.url()).searchParams.get('pendiente')==='documentacion');
    await page.getByRole('button',{name:'Buscar',exact:true}).click();
    const filtered=await result;
    assert.equal(filtered.status(),200);
    assert.deepEqual((await filtered.json()).rows.map(row=>row.nombre).sort(),['Lucía','Sofía']);
    await family.getByRole('link',{name:/Demo Villa Carlos Paz, Bruno/}).waitFor({state:'hidden'});
    await family.getByRole('link',{name:/Demo Villa Carlos Paz, Lucía/}).waitFor();
    assert.equal(await family.locator('tbody tr').count(),2);
    await family.getByRole('link',{name:/Demo Villa Carlos Paz, Lucía/}).click();
    await page.getByRole('link',{name:'Chequera y pagos'}).click();
    await page.locator('[data-chequera]').getByRole('heading',{name:'Chequera del pasajero'}).waitFor();
    await page.locator('.at-back').getByText('Pasajeros',{exact:true}).click();
    await family.getByRole('link',{name:/Demo Villa Carlos Paz, Lucía/}).waitFor();
    assert.equal(await page.getByRole('searchbox').inputValue(),'20-12345678-6');
    assert.equal(await select.inputValue(),'documentacion');
    assert.equal(await family.locator('tbody tr').count(),2);
    await select.selectOption('plan');
    await page.getByRole('button',{name:'Buscar',exact:true}).click();
    await page.getByRole('heading',{name:'No encontramos resultados'}).waitFor();
    await page.route('**/api/admin/atencion/mora?estado=proxima&limite=5',async route=>{
      await context.clearCookies();
      await route.fulfill({status:401,contentType:'text/html',body:'<p>Sesión ficticia vencida</p>'});
    },{times:1});
    await page.goto(origin+'/admin/#/admin/atencion?vista=inicio');
    await page.getByRole('button',{name:'Ingresar al panel'}).waitFor();
    assert.equal(await page.getByRole('region',{name:'Suspensiones próximas'}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Reintentar suspensiones próximas'}).count(),0);
    assert.deepEqual(errors,[]);
    console.log('ok | Atención consulta la mora y la chequera, y conserva la nota presencial con su autor');
  } finally {
    await browser?.close();
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
