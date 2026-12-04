const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-buscador-admin-42',EAA_AGENTE1_PASSWORD:'Prueba-buscador-agencia-42',
  EAA_AGENTE2_PASSWORD:'Prueba-buscador-atencion-42',EAA_AGENTE3_PASSWORD:'Prueba-buscador-caja-42',
  EAA_AGENTE4_PASSWORD:'Prueba-buscador-operaciones-42',EAA_AGENTE5_PASSWORD:'Prueba-buscador-ventas-42',
  EAA_ATENCION_USERS:'agente2',EAA_CAJA_USERS:'agente3',EAA_OPERACIONES_USERS:'agente4',EAA_VENTAS_USERS:'agente5'});
const db=require('../lib/db'),{crearPoolLocal}=require('./helpers/pglite-pool'),{seedStudentDemo}=require('./helpers/demo-estudiantil');
const {createAppServer}=require('../server');
let pool,server,base;const sessions={};
const users={admin:'admin',agencia:'agente1',atencion:'agente2',caja:'agente3',operaciones:'agente4',vendedor:'agente5'};
async function login(role){
  const username=users[role],password=role==='admin'?process.env.EAA_ADMIN_PASSWORD:process.env['EAA_'+username.toUpperCase()+'_PASSWORD'];
  const response=await fetch(base+'/api/admin/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({username,password})});
  assert.equal(response.status,200,role);
  return response.headers.get('set-cookie').split(';')[0];
}
const search=(q,role)=>fetch(base+'/api/admin/buscar?'+new URLSearchParams({q}),{headers:{Origin:base,...(role?{Cookie:sessions[role]}:{})}});
async function groups(q,role){const r=await search(q,role);assert.equal(r.status,200,await r.clone().text());return Object.fromEntries((await r.json()).grupos.map(g=>[g.id,g.resultados]));}

test.before(async()=>{
  pool=await crearPoolLocal();db.__test.setPool(pool);
  await seedStudentDemo(pool,{withDeparture:true});
  const {rows:[pack]}=await pool.query(`insert into viajes(categoria,titulo,destino,estado) values('turismo','Paquete ficticio Iguazú','Iguazú','activo') returning id`);
  await pool.query(`insert into reservas_turismo(id,paquete_id,cliente,telefono,plazas,estado) values($1,$2,'Clienta Sofía Turismo','3794000000',2,'pendiente')`,[crypto.randomUUID(),pack.id]);
  await pool.query(`insert into consultas_turismo(id,paquete_id,cliente,telefono,mensaje,estado) values($1,$2,'Consultante Iñaki Turismo','3794000002','Pregunta por fechas','nueva')`,[crypto.randomUUID(),pack.id]);
  const {rows:[school]}=await pool.query("select id from colegios where nombre='Colegio ficticio Villa Carlos Paz'");
  await pool.query(`insert into oportunidades_estudiantiles(id,colegio_id,titulo,vendedor) values($1,$2,'Oportunidad ficticia Villa Carlos Paz','agente5')`,[crypto.randomUUID(),school.id]);
  await pool.query(`insert into oportunidades_estudiantiles(id,colegio_id,titulo,vendedor) values($1,$2,'Oportunidad ajena Villa Carlos Paz','agente1')`,[crypto.randomUUID(),school.id]);
  server=createAppServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;
  for (const role of Object.keys(users)) sessions[role]=await login(role);
});
test.after(async()=>{if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});

test('el buscador encuentra pasajeros sin tildes o por DNI y enlaza a la ficha de Atención',async()=>{
  const {rows:[sofia]}=await pool.query(`select p.id from pasajeros p join personas per on per.id=p.persona_id where per.nombre='Sofía'`);
  for (const q of ['sofia demo','45996703']) {
    const result=await groups(q,'admin');
    assert.deepEqual(result.pasajeros.map(row=>row.enlace),['#/admin/atencion?vista=pasajeros&id='+sofia.id],q);
    assert.match(result.pasajeros[0].titulo,/Sofía Demo Villa Carlos Paz/);
    assert.match(result.pasajeros[0].detalle,/45996703/);
  }
  const cash=await groups('sofia','caja');
  assert.deepEqual(cash.pasajeros.map(row=>row.enlace),['#/admin/caja?id='+sofia.id]);
});

test('contratos, salidas, oportunidades y reservas enlazan a su pantalla',async()=>{
  const {rows:[contract]}=await pool.query("select id from contratos where codigo_contrato='66727'");
  const {rows:[departure]}=await pool.query('select id from contingentes limit 1');
  const admin=await groups('66727','admin');
  assert.deepEqual(admin.contratos.map(row=>row.enlace),['#/admin/atencion?vista=cuenta-grupal&id='+contract.id]);
  const places=await groups('villa carlos','admin');
  assert.ok(places.salidas.some(row=>row.enlace==='#/admin/operaciones?salida='+departure.id));
  assert.ok(places.comercial.some(row=>row.titulo==='Oportunidad ficticia Villa Carlos Paz'));
  assert.ok(places.comercial.every(row=>row.enlace.startsWith('#/admin/comercial?q=')));
  assert.deepEqual((await groups('clienta sofia','admin')).reservas.map(row=>row.titulo),['Clienta Sofía Turismo']);
  assert.deepEqual((await groups('Iñaki','admin')).consultas.map(row=>row.titulo),['Consultante Iñaki Turismo'],'la ñ escrita también encuentra');
  const inquiries=(await groups('inaki','admin')).consultas;
  assert.deepEqual(inquiries.map(row=>[row.titulo,row.detalle]),[['Consultante Iñaki Turismo','Paquete ficticio Iguazú · Nueva']]);
  assert.equal(inquiries[0].enlace,'#/admin/turismo?vista=consultas&q=Consultante+I%C3%B1aki+Turismo');
});

test('cada perfil ve solo los grupos de los módulos a los que ya accede',async()=>{
  const visible={admin:['comercial','consultas','contratos','pasajeros','reservas','salidas'],agencia:['consultas','pasajeros','reservas','salidas'],
    atencion:['contratos','pasajeros'],caja:['pasajeros'],operaciones:['salidas'],vendedor:['comercial']};
  for (const [role,expected] of Object.entries(visible)) {
    const r=await search('villa carlos',role);assert.equal(r.status,200,role);
    assert.deepEqual((await r.json()).grupos.map(g=>g.id).sort(),expected,role);
  }
  assert.deepEqual((await groups('oportunidad','vendedor')).comercial.map(row=>row.titulo),['Oportunidad ficticia Villa Carlos Paz'],'el vendedor ve solo su cartera');
  assert.equal((await groups('oportunidad','admin')).comercial.length,2);
});

test('el buscador exige sesión y una consulta de 2 a 100 caracteres',async()=>{
  assert.equal((await search('sofia',null)).status,401);
  for (const q of ['','a','x'.repeat(101)]) assert.equal((await search(q,'admin')).status,400,JSON.stringify(q));
  assert.deepEqual((await groups('sin coincidencias ficticias','admin')),{comercial:[],consultas:[],contratos:[],pasajeros:[],reservas:[],salidas:[]});
});

test('cada resultado enlaza a una pantalla que ese perfil puede abrir',async()=>{
  const fs=require('node:fs'),vm=require('node:vm'),source=fs.readFileSync(require('node:path').join(__dirname,'../assets/js/app.js'),'utf8');
  const start=source.indexOf('const adminRoleHome =');
  const canAccess=vm.runInNewContext(source.slice(start,source.indexOf('let adminSession',start))+'adminCanAccessPath;');
  for (const role of Object.keys(users)) for (const q of ['villa carlos','sofia','66727','clienta sofia','inaki','oportunidad']) {
    for (const rows of Object.values(await groups(q,role))) for (const row of rows)
      assert.ok(canAccess(row.enlace.slice(1).split('?')[0],role),`${role} recibe ${row.enlace} y no puede abrirlo`);
  }
});
