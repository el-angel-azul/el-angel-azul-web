// «Bajas previstas»: a quién le correspondería la baja si la misma cuota sigue impaga. Es una lista de solo lectura.
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
 EAA_ADMIN_PASSWORD:'Prueba-previstas-42',EAA_ATENCION_USERS:'agente1',EAA_AGENTE1_PASSWORD:'Prueba-previstas-at-42',EAA_AGENTE3_PASSWORD:'Prueba-previstas-ad-42'});
const db=require('../lib/db'),accounts=require('../lib/student-accounts'),delinquency=require('../lib/student-delinquency'),
 ledger=require('../lib/payments-ledger'),attention=require('../lib/attention');
const {crearPoolLocal}=require('./helpers/pglite-pool'),{crearCuentaAdministracion}=require('./helpers/cuenta-administracion'),{inscriptoEl}=require('./helpers/inscripto-el');
const {createAppServer}=require('../server');
let pool,server,base,school,trip,dni=47100000;
const one=async(sql,params)=>(await pool.query(sql,params)).rows[0];
const PERIOD=[{concepto:'Cuota 1',vencimiento:'2026-11-10',monto:'100'},{concepto:'Cuota 2',vencimiento:'2026-12-10',monto:'100'},{concepto:'Cuota 3',vencimiento:'2027-08-10',monto:'100'}];

async function contrato(codigo,{cuotas=PERIOD}={}) {
 const group=(await one("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5',$3) returning id",[trip,school,codigo])).id;
 const id=(await one("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,$3,'activo') returning id",[trip,group,codigo])).id;
 const plan=(await one("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan ficticio',$2) returning id",[id,cuotas.length])).id;
 const row=(await accounts.plans()).find(p=>p.id===plan);
 const configured=await accounts.configure(plan,{version:row.version,planVersion:row.planVersion,moneda:'ARS',total:String(cuotas.length*100),cuotas},'admin');
 return {id,group,plan,configured};
}
async function pasajero(contract,apellido,alta='2026-01-05') {
 const person=(await one("insert into personas(nombre,apellido,numero_documento) values('Ficticio',$1,$2) returning id",[apellido,String(dni++)])).id;
 const id=(await one(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado) values($1,$2,$3,$4,$5,'activo') returning id`,
  [person,trip,contract.group,contract.id,contract.plan])).id;
 await inscriptoEl(pool,alta,()=>accounts.confirm(id,{planId:contract.plan,version:contract.configured.version,planVersion:contract.configured.planVersion},'admin'));
 return id;
}
async function pagar(pax,monto,cuota) {
 const {pago}=await ledger.create({id:randomUUID(),pasajeroId:pax,fecha:'2026-12-01',monto,medio:'transferencia',concepto:'Cobro ficticio'},'admin');
 if(cuota) await accounts.allocate({id:randomUUID(),pagoId:pago.id,cuotaId:(await accounts.summary(pax)).cuotas[cuota-1].id,monto},'admin');
}
const lista=(contract,today)=>attention.plannedWithdrawals(new URLSearchParams({contrato:contract.id}),{today});
const fila=async(contract,today,pax)=>(await lista(contract,today)).rows.find(row=>row.id===pax);

test.before(async()=>{
 pool=await crearPoolLocal();db.__test.setPool(pool);
 await crearCuentaAdministracion(pool,'agente3');
 school=(await one("insert into colegios(nombre) values('Colegio ficticio previstas') returning id")).id;
 trip=(await one("insert into viajes(categoria,destino,titulo,fecha_salida) values('estudiantil','Destino ficticio','Viaje ficticio previstas','2027-09-15') returning id")).id;
 server=createAppServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
});
test.after(async()=>{if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});

test('la mora corre desde el 16 del mes de la cuota y la baja se prevé 5 días hábiles después del 15 siguiente',()=>{
 const {dates}=require('../lib/student-planned-withdrawals');
 const calculo=(due,feriados)=>dates(due.slice(0,8)+'16',feriados);
 for(const [due,mora_desde,segundo_15,baja_desde] of [
  ['2027-03-10','2027-03-16','2027-04-15','2027-04-22'],// el segundo 15 es jueves
  ['2027-03-15','2027-03-16','2027-04-15','2027-04-22'],
  ['2026-07-10','2026-07-16','2026-08-15','2026-08-21'],// sábado
  ['2026-10-10','2026-10-16','2026-11-15','2026-11-20'],// domingo
  ['2026-11-20','2026-11-16','2026-12-15','2026-12-22'],// vence después del 15: es el mismo mes
  ['2026-12-10','2026-12-16','2027-01-15','2027-01-22'],// viernes, otro año
  ['2026-12-31','2026-12-16','2027-01-15','2027-01-22'],
  ['2027-01-31','2027-01-16','2027-02-15','2027-02-22'],// lunes
  ['2028-02-29','2028-02-16','2028-03-15','2028-03-22']
 ]) assert.deepEqual(calculo(due),{mora_desde,segundo_15,baja_desde},due);
});

test('el 15 está en término y el 16 no, también al cambiar de año',async()=>{
 const contract=await contrato('PREV-BORDES'),pax=await pasajero(contract,'Bordes');
 await pagar(pax,'100',1);
 assert.equal(await fila(contract,'2026-12-11',pax),undefined,'vencida, antes del primer 15');
 assert.equal(await fila(contract,'2026-12-15',pax),undefined,'el primer 15 todavía está en término');
 const primera=await fila(contract,'2026-12-16',pax);
 assert.deepEqual([primera.situacion,primera.cuota.numero,primera.cuota.vencimiento,primera.mora_desde,primera.segundo_15,primera.baja_desde,primera.motivos],
  ['prevista',2,'2026-12-10','2026-12-16','2027-01-15','2027-01-22',[]]);
 assert.deepEqual([primera.cuota.a_pagar_centavos,primera.vencido_centavos],['10000','10000']);
 assert.equal((await fila(contract,'2027-01-21',pax)).situacion,'prevista','todavía no pasaron los 5 días hábiles');
 assert.equal((await fila(contract,'2027-01-22',pax)).situacion,'corresponde');
 await pagar(pax,'100',2);
 assert.equal(await fila(contract,'2027-01-22',pax),undefined,'pagada');
});

test('tiene que ser la misma cuota: se informa la que llega primero a la fecha',async()=>{
 const contract=await contrato('PREV-CUOTA'),pax=await pasajero(contract,'Dos cuotas');
 const row=await fila(contract,'2026-12-22',pax);
 assert.deepEqual([row.situacion,row.cuota.numero,row.baja_desde,row.vencido_centavos],['corresponde',1,'2026-12-22','20000']);
 await pagar(pax,'100',1);
 const next=await fila(contract,'2026-12-22',pax);
 assert.deepEqual([next.situacion,next.cuota.numero,next.baja_desde],['prevista',2,'2027-01-22']);
});

test('un pago parcial queda a revisar, salvo que otra cuota impaga entera ya cumpla la regla',async()=>{
 const contract=await contrato('PREV-PARCIAL'),pax=await pasajero(contract,'Parcial');
 await pagar(pax,'40',1);
 const row=await fila(contract,'2026-12-22',pax);
 assert.deepEqual([row.situacion,row.motivos,row.cuota.numero,row.cuota.a_pagar_centavos],['revisar',['pago_parcial'],1,'6000']);
 const later=await fila(contract,'2027-01-22',pax);
 assert.deepEqual([later.situacion,later.motivos,later.cuota.numero],['corresponde',[],2]);
});

test('la deuda incluye el recargo, y haber pagado solo una parte del recargo también la decide una persona',async()=>{
 const contract=await contrato('PREV-RECARGO',{cuotas:PERIOD.map(q=>({...q,segundoVencimiento:q.vencimiento.slice(0,8)+'16',recargoSegundo:'20'}))});
 const pax=await pasajero(contract,'Recargo');
 const antes=await fila(contract,'2026-12-22',pax);
 assert.deepEqual([antes.situacion,antes.cuota.a_pagar_centavos,antes.cuota.recargo_centavos,antes.vencido_centavos],['corresponde','12000','2000','24000']);
 await pagar(pax,'15',1);
 const despues=await fila(contract,'2026-12-22',pax);
 assert.deepEqual([despues.situacion,despues.motivos,despues.cuota.numero,despues.cuota.a_pagar_centavos,despues.cuota.recargo_centavos],['revisar',['pago_parcial'],1,'10500','500']);
});

test('lo que frena una baja se muestra con su motivo',async()=>{
 const contract=await contrato('PREV-MOTIVOS'),hoy='2027-01-20';
 const pax={};
 for(const name of ['sinImputar','comprobante','liberado','baja','refinanciacion','salida','dadoDeBaja']) pax[name]=await pasajero(contract,name);
 await pagar(pax.sinImputar,'100');
 const documents=require('../lib/documents');
 documents.__test.setStorage({configured:()=>true,put:async()=>{},get:async()=>null,remove:async()=>{}});
 const pdf=await require('pdf-lib').PDFDocument.create();pdf.addPage();
 await documents.upload('pasajeros',pax.comprobante,{id:randomUUID(),nombre:'Comprobante ficticio.pdf',mime:'application/pdf',
  tipo:'comprobante_pago',contenidoBase64:Buffer.from(await pdf.save()).toString('base64')},'admin');
 await pool.query("insert into reglas_liberados(contrato_id,revision,cada_pasajeros,dias_control,porcentaje_grupal,exige_pago_total,exige_puntualidad,exige_sin_atrasos_previos,referencia,actor) values($1,1,10,30,0,false,false,false,'Regla ficticia','admin')",[contract.id]);
 await pool.query("insert into confirmaciones_liberados(contrato_id,revision,cantidad,control,actor) values($1,1,1,'{}','admin')",[contract.id]);
 await pool.query("insert into asignaciones_liberados(contrato_id,total_confirmado,cupo,pasajero_id,referencia,actor) values($1,1,1,$2,'Cupo ficticio','admin')",[contract.id,pax.liberado]);
 await pool.query("insert into solicitudes_baja(id,pasajero_id,canal,motivo,registrada_por) values($1,$2,'presencial','Pedido ficticio','admin')",[randomUUID(),pax.baja]);
 await pool.query("insert into solicitudes_refinanciacion(id,pasajero_id,motivo,registrada_por) values($1,$2,'Pedido ficticio','admin')",[randomUUID(),pax.refinanciacion]);
 const departure=(await one("insert into contingentes(viaje_id,nombre,fecha_salida) values($1,'Salida ficticia','2027-01-18') returning id",[trip])).id;
 await pool.query('insert into contingente_grupos(contingente_id,grupo_id,viaje_id) values($1,$2,$3)',[departure,contract.group,trip]);
 await pool.query('update pasajeros set contingente_id=$1 where id=$2',[departure,pax.salida]);
 const {rows}=await lista(contract,hoy);
 const result=Object.fromEntries(Object.entries(pax).map(([name,id])=>{const row=rows.find(item=>item.id===id);return [name,row&&[row.situacion,row.motivos]];}));
 assert.deepEqual(result,{
  sinImputar:['revisar',['pago_sin_imputar']],comprobante:['revisar',['comprobante_sin_revisar']],liberado:['afuera',['liberado']],
  baja:['afuera',['tramite_en_curso']],refinanciacion:['afuera',['tramite_en_curso']],salida:['afuera',['viaje_salido']],
  dadoDeBaja:['corresponde',[]]
 });
 assert.equal(rows.find(row=>row.id===pax.sinImputar).sin_imputar_centavos,'10000');
 assert.equal(rows.find(row=>row.id===pax.salida).salida,'2027-01-18');
 // Un comprobante ya revisado deja de frenarla.
 await pool.query("update documentos set estado='rechazado',observaciones='Ilegible' where pasajero_id=$1",[pax.comprobante]);
 assert.equal((await fila(contract,hoy,pax.comprobante)).situacion,'corresponde');
});

test('usa la cuenta vigente: una refinanciación aplicada cambia las fechas',async()=>{
 const contract=await contrato('PREV-VIGENTE'),pax=await pasajero(contract,'Refinanciado');
 assert.equal((await fila(contract,'2027-01-16',pax)).situacion,'corresponde');
 // Reincorporado: la cuenta nueva tiene una sola cuota, más adelante.
 const old=await one('select id,plan_id,plan_version,condiciones from cuentas_pasajeros where pasajero_id=$1',[pax]);
 const id=randomUUID(),cronograma=JSON.stringify([{numero:1,concepto:'Reincorporación 1/1',vencimiento:'2027-02-10',monto_centavos:'30000'}]);
 await pool.query(`insert into reincorporaciones(id,pasajero_id,cuenta_anterior_id,motivo,monto_origen,monto_vigente_centavos,pagado_centavos,saldo_centavos,cronograma,actor)
  values($1,$2,$3,'Prueba ficticia','manual',30000,0,30000,$4::jsonb,'admin')`,[id,pax,old.id,cronograma]);
 const account=(await one(`insert into cuentas_pasajeros(pasajero_id,plan_id,contrato_id,plan_version,moneda,total_centavos,cronograma,condiciones,actor_username,revision_cuenta,reincorporacion_id)
  values($1,$2,$3,$4,'ARS',30000,$5::jsonb,$6,'admin',2,$7) returning id`,[pax,old.plan_id,contract.id,old.plan_version,cronograma,old.condiciones,id])).id;
 await pool.query("insert into cuotas_pasajeros(cuenta_id,numero,concepto,vencimiento,monto_centavos) values($1,1,'Reincorporación 1/1','2027-02-10',30000)",[account]);
 assert.equal(await fila(contract,'2027-01-16',pax),undefined);
 assert.equal((await fila(contract,'2027-02-16',pax)).baja_desde,'2027-03-22');
});

test('la consulta no cambia nada y respeta los permisos de la mora',async()=>{
 const foto=()=>one(`select (select count(*)::int from solicitudes_baja) as solicitudes,(select count(*)::int from bajas_ejecutadas) as bajas,
  (select count(*)::int from eventos_administrativos) as eventos,(select count(*)::int from historial_estados_mora) as historial,
  (select count(*)::int from pasajeros where estado='activo') as activos`);
 const login=async(username,password)=>(await fetch(base+'/api/admin/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({username,password})})).headers.get('set-cookie').split(';')[0];
 const cookies={admin:await login('admin',process.env.EAA_ADMIN_PASSWORD),atencion:await login('agente1',process.env.EAA_AGENTE1_PASSWORD),administracion:await login('agente3',process.env.EAA_AGENTE3_PASSWORD)};
 const before=await foto(),path='/api/admin/atencion/mora/bajas-previstas';
 for(const [name,Cookie] of Object.entries(cookies)) {
  const [mora,previstas]=await Promise.all(['/api/admin/atencion/mora',path].map(url=>fetch(base+url,{headers:{Cookie}})));
  assert.deepEqual([mora.status,previstas.status],[200,200],name);
  const body=await previstas.json();
  assert.equal(body.hoy,delinquency.todayInCordoba());
  assert.ok(Array.isArray(body.rows));
 }
 assert.equal((await fetch(base+path)).status,401);
 assert.ok([403,404,405].includes((await fetch(base+path,{method:'POST',headers:{Origin:base,Cookie:cookies.admin,'Content-Type':'application/json'},body:'{}'})).status));
 assert.deepEqual(await foto(),before);
});

test('ordena por fecha de baja, busca y pagina sin perder filas',async()=>{
 const contract=await contrato('PREV-PAGINA');
 for(let i=0;i<42;i++) await pasajero(contract,'Página '+String(i).padStart(2,'0'));
 const primero=await pasajero(contract,'Zeta');
 const pedir=extra=>attention.plannedWithdrawals(new URLSearchParams({contrato:contract.id,...extra}),{today:'2026-12-22'});
 const a=await pedir({}),b=await pedir({offset:'40'});
 assert.deepEqual([a.rows.length,a.next,b.rows.length,b.next],[40,40,3,null]);
 assert.equal(new Set([...a.rows,...b.rows].map(row=>row.id)).size,43);
 assert.equal(a.resumen.corresponde,43);
 assert.equal(b.rows.at(-1).id,primero);
 assert.deepEqual((await pedir({q:'zeta'})).rows.map(row=>row.id),[primero]);
 await assert.rejects(pedir({contrato:'x'}),error=>error.statusCode===400);
});
