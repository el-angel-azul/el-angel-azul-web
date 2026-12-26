// Revisión manual del espacio de trabajo. Solo servidor propio y PGlite en memoria.
// PLAYWRIGHT_PATH=<ruta a playwright> PLAYWRIGHT_CHANNEL=chrome node scripts/e2e/admin-workspace.e2e.js
require('../helpers/sin-secretos');
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'pglite-en-memoria';
process.env.EAA_POSTGRES_MIGRATION_ENABLED = 'true';
process.env.EAA_ADMIN_PASSWORD = 'Prueba-local-admin-42';
process.env.EAA_AGENTE1_PASSWORD = 'Prueba-local-agencia-42';
process.env.EAA_AGENTE2_PASSWORD = 'Prueba-local-menu-caja-42';
process.env.EAA_AGENTE3_PASSWORD = 'Prueba-local-menu-ventas-42';
process.env.EAA_CAJA_USERS = 'agente2';
process.env.EAA_VENTAS_USERS = 'agente3';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const { crearPoolLocal } = require('../helpers/pglite-pool');
const db = require('../../lib/db');
const { createAppServer } = require('../../server');
let pool, server, browser, base;
const results = [];
const FIRMA = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const routes = ['', 'colegios', 'pasajeros', 'pagos', 'grupos', 'contratos', 'fichas', 'turismo', 'configuracion'];
const widths = process.env.E2E_WIDTHS ? process.env.E2E_WIDTHS.split(',').map(Number) : [1920, 1440, 1024, 768, 390, 320];
async function caso(name, run) {
  try { await run(); results.push(['ok',name]); }
  catch(e) { results.push(['FALLA',name,e.message.replace(/\s+/g,' ')]); }
  console.log(results.at(-1).join(' | '));
}
async function auth(context, agencia = false) {
  const r = await context.request.post(base+'/api/admin/login', {headers:{Origin:base}, data:{username:agencia?'agente1':'admin',password:agencia?process.env.EAA_AGENTE1_PASSWORD:process.env.EAA_ADMIN_PASSWORD}});
  assert.equal(r.status(),200);
}
async function save(context, sheet, row) {
  const r = await context.request.post(base+'/api/google-sheets',{headers:{Origin:base},data:{sheet,rows:[row],expectedVersions:{[row.id]:null}}});
  assert.equal(r.status(),200,await r.text());
}
async function seed(context) {
  const colegio=(await pool.query("insert into colegios (nombre,provincia,localidad) values ('Escuela Normal de Prueba con Nombre Extenso','Corrientes','Goya') returning id")).rows[0].id;
  await save(context,'GRUPOS',{id:'grupo-ui',colegio_id:colegio,nivel:'Secundaria',viaje:'Bariloche 2027',curso:'5°',division:'B',estado:'Activo'});
  await save(context,'CONTRATOS',{id:'contrato-ui',grupo_id:'grupo-ui',codigo_contrato:'UI-001',estado:'Activo'});
  const plan='11111111-2222-4333-8444-555555555555';
  await save(context,'PLANES_PAGO',{id:plan,contrato_id:'contrato-ui',nombre:'12 cuotas mensuales',cuotas:'12',activo:'TRUE'});
  await save(context,'PASAJEROS',{id:'pasajero-ui',grupo_id:'grupo-ui',contrato_id:'contrato-ui',dni:'45111222',nombre:'José María',apellido:'Fernández de los Ángeles',nacimiento:'2009-03-14',responsable_nombre:'María',responsable_apellido:'Fernández',responsable_dni:'12345678',responsable_telefono:'3794123456',responsable_email:'responsable-de-prueba@example.com',responsable_cuil_cuit:'20123456786',vinculo:'Madre',plan_pago_id:plan,estado:'Activo'});
  await save(context,'TURISMO',{id:'turismo-ui',slug:'viaje-de-prueba-ui',titulo:'Escapada a Bariloche de prueba',destino:'Bariloche',estado:'borrador'});
  const r=await context.request.post(base+'/api/public/fichas',{headers:{Origin:base},data:{colegioId:colegio,nivel:'Secundaria',destino:'Bariloche',anio:'2027',grado:'5°',division:'B',planPagoId:plan,pasajeroNombre:'Lucía',pasajeroApellido:'González de Prueba',pasajeroTipoDocumento:'DNI',pasajeroNumeroDocumento:'45222333',pasajeroNacimiento:'2009-03-14',pasajeroSexo:'Femenino',responsableNombre:'María',responsableApellido:'Núñez',responsableTipoDocumento:'DNI',responsableNumeroDocumento:'12345678',responsableNacimiento:'1980-05-02',responsableParentesco:'Madre',responsableCuilCuit:'20123456786',responsableEmail:'familia@example.com',responsableCelular:'3794123456',domicilioCalle:'San Martín',domicilioNumero:'123',domicilioLocalidad:'Goya',domicilioProvincia:'Corrientes',domicilioCodigoPostal:'3450',aceptaCondiciones:true,firma:FIRMA}});
  assert.equal(r.status(),201,await r.text());
}
async function checkLayout(page, width) {
  // Algunas rutas (Pasajeros) vuelven a dibujar el shell al recibir datos: si el nodo medido
  // quedó desconectado mide 0×0, así que se vuelve a resolver hasta medir uno conectado.
  let data;
  for(const limit=Date.now()+5000;;) {
    data=await measureLayout(page);
    if(data.connected||Date.now()>limit) break;
  }
  assert.ok(data.connected,'El panel se siguió redibujando durante 5 s');
  assert.ok(data.scroll<=data.viewport+1,JSON.stringify(data));
  assert.deepEqual(data.small,[],'Botones de menos de 44px');
  assert.deepEqual(data.cut,[],'Texto cortado dentro del botón');
  assert.deepEqual(data.metrics,[],'Importes cortados en el resumen');
  if(width>=1440) assert.ok(data.main>width*.7,'El contenido no aprovecha el ancho '+JSON.stringify({main:data.main,outer:data.outer,viewport:data.viewport}));
}
function measureLayout(page) {
  return page.locator('.admin-layout').evaluate(el=>{
    const visible=n=>n.getClientRects().length>0;
    const buttons=[...el.querySelectorAll('button')].filter(visible);
    const small=buttons.filter(b=>b.getBoundingClientRect().height<43.5).map(b=>b.textContent.trim());
    const cut=buttons.filter(b=>b.scrollWidth>b.clientWidth+2).map(b=>b.textContent.trim());
    const metrics=[...el.querySelectorAll('.admin-payment-dashboard strong')].filter(visible).filter(n=>n.scrollWidth>n.clientWidth+2).map(n=>n.textContent.trim());
    const outer=el.getBoundingClientRect();
    const main=el.querySelector('.admin-main').getBoundingClientRect();
    return {connected:el.isConnected,viewport:innerWidth,scroll:document.documentElement.scrollWidth,small,cut,metrics,main:main.width,outer:outer.width};
  });
}
async function capture(page,name) {
  if(!process.env.E2E_SCREENSHOTS) return;
  fs.mkdirSync(process.env.E2E_SCREENSHOTS,{recursive:true});
  await page.screenshot({path:path.join(process.env.E2E_SCREENSHOTS,name+'.png'),fullPage:false});
}
(async()=>{
  pool=await crearPoolLocal();db.__test.setPool(pool);
  server=createAppServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  base='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch(process.env.PLAYWRIGHT_CHANNEL?{channel:process.env.PLAYWRIGHT_CHANNEL}:{});
  const loginContext=await browser.newContext();
  await loginContext.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
  const loginPage=await loginContext.newPage();
  loginPage.setDefaultTimeout(8000);
  for(const width of [1440,1158,390,320]) await caso(`${width}px: acceso completo, logo, campos y botones`,async()=>{
    await loginPage.setViewportSize({width,height:900});
    await loginPage.goto(base+'/#/admin');
    await loginPage.locator('[data-admin-login-form]').waitFor();
    assert.equal(await loginPage.locator('.admin-login-logo-link img').getAttribute('src'),'assets/img/logo-completo-azul.svg');
    const highlights=await loginPage.locator('.admin-login-highlights > span').allTextContents();
    for(const label of ['Inscripciones','Colegios y grupos','Pasajeros','Pagos','Turismo web','Configuración']) {
      assert.ok(highlights.some(text=>text.trim()===label),label);
    }
    assert.equal(new Set(highlights).size,highlights.length);
    const geometry=await loginPage.locator('.admin-login-card').evaluate(el=>({width:el.getBoundingClientRect().width,scroll:document.documentElement.scrollWidth,viewport:innerWidth,small:[...el.querySelectorAll('button,input')].filter(n=>n.getBoundingClientRect().height<44).length}));
    assert.ok(geometry.scroll<=geometry.viewport+1,JSON.stringify(geometry));
    assert.equal(geometry.small,0);
    if(width>=1158) assert.ok(geometry.width>=width-70,'Acceso demasiado estrecho');
    if(width===1158) await capture(loginPage,'acceso-completo');
  });
  await caso('Acceso: mostrar contraseña y entrar al panel completo',async()=>{
    await loginPage.setViewportSize({width:1440,height:900});
    await loginPage.locator('[name="usuario"]').fill('admin');
    await loginPage.locator('[name="password"]').fill(process.env.EAA_ADMIN_PASSWORD);
    await loginPage.locator('[data-admin-password-toggle]').click();
    assert.equal(await loginPage.locator('[name="password"]').getAttribute('type'),'text');
    assert.equal(await loginPage.locator('[data-admin-password-toggle]').getAttribute('aria-label'),'Ocultar contraseña');
    assert.equal(await loginPage.locator('.admin-password-eye-slash').isVisible(),true);
    await loginPage.locator('[data-admin-password-toggle]').click();
    assert.equal(await loginPage.locator('[name="password"]').getAttribute('type'),'password');
    assert.equal(await loginPage.locator('.admin-password-eye-slash').isVisible(),false);
    await loginPage.route('**/api/admin/login',async route=>{await new Promise(r=>setTimeout(r,500));await route.continue();});
    await loginPage.locator('[type="submit"]').click();
    assert.equal(await loginPage.locator('[type="submit"]').isDisabled(),true);
    assert.equal(await loginPage.locator('[data-admin-password-toggle]').isEnabled(),true);
    await loginPage.locator('.admin-main').waitFor();
    await loginPage.waitForURL('**/#/admin/atencion?vista=pasajeros');
    const links=await loginPage.locator('.admin-sidebar nav a').evaluateAll(anchors=>anchors.map(a=>new URL(a.href).hash));
    assert.deepEqual(links,['atencion?vista=pasajeros','atencion?vista=cuenta-grupal','atencion?vista=registro','fichas','caja','atencion?vista=mora',
      'pagos?informe=cartera','colegios','comercial?vista=productos','operaciones','turismo?vista=cobranzas','configuracion'].map(route=>'#/admin/'+route));
    assert.equal(await loginPage.locator('.admin-sidebar details[open]').count(),0);
  });
  await caso('Inicio abre directamente el informe de cierres de Caja',async()=>{
    await loginPage.goto(base+'/admin/#/admin?vista=resumen');
    await loginPage.getByRole('link',{name:'Informe de cierres de Caja',exact:true}).click();
    const history=loginPage.locator('[data-cash-history][open]');
    await history.getByRole('button',{name:'Buscar cierres'}).waitFor();
    await history.getByText('No hay cierres para estas fechas.').waitFor();
  });
  await caso('Menú: entradas cortas, inicio en el buscador, pestañas y estado persistente',async()=>{
    const menu=loginPage.locator('.admin-business-sidebar');
    const entry=id=>menu.locator('[data-admin-category="'+id+'"]');
    await loginPage.goto(base+'/admin/');
    await loginPage.waitForURL('**/#/admin/atencion?vista=pasajeros');
    await entry('buscar').locator('a[aria-current=page]').waitFor();
    assert.equal(await loginPage.locator('.admin-unit-nav').count(),0);
    const group=entry('cobranza');
    await group.locator('summary').click();
    const portfolio=group.getByRole('link',{name:'Cartera',exact:true});
    await portfolio.click();
    await loginPage.getByRole('heading',{name:'Cartera estudiantil'}).waitFor();
    assert.equal(await portfolio.getAttribute('aria-current'),'page');
    assert.equal(await loginPage.getByRole('navigation',{name:'Ruta de navegación'}).count(),0);
    await loginPage.reload();
    await portfolio.waitFor();
    assert.equal(await group.evaluate(el=>el.open),true);
    await entry('turismo').locator('a').click();
    const tabs=loginPage.getByRole('navigation',{name:'Secciones de Turismo',exact:true});
    await loginPage.getByRole('heading',{name:'Cobranzas de Turismo'}).waitFor();
    assert.deepEqual(await tabs.getByRole('link').allTextContents(),['Cobrar','Reservas','Paquetes']);
    await tabs.getByRole('link',{name:'Reservas',exact:true}).click();
    await loginPage.waitForURL('**/#/admin/turismo?vista=reservas');
    await tabs.locator('[aria-current=page]').filter({hasText:'Reservas'}).waitFor();
    await entry('turismo').locator('a[aria-current=page]').waitFor();
    await entry('configuracion').locator('a').click();
    await loginPage.getByRole('navigation',{name:'Secciones de Configuración'}).getByRole('link',{name:'Cuentas y perfiles',exact:true}).click();
    await loginPage.getByRole('heading',{name:'Cuentas y perfiles'}).waitFor();
    await loginPage.locator('.admin-shell-brand').click();
    await loginPage.waitForURL('**/#/admin/atencion?vista=pasajeros');
    const toggle=menu.getByRole('button',{name:'Menú lateral'});
    await toggle.click();
    await loginPage.reload();
    await toggle.waitFor();
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    await toggle.click();
  });
  await loginContext.close();
  await caso('Perfiles: Caja y Ventas ven solo las entradas de su puesto',async()=>{
    for (const [username,role,categories] of [
      ['agente2','caja',['caja','turismo']], ['agente3','vendedor',['comercial']]
    ]) {
      const account=await browser.newContext();
      try {
        const login=await account.request.post(base+'/api/admin/login',{headers:{Origin:base},
          data:{username,password:process.env[username==='agente2'?'EAA_AGENTE2_PASSWORD':'EAA_AGENTE3_PASSWORD']}});
        assert.equal(login.status(),200);
        const profile=await account.newPage();
        await profile.goto(base+'/admin/#/admin?vista=resumen');
        const menu=profile.locator('.admin-business-sidebar');
        await menu.waitFor();
        assert.deepEqual(await menu.locator('[data-admin-category]').evaluateAll(nodes=>nodes.map(x=>x.dataset.adminCategory)),categories);
        if (role==='caja') {
          await menu.locator('[data-admin-category="turismo"] a').click();
          await profile.waitForURL('**/#/admin/caja?unidad=turismo');
          await menu.locator('[data-admin-category="turismo"] a[aria-current=page]').waitFor();
          await profile.locator('[data-tourism-payment]').waitFor();
        } else {
          assert.equal(await menu.locator('[data-admin-category="configuracion"]').count(),0);
          await profile.goto(base+'/admin/#/admin/caja');
          await profile.waitForURL('**/#/admin/comercial');
          await profile.getByRole('heading',{name:'Comercial estudiantil'}).waitFor();
          assert.equal(await profile.locator('[data-cash-desk]').count(),0);
          await profile.goto(base+'/admin/#/admin/turismo?seccion=reservas');
          await profile.waitForURL('**/#/admin/comercial');
          await profile.getByRole('heading',{name:'Comercial estudiantil'}).waitFor();
        }
      } finally { await account.close(); }
    }
  });
  const context=await browser.newContext();
  await context.route('**/*',async route=>{
    try {
      if(new URL(route.request().url()).origin===base) await route.continue();
      else await route.abort();
    } catch(error) {
      // Chromium puede resolver una petición interceptada al recargar la página.
      if(!/Route is already handled!$/.test(error.message)) throw error;
    }
  });
  await auth(context);await seed(context);
  const page=await context.newPage();page.setDefaultTimeout(8000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await caso('Los catálogos aíslan cada unidad y comparten solo los productos mixtos',async()=>{
    const {rows:trips}=await pool.query(`insert into viajes(categoria,titulo,destino,estado)
      values ('estudiantil','Solo estudiantil ficticio','Sur','activo'),
        ('turismo','Solo tradicional ficticio','Norte','activo'),
        ('mixto','Producto mixto ficticio','Centro','activo')
      returning id,categoria`);
    try {
      const academic=await context.request.get(base+'/api/admin/comercial/productos');
      const traditional=await context.request.get(base+'/api/admin/turismo/reservas');
      assert.equal(academic.status(),200);
      assert.equal(traditional.status(),200);
      const academicIds=new Set((await academic.json()).rows.map(row=>row.id));
      const traditionalIds=new Set((await traditional.json()).options.map(row=>row.id));
      for (const trip of trips) {
        assert.equal(academicIds.has(trip.id),trip.categoria!=='turismo');
        assert.equal(traditionalIds.has(trip.id),trip.categoria!=='estudiantil');
      }
    } finally {
      await pool.query('delete from viajes where id=any($1::uuid[])',[trips.map(trip=>trip.id)]);
    }
  });
  await caso('Móvil: abrir Caja por teclado mueve el foco al contenido y pliega el menú',async()=>{
    await page.setViewportSize({width:390,height:844});
    await page.goto(base+'/admin/#/admin?vista=resumen');
    const menu=page.locator('.admin-business-sidebar');
    const toggle=menu.getByRole('button',{name:'Menú lateral'});
    await toggle.waitFor();
    if (await toggle.getAttribute('aria-expanded')==='false') await toggle.click();
    await menu.locator('[data-admin-category="caja"] a').press('Enter');
    await page.getByRole('heading',{name:'Buscar pasajero para cobrar'}).waitFor();
    await page.locator('.admin-main:focus').waitFor();
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    assert.equal(await page.getByRole('main').count(),1);
  });

  await caso('Un catálogo demorado no reemplaza el tablero de la otra unidad',async()=>{
    await page.setViewportSize({width:1440,height:900});
    let reached, resume;
    const waiting=new Promise(resolve=>{reached=resolve;});
    const delayed=new Promise(resolve=>{resume=resolve;});
    const sheet=url=>url.pathname==='/api/google-sheets'&&url.searchParams.get('sheet')==='TURISMO';
    const intercept=async route=>{reached();await delayed;await route.continue();};
    await page.route(sheet,intercept);
    try {
      await page.goto(base+'/admin/#/admin/turismo');
      await Promise.race([waiting,page.waitForTimeout(3000).then(()=>{throw new Error('No comenzó la lectura de Turismo.');})]);
      await page.evaluate(()=>{location.hash='/admin?vista=resumen';});
      await page.getByRole('heading',{name:'Inicio estudiantil'}).waitFor();
      const response=page.waitForResponse(r=>sheet(new URL(r.url())));
      resume();
      await response;
      await page.waitForLoadState('networkidle');
      assert.equal(await page.getByRole('heading',{name:'Inicio estudiantil'}).count(),1);
      assert.equal(await page.locator('[data-admin-category="turismo"] [aria-current]').count(),0);
    } finally {resume();await page.unroute(sheet,intercept);}
  });

  await caso('Filtrar desde el menú conserva la sección activa y el destino',async()=>{
    const paths=[
      ['/admin/atencion?vista=pasajeros&seccion=cuenta','Buscar','cuenta','Buscar cliente'],
      ['/admin/atencion?vista=cuenta-grupal&seccion=liberados','Filtrar','liberados','Contratos'],
      ['/admin/comercial?vista=reportes&seccion=vendedores','Filtrar','vendedores'],
      ['/admin/operaciones?seccion=reporte','Filtrar','reporte','Salidas'],
      ['/admin/caja?seccion=rehabilitaciones','Buscar','rehabilitaciones','Caja']
    ];
    for (const [route,button,section,label] of paths){
      await page.evaluate(()=>document.querySelector('.admin-layout')?.setAttribute('data-ruta-anterior',''));
      await page.goto(base+'/admin/#'+route);
      const main=page.locator('.admin-layout:not([data-ruta-anterior]) .admin-main');
      const activeLink=page.locator('.admin-category-nav a[aria-current=page]').filter({hasText:label});
      if(label) await activeLink.waitFor({state:'attached'});
      await main.locator('input[name=q]').first().fill('Prueba');
      await main.getByRole('button',{name:button,exact:true}).first().click();
      await page.waitForURL(url=>url.hash.includes('q=Prueba')).catch(error=>{throw new Error(route+' · '+error.message);});
      assert.equal(new URLSearchParams(page.url().split('?').at(-1)).get('seccion'),section);
      if(label) await activeLink.waitFor({state:'attached'});
    }
  });

  for(const width of widths) {
    await page.setViewportSize({width,height:960});
    for(const route of routes) await caso(`${width}px: ${route||'resumen'}`,async()=>{
      const destination=base+'/#/admin'+(route?'/'+route:'?vista=resumen');
      if(page.url()!==destination) {
        // Durante la carga de la nueva ruta, el panel anterior sigue visible.
        await page.evaluate(()=>document.querySelector('.admin-layout')?.setAttribute('data-ruta-anterior',''));
        await page.goto(destination);
        await page.locator('.admin-layout:not([data-ruta-anterior]) .admin-main').waitFor();
      } else {
        await page.locator('.admin-main').waitFor();
      }
      if(route==='colegios') await page.locator('.admin-colegios-table tbody tr').first().waitFor();
      if(route==='pasajeros') await page.locator('[data-admin-pasajeros-results] tr').first().waitFor();
      await checkLayout(page,width);
      if(width<=900){
        assert.equal(await page.locator('.admin-sidebar nav').isVisible(),false);
        await page.locator('[data-admin-nav-toggle]').click();
        await page.locator('.admin-sidebar nav').waitFor();
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('.admin-sidebar nav').isVisible(),false);
      }
      if(width>=1440&&route==='colegios') assert.equal(await page.locator('.admin-pasajeros-table-wrap').evaluate(e=>e.scrollWidth>e.clientWidth+1),false,'Colegios requiere scroll en escritorio');
      if(['colegios','pagos','pasajeros'].includes(route)&&[1440,390].includes(width)) await capture(page,`${route}-${width}`);
    });
  }
  await page.setViewportSize({width:1440,height:960});
  await caso('Colegios: editar, guardar y cancelar conservan la tabla y el estado',async()=>{
    await page.goto(base+'/#/admin/colegios');
    await page.locator('[data-admin-colegios-editar]').first().click();
    const field=page.locator('[data-admin-colegios-form] [name="nombre"]');
    await field.fill('Colegio editado en prueba local');
    await page.locator('[data-admin-colegios-form] button[type="submit"]').click();
    await page.locator('[data-admin-colegios-status]').waitFor();
    assert.match(await page.locator('.admin-colegios-table').innerText(),/Colegio editado en prueba local/);
    await page.locator('[data-admin-colegios-editar]').first().click();
    await page.locator('[data-admin-colegios-cancelar]').click();
    assert.equal(await page.locator('[data-admin-colegios-cancelar]').count(),0);
  });
  await caso('Contratos: editar y cerrar conserva el registro',async()=>{
    await page.goto(base+'/#/admin/contratos');
    await page.locator('[data-admin-contrato-edit]').first().click();
    await page.locator('.admin-contrato-modal').waitFor();await checkLayout(page,1440);
    await capture(page,'contrato-modal');
    await page.locator('[data-admin-contrato-edit-cancel]').first().click();
  });
  await caso('Contratos: un grupo sin contrato figura «Sin cargar» y no consulta datos que no existen',async()=>{
    const {rows:[group]}=await pool.query(`insert into grupos(legacy_id,viaje_id,colegio_id,curso,division)
      select 'grupo-sin-contrato-ui',viaje_id,colegio_id,'5°','Z' from grupos where legacy_id='grupo-ui' returning id`);
    const missing=[];
    const listen=response=>{ if(response.status()===404) missing.push(response.url()); };
    page.on('response',listen);
    await page.goto(base+'/#/admin/contratos');await page.reload();
    const row=page.getByRole('row').filter({hasText:'grupo-sin-contrato-ui'});
    await row.getByText('Sin cargar',{exact:true}).waitFor();
    await row.getByText('Sin código',{exact:true}).waitFor();
    await page.getByText('Grupos sin contrato: 1',{exact:true}).waitFor();
    await page.getByText('Códigos duplicados: 0',{exact:true}).waitFor();
    await row.locator('[data-admin-contrato-edit]').click();
    await page.getByText(/Guardá el contrato para cargar sus documentos/).waitFor();
    assert.equal(await page.locator('[data-admin-contrato-edit-form] [name="estado"]').inputValue(),'Activo');
    await page.waitForLoadState('networkidle');
    await page.locator('[data-admin-contrato-edit-cancel]').first().click();
    await row.getByText('Sin cargar',{exact:true}).waitFor();
    page.off('response',listen);
    assert.deepEqual(missing,[]);
    await pool.query('delete from grupos where id=$1',[group.id]);
    await page.reload();
  });
  await caso('Pasajeros: cargar/cancelar y filtrar no pierden la fila',async()=>{
    await page.goto(base+'/#/admin/pasajeros');
    await page.locator('[data-admin-pasajeros-open-form]').click();
    await page.locator('[data-admin-pasajeros-form]').waitFor();await checkLayout(page,1440);
    await page.locator('[data-admin-pasajeros-cancel]').first().click();
    await page.locator('[data-admin-pasajeros-search]').fill('Fernández');
    assert.match(await page.locator('[data-admin-pasajeros-results]').innerText(),/José/);
    await page.locator('[data-admin-pasajeros-clear-filters]').click();
  });
  await caso('Pagos: importe argentino, error de red, reintento sin duplicación y ficha conectada',async()=>{
    await page.goto(base+'/#/admin/pagos');
    const form=page.locator('[data-payment-form]');await form.waitFor();
    await form.locator('[name="pasajeroId"]').selectOption({index:1});
    const paymentPassenger=await form.locator('[name="pasajeroId"]').inputValue();
    await form.locator('[name="monto"]').fill('12.500,50');
    await form.locator('[name="medio"]').selectOption('transferencia');
    await form.locator('[name="concepto"]').fill('Cuota de prueba');
    await form.locator('[name="referencia"]').fill('REF-UI-001');
    let posts=0;
    await page.route('**/api/admin/pagos',async route=>{
      if(route.request().method()!=='POST')return route.continue();
      posts++;await route.fetch();await route.abort('failed');
    });
    await form.locator('[type="submit"]').click();
    await page.locator('[data-payment-error]').filter({hasText:/No se pudo|Failed|fetch/i}).waitFor();
    assert.equal(await form.locator('[name="monto"]').inputValue(),'12.500,50');
    assert.equal(posts,1);
    await page.unroute('**/api/admin/pagos');
    await form.locator('[type="submit"]').click();
    await page.getByRole('status').filter({hasText:'Pago guardado'}).waitFor();
    const payments=await (await context.request.get(base+'/api/admin/pagos')).json();
    assert.equal(payments.pagos.length,1);assert.equal(Number(payments.pagos[0].monto_centavos),1250050);
    assert.equal(payments.pagos[0].caja_sesion_id,null);
    await page.getByRole('row').filter({hasText:'REF-UI-001'}).getByText('Registro sin turno de Caja',{exact:true}).waitFor();
    assert.match(await page.locator('.admin-payment-dashboard').innerText(),/12\.500,50/);
    const dashboard=page.locator('.admin-payment-dashboard');
    await dashboard.getByText(/Sin turno:.*12\.500,50/).waitFor();
    await dashboard.getByText(/En turnos de Caja:.*0,00/).waitFor();
    await page.reload();await page.locator('[data-payment-profile]').first().click();
    await page.getByRole('link',{name:'Consultar chequera y pagos'}).click();
    const paymentHistory=page.getByRole('row').filter({hasText:'Cuota de prueba'});
    await paymentHistory.getByText(/12\.500,50/).waitFor();
    await page.getByRole('link',{name:'Abrir en Caja'}).click();
    await page.locator('[data-cash-client]').getByRole('heading',{level:1}).waitFor();
    const {rows:[paymentRow]}=await pool.query('select pasajero_id from pagos_manuales limit 1');
    assert.equal(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('id'),paymentRow.pasajero_id);
  });
  await caso('Pagos: búsqueda, anulación con motivo y totales actualizados',async()=>{
    await page.goto(base+'/#/admin/pagos');await page.locator('[data-payment-search-form]').waitFor();
    await page.locator('[name="buscar"]').fill('REF-UI-001');
    await page.locator('[data-payment-search-form] button').click();
    assert.equal(await page.locator('[data-payment-annul]').count(),1);
    await page.locator('[data-payment-annul]').click();
    await page.locator('[name="motivo"]').fill('Transferencia devuelta de prueba');
    await page.locator('[data-payment-annul-form] [type="submit"]').click();
    await page.getByRole('status').filter({hasText:'Pago anulado'}).waitFor();
    assert.equal(await page.locator('[data-payment-annul]').count(),0);
    assert.match(await page.locator('.admin-payment-ledger').innerText(),/Transferencia devuelta de prueba/);
    assert.match(await page.locator('.admin-payment-dashboard strong').first().innerText(),/0,00/);
    assert.equal(await page.locator('.admin-payment-dashboard').getByText(/Sin turno:/).count(),0);
    await capture(page,'pagos-historial');
    const ledger=await (await context.request.get(base+'/api/admin/pagos')).json();
    assert.equal(ledger.pagos.length,1);assert.equal(ledger.pagos[0].estado,'anulado');
    assert.equal(Number(ledger.pagos[0].monto_centavos),1250050);
  });
  await caso('Pagos: base sin migración informa el problema y permite reintentar',async()=>{
    await page.route('**/api/admin/pagos',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({ok:false,error:'El registro manual de pagos todavía no está habilitado en esta base.'})}));
    const destination=base+'/#/admin/pagos';
    if(page.url()===destination) await page.reload();
    else await page.goto(destination);
    await page.locator('[data-payment-retry]').waitFor();
    assert.equal(await page.locator('[data-payment-form]').count(),0);
    assert.equal(await page.locator('.admin-payment-dashboard').count(),0);
    await page.unroute('**/api/admin/pagos');
    await page.locator('[data-payment-retry]').click();await page.locator('[data-payment-form]').waitFor();
  });
  await caso('Contratos: error al guardar conserva el formulario y su borrador',async()=>{
    await page.goto(base+'/#/admin/contratos');await page.locator('[data-admin-contrato-edit]').first().click();
    const form=page.locator('[data-admin-contrato-edit-form]');
    await form.locator('[name="observaciones"]').fill('Observación de prueba que debe conservarse');
    await page.route('**/api/google-sheets',route=>route.request().method()==='POST'?route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({ok:false,error:'Fallo simulado de guardado'})}):route.continue());
    await form.locator('[type="submit"]').click();
    await page.getByText(/No se pudo guardar/).first().waitFor();
    assert.equal(await form.locator('[name="observaciones"]').inputValue(),'Observación de prueba que debe conservarse');
    await page.unroute('**/api/google-sheets');
    const responsePromise=page.waitForResponse(r=>r.url()===base+'/api/google-sheets'&&r.request().method()==='POST');
    await form.locator('[type="submit"]').click();
    const response=await responsePromise;assert.equal(response.status(),200,await response.text());
    await form.waitFor({state:'detached'});
    const rows=await (await context.request.get(base+'/api/google-sheets?sheet=CONTRATOS')).json();
    assert.match(JSON.stringify(rows),/Observación de prueba que debe conservarse/);
  });
  await caso('Pasajeros: error de guardado conserva la edición y permite corregirla',async()=>{
    await page.goto(base+'/#/admin/pasajeros');
    await page.locator('[data-admin-pasajeros-open-profile]').first().click();
    await page.locator('[data-admin-pasajeros-open-edit]').click();
    const form=page.locator('[data-admin-pasajeros-edit-form]');
    await form.locator('[name="telefono"]').fill('3794999999');
    await page.route('**/api/google-sheets',route=>route.request().method()==='POST'?route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({ok:false,error:'Fallo simulado de guardado'})}):route.continue());
    await form.locator('[type="submit"]').click();
    await page.getByText(/No se pudo guardar/).first().waitFor();
    assert.equal(await form.locator('[name="telefono"]').inputValue(),'3794999999');
    await page.unroute('**/api/google-sheets');
    const responsePromise=page.waitForResponse(r=>r.url()===base+'/api/google-sheets'&&r.request().method()==='POST');
    await form.locator('[type="submit"]').click();
    const response=await responsePromise;assert.equal(response.status(),200,await response.text());
    await form.waitFor({state:'detached'});
    const rows=await (await context.request.get(base+'/api/google-sheets?sheet=PASAJEROS')).json();
    assert.match(JSON.stringify(rows),/3794999999/);
  });
  await caso('Fichas y Turismo: controles de revisión y editor accesibles',async()=>{
    await page.goto(base+'/#/admin/fichas');
    await page.locator('[data-ficha-select]').first().click();
    await page.locator('.admin-fichas-detail').waitFor();await checkLayout(page,1440);
    const attentionLink=page.getByRole('link',{name:'Revisar en Atención'});
    assert.match(await attentionLink.getAttribute('href'),/\/admin\/\#\/admin\/atencion\?vista=fichas&id=[a-f0-9-]{36}$/);
    await capture(page,'ficha-detalle');
    await attentionLink.click();
    await page.getByRole('heading',{name:'Datos del pasajero'}).waitFor();
    await page.goto(base+'/#/admin/turismo');
    await page.locator('[data-admin-new]').click();
    await page.locator('[data-admin-turismo-editor]').waitFor();await checkLayout(page,1440);
    await capture(page,'turismo-editor');
  });
  await caso('Ficha sin precio: no se aprueba; una aprobación anterior incompleta se completa sin duplicar',async()=>{
    await page.goto(base+'/#/admin/fichas');await page.reload();
    await page.locator('[data-ficha-select]').first().click();
    // «Ver ficha» deja el detalle a la vista y el foco en su título (ISSUE-003: antes el detalle quedaba fuera de pantalla).
    const detalle=page.locator('[data-admin-fichas-detail]');
    await detalle.waitFor();
    const altoVentana=page.viewportSize().height;
    const arriba=await detalle.evaluate(nodo=>Math.round(nodo.getBoundingClientRect().top));
    assert.ok(arriba>=-1&&arriba<altoVentana*0.4,'el detalle de la ficha tiene que quedar arriba en la vista, quedó a '+arriba+' px');
    assert.equal(await page.evaluate(()=>document.activeElement?.matches('[data-admin-fichas-detail] h2')),true,'el foco tiene que ir al título del detalle');
    await page.locator('[data-ficha-start-review]').click();
    // Sin precio en el plan no hay botón: antes quedaba un pasajero activo sin cuenta.
    await page.getByText(/el plan de esta ficha no tiene precio/).waitFor();
    assert.equal(await page.locator('[data-ficha-aprobar]').count(),0);
    const adhesion=(await pool.query('select id from fichas_adhesion')).rows[0].id;
    const {rows:[assigned]}=await pool.query("select g.id as grupo_id,g.viaje_id,c.id as contrato_id from grupos g join contratos c on c.grupo_id=g.id where g.legacy_id='grupo-ui' and c.legacy_id='contrato-ui'");
    await pool.query('update inscripciones set grupo_id=$1,contrato_id=$2',[assigned.grupo_id,assigned.contrato_id]);
    const {rows:[source]}=await pool.query(`select pe.nombre,pe.apellido,pe.numero_documento as dni,i.plan_pago_id::text,
      f.responsable_nombre,f.responsable_apellido,f.responsable_numero_documento as responsable_dni,f.responsable_email
      from fichas_adhesion f join inscripciones i on i.id=f.inscripcion_id join personas pe on pe.id=i.persona_id where f.id=$1`,[adhesion]);
    const partial=await db.savePasajerosAdmin([{...source,id:'pasajero-parcial-ui',grupo_id:'grupo-ui',contrato_id:'contrato-ui',estado:'Activo'}]);
    assert.deepEqual(partial.failed,[]);
    // La marca reproduce una aprobación anterior: hoy el servidor no crea ese pasajero sin precio.
    const marked=await pool.query('update pasajeros set observaciones=$1 where persona_id=(select id from personas where numero_documento=$2)',
      [`Creado desde ficha de adhesión ${adhesion}.`,source.dni]);
    assert.equal(marked.rowCount,1);
    await page.reload();
    await page.locator('[data-admin-fichas-filter="revision"]').click();
    await page.locator('[data-ficha-select]').first().click();
    await page.getByRole('button',{name:'Completar aprobación',exact:true}).waitFor();
    assert.equal(await page.locator('[data-ficha-aprobar]').isEnabled(),true,await page.locator('.admin-fichas-detail').innerText());
    const before=Number((await pool.query('select count(*) as n from pasajeros')).rows[0].n);
    // Aprobar crea el pasajero y la agencia no puede eliminarlo: pide confirmar con el resumen, y cancelar no cambia nada.
    let aceptar=false;const dialogos=[];
    page.on('dialog',dialog=>{dialogos.push(dialog.message());return aceptar?dialog.accept():dialog.dismiss();});
    await page.locator('[data-ficha-aprobar]').click();
    for(let intento=0;intento<30&&!dialogos.length;intento+=1)await page.waitForTimeout(100);
    assert.equal(dialogos.length,1,'Aprobar tiene que pedir confirmación');
    assert.match(dialogos[0],/¿Aprobar la ficha de .+ y crear el pasajero\?/);
    assert.match(dialogos[0],/Contrato/);
    assert.equal(Number((await pool.query('select count(*) as n from pasajeros')).rows[0].n),before);
    assert.equal(await page.locator('[data-ficha-aprobar]').isEnabled(),true,'cancelar deja el botón disponible');
    aceptar=true;
    const failSheet='FICHAS_ADHESION';
    await page.route('**/api/google-sheets',route=>route.request().method()==='POST'&&route.request().postDataJSON().sheet===failSheet?route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({ok:false,error:'Fallo simulado de aprobación'})}):route.continue());
    await page.locator('[data-ficha-aprobar]').click();
    await page.getByText(/El pasajero quedó guardado/).first().waitFor();
    assert.equal((await pool.query('select estado_revision from fichas_adhesion')).rows[0].estado_revision,'revisada');
    await page.unroute('**/api/google-sheets');
    const fichaAprobadaId=await page.locator('[data-ficha-aprobar]').getAttribute('data-ficha-aprobar');
    await page.goto(base+'/#/admin/atencion?vista=fichas&estado=aprobacion_parcial');
    await page.getByRole('row').filter({hasText:'45222333'}).getByRole('link',{name:/^Abrir/}).click();
    await page.getByRole('link',{name:'Abrir revisión administrativa'}).click();
    await page.getByRole('button',{name:'Completar aprobación',exact:true}).waitFor();
    await page.locator('[data-ficha-aprobar]').click();
    await page.getByText(/Ficha aprobada. Se conservó el pasajero que ya estaba registrado/).first().waitFor();
    assert.equal(Number((await pool.query('select count(*) as n from pasajeros')).rows[0].n),before);
    assert.equal((await pool.query('select estado_revision from fichas_adhesion')).rows[0].estado_revision,'aprobada');
    // Tras aprobar se pasa a la siguiente ficha: el PDF se baja desde la ficha ya aprobada.
    await page.locator('[data-admin-fichas-filter="aprobadas"]').click();await page.locator('[data-ficha-select="'+fichaAprobadaId+'"]').click();await page.locator('[data-admin-fichas-detail] [data-ficha-pdf]').waitFor();
    const downloadPromise=page.waitForEvent('download');
    await page.locator('[data-admin-fichas-detail] [data-ficha-pdf]').click();
    const pdf=await downloadPromise;
    const bytes=fs.readFileSync(await pdf.path());
    const document=await require('pdf-lib').PDFDocument.load(bytes);
    assert.ok(document.getPageCount()>0);assert.match(pdf.suggestedFilename(),/\.pdf$/);
    await page.goto(base+'/#/admin/pasajeros');
    await page.locator('[data-admin-pasajeros-search]').fill('45222333');
    await page.locator('[data-admin-pasajeros-open-profile]').first().click();
    await page.getByRole('link',{name:'Registrar pago en Caja'}).click();
    const cashier=page.locator('[data-cash-client]');
    await cashier.getByRole('heading',{level:1}).waitFor();
    const {rows:[created]}=await pool.query(`select p.id from pasajeros p join personas pe
      on pe.id=p.persona_id where pe.numero_documento='45222333'`);
    assert.equal(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('id'),created.id);
    await cashier.getByText('El pasajero está registrado, pero falta confirmar su plan. Derivalo a Atención antes de cobrar.').waitFor();
  });
  await caso('Exportación: informa si falta la herramienta y descarga columnas reales de pasajeros',async()=>{
    await pool.query(`insert into clientes_estudiantiles (persona_id, numero)
      select id, 100001 from personas where numero_documento = '45222333'`);
    await pool.query(`insert into contratos_individuales
      (pasajero_id, ficha_id, contrato_id, correlativo, numero, creado_por)
      select p.id, (select id from fichas_adhesion where estado_revision = 'aprobada'),
        p.contrato_id, 1, 'EAA-0001', 'prueba-excel'
      from pasajeros p join personas per on per.id = p.persona_id
      where per.numero_documento = '45222333'`);
    await page.goto(base+'/#/admin/pasajeros');await page.reload();
    await page.locator('[data-admin-pasajeros-export]').click();
    await page.locator('[data-export-error]').waitFor();
    assert.match(await page.locator('[data-export-error]').innerText(),/Excel/);
    const modulePath=process.env.EAA_XLSX_PATH;
    const libraryPath=process.env.E2E_XLSX_PATH || (modulePath &&
      path.join(path.dirname(require.resolve(modulePath)),'dist','xlsx.full.min.js'));
    assert.ok(libraryPath,'Indicá el módulo local con EAA_XLSX_PATH o el archivo con E2E_XLSX_PATH');
    const html=fs.readFileSync(path.join(__dirname,'../../admin/index.html'),'utf8');
    const script=html.match(/src="([^"]+\/xlsx\.full\.min\.js)" integrity="sha384-([^"]+)"/);
    assert.ok(script,'El HTML del panel debe declarar la URL y la integridad de XLSX');
    const [,library,expectedHash]=script;
    const actualHash=createHash('sha384').update(fs.readFileSync(libraryPath)).digest('base64');
    assert.equal(actualHash,expectedHash,'La biblioteca local debe coincidir con la que carga el panel');
    let libraryRequests=0;
    await page.route(library,route=>{
      libraryRequests++;
      return route.fulfill({path:libraryPath,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'}});
    });
    await page.locator('[data-admin-pasajeros-search]').fill('45222333');
    assert.equal(libraryRequests,0,'El panel debe funcionar sin cargar Excel');
    const downloadPromise=page.waitForEvent('download');
    await page.locator('[data-admin-pasajeros-export]').click();
    const download=await downloadPromise;
    assert.equal(libraryRequests,1,'Excel se carga al exportar, incluido el reintento');
    const xlsx=require(libraryPath);
    const workbook=xlsx.read(fs.readFileSync(await download.path()),{type:'buffer'});
    const data=xlsx.utils.sheet_to_json(workbook.Sheets.Pasajeros);
    assert.equal(data.length,1);
    assert.equal(data[0].Apellido,'González de Prueba');assert.equal(data[0].DNI,'45222333');
    assert.equal(data[0]['Calle y número'],'San Martín 123');
    assert.equal(data[0]['Contrato individual'],'EAA-0001');
    assert.equal(data[0]['N.º de cliente'],'100001');
    assert.equal(data[0].Plan,'12 cuotas mensuales');assert.equal(data[0]['División'],'B');
    const passengers=await db.listPasajerosAdmin();
    const approved=passengers.find(p=>p.dni==='45222333');
    assert.equal(data[0]['Tutor apellido'],approved.responsable_apellido);
    assert.equal(data[0].Email,approved.responsable_email);
    assert.equal(passengers.find(p=>p.dni==='45111222').adhesion_aprobada,null);
    const other=passengers.find(p=>p.dni==='45111222');
    await pool.query('update inscripciones set pasajero_id=$2 where pasajero_id=$1',
      [approved.pasajero_uuid,other.pasajero_uuid]);
    try {
      await page.reload();
      await page.locator('[data-admin-pasajeros-search]').fill(other.dni);
      const isolatedExport=page.waitForEvent('download');
      await page.locator('[data-admin-pasajeros-export]').click();
      const isolatedFile=await isolatedExport;
      const isolatedBook=xlsx.read(fs.readFileSync(await isolatedFile.path()),{type:'buffer'});
      const isolatedData=xlsx.utils.sheet_to_json(isolatedBook.Sheets.Pasajeros);
      assert.equal(isolatedData.length,1);
      assert.equal(isolatedData[0].DNI,other.dni);
      assert.equal(isolatedData[0]['Calle y número'],'');
    } finally {
      await pool.query('update inscripciones set pasajero_id=$1 where pasajero_id=$2',
        [approved.pasajero_uuid,other.pasajero_uuid]);
    }
    await page.locator('[data-admin-pasajeros-clear-filters]').click();
  });
  for(const width of [390,320]) await caso(`${width}px: edición de contratos y alta de pasajeros`,async()=>{
    await page.setViewportSize({width,height:900});
    await page.goto(base+'/#/admin/contratos');
    await page.locator('[data-admin-contrato-edit]').first().click();
    await page.locator('.admin-contrato-modal').waitFor();
    await checkLayout(page,width);
    await page.locator('[data-admin-contrato-edit-cancel]').first().click();
    await page.goto(base+'/#/admin/pasajeros');
    await page.locator('[data-admin-pasajeros-open-form]').click();
    await page.locator('[data-admin-pasajeros-form]').waitFor();
    await checkLayout(page,width);
    await page.locator('[data-admin-pasajeros-cancel]').first().click();
  });
  await caso('Roles muestra la navegación real y Usuarios conserva el estado de cada cuenta',async()=>{
    await page.goto(base+'/admin/#/admin/configuracion?vista=perfiles');
    const profiles=page.getByRole('region',{name:'Navegación por perfil'});
    const seller=profiles.locator('details').filter({has:page.locator('summary').getByText('Vendedor',{exact:true})});
    await seller.locator('summary').click();
    await seller.getByText('Comercial',{exact:true}).waitFor();
    const cashier=profiles.locator('details').filter({has:page.locator('summary').getByText('Caja',{exact:true})});
    await cashier.locator('summary').click();
    await cashier.getByText('Caja, Turismo',{exact:true}).waitFor();
    await page.goto(base+'/admin/#/admin/configuracion?vista=usuarios');
    await page.getByRole('table',{name:'Cuentas del panel'}).getByRole('row').filter({has:page.getByRole('rowheader',{name:'agente5',exact:true})}).getByRole('cell',{name:'Pendiente de clave en el servidor',exact:true}).waitFor();
    assert.equal(await profiles.count(),0);
    const login=await context.request.post(base+'/api/admin/login',{headers:{Origin:base},
      data:{username:'agente5',password:'Prueba-cuenta-inactiva'}});
    assert.equal(login.status(),401);
  });
  await caso('Configuración distingue una base comprobada de una consulta fallida',async()=>{
    await page.goto(base+'/#/admin/configuracion');
    const status=page.locator('[data-system-status]');
    await status.filter({hasText:'Base verificada'}).waitFor();
    const groups=page.locator('[data-system-counts] span').filter({hasText:/^\d+ Grupos$/}).locator('strong');
    assert.ok(Number(await groups.innerText())>0);
    const users=page.locator('[data-system-users]');
    await users.getByRole('row').filter({has:page.getByRole('rowheader',{name:'admin',exact:true})}).getByRole('cell',{name:'Habilitada',exact:true}).waitFor();
    await users.getByRole('row').filter({has:page.getByRole('rowheader',{name:'agente5',exact:true})}).getByRole('cell',{name:'Pendiente de clave en el servidor',exact:true}).waitFor();

    const numberState=page.locator('[data-system-field="numeracion-clientes"]');
    const contractState=page.locator('[data-system-field="numeracion-contratos"]');
    const calendarState=page.locator('[data-system-field="calendario-mora"]');
    await numberState.getByText('Pendiente de configuración',{exact:true}).waitFor();
    assert.match(await contractState.innerText(),/^0 de [1-9]\d*$/);
    assert.match(await calendarState.innerText(),/^0 de [1-9]\d*$/);
    await pool.query(`insert into numeracion_estudiantil(clave,siguiente)
      select 'contrato:'||id::text,2 from contratos where legacy_id='contrato-ui'
      union all select 'cliente',100002`);
    const today=(await pool.query("select (now() at time zone 'America/Argentina/Cordoba')::date::text as fecha")).rows[0].fecha;
    await pool.query(`insert into reglas_mora_contrato(contrato_id,vigente_desde,calendario_hasta,dias_habiles,actor)
      select id,$1::date-3,$1::date+1,10,'prueba-configuracion' from contratos where legacy_id='contrato-ui'`,[today]);
    await page.reload();
    await numberState.getByText('Configurada',{exact:true}).waitFor();
    assert.match(await contractState.innerText(),/^1 de [1-9]\d*$/);
    assert.match(await calendarState.innerText(),/^1 de [1-9]\d*$/);
    await pool.query(`insert into reglas_mora_contrato(contrato_id,vigente_desde,calendario_hasta,dias_habiles,actor)
      select id,$1::date-2,$1::date-1,10,'prueba-configuracion' from contratos where legacy_id='contrato-ui'`,[today]);
    await page.reload();
    await calendarState.getByText(/^0 de [1-9]\d*$/).waitFor();
    await page.getByRole('link',{name:'Ver contratos sin cobertura de mora'}).click();
    const contractLink=page.getByRole('link',{name:'UI-001',exact:true});
    await contractLink.click();
    await page.getByRole('link',{name:'Contratos',exact:true}).click();
    await contractLink.waitFor();
    assert.equal(await page.locator('select[name=pendiente]').inputValue(),'mora');

    await page.goto(base+'/#/admin/configuracion');
    await page.getByRole('link',{name:'Ver contratos sin numeración'}).click();
    await page.getByRole('heading',{name:'Contratos grupales'}).waitFor();
    assert.equal(await page.locator('select[name=pendiente]').inputValue(),'numeracion');
    assert.equal(await contractLink.count(),0);
    await page.goto(base+'/#/admin/configuracion');
    await status.filter({hasText:'Base verificada'}).waitFor();
    await page.getByText(/^\d+ Movimientos de cobro$/).waitFor();
    await page.getByText(/^\d+ Cierres de Caja$/).waitFor();
    await page.getByRole('button',{name:'Exportar datos operativos a Excel'}).waitFor();

    const refresh=page.getByRole('button',{name:'Actualizar estado',exact:true});
    const query=pool.query;
    pool.query=function(sql,...args){
      if(typeof sql==='string'&&sql.includes('where u.username=any($1::text[])')) {
        return Promise.reject(new Error('Catálogo de cuentas indisponible en esta prueba'));
      }
      return query.call(this,sql,...args);
    };
    try {
      await refresh.click();
      await users.getByText('No se pudieron consultar las cuentas.',{exact:true}).waitFor();
      await page.locator('[data-system-field="cuentas"]').getByText('Sin verificar',{exact:true}).waitFor();
      assert.equal(await status.innerText(),'Base verificada');
      assert.ok(Number(await groups.innerText())>0);
      assert.equal(await numberState.innerText(),'Configurada');
    } finally {
      pool.query=query;
    }
    await refresh.click();
    await users.getByRole('row').filter({has:page.getByRole('rowheader',{name:'admin',exact:true})})
      .getByRole('cell',{name:'Habilitada',exact:true}).waitFor();

    await page.route('**/api/admin/estado-sistema',route=>route.abort());
    try {
      await refresh.click();
      await status.filter({hasText:'No se pudo comprobar el estado.'}).waitFor();
      await page.locator('[data-system-counts]').getByText('No hay conteos verificados.').waitFor();
      assert.equal(await contractState.innerText(),'—');
    } finally {
      await page.unroute('**/api/admin/estado-sistema');
    }
    await refresh.click();
    await status.filter({hasText:'Base verificada'}).waitFor();
    assert.equal(await status.getAttribute('role'),'status');
    assert.equal(await groups.count(),1);
    await users.getByRole('row').filter({has:page.getByRole('rowheader',{name:'admin',exact:true})}).getByRole('cell',{name:'Habilitada',exact:true}).waitFor();
  });
  await caso('Configuración consulta y filtra los eventos de auditoría',async()=>{
    const passenger=(await db.listPasajerosAdmin()).find(row=>row.dni==='45111222');
    await page.goto(base+'/admin/#/admin/pasajeros');
    await page.locator('[data-admin-pasajeros-open-profile="45111222"]').click();
    await page.getByRole('link',{name:'Ver auditoría',exact:true}).click();
    assert.equal(await page.locator('input[name=registro]').inputValue(),passenger.pasajero_uuid);
    const passengerEvents=page.getByRole('table',{name:'Eventos registrados'});
    await passengerEvents.getByRole('cell',{name:passenger.pasajero_uuid,exact:true}).first().waitFor();
    assert.ok((await passengerEvents.locator('tbody tr').allTextContents()).every(text=>text.includes(passenger.pasajero_uuid)));

    await page.goto(base+'/admin/#/admin/configuracion');
    await page.getByRole('navigation',{name:'Secciones de configuración'}).getByRole('link',{name:'Auditoría',exact:true}).click();
    await page.getByRole('heading',{name:'Auditoría',exact:true}).waitFor();
    await page.getByLabel('Entidad',{exact:true}).fill('colegios');
    await page.getByRole('button',{name:'Buscar cambios'}).click();
    const rows=page.getByRole('table',{name:'Eventos registrados'}).locator('tbody tr');
    await rows.first().getByRole('cell',{name:'colegios',exact:true}).waitFor();
    assert.ok((await rows.allTextContents()).every(text=>text.includes('colegios')));
    await pool.query(`insert into eventos_administrativos(entidad,accion,actor_username,detalle)
      values('reporte','exportar','admin',$1::jsonb),('reporte','consultar','admin',$2::jsonb),
        ('reporte','exportar','agente4',$3::jsonb),('reporte','exportar','agente1',$4::jsonb)`,[
      JSON.stringify({reporte:'operativo',filas:1,corte:'2026-12-04T12:00:00.000Z',
        filtros:{temporada:'2027',interno:'dato fuera del reporte'}}),
      JSON.stringify({reporte:'dato fuera del reporte',filtros:['valor inválido']}),
      JSON.stringify({reporte:'lista_autorizada',filas:1001,corte:'2026-12-04T12:00:00.000Z',
        filtros:{exportarRevision:'2',interno:'dato fuera del reporte'}}),
      JSON.stringify({reporte:'comercial',filas:2,corte:'no es una fecha'})
    ]);
    await page.getByLabel('Entidad',{exact:true}).fill('reporte');
    await page.getByRole('button',{name:'Buscar cambios'}).click();
    // El corte se lee en hora de Argentina (12:00 UTC son las 09:00) y una sola fila va en singular.
    await rows.filter({hasText:'exportar'}).getByRole('cell',{name:/operativo · 1 fila · Corte: 04\/12\/2026 09:00 · .*temporada=2027/}).waitFor();
    await rows.filter({hasText:'agente4'}).getByRole('cell',{name:/Lista autorizada de salida · Revisión 2 · 1001 filas · Corte: 04\/12\/2026 09:00$/}).waitFor();
    await rows.filter({hasText:'agente1'}).getByRole('cell',{name:'comercial · 2 filas · Filtros: sin filtros',exact:true}).waitFor();
    await rows.filter({hasText:'consultar'}).getByRole('cell',{name:'—',exact:true}).last().waitFor();
    assert.doesNotMatch((await rows.allTextContents()).join(' '),/dato fuera del reporte/);
    await pool.query(`insert into eventos_administrativos(entidad,accion,actor_username,detalle)
      values('importacion_historica_local','aplicar','importacion_historica_local',$1::jsonb)`,[
      JSON.stringify({lote:'ensayo-ficticio',huella:'valor excluido',
        resumen:{cuentas:1,cuotas:2,cobros:3,imputaciones:4},resumen_cobros:{acreditaciones:2,anulados:1},
        referencia:'Extracto fuera del resumen'})
    ]);
    const configuration=page.locator('[data-admin-category="configuracion"]');
    const menuToggle=page.locator('[data-admin-nav-toggle]');
    if(await menuToggle.getAttribute('aria-expanded')==='false') await menuToggle.click();
    await configuration.locator('a').click();
    await page.getByRole('navigation',{name:'Secciones de Configuración'}).getByRole('link',{name:'Importaciones',exact:true}).click();
    await page.getByRole('heading',{name:'Ensayo local',exact:true}).waitFor();
    await page.getByRole('link',{name:'Ver lotes aplicados',exact:true}).click();
    await page.getByRole('heading',{name:'Historial de importaciones locales'}).waitFor();
    await rows.getByRole('cell',{name:'Lote: ensayo-ficticio · Cuentas: 1 · Cuotas: 2 · Cobros: 3 · Imputaciones: 4 · Acreditaciones históricas: 2 · Cobros anulados: 1'}).waitFor();
    assert.doesNotMatch((await rows.allTextContents()).join(' '),/valor excluido|Extracto fuera del resumen/);
    await page.goto(base+'/admin/#/admin/configuracion?vista=plantillas');
    await page.getByRole('heading',{name:'Plantillas documentales',exact:true}).waitFor();
    const reference=page.waitForEvent('download');
    await page.getByRole('link',{name:/Descargar plantilla de ficha médica/}).click();
    const file=await reference;
    assert.equal(file.suggestedFilename(),'plantilla-ficha-medica-oficio.pdf');
    assert.deepEqual(fs.readFileSync(await file.path()),fs.readFileSync(path.join(__dirname,'../../lib/templates/ficha-medica-oficio.pdf')));
  });
  await caso('Inicio muestra contratos por completar y enlaza solo reuniones programadas futuras',async()=>{
    const opportunity=require('node:crypto').randomUUID();
    await pool.query(`insert into oportunidades_estudiantiles(id,colegio_id,titulo,vendedor)
      select $1,id,'Oportunidad del tablero','admin' from colegios order by id limit 1`,[opportunity]);
    await pool.query(`insert into reuniones_comerciales(id,oportunidad_id,fecha_hora,lugar,estado)
      values(gen_random_uuid(),$1,now()+interval '3 days','Reunión en la escuela','programada'),
        (gen_random_uuid(),$1,now()+interval '1 day','Reunión cancelada de prueba','cancelada'),
        (gen_random_uuid(),$1,now()-interval '1 day','Reunión pasada de prueba','programada')`,[opportunity]);
    const {rows:[drafts]}=await pool.query(`select count(*)::int as total from contratos c join viajes v on v.id=c.viaje_id
      where c.estado='borrador' and v.categoria in ('estudiantil','mixto')`);
    await pool.query(`with trips as (
      insert into viajes(categoria,titulo,destino,estado) values
        ('estudiantil','Borrador estudiantil de prueba','Centro','activo'),
        ('mixto','Borrador mixto de prueba','Centro','activo'),
        ('turismo','Borrador tradicional de prueba','Centro','activo') returning id,categoria
    ) insert into contratos(viaje_id,codigo_contrato,estado)
      select id,'INICIO-'||upper(categoria),'borrador' from trips`);
    await page.goto(base+'/admin/#/admin?vista=resumen');
    const pending=page.getByRole('link',{name:'Contratos por completar'});
    await pending.waitFor();
    assert.equal(await pending.getAttribute('aria-description'),String(drafts.total+2));
    assert.match(await pending.getAttribute('href'),/estado=borrador/);
    assert.equal(await pending.locator('xpath=..').getAttribute('data-pendiente'),'','Un indicador con pendientes se destaca');
    assert.equal(await page.getByRole('link',{name:'Cobrado hoy'}).locator('xpath=..').getAttribute('data-pendiente'),null,'El resumen no se marca como pendiente');
    const meetings=page.getByRole('region',{name:'Próximas reuniones'});
    await meetings.getByText('Reunión en la escuela · admin').waitFor();
    assert.doesNotMatch(await meetings.innerText(),/cancelada de prueba|pasada de prueba/);
    await meetings.getByRole('link',{name:/Oportunidad del tablero/}).click();
    await page.getByRole('heading',{name:'Oportunidad del tablero'}).waitFor();
    await page.goto(base+'/admin/#/admin?vista=resumen');
    await pending.click();
    const contracts=page.getByRole('table').filter({hasText:'INICIO-ESTUDIANTIL'});
    await contracts.getByText('INICIO-MIXTO',{exact:true}).waitFor();
    assert.doesNotMatch(await contracts.innerText(),/INICIO-TURISMO/);
  });
  await caso('Automatizaciones muestra la configuración efectiva de las observaciones de mora',async()=>{
    const previous=process.env.EAA_MORA_HISTORIAL_AUTOMATICO;
    delete process.env.EAA_MORA_HISTORIAL_AUTOMATICO;
    try {
      await page.goto(base+'/admin/#/admin/configuracion?vista=automatizaciones');
      const state=page.locator('[data-system-field="observaciones-mora"]');
      await state.getByText('Desactivada',{exact:true}).waitFor();
      process.env.EAA_MORA_HISTORIAL_AUTOMATICO='true';
      await page.getByRole('button',{name:'Actualizar estado'}).click();
      await state.getByText('Configurada',{exact:true}).waitFor();
      await page.getByText('Cada 15 minutos',{exact:true}).waitFor();
      await page.locator('[data-system-field="ejecucion-mora"]').getByText('Sin ejecución registrada',{exact:true}).waitFor();
      await require('../../server').__test.startDelinquencyObservations(server,{databaseEnabled:true});
      await page.getByRole('button',{name:'Actualizar estado'}).click();
      await page.locator('[data-system-field="ejecucion-mora"]').getByText('Última ejecución completada',{exact:true}).waitFor();
      await page.locator('[data-system-field="resultado-mora"]').getByText(/Observados:.*Registrados:.*Errores: 0/).waitFor();
      const runStatus=await (await context.request.get(base+'/api/admin/estado-sistema')).json();
      assert.equal(runStatus.automatizaciones.ultima_ejecucion_mora.estado,'completa');
      assert.equal(runStatus.automatizaciones.ultima_ejecucion_mora.fecha,runStatus.automatizaciones.ejecucion_mora.fin);
      await page.getByRole('link',{name:'Consultar seguimiento de mora'}).click();
      await page.getByRole('heading',{name:'Seguimiento de mora',exact:true}).waitFor();
    } finally {
      if(previous===undefined) delete process.env.EAA_MORA_HISTORIAL_AUTOMATICO;
      else process.env.EAA_MORA_HISTORIAL_AUTOMATICO=previous;
    }
  });
  await caso('Reglas de negocio abre el editor existente de mora por contrato',async()=>{
    await page.goto(base+'/admin/#/admin/configuracion?vista=reglas');
    await page.getByRole('link',{name:'Abrir reglas de mora por contrato'}).click();
    await page.waitForURL(/admin\/pagos\?vista=reglas-mora/);
    await page.locator('details[data-mora-config][open]').getByLabel('Contrato de la regla').waitFor();
  });
  await caso('Reglas de negocio configura la fecha permitida de los cobros y la deja auditada',async()=>{
    await page.goto(base+'/admin/#/admin/configuracion?vista=reglas');
    const rule=page.locator('[data-payment-date-rule]');
    await rule.getByRole('heading',{name:'Fecha de los cobros',exact:true}).waitFor();
    assert.equal(await rule.getByRole('radio',{name:'Solo hoy'}).isChecked(),true);
    assert.equal(await rule.getByLabel('Cantidad de días (N)').isDisabled(),true);
    await rule.getByRole('radio',{name:'Hasta N días atrás'}).check();
    await rule.getByLabel('Cantidad de días (N)').fill('5');
    await rule.getByRole('button',{name:'Guardar regla'}).click();
    await rule.getByText('Regla guardada.',{exact:true}).waitFor();
    assert.deepEqual((await pool.query('select modalidad,dias from regla_fecha_cobro')).rows,[{modalidad:'dias_atras',dias:5}]);
    await rule.getByRole('radio',{name:'Solo hoy'}).check();
    await rule.getByRole('button',{name:'Guardar regla'}).click();
    await rule.getByText('Regla guardada.',{exact:true}).waitFor();
    assert.deepEqual((await pool.query('select modalidad,dias from regla_fecha_cobro')).rows,[{modalidad:'solo_hoy',dias:null}]);
    assert.equal((await pool.query("select count(*)::int as n from eventos_administrativos where accion='configurar_fecha_cobro' and actor_username='admin'")).rows[0].n,2);
  });
  await caso('Medios de pago muestra las opciones que acepta Caja',async()=>{
    await page.goto(base+'/admin/#/admin/configuracion?vista=medios-pago');
    const means=page.locator('[data-system-payment-means]');
    await means.getByText('Mercado Pago',{exact:true}).waitFor();
    assert.deepEqual(await means.getByRole('listitem').allTextContents(),
      ['Efectivo','Transferencia','Tarjeta','Mercado Pago','QR de otro proveedor','Otro']);
    await page.getByRole('link',{name:'Abrir cobranzas en Caja'}).click();
    await page.waitForURL(/admin\/caja\?seccion=cobranzas/);
    await page.locator('[data-cash-desk]').waitFor();
  });
  await caso('Agencia: navegación sin Configuración ni acciones de eliminar',async()=>{
    const agent=await browser.newContext();await agent.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());await auth(agent,true);
    const p=await agent.newPage();await p.goto(base+'/#/admin/turismo');await p.locator('.admin-main').waitFor();
    assert.equal(await p.locator('[data-admin-delete]').count(),0);
    assert.equal(await p.locator('.admin-sidebar [data-admin-category="configuracion"]').count(),0);
    assert.equal(await p.locator('.admin-shell-link').count(),0);
    await p.goto(base+'/#/admin/pagos');await p.waitForURL(url=>!url.hash.startsWith('#/admin/pagos'));
    assert.equal(await p.locator('[data-payment-form],[data-payment-annul]').count(),0);
    assert.equal((await agent.request.get(base+'/api/admin/pagos')).status(),403);
    const charges=[];
    p.on('request',request=>{ if(/\/api\/admin\/(pagos|finanzas\/cuentas)$/.test(new URL(request.url()).pathname)) charges.push(request.url()); });
    await p.goto(base+'/#/admin/pasajeros');await p.reload();
    await p.getByRole('heading',{name:'Pasajeros encontrados'}).waitFor();
    assert.equal(await p.getByRole('columnheader',{name:'Pago',exact:true}).count(),0);
    assert.equal(await p.getByText(/No se pudo consultar la cuenta|Pago pendiente/).count(),0);
    assert.deepEqual(charges,[],'no pide cobros que su perfil no recibe');
    const denied=await agent.request.post(base+'/api/admin/pagos/11111111-2222-4333-8444-555555555555/anular',{headers:{Origin:base},data:{motivo:'No autorizado'}});
    assert.equal(denied.status(),403);
    await agent.close();
  });
  await caso('Móvil: los desplegables del panel miden al menos 44 px de alto',async()=>{
    await page.setViewportSize({width:390,height:844});
    try {
      const small=[];
      for (const route of ['#/admin/pagos','#/admin/configuracion?vista=perfiles']) {
        await page.goto(base+'/admin/'+route);
        await page.waitForLoadState('networkidle');
        // waitForFunction usa eval y la CSP del panel lo bloquea: se consulta con evaluate.
        for (let tries=0; !(await page.evaluate(()=>[...document.querySelectorAll('#admin-content summary')].some(node=>node.getClientRects().length))); tries++) {
          assert.ok(tries<80,'No cargaron los desplegables de '+route);
          await page.waitForTimeout(100);
        }
        small.push(...await page.locator('main').evaluate((root,route)=>[...root.querySelectorAll('summary')]
          .filter(node=>!node.closest('nav')&&node.getClientRects().length&&node.getBoundingClientRect().height<43.5)
          .map(node=>route+' · '+node.textContent.trim().slice(0,40)),route));
      }
      assert.deepEqual(small,[]);
    } finally {
      await page.setViewportSize({width:1440,height:900});
    }
  });

  assert.deepEqual(errors,[],'Errores de JavaScript');
  const failures=results.filter(r=>r[0]==='FALLA').length;
  console.log(`${results.length-failures}/${results.length} aprobados; solo PGlite.`);
  process.exitCode=failures?1:0;
})().catch(e=>{console.error(e.message);process.exitCode=2;}).finally(async()=>{
  if(browser) await browser.close();
  if(server?.listening) await new Promise(resolve=>server.close(resolve));
  if(pool) await pool.close();
});
