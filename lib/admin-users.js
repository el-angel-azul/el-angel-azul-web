const db = require('./db');
const fail = (message,statusCode=400) => Object.assign(new Error(message),{statusCode});
const SELECT = 'select id,username,nombre,activo,updated_at::text as version from admin_usuarios';

function effective(row, configured) {
  return {
    usuario:configured.usuario,
    nombre:row?.nombre || configured.nombre,
    perfil:configured.perfil,
    configurada:configured.configurada,
    activo:configured.usuario==='admin' || (row?.activo ?? true),
    version:row?.version ?? null
  };
}

async function read(username, configured, client=db.getPool()) {
  const {rows:[row]}=await client.query(SELECT+' where username=$1',[username]);
  return effective(row,configured);
}

async function list(configured) {
  const {rows}=await db.getPool().query(SELECT+' where username=any($1::text[])',[configured.map(row=>row.usuario)]);
  const byUsername=new Map(rows.map(row=>[row.username,row]));
  return configured.map(account=>effective(byUsername.get(account.usuario),account));
}

async function save(username,input,configured,actor) {
  if(!configured || configured.usuario!==username) throw fail('No encontramos esa cuenta.',404);
  if(!input || typeof input!=='object' || Array.isArray(input) ||
    typeof input.nombre!=='string' || typeof input.activo!=='boolean' ||
    !Object.hasOwn(input,'version') || (input.version!==null && typeof input.version!=='string')) {
    throw fail('Revisá el nombre, el estado y la versión de la cuenta.');
  }
  const name=input.nombre.replace(/\s+/g,' ').trim();
  if(name.length<2 || name.length>120) throw fail('El nombre debe tener entre 2 y 120 caracteres.');
  if(username==='admin' && !input.activo) throw fail('La cuenta de Administración debe permanecer habilitada.');
  const client=await db.getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query('select pg_advisory_xact_lock(hashtext($1))',['admin_usuario:'+username]);
    const {rows:[previous]}=await client.query(SELECT+' where username=$1 for update',[username]);
    if(input.version!==(previous?.version ?? null)) {
      throw fail('La cuenta cambió en otra sesión. Actualizá la lista antes de guardar.',409);
    }
    const current=effective(previous,configured);
    if(previous && current.nombre===name && current.activo===input.activo) {
      await client.query('COMMIT');
      return {cuenta:current,cambiada:false};
    }
    const {rows:[saved]}=previous
      ? await client.query('update admin_usuarios set nombre=$2,activo=$3 where username=$1 returning id,username,nombre,activo,updated_at::text as version',[username,name,input.activo])
      : await client.query('insert into admin_usuarios(username,nombre,rol,activo) values($1,$2,$3,$4) returning id,username,nombre,activo,updated_at::text as version',[username,name,username==='admin'?'admin':'agencia',input.activo]);
    const fields=['nombre','activo'].filter(field=>field==='nombre'?current.nombre!==name:current.activo!==input.activo);
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
      values('admin_usuario',$1,$2,$3,$4::jsonb)`,[saved.id,previous?'editar':'configurar',actor,
      JSON.stringify({usuario:username,campos:fields,activo:input.activo})]);
    await client.query('COMMIT');
    return {cuenta:effective(saved,configured),cambiada:true};
  } catch(error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports={list,read,save};
