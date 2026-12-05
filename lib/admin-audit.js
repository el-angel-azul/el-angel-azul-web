const db=require('./db');
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const identifier=/^[a-z0-9_]{0,80}$/i;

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
      -- Solo las exportaciones muestran su detalle; el de otros eventos puede tener datos personales.
      case when entidad='reporte' then concat_ws(' · ',detalle->>'reporte',
        (detalle->>'filas')||case when detalle->>'filas'='1' then ' fila' else ' filas' end,
        'corte '||to_char((detalle->>'corte')::timestamptz at time zone 'America/Argentina/Cordoba','DD/MM/YYYY HH24:MI'),
        'filtros: '||coalesce((select string_agg(key||'='||value,', ' order by key) from jsonb_each_text(detalle->'filtros')),'sin filtros'))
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
