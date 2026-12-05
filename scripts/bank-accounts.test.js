const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-cuentas-bancarias-local-42',EAA_AGENTE1_PASSWORD:'Prueba-agencia-bancos-local-42',
  EAA_AGENTE4_PASSWORD:'Prueba-caja-bancos-local-42',EAA_CAJA_USERS:'agente4'
});
const db=require('../lib/db');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {createAppServer}=require('../server');
const endpoint='/api/admin/configuracion/cuentas-bancarias';

test('catálogo de cuentas bancarias: permisos, versiones, filtros, auditoría e historial textual',async()=>{
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
    ?await require('./helpers/postgres-local').crearPostgresLocal({hasta:74}):await crearPoolLocal({hasta:74});
  db.__test.setPool(pool);
  const server=createAppServer();
  try {
    const {rows:[person]}=await pool.query("insert into personas(numero_documento,nombre) values('99007501','Persona ficticia') returning id");
    const {rows:[trip]}=await pool.query("insert into viajes(categoria,destino,titulo) values('estudiantil','Prueba','Viaje ficticio') returning id");
    const {rows:[passenger]}=await pool.query('insert into pasajeros(persona_id,viaje_id) values($1,$2) returning id',[person.id,trip.id]);
    const paymentId=randomUUID();
    await pool.query("insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,medio,concepto,actor_username) values($1,$2,'2026-12-04',100,'transferencia','Cobro ficticio','admin')",[paymentId,passenger.id]);
    await pool.query("insert into conciliaciones_transferencia(pago_id,cuenta,referencia,moneda,monto_centavos,fecha_acreditacion,actor) values($1,'Cuenta ficticia principal','EXTRACTO-FICTICIO','ARS',100,'2026-12-04','admin')",[paymentId]);
    const reconciliation=()=>pool.query('select * from conciliaciones_transferencia where pago_id=$1',[paymentId]);
    const previous=(await reconciliation()).rows[0];
    assert.ok(previous);
    assert.equal((await pool.query("select to_regclass('public.cuentas_bancarias') as catalogo")).rows[0].catalogo,null);
    await pool.migrate();
    assert.deepEqual((await reconciliation()).rows,[previous]);
    assert.equal((await pool.query('select count(*)::int as n from cuentas_bancarias')).rows[0].n,0);
    await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject));
    const origin='http://127.0.0.1:'+server.address().port;
    const login=async(username,password)=>{
      const response=await fetch(origin+'/api/admin/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({username,password})});
      assert.equal(response.status,200);
      return response.headers.get('set-cookie').split(';')[0];
    };
    const admin=await login('admin',process.env.EAA_ADMIN_PASSWORD);
    const agency=await login('agente1',process.env.EAA_AGENTE1_PASSWORD);
    const cashier=await login('agente4',process.env.EAA_AGENTE4_PASSWORD);
    const request=(body,{session=admin,method=body?'POST':'GET',requestOrigin=origin,query=''}={})=>fetch(origin+endpoint+query,{
      method,headers:{Origin:requestOrigin,...(session?{Cookie:session}:{}),...(body?{'Content-Type':'application/json'}:{})},
      ...(body?{body:JSON.stringify(body)}:{})
    });
    const input={id:randomUUID(),nombre:'Cuenta ficticia principal',moneda:'ars',banco:'Banco ficticio',referencia:'Referencia privada ficticia',activa:true};
    assert.equal((await request(null,{session:null})).status,401);
    for(const session of [agency,cashier]) {
      assert.equal((await request(null,{session})).status,403);
      assert.equal((await request(input,{session})).status,403);
    }
    assert.equal((await request(input,{requestOrigin:'https://ajeno.invalid'})).status,403);
    assert.equal((await request(null,{method:'DELETE'})).status,405);
    for(const patch of [{nombre:'x'},{nombre:'x'.repeat(121)},{moneda:'AR'},{moneda:'12X'},{activa:'true'},{banco:{}},{referencia:'x'.repeat(151)},{version:4}]) {
      assert.equal((await request({...input,...patch})).status,400,JSON.stringify(Object.keys(patch)));
    }
    let response=await request(input);
    assert.equal(response.status,201);
    const {cuenta:created}=await response.json();
    assert.equal(created.moneda,'ARS');
    assert.ok(created.version);
    assert.equal((await request({...input,id:randomUUID(),nombre:' CUENTA FICTICIA PRINCIPAL '})).status,409);
    assert.equal((await request({...input,id:randomUUID(),nombre:'Cuenta  ficticia\tprincipal'})).status,409);
    assert.equal((await request({...input,id:randomUUID(),moneda:'USD'})).status,201);
    response=await request(null,{query:'?q=FICTICIA&moneda=ars&estado=activa'});
    let listed=await response.json();
    assert.deepEqual(listed.cuentas.map(row=>row.id),[input.id]);
    const beforeEvents=(await pool.query("select count(*)::int as n from eventos_administrativos where entidad='cuenta_bancaria'")).rows[0].n;
    assert.equal((await request({...input,version:created.version,moneda:'ARS'})).status,200);
    assert.equal((await pool.query("select count(*)::int as n from eventos_administrativos where entidad='cuenta_bancaria'")).rows[0].n,beforeEvents);
    response=await request({...input,version:created.version,nombre:'Cuenta renombrada ficticia',activa:false});
    assert.equal(response.status,200);
    const {cuenta:inactive}=await response.json();
    assert.equal(inactive.activa,false);
    assert.notEqual(inactive.version,created.version);
    assert.equal((await request({...input,version:created.version,banco:'Edición vieja'})).status,409);
    listed=await (await request(null,{query:'?q=renombrada&estado=inactiva&moneda=ARS'})).json();
    assert.deepEqual(listed.cuentas.map(row=>row.id),[input.id]);
    assert.equal((await request({...input,id:randomUUID(),nombre:inactive.nombre})).status,409);
    const reactivated=await request({...inactive,activa:true});
    assert.equal(reactivated.status,200);
    for(const query of ['?estado=incorrecto','?offset=-1','?moneda=XX','?offset=abc']) assert.equal((await request(null,{query})).status,400);
    const {rows:history}=await pool.query("select accion,actor_username,detalle from eventos_administrativos where entidad='cuenta_bancaria' and entidad_id=$1 order by id",[input.id]);
    assert.deepEqual(history.map(row=>row.accion),['crear','inactivar','reactivar']);
    assert.ok(history.every(row=>row.actor_username==='admin'));
    assert.doesNotMatch(JSON.stringify(history),/Referencia privada|Banco ficticio|Cuenta renombrada/);
    const {rows:[security]}=await pool.query("select relrowsecurity from pg_class where oid='cuentas_bancarias'::regclass");
    assert.equal(security.relrowsecurity,true);
    const {rows:[snapshot]}=await pool.query('select cuenta from conciliaciones_transferencia where pago_id=$1',[paymentId]);
    assert.equal(snapshot.cuenta,'Cuenta ficticia principal');
    await pool.query("insert into cuentas_bancarias(id,nombre,moneda) select gen_random_uuid(),'Cuenta paginada '||lpad(n::text,2,'0'),'ARS' from generate_series(1,41) n");
    const first=await (await request(null,{query:'?q=paginada'})).json();
    const second=await (await request(null,{query:'?q=paginada&offset='+first.siguiente})).json();
    assert.equal(first.cuentas.length,40);
    assert.equal(second.cuentas.length,1);
    assert.equal(second.siguiente,null);
    assert.equal(new Set([...first.cuentas,...second.cuentas].map(row=>row.id)).size,41);
    const {cuenta:latest}=await reactivated.json();
    const races=await Promise.all(['Banco concurrente uno','Banco concurrente dos'].map(banco=>request({...latest,banco})));
    assert.deepEqual(races.map(row=>row.status).sort(),[200,409]);
    await assert.rejects(pool.query("insert into cuentas_bancarias(id,nombre,moneda) values($1,'X','ARS')",[randomUUID()]),{code:'23514'});
    await assert.rejects(pool.query("insert into cuentas_bancarias(id,nombre,moneda) values($1,'Cuenta inválida','12X')",[randomUUID()]),{code:'23514'});
    await pool.query(`create function rechazar_auditoria_bancaria_ficticia() returns trigger language plpgsql as $$
      begin if new.entidad='cuenta_bancaria' then raise exception 'Fallo ficticio'; end if; return new; end $$`);
    await pool.query('create trigger rechazar_auditoria_bancaria_ficticia before insert on eventos_administrativos for each row execute function rechazar_auditoria_bancaria_ficticia()');
    const failedId=randomUUID();
    assert.equal((await request({...input,id:failedId,nombre:'Cuenta con fallo ficticio'})).status,500);
    assert.equal((await pool.query('select count(*)::int as n from cuentas_bancarias where id=$1',[failedId])).rows[0].n,0);
  } finally {
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
});
