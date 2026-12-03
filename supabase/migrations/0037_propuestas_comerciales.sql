create table propuestas_comerciales (
 id uuid primary key,
 oportunidad_id uuid not null references oportunidades_estudiantiles(id) on delete restrict,
 revision integer not null check (revision > 0),
 titulo text not null check (char_length(btrim(titulo)) between 3 and 120),
 alcance text not null check (char_length(btrim(alcance)) between 3 and 4000),
 condiciones text not null check (char_length(btrim(condiciones)) between 3 and 4000),
 vigente_hasta date not null,
 creada_por text not null,
 creada_en timestamptz not null default now(),
 unique (oportunidad_id,revision)
);
create table autorizaciones_propuestas_comerciales (
 propuesta_id uuid primary key references propuestas_comerciales(id) on delete restrict,
 autorizada_por text not null,
 autorizada_en timestamptz not null default now()
);
alter table propuestas_comerciales enable row level security;
alter table autorizaciones_propuestas_comerciales enable row level security;
create trigger propuesta_comercial_historial before update or delete on propuestas_comerciales
 for each row execute function proteger_actividad_comercial();
create trigger autorizacion_propuesta_historial before update or delete on autorizaciones_propuestas_comerciales
 for each row execute function proteger_actividad_comercial();
