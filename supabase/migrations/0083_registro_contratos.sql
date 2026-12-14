-- Registro maestro de contratos grupales (reemplaza el Excel de números de contrato) y precios
-- de incorporación por fecha. No cambia tablas existentes.
--
-- Una fila por línea del registro. Con contrato_id, número, colegio, destino y año salen del
-- contrato; sin él (histórico) se guardan acá como texto. El número no es único: el histórico
-- tiene repetidos.
create table registro_contratos (
  id uuid primary key,
  contrato_id uuid unique references contratos(id) on delete restrict,
  numero text not null default '',
  anio smallint check (anio between 2000 and 2100),
  colegio text not null default '',
  destino text not null default '',
  mes smallint check (mes between 1 and 12),
  mes_texto text not null default '',
  localidad text not null default '',
  vendedor text not null default '',
  observaciones text not null default '',
  escaneado boolean not null default false,
  origen_hoja text,
  origen_fila integer,
  revision integer not null default 1 check (revision >= 1),
  actor text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (origen_hoja, origen_fila),
  constraint registro_contratos_historico check (contrato_id is not null or (anio is not null and colegio <> ''))
);
create trigger trg_registro_contratos_updated_at before update on registro_contratos
  for each row execute function set_updated_at();

-- Precios: cada cambio agrega una revisión. «tramos» es [{desde, centavos}] en orden de fecha.
create table registro_precios (
  registro_id uuid not null references registro_contratos(id) on delete restrict,
  revision integer not null check (revision >= 1),
  precio_centavos bigint check (precio_centavos > 0),
  precio_fecha date,
  contado_centavos bigint check (contado_centavos > 0),
  contado_hasta date,
  tramos jsonb not null default '[]'::jsonb
    check (case when jsonb_typeof(tramos) = 'array' then jsonb_array_length(tramos) <= 3 else false end),
  actor text not null,
  created_at timestamptz not null default now(),
  primary key (registro_id, revision)
);

create function conservar_registro_precios() returns trigger language plpgsql set search_path = public as $$
begin
  raise exception 'Un precio no se modifica ni se borra: se agrega una revisión.' using errcode = '23514';
end $$;
create trigger trg_registro_precios_inmutables before update or delete on registro_precios
  for each row execute function conservar_registro_precios();

alter table registro_contratos enable row level security;
alter table registro_precios enable row level security;
-- Sin políticas: solo la conexión del servidor las lee y las escribe.
do $$
declare rol text;
begin
  foreach rol in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = rol) then
      execute format('revoke all on table registro_contratos, registro_precios from %I', rol);
    end if;
  end loop;
end $$;
