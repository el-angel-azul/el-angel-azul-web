// Baja por mora (dueño, 01/2027): si la misma cuota sigue impaga, la baja corresponde 5 días hábiles
// después del 15 del segundo mes. Único lugar del cálculo. Solo lee: la baja la da automatic-withdrawals.js.
const accounts = require('./student-accounts');
const delinquency = require('./student-delinquency');
const surcharge = require('./installment-surcharge');
const {personMatches} = require('./search-fold');
const {BENEFIT_DEPARTURE_DATE_SQL} = require('./student-benefits');

// Motivos que frenan la baja; los demás piden que una persona revise el caso.
const OUT = ['liberado','tramite_en_curso','contrato_inactivo','viaje_salido','pausada'];

// El primer mes es el de «mora_desde»: el día en que la cuota suspende el viaje y lleva recargo.
// No cuentan sábados, domingos ni los feriados cargados.
function dates(mora_desde,holidays=new Set()) {
  const [year,month] = mora_desde.split('-').map(Number);
  const day = new Date(Date.UTC(year,month,15));
  const segundo_15 = day.toISOString().slice(0,10);
  for (let counted=0; counted<5;) {
    day.setUTCDate(day.getUTCDate()+1);
    if (day.getUTCDay()!==0 && day.getUTCDay()!==6 && !holidays.has(day.toISOString().slice(0,10))) counted++;
  }
  return {mora_desde,segundo_15,baja_desde:day.toISOString().slice(0,10)};
}

// Lo que se debe hoy de una cuota, con el recargo adentro. Lo que ya pagó de recargo también es una parte paga.
function balance(row,terms,today) {
  const pendiente = BigInt(row.monto_centavos)-BigInt(row.imputado_centavos);
  const cobrado = BigInt(row.recargo_cobrado_centavos);
  const pactado = BigInt(terms?.recargo_segundo_centavos??0);
  const recargo = surcharge.due({corre_desde:row.corre_desde,pendiente,pactado,cobrado},today);
  return {...row,pendiente,recargo,a_pagar:pendiente+recargo,parcial:BigInt(row.imputado_centavos)+cobrado>0n};
}

// Cuota que define la baja: la primera en llegar a la fecha. Una pagada en parte, o de un mes anterior a la
// inscripción, solo queda a revisar: no tapa a otra impaga entera que ya cumplió la regla.
function decisiveInstallment(installments,today,holidays) {
  const missed = installments.map(row=>({...row,...dates(row.corre_desde,holidays)}))
    .filter(row=>row.pendiente>0n && row.mora_desde<=today)
    .sort((a,b)=>a.baja_desde.localeCompare(b.baja_desde)||a.numero-b.numero);
  return missed.find(row=>row.baja_desde<=today && !row.parcial && !row.anterior) ?? missed[0];
}

// Un año tiene calendario cuando alguien lo cargó completo: sin él no se sabe qué días son hábiles.
async function calendar(client) {
  const {rows:[row]} = await client.query(`select (select coalesce(array_agg(fecha::text),'{}') from feriados) as fechas,
    (select coalesce(array_agg(anio),'{}') from calendarios_feriados) as anios`);
  return {holidays:new Set(row.fechas),years:new Set(row.anios)};
}

async function assess(client,{today=delinquency.todayInCordoba(),q='',contractId=null,passengerId=null}={}) {
  const {holidays,years} = await calendar(client);
  const {rows:candidates} = await client.query(`select p.id,per.nombre,per.apellido,co.nombre as colegio,c.codigo_contrato,
      ca.id as cuenta_id,ca.moneda,ca.contrato_id,ca.cronograma,c.estado as contrato_estado,
      coalesce(salida.fecha_salida::text,${BENEFIT_DEPARTURE_DATE_SQL}) as salida,
      exists(select 1 from asignaciones_liberados a where a.pasajero_id=p.id and a.contrato_id=ca.contrato_id) as liberado,
      (exists(select 1 from solicitudes_baja s where s.pasajero_id=p.id and s.estado in ('pendiente','autorizada')
          and not exists(select 1 from reincorporaciones vuelta where vuelta.baja_revertida_id=s.id))
        or exists(select 1 from solicitudes_refinanciacion r where r.pasajero_id=p.id and r.estado in ('pendiente','autorizada')
          and not exists(select 1 from cuentas_pasajeros aplicada where aplicada.refinanciacion_id=r.id))) as tramite,
      exists(select 1 from documentos d where d.pasajero_id=p.id and d.tipo_documento='comprobante_pago'
        and d.estado='pendiente' and d.nombre_original is not null) as comprobante,
      (select max(dia)::text from ${surcharge.enrolledSql('ca')} altas) as alta,
      (select jsonb_build_object('hasta',pausa.hasta,'motivo',pausa.motivo,'actor',pausa.actor) from pausas_baja pausa
        where pausa.pasajero_id=p.id and pausa.levantada_en is null and pausa.hasta>=$3::date
        order by pausa.hasta desc limit 1) as pausa
    from cuentas_pasajeros_vigentes ca join pasajeros p on p.id=ca.pasajero_id
    join viajes v on v.id=p.viaje_id and v.categoria in ('estudiantil','mixto')
    join personas per on per.id=p.persona_id join contratos c on c.id=ca.contrato_id
    left join condiciones_contratos_firmados f on f.contrato_id=c.id
    left join contingentes salida on salida.id=p.contingente_id
    left join grupos g on g.id=p.grupo_id left join colegios co on co.id=g.colegio_id
    left join contratos_individuales ci on ci.pasajero_id=p.id left join clientes_estudiantiles ce on ce.persona_id=p.persona_id
    where p.estado='activo' and ($2::uuid is null or p.contrato_id=$2) and ($4::uuid is null or p.id=$4)
      and ($1='' or ${personMatches('$1',{nombre:'per.nombre',apellido:'per.apellido',documento:'per.numero_documento',
        otros:['co.nombre','c.codigo_contrato','ci.numero','ce.numero']})})
      and exists(select 1 from cuotas_pasajeros cuota where cuota.cuenta_id=ca.id and ${surcharge.startsOnSql('cuota.vencimiento','ca')}<=$3::date
        and cuota.monto_centavos-cuota.credito_arrastrado_centavos > coalesce((
          select sum(ip.monto_centavos) from imputaciones_pagos ip join pagos_manuales pay on pay.id=ip.pago_id
          where ip.cuota_id=cuota.id and pay.estado='confirmado'),0))`,[q,contractId,today,passengerId]);
  const {quotasByAccount,paidByAccount} = await accounts.loadAccountBalances(client,candidates.map(row=>({id:row.cuenta_id})));

  return candidates.flatMap(row=>{
    const terms = new Map(row.cronograma.map(item=>[item.numero,item]));
    const installments = (quotasByAccount.get(row.cuenta_id)??[]).map(item=>({
      ...balance(item,terms.get(item.numero),today),anterior:Boolean(row.alta)&&item.vencimiento.slice(0,7)<row.alta.slice(0,7)}));
    const quota = decisiveInstallment(installments,today,holidays);
    if (!quota) return [];
    const unallocated = BigInt(paidByAccount.get(row.cuenta_id)??'0')-
      installments.reduce((sum,item)=>sum+BigInt(item.imputado_centavos),0n);
    const overdue = installments.filter(item=>item.vencida_desde<=today)
      .reduce((sum,item)=>sum+item.a_pagar,0n);
    const effective = quota.baja_desde>today ? quota.baja_desde : today;
    const motivos = Object.entries({
      liberado:row.liberado, tramite_en_curso:row.tramite, contrato_inactivo:row.contrato_estado!=='activo',
      viaje_salido:Boolean(row.salida)&&row.salida<=effective,
      pausada:Boolean(row.pausa)&&row.pausa.hasta>=effective,
      pago_sin_imputar:unallocated>0n, comprobante_sin_revisar:row.comprobante, pago_parcial:quota.parcial,
      cuota_anterior_al_alta:quota.anterior
    }).filter(([,applies])=>applies).map(([reason])=>reason);
    return [{id:row.id,nombre:row.nombre,apellido:row.apellido,colegio:row.colegio,codigo_contrato:row.codigo_contrato,moneda:row.moneda,
      cuota:{id:quota.id,numero:quota.numero,concepto:quota.concepto,vencimiento:quota.vencimiento,a_pagar_centavos:String(quota.a_pagar),recargo_centavos:String(quota.recargo)},
      mora_desde:quota.mora_desde,segundo_15:quota.segundo_15,baja_desde:quota.baja_desde,
      vencido_centavos:String(overdue),sin_imputar_centavos:String(unallocated),salida:row.salida,motivos,pausa:row.pausa,
      sin_calendario:!years.has(Number(quota.baja_desde.slice(0,4))),
      situacion:motivos.some(reason=>OUT.includes(reason))?'afuera':motivos.length?'revisar':quota.baja_desde<=today?'corresponde':'prevista'}];
  }).sort((a,b)=>a.baja_desde.localeCompare(b.baja_desde)||(a.apellido||'').localeCompare(b.apellido||'','es')||
    a.nombre.localeCompare(b.nombre,'es')||a.id.localeCompare(b.id));
}

module.exports = {dates,calendar,assess};
