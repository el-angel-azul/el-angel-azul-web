const test=require('node:test'),assert=require('node:assert/strict');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria'});
const db=require('../lib/db'),fixture=require('./helpers/ficha-ficticia'),{crearPoolLocal}=require('./helpers/pglite-pool');

test('activar correo no recupera fichas sin configurar, errores, envíos confirmados ni pendientes fuera de la ventana idempotente',async()=>{
 const pool=await crearPoolLocal();db.__test.setPool(pool);
 try {
  const school=(await pool.query("insert into colegios(nombre) values('Colegio ficticio de correo') returning id")).rows[0].id;
  await pool.query("insert into viajes(categoria,nivel,destino,titulo,anio,estado) values('estudiantil','Secundaria','Bariloche 2027','Bariloche 2027',2027,'activo')");
  const cases=[['sin_configurar',1,false],['pendiente',1,false],['pendiente',25,false],['error',1,false],['enviado',1,true],['pendiente',22,false],['pendiente',1,true]],ids=[];
  for(let i=0;i<cases.length;i++){
   const saved=await db.insertFichaPublica(fixture({colegioId:school,documento:String(45111660+i)}),{});ids.push(saved.id);
   const [state,hours,sent]=cases[i];
   await pool.query("update fichas_adhesion set email_estado=$2,created_at=now()-($3::int*interval '1 hour'),email_enviado_at=case when $4::boolean then now() else null end where id=$1",[saved.id,state,hours,sent]);
  }
  assert.deepEqual((await db.listFichaEmailsPendientes()).map(row=>row.id),[ids[5],ids[1]]);
  assert.deepEqual((await db.listFichaEmailsPendientes(1)).map(row=>row.id),[ids[5]]);

  await pool.query("update fichas_adhesion set created_at=(select created_at from fichas_adhesion where id=$1) where id=$2", [ids[5], ids[1]]);
  const [first] = await db.listFichaEmailsPendientes(1);
  const [second] = await db.listFichaEmailsPendientes(1, first);
  assert.deepEqual([first.id, second.id], [ids[1], ids[5]].sort());
  assert.equal(first.cursor_fecha, second.cursor_fecha);
  assert.deepEqual(await db.listFichaEmailsPendientes(1, second), []);

  const recoveredId = ids[5];
  await db.setFichaEmailResultado(recoveredId, { estado: "enviado" });
  await db.setFichaEmailResultado(recoveredId, { estado: "error", error: "Respuesta tardía" });
  const [confirmed] = await db.listFichasAdmin(recoveredId);
  assert.equal(confirmed.email_estado, "enviado");
  assert.equal(confirmed.email_error, "");
  assert.deepEqual((await db.listFichaEmailsPendientes()).map(row=>row.id),[ids[1]]);

  await db.setFichaEmailResultado(recoveredId, { estado: "error", error: "Error de reenvío", reenvio: true });
  const [resend] = await db.listFichasAdmin(recoveredId);
  assert.equal(resend.email_estado, "error");
  assert.equal(resend.email_error, "Error de reenvío");
 } finally {await pool.close();}
});

test("la recuperación recorre más de 25 fichas y usa una clave estable por ficha", async (t) => {
  const { recuperarCorreosPendientes } = require("../server").__test;
  const email = require("../lib/email");
  const pdf = require("../lib/ficha-pdf");
  const fichas = Array.from({ length: 27 }, (_, index) => ({ id: String(index + 1) }));
  const resultados = new Map();
  const claves = [];

  t.mock.method(db, "listFichaEmailsPendientes", async (limit, after) => {
    const offset = after ? Number(after.id) : 0;
    return fichas.slice(offset, offset + limit);
  });
  t.mock.method(db, "listFichasAdmin", async (id) => [{ id }]);
  t.mock.method(db, "setFichaEmailResultado", async (id, { estado }) => {
    resultados.set(id, estado);
  });
  t.mock.method(pdf, "generarPdfFicha", async () => Buffer.from("%PDF"));
  t.mock.method(email, "correoConfigurado", () => true);
  t.mock.method(email, "enviarCorreoFicha", async ({ id }, _pdf, { idempotencyKey }) => {
    claves.push(idempotencyKey);
    if (id === "25") throw new Error("Falla simulada");
  });
  t.mock.method(console, "error", () => {});

  await recuperarCorreosPendientes();

  assert.deepEqual(claves, fichas.map(({ id }) => `ficha-${id}`));
  assert.equal(resultados.size, 27);
  assert.equal(resultados.get("25"), "error");
  assert.equal(resultados.get("27"), "enviado");
});

// Auditoría 08/12 (SF-4): el correo que salió no se marca «error» ni se reenvía
// porque falle el registro de «enviado»; cada falla deja un log sin datos personales.
function correoSimulado(t, { registrar }) {
  const email = require("../lib/email");
  const pdf = require("../lib/ficha-pdf");
  const envios = [];
  const estados = [];
  const logs = [];
  t.mock.method(db, "listFichaEmailsPendientes", async (_limit, after) => (after ? [] : [{ id: "ficha-sf4" }]));
  t.mock.method(db, "listFichasAdmin", async (id) => (id === "ficha-sf4" ? [{ id }] : []));
  t.mock.method(db, "setFichaEmailResultado", async (id, { estado }) => {
    estados.push(estado);
    await registrar(estado, estados.length);
  });
  t.mock.method(pdf, "generarPdfFicha", async () => Buffer.from("%PDF"));
  t.mock.method(email, "correoConfigurado", () => true);
  t.mock.method(email, "enviarCorreoFicha", async (_fila, _pdf, { idempotencyKey }) => { envios.push(idempotencyKey); });
  t.mock.method(console, "error", (...args) => logs.push(JSON.stringify(args)));
  return { envios, estados, logs };
}
const errorConDatos = () => Object.assign(new Error("conexión cortada responsable@example.invalid DNI 45111411"), { code: "ECONNRESET" });

test("si el correo salió y falla registrar «enviado», se reintenta el registro sin reenviar", async (t) => {
  const { recuperarCorreosPendientes } = require("../server").__test;
  const sim = correoSimulado(t, { registrar: async (estado, n) => { if (n === 1) throw errorConDatos(); } });
  await recuperarCorreosPendientes();
  assert.deepEqual(sim.envios, ["ficha-ficha-sf4"]);
  assert.deepEqual(sim.estados, ["enviado", "enviado"]);
  assert.equal(sim.logs.length, 1);
  assert.match(sim.logs[0], /ficha-sf4/);
  assert.match(sim.logs[0], /ECONNRESET/);
  assert.doesNotMatch(sim.logs.join(), /example\.invalid|45111411/);
});

test("si nunca se puede registrar «enviado», no se marca error ni se reenvía y queda logueado", async (t) => {
  const { recuperarCorreosPendientes } = require("../server").__test;
  const sim = correoSimulado(t, { registrar: async () => { throw errorConDatos(); } });
  await recuperarCorreosPendientes();
  assert.deepEqual(sim.envios, ["ficha-ficha-sf4"]);
  assert.ok(sim.estados.length > 1 && sim.estados.length <= 3, "reintento acotado");
  assert.ok(sim.estados.every((estado) => estado === "enviado"));
  assert.match(sim.logs.at(-1), /enviado/);
  assert.doesNotMatch(sim.logs.join(), /example\.invalid|45111411/);
});

test("si falla el envío y también el registro del error, ambos quedan logueados", async (t) => {
  const { recuperarCorreosPendientes } = require("../server").__test;
  const email = require("../lib/email");
  const sim = correoSimulado(t, { registrar: async () => { throw errorConDatos(); } });
  email.enviarCorreoFicha.mock.mockImplementation(async () => { throw errorConDatos(); });
  await recuperarCorreosPendientes();
  assert.deepEqual(sim.estados, ["error"]);
  assert.equal(sim.logs.length, 2);
  assert.match(sim.logs[1], /ficha-sf4/);
  assert.doesNotMatch(sim.logs.join(), /example\.invalid|45111411/);
});

test("si la ficha ya no existe, se loguea sin registrar ni enviar", async (t) => {
  const { recuperarCorreosPendientes } = require("../server").__test;
  const sim = correoSimulado(t, { registrar: async () => {} });
  db.listFichasAdmin.mock.mockImplementation(async () => []);
  await recuperarCorreosPendientes();
  assert.deepEqual(sim.envios, []);
  assert.deepEqual(sim.estados, []);
  assert.equal(sim.logs.length, 1);
  assert.match(sim.logs[0], /ficha-sf4/);
});
