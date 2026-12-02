-- Los correlativos se habilitan explícitamente con valores conciliados.
-- Esta migración no asigna números a registros existentes.
create table numeracion_estudiantil (
  clave text primary key,
  siguiente bigint not null check (siguiente between 1 and 999999999999)
);
create table clientes_estudiantiles (
  persona_id uuid primary key references personas(id) on delete restrict,
  numero bigint not null unique check (numero > 0)
);
create table contratos_individuales (
  pasajero_id uuid primary key references pasajeros(id) on delete restrict,
  ficha_id uuid not null unique references fichas_adhesion(id) on delete restrict,
  contrato_id uuid not null references contratos(id) on delete restrict,
  correlativo bigint not null check (correlativo > 0),
  numero text not null unique,
  creado_por text not null,
  creado_at timestamptz not null default now(),
  unique (contrato_id, correlativo)
);
alter table numeracion_estudiantil enable row level security;
alter table clientes_estudiantiles enable row level security;
alter table contratos_individuales enable row level security;
