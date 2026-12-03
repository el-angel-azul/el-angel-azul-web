alter table documentos add column contingente_id uuid references contingentes(id) on delete restrict;
create index documentos_contingente_idx on documentos(contingente_id);

alter table documentos drop constraint documentos_entidad_tipo_check,
 add constraint documentos_entidad_tipo_check
 check (entidad_tipo in ('persona','pasajero','ficha_adhesion','contrato','inscripcion','contingente')),
 drop constraint documentos_tipo_documento_check,
 add constraint documentos_tipo_documento_check
 check (tipo_documento in ('dni_frente','dni_dorso','ficha_medica','autorizacion','comprobante_pago','contrato_firmado','otro',
   'orden_transporte','reserva_alojamiento','itinerario_operativo','documento_operativo')),
 drop constraint documentos_archivo_completo_ck,
 add constraint documentos_archivo_completo_ck check (
  (num_nonnulls(nombre_original,mime_type,tamano_bytes,sha256,uploaded_actor)=0 and
   num_nonnulls(contrato_id,pasajero_id,contingente_id)=0 and entidad_tipo<>'contingente') or (
    num_nonnulls(nombre_original,mime_type,tamano_bytes,sha256,uploaded_actor)=5 and
    length(nombre_original) between 1 and 200 and mime_type in ('application/pdf','image/png','image/jpeg') and
    tamano_bytes between 1 and 5242880 and sha256 ~ '^[a-f0-9]{64}$' and storage_bucket='documentos' and
    storage_path ~ '^privados/[a-f0-9-]+/[a-f0-9-]+\.(pdf|png|jpg)$' and
    num_nonnulls(contrato_id,pasajero_id,contingente_id)=1 and (
     (contrato_id is not null and entidad_tipo='contrato' and entidad_id=contrato_id and tipo_documento='contrato_firmado' and mime_type='application/pdf') or
     (pasajero_id is not null and entidad_tipo='pasajero' and entidad_id=pasajero_id and tipo_documento in ('dni_frente','dni_dorso','ficha_medica','autorizacion','comprobante_pago','otro')) or
     (contingente_id is not null and entidad_tipo='contingente' and entidad_id=contingente_id and not visible_familia and
      tipo_documento in ('orden_transporte','reserva_alojamiento','itinerario_operativo','documento_operativo'))
    )
  )
 );

create function proteger_documento_operativo() returns trigger language plpgsql set search_path=public as $$
begin
 if new.contingente_id is distinct from old.contingente_id then
   raise exception 'La pertenencia del archivo operativo no se reemplaza.' using errcode='23514';
 end if;
 return new;
end $$;
create trigger documentos_contingente_inmutable before update of contingente_id on documentos
 for each row execute function proteger_documento_operativo();
