const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-exportacion-admin-42',EAA_AGENTE4_PASSWORD:'Prueba-exportacion-operaciones-42',
  EAA_OPERACIONES_USERS:'agente4'});
const db=require('../lib/db'),{crearPoolLocal}=require('./helpers/pglite-pool'),{seedStudentDemo}=require('./helpers/demo-estudiantil');
const {createAppServer}=require('../server');
let pool,server,base;const sessions={};
async function login(username,password){
  const response=await fetch(base+'/api/admin/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({username,password})});
  assert.equal(response.status,200,username);
  return response.headers.get('set-cookie').split(';')[0];
}
async function read(path,session){
  const response=await fetch(base+path,{headers:{Origin:base,Cookie:sessions[session]}});
  assert.equal(response.status,200,await response.clone().text());
  return response.json();
}

test.before(async()=>{
  pool=await crearPoolLocal();db.__test.setPool(pool);
  await seedStudentDemo(pool);
  const {rows:[{trip,school}]}=await pool.query(`select v.id as trip,co.id as school from viajes v,colegios co
    where v.legacy_id='demo-vcp' and co.nombre='Colegio ficticio Villa Carlos Paz'`);
  // 45 contratos ganados y 25 salidas: más de una página de cada reporte.
  for (let n=1;n<=45;n++) {
    const {rows:[contract]}=await pool.query(`insert into contratos(codigo_contrato,viaje_id,estado) values($1,$2,'activo') returning id`,
      ['EXP-'+String(n).padStart(3,'0'),trip]);
    await pool.query(`insert into oportunidades_estudiantiles(id,colegio_id,titulo,vendedor,estado,contrato_id)
      values($1,$2,$3,'admin','ganada',$4)`,[crypto.randomUUID(),school,'Oportunidad exportable '+n,contract.id]);
  }
  for (let n=1;n<=25;n++) await pool.query(`insert into contingentes(viaje_id,nombre,fecha_salida,fecha_regreso)
    values($1,$2,'2027-09-15','2027-09-20')`,[trip,'Salida exportable '+n]);
  server=createAppServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;
  sessions.admin=await login('admin',process.env.EAA_ADMIN_PASSWORD);
  sessions.operaciones=await login('agente4',process.env.EAA_AGENTE4_PASSWORD);
});
test.after(async()=>{if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});

const isCutoff=value=>assert.ok(!Number.isNaN(Date.parse(value))&&Math.abs(Date.now()-Date.parse(value))<60000,'fecha de corte: '+value);

test('el reporte comercial pagina en pantalla y exporta todos los contratos filtrados con su fecha de corte',async()=>{
  const page=await read('/api/admin/comercial/reportes','admin');
  assert.equal(page.contratos.length,40);
  assert.equal(page.next,40);
  isCutoff(page.corte);
  const all=await read('/api/admin/comercial/reportes?exportar=1','admin');
  assert.equal(all.contratos.length,45);
  assert.equal(all.next,null);
  isCutoff(all.corte);
  const filtered=await read('/api/admin/comercial/reportes?exportar=1&q=EXP-04','admin');
  assert.deepEqual(filtered.contratos.map(row=>row.codigo_contrato),['EXP-040','EXP-041','EXP-042','EXP-043','EXP-044','EXP-045']);
});

test('el reporte operativo pagina en pantalla y exporta todas las salidas filtradas con su fecha de corte',async()=>{
  const page=await read('/api/admin/academico/salidas?estado=todas','operaciones');
  assert.equal(page.salidas.length,20);
  assert.equal(page.siguiente,20);
  isCutoff(page.corte);
  const all=await read('/api/admin/academico/salidas?estado=todas&exportar=1','operaciones');
  assert.equal(all.salidas.length,25);
  assert.equal(all.siguiente,null);
  isCutoff(all.corte);
  for (const path of ['/api/admin/academico/salidas?exportar=si','/api/admin/comercial/reportes?exportar=si']) {
    const response=await fetch(base+path,{headers:{Origin:base,Cookie:sessions.admin}});
    assert.equal(response.status,400,path);
  }
});

test('cada exportación queda registrada con su autor, filtros, filas y fecha de corte; mirar el reporte no',async()=>{
  await pool.query("delete from eventos_administrativos where entidad='reporte'");
  await read('/api/admin/comercial/reportes?q=EXP','admin');
  await read('/api/admin/academico/salidas?estado=todas','operaciones');
  assert.equal((await pool.query("select count(*)::int as n from eventos_administrativos where entidad='reporte'")).rows[0].n,0);
  const commercial=await read('/api/admin/comercial/reportes?exportar=1&q=EXP-04&offset=0','admin');
  const operations=await read('/api/admin/academico/salidas?estado=todas&q=exportable&exportar=1','operaciones');
  const {rows}=await pool.query(`select accion,actor_username,detalle from eventos_administrativos
    where entidad='reporte' order by id`);
  assert.deepEqual(rows,[
    {accion:'exportar',actor_username:'admin',detalle:{reporte:'comercial',filtros:{q:'EXP-04'},filas:6,corte:commercial.corte}},
    {accion:'exportar',actor_username:'agente4',detalle:{reporte:'operativo',filtros:{estado:'todas',q:'exportable'},filas:25,corte:operations.corte}}
  ]);
});

test('auditoría resume cada exportación y no expone el detalle de otros eventos',async()=>{
  await read('/api/admin/comercial/reportes?exportar=1&q=EXP-04','admin');
  const {eventos}=await read('/api/admin/auditoria?entidad=reporte','admin');
  // La fecha de corte se muestra en hora de Argentina, como el resto del panel.
  assert.match(eventos[0].resumen,/^comercial · 6 filas · corte \d{2}\/\d{2}\/\d{4} \d{2}:\d{2} · filtros: q=EXP-04$/);
  const local=new Date(eventos[0].resumen.match(/corte (\S+ \S+)/)[1].replace(/^(\d\d)\/(\d\d)\/(\d{4}) /,'$3-$2-$1T')+':00-03:00');
  assert.ok(Math.abs(Date.now()-local)<120000,'corte en hora de Argentina: '+eventos[0].resumen);
  await read('/api/admin/academico/salidas?estado=todas&q=Salida+exportable+25&exportar=1','operaciones');
  assert.match((await read('/api/admin/auditoria?entidad=reporte','admin')).eventos[0].resumen,/^operativo · 1 fila · /);
  const others=(await read('/api/admin/auditoria?entidad=sesion_admin','admin')).eventos;
  assert.ok(others.length>0);
  assert.ok(others.every(row=>row.resumen===null));
});
