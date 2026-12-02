create table caja_sesiones (
 id uuid primary key,
 abierta_en timestamptz not null default now(),
 abierta_por text not null,
 inicial jsonb not null check (jsonb_typeof(inicial) = 'object'),
 cerrada_en timestamptz,
 cerrada_por text,
 arqueo jsonb,
 check ((cerrada_en is null and cerrada_por is null and arqueo is null)
     or (cerrada_en is not null and cerrada_por is not null and jsonb_typeof(arqueo) = 'object'))
);

create unique index caja_una_abierta on caja_sesiones ((true)) where cerrada_en is null;
create index caja_sesiones_fecha_idx on caja_sesiones (abierta_en desc);

create table caja_egresos (
 id uuid primary key,
 sesion_id uuid not null references caja_sesiones(id) on delete restrict,
 moneda text not null check (moneda ~ '^[A-Z]{3}$'),
 monto_centavos bigint not null check (monto_centavos between 1 and 99999999999),
 concepto text not null check (char_length(concepto) between 3 and 200),
 actor text not null,
 creado_en timestamptz not null default now()
);

create index caja_egresos_sesion_idx on caja_egresos (sesion_id);
alter table pagos_manuales add column caja_sesion_id uuid references caja_sesiones(id) on delete restrict;
create index pagos_manuales_caja_sesion_idx on pagos_manuales(caja_sesion_id);
alter table caja_sesiones enable row level security;
alter table caja_egresos enable row level security;
