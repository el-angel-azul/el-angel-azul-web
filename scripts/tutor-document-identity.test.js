require('./helpers/sin-secretos');
process.env.NODE_ENV='test';process.env.DATABASE_URL='tutores-tipados-ficticios';
const test=require('node:test'),assert=require('node:assert/strict');
const db=require('../lib/db'),validation=require('../assets/js/modules/ficha-validation');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {seedHistoricalTutorTarget}=require('./helpers/historical-tutors-fixture');
const {applyHistoricalTutors}=require('./helpers/historical-tutors');
const input=row=>({pasajeroNombre:row.pasajero.nombre,pasajeroApellido:row.pasajero.apellido,pasajeroNumeroDocumento:row.pasajero.dni,...row.tutor});
async function setup(options){const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'?await require('./helpers/postgres-local').crearPostgresLocal(options):await crearPoolLocal(options);db.__test.setPool(pool);const f=await seedHistoricalTutorTarget(pool);return {pool,...f};}
async function finish(pool){db.__test.setPool(null);await pool.close();}
async function addPassenger(pool,prior,tipo,numero){
 const person=(await pool.query("insert into personas(tipo_documento,numero_documento,nombre,apellido) values($1,$2,'Persona ficticia','Otra') returning id",[tipo,numero])).rows[0];
 return (await pool.query("insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado) select $1,viaje_id,grupo_id,contrato_id,plan_pago_id,'activo' from pasajeros where id=$2 returning id",[person.id,prior])).rows[0].id;
}
const review=(id,pax,verified=true)=>db.saveFichasTutorAdmin([{id,estado_revision:'revisada',pasajero_id:pax,...(verified?{identidad_verificada:'TRUE'}:{})}],[],'admin');

test('revisión normal no vincula solicitud DNI con otro tipo de igual número ni concede acceso',async()=>{
 const f=await setup();try{
  const original=input(f.source.solicitudes[0]),pending=await db.insertFichaTutor(original);
  const foreign=await addPassenger(f.pool,f.passengerId,'Pasaporte',original.pasajeroNumeroDocumento);
  const wrong=await review(pending.id,foreign);assert.equal(wrong.updated,0);assert.equal(wrong.failed.length,1);
  assert.match(wrong.failed[0].error,/tipo y número/);
  assert.equal((await f.pool.query('select estado_revision,pasajero_id from fichas_tutor where id=$1',[pending.id])).rows[0].estado_revision,'pendiente');
  assert.equal((await f.pool.query('select count(*)::int as n from pasajero_responsables')).rows[0].n,0);
  assert.equal((await review(pending.id,f.passengerId,false)).failed.length,1);
  assert.equal((await review(pending.id,f.passengerId)).updated,1);
  const links=(await f.pool.query('select pasajero_id from pasajero_responsables')).rows;assert.deepEqual(links,[{pasajero_id:f.passengerId}]);
  assert.equal((await db.listFichasTutorAdmin())[0].pasajero_tipo_documento,'DNI');
 }finally{await finish(f.pool);}
});

test('validador mantiene DNI omitido y admite pasajero tipado sin cambiar documento del tutor',async()=>{
 const f=await setup();try{
  const legacy=input(f.source.solicitudes[0]),before=structuredClone(legacy);
  assert.equal(validation.validarFichaTutor(legacy).datos.pasajeroTipoDocumento,'DNI');assert.deepEqual(legacy,before);
  for(const [tipo,numero]of [['DNI','00990070'],['Pasaporte','AB009971'],['LC','009971'],['LE','009972']]){
   const data={...legacy,pasajeroTipoDocumento:tipo,pasajeroNumeroDocumento:numero,tipoDocumento:'Pasaporte',numeroDocumento:'AB009973'};
   const original=structuredClone(data),result=validation.validarFichaTutor(data);
   assert.equal(result.ok,true,JSON.stringify(result.errores));assert.equal(result.datos.pasajeroNumeroDocumento,numero);
   assert.equal(result.datos.tipoDocumento,'Pasaporte');assert.deepEqual(data,original);
  }
  assert.equal(validation.validarFichaTutor({...legacy,pasajeroTipoDocumento:'Otro'}).ok,false);
  assert.equal(validation.validarFichaTutor({...legacy,pasajeroTipoDocumento:'DNI',pasajeroNumeroDocumento:'009971'}).ok,false);
 }finally{await finish(f.pool);}
});

test('índice tipado conserva solicitudes distintas con mismo número PAX y tutor; duplicado exacto rechaza',async()=>{
 const f=await setup();try{
  const base=input(f.source.solicitudes[0]);
  for(const tipo of ['DNI','Pasaporte','LC','LE'])for(const tutorTipo of ['DNI','Pasaporte']){
   const result=validation.validarFichaTutor({...base,pasajeroTipoDocumento:tipo,tipoDocumento:tutorTipo});assert.equal(result.ok,true);
   await db.insertFichaTutor(result.datos);
   await assert.rejects(db.insertFichaTutor(result.datos),e=>e.statusCode===409);
  }
  assert.equal((await f.pool.query('select count(*)::int as n from fichas_tutor')).rows[0].n,8);
  assert.equal((await f.pool.query('select count(*)::int as n from pasajero_responsables')).rows[0].n,0);
  await assert.rejects(db.insertFichaTutor({...base,pasajeroNumeroDocumento:'AB009971'}),e=>e.code==='23514');
 }finally{await finish(f.pool);}
});

test('pasaporte alfanumérico y LC de seis dígitos se guardan y revisan por identidad exacta',async()=>{
 const f=await setup();try{
  const base=input(f.source.solicitudes[0]);
  for(const [tipo,numero]of [['Pasaporte','AB009971'],['LC','009971']]){
   const passenger=await addPassenger(f.pool,f.passengerId,tipo,numero),data=validation.validarFichaTutor({...base,pasajeroTipoDocumento:tipo,pasajeroNumeroDocumento:numero});
   assert.equal(data.ok,true);const pending=await db.insertFichaTutor(data.datos);
   assert.equal((await review(pending.id,passenger,false)).failed.length,1);
   assert.equal((await review(pending.id,passenger)).updated,1);
   assert.equal((await f.pool.query('select pasajero_id from fichas_tutor where id=$1',[pending.id])).rows[0].pasajero_id,passenger);
  }
 }finally{await finish(f.pool);}
});

test('migración conserva fuente, huella, snapshot V1, instantes y replay sin habilitar vínculos',async()=>{
 const f=await setup({hasta:77});try{
  const source=structuredClone(f.source),c=await f.pool.connect();
  try{await c.query('begin');await applyHistoricalTutors(c,source,{lote:'legacy-antes-78'});await c.query('commit');}finally{c.release();}
  const before=(await f.pool.query("select to_jsonb(e) as row from eventos_administrativos e where entidad='importacion_tutores_historicos_local'")).rows;
  const old=(await f.pool.query('select to_jsonb(f) as row from fichas_tutor f')).rows[0].row;
  await f.pool.migrate();
  const current=(await f.pool.query('select to_jsonb(f) as row from fichas_tutor f')).rows[0].row;
  const {pasajero_tipo_documento,...unchanged}=current;assert.equal(pasajero_tipo_documento,'DNI');assert.deepEqual(unchanged,old);
  const client=await f.pool.connect();try{await client.query('begin');assert.equal((await applyHistoricalTutors(client,source,{lote:'legacy-antes-78'})).reaplicado,true);await client.query('commit');}finally{client.release();}
  assert.deepEqual((await f.pool.query("select to_jsonb(e) as row from eventos_administrativos e where entidad='importacion_tutores_historicos_local'")).rows,before);
  assert.deepEqual(source,f.source);assert.equal((await f.pool.query('select count(*)::int as n from pasajero_responsables')).rows[0].n,0);
 }finally{await finish(f.pool);}
});


test('0078 rechaza herencia vinculada incompatible sin asignar tipo ni reparar filas',async()=>{
 for(const [tipo,numero]of [['Pasaporte','00990070'],['DNI','00990071']]){
  const f=await setup({hasta:77});try{
   const client=await f.pool.connect();try{await client.query('begin');await applyHistoricalTutors(client,f.source,{lote:'herencia-incompatible'});await client.query('commit');}finally{client.release();}
   const other=await addPassenger(f.pool,f.passengerId,tipo,numero);
   await f.pool.query('update fichas_tutor set pasajero_id=$1',[other]);
   const before=(await f.pool.query('select to_jsonb(f) as row from fichas_tutor f')).rows;
   const events=(await f.pool.query('select to_jsonb(e) as row from eventos_administrativos e order by id')).rows;
   await assert.rejects(f.pool.migrate(),error=>{
    assert.equal(error.code,'23514');assert.equal(error.constraint,'eaa_tutor_heredado_identidad');
    assert.equal(error.message,'La migración requiere revisar solicitudes de tutor con identidad vinculada incompatible.');return true;
   });
   assert.equal((await f.pool.query("select 1 from information_schema.columns where table_schema='public' and table_name='fichas_tutor' and column_name='pasajero_tipo_documento'")).rows.length,0);
   assert.deepEqual((await f.pool.query('select to_jsonb(f) as row from fichas_tutor f')).rows,before);
   assert.deepEqual((await f.pool.query('select to_jsonb(e) as row from eventos_administrativos e order by id')).rows,events);
   assert.equal((await f.pool.query('select count(*)::int as n from pasajero_responsables')).rows[0].n,0);
  }finally{await finish(f.pool);}
 }
});
