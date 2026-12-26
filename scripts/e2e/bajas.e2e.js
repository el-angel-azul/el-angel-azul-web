require('../helpers/sin-secretos');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ATENCION_USERS:'agente1',EAA_AGENTE1_PASSWORD:'Prueba-local-atencion-42',EAA_AGENTE3_PASSWORD:'Prueba-local-administracion-42',
  EAA_CAJA_USERS:'agente4',EAA_AGENTE4_PASSWORD:'Prueba-local-caja-42',EAA_ADMIN_PASSWORD:'Prueba-local-bajas-42'
});
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const {seedStudentDemo}=require('../helpers/demo-estudiantil');
const db=require('../../lib/db');
const {createAppServer}=require('../../server');
const {crearCuentaAdministracion,cambiarCuenta}=require('../helpers/cuenta-administracion');

async function run(){
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('../helpers/postgres-local').crearPostgresLocal() : await crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  let browser;
  try {
    await seedStudentDemo(pool,{withDelinquency:true});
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
    const {rows:[suspended]}=await pool.query("select p.id from pasajeros p join personas pe on pe.id=p.persona_id where pe.nombre='Bruno'");
    const accounts=require('../../lib/student-accounts');
    const prior=await accounts.summary(passenger.id);
    assert.equal(prior.pagado_centavos,'67500000');
    assert.equal((await accounts.summary(suspended.id)).mora.estado,'suspendido');
    const path=origin+'/admin/#/admin/atencion?vista=pasajeros&seccion=bajas&id='+passenger.id;
    const attention=await session('agente1',process.env.EAA_AGENTE1_PASSWORD);
    await attention.goto(path);
    const documents=require('../../lib/documents');
    const objects=new Map();
    documents.__test.setStorage({configured:()=>true,put:async(key,bytes)=>objects.set(key,Buffer.from(bytes)),
      get:async key=>objects.get(key),remove:async key=>objects.delete(key)});
    const pdf=await require('pdf-lib').PDFDocument.create();
    pdf.addPage().drawText('Solicitud de baja ficticia');
    const writtenPdf=Buffer.from(await pdf.save());
    const file={id:randomUUID(),nombre:'Pedido escrito ficticio.pdf',mime:'application/pdf',tipo:'otro',
      contenidoBase64:writtenPdf.toString('base64')};
    const admin=await session('admin',process.env.EAA_ADMIN_PASSWORD);
    const upload=await admin.request.post(origin+'/api/admin/documentos/pasajeros/'+passenger.id,{
      headers:{Origin:origin},data:file
    });
    assert.equal(upload.status(),201);
    const {documento:original}=await upload.json();
    const other=await documents.upload('pasajeros',suspended.id,{...file,id:randomUUID()},'agente1');
    const create=attention.locator('[data-withdrawal-create]');
    await attention.getByRole('link',{name:'Baja',exact:true}).waitFor();
    await attention.waitForLoadState('networkidle');
    assert.equal(await create.count(),0,'Atención consulta las bajas sin poder pedirlas');
    await cambiarCuenta(attention,origin,'agente3');
    const rejected=await attention.request.post(origin+'/api/admin/atencion/pasajeros/'+passenger.id+'/bajas',{
      headers:{Origin:origin},data:{id:randomUUID(),canal:'escrito',motivo:'Pedido ficticio',escritoDocumentoId:other.documento.id}
    });
    assert.equal(rejected.status(),409);
    await attention.getByRole('link',{name:'Consultar contrato e inscripción'}).click();
    await attention.getByRole('link',{name:'Ver contrato grupal'}).waitFor();
    await attention.getByRole('link',{name:'Baja',exact:true}).click();
    await create.getByLabel('Canal del pedido').selectOption('escrito');
    await create.getByLabel('Escrito original (opcional)').selectOption(original.id);
    await create.getByLabel('Motivo del pedido').fill('Pedido escrito ficticio de la familia.');
    await create.getByRole('button',{name:'Registrar solicitud'}).click();
    await attention.getByText('Pendiente de decisión',{exact:true}).waitFor();
    await cambiarCuenta(attention,origin,'agente1');
    const writtenRequest=attention.locator('article').filter({hasText:'Pedido escrito ficticio de la familia.'});
    await writtenRequest.getByText(/agente3 · Escrito/).waitFor();
    const originalLink=writtenRequest.getByRole('link',{name:/Descargar escrito original/});
    const download=await attention.request.get(origin+await originalLink.getAttribute('href'));
    assert.equal(download.status(),200);
    assert.deepEqual(await download.body(),writtenPdf);
    const linkedPath=await originalLink.getAttribute('href');
    assert.equal((await attention.request.get(origin+linkedPath.replace(passenger.id,suspended.id))).status(),404);
    assert.equal((await attention.request.get(origin+'/api/admin/documentos/'+other.documento.id+'/archivo')).status(),403);
    const {rows:[request]}=await pool.query('select id,escrito_documento_id from solicitudes_baja where pasajero_id=$1',[passenger.id]);
    assert.equal(request.escrito_documento_id,original.id);
    await assert.rejects(pool.query('update solicitudes_baja set escrito_documento_id=null where id=$1',[request.id]),
      {code:'23514'});
    const sharing=await admin.request.post(origin+'/api/admin/documentos/'+original.id+'/revisar',{
      headers:{Origin:origin},data:{version:original._version,estado:'aprobado',visibleFamilia:true,observaciones:''}
    });
    assert.equal(sharing.status(),409);
    assert.equal(await attention.locator('[data-withdrawal-decision]').count(),0);

    await admin.goto(path);
    await admin.getByText('Consultar condiciones firmadas',{exact:true}).click();
    await admin.getByText('Este contrato todavía no tiene condiciones firmadas registradas.',{exact:true}).waitFor();
    await admin.getByRole('link',{name:'Abrir contrato grupal completo'}).click();
    await admin.getByRole('link',{name:'Volver a la solicitud de baja'}).click();
    await admin.getByText('Registrar decisión del dueño',{exact:true}).click();
    const decision=admin.locator('[data-withdrawal-decision]');
    await decision.getByLabel('Nombre del dueño consultado').fill('Dueño ficticio');
    await decision.getByLabel('Motivo de la decisión').fill('Autoriza revisar los importes de la baja de prueba.');
    await decision.getByRole('checkbox').check();
    await decision.getByRole('button',{name:'Guardar decisión'}).click();
    await admin.getByText(/Pagado al decidir:.*675[.\s]000/).waitFor();
    await admin.getByText('Liquidación de baja',{exact:true}).click();
    const draft=admin.locator('[data-withdrawal-draft]');
    const timing=draft.locator('[data-withdrawal-timing]');
    await timing.getByText(/no tiene una salida programada/).waitFor();
    const {rows:[departure]}=await pool.query(`insert into contingentes(viaje_id,nombre,fecha_salida)
      select p.viaje_id,'Salida ficticia para baja',
        (s.registrada_en at time zone 'America/Argentina/Cordoba')::date+45
      from solicitudes_baja s join pasajeros p on p.id=s.pasajero_id where s.id=$1 returning id`,[request.id]);
    await pool.query(`insert into contingente_grupos(contingente_id,grupo_id,viaje_id)
      select $1,grupo_id,viaje_id from pasajeros where id=$2`,[departure.id,passenger.id]);
    await pool.query('update pasajeros set contingente_id=$1 where id=$2',[departure.id,passenger.id]);
    await admin.reload();
    await admin.getByText('Liquidación de baja',{exact:true}).click();
    await timing.getByText(/45 días corridos desde el registro hasta la salida/).waitFor();
    await pool.query('update contingentes set fecha_salida=fecha_salida-50 where id=$1',[departure.id]);
    await admin.reload();
    await admin.getByText('Liquidación de baja',{exact:true}).click();
    await timing.getByText(/Solicitud registrada 5 días corridos después de la salida/).waitFor();
    await draft.locator('[name=clausula]').fill('Cláusula ficticia para verificar la baja.');
    await draft.locator('[name=valorViaje]').fill('1350000');
    await draft.locator('[name=retencion]').fill('675000');
    await draft.locator('[name=devolucion]').fill('0,01');
    await draft.locator('[data-withdrawal-limit]').getByText(/superan lo cobrado en .*0,01/).waitFor();
    await draft.getByRole('button',{name:'Guardar borrador'}).click();
    await draft.getByRole('alert').getByText('La retención y la devolución previstas superan lo efectivamente cobrado.').waitFor();
    assert.equal((await pool.query('select count(*)::int as n from liquidaciones_baja')).rows[0].n,0);
    assert.equal(await draft.locator('[name=devolucion]').inputValue(),'0,01');
    await draft.locator('[name=retencion]').fill('20');
    await draft.locator('[name=devolucion]').fill('50');
    await draft.locator('[data-withdrawal-limit]').getByText(/Quedan .*674[.\s]930,00/).waitFor();
    await draft.getByRole('button',{name:'Guardar borrador'}).click();
    const approval=admin.locator('[data-withdrawal-final="aprobar-liquidacion"]');
    await approval.locator('[name=autoridad]').fill('Dueño ficticio');
    await approval.getByRole('checkbox').check();
    await approval.getByRole('button').click();
    await admin.locator('[data-withdrawal-final="ejecutar"]').waitFor();
    await admin.getByText(/Salida al preparar la revisión:.*Solicitud registrada 5 días después de la salida/).waitFor();
    await pool.query('update contingentes set fecha_salida=fecha_salida+50 where id=$1',[departure.id]);
    await admin.reload();
    await timing.getByText(/45 días corridos desde el registro hasta la salida/).waitFor();
    const dateChange=admin.getByRole('status').filter({hasText:'La salida cambió desde esta revisión.'});
    await dateChange.getByText(/Fecha programada actual:/).waitFor();
    await admin.getByText(/Salida al preparar la revisión:.*Solicitud registrada 5 días después de la salida/).waitFor();
    await draft.locator('[name=clausula]').fill('Cláusula ficticia revisada para la baja.');
    await draft.locator('[name=valorViaje]').fill('1460000,25');
    await draft.getByRole('button',{name:'Guardar borrador'}).click();
    await dateChange.waitFor({state:'hidden'});
    await approval.locator('[name=autoridad]').fill('Dueño ficticio');
    await approval.getByRole('checkbox').check();
    await approval.getByRole('button').click();
    const execution=admin.locator('[data-withdrawal-final="ejecutar"]');
    await execution.getByRole('checkbox').check();
    await execution.getByRole('button').click();
    await admin.getByRole('status').filter({hasText:'Baja ejecutada.'}).waitFor();
    await admin.getByText(/Salida al preparar la revisión:.*45 días desde la solicitud hasta la salida/).waitFor();
    const {rows:timelines}=await pool.query(`select revision,dias_hasta_salida_al_preparar
      from liquidaciones_baja where solicitud_id=$1 order by revision`,[request.id]);
    assert.deepEqual(timelines,[{revision:1,dias_hasta_salida_al_preparar:-5},{revision:2,dias_hasta_salida_al_preparar:45}]);


    const after=await accounts.summary(passenger.id);
    assert.equal(after.pagado_centavos,prior.pagado_centavos);
    assert.equal(after.cuotas[0].imputado_centavos,prior.cuotas[0].imputado_centavos);
    assert.equal(after.cuotas[0].estado,'pagada');
    assert.equal(after.mora.estado,'no_activo');
    assert.equal((await accounts.summary(suspended.id)).mora.estado,'suspendido');
    const {rows:[suspension]}=await pool.query(`select estado,
      (select count(*)::int from solicitudes_baja where pasajero_id=$1) as bajas
      from pasajeros where id=$1`,[suspended.id]);
    assert.deepEqual(suspension,{estado:'activo',bajas:0});

    await admin.getByText('Devolución pendiente de registrar',{exact:true}).waitFor();
    await attention.reload();
    await attention.getByText('Revisiones anteriores',{exact:true}).click();
    const firstRevision=attention.getByRole('listitem').filter({hasText:'Cláusula ficticia para verificar la baja.'});
    await firstRevision.getByText(/Autorizó: Dueño ficticio · Registró: admin/).waitFor();
    await firstRevision.getByText(/Valor .*1[.\s]350[.\s]000,00/).waitFor();
    await firstRevision.getByText(/Cobrado sin distribuir .*674[.\s]930,00/).waitFor();
    await attention.getByText('Cobrado sin distribuir',{exact:true}).locator('..').getByText(/674[.\s]930,00/).waitFor();
    const pdfReady=attention.waitForEvent('download');
    const revisionLink=firstRevision.getByRole('link',{name:'Descargar liquidación aprobada · revisión 1'});
    await revisionLink.click();
    const revisionPdf=await pdfReady;
    assert.equal(revisionPdf.suggestedFilename(),'liquidacion-baja-r1.pdf');
    const pdfBytes=fs.readFileSync(await revisionPdf.path());
    const pdfDocument=await require('pdf-lib').PDFDocument.load(pdfBytes);
    assert.equal(pdfDocument.getTitle(),'Liquidación de baja aprobada');
    assert.equal(pdfDocument.getPageCount(),1);
    function statementText(document) {
      const {decodePDFRawStream}=require('pdf-lib');
      const contents=document.getPage(0).node.Contents();
      return contents.asArray().flatMap(ref=>{
        const operators=Buffer.from(decodePDFRawStream(document.context.lookup(ref)).decode()).toString();
        return [...operators.matchAll(/<([0-9A-F]+)> Tj/g)].map(match=>Buffer.from(match[1],'hex').toString('latin1'));
      }).join(' ');
    }
    assert.match(statementText(pdfDocument),/Días corridos desde la salida hasta la solicitud: 5/);
    const secondDownload=attention.waitForEvent('download');
    await attention.getByRole('link',{name:'Descargar liquidación aprobada · revisión 2'}).click();
    const secondPdf=await secondDownload;
    assert.equal(secondPdf.suggestedFilename(),'liquidacion-baja-r2.pdf');
    const secondBytes=fs.readFileSync(await secondPdf.path());
    const secondDocument=await require('pdf-lib').PDFDocument.load(secondBytes);
    assert.match(statementText(secondDocument),/Días corridos desde la solicitud hasta la salida: 45/);
    if(process.env.E2E_SCREENSHOTS) fs.writeFileSync(process.env.E2E_SCREENSHOTS+'/liquidacion-baja-r2.pdf',secondBytes);
    const revisionHref=await revisionLink.getAttribute('href');
    const swapped=revisionHref.replace(passenger.id,suspended.id);
    assert.equal((await attention.context().request.get(origin+swapped)).status(),404);
    if(process.env.E2E_SCREENSHOTS) fs.writeFileSync(process.env.E2E_SCREENSHOTS+'/liquidacion-baja-r1.pdf',pdfBytes);

    const currentTripValue=attention.getByText('Valor actualizado del viaje',{exact:true}).locator('..');
    await currentTripValue.getByText(/1[.\s]460[.\s]000,25/).waitFor();
    assert.equal(after.cuenta.total_centavos,prior.cuenta.total_centavos);
    const statement=await attention.context().newPage();
    await statement.goto(path.replace('seccion=bajas','seccion=cuenta'));
    async function exportStatement() {
      const ready=statement.waitForEvent('download');
      await statement.getByRole('button',{name:'Exportar cuenta individual en CSV'}).click();
      const file=await ready;
      assert.equal(file.suggestedFilename(),'cuenta-individual.csv');
      return fs.readFileSync(await file.path(),'utf8');
    }
    const pendingCsv=await exportStatement();
    assert.match(pendingCsv,/"Baja ejecutada";[^\r\n]*"ARS";"675000,00";"20,00";"675000,00";"50,00";"0,00";"1460000,25";"674930,00"/);
    assert.doesNotMatch(pendingCsv,/Fecha de devolución/);

    const cashier=await session('agente4',process.env.EAA_AGENTE4_PASSWORD);
    await cashier.goto(origin+'/admin/#/admin/caja');
    const desk=cashier.locator('[data-cash-desk]');
    await desk.locator('[data-cash-action="/abrir"] [name=conteo]').fill('ARS 100');
    await desk.getByRole('button',{name:'Abrir Caja'}).click();
    const refund=desk.locator('[data-cash-action="/devoluciones"]');
    await refund.locator('[name=solicitudId]').selectOption({index:1});
    await refund.locator('[name=referencia]').fill('DEV-FICTICIA-01');
    await refund.getByRole('checkbox').check();
    const refundEndpoint=origin+'/api/admin/caja/devoluciones';
    let firstRefund;
    await cashier.route(refundEndpoint,async route=>{
      firstRefund=route.request().postDataJSON();
      assert.equal((await route.fetch()).status(),200);
      await route.abort();
    },{times:1});
    await refund.getByRole('button',{name:'Guardar devolución'}).click();
    await refund.getByRole('alert').filter({hasText:/\S/}).waitFor();
    assert.equal(await refund.locator('[name=referencia]').inputValue(),'DEV-FICTICIA-01');
    assert.equal(await refund.locator('[name=solicitudId]').inputValue(),request.id);
    assert.equal(await refund.getByRole('checkbox').isChecked(),true);
    await refund.getByRole('button',{name:'Guardar devolución'}).click();
    await desk.getByText(/DEV-FICTICIA-01.*agente4/).waitFor();
    await desk.getByRole('table',{name:'Efectivo del turno'}).getByRole('cell',{name:'50,00',exact:true}).waitFor();
    const closing=desk.locator('[data-cash-action="/cerrar"]');
    await closing.locator('[name=conteo]').fill('ARS 50');
    await closing.getByRole('button',{name:'Confirmar cierre'}).click();
    await desk.getByText('Diferencias de efectivo por moneda',{exact:true}).waitFor();
    const {rows:[shift]}=await pool.query('select arqueo from caja_sesiones where cerrada_en is not null');
    assert.deepEqual(shift.arqueo.diferencia,{ARS:'0'});
    assert.equal(shift.arqueo.devoluciones[0].referencia,'DEV-FICTICIA-01');
    const retry=await cashier.request.post(refundEndpoint,{headers:{Origin:origin},data:firstRefund});
    assert.equal(retry.status(),200);
    const conflicting=await cashier.request.post(refundEndpoint,{
      headers:{Origin:origin},data:{...firstRefund,referencia:'DEV-FICTICIA-DISTINTA'}
    });
    assert.equal(conflicting.status(),409);
    const {rows:[refundAudit]}=await pool.query(`select count(*)::int as cantidad from eventos_administrativos
      where accion='registrar_devolucion' and detalle->>'solicitud_id'=$1`,[request.id]);
    assert.equal(refundAudit.cantidad,1);
    assert.equal(shift.arqueo.devoluciones.length,1);
    const closed=desk.locator('[data-cash-closed]').first();
    await closed.locator(':scope > summary').click();
    await closed.getByText(/Caja abierta el .* por agente4/).waitFor();
    const refundDate=new Date(shift.arqueo.devoluciones[0].creado_en).toLocaleString('es-AR',{
      timeZone:'America/Argentina/Cordoba',dateStyle:'short',timeStyle:'short',hourCycle:'h23'
    });
    const refundRow=closed.getByRole('listitem').filter({hasText:'DEV-FICTICIA-01'});
    assert.ok((await refundRow.innerText()).endsWith('agente4 · '+refundDate));


    await attention.reload();
    const caseHistory=attention.locator('[data-at-withdrawals]');
    await caseHistory.getByText('Devolución registrada',{exact:true}).waitFor();
    await caseHistory.getByText(/Comprobante: DEV-FICTICIA-01 · Registró: agente4/).waitFor();
    assert.equal(await caseHistory.getByText('Devolución pendiente de registrar',{exact:true}).count(),0);
    assert.equal((await pool.query('select count(*)::int as n from caja_devoluciones')).rows[0].n,1);
    const registeredCsv=await exportStatement();
    assert.match(registeredCsv,/"Baja ejecutada";[^\r\n]*"ARS";"675000,00";"20,00";"675000,00";"0,00";"50,00";"1460000,25";"674930,00"/);
    assert.match(registeredCsv,/"Efectivo";"DEV-FICTICIA-01";"agente4";"ARS";"50,00"/);
    assert.match(registeredCsv,/"Cobro ficticio cuota 1";"ARS";"675000,00";"Confirmado"/);
    const accountGrouping=await attention.context().request.get(origin+'/api/admin/atencion/contratos/'+prior.cuenta.contrato_id+'/cuenta?detalle=1');
    assert.equal(accountGrouping.status(),200);
    const group=await accountGrouping.json();
    assert.equal(group.cuentas_detalle.length,group.cuentas);
    assert.ok(group.cuentas_detalle.every(row=>row.id!==prior.cuenta.id));
    assert.equal(group.devoluciones_registradas,'5000');
    assert.equal(group.bajas_detalle.length,1);
    assert.equal(group.retenciones_por_bajas,'2000');
    assert.equal(group.cobrado_sin_distribuir_por_bajas,'67493000');
    assert.deepEqual(group.bajas_detalle.map(row=>[row.saldo_cancelado_centavos,row.devolucion_pendiente,row.devolucion_registrada]),
      [['67500000','0','5000']]);
    await statement.goto(origin+'/admin/#/admin/atencion?vista=cuenta-grupal&id='+prior.cuenta.contrato_id);
    const groupWithdrawals=statement.getByRole('region',{name:'Bajas y devoluciones del contrato'});
    await groupWithdrawals.getByText('Retenciones aprobadas',{exact:true}).locator('..').getByText(/20,00/).waitFor();
    await groupWithdrawals.getByText('Cobrado sin distribuir',{exact:true}).locator('..').getByText(/674[.\s]930,00/).waitFor();
    const groupDownload=statement.waitForEvent('download');
    await statement.getByRole('button',{name:'Exportar cuenta grupal en CSV'}).click();
    const groupCsv=fs.readFileSync(await (await groupDownload).path(),'utf8');
    assert.match(groupCsv,/"Solicitud de baja";"Contrato individual";"Fecha de baja"/);
    assert.match(groupCsv,/"675000,00";"0,00";"50,00";[^\r\n]*"Efectivo";"DEV-FICTICIA-01";"agente4";"675000,00";"20,00";"674930,00"/);
    assert.match(groupCsv,new RegExp(group.bajas_detalle[0].solicitud_id));
    assert.doesNotMatch(groupCsv,/45996701|Lucía/);

    await statement.close();

    await admin.goto(origin+'/admin/#/admin?vista=resumen');
    await admin.getByRole('link',{name:'Baja · Baja ejecutada',exact:true}).click();
    await admin.getByText('Devolución registrada',{exact:true}).waitFor();

    // Con una cuota vencida: la baja autorizada se cancela, se vuelve a pedir y se concreta con la deuda registrada.
    const debtor=await accounts.summary(suspended.id);
    const debtorPath=path.replace(passenger.id,suspended.id);
    await admin.goto(debtorPath);
    async function authorize(reason) {
      const form=admin.locator('[data-withdrawal-create]');
      await form.getByLabel('Motivo del pedido').fill(reason);
      await form.getByRole('button',{name:'Registrar solicitud'}).click();
      await admin.getByText('Registrar decisión del dueño',{exact:true}).click();
      await decision.locator('[data-withdrawal-debt]').getByText(/Tiene .*248[.\s]000,00 de cuotas vencidas sin pagar/).waitFor();
      await decision.getByLabel('Nombre del dueño consultado').fill('Dueño ficticio');
      await decision.getByLabel('Motivo de la decisión').fill('Autoriza la baja con la deuda registrada.');
      await decision.getByRole('checkbox').check();
      await decision.getByRole('button',{name:'Guardar decisión'}).click();
      await admin.getByText('Autorizada por el dueño',{exact:true}).waitFor();
    }
    await authorize('Primer pedido ficticio con deuda.');
    await admin.getByText('Cancelar solicitud autorizada',{exact:true}).click();
    const cancellation=admin.locator('[data-withdrawal-cancel]');
    await cancellation.getByLabel('Motivo de la cancelación').fill('La familia ficticia sigue en el viaje.');
    await cancellation.getByRole('checkbox').check();
    if(process.env.E2E_SCREENSHOTS) await admin.screenshot({path:process.env.E2E_SCREENSHOTS+'/baja-cancelar.png',fullPage:true});
    await cancellation.getByRole('button',{name:'Cancelar solicitud'}).click();
    await admin.getByRole('status').filter({hasText:'Solicitud cancelada.'}).waitFor();
    await admin.locator('article').filter({hasText:'La familia ficticia sigue en el viaje.'}).getByText('Cancelada',{exact:true}).waitFor();
    assert.equal(await cancellation.count(),0);
    assert.deepEqual(await accounts.summary(suspended.id),debtor);

    await authorize('Segundo pedido ficticio con deuda.');
    await admin.getByText('Liquidación de baja',{exact:true}).click();
    await draft.locator('[name=clausula]').fill('Cláusula ficticia para una baja con deuda.');
    await draft.locator('[name=valorViaje]').fill('1488000');
    await draft.locator('[name=retencion]').fill('0');
    await draft.locator('[name=devolucion]').fill('0');
    await draft.getByRole('button',{name:'Guardar borrador'}).click();
    await approval.locator('[name=autoridad]').fill('Dueño ficticio');
    await approval.getByRole('checkbox').check();
    await approval.getByRole('button').click();
    await execution.locator('[data-withdrawal-debt]').waitFor();
    await execution.getByRole('checkbox').check();
    await execution.getByRole('button').click();
    await admin.getByRole('status').filter({hasText:'Baja ejecutada.'}).waitFor();
    await admin.getByText('Deuda vencida registrada',{exact:true}).locator('..').getByText(/248[.\s]000,00/).waitFor();
    assert.equal(await cancellation.count(),0);
    if(process.env.E2E_SCREENSHOTS) await admin.screenshot({path:process.env.E2E_SCREENSHOTS+'/baja-con-deuda.png',fullPage:true});
    await admin.getByRole('link',{name:'Consultar chequera y pagos'}).click();
    await admin.getByText(/Deuda vencida registrada: .*248[.\s]000,00/).waitFor();
    await admin.goto(origin+'/admin/#/admin/atencion?vista=bajas&estado=cancelada');
    await admin.getByRole('row').filter({hasText:'Bruno'}).getByText('Cancelada',{exact:true}).waitFor();
    await admin.goto(origin+'/admin/#/admin/atencion?vista=cuenta-grupal&id='+prior.cuenta.contrato_id);
    await admin.getByText('Deuda vencida al dar de baja',{exact:true}).locator('..').getByText(/248[.\s]000,00/).waitFor();
    assert.deepEqual(errors,[]);
    console.log('ok | Atención registra el pedido, Administración ejecuta con autorización y Caja registra una devolución');
  } finally {
    await browser?.close();
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
