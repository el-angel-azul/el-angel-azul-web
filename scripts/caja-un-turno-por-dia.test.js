const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true'});
const db=require('../lib/db');
const cashRegister=require('../lib/cash-register');
const {crearPoolLocal}=require('./helpers/pglite-pool');

// Regla de Administración (09/12/2026): un solo turno de Caja por día, en hora de Córdoba.
test('Caja: un solo turno por día; el día siguiente se puede abrir otro',async()=>{
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ?await require('./helpers/postgres-local').crearPostgresLocal():await crearPoolLocal();
  db.__test.setPool(pool);
  try {
    // Turno de ayer cerrado: no impide abrir hoy.
    await pool.query(`insert into caja_sesiones(id,abierta_en,abierta_por,inicial,cerrada_en,cerrada_por,arqueo)
      values($1,now()-interval '1 day','agente4','{}',now()-interval '1 day','agente4','{"diferencia":{}}')`,[randomUUID()]);
    const first=randomUUID();
    await cashRegister.open({id:first,inicial:{ARS:'10.00'}},'agente4');
    await cashRegister.close({sesionId:first,contado:{ARS:'10.00'}},'agente4');

    // Reintento de la misma apertura: sigue siendo idempotente aunque ya esté cerrada.
    assert.equal((await cashRegister.open({id:first,inicial:{ARS:'10.00'}},'agente4')).id,first);

    const second=randomUUID();
    await assert.rejects(cashRegister.open({id:second,inicial:{ARS:'5.00'}},'agente4'),
      error=>error.statusCode===409&&/un solo turno por día/.test(error.message));
    const {rows:[{total}]}=await pool.query('select count(*)::int as total from caja_sesiones where id=$1',[second]);
    assert.equal(total,0);
  } finally {
    await pool.end?.();
  }
});

test('Caja: un turno abierto desde ayer bloquea hasta cerrarse; después se abre el de hoy',async()=>{
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ?await require('./helpers/postgres-local').crearPostgresLocal():await crearPoolLocal();
  db.__test.setPool(pool);
  try {
    const forgotten=randomUUID();
    await pool.query(`insert into caja_sesiones(id,abierta_en,abierta_por,inicial)
      values($1,now()-interval '1 day','agente4','{"ARS":"1000"}')`,[forgotten]);
    const today=randomUUID();
    await assert.rejects(cashRegister.open({id:today,inicial:{ARS:'0'}},'agente4'),error=>error.statusCode===409);
    await cashRegister.close({sesionId:forgotten,contado:{ARS:'10.00'}},'admin_cinco');
    assert.equal((await cashRegister.open({id:today,inicial:{ARS:'0'}},'agente4')).id,today);
  } finally {
    await pool.end?.();
  }
});

test('Caja: reintentar una apertura de ayer devuelve ese turno aunque hoy ya haya otro',async()=>{
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ?await require('./helpers/postgres-local').crearPostgresLocal():await crearPoolLocal();
  db.__test.setPool(pool);
  try {
    const yesterday=randomUUID();
    await pool.query(`insert into caja_sesiones(id,abierta_en,abierta_por,inicial,cerrada_en,cerrada_por,arqueo)
      values($1,now()-interval '1 day','agente4','{"ARS":"0"}',now()-interval '1 day','agente4','{"diferencia":{}}')`,[yesterday]);
    await cashRegister.open({id:randomUUID(),inicial:{ARS:'0'}},'agente4');
    assert.equal((await cashRegister.open({id:yesterday,inicial:{ARS:'0'}},'agente4')).id,yesterday);
  } finally {
    await pool.end?.();
  }
});
