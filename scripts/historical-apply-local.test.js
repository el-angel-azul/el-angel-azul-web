const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');
require('./helpers/sin-secretos');
process.env.NODE_ENV='test';
const localPassword=require('node:crypto').randomUUID();

async function fixture(directory,xlsx,{format='xlsx',accredited=false,document='99007001'}={}) {
  process.env.DATABASE_URL='pglite-en-memoria';
  const db=require('../lib/db');
  const accounts=require('../lib/student-accounts');
  const {crearPoolLocal}=require('./helpers/pglite-pool');
  const pool=await crearPoolLocal();
  try {
    db.__test.setPool(pool);
    const first=async(sql,params)=>(await pool.query(sql,params)).rows[0];
    const school=await first("insert into colegios(nombre) values('Colegio ficticio de importación local') returning id");
    const trip=await first(`insert into viajes(legacy_id,categoria,destino,titulo,anio,estado)
      values('viaje-historico-ficticio','estudiantil','Bariloche','Viaje ficticio de importación',2027,'activo') returning id`);
    const group=await first(`insert into grupos(legacy_id,viaje_id,colegio_id,curso,division)
      values('grupo-historico-ficticio',$1,$2,'5','A') returning id`,[trip.id,school.id]);
    const contract=await first(`insert into contratos(viaje_id,grupo_id,codigo_contrato,estado)
      values($1,$2,'70027','activo') returning id`,[trip.id,group.id]);
    const plan=await first("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan ficticio de importación',2) returning id",[contract.id]);
    const current=(await accounts.plans()).find(row=>row.id===plan.id);
    await accounts.configure(plan.id,{version:current.version,planVersion:current.planVersion,moneda:'ARS',total:'100.01',
      condiciones:'Condiciones ficticias previamente registradas para el ensayo.',cuotas:[
        {concepto:'Primera cuota ficticia',vencimiento:'2027-06-10',monto:'40',segundoVencimiento:'2027-06-20',recargoSegundo:'0'},
        {concepto:'Segunda cuota ficticia',vencimiento:'2027-07-10',monto:'60.01'}
      ]},'admin');
    const person=await first("insert into personas(nombre,apellido,numero_documento) values('Nombre ficticio','Ensayo reservado',$1) returning id",[document]);
    const passenger=await first(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado)
      values($1,$2,$3,$4,$5,'activo') returning id`,[person.id,trip.id,group.id,contract.id,plan.id]);
    const tables={
      PASAJEROS:[['contrato_codigo','pasajero_dni','pasajero_tipo_doc','grupo_codigo','viaje_codigo','total_personalizado'],
        ['70027',document,'DNI','grupo-historico-ficticio','viaje-historico-ficticio','100,01']],
      VIAJES_GRUPOS:[['grupo_codigo','viaje_codigo','total_viaje'],['grupo-historico-ficticio','viaje-historico-ficticio','100,01']],
      CUOTAS:[['contrato_codigo','pasajero_dni','cuota_numero','cuota_monto','cuota_vencimiento','cuota_estado','cuota_segundo_vencimiento','cuota_segundo_importe'],
        ['70027',document,'1','40','10/06/2027','pagada','20/06/2027','40'],
        ['70027',document,'2','60,01','10/07/2027','pagada','','']],
      PAGOS:[['contrato_codigo','pasajero_dni','pago_fecha','pago_monto','pago_medio','pago_estado','cuota_asociada','pago_imputaciones'],
        ['70027',document,'01/06/2027','10','Efectivo','anulado','2',''],
        ['70027',document,'02/06/2027','100,01','Efectivo','confirmado','',JSON.stringify([
          {cuota_numero:'1',monto:'40'},{cuota_numero:'2',monto:'60,01'}
        ])]]
    };
    let bank;
    if(accredited) {
      bank={fecha_acreditacion:'2027-06-03',cuenta:'Cuenta ficticia "ensayo" ARS',referencia:'Extracto ficticio "001"'};
      tables.PAGOS[0].push('pago_referencia','pago_fecha_acreditacion','pago_cuenta_acreditacion','pago_referencia_extracto');
      tables.PAGOS[2][4]='Transferencia';
      tables.PAGOS[2][7]=JSON.stringify([{cuota_numero:'1',monto:'40'},{cuota_numero:'2',monto:'60,01'}],null,2);
      tables.PAGOS[2].push('Comprobante ficticio "doble"\nsegunda línea','03/06/2027',bank.cuenta,bank.referencia);
    }
    const source=path.join(directory,format==='csv'?'csv-ficticios':'ficticio.'+format);
    if(format==='csv') fs.mkdirSync(source);
    const write=()=>{
      if(format==='csv') {
        for(const [name,rows] of Object.entries(tables)) {
          const separator=name==='PAGOS'?',':';';
          const csv=rows.map(row=>row.map(value=>'"'+String(value??'').replaceAll('"','""')+'"').join(separator)).join('\r\n');
          fs.writeFileSync(path.join(source,name+'.csv'),'\uFEFF'+csv);
        }
        return;
      }
      const book=xlsx.utils.book_new();
      for(const [name,rows] of Object.entries(tables)) xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet(rows),name);
      fs.writeFileSync(source,xlsx.write(book,{type:'buffer',bookType:format==='xls'?'biff8':'xlsx'}));
    };
    write();
    const backup=path.join(directory,'origen.tar.gz');
    fs.writeFileSync(backup,Buffer.from(await (await pool.copiaLocal()).arrayBuffer()));
    return {source,backup,passengerId:passenger.id,tables,write,bank,document};
  } finally {await pool.close();}
}

function sourceBytes(source) {
  if(!fs.statSync(source).isDirectory()) return fs.readFileSync(source);
  return Object.fromEntries(fs.readdirSync(source).sort().map(name=>[name,fs.readFileSync(path.join(source,name))]));
}

const execute=(source,backup,output,report)=>spawnSync(process.execPath,[path.join(__dirname,'aplicar-historicos-local.js'),
  source,'--copia',backup,'--lote','ensayo-ficticio-01','--salida',output,...(report?['--informe',report]:[])],{
  encoding:'utf8',timeout:60000
});

test('los destinos existentes se rechazan antes de leer o aplicar una fuente',async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-historico-destinos-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const output=path.join(directory,'conservar.tar.gz');
  fs.writeFileSync(output,'Contenido ficticio existente');
  const {runLocalImport}=require('./aplicar-historicos-local');
  await assert.rejects(runLocalImport({source:path.join(directory,'ausente.xlsx'),
    backup:path.join(directory,'ausente.tar.gz'),output,lote:'ensayo'},{}),/destino ya existe/);
  assert.equal(fs.readFileSync(output,'utf8'),'Contenido ficticio existente');
  const same=path.join(directory,'misma.tar.gz');
  await assert.rejects(runLocalImport({source:same,backup:same,output:same,lote:'ensayo'},{}),/destinos nuevos y distintos/);
  const csv=path.join(directory,'csv');
  const alias=path.join(directory,'alias');
  fs.mkdirSync(csv);
  fs.symlinkSync(csv,alias);
  for(const parent of [csv,alias]) {
    await assert.rejects(runLocalImport({source:csv,backup:same,
      output:path.join(parent,'salida.tar.gz'),lote:'ensayo'},{}),/destinos nuevos y distintos/);
  }
  if(process.env.EAA_XLSX_PATH) {
    const attempt=execute(csv,same,path.join(directory,'nueva.tar.gz'),path.join(alias,'informe.json'));
    assert.equal(attempt.status,1);
    assert.equal(JSON.parse(attempt.stdout).informe_guardado,false);
  }
  assert.deepEqual(fs.readdirSync(csv),[]);
});

for(const format of ['xlsx','xls','csv']) test('la CLI aplica '+format.toUpperCase()+', restaura la chequera y coteja reintentos sin modificar el origen',{
  skip:!process.env.EAA_XLSX_PATH
},async t=>{
  const xlsx=require(process.env.EAA_XLSX_PATH);
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-aplicacion-local-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const source=await fixture(directory,xlsx,{format,accredited:format==='csv',document:'00990070'});
  const original=sourceBytes(source.source),backup=fs.readFileSync(source.backup);
  const output=path.join(directory,'aplicada.tar.gz'),report=path.join(directory,'informe.json');
  const result=execute(source.source,source.backup,output,report);
  assert.equal(result.status,0,result.stdout+'\n'+result.stderr);
  assert.equal(result.stdout,fs.readFileSync(report,'utf8'));
  const published=fs.readFileSync(output);
  const publishedReport=fs.readFileSync(report);
  const summary=JSON.parse(result.stdout);
  assert.equal(summary.ok,true);
  assert.equal(summary.estado,'aplicado_local');
  assert.doesNotMatch(result.stdout,/99007001|00990070|Nombre ficticio|Ensayo reservado/);
  assert.deepEqual(sourceBytes(source.source),original);
  assert.deepEqual(fs.readFileSync(source.backup),backup);
  assert.equal(fs.statSync(output).mode&0o777,0o600);
  assert.equal(fs.statSync(report).mode&0o777,0o600);

  const {crearPoolLocal}=require('./helpers/pglite-pool');
  const pool=await crearPoolLocal({copia:new Blob([fs.readFileSync(output)])});
  let counts;
  try {
    const account=await require('../lib/student-accounts').summaryWithClient(pool,source.passengerId,'2027-06-03');
    assert.equal(account.saldo_centavos,'0');
    assert.equal(account.pagado_centavos,'10001');
    assert.deepEqual(account.cuotas.map(row=>row.imputado_centavos),['4000','6001']);
    assert.deepEqual(account.cuotas.map(row=>row.estado),['pagada','pagada']);
    assert.deepEqual(account.cuotas.map(row=>row.vencimiento),['2027-06-10','2027-07-10']);
    const pdf=await require('../lib/installment-booklet').generate({nombre:'Pasajero ficticio'},account);
    assert.ok(pdf.length>500);
    const {readHistoricalInput,readTables,contrastTables}=require('./previsualizar-historicos');
    const contrast=await contrastTables(readTables(readHistoricalInput(source.source,xlsx),xlsx),pool,{moneda:'ARS',tipoDocumento:'DNI'});
    assert.equal(contrast.contraste.estado,'sin_diferencias');
    const {rows:payments}=await pool.query('select monto_centavos::text,estado,caja_sesion_id from pagos_manuales order by fecha');
    assert.deepEqual(payments,[{monto_centavos:'1000',estado:'anulado',caja_sesion_id:null},
      {monto_centavos:'10001',estado:'confirmado',caja_sesion_id:null}]);
    if(source.bank) {
      const {rows:accreditations}=await pool.query(`select fecha_acreditacion::text,cuenta,referencia,
        moneda,monto_centavos::text from conciliaciones_transferencia`);
      assert.deepEqual(accreditations,[{...source.bank,moneda:'ARS',monto_centavos:'10001'}]);
      assert.doesNotMatch(result.stdout,/Cuenta ficticia|Extracto ficticio|Comprobante ficticio/);
    }

    require('../lib/db').__test.setPool(pool);
    const detail=await require('../lib/cash-register').studentDetail(source.passengerId);
    assert.equal(detail.pasajero.numero_documento,source.document);
    assert.equal(detail.saldo_centavos,'0');
    assert.equal(detail.sin_imputar_centavos,'0');
    assert.deepEqual(detail.creditos,[]);
    assert.deepEqual(detail.pagos.map(row=>[row.estado,row.monto_centavos]),[['confirmado','10001'],['anulado','1000']]);
    const password=localPassword;
    process.env.EAA_ADMIN_PASSWORD=password;
    process.env.EAA_POSTGRES_MIGRATION_ENABLED='true';
    const server=require('../server').createAppServer();
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    try {
      const origin='http://127.0.0.1:'+server.address().port;
      const endpoint=origin+'/api/admin/caja/pasajeros/'+source.passengerId;
      assert.equal((await fetch(endpoint)).status,401);
      const login=await fetch(origin+'/api/admin/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
        body:JSON.stringify({username:'admin',password})});
      assert.equal(login.status,200);
      const cookie=login.headers.get('set-cookie').split(';')[0];
      const response=await fetch(endpoint,{headers:{Cookie:cookie}});
      assert.equal(response.status,200);
      const body=await response.json();
      assert.equal(body.saldo_centavos,'0');
      assert.equal(body.sin_imputar_centavos,'0');
      assert.deepEqual(body.creditos,[]);
      assert.deepEqual(body.pagos.map(row=>[row.estado,row.monto_centavos]),[['confirmado','10001'],['anulado','1000']]);
      const auditEndpoint=origin+'/api/admin/auditoria?entidad=importacion_historica_local&accion=aplicar';
      assert.equal((await fetch(auditEndpoint)).status,401);
      const audit=await fetch(auditEndpoint,{headers:{Cookie:cookie}});
      assert.equal(audit.status,200);
      const events=(await audit.json()).eventos;
      assert.deepEqual(events.map(event=>event.resumen),[
        `Lote: ensayo-ficticio-01 · Cuentas: 1 · Cuotas: 2 · Cobros: 2 · Imputaciones: 3 · Acreditaciones históricas: ${source.bank ? 1 : 0} · Cobros anulados: 1`
      ]);
      const auditBody=JSON.stringify(events);
      for (const privateValue of [source.document,'Nombre ficticio','Ensayo reservado','huella']) {
        assert.ok(!auditBody.includes(privateValue),'La auditoría no debe incluir datos identificatorios ni huellas.');
      }
      if (source.bank) {
        assert.doesNotMatch(auditBody,/Cuenta ficticia|Extracto ficticio|Comprobante ficticio/);
      }
    } finally {await new Promise(resolve=>server.close(resolve));}

    counts=(await pool.query(`select (select count(*)::int from cuentas_pasajeros) as cuentas,
      (select count(*)::int from pagos_manuales) as cobros,(select count(*)::int from imputaciones_pagos) as imputaciones`)).rows[0];
  } finally {await pool.close();}

  const second=path.join(directory,'reintentada.tar.gz');
  const repeatedReport=path.join(directory,'reintento.json');
  const repeated=execute(source.source,output,second,repeatedReport);
  assert.equal(repeated.status,0,repeated.stdout+'\n'+repeated.stderr);
  assert.equal(JSON.parse(repeated.stdout).reaplicado,true);
  assert.equal(repeated.stdout,fs.readFileSync(repeatedReport,'utf8'));
  assert.equal(fs.statSync(repeatedReport).mode&0o777,0o600);
  assert.deepEqual(sourceBytes(source.source),original);
  assert.deepEqual(fs.readFileSync(source.backup),backup);
  const replayPool=await crearPoolLocal({copia:new Blob([fs.readFileSync(second)])});
  try {
    assert.deepEqual((await replayPool.query(`select (select count(*)::int from cuentas_pasajeros) as cuentas,
      (select count(*)::int from pagos_manuales) as cobros,(select count(*)::int from imputaciones_pagos) as imputaciones`)).rows[0],counts);
  } finally {await replayPool.close();}
  source.tables.PAGOS[2][2]='03/06/2027';
  source.write();
  const incompatible=path.join(directory,'incompatible.tar.gz');
  const changed=execute(source.source,output,incompatible);
  assert.equal(changed.status,1);
  assert.equal(JSON.parse(changed.stdout).ok,false);
  assert.equal(fs.existsSync(incompatible),false);
  assert.doesNotMatch(changed.stdout,/99007001|00990070|Nombre ficticio|Ensayo reservado/);
  const failedPublish=path.join(directory,'publicacion-fallida.tar.gz');
  const missingReport=path.join(directory,'directorio-ausente','resultado.json');
  const interrupted=execute(source.source,source.backup,failedPublish,missingReport);
  assert.equal(interrupted.status,1);
  assert.equal(fs.existsSync(failedPublish),false);
  assert.equal(fs.existsSync(missingReport),false);
  const interruptedReport=JSON.parse(interrupted.stdout);
  assert.equal(interruptedReport.informe_guardado,false);
  assert.ok(interruptedReport.motivo);
  assert.match(interruptedReport.error_informe,/No se pudo guardar/);
  assert.equal(interrupted.stdout.includes(directory),false);
  assert.deepEqual(fs.readFileSync(source.backup),backup);
  const collision=execute(source.source,source.backup,output,report);
  assert.equal(collision.status,1);
  assert.equal(JSON.parse(collision.stdout).informe_guardado,false);
  assert.deepEqual(fs.readFileSync(output),published);
  assert.deepEqual(fs.readFileSync(report),publishedReport);
  assert.equal(fs.readdirSync(directory).some(name=>name.startsWith('.eaa-historico-')),false);
});

test('el rechazo del segundo pasajero guarda el diagnóstico y conserva el respaldo anterior al lote',{
  skip:!process.env.EAA_XLSX_PATH
},async t=>{
  const xlsx=require(process.env.EAA_XLSX_PATH);
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-aplicacion-rechazada-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const source=await fixture(directory,xlsx);
  const originalBackup=fs.readFileSync(source.backup);
  source.tables.PASAJEROS.push(source.tables.PASAJEROS[1].map((value,index)=>index===1?'99007099':value));
  for(const name of ['CUOTAS','PAGOS']) {
    const copies=source.tables[name].slice(1).map(row=>row.map((value,index)=>index===1?'99007099':value));
    source.tables[name].push(...copies);
  }
  source.write();
  const output=path.join(directory,'rechazada.tar.gz'),report=path.join(directory,'rechazada.json');
  const rejected=execute(source.source,source.backup,output,report);
  assert.equal(rejected.status,1);
  assert.equal(JSON.parse(rejected.stdout).ok,false);
  assert.doesNotMatch(rejected.stdout,/99007099|Nombre ficticio|Ensayo reservado/);
  assert.equal(fs.existsSync(output),false);
  assert.equal(JSON.parse(rejected.stdout).informe_guardado,true);
  assert.equal(fs.readFileSync(report,'utf8'),rejected.stdout);
  assert.equal(fs.statSync(report).mode&0o777,0o600);
  const failedReport=path.join(directory,'directorio-ausente','rechazada.json');
  const unpublished=execute(source.source,source.backup,path.join(directory,'no-publicada.tar.gz'),failedReport);
  const publicationFailure=JSON.parse(unpublished.stdout);
  assert.equal(unpublished.status,1);
  assert.equal(publicationFailure.motivo,JSON.parse(rejected.stdout).motivo);
  assert.equal(publicationFailure.informe_guardado,false);
  assert.ok(publicationFailure.error_informe);
  assert.equal(fs.existsSync(failedReport),false);
  assert.equal(fs.existsSync(path.join(directory,'no-publicada.tar.gz')),false);
  assert.deepEqual(fs.readFileSync(source.backup),originalBackup);
  assert.equal(fs.readdirSync(directory).some(name=>name.startsWith('.eaa-historico-')),false);
});


test('los errores de plantilla y de copia se guardan sin publicar datos de la fuente',{
  skip:!process.env.EAA_XLSX_PATH
},async t=>{
  const xlsx=require(process.env.EAA_XLSX_PATH);
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-historico-errores-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const source=await fixture(directory,xlsx);
  const originalBackup=fs.readFileSync(source.backup);
  const privateValue='Texto ficticio reservado banco-cuenta-777';
  source.tables.PAGOS[2][7]='[{malJSON:'+privateValue+'}]';
  source.write();
  const originalSource=fs.readFileSync(source.source);
  const output=path.join(directory,'plantilla-rechazada.tar.gz'),report=path.join(directory,'plantilla-rechazada.json');
  const invalid=execute(source.source,source.backup,output,report);
  assert.equal(invalid.status,1);
  const diagnostic=JSON.parse(invalid.stdout);
  assert.equal(diagnostic.estado,'requiere_revision');
  assert.equal(diagnostic.informe_guardado,true);
  assert.ok(diagnostic.observaciones.some(row=>row.hoja==='PAGOS'&&/reparto/.test(row.motivo)));
  assert.equal(invalid.stdout,fs.readFileSync(report,'utf8'));
  assert.equal(fs.existsSync(output),false);
  assert.doesNotMatch(invalid.stdout,/Texto ficticio reservado|banco-cuenta-777|99007001/);
  assert.equal(invalid.stdout.includes(directory),false);
  assert.deepEqual(fs.readFileSync(source.source),originalSource);
  assert.deepEqual(fs.readFileSync(source.backup),originalBackup);

  source.tables.PAGOS[2][7]=JSON.stringify([{cuota_numero:'1',monto:'40'},{cuota_numero:'2',monto:'60,01'}]);
  source.write();
  const validSource=fs.readFileSync(source.source);
  const corrupt=path.join(directory,'copia-invalida.tar.gz');
  const invalidBytes=Buffer.from([0,1,2,3]);
  fs.writeFileSync(corrupt,invalidBytes);
  const corruptOutput=path.join(directory,'copia-rechazada.tar.gz'),corruptReport=path.join(directory,'copia-rechazada.json');
  const rejected=execute(source.source,corrupt,corruptOutput,corruptReport);
  assert.equal(rejected.status,1);
  assert.equal(JSON.parse(rejected.stdout).informe_guardado,true);
  assert.equal(rejected.stdout,fs.readFileSync(corruptReport,'utf8'));
  assert.equal(fs.existsSync(corruptOutput),false);
  assert.equal(rejected.stdout.includes(directory),false);
  assert.doesNotMatch(rejected.stdout,/99007001|00990070|Nombre ficticio|Ensayo reservado/);
  assert.deepEqual(fs.readFileSync(source.source),validSource);
  assert.deepEqual(fs.readFileSync(corrupt),invalidBytes);
});

test('un destino previo conserva sus bytes mientras el informe nuevo guarda el rechazo',{
  skip:!process.env.EAA_XLSX_PATH
},t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-historico-colision-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const source=path.join(directory,'fuente-ausente.xlsx'),backup=path.join(directory,'respaldo-ausente.tar.gz');
  const output=path.join(directory,'previo.tar.gz'),report=path.join(directory,'rechazo.json');
  const previous=Buffer.from('Contenido ficticio anterior');
  fs.writeFileSync(output,previous);
  const result=execute(source,backup,output,report);
  assert.equal(result.status,1);
  assert.match(JSON.parse(result.stdout).motivo,/destino ya existe/);
  assert.equal(JSON.parse(result.stdout).informe_guardado,true);
  assert.equal(fs.readFileSync(report,'utf8'),result.stdout);
  assert.deepEqual(fs.readFileSync(output),previous);
  const freshOutput=path.join(directory,'copia-nueva.tar.gz');
  const previousReport=execute(source,backup,freshOutput,report);
  assert.equal(previousReport.status,1);
  assert.equal(JSON.parse(previousReport.stdout).informe_guardado,false);
  assert.equal(fs.existsSync(freshOutput),false);
  assert.equal(fs.readFileSync(report,'utf8'),result.stdout);
  const repeated=execute(source,backup,output,report);
  const diagnostic=JSON.parse(repeated.stdout);
  assert.equal(repeated.status,1);
  assert.match(diagnostic.motivo,/destino ya existe/);
  assert.equal(diagnostic.informe_guardado,false);
  assert.ok(diagnostic.error_informe);
  assert.equal(fs.readFileSync(report,'utf8'),result.stdout);
  assert.deepEqual(fs.readFileSync(output),previous);
  const same=execute(source,backup,path.join(directory,'ausente.tar.gz'),source);
  assert.equal(same.status,1);
  assert.equal(JSON.parse(same.stdout).informe_guardado,false);
  assert.equal(fs.existsSync(source),false);
  const ambiguousReport=path.join(directory,'argumentos.json');
  const ambiguous=spawnSync(process.execPath,[path.join(__dirname,'aplicar-historicos-local.js'),source,
    '--copia',backup,'--lote','ensayo','--salida',freshOutput,'--informe',ambiguousReport,'--desconocido','valor'],{
    encoding:'utf8',timeout:30000
  });
  assert.equal(ambiguous.status,1);
  assert.equal(JSON.parse(ambiguous.stdout).ok,false);
  assert.equal(fs.existsSync(ambiguousReport),false);
  assert.equal(fs.readdirSync(directory).some(name=>name.startsWith('.eaa-historico-')),false);
});
