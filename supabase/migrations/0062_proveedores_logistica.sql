alter table logistica_contingentes
  add column proveedor_transporte_id uuid references proveedores_turismo(id) on delete restrict,
  add column proveedor_alojamiento_id uuid references proveedores_turismo(id) on delete restrict,
  add column proveedor_transporte_nombre text,
  add column proveedor_alojamiento_nombre text;

create index logistica_proveedor_transporte_idx on logistica_contingentes(proveedor_transporte_id);
create index logistica_proveedor_alojamiento_idx on logistica_contingentes(proveedor_alojamiento_id);
