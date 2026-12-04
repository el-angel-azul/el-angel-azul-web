-- Adaptación de la lista autorizada del PR #84 al orden de desarrollo.
-- Cada revisión conserva el control previo que se revisó en ese momento.
create table autorizaciones_lista_contingente (
  id uuid primary key,
  contingente_id uuid not null references contingentes(id) on delete restrict,
  revision integer not null check (revision > 0),
  pasajeros jsonb not null check (jsonb_typeof(pasajeros) = 'array'),
  pendientes integer not null check (pendientes >= 0),
  observaciones text not null default '' check (char_length(observaciones) <= 2000),
  actor text not null,
  creada_en timestamptz not null default now(),
  unique (contingente_id, revision),
  check (pendientes <= jsonb_array_length(pasajeros)),
  check (pendientes = 0 or char_length(btrim(observaciones)) >= 3)
);

alter table autorizaciones_lista_contingente enable row level security;

create trigger autorizacion_lista_historial
  before update or delete on autorizaciones_lista_contingente
  for each row execute function proteger_actividad_comercial();
