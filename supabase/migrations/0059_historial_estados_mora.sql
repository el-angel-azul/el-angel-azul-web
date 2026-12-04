create table historial_estados_mora (
  id bigint generated always as identity primary key,
  pasajero_id uuid not null references pasajeros(id) on delete restrict,
  estado text not null check (estado in (
    'al_dia','sin_regla','calendario_incompleto','cuotas_vencidas',
    'suspendido','pendiente_rehabilitacion','sin_cuenta','no_activo'
  )),
  observado_el date not null,
  datos jsonb not null check (jsonb_typeof(datos)='object'),
  creado_en timestamptz not null default clock_timestamp()
);
alter table historial_estados_mora enable row level security;
create index historial_estados_mora_pasajero_idx on historial_estados_mora(pasajero_id,id desc);
