const db = require('./db');
const {cents} = require('./student-accounts');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const states = ['contacto','reunion','propuesta','ganada','perdida'];
const fail = (message,statusCode=400) => Object.assign(new Error(message),{statusCode});

function text(value,min,max,message) {
  const clean = typeof value==='string' ? value.trim() : '';
  if (clean.length<min || clean.length>max) throw fail(message);
  return clean;
}

async function transaction(run, readOnly=false) {
  const client = await db.getPool().connect();
  try {
    await client.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');
    const value = await run(client);
    await client.query('COMMIT');
    return value;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

const scope = session => session.role==='admin' ? null : session.user;

const selection = `select o.*,c.nombre as colegio, ct.codigo_contrato
  from oportunidades_estudiantiles o join colegios c on c.id=o.colegio_id
  left join contratos ct on ct.id=o.contrato_id`;

async function list(params,session) {
  const q = (params.get('q')||'').trim();
  const state = params.get('estado')||'';
  const offset = Number(params.get('offset')||0);
  if (q.length>100 || (state && !states.includes(state)) || !Number.isInteger(offset) || offset<0 || offset>100000) {
    throw fail('Revisá los filtros de oportunidades.');
  }
  const rows = (await db.getPool().query(selection+`
    where ($1::text is null or o.vendedor=$1) and ($2='' or o.estado=$2)
      and ($3='' or concat_ws(' ',c.nombre,o.titulo,ct.codigo_contrato) ilike '%'||$3||'%')
    order by o.actualizado_en desc,o.id desc limit 41 offset $4`,[scope(session),state,q,offset])).rows;
  return {rows:rows.slice(0,40),next:rows.length>40?offset+40:null};
}

async function read(id,session) {
  const pool = db.getPool();
  const row = (await pool.query(selection+`
    where o.id=$1 and ($2::text is null or o.vendedor=$2)`,[id,scope(session)])).rows[0];
  if (!row) throw fail('No encontramos esa oportunidad.',404);
  const activities = (await pool.query(`select a.id,a.tipo,a.detalle,a.actor,a.datos,a.creado_en
    from actividades_comerciales a join oportunidades_estudiantiles o on o.id=a.oportunidad_id
    where a.oportunidad_id=$1 and ($2::text is null or o.vendedor=$2)
    order by a.creado_en desc,a.id desc limit 100`,[id,scope(session)])).rows;
  const contracts = ['ganada','perdida'].includes(row.estado) ? [] : (await pool.query(`select ct.id,ct.codigo_contrato,v.titulo,g.curso,g.division
    from contratos ct join grupos g on g.id=ct.grupo_id join viajes v on v.id=ct.viaje_id
    where g.colegio_id=$1 and ct.estado='activo' and v.categoria in ('estudiantil','mixto')
      and not exists(select 1 from oportunidades_estudiantiles o where o.contrato_id=ct.id)
    order by ct.codigo_contrato,ct.id limit 100`,[row.colegio_id])).rows;
  return {...row,actividades:activities,contratos_disponibles:contracts};
}

async function enabledSeller(client,username) {
  if(!(await client.query('select 1 from admin_usuarios where username=$1 and activo for share',[username])).rows.length)
    throw fail('Elegí un vendedor habilitado.');
}

// Rastro para Actividad, en la misma transacción que el cambio. Sin los textos libres de la gestión.
const audit=(client,id,action,actor,detail)=>client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
  values('oportunidad_estudiantil',$1,$2,$3,$4::jsonb)`,[id,action,actor,JSON.stringify(detail)]);

async function create(input,session,sellers) {
  const {id,colegioId}=input;
  if (!UUID.test(id||'') || !UUID.test(colegioId||'')) throw fail('Elegí un colegio del padrón.');
  const title=text(input.titulo,3,120,'Ingresá un título de 3 a 120 caracteres.');
  const detail=text(input.detalle,3,2000,'Ingresá el detalle del primer contacto.');
  const seller=scope(session) || input.vendedor || session.user;
  if (!sellers.includes(seller)) throw fail('Elegí un vendedor habilitado.');
  return transaction(async client=>{
    await enabledSeller(client,seller);
    if (!(await client.query('select 1 from colegios where id=$1 for key share',[colegioId])).rows.length) {
      throw fail('No encontramos ese colegio.',404);
    }
    const row=(await client.query(`insert into oportunidades_estudiantiles(id,colegio_id,titulo,vendedor)
      values($1,$2,$3,$4) on conflict do nothing returning *`,[id,colegioId,title,seller])).rows[0];
    if (!row) {
      const prior=(await client.query(`select o.*,a.detalle,a.actor,a.datos from oportunidades_estudiantiles o
        join actividades_comerciales a on a.id=o.id where o.id=$1`,[id])).rows[0];
      if (prior?.actor===session.user && prior.datos.vendedor===seller && prior.colegio_id===colegioId &&
        prior.titulo===title && prior.detalle===detail) return {id,creada:false};
      throw fail('La solicitud ya corresponde a otra oportunidad.',409);
    }
    await client.query(`insert into actividades_comerciales(id,oportunidad_id,tipo,detalle,actor,datos)
      values($1,$1,'contacto',$2,$3,$4::jsonb)`,[id,detail,session.user,JSON.stringify({vendedor:seller})]);
    await audit(client,id,'crear',session.user,{vendedor:seller});
    return {id,creada:true};
  });
}

async function record(id,input,session,sellers) {
  if (!UUID.test(input.id||'') || !Number.isInteger(input.version) || input.version<1 ||
      ![...states,'asignacion'].includes(input.tipo)) throw fail('La actividad o la versión no es válida.');
  const detail=text(input.detalle,3,2000,'Ingresá un detalle de 3 a 2000 caracteres.');
  const assigning=input.tipo==='asignacion';
  const contract = input.tipo==='ganada' ? input.contratoId : null;
  if (input.tipo==='ganada' && !UUID.test(contract||'')) throw fail('Elegí el contrato grupal activo de este colegio.');
  const payload={version:input.version,contrato:contract,vendedor:assigning?input.vendedor:null};
  return transaction(async client=>{
    const row=(await client.query(`select * from oportunidades_estudiantiles
      where id=$1 and ($2::text is null or vendedor=$2) for update`,[id,scope(session)])).rows[0];
    if (!row) throw fail('No encontramos esa oportunidad.',404);
    const prior=(await client.query('select * from actividades_comerciales where id=$1',[input.id])).rows[0];
    if (prior) {
      if (prior.oportunidad_id===id && prior.actor===session.user && prior.tipo===input.tipo &&
          prior.detalle===detail && Object.entries(payload).every(([key,value])=>prior.datos[key]===value)) return {version:row.version,creada:false};
      throw fail('La solicitud ya corresponde a otra actividad.',409);
    }
    if (row.version!==input.version) throw fail('La oportunidad cambió. Actualizá antes de continuar.',409);
    if (['ganada','perdida'].includes(row.estado)) throw fail('La oportunidad ya está cerrada.',409);
    const seller=assigning?input.vendedor:row.vendedor;
    if (assigning && (session.role!=='admin' || !sellers.includes(seller))) {
      throw fail('Administración debe asignar un vendedor habilitado.',403);
    }
    if(assigning) await enabledSeller(client,seller);
    const quote=contract ? await latestProposal(client,id) : null;
    if (contract) {
      if (quote && (!quote.autorizada_en || !quote.vigente)) {
        throw fail('Autorizá la propuesta vigente antes de cerrar la oportunidad como ganada.',409);
      }
      const linked=(await client.query(`select ct.id from contratos ct join grupos g on g.id=ct.grupo_id
        join viajes v on v.id=ct.viaje_id where ct.id=$1 and g.colegio_id=$2
          and ct.estado='activo' and v.categoria in ('estudiantil','mixto') for share of ct,g,v`,[contract,row.colegio_id])).rows[0];
      if (!linked || (await client.query('select 1 from oportunidades_estudiantiles where contrato_id=$1',[contract])).rows.length) {
        throw fail('El contrato debe estar activo, pertenecer al colegio y estar libre.',409);
      }
    }
    const activity=(await client.query(`insert into actividades_comerciales(id,oportunidad_id,tipo,detalle,actor,datos)
      values($1,$2,$3,$4,$5,$6::jsonb) on conflict do nothing returning id`,[input.id,id,input.tipo,detail,session.user,JSON.stringify(payload)])).rows[0];
    if (!activity) throw fail('La solicitud ya corresponde a otra actividad.',409);
    const state=assigning || (states.indexOf(input.tipo)<states.indexOf(row.estado)) ? row.estado : input.tipo;
    const updated=(await client.query(`update oportunidades_estudiantiles
      set estado=$2,vendedor=$3,contrato_id=$4,propuesta_cierre_id=$5,version=version+1,actualizado_en=now()
      where id=$1 returning version`,[id,state,seller,contract,quote?.id||null])).rows[0];
    await audit(client,id,input.tipo,session.user,assigning?{vendedor_anterior:row.vendedor,vendedor:seller}:{estado_anterior:row.estado,estado:state});
    return {...updated,creada:true};
  }).catch(error=>{
    if (error.code==='23505') throw fail('El contrato ya está vinculado con otra oportunidad.',409);
    throw error;
  });
}
async function meetings(session,opportunity=null) {
  const rows=(await db.getPool().query(`select r.*,o.titulo,o.vendedor,c.nombre as colegio,
      (r.estado='programada' and r.fecha_hora<now()) as pendiente_resultado
    from reuniones_comerciales r join oportunidades_estudiantiles o on o.id=r.oportunidad_id
    join colegios c on c.id=o.colegio_id
    where ($1::text is null or o.vendedor=$1)
      and case when $2::uuid is null then r.estado='programada' and o.estado not in ('ganada','perdida') else r.oportunidad_id=$2 end
    order by (r.estado<>'programada'),r.fecha_hora,r.id limit 100`,[scope(session),opportunity])).rows;
  return rows;
}

async function recordMeeting(opportunity,meeting,input,session) {
  const operation=input.id;
  const mode=meeting?input.accion:'programar';
  if (!UUID.test(operation||'') || !['programar','reprogramar','realizar','cancelar'].includes(mode) ||
      (meeting && (!Number.isInteger(input.version)||input.version<1))) throw fail('La acción o la versión de la reunión no es válida.');
  const active=mode==='programar'||mode==='reprogramar';
  const detail=text(input.detalle,3,2000,'Ingresá un detalle de 3 a 2000 caracteres.');
  const date=active?input.fechaHora:null;
  const place=active?text(input.lugar,3,200,'Ingresá el lugar o modalidad de la reunión.'):null;
  if (active && (typeof date!=='string' || date.startsWith('0000') || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date+'Z')) || new Date(date+'Z').toISOString().slice(0,16)!==date)) {
    throw fail('Ingresá una fecha y una hora válidas.');
  }
  const id=meeting||operation;
  const payload={reunion:id,accion:mode,fecha:date,lugar:place,version:input.version??null};
  return transaction(async client=>{
    const row=(await client.query(`select estado from oportunidades_estudiantiles
      where id=$1 and ($2::text is null or vendedor=$2) for update`,[opportunity,scope(session)])).rows[0];
    if (!row) throw fail('No encontramos esa oportunidad.',404);
    const prior=(await client.query('select * from actividades_comerciales where id=$1',[operation])).rows[0];
    if (prior) {
      if (prior.oportunidad_id===opportunity && prior.actor===session.user && prior.detalle===detail &&
          Object.entries(payload).every(([key,value])=>prior.datos[key]===value)) return {id,creada:false};
      throw fail('La solicitud ya corresponde a otra actividad.',409);
    }
    if (active && ['ganada','perdida'].includes(row.estado)) throw fail('La oportunidad ya está cerrada.',409);
    if (active && !(await client.query(`select ($1::timestamp at time zone 'America/Argentina/Cordoba') > now() as futura`,[date])).rows[0].futura) {
      throw fail('La reunión debe quedar programada para una fecha y hora futuras.');
    }
    const activity=(await client.query(`insert into actividades_comerciales(id,oportunidad_id,tipo,detalle,actor,datos)
      values($1,$2,'reunion',$3,$4,$5::jsonb) on conflict do nothing returning id`,[operation,opportunity,detail,session.user,JSON.stringify(payload)])).rows[0];
    if (!activity) throw fail('La solicitud ya corresponde a otra actividad.',409);
    if (meeting) {
      const state={reprogramar:'programada',realizar:'realizada',cancelar:'cancelada'}[mode];
      const updated=(await client.query(`update reuniones_comerciales set
        fecha_hora=coalesce($3::timestamp at time zone 'America/Argentina/Cordoba',fecha_hora),
        lugar=coalesce($4,lugar),estado=$5,version=version+1
        where id=$1 and oportunidad_id=$2 and estado='programada' and version=$6 returning id`,
        [id,opportunity,date,place,state,input.version])).rows[0];
      if (!updated) throw fail('La reunión no está disponible o cambió. Actualizá la oportunidad.',409);
    } else {
      await client.query(`insert into reuniones_comerciales(id,oportunidad_id,fecha_hora,lugar)
        values($1,$2,$3::timestamp at time zone 'America/Argentina/Cordoba',$4)`,[id,opportunity,date,place]);
    }
    await client.query(`update oportunidades_estudiantiles set actualizado_en=now(),
      estado=case when $2='realizar' and estado='contacto' then 'reunion' else estado end,
      version=version+1 where id=$1`,[opportunity,mode]);
    await audit(client,opportunity,mode+'_reunion',session.user,mode==='realizar'&&row.estado==='contacto'?{estado_anterior:'contacto',estado:'reunion'}:{});
    return {id,creada:true};
  });
}

const proposalSelect=`select p.id,p.revision,p.titulo,p.alcance,p.condiciones,p.vigente_hasta::text,
  p.precio_pasajero_centavos::text,p.creada_por,p.creada_en,a.autorizada_por,a.autorizada_en,
  p.vigente_hasta>=(now() at time zone 'America/Argentina/Cordoba')::date as vigente
  from propuestas_comerciales p left join autorizaciones_propuestas_comerciales a on a.propuesta_id=p.id`;

async function latestProposal(client,opportunity) {
  return (await client.query(proposalSelect+` where p.oportunidad_id=$1
    order by p.revision desc limit 1`,[opportunity])).rows[0];
}

async function proposals(opportunity,session) {
  return (await db.getPool().query(proposalSelect+`
    join oportunidades_estudiantiles o on o.id=p.oportunidad_id
    where p.oportunidad_id=$1 and ($2::text is null or o.vendedor=$2)
    order by p.revision desc limit 100`,[opportunity,scope(session)])).rows;
}

async function proposalLock(client,opportunity,session) {
  const row=(await client.query(`select estado from oportunidades_estudiantiles
    where id=$1 and ($2::text is null or vendedor=$2) for update`,[opportunity,scope(session)])).rows[0];
  if (!row) throw fail('No encontramos esa oportunidad.',404);
  return row;
}

async function saveProposal(opportunity,input,session) {
  if (!UUID.test(input.id||'') || !Number.isInteger(input.revision) || input.revision<0) throw fail('La revisión de propuesta no es válida.');
  const title=text(input.titulo,3,120,'Ingresá un título de 3 a 120 caracteres.');
  const scopeText=text(input.alcance,3,4000,'Describí el viaje y los servicios de la propuesta.');
  const terms=text(input.condiciones,3,4000,'Ingresá las condiciones comerciales.');
  const amount=String(input.precioPasajero??'').trim();
  const price=amount ? String(cents(amount.replace(',','.'))) : null;
  const date=input.vigenteHasta;
  if (typeof date!=='string' || date.startsWith('0000') || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date) throw fail('Ingresá una fecha de vigencia válida.');
  return transaction(async client=>{
    const row=await proposalLock(client,opportunity,session);
    const prior=(await client.query(`select *,vigente_hasta::text,precio_pasajero_centavos::text from propuestas_comerciales where id=$1`,[input.id])).rows[0];
    if (prior) {
      if (prior.oportunidad_id===opportunity && prior.creada_por===session.user && prior.revision===input.revision+1 &&
          prior.titulo===title && prior.alcance===scopeText && prior.condiciones===terms && prior.vigente_hasta===date && prior.precio_pasajero_centavos===price) {
        return {id:prior.id,revision:prior.revision,creada:false};
      }
      throw fail('La solicitud ya corresponde a otra propuesta.',409);
    }
    if (['ganada','perdida'].includes(row.estado)) throw fail('La oportunidad ya está cerrada.',409);
    const current=await latestProposal(client,opportunity);
    if ((current?.revision||0)!==input.revision) throw fail('La propuesta cambió. Actualizá antes de guardar.',409);
    const revision=input.revision+1;
    const inserted=(await client.query(`insert into propuestas_comerciales
      (id,oportunidad_id,revision,titulo,alcance,condiciones,vigente_hasta,creada_por,precio_pasajero_centavos)
      select $1,$2,$3,$4,$5,$6,$7::date,$8,$9 where $7::date>=(now() at time zone 'America/Argentina/Cordoba')::date
      on conflict do nothing returning id`,[input.id,opportunity,revision,title,scopeText,terms,date,session.user,price])).rows[0];
    if (!inserted) throw fail('Revisá la vigencia de la propuesta o actualizá si ya se registró.',409);
    await client.query(`update oportunidades_estudiantiles set estado='propuesta',version=version+1,actualizado_en=now() where id=$1`,[opportunity]);
    await audit(client,opportunity,'guardar_propuesta',session.user,{revision,precio_centavos:price});
    return {id:inserted.id,revision,creada:true};
  });
}

async function authorizeProposal(opportunity,id,input,session) {
  if (session.role!=='admin') throw fail('Solo Administración puede autorizar propuestas.',403);
  if (input.confirmada!==true) throw fail('Confirmá que revisaste esta versión de la propuesta.');
  return transaction(async client=>{
    const row=await proposalLock(client,opportunity,session);
    const proposal=await latestProposal(client,opportunity);
    if (!proposal || proposal.id!==id) throw fail('Solo se puede autorizar la última versión de esta oportunidad.',409);
    if (proposal.autorizada_en) return {id,creada:false};
    if (!proposal.vigente || ['ganada','perdida'].includes(row.estado)) throw fail('La propuesta ya no está disponible para autorizar.',409);
    await client.query(`insert into autorizaciones_propuestas_comerciales(propuesta_id,autorizada_por)
      values($1,$2)`,[id,session.user]);
    await audit(client,opportunity,'autorizar_propuesta',session.user,{revision:proposal.revision});
    await client.query('update oportunidades_estudiantiles set actualizado_en=now() where id=$1',[opportunity]);
    return {id,creada:true};
  });
}

async function schools(params) {
  const q=text(params.get('q'),2,100,'Ingresá entre 2 y 100 caracteres para buscar un colegio.');
  return (await db.getPool().query(`select id,nombre from colegios
    where nombre ilike '%'||$1||'%' order by lower(nombre),id limit 30`,[q])).rows;
}

async function report(params,session) {
  const seller=params.get('vendedor')||'';
  const school=params.get('colegio')||null;
  const exporting=params.get('exportar')==='1';
  const includeSummary=!exporting||params.get('resumen')==='1';
  const year=params.get('temporada')||'';
  const destination=(params.get('destino')||'').trim();
  const q=(params.get('q')||'').trim();
  const offset=Number(params.get('offset')||0);
  if ((school&&!UUID.test(school)) || (seller&&!/^[a-z][a-z0-9_]{2,31}$/.test(seller)) ||
      (year&&year!=='sin-temporada'&&!/^[1-9]\d{3}$/.test(year)) ||
      q.length>100 || destination.length>160 || !Number.isInteger(offset) || offset<0 || offset>100000) {
    throw fail('Revisá los filtros del reporte comercial.');
  }
  const filters=[scope(session),seller,q,year,school,destination];
  const source=`with cartera as (
    select o.id,o.vendedor,o.estado,o.titulo,o.contrato_id,co.id as colegio_id,co.nombre as colegio,
      ct.codigo_contrato,g.pasajeros_esperados,
      case when f.contrato_id is not null then f.datos->>'destino' else v.destino end as destino,
      case when f.contrato_id is not null then f.datos->>'temporada' else v.anio::text end as temporada
    from oportunidades_estudiantiles o join colegios co on co.id=o.colegio_id
    left join contratos ct on ct.id=o.contrato_id
    left join grupos g on g.id=ct.grupo_id left join viajes v on v.id=ct.viaje_id
    left join condiciones_contratos_firmados f on f.contrato_id=ct.id
    where ($1::text is null or o.vendedor=$1) and ($2='' or o.vendedor=$2)
      and ($5::uuid is null or co.id=$5)
      and ($3='' or concat_ws(' ',co.nombre,o.titulo,ct.codigo_contrato) ilike '%'||$3||'%')
  ), filtrada as (
    select * from cartera where ($4='' or coalesce(temporada,'sin-temporada')=$4)
      and ($6='' or strpos(lower(destino),lower($6))>0)
  )`;
  return transaction(async client=>{
    const {rows:colegios}=exporting?{rows:[]}:await client.query(`select distinct co.id,co.nombre
      from oportunidades_estudiantiles o join colegios co on co.id=o.colegio_id
      where ($1::text is null or o.vendedor=$1) order by co.nombre,co.id`,[filters[0]]);
    const {rows:vendedores}=!includeSummary?{rows:[]}:await client.query(source+`
      select vendedor,count(*)::int as oportunidades,
        count(*) filter (where estado='ganada')::int as ganadas,
        count(*) filter (where estado='perdida')::int as perdidas,
        count(*) filter (where estado not in ('ganada','perdida'))::int as abiertas
      from cartera group by vendedor order by vendedor`,filters);
    const {rows:temporadas}=!includeSummary?{rows:[]}:await client.query(source+`
      select temporada,count(*)::int as contratos,count(distinct colegio_id)::int as colegios
      from filtrada where estado='ganada' group by temporada order by temporada desc nulls last`,filters);
    const {rows:rows}=await client.query(source+`, pagina as (
      select * from filtrada where estado='ganada'
      order by temporada desc nulls last,lower(colegio),codigo_contrato,id limit $7 offset $8
    )
    select pagina.*,p.inscriptos from pagina cross join lateral (
      select count(*)::int as inscriptos from pasajeros p where p.contrato_id=pagina.contrato_id and p.estado='activo'
    ) p order by temporada desc nulls last,lower(colegio),codigo_contrato,id`,[...filters,exporting?10001:41,exporting?0:offset]);
    if(exporting){
      if(rows.length>10000) throw fail('Acotá los filtros para exportar hasta 10.000 contratos.');
      return {contratos:rows,...(includeSummary?{vendedores,temporadas}:{})};
    }
    return {colegios,vendedores,temporadas,contratos:rows.slice(0,40),next:rows.length>40?offset+40:null};
  },true);
}

module.exports={list,read,create,record,schools,meetings,recordMeeting,proposals,saveProposal,authorizeProposal,report};
