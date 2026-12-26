'use strict';
// El código vigente usa la columna, las tablas y la vista de 0089 (y suspension_desde, de 0093). Una base anterior las recibe de prestado para
// cargar datos y las devuelve antes de migrar, así la migración real corre sobre el esquema viejo.
async function prestar(pool) {
  await pool.query('alter table pagos_manuales add column fecha_transferencia date');
  await pool.query('create table recargos_cobrados(id uuid,pago_id uuid,cuota_id uuid,monto_centavos bigint,actor_username text)');
  await pool.query('create table valor_recargo(suspension_desde date)');
  await pool.query('create view pagos_viaje as select * from pagos_manuales');
}
async function devolver(pool) {
  await pool.query('drop view pagos_viaje');
  await pool.query('drop table recargos_cobrados');
  await pool.query('drop table valor_recargo');
  await pool.query('alter table pagos_manuales drop column fecha_transferencia');
}
module.exports = {prestar, devolver};
