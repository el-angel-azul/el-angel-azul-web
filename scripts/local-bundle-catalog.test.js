require('./helpers/sin-secretos');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria'});
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID,createHash}=require('node:crypto');
const {gzipSync,gunzipSync}=require('node:zlib');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {createMemoryStorage,exportLocalBundle,restoreLocalBundle}=require('./helpers/local-bundle');
const db=require('../lib/db'),media=require('../lib/catalog-media');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9WQAAAAASUVORK5CYII=','base64');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const encode=manifest=>gzipSync(Buffer.from(JSON.stringify(manifest)));
const decode=bytes=>JSON.parse(gunzipSync(bytes));
const zero={imagenes_del_sitio:0,imagenes_externas:0,videos_externos:0};
async function trip(pool) {
 const {rows:[row]}=await pool.query(`insert into viajes(categoria,destino,titulo,estado)
   values('turismo','Destino ficticio','Paquete ficticio','borrador') returning id`);
 await pool.query("insert into viajes_turismo_detalle(viaje_id,fotos) values($1,'[]'::jsonb)",[row.id]);return row.id;
}
async function fixture() {
 const pool=await crearPoolLocal(),storage=createMemoryStorage();db.__test.setPool(pool);media.__test.setStorage(storage.forBucket('catalogo'));
 const first=await trip(pool),second=await trip(pool),uploaded=await media.upload({id:randomUUID(),nombre:'Imagen ficticia.png',mime:'image/png',contenidoBase64:png.toString('base64')},'admin');
 const image=uploaded.foto;await pool.query('insert into catalogo_paquete_medios(viaje_id,medio_id) values($1,$2)',[first,image.id]);
 await pool.query('update viajes_turismo_detalle set fotos=$2 where viaje_id=$1',[first,JSON.stringify([{url:image.url,principal:true,alt:'Texto privado ficticio'}])]);
 return {pool,storage,first,second,image};
}
async function state(pool) {return (await pool.query(`select jsonb_build_object(
 'detalles',(select coalesce(jsonb_agg(to_jsonb(d) order by viaje_id),'[]') from viajes_turismo_detalle d),
 'medios',(select coalesce(jsonb_agg(to_jsonb(m) order by id),'[]') from catalogo_multimedia m),
 'relaciones',(select coalesce(jsonb_agg(to_jsonb(r) order by viaje_id,medio_id),'[]') from catalogo_paquete_medios r)) as datos`)).rows[0].datos;}
async function replaceBase(manifest,pool) {
 const base=Buffer.from(await(await pool.copiaLocal()).arrayBuffer());
 return {...manifest,base:{tamano:base.length,sha256:hash(base),base64:base.toString('base64')}};
}
const rejectSafe=error=>{assert.equal(error.code,'EAA_LOCAL_BUNDLE');assert.doesNotMatch(JSON.stringify(error),/Texto privado|example|cataratas|privados\/|fotos\//);return true;};

test('galería administrada legítima conserva bytes, hashes y relaciones en formatos v1/v2',async()=>{
 const {pool,storage,image,first}=await fixture();try{
  await pool.query('update viajes_turismo_detalle set fotos=$2 where viaje_id=$1',[first,JSON.stringify([{url:image.url.toUpperCase(),principal:true}])]);
  const before=await state(pool),objects=storage.entries(),exported=await exportLocalBundle(pool,storage),source=Buffer.from(exported.bytes);
  const wire=decode(source);assert.deepEqual(Object.keys(wire).sort(),['base','formato','objetos','version']);
  assert.deepEqual(exported.resumen.dependencias_no_empaquetadas,zero);assert.equal(wire.objetos.length,1);
  assert.equal(wire.objetos[0].sha256,hash(png));assert.equal(wire.objetos[0].base64,png.toString('base64'));
  for(const version of [1,2]) {
   const bytes=encode({...wire,version}),saved=Buffer.from(bytes),restored=await restoreLocalBundle(bytes);
   try{
    assert.equal(restored.resumen.version,version);assert.deepEqual(restored.resumen.dependencias_no_empaquetadas,zero);
    assert.deepEqual(await state(restored.pool),before);assert.equal(restored.pool.migrate,undefined);
    const {rows:[row]}=await restored.pool.query('select storage_path from catalogo_multimedia where id=$1',[image.id]);
    assert.deepEqual(await restored.storage.forBucket('catalogo').get(row.storage_path),png);assert.deepEqual(bytes,saved);
   }finally{await restored.pool.close();}
  }
  assert.deepEqual(exported.bytes,source);assert.deepEqual(storage.entries(),objects);assert.deepEqual(await state(pool),before);
 }finally{await pool.close();}
});

test('imagen JSON sin fila o sin vínculo del mismo paquete rechaza export y restore sin omitir ni mutar',async()=>{
 const {pool,storage,first,second,image}=await fixture();try{
  const valid=decode((await exportLocalBundle(pool,storage)).bytes),objects=storage.entries();
  const invalid=[
   async()=>pool.query('update viajes_turismo_detalle set fotos=$2 where viaje_id=$1',[first,JSON.stringify([{url:'/api/public/catalogo/media/'+randomUUID()}])]),
   async()=>{
    await pool.query('update viajes_turismo_detalle set fotos=$2 where viaje_id=$1',[first,JSON.stringify([{url:image.url}])]);
    await pool.query('delete from catalogo_paquete_medios where viaje_id=$1',[first]);
   },
   async()=>pool.query('insert into catalogo_paquete_medios(viaje_id,medio_id) values($1,$2)',[second,image.id])
  ];
  for(const edit of invalid) {
   await edit();const before=await state(pool),wire=await replaceBase(valid,pool),bytes=encode(wire),original=Buffer.from(bytes);
   await assert.rejects(exportLocalBundle(pool,storage),rejectSafe);
   await assert.rejects(restoreLocalBundle(bytes),rejectSafe);
   assert.deepEqual(bytes,original);assert.deepEqual(await state(pool),before);assert.deepEqual(storage.entries(),objects);
  }
  await pool.query('insert into catalogo_paquete_medios(viaje_id,medio_id) values($1,$2)',[first,image.id]);
  const restored=await restoreLocalBundle((await exportLocalBundle(pool,storage)).bytes);await restored.pool.close();
 }finally{await pool.close();}
});

test('assets, HTTPS y videos se contabilizan como dependencias distintas sin descargar, empaquetar ni cambiar URL',async()=>{
 const {pool,storage,first,second}=await fixture(),fetchOriginal=globalThis.fetch;let network=0;
 try{
  const local='assets/img/turismo/hero/cataratas-iguazu.webp',remote='https://fotos.example.invalid/privada.png?token=privado';
  const photos=[{url:local,alt:'Dato privado'},{url:'ASSETS/img/foto-ficticia-inexistente.webp'},{url:remote},{url:remote}];
  await pool.query('update viajes_turismo_detalle set fotos=$2,video_url=$3 where viaje_id=$1',[first,JSON.stringify(photos),'https://youtu.be/abcdefghijk']);
  await pool.query('update viajes_turismo_detalle set fotos=$2,video_url=$3 where viaje_id=$1',[second,JSON.stringify([{url:local}]),'https://www.youtube-nocookie.com/embed/abcdefghijk']);
  const before=await state(pool),objects=storage.entries();globalThis.fetch=async()=>{network++;throw Error('Red prohibida');};
  const exported=await exportLocalBundle(pool,storage),wire=decode(exported.bytes);
  const expected={imagenes_del_sitio:2,imagenes_externas:1,videos_externos:1};
  assert.deepEqual(exported.resumen.dependencias_no_empaquetadas,expected);
  assert.equal(wire.objetos.length,1,'conserva también la foto administrada aunque no aparezca en la galería actual');
  assert.doesNotMatch(JSON.stringify(exported.resumen),/Dato privado|example|privado|cataratas|https?:\/\/|assets\//);
  const restored=await restoreLocalBundle(exported.bytes);try{
   assert.deepEqual(restored.resumen.dependencias_no_empaquetadas,expected);assert.deepEqual(await state(restored.pool),before);
  }finally{await restored.pool.close();}
  assert.deepEqual(await state(pool),before);assert.deepEqual(storage.entries(),objects);assert.equal(network,0);
 }finally{globalThis.fetch=fetchOriginal;await pool.close();}
});

test('esquema anterior con enlaces conserva datos y formato v1 sin migrar ni inventar medios',async()=>{
 const pool=await crearPoolLocal({hasta:15}),storage=createMemoryStorage();try{
  const first=await trip(pool),photos=[{url:'assets/img/galeria-heredada.webp'},{url:'https://archivo.example.invalid/imagen.jpg'}];
  await pool.query('update viajes_turismo_detalle set fotos=$2 where viaje_id=$1',[first,JSON.stringify(photos)]);
  const exported=await exportLocalBundle(pool,storage),wire={...decode(exported.bytes),version:1},bytes=encode(wire),original=Buffer.from(bytes);
  const restored=await restoreLocalBundle(bytes);try{
   assert.equal(restored.pool.migrate,undefined);assert.equal(restored.resumen.version,1);assert.equal(restored.resumen.objetos,0);
   assert.deepEqual(restored.resumen.dependencias_no_empaquetadas,{imagenes_del_sitio:1,imagenes_externas:1,videos_externos:0});
   assert.deepEqual((await restored.pool.query('select fotos from viajes_turismo_detalle where viaje_id=$1',[first])).rows[0].fotos,photos);
   assert.equal((await restored.pool.query("select to_regclass('public.catalogo_multimedia') as tabla")).rows[0].tabla,null);
   assert.deepEqual(bytes,original);
  }finally{await restored.pool.close();}
  await pool.query('update viajes_turismo_detalle set fotos=$2 where viaje_id=$1',[first,JSON.stringify([{url:'/api/public/catalogo/media/'+randomUUID()}])]);
  const invalid=await replaceBase(wire,pool);await assert.rejects(exportLocalBundle(pool,storage),rejectSafe);await assert.rejects(restoreLocalBundle(encode(invalid)),rejectSafe);
 }finally{await pool.close();}
});
