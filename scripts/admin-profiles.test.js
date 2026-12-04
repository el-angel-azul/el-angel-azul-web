const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-perfiles-admin-42',EAA_AGENTE1_PASSWORD:'Prueba-perfiles-agente1-42',
  EAA_AGENTE2_PASSWORD:'Prueba-perfiles-agente2-42',EAA_CAJA_USERS:'agente2',
  EAA_AGENTE3_PASSWORD:'Prueba-perfiles-agente3-42',EAA_VENTAS_USERS:'agente3'});
const db=require('../lib/db');
const users=require('../lib/admin-users');
const {createAppServer}=require('../server');
let pool,server,origin,admin;
async function request(route,input,cookie=admin) {
  return fetch(origin+route,{method:input===undefined?'GET':'POST',headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),
    ...(input===undefined?{}:{'Content-Type':'application/json'})},...(input===undefined?{}:{body:JSON.stringify(input)})});
}
async function login(username) {
  const response=await request('/api/admin/login',{username,password:process.env['EAA_'+username.toUpperCase()+'_PASSWORD']},null);
  assert.equal(response.status,200);
  return {cookie:response.headers.get('set-cookie').split(';')[0],session:await response.json()};
}
async function account(username) {
  return (await (await request('/api/admin/usuarios')).json()).cuentas.find(row=>row.usuario===username);
}
const save=(row,changes)=>request('/api/admin/usuarios/'+row.usuario,{nombre:row.nombre,activo:row.activo,version:row.version,...changes});
test.before(async()=>{
  pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('./helpers/postgres-local').crearPostgresLocal() : await require('./helpers/pglite-pool').crearPoolLocal();
  db.__test.setPool(pool);
  server=createAppServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  origin='http://127.0.0.1:'+server.address().port;
  admin=(await login('admin')).cookie;
});
test.after(async()=>{await new Promise(resolve=>server.close(resolve));await pool.close();});

test('los perfiles anteriores conservan el entorno y Administración no eleva agentes a administrador',async()=>{
  const cashier=await account('agente2');
  assert.equal(cashier.perfil,'caja');
  assert.equal(cashier.perfil_servidor,'caja');
  assert.equal(cashier.perfil_asignado,null);
  assert.equal(cashier.origen_perfil,'servidor');
  for(const perfil of ['admin','gerencia','',42,false,{}]) assert.equal((await save(cashier,{perfil})).status,400);
  assert.equal((await save(await account('admin'),{perfil:'caja'})).status,400);
  const {cookie}=await login('agente1');
  assert.equal((await request('/api/admin/usuarios/agente2',{...cashier,perfil:'vendedor'},cookie)).status,403);
});

test('asignar Vendedor revoca Caja y conecta el perfil efectivo con las oportunidades comerciales',async()=>{
  const previous=await account('agente2');
  const old=(await login('agente2')).cookie;
  assert.equal((await request('/api/admin/caja',undefined,old)).status,200);
  const response=await save(previous,{perfil:'vendedor'});
  assert.equal(response.status,200);
  const current=(await response.json()).cuenta;
  assert.equal(current.perfil,'vendedor');
  assert.equal(current.perfil_servidor,'caja');
  assert.equal(current.perfil_asignado,'vendedor');
  assert.equal(current.origen_perfil,'panel');
  assert.equal((await request('/api/admin/caja',undefined,old)).status,401);
  const seller=await login('agente2');
  assert.equal(seller.session.role,'vendedor');
  assert.equal((await request('/api/admin/caja',undefined,seller.cookie)).status,403);
  assert.equal((await request('/api/admin/comercial',undefined,seller.cookie)).status,200);
  const available=await (await request('/api/admin/comercial')).json();
  assert.ok(available.vendedores.includes('agente2'));
  const {rows:[school]}=await pool.query("insert into colegios(nombre) values('Colegio ficticio por perfil') returning id");
  const input={id:randomUUID(),colegioId:school.id,titulo:'Oportunidad del nuevo vendedor',detalle:'Contacto ficticio por asignación de perfil',vendedor:'agente2'};
  assert.equal((await request('/api/admin/comercial',input)).status,201);
  const own=await (await request('/api/admin/comercial/'+input.id,undefined,seller.cookie)).json();
  assert.equal(own.oportunidad.vendedor,'agente2');
  assert.equal((await save(previous,{perfil:'operaciones'})).status,409);
  const status=await (await request('/api/admin/estado-sistema')).json();
  assert.deepEqual(status.cuentas.find(row=>row.usuario==='agente2'),{
    usuario:'agente2',perfil:'vendedor',origen_perfil:'panel',habilitada:true
  });
  const {rows:[event]}=await pool.query("select detalle from eventos_administrativos where entidad='admin_usuario' order by id desc limit 1");
  assert.deepEqual(event.detalle,{usuario:'agente2',campos:['perfil'],activo:true,
    perfil_anterior:'caja',perfil_nuevo:'vendedor',origen_perfil:'panel'});
  const audit=await (await request('/api/admin/auditoria')).json();
  assert.ok(audit.eventos.some(event=>event.resumen==='agente2 · Perfil: caja → vendedor'));

  assert.equal((await save(current,{activo:false})).status,200);
  assert.equal((await request('/api/admin/comercial',undefined,seller.cookie)).status,401);
  const inactive=await (await request('/api/admin/comercial')).json();
  assert.equal(inactive.vendedores.includes('agente2'),false);
  assert.equal((await request('/api/admin/comercial/'+input.id)).status,200);
  assert.equal((await request('/api/admin/comercial',{...input,id:randomUUID()})).status,400);
  assert.equal((await save(await account('agente4'),{perfil:'vendedor'})).status,200);
  assert.equal((await (await request('/api/admin/comercial')).json()).vendedores.includes('agente4'),false);
});

test('omitir perfil conserva la asignación y quitarla recupera el rol del entorno con una sesión nueva',async()=>{
  const inactive=await account('agente2');
  const response=await save(inactive,{nombre:'Vendedor conservado',activo:true});
  assert.equal(response.status,200);
  assert.equal((await response.json()).cuenta.perfil_asignado,'vendedor');
  const seller=await login('agente2');
  const current=await account('agente2');
  const reset=await save(current,{perfil:null});
  assert.equal(reset.status,200);
  const result=(await reset.json()).cuenta;
  assert.equal(result.perfil,'caja');
  assert.equal(result.perfil_asignado,null);
  assert.equal(result.origen_perfil,'servidor');
  assert.equal((await request('/api/admin/comercial',undefined,seller.cookie)).status,401);
  const cashier=await login('agente2');
  assert.equal(cashier.session.role,'caja');
  assert.equal((await request('/api/admin/caja',undefined,cashier.cookie)).status,200);
  assert.equal((await request('/api/admin/comercial',undefined,cashier.cookie)).status,403);
  assert.equal((await (await request('/api/admin/comercial')).json()).vendedores.includes('agente2'),false);
});

test('un cambio de perfil persistido fuera del servidor de la sesión invalida su acceso',async()=>{
  const original=await account('agente2');
  const cashier=await login('agente2');
  assert.equal((await request('/api/admin/caja',undefined,cashier.cookie)).status,200);
  const configured={usuario:'agente2',nombre:original.nombre,perfil:'caja',configurada:true};
  const changed=await users.save('agente2',{
    nombre:original.nombre,activo:true,perfil:'vendedor',version:original.version
  },configured,'admin');
  try {
    assert.equal((await request('/api/admin/caja',undefined,cashier.cookie)).status,401);
    const seller=await login('agente2');
    assert.equal((await request('/api/admin/comercial',undefined,seller.cookie)).status,200);
    assert.equal((await request('/api/admin/caja',undefined,seller.cookie)).status,403);
  } finally {
    await users.save('agente2',{
      nombre:original.nombre,activo:true,perfil:null,version:changed.cuenta.version
    },configured,'admin');
  }
});

test('la migración preserva metadatos previos y el esquema anterior permite ingresar con el perfil del servidor',async()=>{
  const prior=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('./helpers/postgres-local').crearPostgresLocal({hasta:72}) : await require('./helpers/pglite-pool').crearPoolLocal();
  try {
    if(process.env.EAA_TEST_POSTGRES_LOCAL!=='1') {
      await prior.query('alter table admin_usuarios drop column perfil_asignado');
    }
    db.__test.setPool(prior);
    await prior.query("insert into admin_usuarios(username,nombre,rol,activo) values('agente2','Caja anterior','agencia',true)");
    const configured={usuario:'agente2',nombre:'Agente 2',perfil:'caja',configurada:true};
    const row=await users.read('agente2',configured);
    assert.equal(row.perfil,'caja');
    assert.equal(row.nombre,'Caja anterior');
    assert.equal(row.origen_perfil,'servidor');
    const loginResponse=await login('agente2');
    assert.equal(loginResponse.session.role,'caja');
    const changed=await users.save('agente2',{nombre:'Caja anterior corregida',activo:true,version:row.version},configured,'admin');
    await assert.rejects(users.save('agente2',{nombre:changed.cuenta.nombre,activo:true,version:changed.cuenta.version,perfil:'vendedor'},configured,'admin'),error=>error.statusCode===503);
    const before=await prior.query('select username,nombre,rol,activo,updated_at::text as version from admin_usuarios order by username');
    if(prior.migrate) await prior.migrate();
    else {
      const migration=require('node:fs').readFileSync(require('node:path').join(__dirname,'../supabase/migrations/0073_perfiles_administrativos.sql'),'utf8');
      for(const statement of migration.split(';').filter(value=>value.trim())) await prior.query(statement);
    }
    assert.deepEqual((await prior.query('select username,nombre,rol,activo,updated_at::text as version from admin_usuarios order by username')).rows,before.rows);
    assert.equal((await users.read('agente2',configured)).perfil,'caja');
    const assigned=await users.save('agente2',{nombre:changed.cuenta.nombre,activo:true,version:changed.cuenta.version,perfil:'vendedor'},configured,'admin');
    assert.equal(assigned.cuenta.perfil,'vendedor');
    await assert.rejects(prior.query("update admin_usuarios set perfil_asignado='admin' where username='agente2'"),{code:'23514'});
    await assert.rejects(prior.query("update admin_usuarios set perfil_asignado='caja' where username='admin'"),{code:'23514'});
    if(process.env.EAA_TEST_POSTGRES_LOCAL==='1') {
      const client=await prior.connect();
      try {
        await client.query('begin');
        for(const role of ['eaa_prueba_anon','eaa_prueba_authenticated']) {
          await client.query(`create role ${role} nologin`);
          await client.query(`grant select, update on admin_usuarios to ${role}`);
          await client.query(`set local role ${role}`);
          assert.deepEqual((await client.query('select username,perfil_asignado from admin_usuarios')).rows,[]);
          const update=await client.query("update admin_usuarios set perfil_asignado='operaciones' where username='agente2'");
          assert.equal(update.rowCount,0);
          await client.query('reset role');
        }
      } finally {
        await client.query('rollback');
        client.release();
      }
      assert.equal((await users.read('agente2',configured)).perfil,'vendedor');
    }
  } finally {db.__test.setPool(pool);await prior.close();}
});
