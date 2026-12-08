const test=require('node:test');const assert=require('node:assert/strict');
const {adulterar}=require('./helpers/adulterar');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:'Prueba-portal-local-42',EAA_AGENTE1_PASSWORD:'Prueba-portal-agencia-42'});
const db=require('../lib/db');const {crearPoolLocal}=require('./helpers/pglite-pool');const {createAppServer}=require('../server');
let pool,server,base,admin,agency,guardian,otherGuardian,school,plan;const pax=[];let cookie;
async function request(path,data,session=admin,origin=base){return fetch(base+path,{method:data?'POST':'GET',headers:{Origin:origin,...(session?{Cookie:session}:{}),...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{})});}
function cookieOf(response){return response.headers.get('set-cookie')?.split(';')[0] || '';}
async function invite(id=pax[0],who=guardian){const response=await request(`/api/admin/portal/pasajeros/${id}/invitar`,{tipo:'responsable',destinatarioId:who,canalVerificado:true,horas:24});assert.equal(response.status,201);const data=await response.json();return data.enlace.split('acceso=')[1];}
async function access(token){return request('/api/portal/acceso',{token},null);}
const FIRMA='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
test.before(async()=>{
 pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
  ?await require('./helpers/postgres-local').crearPostgresLocal():await crearPoolLocal();
 db.__test.setPool(pool);server=createAppServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 admin=cookieOf(await request('/api/admin/login',{username:'admin',password:process.env.EAA_ADMIN_PASSWORD},null));agency=cookieOf(await request('/api/admin/login',{username:'agente1',password:process.env.EAA_AGENTE1_PASSWORD},null));
 school=(await pool.query("insert into colegios(nombre) values('Colegio ficticio portal') returning id")).rows[0].id;
 const trip=(await pool.query("insert into viajes(categoria,nivel,destino,titulo,anio,estado) values('estudiantil','Secundaria','Bariloche 2027','Bariloche 2027',2027,'activo') returning id")).rows[0].id;
 const group=(await pool.query("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5°','A') returning id",[trip,school])).rows[0].id;
 const contract=(await pool.query("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,'PORTAL-FICTICIO','activo') returning id",[trip,group])).rows[0].id;
 plan=(await pool.query("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan de prueba',2) returning id",[contract])).rows[0].id;
 for(let i=0;i<3;i++){const person=(await pool.query('insert into personas(nombre,apellido,numero_documento) values($1,$2,$3) returning id',['Pasajero '+i,'De Prueba',String(45111222+i)])).rows[0].id;pax.push((await pool.query('insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id) values($1,$2,$3,$4,$5) returning id',[person,trip,group,contract,plan])).rows[0].id);}
 guardian=(await pool.query("insert into responsables(nombre,apellido,email,telefono) values('María','Prueba','responsable@example.com','3794123456') returning id")).rows[0].id;otherGuardian=(await pool.query("insert into responsables(nombre,apellido,email) values('Otro','Responsable','otro@example.com') returning id")).rows[0].id;
 for(const id of pax.slice(0,2))await pool.query("insert into pasajero_responsables values($1,$2,'Madre',true)",[id,guardian]);await pool.query("insert into pasajero_responsables values($1,$2,'Padre',true)",[pax[2],otherGuardian]);
 await pool.query("insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,medio,concepto,actor_username) values(gen_random_uuid(),$1,'2026-11-27',1234,'transferencia','Prueba portal','admin')",[pax[0]]);
});
test.after(async()=>{if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});
test('admin y portal son sesiones separadas; agencia no administra invitaciones y los POST exigen origen',async()=>{
 assert.equal((await request('/api/portal/me',null,admin)).status,401);assert.equal((await request('/api/admin/portal/pasajeros/'+pax[0],null,null)).status,401);assert.equal((await request('/api/admin/portal/pasajeros/'+pax[0],null,agency)).status,403);
 assert.equal((await request('/api/portal/acceso',{token:'inválido'},null,'https://ajeno.invalid')).status,403);
 const targets=(await(await request('/api/admin/portal/pasajeros/'+pax[0])).json()).destinatarios;assert.equal(targets.filter(row=>row.tipo==='responsable').length,1);
});
test('generar acceso exige un destinatario vinculado y canal verificado; solo guarda el hash',async()=>{
 const url='/api/admin/portal/pasajeros/'+pax[0]+'/invitar';
 assert.equal((await request(url,{tipo:'responsable',destinatarioId:guardian})).status,400);assert.equal((await request(url,{tipo:'responsable',destinatarioId:otherGuardian,canalVerificado:true})).status,403);
 const raw=await invite();const stored=(await pool.query('select token_hash from portal_invitaciones order by created_at desc limit 1')).rows[0];assert.equal(stored.token_hash===raw,false);assert.equal(/^[a-f0-9]{64}$/.test(stored.token_hash),true);
 const response=await access(raw);assert.equal(response.status,200);cookie=cookieOf(response);const flags=response.headers.get('set-cookie').split(';').slice(1).join(';');assert.match(flags,/HttpOnly/);assert.match(flags,/SameSite=Strict/);assert.match(flags,/Path=\/api\/portal/);assert.match(response.headers.get('cache-control'),/no-store/);
 assert.equal((await access(raw)).status,401);
});
test('el responsable ve sus dos pasajeros; no recibe DNI, domicilios ni usuarios administrativos',async()=>{
 const response=await request('/api/portal/me',null,cookie);assert.equal(response.status,200);const body=await response.json();assert.equal(body.pasajeros.length,2);assert.equal(body.pasajeros.some(row=>row.id===pax[2]),false);for(const row of body.pasajeros)for(const field of ['dni','numero_documento','domicilio','responsable_email','actor_username'])assert.equal(Object.hasOwn(row,field),false);
 assert.equal((await request('/api/admin/me',null,cookie)).status,200);assert.equal((await(await request('/api/admin/me',null,cookie)).json()).authenticated,false);
});
test('cada recurso comprueba pertenencia aunque se cambie el identificador',async()=>{
 for(const resource of ['cuenta','cuenta?incluir=pagos','pagos','ficha.pdf'])assert.equal((await request(`/api/portal/pasajeros/${pax[2]}/${resource}`,null,cookie)).status,404);
 const ownAccount=await request(`/api/portal/pasajeros/${pax[0]}/cuenta`,null,cookie);assert.equal(ownAccount.status,200);assert.equal((await ownAccount.json()).cuenta,null);
 const payments=(await(await request(`/api/portal/pasajeros/${pax[0]}/pagos`,null,cookie)).json()).pagos;
 const accountAndPayments=await request(`/api/portal/pasajeros/${pax[0]}/cuenta?incluir=pagos`,null,cookie);
 assert.equal(accountAndPayments.status,200);
 assert.deepEqual((await accountAndPayments.json()).pagos,payments);
 assert.equal(payments.length,1);assert.equal(payments[0].monto_centavos,'1234');assert.equal(Object.hasOwn(payments[0],'actor_username'),false);
});
test('el tutor recibe el enlace vigente de su grupo y deja de verlo al pausarse',async()=>{
 const path=id=>`/api/portal/pasajeros/${id}/contrato`;
 const {rows:[contract]}=await pool.query("select c.id,c.inscripcion_codigo,c.viaje_id,v.estado as viaje_estado from contratos c join viajes v on v.id=c.viaje_id where codigo_contrato='PORTAL-FICTICIO'");
 const read=async()=> (await (await request(path(pax[0]),null,cookie)).json()).inscripcion_codigo;
 assert.equal(await read(),null);
 await pool.query("update pasajeros set estado='activo' where id=$1",[pax[0]]);
 assert.equal(await read(),contract.inscripcion_codigo);
 assert.equal((await request(path(pax[2]),null,cookie)).status,404);
 await pool.query('update contratos set inscripcion_abierta=false where id=$1',[contract.id]);
 assert.equal(await read(),null);
 const blocked=await request('/api/public/inscripcion-context?codigo='+contract.inscripcion_codigo,null,null);
 assert.equal((await blocked.json()).estado,'pausada');
 await pool.query('update contratos set inscripcion_abierta=true where id=$1',[contract.id]);
 await pool.query("update viajes set estado='inactivo' where id=$1",[contract.viaje_id]);
 assert.equal(await read(),null);
 await pool.query('update viajes set estado=$2 where id=$1',[contract.viaje_id,contract.viaje_estado]);
 assert.equal(await read(),contract.inscripcion_codigo);
});
test('el PDF propio se descarga con sesión y otro pasajero no puede solicitarlo',async()=>{
 const data={colegioId:school,nivel:'Secundaria',destino:'Bariloche',anio:'2027',grado:'5°',division:'A',planPagoId:plan,pasajeroNombre:'Pasajero',pasajeroApellido:'De Prueba',pasajeroTipoDocumento:'DNI',pasajeroNumeroDocumento:'45111222',pasajeroNacimiento:'2009-03-14',pasajeroSexo:'Femenino',responsableNombre:'María',responsableApellido:'Prueba',responsableTipoDocumento:'DNI',responsableNumeroDocumento:'12345678',responsableNacimiento:'1980-05-02',responsableParentesco:'Madre',responsableCuilCuit:'20123456786',responsableEmail:'responsable@example.com',responsableCelular:'3794123456',domicilioCalle:'San Martín',domicilioNumero:'123',domicilioLocalidad:'Goya',domicilioProvincia:'Corrientes',domicilioCodigoPostal:'3450',aceptaCondiciones:true,firma:FIRMA};
 const created=await request('/api/public/fichas',data,null);assert.equal(created.status,201,await created.clone().text());
 const pdf=await request(`/api/portal/pasajeros/${pax[0]}/ficha.pdf`,null,cookie);assert.equal(pdf.status,200);assert.equal(pdf.headers.get('content-type'),'application/pdf');assert.equal((await pdf.text()).slice(0,5),'%PDF-');
 assert.equal((await request(`/api/portal/pasajeros/${pax[0]}/ficha.pdf`,null,null)).status,401);
 const [{id,inscripcion_id}]=(await pool.query("select id,inscripcion_id from fichas_adhesion where pasajero_numero_documento='45111222'")).rows;
 await pool.query("update fichas_adhesion set estado_revision='rechazada' where id=$1",[id]);
 await pool.query("update inscripciones set estado='cancelada' where id=$1",[inscripcion_id]);
 const beforeReplacement=await request(`/api/portal/pasajeros/${pax[0]}/ficha.pdf`,null,cookie);
 assert.equal(beforeReplacement.status,404);
 const later=await request('/api/public/fichas',{...data,domicilioNumero:'456'},null);
 assert.equal(later.status,201,await later.clone().text());
 await pool.query("update fichas_adhesion set estado_revision='aprobada',created_at=now()-interval '1 day' where id=$1",[id]);
 await pool.query('update inscripciones set pasajero_id=$1 where id=$2',[pax[0],inscripcion_id]);
 const identity=(await pool.query('select id from portal_identidades where responsable_id=$1',[guardian])).rows[0];
 const portal=require('../lib/passenger-portal');
 await pool.query('update inscripciones set pasajero_id=$1 where id=$2',[pax[1],inscripcion_id]);
 try {
  const wrongPdf=await request(`/api/portal/pasajeros/${pax[1]}/ficha.pdf`,null,cookie);
  assert.equal(wrongPdf.status,404);
  const wrongProfile=(await portal.me({...identity,responsable_id:guardian})).pasajeros.find(row=>row.id===pax[1]);
  assert.equal(wrongProfile.ficha_disponible,false);
 } finally {
  await pool.query('update inscripciones set pasajero_id=$1 where id=$2',[pax[0],inscripcion_id]);
 }
 assert.equal(await portal.fichaId(identity,pax[0]),id);
 const [{ficha_disponible}]=(await portal.me({...identity,responsable_id:guardian})).pasajeros.filter(row=>row.id===pax[0]);
 assert.equal(ficha_disponible,true);
});
test('la chequera PDF descarga solo la cuenta confirmada del pasajero propio',async()=>{
 const path=id=>`/api/portal/pasajeros/${id}/chequera.pdf`;
 assert.equal((await request(path(pax[0]),null,admin)).status,401);
 assert.equal((await request(path(pax[2]),null,cookie)).status,404);
 assert.equal((await request(path(pax[0]),null,cookie)).status,404);
 const accounts=require('../lib/student-accounts');
 const [offer]=await accounts.plans();
 const terms=await accounts.configure(plan,{version:offer.version,planVersion:offer.planVersion,moneda:'ARS',total:'100',
  cuotas:[{concepto:'Primera cuota',vencimiento:'2027-01-10',monto:'50'},
   {concepto:'Segunda cuota',vencimiento:'2027-02-10',monto:'50'}]},'admin');
 await accounts.confirm(pax[0],{planId:plan,version:terms.version,planVersion:terms.planVersion},'admin');
 const pdf=await request(path(pax[0]),null,cookie);
 assert.equal(pdf.status,200,await pdf.clone().text().then(text=>text.slice(0,100)));
 assert.equal(pdf.headers.get('content-type'),'application/pdf');
 assert.equal(pdf.headers.get('cache-control'),'no-store');
 assert.match(pdf.headers.get('content-disposition'),/attachment; filename="chequera.pdf"/);
 const parsed=await require('pdf-lib').PDFDocument.load(await pdf.arrayBuffer());
 assert.equal(parsed.getTitle(),'Chequera de cuotas');
 assert.equal(parsed.getPageCount(),2);
});
if(process.env.EAA_TEST_POSTGRES_LOCAL==='1') test('el portal conserva el mismo saldo e historial si Caja confirma otro cobro entre las lecturas',async()=>{
 const url=`/api/portal/pasajeros/${pax[0]}/cuenta?incluir=pagos`;
 const before=await (await request(url,null,cookie)).json();
 assert.ok(before.cuenta);
 const operationId=require('node:crypto').randomUUID();
 let committed=false;
 db.__test.setPool({...pool,connect:async()=>{
  const client=await pool.connect();
  return {
   release:()=>client.release(),
   query:async(sql,values)=>{
    if(!committed&&sql.includes('cotizacion_micros::text')&&sql.includes('where pm.pasajero_id=$1 order by pm.fecha')){
     await pool.query(`insert into pagos_manuales(id,pasajero_id,fecha,moneda,monto_centavos,medio,concepto,actor_username)
       values($1,$2,current_date,'ARS',151,'efectivo','Cobro ficticio concurrente','admin')`,[operationId,pax[0]]);
     committed=true;
    }
    return client.query(sql,values);
   }
  };
 }});
 try {
  const concurrent=await request(url,null,cookie);
  assert.equal(concurrent.status,200);
  assert.equal(committed,true);
  const sameSnapshot=await concurrent.json();
  assert.equal(sameSnapshot.pagado_centavos,before.pagado_centavos);
  assert.equal(sameSnapshot.saldo_centavos,before.saldo_centavos);
  assert.deepEqual(sameSnapshot.pagos,before.pagos);
  const after=await (await request(url,null,cookie)).json();
  assert.equal(BigInt(after.pagado_centavos)-BigInt(before.pagado_centavos),151n);
  assert.ok(after.pagos.some(row=>row.id===operationId));
 } finally {
  db.__test.setPool(pool);
  await adulterar(pool,'delete from pagos_manuales where id=$1',[operationId]);
 }
});
test('el tutor consulta solicitudes propias con fechas locales y sin notas de Atención',async()=>{
 const path=id=>`/api/portal/pasajeros/${id}/solicitudes`;
 assert.equal((await request(path(pax[0]),null,admin)).status,401);
 assert.equal((await request(path(pax[2]),null,cookie)).status,404);
 assert.deepEqual((await (await request(path(pax[1]),null,cookie)).json()).solicitudes,[]);
 await pool.query(`insert into solicitudes_baja(id,pasajero_id,canal,motivo,registrada_por,registrada_en)
   values(gen_random_uuid(),$1,'presencial','Nota interna ficticia','admin','2027-01-02T02:00:00Z')`,[pax[0]]);
 await pool.query(`insert into solicitudes_refinanciacion(id,pasajero_id,motivo,registrada_por,registrada_en)
   values(gen_random_uuid(),$1,'Conversación interna ficticia','admin','2027-01-03T12:00:00Z')`,[pax[0]]);
 const response=await request(path(pax[0]),null,cookie);
 assert.equal(response.status,200,await response.clone().text());
 assert.deepEqual((await response.json()).solicitudes,[
   {tipo:'refinanciacion',estado:'pendiente',fecha:'2027-01-03',actualizada:'2027-01-03'},
   {tipo:'baja',estado:'pendiente',fecha:'2027-01-01',actualizada:'2027-01-01'}
 ]);
});
test('el comprobante exige pertenencia y refleja la anulación del cobro',async()=>{
 const payments=(await(await request(`/api/portal/pasajeros/${pax[0]}/pagos`,null,cookie)).json()).pagos;
 const receipt = `/api/portal/pasajeros/${pax[0]}/pagos/${payments[0].id}/comprobante.pdf`;
 const download = await request(receipt,null,cookie);
 assert.equal(download.status,200);
 assert.equal(download.headers.get('cache-control'),'private, no-store');
 assert.equal(Buffer.from(await download.arrayBuffer()).subarray(0,5).toString(),'%PDF-');
 assert.equal((await request(receipt,null,null)).status,401);
 assert.equal((await request(receipt.replace(pax[0],pax[1]),null,cookie)).status,404);
 assert.equal((await request(receipt.replace(pax[0],pax[2]),null,cookie)).status,404);
 const adminReceipt = `/api/admin/pagos/${payments[0].id}/comprobante.pdf`;
 assert.equal((await request(adminReceipt,null,admin)).status,200);
 assert.equal((await request(adminReceipt,null,null)).status,401);
 const original = await (await request(adminReceipt,null,admin)).arrayBuffer();
 const { PDFDocument } = require('pdf-lib');
 assert.equal((await PDFDocument.load(original)).getTitle(),'Comprobante de cobro confirmado');
 const row = (await (await request('/api/admin/pagos',null,admin)).json()).pagos.find(p=>p.id===payments[0].id);
 const annulled = await request(`/api/admin/pagos/${row.id}/anular`,{motivo:'Prueba de comprobante',version:row._version},admin);
 assert.equal(annulled.status,200);
 const corrected = await (await request(receipt,null,cookie)).arrayBuffer();
 assert.equal((await PDFDocument.load(corrected)).getTitle(),'Comprobante de cobro anulado');
});
test('revocar invalida sesiones y enlaces sin usar, incluido un acceso simultáneo',async()=>{
 const raw=await invite();const responses=await Promise.all([access(raw),request('/api/admin/portal/pasajeros/'+pax[0]+'/revocar',{tipo:'responsable',destinatarioId:guardian,motivo:'Revocación de prueba'})]);assert.equal(responses[1].status,200);
 assert.equal((await request('/api/portal/me',null,cookie)).status,401);if(responses[0].status===200)assert.equal((await request('/api/portal/me',null,cookieOf(responses[0]))).status,401);else assert.equal(responses[0].status,401);assert.equal((await access(raw)).status,401);
});
test('una invitación nueva después de revocar recupera el acceso sin duplicar la identidad',async()=>{
 const createPath='/api/admin/portal/pasajeros/'+pax[2]+'/invitar';
 const target={tipo:'responsable',destinatarioId:otherGuardian,canalVerificado:true,horas:24};
 const created=await request(createPath,target);
 assert.equal(created.status,201);
 const first=await created.json();
 const oldCookie=cookieOf(await access(first.enlace.split('acceso=')[1]));
 assert.ok(oldCookie);
 assert.equal((await request('/api/portal/me',null,oldCookie)).status,200);
 assert.equal((await request(createPath.replace('/invitar','/revocar'),{...target,motivo:'Reemisión ficticia'})).status,200);
 const issued=await request(createPath,target);
 assert.equal(issued.status,201);
 const second=await issued.json();
 const nextCookie=cookieOf(await access(second.enlace.split('acceso=')[1]));
 assert.ok(nextCookie);
 assert.equal((await request('/api/portal/me',null,oldCookie)).status,401);
 const renewed=await request('/api/portal/me',null,nextCookie);
 assert.equal(renewed.status,200);
 assert.deepEqual((await renewed.json()).pasajeros.map(row=>row.id),[pax[2]]);
 const {rows}=await pool.query(`select v.identidad_id,e.actor_username from portal_invitaciones v
   join eventos_administrativos e on e.entidad='portal_invitacion' and e.entidad_id=v.id and e.accion='crear'
   where v.id=any($1::uuid[])`,[[first.id,second.id]]);
 assert.equal(rows.length,2);
 assert.equal(new Set(rows.map(row=>row.identidad_id)).size,1);
 assert.ok(rows.every(row=>row.actor_username==='admin'));
});
test('una invitación solo se consume una vez aun con dos pedidos simultáneos',async()=>{
 const raw=await invite();const results=await Promise.all([access(raw),access(raw)]);assert.deepEqual(results.map(row=>row.status).sort(),[200,401]);cookie=cookieOf(results.find(row=>row.status===200));
 const logged=await request('/api/portal/logout',{},cookie);assert.equal(logged.status,200);assert.match(logged.headers.get('set-cookie').split(';').slice(1).join(';'),/Max-Age=0/);assert.equal((await request('/api/portal/me',null,cookie)).status,401);
});
test('vencimiento y cambios de vínculo se aplican en el servidor; todas las tablas tienen RLS',async()=>{
 let raw=await invite();await pool.query("update portal_invitaciones set expires_at=now()-interval '1 minute' where usada_at is null");assert.equal((await access(raw)).status,401);
 raw=await invite();cookie=cookieOf(await access(raw));await pool.query('delete from pasajero_responsables where pasajero_id=$1 and responsable_id=$2',[pax[1],guardian]);assert.equal((await request(`/api/portal/pasajeros/${pax[1]}/pagos`,null,cookie)).status,404);
 await pool.query("update portal_sesiones set expires_at=now()-interval '1 minute'");assert.equal((await request('/api/portal/me',null,cookie)).status,401);
 for(const name of ['portal_identidades','portal_invitaciones','portal_sesiones'])assert.equal((await pool.query('select relrowsecurity from pg_class where relname=$1',[name])).rows[0].relrowsecurity,true);
});

test('más de treinta accesos válidos desde una misma conexión no bloquean una reunión de familias',async()=>{
 for(let i=0;i<35;i++){const raw=await invite();assert.equal((await access(raw)).status,200);}
});
