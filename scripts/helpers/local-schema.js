// Guarda de arranque local: compara estructura, nunca migra la copia recibida.
const {createHash}=require('node:crypto');
const fail=()=>Object.assign(new Error('La copia local no es compatible con el esquema actual. Usá una copia actualizada para abrir el panel.'),
  {code:'EAA_LOCAL_SCHEMA',statusCode:409});
const userSchema="n.nspname !~ '^pg_' and n.nspname <> 'information_schema'";
const queries=[
  ['esquemas',`select n.nspname as esquema from pg_catalog.pg_namespace n where ${userSchema} order by n.nspname`],
  ['relaciones',`select n.nspname as esquema,c.relname as nombre,c.relkind::text as clase,c.relpersistence::text as persistencia,
    c.relrowsecurity as rls,c.relforcerowsecurity as forzar_rls,c.relispartition as particion,
    case when c.relispartition then pg_catalog.pg_get_expr(c.relpartbound,c.oid,true) end as limite,
    case when c.relkind in ('v','m') then pg_catalog.pg_get_viewdef(c.oid,true) end as vista,
    c.reloptions as opciones from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where ${userSchema} and c.relkind in ('r','p','v','m','S','f') order by n.nspname,c.relname`],
  ['columnas',`select n.nspname as esquema,c.relname as relacion,a.attnum as posicion,a.attname as nombre,
    pg_catalog.format_type(a.atttypid,a.atttypmod) as tipo,a.attnotnull as obligatorio,a.attisdropped as eliminada,
    a.attidentity::text as identidad,a.attgenerated::text as generada,
    pg_catalog.pg_get_expr(d.adbin,d.adrelid,true) as defecto,cn.nspname as collation_esquema,co.collname as collation
    from pg_catalog.pg_attribute a join pg_catalog.pg_class c on c.oid=a.attrelid
    join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    left join pg_catalog.pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
    left join pg_catalog.pg_collation co on co.oid=a.attcollation left join pg_catalog.pg_namespace cn on cn.oid=co.collnamespace
    where ${userSchema} and c.relkind in ('r','p','v','m','f') and a.attnum>0
    order by n.nspname,c.relname,a.attnum`],
  ['restricciones',`select n.nspname as esquema,c.conname as nombre,r.relname as relacion,t.typname as dominio,
    c.contype::text as clase,c.condeferrable as diferible,c.condeferred as diferida,c.convalidated as validada,c.connoinherit as no_heredar,
    pg_catalog.pg_get_constraintdef(c.oid,true) as definicion from pg_catalog.pg_constraint c
    join pg_catalog.pg_namespace n on n.oid=c.connamespace left join pg_catalog.pg_class r on r.oid=c.conrelid
    left join pg_catalog.pg_type t on t.oid=c.contypid where ${userSchema}
    order by n.nspname,r.relname,t.typname,c.conname`],
  ['funciones',`select n.nspname as esquema,p.proname as nombre,p.prokind::text as clase,
    pg_catalog.pg_get_function_identity_arguments(p.oid) as argumentos,
    pg_catalog.pg_get_function_result(p.oid) as resultado,
    case when p.prokind<>'a' then pg_catalog.pg_get_functiondef(p.oid) end as definicion
    from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where ${userSchema}
    order by n.nspname,p.proname,argumentos`],
  ['triggers',`select n.nspname as esquema,c.relname as relacion,t.tgname as nombre,t.tgenabled::text as habilitado,
    pg_catalog.pg_get_triggerdef(t.oid,true) as definicion from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid=t.tgrelid join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where ${userSchema} and not t.tgisinternal order by n.nspname,c.relname,t.tgname`],
  ['indices',`select n.nspname as esquema,c.relname as nombre,r.relname as relacion,i.indisvalid as valido,
    i.indisready as listo,i.indisunique as unico,i.indnullsnotdistinct as nulos_iguales,
    pg_catalog.pg_get_indexdef(c.oid,0,true) as definicion from pg_catalog.pg_index i
    join pg_catalog.pg_class c on c.oid=i.indexrelid join pg_catalog.pg_class r on r.oid=i.indrelid
    join pg_catalog.pg_namespace n on n.oid=c.relnamespace where ${userSchema} order by n.nspname,c.relname`],
  ['tipos',`select n.nspname as esquema,t.typname as nombre,t.typtype::text as clase,
    case when t.typtype='d' then pg_catalog.format_type(t.typbasetype,t.typtypmod) end as tipo_base,
    t.typnotnull as obligatorio,t.typdefault as defecto,
    coalesce((select jsonb_agg(e.enumlabel order by e.enumsortorder) from pg_catalog.pg_enum e where e.enumtypid=t.oid),'[]'::jsonb) as etiquetas
    from pg_catalog.pg_type t join pg_catalog.pg_namespace n on n.oid=t.typnamespace
    where ${userSchema} and t.typtype in ('d','e') order by n.nspname,t.typname`],
  ['secuencias',`select n.nspname as esquema,c.relname as nombre,pg_catalog.format_type(s.seqtypid,null) as tipo,
    s.seqstart::text as inicio,s.seqincrement::text as incremento,s.seqmax::text as maximo,s.seqmin::text as minimo,
    s.seqcache::text as cache,s.seqcycle as ciclica,
    coalesce((select jsonb_agg(jsonb_build_object('esquema',rn.nspname,'tabla',r.relname,'columna',a.attname,'clase',d.deptype::text)
      order by rn.nspname,r.relname,a.attname) from pg_catalog.pg_depend d
      join pg_catalog.pg_class r on r.oid=d.refobjid join pg_catalog.pg_namespace rn on rn.oid=r.relnamespace
      join pg_catalog.pg_attribute a on a.attrelid=r.oid and a.attnum=d.refobjsubid
      where d.objid=c.oid and d.classid='pg_catalog.pg_class'::regclass and d.refclassid='pg_catalog.pg_class'::regclass
        and d.deptype in ('a','i')),'[]'::jsonb) as columnas
    from pg_catalog.pg_sequence s join pg_catalog.pg_class c on c.oid=s.seqrelid
    join pg_catalog.pg_namespace n on n.oid=c.relnamespace where ${userSchema} order by n.nspname,c.relname`],
  ['politicas',`select n.nspname as esquema,c.relname as relacion,p.polname as nombre,p.polcmd::text as comando,p.polpermissive as permisiva,
    pg_catalog.pg_get_expr(p.polqual,p.polrelid,true) as condicion,
    pg_catalog.pg_get_expr(p.polwithcheck,p.polrelid,true) as comprobacion,
    (select jsonb_agg(nombre order by nombre) from (select
      case when role=0 then 'public' else pg_catalog.pg_get_userbyid(role) end as nombre
      from unnest(p.polroles) role) nombres) as roles
    from pg_catalog.pg_policy p join pg_catalog.pg_class c on c.oid=p.polrelid
    join pg_catalog.pg_namespace n on n.oid=c.relnamespace where ${userSchema} order by n.nspname,c.relname,p.polname`]
];
async function fingerprint(pool) {
  const client=await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query('SET LOCAL search_path=pg_catalog');
    const result=[];
    for(const [kind,sql] of queries)result.push([kind,(await client.query(sql)).rows]);
    await client.query('COMMIT');
    return createHash('sha256').update(JSON.stringify(result)).digest('hex');
  } catch(error) {await client.query('ROLLBACK').catch(()=>{});throw error;}
  finally {client.release();}
}
async function assertLocalSchema(pool) {
  let fresh;
  try {
    if(typeof pool?.copiaLocal!=='function'||typeof pool.connect!=='function')throw fail();
    fresh=await require('./pglite-pool').crearPoolLocal();
    const results=await Promise.allSettled([fingerprint(pool),fingerprint(fresh)]);
    if(results.some(result=>result.status==='rejected')||results[0].value!==results[1].value)throw fail();
    return {compatible:true};
  } catch {throw fail();}
  finally {if(fresh)await fresh.close().catch(()=>{});}
}
module.exports={assertLocalSchema};
