-- Identidad explícita del pasajero; las solicitudes anteriores usaban únicamente DNI.
-- No revisa solicitudes, no concede vínculos ni acceso y no modifica sus instantes.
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
