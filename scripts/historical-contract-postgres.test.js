require('./helpers/sin-secretos');
const test=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {applyHistoricalContract}=require('./helpers/historical-contract');
const ACTOR='importacion_contrato_historico_local';
const enabled=process.env.EAA_TEST_POSTGRES_LOCAL==='1';
const hash=source=>createHash('sha256').update(JSON.stringify(source)).digest('hex');
const options=(source,lote)=>({lote,huella:hash(source)});
const outcome=promise=>promise.then(value=>({value}),error=>({error}));
const pid=async client=>(await client.query('select pg_backend_pid() as pid')).rows[0].pid;
async function waitBlocked(pool,waiting,blocking) {
  const deadline=Date.now()+5000;
  do {
    const {rows:[state]}=await pool.query(`select wait_event_type,wait_event,pg_blocking_pids(pid) as blockers
      from pg_stat_activity where pid=$1`,[waiting]);
    if(state?.wait_event_type==='Lock'&&state.blockers.includes(blocking)) {
      assert.match(state.wait_event,/advisory/i);return;
    }
    await new Promise(resolve=>setTimeout(resolve,10));
  } while(Date.now()<deadline);
  assert.fail('La segunda conexión no alcanzó el bloqueo advisory esperado.');
}
async function sourceFor(pool) {
  const {passengerId}=await require('./helpers/local-import-fixture').seedLocalImportTarget(pool);
  const {rows:[pax]}=await pool.query('select grupo_id,viaje_id from pasajeros where id=$1',[passengerId]);
  await pool.query("update viajes set fecha_salida='2027-11-10',fecha_regreso='2027-11-17' where id=$1",[pax.viaje_id]);
  return {codigo:'NATIVO-HIST-001',fecha_creacion:'2025-01-01',estado:'activo',grupo_id:pax.grupo_id,viaje_id:pax.viaje_id,producto_id:pax.viaje_id,
    fecha_salida:'2027-11-10',fecha_regreso:'2027-11-17',revision_suscriptores:1,
    suscriptores:[{nombre:'Suscriptor ficticio nativo uno',dni:'99001201',telefono:'',email:''},{nombre:'Suscriptor ficticio nativo dos',dni:'99001202',telefono:'',email:''}],
    fecha_limite_pago:'2027-10-10',inscripcion_abierta:false,
    planes:[6,12,24].map((count,index)=>({clave:'plan-'+count,nombre:'Plan explícito nativo '+count,version:index+2,activo:true,moneda:'ARS',total:(count*100)+'.00',
      condiciones:'Condiciones ficticias para concurrencia',cuotas:Array.from({length:count},(_,i)=>({numero:i+1,concepto:'Cuota explícita '+(i+1),monto:'100.00',
        vencimiento:String(2025+Math.floor(i/12))+'-'+String(i%12+1).padStart(2,'0')+'-10'}))})),
    procedencia:{fuente:'Documento ficticio nativo',referencia:'Referencia privada ficticia nativa'},servicios:'Servicios pendientes ficticios',condiciones:'Condiciones pendientes ficticias'};
}
async function assertSingle(pool,source,lote) {
  const {rows:contracts}=await pool.query('select id,inscripcion_abierta from contratos where codigo_contrato=$1',[source.codigo]);
  assert.equal(contracts.length,1);assert.equal(contracts[0].inscripcion_abierta,false);
  const {rows:[counts]}=await pool.query(`select
    (select count(*)::int from planes_pago where contrato_id=$1) as planes,
    (select count(*)::int from condiciones_planes cp join planes_pago p on p.id=cp.plan_id where p.contrato_id=$1) as condiciones,
    (select count(*)::int from datos_contrato_grupal where contrato_id=$1) as suscriptores,
    (select count(*)::int from eventos_administrativos where entidad=$2 and detalle->>'lote'=$3) as lotes`,[contracts[0].id,ACTOR,lote]);
  assert.deepEqual(counts,{planes:3,condiciones:3,suscriptores:1,lotes:1});
}

test('PostgreSQL nativo: concurrencia y reversión contractual con conexiones independientes',{
  skip:!enabled,timeout:60000
},async t=>{
  const pool=await require('./helpers/postgres-local').crearPostgresLocal();
  try {
    const base=await sourceFor(pool);
    await t.test('mismo lote espera COMMIT y recupera un único contrato como replay',async()=>{
      const source={...base,codigo:'NATIVO-HIST-001'},a=await pool.connect(),b=await pool.connect();let pending;
      try {
        const [firstPid,secondPid]=await Promise.all([pid(a),pid(b)]);assert.notEqual(firstPid,secondPid);
        await a.query('BEGIN');await b.query('BEGIN');
        const first=await applyHistoricalContract(a,source,options(source,'mismo-lote'));assert.equal(first.reaplicado,false);
        pending=outcome(applyHistoricalContract(b,source,options(source,'mismo-lote')));
        await waitBlocked(pool,secondPid,firstPid);
        await a.query('COMMIT');
        const second=await pending;assert.ifError(second.error);assert.equal(second.value.reaplicado,true);
        await b.query('COMMIT');await assertSingle(pool,source,'mismo-lote');
      } finally {
        await a.query('ROLLBACK').catch(()=>{});if(pending)await pending;await b.query('ROLLBACK').catch(()=>{});a.release();b.release();
      }
    });
    await t.test('dos lotes del mismo código se serializan y el perdedor queda utilizable sin escrituras parciales',async()=>{
      const source={...base,codigo:'NATIVO-HIST-002'},a=await pool.connect(),b=await pool.connect();let pending;
      try {
        const [firstPid,secondPid]=await Promise.all([pid(a),pid(b)]);assert.notEqual(firstPid,secondPid);
        await a.query('BEGIN');await b.query('BEGIN');await applyHistoricalContract(a,source,options(source,'codigo-ganador'));
        pending=outcome(applyHistoricalContract(b,source,options(source,'codigo-perdedor')));
        await waitBlocked(pool,secondPid,firstPid);await a.query('COMMIT');
        const second=await pending;assert.equal(second.error?.code,'EAA_HISTORICAL_CONTRACT');assert.match(second.error.message,/código contractual ya está registrado/);
        assert.deepEqual((await b.query('select 1 as utilizable')).rows,[{utilizable:1}]);await b.query('COMMIT');
        await assertSingle(pool,source,'codigo-ganador');
        assert.equal((await pool.query("select count(*)::int as n from eventos_administrativos where entidad=$1 and detalle->>'lote'='codigo-perdedor'",[ACTOR])).rows[0].n,0);
      } finally {
        await a.query('ROLLBACK').catch(()=>{});if(pending)await pending;await b.query('ROLLBACK').catch(()=>{});a.release();b.release();
      }
    });
    await t.test('un fallo tardío libera el código al revertir SAVEPOINT y conserva el trabajo exterior',async()=>{
      const source={...base,codigo:'NATIVO-HIST-003'};
      await pool.query(`create function rechazo_contractual_nativo_ficticio() returns trigger language plpgsql as $$ begin
        if new.entidad='importacion_contrato_historico_local' and new.detalle->>'lote'='lote-fallido' then
          perform pg_advisory_xact_lock(98765,43210);raise exception 'Texto privado ficticio';end if;return new;end $$`);
      await pool.query('create trigger rechazo_contractual_nativo_ficticio before insert on eventos_administrativos for each row execute function rechazo_contractual_nativo_ficticio()');
      const gate=await pool.connect(),a=await pool.connect(),b=await pool.connect();let firstPending,secondPending;
      try {
        await gate.query('select pg_advisory_lock(98765,43210)');
        const [gatePid,firstPid,secondPid]=await Promise.all([pid(gate),pid(a),pid(b)]);
        await a.query('BEGIN');await b.query('BEGIN');await a.query("insert into colegios(nombre) values('Trabajo exterior ficticio nativo')");
        firstPending=outcome(applyHistoricalContract(a,source,options(source,'lote-fallido')));
        await waitBlocked(pool,firstPid,gatePid);
        secondPending=outcome(applyHistoricalContract(b,source,options(source,'lote-recuperado')));
        await waitBlocked(pool,secondPid,firstPid);
        assert.equal((await gate.query('select pg_advisory_unlock(98765,43210) as released')).rows[0].released,true);
        const first=await firstPending;assert.equal(first.error?.code,'EAA_HISTORICAL_CONTRACT');assert.doesNotMatch(first.error.message,/Texto privado|235|insert/);
        // A todavía tiene su transacción exterior abierta: B debe poder seguir.
        const second=await secondPending;assert.ifError(second.error);assert.equal(second.value.reaplicado,false);
        assert.equal((await a.query("select count(*)::int as n from colegios where nombre='Trabajo exterior ficticio nativo'")).rows[0].n,1);
        await b.query('COMMIT');await a.query('COMMIT');
        await assertSingle(pool,source,'lote-recuperado');
        assert.equal((await pool.query("select count(*)::int as n from eventos_administrativos where detalle->>'lote'='lote-fallido'")).rows[0].n,0);
      } finally {
        await gate.query('select pg_advisory_unlock(98765,43210)').catch(()=>{});
        if(firstPending)await firstPending;await a.query('ROLLBACK').catch(()=>{});
        if(secondPending)await secondPending;await b.query('ROLLBACK').catch(()=>{});
        gate.release();a.release();b.release();
        await pool.query('drop trigger rechazo_contractual_nativo_ficticio on eventos_administrativos');
        await pool.query('drop function rechazo_contractual_nativo_ficticio()');
      }
    });
    await t.test('el integrador puede revertir incluso un alta exitosa antes del COMMIT exterior',async()=>{
      const source={...base,codigo:'NATIVO-HIST-004'},client=await pool.connect();
      try {
        await client.query('BEGIN');await applyHistoricalContract(client,source,options(source,'rollback-exterior'));await client.query('ROLLBACK');
        assert.equal((await pool.query('select count(*)::int as n from contratos where codigo_contrato=$1',[source.codigo])).rows[0].n,0);
        await client.query('BEGIN');const result=await applyHistoricalContract(client,source,options(source,'rollback-exterior'));
        assert.equal(result.reaplicado,false);await client.query('COMMIT');await assertSingle(pool,source,'rollback-exterior');
      } finally {await client.query('ROLLBACK').catch(()=>{});client.release();}
    });
  } finally {
    // El helper espera Pool.end y cada Client.end antes de detener el clúster.
    await pool.close();
  }
});
