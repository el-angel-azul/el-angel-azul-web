// scripts/private-objects.test.js
// Auditoría 08/12 (SF-6): un fallo de Storage deja en el log el estado HTTP
// (nunca el cuerpo ni la respuesta de Supabase) antes de responder 502.
const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

process.env.SUPABASE_URL = "https://proyecto-ficticio.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "clave-ficticia";
const objects = require("../lib/private-objects");
const ruta = () => `privados/${randomUUID()}/${randomUUID()}.pdf`;

test("un estado HTTP de error se loguea con método, bucket y estado, sin cuerpo", async (t) => {
  const logs = [];
  t.mock.method(console, "error", (...args) => logs.push(JSON.stringify(args)));
  t.mock.method(globalThis, "fetch", async () => ({ ok: false, status: 403, text: async () => "cuerpo secreto responsable@example.invalid" }));
  await assert.rejects(objects.get(ruta()), (e) => e.statusCode === 502);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /GET/);
  assert.match(logs[0], /documentos/);
  assert.match(logs[0], /403/);
  assert.doesNotMatch(logs[0], /secreto|example\.invalid|clave-ficticia/);
});

test("un fallo de red o timeout se loguea con el nombre del error, sin mensaje", async (t) => {
  const logs = [];
  t.mock.method(console, "error", (...args) => logs.push(JSON.stringify(args)));
  t.mock.method(globalThis, "fetch", async () => { throw Object.assign(new Error("fallo responsable@example.invalid"), { name: "TimeoutError" }); });
  await assert.rejects(objects.catalog.put(`fotos/${randomUUID()}/${randomUUID()}.png`, Buffer.from("x"), "image/png"), (e) => e.statusCode === 502);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /POST/);
  assert.match(logs[0], /catalogo/);
  assert.match(logs[0], /TimeoutError/);
  assert.doesNotMatch(logs[0], /example\.invalid/);
});

test("borrar algo que ya no está (404) no loguea", async (t) => {
  const logs = [];
  t.mock.method(console, "error", (...args) => logs.push(args));
  t.mock.method(globalThis, "fetch", async () => ({ ok: false, status: 404 }));
  await objects.remove(ruta());
  assert.equal(logs.length, 0);
});
