// El código actual lee las vistas de la 0091. Las pruebas que siembran sobre un esquema anterior
// las crean antes de sembrar y las quitan antes de migrar, para que las cree la migración.
exports.crear=async pool=>{
  await pool.query('create view bajas_vigentes as select * from bajas_ejecutadas');
  await pool.query('create view devoluciones_revertidas as select pasajero_id,0::bigint as monto_centavos from bajas_ejecutadas where false');
};
exports.quitar=async pool=>{
  await pool.query('drop view bajas_vigentes');
  await pool.query('drop view devoluciones_revertidas');
};
