require('./helpers/sin-secretos');
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-ficticio',EAA_POSTGRES_MIGRATION_ENABLED:'true',
 EAA_ADMIN_PASSWORD:randomUUID(),EAA_AGENTE1_PASSWORD:randomUUID()});
const db=require('../lib/db'),bundle=require('./helpers/local-bundle'),audit=require('../lib/admin-audit');
let pool,storage,server,origin,admin,agency,fixture;
const endpoint='/api/admin/importaciones/local/tutores';
const request=(path=endpoint,body,cookie=admin,source=origin)=>fetch(origin+path,{method:body===undefined?'GET':'POST',
 headers:{Origin:source,...(cookie?{Cookie:cookie}:{}),'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
const payload=()=>({lote:'api-tutores-ficticios',tutores:structuredClone(fixture.source)});
const state=async p=>(await p.query(`select jsonb_build_object(
 'fichas',(select coalesce(jsonb_agg(to_jsonb(f) order by id),'[]') from fichas_tutor f),
 'responsables',(select coalesce(jsonb_agg(to_jsonb(r) order by id),'[]') from responsables r),
 'vinculos',(select count(*) from pasajero_responsables),'identidades',(select count(*) from portal_identidades),
 'invitaciones',(select count(*) from portal_invitaciones),'sesiones',(select count(*) from portal_sesiones),
 'importaciones',(select count(*) from eventos_administrativos where entidad='importacion_tutores_historicos_local')) as datos`)).rows[0].datos;
const privateValues=/00990070|12345678|familia@example|María|Referencia privada|operador_original|SQL privado/;
test.before(async()=>{
 pool=await require('./helpers/pglite-pool').crearPoolLocal();db.__test.setPool(pool);
 fixture=await require('./helpers/historical-tutors-fixture').seedHistoricalTutorTarget(pool);storage=bundle.createMemoryStorage();
 server=require('../server').createAppServer({localBundleStorage:storage});await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});origin='http://127.0.0.1:'+server.address().port;
 for(const username of ['admin','agente1']){const r=await request('/api/admin/login',{username,password:process.env[username==='admin'?'EAA_ADMIN_PASSWORD':'EAA_AGENTE1_PASSWORD']},null);assert.equal(r.status,200);const c=r.headers.get('set-cookie').split(';')[0];if(username==='admin')admin=c;else agency=c;}
});
test.after(async()=>{if(server?.listening)await new Promise(resolve=>server.close(resolve));db.__test.setPool(null);await pool?.close();});
test('solo admin del mismo origen y PGlite puede ensayar; no hay capacidad en pool operativo',async()=>{
 assert.equal((await request(endpoint,payload(),null)).status,401);assert.equal((await request(endpoint,payload(),agency)).status,403);
 assert.equal((await request(endpoint,payload(),admin,'https://ajeno.example')).status,403);assert.equal((await request()).status,405);
 assert.equal((await(await request('/api/admin/importaciones/local')).json()).tutores,true);
 db.__test.setPool({query:pool.query,connect:pool.connect});try{assert.equal((await request(endpoint,payload())).status,409);assert.equal((await(await request('/api/admin/importaciones/local')).json()).tutores,false);}finally{db.__test.setPool(pool);}
});
test('ensaya solo otra copia descargable y Auditoría nunca entrega la fuente privada',async()=>{
 const before=await state(pool),objects=storage.entries(),input=payload(),raw=JSON.stringify(input);
 const r=await request(endpoint,input);assert.equal(r.status,200);const result=await r.json(),{paqueteBase64,...summary}=result;
 assert.deepEqual(summary,{ok:true,estado:'ensayo_tutores_local',solicitudes_creadas:1,pendientes:1,
  identidades_verificadas:0,vinculos_creados:0,accesos_creados:0,reaplicado:false});assert.doesNotMatch(JSON.stringify(summary),privateValues);
 const bytes=Buffer.from(paqueteBase64,'base64'),original=Buffer.from(bytes),restored=await bundle.restoreLocalBundle(bytes);
 try{
  const after=await state(restored.pool);assert.equal(after.fichas.length,1);assert.equal(after.fichas[0].estado_revision,'pendiente');
  assert.equal(after.fichas[0].pasajero_id,fixture.passengerId);assert.equal(after.fichas[0].vinculo_verificado_por,null);
  for(const key of ['responsables','vinculos','identidades','invitaciones','sesiones'])assert.deepEqual(after[key],before[key]);
  assert.equal(new Date(after.fichas[0].created_at).toISOString(),fixture.source.solicitudes[0].registradoEn);
  db.__test.setPool(restored.pool);const events=await audit.list(new URLSearchParams({entidad:'importacion_tutores_historicos_local'}));
  assert.equal(events.eventos.length,1);assert.doesNotMatch(JSON.stringify(events),privateValues);
 }finally{db.__test.setPool(pool);await restored.pool.close();}
 const retry=await request(endpoint,{...input,paqueteBase64});assert.equal(retry.status,200);assert.equal((await retry.json()).reaplicado,true);
 const changed=structuredClone(input);changed.tutores.procedencia.referencia='Referencia privada cambiada';
 const rejected=await request(endpoint,{...changed,paqueteBase64});assert.equal(rejected.status,409);const failure=await rejected.json();
 assert.equal(failure.paqueteBase64,undefined);assert.equal(failure.observaciones[0].hoja,'TUTORES');assert.equal(failure.observaciones[0].celda,'replay');
 assert.doesNotMatch(JSON.stringify(failure),privateValues);assert.deepEqual(bytes,original);
 assert.deepEqual(await state(pool),before);assert.deepEqual(storage.entries(),objects);assert.equal(JSON.stringify(input),raw);
});
test('errores y límites no conceden acceso ni generan copia parcial',async()=>{
 const before=await state(pool),objects=storage.entries();
 for(const edit of [p=>p.tutores.solicitudes[0].tutor.aceptaCondiciones=false,
  p=>p.tutores.solicitudes[0].tutor.numeroDocumento='12.345.678',p=>p.tutores.solicitudes[0].pasajero.grupoId=randomUUID()]){
  const input=payload();edit(input);const response=await request(endpoint,input);assert.equal(response.status,409);const result=await response.json();
  assert.equal(result.paqueteBase64,undefined);assert.equal(result.observaciones[0].hoja,'TUTORES');assert.equal(result.observaciones[0].fila,1);assert.doesNotMatch(JSON.stringify(result),privateValues);
 }
 const big=payload();big.tutores.procedencia.referencia='x'.repeat(8*1024*1024);assert.equal((await request(endpoint,big)).status,413);
 assert.equal((await request(endpoint,{...payload(),crearPasajeros:true})).status,400);
 assert.equal((await request(endpoint,{...payload(),paqueteBase64:'!!!!'})).status,400);
 assert.deepEqual(await state(pool),before);assert.deepEqual(storage.entries(),objects);
});
