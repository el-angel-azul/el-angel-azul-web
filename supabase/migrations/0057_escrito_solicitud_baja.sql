alter table documentos add constraint documentos_pasajero_id_uk unique (pasajero_id,id);

alter table solicitudes_baja
  add column escrito_documento_id uuid,
  add constraint solicitud_baja_escrito_pasajero_fk
    foreign key (pasajero_id,escrito_documento_id) references documentos(pasajero_id,id) on delete restrict,
  add constraint solicitud_baja_escrito_canal_check
    check (escrito_documento_id is null or canal='escrito');

create index solicitudes_baja_escrito_idx on solicitudes_baja(escrito_documento_id)
  where escrito_documento_id is not null;

create or replace function proteger_historial_solicitud_baja() returns trigger
language plpgsql set search_path=public as $$
begin
 if tg_op='DELETE' or old.estado<>'pendiente' then
  raise exception 'El historial de solicitudes de baja se conserva.' using errcode='23514';
 end if;
 if (new.id,new.pasajero_id,new.canal,new.motivo,new.registrada_por,new.registrada_en,new.escrito_documento_id)
   is distinct from (old.id,old.pasajero_id,old.canal,old.motivo,old.registrada_por,old.registrada_en,old.escrito_documento_id) then
  raise exception 'El pedido original de baja se conserva.' using errcode='23514';
 end if;
 return new;
end $$;
