create table conciliaciones_transferencia (
 pago_id uuid primary key references pagos_manuales(id) on delete restrict,
 cuenta text not null check (char_length(btrim(cuenta)) between 2 and 120),
 referencia text not null check (char_length(btrim(referencia)) between 2 and 120),
 moneda text not null check (moneda ~ '^[A-Z]{3}$'),
 monto_centavos bigint not null check (monto_centavos between 1 and 99999999999),
 fecha_acreditacion date not null,
 actor text not null,
 creada_en timestamptz not null default now()
);

create unique index conciliaciones_transferencia_extracto_uk
  on conciliaciones_transferencia (lower(cuenta),lower(referencia));
create index pagos_manuales_transferencias_idx on pagos_manuales (fecha desc,id) where medio='transferencia';
alter table conciliaciones_transferencia enable row level security;
