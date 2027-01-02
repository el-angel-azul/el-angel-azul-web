// Recargo por pago fuera de término (migración 0089). Todas las reglas viven en este archivo:
// desde qué día corre, cómo se reparte un cobro tardío y el valor general para cuotas nuevas.
const db = require('./db');
const fail = (message, statusCode = 400) => Object.assign(new Error(message), {statusCode});

// Días en que empezó el plan del pasajero: su inscripción y cada reincorporación. Refinanciar no lo empieza de nuevo.
// Una cuenta importada tiene la fecha de la carga, no la de inscripción: no cuenta.
const enrolledSql = cuenta => `(select (alta.created_at at time zone 'America/Argentina/Cordoba')::date as dia from cuentas_pasajeros alta
  where alta.pasajero_id=${cuenta}.pasajero_id and alta.revision_cuenta<=${cuenta}.revision_cuenta
    and alta.refinanciacion_id is null and alta.actor_username<>'importacion_historica_local')`;
const enrolledLateSql = (vencimiento, cuenta) => `exists(select 1 from ${enrolledSql(cuenta)} alta
  where date_trunc('month',alta.dia)=date_trunc('month',${vencimiento}) and extract(day from alta.dia)>15)`;

// Fecha única de la mora. Primer día en que pagar la cuota lleva recargo y en que, impaga, suspende el viaje: el 16 del mes
// de su vencimiento. Para quien se inscribió ese mes después del 15, el 16 del mes siguiente. De acá salen también la lista
// de bajas previstas y la baja automática. Un vencimiento impreso posterior al 15, primero o segundo, no la mueve.
const startsOnSql = (vencimiento, cuenta) => `(date_trunc('month',${vencimiento}+case when ${enrolledLateSql(vencimiento, cuenta)}
  then interval '1 month' else interval '0' end)::date+15)`;

// Una cuota impaga cuenta como vencida al pasar su vencimiento impreso o desde el 16, lo que ocurra primero.
// Con el mes corrido por la inscripción, recién desde ese 16.
const overdueFromSql = (vencimiento, cuenta) => `(case when ${enrolledLateSql(vencimiento, cuenta)} then ${startsOnSql(vencimiento, cuenta)}
  else least(${vencimiento}+1,date_trunc('month',${vencimiento})::date+15) end)`;

// Último día en que Liberados cuenta la cuota como pagada en término: el vencimiento impreso. Con el mes corrido por la
// inscripción, el día anterior a ese 16.
const benefitDueSql = (vencimiento, cuenta) => `(case when ${enrolledLateSql(vencimiento, cuenta)} then ${startsOnSql(vencimiento, cuenta)}-1
  else ${vencimiento} end)`;

// Segundo vencimiento que se imprime por defecto: el 16, o el día siguiente al primero si vence más tarde.
function secondDue(vencimiento) {
  const second = vencimiento.slice(0, 8) + '16';
  if (second > vencimiento) return second;
  const day = new Date(vencimiento + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

// Desde el 16 la cuota cuesta su importe más el recargo. Un cobro tardío incompleto paga primero el recargo que falta y
// con el resto la cuota: así no queda paga hasta cubrir los dos.
function split(amount, pending, surcharge) {
  const recargo = amount < surcharge ? amount : surcharge;
  const cuota = amount - recargo;
  return cuota > pending ? null : {recargo, cuota};
}

// Lo que falta cobrar del recargo de una cuota si se paga en esa fecha. Una cuota ya pagada no lleva recargo.
function due({corre_desde, pendiente, pactado, cobrado}, fecha) {
  return pendiente > 0n && pactado > cobrado && fecha >= corre_desde ? pactado - cobrado : 0n;
}

async function read(client = db.getPool()) {
  const {rows: [row]} = await client.query('select importe_centavos::text,actor from valor_recargo');
  if (!row) throw fail('Falta el valor del recargo. Aplicá la migración 0089.', 503);
  return row;
}

async function configure(input, actor) {
  const raw = typeof input?.importe === 'string' ? input.importe.trim() : '';
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(raw)) throw fail('Ingresá el recargo en pesos, con hasta dos decimales. Cero significa sin recargo.');
  const [whole, fraction = ''] = raw.split('.');
  const after = {importe_centavos: String(BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0')))};
  const client = await db.getPool().connect();
  try {
    await client.query('BEGIN');
    const {rows: [before]} = await client.query('select importe_centavos::text from valor_recargo for update');
    if (!before) throw fail('Falta el valor del recargo. Aplicá la migración 0089.', 503);
    await client.query('update valor_recargo set importe_centavos=$1,actor=$2', [after.importe_centavos, actor]);
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
      values ('valor_recargo',null,'configurar_recargo',$1,$2::jsonb)`, [actor, JSON.stringify({antes: before, despues: after})]);
    await client.query('COMMIT');
    return {...after, actor};
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {enrolledSql, startsOnSql, overdueFromSql, benefitDueSql, secondDue, split, due, read, configure};
