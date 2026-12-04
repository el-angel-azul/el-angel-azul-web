-- Las identidades provisionadas conservan su usuario y su solicitud de alta.
-- La base contiene el nombre determinista de la variable, sin credenciales.
alter table admin_usuarios add column provisionada boolean not null default false;
alter table admin_usuarios add column alta_id uuid unique;
alter table admin_usuarios add column alta_firma text;
alter table admin_usuarios add column credencial_env text generated always as (
  case when provisionada then 'EAA_USUARIO_' || translate(username,'abcdefghijklmnopqrstuvwxyz','ABCDEFGHIJKLMNOPQRSTUVWXYZ') || '_PASSWORD' end
) stored;
alter table admin_usuarios add constraint admin_identidad_provisionada_valida check (
  (not provisionada and alta_id is null and alta_firma is null)
  or (provisionada and username ~ '^[a-z][a-z0-9_]{2,31}$'
    and username not in ('admin','agencia','agente1','agente2','agente3','agente4','agente5')
    and alta_id is not null and alta_firma is not null and alta_firma ~ '^[a-f0-9]{64}$'
    and perfil_asignado is not null
    and perfil_asignado in ('agencia','atencion','caja','vendedor','operaciones'))
);
alter table admin_usuarios drop constraint admin_usuario_perfil_asignado_valido;
alter table admin_usuarios add constraint admin_usuario_perfil_asignado_valido check (
  perfil_asignado is null
  or (username = 'admin' and perfil_asignado = 'admin')
  or ((username ~ '^agente[1-5]$' or provisionada)
    and perfil_asignado in ('agencia','atencion','caja','vendedor','operaciones'))
);

create function proteger_identidad_administrativa() returns trigger language plpgsql as $$
begin
  if old.provisionada then
    if tg_op = 'DELETE' then
      raise exception 'Las identidades administrativas conservan su historial.' using errcode='23514';
    end if;
    if new.username is distinct from old.username or new.provisionada is distinct from old.provisionada
      or new.alta_id is distinct from old.alta_id or new.alta_firma is distinct from old.alta_firma then
      raise exception 'El usuario y el alta de una identidad administrativa son permanentes.' using errcode='23514';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger identidad_administrativa_permanente before update or delete on admin_usuarios
  for each row execute function proteger_identidad_administrativa();
