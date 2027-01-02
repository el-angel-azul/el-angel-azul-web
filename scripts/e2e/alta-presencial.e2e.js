require('../helpers/sin-secretos');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-local-alta-admin-42',
  EAA_VENTAS_USERS:'agente3',EAA_AGENTE3_PASSWORD:'Prueba-local-ventas-integral-42',
  EAA_ATENCION_USERS:'agente1',EAA_AGENTE1_PASSWORD:'Prueba-local-alta-42',EAA_AGENTE4_PASSWORD:'Prueba-local-alta-administracion-42',
  EAA_CAJA_USERS:'agente2',EAA_AGENTE2_PASSWORD:'Prueba-local-alta-caja-42'
});
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {exerciseCommercial}=require('../helpers/comercial-browser');
const {exerciseFinance}=require('../helpers/circuito-financiero');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const {seedStudentDemo}=require('../helpers/demo-estudiantil');
const fixture=require('../helpers/ficha-ficticia');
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
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
    const setup=await browser.newContext();
    await setup.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const post=async(path,data,status=200)=>{
      const response=await setup.request.post(origin+path,{headers:{Origin:origin},data});
      assert.equal(response.status(),status,await response.text());
      return response.json();
    };
    const save=async(sheet,row)=>{
      const result=await post('/api/google-sheets',{sheet,rows:[row],expectedVersions:{[row.id]:null}});
      assert.equal(result.ok,true,JSON.stringify(result));
      assert.deepEqual(result.failed ?? [],[]);
    };
    await post('/api/admin/login',{username:'admin',password:process.env.EAA_ADMIN_PASSWORD});
    const schoolId=randomUUID();
    const productId=randomUUID();
    await save('COLEGIOS',{id:schoolId,nombre:'Colegio ficticio Villa Carlos Paz',provincia:'Corrientes',activo:'TRUE'});
    await post('/api/admin/comercial/productos',{id:productId,titulo:'Villa Carlos Paz Primaria 2027',
      destino:'Villa Carlos Paz 2027',nivel:'Primaria',anio:2027,estado:'activo'});
    await save('GRUPOS',{id:'demo-vcp-grupo',colegio_id:schoolId,nivel:'Primaria',
      viaje:'Villa Carlos Paz 2027',curso:'6°',division:'A',pasajeros_esperados:4,estado:'Activo'});
    const automaticContract={id:'demo-vcp-contrato',grupo_id:'demo-vcp-grupo',generar_codigo:'1',estado:'Activo'};
    const withoutSeries=await post('/api/google-sheets',{sheet:'CONTRATOS',rows:[automaticContract],
      expectedVersions:{[automaticContract.id]:null}});
    assert.equal(withoutSeries.ok,false);
    assert.match(withoutSeries.error,/serie de contratos grupales/);
    await pool.query("insert into numeracion_estudiantil(clave,siguiente,paso,temporada_grupal) values ('contrato_grupal',66727,100,2027)");
    await save('CONTRATOS',automaticContract);
    const sequentialIds=['prueba-serie-1','prueba-serie-2'];
    await Promise.all(sequentialIds.map(id=>save('CONTRATOS',{...automaticContract,id,estado:'Borrador'})));
    const {rows:numberedContracts}=await pool.query('select legacy_id,codigo_contrato from contratos where legacy_id=any($1) order by codigo_contrato',[sequentialIds]);
    assert.deepEqual(numberedContracts.map(row=>row.codigo_contrato),['66827','66927']);
    for(const row of numberedContracts) {
      const stored=(await db.listContratosAdmin()).find(contract=>contract.id===row.legacy_id);
      await post('/api/google-sheets',{sheet:'CONTRATOS',deleteIds:[stored.id],
        expectedVersions:{[stored.id]:require('../../lib/admin-write').version(stored)}});
    }
    const {rows:[created]}=await pool.query(`select g.id as grupo_id,c.id as contrato_id,c.viaje_id,c.inscripcion_codigo
      from contratos c join grupos g on g.id=c.grupo_id
      where c.codigo_contrato='66727' and g.colegio_id=$1`,[schoolId]);
    assert.equal(created.viaje_id,productId);
    const duplicateId='demo-vcp-duplicado';
    const duplicate=await post('/api/google-sheets',{sheet:'CONTRATOS',rows:[
      {id:duplicateId,grupo_id:'demo-vcp-grupo',codigo_contrato:'66727',estado:'Activo'}
    ],expectedVersions:{[duplicateId]:null}});
    assert.equal(duplicate.ok,false);
    assert.equal((await pool.query("select count(*)::int as n from contratos where codigo_contrato='66727'")).rows[0].n,1);

    assert.equal((await pool.query('select count(*)::int as n from viajes')).rows[0].n,1);
    const plans=new Map();
    for(const cuotas of [2,6,12]) {
      const id=randomUUID();
      await save('PLANES_PAGO',{id,contrato_id:'demo-vcp-contrato',nombre:cuotas+' cuotas',cuotas,activo:'TRUE'});
      plans.set(cuotas,{id});
    }
    await seedStudentDemo(pool,{withDelinquency:true,structure:{
      school:{id:schoolId},trip:{id:productId},group:{id:created.grupo_id},
      contract:{id:created.contrato_id,inscripcion_codigo:created.inscripcion_codigo},plans
    },
      writeContractTerms:(id,terms)=>post('/api/admin/atencion/contratos/'+id,
        {...terms,fecha_limite_pago:'2027-06-30'}),
      writePlanConditions:async(id,terms)=>(await post('/api/admin/finanzas/planes/'+id,terms)).plan
    });
    await exerciseCommercial({
      pool,origin,browser,
      sellerPassword:process.env.EAA_AGENTE3_PASSWORD,
      adminPassword:process.env.EAA_ADMIN_PASSWORD
    });
    await post('/api/admin/login',{username:'admin',password:process.env.EAA_ADMIN_PASSWORD});
    const enrollmentPath='/api/admin/inscripciones/contratos/'+created.contrato_id;
    const enrollmentBefore=await setup.request.get(origin+enrollmentPath);
    assert.equal(enrollmentBefore.status(),200);
    const {contrato:enrollment}=await enrollmentBefore.json();
    const paused=await post(enrollmentPath,{version:enrollment._version,abierta:false});
    assert.equal(paused.contrato.enlace_habilitado,false);
    const finance=await setup.newPage();
    await finance.goto(origin+'/admin/#/admin/pagos');
    await finance.locator('.admin-account-plans summary').click();
    await finance.locator('[data-account-plan]').selectOption(plans.get(2).id);
    const editor=finance.locator('[data-account-conditions]');
    const total=editor.locator('[name="total"]');
    const beforeQuote=await total.inputValue();
    assert.notEqual(beforeQuote,'1488000.25');
    await editor.getByRole('button',{name:'Usar precio de la propuesta'}).click();
    assert.equal(await total.inputValue(),'1488000.25');
    const {planes:verifiedPlans}=await (await setup.request.get(origin+'/api/admin/finanzas/planes')).json();
    assert.equal(verifiedPlans.find(plan=>plan.id===plans.get(2).id).precio_propuesta_centavos,'148800025');
    assert.equal(verifiedPlans.find(plan=>plan.id===plans.get(2).id).total_centavos,'135000000');
    await editor.getByLabel('Concepto de la primera cuota').fill('Anticipo');
    await editor.locator('[name="monto_0"]').fill('100');
    await editor.locator('[name="monto_1"]').fill('1487900.25');
    await editor.getByRole('button',{name:'Guardar condiciones del plan'}).click();
    await editor.getByText('Condiciones guardadas.',{exact:false}).waitFor();
    const {rows:[oldAccount]}=await pool.query(`select a.total_centavos::text
      from cuentas_pasajeros_vigentes a join pasajeros p on p.id=a.pasajero_id
      join personas pe on pe.id=p.persona_id where pe.numero_documento='45996701'`);
    assert.equal(oldAccount.total_centavos,'135000000');
    await finance.close();
    const objects=new Map();
    require('../../lib/documents').__test.setStorage({
      configured:()=>true,put:async(key,bytes)=>objects.set(key,Buffer.from(bytes)),
      get:async key=>objects.get(key),remove:async key=>objects.delete(key)
    });
    const contractPdf=await require('pdf-lib').PDFDocument.create();
    contractPdf.addPage().drawText('Contrato firmado ficticio del grupo 66727');
    const contractBytes=Buffer.from(await contractPdf.save());
    const {documento}=await post('/api/admin/documentos/contratos/'+created.contrato_id,{
      id:randomUUID(),nombre:'Contrato ficticio 66727.pdf',mime:'application/pdf',tipo:'contrato_firmado',
      contenidoBase64:contractBytes.toString('base64')
    },201);
    const summaryPath='/api/admin/atencion/contratos/'+created.contrato_id+'/ficha-operativa.pdf';
    assert.equal((await setup.request.get(origin+summaryPath)).status(),409);
    const signaturePath='/api/admin/atencion/contratos/'+created.contrato_id+'/firma';
    const signature={documentoId:documento.id,fechaFirma:'2026-01-01',revision:1,confirmada:true,
      servicios:'Transporte y alojamiento ficticios',condiciones:'Condiciones de la simulación integral'};
    await post(signaturePath,signature,409);
    await post('/api/admin/documentos/'+documento.id+'/revisar',{
      version:documento._version,estado:'aprobado',visibleFamilia:false,observaciones:''
    });
    await post(signaturePath,signature,201);
    await post(signaturePath,signature);
    await post(signaturePath,{...signature,servicios:'Cambio ficticio posterior'},409);
    const {rows:[signedSnapshot]}=await pool.query(
      'select datos,servicios,condiciones,fecha_firma::text from condiciones_contratos_firmados where contrato_id=$1',[created.contrato_id]
    );
    assert.equal(signedSnapshot.datos.viaje_id,productId);
    assert.equal(String(signedSnapshot.datos.temporada),'2027');
    const commercialReport=await setup.newPage();
    try {
      // Simulate a catalog correction after signing without changing the contract.
      await pool.query("update viajes set anio=2028,destino='Otro destino ficticio' where id=$1",[productId]);
      await commercialReport.goto(origin+'/admin/#/admin/comercial?vista=reportes&temporada=2028');
      await commercialReport.getByRole('heading',{name:'Reportes comerciales'}).waitFor();
      assert.equal(await commercialReport.getByRole('link',{name:'66727',exact:true}).count(),0);
      await commercialReport.locator('[name=temporada]').fill('2027');
      await commercialReport.getByRole('button',{name:'Filtrar',exact:true}).click();
      await commercialReport.getByRole('link',{name:'66727',exact:true}).waitFor();
      await commercialReport.getByLabel('Destino del contrato').fill('Otro destino ficticio');
      await commercialReport.getByRole('button',{name:'Filtrar',exact:true}).click();
      await commercialReport.getByRole('link',{name:'66727',exact:true}).waitFor({state:'hidden'});
      await commercialReport.getByLabel('Destino del contrato').fill('Villa Carlos Paz');
      await commercialReport.getByRole('button',{name:'Filtrar',exact:true}).click();
      await commercialReport.getByRole('link',{name:'66727',exact:true}).waitFor();
      const seasons=commercialReport.getByRole('region',{name:'Contratos ganados por temporada'});
      await seasons.getByRole('row',{name:/2027 1 1/}).waitFor();
      const download=commercialReport.waitForEvent('download');
      await commercialReport.getByRole('button',{name:'Exportar contratos filtrados'}).click();
      const reportCsv=require('node:fs').readFileSync(await (await download).path(),'utf8');
      assert.match(reportCsv,/Fecha de corte/);
      const {rows:[exportEvent]}=await pool.query(`select actor_username,detalle from eventos_administrativos
        where entidad='reporte' and accion='exportar' order by id desc limit 1`);
      assert.equal(exportEvent.actor_username,'admin');
      assert.equal(exportEvent.detalle.reporte,'comercial');
      assert.equal(exportEvent.detalle.filas,1);
      assert.equal(exportEvent.detalle.filtros.temporada,'2027');
      assert.equal(exportEvent.detalle.filtros.destino,'Villa Carlos Paz');
      assert.ok(Number.isFinite(Date.parse(exportEvent.detalle.corte)));
      assert.ok(reportCsv.includes(exportEvent.detalle.corte));
      assert.match(reportCsv,/temporada=2027 · destino=Villa Carlos Paz/);
    } finally {
      await pool.query('update viajes set anio=2027,destino=$2 where id=$1',[productId,signedSnapshot.datos.destino]);
      await commercialReport.close();
    }
    console.log('ok | Comercial conserva destino y temporada firmados al corregir el catálogo');
    assert.equal(signedSnapshot.fecha_firma,signature.fechaFirma);
    assert.equal(signedSnapshot.condiciones,signature.condiciones);
    assert.equal(signedSnapshot.servicios,signature.servicios);
    assert.equal(signedSnapshot.datos.fecha_limite_pago,'2027-06-30');
    assert.equal(signedSnapshot.datos.suscriptores.length,2);
    assert.equal(signedSnapshot.datos.financiaciones.length,3);
    assert.equal(signedSnapshot.datos.financiaciones.find(plan=>plan.id===plans.get(2).id).total_centavos,'148800025');
    assert.ok(signedSnapshot.datos.propuesta_id);
    assert.equal(signedSnapshot.datos.precio_propuesta_centavos,'148800025');
    const addendumPdf=await require('pdf-lib').PDFDocument.create();
    addendumPdf.addPage().drawText('Adenda ficticia de horario para el contrato 66727');
    const addendumBytes=Buffer.from(await addendumPdf.save());
    const {documento:addendum}=await post('/api/admin/documentos/contratos/'+created.contrato_id,{
      id:randomUUID(),nombre:'Adenda ficticia 66727.pdf',mime:'application/pdf',tipo:'adenda_firmada',
      contenidoBase64:addendumBytes.toString('base64')
    },201);
    await post('/api/admin/documentos/'+addendum.id+'/revisar',{
      version:addendum._version,estado:'aprobado',visibleFamilia:false,observaciones:''
    });
    const addendaPath='/api/admin/atencion/contratos/'+created.contrato_id+'/adendas';
    const addendumFields={
      documentoId:addendum.id,fechaFirma:'2026-01-02',confirmada:true,resumen:'Cambio ficticio de horario'
    };
    assert.equal((await post(addendaPath,addendumFields,201)).numero,1);
    assert.equal((await post(addendaPath,addendumFields)).numero,1);
    await post(addendaPath,{...addendumFields,resumen:'Cambio de resumen posterior'},409);
    const {rows:contractEvents}=await pool.query(`select accion,actor_username
      from eventos_administrativos where entidad_id=$1 and accion in
      ('registrar_condiciones_firmadas','registrar_adenda_firmada') order by accion`,[created.contrato_id]);
    assert.deepEqual(contractEvents,[
      {accion:'registrar_adenda_firmada',actor_username:'admin'},
      {accion:'registrar_condiciones_firmadas',actor_username:'admin'}
    ]);

    const summaryPage=await setup.newPage();
    await summaryPage.goto(origin+'/admin/#/admin/atencion?'+new URLSearchParams({
      vista:'cuenta-grupal',id:created.contrato_id
    }));
    const [summaryDownload]=await Promise.all([
      summaryPage.waitForEvent('download'),
      summaryPage.getByRole('link',{name:'Descargar ficha operativa',exact:true}).click()
    ]);
    const summaryBytes=await require('node:fs/promises').readFile(await summaryDownload.path());
    const summaryPdf=await require('pdf-lib').PDFDocument.load(summaryBytes);
    assert.equal(summaryPdf.getTitle(),'Ficha operativa del contrato grupal');
    assert.ok(summaryPdf.getPageCount()>=1);
    assert.equal((await (await setup.request.get(origin+summaryPath)).body()).subarray(0,5).toString(),'%PDF-');
    if(process.env.E2E_ARTIFACT_DIR) {
      await summaryDownload.saveAs(require('node:path').join(process.env.E2E_ARTIFACT_DIR,'ficha-operativa-contrato.pdf'));
    }
    await summaryPage.close();

    const enabled=await post(enrollmentPath,{version:paused.contrato._version,abierta:true});
    assert.equal(enabled.contrato.enlace_habilitado,true);
    assert.equal(enabled.contrato.inscripcion_codigo,created.inscripcion_codigo);
    await setup.close();
    console.log('ok | El contrato firmado conserva la propuesta, el producto, los suscriptores y sus tres planes');
    const context=await browser.newContext({viewport:{width:390,height:844}});
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const login=await context.request.post(origin+'/api/admin/login',{
      headers:{Origin:origin},data:{username:'agente1',password:process.env.EAA_AGENTE1_PASSWORD}
    });
    assert.equal(login.status(),200);
    assert.equal((await context.request.get(origin+summaryPath)).status(),403);
    const page=await context.newPage();
    page.setDefaultTimeout(8000);

    const unauthenticated=await browser.newContext();
    const forged=await unauthenticated.request.post(origin+'/api/public/fichas',{
      headers:{Origin:origin},data:{modalidad:'presencial'}
    });
    assert.equal(forged.status(),401);
    await unauthenticated.close();

    await page.goto(origin+'/admin/#/admin/atencion?'+new URLSearchParams({vista:'cuenta-grupal',id:created.contrato_id}));
    const quotedPrice=page.getByText('Precio de la propuesta al registrar la firma',{exact:true}).locator('..');
    await quotedPrice.getByText(new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(1488000.25),
      {exact:true}).waitFor();
    await page.getByText(/Registrado por admin el/).waitFor();
    const historyEntry=page.locator('details').filter({has:page.locator('summary').filter({hasText:/^Adenda 1 ·/})});
    await historyEntry.locator('summary').click();
    await historyEntry.getByText(addendumFields.resumen,{exact:true}).waitFor();
    await historyEntry.getByText(/Registrada por admin el/).waitFor();
    assert.equal(await page.locator('summary').filter({hasText:/^Adenda [0-9]+ ·/}).count(),1);
    assert.equal(await page.getByRole('link',{name:'Descargar PDF de la adenda'}).count(),0);
    console.log('ok | Atención consulta el contrato original y una sola adenda con el operador y fecha registrados');
    await page.goto(origin+'/admin/#/admin/atencion');
    await page.getByRole('navigation',{name:'Secciones de Atención'}).waitFor();
    assert.equal(await page.getByRole('link',{name:'Nueva ficha'}).count(),0);
    await crearCuentaAdministracion(pool,'agente4');
    await cambiarCuenta(page,origin,'agente4');
    await page.goto(origin+'/admin/#/admin/atencion?vista=alta');
    await page.getByRole('searchbox').fill('66727');
    const nextPage=context.waitForEvent('page');
    await page.getByRole('link',{name:'Completar ficha'}).click();
    const formPage=await nextPage;
    formPage.setDefaultTimeout(8000);
    await formPage.getByText(/Inscripción presencial/).waitFor();
    await formPage.getByRole('link',{name:'Completar mi ficha de adhesión'}).click();
    const form=formPage.locator('[data-ficha-adhesion-form]');
    const document='45996705';
    const data={...fixture({documento:document}),pasajeroNacimiento:'2015-03-14'};
    for(let step=1;step<=3;step++) {
      await formPage.getByText(new RegExp('Paso '+step+' de 4')).waitFor();
      for(const [name,value] of Object.entries(data)) {
        if(['pasajeroNacimiento','responsableNacimiento','firma','aceptaCondiciones','planPagoId'].includes(name)||value===undefined) continue;
        const field=form.locator(`[name="${name}"]:visible`);
        if(!await field.count()) continue;
        if(await field.evaluate(node=>node.tagName==='SELECT')) await field.selectOption(value);
        else await field.fill(String(value));
      }
      for(const [name,value] of Object.entries({pasajeroNacimiento:data.pasajeroNacimiento,responsableNacimiento:data.responsableNacimiento})) {
        const [year,month,day]=value.split('-');
        const group=form.locator(`[data-dob-group="${name}"]:visible`);
        if(!await group.count()) continue;
        await group.locator('[data-dob-day]').fill(day);
        await group.locator('[data-dob-month]').fill(month);
        await group.locator('[data-dob-year]').fill(year);
      }
      await form.getByRole('button',{name:'Continuar',exact:true}).click();
    }
    await formPage.getByText(/Paso 4 de 4/).waitFor();
    assert.match(await form.locator('.ficha-wizard-summary').innerText(),new RegExp(`Revisá los datos con la familia[\\s\\S]*${document}`));
    const enabledPlans=form.locator('[name="planPagoId"]');
    assert.equal(await enabledPlans.count(),3);
    const signedPlans=new Map(signedSnapshot.datos.financiaciones.map(row=>[row.id,row]));
    for (const option of await enabledPlans.all()) {
      const plan=signedPlans.get(await option.inputValue());
      assert.ok(plan);
      const price=new Intl.NumberFormat('es-AR',{style:'currency',currency:plan.moneda})
        .format(Number(plan.total_centavos)/100);
      const optionText=await option.locator('..').innerText();
      assert.ok(optionText.includes(price),optionText);
    }
    const chosenPlanId=plans.get(2).id;
    await enabledPlans.and(form.locator(`[value="${chosenPlanId}"]`)).check();
    await form.locator('[data-ficha-signature-text]').fill('María Prueba');
    await form.locator('[name="aceptaCondiciones"]').check();
    await form.locator('[type="submit"]').click();
    await formPage.getByText('Recibimos tu ficha correctamente.').waitFor();
    const {rows:[submitted]}=await pool.query(`select f.id,i.origen,i.pasajero_id,i.plan_pago_id
      from fichas_adhesion f join inscripciones i on f.inscripcion_id=i.id where f.pasajero_numero_documento=$1`,[document]);
    assert.equal(submitted.origen,'admin_manual');
    assert.equal(submitted.pasajero_id,null);
    const {rows:[event]}=await pool.query("select actor_username from eventos_administrativos where entidad_id=$1 and accion='registrar_presencial'",[submitted.id]);
    assert.equal(event.actor_username,'agente4');
    const adminContext=await browser.newContext();
    await adminContext.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    assert.equal((await adminContext.request.post(origin+'/api/admin/login',{
      headers:{Origin:origin},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}
    })).status(),200);
    const legacyPage=await adminContext.newPage();
    legacyPage.setDefaultTimeout(8000);
    await legacyPage.goto(origin+'/admin/#/admin/fichas');
    await legacyPage.locator(`[data-ficha-select="${submitted.id}"]`).click();
    await legacyPage.locator('[data-ficha-start-review]').click();
    await legacyPage.getByText('Confirmá el plan y la chequera desde Atención.').waitFor();
    assert.equal(await legacyPage.locator('[data-ficha-aprobar]').count(),0);
    await legacyPage.getByRole('link',{name:'Revisar en Atención'}).click();
    await legacyPage.getByRole('heading',{name:'Revisar inscripción'}).waitFor();
    console.log('ok | Firma, canal presencial y actor registrados, sin crear la cuenta antes de revisar');

    await page.getByRole('navigation',{name:'Secciones de Atención'}).getByRole('link',{name:'Inscripciones'}).click();
    const search=page.getByRole('searchbox');
    const {rows:[partial]}=await pool.query(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,observaciones)
      select i.persona_id,i.viaje_id,i.grupo_id,i.contrato_id,i.plan_pago_id,$2 from fichas_adhesion f
      join inscripciones i on i.id=f.inscripcion_id where f.id=$1 returning id`,
      [submitted.id,`Creado desde ficha de adhesión ${submitted.id}.`]);
    await page.goto(origin+'/admin/#/admin/atencion');
    const openPartial=page.getByRole('link',{name:/Aprobaciones incompletas/});
    assert.match(await openPartial.innerText(),/1/);
    await openPartial.click();
    assert.equal(await page.locator('[data-at-search] select[name=estado]').inputValue(),'aprobacion_parcial');
    await page.getByRole('row').filter({hasText:document}).getByRole('link',{name:/Abrir Lucía/}).click();
    await page.getByText(/Una aprobación anterior guardó al pasajero/).waitFor();
    assert.equal(await page.locator('[data-at-review] option[value="aprobada"]').count(),0);
    assert.equal(await page.getByRole('link',{name:'Abrir revisión administrativa'}).count(),0);
    await legacyPage.goto(origin+'/admin/#/admin/atencion?vista=fichas&id='+submitted.id);
    await legacyPage.reload();
    await legacyPage.getByRole('link',{name:'Abrir revisión administrativa'}).click();
    await legacyPage.locator('[data-admin-fichas-detail]').getByText(document,{exact:true}).first().waitFor();
    await page.getByRole('link',{name:'Revisar pasajero registrado'}).click();
    await page.waitForURL(url=>url.hash.includes(partial.id));
    await page.getByRole('link',{name:'Chequera y pagos'}).waitFor();
    await pool.query('delete from pasajeros where id=$1',[partial.id]);
    await page.getByRole('navigation',{name:'Secciones de Atención'}).getByRole('link',{name:'Inscripciones'}).click();
    console.log('ok | Atención identifica la aprobación incompleta y abre el pasajero existente');
    await search.fill(document);
    await page.getByRole('button',{name:'Buscar',exact:true}).click();
    await page.getByRole('row').filter({hasText:document}).getByRole('link',{name:/Abrir Lucía/}).click();
    await page.getByText(/Recibida.*Presencial/).waitFor();
    const review=page.locator('[data-at-review]');
    await review.locator('[name="estado"]').selectOption('aprobada');
    await review.getByText(/El plan tiene vencimientos después de la fecha límite del contrato/).waitFor();

    await review.getByRole('button',{name:'Guardar revisión'}).click();
    await review.getByRole('alert').waitFor();
    await review.locator('[name="familiaConfirmo"]').check();
    await review.getByRole('button',{name:'Guardar revisión'}).click();
    await page.getByRole('link',{name:'Abrir pasajero'}).click();
    const approvedPassengerId=new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('id');
    assert.ok(approvedPassengerId);
    const passengerTabs=page.getByRole('navigation',{name:'Información del pasajero'});
    await passengerTabs.getByRole('link',{name:'Resumen',exact:true}).click();
    const passengerSummary=page.locator('section').filter({has:page.getByRole('heading',{name:'Resumen del pasajero'})});
    await passengerSummary.getByText('66727',{exact:true}).waitFor();
    await passengerSummary.getByText('Aprobada',{exact:true}).waitFor();
    await passengerSummary.getByText('Saldo vigente',{exact:true}).waitFor();
    assert.equal(await passengerTabs.getByRole('link',{name:'Resumen',exact:true}).getAttribute('aria-current'),'page');
    await page.reload();
    await passengerSummary.getByText('66727',{exact:true}).waitFor();
    for(const name of ['Datos y tutor','Contrato e inscripción','Chequera y pagos','Documentación','Ficha médica',
      'Seguimiento','Refinanciación','Baja']) {
      const target=await passengerTabs.getByRole('link',{name,exact:true}).getAttribute('href');
      assert.equal(new URLSearchParams(target.split('?')[1]).get('id'),approvedPassengerId);
    }
    assert.equal(await passengerTabs.getByRole('link',{name:'Acceso a Mi viaje'}).count(),0);
    await passengerTabs.getByRole('link',{name:'Datos y tutor',exact:true}).click();
    const personal=page.locator('section').filter({has:page.getByRole('heading',{name:'Datos personales',exact:true})});
    await personal.getByText('DNI '+document,{exact:true}).waitFor();
    const birthDate=new Intl.DateTimeFormat('es-AR',{dateStyle:'short',timeZone:'America/Argentina/Cordoba'})
      .format(new Date(data.pasajeroNacimiento+'T12:00:00Z'));
    await personal.getByText(birthDate,{exact:true}).waitFor();
    const tutors=page.locator('section').filter({has:page.getByRole('heading',{name:'Tutores vinculados',exact:true})});
    await tutors.getByText(data.responsableCuilCuit,{exact:true}).waitFor();
    await tutors.getByText(data.responsableEmail,{exact:true}).waitFor();
    await page.getByRole('heading',{name:'Observaciones internas'}).waitFor();
    console.log('ok | El resumen y las pestañas conservan el mismo pasajero y sus permisos');
    await passengerTabs.getByRole('link',{name:'Baja',exact:true}).click();
    await page.getByText('Consultar condiciones firmadas',{exact:true}).click();
    const signedTerms=page.locator('[data-withdrawal-contract-content]');
    await signedTerms.getByText(signature.condiciones,{exact:true}).waitFor();
    await signedTerms.getByText(addendumFields.resumen,{exact:true}).waitFor();
    await passengerTabs.getByRole('link',{name:'Contrato e inscripción',exact:true}).click();
    await page.getByRole('link',{name:'Ver contrato grupal'}).waitFor();
    await page.getByRole('row').filter({hasText:'Presencial'}).getByRole('cell',{name:'Aprobada'}).waitFor();
    await page.getByRole('link',{name:'Abrir ficha de adhesión'}).click();
    await page.getByText('Revisión finalizada',{exact:true}).waitFor();
    await page.getByRole('link',{name:'Abrir pasajero'}).click();

    await page.getByRole('link',{name:'Chequera y pagos'}).click();
    await page.getByRole('heading',{name:'Chequera del pasajero'}).waitFor();
    const {rows:[approved]}=await pool.query(`select i.pasajero_id,a.plan_id,a.plan_nombre from fichas_adhesion f
      join inscripciones i on i.id=f.inscripcion_id join cuentas_pasajeros_vigentes a using(pasajero_id)
      where f.id=$1 and f.estado_revision='aprobada'`,[submitted.id]);
    assert.equal(approved.plan_id,submitted.plan_pago_id);
    assert.equal(approved.plan_id,chosenPlanId);
    const chosenAccount=await require('../../lib/student-accounts').summary(approved.pasajero_id);
    assert.equal(chosenAccount.cuenta.total_centavos,signedPlans.get(chosenPlanId).total_centavos);
    assert.equal(chosenAccount.cuenta.total_centavos,'148800025');
    assert.deepEqual(chosenAccount.cuotas.map(row=>row.monto_centavos),['10000','148790025']);
    const booklet=page.getByRole('link',{name:'Descargar chequera en PDF'});
    const bookletPath=await booklet.getAttribute('href');
    const downloadBooklet=page.waitForEvent('download');
    await booklet.click();
    const bookletFile=await downloadBooklet;
    assert.equal(bookletFile.suggestedFilename(),'chequera.pdf');
    const bookletPdf=await require('pdf-lib').PDFDocument.load(require('node:fs').readFileSync(await bookletFile.path()));
    assert.ok(bookletPdf.getPageCount()>1);
    const {rows:[counts]}=await pool.query(`select
      (select count(*)::int from contratos_individuales where pasajero_id=$1) as contratos,
      (select count(*)::int from pagos_manuales where pasajero_id=$1) as cobros`,[approved.pasajero_id]);
    assert.deepEqual(counts,{contratos:1,cobros:0});
    const cashier=await browser.newContext();
    await cashier.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const cashLogin=await cashier.request.post(origin+'/api/admin/login',{
      headers:{Origin:origin},data:{username:'agente2',password:process.env.EAA_AGENTE2_PASSWORD}
    });
    assert.equal(cashLogin.status(),200);
    assert.equal((await cashier.request.get(origin+bookletPath)).status(),403);
    const collection=await cashier.request.get(origin+'/api/admin/caja/pasajeros?q='+document);
    assert.equal(collection.status(),200);
    const {pasajeros}=await collection.json();
    const collecting=pasajeros.find(row=>row.id===approved.pasajero_id);
    assert.ok(collecting?.habilitado);
    assert.ok(collecting.contrato_individual);
    const cashPage=await cashier.newPage();
    cashPage.setDefaultTimeout(8000);
    await cashPage.goto(`${origin}/admin/#/admin/caja?id=${approved.pasajero_id}`);
    const desk=cashPage.locator('[data-cash-desk]');
    await desk.locator('[data-cash-action="/abrir"] [name="conteo"]').fill('ARS 0');
    await desk.getByRole('button',{name:'Abrir Caja'}).click();
    await desk.getByText('Caja abierta.',{exact:true}).waitFor();
    const payment=cashPage.locator('[data-collect]');
    const advance=chosenAccount.cuotas[0];
    assert.equal(advance.concepto,'Anticipo');
    // Anticipo: con la regla por defecto (solo hoy, 0082) el cobro lleva la fecha de hoy, anterior al primer vencimiento.
    const paidOn=await payment.getByLabel('Fecha',{exact:true}).inputValue();
    assert.ok(paidOn<advance.vencimiento,paidOn+' debe ser anterior al vencimiento '+advance.vencimiento);
    await payment.getByLabel('Importe recibido').fill('100');
    await payment.getByLabel('Concepto').fill('Primer cobro de alta presencial');
    await payment.getByRole('button',{name:'Guardar'}).click();
    const receipt=cashPage.getByRole('status').getByRole('link',{name:'Descargar comprobante'});
    const receiptPath=await receipt.getAttribute('href');
    const pdf=await cashier.request.get(origin+receiptPath);
    assert.equal(pdf.status(),200);
    const cashBytes=await pdf.body();
    assert.equal(cashBytes.subarray(0,5).toString(),'%PDF-');
    const allocation=cashPage.locator('[data-allocate]');
    const available=allocation.getByLabel('Cobro disponible');
    await available.selectOption({label:await available.locator('option').filter({hasText:'Primer cobro de alta presencial'}).textContent()});
    await allocation.locator('[name="cuotaId"]').selectOption(advance.id);
    await allocation.getByLabel('Importe en pesos').fill('100');
    await allocation.locator('[data-allocation-preview]').getByText('Imputación completa anticipada. La cuota queda saldada.',{exact:true}).waitFor();
    const allocated=cashPage.waitForResponse(response=>response.url().endsWith('/api/admin/finanzas/imputaciones'));
    await allocation.getByRole('button',{name:'Guardar'}).click();
    assert.equal((await allocated).status(),201);
    const advancedAccount=await require('../../lib/student-accounts').summary(approved.pasajero_id);
    assert.equal(advancedAccount.cuotas[0].estado,'pagada');
    assert.equal(advancedAccount.cuotas[0].pendiente_centavos,'0');
    assert.equal(advancedAccount.cuotas[1].pendiente_centavos,'148790025');
    assert.equal(advancedAccount.saldo_centavos,'148790025');
    assert.equal(advancedAccount.sin_imputar_centavos,'0');
    console.log('ok | Caja cobra e imputa el anticipo antes de vencer y la chequera acredita la primera cuota');
    await page.reload();
    await page.getByText('Primer cobro de alta presencial',{exact:true}).waitFor();
    const closing=desk.locator('[data-cash-action="/cerrar"]');
    await closing.locator('[name="conteo"]').fill('ARS 100');
    await closing.getByRole('button',{name:'Confirmar cierre'}).click();
    await desk.getByRole('button',{name:'Abrir Caja'}).waitFor();
    const {historial}=await (await cashier.request.get(origin+'/api/admin/caja')).json();
    assert.deepEqual(historial[0].arqueo.esperado,{ARS:'10000'});
    assert.deepEqual(historial[0].arqueo.diferencia,{ARS:'0'});

    console.log('ok | Atención confirma condiciones, crea el contrato individual y habilita el cobro en Caja');
    console.log('ok | Caja cobra a la ficha recién aprobada, emite comprobante y cierra con arqueo exacto');
    await legacyPage.goto(`${origin}/admin/#/admin/atencion?vista=pasajeros&id=${approved.pasajero_id}&seccion=acceso`);
    const invite=legacyPage.locator('[data-at-portal-access]');
    const recipient=invite.locator('option').filter({hasText:/Responsable$/});
    await invite.locator('[name="destinatario"]').selectOption(await recipient.getAttribute('value'));
    await invite.locator('[name="verificado"]').check();
    await invite.getByRole('button',{name:'Generar enlace individual'}).click();
    const portal=await browser.newContext();
    await portal.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const family=await portal.newPage();
    family.setDefaultTimeout(8000);
    await family.goto(await invite.locator('[data-portal-link]').inputValue());
    await family.locator('[data-portal-passenger]').selectOption(approved.pasajero_id);
    await family.getByText('Ver información del viaje',{exact:true}).click();
    await family.getByText(collecting.contrato_individual,{exact:true}).waitFor();
    await family.locator('[data-portal-account]').getByText(approved.plan_nombre,{exact:true}).waitFor();
    const contractSection=family.locator('[data-portal-contract]');
    await contractSection.getByText('La agencia todavía no publicó el contrato firmado para este viaje.').waitFor();
    const hiddenAddendum=origin+'/api/portal/pasajeros/'+approved.pasajero_id+'/documentos/'+addendum.id+'/archivo';
    assert.equal((await portal.request.get(hiddenAddendum)).status(),404);
    const inventory=await adminContext.request.get(origin+'/api/admin/documentos/contratos/'+created.contrato_id);
    assert.equal(inventory.status(),200);
    const {documentos:contractFiles}=await inventory.json();
    for(const file of contractFiles.filter(row=>[documento.id,addendum.id].includes(row.id))){
      const published=await adminContext.request.post(origin+'/api/admin/documentos/'+file.id+'/revisar',{
        headers:{Origin:origin},data:{version:file._version,estado:'aprobado',visibleFamilia:true,observaciones:''}
      });
      assert.equal(published.status(),200,await published.text());
    }
    await family.reload();
    await family.locator('[data-portal-passenger]').selectOption(approved.pasajero_id);
    for(const [title,expected] of [
      ['Descargar contrato firmado',contractBytes],
      ['Descargar adenda 1',addendumBytes]
    ]){
      const ready=family.waitForEvent('download');
      await contractSection.getByRole('link',{name:title,exact:true}).click();
      const file=await ready;
      const bytes=require('node:fs').readFileSync(await file.path());
      assert.deepEqual(bytes,expected);
    }
    console.log('ok | Mi viaje habilita las descargas del contrato y la adenda solo después de publicarlos');

    const paymentRow=family.getByRole('row').filter({hasText:'Primer cobro de alta presencial'});
    const portalReceiptPath=await paymentRow.getByRole('link',{name:'Descargar PDF'}).getAttribute('href');
    assert.equal(portalReceiptPath.split('/').slice(-2).join('/'),receiptPath.split('/').slice(-2).join('/'));
    const portalPdf=await portal.request.get(origin+portalReceiptPath);
    assert.equal(portalPdf.status(),200);
    const portalBytes=await portalPdf.body();
    const attentionReceipt=await context.request.get(origin+'/api/admin/atencion/pasajeros/'+
      approved.pasajero_id+'/pagos/'+receiptPath.split('/').at(-2)+'/comprobante.pdf');
    assert.equal(attentionReceipt.status(),200);
    const attentionBytes=await attentionReceipt.body();
    assert.equal(portalBytes.subarray(0,5).toString(),'%PDF-');
    const {PDFDocument,decodePDFRawStream}=require('pdf-lib');
    const contractLine=Buffer.from('Contrato individual: '+collecting.contrato_individual,'latin1').toString('hex').toUpperCase();
    for(const bytes of [cashBytes,portalBytes,attentionBytes]) {
      const pdf=await PDFDocument.load(bytes);
      const page=pdf.getPage(0);
      const streams=page.node.Contents().asArray();
      const content=streams.map(ref=>Buffer.from(decodePDFRawStream(pdf.context.lookup(ref)).decode()).toString()).join('');
      assert.ok(content.includes(contractLine));
    }

    const {rows:[assignment]}=await pool.query(`select c.inscripcion_codigo,g.colegio_id
      from contratos c join grupos g on c.grupo_id=g.id where c.codigo_contrato='66727'`);
    const onlinePlanId=plans.get(6).id;
    assert.notEqual(onlinePlanId,approved.plan_id);
    const toCorrect={
      ...fixture({colegioId:assignment.colegio_id,planPagoId:onlinePlanId,documento:'45996709'}),
      nivel:'Primaria',grado:'6°',destino:'Villa Carlos Paz',inscripcionCodigo:assignment.inscripcion_codigo
    };
    const send=data=>context.request.post(origin+'/api/public/fichas',{headers:{Origin:origin},data});
    const original=await send(toCorrect);
    assert.equal(original.status(),201,await original.text());
    const originalId=(await original.json()).id;
    const originalRoute='/api/admin/atencion/fichas/'+originalId;
    await page.goto(origin+'/admin/#/admin/atencion?vista=fichas&id='+originalId);
    const observed=page.locator('[data-at-review]');
    await observed.locator('[name=estado]').selectOption('observada');
    await observed.locator('[name=nota]').fill('La familia confirmó que el número de domicilio debe corregirse.');
    await observed.getByRole('button',{name:'Guardar revisión'}).click();
    await page.getByText('Observada',{exact:true}).waitFor();
    assert.equal(await observed.locator('option[value=rechazada]').count(),0);
    const snapshot=await (await context.request.get(origin+originalRoute)).json();
    const readerContext=await browser.newContext();
    assert.equal((await readerContext.request.post(origin+'/api/admin/login',{
      headers:{Origin:origin},data:{username:'agente1',password:process.env.EAA_AGENTE1_PASSWORD}
    })).status(),200);
    const rejectedByRole=await readerContext.request.post(origin+originalRoute+'/revision',{
      headers:{Origin:origin},data:{estado:'rechazada',nota:'Corrección ficticia',version:snapshot.version}
    });
    assert.equal(rejectedByRole.status(),403,'Atención no revisa fichas');
    const corrected={...toCorrect,domicilioNumero:'321',pasajeroNombre:'Lucía María',pasajeroNacimiento:'2009-03-15'};
    assert.equal((await send(corrected)).status(),409);

    await legacyPage.goto(origin+'/admin/#/admin/atencion?vista=fichas&id='+originalId);
    const replacement=legacyPage.locator('[data-at-review]');
    await replacement.locator('[name=estado]').selectOption('rechazada');
    await replacement.getByText(/La ficha firmada queda en el historial/).waitFor();
    await replacement.locator('[name=nota]').fill('Reenvío autorizado para corregir el domicilio.');
    await replacement.getByRole('button',{name:'Guardar revisión'}).click();
    await legacyPage.getByText('Revisión finalizada',{exact:true}).waitFor();
    await legacyPage.getByText('Reenvío autorizado para corregir el domicilio.',{exact:true}).first().waitFor();
    const correctedResponse=await send(corrected);
    assert.equal(correctedResponse.status(),201,await correctedResponse.text());
    const correctedId=(await correctedResponse.json()).id;
    await page.goto(origin+'/admin/#/admin/atencion?vista=fichas&id='+correctedId);
    await page.getByText('San Martín 321',{exact:true}).waitFor();
    const historyRegion=page.getByRole('region',{name:'Otros envíos de la ficha'});
    await historyRegion.getByRole('row').filter({hasText:'Rechazada'}).getByRole('link',{name:'Abrir ficha'}).click();
    await page.getByText('San Martín 123',{exact:true}).waitFor();
    await page.getByRole('region',{name:'Otros envíos de la ficha'}).getByRole('row').filter({hasText:'Pendiente'})
      .getByRole('link',{name:'Abrir ficha'}).click();
    await page.getByText('San Martín 321',{exact:true}).waitFor();
    assert.equal(await historyRegion.getByRole('row').count(),2);
    const newReview=page.locator('[data-at-review]');
    await newReview.locator('[name=estado]').selectOption('aprobada');
    await newReview.getByText('Nombre registrado: Lucía González de Prueba.').waitFor();
    assert.equal(await newReview.locator('[name=identidadConfirmada]').count(),0);
    const correctedRoute='/api/admin/atencion/fichas/'+correctedId;
    const {version,plan:correctedPlan}=await (await context.request.get(origin+correctedRoute)).json();
    const forced=await context.request.post(origin+correctedRoute+'/revision',{
      headers:{Origin:origin},data:{estado:'aprobada',version,familiaConfirmo:true,identidadConfirmada:true,
        planCondicionesVersion:correctedPlan.version,planVersion:correctedPlan.planVersion}
    });
    assert.equal(forced.status(),409);
    const {rows:[otherTrip]}=await pool.query(`insert into viajes(categoria,destino,titulo,estado)
      values('estudiantil','Viaje ficticio existente','Otro viaje ficticio','activo') returning id`);
    const {rows:[existingPassenger]}=await pool.query(`insert into pasajeros(persona_id,viaje_id,estado)
      select i.persona_id,$2,'activo' from inscripciones i join fichas_adhesion f on f.inscripcion_id=i.id
      where f.id=$1 returning id`,[correctedId,otherTrip.id]);
    const blockedSnapshot=await (await adminContext.request.get(origin+correctedRoute)).json();
    assert.equal(blockedSnapshot.identidad.puedeCorregir,false);
    const blockedAmendment=await adminContext.request.post(origin+correctedRoute+'/revision',{
      headers:{Origin:origin},data:{estado:'aprobada',version:blockedSnapshot.version,familiaConfirmo:true,
        identidadConfirmada:true,planCondicionesVersion:correctedPlan.version,planVersion:correctedPlan.planVersion}
    });
    assert.equal(blockedAmendment.status(),409);
    const {rows:[preserved]}=await pool.query(`select pe.nombre from personas pe
      join pasajeros p on p.persona_id=pe.id where p.id=$1`,[existingPassenger.id]);
    assert.equal(preserved.nombre,'Lucía');
    await pool.query('delete from pasajeros where id=$1',[existingPassenger.id]);
    const staleApproval=await adminContext.request.post(origin+correctedRoute+'/revision',{
      headers:{Origin:origin},data:{estado:'aprobada',version,familiaConfirmo:true,identidadConfirmada:true,
        planCondicionesVersion:correctedPlan.version-1,planVersion:correctedPlan.planVersion}
    });
    assert.equal(staleApproval.status(),409);
    assert.match((await staleApproval.json()).error,/confirmá las condiciones actuales del plan/);
    const {rows:[rolledBack]}=await pool.query(`select pe.nombre,f.estado_revision,i.pasajero_id,
      exists(select 1 from pasajeros p where p.persona_id=pe.id) as pasajero_creado,
      exists(select 1 from eventos_administrativos e where e.entidad_id=f.id and e.accion='rectificar_identidad') as auditado
      from fichas_adhesion f join inscripciones i on i.id=f.inscripcion_id
      join personas pe on pe.id=i.persona_id where f.id=$1`,[correctedId]);
    assert.deepEqual(rolledBack,{
      nombre:'Lucía',estado_revision:'pendiente',pasajero_id:null,pasajero_creado:false,auditado:false
    });
    await legacyPage.goto(origin+'/admin/#/admin/atencion?vista=fichas&id='+correctedId);
    const identityReview=legacyPage.locator('[data-at-review]');
    await identityReview.locator('[name=estado]').selectOption('aprobada');
    await identityReview.locator('[name=familiaConfirmo]').check();
    await identityReview.getByRole('button',{name:'Guardar revisión'}).click();
    await identityReview.getByRole('alert').getByText(/Los datos de identidad difieren/).waitFor();
    await identityReview.locator('[name=identidadConfirmada]').check();
    const draftNote='La familia cotejó los datos del reenvío.';
    await identityReview.locator('[name=nota]').fill(draftNote);
    await pool.query("update planes_pago set nombre='Plan ficticio actualizado' where id=$1",[correctedPlan.id]);
    await identityReview.getByRole('button',{name:'Guardar revisión'}).click();
    await identityReview.getByRole('alert').getByText(/confirmá las condiciones actuales del plan/).waitFor();
    await identityReview.getByRole('button',{name:'Actualizar ficha y plan'}).click();
    await identityReview.getByText(/Plan ficticio actualizado/).waitFor();
    assert.equal(await identityReview.locator('[name=estado]').inputValue(),'aprobada');
    assert.equal(await identityReview.locator('[name=nota]').inputValue(),draftNote);
    assert.equal(await identityReview.locator('[name=familiaConfirmo]').isChecked(),false);
    assert.equal(await identityReview.locator('[name=identidadConfirmada]').isChecked(),false);
    await identityReview.locator('[name=familiaConfirmo]').check();
    await identityReview.locator('[name=identidadConfirmada]').check();
    await identityReview.getByRole('button',{name:'Guardar revisión'}).click();
    await legacyPage.getByRole('link',{name:'Abrir pasajero'}).waitFor();
    const {rows:history}=await pool.query(`select f.id,f.estado_revision,i.estado,i.pasajero_id,f.domicilio_numero,f.pasajero_nombre,
      f.firma_storage_path from fichas_adhesion f join inscripciones i on i.id=f.inscripcion_id
      where f.id in ($1,$2)`,[originalId,correctedId]);
    const oldFicha=history.find(row=>row.id===originalId);
    const newFicha=history.find(row=>row.id===correctedId);
    assert.equal(oldFicha.estado_revision,'rechazada');
    assert.equal(oldFicha.estado,'cancelada');
    assert.equal(oldFicha.pasajero_id,null);
    assert.equal(oldFicha.domicilio_numero,'123');
    assert.ok(oldFicha.firma_storage_path);
    assert.equal(newFicha.estado_revision,'aprobada');
    assert.ok(newFicha.pasajero_id);
    assert.equal(newFicha.domicilio_numero,'321');
    const onlineAccount=await require('../../lib/student-accounts').summary(newFicha.pasajero_id);
    assert.equal(onlineAccount.cuenta.contrato_id,chosenAccount.cuenta.contrato_id);
    assert.equal(onlineAccount.cuenta.plan_id,onlinePlanId);
    assert.equal(onlineAccount.cuenta.total_centavos,signedPlans.get(onlinePlanId).total_centavos);
    assert.equal(onlineAccount.cuotas.length,6);
    const approvedIds=[approved.pasajero_id,newFicha.pasajero_id];
    const readIdentifiers=()=>Promise.all(approvedIds.map(async id=>{
      const response=await context.request.get(origin+'/api/admin/atencion/pasajeros/'+id);
      assert.equal(response.status(),200);
      const {pasajero}=await response.json();
      assert.equal(pasajero.codigo_contrato,'66727');
      assert.match(pasajero.numero_cliente,/^[0-9]+$/);
      assert.match(pasajero.contrato_individual,/^66727-[0-9]{2,}$/);
      return {cliente:pasajero.numero_cliente,contrato:pasajero.contrato_individual};
    }));
    const approvedIdentifiers=await readIdentifiers();
    assert.notEqual(approvedIdentifiers[0].cliente,approvedIdentifiers[1].cliente);
    assert.notEqual(approvedIdentifiers[0].contrato,approvedIdentifiers[1].contrato);
    await legacyPage.getByRole('link',{name:'Abrir pasajero'}).click();
    await legacyPage.getByRole('link',{name:'Chequera y pagos',exact:true}).click();
    const secondDownload=legacyPage.waitForEvent('download');
    await legacyPage.getByRole('link',{name:'Descargar chequera en PDF'}).click();
    const onlineBooklet=await secondDownload;
    assert.equal(onlineBooklet.suggestedFilename(),'chequera.pdf');
    const onlinePdf=await PDFDocument.load(require('node:fs').readFileSync(await onlineBooklet.path()));
    assert.equal(bookletPdf.getPageCount(),2);
    assert.equal(onlinePdf.getPageCount(),3);
    const lastCouponPage=onlinePdf.getPage(2);
    const onlineCoupons=lastCouponPage.node.Contents().asArray()
      .map(ref=>Buffer.from(decodePDFRawStream(onlinePdf.context.lookup(ref)).decode()).toString()).join('');
    assert.ok(onlineCoupons.includes(Buffer.from('Cupón 6 · ','latin1').toString('hex').toUpperCase()));
    assert.equal(oldFicha.pasajero_nombre,'Lucía');
    assert.equal(newFicha.pasajero_nombre,'Lucía María');
    const {rows:[registered]}=await pool.query(`select pe.nombre,pe.nacimiento::text from pasajeros p
      join personas pe on pe.id=p.persona_id where p.id=$1`,[newFicha.pasajero_id]);
    assert.equal(registered.nombre,'Lucía María');
    assert.equal(registered.nacimiento,'2009-03-15');
    const {rows:[audited]}=await pool.query(`select actor_username,detalle from eventos_administrativos
      where entidad_id=$1 and accion='rectificar_identidad'`,[correctedId]);
    assert.equal(audited.actor_username,'admin');
    assert.deepEqual(audited.detalle,{origen:'atencion',campos:['nombre','nacimiento']});
    const approvedRoute='/api/admin/atencion/fichas/'+correctedId;
    const approvedSnapshot=await (await adminContext.request.get(origin+approvedRoute)).json();
    const cannotReplace=await adminContext.request.post(origin+approvedRoute+'/revision',{
      headers:{Origin:origin},data:{estado:'rechazada',nota:'Intento ficticio sobre ficha aprobada',version:approvedSnapshot.version}
    });
    assert.equal(cannotReplace.status(),409);
    console.log('ok | Administración coteja y aprueba el nombre corregido sin cambiar la ficha original');
    const {rows:[group]}=await pool.query(`select g.id,g.viaje_id,c.id as contrato_id from grupos g
      join contratos c on c.grupo_id=g.id where c.codigo_contrato='66727' and g.colegio_id=$1`,[schoolId]);
    const products=await adminContext.request.get(origin+'/api/admin/comercial/productos');
    assert.equal(products.status(),200);
    assert.ok((await products.json()).rows.some(product=>product.id===group.viaje_id));
    const academic='/api/admin/academico';
    const getAcademic=async (path='')=>{
      const response=await adminContext.request.get(origin+academic+path);
      assert.equal(response.status(),200,await response.text());
      return response.json();
    };
    const postAcademic=async (path,data,status=200)=>{
      const response=await adminContext.request.post(origin+academic+path,{headers:{Origin:origin},data});
      assert.equal(response.status(),status,await response.text());
      return response.json();
    };
    const draft={id:randomUUID(),viajeId:group.viaje_id,nombre:'Salida ficticia del circuito integral',
      fechaSalida:new Date(Date.now()-7*86400000).toISOString().slice(0,10),
      fechaRegreso:new Date(Date.now()-2*86400000).toISOString().slice(0,10),activo:true,capacidad:4};
    process.env.EAA_MORA_HISTORIAL_AUTOMATICO='true';
    const {leaving,overdue}=await exerciseFinance({pool,origin,admin:adminContext,office:context,attention:readerContext,cashier,
      contractId:group.contrato_id,departureDate:draft.fechaSalida});
    for(const [passengerId,expected] of [[leaving,'Baja registrada'],[overdue,'Aplicada al plan']]){
      const accessPath=origin+'/api/admin/portal/pasajeros/'+passengerId;
      const targets=await adminContext.request.get(accessPath);
      assert.equal(targets.status(),200);
      const recipient=(await targets.json()).destinatarios.find(row=>row.tipo==='responsable');
      assert.ok(recipient);
      const invited=await adminContext.request.post(accessPath+'/invitar',{
        headers:{Origin:origin},data:{tipo:'responsable',destinatarioId:recipient.id,canalVerificado:true}
      });
      assert.equal(invited.status(),201);
      const guardianContext=await browser.newContext();
      try {
        await guardianContext.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
        const guardianPage=await guardianContext.newPage();
        guardianPage.setDefaultTimeout(8000);
        await guardianPage.goto(origin+(await invited.json()).enlace);
        await guardianPage.locator('[data-portal-passenger]').selectOption(passengerId);
        const requests=guardianPage.locator('[data-portal-requests]');
        await requests.getByText(new RegExp(expected)).waitFor();
        const visible=await requests.innerText();
        assert.match(visible,/Registrada el .*Último cambio el/);
        assert.doesNotMatch(visible,/Autoriza la baja de prueba|Importes exclusivamente ficticios|Dueño ficticio/);
      } finally {
        await guardianContext.close();
      }
    }
    console.log('ok | Mi viaje muestra el estado de las solicitudes sin exponer notas internas');
    await cashier.close();
    const {registro:departure}=await postAcademic('/contingentes',draft,201);
    const academicBefore=await getAcademic();
    const groupBefore=academicBefore.grupos.find(row=>row.id===group.id);
    await postAcademic('/grupos/'+group.id,{
      version:groupBefore._version,promocionId:null,contingentes:[departure.id]
    });
    for(const id of [approved.pasajero_id,newFicha.pasajero_id]) {
      const before=(await getAcademic()).pasajeros.find(row=>row.id===id);
      await postAcademic('/pasajeros/'+id,{version:before._version,contingenteId:departure.id});
    }
    const controlPath='/contingentes/'+departure.id+'/control';
    const control=await getAcademic(controlPath);
    assert.deepEqual(control.pasajeros.map(row=>row.id).sort(),[approved.pasajero_id,newFicha.pasajero_id].sort());
    assert.ok(control.pasajeros.every(row=>row.motivos_control.includes('ficha_medica')));
    const listPath='/contingentes/'+departure.id+'/lista';
    const listSnapshot=await getAcademic(listPath);
    const approval={id:randomUUID(),revision:0,huella:listSnapshot.huella,
      confirmada:true,observaciones:'Revisar fichas médicas antes de viajar.'};
    await postAcademic(listPath,{...approval,huella:'0'.repeat(64)},409);
    await postAcademic(listPath,{...approval,observaciones:''},400);
    const firstApproval=await postAcademic(listPath,approval,201);
    assert.equal((await postAcademic(listPath,approval)).creada,false);
    assert.equal((await getAcademic(listPath)).vigente,true);
    assert.ok(firstApproval.autorizacion.pasajeros.every(row=>!Object.hasOwn(row,'saldo_centavos')));
    const logisticsPath='/contingentes/'+departure.id+'/logistica';
    const logisticsRevision={id:randomUUID(),revision:0,transporte:'Traslado ficticio',
      alojamiento:'',coordinacion:'',itinerario:[]};
    assert.equal((await postAcademic(logisticsPath,logisticsRevision,201)).creada,true);
    const closePath='/contingentes/'+departure.id+'/cierre';
    await postAcademic(closePath,{confirmado:false},400);
    assert.equal((await context.request.post(origin+academic+closePath,{
      headers:{Origin:origin},data:{confirmado:true}
    })).status(),403);
    const future=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
    const {registro:futureDeparture}=await postAcademic('/contingentes',{
      ...draft,id:randomUUID(),nombre:'Salida futura ficticia',fechaSalida:future,fechaRegreso:future
    },201);
    await postAcademic('/contingentes/'+futureDeparture.id+'/cierre',{confirmado:true},409);
    await legacyPage.goto(origin+'/admin/#/admin/operaciones?estado=todas&salida='+departure.id);
    await legacyPage.getByText('Lista autorizada de salida',{exact:true}).click();
    const listPanel=legacyPage.locator('[data-authorized-list]');
    await listPanel.getByText('Revisión 1 autorizada',{exact:true}).waitFor();
    await listPanel.getByLabel('Observación obligatoria').fill('Revisión de la documentación pendiente en persona.');
    await listPanel.getByRole('checkbox',{name:/^Revisé /}).check();
    await listPanel.getByRole('button',{name:'Autorizar lista revisada'}).click();
    await listPanel.getByText('Revisión 2 autorizada',{exact:true}).waitFor();
    const closeForm=legacyPage.locator('[data-close-trip]');
    const closeButton=closeForm.getByRole('button',{name:'Cerrar viaje',exact:true});
    const closeCheck=closeForm.getByRole('checkbox',{name:'Confirmo que el viaje terminó'});
    const closeUrl=origin+academic+closePath;
    let deliveredStatus;
    await legacyPage.route(closeUrl,async route=>{
      deliveredStatus=(await route.fetch()).status();
      await route.abort();
    },{times:1});
    await closeCheck.check();
    await closeButton.click();
    await closeForm.getByRole('alert').filter({hasText:/\S/}).waitFor();
    assert.equal(deliveredStatus,200);
    const committedClose=await getAcademic(controlPath);
    assert.ok(committedClose.salida.cerrado_at);
    assert.equal(await closeCheck.isChecked(),true);
    await closeButton.click();
    await legacyPage.getByText(/Viaje cerrado/).waitFor();
    const closed=await getAcademic(controlPath);
    assert.equal(closed.salida.activo,false);
    assert.equal(closed.salida.cerrado_at,committedClose.salida.cerrado_at);
    assert.deepEqual(await readIdentifiers(),approvedIdentifiers);
    const {rows:closedAccounts}=await pool.query(`select pasajero_id,plan_id,total_centavos::text
      from cuentas_pasajeros_vigentes where pasajero_id=any($1::uuid[])`,
    [[approved.pasajero_id,newFicha.pasajero_id]]);
    const actualPlans=new Map(closedAccounts.map(({pasajero_id,plan_id,total_centavos})=>[pasajero_id,[plan_id,total_centavos]]));
    assert.deepEqual(actualPlans.get(approved.pasajero_id),[chosenPlanId,chosenAccount.cuenta.total_centavos]);
    assert.deepEqual(actualPlans.get(newFicha.pasajero_id),[onlinePlanId,onlineAccount.cuenta.total_centavos]);
    const closedList=await getAcademic(listPath);
    assert.deepEqual(closedList.autorizacion.pasajeros,firstApproval.autorizacion.pasajeros);
    assert.equal(closedList.autorizacion.revision,2);
    await legacyPage.getByText('Lista autorizada de salida',{exact:true}).click();
    await listPanel.getByText('Revisión 2 autorizada',{exact:true}).waitFor();
    assert.equal(await listPanel.getByRole('button',{name:'Autorizar lista revisada'}).count(),0);
    await postAcademic(listPath,{...approval,id:randomUUID(),revision:2,huella:closedList.huella},409);
    assert.deepEqual(await postAcademic(closePath,{confirmado:true}),{ok:true,cerrado_at:closed.salida.cerrado_at});
    const {rows:[audit]}=await pool.query(`select count(*)::int as n from eventos_administrativos
      where entidad_id=$1 and accion='cerrar_viaje'`,[departure.id]);
    assert.equal(audit.n,1);
    assert.deepEqual(closed.pasajeros.map(({id,saldo_centavos})=>[id,saldo_centavos]),
      control.pasajeros.map(({id,saldo_centavos})=>[id,saldo_centavos]));
    const benefitsAfter=await context.request.get(origin+'/api/admin/atencion/contratos/'+group.contrato_id+'/liberados');
    assert.equal(benefitsAfter.status(),200);
    const {observaciones,asignaciones,confirmacion}=await benefitsAfter.json();
    assert.equal(observaciones.length,1);
    assert.equal(observaciones[0].detalle.control.cantidad,confirmacion.cantidad);
    assert.ok(asignaciones.some(assignment=>assignment.pasajero_id===overdue));
    const passengerAfter=(await getAcademic()).pasajeros.find(row=>row.id===approved.pasajero_id);
    await postAcademic('/pasajeros/'+approved.pasajero_id,{
      version:passengerAfter._version,contingenteId:null
    },409);
    assert.equal((await postAcademic(logisticsPath,logisticsRevision)).creada,false);
    await postAcademic(logisticsPath,{...logisticsRevision,id:randomUUID(),revision:1,
      transporte:'Cambio posterior al cierre'},409);
    const preservedLogistics=await getAcademic(logisticsPath);
    assert.deepEqual(preservedLogistics.revisiones.map(({revision,transporte})=>[revision,transporte]),
      [[1,'Traslado ficticio']]);
    await legacyPage.goto(origin+'/admin/#/admin/operaciones?estado=todas&seccion=logistica&salida='+departure.id);
    await legacyPage.getByText('Viaje finalizado. La ficha logística queda disponible para consulta.').waitFor();
    assert.equal(await legacyPage.locator('[data-logistics]').count(),0);
    await legacyPage.getByRole('link',{name:'Control previo',exact:true}).click();
    await legacyPage.getByText(/Viaje cerrado/).waitFor();
    const groupPath='/grupos/'+group.id;
    const linkedGroup=(await getAcademic()).grupos.find(row=>row.id===group.id);
    const linkChange={version:linkedGroup._version,promocionId:null};
    await postAcademic(groupPath,{...linkChange,contingentes:[]},409);
    const {registro:emptyDeparture}=await postAcademic('/contingentes',{
      ...draft,id:randomUUID(),nombre:'Salida cerrada sin grupos'
    },201);
    const emptyClose='/contingentes/'+emptyDeparture.id+'/cierre';
    const [firstClose,secondClose]=await Promise.all([
      postAcademic(emptyClose,{confirmado:true}),postAcademic(emptyClose,{confirmado:true})
    ]);
    assert.ok(firstClose.cerrado_at);
    assert.deepEqual(secondClose,firstClose);
    const {rows:[emptyAudit]}=await pool.query(`select count(*)::int as n from eventos_administrativos
      where entidad_id=$1 and accion='cerrar_viaje'`,[emptyDeparture.id]);
    assert.equal(emptyAudit.n,1);
    const {rows:[traditional]}=await pool.query(`insert into viajes(categoria,destino,titulo,estado)
      values('turismo','Destino ficticio tradicional','Producto ficticio tradicional','activo') returning id`);
    const {rows:[traditionalDeparture]}=await pool.query(`insert into contingentes
      (viaje_id,nombre,fecha_salida,fecha_regreso,activo)
      values($1,'Salida tradicional ficticia',$2,$3,true) returning id`,
    [traditional.id,draft.fechaSalida,draft.fechaRegreso]);
    await postAcademic('/contingentes/'+traditionalDeparture.id+'/cierre',{confirmado:true},404);
    const {rows:[traditionalState]}=await pool.query('select activo,cerrado_at from contingentes where id=$1',
      [traditionalDeparture.id]);
    assert.deepEqual(traditionalState,{activo:true,cerrado_at:null});
    await postAcademic(groupPath,{...linkChange,contingentes:[departure.id,emptyDeparture.id]},409);
    const retainedGroup=(await getAcademic()).grupos.find(row=>row.id===group.id);
    assert.deepEqual(retainedGroup.contingentes,[departure.id]);
    assert.equal(retainedGroup._version,linkedGroup._version);
    await legacyPage.goto(origin+'/admin/#/admin/grupos');
    const organization=legacyPage.locator('[data-academic-admin]');
    await organization.getByRole('button',{name:'Vincular grupos'}).click();
    await organization.locator('select[name=registro]').selectOption(group.id);
    const closedLink=organization.getByRole('checkbox',{name:/Cerrada/});
    await closedLink.waitFor();
    assert.equal(await closedLink.isChecked(),true);
    assert.equal(await closedLink.isDisabled(),true);
    assert.equal(await organization.getByText('Salida cerrada sin grupos',{exact:false}).count(),0);
    await legacyPage.goto(origin+'/admin/#/admin/operaciones?estado=todas&salida='+departure.id);
    await legacyPage.getByText(/Viaje cerrado/).waitFor();
    const portalAfter=await portal.request.get(origin+'/api/portal/me');
    assert.equal(portalAfter.status(),200);
    const completed=(await portalAfter.json()).pasajeros.find(row=>row.id===approved.pasajero_id);
    assert.equal(completed.salida_cerrada,true);
    assert.equal(completed.salida_inactiva,false);
    assert.equal(completed.fecha_regreso,draft.fechaRegreso);
    await family.reload();
    await family.locator("[data-portal-passenger]").selectOption(approved.pasajero_id);
    await family.getByText('Ver información del viaje',{exact:true}).click();
    await family.getByText('Viaje finalizado',{exact:true}).waitFor();
    await page.goto(origin+'/admin/#/admin/atencion?vista=pasajeros&seccion=datos&id='+approved.pasajero_id);
    await page.getByText('Viaje finalizado',{exact:true}).waitFor();
    if(process.env.E2E_SCREENSHOTS) {
      const path=require('node:path');
      await legacyPage.screenshot({path:path.join(process.env.E2E_SCREENSHOTS,'cierre-grupo-ficticio.png')});
    }
    await portal.close();
    console.log('ok | El mismo grupo conserva sus dos pasajeros, sus cuentas y el historial del cierre del viaje');
    const storedContract=(await db.listContratosAdmin()).find(row=>row.id==='demo-vcp-contrato');
    const protectedCode=await db.saveContratosAdmin([{...storedContract,codigo_contrato:'66728'}],[],'admin');
    assert.equal(protectedCode.updated,0);
    assert.match(protectedCode.failed[0].error,/contratos individuales emitidos/);
    const unchanged=(await db.listContratosAdmin()).find(row=>row.id===storedContract.id);
    assert.equal(unchanged.codigo_contrato,'66727');
    const notes=await db.saveContratosAdmin([{...unchanged,observaciones:'Nota de prueba posterior a la emisión.'}],[],'admin');
    assert.deepEqual(notes.failed,[]);
    assert.equal(notes.updated,1);

    const day=require('../../lib/student-delinquency').todayInCordoba();
    await legacyPage.goto(origin+'/admin/#/admin/pagos?'+new URLSearchParams({
      informe:'cartera',q:'66727',desde:day,hasta:day
    }));
    const reportDownload=legacyPage.waitForEvent('download');
    await legacyPage.getByRole('button',{name:'Exportar movimientos de cartera en CSV'}).click();
    const report=await reportDownload;
    assert.equal(report.suggestedFilename(),'movimientos-cartera-estudiantil.csv');
    const lines=require('node:fs').readFileSync(await report.path(),'utf8').trim().split('\r\n');
    assert.equal(lines.length,2);
    assert.match(lines[1],/"66727";[^\r\n]*;"0";"0";"1";"0,00";"25,00";"4";"1"$/);
    const draftId='prueba-contrato-sin-codigo';
    const blankContract=await adminContext.request.post(origin+'/api/google-sheets',{headers:{Origin:origin},data:{
      sheet:'CONTRATOS',rows:[{id:draftId,grupo_id:'demo-vcp-grupo',estado:'Borrador'}],expectedVersions:{[draftId]:null}
    }});
    assert.equal((await blankContract.json()).ok,true);
    await legacyPage.goto(origin+'/admin/#/admin/contratos');
    await legacyPage.reload();
    const draftRow=legacyPage.getByRole('row').filter({hasText:draftId});
    await draftRow.locator('[data-admin-contrato-edit]').click();
    const numberEditor=legacyPage.getByRole('dialog',{name:'Editar contrato'});
    await numberEditor.getByRole('checkbox',{name:'Usar la numeración automática'}).check();
    await numberEditor.getByRole('button',{name:'Guardar cambios'}).click();
    await draftRow.getByText('67027',{exact:true}).waitFor();
    const collisionId='prueba-codigo-historico-ocupado';
    const writeContract=async row=>{
      const response=await adminContext.request.post(origin+'/api/google-sheets',{headers:{Origin:origin},data:{
        sheet:'CONTRATOS',rows:[row],expectedVersions:{[row.id]:null}
      }});
      return response.json();
    };
    assert.equal((await writeContract({id:collisionId,grupo_id:'demo-vcp-grupo',codigo_contrato:'67127',estado:'Borrador'})).ok,true);
    const collision=await writeContract({...automaticContract,id:'prueba-colision-serie'});
    assert.equal(collision.ok,false);
    assert.match(collision.error,/próximo número de la serie ya está en uso/);
    const {rows:[series]}=await pool.query("select siguiente::text from numeracion_estudiantil where clave='contrato_grupal'");
    assert.equal(series.siguiente,'67127');
    assert.equal((await pool.query("select count(*)::int as n from contratos where codigo_contrato='67127'")).rows[0].n,1);
    await legacyPage.goto(origin+'/admin/#/admin/configuracion?vista=numeraciones');
    await legacyPage.locator('[data-system-field="numeracion-grupal"]').getByText('Código 67127 ya en uso',{exact:true}).waitFor();
    await legacyPage.getByText('Temporada: 2027 · Incremento: 100',{exact:true}).waitFor();
    await pool.query("update numeracion_estudiantil set siguiente=67126,temporada_grupal=2026 where clave='contrato_grupal'");
    const wrongSeason=await writeContract({...automaticContract,id:'prueba-serie-otra-temporada'});
    assert.equal(wrongSeason.ok,false);
    assert.match(wrongSeason.error,/temporada del viaje no coincide/);
    assert.equal((await pool.query("select siguiente::text from numeracion_estudiantil where clave='contrato_grupal'")).rows[0].siguiente,'67126');
    await adminContext.close();
    console.log('ok | El tutor autorizado consulta y descarga el mismo comprobante en Mi viaje');
    console.log(`5/5 aprobados; ${process.env.EAA_TEST_POSTGRES_LOCAL==='1'?'PostgreSQL temporal':'PGlite'}.`);
  } finally {
    await browser?.close();
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
