alter table pagos_manuales drop constraint pagos_manuales_medio_check,
 add constraint pagos_manuales_medio_check
 check (medio in ('efectivo', 'transferencia', 'tarjeta', 'mercado_pago', 'qr', 'otro'));
