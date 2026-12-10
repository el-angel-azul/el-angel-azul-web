// Los tests de verificación adulteran historial de Caja a propósito para comprobar
// que el replay lo detecta. Desde 0081 la base rechaza esos cambios con triggers:
// acá se desactivan solo para esa sentencia (y se reactivan enseguida) con
// session_replication_role. Producción nunca usa este helper.
async function adulterar(db, sql, params = []) {
  const propio = typeof db.release !== "function";
  const client = propio ? await db.connect() : db;
  try {
    if (propio) await client.query("begin");
    await client.query("set local session_replication_role = replica");
    const result = await client.query(sql, params);
    await client.query("set local session_replication_role = origin");
    if (propio) await client.query("commit");
    return result;
  } catch (error) {
    if (propio) await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    if (propio) client.release();
  }
}

// Un solo turno de Caja por día: un test que abre otro turno pasa los de hoy a ayer.
const pasarTurnosAlDiaAnterior = (db) => adulterar(db, `update caja_sesiones set abierta_en = abierta_en - interval '1 day'
  where (abierta_en at time zone 'America/Argentina/Cordoba')::date = (now() at time zone 'America/Argentina/Cordoba')::date`);

module.exports = { adulterar, pasarTurnosAlDiaAnterior };
