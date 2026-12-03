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
const {generate}=require('../lib/payment-receipt');

test('una copia ficticia restaura chequera, comprobantes y arqueo cerrado',async()=>{
  const origen=await crearPoolLocal();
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
    const copia=await origen.copiaLocal();

    restaurado=await crearPoolLocal({copia});
    db.__test.setPool(restaurado);
    assert.deepEqual(await accounts.summary(pasajeroId,'2027-07-10'),cuenta);
    const estado=await cash.status();
    assert.equal(estado.actual,null);
    assert.deepEqual(estado.historial[0].arqueo,cierre.arqueo);
    assert.deepEqual(estado.historial[0].arqueo.diferencia,{ARS:'-100'});
    const movimiento=await ledger.receipt(pago.id);
    assert.equal(movimiento.caja_sesion_id,turno.id);
    assert.equal(Buffer.from(await generate(movimiento)).subarray(0,5).toString(),'%PDF-');
    const identidad=await portal.session(sesion);
    assert.equal(identidad.responsable_id,tutor.id);
    await portal.owns(identidad,pasajeroId);
    await assert.rejects(portal.owns(identidad,ajeno.id),{statusCode:404});
    await assert.rejects(portal.consume(acceso),{statusCode:401});
    const {rows:auditoria}=await restaurado.query(`select accion,actor_username from eventos_administrativos
      where entidad='caja' and entidad_id=$1 order by accion`,[turno.id]);
    assert.deepEqual(auditoria,[
      {accion:'abrir',actor_username:'admin'},
      {accion:'cerrar',actor_username:'admin'}
    ]);

  } finally {
    await restaurado?.close();
    await origen.close();
  }
});
