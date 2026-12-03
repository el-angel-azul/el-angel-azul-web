alter table propuestas_comerciales add constraint propuestas_oportunidad_id_uk unique (oportunidad_id,id);
alter table oportunidades_estudiantiles add column propuesta_cierre_id uuid
 references autorizaciones_propuestas_comerciales(propuesta_id) on delete restrict;
alter table oportunidades_estudiantiles add constraint oportunidad_propuesta_cierre_fk
 foreign key (id,propuesta_cierre_id) references propuestas_comerciales(oportunidad_id,id) on delete restrict;
alter table oportunidades_estudiantiles add constraint oportunidad_propuesta_cierre_estado_check
 check (propuesta_cierre_id is null or estado='ganada');
create index oportunidad_propuesta_cierre_idx on oportunidades_estudiantiles(propuesta_cierre_id);
create index oportunidad_propuesta_propia_idx on oportunidades_estudiantiles(id,propuesta_cierre_id);

create function proteger_origen_comercial() returns trigger language plpgsql set search_path=public as $$
begin
 if old.estado='ganada' and (new.estado,new.colegio_id,new.vendedor,new.contrato_id,new.propuesta_cierre_id)
   is distinct from (old.estado,old.colegio_id,old.vendedor,old.contrato_id,old.propuesta_cierre_id) then
   raise exception 'El origen comercial del contrato debe conservarse.' using errcode='23514';
 end if;
 return new;
end $$;
create trigger oportunidad_origen_comercial before update on oportunidades_estudiantiles
 for each row execute function proteger_origen_comercial();
