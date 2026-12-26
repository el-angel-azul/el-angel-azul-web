-- Volver después de una baja: la reincorporación queda vinculada con la baja que revierte.
-- No modifica ni borra solicitudes, liquidaciones, bajas, devoluciones ni cobros existentes.
-- Aplicar en la base oficial solo con autorización, después de la 0090 y antes de publicar el código que la usa.
alter table reincorporaciones
  add column baja_revertida_id uuid unique references bajas_ejecutadas(solicitud_id) on delete restrict;

-- Una baja está vigente mientras ninguna reincorporación la revierta.
create view bajas_vigentes with (security_invoker=true) as
 select b.* from bajas_ejecutadas b
 where not exists(select 1 from reincorporaciones r where r.baja_revertida_id=b.solicitud_id);

-- Lo que se devolvió en bajas ya revertidas: salió de Caja, así que no cuenta como pagado.
create view devoluciones_revertidas with (security_invoker=true) as
 select b.pasajero_id,sum(d.monto_centavos)::bigint as monto_centavos
 from reincorporaciones r join bajas_ejecutadas b on b.solicitud_id=r.baja_revertida_id
 join caja_devoluciones d on d.solicitud_id=b.solicitud_id
 group by b.pasajero_id;

do $$
declare rol text;
begin
  foreach rol in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = rol) then
      execute format('revoke all on table bajas_vigentes, devoluciones_revertidas from %I', rol);
    end if;
  end loop;
end $$;

-- Más de una baja por pasajero, pero una sola vigente. El bloqueo del pasajero ordena los pedidos simultáneos.
alter table bajas_ejecutadas drop constraint bajas_ejecutadas_pasajero_id_key;
create function validar_baja_unica() returns trigger language plpgsql set search_path=public as $$
begin
 perform 1 from pasajeros where id=new.pasajero_id for update;
 if exists(select 1 from bajas_vigentes where pasajero_id=new.pasajero_id) then
  raise exception 'El pasajero ya tiene una baja vigente.' using errcode='23514',constraint='eaa_baja_vigente_unica';
 end if;
 return new;
end $$;
create trigger bajas_ejecutadas_una_vigente before insert on bajas_ejecutadas
 for each row execute function validar_baja_unica();

-- La solicitud de una baja revertida sigue «autorizada» como historial: ya no ocupa el lugar del trámite abierto.
drop index solicitudes_baja_en_tramite_uk;
create function validar_solicitud_baja_unica() returns trigger language plpgsql set search_path=public as $$
begin
 perform 1 from pasajeros where id=new.pasajero_id for update;
 if new.estado in ('pendiente','autorizada') and exists(select 1 from solicitudes_baja s
   where s.pasajero_id=new.pasajero_id and s.estado in ('pendiente','autorizada')
     and not exists(select 1 from reincorporaciones r where r.baja_revertida_id=s.id)) then
  raise exception 'Ya hay una solicitud de baja en trámite para este pasajero.' using errcode='23514',constraint='eaa_baja_en_tramite_unica';
 end if;
 return new;
end $$;
create trigger solicitudes_baja_una_en_tramite before insert on solicitudes_baja
 for each row execute function validar_solicitud_baja_unica();

-- Con una baja vigente, la reincorporación tiene que indicar cuál revierte y no puede quedar plata por entregar.
create function validar_vuelta_de_baja() returns trigger language plpgsql set search_path=public as $$
declare baja bajas_vigentes%rowtype;
begin
 perform 1 from pasajeros where id=new.pasajero_id for update;
 select * into baja from bajas_vigentes where pasajero_id=new.pasajero_id;
 if new.baja_revertida_id is distinct from baja.solicitud_id then
  raise exception 'La reincorporación tiene que revertir la baja vigente del pasajero.' using errcode='23514',constraint='eaa_vuelta_baja_vigente';
 end if;
 if baja.devolucion_pendiente_centavos>0
   and not exists(select 1 from caja_devoluciones where solicitud_id=baja.solicitud_id) then
  raise exception 'La baja tiene una devolución sin entregar.' using errcode='23514',constraint='eaa_vuelta_devolucion_pendiente';
 end if;
 return new;
end $$;
create trigger reincorporaciones_vuelta_de_baja before insert on reincorporaciones
 for each row execute function validar_vuelta_de_baja();

-- Igual que en 0031, mirando solo la baja vigente: una baja revertida ya no fija el estado del pasajero.
create or replace function conservar_baja_ejecutada() returns trigger
language plpgsql set search_path=public as $$
begin
 if exists(select 1 from bajas_vigentes where pasajero_id=old.id) then
   if new.estado <> 'baja' then
     raise exception 'La baja ejecutada debe conservar su historial.' using errcode='23514',constraint='eaa_baja_conserva_historial';
   end if;
 elsif new.estado='baja' and old.estado<>'baja' and exists(select 1 from cuentas_pasajeros where pasajero_id=old.id) then
   raise exception 'Ejecutá la baja desde la solicitud con liquidación aprobada.' using errcode='23514',constraint='eaa_baja_requiere_ejecucion';
 end if;
 return new;
end $$;
