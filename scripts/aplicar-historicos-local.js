// Aplicación de una planilla histórica en una copia nueva de PGlite local.
// El origen y su respaldo se conservan. No admite conexiones remotas.
require('./helpers/sin-secretos');
process.env.NODE_ENV='test';
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {readHistoricalInput,readTables,previewTables}=require('./previsualizar-historicos');

const localError=message=>Object.assign(new Error(message),{code:'EAA_HISTORICAL_IMPORT'});

const usage='Uso: EAA_XLSX_PATH=/ruta/a/xlsx node scripts/aplicar-historicos-local.js archivo.xlsx|archivo.xls|directorio_csv --copia origen.tar.gz --lote ID --salida nueva.tar.gz [--informe nuevo.json] [--crear-pasajeros] [--crear-planes-historicos]';

function argumentsFor(argv) {
  const [source,...args]=argv;
  const flags=new Map();
  const allowed=new Set(['--copia','--lote','--salida','--informe']);
  for(let index=0;index<args.length;index++) {
    const flag=args[index];
    if(['--crear-pasajeros','--crear-planes-historicos'].includes(flag)) {
      if(flags.has(flag)) throw new Error(usage);
      flags.set(flag,true);continue;
    }
    const value=args[++index];
    if(!allowed.has(flag)||flags.has(flag)||!value||value.startsWith('--')) throw new Error(usage);
    flags.set(flag,value);
  }
  if(!source||source.startsWith('--')||!flags.get('--copia')||!flags.get('--salida')||
     !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(flags.get('--lote')||'')) throw new Error(usage);
  return {source,backup:flags.get('--copia'),lote:flags.get('--lote'),
    output:flags.get('--salida'),report:flags.get('--informe'),crearPasajeros:flags.get('--crear-pasajeros')===true,crearPlanesHistoricos:flags.get('--crear-planes-historicos')===true};
}

function insideSourceDirectory(source,destination) {
  try {
    if(!fs.statSync(source).isDirectory()) return false;
    const root=fs.realpathSync(source);
    const parent=fs.realpathSync(path.dirname(destination));
    const relative=path.relative(root,parent);
    return relative===''||(!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep));
  } catch(error) {
    if(error.code==='ENOENT') return false;
    throw error;
  }
}

function outputPaths({source,backup,output,report}) {
  const destinations=[output,report].filter(Boolean).map(file=>path.resolve(file));
  const inputs=[source,backup].map(file=>path.resolve(file));
  if(new Set(destinations).size!==destinations.length||
    destinations.some(file=>inputs.includes(file)||insideSourceDirectory(source,file))) {
    throw localError('Elegí destinos nuevos y distintos del archivo y del respaldo de origen.');
  }
  for(const destination of destinations) {
    try {
      fs.lstatSync(destination);
      throw localError('Un destino ya existe. Elegí un archivo nuevo para conservar los anteriores.');
    } catch(error) {
      if(error.code!=='ENOENT') throw error;
    }
  }
  return destinations;
}

function publishFiles(files) {
  const staged=[],installed=[];
  try {
    for(const {destination,contents} of files) {
      const directory=fs.mkdtempSync(path.join(path.dirname(destination),'.eaa-historico-'));
      const file=path.join(directory,'resultado');
      staged.push({directory,file});
      fs.writeFileSync(file,contents,{flag:'wx',mode:0o600});
    }
    for(const [index,{destination}] of files.entries()) {
      const {file}=staged[index];
      // link crea el destino en forma exclusiva y evita publicar un archivo parcial.
      fs.linkSync(file,destination);
      installed.push({destination,stat:fs.statSync(file)});
    }
  } catch(error) {
    for(const {destination,stat} of installed) {
      try {
        const current=fs.lstatSync(destination);
        if(current.ino===stat.ino&&current.dev===stat.dev) fs.unlinkSync(destination);
      } catch {}
    }
    throw error;
  } finally {
    for(const {directory} of staged) fs.rmSync(directory,{recursive:true,force:true});
  }
}

async function runLocalImport(options,xlsx) {
  const destinations=outputPaths(options);
  const tables=readTables(readHistoricalInput(options.source,xlsx),xlsx);
  const preview=previewTables(tables);
  if(preview.estado!=='previsualizado') {
    return {ok:false,estado:preview.estado,observaciones:preview.observaciones};
  }
  const huella=createHash('sha256').update(JSON.stringify(tables)).digest('hex');
  const copia=new Blob([fs.readFileSync(options.backup)]);
  const pool=await require('./helpers/pglite-pool').crearPoolLocal({copia});
  let result,snapshot;
  try {
    const {applyHistoricalTables}=require('./helpers/aplicar-historicos-db');
    const summary=await applyHistoricalTables(pool,tables,{lote:options.lote,huella,crearPasajeros:options.crearPasajeros===true,crearPlanesHistoricos:options.crearPlanesHistoricos===true});
    result={ok:true,estado:'aplicado_local',...summary};
    snapshot=Buffer.from(await (await pool.copiaLocal()).arrayBuffer());
  } finally {await pool.close();}
  const files=[{destination:destinations[0],contents:snapshot}];
  if(options.report) files.push({destination:destinations[1],contents:JSON.stringify(result,null,2)+'\n'});
  publishFiles(files);
  return result;
}

function persistFailure(result,options) {
  if(!options?.report) return result;
  const failed={...result,informe_guardado:false};
  const destination=path.resolve(options.report);
  const saved={...result,informe_guardado:true};
  try {
    if([options.source,options.backup,options.output].some(file=>path.resolve(file)===destination)||
      insideSourceDirectory(options.source,destination)) {
      return {...failed,error_informe:'El informe necesita un destino distinto del archivo, respaldo y copia de salida.'};
    }
    publishFiles([{destination,contents:JSON.stringify(saved,null,2)+'\n'}]);
    return saved;
  } catch {
    return {...failed,error_informe:'No se pudo guardar el informe. Elegí un archivo nuevo dentro de un directorio disponible.'};
  }
}

async function main(argv=process.argv.slice(2)) {
  let options,result;
  try {
    options=argumentsFor(argv);
    if(!process.env.EAA_XLSX_PATH) throw new Error(usage);
    result=await runLocalImport(options,require(process.env.EAA_XLSX_PATH));
  } catch(error) {
    const inputIssue=error.observation;
    const known=error.code==='EAA_HISTORICAL_IMPORT';
    const message=known?error.message:inputIssue?'Revisá las celdas indicadas del archivo histórico.':
      error.message===usage?usage:'No se pudo completar la aplicación local. Revisá el archivo, el respaldo y los destinos nuevos.';
    result={ok:false,estado:'error',motivo:message,
      ...(inputIssue?{observaciones:[inputIssue]}:known&&error.observaciones?{observaciones:error.observaciones}:{})};
  }
  if(!result.ok) {
    result=persistFailure(result,options);
    process.exitCode=1;
  }
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
}

if(require.main===module) main();
module.exports={runLocalImport,outputPaths,publishFiles,persistFailure};
