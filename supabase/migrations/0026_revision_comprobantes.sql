alter table pagos_manuales add constraint pagos_manuales_id_pasajero_uk unique (id,pasajero_id);

alter table documentos
  add column pago_transferencia_id uuid unique references conciliaciones_transferencia(pago_id) on delete restrict,
  add constraint documentos_cobro_pasajero_fk foreign key (pago_transferencia_id,pasajero_id)
    references pagos_manuales(id,pasajero_id) on delete restrict,
  add constraint documentos_comprobante_aprobado_ck check (
    pago_transferencia_id is null or (pasajero_id is not null and tipo_documento='comprobante_pago' and estado='aprobado')
  );

create index documentos_comprobantes_revision_idx on documentos (uploaded_at desc,id)
  where tipo_documento='comprobante_pago' and nombre_original is not null;
create index documentos_cobro_pasajero_idx on documentos (pago_transferencia_id,pasajero_id);
