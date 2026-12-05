require('./helpers/sin-secretos');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-ficticio'});
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync,execFileSync}=require('node:child_process'),{randomUUID}=require('node:crypto');
const {PDFDocument}=require('pdf-lib');
const {crearPoolLocal}=require('./helpers/pglite-pool'),{seedLocalImportTarget}=require('./helpers/local-import-fixture');
const bundle=require('./helpers/local-bundle'),db=require('../lib/db'),documents=require('../lib/documents');
let dir,source,sourceFile,sourceBytes,legacy,packaged,missingObjects,documentId,documentBytes,documentPath,passengerId,originalPlan;
const script=path.join(__dirname,'aplicar-revisiones-local.js');
function execute(name,{file=sourceFile,backup=legacy,output=path.join(dir,name+'.out.gz'),report=path.join(dir,name+'.report.json'),lote='cadena-ficticia',extra=[]}={}) {
 const run=spawnSync(process.execPath,[script,file,'--copia',backup,'--lote',lote,'--salida',output,'--informe',report,...extra],{encoding:'utf8',timeout:30000,env:process.env});
 assert.equal(run.error,undefined,run.error?.message);let result;assert.doesNotThrow(()=>{result=JSON.parse(run.stdout);},run.stderr);
 assert.doesNotMatch(run.stdout,/00990070|Suscriptor|Colegio ficticio|Referencia secreta|Operador reservado|privados\//);
 return {...run,result,output,report};
}
function store(name,bytes){const file=path.join(dir,name);fs.writeFileSync(file,bytes,{mode:0o600});return file;}
const checkReport=run=>{assert.equal(run.stdout,fs.readFileSync(run.report,'utf8'));assert.equal(fs.statSync(run.report).mode&0o777,0o600);};
const inputBuffers=new Map();
const originalsUnchanged=()=>{for(const [file,bytes]of inputBuffers)assert.deepEqual(fs.readFileSync(file),bytes);};

test.before(async()=>{
 dir=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-revisiones-cli-'));const pool=await crearPoolLocal();const storage=bundle.createMemoryStorage();
 try{
  const fixture=await seedLocalImportTarget(pool);passengerId=fixture.passengerId;
  const p=(await pool.query('select p.*,c.codigo_contrato from pasajeros p join contratos c on c.id=p.contrato_id where p.id=$1',[passengerId])).rows[0];originalPlan=p.plan_pago_id;
  source={formato:1,pasajero:{contratoCodigo:p.codigo_contrato,dni:'00990070',grupoId:p.grupo_id,viajeId:p.viaje_id,planAsignadoId:p.plan_pago_id},procedencia:{fuente:'Archivo reservado ficticio',referencia:'Referencia secreta documental ficticia'},revisiones:[
   {clave:'revision-original',numero:1,creadaEn:'2024-01-01T10:00:00.000Z',plan:{nombre:'Plan explícito original',version:3,moneda:'ARS',total:'100',condiciones:'Condiciones ficticias originales',cuotas:[{numero:1,concepto:'Primera original',vencimiento:'2024-02-10',monto:'40'},{numero:2,concepto:'Saldo original',vencimiento:'2024-03-10',monto:'60'}]},autorizacion:null},
   {clave:'revision-autorizada',numero:2,creadaEn:'2024-02-02T10:00:00.000Z',plan:{nombre:'Plan explícito autorizado',version:7,moneda:'ARS',total:'120',condiciones:'Condiciones ficticias autorizadas',cuotas:[{numero:1,concepto:'Primera revisada',vencimiento:'2024-04-10',monto:'50'},{numero:2,concepto:'Saldo revisado',vencimiento:'2024-05-10',monto:'70'}]},autorizacion:{clave:'autorizacion-documentada',motivo:'Pedido ficticio documentado',solicitadaEn:'2024-01-30T10:00:00.000Z',solicitadaPor:'Operador reservado original',autoridad:'Dueño ficticio documental',decision:'Decisión ficticia explícita',decididaEn:'2024-02-01T10:00:00.000Z',decididaPor:'Operador reservado original',aplicadaPor:'Operador reservado original',fuente:'Autorización ficticia original',referencia:'Referencia secreta autorización ficticia',pagosArrastrados:['cobro-anterior'],creditoPorCuota:[{numero:1,monto:'25'},{numero:2,monto:'15'}],totalCobrado:'40',saldoAnterior:'60',nuevoSaldo:'80'}}
  ],movimientos:[
   {tipo:'cobro',clave:'cobro-anterior',registradoEn:'2024-01-04T10:00:00.000Z',operadorOriginal:'Operador reservado original',fecha:'2024-01-04',monto:'40',medio:'transferencia',concepto:'Cobro previo ficticio',referencia:'REF-ORIGINAL',acreditacion:'pendiente'},
   {tipo:'imputacion',clave:'imputacion-anterior',registradoEn:'2024-01-04T11:00:00.000Z',operadorOriginal:'Operador reservado original',pagoClave:'cobro-anterior',revision:1,cuotaNumero:1,monto:'30'},
   {tipo:'cobro',clave:'cobro-posterior',registradoEn:'2024-03-01T10:00:00.000Z',operadorOriginal:'Operador reservado original',fecha:'2024-03-01',monto:'20',medio:'efectivo',concepto:'Cobro posterior ficticio',referencia:'REF-POSTERIOR',acreditacion:null},
   {tipo:'imputacion',clave:'imputacion-posterior',registradoEn:'2024-03-01T11:00:00.000Z',operadorOriginal:'Operador reservado original',pagoClave:'cobro-posterior',revision:2,cuotaNumero:2,monto:'15'}
  ]};
  sourceBytes=Buffer.from('\uFEFF'+JSON.stringify(source,null,2));sourceFile=store('fuente.json',sourceBytes);
  const base=Buffer.from(await(await pool.copiaLocal()).arrayBuffer());legacy=store('origen.tar.gz',base);
  db.__test.setPool(pool);documents.__test.setStorage(storage.forBucket('documentos'));
  const pdf=await PDFDocument.create();pdf.addPage().drawText('Documento ficticio original conservado');documentBytes=Buffer.from(await pdf.save());
  const uploaded=await documents.upload('contratos',p.contrato_id,{id:randomUUID(),nombre:'Documento ficticio.pdf',mime:'application/pdf',tipo:'contrato_firmado',contenidoBase64:documentBytes.toString('base64')},'admin');
  const approved=await documents.review(uploaded.documento.id,{version:uploaded.documento._version,estado:'aprobado',visibleFamilia:false,observaciones:''},'admin');documentId=approved.id;documentPath=(await pool.query('select storage_path from documentos where id=$1',[documentId])).rows[0].storage_path;
  packaged=store('origen.eaa-local.gz',(await bundle.exportLocalBundle(pool,storage)).bytes);
  missingObjects=store('base-con-referencias-sin-objetos.tar.gz',Buffer.from(await(await pool.copiaLocal()).arrayBuffer()));
  for(const file of [sourceFile,legacy,packaged,missingObjects])inputBuffers.set(file,fs.readFileSync(file));
 }finally{db.__test.setPool(null);documents.__test.setStorage(null);await pool.close();}
});
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));

for(const format of ['pglite','eaa-local-bundle'])test('CLI real '+format+' conserva fuente, original y documentos; restaura cuenta vigente y replay',async()=>{
 const run=execute('ok-'+format,{backup:format==='pglite'?legacy:packaged});assert.equal(run.status,0,run.stdout+run.stderr);assert.equal(run.result.ok,true);assert.equal(run.result.formato,format);assert.equal(run.result.revisiones,2);assert.equal(run.result.objetos,format==='pglite'?0:1);assert.equal(fs.statSync(run.output).mode&0o777,0o600);checkReport(run);originalsUnchanged();
 const restored=format==='pglite'?{pool:await crearPoolLocal({copia:new Blob([fs.readFileSync(run.output)])})}:await bundle.restoreLocalBundle(fs.readFileSync(run.output));
 try{
  db.__test.setPool(restored.pool);
  const detail=await require('../lib/cash-register').studentDetail(passengerId);assert.equal(detail.saldo_centavos,'6000');assert.equal(detail.sin_imputar_centavos,'500');
  const account=await require('../lib/student-accounts').summaryWithClient(restored.pool,passengerId);assert.equal(account.cuenta.revision_cuenta,2);assert.equal(account.cuenta.total_centavos,'12000');
  assert.deepEqual(account.cuotas.map(q=>String(q.credito_arrastrado_centavos)),['2500','1500']);
  const history=await require('../lib/student-accounts').priceHistory(account.cuenta.plan_id);assert.equal(history[0].version,7);assert.equal(history[0].total_centavos,'12000');
  assert.equal((await restored.pool.query('select count(*)::int as n from planes_pago where id=$1',[originalPlan])).rows[0].n,1);
  if(restored.storage){assert.deepEqual(await restored.storage.forBucket('documentos').get(documentPath),documentBytes);documents.__test.setStorage(restored.storage.forBucket('documentos'));assert.deepEqual((await documents.download(documentId,{actor:'admin'})).bytes,documentBytes);}
 }finally{db.__test.setPool(null);documents.__test.setStorage(null);await restored.pool.close();}
 const outputBefore=fs.readFileSync(run.output);const retry=execute('retry-'+format,{backup:run.output});assert.equal(retry.status,0,retry.stdout+retry.stderr);assert.equal(retry.result.reaplicado,true);checkReport(retry);assert.deepEqual(fs.readFileSync(run.output),outputBefore);originalsUnchanged();
});

test('fallo tardío, fuente modificada y destinos existentes no publican copia ni pisan entradas',async()=>{
 const late=structuredClone(source);late.movimientos.at(-1).monto='100';const file=store('fuente-tardia.json',Buffer.from(JSON.stringify(late)));const bytes=fs.readFileSync(file);
 const failure=execute('fallo-tardio',{file,backup:packaged});assert.equal(failure.status,1);assert.equal(failure.result.ok,false);assert.equal(failure.result.observaciones[0].hoja,'MOVIMIENTOS');assert.equal(failure.result.observaciones[0].fila,4);assert.equal(fs.existsSync(failure.output),false);checkReport(failure);assert.deepEqual(fs.readFileSync(file),bytes);originalsUnchanged();
 const success=execute('base-para-conflicto');assert.equal(success.status,0,success.stdout);
 const changed=structuredClone(source);changed.revisiones[0].plan.nombre='Plan distinto documentado';const altered=store('fuente-distinta.json',Buffer.from(JSON.stringify(changed)));
 const conflict=execute('lote-modificado',{file:altered,backup:success.output});assert.equal(conflict.status,1);assert.equal(conflict.result.observaciones[0].celda,'replay');assert.equal(Object.hasOwn(conflict.result.observaciones[0],'fila'),false);assert.equal(fs.existsSync(conflict.output),false);checkReport(conflict);
 const collision=execute('sin-sobrescritura',{output:sourceFile});assert.equal(collision.status,1);assert.deepEqual(fs.readFileSync(sourceFile),sourceBytes);originalsUnchanged();
 const failedPublish=execute('publicacion-revertida',{report:path.join(dir,'directorio-ausente','informe.json')});assert.equal(failedPublish.status,1);assert.equal(fs.existsSync(failedPublish.output),false);assert.equal(failedPublish.result.informe_guardado,false);
 const preexisting=store('destino-existente.gz',Buffer.from('Resultado anterior ficticio'));
 const exists=execute('preexistente',{output:preexisting});assert.equal(exists.status,1);assert.equal(fs.readFileSync(preexisting,'utf8'),'Resultado anterior ficticio');
});

test('rechaza UTF8/JSON inválidos, límites, archivos remotos o no-PGlite, referencias sin objetos y esquema alterado',async()=>{
 const utf8=store('utf8-invalido.json',Buffer.from([0xff,0xfe,0x7b]));const invalid=execute('utf8-rechazado',{file:utf8});assert.equal(invalid.status,1);assert.equal(fs.existsSync(invalid.output),false);
 const malformed=store('json-invalido.json',Buffer.from('{"privado":"Referencia secreta'));assert.equal(execute('json-rechazado',{file:malformed}).status,1);
 const fifo=path.join(dir,'entrada-fifo.json');execFileSync('mkfifo',[fifo]);assert.equal(execute('fifo-rechazado',{file:fifo}).status,1);
 const oversized=store('grande.json',Buffer.alloc(8*1024*1024+1,32));assert.equal(execute('fuera-limite',{file:oversized}).status,1);
 const notDatabase=store('no-base.gz',require('node:zlib').gzipSync(Buffer.from('Referencia secreta que no es una base')));assert.equal(execute('no-base',{backup:notDatabase}).status,1);
 const objects=execute('objetos-ausentes',{backup:missingObjects});assert.equal(objects.status,1);assert.equal(fs.existsSync(objects.output),false);assert.doesNotMatch(objects.stdout,/privados|sha256|base64/);
 const remote=execute('url-rechazada',{backup:'https://example.invalid/respaldo.gz'});assert.equal(remote.status,1);assert.equal(fs.existsSync(remote.output),false);
 const altered=await crearPoolLocal({copia:new Blob([fs.readFileSync(legacy)])});let bad;
 try{await altered.query('drop trigger pasajero_cuenta_vinculos on pasajeros');bad=store('esquema-incompatible.tar.gz',Buffer.from(await(await altered.copiaLocal()).arrayBuffer()));}finally{await altered.close();}
 const mismatch=execute('esquema-rechazado',{backup:bad});assert.equal(mismatch.status,1);assert.match(mismatch.result.motivo,/esquema actual/);assert.equal(fs.existsSync(mismatch.output),false);
 originalsUnchanged();
});


test('el informe CLI señala fila y campo JSON sin exponer el valor inválido ni modificar los archivos',()=>{
 const changed=structuredClone(source);changed.revisiones[1].plan.cuotas[1].monto='Valor privado ficticio del campo';
 const file=store('diagnostico-cuota.json',Buffer.from(JSON.stringify(changed)));const before=fs.readFileSync(file);
 const run=execute('diagnostico-cuota',{file,backup:packaged});assert.equal(run.status,1);assert.equal(run.result.ok,false);
 assert.equal(run.result.observaciones[0].hoja,'REVISIONES');assert.equal(run.result.observaciones[0].fila,2);assert.equal(run.result.observaciones[0].celda,'plan.cuotas[1].monto');
 assert.doesNotMatch(run.stdout,/Valor privado ficticio|sha256|base64/);assert.equal(fs.existsSync(run.output),false);checkReport(run);assert.deepEqual(fs.readFileSync(file),before);originalsUnchanged();
});
