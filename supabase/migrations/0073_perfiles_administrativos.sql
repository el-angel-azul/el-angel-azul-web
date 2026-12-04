-- Un valor nulo conserva el perfil asignado en el entorno del servidor.
-- Las credenciales siguen fuera de la base.
alter table admin_usuarios add column perfil_asignado text;
alter table admin_usuarios add constraint admin_usuario_perfil_asignado_valido check (
  perfil_asignado is null
  or (username = 'admin' and perfil_asignado = 'admin')
  or (username ~ '^agente[1-5]$' and perfil_asignado in ('agencia','atencion','caja','vendedor','operaciones'))
);
