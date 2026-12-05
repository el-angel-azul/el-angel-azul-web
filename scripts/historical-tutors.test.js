require('./helpers/sin-secretos');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-ficticio'});
const test=require('node:test'),assert=require('node:assert/strict'),{createHash,randomUUID}=require('node:crypto');
const {validateHistoricalTutors,applyHistoricalTutors:apply}=require('./helpers/historical-tutors');
const {seedHistoricalTutorTarget:seed}=require('./helpers/historical-tutors-fixture');
const db=require('../lib/db'),portal=require('../lib/passenger-portal');
const native=process.env.EAA_TEST_POSTGRES_LOCAL==='1';
const make=()=>native?require('./helpers/postgres-local').crearPostgresLocal():require('./helpers/pglite-pool').crearPoolLocal();
const clone=value=>structuredClone(value),ACTOR='importacion_tutores_historicos_local';
async function run(pool,source,lote='solicitud-ficticia') {
  const c=await pool.connect();try{await c.query('begin');const result=await apply(c,source,{lote});await c.query('commit');return result;}
  catch(error){await c.query('rollback');throw error;}finally{c.release();}
}
async function state(pool) {return (await pool.query(`select jsonb_build_object(
 'fichas',(select coalesce(jsonb_agg(to_jsonb(f) order by f.id),'[]') from fichas_tutor f),
 'responsables',(select coalesce(jsonb_agg(to_jsonb(r) order by r.id),'[]') from responsables r),
 'vinculos',(select coalesce(jsonb_agg(to_jsonb(r) order by r.pasajero_id,r.responsable_id),'[]') from pasajero_responsables r),
 'identidades',(select count(*) from portal_identidades),'invitaciones',(select count(*) from portal_invitaciones),
 'sesiones',(select count(*) from portal_sesiones),
 'eventos',(select coalesce(jsonb_agg(to_jsonb(e) order by e.id),'[]') from eventos_administrativos e)) as datos`)).rows[0].datos;}
const safe=error=>{assert.equal(error.observaciones[0].hoja,'TUTORES');assert.equal(error.code,'EAA_HISTORICAL_TUTORS');assert.equal(error.statusCode,409);
  assert.doesNotMatch(JSON.stringify(error),/00990070|12345678|familia@|María|Referencia privada|SQL privado/);return true;};

test('validador normal exige datos explícitos y rechaza normalizaciones sin modificar la fuente',async()=>{
 const pool=await make();try{
  const {source}=await seed(pool),input=JSON.stringify(source);assert.deepEqual(validateHistoricalTutors(source),{solicitudes:1});
  for(const edit of [s=>s.solicitudes[0].tutor.aceptaCondiciones=false,s=>delete s.solicitudes[0].tutor.aceptaCondiciones,
   s=>s.solicitudes[0].tutor.numeroDocumento='12.345.678',s=>s.solicitudes[0].tutor.celular='(3794) 12-3456',
   s=>s.solicitudes[0].tutor.nombre=' María ',s=>s.solicitudes[0].pasajero.dni=9900070,
   s=>s.solicitudes[0].tutor.email='Correo privado inválido',s=>s.solicitudes[0].registradoEn='2025-02-30T13:14:15.123Z',
   s=>s.solicitudes[0].operadorOriginal='',s=>s.solicitudes[0]['SQL privado 12345678']=true,
   s=>s.solicitudes.push(clone(s.solicitudes[0])),s=>s.solicitudes[0].pasajero.grupoId=[]]) {
    const bad=clone(source);edit(bad);assert.throws(()=>validateHistoricalTutors(bad),safe);
  }
  const longEmail=clone(source);longEmail.solicitudes[0].tutor.email='a'.repeat(220)+'@example.com';
  assert.deepEqual(validateHistoricalTutors(longEmail),{solicitudes:1},'mantiene el límite de 254 caracteres del validador normal');
  assert.equal(JSON.stringify(source),input);
 }finally{await pool.close();}
});

test('importa solicitud pendiente con fechas y procedencia completas, sin vínculo ni identidad ni portal',async()=>{
 const pool=await make();try{
  const {source,passengerId}=await seed(pool);db.__test.setPool(pool);const before=await state(pool),raw=JSON.stringify(source);
  assert.deepEqual(await run(pool,source),{solicitudes_creadas:1,pendientes:1,identidades_verificadas:0,vinculos_creados:0,accesos_creados:0,reaplicado:false});
  const {rows:[f]}=await pool.query('select *,created_at::text as fecha from fichas_tutor');
  assert.equal(f.pasajero_id,passengerId);assert.equal(f.estado_revision,'pendiente');
  assert.equal(new Date(f.fecha).toISOString(),source.solicitudes[0].registradoEn);assert.equal(f.vinculo_verificado_por,null);assert.equal(f.vinculo_verificado_at,null);
  const after=await state(pool);for(const key of ['responsables','vinculos','identidades','invitaciones','sesiones'])assert.deepEqual(after[key],before[key]);
  assert.equal((await portal.targets(passengerId)).destinatarios.filter(t=>t.tipo==='responsable').length,0);
  await assert.rejects(portal.invite(passengerId,{tipo:'responsable',destinatarioId:randomUUID(),canalVerificado:true},'admin'),{statusCode:403});
  const {rows:[event]}=await pool.query('select detalle from eventos_administrativos where entidad=$1',[ACTOR]);
  assert.deepEqual(event.detalle.fuente,source);assert.equal(event.detalle.huella,createHash('sha256').update(raw).digest('hex'));
  const stable=await state(pool);assert.equal((await run(pool,source)).reaplicado,true);assert.deepEqual(await state(pool),stable);
  assert.equal(JSON.stringify(source),raw);
 }finally{await pool.close();}
});

test('replay detecta cambios de ficha, metadatos, source y snapshot sin reparar ni recrear',async()=>{
 const pool=await make();try{
  const {source}=await seed(pool);await run(pool,source);
  const {rows:[f]}=await pool.query('select * from fichas_tutor'),original=await state(pool);
  const edits=[
    async c=>c.query("update fichas_tutor set email='otro@example.invalid' where id=$1",[f.id]),
    async c=>c.query("update fichas_tutor set created_at=created_at+interval '0.000001 second' where id=$1",[f.id]),
    async c=>c.query("update fichas_tutor set vinculo_verificado_por='operador_ajeno' where id=$1",[f.id]),
    async c=>c.query("update eventos_administrativos set detalle=jsonb_set(detalle,'{fuente,solicitudes,0,operadorOriginal}','\"operador_ajeno\"'::jsonb) where entidad=$1",[ACTOR]),
    async c=>{
      await c.query("update fichas_tutor set email='otro@example.invalid' where id=$1",[f.id]);
      await c.query(`update eventos_administrativos set detalle=jsonb_set(jsonb_set(detalle,'{snapshot,0,ficha}',
        (select to_jsonb(f) from fichas_tutor f where f.id=$2)),'{snapshot,0,actualizada_micros}',
        (select to_jsonb(round(extract(epoch from updated_at)*1000000)::text) from fichas_tutor where id=$2)) where entidad=$1`,[ACTOR,f.id]);
    },
    async c=>c.query('delete from fichas_tutor where id=$1',[f.id])
  ];
  for(const edit of edits) {
    const c=await pool.connect();try{
      await c.query('begin');await edit(c);
      await assert.rejects(apply(c,source,{lote:'solicitud-ficticia'}),error=>{safe(error);assert.equal(error.observaciones[0].celda,'replay');assert.equal(Object.hasOwn(error.observaciones[0],'fila'),false);return true;});
      await c.query('rollback');
    }finally{c.release();}
    assert.deepEqual(await state(pool),original);assert.equal((await run(pool,source)).reaplicado,true);
  }
  const other=clone(source);other.procedencia.referencia='Otro origen privado';await assert.rejects(run(pool,other),safe);
  assert.deepEqual(await state(pool),original);
 }finally{await pool.close();}
});

test('rechaza referencias y duplicados; fallo de segunda solicitud revierte el lote y conserva trabajo caller',async()=>{
 const pool=await make();try{
  const {source}=await seed(pool);
  const bad=clone(source);bad.solicitudes[0].pasajero.grupoId=randomUUID();const before=await state(pool);
  await assert.rejects(run(pool,bad),safe);assert.deepEqual(await state(pool),before);
  const two=clone(source);two.solicitudes.push({...clone(two.solicitudes[0]),clave:'solicitud-ficticia-dos',tutor:{...two.solicitudes[0].tutor,
    nombre:'Tutor',apellido:'Otro',numeroDocumento:'22345678',cuilCuit:'20223456783',email:'otro@example.invalid'}});
  await pool.query("create function fallo_tutor_ficticio() returns trigger language plpgsql as $$ begin if new.numero_documento='22345678' then raise exception 'SQL privado 12345678' using errcode='23514'; end if; return new; end $$");
  await pool.query('create trigger fallo_tutor_ficticio before insert on fichas_tutor for each row execute function fallo_tutor_ficticio()');
  const c=await pool.connect();let firstWritten=false;
  try{
    await c.query('begin');await c.query("insert into config(clave,valor) values('caller_tutor_ficticio','conservar')");
    const wrapped={query:async(sql,args)=>{const result=await c.query(sql,args);if(sql.startsWith('insert into fichas_tutor'))firstWritten=true;return result;}};
    await assert.rejects(apply(wrapped,two,{lote:'rollback-tutor'}),error=>{safe(error);assert.equal(error.observaciones[0].fila,2);return true;});
    assert.equal(firstWritten,true);assert.equal((await c.query("select valor from config where clave='caller_tutor_ficticio'")).rows[0].valor,'conservar');await c.query('commit');
  }finally{c.release();}
  await pool.query('drop trigger fallo_tutor_ficticio on fichas_tutor');await pool.query('drop function fallo_tutor_ficticio()');assert.deepEqual(await state(pool),before);
  await run(pool,source);const saved=await state(pool);
  await assert.rejects(run(pool,source,'otro-lote-conflictivo'),safe);assert.deepEqual(await state(pool),saved);
 }finally{await pool.close();}
});

test('revisión explícita normal crea el vínculo y recién entonces permite invitación y portal',async()=>{
 const pool=await make();try{
  const {source,passengerId}=await seed(pool);db.__test.setPool(pool);await run(pool,source);
  const {rows:[f]}=await pool.query('select id from fichas_tutor');
  const failed=await db.saveFichasTutorAdmin([{id:f.id,estado_revision:'revisada',pasajero_id:passengerId}],[],'admin');assert.equal(failed.failed.length,1);
  assert.equal((await portal.targets(passengerId)).destinatarios.filter(t=>t.tipo==='responsable').length,0);
  const reviewed=await db.saveFichasTutorAdmin([{id:f.id,estado_revision:'revisada',pasajero_id:passengerId,identidad_verificada:'TRUE'}],[],'admin');assert.equal(reviewed.failed.length,0);
  const {rows:[verified]}=await pool.query('select created_at,vinculo_verificado_por,vinculo_verificado_at from fichas_tutor where id=$1',[f.id]);
  assert.equal(new Date(verified.created_at).toISOString(),source.solicitudes[0].registradoEn);
  assert.equal(verified.vinculo_verificado_por,'admin');assert.ok(verified.vinculo_verificado_at);
  const guardian=(await portal.targets(passengerId)).destinatarios.find(t=>t.tipo==='responsable');assert.ok(guardian);
  const invited=await portal.invite(passengerId,{tipo:'responsable',destinatarioId:guardian.id,canalVerificado:true},'admin');
  const token=new URLSearchParams(invited.enlace.split('?')[1]).get('acceso'),session=await portal.consume(token),identity=await portal.session(session);
  await portal.owns(identity,passengerId);assert.equal((await portal.me(identity)).pasajeros[0].id,passengerId);
  const legitimate=await state(pool);await assert.rejects(run(pool,source),safe);assert.deepEqual(await state(pool),legitimate,'replay no puede revertir la revisión humana ni revocar el acceso legítimo');
 }finally{await pool.close();}
});

test('dos ensayos concurrentes del mismo lote dejan una sola solicitud pendiente',async()=>{
 const pool=await make();try{
  const {source}=await seed(pool),raw=JSON.stringify(source);
  const results=await Promise.all([run(pool,source,'tutor-concurrente'),run(pool,source,'tutor-concurrente')]);
  assert.deepEqual(results.map(result=>result.reaplicado).sort(),[false,true]);
  const result=await state(pool);assert.equal(result.fichas.length,1);assert.equal(result.eventos.length,1);
  assert.deepEqual(result.responsables,[]);assert.deepEqual(result.vinculos,[]);assert.equal(JSON.stringify(source),raw);
 }finally{await pool.close();}
});

test('PostgreSQL: lote y solicitud compartidos serializan conexiones independientes',{skip:!native,timeout:30000},async()=>{
 const pool=await make();let a,b,pending;
 try{
  const {source}=await seed(pool);a=await pool.connect();b=await pool.connect();
  const aPid=(await a.query('select pg_backend_pid() as pid')).rows[0].pid,bPid=(await b.query('select pg_backend_pid() as pid')).rows[0].pid;assert.notEqual(aPid,bPid);
  for(const sameBatch of [true,false]) {
   await a.query('begin');await b.query('begin');await apply(a,source,{lote:'tutor-bloqueado'});
   pending=apply(b,source,{lote:sameBatch?'tutor-bloqueado':'otra-solicitud-mismo-tutor'}).then(value=>({value}),error=>({error}));
   const deadline=Date.now()+5000;let blocked=false;
   do {
    const {rows:[row]}=await pool.query('select wait_event_type,pg_blocking_pids(pid) as blockers from pg_stat_activity where pid=$1',[bPid]);
    if(row?.wait_event_type==='Lock'&&row.blockers.includes(aPid)){blocked=true;break;}
    await new Promise(resolve=>setTimeout(resolve,10));
   }while(Date.now()<deadline);assert.equal(blocked,true);await a.query('commit');
   const result=await pending;
   if(sameBatch){assert.ifError(result.error);assert.equal(result.value.reaplicado,true);await b.query('commit');}
   else{assert.ok(safe(result.error));await b.query('rollback');}
  }
  const result=await state(pool);assert.equal(result.fichas.length,1);assert.equal(result.eventos.length,1);assert.deepEqual(result.vinculos,[]);
 }finally{
  if(a)await a.query('rollback').catch(()=>{});if(pending)await pending;if(b)await b.query('rollback').catch(()=>{});
  a?.release();b?.release();await pool.close();
 }
});
