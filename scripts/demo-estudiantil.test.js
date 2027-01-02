const test = require('node:test');
const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'pglite-en-memoria';
const db = require('../lib/db');
const attention = require('../lib/attention');
const accounts = require('../lib/student-accounts');
const { crearPoolLocal } = require('./helpers/pglite-pool');
const { seedStudentDemo } = require('./helpers/demo-estudiantil');

test('Villa Carlos Paz: tres planes exactos, pago imputado, total grupal y precio congelado', async () => {
  const pool = await crearPoolLocal();
  db.__test.setPool(pool);
  try {
    await seedStudentDemo(pool);
    const [contract] = await attention.contracts();
    const groups = require('../lib/group-contract');
    const {contract: detailsGroup, options} = await groups.read(contract.id);
    assert.equal(detailsGroup.fecha_limite_pago,'2027-08-31');
    assert.equal(detailsGroup.suscriptores.length,2);
    assert.equal(options.length,3);
    await assert.rejects(groups.save(contract.id,{
      revision:1,suscriptores:[detailsGroup.suscriptores[0],detailsGroup.suscriptores[0]]
    },'admin'), /personas distintas/);
    await assert.rejects(groups.save(contract.id,{
      revision:0,suscriptores:detailsGroup.suscriptores
    },'admin'), error=>error.statusCode===409);
    const statement = await attention.contractStatement(contract.id);
    assert.deepEqual(statement, {
      codigo_contrato: '66727', cuentas: 3, total: '444600000',
      pagado: '67500000', pendiente: '377100000', favor: '0', sin_imputar: '0',
      bajas_ejecutadas: 0, bajas_sin_liquidar: 0, saldo_cancelado_por_bajas: '0', deuda_vencida_por_bajas: '0', devoluciones_pendientes: '0', devoluciones_registradas: '0',
      retenciones_por_bajas: '0', cobrado_sin_distribuir_por_bajas: '0'
    });
    const {rows} = await attention.passengers(new URLSearchParams({q:'66727'}));
    const ordered = rows.sort((a,b) => a.contrato_individual.localeCompare(b.contrato_individual));
    assert.deepEqual(ordered.map(row => row.contrato_individual), ['66727-01','66727-02','66727-03']);
    assert.deepEqual(ordered.map(row => row.numero_cliente), ['43187','43188','43189']);
    const detail = await attention.passenger(ordered[0].id);
    assert.ok(detail.pasajero.legacy_id);
    assert.equal(detail.pasajero.legacy_id, ordered[0].legacy_id);
    assert.notEqual(detail.pasajero.legacy_id, ordered[1].legacy_id);
    const details = await Promise.all(ordered.map(row => accounts.summary(row.id,'2027-07-10')));
    assert.deepEqual(details.map(row => row.cuotas.length), [2,6,12]);
    assert.equal(details[0].cuotas[0].estado,'pagada');
    assert.equal(details[0].cuotas[0].segundo_vencimiento,'2027-07-20');
    assert.equal(details[0].cuotas[0].segundo_importe_centavos,'69500000');
    assert.equal(details[0].cuotas[0].imputado_centavos,'67500000');
    const portal = require('../lib/passenger-portal');
    const { persona_id: personaId } = (await pool.query('select persona_id from pasajeros where id=$1',[ordered[0].id])).rows[0];
    const { id: identityId } = (await pool.query('insert into portal_identidades (persona_id) values ($1) returning id',[personaId])).rows[0];
    const privateAccount = await portal.account({id:identityId},ordered[0].id);
    assert.equal(privateAccount.cuotas[0].segundo_vencimiento,'2027-07-20');
    assert.equal(privateAccount.cuotas[0].segundo_importe_centavos,'69500000');
    assert.equal(privateAccount.cuotas[0].imputado_centavos,'67500000');
    await assert.rejects(portal.account({id:identityId},ordered[1].id), error=>error.statusCode===404);

    assert.throws(()=>accounts.schedule({moneda:'ARS',total:'100',cuotas:[
      {concepto:'Cuota',monto:'100',vencimiento:'2027-07-10',segundoVencimiento:'2027-07-09',recargoSegundo:'20'}
    ]},1), /posterior/);
    const plan = (await accounts.plans()).find(row => row.id === details[0].cuenta.plan_id);
    await accounts.configure(plan.id, {
      version: plan.version, planVersion: plan.planVersion, moneda:'ARS', total:'1600000',
      cuotas: [{concepto:'Cuota 1',vencimiento:'2027-07-10',monto:'800000'},
               {concepto:'Cuota 2',vencimiento:'2027-08-10',monto:'800000'}]
    },'admin');
    assert.deepEqual(await attention.contractStatement(contract.id), statement);
    assert.equal((await accounts.summary(ordered[0].id)).cuotas[0].segundo_importe_centavos,'69500000');
  } finally {
    await pool.close();
  }
});


test('la demo de mora conserva una sola cuota vencida al cambiar la fecha de referencia', async () => {
  const pool = await crearPoolLocal();
  db.__test.setPool(pool);
  try {
    await seedStudentDemo(pool, {withDelinquency:true,delinquencyDate:'2030-12-03T12:00:00Z'});
    const {rows:[bruno]}=await pool.query(`select p.id from pasajeros p
      join personas pe on pe.id=p.persona_id where pe.nombre='Bruno'`);
    const summary=await accounts.summary(bruno.id,'2030-12-03');
    assert.equal(summary.mora.estado,'suspendido');
    assert.equal(summary.mora.vencido_centavos,'24800000');
    assert.deepEqual(summary.cuotas.map(cuota=>cuota.estado),
      ['vencida','pendiente','pendiente','pendiente','pendiente','pendiente']);
    assert.ok(summary.cuotas.every(cuota=>cuota.segundo_vencimiento>cuota.vencimiento));
  } finally {
    await pool.close();
  }
});
