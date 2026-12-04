alter table logistica_contingentes add column vehiculos jsonb not null default '[]'::jsonb
  check (jsonb_typeof(vehiculos)='array');
