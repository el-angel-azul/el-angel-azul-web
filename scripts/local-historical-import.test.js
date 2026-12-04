const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {gzipSync}=require('node:zlib');
require('./helpers/sin-secretos');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:randomUUID(),EAA_AGENTE1_PASSWORD:randomUUID()});
const db=require('../lib/db');
const {createAppServer}=require('../server');
const localImport=require('../lib/local-historical-import');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {seedLocalImportTarget}=require('./helpers/local-import-fixture');
let pool,server,origin,admin,agent,fixture;
const readCounts=async()=>(await pool.query(`select (select count(*)::int from cuentas_pasajeros) as cuentas,
  (select count(*)::int from pagos_manuales) as cobros,(select count(*)::int from imputaciones_pagos) as imputaciones`)).rows[0];
const request=(path='/api/admin/importaciones/local',body,cookie=admin,source=origin)=>fetch(origin+path,{
  method:body===undefined?'GET':'POST',headers:{Origin:source,...(cookie?{Cookie:cookie}:{}),'Content-Type':'application/json'},
  ...(body===undefined?{}:{body:JSON.stringify(body)})});
const payload=()=>({lote:'ensayo-panel-ficticio',hojas:structuredClone(fixture.hojas)});

test.before(async()=>{
  pool=await crearPoolLocal();db.__test.setPool(pool);fixture=await seedLocalImportTarget(pool);
  server=createAppServer();await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  origin='http://127.0.0.1:'+server.address().port;
  for(const user of ['admin','agente1']) {
    const response=await request('/api/admin/login',{username:user,password:process.env[user==='admin'?'EAA_ADMIN_PASSWORD':'EAA_AGENTE1_PASSWORD']},null);
    assert.equal(response.status,200);
    const cookie=response.headers.get('set-cookie').split(';')[0];
    if(user==='admin') admin=cookie;else agent=cookie;
  }
});
test.after(async()=>{if(server?.listening) await new Promise(resolve=>server.close(resolve));await pool?.close();});

test('solo Administración puede consultar y ensayar, y el POST exige el origen del panel',async()=>{
  assert.equal((await request(undefined,undefined,null)).status,401);
  assert.equal((await request(undefined,undefined,agent)).status,403);
  assert.equal((await request('/api/admin/importaciones/local/ensayar',payload(),agent)).status,403);
  assert.equal((await request('/api/admin/importaciones/local/ensayar',payload(),admin,'https://ajeno.example')).status,403);
  const response=await request();
  assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
  const data=await response.json();assert.equal(data.disponible,true);
  assert.deepEqual(data.plantilla.map(sheet=>sheet.nombre),['INSTRUCCIONES','PASAJEROS','VIAJES_GRUPOS','CUOTAS','PAGOS']);
});

test('el ensayo clona la demo y su copia reintentada sin modificar el pool vivo ni la fuente',async()=>{
  const body=payload();
  body.hojas.PASAJEROS.B2={t:'n',v:990070,w:'00990070'};
  body.hojas.CUOTAS.E2={t:'d',v:'2027-06-10T03:00:00.000Z'};
  const before=JSON.stringify(body),counts=await readCounts();
  const response=await request('/api/admin/importaciones/local/ensayar',body);
  assert.equal(response.status,200);
  const result=await response.json();assert.equal(result.ok,true);assert.equal(result.cuentas,1);
  assert.deepEqual(await readCounts(),counts);assert.equal(JSON.stringify(body),before);
  const {copiaBase64,...diagnostic}=result;
  assert.doesNotMatch(JSON.stringify(diagnostic),/00990070|Ensayo reservado|Pasajero ficticio/);
  const bytes=Buffer.from(copiaBase64,'base64'),original=Buffer.from(bytes);
  const clone=await crearPoolLocal({copia:new Blob([bytes])});
  try {
    const account=await require('../lib/student-accounts').summaryWithClient(clone,fixture.passengerId,'2027-06-03');
    assert.equal(account.saldo_centavos,'0');assert.equal(account.pagado_centavos,'10001');
    assert.deepEqual(account.cuotas.map(row=>row.estado),['pagada','pagada']);
  } finally {await clone.close();}
  const retry=await request('/api/admin/importaciones/local/ensayar',{...body,copiaBase64});
  assert.equal(retry.status,200);assert.equal((await retry.json()).reaplicado,true);
  assert.deepEqual(bytes,original);assert.deepEqual(await readCounts(),counts);
  const wrong=structuredClone(body);wrong.hojas.PASAJEROS.A2.v='99999';
  wrong.hojas.CUOTAS.A2.v='99999';wrong.hojas.CUOTAS.A3.v='99999';
  wrong.hojas.PAGOS.A2.v='99999';wrong.hojas.PAGOS.A3.v='99999';
  const rejected=await request('/api/admin/importaciones/local/ensayar',wrong);
  assert.equal(rejected.status,409);assert.equal((await rejected.json()).ok,false);
  assert.deepEqual(await readCounts(),counts);
});

test('fórmulas, errores de celda, coordenadas y copias inválidas devuelven diagnóstico sin datos privados',async()=>{
  const body=payload();body.hojas.CUOTAS.D2={t:'n',v:40,f:'20+20'};
  const response=await request('/api/admin/importaciones/local/ensayar',body);
  const result=await response.json();assert.equal(response.status,400);
  assert.equal(result.estado,'entrada_invalida');assert.equal(result.observaciones[0].celda,'D2');
  assert.doesNotMatch(JSON.stringify(result),/00990070|20\+20|Ensayo reservado/);
  const malformed=payload();malformed.hojas.CUOTAS.D2={t:'e',v:7};
  assert.equal((await request('/api/admin/importaciones/local/ensayar',malformed)).status,400);
  const tooMany=payload();tooMany.hojas.PASAJEROS.A5002={t:'s',v:'dato ficticio'};
  assert.equal((await request('/api/admin/importaciones/local/ensayar',tooMany)).status,413);
  const pathInput=await request('/api/admin/importaciones/local/ensayar',{...payload(),ruta:'/ruta/ficticia/no-admitida'});
  assert.equal(pathInput.status,400);assert.doesNotMatch(JSON.stringify(await pathInput.json()),/ruta\/ficticia/);
  const badCopy=await request('/api/admin/importaciones/local/ensayar',{...payload(),copiaBase64:'copia-inválida'});
  assert.equal(badCopy.status,400);assert.equal((await badCopy.json()).copiaBase64,undefined);
  assert.deepEqual(await readCounts(),{cuentas:0,cobros:0,imputaciones:0});
});

test('el cuerpo HTTP y los metadatos de la planilla respetan sus límites de carga',async()=>{
  const metadata=payload();metadata.hojas.PASAJEROS.A1.v='x'.repeat(localImport.limits.tablas);
  const metadataResponse=await request('/api/admin/importaciones/local/ensayar',metadata);
  assert.equal(metadataResponse.status,413);assert.match((await metadataResponse.json()).error,/4 MiB/);
  const body=JSON.stringify({relleno:'x'.repeat(localImport.requestLimit)});
  const response=await fetch(origin+'/api/admin/importaciones/local/ensayar',{method:'POST',
    headers:{Origin:origin,Cookie:admin,'Content-Type':'application/json'},body});
  assert.equal(response.status,413);assert.match((await response.json()).error,/28 MiB/);
  assert.deepEqual(await readCounts(),{cuentas:0,cobros:0,imputaciones:0});
});

test('el límite de descompresión rechaza una copia excesiva antes de restaurarla',async()=>{
  const compressed=gzipSync(Buffer.alloc(localImport.limits.descomprimida+1),{level:1});
  const fake={copiaLocal:async()=>new Blob([compressed]),connect:async()=>({release(){}})};
  await assert.rejects(localImport.rehearse(fake,payload()),error=>error.statusCode===413);
});

test('la instantánea espera el commit o rollback de una edición en curso',async()=>{
  const originalCopy=pool.copiaLocal;
  let copied=0;
  pool.copiaLocal=async()=>{copied++;return originalCopy();};
  try {
    let currentName='Pasajero ficticio';
    for(const command of ['COMMIT','ROLLBACK']) {
      const edit=await pool.connect();
      let result;
      try {
        await edit.query('BEGIN');
        const pendingName=command==='COMMIT'?'Nombre ficticio editado':'Nombre temporal descartado';
        await edit.query('update personas set nombre=$2 where id=(select persona_id from pasajeros where id=$1)',[fixture.passengerId,pendingName]);
        const before=copied;
        result=localImport.rehearse(pool,payload());
        await edit.query('select 1');
        assert.equal(copied,before);
        await edit.query(command);
      } finally {edit.release();}
      const imported=await result;
      const clone=await crearPoolLocal({copia:new Blob([Buffer.from(imported.copiaBase64,'base64')])});
      if(command==='COMMIT') currentName='Nombre ficticio editado';
      try {
        const {rows:[person]}=await clone.query('select pe.nombre from personas pe join pasajeros p on p.persona_id=pe.id where p.id=$1',[fixture.passengerId]);
        assert.equal(person.nombre,currentName);
      } finally {await clone.close();}
    }
  } finally {pool.copiaLocal=originalCopy;}
  assert.deepEqual(await readCounts(),{cuentas:0,cobros:0,imputaciones:0});
});

test('un pool PostgreSQL sin copiaLocal informa la dependencia y rechaza el ensayo',async()=>{
  const noCopy={query:pool.query,connect:pool.connect,on(){}};
  db.__test.setPool(noCopy);
  try {
    const status=await request();assert.equal(status.status,200);assert.equal((await status.json()).disponible,false);
    const response=await request('/api/admin/importaciones/local/ensayar',payload());
    assert.equal(response.status,409);assert.match((await response.json()).error,/PGlite local/);
    const supplied=await request('/api/admin/importaciones/local/ensayar',{...payload(),copiaBase64:'aGVsbG8='});
    assert.equal(supplied.status,409);
  } finally {db.__test.setPool(pool);}
  assert.deepEqual(await readCounts(),{cuentas:0,cobros:0,imputaciones:0});
});

test('el alta histórica exige opt-in booleano y crea identidades solo en la copia descargable',async()=>{
  const tables=structuredClone(fixture.tables);
  const {rows:[target]}=await pool.query('select plan_pago_id from pasajeros where id=$1',[fixture.passengerId]);
  tables.PASAJEROS[0].push('pasajero_nombre','pasajero_apellido','pasajero_estado','plan_id','pasajero_numeracion');
  tables.PASAJEROS[1][1]='00990071';
  tables.PASAJEROS[1].push('Nueva persona ficticia','Apellido informado','activo',target.plan_pago_id,'sin_numeracion');
  for(const sheet of ['CUOTAS','PAGOS']) for(const row of tables[sheet].slice(1)) row[1]='00990071';
  const hojas=Object.fromEntries(Object.entries(tables).map(([name,rows])=>[name,Object.fromEntries(rows.flatMap((row,r)=>
    row.map((value,c)=>[String.fromCharCode(65+c)+(r+1),{t:'s',v:value}])))]));
  const body={lote:'alta-historica-http',hojas};
  const before=(await pool.query('select count(*)::int as n from personas')).rows[0].n;
  for(const invalid of ['true',1,null,{}]) {
    assert.equal((await request('/api/admin/importaciones/local/ensayar',{...body,crearPasajeros:invalid})).status,400);
  }
  const denied=await request('/api/admin/importaciones/local/ensayar',body);
  assert.equal((await denied.json()).ok,false);
  const response=await request('/api/admin/importaciones/local/ensayar',{...body,crearPasajeros:true});
  const result=await response.json();
  assert.equal(response.status,200,JSON.stringify(result));assert.equal(result.ok,true);
  assert.equal(result.personas_creadas,1);assert.equal(result.vinculos_creados,1);
  const {copiaBase64,...summary}=result;
  assert.doesNotMatch(JSON.stringify(summary),/00990071|Nueva persona ficticia|Apellido informado/);
  const clone=await crearPoolLocal({copia:new Blob([Buffer.from(copiaBase64,'base64')])});
  try {
    const {rows:[created]}=await clone.query(`select pe.nombre,pe.apellido,p.id from personas pe
      join pasajeros p on p.persona_id=pe.id where pe.numero_documento='00990071'`);
    assert.equal(created.nombre,'Nueva persona ficticia');assert.equal(created.apellido,'Apellido informado');
    const account=await require('../lib/student-accounts').summaryWithClient(clone,created.id,'2027-06-03');
    assert.equal(account.saldo_centavos,'0');assert.equal(account.pagado_centavos,'10001');
  } finally {await clone.close();}
  const retry=await request('/api/admin/importaciones/local/ensayar',{...body,crearPasajeros:true,copiaBase64});
  assert.equal((await retry.json()).reaplicado,true);
  assert.equal((await pool.query('select count(*)::int as n from personas')).rows[0].n,before);
  assert.equal((await pool.query("select count(*)::int as n from personas where numero_documento='00990071'")).rows[0].n,0);
});

test('el plan histórico explícito se crea inactivo en otra copia sin cambiar el plan anterior ni la oferta',async()=>{
  const tables=structuredClone(fixture.tables);
  const {rows:[target]}=await pool.query('select plan_pago_id from pasajeros where id=$1',[fixture.passengerId]);
  const planBefore=(await pool.query('select * from planes_pago where id=$1',[target.plan_pago_id])).rows;
  const termsBefore=(await pool.query('select * from condiciones_planes where plan_id=$1',[target.plan_pago_id])).rows;
  const metadata={nombre:'Plan histórico ficticio de HTTP',version:7,moneda:'ARS',condiciones:'Condiciones reservadas del ensayo HTTP',
    fuente:'Documento privado ficticio HTTP',referencia:'Referencia privada HTTP',plan_actual_id:target.plan_pago_id};
  tables.PASAJEROS[0].push('plan_historico');tables.PASAJEROS[1][5]='200,03';tables.PASAJEROS[1].push(JSON.stringify(metadata));
  tables.VIAJES_GRUPOS[1][2]='200,03';tables.CUOTAS[0].push('cuota_concepto');
  tables.CUOTAS[1][3]='80';tables.CUOTAS[1][7]='80,25';tables.CUOTAS[1].push('Anticipo histórico informado');
  tables.CUOTAS[2][3]='120,03';tables.CUOTAS[2].push('Saldo histórico informado');
  tables.PAGOS[2][3]='200,03';tables.PAGOS[2][7]=JSON.stringify([{cuota_numero:'1',monto:'80'},{cuota_numero:'2',monto:'120,03'}]);
  const hojas=Object.fromEntries(Object.entries(tables).map(([name,rows])=>[name,Object.fromEntries(rows.flatMap((row,r)=>
    row.map((value,c)=>[String.fromCharCode(65+c)+(r+1),{t:'s',v:value}])))]));
  const body={lote:'plan-historico-http',hojas};
  for(const invalid of ['true',1,null,{}]) assert.equal((await request('/api/admin/importaciones/local/ensayar',{...body,crearPlanesHistoricos:invalid})).status,400);
  assert.equal((await(await request('/api/admin/importaciones/local/ensayar',body)).json()).ok,false);
  assert.equal((await request('/api/admin/importaciones/local/ensayar',{...body,crearPlanesHistoricos:true,crearPasajeros:true})).status,400);
  assert.equal((await request('/api/admin/importaciones/local/ensayar',{...body,crearPlanesHistoricos:true},agent)).status,403);
  assert.equal((await request('/api/admin/importaciones/local/ensayar',{...body,crearPlanesHistoricos:true},admin,'https://ajeno.example')).status,403);
  const response=await request('/api/admin/importaciones/local/ensayar',{...body,crearPlanesHistoricos:true});
  const result=await response.json();assert.equal(response.status,200);assert.equal(result.ok,true);
  assert.equal(result.planes_historicos_creados,1);
  const {copiaBase64,...summary}=result;
  assert.doesNotMatch(JSON.stringify(summary),/Condiciones reservadas|Documento privado|Referencia privada|plan_historico/);
  const clone=await crearPoolLocal({copia:new Blob([Buffer.from(copiaBase64,'base64')])});
  try {
    const {rows:[account]}=await clone.query('select plan_id,plan_nombre,plan_version,total_centavos::text from cuentas_pasajeros where pasajero_id=$1',[fixture.passengerId]);
    assert.notEqual(account.plan_id,target.plan_pago_id);assert.equal(account.plan_version,7);assert.equal(account.total_centavos,'20003');
    assert.equal((await clone.query('select activo from planes_pago where id=$1',[account.plan_id])).rows[0].activo,false);
    assert.deepEqual((await clone.query('select * from planes_pago where id=$1',[target.plan_pago_id])).rows,planBefore);
    assert.deepEqual((await clone.query('select * from condiciones_planes where plan_id=$1',[target.plan_pago_id])).rows,termsBefore);
  } finally {await clone.close();}
  const retry=await request('/api/admin/importaciones/local/ensayar',{...body,crearPlanesHistoricos:true,copiaBase64});
  assert.equal((await retry.json()).reaplicado,true);
  assert.deepEqual((await pool.query('select * from planes_pago where id=$1',[target.plan_pago_id])).rows,planBefore);
  assert.equal((await pool.query('select plan_pago_id from pasajeros where id=$1',[fixture.passengerId])).rows[0].plan_pago_id,target.plan_pago_id);
  assert.deepEqual(await readCounts(),{cuentas:0,cobros:0,imputaciones:0});
});
