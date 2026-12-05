create table contactos_colegios (
  id uuid primary key,
  colegio_id uuid not null references colegios(id) on delete restrict,
  nombre text not null check (char_length(trim(nombre)) between 1 and 150),
  cargo text not null default '',
  telefono text not null default '',
  email text not null default '',
  estado text not null check (estado in ('activo','inactivo')),
  updated_at timestamptz not null default now(),
  check (trim(telefono)<>'' or trim(email)<>'')
);
create index contactos_colegios_colegio_idx on contactos_colegios (colegio_id);
create trigger trg_contactos_colegios_updated_at before update on contactos_colegios
  for each row execute function set_updated_at();
alter table contactos_colegios enable row level security;
