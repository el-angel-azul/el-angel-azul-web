-- Opcionales por contrato y lo contratado por cada pasajero. Solo registro: no toca cuentas,
-- cuotas, cobros ni Caja. No cambia tablas existentes.
create table opcionales_contrato (
  id uuid primary key default gen_random_uuid(),
  contrato_id uuid not null references contratos(id) on delete restrict,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 120),
  precio_centavos bigint not null check (precio_centavos > 0),
  moneda text not null default 'ARS' check (moneda = 'ARS'),
  activo boolean not null default true,
  actor_username text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index opcionales_contrato_contrato_idx on opcionales_contrato (contrato_id);
create unique index opcionales_contrato_nombre_idx on opcionales_contrato (contrato_id, lower(nombre)) where activo;
create trigger trg_opcionales_contrato_updated_at before update on opcionales_contrato
  for each row execute function set_updated_at();

-- Nombre y precio se copian al contratar. El id lo genera el cliente: reintentar no duplica.
create table opcionales_pasajero (
  id uuid primary key,
  opcional_id uuid not null references opcionales_contrato(id) on delete restrict,
  pasajero_id uuid not null references pasajeros(id) on delete restrict,
  nombre text not null,
  precio_centavos bigint not null check (precio_centavos > 0),
  moneda text not null default 'ARS' check (moneda = 'ARS'),
  actor_username text not null,
  created_at timestamptz not null default now(),
  anulado_en timestamptz,
  anulado_por text,
  motivo_anulacion text,
  constraint opcionales_pasajero_anulacion check (
    (anulado_en is null) = (anulado_por is null) and (anulado_en is null) = (motivo_anulacion is null))
);
create index opcionales_pasajero_opcional_idx on opcionales_pasajero (opcional_id);
create index opcionales_pasajero_pasajero_idx on opcionales_pasajero (pasajero_id);
create unique index opcionales_pasajero_vigente_idx on opcionales_pasajero (pasajero_id, opcional_id)
  where anulado_en is null;

create function controlar_opcional_pasajero() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from opcionales_contrato o join pasajeros p on p.contrato_id = o.contrato_id
        where o.id = new.opcional_id and p.id = new.pasajero_id) then
      raise exception 'El opcional no es del contrato del pasajero.' using errcode = '23514';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    -- Lo único permitido es anular una vez.
    if old.anulado_en is null and new.anulado_en is not null
        and to_jsonb(new) - array['anulado_en','anulado_por','motivo_anulacion']
          = to_jsonb(old) - array['anulado_en','anulado_por','motivo_anulacion'] then
      return new;
    end if;
  end if;
  raise exception 'Lo contratado no se modifica ni se borra: se anula y se carga de nuevo.' using errcode = '23514';
end $$;
create trigger trg_opcionales_pasajero_control before insert or update or delete on opcionales_pasajero
  for each row execute function controlar_opcional_pasajero();

alter table opcionales_contrato enable row level security;
alter table opcionales_pasajero enable row level security;
-- Sin políticas: solo la conexión del servidor las lee y las escribe.
do $$
declare rol text;
begin
  foreach rol in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = rol) then
      execute format('revoke all on table opcionales_contrato, opcionales_pasajero from %I', rol);
    end if;
  end loop;
end $$;
