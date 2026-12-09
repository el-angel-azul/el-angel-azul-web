// Regla de fecha de los cobros cargados por usuarios desde el panel (CR-2, migración 0082).
// La misma regla rige Pagos y Caja: un cobro en un turno abierto lleva la fecha de hoy salvo
// que Administración elija «días atrás» o «fecha futura». No aplica a importaciones ni seeds.
const db = require('./db');
const delinquency = require('./student-delinquency');
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const MODALIDADES = Object.freeze(['solo_hoy', 'dias_atras', 'fecha_futura']);
const shift = (day, days) => {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const display = day => day.split('-').reverse().join('/');

// Si el código se despliega antes que la 0082 (tabla inexistente, 42P01), rige el valor por
// defecto en vez de dejar sin cobros al panel; configurar sí exige la migración.
const DEFAULT_RULE = Object.freeze({modalidad: 'solo_hoy', dias: null, actor: null, actualizada_en: null, migracion_pendiente: true});

async function read(client = db.getPool()) {
  let rows;
  try {
    ({rows} = await client.query(`select modalidad,dias,actor,
      to_char(updated_at at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as actualizada_en from regla_fecha_cobro`));
  } catch (error) {
    if (error?.code === '42P01') return DEFAULT_RULE;
    throw error;
  }
  if (!rows[0]) throw fail('Falta la regla de fecha de cobro. Aplicá la migración 0082.', 503);
  return rows[0];
}

function assertAllowed(rule, fecha, today = delinquency.todayInCordoba()) {
  const from = rule.modalidad === 'dias_atras' ? shift(today, -rule.dias) : today;
  const until = rule.modalidad === 'fecha_futura' ? shift(today, rule.dias) : today;
  if (fecha >= from && fecha <= until) return;
  throw fail(from === until
    ? `La fecha del cobro debe ser la de hoy (${display(today)}).`
    : `La fecha del cobro debe estar entre el ${display(from)} y el ${display(until)}.`);
}

async function configure(input, actor) {
  const {modalidad, dias = null} = input || {};
  const valid = MODALIDADES.includes(modalidad) && (modalidad === 'solo_hoy'
    ? dias === null : Number.isInteger(dias) && dias >= 1 && dias <= 90);
  if (!valid) throw fail('Elegí una modalidad válida: solo hoy, o entre 1 y 90 días atrás o adelante.');
  const client = await db.getPool().connect();
  try {
    await client.query('BEGIN');
    const {rows:[before]} = await client.query('select modalidad,dias from regla_fecha_cobro for update');
    if (!before) throw fail('Falta la regla de fecha de cobro. Aplicá la migración 0082.', 503);
    const after = {modalidad, dias};
    await client.query('update regla_fecha_cobro set modalidad=$1,dias=$2,actor=$3', [modalidad, dias, actor]);
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
      values ('regla_fecha_cobro',null,'configurar_fecha_cobro',$1,$2::jsonb)`, [actor, JSON.stringify({antes:before, despues:after})]);
    await client.query('COMMIT');
    return after;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {MODALIDADES, read, assertAllowed, configure};
