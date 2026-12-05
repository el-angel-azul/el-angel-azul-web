alter table logistica_contingentes add column habitaciones jsonb not null default '[]'::jsonb
  check (jsonb_typeof(habitaciones)='array');
