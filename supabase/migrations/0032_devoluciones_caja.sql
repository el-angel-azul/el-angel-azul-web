alter table bajas_ejecutadas add constraint bajas_importe_autorizado_uk
 unique (solicitud_id,devolucion_pendiente_centavos);

create table caja_devoluciones (
 solicitud_id uuid primary key,
 sesion_id uuid not null references caja_sesiones(id) on delete restrict,
 monto_centavos bigint not null check (monto_centavos > 0),
 medio text not null check (medio in ('efectivo','transferencia')),
 referencia text not null check (char_length(btrim(referencia)) between 3 and 120),
 actor text not null,
 creado_en timestamptz not null default now(),
 foreign key (solicitud_id,monto_centavos)
   references bajas_ejecutadas(solicitud_id,devolucion_pendiente_centavos) on delete restrict
);
create index caja_devoluciones_sesion_idx on caja_devoluciones(sesion_id);
create index caja_devoluciones_importe_idx on caja_devoluciones(solicitud_id,monto_centavos);
create unique index caja_devoluciones_transferencia_uk on caja_devoluciones(lower(referencia))
 where medio='transferencia';
alter table caja_devoluciones enable row level security;
create trigger caja_devoluciones_historial before update or delete on caja_devoluciones
 for each row execute function proteger_liquidacion_baja();
