-- Ficha médica del pasajero: datos de salud para la seguridad durante el viaje.
-- Son datos sensibles (Ley 25.326): solo el servidor accede a la tabla (RLS activo sin políticas),
-- cada cambio queda auditado en eventos_administrativos (sin copiar el contenido médico) y
-- toda ficha guardada exige el consentimiento expreso de quien la completa.
create table fichas_medicas (
 pasajero_id uuid primary key references pasajeros(id) on delete restrict,
 revision integer not null check(revision > 0),
 datos jsonb not null check(jsonb_typeof(datos)='object'),
 consentimiento_at timestamptz not null,
 actor_tipo text not null check(actor_tipo in ('familia','agencia')),
 actor_nombre text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table fichas_medicas enable row level security;
comment on table fichas_medicas is 'Datos de salud del pasajero: sensibles, acceso solo desde el servidor, sin exportaciones generales';
