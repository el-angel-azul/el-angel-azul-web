require('../helpers/sin-secretos');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-ficticio',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:randomUUID()});
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'/Users/agustinobregon/.npm/_npx/31e32ef8478fbf80/node_modules/playwright');
const {crearPoolLocal}=require('../helpers/pglite-pool'),bundle=require('../helpers/local-bundle');
const db=require('../../lib/db'),attention=require('../../lib/attention');
const types=['DNI','Pasaporte','LC','LE'];
async function seed(pool){
 const base=await require('../helpers/local-import-fixture').seedLocalImportTarget(pool);
 const target=(await pool.query('select p.*,g.colegio_id from pasajeros p join grupos g on g.id=p.grupo_id where p.id=$1',[base.passengerId])).rows[0];
 const contract=(await pool.query('update contratos set inscripcion_abierta=true where id=$1 returning inscripcion_codigo',[target.contrato_id])).rows[0];
 const numeric={formato:2,procedencia:{fuente:'Listado original ficticio',referencia:'Referencia privada numérica'},entradas:[]};
 const tutors={formato:2,procedencia:{fuente:'Solicitudes originales ficticias',referencia:'Referencia privada familiar'},solicitudes:[]};
 const passengers=[];
 for(const [index,tipo]of types.entries()){
  const data=require('../helpers/ficha-ficticia')({colegioId:target.colegio_id,planPagoId:target.plan_pago_id,documento:'00990072'});data.pasajeroTipoDocumento=tipo;data.pasajeroNombre='Persona '+tipo;
  const pending=await db.insertFichaPublica(data,await db.contextoInscripcion({codigo:contract.inscripcion_codigo}));
  const detail=await attention.ficha(pending.id),approval=await attention.review(pending.id,{estado:'aprobada',version:detail.version,familiaConfirmo:true,planCondicionesVersion:detail.plan.version,planVersion:detail.plan.planVersion},'admin');
  passengers.push(approval.pasajeroId);
  const identity={contratoCodigo:'70027',tipoDocumento:tipo,numeroDocumento:'00990072',grupoId:target.grupo_id,viajeId:target.viaje_id};
  numeric.entradas.push({...identity,numeroCliente:String(43000+index),registradoEn:'2025-03-04T13:14:15.123Z',operadorOriginal:'Operador original ficticio',individual:{numero:'70027-'+String(7+index).padStart(2,'0'),correlativo:String(7+index),fichaId:pending.id}});
  tutors.solicitudes.push({clave:'solicitud-'+tipo,pasajero:{...identity,nombre:data.pasajeroNombre,apellido:data.pasajeroApellido},tutor:{nombre:'Marta',apellido:'Tutor tipado',tipoDocumento:'Pasaporte',numeroDocumento:'AB009974',cuilCuit:'20123456786',celular:'3794123456',email:'familia@example.com',parentesco:'Madre',aceptaCondiciones:true},registradoEn:'2025-03-04T13:14:15.123Z',operadorOriginal:'Operador original ficticio'});
 }
 const dto=await db.listPasajerosAdmin();
 const legacyMissing=dto.find(row=>row.pasajero_uuid===base.passengerId);
 assert.equal(legacyMissing.id,base.passengerId);assert.equal(legacyMissing.tipo_documento,'DNI');
 assert.equal((await pool.query('select legacy_id from pasajeros where id=$1',[base.passengerId])).rows[0].legacy_id,null);
 for(const [index,tipo]of types.entries()){
  const row=dto.find(item=>item.pasajero_uuid===passengers[index]);
  assert.equal(row.tipo_documento,tipo);assert.equal(row.id,(tipo==='DNI'?'':tipo+':')+'00990072::'+target.viaje_id);
 }
 return {numeric,tutors,passengers};
}
async function state(pool){return (await pool.query(`select (select count(*)::int from fichas_tutor) as fichas,(select count(*)::int from clientes_estudiantiles) as clientes,(select count(*)::int from contratos_individuales) as individuales,(select count(*)::int from responsables) as responsables,(select count(*)::int from pasajero_responsables) as vinculos,(select count(*)::int from portal_identidades) as identidades,(select count(*)::int from portal_invitaciones) as invitaciones,(select count(*)::int from portal_sesiones) as sesiones`)).rows[0];}
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-tutores-tipados-ui-')),pool=await crearPoolLocal();
 const storage=bundle.createMemoryStorage();let browser,server,restored;
 db.__test.setPool(pool);
 try{
  const source=await seed(pool),raw=structuredClone(source),before=await state(pool),files={};
  for(const [kind,data]of [['numeraciones',source.numeric],['tutores',source.tutors]]){files[kind]=path.join(dir,kind+'.json');fs.writeFileSync(files[kind],JSON.stringify(data,null,2));}
  const originals=new Map(Object.values(files).map(file=>[file,fs.readFileSync(file)]));
  browser=await chromium.launch({channel:'chrome'});
  async function start(target,objects){db.__test.setPool(target);server=require('../../server').createAppServer({localBundleStorage:objects});await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});return 'http://127.0.0.1:'+server.address().port;}
  async function contextFor(origin){const ctx=await browser.newContext({viewport:{width:1480,height:1100}});await ctx.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());assert.equal((await ctx.request.post(origin+'/api/admin/login',{headers:{Origin:origin},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}})).status(),200);return ctx;}
  let origin=await start(pool,storage),context=await contextFor(origin),page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
  await page.goto(origin+'/admin/#/admin/configuracion');await page.waitForLoadState('networkidle');
  const category=page.locator('.admin-business-sidebar [data-admin-category=configuracion]');await category.locator('a').click();
  await page.getByRole('navigation',{name:'Secciones de Configuración',exact:true}).getByRole('link',{name:'Importaciones',exact:true}).click();await page.getByRole('heading',{name:'Ensayo local',exact:true}).waitFor();
  async function importSource(kind,backup){
   await page.getByLabel('Tipo de importación',{exact:true}).selectOption(kind);await page.getByLabel('Identificador de lote').fill('tipos-ui-'+kind);
   await page.locator('input[name=planilla]').setInputFiles(files[kind]);await page.getByLabel('Copia PGlite opcional').setInputFiles(backup?[backup]:[]);
   const response=page.waitForResponse(r=>r.url()===origin+'/api/admin/importaciones/local/'+kind&&r.request().method()==='POST');
   await page.getByRole('button',{name:'Ensayar en una copia',exact:true}).click();const reply=await response,data=await reply.json();const {paqueteBase64,...diagnostic}=data;
   assert.equal(reply.status(),200);assert.equal(data.ok,true,JSON.stringify(diagnostic));assert.doesNotMatch(JSON.stringify(diagnostic),/00990072|AB009974|Referencia privada|Operador original/);
   const success=page.locator('[data-import-success]');await success.getByText('Lote tipos-ui-'+kind,{exact:true}).waitFor();
   const pending=page.waitForEvent('download');await success.getByRole('button',{name:'Descargar copia del ensayo',exact:true}).click();const file=path.join(dir,kind+'.eaa-local.gz');await(await pending).saveAs(file);
   assert.deepEqual(fs.readFileSync(file),Buffer.from(paqueteBase64,'base64'));assert.deepEqual(await state(pool),before);return {file,data};
  }
  const numbers=await importSource('numeraciones');assert.equal(numbers.data.clientes_creados,4);assert.equal(numbers.data.individuales_creados,4);const numberBytes=fs.readFileSync(numbers.file);
  const tutors=await importSource('tutores',numbers.file);assert.equal(tutors.data.pendientes,4);assert.equal(tutors.data.vinculos_creados,0);assert.equal(tutors.data.accesos_creados,0);assert.deepEqual(fs.readFileSync(numbers.file),numberBytes);
  for(const [file,bytes]of originals)assert.deepEqual(fs.readFileSync(file),bytes);assert.deepEqual(source,raw);
  restored=await bundle.restoreLocalBundle(fs.readFileSync(tutors.file));const pendingState=await state(restored.pool);assert.equal(pendingState.fichas,4);assert.equal(pendingState.clientes,4);assert.equal(pendingState.individuales,4);assert.equal(pendingState.vinculos,before.vinculos);assert.equal(pendingState.invitaciones,0);
  console.log('ok | Menú Importaciones: numeraciones y tutores V2 recorren API real, dos descargas y restauración; fuente/base abierta intactas');
  await context.close();await new Promise(resolve=>server.close(resolve));server=null;
  origin=await start(restored.pool,restored.storage);context=await contextFor(origin);page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/admin/#/admin/fichas');await page.locator('[data-admin-fichas-tipo=tutor]').click();await page.locator('.admin-tutor-table').waitFor();
  const actual=(await restored.pool.query('select f.id,f.pasajero_tipo_documento,p.legacy_id,p.id as pasajero_id from fichas_tutor f join pasajeros p on p.id=f.pasajero_id order by f.pasajero_tipo_documento')).rows;
  assert.equal(actual.length,4);
  for(const row of actual){
   const form=page.locator(`[data-tutor-review="${row.id}"]`),tableRow=form.locator('xpath=ancestor::tr');
   await tableRow.locator('details summary').click();
   assert.ok((await tableRow.locator('td').nth(1).innerText()).includes(row.pasajero_tipo_documento+' 00990072'));
   const options=await form.locator('[name=pasajero_id] option').allTextContents();assert.equal(options.length,2);assert.ok(options[1].startsWith(row.pasajero_tipo_documento+' 00990072 ·'));
   assert.equal(await form.locator('[name=pasajero_id]').inputValue(),row.legacy_id||row.pasajero_id);
   await form.locator('[name=estado_revision]').selectOption('revisada');await form.getByRole('button',{name:'Guardar revisión del tutor',exact:true}).click();
   await form.locator('[data-tutor-review-message]').getByText(/confirmá la verificación/).waitFor();
   assert.equal((await restored.pool.query('select estado_revision from fichas_tutor where id=$1',[row.id])).rows[0].estado_revision,'pendiente');
   await form.locator('[name=identidad_verificada]').check();
   const response=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().includes('/api/google-sheets'));
   await form.getByRole('button',{name:'Guardar revisión del tutor',exact:true}).click();const reply=await response;assert.equal(reply.status(),200,await reply.text());
   await page.getByText('Revisión del tutor guardada. El vínculo corresponde únicamente al viaje elegido.',{exact:true}).waitFor();
   assert.equal((await restored.pool.query('select estado_revision from fichas_tutor where id=$1',[row.id])).rows[0].estado_revision,'revisada');
  }
  const verified=await state(restored.pool);assert.equal(verified.vinculos,before.vinculos+4);assert.equal(verified.invitaciones,0);assert.equal(verified.sesiones,0);
  await page.locator('.admin-tutor-table').screenshot({path:process.env.EAA_E2E_SCREENSHOT||require('node:os').tmpdir()+'/eaa-tutores-tipados-ui.png'});
  console.log('ok | Revisión UI real: cuatro tipos/igual número muestran solo su candidato, label correcto y exigen verificación humana antes de vincular');
  // Una adhesión recibida aún no crea el pasajero: el estado debe ser verificable.
  const pendingTarget=(await restored.pool.query('select p.*,g.colegio_id,c.inscripcion_codigo from pasajeros p join grupos g on g.id=p.grupo_id join contratos c on c.id=p.contrato_id where p.id=$1',[source.passengers[0]])).rows[0];
  const pendingData=require('../helpers/ficha-ficticia')({colegioId:pendingTarget.colegio_id,planPagoId:pendingTarget.plan_pago_id,documento:'AB009975'});
  pendingData.pasajeroTipoDocumento='Pasaporte';pendingData.pasajeroNombre='Persona sin pasajero';
  const adhesion=await db.insertFichaPublica(pendingData,await db.contextoInscripcion({codigo:pendingTarget.inscripcion_codigo}));
  const request=await db.insertFichaTutor({pasajeroTipoDocumento:'Pasaporte',pasajeroNumeroDocumento:'AB009975',pasajeroNombre:pendingData.pasajeroNombre,pasajeroApellido:pendingData.pasajeroApellido,...source.tutors.solicitudes[0].tutor});
  await page.reload();await page.locator('[data-admin-fichas-tipo=tutor]').click();
  let edgeForm=page.locator(`[data-tutor-review="${request.id}"]`),edgeRow=edgeForm.locator('xpath=ancestor::tr');await edgeForm.waitFor({state:'attached'});
  assert.equal(await edgeRow.locator('.admin-pasajeros-status').innerText(),'Tiene ficha, todavía no es pasajero');
  assert.equal(await edgeForm.locator('[name=pasajero_id] option').count(),1);
  assert.equal((await restored.pool.query('select i.pasajero_id from fichas_adhesion f join inscripciones i on i.id=f.inscripcion_id where f.id=$1',[adhesion.id])).rows[0].pasajero_id,null);
  const pendingDetail=await attention.ficha(adhesion.id),approved=await attention.review(adhesion.id,{estado:'aprobada',version:pendingDetail.version,familiaConfirmo:true,planCondicionesVersion:pendingDetail.plan.version,planVersion:pendingDetail.plan.planVersion},'admin');
  await page.reload();await page.locator('[data-admin-fichas-tipo=tutor]').click();edgeForm=page.locator(`[data-tutor-review="${request.id}"]`);edgeRow=edgeForm.locator('xpath=ancestor::tr');await edgeForm.waitFor({state:'attached'});
  assert.equal(await edgeRow.locator('.admin-pasajeros-status').innerText(),'Pasajero registrado');
  await edgeRow.locator('details summary').click();const edgeOptions=edgeForm.locator('[name=pasajero_id] option');assert.equal(await edgeOptions.count(),2);
  const correct=(await db.listPasajerosAdmin()).find(row=>row.pasajero_uuid===approved.pasajeroId);assert.equal(await edgeOptions.nth(1).getAttribute('value'),correct.id);assert.ok((await edgeOptions.nth(1).innerText()).startsWith('Pasaporte AB009975 · '));
  await edgeForm.locator('[name=pasajero_id]').selectOption(correct.id);assert.equal(await edgeForm.locator('[data-tutor-trip-context]').innerText(),await edgeOptions.nth(1).innerText());
  assert.equal((await restored.pool.query('select count(*)::int as n from pasajero_responsables where ficha_tutor_id=$1',[request.id])).rows[0].n,0);
  console.log('ok | Adhesión pendiente sin PAX no se presenta registrada ni ofrece candidatos; aprobación normal habilita únicamente el viaje correcto, sin vincular al tutor');
  await page.goto(origin+'/admin/#/admin/atencion?'+new URLSearchParams({vista:'pasajeros',id:source.passengers[1],seccion:'acceso'}));
  const widget=page.locator('[data-at-portal-access]');await widget.locator('[name=destinatario]').waitFor();
  const guardian=widget.locator('[name=destinatario] option').filter({hasText:'Marta Tutor tipado'});assert.equal(await guardian.count(),1);await widget.locator('[name=destinatario]').selectOption(await guardian.getAttribute('value'));
  await widget.locator('[name=verificado]').check();await widget.getByRole('button',{name:'Generar enlace individual',exact:true}).click();await widget.locator('[data-portal-link]').waitFor();
  const link=await widget.locator('[data-portal-link]').inputValue();assert.equal(new URL(link).origin,origin);
  const family=await browser.newContext();await family.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());const client=await family.newPage();client.on('pageerror',e=>errors.push(e.message));await client.goto(link);await client.locator('[data-portal-passenger]').waitFor();
  const me=await family.request.get(origin+'/api/portal/me');assert.equal(me.status(),200);const identity=await me.json();assert.deepEqual(new Set(identity.pasajeros.map(p=>p.id)),new Set(source.passengers));assert.equal(client.url().includes('acceso='),false);
  assert.equal((await family.request.post(origin+'/api/portal/logout',{headers:{Origin:origin},data:{}})).status(),200);assert.deepEqual(errors,[]);
  console.log('ok | Responsable verificado genera invitación desde UI y abre portal normal con los cuatro pasajeros exactos; cierre de sesión completado');
 }finally{
  await browser?.close();if(server?.listening)await new Promise(resolve=>server.close(resolve));db.__test.setPool(null);if(restored)await restored.pool.close();await pool.close();fs.rmSync(dir,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e.stack||e.message);process.exitCode=1;});
