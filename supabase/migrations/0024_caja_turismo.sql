alter table pagos_manuales
  alter column pasajero_id drop not null,
  add column paquete_turismo_id uuid references viajes(id) on delete restrict,
  add column paquete_turismo text,
  add column cliente_turismo text,
  add column tipo_cobro_turismo text,
  add constraint pagos_manuales_destino check (
    (pasajero_id is not null and paquete_turismo_id is null and paquete_turismo is null
      and cliente_turismo is null and tipo_cobro_turismo is null)
    or (pasajero_id is null and caja_sesion_id is not null
      and paquete_turismo is not null and char_length(btrim(paquete_turismo)) between 1 and 200
      and tipo_cobro_turismo is not null and tipo_cobro_turismo in ('sena','total')
      and (cliente_turismo is null or char_length(btrim(cliente_turismo)) between 1 and 120))
  );
create index pagos_manuales_paquete_turismo_idx on pagos_manuales(paquete_turismo_id);

-- Un cobro de Turismo nunca puede imputarse a una cuota estudiantil.
create or replace function validar_imputacion_pago() returns trigger
language plpgsql set search_path = public as $$
declare pago pagos_manuales%rowtype; cuota record; usado_pago bigint; usado_cuota bigint;
begin
  select * into pago from pagos_manuales where id=new.pago_id for update;
  select q.*,c.pasajero_id,c.moneda into cuota from cuotas_pasajeros q
    join cuentas_pasajeros c on c.id=q.cuenta_id where q.id=new.cuota_id for update of q;
  if pago.id is null or cuota.id is null or pago.estado <> 'confirmado' or pago.pasajero_id is distinct from cuota.pasajero_id or pago.moneda <> cuota.moneda then
    raise exception 'El pago y la cuota no corresponden al mismo pasajero o el pago está anulado.' using errcode='23514';
  end if;
  select coalesce(sum(monto_centavos),0) into usado_pago from imputaciones_pagos where pago_id=pago.id;
  select coalesce(sum(i.monto_centavos),0) into usado_cuota from imputaciones_pagos i
    join pagos_manuales p on p.id=i.pago_id where i.cuota_id=cuota.id and p.estado='confirmado';
  if new.monto_centavos > pago.monto_centavos-usado_pago or new.monto_centavos > cuota.monto_centavos-usado_cuota then
    raise exception 'La imputación supera el pago disponible o el saldo de la cuota.' using errcode='23514';
  end if;
  return new;
end $$;
