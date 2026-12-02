alter table pagos_manuales
  add column moneda_recibida text,
  add column recibido_centavos bigint,
  add column cotizacion_micros bigint,
  add constraint pagos_manuales_conversion_divisa check (
    (moneda_recibida is null and recibido_centavos is null and cotizacion_micros is null)
    or (moneda_recibida is not null and moneda_recibida ~ '^[A-Z]{3}$'
        and moneda_recibida <> 'ARS' and caja_sesion_id is not null
        and recibido_centavos is not null and recibido_centavos between 1 and 99999999999
        and cotizacion_micros is not null and cotizacion_micros between 1 and 999999999999999
        and monto_centavos = round(recibido_centavos::numeric * cotizacion_micros / 1000000))
  );
