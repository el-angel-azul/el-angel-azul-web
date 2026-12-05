require('./helpers/sin-secretos');
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-ficticio',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:randomUUID(),EAA_AGENTE1_PASSWORD:randomUUID()});
const db=require('../lib/db'),bundle=require('./helpers/local-bundle');
let pool,storage,server,origin,admin,agency,fixture;
const endpoint='/api/admin/importaciones/local/numeraciones';
const request=(path=endpoint,body,cookie=admin,source=origin)=>fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{Origin:source,...(cookie?{Cookie:cookie}:{}),'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
const payload=()=>({lote:'api-numeraciones-ficticias',numeraciones:structuredClone(fixture.source)});
const state=async p=>(await p.query(`select jsonb_build_object('clientes',(select coalesce(jsonb_agg(to_jsonb(c) order by persona_id),'[]') from clientes_estudiantiles c),'individuales',(select coalesce(jsonb_agg(to_jsonb(c) order by pasajero_id),'[]') from contratos_individuales c),'series',(select coalesce(jsonb_agg(to_jsonb(n) order by clave),'[]') from numeracion_estudiantil n),'cuentas',(select count(*) from cuentas_pasajeros),'cobros',(select count(*) from pagos_manuales),'fichas',(select count(*) from fichas_adhesion)) as data`)).rows[0].data;
test.before(async()=>{
 pool=await require('./helpers/pglite-pool').crearPoolLocal();fixture=await require('./helpers/identifiers-local-fixture').seedHistoricalIdentifiersTarget(pool);storage=bundle.createMemoryStorage();
 server=require('../server').createAppServer({localBundleStorage:storage});await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});origin='http://127.0.0.1:'+server.address().port;
 for(const username of ['admin','agente1']) {const r=await request('/api/admin/login',{username,password:process.env[username==='admin'?'EAA_ADMIN_PASSWORD':'EAA_AGENTE1_PASSWORD']},null);assert.equal(r.status,200);const c=r.headers.get('set-cookie').split(';')[0];if(username==='admin')admin=c;else agency=c;}
});
test.after(async()=>{if(server?.listening)await new Promise(resolve=>server.close(resolve));db.__test.setPool(null);await pool?.close();});
test('solo Administración puede ensayar numeraciones desde el mismo origen y una base local',async()=>{
 assert.equal((await request(endpoint,payload(),null)).status,401);assert.equal((await request(endpoint,payload(),agency)).status,403);assert.equal((await request(endpoint,payload(),admin,'https://ajeno.example')).status,403);assert.equal((await request()).status,405);
 assert.equal((await(await request('/api/admin/importaciones/local')).json()).numeraciones,true);
 db.__test.setPool({query:pool.query,connect:pool.connect});try{assert.equal((await request(endpoint,payload())).status,409);assert.equal((await(await request('/api/admin/importaciones/local')).json()).numeraciones,false);}finally{db.__test.setPool(pool);}
});
test('numeraciones explícitas se conservan solo en otra copia con adhesión aprobada, sin consumir series',async()=>{
 const before=await state(pool),input=payload(),raw=JSON.stringify(input),r=await request(endpoint,input);assert.equal(r.status,200);const result=await r.json();
 const {paqueteBase64,...summary}=result;assert.deepEqual(summary,{ok:true,estado:'ensayo_numeraciones_local',clientes_creados:1,clientes_existentes:0,individuales_creados:1,individuales_existentes:0,series_ausentes:2,reaplicado:false});assert.doesNotMatch(JSON.stringify(summary),/43000|00990072|70027-07|operador_historico|Referencia privada/);
 const restored=await bundle.restoreLocalBundle(Buffer.from(paqueteBase64,'base64'));
 try {
  const after=await state(restored.pool);assert.deepEqual(after.series,before.series);assert.equal(after.cuentas,before.cuentas);assert.equal(after.cobros,before.cobros);assert.equal(after.fichas,before.fichas);
  assert.equal((await restored.pool.query('select numero::text from clientes_estudiantiles where persona_id=$1',[fixture.personId])).rows[0].numero,'43000');
  const row=(await restored.pool.query("select numero,correlativo::text,creado_por,(creado_at at time zone 'UTC')::text as fecha from contratos_individuales where pasajero_id=$1",[fixture.passengerId])).rows[0];assert.equal(row.numero,'70027-07');assert.equal(row.correlativo,'7');assert.equal(row.creado_por,'operador_historico_ficticio');assert.match(row.fecha,/2025-03-04 13:14:15.123/);
 }finally{await restored.pool.close();}
 const retry=await request(endpoint,{...input,paqueteBase64});assert.equal(retry.status,200);assert.equal((await retry.json()).reaplicado,true);
 const changed=structuredClone(input);changed.numeraciones.entradas[0].numeroCliente='43001';const conflict=await request(endpoint,{...changed,paqueteBase64});assert.equal(conflict.status,409);assert.equal((await conflict.json()).paqueteBase64,undefined);
 assert.deepEqual(await state(pool),before);assert.equal(JSON.stringify(input),raw);
});
test('tipo inválido, ficha discordante y límite no crean números ni devuelven una copia parcial',async()=>{
 const before=await state(pool);
 for(const edit of [p=>p.numeraciones.entradas[0].numeroCliente=43000,p=>p.numeraciones.entradas[0].individual.fichaId=randomUUID()]){const input=payload();edit(input);const r=await request(endpoint,input);assert.equal(r.status,409);const result=await r.json();assert.equal(result.paqueteBase64,undefined);assert.doesNotMatch(JSON.stringify(result),/00990072|70027-07|operador_historico/);}
 const big=payload();big.numeraciones.procedencia.referencia='x'.repeat(8*1024*1024);assert.equal((await request(endpoint,big)).status,413);
 assert.equal((await request(endpoint,{...payload(),crearPasajeros:true})).status,400);assert.deepEqual(await state(pool),before);
});


test('un conflicto tardío en la segunda entrada mantiene su posición y deja intactos los números anteriores',async()=>{
 const {rows:[prior]}=await pool.query('select p.persona_id,pe.numero_documento as dni from pasajeros p join personas pe on pe.id=p.persona_id where p.id<>$1 limit 1',[fixture.passengerId]);
 await pool.query('insert into clientes_estudiantiles(persona_id,numero) values($1,43002)',[prior.persona_id]);
 try {
  const before=await state(pool),input=payload(),second={...input.numeraciones.entradas[0],dni:prior.dni,numeroCliente:'43003'};delete second.individual;input.numeraciones.entradas.push(second);
  const response=await request(endpoint,input);assert.equal(response.status,409);const data=await response.json();assert.equal(data.observaciones[0].hoja,'NUMERACIONES');assert.equal(data.observaciones[0].fila,2);assert.equal(data.observaciones[0].celda,'numeroCliente');
  assert.equal(data.paqueteBase64,undefined);assert.doesNotMatch(JSON.stringify(data),/43002|43003|00990070|operador_historico|Referencia privada/);assert.deepEqual(await state(pool),before);
 }finally{await pool.query('delete from clientes_estudiantiles where persona_id=$1',[prior.persona_id]);}
});
