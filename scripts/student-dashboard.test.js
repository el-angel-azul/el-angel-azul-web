const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-tablero-admin-42'});
const db=require('../lib/db'),{crearPoolLocal}=require('./helpers/pglite-pool'),{seedStudentDemo}=require('./helpers/demo-estudiantil');
const {createAppServer}=require('../server');
let pool,server,base,cookie,opportunity;

test.before(async()=>{
  pool=await crearPoolLocal();db.__test.setPool(pool);
  await seedStudentDemo(pool);
  const {rows:[{trip,school}]}=await pool.query(`select v.id as trip,co.id as school from viajes v,colegios co
    where v.legacy_id='demo-vcp' and co.nombre='Colegio ficticio Villa Carlos Paz'`);
  await pool.query(`insert into contratos(codigo_contrato,viaje_id,estado) values('BORRADOR-1',$1,'borrador'),('BAJA-1',$1,'inactivo')`,[trip]);
  const {rows:[tourism]}=await pool.query(`insert into viajes(categoria,titulo,destino,estado) values('turismo','Paquete ficticio','Iguazú','activo') returning id`);
  await pool.query(`insert into contratos(codigo_contrato,viaje_id,estado) values('TURISMO-1',$1,'borrador')`,[tourism.id]);
  opportunity=crypto.randomUUID();
  await pool.query(`insert into oportunidades_estudiantiles(id,colegio_id,titulo,vendedor) values($1,$2,'Oportunidad ficticia de sexto','agente3')`,[opportunity,school]);
  for (const [days,estado,lugar] of [[2,'programada','Reunión próxima'],[-2,'programada','Reunión vencida'],[1,'cancelada','Reunión cancelada'],[9,'programada','Reunión posterior']])
    await pool.query(`insert into reuniones_comerciales(id,oportunidad_id,fecha_hora,lugar,estado) values($1,$2,now()+make_interval(days=>$3),$4,$5)`,
      [crypto.randomUUID(),opportunity,days,lugar,estado]);
  server=createAppServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;
  const login=await fetch(base+'/api/admin/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},
    body:JSON.stringify({username:'admin',password:process.env.EAA_ADMIN_PASSWORD})});
  assert.equal(login.status,200);
  cookie=login.headers.get('set-cookie').split(';')[0];
});
test.after(async()=>{if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});

test('el tablero suma los contratos estudiantiles por completar y las próximas reuniones programadas',async()=>{
  const response=await fetch(base+'/api/admin/inicio-estudiantil',{headers:{Origin:base,Cookie:cookie}});
  assert.equal(response.status,200,await response.clone().text());
  const {indicadores,reuniones}=await response.json();
  assert.equal(indicadores.contratos_por_completar,1,'solo el borrador estudiantil');
  assert.deepEqual(reuniones.map(row=>row.lugar),['Reunión próxima','Reunión posterior']);
  assert.deepEqual(Object.keys(reuniones[0]).sort(),['colegio','fecha_hora','lugar','oportunidad_id','titulo','vendedor']);
  assert.equal(reuniones[0].oportunidad_id,opportunity);
  assert.equal(reuniones[0].colegio,'Colegio ficticio Villa Carlos Paz');
  assert.equal(reuniones[0].vendedor,'agente3');
});
