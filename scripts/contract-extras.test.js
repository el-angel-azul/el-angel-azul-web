// Opcionales contratados por pasajero: catálogo, registro y listado. El cobro se prueba en contract-extras-account.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
Object.assign(process.env, {
  NODE_ENV: 'test', DATABASE_URL: 'pglite-en-memoria', EAA_POSTGRES_MIGRATION_ENABLED: 'true',
  EAA_ADMIN_PASSWORD: 'Prueba-opcionales-local-42',
  EAA_ATENCION_USERS: 'agente1', EAA_AGENTE1_PASSWORD: 'Prueba-opcionales-atencion-42',
  EAA_AGENTE2_PASSWORD: 'Prueba-opcionales-agencia-42',
  EAA_AGENTE3_PASSWORD: 'Prueba-opcionales-caja-42', EAA_AGENTE4_PASSWORD: 'Prueba-opcionales-adm-42'
});
const db = require('../lib/db');
const {crearPoolLocal} = require('./helpers/pglite-pool');
const {seedStudentDemo} = require('./helpers/demo-estudiantil');
const {createAppServer} = require('../server');

test('los opcionales del contrato se cargan, se contratan y se anulan sin mover dinero', async () => {
  const pool = await crearPoolLocal();
  db.__test.setPool(pool);
  const server = createAppServer();
  try {
    await seedStudentDemo(pool);
    const one = async (sql, args) => (await pool.query(sql, args)).rows[0];
    const contract = await one("select id,viaje_id from contratos where codigo_contrato='66727'");
    const {rows: passengers} = await pool.query(`select p.id from pasajeros p join personas per on per.id=p.persona_id
      where p.contrato_id=$1 order by lower(per.apellido),lower(per.nombre),p.id`, [contract.id]);
    const [first, second] = passengers.map(row => row.id);
    const payments = async () => (await one('select count(*)::int as n from pagos_manuales')).n;
    const paymentsBefore = await payments();

    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const base = '/api/admin/atencion/contratos/' + contract.id + '/opcionales';
    const login = async (username, password) => (await fetch(origin + '/api/admin/login', {
      method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/json'},
      body: JSON.stringify({username, password})
    })).headers.get('set-cookie')?.split(';')[0];
    let cookie = '';
    const call = async (url, body) => {
      const response = await fetch(origin + url, {method: body ? 'POST' : 'GET',
        headers: {Origin: origin, Cookie: cookie, ...(body ? {'Content-Type': 'application/json'} : {})},
        ...(body ? {body: JSON.stringify(body)} : {})});
      return {status: response.status, data: await response.json()};
    };

    assert.equal((await call(base)).status, 401);
    const admin = cookie = await login('admin', process.env.EAA_ADMIN_PASSWORD);

    let list = (await call(base)).data;
    assert.deepEqual(list.catalogo, []);
    assert.deepEqual(list.filas, []);
    assert.deepEqual(list.generales, []);
    assert.equal(list.puedeEditar, true);
    assert.equal(list.pasajeros.length, 3);
    assert.equal(list.contrato.codigo_contrato, '66727');

    // Catálogo: validación, nombre único entre los activos.
    for (const bad of [{nombre: '', precio: '10'}, {nombre: 'x'.repeat(121), precio: '10'},
      {nombre: 'Seguro', precio: '0'}, {nombre: 'Seguro', precio: '-5'}, {nombre: 'Seguro'}]) {
      assert.equal((await call(base, bad)).status, 400, JSON.stringify(bad));
    }
    const boat = await call(base, {nombre: ' Catamarán + bar ', precio: '25000'});
    assert.equal(boat.status, 201, JSON.stringify(boat.data));
    assert.equal(boat.data.opcional.nombre, 'Catamarán + bar');
    const insurance = (await call(base, {nombre: 'Seguro de hotel', precio: '8500.50'})).data.opcional;
    assert.equal((await call(base, {nombre: 'CATAMARÁN + BAR', precio: '1'})).status, 409);

    // Contratar: el reintento no duplica y no hay dos veces el mismo opcional.
    const boatId = boat.data.opcional.id;
    const taken = {id: randomUUID(), opcionalId: boatId, pasajeroId: first};
    assert.equal((await call(base + '/contratar', taken)).status, 201);
    const retry = await call(base + '/contratar', taken);
    assert.equal(retry.status, 200);
    assert.equal(retry.data.creada, false);
    assert.equal((await call(base + '/contratar', {...taken, pasajeroId: second})).status, 409);
    assert.equal((await call(base + '/contratar', {...taken, id: randomUUID()})).status, 409);
    assert.equal((await call(base + '/contratar', {id: randomUUID(), opcionalId: insurance.id, pasajeroId: first})).status, 201);
    assert.equal((await call(base + '/contratar', {id: randomUUID(), opcionalId: boatId, pasajeroId: second})).status, 201);
    assert.equal((await call(base + '/contratar', {id: 'no', opcionalId: boatId, pasajeroId: second})).status, 400);

    list = (await call(base)).data;
    assert.equal(list.filas.length, 3);
    assert.deepEqual(Object.keys(list.filas[0]).sort(),
      ['apellido', 'baja', 'contrato_individual', 'devolucion_a_definir', 'id', 'moneda', 'nombre', 'opcional', 'pagado_centavos',
        'pasajero_id', 'precio_centavos', 'saldo_centavos', 'total_centavos']);
    assert.equal(list.generales[0].total_centavos, '5850050');
    assert.deepEqual(list.totales, [
      {opcional: 'Catamarán + bar', moneda: 'ARS', cantidad: 2, total_centavos: '5000000', pagado_centavos: '0', saldo_centavos: '5000000'},
      {opcional: 'Seguro de hotel', moneda: 'ARS', cantidad: 1, total_centavos: '850050', pagado_centavos: '0', saldo_centavos: '850050'}
    ]);

    // Un opcional y un pasajero de otro contrato no se cruzan.
    const other = await one(`insert into contratos(legacy_id,codigo_contrato,viaje_id,estado)
      values('otro-contrato','70001',$1,'activo') returning id`, [contract.viaje_id]);
    const otherBase = '/api/admin/atencion/contratos/' + other.id + '/opcionales';
    const otherExtra = (await call(otherBase, {nombre: 'Catamarán + bar', precio: '1'})).data.opcional;
    assert.equal((await call(otherBase + '/contratar', {id: randomUUID(), opcionalId: otherExtra.id, pasajeroId: first})).status, 409);
    assert.equal((await call(base + '/contratar', {id: randomUUID(), opcionalId: otherExtra.id, pasajeroId: first})).status, 409);
    assert.equal((await call(otherBase + '/anular', {id: taken.id, motivo: 'Contrato equivocado'})).status, 404);
    assert.equal((await call('/api/admin/atencion/contratos/' + randomUUID() + '/opcionales')).status, 404);
    await assert.rejects(pool.query(`insert into opcionales_pasajero(id,opcional_id,pasajero_id,nombre,precio_centavos,actor_username)
      values($1,$2,$3,'Cruzado',1,'admin')`, [randomUUID(), otherExtra.id, first]), /contrato del pasajero/);

    // Lo contratado conserva nombre y precio aunque cambie el catálogo, y no se edita ni se borra.
    assert.equal((await call(base + '/desactivar', {opcionalId: boatId})).status, 200);
    assert.equal((await call(base + '/contratar', {id: randomUUID(), opcionalId: boatId, pasajeroId: passengers[2].id})).status, 409);
    assert.equal((await call(base, {nombre: 'Catamarán + bar', precio: '30000'})).status, 201);
    list = (await call(base)).data;
    assert.equal(list.catalogo.length, 2);
    assert.equal(list.generales[0].total_centavos, '5850050');
    await assert.rejects(pool.query('update opcionales_pasajero set precio_centavos=1 where id=$1', [taken.id]), /no se modifica/);
    await assert.rejects(pool.query('delete from opcionales_pasajero where id=$1', [taken.id]), /no se modifica/);

    // Anular exige motivo, saca la fila del listado y deja volver a cargar.
    assert.equal((await call(base + '/anular', {id: taken.id, motivo: ' '})).status, 400);
    assert.equal((await call(base + '/anular', {id: taken.id, motivo: 'Se cargó por error'})).status, 200);
    assert.equal((await call(base + '/anular', {id: taken.id, motivo: 'Se cargó por error'})).data.anulada, false);
    assert.equal((await call(base)).data.filas.length, 2);
    assert.equal((await call(base + '/contratar', taken)).status, 409);
    const annulled = await one('select anulado_por,motivo_anulacion from opcionales_pasajero where id=$1', [taken.id]);
    assert.deepEqual(annulled, {anulado_por: 'admin', motivo_anulacion: 'Se cargó por error'});

    // La baja se muestra marcada y no suma.
    // Con cuenta, la baja real exige liquidación: acá solo importa el estado resultante.
    await pool.query('alter table pasajeros disable trigger pasajero_baja_ejecutada');
    await pool.query("update pasajeros set estado='baja' where id=$1", [second]);
    list = (await call(base)).data;
    assert.equal(list.filas.filter(row => row.baja).length, 1);
    assert.equal(list.generales[0].total_centavos, '850050');
    assert.equal(list.pasajeros.length, 2);
    assert.equal((await call(base + '/contratar', {id: randomUUID(), opcionalId: insurance.id, pasajeroId: second})).status, 409);

    // Atención consulta y exporta, pero no escribe. Agencia no entra.
    cookie = await login('agente1', process.env.EAA_AGENTE1_PASSWORD);
    assert.equal((await call(base)).data.puedeEditar, false);
    assert.deepEqual((await call(base)).data.pasajeros, []);
    for (const [suffix, body] of [['', {nombre: 'Otro', precio: '1'}], ['/desactivar', {opcionalId: insurance.id}],
      ['/contratar', {...taken, id: randomUUID()}], ['/anular', {id: taken.id, motivo: 'Sin permiso'}]]) {
      assert.equal((await call(base + suffix, body)).status, 403, suffix);
    }
    const exported = await call(base + '?exportar=1');
    assert.equal(exported.status, 200);
    assert.match(exported.data.corte, /^\d{4}-\d{2}-\d{2}T/);
    cookie = await login('agente2', process.env.EAA_AGENTE2_PASSWORD);
    assert.equal((await call(base)).status, 403);
    cookie = admin;

    // Perfiles de puesto: Total, Caja y Administración cargan precios y contratan; Administración sin sumas de plata.
    const assign = async (username, perfil) => {
      const {cuentas} = (await call('/api/admin/usuarios')).data;
      const row = cuentas.find(account => account.usuario === username);
      const response = await fetch(origin + '/api/admin/usuarios/' + username, {method: 'POST',
        headers: {Origin: origin, Cookie: admin, 'Content-Type': 'application/json'},
        body: JSON.stringify({nombre: row.nombre, activo: true, version: row.version, perfil})});
      assert.equal(response.status, 200, perfil);
      return login(username, process.env['EAA_' + username.toUpperCase() + '_PASSWORD']);
    };
    const total = await assign('agente1', 'total'), cash = await assign('agente2', 'tesoreria'),
      office = await assign('agente3', 'administracion');
    const extraId = (await call(base)).data.catalogo[0].id;
    for (const [name, session] of [['total', total], ['tesoreria', cash]]) {
      cookie = session;
      const data = (await call(base)).data;
      assert.deepEqual([data.puedeEditar, data.puedeEditarCatalogo, data.sinTotales], [true, true, false], name);
      assert.equal(data.generales[0].total_centavos, '850050', name);
      assert.equal((await call(base, {nombre: 'Excursión ' + name, precio: '10'})).status, 201, name);
    }
    cookie = office;
    const restricted = (await call(base)).data;
    assert.deepEqual([restricted.puedeEditar, restricted.puedeEditarCatalogo, restricted.sinTotales], [true, true, true]);
    assert.equal(restricted.generales, undefined);
    assert.ok(restricted.totales.every(row => row.total_centavos === undefined && row.cantidad > 0));
    assert.equal(restricted.pasajeros.length, 2);
    assert.equal((await call(base + '?exportar=1')).status, 200);
    // También carga y quita opcionales con su precio, sin que la respuesta traiga sumas de plata.
    const own = await call(base, {nombre: 'Excursión Administración', precio: '12.50'});
    assert.equal(own.status, 201);
    assert.equal(own.data.opcional.precio_centavos, '1250');
    assert.equal((await call(base + '/desactivar', {opcionalId: own.data.opcional.id})).status, 200);
    const lent = {id: randomUUID(), opcionalId: extraId, pasajeroId: passengers[2].id};
    assert.equal((await call(base + '/contratar', lent)).status, 201);
    assert.equal((await call(base + '/anular', {id: lent.id, motivo: 'Cambió de idea'})).status, 200);
    assert.equal((await one('select anulado_por from opcionales_pasajero where id=$1', [lent.id])).anulado_por, 'agente3');
    cookie = admin;

    const {rows: events} = await pool.query(`select accion,count(*)::int as n from eventos_administrativos
      where accion like '%opcional%' or detalle->>'reporte'='opcionales_contrato' group by accion order by accion`);
    assert.deepEqual(events, [
      {accion: 'alta_opcional', n: 7}, {accion: 'anular_opcional', n: 2}, {accion: 'contratar_opcional', n: 4},
      {accion: 'desactivar_opcional', n: 2}, {accion: 'exportar', n: 2}
    ]);
    assert.equal(await payments(), paymentsBefore);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await pool.close();
  }
});
