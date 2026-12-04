const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-creditos-caja-local-42'
});
const db=require('../lib/db');
const ledger=require('../lib/payments-ledger');
const accounts=require('../lib/student-accounts');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {seedStudentDemo}=require('./helpers/demo-estudiantil');
const {createAppServer}=require('../server');

test('Caja conserva créditos antiguos para imputar aunque queden fuera de los últimos cien cobros',async()=>{
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ?await require('./helpers/postgres-local').crearPostgresLocal():await crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  try {
    await seedStudentDemo(pool);
    const {rows:passengers}=await pool.query('select pasajero_id from cuentas_pasajeros_vigentes order by pasajero_id');
    const passengerId=passengers[0].pasajero_id,otherId=passengers[1].pasajero_id;
    const oldPayment=await ledger.create({
      id:randomUUID(),pasajeroId:passengerId,fecha:'2000-01-01',monto:'7.00',
      medio:'efectivo',concepto:'Crédito antiguo ficticio'
    },'admin');
    await pool.query(`insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,medio,concepto,actor_username)
      select gen_random_uuid(),$1,'2001-01-01',1,'efectivo','Cobro posterior ficticio','admin'
      from generate_series(1,100)`,[passengerId]);
    const otherPayment=await ledger.create({
      id:randomUUID(),pasajeroId:otherId,fecha:'2000-01-01',monto:'9.00',
      medio:'efectivo',concepto:'Crédito ajeno ficticio'
    },'admin');
    await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject));
    const origin='http://127.0.0.1:'+server.address().port;
    const login=await fetch(origin+'/api/admin/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
      body:JSON.stringify({username:'admin',password:process.env.EAA_ADMIN_PASSWORD})});
    assert.equal(login.status,200);
    const cookie=login.headers.get('set-cookie').split(';')[0];
    const call=(path,input)=>fetch(origin+path,{
      method:input?'POST':'GET',headers:{Origin:origin,Cookie:cookie,...(input?{'Content-Type':'application/json'}:{})},
      ...(input?{body:JSON.stringify(input)}:{})
    });
    const detail=async()=>{
      const response=await call('/api/admin/caja/pasajeros/'+passengerId);
      assert.equal(response.status,200);
      return response.json();
    };
    let data=await detail();
    assert.equal(data.pagos.length,100);
    assert.equal(data.pagos.some(row=>row.id===oldPayment.pago.id),false);
    assert.equal(data.creditos.find(row=>row.id===oldPayment.pago.id).disponible_centavos,'700');
    assert.equal(data.creditos.some(row=>row.id===otherPayment.pago.id),false);
    assert.equal(new Set(data.creditos.map(row=>row.id)).size,data.creditos.length);
    assert.ok(data.creditos.every(row=>row.estado==='confirmado'&&row.moneda===data.moneda&&BigInt(row.disponible_centavos)>0n));
    const quota=data.cuotas.find(row=>BigInt(row.pendiente_centavos)>0n);
    const allocation={id:randomUUID(),pagoId:oldPayment.pago.id,cuotaId:quota.id,monto:'4.00'};
    let response=await call('/api/admin/finanzas/imputaciones',allocation);
    assert.equal(response.status,201);
    response=await call('/api/admin/finanzas/imputaciones',allocation);
    assert.equal(response.status,200);
    data=await detail();
    assert.equal(data.creditos.find(row=>row.id===oldPayment.pago.id).disponible_centavos,'300');
    const {rows:[count]}=await pool.query('select count(*)::int as n from imputaciones_pagos where pago_id=$1',[oldPayment.pago.id]);
    assert.equal(count.n,1);
    const otherQuota=(await accounts.summary(otherId)).cuotas.find(row=>BigInt(row.pendiente_centavos)>=100n);
    response=await call('/api/admin/finanzas/imputaciones',{...allocation,id:randomUUID(),cuotaId:otherQuota.id,monto:'1.00'});
    assert.equal(response.status,400);
    if (process.env.EAA_TEST_POSTGRES_LOCAL==='1') {
      const sharedId=randomUUID();
      const anotherPayment=await ledger.create({
        id:randomUUID(),pasajeroId:otherId,fecha:'2000-01-02',monto:'10.00',
        medio:'efectivo',concepto:'Otro crédito ficticio'
      },'admin');
      const competing=await Promise.all([otherPayment.pago.id,anotherPayment.pago.id].map(pagoId=>
        call('/api/admin/finanzas/imputaciones',{id:sharedId,pagoId,cuotaId:otherQuota.id,monto:'1.00'})
      ));
      assert.deepEqual(competing.map(result=>result.status).sort(),[201,409]);
      const {rows:[event]}=await pool.query(`select count(*)::int as total from eventos_administrativos
        where entidad_id=$1 and accion='imputar'`,[sharedId]);
      assert.equal(event.total,1);
    }
    response=await call('/api/admin/finanzas/imputaciones',{...allocation,id:randomUUID(),monto:'3.00'});
    assert.equal(response.status,201);
    data=await detail();
    assert.equal(data.creditos.some(row=>row.id===oldPayment.pago.id),false);
    const current=(await ledger.list()).find(row=>row.id===oldPayment.pago.id);
    await ledger.annul(current.id,{motivo:'Anulación ficticia de prueba',version:current._version},'admin');
    data=await detail();
    assert.equal(data.creditos.some(row=>row.id===oldPayment.pago.id),false);
    const {rows:[stored]}=await pool.query('select estado,monto_centavos::text from pagos_manuales where id=$1',[oldPayment.pago.id]);
    assert.deepEqual(stored,{estado:'anulado',monto_centavos:'700'});
    const refinancing=require('../lib/student-refinancing');
    const requestId=randomUUID();
    await refinancing.create(passengerId,{id:requestId,motivo:'Revisión ficticia del plan'},'admin');
    const {oferta}=await refinancing.read(passengerId,{includeOffer:true});
    const plan=oferta.planes.find(row=>BigInt(row.total_centavos)>BigInt(oferta.pagado_centavos));
    assert.ok(plan);
    await refinancing.decide(passengerId,requestId,{
      estado:'autorizada',confirmada:true,autoridad:'Dueño ficticio',decision:'Condiciones ficticias confirmadas',
      planId:plan.id,huella:plan.huella,pagadoCentavos:oferta.pagado_centavos,saldoCentavos:oferta.saldo_centavos
    },'admin');
    await refinancing.apply(passengerId,requestId,{confirmada:true},'admin');
    data=await detail();
    assert.deepEqual(data.creditos,[]);
    assert.equal(data.pagos.filter(row=>row.estado==='confirmado').every(row=>row.arrastrado),true);
  } finally {
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
});
