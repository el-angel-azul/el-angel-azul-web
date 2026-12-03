// Ficha médica del pasajero. Datos sensibles: solo el servidor los lee o escribe, la familia
// únicamente los de sus pasajeros, y el registro de auditoría guarda quién y qué campos, nunca el contenido.
const db = require('./db');
const portal = require('./passenger-portal');
const { validarFichaMedica } = require('../assets/js/modules/medical-validation.js');
const medicalPdf = require('./medical-pdf');

const fail = (message, statusCode = 400) => Object.assign(Error(message), { statusCode });

async function passengerKey(client, id, lock = false) {
  const row = (await client.query('select id from pasajeros where id::text=$1 or legacy_id=$1' + (lock ? ' for update' : ''), [id])).rows[0];
  if (!row) throw fail('Pasajero no encontrado.', 404);
  return row.id;
}

const dto = (row) => row
  ? { revision: row.revision, datos: row.datos, actualizadoEn: row.updated_at, actualizadoPor: { tipo: row.actor_tipo, nombre: row.actor_nombre } }
  : { revision: 0, datos: null, actualizadoEn: null, actualizadoPor: null };

async function readRow(client, key) {
  return (await client.query('select revision,datos,updated_at,actor_tipo,actor_nombre from fichas_medicas where pasajero_id=$1', [key])).rows[0];
}

// Contexto: { identity } para la familia (portal) o { admin: 'usuario' } para la agencia.
async function read(id, context) {
  if (context.identity) await portal.owns(context.identity, id);
  else if (!context.admin) throw fail('Iniciá sesión.', 401);
  const pool = db.getPool();
  const key = await passengerKey(pool, id);
  const row = await readRow(pool, key);
  if (row && context.admin) {
    await pool.query("insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle) values('ficha_medica',$1,'consultar',$2,'{}'::jsonb)", [key, context.admin]);
  }
  return dto(row);
}

async function save(id, input, context) {
  if (context.identity) await portal.owns(context.identity, id);
  else if (!context.admin) throw fail('Iniciá sesión.', 401);
  if (!input || typeof input !== 'object' || Array.isArray(input) || !Number.isInteger(input.revision) || input.revision < 0) throw fail('Revisá la ficha médica.');
  if (input.consentimiento !== true) throw fail('Hace falta el consentimiento para guardar datos de salud.');
  const result = validarFichaMedica(input.datos);
  if (!result.ok) throw Object.assign(fail('Revisá los datos marcados.'), { errores: result.errores });
  const actor = context.identity ? { tipo: 'familia', nombre: context.identity.nombre || 'Familia' } : { tipo: 'agencia', nombre: context.admin };
  const client = await db.getPool().connect();
  try {
    await client.query('BEGIN');
    const key = await passengerKey(client, id, true);
    const previous = await readRow(client, key);
    if (input.revision !== (previous ? previous.revision : 0)) throw fail('La ficha médica cambió en otra sesión. Volvé a consultarla antes de guardar para no perder datos.', 409);
    const revision = (previous ? previous.revision : 0) + 1;
    await client.query(
      `insert into fichas_medicas(pasajero_id,revision,datos,consentimiento_at,actor_tipo,actor_nombre)
       values($1,$2,$3::jsonb,now(),$4,$5)
       on conflict(pasajero_id) do update set revision=excluded.revision,datos=excluded.datos,consentimiento_at=excluded.consentimiento_at,actor_tipo=excluded.actor_tipo,actor_nombre=excluded.actor_nombre,updated_at=now()`,
      [key, revision, JSON.stringify(result.datos), actor.tipo, actor.nombre]
    );
    await client.query("update pasajeros set ficha_medica_estado='cargada' where id=$1", [key]);
    const campos = Object.keys(result.datos).filter((campo) => JSON.stringify(result.datos[campo]) !== JSON.stringify(previous?.datos?.[campo]));
    await client.query("insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle) values('ficha_medica',$1,'guardar',$2,$3::jsonb)", [key, actor.tipo === 'agencia' ? actor.nombre : `familia:${context.identity.id}`, JSON.stringify({ revision, actor: actor.tipo, campos })]);
    await client.query('COMMIT');
    return dto(await readRow(db.getPool(), key));
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}


// PDF imprimible de lo último guardado. Mismos permisos que leer la ficha; queda registrado quién lo imprimió.
async function pdf(id, context) {
  if (context.identity) await portal.owns(context.identity, id);
  else if (!context.admin) throw fail('Iniciá sesión.', 401);
  const pool = db.getPool();
  const key = await passengerKey(pool, id);
  const row = await readRow(pool, key);
  if (!row) throw fail('Todavía no hay una ficha médica cargada para este pasajero.', 404);
  const pasajero = (await pool.query(
    `select pe.nombre,pe.apellido,pe.tipo_documento,pe.numero_documento,pe.nacimiento::text nacimiento,pe.telefono,
            c.nombre colegio,g.curso,g.division,v.destino viaje,k.codigo_contrato,adhesion.*
       from pasajeros p join personas pe on pe.id=p.persona_id
       left join grupos g on g.id=p.grupo_id left join colegios c on c.id=g.colegio_id
       left join viajes v on v.id=p.viaje_id left join contratos k on k.id=p.contrato_id
       left join contratos_individuales ci on ci.pasajero_id=p.id
       left join lateral (
         select f.pasajero_sexo,f.domicilio_localidad,f.domicilio_provincia,
           concat_ws(' ',f.domicilio_calle,f.domicilio_numero,
             nullif(concat_ws(' / ',nullif(f.domicilio_piso,''),nullif(f.domicilio_departamento,'')),''),
             f.domicilio_codigo_postal) as domicilio
         from inscripciones i join fichas_adhesion f on f.inscripcion_id=i.id
         where i.pasajero_id=p.id and i.persona_id=p.persona_id and i.viaje_id=p.viaje_id
           and f.estado_revision='aprobada' and (ci.ficha_id is null or ci.ficha_id=f.id)
         order by f.created_at desc,f.id limit 1
       ) adhesion on true
      where p.id=$1`, [key])).rows[0];
  await pool.query("insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle) values('ficha_medica',$1,'imprimir',$2,'{}'::jsonb)", [key, context.admin || `familia:${context.identity.id}`]);
  const bytes = await medicalPdf.generarPdfFichaMedica({ pasajero, ficha: dto(row) });
  return { bytes, nombreArchivo: medicalPdf.nombreArchivoPdf(pasajero) };
}

module.exports = { read, save, pdf };
