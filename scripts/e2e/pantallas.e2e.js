require('../helpers/sin-secretos');
// Pantallas del panel: datos al día al entrar, paquetes de Turismo y perfil Administración sin cobros.
const claves=Object.fromEntries(['admin','agente1','agente2','agente3'].map(user=>[user,'Prueba-pantallas-'+user+'-42']));
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true'});
for(const [user,clave] of Object.entries(claves)) process.env['EAA_'+user.toUpperCase()+'_PASSWORD']=clave;
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const db=require('../../lib/db');
const {createAppServer}=require('../../server');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const {seedStudentDemo}=require('../helpers/demo-estudiantil');
const fichaFicticia=require('../helpers/ficha-ficticia');

(async()=>{
  const pool=await crearPoolLocal();
  db.__test.setPool(pool);
  await seedStudentDemo(pool);
  for(const [username,perfil] of [['agente1','administracion'],['agente2','tesoreria'],['agente3','total']]) {
    await pool.query(`insert into admin_usuarios(username,nombre,rol,perfil_asignado) values($1,$1,'agencia',$2)
      on conflict(username) do update set perfil_asignado=excluded.perfil_asignado`,[username,perfil]);
  }
  const {rows:[contrato]}=await pool.query(`select c.inscripcion_codigo as codigo,g.colegio_id,g.curso,g.division,v.nivel,v.destino,v.anio,
    (select id from planes_pago where contrato_id=c.id order by cuotas limit 1) as plan
    from contratos c join grupos g on g.id=c.grupo_id join viajes v on v.id=c.viaje_id limit 1`);
  const server=createAppServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  let browser;
  const errores=[];
  const login=async(context,username)=>{
    const response=await context.request.post(base+'/api/admin/login',{headers:{Origin:base},data:{username,password:claves[username]}});
    assert.equal(response.status(),200);
  };
  const open=async username=>{
    const context=await browser.newContext({viewport:{width:1366,height:768}});
    await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
    if(username) await login(context,username);
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    page.fallos=[];
    page.on('pageerror',error=>errores.push(username+' '+error.message));
    page.on('response',response=>{
      if(response.status()>=400&&response.url().startsWith(base+'/api/')) page.fallos.push(response.status()+' '+response.url().slice(base.length));
    });
    page.on('dialog',dialog=>dialog.accept());
    return page;
  };
  const visit=async(page,route)=>{
    await page.evaluate(()=>document.querySelector('#admin-content')?.setAttribute('data-anterior',''));
    // Tras ingresar, el panel vive en /#/admin/…: las pantallas cambian sin recargar la página.
    const url=base+'/#'+route;
    if(page.url()===url) await page.reload();
    else await page.goto(url);
    await page.locator('#admin-content:not([data-anterior])').waitFor();
    await page.waitForLoadState('networkidle');
  };
  const content=page=>page.locator('#admin-content').innerText();
  const feedback=(page,kind)=>page.locator('.admin-turismo-save-feedback.is-'+kind);
  const nuevoPaquete=async(page,destino,titulo)=>{
    await page.locator('[data-admin-new]').click();
    await page.locator('[name=destino]').fill(destino);
    await page.locator('[name=titulo]').fill(titulo);
  };
  const guardar=page=>page.locator('[data-admin-guardar-viaje]').click();
  const casos=[];
  const caso=(nombre,fn)=>casos.push([nombre,fn]);
  let oficina,total;

  caso('dos paquetes seguidos se guardan sin tocar Catálogo',async()=>{
    await visit(oficina,'/admin/turismo');
    for(const nombre of ['Uno','Dos']) {
      await nuevoPaquete(oficina,'Destino '+nombre,'Paquete Inventado '+nombre);
      await guardar(oficina);
      await feedback(oficina,'ok').filter({hasText:'Cambios confirmados'}).waitFor();
    }
    const {rows}=await pool.query("select slug from viajes where categoria='turismo' order by slug");
    assert.deepEqual(rows.map(row=>row.slug),['paquete-inventado-dos','paquete-inventado-uno']);
  });

  caso('una dirección repetida nombra el campo y conserva lo escrito',async()=>{
    await visit(oficina,'/admin/turismo');
    await nuevoPaquete(oficina,'Otro destino','Paquete Inventado Uno');
    await guardar(oficina);
    await feedback(oficina,'error').filter({hasText:'URL interna'}).waitFor();
    assert.equal(await oficina.locator('[name=titulo]').inputValue(),'Paquete Inventado Uno');
  });

  caso('publicar sin éxito no deja el paquete marcado como Activo',async()=>{
    await visit(oficina,'/admin/turismo');
    await nuevoPaquete(oficina,'Destino incompleto','Paquete Incompleto');
    await oficina.locator('[data-admin-publish]').click();
    await feedback(oficina,'error').waitFor();
    assert.equal(await oficina.locator('[name=estado]:checked').inputValue(),'borrador');
  });

  caso('cambiar de pestaña conserva el paquete sin guardar',async()=>{
    await visit(oficina,'/admin/turismo');
    await nuevoPaquete(oficina,'Destino a medias','Paquete a medias');
    await oficina.getByRole('link',{name:'Reservas',exact:true}).last().click();
    await oficina.locator('[data-business-directory]').waitFor();
    await oficina.getByRole('link',{name:'Paquetes',exact:true}).click();
    assert.equal(await oficina.locator('[name=titulo]').inputValue(),'Paquete a medias');
  });

  caso('la lista de paquetes muestra el precio con formato',async()=>{
    await pool.query(`update viajes_turismo_detalle set precio_desde=150000,moneda='ARS'
      where viaje_id=(select id from viajes where slug='paquete-inventado-uno')`);
    await visit(total,'/admin/turismo');
    const text=await total.locator('.admin-turismo-list').innerText();
    assert.match(text,/\$150\.000/);
    assert.doesNotMatch(text,/150000/);
  });

  caso('Eliminar informa el resultado, también cuando no se puede',async()=>{
    await visit(total,'/admin/turismo');
    const tarjeta=titulo=>total.locator('.admin-turismo-trip-card').filter({hasText:titulo});
    await total.route('**/api/google-sheets',route=>route.request().method()==='POST'
      ?route.fulfill({status:409,json:{ok:false,error:'Tiene reservas vinculadas.'}}):route.continue());
    await tarjeta('Paquete Inventado Dos').locator('[data-admin-delete]').click();
    await feedback(total,'error').filter({hasText:'Tiene reservas vinculadas.'}).waitFor();
    assert.equal(await tarjeta('Paquete Inventado Dos').count(),1);
    await total.unroute('**/api/google-sheets');
    await tarjeta('Paquete Inventado Dos').locator('[data-admin-delete]').click();
    await feedback(total,'ok').filter({hasText:'Paquete Inventado Dos'}).waitFor();
    assert.equal(await tarjeta('Paquete Inventado Dos').count(),0);
  });

  caso('Inscripciones, Colegios, Grupos, Contratos y Turismo se actualizan al entrar',async()=>{
    for(const route of ['/admin/turismo','/admin/colegios','/admin/grupos','/admin/contratos','/admin/fichas']) await visit(total,route);
    const publico=await open();
    const alta=await publico.context().request.post(base+'/api/public/fichas',{headers:{Origin:base},data:{
      ...fichaFicticia({colegioId:contrato.colegio_id,planPagoId:contrato.plan,documento:'47770001'}),
      nivel:contrato.nivel,destino:contrato.destino.replace(' '+contrato.anio,''),anio:String(contrato.anio),grado:contrato.curso,division:contrato.division,inscripcionCodigo:contrato.codigo}});
    assert.equal(alta.status(),201,await alta.text());
    await pool.query("insert into colegios(nombre,provincia,localidad) values('Colegio Recién Cargado','Corrientes','Goya')");
    await pool.query("update viajes set titulo='Paquete Renombrado Afuera' where slug='paquete-inventado-uno'");
    await pool.query("update grupos set division='Z'");
    await pool.query("update contratos set codigo_contrato='88001'");
    const esperado={'/admin/fichas':'47770001','/admin/colegios':'Colegio Recién Cargado','/admin/turismo':'Paquete Renombrado Afuera',
      '/admin/contratos':'88001','/admin/grupos':/6°\s*Z/};
    for(const [route,text] of Object.entries(esperado)) {
      await visit(total,'/admin/atencion?vista=pasajeros');
      await visit(total,route);
      await total.locator('#admin-content').getByText(text).first().waitFor({timeout:3000}).catch(()=>assert.fail('dato viejo en '+route));
    }
  });

  caso('un paquete abierto con cambios no se pisa y el conflicto se avisa',async()=>{
    await visit(total,'/admin/turismo');
    await total.locator('.admin-turismo-trip-card').filter({hasText:'Paquete Renombrado Afuera'}).locator('[data-admin-edit]').click();
    await total.locator('[name=titulo]').fill('Mi edición sin guardar');
    await pool.query("update viajes set titulo='Cambio de otra persona' where slug='paquete-inventado-uno'");
    await visit(total,'/admin/fichas');
    await visit(total,'/admin/turismo');
    assert.equal(await total.locator('[name=titulo]').inputValue(),'Mi edición sin guardar');
    await guardar(total);
    await feedback(total,'error').waitFor();
    assert.equal((await pool.query("select titulo from viajes where slug='paquete-inventado-uno'")).rows[0].titulo,'Cambio de otra persona');
  });

  caso('un rechazo del servidor no se presenta como falla de conexión ni sigue en otra pantalla',async()=>{
    await visit(total,'/admin/colegios');
    await total.route('**/api/google-sheets',route=>route.request().method()==='POST'
      ?route.fulfill({status:403,json:{ok:false,error:'Tu perfil no puede hacer este cambio.'}}):route.continue());
    await total.locator('[data-admin-colegios-form] [name=nombre]').fill('Colegio Rechazado');
    await total.locator('[data-admin-colegios-form] button[type=submit]').click();
    await total.getByText('Tu perfil no puede hacer este cambio.').first().waitFor();
    assert.doesNotMatch(await content(total),/Revisá la conexión/);
    await total.unroute('**/api/google-sheets');
    await visit(total,'/admin/comercial?vista=productos');
    assert.doesNotMatch(await content(total),/Tu perfil no puede hacer este cambio/);
  });

  caso('Administración no ve Cobrar ni pide datos de cobros',async()=>{
    oficina.fallos.length=0;
    await visit(oficina,'/admin/turismo?vista=reservas');
    assert.equal(await oficina.getByRole('link',{name:'Cobrar',exact:true}).count(),0);
    await oficina.goto(base+'/#/admin/turismo?vista=cobranzas');
    await oficina.waitForURL(url=>!url.hash.includes('cobranzas'));
    await visit(oficina,'/admin/pasajeros');
    assert.doesNotMatch(await content(oficina),/No se pudo consultar|No se pudieron consultar|Pago pendiente/i);
    await oficina.locator('[data-admin-pasajeros-open-profile]').first().click();
    const ficha=await oficina.locator('[data-admin-pasajeros-profile]').innerText();
    assert.doesNotMatch(ficha,/No se pudo|Sin consultar|Registrar pago/);
    assert.match(ficha,/Ver cuenta y cuotas/);
    await visit(oficina,'/admin?vista=resumen');
    assert.doesNotMatch(await content(oficina),/Registrar un pago/);
    await visit(oficina,'/admin/turismo?vista=reservas');
    await oficina.locator('[data-admin-search]').click();
    await oficina.locator('[data-admin-search-dialog] input').fill('inventado');
    await oficina.keyboard.press('Enter');
    await oficina.locator('[data-search-status]').filter({hasText:/resultados/}).waitFor();
    assert.doesNotMatch(await oficina.locator('[data-search-status]').innerText(),/fallaron/);
    assert.deepEqual(oficina.fallos,[]);
  });

  caso('Caja sigue viendo Cobrar y el estado de pago',async()=>{
    const caja=await open('agente2');
    await visit(caja,'/admin/turismo?vista=cobranzas');
    await caja.getByRole('link',{name:'Cobrar',exact:true}).waitFor();
    await visit(caja,'/admin/pasajeros');
    assert.match(await content(caja),/Pago pendiente/i);
    assert.deepEqual(caja.fallos,[]);
  });

  caso('si la cuenta se abrió en otro lugar, Inscripciones lleva al ingreso con aviso',async()=>{
    await visit(total,'/admin/atencion?vista=pasajeros');
    await total.evaluate(()=>{
      window.vioCero=false;
      new MutationObserver(()=>{if(/\b0 \/ 0 fichas|Revisá la conexión/.test(document.body.innerText)) sessionStorage.setItem('vio-cero','1');})
        .observe(document.body,{childList:true,subtree:true});
    });
    await login(await browser.newContext(),'agente3');
    await total.locator('[data-admin-category=inscripciones] a').first().click();
    await total.getByRole('button',{name:'Ingresar al panel',exact:true}).waitFor();
    await total.getByText(/Tu sesión terminó/).waitFor();
    assert.equal(await total.getByText(/El último cambio no se guardó/).count(),0);
    assert.equal(await total.evaluate(()=>sessionStorage.getItem('vio-cero')),null);
  });

  let fallas=0;
  try {
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
    oficina=await open('agente1');
    total=await open('agente3');
    for(const [nombre,fn] of casos) {
      try { await fn(); console.log('ok | '+nombre); }
      catch(error) { fallas++; console.error('FALLA | '+nombre+'\n'+error.message); }
    }
    assert.deepEqual(errores,[]);
    assert.equal(fallas,0,fallas+' casos con falla');
  } finally {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
