const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-turno-admin-42',EAA_CAJA_USERS:'agente4',EAA_AGENTE4_PASSWORD:'Prueba-turno-caja-42'
});
const db=require('../lib/db');
const cash=require('../lib/cash-register');
const ledger=require('../lib/payments-ledger');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {seedStudentDemo}=require('./helpers/demo-estudiantil');
const {createAppServer}=require('../server');

test('Caja imputa cobros confirmados con o sin turno abierto, sin modificar el efectivo ni el arqueo cerrado',async()=>{
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ?await require('./helpers/postgres-local').crearPostgresLocal():await crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  try {
    await seedStudentDemo(pool);
    // Una cuota sin imputaciones previas: la demo trae cuotas ya pagadas al azar.
    const {pasajero_id:passengerId,id:quotaId}=(await pool.query(`select c.pasajero_id,q.id from cuotas_pasajeros q
      join cuentas_pasajeros_vigentes c on c.id=q.cuenta_id
      where q.monto_centavos>=1000 and q.credito_arrastrado_centavos=0
        and not exists(select 1 from imputaciones_pagos i where i.cuota_id=q.id)
      order by c.pasajero_id,q.numero limit 1`)).rows[0];
    const creditId=randomUUID();
    await ledger.create({id:creditId,pasajeroId:passengerId,fecha:'2026-01-05',monto:'3.00',medio:'efectivo',concepto:'Crédito sin turno ficticio'},'admin');
    const closedShift=randomUUID(),otherShiftPayment=randomUUID();
    await pool.query(`insert into caja_sesiones(id,abierta_por,inicial,cerrada_en,cerrada_por,arqueo)
      values($1,'agente4','{}',now(),'agente4','{"diferencia":{"ARS":"0"}}')`,[closedShift]);
    await pool.query(`insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,medio,concepto,actor_username,caja_sesion_id)
      values($1,$2,'2026-01-06',300,'efectivo','Cobro de otro turno ficticio','agente4',$3)`,[otherShiftPayment,passengerId,closedShift]);

    await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject));
    const origin='http://127.0.0.1:'+server.address().port;
    const login=async(username,password)=>(await fetch(origin+'/api/admin/login',{method:'POST',
      headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({username,password})})).headers.get('set-cookie').split(';')[0];
    const admin=await login('admin',process.env.EAA_ADMIN_PASSWORD);
    const cashier=await login('agente4',process.env.EAA_AGENTE4_PASSWORD);
    const allocate=(cookie,pagoId)=>fetch(origin+'/api/admin/finanzas/imputaciones',{method:'POST',
      headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},
      body:JSON.stringify({id:randomUUID(),pagoId,cuotaId:quotaId,monto:'1.00'})});

    const closing=async()=>(await pool.query('select inicial,arqueo,cerrada_en,cerrada_por from caja_sesiones where id=$1',[closedShift])).rows[0];
    const closedBefore=await closing();
    assert.equal((await allocate(cashier,creditId)).status,201,'crédito sin turno, con la caja cerrada');
    assert.equal((await allocate(cashier,otherShiftPayment)).status,201,'cobro de un turno cerrado, con la caja cerrada');
    const openShift=randomUUID();
    await pool.query("insert into caja_sesiones(id,abierta_por,inicial) values($1,'agente4','{\"ARS\":\"0\"}')",[openShift]);
    const ownShiftPayment=randomUUID();
    await pool.query(`insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,medio,concepto,actor_username,caja_sesion_id)
      values($1,$2,'2026-01-07',300,'efectivo','Cobro del turno ficticio','agente4',$3)`,[ownShiftPayment,passengerId,openShift]);

    assert.equal((await allocate(cashier,creditId)).status,201,'crédito sin turno');
    assert.equal((await allocate(cashier,ownShiftPayment)).status,201,'cobro del turno abierto');
    const cashBefore=(await cash.status()).actual.esperado;
    assert.equal((await allocate(cashier,otherShiftPayment)).status,201,'cobro de un turno cerrado, con otro turno abierto');
    assert.equal((await allocate(admin,otherShiftPayment)).status,201,'Administrador');
    assert.deepEqual((await cash.status()).actual.esperado,cashBefore,'el efectivo del turno abierto no cambia');
    assert.deepEqual(await closing(),closedBefore,'el cierre y su arqueo no cambian');
    const row=(await ledger.list()).find(payment=>payment.id===ownShiftPayment);
    await ledger.annul(ownShiftPayment,{motivo:'Anulación ficticia',version:row._version},'agente4');
    assert.equal((await allocate(cashier,ownShiftPayment)).status,400,'un cobro anulado no se imputa');
  } finally {
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
});
