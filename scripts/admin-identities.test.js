const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-identidades-admin-42',EAA_AGENTE1_PASSWORD:'Prueba-identidades-agente1-42'});
const db=require('../lib/db');
const users=require('../lib/admin-users');
const {createAppServer}=require('../server');
let pool,server,origin,admin,created;
const original={id:randomUUID(),username:'caja_nueva',nombre:'Caja ficticia nueva',perfil:'caja',version:null};
const variable=users.credentialName(original.username);
const dummy='Prueba-identidad-local-42';
async function request(route,input,cookie=admin,source=origin) {
  return fetch(origin+route,{method:input===undefined?'GET':'POST',headers:{Origin:source,...(cookie?{Cookie:cookie}:{}),
    ...(input===undefined?{}:{'Content-Type':'application/json'})},...(input===undefined?{}:{body:JSON.stringify(input)})});
}
async function login(username,password) {
  const response=await request('/api/admin/login',{username,password},null);
  return {response,cookie:response.headers.get('set-cookie')?.split(';')[0],data:await response.json()};
}
async function accounts() {return (await (await request('/api/admin/usuarios')).json()).cuentas;}
async function account(username) {return (await accounts()).find(row=>row.usuario===username);}
const save=(row,changes)=>request('/api/admin/usuarios/'+row.usuario,{nombre:row.nombre,activo:row.activo,version:row.version,...changes});
test.before(async()=>{
  delete process.env[variable];
  pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('./helpers/postgres-local').crearPostgresLocal() : await require('./helpers/pglite-pool').crearPoolLocal();
  db.__test.setPool(pool);
  server=createAppServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  origin='http://127.0.0.1:'+server.address().port;
  admin=(await login('admin',process.env.EAA_ADMIN_PASSWORD)).cookie;
});
test.after(async()=>{delete process.env[variable];delete process.env.EAA_USUARIO_SIN_IDENTIDAD_PASSWORD;
  await new Promise(resolve=>server.close(resolve));await pool.close();});

test('el alta exige Administración, origen, usuario estable y perfil existente, con las cuentas previas reservadas',async()=>{
  assert.equal((await request('/api/admin/usuarios',original,null)).status,401);
  const agent=await login('agente1',process.env.EAA_AGENTE1_PASSWORD);
  assert.equal((await request('/api/admin/usuarios',original,agent.cookie)).status,403);
  assert.equal((await request('/api/admin/usuarios',original,admin,'https://otro.invalid')).status,403);
  for(const username of ['admin','agencia','agente1','agente5','ab','Nombre','con-guion','con espacio','a'.repeat(33),'__proto__']) {
    assert.equal((await request('/api/admin/usuarios',{...original,username})).status,400,username);
  }
  for(const changes of [{perfil:'admin'},{perfil:null},{perfil:'gerencia'},{version:'otra'},
    {nombre:''},{nombre:'x'.repeat(121)},{id:'inválido'},
    {credencial_env:'EAA_ADMIN_PASSWORD'},{password:dummy}]) {
    assert.equal((await request('/api/admin/usuarios',{...original,...changes})).status,400);
  }
  assert.equal((await accounts()).length,6);
  assert.equal((await accounts()).some(row=>row.usuario==='agencia'),false);
});

test('el alta crea una identidad sin clave y solo publica el nombre de la variable determinista',async()=>{
  const response=await request('/api/admin/usuarios',original);
  assert.equal(response.status,201);
  const result=await response.json();
  assert.equal(result.creada,true);
  created=result.cuenta;
  assert.equal(created.usuario,original.username);
  assert.equal(created.perfil,'caja');
  assert.equal(created.activo,true);
  assert.equal(created.configurada,false);
  assert.equal(created.provisionada,true);
  assert.equal(created.credencial_env,'EAA_USUARIO_CAJA_NUEVA_PASSWORD');
  assert.equal(created.perfil_servidor,null);
  assert.equal(created.origen_perfil,'panel');
  assert.equal((await login(original.username,dummy)).response.status,401);
  process.env.EAA_USUARIO_SIN_IDENTIDAD_PASSWORD=dummy;
  assert.equal((await login('sin_identidad',dummy)).response.status,401);
  assert.equal((await login('agencia',dummy)).response.status,401);
  assert.equal((await accounts()).length,7);
  assert.doesNotMatch(JSON.stringify(await accounts()),new RegExp(dummy));
  const {rows:[row]}=await pool.query('select credencial_env,provisionada,alta_id from admin_usuarios where username=$1',[original.username]);
  assert.deepEqual(row,{credencial_env:variable,provisionada:true,alta_id:original.id});
});

test('la clave de prueba solo en el entorno habilita el perfil y las ediciones revocan la sesión',async()=>{
  process.env[variable]=dummy;
  const session=await login(original.username,dummy);
  assert.equal(session.response.status,200);
  assert.equal(session.data.role,'caja');
  assert.equal((await request('/api/admin/caja',undefined,session.cookie)).status,200);
  assert.equal((await request('/api/admin/comercial',undefined,session.cookie)).status,403);
  const metadata=await account(original.username);
  assert.equal(metadata.configurada,true);
  assert.equal((await save(metadata,{perfil:null})).status,400);
  assert.equal((await save(metadata,{perfil:'admin'})).status,400);
  const response=await save(metadata,{nombre:'Vendedor ficticio actualizado',perfil:'vendedor'});
  assert.equal(response.status,200);
  assert.equal((await request('/api/admin/caja',undefined,session.cookie)).status,401);
  const seller=await login(original.username,dummy);
  assert.equal(seller.data.role,'vendedor');
  assert.equal((await request('/api/admin/comercial',undefined,seller.cookie)).status,200);
  const commercial=await (await request('/api/admin/comercial')).json();
  assert.ok(commercial.vendedores.includes(original.username));
  const system=await (await request('/api/admin/estado-sistema')).json();
  assert.ok(system.cuentas.some(row=>row.usuario===original.username && row.perfil==='vendedor' && row.habilitada));
  const latest=await account(original.username);
  assert.equal((await save(latest,{activo:false})).status,200);
  assert.equal((await request('/api/admin/comercial',undefined,seller.cookie)).status,401);
  assert.equal((await login(original.username,dummy)).response.status,401);
  assert.equal((await (await request('/api/admin/comercial')).json()).vendedores.includes(original.username),false);
});

test('repetir el alta recupera el estado actual sin pisar ediciones y una solicitud incompatible devuelve 409',async()=>{
  const response=await request('/api/admin/usuarios',{...original,id:original.id.toUpperCase()});
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(result.creada,false);
  assert.equal(result.cuenta.nombre,'Vendedor ficticio actualizado');
  assert.equal(result.cuenta.perfil,'vendedor');
  assert.equal(result.cuenta.activo,false);
  assert.equal((await request('/api/admin/usuarios',{...original,nombre:'Otro contenido'})).status,409);
  assert.equal((await request('/api/admin/usuarios',{...original,id:randomUUID()})).status,409);
  assert.equal((await request('/api/admin/usuarios',{...original,username:'otro_usuario'})).status,409);
  const {rows:[count]}=await pool.query("select count(*)::int as n from eventos_administrativos where entidad='admin_usuario' and accion='provisionar' and detalle->>'usuario'=$1",[original.username]);
  assert.equal(count.n,1);
  const {rows}=await pool.query('select detalle from eventos_administrativos');
  assert.doesNotMatch(JSON.stringify(rows),new RegExp(dummy));
  assert.doesNotMatch(JSON.stringify(rows),/alta_firma|credencial_env|password/);
});

test('altas simultáneas conservan una identidad y las solicitudes con otro identificador no la reemplazan',async()=>{
  const input={...original,id:randomUUID(),username:'operador_nuevo',nombre:'Operador ficticio'};
  const responses=await Promise.all([request('/api/admin/usuarios',input),request('/api/admin/usuarios',input)]);
  assert.deepEqual(responses.map(row=>row.status).sort(),[200,201]);
  const different=await Promise.all([request('/api/admin/usuarios',{...input,id:randomUUID()}),request('/api/admin/usuarios',{...input,id:randomUUID()})]);
  assert.deepEqual(different.map(row=>row.status),[409,409]);
  const competing={...original,username:'otra_caja'};
  const competingResponses=await Promise.all([
    request('/api/admin/usuarios',{...competing,id:randomUUID()}),
    request('/api/admin/usuarios',{...competing,id:randomUUID()})
  ]);
  assert.deepEqual(competingResponses.map(row=>row.status).sort(),[201,409]);
  const {rows:[count]}=await pool.query("select count(*)::int as n from admin_usuarios where username=$1",[input.username]);
  assert.equal(count.n,1);
  await assert.rejects(pool.query("update admin_usuarios set username='otro_nombre' where username=$1",[input.username]),{code:'23514'});
  await assert.rejects(pool.query('delete from admin_usuarios where username=$1',[input.username]),{code:'23514'});
  await assert.rejects(pool.query("update admin_usuarios set perfil_asignado='admin' where username=$1",[input.username]),{code:'23514'});
});

test('si falla la auditoría el alta y su solicitud se revierten juntas',async()=>{
  db.__test.setPool({...pool,async connect(){
    const client=await pool.connect();
    return {release:()=>client.release(),query(sql,params){
      if(sql.includes("values('admin_usuario'")) throw new Error('Auditoría ficticia indisponible');
      return client.query(sql,params);
    }};
  }});
  try {
    await assert.rejects(users.create({...original,id:randomUUID(),username:'alta_revertida'},'admin'),/Auditoría ficticia indisponible/);
  } finally {db.__test.setPool(pool);}
  assert.equal((await account('alta_revertida')),undefined);
});


test('sin 0074 conserva seis cuentas y la migración habilita altas sin alterar los metadatos anteriores',async()=>{
  let prior;
  if(process.env.EAA_TEST_POSTGRES_LOCAL==='1') {
    prior=await require('./helpers/postgres-local').crearPostgresLocal({hasta:73});
  } else {
    const {PGlite}=await import('@electric-sql/pglite');
    const pg=new PGlite();
    await pg.exec('create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[])');
    const fs=require('node:fs');
    const path=require('node:path');
    const directory=path.join(__dirname,'../supabase/migrations');
    for(const file of fs.readdirSync(directory).filter(file=>file.endsWith('.sql')&&Number(file.split('_')[0])<=73).sort()) {
      await pg.exec(fs.readFileSync(path.join(directory,file),'utf8').replace(/create extension[^;]*;/gi,''));
    }
    const client={query:(sql,params)=>pg.query(sql,params),release(){}};
    prior={query:client.query,connect:async()=>client,close:()=>pg.close(),
      migrate:()=>pg.exec(fs.readFileSync(path.join(directory,'0074_identidades_administrativas.sql'),'utf8'))};
  }
  try {
    db.__test.setPool(prior);
    admin=(await login('admin',process.env.EAA_ADMIN_PASSWORD)).cookie;
    await prior.query("insert into admin_usuarios(username,nombre,rol,activo,perfil_asignado) values('agente1','Agente anterior','agencia',true,'atencion')");
    const previous=await login('agente1',process.env.EAA_AGENTE1_PASSWORD);
    assert.equal(previous.data.role,'atencion');
    assert.equal((await accounts()).length,6);
    assert.equal((await account('agencia')),undefined);
    const input={...original,id:randomUUID(),username:'cuenta_migrada'};
    const unavailable=await request('/api/admin/usuarios',input);
    assert.equal(unavailable.status,503);
    assert.match((await unavailable.json()).error,/migración de identidades/);
    const before=await prior.query('select username,nombre,rol,activo,perfil_asignado,updated_at::text as version from admin_usuarios order by username');
    await prior.migrate();
    assert.deepEqual((await prior.query('select username,nombre,rol,activo,perfil_asignado,updated_at::text as version from admin_usuarios order by username')).rows,before.rows);
    assert.equal((await (await request('/api/admin/me',undefined,previous.cookie)).json()).authenticated,true);
    assert.equal((await accounts()).length,6);
    assert.equal((await request('/api/admin/usuarios',input)).status,201);
    assert.equal((await accounts()).length,7);
    assert.equal((await account(input.username)).configurada,false);
  } finally {
    db.__test.setPool(pool);
    await prior.close();
    admin=(await login('admin',process.env.EAA_ADMIN_PASSWORD)).cookie;
  }
});
