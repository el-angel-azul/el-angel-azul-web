// Guardas de dinero de imputación, anulación, refinanciación y rehabilitación de mora.
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
 EAA_ADMIN_PASSWORD:'Prueba-imputacion-guardas-42',EAA_CAJA_USERS:'agente4',EAA_AGENTE4_PASSWORD:'Prueba-imputacion-caja-42'});
const db=require('../lib/db'),accounts=require('../lib/student-accounts'),delinquency=require('../lib/student-delinquency');
const {crearPoolLocal}=require('./helpers/pglite-pool'),{createAppServer}=require('../server');
const postgres=process.env.EAA_TEST_POSTGRES_LOCAL==='1';
const soloPostgres={skip:!postgres&&'requiere PostgreSQL real (EAA_TEST_POSTGRES_LOCAL=1)'};
let pool,server,base,admin,caja,futuro,moroso,dni=46200000;

async function call(path,body,session=admin){
 const r=await fetch(base+path,{method:body?'POST':'GET',headers:{Origin:base,Cookie:session,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return {status:r.status,body:await r.json()};
}
async function login(username,password) {
 const r=await fetch(base+'/api/admin/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({username,password})});
 assert.equal(r.status,200);
 return r.headers.get('set-cookie').split(';')[0];
}
async function contrato(codigo,cuotas) {
 const one=async(sql,params)=>(await pool.query(sql,params)).rows[0].id;
 const school=await one('insert into colegios(nombre) values($1) returning id',['Colegio ficticio '+codigo]);
 const trip=await one("insert into viajes(categoria,destino,titulo) values('estudiantil',$1,$1) returning id",['Destino ficticio '+codigo]);
 const group=await one("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5','A') returning id",[trip,school]);
 const contract=await one("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,$3,'activo') returning id",[trip,group,codigo]);
 const plan=await one("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan ficticio',$2) returning id",[contract,cuotas.length]);
 const row=(await accounts.plans()).find(p=>p.id===plan);
 const configured=await accounts.configure(plan,{version:row.version,planVersion:row.planVersion,moneda:'ARS',
  total:String(cuotas.length*100),cuotas:cuotas.map((vencimiento,i)=>({concepto:'Cuota ficticia '+(i+1),vencimiento,monto:'100'}))},'admin');
 return {trip,group,contract,plan,configured};
}
async function pasajero({trip,group,contract,plan,configured}) {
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
// Refinanciación autorizada sobre la cuenta actual, lista para aplicar.
async function refinanciacionAutorizada(pax) {
 const path='/api/admin/atencion/pasajeros/'+pax+'/refinanciaciones',id=randomUUID();
 assert.equal((await call(path,{id,motivo:'Refinanciación ficticia de prueba'})).status,201);
 const {oferta}=(await call(path)).body;
 const [plan]=oferta.planes;
 const r=await call(path+'/'+id+'/decision',{estado:'autorizada',confirmada:true,autoridad:'Dueño ficticio',decision:'Autoriza la refinanciación ficticia',
  planId:plan.id,huella:plan.huella,pagadoCentavos:oferta.pagado_centavos,saldoCentavos:oferta.saldo_centavos});
 assert.equal(r.status,200,JSON.stringify(r.body));
 return ()=>call(path+'/'+id+'/aplicar',{confirmada:true});
}
async function foto(pax) {
 const {rows:[row]}=await pool.query(`select
  (select count(*)::int from imputaciones_pagos i join pagos_manuales m on m.id=i.pago_id where m.pasajero_id=$1) as imputaciones,
  (select count(*)::int from cuentas_pasajeros c where c.pasajero_id=$1) as revisiones,
  (select coalesce(sum(monto_centavos),0)::text from pagos_manuales m where m.pasajero_id=$1 and m.estado='confirmado') as cobrado`,[pax]);
 const {pagado_centavos,saldo_centavos,sin_imputar_centavos,cuotas}=await accounts.summary(pax);
 return {...row,pagado_centavos,saldo_centavos,sin_imputar_centavos,cuotas:cuotas.map(q=>[q.id,q.pendiente_centavos])};
}
// Lo imputado desde cobros confirmados nunca supera lo cobrado, ni por cobro ni en total.
async function imputadoNoSuperaCobrado(pax) {
 const {rows}=await pool.query(`select m.id,m.monto_centavos,coalesce(sum(i.monto_centavos),0) as imputado
  from pagos_manuales m left join imputaciones_pagos i on i.pago_id=m.id
  where m.pasajero_id=$1 and m.estado='confirmado' group by m.id`,[pax]);
 for(const row of rows) assert.ok(BigInt(row.imputado)<=BigInt(row.monto_centavos),row.id);
}

test.before(async()=>{
 pool=postgres?await require('./helpers/postgres-local').crearPostgresLocal():await crearPoolLocal();
 db.__test.setPool(pool);server=createAppServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 admin=await login('admin',process.env.EAA_ADMIN_PASSWORD);
 caja=await login('agente4',process.env.EAA_AGENTE4_PASSWORD);
 futuro=await contrato('IMPUTACION-GUARDAS',['2030-03-10','2030-06-10']);
 // Mismo calendario de mora que student-delinquency: la cuota venció en 2024.
 moroso=await contrato('MORA-GUARDAS',['2024-06-03']);
 await delinquency.configure(moroso.contract,{vigenteDesde:'2024-06-01',calendarioHasta:'2024-12-31',diasHabiles:10,feriados:['2024-06-10']},'admin');
});
test.after(async()=>{if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});

test('tras aplicar una refinanciación, imputar el cobro arrastrado devuelve 409 y el saldo no cambia',async()=>{
 const pax=await pasajero(futuro);
 const pago=await pagar(pax,'50');
 assert.equal((await (await refinanciacionAutorizada(pax))()).status,201);
 const antes=await foto(pax);
 assert.deepEqual([antes.revisiones,antes.pagado_centavos,antes.saldo_centavos,antes.sin_imputar_centavos],[2,'5000','15000','0']);
 for(const [cuotaId] of antes.cuotas) {
  const r=await imputar(pago,cuotaId,'50');
  assert.equal(r.status,409,JSON.stringify(r.body));
  assert.match(r.body.error,/refinanciación/);
 }
 assert.deepEqual(await foto(pax),antes);
});

test('anular e imputar el mismo cobro en paralelo nunca imputa más que lo cobrado',soloPostgres,async()=>{
 for(let vuelta=0;vuelta<5;vuelta++) {
  const pax=await pasajero(futuro);
  const pago=await pagar(pax,'100');
  const cuotaId=(await accounts.summary(pax)).cuotas[0].id;
  const [anulacion,imputacion]=await Promise.all([anular(pago),imputar(pago,cuotaId,'100')]);
  assert.equal(anulacion.status,200,JSON.stringify(anulacion.body));
  assert.ok([201,400].includes(imputacion.status),JSON.stringify(imputacion.body));
  const final=await foto(pax);
  assert.deepEqual([final.cobrado,final.pagado_centavos,final.saldo_centavos,final.sin_imputar_centavos],['0','0','20000','0']);
  await imputadoNoSuperaCobrado(pax);
 }
});

test('anular un cobro en paralelo con aplicar la refinanciación deja una sola operación',soloPostgres,async()=>{
 for(let vuelta=0;vuelta<5;vuelta++) {
  const pax=await pasajero(futuro);
  const pago=await pagar(pax,'50');
  const aplicar=await refinanciacionAutorizada(pax);
  const [anulacion,aplicacion]=await Promise.all([anular(pago),aplicar()]);
  const exitos=[anulacion,aplicacion].filter(r=>r.status<300).length;
  assert.equal(exitos,1,JSON.stringify([anulacion.body,aplicacion.body]));
  assert.ok([anulacion.status,aplicacion.status].includes(409));
  const final=await foto(pax);
  const {rows:[cobro]}=await pool.query(`select m.estado,exists(select 1 from pagos_arrastrados_refinanciacion a where a.pago_id=m.id) as arrastrado
   from pagos_manuales m where m.id=$1`,[pago.id]);
  if(aplicacion.status===201) assert.deepEqual([cobro.estado,cobro.arrastrado,final.revisiones,final.pagado_centavos],['confirmado',true,2,'5000']);
  else assert.deepEqual([cobro.estado,cobro.arrastrado,final.revisiones,final.pagado_centavos],['anulado',false,1,'0']);
  await imputadoNoSuperaCobrado(pax);
 }
});

test('rehabilitar la mora con el mismo id repite el resultado y con otro motivo devuelve 409',async()=>{
 const pax=await pasajero(moroso);
 const pago=await pagar(pax,'100');
 assert.equal((await imputar(pago,(await accounts.summary(pax)).cuotas[0].id,'100')).status,201);
 assert.equal((await accounts.summary(pax)).mora.estado,'pendiente_rehabilitacion');
 const path='/api/admin/finanzas/mora/pasajeros/'+pax+'/rehabilitar',input={id:randomUUID(),motivo:'Cuotas vencidas verificadas en Caja'};
 const primera=await call(path,input,caja);
 assert.equal(primera.status,201,JSON.stringify(primera.body));
 assert.equal(primera.body.rehabilitacion.id,input.id);
 const repetida=await call(path,input,caja);
 assert.equal(repetida.status,201,JSON.stringify(repetida.body));
 assert.deepEqual(repetida.body,primera.body);
 const otra=await call(path,{...input,motivo:'Otro motivo ficticio'},caja);
 assert.equal(otra.status,409,JSON.stringify(otra.body));
 assert.match(otra.body.error,/otra rehabilitación/);
 const {rows:[cuenta]}=await pool.query(`select
  (select count(*)::int from rehabilitaciones_viaje where pasajero_id=$1) as rehabilitaciones,
  (select count(*)::int from eventos_administrativos where entidad_id=$1 and accion='rehabilitar_viaje') as eventos`,[pax]);
 assert.deepEqual(cuenta,{rehabilitaciones:1,eventos:1});
 assert.equal((await accounts.summary(pax)).mora.estado,'al_dia');
});
