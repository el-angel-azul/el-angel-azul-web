alter table documentos add constraint documentos_contrato_id_uk unique (contrato_id,id);
create table condiciones_contratos_firmados (
 contrato_id uuid primary key references contratos(id) on delete restrict,
 documento_id uuid not null unique,
 fecha_firma date not null,
 condiciones text not null check (char_length(btrim(condiciones)) between 3 and 6000),
 servicios text not null check (char_length(btrim(servicios)) between 3 and 6000),
 datos jsonb not null check (jsonb_typeof(datos)='object'),
 registrado_por text not null,
 registrado_en timestamptz not null default now(),
 foreign key (contrato_id,documento_id) references documentos(contrato_id,id) on delete restrict
);
create index condiciones_contrato_documento_idx on condiciones_contratos_firmados(contrato_id,documento_id);
alter table condiciones_contratos_firmados enable row level security;
create trigger condiciones_contrato_historial before update or delete on condiciones_contratos_firmados
 for each row execute function proteger_actividad_comercial();
