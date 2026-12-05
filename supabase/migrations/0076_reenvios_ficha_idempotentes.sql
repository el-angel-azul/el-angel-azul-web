-- Registro del intento manual. El contenido y las credenciales permanecen fuera.
create table reenvios_ficha (
  id uuid primary key,
  ficha_id uuid not null references fichas_adhesion(id) on delete restrict,
  actor text not null,
  firma_contenido text,
  estado text not null check (estado in ('pendiente','error','enviado','sin_configurar')),
  intentos integer not null default 0 check (intentos >= 0),
  error text check (char_length(error) <= 500),
  creada_en timestamptz not null default now(),
  actualizada_en timestamptz not null default now(),
  enviada_en timestamptz,
  check (estado = 'sin_configurar' or (firma_contenido is not null and firma_contenido ~ '^[a-f0-9]{64}$')),
  check ((estado = 'enviado') = (enviada_en is not null)),
  check ((estado = 'error') = (error is not null))
);
create index reenvios_ficha_por_ficha on reenvios_ficha(ficha_id,creada_en,id);
alter table reenvios_ficha enable row level security;
