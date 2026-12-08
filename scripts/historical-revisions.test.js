require('./helpers/sin-secretos');
const {adulterar}=require('./helpers/adulterar');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-ficticio'});
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {validateHistoricalRevisions,applyHistoricalRevisions}=require('./helpers/historical-revisions');
const db=require('../lib/db'),accounts=require('../lib/student-accounts'),ledger=require('../lib/payments-ledger'),cash=require('../lib/cash-register');
async function fixture(pool){
 const first=async(sql,params)=>(await pool.query(sql,params)).rows[0];
 const school=await first("insert into colegios(nombre) values('Colegio ficticio revisiones') returning id");
 const trip=await first("insert into viajes(categoria,destino,titulo) values('estudiantil','Prueba','Viaje ficticio histórico') returning id");
 const group=await first("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5','A') returning id",[trip.id,school.id]);
 const contract=await first("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,'HIST-REV','activo') returning id",[trip.id,group.id]);
 const plan=await first("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Catálogo ficticio conservado',2) returning id",[contract.id]);
 db.__test.setPool(pool);
 const entry=(await accounts.plans()).find(p=>p.id===plan.id);
 await accounts.configure(plan.id,{version:entry.version,planVersion:entry.planVersion,moneda:'ARS',total:'100',condiciones:'Condiciones actuales ficticias',cuotas:[{concepto:'A',vencimiento:'2027-01-01',monto:'50'},{concepto:'B',vencimiento:'2027-02-01',monto:'50'}]},'admin');
 const person=await first("insert into personas(nombre,numero_documento) values('Persona ficticia','00990112') returning id");
 const passenger=await first("insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado) values($1,$2,$3,$4,$5,'activo') returning id",[person.id,trip.id,group.id,contract.id,plan.id]);
 const source={formato:1,pasajero:{contratoCodigo:'HIST-REV',dni:'00990112',grupoId:group.id,viajeId:trip.id,planAsignadoId:plan.id},procedencia:{fuente:'Archivo ficticio original',referencia:'Prueba documental explícita'},revisiones:[
  {clave:'cuenta-primera',numero:1,creadaEn:'2024-01-01T10:00:00.000Z',plan:{nombre:'Plan histórico primero',version:3,moneda:'ARS',total:'100',condiciones:'Condiciones originales ficticias',cuotas:[{numero:1,concepto:'Primera',vencimiento:'2024-02-10',monto:'40'},{numero:2,concepto:'Saldo',vencimiento:'2024-03-10',monto:'60',segundoVencimiento:'2024-03-20',recargoSegundo:'0'}]},autorizacion:null},
  {clave:'cuenta-segunda',numero:2,creadaEn:'2024-02-02T10:00:00.000Z',plan:{nombre:'Plan histórico autorizado',version:7,moneda:'ARS',total:'120',condiciones:'Condiciones autorizadas explícitas',cuotas:[{numero:1,concepto:'Anticipo revisado',vencimiento:'2024-04-10',monto:'50'},{numero:2,concepto:'Saldo revisado',vencimiento:'2024-05-10',monto:'70'}]},autorizacion:{clave:'autorizacion-segunda',motivo:'Pedido ficticio original',solicitadaEn:'2024-01-30T10:00:00.000Z',solicitadaPor:'Atención histórica',autoridad:'Dueño histórico explícito',decision:'Autorización ficticia documentada',decididaEn:'2024-02-01T10:00:00.000Z',decididaPor:'Administración histórica',aplicadaPor:'Operador histórico',fuente:'Documento ficticio autorización',referencia:'AUT-FICTICIA-1',pagosArrastrados:['pago-vigente'],creditoPorCuota:[{numero:1,monto:'25'},{numero:2,monto:'15'}],totalCobrado:'40',saldoAnterior:'60',nuevoSaldo:'80'}}
 ],movimientos:[
  {tipo:'cobro',clave:'pago-anulado',registradoEn:'2024-01-02T10:00:00.000Z',operadorOriginal:'Caja histórica',fecha:'2024-01-02',monto:'10',medio:'efectivo',concepto:'Cobro original anulado',referencia:'REF-ANULADO',acreditacion:null},
  {tipo:'imputacion',clave:'imputacion-anulada',registradoEn:'2024-01-02T11:00:00.000Z',operadorOriginal:'Caja histórica',pagoClave:'pago-anulado',revision:1,cuotaNumero:2,monto:'10'},
  {tipo:'anulacion',clave:'anulacion-original',registradoEn:'2024-01-03T10:00:00.000Z',operadorOriginal:'Caja histórica',pagoClave:'pago-anulado',motivo:'Corrección ficticia original'},
  {tipo:'cobro',clave:'pago-vigente',registradoEn:'2024-01-04T10:00:00.000Z',operadorOriginal:'Caja histórica',fecha:'2024-01-04',monto:'40',medio:'transferencia',concepto:'Cobro previo confirmado',referencia:'REF-PREVIO',acreditacion:'pendiente'},
  {tipo:'imputacion',clave:'imputacion-primera',registradoEn:'2024-02-01T11:00:00.000Z',operadorOriginal:'Caja histórica',pagoClave:'pago-vigente',revision:1,cuotaNumero:1,monto:'30'},
  {tipo:'cobro',clave:'pago-posterior',registradoEn:'2024-03-01T10:00:00.000Z',operadorOriginal:'Caja histórica',fecha:'2024-03-01',monto:'20',medio:'efectivo',concepto:'Cobro posterior confirmado',referencia:'REF-POSTERIOR',acreditacion:null},
  {tipo:'imputacion',clave:'imputacion-segunda',registradoEn:'2024-03-01T11:00:00.000Z',operadorOriginal:'Caja histórica',pagoClave:'pago-posterior',revision:2,cuotaNumero:2,monto:'15'}
 ]};
 return {source,passengerId:passenger.id,originalPlan:plan.id};
}
async function run(pool,source,lote='revisiones-ficticias') {
 const client=await pool.connect();try {await client.query('BEGIN');const result=await applyHistoricalRevisions(client,source,{lote});await client.query('COMMIT');return result;}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}
async function snapshot(pool){return (await pool.query(`select jsonb_build_object('cuentas',(select count(*) from cuentas_pasajeros),'cuotas',(select count(*) from cuotas_pasajeros),'pagos',(select count(*) from pagos_manuales),'arrastres',(select count(*) from pagos_arrastrados_refinanciacion),'solicitudes',(select count(*) from solicitudes_refinanciacion),'planes',(select count(*) from planes_pago),'eventos',(select count(*) from eventos_administrativos),'asignados',(select jsonb_agg(plan_pago_id order by id) from pasajeros)) as datos`)).rows[0].datos;}

test('reconstruye dos revisiones cronológicas, conserva importes, autorizaciones, origen y catálogo; Caja queda usable',async()=>{
 const pool=await crearPoolLocal();try{
  const {source,passengerId,originalPlan}=await fixture(pool);
  const original=(await pool.query('select to_jsonb(p) as plan,to_jsonb(c) as condiciones from planes_pago p join condiciones_planes c on c.plan_id=p.id where p.id=$1',[originalPlan])).rows;
  const result=await run(pool,source);assert.deepEqual(result,{revisiones:2,cuotas:4,cobros:3,imputaciones:3,anulaciones:1,autorizaciones:1,reaplicado:false});
  assert.deepEqual((await pool.query('select to_jsonb(p) as plan,to_jsonb(c) as condiciones from planes_pago p join condiciones_planes c on c.plan_id=p.id where p.id=$1',[originalPlan])).rows,original);
  const detail=await accounts.summary(passengerId);assert.equal(detail.cuenta.revision_cuenta,2);assert.equal(detail.cuenta.total_centavos,'12000');assert.equal(detail.pagado_centavos,'6000');assert.equal(detail.saldo_centavos,'6000');assert.equal(detail.sin_imputar_centavos,'500');
  assert.deepEqual(detail.cuotas.map(q=>[String(q.credito_arrastrado_centavos),q.imputado_centavos]),[['2500','2500'],['1500','3000']]);
  assert.deepEqual((await pool.query('select revision_cuenta,created_at::text as creada from cuentas_pasajeros order by revision_cuenta')).rows.map(r=>r.creada.slice(0,10)),['2024-01-01','2024-02-02']);
  const requests=(await pool.query('select estado,autoridad,registrada_por,decidida_por,propuesta from solicitudes_refinanciacion')).rows;
  assert.equal(requests[0].estado,'aplicada');assert.equal(requests[0].autoridad,'Dueño histórico explícito');assert.equal(requests[0].registrada_por,'importacion_revisiones_local');assert.equal(requests[0].propuesta.pagado_centavos,'4000');
  assert.deepEqual((await pool.query('select activo from planes_pago where id<>$1',[originalPlan])).rows,[{activo:false},{activo:false}]);
  assert.equal((await pool.query('select count(*)::int as n from caja_sesiones')).rows[0].n,0);
  assert.equal((await pool.query('select count(*)::int as n from conciliaciones_transferencia')).rows[0].n,0);
  const history=await require('../lib/student-refinancing').read(passengerId);assert.equal(history.historial.length,1);assert.equal(history.historial[0].cuotas[0].acreditado_centavos,'3000');
  assert.ok((await require('../lib/installment-booklet').generate({nombre:'Persona ficticia'},detail)).length>500);
  const events=(await pool.query("select detalle from eventos_administrativos where accion='autorizada'")).rows;assert.equal(events[0].detalle.operadorOriginal,'Administración histórica');
  const before=await snapshot(pool);assert.equal((await run(pool,source)).reaplicado,true);assert.deepEqual(await snapshot(pool),before);
  const copied=await crearPoolLocal({copia:await pool.copiaLocal()});try{assert.equal((await run(copied,source)).reaplicado,true);assert.deepEqual(await snapshot(copied),before);}finally{await copied.close();}
  const priceHistory=await accounts.priceHistory(detail.cuenta.plan_id);assert.equal(priceHistory[0].version,7);assert.equal(priceHistory[0].total_centavos,'12000');
  const shift=await cash.open({id:randomUUID(),inicial:{ARS:'0'}},'admin');
  const payment=await ledger.create({id:randomUUID(),pasajeroId:passengerId,fecha:'2026-12-04',monto:'10',medio:'efectivo',concepto:'Cobro ficticio posterior',cajaSesionId:shift.id},'admin',false,true);
  await accounts.allocate({id:randomUUID(),pagoId:payment.pago.id,cuotaId:detail.cuotas[0].id,monto:'10'},'admin');
  assert.equal((await accounts.summary(passengerId)).saldo_centavos,'5000');
  await ledger.annul(payment.pago.id,{motivo:'Anulación ficticia posterior',version:payment.pago._version},'admin');assert.equal((await accounts.summary(passengerId)).saldo_centavos,'6000');
 }finally{db.__test.setPool(null);await pool.close();}
});

test('fuente y cada revisión, cobro, autorización y evento original se cotejan al reintentar',async()=>{
 const pool=await crearPoolLocal();try{
  const {source}=await fixture(pool);await run(pool,source);const baseline=await snapshot(pool);
  const changed=structuredClone(source);changed.revisiones[0].plan.nombre='Nombre distinto';await assert.rejects(run(pool,changed),/fuente o la historia/);
  for(const kind of ['cuentas','cuotas','cobros','imputaciones','solicitudes','arrastres','eventos','planes','condiciones']) {
   const altered={async query(sql,args){const result=await pool.query(sql,args);if(sql.includes('as detalle')&&sql.includes("'vinculo'")){const rows=structuredClone(result.rows);rows[0].detalle[kind]=[];return {...result,rows};}return result;}};
   await pool.query('BEGIN');try{await assert.rejects(applyHistoricalRevisions(altered,source,{lote:'revisiones-ficticias'}),/fuente o la historia/);}finally{await pool.query('ROLLBACK');}
   assert.deepEqual(await snapshot(pool),baseline);
  }
 }finally{db.__test.setPool(null);await pool.close();}
});

test('fallo financiero tardío revierte el SAVEPOINT entero y no aborta la transacción del integrador',async()=>{
 const pool=await crearPoolLocal();try{
  const {source}=await fixture(pool);const baseline=await snapshot(pool);
  const lateReversal=structuredClone(source);lateReversal.movimientos.push({tipo:'anulacion',clave:'anulacion-arrastrado',registradoEn:'2024-03-02T10:00:00.000Z',operadorOriginal:'Caja histórica',pagoClave:'pago-vigente',motivo:'Anulación ficticia incompatible'});
  await assert.rejects(run(pool,lateReversal),/se revirtió/);assert.deepEqual(await snapshot(pool),baseline);
  source.movimientos.at(-1).monto='100';
  const client=await pool.connect();try{
   await client.query('BEGIN');await client.query('create temporary table marca_integrador(id integer)');await client.query('insert into marca_integrador values(1)');
   await assert.rejects(applyHistoricalRevisions(client,source,{lote:'revisiones-ficticias'}),/se revirtió/);
   assert.equal((await client.query('select count(*)::int as n from marca_integrador')).rows[0].n,1);
   assert.deepEqual(await snapshot(client),baseline);await client.query('COMMIT');
  }finally{client.release();}
 }finally{db.__test.setPool(null);await pool.close();}
});

test('rechaza historia ajena, carry incoherente, falta de autorización, fechas ambiguas y campos desconocidos',async()=>{
 const pool=await crearPoolLocal();try{
  const {source,passengerId}=await fixture(pool);const baseline=await snapshot(pool);
  for(const mutate of [s=>s.extra=true,s=>s.revisiones[1].autorizacion.autoridad='',s=>s.revisiones[1].autorizacion=null,s=>s.movimientos[0].estado='anulado',s=>s.movimientos[0].registradoEn='2024-01-02',s=>s.movimientos[0].acreditacion='acreditada',s=>s.revisiones[1].autorizacion.creditoPorCuota[0].monto='24',s=>s.revisiones[1].autorizacion.pagosArrastrados=[],s=>s.movimientos.at(-1).revision=1]) {
   const changed=structuredClone(source);mutate(changed);await assert.rejects(run(pool,changed),e=>e.code==='EAA_HISTORICAL_REVISIONS');assert.deepEqual(await snapshot(pool),baseline);
  }
  const client=await pool.connect();try{await assert.rejects(applyHistoricalRevisions(client,source,{lote:'sin-transaccion'}),/SAVEPOINT/);}finally{client.release();}
  await ledger.create({id:randomUUID(),pasajeroId:passengerId,fecha:'2024-01-01',monto:'1',medio:'efectivo',concepto:'Historia ajena ficticia'},'admin');
  await assert.rejects(run(pool,source),/historia ajena/);
  assert.ok(validateHistoricalRevisions(source).events.length>0);
 }finally{db.__test.setPool(null);await pool.close();}
});

test('identificadores deben ser texto y replay rechaza alteraciones reales de condiciones y precios',async()=>{
 const pool=await crearPoolLocal();try{
  const {source}=await fixture(pool);
  for(const mutate of [s=>s.pasajero.dni=12345678,s=>s.pasajero.grupoId=[s.pasajero.grupoId],s=>s.pasajero.viajeId=[s.pasajero.viajeId],s=>s.pasajero.planAsignadoId=[s.pasajero.planAsignadoId]]) {
   const changed=structuredClone(source);mutate(changed);assert.throws(()=>validateHistoricalRevisions(changed),e=>e.code==='EAA_HISTORICAL_REVISIONS');
  }
  await run(pool,source);
  for(const change of ["version=version+1","condiciones='Condiciones alteradas ficticias'","cronograma=jsonb_set(cronograma,'{0,concepto}','\"Concepto cambiado\"')", "total_centavos=total_centavos+100,cronograma=jsonb_set(cronograma,'{0,monto_centavos}',to_jsonb(((cronograma->0->>'monto_centavos')::bigint+100)::text))"]) {
   const client=await pool.connect();try{
    await client.query('BEGIN');await client.query(`update condiciones_planes set ${change} where plan_id in(select plan_id from cuentas_pasajeros where revision_cuenta=1)`);
    await assert.rejects(applyHistoricalRevisions(client,source,{lote:'revisiones-ficticias'}),/fuente o la historia/);
   }finally{await client.query('ROLLBACK');client.release();}
  }
  const client=await pool.connect();try{
   await client.query('BEGIN');await client.query("update eventos_administrativos set detalle=jsonb_set(detalle,'{version}','99') where entidad='condiciones_plan' and actor_username='importacion_revisiones_local'");
   await assert.rejects(applyHistoricalRevisions(client,source,{lote:'revisiones-ficticias'}),/fuente o la historia/);
  }finally{await client.query('ROLLBACK');client.release();}
 }finally{db.__test.setPool(null);await pool.close();}
});

test('PostgreSQL serializa por lote antes de bloquear personas distintas y conserva un único resultado',{
 skip:process.env.EAA_TEST_POSTGRES_LOCAL!=='1'
},async()=>{
 const pool=await require('./helpers/postgres-local').crearPostgresLocal();
 let releaseGate,firstImport,secondImport;
 try{
  const {source,passengerId}=await fixture(pool);
  const original=(await pool.query('select * from pasajeros where id=$1',[passengerId])).rows[0];
  const person=(await pool.query("insert into personas(nombre,numero_documento) values('Segunda persona ficticia','00990113') returning id")).rows[0];
  const second=(await pool.query("insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado) values($1,$2,$3,$4,$5,'activo') returning id",[person.id,original.viaje_id,original.grupo_id,original.contrato_id,original.plan_pago_id])).rows[0];
  const conflicting=structuredClone(source);conflicting.pasajero.dni='00990113';
  const rename=key=>key+'-otra-persona';
  for(const revision of conflicting.revisiones){revision.clave=rename(revision.clave);if(revision.autorizacion){revision.autorizacion.clave=rename(revision.autorizacion.clave);revision.autorizacion.pagosArrastrados=revision.autorizacion.pagosArrastrados.map(rename);}}
  for(const movement of conflicting.movimientos){movement.clave=rename(movement.clave);if(movement.pagoClave)movement.pagoClave=rename(movement.pagoClave);}
  let priorReached;const reached=new Promise(resolve=>{priorReached=resolve;}),gate=new Promise(resolve=>{releaseGate=resolve;});
  const first=await pool.connect(),other=await pool.connect();const pid=(await other.query('select pg_backend_pid() as pid')).rows[0].pid;
  const execute=async(client,input,intercept=false)=>{try{
   await client.query('BEGIN');const wrapped=intercept?{async query(sql,args){const result=await client.query(sql,args);if(sql.includes('select detalle from eventos_administrativos')){priorReached();await gate;}return result;}}:client;
   const result=await applyHistoricalRevisions(wrapped,input,{lote:'lote-concurrente'});await client.query('COMMIT');return {ok:true,result};
  }catch(error){await client.query('ROLLBACK');return {ok:false,error};}finally{client.release();}};
  firstImport=execute(first,source,true);await reached;
  secondImport=execute(other,conflicting);
  let waiting=false;
  for(const deadline=Date.now()+3000;Date.now()<deadline;){
   const state=(await pool.query('select wait_event from pg_stat_activity where pid=$1',[pid])).rows[0];if(state?.wait_event==='advisory'){waiting=true;break;}
   await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.equal(waiting,true,'la segunda persona debe esperar el bloqueo de lote, no avanzar hasta su prior vacío');
  releaseGate();const results=await Promise.all([firstImport,secondImport]);assert.equal(results[0].ok,true);assert.equal(results[1].ok,false);assert.equal(results[1].error.statusCode,409);
  assert.equal((await pool.query("select count(*)::int as n from eventos_administrativos where entidad='importacion_revisiones_local' and accion='aplicar'")).rows[0].n,1);
  assert.equal((await pool.query('select count(*)::int as n from cuentas_pasajeros where pasajero_id=$1',[second.id])).rows[0].n,0);
  const retries=await Promise.all([run(pool,source,'lote-concurrente'),run(pool,source,'lote-concurrente')]);assert.ok(retries.every(r=>r.reaplicado));
 }finally{releaseGate?.();await Promise.allSettled([firstImport,secondImport].filter(Boolean));db.__test.setPool(null);await pool.close();}
});

test('UUID textuales en mayúsculas conservan fuente, procedencia y hash durante aplicación y replay',async()=>{
 for(const fields of [['grupoId'],['viajeId'],['planAsignadoId'],['grupoId','viajeId','planAsignadoId']]) {
  const pool=await crearPoolLocal();try{
   const {source,passengerId}=await fixture(pool);
   for(const field of fields)source.pasajero[field]=source.pasajero[field].toUpperCase();
   const raw=JSON.stringify(source),sourceHash=require('node:crypto').createHash('sha256').update(raw).digest('hex');
   assert.ok(validateHistoricalRevisions(source).events.length>0);
   assert.equal((await run(pool,source)).reaplicado,false);
   assert.equal(JSON.stringify(source),raw,'normalizar la comparación no debe modificar la fuente');
   const event=(await pool.query("select detalle from eventos_administrativos where entidad='importacion_revisiones_local' and accion='aplicar'")).rows[0].detalle;
   assert.equal(event.huella,sourceHash);assert.equal(event.plan_asignado_original_id,source.pasajero.planAsignadoId);
   const before=await snapshot(pool);assert.equal((await run(pool,source)).reaplicado,true);assert.deepEqual(await snapshot(pool),before);assert.equal(JSON.stringify(source),raw);
   const canonical=structuredClone(source);for(const field of fields)canonical.pasajero[field]=canonical.pasajero[field].toLowerCase();
   if(JSON.stringify(canonical)!==raw)await assert.rejects(run(pool,canonical),/fuente o la historia/);
   const account=await accounts.summary(passengerId);assert.equal(account.saldo_centavos,'6000');assert.equal(account.cuenta.revision_cuenta,2);
  }finally{db.__test.setPool(null);await pool.close();}
 }
});

async function accreditationPool(){return process.env.EAA_TEST_POSTGRES_LOCAL==='1'?require('./helpers/postgres-local').crearPostgresLocal():crearPoolLocal();}
function accreditation(source,payment='pago-vigente',overrides={}) {
 return {tipo:'acreditacion',clave:'extracto-'+payment,registradoEn:'2024-01-20T12:00:00.000Z',operadorOriginal:'Tesorería histórica explícita',pagoClave:payment,cuenta:'Cuenta ficticia histórica',referenciaExtracto:'EXTRACTO-FICTICIO',fechaAcreditacion:'2024-01-19',moneda:'ARS',monto:'40',procedencia:{fuente:'Extracto ficticio original',referencia:'Folio ficticio 19'},...overrides};
}
test('acreditación ARS original entre revisiones conserva origen, saldos, copia y replay sin tocar Caja',async()=>{
 const pool=await accreditationPool();try{
  const {source,passengerId}=await fixture(pool);source.movimientos.push(accreditation(source));
  const original=JSON.stringify(source),result=await run(pool,source);
  assert.equal(result.acreditaciones,1);assert.equal(result.revisiones,2);
  const bank=(await pool.query("select *,fecha_acreditacion::text as fecha,(creada_en at time zone 'UTC')::text as creada from conciliaciones_transferencia")).rows[0];
  assert.equal(bank.cuenta,'Cuenta ficticia histórica');assert.equal(bank.referencia,'EXTRACTO-FICTICIO');assert.equal(String(bank.monto_centavos),'4000');assert.equal(bank.moneda,'ARS');assert.equal(bank.fecha,'2024-01-19');assert.match(bank.creada,/2024-01-20 12:00:00/);assert.equal(bank.actor,'importacion_revisiones_local');
  const audit=(await pool.query("select detalle,(created_at at time zone 'UTC')::text as fecha from eventos_administrativos where accion='conciliar_transferencia'")).rows[0];
  assert.deepEqual(audit.detalle.procedenciaAcreditacion,source.movimientos.at(-1).procedencia);assert.equal(audit.detalle.operadorOriginal,'Tesorería histórica explícita');assert.match(audit.fecha,/2024-01-20 12:00:00/);
  assert.equal((await accounts.summary(passengerId)).saldo_centavos,'6000');assert.equal((await pool.query('select count(*)::int as n from caja_sesiones')).rows[0].n,0);
  assert.equal((await run(pool,source)).reaplicado,true);assert.equal(JSON.stringify(source),original);
  if(pool.copiaLocal){const copy=await crearPoolLocal({copia:await pool.copiaLocal()});try{assert.equal((await run(copy,source)).reaplicado,true);}finally{await copy.close();}}
  const changed=structuredClone(source);changed.movimientos.at(-1).procedencia.referencia='Otro folio ficticio';await assert.rejects(run(pool,changed),/fuente o la historia/);
  for(const change of ["cuenta='Cuenta alterada'","referencia='REF-ALTERADA'","monto_centavos=4001","fecha_acreditacion='2024-01-18'","actor='actor-alterado'","creada_en=creada_en+interval '1 second'"]){
   const client=await pool.connect();try{await client.query('BEGIN');await adulterar(client,'update conciliaciones_transferencia set '+change);await assert.rejects(applyHistoricalRevisions(client,source,{lote:'revisiones-ficticias'}),/fuente o la historia/);}finally{await client.query('ROLLBACK');client.release();}
  }
 }finally{db.__test.setPool(null);await pool.close();}
});
test('acreditación seguida de anulación conserva extracto con efecto cero y rechaza orden, fechas y centavos inválidos',async()=>{
 const pool=await accreditationPool();try{
  const {source}=await fixture(pool);source.movimientos[0].medio='transferencia';source.movimientos[0].acreditacion='pendiente';
  source.movimientos.push(accreditation(source,'pago-anulado',{monto:'10',fechaAcreditacion:'2024-01-02',registradoEn:'2024-01-02T12:00:00.000Z'}));
  const baseline=await snapshot(pool);
  for(const modify of [m=>m.registradoEn='2024-01-03T12:00:00.000Z',m=>m.monto='10.01',m=>m.moneda='USD',m=>m.fechaAcreditacion='2024-02-30',m=>m.fechaAcreditacion='2024-01-01',m=>m.fechaAcreditacion='2024-01-03',m=>m.procedencia.fuente='',m=>m.pagoClave='pago-posterior']){
   const changed=structuredClone(source);modify(changed.movimientos.at(-1));await assert.rejects(run(pool,changed),e=>e.code==='EAA_HISTORICAL_REVISIONS');assert.deepEqual(await snapshot(pool),baseline);
  }
  await run(pool,source);const row=(await pool.query('select p.estado,c.monto_centavos::text as monto from conciliaciones_transferencia c join pagos_manuales p on p.id=c.pago_id')).rows[0];assert.deepEqual(row,{estado:'anulado',monto:'1000'});
  assert.equal((await run(pool,source)).reaplicado,true);
 }finally{db.__test.setPool(null);await pool.close();}
});
test('extracto ya existente provoca rollback tardío completo, sin eliminar historial ajeno',async()=>{
 const pool=await accreditationPool();try{
  const {source}=await fixture(pool);source.movimientos.push(accreditation(source));
  await pool.query(`insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,medio,concepto,actor_username)
   select $1,id,'2024-01-01',4000,'transferencia','Cobro ajeno ficticio','admin' from pasajeros`,[randomUUID()]);
  const person=(await pool.query("insert into personas(nombre,numero_documento) values('Otra persona ficticia','00990113') returning id")).rows[0];
  const other=(await pool.query(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado) select $1,viaje_id,grupo_id,contrato_id,plan_pago_id,'activo' from pasajeros limit 1 returning id`,[person.id])).rows[0];
  await adulterar(pool,'update pagos_manuales set pasajero_id=$1',[other.id]);
  await pool.query("insert into conciliaciones_transferencia(pago_id,cuenta,referencia,moneda,monto_centavos,fecha_acreditacion,actor) select id,'cuenta ficticia histórica','extracto-ficticio','ARS',4000,'2024-01-19','admin' from pagos_manuales");
  const baseline=await snapshot(pool),bank=(await pool.query('select to_jsonb(c) as item from conciliaciones_transferencia c')).rows;
  await assert.rejects(run(pool,source),e=>{assert.match(e.message,/se revirtió/);assert.equal(e.observaciones[0].hoja,'MOVIMIENTOS');assert.equal(e.observaciones[0].fila,8);assert.equal(e.observaciones[0].celda,'registro');return true;});assert.deepEqual(await snapshot(pool),baseline);assert.deepEqual((await pool.query('select to_jsonb(c) as item from conciliaciones_transferencia c')).rows,bank);
 }finally{db.__test.setPool(null);await pool.close();}
});

test('replay legacy mantiene hash previo pero rechaza una acreditación ajena a su fuente',async()=>{
 const pool=await accreditationPool();try{
  const {source}=await fixture(pool);await run(pool,source);
  await pool.query(`insert into conciliaciones_transferencia(pago_id,cuenta,referencia,moneda,monto_centavos,fecha_acreditacion,actor) select id,'Cuenta posterior ficticia','REF-POSTERIOR','ARS',monto_centavos,'2024-01-20','admin' from pagos_manuales where referencia='REF-PREVIO'`);
  const before=(await pool.query('select to_jsonb(c) as item from conciliaciones_transferencia c')).rows;
  await assert.rejects(run(pool,source),/acreditaciones ausentes/);assert.deepEqual((await pool.query('select to_jsonb(c) as item from conciliaciones_transferencia c')).rows,before);
 }finally{db.__test.setPool(null);await pool.close();}
});

test('diagnósticos de revisiones conservan filas originales, rollback, texto fijo y ausencia de datos personales',async()=>{
 const pool=await accreditationPool();try{
  const {source}=await fixture(pool),baseline=await snapshot(pool);
  const check=(error,hoja,fila,celda)=>{assert.equal(error.code,'EAA_HISTORICAL_REVISIONS');assert.equal(error.statusCode,409);assert.equal(error.observaciones.length,1);const o=error.observaciones[0];assert.equal(o.hoja,hoja);assert.equal(o.fila,fila);assert.equal(o.celda,celda);assert.doesNotMatch(JSON.stringify(error),/DATO-PRIVADO|00990112|REF-PREVIO|Cuenta ficticia/);return true;};
  const plan=structuredClone(source);plan.revisiones[1].plan.total='DATO-PRIVADO';assert.throws(()=>validateHistoricalRevisions(plan),e=>check(e,'REVISIONES',2,'plan.total'));
  for(const field of ['totalCobrado','saldoAnterior','nuevoSaldo']){const changed=structuredClone(source);changed.revisiones[1].autorizacion[field]='DATO-PRIVADO';assert.throws(()=>validateHistoricalRevisions(changed),e=>check(e,'REVISIONES',2,'autorizacion.'+field));}
  for(const field of ['numero','concepto','monto']){const changed=structuredClone(source);changed.revisiones[1].plan.cuotas[1][field]=field==='concepto'?'':'DATO-PRIVADO';assert.throws(()=>validateHistoricalRevisions(changed),e=>check(e,'REVISIONES',2,'plan.cuotas[1].'+field));}
  for(const field of ['clave','registradoEn','operadorOriginal']){const changed=structuredClone(source);changed.movimientos[2][field]='';assert.throws(()=>validateHistoricalRevisions(changed),e=>check(e,'MOVIMIENTOS',3,field));}
  const credit=structuredClone(source);credit.revisiones[1].autorizacion.creditoPorCuota[0].monto='24';const raw=JSON.stringify(credit);
  await assert.rejects(run(pool,credit),e=>check(e,'REVISIONES',2,'autorizacion'));assert.equal(JSON.stringify(credit),raw);assert.deepEqual(await snapshot(pool),baseline);
  const late=structuredClone(source);late.movimientos.unshift({tipo:'anulacion',clave:'anulacion-arrastre',registradoEn:'2024-03-03T10:00:00.000Z',operadorOriginal:'DATO-PRIVADO',pagoClave:'pago-vigente',motivo:'DATO-PRIVADO del original'});
  await assert.rejects(run(pool,late),e=>{assert.match(e.message,/falló y se revirtió/);return check(e,'MOVIMIENTOS',1,'registro');});assert.deepEqual(await snapshot(pool),baseline);
  const overpaid=structuredClone(source);overpaid.movimientos.unshift({tipo:'imputacion',clave:'imputacion-excesiva',registradoEn:'2024-03-02T11:00:00.000Z',operadorOriginal:'DATO-PRIVADO',pagoClave:'pago-posterior',revision:2,cuotaNumero:2,monto:'20'});
  await assert.rejects(run(pool,overpaid),e=>{assert.match(e.message,/falló y se revirtió/);return check(e,'MOVIMIENTOS',1,'registro');});assert.deepEqual(await snapshot(pool),baseline);
  const bank=structuredClone(source);bank.movimientos.unshift(accreditation(bank));
  const client=await pool.connect();try{
   await client.query('BEGIN');const wrapped={query:async(sql,args)=>{if(sql.includes('insert into conciliaciones_transferencia'))throw Object.assign(new Error('DATO-PRIVADO SQL'),{detail:'Cuenta ficticia secreta',query:sql,params:args});return client.query(sql,args);}};
   await assert.rejects(applyHistoricalRevisions(wrapped,bank,{lote:'banco-error'}),e=>{assert.match(e.message,/falló y se revirtió/);return check(e,'MOVIMIENTOS',1,'registro');});assert.deepEqual(await snapshot(client),baseline);await client.query('COMMIT');
  }finally{client.release();}
  const invalid=structuredClone(source);invalid.movimientos[0].fecha='DATO-PRIVADO';assert.throws(()=>validateHistoricalRevisions(invalid),e=>check(e,'MOVIMIENTOS',1,'fecha'));
  assert.throws(()=>validateHistoricalRevisions({}),e=>{assert.equal(Object.hasOwn(e.observaciones[0],'fila'),false);return true;});
  await run(pool,source);const replay=structuredClone(source);replay.procedencia.referencia='Otra referencia ficticia';
  await assert.rejects(run(pool,replay),e=>check(e,'REVISIONES',undefined,'replay'));
 }finally{db.__test.setPool(null);await pool.close();}
});
