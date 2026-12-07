// Admin: la revisión de fichas marca documento repetido entre pasajero y tutor
// (bloquea aprobar) y edad fuera de curso (solo avisa). Solo PGlite, datos ficticios.
require("../helpers/sin-secretos");
Object.assign(process.env, { NODE_ENV: "test", DATABASE_URL: "pglite-en-memoria", EAA_POSTGRES_MIGRATION_ENABLED: "true", EAA_ADMIN_PASSWORD: "Prueba-coherencia-ui-local-42" });
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const { crearPoolLocal } = require("../helpers/pglite-pool");
const db = require("../../lib/db");
const { createAppServer } = require("../../server");

const FIRMA = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const ficha = (extra) => ({
  nivel: "Secundaria", destino: "Bariloche", anio: "2027", colegioTexto: "Escuela de prueba coherencia", grado: "5°", division: "B",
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
    const enviar = (datos) => context.request.post(`${base}/api/public/fichas`, { headers: { Origin: base }, data: ficha(datos) });
    const ok = await enviar({ pasajeroNacimiento: "2018-03-14", pasajeroNumeroDocumento: "45111222" });
    assert.equal(ok.status(), 201, await ok.text());
    const mismo = await enviar({ pasajeroNumeroDocumento: "45111223", pasajeroNombre: "Mismo", pasajeroApellido: "Documento" });
    assert.equal(mismo.status(), 201, await mismo.text());
    // Una ficha vieja (anterior a la validación) con el documento del tutor igual al del pasajero.
    await pool.query("update fichas_adhesion set responsable_numero_documento = pasajero_numero_documento where pasajero_numero_documento = '45111223'");
    // El servidor rechaza hoy el mismo documento.
    const nueva = await enviar({ pasajeroNumeroDocumento: "12345678", pasajeroNombre: "Nuevo", pasajeroApellido: "Rechazado" });
    assert.equal(nueva.status(), 400);

    const page = await context.newPage(); page.setDefaultTimeout(8000);
    const errores = []; page.on("pageerror", (e) => errores.push(e.message));
    await page.goto(`${base}/admin/#/admin/fichas`);
    const validacion = async (nombre) => {
      // El detalle de la ficha es un diálogo que tapa la tabla: se cierra antes de abrir otra.
      const cerrar = page.locator("[data-ficha-cerrar]");
      if (await cerrar.isVisible()) { await cerrar.click(); await cerrar.waitFor({ state: "hidden" }); }
      await page.locator("tr", { hasText: nombre }).locator("[data-ficha-select]").click();
      return page.locator('[aria-label="Resultado de validación"]');
    };

    await caso("Edad fuera de curso: la revisión avisa y no impide aprobar por sí sola", async () => {
      const panel = await validacion("Lucía");
      const item = panel.locator('[data-ficha-check="edad-curso"]');
      await item.waitFor();
      assert.match(await item.textContent(), /8 años y cursa 5° de secundaria[\s\S]*no impide aprobar/);
      assert.match(await panel.locator('[data-ficha-check="documento-tutor"]').textContent(), /Tutor con documento propio: Sí/);
    });
    await caso("Mismo documento que el tutor: la revisión lo marca y no se puede aprobar", async () => {
      const panel = await validacion("Mismo");
      const item = panel.locator('[data-ficha-check="documento-tutor"]');
      await item.waitFor();
      assert.match(await item.textContent(), /Tutor con documento propio: No[\s\S]*mismo documento/);
      const checklist = page.locator('[aria-label="Validaciones para aprobar"]');
      assert.match(await checklist.textContent(), /Tutor con documento propio/);
      assert.equal(await checklist.locator("li.is-ok", { hasText: "Tutor con documento propio" }).count(), 0);
      assert.equal(await page.locator('[data-ficha-aprobar]:not([disabled])').count(), 0);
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
