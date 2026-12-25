// Regla del 15 (dueño, 12/2026): si la misma cuota sigue impaga después del segundo día 15, la baja
// correspondería desde el 16. Único lugar del cálculo. Solo lee: no da bajas ni guarda nada.
const accounts = require('./student-accounts');
const delinquency = require('./student-delinquency');
const {personMatches} = require('./search-fold');
const {BENEFIT_DEPARTURE_DATE_SQL} = require('./student-benefits');

// Motivos que frenan la baja; los demás piden que una persona revise el caso.
const OUT = ['liberado','tramite_en_curso','contrato_inactivo','sin_regla','viaje_salido'];

// El primer 15 es el del vencimiento o el siguiente. Pagar el mismo 15 está en término.
function dates(due) {
  const [year,month,day] = due.split('-').map(Number);
  const first = month-1+(day>15?1:0);
  const at = (index,date) => new Date(Date.UTC(year,index,date)).toISOString().slice(0,10);
  return {primer_15:at(first,15),segundo_15:at(first+1,15),baja_desde:at(first+1,16)};
}

// Cuota que define la baja: la primera en llegar a la fecha. Una pagada en parte solo queda
// a revisar, así que no tapa a otra impaga entera que ya cumplió la regla.
function decisiveInstallment(installments,today) {
  const missed = installments.map(row=>({...row,...dates(row.vencimiento),
    pendiente:BigInt(row.monto_centavos)-BigInt(row.imputado_centavos)}))
    .filter(row=>row.pendiente>0n && row.primer_15<today)
    .sort((a,b)=>a.baja_desde.localeCompare(b.baja_desde)||a.numero-b.numero);
  return missed.find(row=>row.baja_desde<=today && BigInt(row.imputado_centavos)===0n) ?? missed[0];
}

async function assess(client,{today=delinquency.todayInCordoba(),q='',contractId=null}={}) {
  const {rows:candidates} = await client.query(`select p.id,per.nombre,per.apellido,co.nombre as colegio,c.codigo_contrato,
      ca.id as cuenta_id,ca.moneda,ca.contrato_id,c.estado as contrato_estado,
      coalesce(salida.fecha_salida::text,${BENEFIT_DEPARTURE_DATE_SQL}) as salida,
      exists(select 1 from asignaciones_liberados a where a.pasajero_id=p.id and a.contrato_id=ca.contrato_id) as liberado,
      (exists(select 1 from solicitudes_baja s where s.pasajero_id=p.id and s.estado in ('pendiente','autorizada'))
        or exists(select 1 from solicitudes_refinanciacion r where r.pasajero_id=p.id and r.estado in ('pendiente','autorizada')
          and not exists(select 1 from cuentas_pasajeros aplicada where aplicada.refinanciacion_id=r.id))) as tramite,
      exists(select 1 from documentos d where d.pasajero_id=p.id and d.tipo_documento='comprobante_pago'
        and d.estado='pendiente' and d.nombre_original is not null) as comprobante
    from cuentas_pasajeros_vigentes ca join pasajeros p on p.id=ca.pasajero_id
    join viajes v on v.id=p.viaje_id and v.categoria in ('estudiantil','mixto')
    join personas per on per.id=p.persona_id join contratos c on c.id=ca.contrato_id
    left join condiciones_contratos_firmados f on f.contrato_id=c.id
    left join contingentes salida on salida.id=p.contingente_id
    left join grupos g on g.id=p.grupo_id left join colegios co on co.id=g.colegio_id
    left join contratos_individuales ci on ci.pasajero_id=p.id left join clientes_estudiantiles ce on ce.persona_id=p.persona_id
    where p.estado='activo' and ($2::uuid is null or p.contrato_id=$2)
      and ($1='' or ${personMatches('$1',{nombre:'per.nombre',apellido:'per.apellido',documento:'per.numero_documento',
        otros:['co.nombre','c.codigo_contrato','ci.numero','ce.numero']})})
      and exists(select 1 from cuotas_pasajeros cuota where cuota.cuenta_id=ca.id and cuota.vencimiento<$3::date
        and cuota.monto_centavos-cuota.credito_arrastrado_centavos > coalesce((
          select sum(ip.monto_centavos) from imputaciones_pagos ip join pagos_manuales pay on pay.id=ip.pago_id
          where ip.cuota_id=cuota.id and pay.estado='confirmado'),0))`,[q,contractId,today]);
  const {quotasByAccount,paidByAccount} = await accounts.loadAccountBalances(client,candidates.map(row=>({id:row.cuenta_id})));
  const {rows:rules} = await client.query(`select contrato_id,min(vigente_desde)::text as desde
    from reglas_mora_contrato where contrato_id=any($1::uuid[]) group by contrato_id`,[[...new Set(candidates.map(row=>row.contrato_id))]]);
  const ruleStart = new Map(rules.map(row=>[row.contrato_id,row.desde]));

  return candidates.flatMap(row=>{
    const installments = quotasByAccount.get(row.cuenta_id)??[];
    const quota = decisiveInstallment(installments,today);
    if (!quota) return [];
    const unallocated = BigInt(paidByAccount.get(row.cuenta_id)??'0')-
      installments.reduce((sum,item)=>sum+BigInt(item.imputado_centavos),0n);
    const overdue = installments.filter(item=>item.vencimiento<today)
      .reduce((sum,item)=>sum+BigInt(item.monto_centavos)-BigInt(item.imputado_centavos),0n);
    const start = ruleStart.get(row.contrato_id);
    const effective = quota.baja_desde>today ? quota.baja_desde : today;
    const motivos = Object.entries({
      liberado:row.liberado, tramite_en_curso:row.tramite, contrato_inactivo:row.contrato_estado!=='activo',
      sin_regla:!start||start>quota.vencimiento, viaje_salido:Boolean(row.salida)&&row.salida<=effective,
      pago_sin_imputar:unallocated>0n, comprobante_sin_revisar:row.comprobante, pago_parcial:BigInt(quota.imputado_centavos)>0n
    }).filter(([,applies])=>applies).map(([reason])=>reason);
    return [{id:row.id,nombre:row.nombre,apellido:row.apellido,colegio:row.colegio,codigo_contrato:row.codigo_contrato,moneda:row.moneda,
      cuota:{numero:quota.numero,concepto:quota.concepto,vencimiento:quota.vencimiento,pendiente_centavos:String(quota.pendiente)},
      primer_15:quota.primer_15,segundo_15:quota.segundo_15,baja_desde:quota.baja_desde,
      vencido_centavos:String(overdue),sin_imputar_centavos:String(unallocated),salida:row.salida,motivos,
      situacion:motivos.some(reason=>OUT.includes(reason))?'afuera':motivos.length?'revisar':quota.baja_desde<=today?'corresponde':'prevista'}];
  }).sort((a,b)=>a.baja_desde.localeCompare(b.baja_desde)||(a.apellido||'').localeCompare(b.apellido||'','es')||
    a.nombre.localeCompare(b.nombre,'es')||a.id.localeCompare(b.id));
}

module.exports = {dates,assess};
