create table consultas_turismo (
  id uuid primary key,
  paquete_id uuid references viajes(id) on delete set null,
  cliente text not null check (char_length(trim(cliente)) between 1 and 150),
  telefono text not null check (char_length(trim(telefono)) between 1 and 60),
  consulta text not null check (char_length(trim(consulta)) between 1 and 1000),
  estado text not null check (estado in ('pendiente','respondida','cerrada')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index consultas_turismo_estado_fecha_idx on consultas_turismo (estado,updated_at desc);
create index consultas_turismo_paquete_idx on consultas_turismo (paquete_id);

create trigger trg_consultas_turismo_updated_at before update on consultas_turismo
  for each row execute function set_updated_at();
alter table consultas_turismo enable row level security;
