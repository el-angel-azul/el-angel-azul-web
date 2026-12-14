require('./helpers/sin-secretos');

const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-puestos-admin-42',EAA_AGENTE1_PASSWORD:'Prueba-puestos-agente1-42',
  EAA_AGENTE2_PASSWORD:'Prueba-puestos-agente2-42',EAA_AGENTE3_PASSWORD:'Prueba-puestos-agente3-42',
  EAA_AGENTE4_PASSWORD:'Prueba-puestos-agente4-42',EAA_AGENTE5_PASSWORD:'Prueba-puestos-agente5-42'});
const db=require('../lib/db');
const {createAppServer}=require('../server');
const {seedStudentDemo}=require('./helpers/demo-estudiantil');
const documents=require('../lib/documents');
const {PDFDocument}=require('pdf-lib');

let pool,server,origin,admin,oficina,administracion,supervision,pax,ficha,contrato,claves;

async function call(route,{input,cookie,method}={}) {
  return fetch(origin+route,{method:method||(input===undefined?'GET':'POST'),headers:{Origin:origin,
    ...(cookie?{Cookie:cookie}:{}),...(input===undefined?{}:{'Content-Type':'application/json'})},
    ...(input===undefined?{}:{body:JSON.stringify(input)})});
}
const get=(route,cookie)=>call(route,{cookie});
const post=(route,cookie,input={})=>call(route,{cookie,input});
async function status(response,expected,label) {
  assert.equal(response.status,expected,label+' → '+await response.clone().text().then(text=>text.slice(0,200)));
  return response;
}
async function login(username) {
  const response=await post('/api/admin/login',null,{username,password:process.env['EAA_'+username.toUpperCase()+'_PASSWORD']});
  await status(response,200,username);
  return response.headers.get('set-cookie').split(';')[0];
}
async function assign(username,perfil) {
  const {cuentas}=await (await get('/api/admin/usuarios',admin)).json();
  const row=cuentas.find(account=>account.usuario===username);
  await status(await post('/api/admin/usuarios/'+username,admin,
    {nombre:row.nombre,activo:true,version:row.version,perfil}),200,'asignar '+perfil);
  return login(username);
}
const count=async()=>(await pool.query(`select
  (select count(*) from pagos_manuales)::int as pagos,
  (select count(*) from caja_sesiones)::int as cajas,
  (select count(*) from caja_egresos)::int as egresos,
  (select count(*) from fichas_adhesion)::int as fichas,
  (select count(*) from oportunidades_estudiantiles)::int as oportunidades,
  (select count(*) from admin_usuarios)::int as cuentas,
  (select count(*) from colegios)::int as colegios`)).rows[0];

test.before(async()=>{
  pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('./helpers/postgres-local').crearPostgresLocal() : await require('./helpers/pglite-pool').crearPoolLocal();
  db.__test.setPool(pool);
  await seedStudentDemo(pool);
  const objects=new Map();
  documents.__test.setStorage({configured:()=>true,put:async(path,data)=>objects.set(path,Buffer.from(data)),
    get:async path=>objects.get(path),remove:async path=>objects.delete(path)});
  server=createAppServer();server.keepAliveTimeout=60000;
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  origin='http://127.0.0.1:'+server.address().port;
  admin=await login('admin');
  oficina=await assign('agente1','oficina');
  administracion=await assign('agente2','administracion');
  supervision=await assign('agente3','supervision');
  ({rows:[claves]}=await pool.query(`select p.id as pax,p.contrato_id,per.numero_documento as dni,
      ce.numero::text as cliente,c.codigo_contrato as grupal,ci.numero as individual,ci.ficha_id
    from pasajeros p join personas per on per.id=p.persona_id join contratos c on c.id=p.contrato_id
    join clientes_estudiantiles ce on ce.persona_id=per.id join contratos_individuales ci on ci.pasajero_id=p.id
    where per.nombre='Lucía'`));
  ({pax,contrato_id:contrato,ficha_id:ficha}=claves);
});
test.after(async()=>{await new Promise(resolve=>server.close(resolve));await pool.close();});

test('Oficina encuentra al cliente por DNI, número de cliente y número de contrato',async()=>{
  for(const key of ['dni','cliente','grupal','individual']) {
    assert.ok(claves[key],'falta el dato de prueba: '+key);
    const query='?'+new URLSearchParams({q:claves[key]});
    const attention=await (await status(await get('/api/admin/atencion/pasajeros'+query,oficina),200,key)).json();
    assert.ok(attention.rows.some(row=>row.id===pax),'Atención por '+key);
    const cash=await (await status(await get('/api/admin/caja/pasajeros'+query,oficina),200,key)).json();
    assert.ok(cash.pasajeros.some(row=>row.id===pax),'Caja por '+key);
  }
});

test('Oficina hace el circuito diario: inscribe, vende, carga, cobra con Caja e imprime',async()=>{
  assert.equal((await (await get('/api/admin/me',oficina)).json()).role,'oficina');
  for(const route of ['/api/admin/atencion/inicio','/api/admin/atencion/contratos','/api/admin/atencion/contratos/'+contrato,
    '/api/google-sheets?sheet=COLEGIOS','/api/admin/finanzas/cuentas','/api/admin/pagos','/api/public/colegios',
    '/api/admin/caja','/api/admin/caja/turismo','/api/admin/turismo/reservas','/api/admin/turismo/consultas',
    '/api/admin/comercial','/api/admin/comercial/productos','/api/admin/academico/salidas',
    '/api/admin/fichas/'+ficha+'/pdf','/api/admin/atencion/pasajeros/'+pax+'/chequera.pdf']) {
    await status(await get(route,oficina),200,route);
  }
  // La ficha operativa sale del contrato firmado: Oficina pasa el permiso y recibe el aviso de que falta.
  const summary=await status(await get('/api/admin/atencion/contratos/'+contrato+'/ficha-operativa.pdf',oficina),409,'ficha operativa');
  assert.match((await summary.json()).error,/contrato firmado/);
  const detail=await (await get('/api/admin/atencion/contratos/'+contrato,oficina)).json();
  assert.equal(detail.editable,false,'Oficina no edita el contrato');
  assert.equal(detail.imprimible,true,'Oficina descarga los contratos firmados');

  // Inscripción presencial: la ficha vacía llega a la validación (400), no al bloqueo de perfil.
  await status(await post('/api/public/fichas',oficina,{modalidad:'presencial',inscripcionCodigo:'X'}),400,'ficha presencial');

  await status(await post('/api/admin/comercial',oficina,{id:randomUUID(),titulo:'Venta de oficina ficticia',
    detalle:'Contacto ficticio de mostrador',vendedor:'agente1',
    colegioId:(await pool.query('select id from colegios limit 1')).rows[0].id}),201,'venta');

  const collect='/api/admin/caja/pasajeros/'+pax+'/cobrar';
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Cordoba'}).format(new Date());
  const payment={id:randomUUID(),fecha:today,monto:'1500',medio:'efectivo',concepto:'Cobro ficticio de oficina'};
  await status(await post(collect,oficina,payment),400,'cobro sin Caja abierta');
  await status(await post('/api/admin/pagos',oficina,{...payment,id:randomUUID(),pasajeroId:pax}),403,'cobro por fuera de Caja');
  const cajaSesionId=randomUUID();
  await status(await post('/api/admin/caja/abrir',oficina,{id:cajaSesionId,inicial:{ARS:'0'}}),200,'abrir Caja');
  await status(await post(collect,oficina,{...payment,cajaSesionId}),201,'cobrar');
  await status(await get('/api/admin/pagos/'+payment.id+'/comprobante.pdf',oficina),200,'comprobante');
  const {rows:[saved]}=await pool.query('select actor_username,caja_sesion_id from pagos_manuales where id=$1',[payment.id]);
  assert.deepEqual(saved,{actor_username:'agente1',caja_sesion_id:cajaSesionId});
  const account=await (await get('/api/admin/caja/pasajeros/'+pax,oficina)).json();
  await status(await post('/api/admin/pagos/'+payment.id+'/anular',oficina,
    {version:account.pagos.find(row=>row.id===payment.id)._version,motivo:'Corrección ficticia de oficina'}),200,'anular');
});

test('Oficina no configura, no elimina ni toma decisiones de Administración',async()=>{
  for(const route of ['/api/admin/usuarios','/api/admin/auditoria','/api/admin/estado-sistema','/api/admin/finanzas/cartera',
    '/api/admin/inicio-estudiantil','/api/google-sheets?sheet=CONFIG','/api/admin/configuracion/sucursales',
    '/api/admin/configuracion/cuentas-bancarias','/api/admin/configuracion/plantillas/medica.pdf',
    '/api/admin/importaciones/local']) {
    await status(await get(route,oficina),403,route);
  }
  for(const [route,input] of [
    ['/api/admin/usuarios/agente2',{}],
    ['/api/admin/finanzas/mora/contratos/'+contrato,{}],
    ['/api/admin/atencion/contratos/'+contrato,{}],
    ['/api/admin/configuracion/regla-fecha-cobro',{}],
    ['/api/google-sheets',{sheet:'COLEGIOS',rows:[],deleteIds:['demo']}]
  ]) await status(await post(route,oficina,input),403,'POST '+route);
});

test('Administración revisa pagos, ingresos, egresos, Caja e información para el contador',async()=>{
  assert.equal((await (await get('/api/admin/me',administracion)).json()).role,'administracion');
  for(const route of ['/api/admin/caja','/api/admin/caja/cierres','/api/admin/caja/devoluciones',
    '/api/admin/caja/transferencias','/api/admin/caja/comprobantes','/api/admin/caja/turismo',
    '/api/admin/caja/pasajeros?q=66727','/api/admin/caja/pasajeros/'+pax,'/api/admin/pagos',
    '/api/admin/finanzas/cuentas','/api/admin/finanzas/cartera','/api/admin/finanzas/cartera?exportar=movimientos',
    '/api/admin/finanzas/planes','/api/admin/finanzas/mora/contratos/'+contrato,
    '/api/admin/atencion/inicio','/api/admin/atencion/contratos/'+contrato,'/api/admin/atencion/pasajeros?q=66727']) {
    await status(await get(route,administracion),200,route);
  }
  const detail=await (await get('/api/admin/atencion/contratos/'+contrato,administracion)).json();
  assert.equal(detail.editable,false);
  assert.equal(detail.imprimible,false,'no ofrece descargas que el servidor rechaza');
});

test('Administración lleva la Caja: cobra, concilia, aprueba comprobantes, imputa, egresa, anula y cierra',async()=>{
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Cordoba'}).format(new Date());
  const cajaSesionId=(await (await get('/api/admin/caja',administracion)).json()).actual.id;
  const {rows:[quota]}=await pool.query(`select c.pasajero_id,q.id from cuotas_pasajeros q
    join cuentas_pasajeros_vigentes c on c.id=q.cuenta_id
    where q.monto_centavos>=1000 and q.credito_arrastrado_centavos=0
      and not exists(select 1 from imputaciones_pagos i where i.cuota_id=q.id)
    order by c.pasajero_id,q.numero limit 1`);
  const collect=async(passenger,data)=>{
    const payment={id:randomUUID(),fecha:today,cajaSesionId,concepto:'Cobro ficticio de Administración',...data};
    await status(await post('/api/admin/caja/pasajeros/'+passenger+'/cobrar',administracion,payment),201,data.medio);
    return payment.id;
  };
  const cash=await collect(quota.pasajero_id,{medio:'efectivo',monto:'50'});
  await status(await get('/api/admin/pagos/'+cash+'/comprobante.pdf',administracion),200,'comprobante de cobro');
  await status(await post('/api/admin/finanzas/imputaciones',administracion,
    {id:randomUUID(),pagoId:cash,cuotaId:quota.id,monto:'10'}),201,'imputar');

  const transfer=await collect(pax,{medio:'transferencia',monto:'25',referencia:'TR-FICTICIA-1'});
  await status(await post('/api/admin/caja/conciliar',administracion,{pagoId:transfer,cuenta:'Cuenta ficticia',
    referencia:'MOV-FICTICIO-9',moneda:'ARS',monto:'25',fechaAcreditacion:today}),200,'conciliar');
  const pdf=await PDFDocument.create();pdf.addPage();
  const uploaded=await status(await post('/api/admin/documentos/pasajeros/'+pax,oficina,{id:randomUUID(),
    nombre:'Comprobante ficticio.pdf',mime:'application/pdf',tipo:'comprobante_pago',
    contenidoBase64:Buffer.from(await pdf.save()).toString('base64')}),201,'subir comprobante');
  const proofId=(await uploaded.json()).documento.id;
  await status(await get('/api/admin/documentos/'+proofId+'/archivo',administracion),200,'ver comprobante');
  const {comprobantes}=await (await get('/api/admin/caja/comprobantes',administracion)).json();
  await status(await post('/api/admin/caja/comprobantes/'+proofId+'/revisar',administracion,
    {estado:'aprobado',pagoId:transfer,version:comprobantes.find(row=>row.id===proofId)._version}),200,'aprobar comprobante');

  await status(await post('/api/admin/caja/egreso',administracion,{id:randomUUID(),sesionId:cajaSesionId,
    moneda:'ARS',monto:'5',concepto:'Gasto ficticio de librería'}),200,'egreso');
  const {pagos}=await (await get('/api/admin/caja/pasajeros/'+pax,administracion)).json();
  const other=await collect(pax,{medio:'efectivo',monto:'15'});
  const account=await (await get('/api/admin/caja/pasajeros/'+pax,administracion)).json();
  assert.equal(account.pagos.length,pagos.length+1);
  await status(await post('/api/admin/pagos/'+other+'/anular',administracion,
    {version:account.pagos.find(row=>row.id===other)._version,motivo:'Corrección ficticia de caja'}),200,'anular');
  const {actual}=await (await get('/api/admin/caja',administracion)).json();
  await status(await post('/api/admin/caja/cerrar',administracion,
    {sesionId:cajaSesionId,contado:actual.esperado}),200,'cerrar Caja');
  const {rows}=await pool.query('select distinct actor_username from pagos_manuales where id=any($1::uuid[])',[[cash,transfer,other]]);
  assert.deepEqual(rows,[{actor_username:'agente2'}]);
});

test('Oficina ve la ficha médica de los alumnos y no la modifica; los demás permisos médicos no cambian',async()=>{
  const route='/api/admin/pasajeros/'+pax+'/ficha-medica';
  const negative={tiene:false,detalle:''};
  const record={revision:0,consentimiento:true,datos:{grupoSanguineo:'No sé',cobertura:{tipo:'sin_cobertura'},
    contactos:[{nombre:'Contacto ficticio de respaldo',parentesco:'Madre',telefono:'3795550123'}],
    alergias:negative,medicacion:negative,dieta:negative,cirugias:negative,limitaciones:negative,
    condiciones:['asma'],vacunaAntitetanica:'no_sabe',autorizaciones:{atencionUrgencia:true}}};
  const put=(cookie,input)=>call(route,{cookie,method:'PUT',input});
  await status(await put(admin,record),200,'carga del Administrador');

  const seen=await (await status(await get(route,oficina),200,'Oficina ve')).json();
  assert.deepEqual(seen.ficha.datos.condiciones,['asma']);
  await status(await get(route+'.pdf',oficina),200,'Oficina imprime');
  await status(await put(oficina,{...record,revision:seen.ficha.revision}),403,'Oficina no modifica');
  const {rows:[audit]}=await pool.query(`select count(*)::int as n from eventos_administrativos
    where entidad='ficha_medica' and accion='consultar' and actor_username='agente1'`);
  assert.ok(audit.n>0,'queda registrado quién consultó');

  // Sin cambios: Supervisión lee, Administración no entra y Agencia sigue pudiendo cargar.
  await status(await get(route,supervision),200,'Supervisión lee');
  await status(await put(supervision,{...record,revision:seen.ficha.revision}),403,'Supervisión no modifica');
  await status(await get(route,administracion),403,'Administración no ve');
  await status(await get(route+'.pdf',administracion),403,'Administración no imprime');
  const agency=await (async()=>{
    const response=await post('/api/admin/login',null,{username:'agente5',password:process.env.EAA_AGENTE5_PASSWORD});
    await status(response,200,'agencia');
    return response.headers.get('set-cookie').split(';')[0];
  })();
  await status(await put(agency,{...record,revision:seen.ficha.revision}),200,'Agencia carga');
  assert.equal((await (await get(route,admin)).json()).ficha.revision,seen.ficha.revision+1);
});

test('los contratos cargados por Oficina los ve Supervisión; Administración solo abre comprobantes de pago',async()=>{
  const pdf=await PDFDocument.create();pdf.addPage();
  const uploaded=await status(await post('/api/admin/documentos/contratos/'+contrato,oficina,{id:randomUUID(),
    nombre:'Contrato ficticio firmado.pdf',mime:'application/pdf',tipo:'contrato_firmado',
    contenidoBase64:Buffer.from(await pdf.save()).toString('base64')}),201,'cargar contrato');
  const file='/api/admin/documentos/'+(await uploaded.json()).documento.id+'/archivo';
  await status(await get(file,oficina),200,'Oficina descarga');
  await status(await get(file,supervision),200,'Supervisión descarga');
  const refused=await get(file,administracion);
  assert.ok([403,404].includes(refused.status),'Administración no abre otros documentos: '+refused.status);
});

test('Registro de contratos: Oficina lo edita como Atención, Supervisión y Administración lo consultan y los precios son del Administrador',async()=>{
  const atencion=await assign('agente4','atencion');
  const registro='/api/admin/atencion/registro';
  const row={id:randomUUID(),revision:0,contratoId:null,numero:'999901',anio:2027,colegio:'Colegio Inventado',
    destino:'Destino Inventado',mes:9,mesTexto:'SEP',localidad:'Pueblo Ficticio',vendedor:'',observaciones:'',escaneado:false};
  const prices=registro+'/'+row.id+'/precios';
  const price={revision:0,precio:'1000',precioFecha:'2026-03-02',contado:'900',contadoHasta:'2026-12-31',
    tramos:[{desde:'2026-03-01',monto:'800'}]};
  await status(await post(registro,oficina,row),201,'Oficina agrega');
  await status(await post(registro,oficina,{...row,revision:1,observaciones:'Nota ficticia'}),200,'Oficina edita');

  for(const [label,cookie,puedeEditar,puedeEditarPrecios] of [['Administrador',admin,true,true],['Atención',atencion,true,false],
    ['Oficina',oficina,true,false],['Supervisión',supervision,false,false],['Administración',administracion,false,false]]) {
    const list=await (await status(await get(registro,cookie),200,label+' ve')).json();
    assert.deepEqual([list.puedeEditar,list.puedeEditarPrecios],[puedeEditar,puedeEditarPrecios],label);
    await status(await get(prices,cookie),200,label+' ve el historial');
    await status(await get(registro+'/exportacion',cookie),200,label+' exporta');
  }
  const saved=async()=>(await pool.query(`select (select count(*) from registro_contratos)::int as filas,
    (select count(*) from registro_precios)::int as precios,
    (select observaciones from registro_contratos where id=$1) as nota`,[row.id])).rows[0];
  const before=await saved();
  for(const [label,cookie] of [['Supervisión',supervision],['Administración',administracion]]) {
    await status(await post(registro,cookie,{...row,id:randomUUID(),numero:'999902'}),403,label+' no agrega');
    await status(await post(registro,cookie,{...row,revision:2,observaciones:'Otra'}),403,label+' no edita');
    await status(await post(prices,cookie,price),403,label+' no cambia precios');
  }
  for(const [label,cookie] of [['Oficina',oficina],['Atención',atencion]]) {
    const refused=await status(await post(prices,cookie,price),403,label+' no cambia precios');
    assert.equal((await refused.json()).error,'Solo el Administrador puede cambiar precios.');
  }
  assert.deepEqual(await saved(),before);
  await status(await post(prices,admin,price),201,'el Administrador carga precios');
});

test('una cuenta nueva puede darse de alta con cada perfil de puesto',async()=>{
  for(const perfil of ['oficina','administracion','supervision']) {
    await status(await post('/api/admin/usuarios',admin,
      {id:randomUUID(),username:'puesto_'+perfil,nombre:'Puesto ficticio',perfil,version:null}),201,perfil);
  }
});

test('Administración no vende ni carga, y no entra a lo comercial ni a Configuración',async()=>{
  for(const route of ['/api/admin/comercial','/api/google-sheets?sheet=COLEGIOS','/api/admin/usuarios',
    '/api/admin/auditoria','/api/admin/estado-sistema','/api/admin/turismo/reservas','/api/admin/fichas/'+ficha+'/pdf',
    '/api/admin/configuracion/sucursales','/api/admin/pasajeros/'+pax+'/ficha-medica']) {
    await status(await get(route,administracion),403,route);
  }
});

// Lo que maneja quien lleva la caja: Administración pasa el permiso, Supervisión no.
const cashWrites=()=>[
  ['/api/admin/pagos/'+randomUUID()+'/anular',{}],
  ['/api/admin/caja/abrir',{id:randomUUID(),inicial:{ARS:'0'}}],
  ['/api/admin/caja/egreso',{}],
  ['/api/admin/caja/cerrar',{}],
  ['/api/admin/caja/devoluciones',{}],
  ['/api/admin/caja/conciliar',{}],
  ['/api/admin/caja/comprobantes/'+randomUUID()+'/revisar',{}],
  ['/api/admin/caja/pasajeros/'+pax+'/cobrar',{}],
  ['/api/admin/finanzas/imputaciones',{}],
  ['/api/admin/finanzas/mora/pasajeros/'+pax+'/rehabilitar',{}]
];
const otherWrites=()=>[
  ['/api/public/fichas',{modalidad:'presencial',inscripcionCodigo:'X'}],
  ['/api/google-sheets',{sheet:'COLEGIOS',rows:[{id:randomUUID(),nombre:'Colegio ficticio rechazado'}]}],
  ['/api/admin/comercial',{id:randomUUID()}],
  ['/api/admin/turismo/reservas',{id:randomUUID()}],
  ['/api/admin/pagos',{id:randomUUID(),pasajeroId:pax}],
  ['/api/admin/finanzas/mora/contratos/'+contrato,{}],
  ['/api/admin/atencion/contratos/'+contrato,{}],
  ['/api/admin/documentos/pasajeros/'+pax,{}],
  ['/api/admin/contratos/'+contrato+'/informacion',{}],
  ['/api/admin/inscripciones/contratos/'+contrato,{}],
  ['/api/admin/usuarios/agente1',{}]
];

test('Supervisión no escribe nada y Administración solo maneja Caja: el resto se rechaza',async()=>{
  const before=await count();
  for(const [cookie,rejected] of [[administracion,otherWrites()],[supervision,[...cashWrites(),...otherWrites()]]]) {
    for(const [route,input] of rejected) await status(await post(route,cookie,input),403,'POST '+route);
    await status(await call('/api/admin/pasajeros/'+pax+'/ficha-medica',{cookie,method:'PUT',input:{}}),403,'PUT ficha médica');
  }
  assert.deepEqual(await count(),before);
});

test('Supervisión ve todo en solo lectura',async()=>{
  assert.equal((await (await get('/api/admin/me',supervision)).json()).role,'supervision');
  for(const route of ['/api/admin/atencion/inicio','/api/admin/atencion/pasajeros?q=66727','/api/admin/caja',
    '/api/admin/caja/cierres','/api/admin/pagos','/api/admin/finanzas/cartera','/api/admin/comercial',
    '/api/google-sheets?sheet=COLEGIOS','/api/google-sheets?sheet=PASAJEROS','/api/admin/turismo/reservas',
    '/api/admin/academico/salidas','/api/admin/usuarios','/api/admin/auditoria','/api/admin/estado-sistema',
    '/api/admin/inicio-estudiantil','/api/admin/configuracion/sucursales','/api/admin/fichas/'+ficha+'/pdf']) {
    await status(await get(route,supervision),200,route);
  }
  const detail=await (await get('/api/admin/atencion/contratos/'+contrato,supervision)).json();
  assert.equal(detail.editable,false);
  assert.equal(detail.imprimible,true);
  for(const [cookie,canWrite] of [[supervision,false],[oficina,true]]) {
    assert.equal((await (await get('/api/admin/turismo/reservas',cookie)).json()).canWrite,canWrite,'alta de reservas');
  }
  // Las importaciones de datos son una herramienta de carga: quedan fuera.
  await status(await get('/api/admin/importaciones/local',supervision),403,'importaciones');
});

test('Supervisión ve qué hizo cada persona de oficina en la auditoría existente',async()=>{
  const {eventos}=await (await get('/api/admin/auditoria?usuario=agente1',supervision)).json();
  assert.ok(eventos.length>0);
  assert.deepEqual([...new Set(eventos.map(event=>event.usuario))],['agente1']);
  assert.ok(eventos.some(event=>/caja/i.test(event.entidad)),'registra la apertura de Caja');
  await status(await get('/api/admin/auditoria?usuario=%27%20or%201=1',supervision),400,'usuario inválido');
});
