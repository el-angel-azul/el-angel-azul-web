alter table solicitudes_refinanciacion drop constraint solicitudes_refinanciacion_estado_check,
 add constraint solicitudes_refinanciacion_estado_check check (estado in ('pendiente','autorizada','rechazada','aplicada')),
 drop constraint solicitudes_refinanciacion_check,
 add constraint refinanciacion_decision_completa check (
  (estado='pendiente' and num_nonnulls(autoridad,decision,decidida_por,decidida_en,propuesta)=0)
  or (estado in ('autorizada','rechazada','aplicada') and num_nonnulls(autoridad,decision,decidida_por,decidida_en)=4
      and ((estado in ('autorizada','aplicada') and propuesta is not null and jsonb_typeof(propuesta)='object') or
           (estado='rechazada' and propuesta is null)))
 );

alter table cuentas_pasajeros drop constraint cuentas_pasajeros_pasajero_id_key,
 add column revision_cuenta integer not null default 1 check (revision_cuenta>0),
 add column refinanciacion_id uuid unique references solicitudes_refinanciacion(id) on delete restrict,
 add constraint cuenta_pasajero_revision_uk unique (pasajero_id,revision_cuenta),
 add constraint cuenta_revision_origen_check check ((revision_cuenta=1)=(refinanciacion_id is null));

create view cuentas_pasajeros_vigentes with (security_invoker=true) as
 select c.* from cuentas_pasajeros c
 where not exists(select 1 from cuentas_pasajeros newer
   where newer.pasajero_id=c.pasajero_id and newer.revision_cuenta>c.revision_cuenta);

alter table cuotas_pasajeros add column credito_arrastrado_centavos bigint not null default 0
 check (credito_arrastrado_centavos between 0 and monto_centavos);

create table pagos_arrastrados_refinanciacion (
 cuenta_id uuid not null references cuentas_pasajeros(id) on delete restrict,
 pago_id uuid not null references pagos_manuales(id) on delete restrict,
 primary key (cuenta_id,pago_id)
);
create index pagos_arrastrados_pago_idx on pagos_arrastrados_refinanciacion(pago_id);
alter table pagos_arrastrados_refinanciacion enable row level security;
create trigger pago_arrastrado_historial before update or delete on pagos_arrastrados_refinanciacion
 for each row execute function impedir_cambio_cuenta_confirmada();

create or replace function proteger_solicitud_refinanciacion() returns trigger language plpgsql set search_path=public as $$
begin
 if tg_op='UPDATE' and old.estado='autorizada' and new.estado='aplicada'
   and (to_jsonb(new)-'estado')=(to_jsonb(old)-'estado')
   and exists(select 1 from cuentas_pasajeros where refinanciacion_id=old.id and pasajero_id=old.pasajero_id) then
   return new;
 end if;
 if tg_op='DELETE' or old.estado<>'pendiente' or new.estado not in ('autorizada','rechazada') or
   (new.id,new.pasajero_id,new.motivo,new.registrada_por,new.registrada_en)
   is distinct from (old.id,old.pasajero_id,old.motivo,old.registrada_por,old.registrada_en)
 then raise exception 'La solicitud y su decisión se conservan en el historial.' using errcode='23514';
 end if;
 return new;
end $$;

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
  join contratos c on c.id=pp.contrato_id where pp.id=new.plan_id for update of pp;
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

create or replace function validar_imputacion_pago() returns trigger
language plpgsql set search_path = public as $$
declare pago pagos_manuales%rowtype; cuota record; usado_pago bigint; usado_cuota bigint;
begin
  select * into pago from pagos_manuales where id=new.pago_id for update;
  select q.*,c.pasajero_id,c.moneda into cuota from cuotas_pasajeros q
    join cuentas_pasajeros_vigentes c on c.id=q.cuenta_id where q.id=new.cuota_id for update of q;
  if pago.id is null or cuota.id is null or pago.estado <> 'confirmado' or pago.pasajero_id is distinct from cuota.pasajero_id or pago.moneda <> cuota.moneda then
    raise exception 'El pago y la cuota no corresponden al mismo pasajero o el pago está anulado.' using errcode='23514';
  end if;
  if exists(select 1 from pagos_arrastrados_refinanciacion where pago_id=new.pago_id) then
    raise exception 'El cobro ya se aplicó como crédito en una refinanciación.' using errcode='23514';
  end if;
  select coalesce(sum(monto_centavos),0) into usado_pago from imputaciones_pagos where pago_id=pago.id;
  select coalesce(sum(i.monto_centavos),0) into usado_cuota from imputaciones_pagos i
    join pagos_manuales p on p.id=i.pago_id where i.cuota_id=cuota.id and p.estado='confirmado';
  if new.monto_centavos > pago.monto_centavos-usado_pago or new.monto_centavos > cuota.monto_centavos-cuota.credito_arrastrado_centavos-usado_cuota then
    raise exception 'La imputación supera el pago disponible o el saldo de la cuota.' using errcode='23514';
  end if;
  return new;
end $$;

create function proteger_pago_arrastrado() returns trigger language plpgsql set search_path=public as $$
begin
 if new.estado is distinct from old.estado and exists(select 1 from pagos_arrastrados_refinanciacion where pago_id=old.id)
 then raise exception 'El cobro integra una refinanciación aplicada.' using errcode='23514'; end if;
 return new;
end $$;
create trigger pago_arrastrado_no_anulable before update of estado on pagos_manuales
 for each row execute function proteger_pago_arrastrado();
