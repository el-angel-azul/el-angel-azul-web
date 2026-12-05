require('./helpers/sin-secretos');process.env.NODE_ENV='test';process.env.DATABASE_URL='pglite-en-memoria';
const test=require('node:test'),assert=require('node:assert/strict');
const {createHash,randomUUID}=require('node:crypto');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {applyHistoricalContract}=require('./helpers/historical-contract');
const {createMemoryStorage,exportLocalBundle,restoreLocalBundle}=require('./helpers/local-bundle');
const db=require('../lib/db'),documents=require('../lib/documents'),contracts=require('../lib/group-contract');
const fingerprint=source=>createHash('sha256').update(JSON.stringify(source)).digest('hex');
async function fixture(pool) {
  const prior=await require('./helpers/local-import-fixture').seedLocalImportTarget(pool);
  const {rows:[pax]}=await pool.query('select * from pasajeros where id=$1',[prior.passengerId]);
  await pool.query("update viajes set fecha_salida='2027-11-10',fecha_regreso='2027-11-17' where id=$1",[pax.viaje_id]);
  const source={codigo:'HIST-FICTICIO-001',fecha_creacion:'2025-01-01',estado:'activo',grupo_id:pax.grupo_id,viaje_id:pax.viaje_id,producto_id:pax.viaje_id,
    fecha_salida:'2027-11-10',fecha_regreso:'2027-11-17',revision_suscriptores:1,
    suscriptores:[{nombre:'Suscriptor ficticio uno',dni:'99001101',telefono:'',email:''},{nombre:'Suscriptor ficticio dos',dni:'99001102',telefono:'',email:''}],
    fecha_limite_pago:'2027-10-10',inscripcion_abierta:false,
    planes:[6,12,24].map((count,index)=>({clave:'plan-explicito-'+count,nombre:'Plan ficticio '+count,version:index+2,activo:true,moneda:'ARS',
      total:(count*100)+'.00',condiciones:'Condiciones explícitas del plan '+count,cuotas:Array.from({length:count},(_,i)=>({numero:i+1,concepto:'Cuota explícita '+(i+1),
        monto:'100.00',vencimiento:String(2025+Math.floor(i/12))+'-'+String(i%12+1).padStart(2,'0')+'-10'}))})),
    procedencia:{fuente:'Documento reservado de ensayo',referencia:'Referencia ficticia privada HC-001'},
    servicios:'Servicios históricos explícitos del documento ficticio',condiciones:'Condiciones históricas explícitas pendientes de verificar PDF'};
  return {source,prior,pax};
}
async function run(pool,source,{lote='contrato-ficticio',huella=fingerprint(source)}={}) {
  const client=await pool.connect();
  try {await client.query('BEGIN');const result=await applyHistoricalContract(client,source,{lote,huella});await client.query('COMMIT');return result;}
  catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
const counts=async pool=>(await pool.query(`select (select count(*)::int from contratos) as contratos,(select count(*)::int from planes_pago) as planes,
  (select count(*)::int from condiciones_planes) as condiciones,(select count(*)::int from datos_contrato_grupal) as suscriptores,
  (select count(*)::int from eventos_administrativos) as eventos,(select count(*)::int from condiciones_contratos_firmados) as firmas`)).rows[0];
const contractFor=async(pool,code)=>(await pool.query('select * from contratos where codigo_contrato=$1',[code])).rows[0];

test('pipeline contrato+planes → bundle A → PDF normal firmado → bundle B → Q06 → bundle C conserva todo utilizable',async()=>{
  const pool=await crearPoolLocal(),storage=createMemoryStorage();const restores=[];
  try {
    const {source,pax}=await fixture(pool);
    const before=(await pool.query('select * from planes_pago where contrato_id=$1',[pax.contrato_id])).rows;
    const priorTerms=(await pool.query('select * from condiciones_planes where plan_id=$1',[pax.plan_pago_id])).rows;
    const priorProduct=(await pool.query('select * from viajes where id=$1',[pax.viaje_id])).rows;
    const priorGroup=(await pool.query('select * from grupos where id=$1',[pax.grupo_id])).rows;
    const result=await run(pool,source);assert.deepEqual(result,{contratos:1,planes:3,suscriptores:2,firma_pendiente:true,fuente_documental_cotejada:false,reaplicado:false});
    assert.deepEqual((await pool.query('select * from planes_pago where contrato_id=$1',[pax.contrato_id])).rows,before);
    assert.deepEqual((await pool.query('select * from condiciones_planes where plan_id=$1',[pax.plan_pago_id])).rows,priorTerms);
    assert.deepEqual((await pool.query('select * from viajes where id=$1',[pax.viaje_id])).rows,priorProduct);
    assert.deepEqual((await pool.query('select * from grupos where id=$1',[pax.grupo_id])).rows,priorGroup);
    assert.equal((await pool.query('select count(*)::int as n from numeracion_estudiantil')).rows[0].n,0);
    const initial=await counts(pool);assert.equal((await run(pool,source)).reaplicado,true);assert.deepEqual(await counts(pool),initial);
    assert.equal((await pool.query('select count(*)::int as n from condiciones_contratos_firmados')).rows[0].n,0);
    const bundleA=await exportLocalBundle(pool,storage),A=await restoreLocalBundle(bundleA.bytes);restores.push(A);
    const contract=await contractFor(A.pool,source.codigo);assert.equal(contract.inscripcion_abierta,false);
    db.__test.setPool(A.pool);documents.__test.setStorage(A.storage.forBucket('documentos'));
    const read=await contracts.read(contract.id);assert.equal(read.contract.suscriptores.length,2);assert.equal(read.options.length,3);assert.equal(read.firmado,null);
    const pdf=await require('pdf-lib').PDFDocument.create();pdf.addPage().drawText('Contrato ficticio del circuito local');const pdfBytes=Buffer.from(await pdf.save());
    const uploaded=await documents.upload('contratos',contract.id,{id:randomUUID(),nombre:'Contrato ficticio HC.pdf',mime:'application/pdf',tipo:'contrato_firmado',contenidoBase64:pdfBytes.toString('base64')},'admin');
    const doc=await documents.review(uploaded.documento.id,{version:uploaded.documento._version,estado:'aprobado',visibleFamilia:false,observaciones:''},'admin');
    const actualServices='Servicios posteriores verificados por el flujo normal',actualTerms='Condiciones posteriores verificadas por el flujo normal';
    await contracts.recordSigned(contract.id,{documentoId:doc.id,fechaFirma:'2026-01-01',confirmada:true,revision:1,servicios:actualServices,condiciones:actualTerms},'admin');
    const frozen=(await A.pool.query('select * from condiciones_contratos_firmados where contrato_id=$1',[contract.id])).rows;
    await A.pool.query("update viajes set fecha_salida='2028-11-10',fecha_regreso='2028-11-17' where id=$1",[source.viaje_id]);
    const afterSigned=await run(A.pool,source);assert.equal(afterSigned.reaplicado,true);assert.equal(afterSigned.firma_pendiente,false);assert.equal(afterSigned.fuente_documental_cotejada,false);
    assert.deepEqual((await A.pool.query('select * from condiciones_contratos_firmados where contrato_id=$1',[contract.id])).rows,frozen);
    assert.equal((await A.pool.query('select fecha_salida::text as fecha from viajes where id=$1',[source.viaje_id])).rows[0].fecha,'2028-11-10');
    const pending=(await A.pool.query("select detalle->'pendiente' as pendiente from eventos_administrativos where entidad='importacion_contrato_historico_local'")).rows[0].pendiente;
    assert.equal(pending.condiciones,source.condiciones);assert.notEqual(pending.condiciones,actualTerms);
    const B=await restoreLocalBundle((await exportLocalBundle(A.pool,A.storage)).bytes);restores.push(B);
    const plans=(await B.pool.query('select * from planes_pago where contrato_id=$1 order by cuotas',[contract.id])).rows;assert.deepEqual(plans.map(plan=>plan.cuotas),[6,12,24]);
    const plan=plans[0],document='00990111';
    const tables={PASAJEROS:[{hoja:'PASAJEROS',fila:2,contrato_codigo:source.codigo,pasajero_dni:document,pasajero_tipo_doc:'DNI',grupo_codigo:source.grupo_id,viaje_codigo:source.viaje_id,
      total_personalizado:'600.00',pasajero_nombre:'Pasajero ficticio nuevo',pasajero_apellido:'Circuito histórico',pasajero_estado:'activo',plan_id:plan.id,pasajero_numeracion:'sin_numeracion'}],
      VIAJES_GRUPOS:[{hoja:'VIAJES_GRUPOS',fila:2,grupo_codigo:source.grupo_id,viaje_codigo:source.viaje_id,total_viaje:'600.00'}],
      CUOTAS:source.planes[0].cuotas.map((quota,i)=>({hoja:'CUOTAS',fila:i+2,contrato_codigo:source.codigo,pasajero_dni:document,cuota_numero:String(quota.numero),
        cuota_monto:quota.monto,cuota_vencimiento:quota.vencimiento,cuota_estado:'pagada'})),
      PAGOS:[{hoja:'PAGOS',fila:2,contrato_codigo:source.codigo,pasajero_dni:document,pago_fecha:'2026-01-01',pago_monto:'600.00',pago_medio:'efectivo',pago_estado:'confirmado',cuota_asociada:'',
        pago_imputaciones:JSON.stringify(source.planes[0].cuotas.map(quota=>({cuota_numero:String(quota.numero),monto:quota.monto})))}]};
    const created=await require('./helpers/aplicar-historicos-db').applyHistoricalTables(B.pool,tables,{lote:'pasajero-historico-ficticio',huella:fingerprint(tables),crearPasajeros:true});assert.equal(created.vinculos_creados,1);
    const Cbundle=await exportLocalBundle(B.pool,B.storage),C=await restoreLocalBundle(Cbundle.bytes);restores.push(C);
    db.__test.setPool(C.pool);documents.__test.setStorage(C.storage.forBucket('documentos'));
    const {rows:[passenger]}=await C.pool.query('select p.id from pasajeros p join personas pe on pe.id=p.persona_id where pe.numero_documento=$1',[document]);
    const account=await require('../lib/student-accounts').summaryWithClient(C.pool,passenger.id);assert.equal(account.saldo_centavos,'0');assert.equal(account.cuotas.length,6);
    assert.ok((await require('../lib/installment-booklet').generate({nombre:'Prueba ficticia'},account)).length>500);
    const cash=await require('../lib/cash-register').studentDetail(passenger.id);assert.equal(cash.saldo_centavos,'0');assert.equal(cash.sin_imputar_centavos,'0');assert.equal(cash.pagos.length,1);
    assert.deepEqual((await documents.download(doc.id,{actor:'admin'})).bytes,pdfBytes);
    const finalSigned=(await contracts.read(contract.id)).firmado;
    assert.equal(finalSigned.datos.financiaciones.length,3);assert.equal(finalSigned.condiciones,actualTerms);
    assert.equal(finalSigned.servicios,actualServices);assert.equal(finalSigned.datos.fecha_salida,source.fecha_salida);
    assert.equal((await contractFor(C.pool,source.codigo)).inscripcion_abierta,false);
    const audit=await require('../lib/admin-audit').list(new URLSearchParams());
    assert.doesNotMatch(JSON.stringify(audit),/Documento reservado|Referencia ficticia privada|Suscriptor ficticio|históricas explícitas/);
    assert.doesNotMatch(JSON.stringify(result),/Documento reservado|Referencia ficticia privada|Suscriptor|HIST-FICTICIO/);
  } finally {db.__test.setPool(null);for(const restored of restores)await restored.pool.close();await pool.close();}
});

test('tipos estrictos, fuentes incompletas y conflictos no generan contratos, planes ni correlativos',async()=>{
  const pool=await crearPoolLocal();
  try {
    const {source}=await fixture(pool),before=await counts(pool);
    const variants=[];
    for(const [field,value] of [['codigo',123],['grupo_id',[source.grupo_id]],['producto_id',randomUUID()],['estado','inactivo'],['estado','borrador'],
      ['inscripcion_abierta',true],['fecha_creacion',''],['fecha_salida','2027-11-11'],['fecha_regreso','2027-02-30'],['fecha_limite_pago',undefined],['servicios','']]) {
      const item=structuredClone(source);if(value===undefined)delete item[field];else item[field]=value;variants.push(item);
    }
    for(const [field,value] of [['dni',99001101],['nombre',['No convertir']],['dni',source.suscriptores[1].dni]]) {
      const item=structuredClone(source);item.suscriptores[0][field]=value;variants.push(item);
    }
    const inactive=structuredClone(source);inactive.planes.forEach(plan=>plan.activo=false);variants.push(inactive);
    const missing=structuredClone(source);delete missing.procedencia.referencia;variants.push(missing);
    const count=structuredClone(source);count.planes[0].cuotas[0].numero=2;variants.push(count);
    const amount=structuredClone(source);amount.planes[0].total='600.01';variants.push(amount);
    const duplicated=structuredClone(source);duplicated.planes[1].clave=duplicated.planes[0].clave;variants.push(duplicated);
    for(const value of variants) {await assert.rejects(run(pool,value),error=>error.code==='EAA_HISTORICAL_CONTRACT');assert.deepEqual(await counts(pool),before);}
    await assert.rejects(run(pool,source,{huella:'0'.repeat(64)}),error=>error.code==='EAA_HISTORICAL_CONTRACT');
    await run(pool,source);
    const saved=await counts(pool);
    await assert.rejects(run(pool,source,{lote:'otro-lote'}),/código contractual ya está registrado/);
    const changed=structuredClone(source);changed.codigo='OTRO-CODIGO-FICTICIO';await assert.rejects(run(pool,changed),/otra fuente/);
    assert.deepEqual(await counts(pool),saved);
  } finally {await pool.close();}
});

test('replay completo detecta planes, suscriptores, fechas, inscripción y procedencia alterados sin repararlos',async()=>{
  const pool=await crearPoolLocal();
  try {
    const {source}=await fixture(pool);await run(pool,source);const contract=await contractFor(pool,source.codigo);
    const {rows:[plan]}=await pool.query('select * from planes_pago where contrato_id=$1 order by id',[contract.id]);
    const changes=[['update planes_pago set activo=false where id=$1',[plan.id],'update planes_pago set activo=$2 where id=$1',[plan.id,plan.activo]],
      ['update condiciones_planes set condiciones=$2 where plan_id=$1',[plan.id,'Texto ficticio alterado'],'update condiciones_planes set condiciones=$2 where plan_id=$1',[plan.id,source.planes.find(p=>p.nombre===plan.nombre).condiciones]],
      ['update contratos set inscripcion_abierta=true where id=$1',[contract.id],'update contratos set inscripcion_abierta=false where id=$1',[contract.id]],
      ["update contratos set fecha_creacion='2025-01-02' where id=$1",[contract.id],"update contratos set fecha_creacion='2025-01-01' where id=$1",[contract.id]],
      ['update datos_contrato_grupal set revision=2 where contrato_id=$1',[contract.id],'update datos_contrato_grupal set revision=1 where contrato_id=$1',[contract.id]]];
    for(const [sql,args,undo,undoArgs] of changes) {await pool.query(sql,args);await assert.rejects(run(pool,source),/difieren/);await pool.query(undo,undoArgs);assert.equal((await run(pool,source)).reaplicado,true);}
    const {rows:[priceEvent]}=await pool.query("select id from eventos_administrativos where entidad='condiciones_plan' and entidad_id=$1",[plan.id]);
    for(const sql of ["update eventos_administrativos set detalle=jsonb_set(detalle,'{version}','999'::jsonb) where id=$1",
      'delete from eventos_administrativos where id=$1',
      "update eventos_administrativos set created_at=created_at+interval '1 second' where id=$1",
      "update eventos_administrativos set actor_username='actor_ficticio_alterado' where id=$1"]) {
      const client=await pool.connect();
      try {
        await client.query('BEGIN');await client.query(sql,[priceEvent.id]);
        await assert.rejects(applyHistoricalContract(client,source,{lote:'contrato-ficticio',huella:fingerprint(source)}),/difieren/);
        const count=(await client.query('select count(*)::int as n from eventos_administrativos where id=$1',[priceEvent.id])).rows[0].n;
        assert.equal(count,sql.startsWith('delete')?0:1);await client.query('ROLLBACK');
      } finally {client.release();}
      assert.equal((await run(pool,source)).reaplicado,true);
    }
    const {rows:[event]}=await pool.query("select id,detalle from eventos_administrativos where entidad='importacion_contrato_historico_local'");
    await pool.query("update eventos_administrativos set detalle=jsonb_set(detalle,'{pendiente,procedencia,referencia}','\"Referencia alterada\"'::jsonb) where id=$1",[event.id]);
    await assert.rejects(run(pool,source),/otra fuente/);
    await pool.query('update eventos_administrativos set detalle=$2::jsonb where id=$1',[event.id,JSON.stringify(event.detalle)]);
    assert.equal((await run(pool,source)).reaplicado,true);
    await pool.query("update eventos_administrativos set actor_username='actor_ficticio_alterado' where id=$1",[event.id]);
    await assert.rejects(run(pool,source),/otra fuente/);
  } finally {await pool.close();}
});

test('SAVEPOINT revierte un rechazo tardío conservando la transacción exterior y exige BEGIN',async()=>{
  const pool=await crearPoolLocal();
  try {
    const {source}=await fixture(pool),before=await counts(pool);
    const outside=await pool.connect();try {await assert.rejects(applyHistoricalContract(outside,source,{lote:'sin-begin',huella:fingerprint(source)}),error=>error.code==='EAA_HISTORICAL_CONTRACT');}finally{outside.release();}
    await pool.query(`create function rechazar_contrato_historico_ficticio() returns trigger language plpgsql as $$ begin
      if new.entidad='importacion_contrato_historico_local' then raise exception 'Dato privado ficticio'; end if; return new; end $$`);
    await pool.query('create trigger rechazar_contrato_historico_ficticio before insert on eventos_administrativos for each row execute function rechazar_contrato_historico_ficticio()');
    const client=await pool.connect();
    try {await client.query('BEGIN');await client.query("insert into colegios(nombre) values('Trabajo exterior ficticio preservado')");
      await assert.rejects(applyHistoricalContract(client,source,{lote:'contrato-ficticio',huella:fingerprint(source)}),error=>error.code==='EAA_HISTORICAL_CONTRACT'&&!/Dato privado|insert|235/.test(error.message));
      assert.deepEqual(await counts({query:client.query}),before);
      assert.equal((await client.query("select count(*)::int as n from colegios where nombre='Trabajo exterior ficticio preservado'")).rows[0].n,1);
      await client.query('COMMIT');
    } catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
    assert.equal((await pool.query("select count(*)::int as n from colegios where nombre='Trabajo exterior ficticio preservado'")).rows[0].n,1);
    assert.deepEqual(await counts(pool),before);
  } finally {await pool.close();}
});

test('reintentos concurrentes y dos lotes para el mismo código dejan un solo alta con locks en orden',async()=>{
  const pool=await crearPoolLocal();
  try {
    const {source}=await fixture(pool),locks=[];
    const observed={...pool,async connect(){const client=await pool.connect();return {...client,query(sql,args){
      if(sql.includes('pg_advisory_xact_lock'))locks.push(args[0].includes(':lote:')?'lote':'codigo');
      if(sql.includes('from grupos')||sql.startsWith('insert into contratos'))assert.equal(locks.at(-1),'codigo');
      return client.query(sql,args);
    }};}};
    const repeated=await Promise.all([run(observed,source),run(observed,source)]);
    assert.deepEqual(repeated.map(result=>result.reaplicado).sort(),[false,true]);
    assert.deepEqual(locks,['lote','codigo','lote','codigo']);
    const second=structuredClone(source);second.codigo='HIST-FICTICIO-002';
    const raced=await Promise.allSettled([run(pool,second,{lote:'lote-a'}),run(pool,second,{lote:'lote-b'})]);
    assert.equal(raced.filter(result=>result.status==='fulfilled').length,1);
    assert.equal(raced.filter(result=>result.status==='rejected'&&result.reason.code==='EAA_HISTORICAL_CONTRACT').length,1);
    assert.equal((await pool.query('select count(*)::int as n from contratos where codigo_contrato=$1',[second.codigo])).rows[0].n,1);
    assert.equal((await pool.query("select count(*)::int as n from eventos_administrativos where entidad='importacion_contrato_historico_local'")).rows[0].n,2);
  } finally {await pool.close();}
});

const diagnosticPool=()=>process.env.EAA_TEST_POSTGRES_LOCAL==='1'?require('./helpers/postgres-local').crearPostgresLocal():crearPoolLocal();

test('diagnóstico contractual identifica plan2/cuota2 y suscriptor2 sin valores ni claves privadas',async()=>{
  const pool=await diagnosticPool();
  try {
    const {source}=await fixture(pool),before=await counts(pool);
    const cases=[
      {edit:s=>{s.planes[1].cuotas[1].monto='Documento reservado 99001101';},hoja:'PLANES',fila:2,celda:'cuotas[1].monto'},
      {edit:s=>{s.suscriptores[1].dni=['99001102','Correo privado'];},hoja:'SUSCRIPTORES',fila:2,celda:'dni'},
      {edit:s=>{s.planes[1]['SQL PRIVADO 99001101']='Referencia ficticia privada';},hoja:'PLANES',fila:2,celda:'estructura'}
    ];
    for(const item of cases) {
      const changed=structuredClone(source);item.edit(changed);
      await assert.rejects(run(pool,changed),error=>{
        assert.equal(error.code,'EAA_HISTORICAL_CONTRACT');assert.equal(error.statusCode,409);
        assert.equal(error.message,'La fuente contractual requiere revisión antes de aplicarse.');
        assert.deepEqual(error.observaciones,[{hoja:item.hoja,fila:item.fila,celda:item.celda,motivo:'Revisá la estructura y el dato explícito de este campo.'}]);
        assert.doesNotMatch(JSON.stringify(error.observaciones),/990011|Documento reservado|Correo privado|SQL PRIVADO|Referencia ficticia/);return true;
      });
      assert.deepEqual(await counts(pool),before);
    }
  }finally{await pool.close();}
});

test('fallo SQL real en calendario plan2 revierte plan1 y mantiene posición segura sin inventar cuota culpable',async()=>{
  const pool=await diagnosticPool();
  try {
    const {source}=await fixture(pool),before=await counts(pool);
    await pool.query(`create function fallo_calendario_contrato_ficticio() returns trigger language plpgsql as $$ begin
      if new.actor_username='importacion_contrato_historico_local' and new.version=3 then raise exception 'SQL privado 99001102 Referencia ficticia privada'; end if; return new; end $$`);
    await pool.query('create trigger fallo_calendario_contrato_ficticio before insert on condiciones_planes for each row execute function fallo_calendario_contrato_ficticio()');
    const client=await pool.connect();let sawFirstPlan=false;
    const observed={...client,async query(sql,args){
      if(sql.startsWith('insert into condiciones_planes')&&args[1]===3) {
        assert.equal((await client.query("select count(*)::int as n from condiciones_planes where actor_username='importacion_contrato_historico_local'")).rows[0].n,1);sawFirstPlan=true;
      }
      return client.query(sql,args);
    }};
    try {
      await client.query('BEGIN');await client.query("insert into colegios(nombre) values('Trabajo exterior previo al lote ficticio')");
      await assert.rejects(applyHistoricalContract(observed,source,{lote:'fallo-plan-segundo',huella:fingerprint(source)}),error=>{
        assert.equal(error.code,'EAA_HISTORICAL_CONTRACT');assert.equal(error.statusCode,409);
        assert.equal(error.message,'La fuente contractual requiere revisión antes de aplicarse.');
        assert.deepEqual(error.observaciones,[{hoja:'PLANES',fila:2,celda:'cuotas',motivo:'La copia rechazó este registro. Se revirtió todo el lote.'}]);
        assert.doesNotMatch(JSON.stringify(error),/990011|SQL privado|Referencia ficticia|P0001|insert into|cronograma/);return true;
      });
      assert.equal(sawFirstPlan,true);assert.deepEqual(await counts({query:(...args)=>client.query(...args)}),before);
      assert.equal((await client.query("select count(*)::int as n from colegios where nombre='Trabajo exterior previo al lote ficticio'")).rows[0].n,1);
      await client.query('COMMIT');
    }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  }finally{await pool.close();}
});

test('replay y rechazo global no atribuyen el conflicto al último plan validado',async()=>{
  const pool=await diagnosticPool();
  try {
    const {source}=await fixture(pool);await run(pool,source);
    const changed=structuredClone(source);changed.planes[2].condiciones='Condiciones explícitas diferentes';
    await assert.rejects(run(pool,changed),error=>{
      assert.equal(error.message,'El lote corresponde a otra fuente contractual.');
      assert.deepEqual(error.observaciones,[{hoja:'CONTRATO',celda:'replay',motivo:'El lote, su fuente o los registros importados requieren revisión antes de reintentarlo.'}]);return true;
    });
    const conflict=structuredClone(source);conflict.codigo='OTRO-CODIGO-FICTICIO';
    await assert.rejects(run(pool,conflict,{huella:'0'.repeat(64)}),error=>{
      assert.deepEqual(error.observaciones,[{hoja:'CONTRATO',celda:'lote',motivo:'Este dato entra en conflicto con otro registro o con la historia existente.'}]);return true;
    });
    assert.equal((await run(pool,source)).reaplicado,true);
  }finally{await pool.close();}
});
