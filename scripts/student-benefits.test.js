const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:'Prueba-liberados-local-42'});
const db=require('../lib/db');
const ledger=require('../lib/payments-ledger');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {seedStudentDemo}=require('./helpers/demo-estudiantil');
const {createAppServer}=require('../server');
const {todayInCordoba}=require('../lib/student-delinquency');

for (const category of ['estudiantil','mixto']) test(`los liberados se proyectan y confirman con la regla del contrato en viajes ${category}`,async()=>{
 const pool=await crearPoolLocal();
 db.__test.setPool(pool);
 const server=createAppServer();
 try {
  await seedStudentDemo(pool);
  const {rows:[contract]}=await pool.query("select id,viaje_id from contratos where codigo_contrato='66727'");
  const path='/api/admin/atencion/contratos/'+contract.id+'/liberados';
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie;
  async function call(path,body) {
   return fetch(origin+path,{method:body?'POST':'GET',headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),
    ...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  }
  assert.equal((await call(path)).status,401);
  cookie=(await call('/api/admin/login',{username:'admin',password:process.env.EAA_ADMIN_PASSWORD})).headers.get('set-cookie').split(';')[0];
  assert.equal((await (await call(path)).json()).regla,null);
  const rule={revision:0,cadaPasajeros:2,diasControl:60,porcentajeGrupal:100,pagoTotal:false,puntualidad:false,sinAtrasos:false,referencia:'Cláusula ficticia del contrato'};
  await pool.query("update viajes set categoria='turismo' where id=$1",[contract.viaje_id]);
  assert.equal((await call(path)).status,404);
  assert.equal((await call(path,rule)).status,404);
  await pool.query("update viajes set categoria=$2 where id=$1",[contract.viaje_id,category]);
  assert.equal((await (await call(path)).json()).regla,null);

  assert.equal((await call(path,{...rule,cadaPasajeros:0})).status,400);
  const saved=await call(path,rule);
  assert.equal(saved.status,201,await saved.clone().text());
  assert.equal((await call(path,rule)).status,409);
  const initial=await (await call(path)).json();
  assert.equal(initial.proyeccion.activos,3);
  assert.equal(initial.proyeccion.elegibles,3);
  assert.equal(initial.proyeccion.cantidad,1);
  await pool.query('update viajes set fecha_salida=$2::date+90 where id=$1',[contract.viaje_id,todayInCordoba()]);
  assert.equal((await call(path+'/confirmar',{huella:initial.huella,confirmada:true})).status,409);
  await pool.query('update viajes set fecha_salida=$2::date+61 where id=$1',[contract.viaje_id,todayInCordoba()]);
  const dayBefore=await (await call(path)).json();
  assert.equal(dayBefore.puedeConfirmar,false);
  assert.equal((await call(path+'/confirmar',{huella:dayBefore.huella,confirmada:true})).status,409);
  await pool.query('update viajes set fecha_salida=$2::date+60 where id=$1',[contract.viaje_id,todayInCordoba()]);
  const dayOfControl=await (await call(path)).json();
  assert.equal(dayOfControl.proyeccion.fecha_control,todayInCordoba());
  assert.equal(dayOfControl.puedeConfirmar,true);
  const documentId=randomUUID();
  await pool.query(`insert into documentos
    (id,entidad_tipo,entidad_id,contrato_id,tipo_documento,storage_path,estado,nombre_original,
      mime_type,tamano_bytes,sha256,uploaded_actor)
    values($1,'contrato',$2,$2,'contrato_firmado',$3,'aprobado','Contrato ficticio.pdf',
      'application/pdf',10,$4,'admin')`,
  [documentId,contract.id,`privados/${contract.id}/${documentId}.pdf`,'a'.repeat(64)]);
  await require('../lib/group-contract').recordSigned(contract.id,{documentoId:documentId,
    fechaFirma:todayInCordoba(),confirmada:true,revision:1,condiciones:'Condiciones ficticias',
    servicios:'Servicios ficticios'},'admin');
  const {rows:[signed]}=await pool.query("select datos->>'fecha_salida' as departure from condiciones_contratos_firmados where contrato_id=$1",[contract.id]);
  await pool.query('update viajes set fecha_salida=$2::date+90 where id=$1',[contract.viaje_id,todayInCordoba()]);
  const due=await (await call('/api/admin/atencion/contratos/listado?pendiente=liberados')).json();
  assert.deepEqual(due.rows.map(row=>[row.id,row.fecha_salida]),[[contract.id,signed.departure]]);
  const inbox=await (await call('/api/admin/atencion/inicio')).json();
  assert.equal(inbox.controles_liberados_pendientes,1);
  const unchanged=await (await call(path)).json();
  assert.equal(unchanged.proyeccion.fecha_control,dayOfControl.proyeccion.fecha_control);
  assert.equal(unchanged.puedeConfirmar,true);
  const changed=await call(path,{...rule,revision:1,cadaPasajeros:1,porcentajeGrupal:0,pagoTotal:true});
  assert.equal(changed.status,201,await changed.clone().text());
  const beforePayment=await (await call(path)).json();
  assert.equal(beforePayment.proyeccion.elegibles,0);
  const {rows:[pax]}=await pool.query("select pasajero_id from pagos_manuales where monto_centavos=67500000");
  const cash=require('../lib/cash-register');
  const shift=await cash.open({id:randomUUID(),inicial:{ARS:'0'}},'admin');
  const paymentInput={pasajeroId:pax.pasajero_id,fecha:todayInCordoba(),monto:'1350',medio:'efectivo',
    moneda:'USD',cajaSesionId:shift.id,cotizacion:'1000',cotizacionConfirmada:true,concepto:'Cobro ficticio convertido'};
  const received=await ledger.create({id:randomUUID(),...paymentInput},'admin');
  assert.equal((await (await call(path)).json()).proyeccion.elegibles,1);
  await ledger.annul(received.pago.id,{version:received.pago._version,motivo:'Corrección ficticia de la moneda'},'admin');
  assert.equal((await (await call(path)).json()).proyeccion.elegibles,0);
  await ledger.create({id:randomUUID(),...paymentInput},'admin');
  await pool.query('update viajes set fecha_salida=$2::date+30 where id=$1',[contract.viaje_id,todayInCordoba()]);
  assert.equal((await call(path+'/confirmar',{huella:beforePayment.huella,confirmada:true})).status,409);
  const current=await (await call(path)).json();
  assert.equal(current.proyeccion.elegibles,1);
  assert.equal(current.proyeccion.cantidad,1);
  assert.equal(current.puedeConfirmar,true);
  const confirmations=await Promise.all([0,1].map(()=>call(path+'/confirmar',{huella:current.huella,confirmada:true})));
  assert.deepEqual(confirmations.map(r=>r.status).sort(),[200,201]);
  const result=await (await call(path)).json();
  assert.equal(result.candidatos.length,3);
  assert.equal((await (await call('/api/admin/atencion/inicio')).json()).controles_liberados_pendientes,0);
  const assignment={pasajeroId:pax.pasajero_id,referencia:'Asignación ficticia documentada'};
  assert.equal((await call(path+'/asignar',{...assignment,pasajeroId:randomUUID()})).status,409);
  const claims=await Promise.all([0,1].map(()=>call(path+'/asignar',assignment)));
  assert.deepEqual(claims.map(r=>r.status).sort(),[200,201]);
  const full=await (await call(path)).json();
  assert.equal(full.asignaciones.length,1);
  const portfolio=await (await call('/api/admin/finanzas/cartera?q=66727')).json();
  assert.equal(portfolio.movimientos[0].liberados,1);
  assert.equal(portfolio.movimientos[0].asignados,1);
  assert.equal(full.asignaciones[0].cupo,1);
  assert.equal(full.candidatos.length,0);
  const another=result.candidatos.find(row=>row.id!==pax.pasajero_id);
  assert.equal((await call(path+'/asignar',{...assignment,pasajeroId:another.id})).status,409);
  const detail=await (await call('/api/admin/atencion/pasajeros/'+pax.pasajero_id)).json();
  assert.equal(detail.liberados[0].codigo_contrato,'66727');
  await assert.rejects(pool.query('delete from asignaciones_liberados where contrato_id=$1',[contract.id]),/historial/);
  assert.equal(result.confirmacion.cantidad,1);
  assert.equal(result.confirmacion.revision,2);
  assert.equal((await call(path,{...rule,revision:2})).status,409);
  await assert.rejects(pool.query('update confirmaciones_liberados set cantidad=7 where contrato_id=$1',[contract.id]),/historial/);
 } finally {
  if(server.listening) await new Promise(resolve=>server.close(resolve));
  await pool.close();
 }
});
