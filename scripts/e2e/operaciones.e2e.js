require('../helpers/sin-secretos');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:require('node:crypto').randomUUID(),
  EAA_OPERACIONES_USERS:'agente4',EAA_AGENTE4_PASSWORD:'Prueba-local-operaciones-42',
  EAA_AGENTE1_PASSWORD:'Prueba-local-agencia-42'
});
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PDFDocument}=require('pdf-lib');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const {seedStudentDemo}=require('../helpers/demo-estudiantil');
const db=require('../../lib/db');
const documents=require('../../lib/documents');
const {createAppServer}=require('../../server');

async function run(){
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('../helpers/postgres-local').crearPostgresLocal()
    : await crearPoolLocal();
  db.__test.setPool(pool);
  const objects=new Map();
  documents.__test.setStorage({
    configured:()=>true,put:async(key,bytes)=>objects.set(key,Buffer.from(bytes)),
    get:async key=>objects.get(key),remove:async key=>objects.delete(key)
  });
  const server=createAppServer();
  let browser;
  try {
    await seedStudentDemo(pool,{withDeparture:true,withDelinquency:true});
    const {rows:[departure]}=await pool.query('select id,fecha_salida::text,fecha_regreso::text from contingentes');
    await pool.query('update contingentes set capacidad=2 where id=$1',[departure.id]);
    await pool.query(`update pasajeros set documentacion_estado='completa',ficha_medica_estado='cargada'
      where persona_id=(select id from personas where nombre='Sofía')`);
    await pool.query("update colegios set nombre='Colegio ficticio San José' where nombre='Colegio ficticio Villa Carlos Paz'");
    await pool.query(`insert into contingentes(viaje_id,nombre,fecha_salida,fecha_regreso)
      select viaje_id,'Otra salida de prueba',fecha_salida,fecha_regreso from contingentes where id=$1`,[departure.id]);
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
    await page.goto(origin+'/admin/#/admin/operaciones?estado=todas&seccion=reporte');
    const operations=page.locator('[data-operations]');
    await operations.getByRole('heading',{name:'Reporte operativo',exact:true}).waitFor();
    const cutoff=operations.locator('time[data-report-cutoff]');
    await cutoff.waitFor();
    assert.ok(Number.isFinite(Date.parse(await cutoff.getAttribute('datetime'))));
    await operations.getByText('Capacidad excedida',{exact:true}).waitFor();
    await operations.getByRole('heading',{name:'Otra salida de prueba',exact:true}).waitFor();
    const alertFilter=operations.getByRole('checkbox',{name:'Solo salidas con alertas'});
    await alertFilter.check();
    await operations.getByRole('button',{name:'Filtrar',exact:true}).click();
    await operations.getByRole('heading',{name:'Otra salida de prueba',exact:true}).waitFor({state:'hidden'});
    await operations.getByText('Capacidad excedida',{exact:true}).waitFor();
    assert.equal(await alertFilter.isChecked(),true);
    await alertFilter.uncheck();
    await operations.getByRole('searchbox',{name:'Buscar viaje, salida o colegio'}).fill('san jose');
    await operations.getByRole('button',{name:'Filtrar',exact:true}).click();
    await operations.getByRole('heading',{name:'Salida ficticia Villa Carlos Paz',exact:true}).waitFor();
    await operations.getByRole('heading',{name:'Otra salida de prueba'}).waitFor({state:'hidden'});
    const byDestination=operations.getByRole('table',{name:'Pasajeros activos por destino en todas las salidas filtradas'});
    const destinationRow=byDestination.getByRole('row').filter({hasText:'Villa Carlos Paz'});
    await destinationRow.getByRole('cell',{name:'3',exact:true}).waitFor();
    assert.deepEqual(await destinationRow.evaluate(row=>Array.from(row.cells,cell=>cell.textContent)),
      ['Villa Carlos Paz 2027','1','3']);
    if(process.env.E2E_SCREENSHOTS) {
      await page.setViewportSize({width:1440,height:960});
      await page.screenshot({path:path.join(process.env.E2E_SCREENSHOTS,'operaciones-destinos.png')});
      await page.setViewportSize({width:390,height:844});
    }
    assert.match(await operations.locator('.academic-calendar-departure').filter({hasText:'Salida ficticia Villa Carlos Paz'}).innerText(),/3 activos · 2 plazas/);
    await operations.locator('.academic-calendar-departure').filter({hasText:'Salida ficticia Villa Carlos Paz'}).getByText('Sin ficha',{exact:true}).waitFor();
    const pendingLink=operations.getByRole('link',{name:'Ver documentación pendiente de Salida ficticia Villa Carlos Paz'});
    await operations.locator('.academic-calendar-departure').filter({hasText:'Salida ficticia Villa Carlos Paz'}).locator('dt:text-is("Documentación pendiente") + dd').waitFor();
    assert.equal(await operations.locator('.academic-calendar-departure').filter({hasText:'Salida ficticia Villa Carlos Paz'}).locator('dt:text-is("Documentación pendiente") + dd').innerText(),'2');
    await pendingLink.click();
    const pendingSelect=operations.locator('select[name=pendiente]');
    assert.equal(await pendingSelect.inputValue(),'previa');
    await operations.getByRole('row').filter({hasText:'Bruno Demo Villa Carlos Paz'}).waitFor();
    assert.equal(await operations.getByRole('table',{name:'Pasajeros asignados'}).locator('tbody tr').count(),2);
    assert.equal(await operations.getByRole('row').filter({hasText:'Sofía Demo Villa Carlos Paz'}).count(),0);
    const invalidExport=await context.request.get(origin+
      '/api/admin/academico/contingentes/'+departure.id+'/control?pendiente=invalido&exportar=1');
    assert.equal(invalidExport.status(),400);
    const filteredDownload=page.waitForEvent('download');
    await operations.getByRole('button',{name:'Descargar listado operativo en CSV'}).click();
    const filteredCsv=fs.readFileSync(await (await filteredDownload).path(),'utf8');
    assert.match(filteredCsv,/Bruno Demo Villa Carlos Paz/);
    assert.doesNotMatch(filteredCsv,/Sofía Demo Villa Carlos Paz|Saldo|248000/);
    const {rows:rosterEvents}=await pool.query(`select actor_username,entidad_id,detalle
      from eventos_administrativos where entidad='reporte' and accion='exportar'`);
    assert.equal(rosterEvents.length,1);
    assert.equal(rosterEvents[0].actor_username,'agente4');
    assert.equal(rosterEvents[0].entidad_id,departure.id);
    const {corte,...audit}=rosterEvents[0].detalle;
    assert.deepEqual(audit,{reporte:'listado_operativo',filas:2,filtros:{pendiente:'previa'}});
    assert.ok(Number.isFinite(Date.parse(corte)));
    await pendingSelect.selectOption('');
    await operations.getByRole('button',{name:'Consultar',exact:true}).click();
    const control=operations.locator('[data-departure-result]');
    await operations.getByText('Cómo interpretar el control de salida',{exact:true}).click();
    await operations.getByText(/la rehabilitación se hace desde ese sector/).waitFor();
    const passenger=control.getByRole('row').filter({hasText:'Lucía Demo Villa Carlos Paz'});
    await passenger.getByText('Ficha médica: Pendiente').waitFor();
    assert.doesNotMatch(await passenger.innerText(),/Saldo:|\$/);
    await passenger.getByText('Revisar la ficha médica',{exact:true}).waitFor();
    const suspended=control.getByRole('row').filter({hasText:'Bruno Demo Villa Carlos Paz'});
    await suspended.getByText('Bloqueado',{exact:true}).waitFor();
    await suspended.getByText('Debe resolverlo Caja',{exact:true}).waitFor();
    assert.doesNotMatch(await suspended.innerText(),/Saldo:|\$/);
    const {rows:[policy]}=await pool.query(`select contrato_id,vigente_desde::text,calendario_hasta::text
      from reglas_mora_contrato`);
    await pool.query(`update reglas_mora_contrato set calendario_hasta=vigente_desde+5
      where contrato_id=$1 and vigente_desde=$2`,[policy.contrato_id,policy.vigente_desde]);
    try {
      await operations.getByRole('button',{name:'Consultar'}).click();
      await suspended.getByText('Requiere revisión',{exact:true}).waitFor();
      await suspended.getByText('Administración debe completar el calendario de feriados',{exact:true}).waitFor();
      assert.doesNotMatch(await suspended.innerText(),/Saldo:|\$/);
      assert.equal(await suspended.getByText('Debe resolverlo Caja',{exact:true}).count(),0);
    } finally {
      await pool.query(`update reglas_mora_contrato set calendario_hasta=$3
        where contrato_id=$1 and vigente_desde=$2`,[policy.contrato_id,policy.vigente_desde,policy.calendario_hasta]);
    }
    for (const lookup of ['Lucia','45.996.701']) {
      await operations.getByRole('searchbox').fill(lookup);
      const searched=page.waitForResponse(response=>{
        const url=new URL(response.url());
        return url.pathname.endsWith('/control')&&url.searchParams.get('q')===lookup;
      });
      await operations.getByRole('button',{name:'Consultar'}).click();
      assert.equal((await searched).status(),200);
      await suspended.waitFor({state:'hidden'});
      await passenger.waitFor();
      assert.equal(await control.locator('tbody tr').count(),1);
      assert.doesNotMatch(await passenger.innerText(),/45[.]?996[.]?701|Saldo:|\$/);
    }
    await pool.query("update pasajeros set ficha_medica_estado='cargada' where persona_id=(select id from personas where nombre='Lucía')");
    await operations.locator('[name=pendiente]').selectOption('medica');
    await operations.getByRole('button',{name:'Consultar'}).click();
    await control.getByText('No hay pasajeros asignados que coincidan con la búsqueda.').waitFor();
    await operations.getByRole('searchbox').fill('');
    await operations.getByRole('button',{name:'Consultar'}).click();
    await suspended.waitFor();
    assert.equal(await passenger.count(),0);
    await pool.query(`update pasajeros set documentacion_estado='completa' where persona_id=(select id from personas where nombre='Bruno')`);
    const {rows:[contract]}=await pool.query(`select contrato_id from pasajeros where persona_id=(select id from personas where nombre='Bruno')`);
    await require('../../lib/contract-information').save(contract.contrato_id,{
      revision:0,requisitos:['autorizacion'],avisos:[]
    },'admin');
    await operations.getByRole('searchbox').fill('Bruno');
    await operations.locator('[name=pendiente]').selectOption('general');
    await operations.getByRole('button',{name:'Consultar'}).click();
    await suspended.getByText('Debe resolverlo Caja',{exact:true}).waitFor();
    await suspended.getByText(/Revisar la documentación/i).waitFor();
    const {randomUUID}=require('node:crypto');
    const docId=randomUUID();
    await pool.query(`insert into documentos(id,entidad_tipo,entidad_id,pasajero_id,tipo_documento,
      storage_path,nombre_original,mime_type,tamano_bytes,sha256,uploaded_actor)
      select $1,'pasajero',p.id,p.id,'autorizacion',$2,'Autorización ficticia.pdf','application/pdf',1,$3,'admin'
      from pasajeros p join personas pe on pe.id=p.persona_id where pe.nombre='Bruno'`,
      [docId,'privados/'+docId+'/'+randomUUID()+'.pdf','a'.repeat(64)]);
    await pool.query("update documentos set estado='aprobado' where id=$1",[docId]);
    await operations.getByRole('button',{name:'Consultar'}).click();
    await control.getByText('No hay pasajeros asignados que coincidan con la búsqueda.').waitFor();


    console.log('ok | Operaciones consulta la ocupación y documentación sin ver importes');

    const carrierId=randomUUID(),hotelId=randomUUID(),inactiveProviderId=randomUUID();
    await pool.query(`insert into proveedores_turismo(id,nombre,servicio,estado) values
      ($1,'Empresa ficticia de transporte','Traslado','activo'),($2,'Hotel ficticio del catálogo','Alojamiento','activo'),
      ($3,'Proveedor inactivo ficticio','Traslado','inactivo')`,[carrierId,hotelId,inactiveProviderId]);
    await operations.getByRole('link',{name:'Ficha logística'}).click();
    const form=operations.locator('[data-logistics]');
    await form.getByLabel('Transporte',{exact:true}).fill('Ómnibus ficticio');
    await form.getByLabel('Alojamiento',{exact:true}).fill('Hotel de prueba');
    const transportProvider=form.getByLabel('Proveedor de transporte',{exact:true});
    await transportProvider.selectOption(carrierId);
    await form.getByLabel('Proveedor de alojamiento',{exact:true}).selectOption(hotelId);
    assert.equal(await transportProvider.locator('option').filter({hasText:'Proveedor inactivo ficticio'}).count(),0);
    await form.getByRole('button',{name:'Agregar vehículo'}).click();
    const vehicle=form.locator('[data-vehicle-row]').first();
    await vehicle.getByLabel('Identificación del vehículo').fill('Unidad 37 ficticia');
    await vehicle.getByLabel('Plazas del vehículo').fill('2');
    await form.getByRole('button',{name:'Agregar vehículo'}).click();
    const duplicateVehicle=form.locator('[data-vehicle-row]').last();
    await duplicateVehicle.getByLabel('Identificación del vehículo').fill('unidad 37 ficticia');
    await duplicateVehicle.getByLabel('Plazas del vehículo').fill('1');
    await form.getByRole('button',{name:'Guardar logística'}).click();
    await form.getByRole('alert').getByText(/identificación única/).waitFor();
    await duplicateVehicle.getByRole('button',{name:'Quitar vehículo'}).click();
    await form.getByRole('button',{name:'Agregar habitación'}).click();
    const room=form.locator('[data-room-row]').first();
    await room.getByLabel('Identificación de la habitación').fill('Habitación 12 ficticia');
    const places=room.getByLabel('Plazas de la habitación');
    await places.fill('1');
    const assignees=room.getByLabel('Pasajeros de la habitación',{exact:true});
    const {rows:roomPassengers}=await pool.query(`select p.id from pasajeros p join personas per on per.id=p.persona_id
      where p.contingente_id=$1 and per.nombre in ('Lucía','Bruno') order by per.nombre`,[departure.id]);
    await assignees.selectOption(roomPassengers.map(row=>row.id));
    await form.getByRole('button',{name:'Guardar logística'}).click();
    await form.getByRole('alert').getByText('La habitación supera sus plazas disponibles.',{exact:true}).waitFor();
    await places.fill('2');
    await form.getByRole('button',{name:'Agregar habitación'}).click();
    const duplicateRoom=form.locator('[data-room-row]').last();
    await duplicateRoom.getByLabel('Identificación de la habitación').fill('Habitación 13 ficticia');
    await duplicateRoom.getByLabel('Plazas de la habitación').fill('2');
    await duplicateRoom.getByLabel('Pasajeros de la habitación',{exact:true}).selectOption(roomPassengers[0].id);
    await form.getByRole('button',{name:'Guardar logística'}).click();
    await form.getByRole('alert').getByText('Cada pasajero puede ocupar una sola habitación.',{exact:true}).waitFor();
    await duplicateRoom.getByRole('button',{name:'Quitar habitación'}).click();
    await form.getByLabel('Referencia de la reserva').fill('RES-ALOJ-FICTICIA');
    await form.getByLabel('Ingreso al alojamiento').fill(departure.fecha_salida);
    await form.getByLabel('Egreso del alojamiento').fill(departure.fecha_regreso);
    await form.getByRole('button',{name:'Agregar coordinador'}).click();
    const coordinator=form.locator('[data-coordinator-row]').first();
    await coordinator.getByLabel('Nombre del coordinador').fill('María Coordinadora Ficticia');
    await coordinator.getByLabel('Rol del coordinador').selectOption('responsable');
    await form.getByRole('button',{name:'Agregar coordinador'}).click();
    const assistant=form.locator('[data-coordinator-row]').last();
    await assistant.getByLabel('Nombre del coordinador').fill('María Coordinadora Ficticia');
    await form.getByRole('button',{name:'Guardar logística'}).click();
    await form.getByRole('alert').getByText('Cada coordinador puede figurar una sola vez.').waitFor();
    await assistant.getByLabel('Nombre del coordinador').fill('Juan Coordinador Ficticio');
    await form.getByLabel('Coordinación',{exact:true}).fill('Coordinadora ficticia de la salida');
    await form.getByRole('button',{name:'Agregar actividad'}).click();
    const activity=form.locator('[data-itinerary-row]').first();
    await activity.getByLabel('Fecha',{exact:true}).fill(departure.fecha_salida);
    await activity.getByLabel('Hora local · opcional').fill('07:30');
    await activity.getByLabel('Actividad o punto de encuentro').fill('Encuentro ficticio');
    await form.getByRole('button',{name:'Agregar actividad'}).click();
    const earlier=form.locator('[data-itinerary-row]').last();
    await earlier.getByLabel('Fecha',{exact:true}).fill(departure.fecha_salida);
    await earlier.getByLabel('Hora local · opcional').fill('06:45');
    await earlier.getByLabel('Actividad o punto de encuentro').fill('Control de equipaje ficticio');
    await form.getByRole('button',{name:'Guardar logística'}).click();
    await operations.getByRole('heading',{name:'Revisión 1'}).waitFor();
    await page.reload();
    await operations.getByText('Encuentro ficticio',{exact:false}).waitFor();
    const liveLogistics=operations.getByRole('region',{name:'Logística vigente'});
    await liveLogistics.getByText(/RES-ALOJ-FICTICIA/).waitFor();
    await liveLogistics.getByText('María Coordinadora Ficticia · Responsable',{exact:true}).waitFor();
    await liveLogistics.getByText('Juan Coordinador Ficticio · Acompañante',{exact:true}).waitFor();
    await liveLogistics.getByText('Hotel de prueba',{exact:true}).waitFor();
    await liveLogistics.getByText('Proveedor · Empresa ficticia de transporte',{exact:true}).waitFor();
    await liveLogistics.getByText('Proveedor · Hotel ficticio del catálogo',{exact:true}).waitFor();
    await pool.query("update proveedores_turismo set nombre='Empresa de transporte renombrada',estado='inactivo' where id=$1",[carrierId]);
    await liveLogistics.getByText('Coordinadora ficticia de la salida',{exact:true}).waitFor();
    await liveLogistics.getByText(/2 plazas registradas para 3 pasajeros activos.*Revisá/).waitFor();
    const roomSummary=liveLogistics.getByRole('listitem').filter({hasText:'Habitación 12 ficticia'});
    await roomSummary.getByText(/2 de 2 plazas/).waitFor();
    await roomSummary.getByText(/Bruno/).waitFor();
    await roomSummary.getByText(/Lucía/).waitFor();
    const rowsAtDeparture=liveLogistics.locator('ol > li');
    const displayDate=departure.fecha_salida.split('-').reverse().join('/');
    assert.deepEqual(await rowsAtDeparture.allTextContents(),[
      displayDate+' · 06:45 · Control de equipaje ficticio',displayDate+' · 07:30 · Encuentro ficticio'
    ]);
    await operations.getByText('Editar logística',{exact:true}).click();
    await form.getByRole('textbox',{name:'Transporte',exact:true}).fill('Segundo vehículo ficticio');
    await vehicle.getByLabel('Plazas del vehículo').fill('4');
    await assignees.selectOption(roomPassengers[0].id);
    await assistant.getByRole('button',{name:'Quitar coordinador'}).click();
    await form.getByRole('button',{name:'Guardar logística'}).click();
    await operations.getByRole('heading',{name:'Revisión 2'}).waitFor();
    await operations.getByText(/Revisión 1 · agente4/).click();
    await operations.getByText('Ómnibus ficticio',{exact:true}).waitFor();
    await operations.getByText('Juan Coordinador Ficticio · Acompañante',{exact:true}).waitFor();
    assert.equal(await liveLogistics.getByText(/Juan Coordinador/).count(),0);
    await liveLogistics.getByText('4 plazas registradas para 3 pasajeros activos.',{exact:true}).waitFor();
    await liveLogistics.getByText('Unidad 37 ficticia · 4 plazas',{exact:true}).waitFor();
    await roomSummary.getByText(/1 de 2 plazas/).waitFor();
    await operations.getByRole('listitem').filter({hasText:'Habitación 12 ficticia'}).filter({hasText:'2 de 2 plazas'}).waitFor();
    await operations.getByText('Unidad 37 ficticia · 2 plazas',{exact:true}).waitFor();
    await operations.getByText('Proveedor · Empresa ficticia de transporte',{exact:true}).waitFor();
    await liveLogistics.getByText('Proveedor · Empresa de transporte renombrada',{exact:true}).waitFor();
    const {rows:providerRevisions}=await pool.query(`select proveedor_transporte_id,proveedor_alojamiento_id,
      proveedor_transporte_nombre from logistica_contingentes where contingente_id=$1 order by revision`,[departure.id]);
    assert.deepEqual(providerRevisions.map(row=>[row.proveedor_transporte_id,row.proveedor_alojamiento_id,row.proveedor_transporte_nombre]),[
      [carrierId,hotelId,'Empresa ficticia de transporte'],[carrierId,hotelId,'Empresa de transporte renombrada']
    ]);
    const {rows:[rescheduled]}=await pool.query(
      'update contingentes set fecha_salida=fecha_salida+1,fecha_regreso=fecha_regreso+1 where id=$1 returning fecha_salida::text,fecha_regreso::text',
      [departure.id]
    );
    await operations.getByRole('link',{name:'Volver a salidas'}).click();
    await operations.getByRole('heading',{name:'Reporte operativo',exact:true}).waitFor();
    const departureRow=operations.locator('.academic-calendar-departure').filter({hasText:'Salida ficticia Villa Carlos Paz'});
    await departureRow.getByText('Revisar fechas',{exact:true}).waitFor();
    assert.equal(await operations.getByRole('searchbox',{name:'Buscar viaje, salida o colegio'}).inputValue(),'san jose');
    assert.equal(await operations.locator('select[name=estado]').inputValue(),'todas');
    assert.equal(await operations.getByRole('heading',{name:'Otra salida de prueba'}).count(),0);
    await departureRow.getByRole('link',{name:'Logística',exact:true}).click();
    const outOfRange=operations.getByText('Hay 2 actividades fuera de las fechas de la salida.',{exact:false});
    await outOfRange.waitFor();
    const bookingWarning=operations.getByText('La reserva de alojamiento quedó fuera de las fechas de la salida.');
    await bookingWarning.waitFor();
    await operations.getByText('Editar logística',{exact:true}).click();
    await form.getByRole('button',{name:'Guardar logística'}).click();
    await form.getByRole('alert').getByText('El itinerario debe quedar dentro de las fechas de la salida.').waitFor();
    await activity.getByLabel('Fecha',{exact:true}).fill(rescheduled.fecha_salida);
    await earlier.getByLabel('Fecha',{exact:true}).fill(rescheduled.fecha_salida);
    await form.getByRole('button',{name:'Guardar logística'}).click();
    await form.getByRole('alert').getByText(/reserva de alojamiento.*fechas de la salida/i).waitFor();
    await form.getByLabel('Ingreso al alojamiento').fill(rescheduled.fecha_salida);
    await form.getByLabel('Egreso del alojamiento').fill(rescheduled.fecha_regreso);
    await form.getByRole('button',{name:'Guardar logística'}).click();
    await operations.getByRole('heading',{name:'Revisión 3'}).waitFor();
    assert.equal(await bookingWarning.count(),0);
    // Cambiar solo el regreso deja válidas las actividades y desactualiza la reserva.
    await pool.query('update contingentes set fecha_regreso=fecha_regreso-1 where id=$1',[departure.id]);
    await operations.getByRole('link',{name:'Volver a salidas'}).click();
    await departureRow.getByText('Revisar fechas',{exact:true}).waitFor();
    await departureRow.getByRole('link',{name:'Logística',exact:true}).click();
    await bookingWarning.waitFor();
    assert.equal(await outOfRange.count(),0);
    await pool.query('update contingentes set fecha_regreso=$2 where id=$1',[departure.id,rescheduled.fecha_regreso]);
    assert.equal(await outOfRange.count(),0);
    await operations.getByText(/Revisión 2 · agente4/).waitFor();
    console.log('ok | Logística guarda itinerario, persiste y conserva ambas revisiones');

    await operations.getByRole('link',{name:'Volver a salidas'}).click();
    await departureRow.getByText('Ficha cargada',{exact:true}).waitFor();
    await departureRow.getByRole('link',{name:'Logística',exact:true}).click();
    const pdf=await PDFDocument.create();
    pdf.addPage();
    const file=Buffer.from(await pdf.save());
    const uploader=operations.locator('[data-operational-documents] [data-document-upload]');
    await uploader.locator('[name="tipo"]').selectOption('orden_transporte');
    await uploader.locator('[name="archivo"]').setInputFiles({name:'Orden ficticia.pdf',mimeType:'application/pdf',buffer:file});
    await uploader.locator('[type="submit"]').click();
    const fileRow=operations.locator('[data-operational-documents] li').filter({hasText:'Orden ficticia.pdf'});
    await fileRow.waitFor();
    const downloaded=page.waitForEvent('download');
    await fileRow.getByRole('button',{name:'Descargar archivo'}).click();
    assert.deepEqual(fs.readFileSync(await (await downloaded).path()),file);
    const {rows:[stored]}=await pool.query('select visible_familia from documentos where contingente_id=$1',[departure.id]);
    assert.equal(stored.visible_familia,false);
    await uploader.locator('[name="tipo"]').selectOption('reserva_alojamiento');
    await uploader.locator('[name="archivo"]').setInputFiles({name:'Reserva ficticia.pdf',mimeType:'application/pdf',buffer:file});
    await uploader.locator('[type="submit"]').click();
    const bookingFile=operations.locator('[data-operational-documents] li').filter({hasText:'Reserva ficticia.pdf'});
    const bookingDownload=page.waitForEvent('download');
    await bookingFile.getByRole('button',{name:'Descargar archivo'}).click();
    assert.deepEqual(fs.readFileSync(await (await bookingDownload).path()),file);
    const {rows:documents}=await pool.query('select visible_familia from documentos where contingente_id=$1',[departure.id]);
    assert.deepEqual(documents.map(document=>document.visible_familia),[false,false]);
    await pool.query(`with personas_nuevas as (
      insert into personas(nombre,apellido,numero_documento)
      select 'Pasajero exportación '||n,'Fantasma ficticio',(98000000+n)::text
      from generate_series(1,21) n returning id
    ) insert into pasajeros(persona_id,viaje_id,grupo_id,contingente_id)
      select p.id,c.viaje_id,c.grupo_id,c.contingente_id from personas_nuevas p
      cross join (select * from contingente_grupos where contingente_id=$1 order by grupo_id limit 1) c`,[departure.id]);
    await operations.getByRole('link',{name:'Control previo',exact:true}).click();
    await operations.getByRole('searchbox').fill('Fantasma ficticio');
    await operations.getByRole('button',{name:'Consultar',exact:true}).click();
    await operations.getByRole('button',{name:'Siguiente',exact:true}).waitFor();
    const entireDownload=page.waitForEvent('download');
    await operations.getByRole('button',{name:'Descargar listado operativo en CSV'}).click();
    const entireCsv=fs.readFileSync(await (await entireDownload).path(),'utf8');
    assert.equal(entireCsv.split(/\r?\n/).length,22);
    assert.doesNotMatch(entireCsv,/Bruno|Lucía|Sofía/);
    for(const [section,title] of [['transporte','Transporte'],['hoteleria','Hotelería'],['coordinadores','Coordinadores']]){
      await page.goto(origin+'/admin/#/admin/operaciones?estado=todas&seccion='+section);
      await operations.getByRole('heading',{name:title,exact:true}).waitFor();
      const row=operations.locator('.academic-calendar-departure').filter({hasText:'Salida ficticia Villa Carlos Paz'});
      await row.getByRole('link',{name:'Logística',exact:true}).click();
      await operations.getByRole('region',{name:'Logística vigente'}).waitFor();
      await operations.getByRole('link',{name:'Volver a salidas'}).click();
      await operations.getByRole('heading',{name:title,exact:true}).waitFor();
      await row.getByText('Datos registrados',{exact:true}).waitFor();
      await operations.getByLabel('Solo salidas sin datos').check();
      await operations.getByRole('button',{name:'Filtrar',exact:true}).click();
      await page.waitForURL(url=>new URLSearchParams(url.hash.split('?')[1]).get('sin')===section);
      const incomplete=operations.locator('.academic-calendar-departure').filter({hasText:'Otra salida de prueba'});
      await incomplete.getByText('Sin datos registrados',{exact:true}).waitFor();
      await row.waitFor({state:"hidden"});
    }
    const {rows:[secondSchool]}=await pool.query("insert into colegios(nombre) values ('Otro colegio ficticio') returning id");
    await pool.query(`with datos as (
      select viaje_id from contingentes where id=$1
    ), nuevo as (
      insert into grupos(viaje_id,colegio_id,curso,division) select viaje_id,$2,'6°','B' from datos returning id,viaje_id
    ), vinculo as (
      insert into contingente_grupos(contingente_id,grupo_id,viaje_id) select $1,id,viaje_id from nuevo
    ), persona as (
      insert into personas(nombre,apellido,numero_documento) values ('Otro','Pasajero ficticio','97999999') returning id
    )
    insert into pasajeros(persona_id,viaje_id,grupo_id,contingente_id,estado)
      select persona.id,nuevo.viaje_id,nuevo.id,$1,'activo' from persona cross join nuevo`,[departure.id,secondSchool.id]);
    await page.goto(origin+'/admin/#/admin/operaciones?estado=todas&seccion=reporte');
    await operations.getByRole('heading',{name:'Reporte operativo',exact:true}).waitFor();
    await operations.getByLabel('Colegio',{exact:true}).selectOption(secondSchool.id);
    const season=await operations.getByLabel('Temporada',{exact:true}).locator('option').last().getAttribute('value');
    assert.ok(season);
    await operations.getByLabel('Temporada',{exact:true}).selectOption(season);
    await operations.getByRole('button',{name:'Filtrar',exact:true}).click();
    await departureRow.getByText('Pasajeros del colegio',{exact:true}).waitFor();
    await departureRow.getByText('1 activo',{exact:true}).waitFor();
    assert.equal(await operations.getByRole('heading',{name:'Otra salida de prueba'}).count(),0);
    await departureRow.getByRole('link',{name:'Logística',exact:true}).click();
    await operations.getByRole('link',{name:'Volver a salidas'}).click();
    await operations.getByRole('heading',{name:'Reporte operativo',exact:true}).waitFor();
    assert.equal(await operations.getByLabel('Colegio',{exact:true}).inputValue(),secondSchool.id);
    assert.equal(await operations.getByLabel('Temporada',{exact:true}).inputValue(),season);
    const downloadReport=page.waitForEvent('download');
    await operations.getByRole('button',{name:'Exportar salidas filtradas',exact:true}).click();
    const reportCsv=fs.readFileSync(await (await downloadReport).path(),'utf8');
    assert.equal(reportCsv.split('\r\n').length,2);
    assert.match(reportCsv,/Fecha de corte/);
    assert.ok(reportCsv.includes('"Otro colegio ficticio";"'+season+'"'));
    assert.match(reportCsv,/"1";"1";"Ficha cargada";"Activa"/);
    assert.doesNotMatch(reportCsv,/Otra salida de prueba|Lucía|Bruno/);
    const {rows:[exportEvent]}=await pool.query(`select actor_username,detalle from eventos_administrativos
      where entidad='reporte' and accion='exportar' order by id desc limit 1`);
    assert.equal(exportEvent.actor_username,'agente4');
    assert.equal(exportEvent.detalle.reporte,'operativo');
    assert.equal(exportEvent.detalle.filas,1);
    assert.equal(exportEvent.detalle.filtros.colegio,secondSchool.id);
    assert.equal(exportEvent.detalle.filtros.temporada,season);
    assert.ok(Number.isFinite(Date.parse(exportEvent.detalle.corte)));
    assert.ok(reportCsv.includes(exportEvent.detalle.corte));
    assert.ok(reportCsv.includes('colegio='+secondSchool.id+' · temporada='+season));
    const exportCount=async()=>(await pool.query(`select count(*)::int as n from eventos_administrativos
      where entidad='reporte' and accion='exportar'`)).rows[0].n;
    const beforeUnavailable=await exportCount();
    await operations.getByRole('button',{name:'Exportar salidas a Excel',exact:true}).click();
    await operations.getByText(/No se pudo cargar la herramienta de Excel/).waitFor();
    assert.equal(await exportCount(),beforeUnavailable);
    if(process.env.EAA_XLSX_PATH && process.env.E2E_XLSX_PATH) {
      const library='https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
      await page.route(library,route=>route.fulfill({path:process.env.E2E_XLSX_PATH,contentType:'application/javascript'}));
      await page.addScriptTag({url:library});
      const workbookReady=page.waitForEvent('download');
      await operations.getByRole('button',{name:'Exportar salidas a Excel',exact:true}).click();
      const workbook=require(process.env.EAA_XLSX_PATH);
      const book=workbook.readFile(await (await workbookReady).path());
      assert.deepEqual(book.SheetNames,['Filtros','Salidas','Destinos']);
      const filters=workbook.utils.sheet_to_json(book.Sheets.Filtros,{header:1});
      const {rows:[event]}=await pool.query(`select detalle from eventos_administrativos
        where entidad='reporte' and accion='exportar' order by id desc limit 1`);
      assert.deepEqual(filters[1],['Fecha de corte',new Date(event.detalle.corte).toLocaleString('es-AR',{
        timeZone:'America/Argentina/Cordoba',dateStyle:'short',timeStyle:'short',hourCycle:'h23'
      })]);
      assert.ok(filters.some(([key,value])=>key==='colegio'&&value===secondSchool.id));
      const rows=workbook.utils.sheet_to_json(book.Sheets.Salidas,{header:1});
      assert.equal(rows.length,2);
      assert.deepEqual(rows[1].slice(7,9),[1,1]);
      const destinations=workbook.utils.sheet_to_json(book.Sheets.Destinos,{header:1});
      assert.equal(destinations.length,2);
      assert.deepEqual(destinations[1].slice(1),[1,1]);
    }
    const fullReport=await context.request.get(origin+'/api/admin/academico/salidas?estado=todas&offset=20&exportar=1');
    assert.equal(fullReport.status(),200);
    assert.ok((await fullReport.json()).salidas.some(row=>row.nombre==='Otra salida de prueba'));
    const alertsReport=await context.request.get(origin+'/api/admin/academico/salidas?estado=todas&alertas=1&exportar=1');
    assert.equal(alertsReport.status(),200);
    assert.deepEqual((await alertsReport.json()).salidas.map(row=>row.id),[departure.id]);


    const listEndpoint=origin+'/api/admin/academico/contingentes/'+departure.id+'/lista';
    const original=(await (await context.request.get(listEndpoint)).json());
    const {rows:[rename]}=await pool.query(`update personas set apellido='Apellido corregido ficticio'
      where id=(select persona_id from pasajeros where id=$1) returning id`,[original.actual[0].id]);
    const rejected=await context.request.post(listEndpoint,{
      headers:{Origin:origin},data:{id:require('node:crypto').randomUUID(),revision:0,
        huella:original.huella,confirmada:true,observaciones:'Comprobar documentos en persona.'}
    });
    assert.equal(rejected.status(),409);
    await page.goto(origin+'/admin/#/admin/operaciones?estado=todas&salida='+departure.id);
    await operations.getByText('Lista autorizada de salida',{exact:true}).click();
    const listPanel=operations.locator('[data-authorized-list]');
    await listPanel.getByText(/Apellido corregido ficticio/).waitFor();
    await listPanel.getByLabel('Observación obligatoria').fill('Comprobar documentos en persona.');
    await listPanel.getByText('Autorizar la lista actual',{exact:true}).waitFor();
    await listPanel.getByRole('checkbox').check();
    await listPanel.getByRole('button',{name:'Autorizar lista revisada'}).click();
    await listPanel.getByText('Revisión 1 autorizada',{exact:true}).waitFor();
    await listPanel.getByText('Autorización guardada.',{exact:true}).waitFor();
    await listPanel.getByText('Volver a autorizar la lista actual',{exact:true}).waitFor();
    await pool.query("update personas set apellido='Apellido actualizado ficticio' where id=$1",[rename.id]);
    await listPanel.getByRole('button',{name:'Actualizar lista'}).click();
    await listPanel.getByText(/Lista desactualizada/).waitFor();
    const approvedDownload=page.waitForEvent('download');
    await listPanel.getByRole('button',{name:'Descargar revisión autorizada en CSV'}).click();
    const approvedFile=await approvedDownload;
    assert.match(approvedFile.suggestedFilename(),/-rev-1\.csv$/);
    const approvedCsv=fs.readFileSync(await approvedFile.path(),'utf8');
    assert.match(approvedCsv,/Apellido corregido ficticio/);
    assert.doesNotMatch(approvedCsv,/Apellido actualizado ficticio|Saldo/);
    const {rows:[authorizedExportEvent]}=await pool.query(`select actor_username,detalle from eventos_administrativos
      where entidad_id=$1 and entidad='reporte' and detalle->>'reporte'='lista_autorizada'`,[departure.id]);
    assert.equal(authorizedExportEvent.actor_username,'agente4');
    assert.deepEqual(authorizedExportEvent.detalle.filtros,{exportarRevision:'1'});
    assert.equal(authorizedExportEvent.detalle.filas,(await (await context.request.get(listEndpoint)).json()).autorizacion.pasajeros.length);
    assert.equal((await context.request.get(listEndpoint+'?exportarRevision=0')).status(),400);
    assert.equal((await context.request.get(listEndpoint+'?exportarRevision=999')).status(),404);


    const agency=await browser.newContext();
    try {
      await agency.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      const login=await agency.request.post(origin+'/api/admin/login',{
        headers:{Origin:origin},data:{username:'agente1',password:process.env.EAA_AGENTE1_PASSWORD}
      });
      assert.equal(login.status(),200);
      const read=await agency.request.get(listEndpoint);
      assert.equal(read.status(),200);
      assert.equal((await read.json()).autorizacion.actor,'agente4');
      assert.equal((await agency.request.post(listEndpoint,{headers:{Origin:origin},data:{}})).status(),403);
      const agencyPage=await agency.newPage();
      await agencyPage.goto(origin+'/admin/#/admin/operaciones?estado=todas&salida='+departure.id);
      await agencyPage.getByText('Lista autorizada de salida',{exact:true}).click();
      await agencyPage.getByText('Revisión 1 autorizada',{exact:true}).waitFor();
      assert.equal(await agencyPage.getByRole('button',{name:'Autorizar lista revisada'}).count(),0);
    } finally {
      await agency.close();
    }
    const {rows:[listAudit]}=await pool.query(`select count(*)::int as total
      from eventos_administrativos where entidad_id=$1 and accion='autorizar_lista'`,[departure.id]);
    assert.equal(listAudit.total,1);
    console.log('ok | Operaciones autoriza la lista y Agencia consulta la revisión desactualizada');

    const manager=await browser.newContext();
    try {
      await manager.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      const login=await manager.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}});
      assert.equal(login.status(),200);
      const adminMeta=await (await manager.request.get(origin+'/api/admin/academico')).json();
      const group=adminMeta.grupos.find(row=>row.contingentes.includes(departure.id));
      const post=async(path,data)=>{
        const response=await manager.request.post(origin+'/api/admin/academico'+path,{headers:{Origin:origin},data});
        assert.ok(response.ok(),await response.text());return response.json();
      };
      const {registro:past}=await post('/contingentes',{viajeId:group.viaje_id,nombre:'Salida histórica ficticia cerrada',fechaSalida:'2025-01-01',fechaRegreso:'2025-01-05',activo:true});
      await post('/grupos/'+group.id,{version:group._version,promocionId:group.promocion_id,contingentes:[...group.contingentes,past.id]});
      await post('/contingentes/'+past.id+'/logistica',{id:require('node:crypto').randomUUID(),revision:0,transporte:'Traslado histórico ficticio',alojamiento:'Hotel histórico ficticio',regimen:'Desayuno',coordinacion:'Coordinación ficticia',itinerario:[]});
      await post('/contingentes/'+past.id+'/cierre',{confirmado:true});
      await page.goto(origin+'/admin/#/admin/operaciones?estado=todas&seccion=logistica&salida='+past.id);
      await page.getByText('Viaje finalizado. La ficha logística queda disponible para consulta.').waitFor();
      assert.equal(await page.locator('[data-logistics]').count(),0);
      const adminPage=await manager.newPage();await adminPage.goto(origin+'/admin/#/admin/grupos');
      const organization=adminPage.locator('[data-academic-admin]');
      await organization.getByRole('button',{name:'Vincular grupos',exact:true}).click();
      await organization.locator('[name=registro]').selectOption(group.id);
      const fixed=organization.locator('[name=contingentes][value="'+past.id+'"]');
      assert.equal(await fixed.isChecked(),true);assert.equal(await fixed.isDisabled(),true);
      let failSave=true;
      await manager.route('**/api/admin/academico/grupos/'+group.id,route=>{
        if(failSave&&route.request().method()==='POST')return route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({ok:false,error:'Fallo ficticio de guardado'})});
        return route.continue();
      });
      await organization.getByRole('button',{name:'Guardar vínculos del grupo',exact:true}).click();
      await organization.getByText('Fallo ficticio de guardado',{exact:true}).waitFor();
      assert.equal(await fixed.isDisabled(),true);assert.equal(await fixed.isChecked(),true);
      failSave=false;
      await organization.getByRole('button',{name:'Guardar vínculos del grupo',exact:true}).click();
      await organization.getByText('Vínculos del grupo guardados.',{exact:true}).waitFor();
      assert.equal(await fixed.isDisabled(),true);assert.equal(await fixed.isChecked(),true);
      console.log('ok | Cierre conserva logística consultable y vínculos fijos incluso después de un error');
    } finally {await manager.close();}

    assert.deepEqual(errors,[]);
    console.log('ok | Operaciones adjunta y recupera el PDF privado del contingente');
    console.log(`5/5 aprobados; ${process.env.EAA_TEST_POSTGRES_LOCAL==='1'?'PostgreSQL temporal':'PGlite'} y archivos ficticios.`);
  } finally {
    await browser?.close();
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
