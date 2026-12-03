create table reglas_liberados (
 contrato_id uuid not null references contratos(id) on delete restrict,
 revision integer not null check (revision>0),
 cada_pasajeros integer not null check (cada_pasajeros between 1 and 10000),
 dias_control integer not null check (dias_control between 0 and 365),
 porcentaje_grupal integer not null check (porcentaje_grupal between 0 and 100),
 exige_pago_total boolean not null,
 exige_puntualidad boolean not null,
 exige_sin_atrasos_previos boolean not null,
 referencia text not null check (char_length(btrim(referencia)) between 3 and 2000),
 actor text not null,
 creada_en timestamptz not null default now(),
 primary key (contrato_id,revision)
);
create table confirmaciones_liberados (
 contrato_id uuid primary key,
 revision integer not null,
 cantidad integer not null check (cantidad>=0),
 control jsonb not null,
 actor text not null,
 confirmada_en timestamptz not null default now(),
 foreign key (contrato_id,revision) references reglas_liberados(contrato_id,revision) on delete restrict
);
create index confirmaciones_liberados_regla_idx on confirmaciones_liberados(contrato_id,revision);
alter table reglas_liberados enable row level security;
alter table confirmaciones_liberados enable row level security;
create trigger regla_liberados_historial before update or delete on reglas_liberados
 for each row execute function impedir_cambio_cuenta_confirmada();
create trigger confirmacion_liberados_historial before update or delete on confirmaciones_liberados
 for each row execute function impedir_cambio_cuenta_confirmada();
