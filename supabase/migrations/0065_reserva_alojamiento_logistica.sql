alter table logistica_contingentes add column reserva_alojamiento jsonb
  check (reserva_alojamiento is null or jsonb_typeof(reserva_alojamiento)='object');
