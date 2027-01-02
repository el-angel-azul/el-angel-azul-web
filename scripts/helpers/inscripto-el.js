'use strict';
// La mora de una cuota depende del día en que se creó la cuenta. Las cuentas que confirma «crear» quedan
// con esa fecha, y no con la de hoy: así las pruebas no cambian según el día del mes en que se corren.
async function inscriptoEl(pool, dia, crear) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) throw new Error('Fecha de inscripción no válida.');
  await pool.query(`alter table cuentas_pasajeros alter column created_at set default '${dia}T12:00:00-03:00'`);
  try { return await crear(); }
  finally { await pool.query('alter table cuentas_pasajeros alter column created_at set default now()'); }
}
module.exports = {inscriptoEl};
