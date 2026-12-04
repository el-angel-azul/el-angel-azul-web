create table public.atencion_recordatorios (
  nota_id uuid primary key references public.atencion_seguimientos(id) on delete restrict,
  recordar_el date not null,
  completado_en timestamptz,
  completado_por text,
  check ((completado_en is null) = (completado_por is null))
);

create index atencion_recordatorios_pendientes_idx
  on public.atencion_recordatorios (recordar_el, nota_id) where completado_en is null;

alter table public.atencion_recordatorios enable row level security;
