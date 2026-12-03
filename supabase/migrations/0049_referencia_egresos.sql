alter table caja_egresos
  add column referencia text not null default ''
    check (char_length(referencia) <= 120);
