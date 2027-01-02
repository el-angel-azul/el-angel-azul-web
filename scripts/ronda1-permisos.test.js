require('./helpers/sin-secretos');

// Permisos por perfil real: consulta de Atención, plata de Agencia, tareas de Caja, límite de
// ingresos, reemplazo del usuario admin y resumen legible de la Actividad.
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const PASSWORD='Prueba-ronda1-ficticia-42';
const PROFILES=['agencia','atencion','atencion_turismo','caja','vendedor','operaciones','total','tesoreria','administracion'];
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:PASSWORD});
for(const profile of PROFILES) process.env['EAA_USUARIO_P_'+profile.toUpperCase()+'_PASSWORD']=PASSWORD;
const db=require('../lib/db');
const adminAccess=require('../lib/admin-access');
const {createAppServer}=require('../server');
const {seedStudentDemo}=require('./helpers/demo-estudiantil');

let pool,server,origin,pax,ficha,contrato;
const session={};
const one=async(sql,values)=>(await pool.query(sql,values)).rows[0];
async function send(path,{as,body,ip}={}) {
  const response=await fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,
    ...(as?{Cookie:session[as]}:{}),...(ip?{'X-Forwarded-For':ip}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},
  ...(body===undefined?{}:{body:JSON.stringify(body)})});
  const text=await response.text();
  let data=null;
  try { data=JSON.parse(text); } catch { /* PDF u otra respuesta sin JSON. */ }
  return {status:response.status,data,text,cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
const login=(username,password,ip)=>send('/api/admin/login',{body:{username,password},ip});
const event=async(entity,action)=>{
  const {data}=await send('/api/admin/auditoria?'+new URLSearchParams({entidad:entity,accion:action}),{as:'admin'});
  assert.ok(data.eventos.length,'falta el evento '+entity+' '+action);
  return data.eventos[0].resumen;
};

test.before(async()=>{
  pool=await require('./helpers/pglite-pool').crearPoolLocal();
  db.__test.setPool(pool);
  await seedStudentDemo(pool);
  server=createAppServer();server.keepAliveTimeout=60000;
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  origin='http://127.0.0.1:'+server.address().port;
  session.admin=(await login('admin',PASSWORD)).cookie;
  for(const perfil of PROFILES) {
    const made=await send('/api/admin/usuarios',{as:'admin',body:{id:randomUUID(),username:'p_'+perfil,nombre:'Cuenta ficticia',perfil,version:null}});
    assert.equal(made.status,201,made.text);
    session[perfil]=(await login('p_'+perfil,PASSWORD)).cookie;
  }
  ({pax,contrato,ficha}=await one(`select p.id as pax,p.contrato_id as contrato,ci.ficha_id as ficha from pasajeros p
    join personas per on per.id=p.persona_id join contratos_individuales ci on ci.pasajero_id=p.id where per.nombre='Lucía'`));
});
test.after(async()=>{await new Promise(resolve=>server.close(resolve));await pool.close();});

test('Atención y Atención y Turismo consultan todo lo suyo y no escriben nada',async()=>{
  const passenger='/api/admin/atencion/pasajeros/'+pax;
  const writes=[[passenger+'/notas',{id:randomUUID(),texto:'Nota ficticia'}],
    ['/api/admin/atencion/fichas/'+ficha+'/notas',{id:randomUUID(),texto:'Nota ficticia'}],
    ['/api/admin/atencion/fichas/'+ficha+'/revision',{estado:'observada',nota:'Prueba ficticia'}],
    [passenger+'/bajas',{id:randomUUID(),canal:'presencial',motivo:'Pedido ficticio'}],
    [passenger+'/refinanciaciones',{id:randomUUID(),motivo:'Pedido ficticio'}],
    [passenger+'/reincorporaciones',{}],[passenger+'/documentos',{}],
    ['/api/admin/atencion/registro',{id:randomUUID()}],
    ['/api/public/fichas',{modalidad:'presencial',inscripcionCodigo:'X'}]];
  const count=()=>one(`select (select count(*) from atencion_seguimientos)::int as notas,(select count(*) from solicitudes_baja)::int as bajas,
    (select count(*) from solicitudes_refinanciacion)::int as refinanciaciones,(select count(*) from registro_contratos)::int as registro,
    (select count(*) from documentos)::int as documentos,(select estado_revision from fichas_adhesion where id='${ficha}') as ficha`);
  const before=await count();
  for(const as of ['atencion','atencion_turismo']) {
    for(const [path,body] of writes) assert.equal((await send(path,{as,body})).status,403,as+' POST '+path);
    for(const path of [passenger,passenger+'/notas',passenger+'/bajas',passenger+'/refinanciaciones',passenger+'/reincorporaciones',
      '/api/admin/atencion/fichas/'+ficha,'/api/admin/atencion/inicio','/api/admin/atencion/registro']) {
      assert.equal((await send(path,{as})).status,200,as+' GET '+path);
    }
    const registry=(await send('/api/admin/atencion/registro',{as})).data;
    assert.deepEqual([registry.puedeEditar,registry.puedeEditarPrecios],[false,false],as);
    assert.equal((await send(passenger+'/reincorporaciones',{as})).data.puedeGrabar,false,as);
  }
  for(const [path,body] of [['/api/admin/turismo/reservas',{id:randomUUID()}],['/api/google-sheets',{sheet:'TURISMO',rows:[]}],
    ['/api/admin/catalogo/multimedia',{}],['/api/admin/paquetes/'+randomUUID()+'/duplicar',{}]]) {
    assert.equal((await send(path,{as:'atencion_turismo',body})).status,403,'POST '+path);
  }
  assert.equal((await send('/api/admin/turismo/reservas',{as:'atencion_turismo'})).data.canWrite,false);
  assert.deepEqual(await count(),before);
  // La ficha pública de una familia sigue funcionando en un navegador con la sesión de Atención abierta.
  assert.equal((await send('/api/public/fichas',{as:'atencion',body:{}})).status,400);
});

test('Administración llega con el rol interno de Atención y conserva el trámite completo',async()=>{
  const passenger='/api/admin/atencion/pasajeros/'+pax;
  assert.equal((await send(passenger+'/notas',{as:'administracion',body:{id:randomUUID(),texto:'Texto reservado ficticio'}})).status,201);
  assert.equal((await send('/api/public/fichas',{as:'administracion',body:{modalidad:'presencial',inscripcionCodigo:'X'}})).status,400);
  assert.equal((await send('/api/admin/atencion/registro',{as:'administracion'})).data.puedeEditar,true);
  assert.equal((await send(passenger+'/reincorporaciones',{as:'administracion'})).data.puedeGrabar,true);
});

test('Agencia no cobra ni ve totales; conserva la cuenta de cada pasajero',async()=>{
  for(const path of ['/api/admin/pagos','/api/admin/caja','/api/admin/caja/turismo','/api/admin/finanzas/cuentas','/api/admin/finanzas/cartera']) {
    assert.equal((await send(path,{as:'agencia'})).status,403,'GET '+path);
  }
  const before=await one('select count(*)::int as pagos from pagos_manuales');
  for(const path of ['/api/admin/pagos','/api/admin/caja/turismo','/api/admin/caja/abrir','/api/admin/finanzas/imputaciones']) {
    assert.equal((await send(path,{as:'agencia',body:{id:randomUUID(),pasajeroId:pax}})).status,403,'POST '+path);
  }
  assert.deepEqual(await one('select count(*)::int as pagos from pagos_manuales'),before);
  for(const path of ['/api/admin/finanzas/pasajeros/'+pax,'/api/google-sheets?sheet=PASAJEROS','/api/admin/turismo/reservas']) {
    assert.equal((await send(path,{as:'agencia'})).status,200,'GET '+path);
  }
  assert.deepEqual(adminAccess.access('agencia','GET','/api/admin/pagos/'+pax+'/comprobante.pdf'),{});
});

test('Caja con administración numera contratos y elimina paquetes de turismo, y nada más',async()=>{
  const id=randomUUID();
  const save=body=>send('/api/google-sheets',{as:'tesoreria',body});
  assert.notEqual((await save({sheet:'CONTRATOS',rows:[{id,generar_codigo:'1'}]})).status,403);
  assert.equal((await send('/api/google-sheets',{as:'administracion',body:{sheet:'CONTRATOS',rows:[{id,generar_codigo:'1'}]}})).status,403);
  await pool.query(`with v as (insert into viajes(legacy_id,titulo,destino,categoria)
    values('paquete-ficticio','Paquete ficticio','Destino ficticio','turismo') returning id) insert into viajes_turismo_detalle(viaje_id) select id from v`);
  const row=(await send('/api/google-sheets?sheet=TURISMO',{as:'tesoreria'})).data.rows.find(item=>item.id==='paquete-ficticio');
  assert.ok(row);
  // La misma protección que Total: sin la versión vigente no se elimina.
  const stale=await save({sheet:'TURISMO',rows:[],deleteIds:[row.id],expectedVersions:{[row.id]:'vieja'}});
  assert.equal(stale.status,409,stale.text);
  const removed=await save({sheet:'TURISMO',rows:[],deleteIds:[row.id],expectedVersions:{[row.id]:row._version}});
  assert.equal(removed.data.ok,true,removed.text);
  assert.equal(await one("select 1 from viajes where legacy_id='paquete-ficticio'"),undefined);
  for(const sheet of ['GRUPOS','CONTRATOS','PASAJEROS','PLANES_PAGO','COLEGIOS']) {
    assert.equal((await save({sheet,rows:[],deleteIds:['x']})).status,403,sheet);
  }
});

test('cinco claves malas frenan a esa cuenta en esa conexión, no a sus compañeros; la conexión tiene su propio tope',async()=>{
  const office='203.0.113.40';
  for(let i=0;i<5;i++) assert.equal((await login('p_caja','mala',office)).status,401);
  assert.equal((await login('p_caja',PASSWORD,office)).status,429);
  const colleague=await login('p_operaciones',PASSWORD,office);
  assert.equal(colleague.status,200,'otra persona de la misma oficina entra');
  session.operaciones=colleague.cookie;
  const attacker='203.0.113.41';
  const attempts=[];
  for(let i=0;i<35;i++) attempts.push((await login('inventado_'+i,'mala',attacker)).status);
  assert.deepEqual([attempts.indexOf(429),attempts.at(-1)],[30,429]);
  assert.equal((await login('p_vendedor',PASSWORD,attacker)).status,429);
  // Entrar bien con una cuenta propia no devuelve intentos sobre las demás.
  const mixed='203.0.113.42';
  for(let i=0;i<29;i++) await login('inventado_'+i,'mala',mixed);
  const own=await login('p_vendedor',PASSWORD,mixed);
  assert.equal(own.status,200);
  session.vendedor=own.cookie;
  await login('inventado_30','mala',mixed);
  assert.equal((await login('p_vendedor',PASSWORD,mixed)).status,429);
});

test('Actividad resume cobros, fichas, pasajeros, bajas, notas y Comercial, sin datos médicos',async()=>{
  const log=(entity,id,action,detail)=>pool.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
    values($1,$2,$3,'admin',$4::jsonb)`,[entity,id,action,JSON.stringify(detail)]);
  const {nombre}=await one("select concat_ws(', ',per.apellido,per.nombre) as nombre from pasajeros p join personas per on per.id=p.persona_id where p.id=$1",[pax]);
  const {inscripto}=await one("select concat_ws(', ',pasajero_apellido,pasajero_nombre) as inscripto from fichas_adhesion where id=$1",[ficha]);
  const pago=randomUUID();
  await pool.query(`insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,medio,concepto,actor_username)
    values($1,$2,current_date,12345650,'efectivo','Cuota ficticia','admin')`,[pago,pax]);
  await log('pago_manual',pago,'crear',{campos:['monto_centavos']});
  await log('pago_manual',pago,'anular',{campos:['estado']});
  assert.equal((await event('pago_manual','crear')).replace(/\s/g,' '),nombre+' · $ 123.456,50 · Efectivo');
  assert.equal((await event('pago_manual','anular')).replace(/\s/g,' '),nombre+' · $ 123.456,50 · Efectivo · Confirmado → Anulado');

  await log('ficha_adhesion',ficha,'aprobada',{anterior:'pendiente',pasajero_id:pax});
  assert.equal(await event('ficha_adhesion','aprobada'),inscripto+' · Pendiente → Aprobada');

  await log('pasajeros',pax,'editar',{id:pax,campos:['telefono','grupo_id','ficha_medica_estado','campo_inventado']});
  assert.equal(await event('pasajeros','editar'),nombre+' · Cambió: Teléfono, Grupo');

  const baja=randomUUID();
  await pool.query("insert into solicitudes_baja(id,pasajero_id,canal,motivo,registrada_por) values($1,$2,'presencial','Motivo reservado ficticio','admin')",[baja,pax]);
  await log('solicitud_baja',baja,'registrar',null);
  assert.equal(await event('solicitud_baja','registrar'),nombre);

  assert.equal(await event('seguimiento_atencion','anotar'),nombre);
  await log('ficha_medica',pax,'guardar',{campos:['alergias']});
  assert.equal(await event('ficha_medica','guardar'),null);

  const colegio=await one('select id,nombre from colegios where activo order by nombre limit 1');
  const oportunidad=randomUUID(),root='/api/admin/comercial/'+oportunidad;
  const post=async(path,body)=>{const made=await send(path,{as:'vendedor',body});assert.ok([200,201].includes(made.status),made.text);};
  const first={id:oportunidad,colegioId:colegio.id,titulo:'Viaje ficticio',detalle:'Primer contacto'};
  await post('/api/admin/comercial',first);
  await post('/api/admin/comercial',first);
  const label=colegio.nombre+' · Viaje ficticio';
  assert.equal(await event('oportunidad_estudiantil','crear'),label+' · Vendedor: p_vendedor');
  assert.equal((await one("select count(*)::int as n from eventos_administrativos where entidad='oportunidad_estudiantil'")).n,1,'reintentar no duplica');
  const version=async()=>(await one('select version from oportunidades_estudiantiles where id=$1',[oportunidad])).version;
  await post(root,{id:randomUUID(),version:await version(),tipo:'reunion',detalle:'Avance ficticio'});
  assert.equal(await event('oportunidad_estudiantil','reunion'),label+' · Contacto → Reunión');
  await post(root+'/propuestas',{id:randomUUID(),revision:0,titulo:'Propuesta ficticia',alcance:'Viaje ficticio',condiciones:'Condiciones ficticias',
    vigenteHasta:'2099-12-31',precioPasajero:'1000'});
  assert.equal((await event('oportunidad_estudiantil','guardar_propuesta')).replace(/\s/g,' '),label+' · Propuesta 1 · $ 1.000,00 por pasajero');

  const all=JSON.stringify((await send('/api/admin/auditoria',{as:'total'})).data);
  for(const secret of ['reservado','alergias','edica_estado','campo_inventado']) assert.ok(!all.includes(secret),secret);
  for(const as of PROFILES.filter(profile=>profile!=='total')) assert.equal((await send('/api/admin/auditoria',{as})).status,403,as);
});

test('la cuenta admin no se deshabilita ni cambia de perfil; sin ella, la última cuenta Total tampoco',async()=>{
  const accounts=async as=>new Map((await send('/api/admin/usuarios',{as})).data.cuentas.map(row=>[row.usuario,row]));
  const save=async(username,as,changes)=>{
    const {nombre,activo,version}=(await accounts(as)).get(username);
    return send('/api/admin/usuarios/'+username,{as,body:{nombre,activo,version,...changes}});
  };
  const refused=await save('admin','total',{activo:false});
  assert.equal(refused.status,409);
  assert.equal(refused.data.error,'La cuenta admin no se puede deshabilitar.');
  assert.equal((await save('admin','total',{perfil:'administracion'})).status,400);
  assert.equal((await save('admin','total',{nombre:'Cuenta principal ficticia'})).status,200);
  session.admin=(await login('admin',PASSWORD)).cookie;
  // Si ya estaba deshabilitada de antes, se puede volver a habilitar y mientras tanto queda otra Total.
  await pool.query("update admin_usuarios set activo=false where username='admin'");
  assert.equal((await save('p_total','total',{activo:false})).status,409,'es la última');
  assert.equal((await save('p_total','total',{perfil:'administracion'})).status,409,'tampoco puede cambiar de perfil');
  assert.equal((await save('p_total','total',{nombre:'Cuenta ficticia renombrada'})).status,200);
  session.total=(await login('p_total',PASSWORD)).cookie;
  assert.equal((await save('admin','total',{activo:true})).status,200);
  assert.equal((await save('p_total','total',{activo:false})).status,200,'con admin habilitado sí se puede');
});

test('la cuenta admin se presenta como Total y hace lo que antes solo hacía Total',async()=>{
  const entered=await login('admin',PASSWORD);
  session.admin=entered.cookie;
  assert.equal(entered.data.role,'total');
  assert.equal((await send('/api/admin/me',{as:'admin'})).data.role,'total');
  const shift=randomUUID();
  assert.equal((await send('/api/admin/caja/abrir',{as:'admin',body:{id:shift,inicial:{ARS:'0'}}})).status,200);
  assert.equal((await send('/api/admin/caja/cerrar',{as:'admin',body:{sesionId:shift,contado:{ARS:'0'}}})).status,200);
  const reopened=await send('/api/admin/caja/reabrir',{as:'admin',body:{sesionId:shift,motivo:'Cierre ficticio por error'}});
  assert.equal(reopened.status,200,reopened.text);
  assert.equal((await one('select actor from caja_reaperturas where sesion_id=$1',[shift])).actor,'admin');
  // Rehabilitar llega a la validación: antes se rechazaba por perfil.
  assert.equal((await send('/api/admin/finanzas/mora/pasajeros/'+pax+'/rehabilitar',{as:'admin',body:{}})).status,400);
});
