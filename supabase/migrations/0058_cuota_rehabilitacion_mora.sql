alter table rehabilitaciones_viaje
  add column cuota_incumplimiento_numero integer,
  add column cuota_incumplimiento_vencimiento date,
  add constraint rehabilitacion_cuota_incumplimiento_check
    check (
      (cuota_incumplimiento_numero is null and cuota_incumplimiento_vencimiento is null)
      or (cuota_incumplimiento_numero is not null and cuota_incumplimiento_numero > 0
        and cuota_incumplimiento_vencimiento is not null
        and cuota_incumplimiento_vencimiento < hasta_incumplimiento)
    );
