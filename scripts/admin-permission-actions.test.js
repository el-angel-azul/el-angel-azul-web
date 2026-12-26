const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
 EAA_ADMIN_PASSWORD:'Prueba-permisos-admin-42',EAA_AGENTE1_PASSWORD:'Prueba-permisos-atencion-42',EAA_ATENCION_USERS:'agente1',
 EAA_AGENTE2_PASSWORD:'Prueba-permisos-caja-42',EAA_CAJA_USERS:'agente2',EAA_AGENTE3_PASSWORD:'Prueba-permisos-vendedor-42',EAA_VENTAS_USERS:'agente3',
 EAA_AGENTE4_PASSWORD:'Prueba-permisos-operaciones-42',EAA_OPERACIONES_USERS:'agente4',EAA_AGENTE5_PASSWORD:'Prueba-permisos-agencia-42'});
const db=require('../lib/db');
const {createAppServer}=require('../server');
const validationErrors={
 'editar-productos':'Revisá los datos del registro.',
 'aprobar-ficha':'No encontramos esa ficha.',
 cobrar:'Falta el identificador del pago. Recargá el formulario.',
 anular:'Escribí el motivo de anulación (entre 3 y 500 caracteres).',
 'reabrir-caja':'Identificador de Caja inválido.',
 conciliar:'Identificador de Caja inválido.',
 'editar-logistica':'Revisá la versión y las actividades del itinerario.',
 'autorizar-lista':'Confirmá la revisión de la lista antes de autorizarla.',
 'decidir-refinanciacion':'Identificá a quien autorizó la decisión.',
 'configurar-plan':'No encontramos ese plan.',
 'confirmar-cuenta':'No encontramos ese pasajero.',
 imputar:'Elegí un pago y una cuota válidos.',
 'configurar-mora':'Revisá la vigencia, los días hábiles y las fechas de feriados del calendario.',
 'configurar-fecha-cobro':'Elegí una modalidad válida: solo hoy, o entre 1 y 90 días atrás o adelante.',
 'configurar-recargo':'Ingresá el recargo en pesos, con hasta dos decimales. Cero significa sin recargo.',
 'inscripcion-presencial':'Elegí un contrato desde Atención para registrar la inscripción presencial.',
 'generar-codigo-contrato':'No se guardó el pedido: Falta el id del contrato.'
};
test('cada celda informativa coincide con la guarda HTTP real y las sondas no escriben datos',async()=>{
 const {permissionActions}=await import('data:text/javascript;base64,'+readFileSync(require.resolve('../assets/js/modules/admin-permissions.js')).toString('base64'));
 const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'?await require('./helpers/postgres-local').crearPostgresLocal():await require('./helpers/pglite-pool').crearPoolLocal();
 db.__test.setPool(pool);const server=createAppServer();
 try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
  const tables=['eventos_administrativos','pagos_manuales','imputaciones_pagos','conciliaciones_transferencia','fichas_adhesion','logistica_contingentes','autorizaciones_lista_contingente','viajes',
    'condiciones_planes','cuentas_pasajeros','cuotas_pasajeros','reglas_mora_contrato','regla_fecha_cobro','valor_recargo','recargos_cobrados','numeracion_estudiantil','contratos'];
  const record=randomUUID();
  const request=(action,cookie)=>fetch(base+action.path.replaceAll(':id',record),{method:action.method,
    headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),'Content-Type':'application/json'},
    ...(action.method==='POST'?{body:JSON.stringify(action.body||{})}:{})});
  // Un perfil nuevo en PROFILES pasaría el filtro de perfiles conocidos: antes necesita su propia lista en el dispatcher
  // o su traducción en lib/admin-access.js.
  assert.deepEqual(require('../lib/admin-users').PROFILES,['admin','agencia','atencion','atencion_turismo','caja','vendedor','operaciones','total','tesoreria','administracion']);
  for(const action of permissionActions) assert.equal((await request(action)).status,401,action.id+' requiere sesión');
  process.env.EAA_USUARIO_PUESTO_COMBINADO_PASSWORD='Prueba-permisos-combinados-42';
  await require('../lib/admin-users').create({id:randomUUID(),username:'puesto_combinado',nombre:'Puesto ficticio',perfil:'atencion_turismo',version:null},'admin');
  const posts=['total','tesoreria','administracion'];
  for(const perfil of posts) {
    process.env['EAA_USUARIO_PUESTO_'+perfil.toUpperCase()+'_PASSWORD']='Prueba-permisos-puesto-42';
    await require('../lib/admin-users').create({id:randomUUID(),username:'puesto_'+perfil,nombre:'Puesto ficticio',perfil,version:null},'admin');
  }
  const profiles=[['admin','admin'],['agente1','atencion'],['agente2','caja'],['agente3','vendedor'],['agente4','operaciones'],['agente5','agencia'],['puesto_combinado','atencion_turismo'],
    ...posts.map(perfil=>['puesto_'+perfil,perfil])];
  for(const [user,profile] of profiles) {
    const login=await fetch(base+'/api/admin/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({username:user,password:process.env['EAA_USUARIO_'+user.toUpperCase()+'_PASSWORD']||process.env['EAA_'+user.toUpperCase()+'_PASSWORD']})});
    assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
    for(let tries=0;;tries++) {
      if((await pool.query("select 1 from eventos_administrativos where entidad='sesion_admin' and accion='ingresar' and actor_username=$1",[user])).rows.length) break;
      assert.ok(tries<100,'El login debe quedar auditado antes de medir las sondas');
      await new Promise(resolve=>setTimeout(resolve,10));
    }
    const baseline=Object.fromEntries(await Promise.all(tables.map(async table=>[table,(await pool.query('select count(*)::int as n from '+table)).rows[0].n])));
    for(const action of permissionActions) {
      const response=await request(action,cookie);
      const payload=await response.json();
      const allowed=action.profiles.includes(profile);
      assert.equal(response.status,allowed?action.status:403,profile+' '+action.method+' '+action.path+' '+JSON.stringify(payload));
      if(allowed&&action.method==='POST') assert.equal(payload.error,validationErrors[action.id],action.id+' debe alcanzar el handler real');
      if(allowed&&action.method==='GET') assert.equal(payload.ok,true,action.id+' debe devolver la lectura real');
    }
    for(const table of tables) assert.equal((await pool.query('select count(*)::int as n from '+table)).rows[0].n,baseline[table],table+' no debe recibir escrituras');
  }
  // Un perfil que el servidor no conoce (p. ej. agregado en la base antes que en el código) no hereda acceso.
  process.env.EAA_USUARIO_AUDITOR_PASSWORD='Prueba-permisos-desconocido-42';
  await require('../lib/admin-users').create({id:randomUUID(),username:'auditor',nombre:'Perfil ficticio',perfil:'atencion',version:null},'admin');
  // La base en memoria simula una deriva: su CHECK de perfiles ya no coincide con el código.
  await pool.query('alter table admin_usuarios drop constraint admin_identidad_provisionada_valida, drop constraint admin_usuario_perfil_asignado_valido');
  await pool.query("update admin_usuarios set perfil_asignado='auditoria' where username='auditor'");
  const login=await fetch(base+'/api/admin/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({username:'auditor',password:process.env.EAA_USUARIO_AUDITOR_PASSWORD})});
  assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
  const me=await (await fetch(base+'/api/admin/me',{headers:{Cookie:cookie}})).json();
  assert.equal(me.role,'auditoria');
  for(const action of permissionActions) assert.equal((await request(action,cookie)).status,403,'perfil desconocido '+action.id);
  for(const path of ['/api/admin/finanzas/cartera','/api/admin/finanzas/cuentas','/api/admin/pagos','/api/admin/estado-sistema','/api/admin/turismo/reservas','/api/google-sheets?sheet=COLEGIOS'])
    assert.equal((await fetch(base+path,{headers:{Cookie:cookie}})).status,403,'perfil desconocido '+path);
 } finally {if(server.listening)await new Promise(resolve=>server.close(resolve));await pool.close();}
});
