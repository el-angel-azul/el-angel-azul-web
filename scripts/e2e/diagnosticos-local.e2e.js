require('../helpers/sin-secretos');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-ficticio',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:randomUUID()});
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright'),db=require('../../lib/db'),bundle=require('../helpers/local-bundle');
const cases=[
 {kind:'numeraciones',seed:require('../helpers/identifiers-local-fixture').seedHistoricalIdentifiersTarget,sheet:'NUMERACIONES',row:1,cell:'numeroCliente',mutate:s=>{s.entradas[0].numeroCliente='Dato privado ficticio';}},
 {kind:'contrato',seed:require('../helpers/contracts-local-fixture').seedLocalContractTarget,sheet:'PLANES',row:2,cell:'cuotas[1].monto',mutate:s=>{s.planes[1].cuotas[1].monto='Dato privado ficticio';}},
 {kind:'revisiones',seed:require('../helpers/revisions-local-fixture').seedLocalRevisionsTarget,sheet:'MOVIMIENTOS',row:1,cell:'registro',mutate:s=>{const failed=s.movimientos[3];failed.monto='100';s.movimientos=[failed,...s.movimientos.slice(0,3)];}}
];
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-diagnosticos-panel-'));let browser;
 try{browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
  for(const scenario of cases){
   const pool=await require('../helpers/pglite-pool').crearPoolLocal();db.__test.setPool(pool);const fixture=await scenario.seed(pool),source=fixture.source;
   let before;
   const server=require('../../server').createAppServer({localBundleStorage:bundle.createMemoryStorage()});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;let context;
   try{
    context=await browser.newContext({viewport:{width:1440,height:1100}});await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    assert.equal((await context.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}})).status(),200);
    before=(await pool.query('select (select count(*)::int from eventos_administrativos) as eventos,(select count(*)::int from pagos_manuales) as pagos,(select count(*)::int from clientes_estudiantiles) as clientes')).rows[0];
    const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/admin/#/admin/configuracion?vista=importaciones');await page.getByLabel('Tipo de importación',{exact:true}).selectOption(scenario.kind);
    assert.equal(await page.locator('[data-import-json-diagnostic-help]').isVisible(),true);
    await page.getByLabel('Identificador de lote').fill('diagnostico-'+scenario.kind);
    const file=page.locator('input[name=planilla]'),submit=page.getByRole('button',{name:'Ensayar en una copia',exact:true}),success=page.locator('[data-import-success]');
    const set=s=>file.setInputFiles({name:'fuente.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(s))});
    await set(source);await submit.click();await success.getByRole('button',{name:'Descargar copia del ensayo',exact:true}).waitFor();
    const save=async(root,label,name)=>{const pending=page.waitForEvent('download');await root.getByRole('button',{name:label,exact:true}).click();const d=await pending,target=path.join(dir,name);await d.saveAs(target);return fs.readFileSync(target);};
    const artifact=await save(success,'Descargar copia del ensayo',scenario.kind+'-antes.eaa-local.gz');
    const invalid=structuredClone(source);scenario.mutate(invalid);await set(invalid);await submit.click();const results=page.locator('[data-import-results]');await results.getByRole('heading',{name:'Diagnóstico del intento',exact:true}).waitFor();
    const text=await results.innerText();assert.ok(text.includes(scenario.sheet));assert.ok(text.includes('fila '+scenario.row));assert.ok(text.includes(scenario.cell));assert.doesNotMatch(text,/Dato privado|0099007|operador_historico|Operador reservado|Referencia secreta|Suscriptor ficticio/);
    const report=JSON.parse((await save(results,'Descargar diagnóstico del intento',scenario.kind+'-error.json')).toString('utf8'));
    assert.equal(report.observaciones[0].hoja,scenario.sheet);assert.equal(report.observaciones[0].fila,scenario.row);assert.equal(report.observaciones[0].celda,scenario.cell);assert.equal(report.copiaBase64,undefined);assert.equal(report.paqueteBase64,undefined);
    assert.doesNotMatch(JSON.stringify(report),/Dato privado|0099007|operador_historico|Operador reservado|Referencia secreta|Suscriptor ficticio/);
    assert.deepEqual(await save(success,'Descargar copia del ensayo',scenario.kind+'-despues.eaa-local.gz'),artifact);
    assert.deepEqual((await pool.query('select (select count(*)::int from eventos_administrativos) as eventos,(select count(*)::int from pagos_manuales) as pagos,(select count(*)::int from clientes_estudiantiles) as clientes')).rows[0],before);
    for(const width of [1440,390]){await page.setViewportSize({width,height:1100});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await results.screenshot({path:require('node:os').tmpdir()+'/eaa-etapa15-diagnostico-'+scenario.kind+'-'+width+'.png'});}
    assert.deepEqual(errors,[]);console.log('ok | '+scenario.kind+': diagnóstico por posición original, descarga sin datos privados y última copia conservada en escritorio y móvil');
   }finally{if(context)await context.close();await new Promise(resolve=>server.close(resolve));db.__test.setPool(null);await pool.close();}
  }
 }finally{if(browser)await browser.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
