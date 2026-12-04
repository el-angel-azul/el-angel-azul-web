const {getPool} = require('./db');

const fail = (statusCode, message) => Object.assign(new Error(message), {statusCode});
const fold = expression => `lower(translate(${expression},'ÁÉÍÓÚÜÑáéíóúüñ','AEIOUUNaeiouun'))`;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const inventoryStates=['a_confirmar','disponible','sin_cupo','fuera_catalogo'];

const resources = {
  inicio: {states: []},
  destinos: {states: []},
  pasajeros: {states: []},
  disponibilidad: {states:inventoryStates},
  salidas: {states:inventoryStates},
  contactos: {
    table:'contactos_colegios',fields:['colegio_id','nombre','cargo','telefono','email','estado'],
    search:"concat_ws(' ',v.nombre,v.cargo,v.telefono,v.email,(select nombre from colegios where id=v.colegio_id))",
    states:['activo','inactivo'],order:'v.nombre',
    select:`v.id,v.colegio_id,v.nombre,v.cargo,v.telefono,v.email,v.estado,v.updated_at::text as version,
      (select nombre from colegios where id=v.colegio_id) as colegio`
  },
  productos: {
    table: 'viajes', scope: "categoria in ('estudiantil','mixto')",
    fields: ['titulo', 'destino', 'nivel', 'anio', 'estado'],
    search: "concat_ws(' ', titulo, destino, nivel, anio)", order: 'titulo',
    states: ['borrador','revision','activo','inactivo'],
    select: `v.id,v.titulo,v.destino,v.nivel,v.anio,v.estado,v.categoria,v.updated_at::text as version,
      (select count(*)::int from contratos where viaje_id=v.id) as contratos`
  },
  consultas: {
    table: 'consultas_turismo', fields: ['paquete_id','cliente','telefono','consulta','estado'],
    search: "concat_ws(' ', cliente, telefono, consulta)", order: 'updated_at desc',
    states: ['pendiente','respondida','cerrada'],
    select: `v.id,v.paquete_id,v.cliente,v.telefono,v.consulta,v.estado,v.updated_at::text as version,
      (select titulo from viajes where id=v.paquete_id) as paquete`
  },
  reservas: {
    table: 'reservas_turismo', fields: ['paquete_id','cliente','telefono','plazas','observaciones','estado'],
    search: "concat_ws(' ', cliente, telefono)", order: 'updated_at desc',
    states: ['pendiente','confirmada','cancelada'],
    select: `v.id,v.paquete_id,v.cliente,v.telefono,v.plazas,v.observaciones,v.pasajeros,v.estado,v.updated_at::text as version,
      (select titulo from viajes where id=v.paquete_id) as paquete`
  },
  sucursales: {
    table: 'sucursales', fields: ['nombre','localidad','domicilio','telefono','email','estado'],
    search: "concat_ws(' ', nombre, localidad, domicilio)", order: 'localidad,nombre',
    states: ['activo','inactivo'],
    select: 'v.id,v.nombre,v.localidad,v.domicilio,v.telefono,v.email,v.estado,v.updated_at::text as version'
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

async function list(kind, params, session) {
  const resource = resources[kind];
  const q = (params.get('q') || '').trim();
  const state = params.get('estado') || '';
  const offset = Number(params.get('offset') || 0);
  if (q.length > 100 || (state && !resource.states.includes(state)) || !Number.isInteger(offset) || offset < 0 || offset > 100000) {
    throw fail(400, 'Revisá los filtros.');
  }
  const pool = getPool();
  if(kind==='contactos'){
    const seller=session.role==='vendedor'?session.user:null;
    const {rows}=await pool.query(`select ${resource.select} from contactos_colegios v
      where ($1='' or strpos(lower(${resource.search}),lower($1))>0) and ($2='' or v.estado=$2)
      and ($4::text is null or exists(select 1 from oportunidades_estudiantiles o
        where o.colegio_id=v.colegio_id and o.vendedor=$4))
      order by v.nombre,v.id limit 41 offset $3`,[q,state,offset,seller]);
    const options=seller?[]:(await pool.query('select id,nombre as titulo from colegios where activo order by nombre,id')).rows;
    return {rows:rows.slice(0,40),next:rows.length>40?offset+40:null,options};
  }
  if (kind==='inicio') {
    const {rows:[summary]}=await pool.query(`select
      (select count(*)::int from viajes v left join viajes_turismo_detalle d on d.viaje_id=v.id
        where v.categoria in ('turismo','mixto') and v.estado='activo' and not coalesce(d.archivado,false)) as paquetes,
      (select count(*)::int from consultas_turismo where estado='pendiente') as consultas,
      (select count(*)::int from reservas_turismo where estado='pendiente') as reservas,
      (select count(*)::int from viajes v left join viajes_turismo_detalle d on d.viaje_id=v.id
        where v.categoria in ('turismo','mixto') and v.estado='activo' and not coalesce(d.archivado,false)
        and v.fecha_salida >= (now() at time zone 'America/Argentina/Cordoba')::date) as salidas`);
    return {summary};
  }
  if (kind==='destinos') {
    const {rows}=await pool.query(`select min(trim(destino)) as destino,count(*)::int as paquetes,
      count(*) filter(where estado='activo')::int as activos
      from viajes where categoria in ('turismo','mixto') and trim(destino)<>''
        and ($1='' or strpos(lower(trim(destino)),lower($1))>0)
      group by lower(trim(destino))
      order by lower(trim(destino)) limit 41 offset $2`,[q,offset]);
    return {rows:rows.slice(0,40),next:rows.length>40?offset+40:null,options:[]};
  }
  if (kind==='disponibilidad'||kind==='salidas') {
    const destination=(params.get('destino')||'').trim();
    if (destination.length>120) throw fail(400,'Revisá el destino.');
    const {rows}=await pool.query(`with paquetes as (
      select v.id,v.titulo,v.destino,v.fecha_salida::text,v.fecha_regreso::text,d.cupos,
        coalesce(r.confirmadas,0)::int as confirmadas,coalesce(r.pendientes,0)::int as pendientes,
        case when v.estado<>'activo' or d.archivado then 'fuera_catalogo'
          when d.disponibilidad='sin_cupo' or d.cupos<=coalesce(r.confirmadas,0) then 'sin_cupo'
          else coalesce(d.disponibilidad,'a_confirmar') end as estado,
        case when d.disponibilidad='sin_cupo' then 0
          when d.cupos is not null then greatest(d.cupos-coalesce(r.confirmadas,0),0)::int end as disponibles
      from viajes v left join viajes_turismo_detalle d on d.viaje_id=v.id
      left join lateral (
        select sum(plazas) filter (where estado='confirmada') as confirmadas,
          sum(plazas) filter (where estado='pendiente') as pendientes
        from reservas_turismo where paquete_id=v.id and estado<>'cancelada'
      ) r on true
      where v.categoria in ('turismo','mixto')
        and ($1='' or strpos(lower(concat_ws(' ',v.titulo,v.destino)),lower($1))>0)
        and ($4='' or lower(trim(v.destino))=lower($4))
        and (not $5::boolean or (v.estado='activo' and not coalesce(d.archivado,false)
          and v.fecha_salida >= (now() at time zone 'America/Argentina/Cordoba')::date))
    )
    select * from paquetes where ($2='' or estado=$2)
    order by ${kind==='salidas'?'fecha_salida,':''}titulo,id limit 41 offset $3`,[q,state,offset,destination,kind==='salidas']);
    return {rows:rows.slice(0,40),next:rows.length>40?offset+40:null,options:[]};
  }
  const packageId=['reservas','pasajeros'].includes(kind)?params.get('paquete')||null:null;
  if(packageId && !uuid.test(packageId)) throw fail(400,'Elegí un paquete válido.');
  if(kind==='pasajeros'){
    const {rows}=await pool.query(`select v.titulo as paquete,
        to_char(v.fecha_salida,'DD/MM/YYYY') as salida,nombre,r.cliente
      from reservas_turismo r join viajes v on v.id=r.paquete_id and v.categoria in ('turismo','mixto')
      cross join lateral unnest(r.pasajeros) with ordinality as listado(nombre,orden)
      where r.estado='confirmada' and ($1::uuid is null or r.paquete_id=$1)
        and ($2='' or strpos(lower(concat_ws(' ',nombre,r.cliente,v.titulo)),lower($2))>0)
      order by v.fecha_salida nulls last,v.titulo,listado.nombre,r.id,listado.orden limit 41 offset $3`,[packageId,q,offset]);
    return {rows:rows.slice(0,40),next:rows.length>40?offset+40:null,options:[]};
  }
  const packageFilter=kind==='reservas'?'and ($4::uuid is null or paquete_id=$4)':'';
  const filter = `${resource.scope || 'true'} and ($1='' or strpos(${fold(resource.search)},${fold('$1')})>0)
    and ($2='' or estado=$2) ${packageFilter}`;
  if (kind==='reservas' && params.get('informe')==='1') {
    const exporting=params.get('exportar')==='1';
    const includeSummary=exporting&&params.get('resumen')==='1';
    const {rows} = await pool.query(`with agrupadas as (
      select paquete_id,estado,count(*)::int as reservas,sum(plazas)::int as plazas
      from reservas_turismo v where ${filter} group by paquete_id,estado
    )
    select a.*,p.titulo as paquete,p.destino,
      sum(a.reservas) over()::int as total_reservas,sum(a.plazas) over()::int as total_plazas
    from agrupadas a join viajes p on p.id=a.paquete_id
    order by p.titulo,a.paquete_id,a.estado limit $5 offset $3`,[q,state,exporting?0:offset,packageId,exporting?10001:41]);
    if(exporting && rows.length>10000) throw fail(400,'Acotá los filtros para exportar hasta 10.000 filas.');
    const destinations=new Map();
    if(includeSummary) for(const row of rows) {
      const key=JSON.stringify([row.destino,row.estado]);
      const summary=destinations.get(key)??{destino:row.destino,estado:row.estado,reservas:0,plazas:0};
      summary.reservas+=row.reservas;
      summary.plazas+=row.plazas;
      destinations.set(key,summary);
    }
    return {rows:exporting?rows:rows.slice(0,40),next:!exporting&&rows.length>40?offset+40:null,options:[],canWrite:false,
      ...(includeSummary?{destinos:[...destinations.values()]}:{}),
      totalReservas:rows[0]?.total_reservas??0,totalPlazas:rows[0]?.total_plazas??0};
  }
  const {rows} = await pool.query(`select ${resource.select} from ${resource.table} v
    where ${filter} order by ${resource.order},v.id limit 41 offset $3`, kind==='reservas'?[q,state,offset,packageId]:[q,state,offset]);
  const options = ['reservas','consultas'].includes(kind) ? (await pool.query(`select id,titulo from viajes
    where categoria in ('turismo','mixto') and estado='activo' order by titulo,id`)).rows : [];
  const packageName=packageId?(await pool.query("select titulo from viajes where id=$1 and categoria in ('turismo','mixto')",[packageId])).rows[0]?.titulo:null;
  return {packageName,rows:rows.slice(0,40), next:rows.length>40?offset+40:null, options};
}

async function save(kind, input, actor) {
  const resource = resources[kind];
  if (!input || !uuid.test(input.id || '') || !resource.states.includes(input.estado) ||
      (input.version !== undefined && (typeof input.version !== 'string' || !input.version || input.version.length > 80))) {
    throw fail(400, 'Revisá los datos del registro.');
  }
  const values = kind === 'sucursales'
    ? [text(input,'nombre',150,true),text(input,'localidad',100,true),text(input,'domicilio',200,true),
      text(input,'telefono',60),text(input,'email',150),input.estado]
    : kind === 'productos'
    ? [text(input,'titulo',150,true),text(input,'destino',120,true),text(input,'nivel',80),integer(input,'anio',1900,2199,true),input.estado]
    : kind === 'reservas'
      ? [input.paquete_id,text(input,'cliente',150,true),text(input,'telefono',60,true),integer(input,'plazas',1,500),text(input,'observaciones',1000),input.estado]
      : kind === 'contactos'
      ? [input.colegio_id,text(input,'nombre',150,true),text(input,'cargo',100),text(input,'telefono',60),text(input,'email',150),input.estado]
      : kind === 'consultas'
      ? [input.paquete_id || null,text(input,'cliente',150,true),text(input,'telefono',60,true),text(input,'consulta',1000,true),input.estado]
      : [text(input,'nombre',150,true),text(input,'servicio',100,true),text(input,'telefono',60),text(input,'email',150),
        text(input,'observaciones',1000),input.estado];
  if (kind === 'reservas' && !uuid.test(values[0] || '')) throw fail(400, 'Elegí un paquete turístico.');
  if (kind==='consultas' && values[0] && !uuid.test(values[0])) throw fail(400, 'Elegí un paquete turístico válido.');
  let passengers;
  if(kind==='reservas'&&input.pasajeros!==undefined){
    if(!Array.isArray(input.pasajeros)||input.pasajeros.some(name=>typeof name!=='string'||!name.trim()||name.trim().length>150)){
      throw fail(400,'Ingresá un nombre completo por línea, de hasta 150 caracteres.');
    }
    passengers=input.pasajeros.map(name=>name.trim());
    if(passengers.length>values[3]) throw fail(400,'La lista de pasajeros supera las plazas de la reserva.');
  }
  if(kind==='contactos'&&(!uuid.test(values[0]||'')||(!values[3]&&!values[4]))){
    throw fail(400,'Elegí un colegio e ingresá un teléfono o correo.');
  }
  const email=values[resource.fields.indexOf('email')];
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, 'Revisá el correo electrónico.');

  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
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
    if(kind==='contactos'){
      const {rowCount}=await client.query(`select 1 from colegios c where c.id=$1 and (c.activo or exists(
        select 1 from contactos_colegios v where v.id=$2 and v.colegio_id=c.id)) for share`,[values[0],input.id]);
      if(!rowCount) throw fail(400,'Elegí un colegio activo del padrón.');
    }
    if (kind==='consultas' && values[0]) {
      const {rowCount}=await client.query(`select 1 from viajes
        where id=$1 and categoria in ('turismo','mixto') and (estado='activo' or exists (
          select 1 from consultas_turismo where id=$2 and paquete_id=$1
        )) for share`,[values[0],input.id]);
      if (!rowCount) throw fail(400, 'Elegí un paquete activo de Turismo Tradicional.');
    }
    if(kind==='reservas'&&passengers===undefined&&input.version){
      const {rows:[previous]}=await client.query('select cardinality(pasajeros) as cantidad from reservas_turismo where id=$1',[input.id]);
      if(previous?.cantidad>values[3]) throw fail(400,'Reducí primero la lista de pasajeros para ajustar las plazas.');
    }
    const fields=passengers===undefined?resource.fields:[...resource.fields,'pasajeros'];
    const params = passengers===undefined?[input.id,...values]:[input.id,...values,passengers];
    const columns = fields.join(',');
    const placeholders = fields.map((_,i)=>'$'+(i+2)).join(',');
    const assignments = fields.map((field,i)=>field+'=$'+(i+2)).join(',');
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

module.exports = {list,save};
