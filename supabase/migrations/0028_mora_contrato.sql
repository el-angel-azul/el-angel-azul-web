create table reglas_mora_contrato (
 contrato_id uuid not null references contratos(id) on delete restrict,
 vigente_desde date not null,
 calendario_hasta date not null check (calendario_hasta >= vigente_desde),
 dias_habiles integer not null check (dias_habiles between 1 and 60),
 feriados date[] not null default '{}',
 actor text not null,
 creada_en timestamptz not null default now(),
 primary key (contrato_id,vigente_desde)
);
create table rehabilitaciones_viaje (
 id uuid primary key default gen_random_uuid(),
 pasajero_id uuid not null references pasajeros(id) on delete restrict,
 hasta_incumplimiento date not null,
 actor text not null,
 motivo text not null check (char_length(btrim(motivo)) between 3 and 500),
 creada_en timestamptz not null default clock_timestamp()
);
alter table reglas_mora_contrato enable row level security;
alter table rehabilitaciones_viaje enable row level security;
create index rehabilitaciones_viaje_pasajero_idx on rehabilitaciones_viaje (pasajero_id,creada_en desc);
