const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-lista-admin-42',EAA_AGENTE3_PASSWORD:'Prueba-lista-caja-42',EAA_AGENTE4_PASSWORD:'Prueba-lista-operaciones-42',
  EAA_CAJA_USERS:'agente3',EAA_OPERACIONES_USERS:'agente4'});
const db=require('../lib/db'),{crearPoolLocal}=require('./helpers/pglite-pool'),{seedStudentDemo}=require('./helpers/demo-estudiantil');
const {createAppServer}=require('../server');
let pool,server,base,departure,path;const sessions={};
async function login(username,password){
  const response=await fetch(base+'/api/admin/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({username,password})});
  assert.equal(response.status,200,username);
  return response.headers.get('set-cookie').split(';')[0];
}
const call=(session,body)=>fetch(base+path,{method:body?'POST':'GET',headers:{Origin:base,Cookie:sessions[session],...(body?{'Content-Type':'application/json'}:{})},
  ...(body?{body:JSON.stringify(body)}:{})});
const authorize=(session,extra)=>call(session,{id:crypto.randomUUID(),revision:0,confirmada:true,observaciones:'',...extra});

test.before(async()=>{
  pool=await crearPoolLocal();db.__test.setPool(pool);
  await seedStudentDemo(pool,{withDeparture:true});
  ({rows:[departure]}=await pool.query('select id from contingentes'));
  path='/api/admin/academico/contingentes/'+departure.id+'/lista';
  server=createAppServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;
  sessions.admin=await login('admin',process.env.EAA_ADMIN_PASSWORD);
  sessions.caja=await login('agente3',process.env.EAA_AGENTE3_PASSWORD);
  sessions.operaciones=await login('agente4',process.env.EAA_AGENTE4_PASSWORD);
});
test.after(async()=>{if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});

test('la lista de la salida se autoriza con su foto, sus pendientes y quién la autorizó',async()=>{
  const before=await (await call('operaciones')).json();
  assert.equal(before.autorizacion,null);
  assert.equal(before.vigente,null);
  const active=(await pool.query("select id from pasajeros where contingente_id=$1 and estado='activo' order by id",[departure.id])).rows.map(row=>row.id);
  assert.ok(active.length>0);
  assert.deepEqual(before.actuales.map(row=>row.id).sort(),active);
  const pending=before.actuales.filter(row=>row.control!=='sin_bloqueo_registrado').length;
  assert.ok(pending>0,'la demo tiene pasajeros con pendientes');

  assert.equal((await authorize('operaciones',{confirmada:false})).status,400);
  const missing=await authorize('operaciones');
  assert.equal(missing.status,400);
  assert.match((await missing.json()).error,/observación/);
  const [first,second]=await Promise.all([authorize('operaciones',{observaciones:'Pendientes revisados con Administración'}),
    authorize('admin',{observaciones:'Otra autorización simultánea'})]);
  assert.deepEqual([first.status,second.status].sort(),[201,409]);
  const after=await (await call('admin')).json();
  assert.equal(after.autorizacion.revision,1);
  assert.equal(after.autorizacion.pendientes,pending);
  assert.deepEqual(after.autorizacion.pasajeros.map(row=>row.id).sort(),active);
  assert.ok(['admin','agente4'].includes(after.autorizacion.actor));
  assert.equal(after.vigente,true);
});

test('reintentar con el mismo id no duplica y un cambio en la lista la deja desactualizada',async()=>{
  const id=crypto.randomUUID(),body={id,revision:1,confirmada:true,observaciones:'Revisión posterior a la reunión'};
  assert.equal((await call('admin',body)).status,201);
  const again=await call('admin',body);
  assert.equal(again.status,200);
  assert.equal((await again.json()).autorizacion.revision,2);
  const {rows:[pax]}=await pool.query("select id from pasajeros where contingente_id=$1 and estado='activo' limit 1",[departure.id]);
  // Las bajas solo se ejecutan desde su circuito; sacar al pasajero de la salida también cambia la lista.
  await pool.query('update pasajeros set contingente_id=null where id=$1',[pax.id]);
  const current=await (await call('operaciones')).json();
  assert.equal(current.vigente,false);
  assert.ok(!current.actuales.some(row=>row.id===pax.id));
});

test('solo Operaciones, agencia y Administración acceden; la historia es permanente',async()=>{
  assert.equal((await call('caja')).status,403);
  assert.equal((await authorize('caja',{observaciones:'Sin permiso'})).status,403);
  const cross=await fetch(base+path,{method:'POST',headers:{Origin:'http://otro.example',Cookie:sessions.admin,'Content-Type':'application/json'},body:'{}'});
  assert.equal(cross.status,403);
  await assert.rejects(pool.query("update autorizaciones_lista_contingente set observaciones='editada'"),/historial/);
  assert.equal((await pool.query("select relrowsecurity from pg_class where relname='autorizaciones_lista_contingente'")).rows[0].relrowsecurity,true);
  assert.equal((await fetch(base+'/api/admin/academico/contingentes/no-es-uuid/lista',{headers:{Origin:base,Cookie:sessions.admin}})).status,400);
});
