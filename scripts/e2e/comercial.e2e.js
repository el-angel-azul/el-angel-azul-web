require('../helpers/sin-secretos');
Object.assign(process.env, {
  NODE_ENV: 'test', DATABASE_URL: 'pglite-en-memoria', EAA_POSTGRES_MIGRATION_ENABLED: 'true',
  EAA_VENTAS_USERS: 'agente3', EAA_AGENTE3_PASSWORD: 'Prueba-local-ventas-42',
  EAA_ADMIN_PASSWORD: 'Prueba-local-comercial-42'
});

const { exerciseCommercial } = require('../helpers/comercial-browser');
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
    await exerciseCommercial({
      pool, origin, browser,
      sellerPassword: process.env.EAA_AGENTE3_PASSWORD,
      adminPassword: process.env.EAA_ADMIN_PASSWORD
    });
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
