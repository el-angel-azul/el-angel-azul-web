// URLs públicas reales con History API (SEO-1) y foco/título por ruta (A11Y-1). Exclusivamente PGlite y contenido ficticio.
require('../helpers/sin-secretos');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:'Prueba-rutas-publicas-42'});
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const db=require('../../lib/db');
const {createAppServer}=require('../../server');
let pool,server,browser,base;
const results=[];
async function caso(name,fn){try{await fn();results.push(['ok',name]);}catch(error){results.push(['FALLA',name,error.message]);}console.log(results.at(-1).join(' | '));}
const paquete={id:'paquete-rutas',slug:'cataratas-rutas',destino:'Cataratas',titulo:'Cataratas por rutas reales',estado:'activo',destacado:'TRUE',duracion:'4 días',descripcion_corta:'Paquete ficticio para recorrer URLs públicas',precio_desde:'12500',precio_valor:'12500',moneda:'ARS',categorias:'nacional',fotos:JSON.stringify([{url:'assets/img/turismo/hero/cataratas-iguazu.webp',principal:true}])};
const focused=page=>page.evaluate(()=>({tag:document.activeElement?.tagName,text:document.activeElement?.textContent.trim()}));
(async()=>{
 pool=await crearPoolLocal();db.__test.setPool(pool);server=createAppServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL || 'chrome'});
 const admin=await browser.newContext();const publicContext=await browser.newContext();
 for(const context of [admin,publicContext])await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
 const auth=await admin.request.post(base+'/api/admin/login',{headers:{Origin:base},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}});assert.equal(auth.status(),200);
 const saved=await admin.request.post(base+'/api/google-sheets',{headers:{Origin:base},data:{sheet:'TURISMO',rows:[paquete],expectedVersions:{[paquete.id]:null}}});assert.equal((await saved.json()).ok,true);
 const client=await publicContext.newPage();client.setDefaultTimeout(8000);
 const errors=[];client.on('pageerror',e=>errors.push(e.message));
 await caso('Los links públicos navegan sin # ni recarga y mueven foco y título',async()=>{
  await client.goto(base+'/');await client.locator('[data-hero-title]').waitFor();
  await client.evaluate(()=>{window.__sinRecarga=true;});
  assert.equal(await client.locator('.site-nav a',{hasText:'Turismo'}).getAttribute('href'),'/turismo');
  await client.locator('.site-nav a',{hasText:'Turismo'}).click();
  await client.waitForURL(base+'/turismo');await client.locator('h1',{hasText:'Turismo El Ángel Azul'}).waitFor();
  assert.equal(await client.title(),'Turismo · El Ángel Azul');
  assert.equal((await focused(client)).tag,'H1');
  const card=client.locator(`a.tur-card-link[href="/turismo/${paquete.slug}"]`).first();await card.waitFor();await card.click();
  await client.waitForURL(base+'/turismo/'+paquete.slug);await client.locator('h1',{hasText:paquete.titulo}).waitFor();
  assert.equal(await client.title(),paquete.titulo+' · El Ángel Azul');
  assert.deepEqual(await focused(client),{tag:'H1',text:paquete.titulo});
  assert.equal(await client.evaluate(()=>window.__sinRecarga),true,'la SPA no recargó la página');
 });
 await caso('El botón atrás vuelve a la ruta anterior y la vuelve a pintar',async()=>{
  await client.goBack();await client.waitForURL(base+'/turismo');await client.locator('h1',{hasText:'Turismo El Ángel Azul'}).waitFor();
  assert.equal(await client.title(),'Turismo · El Ángel Azul');
  await client.goBack();await client.waitForURL(base+'/');await client.locator('[data-hero-title]').waitFor();
  await client.goForward();await client.waitForURL(base+'/turismo');await client.locator('h1',{hasText:'Turismo El Ángel Azul'}).waitFor();
  assert.equal(await client.evaluate(()=>window.__sinRecarga),true);
 });
 await caso('Los links viejos con #/ se reemplazan por la URL nueva',async()=>{
  await client.goto(base+'/#/turismo');await client.waitForURL(base+'/turismo');await client.locator('h1',{hasText:'Turismo El Ángel Azul'}).waitFor();
  await client.goto(base+'/#/turismo/paquetes?destino=Cataratas');await client.waitForURL(base+'/turismo/paquetes?destino=Cataratas');
  await client.locator('[data-tur-count]').filter({hasText:'1 viaje'}).waitFor();
  assert.equal(await client.locator('[name="destino"]').inputValue(),'Cataratas');
  await client.goto(base+'/#/estudiantil/secundaria-bariloche');await client.waitForURL(base+'/estudiantil/secundaria-bariloche');await client.locator('h1',{hasText:'Secundaria Bariloche'}).waitFor();
  assert.equal(await client.title(),'Secundaria Bariloche · El Ángel Azul');
  await client.goto(base+'/#/');await client.waitForURL(base+'/');await client.locator('[data-hero-title]').waitFor();
 });
 await caso('Una URL directa abre la sección y un slug inexistente muestra la página 404',async()=>{
  const response=await client.goto(base+'/nosotros');assert.equal(response.status(),200);await client.locator('h1',{hasText:'El Ángel Azul'}).waitFor();
  assert.equal(await client.title(),'Nosotros · El Ángel Azul');
  const missing=await client.goto(base+'/turismo/no-existe');assert.equal(missing.status(),404);await client.locator('h1',{hasText:'Esta página no existe'}).waitFor();
  await client.locator('.not-found-action').click();await client.waitForURL(base+'/');await client.locator('[data-hero-title]').waitFor();
 });
 await caso('La Ficha de adhesión sigue en #/ y se abre sin recargar desde una URL nueva',async()=>{
  await client.goto(base+'/turismo');await client.locator('h1',{hasText:'Turismo El Ángel Azul'}).waitFor();await client.evaluate(()=>{window.__sinRecarga=true;});
  await client.locator('.site-nav a',{hasText:'Ficha de adhesión'}).click();
  await client.waitForURL(base+'/#/inscripcion');await client.locator('h1',{hasText:'Ficha de adhesión'}).waitFor();
  assert.equal(await client.title(),'Ficha de adhesión · El Ángel Azul');
  assert.equal((await focused(client)).tag,'H1');
  assert.equal(await client.evaluate(()=>window.__sinRecarga),true);
  await client.goBack();await client.waitForURL(base+'/turismo');await client.locator('h1',{hasText:'Turismo El Ángel Azul'}).waitFor();
 });
 await caso('El panel y el portal de pasajeros siguen con #',async()=>{
  await client.goto(base+'/#/admin');await client.locator('[data-admin-login-form]').waitFor();assert.equal(new URL(client.url()).hash,'#/admin');
  await client.goto(base+'/#/mi-viaje');await client.getByRole('heading',{name:'Necesitás tu enlace individual'}).waitFor();assert.equal(new URL(client.url()).hash,'#/mi-viaje');
  const panel=await admin.newPage();panel.setDefaultTimeout(8000);panel.on('pageerror',e=>errors.push(e.message));
  await panel.goto(base+'/admin/#/admin/turismo');await panel.locator('h1',{hasText:'Turismo web'}).waitFor();assert.equal(new URL(panel.url()).hash,'#/admin/turismo');
  await panel.close();
 });
 await caso('La portada no pide los módulos ni los estilos del panel ni Swiper; la ficha los carga al entrar',async()=>{
  const page=await publicContext.newPage();page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
  const pedidos=[];page.on('request',request=>pedidos.push(request.url()));
  const delPanel=url=>/assets\/js\/modules\/(?!persistence|groups|home-motion)|assets\/css\/(admin-workspace|medical-record|tablas-responsivas|adhesion)\.css/.test(url);
  await page.goto(base+'/');await page.locator('[data-hero-title]').waitFor();await page.waitForLoadState('networkidle');
  assert.deepEqual(pedidos.filter(delPanel),[]);
  assert.deepEqual(pedidos.filter(url=>/swiper/i.test(url)),[]);
  assert.ok(pedidos.some(url=>/assets\/js\/modules\/home-motion\.js/.test(url)));
  assert.match(pedidos.find(url=>url.includes('Material+Symbols'))||'',/&icon_names=chat,event_available,flight_takeoff,payments,support_agent&/);
  const hero=page.locator('[data-hero-slide] img').first();
  assert.match(await hero.getAttribute('srcset'),/-800\.webp 800w, .*\.webp 1600w, .*-hero\.webp 2000w$/);
  assert.ok(await hero.getAttribute('sizes'));
  await page.goto(base+'/#/inscripcion');await page.locator('h1',{hasText:'Ficha de adhesión'}).waitFor();
  assert.ok(pedidos.some(url=>/assets\/js\/modules\/ficha-validation\.js/.test(url)));
  assert.ok(pedidos.some(url=>/assets\/css\/adhesion\.css/.test(url)));
  await page.close();
 });
 await caso('Sin errores de página',async()=>assert.deepEqual(errors,[]));
 await browser.close();if(server?.listening)await new Promise(r=>server.close(r));await pool.close();
 const failed=results.filter(r=>r[0]!=='ok');console.log(`${results.length-failed.length}/${results.length} casos aprobados.`);if(failed.length)process.exitCode=1;
})().catch(async error=>{console.error(error);process.exitCode=1;try{await browser?.close();}catch{}try{if(server?.listening)await new Promise(r=>server.close(r));}catch{}try{await pool?.close();}catch{}});
