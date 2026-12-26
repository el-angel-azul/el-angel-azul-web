const surcharge = require('./installment-surcharge');

function todayInCordoba() {
  return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Cordoba',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
}

// Regla anterior: días hábiles por contrato, con las reglas y feriados ya guardados. Solo se lee para juzgar pagos viejos.
function startsSuspension(due, rule, policies = []) {
  const day = new Date(due);
  let calendar = rule;
  let holidays = new Set(calendar.feriados);
  let counted = 0;
  while (counted < rule.dias_habiles) {
    day.setUTCDate(day.getUTCDate()+1);
    const iso = day.toISOString().slice(0,10);
    if (iso > calendar.calendario_hasta) {
      calendar = policies.find(policy=>policy.vigente_desde<=iso && iso<=policy.calendario_hasta);
      if (!calendar) return null;
      holidays = new Set(calendar.feriados);
    }
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6 && !holidays.has(iso)) counted += 1;
  }
  day.setUTCDate(day.getUTCDate()+1);
  return day.toISOString().slice(0,10);
}

async function previousThreshold(client,contractId,due,policiesByContract=new Map()) {
  let policies = policiesByContract.get(contractId);
  if (!policies) {
    policies = (await client.query(`select vigente_desde::text,calendario_hasta::text,dias_habiles,to_jsonb(feriados) as feriados
      from reglas_mora_contrato where contrato_id=$1 order by vigente_desde desc`,[contractId])).rows;
    policiesByContract.set(contractId,policies);
  }
  const rule = policies.find(item=>item.vigente_desde<=due);
  return rule ? startsSuspension(due,rule,policies) : null;
}

// Suspende la cuota que sigue impaga el 16 de su mes. Vale el día en que la familia transfirió.
// Lo que se terminó de pagar antes de «suspension_desde» (migración 0093) conserva la regla que tenía su contrato.
async function status(client,pax,account,installments,today,policiesByContract) {
  if (pax.estado !== 'activo') return {estado:'no_activo'};
  const pending = q=>BigInt(q.pendiente_centavos)>0n;
  const overdue = installments.reduce((total,q)=>surcharge.isOverdue(q.vencimiento,today) ? total+BigInt(q.pendiente_centavos) : total,0n);
  const past = installments.filter(q=>surcharge.isOverdue(q.vencimiento,today));
  let lastMiss = null;
  if (past.length) {
    const [release] = (await client.query(`select hasta_incumplimiento::text,creada_en::text from rehabilitaciones_viaje
      where pasajero_id=$1 order by creada_en desc,id limit 1`,[pax.id])).rows;
    const allocations = (await client.query(`select i.cuota_id,coalesce(p.fecha_transferencia,p.fecha)::text as fecha,i.monto_centavos::text as monto,
        coalesce(p.fecha_transferencia,p.fecha)<(select suspension_desde from valor_recargo) as regla_anterior,
        case when $2::timestamptz is null then false else greatest(i.created_at,p.created_at)>$2::timestamptz end as posterior
      from imputaciones_pagos i join pagos_manuales p on p.id=i.pago_id
      where i.cuota_id=any($1::uuid[]) and p.estado='confirmado'`,[past.map(q=>q.id),release?.creada_en||null])).rows;
    for (const quota of past) {
      const relevant = allocations.filter(row=>row.cuota_id===quota.id);
      const previous = !pending(quota) && relevant.every(row=>row.regla_anterior);
      const threshold = previous ? await previousThreshold(client,account.contrato_id,quota.vencimiento,policiesByContract) : surcharge.startsOn(quota.vencimiento);
      if (!threshold || threshold>today) continue;
      const paidOnTime = relevant.reduce(
        (total,row)=>row.fecha<threshold ? total+BigInt(row.monto) : total,
        BigInt(quota.credito_arrastrado_centavos||0)
      );
      const alreadyReleased = release && threshold<=release.hasta_incumplimiento && !pending(quota) &&
        !relevant.some(row=>row.posterior && row.fecha>=threshold);
      if (!alreadyReleased && paidOnTime<BigInt(quota.monto_centavos) && (!lastMiss || threshold>lastMiss.threshold)) {
        lastMiss={quota,threshold};
      }
    }
  }
  if (lastMiss) return {estado:overdue>0n?'suspendido':'pendiente_rehabilitacion',ultimo_incumplimiento:lastMiss.threshold,
    cuota_incumplimiento:{numero:lastMiss.quota.numero,vencimiento:lastMiss.quota.vencimiento},vencido_centavos:String(overdue)};
  return {estado:overdue>0n?'cuotas_vencidas':'al_dia',vencido_centavos:String(overdue),
    proxima_suspension:installments.filter(pending).map(q=>surcharge.startsOn(q.vencimiento)).filter(day=>day>today).sort()[0]||null};
}

module.exports = {status,todayInCordoba};
