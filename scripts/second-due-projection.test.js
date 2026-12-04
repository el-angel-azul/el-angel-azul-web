const assert = require('node:assert/strict');
const test = require('node:test');
const { projectSecondDue } = require('../lib/student-accounts');

const cuota = {
  monto_centavos: '24800000',
  imputado_centavos: '10000000',
  segundo_vencimiento: '2027-03-20',
  recargo_segundo_centavos: '2000000'
};

test('segundo vencimiento: solo proyecta el incremento desde la fecha explícita y preserva el principal', () => {
  const policy = { effectiveOn: '2027-03-13' };
  const before = projectSecondDue(cuota, { ...policy, asOf: '2027-03-12' });
  assert.deepEqual(before, {
    pendiente_base_centavos: '14800000',
    recargo_proyectado_centavos: '0',
    pendiente_proyectado_centavos: '14800000'
  });
  const onDate = projectSecondDue(cuota, { ...policy, asOf: '2027-03-13' });
  assert.equal(onDate.pendiente_proyectado_centavos, '16800000');
  assert.deepEqual(projectSecondDue(cuota, { ...policy, asOf: '2027-03-13' }), onDate);
  assert.equal(cuota.monto_centavos, '24800000');
});

test('segundo vencimiento: una cuota ya cubierta o sin regla no incorpora recargos', () => {
  const asOf = '2027-03-21';
  assert.equal(projectSecondDue(cuota, { asOf }).recargo_proyectado_centavos, '0');
  const paid = { ...cuota, imputado_centavos: cuota.monto_centavos };
  assert.equal(projectSecondDue(paid, { asOf, effectiveOn: '2027-03-13' }).pendiente_proyectado_centavos, '0');
  const custom = { ...cuota, recargo_segundo_centavos: '1250050' };
  assert.equal(projectSecondDue(custom, { asOf, effectiveOn: '2027-03-13' }).pendiente_proyectado_centavos, '16050050');
});
