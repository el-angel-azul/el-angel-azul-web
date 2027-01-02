// Portal privado: accesos generados en UI, sesiones aisladas y datos ficticios.
require('../helpers/sin-secretos');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:'Prueba-portal-local-42',EAA_AGENTE1_PASSWORD:'Prueba-portal-agencia-42'});
const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');const {crearPoolLocal}=require('../helpers/pglite-pool');const db=require('../../lib/db');const {createAppServer}=require('../../server');
let pool,server,browser,base,guardian,plan;const pax=[];const results=[];
async function caso(name,fn){try{await fn();results.push(['ok',name]);}catch(error){results.push(['FALLA',name,error.message]);}console.log(results.at(-1).join(' | '));}
const {randomUUID}=require('node:crypto');
const accounts=require('../../lib/student-accounts');
const ledger=require('../../lib/payments-ledger');
const delinquency=require('../../lib/student-delinquency');
const shift=days=>new Date(Date.now()+days*86400000).toISOString().slice(0,10);
async function seed(context){
 const school=(await pool.query("insert into colegios(nombre) values('Colegio ficticio portal') returning id")).rows[0].id;
 const trip=(await pool.query("insert into viajes(categoria,nivel,destino,titulo,anio,estado) values('estudiantil','Secundaria','Bariloche 2027','Bariloche 2027',2027,'activo') returning id")).rows[0].id;
 const group=(await pool.query("insert into grupos(legacy_id,viaje_id,colegio_id,curso,division) values('portal-grupo-ui',$1,$2,'5°','A') returning id",[trip,school])).rows[0].id;
 const contract=(await pool.query("insert into contratos(legacy_id,viaje_id,grupo_id,codigo_contrato,estado) values('portal-contrato-ui',$1,$2,'PORTAL-UI-001','activo') returning id",[trip,group])).rows[0].id;
 plan=(await pool.query("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Dos cuotas de prueba',2) returning id",[contract])).rows[0].id;
 for(let i=0;i<3;i++){const person=(await pool.query('insert into personas(nombre,apellido,numero_documento) values($1,$2,$3) returning id',[['Lucía','Matías','Ajeno'][i],'González de Prueba',String(45111222+i)])).rows[0].id;pax.push((await pool.query('insert into pasajeros(legacy_id,persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id) values($1,$2,$3,$4,$5,$6) returning id',['portal-pax-'+i,person,trip,group,contract,plan])).rows[0].id);}
 guardian=(await pool.query("insert into responsables(nombre,apellido,email,telefono) values('María','Prueba','familia@example.com','3794123456') returning id")).rows[0].id;for(const id of pax.slice(0,2))await pool.query("insert into pasajero_responsables values($1,$2,'Madre',true)",[id,guardian]);
 const p=(await(await context.request.get(base+'/api/admin/finanzas/planes')).json()).planes[0];const saved=(await(await context.request.post(base+'/api/admin/finanzas/planes/'+plan,{headers:{Origin:base},data:{version:p.version,planVersion:p.planVersion,moneda:'ARS',total:'100.01',cuotas:[{concepto:'Primera cuota',vencimiento:shift(-35),monto:'40',segundoVencimiento:shift(-20),recargoSegundo:'25'},{concepto:'Segunda cuota',vencimiento:shift(60),monto:'60.01'}]}})).json()).plan;
 assert.equal((await context.request.post(base+'/api/admin/finanzas/pasajeros/'+pax[0]+'/confirmar',{headers:{Origin:base},data:{planId:plan,version:saved.version,planVersion:saved.planVersion}})).status(),201);await pool.query("insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,medio,concepto,actor_username) values(gen_random_uuid(),$1,'2026-11-27',1234,'transferencia','Cobro ficticio','admin')",[pax[0]]);
 await pool.query("insert into solicitudes_refinanciacion(id,pasajero_id,motivo,registrada_por) values(gen_random_uuid(),$1,'Seguimiento interno ficticio','admin')",[pax[0]]);
 const ficha=require('../helpers/ficha-ficticia')({colegioId:school,planPagoId:plan});assert.equal((await context.request.post(base+'/api/public/fichas',{headers:{Origin:base},data:ficha})).status(),201);
}
(async()=>{
 pool=await crearPoolLocal();db.__test.setPool(pool);server=createAppServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});const admin=await browser.newContext();const family=await browser.newContext();for(const context of [admin,family])await context.route('**/*',route=>(new URL(route.request().url()).origin===base || (process.env.E2E_FONTS==='online' && ['fonts.googleapis.com','fonts.gstatic.com'].includes(new URL(route.request().url()).hostname)))?route.continue():route.abort());assert.equal((await admin.request.post(base+'/api/admin/login',{headers:{Origin:base},data:{username:'admin',password:process.env.EAA_ADMIN_PASSWORD}})).status(),200);await seed(admin);const page=await admin.newPage();const client=await family.newPage();for(const p of [page,client]){p.setDefaultTimeout(8000);p.on('dialog',dialog=>dialog.accept());}await pool.query("update planes_pago set nombre='Nombre nuevo para futuras cuentas' where id=$1",[plan]);
 let link;const errors=[];for(const p of [page,client])p.on('pageerror',error=>errors.push(error.message));
 await caso('Sin acceso individual el portal no muestra el formulario de DNI ni información privada',async()=>{
  await client.goto(base+'/#/mi-viaje');await client.getByRole('heading',{name:'Necesitás tu enlace individual'}).waitFor();assert.equal(await client.locator('[name="dni"]').count(),0);assert.equal(await client.locator('[data-portal-passenger]').count(),0);
 });
 await caso('Pasajeros muestra el saldo real y permite generar acceso para un responsable vinculado',async()=>{
  await page.goto(base+'/admin/#/admin/pasajeros');await page.locator('[data-admin-pasajeros-open-profile="45111222"]').click();await page.getByRole('link',{name:'Acceso a Mi viaje',exact:true}).click();const widget=page.locator('[data-at-portal-access]');await widget.locator('[name="destinatario"]').selectOption('0');await widget.locator('[name="verificado"]').check();await widget.locator('[type="submit"]').click();await widget.locator('[data-portal-link]').waitFor();link=await widget.locator('[data-portal-link]').inputValue();assert.equal(new URL(link).origin,base);await page.getByRole('link',{name:'Chequera y pagos',exact:true}).click();await page.getByRole('heading',{name:'Pagos registrados por Caja'}).waitFor();await page.locator('[data-chequera]').getByText(/87,67/).first().waitFor();await page.getByRole('row').filter({hasText:'Cobro ficticio'}).waitFor();
 });
 await caso('La cuenta confirmada protege plan y contrato sin bloquear las correcciones personales',async()=>{
  await page.getByRole('link',{name:'Abrir ficha administrativa'}).click();
  await page.locator('[data-admin-pasajeros-open-edit]').click();const form=page.locator('[data-admin-pasajeros-edit-form]');assert.equal(await form.getByLabel('Contrato confirmado',{exact:true}).getAttribute('readonly'),'');assert.equal(await form.getByLabel('Plan confirmado',{exact:true}).inputValue(),'Dos cuotas de prueba · 2 cuotas');assert.equal(await form.getByLabel('Estado calculado de la cuenta',{exact:true}).inputValue(),'Saldo pendiente');await form.locator('[name="telefono"]').fill('3794999999');await form.locator('[type="submit"]').click();await page.locator('[data-admin-pasajeros-open-edit]').waitFor();await page.getByRole('link',{name:'Datos y tutor',exact:true}).click();await page.getByText('3794999999',{exact:true}).waitFor();
  await page.getByRole('link',{name:'Acceso a Mi viaje',exact:true}).click();const widget=page.locator('[data-at-portal-access]');await widget.locator('[name="destinatario"]').selectOption('0');await widget.locator('[name="verificado"]').check();
 });
 await caso('El enlace abre una sesión privada con dos pasajeros; el valor de acceso desaparece de la dirección',async()=>{
  await client.goto(link);await client.locator('[data-portal-passenger]').waitFor();await client.evaluate(()=>document.fonts.ready);assert.equal(await client.locator('[data-portal-passenger] option').count(),2);assert.equal(client.url().includes('acceso='),false);assert.equal(await client.evaluate(()=>document.cookie.includes('eaa_portal_session')),false);assert.match(await client.locator('[data-portal-balance]').innerText(),/87,67/);assert.match(await client.locator('[data-portal-details]').innerText(),/Cobro ficticio/);
 });
 await caso('Caja y el portal calculan el mismo saldo al cobrar y al anular',async()=>{
  const ledger=require('../../lib/payments-ledger');
  const accounts=require('../../lib/student-accounts');
  const today=require('../../lib/student-delinquency').todayInCordoba();
  const passengerId=pax[0];
  const endpoint=base+'/api/portal/pasajeros/'+passengerId+'/cuenta?incluir=pagos';
  const initial=await accounts.summary(passengerId);
  const compare=async expected=>{
   const response=await family.request.get(endpoint);
   assert.equal(response.status(),200);
   const portalAccount=await response.json();
   const internal=await accounts.summary(passengerId);
   assert.equal(portalAccount.saldo_centavos,expected);
   assert.equal(portalAccount.saldo_centavos,internal.saldo_centavos);
   assert.equal(portalAccount.pagado_centavos,internal.pagado_centavos);
   return portalAccount;
  };
  await compare(initial.saldo_centavos);
  const {pago}=await ledger.create({id:require('node:crypto').randomUUID(),pasajeroId:passengerId,
   fecha:today,monto:'1.23',medio:'efectivo',concepto:'Verificación ficticia de saldo'},'admin');
  const after=await compare(String(BigInt(initial.saldo_centavos)-123n));
  assert.ok(after.pagos.some(row=>row.id===pago.id&&row.estado==='confirmado'));
  await client.reload();
  await client.locator('[data-portal-balance]').getByText(/86,44/).waitFor();
  const paymentRow=client.getByRole('row').filter({hasText:'Verificación ficticia de saldo'});
  const receiptLink=paymentRow.getByRole('link',{name:'Descargar PDF'});
  const receiptPath=await receiptLink.getAttribute('href');
  const receipt=async expectedTitle=>{
   const pending=client.waitForEvent('download');
   await receiptLink.click();
   const file=await pending;
   assert.equal(file.suggestedFilename(),'comprobante-'+pago.id+'.pdf');
   const bytes=fs.readFileSync(await file.path());
   const pdf=await require('pdf-lib').PDFDocument.load(bytes);
   assert.equal(pdf.getTitle(),expectedTitle);
   assert.ok(pdf.getPageCount()>0);
  };
  await receipt('Comprobante de cobro confirmado');
  assert.equal((await family.request.get(base+receiptPath.replace(passengerId,pax[1]))).status(),404);
  assert.equal((await admin.request.get(base+receiptPath)).status(),401);

  await ledger.annul(pago.id,{version:pago._version,motivo:'Revertir el cobro ficticio'},'admin');
  const restored=await compare(initial.saldo_centavos);
  assert.ok(restored.pagos.some(row=>row.id===pago.id&&row.estado==='anulado'));
  await client.reload();
  await client.locator('[data-portal-balance]').getByText(/87,67/).waitFor();
  await client.getByRole('row').filter({hasText:'Verificación ficticia de saldo'}).getByText('Anulado',{exact:true}).waitFor();
  await receipt('Comprobante de cobro anulado');
  assert.match((await family.request.get(base+receiptPath)).headers()['cache-control'],/no-store/);
 });
 await caso('La familia descarga su ficha de adhesión y recibe un PDF real',async()=>{
  const downloaded=client.waitForEvent('download');await client.getByRole('link',{name:'Descargar ficha de adhesión en PDF'}).click();const download=await downloaded;const file=await download.path();assert.equal(fs.readFileSync(file).subarray(0,5).toString(),'%PDF-');
 });
 await caso('Desde el portal móvil se descarga la chequera y se consulta el estado de una solicitud propia',async()=>{
  await client.setViewportSize({width:390,height:844});
  const financing=client.locator('[data-portal-account]');
  await financing.getByText('Dos cuotas de prueba',{exact:true}).waitFor();
  await financing.getByText(/100,01/).waitFor();
  await financing.getByText(/Desde el 16 el recargo pasa a formar parte del precio/).waitFor();
  assert.match(await financing.locator('[data-portal-balance]').innerText(),/87,67/);
  const installments=financing.getByRole('region',{name:'Cuotas y vencimientos'});
  await installments.getByRole('row').filter({hasText:'Primera cuota'}).getByText(/Incluye.*25,00 de recargo/).waitFor();
  await installments.getByRole('row').filter({hasText:'Segunda cuota'}).getByText(/60,01/).first().waitFor();
  const section=client.locator('[data-portal-requests]');
  await section.getByText('En revisión',{exact:false}).waitFor();
  assert.doesNotMatch(await section.innerText(),/Seguimiento interno ficticio/);
  const downloaded=client.waitForEvent('download');
  await client.getByRole('link',{name:'Descargar chequera en PDF'}).click();
  const download=await downloaded;
  assert.equal(download.suggestedFilename(),'chequera.pdf');
  const pdf=await require('pdf-lib').PDFDocument.load(fs.readFileSync(await download.path()));
  assert.equal(pdf.getPageCount(),2);
 });
 await caso('El tutor inicia y firma otra adhesión para el mismo grupo desde Mi viaje',async()=>{
  await pool.query("update pasajeros set estado='activo' where id=$1",[pax[0]]);
  await client.reload();
  const link=client.getByRole('link',{name:'Inscribir a otro pasajero de este grupo'});
  await link.waitFor();
  const href=await link.getAttribute('href');
  assert.match(href,/^#\/inscripcion\?contrato=[a-f0-9-]+$/i);
  const other=await family.newPage();
  try {
    await other.goto(base+'/'+href);
    await other.getByRole('link',{name:'Completar mi ficha de adhesión'}).click();
    const form=other.locator('[data-ficha-adhesion-form]');
    await form.locator('[name="planPagoId"]').check();
    const data=require('../helpers/ficha-ficticia')({documento:'45111999'});
    for(const [name,value] of Object.entries(data)) {
      if(['pasajeroNacimiento','responsableNacimiento','firma','aceptaCondiciones'].includes(name)||value===undefined) continue;
      const field=form.locator(`[name="${name}"]`);
      if(!await field.count()) continue;
      if(await field.evaluate(node=>node.tagName==='SELECT')) await field.selectOption(value);
      else await field.fill(String(value));
    }
    for(const name of ['pasajeroNacimiento','responsableNacimiento']) {
      const [year,month,day]=data[name].split('-');
      const group=form.locator(`[data-dob-group="${name}"]`);
      await group.locator('[data-dob-day]').fill(day);
      await group.locator('[data-dob-month]').fill(month);
      await group.locator('[data-dob-year]').fill(year);
    }
    await form.locator('[data-ficha-signature-text]').fill('María Prueba');
    await form.locator('[name="aceptaCondiciones"]').check();
    await form.locator('[type="submit"]').click();
    await other.getByText('Recibimos tu ficha correctamente.').waitFor();
    const {rows:[submitted]}=await pool.query(`select c.codigo_contrato,i.origen,i.pasajero_id
      from fichas_adhesion f join inscripciones i on i.id=f.inscripcion_id join contratos c on c.id=i.contrato_id
      where f.pasajero_numero_documento='45111999'`);
    assert.deepEqual(submitted,{codigo_contrato:'PORTAL-UI-001',origen:'web',pasajero_id:null});
  } finally {
    await other.close();
  }
 });
 await caso('Cambiar de pasajero muestra su cuenta y los identificadores de otra familia no abren recursos',async()=>{
  await client.locator('[data-portal-passenger]').selectOption(pax[1]);await client.getByText('La agencia todavía no confirmó los importes y vencimientos de tu cuenta. Consultanos para revisarlos.').waitFor();assert.equal((await family.request.get(base+'/api/portal/pasajeros/'+pax[2]+'/cuenta')).status(),404);assert.equal((await family.request.get(base+'/api/google-sheets?sheet=PASAJEROS')).status(),401);await client.locator('[data-portal-passenger]').selectOption(pax[0]);await client.locator('[data-portal-balance]').waitFor();
 });
 await caso('Un error de red se informa y permite volver a consultar sin usar datos de otra persona',async()=>{
  await client.route('**/api/portal/pasajeros/*/cuenta?incluir=pagos',route=>route.abort());await client.locator('[data-portal-passenger]').selectOption(pax[1]);await client.locator('[data-portal-details-retry]').waitFor();await client.unroute('**/api/portal/pasajeros/*/cuenta?incluir=pagos');await client.locator('[data-portal-details-retry]').click();await client.getByText('La agencia todavía no confirmó los importes y vencimientos de tu cuenta. Consultanos para revisarlos.').waitFor();await client.locator('[data-portal-passenger]').selectOption(pax[0]);await client.locator('[data-portal-balance]').waitFor();
 });
 for(const width of [1440,390,320])await caso(`${width}px: portal legible y controles accesibles`,async()=>{
  await client.setViewportSize({width,height:960});await client.evaluate(()=>scrollTo(0,0));const geometry=await client.locator('.angel-passenger-portal').evaluate(root=>({overflow:document.documentElement.scrollWidth>innerWidth+1,cut:[...root.querySelectorAll('button,select')].filter(n=>{const r=n.getBoundingClientRect();return r.height<44||r.left<0||r.right>innerWidth+1;}).length,heading:root.querySelector('h1').getBoundingClientRect().top}));assert.equal(geometry.overflow,false,JSON.stringify(geometry));assert.equal(geometry.cut,0,JSON.stringify(geometry));assert.ok(geometry.heading>=0);if(process.env.E2E_SCREENSHOTS){fs.mkdirSync(process.env.E2E_SCREENSHOTS,{recursive:true});await client.screenshot({path:path.join(process.env.E2E_SCREENSHOTS,'portal-'+width+'.png')});}
 });
 await caso('La familia ve la suspensión, la rehabilitación pendiente y su resolución',async()=>{
  const notice=client.locator('.portal-payment-notice');
  async function compareMora(estado,vencidoCentavos) {
   const responses=await Promise.all([
    admin.request.get(`${base}/api/admin/caja/pasajeros/${pax[0]}`),
    admin.request.get(`${base}/api/admin/atencion/pasajeros/${pax[0]}`),
    family.request.get(`${base}/api/portal/pasajeros/${pax[0]}/cuenta`)
   ]);
   assert.deepEqual(responses.map(response=>response.status()),[200,200,200]);
   const [cash,attention,portal]=await Promise.all(responses.map(response=>response.json()));
   for (const mora of [cash.mora,attention.cuenta.mora,portal.mora]) {
    assert.equal(mora.estado,estado);
    assert.equal(mora.vencido_centavos,vencidoCentavos);
   }
   const queue=await admin.request.get(`${base}/api/admin/atencion/mora?q=45111222`);
   assert.equal(queue.status(),200);
   const row=(await queue.json()).rows.find(candidate=>candidate.id===pax[0]);
   if (estado==='al_dia') assert.equal(row,undefined);
   else {
    assert.equal(row?.estado_mora,estado);
    assert.equal(row.vencido_centavos,vencidoCentavos);
   }
  }
  await notice.getByRole('heading',{name:'Viaje suspendido por mora'}).waitFor();
  await compareMora('suspendido','4000');
  assert.match(await notice.innerText(),/Saldo de cuotas vencidas: \$\s65,00, incluye \$\s25,00 de recargo/);
  assert.match(await notice.innerText(),/pagá las cuotas vencidas y pedí/);
  await notice.getByRole('button',{name:'Ver cuotas y pagos'}).click();
  assert.equal(await client.evaluate(()=>document.activeElement.textContent),'Plan de pago');

  const {pago}=await ledger.create({
   id:randomUUID(),pasajeroId:pax[0],fecha:delinquency.todayInCordoba(),monto:'65',
   medio:'efectivo',concepto:'Cuota vencida ficticia con recargo'
  },'admin');
  const account=await accounts.summary(pax[0]);
  await accounts.allocate({id:randomUUID(),pagoId:pago.id,cuotaId:account.cuotas[0].id,monto:'65'},'admin');
  await client.reload();
  await notice.getByRole('heading',{name:'Falta la rehabilitación del viaje'}).waitFor();
  const paidInstallment=client.getByRole('row').filter({hasText:'Primera cuota'});
  await paidInstallment.getByText(/Aplicado a la cuota:.*65,00/).waitFor();
  await paidInstallment.getByText('Pagada',{exact:true}).waitFor();
  await compareMora('pendiente_rehabilitacion','0');
  await accounts.rehabilitate(pax[0],{motivo:'Cuota vencida ficticia acreditada'},'admin');
  await client.reload();
  await client.locator('[data-portal-balance]').waitFor();
  assert.equal(await notice.count(),0);
  await compareMora('al_dia','0');
 });
 await caso('Una solicitud que no carga se puede volver a consultar sin quitar el plan',async()=>{
  const url=base+'/api/portal/pasajeros/'+pax[0]+'/solicitudes';
  const fail=route=>route.fulfill({status:503,json:{ok:false,error:'Solicitudes ficticias no disponibles'}});
  await client.route(url,fail);
  await client.reload();
  const requests=client.locator('[data-portal-requests]');
  await requests.getByRole('alert').getByText('Solicitudes ficticias no disponibles').waitFor();
  const balance=await client.locator('[data-portal-balance]').innerText();
  await client.unroute(url,fail);
  await requests.getByRole('button',{name:'Volver a consultar'}).click();
  await requests.getByText('Refinanciación · En revisión',{exact:false}).waitFor();
  assert.equal(await client.locator('[data-portal-balance]').innerText(),balance);
 });
 await caso('El tutor adjunta un comprobante y Caja lo vincula a una transferencia conciliada',async()=>{
  const objects=new Map();
  require('../../lib/documents').__test.setStorage({
   configured:()=>true,put:async(key,bytes)=>objects.set(key,Buffer.from(bytes)),
   get:async key=>objects.get(key),remove:async key=>objects.delete(key)
  });
  const pdf=await require('pdf-lib').PDFDocument.create();
  pdf.addPage();
  await client.reload();
  const paymentRow=client.getByRole('row').filter({hasText:'Cobro ficticio'});
  await paymentRow.getByText('Acreditación pendiente de verificar',{exact:true}).waitFor();
  await client.getByRole('button',{name:'Enviar comprobante de transferencia'}).click();
  const documents=client.locator('[data-portal-documents]');
  const upload=documents.locator('[data-document-upload]');
  assert.equal(await upload.locator('[name=tipo]').inputValue(),'comprobante_pago');
  await upload.locator('[name=archivo]').setInputFiles({name:'Extracto ficticio.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())});
  await upload.getByRole('button',{name:'Adjuntar documento'}).click();
  const file=documents.getByRole('listitem').filter({hasText:'Extracto ficticio.pdf'});
  await file.getByText(/Pendiente/).waitFor();
  const balance=await client.locator('[data-portal-balance]').innerText();

  const cash=await admin.newPage();
  try {
   cash.setDefaultTimeout(8000);
   const dashboard=base+'/admin/#/admin?vista=resumen';
   const alert=cash.getByRole('link',{name:'Comprobantes de transferencia por revisar'});
   const count=value=>alert.locator('..').getByText(String(value),{exact:true}).waitFor();
   await cash.goto(dashboard);
   await count(1);
   await alert.click();
   const proofs=cash.locator('[data-cash-proofs][open]');
   const proof=proofs.getByRole('row').filter({hasText:'Extracto ficticio.pdf'});
   await proof.getByText('Revisar comprobante',{exact:true}).click();
   assert.equal(await proof.getByRole('button',{name:'Aprobar comprobante'}).isDisabled(),true);

   await cash.goto(dashboard);
   await cash.getByRole('link',{name:'Transferencias pendientes de conciliar'}).click();
   const transfers=cash.locator('[data-cash-transfers][open]');
   assert.equal(await transfers.getByLabel('Estado de la transferencia').inputValue(),'pendiente');
   assert.equal(await transfers.locator('[name=unidad]').inputValue(),'estudiantil');

   const transfer=transfers.getByRole('row').filter({hasText:'12,34'});
   await transfer.getByText('Conciliar transferencia',{exact:true}).click();
   const fields=transfer.locator('form');
   for(const [name,value] of Object.entries({
    cuenta:'Cuenta ficticia',referencia:'BANCO-DEMO-0001',fechaAcreditacion:delinquency.todayInCordoba(),moneda:'ARS',monto:'12,35'
   })) await fields.locator('[name='+name+']').fill(value);
   await fields.getByRole('button',{name:'Guardar conciliación'}).click();
   await fields.getByRole('alert').getByText('El importe y la moneda del extracto deben coincidir con el cobro registrado.').waitFor();
   await fields.locator('[name=monto]').fill('12,34');
   await cash.route(base+'/api/admin/caja/conciliar',async route=>{
    assert.equal((await route.fetch()).status(),200);
    await route.abort();
   },{times:1});
   await fields.getByRole('button',{name:'Guardar conciliación'}).click();
   await fields.getByRole('alert').filter({hasText:/\S/}).waitFor();
   assert.equal(await fields.locator('[name=referencia]').inputValue(),'BANCO-DEMO-0001');
   assert.equal(await fields.locator('[name=monto]').inputValue(),'12,34');
   await fields.getByRole('button',{name:'Guardar conciliación'}).click();
   await transfers.getByText('Transferencia conciliada.',{exact:true}).waitFor();
   await client.reload();
   await paymentRow.getByText(/^Acreditación verificada el /).waitFor();
   await file.getByText(/Pendiente/).waitFor();
   const {rows:[bankAudit]}=await pool.query(`select count(*)::int as cantidad
    from eventos_administrativos e join conciliaciones_transferencia c on c.pago_id=e.entidad_id
    where e.accion='conciliar_transferencia' and c.referencia='BANCO-DEMO-0001'`);
   assert.equal(bankAudit.cantidad,1);
   const search=transfers.getByRole('searchbox');
   await search.fill('BANCO-DEMO-0001');
   await transfers.getByLabel('Estado de la transferencia').selectOption('conciliada');
   await transfers.getByLabel('Acreditadas desde').fill(delinquency.todayInCordoba());
   await transfers.getByLabel('Acreditadas hasta').fill(delinquency.todayInCordoba());

   await transfers.getByRole('button',{name:'Buscar transferencias'}).click();
   await transfers.getByRole('row').filter({hasText:'BANCO-DEMO-0001'}).getByText('Conciliada',{exact:true}).waitFor();
   await transfers.getByText('Totales conciliados por cuenta',{exact:true}).click();
   const accountTotals=transfers.getByRole('table',{name:'Transferencias confirmadas y conciliadas de la búsqueda'});
   assert.deepEqual(await accountTotals.getByRole('cell').allTextContents(),['Cuenta ficticia','ARS','1','12,34']);
   const transferUnit=transfers.locator('[name=unidad]');
   await transferUnit.selectOption('turismo');
   await transfers.getByRole('button',{name:'Buscar transferencias'}).click();
   await transfers.getByText('No hay transferencias con esa búsqueda.',{exact:true}).waitFor();
   await transferUnit.selectOption('estudiantil');
   await transfers.getByRole('button',{name:'Buscar transferencias'}).click();
   await transfers.getByRole('row').filter({hasText:'BANCO-DEMO-0001'}).getByText('Conciliada',{exact:true}).waitFor();
   await transfers.getByText('Totales conciliados por cuenta',{exact:true}).click();
   const exportReady=cash.waitForEvent('download');
   await transfers.getByRole('button',{name:'Descargar totales conciliados en CSV'}).click();
   const exported=await exportReady;
   assert.equal(exported.suggestedFilename(),'totales-transferencias-conciliadas.csv');
   const csv=fs.readFileSync(await exported.path(),'utf8');
   assert.match(csv,/"Estudiantil";"BANCO-DEMO-0001";"Cuenta ficticia";"ARS";"1";"12,34"/);



   await cash.locator('[data-cash-proofs] summary').first().click();
   await proof.getByText('Revisar comprobante',{exact:true}).click();
   const {rows:[payment]}=await pool.query("select id from pagos_manuales where concepto='Cobro ficticio'");
   await proof.locator('[name=pagoId]').selectOption(payment.id);
   await proof.getByRole('button',{name:'Aprobar comprobante'}).click();
   await proofs.getByText('Comprobante aprobado y vinculado al cobro.').waitFor();
   await client.reload();
   await file.getByText(/Aprobado/).waitFor();
   await paymentRow.getByText(/^Acreditación verificada el /).waitFor();
   assert.equal(await paymentRow.getByText(/BANCO-DEMO-0001|Cuenta ficticia/).count(),0);

   assert.equal(await client.locator('[data-portal-balance]').innerText(),balance);
   await cash.goto(dashboard);
   await count(0);
  } finally {
   await cash.close();
  }
 });
 await caso('La familia ve fechas de su salida asignada y un aviso si queda inactiva',async()=>{
  const {rows:[group]}=await pool.query('select grupo_id,viaje_id from pasajeros where id=$1',[pax[0]]);
  await pool.query("update viajes set fecha_salida='2027-09-06',fecha_regreso='2027-09-10' where id=$1",[group.viaje_id]);
  const {rows:[departure]}=await pool.query(`insert into contingentes(viaje_id,nombre,fecha_salida,activo)
    values($1,'Salida ficticia del portal','2027-10-12',true) returning id`,[group.viaje_id]);
  await pool.query('insert into contingente_grupos(contingente_id,grupo_id,viaje_id) values($1,$2,$3)',[departure.id,group.grupo_id,group.viaje_id]);
  await pool.query('update pasajeros set contingente_id=$2 where id=$1',[pax[0],departure.id]);
  const openTrip=()=>client.getByText('Ver información del viaje',{exact:true}).click();
  await client.reload();
  await openTrip();
  await client.getByText('12/10/2027 · A confirmar',{exact:true}).waitFor();
  assert.equal(await client.getByText(/10\/09\/2027/).count(),0);

  await pool.query("update contingentes set fecha_salida='2027-10-15',fecha_regreso='2027-10-20' where id=$1",[departure.id]);
  await client.reload();
  await openTrip();
  await client.getByText('15/10/2027 · 20/10/2027',{exact:true}).waitFor();

  await pool.query('update contingentes set activo=false where id=$1',[departure.id]);
  await client.reload();
  await openTrip();
  await client.getByText(/La salida está inactiva/).waitFor();
  assert.equal(await client.getByText(/20\/10\/2027/).count(),0);
 });
 await caso('Revocar desde el panel invalida la sesión; reabrir un enlace usado no recupera datos',async()=>{
  await page.getByRole('link',{name:'Acceso a Mi viaje',exact:true}).click();const widget=page.locator('[data-at-portal-access]');await widget.locator('[name=destinatario]').selectOption('0');await widget.locator('details').evaluate(node=>node.open=true);await widget.locator('[data-portal-revoke-reason]').fill('Revocación ficticia de revisión');await widget.locator('[data-portal-revoke]').click();await widget.locator('[data-portal-revoke-message]').filter({hasText:'Accesos revocados'}).waitFor();await client.reload();await client.getByRole('heading',{name:'Necesitás tu enlace individual'}).waitFor();assert.equal(await client.locator('[data-portal-passenger]').count(),0);await client.goto(link);await client.getByRole('heading',{name:'Necesitás tu enlace individual'}).waitFor();
 });
 await caso('Cerrar sesión retira la información privada y el servidor rechaza reutilizar la sesión',async()=>{
  await page.getByRole('link',{name:'Acceso a Mi viaje',exact:true}).click();const widget=page.locator('[data-at-portal-access]');await widget.locator('[name=destinatario]').selectOption('0');await widget.locator('[name=verificado]').check();await widget.locator('[type="submit"]').click();await widget.locator('[data-portal-link]').waitFor();const newLink=await widget.locator('[data-portal-link]').inputValue();await client.goto(newLink);await client.locator('[data-portal-logout]').click();await client.getByRole('heading',{name:'Necesitás tu enlace individual'}).waitFor();assert.equal(await client.locator('[data-portal-passenger]').count(),0);assert.equal((await family.request.get(base+'/api/portal/me')).status(),401);
 });
 await caso('Desde la ficha de Atención se genera el acceso y la familia ve el plazo de gracia',async()=>{
  await page.goto(base+'/admin/#/admin/atencion?'+new URLSearchParams({vista:'pasajeros',id:pax[0]}));
  await page.getByRole('link',{name:'Acceso a Mi viaje',exact:true}).click();
  const widget=page.locator('[data-at-portal-access]');
  await widget.locator('[name="destinatario"]').selectOption('0');
  await widget.locator('[name="verificado"]').check();
  await widget.getByRole('button',{name:'Generar enlace individual'}).click();
  const output=widget.locator('[data-portal-link]');
  await output.waitFor();
  const access=await output.inputValue();
  assert.equal(new URL(access).origin,base);

  const {rows:[gracePlan]}=await pool.query(`insert into planes_pago(contrato_id,nombre,cuotas)
    select contrato_id,'Plan ficticio en plazo de gracia',1 from pasajeros where id=$1 returning id`,[pax[1]]);
  await pool.query("update pasajeros set plan_pago_id=$2,estado='activo' where id=$1",[pax[1],gracePlan.id]);
  const current=(await accounts.plans()).find(row=>row.id===gracePlan.id);
  const terms=await accounts.configure(gracePlan.id,{
    version:current.version,planVersion:current.planVersion,moneda:'ARS',total:'120',
    cuotas:[{concepto:'Cuota ficticia',vencimiento:shift(-2),monto:'120'}]
  },'admin');
  await accounts.confirm(pax[1],{planId:gracePlan.id,version:terms.version,planVersion:terms.planVersion},'admin');
  const cash=require('../../lib/cash-register');
  const cashSession=await cash.open({id:randomUUID(),inicial:{ARS:'0'}},'admin');
  await ledger.create({id:randomUUID(),pasajeroId:pax[1],cajaSesionId:cashSession.id,
   fecha:'2026-11-27',monto:'1',medio:'efectivo',concepto:'Cobro en dólares ficticio',
   moneda:'USD',cotizacion:'1234.50',cotizacionConfirmada:true},'admin');
  await cash.close({sesionId:cashSession.id,contado:{ARS:'0',USD:'1'}},'admin');
  // El plazo de gracia depende del día del mes: la respuesta real se muestra como si faltaran días para el 16.
  const mora={estado:'cuotas_vencidas',vencido_centavos:'12000',proxima_suspension:'2027-01-16'};
  await client.route('**/api/portal/pasajeros/'+pax[1]+'/cuenta?incluir=pagos',async route=>{
   const response=await route.fetch();
   await route.fulfill({response,json:{...await response.json(),mora}});
  });
  await client.goto(access);
  await client.locator('[data-portal-passenger]').selectOption(pax[1]);
  await client.getByText('Cotización: ARS 1.234,50 por USD',{exact:true}).waitFor();
  const notice=client.locator('.portal-payment-notice');
  await notice.getByRole('heading',{name:'Tenés cuotas vencidas'}).waitFor();
  await notice.getByText(new RegExp('Suspensión prevista el '+mora.proxima_suspension.split('-').reverse().join('/'))).waitFor();
  assert.equal(await notice.getByRole('heading',{name:'Viaje suspendido por mora'}).count(),0);
  await client.getByText('Si una cuota sigue impaga el 16 de su mes, el viaje queda suspendido hasta que la pagues y Caja lo rehabilite.',{exact:true}).waitFor();

 });
 await caso('La cuenta de agencia no ve la gestión de accesos privados',async()=>{
  const context=await browser.newContext();await context.route('**/*',route=>(new URL(route.request().url()).origin===base || (process.env.E2E_FONTS==='online' && ['fonts.googleapis.com','fonts.gstatic.com'].includes(new URL(route.request().url()).hostname)))?route.continue():route.abort());assert.equal((await context.request.post(base+'/api/admin/login',{headers:{Origin:base},data:{username:'agente1',password:process.env.EAA_AGENTE1_PASSWORD}})).status(),200);const agent=await context.newPage();await agent.goto(base+'/admin/#/admin/pasajeros');await agent.locator('[data-admin-pasajeros-open-profile="45111222"]').click();assert.equal(await agent.locator('[data-portal-access-admin]').count(),0);await context.close();
 });
 assert.deepEqual(errors,[]);console.log(`${results.filter(r=>r[0]==='ok').length}/${results.length} aprobados; solo PGlite.`);if(results.some(r=>r[0]!=='ok'))process.exitCode=1;
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await browser?.close();if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});
