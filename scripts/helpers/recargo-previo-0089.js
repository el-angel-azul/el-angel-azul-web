'use strict';
const previo0087 = require('./cobro-previo-0087');
// El código vigente usa la columna y las tablas de 0089 (y suspension_desde, de 0093), las vistas de bajas de 0091 y lo de 0087. Una base anterior las recibe de prestado para
// cargar datos y las devuelve antes de migrar, así la migración real corre sobre el esquema viejo.
async function prestar(pool) {
  await previo0087.prestar(pool);
  await pool.query('alter table pagos_manuales add column fecha_transferencia date');
  await pool.query('create table recargos_cobrados(id uuid,pago_id uuid,cuota_id uuid,monto_centavos bigint,actor_username text)');
  await pool.query('create table valor_recargo(suspension_desde date)');
  await pool.query('create view bajas_vigentes as select * from bajas_ejecutadas');
  await pool.query('create view devoluciones_revertidas as select pasajero_id,0::bigint as monto_centavos from bajas_ejecutadas where false');
}
async function devolver(pool) {
  await pool.query('drop view bajas_vigentes');
  await pool.query('drop view devoluciones_revertidas');
  await pool.query('drop table recargos_cobrados');
  await pool.query('drop table valor_recargo');
  await pool.query('alter table pagos_manuales drop column fecha_transferencia');
  await previo0087.devolver(pool);
}
module.exports = {prestar, devolver};
