const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-consultas-admin-42',EAA_AGENTE1_PASSWORD:'Prueba-consultas-agencia-42',
  EAA_AGENTE4_PASSWORD:'Prueba-consultas-operaciones-42',EAA_OPERACIONES_USERS:'agente4'});
const db=require('../lib/db'),{crearPoolLocal}=require('./helpers/pglite-pool'),{createAppServer}=require('../server');
let pool,server,base,pack,student;const sessions={};
const path='/api/admin/turismo/consultas';
async function login(username,password){
  const response=await fetch(base+'/api/admin/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({username,password})});
  assert.equal(response.status,200,username);
  return response.headers.get('set-cookie').split(';')[0];
}
const call=(session,body,query='')=>fetch(base+path+query,{method:body?'POST':'GET',
  headers:{Origin:base,Cookie:sessions[session],...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
const inquiry=extra=>({id:crypto.randomUUID(),paquete_id:'',cliente:'Clienta ficticia',telefono:'3794000000',email:'',
  mensaje:'Quiere saber fechas y precio para dos personas.',estado:'nueva',...extra});

test.before(async()=>{
  pool=await crearPoolLocal();db.__test.setPool(pool);
  ({rows:[pack]}=await pool.query(`insert into viajes(categoria,titulo,destino,estado) values('turismo','Paquete ficticio Iguazú','Iguazú','activo') returning id`));
  ({rows:[student]}=await pool.query(`insert into viajes(categoria,titulo,destino,estado) values('estudiantil','Viaje estudiantil ficticio','Bariloche','activo') returning id`));
  server=createAppServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;
  sessions.admin=await login('admin',process.env.EAA_ADMIN_PASSWORD);
  sessions.agencia=await login('agente1',process.env.EAA_AGENTE1_PASSWORD);
  sessions.operaciones=await login('agente4',process.env.EAA_AGENTE4_PASSWORD);
});
test.after(async()=>{if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});

test('las consultas del tradicional se registran con o sin paquete y siguen su estado',async()=>{
  const general=inquiry();
  assert.equal((await call('agencia',general)).status,200);
  const withPack=inquiry({paquete_id:pack.id,cliente:'Cliente ficticio Iguazú',telefono:'',email:'cliente@example.com'});
  assert.equal((await call('admin',withPack)).status,200);
  const {rows}=await (await call('agencia')).json();
  const stored=rows.find(row=>row.id===withPack.id);
  assert.equal(stored.paquete,'Paquete ficticio Iguazú');
  assert.equal(stored.estado,'nueva');
  assert.equal(rows.find(row=>row.id===general.id).paquete,null);
  assert.equal((await call('admin',{...withPack,estado:'en_curso',version:stored.version})).status,200);
  assert.equal((await call('admin',{...withPack,estado:'convertida',version:stored.version})).status,409,'versión vieja');
  const inProgress=await (await call('admin',null,'?estado=en_curso')).json();
  assert.deepEqual(inProgress.rows.map(row=>row.id),[withPack.id]);
  assert.ok(inProgress.options.some(option=>option.id===pack.id));
  const search=await (await call('admin',null,'?q=iguazu')).json();
  assert.deepEqual(search.rows.map(row=>row.id),[withPack.id],'busca sin tildes por paquete');
});

test('rechaza contacto vacío, paquete estudiantil y perfiles sin acceso',async()=>{
  for (const bad of [{telefono:'',email:''},{email:'no-es-correo'},{paquete_id:student.id},{mensaje:''},{estado:'ganada'}]) {
    assert.equal((await call('admin',inquiry(bad))).status,400,JSON.stringify(bad));
  }
  assert.equal((await call('operaciones')).status,403);
  assert.equal((await call('operaciones',inquiry())).status,403);
  assert.equal((await pool.query("select relrowsecurity from pg_class where relname='consultas_turismo'")).rows[0].relrowsecurity,true);
});
