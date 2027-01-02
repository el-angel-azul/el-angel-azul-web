const db = require('./db');
const {installmentBalances} = require('./student-accounts');
const delinquency = require('./student-delinquency');
const {overdueFromSql,benefitDueSql} = require('./installment-surcharge');
const {version} = require('./admin-write');
const fail = (message,statusCode=400) => Object.assign(new Error(message),{statusCode});
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

async function transaction(run,readOnly=false) {
  const client=await db.getPool().connect();
  try {
    await client.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');
    const value=await run(client);
    await client.query('COMMIT');
    return value;
  } catch(error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

const BENEFIT_DEPARTURE_DATE_SQL="coalesce(f.datos->>'fecha_salida',v.fecha_salida::text)";

async function contract(client,id,lock=false) {
  if (!UUID.test(id||'')) throw fail('Contrato no válido.');
  const {rows:[row]}=await client.query(`select c.id,c.estado,${BENEFIT_DEPARTURE_DATE_SQL} as salida,
    (now() at time zone 'America/Argentina/Cordoba')::date::text as hoy
    from contratos c join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto')
    left join condiciones_contratos_firmados f on f.contrato_id=c.id where c.id=$1`+(lock?' for update of c':''),[id]);
  if(!row) throw fail('No encontramos ese contrato estudiantil.',404);
  return row;
}

async function protectedProjectionTarget(client,id) {
  if(!UUID.test(id||'')) throw fail('Contrato no válido.');
  // Los movimientos financieros toman primero el pasajero. Conservar ese orden
  // estabiliza cuentas y cobros mientras se confirma u observa la proyección.
  const {rows:passengers}=await client.query('select id from pasajeros where contrato_id=$1 order by id for update',[id]);
  const target=await contract(client,id,true);
  const {rows:newPassengers}=await client.query(`select id from pasajeros
    where contrato_id=$1 and not(id=any($2::uuid[])) limit 1`,[id,passengers.map(row=>row.id)]);
  if(newPassengers.length) throw fail('Los pasajeros del contrato cambiaron. Volvé a consultar.',409);
  return target;
}

function reviewedStates(passengers) {
  return passengers.map(({id,estado})=>[id,estado]).sort();
}

async function projection(client,target) {
  const id=target.id;
  const {rows:[regla]}=await client.query(`select * from reglas_liberados
    where contrato_id=$1 order by revision desc limit 1`,[id]);
  const {rows:[confirmacion]}=await client.query('select * from confirmaciones_liberados where contrato_id=$1',[id]);
  if(!regla) return {regla:null,proyeccion:null,confirmacion:null};
  const {rows:[counts]}=await client.query(`
    with pax as (
      select p.id,a.id as cuenta_id,a.revision_cuenta,a.total_centavos
      from pasajeros p left join cuentas_pasajeros_vigentes a on a.pasajero_id=p.id
      where p.contrato_id=$1 and p.estado='activo'
    ), atrasos as (
      select a.pasajero_id,
        bool_or(a.revision_cuenta=p.revision_cuenta) as actual,
        bool_or(a.revision_cuenta<p.revision_cuenta) as anterior
      from pax p join cuentas_pasajeros a on a.pasajero_id=p.id
      join cuotas_pasajeros q on q.cuenta_id=a.id
      cross join lateral (select ${benefitDueSql('q.vencimiento','a')} as limite) plazo
      left join cuentas_pasajeros siguiente on siguiente.pasajero_id=p.id and siguiente.revision_cuenta=a.revision_cuenta+1
      left join reincorporaciones vuelta on vuelta.id=siguiente.reincorporacion_id
      left join bajas_ejecutadas baja on baja.solicitud_id=vuelta.baja_revertida_id
      -- Lo que venció mientras estaba de baja no es un atraso: se cuenta hasta el día de la baja.
      where plazo.limite<least($2::date,coalesce((siguiente.created_at at time zone 'America/Argentina/Cordoba')::date,$2::date),
          coalesce((baja.ejecutada_en at time zone 'America/Argentina/Cordoba')::date,$2::date))
        and q.monto_centavos >
          case when (a.created_at at time zone 'America/Argentina/Cordoba')::date<=plazo.limite then q.credito_arrastrado_centavos else 0 end
          + coalesce((select sum(i.monto_centavos) from imputaciones_pagos i join pagos_manuales cobro on cobro.id=i.pago_id
            where i.cuota_id=q.id and cobro.estado='confirmado' and cobro.fecha<=plazo.limite),0)
      group by a.pasajero_id
    ), criterios as (
      select p.cuenta_id is not null as con_cuenta, coalesce(cobros.pagado,0)>=p.total_centavos as pagado_total,
        coalesce(atrasos.actual,false) as atraso_actual,coalesce(atrasos.anterior,false) as atraso_anterior
      from pax p left join atrasos on atrasos.pasajero_id=p.id
      left join lateral (select sum(monto_centavos)
        -coalesce((select dr.monto_centavos from devoluciones_revertidas dr where dr.pasajero_id=p.id),0) as pagado from pagos_viaje
        where pasajero_id=p.id and estado='confirmado' and moneda='ARS' and fecha<=$2::date) cobros on true
    )
    select count(*)::int as activos,count(*) filter(where not con_cuenta)::int as sin_cuenta,
      count(*) filter(where pagado_total)::int as pagados,
      count(*) filter(where atraso_actual or atraso_anterior)::int as con_atrasos,
      count(*) filter(where con_cuenta and (not $3 or pagado_total) and (not $4 or not atraso_actual)
        and (not $5 or not (atraso_actual or atraso_anterior)))::int as elegibles
    from criterios`,[id,target.hoy,regla.exige_pago_total,regla.exige_puntualidad,regla.exige_sin_atrasos_previos]);
  const {rows:passengers}=await client.query(`select p.id,p.estado,a.id as cuenta_id,per.nombre,per.apellido from pasajeros p
    join personas per on per.id=p.persona_id join cuentas_pasajeros_vigentes a on a.pasajero_id=p.id
    where p.contrato_id=$1 and p.estado='activo' and exists (
      select 1 from cuotas_pasajeros q where q.cuenta_id=a.id and ${overdueFromSql('q.vencimiento','a')}<=$2::date
    ) order by lower(per.apellido),lower(per.nombre),p.id`,[id,target.hoy]);
  const quotasByAccount=new Map(passengers.map(passenger=>[passenger.cuenta_id,[]]));
  const quotas=await installmentBalances(client,passengers.map(passenger=>passenger.cuenta_id));
  for (const quota of quotas) {
    quotasByAccount.get(quota.cuenta_id).push({
      ...quota,
      pendiente_centavos:String(BigInt(quota.monto_centavos)-BigInt(quota.imputado_centavos))
    });
  }
  const policiesByContract=new Map();
  const accountScope={contrato_id:id};
  const fueraDePlan=[];
  for (const passenger of passengers) {
    const mora=await delinquency.status(client,passenger,accountScope,quotasByAccount.get(passenger.cuenta_id),target.hoy,policiesByContract);
    if (['suspendido','pendiente_rehabilitacion'].includes(mora?.estado)) {
      const {id,nombre,apellido}=passenger;
      fueraDePlan.push({id,nombre,apellido,estado:mora.estado});
    }
  }
  const {rows:[date]}=await client.query('select ($1::date-$2::integer)::text as fecha',[target.salida,regla.dias_control]);
  const cumpleGrupo=counts.activos>0&&counts.elegibles*100>=counts.activos*regla.porcentaje_grupal;
  const suspendidos=fueraDePlan.filter(({estado})=>estado==='suspendido').length;
  const proyeccion={...counts,fuera_de_plan:fueraDePlan.length,suspendidos_por_mora:suspendidos,
    pendientes_rehabilitacion:fueraDePlan.length-suspendidos,fecha_control:date.fecha,al_dia:target.hoy,cumple_grupo:cumpleGrupo,
    cantidad:cumpleGrupo?Math.floor(counts.elegibles/regla.cada_pasajeros):0};
  const asignaciones=confirmacion?(await client.query(`select a.cupo,a.pasajero_id,a.referencia,a.actor,a.asignada_en,
    per.nombre,per.apellido from asignaciones_liberados a join pasajeros p on p.id=a.pasajero_id
    join personas per on per.id=p.persona_id where a.contrato_id=$1 order by a.cupo`,[id])).rows:[];
  const candidatos=target.estado==='activo'&&confirmacion?.cantidad>asignaciones.length
    ?(await client.query(`select p.id,per.nombre,per.apellido,per.numero_documento as documento
      from pasajeros p join personas per on per.id=p.persona_id
      where p.contrato_id=$1 and p.estado='activo'
      and not exists(select 1 from asignaciones_liberados a where a.contrato_id=$1 and a.pasajero_id=p.id)
      order by lower(per.apellido),lower(per.nombre),p.id`,[id])).rows:[];
  const estadosRevisados=reviewedStates(fueraDePlan);
  return {regla,proyeccion,confirmacion:confirmacion||null,asignaciones,candidatos,fueraDePlan,
    puedeConfirmar:!confirmacion&&target.estado==='activo'&&Boolean(date.fecha)&&target.hoy>=date.fecha,
    huella:version({revision:regla.revision,...proyeccion,estadosRevisados})};
}

async function read(id) {
  return transaction(async client=>{
    const result=await projection(client,await contract(client,id));
    const {rows:observaciones}=await client.query(`select detalle,actor_username,created_at
      from eventos_administrativos where entidad='contrato_grupal' and entidad_id=$1
      and accion='observar_liberados' order by id desc limit 50`,[id]);
    return {...result,observaciones};
  },true);
}

async function observe(id,input,actor) {
  if(typeof input?.huella!=='string') throw fail('Consultá el cálculo antes de registrar el control.');
  return transaction(async client=>{
    const result=await projection(client,await protectedProjectionTarget(client,id));
    if(!result.proyeccion||input.huella!==result.huella) throw fail('La proyección cambió. Volvé a consultar.',409);
    const {al_dia,...metrics}=result.proyeccion;
    const estadosRevisados=reviewedStates(result.fueraDePlan);
    const key=version({revision:result.regla.revision,...metrics,estadosRevisados});
    const {rows:[latest]}=await client.query(`select detalle->>'version' as version from eventos_administrativos
      where entidad='contrato_grupal' and entidad_id=$1 and accion='observar_liberados' order by id desc limit 1`,[id]);
    if(latest?.version===key) return {creada:false};
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
      values('contrato_grupal',$1,'observar_liberados',$2,$3::jsonb)`,
      [id,actor,JSON.stringify({version:key,revision:result.regla.revision,control:{al_dia,...metrics,estadosRevisados}})]);
    return {creada:true};
  });
}

async function configure(id,input,actor) {
  const {revision,cadaPasajeros,diasControl,porcentajeGrupal,pagoTotal,puntualidad,sinAtrasos,referencia}=input||{};
  const reference=typeof referencia==='string'?referencia.trim():'';
  if (!Number.isInteger(revision)||revision<0||!Number.isInteger(cadaPasajeros)||cadaPasajeros<1||cadaPasajeros>10000||
      !Number.isInteger(diasControl)||diasControl<0||diasControl>365||!Number.isInteger(porcentajeGrupal)||porcentajeGrupal<0||porcentajeGrupal>100||
      [pagoTotal,puntualidad,sinAtrasos].some(value=>typeof value!=='boolean')||reference.length<3||reference.length>2000) {
    throw fail('Completá la proporción, los criterios y la referencia de la regla del contrato.');
  }
  return transaction(async client=>{
    const target=await contract(client,id,true);
    const {rows:[current]}=await client.query(`select revision from reglas_liberados
      where contrato_id=$1 order by revision desc limit 1`,[target.id]);
    if((current?.revision||0)!==revision) throw fail('La regla cambió. Volvé a consultarla.',409);
    if((await client.query('select 1 from confirmaciones_liberados where contrato_id=$1',[target.id])).rows.length) {
      throw fail('El cálculo ya fue confirmado para este contrato.',409);
    }
    const {rows:[rule]}=await client.query(`insert into reglas_liberados(contrato_id,revision,cada_pasajeros,dias_control,
      porcentaje_grupal,exige_pago_total,exige_puntualidad,exige_sin_atrasos_previos,referencia,actor)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,
      [id,revision+1,cadaPasajeros,diasControl,porcentajeGrupal,pagoTotal,puntualidad,sinAtrasos,reference,actor]);
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username)
      values('contrato_grupal',$1,'configurar_liberados',$2)`,[id,actor]);
    return rule;
  });
}

async function confirm(id,input,actor) {
  if(input?.confirmada!==true||typeof input.huella!=='string') throw fail('Confirmá el cálculo de liberados revisado.');
  return transaction(async client=>{
    const target=await protectedProjectionTarget(client,id);
    const result=await projection(client,target);
    if(result.confirmacion) {
      if(result.confirmacion.control.huella===input.huella) return {confirmacion:result.confirmacion,creada:false};
      throw fail('Ya se confirmó otro cálculo para este contrato.',409);
    }
    if(!result.puedeConfirmar) throw fail('La confirmación requiere un contrato activo y una fecha de control alcanzada.',409);
    if(result.huella!==input.huella) throw fail('La proyección cambió. Volvé a consultar.',409);
    const {rows:[saved]}=await client.query(`insert into confirmaciones_liberados
      (contrato_id,revision,cantidad,control,actor) values($1,$2,$3,$4::jsonb,$5) returning *`,
      [id,result.regla.revision,result.proyeccion.cantidad,JSON.stringify({...result.proyeccion,huella:result.huella}),actor]);
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username)
      values('contrato_grupal',$1,'confirmar_liberados',$2)`,[id,actor]);
    return {confirmacion:saved,creada:true};
  }).catch(error=>{
    if (['40001','23505'].includes(error.code)) throw fail('El cálculo cambió. Volvé a consultar.',409);
    throw error;
  });
}

async function assign(id,input,actor) {
  const {pasajeroId,referencia}=input||{};
  const reference=typeof referencia==='string'?referencia.trim():'';
  if(!UUID.test(pasajeroId||'')||reference.length<3||reference.length>2000) {
    throw fail('Elegí un pasajero y registrá la referencia de la asignación.');
  }
  return transaction(async client=>{
    await client.query('select id from pasajeros where id=$1 for update',[pasajeroId]);
    const target=await contract(client,id,true);
    const {rows:[confirmation]}=await client.query('select cantidad from confirmaciones_liberados where contrato_id=$1',[id]);
    if(!confirmation) throw fail('Primero confirmá el cálculo de liberados.',409);
    const {rows:assignments}=await client.query('select * from asignaciones_liberados where contrato_id=$1',[id]);
    const previous=assignments.find(row=>row.pasajero_id===pasajeroId.toLowerCase());
    if(previous?.referencia===reference) return {asignacion:previous,creada:false};
    if(previous) throw fail('El pasajero ya tiene un cupo asignado en este contrato.',409);
    if(target.estado!=='activo'||assignments.length>=confirmation.cantidad) {
      throw fail('El contrato no tiene cupos disponibles para asignar.',409);
    }
    const {rows:[passenger]}=await client.query(`select id from pasajeros
      where id=$1 and contrato_id=$2 and estado='activo' for update`,[pasajeroId,id]);
    if(!passenger) throw fail('Elegí un pasajero activo de este contrato.',409);
    const {rows:[saved]}=await client.query(`insert into asignaciones_liberados
      (contrato_id,total_confirmado,cupo,pasajero_id,referencia,actor)
      values($1,$2,$3,$4,$5,$6) returning *`,[id,confirmation.cantidad,assignments.length+1,passenger.id,reference,actor]);
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username)
      values('pasajero',$1,'asignar_liberado',$2)`,[passenger.id,actor]);
    return {asignacion:saved,creada:true};
  });
}

module.exports={read,configure,confirm,assign,observe,BENEFIT_DEPARTURE_DATE_SQL};
