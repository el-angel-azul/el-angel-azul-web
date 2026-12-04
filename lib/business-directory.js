const {getPool} = require('./db');

const fail = (statusCode, message) => Object.assign(new Error(message), {statusCode});
const fold = expression => `lower(translate(${expression},'ÁÉÍÓÚÜáéíóúü','AEIOUUaeiouu'))`;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const resources = {
  productos: {
    table: 'viajes', scope: "categoria in ('estudiantil','mixto')",
    fields: ['titulo', 'destino', 'nivel', 'anio', 'estado'],
    search: "concat_ws(' ', titulo, destino, nivel, anio)", order: 'titulo',
    states: ['borrador','revision','activo','inactivo'],
    select: `v.id,v.titulo,v.destino,v.nivel,v.anio,v.estado,v.categoria,v.updated_at::text as version,
      (select count(*)::int from contratos where viaje_id=v.id) as contratos`
  },
  reservas: {
    table: 'reservas_turismo', fields: ['paquete_id','cliente','telefono','plazas','observaciones','estado'],
    search: "concat_ws(' ', cliente, telefono)", order: 'updated_at desc',
    states: ['pendiente','confirmada','cancelada'],
    select: `v.id,v.paquete_id,v.cliente,v.telefono,v.plazas,v.observaciones,v.estado,v.updated_at::text as version,
      (select titulo from viajes where id=v.paquete_id) as paquete`
  },
  consultas: {
    table: 'consultas_turismo', fields: ['paquete_id','cliente','telefono','email','mensaje','estado'],
    search: "concat_ws(' ', cliente, telefono, email, mensaje, (select titulo from viajes where id=v.paquete_id))", order: 'updated_at desc',
    states: ['nueva','en_curso','convertida','descartada'],
    select: `v.id,v.paquete_id,v.cliente,v.telefono,v.email,v.mensaje,v.estado,v.updated_at::text as version,
      (select titulo from viajes where id=v.paquete_id) as paquete`
  },
  proveedores: {
    table: 'proveedores_turismo', fields: ['nombre','servicio','telefono','email','observaciones','estado'],
    search: "concat_ws(' ', nombre, servicio, email)", order: 'nombre',
    states: ['activo','inactivo'],
    select: 'v.id,v.nombre,v.servicio,v.telefono,v.email,v.observaciones,v.estado,v.updated_at::text as version'
  }
};

function text(input, key, max, required = false) {
  const value = typeof input[key] === 'string' ? input[key].trim() : '';
  if (value.length > max || (required && !value)) throw fail(400, 'Completá los campos obligatorios y revisá su longitud.');
  return value;
}

function integer(input, key, min, max, optional = false) {
  const raw = String(input[key] ?? '').trim();
  if (!raw && optional) return null;
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || value < min || value > max) throw fail(400, 'Revisá el año o la cantidad de plazas.');
  return value;
}

async function list(kind, params) {
  const resource = resources[kind];
  const q = (params.get('q') || '').trim();
  const state = params.get('estado') || '';
  const offset = Number(params.get('offset') || 0);
  if (q.length > 100 || (state && !resource.states.includes(state)) || !Number.isInteger(offset) || offset < 0 || offset > 100000) {
    throw fail(400, 'Revisá los filtros.');
  }
  const pool = getPool();
  const {rows} = await pool.query(`select ${resource.select} from ${resource.table} v
    where ${resource.scope || 'true'} and ($1='' or strpos(${fold(resource.search)},${fold('$1')})>0)
    and ($2='' or estado=$2) order by ${resource.order},v.id limit 41 offset $3`, [q,state,offset]);
  const options = ['reservas','consultas'].includes(kind) ? (await pool.query(`select id,titulo from viajes
    where categoria in ('turismo','mixto') and estado='activo' order by titulo,id`)).rows : [];
  return {rows:rows.slice(0,40), next:rows.length>40?offset+40:null, options};
}

async function save(kind, input, actor) {
  const resource = resources[kind];
  if (!input || !uuid.test(input.id || '') || !resource.states.includes(input.estado) ||
      (input.version !== undefined && (typeof input.version !== 'string' || !input.version || input.version.length > 80))) {
    throw fail(400, 'Revisá los datos del registro.');
  }
  const values = kind === 'productos'
    ? [text(input,'titulo',150,true),text(input,'destino',120,true),text(input,'nivel',80),integer(input,'anio',1900,2199,true),input.estado]
    : kind === 'reservas'
      ? [input.paquete_id,text(input,'cliente',150,true),text(input,'telefono',60,true),integer(input,'plazas',1,500),text(input,'observaciones',1000),input.estado]
      : kind === 'consultas'
        ? [input.paquete_id||null,text(input,'cliente',150,true),text(input,'telefono',60),text(input,'email',150),text(input,'mensaje',1000,true),input.estado]
        : [text(input,'nombre',150,true),text(input,'servicio',100,true),text(input,'telefono',60),text(input,'email',150),
          text(input,'observaciones',1000),input.estado];
  if (kind === 'reservas' && !uuid.test(values[0] || '')) throw fail(400, 'Elegí un paquete turístico.');
  if (kind === 'proveedores' && values[3] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values[3])) throw fail(400, 'Revisá el correo del proveedor.');
  if (kind === 'consultas') {
    if (values[0] && !uuid.test(values[0])) throw fail(400, 'Elegí un paquete turístico o dejá la consulta sin paquete.');
    if (!values[2] && !values[3]) throw fail(400, 'Indicá un teléfono o un correo para responder la consulta.');
    if (values[3] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values[3])) throw fail(400, 'Revisá el correo del cliente.');
  }

  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    if (kind === 'consultas' && values[0]) {
      const {rows:[pack]} = await client.query(`select 1 from viajes where id=$1 and categoria in ('turismo','mixto')`,[values[0]]);
      if (!pack) throw fail(400, 'El paquete elegido no pertenece a Turismo Tradicional.');
    }
    if (kind === 'reservas') {
      const {rows:[pack]} = await client.query(`select v.estado,d.disponibilidad,d.cupos from viajes v
        left join viajes_turismo_detalle d on d.viaje_id=v.id
        where v.id=$1 and v.categoria in ('turismo','mixto') for update of v`,[values[0]]);
      if (!pack) throw fail(400, 'El paquete elegido no pertenece a Turismo Tradicional.');
      if (pack.estado !== 'activo') {
        const retained = input.version && input.estado === 'cancelada' && (await client.query(
          'select 1 from reservas_turismo where id=$1 and paquete_id=$2',[input.id,values[0]]
        )).rows.length;
        if (!retained) throw fail(409, 'El paquete está inactivo. Elegí otro o cancelá la reserva vinculada.');
      }
      if (input.estado==='confirmada') {
        const {rows:[occupancy]} = await client.query(`select coalesce(sum(plazas),0)::int as plazas from reservas_turismo
          where paquete_id=$1 and estado='confirmada' and id<>$2`,[values[0],input.id]);
        if (pack.disponibilidad==='sin_cupo' || (pack.cupos!==null && occupancy.plazas+values[3]>pack.cupos)) {
          throw fail(409, 'El paquete no tiene plazas suficientes para confirmar esta reserva.');
        }
      }
    }
    const params = [input.id,...values];
    const columns = resource.fields.join(',');
    const placeholders = values.map((_,i)=>'$'+(i+2)).join(',');
    const assignments = resource.fields.map((field,i)=>field+'=$'+(i+2)).join(',');
    const result = input.version
      ? await client.query(`update ${resource.table} set ${assignments}
          where id=$1 and updated_at::text=$${params.length+1} and ${kind==='productos'?"categoria='estudiantil'":'true'} returning id`, [...params,input.version])
      : await client.query(`insert into ${resource.table} (id,${columns}${kind==='productos'?',categoria':''})
          values ($1,${placeholders}${kind==='productos'?",'estudiantil'":''}) on conflict (id) do nothing returning id`,params);
    if (!result.rowCount) throw fail(409, 'El registro cambió o ya se guardó. Volvé a consultarlo antes de editar.');
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username)
      values ($1,$2,$3,$4)`,[kind,input.id,input.version?'actualizar':'crear',actor]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// Resumen del Turismo Tradicional: todo se deriva de paquetes activos y sus reservas.
// Las reservas pendientes no ocupan cupo (igual que la confirmación en save) y un paquete
// sin cupo cargado no muestra plazas libres en vez de suponer un número.
async function overview() {
  const corte = new Date().toISOString();
  const {rows:[inquiries]} = await getPool().query(`select count(*)::int as nuevas from consultas_turismo where estado='nueva'`);
  const {rows} = await getPool().query(`select v.id,v.titulo,v.destino,v.fecha_salida::text,v.fecha_regreso::text,
      d.disponibilidad,d.cupos,
      coalesce(sum(r.plazas) filter (where r.estado='confirmada'),0)::int as confirmadas,
      coalesce(sum(r.plazas) filter (where r.estado='pendiente'),0)::int as pendientes,
      count(r.id) filter (where r.estado='pendiente')::int as reservas_pendientes,
      coalesce(v.fecha_salida>=(now() at time zone 'America/Argentina/Cordoba')::date,false) as proxima
    from viajes v left join viajes_turismo_detalle d on d.viaje_id=v.id
    left join reservas_turismo r on r.paquete_id=v.id
    where v.categoria in ('turismo','mixto') and v.estado='activo'
    group by v.id,d.disponibilidad,d.cupos order by v.fecha_salida nulls last,v.titulo,v.id`);
  const paquetes = rows.map(({reservas_pendientes,...row}) => ({...row,libres:row.cupos===null?null:row.cupos-row.confirmadas}));
  const destinos = [];
  for (const row of paquetes) {
    let item = destinos.find(entry=>entry.destino===row.destino);
    if (!item) destinos.push(item = {destino:row.destino,paquetes:0,confirmadas:0,pendientes:0});
    item.paquetes++; item.confirmadas += row.confirmadas; item.pendientes += row.pendientes;
  }
  destinos.sort((a,b)=>a.destino.localeCompare(b.destino,'es'));
  const totales = {
    paquetes: paquetes.length,
    proximas_salidas: paquetes.filter(row=>row.proxima).length,
    reservas_pendientes: rows.reduce((sum,row)=>sum+row.reservas_pendientes,0),
    plazas_confirmadas: paquetes.reduce((sum,row)=>sum+row.confirmadas,0),
    paquetes_sin_cupo_definido: paquetes.filter(row=>row.cupos===null).length,
    consultas_nuevas: inquiries.nuevas
  };
  return {corte,paquetes,destinos,totales};
}

module.exports = {list,save,overview};
