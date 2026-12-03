-- Coordina ediciones del plan sin bloquear las referencias de nuevos pasajeros.
create or replace function validar_nueva_cuenta() returns trigger
language plpgsql set search_path = public as $$
declare pasajero pasajeros%rowtype; plan record; offer jsonb;
begin
 select * into pasajero from pasajeros where id=new.pasajero_id for update;
 if new.refinanciacion_id is not null then
  select propuesta->'plan' into offer from solicitudes_refinanciacion
   where id=new.refinanciacion_id and pasajero_id=new.pasajero_id and estado='autorizada';
  if offer is null or new.revision_cuenta<>(select coalesce(max(revision_cuenta),0)+1 from cuentas_pasajeros where pasajero_id=new.pasajero_id)
   or pasajero.estado<>'activo' or new.contrato_id is distinct from pasajero.contrato_id
   or (offer->>'id')::uuid is distinct from new.plan_id
   or (offer->>'version')::integer is distinct from new.plan_version
   or (offer->>'total_centavos')::bigint is distinct from new.total_centavos
   or offer->'cronograma' is distinct from new.cronograma or offer->>'condiciones' is distinct from new.condiciones
   or not exists(select 1 from planes_pago p join contratos c on c.id=p.contrato_id
     where p.id=new.plan_id and c.id=new.contrato_id and c.estado='activo' and c.viaje_id=pasajero.viaje_id)
  then raise exception 'La cuenta debe corresponder a una refinanciación autorizada.' using errcode='23514',constraint='eaa_cuenta_condiciones'; end if;
  new.plan_nombre:=offer->>'nombre';
  return new;
 end if;
 select pp.nombre,pp.contrato_id,pp.activo,pp.cuotas,cp.*,c.viaje_id,c.estado as contrato_estado
  into plan from planes_pago pp join condiciones_planes cp on cp.plan_id=pp.id
  join contratos c on c.id=pp.contrato_id where pp.id=new.plan_id for no key update of pp;
 if pasajero.id is null or plan.plan_id is null or not plan.activo or plan.contrato_estado <> 'activo'
   or pasajero.plan_pago_id is distinct from new.plan_id or pasajero.contrato_id is distinct from new.contrato_id
   or plan.contrato_id is distinct from new.contrato_id or plan.viaje_id is distinct from pasajero.viaje_id then
  raise exception 'La cuenta debe corresponder al plan, contrato y viaje del pasajero.' using errcode='23514',constraint='eaa_cuenta_origen';
 end if;
 if new.plan_version is distinct from plan.version or new.moneda is distinct from plan.moneda
  or new.total_centavos is distinct from plan.total_centavos or new.cronograma is distinct from plan.cronograma
  or new.condiciones is distinct from plan.condiciones or jsonb_array_length(new.cronograma) <> plan.cuotas then
  raise exception 'Las condiciones del plan cambiaron. Revisalas antes de confirmar la cuenta.' using errcode='23514',constraint='eaa_cuenta_condiciones';
 end if;
 new.plan_nombre := plan.nombre;
 return new;
end $$;
