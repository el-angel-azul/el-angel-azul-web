create table correcciones_caja (
 pago_id uuid primary key references pagos_manuales(id) on delete restrict,
 actor text not null check (char_length(actor) > 0),
 motivo text not null check (char_length(btrim(motivo)) between 3 and 500),
 creada_en timestamptz not null default now()
);
create index correcciones_caja_fecha_idx on correcciones_caja(creada_en desc,pago_id);
alter table correcciones_caja enable row level security;
