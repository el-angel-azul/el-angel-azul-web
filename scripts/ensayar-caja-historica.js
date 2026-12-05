// Paquete JSON original → OTRA copia local explícita. Sin endpoints ni conexiones remotas.
require('./helpers/sin-secretos');
process.env.NODE_ENV='test';
const fs=require('node:fs'),path=require('node:path');
const {promisify}=require('node:util'),{gunzip}=require('node:zlib');
const expand=promisify(gunzip);
const {outputPaths,publishFiles,persistFailure}=require('./aplicar-historicos-local');
const {validateHistoricalCashPackageSource,applyHistoricalCashPackage}=require('./helpers/historical-cash-package');
const bundle=require('./helpers/local-bundle');
const {assertLocalSchema}=require('./helpers/local-schema');
const limits=Object.freeze({fuente:8*1024*1024,copia:bundle.limits.comprimido,expandida:bundle.limits.baseExpandida});
const fail=message=>Object.assign(new Error(message),{code:'EAA_HISTORICAL_CASH_PACKAGE_CLI'});
const usage='Uso: node scripts/ensayar-caja-historica.js fuente.json --copia origen.tar.gz|origen.eaa-local.gz --lote ID --salida nueva-copia.tar.gz|nueva-copia.eaa-local.gz [--informe nuevo.json]';
function argumentsFor(argv) {
 const [source,...args]=argv,flags=new Map(),allowed=new Set(['--copia','--lote','--salida','--informe']);
 for(let i=0;i<args.length;i+=2){const flag=args[i],value=args[i+1];if(!allowed.has(flag)||flags.has(flag)||!value||value.startsWith('--'))throw fail(usage);flags.set(flag,value);}
 if(!source||source.startsWith('--')||[source,...flags.values()].some(value=>typeof value==='string'&&(value.includes('://')||value.startsWith('file:')))||path.extname(source).toLowerCase()!=='.json'||!flags.get('--copia')||!flags.get('--salida')||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(flags.get('--lote')||''))throw fail(usage);
 return {source,backup:flags.get('--copia'),lote:flags.get('--lote'),output:flags.get('--salida'),report:flags.get('--informe')};
}
function readBounded(file,max) {
 const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NONBLOCK);
 try {
  const stat=fs.fstatSync(fd);if(!stat.isFile()||stat.size<1||stat.size>max)throw fail('Elegí archivos locales regulares dentro de los límites permitidos.');
  const buffer=Buffer.alloc(Math.min(max+1,stat.size+1));let size=0;
  while(size<buffer.length){const count=fs.readSync(fd,buffer,size,buffer.length-size,null);if(!count)break;size+=count;}
  // También rechaza un archivo que haya crecido durante su lectura.
  if(size>stat.size||size>max||fs.fstatSync(fd).size!==stat.size)throw fail('El archivo cambió durante la lectura o supera el límite permitido.');
  return buffer.subarray(0,size);
 }finally{fs.closeSync(fd);}
}
async function restore(bytes) {
 if(bytes[0]!==31||bytes[1]!==139)throw fail('Elegí una copia comprimida local PGlite o un paquete eaa-local válido.');
 let expanded;try{expanded=await expand(bytes,{maxOutputLength:limits.expandida});}catch{throw fail('La copia comprimida no es válida o supera el límite de expansión.');}
 if(expanded.toString('utf8',0,64).trimStart().startsWith('{')) {
  const restored=await bundle.restoreLocalBundle(bytes);return {...restored,formato:'eaa-local-bundle'};
 }
 if(bytes.length>bundle.limits.base)throw fail('La copia de base sola supera los 16 MiB permitidos.');
 let pool;
 try {
  pool=await require('./helpers/pglite-pool').crearPoolLocal({copia:new Blob([bytes])});
  await pool.query('select 1'); // Esperar la restauración antes de crear el comparador de esquema.
  return {pool,storage:bundle.createMemoryStorage(),formato:'pglite'};
 }catch{if(pool)await pool.close();throw fail('No se pudo restaurar la copia PGlite local.');}
}
async function runLocalCashPackage(options) {
 const destinations=outputPaths(options),sourceBytes=readBounded(options.source,limits.fuente),backup=readBounded(options.backup,limits.copia);
 let source;try{source=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(sourceBytes).replace(/^\uFEFF/,''));}catch{throw fail('La fuente debe ser un JSON UTF-8 válido de hasta 8 MiB.');}
 validateHistoricalCashPackageSource(source);
 const restored=await restore(backup);let result,artifact;
 try {
  const extension=restored.formato==='eaa-local-bundle'?'.eaa-local.gz':'.tar.gz';
  if(!options.output.toLowerCase().endsWith(extension))throw fail('La extensión de la nueva copia debe corresponder al formato del respaldo: '+extension+'.');
  await assertLocalSchema(restored.pool);
  // Verifica los objetos antes de importar: una base sin sus PDF nunca se publica.
  // El almacenamiento vacío permite DBtar únicamente cuando no falta ningún objeto.
  await bundle.exportLocalBundle(restored.pool,restored.storage);
  const client=await restored.pool.connect();let summary;
  try{await client.query('BEGIN');summary=await applyHistoricalCashPackage(client,source,{lote:options.lote});await client.query('COMMIT');}
  catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  const exported=await bundle.exportLocalBundle(restored.pool,restored.storage);
  artifact=restored.formato==='eaa-local-bundle'?exported.bytes:Buffer.from(await(await restored.pool.copiaLocal()).arrayBuffer());
  if(artifact.length>(restored.formato==='eaa-local-bundle'?bundle.limits.comprimido:bundle.limits.base))throw fail('La copia resultante supera el límite permitido.');
  result={ok:true,estado:'ensayo_caja_historica_local',formato:restored.formato,...summary,objetos:exported.resumen.objetos};
 }finally{await restored.pool.close();}
 const files=[{destination:destinations[0],contents:artifact}];if(options.report)files.push({destination:destinations[1],contents:JSON.stringify(result,null,2)+'\n'});
 publishFiles(files);return result;
}
async function main(argv=process.argv.slice(2)) {
 let options,result;
 try{options=argumentsFor(argv);result=await runLocalCashPackage(options);}
 catch(error){
  const known=['EAA_HISTORICAL_CASH_PACKAGE','EAA_HISTORICAL_CASH_PACKAGE_CLI','EAA_HISTORICAL_CASH_CONTEXT','EAA_HISTORICAL_CASH_SESSION','EAA_HISTORICAL_CASH_WITHDRAWAL','EAA_HISTORICAL_REVISIONS','EAA_HISTORICAL_IMPORT','EAA_LOCAL_SCHEMA','EAA_LOCAL_BUNDLE'].includes(error.code);
  const observations=known?require('./helpers/historical-diagnostics').safeHistoricalObservations(error.observaciones):[];
  result={ok:false,estado:'error',motivo:known?error.message:'No se pudo completar el ensayo de Caja local. Revisá la fuente, la copia y los destinos nuevos.',
   ...(observations.length?{observaciones:observations}:{})};
 }
 if(!result.ok){result=persistFailure(result,options);process.exitCode=1;}
 process.stdout.write(JSON.stringify(result,null,2)+'\n');
}
if(require.main===module)main();
module.exports={runLocalCashPackage};
