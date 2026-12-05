-- Identidad explícita del pasajero; las solicitudes anteriores usaban únicamente DNI.
-- No revisa solicitudes, no concede vínculos ni acceso y no modifica sus instantes.
-- Una relación heredada incompatible necesita revisión explícita; no se repara
-- ni se infiere un tipo a partir del pasajero elegido en una revisión anterior.
do $$
begin
 if exists (
  select 1 from fichas_tutor f
  left join pasajeros p on p.id=f.pasajero_id
  left join personas pe on pe.id=p.persona_id
  where f.pasajero_id is not null and
   (pe.id is null or pe.tipo_documento<>'DNI' or pe.numero_documento<>f.pasajero_numero_documento)
 ) then
  raise exception 'La migración requiere revisar solicitudes de tutor con identidad vinculada incompatible.'
   using errcode='23514',constraint='eaa_tutor_heredado_identidad';
 end if;
end $$;
alter table fichas_tutor add column pasajero_tipo_documento text not null default 'DNI';
alter table fichas_tutor drop constraint fichas_tutor_pasajero_numero_documento_check;
alter table fichas_tutor add constraint fichas_tutor_pasajero_identidad_ck check (
 (pasajero_tipo_documento='DNI' and pasajero_numero_documento ~ '^[0-9]{7,8}$') or
 (pasajero_tipo_documento='Pasaporte' and pasajero_numero_documento ~ '^[A-Z0-9]{6,15}$') or
 (pasajero_tipo_documento in ('LC','LE') and pasajero_numero_documento ~ '^[0-9]{6,8}$')
);
drop index fichas_tutor_vigente_uk;
create unique index fichas_tutor_vigente_uk on fichas_tutor(
 pasajero_tipo_documento,pasajero_numero_documento,tipo_documento,numero_documento,pasajero_id
) nulls not distinct where estado_revision<>'rechazada';
