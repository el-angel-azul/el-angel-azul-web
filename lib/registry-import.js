// Lee el Excel maestro de contratos (guardado como .xlsx, una hoja por año de viaje) y simula
// su carga en una base en memoria. Solo simula: no hay camino a la base real.
// Las columnas cambiaron de sentido con los años: se decide por el contenido y lo que no se
// entiende queda en observaciones, sin inventar datos.
const {randomUUID} = require('node:crypto');
const {leerEntradaZip, leerTextosCompartidos, filasDeLaHoja} = require('./padron');

const MONTHS = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const isNumber = value => /^-?\d+(\.\d+)?(E[+-]?\d+)?$/i.test(value);

// Número de serie de Excel (sistema 1900) o dd/mm/aaaa, entre 2000 y 2100.
function readDate(value) {
  if (isNumber(value)) {
    const serial = Math.floor(Number(value));
    return serial >= 36526 && serial <= 73051 ? new Date(Date.UTC(1899, 11, 30) + serial * 86400000).toISOString().slice(0, 10) : null;
  }
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(value);
  if (!match) return null;
  const year = match[3].length === 2 ? '20' + match[3] : match[3];
  const iso = `${year}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  return year >= '2000' && Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().slice(0, 10) === iso ? iso : null;
}

// Una celda numérica o «$ 1.200.000». Cualquier otro texto no se adivina.
function readAmount(value) {
  const text = value.replace(/^\$\s*/, '');
  const amount = isNumber(value) ? Number(value)
    : /^\d{1,3}(\.\d{3})*(,\d{1,2})?$/.test(text) ? Number(text.replaceAll('.', '').replace(',', '.')) : NaN;
  const cents = Math.round(amount * 100);
  return cents > 0 && cents <= 99999999999 ? String(cents) : null;
}

function readMonth(value) {
  if (!value) return {mes: null, mesTexto: ''};
  if (isNumber(value)) {
    const date = readDate(value);
    return date ? {mes: Number(date.slice(5, 7)), mesTexto: date.split('-').reverse().join('/')} : {mes: null, mesTexto: value};
  }
  const first = value.toUpperCase().replace(/^SET/, 'SEP').match(/^[A-Z]{3}/)?.[0];
  const index = MONTHS.indexOf(first);
  return {mes: index < 0 ? null : index + 1, mesTexto: value.slice(0, 60)};
}

function readSheet(name, rows) {
  const result = {rows: [], problems: [], withoutSchool: 0};
  let titles = null;
  for (const {numero: line, celdas} of rows) {
    if (!titles) {
      if (Object.values(celdas).some(value => value.toUpperCase() === 'COLEGIO')) titles = celdas;
      continue;
    }
    const cell = column => celdas[column] || '';
    if (!cell('B')) {
      if (Object.values(celdas).some(Boolean)) result.withoutSchool++;
      continue;
    }
    const notes = [];
    const problem = (campo, valor, label) => {
      result.problems.push({hoja: name, fila: line, campo, valor});
      notes.push(`${label}: ${valor}`);
    };
    const read = (value, reader, campo, label) => {
      if (!value) return null;
      const parsed = reader(value);
      if (parsed === null) problem(campo, value, label);
      return parsed;
    };
    const month = readMonth(cell('D'));
    if (month.mesTexto && month.mes === null) result.problems.push({hoja: name, fila: line, campo: 'mes', valor: month.mesTexto});
    const prices = {
      precioCentavos: read(cell('G'), readAmount, 'precio', 'Precio'),
      precioFecha: read(cell('H'), readDate, 'fecha del precio', 'Fecha del precio'),
      contadoCentavos: null, contadoHasta: null
    };
    if ((titles.I || '').toUpperCase() === 'CONTADO') prices.contadoCentavos = read(cell('I'), readAmount, 'contado', 'Contado');
    else if (cell('I')) notes.push('Columna I: ' + cell('I'));
    // Antes de 2026 la columna no tiene título: una fecha es «hasta», un texto es una nota.
    if ((titles.J || '').toUpperCase() === 'HASTA') prices.contadoHasta = read(cell('J'), readDate, 'contado hasta', 'Hasta');
    else if (cell('J')) {
      prices.contadoHasta = readDate(cell('J'));
      if (!prices.contadoHasta) notes.push('Columna J: ' + cell('J'));
    }
    // La última columna fue precio actualizado, estado de firma y, desde 2026, escaneado.
    const last = cell('K').toUpperCase();
    const scanned = last.includes('ESCANE') && !last.includes('FALTA');
    if (last && !last.includes('ESCANE')) notes.push(`${titles.K || 'Columna K'}: ${cell('K')}`);
    for (const column of LETTERS.slice(11)) if (cell(column)) notes.push(`Columna ${column}: ${cell(column)}`);
    result.rows.push({
      origenHoja: name, origenFila: line,
      numero: isNumber(cell('A')) ? String(Number(cell('A'))) : cell('A').slice(0, 40),
      anio: Number(name), colegio: cell('B').slice(0, 200), destino: cell('C').slice(0, 200), ...month,
      localidad: cell('E').slice(0, 120), vendedor: cell('F').slice(0, 120),
      observaciones: notes.join('. ').slice(0, 2000), escaneado: scanned, prices
    });
  }
  if (!titles) result.problems.push({hoja: name, fila: 0, campo: 'hoja sin títulos', valor: ''});
  return result;
}

function sheetFiles(buffer) {
  const attribute = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  const targets = new Map([...leerEntradaZip(buffer, 'xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)]
    .map(([tag]) => [attribute(tag, 'Id'), attribute(tag, 'Target')]));
  return [...leerEntradaZip(buffer, 'xl/workbook.xml').matchAll(/<sheet\b[^>]*>/g)].map(([tag]) => ({
    name: attribute(tag, 'name').trim(), file: 'xl/' + targets.get(attribute(tag, 'r:id')).replace(/^\/?(xl\/)?/, '')
  }));
}

function sharedStrings(buffer) {
  try {
    return leerTextosCompartidos(leerEntradaZip(buffer, 'xl/sharedStrings.xml'));
  } catch (error) {
    if (/^Falta /.test(error.message)) return [];
    throw error;
  }
}

function readRegistry(buffer) {
  const textos = sharedStrings(buffer);
  const data = {sheets: [], rows: [], problems: [], withoutSchool: 0};
  for (const {name, file} of sheetFiles(buffer)) {
    if (!/^20\d\d$/.test(name)) continue;
    const sheet = readSheet(name, filasDeLaHoja(leerEntradaZip(buffer, file), textos));
    data.sheets.push(name);
    data.rows.push(...sheet.rows);
    data.problems.push(...sheet.problems);
    data.withoutSchool += sheet.withoutSchool;
  }
  if (!data.sheets.length) throw new Error('No encontré hojas con el año como nombre.');
  return data;
}

// Carga todo en una base nueva en memoria, con las migraciones reales, y la descarta.
async function simulate(data) {
  const {crearPoolLocal} = require('../scripts/helpers/pglite-pool');
  const pool = await crearPoolLocal();
  const result = {filas: 0, precios: 0, rechazadas: []};
  try {
    for (const row of data.rows) {
      const id = randomUUID(), prices = row.prices;
      try {
        await pool.query(`insert into registro_contratos(id,numero,anio,colegio,destino,mes,mes_texto,localidad,vendedor,observaciones,escaneado,origen_hoja,origen_fila,actor)
          values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'importacion')`, [id, row.numero, row.anio, row.colegio, row.destino, row.mes,
          row.mesTexto, row.localidad, row.vendedor, row.observaciones, row.escaneado, row.origenHoja, row.origenFila]);
        result.filas++;
        if (Object.values(prices).some(value => value !== null)) {
          await pool.query(`insert into registro_precios(registro_id,revision,precio_centavos,precio_fecha,contado_centavos,contado_hasta,actor)
            values($1,1,$2,$3,$4,$5,'importacion')`, [id, prices.precioCentavos, prices.precioFecha, prices.contadoCentavos, prices.contadoHasta]);
          result.precios++;
        }
      } catch (error) {
        result.rechazadas.push({hoja: row.origenHoja, fila: row.origenFila, motivo: error.message});
      }
    }
  } finally {
    await pool.close();
  }
  return result;
}

function repeatedNumbers(rows) {
  const counts = new Map();
  for (const {numero} of rows) if (numero) counts.set(numero, (counts.get(numero) || 0) + 1);
  return [...counts].filter(([, count]) => count > 1).map(([numero]) => numero);
}

// Solo conteos: se puede compartir sin exponer datos. Con detail lista cada caso.
function summary(data, loaded, {detail = false} = {}) {
  const tally = (list, key) => Object.entries(list.reduce((totals, item) => ({...totals, [item[key]]: (totals[item[key]] || 0) + 1}), {}))
    .map(([name, count]) => `  ${name}: ${count}`);
  const repeated = repeatedNumbers(data.rows);
  const lines = [
    'SIMULACIÓN: no se grabó nada.',
    `Hojas con año: ${data.sheets.length} (${data.sheets[0]} a ${data.sheets.at(-1)})`,
    `Filas con colegio: ${data.rows.length}`, ...tally(data.rows, 'origenHoja'),
    `Filas con datos y sin colegio (se saltean): ${data.withoutSchool}`,
    `Cargadas en la base en memoria: ${loaded.filas}; con precios: ${loaded.precios}; rechazadas: ${loaded.rechazadas.length}`,
    `Marcadas como escaneadas: ${data.rows.filter(row => row.escaneado).length}`,
    `Sin número: ${data.rows.filter(row => !row.numero).length}; sin destino: ${data.rows.filter(row => !row.destino).length}; sin mes: ${data.rows.filter(row => !row.mes).length}`,
    `Números repetidos: ${repeated.length}`,
    'Valores que no se entendieron (quedan en observaciones):', ...tally(data.problems, 'campo')
  ];
  if (detail) {
    lines.push('', 'Detalle (contiene datos reales, no compartir):', ...repeated.map(numero => `Número repetido: ${numero}`),
      ...data.problems.map(problem => `${problem.hoja}, fila ${problem.fila}, ${problem.campo}: ${problem.valor}`),
      ...loaded.rechazadas.map(row => `${row.hoja}, fila ${row.fila}, rechazada: ${row.motivo}`));
  }
  return lines.join('\n');
}

module.exports = {readRegistry, simulate, summary};
