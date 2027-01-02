// Suspensión por mora: un pasajero con una cuota impaga queda suspendido desde el 16 del mes de esa cuota.
require('./helpers/sin-secretos');
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true'});
const db=require('../lib/db');
const accounts=require('../lib/student-accounts');
const attention=require('../lib/attention');
const benefits=require('../lib/student-benefits');
const dashboard=require('../lib/student-dashboard');
const extras=require('../lib/contract-extras-account');
const ledger=require('../lib/payments-ledger');
const surcharge=require('../lib/installment-surcharge');
const {inscriptoEl}=require('./helpers/inscripto-el');

const startsOn=vencimiento=>vencimiento.slice(0,8)+'16';

let pool,trip,group,contract,dni=46300000;
const one=async(sql,params)=>(await pool.query(sql,params)).rows[0].id;
async function pasajero(vencimientos,{recargo='20',contrato=contract,alta='2024-01-02'}={}) {
  const id=await one('insert into planes_pago(contrato_id,nombre,cuotas) values($1,$2,$3) returning id',[contrato,'Plan ficticio '+randomUUID(),vencimientos.length]);
  const current=(await accounts.plans()).find(row=>row.id===id);
  const configured=await accounts.configure(id,{version:0,planVersion:current.planVersion,moneda:'ARS',total:String(100*vencimientos.length),condiciones:'',
    cuotas:vencimientos.map((vencimiento,i)=>({concepto:'Cuota '+(i+1),vencimiento,monto:'100',
      ...(recargo?{segundoVencimiento:surcharge.secondDue(vencimiento),recargoSegundo:recargo}:{})}))},'admin');
  const person=await one("insert into personas(nombre,apellido,numero_documento) values('Pasajero','Ficticio',$1) returning id",[String(dni++)]);
  const pax=await one(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado)
    values($1,$2,$3,$4,$5,'activo') returning id`,[person,trip,group,contrato,id]);
  await inscriptoEl(pool,alta,()=>accounts.confirm(pax,{planId:id,version:configured.version,planVersion:configured.planVersion},'admin'));
  return pax;
}
const mora=async(pax,fecha)=>(await accounts.summary(pax,fecha)).mora;
async function pagar(pax,monto,transferida,cargada=transferida,numero=1) {
  const {pago}=await ledger.create({id:randomUUID(),pasajeroId:pax,fecha:cargada,monto,medio:'transferencia',fechaTransferencia:transferida,
    concepto:'Cobro ficticio'},'admin');
  const {cuotas}=await accounts.summary(pax);
  await accounts.allocate({id:randomUUID(),pagoId:pago.id,cuotaId:cuotas.find(row=>row.numero===numero).id,monto},'admin');
  return pago;
}
const reglaVieja=(contrato,dias=10)=>pool.query(`insert into reglas_mora_contrato(contrato_id,vigente_desde,calendario_hasta,dias_habiles,actor)
  values($1,'2024-01-01','2030-12-31',$2,'admin')`,[contrato,dias]);
const reglaRige=fecha=>pool.query('update valor_recargo set suspension_desde=$1',[fecha]);
const otroContrato=codigo=>one("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,$3,'activo') returning id",[trip,group,codigo]);

test.before(async()=>{
  pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'?await require('./helpers/postgres-local').crearPostgresLocal()
    :await require('./helpers/pglite-pool').crearPoolLocal();
  db.__test.setPool(pool);
  const school=await one("insert into colegios(nombre) values('Colegio ficticio suspensión') returning id");
  trip=await one("insert into viajes(categoria,destino,titulo,fecha_salida) values('estudiantil','Destino ficticio','Viaje ficticio suspensión','2031-07-10') returning id");
  group=await one("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5','A') returning id",[trip,school]);
  contract=await otroContrato('SUSPENSION-16');
});
test.after(async()=>{await pool?.close();});

test('el 15 está en término y el 16 suspende, sin regla de mora ni feriados cargados',async()=>{
  // Vence el 10; el 15 y el 16 en día hábil, en fin de semana, en feriado, al cambiar de mes y de año.
  for(const [vence,quince,dieciseis] of [
    ['2026-03-10','2026-03-15','2026-03-16'],   // domingo y lunes
    ['2026-05-08','2026-05-15','2026-05-16'],   // viernes y sábado
    ['2026-08-10','2026-08-15','2026-08-16'],   // sábado y domingo
    ['2026-06-15','2026-06-15','2026-06-16'],   // vence el mismo 15
    ['2026-02-28','2026-02-15','2026-02-16'],   // vence después, a fin de mes
    ['2026-12-10','2026-12-15','2026-12-16'],
    ['2027-01-01','2027-01-15','2027-01-16']    // feriado, primer día del año
  ]) {
    const pax=await pasajero([vence]);
    const antes=await mora(pax,quince);
    assert.notEqual(antes.estado,'suspendido',vence);
    assert.equal(antes.proxima_suspension,dieciseis,vence);
    const despues=await mora(pax,dieciseis);
    assert.equal(despues.estado,'suspendido',vence);
    assert.equal(despues.ultimo_incumplimiento,dieciseis,vence);
    assert.deepEqual(despues.cuota_incumplimiento,{numero:1,vencimiento:vence});
    assert.equal(despues.vencido_centavos,'10000',vence);
  }
});

test('el corte es el del recargo: el mismo día suspende y encarece la cuota',async()=>{
  for(const vence of ['2026-04-10','2026-04-15','2026-04-16','2026-04-30']) {
    const pax=await pasajero([vence]),corte=startsOn(vence);
    const {mora:estado,cuotas:[cuota]}=await accounts.summary(pax,corte);
    assert.deepEqual([estado.estado,cuota.estado,cuota.a_pagar_centavos,cuota.recargo_desde],['suspendido','vencida','12000',corte],vence);
  }
});

test('las consultas SQL y el cálculo coinciden en qué cuota cuenta como vencida',async()=>{
  const pax=await pasajero(['2030-01-10']);
  for(const vence of ['2026-01-01','2026-01-14','2026-01-15','2026-01-16','2026-01-20','2026-02-28','2026-12-31']) {
    for(let i=-20;i<=20;i++) {
      const dia=new Date(Date.parse(vence)+i*86400000).toISOString().slice(0,10);
      const {rows:[row]}=await pool.query(`select ${surcharge.overdueFromSql('$1::date','c')}<=$2::date as vencida,(${surcharge.startsOnSql('$1::date','c')})::text as corte
        from cuentas_pasajeros c where c.pasajero_id=$3`,[vence,dia,pax]);
      assert.deepEqual([row.vencida,row.corte],[vence<dia||startsOn(vence)<=dia,startsOn(vence)],vence+' al '+dia);
    }
  }
});

test('suspende la cuota de cada mes, no la siguiente',async()=>{
  const pax=await pasajero(['2026-11-10','2026-12-10','2027-01-10']);
  await pagar(pax,'100','2026-11-12');
  assert.equal((await mora(pax,'2026-11-30')).estado,'al_dia');
  assert.deepEqual([(await mora(pax,'2026-12-11')).estado,(await mora(pax,'2026-12-11')).proxima_suspension],['cuotas_vencidas','2026-12-16']);
  await pagar(pax,'100','2026-12-15','2026-12-15',2);
  assert.equal((await mora(pax,'2027-01-15')).estado,'cuotas_vencidas');
  assert.equal((await mora(pax,'2027-01-16')).ultimo_incumplimiento,'2027-01-16');
});

test('vale el día de la transferencia, no el de la carga',async()=>{
  const enTermino=await pasajero(['2026-03-10']);
  assert.equal((await mora(enTermino,'2026-03-18')).estado,'suspendido','todavía no se cargó');
  await pagar(enTermino,'100','2026-03-15','2026-03-18');
  assert.equal((await mora(enTermino,'2026-03-18')).estado,'al_dia');
  const {rows}=await pool.query('select estado from historial_estados_mora where pasajero_id=$1 order by id',[enTermino]);
  assert.deepEqual(rows.map(row=>row.estado),['suspendido','al_dia'],'la suspensión que se levanta queda registrada');
  const tarde=await pasajero(['2026-03-20']);
  await pagar(tarde,'120','2026-03-16','2026-03-20');
  assert.equal((await mora(tarde,'2026-03-20')).estado,'pendiente_rehabilitacion');
  assert.equal((await mora(tarde,'2026-03-20')).ultimo_incumplimiento,'2026-03-16');
});

test('el historial registra la suspensión que se levanta aunque el cobro se cargue hoy',async()=>{
  const hoy=require('../lib/student-delinquency').todayInCordoba();
  const pax=await pasajero(['2026-03-10']);
  await pagar(pax,'100','2026-03-15',hoy);
  const {rows}=await pool.query('select estado from historial_estados_mora where pasajero_id=$1 order by id',[pax]);
  assert.deepEqual(rows.map(row=>row.estado),['suspendido','al_dia']);
});

test('para volver a viajar se paga la cuota con su recargo y una persona rehabilita, también si vence después del 15',async()=>{
  for(const vence of ['2026-03-10','2026-03-16','2026-03-20']) {
    const pax=await pasajero([vence]);
    await pagar(pax,'100','2026-03-17');
    assert.equal((await mora(pax,'2026-03-17')).estado,'suspendido','sin el recargo completo la cuota sigue impaga');
    await assert.rejects(accounts.rehabilitate(pax,{motivo:'Falta parte de la cuota'},'agente4'),error=>error.statusCode===409);
    await pagar(pax,'20','2026-03-18');
    assert.equal((await mora(pax,'2026-03-18')).estado,'pendiente_rehabilitacion');
    await accounts.rehabilitate(pax,{motivo:'Cuota y recargo pagos'},'agente4');
    assert.equal((await mora(pax,'2026-03-18')).estado,'al_dia',vence);
    const {rows:[row]}=await pool.query(`select hasta_incumplimiento::text as hasta,cuota_incumplimiento_vencimiento::text as vence
      from rehabilitaciones_viaje where pasajero_id=$1`,[pax]);
    assert.deepEqual(row,{hasta:'2026-03-16',vence});
  }
});

test('la regla de mora cargada en un contrato no cambia el corte y queda guardada sin cambios',async()=>{
  const conRegla=await otroContrato('SUSPENSION-CON-REGLA');
  await reglaVieja(conRegla,30);
  const guardada=async()=>(await pool.query('select * from reglas_mora_contrato')).rows;
  const antes=await guardada();
  const pax=await pasajero(['2026-03-10'],{contrato:conRegla});
  assert.equal((await mora(pax,'2026-03-15')).estado,'cuotas_vencidas');
  assert.equal((await mora(pax,'2026-03-16')).estado,'suspendido');
  assert.deepEqual(await guardada(),antes);
});

test('lo que se terminó de pagar antes del cambio conserva la regla que regía ese día',async t=>{
  t.after(()=>reglaRige('2000-01-01'));
  await reglaRige('2026-07-01');
  const conRegla=await otroContrato('SUSPENSION-HISTORICA');
  await reglaVieja(conRegla);
  // Vence el lunes 1/6: los diez días hábiles terminaban el 15 y suspendía el 16. Vence el 10: suspendía el 25.
  const enPlazo=await pasajero(['2026-06-10'],{contrato:conRegla});
  await pagar(enPlazo,'120','2026-06-24');
  assert.equal((await mora(enPlazo,'2026-07-05')).estado,'al_dia','pagó dentro de los diez días hábiles');
  const fueraDePlazo=await pasajero(['2026-06-10'],{contrato:conRegla});
  await pagar(fueraDePlazo,'120','2026-06-25');
  const pendiente=await mora(fueraDePlazo,'2026-07-05');
  assert.deepEqual([pendiente.estado,pendiente.ultimo_incumplimiento],['pendiente_rehabilitacion','2026-06-25'],'quien esperaba la rehabilitación la sigue esperando');
  const sinRegla=await pasajero(['2026-06-10']);
  await pagar(sinRegla,'120','2026-06-28');
  assert.equal((await mora(sinRegla,'2026-07-05')).estado,'al_dia','su contrato no suspendía');
  const impaga=await pasajero(['2026-06-10']);
  assert.equal((await mora(impaga,'2026-07-05')).estado,'suspendido','lo que sigue impago toma la regla nueva');
  await pagar(impaga,'120','2026-07-05');
  assert.equal((await mora(impaga,'2026-07-05')).estado,'pendiente_rehabilitacion');
});

test('una rehabilitación ya registrada sigue valiendo aunque el corte viejo fuera anterior al 16',async t=>{
  t.after(()=>reglaRige('2000-01-01'));
  await reglaRige('2026-07-01');
  const corto=await otroContrato('SUSPENSION-PLAZO-CORTO');
  await reglaVieja(corto,3);
  const pax=await pasajero(['2026-06-01'],{contrato:corto});
  await pagar(pax,'100','2026-06-09');
  assert.equal((await mora(pax,'2026-07-05')).ultimo_incumplimiento,'2026-06-05');
  await pool.query(`insert into rehabilitaciones_viaje(pasajero_id,hasta_incumplimiento,actor,motivo) values($1,'2026-06-05','agente4','Rehabilitación anterior')`,[pax]);
  assert.equal((await mora(pax,'2026-07-05')).estado,'al_dia');
});

test('«Suspensión en los próximos 3 días» avisa desde el 13, también con la cuota todavía sin vencer',async()=>{
  const cola=await otroContrato('SUSPENSION-COLA');
  const ids={};
  for(const vence of ['2026-09-10','2026-09-15','2026-09-20']) ids[vence]=await pasajero([vence],{contrato:cola});
  const pagada=await pasajero(['2026-09-15'],{contrato:cola});
  await pagar(pagada,'100','2026-09-14');
  const lista=async(estado,today)=>(await attention.delinquencyQueue(new URLSearchParams({contrato:cola,estado}),{today})).rows;
  assert.deepEqual(await lista('proxima','2026-09-12'),[]);
  for(const today of ['2026-09-13','2026-09-15']) {
    const rows=await lista('proxima',today);
    assert.deepEqual(new Set(rows.map(row=>row.id)),new Set(Object.values(ids)),today);
    assert.ok(rows.every(row=>row.proxima_suspension==='2026-09-16'&&row.a_pagar_centavos==='10000'));
  }
  assert.deepEqual((await lista('','2026-09-13')).map(row=>row.id),[ids['2026-09-10']],'la lista general solo trae cuotas vencidas');
  assert.deepEqual(await lista('proxima','2026-09-16'),[]);
  assert.deepEqual(new Set((await lista('suspendido','2026-09-16')).map(row=>row.id)),new Set(Object.values(ids)));
});

test('los avisos y liberados cuentan la cuota del 20 desde el 16',async()=>{
  const hoy=require('../lib/student-delinquency').todayInCordoba();
  const fin=new Date(Date.UTC(+hoy.slice(0,4),+hoy.slice(5,7),0)).toISOString().slice(0,10);
  const propio=await otroContrato('SUSPENSION-AVISOS');
  const vencidas=async()=>[(await attention.overview()).cuentas_con_vencidas,Number((await dashboard.overview()).indicadores.deuda_vencida)];
  const antes=await vencidas();
  const pax=await pasajero([fin],{contrato:propio});
  const suma=hoy>=startsOn(fin)?1:0;
  assert.deepEqual(await vencidas(),[antes[0]+suma,antes[1]+suma*10000]);
  await benefits.configure(propio,{revision:0,cadaPasajeros:1,diasControl:60,porcentajeGrupal:0,pagoTotal:false,puntualidad:false,sinAtrasos:false,
    referencia:'Regla ficticia'},'admin');
  assert.deepEqual((await benefits.read(propio)).fueraDePlan.map(row=>row.id),suma?[pax]:[]);
});

test('un opcional impago no suspende el viaje, y cobrarlo no paga la cuota que lo suspende',async()=>{
  const hoy=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Cordoba'}).format(new Date());
  const pax=await pasajero(['2026-03-10']);
  const catalogo=await one("insert into opcionales_contrato(contrato_id,nombre,precio_centavos,actor_username) values($1,'Excursión ficticia',1000000,'admin') returning id",[contract]);
  const opcional=await one(`insert into opcionales_pasajero(id,opcional_id,pasajero_id,nombre,precio_centavos,actor_username)
    values($1,$2,$3,'Excursión ficticia',1000000,'admin') returning id`,[randomUUID(),catalogo,pax]);
  await extras.finance(pax,{id:randomUUID(),opcionalId:opcional,recargo:'0',revision:0,
    cuotas:[{vencimiento:'2026-01-10',monto:'10000'}]},'admin');

  assert.equal((await mora(pax,'2026-03-09')).estado,'al_dia','la cuota del opcional vencida en enero no cuenta');
  assert.equal((await mora(pax,'2026-03-16')).ultimo_incumplimiento,'2026-03-16','suspende la cuota del viaje');

  const turno=randomUUID();
  await pool.query(`insert into caja_sesiones(id,abierta_por,inicial) values($1,'agente4','{"ARS":"0"}')`,[turno]);
  await extras.collect(pax,{id:randomUUID(),opcionalId:opcional,fecha:hoy,monto:'4000',moneda:'ARS',medio:'transferencia',cajaSesionId:turno},'agente4');
  assert.equal((await mora(pax,'2026-03-16')).vencido_centavos,'10000','lo cobrado del opcional no baja la mora del viaje');

  await pagar(pax,'100','2026-03-15');
  assert.equal((await mora(pax,hoy)).estado,'al_dia','con el viaje pago y el opcional a medio pagar');
});

test('la migración 0093 conserva las reglas y rehabilitaciones guardadas',async t=>{
  if(process.env.EAA_TEST_POSTGRES_LOCAL==='1') return t.skip('La copia por etapas se prueba en memoria.');
  const anterior=await require('./helpers/pglite-pool').crearPoolLocal({hasta:92});
  try {
    const row=async(sql,params)=>(await anterior.query(sql,params)).rows[0].id;
    const viaje=await row("insert into viajes(categoria,destino,titulo) values('estudiantil','Prueba','Viaje ficticio') returning id");
    const contrato=await row("insert into contratos(viaje_id,codigo_contrato,estado) values($1,'PREVIO','activo') returning id",[viaje]);
    const persona=await row("insert into personas(nombre,numero_documento) values('Pasajero ficticio','46399999') returning id");
    const pax=await row("insert into pasajeros(persona_id,viaje_id,contrato_id,estado) values($1,$2,$3,'activo') returning id",[persona,viaje,contrato]);
    await anterior.query("insert into reglas_mora_contrato(contrato_id,vigente_desde,calendario_hasta,dias_habiles,actor) values($1,'2026-01-01','2026-12-31',10,'admin')",[contrato]);
    await anterior.query(`insert into rehabilitaciones_viaje(pasajero_id,hasta_incumplimiento,actor,motivo,cuota_incumplimiento_numero,cuota_incumplimiento_vencimiento)
      values($1,'2026-03-25','agente4','Previa',1,'2026-03-10')`,[pax]);
    const foto=async()=>[(await anterior.query('select * from reglas_mora_contrato')).rows,(await anterior.query('select * from rehabilitaciones_viaje')).rows];
    const antes=await foto();
    await anterior.migrate();
    assert.deepEqual(await foto(),antes);
    const {rows:[valor]}=await anterior.query("select suspension_desde=(now() at time zone 'America/Argentina/Cordoba')::date as hoy from valor_recargo");
    assert.equal(valor.hoy,true,'la regla rige desde el día en que se aplica la migración');
    await assert.rejects(anterior.query(`insert into rehabilitaciones_viaje(pasajero_id,hasta_incumplimiento,actor,motivo,cuota_incumplimiento_numero)
      values($1,'2026-03-16','agente4','Sin vencimiento',1)`,[pax]),'número y vencimiento siguen yendo juntos');
  } finally { await anterior.close(); }
});
