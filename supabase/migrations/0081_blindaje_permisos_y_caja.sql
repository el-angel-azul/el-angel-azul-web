-- Auditoría 08/12: blindaje de permisos y de Caja. Aplicar en la base oficial solo con autorización.
-- Es re-ejecutable: las funciones se reemplazan y los triggers se recrean.
-- En producción: correrla en un horario sin uso de Caja, dentro de
--   begin; set local lock_timeout = '5s'; <esta migración> commit;
-- (los drop/create trigger toman un lock exclusivo breve sobre 5 tablas). Después, revisar
--   select pg_get_userbyid(defaclrole), defaclobjtype, defaclacl from pg_default_acl
--   where defaclnamespace = 'public'::regnamespace;
-- por si quedan permisos por defecto de otro rol (por ejemplo supabase_admin).

-- DB-1: el único cliente es server.js con la conexión del servidor. Los roles de la API
-- pública de Supabase (anon, authenticated) no necesitan ningún permiso sobre public:
-- así una tabla nueva sin RLS o una política permisiva no queda expuesta por la anon key.
do $$
declare rol text;
begin
  foreach rol in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = rol) then
      execute format('revoke all on all tables in schema public from %I', rol);
      execute format('revoke all on all sequences in schema public from %I', rol);
      execute format('revoke execute on all functions in schema public from %I', rol);
      execute format('alter default privileges in schema public revoke all on tables from %I', rol);
      execute format('alter default privileges in schema public revoke all on sequences from %I', rol);
      execute format('alter default privileges in schema public revoke execute on functions from %I', rol);
    end if;
  end loop;
end $$;
-- anon y authenticated heredan el EXECUTE que PUBLIC tiene por defecto sobre las funciones.
revoke execute on all functions in schema public from public;
alter default privileges in schema public revoke execute on functions from public;

-- DB-9: misma convención que el resto de las funciones de trigger.
alter function public.proteger_identidad_administrativa() set search_path = public;

-- DB-2: el arqueo cerrado, los egresos, los cobros y sus conciliaciones y correcciones
-- se conservan como historial también ante un UPDATE o DELETE directo en SQL.
-- No se agrega una guarda de "sesión abierta" al insertar: la importación histórica
-- carga cobros y egresos de turnos ya cerrados; esa regla la aplica cash-register.js.

-- Una sesión abierta solo puede cerrarse una vez; después su arqueo no cambia.
create or replace function public.proteger_caja_sesion() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Las sesiones de caja se conservan como historial.';
  end if;
  if old.cerrada_en is not null then
    raise exception 'El arqueo de una caja cerrada se conserva como historial.';
  end if;
  if (to_jsonb(new) - array['cerrada_en','cerrada_por','arqueo']) <> (to_jsonb(old) - array['cerrada_en','cerrada_por','arqueo']) then
    raise exception 'La apertura de la caja se conserva como historial.';
  end if;
  return new;
end $$;
drop trigger if exists caja_sesion_inmutable on caja_sesiones;
create trigger caja_sesion_inmutable before update or delete on caja_sesiones
  for each row execute function proteger_caja_sesion();

-- Un cobro solo cambia para anularse, con quién y por qué; nunca se borra.
create or replace function public.proteger_pago_manual() returns trigger
language plpgsql set search_path = public as $$
declare editables text[] := array['estado','anulado_por','motivo_anulacion','updated_at'];
begin
  if tg_op = 'DELETE' then
    raise exception 'Los cobros se conservan como historial: se anulan con motivo.';
  end if;
  if (to_jsonb(new) - editables) <> (to_jsonb(old) - editables)
     or (new.estado is distinct from old.estado and not (old.estado = 'confirmado' and new.estado = 'anulado'))
     or (old.estado = 'anulado' and (new.anulado_por, new.motivo_anulacion) is distinct from (old.anulado_por, old.motivo_anulacion)) then
    raise exception 'Un cobro registrado solo puede anularse con motivo; sus datos se conservan como historial.';
  end if;
  return new;
end $$;
drop trigger if exists pago_manual_inmutable on pagos_manuales;
create trigger pago_manual_inmutable before update or delete on pagos_manuales
  for each row execute function proteger_pago_manual();

-- Egresos, conciliaciones bancarias y correcciones de caja cerrada no se editan ni se borran.
drop trigger if exists caja_egreso_inmutable on caja_egresos;
create trigger caja_egreso_inmutable before update or delete on caja_egresos
  for each row execute function impedir_cambio_cuenta_confirmada();
drop trigger if exists conciliacion_transferencia_inmutable on conciliaciones_transferencia;
create trigger conciliacion_transferencia_inmutable before update or delete on conciliaciones_transferencia
  for each row execute function impedir_cambio_cuenta_confirmada();
drop trigger if exists correccion_caja_inmutable on correcciones_caja;
create trigger correccion_caja_inmutable before update or delete on correcciones_caja
  for each row execute function impedir_cambio_cuenta_confirmada();
