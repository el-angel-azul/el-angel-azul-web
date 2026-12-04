alter table numeracion_estudiantil
  add column temporada_grupal integer,
  add constraint numeracion_temporada_grupal_check check (
    temporada_grupal is null or (
      clave = 'contrato_grupal'
      and temporada_grupal between 2000 and 9999
      and paso % 100 = 0
      and siguiente % 100 = temporada_grupal % 100
    )
  );
