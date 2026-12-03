const test = require('node:test'), assert = require('node:assert/strict');
Object.assign(process.env, { NODE_ENV: 'test', DATABASE_URL: 'pglite-en-memoria', EAA_POSTGRES_MIGRATION_ENABLED: 'true', EAA_ADMIN_PASSWORD: 'Prueba-medica-local-42', EAA_AGENTE1_PASSWORD: 'Prueba-medica-agencia-42' });
const db = require('../lib/db'), portalService = require('../lib/passenger-portal'), { crearPoolLocal } = require('./helpers/pglite-pool'), { createAppServer } = require('../server');
const { validarFichaMedica } = require('../assets/js/modules/medical-validation.js');
let pool, server, base, admin, agency, portal, pax, other;

const ficha = (extra = {}) => ({
  grupoSanguineo: '0+',
  cobertura: { tipo: 'obra_social', nombre: 'Obra social ficticia', afiliado: '123456789' },
  contactos: [{ nombre: 'Contacto Ficticio', parentesco: 'Madre', telefono: '3794123456' }],
  medico: { nombre: '', telefono: '' },
  alergias: { tiene: true, detalle: 'Alergia ficticia al maní' },
  medicacion: { tiene: false, detalle: '' },
  dieta: { tiene: false, detalle: '' },
  cirugias: { tiene: false, detalle: '' },
  limitaciones: { tiene: false, detalle: '' },
  condiciones: ['asma'],
  vacunaAntitetanica: 'si',
  autorizaciones: { atencionUrgencia: true, medicacionComun: false },
  ...extra
});
const body = (datos, revision = 0, consentimiento = true) => ({ revision, consentimiento, datos });
async function request(path, payload, cookie = admin, origin = base, method = payload ? 'PUT' : 'GET') {
  return fetch(base + path, { method, headers: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(payload ? { 'Content-Type': 'application/json' } : {}) }, ...(payload ? { body: JSON.stringify(payload) } : {}) });
}
const route = (id = pax, scope = 'admin') => `/api/${scope}/pasajeros/${id}/ficha-medica`;

test.before(async () => {
  pool = process.env.EAA_TEST_POSTGRES_LOCAL === '1'
    ? await require('./helpers/postgres-local').crearPostgresLocal()
    : await crearPoolLocal();
  db.__test.setPool(pool); server = createAppServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + server.address().port;
  for (const user of ['admin', 'agente1']) {
    const response = await request('/api/admin/login', { username: user, password: process.env[user === 'admin' ? 'EAA_ADMIN_PASSWORD' : 'EAA_AGENTE1_PASSWORD'] }, null, base, 'POST');
    const cookie = response.headers.get('set-cookie').split(';')[0];
    if (user === 'admin') admin = cookie; else agency = cookie;
  }
  const school = (await pool.query("insert into colegios(nombre) values('Colegio ficticio médico') returning id")).rows[0].id;
  const trip = (await pool.query("insert into viajes(categoria,nivel,destino,titulo) values('estudiantil','Secundaria','Destino ficticio','Viaje ficticio') returning id")).rows[0].id;
  const group = (await pool.query("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5°','A') returning id", [trip, school])).rows[0].id;
  const contract = (await pool.query("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,'MEDICA-FICTICIA','activo') returning id", [trip, group])).rows[0].id;
  for (let i = 0; i < 2; i++) {
    const person = (await pool.query('insert into personas(nombre,numero_documento) values($1,$2) returning id', ['Prueba ' + i, '4666611' + i])).rows[0].id;
    const id = (await pool.query('insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id) values($1,$2,$3,$4) returning id', [person, trip, group, contract])).rows[0].id;
    if (i === 0) {
      pax = id;
      const invitation = await portalService.invite(id, { tipo: 'pasajero', destinatarioId: person, canalVerificado: true }, 'admin');
      portal = portalService.COOKIE + '=' + await portalService.consume(invitation.enlace.split('acceso=')[1]);
    } else other = id;
  }
});
test.after(async () => { if (server?.listening) await new Promise((r) => server.close(r)); await pool?.close(); });

test('las reglas exigen una respuesta explícita y no aceptan datos fuera de la lista', () => {
  assert.equal(validarFichaMedica(ficha()).ok, true);
  const vacia = validarFichaMedica({});
  assert.equal(vacia.ok, false);
  for (const campo of ['grupoSanguineo', 'cobertura', 'contactos.0.nombre', 'alergias', 'medicacion', 'vacunaAntitetanica', 'autorizaciones.atencionUrgencia']) assert.ok(vacia.errores[campo], campo);
  assert.ok(validarFichaMedica(ficha({ alergias: { tiene: true, detalle: '' } })).errores['alergias.detalle']);
  assert.equal(validarFichaMedica(ficha({ alergias: { tiene: false, detalle: 'texto sobrante' } })).datos.alergias.detalle, '');
  assert.ok(validarFichaMedica(ficha({ condiciones: ['inventada'] })).errores.condiciones);
  assert.ok(validarFichaMedica(ficha({ condiciones: ['otra'] })).errores.condicionesOtra);
  assert.ok(validarFichaMedica(ficha({ contactos: [{ nombre: 'X', parentesco: 'Madre', telefono: '12' }] })).errores['contactos.0.telefono']);
  assert.ok(validarFichaMedica(ficha({ autorizaciones: { atencionUrgencia: false } })).errores['autorizaciones.atencionUrgencia']);
  assert.equal(validarFichaMedica(ficha({ cobertura: { tipo: 'sin_cobertura', nombre: 'x', afiliado: 'y' } })).datos.cobertura.nombre, '');
});

test('exige sesión y mismo origen; sin ficha devuelve vacío y no guarda sin consentimiento', async () => {
  assert.equal((await request(route(), null, null)).status, 401);
  assert.equal((await request(route(pax, 'portal'), null, admin)).status, 401);
  assert.equal((await request(route(), body(ficha()), agency, 'https://ajeno.invalid')).status, 403);
  const vacia = await request(route(), null, agency);
  assert.equal(vacia.status, 200);
  assert.equal(vacia.headers.get('cache-control'), 'no-store');
  assert.deepEqual((await vacia.json()).ficha, { revision: 0, datos: null, actualizadoEn: null, actualizadoPor: null });
  assert.equal((await request(route(), body(ficha(), 0, false), agency)).status, 400);
  assert.equal((await request(route(), null, agency, base, 'DELETE')).status, 405);
  const mala = await request(route(), body(ficha({ grupoSanguineo: '' })), agency);
  assert.equal(mala.status, 400);
  assert.ok((await mala.json()).errores.grupoSanguineo);
  assert.equal((await pool.query('select count(*)::int n from fichas_medicas')).rows[0].n, 0);
});

test('la agencia guarda: marca la ficha como cargada y audita sin copiar el contenido médico', async () => {
  const response = await request(route(), body(ficha()), agency);
  assert.equal(response.status, 200);
  const saved = (await response.json()).ficha;
  assert.equal(saved.revision, 1);
  assert.equal(saved.datos.alergias.detalle, 'Alergia ficticia al maní');
  assert.deepEqual(saved.actualizadoPor, { tipo: 'agencia', nombre: 'agente1' });
  assert.equal((await pool.query('select ficha_medica_estado e from pasajeros where id=$1', [pax])).rows[0].e, 'cargada');
  const events = (await pool.query("select accion,actor_username,detalle from eventos_administrativos where entidad='ficha_medica' order by id")).rows;
  assert.equal(events.length, 1);
  assert.equal(events[0].accion, 'guardar');
  assert.equal(JSON.stringify(events), JSON.stringify(events).replace('maní', ''), 'el contenido médico no debe estar en la auditoría');
  assert.ok(events[0].detalle.campos.includes('alergias'));
  await request(route(), null, admin);
  assert.equal((await pool.query("select count(*)::int n from eventos_administrativos where entidad='ficha_medica' and accion='consultar'")).rows[0].n, 1);
});

test('dos guardados con la misma versión no se pisan: uno gana y el otro recibe conflicto', async () => {
  const responses = await Promise.all([request(route(), body(ficha({ vacunaAntitetanica: 'no' }), 1), agency), request(route(), body(ficha({ vacunaAntitetanica: 'no_sabe' }), 1), admin)]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await pool.query('select revision from fichas_medicas where pasajero_id=$1', [pax])).rows[0].revision, 2);
});

test('la familia ve y edita solo la ficha de su pasajero y queda registrada como familia', async () => {
  const mine = await request(route(pax, 'portal'), null, portal);
  assert.equal(mine.status, 200);
  assert.equal((await mine.json()).ficha.revision, 2);
  assert.equal((await request(route(other, 'portal'), null, portal)).status, 404);
  assert.equal((await request(route(other, 'portal'), body(ficha()), portal)).status, 404);
  const edited = await request(route(pax, 'portal'), body(ficha({ medicacion: { tiene: true, detalle: 'Medicación ficticia, 1 vez por día' } }), 2), portal);
  assert.equal(edited.status, 200);
  assert.equal((await edited.json()).ficha.actualizadoPor.tipo, 'familia');
  assert.equal((await request(route(pax, 'portal'), null, null)).status, 401);
  assert.equal((await request(route(other, 'admin'), null, portal)).status, 401);
});

test('editar datos del pasajero conserva la ficha digital y respeta la observación vigente', async () => {
  await pool.query("update grupos set legacy_id='grupo-medico-prueba' where id=(select grupo_id from pasajeros where id=$1)", [pax]);
  const stored = async () => (await pool.query('select revision, datos from fichas_medicas where pasajero_id=$1',[pax])).rows[0];
  const snapshot = await stored();
  const row = (await db.listPasajerosAdmin()).find(item => item.pasajero_uuid === pax);
  const save = async ficha_medica_estado => {
    const result = await db.savePasajerosAdmin([
      {...row, nombre:'Nombre ficticio editado', ficha_medica_estado}
    ]);
    assert.equal(result.updated,1,JSON.stringify(result.failed));
    return (await db.listPasajerosAdmin()).find(item => item.pasajero_uuid === pax);
  };
  const edited = await save('Pendiente');
  assert.equal(edited.nombre,'Nombre ficticio editado');
  assert.equal(edited.ficha_medica_estado,'Cargada');
  assert.equal((await save('Observada')).ficha_medica_estado,'Observada');
  assert.equal((await save('Pendiente')).ficha_medica_estado,'Observada');
  assert.deepEqual(await stored(),snapshot);

  const [medicalUpdate] = await Promise.all([
    request(route(),body(ficha(),snapshot.revision),admin),
    save('Pendiente')
  ]);
  assert.equal(medicalUpdate.status,200);
  const latest = (await db.listPasajerosAdmin()).find(item => item.pasajero_uuid === pax);
  assert.equal(latest.ficha_medica_estado,'Cargada');
  assert.equal((await stored()).revision,snapshot.revision+1);
});

test('la tabla no es legible desde el cliente y las hojas del panel no incluyen datos de salud', async () => {
  assert.equal((await pool.query("select relrowsecurity from pg_class where oid='fichas_medicas'::regclass")).rows[0].relrowsecurity, true);
  const sheet = await (await request('/api/google-sheets?sheet=PASAJEROS', null, admin)).text();
  assert.equal(sheet.includes('maní'), false);
  assert.equal(sheet.includes('Medicación ficticia'), false);
});

test('el PDF imprimible exige permiso, existe solo con ficha guardada y registra quién lo imprimió', async () => {
  const { PDFDocument } = require('pdf-lib');
  assert.equal((await request(route(other) + '.pdf', null, null)).status, 401);
  assert.equal((await request(route(other) + '.pdf', null, agency)).status, 404, 'sin ficha cargada no hay PDF');
  const response = await request(route() + '.pdf', null, agency);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/pdf');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(response.headers.get('content-disposition'), /^inline; filename="ficha-medica-.+\.pdf"$/);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
  const pdf = await PDFDocument.load(bytes);
  assert.ok(pdf.getPageCount() >= 2, 'la descarga incluye frente y dorso, con anexo si algún campo no entra');
  for (const page of pdf.getPages()) {
    assert.ok(Math.abs(page.getWidth() - 216 * 72 / 25.4) < 0.01);
    assert.ok(Math.abs(page.getHeight() - 330 * 72 / 25.4) < 0.01);
  }
  assert.equal((await request(route() + '.pdf', body(ficha()), agency)).status, 405);
  const mine = await request(route(pax, 'portal') + '.pdf', null, portal);
  assert.equal(mine.status, 200);
  assert.equal((await request(route(other, 'portal') + '.pdf', null, portal)).status, 404);
  assert.equal((await request(route(pax, 'portal') + '.pdf', null, null)).status, 401);
  assert.equal((await pool.query("select count(*)::int n from eventos_administrativos where entidad='ficha_medica' and accion='imprimir'")).rows[0].n, 2);
});

test('el PDF aguanta textos largos y letras fuera de Latin-1 sin cortar la ficha', async () => {
  const { PDFDocument } = require('pdf-lib');
  const { generarPdfFichaMedica } = require('../lib/medical-pdf');
  const largo = 'Texto largo de prueba con Mićić y palabras seguidas. '.repeat(9).trim().slice(0, 500);
  const datos = validarFichaMedica(ficha({
    alergias: { tiene: true, detalle: largo }, medicacion: { tiene: true, detalle: largo }, dieta: { tiene: true, detalle: largo },
    cirugias: { tiene: true, detalle: largo }, limitaciones: { tiene: true, detalle: largo },
    condiciones: ['asma', 'diabetes', 'otra'], condicionesOtra: largo.slice(0, 200), necesidadesEspeciales: largo, observaciones: largo.repeat(2).slice(0, 1000),
    contactos: [{ nombre: 'Contacto Mićić', parentesco: 'Madre', telefono: '3794123456' }, { nombre: 'Segundo contacto', parentesco: 'Padre', telefono: '3794000000' }],
    medico: { nombre: 'Doctora Ficticia', telefono: '3794555555' }
  }));
  assert.equal(datos.ok, true);
  const bytes = await generarPdfFichaMedica({
    pasajero: { nombre: 'José María', apellido: 'Núñez Mićić', tipo_documento: 'DNI', numero_documento: '45111222', nacimiento: '2009-03-14', colegio: 'Colegio ficticio', curso: '5°', division: 'B', viaje: 'Bariloche 2027', codigo_contrato: 'C-1' },
    ficha: { revision: 3, datos: datos.datos, actualizadoEn: '2026-12-02T15:00:00Z', actualizadoPor: { tipo: 'familia', nombre: 'Familia' } }
  });
  const documento = await PDFDocument.load(bytes);
  assert.ok(documento.getPageCount() > 2, 'el detalle largo se conserva en un anexo después de las dos caras');
  require('node:fs').writeFileSync(process.env.EAA_PDF_MUESTRA || '/dev/null', bytes);
});
