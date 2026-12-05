require('../helpers/sin-secretos');
process.env.NODE_ENV='test';
process.env.DATABASE_URL='pglite-en-memoria';
process.env.EAA_POSTGRES_MIGRATION_ENABLED='true';
process.env.EAA_ADMIN_PASSWORD='Prueba-directorios-admin-42';
process.env.EAA_AGENTE1_PASSWORD='Prueba-directorios-ventas-42';
process.env.EAA_VENTAS_USERS='agente1';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const db=require('../../lib/db');
const {createAppServer}=require('../../server');
const {crearPoolLocal}=require('../helpers/pglite-pool');

(async()=>{
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('../helpers/postgres-local').crearPostgresLocal() : await crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  let browser;
  try {
    const {rows:[pack]}=await pool.query(`insert into viajes(categoria,titulo,destino,estado)
      values ('turismo','Paquete ficticio Iguazú','Iguazú','activo') returning id`);
    await pool.query("insert into viajes_turismo_detalle(viaje_id,cupos,disponibilidad) values ($1,2,'disponible')",[pack.id]);
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
    const context=await browser.newContext({viewport:{width:1440,height:900}});
    await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
    await login(context,'admin',process.env.EAA_ADMIN_PASSWORD);
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(base+'/admin/#/admin');
    const menu=page.locator('.admin-business-sidebar');
    const studentUnit=page.locator('[data-admin-unit=estudiantil]');
    const traditionalUnit=page.locator('[data-admin-unit=tradicional]');
    await page.locator('[data-admin-unit=estudiantil][aria-current=true]').waitFor();
    await menu.locator('[data-admin-category=comercial] summary').waitFor();
    assert.equal(await menu.locator('[data-admin-category=paquetes]').count(),0);
    await traditionalUnit.click();
    await page.getByRole('heading',{name:'Turismo Tradicional',exact:true}).waitFor();
    await page.getByRole('link',{name:/Paquetes activos 1/}).waitFor();
    await page.getByRole('link',{name:/Consultas pendientes 0/}).waitFor();

    await menu.locator('[data-admin-category=paquetes] summary').waitFor();
    assert.equal(await menu.locator('[data-admin-category=comercial]').count(),0);
    await page.reload();
    await page.locator('[data-admin-unit=tradicional][aria-current=true]').waitFor();
    await menu.locator('[data-admin-category=configuracion] summary').waitFor();
    await studentUnit.click();
    await menu.locator('[data-admin-category=comercial] summary').waitFor();
    console.log('ok | Cambio de unidad desde el encabezado, persistencia y menús independientes');
    const payloads=[
      ['comercial','Productos estudiantiles','producto',{titulo:'Córdoba prueba',destino:'Córdoba',nivel:'Secundaria',anio:'2028'},'activo','Activo','Córdoba prueba'],
      ['ventas','Reservas','reserva',{cliente:'Cliente ficticio',telefono:'3794000000',plazas:'2'},'confirmada','Confirmada','Cliente ficticio'],
      ['operaciones','Proveedores','proveedor',{nombre:'Traslados ficticios',servicio:'Transporte',email:'proveedor@example.com'},'inactivo','Inactivo','Traslados ficticios'],
      ['configuracion','Sucursales','sucursal',{nombre:'Sucursal ficticia',localidad:'Corrientes',domicilio:'Calle de prueba 120',email:'sucursal@example.com'},'inactivo','Inactivo','Sucursal ficticia']
    ];
    for (const [category,label,item,fields,state,stateLabel,name] of payloads) {
      if(item==='reserva') await page.locator('[data-admin-unit=tradicional]').click();
      const group=menu.locator('[data-admin-category='+category+']');
      await group.locator('summary').click();
      await group.getByRole('link',{name:label,exact:true}).click();
      const main=page.locator('[data-business-directory]');
      await main.getByRole('heading',{name:label,exact:true}).waitFor();
      await main.getByRole('button',{name:'Crear '+item,exact:true}).click();
      const form=main.locator('[data-directory-form]');
      for (const [key,value] of Object.entries(fields)) await form.locator('[name='+key+']').fill(value);
      if(item==='reserva'){
        await form.locator('[name=paquete_id]').selectOption(pack.id);
        await form.locator('[name=pasajeros]').fill('Ana Pasajera Ficticia\nLuis Pasajero Ficticio');
      }
      await form.getByRole('button',{name:'Guardar',exact:true}).click();
      await main.getByText('Cambios guardados.',{exact:true}).waitFor();
      const row=main.getByRole('row').filter({hasText:name});
      await row.getByRole('button',{name:/Editar/}).click();
      await form.locator('[name=estado]').selectOption(state);
      await form.getByRole('button',{name:'Guardar',exact:true}).click();
      await main.getByText('Cambios guardados.',{exact:true}).waitFor();
      await page.reload();
      await row.getByText(stateLabel,{exact:true}).waitFor();
      await page.setViewportSize({width:390,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label);
      await page.setViewportSize({width:1440,height:900});
      console.log('ok | '+label+' accesible desde el menú, permite alta y edición, y conserva los datos al recargar');
    }
    await page.goto(base+'/admin/#/admin/turismo?vista=reservas');
    const sales=menu.locator('[data-admin-category=ventas]');
    await sales.getByRole('link',{name:'Consultas',exact:true}).click();
    const inquiries=page.locator('[data-business-directory]');
    await inquiries.getByRole('button',{name:'Crear consulta'}).click();
    const inquiryForm=inquiries.locator('[data-directory-form]');
    await inquiryForm.getByLabel('Cliente').fill('Familia Núñez ficticia');
    await inquiryForm.getByLabel('Teléfono').fill('3794000010');
    await inquiryForm.locator('[name=consulta]').fill('Solicita información para viajar a Iguazú.');
    await inquiryForm.getByRole('button',{name:'Guardar',exact:true}).click();
    await inquiries.getByText('Cambios guardados.',{exact:true}).waitFor();
    const inquiryRow=inquiries.getByRole('row').filter({hasText:'Familia Núñez ficticia'});
    await inquiryRow.getByText('Pendiente',{exact:true}).waitFor();
    assert.equal(await inquiryRow.getByRole('cell',{name:'—',exact:true}).count(),1);
    await inquiryRow.getByRole('button',{name:'Editar Familia Núñez ficticia'}).click();
    assert.deepEqual(await inquiryForm.locator('[name=paquete_id] option').filter({hasText:/null|inactivo/}).allTextContents(),[],'consulta general no inventa un paquete');
    await inquiryForm.getByLabel('Paquete').selectOption(pack.id);
    await inquiryForm.getByLabel('Estado').selectOption('respondida');
    await inquiryForm.getByRole('button',{name:'Guardar',exact:true}).click();
    await inquiries.getByText('Cambios guardados.',{exact:true}).waitFor();
    await page.reload();
    await inquiryRow.getByText('Respondida',{exact:true}).waitFor();
    await inquiryRow.getByText('Paquete ficticio Iguazú',{exact:true}).waitFor();
    const inquiriesEndpoint=base+'/api/admin/turismo/consultas';
    const {rows:[inquiry]}=await (await context.request.get(inquiriesEndpoint+'?q=Iguazu&estado=respondida')).json();
    assert.equal(inquiry.paquete_id,pack.id);
    await page.getByRole('button',{name:'Buscar en el panel',exact:true}).click();
    const inquirySearch=page.getByRole('dialog',{name:'Buscar en el panel'});
    await inquirySearch.getByRole('searchbox').fill('Nunez');
    await inquirySearch.getByRole('button',{name:'Buscar',exact:true}).click();
    await inquirySearch.getByRole('link',{name:'Familia Núñez ficticia',exact:true}).click();
    await page.waitForURL(/vista=consultas&q=Nunez/);
    await inquiryRow.getByText('Respondida',{exact:true}).waitFor();
    assert.equal((await context.request.post(inquiriesEndpoint,{headers:{Origin:base},
      data:{...inquiry,paquete_id:require('node:crypto').randomUUID()}
    })).status(),400);
    assert.equal((await pool.query('select count(*)::int as total from reservas_turismo')).rows[0].total,1);
    console.log('ok | Consultas permite seguimiento con paquete opcional y no altera las reservas');
    const reports=menu.locator('[data-admin-category=reportes]');
    await reports.locator('summary').click();
    await reports.getByRole('link',{name:'Reservas',exact:true}).click();
    const report=page.locator('[data-business-directory]');
    await report.getByRole('heading',{name:'Reporte de reservas'}).waitFor();
    const reportRow=report.getByRole('row').filter({hasText:'Paquete ficticio Iguazú'});
    assert.deepEqual(await reportRow.getByRole('cell').allTextContents(),['Paquete ficticio Iguazú','1','2','Confirmada']);
    assert.equal(await report.getByRole('button',{name:/Crear|Editar/}).count(),0);
    await report.getByText(/Fecha de corte:/).waitFor();
    await report.getByLabel('Estado').selectOption('confirmada');
    await report.getByRole('button',{name:'Filtrar'}).click();
    await page.waitForURL(/estado=confirmada/);
    await reportRow.getByText('Confirmada',{exact:true}).waitFor();
    const reservationCsv=page.waitForEvent('download');
    await report.getByRole('button',{name:'Exportar reservas en CSV'}).click();
    const file=await reservationCsv;
    assert.equal(file.suggestedFilename(),'reporte-reservas.csv');
    const content=require('node:fs').readFileSync(await file.path(),'utf8');
    assert.match(content,/"Paquete ficticio Iguazú";"Iguazú";"Confirmada";"1";"2"/);
    const {rows:[exportEvent]}=await pool.query(`select actor_username,detalle
      from eventos_administrativos where entidad='reporte' and accion='exportar' order by id desc limit 1`);
    assert.equal(exportEvent.actor_username,'admin');
    assert.equal(exportEvent.detalle.reporte,'turismo_reservas');
    assert.equal(exportEvent.detalle.filas,1);
    assert.ok(content.includes(exportEvent.detalle.corte));
    assert.match(content,/estado=confirmada/);
    if(process.env.EAA_XLSX_PATH && process.env.E2E_XLSX_PATH) {
      const library='https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
      await page.route(library,route=>route.fulfill({path:process.env.E2E_XLSX_PATH,contentType:'application/javascript'}));
      await page.addScriptTag({url:library});
      const workbookReady=page.waitForEvent('download');
      await report.getByRole('button',{name:'Exportar reservas a Excel',exact:true}).click();
      const workbook=require(process.env.EAA_XLSX_PATH);
      const book=workbook.readFile(await (await workbookReady).path());
      assert.deepEqual(book.SheetNames,['Filtros','Reservas','Destinos']);
      const filters=workbook.utils.sheet_to_json(book.Sheets.Filtros,{header:1});
      assert.ok(filters.some(([key,value])=>key==='estado'&&value==='confirmada'));
      const rows=workbook.utils.sheet_to_json(book.Sheets.Reservas,{header:1});
      assert.deepEqual(rows.slice(1),[['Paquete ficticio Iguazú','Iguazú','Confirmada',1,2]]);
      const destinations=workbook.utils.sheet_to_json(book.Sheets.Destinos,{header:1});
      assert.deepEqual(destinations.slice(1),[['Iguazú','Confirmada',1,2]]);
      const {rows:[event]}=await pool.query(`select detalle from eventos_administrativos
        where entidad='reporte' and accion='exportar' order by id desc limit 1`);
      assert.equal(event.detalle.reporte,'turismo_reservas');
      assert.equal(event.detalle.filas,1);
      assert.deepEqual(filters[1],['Fecha de corte',new Date(event.detalle.corte).toLocaleString('es-AR',{
        timeZone:'America/Argentina/Cordoba',dateStyle:'short',timeStyle:'short',hourCycle:'h23'
      })]);
    }
    await report.getByLabel('Estado').selectOption('cancelada');
    await report.getByRole('button',{name:'Filtrar'}).click();
    await report.getByText('No encontramos registros para esta búsqueda.').waitFor();
    assert.match(page.url(),/informe=1/);
    console.log('ok | El reporte de Reservas agrupa plazas reales y conserva el filtro desde el menú');
    const branchPath=base+'/api/admin/configuracion/sucursales';
    const {rows:[branch]}=await (await context.request.get(branchPath+'?q=Corrientes&estado=inactivo')).json();
    assert.equal(branch.domicilio,'Calle de prueba 120');
    const writeBranch=body=>context.request.post(branchPath,{headers:{Origin:base},data:body});
    assert.equal((await writeBranch({...branch,domicilio:'Nueva dirección ficticia'})).status(),200);
    assert.equal((await writeBranch({...branch,domicilio:'Una edición desactualizada'})).status(),409);
    const duplicate={...branch,id:require('node:crypto').randomUUID(),nombre:branch.nombre.toUpperCase()};
    delete duplicate.version;
    assert.equal((await writeBranch(duplicate)).status(),409);
    assert.equal((await writeBranch({...duplicate,nombre:'Otra sede',email:'invalido'})).status(),400);
    const {rows:[updatedBranch]}=await (await context.request.get(branchPath)).json();
    assert.equal(updatedBranch.domicilio,'Nueva dirección ficticia');
    const {rows:[branchAudit]}=await pool.query(
      "select count(*)::int as n from eventos_administrativos where entidad='sucursales' and entidad_id=$1",[branch.id]);
    assert.equal(branchAudit.n,3);
    const products=await context.request.get(base+'/api/admin/comercial/productos');
    assert.equal(products.status(),200);
    const [product]=(await products.json()).rows;
    const academic=await context.request.get(base+'/api/admin/academico');
    assert.equal(academic.status(),200);
    assert.ok((await academic.json()).viajes.some(row=>row.id===product.id));
    const directory=base+'/api/admin/turismo/reservas';
    const reservation={id:require('node:crypto').randomUUID(),paquete_id:product.id,cliente:'Prueba',telefono:'12345',plazas:2,estado:'pendiente'};
    assert.equal((await context.request.post(directory,{headers:{Origin:base},data:reservation})).status(),400);
    const overCapacity=await context.request.post(directory,{headers:{Origin:base},
      data:{...reservation,paquete_id:pack.id,estado:'confirmada'}});
    assert.equal(overCapacity.status(),409);
    assert.match((await overCapacity.json()).error,/plazas suficientes/);
    assert.equal((await context.request.post(directory,{headers:{Origin:base},
      data:{...reservation,paquete_id:pack.id}})).status(),200);
    const packages=menu.locator('[data-admin-category=paquetes]');
    await packages.locator('summary').click();
    await packages.getByRole('link',{name:'Disponibilidad',exact:true}).click();
    const availability=page.locator('[data-business-directory]');
    await availability.getByRole('heading',{name:'Disponibilidad',exact:true}).waitFor();
    const availabilityRow=availability.getByRole('row').filter({hasText:'Paquete ficticio Iguazú'});
    await availabilityRow.getByText('Sin cupo',{exact:true}).waitFor();
    assert.deepEqual(await availabilityRow.getByRole('cell').allTextContents(),
      ['Paquete ficticio Iguazú','Iguazú','2','2','2','0','Sin cupo']);
    const confirmed=(await (await context.request.get(directory+'?estado=confirmada')).json()).rows[0];
    const rosterUrl=base+'/api/admin/turismo/pasajeros';
    const roster=await (await context.request.get(rosterUrl)).json();
    assert.deepEqual(roster.rows.map(row=>row.nombre),['Ana Pasajera Ficticia','Luis Pasajero Ficticio']);
    assert.equal((await context.request.post(directory,{headers:{Origin:base},data:{...confirmed,plazas:1}})).status(),400);

    assert.equal((await context.request.post(directory,{headers:{Origin:base},
      data:{...confirmed,estado:'cancelada'}})).status(),200);
    await page.reload();
    await availabilityRow.getByText('Disponible',{exact:true}).waitFor();
    assert.deepEqual(await availabilityRow.getByRole('cell').allTextContents(),
      ['Paquete ficticio Iguazú','Iguazú','2','0','2','2','Disponible']);
    assert.equal(await availability.getByText('Córdoba prueba',{exact:true}).count(),0);
    const availabilityEndpoint=base+'/api/admin/turismo/disponibilidad';
    assert.equal((await context.request.post(availabilityEndpoint,{headers:{Origin:base},data:{}})).status(),403);
    console.log('ok | Disponibilidad distingue plazas pendientes y libera cupo después de cancelar');
    await pool.query(`insert into viajes(categoria,titulo,destino,estado) values
      ('turismo','Iguazú fuera de catálogo','iguazú','inactivo'),
      ('turismo','Paquete ficticio Salta','Salta','borrador')`);
    await packages.getByRole('link',{name:'Destinos',exact:true}).click();
    const destinations=page.locator('[data-business-directory]');
    await destinations.getByRole("heading",{name:"Destinos",exact:true}).waitFor();
    const iguazu=destinations.getByRole('row').filter({hasText:'Iguazú'});
    await iguazu.waitFor();
    assert.deepEqual((await iguazu.getByRole('cell').allTextContents()).slice(1),['2','1']);
    await destinations.getByRole('link',{name:'Iguazú',exact:false}).click();
    await availability.getByText('Paquete ficticio Iguazú',{exact:true}).waitFor();
    await availability.getByText('Iguazú fuera de catálogo',{exact:true}).waitFor();
    assert.equal(await availability.getByText('Paquete ficticio Salta',{exact:true}).count(),0);
    await availability.getByLabel('Estado').selectOption('disponible');
    await availability.getByRole('button',{name:'Filtrar'}).click();
    await availability.getByText('Iguazú fuera de catálogo',{exact:true}).waitFor({state:'hidden'});
    assert.ok(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).has('destino'));
    console.log('ok | Destinos agrupa paquetes del catálogo y conserva el destino al filtrar disponibilidad');
    await pool.query("update viajes set fecha_salida='2099-05-10',fecha_regreso='2099-05-15' where id=$1",[pack.id]);
    await pool.query(`insert into viajes(categoria,titulo,destino,estado,fecha_salida) values
      ('turismo','Salida anterior ficticia','Iguazú','activo','2001-01-01'),
      ('estudiantil','Salida estudiantil ficticia','Iguazú','activo','2099-05-10'),
      ('turismo','Salida turística posterior','Salta','activo','2099-06-01')`);
    const travelOperations=menu.locator('[data-admin-category=operaciones]');
    if(!await travelOperations.locator('summary').evaluate(summary=>summary.parentElement.open)){
      await travelOperations.locator('summary').click();
    }
    await travelOperations.getByRole('link',{name:'Próximas salidas',exact:true}).click();
    const departures=page.locator('[data-business-directory]');
    await departures.getByRole('heading',{name:'Próximas salidas',exact:true}).waitFor();
    const departureLinks=departures.getByRole('table').getByRole('link');
    await departureLinks.last().waitFor();
    assert.deepEqual(await departureLinks.allTextContents(),['Paquete ficticio Iguazú','Salida turística posterior']);
    await departures.getByText('10/05/2099',{exact:true}).waitFor();
    await departures.getByRole('link',{name:'Paquete ficticio Iguazú',exact:true}).click();
    await departures.getByRole('heading',{name:'Reservas',exact:true}).waitFor();
    await departures.getByRole('link',{name:'Ver todas las reservas'}).waitFor();
    assert.match(page.url(),new RegExp('paquete='+pack.id));
    await departures.getByRole('button',{name:'Crear reserva',exact:true}).click();
    assert.equal(await departures.locator('form[data-directory-form] select[name=paquete_id]').inputValue(),pack.id);
    await departures.getByRole('button',{name:'Cancelar',exact:true}).click();
    console.log('ok | Próximas salidas ordena el catálogo turístico y abre las reservas del paquete');
    assert.deepEqual((await (await context.request.get(rosterUrl)).json()).rows,[]);
    assert.equal((await context.request.post(directory,{headers:{Origin:base},data:{...reservation,paquete_id:pack.id,
      version:(await (await context.request.get(directory+'?estado=pendiente')).json()).rows[0].version,
      estado:'confirmada',pasajeros:['Elena Pasajera Ficticia']}})).status(),200);
    await travelOperations.getByRole('link',{name:'Pasajeros',exact:true}).click();
    const manifest=page.locator('[data-business-directory]');
    await manifest.getByRole('heading',{name:'Pasajeros',exact:true}).waitFor();
    await manifest.getByText('Elena Pasajera Ficticia',{exact:true}).waitFor();
    assert.equal(await manifest.getByText('Ana Pasajera Ficticia',{exact:true}).count(),0);
    assert.equal(await manifest.getByRole('row').filter({hasText:'Elena Pasajera Ficticia'}).getByText('Prueba',{exact:true}).count(),1);
    console.log('ok | El listado nominal distingue pasajero y titular y excluye reservas canceladas');
    await page.goto(base+'/admin/#/admin/turismo?vista=inicio');
    const upcoming=page.getByRole('link',{name:/Próximas salidas 2/});
    await upcoming.waitFor();
    await page.getByRole('link',{name:/Reservas pendientes 0/}).click();
    await page.getByRole('heading',{name:'Reservas',exact:true}).waitFor();
    const state=page.locator('[data-directory-filter] select[name=estado]');
    assert.equal(await state.inputValue(),'pendiente');
    console.log('ok | Inicio de Turismo muestra datos vigentes y abre las reservas pendientes');

    const selling=await browser.newContext();
    await login(selling,'agente1',process.env.EAA_AGENTE1_PASSWORD);
    assert.equal((await selling.request.get(base+'/api/admin/comercial/productos')).status(),200);
    assert.equal((await selling.request.post(base+'/api/admin/comercial/productos',{headers:{Origin:base},data:{}})).status(),403);
    assert.equal((await selling.request.get(directory)).status(),403);
    assert.equal((await selling.request.get(inquiriesEndpoint)).status(),403);
    assert.equal((await selling.request.get(availabilityEndpoint)).status(),403);
    assert.equal((await selling.request.get(branchPath)).status(),403);
    assert.equal((await selling.request.post(branchPath,{headers:{Origin:base},data:duplicate})).status(),403);
    assert.equal(await pool.query('select 1 from pagos_manuales').then(result=>result.rows.length),0);
    console.log('ok | Producto reutilizado por Operaciones, reserva limitada a paquetes de Turismo y permisos por perfil');
    await page.getByRole('button',{name:'Buscar en el panel',exact:true}).click();
    const search=page.getByRole('dialog',{name:'Buscar en el panel'});
    const box=search.getByRole('searchbox',{name:'Buscar registros'});
    await box.fill('Traslados');
    await search.getByRole('button',{name:'Buscar',exact:true}).click();
    await search.getByRole('link',{name:'Traslados ficticios',exact:true}).click();
    await page.getByRole('heading',{name:'Proveedores',exact:true}).waitFor();
    assert.equal(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('q'),'Traslados');

    const {randomUUID}=require('node:crypto');
    const movement=randomUUID();
    const shift=await require('../../lib/cash-register').open({id:randomUUID(),inicial:{ARS:'0'}},'admin');
    await require('../../lib/payments-ledger').create({
      id:movement,paquete:'Paquete ficticio de búsqueda',cliente:'Cliente ficticio buscable',
      tipo:'sena',fecha:'2027-07-10',monto:'20',medio:'efectivo',cajaSesionId:shift.id
    },'admin',true);
    await page.getByRole('button',{name:'Buscar en el panel',exact:true}).click();
    await box.fill('Cliente ficticio buscable');
    await search.getByRole('button',{name:'Buscar',exact:true}).click();
    await search.getByRole('link',{name:'Cliente ficticio buscable',exact:true}).click();
    const tourismHistory=page.locator('[data-tourism-history]');
    await tourismHistory.getByText('Movimiento: '+movement,{exact:true}).waitFor();
    assert.equal(await page.locator('[data-tourism-filter] [name=q]').inputValue(),'Movimiento: '+movement);

    const tourismMenu=menu.locator('[data-admin-category=ventas]');
    for (const [label,section,focus] of [
      ['Clientes','clientes','[data-tourism-clients] summary'],
      ['Ventas','ventas','[data-tourism-history-title]'],
      ['Pagos','pagos','[data-tourism-payment-title]']
    ]) {
      const group=await tourismMenu.evaluate(node=>node.open);
      if (!group) await tourismMenu.locator('summary').click();
      const link=tourismMenu.getByRole('link',{name:label,exact:true});
      await link.click();
      await page.waitForURL(url=>new URLSearchParams(url.hash.split('?')[1]).get('seccion')===section);
      await page.locator(focus+':focus').waitFor();
      assert.equal(await link.getAttribute('aria-current'),'page');
    }
    await tourismHistory.getByRole('row').filter({hasText:'Cliente ficticio buscable'}).waitFor();
    assert.equal(await pool.query('select count(*)::int as n from pagos_manuales').then(result=>result.rows[0].n),1);
    console.log('ok | Clientes, Ventas y Pagos abren el mismo registro de Caja en su sección correspondiente');

    await require('../helpers/demo-estudiantil').seedStudentDemo(pool);
    await page.locator('[data-admin-unit=estudiantil]').click();
    await page.getByRole('button',{name:'Buscar en el panel',exact:true}).click();
    const passengerSearch='**/api/admin/atencion/pasajeros?q=Luc*';
    let releaseSearch;
    const release=new Promise(resolve=>{releaseSearch=resolve;});
    await page.route(passengerSearch,async handler=>{
      await release;
      // El navegador puede haber cancelado el pedido antes de devolverlo.
      await handler.continue().catch(()=>{});
    },{times:1});
    try {
      await box.fill('Lucía');
      const requested=page.waitForRequest(passengerSearch,{timeout:8000});
      await search.getByRole('button',{name:'Buscar',exact:true}).click();
      await requested;
      await search.getByRole('status').getByText('Buscando…',{exact:true}).waitFor();
      await box.fill('Sin coincidencia ficticia');
      assert.equal(await search.getByRole('status').innerText(),'');
      assert.equal(await search.getByRole('link').count(),0);
    } finally {
      releaseSearch();
    }
    await search.getByRole('button',{name:'Buscar',exact:true}).click();
    await search.getByRole('status').getByText('No encontramos resultados.',{exact:true}).waitFor();
    assert.equal(await search.getByRole('link').count(),0);
    await box.fill('Lucía');
    await search.getByRole('button',{name:'Buscar',exact:true}).click();
    await search.getByRole('link',{name:/Demo Villa Carlos Paz, Lucía/}).click();
    await page.getByRole('heading',{name:/Demo Villa Carlos Paz, Lucía/}).waitFor();

    const sellerPage=await selling.newPage();
    await sellerPage.goto(base+'/admin/#/admin/comercial');
    await sellerPage.getByRole('heading',{name:/Comercial/}).first().waitFor();
    assert.equal(await sellerPage.locator('[data-admin-unit=tradicional]').count(),0);
    assert.equal(await sellerPage.locator('[data-admin-category=configuracion]').count(),0);
    await sellerPage.getByRole('button',{name:'Buscar en el panel',exact:true}).click();
    const sellerSearch=sellerPage.getByRole('dialog',{name:'Buscar en el panel'});
    const queries=[];
    sellerPage.on('request',req=>{if(req.url().includes('?q=')) queries.push(new URL(req.url()).pathname);});
    await sellerSearch.getByRole('searchbox').fill('Córdoba');
    await sellerSearch.getByRole('button',{name:'Buscar',exact:true}).click();
    await sellerSearch.getByRole('link',{name:'Córdoba prueba',exact:true}).waitFor();
    assert.deepEqual(queries.sort(),['/api/admin/comercial','/api/admin/comercial/productos']);
    await sellerSearch.press('Escape');
    await sellerSearch.waitFor({state:'hidden'});
    await sellerPage.getByRole('button',{name:'Buscar en el panel',exact:true}).click();
    await sellerSearch.getByRole('searchbox').fill('Córdoba');
    await sellerSearch.getByRole('button',{name:'Buscar',exact:true}).click();
    await sellerSearch.getByRole('link',{name:'Córdoba prueba',exact:true}).click();
    await sellerPage.waitForURL(url=>{
      const [route,query]=url.hash.slice(1).split('?');
      const params=new URLSearchParams(query);
      return route==='/admin/comercial'&&params.get('vista')==='productos'&&params.get('q')==='Córdoba';
    });
    await sellerPage.getByRole('heading',{name:'Productos estudiantiles',exact:true}).waitFor();
    await sellerPage.getByText('Córdoba prueba',{exact:true}).waitFor();
    console.log('ok | El buscador abre registros y limita las consultas a la unidad y al perfil');

  } finally {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }

  async function login(context,username,password) {
    const result=await context.request.post(base+'/api/admin/login',{headers:{Origin:base},data:{username,password}});
    assert.equal(result.status(),200);
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
