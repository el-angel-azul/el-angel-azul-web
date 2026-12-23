// Pantalla de opcionales: exportación y acceso en el menú.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('la exportación de opcionales usa cuatro columnas y marca las bajas', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../assets/js/modules/contract-extras.js'), 'utf8');
  const {exportTable} = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  const {columns, rows} = exportTable({
    filas: [
      {contrato_individual: '66727-01', apellido: 'Prueba', nombre: 'Ana', opcional: 'Seguro', precio_centavos: '850050', baja: false},
      {contrato_individual: null, apellido: 'Ficticio', nombre: 'Luis', opcional: 'Seguro', precio_centavos: '850050', baja: true}
    ],
    totales: [{opcional: 'Seguro', cantidad: 1, total_centavos: '850050'}], total_centavos: '850050'
  });
  assert.deepEqual(columns, ['Contrato individual', 'Apellido y nombre', 'Opcional', 'Monto']);
  assert.deepEqual(rows, [
    ['66727-01', 'Prueba, Ana', 'Seguro', '850050'],
    ['Sin número', 'Ficticio, Luis (baja, no suma)', 'Seguro', '850050'],
    ['', 'Total', 'Seguro', '850050'],
    ['', 'Total general', '', '850050']
  ]);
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
  const source = fs.readFileSync(path.join(__dirname, '../assets/js/modules/contract-extras.js'), 'utf8');
  const {exportTable} = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  const {rows} = exportTable({
    filas: [{contrato_individual: '66727-01', apellido: 'Prueba', nombre: 'Ana', opcional: 'Seguro', precio_centavos: '850050', baja: false}],
    totales: [{opcional: 'Seguro', cantidad: 1}]
  });
  assert.deepEqual(rows, [['66727-01', 'Prueba, Ana', 'Seguro', '850050']]);
});
