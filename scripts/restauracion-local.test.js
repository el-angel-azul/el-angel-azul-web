Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true'});
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {seedStudentDemo}=require('./helpers/demo-estudiantil');
const db=require('../lib/db');
const accounts=require('../lib/student-accounts');
const portal=require('../lib/passenger-portal');
const ledger=require('../lib/payments-ledger');
const cash=require('../lib/cash-register');
const medical=require('../lib/medical-record');
const attention=require('../lib/attention');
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
      moneda:'ARS',monto:'25',fechaAcreditacion:'2027-07-10'
    };
    await cash.reconcile(datosBancarios,'admin');
    const conciliaciones=await cash.transfers(new URLSearchParams({q:datosBancarios.referencia}));
    assert.equal(conciliaciones.transferencias.length,1);
    assert.equal(conciliaciones.resumen[0].centavos,'2500');
    const cierre=await cash.close({sesionId:turno.id,contado:{ARS:'149'}},'admin');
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
    restaurado=native?origen.restoreCopy():await crearPoolLocal({copia:await origen.copiaLocal()});
    db.__test.setPool(restaurado);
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
    assert.deepEqual(estado.historial[0].arqueo.diferencia,{ARS:'-100'});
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
