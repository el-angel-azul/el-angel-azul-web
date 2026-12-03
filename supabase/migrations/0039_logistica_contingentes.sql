create table logistica_contingentes (
 id uuid primary key,
 contingente_id uuid not null references contingentes(id) on delete restrict,
 revision integer not null check (revision > 0),
 transporte text not null default '',
 alojamiento text not null default '',
 coordinacion text not null default '',
 itinerario jsonb not null default '[]' check (jsonb_typeof(itinerario)='array'),
 actor text not null,
 creada_en timestamptz not null default now(),
 unique (contingente_id,revision)
);
alter table logistica_contingentes enable row level security;
create trigger logistica_contingente_historial before update or delete on logistica_contingentes
 for each row execute function proteger_actividad_comercial();
