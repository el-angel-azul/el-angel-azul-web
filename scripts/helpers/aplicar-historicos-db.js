// Aplica una plantilla conciliable únicamente al pool de una copia PGlite local.
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {previewTables,contrastTables,normalizedDate,cents,sourceAllocations,sourceAccreditation,sourceHistoricalPlan}=require('../previsualizar-historicos');

const ACTOR='importacion_historica_local';
const MEDIOS=new Set(['efectivo','transferencia','tarjeta','mercado_pago','qr','otro']);
const IDENTITY_FIELDS=['pasajero_nombre','pasajero_apellido','pasajero_estado','plan_id','pasajero_numeracion','pasajero_nacimiento'];
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const key=row=>JSON.stringify([row.contrato_codigo,row.pasajero_dni]);

function rejection(message,row,statusCode=409) {
  return Object.assign(new Error(message),{
    code:'EAA_HISTORICAL_IMPORT',statusCode,
    observaciones:[{...(row?{hoja:row.hoja,fila:row.fila}:{}),motivo:message}]
  });
}

function stableId(lote,type,row) {
  const hex=createHash('sha256').update(JSON.stringify([ACTOR,lote,type,row?.hoja??'',row?.fila??0])).digest('hex');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-5${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
}

function validateSource(tables,{crearPasajeros=false,crearPlanesHistoricos=false}={}) {
  if(!tables||['PASAJEROS','VIAJES_GRUPOS','CUOTAS','PAGOS'].some(name=>!Array.isArray(tables[name]))) {
    throw rejection('La aplicación requiere las cuatro tablas de la plantilla histórica.',null,400);
  }
  const preview=previewTables(tables);
  if(preview.estado!=='previsualizado') {
    throw Object.assign(rejection('La plantilla requiere revisión antes de aplicarse.',null,400),{
      observaciones:preview.observaciones
    });
  }
  for(const row of tables.PASAJEROS) {
    if(row.pasajero_tipo_doc.toUpperCase()!=='DNI') throw rejection('Esta aplicación local requiere tipo de documento DNI.',row,400);
    if(row.plan_historico) {
      if(!crearPlanesHistoricos) throw rejection('Los planes históricos requieren habilitar explícitamente su creación local.',row,400);
      if(!sourceHistoricalPlan(row)||!row.total_personalizado||IDENTITY_FIELDS.some(field=>row[field])) {
        throw rejection('El plan histórico requiere metadatos y total explícitos, sin datos de alta de identidad.',row,400);
      }
      historicalSchedule(row,tables);
    }
    if(IDENTITY_FIELDS.some(field=>row[field])) {
      if(!crearPasajeros) throw rejection('Los datos de alta requieren habilitar explícitamente la creación local de pasajeros.',row,400);
      if(row.pasajero_nacimiento&&!normalizedDate(row.pasajero_nacimiento)) {
        throw rejection('La fecha de nacimiento explícita debe ser una fecha civil válida.',row,400);
      }
      if(!validName(row.pasajero_nombre)||
        (row.pasajero_apellido&&!validName(row.pasajero_apellido))||row.pasajero_estado!=='activo'||
        !UUID.test(row.plan_id||'')||row.pasajero_numeracion!=='sin_numeracion'||row.numero_cliente||row.contrato_individual) {
        throw rejection('El alta local requiere nombre, estado activo, plan existente y declaración sin numeración comercial.',row,400);
      }
    }
  }
  for(const row of tables.CUOTAS) {
    if(row.cuota_estado==='en_revision') {
      throw rejection('Las cuotas en revisión requieren resolver su estado antes de importarlas.',row,400);
    }
    if(cents(row.cuota_credito_arrastrado||'0')!==0n) {
      throw rejection('El crédito de revisiones anteriores requiere una conciliación específica.',row,400);
    }
  }
  for(const row of tables.PAGOS) {
    if(!['confirmado','anulado'].includes(row.pago_estado)||!MEDIOS.has(row.pago_medio.toLowerCase().replace(/\s+/g,'_'))) {
      throw rejection('La aplicación admite cobros confirmados o anulados con un medio de pago vigente.',row,400);
    }
    if(row.pago_moneda_recibida||row.pago_importe_recibido||row.pago_cotizacion) {
      throw rejection('Esta aplicación admite pesos argentinos y requiere revisar las conversiones con su Caja original.',row,400);
    }
    if(row.pago_fecha_acreditacion&&!sourceAccreditation(row)?.cuenta) {
      throw rejection('La acreditación requiere identificar la cuenta bancaria y su referencia de extracto.',row,400);
    }
    if(sourceAllocations(row).some(allocation=>allocation.revision)) {
      throw rejection('Las imputaciones de revisiones anteriores requieren una conciliación específica.',row,400);
    }
  }
  return preview;
}

function validName(value) {
  return typeof value==='string'&&value.length>=1&&value.length<=180&&value===value.trim()&&!/[\u0000-\u001f\u007f]/.test(value);
}

function historicalSchedule(row,tables) {
  const metadata=sourceHistoricalPlan(row);
  const quotas=tables.CUOTAS.filter(quota=>key(quota)===key(row))
    .sort((a,b)=>Number(a.cuota_numero)-Number(b.cuota_numero));
  if(!quotas.length||quotas.length>24||quotas.some((quota,index)=>quota.cuota_numero!==String(index+1)||!quota.cuota_concepto)) {
    throw rejection('El plan histórico requiere de una a veinticuatro cuotas consecutivas con concepto explícito.',row,400);
  }
  const decimal=value=>value.replace(',','.');
  const amountText=value=>`${value/100n}.${String(value%100n).padStart(2,'0')}`;
  try {
    return require('../../lib/student-accounts').schedule({moneda:metadata.moneda,total:decimal(row.total_personalizado),
      condiciones:metadata.condiciones,cuotas:quotas.map(quota=>({concepto:quota.cuota_concepto,
        monto:decimal(quota.cuota_monto),vencimiento:normalizedDate(quota.cuota_vencimiento),
        ...(quota.cuota_segundo_vencimiento?{segundoVencimiento:normalizedDate(quota.cuota_segundo_vencimiento),
          recargoSegundo:amountText(cents(quota.cuota_segundo_importe)-cents(quota.cuota_monto))}:{})}))},quotas.length);
  } catch {throw rejection('Las condiciones y el cronograma del plan histórico requieren revisión.',row,400);}
}

async function prepareHistoricalPlan(client,row,tables,lote,{soloLectura=false}={}) {
  if(!row.plan_historico) return null;
  const metadata=sourceHistoricalPlan(row),schedule=historicalSchedule(row,tables);
  const planId=stableId(lote,'plan_historico',row);
  if(soloLectura) {
    const {rows}=await client.query(`select p.plan_pago_id,p.grupo_id,p.viaje_id,c.grupo_id as contrato_grupo,
      c.viaje_id as contrato_viaje,g.viaje_id as grupo_viaje,g.legacy_id as grupo_codigo,v.legacy_id as viaje_codigo,
      a.plan_id,a.plan_version,a.plan_nombre,a.total_centavos::text,a.moneda,a.cronograma,a.condiciones,
      historico.activo as plan_historico_activo
      from pasajeros p join personas pe on pe.id=p.persona_id join contratos c on c.id=p.contrato_id
      join grupos g on g.id=p.grupo_id join viajes v on v.id=p.viaje_id
      join cuentas_pasajeros a on a.pasajero_id=p.id
      join planes_pago historico on historico.id=a.plan_id and historico.contrato_id=c.id
      where c.codigo_contrato=$1 and pe.tipo_documento='DNI' and pe.numero_documento=$2 and a.plan_id=$3`,
      [row.contrato_codigo,row.pasajero_dni,planId]);
    const stored=rows[0];
    if(rows.length!==1||stored.plan_historico_activo!==false||stored.plan_pago_id!==planId||stored.grupo_id!==stored.contrato_grupo||
      stored.viaje_id!==stored.contrato_viaje||stored.grupo_viaje!==stored.viaje_id||
      ![stored.grupo_id,stored.grupo_codigo].includes(row.grupo_codigo)||
      ![stored.viaje_id,stored.viaje_codigo].includes(row.viaje_codigo)||stored.plan_version!==metadata.version||
      stored.plan_nombre!==metadata.nombre||stored.total_centavos!==String(schedule.total)||
      stored.moneda!==metadata.moneda||stored.condiciones!==schedule.conditions||
      !isDeepStrictEqual(stored.cronograma,schedule.rows)) {
      throw rejection('El plan histórico o sus vínculos difieren del snapshot del lote.',row);
    }
    return null;
  }
  const passenger=await resolvePassenger(client,row);
  if(typeof metadata.plan_actual_id!=='string'||passenger.plan_pago_id!==metadata.plan_actual_id.toLowerCase()) {
    throw rejection('El plan asignado difiere del plan actual informado en la fuente histórica.',row);
  }
  if(!(await client.query('select id from planes_pago where id=$1 and contrato_id=$2',
    [passenger.plan_pago_id,passenger.contrato_id])).rows.length) {
    throw rejection('El plan actual no pertenece al contrato del pasajero.',row);
  }
  // El trigger de cuentas valida el plan activo; solo este plan nuevo se
  // habilita dentro de la transacción y se inactiva antes de publicarla.
  await client.query(`insert into planes_pago(id,contrato_id,nombre,cuotas,activo)
    values($1,$2,$3,$4,true)`,[planId,passenger.contrato_id,metadata.nombre,schedule.rows.length]);
  await client.query(`insert into condiciones_planes(plan_id,version,moneda,total_centavos,cronograma,condiciones,actor_username)
    values($1,$2,'ARS',$3,$4::jsonb,$5,$6)`,[planId,metadata.version,String(schedule.total),JSON.stringify(schedule.rows),schedule.conditions,ACTOR]);
  await client.query('update pasajeros set plan_pago_id=$2 where id=$1',[passenger.id,planId]);
  await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
    values('condiciones_plan',$1,'configurar',$2,$3::jsonb)`,[planId,ACTOR,JSON.stringify({origen:ACTOR,
      version:metadata.version,total_centavos:String(schedule.total),cronograma:schedule.rows,condiciones:schedule.conditions})]);
  return {plan_id:planId,fuente:metadata.fuente,referencia:metadata.referencia,version:metadata.version};
}

async function ensurePassenger(client,row,lote,{soloLectura=false}={}) {
  if(!IDENTITY_FIELDS.some(field=>row[field])) return {personas_creadas:0,vinculos_creados:0};
  const {rows:targets}=await client.query(`select c.id as contrato_id,c.grupo_id,c.viaje_id,p.id as plan_id
    from contratos c join grupos g on g.id=c.grupo_id and g.viaje_id=c.viaje_id
    join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto')
    join planes_pago p on p.contrato_id=c.id and p.id=$2 and (p.activo or $5::boolean)
    left join condiciones_planes cp on cp.plan_id=p.id
    where c.codigo_contrato=$1 and ($5::boolean or (c.estado='activo' and cp.plan_id is not null))
      and (g.id::text=$3 or g.legacy_id=$3) and (v.id::text=$4 or v.legacy_id=$4)
    for update of c,p`,[row.contrato_codigo,row.plan_id,row.grupo_codigo,row.viaje_codigo,soloLectura]);
  if(targets.length!==1) throw rejection('El alta requiere contrato, grupo, viaje y plan existentes con vínculos consistentes.',row);
  const target=targets[0];
  const {rows:people}=await client.query(`select id,nombre,apellido,nacimiento::text as nacimiento from personas
    where tipo_documento='DNI' and numero_documento=$1 for update`,[row.pasajero_dni]);
  let person=people[0],created=0;
  if(person&&(person.nombre!==row.pasajero_nombre||(person.apellido||'')!==(row.pasajero_apellido||''))) {
    throw rejection('La identidad existente difiere del nombre o apellido informado. No se modificó la persona.',row);
  }
  if(person&&row.pasajero_nacimiento&&person.nacimiento!==normalizedDate(row.pasajero_nacimiento)) {
    throw rejection('La fecha de nacimiento existente difiere de la informada. No se modificó la persona.',row);
  }
  if(!person) {
    if(soloLectura) throw rejection('La identidad del lote ya no está disponible en la copia.',row);
    const result=await client.query(`insert into personas(id,tipo_documento,numero_documento,nombre,apellido,nacimiento)
      values($1,'DNI',$2,$3,$4,$5) on conflict(tipo_documento,numero_documento) do nothing returning id`,
      [stableId(lote,'persona',row),row.pasajero_dni,row.pasajero_nombre,row.pasajero_apellido||null,row.pasajero_nacimiento?normalizedDate(row.pasajero_nacimiento):null]);
    person=result.rows[0];
    if(!person) throw rejection('La identidad cambió durante el ensayo. Revisá la correspondencia antes de reintentar.',row);
    created=1;
  }
  const {rows:links}=await client.query(`select id,contrato_id,grupo_id,plan_pago_id,estado from pasajeros
    where persona_id=$1 and viaje_id=$2 for update`,[person.id,target.viaje_id]);
  if(links.length) {
    const link=links[0];
    if(link.contrato_id!==target.contrato_id||link.grupo_id!==target.grupo_id||
      link.plan_pago_id!==target.plan_id||link.estado!==row.pasajero_estado) {
      throw rejection('La persona ya tiene un vínculo distinto en ese viaje. No se modificó el pasajero.',row);
    }
    return {personas_creadas:created,vinculos_creados:0};
  }
  if(soloLectura) throw rejection('El vínculo del lote ya no está disponible en la copia.',row);
  await client.query(`insert into pasajeros(id,persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado)
    values($1,$2,$3,$4,$5,$6,$7)`,[stableId(lote,'pasajero',row),person.id,target.viaje_id,
    target.grupo_id,target.contrato_id,target.plan_id,row.pasajero_estado]);
  return {personas_creadas:created,vinculos_creados:1};
}

async function resolvePassenger(client,row) {
  const {rows}=await client.query(`select p.id,p.estado,p.plan_pago_id,p.grupo_id,p.viaje_id,
    c.id as contrato_id,c.estado as contrato_estado,c.grupo_id as contrato_grupo,c.viaje_id as contrato_viaje,
    g.legacy_id as grupo_codigo,g.viaje_id as grupo_viaje,v.legacy_id as viaje_codigo,
    ci.numero as contrato_individual,ce.numero::text as numero_cliente
    from contratos c join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto')
    join pasajeros p on p.contrato_id=c.id join personas pe on pe.id=p.persona_id
    join grupos g on g.id=p.grupo_id
    left join contratos_individuales ci on ci.pasajero_id=p.id
    left join clientes_estudiantiles ce on ce.persona_id=p.persona_id
    where c.codigo_contrato=$1 and pe.tipo_documento='DNI' and pe.numero_documento=$2
    for update of p`,[row.contrato_codigo,row.pasajero_dni]);
  if(rows.length!==1) throw rejection('No se encontró un único pasajero para el contrato y documento de la fila.',row);
  const passenger=rows[0];
  if(passenger.estado!=='activo'||passenger.contrato_estado!=='activo'||!passenger.plan_pago_id) {
    throw rejection('El pasajero requiere aprobación y un plan asignado de un contrato activo.',row);
  }
  if(passenger.grupo_id!==passenger.contrato_grupo||passenger.viaje_id!==passenger.contrato_viaje||
    passenger.grupo_viaje!==passenger.viaje_id||
    ![passenger.grupo_id,passenger.grupo_codigo].includes(row.grupo_codigo)||
    ![passenger.viaje_id,passenger.viaje_codigo].includes(row.viaje_codigo)) {
    throw rejection('La fila no coincide con el grupo y viaje del pasajero y su contrato.',row);
  }
  if(['contrato_individual','numero_cliente'].some(field=>row[field]&&row[field]!==String(passenger[field]??''))) {
    throw rejection('La numeración informada difiere de la identidad registrada en la copia.',row);
  }
  const {rows:[existing]}=await client.query(`select
    exists(select 1 from cuentas_pasajeros where pasajero_id=$1) as cuenta,
    exists(select 1 from pagos_manuales where pasajero_id=$1) as cobros,
    exists(select 1 from bajas_ejecutadas where pasajero_id=$1) as baja`,[passenger.id]);
  if(existing.cuenta||existing.cobros||existing.baja) {
    throw rejection('El pasajero ya tiene historial financiero y requiere conciliación previa.',row);
  }
  return passenger;
}

async function planFor(client,passenger,row,tables) {
  const {rows:[plan]}=await client.query(`select p.id,p.activo,p.cuotas,p.contrato_id,cp.version,cp.moneda,
    cp.total_centavos::text,cp.cronograma,cp.condiciones
    from planes_pago p join condiciones_planes cp on cp.plan_id=p.id
    where p.id=$1 for update of p`,[passenger.plan_pago_id]);
  if(!plan||!plan.activo||plan.contrato_id!==passenger.contrato_id||plan.moneda!=='ARS') {
    throw rejection('El plan asignado necesita condiciones vigentes en pesos del mismo contrato.',row);
  }
  const group=tables.VIAJES_GRUPOS.find(group=>group.grupo_codigo===row.grupo_codigo&&group.viaje_codigo===row.viaje_codigo);
  const quotas=tables.CUOTAS.filter(quota=>key(quota)===key(row));
  if(cents(row.total_personalizado||group.total_viaje)!==BigInt(plan.total_centavos)||
    quotas.length!==Number(plan.cuotas)||quotas.length!==plan.cronograma.length) {
    throw rejection('El total y la cantidad de cuotas deben coincidir con las condiciones del plan asignado.',row);
  }
  for(const quota of quotas) {
    const term=plan.cronograma.find(term=>String(term.numero)===quota.cuota_numero);
    const amount=cents(quota.cuota_monto);
    const secondDate=quota.cuota_segundo_vencimiento?normalizedDate(quota.cuota_segundo_vencimiento):null;
    const secondAmount=quota.cuota_segundo_importe?cents(quota.cuota_segundo_importe):null;
    if(!term||amount!==BigInt(term.monto_centavos)||normalizedDate(quota.cuota_vencimiento)!==term.vencimiento||
      secondDate!==(term.segundo_vencimiento??null)||
      secondAmount!==(term.segundo_vencimiento?BigInt(term.monto_centavos)+BigInt(term.recargo_segundo_centavos??0):null)) {
      throw rejection('El calendario y los segundos importes deben coincidir con las condiciones del plan asignado.',quota);
    }
  }
  return plan;
}

async function assertContrast(client,tables) {
  const report=await contrastTables(tables,client,{moneda:'ARS',tipoDocumento:'DNI'});
  if(report.contraste.estado!=='sin_diferencias') {
    throw rejection('La conciliación posterior detectó diferencias y se revirtió el lote.');
  }
}

async function applyHistoricalTables(pool,tables,{lote,huella,crearPasajeros=false,crearPlanesHistoricos=false}={}) {
  if(typeof crearPasajeros!=='boolean'||typeof crearPlanesHistoricos!=='boolean') throw rejection('La creación local necesita una opción explícita válida.',null,400);
  if(crearPasajeros&&crearPlanesHistoricos) throw rejection('Las altas de pasajeros y los planes históricos requieren ensayos separados.',null,400);
  if(typeof pool?.copiaLocal!=='function'||typeof pool.connect!=='function') {
    throw rejection('La aplicación requiere una copia PGlite local.',null,400);
  }
  if(typeof lote!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(lote)||
    !/^[a-f0-9]{64}$/.test(huella||'')||createHash('sha256').update(JSON.stringify(tables)).digest('hex')!==huella) {
    throw rejection('El lote y la huella de la fuente normalizada deben ser válidos.',null,400);
  }
  const client=await pool.connect();
  let sourceRow;
  try {
    await client.query('BEGIN');
    const batchId=stableId(lote,'lote');
    const {rows:[prior]}=await client.query(`select detalle from eventos_administrativos
      where entidad=$1 and entidad_id=$2 and accion='aplicar' order by id limit 1`,[ACTOR,batchId]);
    if(prior) {
      if(prior.detalle.huella!==huella) throw rejection('El lote ya corresponde a otra fuente normalizada.');
      validateSource(tables,{crearPasajeros,crearPlanesHistoricos});
      if(crearPasajeros) for(const row of tables.PASAJEROS) {
        await ensurePassenger(client,row,lote,{soloLectura:true});
      }
      if(crearPlanesHistoricos) for(const row of tables.PASAJEROS) {
        if(row.plan_historico) {
          const metadata=sourceHistoricalPlan(row),planId=stableId(lote,'plan_historico',row);
          const stored=prior.detalle.planes_historicos?.find(plan=>plan.plan_id===planId);
          if(!isDeepStrictEqual(stored,{plan_id:planId,fuente:metadata.fuente,
            referencia:metadata.referencia,version:metadata.version})) {
            throw rejection('La referencia documental del plan histórico difiere del lote.',row);
          }
        }
        await prepareHistoricalPlan(client,row,tables,lote,{soloLectura:true});
      }
      await assertContrast(client,tables);
      await client.query('COMMIT');
      return {...prior.detalle.resumen,reaplicado:true};
    }
    validateSource(tables,{crearPasajeros,crearPlanesHistoricos});
    const summary={cuentas:0,cuotas:0,cobros:0,imputaciones:0};
    if(crearPasajeros) Object.assign(summary,{personas_creadas:0,vinculos_creados:0});
    if(crearPlanesHistoricos) summary.planes_historicos_creados=0;
    const historicalPlans=[];
    const paymentSummary={acreditaciones:0,anulados:0};
    const quotaIds=new Map(),passengers=new Map();
    for(const row of tables.PASAJEROS) {
      sourceRow=row;
      if(crearPlanesHistoricos) {
        const prepared=await prepareHistoricalPlan(client,row,tables,lote);
        if(prepared) {historicalPlans.push(prepared);summary.planes_historicos_creados++;}
      }
      if(crearPasajeros) {
        const created=await ensurePassenger(client,row,lote);
        summary.personas_creadas+=created.personas_creadas;
        summary.vinculos_creados+=created.vinculos_creados;
      }
      const passenger=await resolvePassenger(client,row);
      const plan=await planFor(client,passenger,row,tables);
      const accountId=stableId(lote,'cuenta',row);
      await client.query(`insert into cuentas_pasajeros(id,pasajero_id,plan_id,contrato_id,plan_version,
        moneda,total_centavos,cronograma,condiciones,actor_username)
        values($1,$2,$3,$4,$5,'ARS',$6,$7::jsonb,$8,$9)`,
        [accountId,passenger.id,plan.id,passenger.contrato_id,plan.version,plan.total_centavos,
          JSON.stringify(plan.cronograma),plan.condiciones,ACTOR]);
      summary.cuentas++;
      passengers.set(key(row),passenger.id);
      for(const quota of tables.CUOTAS.filter(quota=>key(quota)===key(row))) {
        sourceRow=quota;
        const term=plan.cronograma.find(term=>String(term.numero)===quota.cuota_numero);
        const quotaId=stableId(lote,'cuota',quota);
        await client.query(`insert into cuotas_pasajeros(id,cuenta_id,numero,concepto,vencimiento,monto_centavos)
          values($1,$2,$3,$4,$5,$6)`,[quotaId,accountId,term.numero,term.concepto,term.vencimiento,String(term.monto_centavos)]);
        quotaIds.set(JSON.stringify([key(quota),quota.cuota_numero]),quotaId);
        summary.cuotas++;
      }
    }
    // Cada imputación anulada se conserva antes de incorporar los cobros vigentes.
    const payments=[...tables.PAGOS].sort((a,b)=>Number(b.pago_estado==='anulado')-Number(a.pago_estado==='anulado'));
    for(const row of payments) {
      sourceRow=row;
      const paymentId=stableId(lote,'pago',row);
      await client.query(`insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,medio,concepto,referencia,actor_username)
        values($1,$2,$3,$4,$5,'Cobro histórico importado en copia local',$6,$7)`,
        [paymentId,passengers.get(key(row)),normalizedDate(row.pago_fecha),String(cents(row.pago_monto)),
          row.pago_medio.toLowerCase().replace(/\s+/g,'_'),row.pago_referencia||'',ACTOR]);
      summary.cobros++;
      for(const allocation of sourceAllocations(row)) {
        await client.query(`insert into imputaciones_pagos(id,pago_id,cuota_id,monto_centavos,actor_username)
          values($1,$2,$3,$4,$5)`,[stableId(lote,'imputacion:'+allocation.numero,row),paymentId,
          quotaIds.get(JSON.stringify([key(row),allocation.numero])),allocation.monto,ACTOR]);
        summary.imputaciones++;
      }
      const bank=sourceAccreditation(row);
      if(bank) {
        await client.query(`insert into conciliaciones_transferencia
          (pago_id,cuenta,referencia,moneda,monto_centavos,fecha_acreditacion,actor)
          values($1,$2,$3,'ARS',$4,$5,$6)`,[paymentId,bank.cuenta,bank.referencia,
          String(cents(row.pago_monto)),bank.fecha_acreditacion,ACTOR]);
        paymentSummary.acreditaciones++;
      }
      if(row.pago_estado==='anulado') {
        await client.query(`update pagos_manuales set estado='anulado',anulado_por=$2,
          motivo_anulacion='Anulado según la fuente histórica importada en la copia local.' where id=$1`,[paymentId,ACTOR]);
        paymentSummary.anulados++;
      }
    }
    await assertContrast(client,tables);
    for(const plan of historicalPlans) await client.query('update planes_pago set activo=false where id=$1',[plan.plan_id]);
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
      values($1,$2,'aplicar',$1,$3::jsonb)`,[ACTOR,batchId,JSON.stringify({lote,huella,resumen:summary,resumen_cobros:paymentSummary,
        ...(historicalPlans.length?{planes_historicos:historicalPlans}:{})})]);
    await client.query('COMMIT');
    return {...summary,reaplicado:false};
  } catch(error) {
    await client.query('ROLLBACK');
    if(error.code==='EAA_HISTORICAL_IMPORT') throw error;
    throw rejection('La copia rechazó un registro y se revirtió todo el lote.',sourceRow);
  } finally {
    client.release();
  }
}

module.exports={applyHistoricalTables};
