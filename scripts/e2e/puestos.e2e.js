require('../helpers/sin-secretos');
process.env.NODE_ENV='test';
process.env.DATABASE_URL='pglite-en-memoria';
process.env.EAA_POSTGRES_MIGRATION_ENABLED='true';
process.env.EAA_ADMIN_PASSWORD='Prueba-puestos-admin-42';
process.env.EAA_AGENTE1_PASSWORD='Prueba-puestos-agente1-42';
process.env.EAA_AGENTE2_PASSWORD='Prueba-puestos-agente2-42';
process.env.EAA_AGENTE3_PASSWORD='Prueba-puestos-agente3-42';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const db=require('../../lib/db');
const {createAppServer}=require('../../server');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const {seedStudentDemo}=require('../helpers/demo-estudiantil');

(async()=>{
  const pool=await crearPoolLocal();
  db.__test.setPool(pool);
  await seedStudentDemo(pool);
  for(const [username,perfil] of [['agente1','administracion'],['agente2','tesoreria'],['agente3','total']]) {
    await pool.query(`insert into admin_usuarios(username,nombre,rol,perfil_asignado) values($1,$1,'agencia',$2)
      on conflict(username) do update set perfil_asignado=excluded.perfil_asignado`,[username,perfil]);
  }
  const {rows:[lucia]}=await pool.query(`select p.id,ce.numero::text as cliente from personas per
    join clientes_estudiantiles ce on ce.persona_id=per.id join pasajeros p on p.persona_id=per.id
    where per.nombre='Lucía'`);
  const no={tiene:false,detalle:''};
  await require('../../lib/medical-record').save(lucia.id,{revision:0,consentimiento:true,datos:{grupoSanguineo:'No sé',
    cobertura:{tipo:'sin_cobertura'},contactos:[{nombre:'Contacto ficticio',parentesco:'Madre',telefono:'3795550123'}],
    alergias:no,medicacion:no,dieta:no,cirugias:no,limitaciones:no,condiciones:['asma'],vacunaAntitetanica:'no_sabe',
    autorizaciones:{atencionUrgencia:true}}},{admin:'admin'});
  await require('../../lib/contract-registry').save({id:require('node:crypto').randomUUID(),revision:0,contratoId:null,
    numero:'999901',anio:2027,colegio:'Colegio Inventado',destino:'Destino Inventado',mes:9,mesTexto:'SEP',
    localidad:'Pueblo Ficticio',vendedor:'',observaciones:'',escaneado:false},'admin');
  const {rows:[{id:contratoId}]}=await pool.query('select contrato_id as id from pasajeros where id=$1',[lucia.id]);
  const registry='/admin/atencion?vista=registro';
  const medicalTab='/admin/atencion?vista=pasajeros&id='+lucia.id+'&seccion=medica';
  const server=createAppServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  let browser;
  const failures=[];
  async function open(username) {
    const context=await browser.newContext({viewport:{width:1440,height:900}});
    await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
    const login=await context.request.post(base+'/api/admin/login',{headers:{Origin:base},
      data:{username,password:process.env['EAA_'+username.toUpperCase()+'_PASSWORD']}});
    assert.equal(login.status(),200);
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror',error=>failures.push(username+' '+error.message));
    page.on('response',response=>{
      if(response.status()>=400&&response.url().startsWith(base+'/api/')) failures.push(username+' '+response.status()+' '+response.url().slice(base.length));
    });
    return page;
  }
  const categories=async page=>{
    const items=page.locator('.admin-business-sidebar [data-admin-category]');
    await items.first().waitFor();
    return items.evaluateAll(nodes=>nodes.map(node=>node.dataset.adminCategory));
  };
  const visit=async(page,route)=>{
    await page.goto(base+'/admin/#'+route);
    await page.locator('#admin-content h1, #admin-content h2').first().waitFor();
    await page.waitForLoadState('networkidle');
    assert.ok(page.url().includes(route.split('?')[0]),'no abre '+route+' → '+page.url());
  };
  // Devuelve cuántos botones de carga ofrece el Registro y abre los precios de la fila.
  const openRegistry=async page=>{
    await visit(page,registry);
    await page.getByRole('cell',{name:'999901 2027'}).waitFor();
    const buttons=[await page.getByRole('button',{name:'Agregar fila'}).count(),await page.getByRole('button',{name:/^Editar 999901/}).count()];
    await page.getByRole('button',{name:/^Precios de 999901/}).click();
    await page.getByRole('heading',{name:/^Precios de 999901/}).waitFor();
    return buttons;
  };
  const shots=process.env.E2E_CAPTURAS;
  const shot=async(page,name)=>{if(shots) await page.screenshot({path:require('node:path').join(shots,name+'.png')});};
  try {
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});

    const office=await open('agente1');
    await office.goto(base+'/admin/');
    assert.deepEqual(await categories(office),['buscar','contratos','inscripciones','cobranza','comercial','turismo']);
    await shot(office,'administracion-menu');
    await visit(office,'/admin/atencion?vista=pasajeros');
    await office.locator('[data-at-search] input').first().fill(lucia.cliente);
    await office.keyboard.press('Enter');
    await office.getByText('Demo Villa Carlos Paz, Lucía').first().waitFor();
    for(const route of ['/admin/contratos','/admin/fichas','/admin/comercial','/admin/turismo?vista=reservas']) {
      await visit(office,route);
    }
    // Sin pantalla de Caja ni cartera: las rutas de plata la devuelven al inicio de su puesto.
    for(const route of ['/admin/caja','/admin/pagos?informe=cartera','/admin/caja?unidad=turismo']) {
      await office.goto(base+'/admin/#'+route);
      await office.waitForURL(url=>!url.hash.includes('/admin/caja')&&!url.hash.includes('/admin/pagos'));
    }
    await office.goto(base+'/admin/#/admin/atencion?vista=pasajeros');
    // La cuenta y las cuotas del pasajero sí se ven, sin turno de Caja ni formulario de cobro.
    await visit(office,'/admin/caja?id='+lucia.id);
    await office.getByRole('heading',{name:/Lucía/}).waitFor();
    assert.equal(await office.locator('form[data-collect]').count(),0);
    assert.equal(await office.getByRole('button',{name:'Abrir Caja'}).count(),0);
    assert.equal(await office.getByRole('heading',{name:'Egresos de efectivo'}).count(),0);
    await office.getByRole('heading',{name:'Últimos cobros'}).waitFor();
    await shot(office,'administracion-cuenta-del-pasajero');
    console.log('ok | Administración busca por número de cliente, ve la cuenta y no tiene Caja ni cartera');

    await visit(office,medicalTab);
    const form=office.locator('.medical-record form');
    await form.waitFor();
    assert.equal(await form.locator('input[name="condiciones"][value="asma"]').isChecked(),true);
    assert.equal(await form.locator('input[name="condiciones"][value="asma"]').isDisabled(),false);
    await form.locator('input[name="consentimiento"]').check();
    await office.getByRole('button',{name:'Guardar ficha médica'}).click();
    await office.getByText('Ficha médica guardada.').waitFor();
    await office.getByRole('link',{name:'Abrir PDF para imprimir'}).waitFor();
    console.log('ok | Administración ve y guarda la ficha médica');

    assert.deepEqual(await openRegistry(office),[1,1]);
    await office.getByText('Solo el Administrador puede cambiar precios.').waitFor();
    assert.equal(await office.getByRole('group',{name:'Cargar precios'}).count(),0);
    await shot(office,'administracion-registro-de-contratos');
    console.log('ok | Administración agrega y edita el Registro, sin cambiar precios');

    // Sin totales de plata por contrato: ni en el listado ni en la cuenta grupal.
    await visit(office,'/admin/atencion?vista=cuenta-grupal');
    await office.getByText('66727').first().waitFor();
    assert.equal(await office.getByText(/cobrado/i).count(),0,'el listado no suma lo cobrado');
    assert.equal(await office.getByText(/Pendiente ·/).count(),0);
    await shot(office,'administracion-contratos-sin-totales');
    await visit(office,'/admin/atencion?vista=cuenta-grupal&id='+contratoId);
    await office.getByRole('heading',{name:/Cuenta grupal/}).waitFor();
    await office.getByText('Cuentas confirmadas').waitFor();
    for(const text of ['Total acordado','Cobrado','Saldo pendiente','Saldo a favor']) {
      assert.equal(await office.getByText(text,{exact:true}).count(),0,text);
    }
    assert.equal(await office.getByRole('button',{name:/Exportar cuenta grupal/}).count(),0);
    await shot(office,'administracion-cuenta-grupal-sin-totales');
    // Con bajas, los importes que este perfil no recibe no se muestran como $ 0,00.
    const statementRoute='**/api/admin/atencion/contratos/'+contratoId+'/cuenta*';
    await office.route(statementRoute,async route=>{
      const response=await route.fetch();
      await route.fulfill({response,json:{...await response.json(),bajas_ejecutadas:1}});
    });
    await visit(office,'/admin/atencion?vista=cuenta-grupal');
    await visit(office,'/admin/atencion?vista=cuenta-grupal&id='+contratoId);
    const withdrawals=office.getByRole('region',{name:'Bajas y devoluciones del contrato'});
    await withdrawals.getByText('Bajas ejecutadas',{exact:true}).waitFor();
    assert.doesNotMatch(await withdrawals.innerText(),/0,00|Saldo cancelado|Devoluciones/);
    await office.unroute(statementRoute);
    for(const [route,shotName] of [['/admin/atencion?vista=mora','administracion-mora'],['/admin/atencion?vista=bajas','administracion-bajas'],['/admin/atencion?vista=refinanciaciones','administracion-refinanciaciones']]) {
      await visit(office,route);
      await shot(office,shotName);
    }
    console.log('ok | Administración no ve totales de plata en contratos, mora, bajas ni refinanciaciones');

    const cash=await open('agente2');
    await cash.goto(base+'/admin/');
    assert.deepEqual(await categories(cash),['buscar','contratos','inscripciones','caja','cobranza','precios','salidas','comercial','turismo']);
    await shot(cash,'caja-menu');
    await visit(cash,'/admin/caja');
    await cash.getByRole('button',{name:'Abrir Caja'}).click();
    await cash.getByRole('button',{name:'Guardar egreso'}).waitFor();
    await shot(cash,'caja-pantalla');
    await visit(cash,'/admin/caja?id='+lucia.id);
    await cash.locator('form[data-collect] button[type="submit"]').waitFor();
    await visit(cash,'/admin/pagos?informe=cartera');
    for(const route of ['/admin/contratos','/admin/fichas','/admin/comercial','/admin/operaciones','/admin/turismo?vista=reservas','/admin/caja?unidad=turismo']) {
      await visit(cash,route);
    }
    await visit(cash,medicalTab);
    await cash.getByRole('button',{name:'Guardar ficha médica'}).waitFor();
    assert.deepEqual(await openRegistry(cash),[1,1]);
    await cash.getByRole('group',{name:'Cargar precios'}).waitFor();
    // Configuración y supervisión no son de Caja: la ruta la devuelve a su inicio.
    await cash.goto(base+'/admin/#/admin/configuracion');
    await cash.waitForURL(url=>!url.hash.includes('/admin/configuracion'));
    console.log('ok | Caja maneja la plata y toda la administración, sin Configuración ni auditoría');

    const total=await open('agente3');
    await total.goto(base+'/admin/');
    assert.deepEqual(await categories(total),['buscar','contratos','inscripciones','caja','cobranza','precios','salidas','comercial','turismo','configuracion','actividad']);
    await shot(total,'total-menu');
    await visit(total,'/admin/caja');
    await total.getByRole('button',{name:'Guardar egreso'}).waitFor();
    for(const route of ['/admin/contratos','/admin/fichas','/admin/comercial','/admin/operaciones','/admin/turismo?vista=reservas','/admin/colegios','/admin/configuracion','/admin?vista=resumen']) {
      await visit(total,route);
    }
    await visit(total,'/admin/turismo?vista=reservas');
    // Total carga reservas: sin paquetes activos la pantalla ofrece activar uno (a Supervisión no le ofrecía nada).
    await total.getByText('Activá un paquete en el catálogo antes de crear una reserva.').waitFor();
    assert.deepEqual(await openRegistry(total),[1,1]);
    await total.getByRole('group',{name:'Cargar precios'}).waitFor();
    await visit(total,'/admin/atencion?vista=cuenta-grupal&id='+contratoId);
    await total.getByText('Total acordado',{exact:true}).waitFor();
    await total.getByRole('button',{name:/Exportar cuenta grupal/}).waitFor();
    await visit(total,'/admin/atencion?vista=pasajeros');
    await total.getByRole('link',{name:'Nueva ficha'}).filter({visible:true}).first().waitFor();
    await visit(total,'/admin/configuracion');
    await total.getByRole('link',{name:'Importaciones',exact:true}).waitFor();
    await visit(total,'/admin/configuracion?vista=auditoria&usuario=agente1');
    await total.getByRole('cell',{name:'agente1',exact:true}).first().waitFor();
    assert.equal(await total.getByRole('cell',{name:'admin',exact:true}).count(),0);
    await shot(total,'total-actividad');
    console.log('ok | Total recorre todo el panel y filtra la actividad por persona');

    assert.deepEqual(failures,[]);
    console.log('ok | sin errores de página ni respuestas rechazadas en los recorridos');
  } finally {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
