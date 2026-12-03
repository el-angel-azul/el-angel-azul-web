const db = require('./db');
const { plans } = require('./student-accounts');
const fail = (message, statusCode = 400) => Object.assign(new Error(message), {statusCode});

async function read(id) {
  const {rows: [contract]} = await db.getPool().query(`
    select c.id,c.codigo_contrato,g.curso,g.division,co.nombre as colegio,
           v.titulo as producto,v.fecha_salida::text,v.fecha_regreso::text,
           coalesce(d.revision,0) as revision,d.suscriptores,d.fecha_limite_pago::text,
           o.id as oportunidad_id,o.titulo as oportunidad,o.vendedor,
           p.id as propuesta_id,p.revision as propuesta_revision,p.titulo as propuesta,
           a.autorizada_en
    from contratos c join viajes v on v.id=c.viaje_id and v.categoria='estudiantil'
    left join grupos g on g.id=c.grupo_id left join colegios co on co.id=g.colegio_id
    left join datos_contrato_grupal d on d.contrato_id=c.id
    left join oportunidades_estudiantiles o on o.contrato_id=c.id
    left join propuestas_comerciales p on p.id=o.propuesta_cierre_id
    left join autorizaciones_propuestas_comerciales a on a.propuesta_id=p.id
    where c.id=$1
  `,[id]);
  if (!contract) throw fail('No encontramos ese contrato estudiantil.',404);
  const options = (await plans()).filter(plan => plan.contrato_id === id);
  return {contract, options};
}

function normalize(body) {
  if (!body || !Number.isInteger(body.revision) || body.revision < 0 ||
      !Array.isArray(body.suscriptores) || body.suscriptores.length !== 2) {
    throw fail('Completá los datos de los dos suscriptores.');
  }
  const subscribers = body.suscriptores.map(row => {
    const nombre = String(row?.nombre ?? '').trim();
    const dni = String(row?.dni ?? '').trim();
    const telefono = String(row?.telefono ?? '').trim();
    const email = String(row?.email ?? '').trim();
    if (nombre.length < 3 || nombre.length > 120 || !/^\d{7,8}$/.test(dni) ||
        telefono.length > 40 || email.length > 160 ||
        (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      throw fail('Revisá el nombre, DNI y datos de contacto de cada suscriptor.');
    }
    return {nombre,dni,telefono,email};
  });
  if (subscribers[0].dni === subscribers[1].dni) throw fail('Los suscriptores deben ser dos personas distintas.');
  const deadline = body.fecha_limite_pago || null;
  if (deadline && (typeof deadline !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(deadline) ||
      !Number.isFinite(Date.parse(deadline)) || new Date(deadline).toISOString().slice(0,10) !== deadline)) {
    throw fail('Revisá la fecha límite de pago.');
  }
  return {subscribers,deadline};
}

async function save(id, body, actor) {
  const {subscribers,deadline} = normalize(body);
  const client = await db.getPool().connect();
  try {
    await client.query('BEGIN');
    const {rows: [contract]} = await client.query(`
      select c.id,v.fecha_salida::text from contratos c
      join viajes v on v.id=c.viaje_id and v.categoria='estudiantil'
      where c.id=$1 for update of c
    `,[id]);
    if (!contract) throw fail('No encontramos ese contrato estudiantil.',404);
    if (deadline && contract.fecha_salida && deadline > contract.fecha_salida) {
      throw fail('La fecha límite de pago no puede quedar después de la salida.');
    }
    const {rows: [current]} = await client.query('select revision from datos_contrato_grupal where contrato_id=$1',[id]);
    if ((current?.revision || 0) !== body.revision) throw fail('El contrato cambió. Volvé a abrirlo antes de guardar.',409);
    const revision = body.revision + 1;
    await client.query(`insert into datos_contrato_grupal values ($1,$2,$3::jsonb,$4)
      on conflict (contrato_id) do update set revision=excluded.revision,
      suscriptores=excluded.suscriptores,fecha_limite_pago=excluded.fecha_limite_pago`,
    [id,revision,JSON.stringify(subscribers),deadline]);
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
      values('contrato_grupal',$1,'actualizar_suscriptores',$2,jsonb_build_object('revision',$3::integer))`,
    [id,actor,revision]);
    await client.query('COMMIT');
    return {revision};
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
module.exports = {read,save};
