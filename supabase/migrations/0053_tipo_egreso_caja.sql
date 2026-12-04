alter table public.caja_egresos
  add column tipo text not null default 'gasto'
  constraint caja_egresos_tipo_check check (tipo in ('gasto', 'retiro'));
