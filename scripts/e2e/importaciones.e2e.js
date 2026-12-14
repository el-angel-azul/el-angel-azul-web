require('../helpers/sin-secretos');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {randomUUID,createHash}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:randomUUID(),EAA_AGENTE1_PASSWORD:randomUUID()});
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const xlsxPath=process.env.EAA_XLSX_PATH||process.env.E2E_XLSX_PATH;
if(!xlsxPath) throw new Error('Indicá la biblioteca local con EAA_XLSX_PATH o E2E_XLSX_PATH para probar Importaciones.');
const xlsx=require(xlsxPath);
const {crearPoolLocal}=require('../helpers/pglite-pool');
const {seedLocalImportTarget}=require('../helpers/local-import-fixture');
const db=require('../../lib/db');
const {createAppServer}=require('../../server');

(async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-importaciones-chrome-'));
  const pool=await crearPoolLocal();db.__test.setPool(pool);
  const fixture=await seedLocalImportTarget(pool);
  const server=createAppServer();
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const origin='http://127.0.0.1:'+server.address().port;
  let browser;
  try {
    const book=xlsx.utils.book_new();
    for(const [name,rows] of Object.entries(fixture.tables)) xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet(rows),name);
    book.Sheets.PASAJEROS.B2={t:'n',v:990070,z:'00000000'};
    book.Sheets.CUOTAS.E2={t:'n',v:(Date.UTC(2027,5,10)-Date.UTC(1899,11,30))/86400000,z:'dd/mm/yyyy'};
    const source=path.join(directory,'ficticio.xlsx');fs.writeFileSync(source,xlsx.write(book,{type:'buffer',bookType:'xlsx'}));
    const sourceBytes=fs.readFileSync(source);
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
    const context=await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const library='https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    const libraryPath=process.env.E2E_XLSX_PATH||path.join(path.dirname(require.resolve(process.env.EAA_XLSX_PATH)),'dist/xlsx.full.min.js');
    const integrity=fs.readFileSync(path.join(__dirname,'../../admin/index.html'),'utf8').match(/xlsx\.full\.min\.js" integrity="sha384-([^"]+)"/)[1];
    assert.equal(createHash('sha384').update(fs.readFileSync(libraryPath)).digest('base64'),integrity);
    await context.route(library,route=>route.fulfill({path:libraryPath,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'}}));
    const login=await context.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}});
    assert.equal(login.status(),200);
    const page=await context.newPage();page.setDefaultTimeout(15000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto(origin+'/admin/#/admin/configuracion');
    const sidebar=page.locator('.admin-business-sidebar');
    await sidebar.locator('[data-admin-category=configuracion] a').click();
    await page.getByRole('navigation',{name:'Secciones de Configuración',exact:true}).getByRole('link',{name:'Importaciones',exact:true}).click();
    await page.getByRole('heading',{name:'Ensayo local',exact:true}).waitFor();
    assert.equal(await page.getByRole('link',{name:'Ver lotes aplicados'}).getAttribute('href'),'#/admin/configuracion?vista=auditoria&entidad=importaciones_locales&accion=aplicar');
    const templateDownload=page.waitForEvent('download');
    await page.getByRole('button',{name:'Descargar plantilla Excel'}).click();
    const template=await templateDownload;
    const templateFile=path.join(directory,'plantilla.xlsx');await template.saveAs(templateFile);
    assert.deepEqual(xlsx.read(fs.readFileSync(templateFile),{type:'buffer'}).SheetNames,['INSTRUCCIONES','PASAJEROS','VIAJES_GRUPOS','CUOTAS','PAGOS']);
    await page.getByLabel('Identificador de lote').fill('ensayo-ui-ficticio');
    await page.getByLabel('Planilla histórica').setInputFiles(source);
    const firstResponse=page.waitForResponse(response=>response.url().endsWith('/api/admin/importaciones/local/ensayar'));
    await page.getByRole('button',{name:'Ensayar en una copia',exact:true}).click();
    const firstReply=await firstResponse;
    const firstResult=await firstReply.json();
    const {copiaBase64:ignoredCopy,...firstDiagnostic}=firstResult;
    assert.equal(firstResult.ok,true,JSON.stringify(firstDiagnostic));
    await page.getByRole('button',{name:'Descargar copia del ensayo'}).waitFor();
    const copyDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Descargar copia del ensayo'}).click();
    const copyFile=path.join(directory,'ensayo.tar.gz');await(await copyDownload).saveAs(copyFile);
    const copyBytes=fs.readFileSync(copyFile);
    const diagnosticDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Descargar diagnóstico JSON'}).click();
    const diagnosticFile=path.join(directory,'resultado.json');await(await diagnosticDownload).saveAs(diagnosticFile);
    const result=JSON.parse(fs.readFileSync(diagnosticFile,'utf8'));
    assert.equal(result.ok,true);assert.equal(result.copiaBase64,undefined);assert.equal(result.cuentas,1);
    assert.doesNotMatch(JSON.stringify(result),/00990070|Ensayo reservado|Pasajero ficticio/);
    const clone=await crearPoolLocal({copia:new Blob([copyBytes])});
    try {
      const account=await require('../../lib/student-accounts').summaryWithClient(clone,fixture.passengerId,'2027-06-03');
      assert.equal(account.saldo_centavos,'0');assert.equal(account.pagado_centavos,'10001');
    } finally {await clone.close();}
    assert.equal((await pool.query('select count(*)::int as n from cuentas_pasajeros')).rows[0].n,0);
    assert.deepEqual(fs.readFileSync(source),sourceBytes);
    console.log('ok | Importaciones abre desde el menú, descarga plantilla y ensaya Excel sobre otra copia');

    await page.getByLabel('Copia PGlite opcional').setInputFiles(copyFile);
    await page.getByRole('button',{name:'Ensayar en una copia',exact:true}).click();
    await page.getByText('El mismo lote ya estaba aplicado. Se confirmó la conciliación de esa copia.').waitFor();
    assert.deepEqual(fs.readFileSync(copyFile),copyBytes);
    console.log('ok | El reintento usa la copia descargada sin duplicar el lote ni alterar el respaldo');

    const csvs=[];
    for(const [name,rows] of Object.entries(fixture.tables)) {
      const file=path.join(directory,name+'.csv'),separator=name==='PAGOS'?',':';';
      const copied=structuredClone(rows);
      if(name==='PAGOS') copied[2][7]=JSON.stringify(JSON.parse(copied[2][7]),null,2);
      fs.writeFileSync(file,'\uFEFF'+copied.map(row=>row.map(value=>'"'+String(value??'').replaceAll('"','""')+'"').join(separator)).join('\r\n'));
      csvs.push(file);
    }
    const csvBytes=csvs.map(file=>fs.readFileSync(file));
    await page.getByLabel('Copia PGlite opcional').setInputFiles([]);
    await page.getByLabel('Planilla histórica').setInputFiles(csvs);
    await page.getByLabel('Identificador de lote').fill('ensayo-ui-csv');
    await page.getByRole('button',{name:'Ensayar en una copia',exact:true}).click();
    await page.locator('[data-import-success]').getByText('Lote ensayo-ui-csv',{exact:true}).waitFor();
    for(const [index,file] of csvs.entries()) assert.deepEqual(fs.readFileSync(file),csvBytes[index]);
    console.log('ok | Los cuatro CSV con JSON multilínea completan el mismo ensayo sin modificar sus archivos');

    const book1904=xlsx.read(fs.readFileSync(source),{type:'buffer',cellDates:false,cellNF:true});
    book1904.Workbook??={};book1904.Workbook.WBProps??={};book1904.Workbook.WBProps.date1904=true;
    book1904.Sheets.CUOTAS.E2.v-=1462;
    const source1904=path.join(directory,'fecha-1904.xlsx');fs.writeFileSync(source1904,xlsx.write(book1904,{type:'buffer',bookType:'xlsx'}));
    await page.getByLabel('Planilla histórica').setInputFiles(source1904);
    await page.getByLabel('Identificador de lote').fill('ensayo-ui-1904');
    await page.getByRole('button',{name:'Ensayar en una copia',exact:true}).click();
    await page.locator('[data-import-success]').getByText('Lote ensayo-ui-1904',{exact:true}).waitFor();
    console.log('ok | El calendario Excel de 1900 y el de 1904 conservan el día sin desplazamiento de huso horario');

    for(const width of [1440,390]) {
      await page.setViewportSize({width,height:1000});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
      const submit=await page.getByRole('button',{name:'Ensayar en una copia',exact:true}).boundingBox();
      assert.ok(submit.x>=0&&submit.x+submit.width<=width+1);
      for(const optIn of await page.locator('.admin-import-optin').all()) {
      const optInLayout=await optIn.evaluate(label=>{
        const input=label.querySelector('input').getBoundingClientRect(),text=label.querySelector('span').getBoundingClientRect();
        return {sameLine:Math.abs(input.y-text.y)<=4,separated:text.x>input.right,inside:text.right<=innerWidth+1};
      });
      assert.deepEqual(optInLayout,{sameLine:true,separated:true,inside:true});
      }
      await page.screenshot({path:require('node:os').tmpdir()+'/eaa-importaciones-panel-'+width+'.png',fullPage:true});
    }
    const previousDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Descargar copia del ensayo'}).click();
    const previousFile=path.join(directory,'ultimo-exitoso.tar.gz');await(await previousDownload).saveAs(previousFile);
    const previousBytes=fs.readFileSync(previousFile);
    book.Sheets.CUOTAS.D2={t:'n',v:40,f:'20+20'};
    const formulaFile=path.join(directory,'formula.xlsx');fs.writeFileSync(formulaFile,xlsx.write(book,{type:'buffer',bookType:'xlsx'}));
    await page.getByLabel('Planilla histórica').setInputFiles(formulaFile);
    await page.getByRole('button',{name:'Ensayar en una copia',exact:true}).click();
    await page.getByText(/CUOTAS.*fila 2.*D2/).waitFor();
    await page.locator('[data-import-success]').getByText('Lote ensayo-ui-1904',{exact:true}).waitFor();
    const preservedDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Descargar copia del ensayo'}).click();
    const preservedFile=path.join(directory,'conservada-tras-error.tar.gz');await(await preservedDownload).saveAs(preservedFile);
    assert.equal(fs.readFileSync(preservedFile).equals(previousBytes),true);
    const rejectedDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Descargar diagnóstico del intento'}).click();
    const rejectedFile=path.join(directory,'diagnostico-rechazado.json');await(await rejectedDownload).saveAs(rejectedFile);
    const rejectedResult=JSON.parse(fs.readFileSync(rejectedFile,'utf8'));
    assert.equal(rejectedResult.ok,false);assert.equal(rejectedResult.copiaBase64,undefined);
    assert.equal(rejectedResult.observaciones[0].celda,'D2');
    assert.doesNotMatch(JSON.stringify(rejectedResult),/00990070|Ensayo reservado|20\+20/);
    assert.equal((await pool.query('select count(*)::int as n from pagos_manuales')).rows[0].n,0);
    console.log('ok | Fórmulas devuelven diagnóstico por celda y conservan la copia del último lote conciliado');
    await page.getByLabel('Planilla histórica').setInputFiles(source);
    const endpoint='**/api/admin/importaciones/local/ensayar';
    await page.route(endpoint,route=>route.abort('failed'));
    await page.getByRole('button',{name:'Ensayar en una copia',exact:true}).click();
    await page.getByText('No pudimos conectar con el servidor. Revisá la conexión y volvé a intentar.',{exact:true}).waitFor();
    await page.locator('[data-import-success]').getByText('Lote ensayo-ui-1904',{exact:true}).waitFor();
    const networkDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Descargar copia del ensayo'}).click();
    const networkFile=path.join(directory,'conservada-tras-red.tar.gz');await(await networkDownload).saveAs(networkFile);
    assert.equal(fs.readFileSync(networkFile).equals(previousBytes),true);
    await page.unroute(endpoint);
    console.log('ok | Un fallo de red conserva la descarga y el lote del último ensayo conciliado');

    const altaTables=structuredClone(fixture.tables);
    const {rows:[target]}=await pool.query('select plan_pago_id from pasajeros where id=$1',[fixture.passengerId]);
    altaTables.PASAJEROS[0].push('pasajero_nombre','pasajero_apellido','pasajero_estado','plan_id','pasajero_numeracion');
    altaTables.PASAJEROS[1][1]='00990071';
    altaTables.PASAJEROS[1].push('Alta ficticia desde panel','Apellido explícito','activo',target.plan_pago_id,'sin_numeracion');
    for(const name of ['CUOTAS','PAGOS']) for(const row of altaTables[name].slice(1)) row[1]='00990071';
    const altaBook=xlsx.utils.book_new();
    for(const [name,rows] of Object.entries(altaTables)) xlsx.utils.book_append_sheet(altaBook,xlsx.utils.aoa_to_sheet(rows),name);
    const altaFile=path.join(directory,'alta-ficticia.xlsx');
    fs.writeFileSync(altaFile,xlsx.write(altaBook,{type:'buffer',bookType:'xlsx'}));
    const altaBytes=fs.readFileSync(altaFile);
    const optIn=page.getByRole('checkbox',{name:'Crear pasajeros faltantes solo en la copia del ensayo'});
    assert.equal(await optIn.isChecked(),false);
    await page.getByLabel('Planilla histórica').setInputFiles(altaFile);
    await page.getByLabel('Identificador de lote').fill('alta-panel-ficticia');
    await optIn.check();
    const altaResponse=page.waitForResponse(response=>response.url().endsWith('/api/admin/importaciones/local/ensayar'));
    await page.getByRole('button',{name:'Ensayar en una copia',exact:true}).click();
    const altaResult=await(await altaResponse).json();
    assert.equal(altaResult.ok,true);assert.equal(altaResult.personas_creadas,1);assert.equal(altaResult.vinculos_creados,1);
    await page.getByText('Altas del lote en la copia — Personas creadas: 1 · Pasajeros vinculados: 1. La base abierta sigue intacta.',{exact:true}).waitFor();
    const altaDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Descargar copia del ensayo'}).click();
    const altaCopy=path.join(directory,'alta-panel.tar.gz');await(await altaDownload).saveAs(altaCopy);
    const altaClone=await crearPoolLocal({copia:new Blob([fs.readFileSync(altaCopy)])});
    try {
      const {rows:[created]}=await altaClone.query(`select p.id,pe.nombre,pe.apellido from pasajeros p
        join personas pe on pe.id=p.persona_id where pe.numero_documento='00990071'`);
      assert.equal(created.nombre,'Alta ficticia desde panel');assert.equal(created.apellido,'Apellido explícito');
      const summary=await require('../../lib/student-accounts').summaryWithClient(altaClone,created.id,'2027-06-03');
      assert.equal(summary.saldo_centavos,'0');assert.equal(summary.pagado_centavos,'10001');
    } finally {await altaClone.close();}
    assert.equal((await pool.query("select count(*)::int as n from personas where numero_documento='00990071'")).rows[0].n,0);
    assert.deepEqual(fs.readFileSync(altaFile),altaBytes);
    await page.reload();await page.getByRole('heading',{name:'Ensayo local',exact:true}).waitFor();
    assert.equal(await optIn.isChecked(),false);
    console.log('ok | El opt-in crea el pasajero histórico en la copia conciliada y se desactiva al reabrir');

    const planTables=structuredClone(fixture.tables);
    const metadata={nombre:'Plan histórico ficticio del panel',version:7,moneda:'ARS',condiciones:'Condiciones privadas de prueba',
      fuente:'Documento reservado ficticio',referencia:'Referencia privada del panel',plan_actual_id:target.plan_pago_id};
    planTables.PASAJEROS[0].push('plan_historico');planTables.PASAJEROS[1][5]='200,03';planTables.PASAJEROS[1].push(JSON.stringify(metadata,null,2));
    planTables.VIAJES_GRUPOS[1][2]='200,03';planTables.CUOTAS[0].push('cuota_concepto');
    planTables.CUOTAS[1][3]='80';planTables.CUOTAS[1][7]='80,25';planTables.CUOTAS[1].push('Anticipo histórico informado');
    planTables.CUOTAS[2][3]='120,03';planTables.CUOTAS[2].push('Saldo histórico informado');
    planTables.PAGOS[2][3]='200,03';planTables.PAGOS[2][7]=JSON.stringify([{cuota_numero:'1',monto:'80'},{cuota_numero:'2',monto:'120,03'}]);
    const planBook=xlsx.utils.book_new();
    for(const [name,rows] of Object.entries(planTables)) xlsx.utils.book_append_sheet(planBook,xlsx.utils.aoa_to_sheet(rows),name);
    const planFile=path.join(directory,'plan-historico.xlsx');fs.writeFileSync(planFile,xlsx.write(planBook,{type:'buffer',bookType:'xlsx'}));
    const planBytes=fs.readFileSync(planFile);
    const planFlag=page.getByRole('checkbox',{name:'Crear planes históricos separados solo en la copia del ensayo'});
    assert.equal(await planFlag.isChecked(),false);
    await optIn.check();await planFlag.check();assert.equal(await optIn.isChecked(),false);
    await optIn.check();assert.equal(await planFlag.isChecked(),false);await planFlag.check();
    await page.getByLabel('Planilla histórica').setInputFiles(planFile);
    await page.getByLabel('Identificador de lote').fill('plan-historico-panel');
    const planResponse=page.waitForResponse(response=>response.url().endsWith('/api/admin/importaciones/local/ensayar'));
    await page.getByRole('button',{name:'Ensayar en una copia',exact:true}).click();
    const planResult=await(await planResponse).json();assert.equal(planResult.ok,true);assert.equal(planResult.planes_historicos_creados,1);
    const {copiaBase64:planSnapshot,...planDiagnostic}=planResult;
    assert.doesNotMatch(JSON.stringify(planDiagnostic),/Condiciones privadas|Documento reservado|Referencia privada/);
    await page.getByText('Planes históricos creados en la copia: 1. Los planes anteriores y la base abierta siguen intactos.',{exact:true}).waitFor();
    const planDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Descargar copia del ensayo'}).click();
    const planCopy=path.join(directory,'plan-panel.tar.gz');await(await planDownload).saveAs(planCopy);
    const planClone=await crearPoolLocal({copia:new Blob([fs.readFileSync(planCopy)])});
    try {
      const summary=await require('../../lib/student-accounts').summaryWithClient(planClone,fixture.passengerId,'2027-06-03');
      assert.equal(summary.cuenta.total_centavos,'20003');assert.equal(summary.cuenta.plan_version,7);assert.equal(summary.saldo_centavos,'0');
      assert.equal(summary.cuotas[0].segundo_importe_centavos,'8025');
      assert.equal((await planClone.query('select activo from planes_pago where id=$1',[summary.cuenta.plan_id])).rows[0].activo,false);
      assert.equal((await planClone.query('select total_centavos::text from condiciones_planes where plan_id=$1',[target.plan_pago_id])).rows[0].total_centavos,'10001');
    } finally {await planClone.close();}
    assert.equal((await pool.query('select plan_pago_id from pasajeros where id=$1',[fixture.passengerId])).rows[0].plan_pago_id,target.plan_pago_id);
    assert.equal((await pool.query('select count(*)::int as n from cuentas_pasajeros')).rows[0].n,0);
    assert.deepEqual(fs.readFileSync(planFile),planBytes);
    await page.getByLabel('Copia PGlite opcional').setInputFiles(planCopy);
    await page.getByRole('button',{name:'Ensayar en una copia',exact:true}).click();
    await page.getByText('El mismo lote ya estaba aplicado. Se confirmó la conciliación de esa copia.').waitFor();
    await page.reload();await page.getByRole('heading',{name:'Ensayo local',exact:true}).waitFor();
    assert.equal(await planFlag.isChecked(),false);assert.equal(await optIn.isChecked(),false);
    console.log('ok | El plan histórico separado concilia, queda inactivo y conserva la oferta original y el replay');

    db.__test.setPool({query:pool.query,connect:pool.connect,on(){}});
    await page.reload();await page.getByText(/El ensayo requiere una base PGlite local/).waitFor();
    assert.equal(await page.getByRole('button',{name:'Ensayar en una copia',exact:true}).isDisabled(),true);
    db.__test.setPool(pool);
    assert.deepEqual(errors,[]);
    console.log('ok | La pantalla informa la dependencia local y deshabilita el ensayo para un pool PostgreSQL');
  } finally {
    await browser?.close();await new Promise(resolve=>server.close(resolve));await pool.close();
    fs.rmSync(directory,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
