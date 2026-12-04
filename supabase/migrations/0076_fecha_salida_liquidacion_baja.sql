alter table public.liquidaciones_baja
  add column salida_al_preparar date,
  add column dias_hasta_salida_al_preparar integer,
  add constraint liquidacion_baja_fecha_salida_completa check (
    (salida_al_preparar is null) = (dias_hasta_salida_al_preparar is null)
  );
