// Concurrencia real: solicitudes históricas pendientes frente a revisión normal.
require('./helpers/sin-secretos');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'postgres-ficticio-descartable'});
const test=require('node:test'),assert=require('node:assert/strict');
const db=require('../lib/db');
const {applyHistoricalTutors:apply}=require('./helpers/historical-tutors');
const {seedHistoricalTutorTarget:seed}=require('./helpers/historical-tutors-fixture');
const native=process.env.EAA_TEST_POSTGRES_LOCAL==='1';
async function snapshot(pool){return (await pool.query(`select jsonb_build_object(
 'fichas',(select jsonb_agg(to_jsonb(f) order by f.id) from fichas_tutor f),
 'responsables',(select coalesce(jsonb_agg(to_jsonb(r) order by r.id),'[]') from responsables r),
 'vinculos',(select coalesce(jsonb_agg(to_jsonb(v) order by v.responsable_id),'[]') from pasajero_responsables v),
 'tokens',(select count(*) from portal_invitaciones),'sesiones',(select count(*) from portal_sesiones),
 'eventos',(select jsonb_agg(to_jsonb(e) order by e.id) from eventos_administrativos e)) as state`)).rows[0].state;}
async function waitsFor(pool,waiting,blocking){
 for(const deadline=Date.now()+3000;Date.now()<deadline;){
  const {rows:[r]}=await pool.query('select wait_event_type,pg_blocking_pids(pid) as blockers from pg_stat_activity where pid=$1',[waiting]);
  if(r?.wait_event_type==='Lock'&&r.blockers.includes(blocking))return;
  await new Promise(resolve=>setTimeout(resolve,10));
 }
 assert.fail('la conexión independiente debe esperar el bloqueo de la ficha');
}
function latch(){let release,reach;const gate=new Promise(r=>release=r),reached=new Promise(r=>reach=r);return {release,reach,gate,reached};}
async function setup(){
 const pool=await require('./helpers/postgres-local').crearPostgresLocal();
 try{
  db.__test.setPool(pool);const {source,passengerId}=await seed(pool),seedClient=await pool.connect();
  try{await seedClient.query('begin');await apply(seedClient,source,{lote:'tutor-review'});await seedClient.query('commit');}finally{seedClient.release();}
  const f=(await pool.query('select id from fichas_tutor')).rows[0];
  const a=await pool.connect(),b=await pool.connect();
  for(const c of [a,b])await c.query("set statement_timeout='8s'");
  const aPid=(await a.query('select pg_backend_pid() as pid')).rows[0].pid,bPid=(await b.query('select pg_backend_pid() as pid')).rows[0].pid;
  assert.notEqual(aPid,bPid);
  return {pool,source,passengerId,fichaId:f.id,a,b,aPid,bPid};
 }catch(error){db.__test.setPool(null);await pool.close();throw error;}
}
function reviewerPool(pool,b,beforeCommit){return {query:pool.query.bind(pool),connect:async()=>({query:async(sql,args)=>{
 if(sql.trim().toUpperCase()==='COMMIT'&&beforeCommit)await beforeCommit();return b.query(sql,args);
},release(){}})};}
function review(fichaId,passengerId){return db.saveFichasTutorAdmin([{id:fichaId,estado_revision:'revisada',pasajero_id:passengerId,identidad_verificada:'TRUE'}],[],'admin');}
async function replay(a,source){try{await a.query('begin');const result=await apply(a,source,{lote:'tutor-review'});await a.query('commit');return {result};}catch(error){await a.query('rollback');return {error};}}
async function assertReviewed(pool,passengerId,fichaId){
 const f=(await pool.query('select estado_revision,vinculo_verificado_por,vinculo_verificado_at from fichas_tutor where id=$1',[fichaId])).rows[0];
 assert.equal(f.estado_revision,'revisada');assert.equal(f.vinculo_verificado_por,'admin');assert.ok(f.vinculo_verificado_at);
 assert.equal((await pool.query('select count(*)::int as n from pasajero_responsables where pasajero_id=$1 and ficha_tutor_id=$2',[passengerId,fichaId])).rows[0].n,1);
 assert.equal((await pool.query('select count(*)::int as n from portal_invitaciones')).rows[0].n,0);
 assert.equal((await pool.query('select count(*)::int as n from portal_sesiones')).rows[0].n,0);
}
test('PostgreSQL: replay primero conserva el pendiente y bloquea revisión normal hasta liberar ficha',{skip:!native,timeout:30000},async()=>{
 const {pool,source,passengerId,fichaId,a,b,aPid,bPid}=await setup();let pending;
 try{
  const before=await snapshot(pool);await a.query('begin');assert.equal((await apply(a,source,{lote:'tutor-review'})).reaplicado,true);
  db.__test.setPool(reviewerPool(pool,b));pending=review(fichaId,passengerId);
  await waitsFor(pool,bPid,aPid);assert.deepEqual(await snapshot(pool),before,'el replay no modifica el pendiente, los contactos ni los accesos');
  await a.query('commit');const result=await pending;assert.deepEqual(result.failed,[]);assert.equal(result.updated,1);
  await assertReviewed(pool,passengerId,fichaId);
 }finally{
  db.__test.setPool(null);await a.query('rollback');if(pending)await pending;await b.query('rollback');a.release();b.release();await pool.close();
 }
});
test('PostgreSQL: revisión primero completa vínculo legítimo; replay espera y rechaza sin revertirlo',{skip:!native,timeout:30000},async()=>{
 const {pool,source,passengerId,fichaId,a,b,aPid,bPid}=await setup(),barrier=latch();let reviewing,replaying;
 try{
  db.__test.setPool(reviewerPool(pool,b,async()=>{barrier.reach();await barrier.gate;}));
  reviewing=review(fichaId,passengerId);await Promise.race([barrier.reached,reviewing.then(()=>{throw new Error('La revisión terminó antes de alcanzar la barrera de commit.');})]);
  replaying=replay(a,source);await waitsFor(pool,aPid,bPid);barrier.release();
  const reviewed=await reviewing;assert.deepEqual(reviewed.failed,[]);assert.equal(reviewed.updated,1);
  const result=await replaying;assert.equal(result.error?.code,'EAA_HISTORICAL_TUTORS');assert.equal(result.error.statusCode,409);assert.equal(result.error.observaciones[0].celda,'replay');
  await assertReviewed(pool,passengerId,fichaId);
  const legitimate=await snapshot(pool);const retry=await replay(a,source);assert.equal(retry.error?.statusCode,409);assert.deepEqual(await snapshot(pool),legitimate,'los reintentos rechazados no revierten revisión, identidad ni contacto legítimos');
 }finally{
  barrier.release();db.__test.setPool(null);if(reviewing)await reviewing;if(replaying)await replaying;await a.query('rollback');await b.query('rollback');a.release();b.release();await pool.close();
 }
});
