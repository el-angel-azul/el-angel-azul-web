'use strict';
// El código vigente lee la columna y la vista de 0087. Una base anterior las recibe de prestado para cargar datos
// y las devuelve antes de migrar, así la migración real corre sobre el esquema viejo.
async function prestar(pool) {
  await pool.query('alter table pagos_manuales add column opcional_pasajero_id uuid');
  await pool.query('create view pagos_viaje as select * from pagos_manuales');
}
async function devolver(pool) {
  await pool.query('drop view pagos_viaje');
  await pool.query('alter table pagos_manuales drop column opcional_pasajero_id');
}
module.exports = {prestar, devolver};
