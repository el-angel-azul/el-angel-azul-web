require('./helpers/sin-secretos');
process.env.NODE_ENV='test';process.env.DATABASE_URL='identidad-json-ficticia';
const test=require('node:test'),assert=require('node:assert/strict');
const db=require('../lib/db'),attention=require('../lib/attention'),portal=require('../lib/passenger-portal');
const numbers=require('./helpers/historical-identifiers'),tutors=require('./helpers/historical-tutors');
const make=()=>process.env.EAA_TEST_POSTGRES_LOCAL==='1'?require('./helpers/postgres-local').crearPostgresLocal():require('./helpers/pglite-pool').crearPoolLocal();
const types=['DNI','Pasaporte','LC','LE'];
async function fixture(documents=types.map(()=> '00990072')){
 const pool=await make();db.__test.setPool(pool);
 const base=await require('./helpers/local-import-fixture').seedLocalImportTarget(pool);
 const target=(await pool.query('select p.*,g.colegio_id from pasajeros p join grupos g on g.id=p.grupo_id where p.id=$1',[base.passengerId])).rows[0];
 const contract=(await pool.query('update contratos set inscripcion_abierta=true where id=$1 returning inscripcion_codigo',[target.contrato_id])).rows[0];
 const numeric={formato:2,procedencia:{fuente:'Listado ficticio de números',referencia:'Referencia privada de numeración'},entradas:[]};
 const requests={formato:2,procedencia:{fuente:'Solicitudes ficticias originales',referencia:'Referencia privada de tutores'},solicitudes:[]};
 const passengers=[],sheets=[];
 for(const [index,type]of types.entries()){
  const data=require('./helpers/ficha-ficticia')({colegioId:target.colegio_id,planPagoId:target.plan_pago_id,documento:documents[index]});
  data.pasajeroTipoDocumento=type;data.pasajeroNombre='Persona '+type;
  const pending=await db.insertFichaPublica(data,await db.contextoInscripcion({codigo:contract.inscripcion_codigo}));
  const detail=await attention.ficha(pending.id),approval=await attention.review(pending.id,{estado:'aprobada',version:detail.version,familiaConfirmo:true,planCondicionesVersion:detail.plan.version,planVersion:detail.plan.planVersion},'admin');
  passengers.push(approval.pasajeroId);sheets.push(pending.id);
  const identity={contratoCodigo:'70027',tipoDocumento:type,numeroDocumento:documents[index],grupoId:target.grupo_id,viajeId:target.viaje_id};
  numeric.entradas.push({...identity,numeroCliente:String(43000+index),registradoEn:'2025-03-04T13:14:15.123Z',operadorOriginal:'Operador ficticio original',individual:{numero:'70027-'+String(7+index).padStart(2,'0'),correlativo:String(7+index),fichaId:pending.id}});
  requests.solicitudes.push({clave:'solicitud-'+type,pasajero:{...identity,nombre:data.pasajeroNombre,apellido:data.pasajeroApellido},tutor:{nombre:'María',apellido:'Prueba',tipoDocumento:'Pasaporte',numeroDocumento:'AB009974',cuilCuit:'20123456786',celular:'3794123456',email:'familia@example.com',parentesco:'Madre',aceptaCondiciones:true},registradoEn:'2025-03-04T13:14:15.123Z',operadorOriginal:'Operador ficticio original'});
 }
 return {pool,numeric,requests,passengers,sheets};
}
async function run(pool,helper,source,lote){const c=await pool.connect();try{await c.query('begin');const result=await helper(c,source,{lote});await c.query('commit');return result;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
async function state(pool){return (await pool.query(`select jsonb_build_object('clientes',(select jsonb_agg(to_jsonb(c) order by persona_id) from clientes_estudiantiles c),'individuales',(select jsonb_agg(to_jsonb(c) order by pasajero_id) from contratos_individuales c),'series',(select jsonb_agg(to_jsonb(n) order by clave) from numeracion_estudiantil n),'tutores',(select jsonb_agg(to_jsonb(t) order by id) from fichas_tutor t),'vinculos',(select jsonb_agg(to_jsonb(v) order by pasajero_id,responsable_id) from pasajero_responsables v),'eventos',(select jsonb_agg(to_jsonb(e) order by id) from eventos_administrativos e)) as value`)).rows[0].value;}
async function finish(pool){db.__test.setPool(null);await pool.close();}
const safe=(code)=>error=>{assert.equal(error.code,code);assert.doesNotMatch(JSON.stringify(error),/00990072|AB00997|Referencia privada|Operador ficticio|SQL privado/);return true;};

test('V2 numera cuatro tipos con igual número sin fusionar personas, fichas ni series; replay y raw intactos',async()=>{
 const f=await fixture();try{
  const original=structuredClone(f.numeric),before=await state(f.pool);
  const result=await run(f.pool,numbers.applyHistoricalIdentifiers,f.numeric,'numeracion-v2');assert.equal(result.clientes_creados,4);assert.equal(result.individuales_creados,4);
  const rows=(await f.pool.query('select pe.tipo_documento,pe.numero_documento,ce.numero::text,ci.ficha_id from clientes_estudiantiles ce join personas pe on pe.id=ce.persona_id join pasajeros p on p.persona_id=pe.id join contratos_individuales ci on ci.pasajero_id=p.id order by ce.numero')).rows;
  assert.deepEqual(rows.map(r=>r.tipo_documento),types);assert.ok(rows.every(r=>r.numero_documento==='00990072'));assert.deepEqual(rows.map(r=>r.ficha_id),f.sheets);
  const after=await state(f.pool);assert.deepEqual(after.series,before.series);assert.equal((await run(f.pool,numbers.applyHistoricalIdentifiers,f.numeric,'numeracion-v2')).reaplicado,true);assert.deepEqual(await state(f.pool),after);assert.deepEqual(f.numeric,original);
  const legacy={...f.numeric,formato:1,entradas:[{...f.numeric.entradas[0],dni:'00990072'}]};delete legacy.entradas[0].tipoDocumento;delete legacy.entradas[0].numeroDocumento;
  await assert.rejects(run(f.pool,numbers.applyHistoricalIdentifiers,legacy,'numeracion-v2'),safe('EAA_HISTORICAL_IDENTIFIERS'));assert.deepEqual(await state(f.pool),after);
 }finally{await finish(f.pool);}
});

test('V2 admite Pasaporte alfanumérico y LC/LE cortos; ficha de otro tipo provoca rollback tardío',async()=>{
 const f=await fixture(['00990072','AB009972','009972','009973']);try{
  const partial=structuredClone(f.numeric);partial.entradas=partial.entradas.slice(0,2);partial.entradas[1].individual.fichaId=f.sheets[2];const before=await state(f.pool),raw=structuredClone(partial);
  await assert.rejects(run(f.pool,numbers.applyHistoricalIdentifiers,partial,'ficha-ajena-v2'),safe('EAA_HISTORICAL_IDENTIFIERS'));assert.deepEqual(await state(f.pool),before);assert.deepEqual(partial,raw);
  assert.equal((await run(f.pool,numbers.applyHistoricalIdentifiers,f.numeric,'numeros-cortos-v2')).clientes_creados,4);
  assert.equal((await run(f.pool,numbers.applyHistoricalIdentifiers,f.numeric,'numeros-cortos-v2')).reaplicado,true);
 }finally{await finish(f.pool);}
});

test('JSON V2 exige tipo/número canónicos y prohíbe mezcla V1 sin alterar fuente ni dar datos privados',async()=>{
 const f=await fixture();try{
  for(const [helper,source,collection,key,code]of [[numbers.validateHistoricalIdentifiers,f.numeric,'entradas',null,'EAA_HISTORICAL_IDENTIFIERS'],[tutors.validateHistoricalTutors,f.requests,'solicitudes','pasajero','EAA_HISTORICAL_TUTORS']]){
   for(const edit of [p=>p.dni='00990072',p=>delete p.tipoDocumento,p=>p.tipoDocumento='PASAPORTE',p=>p.numeroDocumento=990072,p=>p.numeroDocumento='00.990.072']){
    const bad=structuredClone(source);edit(key?bad[collection][1][key]:bad[collection][1]);const raw=structuredClone(bad);
    assert.throws(()=>helper(bad),safe(code));assert.deepEqual(bad,raw);
   }
   const old=structuredClone(source);old.formato=1;assert.throws(()=>helper(old),safe(code));
  }
 }finally{await finish(f.pool);}
});

test('V2 tutores guarda cuatro identidades PAX iguales en número sin vínculos nuevos y coteja snapshot tipado',async()=>{
 const f=await fixture();try{
  const before=await state(f.pool),raw=structuredClone(f.requests),result=await run(f.pool,tutors.applyHistoricalTutors,f.requests,'tutores-v2');
  assert.equal(result.pendientes,4);assert.equal(result.vinculos_creados,0);assert.equal(result.accesos_creados,0);
  const rows=(await f.pool.query('select pasajero_tipo_documento,pasajero_numero_documento,pasajero_id from fichas_tutor order by pasajero_tipo_documento')).rows;
  assert.deepEqual(new Set(rows.map(r=>r.pasajero_tipo_documento)),new Set(types));assert.ok(rows.every(r=>r.pasajero_numero_documento==='00990072'));
  assert.deepEqual(new Set(rows.map(r=>r.pasajero_id)),new Set(f.passengers));const after=await state(f.pool);assert.deepEqual(after.vinculos,before.vinculos);
  assert.equal((await run(f.pool,tutors.applyHistoricalTutors,f.requests,'tutores-v2')).reaplicado,true);assert.deepEqual(await state(f.pool),after);assert.deepEqual(f.requests,raw);
  const id=(await f.pool.query("select id from fichas_tutor where pasajero_tipo_documento='LC'")).rows[0].id;
  await f.pool.query("update fichas_tutor set pasajero_tipo_documento='LE' where id=$1",[id]);const tampered=await state(f.pool);
  await assert.rejects(run(f.pool,tutors.applyHistoricalTutors,f.requests,'tutores-v2'),safe('EAA_HISTORICAL_TUTORS'));assert.deepEqual(await state(f.pool),tampered);
 }finally{await finish(f.pool);}
});

test('fallo de segunda solicitud V2 revierte lote y conserva transacción caller con diagnóstico fila original',async()=>{
 const f=await fixture();try{
  const source=structuredClone(f.requests);source.solicitudes=source.solicitudes.slice(0,2);const raw=structuredClone(source),before=await state(f.pool),client=await f.pool.connect();let inserted=false;
  try{await client.query('begin');await client.query("insert into config(clave,valor) values('marca_tutor_v2','conservar')");const wrapped={query:async(sql,args)=>{if(sql.includes('insert into fichas_tutor')&&args[14]==='Pasaporte')throw new Error('SQL privado ficticio');const result=await client.query(sql,args);if(sql.includes('insert into fichas_tutor'))inserted=true;return result;}};
   await assert.rejects(tutors.applyHistoricalTutors(wrapped,source,{lote:'fallo-v2'}),e=>{safe('EAA_HISTORICAL_TUTORS')(e);assert.equal(e.observaciones[0].fila,2);return true;});assert.equal(inserted,true);assert.deepEqual(await state(client),before);assert.equal((await client.query("select valor from config where clave='marca_tutor_v2'")).rows[0].valor,'conservar');await client.query('commit');
  }finally{client.release();}assert.deepEqual(source,raw);
 }finally{await finish(f.pool);}
});

test('tutor de pasajero Pasaporte completa revisión humana e invitación normal; replay no revoca acceso',async()=>{
 const f=await fixture(['00990072','AB009972','009972','009973']);try{
  const source=structuredClone(f.requests);source.solicitudes=[source.solicitudes[1]];const passenger=f.passengers[1];
  const before=(await portal.targets(passenger)).destinatarios.length;await run(f.pool,tutors.applyHistoricalTutors,source,'portal-tutor-v2');assert.equal((await portal.targets(passenger)).destinatarios.length,before);
  const row=(await f.pool.query('select id from fichas_tutor')).rows[0];assert.equal((await db.saveFichasTutorAdmin([{id:row.id,estado_revision:'revisada',pasajero_id:passenger}],[],'admin')).failed.length,1);
  assert.equal((await db.saveFichasTutorAdmin([{id:row.id,estado_revision:'revisada',pasajero_id:passenger,identidad_verificada:'TRUE'}],[],'admin')).updated,1);
  const guardian=(await portal.targets(passenger)).destinatarios.find(t=>t.tipo==='responsable'&&t.numero_documento==='AB009974')||
   (await f.pool.query("select r.id from responsables r join pasajero_responsables pr on pr.responsable_id=r.id where pr.pasajero_id=$1 and r.tipo_documento='Pasaporte' and r.numero_documento='AB009974'",[passenger])).rows[0];assert.ok(guardian);
  const invite=await portal.invite(passenger,{tipo:'responsable',destinatarioId:guardian.id,canalVerificado:true},'admin');
  const token=new URLSearchParams(invite.enlace.split('?')[1]).get('acceso'),session=await portal.consume(token),identity=await portal.session(session);await portal.owns(identity,passenger);
  const reviewed=await state(f.pool);await assert.rejects(run(f.pool,tutors.applyHistoricalTutors,source,'portal-tutor-v2'),safe('EAA_HISTORICAL_TUTORS'));assert.deepEqual(await state(f.pool),reviewed);await portal.owns(await portal.session(session),passenger);
 }finally{await finish(f.pool);}
});

test('V2 conserva dos tutores de distinto tipo e igual número sin fusionar solicitudes',async()=>{
 const f=await fixture();try{
  const source=structuredClone(f.requests),first=source.solicitudes[0];
  first.tutor.tipoDocumento='DNI';first.tutor.numeroDocumento='12345678';
  source.solicitudes=[first,{...structuredClone(first),clave:'otro-tipo-tutor',tutor:{...first.tutor,tipoDocumento:'Pasaporte'}}];
  const raw=structuredClone(source),before=await state(f.pool);
  assert.equal((await run(f.pool,tutors.applyHistoricalTutors,source,'tutor-tipo-doble')).pendientes,2);
  const rows=(await f.pool.query('select tipo_documento,numero_documento,pasajero_id from fichas_tutor order by tipo_documento')).rows;
  assert.deepEqual(rows.map(r=>r.tipo_documento),['DNI','Pasaporte']);assert.ok(rows.every(r=>r.numero_documento==='12345678'&&r.pasajero_id===f.passengers[0]));
  assert.deepEqual((await state(f.pool)).vinculos,before.vinculos);assert.deepEqual(source,raw);
  assert.equal((await run(f.pool,tutors.applyHistoricalTutors,source,'tutor-tipo-doble')).reaplicado,true);
 }finally{await finish(f.pool);}
});
