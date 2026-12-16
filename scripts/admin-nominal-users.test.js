const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
 EAA_ADMIN_PASSWORD:'Ficticia-nominal-bootstrap-42'});
const db=require('../lib/db');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const createPool=options=>process.env.EAA_TEST_POSTGRES_LOCAL==='1'?require('./helpers/postgres-local').crearPostgresLocal(options):crearPoolLocal(options);
const {createAppServer}=require('../server');
let pool,server,origin,bootstrap,admin_uno,atencion_dos,turismo_uno;
const dummy='Ficticia-nominal-aislada-42';
const api=async(path,body,cookie=bootstrap)=>fetch(origin+path,{method:body===undefined?'GET':'POST',
 headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},
 ...(body===undefined?{}:{body:JSON.stringify(body)})});
async function login(username,password=dummy){const response=await api('/api/admin/login',{username,password},null);
 return {response,cookie:response.headers.get('set-cookie')?.split(';')[0],data:await response.json()};}
async function account(username,cookie=bootstrap){return (await (await api('/api/admin/usuarios',undefined,cookie)).json()).cuentas.find(row=>row.usuario===username);}
async function create(username,nombre,perfil){process.env['EAA_USUARIO_'+username.toUpperCase()+'_PASSWORD']=dummy;
 const response=await api('/api/admin/usuarios',{id:randomUUID(),username,nombre,perfil,version:null});
 assert.equal(response.status,201);return (await response.json()).cuenta;}
async function save(username,changes,cookie=bootstrap){const row=await account(username,cookie);
 return api('/api/admin/usuarios/'+username,{nombre:row.nombre,activo:row.activo,version:row.version,...changes},cookie);}
// keepAliveTimeout alto: el test de 0079/0080 tarda más de 5 s y fetch reusaría un socket ya cerrado (ECONNRESET).
test.before(async()=>{pool=await createPool();db.__test.setPool(pool);server=createAppServer();server.keepAliveTimeout=60000;
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port;
 bootstrap=(await login('admin',process.env.EAA_ADMIN_PASSWORD)).cookie;});
test.after(async()=>{await new Promise(resolve=>server.close(resolve));await pool.close();});

test('0079/0080 conservan oportunidades anteriores desde 0078 y sus identidades',async()=>{
 const prior=await createPool({hasta:78});
 try{const school=randomUUID(),opportunity=randomUUID();
 await prior.query("insert into colegios(id,nombre) values($1,'Colegio ficticio anterior')",[school]);
 await prior.query("insert into admin_usuarios(username,nombre,rol,activo,perfil_asignado) values('agente1','Identidad anterior conservada','agencia',false,'atencion')");
 const before=(await prior.query("select * from admin_usuarios where username='agente1'")).rows[0];
 await prior.query("insert into oportunidades_estudiantiles(id,colegio_id,titulo,vendedor) values($1,$2,'Oportunidad anterior','agente1')",[opportunity,school]);
 await prior.migrate(80);
 assert.deepEqual((await prior.query("select * from admin_usuarios where username='agente1'")).rows[0],before);
 assert.equal((await prior.query('select vendedor from oportunidades_estudiantiles where id=$1',[opportunity])).rows[0].vendedor,'agente1');
 await prior.query("update admin_usuarios set activo=false where username='agente1'");
 await prior.query("update oportunidades_estudiantiles set titulo='Historial conservado' where id=$1",[opportunity]);
 await assert.rejects(prior.query("update oportunidades_estudiantiles set vendedor='inexistente' where id=$1",[opportunity]),{code:'23503'});
 await assert.rejects(prior.query("delete from admin_usuarios where username='agente1'"),error=>['23503','23001'].includes(error.code));
 assert.equal((await prior.query("select count(*)::int as n from admin_usuarios where provisionada")).rows[0].n,0);
 }finally{await prior.close();}
});

test('un administrador nominal entra a Configuración y crea oportunidades con usuarios personales activos',async()=>{
 await create('admin_uno','Administrador Uno','admin');admin_uno=(await login('admin_uno')).cookie;
 assert.equal((await api('/api/admin/usuarios',undefined,admin_uno)).status,200);
 const school=randomUUID();await pool.query("insert into colegios(id,nombre) values($1,'Colegio ficticio nominal')",[school]);
 const response=await api('/api/admin/comercial',{id:randomUUID(),colegioId:school,titulo:'Grupo ficticio nominal',detalle:'Primer contacto ficticio.',vendedor:'admin_uno'},admin_uno);
 assert.equal(response.status,201);
 const list=await (await api('/api/admin/comercial',undefined,admin_uno)).json();assert.equal(list.nombresUsuarios.admin_uno,'Administrador Uno');
 assert.equal(list.rows[0].vendedor,'admin_uno');
 assert.equal((await api('/api/admin/comercial/reportes?vendedor=admin_uno',undefined,admin_uno)).status,200);
 assert.equal((await api('/api/admin/atencion/contratos/listado?vendedor=admin_uno',undefined,admin_uno)).status,200);
 const event=(await pool.query("select actor_username,detalle from eventos_administrativos where accion='provisionar' and detalle->>'usuario'='admin_uno'")).rows[0];
 assert.equal(event.detalle.perfil,'admin');assert.equal(event.actor_username,'admin');
});

test('las otras cuatro cuentas personales tienen acceso total y se pueden retirar sin borrar su historial',async()=>{
 for(const [username,nombre] of [['admin_dos','Administrador Dos'],['admin_tres','Administrador Tres'],['admin_cuatro','Administrador Cuatro'],['admin_cinco','Administrador Cinco']]){
  await create(username,nombre,'admin');const session=await login(username);
  assert.equal(session.response.status,200);assert.equal(session.data.role,'admin');
  assert.equal((await api('/api/admin/usuarios',undefined,session.cookie)).status,200);
  assert.equal((await save(username,{activo:false},admin_uno)).status,200);
  assert.equal((await login(username)).response.status,401);
 }
});

test('Atención y Atención/Turismo mantienen sus áreas sin Caja, Configuración ni elevación de permisos',async()=>{
 await create('atencion_dos','Atención Dos','atencion');atencion_dos=(await login('atencion_dos')).cookie;
 await create('turismo_uno','Turismo Uno','atencion_turismo');turismo_uno=(await login('turismo_uno')).cookie;
 await create('atencion_uno','Atención Uno','atencion');const atencion_uno=(await login('atencion_uno')).cookie;
 await create('turismo_dos','Turismo Dos','atencion_turismo');const turismo_dos=(await login('turismo_dos')).cookie;
 for(const cookie of [atencion_dos,turismo_uno,atencion_uno,turismo_dos]){
  assert.equal((await api('/api/admin/atencion/inicio',undefined,cookie)).status,200);
  for(const path of ['/api/admin/usuarios','/api/admin/caja','/api/admin/finanzas/cartera','/api/admin/comercial','/api/google-sheets?sheet=CONFIG'])
   assert.equal((await api(path,undefined,cookie)).status,403,path);
  assert.equal((await api('/api/admin/usuarios',{id:randomUUID(),username:'ilegitimo',nombre:'Intento ficticio',perfil:'admin',version:null},cookie)).status,403);
  const row=await account('atencion_dos');
  assert.equal((await api('/api/admin/usuarios/atencion_dos',{nombre:row.nombre,activo:true,version:row.version,perfil:'admin'},cookie)).status,403);
 }
 assert.equal((await api('/api/admin/turismo/reservas',undefined,atencion_dos)).status,403);
 for(const path of ['/api/admin/turismo/reservas','/api/admin/turismo/proveedores','/api/admin/turismo/inicio','/api/google-sheets?sheet=TURISMO'])
  assert.equal((await api(path,undefined,turismo_uno)).status,200,path);
 assert.equal((await api('/api/google-sheets',{sheet:'COLEGIOS',rows:[]},turismo_uno)).status,403);
});

test('solo Administración promueve y el cambio queda auditado, revocando la sesión previa',async()=>{
 assert.equal((await save('atencion_dos',{perfil:'admin'},admin_uno)).status,200);
 assert.equal((await (await api('/api/admin/me',undefined,atencion_dos)).json()).authenticated,false);
 const event=(await pool.query("select actor_username,detalle from eventos_administrativos where entidad='admin_usuario' and detalle->>'usuario'='atencion_dos' order by id desc limit 1")).rows[0];
 assert.equal(event.actor_username,'admin_uno');assert.equal(event.detalle.perfil_anterior,'atencion');assert.equal(event.detalle.perfil_nuevo,'admin');
 assert.equal((await save('atencion_dos',{perfil:'atencion'},admin_uno)).status,200);
});

test('deshabilitar conserva la identidad y evita login y nuevas asignaciones',async()=>{
 assert.equal((await save('turismo_uno',{activo:false},admin_uno)).status,200);
 assert.equal((await login('turismo_uno')).response.status,401);
 assert.equal((await (await api('/api/admin/me',undefined,turismo_uno)).json()).authenticated,false);
 const school=(await pool.query('select id from colegios limit 1')).rows[0].id;
 assert.equal((await api('/api/admin/comercial',{id:randomUUID(),colegioId:school,titulo:'Asignación no permitida',detalle:'Prueba ficticia.',vendedor:'turismo_uno'},admin_uno)).status,400);
 assert.equal((await account('turismo_uno',admin_uno)).activo,false);
});

test('admin se retira sin borrado solo después de habilitar un reemplazo; no permite dejar el panel sin administrador',async()=>{
 assert.equal((await save('admin',{activo:false},admin_uno)).status,200);
 assert.equal((await login('admin',process.env.EAA_ADMIN_PASSWORD)).response.status,401);
 assert.equal((await api('/api/admin/usuarios',undefined,admin_uno)).status,200);
 assert.equal((await save('admin_uno',{activo:false},admin_uno)).status,409);
 assert.equal((await save('admin_uno',{perfil:'atencion'},admin_uno)).status,409);
 assert.equal((await pool.query("select count(*)::int as n from admin_usuarios where username='admin'")).rows[0].n,1);
});

// Dos decisiones concurrentes tampoco pueden retirar el último acceso total.
test('el retiro simultáneo de los dos administradores conserva un acceso habilitado',async()=>{
 assert.equal((await save('admin_dos',{activo:true},admin_uno)).status,200);
 const admin_dos=(await login('admin_dos')).cookie;
 const h=await account('admin_uno',admin_uno),e=await account('admin_dos',admin_dos);
 const responses=await Promise.all([
  api('/api/admin/usuarios/admin_uno',{nombre:h.nombre,activo:false,version:h.version},admin_uno),
  api('/api/admin/usuarios/admin_dos',{nombre:e.nombre,activo:false,version:e.version},admin_dos)
 ]);
 assert.deepEqual(responses.map(response=>response.status).sort(),[200,409]);
 assert.equal((await pool.query("select count(*)::int as n from admin_usuarios where activo and perfil_asignado='admin'")).rows[0].n,1);
});
