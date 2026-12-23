const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-fecha-admin-42',EAA_CAJA_USERS:'agente4',EAA_AGENTE4_PASSWORD:'Prueba-fecha-caja-42'
});
// El registro de la mora retroactiva no depende de la observación automática.
delete process.env.EAA_MORA_HISTORIAL_AUTOMATICO;
const db=require('../lib/db');
const ledger=require('../lib/payments-ledger');
const accounts=require('../lib/student-accounts');
const delinquency=require('../lib/student-delinquency');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {seedStudentDemo}=require('./helpers/demo-estudiantil');
const {createAppServer}=require('../server');

const crearPool=()=>process.env.EAA_TEST_POSTGRES_LOCAL==='1'
  ?require('./helpers/postgres-local').crearPostgresLocal():crearPoolLocal();
const shift=(day,days)=>{
  const date=new Date(day+'T00:00:00Z');
  date.setUTCDate(date.getUTCDate()+days);
  return date.toISOString().slice(0,10);
};

test('la fecha de cobro respeta la modalidad configurada en Pagos y en Caja; solo Administración la cambia y queda auditada',async()=>{
  const pool=await crearPool();
  db.__test.setPool(pool);
  const server=createAppServer();
  try {
    await seedStudentDemo(pool);
    const {pasajero_id:passengerId}=(await pool.query(`select c.pasajero_id from cuentas_pasajeros_vigentes c
      join pasajeros p on p.id=c.pasajero_id where p.estado='activo' order by c.pasajero_id limit 1`)).rows[0];
    const shiftId=randomUUID();
    await pool.query("insert into caja_sesiones(id,abierta_por,inicial) values($1,'agente4','{}')",[shiftId]);
    await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject));
    const origin='http://127.0.0.1:'+server.address().port;
    const login=async(username,password)=>(await fetch(origin+'/api/admin/login',{method:'POST',
      headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({username,password})})).headers.get('set-cookie').split(';')[0];
    const admin=await login('admin',process.env.EAA_ADMIN_PASSWORD);
    const cashier=await login('agente4',process.env.EAA_AGENTE4_PASSWORD);
    const post=(path,cookie,body)=>fetch(origin+path,{method:'POST',
      headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});
    const ruleUrl='/api/admin/configuracion/regla-fecha-cobro';
    const channels={
      pagos:(fecha,id=randomUUID())=>post('/api/admin/pagos',admin,{id,pasajeroId:passengerId,fecha,monto:'1.00',medio:'transferencia',concepto:'Cobro ficticio en Pagos'}),
      caja:(fecha,id=randomUUID())=>post(`/api/admin/caja/pasajeros/${passengerId}/cobrar`,cashier,{id,fecha,monto:'1.00',medio:'efectivo',concepto:'Cobro ficticio en Caja',cajaSesionId:shiftId})
    };
    const expect=async(fecha,status,label)=>{
      for(const [name,pay] of Object.entries(channels)) {
        const response=await pay(fecha);
        const payload=await response.json();
        assert.equal(response.status,status,`${label} en ${name} (${fecha}): ${JSON.stringify(payload)}`);
        if(status===400) assert.match(payload.error,/fecha del cobro/i);
      }
    };
    const today=delinquency.todayInCordoba();

    // Por defecto: solo hoy.
    const initial=await (await fetch(origin+ruleUrl,{headers:{Cookie:admin}})).json();
    assert.equal(initial.regla.modalidad,'solo_hoy');
    assert.equal(initial.regla.dias,null);
    await expect(today,201,'solo hoy acepta hoy');
    await expect(shift(today,-1),400,'solo hoy rechaza ayer');
    await expect(shift(today,1),400,'solo hoy rechaza mañana');

    // Solo Administración consulta y cambia la regla.
    assert.equal((await fetch(origin+ruleUrl)).status,401);
    assert.equal((await post(ruleUrl,null,{modalidad:'dias_atras',dias:3})).status,401);
    assert.equal((await fetch(origin+ruleUrl,{headers:{Cookie:cashier}})).status,403);
    assert.equal((await post(ruleUrl,cashier,{modalidad:'dias_atras',dias:3})).status,403);

    // Límites y combinaciones inválidas.
    for(const body of [{},{modalidad:'otra'},{modalidad:'dias_atras'},{modalidad:'dias_atras',dias:0},{modalidad:'dias_atras',dias:91},
      {modalidad:'dias_atras',dias:'5'},{modalidad:'dias_atras',dias:2.5},{modalidad:'fecha_futura',dias:null},{modalidad:'solo_hoy',dias:3}]) {
      const response=await post(ruleUrl,admin,body);
      assert.equal(response.status,400,JSON.stringify(body));
      assert.match((await response.json()).error,/modalidad/i);
    }
    const audits=async()=>(await pool.query(`select actor_username,detalle from eventos_administrativos
      where entidad='regla_fecha_cobro' and accion='configurar_fecha_cobro' order by id`)).rows;
    assert.deepEqual(await audits(),[],'los rechazos no se auditan como cambios');

    // Hasta N días atrás.
    let response=await post(ruleUrl,admin,{modalidad:'dias_atras',dias:3});
    assert.equal(response.status,200);
    assert.deepEqual((await response.json()).regla,{modalidad:'dias_atras',dias:3});
    await expect(shift(today,-3),201,'acepta el límite de días atrás');
    await expect(today,201,'acepta hoy');
    await expect(shift(today,-4),400,'rechaza más allá del límite');
    await expect(shift(today,1),400,'no admite fecha futura');
    const backdatedId=randomUUID();
    assert.equal((await channels.pagos(shift(today,-2),backdatedId)).status,201);

    // Permite fecha futura, hasta N días adelante.
    response=await post(ruleUrl,admin,{modalidad:'fecha_futura',dias:90});
    assert.equal(response.status,200);
    await expect(shift(today,90),201,'acepta el límite futuro');
    await expect(today,201,'acepta hoy');
    await expect(shift(today,91),400,'rechaza más allá del límite futuro');
    await expect(shift(today,-1),400,'no admite fecha pasada');
    // Un reintento del mismo cobro ya guardado no se rechaza aunque la regla haya cambiado.
    assert.equal((await channels.pagos(shift(today,-2),backdatedId)).status,200);

    // Vuelta a solo hoy y auditoría completa del cambio.
    response=await post(ruleUrl,admin,{modalidad:'solo_hoy'});
    assert.equal(response.status,200);
    await expect(shift(today,1),400,'solo hoy otra vez');
    assert.deepEqual(await audits(),[
      {actor_username:'admin',detalle:{antes:{modalidad:'solo_hoy',dias:null},despues:{modalidad:'dias_atras',dias:3}}},
      {actor_username:'admin',detalle:{antes:{modalidad:'dias_atras',dias:3},despues:{modalidad:'fecha_futura',dias:90}}},
      {actor_username:'admin',detalle:{antes:{modalidad:'fecha_futura',dias:90},despues:{modalidad:'solo_hoy',dias:null}}}
    ]);
    const current=await (await fetch(origin+ruleUrl,{headers:{Cookie:admin}})).json();
    assert.equal(current.regla.modalidad,'solo_hoy');
    assert.equal(current.regla.actor,'admin');

    // La regla aplica a lo que cargan los usuarios por la API, no a fixtures ni importaciones.
    const fixture=await ledger.create({id:randomUUID(),pasajeroId:passengerId,fecha:'2020-01-01',monto:'1.00',medio:'efectivo',concepto:'Cobro histórico ficticio'},'admin');
    assert.equal(fixture.creado,true);

    // La base rechaza una regla fuera de rango aunque se escriba por SQL.
    await assert.rejects(pool.query("update regla_fecha_cobro set modalidad='dias_atras',dias=91"));
    await assert.rejects(pool.query("update regla_fecha_cobro set modalidad='solo_hoy',dias=3"));
    await assert.rejects(pool.query("insert into regla_fecha_cobro(id,modalidad) values(false,'solo_hoy')"));
  } finally {
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
});

test('un cobro con fecha anterior al umbral que levanta una suspensión ya ocurrida deja registro en el historial de mora',async()=>{
  const pool=await crearPool();
  db.__test.setPool(pool);
  try {
    const row=async(sql,params)=>(await pool.query(sql,params)).rows[0];
    const school=await row("insert into colegios(nombre) values('Colegio ficticio fecha de cobro') returning id");
    const trip=await row("insert into viajes(categoria,destino,titulo) values('estudiantil','Prueba','Viaje ficticio fecha de cobro') returning id");
    const group=await row("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5','B') returning id",[trip.id,school.id]);
    const contract=await row("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,'FECHA-COBRO-TEST','activo') returning id",[trip.id,group.id]);
    const plan=await row("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan ficticio',1) returning id",[contract.id]);
    const [entry]=await accounts.plans();
    const configured=await accounts.configure(plan.id,{version:entry.version,planVersion:entry.planVersion,moneda:'ARS',
      total:'100',cuotas:[{concepto:'Cuota 1',vencimiento:'2024-06-03',monto:'100'}]},'admin');
    const person=await row("insert into personas(nombre,numero_documento) values('Pasajero ficticio','99000300') returning id");
    const passenger=await row(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado)
      values($1,$2,$3,$4,$5,'activo') returning id`,[person.id,trip.id,group.id,contract.id,plan.id]);
    await accounts.confirm(passenger.id,{planId:plan.id,version:configured.version,planVersion:configured.planVersion},'admin');
    await delinquency.configure(contract.id,{vigenteDesde:'2024-01-01',calendarioHasta:'2030-12-31',diasHabiles:10,feriados:[]},'admin');
    const summary=await accounts.summary(passenger.id);
    assert.equal(summary.mora.estado,'suspendido');

    // Importación o regla «días atrás»: un cobro fechado antes del umbral de suspensión.
    const {pago}=await ledger.create({id:randomUUID(),pasajeroId:passenger.id,fecha:'2024-06-04',monto:'100',medio:'efectivo',concepto:'Cobro retroactivo ficticio'},'admin');
    await accounts.allocate({id:randomUUID(),pagoId:pago.id,cuotaId:summary.cuotas[0].id,monto:'100'},'admin');
    assert.equal((await accounts.summary(passenger.id)).mora.estado,'al_dia');
    const history=(await pool.query('select estado,observado_el::text from historial_estados_mora where pasajero_id=$1 order by id',[passenger.id])).rows;
    assert.deepEqual(history.map(item=>item.estado),['suspendido','al_dia'],'la suspensión levantada queda registrada');
    assert.ok(history.every(item=>item.observado_el===delinquency.todayInCordoba()));
  } finally {
    await pool.close();
  }
});

test('sin la migración 0082 aplicada, los cobros usan «solo hoy» en vez de fallar con 500', async () => {
  const rule = require('../lib/payment-date-rule');
  const missing = {query: async () => { throw Object.assign(new Error('relation "regla_fecha_cobro" does not exist'), {code: '42P01'}); }};
  const result = await rule.read(missing);
  assert.equal(result.modalidad, 'solo_hoy');
  assert.equal(result.dias, null);
  await assert.rejects(rule.read({query: async () => { throw Object.assign(new Error('otro'), {code: '57014'}); }}), /otro/);
});
