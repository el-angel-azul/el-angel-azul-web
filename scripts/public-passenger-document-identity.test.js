require('./helpers/sin-secretos');
process.env.NODE_ENV='test';process.env.DATABASE_URL='adhesiones-tipadas-ficticias';
const test=require('node:test'),assert=require('node:assert/strict');
const db=require('../lib/db'),attention=require('../lib/attention'),validation=require('../assets/js/modules/ficha-validation');
const make=()=>process.env.EAA_TEST_POSTGRES_LOCAL==='1'?require('./helpers/postgres-local').crearPostgresLocal():require('./helpers/pglite-pool').crearPoolLocal();
async function fixture(){const pool=await make();db.__test.setPool(pool);const f=await require('./helpers/local-import-fixture').seedLocalImportTarget(pool);const target=(await pool.query('select p.*,g.colegio_id from pasajeros p join grupos g on g.id=p.grupo_id where p.id=$1',[f.passengerId])).rows[0];const contract=(await pool.query('update contratos set inscripcion_abierta=true where id=$1 returning inscripcion_codigo',[target.contrato_id])).rows[0];return {pool,target,context:await db.contextoInscripcion({codigo:contract.inscripcion_codigo})};}
function data(target,tipo,numero){const raw=require('./helpers/ficha-ficticia')({colegioId:target.colegio_id,planPagoId:target.plan_pago_id,documento:numero});raw.pasajeroTipoDocumento=tipo;raw.pasajeroNombre='Persona '+tipo;const result=validation.validarFichaPax(raw,{hoy:new Date('2026-12-04T12:00:00Z'),planesDisponibles:[target.plan_pago_id]});assert.equal(result.ok,true,JSON.stringify(result.errores));return result.datos;}
async function approve(id){const detail=await attention.ficha(id);return attention.review(id,{estado:'aprobada',version:detail.version,familiaConfirmo:true,planCondicionesVersion:detail.plan.version,planVersion:detail.plan.planVersion},'admin');}
async function finish(pool){db.__test.setPool(null);await pool.close();}
const state=async pool=>(await pool.query(`select jsonb_build_object('personas',(select jsonb_agg(to_jsonb(p) order by id) from personas p),'inscripciones',(select jsonb_agg(to_jsonb(i) order by id) from inscripciones i),'fichas',(select jsonb_agg(to_jsonb(f) order by id) from fichas_adhesion f)) as value`)).rows[0].value;

test('adhesión pública y revisión normal distinguen cuatro tipos con el mismo número sin alterar ficha firmada',async()=>{
 const f=await fixture();try{
  const people=new Set(),passengers=new Set();
  for(const tipo of ['DNI','Pasaporte','LC','LE']){
   const source=data(f.target,tipo,'00990072'),raw=structuredClone(source),pending=await db.insertFichaPublica(source,f.context),approved=await approve(pending.id);
   const row=(await f.pool.query('select pe.id,p.legacy_id,pe.tipo_documento,pe.numero_documento,fa.pasajero_tipo_documento,fa.pasajero_numero_documento,fa.firma_storage_path from pasajeros p join personas pe on pe.id=p.persona_id join inscripciones i on i.pasajero_id=p.id join fichas_adhesion fa on fa.inscripcion_id=i.id where p.id=$1',[approved.pasajeroId])).rows[0];
   assert.equal(row.tipo_documento,tipo);assert.equal(row.pasajero_tipo_documento,tipo);assert.equal(row.numero_documento,'00990072');assert.equal(row.pasajero_numero_documento,'00990072');assert.equal(row.firma_storage_path,source.firma);
   assert.equal(row.legacy_id,(tipo==='DNI'?'':tipo+':')+'00990072::'+f.target.viaje_id);
   people.add(row.id);passengers.add(approved.pasajeroId);assert.deepEqual(source,raw);
  }
  assert.equal(people.size,4);assert.equal(passengers.size,4);
 }finally{await finish(f.pool);}
});

test('Pasaporte alfanumérico y LC/LE de seis dígitos completan aprobación real preservando ceros',async()=>{
 const f=await fixture();try{for(const [tipo,numero]of [['Pasaporte','AB009972'],['LC','009972'],['LE','009973']]){
  const source=data(f.target,tipo,numero),pending=await db.insertFichaPublica(source,f.context),approved=await approve(pending.id);
  assert.equal((await f.pool.query('select pe.numero_documento from pasajeros p join personas pe on pe.id=p.persona_id where p.id=$1',[approved.pasajeroId])).rows[0].numero_documento,numero);
 }}finally{await finish(f.pool);}
});

test('identidad existente del mismo tipo no se sobreescribe y revisión rechaza contradicción firmada',async()=>{
 const f=await fixture();try{
  await f.pool.query("insert into personas(tipo_documento,numero_documento,nombre,apellido,nacimiento) values('Pasaporte','AB009972','Identidad previa','Apellido previo','2008-01-02')");
  const before=(await f.pool.query("select id,tipo_documento,numero_documento,nombre,apellido,nacimiento from personas where numero_documento='AB009972'")).rows;
  const pending=await db.insertFichaPublica(data(f.target,'Pasaporte','AB009972'),f.context);
  await assert.rejects(approve(pending.id),/identidad difieren/);
  assert.deepEqual((await f.pool.query("select id,tipo_documento,numero_documento,nombre,apellido,nacimiento from personas where numero_documento='AB009972'")).rows,before);
 }finally{await finish(f.pool);}
});

test('fallo tardío de adhesión revierte persona tipada e inscripción y conserva la fuente',async()=>{
 const f=await fixture();try{
  const source=data(f.target,'Pasaporte','AB009972'),raw=structuredClone(source),before=await state(f.pool);
  db.__test.setPool({...f.pool,async connect(){const c=await f.pool.connect();return {...c,async query(sql,args){if(/insert into fichas_adhesion/.test(sql))throw new Error('Fallo ficticio de adhesión');return c.query(sql,args);}};}});
  await assert.rejects(db.insertFichaPublica(source,f.context),/Fallo ficticio/);db.__test.setPool(f.pool);
  assert.deepEqual(await state(f.pool),before);assert.deepEqual(source,raw);
 }finally{await finish(f.pool);}
});
