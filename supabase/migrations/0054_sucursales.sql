create table public.sucursales (
  id uuid primary key,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 150),
  localidad text not null check (char_length(btrim(localidad)) between 1 and 100),
  domicilio text not null check (char_length(btrim(domicilio)) between 1 and 200),
  telefono text not null default '' check (char_length(telefono) <= 60),
  email text not null default '' check (char_length(email) <= 150),
  estado text not null check (estado in ('activo','inactivo')),
  updated_at timestamptz not null default now()
);

create unique index sucursales_nombre_localidad_idx
  on public.sucursales (lower(nombre), lower(localidad));

create trigger trg_sucursales_updated_at before update on public.sucursales
  for each row execute function public.set_updated_at();

alter table public.sucursales enable row level security;
