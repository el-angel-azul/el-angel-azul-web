// Copia privada local: PGlite y objetos en memoria. Sin filesystem ni red.
const {createHash}=require('node:crypto');
const {promisify}=require('node:util');
const {gzip,gunzip}=require('node:zlib');
const compress=promisify(gzip),expand=promisify(gunzip);
const limits=Object.freeze({comprimido:32*1024*1024,expandido:64*1024*1024,
  base:16*1024*1024,baseExpandida:128*1024*1024,objetos:32,objeto:5*1024*1024,totalObjetos:16*1024*1024});
const stores=new WeakSet();
const fail=(message='La copia local y sus archivos requieren revisión.',statusCode=400)=>
  Object.assign(new Error(message),{code:'EAA_LOCAL_BUNDLE',statusCode});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const key=item=>item.bucket+'\0'+item.path;
const UUID='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
const docPath=new RegExp('^privados/'+UUID+'/'+UUID+'\\.(pdf|png|jpg)$');
const signaturePath=new RegExp('^firmas/'+UUID+'\\.png$');
const photoPath=new RegExp('^fotos/'+UUID+'/'+UUID+'\\.(png|jpg)$');
const mimes={pdf:'application/pdf',png:'image/png',jpg:'image/jpeg'};
function keys(value,expected) {
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===expected.length&&
    expected.every(field=>Object.hasOwn(value,field));
}
function location(item) {
  return typeof item.path==='string'&&
    ((item.bucket==='documentos'&&docPath.test(item.path))||(item.bucket==='catalogo'&&photoPath.test(item.path))||(item.bucket==='fichas'&&signaturePath.test(item.path)))&&
    mimes[item.path.split('.').at(-1)]===item.mime;
}
function boundedBytes(input,max) {
  if(!(input instanceof Uint8Array)||!input.byteLength)throw fail();
  if(input.byteLength>max)throw fail('La copia local supera los límites permitidos.',413);
  return Buffer.from(input);
}
function createMemoryStorage() {
  const objects=new Map();
  const storage={
    forBucket(bucket) {
      if(!['documentos','catalogo','fichas'].includes(bucket))throw fail();
      return {configured:()=>true,
        async put(path,input,mime) {
          const item={bucket,path,mime};if(!location(item))throw fail();
          const bytes=boundedBytes(input,limits.objeto);objects.set(key(item),{...item,bytes});
        },
        async get(path) {
          const item=objects.get(key({bucket,path}));if(!item)throw fail('El archivo no está disponible en la copia local.',404);
          return Buffer.from(item.bytes);
        },
        async remove(path) {objects.delete(key({bucket,path}));}
      };
    },
    entries:()=>[...objects.values()].map(item=>({...item,bytes:Buffer.from(item.bytes)}))
  };
  stores.add(storage);return storage;
}
function encodedEntry(bytes) {return {tamano:bytes.length,sha256:hash(bytes),base64:bytes.toString('base64')};}
function decodeEntry(item,max) {
  if(!Number.isSafeInteger(item.tamano)||item.tamano<1||item.tamano>max||
    typeof item.sha256!=='string'||!/^[a-f0-9]{64}$/.test(item.sha256)||
    typeof item.base64!=='string'||item.base64.length!==4*Math.ceil(item.tamano/3)||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(item.base64))throw fail();
  const bytes=Buffer.from(item.base64,'base64');
  if(bytes.length!==item.tamano||bytes.toString('base64')!==item.base64||hash(bytes)!==item.sha256)throw fail();
  return bytes;
}
async function validateObject(item,bytes) {
  if(!location(item))throw fail();
  try {
    await require('../../lib/document-validation').validate({nombre:'archivo.'+item.path.split('.').at(-1),
      mime:item.mime,contenidoBase64:bytes.toString('base64')});
  } catch {throw fail('Un archivo de la copia local no es válido.');}
}
async function validateBase(bytes) {
  try {await expand(bytes,{maxOutputLength:limits.baseExpandida});}
  catch {throw fail('La base comprimida de la copia local no es válida o supera el límite permitido.');}
}
async function signatureReferences(client,allowExternal) {
  const {rows}=await client.query(`select to_jsonb(f)->>'firma_storage_path' as firma,to_jsonb(f)->>'firma_bucket' as bucket from fichas_adhesion f
    where coalesce(to_jsonb(f)->>'firma_storage_path','')<>''`);
  const {esRutaStorage,bytesFirma}=require('../../lib/storage');
  // Validar cada referencia antes de deduplicar: dos fichas con el mismo
  // path y buckets distintos no representan el mismo objeto privado.
  for(const row of rows)if(esRutaStorage(row.firma)&&row.bucket!=='fichas')throw fail('La firma externa requiere su bucket privado original compatible.');
  const signatures=new Set(rows.map(row=>row.firma));
  if(signatures.size>limits.objetos)throw fail('La copia supera la cantidad permitida de firmas diferentes.',413);
  const external=[];
  for(const value of signatures) {
    if(esRutaStorage(value)) {
      if(!allowExternal||typeof value!=='string'||!signaturePath.test(value))throw fail('La firma externa requiere un objeto PNG local con metadatos verificables.');
      external.push({bucket:'fichas',path:value,mime:'image/png'});continue;
    }
    const encoded=/^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)?.[1];
    if(!encoded||encoded.length>4*Math.ceil(limits.objeto/3)||encoded.length%4)throw fail('Una firma de la copia local no es válida.');
    const bytes=await bytesFirma(value);
    if(!bytes?.length||bytes.length>limits.objeto||bytes.toString('base64')!==encoded)throw fail('Una firma de la copia local no es válida.');
    try {await require('../../lib/document-validation').validate({nombre:'firma.png',mime:'image/png',contenidoBase64:encoded});}
    catch {throw fail('Una firma de la copia local no es válida.');}
  }
  return external;
}
async function references(client,{allowExternal=true}={}) {
  const {rows:relations}=await client.query("select to_regclass('public.documentos') is not null as documentos,to_regclass('public.catalogo_multimedia') is not null as catalogo,to_regclass('public.fichas_adhesion') is not null as firmas");
  const result=relations[0].firmas?await signatureReferences(client,allowExternal):[];
  if(relations[0].documentos) {
    const {rows:[legacy]}=await client.query(`select exists(select 1 from documentos where
      to_jsonb(documentos)->>'nombre_original' is null) as incompletos`);
    if(legacy.incompletos)throw fail('La copia contiene referencias documentales antiguas sin metadatos completos.');
    result.push(...(await client.query(`select storage_bucket as bucket,storage_path as path,mime_type as mime,
      tamano_bytes as tamano,sha256 from documentos where nombre_original is not null`)).rows);
  }
  if(relations[0].catalogo)result.push(...(await client.query(`select 'catalogo'::text as bucket,storage_path as path,mime_type as mime,
    tamano_bytes as tamano,sha256 from catalogo_multimedia`)).rows);
  return result.sort((a,b)=>key(a).localeCompare(key(b)));
}
// El bundle no respalda el checkout ni descarga recursos de terceros. El
// inventario solo cuenta dependencias distintas, conservando las URL en DB.
async function catalogDependencies(client) {
  const {rows:[relations]}=await client.query(`select
    to_regclass('public.viajes_turismo_detalle') is not null as detalles,
    to_regclass('public.catalogo_multimedia') is not null as medios,
    to_regclass('public.catalogo_paquete_medios') is not null as relaciones`);
  const result={imagenes_del_sitio:0,imagenes_externas:0,videos_externos:0};
  if(!relations.detalles)return result;
  const {rows}=await client.query(`select viaje_id,fotos,coalesce(to_jsonb(d)->>'video_url','') as video
    from viajes_turismo_detalle d order by viaje_id`);
  const links=relations.medios&&relations.relaciones?(await client.query(`select pm.viaje_id,pm.medio_id
    from catalogo_paquete_medios pm join catalogo_multimedia m on m.id=pm.medio_id`)).rows:[];
  const linked=new Set(links.map(row=>row.viaje_id+'\0'+row.medio_id));
  const assets=new Set(),external=new Set(),videos=new Set();
  const catalog=require('../../lib/catalog');
  for(const row of rows) {
    let data;
    try {data=catalog.validate({fotos:row.fotos??[],video_url:row.video});}
    catch {throw fail('Las referencias del catálogo requieren revisión antes de respaldar la copia.');}
    for(const photo of JSON.parse(data.fotos)) {
      const prefix='/api/public/catalogo/media/';
      if(photo.url.startsWith(prefix)) {
        if(!linked.has(row.viaje_id+'\0'+photo.url.slice(prefix.length))) {
          throw fail('Una imagen del catálogo no coincide con su archivo y paquete registrados.');
        }
      } else if(photo.url.startsWith('assets/')) assets.add(photo.url);
      else external.add(photo.url);
    }
    if(data.video_url)videos.add(data.video_url);
  }
  return {imagenes_del_sitio:assets.size,imagenes_externas:external.size,videos_externos:videos.size};
}
function validateReferences(refs,items) {
  if(refs.length!==items.length)throw fail('Los archivos de la copia no coinciden con sus registros.');
  const expected=new Map(items.map(item=>[key(item),item]));
  for(const ref of refs) {
    const item=expected.get(key(ref));
    if(!item||ref.mime!==item.mime||(ref.bucket!=='fichas'&&(ref.tamano!==item.tamano||ref.sha256!==item.sha256)))throw fail('Los archivos de la copia no coinciden con sus registros.');
    expected.delete(key(ref));
  }
  if(expected.size)throw fail('Los archivos de la copia no coinciden con sus registros.');
}
function summary(base,items,version,dependencies) {return {version,objetos:items.length,bytes_base:base.length,
  bytes_objetos:items.reduce((total,item)=>total+item.tamano,0),dependencias_no_empaquetadas:dependencies};}
async function exportLocalBundle(pool,storage) {
  if(typeof pool?.copiaLocal!=='function'||typeof pool.connect!=='function'||!stores.has(storage)) {
    throw fail('La exportación requiere una copia PGlite y almacenamiento en memoria locales.');
  }
  const client=await pool.connect();
  let base,items,dependencies;
  try {
    const refs=await references(client);
    dependencies=await catalogDependencies(client);
    if(refs.length>limits.objetos)throw fail('La copia supera la cantidad permitida de archivos.',413);
    items=[];let total=0;
    for(const ref of refs) {
      if(!location(ref))throw fail();
      const bytes=boundedBytes(await storage.forBucket(ref.bucket).get(ref.path),limits.objeto);
      total+=bytes.length;if(total>limits.totalObjetos)throw fail('Los archivos de la copia superan el tamaño total permitido.',413);
      await validateObject(ref,bytes);items.push({bucket:ref.bucket,path:ref.path,mime:ref.mime,...encodedEntry(bytes)});
    }
    validateReferences(refs,items);
    base=boundedBytes(new Uint8Array(await(await pool.copiaLocal()).arrayBuffer()),limits.base);
    await validateBase(base);
  } catch(error) {
    if(error.code==='EAA_LOCAL_BUNDLE')throw error;
    throw fail();
  } finally {client.release();}
  const json=Buffer.from(JSON.stringify({formato:'eaa-local-bundle',version:2,base:encodedEntry(base),objetos:items}));
  if(json.length>limits.expandido)throw fail('La copia local supera los límites permitidos.',413);
  const bytes=await compress(json);
  if(bytes.length>limits.comprimido)throw fail('La copia local supera los límites permitidos.',413);
  return {bytes,resumen:summary(base,items,2,dependencies)};
}
async function restoreLocalBundle(input) {
  const bytes=boundedBytes(input,limits.comprimido);
  let manifest;
  try {manifest=JSON.parse((await expand(bytes,{maxOutputLength:limits.expandido})).toString('utf8'));}
  catch {throw fail('El paquete local no se pudo leer o supera el límite permitido.');}
  if(!keys(manifest,['formato','version','base','objetos'])||manifest.formato!=='eaa-local-bundle'||![1,2].includes(manifest.version)||
    !keys(manifest.base,['tamano','sha256','base64'])||!Array.isArray(manifest.objetos)||manifest.objetos.length>limits.objetos)throw fail();
  const base=decodeEntry(manifest.base,limits.base);await validateBase(base);
  const items=[],seen=new Set();let total=0;
  for(const item of manifest.objetos) {
    if(!keys(item,['bucket','path','mime','tamano','sha256','base64'])||!location(item)||(manifest.version===1&&item.bucket==='fichas')||seen.has(key(item)))throw fail();
    seen.add(key(item));const data=decodeEntry(item,limits.objeto);total+=data.length;
    if(total>limits.totalObjetos)throw fail('Los archivos de la copia superan el tamaño total permitido.',413);
    await validateObject(item,data);items.push({...item,bytes:data});
  }
  let pool;
  try {
    // Restauración aislada. crearPoolLocal({copia}) nunca aplica migraciones.
    pool=await require('./pglite-pool').crearPoolLocal({copia:new Blob([base])});
    validateReferences(await references(pool,{allowExternal:manifest.version===2}),items);
    const dependencies=await catalogDependencies(pool);
    const storage=createMemoryStorage();
    for(const item of items)await storage.forBucket(item.bucket).put(item.path,item.bytes,item.mime);
    return {pool,storage,resumen:summary(base,items,manifest.version,dependencies)};
  } catch(error) {
    if(pool)await pool.close().catch(()=>{});
    if(error.code==='EAA_LOCAL_BUNDLE')throw error;
    throw fail('La base de la copia local no se pudo restaurar.');
  }
}
module.exports={createMemoryStorage,isMemoryStorage:storage=>stores.has(storage),exportLocalBundle,restoreLocalBundle,limits};
