-- CR-2: la fecha de un cobro decide si una cuota se pagó a tiempo para la mora y entra en
-- cobrado_hoy/cobrado_mes. Esta regla limita la fecha que un usuario puede cargar desde el panel
-- (Pagos y Caja). No aplica a la importación histórica ni a cargas directas por SQL.
--   solo_hoy     -> únicamente la fecha de hoy en Córdoba (por defecto)
--   dias_atras   -> desde hoy menos `dias` hasta hoy
--   fecha_futura -> desde hoy hasta hoy más `dias`
-- Una sola fila (id = true). Los cambios se auditan en eventos_administrativos.
create table regla_fecha_cobro (
  id boolean primary key default true check (id),
  modalidad text not null default 'solo_hoy' check (modalidad in ('solo_hoy','dias_atras','fecha_futura')),
  dias smallint check (dias between 1 and 90),
  actor text not null default 'sistema',
  updated_at timestamptz not null default now(),
  constraint regla_fecha_cobro_dias_segun_modalidad check ((modalidad = 'solo_hoy') = (dias is null))
);
create trigger trg_regla_fecha_cobro_updated_at before update on regla_fecha_cobro
  for each row execute function set_updated_at();
insert into regla_fecha_cobro default values;
alter table regla_fecha_cobro enable row level security;
-- Sin políticas: solo la conexión del servidor la lee y la escribe. 0081 ya revoca los permisos
-- por defecto de anon y authenticated; se repite aquí por si la tabla se crea en otra base.
do $$
declare rol text;
begin
  foreach rol in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = rol) then
      execute format('revoke all on table regla_fecha_cobro from %I', rol);
    end if;
  end loop;
end $$;
