// Baja automática por mora: nace apagada, la enciende Total y solo la tarea diaria da bajas.
// Datos inventados. Las fechas se pasan a mano; 2026 usa el calendario oficial que carga la migración.
require('./helpers/sin-secretos');
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:'Prueba-automatica-admin-42',
 ...Object.fromEntries([1,2,3,4,5].map(n=>[`EAA_AGENTE${n}_PASSWORD`,`Prueba-automatica-agente-${n}-42`]))});
const db=require('../lib/db'),accounts=require('../lib/student-accounts'),ledger=require('../lib/payments-ledger');
const automatic=require('../lib/automatic-withdrawals'),planned=require('../lib/student-planned-withdrawals'),benefits=require('../lib/student-benefits');
const attention=require('../lib/attention'),surcharge=require('../lib/installment-surcharge'),{access}=require('../lib/admin-access'),{PROFILES}=require('../lib/admin-users');
const {todayInCordoba}=require('../lib/student-delinquency');
const {inscriptoEl}=require('./helpers/inscripto-el'),{createAppServer}=require('../server');
const HOY=todayInCordoba(),ANIO=Number(HOY.slice(0,4));
let pool,server,base,school,trip,dni=48200000;
const one=async(sql,params)=>(await pool.query(sql,params)).rows[0];
const cuota=(vencimiento,recargo)=>({concepto:'Cuota ficticia',vencimiento,monto:'100',...(recargo?{segundoVencimiento:surcharge.secondDue(vencimiento),recargoSegundo:recargo}:{})});

async function contrato(vencimientos,{recargo}={}) {
 const codigo='AUTO-'+randomUUID().slice(0,8),cuotas=vencimientos.map(dia=>cuota(dia,recargo));
 const group=(await one("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5',$3) returning id",[trip,school,codigo])).id;
 const id=(await one("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,$3,'activo') returning id",[trip,group,codigo])).id;
 const plan=(await one("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan ficticio',$2) returning id",[id,cuotas.length])).id;
 const row=(await accounts.plans()).find(item=>item.id===plan);
 const terms=await accounts.configure(plan,{version:row.version,planVersion:row.planVersion,moneda:'ARS',total:String(100*cuotas.length),cuotas},'admin');
 return {id,group,plan,terms};
}
async function pasajero(contract,{apellido='Ficticio',alta='2026-01-05'}={}) {
 const person=(await one("insert into personas(nombre,apellido,numero_documento) values('Pasajero',$1,$2) returning id",[apellido,String(dni++)])).id;
 const id=(await one("insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado) values($1,$2,$3,$4,$5,'activo') returning id",
  [person,trip,contract.group,contract.id,contract.plan])).id;
 await inscriptoEl(pool,alta,()=>accounts.confirm(id,{planId:contract.plan,version:contract.terms.version,planVersion:contract.terms.planVersion},'admin'));
 return id;
}
// Un pasajero con la cuota de julio impaga: le corresponde la baja desde el 24/08/2026.
const moroso=async(opciones)=>pasajero(await contrato(['2026-07-10','2031-03-10']),opciones);
async function pagar(pax,monto,{transferida,cargada=transferida,numero=1,imputar=true}) {
 const {pago}=await ledger.create({id:randomUUID(),pasajeroId:pax,fecha:cargada,monto,medio:'transferencia',fechaTransferencia:transferida,concepto:'Cobro ficticio'},'admin');
 if(imputar) await accounts.allocate({id:randomUUID(),pagoId:pago.id,cuotaId:(await accounts.summary(pax)).cuotas.find(row=>row.numero===numero).id,monto},'admin');
}
const fila=async(pax,today)=>(await planned.assess(pool,{today,passengerId:pax}))[0];
const corresponden=async today=>(await planned.assess(pool,{today})).filter(row=>row.situacion==='corresponde').length;
const encender=async(today,limite=10)=>automatic.configure({activa:true,limite,confirmadas:await corresponden(today)},'total-ficticio',{today});
const correr=today=>automatic.run({today});
const estado=async pax=>(await one('select estado from pasajeros where id=$1',[pax])).estado;
const bajas=async()=>(await one('select count(*)::int as n from bajas_automaticas')).n;
// Deja algo ocurriendo entre que la corrida arma la lista y que bloquea al pasajero.
async function entreListaYBaja(accion,today) {
 const original=planned.assess;let hecho=false;
 planned.assess=async(client,options)=>{
  const rows=await original(client,options);
  if(!hecho&&!options.passengerId) {hecho=true;await accion();}
  return rows;
 };
 try {return await correr(today);} finally {planned.assess=original;}
}
async function comprobante(pax) {
 const documents=require('../lib/documents');
 documents.__test.setStorage({configured:()=>true,put:async()=>{},get:async()=>null,remove:async()=>{}});
 const pdf=await require('pdf-lib').PDFDocument.create();pdf.addPage();
 await documents.upload('pasajeros',pax,{id:randomUUID(),nombre:'Comprobante ficticio.pdf',mime:'application/pdf',tipo:'comprobante_pago',
  contenidoBase64:Buffer.from(await pdf.save()).toString('base64')},'admin');
}
async function call(path,{body,cookie,method=body?'POST':'GET',headers={}}={}) {
 const r=await fetch(base+path,{method,headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});
 return {status:r.status,body:await r.json()};
}
const login=async(username,password)=>{
 const r=await fetch(base+'/api/admin/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({username,password})});
 assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0];
};
const ok=(r,status=200)=>{assert.equal(r.status,status,JSON.stringify(r.body));return r.body;};

test.before(async()=>{
 pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'?await require('./helpers/postgres-local').crearPostgresLocal():await require('./helpers/pglite-pool').crearPoolLocal();
 db.__test.setPool(pool);
 school=(await one("insert into colegios(nombre) values('Colegio ficticio automática') returning id")).id;
 trip=(await one("insert into viajes(categoria,destino,titulo,fecha_salida) values('estudiantil','Destino ficticio','Viaje ficticio automática','2031-09-15') returning id")).id;
 for(const [username,perfil] of [['agente1','total'],['agente2','tesoreria'],['agente3','administracion'],['agente4','atencion'],['agente5','caja']])
  await pool.query("insert into admin_usuarios(username,nombre,rol,perfil_asignado) values($1,$1,'agencia',$2) on conflict(username) do update set perfil_asignado=excluded.perfil_asignado",[username,perfil]);
 server=createAppServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
});
test.after(async()=>{if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});
// La corrida mira toda la base: cada prueba empieza sin los pasajeros de la anterior y con la baja apagada.
test.beforeEach(async()=>{
 await pool.query("update contratos set estado='inactivo' where codigo_contrato like 'AUTO-%'");
 await pool.query("update configuracion_bajas_automaticas set activa=false,limite=10,confirmadas=null,confirmadas_el=null,actor='sistema'");
});

test('nace apagada: la corrida no hace nada hasta que Total la enciende con el número de la lista',async()=>{
 const pax=await moroso(),today='2026-08-24';
 assert.equal((await automatic.status(today)).activa,false);
 const corridas=()=>one('select count(*)::int as n from corridas_bajas_automaticas');
 const antes=await corridas();
 assert.deepEqual(await correr(today),{estado:'apagada',previstas:0,dadas:0,errores:0});
 assert.deepEqual([await estado(pax),await corridas()],['activo',antes]);

 for(const confirmadas of [undefined,0,2,'1'])
  await assert.rejects(automatic.configure({activa:true,limite:10,confirmadas},'total-ficticio',{today}),e=>e.statusCode===409&&/hoy se darían 1/.test(e.message));
 await assert.rejects(automatic.configure({activa:'si'},'total-ficticio',{today}),e=>e.statusCode===400);
 for(const limite of [0,201,1.5,'10']) await assert.rejects(automatic.configure({activa:true,limite,confirmadas:1},'total-ficticio',{today}),e=>e.statusCode===400);
 assert.equal((await automatic.status(today)).activa,false);

 await encender(today);
 assert.equal(await estado(pax),'activo','encender no da bajas: las da la tarea');
 await automatic.configure({activa:false},'total-ficticio',{today});
 assert.equal((await correr(today)).estado,'apagada');
 assert.equal(await estado(pax),'activo');
 await encender(today);
 assert.deepEqual(await correr(today),{estado:'completa',previstas:1,dadas:1,errores:0});
 assert.equal(await estado(pax),'baja');
 const {rows}=await pool.query("select accion,actor_username,detalle from eventos_administrativos where entidad='baja_automatica' order by id");
 assert.deepEqual(rows.map(row=>row.accion),['encender','apagar','encender']);
 assert.ok(rows.every(row=>row.actor_username==='total-ficticio'));
 assert.deepEqual(rows[0].detalle,{limite:10,confirmadas:1});
});

test('límites: el 15 en término, el 16 en mora, y la baja 5 días hábiles después sin contar fin de semana ni feriado',async()=>{
 const pax=await moroso();
 assert.equal(await fila(pax,'2026-07-15'),undefined,'el 15 todavía está en término');
 const row=await fila(pax,'2026-07-16');
 // El segundo 15 es sábado y el lunes 17/08 es feriado: se cuentan 18, 19, 20, 21 y 24.
 assert.deepEqual([row.situacion,row.mora_desde,row.segundo_15,row.baja_desde,row.sin_calendario],['prevista','2026-07-16','2026-08-15','2026-08-24',false]);
 await encender('2026-08-21');
 assert.deepEqual(await correr('2026-08-21'),{estado:'completa',previstas:0,dadas:0,errores:0});
 assert.equal(await estado(pax),'activo','el viernes 21 todavía no');
 assert.equal((await correr('2026-08-24')).dadas,1);
 assert.equal(await estado(pax),'baja');
});

test('la baja queda firmada por Sistema, con regla, cuota, fechas y deuda, y sin inventar la liquidación',async()=>{
 const contract=await contrato(['2026-06-10','2026-07-10','2031-03-10'],{recargo:'20'}),pax=await pasajero(contract),today='2026-08-24';
 await pagar(pax,'100',{transferida:'2026-06-08'});
 await encender(today);await correr(today);
 const {solicitud,baja,detalle}=await one(`select to_jsonb(s) as solicitud,to_jsonb(b) as baja,to_jsonb(a) as detalle from solicitudes_baja s
  join bajas_ejecutadas b on b.solicitud_id=s.id join bajas_automaticas a on a.solicitud_id=s.id where s.pasajero_id=$1`,[pax]);
 assert.deepEqual([solicitud.canal,solicitud.estado,solicitud.registrada_por,solicitud.decidida_por],['automatica','autorizada','Sistema','Sistema']);
 assert.match(solicitud.motivo,/la cuota 2, con vencimiento el 10\/07\/2026, siguió impaga 5 días hábiles después del 15 del segundo mes/);
 assert.match(solicitud.decision,/En mora desde el 16\/07\/2026.*15 del segundo mes: 15\/08\/2026.*desde el 24\/08\/2026.*120,00.*20,00 de recargo/);
 assert.equal(solicitud.cuenta_al_decidir.pagado_centavos,'10000','lo pagado queda registrado');
 assert.deepEqual([detalle.mora_desde,detalle.segundo_15,detalle.baja_desde,detalle.a_pagar_centavos,detalle.recargo_centavos],['2026-07-16','2026-08-15','2026-08-24',12000,2000]);
 assert.deepEqual([baja.ejecutada_por,baja.liquidacion_id,baja.devolucion_pendiente_centavos,baja.saldo_cancelado_centavos],['Sistema',null,0,20000]);
 const cuenta=await accounts.summary(pax,today);
 assert.deepEqual([cuenta.pagado_centavos,cuenta.baja.liquidacion_pendiente],['10000',true]);
 const evento=await one("select accion,actor_username,detalle from eventos_administrativos where entidad='solicitud_baja' and entidad_id=$1",[solicitud.id]);
 assert.deepEqual(evento,{accion:'ejecutar_baja',actor_username:'Sistema',detalle:{automatica:true,cuota:2,baja_desde:'2026-08-24'}});
 const estadoGrupal=await attention.contractStatement(contract.id,{includeAccounts:true});
 assert.deepEqual([estadoGrupal.bajas_ejecutadas,estadoGrupal.bajas_sin_liquidar],[1,1]);
 // El registro no se puede cambiar ni borrar.
 await assert.rejects(pool.query('delete from bajas_automaticas where solicitud_id=$1',[solicitud.id]),/conservan/);
 await assert.rejects(pool.query('update bajas_ejecutadas set saldo_cancelado_centavos=1 where solicitud_id=$1',[solicitud.id]),/conservan/);
});

test('diciembre a enero: cruza de año y, sin el calendario del año nuevo, no da bajas y avisa',async()=>{
 const pax=await pasajero(await contrato(['2026-12-10','2031-03-10'])),today='2027-01-22';
 // Empieza sin 2027, tenga o no la base cargado ese año.
 await pool.query('delete from feriados where anio=2027');await pool.query('delete from calendarios_feriados where anio=2027');
 const row=await fila(pax,today);
 assert.deepEqual([row.mora_desde,row.segundo_15,row.baja_desde,row.sin_calendario],['2026-12-16','2027-01-15','2027-01-22',true]);
 await assert.rejects(encender(today),e=>e.statusCode===409&&/feriados de 2027/.test(e.message));
 // Encendida desde el año anterior: la corrida tampoco da bajas.
 await automatic.configure({activa:true,limite:10,confirmadas:0},'total-ficticio',{today:'2026-12-20'});
 assert.deepEqual(await correr(today),{estado:'sin_calendario',previstas:0,dadas:0,errores:0});
 const status=await automatic.status(today);
 assert.deepEqual([status.calendario,status.ultima.estado,await estado(pax)],[false,'sin_calendario','activo']);

 const feriados=[{fecha:'2027-01-01',nombre:'Año Nuevo'},{fecha:'2027-01-20',nombre:'Feriado inventado'}],carga={anio:2027,fuente:'Calendario ficticio de prueba',feriados,completo:true};
 const opciones={today};
 for(const mala of [{...carga,completo:false},{...carga,anio:2029},{...carga,fuente:''},{...carga,feriados:[]},{...carga,feriados:[{fecha:'2026-01-01',nombre:'De otro año'}]},
  {...carga,feriados:[feriados[0],feriados[0]]},{...carga,feriados:[{fecha:'2027-02-30',nombre:'No existe'}]}])
  await assert.rejects(automatic.saveHolidays(mala,'total-ficticio',opciones),e=>e.statusCode===400);
 assert.equal((await automatic.status(today)).calendario,false);
 assert.deepEqual(await automatic.saveHolidays(carga,'total-ficticio',opciones),{anio:2027,cargados:2});
 const corrida=await fila(pax,today);
 assert.deepEqual([corrida.baja_desde,corrida.situacion,corrida.sin_calendario],['2027-01-25','prevista',false],'el feriado nuevo corre la fecha');
 assert.equal((await correr(today)).dadas,0);
 assert.equal((await correr('2027-01-25')).dadas,1);
 assert.equal(await estado(pax),'baja');
});

test('inscripción del 15 y del 16: recargo, suspensión, lista y baja salen de la misma fecha',async()=>{
 const contract=await contrato(['2026-07-20','2026-08-10','2031-03-10'],{recargo:'20'});
 const quince=await pasajero(contract,{alta:'2026-07-15'}),dieciseis=await pasajero(contract,{alta:'2026-07-16'});
 const ver=async(pax,dia)=>{
  const {cuotas:[primera],mora}=await accounts.summary(pax,dia);
  return [primera.recargo_incluido_centavos,mora.estado==='suspendido',Boolean(await fila(pax,dia))];
 };
 assert.deepEqual(await ver(quince,'2026-07-16'),['2000',true,true]);
 assert.deepEqual(await ver(dieciseis,'2026-07-16'),['0',false,false]);
 assert.deepEqual(await ver(dieciseis,'2026-08-15'),['0',false,false],'tampoco figura vencida después del vencimiento impreso');
 assert.deepEqual(await ver(dieciseis,'2026-08-16'),['2000',true,true]);
 assert.equal((await fila(quince,'2026-08-24')).baja_desde,'2026-08-24');
 const corrida=await fila(dieciseis,'2026-08-24');
 assert.deepEqual([corrida.situacion,corrida.cuota.numero,corrida.segundo_15,corrida.baja_desde],['prevista',1,'2026-09-15','2026-09-22']);
 // La segunda cuota no se corre: también entra en mora el 16 de agosto.
 assert.deepEqual((await accounts.summary(dieciseis,'2026-08-16')).cuotas.map(row=>row.corre_desde),['2026-08-16','2026-08-16','2031-03-16']);
 await encender('2026-08-24');await correr('2026-08-24');
 assert.deepEqual([await estado(quince),await estado(dieciseis)],['baja','activo']);
 await correr('2026-09-21');assert.equal(await estado(dieciseis),'activo');
 await correr('2026-09-22');assert.equal(await estado(dieciseis),'baja');
});

test('reincorporarse después del 15 corre la fecha igual que inscribirse; refinanciar no la empieza de nuevo',async()=>{
 const contract=await contrato(['2026-07-20','2031-03-10']);
 const revision=async(tipo)=>{
  const pax=await pasajero(contract),old=await one('select * from cuentas_pasajeros where pasajero_id=$1',[pax]),id=randomUUID();
  const cronograma=JSON.stringify([{numero:1,concepto:'Plan nuevo 1/1',vencimiento:'2026-07-28',monto_centavos:'20000'}]);
  if(tipo==='reincorporacion_id') await pool.query(`insert into reincorporaciones(id,pasajero_id,cuenta_anterior_id,motivo,monto_origen,monto_vigente_centavos,pagado_centavos,saldo_centavos,cronograma,actor)
   values($1,$2,$3,'Prueba ficticia','manual',20000,0,20000,$4::jsonb,'admin')`,[id,pax,old.id,cronograma]);
  else {
   // Solo interesa la cuenta resultante: se arma directo, sin el recorrido de autorización.
   await pool.query(`insert into solicitudes_refinanciacion(id,pasajero_id,motivo,registrada_por,estado,autoridad,decision,decidida_por,decidida_en,propuesta)
    values($1,$2,'Prueba ficticia','admin','autorizada','Dueño ficticio','Autoriza','admin',now(),jsonb_build_object('plan',$3::jsonb))`,
    [id,pax,JSON.stringify({id:old.plan_id,version:old.plan_version,nombre:'Plan nuevo',total_centavos:'20000',cronograma:JSON.parse(cronograma),condiciones:old.condiciones})]);
  }
  await inscriptoEl(pool,'2026-07-20',()=>pool.query(`with nueva as (insert into cuentas_pasajeros(pasajero_id,plan_id,contrato_id,plan_version,moneda,total_centavos,cronograma,condiciones,actor_username,revision_cuenta,${tipo})
    values($1,$2,$3,$4,'ARS',20000,$5::jsonb,$6,'admin',2,$7) returning id)
   insert into cuotas_pasajeros(cuenta_id,numero,concepto,vencimiento,monto_centavos) select id,1,'Plan nuevo 1/1','2026-07-28',20000 from nueva`,
   [pax,old.plan_id,contract.id,old.plan_version,cronograma,old.condiciones,id]));
  return (await accounts.summary(pax,'2026-07-25')).cuotas[0].corre_desde;
 };
 assert.equal(await revision('reincorporacion_id'),'2026-08-16');
 assert.equal(await revision('refinanciacion_id'),'2026-07-16');
});

test('vale la fecha de la transferencia aunque se cargue tarde, y un pago parcial lo decide una persona',async()=>{
 const contract=await contrato(['2026-07-10','2031-03-10'],{recargo:'20'}),today='2026-08-24';
 const enFecha=await pasajero(contract),parcial=await pasajero(contract),impago=await pasajero(contract);
 assert.equal((await fila(enFecha,today)).situacion,'corresponde');
 await pagar(enFecha,'100',{transferida:'2026-07-15',cargada:today});// Sin recargo: el 15 está en término.
 await pagar(parcial,'1',{transferida:'2026-08-20'});
 assert.equal(await fila(enFecha,today),undefined);
 const row=await fila(parcial,today);
 assert.deepEqual([row.situacion,row.motivos],['revisar',['pago_parcial']]);
 await encender(today);
 assert.deepEqual(await correr(today),{estado:'completa',previstas:1,dadas:1,errores:0});
 assert.deepEqual([await estado(enFecha),await estado(parcial),await estado(impago)],['activo','activo','baja']);
});

test('con una cuota paga en parte y otra impaga entera, la baja es por la impaga entera',async()=>{
 const pax=await pasajero(await contrato(['2026-07-10','2026-08-10','2031-03-10']));
 await pagar(pax,'40',{transferida:'2026-07-10'});
 // Julio, paga en parte, llega a su fecha el 24/08 y la decide una persona. Agosto, entera, llega el 22/09.
 await encender('2026-08-24');
 assert.equal((await fila(pax,'2026-08-24')).situacion,'revisar');
 assert.equal((await correr('2026-08-24')).dadas,0);
 assert.equal((await correr('2026-09-21')).dadas,0);
 assert.deepEqual([(await correr('2026-09-22')).dadas,await estado(pax)],[1,'baja']);
 assert.equal((await one(`select q.numero from bajas_automaticas b join solicitudes_baja s on s.id=b.solicitud_id join cuotas_pasajeros q on q.id=b.cuota_id
  where s.pasajero_id=$1`,[pax])).numero,2);
});

test('no corre dos veces: repetir la tarea o lanzarla a la vez da una sola baja por cuenta y cuota',async()=>{
 const todos=[await moroso(),await moroso(),await moroso()],today='2026-08-24',antes=await bajas();
 await encender(today);
 const corridas=await Promise.all([correr(today),correr(today)]);
 assert.equal(corridas[0].dadas+corridas[1].dadas,3);
 assert.equal(corridas[0].errores+corridas[1].errores,0);
 assert.deepEqual(await correr(today),{estado:'completa',previstas:0,dadas:0,errores:0});
 assert.equal(await bajas(),antes+3);
 for(const pax of todos) assert.deepEqual(await one(`select count(*)::int as solicitudes,count(b.solicitud_id)::int as bajas from solicitudes_baja s
  left join bajas_ejecutadas b on b.solicitud_id=s.id where s.pasajero_id=$1`,[pax]),{solicitudes:1,bajas:1});
});

test('si un día no corrió, la corrida siguiente se pone al día',async()=>{
 const pax=await moroso();
 await encender('2026-08-20');
 assert.equal((await correr('2026-09-02')).dadas,1);
 assert.equal((await one('select baja_desde::text from bajas_automaticas a join solicitudes_baja s on s.id=a.solicitud_id where s.pasajero_id=$1',[pax])).baja_desde,'2026-08-24');
});

test('lo que entra justo antes frena la baja: pago, comprobante, pausa o apagado',async()=>{
 const today='2026-08-24';
 const casos={
  pago:pax=>pagar(pax,'100',{transferida:today}),
  sinImputar:pax=>pagar(pax,'100',{transferida:today,imputar:false}),
  comprobante,
  pausa:pax=>automatic.pause({pasajeroId:pax,hasta:'2026-09-10',motivo:'Acordado por teléfono'},'caja-ficticia',{today}),
  apagado:()=>automatic.configure({activa:false},'total-ficticio',{today})
 };
 for(const [nombre,accion] of Object.entries(casos)) {
  const pax=await moroso();
  await encender(today);
  const corrida=await entreListaYBaja(()=>accion(pax),today);
  assert.equal(corrida.previstas,1,nombre);
  assert.deepEqual([corrida.dadas,corrida.errores,await estado(pax)],[0,0,'activo'],nombre);
  await pool.query("update contratos set estado='inactivo' where id=(select contrato_id from pasajeros where id=$1)",[pax]);
 }
});

test('cada motivo de exclusión queda en la lista y la corrida no da esa baja',async()=>{
 const contract=await contrato(['2026-07-10','2031-03-10']),today='2026-08-24',pax={};
 for(const nombre of ['comprobante','sinImputar','liberado','salida','baja','refinanciacion','pausado','vencida']) pax[nombre]=await pasajero(contract,{apellido:nombre});
 pax.altaPosterior=await pasajero(contract,{alta:'2026-08-03'});
 pax.contratoInactivo=await moroso();
 await comprobante(pax.comprobante);
 await pagar(pax.sinImputar,'100',{transferida:today,imputar:false});
 await pool.query("insert into reglas_liberados(contrato_id,revision,cada_pasajeros,dias_control,porcentaje_grupal,exige_pago_total,exige_puntualidad,exige_sin_atrasos_previos,referencia,actor) values($1,1,10,30,0,false,false,false,'Regla ficticia','admin')",[contract.id]);
 await pool.query("insert into confirmaciones_liberados(contrato_id,revision,cantidad,control,actor) values($1,1,1,'{}','admin')",[contract.id]);
 await pool.query("insert into asignaciones_liberados(contrato_id,total_confirmado,cupo,pasajero_id,referencia,actor) values($1,1,1,$2,'Cupo ficticio','admin')",[contract.id,pax.liberado]);
 const departure=(await one("insert into contingentes(viaje_id,nombre,fecha_salida) values($1,'Salida ficticia','2026-08-20') returning id",[trip])).id;
 await pool.query('insert into contingente_grupos(contingente_id,grupo_id,viaje_id) values($1,$2,$3)',[departure,contract.group,trip]);
 await pool.query('update pasajeros set contingente_id=$1 where id=$2',[departure,pax.salida]);
 await pool.query("insert into solicitudes_baja(id,pasajero_id,canal,motivo,registrada_por) values($1,$2,'presencial','Pedido ficticio','admin')",[randomUUID(),pax.baja]);
 await pool.query("insert into solicitudes_refinanciacion(id,pasajero_id,motivo,registrada_por) values($1,$2,'Pedido ficticio','admin')",[randomUUID(),pax.refinanciacion]);
 await automatic.pause({pasajeroId:pax.pausado,hasta:today,motivo:'Acordado por teléfono'},'caja-ficticia',{today:'2026-08-20'});
 await pool.query("update contratos set estado='inactivo' where id=(select contrato_id from pasajeros where id=$1)",[pax.contratoInactivo]);
 const rows=new Map((await planned.assess(pool,{today})).map(row=>[row.id,row]));
 assert.deepEqual(Object.fromEntries(Object.entries(pax).map(([nombre,id])=>[nombre,[rows.get(id).situacion,...rows.get(id).motivos]])),{
  comprobante:['revisar','comprobante_sin_revisar'],sinImputar:['revisar','pago_sin_imputar'],liberado:['afuera','liberado'],salida:['afuera','viaje_salido'],
  baja:['afuera','tramite_en_curso'],refinanciacion:['afuera','tramite_en_curso'],pausado:['afuera','pausada'],vencida:['corresponde'],
  altaPosterior:['revisar','cuota_anterior_al_alta'],contratoInactivo:['afuera','contrato_inactivo']
 });
 await encender(today);
 assert.deepEqual(await correr(today),{estado:'completa',previstas:1,dadas:1,errores:0});
 for(const [nombre,id] of Object.entries(pax)) assert.equal(await estado(id),nombre==='vencida'?'baja':'activo',nombre);
 // La pausa vale hasta su último día; al siguiente corresponde otra vez.
 assert.equal((await correr('2026-08-25')).dadas,1);
 assert.equal(await estado(pax.pausado),'baja');
});

test('la pausa pide motivo y fecha, se reemplaza y se levanta',async()=>{
 const pax=await moroso(),today='2026-08-24',opciones={today};
 const pausar=extra=>automatic.pause({pasajeroId:pax,hasta:'2026-09-10',motivo:'Acordado por teléfono',...extra},'caja-ficticia',opciones);
 for(const extra of [{motivo:''},{hasta:'2026-08-23'},{hasta:'2028-01-01'},{hasta:'10/09/2026'},{pasajeroId:'x'}]) await assert.rejects(pausar(extra),e=>e.statusCode===400);
 await assert.rejects(pausar({pasajeroId:randomUUID()}),e=>e.statusCode===404);
 await pausar();await pausar({hasta:'2026-09-20'});
 const {pausa}=await fila(pax,today);
 assert.deepEqual(pausa,{hasta:'2026-09-20',motivo:'Acordado por teléfono',actor:'caja-ficticia'});
 await automatic.pause({pasajeroId:pax,levantar:true},'caja-ficticia',opciones);
 assert.equal((await fila(pax,today)).situacion,'corresponde');
 await assert.rejects(automatic.pause({pasajeroId:pax,levantar:true},'caja-ficticia',opciones),e=>e.statusCode===409);
 assert.equal((await one('select count(*)::int as n from pausas_baja where pasajero_id=$1',[pax])).n,2,'las pausas quedan como historial');
});

test('encendido con deudas viejas y freno: pasa el límite solo el número que Total confirmó, una vez',async()=>{
 const today='2026-08-24',viejo=await pasajero(await contrato(['2026-03-10','2031-03-10']));
 await moroso();await moroso();
 await encender(today,2);
 assert.deepEqual(await correr(today),{estado:'completa',previstas:3,dadas:3,errores:0},'el 3 estaba confirmado');
 assert.equal(await estado(viejo),'baja','quien ya debía desde antes también recibe la baja');

 const nuevos=[await moroso(),await moroso(),await moroso()];
 assert.deepEqual(await correr('2026-08-25'),{estado:'frenada',previstas:3,dadas:0,errores:0});
 for(const pax of nuevos) assert.equal(await estado(pax),'activo');
 assert.equal((await automatic.status('2026-08-25')).ultima.estado,'frenada');
 // Lo confirmado vence a la semana y no cubre una lista que siguió creciendo.
 await encender('2026-08-25',2);
 assert.equal((await correr('2026-09-02')).estado,'frenada');
 await encender('2026-09-02',2);
 nuevos.push(await moroso());
 assert.equal((await correr('2026-09-02')).estado,'frenada');
 await encender('2026-09-02',2);
 assert.equal((await correr('2026-09-02')).dadas,4);
});

test('un error en un pasajero no corta a los demás y se reintenta',async()=>{
 const roto=await moroso({apellido:'Aaa'}),sano=await moroso({apellido:'Zzz'}),today='2026-08-24';
 await encender(today);
 const original=accounts.summaryWithClient,log=console.error;console.error=()=>{};
 accounts.summaryWithClient=async(client,id,...rest)=>{if(id===roto)throw Error('Falla ficticia');return original(client,id,...rest);};
 try {assert.deepEqual(await correr(today),{estado:'con_errores',previstas:2,dadas:1,errores:1});}
 finally {accounts.summaryWithClient=original;console.error=log;}
 assert.deepEqual([await estado(roto),await estado(sano)],['activo','baja']);
 assert.equal((await one('select count(*)::int as n from solicitudes_baja where pasajero_id=$1',[roto])).n,0,'no queda nada a medias');
 assert.equal((await correr(today)).dadas,1);
});

test('después de la baja automática: se carga la liquidación, se entrega la devolución y vuelve al precio de hoy',async()=>{
 const admin=await login('admin',process.env.EAA_ADMIN_PASSWORD);
 const post=(path,body)=>call(path,{body,cookie:admin});
 const darla=async()=>{
  // Con fechas de este año: el calendario ficticio solo hace falta para poder correr hoy.
  await pool.query("insert into calendarios_feriados(anio,fuente,actor) values($1,'Calendario ficticio','admin') on conflict do nothing",[ANIO]);
  const pax=await pasajero(await contrato([`${ANIO-1}-01-10`,`${ANIO-1}-02-10`,'2031-03-10']),{alta:`${ANIO-2}-01-05`});
  await pagar(pax,'100',{transferida:`${ANIO-1}-01-08`});
  await encender(HOY);assert.equal((await correr(HOY)).dadas,1);
  const ruta='/api/admin/atencion/pasajeros/'+pax;
  return {pax,ruta,solicitud:(await one('select id from solicitudes_baja where pasajero_id=$1',[pax])).id};
 };
 const liquidar=async({ruta,solicitud},{retencion,devolucion})=>{
  const stage=`${ruta}/bajas/${solicitud}`;
  const preparada=await post(stage+'/liquidacion',{id:randomUUID(),revision:0,pagadoCentavos:'10000',saldoCentavos:'20000',clausula:'Cláusula ficticia',valorViaje:'300',retencion,devolucion});
  if(preparada.status!==201) return preparada;
  const liquidacionId=preparada.body.liquidacion.id;
  ok(await post(stage+'/aprobar-liquidacion',{liquidacionId,autoridad:'Dueño ficticio',autorizacionConfirmada:true}));
  return post(stage+'/ejecutar',{liquidacionId,ejecucionConfirmada:true});
 };
 const simular=({ruta})=>call(ruta+'/reincorporaciones/simulacion?cuotas=2&monto=500',{cookie:admin});
 const volver=async caso=>{
  const s=ok(await simular(caso));
  ok(await post(caso.ruta+'/reincorporaciones',{id:randomUUID(),motivo:'La familia decidió volver',confirmada:true,monto:'500',huella:s.huella,
   cuotas:s.cuotas.map(q=>({vencimiento:q.vencimiento,monto:String(Number(q.monto_centavos)/100),
    ...(q.segundo_vencimiento?{segundoVencimiento:q.segundo_vencimiento,recargoSegundo:String(Number(q.recargo_segundo_centavos)/100)}:{})}))}),201);
  return s;
 };

 // Sin liquidación cargada también puede volver: paga 500 de hoy menos los 100 que ya pagó.
 const directo=await darla();
 assert.equal((await volver(directo)).saldo_centavos,'40000');
 assert.equal(await estado(directo.pax),'activo');
 const cuenta=await accounts.summary(directo.pax);
 assert.deepEqual([cuenta.saldo_centavos,cuenta.mora?.estado==='suspendido'],['40000',false]);
 assert.equal(await fila(directo.pax,HOY),undefined,'la deuda de antes no lleva a otra baja');
 assert.equal((await liquidar(directo,{retencion:'100',devolucion:'0'})).status,409,'una baja revertida ya no se liquida');

 // Con la liquidación cargada después, la devolución pasa a Caja y recién entregada permite volver.
 const liquidado=await darla();
 ok(await liquidar(liquidado,{retencion:'30',devolucion:'70'}));
 const baja=await one('select liquidacion_id,devolucion_pendiente_centavos::text as devolucion,saldo_cancelado_centavos::text as saldo,ejecutada_por from bajas_ejecutadas where solicitud_id=$1',[liquidado.solicitud]);
 assert.ok(baja.liquidacion_id);
 assert.deepEqual([baja.devolucion,baja.saldo,baja.ejecutada_por],['7000','20000','Sistema']);
 assert.equal((await accounts.summary(liquidado.pax)).baja.liquidacion_pendiente,false);
 await assert.rejects(pool.query('update bajas_ejecutadas set liquidacion_id=null where solicitud_id=$1',[liquidado.solicitud]),/conservan/);
 assert.equal((await simular(liquidado)).status,409,'primero se entrega la devolución');
 const sesionId=randomUUID();
 ok(await post('/api/admin/caja/abrir',{id:sesionId,inicial:{ARS:'0'}}));
 ok(await post('/api/admin/caja/devoluciones',{solicitudId:liquidado.solicitud,sesionId,medio:'transferencia',monto:'70',referencia:'Devolución ficticia',entregaConfirmada:true}));
 assert.equal((await volver(liquidado)).saldo_centavos,'47000','500 de hoy menos los 30 que quedaron pagados');
});

test('liberados: a quien volvió le cuentan los atrasos de antes de la baja y de después de volver, no los del medio',async()=>{
 const contract=await contrato(['2026-03-10','2026-05-10','2031-03-10']);
 await benefits.configure(contract.id,{revision:0,cadaPasajeros:1,diasControl:30,porcentajeGrupal:0,pagoTotal:false,puntualidad:false,sinAtrasos:true,referencia:'Regla ficticia'},'admin');
 // Baja el 20/04 y vuelta el 20/06: la cuota de mayo venció mientras estaba de baja.
 const volvio=async({pagoMarzo,cuotaNueva,pagoNueva})=>{
  const pax=await pasajero(contract),old=await one('select * from cuentas_pasajeros where pasajero_id=$1',[pax]),baja=randomUUID(),vuelta=randomUUID();
  await pagar(pax,'100',{transferida:pagoMarzo});
  const cuota=await one('select id from cuotas_pasajeros where cuenta_id=$1 and numero=2',[old.id]);
  const corrida=await one("insert into corridas_bajas_automaticas(fecha,estado) values('2026-04-20','completa') returning id");
  await pool.query("insert into solicitudes_baja(id,pasajero_id,canal,motivo,registrada_por,estado,decidida_por,decidida_en,decision,nombre_autoriza,cuenta_al_decidir) values($1,$2,'automatica','Baja ficticia','Sistema','autorizada','Sistema','2026-04-20T12:00:00-03:00','Baja ficticia','Regla ficticia','{}')",[baja,pax]);
  await pool.query("insert into bajas_ejecutadas(solicitud_id,pasajero_id,saldo_cancelado_centavos,devolucion_pendiente_centavos,ejecutada_por,deuda_vencida_centavos,ejecutada_en) values($1,$2,20000,0,'Sistema',0,'2026-04-20T12:00:00-03:00')",[baja,pax]);
  await pool.query("insert into bajas_automaticas(solicitud_id,cuota_id,corrida_id,mora_desde,segundo_15,baja_desde,a_pagar_centavos,recargo_centavos) values($1,$2,$3,'2026-03-16','2026-04-15','2026-04-22',10000,0)",[baja,cuota.id,corrida.id]);
  const cronograma=JSON.stringify([{numero:1,concepto:'Reincorporación 1/1',vencimiento:cuotaNueva,monto_centavos:'20000'}]);
  await pool.query(`insert into reincorporaciones(id,pasajero_id,cuenta_anterior_id,motivo,monto_origen,monto_vigente_centavos,pagado_centavos,saldo_centavos,cronograma,actor,baja_revertida_id)
   values($1,$2,$3,'Prueba ficticia','manual',20000,0,20000,$4::jsonb,'admin',$5)`,[vuelta,pax,old.id,cronograma,baja]);
  await inscriptoEl(pool,'2026-06-20',()=>pool.query(`with nueva as (insert into cuentas_pasajeros(pasajero_id,plan_id,contrato_id,plan_version,moneda,total_centavos,cronograma,condiciones,actor_username,revision_cuenta,reincorporacion_id)
    values($1,$2,$3,$4,'ARS',20000,$5::jsonb,$6,'admin',2,$7) returning id)
   insert into cuotas_pasajeros(cuenta_id,numero,concepto,vencimiento,monto_centavos) select id,1,'Reincorporación 1/1',$8::date,20000 from nueva`,
   [pax,old.plan_id,contract.id,old.plan_version,cronograma,old.condiciones,vuelta,cuotaNueva]));
  if(pagoNueva) await pagar(pax,'200',{transferida:pagoNueva});
  return (await benefits.read(contract.id)).proyeccion.con_atrasos;// Acumula los casos anteriores.
 };
 assert.equal(await volvio({pagoMarzo:'2026-03-09',cuotaNueva:'2031-04-10'}),0,'lo que venció mientras estaba de baja no cuenta');
 assert.equal(await volvio({pagoMarzo:'2026-03-20',cuotaNueva:'2031-04-10'}),1,'pagó tarde antes de la baja');
 assert.equal(await volvio({pagoMarzo:'2026-03-09',cuotaNueva:'2026-08-10'}),2,'se atrasó después de volver');
 // Volvió el 20/06: la cuota de ese mes tiene plazo hasta el 15/07.
 assert.equal(await volvio({pagoMarzo:'2026-03-09',cuotaNueva:'2026-06-10',pagoNueva:'2026-07-15'}),2,'pagó la cuota del mes en que volvió dentro del plazo');
 assert.equal(await volvio({pagoMarzo:'2026-03-09',cuotaNueva:'2026-06-10',pagoNueva:'2026-07-16'}),3,'el 16 del mes siguiente ya es atraso');
});

test('liberados: a quien se inscribió después del 15, la cuota de ese mes le cuenta desde el 16 del mes siguiente',async()=>{
 const casos=[
  ['2026-03-16','2026-04-15',0,'se inscribió el 16 y pagó el último día del plazo'],
  ['2026-03-16','2026-04-16',1,'se inscribió el 16 y pagó un día tarde'],
  ['2026-03-16',null,1,'se inscribió el 16 y no pagó'],
  ['2026-03-15','2026-03-16',1,'se inscribió el 15: cuenta desde el vencimiento impreso, como siempre'],
  ['2026-02-20','2026-03-10',0,'se inscribió el mes anterior y pagó el día del vencimiento'],
  ['2026-02-20','2026-03-11',1,'se inscribió el mes anterior: sin cambios']
 ];
 for(const [alta,pago,atrasos,motivo] of casos) {
  const contract=await contrato(['2026-03-10','2031-03-10']),pax=await pasajero(contract,{alta});
  await benefits.configure(contract.id,{revision:0,cadaPasajeros:1,diasControl:30,porcentajeGrupal:0,pagoTotal:false,puntualidad:true,sinAtrasos:true,referencia:'Regla ficticia'},'admin');
  if(pago) await pagar(pax,'100',{transferida:pago});
  const {con_atrasos,elegibles}=(await benefits.read(contract.id)).proyeccion;
  assert.deepEqual([con_atrasos,elegibles],[atrasos,1-atrasos],motivo);
 }
});

test('la ruta de la tarea diaria rechaza todo sin una clave propia y larga',async()=>{
 const ruta='/api/tareas/bajas-automaticas',clave='clave-ficticia-de-prueba-0123456789-abcdef',con=valor=>({method:'POST',headers:{Authorization:'Bearer '+valor}});
 const admin=await login('admin',process.env.EAA_ADMIN_PASSWORD);
 try {
  delete process.env.EAA_TAREAS_CLAVE;
  for(const pedido of [{method:'POST'},con(''),con('undefined'),con(clave),{method:'POST',cookie:admin},{}]) assert.equal((await call(ruta,pedido)).status,403);
  process.env.EAA_TAREAS_CLAVE='corta';
  assert.equal((await call(ruta,con('corta'))).status,403,'una clave corta no habilita la ruta');
  process.env.EAA_TAREAS_CLAVE=clave;
  for(const pedido of [{method:'POST'},con(clave+'x'),con(clave.slice(1)),{method:'POST',cookie:admin},{method:'POST',headers:{Authorization:clave}}]) assert.equal((await call(ruta,pedido)).status,403);
  assert.equal((await call(ruta+'?clave='+clave,{method:'POST'})).status,403,'la clave no viaja en la dirección');
  assert.equal((await call(ruta,{headers:{Authorization:'Bearer '+clave}})).status,405,'abrir la dirección no da bajas');
  assert.deepEqual(await call(ruta,con(clave)),{status:200,body:{ok:true,estado:'apagada',previstas:0,dadas:0,errores:0}});
 } finally {delete process.env.EAA_TAREAS_CLAVE;}
});

test('mirar las pantallas no da bajas, aun encendida y con bajas que corresponden',async()=>{
 await pool.query("insert into calendarios_feriados(anio,fuente,actor) values($1,'Calendario ficticio','admin') on conflict do nothing",[ANIO]);
 const pax=await pasajero(await contrato([`${ANIO-1}-02-10`,'2031-03-10']),{alta:`${ANIO-2}-01-05`}),cookie=await login('agente1',process.env.EAA_AGENTE1_PASSWORD),antes=await bajas();
 await encender(HOY);
 for(const path of ['/mora','/mora/bajas-previstas','/bajas','/inicio','/pasajeros/'+pax+'/bajas']) ok(await call('/api/admin/atencion'+path,{cookie}));
 const {resumen,automatica}=ok(await call('/api/admin/atencion/mora/bajas-previstas',{cookie}));
 assert.deepEqual([resumen.corresponde,automatica.activa,await estado(pax),await bajas()],[1,true,'activo',antes]);
});

test('permisos: la encienden y cargan feriados Total y admin; la pausan, ellos y Caja con administración',async()=>{
 const permitidos=ruta=>PROFILES.filter(perfil=>!access(perfil,'POST','/api/admin/atencion/mora/'+ruta).denied);
 assert.deepEqual([permitidos('bajas-automaticas'),permitidos('feriados'),permitidos('pausas')],[['admin','total'],['admin','total'],['admin','total','tesoreria']]);
 const pax=await moroso();
 const esperado={admin:[200,200],agente1:[200,200],agente2:[403,200],agente3:[403,403],agente4:[403,403],agente5:[403,403]};
 for(const [usuario,[configurar,pausar]] of Object.entries(esperado)) {
  const cookie=await login(usuario,process.env[`EAA_${usuario.toUpperCase()}_PASSWORD`]),path='/api/admin/atencion/mora/';
  assert.equal((await call(path+'bajas-automaticas',{cookie,body:{activa:false}})).status,configurar,usuario);
  assert.equal((await call(path+'pausas',{cookie,body:{pasajeroId:pax,hasta:HOY,motivo:'Acordado por teléfono'}})).status,pausar,usuario);
  if(configurar===403) assert.equal((await call(path+'feriados',{cookie,body:{}})).status,403,usuario);
  const vista=await call(path+'bajas-previstas',{cookie});
  if(vista.status===200) assert.deepEqual(vista.body.permisos,{configurar:configurar===200,pausar:pausar===200},usuario);
 }
 assert.equal((await call('/api/admin/atencion/mora/pausas',{body:{pasajeroId:pax,hasta:HOY,motivo:'Sin sesión'}})).status,401);
});

test('las tablas nuevas quedan cerradas para el acceso público de Supabase',async()=>{
 const tablas=['calendarios_feriados','feriados','configuracion_bajas_automaticas','pausas_baja','corridas_bajas_automaticas','bajas_automaticas'];
 const {rows}=await pool.query('select relname,relrowsecurity as rls from pg_class where relname=any($1) order by 1',[tablas]);
 assert.deepEqual(rows,[...tablas].sort().map(relname=>({relname,rls:true})));
 const {rows:permisos}=await pool.query("select grantee from information_schema.role_table_grants where table_name=any($1) and grantee in ('anon','authenticated')",[tablas]);
 assert.deepEqual(permisos,[]);
});
