const test=require('node:test');
const assert=require('node:assert/strict');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-matriz-admin-42',
  EAA_AGENTE1_PASSWORD:'Prueba-matriz-agente1-42',EAA_ATENCION_USERS:'agente1',
  EAA_AGENTE2_PASSWORD:'Prueba-matriz-agente2-42',EAA_CAJA_USERS:'agente2',
  EAA_AGENTE3_PASSWORD:'Prueba-matriz-agente3-42',EAA_VENTAS_USERS:'agente3',
  EAA_AGENTE4_PASSWORD:'Prueba-matriz-agente4-42',EAA_OPERACIONES_USERS:'agente4',
  EAA_AGENTE5_PASSWORD:'Prueba-matriz-agente5-42'
});
const db=require('../lib/db');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {createAppServer}=require('../server');

test('cada perfil administrativo accede a su área y conserva las restricciones de las otras',async()=>{
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ? await require('./helpers/postgres-local').crearPostgresLocal()
    : await crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    const routes={
      atencion:'/api/admin/atencion/inicio',
      caja:'/api/admin/caja',
      vendedor:'/api/admin/comercial',
      operaciones:'/api/admin/academico/salidas',
      agencia:'/api/google-sheets?sheet=COLEGIOS',
      admin:'/api/admin/finanzas/cartera'
    };
    const record=require('node:crypto').randomUUID();
    await pool.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
      select 'ficha_medica',$1,'guardar','familia:identificador-ficticio','{"nota":"Detalle privado ficticio"}'::jsonb
      from generate_series(1,42)`,[record]);
    assert.equal((await fetch(origin+'/api/admin/auditoria')).status,401);
    assert.equal((await fetch(origin+'/api/admin/estado-sistema')).status,401);
    const template='/api/admin/configuracion/plantillas/medica.pdf';
    assert.equal((await fetch(origin+template)).status,401);
    const simulation='/api/admin/finanzas/pasajeros/'+record+'/simular-segundo-vencimiento?fecha=2027-01-20';
    assert.equal((await fetch(origin+simulation)).status,401);
    const profiles=[
      ['admin','admin'],['agente1','atencion'],['agente2','caja'],
      ['agente3','vendedor'],['agente4','operaciones'],['agente5','agencia']
    ];
    for(const [username,role] of profiles) {
      const login=await fetch(origin+'/api/admin/login',{
        method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
        body:JSON.stringify({username,password:process.env['EAA_'+username.toUpperCase()+'_PASSWORD']})
      });
      assert.equal(login.status,200,username);
      const headers={Cookie:login.headers.get('set-cookie').split(';')[0]};
      const get=path=>fetch(origin+path,{headers});
      assert.equal((await (await get('/api/admin/me')).json()).role,role);
      assert.equal((await get(simulation)).status,role==='admin'?404:403,role+' simulación');
      const system=await get('/api/admin/estado-sistema');
      assert.equal(system.status,role==='admin'?200:403);
      const templateResponse=await get(template);
      assert.equal(templateResponse.status,role==='admin'?200:403);
      if(role==='admin') {
        assert.equal(templateResponse.headers.get('content-type'),'application/pdf');
        assert.equal(templateResponse.headers.get('cache-control'),'no-store, private');
        assert.equal(Buffer.from(await templateResponse.arrayBuffer()).subarray(0,5).toString(),'%PDF-');
        assert.equal((await get('/api/admin/configuracion/plantillas/ajena.pdf')).status,404);
      }
      if(role==='admin') {
        assert.deepEqual(await system.json(),{
          ok:true,base:'conectada',cuentas:profiles.map(([usuario,perfil])=>({usuario,perfil,origen_perfil:'servidor',habilitada:true})),conteos:{grupos:0,contratos:0,pasajeros:0,inscripciones:0,turismo:0,cobros:0,cierres:0},
          operacion:{contratos_activos:0,numeracion_clientes:false,numeracion_grupal:null,contratos_numerados:0,contratos_con_calendario:0},
          entorno:'pruebas',sesion_horas:8,cuentas_habilitadas:6,correo_configurado:false,firmas_configuradas:false,
          medios_pago:['efectivo','transferencia','tarjeta','mercado_pago','qr','otro'],
          automatizaciones:{observaciones_mora:false,intervalo_mora_minutos:15,ejecucion_mora:{estado:"no_iniciado",inicio:null,fin:null,resultado:null,error_codigo:null},ultima_ejecucion_mora:null}
        });
      }
      const audit='/api/admin/auditoria?entidad=Ficha+medica&registro='+record;
      const first=await get(audit);
      assert.equal(first.status,role==='admin'?200:403);
      if(role==='admin') {
        const {eventos,siguiente}=await first.json();
        assert.equal(eventos.length,40);
        assert.equal(eventos[0].usuario,'Familia');
        assert.deepEqual(Object.keys(eventos[0]).sort(),['accion','created_at','entidad','entidad_id','id','resumen','usuario']);
        assert.ok(eventos.every(event=>event.resumen===null));
        const next=await (await get(audit+'&antes='+siguiente)).json();
        assert.equal(next.eventos.length,2);
        assert.equal(new Set([...eventos,...next.eventos].map(event=>event.id)).size,42);
        assert.equal(next.siguiente,null);
        assert.equal((await get('/api/admin/auditoria?registro=invalido')).status,400);
      }

      for(const [owner,path] of Object.entries(routes)) {
        const allowed=role===owner||role==='admin'||(role==='agencia'&&['caja','operaciones'].includes(owner));
        const response=await get(path);
        assert.equal(response.status,allowed?200:403,role+' '+path);
      }
      assert.equal((await get('/api/admin/comercial/productos')).status,
        ['admin','vendedor'].includes(role)?200:403,role+' productos estudiantiles');
      assert.equal((await get('/api/admin/turismo/reservas')).status,
        ['admin','agencia'].includes(role)?200:403,role+' reservas tradicionales');
      assert.equal((await get('/api/admin/turismo/disponibilidad')).status,
        ['admin','agencia'].includes(role)?200:403,role+' disponibilidad tradicional');
      const medical='/api/admin/pasajeros/'+record+'/ficha-medica';
      const canReadMedical=role==='admin'||role==='agencia';
      for (const path of [medical,medical+'.pdf']) {
        const response=await get(path);
        assert.equal(response.status,canReadMedical?404:403,role+' '+path);
      }
      const receipt='/api/admin/pagos/'+record+'/comprobante.pdf';
      const canReadReceipt=['admin','agencia','caja'].includes(role);
      assert.equal((await get(receipt)).status,canReadReceipt?404:403,role+' '+receipt);
      const passenger='/api/admin/atencion/pasajeros/'+record;
      const sensitiveActions=[
        ...['decision','aplicar','reemplazar'].map(action=>`refinanciaciones/${record}/${action}`),
        ...['decision','liquidacion','aprobar-liquidacion','ejecutar'].map(action=>`bajas/${record}/${action}`)
      ];
      for(const action of sensitiveActions) {
        const response=await fetch(`${origin}${passenger}/${action}`,{
          method:'POST',headers:{...headers,Origin:origin,'Content-Type':'application/json'},body:'{}'
        });
        assert.equal(response.status,role==='admin'?400:403,role+' '+action);
      }
    }
  } finally {
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
});
