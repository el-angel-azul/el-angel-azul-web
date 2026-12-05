const db=require('./db');
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const identifier=/^[a-z0-9_]{0,80}$/i;
// Resumen de exportaciones: «1 fila» en singular y el corte en hora de Argentina, como el resto del panel.
// El corte se convierte solo si tiene forma de fecha ISO, así un dato inválido no rompe la consulta.
const rowCount=`(detalle->>'filas')||case when detalle->>'filas'='1' then ' fila' else ' filas' end`;
const cutoff=`case when detalle->>'corte' ~ '^\\d{4}-\\d{2}-\\d{2}T' then 'Corte: '||to_char(
  (detalle->>'corte')::timestamptz at time zone 'America/Argentina/Cordoba','DD/MM/YYYY HH24:MI') end`;

async function list(params) {
  const entity=(params.get('entidad')||'').trim().toLowerCase().replace(/\s+/g,'_');
  const action=(params.get('accion')||'').trim().toLowerCase().replace(/\s+/g,'_');
  const record=(params.get('registro')||'').trim()||null;
  const before=params.get('antes')||null;
  const size=40;
  if(!identifier.test(entity)||!identifier.test(action)||(record&&!UUID.test(record))||
    (before&&(!/^[1-9]\d{0,18}$/.test(before)||BigInt(before)>9223372036854775807n))) {
    throw Object.assign(new Error('Revisá los filtros de auditoría.'),{statusCode:400});
  }
  const {rows}=await db.getPool().query(`select id::text,entidad,entidad_id,accion,created_at,
      case when actor_username like 'familia:%' or actor_username like 'portal:%' then 'Familia'
        else actor_username end as usuario,
      case when entidad='reporte' and accion='exportar' and detalle->>'reporte'='lista_autorizada' then
        concat_ws(' · ','Lista autorizada de salida',
          'Revisión '||(detalle->'filtros'->>'exportarRevision'),${rowCount},${cutoff})
      when entidad='reporte' and accion='exportar' then
        concat_ws(' · ',detalle->>'reporte',${rowCount},${cutoff},
          'Filtros: '||coalesce((select string_agg(key||'='||value,', ' order by key)
            from jsonb_each_text(case when jsonb_typeof(detalle->'filtros')='object'
              then detalle->'filtros' else '{}'::jsonb end)
            where key in ('vendedor','colegio','temporada','destino','q','estado','desde','hasta','alertas','pendiente','paquete')),'sin filtros'))
      when entidad='importacion_historica_local' and accion='aplicar' then
        concat_ws(' · ', 'Lote: '||(detalle->>'lote'),
          'Cuentas: '||(detalle->'resumen'->>'cuentas'),
          'Cuotas: '||(detalle->'resumen'->>'cuotas'),
          'Cobros: '||(detalle->'resumen'->>'cobros'),
          'Imputaciones: '||(detalle->'resumen'->>'imputaciones'),
          'Acreditaciones históricas: '||(detalle->'resumen_cobros'->>'acreditaciones'),
          'Cobros anulados: '||(detalle->'resumen_cobros'->>'anulados'))
      when entidad='admin_usuario' and accion in ('editar','configurar') then
        concat_ws(' · ',detalle->>'usuario',
          case when detalle->'campos' ? 'nombre' then 'Nombre actualizado' end,
          case when detalle->'campos' ? 'activo' then
            case detalle->>'activo' when 'true' then 'Habilitada' when 'false' then 'Deshabilitada' end
          end,
          case when detalle->'campos' ? 'perfil' then
            concat('Perfil: ',detalle->>'perfil_anterior',' → ',detalle->>'perfil_nuevo')
          end)
      end as resumen
    from eventos_administrativos
    where ($1='' or entidad=$1) and ($2='' or accion=$2)
      and ($3::uuid is null or entidad_id=$3)
      and ($4::bigint is null or id<$4)
    order by eventos_administrativos.id desc limit $5`,[entity,action,record,before,size+1]);
  const events=rows.slice(0,size);
  return {eventos:events,siguiente:rows.length>size?events.at(-1).id:null};
}
module.exports={list};
