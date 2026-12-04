alter table public.contingentes
  add column cerrado_at timestamptz,
  add column cerrado_por text,
  add constraint contingentes_cierre_consistente check (
    (cerrado_at is null and cerrado_por is null)
    or (cerrado_at is not null and cerrado_por is not null and not activo)
  );
