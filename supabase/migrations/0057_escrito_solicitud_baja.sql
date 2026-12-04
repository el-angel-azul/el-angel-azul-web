alter table documentos add constraint documentos_pasajero_id_uk unique (pasajero_id,id);

alter table solicitudes_baja
  add column escrito_documento_id uuid,
  add constraint solicitud_baja_escrito_pasajero_fk
    foreign key (pasajero_id,escrito_documento_id) references documentos(pasajero_id,id) on delete restrict,
  add constraint solicitud_baja_escrito_canal_check
    check (escrito_documento_id is null or canal='escrito');

create index solicitudes_baja_escrito_idx on solicitudes_baja(escrito_documento_id)
  where escrito_documento_id is not null;
