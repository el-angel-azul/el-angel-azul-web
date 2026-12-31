-- Nueva tabla aislada: no altera pasajeros, contratos ni finanzas existentes.
create table consultas_campana_estudiantil (
  id uuid primary key,
  datos jsonb not null check(jsonb_typeof(datos)='object'),
  estado text not null default 'pendiente' check(estado in ('pendiente','contactada','cerrada')),
  created_at timestamptz not null default now(),
  check(datos->>'rol' in ('madre','padre','tutor','estudiante','docente')),
  check(datos->>'destino' in ('camboriu','carlos-paz','bariloche')),
  check(datos->>'consentimiento' = 'true')
);
create index consultas_campana_pendientes_idx on consultas_campana_estudiantil(estado,created_at desc);
alter table consultas_campana_estudiantil enable row level security;
-- Sin política anónima: lectura/escritura solo desde el servidor autorizado.
revoke all on consultas_campana_estudiantil from public;
