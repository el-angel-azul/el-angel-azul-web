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

let pool,server,origin,admin,administracion,tesoreria,total,pax,ficha,contrato,claves;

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
  administracion=await assign('agente1','administracion');
  tesoreria=await assign('agente2','tesoreria');
  total=await assign('agente3','total');
  ({rows:[claves]}=await pool.query(`select p.id as pax,p.contrato_id,per.numero_documento as dni,
      ce.numero::text as cliente,c.codigo_contrato as grupal,ci.numero as individual,ci.ficha_id
    from pasajeros p join personas per on per.id=p.persona_id join contratos c on c.id=p.contrato_id
    join clientes_estudiantiles ce on ce.persona_id=per.id join contratos_individuales ci on ci.pasajero_id=p.id
    where per.nombre='Lucía'`));
  ({pax,contrato_id:contrato,ficha_id:ficha}=claves);
});
test.after(async()=>{await new Promise(resolve=>server.close(resolve));await pool.close();});

const adminAccess=require('../lib/admin-access');
const notRefused=async(response,label)=>{
  assert.ok(![401,403].includes(response.status),label+' → '+response.status+' '+await response.clone().text().then(text=>text.slice(0,200)));
  return response;
};
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Cordoba'}).format(new Date());

test('Administración encuentra al cliente por DNI, número de cliente y número de contrato',async()=>{
  for(const key of ['dni','cliente','grupal','individual']) {
    assert.ok(claves[key],'falta el dato de prueba: '+key);
    const query='?'+new URLSearchParams({q:claves[key]});
    const attention=await (await status(await get('/api/admin/atencion/pasajeros'+query,administracion),200,key)).json();
    assert.ok(attention.rows.some(row=>row.id===pax),'Atención por '+key);
    const cash=await (await status(await get('/api/admin/caja/pasajeros'+query,administracion),200,key)).json();
    assert.ok(cash.pasajeros.some(row=>row.id===pax),'cuenta del pasajero por '+key);
  }
});

test('Administración hace todo el trámite: inscribe, vende estudiantil y turismo, carga, imprime y reincorpora',async()=>{
  const me=await (await get('/api/admin/me',administracion)).json();
  assert.equal(me.role,'administracion');
  assert.equal(me.registraCobros,false,'por defecto deriva los cobros a Caja');
  for(const route of ['/api/admin/atencion/inicio','/api/admin/atencion/mora','/api/admin/atencion/contratos',
    '/api/admin/atencion/contratos/'+contrato,'/api/admin/atencion/registro','/api/google-sheets?sheet=COLEGIOS',
    '/api/public/colegios','/api/admin/turismo/reservas','/api/admin/turismo/consultas','/api/admin/comercial',
    '/api/admin/comercial/productos','/api/admin/academico/salidas','/api/admin/fichas/'+ficha+'/pdf',
    '/api/admin/atencion/pasajeros/'+pax+'/chequera.pdf','/api/admin/caja/pasajeros/'+pax,
    '/api/admin/finanzas/pasajeros/'+pax]) {
    await status(await get(route,administracion),200,route);
  }
  // La ficha operativa sale del contrato firmado: pasa el permiso y recibe el aviso de que falta.
  const summary=await status(await get('/api/admin/atencion/contratos/'+contrato+'/ficha-operativa.pdf',administracion),409,'ficha operativa');
  assert.match((await summary.json()).error,/contrato firmado/);
  const detail=await (await get('/api/admin/atencion/contratos/'+contrato,administracion)).json();
  assert.equal(detail.imprimible,true,'descarga los contratos firmados');

  await status(await post('/api/public/fichas',administracion,{modalidad:'presencial',inscripcionCodigo:'X'}),400,'ficha presencial');
  // Sin límites por rol de venta: vende a nombre de otra persona del equipo.
  await status(await post('/api/admin/comercial',administracion,{id:randomUUID(),titulo:'Venta ficticia de administración',
    detalle:'Contacto ficticio de mostrador',vendedor:'agente2',
    colegioId:(await pool.query('select id from colegios limit 1')).rows[0].id}),201,'venta');
  // Trámite que antes pedía al Administrador: no se rechaza por perfil.
  for(const route of ['/api/admin/atencion/contratos/'+contrato,'/api/admin/atencion/contratos/'+contrato+'/adenda',
    '/api/admin/atencion/contratos/'+contrato+'/contrato-firmado']) {
    await notRefused(await post(route,administracion,{}),'POST '+route);
  }
  await notRefused(await post('/api/admin/atencion/fichas/'+ficha+'/revision',administracion,{estado:'rechazada'}),'rechazar ficha');
});

test('Administración no ve la plata: sin Caja, sin saldos ni totales de ingresos, egresos o caja',async()=>{
  for(const route of ['/api/admin/caja','/api/admin/caja/cierres','/api/admin/caja/devoluciones',
    '/api/admin/caja/transferencias','/api/admin/caja/comprobantes','/api/admin/caja/turismo','/api/admin/pagos',
    '/api/admin/finanzas/cuentas','/api/admin/finanzas/cartera','/api/admin/finanzas/cartera?exportar=movimientos',
    '/api/admin/inicio-estudiantil','/api/admin/usuarios','/api/admin/auditoria','/api/admin/estado-sistema',
    '/api/google-sheets?sheet=CONFIG','/api/admin/configuracion/sucursales','/api/admin/configuracion/cuentas-bancarias',
    '/api/admin/importaciones/local']) {
    await status(await get(route,administracion),403,route);
  }
});

test('Administración decide liberados, bajas, refinanciaciones y observaciones de mora; precios, productos, planes y regla de mora no',async()=>{
  const other=randomUUID();
  for(const route of ['/api/admin/atencion/contratos/'+contrato+'/liberados/asignar',
    '/api/admin/atencion/pasajeros/'+pax+'/refinanciaciones/'+other+'/decision',
    '/api/admin/atencion/pasajeros/'+pax+'/bajas/'+other+'/decision',
    '/api/admin/atencion/pasajeros/'+pax+'/bajas/'+other+'/aprobar-liquidacion',
    '/api/admin/finanzas/mora/pasajeros/'+pax+'/observar']) {
    await notRefused(await post(route,administracion,{}),'POST '+route);
  }
  await status(await get('/api/admin/atencion/pasajeros/'+pax+'/refinanciaciones',administracion),200,'ve las refinanciaciones');
  for(const route of ['/api/admin/comercial/productos','/api/admin/finanzas/planes/'+randomUUID(),
    '/api/admin/atencion/registro/'+randomUUID()+'/precios']) {
    await status(await post(route,administracion,{}),403,'POST '+route);
  }
});

test('Administración ve la cuenta de cada pasajero pero ningún total de plata: ni por contrato, ni de ingresos, egresos o caja',async()=>{
  const money=['total','pagado','pendiente','favor','sin_imputar','saldo_cancelado_por_bajas','deuda_vencida_por_bajas','devoluciones_pendientes',
    'devoluciones_registradas','retenciones_por_bajas','cobrado_sin_distribuir_por_bajas'];
  const keys=(row,names)=>names.filter(name=>Object.hasOwn(row,name));
  // La cuenta y las cuotas de un pasajero: sí.
  const account=await (await status(await get('/api/admin/atencion/pasajeros/'+pax,administracion),200,'cuenta del pasajero')).json();
  assert.ok(account.cuenta.cuotas.length>0&&account.cuenta.saldo_centavos!==undefined);
  const cash=await (await status(await get('/api/admin/caja/pasajeros/'+pax,administracion),200,'cuenta en Caja')).json();
  assert.ok(cash.cuotas.length>0);
  await status(await get('/api/admin/atencion/mora',administracion),200,'mora');
  // Los totales por contrato: no.
  const listing=await (await status(await get('/api/admin/atencion/contratos/listado',administracion),200,'listado')).json();
  assert.ok(listing.rows.length>0);
  for(const row of listing.rows) assert.deepEqual(keys(row,money),[],'listado de contratos');
  const statement=await (await status(await get('/api/admin/atencion/contratos/'+contrato+'/cuenta',administracion),200,'cuenta grupal')).json();
  assert.deepEqual(keys(statement,money),[],'cuenta grupal');
  assert.ok(statement.cuentas>=0&&statement.codigo_contrato);
  await status(await get('/api/admin/atencion/contratos/'+contrato+'/cuenta?exportar=1',administracion),403,'exportar la cuenta grupal');
  await status(await get('/api/admin/atencion/contratos/'+contrato+'/cuenta?detalle=1',administracion),403,'detalle de la cuenta grupal');
  await status(await get('/api/admin/finanzas/contratos/'+contrato+'/simular-segundo-vencimiento?fecha=2027-08-15',administracion),403,'simulación grupal');
  // Total y Caja sí los ven.
  for(const [label,cookie] of [['Total',total],['Caja',tesoreria]]) {
    const full=await (await status(await get('/api/admin/atencion/contratos/'+contrato+'/cuenta',cookie),200,label)).json();
    assert.deepEqual(keys(full,['total','pagado','pendiente','favor']),['total','pagado','pendiente','favor'],label);
    const rows=(await (await get('/api/admin/atencion/contratos/listado',cookie)).json()).rows;
    assert.ok(rows.some(row=>Object.hasOwn(row,'pendiente')),label+' listado');
  }
});

test('Administración deriva los cobros a Caja salvo que se habilite el único permiso de cobros',async()=>{
  const collect='/api/admin/caja/pasajeros/'+pax+'/cobrar';
  const payment={id:randomUUID(),fecha:today(),monto:'1500',medio:'efectivo',concepto:'Cobro ficticio de administración'};
  const writes=[[collect,payment],['/api/admin/pagos',{...payment,id:randomUUID(),pasajeroId:pax}],
    ['/api/admin/caja/abrir',{id:randomUUID(),inicial:{ARS:'0'}}],['/api/admin/caja/egreso',{}],
    ['/api/admin/caja/cerrar',{}],['/api/admin/caja/devoluciones',{}],['/api/admin/caja/conciliar',{}],
    ['/api/admin/caja/comprobantes/'+randomUUID()+'/revisar',{}],['/api/admin/finanzas/imputaciones',{}]];
  const before=await count();
  for(const [route,input] of writes) await status(await post(route,administracion,input),403,'POST '+route);
  assert.deepEqual(await count(),before);

  assert.equal(adminAccess.administracionRegistraCobros(),false);
  process.env.EAA_ADMINISTRACION_COBRA='1';
  try {
    assert.equal((await (await get('/api/admin/me',administracion)).json()).registraCobros,true);
    await status(await get('/api/admin/caja',administracion),200,'Caja con el permiso');
    const cajaSesionId=randomUUID();
    await status(await post('/api/admin/caja/abrir',administracion,{id:cajaSesionId,inicial:{ARS:'0'}}),200,'abrir Caja');
    await status(await post(collect,administracion,{...payment,cajaSesionId}),201,'cobrar con el permiso');
    const {rows:[saved]}=await pool.query('select actor_username from pagos_manuales where id=$1',[payment.id]);
    assert.equal(saved.actor_username,'agente1');
  } finally {
    delete process.env.EAA_ADMINISTRACION_COBRA;
  }
  await status(await get('/api/admin/caja',administracion),403,'sin el permiso vuelve a derivar');
});

test('Caja lleva la plata y toda la administración: cobra, concilia, aprueba comprobantes, imputa, egresa, anula y cierra',async()=>{
  assert.equal((await (await get('/api/admin/me',tesoreria)).json()).role,'tesoreria');
  // Hay un solo turno por día: si la prueba anterior no lo abrió, lo abre Caja.
  if(!(await (await get('/api/admin/caja',tesoreria)).json()).actual) {
    await status(await post('/api/admin/caja/abrir',tesoreria,{id:randomUUID(),inicial:{ARS:'0'}}),200,'abrir Caja');
  }
  const cajaSesionId=(await (await get('/api/admin/caja',tesoreria)).json()).actual.id;
  const {rows:[quota]}=await pool.query(`select c.pasajero_id,q.id from cuotas_pasajeros q
    join cuentas_pasajeros_vigentes c on c.id=q.cuenta_id
    where q.monto_centavos>=1000 and q.credito_arrastrado_centavos=0
      and not exists(select 1 from imputaciones_pagos i where i.cuota_id=q.id)
    order by c.pasajero_id,q.numero limit 1`);
  const collect=async(passenger,data)=>{
    const payment={id:randomUUID(),fecha:today(),cajaSesionId,concepto:'Cobro ficticio de Caja',...data};
    await status(await post('/api/admin/caja/pasajeros/'+passenger+'/cobrar',tesoreria,payment),201,data.medio);
    return payment.id;
  };
  const cash=await collect(quota.pasajero_id,{medio:'efectivo',monto:'50'});
  await status(await get('/api/admin/pagos/'+cash+'/comprobante.pdf',tesoreria),200,'comprobante de cobro');
  await status(await post('/api/admin/finanzas/imputaciones',tesoreria,
    {id:randomUUID(),pagoId:cash,cuotaId:quota.id,monto:'10'}),201,'imputar');

  const transfer=await collect(pax,{medio:'transferencia',monto:'25',referencia:'TR-FICTICIA-1'});
  await status(await post('/api/admin/caja/conciliar',tesoreria,{pagoId:transfer,cuenta:'Cuenta ficticia',
    referencia:'MOV-FICTICIO-9',moneda:'ARS',monto:'25',fechaAcreditacion:today()}),200,'conciliar');
  const pdf=await PDFDocument.create();pdf.addPage();
  const uploaded=await status(await post('/api/admin/documentos/pasajeros/'+pax,administracion,{id:randomUUID(),
    nombre:'Comprobante ficticio.pdf',mime:'application/pdf',tipo:'comprobante_pago',
    contenidoBase64:Buffer.from(await pdf.save()).toString('base64')}),201,'Administración sube el comprobante');
  const proofId=(await uploaded.json()).documento.id;
  await status(await get('/api/admin/documentos/'+proofId+'/archivo',tesoreria),200,'ver comprobante');
  const {comprobantes}=await (await get('/api/admin/caja/comprobantes',tesoreria)).json();
  await status(await post('/api/admin/caja/comprobantes/'+proofId+'/revisar',tesoreria,
    {estado:'aprobado',pagoId:transfer,version:comprobantes.find(row=>row.id===proofId)._version}),200,'aprobar comprobante');

  await status(await post('/api/admin/caja/egreso',tesoreria,{id:randomUUID(),sesionId:cajaSesionId,
    moneda:'ARS',monto:'5',concepto:'Gasto ficticio de librería'}),200,'egreso');
  for(const route of ['/api/admin/caja/cierres','/api/admin/caja/devoluciones','/api/admin/caja/transferencias',
    '/api/admin/pagos','/api/admin/finanzas/cuentas','/api/admin/finanzas/cartera','/api/admin/finanzas/planes']) {
    await status(await get(route,tesoreria),200,route);
  }
  const other=await collect(pax,{medio:'efectivo',monto:'15'});
  const account=await (await get('/api/admin/caja/pasajeros/'+pax,tesoreria)).json();
  await status(await post('/api/admin/pagos/'+other+'/anular',tesoreria,
    {version:account.pagos.find(row=>row.id===other)._version,motivo:'Corrección ficticia de caja'}),200,'anular');

  // Administración anula los cobros y ve la cuenta, pero no entra a Caja.
  const again=await collect(pax,{medio:'efectivo',monto:'12'});
  const seen=await (await status(await get('/api/admin/caja/pasajeros/'+pax,administracion),200,'cuenta')).json();
  await status(await post('/api/admin/pagos/'+again+'/anular',administracion,
    {version:seen.pagos.find(row=>row.id===again)._version,motivo:'Corrección ficticia de administración'}),200,'Administración anula');
  await status(await get('/api/admin/pagos/'+again+'/comprobante.pdf',administracion),200,'Administración imprime el comprobante');

  const {actual}=await (await get('/api/admin/caja',tesoreria)).json();
  await status(await post('/api/admin/caja/cerrar',tesoreria,
    {sesionId:cajaSesionId,contado:actual.esperado}),200,'cerrar Caja');
  const {rows}=await pool.query('select distinct actor_username from pagos_manuales where id=any($1::uuid[])',[[cash,transfer,other,again]]);
  assert.deepEqual(rows,[{actor_username:'agente2'}]);
});

test('solo Total y el Administrador gestionan cuentas: Caja y Administración no',async()=>{
  for(const [label,cookie] of [['Caja',tesoreria],['Administración',administracion]]) {
    await status(await post('/api/admin/usuarios',cookie,{id:randomUUID(),username:'puesto_intruso',nombre:'Puesto ficticio',
      perfil:'administracion',version:null}),403,label+' no crea cuentas');
  }
});

test('Caja no configura ni supervisa: usuarios, auditoría, Configuración e importaciones son del perfil Total',async()=>{
  for(const route of ['/api/admin/usuarios','/api/admin/auditoria','/api/admin/estado-sistema',
    '/api/google-sheets?sheet=CONFIG','/api/admin/configuracion/sucursales','/api/admin/importaciones/local']) {
    await status(await get(route,tesoreria),403,route);
  }
  for(const [route,input] of [['/api/admin/usuarios/agente1',{}],['/api/admin/configuracion/regla-fecha-cobro',{}],
    ['/api/admin/configuracion/cuentas-bancarias',{}]]) await status(await post(route,tesoreria,input),403,'POST '+route);
  // Todo el trámite de administración y los precios del Registro: sí.
  for(const route of ['/api/admin/atencion/inicio','/api/admin/atencion/contratos/'+contrato,'/api/admin/turismo/reservas',
    '/api/admin/comercial','/api/admin/inicio-estudiantil']) await status(await get(route,tesoreria),200,route);
});

test('Total ve y puede todo, incluida la plata, y es el único que supervisa lo que hace el resto',async()=>{
  assert.equal((await (await get('/api/admin/me',total)).json()).role,'total');
  for(const route of ['/api/admin/atencion/inicio','/api/admin/atencion/pasajeros?q=66727','/api/admin/caja',
    '/api/admin/caja/cierres','/api/admin/pagos','/api/admin/finanzas/cartera','/api/admin/comercial',
    '/api/google-sheets?sheet=COLEGIOS','/api/google-sheets?sheet=PASAJEROS','/api/google-sheets?sheet=CONFIG',
    '/api/admin/turismo/reservas','/api/admin/academico/salidas','/api/admin/usuarios','/api/admin/auditoria',
    '/api/admin/estado-sistema','/api/admin/inicio-estudiantil','/api/admin/configuracion/sucursales',
    '/api/admin/fichas/'+ficha+'/pdf']) {
    await status(await get(route,total),200,route);
  }
  const detail=await (await get('/api/admin/atencion/contratos/'+contrato,total)).json();
  assert.equal(detail.editable,true,'edita el contrato grupal');
  assert.equal(detail.imprimible,true);
  assert.equal((await (await get('/api/admin/turismo/reservas',total)).json()).canWrite,true,'carga reservas');
  // Supervisa: ve qué hizo cada persona. Los otros perfiles no tienen esa pantalla.
  const {eventos}=await (await get('/api/admin/auditoria?usuario=agente2',total)).json();
  assert.ok(eventos.length>0);
  assert.deepEqual([...new Set(eventos.map(event=>event.usuario))],['agente2']);
  await status(await get('/api/admin/auditoria?usuario=%27%20or%201=1',total),400,'usuario inválido');
  // Cargar contratos y alumnos y registrar plata: no se rechaza por perfil.
  await notRefused(await post('/api/admin/atencion/contratos/'+contrato,total,{}),'editar contrato grupal');
  await notRefused(await post('/api/admin/finanzas/mora/pasajeros/'+pax+'/rehabilitar',total,{}),'rehabilitar');
  // Total también crea y administra las cuentas del panel.
  await status(await post('/api/admin/usuarios',total,{id:randomUUID(),username:'puesto_creada_por_total',nombre:'Puesto ficticio',
    perfil:'administracion',version:null}),201,'Total crea cuentas');
  const {cuentas}=await (await status(await get('/api/admin/usuarios',total),200,'Total lista cuentas')).json();
  const created=cuentas.find(account=>account.usuario==='puesto_creada_por_total');
  await status(await post('/api/admin/usuarios/puesto_creada_por_total',total,{nombre:created.nombre,activo:false,version:created.version,
    perfil:'administracion'}),200,'Total modifica cuentas');
});

test('la ficha médica la ven, imprimen y modifican Administración, Caja y Total; Atención no',async()=>{
  const route='/api/admin/pasajeros/'+pax+'/ficha-medica';
  const negative={tiene:false,detalle:''};
  const record={revision:0,consentimiento:true,datos:{grupoSanguineo:'No sé',cobertura:{tipo:'sin_cobertura'},
    contactos:[{nombre:'Contacto ficticio de respaldo',parentesco:'Madre',telefono:'3795550123'}],
    alergias:negative,medicacion:negative,dieta:negative,cirugias:negative,limitaciones:negative,
    condiciones:['asma'],vacunaAntitetanica:'no_sabe',autorizaciones:{atencionUrgencia:true}}};
  const put=(cookie,input)=>call(route,{cookie,method:'PUT',input});
  await status(await put(admin,record),200,'carga del Administrador');

  const seen=await (await status(await get(route,administracion),200,'Administración ve')).json();
  assert.deepEqual(seen.ficha.datos.condiciones,['asma']);
  await status(await get(route+'.pdf',administracion),200,'Administración imprime');
  await status(await put(administracion,{...record,revision:seen.ficha.revision}),200,'Administración modifica');
  const {rows:[saved]}=await pool.query(`select count(*)::int as n from eventos_administrativos
    where entidad='ficha_medica' and accion<>'consultar' and actor_username='agente1'`);
  assert.ok(saved.n>0,'queda registrado quién la modificó');
  const {rows:[audit]}=await pool.query(`select count(*)::int as n from eventos_administrativos
    where entidad='ficha_medica' and accion='consultar' and actor_username='agente1'`);
  assert.ok(audit.n>0,'queda registrado quién consultó');
  for(const [label,cookie] of [['Caja',tesoreria],['Total',total]]) {
    const current=await (await status(await get(route,cookie),200,label+' ve')).json();
    await status(await put(cookie,{...record,revision:current.ficha.revision}),200,label+' modifica');
  }
});

test('los contratos firmados cargados por Administración los abren todos los perfiles',async()=>{
  const pdf=await PDFDocument.create();pdf.addPage();
  const uploaded=await status(await post('/api/admin/documentos/contratos/'+contrato,administracion,{id:randomUUID(),
    nombre:'Contrato ficticio firmado.pdf',mime:'application/pdf',tipo:'contrato_firmado',
    contenidoBase64:Buffer.from(await pdf.save()).toString('base64')}),201,'cargar contrato');
  const file='/api/admin/documentos/'+(await uploaded.json()).documento.id+'/archivo';
  for(const [label,cookie] of [['Administración',administracion],['Caja',tesoreria],['Total',total]]) {
    await status(await get(file,cookie),200,label+' descarga');
  }
});

test('Registro de contratos: Administración, Caja y Total lo editan; los precios son de Caja y Total',async()=>{
  const atencion=await assign('agente4','atencion');
  const registro='/api/admin/atencion/registro';
  const row={id:randomUUID(),revision:0,contratoId:null,numero:'999901',anio:2027,colegio:'Colegio Inventado',
    destino:'Destino Inventado',mes:9,mesTexto:'SEP',localidad:'Pueblo Ficticio',vendedor:'',observaciones:'',escaneado:false};
  const prices=registro+'/'+row.id+'/precios';
  const price={revision:0,precio:'1000',precioFecha:'2026-03-02',contado:'900',contadoHasta:'2026-12-31',
    tramos:[{desde:'2026-03-01',monto:'800'}]};
  await status(await post(registro,administracion,row),201,'Administración agrega');
  await status(await post(registro,administracion,{...row,revision:1,observaciones:'Nota ficticia'}),200,'Administración edita');

  await status(await post(registro,atencion,{...row,id:randomUUID()}),403,'Atención solo consulta');
  for(const [label,cookie,puedeEditarPrecios] of [['Administrador',admin,true],['Atención',atencion,false],
    ['Administración',administracion,false],['Caja',tesoreria,true],['Total',total,true]]) {
    const list=await (await status(await get(registro,cookie),200,label+' ve')).json();
    assert.deepEqual([list.puedeEditar,list.puedeEditarPrecios],[label!=='Atención',puedeEditarPrecios],label);
    await status(await get(prices,cookie),200,label+' ve el historial');
    await status(await get(registro+'/exportacion',cookie),200,label+' exporta');
  }
  const saved=async()=>(await pool.query(`select (select count(*) from registro_contratos)::int as filas,
    (select count(*) from registro_precios)::int as precios,
    (select observaciones from registro_contratos where id=$1) as nota`,[row.id])).rows[0];
  const before=await saved();
  for(const [label,cookie] of [['Atención',atencion],['Administración',administracion]]) {
    const refused=await status(await post(prices,cookie,price),403,label+' no cambia precios');
    if(label!=='Atención') assert.equal((await refused.json()).error,'Solo el Administrador puede cambiar precios.');
  }
  assert.deepEqual(await saved(),before);
  await status(await post(prices,tesoreria,price),201,'Caja carga precios');
});

test('una cuenta nueva puede darse de alta con cada perfil de puesto y los perfiles anteriores ya no existen',async()=>{
  for(const perfil of ['total','tesoreria','administracion']) {
    await status(await post('/api/admin/usuarios',admin,
      {id:randomUUID(),username:'puesto_'+perfil,nombre:'Puesto ficticio',perfil,version:null}),201,perfil);
  }
  for(const perfil of ['oficina','supervision']) {
    await status(await post('/api/admin/usuarios',admin,
      {id:randomUUID(),username:'viejo_'+perfil,nombre:'Puesto ficticio',perfil,version:null}),400,perfil);
  }
});

const ID='11111111-1111-4111-8111-111111111111';
const PASSENGER='/api/admin/atencion/pasajeros/'+ID;

test('cada perfil se traduce al rol que cubre su tarea (tabla de permisos)',()=>{
  const {access}=adminAccess;
  const cases=[
    // [perfil, método, ruta, esperado]
    ['total','GET','/api/admin/caja',{role:'admin'}],
    ['total','POST','/api/admin/caja/abrir',{role:'caja'}],
    ['total','POST','/api/admin/finanzas/mora/pasajeros/'+ID+'/rehabilitar',{role:'caja'}],
    ['total','GET','/api/admin/auditoria',{role:'admin'}],
    ['total','POST',PASSENGER+'/reincorporaciones',{role:'admin'}],
    ['tesoreria','GET','/api/admin/caja/cierres',{role:'admin'}],
    ['tesoreria','POST','/api/admin/pagos/'+ID+'/anular',{role:'caja'}],
    ['tesoreria','GET','/api/admin/auditoria',{denied:true}],
    ['tesoreria','GET','/api/admin/usuarios',{denied:true}],
    ['tesoreria','POST',PASSENGER+'/reincorporaciones',{role:'admin'}],
    ['administracion','POST',PASSENGER+'/reincorporaciones',{role:'atencion'}],
    ['administracion','POST',PASSENGER+'/reincorporaciones/simulacion',{role:'atencion'}],
    ['administracion','GET','/api/admin/atencion/registro',{role:'atencion'}],
    ['administracion','POST','/api/admin/atencion/registro',{role:'atencion'}],
    ['administracion','POST','/api/admin/pagos/'+ID+'/anular',{role:'caja'}],
    ['administracion','POST','/api/admin/finanzas/mora/pasajeros/'+ID+'/rehabilitar',{role:'caja'}],
    ['administracion','GET','/api/admin/caja/pasajeros/'+ID,{role:'caja'}],
    ['administracion','GET','/api/admin/pagos/'+ID+'/comprobante.pdf',{role:'caja'}],
    ['administracion','GET','/api/admin/caja',{denied:true}],
    ['administracion','GET','/api/admin/pagos',{denied:true}],
    ['administracion','GET','/api/admin/finanzas/cartera',{denied:true}],
    ['administracion','POST','/api/admin/caja/pasajeros/'+ID+'/cobrar',{denied:true}],
    ['administracion','POST','/api/admin/pagos',{denied:true}],
    ['administracion','POST','/api/admin/finanzas/imputaciones',{denied:true}],
    ['administracion','PUT','/api/admin/pasajeros/'+ID+'/ficha-medica',{role:'agencia'}],
    ['atencion','PUT','/api/admin/pasajeros/'+ID+'/ficha-medica',{denied:true}],
    ['atencion_turismo','PUT','/api/admin/pasajeros/'+ID+'/ficha-medica',{denied:true}],
    ['administracion','GET','/api/admin/pasajeros/'+ID+'/ficha-medica',{role:'agencia'}],
    ['administracion','GET','/api/admin/turismo/reservas',{role:'agencia'}],
    ['administracion','GET','/api/admin/comercial',{role:'admin'}],
    ['administracion','POST','/api/admin/comercial',{role:'admin'}]
  ];
  for(const [profile,method,path,expected] of cases) {
    const result=access(profile,method,path);
    if(expected.denied) assert.ok(result.denied,profile+' '+method+' '+path+' debería rechazarse: '+JSON.stringify(result));
    else assert.deepEqual(result,expected,profile+' '+method+' '+path);
  }
  // La cuenta admin es la del dueño: todo lo que puede Total, con las mismas reglas.
  for(const [profile,method,path] of cases.filter(([profile])=>profile==='total').concat([['total','POST','/api/admin/caja/reabrir'],['total','POST','/api/admin/usuarios/agente1']])) {
    assert.deepEqual(access('admin',method,path),access(profile,method,path),'admin '+method+' '+path);
  }
  // Con el permiso de cobros, Administración cobra, imputa y abre Caja con las reglas de Caja.
  process.env.EAA_ADMINISTRACION_COBRA='1';
  try {
    for(const [method,path] of [['POST','/api/admin/caja/pasajeros/'+ID+'/cobrar'],['POST','/api/admin/pagos'],
      ['POST','/api/admin/finanzas/imputaciones'],['GET','/api/admin/caja'],['POST','/api/admin/caja/abrir']]) {
      assert.equal(access('administracion',method,path).role,'caja',method+' '+path);
    }
    assert.ok(access('administracion','GET','/api/admin/finanzas/cartera').denied,'la cartera sigue siendo de Caja y Total');
  } finally {
    delete process.env.EAA_ADMINISTRACION_COBRA;
  }
  assert.deepEqual(access('total','GET','/api/admin/me'),{});
});

test('un perfil sin permisos de plata no escribe en la base con pedidos rechazados',async()=>{
  const before=await count();
  const rejected=[['/api/admin/caja/abrir',{id:randomUUID(),inicial:{ARS:'0'}}],['/api/admin/caja/egreso',{}],
    ['/api/admin/pagos',{id:randomUUID(),pasajeroId:pax}],['/api/admin/usuarios/agente2',{}],
    ['/api/admin/configuracion/regla-fecha-cobro',{}],['/api/google-sheets',{sheet:'COLEGIOS',rows:[],deleteIds:['demo']}]];
  for(const [route,input] of rejected) await status(await post(route,administracion,input),403,'POST '+route);
  assert.deepEqual(await count(),before);
});
