create table liquidaciones_baja (
 id uuid primary key,
 solicitud_id uuid not null references solicitudes_baja(id) on delete restrict,
 revision integer not null check (revision > 0),
 clausula text not null check (char_length(btrim(clausula)) between 3 and 2000),
 valor_viaje_centavos bigint not null check (valor_viaje_centavos between 1 and 99999999999),
 retencion_centavos bigint not null check (retencion_centavos between 0 and 99999999999),
 devolucion_centavos bigint not null check (devolucion_centavos between 0 and 99999999999),
 cobrado_centavos bigint not null check (cobrado_centavos >= 0),
 saldo_centavos bigint not null check (saldo_centavos >= 0),
 preparada_por text not null,
 preparada_en timestamptz not null default now(),
 check (retencion_centavos + devolucion_centavos <= cobrado_centavos),
 unique (solicitud_id,revision)
);
alter table liquidaciones_baja enable row level security;

create function proteger_liquidacion_baja() returns trigger
language plpgsql set search_path=public as $$
begin
 raise exception 'Las liquidaciones de baja se conservan por revisión.' using errcode='23514';
end $$;
create trigger liquidaciones_baja_historial before update or delete on liquidaciones_baja
 for each row execute function proteger_liquidacion_baja();
