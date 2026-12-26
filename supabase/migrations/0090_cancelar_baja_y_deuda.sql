-- Una baja autorizada que no se concretó se puede cancelar, y la baja con cuotas vencidas
-- registra la deuda. No modifica solicitudes, bajas, cobros ni imputaciones existentes.
alter table solicitudes_baja
  add column cancelada_por text,
  add column cancelada_en timestamptz,
  add column cancelacion_motivo text,
  drop constraint solicitudes_baja_estado_check,
  drop constraint solicitudes_baja_check,
  add constraint solicitudes_baja_estado_check check (estado in ('pendiente','autorizada','rechazada','cancelada')),
  add constraint solicitudes_baja_check check (
    (estado='pendiente' and num_nonnulls(decidida_por,decidida_en,decision,nombre_autoriza,cuenta_al_decidir)=0)
    or (estado in ('autorizada','rechazada','cancelada') and num_nonnulls(decidida_por,decidida_en,decision,nombre_autoriza,cuenta_al_decidir)=5
        and char_length(btrim(decision)) between 3 and 2000
        and char_length(btrim(nombre_autoriza)) between 2 and 120)
  ),
  add constraint solicitudes_baja_cancelacion_check check (
    (estado='cancelada' and num_nonnulls(cancelada_por,cancelada_en,cancelacion_motivo)=3
      and char_length(btrim(cancelacion_motivo)) between 3 and 2000)
    or (estado<>'cancelada' and num_nonnulls(cancelada_por,cancelada_en,cancelacion_motivo)=0)
  );

-- Igual que en 0057, más el único cambio admitido después de decidir: autorizada → cancelada.
create or replace function proteger_historial_solicitud_baja() returns trigger
language plpgsql set search_path=public as $$
begin
 if tg_op='DELETE' or old.estado not in ('pendiente','autorizada') then
  raise exception 'El historial de solicitudes de baja se conserva.' using errcode='23514';
 end if;
 if (new.id,new.pasajero_id,new.canal,new.motivo,new.registrada_por,new.registrada_en,new.escrito_documento_id)
   is distinct from (old.id,old.pasajero_id,old.canal,old.motivo,old.registrada_por,old.registrada_en,old.escrito_documento_id) then
  raise exception 'El pedido original de baja se conserva.' using errcode='23514';
 end if;
 if old.estado='pendiente' and new.estado='cancelada' then
  raise exception 'Solo se cancela una solicitud de baja autorizada.' using errcode='23514';
 end if;
 if old.estado='autorizada' and (new.estado<>'cancelada'
   or (new.decidida_por,new.decidida_en,new.decision,new.nombre_autoriza,new.cuenta_al_decidir)
     is distinct from (old.decidida_por,old.decidida_en,old.decision,old.nombre_autoriza,old.cuenta_al_decidir)
   or exists(select 1 from bajas_ejecutadas where solicitud_id=old.id)) then
  raise exception 'El historial de solicitudes de baja se conserva.' using errcode='23514';
 end if;
 return new;
end $$;

-- Hasta ahora la baja exigía no tener cuotas vencidas impagas: las ya ejecutadas quedan en cero.
alter table bajas_ejecutadas
  add column deuda_vencida_centavos bigint not null default 0,
  add constraint bajas_ejecutadas_deuda_vencida_check
    check (deuda_vencida_centavos between 0 and saldo_cancelado_centavos);
