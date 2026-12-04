alter table reservas_turismo add column pasajeros text[] not null default '{}';
alter table reservas_turismo add constraint reservas_turismo_pasajeros_plazas
  check (cardinality(pasajeros)<=plazas);
