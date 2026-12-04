const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');

const docs = join(__dirname, '..', 'docs');
const states = new Set(['COMPLETA Y VERIFICADA', 'IMPLEMENTADA SIN VERIFICAR', 'PARCIAL', 'NO IMPLEMENTADA']);

function rows(file) {
  return readFileSync(join(docs, file), 'utf8').split(/\r?\n/);
}

function matrix(file) {
  const requirements = new Map();
  let section;
  let position = 0;
  for (const line of rows(file)) {
    const heading = /^## ([A-Z])\. /.exec(line);
    if (heading) {
      section = heading[1];
      position = 0;
    }
    if (!section || !line.startsWith('| ')) continue;
    const [, name, status] = line.split('|').map(cell => cell.trim());
    if (!states.has(status)) continue;
    const id = section + '-' + String(++position).padStart(2, '0');
    assert.equal(requirements.has(id), false, id + ' duplicado en ' + file);
    requirements.set(id, { name, status });
  }
  return requirements;
}

function tracking(file, statusColumn, requirements) {
  const ids = new Set();
  for (const line of rows(file)) {
    if (!/^\| [A-Z]-\d{2} \|/.test(line)) continue;
    const cells = line.split('|').slice(1).map(cell => cell.trim());
    const id = cells[0];
    assert.equal(ids.has(id), false, id + ' duplicado en ' + file);
    assert.deepEqual({ name: cells[2], status: cells[statusColumn] }, requirements.get(id), id + ' en ' + file);
    ids.add(id);
  }
  return ids;
}

test('la auditoría conserva los 251 requisitos y los estados coinciden con el reparto', () => {
  const baseline = matrix('auditoria-inicial/AUDITORIA-MATRIZ.md');
  const current = matrix('AUDITORIA-MATRIZ.md');
  assert.equal(baseline.size, 251);
  assert.deepEqual(
    [...current].map(([id, row]) => [id, row.name]),
    [...baseline].map(([id, row]) => [id, row.name])
  );
  const coordination = tracking('COORDINACION-EQUIPOS.md', 4, current);
  assert.equal(coordination.size, baseline.size);
  const tasks = tracking('TAREAS-AUDITORIA.md', 3, current);
  for (const [id, { status }] of current) {
    if (status !== 'COMPLETA Y VERIFICADA') assert.ok(tasks.has(id), id + ' sin seguimiento');
  }
});
