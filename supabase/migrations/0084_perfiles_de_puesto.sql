-- Perfiles de puesto: Total, Caja (identificador tesoreria) y Administración. No crea ni cambia cuentas.
alter table admin_usuarios drop constraint admin_identidad_provisionada_valida;
alter table admin_usuarios add constraint admin_identidad_provisionada_valida check (
 (not provisionada and alta_id is null and alta_firma is null)
 or (provisionada and username ~ '^[a-z][a-z0-9_]{2,31}$'
  and username not in ('admin','agencia','agente1','agente2','agente3','agente4','agente5')
  and alta_id is not null and alta_firma ~ '^[a-f0-9]{64}$' and alta_firma is not null
  and perfil_asignado is not null
  and perfil_asignado in ('admin','agencia','atencion','atencion_turismo','caja','vendedor','operaciones','total','tesoreria','administracion'))
);
alter table admin_usuarios drop constraint admin_usuario_perfil_asignado_valido;
alter table admin_usuarios add constraint admin_usuario_perfil_asignado_valido check (
 perfil_asignado is null or (username='admin' and perfil_asignado='admin')
 or (username ~ '^agente[1-5]$' and perfil_asignado in ('agencia','atencion','caja','vendedor','operaciones','total','tesoreria','administracion'))
 or (provisionada and perfil_asignado in ('admin','agencia','atencion','atencion_turismo','caja','vendedor','operaciones','total','tesoreria','administracion'))
);
