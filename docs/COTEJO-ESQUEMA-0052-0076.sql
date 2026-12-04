-- Inventario de solo lectura. La presencia de un objeto no demuestra
-- que se hayan ejecutado todas las instrucciones de su migración.
with esperados(version, tipo, tabla, columna) as (
  values
    ('0052','columna','contingentes','cerrado_at'),
    ('0052','columna','contingentes','cerrado_por'),
    ('0053','columna','caja_egresos','tipo'),
    ('0054','tabla','sucursales',null),
    ('0055','tabla','atencion_recordatorios',null),
    ('0056','columna','propuestas_comerciales','precio_pasajero_centavos'),
    ('0057','columna','solicitudes_baja','escrito_documento_id'),
    ('0058','columna','rehabilitaciones_viaje','cuota_incumplimiento_numero'),
    ('0058','columna','rehabilitaciones_viaje','cuota_incumplimiento_vencimiento'),
    ('0059','tabla','historial_estados_mora',null),
    ('0060','índice','solicitudes_baja_escrito_pasajero_idx',null),
    ('0061','índice','historial_estados_mora_observado_pasajero_idx',null),
    ('0062','columna','logistica_contingentes','proveedor_transporte_id'),
    ('0062','columna','logistica_contingentes','proveedor_alojamiento_id'),
    ('0062','columna','logistica_contingentes','proveedor_transporte_nombre'),
    ('0062','columna','logistica_contingentes','proveedor_alojamiento_nombre'),
    ('0063','columna','logistica_contingentes','vehiculos'),
    ('0064','columna','logistica_contingentes','habitaciones'),
    ('0065','columna','logistica_contingentes','reserva_alojamiento'),
    ('0066','columna','logistica_contingentes','coordinadores'),
    ('0067','tabla','consultas_turismo',null),
    ('0068','columna','reservas_turismo','pasajeros'),
    ('0069','tabla','contactos_colegios',null),
    ('0070','columna','numeracion_estudiantil','paso'),
    ('0071','columna','numeracion_estudiantil','temporada_grupal'),
    ('0072','tabla','autorizaciones_lista_contingente',null),
    ('0073','columna','admin_usuarios','perfil_asignado'),
    ('0074','columna','admin_usuarios','provisionada'),
    ('0074','columna','admin_usuarios','alta_id'),
    ('0074','columna','admin_usuarios','alta_firma'),
    ('0075','tabla','cuentas_bancarias',null),
    ('0076','columna','liquidaciones_baja','salida_al_preparar'),
    ('0076','columna','liquidaciones_baja','dias_hasta_salida_al_preparar')
)
select e.version, e.tipo, concat_ws('.', e.tabla, e.columna) as objeto,
  case e.tipo
    when 'tabla' then coalesce(c.relkind = 'r', false)
    when 'índice' then coalesce(c.relkind = 'i', false)
    else a.attname is not null
  end as presente
from esperados e
left join pg_catalog.pg_class c on c.oid = to_regclass(format('public.%I', e.tabla))
left join pg_catalog.pg_attribute a
  on a.attrelid = c.oid and a.attname = e.columna and a.attnum > 0 and not a.attisdropped
order by e.version, objeto;
