// Registro maestro de contratos y precios por fecha (migración 0083). Datos ficticios.
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{
  NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-registro-admin-42',
  EAA_AGENTE1_PASSWORD:'Prueba-registro-administracion-42',
  EAA_AGENTE2_PASSWORD:'Prueba-registro-caja-42',EAA_CAJA_USERS:'agente2',
  EAA_AGENTE3_PASSWORD:'Prueba-registro-agencia-42'
});
const db=require('../lib/db');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {createAppServer}=require('../server');
const registry=require('../lib/contract-registry');

const tramos=[{desde:'2027-03-01',centavos:'90000000'},{desde:'2027-06-01',centavos:'100000000'}];

test('precio vigente: el último tramo cuyo «desde» ya llegó',()=>{
  const price=date=>registry.priceInForce(tramos,date)?.centavos??null;
  assert.equal(price('2027-02-28'),null,'antes del primero no hay precio');
  assert.equal(price('2027-03-01'),'90000000','el mismo día ya rige');
  assert.equal(price('2027-05-31'),'90000000','el día anterior al cambio sigue el anterior');
  assert.equal(price('2027-06-01'),'100000000');
  assert.equal(price('2030-01-01'),'100000000','el último sigue vigente');
  assert.equal(registry.priceInForce([],'2027-06-01'),null,'sin tramos');
});

test('registro por API: permisos, enlace con contratos, precios por revisión y auditoría',async()=>{
  const pool=await crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer();
  try {
    const {rows:[school]}=await pool.query("insert into colegios(nombre,provincia,localidad) values('Colegio Ficticio Ñandú','Corrientes','Pueblo Ficticio') returning id");
    const {rows:[trip]}=await pool.query("insert into viajes(categoria,destino,titulo,anio) values('estudiantil','Destino Ficticio','Viaje ficticio',2027) returning id");
    const {rows:[group]}=await pool.query("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5°','A') returning id",[trip.id,school.id]);
    const {rows:[contract]}=await pool.query("insert into contratos(codigo_contrato,viaje_id,grupo_id,estado) values('FICTICIO-27',$1,$2,'activo') returning id",[trip.id,group.id]);

    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    const login=async(username,password)=>{
      const response=await fetch(origin+'/api/admin/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({username,password})});
      assert.equal(response.status,200,username);
      return response.headers.get('set-cookie').split(';')[0];
    };
    const admin=await login('admin',process.env.EAA_ADMIN_PASSWORD);
    // Administración hace el trámite; llega a esta pantalla con el rol interno de Atención.
    await pool.query("update admin_usuarios set perfil_asignado='administracion' where username='agente1'");
    const office=await login('agente1',process.env.EAA_AGENTE1_PASSWORD);
    const cashier=await login('agente2',process.env.EAA_AGENTE2_PASSWORD);
    const agency=await login('agente3',process.env.EAA_AGENTE3_PASSWORD);
    const call=async(path,{body,session=admin,from=origin}={})=>{
      const response=await fetch(origin+'/api/admin/atencion/registro'+path,{
        method:body?'POST':'GET',headers:{Origin:from,...(session?{Cookie:session}:{}),...(body?{'Content-Type':'application/json'}:{})},
        ...(body?{body:JSON.stringify(body)}:{})
      });
      return {status:response.status,data:await response.json()};
    };

    // Permisos
    assert.equal((await call('',{session:null})).status,401);
    for(const session of [cashier,agency]) assert.equal((await call('',{session})).status,403);

    // El contrato del panel aparece sin que nadie lo cargue en el registro.
    let listed=(await call('?anio=2027',{session:office})).data;
    assert.deepEqual(listed.rows.map(row=>[row.id,row.contratoId,row.numero,row.colegio,row.destino,row.anio]),
      [[null,contract.id,'FICTICIO-27','Colegio Ficticio Ñandú','Destino Ficticio',2027]]);
    assert.deepEqual(listed.anios,[2027]);
    assert.equal(listed.puedeEditarPrecios,false);
    assert.equal((await call('')).data.puedeEditarPrecios,true);
    await pool.query("insert into oportunidades_estudiantiles(id,colegio_id,titulo,vendedor,estado,contrato_id) values($1,$2,'Oportunidad ficticia','admin','ganada',$3)",[randomUUID(),school.id,contract.id]);
    assert.equal((await call('?anio=2027')).data.rows[0].vendedor,'Admin','se muestra el nombre, no el usuario');

    // Fila histórica: la cargan Atención y Administrador.
    const historic={id:randomUUID(),revision:0,numero:'999918',anio:2018,colegio:'Escuela Inventada',destino:'',
      mes:9,mesTexto:'SEP/OCT',localidad:'Villa Inventada',vendedor:'Vendedora ficticia',observaciones:'',escaneado:true};
    assert.equal((await call('',{body:historic,session:cashier})).status,403);
    assert.equal((await call('',{body:historic,from:'https://ajeno.invalid'})).status,403);
    for(const patch of [{colegio:''},{anio:null},{anio:1999},{mes:13},{escaneado:'si'},{numero:'x'.repeat(41)},{id:'no-es-uuid'}]) {
      assert.equal((await call('',{body:{...historic,...patch}})).status,400,JSON.stringify(patch));
    }
    let saved=await call('',{body:historic,session:office});
    assert.equal(saved.status,201,saved.data.error);
    assert.equal(saved.data.registro.revision,1);
    assert.equal((await call('',{body:historic,session:office})).status,200,'reintentar no duplica');
    assert.equal((await call('',{body:{...historic,localidad:'Otra'}})).status,409,'revisión vieja');
    saved=await call('',{body:{...historic,revision:1,localidad:'Otra'}});
    assert.equal(saved.status,200);
    assert.equal(saved.data.registro.revision,2);
    // El número no es único: el histórico tiene repetidos.
    assert.equal((await call('',{body:{...historic,id:randomUUID()}})).status,201);

    // Enlazada: número, colegio, destino y año salen del contrato.
    const linked={id:randomUUID(),revision:0,contratoId:contract.id,numero:'otro',colegio:'Otro',destino:'Otro',anio:2001,
      mes:11,mesTexto:'',localidad:'Pueblo Ficticio',vendedor:'',observaciones:'',escaneado:false};
    assert.equal((await call('',{body:{...linked,contratoId:randomUUID()}})).status,404);
    assert.equal((await call('',{body:linked})).status,201);
    assert.equal((await call('',{body:{...linked,id:randomUUID()}})).status,409,'un contrato, una fila');
    listed=(await call('?anio=2027')).data;
    assert.deepEqual(listed.rows.map(row=>[row.id,row.numero,row.colegio,row.destino,row.anio,row.mes]),
      [[linked.id,'FICTICIO-27','Colegio Ficticio Ñandú','Destino Ficticio',2027,11]]);
    assert.deepEqual(listed.anios,[2027,2018]);
    assert.equal((await call('?q=nandu')).data.rows.length,1,'busca sin acentos');
    assert.equal((await call('?q=inventada')).data.rows.length,2);
    assert.equal((await call('?anio=20x')).status,400);

    // Escaneado: marca manual o PDF firmado aprobado.
    assert.equal(listed.rows[0].escaneado,false);
    const documentId=randomUUID();
    await pool.query(`insert into documentos(id,entidad_tipo,entidad_id,tipo_documento,storage_path,contrato_id,nombre_original,mime_type,tamano_bytes,sha256,uploaded_actor,estado)
      values($1,'contrato',$2,'contrato_firmado',$3,$2,'firmado-ficticio.pdf','application/pdf',10,$4,'admin','aprobado')`,
      [documentId,contract.id,`privados/${contract.id}/${documentId}.pdf`,'a'.repeat(64)]);
    assert.equal((await call('?anio=2027')).data.rows[0].escaneado,true);

    // Precios: solo Administrador.
    const prices=`/${linked.id}/precios`;
    const body={revision:0,precio:'1000000',precioFecha:'2027-01-15',contado:'850000.50',contadoHasta:'2027-02-28',
      tramos:[{desde:'2000-01-01',monto:'900000'},{desde:'2999-01-01',monto:'1000000'}]};
    assert.equal((await call(prices,{body,session:office})).status,403);
    for(const patch of [
      {tramos:[...body.tramos,{desde:'2999-02-01',monto:'1'},{desde:'2999-03-01',monto:'1'}]},
      {tramos:[{desde:'2027-06-01',monto:'1'},{desde:'2027-03-01',monto:'2'}]},
      {tramos:[{desde:'2027-03-01',monto:'1'},{desde:'2027-03-01',monto:'2'}]},
      {tramos:[{desde:'2027-02-30',monto:'1'}]},{tramos:[{desde:'2027-03-01',monto:'0'}]},{tramos:'x'},
      {contado:'-5'},{precioFecha:'15/01/2027'},{revision:'0'}
    ]) assert.equal((await call(prices,{body:{...body,...patch}})).status,400,JSON.stringify(patch));
    let priced=await call(prices,{body});
    assert.equal(priced.status,201,priced.data.error);
    assert.equal((await call(prices,{body})).status,200,'reintentar no duplica');
    assert.equal((await call(prices,{body:{...body,contado:'800000'}})).status,409);
    const same=[{desde:'2000-01-01',monto:'950000'},{desde:'2000-01-01',monto:'950000'}];
    priced=await call(prices,{body:{...body,revision:1,tramos:same}});
    assert.equal(priced.status,201,'misma fecha y mismo monto, como en el sistema viejo');
    const history=(await call(prices,{session:office})).data;
    assert.deepEqual(history.precios.map(row=>row.revision),[2,1]);
    assert.equal(history.vigente.centavos,'95000000');
    assert.equal(history.precios[1].contadoCentavos,'85000050');
    assert.match(history.hoy,/^\d{4}-\d{2}-\d{2}$/);
    listed=(await call('?anio=2027')).data;
    assert.equal(listed.rows[0].vigente.centavos,'95000000');
    assert.equal(listed.rows[0].precios.revision,2);
    assert.equal((await call(`/${randomUUID()}/precios`)).status,404);
    await assert.rejects(pool.query('update registro_precios set precio_centavos=1'),/revisión/);
    await assert.rejects(pool.query('delete from registro_precios'),/revisión/);

    // Exportación completa, auditada.
    const exported=await call('/exportacion?anio=2018',{session:office});
    assert.equal(exported.status,200);
    assert.equal(exported.data.rows.length,2);

    const {rows:events}=await pool.query(`select entidad,accion,actor_username from eventos_administrativos
      where entidad in ('registro_contrato','reporte') order by id`);
    assert.deepEqual(events.map(event=>[event.entidad,event.accion,event.actor_username]),[
      ['registro_contrato','crear','agente1'],['registro_contrato','editar','admin'],['registro_contrato','crear','admin'],
      ['registro_contrato','crear','admin'],['registro_contrato','precios','admin'],['registro_contrato','precios','admin'],
      ['reporte','exportar','agente1']
    ]);
  } finally {
    await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
});
