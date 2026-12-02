create table datos_contrato_grupal (
 contrato_id uuid primary key references contratos(id) on delete restrict,
 revision integer not null check (revision > 0),
 suscriptores jsonb not null check (jsonb_typeof(suscriptores) = 'array' and jsonb_array_length(suscriptores) = 2),
 fecha_limite_pago date
);
alter table datos_contrato_grupal enable row level security;
