const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:'Prueba-atencion-local-42',EAA_AGENTE1_PASSWORD:'Prueba-atencion-agente-42',EAA_AGENTE2_PASSWORD:'Prueba-agencia-local-42',EAA_ATENCION_USERS:'agente4',EAA_AGENTE4_PASSWORD:'Prueba-atencion-consulta-42',EAA_VENTAS_USERS:'agente3',EAA_AGENTE3_PASSWORD:'Prueba-ventas-local-42'});
const db=require('../lib/db'),{crearPoolLocal}=require('./helpers/pglite-pool'),{createAppServer}=require('../server'),fixture=require('./helpers/ficha-ficticia');
const accounts=require('../lib/student-accounts');
const {adulterar}=require('./helpers/adulterar');
// «cookie» es de Administración, que hace el trámite; «reader», de Atención, que solo consulta.
let pool,server,base,cookie,reader,agency,admin,seller,school,group,trip,contract,plan,fichaId,detail,pax,configured;
async function request(path,body,session=cookie,origin=base){return fetch(base+path,{method:body?'POST':'GET',headers:{Origin:origin,...(session?{Cookie:session}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});}
async function get(path,session){const r=await request('/api/admin/atencion'+path,undefined,session);assert.equal(r.status,200,await r.clone().text());return r.json();}
async function review(body){return request('/api/admin/atencion/fichas/'+fichaId+'/revision',body);}
const approval=()=>({estado:'aprobada',version:detail.version,familiaConfirmo:true,planCondicionesVersion:configured.version,planVersion:configured.planVersion});
test.before(async()=>{
 pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
  ?await require('./helpers/postgres-local').crearPostgresLocal():await crearPoolLocal();
 db.__test.setPool(pool);server=createAppServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 await pool.query("update admin_usuarios set perfil_asignado=case username when 'agente1' then 'administracion' else 'caja' end where username in ('agente1','agente2')");
 for(const [user,key] of [['agente4','EAA_AGENTE4_PASSWORD'],['admin','EAA_ADMIN_PASSWORD'],['agente1','EAA_AGENTE1_PASSWORD'],['agente2','EAA_AGENTE2_PASSWORD'],['agente3','EAA_AGENTE3_PASSWORD']]){const r=await request('/api/admin/login',{username:user,password:process.env[key]},null);assert.equal(r.status,200);const c=r.headers.get('set-cookie').split(';')[0];if(user==='admin')admin=c;else if(user==='agente4')reader=c;else if(user==='agente1')cookie=c;else if(user==='agente2')agency=c;else seller=c;}
 school=(await pool.query("insert into colegios(nombre) values('Colegio ficticio Atención') returning id")).rows[0].id;
 trip=(await pool.query("insert into viajes(categoria,nivel,destino,titulo,estado) values('estudiantil','Secundaria','Bariloche 2027','Bariloche 2027','activo') returning id")).rows[0].id;
 group=(await pool.query("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5°','A') returning id",[trip,school])).rows[0].id;
 contract=(await pool.query("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,'66727','activo') returning id",[trip,group])).rows[0].id;
 await pool.query("insert into numeracion_estudiantil(clave,siguiente) values('cliente',43187),($1,1)",['contrato:'+contract]);
 plan=(await pool.query("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'24 cuotas ficticias',24) returning id",[contract])).rows[0].id;
 const row=(await accounts.plans()).find(p=>p.id===plan);
 configured=await accounts.configure(plan,{version:0,planVersion:row.planVersion,moneda:'ARS',total:'2400',cuotas:Array.from({length:24},(_,i)=>({concepto:'Cuota ficticia '+(i+1),vencimiento:`${2027+Math.floor(i/12)}-${String(i%12+1).padStart(2,'0')}-10`,monto:'100'}))},'admin');
 const code=(await pool.query('select inscripcion_codigo from contratos where id=$1',[contract])).rows[0].inscripcion_codigo;
 const response=await request('/api/public/fichas',{...fixture({colegioId:school,planPagoId:plan}),inscripcionCodigo:code});assert.equal(response.status,201,await response.clone().text());
 fichaId=(await pool.query('select id from fichas_adhesion')).rows[0].id;
});
test.after(async()=>{if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});
test('solo Atención y admin pueden entrar; se bloquean cobros y rutas antiguas de escritura y lectura masiva',async()=>{
 assert.equal((await request('/api/admin/atencion/inicio',null,null)).status,401);
 assert.equal((await request('/api/admin/atencion/inicio',null,agency)).status,403);
 assert.equal((await request('/api/admin/atencion/inicio',null,admin)).status,200);
 assert.equal((await request('/api/public/paquetes')).status,200);
 assert.equal((await(await request('/api/admin/me',undefined,reader)).json()).role,'atencion');
 for(const path of ['/api/admin/pagos','/api/admin/finanzas/planes','/api/admin/academico','/api/google-sheets?sheet=PASAJEROS','/api/google-sheets?sheet=CONFIG','/api/admin/portal/invitaciones','/api/admin/documentos/cargar','/api/admin/fichas/'+fichaId+'/reenviar-correo']){
  assert.equal((await request(path,undefined,reader)).status,403,path);assert.equal((await request(path,{},reader)).status,403,path);
 }
 assert.equal((await request('/api/admin/atencion/fichas/'+fichaId+'/revision',{estado:'revisada'},cookie,'https://ajeno.invalid')).status,403);
});
test('búsqueda paginada, filtros y detalle sin rutas privadas de firma',async()=>{
 const home=await get('/inicio');assert.equal(home.pendientes,1);assert.equal((await get('/fichas?q=González')).rows.length,1);assert.equal((await get('/fichas?estado=observada')).rows.length,0);
 for(const query of ['offset=-1','offset=abc','estado=incorrecto'])assert.equal((await request('/api/admin/atencion/fichas?'+query)).status,400);
 detail=await get('/fichas/'+fichaId);assert.equal(detail.firmada,true);assert.equal(detail.plan.cuotas,24);assert.equal(Object.hasOwn(detail.ficha,'firma_storage_path'),false);assert.equal((await get('/contratos')).rows.length,1);
});
test('seguimiento presencial inmutable, idempotente, atribuido y auditado; no permite sobrescribir notas',async()=>{
 const path='/api/admin/atencion/fichas/'+fichaId+'/notas',input={id:randomUUID(),texto:'PRUEBA: se revisaron los datos en persona.'};
 assert.equal((await request(path,input)).status,201);assert.equal((await request(path,input)).status,200);assert.equal((await request(path,{...input,texto:'Otra conversación'})).status,409);
 assert.equal((await request(path,{id:randomUUID(),texto:' '})).status,400);const notes=await get('/fichas/'+fichaId+'/notas');assert.equal(notes.rows.length,1);assert.equal(notes.rows[0].actor_username,'agente1');assert.equal(notes.rows[0].canal,'presencial');
 await assert.rejects(pool.query('update atencion_seguimientos set texto=$2 where id=$1',[input.id,'Reescrito']),/historial/);await assert.rejects(pool.query('delete from atencion_seguimientos where id=$1',[input.id]),/historial/);
 assert.equal((await pool.query("select count(*)::int as n from eventos_administrativos where entidad='seguimiento_atencion'")).rows[0].n,1);
});
test('observación exige explicación, conserva datos firmados y evita pisadas entre dos empleados',async()=>{
 assert.equal((await review({estado:'observada',version:detail.version})).status,400);
 const responses=await Promise.all([review({estado:'observada',version:detail.version,nota:'PRUEBA: conversar con la familia.'}),review({estado:'revisada',version:detail.version})]);assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
 const next=await get('/fichas/'+fichaId);assert.equal(next.ficha.pasajero_nombre,detail.ficha.pasajero_nombre);assert.equal(next.firmada,true);detail=next;
});
test('aprobación revalida condiciones y pertenencia: un error revierte pasajero, tutor y cuenta juntos',async()=>{
 assert.equal((await review({...approval(),familiaConfirmo:false})).status,400);
 assert.equal((await review({...approval(),planCondicionesVersion:999})).status,409);
 for(const table of ['pasajeros','responsables','cuentas_pasajeros','cuotas_pasajeros'])assert.equal((await pool.query('select count(*)::int as n from '+table)).rows[0].n,0,table);
 await pool.query("update grupos set estado='cerrado' where id=$1",[group]);assert.equal((await review(approval())).status,400);await pool.query("update grupos set estado='activo' where id=$1",[group]);
 assert.equal((await get('/fichas/'+fichaId)).version,detail.version);
 const {rows:[existing]}=await pool.query(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id)
   select i.persona_id,$2,$3,$4 from fichas_adhesion f join inscripciones i on i.id=f.inscripcion_id
   where f.id=$1 returning id`,[fichaId,trip,group,contract]);
 try {
  assert.deepEqual((await get('/fichas?estado=aprobacion_parcial')).rows,[]);
  const collision=await review(approval());
  assert.equal(collision.status,409);
  assert.match((await collision.json()).error,/posible duplicación/);
  await pool.query('update pasajeros set observaciones=$2 where id=$1',
    [existing.id,`Creado desde ficha de adhesión ${fichaId}.`]);
  assert.deepEqual((await get('/fichas?estado=aprobacion_parcial')).rows.map(row=>row.id),[fichaId]);
  const partialDetail=await get('/fichas/'+fichaId);
  assert.equal(partialDetail.ficha.pasajero_aprobacion_parcial,existing.id);
  const partial=await review({...approval(),version:partialDetail.version});
  assert.equal(partial.status,409);
  assert.match((await partial.json()).error,/pasajero guardado por una aprobación anterior/);
  assert.equal((await get('/fichas/'+fichaId)).version,partialDetail.version);
 } finally {
  await pool.query('delete from pasajeros where id=$1',[existing.id]);
 }
});
test('aprobar crea una sola vez el pasajero y su cuenta de 24 cuotas; no registra cobros ni correos',async()=>{
 assert.equal((await db.listFichasAdmin(fichaId))[0].plan_configurado,true);
 const oldApproval=await db.updateFichasAdmin([{id:fichaId,estado_revision:'aprobada'}],'admin');
 assert.equal(oldApproval.updated,0);
 assert.match(oldApproval.failed[0].error,/Aprobá esta ficha desde Atención/);
 const responses=await Promise.all([review(approval()),review(approval())]);assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);pax=(await pool.query('select id from pasajeros')).rows[0].id;
 assert.equal((await pool.query('select count(*)::int as n from cuotas_pasajeros')).rows[0].n,24);assert.equal((await pool.query('select count(*)::int as n from pagos_manuales')).rows[0].n,0);
 const data=await get('/pasajeros/'+pax);assert.equal(data.cuenta.saldo_centavos,'240000');assert.equal(data.pasajero.contrato_individual,'66727-01');assert.equal(data.pasajero.numero_cliente,'43187');assert.equal(data.tutores.length,1);assert.equal(data.tutores[0].numero_documento,'12345678');assert.equal((await get('/pasajeros?q=45111222')).rows.length,1);
 assert.deepEqual((await get('/pasajeros/'+pax+'/notas')).fichas,[fichaId]);
 const booklet='/api/admin/atencion/pasajeros/'+pax+'/chequera.pdf';
 const pdf=await request(booklet);
 assert.equal(pdf.status,200);
 assert.equal(pdf.headers.get('cache-control'),'no-store');
 assert.equal((await require('pdf-lib').PDFDocument.load(await pdf.arrayBuffer())).getPageCount(),8);
 assert.equal((await request(booklet,null,null)).status,401);
 assert.equal((await request(booklet,null,agency)).status,403);
 assert.equal((await review({...approval(),version:(await get('/fichas/'+fichaId)).version,estado:'observada',nota:'No cambiar'})).status,409);
 const legacy=await db.updateFichasAdmin([{id:fichaId,estado_revision:'pendiente'}],'admin');
 assert.equal(legacy.updated,0);
 assert.match(legacy.failed[0].error,/La ficha ya está aprobada/);
 assert.equal((await get('/fichas/'+fichaId)).ficha.estado_revision,'aprobada');
 assert.equal((await get('/pasajeros/'+pax)).cuenta.cuenta.id,data.cuenta.cuenta.id);
 const edit=await db.updateFichasAdmin([{
   id:fichaId,estado_revision:'aprobada',colegio_id:randomUUID(),plan_pago_id:randomUUID(),
   pasajero_dni:'11111111',observaciones:'Revisión documental ficticia'
 }],'admin');
 assert.equal(edit.updated,1,JSON.stringify(edit.failed));
 const saved=(await get('/fichas/'+fichaId)).ficha;
 assert.deepEqual([saved.pasajero_id,saved.colegio_id,saved.plan_pago_id],[pax,school,plan]);
 assert.equal(saved.observaciones,'Revisión documental ficticia');
 const {rows:[wrong]}=await pool.query(`with other as (
  insert into personas(nombre,apellido,numero_documento) values('Persona','Ajena ficticia','18900112') returning id)
  insert into pasajeros(persona_id,viaje_id) select id,$1 from other returning id`,[trip]);
 try {
  await pool.query('update inscripciones set pasajero_id=$1 where pasajero_id=$2',[wrong.id,pax]);
  assert.deepEqual((await get('/fichas?estado=vinculo_inconsistente')).rows.map(row=>row.id),[fichaId]);
  assert.equal((await get('/inicio')).vinculos_inconsistentes,1);
  assert.equal((await get('/fichas/'+fichaId)).ficha.vinculo_inconsistente,true);
  assert.deepEqual((await get('/pasajeros/'+wrong.id)).fichas,[]);
  assert.deepEqual((await get('/pasajeros/'+wrong.id+'/notas')).fichas,[]);
 } finally {
  await pool.query('update inscripciones set pasajero_id=$1 where pasajero_id=$2',[pax,wrong.id]);
  await pool.query('delete from pasajeros where id=$1',[wrong.id]);
 }
 assert.deepEqual((await get('/fichas?estado=vinculo_inconsistente')).rows,[]);

});
test('RLS e índices de seguimiento activos; Atención no puede modificar cuenta ni cambiar plan o dar de baja',async()=>{
 assert.equal((await pool.query("select relrowsecurity from pg_class where relname='atencion_seguimientos'")).rows[0].relrowsecurity,true);
 assert.equal((await request('/api/admin/finanzas/pasajeros/'+pax+'/confirmar',{},reader)).status,403);
 assert.equal((await request('/api/google-sheets',{sheet:'PASAJEROS',rows:[{id:pax,estado:'Baja'}]},reader)).status,403);
});
test('consulta refleja cobros reales del libro y distingue cuotas sin imputar, sin permitir registrarlos desde Atención',async()=>{
 const r=await request('/api/admin/pagos',{id:randomUUID(),pasajeroId:pax,fecha:require('../lib/student-delinquency').todayInCordoba(),monto:'50',medio:'transferencia',concepto:'PRUEBA LOCAL de consulta',referencia:''},admin);assert.equal(r.status,201,await r.clone().text());
 const data=await get('/pasajeros/'+pax);assert.equal(data.pagos.length,1);assert.equal(data.cuenta.pagado_centavos,'5000');assert.equal(data.cuenta.saldo_centavos,'235000');assert.equal(data.cuenta.sin_imputar_centavos,'5000');assert.equal(data.cuenta.cuotas[0].pendiente_centavos,'10000');
 const pending='/pasajeros?pendiente=imputacion&contrato=';
 const matches=await get(pending+contract);
 assert.deepEqual(matches.rows.map(row=>row.id),[pax]);
 assert.equal(matches.contrato,'66727');
 const empty=await get(pending+contract+'&q=sin-coincidencia');
 assert.deepEqual(empty.rows,[]);
 assert.equal(empty.contrato,'66727');
 assert.deepEqual((await get(pending+randomUUID())).rows,[]);
 assert.equal((await request('/api/admin/atencion'+pending+'incorrecto')).status,400);
 const statement=await get('/contratos/'+contract+'/cuenta',reader);
 const directory=await get('/contratos/listado?q=66727',reader);
 assert.equal(statement.pagado,'5000');
 assert.equal(statement.pendiente,'235000');
 for(const field of ['cuentas','total','pagado','pendiente','favor']) {
  assert.equal(directory.rows[0][field],statement[field]);
 }
 const receipt='/api/admin/atencion/pasajeros/'+pax+'/pagos/'+data.pagos[0].id+'/comprobante.pdf';
 const pdf=await request(receipt);
 assert.equal(pdf.status,200);
 assert.equal(pdf.headers.get('content-type'),'application/pdf');
 assert.equal(pdf.headers.get('cache-control'),'private, no-store');
 assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0,5).toString(),'%PDF-');
 assert.equal((await request(receipt,null,null)).status,401);
 assert.equal((await request(receipt,null,agency)).status,403);
 assert.equal((await request(receipt.replace(pax,randomUUID()))).status,404);
 assert.equal((await request(receipt.replace(data.pagos[0].id,randomUUID()))).status,404);
 assert.equal((await request('/api/admin/pagos/'+data.pagos[0].id+'/comprobante.pdf',undefined,reader)).status,403);

});
test('el seguimiento se pagina sin truncar el historial y valida el destino de cada nota',async()=>{
 await pool.query("insert into atencion_seguimientos(id,pasajero_id,texto,actor_username) select gen_random_uuid(),$1,'PRUEBA LOCAL '||n,'agente1' from generate_series(1,42) n",[pax]);
 const first=await get('/pasajeros/'+pax+'/notas');assert.equal(first.rows.length,40);assert.equal(first.next,40);
 const second=await get('/pasajeros/'+pax+'/notas?offset=40');assert.equal(second.rows.length,2);assert.equal(second.next,null);assert.equal(new Set([...first.rows,...second.rows].map(n=>n.id)).size,42);
 assert.equal((await request('/api/admin/atencion/pasajeros/'+randomUUID()+'/notas',{id:randomUUID(),texto:'No guardar sin pasajero'})).status,404);
 assert.equal((await request('/api/admin/atencion/fichas/'+fichaId+'/notas',{id:randomUUID(),texto:'x'.repeat(4001)})).status,400);
});

test('Administración registra solicitudes de baja y documenta la decisión sin dar de baja ni liquidar',async()=>{
 const path='/api/admin/atencion/pasajeros/'+pax+'/bajas';
 const before=await get('/pasajeros/'+pax);
 const data={id:randomUUID(),canal:'presencial',motivo:'Pedido ficticio de la familia'};
 assert.equal((await request(path,data,cookie,'https://ajeno.invalid')).status,403);
 assert.equal((await request(path,data,agency)).status,403);
 const results=await Promise.all([request(path,data),request(path,data)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,201]);
 assert.equal((await request(path,{...data,id:randomUUID()})).status,409);
 const firstQueue=await get('/bajas?q=66727');
 assert.equal(firstQueue.rows.length,1);
 assert.equal(firstQueue.rows[0].id,data.id);
 const decisionPath=path+'/'+data.id+'/decision';
 const decision={estado:'rechazada',nombreAutoriza:'Dueño ficticio',decision:'Decisión de prueba',decisionConfirmada:true};
 assert.equal((await request(decisionPath,decision,reader)).status,403);
 assert.equal((await request(decisionPath,{...decision,decisionConfirmada:false},admin)).status,400);
 assert.equal((await request(decisionPath,decision,admin)).status,200);
 assert.equal((await request(decisionPath,decision,admin)).status,200);
 assert.equal((await request(decisionPath,{...decision,estado:'autorizada'},admin)).status,409);

 const written={...data,id:randomUUID(),canal:'escrito'};
 assert.equal((await request(path,written)).status,201);
 const authorization=await request(path+'/'+written.id+'/decision',{...decision,estado:'autorizada'},admin);
 assert.equal(authorization.status,200);
 const {solicitud}=await authorization.json();
 assert.equal(solicitud.nombre_autoriza,decision.nombreAutoriza);
 assert.equal(solicitud.decidida_por,'admin');
 assert.ok(solicitud.decidida_en);
 assert.equal(solicitud.cuenta_al_decidir.pagado_centavos,'5000');
 assert.equal(solicitud.cuenta_al_decidir.saldo_centavos,'235000');
 assert.equal((await get('/bajas?estado=autorizada')).rows[0].id,written.id);
 assert.equal((await get('/pasajeros/'+pax+'/bajas')).solicitudes.length,2);
 assert.equal((await get('/pasajeros/'+pax)).pasajero.estado,'activo');
 assert.equal((await get('/pasajeros/'+pax)).cuenta.saldo_centavos,before.cuenta.saldo_centavos);
 const events=(await pool.query("select count(*)::int as n from eventos_administrativos where entidad='solicitud_baja'")).rows[0].n;
 assert.equal(events,4);
 await assert.rejects(pool.query('update solicitudes_baja set decision=$2 where id=$1',[written.id,'Reescritura indebida']),/historial/);
});

test('liquidación de baja conserva importes y revisiones, rechaza saldos desactualizados y no ejecuta la baja',async()=>{
 const path='/api/admin/atencion/pasajeros/'+pax+'/bajas';
 const rows=(await get('/pasajeros/'+pax+'/bajas')).solicitudes;
 const accepted=rows.find(row=>row.estado==='autorizada');
 const rejected=rows.find(row=>row.estado==='rechazada');
 const before=(await get('/pasajeros/'+pax)).cuenta;
 const payload={id:randomUUID(),revision:0,pagadoCentavos:before.pagado_centavos,saldoCentavos:before.saldo_centavos,
  clausula:'Cláusula ficticia autorizada para la revisión.',valorViaje:'2500.00',retencion:'20',devolucion:'30'};
 const destination=path+'/'+accepted.id+'/liquidacion';
 assert.equal((await request(destination,payload,reader)).status,403);
 assert.equal((await request(path+'/'+rejected.id+'/liquidacion',payload,admin)).status,409);
 assert.equal((await request(destination,{...payload,retencion:'21'},admin)).status,400);
 assert.equal((await request(destination,{...payload,pagadoCentavos:'49'},admin)).status,409);
 const saved=await request(destination,payload,admin);
 assert.equal(saved.status,201,await saved.clone().text());
 assert.equal((await request(destination,payload,admin)).status,200);
 const concurrency=await Promise.all([0,1].map(()=>request(destination,{...payload,id:randomUUID(),revision:1,retencion:'0',devolucion:'50'},admin)));
 assert.deepEqual(concurrency.map(r=>r.status).sort(),[201,409]);
 const history=(await get('/pasajeros/'+pax+'/bajas')).solicitudes.find(row=>row.id===accepted.id).liquidaciones;
 assert.deepEqual(history.map(row=>[row.revision,row.retencion_centavos,row.devolucion_centavos]),[[2,'0','5000'],[1,'2000','3000']]);
 await assert.rejects(pool.query('update liquidaciones_baja set devolucion_centavos=1 where id=$1',[history[0].id]),/revisión/);
 const after=await get('/pasajeros/'+pax);
 assert.equal(after.pasajero.estado,'activo');
 assert.equal(after.cuenta.saldo_centavos,before.saldo_centavos);
 assert.equal(after.cuenta.pagado_centavos,before.pagado_centavos);
});

test('Administración registra solicitudes de refinanciación y las autoriza al precio vigente; Atención no',async()=>{
 const path='/api/admin/atencion/pasajeros/'+pax+'/refinanciaciones';
 const input={id:randomUUID(),motivo:'La familia solicita revisar el plan'};
 const before=(await get('/pasajeros/'+pax)).cuenta;
 assert.equal((await request(path,input)).status,201);
 assert.equal((await request(path,input)).status,200);
 assert.equal((await request(path,{...input,id:randomUUID()})).status,409);
 const queue=await get('/refinanciaciones?q=66727');
 assert.ok(queue.rows.some(row=>row.id===input.id));
 const agent=await get('/pasajeros/'+pax+'/refinanciaciones',reader);
 assert.equal(agent.oferta,undefined);
 const {oferta}=await (await request(path,null,admin)).json();
 const [plan]=oferta.planes;
 const decision={estado:'autorizada',confirmada:true,autoridad:'Dueño ficticio',decision:'Se aprueba evaluar el precio actual',
  planId:plan.id,huella:plan.huella,pagadoCentavos:oferta.pagado_centavos,saldoCentavos:oferta.saldo_centavos};
 const destination=path+'/'+input.id+'/decision';
 assert.equal((await request(destination,decision,reader)).status,403);
 assert.equal((await request(destination,{...decision,pagadoCentavos:'0'},admin)).status,409);
 const accepted=await request(destination,decision,admin);
 assert.equal(accepted.status,200,await accepted.clone().text());
 assert.equal((await request(destination,decision,admin)).status,200);
 const {solicitud}=await accepted.json();
 assert.equal(solicitud.propuesta.nuevo_saldo_centavos,'235000');
 assert.equal(solicitud.propuesta.plan.cronograma.length,24);
 const portfolio='/api/admin/finanzas/cartera?q=66727';
 assert.equal((await request(portfolio,null,cookie)).status,403);
 const {movimientos}=await (await request(portfolio,null,admin)).json();
 assert.equal(movimientos[0].autorizadas,1);
 const after=(await get('/pasajeros/'+pax)).cuenta;
 assert.equal(after.pagado_centavos,before.pagado_centavos);
 assert.equal(after.saldo_centavos,before.saldo_centavos);
 assert.deepEqual(after.cuotas,before.cuotas);
 await assert.rejects(pool.query("update solicitudes_refinanciacion set motivo='alterado' where id=$1",[input.id]),/historial/);
});

test('la baja exige la revisión vigente aprobada, cancela deuda futura y conserva el cobro y la devolución pendiente',async()=>{
 const path='/api/admin/atencion/pasajeros/'+pax+'/bajas';
 const {solicitudes}=await get('/pasajeros/'+pax+'/bajas');
 const authorized=solicitudes.find(row=>row.estado==='autorizada');
 const [current,older]=authorized.liquidaciones;
 const reviewPath=path+'/'+authorized.id+'/aprobar-liquidacion';
 const executionPath=path+'/'+authorized.id+'/ejecutar';
 const approvalData={liquidacionId:current.id,autoridad:'Dueño ficticio',autorizacionConfirmada:true};
 const executionData={liquidacionId:current.id,ejecucionConfirmada:true};
 await assert.rejects(pool.query("update pasajeros set estado='baja' where id=$1",[pax]),/liquidación aprobada/);
 assert.equal((await request(executionPath,executionData,admin)).status,409);
 assert.equal((await get('/pasajeros/'+pax)).pasajero.estado,'activo');
 assert.equal((await request(reviewPath,{...approvalData,liquidacionId:older.id},admin)).status,409);
 assert.equal((await request(reviewPath,approvalData,reader)).status,403);
 assert.equal((await request(reviewPath,{...approvalData,autorizacionConfirmada:false},admin)).status,400);
 assert.equal((await request(reviewPath,approvalData,admin)).status,200);
 assert.equal((await request(executionPath,{...executionData,ejecucionConfirmada:false},admin)).status,400);
 const old=(await get('/pasajeros/'+pax)).cuenta;
 const outcomes=await Promise.all([0,1].map(()=>request(executionPath,executionData,admin)));
 assert.deepEqual(outcomes.map(r=>r.status),[200,200]);
 const executed=(await outcomes[0].json()).ejecucion;
 assert.equal(String(executed.saldo_cancelado_centavos),old.saldo_centavos);
 assert.equal(String(executed.devolucion_pendiente_centavos),'5000');
 const after=await get('/pasajeros/'+pax);
 assert.equal(after.pasajero.estado,'baja');
 assert.equal(after.cuenta.saldo_centavos,'0');
 assert.equal(after.cuenta.pagado_centavos,old.pagado_centavos);
 assert.equal(after.cuenta.cuotas[0].estado,'cancelada');
 assert.equal(after.cuenta.cuotas[0].monto_centavos,'10000');
 assert.equal((await get('/contratos/'+contract+'/cuenta',reader)).cuentas,0);
 const directory=await get('/contratos/listado?q=66727',reader);
 assert.equal(directory.rows[0].cuentas,0);
 assert.equal(directory.rows[0].pagado,'0');
 assert.equal(directory.rows[0].pendiente,'0');
 assert.equal((await request('/api/admin/pagos',{id:randomUUID(),pasajeroId:pax,fecha:'2026-12-02',monto:'50',medio:'transferencia',concepto:'Intento ficticio'},admin)).status,409);
 await assert.rejects(pool.query("update pasajeros set estado='activo' where id=$1",[pax]),/historial/);
 assert.equal((await pool.query("select count(*)::int as n from eventos_administrativos where entidad_id=$1 and accion='ejecutar_baja'",[authorized.id])).rows[0].n,1);
 assert.equal((await pool.query('select count(*)::int as n from pagos_manuales where pasajero_id=$1',[pax])).rows[0].n,1);
});

test('Caja registra una devolución exacta una sola vez y la conserva en el arqueo',async()=>{
 const root='/api/admin/caja';
 const route=root+'/devoluciones';
 const sessionId=randomUUID();
 const read=async(path,session=agency)=>{
  const response=await request(path,null,session);
  assert.equal(response.status,200,await response.clone().text());
  return response.json();
 };
 assert.equal((await request(route,null,cookie)).status,403);
 const {devoluciones:[pending]}=await read(route);
 assert.equal(pending.monto_centavos,'5000');
 const portfolio='/api/admin/finanzas/cartera?q=66727';
 const report=async()=> (await read(portfolio,admin)).movimientos[0];
 assert.equal((await report()).pendiente,'5000');
 assert.equal((await request(root+'/abrir',{id:sessionId,inicial:{ARS:'40',USD:'20'}},agency)).status,200);
 const data={sesionId:sessionId,solicitudId:pending.solicitud_id,medio:'efectivo',monto:'50',referencia:'Comprobante ficticio 001',entregaConfirmada:true};
 assert.equal((await request(route,data,agency, 'https://ajeno.invalid')).status,403);
 assert.equal((await request(route,{...data,entregaConfirmada:false},agency)).status,400);
 assert.equal((await request(route,{...data,monto:'49'},agency)).status,409);
 assert.equal((await request(route,data,agency)).status,409);
 assert.equal((await request(root+'/cerrar',{sesionId:sessionId,contado:{ARS:'40',USD:'20'}},agency)).status,200);
 data.sesionId=randomUUID();
 // Un solo turno por día: el turno cerrado pasa a ayer para abrir el siguiente.
 await adulterar(pool,"update caja_sesiones set abierta_en=abierta_en-interval '1 day' where id=$1",[sessionId]);
 assert.equal((await request(root+'/abrir',{id:data.sesionId,inicial:{ARS:'200',USD:'20'}},agency)).status,200);
 const results=await Promise.all([0,1].map(()=>request(route,data,agency)));
 for(const result of results) assert.equal(result.status,200,await result.clone().text());
 assert.equal((await request(route,{...data,medio:'transferencia'},agency)).status,409);
 assert.deepEqual((await read(route)).devoluciones,[]);
 assert.equal((await report()).pendiente,'0');
 assert.equal((await report()).pagado,'5000');
 const {actual}=await read(root);
 assert.deepEqual(actual.esperado,{ARS:'15000',USD:'2000'});
 assert.equal(actual.devoluciones.length,1);
 const {cuenta}=await get('/pasajeros/'+pax);
 assert.equal(cuenta.pagado_centavos,'5000');
 assert.equal(cuenta.baja.devolucion_pendiente_centavos,'0');
 assert.equal(cuenta.baja.devolucion_registrada_centavos,'5000');
 const closed=await request(root+'/cerrar',{sesionId:data.sesionId,contado:{ARS:'150',USD:'20'}},agency);
 assert.equal(closed.status,200,await closed.clone().text());
 const {registro}=await closed.json();
 assert.deepEqual(registro.arqueo.diferencia,{ARS:'0',USD:'0'});
 assert.equal(registro.arqueo.devoluciones[0].solicitud_id,pending.solicitud_id);
 assert.equal((await request(route,data,agency)).status,200);
 await assert.rejects(pool.query('delete from caja_devoluciones where solicitud_id=$1',[pending.solicitud_id]),/revisión/);
});

test('Comercial limita la cartera a su vendedor y conserva el recorrido hasta un contrato grupal',async()=>{
 const root='/api/admin/comercial';
 const id=randomUUID(),otherId=randomUUID();
 const create={id,colegioId:school,titulo:'Promoción ficticia',detalle:'Primer contacto presencial',vendedor:'agente3'};
 assert.equal((await request(root,null,null)).status,401);
 assert.equal((await request(root,null,agency)).status,403);
 assert.equal((await request('/api/admin/caja',null,seller)).status,403);
 assert.equal((await request(root,create,admin,'https://ajeno.invalid')).status,403);
 assert.equal((await request(root,create,admin)).status,201);
 assert.equal((await request(root,create,admin)).status,200);
 assert.equal((await request(root,{...create,id:otherId,vendedor:'admin'},admin)).status,201);
 const list=await (await request(root+'?q=ficticia',null,seller)).json();
 assert.deepEqual(list.rows.map(row=>row.id),[id]);
 assert.equal((await request(root+'/'+otherId,null,seller)).status,404);
 const path=root+'/'+id;
 const catalog=await (await request(root+'/colegios?q=ficticio',null,seller)).json();
 assert.ok(catalog.colegios.some(row=>row.id===school));
 const detail=await (await request(path,null,seller)).json();
 assert.ok(detail.oportunidad.contratos_disponibles.some(row=>row.id===contract));
 const meeting={id:randomUUID(),version:1,tipo:'reunion',detalle:'Reunión con responsables del colegio'};
 assert.equal((await request(path,{...meeting,tipo:'asignacion',vendedor:'admin'},seller)).status,403);
 assert.equal((await request(path,meeting,seller)).status,201);
 assert.equal((await request(path,{...meeting,id:randomUUID()},seller)).status,409);
 const proposal={id:randomUUID(),version:2,tipo:'propuesta',detalle:'Propuesta presentada al colegio'};
 assert.equal((await request(path,proposal,seller)).status,201);
 const won={id:randomUUID(),version:3,tipo:'ganada',detalle:'Colegio confirmó el contrato grupal',contratoId:contract};
 assert.equal((await request(path,{...won,contratoId:randomUUID()},seller)).status,409);
 const accepted=await request(path,won,seller);
 assert.equal(accepted.status,201,await accepted.clone().text());
 assert.equal((await request(path,won,seller)).status,200);
 assert.equal((await request(path,meeting,seller)).status,200);
 assert.equal((await request(path,{...proposal,id:randomUUID(),version:4},seller)).status,409);
 const response=await request(path,null,seller);
 const {oportunidad}=await response.json();
 assert.equal(oportunidad.codigo_contrato,'66727');
 assert.equal(oportunidad.estado,'ganada');
 assert.deepEqual(oportunidad.actividades.map(row=>row.tipo),['ganada','propuesta','reunion','contacto']);
 await assert.rejects(pool.query('delete from actividades_comerciales where id=$1',[proposal.id]),/historial comercial/);
});


test('la agenda conserva los cambios de una reunión y respeta la cartera del vendedor',async()=>{
 const root='/api/admin/comercial',id=randomUUID();
 assert.equal((await request(root,{id,colegioId:school,titulo:'Agenda ficticia',detalle:'Primer contacto de prueba'},seller)).status,201);
 const route=root+'/'+id+'/reuniones';
 const future=days=>new Date(Date.now()+days*86400000).toISOString().slice(0,10)+'T09:00';
 const scheduled={id:randomUUID(),fechaHora:future(5),lugar:'Aula del colegio',detalle:'Reunión informativa con familias'};
 assert.equal((await request(route,{...scheduled,fechaHora:'2027-02-30T09:00'},seller)).status,400);
 assert.equal((await request(route,{...scheduled,fechaHora:future(-2)},seller)).status,400);
 assert.equal((await request(route,scheduled,agency)).status,403);
 const made=await request(route,scheduled,seller);
 assert.equal(made.status,201,await made.clone().text());
 assert.equal((await request(route,scheduled,seller)).status,200);
 const agenda=async()=> (await (await request(root+'/reuniones',null,seller)).json()).reuniones;
 const [row]=await agenda();
 assert.equal(row.fecha_hora,scheduled.fechaHora.replace('09:00','12:00')+':00.000Z');
 const update=route+'/'+row.id;
 const change={id:randomUUID(),accion:'reprogramar',version:1,fechaHora:future(6),lugar:'Biblioteca',detalle:'El colegio pidió mover el encuentro'};
 const moved=await request(update,change,seller);
 assert.equal(moved.status,201,await moved.clone().text());
 assert.equal((await request(update,{...change,id:randomUUID()},seller)).status,409);
 assert.equal((await agenda())[0].lugar,'Biblioteca');
 const finish={id:randomUUID(),accion:'realizar',version:2,detalle:'Se realizó la reunión con las familias'};
 assert.equal((await request(update,finish,seller)).status,201);
 assert.equal((await request(update,finish,seller)).status,200);
 assert.deepEqual(await agenda(),[]);
 const detail=await (await request(root+'/'+id,null,seller)).json();
 assert.equal(detail.reuniones[0].estado,'realizada');
 assert.equal(detail.oportunidad.estado,'reunion');
 assert.deepEqual(detail.oportunidad.actividades.slice(0,3).map(a=>a.datos.accion),['realizar','reprogramar','programar']);
});

test('las propuestas preservan sus versiones y el cierre exige la autorización vigente',async()=>{
 const root='/api/admin/comercial',id=randomUUID(),path=root+'/'+id;
 assert.equal((await request(root,{id,colegioId:school,titulo:'Propuesta ficticia',detalle:'Contacto de prueba'},seller)).status,201);
 const draft={id:randomUUID(),revision:0,titulo:'Primera propuesta',alcance:'Viaje y alojamiento',condiciones:'Condiciones iniciales ficticias',vigenteHasta:'2099-01-01'};
 const one=await request(path+'/propuestas',draft,seller);
 assert.equal(one.status,201,await one.clone().text());
 assert.equal((await request(path+'/propuestas',draft,seller)).status,200);
 const revision={...draft,id:randomUUID(),revision:1,condiciones:'Segunda versión ficticia'};
 const concurrent=await Promise.all([revision,{...revision,id:randomUUID()}].map(body=>request(path+'/propuestas',body,seller)));
 assert.deepEqual(concurrent.map(r=>r.status).sort(),[201,409]);
 const contract2=(await pool.query("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,'66728','activo') returning id",[trip,group])).rows[0].id;
 const won={id:randomUUID(),version:3,tipo:'ganada',detalle:'Contrato acordado con el colegio',contratoId:contract2};
 assert.equal((await request(path,won,seller)).status,409);
 assert.equal((await request(path+'/propuestas/'+draft.id+'/autorizar',{confirmada:true},admin)).status,409);
 const {propuestas}=await (await request(path,null,seller)).json();
 assert.equal(propuestas[1].condiciones,draft.condiciones);
 const approval=path+'/propuestas/'+propuestas[0].id+'/autorizar';
 assert.equal((await request(approval,{confirmada:true},seller)).status,403);
 assert.equal((await request(approval,{confirmada:false},admin)).status,400);
 assert.equal((await request(approval,{confirmada:true},admin)).status,201);
 assert.equal((await request(approval,{confirmada:true},admin)).status,200);
 assert.equal((await request(path,won,seller)).status,201);
 await assert.rejects(pool.query('update propuestas_comerciales set titulo=$2 where id=$1',[draft.id,'Título alterado']),/historial comercial/);
 const closed=await (await request(path,null,seller)).json();
 assert.equal(closed.oportunidad.codigo_contrato,'66728');
 assert.equal(closed.oportunidad.propuesta_cierre_id,propuestas[0].id);
 const {contract:origin}=await get('/contratos/'+contract2);
 assert.equal(origin.oportunidad_id,id);
 assert.equal(origin.vendedor,'agente3');
 assert.equal(origin.propuesta_id,propuestas[0].id);
 assert.equal(origin.propuesta_revision,2);
 assert.equal(origin.propuesta,revision.titulo);
 assert.equal((await request('/api/admin/atencion/contratos/'+contract2,null,seller)).status,403);
 await assert.rejects(pool.query('update oportunidades_estudiantiles set propuesta_cierre_id=null where id=$1',[id]),/origen comercial/);

 assert.equal(closed.propuestas[0].autorizada_por,'admin');
 assert.equal(closed.propuestas[0].condiciones,revision.condiciones);
});

test('el listado de contratos incluye los cerrados a adhesiones y permite filtrar por vendedor',async()=>{
 const id=(await pool.query("select id from contratos where codigo_contrato='66728'")).rows[0].id;
 await pool.query("update contratos set inscripcion_abierta=false,estado='inactivo' where id=$1",[id]);
 const list=await get('/contratos/listado?q=66728&vendedor=agente3&estado=inactivo');
 assert.deepEqual(list.rows.map(row=>[row.id,row.vendedor,row.estado,row.inscripcion_abierta]),[[id,'agente3','inactivo',false]]);
 assert.equal(list.next,null);
 assert.equal((await get('/contratos/listado?vendedor=sin-asignar&q=66728')).rows.length,0);
 assert.equal((await get('/contratos')).rows.some(row=>row.id===id),false);
 assert.equal((await request('/api/admin/atencion/contratos/listado?estado=desconocido')).status,400);
 assert.equal((await request('/api/admin/atencion/contratos/listado',null,seller)).status,403);
});

test('el reporte separa conversión, contratos ganados e inscriptos y limita cada cartera',async()=>{
 const root='/api/admin/comercial',id=randomUUID();
 assert.equal((await request(root,{id,colegioId:school,titulo:'Oportunidad perdida de prueba',detalle:'Contacto inicial'},seller)).status,201);
 assert.equal((await request(root+'/'+id,{id:randomUUID(),version:1,tipo:'perdida',detalle:'El colegio postergó el viaje'},seller)).status,201);
 await pool.query('update viajes set anio=2027 where id=$1',[trip]);
 await pool.query('update grupos set pasajeros_esperados=25 where id=$1',[group]);
 const read=async(query,session)=>{
  const r=await request(root+'/reportes'+query,null,session);
  assert.equal(r.status,200,await r.clone().text());
  return r.json();
 };
 const report=await read('?temporada=2027',seller);
 assert.deepEqual(report.vendedores,[{vendedor:'agente3',oportunidades:4,ganadas:2,perdidas:1,abiertas:1}]);
 assert.deepEqual(report.temporadas,[{temporada:'2027',contratos:2,colegios:1}]);
 assert.deepEqual(report.contratos.map(row=>[row.codigo_contrato,row.pasajeros_esperados,row.inscriptos]),
  [['66727',25,0],['66728',25,0]]);
 assert.deepEqual((await read('?vendedor=admin',seller)).contratos,[]);
 assert.deepEqual((await read('?colegio='+randomUUID()+'&exportar=1',seller)).contratos,[]);
 const exported=await read('?colegio='+school+'&temporada=2027&offset=40&exportar=1',seller);
 assert.deepEqual(exported.contratos.map(row=>row.codigo_contrato),['66727','66728']);
 assert.ok((await read('',admin)).vendedores.some(row=>row.vendedor==='admin'));
 assert.equal((await request(root+'/reportes?temporada=inválida',null,seller)).status,400);
 assert.equal((await request(root+'/reportes',null,agency)).status,403);
});

test('dos operadores aprueban fichas distintas del mismo contrato sin repetir correlativos',async()=>{
 const {rows:[enrollment]}=await pool.query('select inscripcion_codigo from contratos where id=$1',[contract]);
 const documents=['45222091','45222092'];
 for(const documento of documents) {
  const response=await request('/api/public/fichas',{
   ...fixture({colegioId:school,planPagoId:plan,documento}),inscripcionCodigo:enrollment.inscripcion_codigo
  },null);
  assert.equal(response.status,201,await response.clone().text());
 }
 const {rows:forms}=await pool.query('select id from fichas_adhesion where pasajero_numero_documento=any($1::text[]) order by id',[documents]);
 assert.equal(forms.length,2);
 const snapshots=await Promise.all(forms.map(row=>get('/fichas/'+row.id)));
 const approvals=await Promise.all(forms.map((row,index)=>request(
  '/api/admin/atencion/fichas/'+row.id+'/revision',
  {...approval(),version:snapshots[index].version},index===0?cookie:admin
 )));
 for(const response of approvals) assert.equal(response.status,200,await response.clone().text());
 const {rows:assigned}=await pool.query(`select ci.numero as contrato,ce.numero::text as cliente,
   (select count(*)::int from cuotas_pasajeros q where q.cuenta_id=ca.id) as cuotas
   from pasajeros p join personas pe on pe.id=p.persona_id
   join contratos_individuales ci on ci.pasajero_id=p.id
   join clientes_estudiantiles ce on ce.persona_id=p.persona_id
   join cuentas_pasajeros_vigentes ca on ca.pasajero_id=p.id
   where pe.numero_documento=any($1::text[]) and p.contrato_id=$2 order by ci.numero`,[documents,contract]);
 assert.deepEqual(assigned,[
  {contrato:'66727-02',cliente:'43188',cuotas:24},
  {contrato:'66727-03',cliente:'43189',cuotas:24}
 ]);
});

test('un viaje mixto conserva sus pasajeros y contratos en el circuito estudiantil',async()=>{
 const links=['/pasajeros?q=66727','/contratos/listado?q=66727','/contratos/'+contract+'/cuenta'];
 const before=await Promise.all(links.map(path=>get(path)));
 const beforeDashboard=await (await request('/api/admin/inicio-estudiantil',null,admin)).json();
 await pool.query("update viajes set categoria='mixto' where id=$1",[trip]);
 const after=await Promise.all(links.map(path=>get(path)));
 assert.deepEqual(after,before);
 const passengerId=after[0].rows.find(row=>row.estado==='activo').id;
 for(const path of [
  `/api/admin/atencion/pasajeros/${passengerId}/refinanciaciones`,
  `/api/admin/atencion/contratos/${contract}`,
  `/api/admin/caja/pasajeros/${passengerId}`
 ]) assert.equal((await request(path,null,admin)).status,200,path);
 const {rows:[payment]}=await pool.query('select id from pagos_manuales where pasajero_id=$1 limit 1',[pax]);
 const receipt=await request(`/api/admin/atencion/pasajeros/${pax}/pagos/${payment.id}/comprobante.pdf`,null,admin);
 assert.equal(receipt.status,200);
 assert.equal(receipt.headers.get('content-type'),'application/pdf');
 const afterDashboard=await (await request('/api/admin/inicio-estudiantil',null,admin)).json();
 assert.deepEqual(afterDashboard.indicadores,beforeDashboard.indicadores);
 const {rows:[enrollment]}=await pool.query('select inscripcion_codigo from contratos where id=$1',[contract]);
 await pool.query(`insert into viajes(categoria,nivel,destino,titulo,estado)
   select 'estudiantil',nivel,destino,'Otro viaje con el mismo destino','activo' from viajes where id=$1`,[trip]);
 const documento='45112301';
 const submitted=await request('/api/public/fichas',{
  ...fixture({colegioId:school,planPagoId:plan,documento}),inscripcionCodigo:enrollment.inscripcion_codigo
 },null);
 assert.equal(submitted.status,201,await submitted.clone().text());
 const {rows:[form]}=await pool.query(`select f.id,i.viaje_id from fichas_adhesion f
   join inscripciones i on i.id=f.inscripcion_id where f.pasajero_numero_documento=$1`,[documento]);
 assert.equal(form.viaje_id,trip);
 const snapshot=await get('/fichas/'+form.id);
 await db.setFichaEmailResultado(form.id,{estado:'enviado'});
 assert.equal((await get('/fichas/'+form.id)).version,snapshot.version);
 const approved=await request(`/api/admin/atencion/fichas/${form.id}/revision`,{...approval(),version:snapshot.version});
 assert.equal(approved.status,200,await approved.clone().text());
 const {pasajeroId}=await approved.json();
 assert.equal((await get(`/pasajeros/${pasajeroId}`)).cuenta.cuotas.length,24);

 const {rows:[tourist]}=await pool.query(`with trip as (
   insert into viajes(categoria,destino,titulo,estado)
   values('turismo','Bariloche 2027','Paquete individual ficticio','activo') returning id
 ), person as (
   insert into personas(nombre,apellido,numero_documento)
   values('Turista','Ficticio','45996991') returning id
 ) insert into pasajeros(persona_id,viaje_id,estado)
   select person.id,trip.id,'activo' from person,trip returning id`);
 assert.deepEqual((await get('/pasajeros?q=45996991')).rows,[]);
 assert.equal((await request(`/api/admin/atencion/pasajeros/${tourist.id}`,null,admin)).status,404);
 assert.equal((await request(`/api/admin/caja/pasajeros/${tourist.id}`,null,admin)).status,404);
});

test('una aprobación simultánea y un intento fallido consumen un solo correlativo',async()=>{
 const documento='45222199';
 const {rows:[enrollment]}=await pool.query('select inscripcion_codigo from contratos where id=$1',[contract]);
 const submitted=await request('/api/public/fichas',{
  ...fixture({colegioId:school,planPagoId:plan,documento}),inscripcionCodigo:enrollment.inscripcion_codigo
 },null);
 assert.equal(submitted.status,201,await submitted.clone().text());
 const {rows:[form]}=await pool.query(`select f.id,i.persona_id from fichas_adhesion f
   join inscripciones i on i.id=f.inscripcion_id where f.pasajero_numero_documento=$1`,[documento]);
 const path='/api/admin/atencion/fichas/'+form.id+'/revision';
 const snapshot=await get('/fichas/'+form.id);
 const body={...approval(),version:snapshot.version};
 const keys=['cliente','contrato:'+contract];
 const counters=async()=>Object.fromEntries((await pool.query(
  'select clave,siguiente::text from numeracion_estudiantil where clave=any($1::text[])',[keys]
 )).rows.map(row=>[row.clave,row.siguiente]));
 const assigned=async()=>(await pool.query(`select p.id,ci.numero,ce.numero::text as cliente,
    (select count(*)::int from cuotas_pasajeros q where q.cuenta_id=ca.id) as cuotas
   from pasajeros p
   left join contratos_individuales ci on ci.pasajero_id=p.id
   left join clientes_estudiantiles ce on ce.persona_id=p.persona_id
   left join cuentas_pasajeros_vigentes ca on ca.pasajero_id=p.id
   where p.persona_id=$1 and p.viaje_id=$2`,[form.persona_id,trip])).rows;
 const before=await counters();
 const stale=await request(path,{...body,planCondicionesVersion:configured.version+1},admin);
 assert.equal(stale.status,409);
 assert.deepEqual(await counters(),before);
 assert.deepEqual(await assigned(),[]);
 const attempts=await Promise.all([request(path,body,cookie),request(path,body,admin)]);
 assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
 const success=await attempts.find(r=>r.status===200).json();
 assert.deepEqual(await assigned(),[{
  id:success.pasajeroId,numero:'66727-'+before[keys[1]].padStart(2,'0'),cliente:before.cliente,cuotas:24
 }]);
 assert.deepEqual(await counters(),Object.fromEntries(keys.map(key=>[key,String(BigInt(before[key])+1n)])));
 const {rows:[audit]}=await pool.query(`select count(*)::int as n from eventos_administrativos
   where entidad_id=$1 and accion='aprobada'`,[form.id]);
 assert.equal(audit.n,1);
});


test('Comercial vincula contratos estudiantiles de viajes mixtos y excluye turismo tradicional',async()=>{
 const root='/api/admin/comercial',id=randomUUID();
 const created=[];
 for(const category of ['mixto','turismo']) {
  const {rows:[journey]}=await pool.query("insert into viajes(categoria,destino,titulo) values($1,'Prueba mixta','Recorrido ficticio') returning id",[category]);
  const {rows:[cohort]}=await pool.query("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5','M') returning id",[journey.id,school]);
  const {rows:[agreement]}=await pool.query("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,$3,'activo') returning id",[journey.id,cohort.id,'MIXTO-'+randomUUID()]);
  created.push(agreement.id);
 }
 assert.equal((await request(root,{id,colegioId:school,titulo:'Oportunidad mixta ficticia',detalle:'Contacto de prueba'},seller)).status,201);
 const path=root+'/'+id;
 const {oportunidad}=await (await request(path,null,seller)).json();
 assert.ok(oportunidad.contratos_disponibles.some(row=>row.id===created[0]));
 assert.ok(!oportunidad.contratos_disponibles.some(row=>row.id===created[1]));
 const won={id:randomUUID(),version:1,tipo:'ganada',detalle:'Aceptación presencial ficticia',contratoId:created[1]};
 assert.equal((await request(path,won,seller)).status,409);
 const linked=await request(path,{...won,contratoId:created[0]},seller);
 assert.equal(linked.status,201,await linked.clone().text());
 assert.equal((await (await request(path,null,seller)).json()).oportunidad.estado,'ganada');
});
