// Admin: el número de ficha que ve la familia al enviar sirve para encontrar la
// ficha en el buscador y aparece en su detalle. Solo PGlite, datos ficticios.
require("../helpers/sin-secretos");
Object.assign(process.env, { NODE_ENV: "test", DATABASE_URL: "pglite-en-memoria", EAA_POSTGRES_MIGRATION_ENABLED: "true", EAA_ADMIN_PASSWORD: "Prueba-comprobante-ui-local-42" });
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const { crearPoolLocal } = require("../helpers/pglite-pool");
const db = require("../../lib/db");
const { createAppServer } = require("../../server");

const FIRMA = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const ficha = (extra) => ({
  nivel: "Secundaria", destino: "Bariloche", anio: "2027", colegioTexto: "Escuela de prueba comprobante", grado: "5°", division: "B",
  pasajeroNombre: "Lucía", pasajeroApellido: "De Prueba", pasajeroTipoDocumento: "DNI", pasajeroNumeroDocumento: "45111222",
  pasajeroNacimiento: "2009-03-14", pasajeroSexo: "Femenino",
  responsableNombre: "María", responsableApellido: "De Prueba", responsableTipoDocumento: "DNI", responsableNumeroDocumento: "12345678",
  responsableNacimiento: "1980-05-02", responsableParentesco: "Madre", responsableCuilCuit: "20-12345678-6",
  responsableEmail: "maria@example.com", responsableCelular: "3794111222", responsableTelefono: "",
  domicilioCalle: "Calle de prueba", domicilioNumero: "100", domicilioPiso: "", domicilioDepartamento: "", domicilioBarrio: "",
  domicilioLocalidad: "Corrientes", domicilioProvincia: "Corrientes", domicilioCodigoPostal: "3400", aceptaCondiciones: true, firma: FIRMA,
  ...extra
});

const results = [];
async function caso(nombre, run) {
  try { await run(); results.push(["ok", nombre]); } catch (error) { results.push(["FALLA", nombre, error.message]); }
  console.log(results.at(-1).join(" | "));
}

(async () => {
  let pool, server, browser;
  try {
    pool = await crearPoolLocal(); db.__test.setPool(pool);
    server = createAppServer(); await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
    const context = await browser.newContext();
    await context.route("**/*", (route) => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    assert.equal((await context.request.post(`${base}/api/admin/login`, { headers: { Origin: base }, data: { username: "admin", password: process.env.EAA_ADMIN_PASSWORD } })).status(), 200);
    await pool.query("insert into viajes (categoria, nivel, destino, titulo, anio, estado) values ('estudiantil', 'Secundaria', 'Bariloche 2027', 'Bariloche 2027', 2027, 'activo')");

    const enviar = async (datos) => {
      const respuesta = await context.request.post(`${base}/api/public/fichas`, { headers: { Origin: base }, data: ficha(datos) });
      assert.equal(respuesta.status(), 201, await respuesta.text());
      return respuesta.json();
    };
    const primera = await enviar({});
    await enviar({ pasajeroNumeroDocumento: "45111223", pasajeroNombre: "Otra", pasajeroApellido: "Familia" });
    assert.match(primera.referencia, /^[0-9A-F]{8}$/);

    const page = await context.newPage(); page.setDefaultTimeout(8000);
    const errores = []; page.on("pageerror", (e) => errores.push(e.message));
    await page.goto(`${base}/admin/#/admin/fichas`);
    const filas = (nombre) => page.locator("tr", { hasText: nombre });

    // waitForFunction usa eval y la CSP del panel lo bloquea: se consulta con evaluate.
    const sinFila = async (texto) => {
      for (let intentos = 0; await page.evaluate((t) => [...document.querySelectorAll("tr")].some((tr) => tr.textContent.includes(t)), texto); intentos++) {
        assert.ok(intentos < 80, `La fila «${texto}» sigue en la tabla`);
        await page.waitForTimeout(100);
      }
    };
    await caso("Buscar por el número de ficha deja solo esa ficha", async () => {
      await filas("Lucía").first().waitFor();
      await filas("Otra").first().waitFor();
      await page.locator("[data-admin-fichas-search]").fill(primera.referencia.toLowerCase());
      await filas("Lucía").first().waitFor();
      await sinFila("Otra");
    });
    await caso("El detalle de la ficha muestra el número de ficha", async () => {
      await filas("Lucía").locator("[data-ficha-select]").click();
      const dato = page.locator("dl div", { hasText: "Número de ficha" });
      await dato.first().waitFor();
      assert.match(await dato.first().textContent(), new RegExp(primera.referencia));
    });
    await caso("Un pedazo del número no trae fichas de más", async () => {
      // El detalle es un diálogo que tapa la lista: se cierra antes de volver a buscar.
      await page.locator("[data-ficha-cerrar]").click();
      await page.locator("[data-admin-fichas-detail]").waitFor({ state: "hidden" });
      await page.locator("[data-admin-fichas-search]").fill(primera.referencia.slice(0, 4));
      await sinFila("Lucía");
    });
    assert.deepEqual(errores, []);
  } finally {
    await browser?.close();
    if (server?.listening) await new Promise((r) => server.close(r));
    await pool?.close();
  }
  console.log(`${results.filter((r) => r[0] === "ok").length}/${results.length} aprobados; solo PGlite.`);
  if (results.some((r) => r[0] !== "ok")) process.exitCode = 1;
})().catch((error) => { console.error(error); process.exitCode = 1; });
