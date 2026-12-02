create table solicitudes_baja (
 id uuid primary key,
 pasajero_id uuid not null references pasajeros(id) on delete restrict,
 canal text not null check (canal in ('presencial','escrito')),
 motivo text not null check (char_length(btrim(motivo)) between 3 and 2000),
 estado text not null default 'pendiente' check (estado in ('pendiente','autorizada','rechazada')),
 registrada_por text not null,
 registrada_en timestamptz not null default now(),
 decidida_por text,
 decidida_en timestamptz,
 decision text,
 nombre_autoriza text,
 cuenta_al_decidir jsonb,
 check (
   (estado='pendiente' and num_nonnulls(decidida_por,decidida_en,decision,nombre_autoriza,cuenta_al_decidir)=0)
   or (estado in ('autorizada','rechazada') and num_nonnulls(decidida_por,decidida_en,decision,nombre_autoriza,cuenta_al_decidir)=5
       and char_length(btrim(decision)) between 3 and 2000
       and char_length(btrim(nombre_autoriza)) between 2 and 120)
 )
);
create index solicitudes_baja_pasajero_idx on solicitudes_baja(pasajero_id,registrada_en desc);
create unique index solicitudes_baja_en_tramite_uk on solicitudes_baja(pasajero_id) where estado in ('pendiente','autorizada');
create index solicitudes_baja_estado_idx on solicitudes_baja(estado,registrada_en desc,id);
alter table solicitudes_baja enable row level security;

create function proteger_historial_solicitud_baja() returns trigger
language plpgsql set search_path=public as $$
begin
 if tg_op='DELETE' or old.estado<>'pendiente' then
  raise exception 'El historial de solicitudes de baja se conserva.' using errcode='23514';
 end if;
 if (new.id,new.pasajero_id,new.canal,new.motivo,new.registrada_por,new.registrada_en)
   is distinct from (old.id,old.pasajero_id,old.canal,old.motivo,old.registrada_por,old.registrada_en) then
  raise exception 'El pedido original de baja se conserva.' using errcode='23514';
 end if;
 return new;
end $$;
create trigger solicitudes_baja_historial before update or delete on solicitudes_baja
 for each row execute function proteger_historial_solicitud_baja();
