require('./helpers/sin-secretos');
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-ficticio',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:randomUUID(),EAA_AGENTE1_PASSWORD:randomUUID()});
const db=require('../lib/db'),bundle=require('./helpers/local-bundle');
let pool,storage,server,origin,admin,agency,fixture;
const endpoint='/api/admin/importaciones/local/contratos';
const request=(path=endpoint,body,cookie=admin,source=origin)=>fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{Origin:source,...(cookie?{Cookie:cookie}:{}),'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
const payload=()=>({lote:'api-contrato-ficticio',contrato:structuredClone(fixture.source)});
const counts=async p=>(await p.query(`select (select count(*)::int from contratos) as contratos,(select count(*)::int from planes_pago) as planes,(select count(*)::int from condiciones_contratos_firmados) as firmas,(select count(*)::int from numeracion_estudiantil) as numeros,(select count(*)::int from eventos_administrativos) as eventos`)).rows[0];
test.before(async()=>{
 pool=await require('./helpers/pglite-pool').crearPoolLocal();db.__test.setPool(pool);
 fixture=await require('./helpers/contracts-local-fixture').seedLocalContractTarget(pool);storage=bundle.createMemoryStorage();
 server=require('../server').createAppServer({localBundleStorage:storage});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});origin='http://127.0.0.1:'+server.address().port;
 for(const username of ['admin','agente1']) {
  const response=await request('/api/admin/login',{username,password:process.env[username==='admin'?'EAA_ADMIN_PASSWORD':'EAA_AGENTE1_PASSWORD']},null);
  assert.equal(response.status,200);const cookie=response.headers.get('set-cookie').split(';')[0];if(username==='admin')admin=cookie;else agency=cookie;
 }
});
test.after(async()=>{if(server?.listening)await new Promise(resolve=>server.close(resolve));db.__test.setPool(null);await pool?.close();});
test('contratos históricos exige admin, mismo origen y capacidad local',async()=>{
 assert.equal((await request(endpoint,payload(),null)).status,401);assert.equal((await request(endpoint,payload(),agency)).status,403);
 assert.equal((await request(endpoint,payload(),admin,'https://ajeno.example')).status,403);assert.equal((await request()).status,405);
 assert.equal((await(await request('/api/admin/importaciones/local')).json()).contratos,true);
 db.__test.setPool({query:pool.query,connect:pool.connect});
 try {assert.equal((await request(endpoint,payload())).status,409);assert.equal((await(await request('/api/admin/importaciones/local')).json()).contratos,false);}finally{db.__test.setPool(pool);}
});
test('contrato explícito genera otra copia, planes y suscriptores sin inventar firma ni abrir inscripciones',async()=>{
 const before=await counts(pool),input=payload(),raw=JSON.stringify(input),objects=storage.entries();
 const response=await request(endpoint,input);assert.equal(response.status,200);const result=await response.json();
 const {paqueteBase64,...summary}=result;
 assert.deepEqual(summary,{ok:true,estado:'ensayo_contrato_local',contratos:1,planes:3,suscriptores:2,firma_pendiente:true,fuente_documental_cotejada:false,reaplicado:false});
 assert.doesNotMatch(JSON.stringify(summary),/99001101|reservado|Referencia ficticia|Condiciones|Servicios/);
 const restored=await bundle.restoreLocalBundle(Buffer.from(paqueteBase64,'base64'));
 try {
  const contract=(await restored.pool.query('select * from contratos where codigo_contrato=$1',[fixture.source.codigo])).rows[0];
  assert.equal(contract.inscripcion_abierta,false);
  assert.equal((await restored.pool.query('select count(*)::int as n from planes_pago where contrato_id=$1',[contract.id])).rows[0].n,3);
  assert.equal((await counts(restored.pool)).firmas,before.firmas);assert.equal((await counts(restored.pool)).numeros,before.numeros);
  db.__test.setPool(restored.pool);
  try {const audit=await require('../lib/admin-audit').list(new URLSearchParams('entidad=importaciones_locales&accion=aplicar'));
   assert.equal(audit.eventos.length,1);assert.match(audit.eventos[0].resumen,/Contratos: 1.*Planes: 3.*Suscriptores: 2.*Firma pendiente.*Fuente documental sin cotejar/);
   assert.doesNotMatch(JSON.stringify(audit),/99001101|reservado|Referencia ficticia|Condiciones históricas|Servicios históricos/);
  }finally{db.__test.setPool(pool);}
 }finally{await restored.pool.close();}
 const retry=await request(endpoint,{...input,paqueteBase64});assert.equal(retry.status,200);assert.equal((await retry.json()).reaplicado,true);
 const changed=structuredClone(input);changed.contrato.condiciones+=' cambio';const conflict=await request(endpoint,{...changed,paqueteBase64});assert.equal(conflict.status,409);const conflictData=await conflict.json();assert.equal(conflictData.paqueteBase64,undefined);assert.equal(conflictData.observaciones[0].celda,'replay');assert.equal(Object.hasOwn(conflictData.observaciones[0],'fila'),false);
 assert.deepEqual(await counts(pool),before);assert.deepEqual(storage.entries(),objects);assert.equal(JSON.stringify(input),raw);
});
test('datos incompletos, fuentes grandes y conflicto tardío rechazan sin artefacto ni cambios en el origen',async()=>{
 const before=await counts(pool);
 const invalid=payload();invalid.contrato.suscriptores.pop();assert.equal((await request(endpoint,invalid)).status,409);
 const missing=payload();delete missing.contrato;assert.equal((await request(endpoint,missing)).status,400);
 const big=payload();big.contrato.condiciones='x'.repeat(8*1024*1024);assert.equal((await request(endpoint,big)).status,413);
 const late=payload();late.contrato.grupo_id=randomUUID();const response=await request(endpoint,late);assert.equal(response.status,409);
 const detail=await response.json();assert.equal(detail.paqueteBase64,undefined);assert.equal(detail.copiaBase64,undefined);assert.doesNotMatch(JSON.stringify(detail),/99001101|Suscriptor ficticio|Referencia ficticia/);
 assert.equal((await request(endpoint,{...payload(),crearPasajeros:true})).status,400);
 assert.deepEqual(await counts(pool),before);
});


test('el diagnóstico HTTP conserva plan y cuota de origen sin filtrar los datos del archivo',async()=>{
 const before=await counts(pool),input=payload();input.contrato.planes[1].cuotas[1].monto='Dato privado ficticio';
 const response=await request(endpoint,input);assert.equal(response.status,409);const data=await response.json();
 assert.equal(data.observaciones[0].hoja,'PLANES');assert.equal(data.observaciones[0].fila,2);assert.equal(data.observaciones[0].celda,'cuotas[1].monto');
 assert.equal(data.paqueteBase64,undefined);assert.doesNotMatch(JSON.stringify(data),/Dato privado|Suscriptor ficticio|99001101|Referencia ficticia/);
 const conflict=payload();conflict.contrato.codigo='70027';const existing=await request(endpoint,conflict);assert.equal(existing.status,409);const result=await existing.json();assert.equal(result.observaciones[0].hoja,'CONTRATO');assert.equal(result.observaciones[0].celda,'codigo');assert.equal(Object.hasOwn(result.observaciones[0],'fila'),false);
 assert.deepEqual(await counts(pool),before);
});


test('un validador compartido sin código propio conserva posición segura y su respuesta HTTP previa',async()=>{
 const before=await counts(pool),input=payload();input.contrato.suscriptores[1].email='Correo privado inválido';
 const response=await request(endpoint,input);assert.equal(response.status,400);const data=await response.json();assert.match(data.error,/No pudimos completar el ensayo local/);
 assert.equal(data.observaciones[0].hoja,'CONTRATO');assert.equal(data.observaciones[0].celda,'suscriptores');assert.doesNotMatch(JSON.stringify(data),/Correo privado|Suscriptor ficticio|99001102/);assert.equal(data.paqueteBase64,undefined);assert.deepEqual(await counts(pool),before);
});
