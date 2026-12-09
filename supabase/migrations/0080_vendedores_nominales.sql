-- Conservar los responsables heredados sin alterar oportunidades ni historial.
insert into admin_usuarios(username,nombre,rol) values
 ('admin','Admin','admin'),('agente1','Agente 1','agencia'),('agente2','Agente 2','agencia'),
 ('agente3','Agente 3','agencia'),('agente4','Agente 4','agencia'),('agente5','Agente 5','agencia')
 on conflict(username) do nothing;
alter table oportunidades_estudiantiles drop constraint oportunidades_estudiantiles_vendedor_check;
alter table oportunidades_estudiantiles add constraint oportunidades_vendedor_usuario_fk
 foreign key(vendedor) references admin_usuarios(username) on update restrict on delete restrict;
