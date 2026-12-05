// Ensayo de importación sobre una instantánea PGlite separada de la aplicación.
const {createHash}=require('node:crypto');
const {promisify}=require('node:util');
const gunzip=promisify(require('node:zlib').gunzip);
const historical=require('../scripts/previsualizar-historicos');
const {applyHistoricalTables}=require('../scripts/helpers/aplicar-historicos-db');

const limits={archivo:8*1024*1024,copia:16*1024*1024,descomprimida:128*1024*1024,
  tablas:4*1024*1024,filas:5001,columnas:32,celdas:60000};
const requestLimit=28*1024*1024;
const names=['PASAJEROS','VIAJES_GRUPOS','CUOTAS','PAGOS'];
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode,code:'EAA_LOCAL_IMPORT'});
const available=pool=>typeof pool?.copiaLocal==='function'&&typeof pool?.connect==='function';
const bundle=require('../scripts/helpers/local-bundle');
const bundleAvailable=(pool,storage)=>available(pool)&&bundle.isMemoryStorage(storage);

function template() {
  const workbook=historical.templateWorkbook({utils:{
    book_new:()=>({hojas:[]}),aoa_to_sheet:filas=>({filas}),
    book_append_sheet:(book,sheet,nombre)=>book.hojas.push({nombre,filas:sheet.filas})
  }});
  return workbook.hojas;
}

function capabilities(pool,storage) {
  return {ok:true,disponible:available(pool),revisiones:available(pool),contratos:available(pool),numeraciones:available(pool),tutores:available(pool),estadoGrupal:available(pool),cajaHistorica:available(pool),paqueteCompleto:bundleAvailable(pool,storage),limites:limits,plantilla:template(),
    mensaje:available(pool)?'El ensayo genera una copia descargable para revisar los resultados.':
      'El ensayo requiere una base PGlite local. Abrí el entorno local para usar una copia de prueba.'};
}

function position(address) {
  const match=/^([A-Z]{1,2})([1-9]\d{0,3})$/.exec(address);
  if(!match) throw fail('Revisá las coordenadas de las celdas enviadas.');
  let column=0;
  for(const char of match[1]) column=column*26+char.charCodeAt(0)-64;
  const row=Number(match[2]);
  if(row>limits.filas||column>limits.columnas) throw fail('La planilla supera el límite de filas o columnas del ensayo.',413);
  return {row:row-1,column:column-1};
}

function encodeCell({r,c}) {
  let column='',number=c+1;
  while(number) {column=String.fromCharCode(65+(number-1)%26)+column;number=Math.floor((number-1)/26);}
  return column+(r+1);
}

function decodeTransportSheets(hojas,expected=names) {
  if(!hojas||typeof hojas!=='object'||Array.isArray(hojas)||
     Object.keys(hojas).length!==expected.length||expected.some(name=>!Object.hasOwn(hojas,name))) {
    throw fail('Elegí un Excel con las cuatro hojas de la plantilla o los cuatro archivos CSV.');
  }
  if(Buffer.byteLength(JSON.stringify(hojas))>limits.tablas) throw fail('Los datos de la planilla superan los 4 MiB del ensayo.',413);
  const workbook={SheetNames:expected,Sheets:Object.create(null)};
  let count=0;
  for(const name of expected) {
    const cells=hojas[name];
    if(!cells||typeof cells!=='object'||Array.isArray(cells)) throw fail('Revisá las hojas de la planilla.');
    const sheet=Object.create(null),rows=[];
    for(const [address,input] of Object.entries(cells)) {
      if(++count>limits.celdas) throw fail('La planilla supera las 60.000 celdas del ensayo.',413);
      const {row,column}=position(address);
      if(!input||typeof input!=='object'||Array.isArray(input)||
         Object.keys(input).some(key=>!['t','v','w','f','F'].includes(key))||
         !['n','s','b','d','e','z'].includes(input.t)||
         (input.v!=null&&!['string','number','boolean'].includes(typeof input.v))||
         ['v','w','f','F'].some(key=>typeof input[key]==='string'&&input[key].length>100000)||
         ['w','f','F'].some(key=>input[key]!==undefined&&typeof input[key]!=='string')||
         (typeof input.v==='number'&&!Number.isFinite(input.v))) {
        throw fail('Revisá el tipo o tamaño de las celdas enviadas.');
      }
      const cell={...input};
      if(cell.t==='d') {
        if(typeof cell.v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(cell.v)||
           !Number.isFinite(Date.parse(cell.v))||new Date(cell.v).toISOString()!==cell.v) throw fail('La planilla tiene una fecha de Excel inválida.');
        cell.v=new Date(cell.v);
      }
      sheet[address]=cell;
      rows[row]??=[];
      rows[row][column]=cell.v??'';
    }
    // Se conservan las filas vacías para que el diagnóstico use la fila original.
    sheet.rows=Array.from({length:rows.length},(_,index)=>rows[index]??[]);
    workbook.Sheets[name]=sheet;
  }
  return workbook;
}

const transportUtils={sheet_to_json:sheet=>sheet.rows.map(row=>[...row]),encode_cell:encodeCell};
function readTransport(hojas) {
  return historical.readTables(decodeTransportSheets(hojas),{utils:transportUtils});
}

async function checkedCopy(bytes) {
  if(bytes.length>limits.copia) throw fail('La copia supera los 16 MiB permitidos.',413);
  if(bytes[0]!==31||bytes[1]!==139) throw fail('Elegí una copia PGlite comprimida válida.');
  let expanded;
  try {expanded=await gunzip(bytes,{maxOutputLength:limits.descomprimida});}
  catch(error) {throw fail(error.code==='ERR_BUFFER_TOO_LARGE'?'La copia descomprimida supera los 128 MiB permitidos.':'No pudimos leer la copia PGlite comprimida.',error.code==='ERR_BUFFER_TOO_LARGE'?413:400);}
  return {copia:new Blob([bytes]),paquete:expanded.toString('utf8',0,64).trimStart().startsWith('{')};
}

function decodeCopy(value) {
  if(typeof value==='string'&&value.length>4*Math.ceil(limits.copia/3)) throw fail('La copia supera los 16 MiB permitidos.',413);
  if(typeof value!=='string'||value.length%4||
     !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) throw fail('Elegí una copia PGlite válida de hasta 16 MiB.');
  const bytes=Buffer.from(value,'base64');
  if(bytes.toString('base64')!==value) throw fail('La copia tiene una codificación inválida.');
  return bytes;
}

async function currentCopy(pool) {
  const client=await pool.connect();
  try {return Buffer.from(await(await pool.copiaLocal()).arrayBuffer());}
  finally {client.release();}
}

async function exportCopy(pool,storage) {
  if(!bundleAvailable(pool,storage)) throw fail('La copia con documentos requiere el entorno local con almacenamiento en memoria.',409);
  const {bytes}=await bundle.exportLocalBundle(pool,storage);
  if(bytes.length>limits.copia) throw fail('El paquete supera los 16 MiB permitidos por el panel.',413);
  return bytes;
}

async function openTarget(pool,body,storage) {
  let clone,cloneStorage,providedBundle=body.paqueteBase64,providedCopy;
  if(body.copiaBase64!==undefined) {
    const inspected=await checkedCopy(decodeCopy(body.copiaBase64));
    if(inspected.paquete) providedBundle=body.copiaBase64;
    else providedCopy=inspected.copia;
  }
  if(providedBundle!==undefined) {
    if(!bundleAvailable(pool,storage)) throw fail('El paquete con documentos requiere el entorno local compatible.',409);
    const restored=await bundle.restoreLocalBundle(decodeCopy(providedBundle));
    clone=restored.pool;cloneStorage=restored.storage;
  } else if(body.copiaBase64===undefined&&bundleAvailable(pool,storage)) {
    const restored=await bundle.restoreLocalBundle(await exportCopy(pool,storage));
    clone=restored.pool;cloneStorage=restored.storage;
  } else {
    const copia=providedCopy||(await checkedCopy(await currentCopy(pool))).copia;
    try {
      clone=await require('../scripts/helpers/pglite-pool').crearPoolLocal({copia});
      await clone.query('select 1');
    } catch {
      if(clone) await clone.close().catch(()=>{});
      throw fail('No pudimos restaurar esa copia PGlite. Revisá el respaldo elegido.');
    }
    // Una copia de base sola no puede reconstruir objetos privados ausentes.
    if(bundleAvailable(pool,storage)) cloneStorage=bundle.createMemoryStorage();
  }
  return {pool:clone,storage:cloneStorage};
}

async function copyResult(target,summary,estado='ensayo_local') {
  if(target.storage) {
    const bytes=await exportCopy(target.pool,target.storage);
    return {ok:true,estado,...summary,paqueteBase64:bytes.toString('base64')};
  }
  const result=Buffer.from(await(await target.pool.copiaLocal()).arrayBuffer());
  if(result.length>limits.copia) throw fail('La copia resultante supera los 16 MiB permitidos.',413);
  return {ok:true,estado,...summary,copiaBase64:result.toString('base64')};
}

async function rehearse(pool,body,storage) {
  if(!available(pool)) throw fail('El ensayo requiere una base PGlite local y una copia de prueba.',409);
  if(!body||typeof body!=='object'||Array.isArray(body)||
     Object.keys(body).some(key=>!['lote','hojas','copiaBase64','paqueteBase64','crearPasajeros','crearPlanesHistoricos'].includes(key))||
     (body.copiaBase64!==undefined&&body.paqueteBase64!==undefined)||
     (body.crearPasajeros!==undefined&&typeof body.crearPasajeros!=='boolean')||
     (body.crearPlanesHistoricos!==undefined&&typeof body.crearPlanesHistoricos!=='boolean')||
     !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(body.lote||'')) throw fail('Indicá un identificador de lote válido y la planilla del ensayo.');
  const tables=readTransport(body.hojas);
  const preview=historical.previewTables(tables);
  if(preview.estado!=='previsualizado') return {ok:false,estado:preview.estado,observaciones:preview.observaciones};
  const target=await openTarget(pool,body,storage),clone=target.pool;
  try {
    const huella=createHash('sha256').update(JSON.stringify(tables)).digest('hex');
    const summary=await applyHistoricalTables(clone,tables,{lote:body.lote,huella,
      crearPasajeros:body.crearPasajeros===true,crearPlanesHistoricos:body.crearPlanesHistoricos===true});
    return await copyResult(target,summary);
  } finally {await clone.close();}
}

async function contrastGroupCopy(pool,body,storage) {
  if(!available(pool))throw fail('El contraste requiere el entorno local y una copia elegida.',409);
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['contratoCodigo','corteUtc','hoja','copiaBase64','paqueteBase64'].includes(key))||
    typeof body.contratoCodigo!=='string'||!/^\d{1,20}$/.test(body.contratoCodigo)||typeof body.corteUtc!=='string'||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(body.corteUtc)||
    Number(body.copiaBase64!==undefined)+Number(body.paqueteBase64!==undefined)!==1||
    !body.hoja||typeof body.hoja!=='object'||Array.isArray(body.hoja)||Object.keys(body.hoja).some(key=>!['celdas','filasNoVacias'].includes(key))||!Object.hasOwn(body.hoja,'celdas')) {
    throw fail('Indicá el contrato grupal, un corte UTC explícito, la planilla y una única copia de origen.');
  }
  const workbook=decodeTransportSheets({CUENTA:body.hoja.celdas},['CUENTA']);
  const parsed=historical.readGroupedStatement(workbook,{utils:transportUtils},body.contratoCodigo,{historico:true,filasNoVacias:body.hoja.filasNoVacias});
  // La copia es obligatoria: openTarget nunca toma una instantánea de la base abierta aquí.
  const target=await openTarget(pool,body,storage);
  try {
    await require('../scripts/helpers/local-schema').assertLocalSchema(target.pool);
    const report=await historical.contrastGroupedStatement(parsed,body.contratoCodigo,target.pool,{corteUtc:body.corteUtc});
    return {ok:report.estado==='sin_diferencias_asof',...report,copia_elegida:true};
  }finally {await target.pool.close();}
}

const cashMessages={
  EAA_HISTORICAL_CASH_PACKAGE:'El paquete histórico de Caja requiere revisión; no se conservó ningún cambio del lote.',
  EAA_HISTORICAL_CASH_CONTEXT:'El contexto original de Caja requiere revisión; no se importó el lote.',
  EAA_HISTORICAL_CASH_SESSION:'La fuente del turno histórico requiere revisión; no se importó ningún movimiento.',
  EAA_HISTORICAL_CASH_WITHDRAWAL:'La cadena original de baja o devolución requiere revisión; no se conservó el paquete.'
};
function diagnostic(error) {
  const jsonHistory=['EAA_HISTORICAL_REVISIONS','EAA_HISTORICAL_CONTRACT','EAA_HISTORICAL_IDENTIFIERS','EAA_HISTORICAL_TUTORS','EAA_HISTORICAL_CASH_PACKAGE','EAA_HISTORICAL_CASH_CONTEXT','EAA_HISTORICAL_CASH_SESSION','EAA_HISTORICAL_CASH_WITHDRAWAL'].includes(error.code);
  if(error.observation&&!jsonHistory) return {ok:false,estado:'entrada_invalida',observaciones:[error.observation]};
  const known=['EAA_LOCAL_IMPORT','EAA_HISTORICAL_IMPORT','EAA_LOCAL_BUNDLE','EAA_LOCAL_SCHEMA','EAA_HISTORICAL_REVISIONS','EAA_HISTORICAL_CONTRACT','EAA_HISTORICAL_IDENTIFIERS','EAA_HISTORICAL_TUTORS','EAA_HISTORICAL_CASH_PACKAGE','EAA_HISTORICAL_CASH_CONTEXT','EAA_HISTORICAL_CASH_SESSION','EAA_HISTORICAL_CASH_WITHDRAWAL'].includes(error.code);
  if(error.statusCode===413&&!known) return {ok:false,estado:'error',error:'La carga supera los 28 MiB permitidos para el ensayo.'};
  const structured=jsonHistory||!known;
  const observations=structured?require('../scripts/helpers/historical-diagnostics').safeHistoricalObservations(error.observaciones):error.observaciones;
  return {ok:false,estado:'error',error:known?(cashMessages[error.code]||error.message):'No pudimos completar el ensayo local. Revisá la planilla y la copia.',
    ...(observations&&(structured?observations.length:known)?{observaciones:observations}:{})};
}

async function rehearseStructured(pool,body,storage,{key,helper,validate,apply,estado,requireCopy=false}) {
  if(!available(pool)) throw fail('El ensayo requiere una base PGlite local y otra copia de prueba.',409);
  if(!body||typeof body!=='object'||Array.isArray(body)||
    Object.keys(body).some(name=>!['lote',key,'copiaBase64','paqueteBase64'].includes(name))||
    !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(body.lote||'')||
    (body.copiaBase64!==undefined&&body.paqueteBase64!==undefined)||(requireCopy&&Number(body.copiaBase64!==undefined)+Number(body.paqueteBase64!==undefined)!==1)||body[key]===undefined) {
    throw fail('Indicá un lote y una fuente JSON explícita válidos.');
  }
  if(Buffer.byteLength(JSON.stringify(body[key]))>limits.archivo) throw fail('La fuente JSON admite hasta 8 MiB.',413);
  helper[validate](body[key]);
  const target=await openTarget(pool,body,storage);
  try {
    await require('../scripts/helpers/local-schema').assertLocalSchema(target.pool);
    // La base sola no puede reconstruir los objetos privados de otra copia.
    await bundle.exportLocalBundle(target.pool,target.storage||bundle.createMemoryStorage());
    const client=await target.pool.connect();let summary;
    try {
      await client.query('BEGIN');
      summary=await helper[apply](client,body[key],{lote:body.lote,huella:createHash('sha256').update(JSON.stringify(body[key])).digest('hex')});
      await client.query('COMMIT');
    } catch(error) {await client.query('ROLLBACK');throw error;}
    finally {client.release();}
    return await copyResult(target,summary,estado);
  } finally {await target.pool.close();}
}

const rehearseRevisions=(pool,body,storage)=>rehearseStructured(pool,body,storage,{
  key:'historia',helper:require('../scripts/helpers/historical-revisions'),
  validate:'validateHistoricalRevisions',apply:'applyHistoricalRevisions',estado:'ensayo_revisiones_local'});
const rehearseContract=(pool,body,storage)=>rehearseStructured(pool,body,storage,{
  key:'contrato',helper:require('../scripts/helpers/historical-contract'),
  validate:'validateHistoricalContract',apply:'applyHistoricalContract',estado:'ensayo_contrato_local'});

const rehearseIdentifiers=(pool,body,storage)=>rehearseStructured(pool,body,storage,{
  key:'numeraciones',helper:require('../scripts/helpers/historical-identifiers'),
  validate:'validateHistoricalIdentifiers',apply:'applyHistoricalIdentifiers',estado:'ensayo_numeraciones_local'});

const rehearseTutors=(pool,body,storage)=>rehearseStructured(pool,body,storage,{
  key:'tutores',helper:require('../scripts/helpers/historical-tutors'),
  validate:'validateHistoricalTutors',apply:'applyHistoricalTutors',estado:'ensayo_tutores_local'});

const rehearseCashPackage=(pool,body,storage)=>rehearseStructured(pool,body,storage,{
  key:'paqueteCaja',helper:require('../scripts/helpers/historical-cash-package'),
  validate:'validateHistoricalCashPackageSource',apply:'applyHistoricalCashPackage',estado:'ensayo_caja_historica_local',requireCopy:true});

module.exports={capabilities,rehearse,rehearseRevisions,rehearseContract,rehearseIdentifiers,rehearseTutors,rehearseCashPackage,contrastGroupCopy,diagnostic,limits,requestLimit,exportCopy};
