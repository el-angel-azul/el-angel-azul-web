const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-audit-admin-42',EAA_AGENTE1_PASSWORD:'Prueba-audit-agencia-42'});
const db=require('../lib/db');
const {createAppServer}=require('../server');
let pool,server,origin,admin,agency;
const privateValue='contenido-privado-que-no-debe-salir';
async function insert(entity,action,detail) {
  const id=randomUUID();
  await pool.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
    values($1,$2,$3,'admin',$4::jsonb)`,[entity,id,action,JSON.stringify(detail)]);
  return id;
}
const request=(query='',cookie=admin)=>fetch(origin+'/api/admin/auditoria'+query,{headers:cookie?{Cookie:cookie}:{}});
test.before(async()=>{
  pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'?await require('./helpers/postgres-local').crearPostgresLocal():await require('./helpers/pglite-pool').crearPoolLocal();
  db.__test.setPool(pool);server=createAppServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  origin='http://127.0.0.1:'+server.address().port;
  for(const username of ['admin','agente1']) {
    const r=await fetch(origin+'/api/admin/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
      body:JSON.stringify({username,password:process.env['EAA_'+username.toUpperCase()+'_PASSWORD']})});
    assert.equal(r.status,200);if(username==='admin')admin=r.headers.get('set-cookie').split(';')[0];else agency=r.headers.get('set-cookie').split(';')[0];
  }
});
test.after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));await pool?.close();});

test('la API muestra solo los detalles permitidos de alta, reenvíos y resultados anteriores',async()=>{
  const ficha=randomUUID();
  const cases=[['admin_usuario','provisionar',{usuario:'cajera_nueva',perfil:'caja',activo:true},'cajera_nueva · Perfil: caja · Habilitada'],
    ...['solicitar','fallo','enviado'].map(action=>['reenvio_ficha',action,{ficha_id:ficha,intentos:2},'Ficha: '+ficha+' · Intentos: 2']),
    ['ficha_adhesion','resultado_automatico_anterior',{estado:'enviado'},'Estado automático: enviado']];
  for(const [entity,action,detail,expected] of cases) {
    const id=await insert(entity,action,{...detail,password:privateValue,email:privateValue,contenido:privateValue,error:privateValue});
    const r=await request('?registro='+id);assert.equal(r.status,200);const data=await r.json();
    assert.equal(data.eventos[0].resumen,expected);
    const wire=JSON.stringify(data);assert.ok(!wire.includes(privateValue));assert.ok(!wire.includes('detalle_resumen'));
    assert.deepEqual(Object.keys(data.eventos[0]).sort(),['accion','created_at','entidad','entidad_id','id','resumen','usuario']);
  }
});
test('tipos malformados, campos desconocidos y acciones ajenas no se convierten en resúmenes',async()=>{
  for(const [entity,action,detail] of [
    ['admin_usuario','provisionar',{usuario:{valor:privateValue},perfil:['caja'],activo:'true'}],
    ['admin_usuario','provisionar',{usuario:'<script>'+privateValue,perfil:'admin',activo:null}],
    ['reenvio_ficha','fallo',{ficha_id:{valor:privateValue},intentos:'2',error:privateValue}],
    ['reenvio_ficha','solicitar',{ficha_id:[],intentos:-1}],
    ['reenvio_ficha','enviado',{intentos:1.5}],
    ['ficha_adhesion','resultado_automatico_anterior',{estado:{valor:privateValue}}],
    ['ficha_adhesion','resultado_automatico_anterior',{estado:privateValue}],
    ['admin_usuario','accion_desconocida',{usuario:privateValue}],
    ['reenvio_ficha','fallo',[privateValue]],['admin_usuario','provisionar',privateValue]
  ]) {
    const id=await insert(entity,action,detail);const data=await (await request('?registro='+id)).json();
    assert.equal(data.eventos[0].resumen,null);assert.ok(!JSON.stringify(data).includes(privateValue));
  }
});
test('la lectura conserva límites de acceso y validación de filtros',async()=>{
  assert.equal((await request('',null)).status,401);
  assert.equal((await request('',agency)).status,403);
  assert.equal((await request('?registro=incorrecto')).status,400);
});

test('los resúmenes anteriores conservan su contrato y omiten campos desconocidos',async()=>{
  const id=await insert('admin_usuario','editar',{usuario:'cuenta_ficticia',campos:['nombre','activo'],activo:false,contenido:privateValue});
  const data=await (await request('?registro='+id)).json();
  assert.equal(data.eventos[0].resumen,'cuenta_ficticia · Nombre actualizado · Deshabilitada');
  assert.ok(!JSON.stringify(data).includes(privateValue));
});

test('el filtro compartido muestra lotes de cuentas y revisiones sin exponer sus fuentes privadas',async()=>{
  const legacy=await insert('importacion_historica_local','aplicar',{lote:'cuentas-ficticias',resumen:{cuentas:1,cuotas:2,cobros:3,imputaciones:2},fuente:privateValue});
  const revisions=await insert('importacion_revisiones_local','aplicar',{lote:'revisiones-ficticias',resumen:{revisiones:2,cuotas:4,cobros:3,imputaciones:3,anulaciones:1,autorizaciones:1,privado:privateValue},procedencia:privateValue,huella:privateValue,manifiesto:privateValue});
  const other=await insert('importacion_ajena','aplicar',{lote:'no-incluir',fuente:privateValue});
  const data=await(await request('?entidad=importaciones_locales&accion=aplicar')).json();
  assert.deepEqual(data.eventos.map(event=>event.entidad_id).sort(),[legacy,revisions].sort());
  assert.equal(data.eventos.some(event=>event.entidad_id===other),false);
  assert.equal(data.eventos.find(event=>event.entidad_id===revisions).resumen,
    'Lote: revisiones-ficticias · Revisiones: 2 · Cuotas: 4 · Cobros: 3 · Imputaciones: 3 · Anulaciones: 1 · Autorizaciones: 1');
  assert.doesNotMatch(JSON.stringify(data),new RegExp(privateValue));
  const malformed=await insert('importacion_revisiones_local','aplicar',{lote:{valor:privateValue},resumen:{revisiones:privateValue,cuotas:-1,cobros:1.5,imputaciones:['2'],anulaciones:0,autorizaciones:2},fuente:privateValue});
  const malformedData=await(await request('?registro='+malformed)).json();
  assert.equal(malformedData.eventos[0].resumen,'Anulaciones: 0 · Autorizaciones: 2');
  assert.doesNotMatch(JSON.stringify(malformedData),new RegExp(privateValue));
});

test('el lote contractual comparte el filtro sin exponer suscriptores ni cláusulas y descarta contadores inválidos',async()=>{
  const contract=await insert('importacion_contrato_historico_local','aplicar',{lote:'contrato-ficticio',resumen:{contratos:1,planes:3,suscriptores:2,firma_pendiente:true,fuente_documental_cotejada:false},pendiente:privateValue,snapshot:privateValue,suscriptores:privateValue});
  const data=await(await request('?entidad=importaciones_locales&accion=aplicar')).json();
  const event=data.eventos.find(row=>row.entidad_id===contract);assert.ok(event);
  assert.equal(event.resumen,'Lote: contrato-ficticio · Contratos: 1 · Planes: 3 · Suscriptores: 2 · Firma pendiente · Fuente documental sin cotejar');
  assert.doesNotMatch(JSON.stringify(data),new RegExp(privateValue));
  const invalid=await insert('importacion_contrato_historico_local','aplicar',{lote:{valor:privateValue},resumen:{contratos:-1,planes:'3',suscriptores:[2],firma_pendiente:'true',fuente_documental_cotejada:privateValue},pendiente:privateValue});
  const malformed=await(await request('?registro='+invalid)).json();assert.equal(malformed.eventos[0].resumen,null);assert.doesNotMatch(JSON.stringify(malformed),new RegExp(privateValue));
});

test('exportar lista autorizada muestra revisión y filas tipadas sin volcar otros filtros',async()=>{
 const id=await insert('reporte','exportar',{reporte:'lista_autorizada',filas:1001,corte:'2026-12-04T12:00:00.000Z',filtros:{exportarRevision:'2',privado:privateValue},pasajeros:privateValue});
 const data=await(await request('?registro='+id)).json();assert.equal(data.eventos[0].resumen,'Lista autorizada de salida · Revisión 2 · 1001 filas · Corte: 04/12/2026 09:00');assert.doesNotMatch(JSON.stringify(data),new RegExp(privateValue));
 const bad=await insert('reporte','exportar',{reporte:'lista_autorizada',filas:privateValue,corte:privateValue,filtros:{exportarRevision:privateValue},pasajeros:privateValue});
 const malformed=await(await request('?registro='+bad)).json();assert.equal(malformed.eventos[0].resumen,'Lista autorizada de salida');assert.doesNotMatch(JSON.stringify(malformed),new RegExp(privateValue));
});

test('numeraciones y acreditaciones muestran solo contadores tipados, sin números ni extractos privados',async()=>{
 const id=await insert('importacion_numeracion_historica_local','aplicar',{lote:'numeraciones-ficticias',resumen:{clientes_creados:1,clientes_existentes:0,individuales_creados:1,individuales_existentes:0,series_ausentes:2},fuente:privateValue,snapshot:privateValue,numero:privateValue});
 const all=await(await request('?entidad=importaciones_locales&accion=aplicar')).json();const event=all.eventos.find(e=>e.entidad_id===id);assert.ok(event);assert.equal(event.resumen,'Lote: numeraciones-ficticias · Clientes creados: 1 · Clientes existentes: 0 · Contratos individuales creados: 1 · Contratos individuales existentes: 0 · Series ausentes: 2');assert.doesNotMatch(JSON.stringify(all),new RegExp(privateValue));
 const invalid=await insert('importacion_numeracion_historica_local','aplicar',{lote:{dato:privateValue},resumen:{clientes_creados:privateValue,clientes_existentes:-1,individuales_creados:1.5,individuales_existentes:['1'],series_ausentes:'2'},fuente:privateValue});const malformed=await(await request('?registro='+invalid)).json();assert.equal(malformed.eventos[0].resumen,null);assert.doesNotMatch(JSON.stringify(malformed),new RegExp(privateValue));
 const credit=await insert('importacion_revisiones_local','aplicar',{lote:'con-acreditacion',resumen:{acreditaciones:1},procedencia:privateValue});const credited=await(await request('?registro='+credit)).json();assert.equal(credited.eventos[0].resumen,'Lote: con-acreditacion · Acreditaciones: 1');assert.doesNotMatch(JSON.stringify(credited),new RegExp(privateValue));
});

test('solicitudes históricas de tutor muestran solo contadores y no identifican a la familia',async()=>{
 const id=await insert('importacion_tutores_historicos_local','aplicar',{lote:'tutores-ficticios',resumen:{solicitudes_creadas:2,pendientes:2,identidades_verificadas:0,vinculos_creados:0,accesos_creados:0,desconocido:privateValue},fuente:privateValue,snapshot:privateValue,huella:privateValue});
 const data=await(await request('?entidad=importaciones_locales&accion=aplicar')).json();
 const event=data.eventos.find(e=>e.entidad_id===id);assert.ok(event);
 assert.equal(event.resumen,'Lote: tutores-ficticios · Solicitudes creadas: 2 · Pendientes: 2 · Identidades verificadas: 0 · Vínculos creados: 0 · Accesos creados: 0');
 assert.doesNotMatch(JSON.stringify(data),new RegExp(privateValue));
 const invalid=await insert('importacion_tutores_historicos_local','aplicar',{lote:{privado:privateValue},resumen:{solicitudes_creadas:privateValue,pendientes:-1,identidades_verificadas:1.5,vinculos_creados:['0'],accesos_creados:'0'},fuente:privateValue});
 const malformed=await(await request('?registro='+invalid)).json();assert.equal(malformed.eventos[0].resumen,null);assert.doesNotMatch(JSON.stringify(malformed),new RegExp(privateValue));
});


test('exportaciones conservan singular y hora Argentina sin castear fechas inválidas ni revelar campos ajenos',async()=>{
 for(const [detail,expected] of [
  [{reporte:'operativo',filas:1,corte:'2026-12-04T02:00:00.000Z',filtros:{temporada:'2027',interno:privateValue}},'operativo · 1 fila · Corte: 03/12/2026 23:00 · Filtros: temporada=2027'],
  [{reporte:'comercial',filas:2,corte:'no es una fecha'},'comercial · 2 filas · Filtros: sin filtros'],
  [{reporte:'comercial',filas:0,corte:'2026-99-99T12:00:00.000Z'},'comercial · 0 filas · Filtros: sin filtros'],
  [{reporte:'lista_autorizada',filas:1,corte:'2026-02-30T12:00:00.000Z'},'Lista autorizada de salida · 1 fila'],
  [{reporte:'comercial',filas:1,corte:{privado:privateValue},filtros:{temporada:{privado:privateValue}}},'comercial · 1 fila · Filtros: sin filtros']
 ]) {
  const id=await insert('reporte','exportar',{...detail,fuente:privateValue,password:privateValue});
  const response=await request('?registro='+id);assert.equal(response.status,200);const data=await response.json();
  assert.equal(data.eventos[0].resumen,expected);assert.doesNotMatch(JSON.stringify(data),new RegExp(privateValue));
  assert.deepEqual(Object.keys(data.eventos[0]).sort(),['accion','created_at','entidad','entidad_id','id','resumen','usuario']);
 }
});
