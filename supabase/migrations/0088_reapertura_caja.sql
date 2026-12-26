-- Reapertura de Caja: si un turno se cierra por error, ese mismo día se reabre el mismo turno.
-- Cada reapertura conserva el cierre anterior con sus números, y quién, cuándo y por qué reabrió.
-- No modifica ni borra cajas, cobros ni egresos existentes. Aplicar en la base oficial solo con autorización.
create table caja_reaperturas (
  id uuid primary key default gen_random_uuid(),
  sesion_id uuid not null references caja_sesiones(id) on delete restrict,
  cerrada_en timestamptz not null,
  cerrada_por text not null,
  arqueo jsonb not null check (jsonb_typeof(arqueo) = 'object'),
  motivo text not null check (char_length(btrim(motivo)) between 3 and 500),
  actor text not null,
  creada_en timestamptz not null default now(),
  unique (sesion_id, cerrada_en)
);
create trigger caja_reapertura_inmutable before update or delete on caja_reaperturas
  for each row execute function impedir_cambio_cuenta_confirmada();

alter table caja_reaperturas enable row level security;
-- Sin políticas: solo la conexión del servidor la lee y la escribe.
do $$
declare rol text;
begin
  foreach rol in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = rol) then
      execute format('revoke all on table caja_reaperturas from %I', rol);
    end if;
  end loop;
end $$;

-- Igual que en 0081, con una única salida: volver a abrir un turno cuyo cierre ya se conservó.
create or replace function public.proteger_caja_sesion() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Las sesiones de caja se conservan como historial.';
  end if;
  if (to_jsonb(new) - array['cerrada_en','cerrada_por','arqueo']) <> (to_jsonb(old) - array['cerrada_en','cerrada_por','arqueo']) then
    raise exception 'La apertura de la caja se conserva como historial.';
  end if;
  if old.cerrada_en is not null and not (new.cerrada_en is null and exists (
    select 1 from caja_reaperturas r where r.sesion_id = old.id
      and (r.cerrada_en, r.cerrada_por, r.arqueo) = (old.cerrada_en, old.cerrada_por, old.arqueo))) then
    raise exception 'El arqueo de una caja cerrada se conserva como historial.';
  end if;
  return new;
end $$;
