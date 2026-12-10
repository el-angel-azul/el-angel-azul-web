// Vista «Registro»: importes escritos a mano y exportación CSV. Datos ficticios.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = file => import('data:text/javascript;base64,' + fs.readFileSync(path.join(__dirname, '../assets/js/modules/', file)).toString('base64'));

test('los importes se leen como se escriben en Argentina, sin confundir miles con decimales', async () => {
  const {amountInput} = await load('contract-registry.js');
  for (const [typed, sent] of [['1.200.000', '1200000'], ['1.200', '1200'], [' 850.000,50 ', '850000.50'], ['850000,5', '850000.5'],
    ['850000.50', '850000.50'], ['1.20', '1.20'], ['', ''], ['12 mil', '12 mil'], ['1.2.3', '1.2.3']]) {
    assert.equal(amountInput(typed), sent, typed);
  }
});

test('el CSV lleva las columnas del Excel, los tramos y neutraliza fórmulas', async () => {
  const [{registryCsvRows}, csv] = await Promise.all([load('contract-registry.js'), load('financial-csv.js')]);
  const [header, first, second] = registryCsvRows([{
    numero: '999918', anio: 2027, colegio: '=1+1', destino: 'Destino Ficticio', mes: 9, mesTexto: 'SEP/OCT', localidad: 'Villa Inventada',
    vendedor: 'Vendedora ficticia', observaciones: '', escaneado: true,
    precios: {precioCentavos: '100000000', precioFecha: '2027-01-15', contadoCentavos: '85000050', contadoHasta: '2027-02-28',
      tramos: [{desde: '2027-03-01', centavos: '90000000'}]},
    vigente: {desde: '2027-03-01', centavos: '90000000'}
  }, {numero: '', anio: 2018, colegio: 'Escuela Inventada', destino: '', mes: null, mesTexto: '', localidad: '', vendedor: '', observaciones: '', escaneado: false, precios: null, vigente: null}], csv);
  const value = (row, name) => row[header.indexOf(name)];
  assert.deepEqual(header.slice(0, 13), ['Número', 'Año', 'Colegio', 'Destino', 'Mes', 'Mes anotado', 'Localidad', 'Vendedor', 'Precio', 'Fecha', 'Contado', 'Contado hasta', 'Escaneado']);
  assert.equal(value(first, 'Colegio'), "'=1+1");
  assert.equal(value(first, 'Mes'), 'Septiembre');
  assert.equal(value(first, 'Contado'), '850000,50');
  assert.equal(value(first, 'Contado hasta'), '28/02/2027');
  assert.equal(value(first, 'Tramo 1 desde'), '01/03/2027');
  assert.equal(value(first, 'Tramo 1 monto'), '900000,00');
  assert.equal(value(first, 'Tramo 2 desde'), '');
  assert.equal(value(first, 'Precio vigente'), '900000,00');
  assert.equal(value(second, 'Precio'), '');
  assert.equal(value(second, 'Escaneado'), 'No');
  assert.ok([first, second].every(row => row.length === header.length));
});
