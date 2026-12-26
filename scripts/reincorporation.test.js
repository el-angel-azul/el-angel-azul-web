const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-reincorporacion-admin-42',
  EAA_AGENTE1_PASSWORD:'Prueba-reincorporacion-administracion-42',
  EAA_AGENTE2_PASSWORD:'Prueba-reincorporacion-caja-42',EAA_CAJA_USERS:'agente2',
  EAA_AGENTE3_PASSWORD:'Prueba-reincorporacion-agencia-42'});
const db=require('../lib/db');
const accounts=require('../lib/student-accounts');
const ledger=require('../lib/payments-ledger');
const registry=require('../lib/contract-registry');
const reincorporation=require('../lib/student-reincorporation');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {seedStudentDemo}=require('./helpers/demo-estudiantil');
const {createAppServer}=require('../server');

test('la propuesta reparte el saldo en cuotas del día 15 hasta el mes anterior al viaje',()=>{
  const plan=reincorporation.proposeSchedule({saldo:70000100n,hoy:'2027-02-20',viaje:'2027-09-15'});
  // Próximo día 15 después de hoy y corrido al lunes si cae en fin de semana.
  assert.deepEqual(plan.map(row=>row.vencimiento),
    ['2027-03-15','2027-04-15','2027-05-17','2027-06-15','2027-07-15','2027-08-16']);
  assert.equal(plan.reduce((sum,row)=>sum+BigInt(row.monto_centavos),0n),70000100n);
  assert.ok(plan.slice(0,-1).every(row=>BigInt(row.monto_centavos)%500n===0n),'múltiplos de $5');
  assert.deepEqual(plan.map(row=>row.concepto).slice(0,2),['Reincorporación 1/6','Reincorporación 2/6']);
  assert.equal(plan[0].segundo_vencimiento,undefined);
});

test('la propuesta admite cantidad, segundo vencimiento y recargo a mano, y topes',()=>{
  const plan=reincorporation.proposeSchedule({saldo:30000n,hoy:'2027-02-10',viaje:'2027-09-15',cuotas:3,segundoDia:25,recargoCentavos:150000n});
  assert.deepEqual(plan.map(row=>[row.vencimiento,row.segundo_vencimiento,row.recargo_segundo_centavos,row.monto_centavos]),[
    ['2027-02-15','2027-02-25','150000','10000'],['2027-03-15','2027-03-25','150000','10000'],['2027-04-15','2027-04-26','150000','10000']]);
  // Sin meses disponibles queda una cuota; sin viaje también.
  assert.equal(reincorporation.proposeSchedule({saldo:30000n,hoy:'2027-09-01',viaje:'2027-09-15'}).length,1);
  assert.equal(reincorporation.proposeSchedule({saldo:30000n,hoy:'2027-09-01',viaje:null}).length,1);
  // Nunca más de 23: la cuota de pagos anteriores ocupa una de las 24.
  assert.equal(reincorporation.proposeSchedule({saldo:100000000n,hoy:'2027-01-01',viaje:'2030-09-15'}).length,23);
  assert.throws(()=>reincorporation.proposeSchedule({saldo:30000n,hoy:'2027-02-10',viaje:null,cuotas:24}),/entre 1 y 23/);
  assert.throws(()=>reincorporation.proposeSchedule({saldo:2n,hoy:'2027-02-10',viaje:null,cuotas:3}),/menos cuotas/);
  assert.throws(()=>reincorporation.proposeSchedule({saldo:30000n,hoy:'2027-02-10',viaje:null,segundoDia:15,recargoCentavos:100n}),/posterior/);
});

test('el mes de viaje sale del contrato enlazado aunque el registro no tenga año',async()=>{
  const pool=await crearPoolLocal();
  db.__test.setPool(pool);
  try {
    await seedStudentDemo(pool);
    const {rows:[pax]}=await pool.query('select pasajero_id as id,contrato_id from cuentas_pasajeros_vigentes limit 1');
    await pool.query("update viajes set fecha_salida=null,destino='Bariloche 2027'");
    const registro={id:randomUUID(),contratoId:pax.contrato_id,anio:null,escaneado:false};
    let revision=0;
    const viaje=async(cambios,anioViaje)=>{
      await pool.query('update viajes set anio=$1',[anioViaje]);
      revision=(await registry.save({...registro,...cambios,revision},'admin')).registro.revision;
      return (await reincorporation.read(pax.id,{role:'admin'})).contexto.viaje;
    };
    assert.equal(await viaje({mes:9,mesTexto:'septiembre u octubre'},2028),'2028-09-01');
    assert.equal(await viaje({mes:9,mesTexto:'septiembre u octubre'},null),'2027-09-01','sin año en el viaje se lee del destino');
    for(const [mesTexto,mes] of [['septiembre u octubre','09'],['SEP/OCT','09'],['SET-OCT','09'],['fines de Agosto','08']]) {
      assert.equal(await viaje({mes:null,mesTexto},2027),`2027-${mes}-01`,mesTexto);
    }
    assert.equal(await viaje({mes:null,mesTexto:'a definir'},2027),null);
    await pool.query("update viajes set destino='Bariloche'");
    assert.equal(await viaje({mes:9,mesTexto:''},null),null,'sin año no se inventa la fecha');
  } finally { await pool.close(); }
});

test('graban Administrador y los perfiles Total, Caja y Administración; Atención y los demás no',()=>{
  assert.equal(reincorporation.canRecord({role:'admin'}),true);
  for(const role of ['atencion','atencion_turismo','caja','agencia','vendedor','operaciones',undefined]) assert.equal(reincorporation.canRecord({role}),false,String(role));
  // Un perfil de puesto llega con el rol traducido y el propio en «perfil».
  for(const session of [{role:'admin',perfil:'total'},{role:'admin',perfil:'tesoreria'},{role:'atencion',perfil:'administracion'}]) {
    assert.equal(reincorporation.canRecord(session),true,session.perfil);
  }
  assert.equal(reincorporation.canRecord({role:'agencia',perfil:'administracion'}),false,'solo con el rol que le toca a la pantalla');
});

test('reincorporar al precio vigente conserva cuotas y cobros, deja auditoría y respeta permisos',async()=>{
  const pool=await crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  try {
    await seedStudentDemo(pool);
    const {rows:[payment]}=await pool.query("select id,pasajero_id from pagos_manuales where monto_centavos=67500000 limit 1");
    const id=payment.pasajero_id;
    const before=await accounts.summary(id);
    const contract=before.cuenta.contrato_id;
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const base='http://127.0.0.1:'+server.address().port;
    const login=async(username,password)=>(await fetch(base+'/api/admin/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({username,password})})).headers.get('set-cookie').split(';')[0];
    const admin=await login('admin',process.env.EAA_ADMIN_PASSWORD);
    // Administración hace el trámite; llega a esta pantalla con el rol interno de Atención.
    await pool.query("update admin_usuarios set perfil_asignado='administracion' where username='agente1'");
    const office=await login('agente1',process.env.EAA_AGENTE1_PASSWORD);
    const cashier=await login('agente2',process.env.EAA_AGENTE2_PASSWORD);
    const agency=await login('agente3',process.env.EAA_AGENTE3_PASSWORD);
    const path='/api/admin/atencion/pasajeros/'+id+'/reincorporaciones';
    const call=(cookie,suffix='',body)=>fetch(base+path+suffix,body
      ?{method:'POST',headers:{Origin:base,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(body)}
      :{headers:{Cookie:cookie}});
    const json=async(response,status)=>{const data=await response.json();assert.equal(response.status,status,JSON.stringify(data));return data;};

    // Sin precio cargado se escribe a mano.
    const empty=await json(await call(office),200);
    assert.equal(empty.puedeGrabar,true);
    assert.equal(empty.contexto.precio,null);
    await json(await call(office,'/simulacion'),400);
    const manual=await json(await call(office,'/simulacion?monto=1600000&cuotas=2'),200);
    assert.equal(manual.monto_origen,'manual');
    assert.equal(manual.saldo_centavos,'92500000');

    const registroId=randomUUID();
    await registry.save({id:registroId,revision:0,contratoId:contract,anio:2027,mes:9,escaneado:false},'admin');
    await registry.savePrices(registroId,{revision:0,tramos:[{desde:'2020-01-01',monto:'1600000'},{desde:'2099-01-01',monto:'9999999'}]},'admin');

    assert.equal((await json(await call(office),200)).contexto.viaje,'2027-09-15','la salida asignada manda sobre el mes del registro');

    // Caja y Agencia ni siquiera entran a Atención.
    for(const cookie of [cashier,agency]) {
      assert.equal((await call(cookie)).status,403);
      assert.equal((await call(cookie,'/simulacion')).status,403);
      assert.equal((await call(cookie,'',{id:randomUUID()})).status,403);
    }

    const simulation=await json(await call(office,'/simulacion?cuotas=4&segundoDia=25&recargo=100'),200);
    assert.equal(simulation.monto_origen,'tramo');
    assert.equal(simulation.monto_vigente_centavos,'160000000','el tramo futuro todavía no rige y el monto a mano se ignora');
    assert.equal(simulation.pagado_centavos,'67500000');
    assert.equal(simulation.saldo_centavos,'92500000');
    assert.equal(simulation.cuotas.length,4);
    assert.equal((await pool.query('select count(*)::int as n from cuentas_pasajeros where pasajero_id=$1',[id])).rows[0].n,1,'simular no graba');

    const rows=simulation.cuotas.map(row=>({vencimiento:row.vencimiento,monto:String(Number(row.monto_centavos)/100),
      segundoVencimiento:row.segundo_vencimiento,recargoSegundo:String(Number(row.recargo_segundo_centavos)/100)}));
    const input={id:randomUUID(),motivo:'La familia vuelve a pagar',confirmada:true,huella:simulation.huella,cuotas:rows};
    await json(await call(office,'',{...input,motivo:' '}),400);
    await json(await call(office,'',{...input,confirmada:false}),400);
    await json(await call(office,'',{...input,huella:'otra'}),409);
    await json(await call(office,'',{...input,cuotas:[{...rows[0],monto:'1'},...rows.slice(1)]}),400);
    await json(await call(office,'',{...input,cuotas:[{...rows[0],vencimiento:'2020-01-15',segundoVencimiento:'',recargoSegundo:''},...rows.slice(1)]}),400);
    await json(await call(office,'',{...input,cuotas:[]}),400);

    const oldQuotas=(await pool.query('select * from cuotas_pasajeros where cuenta_id=$1 order by numero',[before.cuenta.id])).rows;
    const oldPayments=(await pool.query('select * from pagos_manuales where pasajero_id=$1 order by id',[id])).rows;
    const oldAllocations=(await pool.query('select * from imputaciones_pagos order by id')).rows;

    const both=await Promise.all([call(office,'',input),call(office,'',input)]);
    assert.deepEqual(both.map(response=>response.status).sort(),[200,201],await both[0].clone().text()+await both[1].clone().text());
    await json(await call(office,'',{...input,motivo:'Otro motivo distinto'}),409);

    const after=await accounts.summary(id);
    assert.equal(after.cuenta.revision_cuenta,2);
    assert.equal(after.cuenta.total_centavos,'160000000');
    assert.equal(after.cuenta.plan_id,before.cuenta.plan_id);
    assert.equal(after.pagado_centavos,'67500000');
    assert.equal(after.saldo_centavos,'92500000');
    assert.equal(after.sin_imputar_centavos,'0');
    assert.equal(after.cuotas.length,5);
    assert.deepEqual([after.cuotas[0].concepto,after.cuotas[0].monto_centavos,after.cuotas[0].estado],['Pagos anteriores','67500000','pagada']);
    assert.equal(after.cuotas[1].recargo_segundo_centavos,'10000');
    assert.equal(after.cuotas.slice(1).reduce((sum,row)=>sum+BigInt(row.monto_centavos),0n),92500000n);
    assert.deepEqual((await pool.query('select * from cuotas_pasajeros where cuenta_id=$1 order by numero',[before.cuenta.id])).rows,oldQuotas,'las cuotas anteriores no cambian');
    assert.deepEqual((await pool.query('select * from pagos_manuales where pasajero_id=$1 order by id',[id])).rows,oldPayments,'los cobros no cambian');
    assert.deepEqual((await pool.query('select * from imputaciones_pagos order by id')).rows,oldAllocations,'las imputaciones no cambian');

    const receipt=await ledger.receipt(payment.id);
    await assert.rejects(ledger.annul(payment.id,{version:receipt._version,motivo:'Corrección ficticia'},'admin'),/reincorporación/);
    const newPayment=await ledger.create({id:randomUUID(),pasajeroId:id,fecha:after.cuotas[1].vencimiento.slice(0,8)+'10',medio:'efectivo',monto:'50',concepto:'Cobro posterior ficticio'},'admin');
    await assert.rejects(accounts.allocate({id:randomUUID(),pagoId:newPayment.pago.id,cuotaId:oldQuotas[0].id,monto:'50'},'admin'),/cuota vigente/);
    assert.equal((await accounts.allocate({id:randomUUID(),pagoId:newPayment.pago.id,cuotaId:after.cuotas[1].id,monto:'50'},'admin')).creada,true);

    const history=await json(await call(admin),200);
    assert.equal(history.historial.length,1);
    assert.deepEqual([history.historial[0].motivo,history.historial[0].actor,history.historial[0].monto_origen,history.historial[0].revision_cuenta],
      ['La familia vuelve a pagar','agente1','tramo',2]);
    const {rows:[event]}=await pool.query("select * from eventos_administrativos where entidad='reincorporacion' and entidad_id=$1",[input.id]);
    assert.equal(event.actor_username,'agente1');
    assert.equal(event.detalle.motivo,'La familia vuelve a pagar');
    assert.equal(event.detalle.saldo_centavos,'92500000');
    assert.equal(event.detalle.pasajero_id,id);
    assert.equal(event.detalle.cuotas.length,5);
    await assert.rejects(pool.query('update reincorporaciones set motivo=$1',['adulterado']));
    await assert.rejects(pool.query('delete from reincorporaciones'));
    const audit=await require('../lib/admin-audit').list(new URLSearchParams({entidad:'reincorporacion'}));
    assert.match(audit.eventos[0].resumen,/La familia vuelve a pagar/);

    // Una segunda reincorporación arrastra también el cobro posterior; el precio ya pagado no sirve.
    await registry.savePrices(registroId,{revision:1,tramos:[{desde:'2020-01-01',monto:'500000'}]},'admin');
    await json(await call(admin,'/simulacion'),409);
    await registry.savePrices(registroId,{revision:2,tramos:[{desde:'2020-01-01',monto:'1700000'}]},'admin');
    const second=await json(await call(admin,'/simulacion?cuotas=1'),200);
    assert.equal(second.pagado_centavos,'67505000');
    // Si cambia el precio entre la simulación y el grabado, se rechaza.
    await registry.savePrices(registroId,{revision:3,tramos:[{desde:'2020-01-01',monto:'1800000'}]},'admin');
    await json(await call(admin,'',{id:randomUUID(),motivo:'Segunda vuelta',confirmada:true,huella:second.huella,
      cuotas:[{vencimiento:second.cuotas[0].vencimiento,monto:String(Number(second.saldo_centavos)/100)}]}),409);
    const third=await json(await call(admin,'/simulacion?cuotas=1'),200);
    await json(await call(admin,'',{id:randomUUID(),motivo:'Segunda vuelta',confirmada:true,huella:third.huella,
      cuotas:[{vencimiento:third.cuotas[0].vencimiento,monto:String(Number(third.saldo_centavos)/100)}]}),201);
    const latest=await accounts.summary(id);
    assert.equal(latest.cuenta.revision_cuenta,3);
    assert.equal(latest.pagado_centavos,'67505000');
    assert.equal(latest.saldo_centavos,String(180000000n-67505000n));
    assert.equal(latest.sin_imputar_centavos,'0');

    // Con una refinanciación abierta o el pasajero de baja no se puede.
    await require('../lib/student-refinancing').create(id,{id:randomUUID(),motivo:'Pide otro plan'},'admin');
    await json(await call(admin,'/simulacion'),409);
    const {rows:[other]}=await pool.query('select pasajero_id as id from cuentas_pasajeros where pasajero_id<>$1 limit 1',[id]);
    await require('../lib/student-withdrawals').open(other.id,{id:randomUUID(),canal:'presencial',motivo:'Pide la baja'},'admin');
    await assert.rejects(reincorporation.simulate(other.id,new URLSearchParams()),/solicitud de baja/);
  } finally {
    await new Promise(resolve=>server.close(resolve));
    await pool.end?.();
  }
});

test('reincorporar a quien está en mora deja la chequera nueva al día, sin rehabilitación',async()=>{
  const pool=await crearPoolLocal();
  db.__test.setPool(pool);
  try {
    await seedStudentDemo(pool,{withDelinquency:true});
    const {rows}=await pool.query('select pasajero_id as id from cuentas_pasajeros order by pasajero_id');
    let id,mora;
    for(const row of rows) {
      mora=(await accounts.summary(row.id)).mora?.estado;
      if(mora==='suspendido') { id=row.id; break; }
    }
    assert.ok(id,'la demostración trae un pasajero suspendido');
    const simulation=await reincorporation.simulate(id,new URLSearchParams({monto:'1600000',cuotas:'1'}));
    await reincorporation.record(id,{id:randomUUID(),motivo:'Vuelve después de la mora',confirmada:true,monto:'1600000',
      huella:simulation.huella,cuotas:[{vencimiento:simulation.cuotas[0].vencimiento,
        monto:String(Number(simulation.saldo_centavos)/100)}]},'admin');
    assert.equal((await accounts.summary(id)).mora.estado,'al_dia');
    const {rows:[event]}=await pool.query("select detalle from eventos_administrativos where entidad='reincorporacion'");
    assert.equal(event.detalle.mora_anterior,'suspendido');
    assert.equal((await pool.query('select count(*)::int as n from rehabilitaciones_viaje where pasajero_id=$1',[id])).rows[0].n,0);
  } finally { await pool.end?.(); }
});

test('los perfiles Total, Caja y Administración graban desde su sesión real',async()=>{
  const pool=await crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  try {
    await seedStudentDemo(pool);
    const {rows:[contract]}=await pool.query('select contrato_id as id,pasajero_id from cuentas_pasajeros limit 1');
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const base='http://127.0.0.1:'+server.address().port;
    const send=(path,cookie,body)=>fetch(base+path,{method:body?'POST':'GET',headers:{Origin:base,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},
      ...(body?{body:JSON.stringify(body)}:{})});
    const login=async(username,password)=>(await send('/api/admin/login',null,{username,password})).headers.get('set-cookie').split(';')[0];
    const admin=await login('admin',process.env.EAA_ADMIN_PASSWORD);
    const assign=async(username,perfil)=>{
      const {cuentas}=await (await send('/api/admin/usuarios',admin)).json();
      const row=cuentas.find(account=>account.usuario===username);
      assert.equal((await send('/api/admin/usuarios/'+username,admin,{nombre:row.nombre,activo:true,version:row.version,perfil})).status,200,perfil);
      return login(username,process.env['EAA_'+username.toUpperCase()+'_PASSWORD']);
    };
    const profiles={total:await assign('agente1','total'),tesoreria:await assign('agente2','tesoreria'),administracion:await assign('agente3','administracion')};
    const path='/api/admin/atencion/pasajeros/'+contract.pasajero_id;
    const results={};
    for(const [perfil,cookie] of Object.entries(profiles)) {
      const read=await (await send(path+'/reincorporaciones',cookie)).json();
      assert.equal(read.puedeGrabar,true,perfil);
      const simulation=await send(path+'/reincorporaciones/simulacion?monto=9000000&cuotas=2',cookie);
      assert.equal(simulation.status,200,perfil);
      results[perfil]=await simulation.json();
    }
    // Administración ve la cuenta del pasajero (precio, pagado, cuotas) y graba, con su nombre en la auditoría.
    assert.equal((await send(path,profiles.administracion)).status,200);
    const quotas=results.administracion.cuotas.map(row=>({vencimiento:row.vencimiento,monto:String(Number(row.monto_centavos)/100)}));
    const record=await send(path+'/reincorporaciones',profiles.administracion,{id:randomUUID(),motivo:'La familia vuelve a pagar',confirmada:true,
      monto:'9000000',huella:results.administracion.huella,cuotas:quotas});
    assert.equal(record.status,201,await record.clone().text());
    const {rows:[event]}=await pool.query("select actor_username from eventos_administrativos where entidad='reincorporacion'");
    assert.equal(event.actor_username,'agente3');
    // Grabar no le abre los totales de plata: la cartera sigue cerrada para Administración.
    assert.equal((await send('/api/admin/finanzas/cartera',profiles.administracion)).status,403);
  } finally {
    await new Promise(resolve=>server.close(resolve));
    await pool.end?.();
  }
});
