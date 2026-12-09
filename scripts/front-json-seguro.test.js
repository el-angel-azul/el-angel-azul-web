const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Un proxy (Hostinger, nginx) responde 502/504/413 en HTML: el panel no debe mostrar «Unexpected token '<'».
const source = name => fs.readFileSync(require.resolve(`../assets/js/modules/${name}.js`), 'utf8');
const proxy = (status = 502) => async () => new Response('<html><body><h1>502 Bad Gateway</h1></body></html>', {status, headers:{'Content-Type':'text/html'}});

// Los módulos no exportan su función de pedidos: se extrae su texto contando llaves y se evalúa aislada.
function extract(name, marker, context) {
  const text = source(name);
  const start = text.indexOf(marker);
  assert.ok(start >= 0, `${name}: no se encontró ${marker}`);
  let index = text.indexOf('{', text.indexOf(')', start)), depth = 0;
  do { if (text[index] === '{') depth++; else if (text[index] === '}') depth--; index++; } while (depth);
  return vm.runInNewContext('(' + text.slice(start, index) + ')', {window:{dispatchEvent(){}}, Event:class {}, endpoint:'/api/admin/turismo/cobranza', ...context});
}

const unconfirmed = {
  academic:'No recibimos la confirmación. Conservamos los campos: volvé a consultar antes de guardar otra vez.',
  enrollment:'No recibimos la confirmación. Revisá tu conexión y volvé a consultar antes de repetir el cambio.',
  documents:'No recibimos la confirmación. Conservamos tu selección: volvé a consultar antes de repetir el envío.',
  contract:'No recibimos la confirmación. Conservamos tu edición; volvé a consultar antes de repetir el guardado.'
};
const cases = [
  ['cash-register', 'async function request(', [['/actual'], 'No se pudo consultar Caja.'], [['/conciliar', {pagoId:'p'}], 'No recibimos la confirmación de Caja. Volvé a consultar antes de repetir la operación.']],
  ['tourism-cash', 'async function request(', [[''], 'No se pudo consultar la cobranza.'], [['/cobros', {monto:'1'}], 'No recibimos la confirmación de la cobranza. Volvé a consultar antes de repetir la operación.']],
  ['academic', 'async function request(', [[''], 'No pudimos consultar la organización del viaje.'], [['/viajes', {id:'v'}], unconfirmed.academic]],
  ['enrollment', 'async function request(', [['/api/inscripcion/x'], 'No pudimos consultar la inscripción.'], [['/api/inscripcion/x', {a:1}], unconfirmed.enrollment]],
  ['documents', 'async function request(', [['/api/admin/documentos'], 'No pudimos consultar los documentos.'], [['/api/admin/documentos', {a:1}], unconfirmed.documents]],
  ['contract-information', 'async function request(', [['/api/admin/contratos/c/informacion'], 'No pudimos consultar la información del contrato.'], [['/api/admin/contratos/c/informacion', {a:1}], unconfirmed.contract]],
  ['business-directory', 'async function request(', [['/api/admin/proveedores'], 'No pudimos completar la operación.'], [['/api/admin/proveedores', {a:1}], 'No recibimos la confirmación. Volvé a consultar antes de repetir la operación.']],
  ['admin-users', 'async (url,input)=>', [['/api/admin/usuarios'], 'No pudimos consultar las cuentas.'], [['/api/admin/usuarios', {a:1}], 'No recibimos la confirmación. Volvé a consultar las cuentas antes de repetir el cambio.']]
];

for (const [name, marker, [getArgs, getMessage], [postArgs, postMessage]] of cases) {
  test(`${name}: una respuesta HTML del proxy muestra un mensaje propio, no «Unexpected token»`, async () => {
    for (const status of [502, 504, 413, 200]) {
      const request = extract(name, marker, {fetch:proxy(status), active:() => true, discard(){}, lost(){}});
      await assert.rejects(request(...getArgs), {message:getMessage}, `GET ${status}`);
      await assert.rejects(request(...postArgs), {message:postMessage}, `POST ${status}`);
    }
  });
}

test('las respuestas JSON siguen funcionando igual', async () => {
  const ok = async () => new Response('{"ok":true,"valor":1}', {status:200});
  const failed = async () => new Response('{"ok":false,"error":"Caja cerrada."}', {status:409});
  assert.deepEqual({...await extract('cash-register', 'async function request(', {fetch:ok})('', {a:1})}, {ok:true, valor:1});
  await assert.rejects(extract('cash-register', 'async function request(', {fetch:failed})('/cerrar', {a:1}), {message:'Caja cerrada.', status:409});
  await assert.rejects(extract('academic', 'async function request(', {fetch:failed})('', {a:1}), {message:'Caja cerrada.'});
});

test('una sesión vencida con respuesta HTML sigue avisando al panel', async () => {
  let events = 0;
  const request = extract('academic', 'async function request(', {fetch:proxy(401), window:{dispatchEvent(){events++;}}, state:null, fresh:() => ({})});
  await assert.rejects(request(''), {message:'No pudimos consultar la organización del viaje.'});
  assert.equal(events, 1);
  for (const [name, message] of [['documents', unconfirmed.documents], ['contract-information', unconfirmed.contract]]) {
    await assert.rejects(extract(name, 'async function request(', {fetch:proxy(401)})('/api/portal/x', {a:1}), {message, status:401}, name);
  }
});

test('ningún módulo del panel lee JSON sin contemplar una respuesta HTML', () => {
  for (const name of ['cash-register', 'tourism-cash', 'academic', 'admin-audit', 'student-dashboard', 'student-portfolio', 'enrollment', 'documents', 'contract-information', 'business-directory', 'admin-users', 'historical-import']) {
    assert.doesNotMatch(source(name), /\.json\(\)(?!\.catch)/, name);
  }
});
