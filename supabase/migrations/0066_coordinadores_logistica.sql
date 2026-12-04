alter table logistica_contingentes add column coordinadores jsonb not null default '[]'::jsonb
  check (jsonb_typeof(coordinadores) = 'array');
