const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");

process.env.NODE_ENV = "test";
process.env.EAA_ADMIN_PASSWORD = "robustez-admin-password";
process.env.EAA_AGENTE1_PASSWORD = "robustez-agente-password";
process.env.EAA_AGENTE2_PASSWORD = "robustez-agente2-password";

const { createAppServer } = require("../server");

let server;
let port;
let origin;

test.before(async () => {
  server = createAppServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = server.address().port;
  origin = `http://127.0.0.1:${port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

function request({ method = "GET", path = "/", headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const req = http.request({
      hostname: "127.0.0.1", port, method, path,
      headers: { ...(payload ? { "content-type": "application/json", "content-length": Buffer.byteLength(payload) } : {}), ...headers }
    }, (res) => {
      let raw = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { raw += chunk; });
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, raw }));
    });
    req.once("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

const login = (username, password, ip, cookie) => request({
  method: "POST",
  path: "/api/admin/login",
  headers: { origin, "x-forwarded-for": ip, ...(cookie ? { cookie } : {}) },
  body: { username, password }
});

const deviceCookie = (response, username) => (response.headers["set-cookie"] || [])
  .map((value) => value.split(";")[0])
  .find((value) => value.startsWith(`eaa_disp_${username}=`));

test("un Host o una ruta que no forman una URL válida dan 400 y el proceso sigue vivo", async () => {
  const host = await request({ path: "/", headers: { host: "x:99999999" } });
  assert.equal(host.status, 400);
  const ruta = await request({ path: "//[" });
  assert.equal(ruta.status, 400);
  const sigue = await request({ path: "/api/admin/me" });
  assert.equal(sigue.status, 200);
});

test("los 404 de archivos estáticos llevan las cabeceras de seguridad", async () => {
  for (const path of ["/no-existe.txt", "/assets/no-existe.css"]) {
    const response = await request({ path });
    assert.equal(response.status, 404, path);
    assert.equal(response.headers["x-content-type-options"], "nosniff", path);
    assert.match(String(response.headers["content-security-policy"]), /default-src 'self'/, path);
  }
});

test("un ataque de claves malas no bloquea a quien entra desde un dispositivo ya conocido", async () => {
  const ipOficina = "203.0.113.10";
  const primero = await login("admin", process.env.EAA_ADMIN_PASSWORD, ipOficina);
  assert.equal(primero.status, 200);
  const dispositivo = deviceCookie(primero, "admin");
  assert.ok(dispositivo, "el login correcto entrega la cookie de dispositivo");
  assert.match(primero.headers["set-cookie"].find((value) => value.startsWith("eaa_disp_admin=")),
    /HttpOnly;.*SameSite=Strict; Path=\/api\/admin\/login/);

  // 20 claves malas desde una IP, otras rotando IP e incluso desde la IP de la oficina (CDN compartido).
  for (let i = 0; i < 20; i++) await login("admin", "mala", "198.51.100.1");
  for (let i = 0; i < 6; i++) await login("admin", "mala", ipOficina);
  for (let i = 0; i < 25; i++) await login("admin", "mala", `198.51.100.${50 + i}`);

  const sinDispositivo = await login("admin", process.env.EAA_ADMIN_PASSWORD, "192.0.2.99");
  assert.equal(sinDispositivo.status, 429, "sin dispositivo conocido el tope por usuario sigue frenando la fuerza bruta");

  assert.equal((await login("admin", process.env.EAA_ADMIN_PASSWORD, "192.0.2.99", dispositivo)).status, 200,
    "desde otra IP, con su dispositivo, entra");
  assert.equal((await login("admin", process.env.EAA_ADMIN_PASSWORD, ipOficina, dispositivo)).status, 200,
    "aunque la IP de la oficina esté bloqueada, su dispositivo entra");
  assert.equal((await login("admin", process.env.EAA_ADMIN_PASSWORD, "192.0.2.98")).status, 429,
    "entrar con el dispositivo no le devuelve los intentos al atacante");
});

test("una cookie de dispositivo falsa o de otra cuenta no saltea los topes, y el dispositivo tiene su propio tope", async () => {
  const ajena = deviceCookie(await login("agente2", process.env.EAA_AGENTE2_PASSWORD, "203.0.113.30"), "agente2");
  const propio = deviceCookie(await login("agente1", process.env.EAA_AGENTE1_PASSWORD, "203.0.113.20"), "agente1");
  assert.ok(ajena && propio);

  for (let i = 0; i < 21; i++) await login("agente1", "mala", `198.51.101.${i}`);
  assert.equal((await login("agente1", process.env.EAA_AGENTE1_PASSWORD, "192.0.2.50",
    "eaa_disp_agente1=9999999999999.AAAA")).status, 429, "firma inventada");
  assert.equal((await login("agente1", process.env.EAA_AGENTE1_PASSWORD, "192.0.2.51",
    ajena.replace("eaa_disp_agente2", "eaa_disp_agente1"))).status, 429, "firma de otra cuenta");

  // Quien robó la cookie no tiene intentos infinitos: 5 claves malas agotan el dispositivo.
  for (let i = 0; i < 5; i++) assert.equal((await login("agente1", "mala", `192.0.2.${80 + i}`, propio)).status, 401);
  assert.equal((await login("agente1", process.env.EAA_AGENTE1_PASSWORD, "192.0.2.90", propio)).status, 429);
});
