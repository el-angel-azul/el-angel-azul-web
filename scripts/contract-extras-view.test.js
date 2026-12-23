// Pantalla de opcionales: exportación y acceso en el menú.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const load = file => import('data:text/javascript;base64,' + Buffer.from(
  fs.readFileSync(path.join(__dirname, '../assets/js/modules', file), 'utf8')).toString('base64'));
const row = {contrato_individual: '66727-01', apellido: 'Prueba', nombre: 'Ana', opcional: 'Seguro', moneda: 'ARS', baja: false,
  precio_centavos: '850050', total_centavos: '900000', pagado_centavos: '100000', saldo_centavos: '800000'};

test('la exportación de opcionales separa pesos de dólares y marca las bajas', async () => {
  const {exportTable} = await load('contract-extras.js');
  const sums = {total_centavos: '900000', pagado_centavos: '100000', saldo_centavos: '800000'};
  const dollars = {total_centavos: '5000', pagado_centavos: '0', saldo_centavos: '5000'};
  const {columns, rows} = exportTable({
    filas: [row, {...row, contrato_individual: null, nombre: 'Luis', moneda: 'USD', baja: true, devolucion_a_definir: true, saldo_centavos: '0'},
      {...row, nombre: 'Eva', baja: true, pagado_centavos: '0', saldo_centavos: '0'}],
    totales: [{opcional: 'Seguro', moneda: 'ARS', cantidad: 1, ...sums}],
    generales: [{moneda: 'ARS', cantidad: 1, ...sums}, {moneda: 'USD', cantidad: 1, ...dollars}]
  });
  assert.deepEqual(columns, ['Contrato individual', 'Apellido y nombre', 'Opcional', 'Moneda', 'Precio', 'Total con recargo', 'Pagado', 'Falta pagar']);
  assert.deepEqual(rows, [
    ['66727-01', 'Prueba, Ana', 'Seguro', 'ARS', '850050', '900000', '100000', '800000'],
    ['Sin número', 'Prueba, Luis (baja, devolución a definir)', 'Seguro', 'USD', '850050', '900000', '100000', '0'],
    ['66727-01', 'Prueba, Eva (baja, no suma)', 'Seguro', 'ARS', '850050', '900000', '0', '0'],
    ['', 'Total', 'Seguro', 'ARS', '', '900000', '100000', '800000'],
    ['', 'Total general', '', 'ARS', '', '900000', '100000', '800000'],
    ['', 'Total general', '', 'USD', '', '5000', '0', '5000']
  ]);
});

test('las cuotas de un opcional suman exacto y respetan el fin de mes', async () => {
  const {splitSchedule, toCents} = await load('passenger-extras.js');
  for (const [total, count] of [[10000n, 3], [1n, 1], [999999n, 7], [100n, 24]]) {
    const parts = splitSchedule(total, count, '2027-01-31');
    assert.equal(parts.length, count);
    assert.equal(parts.reduce((sum, item) => sum + item.importe, 0n), total);
  }
  assert.deepEqual(splitSchedule(10000n, 3, '2027-01-31'), [
    {vencimiento: '2027-01-31', importe: 3333n}, {vencimiento: '2027-02-28', importe: 3333n}, {vencimiento: '2027-03-31', importe: 3334n}]);
  assert.equal(splitSchedule(100n, 2, '2027-12-10')[1].vencimiento, '2028-01-10');
  assert.deepEqual([toCents('12.5'), toCents('0.07'), toCents('x')], [1250n, 7n, null]);
});

test('Opcionales no tiene entrada propia: queda dentro de Contratos para cada puesto', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../assets/js/modules/admin-navigation.js'), 'utf8');
  const nav = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  const params = new URLSearchParams('vista=cuenta-grupal&seccion=opcionales&id=x');
  for (const role of ['admin', 'total', 'tesoreria', 'administracion', 'atencion', 'atencion_turismo']) {
    const categories = nav.visibleCategories(role);
    assert.equal(categories.flatMap(category => category.links).some(link => link.title === 'Opcionales'), false, role);
    assert.equal(nav.activeDestination(categories, '/admin/atencion', params).category.id, 'contratos', role);
  }
});

test('sin totales de plata la exportación trae solo el listado', async () => {
  const {exportTable} = await load('contract-extras.js');
  assert.equal(exportTable({filas: [row], totales: [{opcional: 'Seguro', moneda: 'ARS', cantidad: 1}]}).rows.length, 1);
});
