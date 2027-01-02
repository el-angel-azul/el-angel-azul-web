-- Baja automática por mora: feriados, encendido, pausas, corridas y la baja sin liquidación todavía.
-- Nace apagada. No da ninguna baja ni modifica solicitudes, liquidaciones, bajas, cobros ni cuotas existentes.
-- Aplicar en la base oficial solo con autorización, después de 0093 y antes de publicar el código que la usa.

-- Frena acá si todavía falta la 0091 (volver de una baja) o la 0093 (suspensión desde el 16).
select baja_revertida_id from reincorporaciones limit 0;
select suspension_desde from valor_recargo limit 0;

-- Un año tiene calendario cuando se cargó completo. Sin el del año en curso, el sistema no da bajas.
create table calendarios_feriados (
  anio integer primary key check (anio between 2000 and 2100),
  fuente text not null check (char_length(btrim(fuente)) between 3 and 300),
  actor text not null,
  actualizado_en timestamptz not null default now()
);
create table feriados (
  fecha date primary key,
  anio integer not null references calendarios_feriados(anio) on delete restrict,
  nombre text not null check (char_length(btrim(nombre)) between 3 and 120),
  check (extract(year from fecha)=anio)
);
create index feriados_anio_idx on feriados(anio);

-- Feriados nacionales, días no laborables con fines turísticos y Jueves Santo.
-- Quedan afuera los días no laborables propios de una religión o colectividad y los feriados de una sola provincia.
insert into calendarios_feriados(anio,fuente,actor)
  values (2026,'https://www.argentina.gob.ar/feriados (archivo holidays-2026-es.json, versión del 02/10/2026)','sistema');
insert into feriados(fecha,anio,nombre) values
  ('2026-01-01',2026,'Año Nuevo'),
  ('2026-02-16',2026,'Carnaval'),
  ('2026-02-17',2026,'Carnaval'),
  ('2026-03-23',2026,'Día no laborable con fines turísticos'),
  ('2026-03-24',2026,'Día Nacional de la Memoria por la Verdad y la Justicia'),
  ('2026-04-02',2026,'Día del Veterano y de los Caídos en la Guerra de Malvinas y Jueves Santo'),
  ('2026-04-03',2026,'Viernes Santo'),
  ('2026-05-01',2026,'Día del Trabajador'),
  ('2026-05-25',2026,'Día de la Revolución de Mayo'),
  ('2026-06-15',2026,'Paso a la Inmortalidad del Gral. Martín Miguel de Güemes'),
  ('2026-06-20',2026,'Paso a la Inmortalidad del Gral. Manuel Belgrano'),
  ('2026-07-09',2026,'Día de la Independencia'),
  ('2026-07-10',2026,'Día no laborable con fines turísticos'),
  ('2026-08-17',2026,'Paso a la Inmortalidad del Gral. José de San Martín'),
  ('2026-10-12',2026,'Día de la Raza'),
  ('2026-11-09',2026,'Visita del Papa León XIV'),
  ('2026-11-23',2026,'Día de la Soberanía Nacional'),
  ('2026-12-07',2026,'Día no laborable con fines turísticos'),
  ('2026-12-08',2026,'Inmaculada Concepción de María'),
  ('2026-12-25',2026,'Navidad');

-- Una sola fila. «limite» es el freno por corrida; «confirmadas», el número que Total aceptó en la pantalla.
create table configuracion_bajas_automaticas (
  unica boolean primary key default true check (unica),
  activa boolean not null default false,
  limite integer not null default 10 check (limite between 1 and 200),
  confirmadas integer check (confirmadas >= 0),
  confirmadas_el date,
  actor text not null default 'sistema',
  actualizado_en timestamptz not null default now(),
  check ((confirmadas is null) = (confirmadas_el is null))
);
insert into configuracion_bajas_automaticas default values;

-- Fecha acordada de palabra: hasta ese día inclusive, el sistema no da la baja.
create table pausas_baja (
  id uuid primary key default gen_random_uuid(),
  pasajero_id uuid not null references pasajeros(id) on delete restrict,
  hasta date not null,
  motivo text not null check (char_length(btrim(motivo)) between 3 and 500),
  actor text not null,
  creada_en timestamptz not null default now(),
  levantada_por text,
  levantada_en timestamptz,
  check ((levantada_por is null) = (levantada_en is null))
);
create unique index pausas_baja_una_abierta on pausas_baja(pasajero_id) where levantada_en is null;
create index pausas_baja_pasajero_idx on pausas_baja(pasajero_id);

create table corridas_bajas_automaticas (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  estado text not null check (estado in ('en_curso','completa','con_errores','frenada','sin_calendario')),
  previstas integer not null default 0 check (previstas >= 0),
  dadas integer not null default 0 check (dadas >= 0),
  errores integer not null default 0 check (errores >= 0),
  iniciada_en timestamptz not null default now(),
  terminada_en timestamptz
);
create index corridas_bajas_automaticas_inicio_idx on corridas_bajas_automaticas(iniciada_en desc);

-- La regla la da el sistema: la solicitud nace autorizada y firmada por «Sistema».
alter table solicitudes_baja
  drop constraint solicitudes_baja_canal_check,
  add constraint solicitudes_baja_canal_check check (canal in ('presencial','escrito','automatica')),
  add constraint solicitudes_baja_automatica_check check (canal<>'automatica'
    or (registrada_por='Sistema' and decidida_por='Sistema' and estado='autorizada') is true);

-- La baja automática queda sin liquidación hasta que una persona la cargue. Las demás la siguen exigiendo.
alter table bajas_ejecutadas
  alter column liquidacion_id drop not null,
  add constraint bajas_ejecutadas_liquidacion_check check (liquidacion_id is not null
    or (ejecutada_por='Sistema' and devolucion_pendiente_centavos=0));

-- Con qué cuota, fechas y deuda se dio. Una sola por cuota: la cuota es de una única cuenta.
create table bajas_automaticas (
  solicitud_id uuid primary key references bajas_ejecutadas(solicitud_id) on delete restrict,
  cuota_id uuid not null unique references cuotas_pasajeros(id) on delete restrict,
  corrida_id uuid not null references corridas_bajas_automaticas(id) on delete restrict,
  mora_desde date not null,
  segundo_15 date not null,
  baja_desde date not null,
  a_pagar_centavos bigint not null check (a_pagar_centavos > 0),
  recargo_centavos bigint not null check (recargo_centavos >= 0),
  check (mora_desde < segundo_15 and segundo_15 < baja_desde)
);
create index bajas_automaticas_corrida_idx on bajas_automaticas(corrida_id);
create trigger bajas_automaticas_historial before update or delete on bajas_automaticas
  for each row execute function proteger_liquidacion_baja();

-- Igual que en 0031, más un único cambio: sumar la liquidación aprobada a una baja automática que no se revirtió.
create function proteger_baja_ejecutada() returns trigger
language plpgsql set search_path=public as $$
begin
 if tg_op='UPDATE' then
  if old.liquidacion_id is null and new.liquidacion_id is not null
    and to_jsonb(new)-'liquidacion_id'-'devolucion_pendiente_centavos'=to_jsonb(old)-'liquidacion_id'-'devolucion_pendiente_centavos'
    and exists(select 1 from liquidaciones_baja where id=new.liquidacion_id and devolucion_centavos=new.devolucion_pendiente_centavos)
    and not exists(select 1 from reincorporaciones where baja_revertida_id=old.solicitud_id) then
   return new;
  end if;
 end if;
 raise exception 'Las liquidaciones de baja se conservan por revisión.' using errcode='23514';
end $$;
drop trigger bajas_ejecutadas_historial on bajas_ejecutadas;
create trigger bajas_ejecutadas_historial before update or delete on bajas_ejecutadas
  for each row execute function proteger_baja_ejecutada();

alter table calendarios_feriados enable row level security;
alter table feriados enable row level security;
alter table configuracion_bajas_automaticas enable row level security;
alter table pausas_baja enable row level security;
alter table corridas_bajas_automaticas enable row level security;
alter table bajas_automaticas enable row level security;
do $$
declare rol text;
begin
  foreach rol in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = rol) then
      execute format('revoke all on table calendarios_feriados, feriados, configuracion_bajas_automaticas, pausas_baja, corridas_bajas_automaticas, bajas_automaticas from %I', rol);
    end if;
  end loop;
end $$;
