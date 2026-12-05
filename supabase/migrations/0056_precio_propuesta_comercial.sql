alter table propuestas_comerciales
  add column precio_pasajero_centavos bigint
  check (precio_pasajero_centavos between 1 and 99999999999);
