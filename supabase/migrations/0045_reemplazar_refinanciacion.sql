alter table solicitudes_refinanciacion
 drop constraint solicitudes_refinanciacion_estado_check,
 add constraint solicitudes_refinanciacion_estado_check
 check (estado in ('pendiente','autorizada','rechazada','aplicada','reemplazada')),
 drop constraint refinanciacion_decision_completa,
 add constraint refinanciacion_decision_completa check (
  (estado='pendiente' and num_nonnulls(autoridad,decision,decidida_por,decidida_en,propuesta)=0)
  or (estado in ('autorizada','rechazada','aplicada','reemplazada') and num_nonnulls(autoridad,decision,decidida_por,decidida_en)=4
      and ((estado in ('autorizada','aplicada','reemplazada') and propuesta is not null and jsonb_typeof(propuesta)='object') or
           (estado='rechazada' and propuesta is null)))
 ),
 add column reemplazada_por_id uuid unique,
 add column motivo_reemplazo text check (char_length(btrim(motivo_reemplazo)) between 3 and 2000),
 add column reemplazo_actor text,
 add column reemplazada_en timestamptz,
 add constraint refinanciacion_reemplazo_completo check (
   (estado='reemplazada' and num_nonnulls(reemplazada_por_id,motivo_reemplazo,reemplazo_actor,reemplazada_en)=4 and id<>reemplazada_por_id)
   or (estado<>'reemplazada' and num_nonnulls(reemplazada_por_id,motivo_reemplazo,reemplazo_actor,reemplazada_en)=0)
 ),
 add constraint refinanciacion_pasajero_id_uk unique (pasajero_id,id),
 add constraint refinanciacion_sucesora_fk foreign key (pasajero_id,reemplazada_por_id)
   references solicitudes_refinanciacion(pasajero_id,id) on delete restrict deferrable initially deferred;

create index refinanciacion_sucesora_idx on solicitudes_refinanciacion(pasajero_id,reemplazada_por_id);

create or replace function proteger_solicitud_refinanciacion() returns trigger language plpgsql set search_path=public as $$
begin
 if tg_op='UPDATE' and old.estado='autorizada' then
  if new.estado='aplicada' and (to_jsonb(new)-'estado')=(to_jsonb(old)-'estado')
    and exists(select 1 from cuentas_pasajeros where refinanciacion_id=old.id and pasajero_id=old.pasajero_id) then
   return new;
  end if;
  if new.estado='reemplazada'
    and (to_jsonb(new)-array['estado','reemplazada_por_id','motivo_reemplazo','reemplazo_actor','reemplazada_en'])=(to_jsonb(old)-array['estado','reemplazada_por_id','motivo_reemplazo','reemplazo_actor','reemplazada_en'])
    and not exists(select 1 from cuentas_pasajeros where refinanciacion_id=old.id) then
   return new;
  end if;
 end if;
 if tg_op='DELETE' or old.estado<>'pendiente' or new.estado not in ('autorizada','rechazada') or
   (new.id,new.pasajero_id,new.motivo,new.registrada_por,new.registrada_en)
   is distinct from (old.id,old.pasajero_id,old.motivo,old.registrada_por,old.registrada_en)
 then raise exception 'La solicitud y su decisión se conservan en el historial.' using errcode='23514';
 end if;
 return new;
end $$;
