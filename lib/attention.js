const identifiers = require('./student-identifiers');
// Atención consulta cuentas; nunca cobra, imputa ni cambia condiciones financieras.
const {personMatches} = require('./search-fold');
const db = require('./db');
const accounts = require('./student-accounts');
const {passengerHistory} = require('./payments-ledger');
const {todayInCordoba} = require('./student-delinquency');
const surcharge = require('./installment-surcharge');
const {version} = require('./admin-write');
const fail = (message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const uuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value||'');
const PAGE=40;
function pagination(params){const offset=Number(params.get('offset')||0);if(!Number.isSafeInteger(offset)||offset<0||offset>100000)throw fail('La página no es válida.');return offset;}
async function transaction(run,readOnly=false,pool=db.getPool()){const client=await pool.connect();try{await client.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');const result=await run(client);await client.query('COMMIT');return result;}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}}
async function audit(client,entity,id,action,actor,detail={}){await client.query('insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle) values($1,$2,$3,$4,$5::jsonb)',[entity,id,action,actor,JSON.stringify({origen:'atencion',...detail})]);}
const PAX=`select p.id,p.legacy_id,per.nombre,per.apellido,per.numero_documento as documento,p.estado,p.documentacion_estado,p.ficha_medica_estado,
 co.nombre as colegio,g.curso,g.division,c.id as contrato_id,c.codigo_contrato,coalesce(nullif(ca.plan_nombre,''),pp.nombre) as plan,
 v.destino,v.titulo as viaje,ci.numero as contrato_individual,ce.numero::text as numero_cliente,
 salida.nombre as salida_nombre,salida.fecha_salida::text as salida_fecha,salida.fecha_regreso::text as regreso_fecha,
 (salida.activo and v.estado<>'inactivo') as salida_activa,
 salida.cerrado_at is not null as salida_cerrada
 from pasajeros p join personas per on per.id=p.persona_id
 left join grupos g on g.id=p.grupo_id left join colegios co on co.id=g.colegio_id
 left join contratos c on c.id=p.contrato_id left join planes_pago pp on pp.id=p.plan_pago_id left join cuentas_pasajeros_vigentes ca on ca.pasajero_id=p.id
 left join contratos_individuales ci on ci.pasajero_id=p.id
 left join clientes_estudiantiles ce on ce.persona_id=p.persona_id
 left join contingentes salida on salida.id=p.contingente_id
 join viajes v on v.id=p.viaje_id`;
const PERSON_COLUMNS={nombre:'per.nombre',apellido:'per.apellido',documento:'per.numero_documento',otros:['co.nombre','c.codigo_contrato','ci.numero','ce.numero']};
async function passengers(params) {
 const offset=pagination(params),q=(params.get('q')||'').trim();
 if(q.length>100) throw fail('La búsqueda admite hasta 100 caracteres.');
 const pending=params.get('pendiente')||'',contract=params.get('contrato')||null;
 if((contract&&!uuid(contract))||!['','plan','documentacion','imputacion'].includes(pending)) throw fail('Revisá el filtro de pasajeros.');
 const digits=/^[0-9. -]+$/.test(q)?q.replace(/[^0-9]/g,''):'';
 const rows=(await db.getPool().query(PAX+`
   where v.categoria in ('estudiantil','mixto') and (
     $1='' or ${personMatches('$1',PERSON_COLUMNS)}
     or exists(
       select 1 from pasajero_responsables pr join responsables r on r.id=pr.responsable_id
       where pr.pasajero_id=p.id and (
         ${personMatches('$1',{nombre:'r.nombre',apellido:'r.apellido'})}
         or ($4<>'' and ($4=r.numero_documento or $4=regexp_replace(r.cuil_cuit,'[^0-9]','','g')))
       )
     )
   ) and ($6::uuid is null or p.contrato_id=$6) and (
     $5='' or (p.estado='activo' and (
     ($5='plan' and ca.id is null) or ($5='documentacion' and p.documentacion_estado<>'completa')
     )) or ($5='imputacion' and ca.id is not null
       and not exists(select 1 from bajas_vigentes b where b.pasajero_id=p.id)
       and (select coalesce(sum(pm.monto_centavos),0) from pagos_viaje pm
         where pm.pasajero_id=p.id and pm.moneda=ca.moneda and pm.estado='confirmado')
         - coalesce((select dr.monto_centavos from devoluciones_revertidas dr where dr.pasajero_id=p.id),0)
       > (select coalesce(sum(cq.credito_arrastrado_centavos),0) from cuotas_pasajeros cq where cq.cuenta_id=ca.id)
         + (select coalesce(sum(ip.monto_centavos),0)
            from cuotas_pasajeros cq join imputaciones_pagos ip on ip.cuota_id=cq.id
            join pagos_manuales pm on pm.id=ip.pago_id and pm.estado='confirmado'
            where cq.cuenta_id=ca.id)
     )
   ) order by lower(per.apellido),lower(per.nombre),p.id limit $2 offset $3`,[q,PAGE+1,offset,digits,pending,contract])).rows;
 const selectedContract=contract
   ? rows[0]?.codigo_contrato || (await db.getPool().query(
     "select c.codigo_contrato from contratos c join viajes v on v.id=c.viaje_id where c.id=$1 and v.categoria in ('estudiantil','mixto')",
     [contract]
   )).rows[0]?.codigo_contrato || null
   : null;
 return {rows:rows.slice(0,PAGE),next:rows.length>PAGE?offset+PAGE:null,contrato:selectedContract};
}
const partialApprovalPassengerSql=`select p.id from pasajeros p where p.persona_id=i.persona_id and p.viaje_id=i.viaje_id
       and p.grupo_id=i.grupo_id and p.contrato_id=i.contrato_id
       and p.observaciones='Creado desde ficha de adhesión '||f.id::text||'.'`;
const partialApprovalSql=`f.estado_revision in ('pendiente','revisada','observada') and exists(${partialApprovalPassengerSql})`;
const linkedPassengerSql='p.id=i.pasajero_id and p.persona_id=i.persona_id and p.viaje_id=i.viaje_id';
const inconsistentApprovalSql=`f.estado_revision='aprobada' and not exists(
  select 1 from pasajeros p where ${linkedPassengerSql}
)`;
async function fichas(params){const offset=pagination(params),q=String(params.get('q')||'').trim(),state=params.get('estado')||'';if(q.length>100||!['','pendiente','revisada','observada','aprobada','rechazada','duplicada','aprobacion_parcial','vinculo_inconsistente'].includes(state))throw fail('Revisá los filtros.');
 const rows=(await db.getPool().query(`select f.id,f.pasajero_nombre as nombre,f.pasajero_apellido as apellido,f.pasajero_numero_documento as documento,f.estado_revision as estado,coalesce(co.nombre,i.colegio_texto) as colegio,i.grado as curso,i.division,c.codigo_contrato,f.created_at
 from fichas_adhesion f join inscripciones i on i.id=f.inscripcion_id left join colegios co on co.id=i.colegio_id left join contratos c on c.id=i.contrato_id
 left join contratos_individuales ci on ci.pasajero_id=i.pasajero_id left join clientes_estudiantiles ce on ce.persona_id=i.persona_id
 where ($1='' or ${personMatches('$1',{...PERSON_COLUMNS,nombre:'f.pasajero_nombre',apellido:'f.pasajero_apellido',documento:'f.pasajero_numero_documento'})}) and (
   $2='' or f.estado_revision=$2 or ($2='aprobacion_parcial' and ${partialApprovalSql})
   or ($2='vinculo_inconsistente' and ${inconsistentApprovalSql})
 )
 order by f.created_at desc,f.id limit $3 offset $4`,[q,state,PAGE+1,offset])).rows;
 return {rows:rows.slice(0,PAGE),next:rows.length>PAGE?offset+PAGE:null};}
async function delinquencyQueue(params,{today=todayInCordoba()}={}) {
 const offset = pagination(params), q = (params.get('q') || '').trim();
 if (q.length > 100) throw fail('La búsqueda admite hasta 100 caracteres.');
 const contract=params.get('contrato')||null;
 const filter=params.get('estado')||'';
 if(!['','proxima','suspendido','pendiente_rehabilitacion'].includes(filter)) throw fail('Estado de mora no válido.');
 if(contract&&!uuid(contract)) throw fail('Contrato no válido.');
 const batchSize=20;
 const pageSize=Number(params.get('limite')??batchSize);
 if(!Number.isInteger(pageSize)||pageSize<1||pageSize>batchSize) throw fail('El límite debe ser de 1 a 20 pasajeros.');
 return transaction(async client=>{
  const loadCandidates = async cursor => (await client.query(`select p.id,per.nombre,per.apellido,co.nombre as colegio,c.codigo_contrato,
    to_jsonb(ca) as cuenta,p.contrato_id,
    (select max(s.created_at)::text from atencion_seguimientos s where s.pasajero_id=p.id) as ultimo_seguimiento
    from cuentas_pasajeros_vigentes ca join pasajeros p on p.id=ca.pasajero_id join viajes v on v.id=p.viaje_id
    join personas per on per.id=p.persona_id left join grupos g on g.id=p.grupo_id
    left join colegios co on co.id=g.colegio_id left join contratos c on c.id=p.contrato_id
    left join contratos_individuales ci on ci.pasajero_id=p.id left join clientes_estudiantiles ce on ce.persona_id=p.persona_id
    where p.estado='activo' and v.categoria in ('estudiantil','mixto')
      and ($1='' or ${personMatches('$1',PERSON_COLUMNS)})
      and ($4::uuid is null or p.contrato_id=$4)
      and ($5::uuid is null or (per.apellido is null,coalesce(lower(per.apellido),''),lower(per.nombre),p.id)
        > ($6::text is null,coalesce(lower($6::text),''),lower($7::text),$5::uuid))
      and exists (
        select 1 from cuotas_pasajeros cuota where cuota.cuenta_id=ca.id
        and least(${surcharge.overdueFromSql('cuota.vencimiento','ca')},${surcharge.startsOnSql('cuota.vencimiento','ca')}-$8::int)<=$2::date
        and cuota.monto_centavos-cuota.credito_arrastrado_centavos > coalesce((
          select sum(ip.monto_centavos) from imputaciones_pagos ip join pagos_manuales pay on pay.id=ip.pago_id
          where ip.cuota_id=cuota.id and pay.estado='confirmado' and pay.fecha<${surcharge.overdueFromSql('cuota.vencimiento','ca')}
        ),0)
      )
    order by per.apellido is null,coalesce(lower(per.apellido),''),lower(per.nombre),p.id limit $3`,
    [q,today,batchSize+1,contract,cursor?.id??null,cursor?.apellido??null,cursor?.nombre??null,filter==='proxima'?3:0])).rows;
  const rows = [];
  const policiesByContract = new Map();
  const rowForCandidate=async ({cuenta,contrato_id,...candidate},cuotas,pagado)=>{
   const account = await accounts.summaryWithClient(client,candidate.id,today,{policiesByContract,precarga:{
    pasajero:{id:candidate.id,contrato_id,estado:'activo'},cuenta,cuotas,pagado
   }});
   // El aviso de los próximos 3 días incluye la cuota que todavía no venció.
   const overdue = account.cuotas.filter(quota=>quota.estado==='vencida'||(filter==='proxima'&&quota.estado==='pendiente'&&
    quota.corre_desde===account.mora?.proxima_suspension));
   const debt = overdue.reduce((sum,quota)=>sum+BigInt(quota.pendiente_centavos),0n);
   const owed = overdue.reduce((sum,quota)=>sum+BigInt(quota.a_pagar_centavos),0n);
   if (debt===0n && account.mora?.estado!=='pendiente_rehabilitacion') return null;
   const oldest=overdue.sort((a,b)=>a.vencimiento.localeCompare(b.vencimiento)||a.numero-b.numero)[0];
   return {...candidate,estado_mora:account.mora.estado,cuotas_vencidas:overdue.length,moneda:account.cuenta.moneda,
    cuota_vencida_mas_antigua:oldest?{
     primero:oldest.vencimiento,
     segundo:oldest.segundo_vencimiento||null,
     segundo_importe_centavos:oldest.segundo_importe_centavos||null
    }:null,
    proxima_suspension:account.mora.proxima_suspension||null,
    ultimo_incumplimiento:account.mora.ultimo_incumplimiento||null,
    vencido_centavos:String(debt),a_pagar_centavos:String(owed),recargo_centavos:String(owed-debt),sin_imputar_centavos:account.sin_imputar_centavos};
  };
  const matches=row=>{
   if(filter!=='proxima') return row.estado_mora===filter;
   const days=(Date.parse(row.proxima_suspension)-Date.parse(today))/86_400_000;
   return days>=1&&days<=3;
  };
  let cursor=null;
  let skipped=0;
  while(true) {
   const candidates=await loadCandidates(cursor);
   if(!candidates.length) return {rows,next:null,hoy:today};
   const batch=candidates.slice(0,batchSize);
   const {quotasByAccount,paidByAccount}=await accounts.loadAccountBalances(client,batch.map(row=>row.cuenta));
   for(const candidate of batch) {
    const accountId=candidate.cuenta.id;
    const row=await rowForCandidate(candidate,quotasByAccount.get(accountId)??[],paidByAccount.get(accountId)??'0');
    if(!row || (filter&&!matches(row))) continue;
    if(skipped<offset) { skipped++; continue; }
    if(rows.length===pageSize) return {rows,next:offset+pageSize,hoy:today};
    rows.push(row);
   }
   const more=candidates.length>batchSize;
   if(!more) return {rows,next:null,hoy:today};
   cursor=candidates[batchSize-1];
  }
 },true);
}
async function plannedWithdrawals(params,{today=todayInCordoba()}={}) {
 const offset=pagination(params),q=(params.get('q')||'').trim(),contractId=params.get('contrato')||null;
 if(q.length>100) throw fail('La búsqueda admite hasta 100 caracteres.');
 if(contractId&&!uuid(contractId)) throw fail('Contrato no válido.');
 const all=await transaction(client=>require('./student-planned-withdrawals').assess(client,{today,q,contractId}),true);
 const resumen={corresponde:0,prevista:0,revisar:0,afuera:0};
 for(const row of all) resumen[row.situacion]++;
 return {rows:all.slice(offset,offset+PAGE),next:all.length>offset+PAGE?offset+PAGE:null,hoy:today,resumen,
  automatica:await require('./automatic-withdrawals').status(today)};
}
async function overview(){const row=(await db.getPool().query(`select
 (select count(*)::int from atencion_recordatorios where completado_en is null
  and recordar_el<=(now() at time zone 'America/Argentina/Cordoba')::date) as recordatorios_hoy,
 (select count(*)::int from fichas_adhesion where estado_revision='pendiente') as pendientes,
 (select count(*)::int from fichas_adhesion where estado_revision='revisada') as revisadas,
 (select count(*)::int from fichas_adhesion where estado_revision='observada') as observadas,
 (select count(*)::int from fichas_adhesion f join inscripciones i on i.id=f.inscripcion_id
  where ${partialApprovalSql}) as aprobaciones_incompletas,
 (select count(*)::int from fichas_adhesion f join inscripciones i on i.id=f.inscripcion_id
  where ${inconsistentApprovalSql}) as vinculos_inconsistentes,
 (select count(*)::int from pasajeros p join viajes v on v.id=p.viaje_id where v.categoria in ('estudiantil','mixto')) as pasajeros,
 (select count(*)::int from contratos c join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto')
   left join condiciones_contratos_firmados f on f.contrato_id=c.id
   where ${DUE_BENEFIT_CONTROL_SQL}) as controles_liberados_pendientes,
 (select count(distinct c.pasajero_id)::int from cuotas_pasajeros q join cuentas_pasajeros_vigentes c on c.id=q.cuenta_id join pasajeros p on p.id=c.pasajero_id join viajes v on v.id=p.viaje_id
 where p.estado='activo' and v.categoria in ('estudiantil','mixto') and ${surcharge.overdueFromSql('q.vencimiento','c')}<=(now() at time zone 'America/Argentina/Cordoba')::date and q.monto_centavos-q.credito_arrastrado_centavos > coalesce((select sum(ip.monto_centavos) from imputaciones_pagos ip join pagos_manuales pm on pm.id=ip.pago_id where ip.cuota_id=q.id and pm.estado='confirmado'),0)) as cuentas_con_vencidas`)).rows[0];
 const alertas_mora=accounts.automaticDelinquencyHistory() ? (await db.getPool().query(`
   select p.id,per.nombre,per.apellido,h.estado,h.observado_el::text,
     h.datos->>'ultimo_incumplimiento' as ultimo_incumplimiento
   from pasajeros p join personas per on per.id=p.persona_id
   join viajes v on v.id=p.viaje_id and v.categoria in ('estudiantil','mixto')
   join lateral (
     select estado,datos,observado_el,id from historial_estados_mora
     where pasajero_id=p.id order by id desc limit 1
   ) h on true
   where p.estado='activo' and h.estado in ('suspendido','pendiente_rehabilitacion')
   order by h.id desc,p.id limit 5`)).rows : [];
 return {...row,alertas_mora};
}
async function rawFicha(client,id,lock=false){if(!uuid(id))throw fail('Ficha no válida.');const row=(await client.query(`select f.*,f.pasajero_nacimiento::text as pasajero_nacimiento,i.updated_at::text as inscripcion_revision,i.persona_id,i.viaje_id,i.grupo_id,i.contrato_id,i.plan_pago_id,i.pasajero_id,i.colegio_id,i.grado,i.division,i.origen,i.estado as inscripcion_estado,
 case when f.estado_revision in ('pendiente','revisada','observada') then (${partialApprovalPassengerSql}) end as pasajero_aprobacion_parcial,
 (${inconsistentApprovalSql}) as vinculo_inconsistente
 from fichas_adhesion f join inscripciones i on i.id=f.inscripcion_id where f.id=$1`+(lock?' for update of f,i':''),[id])).rows[0];if(!row)throw fail('No encontramos esa ficha.',404);return row;}
function identityDifferences(ficha,person) {
 return [
  ...(person.nombre!==ficha.pasajero_nombre?['nombre']:[]),
  ...(person.apellido!==ficha.pasajero_apellido?['apellido']:[]),
  ...(person.nacimiento&&ficha.pasajero_nacimiento&&person.nacimiento!==ficha.pasajero_nacimiento?['nacimiento']:[])
 ];
}

function fichaReviewVersion(row) {
 // El envío del correo también actualiza updated_at. La revisión se
 // protege con los datos de la ficha y la versión de la inscripción.
 const {email_estado,email_enviado_at,email_error,updated_at,...review}=row;
 return version(review);
}

async function canAmendIdentity(client,ficha,person) {
 if(person.tipo_documento!==ficha.pasajero_tipo_documento||person.numero_documento!==ficha.pasajero_numero_documento) return false;
 const {rows:[result]}=await client.query(`select
   exists (
     select 1 from inscripciones i join fichas_adhesion f on f.inscripcion_id=i.id
     join eventos_administrativos e on e.entidad='ficha_adhesion' and e.entidad_id=f.id and e.accion='rechazada'
     where i.persona_id=$1 and i.viaje_id=$2 and i.estado='cancelada' and f.estado_revision='rechazada'
       and f.pasajero_nombre=$4 and f.pasajero_apellido=$5
       and f.pasajero_nacimiento is not distinct from $6::date
   )
   and not exists(select 1 from pasajeros where persona_id=$1)
   and not exists(select 1 from portal_identidades where persona_id=$1)
   and not exists(select 1 from clientes_estudiantiles where persona_id=$1)
   and not exists (
     select 1 from inscripciones where persona_id=$1 and id<>$3 and estado not in ('cancelada','duplicada')
   ) as permitida`,[ficha.persona_id,ficha.viaje_id,ficha.inscripcion_id,person.nombre,person.apellido,person.nacimiento]);
 return result.permitida;
}

async function ficha(id){const raw=await rawFicha(db.getPool(),id);const {firma_storage_path,firma_bucket,...data}=raw;const plan=(await accounts.plans()).find(p=>p.id===raw.plan_pago_id)||null;
 const assignment=(await db.getPool().query(`select co.nombre as colegio,g.curso,g.division,g.estado as grupo_estado,c.codigo_contrato,c.estado as contrato_estado,v.destino,d.fecha_limite_pago::text
 from grupos g join colegios co on co.id=g.colegio_id join contratos c on c.grupo_id=g.id join viajes v on v.id=g.viaje_id
 left join datos_contrato_grupal d on d.contrato_id=c.id where g.id=$1 and c.id=$2`,[raw.grupo_id,raw.contrato_id])).rows[0]||null;
 const {rows:otrosEnvios}=await db.getPool().query(`
  select f.id,f.estado_revision,f.created_at from fichas_adhesion f
  join inscripciones i on i.id=f.inscripcion_id
  where i.persona_id=$1 and i.viaje_id=$2 and f.id<>$3
  order by f.created_at desc,f.id limit 20`,[raw.persona_id,raw.viaje_id,id]);
 const {rows:[person]}=await db.getPool().query(
   'select nombre,apellido,nacimiento::text,tipo_documento,numero_documento from personas where id=$1',[raw.persona_id]);
 const campos=identityDifferences(raw,person);
 const identidad=campos.length?{
   nombre:person.nombre,apellido:person.apellido,nacimiento:person.nacimiento,campos,
   puedeCorregir:await canAmendIdentity(db.getPool(),raw,person)
 }:null;
 return {ficha:data,version:fichaReviewVersion(raw),firmada:!!firma_storage_path,plan,asignacion:assignment,identidad,
   otrosEnvios,pdf:'/api/admin/fichas/'+id+'/pdf'};}
async function findPassenger(client,id) {
 if(!uuid(id))throw fail('Pasajero no válido.');
 const row=(await client.query(PAX+" where p.id=$1 and v.categoria in ('estudiantil','mixto')",[id])).rows[0];
 if(!row)throw fail('No encontramos ese pasajero.',404);
 return row;
}
async function booklet(id) {
 return transaction(async client=>{
  const passenger=await findPassenger(client,id);
  const account=await accounts.summaryWithClient(client,id);
  if(!account.cuenta)throw fail('La chequera todavía no está disponible.',404);
  return require('./installment-booklet').generate(passenger,account);
 },true);
}
async function accountExport(id) {
 return transaction(async client=>{
  const passenger=await findPassenger(client,id);
  const account=await accounts.summaryWithClient(client,id,todayInCordoba());
  if(!account.cuenta) throw fail('La cuenta todavía no está confirmada.',404);
  const payments=await passengerHistory(client,id,null,0,{includeAnnulment:true});
  const carriedPayments=new Set(account.cuenta.revision_cuenta>1
   ? (await client.query('select pago_id from pagos_arrastrados_refinanciacion where cuenta_id=$1',
      [account.cuenta.id])).rows.map(row=>row.pago_id) : []);
  const liquidation=account.baja?(await client.query(`select b.solicitud_id,b.ejecutada_en,
    b.ejecutada_por,l.revision,l.cobrado_centavos::text,l.retencion_centavos::text,l.valor_viaje_centavos::text,l.devolucion_centavos::text,
    d.creado_en as devolucion_fecha,d.medio as devolucion_medio,
    d.referencia as devolucion_referencia,d.actor as devolucion_actor
    from bajas_vigentes b left join liquidaciones_baja l on l.id=b.liquidacion_id
    left join caja_devoluciones d on d.solicitud_id=b.solicitud_id
    where b.pasajero_id=$1`,[id])).rows[0]:null;
  return {
   contrato_grupal:passenger.codigo_contrato,contrato_individual:passenger.contrato_individual,
   cuenta:account,liquidacion:liquidation||null,
   pagos:payments.map(({id,fecha,medio,concepto,moneda,monto_centavos,estado,referencia,motivo_anulacion,anulado_por,anulado_en,moneda_recibida,recibido_centavos,cotizacion_micros,acreditacion,fecha_transferencia,recargo_centavos})=>({
    id,fecha,medio,concepto,moneda,monto_centavos,estado,referencia,
    ...(estado==='anulado'?{motivo_anulacion,anulado_por,anulado_en}:{}),
    ...(moneda_recibida?{moneda_recibida,recibido_centavos,cotizacion_micros}:{}),
    ...(medio==='transferencia'?{acreditacion,fecha_transferencia}:{}),
    recargo_centavos,arrastrado:carriedPayments.has(id)
   }))
  };
 },true);
}
async function passenger(id,params=new URLSearchParams()){const offset=pagination(params);return transaction(async client=>{const row=await findPassenger(client,id);
 const {rows:[profile]}=await client.query(`select per.tipo_documento,per.nacimiento::text,per.telefono,per.email,
   p.observaciones,v.nivel,g.pasajeros_esperados from pasajeros p join personas per on per.id=p.persona_id
   join viajes v on v.id=p.viaje_id left join grupos g on g.id=p.grupo_id where p.id=$1`,[id]);
 const tutors=(await client.query(`select r.nombre,r.apellido,r.tipo_documento,r.numero_documento,r.telefono,r.email,r.cuil_cuit,pr.vinculo,pr.es_principal from pasajero_responsables pr join responsables r on r.id=pr.responsable_id where pr.pasajero_id=$1 order by pr.es_principal desc,r.id`,[id])).rows;
 const account=await accounts.summaryWithClient(client,id,todayInCordoba());
 const limit=100;
 const payments=await passengerHistory(client,id,limit+1,offset,{includeAnnulment:true});
 const {rows:rehabilitaciones}=await client.query(`select id,creada_en,hasta_incumplimiento::text,actor,motivo,
   cuota_incumplimiento_numero,cuota_incumplimiento_vencimiento::text
   from rehabilitaciones_viaje where pasajero_id=$1 order by creada_en desc,id desc`,[id]);
 const {rows:estados_mora}=await client.query(`select estado,observado_el::text,datos from historial_estados_mora
   where pasajero_id=$1 order by id desc limit 50`,[id]);
 const liberados=(await client.query(`select a.cupo,a.referencia,a.asignada_en,c.codigo_contrato
   from asignaciones_liberados a join contratos c on c.id=a.contrato_id where a.pasajero_id=$1
   order by a.asignada_en desc`,[id])).rows;
 const fichas=(await client.query(`select f.id,f.estado_revision,i.origen,f.created_at
   from fichas_adhesion f join inscripciones i on i.id=f.inscripcion_id
   join pasajeros p on ${linkedPassengerSql}
   where p.id=$1 order by f.created_at desc,f.id limit 20`,[id])).rows;
 return {pasajero:{...row,...profile},liberados,rehabilitaciones,estados_mora,tutores:tutors,cuenta:account,pagos:payments.slice(0,limit),pagosLimite:limit,pagosSiguiente:payments.length>limit?offset+limit:null,fichas};},true);}
async function target(client,kind,id){if(!uuid(id)||!['fichas','pasajeros'].includes(kind))throw fail('Registro no válido.');if(kind==='fichas')await rawFicha(client,id);else {const row=(await client.query("select p.id from pasajeros p join viajes v on v.id=p.viaje_id where p.id=$1 and v.categoria in ('estudiantil','mixto')",[id])).rows[0];if(!row)throw fail('No encontramos ese pasajero.',404);}}
async function notes(kind,id,params){await target(db.getPool(),kind,id);const offset=pagination(params);const field=kind==='fichas'?'ficha_id':'pasajero_id';const rows=(await db.getPool().query(`select id,texto,actor_username,canal,created_at from atencion_seguimientos where ${field}=$1 order by created_at desc,id limit $2 offset $3`,[id,PAGE+1,offset])).rows;
 // El seguimiento de la ficha acompaña al pasajero aprobado sin duplicar notas.
 const linked=kind==='pasajeros'?(await db.getPool().query(`select f.id from fichas_adhesion f join inscripciones i on i.id=f.inscripcion_id
   join pasajeros p on ${linkedPassengerSql} where p.id=$1 order by f.created_at desc`,[id])).rows.map(r=>r.id):[];
 return {rows:rows.slice(0,PAGE),next:rows.length>PAGE?offset+PAGE:null,fichas:linked};}
async function addNote(kind,id,input,actor) {
 if(!uuid(input.id)||typeof input.texto!=='string'||!input.texto.trim()||input.texto.trim().length>4000) {
  throw fail('Escribí una nota presencial de hasta 4.000 caracteres.');
 }
 const reminder=input.recordarEl??'';
 if(typeof reminder!=='string'||(reminder && (!/^\d{4}-\d{2}-\d{2}$/.test(reminder)||
    !Number.isFinite(Date.parse(reminder))||new Date(reminder).toISOString().slice(0,10)!==reminder||
    reminder.startsWith('0000')))) throw fail('Elegí una fecha válida para el recordatorio.');
 const text=input.texto.trim(),field=kind==='fichas'?'ficha_id':'pasajero_id';
 return transaction(async client=>{
  await target(client,kind,id);
  const {rows:[inserted]}=await client.query(
   `insert into atencion_seguimientos(id,${field},texto,actor_username)
    values($1,$2,$3,$4) on conflict(id) do nothing returning *`,[input.id,id,text,actor]);
  const row=inserted||(await client.query('select * from atencion_seguimientos where id=$1',[input.id])).rows[0];
  if(row[field]!==id||row.texto!==text||row.actor_username!==actor) {
   throw fail('Ese identificador ya corresponde a otra nota.',409);
  }
  if(inserted) {
   if(reminder) {
    if(reminder<todayInCordoba()) throw fail('Elegí hoy o una fecha posterior para el recordatorio.');
    await client.query('insert into atencion_recordatorios(nota_id,recordar_el) values($1,$2)',[row.id,reminder]);
   }
   await audit(client,'seguimiento_atencion',row.id,'anotar',actor,reminder?{recordar_el:reminder}:{});
  } else {
   const {rows:[existing]}=await client.query(
    'select recordar_el::text from atencion_recordatorios where nota_id=$1',[row.id]);
   if((existing?.recordar_el||'')!==reminder) throw fail('La nota ya se guardó con otro recordatorio.',409);
  }
  return {creada:!!inserted,nota:row};
 });
}

async function reminders(params) {
 const offset=pagination(params),state=params.get('estado')||'pendientes';
 if(!['pendientes','realizados'].includes(state)) throw fail('Elegí un estado de recordatorio válido.');
 const completed=state==='realizados';
 const due=params.get('plazo')||'';
 if(due && (due!=='hoy'||completed)) throw fail('Elegí un plazo de recordatorio válido.');
 const today=todayInCordoba();
 const {rows}=await db.getPool().query(`select r.nota_id,r.recordar_el::text,n.texto,n.actor_username,
   r.completado_en,r.completado_por,
   n.pasajero_id,n.ficha_id,coalesce(concat_ws(', ',p.apellido,p.nombre), '') as pasajero,
   f.pasajero_apellido,f.pasajero_nombre
   from atencion_recordatorios r join atencion_seguimientos n on n.id=r.nota_id
   left join pasajeros a on a.id=n.pasajero_id left join personas p on p.id=a.persona_id
   left join fichas_adhesion f on f.id=n.ficha_id
   where r.completado_en is ${completed?'not null':'null'}
     and ($3::date is null or r.recordar_el<=$3::date)
   order by ${completed?'r.completado_en desc':'r.recordar_el'},r.nota_id limit $1 offset $2`,[PAGE+1,offset,due?today:null]);
 return {rows:rows.slice(0,PAGE),next:rows.length>PAGE?offset+PAGE:null,hoy:today};
}

async function completeReminder(id,actor) {
 if(!uuid(id)) throw fail('Recordatorio no válido.');
 return transaction(async client=>{
  const {rows:[updated]}=await client.query(`update atencion_recordatorios
   set completado_en=now(),completado_por=$2 where nota_id=$1 and completado_en is null
   returning nota_id`,[id,actor]);
  if(updated) await audit(client,'seguimiento_atencion',id,'completar_recordatorio',actor);
  else if(!(await client.query('select 1 from atencion_recordatorios where nota_id=$1',[id])).rowCount) {
   throw fail('No encontramos ese recordatorio.',404);
  }
  return {completado:!!updated};
 });
}
async function review(id,input,actor,{canCorrectIdentity=false}={}){if(!['revisada','observada','aprobada','rechazada'].includes(input.estado))throw fail('Elegí un resultado de revisión válido.');
 return transaction(async client=>{const f=await rawFicha(client,id,true);if(fichaReviewVersion(f)!==input.version)throw fail('La ficha cambió en otra sesión. Volvé a abrirla antes de guardar.',409);
 if(['aprobada','rechazada','duplicada'].includes(f.estado_revision)||['cancelada','duplicada'].includes(f.inscripcion_estado))throw fail('Esta ficha ya está resuelta. Su historial no se reemplaza.',409);
 const note=typeof input.nota==='string'?input.nota.trim():'';if(note.length>4000||['observada','rechazada'].includes(input.estado)&&!note)throw fail('Anotá qué hay que revisar con la familia (hasta 4.000 caracteres).');
 if(input.estado==='rechazada') {
  if(f.estado_revision!=='observada') throw fail('Primero dejá la ficha observada con el detalle que debe corregir la familia.',409);
  await client.query('select id from personas where id=$1 for update',[f.persona_id]);
  const attached=await client.query('select 1 from pasajeros where persona_id=$1 and viaje_id=$2',[f.persona_id,f.viaje_id]);
  if(f.pasajero_id||attached.rows.length) throw fail('La ficha tiene un pasajero registrado. Revisá su vínculo y su cuenta antes de habilitar otro envío.',409);
  await client.query("update inscripciones set estado='cancelada' where id=$1",[f.inscripcion_id]);
 }
 let paxId=null;
 let numbering=null;
 if(input.estado==='aprobada'){
 if(input.familiaConfirmo!==true)throw fail('Confirmá la revisión de los datos y del plan con la familia.');
 if(!f.acepta_condiciones||!f.firma_storage_path||!f.grupo_id||!f.contrato_id||!f.plan_pago_id)throw fail('Faltan la firma, el grupo, el contrato o el plan de la ficha.');
 const assignment=(await client.query(`select c.id,c.codigo_contrato from contratos c join grupos g on g.id=c.grupo_id join colegios co on co.id=g.colegio_id join viajes v on v.id=c.viaje_id
 where c.id=$1 and g.id=$2 and c.viaje_id=$3 and g.viaje_id=$3 and g.colegio_id=$4 and regexp_replace(g.curso,'\\D','','g')=regexp_replace($5,'\\D','','g') and upper(g.division)=upper($6)
 and c.estado='activo' and g.estado='activo' and co.activo and v.estado='activo' for share of c,g,co,v`,[f.contrato_id,f.grupo_id,f.viaje_id,f.colegio_id,f.grado,f.division])).rows[0];
 if(!assignment)throw fail('El colegio, grupo, contrato y viaje deben estar activos y coincidir con la ficha.');
 const per=(await client.query('select id,nombre,apellido,nacimiento::text,tipo_documento,numero_documento from personas where id=$1 for update',[f.persona_id])).rows[0];
 if(per.tipo_documento!==f.pasajero_tipo_documento||per.numero_documento!==f.pasajero_numero_documento) {
  throw fail('El documento actual difiere de la ficha firmada. Revisalo con Administración antes de aprobar.',409);
 }
 const campos=identityDifferences(f,per);
 if(campos.length) {
  if(!canCorrectIdentity||input.identidadConfirmada!==true||!(await canAmendIdentity(client,f,per))) {
   throw fail('Los datos de identidad difieren de la ficha firmada. Revisalos con Administración antes de aprobar.',409);
  }
  await client.query('update personas set nombre=$2,apellido=$3,nacimiento=$4 where id=$1',
   [per.id,f.pasajero_nombre,f.pasajero_apellido,campos.includes('nacimiento')?f.pasajero_nacimiento:per.nacimiento]);
  await audit(client,'ficha_adhesion',id,'rectificar_identidad',actor,{campos});
 }
 const old=(await client.query('select grupo_id,contrato_id,observaciones from pasajeros where persona_id=$1 and viaje_id=$2',[f.persona_id,f.viaje_id])).rows[0];
 if(old){
  const partial=old.grupo_id===f.grupo_id && old.contrato_id===f.contrato_id &&
    old.observaciones===`Creado desde ficha de adhesión ${id}.`;
  throw fail(partial ? 'Esta ficha tiene un pasajero guardado por una aprobación anterior. Pedile a Administración que revise ese registro y su cuenta.' :
    'El pasajero ya existe para este viaje. Revisá la posible duplicación.',409);
 }
 paxId=(await client.query(`insert into pasajeros(legacy_id,persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado) values($1,$2,$3,$4,$5,$6,'activo') returning id`,[(f.pasajero_tipo_documento==='DNI'?'':f.pasajero_tipo_documento+':')+f.pasajero_numero_documento+'::'+f.viaje_id,f.persona_id,f.viaje_id,f.grupo_id,f.contrato_id,f.plan_pago_id])).rows[0].id;
 const tutor=(await client.query(`insert into responsables(nombre,apellido,tipo_documento,numero_documento,telefono,email,cuil_cuit)
 values($1,$2,$3,$4,$5,$6,$7) on conflict(tipo_documento,numero_documento) where numero_documento is not null do nothing returning id`,[f.responsable_nombre,f.responsable_apellido,f.responsable_tipo_documento,f.responsable_numero_documento,f.responsable_celular,f.responsable_email,f.responsable_cuil_cuit])).rows[0]||(await client.query('select id from responsables where tipo_documento=$1 and numero_documento=$2',[f.responsable_tipo_documento,f.responsable_numero_documento])).rows[0];
 await client.query('insert into pasajero_responsables(pasajero_id,responsable_id,vinculo,es_principal) values($1,$2,$3,true)',[paxId,tutor.id,f.responsable_parentesco]);
 numbering=await identifiers.assign(client,f,paxId,assignment.codigo_contrato,actor);
 await accounts.confirmWithClient(client,paxId,{planId:f.plan_pago_id,version:input.planCondicionesVersion,planVersion:input.planVersion},actor);
 await client.query('update inscripciones set pasajero_id=$2 where id=$1',[f.inscripcion_id,paxId]);
 }
 await client.query(`update fichas_adhesion set estado_revision=$2,
   motivo_rechazo=case when $2='rechazada' then $3 else motivo_rechazo end where id=$1`,[id,input.estado,note]);
 if(note)await client.query('insert into atencion_seguimientos(id,ficha_id,texto,actor_username) values(gen_random_uuid(),$1,$2,$3)',[id,note,actor]);
 await audit(client,'ficha_adhesion',id,input.estado,actor,{anterior:f.estado_revision,pasajero_id:paxId,familia_confirmo:input.estado==='aprobada'});
 return {estado:input.estado,pasajeroId:paxId,...numbering};});}
async function contracts(){return (await db.getPool().query(`select c.id,c.codigo_contrato,co.nombre as colegio,g.curso,g.division,v.destino,c.inscripcion_codigo::text as codigo
 from contratos c join grupos g on g.id=c.grupo_id join colegios co on co.id=g.colegio_id join viajes v on v.id=c.viaje_id
 where c.estado='activo' and c.inscripcion_abierta and g.estado='activo' and co.activo and v.estado='activo' order by co.nombre,g.curso,g.division,c.codigo_contrato limit 200`)).rows;}
// El saldo y el crédito se calculan por pasajero antes de sumar el contrato.
const CONTRACT_ACCOUNT_ROWS = `
  select a.id,a.pasajero_id,a.plan_nombre,a.moneda,a.revision_cuenta,a.total_centavos,p.pagado,
    greatest(a.total_centavos-p.pagado,0) as pendiente,
    greatest(p.pagado-a.total_centavos,0) as favor,
    p.pagado-coalesce((
      select sum(q.credito_arrastrado_centavos+coalesce((
        select sum(i.monto_centavos) from imputaciones_pagos i
        join pagos_manuales pm on pm.id=i.pago_id and pm.estado='confirmado'
        where i.cuota_id=q.id
      ),0))
      from cuotas_pasajeros q where q.cuenta_id=a.id
    ),0) as sin_imputar
  from cuentas_pasajeros_vigentes a
  cross join lateral (
    select coalesce(sum(monto_centavos),0)
      -coalesce((select dr.monto_centavos from devoluciones_revertidas dr where dr.pasajero_id=a.pasajero_id),0) as pagado from pagos_viaje
    where pasajero_id=a.pasajero_id and estado='confirmado' and moneda=a.moneda
  ) p
  where a.contrato_id=contrato.id
    and not exists(select 1 from bajas_vigentes b where b.pasajero_id=a.pasajero_id)
`;
const contractBalances = (includeUnassigned=false) => `
  select count(*)::int as cuentas,
    coalesce(sum(total_centavos),0)::text as total,
    coalesce(sum(pagado),0)::text as pagado,
    coalesce(sum(pendiente),0)::text as pendiente,
    coalesce(sum(favor),0)::text as favor
    ${includeUnassigned?',coalesce(sum(sin_imputar),0)::text as sin_imputar':''}
  from (${CONTRACT_ACCOUNT_ROWS}) balances
`;
const NUMBERED_CONTRACT_SQL = `exists (
  select 1 from numeracion_estudiantil n where n.clave='contrato:'||c.id::text
)`;
const CORDOBA_DATE_SQL = "(now() at time zone 'America/Argentina/Cordoba')::date";
const {BENEFIT_DEPARTURE_DATE_SQL}=require('./student-benefits');
const DUE_BENEFIT_CONTROL_SQL=`c.estado='activo'
  and not exists (select 1 from confirmaciones_liberados cl where cl.contrato_id=c.id)
  and ${BENEFIT_DEPARTURE_DATE_SQL}::date-(
    select r.dias_control from reglas_liberados r
    where r.contrato_id=c.id order by r.revision desc limit 1
  )<=${CORDOBA_DATE_SQL}`;

async function contractDirectory(params) {
 const offset=pagination(params),q=(params.get('q')||'').trim();
 const state=params.get('estado')||'',seller=(params.get('vendedor')||'').trim(),pending=params.get('pendiente')||'';
 if(q.length>100 || (state&&!['activo','borrador','inactivo'].includes(state)) ||
    (seller&&seller!=='sin-asignar'&&!/^[a-z][a-z0-9_]{2,31}$/.test(seller)) ||
    (pending&&!['numeracion','liberados'].includes(pending))) throw fail('Revisá los filtros de contratos.');
 const rows=(await db.getPool().query(`
   with pagina as (
     select c.id,c.codigo_contrato,c.estado,c.inscripcion_abierta,
       co.nombre as colegio,g.curso,g.division,v.titulo as producto,v.destino,v.anio,
       case when $6='liberados' then ${BENEFIT_DEPARTURE_DATE_SQL} else v.fecha_salida::text end as fecha_salida,o.vendedor
     from contratos c join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto')
     left join grupos g on g.id=c.grupo_id left join colegios co on co.id=g.colegio_id
     left join oportunidades_estudiantiles o on o.contrato_id=c.id
     left join condiciones_contratos_firmados f on f.contrato_id=c.id
     where ($1='' or ${personMatches('$1',{otros:['c.codigo_contrato','co.nombre','v.titulo','v.destino']})})
       and ($2='' or c.estado=$2)
       and ($3='' or coalesce(o.vendedor,'sin-asignar')=$3)
       and ($6<>'numeracion' or not (${NUMBERED_CONTRACT_SQL}))
       and ($6<>'liberados' or (${DUE_BENEFIT_CONTROL_SQL}))
     order by lower(co.nombre) nulls last,c.codigo_contrato nulls last,c.id
     limit $4 offset $5
   )
   select contrato.*,p.pasajeros,p.activos,saldo.*
   from pagina contrato cross join lateral (
     select count(*)::int as pasajeros,count(*) filter (where estado='activo')::int as activos
     from pasajeros where contrato_id=contrato.id
   ) p
   cross join lateral (${contractBalances()}) saldo
   order by lower(contrato.colegio) nulls last,contrato.codigo_contrato nulls last,contrato.id
 `,[q,state,seller,PAGE+1,offset,pending])).rows;
 return {rows:rows.slice(0,PAGE),next:rows.length>PAGE?offset+PAGE:null};
}
const CONTRACT_WITHDRAWAL_ROWS = `
  select b.solicitud_id,b.pasajero_id,b.ejecutada_en,b.saldo_cancelado_centavos,b.deuda_vencida_centavos,
    case when d.solicitud_id is null then b.devolucion_pendiente_centavos else 0 end as devolucion_pendiente,
    coalesce(d.monto_centavos,0) as devolucion_registrada,d.creado_en as fecha_devolucion,
    l.cobrado_centavos,l.retencion_centavos,
    l.cobrado_centavos-l.retencion_centavos-l.devolucion_centavos as cobrado_sin_distribuir,l.id is null as liquidacion_pendiente,
    d.referencia,d.medio,d.actor
  from bajas_vigentes b
  join pasajeros p on p.id=b.pasajero_id and p.contrato_id=contrato.id
  left join liquidaciones_baja l on l.id=b.liquidacion_id
  left join caja_devoluciones d on d.solicitud_id=b.solicitud_id
`;
async function contractStatement(id,{includeAccounts=false,pool=db.getPool()}={}) {
 if (!uuid(id)) throw fail('Contrato no válido.');
 const read=async client=>{
   const result = await client.query(`
     select contrato.codigo_contrato,saldo.*,bajas.*
     from contratos contrato join viajes v on v.id=contrato.viaje_id and v.categoria in ('estudiantil','mixto')
     cross join lateral (${contractBalances(true)}) saldo
     cross join lateral (
       select count(*)::int as bajas_ejecutadas,
         count(*) filter(where liquidacion_pendiente)::int as bajas_sin_liquidar,
         coalesce(sum(saldo_cancelado_centavos),0)::text as saldo_cancelado_por_bajas,
         coalesce(sum(deuda_vencida_centavos),0)::text as deuda_vencida_por_bajas,
         coalesce(sum(devolucion_pendiente),0)::text as devoluciones_pendientes,
         coalesce(sum(devolucion_registrada),0)::text as devoluciones_registradas,
         coalesce(sum(retencion_centavos),0)::text as retenciones_por_bajas,
         coalesce(sum(cobrado_sin_distribuir),0)::text as cobrado_sin_distribuir_por_bajas
       from (${CONTRACT_WITHDRAWAL_ROWS}) withdrawals
     ) bajas
     where contrato.id=$1
   `,[id]);
   if (!result.rows.length) throw fail('No encontramos ese contrato.',404);
   if (!includeAccounts) return result.rows[0];
   const {rows:cuentas_detalle}=await client.query(`
     select a.id,a.plan_nombre,a.moneda,a.revision_cuenta,a.total_centavos::text as total,
       a.pagado::text,a.pendiente::text,a.favor::text,a.sin_imputar::text,ci.numero as contrato_individual
     from contratos contrato cross join lateral (${CONTRACT_ACCOUNT_ROWS}) a
     left join contratos_individuales ci on ci.pasajero_id=a.pasajero_id
     where contrato.id=$1 order by ci.numero nulls last,a.id`,[id]);
   const {rows:bajas_detalle}=await client.query(`
     select b.solicitud_id,ci.numero as contrato_individual,b.ejecutada_en,
       b.saldo_cancelado_centavos::text,b.deuda_vencida_centavos::text,b.devolucion_pendiente::text,b.devolucion_registrada::text,
       b.fecha_devolucion,b.referencia,b.medio,b.actor,
       b.cobrado_centavos::text,b.retencion_centavos::text,b.cobrado_sin_distribuir::text
     from contratos contrato cross join lateral (${CONTRACT_WITHDRAWAL_ROWS}) b
     left join contratos_individuales ci on ci.pasajero_id=b.pasajero_id
     where contrato.id=$1 order by b.ejecutada_en desc,b.solicitud_id`,[id]);
   return {...result.rows[0],cuentas_detalle,bajas_detalle};
 };
 return includeAccounts?transaction(read,true,pool):read(pool);
}
module.exports={overview,delinquencyQueue,plannedWithdrawals,passengers,fichas,ficha,passenger,booklet,accountExport,notes,addNote,reminders,completeReminder,review,contracts,contractDirectory,contractStatement,NUMBERED_CONTRACT_SQL};
