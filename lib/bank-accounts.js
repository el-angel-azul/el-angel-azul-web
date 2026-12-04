const db=require('./db');
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const fields=['nombre','moneda','banco','referencia','activa'];
const columns='id,nombre,moneda,banco,referencia,activa,updated_at::text as version';
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});

function validate(input) {
  if(!input||typeof input!=='object'||Array.isArray(input)||!UUID.test(input.id||'')) {
    throw fail('Recargá el formulario para identificar la cuenta.');
  }
  const result={id:input.id.toLowerCase()};
  for(const [field,max,required] of [['nombre',120,true],['banco',120,false],['referencia',150,false]]) {
    if(input[field]!==undefined&&typeof input[field]!=='string') throw fail('Revisá los datos de la cuenta bancaria.');
    const text=typeof input[field]==='string'?input[field]:'';
    const value=(field==='nombre'?text.replace(/\s+/g,' '):text).trim();
    if(value.length>max||(required&&value.length<2)) throw fail('Completá el nombre y revisá la longitud de los datos.');
    result[field]=value;
  }
  result.moneda=typeof input.moneda==='string'?input.moneda.trim().toUpperCase():'';
  if(!/^[A-Z]{3}$/.test(result.moneda)) throw fail('Ingresá un código de moneda de tres letras.');
  if(typeof input.activa!=='boolean') throw fail('Elegí si la cuenta está activa o inactiva.');
  result.activa=input.activa;
  if(input.version!==undefined&&input.version!==null&&
    (typeof input.version!=='string'||!input.version||input.version.length>80)) {
    throw fail('Volvé a consultar la versión de la cuenta.');
  }
  result.version=input.version??null;
  return result;
}

async function list(params) {
  const query=(params.get('q')||'').trim(),state=params.get('estado')||'';
  const currency=(params.get('moneda')||'').trim().toUpperCase();
  const offset=params.get('offset')||'0';
  if(query.length>100||!['','activa','inactiva'].includes(state)||
    (currency&&!/^[A-Z]{3}$/.test(currency))||!/^\d{1,6}$/.test(offset)) {
    throw fail('Revisá los filtros de cuentas bancarias.');
  }
  const {rows}=await db.getPool().query(`select ${columns} from cuentas_bancarias
    where ($1='' or strpos(lower(translate(concat_ws(' ',nombre,banco,referencia),'ÁÉÍÓÚÜáéíóúü','AEIOUUaeiouu')),
      lower(translate($1,'ÁÉÍÓÚÜáéíóúü','AEIOUUaeiouu')))>0)
    and ($2='' or activa=($2='activa')) and ($3='' or moneda=$3)
    order by lower(nombre),moneda,id limit 41 offset $4`,[query,state,currency,Number(offset)]);
  return {cuentas:rows.slice(0,40),siguiente:rows.length>40?Number(offset)+40:null};
}

async function save(input,actor) {
  const data=validate(input);
  const client=await db.getPool().connect();
  try {
    await client.query('BEGIN');
    const {rows:[current]}=await client.query(`select ${columns} from cuentas_bancarias where id=$1 for update`,[data.id]);
    if(current?data.version!==current.version:!!data.version) {
      throw fail('La cuenta cambió en otra sesión. Volvé a consultarla antes de guardar.',409);
    }
    const changed=fields.filter(field=>!current||current[field]!==data[field]);
    if(current&&!changed.length) {
      await client.query('COMMIT');
      return {cuenta:current,creada:false};
    }
    const values=[data.id,data.nombre,data.moneda,data.banco,data.referencia,data.activa];
    const sql=current
      ?`update cuentas_bancarias set nombre=$2,moneda=$3,banco=$4,referencia=$5,activa=$6 where id=$1 returning ${columns}`
      :`insert into cuentas_bancarias(id,nombre,moneda,banco,referencia,activa) values($1,$2,$3,$4,$5,$6) returning ${columns}`;
    const {rows:[saved]}=await client.query(sql,values);
    const action=!current?'crear':current.activa&&!data.activa?'inactivar':!current.activa&&data.activa?'reactivar':'editar';
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
      values('cuenta_bancaria',$1,$2,$3,$4::jsonb)`,[data.id,action,actor,JSON.stringify({campos:changed})]);
    await client.query('COMMIT');
    return {cuenta:saved,creada:!current};
  } catch(error) {
    await client.query('ROLLBACK');
    if(error.code==='23505') throw fail('Ya existe una cuenta con ese nombre y moneda. Buscala para editarla o reactivarla.',409);
    throw error;
  } finally {client.release();}
}

module.exports={list,save};
