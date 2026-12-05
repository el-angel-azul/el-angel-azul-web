require('./helpers/sin-secretos');
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {PDFDocument}=require('pdf-lib'),{gzipSync}=require('node:zlib');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-ficticio',EAA_POSTGRES_MIGRATION_ENABLED:'true',
 EAA_ADMIN_PASSWORD:randomUUID(),EAA_AGENTE1_PASSWORD:randomUUID()});
const db=require('../lib/db'),documents=require('../lib/documents'),bundle=require('./helpers/local-bundle');
const localImport=require('../lib/local-historical-import');
let pool,storage,server,origin,admin,agency,fixture,pdfBytes;
const endpoint='/api/admin/importaciones/local/revisiones';
const request=(path=endpoint,body,cookie=admin,source=origin)=>fetch(origin+path,{method:body===undefined?'GET':'POST',
 headers:{Origin:source,...(cookie?{Cookie:cookie}:{}),'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
const payload=()=>({lote:'api-revisiones-ficticias',historia:structuredClone(fixture.historia)});
const counts=async p=>(await p.query(`select (select count(*)::int from cuentas_pasajeros) as cuentas,
 (select count(*)::int from pagos_manuales) as cobros,(select count(*)::int from solicitudes_refinanciacion) as solicitudes,
 (select count(*)::int from planes_pago) as planes`)).rows[0];
test.before(async()=>{
 pool=await require('./helpers/pglite-pool').crearPoolLocal();db.__test.setPool(pool);
 fixture=await require('./helpers/revisions-local-fixture').seedLocalRevisionsTarget(pool);
 storage=bundle.createMemoryStorage();documents.__test.setStorage(storage.forBucket('documentos'));
 const pdf=await PDFDocument.create();pdf.addPage().drawText('PDF ficticio de las revisiones');pdfBytes=Buffer.from(await pdf.save());
 await documents.upload('contratos',fixture.contractId,{id:randomUUID(),nombre:'PDF ficticio.pdf',mime:'application/pdf',tipo:'contrato_firmado',contenidoBase64:pdfBytes.toString('base64')},'admin');
 server=require('../server').createAppServer({localBundleStorage:storage});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});origin='http://127.0.0.1:'+server.address().port;
 for(const username of ['admin','agente1']) {
  const response=await request('/api/admin/login',{username,password:process.env[username==='admin'?'EAA_ADMIN_PASSWORD':'EAA_AGENTE1_PASSWORD']},null);
  assert.equal(response.status,200);const cookie=response.headers.get('set-cookie').split(';')[0];if(username==='admin')admin=cookie;else agency=cookie;
 }
});
test.after(async()=>{if(server?.listening)await new Promise(resolve=>server.close(resolve));db.__test.setPool(null);await pool?.close();});

test('solo Administración y el origen del panel pueden ensayar revisiones locales',async()=>{
 assert.equal((await request(endpoint,payload(),null)).status,401);
 assert.equal((await request(endpoint,payload(),agency)).status,403);
 assert.equal((await request(endpoint,payload(),admin,'https://ajeno.example')).status,403);
 assert.equal((await request(endpoint)).status,405);
 const config=await(await request('/api/admin/importaciones/local')).json();assert.equal(config.revisiones,true);
 const noCopy={query:pool.query,connect:pool.connect};db.__test.setPool(noCopy);
 try {assert.equal((await request(endpoint,payload())).status,409);assert.equal((await(await request('/api/admin/importaciones/local')).json()).revisiones,false);}
 finally {db.__test.setPool(pool);}
});

test('la API genera otra copia con todas las revisiones y el PDF, con replay y fuente abierta intacta',async()=>{
 const before=await counts(pool),objects=storage.entries(),input=payload(),original=JSON.stringify(input);
 const response=await request(endpoint,input);assert.equal(response.status,200);
 const result=await response.json();assert.equal(result.ok,true);assert.equal(result.estado,'ensayo_revisiones_local');
 assert.deepEqual([result.revisiones,result.cuotas,result.cobros,result.imputaciones,result.autorizaciones],[2,4,2,2,1]);
 const {paqueteBase64,...summary}=result;
 assert.doesNotMatch(JSON.stringify(summary),/00990070|Archivo reservado|Referencia secreta|Dueño ficticio|Operador reservado|Condiciones ficticias/);
 const restored=await bundle.restoreLocalBundle(Buffer.from(paqueteBase64,'base64'));
 try {
  const account=await require('../lib/student-accounts').summaryWithClient(restored.pool,fixture.passengerId);
  assert.equal(account.saldo_centavos,'6000');assert.equal(account.pagado_centavos,'6000');assert.equal(account.sin_imputar_centavos,'500');
  assert.deepEqual(account.cuotas.map(q=>String(q.credito_arrastrado_centavos)),['2500','1500']);
  assert.equal((await restored.pool.query('select count(*)::int as n from cuentas_pasajeros')).rows[0].n,2);
  assert.deepEqual(restored.storage.entries()[0].bytes,pdfBytes);
 } finally {await restored.pool.close();}
 const retry=await request(endpoint,{...input,paqueteBase64});assert.equal(retry.status,200);assert.equal((await retry.json()).reaplicado,true);
 const changed=structuredClone(input);changed.historia.procedencia.referencia='Otra referencia ficticia';
 const conflict=await request(endpoint,{...changed,paqueteBase64});assert.equal(conflict.status,409);assert.equal((await conflict.json()).paqueteBase64,undefined);
 assert.deepEqual(await counts(pool),before);assert.deepEqual(storage.entries(),objects);assert.equal(JSON.stringify(input),original);
});

test('fuentes inválidas, límite, copia corrupta y error tardío no devuelven artefactos ni modifican el origen',async()=>{
 const before=await counts(pool);
 const invalid=payload();invalid.historia.pasajero.dni=990070;
 const invalidResponse=await request(endpoint,invalid);assert.equal(invalidResponse.status,409);assert.equal((await invalidResponse.json()).ok,false);
 const large=await request(endpoint,{...payload(),historia:'x'.repeat(localImport.limits.archivo+1)});assert.equal(large.status,413);
 const late=payload();late.historia.movimientos.at(-1).monto='500';
 const failed=await request(endpoint,late);assert.equal(failed.status,409);const failedData=await failed.json();assert.equal(failedData.ok,false);assert.equal(failedData.paqueteBase64,undefined);
 assert.doesNotMatch(JSON.stringify(failedData),/00990070|Operador reservado|Referencia secreta/);
 const corrupt=await request(endpoint,{...payload(),copiaBase64:gzipSync(Buffer.from('No es PGlite')).toString('base64')});
 assert.equal(corrupt.status,400);assert.equal((await corrupt.json()).ok,false);
 const ambiguous=await request(endpoint,{...payload(),copiaBase64:'aGVsbG8=',paqueteBase64:'aGVsbG8='});assert.equal(ambiguous.status,400);
 const forbidden=await request(endpoint,{...payload(),crearPasajeros:true});assert.equal(forbidden.status,400);
 assert.deepEqual(await counts(pool),before);
});

test('la API conserva una acreditación original entre revisiones sin tocar Caja ni el origen',async()=>{
 const before=await counts(pool),input=payload();input.lote='api-acreditacion-original';
 input.historia.movimientos.push({tipo:'acreditacion',clave:'acreditacion-original',pagoClave:'cobro-anterior',registradoEn:'2024-01-20T12:00:00.000Z',operadorOriginal:'Operador bancario ficticio',cuenta:'Cuenta reservada ficticia',referenciaExtracto:'Extracto reservado ficticio',fechaAcreditacion:'2024-01-19',moneda:'ARS',monto:'40',procedencia:{fuente:'Extracto ficticio',referencia:'Folio privado ficticio'}});
 const raw=JSON.stringify(input),response=await request(endpoint,input);assert.equal(response.status,200);const result=await response.json();assert.equal(result.acreditaciones,1);
 const {paqueteBase64,...summary}=result;assert.doesNotMatch(JSON.stringify(summary),/reservad|Folio privado|Operador bancario/);
 const restored=await bundle.restoreLocalBundle(Buffer.from(paqueteBase64,'base64'));
 try {
  const {rows:[credit]}=await restored.pool.query('select cuenta,referencia,monto_centavos::text as monto,fecha_acreditacion::text as fecha from conciliaciones_transferencia');
  assert.deepEqual(credit,{cuenta:'Cuenta reservada ficticia',referencia:'Extracto reservado ficticio',monto:'4000',fecha:'2024-01-19'});
  assert.equal((await restored.pool.query('select count(*)::int as n from caja_sesiones')).rows[0].n,0);
  const account=await require('../lib/student-accounts').summaryWithClient(restored.pool,fixture.passengerId);assert.equal(account.saldo_centavos,'6000');
  assert.deepEqual(restored.storage.entries()[0].bytes,pdfBytes);
 }finally{await restored.pool.close();}
 const retry=await request(endpoint,{...input,paqueteBase64});assert.equal(retry.status,200);assert.equal((await retry.json()).reaplicado,true);
 const changed=structuredClone(input);changed.historia.movimientos.at(-1).monto='40.01';assert.equal((await request(endpoint,{...changed,paqueteBase64})).status,409);
 assert.deepEqual(await counts(pool),before);assert.equal((await pool.query('select count(*)::int as n from conciliaciones_transferencia')).rows[0].n,0);assert.equal(JSON.stringify(input),raw);
});


test('un movimiento reordenado por fecha conserva la fila original en el diagnóstico HTTP',async()=>{
 const before=await counts(pool),input=payload();const invalid=input.historia.movimientos[3];invalid.monto='100';input.historia.movimientos=[invalid,...input.historia.movimientos.slice(0,3)];
 const response=await request(endpoint,input);assert.equal(response.status,409);const data=await response.json();assert.equal(data.observaciones[0].hoja,'MOVIMIENTOS');assert.equal(data.observaciones[0].fila,1);assert.equal(data.observaciones[0].celda,'registro');assert.equal(data.paqueteBase64,undefined);assert.doesNotMatch(JSON.stringify(data),/00990070|Operador reservado|Referencia secreta|autorizacion-documentada/);assert.deepEqual(await counts(pool),before);
});
