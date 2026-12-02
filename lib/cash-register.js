const db = require('./db');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail = (message, statusCode = 400) => Object.assign(new Error(message), {statusCode});

function id(value) {
  if (typeof value !== 'string' || !UUID.test(value)) throw fail('Identificador de Caja inválido.');
  return value;
}

function currency(value) {
  if (typeof value !== 'string' || !/^[A-Z]{3}$/.test(value)) throw fail('Ingresá un código de moneda de tres letras.');
  return value;
}

function cents(value) {
  if (typeof value !== 'string' || !/^\d{1,9}(?:\.\d{1,2})?$/.test(value)) {
    throw fail('Ingresá un importe sin separador de miles y con hasta dos decimales.');
  }
  const [whole, decimal = ''] = value.split('.');
  return String(BigInt(whole) * 100n + BigInt(decimal.padEnd(2, '0')));
}

function counts(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw fail('Ingresá el efectivo por moneda.');
  const entries = Object.entries(values).sort(([a], [b]) => a.localeCompare(b));
  if (!entries.length || entries.length > 20) throw fail('Indicá entre una y veinte monedas.');
  return Object.fromEntries(entries.map(([code, value]) => [currency(code), cents(value)]));
}

async function transaction(run, readOnly = false) {
  const client = await db.getPool().connect();
  try {
    await client.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function audit(client, sessionId, action, actor, details = {}) {
  await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
    values ('caja',$1,$2,$3,$4::jsonb)`, [sessionId, action, actor, JSON.stringify(details)]);
}

async function lockOpen(client, sessionId) {
  const row = (await client.query('select * from caja_sesiones where id=$1 for update', [id(sessionId)])).rows[0];
  if (!row || row.cerrada_en) throw fail('La caja ya no está abierta. Actualizá la pantalla.',409);
  return row;
}

async function totals(client, session) {
  const payments = (await client.query(`select coalesce(moneda_recibida,moneda) as moneda,medio,sum(coalesce(recibido_centavos,monto_centavos))::text as centavos
    from pagos_manuales where caja_sesion_id=$1 and estado='confirmado' group by coalesce(moneda_recibida,moneda),medio order by 1,2`, [session.id])).rows;
  const expenses = (await client.query(`select id,moneda,monto_centavos::text,concepto,actor,creado_en
    from caja_egresos where sesion_id=$1 order by creado_en desc,id`, [session.id])).rows;
  const expected = new Map(Object.entries(session.inicial).map(([code, amount]) => [code, BigInt(amount)]));
  for (const payment of payments) {
    if (payment.medio === 'efectivo') expected.set(payment.moneda, (expected.get(payment.moneda) || 0n) + BigInt(payment.centavos));
  }
  for (const expense of expenses) {
    expected.set(expense.moneda, (expected.get(expense.moneda) || 0n) - BigInt(expense.monto_centavos));
  }
  return {ingresos:payments, egresos:expenses, esperado:Object.fromEntries(Array.from(expected, ([key, value]) => [key, String(value)]))};
}

async function status() {
  return transaction(async client => {
    const current = (await client.query('select * from caja_sesiones where cerrada_en is null')).rows[0];
    const history = (await client.query('select * from caja_sesiones where cerrada_en is not null order by cerrada_en desc limit 30')).rows;
    return {actual:current ? {...current, ...await totals(client, current)} : null, historial:history};
  }, true);
}

async function open(input, actor) {
  const sessionId = id(input?.id);
  const initial = counts(input.inicial);
  return transaction(async client => {
    const inserted = (await client.query(`insert into caja_sesiones(id,abierta_por,inicial)
      values($1,$2,$3::jsonb) on conflict do nothing returning *`, [sessionId, actor, JSON.stringify(initial)])).rows[0];
    if (!inserted) {
      const existing = (await client.query('select * from caja_sesiones where id=$1', [sessionId])).rows[0];
      if (existing && existing.abierta_por === actor &&
          Object.keys(initial).length === Object.keys(existing.inicial).length &&
          Object.entries(initial).every(([key, value]) => existing.inicial[key] === value)) return existing;
      throw fail('Ya hay una caja abierta o esta solicitud se usó antes.',409);
    }
    await audit(client, sessionId, 'abrir', actor);
    return inserted;
  });
}

async function expense(input, actor) {
  const expenseId = id(input?.id);
  const sessionId = id(input.sesionId);
  const code = currency(input.moneda);
  const amount = cents(input.monto);
  const concept = typeof input.concepto === 'string' ? input.concepto.trim() : '';
  if (amount === '0' || concept.length < 3 || concept.length > 200) throw fail('Ingresá un importe positivo y un concepto de 3 a 200 caracteres.');
  return transaction(async client => {
    const session = await lockOpen(client, sessionId);
    const prior = (await client.query('select *, monto_centavos::text from caja_egresos where id=$1', [expenseId])).rows[0];
    if (prior) {
      if (prior.sesion_id === sessionId && prior.moneda === code && prior.monto_centavos === amount && prior.concepto === concept && prior.actor === actor) return prior;
      throw fail('La solicitud ya corresponde a otro egreso.',409);
    }
    const {esperado} = await totals(client, session);
    if (BigInt(esperado[code] || 0) < BigInt(amount)) throw fail('El egreso supera el efectivo esperado en esa moneda.',409);
    const row = (await client.query(`insert into caja_egresos(id,sesion_id,moneda,monto_centavos,concepto,actor)
      values($1,$2,$3,$4,$5,$6) returning *, monto_centavos::text`, [expenseId, sessionId, code, amount, concept, actor])).rows[0];
    await audit(client, sessionId, 'egreso', actor, {egreso_id:expenseId});
    return row;
  });
}

async function close(input, actor) {
  const sessionId = id(input?.sesionId);
  const counted = counts(input.contado);
  return transaction(async client => {
    const session = (await client.query('select * from caja_sesiones where id=$1 for update', [sessionId])).rows[0];
    if (!session) throw fail('No encontramos la caja.',404);
    if (session.cerrada_en) {
      const old = session.arqueo.contado;
      if (session.cerrada_por === actor && Object.keys(old).length === Object.keys(counted).length &&
          Object.entries(counted).every(([code, amount]) => old[code] === amount)) return session;
      throw fail('La caja ya fue cerrada. Consultá su arqueo.',409);
    }
    const {ingresos, egresos, esperado} = await totals(client, session);
    if (Object.keys(esperado).some(code => !Object.hasOwn(counted, code))) throw fail('Contá el efectivo en todas las monedas de la caja.');
    const diff = Object.fromEntries(Object.entries(counted).map(([code, amount]) => [code, String(BigInt(amount) - BigInt(esperado[code] || 0))]));
    const result = (await client.query(`update caja_sesiones set cerrada_en=now(),cerrada_por=$2,arqueo=$3::jsonb
      where id=$1 returning *`, [sessionId, actor, JSON.stringify({contado:counted, esperado, diferencia:diff, ingresos, egresos})])).rows[0];
    await audit(client, sessionId, 'cerrar', actor);
    return result;
  });
}

module.exports = {status, open, expense, close, lockOpen};
