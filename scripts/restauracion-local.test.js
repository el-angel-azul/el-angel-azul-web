Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true'});
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const inventorySql=readFileSync(join(__dirname,'../docs/COTEJO-ESQUEMA-0052-0077.sql'),'utf8');
async function inventory(pool) {
  const client=await pool.connect();
  try {
    await client.query('begin read only');
    const {rows}=await client.query(inventorySql);
    await client.query('commit');
    return rows;
  } catch(error) {await client.query('rollback');throw error;}
  finally {client.release();}
}
function assertComplete(rows) {
  assert.equal(new Set(rows.map(row=>row.version)).size,26);
  assert.equal(rows.length,91);
  assert.deepEqual(rows.filter(row=>!row.presente),[]);
}
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {seedStudentDemo}=require('./helpers/demo-estudiantil');
const vistasDeBajas=require('./helpers/vistas-de-bajas');
const db=require('../lib/db');
const accounts=require('../lib/student-accounts');
const portal=require('../lib/passenger-portal');
const ledger=require('../lib/payments-ledger');
const cash=require('../lib/cash-register');
const medical=require('../lib/medical-record');
const attention=require('../lib/attention');
const adminUsers=require('../lib/admin-users');
const {todayInCordoba}=require('../lib/student-delinquency');
const {generate}=require('../lib/payment-receipt');

test('una copia ficticia restaura chequera, comprobantes, arqueo y ficha médica',async()=>{
  const native=process.env.EAA_TEST_POSTGRES_LOCAL==='1';
  const origen=native?await require('./helpers/postgres-local').crearPostgresLocal():await crearPoolLocal();
  let restaurado;
  try {
    db.__test.setPool(origen);
    await seedStudentDemo(origen);
    const {rows:[{pasajero_id:pasajeroId}]}=await origen.query('select pasajero_id from pagos_manuales limit 1');
    const turno=await cash.open({id:randomUUID(),inicial:{ARS:'100'}},'admin');
    const {pago}=await ledger.create({
      id:randomUUID(),pasajeroId,fecha:'2027-07-10',monto:'50',medio:'efectivo',
      concepto:'Cobro ficticio de restauración',cajaSesionId:turno.id
    },'admin');
    const {pago:transferencia}=await ledger.create({
      id:randomUUID(),pasajeroId,fecha:'2027-07-10',monto:'25',medio:'transferencia',
      concepto:'Transferencia ficticia de restauración',cajaSesionId:turno.id
    },'admin');
    const datosBancarios={
      pagoId:transferencia.id,cuenta:'BANCO-FICTICIO',referencia:'RESTAURACION-001',
      moneda:'ARS',monto:'25',fechaAcreditacion:'2026-07-10'
    };
    await cash.reconcile(datosBancarios,'admin');
    const conciliaciones=await cash.transfers(new URLSearchParams({q:datosBancarios.referencia}));
    assert.equal(conciliaciones.transferencias.length,1);
    assert.equal(conciliaciones.resumen[0].centavos,'2500');
    const {pago:conversion}=await ledger.create({
      id:randomUUID(),pasajeroId,fecha:'2027-07-10',monto:'1.01',moneda:'USD',medio:'efectivo',
      cotizacion:'1000.500001',cotizacionConfirmada:true,concepto:'Conversión ficticia de restauración',cajaSesionId:turno.id
    },'admin');
    const exportBefore=await attention.accountExport(pasajeroId);
    const cierre=await cash.close({sesionId:turno.id,contado:{ARS:'149',USD:'1.01'}},'admin');
    const cuenta=await accounts.summary(pasajeroId,'2027-07-10');
    const {destinatarios}=await portal.targets(pasajeroId);
    const tutor=destinatarios.find(row=>row.tipo==='responsable');
    const {enlace}=await portal.invite(pasajeroId,{
      tipo:'responsable',destinatarioId:tutor.id,canalVerificado:true
    },'admin');
    const acceso=enlace.split('acceso=')[1];
    const sesion=await portal.consume(acceso);
    const {rows:[ajeno]}=await origen.query('select id from pasajeros where id<>$1 limit 1',[pasajeroId]);
    await origen.query('delete from pasajero_responsables where pasajero_id=$1 and responsable_id=$2',[ajeno.id,tutor.id]);
    const negative={tiene:false,detalle:''};
    const fichaMedica=await medical.save(pasajeroId,{
      revision:0,consentimiento:true,
      datos:{
        grupoSanguineo:'No sé',cobertura:{tipo:'sin_cobertura'},
        contactos:[{nombre:'Contacto ficticio de respaldo',parentesco:'Madre',telefono:'3795550123'}],
        alergias:negative,medicacion:negative,dieta:negative,cirugias:negative,limitaciones:negative,
        condiciones:['asma'],vacunaAntitetanica:'no_sabe',autorizaciones:{atencionUrgencia:true}
      }
    },{admin:'admin'});
    const pendingNote={id:randomUUID(),texto:'Seguimiento ficticio pendiente',recordarEl:todayInCordoba()};
    const completedNote={...pendingNote,id:randomUUID(),texto:'Seguimiento ficticio realizado'};
    for(const note of [pendingNote,completedNote]) {
      await attention.addNote('pasajeros',pasajeroId,note,'admin');
    }
    await attention.completeReminder(completedNote.id,'admin');
    const configuredUser={usuario:'agente2',nombre:'Caja ficticia',perfil:'caja',configurada:true};
    const assignedUser=await adminUsers.save('agente2',{
      nombre:'Agente ficticio de respaldo',activo:true,perfil:'vendedor',
      version:(await adminUsers.read('agente2',configuredUser)).version
    },configuredUser,'admin');
    restaurado=native?origen.restoreCopy():await crearPoolLocal({copia:await origen.copiaLocal()});
    db.__test.setPool(restaurado);
    assert.deepEqual(await adminUsers.read('agente2',configuredUser),assignedUser.cuenta);
    const restoredUser=await adminUsers.save('agente2',{
      nombre:assignedUser.cuenta.nombre,activo:true,perfil:null,version:assignedUser.cuenta.version
    },configuredUser,'admin');
    assert.equal(restoredUser.cuenta.perfil,'caja');
    assert.deepEqual(await adminUsers.read('agente2',configuredUser,origen),assignedUser.cuenta);
    assert.deepEqual(await accounts.summary(pasajeroId,'2027-07-10'),cuenta);
    const pending=await attention.reminders(new URLSearchParams());
    const completed=await attention.reminders(new URLSearchParams({estado:'realizados'}));
    assert.equal(pending.rows.find(row=>row.nota_id===pendingNote.id).texto,pendingNote.texto);
    assert.equal(completed.rows.find(row=>row.nota_id===completedNote.id).completado_por,'admin');
    await attention.completeReminder(pendingNote.id,'admin');
    assert.equal((await origen.query('select completado_en from atencion_recordatorios where nota_id=$1',
      [pendingNote.id])).rows[0].completado_en,null);
    const estado=await cash.status();
    assert.equal(estado.actual,null);
    assert.deepEqual(estado.historial[0].arqueo,cierre.arqueo);
    assert.deepEqual(estado.historial[0].arqueo.diferencia,{ARS:'-100',USD:'0'});
    const restoredExport=await attention.accountExport(pasajeroId);
    assert.deepEqual(restoredExport.pagos,exportBefore.pagos);
    const converted=restoredExport.pagos.find(row=>row.id===conversion.id);
    assert.deepEqual([converted.moneda_recibida,converted.recibido_centavos,converted.cotizacion_micros,
      converted.monto_centavos],['USD','101','1000500001','101051']);
    assert.equal(restoredExport.pagos.find(row=>row.id===transferencia.id).acreditacion,'2026-07-10');
    const movimiento=await ledger.receipt(pago.id);
    assert.equal(movimiento.caja_sesion_id,turno.id);
    assert.equal(Buffer.from(await generate(movimiento)).subarray(0,5).toString(),'%PDF-');
    const movimientosRestaurados=()=>cash.transfers(new URLSearchParams({q:datosBancarios.referencia}));
    assert.deepEqual(await movimientosRestaurados(),conciliaciones);
    assert.equal((await cash.reconcile(datosBancarios,'admin')).pago_id,transferencia.id);
    assert.deepEqual(await movimientosRestaurados(),conciliaciones);
    const {rows:[eventosTransferencia]}=await restaurado.query(`
      select count(*)::int as n from eventos_administrativos
      where entidad_id=$1 and accion='conciliar_transferencia'`,[transferencia.id]);
    assert.equal(eventosTransferencia.n,1);
    const identidad=await portal.session(sesion);
    assert.equal(identidad.responsable_id,tutor.id);
    await portal.owns(identidad,pasajeroId);
    await assert.rejects(portal.owns(identidad,ajeno.id),{statusCode:404});
    assert.deepEqual(await medical.read(pasajeroId,{identity:identidad}),fichaMedica);
    const fichaPdf=await medical.pdf(pasajeroId,{identity:identidad});
    assert.ok(fichaPdf.nombreArchivo.endsWith('.pdf'));
    assert.equal(Buffer.from(fichaPdf.bytes).subarray(0,5).toString(),'%PDF-');
    await assert.rejects(medical.pdf(ajeno.id,{identity:identidad}),{statusCode:404});
    await assert.rejects(portal.consume(acceso),{statusCode:401});
    const {rows:auditoria}=await restaurado.query(`select accion,actor_username from eventos_administrativos
      where entidad='caja' and entidad_id=$1 order by accion`,[turno.id]);
    assert.deepEqual(auditoria,[
      {accion:'abrir',actor_username:'admin'},
      {accion:'cerrar',actor_username:'admin'}
    ]);

  } finally {
    if(!native) await restaurado?.close();
    await origen.close();
  }
});

test('las migraciones posteriores a 0051 conservan datos existentes y protegen tablas nuevas',async()=>{
  const native=process.env.EAA_TEST_POSTGRES_LOCAL==='1';
  const pool=native?await require('./helpers/postgres-local').crearPostgresLocal({hasta:51}):await crearPoolLocal({hasta:51});
  let restored;
  try {
    const before=await inventory(pool);
    assert.equal(new Set(before.map(row=>row.version)).size,26);
    assert.deepEqual(before.filter(row=>row.presente),[]);
    db.__test.setPool(pool);
    await vistasDeBajas.crear(pool);
    await seedStudentDemo(pool,{withDeparture:true});
    const {rows:[{pasajero_id:id}]}=await pool.query('select pasajero_id from pagos_manuales limit 1');
    const note={id:randomUUID(),texto:'Nota ficticia anterior a los recordatorios'};
    await attention.addNote('pasajeros',id,note,'admin');
    const shift=randomUUID(),expense=randomUUID();
    const arqueo={contado:{ARS:'9000'},esperado:{ARS:'9000'},diferencia:{ARS:'0'}};
    await pool.query(`insert into caja_sesiones(id,abierta_por,inicial,cerrada_en,cerrada_por,arqueo)
      values($1,'admin','{"ARS":"10000"}',now(),'admin',$2)`,[shift,JSON.stringify(arqueo)]);
    await pool.query(`insert into caja_egresos(id,sesion_id,moneda,monto_centavos,concepto,actor)
      values($1,$2,'ARS',1000,'Gasto ficticio anterior al cambio','admin')`,[expense,shift]);
    const oldAccount=await accounts.summary(id);
    const {rows:[departure]}=await pool.query('select id,activo from contingentes');

    const quoteId=randomUUID(),opportunityId=randomUUID();
    await pool.query(`insert into oportunidades_estudiantiles(id,colegio_id,titulo,vendedor,estado)
      select $1,id,'Propuesta anterior a la migración','agente3','propuesta' from colegios limit 1`,[opportunityId]);
    await pool.query(`insert into propuestas_comerciales(id,oportunidad_id,revision,titulo,alcance,condiciones,vigente_hasta,creada_por)
      values($1,$2,1,'Presupuesto anterior','Viaje ficticio','Precio escrito original','2099-12-31','agente3')`,
      [quoteId,opportunityId]);
    await pool.query(`insert into autorizaciones_propuestas_comerciales(propuesta_id,autorizada_por)
      values($1,'admin')`,[quoteId]);

    const oldRequestId=randomUUID();
    const {rows:[oldRequest]}=await pool.query(`insert into solicitudes_baja(id,pasajero_id,canal,motivo,registrada_por)
      values($1,$2,'escrito','Solicitud escrita ficticia previa','admin') returning *`,[oldRequestId,id]);

    const {rows:[oldLiquidation]}=await pool.query(`insert into liquidaciones_baja
      (id,solicitud_id,revision,clausula,valor_viaje_centavos,retencion_centavos,devolucion_centavos,
       cobrado_centavos,saldo_centavos,preparada_por)
      values($1,$2,1,'Cláusula ficticia anterior',10000,0,0,0,10000,'admin') returning *`,
      [randomUUID(),oldRequestId]);
    await pool.query("insert into numeracion_estudiantil(clave,siguiente) values ('contrato_grupal',67527)");
    await vistasDeBajas.quitar(pool);
    await pool.migrate();
    const upgradedInventory=await inventory(pool);
    assertComplete(upgradedInventory);
    // 0085 agrega a la cuenta una columna vacía; los datos anteriores no cambian.
    const upgradedAccount={...oldAccount,cuenta:{...oldAccount.cuenta,reincorporacion_id:null}};
    const {rows:[migratedLiquidation]}=await pool.query('select * from liquidaciones_baja where id=$1',[oldLiquidation.id]);
    assert.deepEqual(migratedLiquidation,{
      ...oldLiquidation,salida_al_preparar:null,dias_hasta_salida_al_preparar:null
    });
    const {rows:[sequence]}=await pool.query("select siguiente::text,paso,temporada_grupal from numeracion_estudiantil where clave='contrato_grupal'");
    assert.deepEqual(sequence,{siguiente:'67527',paso:1,temporada_grupal:null});
    await assert.rejects(pool.query("update numeracion_estudiantil set paso=100 where clave='cliente'"),{code:'23514'});
    await assert.rejects(pool.query("update numeracion_estudiantil set paso=100,temporada_grupal=2026 where clave='contrato_grupal'"),{code:'23514'});
    await pool.query("update numeracion_estudiantil set paso=100,temporada_grupal=2027 where clave='contrato_grupal'");
    assert.deepEqual(await accounts.summary(id),upgradedAccount);
    const {rows:[migratedRequest]}=await pool.query('select * from solicitudes_baja where id=$1',[oldRequestId]);
    assert.deepEqual(migratedRequest,{...oldRequest,escrito_documento_id:null,
      cancelada_por:null,cancelada_en:null,cancelacion_motivo:null});
    const commercial=require('../lib/student-commercial');
    const seller={user:'agente3',role:'ventas'};
    const [legacyQuote]=await commercial.proposals(opportunityId,seller);
    assert.equal(legacyQuote.id,quoteId);
    assert.equal(legacyQuote.condiciones,'Precio escrito original');
    assert.equal(legacyQuote.autorizada_por,'admin');
    assert.equal(legacyQuote.precio_pasajero_centavos,null);
    const offer={id:randomUUID(),revision:1,titulo:'Presupuesto revisado',alcance:'Viaje ficticio',
      condiciones:'Precio revisado',vigenteHasta:'2099-12-31',precioPasajero:'100,01'};
    assert.equal((await commercial.saveProposal(opportunityId,offer,seller)).creada,true);
    const [newQuote,recoveredQuote]=await commercial.proposals(opportunityId,seller);
    assert.equal(newQuote.precio_pasajero_centavos,'10001');
    assert.deepEqual(recoveredQuote,legacyQuote);
    const {rows:[oldShift]}=await pool.query('select arqueo from caja_sesiones where id=$1',[shift]);
    assert.deepEqual(oldShift.arqueo,arqueo);
    const {rows:[oldExpense]}=await pool.query('select tipo,monto_centavos::text from caja_egresos where id=$1',[expense]);
    assert.deepEqual(oldExpense,{tipo:'gasto',monto_centavos:'1000'});
    const {rows:[oldDeparture]}=await pool.query('select id,activo,cerrado_at,cerrado_por from contingentes');
    assert.deepEqual(oldDeparture,{...departure,cerrado_at:null,cerrado_por:null});
    const authorize=(listId,pending,note)=>pool.query(`insert into autorizaciones_lista_contingente
      (id,contingente_id,revision,pasajeros,pendientes,observaciones,actor)
      values($1,$2,1,$3::jsonb,$4,$5,'admin')`,
      [listId,departure.id,JSON.stringify([{id,control:'requiere_revision'}]),pending,note]);
    await assert.rejects(authorize(randomUUID(),2,'Revisar documentación'),{code:'23514'});
    await assert.rejects(authorize(randomUUID(),1,''),{code:'23514'});
    const listId=randomUUID();
    await authorize(listId,1,'Revisar documentación');
    await assert.rejects(authorize(randomUUID(),1,'Duplicado'),{code:'23505'});
    await assert.rejects(pool.query("update autorizaciones_lista_contingente set pendientes=0 where id=$1",[listId]));
    await assert.rejects(pool.query("delete from autorizaciones_lista_contingente where id=$1",[listId]));
    assert.ok((await attention.notes('pasajeros',id,new URLSearchParams())).rows.some(row=>row.id===note.id));
    assert.deepEqual((await attention.reminders(new URLSearchParams())).rows,[]);
    const {rows:tables}=await pool.query(`select relname,relrowsecurity from pg_class
      where oid in ('public.sucursales'::regclass,'public.atencion_recordatorios'::regclass,
        'public.consultas_turismo'::regclass,'public.contactos_colegios'::regclass,
        'public.autorizaciones_lista_contingente'::regclass)
      order by relname`);
    assert.deepEqual(tables,[
      {relname:'atencion_recordatorios',relrowsecurity:true},{relname:'autorizaciones_lista_contingente',relrowsecurity:true},
      {relname:'consultas_turismo',relrowsecurity:true},
      {relname:'contactos_colegios',relrowsecurity:true},{relname:'sucursales',relrowsecurity:true}
    ]);
    // Inventario de solo lectura: una presencia con definición diferente tampoco pasa.
    const tampering=[
      ["alter table sucursales disable trigger trg_sucursales_updated_at",'trigger','sucursales.trg_sucursales_updated_at'],
      ["update pg_catalog.pg_index set indisvalid=false where indexrelid='public.reenvios_ficha_por_ficha'::regclass",'índice','reenvios_ficha_por_ficha'],
      [["alter table liquidaciones_baja drop constraint liquidacion_baja_fecha_salida_completa",
        "alter table liquidaciones_baja add constraint liquidacion_baja_fecha_salida_completa check ((salida_al_preparar is null)=(dias_hasta_salida_al_preparar is null)) not valid"],'restricción','liquidaciones_baja.liquidacion_baja_fecha_salida_completa'],
      [["alter table numeracion_estudiantil drop constraint numeracion_paso_grupal_check",
        "alter table numeracion_estudiantil add constraint numeracion_paso_grupal_check check (paso>0)"],'restricción','numeracion_estudiantil.numeracion_paso_grupal_check'],
      ["alter table reenvios_ficha alter column actor type varchar(100)",'columna','reenvios_ficha.actor'],
      ["create or replace function proteger_identidad_administrativa() returns trigger language plpgsql as $$ begin return new; end $$",'función','proteger_identidad_administrativa()']
    ];
    for(const [sql,tipo,objeto] of tampering) {
      const client=await pool.connect();
      try {
        await client.query('begin');
        for(const statement of Array.isArray(sql)?sql:[sql]) await client.query(statement);
        const {rows}=await client.query(inventorySql);
        assert.equal(rows.find(row=>row.tipo===tipo&&row.objeto===objeto)?.presente,false,`${tipo}: ${objeto}`);
      } finally {await client.query('rollback');client.release();}
      assert.deepEqual(await inventory(pool),upgradedInventory);
    }
    restored=native?pool.restoreCopy():await crearPoolLocal({copia:await pool.copiaLocal()});
    assert.equal(restored.migrate,undefined,'restaurar no migra la copia automáticamente');
    const restoredInventory=await inventory(restored);
    assert.deepEqual(restoredInventory,upgradedInventory);
    assertComplete(await inventory(restored));
    db.__test.setPool(restored);
    assert.deepEqual(await accounts.summary(id),upgradedAccount);
    assert.deepEqual((await restored.query('select * from liquidaciones_baja where id=$1',[oldLiquidation.id])).rows,[migratedLiquidation]);
    assert.deepEqual((await restored.query('select arqueo from caja_sesiones where id=$1',[shift])).rows,[oldShift]);
    assert.deepEqual((await restored.query('select tipo,monto_centavos::text from caja_egresos where id=$1',[expense])).rows,[oldExpense]);
    assert.equal((await restored.query('select * from autorizaciones_lista_contingente where id=$1',[listId])).rows.length,1);
    assert.deepEqual(await inventory(pool),upgradedInventory,'restaurar no altera el original');
  } finally {
    if(!native) await restored?.close();
    await pool.close();
  }
});
