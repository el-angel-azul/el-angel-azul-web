-- Suspensión por mora desde el 16 del mes de la cuota, el mismo día que el recargo (0089).
-- Solo agrega una columna y ajusta un control: no modifica reglas, rehabilitaciones, historial, cobros ni cuotas.
-- Aplicar en la base oficial solo con autorización, después de 0089 y antes de publicar el código que la usa.

-- Desde qué día rige. Lo que se terminó de pagar antes conserva la regla de su contrato.
alter table valor_recargo
  add column suspension_desde date not null default (now() at time zone 'America/Argentina/Cordoba')::date;

-- Una cuota que vence después del 15 suspende el 16, antes de su vencimiento impreso.
alter table rehabilitaciones_viaje
  drop constraint rehabilitacion_cuota_incumplimiento_check,
  add constraint rehabilitacion_cuota_incumplimiento_check check (
    (cuota_incumplimiento_numero is null and cuota_incumplimiento_vencimiento is null)
    or (cuota_incumplimiento_numero is not null and cuota_incumplimiento_numero > 0
      and cuota_incumplimiento_vencimiento is not null));
