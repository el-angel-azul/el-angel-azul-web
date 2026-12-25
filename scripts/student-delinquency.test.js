const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria'});
const db = require('../lib/db');
const delinquency = require('../lib/student-delinquency');
const accounts = require('../lib/student-accounts');
const benefits = require('../lib/student-benefits');
const ledger = require('../lib/payments-ledger');
const academic = require('../lib/academic');
const attention = require('../lib/attention');
const portal = require('../lib/passenger-portal');
const {crearPoolLocal} = require('./helpers/pglite-pool');

test('la mora espera diez días hábiles, conserva la inscripción y requiere rehabilitación de Caja',async()=>{
  const pool = process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('./helpers/postgres-local').crearPostgresLocal() : await crearPoolLocal();
  db.__test.setPool(pool);
  try {
    const row = async (sql,params)=> (await pool.query(sql,params)).rows[0];
    const school = await row("insert into colegios(nombre) values('Colegio ficticio mora') returning id");
    const trip = await row("insert into viajes(categoria,destino,titulo) values('estudiantil','Prueba','Viaje ficticio') returning id");
    const group = await row("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5','A') returning id",[trip.id,school.id]);
    const contract = await row("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,'MORA-TEST','activo') returning id",[trip.id,group.id]);
    const plan = await row("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan ficticio',1) returning id",[contract.id]);
    const departure = await row("insert into contingentes(viaje_id,nombre,fecha_salida,fecha_regreso) values($1,'Salida ficticia','2027-07-10','2027-07-17') returning id",[trip.id]);
    await pool.query('insert into contingente_grupos(contingente_id,grupo_id,viaje_id) values($1,$2,$3)',[departure.id,group.id,trip.id]);
    const inspectDeparture = async () => (await academic.departureControl(departure.id,new URLSearchParams())).pasajeros;
    const [entry] = await accounts.plans();
    const configured = await accounts.configure(plan.id,{version:entry.version,planVersion:entry.planVersion,moneda:'ARS',
      total:'100',cuotas:[{concepto:'Cuota 1',vencimiento:'2024-06-03',monto:'100',
        segundoVencimiento:'2024-06-18',recargoSegundo:'20'}]},'admin');
    const pax = [];
    for (const num of ['99000100','99000101']) {
      const person = await row('insert into personas(nombre,numero_documento) values($1,$2) returning id',['Pasajero ficticio',num]);
      const passenger = await row(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado)
        values($1,$2,$3,$4,$5,'activo') returning id`,[person.id,trip.id,group.id,contract.id,plan.id]);
      await accounts.confirm(passenger.id,{planId:plan.id,version:configured.version,planVersion:configured.planVersion},'admin');
      await pool.query("update pasajeros set contingente_id=$1, documentacion_estado='completa', ficha_medica_estado='cargada' where id=$2",[departure.id,passenger.id]);
      pax.push(passenger.id);
    }
    const rawAccounts=(await pool.query('select * from cuentas_pasajeros_vigentes where pasajero_id=any($1::uuid[])',[pax])).rows;
    let preloadQueries=0;
    const preloaded=await accounts.loadAccountBalances({query(sql,args){preloadQueries++;return pool.query(sql,args);}},rawAccounts);
    assert.equal(preloadQueries,2);
    const empty=await accounts.loadAccountBalances({query(){assert.fail('Un lote vacío no consulta la base.');}},[]);
    assert.equal(empty.quotasByAccount.size,0);assert.equal(empty.paidByAccount.size,0);
    for(const account of rawAccounts) {
      const loaded=await accounts.summaryWithClient(pool,account.pasajero_id,'2024-06-19',{precarga:{
        pasajero:{id:account.pasajero_id,contrato_id:contract.id,estado:'activo'},cuenta:account,
        cuotas:preloaded.quotasByAccount.get(account.id)||[],pagado:preloaded.paidByAccount.get(account.id)||'0'
      }});
      // En un lote no se consulta el total de recargos cobrados.
      assert.deepEqual(loaded,{...await accounts.summary(account.pasajero_id,'2024-06-19'),recargos_centavos:null});
    }
    const financialSnapshot=async()=> (await pool.query(`select
      (select count(*)::int from cuotas_pasajeros) as cuotas,
      (select count(*)::int from pagos_manuales) as cobros,
      (select count(*)::int from imputaciones_pagos) as imputaciones,
      (select count(*)::int from eventos_administrativos) as eventos`)).rows[0];
    const beforeSimulation=await financialSnapshot();
    assert.deepEqual(await accounts.simulateGroupSecondDue(contract.id,'2024-06-15'),{
      cuotas_con_recargo:0,principal_centavos:'20000',recargo_centavos:'0',pendiente_proyectado_centavos:'20000'
    });
    assert.deepEqual(await accounts.simulateGroupSecondDue(contract.id,'2024-06-16'),{
      cuotas_con_recargo:2,principal_centavos:'20000',recargo_centavos:'4000',pendiente_proyectado_centavos:'24000'
    });
    await assert.rejects(accounts.simulateGroupSecondDue(contract.id,'2024-02-30'),error=>error.statusCode===400);
    await assert.rejects(accounts.simulateGroupSecondDue(randomUUID(),'2024-06-18'),error=>error.statusCode===404);
    assert.deepEqual(await financialSnapshot(),beforeSimulation);
    assert.deepEqual((await accounts.summary(pax[0],'2024-06-19')).mora,{
      estado:'sin_regla',vencido_centavos:'10000',proxima_suspension:null
    });
    assert.equal((await attention.overview()).cuentas_con_vencidas,2);
    await pool.query("update pasajeros set estado='pendiente' where id=$1",[pax[1]]);
    assert.equal((await attention.overview()).cuentas_con_vencidas,1);
    await pool.query("update pasajeros set estado='activo' where id=$1",[pax[1]]);
    const withoutCalendar=await delinquency.calendarOverview(contract.id);
    assert.equal(withoutCalendar.vencido_mas_antiguo_sin_cobertura,'2024-06-03');
    assert.equal(withoutCalendar.proximo_vencimiento_sin_cobertura,null);
    const beforePolicy=(await inspectDeparture()).find(row=>row.id===pax[0]);
    assert.equal(beforePolicy.control,'requiere_revision');
    assert.equal(beforePolicy.estado_financiero,'sin_regla');
    assert.ok(beforePolicy.motivos_control.includes('sin_regla_mora'));
    assert.equal(beforePolicy.motivos_control.includes('caja'),false);
    const settings={vigenteDesde:'2024-06-01',calendarioHasta:'2024-12-31',diasHabiles:10,feriados:['2024-06-10']};
    process.env.EAA_MORA_HISTORIAL_AUTOMATICO='true';
    try {
      await delinquency.configure(contract.id,settings,'admin');
    } finally {
      delete process.env.EAA_MORA_HISTORIAL_AUTOMATICO;
    }
    const {rows:calendarHistory}=await pool.query('select estado from historial_estados_mora where pasajero_id=$1 order by id',[pax[0]]);
    assert.deepEqual(calendarHistory.map(row=>row.estado),['sin_regla','suspendido']);
    await pool.query('delete from historial_estados_mora');

    assert.equal((await delinquency.calendarOverview(contract.id)).vencido_mas_antiguo_sin_cobertura,null);
    await assert.rejects(delinquency.configure(contract.id,settings,'admin'),e=>e.statusCode===409);
    const warning=(await accounts.summary(pax[0],'2024-06-18')).mora;
    assert.equal(warning.estado,'cuotas_vencidas');
    assert.equal(warning.proxima_suspension,'2024-06-19');
    const upcoming=new URLSearchParams({contrato:contract.id,estado:'proxima'});
    const beforeSuspension=await attention.delinquencyQueue(upcoming,{today:'2024-06-18'});
    assert.equal(beforeSuspension.rows.find(row=>row.id===pax[0]).proxima_suspension,'2024-06-19');
    assert.equal((await attention.delinquencyQueue(upcoming,{today:'2024-06-19'})).rows.some(row=>row.id===pax[0]),false);
    const suspended=await accounts.summary(pax[0],'2024-06-19');
    assert.equal(suspended.mora.estado,'suspendido');
    assert.equal(suspended.cuenta.total_centavos,'10000');
    assert.equal(suspended.saldo_centavos,'10000');
    const passengerAssignment=()=>row('select plan_pago_id,contrato_id,contingente_id,estado from pasajeros where id=$1',[pax[0]]);
    const assignment={plan_pago_id:plan.id,contrato_id:contract.id,contingente_id:departure.id,estado:'activo'};
    assert.deepEqual(await passengerAssignment(),assignment);
    await benefits.configure(contract.id,{revision:0,cadaPasajeros:1,diasControl:60,porcentajeGrupal:0,
      pagoTotal:false,puntualidad:false,sinAtrasos:false,referencia:'Regla ficticia de prueba'},'admin');
    let ruleReads=0;
    const benefitQuotaReads=[];
    db.__test.setPool({...pool,async connect(){
      const client=await pool.connect();
      return {...client,query(sql,params){
        if (sql.includes('from reglas_mora_contrato')) ruleReads++;
        if (sql.includes('as imputado_centavos')) benefitQuotaReads.push(params[0]);
        return client.query(sql,params);
      }};
    }});
    const benefitsSummary=await benefits.read(contract.id);
    assert.equal(benefitsSummary.proyeccion.fuera_de_plan,2);
    assert.equal(benefitsSummary.proyeccion.elegibles,2);
    assert.deepEqual(new Set(benefitsSummary.fueraDePlan.map(row=>row.id)),new Set(pax));
    assert.ok(benefitsSummary.fueraDePlan.every(row=>row.estado==='suspendido'));
    assert.equal(benefitQuotaReads.length,1);
    assert.equal(benefitQuotaReads[0].length,2);
    assert.equal(ruleReads,1);
    ruleReads=0;
    const controls=await inspectDeparture();
    assert.equal(controls.length,2);
    assert.equal(controls.find(row=>row.id===pax[0]).control,'bloqueado');
    assert.equal(ruleReads,1);
    ruleReads=0;
    const queueForContract=await attention.delinquencyQueue(new URLSearchParams({contrato:contract.id}));
    db.__test.setPool(pool);
    assert.deepEqual(new Set(queueForContract.rows.map(row=>row.id)),new Set(pax));
    assert.equal(ruleReads,1);
    await attention.addNote('pasajeros',pax[0],{id:randomUUID(),texto:'Seguimiento presencial ficticio'},'admin');
    const queue=async (query='')=>(await attention.delinquencyQueue(new URLSearchParams({q:query}))).rows;
    const listed=(await queue('99000100'))[0];
    assert.equal(listed.id,pax[0]);
    assert.equal(listed.estado_mora,'suspendido');
    assert.equal(listed.ultimo_incumplimiento,'2024-06-19');
    assert.equal(listed.vencido_centavos,'10000');
    assert.ok(listed.ultimo_seguimiento);
    assert.equal(Object.hasOwn(listed,'documento'),false);
    assert.equal((await queue('99000101')).some(row=>row.id===pax[0]),false);
    const identity = await row('insert into portal_identidades(persona_id) select persona_id from pasajeros where id=$1 returning id',[pax[0]]);
    assert.equal((await portal.account(identity,pax[0])).mora.estado,'suspendido');
    await assert.rejects(portal.account(identity,pax[1]),error=>error.statusCode===404);


    assert.equal((await row('select estado from pasajeros where id=$1',[pax[0]])).estado,'activo');

    // Transferidos hasta el 15: sin recargo, para medir solo la mora, que mira la fecha del cobro.
    const pay = async (id,date,amount='100')=>{
      const {pago} = await ledger.create({id:randomUUID(),pasajeroId:id,fecha:date,monto:amount,medio:'transferencia',
        fechaTransferencia:date<'2024-06-15'?date:'2024-06-15',concepto:'Cobro ficticio'},'admin');
      return pago;
    };
    const allocate = async (id,payment,amount='100')=>{
      const {cuotas} = await accounts.summary(id);
      await accounts.allocate({id:randomUUID(),pagoId:payment.id,cuotaId:cuotas[0].id,monto:amount},'admin');
    };
    const late = await pay(pax[0],'2024-06-20','40');
    await allocate(pax[0],late,'40');
    const partlyPaid=await accounts.summary(pax[0],'2024-06-20');
    assert.equal(partlyPaid.cuotas[0].segundo_importe_centavos,'12000');
    assert.equal(partlyPaid.mora.estado,'suspendido');
    assert.equal(partlyPaid.mora.vencido_centavos,'6000');
    await assert.rejects(accounts.rehabilitate(pax[0],{motivo:'Pagó parcialmente en Caja'},'admin'),e=>e.statusCode===409);
    await allocate(pax[0],await pay(pax[0],'2024-06-20','60'),'60');
    const pendingRelease=await accounts.summary(pax[0]);
    assert.equal(pendingRelease.mora.estado,'pendiente_rehabilitacion');
    assert.equal(pendingRelease.cuenta.id,suspended.cuenta.id);
    assert.equal(pendingRelease.cuenta.total_centavos,'10000');
    assert.equal(pendingRelease.saldo_centavos,'0');
    assert.deepEqual(await passengerAssignment(),assignment);
    assert.equal((await inspectDeparture()).find(row=>row.id===pax[0]).control,'bloqueado');
    assert.equal((await queue('99000100'))[0].estado_mora,'pendiente_rehabilitacion');
    assert.equal((await benefits.read(contract.id)).fueraDePlan.find(row=>row.id===pax[0]).estado,'pendiente_rehabilitacion');
    assert.equal((await queue('99000100'))[0].vencido_centavos,'0');

    const concurrent = await Promise.allSettled([0,1].map(()=>accounts.rehabilitate(pax[0],{motivo:'Cuotas vencidas verificadas'},'admin')));
    assert.deepEqual((await benefits.read(contract.id)).fueraDePlan.map(row=>row.id),[pax[1]]);
    assert.equal(concurrent.filter(result=>result.status==='fulfilled').length,1);
    const reinstated=await accounts.summary(pax[0]);
    assert.equal(reinstated.mora.estado,'al_dia');
    assert.equal(reinstated.cuenta.id,suspended.cuenta.id);
    assert.equal(reinstated.cuenta.total_centavos,suspended.cuenta.total_centavos);
    assert.deepEqual(await passengerAssignment(),assignment);
    assert.deepEqual(await queue('99000100'),[]);
    assert.equal((await portal.account(identity,pax[0])).mora.estado,'al_dia');
    assert.equal((await inspectDeparture()).find(row=>row.id===pax[0]).control,'sin_bloqueo_registrado');
    await ledger.annul(late.id,{motivo:'Corrección ficticia',version:late._version},'admin');
    const afterReversal=await accounts.summary(pax[0]);
    assert.equal(afterReversal.mora.estado,'suspendido');
    assert.equal(afterReversal.cuenta.id,suspended.cuenta.id);
    assert.equal(afterReversal.cuenta.total_centavos,'10000');
    assert.equal(afterReversal.saldo_centavos,'4000');
    assert.deepEqual(await passengerAssignment(),assignment);
    assert.equal((await inspectDeparture()).find(row=>row.id===pax[0]).control,'bloqueado');
    await allocate(pax[0],await pay(pax[0],'2024-06-24','40'),'40');
    assert.equal((await accounts.summary(pax[0])).mora.estado,'pendiente_rehabilitacion');
    await accounts.rehabilitate(pax[0],{motivo:'Nueva acreditación comprobada'},'admin');

    const records=(await attention.passenger(pax[0])).rehabilitaciones;
    assert.deepEqual(records.map(({actor,motivo,hasta_incumplimiento})=>({actor,motivo,hasta_incumplimiento})),[
      {actor:'admin',motivo:'Nueva acreditación comprobada',hasta_incumplimiento:'2024-06-19'},
      {actor:'admin',motivo:'Cuotas vencidas verificadas',hasta_incumplimiento:'2024-06-19'}
    ]);
    assert.deepEqual((await attention.passenger(pax[1])).rehabilitaciones,[]);
    await allocate(pax[1],await pay(pax[1],'2024-06-18'));
    assert.equal((await accounts.summary(pax[1])).mora.estado,'al_dia');
    // CR-2: cobros fechados en 2024 e imputados hoy cambiaron suspensiones ya ocurridas; quedan en el historial
    // aunque la observación automática esté apagada. La de pax[1] se levantó sin rehabilitación.
    const retroactive=(await pool.query('select pasajero_id,estado from historial_estados_mora order by id')).rows;
    assert.deepEqual(retroactive.filter(item=>item.pasajero_id===pax[0]).map(item=>item.estado),
      ['suspendido','pendiente_rehabilitacion','suspendido','pendiente_rehabilitacion']);
    assert.deepEqual(retroactive.filter(item=>item.pasajero_id===pax[1]).map(item=>item.estado),['suspendido','al_dia']);
    await pool.query('delete from historial_estados_mora');
    await require('../lib/contract-information').save(contract.id,{revision:0,requisitos:['autorizacion'],avisos:[]},'admin');
    const missing = (await inspectDeparture()).find(row=>row.id===pax[1]);
    assert.deepEqual(missing.requisitos,[{tipo:'autorizacion',estado:'faltante'}]);
    assert.equal(missing.control,'requiere_revision');
    const base=(await academic.metadata()).contingentes.find(item=>item.id===departure.id);
    const payload={id:base.id,version:base._version,viajeId:base.viaje_id,nombre:base.nombre,activo:true};
    await assert.rejects(academic.save('contingentes',{...payload,capacidad:0},'admin'),e=>e.statusCode===400);
    assert.equal((await academic.save('contingentes',{...payload,capacidad:1},'admin')).registro.capacidad,1);
    const report=await academic.departureDirectory(new URLSearchParams({estado:'todas',q:'Salida ficticia'}));
    assert.deepEqual(report.destinos,[{destino:'Prueba',salidas:1,activos:2}]);
    assert.equal(report.salidas[0].capacidad,1);
    assert.equal(report.salidas[0].activos,2);
    assert.equal(report.salidas[0].pendientes,2);

    const accountScope={contrato_id:contract.id};
    const pastQuota={id:randomUUID(),vencimiento:'2024-06-03',monto_centavos:'10000',
      credito_arrastrado_centavos:'10000',pendiente_centavos:'0'};
    assert.equal((await delinquency.status(pool,{id:randomUUID(),estado:'activo'},accountScope,[pastQuota],'2024-06-19')).estado,'al_dia');
    const uncovered={...pastQuota,vencimiento:'2024-05-15',pendiente_centavos:'10000',credito_arrastrado_centavos:'0'};
    assert.equal((await delinquency.status(pool,{id:randomUUID(),estado:'activo'},accountScope,[uncovered],'2024-06-19')).estado,'sin_regla');

    const yearEnd={...uncovered,vencimiento:'2024-12-30'};
    const active={id:randomUUID(),estado:'activo'};
    assert.equal((await delinquency.status(pool,active,accountScope,[yearEnd],'2025-01-15')).estado,'calendario_incompleto');
    await delinquency.configure(contract.id,{
      vigenteDesde:'2025-01-01',calendarioHasta:'2025-12-31',diasHabiles:30,feriados:['2025-01-01']
    },'admin');
    const continued=await delinquency.status(pool,active,accountScope,[yearEnd],'2025-01-15');
    assert.equal(continued.estado,'suspendido');
    assert.equal(continued.ultimo_incumplimiento,'2025-01-15');

    const longWeekend={
      vigente_desde:'2024-06-01',calendario_hasta:'2024-06-30',dias_habiles:10,
      feriados:['2024-06-20','2024-06-21']
    };
    const julyCalendar={
      vigente_desde:'2024-07-01',calendario_hasta:'2024-12-31',dias_habiles:30,feriados:[]
    };
    const graceQuota={...uncovered,vencimiento:'2024-06-19'};
    const holidaysByContract=new Map([[contract.id,[julyCalendar,longWeekend]]]);
    const statusOn=day=>delinquency.status(pool,active,accountScope,[graceQuota],day,holidaysByContract);
    const lastBusinessDay=await statusOn('2024-07-05');
    assert.equal(lastBusinessDay.estado,'cuotas_vencidas');
    assert.equal(lastBusinessDay.proxima_suspension,'2024-07-06');
    const firstSuspendedDay=await statusOn('2024-07-06');
    assert.equal(firstSuspendedDay.estado,'suspendido');
    assert.equal(firstSuspendedDay.ultimo_incumplimiento,'2024-07-06');

    assert.equal(delinquency.startsSuspension('2024-06-03',{dias_habiles:10,calendario_hasta:'2024-06-10',feriados:[]}),null);
    const beforeJob=await accounts.summary(pax[0]);
    const postgres=process.env.EAA_TEST_POSTGRES_LOCAL==='1';
    if(postgres) {
      await pool.query(`create function rechazar_observacion_mora_ficticia() returns trigger language plpgsql as $$
        begin
          if new.pasajero_id::text=tg_argv[0] then raise exception 'Fallo ficticio de historial'; end if;
          return new;
        end $$`);
      await pool.query(`create trigger rechazar_observacion_mora_ficticia before insert on historial_estados_mora
        for each row execute function rechazar_observacion_mora_ficticia('${pax[0]}')`);
      try {
        assert.deepEqual(await accounts.observeDelinquency(),{observados:1,registrados:1,errores:1});
        const {rows:partial}=await pool.query('select pasajero_id from historial_estados_mora');
        assert.deepEqual(partial,[{pasajero_id:pax[1]}]);
      } finally {
        await pool.query('drop trigger rechazar_observacion_mora_ficticia on historial_estados_mora');
      }
    }
    const observations=await Promise.all(Array.from({length:postgres?2:1},()=>accounts.observeDelinquency()));
    assert.ok(observations.every(result=>result.observados===2&&result.errores===0));
    assert.equal(observations.reduce((total,result)=>total+result.registrados,0),postgres?1:2);
    const {rows:registered}=await pool.query(`select pasajero_id,count(*)::int as total
      from historial_estados_mora group by pasajero_id order by pasajero_id`);
    assert.deepEqual(registered,pax.slice().sort().map(pasajero_id=>({pasajero_id,total:1})));
    assert.deepEqual(await accounts.observeDelinquency(),{observados:2,registrados:0,errores:0});
    assert.deepEqual(await accounts.summary(pax[0]),beforeJob);
    await pool.query(`update historial_estados_mora set datos=jsonb_set(datos,'{cuota_incumplimiento}',
      '{"numero":2,"vencimiento":"2024-06-03"}') where pasajero_id=$1`,[pax[0]]);
    assert.equal((await accounts.recordDelinquency(pax[0])).registrado,true);
    assert.equal((await accounts.recordDelinquency(pax[0])).registrado,false);
    const lastIncident=await row("select datos->'cuota_incumplimiento' as cuota from historial_estados_mora where pasajero_id=$1 order by id desc limit 1",[pax[0]]);
    assert.deepEqual(lastIncident.cuota,beforeJob.mora.cuota_incumplimiento??null);
    await pool.query("update pasajeros set estado='pendiente' where id=$1",[pax[0]]);
    assert.deepEqual(await accounts.observeDelinquency(),{observados:2,registrados:1,errores:0});
    assert.deepEqual(await accounts.observeDelinquency(),{observados:1,registrados:0,errores:0});
    const {rows:observed}=await pool.query('select estado from historial_estados_mora where pasajero_id=$1 order by id',[pax[0]]);
    assert.deepEqual(observed.map(row=>row.estado),[beforeJob.mora.estado,beforeJob.mora.estado,'no_activo']);

    // Los cobros después del vencimiento y dentro de la gracia siguen siendo
    // candidatos de la consulta, pero no deben ocupar filas de la bandeja.
    const overdueIds=[];
    for(let index=0;index<23;index++) {
      const person=await row(`insert into personas(nombre,apellido,numero_documento)
        values('Prueba paginación',$1,$2) returning id`,[index<21?'Coincidente':null,String(99000200+index)]);
      const passenger=await row(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado)
        values($1,$2,$3,$4,$5,'activo') returning id`,[person.id,trip.id,group.id,contract.id,plan.id]);
      await accounts.confirm(passenger.id,{planId:plan.id,version:configured.version,planVersion:configured.planVersion},'admin');
      if(index<21) await allocate(passenger.id,await pay(passenger.id,'2024-06-04'));
      else overdueIds.push(passenger.id);
    }
    const batches=[];
    const paymentBatches=[];
    db.__test.setPool({...pool,async connect(){
      const client=await pool.connect();
      return {...client,query(sql,params){
        if(sql.includes('where q.cuenta_id=any')) batches.push(params[0].length);
        if(sql.includes('join pagos_viaje pm')&&sql.includes('group by ca.id')) paymentBatches.push(params[0].length);
        return client.query(sql,params);
      }};
    }});
    try {
      const page=await attention.delinquencyQueue(new URLSearchParams({q:'Prueba paginación'}),{today:'2024-06-20'});
      assert.deepEqual(page.rows.map(row=>row.id),overdueIds.sort());
      assert.equal(page.next,null);
      assert.equal(Object.hasOwn(page.rows[0],'cuenta'),false);
      assert.deepEqual(batches,[20,3]);
      assert.deepEqual(paymentBatches,[20,3]);
    } finally {db.__test.setPool(pool);}
    const limited=new URLSearchParams({q:'Prueba paginación',limite:'1'});
    const firstPage=await attention.delinquencyQueue(limited,{today:'2024-06-20'});
    assert.deepEqual(firstPage.rows.map(row=>row.id),[overdueIds[0]]);
    assert.equal(firstPage.next,1);
    limited.set('offset',String(firstPage.next));
    const lastPage=await attention.delinquencyQueue(limited,{today:'2024-06-20'});
    assert.deepEqual(lastPage.rows.map(row=>row.id),[overdueIds[1]]);
    assert.equal(lastPage.next,null);

  } finally {
    await pool.close();
  }
});

test('una cuota conserva su plazo al continuar en el calendario siguiente',()=>{
  const original={vigente_desde:'2024-06-01',dias_habiles:3,calendario_hasta:'2024-06-30',feriados:[]};
  const next={vigente_desde:'2024-07-01',dias_habiles:10,calendario_hasta:'2024-12-31',feriados:['2024-07-01']};
  assert.equal(delinquency.startsSuspension('2024-06-27',original,[next,original]),'2024-07-04');
  assert.equal(delinquency.startsSuspension('2024-06-27',original,[{...next,vigente_desde:'2024-07-02'},original]),null);
});
