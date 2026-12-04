require('./helpers/sin-secretos');
process.env.NODE_ENV='test';process.env.DATABASE_URL='pglite-en-memoria';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
const {gzipSync,gunzipSync}=require('node:zlib');
const {PDFDocument}=require('pdf-lib');
const {createMemoryStorage,isMemoryStorage,exportLocalBundle,restoreLocalBundle,limits}=require('./helpers/local-bundle');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const db=require('../lib/db'),documents=require('../lib/documents'),contracts=require('../lib/group-contract');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9WQAAAAASUVORK5CYII=','base64');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
let pool,storage,bytes,document,contractId,passengerId,baseline,bundle,manifest,fichaId,inlineSignature;
const decode=bytes=>JSON.parse(gunzipSync(bytes));
const encode=value=>gzipSync(Buffer.from(JSON.stringify(value)));
const counts=async pool=>(await pool.query(`select (select count(*)::int from personas) as personas,
  (select count(*)::int from pasajeros) as pasajeros,(select count(*)::int from cuentas_pasajeros) as cuentas,
  (select count(*)::int from eventos_administrativos) as eventos`)).rows[0];

test.before(async()=>{
  pool=await crearPoolLocal();storage=createMemoryStorage();db.__test.setPool(pool);
  documents.__test.setStorage(storage.forBucket('documentos'));
  require('../lib/catalog-media').__test.setStorage(storage.forBucket('catalogo'));
  const fixture=await require('./helpers/local-import-fixture').seedLocalImportTarget(pool);passengerId=fixture.passengerId;
  const tables=Object.fromEntries(Object.entries(fixture.tables).map(([hoja,rows])=>[hoja,rows.slice(1).map((row,index)=>({hoja,fila:index+2,
    ...Object.fromEntries(rows[0].map((field,c)=>[field,row[c]??'']))}))]));
  await require('./helpers/aplicar-historicos-db').applyHistoricalTables(pool,tables,{lote:'bundle-ficticio',huella:digest(JSON.stringify(tables))});
  const {rows:[pax]}=await pool.query('select contrato_id,viaje_id from pasajeros where id=$1',[passengerId]);contractId=pax.contrato_id;
  await pool.query("update viajes set fecha_salida='2027-11-10',fecha_regreso='2027-11-17' where id=$1",[pax.viaje_id]);
  await contracts.save(contractId,{revision:0,suscriptores:[{nombre:'Suscriptor ficticio uno',dni:'99001001',telefono:'',email:''},
    {nombre:'Suscriptor ficticio dos',dni:'99001002',telefono:'',email:''}],fecha_limite_pago:'2027-10-10'},'admin');
  const pdf=await PDFDocument.create();pdf.addPage().drawText('Documento ficticio para copia local');bytes=Buffer.from(await pdf.save());
  const uploaded=await documents.upload('contratos',contractId,{id:randomUUID(),nombre:'Contrato ficticio.pdf',mime:'application/pdf',tipo:'contrato_firmado',contenidoBase64:bytes.toString('base64')},'admin');
  document=await documents.review(uploaded.documento.id,{version:uploaded.documento._version,estado:'aprobado',visibleFamilia:false,observaciones:''},'admin');
  await contracts.recordSigned(contractId,{documentoId:document.id,fechaFirma:'2026-01-01',confirmada:true,revision:1,
    servicios:'Servicios ficticios declarados',condiciones:'Condiciones ficticias verificadas'},'admin');
  await require('../lib/catalog-media').upload({id:randomUUID(),nombre:'Imagen ficticia.png',mime:'image/png',contenidoBase64:png.toString('base64')},'admin');
  const {rows:[school]}=await pool.query('select colegio_id from grupos where viaje_id=$1',[pax.viaje_id]);
  const form=require('./helpers/ficha-ficticia')({colegioId:school.colegio_id,documento:'45111888'});
  inlineSignature=form.firma;
  fichaId=(await db.insertFichaPublica(form,{viajeId:pax.viaje_id})).id;
  // Un upload todavía no confirmado no pertenece al manifiesto de la base.
  await storage.forBucket('documentos').put('privados/'+randomUUID()+'/'+randomUUID()+'.pdf',bytes,'application/pdf');
  await pool.query('create table marcador_bundle_local(id integer primary key)');await pool.query('insert into marcador_bundle_local values(7)');
  baseline=await counts(pool);bundle=await exportLocalBundle(pool,storage);manifest=decode(bundle.bytes);
});
test.after(async()=>{db.__test.setPool(null);await pool?.close();});

test('roundtrip conserva PDF aprobado, firma, suscriptores, cuentas y ambos buckets sin migrar ni sembrar',async()=>{
  const source=Buffer.from(bundle.bytes),originalObjects=storage.entries();
  const restored=await restoreLocalBundle(bundle.bytes);
  try {
    assert.equal(restored.pool.migrate,undefined);assert.equal(restored.resumen.objetos,2);
    assert.deepEqual(await counts(restored.pool),baseline);
    assert.deepEqual((await restored.pool.query('select * from marcador_bundle_local')).rows,[{id:7}]);
    assert.equal((await restored.pool.query('select firma_storage_path from fichas_adhesion where id=$1',[fichaId])).rows[0].firma_storage_path,inlineSignature);
    const inlineBytes=await require('../lib/storage').bytesFirma(inlineSignature);
    assert.deepEqual(inlineBytes,Buffer.from(inlineSignature.split(',')[1],'base64'));
    assert.equal(restored.storage.entries().length,2);assert.equal(originalObjects.length,3);
    const {rows:prior}=await pool.query('select * from condiciones_contratos_firmados where contrato_id=$1',[contractId]);
    assert.deepEqual((await restored.pool.query('select * from condiciones_contratos_firmados where contrato_id=$1',[contractId])).rows,prior);
    db.__test.setPool(restored.pool);documents.__test.setStorage(restored.storage.forBucket('documentos'));
    try {
      const downloaded=await documents.download(document.id,{actor:'admin'});assert.deepEqual(downloaded.bytes,bytes);
      const signed=await contracts.read(contractId);assert.equal(signed.firmado.documento_id,document.id);
      assert.equal(signed.firmado.datos.suscriptores.length,2);assert.equal(signed.firmado.datos.financiaciones.length,1);
      const account=await require('../lib/student-accounts').summaryWithClient(restored.pool,passengerId);assert.equal(account.saldo_centavos,'0');
      assert.equal(account.pagado_centavos,'10001');assert.equal(account.cuotas.length,2);
      const {rows:[media]}=await restored.pool.query('select storage_path from catalogo_multimedia');
      assert.deepEqual(await restored.storage.forBucket('catalogo').get(media.storage_path),png);
    } finally {db.__test.setPool(pool);documents.__test.setStorage(storage.forBucket('documentos'));}
    assert.deepEqual(storage.entries(),originalObjects);assert.deepEqual(bundle.bytes,source);assert.deepEqual(await counts(pool),baseline);
    assert.doesNotMatch(JSON.stringify(bundle.resumen),/privados|fotos|Contrato|Suscriptor|condiciones|sha256|base64/);
  } finally {await restored.pool.close();}
});

test('manifiesto estricto rechaza versiones, extras, hashes, tamaños, base64, categorías y paths sin divulgar datos',async()=>{
  const before=storage.entries(),source=Buffer.from(bundle.bytes);
  const edits=[m=>{m.version=3;},m=>{m.formato='otro';},m=>{m.extra='Dato reservado ficticio';},
    m=>{m.base.sha256='0'.repeat(64);},m=>{m.base.tamano++;},m=>{m.base.base64+='!';},
    m=>{m.objetos[0].sha256='0'.repeat(64);},m=>{m.objetos[0].tamano++;},m=>{m.objetos[0].extra='No permitido';},
    m=>{m.objetos[0].bucket='otro';},m=>{m.objetos[0].path='../Dato reservado ficticio.pdf';},
    m=>{m.objetos[0].path='/privados/'+randomUUID()+'/'+randomUUID()+'.pdf';},
    m=>{m.objetos[0].path='privados/no-es-uuid/'+randomUUID()+'.pdf';},m=>{m.objetos[0].mime='text/html';},
    m=>{m.objetos.push(structuredClone(m.objetos[0]));}];
  for(const edit of edits) {
    const altered=structuredClone(manifest);edit(altered);
    await assert.rejects(restoreLocalBundle(encode(altered)),error=>{
      assert.equal(error.code,'EAA_LOCAL_BUNDLE');assert.doesNotMatch(error.message,/Dato reservado|privados|Suscriptor|Contrato/);return true;
    });
  }
  assert.deepEqual(bundle.bytes,source);assert.deepEqual(storage.entries(),before);assert.deepEqual(await counts(pool),baseline);
});

test('restauración exige igualdad DB y manifiesto, sin archivos extras, ausentes ni metadatos cambiados',async()=>{
  for(const change of [m=>m.objetos.pop(),m=>{const item=structuredClone(m.objetos[0]);item.path=item.path.replace(/\/[^/]+\.(pdf|png|jpg)$/,'/'+randomUUID()+'.'+item.path.split('.').at(-1));m.objetos.push(item);},
    m=>{m.objetos[0].path=m.objetos[0].path.replace(/\/[^/]+\.(pdf|png|jpg)$/,'/'+randomUUID()+'.'+m.objetos[0].path.split('.').at(-1));}]) {
    const changed=structuredClone(manifest);change(changed);
    await assert.rejects(restoreLocalBundle(encode(changed)),error=>error.code==='EAA_LOCAL_BUNDLE');
  }
  const invalid=structuredClone(manifest),data=Buffer.from('PDF ficticio inválido');
  const pdfEntry=invalid.objetos.find(item=>item.mime==='application/pdf');
  Object.assign(pdfEntry,{base64:data.toString('base64'),sha256:digest(data),tamano:data.length});
  await assert.rejects(restoreLocalBundle(encode(invalid)),/archivo de la copia local no es válido/);
  assert.deepEqual(await counts(pool),baseline);
});

test('límites de compresión, objetos y base interna se comprueban antes de publicar restauración',async()=>{
  await assert.rejects(restoreLocalBundle(Buffer.alloc(limits.comprimido+1)),error=>error.statusCode===413);
  await assert.rejects(restoreLocalBundle(gzipSync(Buffer.alloc(limits.expandido+1))),/límite permitido/);
  const baseBomb=structuredClone(manifest),expanded=gzipSync(Buffer.alloc(limits.baseExpandida+1));
  Object.assign(baseBomb.base,{tamano:expanded.length,sha256:digest(expanded),base64:expanded.toString('base64')});
  await assert.rejects(restoreLocalBundle(encode(baseBomb)),/base comprimida/);
  const many=structuredClone(manifest);many.objetos=Array.from({length:limits.objetos+1},()=>many.objetos[0]);
  await assert.rejects(restoreLocalBundle(encode(many)),error=>error.code==='EAA_LOCAL_BUNDLE');
  const huge=structuredClone(manifest);huge.objetos[0].tamano=limits.objeto+1;
  await assert.rejects(restoreLocalBundle(encode(huge)),error=>error.code==='EAA_LOCAL_BUNDLE');
  const total=structuredClone(manifest),padded=Buffer.concat([bytes,Buffer.alloc(limits.objeto-bytes.length,32)]);
  total.objetos=Array.from({length:4},()=>({bucket:'documentos',path:'privados/'+randomUUID()+'/'+randomUUID()+'.pdf',
    mime:'application/pdf',tamano:padded.length,sha256:digest(padded),base64:padded.toString('base64')}));
  await assert.rejects(restoreLocalBundle(encode(total)),error=>error.statusCode===413);
  assert.deepEqual(await counts(pool),baseline);
});

test('exportar requiere pool y almacenamiento locales y no publica con objetos ausentes o alterados',async()=>{
  assert.equal(isMemoryStorage(storage),true);assert.equal(isMemoryStorage({...storage}),false);
  assert.equal(isMemoryStorage(null),false);assert.equal(isMemoryStorage(undefined),false);
  await assert.rejects(exportLocalBundle({connect:pool.connect},storage),/PGlite/);
  await assert.rejects(exportLocalBundle(pool,{forBucket:storage.forBucket}),/almacenamiento en memoria/);
  await assert.rejects(exportLocalBundle(pool,createMemoryStorage()),error=>error.code==='EAA_LOCAL_BUNDLE');
  const changed=createMemoryStorage();
  for(const item of storage.entries())await changed.forBucket(item.bucket).put(item.path,item.bytes,item.mime);
  const pdf=changed.entries().find(item=>item.mime==='application/pdf');
  const different=await PDFDocument.create();different.addPage().drawText('Otro archivo ficticio');
  await changed.forBucket('documentos').put(pdf.path,Buffer.from(await different.save()),pdf.mime);
  await assert.rejects(exportLocalBundle(pool,changed),/no coinciden/);assert.deepEqual(await counts(pool),baseline);
});

test('exportar espera la transacción en curso y toma una copia coherente del commit o rollback',async()=>{
  for(const command of ['COMMIT','ROLLBACK']) {
    const edit=await pool.connect();let pending,copied=0;
    try {
      await edit.query('BEGIN');await edit.query('update marcador_bundle_local set id=$1',[command==='COMMIT'?9:11]);
      pending=exportLocalBundle({...pool,copiaLocal:async()=>{copied++;return pool.copiaLocal();}},storage);
      await edit.query('select 1');assert.equal(copied,0);await edit.query(command);
    } finally {edit.release();}
    const exported=await pending;assert.equal(copied,1);
    const restored=await restoreLocalBundle(exported.bytes);
    try {assert.deepEqual((await restored.pool.query('select * from marcador_bundle_local')).rows,[{id:9}]);}
    finally {await restored.pool.close();}
  }
  assert.deepEqual(await counts(pool),baseline);
});

test('una copia de esquema anterior se restaura tal cual, sin aplicar migraciones nuevas',async()=>{
  const old=await crearPoolLocal({hasta:0});
  let restored;
  try {
    const exported=await exportLocalBundle(old,createMemoryStorage());
    restored=await restoreLocalBundle(exported.bytes);
    assert.equal(restored.pool.migrate,undefined);assert.equal(restored.resumen.objetos,0);
    assert.deepEqual((await restored.pool.query("select to_regclass('public.personas')::text as tabla")).rows,[{tabla:null}]);
  } finally {await restored?.pool.close();await old.close();}
});

test('una referencia documental antigua se rechaza sin omitirla del paquete',async()=>{
  const isolated=await crearPoolLocal();
  try {
    await isolated.query(`insert into documentos(entidad_tipo,entidad_id,tipo_documento,storage_path)
      values('persona',$1,'otro',$2)`,[randomUUID(),'privados/'+randomUUID()+'/'+randomUUID()+'.pdf']);
    await assert.rejects(exportLocalBundle(isolated,createMemoryStorage()),/referencias documentales antiguas/);
    assert.equal((await isolated.query('select count(*)::int as n from documentos')).rows[0].n,1);
  } finally {await isolated.close();}
});

test('firmas externas sin objeto local y data URL inválidas se rechazan sin red en exportación y restauración',async()=>{
  const fetchOriginal=globalThis.fetch;let network=0;
  globalThis.fetch=async()=>{network++;throw Error('No se permite red en esta prueba');};
  try {
    for(const invalid of ['firmas/'+randomUUID()+'.png','https://ejemplo.invalid/firma.png','data:image/svg+xml;base64,AAAA','data:image/png;base64,!!!!']) {
      await pool.query('update fichas_adhesion set firma_storage_path=$2 where id=$1',[fichaId,invalid]);
      await assert.rejects(exportLocalBundle(pool,storage),error=>error.code==='EAA_LOCAL_BUNDLE'&&!error.message.includes(invalid));
      const changed=structuredClone(manifest),base=Buffer.from(await(await pool.copiaLocal()).arrayBuffer());
      Object.assign(changed.base,{tamano:base.length,sha256:digest(base),base64:base.toString('base64')});
      await assert.rejects(restoreLocalBundle(encode(changed)),error=>error.code==='EAA_LOCAL_BUNDLE');
    }
    assert.equal(network,0);
  } finally {
    await pool.query('update fichas_adhesion set firma_storage_path=$2 where id=$1',[fichaId,inlineSignature]);
    globalThis.fetch=fetchOriginal;
  }
  assert.deepEqual(await counts(pool),baseline);
});

test('lectura v1 conserva paquetes previos y v2 restaura firmas externas con metadatos explícitos sin cambiar rutas',async()=>{
  const previous=structuredClone(manifest);previous.version=1;
  const v1=await restoreLocalBundle(encode(previous));
  try {assert.equal(v1.resumen.version,1);assert.equal(v1.resumen.objetos,2);}finally{await v1.pool.close();}
  const path='firmas/'+randomUUID()+'.png',before=await counts(pool),objects=storage.entries();
  const fetchOriginal=globalThis.fetch;let network=0;globalThis.fetch=async()=>{network++;throw Error('Red prohibida');};
  try {
    await storage.forBucket('fichas').put(path,png,'image/png');
    await pool.query("update fichas_adhesion set firma_storage_path=$2,firma_bucket='fichas' where id=$1",[fichaId,path]);
    const exported=await exportLocalBundle(pool,storage),wire=decode(exported.bytes);
    assert.equal(wire.version,2);assert.equal(exported.resumen.objetos,3);
    const signature=wire.objetos.find(item=>item.bucket==='fichas');
    assert.deepEqual(signature,{bucket:'fichas',path,mime:'image/png',tamano:png.length,sha256:digest(png),base64:png.toString('base64')});
    const restored=await restoreLocalBundle(exported.bytes);
    try {
      assert.equal((await restored.pool.query('select firma_storage_path from fichas_adhesion where id=$1',[fichaId])).rows[0].firma_storage_path,path);
      const reader=require('../lib/storage').createLocalSignatureReader(restored.storage.forBucket('fichas'));
      assert.deepEqual(await reader.bytesFirma(path,{bucket:'fichas'}),png);
      assert.deepEqual(await counts(restored.pool),before);
      assert.equal(restored.pool.migrate,undefined);
      assert.doesNotMatch(JSON.stringify(restored.resumen),/firmas|sha256|base64|privados|Suscriptor/);
    }finally{await restored.pool.close();}
    const legacy=structuredClone(wire);legacy.version=1;await assert.rejects(restoreLocalBundle(encode(legacy)),error=>error.code==='EAA_LOCAL_BUNDLE');
    for(const edit of [m=>{m.objetos=m.objetos.filter(item=>item.bucket!=='fichas');},m=>{m.objetos.find(item=>item.bucket==='fichas').sha256='0'.repeat(64);},m=>{m.objetos.find(item=>item.bucket==='fichas').mime='image/jpeg';}]) {
      const altered=structuredClone(wire);edit(altered);await assert.rejects(restoreLocalBundle(encode(altered)),error=>error.code==='EAA_LOCAL_BUNDLE');
    }
    await storage.forBucket('fichas').remove(path);
    await assert.rejects(exportLocalBundle(pool,storage),error=>error.code==='EAA_LOCAL_BUNDLE');
    await storage.forBucket('fichas').put(path,Buffer.from('No es PNG'),'image/png');
    await assert.rejects(exportLocalBundle(pool,storage),error=>error.code==='EAA_LOCAL_BUNDLE');
    await assert.rejects(storage.forBucket('fichas').put(path,Buffer.alloc(limits.objeto+1),'image/png'),error=>error.statusCode===413);
    await assert.rejects(storage.forBucket('fichas').put('firmas/../firma.png',png,'image/png'));
    const reader=require('../lib/storage').createLocalSignatureReader(storage.forBucket('fichas'));
    await assert.rejects(reader.bytesFirma(path),error=>error.statusCode===502);
    await assert.rejects(reader.bytesFirma('https://ejemplo.invalid/firma.png'),error=>error.statusCode===502);
    assert.equal(network,0);
  } finally {
    await pool.query("update fichas_adhesion set firma_storage_path=$2,firma_bucket='firmas' where id=$1",[fichaId,inlineSignature]);
    await storage.forBucket('fichas').remove(path);globalThis.fetch=fetchOriginal;
  }
  assert.deepEqual(await counts(pool),before);assert.deepEqual(storage.entries(),objects);
});

test('cada referencia externa exige bucket fichas antes de deduplicar; bucket ausente o contradictorio no se reescribe',async()=>{
  const path='firmas/'+randomUUID()+'.png',originalObjects=storage.entries(),originalRows=(await pool.query('select id,firma_bucket,firma_storage_path from fichas_adhesion order by id')).rows;
  try {
    await pool.query("update fichas_adhesion set firma_storage_path=$2,firma_bucket='fichas' where id=$1",[fichaId,path]);
    await storage.forBucket('fichas').put(path,png,'image/png');
    const valid=await exportLocalBundle(pool,storage),wire=decode(valid.bytes);
    for(const mode of ['incorrecto','nulo','ausente','duplicado']) {
      const copy=await restoreLocalBundle(valid.bytes);
      try {
        if(mode==='ausente')await copy.pool.query('alter table fichas_adhesion drop column firma_bucket');
        else if(mode==='nulo'){await copy.pool.query('alter table fichas_adhesion alter column firma_bucket drop not null');await copy.pool.query('update fichas_adhesion set firma_bucket=null where id=$1',[fichaId]);}
        else if(mode==='incorrecto')await copy.pool.query("update fichas_adhesion set firma_bucket='firmas' where id=$1",[fichaId]);
        else {
          const newInscription=randomUUID();
          const person=(await copy.pool.query("insert into personas(nombre,numero_documento) values('Persona ficticia duplicada','00999444') returning id")).rows[0];
          await copy.pool.query(`insert into inscripciones select (jsonb_populate_record(null::inscripciones,to_jsonb(i)||jsonb_build_object('id',$1::text,'persona_id',$3::text,'legacy_id',null))).* from inscripciones i join fichas_adhesion f on f.inscripcion_id=i.id where f.id=$2`,[newInscription,fichaId,person.id]);
          await copy.pool.query(`insert into fichas_adhesion select (jsonb_populate_record(null::fichas_adhesion,to_jsonb(f)||jsonb_build_object('id',$1::text,'inscripcion_id',$2::text,'firma_bucket','firmas','legacy_id',null))).* from fichas_adhesion f where f.id=$3`,[randomUUID(),newInscription,fichaId]);
        }
        const before=(await copy.pool.query('select to_jsonb(f) as row from fichas_adhesion f order by id')).rows;
        await assert.rejects(exportLocalBundle(copy.pool,copy.storage),error=>error.code==='EAA_LOCAL_BUNDLE');
        const tampered=structuredClone(wire),base=Buffer.from(await(await copy.pool.copiaLocal()).arrayBuffer());
        tampered.base={tamano:base.length,sha256:digest(base),base64:base.toString('base64')};
        await assert.rejects(restoreLocalBundle(encode(tampered)),error=>error.code==='EAA_LOCAL_BUNDLE');
        assert.deepEqual((await copy.pool.query('select to_jsonb(f) as row from fichas_adhesion f order by id')).rows,before);
        assert.deepEqual(valid.bytes,encode(wire));
      }finally{await copy.pool.close();}
    }
  }finally{
    for(const row of originalRows)await pool.query('update fichas_adhesion set firma_bucket=$2,firma_storage_path=$3 where id=$1',[row.id,row.firma_bucket,row.firma_storage_path]);
    await storage.forBucket('fichas').remove(path);
  }
  assert.deepEqual((await pool.query('select id,firma_bucket,firma_storage_path from fichas_adhesion order by id')).rows,originalRows);
  assert.deepEqual(storage.entries(),originalObjects);
});
