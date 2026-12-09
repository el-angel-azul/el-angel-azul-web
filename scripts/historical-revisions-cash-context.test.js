require('./helpers/sin-secretos');
const {adulterar}=require('./helpers/adulterar');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'base-ficticia-contexto-caja'});
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const db=require('../lib/db'),accounts=require('../lib/student-accounts');
const {applyHistoricalRevisions:apply}=require('./helpers/historical-revisions');
const {prepareHistoricalCashContext:prepare}=require('./helpers/historical-cash-context');
const poolFor=()=>process.env.EAA_TEST_POSTGRES_LOCAL==='1'?require('./helpers/postgres-local').crearPostgresLocal():require('./helpers/pglite-pool').crearPoolLocal();
async function fixture(pool){
 const {historia,passengerId}=await require('./helpers/revisions-local-fixture').seedLocalRevisionsTarget(pool);
 const person=(await pool.query("insert into personas(nombre,numero_documento) values('Otra persona ficticia','00990071') returning id")).rows[0];
 const other=(await pool.query(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado) select $1,viaje_id,grupo_id,contrato_id,plan_pago_id,'activo' from pasajeros where id=$2 returning id`,[person.id,passengerId])).rows[0];
 const second=structuredClone(historia);second.pasajero.dni='00990071';
 const histories=[{clave:'primera',fuente:historia},{clave:'segunda',fuente:second}];
 for(const h of histories){h.fuente.movimientos[0].medio='efectivo';h.fuente.movimientos[0].acreditacion=null;}
 const origin={fuente:'Turno ficticio original',referencia:'Referencia de turno reservada'};
 const payments=histories.map((h,i)=>{const q=h.fuente.movimientos[0],p=h.fuente.pasajero;return {tipo:'cobro',clave:'recibo-'+h.clave,secuencia:i+2,registradoEn:q.registradoEn.replace('10:00',i===0?'10:00':'10:30'),operadorOriginal:q.operadorOriginal,procedencia:{...origin},fecha:q.fecha,vinculo:{unidad:'estudiantil',contratoCodigo:p.contratoCodigo,dni:p.dni,grupoId:p.grupoId,viajeId:p.viajeId},medio:q.medio,montoArsCentavos:'4000',conversion:i===0?{moneda:'USD',recibidoCentavos:'100',cotizacionMicros:'40000000'}:null,concepto:q.concepto,referencia:q.referencia};});
 for(let i=0;i<2;i++)histories[i].fuente.movimientos[0].registradoEn=payments[i].registradoEn;
 const turismo={tipo:'cobro',clave:'recibo-turismo',secuencia:4,registradoEn:'2024-01-04T12:00:00.000Z',operadorOriginal:'Turismo original',procedencia:{...origin},fecha:'2024-01-04',vinculo:{unidad:'turismo',paqueteId:null,paquete:'Paquete ficticio',cliente:null,tipoCobro:'sena'},medio:'qr',montoArsCentavos:'1000',conversion:null,concepto:'Seña ficticia',referencia:'QR-FICTICIO'};
 const turno={formato:1,procedencia:{...origin},movimientosCompletos:true,sesion:{clave:'turno-documentado',abiertaEn:'2024-01-04T08:00:00.000Z',abiertaPor:'Caja original',secuenciaApertura:1,cerradaEn:'2024-01-04T20:00:00.000Z',cerradaPor:'Caja original',secuenciaCierre:5,inicial:{ARS:'0',USD:'0'},observacion:''},movimientos:[...payments,turismo],arqueo:{ingresos:[{moneda:'USD',medio:'efectivo',centavos:'100'},{moneda:'ARS',medio:'efectivo',centavos:'4000'},{moneda:'ARS',medio:'qr',centavos:'1000'}],ingresosPorUnidad:[{moneda:'USD',medio:'efectivo',unidad:'estudiantil',centavos:'100'},{moneda:'ARS',medio:'efectivo',unidad:'estudiantil',centavos:'4000'},{moneda:'ARS',medio:'qr',unidad:'turismo',centavos:'1000'}],egresos:[],devoluciones:[],esperado:{ARS:'4000',USD:'100'},contado:{ARS:'4000',USD:'100'},diferencia:{ARS:'0',USD:'0'}}};
 const paquete={formato:1,procedencia:{...origin},turno,historias:histories,vinculosCobros:histories.map(h=>({movimientoClave:'recibo-'+h.clave,historiaClave:h.clave,pagoClave:'cobro-anterior'})),acreditaciones:[],bajas:[]};
 return {paquete,passengers:[passengerId,other.id]};
}
function ctx(paquete,historiaClave='primera'){return {paquete,lotePaquete:'paquete-ficticio',historiaClave};}
async function reserve(client,prepared,owner=true){const s=prepared.sesion;await client.query(`insert into caja_sesiones(id,abierta_en,abierta_por,inicial,cerrada_en,cerrada_por,arqueo) values($1,$2,$3,$4,$5,$6,$7)`,[s.id,s.abierta_en,s.abierta_por,JSON.stringify(s.inicial),s.cerrada_en,s.cerrada_por,JSON.stringify(s.arqueo)]);if(owner){const e=prepared.reserva;await client.query('insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle) values($1,$2,$3,$4,$5)',[e.entidad,e.entidad_id,e.accion,e.actor_username,JSON.stringify(e.detalle)]);}}
async function applyOne(client,paquete,key){const h=paquete.historias.find(h=>h.clave===key),context=ctx(paquete,key),meta=prepare(h.fuente,context);return apply(client,h.fuente,{lote:meta.loteHijo,cajaHistorica:context});}
async function transaction(pool,op){const c=await pool.connect();try{await c.query('begin');const result=await op(c);await c.query('commit');return result;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
async function counts(pool){return (await pool.query(`select (select count(*)::int from cuentas_pasajeros) as cuentas,(select count(*)::int from pagos_manuales) as pagos,(select count(*)::int from caja_sesiones) as sesiones,(select count(*)::int from eventos_administrativos) as eventos`)).rows[0];}

test('contexto inserta divisa y sesión originales desde el primer INSERT; dos historias conservan caja actual y replay',async()=>{
 const pool=await poolFor();try{
  db.__test.setPool(pool);const {paquete,passengers}=await fixture(pool),raw=JSON.stringify(paquete),context=ctx(paquete),meta=prepare(paquete.historias[0].fuente,context),current=randomUUID();
  await pool.query("insert into caja_sesiones(id,abierta_por,inicial) values($1,'admin','{\"ARS\":\"777\"}')",[current]);
  const initial=(await pool.query('select to_jsonb(s) as row from caja_sesiones s where id=$1',[current])).rows;
  let originalInsert=false;
  await transaction(pool,async c=>{await reserve(c,meta);const wrapped={query:async(sql,args)=>{if(sql.includes('insert into pagos_manuales')&&args?.[11]==='100'){assert.ok(sql.includes('cotizacion_micros'));assert.equal(args[9],meta.sesion.id);assert.equal(args[10],'USD');assert.equal(args[12],'40000000');originalInsert=true;}return c.query(sql,args);}};await applyOne(wrapped,paquete,'primera');await applyOne(c,paquete,'segunda');
   const t=paquete.turno.movimientos[2];await c.query(`insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,medio,concepto,referencia,actor_username,created_at,caja_sesion_id,paquete_turismo,cliente_turismo,tipo_cobro_turismo) values($1,null,$2,$3,$4,$5,$6,'importacion_caja_historica_local',$7,$8,$9,null,'sena')`,[meta.movimientoIds.get(t.clave),t.fecha,t.montoArsCentavos,t.medio,t.concepto,t.referencia,t.registradoEn,meta.sesion.id,t.vinculo.paquete]);});
  assert.equal(originalInsert,true);assert.equal(JSON.stringify(paquete),raw);
  for(const id of passengers){const s=await accounts.summaryWithClient(pool,id);assert.equal(s.cuenta.revision_cuenta,2);assert.equal(s.saldo_centavos,'6000');}
  const received=(await pool.query(`select coalesce(moneda_recibida,moneda) as moneda,medio,sum(coalesce(recibido_centavos,monto_centavos))::text as centavos from pagos_manuales where caja_sesion_id=$1 group by 1,2`,[meta.sesion.id])).rows;
  assert.deepEqual(received.sort((a,b)=>a.moneda.localeCompare(b.moneda)||a.medio.localeCompare(b.medio)),[...paquete.turno.arqueo.ingresos].sort((a,b)=>a.moneda.localeCompare(b.moneda)||a.medio.localeCompare(b.medio)));
  const before=await counts(pool);for(const key of ['primera','segunda'])assert.equal((await transaction(pool,c=>applyOne(c,paquete,key))).reaplicado,true);assert.deepEqual(await counts(pool),before);
  assert.deepEqual((await pool.query('select to_jsonb(s) as row from caja_sesiones s where id=$1',[current])).rows,initial);
  await assert.rejects(transaction(pool,c=>apply(c,paquete.historias[0].fuente,{lote:meta.loteHijo})),/fuente o la historia/);
 }finally{db.__test.setPool(null);await pool.close();}
});
test('no adopta sesión ajena ni altera historias si falta reserva o cambia snapshot/origen',async()=>{
 const pool=await poolFor();try{
  db.__test.setPool(pool);const {paquete}=await fixture(pool),meta=prepare(paquete.historias[0].fuente,ctx(paquete));
  await transaction(pool,c=>reserve(c,meta,false));const before=await counts(pool);await assert.rejects(transaction(pool,c=>applyOne(c,paquete,'primera')));assert.deepEqual(await counts(pool),before);
  await adulterar(pool,'delete from caja_sesiones where id=$1',[meta.sesion.id]);await transaction(pool,c=>reserve(c,meta));
  const assertMicroTamper=async()=>{for(const field of ['abierta_en','cerrada_en']){const c=await pool.connect();try{await c.query('begin');await adulterar(c,`update caja_sesiones set ${field}=${field}+interval '0.000001 second' where id=$1`,[meta.sesion.id]);const state=await counts(c);await assert.rejects(applyOne(c,paquete,'primera'));assert.deepEqual(await counts(c),state);}finally{await c.query('rollback');c.release();}}};
  await assertMicroTamper();await transaction(pool,c=>applyOne(c,paquete,'primera'));await assertMicroTamper();
  for(const sql of ["update caja_sesiones set arqueo=jsonb_set(arqueo,'{contado,USD}','\"101\"') where cerrada_en is not null","update eventos_administrativos set detalle=jsonb_set(detalle,'{huella}','\"alterada\"') where accion='preparar'"]){const c=await pool.connect();try{await c.query('begin');await adulterar(c,sql);await assert.rejects(applyOne(c,paquete,'primera'));}finally{await c.query('rollback');c.release();}}
  for(const corruption of ['otro-pasajero','turismo','egreso']){const c=await pool.connect();try{
   await c.query('begin');if(corruption==='otro-pasajero')await c.query(`insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,medio,concepto,actor_username,caja_sesion_id) select $1,id,'2024-01-04',1,'efectivo','Contaminación ficticia','admin',$2 from pasajeros where persona_id in(select id from personas where numero_documento='00990071')`,[randomUUID(),meta.sesion.id]);
   else if(corruption==='turismo')await c.query(`insert into pagos_manuales(id,fecha,monto_centavos,medio,concepto,actor_username,caja_sesion_id,paquete_turismo,tipo_cobro_turismo) values($1,'2024-01-04',1,'efectivo','Extra ficticio','admin',$2,'Ajeno','sena')`,[randomUUID(),meta.sesion.id]);
   else await c.query(`insert into caja_egresos(id,sesion_id,moneda,monto_centavos,concepto,actor) values($1,$2,'ARS',1,'Extra ficticio','admin')`,[randomUUID(),meta.sesion.id]);
   const before=await counts(c);await assert.rejects(applyOne(c,paquete,'primera'));assert.deepEqual(await counts(c),before);
  }finally{await c.query('rollback');c.release();}}
  const changed=structuredClone(paquete);changed.procedencia.referencia='Otro origen ficticio';await assert.rejects(transaction(pool,c=>applyOne(c,changed,'primera')));
 }finally{db.__test.setPool(null);await pool.close();}
});
test('rechaza fuente incompleta o tramo no soportado y un fallo tardío revierte las dos historias',async()=>{
 const pool=await poolFor();try{
  db.__test.setPool(pool);const {paquete}=await fixture(pool);
  for(const change of [p=>p.vinculosCobros.pop(),p=>p.vinculosCobros.push(p.vinculosCobros[0]),p=>p.bajas.push({fuente:'no implementada'}),p=>p.acreditaciones.push({fuente:'no implementada'}),p=>p.historias[0].fuente.movimientos[0].monto='40.01',p=>p.turno.movimientosCompletos=false]){const changed=structuredClone(paquete);change(changed);assert.throws(()=>prepare(changed.historias[0].fuente,ctx(changed)));}
  const bad=structuredClone(paquete);bad.historias[1].fuente.movimientos.at(-1).monto='20.01';const meta=prepare(bad.historias[0].fuente,ctx(bad)),before=await counts(pool);
  await assert.rejects(transaction(pool,async c=>{await reserve(c,meta);await applyOne(c,bad,'primera');await applyOne(c,bad,'segunda');}),/se revirtió/);assert.deepEqual(await counts(pool),before);
 }finally{db.__test.setPool(null);await pool.close();}
});

test('PostgreSQL: todos los hijos se reservan antes de pasajeros y sesión; otro hijo espera sin deadlock',{skip:process.env.EAA_TEST_POSTGRES_LOCAL!=='1',timeout:30000},async()=>{
 const pool=await poolFor();let a,b,pending;
 try{
  db.__test.setPool(pool);const {paquete}=await fixture(pool),meta=prepare(paquete.historias[0].fuente,ctx(paquete));await transaction(pool,c=>reserve(c,meta));
  a=await pool.connect();b=await pool.connect();for(const c of [a,b])await c.query("set statement_timeout='8s'");
  const aPid=(await a.query('select pg_backend_pid() as pid')).rows[0].pid,bPid=(await b.query('select pg_backend_pid() as pid')).rows[0].pid;assert.notEqual(aPid,bPid);
  await a.query('begin');await b.query('begin');await applyOne(a,paquete,'primera');
  pending=applyOne(b,paquete,'segunda').then(result=>({result}),error=>({error}));
  let blocked=false;for(const deadline=Date.now()+3000;Date.now()<deadline;){const r=(await pool.query('select wait_event,pg_blocking_pids(pid) as blockers from pg_stat_activity where pid=$1',[bPid])).rows[0];if(r?.wait_event==='advisory'&&r.blockers.includes(aPid)){blocked=true;break;}await new Promise(r=>setTimeout(r,10));}
  assert.equal(blocked,true);assert.equal((await applyOne(a,paquete,'segunda')).reaplicado,false,'el primer coordinador puede avanzar al otro hijo sin esperar un lock que retuvo el segundo');
  await a.query('commit');const outcome=await pending;assert.ifError(outcome.error);assert.equal(outcome.result.reaplicado,true);await b.query('commit');
 }finally{db.__test.setPool(null);if(a)await a.query('rollback');if(pending)await pending;if(b)await b.query('rollback');a?.release();b?.release();await pool.close();}
});
