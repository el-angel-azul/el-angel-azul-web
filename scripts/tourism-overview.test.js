const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-resumen-turismo-admin-42',EAA_AGENTE1_PASSWORD:'Prueba-resumen-turismo-agencia-42',
  EAA_AGENTE4_PASSWORD:'Prueba-resumen-turismo-operaciones-42',EAA_OPERACIONES_USERS:'agente4'});
const db=require('../lib/db'),{crearPoolLocal}=require('./helpers/pglite-pool'),{createAppServer}=require('../server');
let pool,server,base;
const login=async(username,password)=>(await fetch(base+'/api/admin/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},
  body:JSON.stringify({username,password})})).headers.get('set-cookie').split(';')[0];
const get=(path,cookie)=>fetch(base+path,{headers:{Origin:base,...(cookie?{Cookie:cookie}:{})}});
async function pack(titulo,destino,{salida=null,cupos=null,disponibilidad='a_confirmar',estado='activo',categoria='turismo'}={}) {
  const {rows:[row]}=await pool.query(`insert into viajes(categoria,titulo,destino,estado,fecha_salida)
    values($1,$2,$3,$4,$5) returning id`,[categoria,titulo,destino,estado,salida]);
  await pool.query('insert into viajes_turismo_detalle(viaje_id,cupos,disponibilidad) values($1,$2,$3)',[row.id,cupos,disponibilidad]);
  return row.id;
}
const reserve=(paquete,plazas,estado)=>pool.query(`insert into reservas_turismo(id,paquete_id,cliente,telefono,plazas,estado)
  values($1,$2,'Cliente ficticio','3794000000',$3,$4)`,[crypto.randomUUID(),paquete,plazas,estado]);

test.before(async()=>{
  pool=await crearPoolLocal();db.__test.setPool(pool);server=createAppServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;
});
test.after(async()=>{if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});

test('el resumen de Turismo Tradicional deriva disponibilidad, destinos y reservas de los registros',async()=>{
  const iguazu=await pack('Iguazú ficticio','Iguazú',{salida:'2099-03-10',cupos:10,disponibilidad:'disponible'});
  const iguazu2=await pack('Iguazú ficticio II','Iguazú',{salida:'2000-01-10',cupos:4,disponibilidad:'disponible'});
  const salta=await pack('Salta ficticio','Salta',{cupos:null});
  await pack('Paquete inactivo','Iguazú',{estado:'inactivo',cupos:5});
  await pack('Producto estudiantil','Bariloche',{categoria:'estudiantil'});
  await reserve(iguazu,3,'confirmada');await reserve(iguazu,2,'pendiente');await reserve(iguazu,4,'cancelada');
  await reserve(iguazu2,4,'confirmada');await reserve(salta,1,'pendiente');
  for (const estado of ['nueva','nueva','en_curso','descartada']) await pool.query(`insert into consultas_turismo(id,cliente,telefono,mensaje,estado)
    values($1,'Consultante ficticio','3794000000','Pregunta ficticia',$2)`,[crypto.randomUUID(),estado]);

  const admin=await login('admin',process.env.EAA_ADMIN_PASSWORD);
  const response=await get('/api/admin/turismo/resumen',admin);
  assert.equal(response.status,200,await response.clone().text());
  const {paquetes,destinos,totales}=await response.json();
  assert.deepEqual(paquetes.map(row=>row.titulo).sort(),['Iguazú ficticio','Iguazú ficticio II','Salta ficticio'],'solo paquetes activos del tradicional');
  const byId=Object.fromEntries(paquetes.map(row=>[row.id,row]));
  assert.deepEqual([byId[iguazu].confirmadas,byId[iguazu].pendientes,byId[iguazu].libres],[3,2,7],'las canceladas no ocupan plazas');
  assert.deepEqual([byId[iguazu2].libres,byId[salta].libres],[0,null],'sin cupo cargado no se inventa disponibilidad');
  assert.deepEqual(destinos,[{destino:'Iguazú',paquetes:2,confirmadas:7,pendientes:2},{destino:'Salta',paquetes:1,confirmadas:0,pendientes:1}]);
  assert.deepEqual(totales,{paquetes:3,proximas_salidas:1,reservas_pendientes:2,plazas_confirmadas:7,paquetes_sin_cupo_definido:1,consultas_nuevas:2});

  assert.equal((await get('/api/admin/turismo/resumen',null)).status,401);
  assert.equal((await get('/api/admin/turismo/resumen',await login('agente1',process.env.EAA_AGENTE1_PASSWORD))).status,200);
  assert.equal((await get('/api/admin/turismo/resumen',await login('agente4',process.env.EAA_AGENTE4_PASSWORD))).status,403);
});

test('el reporte de reservas informa su fecha de corte y registra cada exportación',async()=>{
  const admin=await login('admin',process.env.EAA_ADMIN_PASSWORD);
  const view=await (await get('/api/admin/turismo/resumen',admin)).json();
  assert.ok(Math.abs(Date.now()-Date.parse(view.corte))<60000,'fecha de corte: '+view.corte);
  assert.equal((await pool.query("select count(*)::int as n from eventos_administrativos where entidad='reporte'")).rows[0].n,0,'mirar no registra');
  const exported=await (await get('/api/admin/turismo/resumen?exportar=1',admin)).json();
  const {rows}=await pool.query("select accion,actor_username,detalle from eventos_administrativos where entidad='reporte'");
  assert.deepEqual(rows,[{accion:'exportar',actor_username:'admin',
    detalle:{reporte:'turismo_reservas',filtros:{},filas:exported.paquetes.length,corte:exported.corte}}]);
  assert.equal((await get('/api/admin/turismo/resumen?exportar=si',admin)).status,400);
});
