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
  for(const [username,perfil] of [['agente1','oficina'],['agente2','administracion'],['agente3','supervision']]) {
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
  try {
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});

    const office=await open('agente1');
    await office.goto(base+'/admin/');
    assert.deepEqual(await categories(office),['buscar','contratos','inscripciones','caja','comercial','turismo']);
    await visit(office,'/admin/atencion?vista=pasajeros');
    await office.locator('[data-at-search] input').first().fill(lucia.cliente);
    await office.keyboard.press('Enter');
    await office.getByText('Demo Villa Carlos Paz, Lucía').first().waitFor();
    await visit(office,'/admin/caja');
    await office.getByRole('button',{name:'Abrir Caja'}).click();
    await office.getByRole('button',{name:'Guardar egreso'}).waitFor();
    for(const route of ['/admin/contratos','/admin/fichas','/admin/comercial','/admin/turismo?vista=reservas','/admin/caja?unidad=turismo']) {
      await visit(office,route);
    }
    console.log('ok | Oficina busca por número de cliente, abre Caja y entra a todo su circuito');

    await visit(office,medicalTab);
    const form=office.locator('.medical-record form');
    await form.waitFor();
    assert.equal(await form.locator('input[name="condiciones"][value="asma"]').isChecked(),true);
    assert.equal(await form.locator('input[name="condiciones"][value="asma"]').isDisabled(),true);
    assert.equal(await office.getByRole('button',{name:'Guardar ficha médica'}).count(),0);
    assert.equal(await office.locator('input[name="consentimiento"]').count(),0);
    await office.getByRole('link',{name:'Abrir PDF para imprimir'}).waitFor();
    console.log('ok | Oficina ve la ficha médica sin poder modificarla');

    assert.deepEqual(await openRegistry(office),[1,1]);
    await office.getByText('Solo el Administrador puede cambiar precios.').waitFor();
    assert.equal(await office.getByRole('group',{name:'Cargar precios'}).count(),0);
    console.log('ok | Oficina agrega y edita el Registro, sin cambiar precios');

    const counter=await open('agente2');
    await counter.goto(base+'/admin/');
    assert.deepEqual(await categories(counter),['buscar','contratos','caja','cobranza']);
    await counter.getByText(/^Acá solo consultás/).waitFor();
    await visit(counter,'/admin/caja');
    await counter.getByRole('button',{name:'Guardar egreso'}).waitFor();
    assert.equal(await counter.getByText(/^Acá solo consultás/).count(),0,'en Caja trabaja');
    await visit(counter,'/admin/caja?id='+lucia.id);
    await counter.locator('form[data-collect] button[type="submit"]').waitFor();
    await visit(counter,'/admin/pagos?informe=cartera');
    await counter.getByText(/^Acá solo consultás/).waitFor();
    await visit(counter,'/admin/atencion?vista=cuenta-grupal');
    assert.deepEqual(await openRegistry(counter),[0,0]);
    assert.equal(await counter.getByRole('group',{name:'Cargar precios'}).count(),0);
    await visit(counter,medicalTab);
    await counter.getByText('Los datos de salud se consultan con un perfil autorizado.').waitFor();
    await counter.goto(base+'/admin/#/admin/comercial');
    // La ruta ajena vuelve al inicio del puesto.
    await counter.waitForURL(url=>!url.hash.includes('/admin/comercial'));
    console.log('ok | Administración maneja Caja y el resto lo consulta');

    const supervisor=await open('agente3');
    await supervisor.goto(base+'/admin/');
    assert.deepEqual(await categories(supervisor),['buscar','contratos','inscripciones','caja','cobranza','precios','salidas','comercial','turismo','actividad']);
    await visit(supervisor,'/admin/caja');
    await supervisor.getByRole('heading',{name:'Egresos de efectivo'}).waitFor();
    assert.equal(await supervisor.getByRole('button',{name:'Guardar egreso'}).isVisible(),false);
    for(const route of ['/admin/contratos','/admin/fichas','/admin/comercial','/admin/operaciones','/admin/turismo?vista=reservas','/admin/colegios','/admin/configuracion','/admin?vista=resumen']) {
      await visit(supervisor,route);
    }
    await visit(supervisor,'/admin/turismo?vista=reservas');
    await supervisor.getByRole('button',{name:'Filtrar'}).waitFor();
    assert.equal(await supervisor.getByRole('button',{name:'Crear reserva'}).count(),0);
    assert.deepEqual(await openRegistry(supervisor),[0,0]);
    assert.equal(await supervisor.getByRole('group',{name:'Cargar precios'}).count(),0);
    await visit(supervisor,'/admin/atencion?vista=pasajeros');
    assert.equal(await supervisor.getByRole('link',{name:'Nueva ficha'}).filter({visible:true}).count(),0);
    await visit(supervisor,'/admin/configuracion');
    assert.equal(await supervisor.getByRole('link',{name:'Importaciones',exact:true}).count(),0);
    await visit(supervisor,'/admin/configuracion?vista=auditoria&usuario=agente1');
    await supervisor.getByRole('cell',{name:'agente1',exact:true}).first().waitFor();
    assert.equal(await supervisor.getByRole('cell',{name:'admin',exact:true}).count(),0);
    console.log('ok | Supervisión recorre el panel en solo lectura y filtra la actividad por persona');

    assert.deepEqual(failures,[]);
    console.log('ok | sin errores de página ni respuestas rechazadas en los recorridos');
  } finally {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
