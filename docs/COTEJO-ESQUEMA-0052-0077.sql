-- Las dos restricciones de identidades admiten también su definición exacta de 0079 y de 0084.
-- La de rehabilitaciones (0058) admite también su definición exacta de 0093.
-- La función del historial de bajas admite también su definición exacta de 0090.
-- Inventario de solo lectura de objetos 0052–0077 de esta rama.
-- 0076 es reenvios_ficha_idempotentes; 0077 es fecha_salida_liquidacion_baja.
-- La presencia/firma de estos objetos NO demuestra que se haya ejecutado
-- íntegramente una migración ni autoriza su aplicación. No consulta datos.
-- CHECK0070 admite dos firmas exactas equivalentes: el AND anidado original
-- y el AND aplanado por pg_dump/pg_restore16. No se normalizan otros predicados.
-- Las firmas son MD5 de definiciones de catálogo (no de valores privados).
with esperados(version,tipo,tabla,miembro,definicion_esperada) as (
 values
  ('0052','columna','contingentes','cerrado_at','timestamp with time zone'),
  ('0052','columna','contingentes','cerrado_por','text'),
  ('0053','columna','caja_egresos','tipo','text'),
  ('0054','tabla','sucursales',null,null),
  ('0055','tabla','atencion_recordatorios',null,null),
  ('0056','columna','propuestas_comerciales','precio_pasajero_centavos','bigint'),
  ('0057','columna','solicitudes_baja','escrito_documento_id','uuid'),
  ('0058','columna','rehabilitaciones_viaje','cuota_incumplimiento_numero','integer'),
  ('0058','columna','rehabilitaciones_viaje','cuota_incumplimiento_vencimiento','date'),
  ('0059','tabla','historial_estados_mora',null,null),
  ('0060','índice','solicitudes_baja_escrito_pasajero_idx',null,'7de885230c53bf47397a861b5ce7e042'),
  ('0061','índice','historial_estados_mora_observado_pasajero_idx',null,'7717070810934c8e1569b92d4df01713'),
  ('0062','columna','logistica_contingentes','proveedor_transporte_id','uuid'),
  ('0062','columna','logistica_contingentes','proveedor_alojamiento_id','uuid'),
  ('0062','columna','logistica_contingentes','proveedor_transporte_nombre','text'),
  ('0062','columna','logistica_contingentes','proveedor_alojamiento_nombre','text'),
  ('0063','columna','logistica_contingentes','vehiculos','jsonb'),
  ('0064','columna','logistica_contingentes','habitaciones','jsonb'),
  ('0065','columna','logistica_contingentes','reserva_alojamiento','jsonb'),
  ('0066','columna','logistica_contingentes','coordinadores','jsonb'),
  ('0067','tabla','consultas_turismo',null,null),
  ('0068','columna','reservas_turismo','pasajeros','text[]'),
  ('0069','tabla','contactos_colegios',null,null),
  ('0070','columna','numeracion_estudiantil','paso','integer'),
  ('0071','columna','numeracion_estudiantil','temporada_grupal','integer'),
  ('0072','tabla','autorizaciones_lista_contingente',null,null),
  ('0073','columna','admin_usuarios','perfil_asignado','text'),
  ('0074','columna','admin_usuarios','provisionada','boolean'),
  ('0074','columna','admin_usuarios','alta_id','uuid'),
  ('0074','columna','admin_usuarios','alta_firma','text'),
  ('0075','tabla','cuentas_bancarias',null,null),
  ('0077','columna','liquidaciones_baja','salida_al_preparar','date'),
  ('0077','columna','liquidaciones_baja','dias_hasta_salida_al_preparar','integer'),
  ('0052','restricción','contingentes','contingentes_cierre_consistente','41d98591abf1f7b35856c41bfdf19a9f'),
  ('0054','RLS','sucursales',null,null),
  ('0054','índice','sucursales_nombre_localidad_idx',null,'f07f2effd30c46d7a3c395dd4c35890f'),
  ('0055','RLS','atencion_recordatorios',null,null),
  ('0055','índice','atencion_recordatorios_pendientes_idx',null,'6f45bd1ca484cdad24029ed52f126933'),
  ('0057','restricción','documentos','documentos_pasajero_id_uk','11e633d37199932118692604b41e2cb1'),
  ('0057','restricción','solicitudes_baja','solicitud_baja_escrito_pasajero_fk','208864c50942db1df8539c63c8d6d3d6'),
  ('0057','restricción','solicitudes_baja','solicitud_baja_escrito_canal_check','06dfc4a1cc2d1f67f7c0965a6b42ed90'),
  ('0057','índice','solicitudes_baja_escrito_idx',null,'ba039ef022839028d86e9fcf92673f62'),
  ('0058','restricción','rehabilitaciones_viaje','rehabilitacion_cuota_incumplimiento_check','9e135d73706471c4fa1f9acf65c63b68|f28c2759e747fbc6f37bf3010ece93a0'),
  ('0059','RLS','historial_estados_mora',null,null),
  ('0059','índice','historial_estados_mora_pasajero_idx',null,'a5fe080ac4f269eea462901311d8d8de'),
  ('0062','índice','logistica_proveedor_transporte_idx',null,'dca415afe67a855482b513ffd2f4284f'),
  ('0062','índice','logistica_proveedor_alojamiento_idx',null,'74b93e7bde30f4a302a578a499d3c6dc'),
  ('0067','RLS','consultas_turismo',null,null),
  ('0067','índice','consultas_turismo_estado_fecha_idx',null,'2560bcc446512a07b02c20703b2e25ee'),
  ('0067','índice','consultas_turismo_paquete_idx',null,'09f147be45c6ada8c9b8eb95813a436d'),
  ('0068','restricción','reservas_turismo','reservas_turismo_pasajeros_plazas','8411a56375f2be095604e3e5956a5e2d'),
  ('0069','RLS','contactos_colegios',null,null),
  ('0069','índice','contactos_colegios_colegio_idx',null,'639d6093c4d4e585bbe4b217a93f36d4'),
  ('0070','restricción','numeracion_estudiantil','numeracion_paso_grupal_check','c94fb7aee90516c1b96e75ee358552ae|c746369d92682ffb4ab5f97f2347ccef'),
  ('0071','restricción','numeracion_estudiantil','numeracion_temporada_grupal_check','fb85d328ffc83909ed74dc27f27f8fa8'),
  ('0072','RLS','autorizaciones_lista_contingente',null,null),
  ('0073','restricción','admin_usuarios','admin_usuario_perfil_asignado_valido','49f2e7d6e0307e80761d4d813bb91137|cf43be5d32a7eba6d64531dc1cc2c128|ac2e63a405f70e7d2fa87a6df3d421d3'),
  ('0074','restricción','admin_usuarios','admin_identidad_provisionada_valida','8f2489aadf539f0b7288ce5c5a381ffd|dd2e2a799a8b656932c67a660c3d1466|3f01c773a10cafc10ef95f709f6a12cb'),
  ('0075','RLS','cuentas_bancarias',null,null),
  ('0075','índice','cuentas_bancarias_nombre_moneda_uk',null,'a966ad221021fa95424c31feb6b9bbe0'),
  ('0077','restricción','liquidaciones_baja','liquidacion_baja_fecha_salida_completa','1ba554ed8c3a8f031998117a5ccb8254'),
  ('0074','columna','admin_usuarios','credencial_env','text'),
  ('0076','tabla','reenvios_ficha',null,null),
  ('0076','RLS','reenvios_ficha',null,null),
  ('0076','índice','reenvios_ficha_por_ficha',null,'3bb7fc0b7d313632884ed76ee76b8c6d'),
  ('0076','columna','reenvios_ficha','id','uuid'),
  ('0076','columna','reenvios_ficha','ficha_id','uuid'),
  ('0076','columna','reenvios_ficha','actor','text'),
  ('0076','columna','reenvios_ficha','firma_contenido','text'),
  ('0076','columna','reenvios_ficha','estado','text'),
  ('0076','columna','reenvios_ficha','intentos','integer'),
  ('0076','columna','reenvios_ficha','error','text'),
  ('0076','columna','reenvios_ficha','creada_en','timestamp with time zone'),
  ('0076','columna','reenvios_ficha','actualizada_en','timestamp with time zone'),
  ('0076','columna','reenvios_ficha','enviada_en','timestamp with time zone'),
  ('0054','trigger','sucursales','trg_sucursales_updated_at','3b5790d38ebcd4ccb5a59dcb9409cb38'),
  ('0067','trigger','consultas_turismo','trg_consultas_turismo_updated_at','3bf88e53587f5d3c71aeb0c3f6b4899e'),
  ('0069','trigger','contactos_colegios','trg_contactos_colegios_updated_at','5cb5cb37f4eb2e13eeeac36373da4acb'),
  ('0072','trigger','autorizaciones_lista_contingente','autorizacion_lista_historial','6c6f4815a9064fa80e7edcc4c2ff434c'),
  ('0074','trigger','admin_usuarios','identidad_administrativa_permanente','b9faf0b3e46ae3be5c4cbcbb1f57896c'),
  ('0075','trigger','cuentas_bancarias','cuentas_bancarias_updated_at','b3a43efa0c33df5ddde77847ab442fe1'),
  ('0057','función','proteger_historial_solicitud_baja()',null,'830247ea8253af496a089090b8477916|57f65cccaf6b843f47f4ec6782ce9539'),
  ('0074','función','proteger_identidad_administrativa()',null,'0bebdbc4cc61c73a7c4b676fb3779cf1'),
  ('0076','restricción','reenvios_ficha','reenvios_ficha_check','a5460c6284c709461de8635775bf0329'),
  ('0076','restricción','reenvios_ficha','reenvios_ficha_check1','a7852305ff1520961c7541e2b41f2bf7'),
  ('0076','restricción','reenvios_ficha','reenvios_ficha_check2','fda67290abc3694be80af77a00b1aa4f'),
  ('0076','restricción','reenvios_ficha','reenvios_ficha_error_check','9b80ae70fc80e39ec5702f53b41b4740'),
  ('0076','restricción','reenvios_ficha','reenvios_ficha_estado_check','52577c1880b2d23ac794906ce410a32e'),
  ('0076','restricción','reenvios_ficha','reenvios_ficha_ficha_id_fkey','fd6113f0ba9d9ee78ac76ae666353942'),
  ('0076','restricción','reenvios_ficha','reenvios_ficha_intentos_check','3be3c5aa7846b7b7602e5114d4ab7d20'),
  ('0076','restricción','reenvios_ficha','reenvios_ficha_pkey','4c6419b3704337bbfe50f018842a9ad3')
)
select e.version,e.tipo,concat_ws('.',e.tabla,e.miembro) as objeto,
 case e.tipo
  when 'tabla' then coalesce(c.relkind='r',false)
  when 'índice' then coalesce(c.relkind='i' and i.indisvalid and i.indisready
    and md5(pg_catalog.pg_get_indexdef(c.oid,0,false))=e.definicion_esperada,false)
  when 'restricción' then coalesce(k.convalidated
    and md5(pg_catalog.pg_get_constraintdef(k.oid,false))=any(string_to_array(e.definicion_esperada,'|')),false)
  when 'RLS' then coalesce(c.relrowsecurity,false)
  when 'trigger' then coalesce(not t.tgisinternal and t.tgenabled in ('O','A')
    and md5(pg_catalog.pg_get_triggerdef(t.oid,false))=e.definicion_esperada,false)
  when 'función' then coalesce(p.prokind='f' and p.prorettype='pg_catalog.trigger'::regtype
    and md5(p.prosrc)=any(string_to_array(e.definicion_esperada,'|')),false)
  else coalesce(a.attname is not null and pg_catalog.format_type(a.atttypid,a.atttypmod)=e.definicion_esperada,false)
 end as presente
from esperados e
left join pg_catalog.pg_class c on c.oid=to_regclass(format('public.%I',e.tabla))
left join pg_catalog.pg_attribute a on a.attrelid=c.oid and a.attname=e.miembro and a.attnum>0 and not a.attisdropped
left join pg_catalog.pg_constraint k on k.conrelid=c.oid and k.conname=e.miembro
left join pg_catalog.pg_index i on i.indexrelid=c.oid
left join pg_catalog.pg_trigger t on t.tgrelid=c.oid and t.tgname=e.miembro
left join pg_catalog.pg_proc p on p.oid=case when e.tipo='función' then to_regprocedure('public.'||e.tabla) end
order by e.version,objeto,e.tipo;
