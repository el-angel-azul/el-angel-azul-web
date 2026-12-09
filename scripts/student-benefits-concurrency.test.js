const test=require('node:test');
const {adulterar}=require('./helpers/adulterar');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'postgres-temporal-ficticio'});
const db=require('../lib/db');
const benefits=require('../lib/student-benefits');
const accounts=require('../lib/student-accounts');
const ledger=require('../lib/payments-ledger');
const refinancing=require('../lib/student-refinancing');
const {seedStudentDemo}=require('./helpers/demo-estudiantil');
const {todayInCordoba}=require('../lib/student-delinquency');

const pesos=value=>`${BigInt(value)/100n}.${String(BigInt(value)%100n).padStart(2,'0')}`;

for(const operation of ['cobro','anulación','imputación','refinanciación','asignación']) {
  test(`Liberados conserva una proyección estable frente a ${operation} concurrente`,{
    skip:process.env.EAA_TEST_POSTGRES_LOCAL!=='1'
  },async()=>{
    const pool=await require('./helpers/postgres-local').crearPostgresLocal();
    db.__test.setPool(pool);
    let releaseProjection;
    let confirmation,mutation,watch;
    const control={finished:false};
    try {
      await seedStudentDemo(pool);
      await adulterar(pool,'update pagos_manuales set fecha=$1',[todayInCordoba()]);
      const {rows:[contract]}=await pool.query("select id,viaje_id from contratos where codigo_contrato='66727'");
      const {rows:[passenger]}=await pool.query("select p.id from pasajeros p join personas pe on pe.id=p.persona_id where pe.numero_documento='45996701'");
      const passengerId=passenger.id;
      await pool.query('update viajes set fecha_salida=$2::date+30 where id=$1',[contract.viaje_id,todayInCordoba()]);
      await benefits.configure(contract.id,{revision:0,cadaPasajeros:1,diasControl:60,porcentajeGrupal:0,
        pagoTotal:operation!=='asignación',puntualidad:false,sinAtrasos:false,referencia:'Regla ficticia autorizada'},'admin');
      const balance=await accounts.summary(passengerId);
      let mutate;
      if(operation==='cobro') {
        mutate=()=>ledger.create({id:randomUUID(),pasajeroId:passengerId,fecha:todayInCordoba(),
          monto:pesos(balance.saldo_centavos),medio:'efectivo',concepto:'Cobro ficticio concurrente'},'admin');
      } else if(operation==='anulación') {
        const {pago}=await ledger.create({id:randomUUID(),pasajeroId:passengerId,fecha:todayInCordoba(),
          monto:pesos(balance.saldo_centavos),medio:'efectivo',concepto:'Cobro ficticio por anular'},'admin');
        mutate=()=>ledger.annul(pago.id,{version:pago._version,motivo:'Anulación ficticia concurrente'},'admin');
      } else if(operation==='imputación') {
        const {pago}=await ledger.create({id:randomUUID(),pasajeroId:passengerId,fecha:todayInCordoba(),
          monto:'10',medio:'efectivo',concepto:'Cobro ficticio para imputar'},'admin');
        const quota=balance.cuotas.find(row=>BigInt(row.pendiente_centavos)>=1000n);
        mutate=()=>accounts.allocate({id:randomUUID(),pagoId:pago.id,cuotaId:quota.id,monto:'10'},'admin');
      } else if(operation==='asignación') {
        mutate=()=>benefits.assign(contract.id,{pasajeroId:passengerId,referencia:'Cupo ficticio durante la confirmación'},'admin');
      } else {
        const id=randomUUID();
        await refinancing.create(passengerId,{id,motivo:'Solicitud ficticia concurrente'},'admin');
        const {oferta}=await refinancing.read(passengerId,{includeOffer:true});
        const plan=oferta.planes.find(row=>row.cuotas===6);
        await refinancing.decide(passengerId,id,{estado:'autorizada',confirmada:true,
          autoridad:'Dueño ficticio',decision:'Cambio de plan ficticio autorizado',planId:plan.id,huella:plan.huella,
          pagadoCentavos:oferta.pagado_centavos,saldoCentavos:oferta.saldo_centavos},'admin');
        mutate=()=>refinancing.apply(passengerId,id,{confirmada:true},'admin');
      }
      const before=await benefits.read(contract.id);
      let projectionRead;
      const reached=new Promise(resolve=>{projectionRead=resolve;});
      const gate=new Promise(resolve=>{releaseProjection=resolve;});
      let intercepted=false;
      db.__test.setPool({...pool,async connect(){
        const client=await pool.connect();
        return {release:()=>client.release(),async query(sql,params){
          const result=await client.query(sql,params);
          if(!intercepted&&typeof sql==='string'&&sql.includes('with pax as (')) {
            intercepted=true;
            projectionRead();
            await gate;
          }
          return result;
        }};
      }});
      confirmation=benefits.confirm(contract.id,{confirmada:true,huella:before.huella},'admin');
      await reached;
      mutation=mutate();
      watch=(async()=>{
        const deadline=Date.now()+5000;
        while(!control.finished&&Date.now()<deadline) {
          const {rows}=await pool.query("select 1 from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid() and wait_event_type='Lock'");
          if(rows.length) return 'bloqueada';
          await new Promise(resolve=>setTimeout(resolve,10));
        }
        return 'sin_bloqueo';
      })();
      const outcome=await Promise.race([mutation.then(()=> 'confirmada'),watch]);
      assert.equal(outcome,'bloqueada','El cambio concurrente debe esperar a que se confirme la proyección leída.');
      releaseProjection();
      const [confirmed]=await Promise.all([confirmation,mutation]);
      assert.equal(confirmed.creada,true);
      assert.equal(confirmed.confirmacion.cantidad,before.proyeccion.cantidad);
      const repeated=await benefits.confirm(contract.id,{confirmada:true,huella:before.huella},'admin');
      assert.equal(repeated.creada,false);
      assert.equal(repeated.confirmacion.id,confirmed.confirmacion.id);
      const {rows:[count]}=await pool.query("select count(*)::int as n from eventos_administrativos where entidad_id=$1 and accion='confirmar_liberados'",[contract.id]);
      assert.equal(count.n,1);
      if(['cobro','anulación'].includes(operation)) {
        const after=await benefits.read(contract.id);
        assert.notEqual(after.proyeccion.cantidad,before.proyeccion.cantidad,JSON.stringify({before:before.proyeccion,after:after.proyeccion}));
      }
    } finally {
      control.finished=true;
      releaseProjection?.();
      await Promise.allSettled([confirmation,mutation,watch].filter(Boolean));
      db.__test.setPool(pool);
      await pool.close();
    }
  });
}

test('una adhesión nueva entre los bloqueos invalida la confirmación y permite volver a consultar',{
  skip:process.env.EAA_TEST_POSTGRES_LOCAL!=='1'
},async()=>{
  const pool=await require('./helpers/postgres-local').crearPostgresLocal();
  db.__test.setPool(pool);
  let releasePassengers,confirmation;
  try {
    await seedStudentDemo(pool);
    const {rows:[passenger]}=await pool.query("select p.* from pasajeros p join contratos c on c.id=p.contrato_id where c.codigo_contrato='66727' and p.estado='activo' limit 1");
    await pool.query('update viajes set fecha_salida=$2::date+30 where id=$1',[passenger.viaje_id,todayInCordoba()]);
    await benefits.configure(passenger.contrato_id,{revision:0,cadaPasajeros:1,diasControl:60,porcentajeGrupal:0,
      pagoTotal:true,puntualidad:false,sinAtrasos:false,referencia:'Regla ficticia autorizada'},'admin');
    const before=await benefits.read(passenger.contrato_id);
    let passengerLockTaken;
    const reached=new Promise(resolve=>{passengerLockTaken=resolve;});
    const gate=new Promise(resolve=>{releasePassengers=resolve;});
    let intercepted=false;
    db.__test.setPool({...pool,async connect(){
      const client=await pool.connect();
      return {release:()=>client.release(),async query(sql,params){
        const result=await client.query(sql,params);
        if(!intercepted&&typeof sql==='string'&&sql.startsWith('select id from pasajeros where contrato_id=')) {
          intercepted=true;
          passengerLockTaken();
          await gate;
        }
        return result;
      }};
    }});
    confirmation=benefits.confirm(passenger.contrato_id,{confirmada:true,huella:before.huella},'admin');
    await reached;
    const {rows:[person]}=await pool.query("insert into personas(numero_documento,nombre) values('99008991','Adhesión ficticia concurrente') returning id");
    await pool.query(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado)
      values($1,$2,$3,$4,$5,'activo')`,[person.id,passenger.viaje_id,passenger.grupo_id,passenger.contrato_id,passenger.plan_pago_id]);
    releasePassengers();
    await assert.rejects(confirmation,error=>error.statusCode===409&&/pasajeros del contrato cambiaron/.test(error.message));
    assert.equal((await pool.query('select count(*)::int as n from confirmaciones_liberados')).rows[0].n,0);
    const current=await benefits.read(passenger.contrato_id);
    assert.equal(current.proyeccion.activos,before.proyeccion.activos+1);
    assert.equal((await benefits.confirm(passenger.contrato_id,{confirmada:true,huella:current.huella},'admin')).creada,true);
  } finally {
    releasePassengers?.();
    if(confirmation) await Promise.allSettled([confirmation]);
    db.__test.setPool(pool);
    await pool.close();
  }
});

test('observar y asignar simultáneamente conservan el orden de bloqueos y sus reintentos',{
  skip:process.env.EAA_TEST_POSTGRES_LOCAL!=='1'
},async()=>{
  const pool=await require('./helpers/postgres-local').crearPostgresLocal();
  db.__test.setPool(pool);
  try {
    await seedStudentDemo(pool);
    const {rows:[passenger]}=await pool.query("select p.id,p.contrato_id,p.viaje_id from pasajeros p join contratos c on c.id=p.contrato_id where c.codigo_contrato='66727' and p.estado='activo' limit 1");
    await pool.query('update viajes set fecha_salida=$2::date+30 where id=$1',[passenger.viaje_id,todayInCordoba()]);
    await benefits.configure(passenger.contrato_id,{revision:0,cadaPasajeros:1,diasControl:60,porcentajeGrupal:0,
      pagoTotal:false,puntualidad:false,sinAtrasos:false,referencia:'Regla ficticia autorizada'},'admin');
    const before=await benefits.read(passenger.contrato_id);
    await benefits.confirm(passenger.contrato_id,{confirmada:true,huella:before.huella},'admin');
    const assignment={pasajeroId:passenger.id,referencia:'Cupo ficticio concurrente'};
    const [firstObservation,firstAssignment,secondObservation,secondAssignment]=await Promise.all([
      benefits.observe(passenger.contrato_id,{huella:before.huella},'admin'),
      benefits.assign(passenger.contrato_id,assignment,'admin'),
      benefits.observe(passenger.contrato_id,{huella:before.huella},'admin'),
      benefits.assign(passenger.contrato_id,assignment,'admin')
    ]);
    assert.deepEqual([firstObservation.creada,secondObservation.creada].sort(),[false,true]);
    assert.deepEqual([firstAssignment.creada,secondAssignment.creada].sort(),[false,true]);
    const {rows:[counts]}=await pool.query(`select
      (select count(*)::int from asignaciones_liberados where contrato_id=$1) as asignaciones,
      (select count(*)::int from eventos_administrativos where entidad_id=$1 and accion='observar_liberados') as observaciones,
      (select count(*)::int from eventos_administrativos where entidad_id=$2 and accion='asignar_liberado') as eventos_asignacion`,
      [passenger.contrato_id,passenger.id]);
    assert.deepEqual(counts,{asignaciones:1,observaciones:1,eventos_asignacion:1});
  } finally {await pool.close();}
});
