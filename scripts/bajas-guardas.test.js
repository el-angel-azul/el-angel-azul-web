// Guardas de dinero de la baja: la cuenta no puede cambiar entre preparar,
// aprobar y ejecutar, y la baja ejecutada congela cobros e imputaciones.
// Con cuotas vencidas la baja se concreta y registra la deuda; una autorizada sin concretar se cancela.
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:'Prueba-bajas-guardas-42'});
const db=require('../lib/db'),accounts=require('../lib/student-accounts'),delinquency=require('../lib/student-delinquency');
const {crearPoolLocal}=require('./helpers/pglite-pool'),{createAppServer}=require('../server');
const postgres=process.env.EAA_TEST_POSTGRES_LOCAL==='1';
let pool,server,base,admin,plan,configured,trip,group,contract,dni=46100000;

async function call(path,body){
 const r=await fetch(base+path,{method:body?'POST':'GET',headers:{Origin:base,...(admin?{Cookie:admin}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return {status:r.status,body:await r.json()};
}
async function pasajero() {
 const {rows:[person]}=await pool.query("insert into personas(nombre,numero_documento) values('Pasajero ficticio',$1) returning id",[String(dni++)]);
 const {rows:[pax]}=await pool.query(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado)
  values($1,$2,$3,$4,$5,'activo') returning id`,[person.id,trip,group,contract,plan]);
 await accounts.confirm(pax.id,{planId:plan,version:configured.version,planVersion:configured.planVersion},'admin');
 return pax.id;
}
async function pagar(pax,monto) {
 const r=await call('/api/admin/pagos',{id:randomUUID(),pasajeroId:pax,fecha:delinquency.todayInCordoba(),monto,medio:'transferencia',concepto:'Cobro ficticio',referencia:''});
 assert.equal(r.status,201,JSON.stringify(r.body));
 return r.body.pago;
}
const imputar=(pago,cuotaId,monto)=>call('/api/admin/finanzas/imputaciones',{id:randomUUID(),pagoId:pago.id,cuotaId,monto});
const anular=pago=>call('/api/admin/pagos/'+pago.id+'/anular',{version:pago._version,motivo:'Anulación ficticia'});
async function alDia(pax) {
 const pago=await pagar(pax,'100');
 assert.equal((await imputar(pago,(await accounts.summary(pax)).cuotas[0].id,'100')).status,201);
 return pago;
}
// Solicitud autorizada con su liquidación preparada sobre la cuenta actual.
async function bajaLiquidada(pax) {
 const id=randomUUID(),stage='/api/admin/atencion/pasajeros/'+pax+'/bajas/'+id;
 assert.equal((await call('/api/admin/atencion/pasajeros/'+pax+'/bajas',{id,canal:'presencial',motivo:'Baja ficticia de prueba'})).status,201);
 assert.equal((await call(stage+'/decision',{estado:'autorizada',nombreAutoriza:'Dueño ficticio',decision:'Autoriza la baja ficticia',decisionConfirmada:true})).status,200);
 const cuenta=await accounts.summary(pax);
 const r=await call(stage+'/liquidacion',{id:randomUUID(),revision:0,pagadoCentavos:cuenta.pagado_centavos,saldoCentavos:cuenta.saldo_centavos,
  clausula:'Cláusula ficticia de prueba',valorViaje:'200',retencion:'0',devolucion:'0'});
 assert.equal(r.status,201,JSON.stringify(r.body));
 const liquidacionId=r.body.liquidacion.id;
 return {
  id,
  aprobar:()=>call(stage+'/aprobar-liquidacion',{liquidacionId,autoridad:'Dueño ficticio',autorizacionConfirmada:true}),
  ejecutar:()=>call(stage+'/ejecutar',{liquidacionId,ejecucionConfirmada:true}),
  cancelar:(motivo='La familia decidió seguir en el viaje')=>call(stage+'/cancelar',{motivo,cancelacionConfirmada:true})
 };
}
// Todo lo que una guarda debe dejar intacto cuando rechaza.
async function foto(pax) {
 const {rows:[row]}=await pool.query(`select p.estado,
  (select count(*)::int from aprobaciones_liquidacion_baja a join liquidaciones_baja l on l.id=a.liquidacion_id
    join solicitudes_baja s on s.id=l.solicitud_id where s.pasajero_id=p.id) as aprobaciones,
  (select count(*)::int from bajas_ejecutadas b where b.pasajero_id=p.id) as bajas,
  (select count(*)::int from imputaciones_pagos i join pagos_manuales m on m.id=i.pago_id where m.pasajero_id=p.id) as imputaciones,
  (select coalesce(sum(monto_centavos),0)::text from pagos_manuales m where m.pasajero_id=p.id and m.estado='confirmado') as cobrado
  from pasajeros p where p.id=$1`,[pax]);
 const {pagado_centavos,saldo_centavos,sin_imputar_centavos,cuotas}=await accounts.summary(pax);
 return {...row,pagado_centavos,saldo_centavos,sin_imputar_centavos,cuotas:cuotas.map(q=>[q.estado,q.pendiente_centavos])};
}

test.before(async()=>{
 pool=postgres?await require('./helpers/postgres-local').crearPostgresLocal():await crearPoolLocal();
 db.__test.setPool(pool);server=createAppServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 const login=await fetch(base+'/api/admin/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:process.env.EAA_ADMIN_PASSWORD})});
 assert.equal(login.status,200);admin=login.headers.get('set-cookie').split(';')[0];
 const one=async(sql,params)=>(await pool.query(sql,params)).rows[0].id;
 const school=await one("insert into colegios(nombre) values('Colegio ficticio guardas de baja') returning id");
 trip=await one("insert into viajes(categoria,destino,titulo) values('estudiantil','Destino ficticio','Viaje ficticio bajas') returning id");
 group=await one("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5','A') returning id",[trip,school]);
 contract=await one("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,'BAJAS-GUARDAS','activo') returning id",[trip,group]);
 plan=await one("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan ficticio de bajas',2) returning id",[contract]);
 const row=(await accounts.plans()).find(p=>p.id===plan);
 // La primera cuota ya venció; la segunda queda lejos en el futuro.
 configured=await accounts.configure(plan,{version:row.version,planVersion:row.planVersion,moneda:'ARS',total:'200',cuotas:[
  {concepto:'Cuota ficticia 1',vencimiento:'2025-01-10',monto:'100'},{concepto:'Cuota ficticia 2',vencimiento:'2030-03-10',monto:'100'}]},'admin');
});
test.after(async()=>{if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});

test('aprobar la liquidación después de un cobro nuevo devuelve 409 y no cambia nada',async()=>{
 const pax=await pasajero();await alDia(pax);
 const baja=await bajaLiquidada(pax);
 await pagar(pax,'10');
 const antes=await foto(pax);
 const r=await baja.aprobar();
 assert.equal(r.status,409,JSON.stringify(r.body));
 assert.match(r.body.error,/cuenta cambiaron/);
 assert.deepEqual(await foto(pax),antes);
 assert.equal(antes.aprobaciones,0);
});

test('ejecutar la baja después de un cobro posterior a la aprobación devuelve 409 y no cambia nada',async()=>{
 const pax=await pasajero();await alDia(pax);
 const baja=await bajaLiquidada(pax);
 assert.equal((await baja.aprobar()).status,200);
 await pagar(pax,'10');
 const antes=await foto(pax);
 const r=await baja.ejecutar();
 assert.equal(r.status,409,JSON.stringify(r.body));
 assert.match(r.body.error,/cuenta cambiaron/);
 assert.deepEqual(await foto(pax),antes);
 assert.deepEqual([antes.estado,antes.bajas],['activo',0]);
});

test('con cuotas vencidas la baja se concreta, registra la deuda y no toca lo pagado',async()=>{
 const pax=await pasajero();
 // De los $100 vencidos, la familia pagó $30 imputados y $20 que quedaron sin imputar: debe $50.
 const pago=await pagar(pax,'30');await pagar(pax,'20');
 assert.equal((await imputar(pago,(await accounts.summary(pax)).cuotas[0].id,'30')).status,201);
 const baja=await bajaLiquidada(pax);
 const antes=await foto(pax);
 assert.deepEqual(antes.cuotas[0],['vencida','7000']);
 const aprobacion=await baja.aprobar();
 assert.equal(aprobacion.status,200,JSON.stringify(aprobacion.body));
 const ejecucion=await baja.ejecutar();
 assert.equal(ejecucion.status,200,JSON.stringify(ejecucion.body));
 assert.equal(String(ejecucion.body.ejecucion.deuda_vencida_centavos),'5000');
 assert.equal(String(ejecucion.body.ejecucion.saldo_cancelado_centavos),'15000');
 const despues=await foto(pax);
 assert.deepEqual([despues.estado,despues.bajas],['baja',1]);
 for(const dato of ['imputaciones','cobrado','pagado_centavos','sin_imputar_centavos']) assert.equal(despues[dato],antes[dato],dato);
 // La deuda sigue a la vista en la cuenta, en la solicitud y en el contrato.
 assert.equal((await accounts.summary(pax)).baja.deuda_vencida_centavos,'5000');
 const {body:{solicitudes}}=await call('/api/admin/atencion/pasajeros/'+pax+'/bajas');
 assert.equal(String(solicitudes[0].ejecucion.deuda_vencida_centavos),'5000');
 const {body:contrato}=await call('/api/admin/atencion/contratos/'+contract+'/cuenta?detalle=1');
 assert.equal(contrato.bajas_detalle.find(row=>row.solicitud_id===baja.id).deuda_vencida_centavos,'5000');
 assert.equal(contrato.deuda_vencida_por_bajas,'5000');
 // Repetir la ejecución devuelve la misma baja; una baja concretada ya no se cancela.
 assert.equal((await baja.ejecutar()).status,200);
 const tarde=await baja.cancelar();
 assert.equal(tarde.status,409,JSON.stringify(tarde.body));
 assert.match(tarde.body.error,/ya se concretó/);
 assert.deepEqual(await foto(pax),despues);
});

test('una baja al día no registra deuda vencida',async()=>{
 const pax=await pasajero();await alDia(pax);
 const baja=await bajaLiquidada(pax);
 assert.equal((await baja.aprobar()).status,200);
 const r=await baja.ejecutar();
 assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal(String(r.body.ejecucion.deuda_vencida_centavos),'0');
});

test('una baja autorizada sin concretar se cancela, conserva su historial y deja pedir otra',async()=>{
 const pax=await pasajero();
 const baja=await bajaLiquidada(pax);
 assert.equal((await baja.aprobar()).status,200);
 const antes=await foto(pax);
 assert.equal((await baja.cancelar('')).status,400);
 const sinConfirmar=await call('/api/admin/atencion/pasajeros/'+pax+'/bajas/'+baja.id+'/cancelar',{motivo:'Motivo ficticio'});
 assert.equal(sinConfirmar.status,400);
 const r=await baja.cancelar();
 assert.equal(r.status,200,JSON.stringify(r.body));
 assert.deepEqual([r.body.solicitud.estado,r.body.solicitud.cancelada_por,r.body.solicitud.cancelacion_motivo],
  ['cancelada','admin','La familia decidió seguir en el viaje']);
 assert.equal(r.body.solicitud.nombre_autoriza,'Dueño ficticio');
 assert.deepEqual(await foto(pax),antes);
 // El reintento del mismo pedido no duplica; otro motivo no pisa el guardado.
 assert.equal((await baja.cancelar()).status,200);
 assert.equal((await baja.cancelar('Otro motivo ficticio')).status,409);
 assert.equal((await baja.ejecutar()).status,409);
 const {rows:[{n}]}=await pool.query("select count(*)::int as n from eventos_administrativos where entidad_id=$1 and accion='cancelar_solicitud'",[baja.id]);
 assert.equal(n,1);
 const cola=await call('/api/admin/atencion/bajas?estado=cancelada');
 assert.ok(cola.body.rows.some(row=>row.id===baja.id));
 const {body:{contexto}}=await call('/api/admin/atencion/pasajeros/'+pax+'/reincorporaciones');
 assert.equal(contexto.bloqueo,null);
 const otra=await bajaLiquidada(pax);
 assert.equal((await otra.aprobar()).status,200);
 assert.equal((await otra.ejecutar()).status,200);
});

test('solo se cancela una solicitud autorizada; la base protege las demás',async()=>{
 const pax=await pasajero(),id=randomUUID(),path='/api/admin/atencion/pasajeros/'+pax+'/bajas';
 assert.equal((await call(path,{id,canal:'presencial',motivo:'Baja ficticia de prueba'})).status,201);
 const r=await call(path+'/'+id+'/cancelar',{motivo:'Motivo ficticio',cancelacionConfirmada:true});
 assert.equal(r.status,409,JSON.stringify(r.body));
 const cancelar=solicitud=>pool.query("update solicitudes_baja set estado='cancelada',cancelada_por='admin',cancelada_en=now(),cancelacion_motivo='Motivo ficticio' where id=$1",[solicitud]);
 await assert.rejects(cancelar(id),{code:'23514'});
 const otro=await pasajero(),baja=await bajaLiquidada(otro);
 await assert.rejects(pool.query("update solicitudes_baja set decision='Otra decisión' where id=$1",[baja.id]),{code:'23514'});
 await assert.rejects(pool.query("update solicitudes_baja set estado='cancelada' where id=$1",[baja.id]),{code:'23514'});
 assert.equal((await baja.aprobar()).status,200);
 assert.equal((await baja.ejecutar()).status,200);
 await assert.rejects(cancelar(baja.id),{code:'23514'});
});

test('tras ejecutar la baja, anular un cobro o imputarlo devuelve 409 y el saldo no cambia',async()=>{
 const pax=await pasajero();
 const imputado=await alDia(pax),libre=await pagar(pax,'30');
 const baja=await bajaLiquidada(pax);
 assert.equal((await baja.aprobar()).status,200);
 assert.equal((await baja.ejecutar()).status,200);
 const antes=await foto(pax);
 assert.deepEqual([antes.estado,antes.bajas,antes.cobrado,antes.sin_imputar_centavos],['baja',1,'13000','3000']);
 for(const pago of [imputado,libre]) {
  const r=await anular(pago);
  assert.equal(r.status,409,JSON.stringify(r.body));
  assert.match(r.body.error,/cerró por baja/);
 }
 for(const cuota of (await accounts.summary(pax)).cuotas) {
  const r=await imputar(libre,cuota.id,'30');
  assert.equal(r.status,409,JSON.stringify(r.body));
  assert.match(r.body.error,/cerró por baja/);
 }
 assert.deepEqual(await foto(pax),antes);
});

test('anular un cobro en paralelo con ejecutar la baja deja una sola operación y la cuenta coherente',{skip:!postgres&&'requiere PostgreSQL real (EAA_TEST_POSTGRES_LOCAL=1)'},async()=>{
 for(let vuelta=0;vuelta<5;vuelta++) {
  const pax=await pasajero();
  const pago=await alDia(pax);
  const baja=await bajaLiquidada(pax);
  assert.equal((await baja.aprobar()).status,200);
  const [anulacion,ejecucion]=await Promise.all([anular(pago),baja.ejecutar()]);
  assert.deepEqual([anulacion.status,ejecucion.status].sort(),[200,409],JSON.stringify([anulacion.body,ejecucion.body]));
  const final=await foto(pax);
  const {rows:[cobro]}=await pool.query('select estado from pagos_manuales where id=$1',[pago.id]);
  if(ejecucion.status===200) {
   assert.deepEqual([final.estado,final.bajas,cobro.estado,final.cobrado],['baja',1,'confirmado','10000']);
  } else {
   assert.deepEqual([final.estado,final.bajas,cobro.estado,final.cobrado],['activo',0,'anulado','0']);
  }
  const {rows:[suma]}=await pool.query(`select coalesce(sum(i.monto_centavos),0)::bigint<=coalesce((select sum(monto_centavos)
    from pagos_manuales where pasajero_id=$1 and estado='confirmado'),0) as ok from imputaciones_pagos i
    join pagos_manuales m on m.id=i.pago_id where m.pasajero_id=$1 and m.estado='confirmado'`,[pax]);
  assert.equal(suma.ok,true);
 }
});
