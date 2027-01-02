-- Recargo por pago fuera de término, cobrado junto con la cuota y separado de la deuda del viaje.
-- Solo agrega: no modifica ni borra cobros, imputaciones, cuotas ni cuentas existentes.
-- Va después de 0087: usa su vista y su control de opcionales.
-- Aplicar en la base oficial solo con autorización, antes de publicar el código que la usa.

-- Valor general, en un solo lugar. Lo toman los planes y las reincorporaciones nuevas; lo ya cargado conserva el suyo.
create table valor_recargo (
  id boolean primary key default true check (id),
  importe_centavos bigint not null default 2000000 check (importe_centavos between 0 and 99999999999),
  actor text not null default 'sistema',
  updated_at timestamptz not null default now()
);
create trigger trg_valor_recargo_updated_at before update on valor_recargo
  for each row execute function set_updated_at();
insert into valor_recargo default values;

-- Para el recargo vale el día en que la familia transfirió. «fecha» sigue siendo la del cobro en Caja.
alter table pagos_manuales
  add column fecha_transferencia date,
  add constraint pagos_manuales_fecha_transferencia check (
    fecha_transferencia is null or (medio = 'transferencia' and fecha_transferencia <= fecha));

-- La parte de un cobro que pagó el recargo de una cuota. Vale mientras el cobro esté confirmado.
create table recargos_cobrados (
  id uuid primary key,
  pago_id uuid not null references pagos_manuales(id) on delete restrict,
  cuota_id uuid not null references cuotas_pasajeros(id) on delete restrict,
  monto_centavos bigint not null check (monto_centavos between 1 and 99999999999),
  actor_username text not null,
  created_at timestamptz not null default now()
);
create index recargos_cobrados_pago_idx on recargos_cobrados(pago_id);
create index recargos_cobrados_cuota_idx on recargos_cobrados(cuota_id);
create trigger recargo_cobrado_inmutable before update or delete on recargos_cobrados
  for each row execute function impedir_cambio_cuenta_confirmada();

create function validar_recargo_cobrado() returns trigger language plpgsql set search_path = public as $$
declare pago pagos_manuales%rowtype; cuota record; pactado bigint; cobrado bigint;
begin
  select * into pago from pagos_manuales where id = new.pago_id for update;
  select q.numero, c.pasajero_id, c.moneda, c.cronograma into cuota from cuotas_pasajeros q
    join cuentas_pasajeros_vigentes c on c.id = q.cuenta_id where q.id = new.cuota_id for update of q;
  if pago.estado is distinct from 'confirmado' or pago.pasajero_id is distinct from cuota.pasajero_id
      or pago.moneda is distinct from cuota.moneda then
    raise exception 'El cobro y la cuota tienen que ser del mismo pasajero y estar vigentes.' using errcode = '23514';
  end if;
  if exists (select 1 from pagos_arrastrados_refinanciacion where pago_id = pago.id) then
    raise exception 'El cobro ya se aplicó como crédito en una refinanciación.' using errcode = '23514';
  end if;
  select coalesce((item->>'recargo_segundo_centavos')::bigint, 0) into pactado
    from jsonb_array_elements(cuota.cronograma) item where (item->>'numero')::integer = cuota.numero;
  select coalesce(sum(r.monto_centavos), 0) into cobrado from recargos_cobrados r
    join pagos_manuales p on p.id = r.pago_id where r.cuota_id = new.cuota_id and p.estado = 'confirmado';
  if new.monto_centavos > coalesce(pactado, 0) - cobrado then
    raise exception 'El importe supera el recargo de la cuota.' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger recargo_cobrado_validado before insert on recargos_cobrados
  for each row execute function validar_recargo_cobrado();

-- Entre cuotas y recargos no se reparte más que lo cobrado.
create function validar_reparto_pago() returns trigger language plpgsql set search_path = public as $$
declare cobro bigint;
begin
  select monto_centavos into cobro from pagos_manuales where id = new.pago_id for update;
  if new.monto_centavos + (select coalesce(sum(monto_centavos), 0) from imputaciones_pagos where pago_id = new.pago_id)
      + (select coalesce(sum(monto_centavos), 0) from recargos_cobrados where pago_id = new.pago_id) > cobro then
    raise exception 'El reparto supera el importe del cobro.' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger reparto_validado before insert on imputaciones_pagos for each row execute function validar_reparto_pago();
create trigger reparto_validado before insert on recargos_cobrados for each row execute function validar_reparto_pago();

-- El dinero de un opcional no paga recargos del viaje, igual que no paga sus cuotas (regla de 0087).
create trigger trg_recargos_sin_opcional before insert on recargos_cobrados
  for each row execute function impedir_opcional_en_viaje();

-- Lo que cada cobro paga del viaje: el importe sin sus recargos.
-- Conserva las columnas y el filtro de opcionales de la vista de 0087.
do $$
declare columnas text; opcionales boolean;
begin
  select string_agg(case when column_name = 'monto_centavos'
      then '(p.monto_centavos - coalesce((select sum(r.monto_centavos) from recargos_cobrados r where r.pago_id = p.id), 0))::bigint as monto_centavos'
      else format('p.%I', column_name) end, ', ' order by ordinal_position),
    bool_or(column_name = 'opcional_pasajero_id')
    into columnas, opcionales
    from information_schema.columns where table_schema = 'public' and table_name = 'pagos_manuales';
  execute 'create or replace view pagos_viaje with (security_invoker = true) as select ' || columnas || ' from pagos_manuales p'
    || case when opcionales then ' where p.opcional_pasajero_id is null' else '' end;
end $$;

alter table valor_recargo enable row level security;
alter table recargos_cobrados enable row level security;
-- Sin políticas: solo la conexión del servidor las lee y las escribe.
revoke execute on function validar_recargo_cobrado(), validar_reparto_pago() from public;
do $$
declare rol text;
begin
  foreach rol in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = rol) then
      execute format('revoke all on table valor_recargo, recargos_cobrados, pagos_viaje from %I', rol);
    end if;
  end loop;
end $$;
