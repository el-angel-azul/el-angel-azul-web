const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-reenvio-admin-42',EAA_AGENTE1_PASSWORD:'Prueba-reenvio-atencion-42',EAA_ATENCION_USERS:'agente1',
  EAA_AGENTE2_PASSWORD:'Prueba-reenvio-caja-42',EAA_CAJA_USERS:'agente2',
  EAA_AGENTE3_PASSWORD:'Prueba-reenvio-vendedor-42',EAA_VENTAS_USERS:'agente3',
  EAA_AGENTE4_PASSWORD:'Prueba-reenvio-operaciones-42',EAA_OPERACIONES_USERS:'agente4',
  EAA_AGENTE5_PASSWORD:'Prueba-reenvio-agencia-42',EAA_EMAIL_FROM:'El Ángel Azul <pruebas@example.invalid>'});
const db=require('../lib/db');
const email=require('../lib/email');
const fixture=require('./helpers/ficha-ficticia');
const originalConfigured=email.correoConfigurado;
const originalSend=email.enviarCorreoFicha;
let enabled=false;
let calls=[];
let delivered=new Map();
async function provider(fila,pdf,{idempotencyKey}) {
  const hash=createHash('sha256').update(JSON.stringify(email.armarCorreoFicha(fila,pdf))).digest('hex');
  calls.push({idempotencyKey,hash});
  if(delivered.has(idempotencyKey)) assert.equal(delivered.get(idempotencyKey),hash,'El reintento debe usar el mismo contenido.');
  else delivered.set(idempotencyKey,hash);
  return 'envio-ficticio';
}
let transport=provider;
email.correoConfigurado=()=>enabled;
email.enviarCorreoFicha=(...args)=>transport(...args);
const {createAppServer}=require('../server');
let pool,server,origin,admin,agency,fichaId,otherFicha,schoolId;
async function request(path,input,cookie=admin,source=origin,signal) {
  return fetch(origin+path,{method:input===undefined?'GET':'POST',headers:{Origin:source,...(cookie?{Cookie:cookie}:{}),
    ...(input===undefined?{}:{'Content-Type':'application/json'})},...(input===undefined?{}:{body:JSON.stringify(input)}),signal});
}
const endpoint=id=>'/api/admin/fichas/'+id+'/reenviar-correo';
const resend=(id= randomUUID(),cookie=admin,record=fichaId)=>request(endpoint(record),{id},cookie);
async function login(username) {
  const response=await request('/api/admin/login',{username,password:process.env['EAA_'+username.toUpperCase()+'_PASSWORD']},null);
  assert.equal(response.status,200);
  return response.headers.get('set-cookie').split(';')[0];
}
async function operation(id) {return (await pool.query('select * from reenvios_ficha where id=$1',[id])).rows[0];}

test.before(async()=>{
  pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('./helpers/postgres-local').crearPostgresLocal() : await require('./helpers/pglite-pool').crearPoolLocal();
  db.__test.setPool(pool);
  const {rows:[school]}=await pool.query("insert into colegios(nombre) values('Colegio ficticio de reenvíos') returning id");
  await pool.query("insert into viajes(categoria,nivel,destino,titulo,anio,estado) values('estudiantil','Secundaria','Bariloche 2027','Bariloche 2027',2027,'activo')");
  schoolId=school.id;
  fichaId=(await db.insertFichaPublica(fixture({colegioId:school.id,documento:'45111411'}),{})).id;
  otherFicha=(await db.insertFichaPublica(fixture({colegioId:school.id,documento:'45111412'}),{})).id;
  server=createAppServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  origin='http://127.0.0.1:'+server.address().port;
  admin=await login('admin');agency=await login('agente5');
});
test.after(async()=>{
  email.correoConfigurado=originalConfigured;email.enviarCorreoFicha=originalSend;
  if(server) await new Promise(resolve=>server.close(resolve));await pool?.close();
});

test('el reenvío conserva los permisos de ficha, exige origen e identificador y respeta el correo apagado',async()=>{
  assert.equal((await resend(randomUUID(),null)).status,401);
  for(const user of ['agente1','agente2','agente3','agente4']) assert.equal((await resend(randomUUID(),await login(user))).status,403,user);
  assert.equal((await request(endpoint(fichaId),{id:randomUUID()},admin,'https://otro.invalid')).status,403);
  assert.equal((await request(endpoint(fichaId),{})).status,400);
  assert.equal((await request(endpoint(fichaId),{id:'incorrecto'})).status,400);
  assert.equal((await resend(randomUUID(),admin,randomUUID())).status,404);
  const id=randomUUID();
  const initial=await resend(id);
  assert.equal(initial.status,200);
  assert.equal((await initial.json()).email_estado,'sin_configurar');
  assert.equal((await operation(id)).intentos,0);
  assert.equal((await (await resend(randomUUID(),agency)).json()).email_estado,'sin_configurar');
  enabled=true;
  assert.equal((await (await resend(id)).json()).email_estado,'sin_configurar');
  assert.equal(calls.length,0);
});

test('dos POST simultáneos con el mismo UUID producen un envío y recuperan el resultado confirmado',async()=>{
  const id=randomUUID();
  const before=delivered.size;
  const responses=await Promise.all([resend(id),resend(id)]);
  assert.deepEqual(responses.map(response=>response.status),[200,200]);
  assert.deepEqual(await Promise.all(responses.map(async response=>(await response.json()).email_estado)),['enviado','enviado']);
  assert.equal(delivered.size,before+1);
  assert.equal(calls.filter(call=>call.idempotencyKey.endsWith(id)).length,1);
  const cached=await request(endpoint(fichaId.toUpperCase()),{id:id.toUpperCase()});
  assert.equal(cached.status,200);
  assert.equal((await cached.json()).email_estado,'enviado');
  assert.equal(calls.filter(call=>call.idempotencyKey.endsWith(id)).length,1);
  assert.equal((await operation(id)).intentos,1);
  const {rows}=await pool.query("select accion,detalle from eventos_administrativos where entidad='reenvio_ficha' and entidad_id=$1 order by id",[id]);
  assert.deepEqual(rows.map(row=>row.accion),['solicitar','enviado']);
  assert.deepEqual(rows[1].detalle,{ficha_id:fichaId,intentos:1});
  assert.equal((await resend(id,agency)).status,409);
  assert.equal((await resend(id,admin,otherFicha)).status,409);
});

test('si el proveedor acepta y se pierde su respuesta el reintento conserva la clave y el mismo adjunto',async()=>{
  const id=randomUUID();
  const before=delivered.size;
  let lost=true;
  transport=async(...args)=>{
    const result=await provider(...args);
    if(lost) {lost=false;throw new Error('Respuesta simulada perdida');}
    return result;
  };
  try {
    const first=await (await resend(id)).json();
    assert.equal(first.email_estado,'error');
    assert.equal(first.conservar_intento,true);
    assert.equal((await (await resend(id)).json()).email_estado,'enviado');
    assert.equal(delivered.size,before+1);
    const attempts=calls.filter(call=>call.idempotencyKey.endsWith(id));
    assert.equal(attempts.length,2);
    assert.equal(attempts[0].hash,attempts[1].hash);
    assert.equal((await operation(id)).intentos,2);
  } finally {transport=provider;}
});

test('un commit fallido conserva la reserva y permite recuperar el envío aceptado',async()=>{
  const id=randomUUID();
  const before=delivered.size;
  let failed=false;
  db.__test.setPool({...pool,async connect(){
    const client=await pool.connect();let delivery=false;
    return {release:()=>client.release(),async query(sql,params){
      if(sql.includes('update reenvios_ficha set estado=')) delivery=true;
      if(sql==='COMMIT'&&delivery&&!failed) {failed=true;throw new Error('Commit ficticio perdido');}
      return client.query(sql,params);
    }};
  }});
  try {assert.equal((await resend(id)).status,500);}
  finally {db.__test.setPool(pool);}
  assert.equal((await operation(id)).estado,'pendiente');
  assert.ok((await operation(id)).firma_contenido);
  assert.equal((await (await resend(id)).json()).email_estado,'enviado');
  assert.equal(delivered.size,before+1);
});

test('cambiar el contenido o superar 23 horas exige un intento nuevo y no llama al proveedor',async()=>{
  const id=randomUUID();
  transport=async()=>{throw new Error('Fallo simulado previo a confirmar');};
  await resend(id);
  transport=provider;
  const before=calls.length;
  const oldSender=process.env.EAA_EMAIL_FROM;
  process.env.EAA_EMAIL_FROM='Otra identidad ficticia <otra@example.invalid>';
  try {
    const response=await resend(id);
    assert.equal(response.status,409);
    assert.equal((await response.json()).nuevo_intento_requerido,true);
  } finally {process.env.EAA_EMAIL_FROM=oldSender;}
  await pool.query("update colegios set nombre='Colegio ficticio corregido' where id=$1",[schoolId]);
  try {
    const changed=await resend(id);
    assert.equal(changed.status,409);
    assert.equal((await changed.json()).nuevo_intento_requerido,true);
  } finally {await pool.query("update colegios set nombre='Colegio ficticio de reenvíos' where id=$1",[schoolId]);}
  await pool.query("update reenvios_ficha set creada_en=now()-interval '24 hours' where id=$1",[id]);
  const expired=await resend(id);
  assert.equal(expired.status,409);
  assert.match((await expired.json()).error,/venció/);
  assert.equal(calls.length,before);
});

test('el fallo de un intento anterior no reemplaza el envío confirmado de otro intento',async()=>{
  const old=randomUUID();
  transport=async()=>{throw new Error('Error ficticio del intento anterior');};
  await resend(old);
  await pool.query("update reenvios_ficha set creada_en=now()-interval '2 minutes' where id=$1",[old]);
  transport=provider;
  assert.equal((await (await resend()).json()).email_estado,'enviado');
  transport=async()=>{throw new Error('Error tardío ficticio');};
  try {assert.equal((await (await resend(old)).json()).email_estado,'error');}
  finally {transport=provider;}
  const [ficha]=await db.listFichasAdmin(fichaId);
  assert.equal(ficha.email_estado,'enviado');
  assert.equal(ficha.email_error,'');
});


test('el resultado automático anterior no pisa el último manual y queda registrado sin contenido',async()=>{
  await pool.query("update fichas_adhesion set email_estado='pendiente',email_enviado_at=null,email_error=null where id=$1",[otherFicha]);
  await db.setFichaEmailResultado(otherFicha,{estado:'error',error:'Fallo automático previo'});
  assert.equal((await db.listFichasAdmin(otherFicha))[0].email_error,'Fallo automático previo');
  transport=async()=>{throw new Error('Fallo ficticio manual');};
  try {assert.equal((await (await resend(randomUUID(),admin,otherFicha)).json()).email_estado,'error');}
  finally {transport=provider;}
  await db.setFichaEmailResultado(otherFicha,{estado:'enviado'});
  let [ficha]=await db.listFichasAdmin(otherFicha);
  assert.equal(ficha.email_estado,'error');
  assert.equal(ficha.email_enviado_at,'');
  await db.setFichaEmailResultado(otherFicha,{estado:'error',error:'Fallo automático tardío'});
  [ficha]=await db.listFichasAdmin(otherFicha);
  assert.equal(ficha.email_estado,'error');
  assert.notEqual(ficha.email_error,'Fallo automático tardío');
  const {rows}=await pool.query("select detalle from eventos_administrativos where entidad_id=$1 and accion='resultado_automatico_anterior' order by id",[otherFicha]);
  assert.deepEqual(rows.map(row=>row.detalle),[{estado:'enviado'},{estado:'error'}]);
});

test('el resultado automático conserva compatibilidad antes de 0076',async()=>{
  await pool.query('alter table reenvios_ficha rename to reenvios_ficha_oculta_prueba');
  try {
    await pool.query("update fichas_adhesion set email_enviado_at=null where id=$1",[otherFicha]);
    await db.setFichaEmailResultado(otherFicha,{estado:'enviado'});
    const [ficha]=await db.listFichasAdmin(otherFicha);
    assert.equal(ficha.email_estado,'enviado');
  } finally {await pool.query('alter table reenvios_ficha_oculta_prueba rename to reenvios_ficha');}
});
