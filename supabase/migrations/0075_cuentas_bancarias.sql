create table public.cuentas_bancarias (
  id uuid primary key,
  nombre text not null check (char_length(btrim(nombre)) between 2 and 120),
  moneda text not null check (moneda ~ '^[A-Z]{3}$'),
  banco text not null default '' check (char_length(banco) <= 120),
  referencia text not null default '' check (char_length(referencia) <= 150),
  activa boolean not null default true,
  updated_at timestamptz not null default now()
);

create unique index cuentas_bancarias_nombre_moneda_uk
  on public.cuentas_bancarias (lower(btrim(nombre)), moneda);

create trigger cuentas_bancarias_updated_at before update on public.cuentas_bancarias
  for each row execute function public.set_updated_at();

alter table public.cuentas_bancarias enable row level security;
