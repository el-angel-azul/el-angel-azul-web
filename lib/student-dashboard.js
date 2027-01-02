const db=require('./db');
const {hasClosingDifference}=require('./cash-register');
const {overdueFromSql}=require('./installment-surcharge');

async function overview() {
  const client=await db.getPool().connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const {rows:[indicators]}=await client.query(`
      with calendario as (
        select (now() at time zone 'America/Argentina/Cordoba')::date as hoy
      ), pasajeros_estudiantiles as (
        select p.id,p.estado,p.documentacion_estado from pasajeros p
        join viajes v on v.id=p.viaje_id and v.categoria in ('estudiantil','mixto')
      ), cobros as (
        select pm.id,pm.medio,pm.fecha,pm.moneda,pm.monto_centavos
        from pagos_manuales pm join pasajeros_estudiantiles p on p.id=pm.pasajero_id
        where pm.estado='confirmado'
      ), vencidas as (
        select q.id,greatest(q.monto_centavos-q.credito_arrastrado_centavos-coalesce(imputado.centavos,0),0) as deuda
        from cuotas_pasajeros q join cuentas_pasajeros_vigentes a on a.id=q.cuenta_id
        join pasajeros_estudiantiles p on p.id=a.pasajero_id and p.estado='activo'
        left join lateral (
          select sum(i.monto_centavos) as centavos from imputaciones_pagos i
          join cobros c on c.id=i.pago_id where i.cuota_id=q.id
        ) imputado on true
        cross join calendario where ${overdueFromSql('q.vencimiento','a')}<=hoy
      )
      select hoy::text as fecha,
        (select count(*)::int from atencion_recordatorios
          where completado_en is null and recordar_el<=hoy) as recordatorios_hoy,
        (select count(*)::int from caja_sesiones where cerrada_en is not null
          and ${hasClosingDifference}) as cierres_con_diferencias,
        (select count(*)::int from contratos c join viajes v on v.id=c.viaje_id
          where c.estado='activo' and v.categoria in ('estudiantil','mixto')) as contratos_activos,
        (select count(*)::int from contratos c join viajes v on v.id=c.viaje_id
          where c.estado='borrador' and v.categoria in ('estudiantil','mixto')) as contratos_por_completar,
        (select count(*)::int from pasajeros_estudiantiles where estado='activo') as pasajeros_activos,
        (select count(*)::int from fichas_adhesion f join inscripciones i on i.id=f.inscripcion_id
          left join viajes v on v.id=i.viaje_id where (v.id is null or v.categoria in ('estudiantil','mixto'))
          and f.estado_revision in ('pendiente','revisada','observada')) as fichas_por_resolver,
        (select coalesce(sum(monto_centavos),0)::text from cobros where moneda='ARS' and fecha=hoy) as cobrado_hoy,
        (select coalesce(sum(monto_centavos),0)::text from cobros where moneda='ARS'
          and fecha>=date_trunc('month',hoy)::date and fecha<=hoy) as cobrado_mes,
        (select coalesce(sum(deuda),0)::text from vencidas) as deuda_vencida,
        (select count(*)::int from pasajeros_estudiantiles p where estado='activo' and not exists
          (select 1 from cuentas_pasajeros_vigentes a where a.pasajero_id=p.id)) as sin_cuenta,
        (select count(*)::int from cobros c where c.medio='transferencia' and not exists
          (select 1 from conciliaciones_transferencia t where t.pago_id=c.id)) as transferencias_pendientes,
        (select count(*)::int from documentos d join pasajeros_estudiantiles p on p.id=d.pasajero_id
          where d.tipo_documento='comprobante_pago' and d.estado='pendiente' and d.nombre_original is not null) as comprobantes_pendientes,
        (select count(*)::int from pasajeros_estudiantiles where estado='activo' and documentacion_estado<>'completa') as documentos_pendientes,
        (select count(*)::int from solicitudes_refinanciacion r join pasajeros_estudiantiles p on p.id=r.pasajero_id
          where r.estado='pendiente') as refinanciaciones_pendientes,
        (select count(*)::int from solicitudes_refinanciacion r join pasajeros_estudiantiles p on p.id=r.pasajero_id
          where r.estado='autorizada') as refinanciaciones_autorizadas,
        (select count(*)::int from solicitudes_baja s join pasajeros_estudiantiles p on p.id=s.pasajero_id
          where s.estado='pendiente') as bajas_pendientes,
        (select count(*)::int from bajas_ejecutadas b join pasajeros_estudiantiles p on p.id=b.pasajero_id
          where b.devolucion_pendiente_centavos>0 and not exists
          (select 1 from caja_devoluciones d where d.solicitud_id=b.solicitud_id)) as devoluciones_pendientes
      from calendario
    `);
    const {rows:trips}=await client.query(`
      select * from (
        select ct.id,v.titulo,ct.nombre as contingente,ct.fecha_salida::text as salida
        from contingentes ct join viajes v on v.id=ct.viaje_id
        where v.categoria in ('estudiantil','mixto') and v.estado='activo' and ct.activo and ct.fecha_salida>=$1
        union all
        select v.id,v.titulo,null,v.fecha_salida::text
        from viajes v where v.categoria in ('estudiantil','mixto') and v.estado='activo' and v.fecha_salida>=$1
          and not exists(select 1 from contingentes ct where ct.viaje_id=v.id and ct.activo and ct.fecha_salida is not null)
      ) salidas order by salida,id limit 5`,[indicators.fecha]);
    const {rows:meetings}=await client.query(`
      select o.id as oportunidad_id,o.titulo,co.nombre as colegio,o.vendedor,r.fecha_hora,r.lugar
      from reuniones_comerciales r join oportunidades_estudiantiles o on o.id=r.oportunidad_id
      join colegios co on co.id=o.colegio_id
      where r.estado='programada' and r.fecha_hora>=now()
      order by r.fecha_hora,r.id limit 5`);
    const {rows:events}=await client.query(`
      select e.entidad,e.accion,e.actor_username,e.created_at,caso.id as pasajero_id
      from eventos_administrativos e
      left join solicitudes_baja b on e.entidad='solicitud_baja' and b.id=e.entidad_id
      left join solicitudes_refinanciacion r on e.entidad='solicitud_refinanciacion' and r.id=e.entidad_id
      left join pasajeros caso on caso.id=coalesce(b.pasajero_id,r.pasajero_id,
        case when e.entidad='pasajero' and e.accion='rehabilitar_viaje' then e.entidad_id end)
      left join viajes viaje_caso on viaje_caso.id=caso.viaje_id
      where e.entidad in ('ficha_adhesion','contrato_grupal','caja') or viaje_caso.categoria in ('estudiantil','mixto') or
        (e.entidad='pago_manual' and exists(select 1 from pagos_manuales pm
          join pasajeros p on p.id=pm.pasajero_id join viajes v on v.id=p.viaje_id
          where pm.id=e.entidad_id and v.categoria in ('estudiantil','mixto')))
      order by e.created_at desc,e.id desc limit 8`);
    await client.query('COMMIT');
    return {indicadores:indicators,salidas:trips,reuniones:meetings,actividad:events};
  } catch(error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports={overview};
