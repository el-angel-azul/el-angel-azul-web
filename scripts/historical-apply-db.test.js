const test=require('node:test');
const {adulterar}=require('./helpers/adulterar');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {applyHistoricalTables}=require('./helpers/aplicar-historicos-db');

const fingerprint=tables=>createHash('sha256').update(JSON.stringify(tables)).digest('hex');
const source=()=>({
  PASAJEROS:[{hoja:'PASAJEROS',fila:2,contrato_codigo:'HIST-LOCAL',pasajero_dni:'99001234',
    pasajero_tipo_doc:'DNI',grupo_codigo:'G-LOCAL',viaje_codigo:'V-LOCAL',total_personalizado:'100.01'}],
  VIAJES_GRUPOS:[{hoja:'VIAJES_GRUPOS',fila:2,grupo_codigo:'G-LOCAL',viaje_codigo:'V-LOCAL',total_viaje:'100.01'}],
  CUOTAS:[
    {hoja:'CUOTAS',fila:2,contrato_codigo:'HIST-LOCAL',pasajero_dni:'99001234',cuota_numero:'1',
      cuota_monto:'40',cuota_vencimiento:'2027-01-10',cuota_estado:'pagada'},
    {hoja:'CUOTAS',fila:3,contrato_codigo:'HIST-LOCAL',pasajero_dni:'99001234',cuota_numero:'2',
      cuota_monto:'60.01',cuota_vencimiento:'2027-02-10',cuota_estado:'pagada'}
  ],
  PAGOS:[
    {hoja:'PAGOS',fila:2,contrato_codigo:'HIST-LOCAL',pasajero_dni:'99001234',pago_fecha:'2026-12-01',
      pago_monto:'100.01',pago_medio:'Efectivo',pago_estado:'confirmado',cuota_asociada:'',
      pago_imputaciones:JSON.stringify([{cuota_numero:'1',monto:'40'},{cuota_numero:'2',monto:'60.01'}])},
    {hoja:'PAGOS',fila:3,contrato_codigo:'HIST-LOCAL',pasajero_dni:'99001234',pago_fecha:'2026-11-30',
      pago_monto:'10',pago_medio:'Transferencia',pago_estado:'anulado',cuota_asociada:'2'}
  ]
});

async function fixture() {
  const pool=await crearPoolLocal();
  const row=async(sql,params)=>(await pool.query(sql,params)).rows[0];
  const school=await row("insert into colegios(nombre) values('Colegio ficticio histórico') returning id");
  const trip=await row("insert into viajes(categoria,legacy_id,destino,titulo) values('mixto','V-LOCAL','Prueba','Viaje ficticio') returning id");
  const group=await row("insert into grupos(legacy_id,viaje_id,colegio_id,curso,division) values('G-LOCAL',$1,$2,'5','A') returning id",[trip.id,school.id]);
  const contract=await row("insert into contratos(codigo_contrato,viaje_id,grupo_id,estado) values('HIST-LOCAL',$1,$2,'activo') returning id",[trip.id,group.id]);
  const plan=await row("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan ficticio histórico',2) returning id",[contract.id]);
  const schedule=[{numero:1,concepto:'Primera cuota',vencimiento:'2027-01-10',monto_centavos:'4000'},
    {numero:2,concepto:'Segunda cuota',vencimiento:'2027-02-10',monto_centavos:'6001'}];
  await pool.query(`insert into condiciones_planes(plan_id,version,moneda,total_centavos,cronograma,condiciones,actor_username)
    values($1,1,'ARS',10001,$2::jsonb,'Condiciones ficticias preexistentes','admin')`,[plan.id,JSON.stringify(schedule)]);
  const person=await row("insert into personas(numero_documento,nombre) values('99001234','Persona ficticia histórica') returning id");
  const passenger=await row(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado)
    values($1,$2,$3,$4,$5,'activo') returning id`,[person.id,trip.id,group.id,contract.id,plan.id]);
  return {pool,trip,group,contract,plan,passenger};
}

const apply=(pool,tables,lote='lote-ficticio')=>applyHistoricalTables(pool,tables,{lote,huella:fingerprint(tables)});
const counts=async pool=>(await pool.query(`select
  (select count(*)::int from cuentas_pasajeros) as cuentas,
  (select count(*)::int from cuotas_pasajeros) as cuotas,
  (select count(*)::int from pagos_manuales) as cobros,
  (select count(*)::int from imputaciones_pagos) as imputaciones,
  (select count(*)::int from eventos_administrativos where entidad='importacion_historica_local') as lotes`)).rows[0];

test('aplica centavos, reparto y anulados en una sola copia local y reintenta sin duplicar',async()=>{
  const {pool}=await fixture();
  try {
    const tables=source();
    const applied=await apply(pool,tables);
    assert.deepEqual(applied,{cuentas:1,cuotas:2,cobros:2,imputaciones:3,reaplicado:false});
    const before=await counts(pool);
    assert.deepEqual(before,{cuentas:1,cuotas:2,cobros:2,imputaciones:3,lotes:1});
    assert.deepEqual(await apply(pool,tables),{...applied,reaplicado:true});
    assert.deepEqual(await counts(pool),before);
    const {rows:payments}=await pool.query('select estado,monto_centavos::text,caja_sesion_id from pagos_manuales order by fecha');
    assert.deepEqual(payments,[{estado:'anulado',monto_centavos:'1000',caja_sesion_id:null},
      {estado:'confirmado',monto_centavos:'10001',caja_sesion_id:null}]);
    const {rows:[account]}=await pool.query('select revision_cuenta,condiciones,plan_nombre from cuentas_pasajeros');
    assert.deepEqual(account,{revision_cuenta:1,condiciones:'Condiciones ficticias preexistentes',plan_nombre:'Plan ficticio histórico'});
    const {rows:[event]}=await pool.query("select detalle from eventos_administrativos where entidad='importacion_historica_local'");
    assert.equal(event.detalle.huella,fingerprint(tables));
    assert.doesNotMatch(JSON.stringify(event.detalle),/99001234|Persona ficticia/);
    const changed=structuredClone(tables);
    changed.PAGOS[0].pago_referencia='Referencia corregida';
    await assert.rejects(apply(pool,changed),error=>error.statusCode===409&&/otra fuente/.test(error.message));
    assert.deepEqual(await counts(pool),before);
  } finally {await pool.close();}
});

test('dos reintentos simultáneos del mismo lote conservan un solo asiento de aplicación',async()=>{
  const {pool}=await fixture();
  try {
    const tables=source();
    const results=await Promise.all([apply(pool,tables),apply(pool,tables)]);
    assert.deepEqual(results.map(row=>row.reaplicado).sort(),[false,true]);
    assert.equal((await counts(pool)).lotes,1);
  } finally {await pool.close();}
});

test('importa la acreditación explícita y conserva la transferencia anulada con efecto cero',async()=>{
  const {pool}=await fixture();
  try {
    const tables=source();
    Object.assign(tables.PAGOS[0],{pago_medio:'Transferencia',pago_referencia:'Comprobante original ficticio',
      pago_fecha_acreditacion:'2026-12-02',pago_cuenta_acreditacion:'Cuenta reservada ficticia',pago_referencia_extracto:'EXTRACTO-001'});
    Object.assign(tables.PAGOS[1],{pago_fecha_acreditacion:'2026-11-30',
      pago_cuenta_acreditacion:'Cuenta reservada ficticia',pago_referencia_extracto:'EXTRACTO-ANULADO'});
    assert.equal((await apply(pool,tables)).reaplicado,false);
    const {rows}=await pool.query(`select p.estado,p.referencia,p.caja_sesion_id,c.cuenta,c.referencia as extracto,
      c.moneda,c.monto_centavos::text,c.fecha_acreditacion::text,c.actor
      from pagos_manuales p join conciliaciones_transferencia c on c.pago_id=p.id order by p.fecha`);
    assert.deepEqual(rows,[
      {estado:'anulado',referencia:'',caja_sesion_id:null,cuenta:'Cuenta reservada ficticia',extracto:'EXTRACTO-ANULADO',
        moneda:'ARS',monto_centavos:'1000',fecha_acreditacion:'2026-11-30',actor:'importacion_historica_local'},
      {estado:'confirmado',referencia:'Comprobante original ficticio',caja_sesion_id:null,cuenta:'Cuenta reservada ficticia',extracto:'EXTRACTO-001',
        moneda:'ARS',monto_centavos:'10001',fecha_acreditacion:'2026-12-02',actor:'importacion_historica_local'}
    ]);
    const {rows:[paid]}=await pool.query("select sum(monto_centavos) filter(where estado='confirmado')::text as total from pagos_manuales");
    assert.equal(paid.total,'10001');
    assert.equal((await apply(pool,tables)).reaplicado,true);
    const {rows:[count]}=await pool.query('select count(*)::int as n from conciliaciones_transferencia');
    assert.equal(count.n,2);
    const {rows:[event]}=await pool.query("select detalle from eventos_administrativos where entidad='importacion_historica_local'");
    assert.deepEqual(event.detalle.resumen_cobros,{acreditaciones:2,anulados:1});
    assert.doesNotMatch(JSON.stringify(event.detalle),/Cuenta reservada ficticia|EXTRACTO-001|EXTRACTO-ANULADO/);
    const modified=structuredClone(tables);
    modified.PAGOS[0].pago_referencia_extracto='OTRO-EXTRACTO';
    await assert.rejects(apply(pool,modified),error=>error.statusCode===409&&/otra fuente/.test(error.message));
    const {contrastTables}=require('./previsualizar-historicos');
    const report=await contrastTables(modified,pool,{moneda:'ARS',tipoDocumento:'DNI'});
    assert.deepEqual(report.contraste.resultados[0].cobros.diferencias,[{fila:2,estado:'referencia_de_extracto_distinta'}]);
    assert.doesNotMatch(JSON.stringify(report),/Cuenta reservada|EXTRACTO-001|OTRO-EXTRACTO/);
    await adulterar(pool,"update conciliaciones_transferencia set monto_centavos=monto_centavos+1 where referencia='EXTRACTO-001'");
    await assert.rejects(apply(pool,tables),error=>/conciliación posterior/.test(error.message));
  } finally {await pool.close();}
});

test('un extracto repetido revierte todo el lote y una fecha errónea no crea asientos',async()=>{
  const {pool}=await fixture();
  try {
    const tables=source();
    for(const payment of tables.PAGOS) Object.assign(payment,{
      pago_medio:'Transferencia',pago_fecha_acreditacion:'2026-12-02',
      pago_cuenta_acreditacion:'Cuenta ficticia duplicada',pago_referencia_extracto:'EXTRACTO-UNICO'
    });
    await assert.rejects(apply(pool,tables),error=>error.code==='EAA_HISTORICAL_IMPORT');
    assert.deepEqual(await counts(pool),{cuentas:0,cuotas:0,cobros:0,imputaciones:0,lotes:0});
    assert.equal((await pool.query('select count(*)::int as n from conciliaciones_transferencia')).rows[0].n,0);
    tables.PAGOS[0].pago_referencia_extracto='EXTRACTO-CORREGIDO';
    tables.PAGOS[0].pago_fecha_acreditacion='2026-02-30';
    await assert.rejects(apply(pool,tables),error=>error.statusCode===400);
    assert.equal((await counts(pool)).cuentas,0);
    tables.PAGOS[0].pago_fecha_acreditacion='2026-12-02';
    assert.equal((await apply(pool,tables)).reaplicado,false);
  } finally {await pool.close();}
});

test('rechaza diferencias de identidad y calendario sin crear cuenta ni cobros',async()=>{
  const {pool}=await fixture();
  try {
    for(const mutate of [
      tables=>{tables.PASAJEROS[0].grupo_codigo='OTRO';tables.VIAJES_GRUPOS[0].grupo_codigo='OTRO';},
      tables=>{tables.CUOTAS[0].cuota_vencimiento='2027-01-11';},
      tables=>{tables.PASAJEROS[0].contrato_individual='OTRO-01';},
      tables=>{tables.PASAJEROS[0].numero_cliente='999';},
      tables=>{tables.CUOTAS[0].cuota_segundo_vencimiento='2027-01-20';tables.CUOTAS[0].cuota_segundo_importe='45';}
    ]) {
      const tables=source();mutate(tables);
      await assert.rejects(apply(pool,tables),error=>error.code==='EAA_HISTORICAL_IMPORT');
      assert.deepEqual(await counts(pool),{cuentas:0,cuotas:0,cobros:0,imputaciones:0,lotes:0});
    }
  } finally {await pool.close();}
});

test('rechaza créditos de revisiones previas, estados pendientes y acreditaciones sin extracto',async()=>{
  const {pool}=await fixture();
  try {
    for(const mutate of [
      tables=>{tables.CUOTAS[0].cuota_estado='en_revision';},
      tables=>{tables.PAGOS[1].cuota_revision_anterior='1';},
      tables=>{tables.PAGOS[1].pago_estado='en_revision';},
      tables=>{tables.PAGOS[1].pago_fecha_acreditacion='2026-11-30';},
      tables=>{tables.PAGOS[1].pago_moneda_recibida='USD';tables.PAGOS[1].pago_importe_recibido='1';tables.PAGOS[1].pago_cotizacion='10';}
    ]) {
      const tables=source();mutate(tables);
      await assert.rejects(apply(pool,tables),error=>error.code==='EAA_HISTORICAL_IMPORT'&&error.statusCode===400);
      assert.equal((await counts(pool)).cuentas,0);
    }
  } finally {await pool.close();}
});

test('una falla de auditoría revierte cuentas, cuotas, cobros e imputaciones',async()=>{
  const {pool}=await fixture();
  try {
    await pool.query(`create function rechazar_lote_ficticio() returns trigger language plpgsql as $$
      begin if new.entidad='importacion_historica_local' then raise exception 'Fallo ficticio'; end if; return new; end $$`);
    await pool.query('create trigger rechazar_lote_ficticio before insert on eventos_administrativos for each row execute function rechazar_lote_ficticio()');
    await assert.rejects(apply(pool,source()),error=>error.code==='EAA_HISTORICAL_IMPORT');
    assert.deepEqual(await counts(pool),{cuentas:0,cuotas:0,cobros:0,imputaciones:0,lotes:0});
    await pool.query('drop trigger rechazar_lote_ficticio on eventos_administrativos');
    assert.equal((await apply(pool,source())).reaplicado,false);
    await assert.rejects(apply(pool,source(),'otro-lote'),error=>/historial financiero/.test(error.message));
  } finally {await pool.close();}
});

test('el rechazo del segundo cobro revierte también el primero con su imputación y la cuenta creada',async()=>{
  const {pool}=await fixture();
  try {
    await pool.query(`create function rechazar_segundo_cobro_ficticio() returns trigger language plpgsql as $$
      begin if exists(select 1 from pagos_manuales) then raise exception 'Segundo cobro ficticio rechazado'; end if; return new; end $$`);
    await pool.query('create trigger rechazar_segundo_cobro_ficticio before insert on pagos_manuales for each row execute function rechazar_segundo_cobro_ficticio()');
    await assert.rejects(apply(pool,source()),error=>{
      assert.equal(error.code,'EAA_HISTORICAL_IMPORT');
      assert.deepEqual(error.observaciones,[{hoja:'PAGOS',fila:2,motivo:'La copia rechazó un registro y se revirtió todo el lote.'}]);
      assert.doesNotMatch(JSON.stringify(error.observaciones),/99001234|HIST-LOCAL/);
      return true;
    });
    assert.deepEqual(await counts(pool),{cuentas:0,cuotas:0,cobros:0,imputaciones:0,lotes:0});
    await pool.query('drop trigger rechazar_segundo_cobro_ficticio on pagos_manuales');
    assert.equal((await apply(pool,source())).reaplicado,false);
  } finally {await pool.close();}
});

test('una cuenta existente o una copia alterada impiden reaplicar el lote',async()=>{
  const {pool}=await fixture();
  try {
    const tables=source();
    await apply(pool,tables);
    const {rows:[payment]}=await pool.query("select id from pagos_manuales where estado='confirmado'");
    await adulterar(pool,"update pagos_manuales set estado='anulado',anulado_por='admin',motivo_anulacion='Cambio ficticio posterior' where id=$1",[payment.id]);
    await assert.rejects(apply(pool,tables),error=>/conciliación posterior/.test(error.message));
    assert.equal((await counts(pool)).lotes,1);
  } finally {await pool.close();}
});

test('rechaza pools ajenos a la copia local y una huella que no corresponde a la fuente',async()=>{
  await assert.rejects(applyHistoricalTables({connect(){throw new Error('No debe conectarse');}},source(),{}),/PGlite local/);
  const {pool}=await fixture();
  try {
    await assert.rejects(applyHistoricalTables(pool,source(),{lote:'lote',huella:'0'.repeat(64)}),/huella/);
    assert.equal((await counts(pool)).cuentas,0);
  } finally {await pool.close();}
});


test('conserva el segundo vencimiento de un plan anterior sin recargo declarado',async()=>{
  const {pool,plan,passenger}=await fixture();
  try {
    await pool.query(`update condiciones_planes set cronograma=jsonb_set(cronograma,
      '{0,segundo_vencimiento}','"2027-01-20"'::jsonb) where plan_id=$1`,[plan.id]);
    const tables=source();
    tables.CUOTAS[0].cuota_segundo_vencimiento='2027-01-20';
    tables.CUOTAS[0].cuota_segundo_importe='40';
    assert.equal((await apply(pool,tables)).cuentas,1);
    const summary=await require('../lib/student-accounts').summaryWithClient(pool,passenger.id);
    assert.equal(summary.cuotas[0].segundo_vencimiento,'2027-01-20');
    assert.equal(summary.cuotas[0].recargo_segundo_centavos,'0');
    assert.equal(summary.cuotas[0].segundo_importe_centavos,'4000');
    assert.equal((await apply(pool,tables)).reaplicado,true);
  } finally {await pool.close();}
});
