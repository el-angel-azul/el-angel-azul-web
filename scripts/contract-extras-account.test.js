// Cobro de opcionales: saldo propio, financiación a mano, Caja, permisos y separación total de la cuenta del viaje.
const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
Object.assign(process.env, {
  NODE_ENV: 'test', DATABASE_URL: 'pglite-en-memoria', EAA_POSTGRES_MIGRATION_ENABLED: 'true',
  EAA_ADMIN_PASSWORD: 'Prueba-cobro-opcionales-42',
  EAA_ATENCION_USERS: 'agente1', EAA_AGENTE1_PASSWORD: 'Prueba-cobro-opcionales-atencion-42',
  EAA_AGENTE2_PASSWORD: 'Prueba-cobro-opcionales-total-42', EAA_AGENTE3_PASSWORD: 'Prueba-cobro-opcionales-caja-42',
  EAA_AGENTE4_PASSWORD: 'Prueba-cobro-opcionales-adm-42', EAA_AGENTE5_PASSWORD: 'Prueba-cobro-opcionales-cajero-42'
});
const db = require('../lib/db');
const accounts = require('../lib/student-accounts');
const cash = require('../lib/cash-register');
const {todayInCordoba} = require('../lib/student-delinquency');
const {crearPoolLocal} = require('./helpers/pglite-pool');
const {seedStudentDemo} = require('./helpers/demo-estudiantil');
const {createAppServer} = require('../server');

let pool, server, origin, contract, passengers, sessions, shift;
const today = todayInCordoba();
const day = offset => new Date(Date.parse(today) + offset * 864e5).toISOString().slice(0, 10);
const one = async (sql, args) => (await pool.query(sql, args)).rows[0];

const call = async (who, url, body) => {
  const response = await fetch(origin + url, {method: body ? 'POST' : 'GET',
    headers: {Origin: origin, Cookie: sessions[who], ...(body ? {'Content-Type': 'application/json'} : {})},
    ...(body ? {body: JSON.stringify(body)} : {})});
  return {status: response.status, data: await response.json()};
};
const ok = async (...args) => {
  const {status, data} = await call(...args);
  assert.ok(status < 300, status + ' ' + JSON.stringify(data));
  return data;
};
const accountUrl = passengerId => '/api/admin/atencion/pasajeros/' + passengerId + '/opcionales';
const read = async (passengerId, id, who = 'admin') =>
  (await ok(who, accountUrl(passengerId))).opcionales.find(row => row.id === id);

// Carga un opcional en el catálogo y se lo anota al pasajero.
async function take(passengerId, precio) {
  const base = '/api/admin/atencion/contratos/' + contract + '/opcionales';
  const {opcional} = await ok('admin', base, {nombre: 'Opcional ' + randomUUID().slice(0, 8), precio});
  const id = randomUUID();
  await ok('admin', base + '/contratar', {id, opcionalId: opcional.id, pasajeroId: passengerId});
  return id;
}
const payment = (opcionalId, monto, more = {}) =>
  ({id: randomUUID(), opcionalId, fecha: today, monto, moneda: 'ARS', medio: 'efectivo', ...more});
const inDollars = {moneda: 'USD', cotizacion: '1500', cotizacionConfirmada: true};
const plan = (opcionalId, recargo, cuotas, revision = 0) => ({id: randomUUID(), opcionalId, recargo, revision,
  cuotas: cuotas.map(([vencimiento, monto]) => ({vencimiento, monto}))});

test.before(async () => {
  pool = await crearPoolLocal();
  db.__test.setPool(pool);
  await seedStudentDemo(pool, {withDelinquency: true});
  contract = (await one("select id from contratos where codigo_contrato='66727'")).id;
  passengers = (await pool.query(`select p.id from pasajeros p join personas per on per.id=p.persona_id
    where p.contrato_id=$1 order by per.numero_documento`, [contract])).rows.map(row => row.id);
  server = createAppServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
  const login = async (username, password) => (await fetch(origin + '/api/admin/login', {
    method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/json'}, body: JSON.stringify({username, password})
  })).headers.get('set-cookie')?.split(';')[0];
  sessions = {admin: await login('admin', process.env.EAA_ADMIN_PASSWORD)};
  for (const [name, user, perfil] of [['atencion', 'agente1', 'atencion'], ['total', 'agente2', 'total'],
    ['tesoreria', 'agente3', 'tesoreria'], ['administracion', 'agente4', 'administracion'], ['caja', 'agente5', 'caja']]) {
    const row = (await ok('admin', '/api/admin/usuarios')).cuentas.find(account => account.usuario === user);
    await ok('admin', '/api/admin/usuarios/' + user, {nombre: row.nombre, activo: true, version: row.version, perfil});
    sessions[name] = await login(user, process.env['EAA_' + user.toUpperCase() + '_PASSWORD']);
  }
});
test.after(async () => {
  await new Promise(resolve => server.close(resolve));
  await pool.close();
});

test('sin turno abierto no se cobra; con turno, el cobro entra a la Caja y tiene comprobante', async () => {
  const [passenger] = passengers;
  const id = await take(passenger, '25000');
  const blocked = await call('tesoreria', accountUrl(passenger) + '/cobrar', payment(id, '25000'));
  assert.equal(blocked.status, 409);
  assert.match(blocked.data.error, /Abrí Caja/);

  shift = randomUUID();
  await ok('tesoreria', '/api/admin/caja/abrir', {id: shift, inicial: {ARS: '0', USD: '0'}});
  const body = payment(id, '10000');
  const paid = await call('tesoreria', accountUrl(passenger) + '/cobrar', body);
  assert.equal(paid.status, 201, JSON.stringify(paid.data));
  assert.equal(paid.data.pago.caja_sesion_id, shift);
  assert.match(paid.data.pago.concepto, /^Opcional: Opcional /);
  const retry = await call('tesoreria', accountUrl(passenger) + '/cobrar', body);
  assert.equal(retry.status, 200);
  assert.equal(retry.data.creado, false);
  assert.equal((await call('tesoreria', accountUrl(passenger) + '/cobrar', {...body, monto: '9000'})).status, 409);

  let row = await read(passenger, id);
  assert.deepEqual([row.total_centavos, row.pagado_centavos, row.saldo_centavos], ['2500000', '1000000', '1500000']);
  assert.equal((await call('tesoreria', accountUrl(passenger) + '/cobrar', payment(id, '15000.01'))).status, 409);
  await ok('tesoreria', accountUrl(passenger) + '/cobrar', payment(id, '15000', {medio: 'transferencia'}));
  row = await read(passenger, id);
  assert.equal(row.saldo_centavos, '0');
  assert.equal((await call('tesoreria', accountUrl(passenger) + '/cobrar', payment(id, '1'))).status, 409);
  // El reintento del último cobro no choca con el saldo ya cubierto.
  assert.equal((await call('tesoreria', accountUrl(passenger) + '/cobrar', body)).status, 200);

  const {actual} = await cash.status();
  assert.equal(actual.esperado.ARS, '1000000');
  const pdf = await fetch(origin + '/api/admin/pagos/' + body.id + '/comprobante.pdf', {headers: {Cookie: sessions.tesoreria}});
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
});

test('cobrar o anular un opcional no toca la cuenta del viaje, y cobrar el viaje no toca el opcional', async () => {
  for (const passenger of passengers) {
    const trip = async () => {
      const {cuenta, ...summary} = await accounts.summary(passenger);
      const list = (await accounts.list()).find(row => row.pasajero_id === passenger);
      const detail = await cash.studentDetail(passenger);
      const group = await ok('admin', '/api/admin/atencion/contratos/' + contract + '/cuenta');
      const portfolio = (await accounts.portfolio(new URLSearchParams({q: '66727'}))).filas;
      const pending = (await ok('admin', '/api/admin/atencion/pasajeros?pendiente=imputacion')).rows.map(row => row.id);
      const reincorporation = (await ok('admin', '/api/admin/atencion/pasajeros/' + passenger + '/reincorporaciones')).contexto;
      return {summary, total: cuenta.total_centavos, list, creditos: detail.creditos, saldo: detail.saldo_centavos,
        group: [group.pagado, group.pendiente, group.sin_imputar], portfolio, pending, reincorporation};
    };
    const id = await take(passenger, '25000');
    const before = await trip();
    const body = payment(id, '25000');
    await ok('tesoreria', accountUrl(passenger) + '/cobrar', body);
    assert.deepEqual(await trip(), before);

    // El cobro del opcional no se puede usar para pagar una cuota del viaje.
    const cuota = before.summary.cuotas.find(row => row.pendiente_centavos !== '0');
    assert.ok((await call('admin', '/api/admin/finanzas/imputaciones',
      {id: randomUUID(), pagoId: body.id, cuotaId: cuota.id, monto: '1'})).status >= 400);
    await assert.rejects(pool.query(`insert into imputaciones_pagos(id,pago_id,cuota_id,monto_centavos,actor_username)
      values($1,$2,$3,1,'admin')`, [randomUUID(), body.id, cuota.id]), /opcional/);
    const listed = (await cash.studentDetail(passenger)).pagos.find(row => row.id === body.id);
    assert.equal(listed.disponible_centavos, '0');

    await ok('tesoreria', '/api/admin/pagos/' + body.id + '/anular', {motivo: 'Prueba de anulación', version: listed._version});
    assert.equal((await read(passenger, id)).saldo_centavos, '2500000');
    assert.deepEqual(await trip(), before);

    // Al revés: el cobro del viaje baja el viaje y deja igual el opcional.
    const extra = await read(passenger, id);
    await ok('tesoreria', '/api/admin/caja/pasajeros/' + passenger + '/cobrar',
      {id: randomUUID(), cajaSesionId: shift, fecha: today, monto: '1000', medio: 'efectivo', concepto: 'Pago de viaje'});
    assert.deepEqual(await read(passenger, id), extra);
    assert.equal(BigInt((await accounts.summary(passenger)).pagado_centavos) - BigInt(before.summary.pagado_centavos), 100000n);
  }
});

test('reincorporar al viaje no arrastra ni consume el cobro de un opcional', async () => {
  const passenger = passengers[1];
  const id = await take(passenger, '4000');
  const body = payment(id, '3000');
  await ok('tesoreria', accountUrl(passenger) + '/cobrar', body);
  const extra = await read(passenger, id), paid = (await accounts.summary(passenger)).pagado_centavos;
  const url = '/api/admin/atencion/pasajeros/' + passenger + '/reincorporaciones';
  const simulation = await ok('admin', url + '/simulacion?monto=2000000&cuotas=2');
  assert.equal(simulation.pagado_centavos, paid);
  await ok('admin', url, {id: randomUUID(), motivo: 'Prueba ficticia', confirmada: true, monto: '2000000', huella: simulation.huella,
    cuotas: simulation.cuotas.map(row => ({vencimiento: row.vencimiento, monto: String(Number(row.monto_centavos) / 100)}))});
  assert.deepEqual(await read(passenger, id), extra);
  assert.equal((await accounts.summary(passenger)).pagado_centavos, paid);
  assert.equal((await one('select count(*)::int as n from pagos_arrastrados_refinanciacion where pago_id=$1', [body.id])).n, 0);
});

test('la financiación suma el recargo a la deuda, exige el importe exacto y no toca las cuotas pagadas', async () => {
  const [, passenger] = passengers;
  const id = await take(passenger, '100');
  const url = accountUrl(passenger);
  for (const [name, bad] of [
    ['suma corta', plan(id, '10', [[day(5), '36.66'], [day(35), '36.66'], [day(65), '36.66']])],
    ['sin cuotas', plan(id, '10', [])],
    ['desordenadas', plan(id, '10', [[day(35), '55'], [day(5), '55']])],
    ['fecha inexistente', plan(id, '10', [['2027-02-30', '110']])],
    ['recargo negativo', plan(id, '-10', [[day(5), '90']])],
    ['cuota en cero', plan(id, '10', [[day(5), '110'], [day(35), '0']])]
  ]) assert.ok([400, 409].includes((await call('administracion', url + '/financiar', bad)).status), name);

  const first = plan(id, '10', [[day(-2), '36.66'], [day(35), '36.66'], [day(65), '36.68']]);
  assert.equal((await call('administracion', url + '/financiar', first)).status, 201);
  assert.equal((await call('administracion', url + '/financiar', first)).status, 200);
  assert.equal((await call('administracion', url + '/financiar', {...first, recargo: '11'})).status, 409);
  let row = await read(passenger, id);
  assert.deepEqual([row.precio_centavos, row.recargo_centavos, row.total_centavos, row.saldo_centavos],
    ['10000', '1000', '11000', '11000']);
  assert.deepEqual(row.cuotas.map(item => [item.importe_centavos, item.estado]),
    [['3666', 'vencida'], ['3666', 'pendiente'], ['3668', 'pendiente']]);

  // Paga la primera cuota y parte de la segunda: el pago se aplica en orden.
  await ok('total', url + '/cobrar', payment(id, '50'));
  row = await read(passenger, id);
  assert.deepEqual(row.cuotas.map(item => [item.pagado_centavos, item.estado]),
    [['3666', 'pagada'], ['1334', 'pendiente'], ['0', 'pendiente']]);

  // Cambiar el plan: lo pagado queda igual y lo que falta (110 - 50 + 5 más de recargo) se reparte de nuevo.
  assert.equal((await call('administracion', url + '/financiar', plan(id, '15', [[day(40), '65']]))).status, 409);
  await ok('administracion', url + '/financiar', plan(id, '15', [[day(40), '32.50'], [day(70), '32.50']], row.revision));
  const changed = await read(passenger, id);
  assert.deepEqual(changed.cuotas[0], row.cuotas[0]);
  assert.deepEqual(changed.cuotas.map(item => [item.importe_centavos, item.estado]),
    [['3666', 'pagada'], ['1334', 'pagada'], ['3250', 'pendiente'], ['3250', 'pendiente']]);
  assert.deepEqual([changed.total_centavos, changed.pagado_centavos, changed.saldo_centavos], ['11500', '5000', '6500']);
  assert.equal(changed.cuotas.reduce((sum, item) => sum + BigInt(item.importe_centavos), 0n), 11500n);

  // El recargo se debe: pagar solo el precio no salda el opcional.
  await ok('total', url + '/cobrar', payment(id, '50'));
  assert.equal((await read(passenger, id)).saldo_centavos, '1500');
  await ok('total', url + '/cobrar', payment(id, '15'));
  assert.equal((await read(passenger, id)).saldo_centavos, '0');
  assert.equal((await call('administracion', url + '/financiar', plan(id, '15', [[day(40), '1']], 2))).status, 409);

  // El historial de financiaciones no se edita ni se borra.
  await assert.rejects(pool.query('update financiaciones_opcionales set recargo_centavos=0 where opcional_pasajero_id=$1', [id]));
  await assert.rejects(pool.query('delete from financiaciones_opcionales where opcional_pasajero_id=$1', [id]));
  await assert.rejects(pool.query(`insert into financiaciones_opcionales(id,opcional_pasajero_id,revision,recargo_centavos,total_centavos,cuotas,actor_username)
    values($1,$2,3,0,10000,'[{"numero":1,"vencimiento":"2027-01-01","importe_centavos":"9999"}]','admin')`, [randomUUID(), id]));
});

test('los opcionales se cargan y se cobran solo en pesos; el viaje sigue aceptando dólares', async () => {
  const [, , passenger] = passengers;
  const base = '/api/admin/atencion/contratos/' + contract + '/opcionales', url = accountUrl(passenger);
  const catalog = await call('admin', base, {nombre: 'Opcional en dólares', precio: '100', moneda: 'USD'});
  assert.equal(catalog.status, 400);
  assert.match(catalog.data.error, /pesos/);

  const id = await take(passenger, '30000'), before = (await cash.status()).actual.esperado;
  for (const extra of [inDollars, {moneda: 'USD'}, {moneda: 'EUR', cotizacion: '1700', cotizacionConfirmada: true}, {cotizacion: '1500'}]) {
    const paid = await call('tesoreria', url + '/cobrar', payment(id, '10', extra));
    assert.equal(paid.status, 400, JSON.stringify(extra));
  }
  // La base también lo impide.
  await assert.rejects(pool.query(`insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,medio,concepto,actor_username,
      caja_sesion_id,moneda_recibida,recibido_centavos,cotizacion_micros,opcional_pasajero_id)
    values($1,$2,$3,1500000,'efectivo','Prueba','admin',$4,'USD',1000,1500000000,$5)`,
  [randomUUID(), passenger, today, shift, id]), /pagos_manuales_opcional/);
  assert.equal((await read(passenger, id)).pagado_centavos, '0');
  assert.deepEqual((await cash.status()).actual.esperado, before);

  // Sin indicar moneda es en pesos.
  const {moneda, ...body} = payment(id, '10');
  await ok('tesoreria', url + '/cobrar', body);
  assert.equal((await read(passenger, id)).pagado_centavos, '1000');
  const after = (await cash.status()).actual.esperado;
  assert.equal(BigInt(after.ARS) - BigInt(before.ARS), 1000n);

  await ok('tesoreria', '/api/admin/caja/pasajeros/' + passenger + '/cobrar',
    {id: randomUUID(), cajaSesionId: shift, fecha: today, monto: '10', medio: 'efectivo', concepto: 'Pago de viaje', ...inDollars});
  assert.equal(BigInt((await cash.status()).actual.esperado.USD) - BigInt(after.USD), 1000n);
});

test('cada perfil hace lo suyo: cobran Total y Caja con administración, financia Administración, Atención mira', async () => {
  const [passenger] = passengers;
  const id = await take(passenger, '9000');
  const url = accountUrl(passenger);
  for (const [who, puedeCobrar, puedeFinanciar] of [['admin', true, true], ['total', true, true],
    ['tesoreria', true, true], ['administracion', false, true], ['atencion', false, false]]) {
    const data = await ok(who, url);
    assert.deepEqual([data.puedeCobrar, data.puedeFinanciar], [puedeCobrar, puedeFinanciar], who);
    const paid = await call(who, url + '/cobrar', payment(id, '1'));
    assert.equal(paid.status, puedeCobrar ? 201 : 403, who + ' cobra');
    const row = await read(passenger, id);
    const financed = await call(who, url + '/financiar',
      plan(id, '0', [[day(9), String(Number(row.saldo_centavos) / 100)]], row.revision));
    assert.equal(financed.status, puedeFinanciar ? 201 : 403, who + ' financia');
  }
  assert.equal((await call('caja', url)).status, 403);
  assert.equal((await call('caja', url + '/cobrar', payment(id, '1'))).status, 403);

  // La variable que habilita a Administración a cobrar el viaje no alcanza a los opcionales.
  process.env.EAA_ADMINISTRACION_COBRA = '1';
  try { assert.equal((await call('administracion', url + '/cobrar', payment(id, '1'))).status, 403); }
  finally { delete process.env.EAA_ADMINISTRACION_COBRA; }

  const contractReport = await ok('administracion', '/api/admin/atencion/contratos/' + contract + '/opcionales');
  assert.equal(contractReport.general, undefined);
  assert.ok(contractReport.filas.find(row => row.id === id).saldo_centavos);
  assert.ok(contractReport.totales.every(row => row.total_centavos === undefined));

  // El opcional de otro pasajero no se cruza.
  assert.equal((await call('tesoreria', accountUrl(passengers[1]) + '/cobrar', payment(id, '1'))).status, 404);
  assert.equal((await call('admin', accountUrl(passengers[1]) + '/financiar', plan(id, '0', [[day(9), '1']]))).status, 404);
  assert.equal((await call('admin', accountUrl(randomUUID()))).status, 404);
});

test('un opcional con cobros no se anula; la baja conserva lo pagado y avisa la devolución a definir', async () => {
  const passenger = passengers[2];
  const id = await take(passenger, '5000');
  const unpaid = await take(passenger, '700');
  await ok('tesoreria', accountUrl(passenger) + '/cobrar', payment(id, '2000'));
  const annul = await call('admin', '/api/admin/atencion/contratos/' + contract + '/opcionales/anular', {id, motivo: 'Se arrepintió'});
  assert.equal(annul.status, 409);
  assert.match(annul.data.error, /cobros/);
  assert.equal((await ok('admin', accountUrl(passenger))).devolucionADefinir, false);

  await pool.query('alter table pasajeros disable trigger pasajero_baja_ejecutada');
  await pool.query("update pasajeros set estado='baja' where id=$1", [passenger]);
  const data = await ok('atencion', accountUrl(passenger));
  assert.equal(data.devolucionADefinir, true);
  const row = data.opcionales.find(item => item.id === id);
  assert.deepEqual([row.pagado_centavos, row.saldo_centavos, row.pagos.length], ['200000', '0', 1]);
  assert.equal(data.opcionales.find(item => item.id === unpaid).pagado_centavos, '0');
  assert.equal((await call('tesoreria', accountUrl(passenger) + '/cobrar', payment(id, '1'))).status, 409);
  assert.equal((await call('admin', accountUrl(passenger) + '/financiar', plan(id, '0', [[day(9), '3000']]))).status, 409);
  const report = await ok('admin', '/api/admin/atencion/contratos/' + contract + '/opcionales');
  assert.equal(report.filas.find(item => item.id === id).devolucion_a_definir, true);
  assert.equal(report.filas.find(item => item.id === unpaid).devolucion_a_definir, false);
});

test('reabrir la Caja conserva los cobros de opcionales y el arqueo nuevo los cuenta una sola vez', async () => {
  const [passenger] = passengers, url = accountUrl(passenger);
  const id = await take(passenger, '1000');
  const expected = async () => (await cash.status()).actual?.esperado;
  const close = async () => {
    const {actual} = await cash.status();
    await ok('tesoreria', '/api/admin/caja/cerrar', {sesionId: shift, contado:
      Object.fromEntries(Object.entries(actual.esperado).map(([code, value]) => [code, String(Number(value) / 100)]))});
  };
  const start = BigInt((await expected()).ARS);
  const first = payment(id, '300'), second = payment(id, '200'), trip = (await accounts.summary(passenger)).pagado_centavos;
  await ok('tesoreria', url + '/cobrar', first);
  await ok('tesoreria', url + '/cobrar', second);
  await close();

  // Con la Caja cerrada no se cobra, pero reintentar un cobro guardado no lo duplica.
  assert.equal((await call('tesoreria', url + '/cobrar', payment(id, '1'))).status, 409);
  assert.equal((await ok('tesoreria', url + '/cobrar', first)).creado, false);
  // Corrección con la Caja cerrada: el opcional vuelve a deberse y el arqueo guardado no cambia.
  const saved = (await one('select arqueo from caja_sesiones where id=$1', [shift])).arqueo;
  const {_version} = (await cash.studentDetail(passenger)).pagos.find(row => row.id === second.id);
  await ok('tesoreria', '/api/admin/pagos/' + second.id + '/anular',
    {motivo: 'Prueba de corrección', version: _version, correccionSinDevolucion: true});
  assert.equal((await read(passenger, id)).saldo_centavos, '70000');
  assert.deepEqual((await one('select arqueo from caja_sesiones where id=$1', [shift])).arqueo, saved);

  await ok('tesoreria', '/api/admin/caja/reabrir', {sesionId: shift, motivo: 'Se cerró por error'});
  assert.equal(BigInt((await expected()).ARS) - start, 30000n);
  const later = await ok('tesoreria', url + '/cobrar', payment(id, '700'));
  assert.equal(later.pago.caja_sesion_id, shift);
  assert.equal((await read(passenger, id)).saldo_centavos, '0');
  assert.equal(BigInt((await expected()).ARS) - start, 100000n);
  await close();

  const report = await cash.closedSessions(new URLSearchParams());
  const closed = report.cierres.find(row => row.id === shift);
  assert.equal(BigInt(closed.arqueo.esperado.ARS) - start, 100000n);
  assert.ok(Object.values(closed.arqueo.diferencia).every(value => value === '0'));
  assert.deepEqual(closed.reaperturas[0].arqueo, saved);
  assert.deepEqual(report.correcciones, []);
  assert.equal((await accounts.summary(passenger)).pagado_centavos, trip);
});
