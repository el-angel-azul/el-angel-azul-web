const assert = require("node:assert/strict");
const test = require("node:test");
const { EventEmitter } = require("node:events");

Object.assign(process.env, { NODE_ENV: "test", DATABASE_URL: "pglite-ficticio" });
const db = require("../lib/db");
const { __test } = db;

function capturarConsola(run) {
  const original = console.error;
  const llamadas = [];
  console.error = (...args) => { llamadas.push(args); };
  return Promise.resolve().then(run).finally(() => { console.error = original; }).then(() => llamadas);
}

function clienteFalso(responder = async () => ({ rows: [] })) {
  const client = new EventEmitter();
  client.consultas = [];
  client.liberadoCon = undefined;
  client.query = async (sql, params) => { client.consultas.push(sql); return responder(sql, params); };
  client.release = (error) => { client.liberadoCon = error; };
  return client;
}

test("un cliente en uso que pierde la conexión no tira el proceso y cada conexión nueva fija sus tiempos máximos", async () => {
  const pool = new EventEmitter();
  __test.configurePool(pool);
  const client = clienteFalso();
  const logs = await capturarConsola(async () => {
    pool.emit("connect", client);
    await new Promise((resolve) => setImmediate(resolve));
    assert.doesNotThrow(() => client.emit("error", Object.assign(new Error("Connection terminated DNI 12345678"), { code: "57P01" })));
    assert.doesNotThrow(() => pool.emit("error", new Error("idle")));
  });
  const sql = client.consultas.join(";");
  for (const name of ["statement_timeout", "lock_timeout", "idle_in_transaction_session_timeout"]) assert.match(sql, new RegExp(name));
  assert.equal(logs.length, 2);
  assert.doesNotMatch(JSON.stringify(logs), /12345678/);
});

test("si fijar los tiempos falla, se registra y la conexión sigue", async () => {
  const pool = new EventEmitter();
  __test.configurePool(pool);
  const client = clienteFalso(async () => { throw Object.assign(new Error("unsupported"), { code: "08P01" }); });
  const logs = await capturarConsola(async () => {
    pool.emit("connect", client);
    await new Promise((resolve) => setImmediate(resolve));
  });
  assert.equal(logs.length, 1);
  assert.match(JSON.stringify(logs), /08P01/);
});

test("el log de un error de base trae constraint, tabla, rutina y frames, sin mensaje ni detalle", () => {
  const error = Object.assign(new Error("Key (dni)=(12345678) already exists"), {
    name: "DatabaseError", code: "23505", constraint: "pasajeros_dni_key", table: "pasajeros",
    column: "dni", routine: "_bt_check_unique", detail: "teléfono privado 1155554444"
  });
  const summary = __test.safeDatabaseErrorForLog(error);
  assert.equal(summary.code, "23505");
  assert.equal(summary.constraint, "pasajeros_dni_key");
  assert.equal(summary.table, "pasajeros");
  assert.equal(summary.column, "dni");
  assert.equal(summary.routine, "_bt_check_unique");
  assert.ok(Array.isArray(summary.frames) && summary.frames.length > 0 && summary.frames.every((frame) => frame.startsWith("at ")));
  assert.doesNotMatch(JSON.stringify(summary), /12345678|1155554444|already exists/);
});

test("el guardado por lote registra el error que no sabe traducir, sin datos personales", async () => {
  let resultado;
  const logs = await capturarConsola(async () => {
    resultado = await __test.runBatch([{ id: "fila-1" }, { id: "fila-2" }, { id: "fila-3" }], async (row) => {
      if (row.id === "fila-1") throw Object.assign(new Error("deadlock DNI 12345678"), { code: "40P01" });
      if (row.id === "fila-2") throw Object.assign(new Error("duplicado"), { code: "23505" });
    });
  });
  assert.equal(resultado.updated, 1);
  assert.equal(resultado.failed.length, 2);
  assert.equal(logs.length, 1, "el duplicado tiene traducción; el deadlock deja rastro");
  assert.match(JSON.stringify(logs), /40P01/);
  assert.match(JSON.stringify(logs), /fila-1/);
  assert.doesNotMatch(JSON.stringify(logs), /12345678/);
});

test("la actualización de fichas registra el error interno antes de convertirlo", async () => {
  const fichaId = "11111111-2222-4333-8444-555555555555";
  const client = clienteFalso(async (sql) => {
    if (/^select/i.test(String(sql).trim())) throw Object.assign(new Error("timeout DNI 12345678"), { code: "57014" });
    return { rows: [] };
  });
  __test.setPool({ connect: async () => client, query: client.query });
  let resultado;
  try {
    const logs = await capturarConsola(async () => {
      resultado = await db.updateFichasAdmin([{ id: fichaId, estado_revision: "pendiente" }], "admin");
    });
    assert.equal(resultado.failed.length, 1);
    assert.match(JSON.stringify(logs), /57014/);
    assert.doesNotMatch(JSON.stringify(logs), /12345678/);
  } finally {
    __test.setPool(null);
  }
});

test("si el ROLLBACK falla, se conserva el error original y la conexión rota no vuelve al pool", async () => {
  const original = Object.assign(new Error("causa real"), { code: "23514" });
  const client = clienteFalso(async (sql) => {
    if (sql === "ROLLBACK") throw new Error("Connection terminated");
    return { rows: [] };
  });
  await assert.rejects(__test.withTransaction({ connect: async () => client }, async () => { throw original; }), (error) => error === original);
  assert.ok(client.liberadoCon, "release recibe el error para descartar la conexión");
});

test("una consulta que supera statement_timeout falla con un error controlado (PostgreSQL real)", {
  skip: process.env.EAA_TEST_POSTGRES_LOCAL === "1" ? false : "PGlite no aplica statement_timeout; corre en CI con PostgreSQL."
}, async () => {
  const pool = await require("./helpers/postgres-local").crearPostgresLocal();
  const client = await pool.connect();
  try {
    await __test.applySessionTimeouts(client, { statement_timeout: 200 });
    await assert.rejects(client.query("select pg_sleep(2)"), (error) => error.code === "57014");
    assert.equal((await client.query("select 1 as ok")).rows[0].ok, 1, "la conexión sigue usable");
  } finally {
    client.release();
    await pool.close();
  }
});

test("con el pooler en modo transacción no se manda el SET de sesión", async () => {
  assert.equal(__test.usesTransactionPooler("postgresql://u:p@aws-0-sa-east-1.pooler.supabase.com:6543/postgres"), true);
  assert.equal(__test.usesTransactionPooler("postgresql://u:p@aws-0-sa-east-1.pooler.supabase.com:5432/postgres"), false);
  assert.equal(__test.usesTransactionPooler("no es una url"), false);
  const pool = new EventEmitter();
  const client = clienteFalso();
  const logs = await capturarConsola(async () => {
    __test.configurePool(pool, { sessionTimeouts: false });
    pool.emit("connect", client);
    await new Promise((resolve) => setImmediate(resolve));
  });
  assert.equal(client.consultas.length, 0);
  assert.equal(logs.length, 1);
});

test("un mensaje con saltos de línea que imitan frames no llega al log", () => {
  const error = new Error("fallo\n    at dato privado 12345678");
  assert.doesNotMatch(JSON.stringify(__test.safeDatabaseErrorForLog(error)), /12345678/);
});
