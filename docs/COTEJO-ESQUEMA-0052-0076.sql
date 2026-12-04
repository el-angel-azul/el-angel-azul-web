-- Inventario de solo lectura. La presencia de un objeto no demuestra
-- que se hayan ejecutado todas las instrucciones de su migración.
with esperados(version, tipo, tabla, miembro) as (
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
    ('0076','columna','liquidaciones_baja','dias_hasta_salida_al_preparar'),
    ('0052','restricción','contingentes','contingentes_cierre_consistente'),
    ('0054','RLS','sucursales',null),
    ('0054','índice','sucursales_nombre_localidad_idx',null),
    ('0055','RLS','atencion_recordatorios',null),
    ('0055','índice','atencion_recordatorios_pendientes_idx',null),
    ('0057','restricción','documentos','documentos_pasajero_id_uk'),
    ('0057','restricción','solicitudes_baja','solicitud_baja_escrito_pasajero_fk'),
    ('0057','restricción','solicitudes_baja','solicitud_baja_escrito_canal_check'),
    ('0057','índice','solicitudes_baja_escrito_idx',null),
    ('0058','restricción','rehabilitaciones_viaje','rehabilitacion_cuota_incumplimiento_check'),
    ('0059','RLS','historial_estados_mora',null),
    ('0059','índice','historial_estados_mora_pasajero_idx',null),
    ('0062','índice','logistica_proveedor_transporte_idx',null),
    ('0062','índice','logistica_proveedor_alojamiento_idx',null),
    ('0067','RLS','consultas_turismo',null),
    ('0067','índice','consultas_turismo_estado_fecha_idx',null),
    ('0067','índice','consultas_turismo_paquete_idx',null),
    ('0068','restricción','reservas_turismo','reservas_turismo_pasajeros_plazas'),
    ('0069','RLS','contactos_colegios',null),
    ('0069','índice','contactos_colegios_colegio_idx',null),
    ('0070','restricción','numeracion_estudiantil','numeracion_paso_grupal_check'),
    ('0071','restricción','numeracion_estudiantil','numeracion_temporada_grupal_check'),
    ('0072','RLS','autorizaciones_lista_contingente',null),
    ('0073','restricción','admin_usuarios','admin_usuario_perfil_asignado_valido'),
    ('0074','restricción','admin_usuarios','admin_identidad_provisionada_valida'),
    ('0075','RLS','cuentas_bancarias',null),
    ('0075','índice','cuentas_bancarias_nombre_moneda_uk',null),
    ('0076','restricción','liquidaciones_baja','liquidacion_baja_fecha_salida_completa')
)
select e.version, e.tipo, concat_ws('.', e.tabla, e.miembro) as objeto,
  case e.tipo
    when 'tabla' then coalesce(c.relkind = 'r', false)
    when 'índice' then coalesce(i.indisvalid, false)
    when 'restricción' then coalesce(k.convalidated, false)
    when 'RLS' then coalesce(c.relrowsecurity, false)
    else a.attname is not null
  end as presente
from esperados e
left join pg_catalog.pg_class c on c.oid = to_regclass(format('public.%I', e.tabla))
left join pg_catalog.pg_attribute a
  on a.attrelid = c.oid and a.attname = e.miembro and a.attnum > 0 and not a.attisdropped
left join pg_catalog.pg_constraint k on k.conrelid = c.oid and k.conname = e.miembro
left join pg_catalog.pg_index i on i.indexrelid = c.oid
order by e.version, objeto, e.tipo;
