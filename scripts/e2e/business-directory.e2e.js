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
  const pool=await crearPoolLocal();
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
    const payloads=[
      ['comercial','Productos estudiantiles','producto',{titulo:'Córdoba prueba',destino:'Córdoba',nivel:'Secundaria',anio:'2028'},'activo','Activo','Córdoba prueba'],
      ['ventas','Reservas','reserva',{cliente:'Cliente ficticio',telefono:'3794000000',plazas:'2'},'confirmada','Confirmada','Cliente ficticio'],
      ['ventas','Consultas','consulta',{cliente:'Clienta ficticia',telefono:'3794000001',mensaje:'Pregunta por fechas y precio de Iguazú.'},'en_curso','En curso','Clienta ficticia'],
      ['operaciones','Proveedores','proveedor',{nombre:'Traslados ficticios',servicio:'Transporte',email:'proveedor@example.com'},'inactivo','Inactivo','Traslados ficticios']
    ];
    for (const [category,label,item,fields,state,stateLabel,name] of payloads) {
      if(item==='reserva') await page.locator('[data-admin-unit=tradicional]').click();
      const group=menu.locator('[data-admin-category='+category+']');
      if(!await group.evaluate(node=>node.open)) await group.locator('summary').click();
      await group.getByRole('link',{name:label,exact:true}).click();
      const main=page.locator('[data-business-directory]');
      await main.getByRole('heading',{name:label,exact:true}).waitFor();
      await main.getByRole('button',{name:'Crear '+item,exact:true}).click();
      const form=main.locator('[data-directory-form]');
      for (const [key,value] of Object.entries(fields)) await form.locator('[name='+key+']').fill(value);
      if(item==='reserva') await form.locator('[name=paquete_id]').selectOption(pack.id);
      await form.getByRole('button',{name:'Guardar',exact:true}).click();
      await main.getByText('Cambios guardados.',{exact:true}).waitFor();
      const row=main.getByRole('row').filter({hasText:name});
      await row.getByRole('button',{name:/Editar/}).click();
      if(item==='consulta') assert.deepEqual(await form.locator('[name=paquete_id] option').filter({hasText:/null|inactivo/}).allTextContents(),[],'una consulta sin paquete no inventa una opción');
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
    const selling=await browser.newContext();
    await login(selling,'agente1',process.env.EAA_AGENTE1_PASSWORD);
    assert.equal((await selling.request.get(base+'/api/admin/comercial/productos')).status(),200);
    assert.equal((await selling.request.post(base+'/api/admin/comercial/productos',{headers:{Origin:base},data:{}})).status(),403);
    assert.equal((await selling.request.get(directory)).status(),403);
    assert.equal(await pool.query('select 1 from pagos_manuales').then(result=>result.rows.length),0);
    console.log('ok | Producto reutilizado por Operaciones, reserva limitada a paquetes de Turismo y permisos por perfil');

    // Iguazú: cupo 2, una reserva confirmada de 2 plazas y una pendiente de 2.
    await page.goto(base+'/admin/#/admin/turismo');
    await page.locator('[data-admin-unit=tradicional][aria-current]').waitFor();
    const views=[
      ['inicio','Dashboard general',async main=>{
        const card=label=>main.locator('article').filter({hasText:label}).locator('strong');
        assert.equal(await card('Paquetes activos').innerText(),'1');
        assert.equal(await card('Reservas pendientes').innerText(),'1');
        assert.equal(await card('Plazas confirmadas').innerText(),'2');
      }],
      ['paquetes','Destinos',async main=>assert.deepEqual(
        await main.getByRole('row').filter({hasText:'Iguazú'}).getByRole('cell').allTextContents(),['Iguazú','1','2','2'])],
      ['paquetes','Disponibilidad',async main=>assert.deepEqual(
        await main.getByRole('row').filter({hasText:'Paquete ficticio Iguazú'}).getByRole('cell').allTextContents(),
        ['Paquete ficticio Iguazú','Iguazú','Disponible','2','2','2','0'])],
      ['operaciones','Próximas salidas',async main=>main.getByText('No hay paquetes activos con salida próxima.').waitFor()],
      ['reportes','Reservas',async main=>assert.deepEqual(
        await main.getByRole('row').filter({hasText:'Paquete ficticio Iguazú'}).getByRole('cell').allTextContents(),
        ['Paquete ficticio Iguazú','Iguazú','2','2'])]
    ];
    for (const [category,label,check] of views) {
      const group=menu.locator('[data-admin-category='+category+']');
      if(!await group.evaluate(node=>node.open)) await group.locator('summary').click();
      await group.getByRole('link',{name:label,exact:true}).click();
      const main=page.locator('[data-tourism-overview]');
      await main.getByRole('heading',{level:1,name:label,exact:true}).waitFor();
      await main.locator('[role=status]').waitFor({state:'detached'});
      await check(main);
      await page.setViewportSize({width:390,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' sin scroll lateral');
      await page.setViewportSize({width:1440,height:900});
    }
    console.log('ok | Dashboard, destinos, disponibilidad, próximas salidas y reporte de reservas del tradicional');

    assert.ok(process.env.E2E_XLSX_PATH,'Indicá la copia local verificada de la biblioteca existente con E2E_XLSX_PATH');
    const library='https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    await context.route(library,route=>route.fulfill({path:process.env.E2E_XLSX_PATH,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'}}));
    await page.reload();
    const report=page.locator('[data-tourism-overview]');
    await report.getByText(/^Datos al \d/).waitFor();
    const download=page.waitForEvent('download');
    await report.getByRole('button',{name:'Exportar a Excel'}).click();
    const exportFile=await download;
    assert.match(exportFile.suggestedFilename(),/^EAA_reservas_turismo_\d{4}-\d{2}-\d{2}\.xlsx$/);
    const xlsx=require(process.env.E2E_XLSX_PATH);
    const book=xlsx.read(require('node:fs').readFileSync(await exportFile.path()),{type:'buffer'});
    assert.deepEqual(book.SheetNames,['Filtros','Paquetes','Destinos']);
    assert.equal(xlsx.utils.sheet_to_json(book.Sheets.Filtros,{header:1})[1][0],'Fecha de corte');
    const [row]=xlsx.utils.sheet_to_json(book.Sheets.Paquetes);
    assert.deepEqual([row.Paquete,row.Cupo,row.Confirmadas,row.Pendientes,row.Libres],['Paquete ficticio Iguazú',2,2,2,0]);
    const {rows:[logged]}=await pool.query("select actor_username,detalle->>'reporte' as reporte from eventos_administrativos where entidad='reporte'");
    assert.deepEqual(logged,{actor_username:'admin',reporte:'turismo_reservas'});
    console.log('ok | El reporte de reservas del tradicional exporta a Excel y queda registrado');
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
