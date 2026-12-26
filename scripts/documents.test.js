const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_ADMIN_PASSWORD:'Prueba-documentos-local-42',EAA_AGENTE1_PASSWORD:'Prueba-documentos-agencia-42',EAA_CAJA_USERS:'agente2',EAA_AGENTE2_PASSWORD:'Prueba-documentos-caja-42',EAA_OPERACIONES_USERS:'agente4',EAA_AGENTE4_PASSWORD:'Prueba-documentos-operaciones-42'});
const {PDFDocument}=require('pdf-lib'),db=require('../lib/db'),documents=require('../lib/documents'),{crearPoolLocal}=require('./helpers/pglite-pool'),{createAppServer}=require('../server');
let pool,server,base,admin,agency,operations,portal,otherPortal,school,trip,group,contract,bytes;const pax=[],person=[],objects=new Map();let configured=true;const docs=[];
async function request(path,body,session=admin,origin=base){return fetch(base+path,{method:body?'POST':'GET',headers:{Origin:origin,...(session?{Cookie:session}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});}
const uploadData=(tipo='contrato_firmado')=>({id:crypto.randomUUID(),nombre:'Contrato de prueba firmado.pdf',mime:'application/pdf',contenidoBase64:bytes.toString('base64'),tipo});
const adminList=(type,id)=>'/api/admin/documentos/'+type+'/'+id;
const ownList=id=>'/api/portal/pasajeros/'+id+'/documentos';
async function review(doc,state,visible=true,message=''){return request('/api/admin/documentos/'+doc.id+'/revisar',{version:doc._version,estado:state,visibleFamilia:visible,observaciones:message});}
async function list(type,id){const response=await request(adminList(type,id));assert.equal(response.status,200);return response.json();}
test.before(async()=>{
 pool=await crearPoolLocal();db.__test.setPool(pool);documents.__test.setStorage({configured:()=>configured,put:async(path,data)=>objects.set(path,Buffer.from(data)),get:async path=>objects.get(path),remove:async path=>objects.delete(path)});const pdf=await PDFDocument.create();pdf.addPage();bytes=Buffer.from(await pdf.save());server=createAppServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 for(const[username,password]of[['admin',process.env.EAA_ADMIN_PASSWORD],['agente1',process.env.EAA_AGENTE1_PASSWORD],['agente4',process.env.EAA_AGENTE4_PASSWORD]]){const response=await request('/api/admin/login',{username,password},null);const value=response.headers.get('set-cookie').split(';')[0];if(username==='admin')admin=value;else if(username==='agente1')agency=value;else operations=value;}
 school=(await pool.query("insert into colegios(nombre) values('Colegio de prueba documentos') returning id")).rows[0].id;trip=(await pool.query("insert into viajes(categoria,nivel,destino,titulo) values('estudiantil','Secundaria','Bariloche 2027','Bariloche 2027') returning id")).rows[0].id;group=(await pool.query("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5°','A') returning id",[trip,school])).rows[0].id;contract=(await pool.query("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,'DOCS-PRUEBA','activo') returning id",[trip,group])).rows[0].id;
 for(let i=0;i<2;i++){person.push((await pool.query('insert into personas(nombre,numero_documento) values($1,$2) returning id',['PAX de prueba '+i,'4511122'+i])).rows[0].id);pax.push((await pool.query('insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id) values($1,$2,$3,$4) returning id',[person[i],trip,group,contract])).rows[0].id);const invite=await request('/api/admin/portal/pasajeros/'+pax[i]+'/invitar',{tipo:'pasajero',destinatarioId:person[i],canalVerificado:true});const token=new URL('http://local.test'+(await invite.json()).enlace).hash.split('acceso=')[1];const session=await request('/api/portal/acceso',{token},null);if(i===0)portal=session.headers.get('set-cookie').split(';')[0];else otherPortal=session.headers.get('set-cookie').split(';')[0];}
});
test.after(async()=>{if(server?.listening)await new Promise(r=>server.close(r));await pool?.close();});
test('sesiones y origen obligatorios; agencia crea/edita pero nunca elimina documentos',async()=>{
 const path=adminList('contratos',contract);assert.equal((await request(path,null,null)).status,401);assert.equal((await request(path,uploadData(),admin,'https://ajeno.invalid')).status,403);const response=await request(path,uploadData(),agency);assert.equal(response.status,201,await response.clone().text());docs.push((await response.json()).documento);assert.equal((await fetch(base+path,{method:'DELETE',headers:{Cookie:agency}})).status,405);assert.equal((await request(path,null,portal)).status,401);
});
test('el PDF se descarga por el servidor como adjunto, sin exponer rutas ni URLs del almacenamiento',async()=>{
 const doc=docs[0];for(const key of ['storage_path','storage_bucket','sha256','uploaded_actor'])assert.equal(Object.hasOwn(doc,key),false);const response=await request('/api/admin/documentos/'+doc.id+'/archivo');assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'application/pdf');assert.match(response.headers.get('content-disposition'),/^attachment/);assert.match(response.headers.get('cache-control'),/no-store/);assert.equal(response.headers.get('x-content-type-options'),'nosniff');assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);assert.equal((await pool.query('select count(*)::int as n from cuentas_pasajeros')).rows[0].n,0);
});
test('reintentar el mismo envío no duplica archivo, registro o auditoría; otro contenido no lo reemplaza',async()=>{
 const input=uploadData(),path=adminList('pasajeros',pax[0]);input.tipo='autorizacion';const first=await request(path,input);assert.equal(first.status,201);const count=objects.size;const again=await request(path,input);assert.equal(again.status,200);assert.equal((await again.json()).documento.id,(await first.json()).documento.id);assert.equal(objects.size,count);assert.equal((await request(path,{...input,nombre:'Otro archivo.pdf'})).status,409);assert.equal((await pool.query("select count(*)::int as n from eventos_administrativos where entidad='documento' and entidad_id=$1 and accion='adjuntar'",[input.id])).rows[0].n,1);
});
test('rechaza formatos falsos, archivos excesivos y archivos de contrato que no son PDF',async()=>{
 const path=adminList('contratos',contract);for(const override of [{nombre:'Documento.exe'},{contenidoBase64:Buffer.from('<html>no es PDF</html>').toString('base64')},{mime:'image/png',nombre:'Documento.png'},{contenidoBase64:'A'.repeat(4*Math.ceil(5242881/3))},{contenidoBase64:'!!!!'}]){const response=await request(path,{...uploadData(),...override});assert.equal(response.status,400,await response.clone().text());}assert.equal((await request(adminList('pasajeros',pax[0]),{...uploadData('otro'),mime:'image/png',nombre:'Foto.png',contenidoBase64:Buffer.from('PNG falso').toString('base64')})).status,400);
});
test('una familia solo sube a su pasajero; comprobante no crea ni confirma cobros',async()=>{
 assert.equal((await request(ownList(pax[1]),uploadData('comprobante_pago'),portal)).status,404);const response=await request(ownList(pax[0]),{...uploadData('comprobante_pago'),nombre:'Comprobante de prueba.pdf'},portal);assert.equal(response.status,201);const doc=(await response.json()).documento;docs.push(doc);assert.equal(Object.hasOwn(doc,'_version'),false);assert.equal(doc.estado,'pendiente');assert.equal((await pool.query('select count(*)::int as n from pagos_manuales')).rows[0].n,0);assert.equal((await request('/api/admin/documentos/'+doc.id+'/revisar',{estado:'aprobado'},portal)).status,401);
});
test('el contrato firmado es privado hasta aprobación y visibilidad explícitas; pertenencia se comprueba al descargar',async()=>{
 const doc=docs[0];assert.equal((await(await request(ownList(pax[0]),null,portal)).json()).documentos.some(row=>row.id===doc.id),false);assert.equal((await request(ownList(pax[0])+'/'+doc.id+'/archivo',null,portal)).status,404);const reviewed=await review(doc,'aprobado',true);assert.equal(reviewed.status,200,await reviewed.clone().text());docs[0]=(await reviewed.json()).documento;const listed=(await(await request(ownList(pax[0]),null,portal)).json()).documentos;assert.equal(listed.some(row=>row.id===doc.id),true);for(const row of listed)for(const key of ['contrato_id','pasajero_id','visible_familia','storage_path','uploaded_actor','_version'])assert.equal(Object.hasOwn(row,key),false);assert.equal((await request(ownList(pax[0])+'/'+doc.id+'/archivo',null,portal)).status,200);assert.equal((await request(ownList(pax[0])+'/'+docs[1].id+'/archivo',null,otherPortal)).status,404);
});
test('revisión concurrente no pisa cambios; el rechazo explica qué corregir y conserva el archivo',async()=>{
 const upload=await request(ownList(pax[0]),uploadData('autorizacion'),portal);assert.equal(upload.status,201);
 const {documento}=await upload.json();
 const original=(await list('pasajeros',pax[0])).documentos.find(row=>row.id===documento.id);assert.equal((await review(original,'rechazado',true,'')).status,400);const responses=await Promise.all([review(original,'rechazado',true,'La imagen está borrosa.'),review(original,'aprobado',true)]);assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);const saved=(await list('pasajeros',pax[0])).documentos.find(row=>row.id===original.id);const rejected=await review(saved,'rechazado',true,'La imagen está borrosa.');assert.equal(rejected.status,200);assert.equal((await request(ownList(pax[0])+'/'+original.id+'/archivo',null,portal)).status,200);assert.ok(objects.size>=3);
});
test('Caja revisa comprobantes privados solo contra transferencias conciliadas del mismo pasajero',async()=>{
 const queue='/api/admin/caja/comprobantes';
 assert.equal((await request(queue,null,portal)).status,401);
 assert.equal((await request(queue,null,agency)).status,403,'Agencia no revisa cobros');
 const login=await request('/api/admin/login',{username:'agente2',password:process.env.EAA_AGENTE2_PASSWORD},null);
 assert.equal(login.status,200);const cashier=login.headers.get('set-cookie').split(';')[0];
 const read=async()=> (await(await request(queue,null,cashier)).json()).comprobantes;
 const proof=(await read()).find(row=>row.id===docs[1].id);
 assert.equal(proof.estado,'pendiente');
 assert.deepEqual(proof.pagos,[]);
 assert.equal((await review(proof,'aprobado',true)).status,409);
 const today=require('../lib/student-delinquency').todayInCordoba();
 const prepare=async pasajeroId=>{
   const id=crypto.randomUUID();
   const paid=await request('/api/admin/pagos',{id,pasajeroId,fecha:today,monto:'120.01',medio:'transferencia',concepto:'Transferencia ficticia'});
   assert.equal(paid.status,201);
   return id;
 };
 const reconcile=async(id,reference)=>{
   const response=await request('/api/admin/caja/conciliar',{pagoId:id,cuenta:'Cuenta ficticia',referencia:reference,
     moneda:'ARS',monto:'120.01',fechaAcreditacion:today},cashier);
   assert.equal(response.status,200);
 };
 const own=await prepare(pax[0]),foreign=await prepare(pax[1]);
 const reviewPath=queue+'/'+proof.id+'/revisar';
 const approve={estado:'aprobado',pagoId:own,version:proof._version};
 assert.equal((await request(reviewPath,approve,cashier)).status,409);
 await reconcile(own,'BANCO-123');
 await reconcile(foreign,'BANCO-456');
 assert.equal((await request(reviewPath,{...approve,pagoId:foreign},cashier)).status,409);
 assert.equal((await request(reviewPath,approve,cashier,'https://ajeno.invalid')).status,403);
 assert.equal((await request(reviewPath,approve,portal)).status,401);
 assert.deepEqual((await read()).find(row=>row.id===proof.id).pagos.map(row=>row.id),[own]);
 const duplicate=(await(await request(ownList(pax[0]),uploadData('comprobante_pago'),portal)).json()).documento;
 const duplicateRow=(await read()).find(row=>row.id===duplicate.id);
 const concurrent=await Promise.all([request(reviewPath,approve,cashier),
   request(queue+'/'+duplicate.id+'/revisar',{...approve,version:duplicateRow._version},cashier)]);
 assert.deepEqual(concurrent.map(row=>row.status).sort(),[200,409]);
 const rows=await read();
 const approved=rows.find(row=>row.pago_transferencia_id===own);
 const rejected=rows.find(row=>[proof.id,duplicate.id].includes(row.id)&&row.estado==='pendiente');
 const rejectPath=queue+'/'+rejected.id+'/revisar';
 assert.equal(approved.estado,'aprobado');
 assert.equal((await request(rejectPath,{estado:'rechazado',version:rejected._version},cashier)).status,400);
 assert.equal((await request(rejectPath,{estado:'rechazado',version:rejected._version,observaciones:'Comprobante duplicado.'},cashier)).status,200);
 const ownFiles=(await(await request(ownList(pax[0]),null,portal)).json()).documentos;
 assert.equal(ownFiles.find(row=>row.id===approved.id).estado,'aprobado');
 assert.equal(ownFiles.find(row=>row.id===rejected.id).observaciones,'Comprobante duplicado.');
 assert.equal((await request(ownList(pax[0])+'/'+approved.id+'/archivo',null,otherPortal)).status,404);
 const total=(await pool.query('select count(*)::int as n from pagos_manuales')).rows[0].n;
 assert.equal(total,2);
});
test('la base protege pertenencia, contenido, metadatos completos y RLS',async()=>{
 const doc=docs[0];await assert.rejects(pool.query('update documentos set contrato_id=$2 where id=$1',[doc.id,crypto.randomUUID()]));await assert.rejects(pool.query("update documentos set nombre_original='Reemplazo.pdf' where id=$1",[doc.id]),/no se reemplazan/);await assert.rejects(pool.query('delete from contratos where id=$1',[contract]));await assert.rejects(pool.query("insert into documentos(entidad_tipo,entidad_id,tipo_documento,storage_path,nombre_original) values('pasajero',$1,'otro','ruta','Archivo.pdf')",[pax[0]]));assert.equal((await pool.query("select relrowsecurity from pg_class where oid='public.documentos'::regclass")).rows[0].relrowsecurity,true);
});
test('almacenamiento ausente o bucket público bloquean cargas; una descarga corrupta no se entrega',async()=>{
 const path=adminList('pasajeros',pax[0]);configured=false;assert.equal((await request(path,uploadData('otro'))).status,503);configured=true;await pool.query("update storage.buckets set public=true where id='documentos'");assert.equal((await request(path,uploadData('otro'))).status,503);await pool.query("update storage.buckets set public=false where id='documentos'");const doc=docs[0],stored=(await pool.query('select storage_path from documentos where id=$1',[doc.id])).rows[0].storage_path;const previous=objects.get(stored);objects.set(stored,Buffer.from('corrupto'));assert.equal((await request('/api/admin/documentos/'+doc.id+'/archivo')).status,502);objects.set(stored,previous);
});
test('si falla la persistencia antes del COMMIT se limpia únicamente el objeto de ese intento',async()=>{
 const size=objects.size,connect=pool.connect;pool.connect=async()=>{throw Object.assign(Error('Persistencia ficticia no disponible'),{statusCode:503});};try{assert.equal((await request(adminList('pasajeros',pax[0]),uploadData('otro'))).status,503);}finally{pool.connect=connect;}assert.equal(objects.size,size);
});
test('cargas simultáneas y confirmación perdida reutilizan el identificador sin perder archivos',async()=>{
 const path=adminList('pasajeros',pax[0]),input=uploadData('otro'),size=objects.size;const responses=await Promise.all([request(path,input),request(path,input)]);assert.deepEqual(responses.map(row=>row.status).sort(),[200,201]);assert.equal(objects.size,size+1);
 const uncertain=uploadData('otro'),connect=pool.connect;let once=true;pool.connect=async()=>{const client=await connect();const query=client.query;return {...client,query:async(text,values)=>{const result=await query(text,values);if(text==='COMMIT'&&once){once=false;throw Object.assign(Error('Confirmación ficticia perdida'),{statusCode:503});}return result;}};};try{assert.equal((await request(path,uncertain)).status,503);}finally{pool.connect=connect;}const again=await request(path,uncertain);assert.equal(again.status,200);const doc=(await again.json()).documento;assert.equal((await request('/api/admin/documentos/'+doc.id+'/archivo')).status,200);
});
test('la historia se pagina sin repetir ni filtrar archivos de otros pasajeros',async()=>{
 for(let i=0;i<55;i++){const id=crypto.randomUUID();await pool.query("insert into documentos(id,entidad_tipo,entidad_id,tipo_documento,storage_bucket,storage_path,pasajero_id,nombre_original,mime_type,tamano_bytes,sha256,uploaded_actor,visible_familia) values($1,'pasajero',$2,'otro','documentos',$3,$2,$4,'application/pdf',1,$5,'admin',true)",[id,pax[0],`privados/${id}/${crypto.randomUUID()}.pdf`,'Prueba '+i+'.pdf','0'.repeat(64)]);}const first=await list('pasajeros',pax[0]);assert.equal(first.documentos.length,50);assert.ok(first.siguiente);const next=(await(await request(adminList('pasajeros',pax[0])+'?antes='+first.siguiente)).json());assert.ok(next.documentos.length>=7);assert.equal(next.documentos.some(row=>first.documentos.some(previous=>previous.id===row.id)),false);assert.equal((await(await request(ownList(pax[1]),null,otherPortal)).json()).documentos.some(row=>row.tipo_documento==='otro'),false);
});


test('un archivo operativo solo se adjunta y descarga mediante su contingente',async()=>{
 const {rows:[first,other]}=await pool.query(`insert into contingentes(viaje_id,nombre)
  values($1,'Salida ficticia A'),($1,'Salida ficticia B') returning id`,[trip]);
 const path=adminList('contingentes',first.id);
 const upload={...uploadData('orden_transporte'),nombre:'Orden ficticia de transporte.pdf'};
 assert.equal((await request(path,upload,agency)).status,403);
 assert.equal((await request(path,upload,operations,'https://otro.invalid')).status,403);
 assert.equal((await request(path,{...upload,tipo:'dni_frente'},operations)).status,400);
 const response=await request(path,upload,operations);
 assert.equal(response.status,201,await response.clone().text());
 assert.equal((await request(path,upload,operations)).status,200);
 const {documentos}=await (await request(path,null,agency)).json();
 assert.deepEqual(documentos.map(row=>[row.id,row.visible_familia]),[[upload.id,false]]);
 const file=await request(path+'/'+upload.id+'/archivo',null,operations);
 assert.equal(file.status,200);
 assert.deepEqual(Buffer.from(await file.arrayBuffer()),bytes);
 assert.equal((await request(path+'/'+upload.id+'/archivo',null,portal)).status,401);
 assert.equal((await request(adminList('contingentes',other.id)+'/'+upload.id+'/archivo',null,operations)).status,404);
 assert.equal((await request(path+'/'+docs[0].id+'/archivo',null,operations)).status,404);
 assert.equal((await request('/api/admin/documentos/'+upload.id+'/archivo')).status,404);
 assert.equal((await request('/api/admin/documentos/'+docs[0].id+'/archivo',null,operations)).status,403);
 assert.equal((await review(documentos[0],'aprobado',true)).status,409);
 await assert.rejects(pool.query('update documentos set visible_familia=true where id=$1',[upload.id]),/documentos_archivo_completo_ck/);
});

test('el contrato firmado conserva producto, suscriptores y financiación tras editar el catálogo',async()=>{
 const path='/api/admin/atencion/contratos/'+contract;
 const subscribers=[{nombre:'Tutor de prueba A',dni:'44111222'},{nombre:'Tutor de prueba B',dni:'44111223'}];
 await pool.query("update viajes set fecha_salida='2027-02-10',fecha_regreso='2027-02-17' where id=$1",[trip]);
 assert.equal((await request(path,{revision:0,suscriptores:subscribers,fecha_limite_pago:'2027-02-11'})).status,400);

 assert.equal((await request(path,{revision:0,suscriptores:subscribers,fecha_limite_pago:'2027-02-01'})).status,200);
 const {rows:[plan]}=await pool.query("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan ficticio firmado',1) returning id",[contract]);
 const finance=require('../lib/student-accounts');
 const selected=(await finance.plans()).find(row=>row.id===plan.id);
 const financing=await finance.configure(plan.id,{version:0,planVersion:selected.planVersion,moneda:'ARS',total:'20',
  cuotas:[{vencimiento:'2027-02-01',monto:'20',concepto:'Cuota ficticia'}]},'admin');
 const uploaded=await request(adminList('contratos',contract),uploadData());
 assert.equal(uploaded.status,201,await uploaded.clone().text());
 const {documento}=await uploaded.json();
 const signed={documentoId:documento.id,fechaFirma:'2026-01-01',revision:1,confirmada:true,
  servicios:'Transporte y alojamiento acordados',condiciones:'Condiciones del contrato ficticio'};
 assert.equal((await request(path+'/firma',signed,agency)).status,403);
 assert.equal((await request(path+'/firma',signed)).status,409);
 assert.equal((await review(documento,'aprobado',false)).status,200);
 const record=await request(path+'/firma',signed);
 assert.equal(record.status,201,await record.clone().text());
 assert.equal((await request(path+'/firma',signed)).status,200);
 assert.equal((await request(path+'/firma',{...signed,servicios:'Condiciones distintas'})).status,409);
 await pool.query("update viajes set titulo='Catálogo actualizado',anio=2029,fecha_salida='2029-03-10',fecha_regreso='2029-03-17' where id=$1",[trip]);
 await pool.query("update planes_pago set nombre='Plan actualizado' where id=$1",[plan.id]);
 const changed=(await finance.plans()).find(row=>row.id===plan.id);
 assert.equal(changed.version,financing.version);
 const latest=await finance.configure(plan.id,{version:changed.version,planVersion:changed.planVersion,
  moneda:'ARS',total:'32',cuotas:[{vencimiento:'2027-02-01',monto:'32',concepto:'Cuota actualizada de prueba'}]},'admin');
 assert.equal(latest.total_centavos,'3200');
 assert.equal(latest.version,financing.version+1);
 const {rows:versions}=await pool.query(`select detalle from eventos_administrativos
   where entidad='condiciones_plan' and entidad_id=$1 and accion='configurar'
   order by (detalle->>'version')::integer`,[plan.id]);
 assert.deepEqual(versions.map(({detalle})=>[detalle.version,detalle.total_centavos,detalle.cronograma[0].monto_centavos]),
  [[financing.version,'2000','2000'],[latest.version,'3200','3200']]);
 const result=await (await request(path)).json();
 assert.equal(result.contract.producto,'Catálogo actualizado');
 assert.equal(result.firmado.datos.producto,'Bariloche 2027');
 assert.equal(result.contract.fecha_salida,'2029-03-10');
 assert.equal(result.contract.fecha_regreso,'2029-03-17');
 assert.equal(result.firmado.datos.fecha_salida,'2027-02-10');
 assert.equal(result.firmado.datos.fecha_regreso,'2027-02-17');
 assert.equal(result.firmado.datos.suscriptores[0].nombre,subscribers[0].nombre);
 assert.equal(result.firmado.datos.fecha_limite_pago,'2027-02-01');
 assert.equal(result.firmado.datos.financiaciones[0].nombre,'Plan ficticio firmado');
 assert.equal(result.firmado.datos.financiaciones[0].total_centavos,'2000');
 assert.equal(result.firmado.documento_id,documento.id);
 await assert.rejects(pool.query("update condiciones_contratos_firmados set servicios='Cambio directo' where contrato_id=$1",[contract]),/historial/);
});

test('las adendas aprobadas se numeran sin reemplazar el contrato ni duplicar reintentos',async()=>{
 const path='/api/admin/atencion/contratos/'+contract+'/adendas';
 const uploads=await Promise.all(['A','B'].map(label=>request(adminList('contratos',contract),{
  ...uploadData('adenda_firmada'),nombre:'Adenda ficticia '+label+'.pdf'
 })));
 for(const response of uploads) assert.equal(response.status,201,await response.clone().text());
 const attachments=(await Promise.all(uploads.map(r=>r.json()))).map(r=>r.documento);
 const changes=attachments.map(row=>({documentoId:row.id,fechaFirma:'2026-01-02',confirmada:true,resumen:'Cambio ficticio de horario'}));
 assert.equal((await request(path,changes[0],agency)).status,403);
 assert.equal((await request(path,changes[0])).status,409);
 for(const file of attachments) assert.equal((await review(file,'aprobado',false)).status,200);
 assert.equal((await request(path,{...changes[0],fechaFirma:'2025-12-31'})).status,400);
 assert.equal((await request(path,{...changes[0],documentoId:docs[0].id})).status,409);
 const registered=await Promise.all(changes.map(change=>request(path,change)));
 for(const response of registered) assert.equal(response.status,201,await response.clone().text());
 const records=await Promise.all(registered.map(r=>r.json()));
 assert.deepEqual(records.map(row=>row.numero).sort(),[1,2]);
 assert.equal((await request(path,changes[0])).status,200);
 assert.equal((await request(path,{...changes[0],resumen:'Cambio diferente'})).status,409);
 const detail=await (await request('/api/admin/atencion/contratos/'+contract)).json();
 assert.equal(detail.firmado.datos.producto,'Bariloche 2027');
 assert.deepEqual(detail.adendas.map(row=>row.numero),[2,1]);
 assert.deepEqual(detail.documentosAdenda,[]);
 assert.equal((await request('/api/admin/documentos/'+attachments[0].id+'/archivo')).status,200);
 await assert.rejects(pool.query('delete from adendas_contratos where contrato_id=$1',[contract]),/historial/);
});

test('el portal muestra el contrato firmado y solo las adendas publicadas del pasajero',async()=>{
 const path=id=>'/api/portal/pasajeros/'+id+'/contrato';
 assert.equal((await request(path(pax[0]),null,admin)).status,401);
 assert.equal((await request(path(pax[1]),null,portal)).status,404);
 const get=async()=>{
   const response=await request(path(pax[0]),null,portal);
   assert.equal(response.status,200,await response.clone().text());
   return response.json();
 };
 assert.deepEqual(await get(),{ok:true,codigo_contrato:'DOCS-PRUEBA',inscripcion_codigo:null,firmado:null,adendas:[]});
 const stored=await list('contratos',contract);
 const {firmado,adendas}=await (await request('/api/admin/atencion/contratos/'+contract)).json();
 const original=stored.documentos.find(row=>row.id===firmado.documento_id);
 const published=stored.documentos.find(row=>row.id===adendas[0].documento_id);
 assert.equal((await review(original,'aprobado',true)).status,200);
 assert.equal((await review(published,'aprobado',true)).status,200);
 const result=await get();
 assert.deepEqual(result.firmado,{documento_id:original.id,fecha_firma:'2026-01-01',
   producto:'Bariloche 2027',destino:'Bariloche 2027',temporada:null});
 assert.deepEqual(result.adendas,[{numero:2,documento_id:published.id,fecha_firma:'2026-01-02'}]);
 assert.equal((await request(ownList(pax[0])+'/'+original.id+'/archivo',null,portal)).status,200);
 assert.equal((await request(ownList(pax[0])+'/'+adendas[1].documento_id+'/archivo',null,portal)).status,404);
 const current=(await list('contratos',contract)).documentos.find(row=>row.id===original.id);
 assert.equal((await review(current,'aprobado',false)).status,200);
 assert.equal((await get()).firmado,null);
});
test('el reporte usa la temporada acordada del contrato firmado y no la del catálogo actualizado',async()=>{
 const root='/api/admin/comercial',id=crypto.randomUUID();
 assert.equal((await request(root,{id,colegioId:school,titulo:'Venta ficticia con firma',detalle:'Contacto de prueba'})).status,201);
 assert.equal((await request(root+'/'+id,{id:crypto.randomUUID(),version:1,tipo:'ganada',detalle:'Cierre ficticio',contratoId:contract})).status,201);
 const prior=await (await request(root+'/reportes?temporada=sin-temporada')).json();
 assert.deepEqual(prior.contratos.map(row=>row.contrato_id),[contract]);
 const updated=await (await request(root+'/reportes?temporada=2029')).json();
 assert.deepEqual(updated.contratos,[]);
});
