alter table liquidaciones_baja add constraint liquidaciones_baja_solicitud_id_uk unique (solicitud_id,id);
alter table solicitudes_baja add constraint solicitudes_baja_pasajero_id_uk unique (pasajero_id,id);

create table aprobaciones_liquidacion_baja (
 liquidacion_id uuid primary key references liquidaciones_baja(id) on delete restrict,
 autoridad text not null check (char_length(btrim(autoridad)) between 2 and 120),
 aprobada_por text not null,
 aprobada_en timestamptz not null default now()
);
create table bajas_ejecutadas (
 solicitud_id uuid primary key,
 pasajero_id uuid not null unique,
 liquidacion_id uuid not null unique references aprobaciones_liquidacion_baja(liquidacion_id) on delete restrict,
 saldo_cancelado_centavos bigint not null check (saldo_cancelado_centavos >= 0),
 devolucion_pendiente_centavos bigint not null check (devolucion_pendiente_centavos >= 0),
 ejecutada_por text not null,
 ejecutada_en timestamptz not null default now(),
 foreign key (pasajero_id,solicitud_id) references solicitudes_baja(pasajero_id,id) on delete restrict,
 foreign key (solicitud_id,liquidacion_id) references liquidaciones_baja(solicitud_id,id) on delete restrict
);
create index bajas_ejecutadas_pasajero_solicitud_idx on bajas_ejecutadas(pasajero_id,solicitud_id);
create index bajas_ejecutadas_solicitud_liquidacion_idx on bajas_ejecutadas(solicitud_id,liquidacion_id);
alter table aprobaciones_liquidacion_baja enable row level security;
alter table bajas_ejecutadas enable row level security;

create trigger aprobaciones_liquidacion_historial before update or delete on aprobaciones_liquidacion_baja
 for each row execute function proteger_liquidacion_baja();
create trigger bajas_ejecutadas_historial before update or delete on bajas_ejecutadas
 for each row execute function proteger_liquidacion_baja();

create function conservar_baja_ejecutada() returns trigger
language plpgsql set search_path=public as $$
begin
 if exists(select 1 from bajas_ejecutadas where pasajero_id=old.id) then
   if new.estado <> 'baja' then
     raise exception 'La baja ejecutada debe conservar su historial.' using errcode='23514',constraint='eaa_baja_conserva_historial';
   end if;
 elsif new.estado='baja' and old.estado<>'baja' and exists(select 1 from cuentas_pasajeros where pasajero_id=old.id) then
   raise exception 'Ejecutá la baja desde la solicitud con liquidación aprobada.' using errcode='23514',constraint='eaa_baja_requiere_ejecucion';
 end if;
 return new;
end $$;
create trigger pasajero_baja_ejecutada before update of estado on pasajeros
 for each row execute function conservar_baja_ejecutada();
