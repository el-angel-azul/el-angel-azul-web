// Datos ficticios: crea una ficha y la aprueba por los servicios normales.
const db=require('../../lib/db');
const attention=require('../../lib/attention');
const {seedLocalImportTarget}=require('./local-import-fixture');
async function seedHistoricalIdentifiersTarget(pool) {
  db.__test.setPool(pool);
  const {passengerId:priorId}=await seedLocalImportTarget(pool);
  const {rows:[target]}=await pool.query(`select p.contrato_id,p.plan_pago_id,p.grupo_id,p.viaje_id,g.colegio_id
    from pasajeros p join grupos g on g.id=p.grupo_id where p.id=$1`,[priorId]);
  const {rows:[contract]}=await pool.query(`update contratos set inscripcion_abierta=true
    where id=$1 returning inscripcion_codigo`,[target.contrato_id]);
  const context=await db.contextoInscripcion({codigo:contract.inscripcion_codigo});
  const pending=await db.insertFichaPublica(require('./ficha-ficticia')({colegioId:target.colegio_id,
    planPagoId:target.plan_pago_id,documento:'00990072'}),context);
  const detail=await attention.ficha(pending.id);
  const approval=await attention.review(pending.id,{estado:'aprobada',version:detail.version,familiaConfirmo:true,
    planCondicionesVersion:detail.plan.version,planVersion:detail.plan.planVersion},'admin');
  const {rows:[pax]}=await pool.query('select persona_id from pasajeros where id=$1',[approval.pasajeroId]);
  const source={formato:1,procedencia:{fuente:'Listado ficticio de numeraciones',referencia:'Referencia privada ficticia uno'},
    entradas:[{contratoCodigo:'70027',dni:'00990072',grupoId:target.grupo_id,viajeId:target.viaje_id,
      numeroCliente:'43000',registradoEn:'2025-03-04T13:14:15.123Z',operadorOriginal:'operador_historico_ficticio',
      individual:{numero:'70027-07',correlativo:'7',fichaId:pending.id}}]};
  return {source,passengerId:approval.pasajeroId,personId:pax.persona_id,fichaId:pending.id};
}
module.exports={seedHistoricalIdentifiersTarget};
