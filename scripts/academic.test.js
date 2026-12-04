const test=require('node:test');const assert=require('node:assert/strict');const crypto=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:'Prueba-academico-local-42',EAA_AGENTE1_PASSWORD:'Prueba-academico-agencia-42',EAA_OPERACIONES_USERS:'agente5',EAA_AGENTE5_PASSWORD:'Prueba-operaciones-local-42'});
const db=require('../lib/db');const {crearPoolLocal}=require('./helpers/pglite-pool');const {createAppServer}=require('../server');let pool,server,base,admin,agency,operations;const schools=[],trips=[],groups=[],passengers=[],promotions=[],departures=[];
async function request(path,data,session=admin,origin=base){return fetch(base+path,{method:data?'POST':'GET',headers:{Origin:origin,...(session?{Cookie:session}:{}),...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{})});}
async function meta(){const r=await request('/api/admin/academico');assert.equal(r.status,200);return r.json();}
async function save(type,data){const r=await request('/api/admin/academico/'+type,data);assert.ok([200,201].includes(r.status),await r.clone().text());return(await r.json()).registro;}
async function link(index,promotion,targets,version){const row=(await meta()).grupos.find(row=>row.id===groups[index]);return request('/api/admin/academico/grupos/'+row.id,{promocionId:promotion,contingentes:targets,version:version||row._version});}
async function assign(index,target,version){const row=(await meta()).pasajeros.find(row=>row.id===passengers[index]);return request('/api/admin/academico/pasajeros/'+row.id,{contingenteId:target,version:version||row._version});}
test.before(async()=>{
 pool=await crearPoolLocal();db.__test.setPool(pool);server=createAppServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;for(const [name,password] of [['admin',process.env.EAA_ADMIN_PASSWORD],['agente1',process.env.EAA_AGENTE1_PASSWORD],['agente5',process.env.EAA_AGENTE5_PASSWORD]]){const r=await request('/api/admin/login',{username:name,password},null);const cookie=r.headers.get('set-cookie').split(';')[0];if(name==='admin')admin=cookie;else if(name==='agente1')agency=cookie;else operations=cookie;}
 for(const name of ['Colegio A de prueba','Colegio B de prueba'])schools.push((await pool.query('insert into colegios(nombre) values($1) returning id',[name])).rows[0].id);
 for(const destination of ['Bariloche 2027','Carlos Paz 2027'])trips.push((await pool.query("insert into viajes(categoria,nivel,destino,titulo) values('estudiantil','Secundaria',$1,$1) returning id",[destination])).rows[0].id);
 for(const [trip,school,division]of[[0,0,'A'],[0,0,'B'],[0,1,'A'],[1,0,'C']])groups.push((await pool.query("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5°',$3) returning id",[trips[trip],schools[school],division])).rows[0].id);
 for(let i=0;i<3;i++){const person=(await pool.query('insert into personas(nombre,numero_documento) values($1,$2) returning id',['PAX de prueba '+i,String(45111222+i)])).rows[0].id;passengers.push((await pool.query('insert into pasajeros(persona_id,viaje_id,grupo_id) values($1,$2,$3) returning id',[person,trips[0],groups[i===2?2:0]])).rows[0].id);}
});
test.after(async()=>{if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});
test('metadatos privados, escrituras con origen y agencia habilitada para crear/editar',async()=>{
 assert.equal((await request('/api/admin/academico',null,null)).status,401);assert.equal((await request('/api/admin/academico',null,agency)).status,200);assert.equal((await request('/api/admin/academico/promociones',{nombre:'Prueba'},admin,'https://ajeno.invalid')).status,403);const r=await fetch(base+'/api/admin/academico',{method:'DELETE',headers:{Cookie:agency}});assert.equal(r.status,405);
});
test('un colegio conserva varias promociones y rechaza datos o duplicados inválidos',async()=>{
 for(const [year,name]of[[2027,'Promoción 2027'],[2028,'Promoción 2028']])promotions.push(await save('promociones',{id:crypto.randomUUID(),version:null,colegioId:schools[0],nivel:'Secundaria',anioEgreso:year,nombre:name,activo:true}));
 const bad=await request('/api/admin/academico/promociones',{colegioId:schools[0],nivel:'Secundaria',anioEgreso:2027,nombre:'Promoción 2027',activo:true});assert.equal(bad.status,409);assert.equal((await request('/api/admin/academico/promociones',{colegioId:schools[0],nivel:'Secundaria',anioEgreso:'2027',nombre:'Mal año',activo:true})).status,400);assert.equal((await meta()).promociones.length,2);
});
test('un contingente admite grupos de diferentes colegios en el mismo viaje, sin mezclar otro destino',async()=>{
 for(const [name,from,to]of[['Salida conjunta','2027-05-01','2027-05-07'],['Segunda salida','2027-09-01','2027-09-07']])departures.push(await save('contingentes',{id:crypto.randomUUID(),version:null,viajeId:trips[0],nombre:name,fechaSalida:from,fechaRegreso:to,activo:true,observaciones:'Nota de prueba'}));
 assert.equal((await link(0,promotions[0].id,departures.map(row=>row.id))).status,200);assert.equal((await link(1,promotions[1].id,[departures[0].id])).status,200);assert.equal((await link(2,null,[departures[0].id])).status,200);assert.equal((await link(3,null,[departures[0].id])).status,400);
 const m=await meta();assert.equal(m.grupos.filter(row=>row.contingentes.includes(departures[0].id)).length,3);assert.equal(m.grupos.find(row=>row.id===groups[0]).promocion_id,promotions[0].id);assert.equal(m.grupos.find(row=>row.id===groups[1]).promocion_id,promotions[1].id);
});
test('la promoción corresponde al colegio y nivel del grupo; fechas cruzadas no se guardan',async()=>{
 assert.equal((await link(2,promotions[0].id,[departures[0].id])).status,400);const primary=await save('promociones',{colegioId:schools[0],nivel:'Primaria',anioEgreso:2027,nombre:'Primaria 2027',activo:true});assert.equal((await link(0,primary.id,[departures[0].id])).status,400);
 assert.equal((await request('/api/admin/academico/contingentes',{viajeId:trips[0],nombre:'Fecha inválida',fechaSalida:'2027-02-30',activo:true})).status,400);assert.equal((await request('/api/admin/academico/contingentes',{viajeId:trips[0],nombre:'Regreso antes',fechaSalida:'2027-05-01',fechaRegreso:'2027-04-01',activo:true})).status,400);
 await assert.rejects(pool.query("update promociones set nivel='Primaria' where id=$1",[promotions[0].id]),/nivel académico/);
});
test('pasajeros del mismo grupo pueden salir en distintos contingentes sin alterar sus datos académicos',async()=>{
 assert.equal((await assign(0,departures[0].id)).status,200);assert.equal((await assign(1,departures[1].id)).status,200);assert.equal((await assign(2,departures[1].id)).status,400);const rows=(await meta()).pasajeros;assert.equal(rows.find(row=>row.id===passengers[0]).contingente_id,departures[0].id);assert.equal(rows.find(row=>row.id===passengers[1]).contingente_id,departures[1].id);assert.equal(rows.find(row=>row.id===passengers[0]).grupo_id,rows.find(row=>row.id===passengers[1]).grupo_id);
});
test('no se desvincula una salida con pasajeros asignados; el cambio explícito libera el vínculo',async()=>{
 assert.equal((await link(0,promotions[0].id,[departures[0].id])).status,400);await assert.rejects(pool.query('delete from contingente_grupos where grupo_id=$1 and contingente_id=$2',[groups[0],departures[1].id]));assert.equal((await assign(1,null)).status,200);assert.equal((await link(0,promotions[0].id,[departures[0].id])).status,200);
});
test('concurrencia no pisa vínculos; archivar conserva historia y protege la pertenencia',async()=>{
 let row=(await meta()).grupos.find(row=>row.id===groups[0]);const results=await Promise.all([link(0,promotions[0].id,[departures[0].id],row._version),link(0,promotions[1].id,[departures[0].id],row._version)]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const departure=(await meta()).contingentes.find(row=>row.id===departures[0].id);await save('contingentes',{id:departure.id,version:departure._version,viajeId:departure.viaje_id,nombre:departure.nombre,fechaSalida:departure.fecha_salida,fechaRegreso:departure.fecha_regreso,activo:false});assert.equal((await assign(2,departure.id)).status,400);assert.equal((await meta()).pasajeros.find(row=>row.id===passengers[0]).contingente_id,departure.id);
 const promotion=(await meta()).promociones.find(row=>row.id===promotions[1].id);const changed=await request('/api/admin/academico/promociones',{id:promotion.id,version:promotion._version,colegioId:schools[1],nivel:'Secundaria',anioEgreso:promotion.anio_egreso,nombre:promotion.nombre,activo:true});assert.equal(changed.status,400);
});
test('las relaciones también se exigen en SQL y las tablas nuevas tienen RLS',async()=>{
 await assert.rejects(pool.query('insert into contingente_grupos(contingente_id,grupo_id,viaje_id) values($1,$2,$3)',[departures[0].id,groups[3],trips[0]]));await assert.rejects(pool.query('update pasajeros set contingente_id=$1 where id=$2',[departures[1].id,passengers[2]]));
 for(const name of ['promociones','contingentes','contingente_grupos'])assert.equal((await pool.query('select relrowsecurity from pg_class where relname=$1',[name])).rows[0].relrowsecurity,true);
 assert.ok((await pool.query("select count(*)::int as n from eventos_administrativos where entidad in('promocion','contingente','grupo_academico','salida_pasajero')")).rows[0].n>=10);
});
test('normalizar UUID en mayúsculas conserva los vínculos; un booleano nunca borra una asignación',async()=>{
 let m=await meta();const g=m.grupos.find(row=>row.id===groups[0]);const response=await request('/api/admin/academico/grupos/'+g.id,{version:g._version,promocionId:g.promocion_id.toUpperCase(),contingentes:g.contingentes.map(id=>id.toUpperCase())});assert.equal(response.status,200);assert.deepEqual((await response.json()).grupo.contingentes,g.contingentes);
 const pax=(await meta()).pasajeros.find(row=>row.id===passengers[0]);assert.equal((await request('/api/admin/academico/pasajeros/'+pax.id,{version:pax._version,contingenteId:false})).status,400);assert.equal((await meta()).pasajeros.find(row=>row.id===pax.id).contingente_id,pax.contingente_id);
});

test('los tipos inválidos se rechazan y omitir datos opcionales al editar no los borra',async()=>{
 const departure=(await meta()).contingentes.find(row=>row.id===departures[0].id);
 for(const patch of [{id:false},{viajeId:[departure.viaje_id]},{fechaSalida:false},{nombre:[]},{observaciones:{texto:'No válido'}}])assert.equal((await request('/api/admin/academico/contingentes',{id:departure.id,version:departure._version,viajeId:departure.viaje_id,nombre:departure.nombre,activo:departure.activo,...patch})).status,400);
 const edited=await save('contingentes',{id:departure.id,version:departure._version,viajeId:departure.viaje_id,nombre:'Salida renombrada',activo:departure.activo});assert.equal(edited.fecha_salida,departure.fecha_salida);assert.equal(edited.fecha_regreso,departure.fecha_regreso);assert.equal(edited.observaciones,'Nota de prueba');
 const person=(await meta()).pasajeros.find(row=>row.id===passengers[0]);assert.equal((await request('/api/admin/academico/pasajeros/'+person.id,{version:person._version})).status,400);assert.equal((await meta()).pasajeros.find(row=>row.id===person.id).contingente_id,person.contingente_id);
});


test('control previo: restringe el padrón al contingente y expone estados sin documentos privados',async()=>{
 const path='/api/admin/academico/contingentes/'+departures[0].id+'/control';
 assert.equal((await request(path,null,null)).status,401);
 assert.equal((await request(path+'?offset=incorrecto',null,agency)).status,400);
 assert.equal((await request(path+'?pendiente=incorrecto',null,agency)).status,400);
 const response=await request(path,null,agency);
 assert.equal(response.status,200);
 const result=await response.json();
 assert.equal(result.salida.activo,false);
 assert.equal(result.siguiente,null);
 assert.deepEqual(result.pasajeros.map(row=>row.id),[passengers[0]]);
 const [pax]=result.pasajeros;
 assert.equal(pax.control,'bloqueado');
 assert.equal(pax.estado_financiero,'sin_cuenta');
 assert.equal(pax.ficha_medica_estado,'pendiente');
 for (const key of ['numero_documento','storage_path','requisitos_medicos','actor_username']) assert.equal(Object.hasOwn(pax,key),false);
 const filtered=await (await request(path+'?q='+encodeURIComponent('Colegio B'))).json();
 assert.equal(filtered.pasajeros.length,0);
});


test('Operaciones consulta el calendario y un contingente sin acceder a edición ni al padrón masivo',async()=>{
 const base='/api/admin/academico';
 const read=async path=>{
  const response=await request(path,null,operations);
  assert.equal(response.status,200,await response.clone().text());
  return response.json();
 };
 assert.equal((await request(base+'/salidas',null,null)).status,401);
 assert.equal((await request(base,null,operations)).status,403);
 assert.equal((await request('/api/admin/pagos',null,operations)).status,403);
 assert.equal((await request(base+'/contingentes',{},operations)).status,403);
 await pool.query("update viajes set estado='activo' where id=$1",[trips[0]]);
 const upcoming=await read(base+'/salidas?estado=proximas&desde=2027-01-01&hasta=2027-12-31');
 assert.ok(upcoming.salidas.some(row=>row.id===departures[1].id));
 assert.ok(!upcoming.salidas.some(row=>row.id===departures[0].id));
 const old=await read(base+'/salidas?estado=inactivas&q=renombrada');
 assert.deepEqual(old.salidas.map(row=>row.id),[departures[0].id]);
 assert.equal((await request(base+'/salidas?desde=2027-04-31',null,operations)).status,400);
 const padron=await read(base+'/contingentes/'+departures[0].id+'/control');
 assert.deepEqual(padron.pasajeros.map(row=>[row.id,row.control,row.saldo_centavos]),[[passengers[0],'bloqueado',null]]);
});

test('logística guarda revisiones del contingente, con itinerario validado y acceso acotado',async()=>{
 const path='/api/admin/academico/contingentes/'+departures[1].id+'/logistica';
 assert.equal((await request(path,null,null)).status,401);
 const input={id:crypto.randomUUID(),revision:0,transporte:'Micro ficticio',alojamiento:'Hotel ficticio',
  coordinacion:'Coordinación de prueba',itinerario:[
   {fecha:'2027-09-02',hora:'08:30',actividad:'Salida de la excursión'},
   {fecha:'2027-09-01',hora:'19:00',actividad:'Llegada al hotel'}
  ]};
 assert.equal((await request(path,input,agency)).status,403);
 assert.equal((await request(path,input,operations,'https://otro.invalid')).status,403);
 assert.equal((await request(path,{...input,itinerario:[{...input.itinerario[0],fecha:'2027-08-31'}]},operations)).status,400);
 const created=await request(path,input,operations);
 assert.equal(created.status,201,await created.clone().text());
 assert.equal((await request(path,input,operations)).status,200);
 const changes=await Promise.all(['Alojamiento alternativo','Otro alojamiento'].map(alojamiento=>
  request(path,{...input,id:crypto.randomUUID(),revision:1,alojamiento},operations)));
 assert.deepEqual(changes.map(r=>r.status).sort(),[201,409]);
 const {salida,revisiones}=await (await request(path,null,agency)).json();
 assert.equal(salida.id,departures[1].id);
 assert.deepEqual(revisiones.map(row=>row.revision),[2,1]);
 assert.equal(revisiones[1].alojamiento,input.alojamiento);
 assert.equal(revisiones[1].actor,'agente5');
 assert.deepEqual(revisiones[1].itinerario.map(row=>row.fecha),['2027-09-01','2027-09-02']);
 await assert.rejects(pool.query("update logistica_contingentes set transporte='editado' where id=$1",[input.id]),/historial/);
});

test('el filtro documental se aplica antes de paginar el contingente',async()=>{
 const tripId=trips[0],groupId=groups[0],departureId=departures[1].id;
 await pool.query('insert into contingente_grupos(contingente_id,grupo_id,viaje_id) values($1,$2,$3)',[departureId,groupId,tripId]);
 const {rows:[contract]}=await pool.query(`insert into contratos(viaje_id,grupo_id,codigo_contrato,estado)
   values($1,$2,'DOC-PAGINACION','activo') returning id`,[tripId,groupId]);
 await require('../lib/contract-information').save(contract.id,{revision:0,requisitos:['autorizacion'],avisos:[]},'admin');
 await pool.query(`with nuevas as (
   insert into personas(nombre,apellido,numero_documento)
   select 'Pasajero ficticio',lpad(n::text,3,'0'),(90000000+n)::text
   from generate_series(1,65) as n returning id,apellido
 ), pasajeros_nuevos as (
   insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,contingente_id,documentacion_estado)
   select id,$1,$2,$3,$4,'completa' from nuevas returning id,persona_id
 )
 insert into documentos(entidad_tipo,entidad_id,pasajero_id,tipo_documento,storage_path,nombre_original,
   mime_type,tamano_bytes,sha256,uploaded_actor,estado)
 select 'pasajero',p.id,p.id,'autorizacion','privados/'||p.id||'/'||gen_random_uuid()||'.pdf',
   'Autorización ficticia.pdf','application/pdf',1,repeat('a',64),'admin','aprobado'
 from pasajeros_nuevos p join nuevas pe on pe.id=p.persona_id where pe.apellido::int%3=0`,
 [tripId,groupId,contract.id,departureId]);
 const route='/api/admin/academico/contingentes/'+departureId+'/control?pendiente=general&q=Pasajero+ficticio';
 const pages=[];
 for(const offset of [0,20,40]){
   const response=await request(route+'&offset='+offset,null,operations);
   assert.equal(response.status,200);
   pages.push(await response.json());
 }
 assert.deepEqual(pages.map(page=>page.pasajeros.length),[20,20,4]);
 assert.deepEqual(pages.map(page=>page.siguiente),[20,40,null]);
 const found=pages.flatMap(page=>page.pasajeros);
 assert.equal(new Set(found.map(row=>row.id)).size,44);
 assert.ok(found.every(row=>row.apellido%3!==0 && row.motivos_control.includes('documentacion') &&
   row.saldo_centavos===null && row.vencido_centavos===null));
});


test('la lista autorizada incluye más de mil pasajeros activos sin ampliar la exportación',async()=>{
 const departure=await save('contingentes',{viajeId:trips[0],nombre:'Contingente ficticio de lista completa',activo:true});
 await pool.query('insert into contingente_grupos(contingente_id,grupo_id,viaje_id) values($1,$2,$3)',
  [departure.id,groups[0],trips[0]]);
 await pool.query(`with people as (
    insert into personas(nombre,numero_documento)
    select 'Pasajero ficticio '||i,(47000000+i)::text from generate_series(1,1002) as i
    returning id,numero_documento
  ) insert into pasajeros(persona_id,viaje_id,grupo_id,contingente_id,estado)
    select id,$1,$2,$3,case when numero_documento='47001002' then 'baja' else 'activo' end from people`,
  [trips[0],groups[0],departure.id]);
 const path='/api/admin/academico/contingentes/'+departure.id;
 const firstPage=await request(path+'/control');
 assert.equal(firstPage.status,200);
 assert.equal((await firstPage.json()).pasajeros.length,20);
 assert.equal((await request(path+'/control?exportar=1')).status,400);
 const list=await request(path+'/lista');
 assert.equal(list.status,200,await list.clone().text());
 const {actual,huella}=await list.json();
 assert.equal(actual.length,1001);
 assert.equal(new Set(actual.map(person=>person.id)).size,1001);
 assert.ok(!actual.some(person=>person.nombre==='Pasajero ficticio 1002'));
 const result=await request(path+'/lista',{id:crypto.randomUUID(),revision:0,huella,
  confirmada:true,observaciones:'Control de contingente ficticio.'},operations);
 assert.equal(result.status,201,await result.clone().text());
 assert.deepEqual((await result.json()).autorizacion.pasajeros,actual);
});

test('el cierre conserva logística y grupos; rechaza altas y bajas de vínculos cerrados',async()=>{
 const departure=await save('contingentes',{viajeId:trips[0],nombre:'Salida ficticia histórica cerrada',fechaSalida:'2025-01-01',fechaRegreso:'2025-01-05',activo:true});
 let group=(await meta()).grupos.find(row=>row.id===groups[1]);
 assert.equal((await link(1,group.promocion_id,[...group.contingentes,departure.id])).status,200);
 const path='/api/admin/academico/contingentes/'+departure.id;
 const logistics={id:crypto.randomUUID(),revision:0,transporte:'Traslado histórico ficticio',alojamiento:'Hotel ficticio',regimen:'Desayuno',coordinacion:'Coordinación ficticia',itinerario:[]};
 assert.equal((await request(path+'/logistica',logistics,operations)).status,201);
 const closes=await Promise.all([request(path+'/cierre',{confirmado:true}),request(path+'/cierre',{confirmado:true})]);
 assert.ok(closes.every(response=>response.status===200));
 const closed=await Promise.all(closes.map(response=>response.json()));assert.equal(closed[0].cerrado_at,closed[1].cerrado_at);
 assert.equal((await pool.query("select count(*)::int as n from eventos_administrativos where entidad_id=$1 and accion='cerrar_viaje'",[departure.id])).rows[0].n,1);
 assert.equal((await request(path+'/logistica',logistics,operations)).status,200);
 assert.equal((await request(path+'/logistica',{...logistics,id:crypto.randomUUID(),revision:1,transporte:'Cambio posterior'},operations)).status,409);
 const saved=(await (await request(path+'/logistica')).json());assert.ok(saved.salida.cerrado_at);
 assert.deepEqual(saved.revisiones.map(row=>[row.revision,row.transporte]),[[1,'Traslado histórico ficticio']]);
 group=(await meta()).grupos.find(row=>row.id===groups[1]);
 assert.equal((await link(1,group.promocion_id,group.contingentes.filter(id=>id!==departure.id))).status,409);
 const other=(await meta()).grupos.find(row=>row.id===groups[2]);
 assert.equal((await link(2,other.promocion_id,[...other.contingentes,departure.id])).status,409);
 assert.equal((await link(1,group.promocion_id,group.contingentes)).status,200);
 assert.deepEqual((await meta()).grupos.find(row=>row.id===groups[1]).contingentes,group.contingentes);
});

test('el cierre académico no cierra contingentes de Turismo Tradicional',async()=>{
 const {rows:[trip]}=await pool.query("insert into viajes(categoria,destino,titulo,estado) values('turismo','Destino ficticio','Producto tradicional ficticio','activo') returning id");
 const {rows:[departure]}=await pool.query("insert into contingentes(viaje_id,nombre,fecha_salida,fecha_regreso,activo) values($1,'Salida tradicional ficticia','2025-01-01','2025-01-05',true) returning id",[trip.id]);
 assert.equal((await request('/api/admin/academico/contingentes/'+departure.id+'/cierre',{confirmado:true})).status,404);
 assert.deepEqual((await pool.query('select activo,cerrado_at from contingentes where id=$1',[departure.id])).rows,[{activo:true,cerrado_at:null}]);
});
