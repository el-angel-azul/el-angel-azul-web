require('./helpers/sin-secretos');
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-ficticio'});
const db=require('../lib/db'),accounts=require('../lib/student-accounts'),benefits=require('../lib/student-benefits');
const ledger=require('../lib/payments-ledger'),delinquency=require('../lib/student-delinquency');

test('Liberados registra el cambio de personas revisadas aunque los totales de mora no cambien',async()=>{
 const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
  ?await require('./helpers/postgres-local').crearPostgresLocal()
  :await require('./helpers/pglite-pool').crearPoolLocal();
 db.__test.setPool(pool);
 try {
  const first=async(sql,params)=>(await pool.query(sql,params)).rows[0];
  const school=await first("insert into colegios(nombre) values('Colegio ficticio control') returning id");
  const trip=await first("insert into viajes(categoria,destino,titulo,fecha_salida) values('estudiantil','Prueba','Viaje ficticio control',(now() at time zone 'America/Argentina/Cordoba')::date+30) returning id");
  const group=await first("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5','A') returning id",[trip.id,school.id]);
  const contract=await first("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,'CONTROL-FICTICIO','activo') returning id",[trip.id,group.id]);
  const plan=await first("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan ficticio',1) returning id",[contract.id]);
  const entry=(await accounts.plans()).find(row=>row.id===plan.id);
  const configured=await accounts.configure(plan.id,{version:entry.version,planVersion:entry.planVersion,moneda:'ARS',total:'100',cuotas:[{concepto:'Cuota ficticia',vencimiento:'2024-06-03',monto:'100'}]},'admin');
  await delinquency.configure(contract.id,{vigenteDesde:'2024-06-01',calendarioHasta:'2030-12-31',diasHabiles:10,feriados:[]},'admin');
  const passengers=[];
  for(const [name,doc] of [['Primera persona','99007101'],['Segunda persona','99007102']]) {
   const person=await first('insert into personas(nombre,numero_documento) values($1,$2) returning id',[name,doc]);
   const passenger=await first("insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado) values($1,$2,$3,$4,$5,'activo') returning id",[person.id,trip.id,group.id,contract.id,plan.id]);
   await accounts.confirm(passenger.id,{planId:plan.id,version:configured.version,planVersion:configured.planVersion},'admin');
   passengers.push(passenger.id);
  }
  const pay=async passengerId=>{
   const {pago}=await ledger.create({id:randomUUID(),pasajeroId:passengerId,fecha:delinquency.todayInCordoba(),monto:'100',medio:'efectivo',concepto:'Cobro ficticio control'},'admin');
   await accounts.allocate({id:randomUUID(),pagoId:pago.id,cuotaId:(await accounts.summary(passengerId)).cuotas[0].id,monto:'100'},'admin');
   return pago;
  };
  const priorPayment=await pay(passengers[1]);
  await benefits.configure(contract.id,{revision:0,cadaPasajeros:1,diasControl:60,porcentajeGrupal:0,pagoTotal:false,puntualidad:false,sinAtrasos:false,referencia:'Regla ficticia control'},'admin');
  const legacy={version:'control-anterior-ficticio',revision:1,control:{al_dia:'2024-06-03',activos:2}};
  const old=await first("insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle) values('contrato_grupal',$1,'observar_liberados','admin',$2::jsonb) returning id",[contract.id,JSON.stringify(legacy)]);
  const before=await benefits.read(contract.id);
  assert.deepEqual(Object.fromEntries(before.fueraDePlan.map(row=>[row.id,row.estado])),{[passengers[0]]:'suspendido',[passengers[1]]:'pendiente_rehabilitacion'});
  assert.equal((await benefits.observe(contract.id,{huella:before.huella},'admin')).creada,true);
  assert.equal((await benefits.observe(contract.id,{huella:before.huella},'admin')).creada,false);
  await ledger.annul(priorPayment.id,{motivo:'Anulación ficticia',version:priorPayment._version},'admin');
  await pay(passengers[0]);
  const after=await benefits.read(contract.id);
  assert.deepEqual(after.proyeccion,before.proyeccion);
  assert.notEqual(after.huella,before.huella);
  assert.deepEqual(Object.fromEntries(after.fueraDePlan.map(row=>[row.id,row.estado])),{[passengers[0]]:'pendiente_rehabilitacion',[passengers[1]]:'suspendido'});
  await assert.rejects(benefits.observe(contract.id,{huella:before.huella},'admin'),error=>error.statusCode===409);
  assert.equal((await benefits.observe(contract.id,{huella:after.huella},'admin')).creada,true,'un intercambio real de estados requiere otro control');
  assert.equal((await benefits.observe(contract.id,{huella:after.huella},'admin')).creada,false);
  const events=(await pool.query("select id,detalle from eventos_administrativos where entidad_id=$1 and accion='observar_liberados' order by id",[contract.id])).rows;
  assert.equal(events.length,3);
  assert.equal(events[0].id,old.id);assert.deepEqual(events[0].detalle,legacy);
  assert.deepEqual(events[1].detalle.control.estadosRevisados,before.fueraDePlan.map(({id,estado})=>[id,estado]).sort());
  assert.deepEqual(events[2].detalle.control.estadosRevisados,after.fueraDePlan.map(({id,estado})=>[id,estado]).sort());
 } finally {await pool.close();}
});
