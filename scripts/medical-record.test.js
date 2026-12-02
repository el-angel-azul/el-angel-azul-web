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
  pool = await crearPoolLocal(); db.__test.setPool(pool); server = createAppServer();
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

test('la tabla no es legible desde el cliente y las hojas del panel no incluyen datos de salud', async () => {
  assert.equal((await pool.query("select relrowsecurity from pg_class where oid='fichas_medicas'::regclass")).rows[0].relrowsecurity, true);
  const sheet = await (await request('/api/google-sheets?sheet=PASAJEROS', null, admin)).text();
  assert.equal(sheet.includes('maní'), false);
  assert.equal(sheet.includes('Medicación ficticia'), false);
});
