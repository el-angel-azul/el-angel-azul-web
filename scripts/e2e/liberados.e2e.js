require('../helpers/sin-secretos');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ATENCION_USERS:'agente1',EAA_AGENTE1_PASSWORD:'Prueba-local-atencion-42',
  EAA_AGENTE2_PASSWORD:'Prueba-local-agencia-42',
  EAA_CAJA_USERS:'agente4',EAA_AGENTE4_PASSWORD:'Prueba-local-liberados-caja-42',
  EAA_ADMIN_PASSWORD:'Prueba-local-liberados-42'
});
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const {seedStudentDemo}=require('../helpers/demo-estudiantil');
const db=require('../../lib/db');
const {createAppServer}=require('../../server');

async function run(){
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('../helpers/postgres-local').crearPostgresLocal() : await crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  let browser;
  try {
    await seedStudentDemo(pool,{withDelinquency:true});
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

    const {rows:[contract]}=await pool.query("select id,viaje_id from contratos where codigo_contrato='66727'");
    const today=require('../../lib/student-delinquency').todayInCordoba();
    await pool.query('update viajes set fecha_salida=$2::date+90 where id=$1',[contract.viaje_id,today]);
    const path=origin+'/admin/#/admin/atencion?vista=cuenta-grupal&id='+contract.id;
    const queuePath=origin+'/admin/#/admin/atencion?vista=cuenta-grupal&seccion=liberados&pendiente=liberados';
    const admin=await session('admin',process.env.EAA_ADMIN_PASSWORD);
    await admin.goto(path);
    const benefits=admin.locator('[data-group-benefits]');
    await benefits.getByText('Configurar regla',{exact:true}).click();
    const rule=benefits.locator('[data-benefit-rule]');
    await rule.locator('[name=cadaPasajeros]').fill('2');
    await rule.locator('[name=porcentajeGrupal]').fill('100');
    await rule.locator('[name=referencia]').fill('Cláusula ficticia de dos pasajeros por cupo.');
    await rule.getByRole('button',{name:'Guardar regla'}).click();
    await benefits.getByText(/Podés confirmar los cupos desde el/).waitFor();
    assert.equal(await benefits.locator('[data-benefit-confirm]').count(),0);

    await admin.goto(queuePath);
    await admin.getByText('No hay contratos con estos filtros.',{exact:true}).waitFor();
    await pool.query('update viajes set fecha_salida=$2::date+60 where id=$1',[contract.viaje_id,today]);
    const attentionHome=origin+'/admin/#/admin/atencion?vista=inicio';
    await admin.goto(attentionHome);
    const dueCheck=admin.getByRole('link',{name:/Controles de liberados pendientes/});
    await dueCheck.getByText('1',{exact:true}).waitFor();
    await dueCheck.click();
    await admin.getByRole('heading',{name:'Liberados por contrato',exact:true}).waitFor();
    await admin.getByRole('link',{name:'66727',exact:true}).click();
    const confirmation=benefits.locator('[data-benefit-confirm]');
    await confirmation.getByRole('checkbox').check();
    await confirmation.getByRole('button').click();
    const assignment=benefits.locator('[data-benefit-assign]');
    const passenger=assignment.locator('[name=pasajeroId]');
    await passenger.selectOption({label:await passenger.locator('option').filter({hasText:'Lucía'}).textContent()});
    await assignment.locator('[name=referencia]').fill('Asignación ficticia autorizada.');
    await assignment.getByRole('button').click();
    await benefits.getByText('1 de 1 cupos asignados.',{exact:true}).waitFor();
    assert.equal(await assignment.count(),0);
    await admin.goto(queuePath);
    await admin.getByText('No hay contratos con estos filtros.',{exact:true}).waitFor();
    await admin.goto(attentionHome);
    await admin.getByRole('heading',{name:'Solicitudes',exact:true}).waitFor();
    assert.equal(await dueCheck.count(),0);
    await admin.goto(path);
    await benefits.getByText('1 de 1 cupos asignados.',{exact:true}).waitFor();

    const register=benefits.getByRole('button',{name:'Registrar control'});
    await register.click();
    await benefits.getByRole('status').filter({hasText:'Control registrado.'}).waitFor();
    await register.click();
    await benefits.getByRole('status').filter({hasText:'El historial ya contiene este control.'}).waitFor();

    // Reprogramar la salida cambia la proyección y conserva el control confirmado.
    await pool.query('update viajes set fecha_salida=$2::date+45 where id=$1',[contract.viaje_id,today]);
    await admin.reload();
    await benefits.getByRole('heading',{name:'Proyección actual'}).waitFor();
    const snapshot=benefits.locator('[data-benefit-snapshot]');
    await snapshot.getByText('Cálculo confirmado',{exact:true}).click();
    await snapshot.getByRole('status').filter({hasText:/Confirmados: 1/}).waitFor();
    const asOf=new Intl.DateTimeFormat('es-AR',{timeZone:'America/Argentina/Cordoba',dateStyle:'short'})
      .format(new Date(today+'T12:00:00Z'));
    await snapshot.getByText(`Datos al ${asOf} · Regla confirmada versión 1`,{exact:true}).waitFor();
    const dates=await benefits.locator(':scope > dl, [data-benefit-snapshot] dl').evaluateAll(tables=>tables.map(table=>table.querySelector('dd').textContent));
    assert.equal(dates.length,2);
    assert.notEqual(dates[0],dates[1]);
    const inputs=benefits.getByRole('status').filter({hasText:/Cambios desde la confirmación/});
    await inputs.getByText(/fecha de control/).waitFor();
    assert.equal(await benefits.getByText(/Revisá el cambio antes de realizar nuevas asignaciones/).count(),0);
    await register.click();
    await benefits.getByRole('status').filter({hasText:'Control registrado.'}).waitFor();
    const {rows:[history]}=await pool.query(`select count(*)::int as total from eventos_administrativos
      where entidad_id=$1 and accion='observar_liberados'`,[contract.id]);
    assert.equal(history.total,2);
    await benefits.getByText(/Historial de cumplimiento/).waitFor();
    const {rows:otherPassengers}=await pool.query(`select p.id from pasajeros p
      join personas per on per.id=p.persona_id where p.contrato_id=$1 and p.estado='activo' and per.nombre<>'Lucía'`,[contract.id]);
    const otherIds=otherPassengers.map(row=>row.id);
    assert.ok(otherIds.length);
    await pool.query("update pasajeros set estado='pendiente' where id=any($1::uuid[])",[otherIds]);
    await admin.reload();
    await benefits.getByRole('status').filter({hasText:/proyección actual es de\s+0 y el cálculo confirmado es de 1/i}).waitFor();
    await inputs.getByText(/pasajeros activos/).waitFor();
    await benefits.getByText('1 de 1 cupos asignados.',{exact:true}).waitFor();
    const {rows:[preserved]}=await pool.query('select cantidad from confirmaciones_liberados where contrato_id=$1',[contract.id]);
    assert.equal(preserved.cantidad,1);
    await pool.query("update pasajeros set estado='activo' where id=any($1::uuid[])",[otherIds]);
    await admin.reload();
    await benefits.getByText('Liberados proyectados:',{exact:false}).waitFor();
    assert.equal(await benefits.getByText(/Revisá el cambio antes de realizar nuevas asignaciones/).count(),0);
    await pool.query('update viajes set fecha_salida=$2::date+60 where id=$1',[contract.viaje_id,today]);
    await admin.reload();
    await benefits.getByText('Liberados proyectados:',{exact:false}).waitFor();
    assert.equal(await inputs.count(),0);


    const attention=await session('agente1',process.env.EAA_AGENTE1_PASSWORD);
    await attention.goto(path);
    const readOnly=attention.locator('[data-group-benefits]');
    await readOnly.getByText('1 de 1 cupos asignados.',{exact:true}).waitFor();
    assert.equal(await readOnly.locator('form').count(),0);
    await readOnly.getByText('Ver pasajeros fuera de plan por mora',{exact:true}).click();
    const suspended=readOnly.getByRole('listitem').filter({hasText:'Bruno'});
    await suspended.getByText(/Suspendido por mora/).waitFor();
    assert.match(await suspended.getByRole('link').getAttribute('href'),/seccion=cuenta/);
    await readOnly.getByText(/Historial de cumplimiento/).waitFor();
    assert.equal(await readOnly.getByText(/admin · Regla 1 · 1 liberados/).count(),2);
    const historyUrl=origin+'/api/admin/atencion/contratos/'+contract.id+'/liberados';
    const attentionRequest=attention.context().request;
    const response=await attentionRequest.get(historyUrl);
    assert.equal(response.status(),200);
    const observed=await response.json();
    assert.equal(observed.observaciones.length,2);
    assert.notEqual(observed.observaciones[0].detalle.control.fecha_control,
      observed.observaciones[1].detalle.control.fecha_control);
    assert.equal((await attentionRequest.post(historyUrl+'/observar',{
      headers:{Origin:origin},data:{huella:observed.huella}
    })).status(),403);
    assert.equal((await admin.context().request.post(historyUrl+'/observar',{
      headers:{Origin:origin},data:{huella:'revision-desactualizada'}
    })).status(),409);
    assert.equal((await (await attentionRequest.get(historyUrl)).json()).observaciones.length,2);
    await pool.query('update viajes set fecha_salida=$2::date+60 where id=$1',[contract.viaje_id,today]);
    const adminRequest=admin.context().request;
    const latest=await (await adminRequest.get(historyUrl)).json();
    const duplicateResponses=await Promise.all([adminRequest,adminRequest].map(request=>request.post(historyUrl+'/observar',{
      headers:{Origin:origin},data:{huella:latest.huella}
    })));
    assert.deepEqual(duplicateResponses.map(response=>response.status()).sort(),[200,201]);
    assert.equal((await (await attentionRequest.get(historyUrl)).json()).observaciones.length,3);
    await pool.query(`create function rechazar_control_liberados_ficticio() returns trigger language plpgsql as $$
      begin if new.accion='observar_liberados' then raise exception 'Fallo ficticio de auditoría'; end if; return new; end $$`);
    await pool.query(`create trigger rechazar_control_liberados_ficticio before insert on eventos_administrativos
      for each row execute function rechazar_control_liberados_ficticio()`);
    await pool.query('update viajes set fecha_salida=$2::date+61 where id=$1',[contract.viaje_id,today]);
    const revised=await (await adminRequest.get(historyUrl)).json();
    const input={headers:{Origin:origin},data:{huella:revised.huella}};
    try {
      assert.equal((await adminRequest.post(historyUrl+'/observar',input)).status(),500);
      assert.equal((await (await attentionRequest.get(historyUrl)).json()).observaciones.length,3);
    } finally {
      await pool.query('drop trigger rechazar_control_liberados_ficticio on eventos_administrativos');
    }
    assert.equal((await adminRequest.post(historyUrl+'/observar',input)).status(),201);
    assert.equal((await (await attentionRequest.get(historyUrl)).json()).observaciones.length,4);
    await readOnly.getByRole('link',{name:/Ver estado de cuenta de Lucía/}).click();
    await attention.getByRole('heading',{name:'Chequera del pasajero'}).waitFor();
    await attention.getByRole('heading',{name:'Pagos registrados por Caja'}).waitFor();
    await attention.getByRole('row').filter({hasText:'Cobro ficticio cuota 1'}).waitFor();
    await attention.getByText(/Liberado · cupo 1 del contrato 66727/).waitFor();
    assert.equal((await pool.query('select count(*)::int as n from pagos_manuales')).rows[0].n,1);
    await pool.query(`insert into pagos_manuales
      (id,pasajero_id,fecha,monto_centavos,medio,concepto,actor_username)
      select gen_random_uuid(),pasajero_id,'2027-08-01',1,'efectivo','Movimiento de paginación '||n,'admin'
      from pagos_manuales cross join generate_series(1,100) n where concepto='Cobro ficticio cuota 1'`);
    await attention.reload();
    await attention.getByRole('link',{name:'Pagos anteriores',exact:true}).click();
    await attention.getByRole('row').filter({hasText:'Cobro ficticio cuota 1'}).waitFor();
    assert.equal(await attention.getByRole('link',{name:'Pagos anteriores',exact:true}).count(),0);
    await attention.getByRole('link',{name:'Pagos más recientes',exact:true}).click();
    await attention.getByRole('row').filter({hasText:'Movimiento de paginación 100'}).waitFor();
    assert.equal(await attention.getByRole('row').filter({hasText:'Cobro ficticio cuota 1'}).count(),0);
    const passengerId=new URLSearchParams(new URL(attention.url()).hash.split('?')[1]).get('id');
    const detail=origin+'/api/admin/atencion/pasajeros/'+passengerId;
    const request=attention.context().request;
    assert.equal((await request.get(detail+'?offset=-1')).status(),400);
    const agency=await session('agente2',process.env.EAA_AGENTE2_PASSWORD);
    assert.equal((await agency.context().request.get(detail+'?offset=100')).status(),403);
    assert.equal((await agency.context().request.get(detail+'/cuenta-exportacion')).status(),403);
    const cash=require('../../lib/cash-register');
    const ledger=require('../../lib/payments-ledger');
    const {randomUUID}=require('node:crypto');
    const sessionId=randomUUID();
    await cash.open({id:sessionId,inicial:{ARS:'0'}},'admin');
    const movementId=randomUUID();
    await ledger.create({id:movementId,pasajeroId:passengerId,fecha:'2027-08-02',monto:'1.01',
      medio:'efectivo',concepto:'Cobro ficticio convertido',moneda:'USD',
      cajaSesionId:sessionId,cotizacion:'1000.500001',cotizacionConfirmada:true},'admin');
    await attention.reload();
    const convertedRow=attention.getByRole('row').filter({hasText:'Cobro ficticio convertido'});
    await convertedRow.getByText(/Cotización: 1[.\s]000,500001 ARS por USD/).waitFor();
    const transferId=randomUUID();
    await ledger.create({id:transferId,pasajeroId:passengerId,fecha:'2027-08-02',monto:'10',medio:'transferencia',
      concepto:'Transferencia ficticia para exportar',cajaSesionId:sessionId},'admin');
    const downloaded=attention.waitForEvent('download');
    await attention.getByRole('button',{name:'Exportar cuenta individual en CSV'}).click();
    const csv=require('node:fs').readFileSync(await (await downloaded).path(),'utf8');
    assert.match(csv,/Cobro ficticio cuota 1/);
    assert.ok(csv.includes(`"${movementId}";"USD";"1,01";"ARS";"1000,500001";"1010,51";"1010,51"`),csv.split('\r\n').find(line=>line.includes(movementId)&&line.includes('USD')));
    assert.equal(csv.split('\r\n').filter(line=>line.includes('Movimiento de paginación ')).length,100);
    assert.ok(csv.includes(`"${transferId}";"Confirmado";"";"Pendiente de verificar"`));
    await cash.reconcile({pagoId:transferId,cuenta:'Banco ficticio',referencia:'EXTRACTO-FICTICIO-02',
      moneda:'ARS',monto:'10',fechaAcreditacion:'2026-08-03'},'admin');
    const reconciledDownload=attention.waitForEvent('download');
    await attention.getByRole('button',{name:'Exportar cuenta individual en CSV'}).click();
    const reconciledCsv=require('node:fs').readFileSync(await (await reconciledDownload).path(),'utf8');
    assert.ok(reconciledCsv.includes(`"${transferId}";"Confirmado";"2026-08-03";"Acreditación verificada"`));
    assert.doesNotMatch(reconciledCsv,/Banco ficticio|EXTRACTO-FICTICIO-02/);
    const payment=(await ledger.list()).find(row=>row.id===movementId);
    await ledger.annul(movementId,{motivo:'Anulación ficticia de conversión',version:payment._version},'admin');
    const transfer=(await ledger.list()).find(row=>row.id===transferId);
    await ledger.annul(transferId,{motivo:'Anulación ficticia de transferencia',version:transfer._version},'admin');
    const afterAnnul=attention.waitForEvent('download');
    await attention.getByRole('button',{name:'Exportar cuenta individual en CSV'}).click();
    const annulledCsv=require('node:fs').readFileSync(await (await afterAnnul).path(),'utf8');
    assert.ok(annulledCsv.includes(`"${movementId}";"USD";"1,01";"ARS";"1000,500001";"1010,51";"0,00"`));
    assert.ok(annulledCsv.includes(`"${transferId}";"Anulado";"2026-08-03";"Acreditada antes de la anulación"`));
    const accounts=require('../../lib/student-accounts');
    const {rows:[bruno]}=await pool.query(`select p.id from pasajeros p
      join personas per on per.id=p.persona_id where p.contrato_id=$1 and per.nombre='Bruno'`,[contract.id]);
    await admin.reload();
    await register.waitFor();
    const reviewBeforePayment=await (await adminRequest.get(historyUrl)).json();
    const brunoAccount=await accounts.summary(bruno.id);
    assert.equal(brunoAccount.mora.estado,'suspendido');
    const [vencida]=brunoAccount.cuotas;
    const monto=String(248000+(vencida.recargo_desde&&today>=vencida.recargo_desde?Number(vencida.recargo_restante_centavos)/100:0));
    const {pago:latePayment}=await ledger.create({id:randomUUID(),pasajeroId:bruno.id,fecha:today,
      monto,medio:'efectivo',concepto:'Cuota vencida ficticia',cajaSesionId:sessionId},'admin');
    await accounts.allocate({id:randomUUID(),pagoId:latePayment.id,cuotaId:vencida.id,
      monto},'admin');
    await attention.goto(path);
    await readOnly.getByText('Ver pasajeros fuera de plan por mora',{exact:true}).click();
    await suspended.getByText(/Rehabilitación pendiente de Caja/i).waitFor();
    const pending=await (await attentionRequest.get(historyUrl)).json();
    assert.equal(pending.proyeccion.fuera_de_plan,reviewBeforePayment.proyeccion.fuera_de_plan);
    assert.equal(pending.proyeccion.suspendidos_por_mora,reviewBeforePayment.proyeccion.suspendidos_por_mora-1);
    assert.equal(pending.proyeccion.pendientes_rehabilitacion,reviewBeforePayment.proyeccion.pendientes_rehabilitacion+1);
    assert.notEqual(pending.huella,reviewBeforePayment.huella);
    assert.equal((await adminRequest.post(historyUrl+'/observar',{
      headers:{Origin:origin},data:{huella:reviewBeforePayment.huella}
    })).status(),409);
    assert.equal(pending.observaciones.length,reviewBeforePayment.observaciones.length);
    await register.click();
    const refresh=benefits.getByRole('status').filter({hasText:'Se actualizaron los datos.'});
    await refresh.waitFor();
    assert.equal(await refresh.evaluate(element=>element===document.activeElement),true);
    await benefits.getByText('Ver pasajeros fuera de plan por mora',{exact:true}).click();
    await benefits.getByRole('listitem').filter({hasText:'Bruno'}).getByText(/Rehabilitación pendiente de Caja/i).waitFor();
    const afterRefresh=await (await adminRequest.get(historyUrl)).json();
    assert.equal(afterRefresh.observaciones.length,reviewBeforePayment.observaciones.length);
    await register.click();
    await benefits.getByRole('status').filter({hasText:'Control registrado.'}).waitFor();
    const recorded=await (await adminRequest.get(historyUrl)).json();
    assert.equal(recorded.observaciones.length,reviewBeforePayment.observaciones.length+1);
    assert.equal(recorded.observaciones[0].detalle.control.pendientes_rehabilitacion,
      pending.proyeccion.pendientes_rehabilitacion);
    const releaseUrl=origin+'/api/admin/finanzas/mora/pasajeros/'+bruno.id+'/rehabilitar';
    const releaseOptions={headers:{Origin:origin},data:{motivo:'Caja verificó la cuota vencida ficticia'}};
    assert.equal((await attentionRequest.post(releaseUrl,releaseOptions)).status(),403);
    const cashier=await session('agente4',process.env.EAA_AGENTE4_PASSWORD);
    assert.equal((await cashier.context().request.post(releaseUrl,releaseOptions)).status(),201);
    await attention.reload();
    await readOnly.getByText('1 de 1 cupos asignados.',{exact:true}).waitFor();
    const released=await (await attentionRequest.get(historyUrl)).json();
    assert.equal(released.fueraDePlan.some(passenger=>passenger.id===bruno.id),false);
    assert.deepEqual(released.fueraDePlan,pending.fueraDePlan.filter(passenger=>passenger.id!==bruno.id));
    assert.equal(released.proyeccion.fuera_de_plan,pending.proyeccion.fuera_de_plan-1);
    assert.equal(released.confirmacion.cantidad,1);
    assert.equal(released.asignaciones[0].pasajero_id,passengerId);
    console.log('ok | Pagar la cuota cambia el estado y solo Caja rehabilita; Liberados conserva el cupo confirmado');

    assert.deepEqual(errors,[]);
    console.log('ok | Administración confirma y asigna el cupo, y Atención lo consulta desde la ficha');
  } finally {
    await browser?.close();
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
