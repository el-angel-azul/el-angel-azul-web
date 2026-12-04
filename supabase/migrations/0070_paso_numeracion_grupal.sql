alter table numeracion_estudiantil
  add column paso integer not null default 1,
  add constraint numeracion_paso_grupal_check
    check (paso between 1 and 1000000 and (clave = 'contrato_grupal' or paso = 1));
