const test=require('node:test');
const assert=require('node:assert/strict');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-cuentas-admin-42',EAA_AGENTE1_PASSWORD:'Prueba-cuentas-agente1-42',
  EAA_AGENTE2_PASSWORD:'Prueba-cuentas-agente2-42',EAA_CAJA_USERS:'agente2',
  EAA_AGENTE3_PASSWORD:'Prueba-cuentas-agente3-42',EAA_VENTAS_USERS:'agente3'});
const db=require('../lib/db');
const {createAppServer}=require('../server');
let pool,server,origin,admin;
const headers=cookie=>({Origin:origin,...(cookie?{Cookie:cookie}:{})});
async function request(route,input,cookie=admin,source=origin) {
  return fetch(origin+route,{method:input===undefined?'GET':'POST',headers:{...headers(cookie),Origin:source,...(input===undefined?{}:{'Content-Type':'application/json'})},
    ...(input===undefined?{}:{body:JSON.stringify(input)})});
}
async function login(username) {
  const response=await request('/api/admin/login',{username,password:process.env['EAA_'+username.toUpperCase()+'_PASSWORD']},null);
  assert.equal(response.status,200);
  return response.headers.get('set-cookie').split(';')[0];
}
async function account(username) {
  const response=await request('/api/admin/usuarios');
  assert.equal(response.status,200);
  return (await response.json()).cuentas.find(row=>row.usuario===username);
}
const save=(row,changes={})=>request('/api/admin/usuarios/'+row.usuario,{nombre:row.nombre,activo:row.activo,version:row.version,...changes});
test.before(async()=>{
  pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('./helpers/postgres-local').crearPostgresLocal() : await require('./helpers/pglite-pool').crearPoolLocal();
  db.__test.setPool(pool);
  server=createAppServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  origin='http://127.0.0.1:'+server.address().port;
  admin=await login('admin');
});
test.after(async()=>{await new Promise(resolve=>server.close(resolve));await pool.close();});

test('solo Administración consulta y edita las seis cuentas sin publicar credenciales',async()=>{
  assert.equal((await request('/api/admin/usuarios',undefined,null)).status,401);
  const response=await request('/api/admin/usuarios');
  const data=await response.json();
  assert.equal(data.cuentas.length,6);
  assert.equal(data.cuentas.find(row=>row.usuario==='agente2').perfil,'caja');
  assert.equal(data.cuentas.find(row=>row.usuario==='agente4').configurada,false);
  assert.ok(data.cuentas.find(row=>row.usuario==='agente1').version);
  assert.equal(data.cuentas.find(row=>row.usuario==='agente1').nombre,'Agente 1');
  for(const row of data.cuentas) assert.deepEqual(Object.keys(row).sort(),['usuario','nombre','perfil','perfil_servidor','perfil_asignado','origen_perfil','configurada','provisionada','credencial_env','activo','version'].sort());
  for(const username of ['agente1','agente2','agente3']) {
    const cookie=await login(username);
    assert.equal((await request('/api/admin/usuarios',undefined,cookie)).status,403);
    assert.equal((await request('/api/admin/usuarios/agente1',{nombre:'Intento ficticio',activo:false,version:null},cookie)).status,403);
  }
  const current=await account('agente1');
  assert.equal((await request('/api/admin/usuarios/agente1',{nombre:'Nombre ficticio',activo:true,version:null},admin,'https://otro.invalid')).status,403);
  for(const changes of [{nombre:''},{nombre:'x'.repeat(121)},{activo:'false'},{version:42}]) assert.equal((await save(current,changes)).status,400);
  const missing=await request('/api/admin/usuarios/agente1',{nombre:'Nombre ficticio',activo:true});
  assert.equal(missing.status,400);
  assert.equal((await save(await account('admin'),{activo:false})).status,409);
  assert.equal((await account('admin')).activo,true);
});

test('editar metadatos revoca la sesión y conserva el rol del entorno, con auditoría atómica',async()=>{
  const cookie=await login('agente2');
  const before=await account('agente2');
  const response=await save(before,{nombre:'Caja ficticia'});
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(result.cambiada,true);
  assert.equal(result.cuenta.perfil,'caja');
  assert.ok(result.cuenta.version);
  assert.equal((await (await request('/api/admin/me',undefined,cookie)).json()).authenticated,false);
  const fresh=await login('agente2');
  const session=await (await request('/api/admin/me',undefined,fresh)).json();
  assert.equal(session.label,'Caja ficticia');
  assert.equal(session.role,'caja');
  assert.equal((await save(before,{nombre:'Cambio que llegó tarde'})).status,409);
  const {rows:[event]}=await pool.query("select actor_username,detalle from eventos_administrativos where entidad='admin_usuario' order by id desc limit 1");
  assert.equal(event.actor_username,'admin');
  assert.deepEqual(event.detalle,{usuario:'agente2',campos:['nombre'],activo:true});
  const unchanged=await save(result.cuenta);
  assert.equal((await unchanged.json()).cambiada,false);
  assert.equal((await (await request('/api/admin/me',undefined,fresh)).json()).authenticated,true);
});

test('deshabilitar impide entrar y reactivar exige una sesión nueva',async()=>{
  const cookie=await login('agente1');
  const response=await save(await account('agente1'),{activo:false});
  assert.equal(response.status,200);
  assert.equal((await request('/api/google-sheets?sheet=COLEGIOS',undefined,cookie)).status,401);
  const denied=await request('/api/admin/login',{username:'agente1',password:process.env.EAA_AGENTE1_PASSWORD},null);
  assert.equal(denied.status,401);
  assert.equal((await denied.json()).error,'Usuario o contraseña incorrectos');
  const inactive=await account('agente1');
  assert.equal(inactive.activo,false);
  assert.equal((await save(inactive,{activo:true})).status,200);
  assert.equal((await (await request('/api/admin/me',undefined,cookie)).json()).authenticated,false);
  const fresh=await login('agente1');
  assert.equal((await (await request('/api/admin/me',undefined,fresh)).json()).authenticated,true);
});

test('el cambio persistido por otro proceso invalida tokens y el alta concurrente no pisa metadatos',async()=>{
  const cookie=await login('agente3');
  await pool.query("update admin_usuarios set nombre='Vendedor ficticio' where username='agente3'");
  assert.equal((await (await request('/api/admin/me',undefined,cookie)).json()).authenticated,false);
  const current=await account('agente4');
  const responses=await Promise.all([save(current,{nombre:'Operador ficticio A'}),save(current,{nombre:'Operador ficticio B'})]);
  assert.deepEqual(responses.map(row=>row.status).sort(),[200,409]);
  const {rows:[count]}=await pool.query("select count(*)::int as n from eventos_administrativos where entidad='admin_usuario' and detalle->>'usuario'='agente4'");
  assert.equal(count.n,1);
  const result=await account('agente4');
  assert.equal(result.configurada,false);
  assert.equal((await request('/api/admin/login',{username:'agente4',password:'Intento ficticio'},null)).status,401);
});

test('si falla la auditoría se revierte el metadato junto con su cambio de estado',async()=>{
  const configured={usuario:'agente5',nombre:'Agente 5',perfil:'agencia',configurada:false};
  db.__test.setPool({...pool,async connect(){
    const client=await pool.connect();
    return {release:()=>client.release(),query(sql,params){
      if(sql.includes("values('admin_usuario'")) throw new Error('Auditoría ficticia indisponible');
      return client.query(sql,params);
    }};
  }});
  try {
    await assert.rejects(require('../lib/admin-users').save('agente5',{
      nombre:'Cuenta que debe revertirse',activo:false,version:(await account('agente5')).version
    },configured,'admin'),/Auditoría ficticia indisponible/);
  } finally {db.__test.setPool(pool);}
  const {rows:[count]}=await pool.query("select count(*)::int as n from admin_usuarios where username='agente5'");
  assert.equal(count.n,1);
  assert.equal((await account('agente5')).activo,true);
  assert.equal((await account('agente5')).nombre,'Agente 5');
});

test('sin token vigente ni en archivos estáticos se consulta el metadato de autenticación',async()=>{
  let reads=0;
  const query=pool.query.bind(pool);
  db.__test.setPool({...pool,query(sql,params){if(sql.includes('from admin_usuarios')) reads++;return query(sql,params);}});
  try {
    await request('/api/admin/me',undefined,null);
    await fetch(origin+'/api/admin/me',{headers:{Cookie:'eaa_admin_session=token-inexistente'}});
    assert.equal((await request('/assets/js/app.js',undefined,admin)).status,200);
    assert.equal(reads,0);
    await request('/api/admin/me');
    assert.equal(reads,1);
  } finally {db.__test.setPool(pool);}
});

test('la edición de Administración conserva el acceso con su clave y exige volver a ingresar',async()=>{
  const response=await save(await account('admin'),{nombre:'Administración ficticia'});
  assert.equal(response.status,200);
  assert.equal((await response.json()).sesion_revocada,true);
  assert.equal((await (await request('/api/admin/me')).json()).authenticated,false);
  admin=await login('admin');
  assert.equal((await account('admin')).activo,true);
});
