const db = require('./db');
const {createHash}=require('node:crypto');
const fail = (message,statusCode=400) => Object.assign(new Error(message),{statusCode});
const PROFILES = ['admin','agencia','atencion','atencion_turismo','caja','vendedor','operaciones','total','tesoreria','administracion'];
// Gestionan cuentas: siempre tiene que quedar una habilitada.
const MANAGERS=['admin','total'];
const USERNAME=/^[a-z][a-z0-9_]{2,31}$/;
const RESERVED=new Set(['admin','agencia','agente1','agente2','agente3','agente4','agente5']);
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const PROVISIONED="coalesce((to_jsonb(u)->>'provisionada')::boolean,false)";
const credentialName=username=>USERNAME.test(username)&&!RESERVED.has(username)
  ? 'EAA_USUARIO_'+username.toUpperCase()+'_PASSWORD' : null;
const SELECT = `select u.id,u.username,u.nombre,u.activo,
  to_jsonb(u)->>'perfil_asignado' as perfil_asignado,${PROVISIONED} as provisionada,
  to_jsonb(u)->>'alta_id' as alta_id,to_jsonb(u)->>'alta_firma' as alta_firma,
  u.updated_at::text as version from admin_usuarios u`;
const RETURNING = `id,username,nombre,activo,to_jsonb(admin_usuarios)->>'perfil_asignado' as perfil_asignado,
  coalesce((to_jsonb(admin_usuarios)->>'provisionada')::boolean,false) as provisionada,updated_at::text as version`;

function effective(row, configured) {
  if(!configured && !row?.provisionada) return null;
  const username=configured?.usuario || row.username;
  const credential=row?.provisionada ? credentialName(username) : null;
  return {
    usuario:username,
    nombre:row?.nombre || configured?.nombre,
    perfil:username==='admin'?'admin':row?.perfil_asignado || configured?.perfil,
    perfil_servidor:configured?.perfil ?? null,
    perfil_asignado:row?.perfil_asignado ?? null,
    origen_perfil:row?.perfil_asignado ? 'panel' : 'servidor',
    configurada:credential?Boolean(process.env[credential]):Boolean(configured?.configurada),
    provisionada:Boolean(row?.provisionada),
    credencial_env:credential,
    activo:row?.activo ?? true,
    version:row?.version ?? null
  };
}

async function requireAdmin(client,actor) {
  const {rows:[row]}=await client.query(SELECT+' where u.username=$1 for update',[actor]);
  // Gestionan cuentas el usuario Administrador, las cuentas con perfil admin y el perfil de puesto Total.
  if(!row || !row.activo || (row.username!=='admin' && row.perfil_asignado!=='total' && (!row.provisionada || row.perfil_asignado!=='admin')))
    throw fail('Solo Total o el Administrador pueden gestionar cuentas.',403);
}

async function read(username, configured, client=db.getPool()) {
  const {rows:[row]}=await client.query(SELECT+' where u.username=$1',[username]);
  return effective(row,configured);
}

async function list(configured) {
  const {rows}=await db.getPool().query(SELECT+` where u.username=any($1::text[]) or ${PROVISIONED} order by u.username`,[configured.map(row=>row.usuario)]);
  const byUsername=new Map(rows.map(row=>[row.username,row]));
  const legacy=configured.map(account=>effective(byUsername.get(account.usuario),account));
  const known=new Set(configured.map(account=>account.usuario));
  return [...legacy,...rows.filter(row=>row.provisionada&&!known.has(row.username)).map(row=>effective(row))];
}

async function save(username,input,configured,actor) {
  if(configured && configured.usuario!==username) throw fail('No encontramos esa cuenta.',404);
  if(!input || typeof input!=='object' || Array.isArray(input) ||
    typeof input.nombre!=='string' || typeof input.activo!=='boolean' ||
    !Object.hasOwn(input,'version') || (input.version!==null && typeof input.version!=='string')) {
    throw fail('Revisá el nombre, el estado y la versión de la cuenta.');
  }
  const name=input.nombre.replace(/\s+/g,' ').trim();
  if(name.length<2 || name.length>120) throw fail('El nombre debe tener entre 2 y 120 caracteres.');
  const profileRequested=Object.hasOwn(input,'perfil');
  if(profileRequested && input.perfil!==null &&
    !(username==='admin'?input.perfil==='admin':PROFILES.filter(value=>!['admin','atencion_turismo'].includes(value)||!/^agente[1-5]$/.test(username)).includes(input.perfil))) {
    throw fail('Elegí un perfil disponible para esta cuenta.');
  }
  const client=await db.getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query("select pg_advisory_xact_lock(hashtext('admin_gestion_identidades'))");
    await requireAdmin(client,actor);
    await client.query('select pg_advisory_xact_lock(hashtext($1))',['admin_usuario:'+username]);
    const {rows:[previous]}=await client.query(SELECT+' where u.username=$1 for update',[username]);
    if(input.version!==(previous?.version ?? null)) {
      throw fail('La cuenta cambió en otra sesión. Actualizá la lista antes de guardar.',409);
    }
    const current=effective(previous,configured);
    if(!current) throw fail('No encontramos esa cuenta.',404);
    if(current.provisionada && profileRequested && input.perfil===null) throw fail('Elegí un perfil para la identidad.');
    const assignedProfile=profileRequested?input.perfil:current.perfil_asignado;
    const nextProfile=username==='admin'?'admin':assignedProfile || configured?.perfil;
    // Es la cuenta del dueño: nadie puede dejarla afuera. Si ya estaba deshabilitada, se puede volver a habilitar.
    if(username==='admin' && current.activo && !input.activo) throw fail('La cuenta admin no se puede deshabilitar.',409);
    if(MANAGERS.includes(current.perfil) && (!input.activo || !MANAGERS.includes(nextProfile))) {
      const {rows}=await client.query(SELECT+" where u.username<>$1 and u.activo and (u.username='admin' or u.perfil_asignado=any($2::text[])) for update",[username,MANAGERS]);
      if(!rows.some(row=>effective(row,RESERVED.has(row.username)?{usuario:row.username,configurada:Boolean(process.env['EAA_'+row.username.toUpperCase()+'_PASSWORD'])}:null)?.configurada))
        throw fail('Primero habilitá otra cuenta Total o Administrador con su clave configurada: siempre tiene que quedar una.',409);
    }
    if(previous && current.nombre===name && current.activo===input.activo && current.perfil_asignado===assignedProfile) {
      await client.query('COMMIT');
      return {cuenta:current,cambiada:false};
    }
    const {rows:[saved]}=previous
      ? await client.query(`update admin_usuarios set nombre=$2,activo=$3${profileRequested?",perfil_asignado=$4,rol=case when $1='admin' or $4='admin' then 'admin' else 'agencia' end":''}
          where username=$1 returning ${RETURNING}`,[username,name,input.activo,...(profileRequested?[assignedProfile]:[])])
      : await client.query(`insert into admin_usuarios(username,nombre,rol,activo${profileRequested?',perfil_asignado':''})
          values($1,$2,$3,$4${profileRequested?',$5':''}) returning ${RETURNING}`,
          [username,name,username==='admin'?'admin':'agencia',input.activo,...(profileRequested?[assignedProfile]:[])]);
    const fields=['nombre','activo'].filter(field=>field==='nombre'?current.nombre!==name:current.activo!==input.activo);
    if(current.perfil_asignado!==assignedProfile) fields.push('perfil');
    const profileDetails=current.perfil_asignado!==assignedProfile ? {
      perfil_anterior:current.perfil,perfil_nuevo:effective(saved,configured).perfil,
      origen_perfil:assignedProfile?'panel':'servidor'
    } : {};
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
      values('admin_usuario',$1,$2,$3,$4::jsonb)`,[saved.id,previous?'editar':'configurar',actor,
      JSON.stringify({usuario:username,campos:fields,activo:input.activo,...profileDetails})]);
    await client.query('COMMIT');
    return {cuenta:effective(saved,configured),cambiada:true};
  } catch(error) {
    await client.query('ROLLBACK');
    if(['42703','23514'].includes(error.code) && profileRequested) throw fail('Falta aplicar la migración de perfiles para guardar esta asignación.',503);
    throw error;
  } finally {
    client.release();
  }
}

async function create(input,actor) {
  const keys=['id','username','nombre','perfil','version'];
  if(!input || typeof input!=='object' || Array.isArray(input) ||
    Object.keys(input).some(key=>!keys.includes(key)) || !UUID.test(input.id||'') ||
    typeof input.username!=='string' || !credentialName(input.username) ||
    typeof input.nombre!=='string' || !PROFILES.includes(input.perfil) || input.version!==null) {
    throw fail('Revisá el usuario, el nombre y el perfil de la nueva cuenta.');
  }
  const name=input.nombre.replace(/\s+/g,' ').trim();
  if(name.length<2 || name.length>120) throw fail('El nombre debe tener entre 2 y 120 caracteres.');
  const requestId=input.id.toLowerCase();
  const fingerprint=createHash('sha256').update(JSON.stringify({username:input.username,nombre:name,perfil:input.perfil,actor})).digest('hex');
  const client=await db.getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query("select pg_advisory_xact_lock(hashtext('admin_gestion_identidades'))");
    await requireAdmin(client,actor);
    await client.query('select pg_advisory_xact_lock(hashtext($1))',['admin_alta:'+requestId]);
    await client.query('select pg_advisory_xact_lock(hashtext($1))',['admin_usuario:'+input.username]);
    const {rows}=await client.query(SELECT+` where u.username=$1 or to_jsonb(u)->>'alta_id'=$2 order by u.id for update`,[input.username,requestId]);
    if(rows.length) {
      const previous=rows[0];
      if(rows.length===1 && previous.provisionada && previous.username===input.username && previous.alta_id===requestId && previous.alta_firma===fingerprint) {
        await client.query('COMMIT');
        return {creada:false,cuenta:effective(previous)};
      }
      throw fail('El usuario o la solicitud ya corresponden a otra alta.',409);
    }
    const {rows:[saved]}=await client.query(`insert into admin_usuarios(username,nombre,rol,activo,perfil_asignado,provisionada,alta_id,alta_firma)
      values($1,$2,case when $3='admin' then 'admin' else 'agencia' end,true,$3,true,$4,$5) returning ${RETURNING}`,[input.username,name,input.perfil,requestId,fingerprint]);
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
      values('admin_usuario',$1,'provisionar',$2,$3::jsonb)`,[saved.id,actor,JSON.stringify({usuario:input.username,perfil:input.perfil,activo:true})]);
    await client.query('COMMIT');
    return {creada:true,cuenta:effective(saved)};
  } catch(error) {
    await client.query('ROLLBACK');
    if(error.code==='23514') throw fail('Falta aplicar la migración de perfiles para crear esta cuenta.',503);
    if(error.code==='42703') throw fail('Falta aplicar la migración de identidades para crear cuentas.',503);
    throw error;
  } finally {client.release();}
}

module.exports={list,read,save,create,credentialName,PROFILES};
