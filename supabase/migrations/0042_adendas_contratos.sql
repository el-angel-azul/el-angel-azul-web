alter table documentos drop constraint documentos_tipo_documento_check,
 add constraint documentos_tipo_documento_check
 check (tipo_documento in ('dni_frente','dni_dorso','ficha_medica','autorizacion','comprobante_pago','contrato_firmado','adenda_firmada','otro',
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
     (contrato_id is not null and entidad_tipo='contrato' and entidad_id=contrato_id and tipo_documento in ('contrato_firmado','adenda_firmada') and mime_type='application/pdf') or
     (pasajero_id is not null and entidad_tipo='pasajero' and entidad_id=pasajero_id and tipo_documento in ('dni_frente','dni_dorso','ficha_medica','autorizacion','comprobante_pago','otro')) or
     (contingente_id is not null and entidad_tipo='contingente' and entidad_id=contingente_id and not visible_familia and
      tipo_documento in ('orden_transporte','reserva_alojamiento','itinerario_operativo','documento_operativo'))
    )
  )
 );

create table adendas_contratos (
 contrato_id uuid not null references condiciones_contratos_firmados(contrato_id) on delete restrict,
 numero integer not null check (numero>0),
 documento_id uuid not null unique,
 fecha_firma date not null,
 resumen text not null check (char_length(btrim(resumen)) between 3 and 6000),
 registrado_por text not null,
 registrado_en timestamptz not null default now(),
 primary key (contrato_id,numero),
 foreign key (contrato_id,documento_id) references documentos(contrato_id,id) on delete restrict
);
create index adenda_contrato_documento_idx on adendas_contratos(contrato_id,documento_id);
alter table adendas_contratos enable row level security;
create trigger adenda_contrato_historial before update or delete on adendas_contratos
 for each row execute function proteger_actividad_comercial();
