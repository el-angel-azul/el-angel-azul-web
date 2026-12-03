create table proveedores_turismo (
  id uuid primary key,
  nombre text not null,
  servicio text not null,
  telefono text not null default '',
  email text not null default '',
  observaciones text not null default '',
  estado text not null check (estado in ('activo','inactivo')),
  updated_at timestamptz not null default now()
);
create table reservas_turismo (
  id uuid primary key,
  paquete_id uuid not null references viajes(id) on delete restrict,
  cliente text not null,
  telefono text not null,
  plazas integer not null check (plazas between 1 and 500),
  observaciones text not null default '',
  estado text not null check (estado in ('pendiente','confirmada','cancelada')),
  updated_at timestamptz not null default now()
);
create index reservas_turismo_paquete_idx on reservas_turismo (paquete_id);
create trigger trg_reservas_turismo_updated_at before update on reservas_turismo
  for each row execute function set_updated_at();
create trigger trg_proveedores_turismo_updated_at before update on proveedores_turismo
  for each row execute function set_updated_at();
alter table reservas_turismo enable row level security;
alter table proveedores_turismo enable row level security;
