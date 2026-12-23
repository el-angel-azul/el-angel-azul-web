-- Cobro de opcionales con saldo propio, separado de la cuenta del viaje. Solo agrega: no modifica ni borra datos.
-- Aplicar en la base oficial solo con autorización, antes de publicar el código que la usa.
-- Correrla sin uso de Caja, dentro de begin; set local lock_timeout = '5s'; ... commit; (bloquea pagos_manuales un instante).

-- Hay opcionales en pesos y en dólares.
alter table opcionales_contrato drop constraint opcionales_contrato_moneda_check,
  add constraint opcionales_contrato_moneda_check check (moneda in ('ARS','USD'));
alter table opcionales_pasajero drop constraint opcionales_pasajero_moneda_check,
  add constraint opcionales_pasajero_moneda_check check (moneda in ('ARS','USD'));

-- Un cobro del libro paga como máximo un opcional. Nulo en todos los cobros del viaje.
alter table pagos_manuales
  add column opcional_pasajero_id uuid references opcionales_pasajero(id) on delete restrict,
  add constraint pagos_manuales_opcional check (
    opcional_pasajero_id is null or (pasajero_id is not null and caja_sesion_id is not null));
create index pagos_manuales_opcional_idx on pagos_manuales (opcional_pasajero_id);

-- Los cobros que cuentan para la cuenta del viaje.
create view pagos_viaje with (security_invoker = true) as
  select * from pagos_manuales where opcional_pasajero_id is null;

-- Cada cambio de financiación es una revisión nueva. El recargo forma parte de lo que se debe.
create table financiaciones_opcionales (
  id uuid primary key,
  opcional_pasajero_id uuid not null references opcionales_pasajero(id) on delete restrict,
  revision integer not null check (revision > 0),
  recargo_centavos bigint not null check (recargo_centavos between 0 and 99999999999),
  total_centavos bigint not null check (total_centavos > 0),
  cuotas jsonb not null check (jsonb_typeof(cuotas) = 'array'),
  actor_username text not null,
  created_at timestamptz not null default now(),
  unique (opcional_pasajero_id, revision)
);

-- Lo cobrado de un opcional, en la moneda del opcional.
create function cobrado_opcional(uuid) returns bigint language sql stable set search_path = public as $$
  select coalesce(sum(case when o.moneda = 'ARS' then p.monto_centavos else p.recibido_centavos end), 0)::bigint
  from pagos_manuales p join opcionales_pasajero o on o.id = p.opcional_pasajero_id
  where p.opcional_pasajero_id = $1 and p.estado = 'confirmado'
$$;

create function validar_financiacion_opcional() returns trigger language plpgsql set search_path = public as $$
declare opcional opcionales_pasajero%rowtype; suma numeric; invalidas integer;
begin
  select * into opcional from opcionales_pasajero where id = new.opcional_pasajero_id for update;
  if opcional.anulado_en is not null or exists (select 1 from pasajeros where id = opcional.pasajero_id and estado <> 'activo') then
    raise exception 'El opcional está anulado o el pasajero está dado de baja.' using errcode = '23514', constraint = 'eaa_opcional';
  end if;
  if new.revision <> 1 + coalesce((select max(revision) from financiaciones_opcionales
      where opcional_pasajero_id = opcional.id), 0) then
    raise exception 'La financiación cambió. Volvé a consultarla.' using errcode = '23514', constraint = 'eaa_opcional';
  end if;
  select sum((c.item->>'importe_centavos')::bigint), count(*) filter (where (c.item->>'numero')::integer is distinct from c.orden::integer
      or (c.item->>'vencimiento')::date is null or coalesce((c.item->>'importe_centavos')::bigint, 0) <= 0)
    into suma, invalidas from jsonb_array_elements(new.cuotas) with ordinality as c(item, orden);
  if new.total_centavos <> opcional.precio_centavos + new.recargo_centavos or suma is distinct from new.total_centavos::numeric
      or invalidas > 0 or cobrado_opcional(opcional.id) > new.total_centavos then
    raise exception 'Las cuotas tienen que sumar el precio del opcional más el recargo.' using errcode = '23514', constraint = 'eaa_opcional';
  end if;
  return new;
end $$;
create trigger trg_financiaciones_opcionales_validar before insert on financiaciones_opcionales
  for each row execute function validar_financiacion_opcional();
create trigger trg_financiaciones_opcionales_historial before update or delete on financiaciones_opcionales
  for each row execute function impedir_cambio_cuenta_confirmada();

create function validar_cobro_opcional() returns trigger language plpgsql set search_path = public as $$
declare opcional opcionales_pasajero%rowtype; total bigint; importe bigint;
begin
  select * into opcional from opcionales_pasajero where id = new.opcional_pasajero_id for update;
  -- El reintento de un cobro ya guardado sigue hasta el «on conflict» del libro.
  if exists (select 1 from pagos_manuales where id = new.id) then return new; end if;
  if opcional.pasajero_id is distinct from new.pasajero_id then
    raise exception 'El opcional no es de ese pasajero.' using errcode = '23514', constraint = 'eaa_opcional';
  end if;
  if opcional.anulado_en is not null or exists (select 1 from pasajeros where id = opcional.pasajero_id and estado <> 'activo') then
    raise exception 'El opcional está anulado o el pasajero está dado de baja.' using errcode = '23514', constraint = 'eaa_opcional';
  end if;
  if opcional.moneda <> 'ARS' and new.moneda_recibida is distinct from opcional.moneda then
    raise exception 'Este opcional se cobra en %.', opcional.moneda using errcode = '23514', constraint = 'eaa_opcional';
  end if;
  total := coalesce((select total_centavos from financiaciones_opcionales where opcional_pasajero_id = opcional.id
    order by revision desc limit 1), opcional.precio_centavos);
  importe := case when opcional.moneda = 'ARS' then new.monto_centavos else new.recibido_centavos end;
  if new.estado = 'confirmado' and importe > total - cobrado_opcional(opcional.id) then
    raise exception 'El importe supera lo que falta pagar de este opcional.' using errcode = '23514', constraint = 'eaa_opcional';
  end if;
  return new;
end $$;
create trigger trg_pagos_manuales_opcional before insert on pagos_manuales
  for each row when (new.opcional_pasajero_id is not null) execute function validar_cobro_opcional();

-- El dinero de un opcional nunca paga cuotas del viaje.
create function impedir_opcional_en_viaje() returns trigger language plpgsql set search_path = public as $$
begin
  if exists (select 1 from pagos_manuales where id = new.pago_id and opcional_pasajero_id is not null) then
    raise exception 'El cobro de un opcional no se aplica a la cuenta del viaje.' using errcode = '23514', constraint = 'eaa_opcional';
  end if;
  return new;
end $$;
create trigger trg_imputaciones_sin_opcional before insert on imputaciones_pagos
  for each row execute function impedir_opcional_en_viaje();
create trigger trg_arrastre_sin_opcional before insert on pagos_arrastrados_refinanciacion
  for each row execute function impedir_opcional_en_viaje();

create function impedir_anular_opcional_cobrado() returns trigger language plpgsql set search_path = public as $$
begin
  if exists (select 1 from pagos_manuales where opcional_pasajero_id = old.id and estado = 'confirmado') then
    raise exception 'El opcional tiene cobros registrados: no se puede anular.' using errcode = '23514', constraint = 'eaa_opcional';
  end if;
  return new;
end $$;
create trigger trg_opcionales_pasajero_cobrado before update on opcionales_pasajero
  for each row when (old.anulado_en is null and new.anulado_en is not null)
  execute function impedir_anular_opcional_cobrado();

alter table financiaciones_opcionales enable row level security;
-- Sin políticas: solo la conexión del servidor las lee y las escribe.
revoke execute on function cobrado_opcional(uuid), validar_financiacion_opcional(), validar_cobro_opcional(),
  impedir_opcional_en_viaje(), impedir_anular_opcional_cobrado() from public;
do $$
declare rol text;
begin
  foreach rol in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = rol) then
      execute format('revoke all on table financiaciones_opcionales, pagos_viaje from %I', rol);
    end if;
  end loop;
end $$;
