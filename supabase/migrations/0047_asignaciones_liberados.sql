alter table confirmaciones_liberados add unique (contrato_id,cantidad);
create table asignaciones_liberados (
 contrato_id uuid not null,
 total_confirmado integer not null,
 cupo integer not null check (cupo between 1 and total_confirmado),
 pasajero_id uuid not null references pasajeros(id) on delete restrict,
 referencia text not null check (char_length(btrim(referencia)) between 3 and 2000),
 actor text not null,
 asignada_en timestamptz not null default now(),
 primary key (contrato_id,cupo),
 unique (contrato_id,pasajero_id),
 foreign key (contrato_id,total_confirmado) references confirmaciones_liberados(contrato_id,cantidad) on delete restrict
);
create index asignaciones_liberados_pasajero_idx on asignaciones_liberados(pasajero_id);
create index asignaciones_liberados_confirmacion_idx on asignaciones_liberados(contrato_id,total_confirmado);
alter table asignaciones_liberados enable row level security;
create trigger asignacion_liberados_historial before update or delete on asignaciones_liberados
 for each row execute function impedir_cambio_cuenta_confirmada();
