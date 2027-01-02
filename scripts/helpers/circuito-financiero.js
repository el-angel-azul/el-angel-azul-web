const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { todayInCordoba } = require('../../lib/student-delinquency');
const { pasarTurnosAlDiaAnterior } = require('./adulterar');

async function exerciseFinance({ pool, origin, admin, office, attention, cashier, contractId, departureDate }) {
  const base = '/api/admin';
  const front = base + '/atencion';
  const cash = base + '/caja';
  const today = todayInCordoba();

  async function call(session, path, data, status = 200) {
    const response = data === undefined
      ? await session.request.get(origin + path)
      : await session.request.post(origin + path, { headers: { Origin: origin }, data });
    const body = await response.text();
    assert.equal(response.status(), status, path + ': ' + body);
    return JSON.parse(body);
  }

  const { rows } = await pool.query(`select p.id, pe.numero_documento from pasajeros p
    join personas pe on pe.id=p.persona_id where p.contrato_id=$1
      and pe.numero_documento in ('45996701','45996702')`, [contractId]);
  const leaving = rows.find(row => row.numero_documento === '45996701').id;
  const overdue = rows.find(row => row.numero_documento === '45996702').id;
  const balance = (id) => call(admin, front + '/pasajeros/' + id).then(result => result.cuenta);
  const previous = await balance(overdue);
  assert.equal(previous.mora.estado, 'suspendido');
  assert.equal(previous.cuotas[0].segundo_importe_centavos, '26800000');
  assert.equal(previous.cuotas[0].pendiente_centavos, '24800000');
  const emptyPeriod = (Number(today.slice(0,4))+10) + '-01-01';
  const reportPath = base + '/finanzas/cartera?q=66727&desde=' + emptyPeriod + '&hasta=' + emptyPeriod;
  await call(attention, reportPath, undefined, 403);
  const { filas: [portfolio], proyeccionMensual } = await call(admin, reportPath);
  assert.equal(portfolio.codigo_contrato, '66727');
  assert.ok(BigInt(portfolio.vencido) >= 24800000n);
  assert.ok(BigInt(portfolio.por_vencer) >= 124000000n);
  assert.equal(portfolio.proyectado, '0');
  assert.deepEqual(proyeccionMensual, []);


  const sessionId = randomUUID();
  await pasarTurnosAlDiaAnterior(pool);
  await call(cashier, cash + '/abrir', { id: sessionId, inicial: { ARS: '50' } });
  const transferId = randomUUID();
  await call(cashier, cash + '/pasajeros/' + overdue + '/cobrar', {
    id: transferId, cajaSesionId: sessionId, fecha: today, medio: 'transferencia',
    monto: '100', concepto: 'Transferencia ficticia del grupo'
  }, 201);
  const bank = { pagoId: transferId, cuenta: 'Cuenta ficticia', referencia: 'GRUPO-INTEGRAL-TRF',
    moneda: 'ARS', monto: '100', fechaAcreditacion: today };
  const transferPath = cash + '/transferencias?q=' + transferId;
  const transferBefore = await call(cashier, transferPath);
  assert.equal(transferBefore.transferencias[0].id, transferId);
  assert.equal(transferBefore.transferencias[0].fecha_acreditacion, null);
  await call(cashier, cash + '/conciliar', { ...bank, monto: '101' }, 409);
  await call(cashier, cash + '/conciliar', bank);
  await call(cashier, cash + '/conciliar', bank);
  assert.equal((await balance(overdue)).pagado_centavos, '10000');
  const transferAfter = await call(cashier, transferPath);
  assert.equal(transferAfter.transferencias[0].fecha_acreditacion, today);

  const refinance = front + '/pasajeros/' + overdue + '/refinanciaciones';
  const requestId = randomUUID();
  await call(office, refinance, { id: requestId, motivo: 'Refinanciación ficticia por mora' }, 201);
  const { oferta } = await call(admin, refinance);
  const plan = oferta.planes.find(row => row.nombre === '12 cuotas');
  const authorization = {
    estado: 'autorizada', confirmada: true, autoridad: 'Dueño ficticio', decision: 'Aprueba el plan de prueba',
    planId: plan.id, huella: plan.huella, pagadoCentavos: oferta.pagado_centavos, saldoCentavos: oferta.saldo_centavos
  };
  await call(attention, refinance + '/' + requestId + '/decision', authorization, 403);
  await call(admin, refinance + '/' + requestId + '/decision', authorization);
  const apply = refinance + '/' + requestId + '/aplicar';
  await call(admin, apply, { confirmada: true }, 201);
  await call(admin, apply, { confirmada: true });
  const refinanced = await balance(overdue);
  assert.equal(refinanced.cuenta.revision_cuenta, 2);
  const {rows:refinanceHistory}=await pool.query('select estado from historial_estados_mora where pasajero_id=$1 order by id desc limit 2',[overdue]);
  assert.deepEqual(refinanceHistory.map(row=>row.estado),[refinanced.mora.estado,'suspendido']);
  assert.equal(refinanced.pagado_centavos, '10000');
  assert.equal(refinanced.cuotas.length, 12);

  const withdrawal = front + '/pasajeros/' + leaving + '/bajas';
  const withdrawalId = randomUUID();
  await call(office, withdrawal, { id: withdrawalId, canal: 'presencial', motivo: 'Baja ficticia del grupo' }, 201);
  const stage = withdrawal + '/' + withdrawalId;
  await call(admin, stage + '/decision', {
    estado: 'autorizada', nombreAutoriza: 'Dueño ficticio', decision: 'Autoriza la baja de prueba', decisionConfirmada: true
  });
  const before = await balance(leaving);
  const { liquidacion } = await call(admin, stage + '/liquidacion', {
    id: randomUUID(), revision: 0, pagadoCentavos: before.pagado_centavos, saldoCentavos: before.saldo_centavos,
    clausula: 'Importes exclusivamente ficticios', valorViaje: '1350000', retencion: '674975', devolucion: '25'
  }, 201);
  const execution = { liquidacionId: liquidacion.id, ejecucionConfirmada: true };
  await call(admin, stage + '/ejecutar', execution, 409);
  await call(admin, stage + '/aprobar-liquidacion', {
    liquidacionId: liquidacion.id, autoridad: 'Dueño ficticio', autorizacionConfirmada: true
  });
  await call(admin, stage + '/ejecutar', execution);
  const groupPath=front + '/contratos/' + contractId + '/cuenta';
  const pendingRefund=await call(attention, groupPath);
  assert.equal(pendingRefund.bajas_ejecutadas,1);
  assert.equal(pendingRefund.saldo_cancelado_por_bajas,before.saldo_centavos);
  assert.equal(pendingRefund.devoluciones_pendientes,'2500');
  assert.equal(pendingRefund.devoluciones_registradas,'0');
  const after = await balance(leaving);
  assert.equal(after.saldo_centavos, '0');
  const {rows:withdrawalHistory}=await pool.query('select estado from historial_estados_mora where pasajero_id=$1 order by id desc limit 2',[leaving]);
  assert.deepEqual(withdrawalHistory.map(row=>row.estado),['no_activo',before.mora.estado]);
  assert.equal(after.pagado_centavos, before.pagado_centavos);
  await call(cashier, cash + '/devoluciones', {
    sesionId: sessionId, solicitudId: withdrawalId, medio: 'efectivo', monto: '25',
    referencia: 'Devolución ficticia grupo', entregaConfirmada: true
  });
  await call(cashier, cash + '/cerrar', { sesionId: sessionId, contado: { ARS: '25' } });
  const { historial } = await call(cashier, cash);
  const closing = historial.find(row => row.id === sessionId);
  assert.deepEqual(closing.arqueo.diferencia, { ARS: '0' });

  // La fecha de esta simulación ya alcanzó el control de liberados.
  await pool.query('update viajes set fecha_salida=$2 where id=(select viaje_id from contratos where id=$1)',
    [contractId, departureDate]);
  const benefits = front + '/contratos/' + contractId + '/liberados';
  await call(admin, benefits, { revision: 0, cadaPasajeros: 1, diasControl: 60, porcentajeGrupal: 100,
    pagoTotal: false, puntualidad: false, sinAtrasos: false, referencia: 'Únicamente para la prueba ficticia' }, 201);
  const projection = await call(admin, benefits);
  assert.equal(projection.puedeConfirmar, true);
  assert.ok(projection.proyeccion.cantidad > 0);
  assert.deepEqual(await call(admin, benefits + '/observar', { huella: projection.huella }, 201),
    { ok: true, creada: true });
  const observed = await call(attention, benefits);
  assert.equal(observed.observaciones.length, 1);
  assert.deepEqual(observed.observaciones[0].detalle.control, {
    ...projection.proyeccion,
    estadosRevisados:projection.fueraDePlan.map(({id,estado})=>[id,estado]).sort()
  });
  assert.ok(observed.observaciones[0].detalle.control.estadosRevisados
    .some(([id,estado])=>id===overdue&&estado==='suspendido'));
  assert.equal(observed.observaciones[0].detalle.control.estadosRevisados
    .some(([id])=>id===leaving),false);
  await call(admin, benefits + '/confirmar', { huella: projection.huella, confirmada: true }, 201);
  await call(admin, benefits + '/asignar', { pasajeroId: overdue, referencia: 'Asignación ficticia' }, 201);
  const group = await call(admin, groupPath);
  assert.equal(group.bajas_ejecutadas,1);
  assert.equal(group.devoluciones_pendientes,'0');
  assert.equal(group.devoluciones_registradas,'2500');
  assert.equal(group.saldo_cancelado_por_bajas,pendingRefund.saldo_cancelado_por_bajas);
  assert.equal(group.pendiente,pendingRefund.pendiente);
  const statements=await attention.newPage();
  await statements.goto(origin+'/admin/#/admin/atencion?vista=cuenta-grupal&id='+contractId);
  const withdrawals=statements.getByRole('region',{name:'Bajas y devoluciones del contrato'});
  await withdrawals.getByText(/25,00/).waitFor();
  await withdrawals.getByRole('link',{name:'Consultar liquidaciones'}).click();
  await statements.getByRole('searchbox').waitFor();
  assert.equal(await statements.getByRole('searchbox').inputValue(),'66727');
  await statements.getByRole('link',{name:'Abrir solicitud',exact:true}).click();
  await statements.getByText(/Comprobante: Devolución ficticia grupo/).waitFor();
  await statements.close();
  const { rows: active } = await pool.query(
    "select id from pasajeros where contrato_id=$1 and estado='activo'", [contractId]
  );
  const accounts = await Promise.all(active.map(row => balance(row.id)));
  assert.equal(group.cuentas, 4);
  assert.equal(group.cuentas, accounts.length);
  for (const [total, field] of [['pagado','pagado_centavos'],['pendiente','saldo_centavos'],['favor','saldo_favor_centavos']]) {
    assert.equal(group[total], String(accounts.reduce((sum, account) => sum + BigInt(account[field]), 0n)));
  }
  console.log('ok | El grupo concilia una transferencia, refinancia, registra baja y devolución, arquea y asigna un liberado');
  return {leaving,overdue};
}

module.exports = { exerciseFinance };
