// Buscador global del panel. Cada grupo se habilita con los mismos perfiles que su
// opción del menú y enlaza a la pantalla que ya resuelve ese registro: acá no se
// calcula ni se expone nada que esa pantalla no muestre.
const {getPool} = require('./db');

const fail = (statusCode, message) => Object.assign(new Error(message), {statusCode});
// La ñ también se pliega: la consulta se normaliza en JS (NFD) y quedaría «n»; sin esto «Muñoz» no se encuentra.
const fold = expression => `lower(translate(${expression},'ÁÉÍÓÚÜÑáéíóúüñ','AEIOUUNaeiouun'))`;
const LIMIT = 5;
const date = value => value ? value.split('-').reverse().join('/') : 'Fecha por confirmar';

const inquiryStates = {nueva:'Nueva', en_curso:'En curso', convertida:'Convertida en reserva', descartada:'Descartada'};

const groups = [
  {id:'pasajeros', titulo:'Pasajeros', roles:['admin','agencia','atencion','caja'],
    sql:`select p.id,concat_ws(' ',per.nombre,per.apellido) as titulo,per.numero_documento,co.nombre as colegio,c.codigo_contrato,p.estado
      from pasajeros p join personas per on per.id=p.persona_id
      left join contratos c on c.id=p.contrato_id left join grupos g on g.id=p.grupo_id left join colegios co on co.id=g.colegio_id
      where strpos(${fold("concat_ws(' ',per.nombre,per.apellido,per.numero_documento)")},$1)>0
        or strpos(${fold("concat_ws(' ',per.apellido,per.nombre)")},$1)>0
      order by lower(per.apellido),lower(per.nombre),p.id limit ${LIMIT}`,
    row:(row,role) => ({titulo:row.titulo,
      detalle:['DNI '+row.numero_documento,row.colegio,row.codigo_contrato&&'Contrato '+row.codigo_contrato,row.estado!=='activo'&&row.estado].filter(Boolean).join(' · '),
      enlace:['admin','atencion'].includes(role)?'#/admin/atencion?vista=pasajeros&id='+row.id:'#/admin/caja?id='+row.id})},
  {id:'contratos', titulo:'Contratos grupales', roles:['admin','atencion'],
    sql:`select c.id,c.codigo_contrato,c.estado,co.nombre as colegio,v.titulo as viaje
      from contratos c join viajes v on v.id=c.viaje_id left join grupos g on g.id=c.grupo_id left join colegios co on co.id=g.colegio_id
      where v.categoria in ('estudiantil','mixto') and strpos(${fold("concat_ws(' ',c.codigo_contrato,co.nombre,v.titulo)")},$1)>0
      order by c.codigo_contrato nulls last,c.id limit ${LIMIT}`,
    row:row => ({titulo:'Contrato '+(row.codigo_contrato||'sin número'),detalle:[row.colegio,row.viaje].filter(Boolean).join(' · '),
      enlace:'#/admin/atencion?vista=cuenta-grupal&id='+row.id})},
  {id:'salidas', titulo:'Salidas', roles:['admin','agencia','operaciones'],
    sql:`select c.id,c.nombre,c.fecha_salida::text,v.titulo from contingentes c join viajes v on v.id=c.viaje_id
      where v.categoria in ('estudiantil','mixto') and strpos(${fold("concat_ws(' ',c.nombre,v.titulo,v.destino)")},$1)>0
      order by c.fecha_salida nulls last,c.id limit ${LIMIT}`,
    row:row => ({titulo:row.nombre,detalle:[row.titulo,date(row.fecha_salida)].join(' · '),enlace:'#/admin/operaciones?salida='+row.id})},
  {id:'comercial', titulo:'Oportunidades comerciales', roles:['admin','vendedor'],
    sql:`select o.titulo,co.nombre as colegio,o.estado from oportunidades_estudiantiles o join colegios co on co.id=o.colegio_id
      where ($2::text is null or o.vendedor=$2) and strpos(${fold("concat_ws(' ',o.titulo,co.nombre)")},$1)>0
      order by o.actualizado_en desc,o.id limit ${LIMIT}`,
    seller:true,
    row:row => ({titulo:row.titulo,detalle:row.colegio,enlace:'#/admin/comercial?'+new URLSearchParams({q:row.titulo})})},
  {id:'reservas', titulo:'Reservas de Turismo Tradicional', roles:['admin','agencia'],
    sql:`select r.cliente,r.plazas,r.estado,v.titulo as paquete from reservas_turismo r join viajes v on v.id=r.paquete_id
      where strpos(${fold("concat_ws(' ',r.cliente,r.telefono,v.titulo)")},$1)>0
      order by r.updated_at desc,r.id limit ${LIMIT}`,
    row:row => ({titulo:row.cliente,detalle:[row.paquete,row.plazas+(row.plazas===1?' plaza':' plazas'),row.estado].join(' · '),
      enlace:'#/admin/turismo?'+new URLSearchParams({vista:'reservas',q:row.cliente})})},
  {id:'consultas', titulo:'Consultas de Turismo Tradicional', roles:['admin','agencia'],
    sql:`select c.cliente,c.estado,v.titulo as paquete from consultas_turismo c left join viajes v on v.id=c.paquete_id
      where strpos(${fold("concat_ws(' ',c.cliente,c.telefono,c.email,v.titulo)")},$1)>0
      order by c.updated_at desc,c.id limit ${LIMIT}`,
    row:row => ({titulo:row.cliente,detalle:[row.paquete||'Consulta general',inquiryStates[row.estado]].join(' · '),
      enlace:'#/admin/turismo?'+new URLSearchParams({vista:'consultas',q:row.cliente})})}
];

async function search(query, session) {
  const q = String(query ?? '').trim();
  if (q.length < 2 || q.length > 100) throw fail(400, 'Escribí entre 2 y 100 caracteres para buscar.');
  const needle = q.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const pool = getPool();
  const visible = groups.filter(group => group.roles.includes(session.role));
  const grupos = await Promise.all(visible.map(async group => {
    const params = group.seller ? [needle, session.role === 'vendedor' ? session.user : null] : [needle];
    const {rows} = await pool.query(group.sql, params);
    return {id:group.id, titulo:group.titulo, resultados:rows.map(row => group.row(row, session.role))};
  }));
  return {q, grupos};
}

module.exports = {search};
