require('../helpers/sin-secretos');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomUUID}=require('node:crypto'),{spawn}=require('node:child_process');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:randomUUID()});
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const xlsx=require(process.env.EAA_XLSX_PATH||process.env.E2E_XLSX_PATH);
const {PDFDocument}=require('pdf-lib'),db=require('../../lib/db'),documents=require('../../lib/documents');
const bundle=require('../helpers/local-bundle');
(async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-bundle-chrome-'));
 const pool=await require('../helpers/pglite-pool').crearPoolLocal();db.__test.setPool(pool);
 const storage=bundle.createMemoryStorage();documents.__test.setStorage(storage.forBucket('documentos'));
 const fixture=await require('../helpers/local-import-fixture').seedLocalImportTarget(pool);
 const {rows:[pax]}=await pool.query('select contrato_id,viaje_id from pasajeros where id=$1',[fixture.passengerId]);
 await pool.query("update viajes set fecha_salida='2027-11-10',fecha_regreso='2027-11-17' where id=$1",[pax.viaje_id]);
 const contracts=require('../../lib/group-contract');
 await contracts.save(pax.contrato_id,{revision:0,suscriptores:[{nombre:'Suscriptor ficticio Uno',dni:'99001001',telefono:'',email:''},
  {nombre:'Suscriptor ficticio Dos',dni:'99001002',telefono:'',email:''}],fecha_limite_pago:'2027-10-10'},'admin');
 const pdf=await PDFDocument.create();pdf.addPage().drawText('Contrato ficticio del recorrido de restauracion');
 const pdfBytes=Buffer.from(await pdf.save());
 const uploaded=await documents.upload('contratos',pax.contrato_id,{id:randomUUID(),nombre:'Contrato ficticio.pdf',mime:'application/pdf',tipo:'contrato_firmado',contenidoBase64:pdfBytes.toString('base64')},'admin');
 const doc=await documents.review(uploaded.documento.id,{version:uploaded.documento._version,estado:'aprobado',visibleFamilia:false,observaciones:''},'admin');
 await contracts.recordSigned(pax.contrato_id,{documentoId:doc.id,fechaFirma:'2026-01-01',confirmada:true,revision:1,servicios:'Servicios ficticios documentados',condiciones:'Condiciones ficticias documentadas'},'admin');
 const server=require('../../server').createAppServer({localBundleStorage:storage});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;let browser,child;
 try {
  const book=xlsx.utils.book_new();for(const [name,rows]of Object.entries(fixture.tables))xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet(rows),name);
  const source=path.join(directory,'ficticio.xlsx');fs.writeFileSync(source,xlsx.write(book,{type:'buffer',bookType:'xlsx'}));const sourceBytes=fs.readFileSync(source);
  browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
  const context=await browser.newContext({viewport:{width:1440,height:1100}}),allowed=new Set([origin]);
  await context.route('**/*',route=>[...allowed].some(base=>route.request().url().startsWith(base+'/'))?route.continue():route.abort());
  const library=process.env.E2E_XLSX_PATH||path.join(path.dirname(require.resolve(process.env.EAA_XLSX_PATH)),'dist/xlsx.full.min.js');
  await context.route('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',route=>route.fulfill({path:library,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'}}));
  const login=await context.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}});assert.equal(login.status(),200);
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/admin/#/admin/configuracion?vista=importaciones');
  await page.getByRole('heading',{name:'Ensayo local',exact:true}).waitFor();
  const exportDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Descargar copia local con documentos',exact:true}).click();
  const download=await exportDownload;assert.equal(download.suggestedFilename(),'copia-local.eaa-local.gz');
  const backup=path.join(directory,'copia.eaa-local.gz');await download.saveAs(backup);const backupBytes=fs.readFileSync(backup);
  const renamedBackup=path.join(directory,'copia-con-otro-nombre.out.gz');fs.writeFileSync(renamedBackup,backupBytes);
  await page.getByLabel('Identificador de lote').fill('bundle-chrome-ficticio');
  await page.getByLabel('Planilla histórica').setInputFiles(source);
  await page.getByLabel('Copia PGlite opcional').setInputFiles(renamedBackup);
  await page.getByRole('button',{name:'Ensayar en una copia',exact:true}).click();
  await page.getByRole('button',{name:'Descargar copia del ensayo',exact:true}).waitFor();
  const resultDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Descargar copia del ensayo',exact:true}).click();
  const result=await resultDownload;assert.equal(result.suggestedFilename(),'ensayo-historico.eaa-local.gz');
  const file=path.join(directory,'ensayo.eaa-local.gz');await result.saveAs(file);const fileBytes=fs.readFileSync(file);
  const restored=await bundle.restoreLocalBundle(fileBytes);
  try {
   const summary=await require('../../lib/student-accounts').summaryWithClient(restored.pool,fixture.passengerId,'2027-06-03');
   assert.equal(summary.saldo_centavos,'0');assert.equal(summary.pagado_centavos,'10001');
   const {rows:[signed]}=await restored.pool.query('select documento_id from condiciones_contratos_firmados where contrato_id=$1',[pax.contrato_id]);assert.equal(signed.documento_id,doc.id);
   assert.deepEqual(restored.storage.entries()[0].bytes,pdfBytes);
  } finally {await restored.pool.close();}
  assert.equal((await pool.query('select count(*)::int as n from cuentas_pasajeros')).rows[0].n,0);
  assert.deepEqual(fs.readFileSync(source),sourceBytes);assert.deepEqual(fs.readFileSync(backup),backupBytes);
  console.log('ok | El panel exporta y ensaya otra copia manteniendo contrato firmado, PDF y base original');
  child=spawn(process.execPath,[path.join(__dirname,'../dev-local.js'),'--libre','--restaurar-paquete',file],{env:{...process.env,PORT:'0'},stdio:['ignore','pipe','pipe']});
  let output='';const restoredOrigin=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('No inició el servidor restaurado.')),30000);
   child.once('exit',()=>{clearTimeout(timer);reject(Error('La restauración terminó antes de abrir.'));});
   child.stdout.on('data',data=>{output+=data;const found=output.match(/Local listo: (http:\/\/localhost:\d+)/);if(found){clearTimeout(timer);resolve(found[1]);}});
  });allowed.add(restoredOrigin);
  await page.goto(restoredOrigin+'/admin/#/admin/atencion?vista=pasajeros&id='+fixture.passengerId+'&seccion=cuenta');
  await page.getByRole('heading',{name:'Chequera del pasajero',exact:true}).waitFor();
  const detail=await context.request.get(restoredOrigin+'/api/admin/atencion/pasajeros/'+fixture.passengerId);assert.equal(detail.status(),200);
  const restoredPDF=await context.request.get(restoredOrigin+'/api/admin/documentos/'+doc.id+'/archivo');assert.equal(restoredPDF.status(),200);assert.deepEqual(await restoredPDF.body(),pdfBytes);
  await page.goto(restoredOrigin+'/admin/#/admin/configuracion?vista=importaciones');
  await page.getByRole('heading',{name:'Ensayo local',exact:true}).waitFor();
  for(const width of [1440,390]){await page.setViewportSize({width,height:1100});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);}
  assert.deepEqual(fs.readFileSync(file),fileBytes);assert.deepEqual(errors,[]);
  console.log('ok | Otra sesión local abre la cuenta y descarga el mismo PDF sin sembrar, migrar ni usar red externa');
  await page.goto(origin+'/admin/#/admin/configuracion?vista=importaciones');
  await page.getByRole('heading',{name:'Ensayo local',exact:true}).waitFor();
  let release,ready;const captured=new Promise(resolve=>{ready=resolve;});
  const exportURL=origin+'/api/admin/importaciones/local/copia';
  await page.route(exportURL,async route=>{
   const response=await route.fetch();ready();
   await new Promise(resolve=>{release=resolve;});
   await route.fulfill({response});
  });
  await page.evaluate(()=>{
   window.__eaaLateExportCancellations=0;
   const cancel=ReadableStream.prototype.cancel;
   ReadableStream.prototype.cancel=function(...args){window.__eaaLateExportCancellations++;return cancel.apply(this,args);};
  });
  let lateDownloads=0;page.on('download',()=>{lateDownloads++;});
  await page.getByRole('button',{name:'Descargar copia local con documentos',exact:true}).click();await captured;
  await page.locator('[data-admin-logout]').click();
  await page.getByRole('button',{name:'Ingresar al panel',exact:true}).waitFor();
  const lateResponse=page.waitForResponse(response=>response.url()===exportURL);release();
  assert.equal((await lateResponse).status(),200);
  // El cuerpo de un montaje obsoleto se cancela; no esperar lectura completa.
  await page.waitForFunction(()=>window.__eaaLateExportCancellations===1,{},{timeout:10000});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(lateDownloads,0);assert.deepEqual(errors,[]);
  console.log('ok | Cerrar sesión durante una exportación evita la descarga privada de una respuesta tardía');
 } finally {child?.kill('SIGTERM');await browser?.close();await new Promise(resolve=>server.close(resolve));db.__test.setPool(null);await pool.close();fs.rmSync(directory,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
