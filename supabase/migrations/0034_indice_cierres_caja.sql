create index caja_sesiones_cierre_idx on caja_sesiones (cerrada_en desc,id desc)
 where cerrada_en is not null;
