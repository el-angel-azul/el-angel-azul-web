-- Reincorporación al precio vigente: una versión nueva de la cuenta con lo ya pagado acreditado.
-- No modifica ni borra cuentas, cuotas, cobros ni imputaciones existentes.
create table reincorporaciones (
  id uuid primary key,
  pasajero_id uuid not null references pasajeros(id) on delete restrict,
  cuenta_anterior_id uuid not null references cuentas_pasajeros(id) on delete restrict,
  motivo text not null check (char_length(btrim(motivo)) between 3 and 2000),
  monto_origen text not null check (monto_origen in ('tramo','manual')),
  tramo_desde date,
  monto_vigente_centavos bigint not null check (monto_vigente_centavos > 0 and monto_vigente_centavos <= 99999999999),
  pagado_centavos bigint not null check (pagado_centavos >= 0),
  saldo_centavos bigint not null check (saldo_centavos > 0),
  cronograma jsonb not null,
  actor text not null,
  creada_en timestamptz not null default now(),
  check (monto_vigente_centavos = pagado_centavos + saldo_centavos),
  check ((monto_origen = 'tramo') = (tramo_desde is not null)),
  check (cronograma_cuenta_valido(cronograma, monto_vigente_centavos))
);
create index reincorporaciones_pasajero_idx on reincorporaciones(pasajero_id);
create index reincorporaciones_cuenta_anterior_idx on reincorporaciones(cuenta_anterior_id);

create function conservar_reincorporacion() returns trigger language plpgsql set search_path = public as $$
begin
  raise exception 'Una reincorporación no se modifica ni se borra.' using errcode = '23514';
end $$;
create trigger trg_reincorporaciones_inmutables before update or delete on reincorporaciones
  for each row execute function conservar_reincorporacion();

alter table reincorporaciones enable row level security;
-- Sin políticas: solo la conexión del servidor la lee y la escribe.
do $$
declare rol text;
begin
  foreach rol in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = rol) then
      execute format('revoke all on table reincorporaciones from %I', rol);
    end if;
  end loop;
end $$;

alter table cuentas_pasajeros
  add column reincorporacion_id uuid unique references reincorporaciones(id) on delete restrict,
  drop constraint cuenta_revision_origen_check,
  add constraint cuenta_revision_origen_check check (
    num_nonnulls(refinanciacion_id, reincorporacion_id) = case when revision_cuenta = 1 then 0 else 1 end);

create or replace view cuentas_pasajeros_vigentes with (security_invoker=true) as
 select c.* from cuentas_pasajeros c
 where not exists(select 1 from cuentas_pasajeros newer
   where newer.pasajero_id=c.pasajero_id and newer.revision_cuenta>c.revision_cuenta);

-- Igual que en 0050, con la rama de reincorporación.
create or replace function validar_nueva_cuenta() returns trigger
language plpgsql set search_path = public as $$
declare pasajero pasajeros%rowtype; plan record; offer jsonb; vuelta reincorporaciones%rowtype; previa cuentas_pasajeros%rowtype;
begin
 select * into pasajero from pasajeros where id=new.pasajero_id for update;
 if new.reincorporacion_id is not null then
  select * into vuelta from reincorporaciones where id=new.reincorporacion_id and pasajero_id=new.pasajero_id;
  select * into previa from cuentas_pasajeros where id=vuelta.cuenta_anterior_id and pasajero_id=new.pasajero_id;
  if vuelta.id is null or previa.id is null or pasajero.estado<>'activo'
   or new.revision_cuenta is distinct from previa.revision_cuenta+1
   or new.revision_cuenta<>(select coalesce(max(revision_cuenta),0)+1 from cuentas_pasajeros where pasajero_id=new.pasajero_id)
   or new.contrato_id is distinct from pasajero.contrato_id or new.contrato_id is distinct from previa.contrato_id
   or new.plan_id is distinct from previa.plan_id or new.plan_version is distinct from previa.plan_version
   or new.moneda is distinct from previa.moneda or new.condiciones is distinct from previa.condiciones
   or new.total_centavos is distinct from vuelta.monto_vigente_centavos or new.cronograma is distinct from vuelta.cronograma
  then raise exception 'La cuenta debe corresponder a la reincorporación registrada.' using errcode='23514',constraint='eaa_cuenta_condiciones'; end if;
  new.plan_nombre:=previa.plan_nombre;
  return new;
 end if;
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
