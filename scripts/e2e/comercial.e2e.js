require('../helpers/sin-secretos');
Object.assign(process.env, {
  NODE_ENV: 'test', DATABASE_URL: 'pglite-en-memoria', EAA_POSTGRES_MIGRATION_ENABLED: 'true',
  EAA_VENTAS_USERS: 'agente3', EAA_AGENTE3_PASSWORD: 'Prueba-local-ventas-42',
  EAA_ADMIN_PASSWORD: 'Prueba-local-comercial-42'
});

const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const { crearPoolLocal } = require('../helpers/pglite-pool');
const { seedStudentDemo } = require('../helpers/demo-estudiantil');
const db = require('../../lib/db');
const { createAppServer } = require('../../server');

async function run() {
  const pool = await crearPoolLocal();
  db.__test.setPool(pool);
  const server = createAppServer();
  let browser;
  try {
    await seedStudentDemo(pool);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
    const errors = [];

    async function openSession(username, password) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      const login = await context.request.post(origin + '/api/admin/login', {
        headers: { Origin: origin }, data: { username, password }
      });
      assert.equal(login.status(), 200);
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      page.on('pageerror', error => errors.push(error.message));
      return page;
    }

    const seller = await openSession('agente3', process.env.EAA_AGENTE3_PASSWORD);
    await seller.goto(origin + '/admin/#/admin/comercial');
    await seller.getByText('Nueva oportunidad', { exact: true }).click();
    await seller.locator('[data-school-search] input').fill('Colegio ficticio');
    await seller.getByRole('button', { name: 'Buscar en el padrón' }).click();
    const create = seller.locator('[data-create]');
    await create.locator('[name=colegioId]').selectOption({ label: 'Colegio ficticio Villa Carlos Paz' });
    await create.locator('[name=titulo]').fill('Oportunidad ficticia de sexto');
    await create.locator('[name=detalle]').fill('Primer contacto ficticio con el colegio.');
    await create.getByRole('button', { name: 'Crear oportunidad' }).click();
    await seller.getByRole('heading', { name: 'Oportunidad ficticia de sexto' }).waitFor();
    const opportunityUrl = seller.url();
    const day = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const meeting = seller.locator('[data-meeting=""]');
    await meeting.locator('[name=fechaHora]').fill(day + 'T09:00');
    await meeting.locator('[name=lugar]').fill('Reunión en el colegio ficticio');
    await meeting.locator('[name=detalle]').fill('Presentación del viaje al colegio.');
    await meeting.getByRole('button', { name: 'Guardar reunión' }).click();
    await seller.locator('summary').filter({ hasText: 'Reunión en el colegio ficticio' }).click();
    const updateMeeting = seller.locator('[data-meeting]:not([data-meeting=""])');
    await updateMeeting.locator('[name=detalle]').fill('Reunión ficticia realizada.');
    await updateMeeting.getByRole('button', { name: 'Guardar reunión' }).click();
    await seller.locator('summary').filter({ hasText: /colegio ficticio.*Realizada/i }).waitFor();
    console.log('ok | Ventas registra la oportunidad y completa la reunión');

    await seller.getByText('Preparar propuesta', { exact: true }).click();
    const proposal = seller.locator('[data-proposal]');
    await proposal.locator('[name=vigenteHasta]').fill(day);
    await proposal.locator('[name=alcance]').fill('Viaje ficticio a Villa Carlos Paz.');
    await proposal.locator('[name=condiciones]').fill('Condiciones comerciales ficticias.');
    const proposalPath=url=>url.pathname.endsWith('/propuestas');
    const dropConfirmation=async route=>{
      if(route.request().method()!=='POST') return route.continue();
      assert.equal((await route.fetch()).status(),201);
      await route.abort();
    };
    await seller.route(proposalPath,dropConfirmation);
    await proposal.getByRole('button', { name: 'Guardar versión' }).click();
    await proposal.getByRole('alert').getByText(/No recibimos la confirmación/).waitFor();
    assert.equal(await proposal.locator('[name=alcance]').inputValue(),'Viaje ficticio a Villa Carlos Paz.');
    await seller.unroute(proposalPath,dropConfirmation);
    await proposal.getByRole('button', { name: 'Guardar versión' }).click();
    await seller.locator('[data-commercial-print]').getByText(/Pendiente de autorización/).waitFor();
    assert.equal(await seller.getByRole('button', { name: 'Imprimir propuesta' }).count(), 0);
    const proposalUrl = seller.url();
    assert.equal((await pool.query('select count(*)::int as n from propuestas_comerciales')).rows[0].n,1);

    const admin = await openSession('admin', process.env.EAA_ADMIN_PASSWORD);
    await admin.goto(opportunityUrl);
    await admin.locator('[data-proposal-approval] input').check();
    const authorized = admin.waitForResponse(response => response.url().endsWith('/autorizar'));
    await admin.getByRole('button', { name: 'Autorizar propuesta' }).click();
    const approval = await authorized;
    assert.equal(approval.status(), 201, await approval.text());
    await admin.locator('.at-section p').filter({ hasText: /Autorizada/ }).waitFor();
    await seller.reload();
    await seller.getByRole('button', { name: 'Imprimir propuesta' }).waitFor();
    console.log('ok | Administración autoriza la propuesta y Ventas puede imprimirla');

    await seller.getByRole('link', { name: 'Volver a la oportunidad' }).click();
    const activity = seller.locator('[data-activity]');
    await activity.locator('[name=tipo]').selectOption('ganada');
    await activity.locator('[name=contratoId]').selectOption({ label: await activity.locator('[name=contratoId] option').filter({ hasText: '66727' }).textContent() });
    await activity.locator('[name=detalle]').fill('Cierre ficticio con contrato grupal.');
    await activity.getByRole('button', { name: 'Guardar actividad' }).click();
    await seller.getByText(/Vinculada al contrato/).waitFor();
    const proposalId = new URLSearchParams(new URL(proposalUrl).hash.split('?')[1]).get('propuesta');
    const { rows: [stored] } = await pool.query('select estado, propuesta_cierre_id from oportunidades_estudiantiles');
    assert.deepEqual(stored, { estado: 'ganada', propuesta_cierre_id: proposalId });
    await seller.goto(origin + '/admin/#/admin/comercial?vista=reportes');
    await seller.getByRole('link', { name: '66727' }).waitFor();
    assert.deepEqual(errors, []);
    console.log('ok | El cierre conserva el vínculo entre contrato y propuesta y aparece en reportes');

    assert.ok(process.env.E2E_XLSX_PATH, 'Indicá la copia local verificada de la biblioteca existente con E2E_XLSX_PATH');
    const library = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    await seller.context().route(library, route => route.fulfill({ path: process.env.E2E_XLSX_PATH, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' } }));
    await seller.goto(origin + '/admin/#/admin/comercial?vista=reportes&temporada=2027');
    await seller.reload();
    await seller.getByText(/^Datos al \d/).waitFor();
    const download = seller.waitForEvent('download');
    await seller.getByRole('button', { name: 'Exportar a Excel' }).click();
    const file = await download;
    assert.match(file.suggestedFilename(), /^EAA_reporte_comercial_\d{4}-\d{2}-\d{2}\.xlsx$/);
    const xlsx = require(process.env.E2E_XLSX_PATH);
    const book = xlsx.read(require('node:fs').readFileSync(await file.path()), { type: 'buffer' });
    assert.deepEqual(book.SheetNames, ['Filtros', 'Conversión', 'Temporadas', 'Contratos']);
    const sheetFilters = xlsx.utils.sheet_to_json(book.Sheets.Filtros, { header: 1 });
    assert.deepEqual(sheetFilters[0], ['Reporte', 'Reportes comerciales']);
    assert.equal(sheetFilters[1][0], 'Fecha de corte');
    assert.deepEqual(sheetFilters.slice(2), [['Búsqueda', 'Sin búsqueda'], ['Vendedor', 'Todos'], ['Temporada de los contratos', '2027']]);
    assert.deepEqual(xlsx.utils.sheet_to_json(book.Sheets.Contratos).map(row => [row.Contrato, row.Vendedor]), [['66727', 'agente3']]);
    assert.deepEqual(errors, []);
    console.log('ok | El reporte comercial exporta a Excel con fecha de corte y filtros');
  } finally {
    await browser?.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await pool.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
