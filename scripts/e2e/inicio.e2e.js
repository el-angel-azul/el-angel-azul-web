// Inicio accesible: texto animado que el lector sí lee, pasos de inscripción legibles sin animación y fotos del hero con pausa.
// Solo servidor propio y PGlite; GSAP se reemplaza por un doble mínimo porque las CDN quedan bloqueadas.
require('../helpers/sin-secretos');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true'});
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const db=require('../../lib/db');
const {createAppServer}=require('../../server');
let pool,server,browser,base;const results=[];
async function caso(name,fn){try{await fn();results.push(['ok',name]);}catch(error){results.push(['FALLA',name,error.message]);}console.log(results.at(-1).join(' | '));}
function gsapFalso(){const tween=()=>({kill(){},progress(){},scrollTrigger:null});window.gsap={registerPlugin(){},from:tween,to:tween,fromTo:tween};window.ScrollTrigger={create:()=>({kill(){}}),refresh(){}};}
async function abrir({width=1440,reducedMotion='no-preference',gsap=true}={}){
 const context=await browser.newContext({viewport:{width,height:900},reducedMotion});
 await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
 if(gsap)await context.addInitScript(gsapFalso);
 const page=await context.newPage();page.setDefaultTimeout(8000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install();await page.goto(base+'/');await page.locator('[data-hero-slide]').first().waitFor({state:'attached'});
 return {page,errors,close:()=>context.close()};
}
const activa=page=>page.locator('[data-hero-slide]').evaluateAll(slides=>slides.findIndex(s=>s.classList.contains('is-active')));
(async()=>{
 pool=await crearPoolLocal();db.__test.setPool(pool);server=createAppServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
 await caso('La presentación animada se lee completa con lector: texto oculto visualmente, sin aria-label en el párrafo',async()=>{
  const {page,errors,close}=await abrir();
  await page.locator('.eaa-home.is-motion').waitFor({state:'attached'});
  const statement=page.locator('.eaa-statement');
  assert.equal(await statement.getAttribute('aria-label'),null);
  const oculto=await statement.locator('.visually-hidden').textContent();
  assert.match(oculto,/^Somos una agencia de Corrientes\..*en cada paso\.$/);
  assert.equal(await statement.locator('.eaa-sw').count(),await statement.locator('.eaa-sw[aria-hidden="true"]').count());
  assert.ok(await statement.locator('.eaa-sw').count()>10);
  assert.deepEqual(await statement.locator('.visually-hidden').boundingBox().then(b=>[b.width,b.height]),[1,1]);
  assert.deepEqual(errors,[]);await close();
 });
 await caso('Los pasos de inscripción se leen sin animación y con movimiento solo se atenúan a 0,6',async()=>{
  const sinMovimiento=await abrir({reducedMotion:'reduce'});
  const opacidades=await sinMovimiento.page.locator('.eaa-process-list li').evaluateAll(items=>items.map(li=>getComputedStyle(li).opacity));
  assert.ok(opacidades.length>=3);assert.deepEqual([...new Set(opacidades)],['1']);await sinMovimiento.close();
  const conMovimiento=await abrir();await conMovimiento.page.locator('.eaa-home.is-motion').waitFor({state:'attached'});
  assert.equal(await conMovimiento.page.locator('.eaa-process-list li:not(.is-on)').first().evaluate(li=>{li.style.transition='none';return getComputedStyle(li).opacity;}),'0.6');
  await conMovimiento.close();
 });
 await caso('Las fotos del hero se pausan y se reanudan con un botón accesible',async()=>{
  const {page,errors,close}=await abrir();
  const pausa=page.getByRole('button',{name:'Pausar fotos'});
  await pausa.waitFor();assert.equal(await pausa.getAttribute('aria-pressed'),'false');
  await page.clock.runFor(6000);assert.equal(await activa(page),1,'avanza sola');
  await pausa.click();assert.equal(await pausa.getAttribute('aria-pressed'),'true');
  await page.clock.runFor(20000);assert.equal(await activa(page),1,'pausada no avanza');
  await pausa.press('Enter');assert.equal(await pausa.getAttribute('aria-pressed'),'false');
  await page.clock.runFor(6000);assert.equal(await activa(page),2,'reanudada vuelve a avanzar');
  await page.getByRole('button',{name:'Foto siguiente'}).click();assert.equal(await pausa.getAttribute('aria-pressed'),'true','usar las flechas la deja en pausa');
  assert.deepEqual(errors,[]);await close();
 });
 await caso('Sin controles visibles (celular) o con reducir movimiento las fotos no avanzan solas',async()=>{
  for(const opciones of [{width:390},{reducedMotion:'reduce'}]){
   const {page,errors,close}=await abrir(opciones);
   await page.clock.runFor(20000);assert.equal(await activa(page),0,JSON.stringify(opciones));
   assert.equal(await page.getByRole('button',{name:'Pausar fotos'}).isVisible(),false);
   assert.deepEqual(errors,[]);await close();
  }
 });
 console.log(`${results.filter(r=>r[0]==='ok').length}/${results.length} aprobados; solo PGlite.`);if(results.some(r=>r[0]!=='ok'))process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await browser?.close();if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});
