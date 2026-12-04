require('./helpers/sin-secretos');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria'});
const test=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {validateHistoricalIdentifiers,applyHistoricalIdentifiers:apply}=require('./helpers/historical-identifiers');
const {seedHistoricalIdentifiersTarget:seed}=require('./helpers/identifiers-local-fixture');
const native=process.env.EAA_TEST_POSTGRES_LOCAL==='1';
const createPool=()=>native?require('./helpers/postgres-local').crearPostgresLocal():require('./helpers/pglite-pool').crearPoolLocal();
const clone=value=>structuredClone(value);
const ACTOR='importacion_numeracion_historica_local';
async function run(pool,source,lote='numeracion-ficticia') {
  const client=await pool.connect();
  try {await client.query('begin');const result=await apply(client,source,{lote});await client.query('commit');return result;}
  catch(error){await client.query('rollback');throw error;}finally{client.release();}
}
async function state(pool) {
  return (await pool.query(`select jsonb_build_object(
    'clientes',(select coalesce(jsonb_agg(to_jsonb(c) order by persona_id),'[]') from clientes_estudiantiles c),
    'individuales',(select coalesce(jsonb_agg(to_jsonb(i) order by pasajero_id),'[]') from contratos_individuales i),
    'series',(select coalesce(jsonb_agg(to_jsonb(n) order by clave),'[]') from numeracion_estudiantil n),
    'eventos',(select coalesce(jsonb_agg(to_jsonb(e) order by id),'[]') from eventos_administrativos e)) as datos`)).rows[0].datos;
}
async function series(pool,source,next='50000',suffix='50') {
  const {rows:[p]}=await pool.query('select contrato_id from pasajeros p join personas pe on pe.id=p.persona_id where pe.numero_documento=$1',[source.entradas[0].dni]);
  await pool.query("insert into numeracion_estudiantil(clave,siguiente) values('cliente',$1),($2,$3)",[next,'contrato:'+p.contrato_id,suffix]);
}

test('source estricto no coerciona identidades, correlativos, fechas ni procedencia',async()=>{
  const pool=await createPool();
  try {
    const {source}=await seed(pool);const original=JSON.stringify(source);
    assert.deepEqual(validateHistoricalIdentifiers(source),{entradas:1,individuales:1});
    const mutations=[s=>s.formato='1',s=>s.extra=true,s=>s.procedencia.fuente='',s=>s.entradas=[],
      s=>s.entradas[0].dni=9900072,s=>s.entradas[0].numeroCliente='043000',s=>s.entradas[0].numeroCliente='9223372036854775808',
      s=>s.entradas[0].numeroCliente=43000,s=>s.entradas[0].individual.correlativo='0',s=>s.entradas[0].individual.correlativo=7,
      s=>s.entradas[0].individual.fichaId=[],s=>s.entradas[0].grupoId=[],s=>s.entradas[0].registradoEn='2025-02-30T13:14:15.123Z',
      s=>s.entradas[0].registradoEn='2025-03-04',s=>delete s.entradas[0].operadorOriginal,s=>s.entradas.push(clone(s.entradas[0])),
      s=>s.entradas[0].individual=null];
    for(const mutate of mutations){const bad=clone(source);mutate(bad);assert.throws(()=>validateHistoricalIdentifiers(bad),{code:'EAA_HISTORICAL_IDENTIFIERS'});}
    assert.equal(JSON.stringify(source),original);
  }finally{await pool.close();}
});

test('importa números explícitos con autor/fecha, no consume series y replay coteja copia',async()=>{
  const pool=await createPool();
  try {
    const {source,passengerId,personId,fichaId}=await seed(pool);await series(pool,source);
    const original=JSON.stringify(source),before=(await state(pool)).series;
    assert.deepEqual(await run(pool,source),{clientes_creados:1,clientes_existentes:0,individuales_creados:1,individuales_existentes:0,series_ausentes:0,reaplicado:false});
    const {rows:[i]}=await pool.query(`select pasajero_id,ficha_id,numero,correlativo::text,creado_por,
      to_char(creado_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as fecha from contratos_individuales`);
    assert.deepEqual(i,{pasajero_id:passengerId,ficha_id:fichaId,numero:'70027-07',correlativo:'7',creado_por:source.entradas[0].operadorOriginal,fecha:source.entradas[0].registradoEn});
    assert.deepEqual((await pool.query('select persona_id,numero::text from clientes_estudiantiles')).rows,[{persona_id:personId,numero:'43000'}]);
    assert.deepEqual((await state(pool)).series,before);assert.equal(JSON.stringify(source),original);
    const snapshot=await state(pool);
    assert.equal((await run(pool,source)).reaplicado,true);assert.deepEqual(await state(pool),snapshot);
    const {rows:[event]}=await pool.query('select detalle from eventos_administrativos where entidad=$1',[ACTOR]);
    assert.deepEqual(event.detalle.fuente,source);
    assert.equal(event.detalle.huella,createHash('sha256').update(JSON.stringify(source)).digest('hex'));
    const reused=await run(pool,source,'otro-lote-misma-identidad');
    assert.deepEqual(reused,{clientes_creados:0,clientes_existentes:1,individuales_creados:0,individuales_existentes:1,series_ausentes:0,reaplicado:false});
    const changed=clone(source);changed.procedencia.referencia='Otra referencia privada';
    await assert.rejects(run(pool,changed),{code:'EAA_HISTORICAL_IDENTIFIERS'});
    await pool.query('update numeracion_estudiantil set siguiente=siguiente+1');
    assert.equal((await run(pool,source)).reaplicado,true,'un avance legítimo posterior no se revierte ni impide replay');
    for(const [sql,args,restore] of [
      ["update contratos_individuales set creado_por='alterado'",[],['update contratos_individuales set creado_por=$1',[source.entradas[0].operadorOriginal]]],
      ["update contratos_individuales set creado_at=creado_at+interval '0.000001 second'",[],['update contratos_individuales set creado_at=$1',[source.entradas[0].registradoEn]]],
      ["update contratos_individuales set correlativo=8",[],['update contratos_individuales set correlativo=7',[]]]
    ]) {
      await pool.query(sql,args);const tampered=await state(pool);
      await assert.rejects(run(pool,source),{code:'EAA_HISTORICAL_IDENTIFIERS'});assert.deepEqual(await state(pool),tampered);
      await pool.query(...restore);assert.equal((await run(pool,source)).reaplicado,true);
    }
    await pool.query("update personas set nombre='Nombre corregido ficticio',apellido='Apellido corregido ficticio' where id=$1",[personId]);
    assert.equal((await run(pool,source)).reaplicado,true,'la corrección personal legítima no altera la identidad numérica');
    const metadataDifferent=clone(source);Object.assign(metadataDifferent.entradas[0],{operadorOriginal:'otro_operador_documental',registradoEn:'2024-01-01T01:02:03.456Z'});
    await pool.query("update personas set nombre='Lucía',apellido='González de Prueba' where id=$1",[personId]);
    const actualMetadata=(await pool.query('select creado_por,creado_at::text from contratos_individuales')).rows;
    assert.equal((await run(pool,metadataDifferent,'registro-existente-procedencia-distinta')).individuales_existentes,1);
    assert.deepEqual((await pool.query('select creado_por,creado_at::text from contratos_individuales')).rows,actualMetadata);
    assert.equal((await run(pool,metadataDifferent,'registro-existente-procedencia-distinta')).reaplicado,true);
    await pool.query('delete from contratos_individuales');const missing=await state(pool);
    await assert.rejects(run(pool,source),{code:'EAA_HISTORICAL_IDENTIFIERS'});assert.deepEqual(await state(pool),missing);
  }finally{await pool.close();}
});

test('cliente solo permite pasajero existente sin ficha y conserva series ausentes',async()=>{
  const pool=await createPool();
  try {
    const {source}=await seed(pool);const e=source.entradas[0];delete e.individual;
    const {rows:[other]}=await pool.query(`select pe.numero_documento,p.grupo_id,p.viaje_id from pasajeros p
      join personas pe on pe.id=p.persona_id where pe.numero_documento='00990070'`);
    Object.assign(e,{dni:other.numero_documento,grupoId:other.grupo_id,viajeId:other.viaje_id,numeroCliente:'9007199254740993'});
    assert.deepEqual(await run(pool,source),{clientes_creados:1,clientes_existentes:0,individuales_creados:0,individuales_existentes:0,series_ausentes:1,reaplicado:false});
    assert.equal((await pool.query('select numero::text from clientes_estudiantiles')).rows[0].numero,'9007199254740993');
    assert.deepEqual((await state(pool)).series,[]);assert.equal((await run(pool,source)).reaplicado,true);
    const changed=clone(source);changed.entradas[0].dni='00999999';
    await assert.rejects(run(pool,changed,'sin-pasajero'),{code:'EAA_HISTORICAL_IDENTIFIERS'});
  }finally{await pool.close();}
});

test('conflictos de serie/ficha/propiedad y error tardío revierten el lote sin romper transacción caller',async()=>{
  const pool=await createPool();
  try {
    const {source,passengerId,personId,fichaId}=await seed(pool);await series(pool,source);
    for(const mutate of [s=>s.entradas[0].numeroCliente='50000',s=>s.entradas[0].individual.correlativo='50',
      s=>s.entradas[0].individual.fichaId='00000000-0000-0000-0000-000000000001']) {
      const bad=clone(source);mutate(bad);const before=await state(pool);
      await assert.rejects(run(pool,bad),{code:'EAA_HISTORICAL_IDENTIFIERS'});assert.deepEqual(await state(pool),before);
    }
    await pool.query("update fichas_adhesion set estado_revision='pendiente' where id=$1",[fichaId]);
    await assert.rejects(run(pool,source),{code:'EAA_HISTORICAL_IDENTIFIERS'});
    await pool.query("update fichas_adhesion set estado_revision='aprobada' where id=$1",[fichaId]);
    await pool.query("update fichas_adhesion set pasajero_nombre='Nombre ajeno ficticio' where id=$1",[fichaId]);
    await assert.rejects(run(pool,source),{code:'EAA_HISTORICAL_IDENTIFIERS'});
    await pool.query("update fichas_adhesion set pasajero_nombre='Lucía' where id=$1",[fichaId]);
    const {rows:[other]}=await pool.query('select persona_id from pasajeros where id<>$1 limit 1',[passengerId]);
    await pool.query('insert into clientes_estudiantiles(persona_id,numero) values($1,43000)',[other.persona_id]);
    const beforeConflict=await state(pool);await assert.rejects(run(pool,source),{code:'EAA_HISTORICAL_IDENTIFIERS'});assert.deepEqual(await state(pool),beforeConflict);
    await pool.query('delete from clientes_estudiantiles');
    await pool.query('insert into clientes_estudiantiles(persona_id,numero) values($1,43001)',[personId]);
    await assert.rejects(run(pool,source),{code:'EAA_HISTORICAL_IDENTIFIERS'});await pool.query('delete from clientes_estudiantiles');
    const before=await state(pool),bad=clone(source);bad.entradas.push({...clone(bad.entradas[0]),dni:'00999998',numeroCliente:'43001'});delete bad.entradas[1].individual;
    const client=await pool.connect();
    try {
      await client.query('begin');await client.query("insert into config(clave,valor) values('prueba_numeracion_caller','conservar')");
      await assert.rejects(apply(client,bad,{lote:'rollback-tardio'}),{code:'EAA_HISTORICAL_IDENTIFIERS'});
      assert.equal((await client.query("select valor from config where clave='prueba_numeracion_caller'")).rows[0].valor,'conservar');
      await client.query('commit');
    }finally{client.release();}
    assert.deepEqual(await state(pool),before);
    const outer=await pool.connect();try{await outer.query('begin');await apply(outer,source,{lote:'rollback-externo'});await outer.query('rollback');}finally{outer.release();}
    assert.deepEqual(await state(pool),before);
    assert.equal((await run(pool,source,'rollback-tardio')).reaplicado,false);
  }finally{await pool.close();}
});

test('dos pedidos concurrentes sobre copia local conservan un único lote y todos los contadores',async()=>{
  const pool=await createPool();
  try {
    const {source}=await seed(pool);await series(pool,source);const before=(await state(pool)).series;
    const results=await Promise.all([run(pool,source,'doble-pedido'),run(pool,source,'doble-pedido')]);
    assert.deepEqual(results.map(result=>result.reaplicado).sort(),[false,true]);
    assert.equal((await pool.query('select count(*)::int as n from clientes_estudiantiles')).rows[0].n,1);
    assert.equal((await pool.query('select count(*)::int as n from contratos_individuales')).rows[0].n,1);
    assert.deepEqual((await state(pool)).series,before);
  }finally{await pool.close();}
});

async function waitBlocked(pool,waiting,blocking) {
  const deadline=Date.now()+5000;
  do {
    const {rows:[row]}=await pool.query('select wait_event_type,pg_blocking_pids(pid) as blockers from pg_stat_activity where pid=$1',[waiting]);
    if(row?.wait_event_type==='Lock'&&row.blockers.includes(blocking))return;
    await new Promise(resolve=>setTimeout(resolve,10));
  }while(Date.now()<deadline);assert.fail('La conexión no alcanzó el bloqueo esperado.');
}
test('PostgreSQL: mismo lote y número concurrente esperan sin duplicar ni avanzar series',{skip:!native,timeout:60000},async()=>{
  const pool=await createPool();
  try {
    const {source}=await seed(pool);await series(pool,source);
    for(const mode of ['mismo_lote','misma_identidad','conflicto']) {
      const sameBatch=mode==='mismo_lote';
      const a=await pool.connect(),b=await pool.connect();let pending;
      try {
        const firstPid=(await a.query('select pg_backend_pid() as pid')).rows[0].pid;
        const secondPid=(await b.query('select pg_backend_pid() as pid')).rows[0].pid;assert.notEqual(firstPid,secondPid);
        await a.query('begin');await b.query('begin');
        await apply(a,source,{lote:sameBatch?'concurrente':'otro-a'});
        const secondSource=clone(source);
        if(mode==='conflicto'){secondSource.entradas[0].dni='00990070';delete secondSource.entradas[0].individual;}
        pending=apply(b,secondSource,{lote:sameBatch?'concurrente':mode==='conflicto'?'conflicto-persona':'otro-b'}).then(value=>({value}),error=>({error}));
        await waitBlocked(pool,secondPid,firstPid);await a.query('commit');
        const result=await pending;
        if(mode==='conflicto'){assert.equal(result.error?.code,'EAA_HISTORICAL_IDENTIFIERS');await b.query('rollback');}
        else {assert.ifError(result.error);assert.equal(result.value.reaplicado,sameBatch);await b.query('commit');}
      }finally{await a.query('rollback');if(pending)await pending;await b.query('rollback');a.release();b.release();}
    }
    assert.equal((await pool.query('select count(*)::int as n from clientes_estudiantiles')).rows[0].n,1);
    assert.equal((await pool.query('select count(*)::int as n from contratos_individuales')).rows[0].n,1);
    assert.deepEqual((await pool.query('select clave,siguiente::text from numeracion_estudiantil order by clave')).rows.map(r=>r.siguiente).sort(),['50','50000']);
  }finally{await pool.close();}
});
