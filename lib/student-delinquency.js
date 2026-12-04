const db = require('./db');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail = (message,statusCode=400) => Object.assign(new Error(message),{statusCode});
const validDate = date => typeof date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  !date.startsWith('0000') && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date;
const RULE_FIELDS = 'vigente_desde::text,calendario_hasta::text,dias_habiles,to_jsonb(feriados) as feriados';

function todayInCordoba() {
  return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Cordoba',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
}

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

async function rules(contractId, client = db.getPool()) {
  if (!UUID.test(contractId)) throw fail('Contrato no válido.');
  return (await client.query(`select ${RULE_FIELDS} from reglas_mora_contrato where contrato_id=$1 order by vigente_desde desc`,[contractId])).rows;
}

async function calendarOverview(contractId) {
  const reglas=await rules(contractId);
  const {rows:dueDates}=await db.getPool().query(`select q.vencimiento::text as vencimiento,
    bool_or(q.monto_centavos>q.credito_arrastrado_centavos+coalesce(aplicado.total,0)) as pendiente
    from cuotas_pasajeros q join cuentas_pasajeros_vigentes c on c.id=q.cuenta_id
    join pasajeros p on p.id=c.pasajero_id
    left join lateral (
      select sum(i.monto_centavos) as total from imputaciones_pagos i
      join pagos_manuales pm on pm.id=i.pago_id and pm.estado='confirmado'
      where i.cuota_id=q.id
    ) aplicado on true
    where c.contrato_id=$1 and p.estado='activo' group by q.vencimiento order by vencimiento`,[contractId]);
  const today=todayInCordoba();
  const uncovered=dueDates.filter(({vencimiento,pendiente})=>{
    if (!pendiente) return false;
    const rule=reglas.find(item=>item.vigente_desde<=vencimiento);
    return !rule || !startsSuspension(vencimiento,rule,reglas);
  });
  return {reglas,ultimo_vencimiento:dueDates.at(-1)?.vencimiento??null,
    ultimo_vencimiento_pendiente:dueDates.findLast(row=>row.pendiente)?.vencimiento??null,
    vencido_mas_antiguo_sin_cobertura:uncovered.find(row=>row.vencimiento<today)?.vencimiento??null,
    proximo_vencimiento_sin_cobertura:uncovered.find(row=>row.vencimiento>=today)?.vencimiento??null};
}

async function configure(contractId, input, actor) {
  const {vigenteDesde,calendarioHasta,diasHabiles,feriados} = input || {};
  if (!UUID.test(contractId) || !validDate(vigenteDesde) || !validDate(calendarioHasta) || calendarioHasta < vigenteDesde ||
      !Number.isInteger(diasHabiles) || diasHabiles < 1 || diasHabiles > 60 ||
      !Array.isArray(feriados) || feriados.length > 300 ||
      feriados.some(day=>!validDate(day)||day<vigenteDesde||day>calendarioHasta)) {
    throw fail('Revisá la vigencia, los días hábiles y las fechas de feriados del calendario.');
  }
  const unique = [...new Set(feriados)].sort();
  const client = await db.getPool().connect();
  try {
    await client.query('BEGIN');
    const accounts=require('./student-accounts');
    const today=todayInCordoba();
    const track=accounts.automaticDelinquencyHistory();
    // Mantener el mismo orden de bloqueo que la confirmación de cuentas.
    const candidates=track ? (await client.query(`select p.id from pasajeros p
      where p.contrato_id=$1 and p.estado='activo' and exists (
        select 1 from cuentas_pasajeros_vigentes a join cuotas_pasajeros q on q.cuenta_id=a.id
        where a.pasajero_id=p.id and q.vencimiento<$2
      ) order by p.id for update of p`,[contractId,today])).rows : [];
    const contract = (await client.query('select id from contratos where id=$1 for update',[contractId])).rows[0];
    if (!contract) throw fail('No encontramos ese contrato.',404);
    const previousRules=await rules(contractId,client);
    const [latest]=previousRules;
    if (latest && vigenteDesde <= latest.vigente_desde) throw fail('La siguiente regla debe comenzar después de la última vigencia.',409);
    const before=new Map();
    const previousPolicies=new Map([[contractId,previousRules]]);
    for(const candidate of candidates) {
      const {mora}=await accounts.summaryWithClient(client,candidate.id,today,{policiesByContract:previousPolicies});
      before.set(candidate.id,mora);
    }
    const result = (await client.query(`insert into reglas_mora_contrato
      (contrato_id,vigente_desde,calendario_hasta,dias_habiles,feriados,actor)
      values($1,$2,$3,$4,$5::date[],$6) returning ${RULE_FIELDS}`,[contractId,vigenteDesde,calendarioHasta,diasHabiles,unique,actor])).rows[0];
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
      values ('contrato',$1,'configurar_mora',$2,$3::jsonb)`,[contractId,actor,JSON.stringify(result)]);
    const updatedPolicies=new Map([[contractId,[result,...previousRules]]]);
    for(const candidate of candidates){
      await accounts.recordDelinquencyTransition(client,candidate.id,today,before.get(candidate.id),{policiesByContract:updatedPolicies});
    }
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function status(client,pax,account,installments,today,policiesByContract) {
  if (pax.estado !== 'activo') return {estado:'no_activo'};
  const contractId=account.contrato_id;
  let policies=policiesByContract?.get(contractId);
  if (!policies) {
    policies=await rules(contractId,client);
    policiesByContract?.set(contractId,policies);
  }
  const overdue = installments.reduce((total,q)=>q.vencimiento<today ? total+BigInt(q.pendiente_centavos) : total,0n);
  if (!policies.length) return {estado:'sin_regla',vencido_centavos:String(overdue),proxima_suspension:null};
  const [release] = (await client.query(`select hasta_incumplimiento::text,creada_en::text from rehabilitaciones_viaje
    where pasajero_id=$1 order by creada_en desc,id limit 1`,[pax.id])).rows;
  const assessments = installments.map(q=>{
    const policy = policies.find(rule=>rule.vigente_desde<=q.vencimiento);
    return {quota:q,policy,threshold:policy?startsSuspension(q.vencimiento,policy,policies):null};
  });
  const matured = assessments.filter(row=>row.threshold && row.threshold<=today);
  let lastMiss = null;
  if (matured.length) {
    const allocations = (await client.query(`select i.cuota_id,p.fecha::text,i.monto_centavos::text as monto,
        case when $2::timestamptz is null then false else greatest(i.created_at,p.created_at)>$2::timestamptz end as posterior
      from imputaciones_pagos i join pagos_manuales p on p.id=i.pago_id
      where i.cuota_id=any($1::uuid[]) and p.estado='confirmado'`,[matured.map(row=>row.quota.id),release?.creada_en||null])).rows;
    for (const {quota,threshold} of matured) {
      const relevant = allocations.filter(row=>row.cuota_id===quota.id);
      const paidOnTime = relevant.reduce(
        (total,row)=>row.fecha<threshold ? total+BigInt(row.monto) : total,
        BigInt(quota.credito_arrastrado_centavos||0)
      );
      const alreadyReleased = release && threshold<=release.hasta_incumplimiento && BigInt(quota.pendiente_centavos)===0n &&
        !relevant.some(row=>row.posterior && row.fecha>=threshold);
      if (!alreadyReleased && paidOnTime<BigInt(quota.monto_centavos) && (!lastMiss || threshold>lastMiss.threshold)) {
        lastMiss={quota,threshold};
      }
    }
  }
  const unpaid = assessments.filter(row=>row.quota.vencimiento<today && BigInt(row.quota.pendiente_centavos)>0n);
  const missing = unpaid.some(row=>row.policy && !row.threshold);
  const withoutRule = unpaid.some(row=>!row.policy);
  const nextSuspension = unpaid.map(row=>row.threshold).filter(day=>day&&day>today).sort()[0] || null;
  if (lastMiss) return {estado:overdue>0n?'suspendido':'pendiente_rehabilitacion',ultimo_incumplimiento:lastMiss.threshold,
    cuota_incumplimiento:{numero:lastMiss.quota.numero,vencimiento:lastMiss.quota.vencimiento},vencido_centavos:String(overdue)};
  return {estado:missing?'calendario_incompleto':withoutRule?'sin_regla':overdue>0n?'cuotas_vencidas':'al_dia',
    vencido_centavos:String(overdue),proxima_suspension:nextSuspension};
}

module.exports = {configure,rules,calendarOverview,status,todayInCordoba,startsSuspension};
