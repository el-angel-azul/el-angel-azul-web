// Volver después de una baja: precio vigente menos lo pagado que no se devolvió, sin la deuda vieja.
// La baja, su deuda y su liquidación quedan como historial; la vuelta apunta a la baja que revierte.
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
 EAA_ADMIN_PASSWORD:'Prueba-volver-baja-admin-42',EAA_AGENTE1_PASSWORD:'Prueba-volver-baja-administracion-42',
 EAA_AGENTE2_PASSWORD:'Prueba-volver-baja-tesoreria-42',EAA_AGENTE3_PASSWORD:'Prueba-volver-baja-atencion-42'});
const db=require('../lib/db'),accounts=require('../lib/student-accounts'),delinquency=require('../lib/student-delinquency');
const attention=require('../lib/attention'),benefits=require('../lib/student-benefits'),surcharge=require('../lib/installment-surcharge');
const {crearPoolLocal}=require('./helpers/pglite-pool'),{createAppServer}=require('../server');
const {inscriptoEl}=require('./helpers/inscripto-el');
const postgres=process.env.EAA_TEST_POSTGRES_LOCAL==='1';
let pool,server,base,admin,plan,configured,trip,group,contract,caja,dni=47100000;

async function call(path,body,cookie=admin){
 const r=await fetch(base+path,{method:body?'POST':'GET',headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return {status:r.status,body:await r.json()};
}
const ok=(r,status=200)=>{assert.equal(r.status,status,JSON.stringify(r.body));return r.body;};
const login=async(username,password)=>{
 const r=await fetch(base+'/api/admin/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({username,password})});
 assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0];
};
async function pasajero(planId=plan,terms=configured,alta='2024-01-02') {
 const {rows:[person]}=await pool.query("insert into personas(nombre,apellido,numero_documento) values('Pasajero','Ficticio',$1) returning id",[String(dni++)]);
 const {rows:[pax]}=await pool.query(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado)
  values($1,$2,$3,$4,$5,'activo') returning id`,[person.id,trip,group,contract,planId]);
 await inscriptoEl(pool,alta,()=>accounts.confirm(pax.id,{planId,version:terms.version,planVersion:terms.planVersion},'admin'));
 return pax.id;
}
const cobrar=(pax,monto)=>call('/api/admin/pagos',{id:randomUUID(),pasajeroId:pax,fecha:delinquency.todayInCordoba(),monto,medio:'transferencia',concepto:'Cobro ficticio',referencia:''});
const pagar=async(pax,monto)=>ok(await cobrar(pax,monto),201).pago;
const imputar=(pago,cuotaId,monto)=>call('/api/admin/finanzas/imputaciones',{id:randomUUID(),pagoId:pago.id,cuotaId,monto});
async function darDeBaja(pax,{retencion='0',devolucion='0'}={}) {
 const id=randomUUID(),path='/api/admin/atencion/pasajeros/'+pax+'/bajas',stage=path+'/'+id;
 ok(await call(path,{id,canal:'presencial',motivo:'Baja ficticia de prueba'}),201);
 ok(await call(stage+'/decision',{estado:'autorizada',nombreAutoriza:'Dueño ficticio',decision:'Autoriza la baja ficticia',decisionConfirmada:true}));
 const cuenta=await accounts.summary(pax);
 const {liquidacion}=ok(await call(stage+'/liquidacion',{id:randomUUID(),revision:0,pagadoCentavos:cuenta.pagado_centavos,saldoCentavos:cuenta.saldo_centavos,
  clausula:'Cláusula ficticia de prueba',valorViaje:'200',retencion,devolucion}),201);
 ok(await call(stage+'/aprobar-liquidacion',{liquidacionId:liquidacion.id,autoridad:'Dueño ficticio',autorizacionConfirmada:true}));
 ok(await call(stage+'/ejecutar',{liquidacionId:liquidacion.id,ejecucionConfirmada:true}));
 return id;
}
const entregar=(solicitudId,monto)=>call('/api/admin/caja/devoluciones',{solicitudId,sesionId:caja,medio:'transferencia',monto,referencia:'Devolución ficticia '+solicitudId.slice(0,8),entregaConfirmada:true});
const ruta=pax=>'/api/admin/atencion/pasajeros/'+pax+'/reincorporaciones';
const contexto=async pax=>ok(await call(ruta(pax))).contexto;
const simular=(pax,monto='300',cookie)=>call(ruta(pax)+'/simulacion?cuotas=2&monto='+monto,undefined,cookie);
const pedido=(simulacion,monto='300')=>({id:randomUUID(),motivo:'La familia decidió volver',confirmada:true,monto,huella:simulacion.huella,
 cuotas:simulacion.cuotas.map(q=>({vencimiento:q.vencimiento,monto:String(Number(q.monto_centavos)/100),
  ...(q.segundo_vencimiento?{segundoVencimiento:q.segundo_vencimiento,recargoSegundo:String(Number(q.recargo_segundo_centavos)/100)}:{})}))});
async function volver(pax,monto='300') {
 const input=pedido(ok(await simular(pax,monto)),monto);
 return {input,...ok(await call(ruta(pax),input),201)};
}
const estado=async pax=>(await pool.query('select estado from pasajeros where id=$1',[pax])).rows[0].estado;
const historial=async pax=>(await pool.query(`select to_jsonb(s) as solicitud,to_jsonb(l) as liquidacion,to_jsonb(b) as baja,to_jsonb(d) as devolucion
 from solicitudes_baja s left join liquidaciones_baja l on l.solicitud_id=s.id left join bajas_ejecutadas b on b.solicitud_id=s.id
 left join caja_devoluciones d on d.solicitud_id=s.id where s.pasajero_id=$1 order by s.registrada_en`,[pax])).rows;

test.before(async()=>{
 pool=postgres?await require('./helpers/postgres-local').crearPostgresLocal():await crearPoolLocal();
 db.__test.setPool(pool);server=createAppServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 admin=await login('admin',process.env.EAA_ADMIN_PASSWORD);
 const one=async(sql,params)=>(await pool.query(sql,params)).rows[0].id;
 const school=await one("insert into colegios(nombre) values('Colegio ficticio de vueltas') returning id");
 trip=await one("insert into viajes(categoria,destino,titulo,fecha_salida) values('estudiantil','Destino ficticio','Viaje ficticio de vueltas','2031-09-15') returning id");
 group=await one("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5','A') returning id",[trip,school]);
 contract=await one("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,'VUELTAS','activo') returning id",[trip,group]);
 plan=await one("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan ficticio de vueltas',2) returning id",[contract]);
 const row=(await accounts.plans()).find(p=>p.id===plan);
 configured=await accounts.configure(plan,{version:row.version,planVersion:row.planVersion,moneda:'ARS',total:'200',cuotas:[
  {concepto:'Cuota ficticia 1',vencimiento:'2025-01-10',monto:'100'},{concepto:'Cuota ficticia 2',vencimiento:'2030-03-10',monto:'100'}]},'admin');
 caja=randomUUID();
 ok(await call('/api/admin/caja/abrir',{id:caja,inicial:{ARS:'0'}}));
});
test.after(async()=>{if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});

test('baja con deuda, vuelta, pago y segunda baja: la deuda vieja no se suma y el historial no cambia',async()=>{
 const pax=await pasajero();
 const primero=await pagar(pax,'60');
 ok(await imputar(primero,(await accounts.summary(pax)).cuotas[0].id,'60'),201);
 const baja=await darDeBaja(pax,{retencion:'60'});
 const antes=await historial(pax);
 assert.equal(antes[0].baja.deuda_vencida_centavos,4000);
 // Mientras la baja está vigente no se cobra nada.
 const rechazado=await cobrar(pax,'10');
 assert.equal(rechazado.status,409);assert.match(rechazado.body.error,/cerró por baja/);

 const previo=await contexto(pax);
 assert.equal(previo.bloqueo,null);
 assert.deepEqual([previo.pagado_centavos,previo.baja.deuda_vencida_centavos,previo.baja.devuelto_centavos],['6000','4000','0']);
 const simulacion=ok(await simular(pax));
 // 300 vigentes menos 60 pagados, aunque se hayan retenido: los 40 que debía no aparecen.
 assert.deepEqual([simulacion.monto_vigente_centavos,simulacion.pagado_centavos,simulacion.saldo_centavos],['30000','6000','24000']);
 assert.equal(await estado(pax),'baja','simular no graba');
 const {input}=await volver(pax);
 ok(await call(ruta(pax),input));// El reintento no duplica.

 assert.equal(await estado(pax),'activo');
 const cuenta=await accounts.summary(pax);
 assert.equal(cuenta.baja,null);
 assert.deepEqual([cuenta.pagado_centavos,cuenta.saldo_centavos,cuenta.sin_imputar_centavos],['6000','24000','0']);
 assert.deepEqual(cuenta.cuotas.map(q=>q.estado),['pagada','pendiente','pendiente']);
 assert.deepEqual(await historial(pax),antes,'la baja, su deuda y su liquidación quedan igual');
 const {rows:[vuelta]}=await pool.query('select * from reincorporaciones where pasajero_id=$1',[pax]);
 assert.equal(vuelta.baja_revertida_id,baja);
 const {rows:[evento]}=await pool.query("select detalle from eventos_administrativos where entidad='reincorporacion' and entidad_id=$1",[vuelta.id]);
 assert.equal(evento.detalle.baja_revertida_id,baja);

 // Quien vuelve figura con cuenta abierta en las listas y en el contrato.
 const lista=(await accounts.list()).filter(row=>row.pasajero_id===pax);
 assert.deepEqual([lista.length,lista[0].baja,lista[0].saldo_centavos],[1,false,'24000']);
 const contrato=await attention.contractStatement(contract,{includeAccounts:true});
 assert.deepEqual([contrato.cuentas,contrato.bajas_ejecutadas,contrato.pagado,contrato.pendiente],[1,0,'6000','24000']);
 const {solicitudes}=ok(await call('/api/admin/atencion/pasajeros/'+pax+'/bajas'));
 assert.ok(solicitudes[0].revertida_en);

 const pago=await pagar(pax,'50');
 const cola=async()=>(await attention.passengers(new URLSearchParams({pendiente:'imputacion',contrato:contract}))).rows.map(row=>row.id);
 assert.deepEqual(await cola(),[pax]);
 ok(await imputar(pago,cuenta.cuotas[1].id,'50'),201);
 assert.deepEqual(await cola(),[]);
 assert.equal((await accounts.summary(pax)).saldo_centavos,'19000');

 const segunda=await darDeBaja(pax,{retencion:'110'});
 assert.equal(await estado(pax),'baja');
 const final=await historial(pax);
 assert.equal(final.length,2);
 assert.deepEqual(final[0],antes[0],'la primera baja sigue igual');
 assert.deepEqual([final[1].solicitud.id,final[1].baja.saldo_cancelado_centavos,final[1].liquidacion.cobrado_centavos],[segunda,19000,11000]);
 assert.equal((await cobrar(pax,'10')).status,409,'la segunda baja tampoco admite cobros');
 assert.equal((await accounts.summary(pax)).baja.saldo_cancelado_centavos,'19000');
 assert.equal((await accounts.list()).filter(row=>row.pasajero_id===pax).length,1);
 assert.equal((await attention.accountExport(pax)).liquidacion.solicitud_id,segunda);
 assert.equal((await attention.contractStatement(contract)).bajas_ejecutadas,1);
});

test('con la devolución pendiente primero se entrega; lo devuelto no cuenta como pagado',async()=>{
 const pax=await pasajero();
 await pagar(pax,'100');
 const baja=await darDeBaja(pax,{retencion:'30',devolucion:'70'});
 assert.match((await contexto(pax)).bloqueo,/devolución.*entregar/);
 const bloqueada=await simular(pax);
 assert.equal(bloqueada.status,409);assert.match(bloqueada.body.error,/devolución/);
 assert.equal(await estado(pax),'baja');

 ok(await entregar(baja,'70'));
 const previo=await contexto(pax);
 assert.deepEqual([previo.bloqueo,previo.pagado_centavos,previo.baja.devuelto_centavos],[null,'3000','7000']);
 const antes=await historial(pax);
 await volver(pax);
 const cuenta=await accounts.summary(pax);
 assert.deepEqual([cuenta.pagado_centavos,cuenta.devuelto_centavos,cuenta.saldo_centavos,cuenta.sin_imputar_centavos],['3000','7000','27000','0']);
 const [fila]=(await accounts.list()).filter(row=>row.pasajero_id===pax);
 assert.deepEqual([fila.pagado_centavos,fila.saldo_centavos],['3000','27000']);
 const {cuentas_detalle}=await attention.contractStatement(contract,{includeAccounts:true});
 assert.ok(cuentas_detalle.some(row=>row.pagado==='3000'&&row.pendiente==='27000'&&row.sin_imputar==='0'));
 const {paidByAccount}=await accounts.loadAccountBalances(pool,[cuenta.cuenta]);
 assert.equal(paidByAccount.get(cuenta.cuenta.id),'3000');
 const pendientes=await attention.passengers(new URLSearchParams({pendiente:'imputacion',contrato:contract}));
 assert.ok(!pendientes.rows.some(row=>row.id===pax),'la devolución no aparece como un cobro sin imputar');
 assert.deepEqual(await historial(pax),antes);

 // En una segunda baja y vuelta se descuenta cada devolución una sola vez.
 const segunda=await darDeBaja(pax,{devolucion:'10'});
 ok(await entregar(segunda,'10'));
 assert.equal((await contexto(pax)).pagado_centavos,'2000');
 await volver(pax,'400');
 const final=await accounts.summary(pax);
 assert.deepEqual([final.pagado_centavos,final.devuelto_centavos,final.saldo_centavos],['2000','8000','38000']);
});

test('lo devuelto tampoco cuenta como viaje pagado para los liberados',async()=>{
 await benefits.configure(contract,{revision:0,cadaPasajeros:10,diasControl:30,porcentajeGrupal:0,pagoTotal:true,puntualidad:false,sinAtrasos:false,referencia:'Regla ficticia'},'admin');
 const pagados=async()=>(await benefits.read(contract)).proyeccion.pagados;
 const pax=await pasajero();
 await pagar(pax,'100');
 ok(await entregar(await darDeBaja(pax,{devolucion:'70'}),'70'));
 const antes=await pagados();
 await volver(pax,'80');// Pagó 100 en total, pero le quedan 30 de los 80 vigentes.
 assert.equal(await pagados(),antes);
});

test('el recargo cobrado antes de la baja no cuenta como pago del viaje, ni al irse ni al volver',async()=>{
 const id=(await pool.query("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan ficticio con recargo',2) returning id",[contract])).rows[0].id;
 const actual=(await accounts.plans()).find(row=>row.id===id);
 const conRecargo=await accounts.configure(id,{version:actual.version,planVersion:actual.planVersion,moneda:'ARS',total:'200',cuotas:[
  {concepto:'Cuota ficticia 1',vencimiento:'2025-01-10',monto:'100',segundoVencimiento:'2025-01-16',recargoSegundo:'20'},
  {concepto:'Cuota ficticia 2',vencimiento:'2030-03-10',monto:'100',segundoVencimiento:'2030-03-16',recargoSegundo:'20'}]},'admin');
 const pax=await pasajero(id,conRecargo);
 // De 60 cobrados fuera de término, 20 son recargo y 40 pagan el viaje. Los 15 del opcional van aparte.
 const pago=await pagar(pax,'60');
 ok(await imputar(pago,(await accounts.summary(pax)).cuotas[0].id,'60'),201);
 const catalogo=(await pool.query("insert into opcionales_contrato(contrato_id,nombre,precio_centavos,actor_username) values($1,'Excursión ficticia',1500,'admin') returning id",[contract])).rows[0].id;
 const opcional=randomUUID();
 await pool.query(`insert into opcionales_pasajero(id,opcional_id,pasajero_id,nombre,precio_centavos,actor_username)
  values($1,$2,$3,'Excursión ficticia',1500,'admin')`,[opcional,catalogo,pax]);
 await require('../lib/contract-extras-account').collect(pax,{id:randomUUID(),opcionalId:opcional,fecha:delinquency.todayInCordoba(),monto:'15',moneda:'ARS',medio:'transferencia'},'admin');
 const cuenta=async()=>{const r=await accounts.summary(pax);return [r.pagado_centavos,r.recargos_centavos,r.saldo_centavos,r.sin_imputar_centavos,r.devuelto_centavos];};
 assert.deepEqual(await cuenta(),['4000','2000','16000','0',undefined]);

 const baja=await darDeBaja(pax,{retencion:'30',devolucion:'10'});
 ok(await entregar(baja,'10'));
 const antes=(await historial(pax))[0];
 assert.deepEqual([antes.liquidacion.cobrado_centavos,antes.baja.deuda_vencida_centavos],[4000,6000],'ni lo cobrado ni la deuda incluyen el recargo');
 const previo=await contexto(pax);
 assert.deepEqual([previo.pagado_centavos,previo.baja.devuelto_centavos],['3000','1000']);
 const simulacion=ok(await simular(pax));
 assert.deepEqual([simulacion.pagado_centavos,simulacion.saldo_centavos],['3000','27000'],'300 vigentes menos los 30 que quedan pagados');
 await volver(pax);

 // La misma cifra en la cuenta, la lista, el contrato, la carga por lote y las tareas pendientes.
 const coincide=async(pagado,pendiente,devuelto)=>{
  assert.deepEqual(await cuenta(),[pagado,'2000',pendiente,'0',devuelto]);
  const [fila]=(await accounts.list()).filter(row=>row.pasajero_id===pax);
  assert.deepEqual([fila.pagado_centavos,fila.saldo_centavos],[pagado,pendiente]);
  const vigente=(await accounts.summary(pax)).cuenta;
  assert.equal((await accounts.loadAccountBalances(pool,[vigente])).paidByAccount.get(vigente.id),pagado);
  const {cuentas_detalle}=await attention.contractStatement(contract,{includeAccounts:true});
  assert.ok(cuentas_detalle.some(row=>row.pagado===pagado&&row.pendiente===pendiente&&row.sin_imputar==='0'));
  const pendientes=await attention.passengers(new URLSearchParams({pendiente:'imputacion',contrato:contract}));
  assert.ok(!pendientes.rows.some(row=>row.id===pax));
 };
 await coincide('3000','27000','1000');

 // Segunda baja y segunda vuelta: cada devolución se descuenta una sola vez.
 const segunda=await darDeBaja(pax,{retencion:'25',devolucion:'5'});
 ok(await entregar(segunda,'5'));
 assert.equal(ok(await simular(pax)).pagado_centavos,'2500');
 await volver(pax);
 await coincide('2500','27500','1500');
 assert.deepEqual((await historial(pax))[0],antes,'la primera baja queda igual');
});

test('suspensión, baja, vuelta y otro atraso: las cuotas viejas no suspenden, no suman recargo ni llevan a otra baja',async()=>{
 const id=(await pool.query("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan ficticio atrasado',2) returning id",[contract])).rows[0].id;
 const actual=(await accounts.plans()).find(row=>row.id===id);
 const atrasado=await accounts.configure(id,{version:actual.version,planVersion:actual.planVersion,moneda:'ARS',total:'200',cuotas:[
  {concepto:'Cuota ficticia 1',vencimiento:'2025-01-10',monto:'100',segundoVencimiento:'2025-01-16',recargoSegundo:'20'},
  {concepto:'Cuota ficticia 2',vencimiento:'2025-02-10',monto:'100',segundoVencimiento:'2025-02-16',recargoSegundo:'20'}]},'admin');
 const {importe_centavos:recargoAnterior}=await surcharge.read();
 await surcharge.configure({importe:'20'},'admin');
 try {
  for(const pagado of [null,'60']) {
   const pax=await pasajero(id,atrasado);
   if(pagado) ok(await imputar(await pagar(pax,pagado),(await accounts.summary(pax)).cuotas[0].id,pagado),201);
   const suspendida=await accounts.summary(pax);
   assert.equal(suspendida.mora.estado,'suspendido');
   assert.ok(suspendida.cuotas.every(q=>q.recargo_incluido_centavos==='2000'));
   const prevista=async today=>(await attention.plannedWithdrawals(new URLSearchParams({contrato:contract}),{today})).rows.find(row=>row.id===pax);
   assert.equal((await prevista(delinquency.todayInCordoba())).situacion,'corresponde');
   await darDeBaja(pax);
   await volver(pax);

   const nuevas=(await accounts.summary(pax)).cuotas.filter(q=>q.estado!=='pagada');
   const dieciseis=nuevas[0].vencimiento.slice(0,8)+'16',quince=dieciseis.slice(0,8)+'15';
   assert.equal(nuevas.length,2);
   const cola=async(estado,today)=>(await attention.delinquencyQueue(new URLSearchParams({contrato:contract,estado}),{today})).rows.find(row=>row.id===pax);
   // Hasta el 15 de su primera cuota nueva está al día, aunque antes de la baja haya debido dos.
   for(const today of [delinquency.todayInCordoba(),quince]) {
    const {mora,cuotas}=await accounts.summary(pax,today);
    assert.deepEqual([mora.estado,mora.vencido_centavos,mora.proxima_suspension],['al_dia','0',dieciseis],today);
    assert.ok(cuotas.every(q=>q.recargo_incluido_centavos==='0'),'sin recargo por lo anterior');
    assert.equal(await cola('suspendido',today),undefined);
    assert.equal(await prevista(today),undefined,'las cuotas viejas no lo ponen en «Bajas previstas»');
   }
   // Si se atrasa otra vez, cuenta solo la cuota nueva.
   const {mora,cuotas}=await accounts.summary(pax,dieciseis);
   assert.deepEqual([mora.estado,mora.ultimo_incumplimiento,mora.vencido_centavos],['suspendido',dieciseis,nuevas[0].monto_centavos]);
   assert.deepEqual(mora.cuota_incumplimiento,{numero:nuevas[0].numero,vencimiento:nuevas[0].vencimiento});
   assert.deepEqual(cuotas.filter(q=>q.recargo_incluido_centavos!=='0').map(q=>[q.numero,q.recargo_incluido_centavos]),[[nuevas[0].numero,'2000']]);
   const fila=await cola('suspendido',dieciseis);
   assert.deepEqual([fila.cuotas_vencidas,fila.vencido_centavos,fila.recargo_centavos],[1,nuevas[0].monto_centavos,'2000']);
   // Entra en «Bajas previstas» por la cuota nueva. La baja ya revertida no figura como trámite en curso.
   const nueva=await prevista(dieciseis);
   assert.deepEqual([nueva.situacion,nueva.motivos,nueva.cuota.numero,nueva.mora_desde],['prevista',[],nuevas[0].numero,dieciseis]);
   const cumplida=await prevista(nueva.baja_desde);
   assert.deepEqual([cumplida.situacion,cumplida.motivos,cumplida.cuota.numero],['corresponde',[],nuevas[0].numero]);
  }
 } finally {
  await surcharge.configure({importe:String(Number(recargoAnterior)/100)},'admin');
 }
});

test('ejemplo del dueño: 1.900.000 de hoy menos 700.000 pagados son 1.200.000, sin la deuda vieja',async()=>{
 const id=(await pool.query("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan ficticio del ejemplo',2) returning id",[contract])).rows[0].id;
 const actual=(await accounts.plans()).find(row=>row.id===id);
 const terms=await accounts.configure(id,{version:actual.version,planVersion:actual.planVersion,moneda:'ARS',total:'1500000',cuotas:[
  {concepto:'Cuota ficticia 1',vencimiento:'2025-01-10',monto:'900000'},{concepto:'Cuota ficticia 2',vencimiento:'2030-03-10',monto:'600000'}]},'admin');
 const pax=await pasajero(id,terms);
 ok(await imputar(await pagar(pax,'700000'),(await accounts.summary(pax)).cuotas[0].id,'700000'),201);
 await darDeBaja(pax);
 assert.equal((await historial(pax))[0].baja.deuda_vencida_centavos,20000000,'quedó debiendo 200.000, solo como registro');
 const simulacion=ok(await simular(pax,'1900000'));
 assert.deepEqual([simulacion.monto_vigente_centavos,simulacion.pagado_centavos,simulacion.saldo_centavos],['190000000','70000000','120000000']);
 await volver(pax,'1900000');
 const cuenta=await accounts.summary(pax);
 assert.deepEqual([cuenta.cuenta.total_centavos,cuenta.pagado_centavos,cuenta.saldo_centavos],['190000000','70000000','120000000']);
 assert.equal(cuenta.cuotas.filter(q=>q.estado!=='pagada').reduce((suma,q)=>suma+Number(q.monto_centavos),0),120000000);
});

test('si se devolvió todo, vuelve debiendo el precio vigente completo',async()=>{
 const pax=await pasajero();
 await pagar(pax,'100');
 ok(await entregar(await darDeBaja(pax,{devolucion:'100'}),'100'));
 await volver(pax);
 const cuenta=await accounts.summary(pax);
 assert.deepEqual([cuenta.pagado_centavos,cuenta.saldo_centavos,cuenta.cuotas.length],['0','30000',2]);
});

test('dos personas no pueden reincorporar a la vez: vale una sola',async()=>{
 const pax=await pasajero();
 const baja=await darDeBaja(pax);
 const uno=ok(await simular(pax)),otro=ok(await simular(pax));
 const respuestas=await Promise.all([call(ruta(pax),pedido(uno)),call(ruta(pax),pedido(otro))]);
 assert.deepEqual(respuestas.map(r=>r.status).sort(),[201,409],JSON.stringify(respuestas));
 const {rows}=await pool.query('select baja_revertida_id from reincorporaciones where pasajero_id=$1',[pax]);
 assert.deepEqual(rows,[{baja_revertida_id:baja}]);
});

test('se puede volver hasta el día anterior a la salida, y solo con el contrato activo',async()=>{
 const pax=await pasajero();
 await darDeBaja(pax);
 try {
  await pool.query('update viajes set fecha_salida=$2 where id=$1',[trip,delinquency.todayInCordoba()]);
  assert.match((await contexto(pax)).bloqueo,/viaje ya salió/);
  assert.equal((await simular(pax)).status,409);
  await pool.query('update viajes set fecha_salida=$2::date+1 where id=$1',[trip,delinquency.todayInCordoba()]);
  assert.equal((await contexto(pax)).bloqueo,null);
  await pool.query("update contratos set estado='inactivo' where id=$1",[contract]);
  assert.match((await contexto(pax)).bloqueo,/contrato/);
 } finally {
  await pool.query("update viajes set fecha_salida='2031-09-15' where id=$1",[trip]);
  await pool.query("update contratos set estado='activo' where id=$1",[contract]);
 }
});

test('lo registran Total, Caja con administración y Administración; Atención no',async()=>{
 const perfiles={agente1:['administracion',process.env.EAA_AGENTE1_PASSWORD],agente2:['tesoreria',process.env.EAA_AGENTE2_PASSWORD],agente3:['atencion',process.env.EAA_AGENTE3_PASSWORD]};
 const cookies={};
 for(const [user,[perfil,clave]] of Object.entries(perfiles)) {
  await login(user,clave);
  await pool.query('update admin_usuarios set perfil_asignado=$2 where username=$1',[user,perfil]);
  cookies[perfil]=await login(user,clave);
 }
 for(const [perfil,status] of [['administracion',201],['tesoreria',201],['atencion',403]]) {
  const pax=await pasajero();
  await darDeBaja(pax);
  const input=pedido(ok(await simular(pax)));
  const r=await call(ruta(pax),input,cookies[perfil]);
  assert.equal(r.status,status,perfil+JSON.stringify(r.body));
  assert.equal(await estado(pax),status===201?'activo':'baja');
 }
});

test('la base no deja revertir una baja por otro camino',async()=>{
 const pax=await pasajero(),otro=await pasajero();
 await pagar(pax,'100');
 const baja=await darDeBaja(pax,{devolucion:'50'}),ajena=await darDeBaja(otro);
 const {rows:[cuenta]}=await pool.query('select id from cuentas_pasajeros_vigentes where pasajero_id=$1',[pax]);
 const insertar=revertida=>pool.query(`insert into reincorporaciones(id,pasajero_id,cuenta_anterior_id,motivo,monto_origen,monto_vigente_centavos,
   pagado_centavos,saldo_centavos,cronograma,actor,baja_revertida_id) values($1,$2,$3,'Motivo ficticio','manual',10000,0,10000,
   '[{"numero":1,"concepto":"Cuota","vencimiento":"2030-01-15","monto_centavos":"10000"}]','admin',$4)`,[randomUUID(),pax,cuenta.id,revertida]);
 await assert.rejects(pool.query("update pasajeros set estado='activo' where id=$1",[pax]),{code:'23514'});
 await assert.rejects(insertar(null),{code:'23514'},'sin indicar la baja');
 await assert.rejects(insertar(ajena),{code:'23514'},'con la baja de otra persona');
 await assert.rejects(insertar(baja),{code:'23514'},'con la devolución sin entregar');
 // Una sola baja vigente y un solo trámite abierto por pasajero.
 await assert.rejects(pool.query("insert into solicitudes_baja(id,pasajero_id,canal,motivo,registrada_por) values($1,$2,'presencial','Otra baja','admin')",[randomUUID(),pax]),{code:'23514'});
 const activo=await pasajero(),path='/api/admin/atencion/pasajeros/'+activo+'/bajas';
 ok(await call(path,{id:randomUUID(),canal:'presencial',motivo:'Primera solicitud'}),201);
 const repetida=await call(path,{id:randomUUID(),canal:'presencial',motivo:'Segunda solicitud'});
 assert.equal(repetida.status,409);assert.match(repetida.body.error,/en trámite/);
});
