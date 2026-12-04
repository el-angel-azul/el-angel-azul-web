// Ficha médica: la agencia la carga en el panel y la familia la ve y la corrige en Mi viaje.
// Solo servidor propio y datos ficticios.
require('../helpers/sin-secretos');
Object.assign(process.env, { NODE_ENV: 'test', DATABASE_URL: 'pglite-en-memoria', EAA_POSTGRES_MIGRATION_ENABLED: 'true', EAA_ADMIN_PASSWORD: 'Prueba-medica-local-42', EAA_AGENTE1_PASSWORD: 'Prueba-medica-agencia-42' });
const assert = require('node:assert/strict');
const { PDFDocument } = require('pdf-lib');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const { crearPoolLocal } = require('../helpers/pglite-pool');
const db = require('../../lib/db');
const portalService = require('../../lib/passenger-portal');
const { createAppServer } = require('../../server');
let pool, server, browser, base;
const results = [];
async function caso(name, fn) { try { await fn(); results.push(['ok', name]); } catch (error) { results.push(['FALLA', name, error.message]); } console.log(results.at(-1).join(' | ')); }

async function seed() {
  const school = (await pool.query("insert into colegios(nombre) values('Colegio ficticio médico') returning id")).rows[0].id;
  const trip = (await pool.query("insert into viajes(categoria,nivel,destino,titulo,anio,estado) values('estudiantil','Secundaria','Bariloche 2027','Bariloche 2027',2027,'activo') returning id")).rows[0].id;
  const group = (await pool.query("insert into grupos(legacy_id,viaje_id,colegio_id,curso,division) values('medica-grupo-ui',$1,$2,'5°','A') returning id", [trip, school])).rows[0].id;
  const {rows:[{id:contract,inscripcion_codigo:code}]} = await pool.query("insert into contratos(legacy_id,viaje_id,grupo_id,codigo_contrato,estado) values('medica-contrato-ui',$1,$2,'MEDICA-UI-001','activo') returning id,inscripcion_codigo", [trip, group]);
  const person = (await pool.query("insert into personas(nombre,apellido,numero_documento) values('Lucía','González de Prueba','45111222') returning id")).rows[0].id;
  const pax = (await pool.query("insert into pasajeros(legacy_id,persona_id,viaje_id,grupo_id,contrato_id) values('medica-pasajero-ui',$1,$2,$3,$4) returning id", [person, trip, group, contract])).rows[0].id;
  const adhesion = await db.insertFichaPublica(require('../helpers/ficha-ficticia')({colegioId:school,documento:'45111222'}),await db.contextoInscripcion({codigo:code}));
  const {rows:[other]} = await pool.query(`insert into personas(nombre,apellido,numero_documento)
    values('Contacto','De prueba','45111223') returning id`);
  await pool.query('insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id) values($1,$2,$3,$4)',
    [other.id,trip,group,contract]);
  const wrongPassenger = await db.updateFichasAdmin([{id:adhesion.id,estado_revision:'aprobada',pasajero_dni:'45111223'}],'admin');
  assert.equal(wrongPassenger.updated,0);
  assert.equal((await db.listFichasAdmin(adhesion.id))[0].estado_revision,'pendiente');
  await pool.query(`insert into grupos(legacy_id,viaje_id,colegio_id,curso,division)
    values('medica-grupo-ajeno-ui',$1,$2,'5°','B')`,[trip,school]);
  const wrongGroup = await db.updateFichasAdmin([{id:adhesion.id,estado_revision:'aprobada',
    pasajero_dni:'45111222',grupo_asignado_id:'medica-grupo-ajeno-ui'}],'admin');
  assert.equal(wrongGroup.updated,0);
  assert.match(wrongGroup.failed[0].error,/grupo o contrato/);
  const {rows:[otherSchool]} = await pool.query(`insert into colegios(nombre)
    values('Otro colegio ficticio médico') returning id`);
  const wrongSchool = await db.updateFichasAdmin([{id:adhesion.id,estado_revision:'aprobada',
    pasajero_dni:'45111222',colegio_id:otherSchool.id}],'admin');
  assert.equal(wrongSchool.updated,0);
  assert.match(wrongSchool.failed[0].error,/colegio de la ficha/);
  const mapped = await db.updateFichasAdmin([{id:adhesion.id,estado_revision:'aprobada',pasajero_dni:'45111222'}],'admin');
  assert.equal(mapped.updated,1,JSON.stringify(mapped.failed));
  const reopen = await db.updateFichasAdmin([{id:adhesion.id,estado_revision:'pendiente'}],'admin');
  assert.equal(reopen.updated,0);
  assert.match(reopen.failed[0].error,/La ficha ya está aprobada/);
  const {rows:[approved]} = await pool.query(`select f.estado_revision,i.pasajero_id from fichas_adhesion f
    join inscripciones i on i.id=f.inscripcion_id where f.id=$1`,[adhesion.id]);
  assert.deepEqual(approved,{estado_revision:'aprobada',pasajero_id:pax});
  const guardian = (await pool.query("insert into responsables(nombre,apellido,email,telefono) values('María','Prueba','familia@example.com','3794123456') returning id")).rows[0].id;
  await pool.query("insert into pasajero_responsables values($1,$2,'Madre',true)", [pax, guardian]);
  const person2 = (await pool.query("insert into personas(nombre,apellido,numero_documento) values('Mateo','Acosta de Prueba','46222333') returning id")).rows[0].id;
  const pax2 = (await pool.query("insert into pasajeros(legacy_id,persona_id,viaje_id,grupo_id,contrato_id) values('medica-pasajero-dos',$1,$2,$3,$4) returning id", [person2, trip, group, contract])).rows[0].id;
  await pool.query("insert into pasajero_responsables values($1,$2,'Madre',true)", [pax2, guardian]);
  return { pax, pax2, guardian, adhesionId:adhesion.id, school, code, contract };
}

// Completa lo mínimo válido. `form` es el formulario de la ficha médica.
async function completar(form, { alergia = 'Alergia ficticia al maní' } = {}) {
  await form.locator('[name="grupoSanguineo"]').selectOption('0+');
  await form.locator('[name="cobertura.tipo"]').selectOption('obra_social');
  await form.locator('[name="cobertura.nombre"]').fill('Obra social ficticia');
  await form.locator('[name="cobertura.afiliado"]').fill('12345');
  await form.locator('[name="vacunaAntitetanica"][value="si"]').check();
  for (const clave of ['alergias', 'medicacion', 'dieta', 'cirugias', 'limitaciones']) await form.locator(`[name="${clave}.tiene"][value="${clave === 'alergias' ? 'si' : 'no'}"]`).check();
  await form.locator('[name="alergias.detalle"]').fill(alergia);
  await form.locator('[name="contactos.0.nombre"]').fill('Contacto Ficticio');
  await form.locator('[name="contactos.0.parentesco"]').selectOption('Madre');
  await form.locator('[name="contactos.0.telefono"]').fill('3794123456');
  await form.locator('[name="autorizaciones.atencionUrgencia"]').check();
  await form.locator('[name="consentimiento"]').check();
}

(async () => {
  pool = process.env.EAA_TEST_POSTGRES_LOCAL === '1'
    ? await require('../helpers/postgres-local').crearPostgresLocal()
    : await crearPoolLocal();
  db.__test.setPool(pool); server = createAppServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
  const adminContext = await browser.newContext(), familyContext = await browser.newContext();
  for (const context of [adminContext, familyContext]) await context.route('**/*', (route) => (new URL(route.request().url()).origin === base || (process.env.E2E_FONTS === 'online' && ['fonts.googleapis.com', 'fonts.gstatic.com'].includes(new URL(route.request().url()).hostname))) ? route.continue() : route.abort());
  assert.equal((await adminContext.request.post(base + '/api/admin/login', { headers: { Origin: base }, data: { username: 'admin', password: process.env.EAA_ADMIN_PASSWORD } })).status(), 200);
  const { pax, pax2, guardian, adhesionId, school, code, contract } = await seed();
  const page = await adminContext.newPage(), client = await familyContext.newPage();
  const errors = []; for (const p of [page, client]) p.on('pageerror', (error) => errors.push(error.message));
  let link;

  await caso('Agencia: la pestaña no consulta datos de salud hasta abrirla, y guardar vacío marca los campos', async () => {
    let consultas = 0; page.on('request', (r) => { if (r.url().includes('/ficha-medica')) consultas += 1; });
    await page.goto(base + '/admin/#/admin/pasajeros');
    await page.locator('[data-admin-pasajeros-open-profile="45111222"]').click();
    await page.locator('[data-admin-pasajeros-profile]').waitFor();
    assert.equal(consultas, 0);
    await page.locator('[data-pax-tab="medica"]').click();
    const form = page.locator('.medical-form'); await form.waitFor();
    assert.equal(consultas, 1);
    await form.locator('.medical-save').click();
    assert.ok(await page.locator('.medical-error:not([hidden])').count() >= 8);
    assert.equal(await page.evaluate(() => document.activeElement.name), 'grupoSanguineo');
  });

  await caso('Agencia: carga la ficha, queda «Cargada» y se conserva al volver a abrirla', async () => {
    const form = page.locator('.medical-form'); await completar(form);
    await form.locator('[name=condiciones][value=asma]').check();
    await form.locator('.medical-save').click();
    await page.getByText('Ficha médica guardada.').waitFor();
    assert.match(await page.locator('[data-pax-medica-chip]').innerText(), /Cargada/);
    assert.equal((await pool.query("select ficha_medica_estado e from pasajeros where legacy_id='medica-pasajero-ui'")).rows[0].e, 'cargada');
    await page.reload(); await page.locator('[data-admin-pasajeros-open-profile="45111222"]').click(); await page.locator('[data-pax-tab="medica"]').click();
    assert.equal(await page.locator('[name="alergias.detalle"]').inputValue(), 'Alergia ficticia al maní');
    assert.equal(await page.locator('[name=condiciones][value=asma]').isChecked(), true);
    const enlace = page.locator('.medical-pdf a'); await enlace.waitFor();
    const pdf = await page.request.get(base + await enlace.getAttribute('href'));
    assert.equal(pdf.status(), 200); assert.equal(pdf.headers()['content-type'], 'application/pdf');
    const bytes = await pdf.body();
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    const document = await PDFDocument.load(bytes);
    assert.ok(document.getPageCount() >= 2);
    for (const {width,height} of document.getPages().map(page=>page.getSize())) {
      assert.ok(Math.abs(width - 216 * 72 / 25.4) < 0.01);
      assert.ok(Math.abs(height - 330 * 72 / 25.4) < 0.01);
    }
    if (process.env.E2E_MEDICAL_PDF) require('node:fs').writeFileSync(process.env.E2E_MEDICAL_PDF,bytes,{flag:'wx'});
  });

  await caso('Agencia: el guardado demorado no cambia el estado de otro pasajero', async () => {
    const key = await page.locator('[data-medical-record]').getAttribute('data-medical-passenger');
    const endpoint = base + '/api/admin/pasajeros/' + encodeURIComponent(key) + '/ficha-medica';
    let release, confirm;
    const hold = new Promise(resolve => { release = resolve; });
    const written = new Promise(resolve => { confirm = resolve; });
    const delay = async route => {
      if (route.request().method() !== 'PUT') return route.continue();
      const response = await route.fetch();
      confirm(response.ok());
      await hold;
      await route.fulfill({ response });
    };
    await page.route(endpoint,delay);
    try {
      await page.evaluate(() => window.addEventListener('eaa-medical-saved', () => {
        document.documentElement.dataset.testMedicalSaved = 'true';
      }, { once:true }));
      const form = page.locator('.medical-form');
      await form.locator('[name="consentimiento"]').check();
      const request = page.waitForRequest(req => req.url() === endpoint && req.method() === 'PUT');
      await form.locator('.medical-save').click();
      await request;
      assert.equal(await written,true);
      await page.locator('[data-admin-pasajeros-close-profile]').click();
      await page.locator('[data-admin-pasajeros-open-profile="46222333"]').click();
      const chip = page.locator('[data-pax-medica-chip]');
      assert.equal(await chip.innerText(),'Ficha médica: Pendiente');
      release();
      await page.locator('html[data-test-medical-saved="true"]').waitFor({state:'attached'});
      assert.equal(await chip.innerText(),'Ficha médica: Pendiente');
      await page.locator('[data-admin-pasajeros-close-profile]').click();
      await page.locator('[data-admin-pasajeros-open-profile="45111222"]').click();
      assert.equal(await chip.innerText(),'Ficha médica: Cargada');
    } finally {
      release();
      await page.unroute(endpoint,delay);
    }
  });

  await caso('Familia: ve la ficha en Mi viaje con los datos de la agencia y la corrige', async () => {
    await page.getByRole('link',{name:'Acceso a Mi viaje',exact:true}).click();
    const widget = page.locator('[data-at-portal-access]');
    await widget.locator('[name="destinatario"]').selectOption('0'); await widget.locator('[name="verificado"]').check(); await widget.locator('[type="submit"]').click();
    await widget.locator('[data-portal-link]').waitFor(); link = await widget.locator('[data-portal-link]').inputValue();
    await client.goto(link);
    await client.locator('[data-portal-passenger]').waitFor();
    await client.locator('[data-portal-passenger]').selectOption(pax);
    const form = client.locator('[data-portal-medical] .medical-form'); await form.waitFor();
    assert.equal(await form.locator('[name="alergias.detalle"]').inputValue(), 'Alergia ficticia al maní');
    assert.match(await client.locator('[data-portal-medical] .medical-summary').innerText(), /agencia/);
    await form.locator('[name="alergias.detalle"]').fill('Alergia ficticia al maní y a la penicilina');
    await form.locator('[name="consentimiento"]').check();
    await form.locator('.medical-save').click();
    await client.getByText('Ficha médica guardada.').waitFor();
    assert.match(await client.locator('[data-portal-medical] .medical-summary').innerText(), /la familia/);
  });

  await caso('Familia: sin consentimiento no se guarda; la sesión cerrada vacía la ficha de la pantalla', async () => {
    const form = client.locator('[data-portal-medical] .medical-form');
    await form.locator('.medical-save').click();
    assert.match(await client.locator('[data-error-for="consentimiento"]').innerText(), /consentimiento/);
    await client.locator('[data-portal-logout]').click();
    await client.getByRole('heading', { name: /Acceso a Mi viaje/ }).waitFor();
    assert.equal(await client.locator('.medical-form').count(), 0);
    assert.equal((await familyContext.request.get(base + '/api/portal/pasajeros/' + (await pool.query("select id from pasajeros where legacy_id='medica-pasajero-ui'")).rows[0].id + '/ficha-medica')).status(), 401);
  });

  await caso('Celular: la ficha entra en 390 y 320 px sin scroll lateral', async () => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(base+'/admin/#/admin/pasajeros'); await page.reload(); await page.locator('[data-admin-pasajeros-open-profile="45111222"]').click(); await page.locator('[data-pax-tab="medica"]').click();
      await page.locator('.medical-form').waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth && document.querySelector('[data-admin-pasajeros-profile]').scrollWidth <= document.querySelector('[data-admin-pasajeros-profile]').clientWidth), true, 'desborde a ' + width + ' px');
    }
  });

  await caso('Aviso: la agencia tiene el mensaje listo y la familia ve el aviso hasta completar la ficha', async () => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(base + '/admin/#/admin/pasajeros'); await page.reload();
    await page.locator('[data-admin-pasajeros-open-profile="46222333"]').click();
    await page.locator('[data-pax-tab="medica"]').click();
    const aviso = page.locator('[data-medical-notify]'); await aviso.waitFor();
    assert.match(await aviso.locator('textarea').inputValue(), /Falta completar la ficha médica de/);
    assert.equal(await aviso.locator('[data-medical-copy]').count(), 1);
    assert.equal(await page.evaluate(() => window.ElAngelAzulMedicalRecord.telefonoWhatsapp('(379) 15-412-3456')), '5493794123456');
    assert.equal(await page.evaluate(() => window.ElAngelAzulMedicalRecord.telefonoWhatsapp('+54 9 379 412-3456')), '5493794123456');
    assert.equal(await page.evaluate(() => window.ElAngelAzulMedicalRecord.telefonoWhatsapp('123')), '');
    await pool.query("update pasajeros set ficha_medica_estado='pendiente' where id=$1",[pax]);
    const invitation = await portalService.invite(pax2, { tipo: 'responsable', destinatarioId: guardian, canalVerificado: true }, 'admin');
    const context = await browser.newContext(); const familia = await context.newPage();
    await context.route('**/*', (route) => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    await familia.goto(base + '/#/mi-viaje?acceso=' + invitation.enlace.split('acceso=')[1]);
    const selector = familia.locator('[data-portal-passenger]');
    await selector.selectOption(pax2);
    const banner = familia.locator('[data-medical-notice]'); await banner.waitFor();
    assert.match(await banner.innerText(), /Falta completar la ficha médica/);
    await banner.locator('[data-medical-go]').click();
    const form = familia.locator('[data-portal-medical] .medical-form'); await form.waitFor();
    await completar(form);
    const pendingSave = base + '/api/portal/pasajeros/' + pax2 + '/ficha-medica';
    let finish, announce;
    const hold = new Promise(resolve => { finish = resolve; });
    const saved = new Promise(resolve => { announce = resolve; });
    await familia.route(pendingSave, async route => {
      if (route.request().method() !== 'PUT') return route.continue();
      const response = await route.fetch();
      announce();
      await hold;
      await route.fulfill({ response });
    });
    await form.locator('.medical-save').click();
    await saved;
    await selector.selectOption(pax);
    await familia.getByRole('heading',{name:'Lucía González de Prueba'}).waitFor();
    const fact = familia.locator('[data-medical-fact]');
    assert.equal(await fact.innerText(),'Pendiente');
    const received = familia.waitForResponse(response => response.url() === pendingSave && response.request().method() === 'PUT');
    finish();
    const response = await received;
    assert.ok(response.ok());
    await response.finished();
    assert.equal(await fact.innerText(),'Pendiente');
    await selector.selectOption(pax2);
    await familia.getByRole('heading',{name:'Mateo Acosta de Prueba'}).waitFor();
    assert.equal(await familia.locator('[data-medical-notice]').count(), 0);
    assert.match(await familia.locator('[data-medical-fact]').innerText(), /Cargada/);
    await context.close();
    await pool.query("update pasajeros set ficha_medica_estado='cargada' where id=$1",[pax]);
  });

  await caso('Atención abre la misma ficha médica con el perfil administrador', async () => {
    await page.goto(base+'/admin/#/admin/atencion?'+new URLSearchParams({vista:'pasajeros',id:pax}));
    await page.getByRole('link',{name:'Ficha médica',exact:true}).click();
    const record=page.locator('[data-at-medical-record]');
    await record.locator('.medical-form').waitFor();
    assert.ok(await record.locator('[name="alergias.detalle"]').inputValue());
    assert.equal(await record.getByRole('link',{name:'Abrir PDF para imprimir'}).getAttribute('href'),
      '/api/admin/pasajeros/'+pax+'/ficha-medica.pdf');
    await pool.query(`update inscripciones set estado='cancelada' where id=(
      select inscripcion_id from fichas_adhesion where id=$1)`,[adhesionId]);
    await pool.query("update fichas_adhesion set estado_revision='rechazada' where id=$1",[adhesionId]);
    const newer=await db.insertFichaPublica({...require('../helpers/ficha-ficticia')({
      colegioId:school,documento:'45111222'
    }),domicilioCalle:'Domicilio posterior ficticio'},await db.contextoInscripcion({codigo:code}));
    const mapped=await db.updateFichasAdmin([{id:newer.id,estado_revision:'aprobada',pasajero_dni:'45111222'}],'admin');
    assert.equal(mapped.updated,1,JSON.stringify(mapped.failed));
    await pool.query("update fichas_adhesion set estado_revision='aprobada' where id=$1",[adhesionId]);
    await pool.query(`insert into contratos_individuales(pasajero_id,ficha_id,contrato_id,correlativo,numero,creado_por)
      values($1,$2,$3,1,'MEDICA-UI-001-01','admin')`,[pax,adhesionId,contract]);
    const medicalPdf=require('../../lib/medical-pdf');
    const original=medicalPdf.generarPdfFichaMedica;
    let printedAddress;
    medicalPdf.generarPdfFichaMedica=async input=>{
      printedAddress=input.pasajero.domicilio;
      return original(input);
    };
    try{
      const response=await page.request.get(base+'/api/admin/pasajeros/'+pax+'/ficha-medica.pdf');
      assert.equal(response.status(),200);
      assert.equal((await response.body()).subarray(0,5).toString(),'%PDF-');
      assert.equal(printedAddress,'San Martín 123 3450');
    }finally{
      medicalPdf.generarPdfFichaMedica=original;
    }
  });
  assert.deepEqual(errors, []);
  console.log(`${results.filter((r) => r[0] === 'ok').length}/${results.length} aprobados; ${process.env.EAA_TEST_POSTGRES_LOCAL === '1' ? 'PostgreSQL temporal' : 'PGlite'}.`);
  if (results.some((r) => r[0] !== 'ok')) process.exitCode = 1;
})().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => { await browser?.close(); if (server?.listening) await new Promise((r) => server.close(r)); await pool?.close(); });
