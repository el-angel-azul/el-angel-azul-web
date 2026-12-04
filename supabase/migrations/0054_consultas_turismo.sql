-- Consultas del Turismo Tradicional: pedidos de información antes de una reserva.
-- El paquete es opcional (consulta general) y siempre del tradicional; se exige al
-- menos un medio de contacto.
create table consultas_turismo (
  id uuid primary key,
  paquete_id uuid references viajes(id) on delete restrict,
  cliente text not null check (char_length(btrim(cliente)) between 1 and 150),
  telefono text not null default '',
  email text not null default '',
  mensaje text not null check (char_length(btrim(mensaje)) between 1 and 1000),
  estado text not null check (estado in ('nueva','en_curso','convertida','descartada')),
  updated_at timestamptz not null default now(),
  check (btrim(telefono)<>'' or btrim(email)<>'')
);
create index consultas_turismo_paquete_idx on consultas_turismo (paquete_id);
create index consultas_turismo_estado_idx on consultas_turismo (estado,updated_at desc);
create trigger trg_consultas_turismo_updated_at before update on consultas_turismo
  for each row execute function set_updated_at();
alter table consultas_turismo enable row level security;
