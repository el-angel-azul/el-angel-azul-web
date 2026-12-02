-- Solo aplicar en la base oficial con autorización del dueño.
-- Sin backfill, suspensión automática, envío ni cambios en cuentas existentes.
alter table planes_pago drop constraint planes_pago_cuotas_check;
alter table planes_pago add constraint planes_pago_cuotas_check check (cuotas between 1 and 24);
alter table cuotas_pasajeros drop constraint cuotas_pasajeros_numero_check;
alter table cuotas_pasajeros add constraint cuotas_pasajeros_numero_check check (numero between 1 and 24);
create or replace function cronograma_cuenta_valido(items jsonb, total bigint) returns boolean
language plpgsql immutable set search_path = public as $$
declare item jsonb; suma bigint := 0; contador integer := 0; fecha date;
begin
  if coalesce(jsonb_typeof(items),'') <> 'array' or jsonb_array_length(items) not between 1 and 24 then return false; end if;
  for item in select value from jsonb_array_elements(items) loop
    contador := contador + 1;
    if coalesce(jsonb_typeof(item),'') <> 'object' or coalesce(item->>'numero','') !~ '^[0-9]+$' then return false; end if;
    if (item->>'numero')::integer <> contador or coalesce(item->>'monto_centavos','') !~ '^[0-9]+$' or (item->>'monto_centavos')::bigint <= 0 then return false; end if;
    if coalesce(item->>'concepto','') = '' or coalesce(item->>'vencimiento','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
    fecha := (item->>'vencimiento')::date;
    suma := suma + (item->>'monto_centavos')::bigint;
  end loop;
  return suma = total;
exception when others then return false;
end $$;


create table atencion_seguimientos (
 id uuid primary key,
 pasajero_id uuid references pasajeros(id) on delete restrict,
 ficha_id uuid references fichas_adhesion(id) on delete restrict,
 texto text not null check(length(btrim(texto)) between 1 and 4000),
 actor_username text not null,
 canal text not null default 'presencial' check(canal='presencial'),
 created_at timestamptz not null default now(),
 check(num_nonnulls(pasajero_id,ficha_id)=1)
);
create index atencion_seguimientos_pasajero_idx on atencion_seguimientos(pasajero_id,created_at desc,id);
create index atencion_seguimientos_ficha_idx on atencion_seguimientos(ficha_id,created_at desc,id);
alter table atencion_seguimientos enable row level security;
create function conservar_seguimiento_atencion() returns trigger
language plpgsql set search_path=public as $$
begin
 raise exception 'El seguimiento conserva su historial. Agregá una nueva nota para corregirlo.' using errcode='23514';
end $$;
create trigger seguimiento_atencion_inmutable before update or delete on atencion_seguimientos
 for each row execute function conservar_seguimiento_atencion();
