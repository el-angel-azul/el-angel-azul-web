create table reuniones_comerciales (
 id uuid primary key,
 oportunidad_id uuid not null references oportunidades_estudiantiles(id) on delete restrict,
 fecha_hora timestamptz not null,
 lugar text not null check (char_length(btrim(lugar)) between 3 and 200),
 estado text not null default 'programada' check (estado in ('programada','realizada','cancelada')),
 version integer not null default 1 check (version > 0)
);
create index reuniones_oportunidad_idx on reuniones_comerciales(oportunidad_id);
create index reuniones_fecha_idx on reuniones_comerciales(fecha_hora,id) where estado='programada';
alter table reuniones_comerciales enable row level security;
