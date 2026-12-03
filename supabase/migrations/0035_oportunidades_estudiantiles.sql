create table oportunidades_estudiantiles (
 id uuid primary key,
 colegio_id uuid not null references colegios(id) on delete restrict,
 titulo text not null check (char_length(btrim(titulo)) between 3 and 120),
 vendedor text not null check (vendedor ~ '^(admin|agente[1-5])$'),
 estado text not null default 'contacto' check (estado in ('contacto','reunion','propuesta','ganada','perdida')),
 contrato_id uuid unique references contratos(id) on delete restrict,
 version integer not null default 1 check (version > 0),
 creado_en timestamptz not null default now(),
 actualizado_en timestamptz not null default now(),
 check ((estado='ganada') = (contrato_id is not null))
);
create index oportunidades_colegio_idx on oportunidades_estudiantiles(colegio_id);
create index oportunidades_vendedor_fecha_idx on oportunidades_estudiantiles(vendedor,actualizado_en desc,id desc);
alter table oportunidades_estudiantiles enable row level security;

create table actividades_comerciales (
 id uuid primary key,
 oportunidad_id uuid not null references oportunidades_estudiantiles(id) on delete restrict,
 tipo text not null check (tipo in ('contacto','reunion','propuesta','ganada','perdida','asignacion')),
 detalle text not null check (char_length(btrim(detalle)) between 3 and 2000),
 actor text not null,
 datos jsonb not null default '{}'::jsonb,
 creado_en timestamptz not null default now()
);
create index actividades_oportunidad_fecha_idx on actividades_comerciales(oportunidad_id,creado_en desc,id desc);
alter table actividades_comerciales enable row level security;
create function proteger_actividad_comercial() returns trigger language plpgsql set search_path=public as $$
begin
 raise exception 'El historial comercial es permanente.' using errcode='23514';
end $$;
create trigger actividad_comercial_historial before update or delete on actividades_comerciales
 for each row execute function proteger_actividad_comercial();
