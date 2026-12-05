require('./helpers/sin-secretos');Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'paquete-caja-ficticio'});
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const db=require('../lib/db'),accounts=require('../lib/student-accounts');
const {applyHistoricalCashPackage:apply,validateHistoricalCashPackageSource:validate}=require('./helpers/historical-cash-package');
const {prepareHistoricalCashContext:prepare}=require('./helpers/historical-cash-context');
const {seedHistoricalCashPackage:seed}=require('./helpers/historical-cash-package-fixture');
const make=()=>process.env.EAA_TEST_POSTGRES_LOCAL==='1'?require('./helpers/postgres-local').crearPostgresLocal():require('./helpers/pglite-pool').crearPoolLocal();
async function run(pool,p,lote='paquete-completo'){const c=await pool.connect();try{await c.query('begin');const result=await apply(c,p,{lote});await c.query('commit');return result;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
async function state(pool){return (await pool.query(`select jsonb_build_object('sesiones',(select jsonb_agg(to_jsonb(s) order by id) from caja_sesiones s),'pagos',(select jsonb_agg(to_jsonb(p) order by id) from pagos_manuales p),'eventos',(select jsonb_agg(to_jsonb(e) order by id) from eventos_administrativos e),'cuentas',(select count(*) from cuentas_pasajeros),'bajas',(select count(*) from bajas_ejecutadas),'devoluciones',(select count(*) from caja_devoluciones),'egresos',(select jsonb_agg(to_jsonb(x) order by id) from caja_egresos x),'banco',(select jsonb_agg(to_jsonb(b) order by pago_id) from conciliaciones_transferencia b),'correcciones',(select jsonb_agg(to_jsonb(c) order by pago_id) from correcciones_caja c)) as value`)).rows[0].value;}
const safe=e=>{assert.equal(e.code,'EAA_HISTORICAL_CASH_PACKAGE');assert.equal(e.statusCode,409);assert.doesNotMatch(JSON.stringify(e),/00990070|00990071|Referencia secreta|Dueño original|RET-ORIGINAL|Cuenta original/);return true;};
test('paquete completo conserva turno cerrado, dos historias, Turismo, divisas, banco, baja y corrección posterior',async()=>{
 const pool=await make();try{
  db.__test.setPool(pool);const {paquete:p,passengers,requestId}=await seed(pool),raw=JSON.stringify(p);validate(p);
  const current=randomUUID();await pool.query("insert into caja_sesiones(id,abierta_por,inicial) values($1,'admin','{\"ARS\":\"777\"}')",[current]);const initial=(await pool.query('select to_jsonb(s) as row from caja_sesiones s where id=$1',[current])).rows;
  const result=await run(pool,p);assert.deepEqual(result,{historias:2,cobros:7,egresos:2,anulaciones:1,correcciones:1,acreditaciones:2,bajas:1,devoluciones:1,fuente_documental_cotejada:false,reaplicado:false});assert.equal(JSON.stringify(p),raw);
  const meta=prepare(p.historias[0].fuente,{paquete:p,lotePaquete:'paquete-completo',historiaClave:'primera'});
  const closed=(await pool.query('select arqueo from caja_sesiones where id=$1',[meta.sesion.id])).rows[0];assert.deepEqual(closed.arqueo.esperado,{ARS:'6000',USD:'90'});assert.deepEqual(closed.arqueo.diferencia,{ARS:'0',USD:'0'});
  assert.equal((await accounts.summaryWithClient(pool,passengers[0],'2024-01-05')).saldo_centavos,'8000');assert.equal((await accounts.summaryWithClient(pool,passengers[1],'2024-01-05')).saldo_centavos,'0');
  assert.equal((await pool.query('select estado from pasajeros where id=$1',[passengers[1]])).rows[0].estado,'baja');assert.equal((await pool.query('select monto_centavos::text from caja_devoluciones where solicitud_id=$1',[requestId])).rows[0].monto_centavos,'1000');
  assert.deepEqual((await pool.query('select c.moneda,c.monto_centavos::text,p.estado from conciliaciones_transferencia c join pagos_manuales p on p.id=c.pago_id order by c.moneda')).rows,[{moneda:'ARS',monto_centavos:'3000',estado:'confirmado'},{moneda:'USD',monto_centavos:'200',estado:'anulado'}]);
  const before=await state(pool);assert.equal((await run(pool,p)).reaplicado,true);assert.deepEqual(await state(pool),before);assert.deepEqual((await pool.query('select to_jsonb(s) as row from caja_sesiones s where id=$1',[current])).rows,initial);
  if(pool.copiaLocal){const copy=await require('./helpers/pglite-pool').crearPoolLocal({copia:await pool.copiaLocal()});try{assert.equal((await run(copy,p)).reaplicado,true);}finally{await copy.close();}}
 }finally{db.__test.setPool(null);await pool.close();}
});
test('fuente incompleta, snapshots o banco incoherentes y error tardío revierten todo el paquete',async()=>{
 const pool=await make();try{
  db.__test.setPool(pool);const {paquete:p}=await seed(pool),baseline=await state(pool);
  for(const edit of [p=>p.bajas=[],p=>p.bajas[0].decision.cuenta_al_decidir.pagado_centavos='6001',p=>p.bajas[0].liquidaciones[0].saldo_centavos='6001',p=>p.acreditaciones[0].montoCentavos='201',p=>p.acreditaciones[0].registradoEn='2024-01-04T19:00:00.000Z',p=>p.turno.arqueo.esperado.ARS='6001',p=>p.vinculosCobros.pop(),p=>p.bajas[0].aprobacion.autoridad='',p=>p.bajas[0].solicitud.escrito_documento_id=randomUUID()]){
   const changed=structuredClone(p);edit(changed);await assert.rejects(run(pool,changed),e=>{assert.equal(e.statusCode,409);return true;});assert.deepEqual(await state(pool),baseline);
  }
  const legacyBank=structuredClone(p),h=legacyBank.historias[1].fuente,receipt=legacyBank.turno.movimientos.find(m=>m.clave==='recibo-segunda');h.movimientos[0].medio=receipt.medio='transferencia';h.movimientos[0].acreditacion='pendiente';h.movimientos.push({tipo:'acreditacion',clave:'banco-hijo-original',pagoClave:'cobro-anterior',registradoEn:'2024-01-04T09:01:30.000Z',operadorOriginal:'Operador original',procedencia:{fuente:'Extracto original ficticio',referencia:'Folio original'},cuenta:'Cuenta ARS original',referenciaExtracto:'REF-ORIGINAL',fechaAcreditacion:'2024-01-04',moneda:'ARS',monto:'40'});
  legacyBank.turno.arqueo.ingresos.find(r=>r.moneda==='ARS'&&r.medio==='efectivo').centavos='4000';legacyBank.turno.arqueo.ingresos.find(r=>r.moneda==='ARS'&&r.medio==='transferencia').centavos='7000';legacyBank.turno.arqueo.ingresosPorUnidad.find(r=>r.moneda==='ARS'&&r.medio==='efectivo').centavos='4000';legacyBank.turno.arqueo.ingresosPorUnidad.push({moneda:'ARS',medio:'transferencia',unidad:'estudiantil',centavos:'4000'});legacyBank.turno.arqueo.esperado.ARS=legacyBank.turno.arqueo.contado.ARS='2000';require('./helpers/historical-cash-session').validateHistoricalCashSession(legacyBank.turno);
  // La hija ARS válida se rechaza explícitamente: nunca se borra su acreditación para importar.
  require('./helpers/historical-revisions').validateHistoricalRevisions(h);const rawLegacy=JSON.stringify(legacyBank);await assert.rejects(run(pool,legacyBank),e=>e.statusCode===409);assert.equal(JSON.stringify(legacyBank),rawLegacy);assert.deepEqual(await state(pool),baseline);
  const c=await pool.connect();let created=false;try{await c.query('begin');await c.query("insert into config(clave,valor) values('marca_paquete','conservar')");const wrapped={query:async(sql,args)=>{if(sql.includes('insert into caja_devoluciones'))throw new Error('SQL secreto ficticio');const result=await c.query(sql,args);if(sql.includes('insert into pagos_manuales'))created=true;return result;}};await assert.rejects(apply(wrapped,p,{lote:'fallo-tardio'}),safe);assert.equal(created,true);assert.equal((await c.query("select valor from config where clave='marca_paquete'")).rows[0].valor,'conservar');await c.query('commit');}finally{c.release();}assert.deepEqual(await state(pool),baseline);
 }finally{db.__test.setPool(null);await pool.close();}
});
test('replay global detecta IDs borrados o movidos fuera de sesión y fuente alterada sin restaurarlos',async()=>{
 const pool=await make();try{
  db.__test.setPool(pool);const {paquete:p}=await seed(pool);await run(pool,p);const meta=prepare(p.historias[0].fuente,{paquete:p,lotePaquete:'paquete-completo',historiaClave:'primera'}),receipt=meta.movimientoIds.get('recibo-turismo'),expense=meta.movimientoIds.get('gasto-original'),student=meta.movimientoIds.get('recibo-segunda'),other=randomUUID();await pool.query("insert into caja_sesiones(id,abierta_por,inicial,cerrada_en,cerrada_por,arqueo) values($1,'otro','{}',now(),'otro','{}')",[other]);
  for(const [sql,args] of [['update pagos_manuales set caja_sesion_id=$1 where id=$2',[other,receipt]],['update pagos_manuales set caja_sesion_id=null where id=$1',[student]],['delete from pagos_manuales where id=$1',[receipt]],['update caja_egresos set sesion_id=$1 where id=$2',[other,expense]],['delete from caja_egresos where id=$1',[expense]],['update conciliaciones_transferencia set referencia=$1',['EXTRACTO-ALTERADO']]]){const c=await pool.connect();try{await c.query('begin');await c.query(sql,args);const before=await state(c);await assert.rejects(apply(c,p,{lote:'paquete-completo'}),safe);assert.deepEqual(await state(c),before);}finally{await c.query('rollback');c.release();}}
  const changed=structuredClone(p);changed.procedencia.referencia='Otro original';await assert.rejects(run(pool,changed),safe);
 }finally{db.__test.setPool(null);await pool.close();}
});

test('extracto previamente usado por otro pasajero provoca rollback tardío sin apropiarse del banco ajeno',async()=>{
 const pool=await make();try{
  db.__test.setPool(pool);const {paquete:p,passengers}=await seed(pool),person=(await pool.query("insert into personas(nombre,numero_documento) values('Tercero ficticio','00990079') returning id")).rows[0];
  const other=(await pool.query(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id) select $1,viaje_id,grupo_id,contrato_id,plan_pago_id from pasajeros where id=$2 returning id`,[person.id,passengers[0]])).rows[0],payment=randomUUID();
  await pool.query("insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,medio,concepto,actor_username) values($1,$2,'2024-01-04',3000,'transferencia','Transferencia ajena ficticia','admin')",[payment,other.id]);
  await pool.query("insert into conciliaciones_transferencia(pago_id,cuenta,referencia,moneda,monto_centavos,fecha_acreditacion,actor) values($1,'Cuenta original ARS','EXTRACTO-turismo-ars','ARS',3000,'2024-01-04','admin')",[payment]);
  const before=await state(pool);await assert.rejects(run(pool,p),safe);assert.deepEqual(await state(pool),before);
 }finally{db.__test.setPool(null);await pool.close();}
});
test('PostgreSQL: paquetes concurrentes iguales esperan y reaplican sin duplicar turnos ni historias',{skip:process.env.EAA_TEST_POSTGRES_LOCAL!=='1',timeout:30000},async()=>{
 const pool=await make();let a,b,pending;
 try{db.__test.setPool(pool);const {paquete:p}=await seed(pool);a=await pool.connect();b=await pool.connect();for(const c of [a,b])await c.query("set statement_timeout='8s'");const ap=(await a.query('select pg_backend_pid() as id')).rows[0].id,bp=(await b.query('select pg_backend_pid() as id')).rows[0].id;assert.notEqual(ap,bp);
  await a.query('begin');await b.query('begin');assert.equal((await apply(a,p,{lote:'concurrente'})).reaplicado,false);pending=apply(b,p,{lote:'concurrente'}).then(result=>({result}),error=>({error}));let blocked=false;
  for(const end=Date.now()+3000;Date.now()<end;){const r=(await pool.query('select wait_event,pg_blocking_pids(pid) as blockers from pg_stat_activity where pid=$1',[bp])).rows[0];if(r?.wait_event==='advisory'&&r.blockers.includes(ap)){blocked=true;break;}await new Promise(r=>setTimeout(r,10));}assert.equal(blocked,true);await a.query('commit');const result=await pending;assert.ifError(result.error);assert.equal(result.result.reaplicado,true);await b.query('commit');assert.equal((await pool.query("select count(*)::int as n from eventos_administrativos where entidad='importacion_caja_historica_local' and accion='aplicar'")).rows[0].n,1);
 }finally{db.__test.setPool(null);if(a)await a.query('rollback');if(pending)await pending;if(b)await b.query('rollback');a?.release();b?.release();await pool.close();}
});
