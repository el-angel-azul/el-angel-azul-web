require('./helpers/sin-secretos');
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true'});
const db=require('../lib/db');
const cash=require('../lib/cash-register');
const ledger=require('../lib/payments-ledger');
const audit=require('../lib/admin-audit');
const {access}=require('../lib/admin-access');
const {todayInCordoba}=require('../lib/student-delinquency');
const {adulterar}=require('./helpers/adulterar');
const {seedStudentDemo}=require('./helpers/demo-estudiantil');

let pool,bruno;
const shift=randomUUID();
const motivo='Se cerró por error antes del último cobro';
const pay=monto=>ledger.create({id:randomUUID(),pasajeroId:bruno,fecha:todayInCordoba(),monto,medio:'efectivo',
  concepto:'Cobro ficticio',cajaSesionId:shift},'agente4').then(result=>result.pago);
const row=async()=>(await pool.query('select * from caja_sesiones where id=$1',[shift])).rows[0];
const history=async()=>(await cash.closedSessions(new URLSearchParams())).cierres.find(item=>item.id===shift);
const conflict=error=>error.statusCode===409;

test.before(async()=>{
  pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'?await require('./helpers/postgres-local').crearPostgresLocal()
    :await require('./helpers/pglite-pool').crearPoolLocal();
  db.__test.setPool(pool);
  await seedStudentDemo(pool);
  bruno=(await pool.query(`select p.id from pasajeros p join personas pe on pe.id=p.persona_id where pe.numero_documento='45996702'`)).rows[0].id;
  await cash.open({id:shift,inicial:{ARS:'100'}},'agente4');
});
test.after(async()=>{await pool?.close();});

test('reabre el mismo turno, conserva el cierre anterior y el arqueo nuevo se calcula completo',async()=>{
  const first=await pay('500');
  await cash.close({sesionId:shift,contado:{ARS:'590'},observacion:'Conteo apurado'},'agente4');
  const before=await row();
  assert.deepEqual((await cash.status()).reabrible,{id:shift,cerrada_en:before.cerrada_en,cerrada_por:'agente4'});

  for(const invalid of [undefined,'  ','ab','x'.repeat(501)]) {
    await assert.rejects(cash.reopen({sesionId:shift,motivo:invalid},'agente5'),error=>error.statusCode===400);
  }
  // Una corrección hecha con la caja cerrada queda dentro del arqueo siguiente.
  await ledger.annul(first.id,{motivo:'Cobro mal cargado',version:(await ledger.list()).find(item=>item.id===first.id)._version,correccionSinDevolucion:true},'agente4');
  assert.equal((await cash.status()).correcciones.length,1);

  await cash.reopen({sesionId:shift,motivo:'  '+motivo+' '},'agente5');
  const {actual,reabrible,correcciones}=await cash.status();
  assert.equal(actual.id,shift);
  assert.equal(reabrible,null);
  assert.deepEqual(actual.inicial,before.inicial);
  assert.deepEqual(actual.esperado,{ARS:'10000'});
  assert.deepEqual(correcciones,[],'el arqueo que se va a cerrar ya la incluye');
  assert.equal((await pool.query('select count(*)::int as n from caja_sesiones')).rows[0].n,1);
  const [previous]=actual.reaperturas;
  assert.deepEqual([previous.motivo,previous.actor,previous.cerrada_por],[motivo,'agente5','agente4']);
  assert.equal(new Date(previous.cerrada_en).getTime(),before.cerrada_en.getTime());
  assert.deepEqual(previous.arqueo,before.arqueo);

  await pay('200');
  await cash.expense({id:randomUUID(),sesionId:shift,moneda:'ARS',monto:'50',concepto:'Gasto ficticio'},'agente4');
  await cash.close({sesionId:shift,contado:{ARS:'250'}},'agente4');
  const closed=await history();
  assert.deepEqual(closed.arqueo.esperado,{ARS:'25000'});
  assert.deepEqual(closed.arqueo.diferencia,{ARS:'0'});
  assert.equal(closed.arqueo.egresos.length,1);
  assert.equal(closed.reaperturas.length,1);
  assert.deepEqual(closed.reaperturas[0].arqueo.diferencia,{ARS:'-1000'});
  const totals=await cash.closedSessions(new URLSearchParams());
  assert.deepEqual(totals.correcciones,[]);
  assert.equal(totals.arqueos[0].cierres,1,'un turno reabierto cuenta como un solo cierre');
});

test('la reapertura queda en Actividad con quién, cuándo y por qué',async()=>{
  const {eventos:[event]}=await audit.list(new URLSearchParams({entidad:'caja',accion:'reabrir'}));
  assert.equal(event.usuario,'agente5');
  assert.equal(event.entidad_id,shift);
  assert.ok(event.created_at);
  assert.match(event.resumen,/Motivo: Se cerró por error/);
});

test('se puede reabrir más de una vez y cada cierre queda guardado',async()=>{
  await cash.reopen({sesionId:shift,motivo:'Segundo error'},'agente5');
  await assert.rejects(cash.reopen({sesionId:shift,motivo},'agente5'),conflict,'ya está abierta');
  await cash.close({sesionId:shift,contado:{ARS:'250'}},'agente4');
  assert.deepEqual((await history()).reaperturas.map(item=>item.motivo),['Segundo error',motivo]);
});

test('la base no deja reabrir sin conservar el cierre ni cambiar lo conservado',async()=>{
  const clear='update caja_sesiones set cerrada_en=null,cerrada_por=null,arqueo=null where id=$1';
  await assert.rejects(pool.query(clear,[shift]),/historial/,'las reaperturas anteriores no habilitan otra');
  await assert.rejects(pool.query("update caja_reaperturas set motivo='Otro motivo'"),/./);
  await assert.rejects(pool.query('delete from caja_reaperturas'),/./);
  const {rows:[security]}=await pool.query("select relrowsecurity from pg_class where relname='caja_reaperturas'");
  assert.equal(security.relrowsecurity,true);
});

test('solo se reabre el último turno y el mismo día del cierre, en hora argentina',async()=>{
  await assert.rejects(cash.reopen({sesionId:randomUUID(),motivo},'agente5'),error=>error.statusCode===404);
  await adulterar(pool,"update caja_sesiones set abierta_en=abierta_en-interval '1 day',cerrada_en=cerrada_en-interval '1 day' where id=$1",[shift]);
  assert.equal((await cash.status()).reabrible,null);
  await assert.rejects(cash.reopen({sesionId:shift,motivo},'agente5'),conflict);
  // Turno de ayer cerrado hoy: se puede reabrir salvo que ya exista uno posterior.
  await adulterar(pool,"update caja_sesiones set cerrada_en=now() where id=$1",[shift]);
  assert.equal((await cash.status()).reabrible.id,shift);
  await cash.open({id:randomUUID(),inicial:{ARS:'0'}},'agente4');
  await assert.rejects(cash.reopen({sesionId:shift,motivo},'agente5'),conflict);
});

test('solo Total, la cuenta admin y Caja con administración pueden reabrir',()=>{
  const path='/api/admin/caja/reabrir';
  for(const profile of ['total','admin','tesoreria']) assert.deepEqual(access(profile,'POST',path),{role:'caja'},profile);
  for(const profile of ['caja','agencia','administracion','atencion','atencion_turismo','vendedor','operaciones']) {
    assert.ok(access(profile,'POST',path).denied,profile);
  }
});
