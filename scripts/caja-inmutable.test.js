const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
Object.assign(process.env, { NODE_ENV: "test" });

const crearPool = () => process.env.EAA_TEST_POSTGRES_LOCAL === "1"
  ? require("./helpers/postgres-local").crearPostgresLocal()
  : require("./helpers/pglite-pool").crearPoolLocal();

let pool;
const sesion = randomUUID();
const egreso = randomUUID();
const pago = randomUUID();

test.before(async () => {
  pool = await crearPool();
  await pool.query("insert into caja_sesiones(id,abierta_por,inicial) values($1,'admin','{\"ARS\":\"0\"}')", [sesion]);
  await pool.query(`insert into caja_egresos(id,sesion_id,moneda,monto_centavos,tipo,concepto,referencia,actor)
    values($1,$2,'ARS',500,'gasto','Gasto ficticio de prueba','EGRESO-1','admin')`, [egreso, sesion]);
  await pool.query(`insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,moneda,medio,concepto,referencia,actor_username,
      caja_sesion_id,paquete_turismo,tipo_cobro_turismo)
    values($1,null,'2026-12-01',10000,'ARS','transferencia','Seña ficticia','PAGO-1','admin',$2,'Paquete ficticio','sena')`, [pago, sesion]);
  await pool.query(`insert into conciliaciones_transferencia(pago_id,cuenta,referencia,moneda,monto_centavos,fecha_acreditacion,actor)
    values($1,'Cuenta ficticia','EXTRACTO-1','ARS',10000,'2026-12-01','admin')`, [pago]);
});

test.after(async () => { await pool?.close(); });

const historial = /historial/;

test("un cobro no cambia su importe, medio, fecha ni sesión, y no se borra", async () => {
  for (const cambio of ["monto_centavos=1", "medio='efectivo'", "fecha='2026-12-02'", "caja_sesion_id=null", "referencia='OTRA'"]) {
    await assert.rejects(pool.query(`update pagos_manuales set ${cambio} where id=$1`, [pago]), historial, cambio);
  }
  await assert.rejects(pool.query("delete from pagos_manuales where id=$1", [pago]), historial);
});

test("un cobro se anula una vez con motivo y después su anulación tampoco cambia", async () => {
  await pool.query("update pagos_manuales set estado='anulado',anulado_por='admin',motivo_anulacion='Cobro duplicado ficticio' where id=$1", [pago]);
  assert.equal((await pool.query("select estado from pagos_manuales where id=$1", [pago])).rows[0].estado, "anulado");
  await assert.rejects(pool.query("update pagos_manuales set motivo_anulacion='Otro motivo' where id=$1", [pago]), historial);
  await assert.rejects(pool.query("update pagos_manuales set estado='confirmado',anulado_por=null,motivo_anulacion=null where id=$1", [pago]), historial);
});

test("egresos, conciliaciones y correcciones de caja no se editan ni se borran", async () => {
  await pool.query("insert into correcciones_caja(pago_id,actor,motivo) values($1,'admin','Corrección ficticia')", [pago]);
  await assert.rejects(pool.query("update caja_egresos set monto_centavos=1 where id=$1", [egreso]), historial);
  await assert.rejects(pool.query("delete from caja_egresos where id=$1", [egreso]), historial);
  await assert.rejects(pool.query("update conciliaciones_transferencia set referencia='ALTERADO' where pago_id=$1", [pago]), historial);
  await assert.rejects(pool.query("delete from conciliaciones_transferencia where pago_id=$1", [pago]), historial);
  await assert.rejects(pool.query("update correcciones_caja set motivo='Otro motivo' where pago_id=$1", [pago]), historial);
  await assert.rejects(pool.query("delete from correcciones_caja where pago_id=$1", [pago]), historial);
});

test("una caja se cierra una sola vez y después su arqueo queda congelado", async () => {
  await assert.rejects(pool.query("update caja_sesiones set inicial='{\"ARS\":\"1\"}' where id=$1", [sesion]), historial);
  await pool.query("update caja_sesiones set cerrada_en=now(),cerrada_por='admin',arqueo='{\"diferencia\":{\"ARS\":\"0\"}}' where id=$1", [sesion]);
  await assert.rejects(pool.query("update caja_sesiones set arqueo='{\"diferencia\":{\"ARS\":\"5\"}}' where id=$1", [sesion]), historial);
  await assert.rejects(pool.query("update caja_sesiones set cerrada_en=null,cerrada_por=null,arqueo=null where id=$1", [sesion]), historial);
  await assert.rejects(pool.query("delete from caja_sesiones where id=$1", [sesion]), historial);
});
