create table solicitudes_refinanciacion (
 id uuid primary key,
 pasajero_id uuid not null references pasajeros(id) on delete restrict,
 motivo text not null check (char_length(btrim(motivo)) between 3 and 2000),
 registrada_por text not null,
 registrada_en timestamptz not null default now(),
 estado text not null default 'pendiente' check (estado in ('pendiente','autorizada','rechazada')),
 autoridad text,
 decision text,
 decidida_por text,
 decidida_en timestamptz,
 propuesta jsonb,
 check (
  (estado='pendiente' and num_nonnulls(autoridad,decision,decidida_por,decidida_en,propuesta)=0)
  or (estado IN ('autorizada','rechazada') and num_nonnulls(autoridad,decision,decidida_por,decidida_en)=4
      and ((estado='autorizada' and propuesta is not null and jsonb_typeof(propuesta)='object') or
           (estado='rechazada' and propuesta is null)))
 )
);
create index refinanciacion_pasajero_idx on solicitudes_refinanciacion(pasajero_id,registrada_en desc);
create unique index refinanciacion_en_tramite_uk on solicitudes_refinanciacion(pasajero_id)
 where estado in ('pendiente','autorizada');
alter table solicitudes_refinanciacion enable row level security;
create function proteger_solicitud_refinanciacion() returns trigger language plpgsql set search_path=public as $$
begin
 if tg_op='DELETE' or old.estado<>'pendiente' or new.estado='pendiente' or
   (new.id,new.pasajero_id,new.motivo,new.registrada_por,new.registrada_en)
   is distinct from (old.id,old.pasajero_id,old.motivo,old.registrada_por,old.registrada_en)
 then raise exception 'La solicitud y su decisión se conservan en el historial.' using errcode='23514';
 end if;
 return new;
end $$;
create trigger refinanciacion_historial before update or delete on solicitudes_refinanciacion
 for each row execute function proteger_solicitud_refinanciacion();
