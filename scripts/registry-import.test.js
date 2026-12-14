// Importador del Excel de contratos (solo simulación). El .xlsx se arma acá con datos ficticios.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync, spawnSync} = require('node:child_process');
const {readRegistry, simulate, summary} = require('../lib/registry-import');

// Zip sin compresión: alcanza para el lector.
function zip(files) {
  const local = [], central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text), label = Buffer.from(name);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(label.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(label.length, 28);
    entry.writeUInt32LE(offset, 42);
    local.push(header, label, data);
    central.push(entry, label);
    offset += 30 + label.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

// Número = celda numérica (así vienen números, importes y fechas); texto = celda de texto.
function workbook(sheets, {shared = false} = {}) {
  const strings = [];
  const escape = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const files = {
    'xl/workbook.xml': `<workbook><sheets>${Object.keys(sheets).map((name, index) => `<sheet name="${name}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>${Object.keys(sheets).map((_, index) => `<Relationship Type="x" Target="worksheets/sheet${index + 1}.xml" Id="rId${index + 1}"/>`).join('')}</Relationships>`,
  };
  Object.values(sheets).forEach((rows, index) => {
    files[`xl/worksheets/sheet${index + 1}.xml`] = `<worksheet><sheetData>${rows.map((row, r) => `<row r="${r + 1}">${row.map((value, c) => {
      const ref = 'ABCDEFGHIJKLM'[c] + (r + 1);
      if (value === '' || value === null) return `<c r="${ref}"/>`;
      if (typeof value === 'number') return `<c r="${ref}"><v>${value}</v></c>`;
      if (shared) return `<c r="${ref}" t="s"><v>${strings.push(escape(value)) - 1}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t>${escape(value)}</t></is></c>`;
    }).join('')}</row>`).join('')}</sheetData></worksheet>`;
  });
  // Sin textos compartidos el archivo puede no traer esa parte.
  if (shared) files['xl/sharedStrings.xml'] = `<sst>${strings.map(text => `<si><t>${text}</t></si>`).join('')}</sst>`;
  return zip(files);
}

const serial = date => (Date.parse(date) - Date.UTC(1899, 11, 30)) / 86400000;
const HEADER = ['Nº', 'COLEGIO', 'DESTINO', 'FECHA', 'LOCALIDAD', 'VENDEDOR', 'PRECIO', 'FECHA'];
const book = options => workbook({
  2018: [HEADER,
    [999918, 'Escuela Inventada', '', 'SEPT.', 'Villa Ficticia', 'Vendedora ficticia', '$ 9.500', 'sin fecha', 'nota suelta', 'otra nota'],
    [999919, '', '', '', '', '', 100, serial('2018-01-01')]],
  2027: [[...HEADER, 'CONTADO', 'HASTA', 'PRECIO AL'],
    [999927, 'Colegio de Muestra & Cía', 'Destino Ficticio', 'SEP/OCT', 'Pueblo Ficticio', 'Vendedor ficticio', 1200000.5, serial('2026-03-02'), 1000000, serial('2026-12-31'), 'ESCANEADO'],
    [999927, 'Instituto de Ejemplo', 'Destino Ficticio', serial('2027-11-15'), '', '', 'consultar', '15/04/2026', 'SIN CONTADO', 'a confirmar', 'FALTA ESCANEAR']],
  Notas: [['cualquier cosa']]
}, options);

test('lee las hojas con año, sin inventar lo que no entiende', () => {
  const data = readRegistry(book());
  assert.deepEqual(data.sheets, ['2018', '2027']);
  assert.equal(data.withoutSchool, 1);
  assert.equal(data.rows.length, 3);
  const [old, full, doubtful] = data.rows;
  assert.deepEqual([old.numero, old.anio, old.colegio, old.destino, old.mes, old.mesTexto, old.vendedor, old.escaneado],
    ['999918', 2018, 'Escuela Inventada', '', 9, 'SEPT.', 'Vendedora ficticia', false]);
  assert.equal(old.prices.precioCentavos, '950000');
  assert.equal(old.prices.precioFecha, null);
  assert.match(old.observaciones, /Fecha del precio: sin fecha/);
  assert.match(old.observaciones, /Columna I: nota suelta/);
  assert.match(old.observaciones, /Columna J: otra nota/, 'sin título HASTA el texto es una nota');
  assert.deepEqual([full.colegio, full.mes, full.mesTexto, full.escaneado], ['Colegio de Muestra & Cía', 9, 'SEP/OCT', true]);
  assert.deepEqual(full.prices, {precioCentavos: '120000050', precioFecha: '2026-03-02', contadoCentavos: '100000000', contadoHasta: '2026-12-31'});
  assert.deepEqual([doubtful.mes, doubtful.mesTexto, doubtful.escaneado], [11, '15/11/2027', false]);
  assert.deepEqual(doubtful.prices, {precioCentavos: null, precioFecha: '2026-04-15', contadoCentavos: null, contadoHasta: null});
  assert.deepEqual(data.problems.map(problem => [problem.hoja, problem.fila, problem.campo]),
    [['2018', 2, 'fecha del precio'], ['2027', 3, 'precio'], ['2027', 3, 'contado'], ['2027', 3, 'contado hasta']]);
});

test('lee igual el texto compartido, que es como guarda Excel', () => {
  assert.deepEqual(readRegistry(book({shared: true})), readRegistry(book()));
});

test('la simulación carga en una base en memoria y el resumen cuenta sin mostrar datos', async () => {
  const data = readRegistry(book());
  const loaded = await simulate(data);
  assert.deepEqual(loaded, {filas: 3, precios: 3, rechazadas: []});
  const text = summary(data, loaded);
  assert.match(text, /Filas con colegio: 3/);
  assert.match(text, /Números repetidos: 1/);
  assert.match(text, /precio: 1/);
  for (const secret of ['Escuela Inventada', 'Vendedora ficticia', 'Colegio de Muestra', 'consultar', '999927']) {
    assert.ok(!text.includes(secret), 'el resumen no muestra ' + secret);
  }
});

test('el script solo simula: rechaza --aplicar y no usa la base real', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'registro-ficticio-'));
  const file = path.join(directory, 'ficticio.xlsx');
  fs.writeFileSync(file, book());
  const script = path.join(__dirname, 'importar-registro-contratos.js');
  try {
    const refused = spawnSync(process.execPath, [script, file, '--aplicar'], {encoding: 'utf8'});
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /solo simula/);
    // Con una DATABASE_URL en el entorno igual simula en memoria.
    const output = execFileSync(process.execPath, [script, file], {encoding: 'utf8', env: {...process.env, DATABASE_URL: 'postgresql://nadie:nadie@127.0.0.1:1/nada'}});
    assert.match(output, /SIMULACIÓN/);
    assert.match(output, /Filas con colegio: 3/);
    assert.ok(!output.includes('Escuela Inventada'));
    assert.match(execFileSync(process.execPath, [script, file, '--detalle'], {encoding: 'utf8'}), /2027, fila 3, precio: consultar/);
  } finally {
    fs.rmSync(directory, {recursive: true, force: true});
  }
});
