const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:'Prueba-refinanciacion-local-42'});
const db=require('../lib/db');
const accounts=require('../lib/student-accounts');
const ledger=require('../lib/payments-ledger');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {seedStudentDemo}=require('./helpers/demo-estudiantil');
const {createAppServer}=require('../server');

test('refinanciar conserva cuotas, cobros e imputaciones y actualiza las vistas de la cuenta vigente',async()=>{
 const pool=await crearPoolLocal();
 db.__test.setPool(pool);
 const server=createAppServer();
 try {
  await seedStudentDemo(pool);
  const {rows:[payment]}=await pool.query("select id,pasajero_id from pagos_manuales where monto_centavos=67500000 limit 1");
  const id=payment.pasajero_id;
  const before=await accounts.summary(id);
  const original=before.cuotas[0].id;
  const path='/api/admin/atencion/pasajeros/'+id+'/refinanciaciones';
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  let cookie;
  async function call(path,body){
   const r=await fetch(base+path,body?{method:'POST',headers:{Origin:base,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)}
    :{headers:cookie?{Cookie:cookie}:{}});
   return r;
  }
  cookie=(await call('/api/admin/login',{username:'admin',password:process.env.EAA_ADMIN_PASSWORD})).headers.get('set-cookie').split(';')[0];
  const requestId=randomUUID();
  assert.equal((await call(path,{id:requestId,motivo:'La familia pide un plan actualizado'})).status,201);
  const {oferta}=await (await call(path)).json();
  const plan=oferta.planes.find(row=>row.cuotas===6);
  const decisionPath=path+'/'+requestId+'/decision';
  const proposal={estado:'autorizada',autoridad:'Dueño ficticio',decision:'Autorización ficticia',
    planId:plan.id,huella:plan.huella,pagadoCentavos:oferta.pagado_centavos,saldoCentavos:oferta.saldo_centavos};
  const activation=path+'/'+requestId+'/aplicar';
  assert.equal((await call(decisionPath,{...proposal,confirmada:false})).status,400);
  assert.equal((await call(activation,{confirmada:true})).status,409);
  assert.equal((await accounts.summary(id)).cuenta.id,before.cuenta.id);
  const decision=await call(decisionPath,{...proposal,confirmada:true});
  assert.equal(decision.status,200,await decision.clone().text());
  const {solicitud:savedDecision}=await decision.json();
  assert.equal(savedDecision.autoridad,proposal.autoridad);
  assert.equal(savedDecision.decidida_por,'admin');
  const editable=(await accounts.plans()).find(row=>row.id===plan.id);
  await accounts.configure(plan.id,{
    version:editable.version,planVersion:editable.planVersion,moneda:editable.moneda,
    total:String(BigInt(editable.total_centavos)/100n),condiciones:'Condiciones del catálogo actualizadas después de autorizar',
    cuotas:editable.cronograma.map(q=>({
      concepto:q.concepto,vencimiento:q.vencimiento,monto:String(BigInt(q.monto_centavos)/100n),
      segundoVencimiento:q.segundo_vencimiento,recargoSegundo:String(BigInt(q.recargo_segundo_centavos)/100n)
    }))
  },'admin');
  assert.equal((await call(activation,{confirmada:false})).status,400);
  const applied=await Promise.all([0,1].map(()=>call(activation,{confirmada:true})));
  for(const response of applied) assert.ok([200,201].includes(response.status),await response.clone().text());
  assert.deepEqual(applied.map(r=>r.status).sort(),[200,201]);
  const after=await accounts.summary(id);
  assert.equal(after.cuenta.revision_cuenta,2);
  assert.equal(after.cuenta.plan_id,plan.id);
  assert.equal(after.cuenta.plan_version,savedDecision.propuesta.plan.version);
  assert.equal(after.cuenta.condiciones,savedDecision.propuesta.plan.condiciones);
  assert.equal(after.pagado_centavos,'67500000');
  assert.equal(after.saldo_centavos,'81300000');
  assert.equal(after.sin_imputar_centavos,'0');
  assert.equal(after.cuotas.reduce((sum,q)=>sum+BigInt(q.credito_arrastrado_centavos),0n),67500000n);
  const {rows:previous}=await pool.query('select id,credito_arrastrado_centavos from cuotas_pasajeros where cuenta_id=$1 order by numero',[before.cuenta.id]);
  assert.deepEqual(previous.map(q=>q.id),before.cuotas.map(q=>q.id));
  assert.equal((await pool.query('select count(*)::int as n from imputaciones_pagos where pago_id=$1 and cuota_id=$2',[payment.id,original])).rows[0].n,1);
  const listed=(await accounts.list()).filter(row=>row.pasajero_id===id);
  assert.equal(listed.length,1);
  assert.equal(listed[0].saldo_centavos,after.saldo_centavos);
  const statement=await require('../lib/attention').contractStatement(before.cuenta.contrato_id);
  assert.equal(statement.total,'458400000');
  assert.equal(statement.cuentas,3);
  const originalPayment=await ledger.receipt(payment.id);
  await assert.rejects(ledger.annul(payment.id,{version:originalPayment._version,motivo:'Corrección ficticia'},'admin'),/refinanciación aplicada/);
  const quota=after.cuotas.find(row=>BigInt(row.pendiente_centavos)>0n);
  const newPayment=await ledger.create({id:randomUUID(),pasajeroId:id,fecha:quota.vencimiento.slice(0,8)+'10',medio:'efectivo',
    monto:'50',concepto:'Nuevo cobro ficticio'},'admin');
  await assert.rejects(accounts.allocate({id:randomUUID(),pagoId:newPayment.pago.id,cuotaId:original,monto:'50'},'admin'),/cuota vigente/);
  assert.equal((await accounts.allocate({id:randomUUID(),pagoId:newPayment.pago.id,cuotaId:quota.id,monto:'50'},'admin')).creada,true);
  const settled=await accounts.summary(id);
  assert.equal(settled.saldo_centavos,'81295000');
  assert.equal(settled.sin_imputar_centavos,'0');
  const {solicitudes,historial}=await (await call(path)).json();
  assert.equal(solicitudes[0].estado,'aplicada');
  assert.equal(solicitudes[0].revision_cuenta,2);
  assert.deepEqual(historial.map(row=>row.revision_cuenta),[1]);
  assert.equal(historial[0].cuotas[0].acreditado_centavos,'67500000');

  const secondId=randomUUID();
  assert.equal((await call(path,{id:secondId,motivo:'Se reconsidera el plan de nuevo'})).status,201);
  const review=async request=>{
   const {oferta}=await (await call(path)).json();
   const current=oferta.planes.find(item=>item.id===plan.id);
   return call(path+'/'+request+'/decision',{estado:'autorizada',confirmada:true,autoridad:'Dueño ficticio',
    decision:'Autorización revisada',planId:current.id,huella:current.huella,pagadoCentavos:oferta.pagado_centavos,saldoCentavos:oferta.saldo_centavos});
  };
  assert.equal((await review(secondId)).status,200);
  await ledger.annul(newPayment.pago.id,{version:newPayment.pago._version,motivo:'Reemplazo de un cobro ficticio'},'admin');
  await ledger.create({id:randomUUID(),pasajeroId:id,fecha:'2027-08-01',medio:'efectivo',
    monto:'50',concepto:'Cobro ficticio corregido por el mismo importe'},'admin');
  const sameBalance=await accounts.summary(id);
  assert.equal(sameBalance.pagado_centavos,settled.pagado_centavos);
  assert.equal(sameBalance.saldo_centavos,settled.saldo_centavos);
  assert.equal((await (await call(path)).json()).solicitudes.find(row=>row.id===secondId).cuenta_cambio,true);
  assert.equal((await call(path+'/'+secondId+'/aplicar',{confirmada:true})).status,409);
  await ledger.create({id:randomUUID(),pasajeroId:id,fecha:'2027-08-02',medio:'efectivo',monto:'20',concepto:'Cobro posterior ficticio'},'admin');
  const oldPath=path+'/'+secondId;
  assert.equal((await call(oldPath+'/aplicar',{confirmada:true})).status,409);
  const replacement={id:randomUUID(),confirmada:true,motivo:'Se recibió un cobro después de autorizar'};
  const replacements=await Promise.all([0,1].map(()=>call(oldPath+'/reemplazar',replacement)));
  for(const response of replacements) assert.ok([200,201].includes(response.status),await response.clone().text());
  assert.deepEqual(replacements.map(r=>r.status).sort(),[200,201]);
  assert.equal((await call(oldPath+'/reemplazar',{...replacement,id:randomUUID()})).status,409);
  assert.equal((await call(path+'/'+replacement.id+'/aplicar',{confirmada:true})).status,409);
  const revisited=await (await call(path)).json();
  const superseded=revisited.solicitudes.find(row=>row.id===secondId);
  assert.equal(superseded.estado,'reemplazada');
  assert.equal(superseded.reemplazada_por_id,replacement.id);
  assert.equal(superseded.propuesta.pagado_centavos,'67505000');
  assert.equal(revisited.oferta.pagado_centavos,'67507000');
  assert.equal((await review(replacement.id)).status,200);
  const replaced=await call(path+'/'+replacement.id+'/aplicar',{confirmada:true});
  assert.equal(replaced.status,201,await replaced.clone().text());
  const latest=await accounts.summary(id);
  assert.equal(latest.cuenta.revision_cuenta,3);
  assert.equal(latest.pagado_centavos,'67507000');
  assert.equal(latest.saldo_centavos,'81293000');
  assert.equal(latest.sin_imputar_centavos,'0');
 } finally {
  if(server.listening) await new Promise(resolve=>server.close(resolve));
  await pool.close();
 }
});
