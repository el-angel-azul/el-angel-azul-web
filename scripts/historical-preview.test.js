const test=require('node:test');
const assert=require('node:assert/strict');
const {preview,previewRoster,previewGroupedStatement}=require('./previsualizar-historicos');

const workbook=()=>({Sheets:{
  PASAJEROS:[
    ['contrato_codigo','pasajero_dni','pasajero_tipo_doc','grupo_codigo','viaje_codigo','total_personalizado'],
    ['CON-1','12345678','DNI','GR-1','V-1','']
  ],
  VIAJES_GRUPOS:[['grupo_codigo','viaje_codigo','total_viaje'],['GR-1','V-1','100,01']],
  CUOTAS:[
    ['contrato_codigo','pasajero_dni','cuota_numero','cuota_monto','cuota_vencimiento','cuota_estado'],
    ['CON-1','12345678','1','100,01','28/02/2026','pendiente']
  ],
  PAGOS:[
    ['contrato_codigo','pasajero_dni','pago_fecha','pago_monto','pago_medio','pago_estado','cuota_asociada'],
    ['CON-1','12345678','25/02/2026','50,01','Efectivo','confirmado','1'],
    ['CON-1','12345678','26/02/2026','50','Transferencia','en_revision','1']
  ]
}});
const xlsx={utils:{sheet_to_json:sheet=>sheet.map(row=>[...row]),encode_cell:({r,c})=>`${'ABCDEFGH'[c]}${r+1}`}};

test('un importe con formato de fecha se rechaza antes de procesar los cobros',()=>{
  const input=workbook();
  input.Sheets.PAGOS.D2={t:'d',v:new Date('2026-02-25')};
  assert.throws(()=>preview(input,xlsx),error=>{
    assert.equal(error.observation.celda,'D2');
    assert.equal(error.observation.columna,'pago_monto');
    assert.match(error.message,/El importe tiene formato de fecha/);
    return true;
  });
});

test('el lector civil conserva el rechazo preciso de importes con formato fecha en XLS y XLSX',{
  skip:!process.env.EAA_XLSX_PATH
},t=>{
  const lib=require(process.env.EAA_XLSX_PATH),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
  const {readHistoricalInput}=require('./previsualizar-historicos');
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-importe-fecha-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  for(const [extension,bookType] of [['xlsx','xlsx'],['xls','biff8']]) {
    const book=lib.utils.book_new();
    for(const [name,rows] of Object.entries(workbook().Sheets))lib.utils.book_append_sheet(book,lib.utils.aoa_to_sheet(rows),name);
    book.Sheets.PAGOS.D2={t:'n',v:80,z:'yyyy-mm-dd'};
    const file=path.join(directory,'fuente.'+extension);fs.writeFileSync(file,lib.write(book,{type:'buffer',bookType}));
    const original=fs.readFileSync(file);
    assert.throws(()=>preview(readHistoricalInput(file,lib),lib),error=>{
      assert.equal(error.observation.celda,'D2');assert.equal(error.observation.columna,'pago_monto');
      assert.match(error.message,/El importe tiene formato de fecha/);return true;
    });
    assert.deepEqual(fs.readFileSync(file),original);
  }
});

test('la acreditación histórica admite fecha heredada y exige cuenta y extracto completos cuando se informan',()=>{
  const input=workbook();
  input.Sheets.PAGOS[0].push('pago_fecha_acreditacion','pago_cuenta_acreditacion','pago_referencia_extracto');
  input.Sheets.PAGOS[2].push('2026-02-26','Cuenta reservada de prueba','Extracto reservado de prueba');
  assert.equal(preview(input,xlsx).estado,'previsualizado');
  const transfer=input.Sheets.PAGOS[2];
  for(const patch of [
    {7:''},{8:''},{9:''},{8:'x'},{9:'x'.repeat(121)},{4:'Efectivo'},{7:'2026-02-30'}
  ]) {
    const modified=structuredClone(input);
    Object.assign(modified.Sheets.PAGOS[2],patch);
    const report=preview(modified,xlsx);
    assert.ok(report.observaciones.some(row=>row.hoja==='PAGOS'&&row.fila===3&&/acreditación/.test(row.motivo)));
    assert.doesNotMatch(JSON.stringify(report),/Cuenta reservada|Extracto reservado/);
  }
  transfer[8]='';transfer[9]='';
  assert.equal(preview(input,xlsx).estado,'previsualizado');
});

test('el estado grupal coteja sumas, prefijo y duplicados sin devolver datos de pasajeros',()=>{
  const rows=[
    ['Contrato|Numero','Contrato|PAX|Apellido y Nombre','Contrato|Importe','Montos|Pagos','Montos|Deuda Total','Vencidas|Deuda'],
    ['','',0,0,0,0],
    ['51826-01','Identidad ficticia',100,25,75,20],
    ['51826-02','Identidad ficticia',80,35,40,-41],
    ['51826-01','Identidad ficticia',100,25,75,20],
    ['99999-04','Identidad ficticia',80,0,80,0]
  ];
  const report=previewGroupedStatement({SheetNames:['Cuenta'],Sheets:{Cuenta:rows}},xlsx,'51826');
  assert.equal(report.estado,'requiere_revision');
  assert.equal(report.filas_con_importes,2);
  assert.deepEqual(report.totales_centavos,{contratado:'18000',pagado:'6000',deuda:'11500',vencido:'-2100'});
  assert.deepEqual(report.vencimientos_centavos,{positivos:'2000',negativos_absolutos:'4100'});
  assert.deepEqual(report.observaciones.map(row=>row.fila),[4,5,6,2]);
  assert.doesNotMatch(JSON.stringify(report),/Identidad ficticia|51826-01|99999-04/);
});

test('el estado grupal rechaza resultados de fórmulas y errores aunque la fila parezca vacía',()=>{
  const rows=[
    ['Contrato|Numero','Contrato|Importe','Montos|Pagos','Montos|Deuda Total','Vencidas|Deuda'],
    ['',100,25,75,20],
    ['51826-01',100,25,75,20],
    []
  ];
  const book={SheetNames:['Cuenta'],Sheets:{Cuenta:rows}};
  for(const [cell,metadata,column,row] of [
    ['B3',{t:'n',v:100,f:'SUM(B1:B2)'},'Contrato|Importe',3],
    ['D2',{t:'e',v:7},'Montos|Deuda Total',2],
    ['B4',{t:'n',F:'B4:B4'},'Contrato|Importe',4]
  ]) {
    rows[cell]=metadata;
    assert.throws(()=>previewGroupedStatement(book,xlsx,'51826'),error=>{
      assert.deepEqual(error.observation,{hoja:'Cuenta',fila:row,celda:cell,columna:column,
        motivo:`Cuenta: revisá la celda ${cell} (${column}). Se requiere un valor fijo sin errores.`});
      return true;
    });
    delete rows[cell];
  }
  assert.equal(previewGroupedStatement(book,xlsx,'51826').estado,'previsualizado');
});

test('el diagnóstico del estado grupal identifica errores de XLS y XLSX sin publicar datos personales',{
  skip:!process.env.EAA_XLSX_PATH
},t=>{
  const fs=require('node:fs');
  const os=require('node:os');
  const path=require('node:path');
  const {spawnSync}=require('node:child_process');
  const lib=require(process.env.EAA_XLSX_PATH);
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-estado-formula-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  for(const [extension,bookType] of [['xlsx','xlsx'],['xls','biff8']]) {
    const book=lib.utils.book_new();
    const sheet=lib.utils.aoa_to_sheet([
      ['Contrato|Numero','Contrato|PAX|Apellido y Nombre','Contrato|Importe','Montos|Pagos','Montos|Deuda Total','Vencidas|Deuda'],
      ['', '', 100, 20, 80, 30],
      ['51826-01','Identidad ficticia reservada',100,20,80,30]
    ]);
    sheet.E3={t:'e',v:7};
    lib.utils.book_append_sheet(book,sheet,'Cuenta');
    const source=path.join(directory,'cuenta.'+extension);
    const output=path.join(directory,extension+'.json');
    fs.writeFileSync(source,lib.write(book,{type:'buffer',bookType}));
    const original=fs.readFileSync(source);
    const run=spawnSync(process.execPath,[path.join(__dirname,'previsualizar-historicos.js'),source,
      '--estado-grupal','51826','--informe',output],{encoding:'utf8',timeout:30000});
    assert.equal(run.status,1,run.stderr);
    const report=JSON.parse(fs.readFileSync(output,'utf8'));
    assert.equal(report.estado,'entrada_invalida');
    assert.deepEqual(report.observaciones.map(({hoja,fila,celda,columna})=>({hoja,fila,celda,columna})),[
      {hoja:'Cuenta',fila:3,celda:'E3',columna:'Montos|Deuda Total'}
    ]);
    assert.doesNotMatch(run.stdout,/Identidad ficticia reservada|51826-01/);
    assert.deepEqual(fs.readFileSync(source),original);

    sheet.E3={t:'n',v:80,z:'yyyy-mm-dd'};
    fs.writeFileSync(source,lib.write(book,{type:'buffer',bookType}));
    const datedSource=fs.readFileSync(source);
    const datedOutput=path.join(directory,extension+'-fecha.json');
    const datedRun=spawnSync(process.execPath,[path.join(__dirname,'previsualizar-historicos.js'),source,
      '--estado-grupal','51826','--informe',datedOutput],{encoding:'utf8',timeout:30000});
    assert.equal(datedRun.status,1,datedRun.stderr);
    assert.match(datedRun.stderr,/E3.*El importe tiene formato de fecha/);
    assert.equal(JSON.parse(fs.readFileSync(datedOutput,'utf8')).estado,'entrada_invalida');
    assert.deepEqual(fs.readFileSync(source),datedSource);
  }
});

test('la CLI conserva las filas del estado grupal y guarda únicamente el diagnóstico agregado', {
  skip:!process.env.EAA_XLSX_PATH
},t=>{
  const fs=require('node:fs');
  const os=require('node:os');
  const path=require('node:path');
  const {spawnSync}=require('node:child_process');
  const lib=require(process.env.EAA_XLSX_PATH);
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-estado-grupal-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const source=path.join(directory,'cuenta.xlsx');
  const output=path.join(directory,'informe.json');
  const workbook=lib.utils.book_new();
  lib.utils.book_append_sheet(workbook,lib.utils.aoa_to_sheet([
    ['Contrato|Numero','Contrato|PAX|Apellido y Nombre','Contrato|Importe','Montos|Pagos','Montos|Deuda Total','Vencidas|Deuda'],
    ['', '', 0, 0, 0, 0],
    [],
    ['51826-01','Pasajero ficticio reservado',100,20,80,30],
    ['51826-02','Pasajero ficticio reservado',100,40,60,-10]
  ]),'Cuenta');
  lib.writeFile(workbook,source);
  const original=fs.readFileSync(source);
  const cli=path.join(__dirname,'previsualizar-historicos.js');
  const run=spawnSync(process.execPath,[cli,source,'--estado-grupal','51826','--informe',output],{
    encoding:'utf8',timeout:30000
  });
  assert.equal(run.status,1,run.stderr);
  const saved=fs.readFileSync(output,'utf8');
  assert.equal(saved,run.stdout);
  const report=JSON.parse(saved);
  assert.equal(report.filas_con_importes,2);
  assert.equal(report.totales_centavos.vencido,'2000');
  assert.deepEqual(report.vencimientos_centavos,{positivos:'3000',negativos_absolutos:'1000'});
  assert.deepEqual(report.observaciones.map(row=>row.fila),[2]);
  assert.doesNotMatch(saved,/Pasajero ficticio reservado|51826-0[12]/);
  assert.deepEqual(fs.readFileSync(source),original);
});

test('la plantilla vacía se distingue de una previsualización con cuentas',()=>{
  const input=workbook();
  for(const sheet of Object.values(input.Sheets)) sheet.splice(1);
  assert.equal(preview(input,xlsx).estado,'sin_datos');
  input.Sheets.VIAJES_GRUPOS.push(workbook().Sheets.VIAJES_GRUPOS[1]);
  assert.equal(preview(input,xlsx).estado,'requiere_revision');
  input.Sheets.PAGOS.push(workbook().Sheets.PAGOS[1]);
  assert.equal(preview(input,xlsx).estado,'requiere_revision');
  assert.equal(preview(workbook(),xlsx).estado,'previsualizado');
});

test('la numeración histórica permite un cliente en varios contratos y detecta asignaciones incompatibles',()=>{
  const input=workbook();
  const [headers,first]=input.Sheets.PASAJEROS;
  headers.push('contrato_individual','numero_cliente');
  first.push('CON-1-01','00021');
  const second=['CON-2','12345678','dni','GR-1','V-1','','CON-2-01','00021'];
  input.Sheets.PASAJEROS.push(second);
  input.Sheets.CUOTAS.push(['CON-2','12345678','1','100,01','28/02/2026','pendiente']);
  assert.equal(preview(input,xlsx).estado,'previsualizado');
  second[7]='00022';
  assert.deepEqual(preview(input,xlsx).observaciones.map(row=>[row.fila,row.motivo]),[
    [2,'Una persona tiene más de un número de cliente'],
    [3,'Una persona tiene más de un número de cliente']
  ]);
  second[1]='23456789';
  input.Sheets.CUOTAS[2][1]=second[1];
  second[6]=first[6];
  second[7]=first[7];
  const report=preview(input,xlsx);
  assert.equal(report.estado,'requiere_revision');
  assert.deepEqual(report.observaciones.map(row=>row.fila),[2,2,3,3]);
  assert.equal(report.observaciones.filter(row=>row.motivo.startsWith('Contrato individual')).length,2);
  assert.equal(report.observaciones.filter(row=>row.motivo.startsWith('Número de cliente')).length,2);
  assert.ok(!JSON.stringify(report).includes('00021'));
});

test('la previsualización detecta un contrato asociado a dos grupos',()=>{
  const input=workbook();
  input.Sheets.VIAJES_GRUPOS.push(['GR-2','V-1','100,01']);
  input.Sheets.PASAJEROS.push(['CON-1','23456789','DNI','GR-2','V-1','']);
  input.Sheets.CUOTAS.push(['CON-1','23456789','1','100,01','28/02/2026','pendiente']);
  const report=preview(input,xlsx);
  assert.equal(report.estado,'requiere_revision');
  assert.deepEqual(report.observaciones,[2,3].map(fila=>({
    hoja:'PASAJEROS',fila,motivo:'Contrato grupal asociado a más de un viaje o grupo'
  })));
  input.Sheets.PASAJEROS[2][3]='GR-1';
  assert.equal(preview(input,xlsx).estado,'previsualizado');
});

test('la previsualización detecta fórmulas y errores con su celda exacta',()=>{
  const input=workbook();
  input.Sheets.PAGOS.D2={t:'n',v:50.01,f:'A1'};
  assert.throws(()=>preview(input,xlsx),/PAGOS: revisá la celda D2 \(pago_monto\)/);
  delete input.Sheets.PAGOS.D2;
  input.Sheets.CUOTAS.E2={t:'e',v:7};
  assert.throws(()=>preview(input,xlsx),/CUOTAS: revisá la celda E2 \(cuota_vencimiento\)/);
  delete input.Sheets.CUOTAS.E2;
  const [headers,installment]=input.Sheets.CUOTAS;
  headers.push('cuota_segundo_vencimiento');
  assert.throws(()=>preview(input,xlsx),/CUOTAS:.*cuota_segundo_importe/);
  headers.push('cuota_segundo_importe');
  installment.push('28/02/2026','100,01');
  assert.ok(preview(input,xlsx).observaciones.some(row=>
    row.hoja==='CUOTAS'&&row.fila===2&&row.motivo==='Segundo vencimiento o importe inválido'));
  installment[6]='01/03/2026';
  assert.deepEqual(preview(input,xlsx).observaciones,[]);
  input.Sheets.CUOTAS.H2={t:'n',v:100.01,f:'D2'};
  assert.throws(()=>preview(input,xlsx),/CUOTAS: revisá la celda H2 \(cuota_segundo_importe\)/);
});

test('dos grafías del mismo medio se revisan como posible cobro duplicado',()=>{
  const input=workbook();
  const row=input.Sheets.PAGOS[1];
  row[4]='Mercado Pago';
  input.Sheets.PAGOS.push(row.map((value,index)=>index===4?'mercado_pago':value));
  const report=preview(input,xlsx);
  assert.equal(report.estado,'requiere_revision');
  assert.equal(report.cuentas[0].cobrado_centavos,'0');
  assert.ok(report.observaciones.some(row=>row.hoja==='PAGOS'&&/duplicad/i.test(row.motivo)));
});

test('el reparto explícito valida cuotas, centavos y remanentes sin inferir imputaciones',()=>{
  const input=workbook();
  input.Sheets.CUOTAS.splice(1,1,
    ['CON-1','12345678','1','40,00','28/02/2026','pagada'],
    ['CON-1','12345678','2','60,01','28/03/2026','pagada']);
  input.Sheets.PAGOS[0].push('pago_imputaciones');
  const reparto=[{cuota_numero:'1',monto:'40,00'},{cuota_numero:'2',monto:'60,01'}];
  const payment=['CON-1','12345678','25/02/2026','100,01','Efectivo','confirmado','',JSON.stringify(reparto)];
  input.Sheets.PAGOS.splice(1,2,payment);
  assert.equal(preview(input,xlsx).estado,'previsualizado');
  const invalid=[
    '{}','null','[null]','[[]]',
    JSON.stringify([{cuota_numero:'1',monto:40}]),
    JSON.stringify([{cuota_numero:'1',monto:'40,001'}]),
    JSON.stringify([{cuota_numero:'0',monto:'1'}]),
    JSON.stringify([{cuota_numero:'1',monto:'0'}]),
    JSON.stringify([{cuota_numero:'1',monto:'-1'}]),
    JSON.stringify([{cuota_numero:'1',monto:'100,02'}]),
    JSON.stringify([{cuota_numero:'1',monto:'1',revision_anterior:'0'}]),
    JSON.stringify([{cuota_numero:'1',monto:'1',campo_extra:'valor'}]),
    JSON.stringify([reparto[0],reparto[0]]),
    JSON.stringify(Array.from({length:1001},(_,index)=>({cuota_numero:String(index+1),monto:'0,01'}))),
    'x'.repeat(100001)
  ];
  for(const value of invalid) {
    payment[7]=value;
    const report=preview(input,xlsx);
    assert.equal(report.estado,'requiere_revision');
    assert.ok(report.observaciones.some(row=>row.hoja==='PAGOS'&&/reparto/.test(row.motivo)));
  }
  payment[7]=JSON.stringify(reparto);
  payment[6]='1';
  assert.ok(preview(input,xlsx).observaciones.some(row=>/reparto/.test(row.motivo)));
  payment[6]='';
  payment[7]=JSON.stringify([{cuota_numero:'1',monto:'40,00'}]);
  input.Sheets.CUOTAS[2][5]='pendiente';
  assert.equal(preview(input,xlsx).estado,'previsualizado');
  payment[7]=JSON.stringify([{cuota_numero:'3',monto:'40,00'}]);
  assert.ok(preview(input,xlsx).observaciones.some(row=>/cuota inexistente/.test(row.motivo)));
});

test('la previsualización concilia importes exactos y excluye cobros en revisión',()=>{
  const report=preview(workbook(),xlsx);
  assert.deepEqual(report.cuentas,[{fila:2,total_centavos:'10001',cuotas_centavos:'10001',
    cobrado_centavos:'5001',saldo_centavos:'5000'}]);
  assert.deepEqual(report.observaciones,[]);
  assert.doesNotMatch(JSON.stringify(report),/12345678/);
});

test('la previsualización admite celdas numéricas y fechas de Excel',()=>{
  const input=workbook();
  input.Sheets.VIAJES_GRUPOS[1][2]=1000.01;
  input.Sheets.CUOTAS[1].splice(2,3,1,1000.01,new Date('2026-02-28T00:00:00Z'));
  input.Sheets.PAGOS[1].splice(2,2,new Date('2026-02-25T00:00:00Z'),500.01);
  const report=preview(input,xlsx);
  assert.equal(report.cuentas[0].saldo_centavos,'50000');
  assert.deepEqual(report.observaciones,[]);
});

test('XLS y XLSX conservan el día civil de ambos calendarios al cotejar desde CLI en husos distintos',{
  skip:!process.env.EAA_XLSX_PATH
},async t=>{
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
  const {spawnSync}=require('node:child_process');
  const {createHash}=require('node:crypto');
  const lib=require(process.env.EAA_XLSX_PATH);
  const historical=require('./previsualizar-historicos');
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-calendarios-cli-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const pool=await require('./helpers/pglite-pool').crearPoolLocal();
  try {
    const fixture=await require('./helpers/local-import-fixture').seedLocalImportTarget(pool);
    const bookFor=()=>{
      const book=lib.utils.book_new();
      for(const [name,rows] of Object.entries(fixture.tables)) lib.utils.book_append_sheet(book,lib.utils.aoa_to_sheet(rows),name);
      return book;
    };
    const tables=historical.readTables(bookFor(),lib);
    const huella=createHash('sha256').update(JSON.stringify(tables)).digest('hex');
    await require('./helpers/aplicar-historicos-db').applyHistoricalTables(pool,tables,{lote:'fechas-ficticias',huella});
    const backup=path.join(directory,'copia.tar.gz');
    const originalBackup=Buffer.from(await(await pool.copiaLocal()).arrayBuffer());
    fs.writeFileSync(backup,originalBackup);
    const dates=[['CUOTAS','E2','2027-06-10'],['CUOTAS','G2','2027-06-20'],
      ['CUOTAS','E3','2027-07-10'],['PAGOS','C2','2027-06-01'],['PAGOS','C3','2027-06-02']];
    for(const [extension,bookType] of [['xlsx','xlsx'],['xls','biff8']]) {
      for(const system of [1900,1904]) {
        const book=bookFor();
        book.Workbook={WBProps:{date1904:system===1904}};
        for(const [sheet,address,day] of dates) {
          const serial=(Date.parse(day+'T00:00:00.000Z')-Date.UTC(1899,11,30))/86400000-(system===1904?1462:0);
          book.Sheets[sheet][address]={t:'n',v:serial,z:'dd/mm/yyyy'};
        }
        book.Sheets.PASAJEROS.B2={t:'n',v:990070,z:'00000000'};
        const file=path.join(directory,'calendario-'+system+'.'+extension);
        fs.writeFileSync(file,lib.write(book,{type:'buffer',bookType}));
        const original=fs.readFileSync(file);
        const decoded=historical.readHistoricalInput(file,lib);
        assert.equal(decoded.Sheets.PASAJEROS.B2.w,'00990070');
        assert.equal(decoded.Sheets.PASAJEROS.B2.t,'n');
        for(const [sheet,address,day] of dates) assert.equal(decoded.Sheets[sheet][address].v,day);
        for(const zone of ['UTC','Asia/Tokyo']) {
          const report=path.join(directory,extension+'-'+system+'-'+zone.replace('/','-')+'.json');
          const run=spawnSync(process.execPath,[path.join(__dirname,'previsualizar-historicos.js'),file,
            '--comparar-copia',backup,'--informe',report],{encoding:'utf8',timeout:30000,env:{...process.env,TZ:zone}});
          assert.equal(run.status,0,run.stderr);
          assert.equal(run.stdout,fs.readFileSync(report,'utf8'));
          const result=JSON.parse(run.stdout);
          assert.equal(result.estado,'previsualizado',extension+' '+system+' '+zone);
          assert.equal(result.contraste.estado,'sin_diferencias',extension+' '+system+' '+zone);
          assert.deepEqual(result.contraste.resultados[0].cronograma,{estado:'coincide'});
          assert.deepEqual(result.contraste.resultados[0].cobros,{estado:'coincide'});
          assert.doesNotMatch(run.stdout,/00990070|Ensayo reservado/);
          assert.equal(fs.readFileSync(file).equals(original),true);
          assert.equal(fs.readFileSync(backup).equals(originalBackup),true);
        }
      }
    }

    const formula=bookFor();
    lib.utils.sheet_set_array_formula(formula.Sheets.CUOTAS,'E2:E3','DATE(2027,6,10)');
    formula.Sheets.CUOTAS.E2.v=46548;formula.Sheets.CUOTAS.E2.z='dd/mm/yyyy';
    const formulaFile=path.join(directory,'formula.xlsx');
    fs.writeFileSync(formulaFile,lib.write(formula,{type:'buffer',bookType:'xlsx'}));
    const decoded=historical.readHistoricalInput(formulaFile,lib);
    assert.equal(decoded.Sheets.CUOTAS.E2.f,'DATE(2027,6,10)');
    assert.equal(decoded.Sheets.CUOTAS.E2.F,'E2:E3');
    assert.throws(()=>historical.preview(decoded,lib),/CUOTAS: revisá la celda E2/);
    const invalid=bookFor();
    invalid.Sheets.CUOTAS.E2={t:'n',v:60,z:'dd/mm/yyyy'};
    const invalidFile=path.join(directory,'fecha-invalida.xlsx');
    fs.writeFileSync(invalidFile,lib.write(invalid,{type:'buffer',bookType:'xlsx'}));
    assert.throws(()=>historical.readHistoricalInput(invalidFile,lib),error=>{
      assert.equal(error.observation.celda,'E2');assert.equal(error.observation.fila,2);return true;
    });
  } finally {await pool.close();}
});

test('duplicados, vínculos inválidos y diferencias se señalan en su hoja y fila',()=>{
  const input=workbook();
  input.Sheets.PAGOS.push([...input.Sheets.PAGOS[1]],['CON-2','12345678','25/02/2026','20','Efectivo','confirmado','1']);
  input.Sheets.CUOTAS[1][4]='30/02/2026';
  const report=preview(input,xlsx);
  assert.equal(report.cuentas[0].cobrado_centavos,'0');
  for(const [hoja,fila,message] of [
    ['PASAJEROS',2,/suma de cuotas/],['CUOTAS',2,/inválido/],['PAGOS',2,/duplicado/],
    ['PAGOS',4,/duplicado/],['PAGOS',5,/sin pasajero/]
  ]) assert.ok(report.observaciones.some(row=>row.hoja===hoja&&row.fila===fila&&message.test(row.motivo)));
});

test('el contraste coteja un cobro repartido, su anulación y el formato anterior de una cuota',async()=>{
  require('./helpers/sin-secretos');
  Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria'});
  const db=require('../lib/db');
  const ledger=require('../lib/payments-ledger');
  const accounts=require('../lib/student-accounts');
  const {randomUUID}=require('node:crypto');
  const {contrastar}=require('./previsualizar-historicos');
  const pool=await require('./helpers/pglite-pool').crearPoolLocal();
  try {
    db.__test.setPool(pool);
    await require('./helpers/demo-estudiantil').seedStudentDemo(pool);
    const {rows:[pax]}=await pool.query(`select p.id from pasajeros p join personas pe on pe.id=p.persona_id
      where pe.numero_documento='45996701'`);
    const input=workbook();
    input.Sheets.PASAJEROS[1]=['66727','45996701','DNI','demo-vcp-grupo','demo-vcp','1350000'];
    input.Sheets.VIAJES_GRUPOS[1]=['demo-vcp-grupo','demo-vcp','1350000'];
    input.Sheets.CUOTAS[0].push('cuota_segundo_vencimiento','cuota_segundo_importe');
    input.Sheets.CUOTAS.splice(1,1,
      ['66727','45996701','1','675000','10/07/2027','pagada','20/07/2027','695000'],
      ['66727','45996701','2','675000','10/08/2027','pendiente','20/08/2027','695000']);
    const original=['66727','45996701','10/07/2027','675000','Efectivo','confirmado','1'];
    input.Sheets.PAGOS.splice(1,2,original);
    const check=()=>contrastar(input,xlsx,pool,{moneda:'ARS',tipoDocumento:'DNI'});
    assert.equal((await check()).contraste.estado,'sin_diferencias');
    const payment=(await ledger.list()).find(row=>row.pasajero_id===pax.id);
    await ledger.annul(payment.id,{motivo:'Anulación ficticia para comprobar reparto',version:payment._version},'admin');
    original[5]='anulado';
    input.Sheets.CUOTAS[1][5]='pendiente';
    input.Sheets.PAGOS[0].push('pago_imputaciones');
    const reparto=[{cuota_numero:'1',monto:'40,00'},{cuota_numero:'2',monto:'60,01'}];
    const split=['66727','45996701','11/07/2027','100,01','Efectivo','confirmado','',JSON.stringify(reparto)];
    input.Sheets.PAGOS.push(split);
    const {pago}=await ledger.create({id:randomUUID(),pasajeroId:pax.id,fecha:'2027-07-11',monto:'100.01',
      medio:'efectivo',concepto:'Reparto ficticio',referencia:''},'admin');
    const {cuotas}=await accounts.summary(pax.id);
    await accounts.allocate({id:randomUUID(),pagoId:pago.id,cuotaId:cuotas[0].id,monto:'40'},'admin');
    await accounts.allocate({id:randomUUID(),pagoId:pago.id,cuotaId:cuotas[1].id,monto:'60.01'},'admin');
    assert.equal((await check()).contraste.estado,'sin_diferencias');
    split[7]=JSON.stringify([...reparto].reverse());
    assert.equal((await check()).contraste.estado,'sin_diferencias');
    split[7]=JSON.stringify([{cuota_numero:'1',monto:'39,99'},reparto[1]]);
    const changed=await check();
    assert.equal(changed.contraste.estado,'requiere_revision');
    assert.equal(changed.contraste.resultados[0].cobros.diferencias[0].estado,'imputacion_distinta');
    assert.doesNotMatch(JSON.stringify(changed),/45996701/);
    split[7]=JSON.stringify(reparto);
    const saved=(await ledger.list()).find(row=>row.id===pago.id);
    await ledger.annul(pago.id,{motivo:'Anulación ficticia del reparto',version:saved._version},'admin');
    split[5]='anulado';
    assert.equal((await check()).contraste.estado,'sin_diferencias');
    assert.equal((await check()).cuentas[0].cobrado_centavos,'0');
  } finally {await pool.close();}
});

test('el contraste separa totales coincidentes, distintos y contratos ausentes en PGlite',async()=>{
  require('./helpers/sin-secretos');
  Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria'});
  const db=require('../lib/db');
  const pool=await require('./helpers/pglite-pool').crearPoolLocal();
  try {
    db.__test.setPool(pool);
    await require('./helpers/demo-estudiantil').seedStudentDemo(pool);
    const {contrastar,contrastRoster}=require('./previsualizar-historicos');
    const roster=await contrastRoster([
      ['Contrato','Pasajero|Tipo Doc.','Pasajero|Documento'],
      ['66727-01','DNI','45996701'],['66727-99','DNI','45996702'],['66727-04','DNI','45999998']
    ],'66727',pool);
    assert.deepEqual(roster.contraste,{contrato:'encontrado',coincidentes:1,observados:2,omitidos_en_padron:1});
    assert.deepEqual(roster.observaciones.map(issue=>issue.fila),[3,4]);
    assert.doesNotMatch(JSON.stringify(roster),/45996701|45999998|66727-99/);
    const input=workbook();
    const original=input.Sheets.PASAJEROS[1];
    original[0]='66727';
    original[1]='45996701';
    original[3]='demo-vcp-grupo';
    original[4]='demo-vcp';
    original[5]='1350000';
    input.Sheets.VIAJES_GRUPOS.push(['demo-vcp-grupo','demo-vcp','1350000']);
    input.Sheets.PASAJEROS.push(['SIN-CONTRATO','12345678','DNI','GR-1','V-1','100']);
    input.Sheets.CUOTAS.push(['SIN-CONTRATO','12345678','1','100','30/08/2027','pendiente']);
    input.Sheets.CUOTAS[1]=['66727','45996701','1','675000','10/07/2027','pagada'];
    input.Sheets.CUOTAS.push(['66727','45996701','2','675000','10/08/2027','pendiente']);
    input.Sheets.PAGOS.splice(1,2,['66727','45996701','10/07/2027','675000','Efectivo','confirmado','1']);
    const check=()=>contrastar(input,xlsx,pool,{moneda:'ARS',tipoDocumento:'DNI'});
    const legacy=(await check()).contraste.resultados[0];
    assert.equal(legacy.cronograma.estado,'distinto');
    assert.ok(legacy.cronograma.diferencias.every(row=>row.estado==='segundo_vencimiento_no_informado'));
    const installments=input.Sheets.CUOTAS;
    installments[0].push('cuota_segundo_vencimiento','cuota_segundo_importe');
    installments[1].push('20/07/2027','695000');
    installments[3].push('20/08/2027','695000');
    const {contraste}=await check();
    assert.deepEqual(contraste.resumen,{
      filas_pasajeros:2,cuentas_conciliadas:1,cuentas_a_revisar:1,filas_sin_cuenta_comparable:0
    });

    assert.deepEqual(contraste.resultados,[
      {fila:2,estado:'totales_coinciden',cronograma:{estado:'coincide'},cobros:{estado:'coincide'},vinculo:{estado:'coincide'}},{fila:3,estado:'contrato_sin_coincidencia'}
    ]);
    assert.equal(contraste.estado,'requiere_revision');
    const absentPassenger=input.Sheets.PASAJEROS.pop();
    const absentInstallment=installments.splice(2,1)[0];
    assert.equal((await check()).contraste.estado,'sin_diferencias');
    original[3]='GR-1';
    original[4]='V-1';
    const wrongGroup=await check();
    assert.equal(wrongGroup.contraste.estado,'requiere_revision');
    assert.equal(wrongGroup.contraste.resultados[0].estado,'totales_coinciden');
    assert.deepEqual(wrongGroup.contraste.resultados[0].vinculo,{estado:'distinto',campos:['grupo_codigo','viaje_codigo']});
    original[3]='demo-vcp-grupo';
    original[4]='demo-vcp';
    const {rows:[demoGroup]}=await pool.query("update grupos set legacy_id=null where legacy_id='demo-vcp-grupo' returning id");
    assert.deepEqual((await check()).contraste.resultados[0].vinculo,{estado:'sin_referencia',campos:['grupo_codigo']});
    input.Sheets.VIAJES_GRUPOS[2][0]=original[3]=demoGroup.id;
    assert.equal((await check()).contraste.estado,'sin_diferencias');
    const passengerHeaders=input.Sheets.PASAJEROS[0];
    passengerHeaders.push('contrato_individual','numero_cliente');
    original.push('66727-01','43187');
    const annulled=['66727','45996701','11/07/2027','35','Efectivo','anulado','2'];
    const ledger=require('../lib/payments-ledger');
    const cash=require('../lib/cash-register');
    const {randomUUID}=require('node:crypto');
    const cashSession=await cash.open({id:randomUUID(),inicial:{ARS:'50'}},'agente4');
    const {rows:[person]}=await pool.query(`select p.id from pasajeros p join personas pe on pe.id=p.persona_id
      where pe.numero_documento='45996701'`);
    const reversal={id:randomUUID(),pasajero_id:person.id};
    await ledger.create({id:reversal.id,pasajeroId:person.id,fecha:'2027-07-11',monto:'1',moneda:'USD',
      cajaSesionId:cashSession.id,cotizacion:'35',cotizacionConfirmada:true,medio:'efectivo',
      concepto:'Cobro ficticio por anular',referencia:'REV-PRUEBA-123'},'admin');
    const accounts=require('../lib/student-accounts');
    const {cuotas:originalInstallments}=await accounts.summary(reversal.pasajero_id);
    await accounts.allocate({id:require('node:crypto').randomUUID(),pagoId:reversal.id,
      cuotaId:originalInstallments[1].id,monto:'35'},'admin');
    const reversalDetail=(await ledger.list()).find(row=>row.id===reversal.id);
    await ledger.annul(reversal.id,{motivo:'Prueba de conciliación',version:reversalDetail._version},'admin');
    input.Sheets.PAGOS.push(annulled);
    assert.equal((await check()).contraste.resultados[0].cobros.estado,'coincide');
    annulled[5]='confirmado';
    assert.deepEqual((await check()).contraste.resultados[0].cobros.diferencias,[{
      fila:3,estado:'estado_del_cobro_distinto',estado_archivo:'confirmado',estado_base:'anulado'
    }]);
    annulled[5]='anulado';
    input.Sheets.PAGOS.pop();
    assert.deepEqual((await check()).contraste.resultados[0].cobros.diferencias,[{
      estado:'cobro_sin_coincidencia_en_archivo',fecha_base:'2027-07-11',monto_base_centavos:'3500',
      medio_base:'efectivo',estado_base:'anulado',cantidad:1
    }]);
    input.Sheets.PAGOS.push(annulled);
    input.Sheets.PAGOS[0].push('pago_referencia');
    annulled.push('REF-INCORRECTA');
    const wrongReference=await check();
    assert.deepEqual(wrongReference.contraste.resultados[0].cobros.diferencias,[
      {fila:3,estado:'referencia_del_cobro_distinta'}
    ]);
    assert.doesNotMatch(JSON.stringify(wrongReference),/REV-PRUEBA-123|REF-INCORRECTA/);
    annulled[7]='REV-PRUEBA-123';
    assert.equal((await check()).contraste.resultados[0].cobros.estado,'coincide');
    input.Sheets.PAGOS[0].pop();
    annulled.pop();
    input.Sheets.PAGOS[0].push('pago_moneda_recibida','pago_importe_recibido','pago_cotizacion');
    annulled.push('USD','1','35');
    assert.equal((await check()).contraste.resultados[0].cobros.estado,'coincide');
    annulled[9]='35,000001';
    assert.deepEqual((await check()).contraste.resultados[0].cobros.diferencias,[
      {fila:3,estado:'conversion_del_cobro_distinta'}
    ]);
    annulled[9]='36';
    assert.ok((await check()).observaciones.some(row=>row.hoja==='PAGOS'&&/cotización/.test(row.motivo)));
    input.Sheets.PAGOS[0].splice(-3);
    annulled.splice(-3);
    const numbered=await check();
    assert.equal(numbered.contraste.estado,'sin_diferencias');
    assert.deepEqual(numbered.contraste.resultados[0].numeracion,{estado:'coincide'});
    original[7]='043187';
    const mismatch=await check();
    assert.equal(mismatch.contraste.estado,'requiere_revision');
    assert.deepEqual(mismatch.contraste.resultados[0].numeracion,{estado:'distinta',campos:['numero_cliente']});
    assert.ok(!JSON.stringify(mismatch).includes('043187'));
    passengerHeaders.splice(-2);
    original.splice(-2);
    input.Sheets.PAGOS.push(['SIN-CONTRATO','12345678','10/07/2027','100','Efectivo','confirmado','']);
    const orphanReport=await check();
    assert.equal(orphanReport.contraste.resumen.cuentas_conciliadas,1);
    assert.equal(orphanReport.contraste.estado,'requiere_revision');
    assert.ok(orphanReport.observaciones.some(row=>row.hoja==='PAGOS'&&row.motivo.includes('sin pasajero')));
    input.Sheets.PAGOS.pop();
    input.Sheets.PASAJEROS.push(absentPassenger);
    installments.splice(2,0,absentInstallment);
    installments[3][7]='695001';
    assert.deepEqual((await check()).contraste.resultados[0].cronograma,{
      estado:'distinto',diferencias:[{fila:4,numero:'2',fecha_base:'2027-08-20',
        importe_base_centavos:'69500000',estado:'segundo_vencimiento_distinto'}]
    });
    installments[3][7]='695000';
    input.Sheets.CUOTAS[3][4]='11/08/2027';
    assert.deepEqual((await check()).contraste.resultados[0],{
      fila:2,estado:'totales_coinciden',cronograma:{estado:'distinto',diferencias:[
        {fila:4,numero:'2',estado:'cuota_distinta',monto_base_centavos:'67500000',fecha_base:'2027-08-10'}
      ]},cobros:{estado:'coincide'},vinculo:{estado:'coincide'}
    });
    input.Sheets.CUOTAS[3][4]='10/08/2027';
    input.Sheets.PAGOS[1][6]='';
    input.Sheets.CUOTAS[1][5]='pendiente';
    const unallocatedReport=(await check()).contraste;
    assert.equal(unallocatedReport.resumen.cuentas_conciliadas,0);
    assert.equal(unallocatedReport.resumen.cuentas_a_revisar,2);
    const unallocated=unallocatedReport.resultados[0];
    assert.equal(unallocated.estado,'totales_coinciden');
    assert.deepEqual(unallocated.cobros,{estado:'distinto',diferencias:[
      {fila:2,estado:'imputacion_distinta',cuota_archivo:null,imputaciones_base:[{numero:1,monto:'67500000'}]}
    ]});
    input.Sheets.PAGOS[1][6]='2';
    input.Sheets.CUOTAS[1][5]='pendiente';
    input.Sheets.CUOTAS[3][5]='pagada';
    const changedAllocation=(await check()).contraste.resultados[0];
    assert.equal(changedAllocation.estado,'totales_coinciden');
    assert.equal(changedAllocation.cronograma.estado,'coincide');
    assert.deepEqual(changedAllocation.cobros,{estado:'distinto',diferencias:[
      {fila:2,estado:'imputacion_distinta',cuota_archivo:'2',imputaciones_base:[{numero:1,monto:'67500000'}]}
    ]});
    input.Sheets.CUOTAS[1][5]='pagada';
    input.Sheets.CUOTAS[3][5]='pendiente';
    input.Sheets.PAGOS[1][6]='99';
    assert.deepEqual((await check()).contraste.resultados[0],{
      fila:2,estado:'totales_coinciden',origen_requiere_revision:true,cronograma:{estado:'origen_requiere_revision'},cobros:{estado:'origen_requiere_revision'},vinculo:{estado:'coincide'}
    });
    input.Sheets.PAGOS[1][6]='1';
    input.Sheets.PAGOS[1][4]='Transferencia';
    const changedMedium=(await check()).contraste.resultados[0];
    assert.equal(changedMedium.estado,'totales_coinciden');
    assert.deepEqual(changedMedium.cobros,{estado:'distinto',diferencias:[
      {fila:2,estado:'cobro_sin_coincidencia_en_base'},
      {estado:'cobro_sin_coincidencia_en_archivo',fecha_base:'2027-07-10',monto_base_centavos:'67500000',
        medio_base:'efectivo',estado_base:'confirmado',cantidad:1}
    ]});
    input.Sheets.PAGOS[1][4]='Efectivo';
    input.Sheets.PAGOS[1][3]='670000';
    assert.deepEqual((await check()).contraste.resultados[0],{
      fila:2,estado:'totales_distintos',vinculo:{estado:'coincide'},total_base_centavos:'135000000',cobrado_base_centavos:'67500000',origen_requiere_revision:true,cronograma:{estado:'origen_requiere_revision'},
      cobros:{estado:'distinto',diferencias:[
        {fila:2,estado:'cobro_sin_coincidencia_en_base'},
        {estado:'cobro_sin_coincidencia_en_archivo',fecha_base:'2027-07-10',monto_base_centavos:'67500000',medio_base:'efectivo',estado_base:'confirmado',cantidad:1}
      ]}
    });
    input.Sheets.PASAJEROS.push(['CON-DOC-INVALIDO','no-dni','DNI','GR-1','V-1','100']);
    assert.equal((await check()).contraste.resumen.filas_sin_cuenta_comparable,1);
    original[2]='Pasaporte';
    assert.equal((await check()).contraste.resultados[0].estado,'tipo_documento_no_contrastado');
    assert.equal((await pool.query('select count(*)::int as n from pagos_manuales')).rows[0].n,2);
    // La copia guarda el número de cuota, pero la planilla no identifica su revisión.
    original[2]='DNI';
    input.Sheets.PAGOS[1][3]='675000';
    const refinancing=require('../lib/student-refinancing');
    const requestId=require('node:crypto').randomUUID();
    await refinancing.create(reversal.pasajero_id,{id:requestId,motivo:'Refinanciación ficticia'},'admin');
    const {oferta}=await refinancing.read(reversal.pasajero_id,{includeOffer:true});
    const plan=oferta.planes.find(row=>row.nombre==='6 cuotas');
    await refinancing.decide(reversal.pasajero_id,requestId,{
      estado:'autorizada',confirmada:true,autoridad:'Dueño ficticio',decision:'Plan aprobado para la prueba',
      planId:plan.id,huella:plan.huella,pagadoCentavos:oferta.pagado_centavos,saldoCentavos:oferta.saldo_centavos
    },'admin');
    await refinancing.apply(reversal.pasajero_id,requestId,{confirmada:true},'admin');
    const revised=(await check()).contraste.resultados[0];
    assert.deepEqual(revised.cobros.diferencias,[{
      fila:2,estado:'imputacion_en_revision_anterior',cuota_archivo:'1',
      imputaciones_base:[{numero:1,monto:'67500000',revision:1}]
    },{
      fila:3,estado:'imputacion_en_revision_anterior',cuota_archivo:'2',
      imputaciones_base:[{numero:2,monto:'3500',revision:1}]
    }]);
    input.Sheets.PAGOS[0].push('cuota_revision_anterior');
    input.Sheets.PAGOS[1].push('1');
    annulled.push('1');
    input.Sheets.CUOTAS[1][5]='pendiente';
    assert.deepEqual((await check()).contraste.resultados[0].cobros,{estado:'coincide'});
    input.Sheets.PAGOS[0].push('pago_imputaciones');
    const priorOriginal=[...input.Sheets.PAGOS[1]],priorAnnulled=[...annulled];
    for(const row of [input.Sheets.PAGOS[1],annulled]) {
      row[8]=JSON.stringify([{cuota_numero:row[6],monto:row[3],revision_anterior:row[7]}]);
      row[6]='';row[7]='';
    }
    assert.deepEqual((await check()).contraste.resultados[0].cobros,{estado:'coincide'});
    input.Sheets.PAGOS[0].pop();
    input.Sheets.PAGOS[1].splice(0,input.Sheets.PAGOS[1].length,...priorOriginal);
    annulled.splice(0,annulled.length,...priorAnnulled);
    annulled[7]='2';
    assert.deepEqual((await check()).contraste.resultados[0].cobros.diferencias,[{
      fila:3,estado:'imputacion_en_revision_anterior',cuota_archivo:'2',revision_archivo:'2',
      imputaciones_base:[{numero:2,monto:'3500',revision:1}]
    }]);
    annulled[7]='0';
    assert.ok((await check()).observaciones.some(row=>row.hoja==='PAGOS'&&row.fila===3&&/revisión/.test(row.motivo)));
    annulled[7]='1';
    const revisedAccount=await accounts.summary(reversal.pasajero_id);
    const wholePesos=value=>String(Number(value)/100);
    original[5]=wholePesos(revisedAccount.cuenta.total_centavos);
    installments.splice(1,installments.length-1,absentInstallment,...revisedAccount.cuotas.map(row=>[
      '66727','45996701',String(row.numero),wholePesos(row.monto_centavos),row.vencimiento,
      row.estado==='pagada'?'pagada':'pendiente',row.segundo_vencimiento||'',
      row.segundo_vencimiento?wholePesos(row.segundo_importe_centavos):''
    ]));
    installments.slice(2).forEach(row=>{row[5]='pendiente';});
    assert.ok((await check()).contraste.resultados[0].cronograma.diferencias.some(row=>row.estado==='credito_arrastrado_no_informado'));
    installments[0].push('cuota_credito_arrastrado');
    for(const [index,row] of revisedAccount.cuotas.entries()) {
      installments[index+2][5]=row.estado==='pagada'?'pagada':'pendiente';
      installments[index+2].push(wholePesos(row.credito_arrastrado_centavos));
    }
    const reconciled=(await check()).contraste.resultados[0];
    assert.deepEqual(reconciled.cronograma,{estado:'coincide'});
    assert.deepEqual(reconciled.cobros,{estado:'coincide'});
    assert.equal(reconciled.estado,'totales_coinciden');
    installments.at(-1)[8]='1';
    assert.ok((await check()).observaciones.some(row=>row.hoja==='PASAJEROS'&&/superan los cobros/.test(row.motivo)));
    installments.at(-1)[8]='0';
    const transferId=randomUUID();
    await ledger.create({id:transferId,pasajeroId:reversal.pasajero_id,fecha:'2027-07-12',monto:'1',moneda:'USD',
      cotizacion:'10.000001',cotizacionConfirmada:true,
      medio:'transferencia',concepto:'Transferencia ficticia para cotejo',cajaSesionId:cashSession.id},'admin');
    input.Sheets.PAGOS[0].push('pago_fecha_acreditacion');
    const transferRow=['66727','45996701','12/07/2027','10','Transferencia','confirmado','','','13/07/2027'];
    input.Sheets.PAGOS.push(transferRow);
    assert.deepEqual((await check()).contraste.resultados[0].cobros.diferencias,[
      {fila:4,estado:'transferencia_sin_acreditar_en_base',fecha_base:null}
    ]);
    await cash.reconcile({pagoId:transferId,cuenta:'Cuenta ficticia',referencia:'BANCO-FICTICIO-13',
      moneda:'USD',monto:'1',fechaAcreditacion:'2027-07-13'},'agente4');
    assert.equal((await check()).contraste.resultados[0].cobros.estado,'coincide');
    input.Sheets.PAGOS[0].push('pago_cuenta_acreditacion','pago_referencia_extracto');
    const accountColumn=input.Sheets.PAGOS[0].indexOf('pago_cuenta_acreditacion');
    const bankReferenceColumn=input.Sheets.PAGOS[0].indexOf('pago_referencia_extracto');
    transferRow[accountColumn]='Cuenta ficticia';
    transferRow[bankReferenceColumn]='BANCO-FICTICIO-13';
    assert.equal((await check()).contraste.resultados[0].cobros.estado,'coincide');
    transferRow[accountColumn]='CUENTA FICTICIA';
    transferRow[bankReferenceColumn]='banco-ficticio-13';
    assert.equal((await check()).contraste.resultados[0].cobros.estado,'coincide');
    transferRow[bankReferenceColumn]='BANCO-FICTICIO-13';
    transferRow[accountColumn]='Cuenta ajena reservada';
    const wrongAccount=(await check()).contraste.resultados[0].cobros;
    assert.deepEqual(wrongAccount.diferencias,[{fila:4,estado:'cuenta_de_acreditacion_distinta'}]);
    assert.doesNotMatch(JSON.stringify(wrongAccount),/Cuenta ajena|Cuenta ficticia|BANCO-FICTICIO/);
    transferRow[accountColumn]='Cuenta ficticia';
    transferRow[bankReferenceColumn]='Extracto ajeno reservado';
    assert.deepEqual((await check()).contraste.resultados[0].cobros.diferencias,[{fila:4,estado:'referencia_de_extracto_distinta'}]);
    transferRow[bankReferenceColumn]='BANCO-FICTICIO-13';
    input.Sheets.PAGOS[0].push('pago_moneda_recibida','pago_importe_recibido','pago_cotizacion');
    const currencyColumn=input.Sheets.PAGOS[0].indexOf('pago_moneda_recibida');
    const receivedColumn=input.Sheets.PAGOS[0].indexOf('pago_importe_recibido');
    const rateColumn=input.Sheets.PAGOS[0].indexOf('pago_cotizacion');
    transferRow[currencyColumn]='USD';transferRow[receivedColumn]='1';transferRow[rateColumn]='10,000001';
    assert.equal((await check()).contraste.resultados[0].cobros.estado,'coincide');
    transferRow[rateColumn]='10,000002';
    assert.deepEqual((await check()).contraste.resultados[0].cobros.diferencias,[{fila:4,estado:'conversion_del_cobro_distinta'}]);
    transferRow[rateColumn]='10,000001';
    transferRow[8]='14/07/2027';
    assert.deepEqual((await check()).contraste.resultados[0].cobros.diferencias,[
      {fila:4,estado:'fecha_de_acreditacion_distinta',fecha_base:'2027-07-13'}
    ]);
    const activeTransfer=(await ledger.list()).find(row=>row.id===transferId);
    await ledger.annul(transferId,{motivo:'Anular transferencia ficticia',version:activeTransfer._version},'admin');
    transferRow[5]='anulado';
    transferRow[8]='13/07/2027';
    assert.equal((await check()).contraste.resultados[0].cobros.estado,'coincide');
    const withdrawals=require('../lib/student-withdrawals');
    const withdrawalId=require('node:crypto').randomUUID();
    const id=reversal.pasajero_id;
    await withdrawals.open(id,{id:withdrawalId,canal:'presencial',motivo:'Baja ficticia para el cotejo'},'admin');
    await withdrawals.decide(id,withdrawalId,{estado:'autorizada',nombreAutoriza:'Dueño ficticio',
      decision:'Autoriza la baja ficticia',decisionConfirmada:true},'admin');
    const {liquidacion}=await withdrawals.prepare(id,withdrawalId,{
      id:require('node:crypto').randomUUID(),revision:0,pagadoCentavos:revisedAccount.pagado_centavos,
      saldoCentavos:revisedAccount.saldo_centavos,clausula:'Regla ficticia para el cotejo',
      valorViaje:wholePesos(revisedAccount.cuenta.total_centavos),retencion:'10',devolucion:'20'
    },'admin');
    await withdrawals.approve(id,withdrawalId,{liquidacionId:liquidacion.id,autoridad:'Dueño ficticio',autorizacionConfirmada:true},'admin');
    await withdrawals.execute(id,withdrawalId,{liquidacionId:liquidacion.id,ejecucionConfirmada:true},'admin');
    const closedAccount=(await check()).contraste.resultados[0];
    assert.equal(closedAccount.estado,'cuenta_dada_de_baja');
    assert.deepEqual(closedAccount.baja,{saldo_cancelado_centavos:revisedAccount.saldo_centavos,
      retencion_centavos:'1000',devolucion_pendiente_centavos:'2000',devolucion_registrada_centavos:'0'});
    await cash.refund({solicitudId:withdrawalId,sesionId:cashSession.id,medio:'efectivo',monto:'20',
      referencia:'DEV-PRUEBA-HISTORICO',entregaConfirmada:true},'agente4');
    assert.deepEqual((await check()).contraste.resultados[0].baja,{...closedAccount.baja,
      devolucion_pendiente_centavos:'0',devolucion_registrada_centavos:'2000'});
  } finally {
    await pool.close();
  }
});

test('XLS y XLSX exigen texto para referencias bancarias de más de quince dígitos',{
 skip:!process.env.EAA_XLSX_PATH
},()=>{
 const lib=require(process.env.EAA_XLSX_PATH);
 const {readTables}=require('./previsualizar-historicos');
 for(const bookType of ['xls','xlsx']) {
  const book=lib.utils.book_new();
  for(const [name,rows] of Object.entries(workbook().Sheets)) {
   if(name==='PAGOS') {
    rows[0].push('pago_referencia');
    rows[1].push(1234567890123456);
   }
   lib.utils.book_append_sheet(book,lib.utils.aoa_to_sheet(rows),name);
  }
  const roundTrip=()=>lib.read(lib.write(book,{type:'buffer',bookType}),{type:'buffer'});
  assert.throws(()=>readTables(roundTrip(),lib),/PAGOS: revisá la celda H2 \(pago_referencia\).*como texto/);
  book.Sheets.PAGOS.H2={t:'s',v:'1234567890123456'};
  assert.equal(readTables(roundTrip(),lib).PAGOS[0].pago_referencia,'1234567890123456');
  book.Sheets.PAGOS.H2={t:'n',v:123456789012345};
  assert.equal(readTables(roundTrip(),lib).PAGOS[0].pago_referencia,'123456789012345');
 }
});

test('los identificadores numéricos con máscara conservan los ceros a la izquierda',()=>{
 const input=workbook();
 input.Sheets.PASAJEROS[1][1]=123456;
 input.Sheets.PASAJEROS.B2={t:'n',v:123456,w:'00123456'};
 input.Sheets.CUOTAS[1][1]='00123456';
 input.Sheets.PAGOS[1][1]='00123456';
 input.Sheets.PAGOS[2][1]='00123456';
 const result=preview(input,xlsx);
 assert.deepEqual(result.observaciones,[]);
 assert.equal(result.cuentas[0].saldo_centavos,'5000');
 assert.doesNotMatch(JSON.stringify(result),/00123456/);
 input.Sheets.PASAJEROS.B2={t:'n',v:Number.MAX_SAFE_INTEGER+1};
 assert.throws(()=>preview(input,xlsx),/B2.*como texto/);
});

test('archivos XLS, XLSX y CSV generan la misma conciliación y no modifican la fuente',{
 skip:!process.env.EAA_XLSX_PATH
},t=>{
 const fs=require('node:fs');
 const os=require('node:os');
 const path=require('node:path');
 const lib=require(process.env.EAA_XLSX_PATH);
 const {readHistoricalInput}=require('./previsualizar-historicos');
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-formatos-historicos-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const source=workbook().Sheets;
 source.CUOTAS.splice(1,1,
   ['CON-1','12345678','1','50,00','28/02/2026','pendiente'],
   ['CON-1','12345678','2','50,01','28/03/2026','pendiente']);
 source.PAGOS[0].push('pago_imputaciones');
 source.PAGOS[1][6]='';
 source.PAGOS[1][7]=JSON.stringify([{cuota_numero:'1',monto:'25,00'},{cuota_numero:'2',monto:'25,01'}]);
 for(const name of ['PASAJEROS','CUOTAS','PAGOS']) {
  for(const row of source[name].slice(1)) row[1]='00123456';
 }
 const excel=lib.utils.book_new();
 for(const [name,rows] of Object.entries(source)) {
  const sheet=lib.utils.aoa_to_sheet(rows);
  if(name==='PASAJEROS') sheet.B2={t:'n',v:123456,z:'00000000'};
  lib.utils.book_append_sheet(excel,sheet,name);
 }
 const expected=preview({Sheets:source},xlsx);
 for(const [extension,bookType] of [['xlsx','xlsx'],['xls','biff8']]) {
  const file=path.join(directory,'grupo.'+extension);
  const bytes=lib.write(excel,{type:'buffer',bookType});
  fs.writeFileSync(file,bytes);
  assert.deepEqual(preview(readHistoricalInput(file,lib),lib),expected);
  assert.ok(fs.readFileSync(file).equals(bytes));
 }
 for(const [name,rows] of Object.entries(source)) {
  const file=path.join(directory,name+'.csv');
  const delimiter=name==='PAGOS'?',':';';
  const csv=rows.map(row=>row.map(value=>`"${String(value).replaceAll('"','""')}"`).join(delimiter)).join('\r\n');
  fs.writeFileSync(file,'\uFEFF'+csv);
 }
 assert.deepEqual(preview(readHistoricalInput(directory,lib),lib),expected);
 fs.unlinkSync(path.join(directory,'CUOTAS.csv'));
 assert.throws(()=>readHistoricalInput(directory,lib),/Falta CUOTAS\.csv/);
 fs.writeFileSync(path.join(directory,'CUOTAS.csv'),Buffer.from([0xff,0x00]));
 assert.throws(()=>readHistoricalInput(directory,lib),/CUOTAS\.csv.*UTF-8/);
});

test('la CLI concilia el circuito estudiantil de un viaje mixto en una copia restaurada',{
 skip:!process.env.EAA_XLSX_PATH
},async t=>{
 const fs=require('node:fs');
 const os=require('node:os');
 const path=require('node:path');
 const {spawnSync}=require('node:child_process');
 const db=require('../lib/db');
 const {crearPoolLocal}=require('./helpers/pglite-pool');
 const {seedStudentDemo}=require('./helpers/demo-estudiantil');
 const lib=require(process.env.EAA_XLSX_PATH);
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-conciliacion-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const pool=await crearPoolLocal();
 const backup=path.join(directory,'ficticio.tar.gz');
 let cleanAccounts;
 try {
  db.__test.setPool(pool);
  await seedStudentDemo(pool);
  await pool.query("update viajes set categoria='mixto' where legacy_id='demo-vcp'");
  const {rows:[contract]}=await pool.query("select id from contratos where codigo_contrato='66727'");
  cleanAccounts=(await require('../lib/attention').contractStatement(contract.id,{includeAccounts:true,pool})).cuentas_detalle;
  fs.writeFileSync(backup,Buffer.from(await (await pool.copiaLocal()).arrayBuffer()));
 } finally {
  await pool.close();
 }
 const source=workbook().Sheets;
 source.PASAJEROS[1]=['66727','45996701','DNI','demo-vcp-grupo','demo-vcp','1350000'];
 source.VIAJES_GRUPOS[1]=['demo-vcp-grupo','demo-vcp','1350000'];
 source.CUOTAS[0].push('cuota_segundo_vencimiento','cuota_segundo_importe');
 source.CUOTAS[1]=['66727','45996701','1','675000','10/07/2027','pagada','20/07/2027','695000'];
 source.CUOTAS[2]=['66727','45996701','2','675000','10/08/2027','pendiente','20/08/2027','695000'];
 source.PAGOS.splice(1,2,['66727','45996701','10/07/2027','675000','Efectivo','confirmado','1']);

 const file=path.join(directory,'historico.xls');
 function writeSource(){
  const book=lib.utils.book_new();
  for(const [name,rows] of Object.entries(source)) lib.utils.book_append_sheet(book,lib.utils.aoa_to_sheet(rows),name);
  fs.writeFileSync(file,lib.write(book,{type:'buffer',bookType:'biff8'}));
 }
 const cli=path.join(__dirname,'previsualizar-historicos.js');
 const run=output=>spawnSync(process.execPath,[cli,file,'--comparar-copia',backup,'--informe',output],{
  encoding:'utf8',timeout:30000
 });
 const originalBackup=fs.readFileSync(backup);
 const rosterFile=path.join(directory,'padron-ficticio.csv');
 fs.writeFileSync(rosterFile,'Contrato,Pasajero|Tipo Doc.,Pasajero|Documento\n66727-01,DNI,45996701\n');
 const rosterRun=spawnSync(process.execPath,[cli,rosterFile,'--padron','66727','--comparar-copia',backup],{
  encoding:'utf8',timeout:30000
 });
 assert.equal(rosterRun.status,0,rosterRun.stderr);
 assert.deepEqual(JSON.parse(rosterRun.stdout).contraste,{contrato:'encontrado',coincidentes:1,observados:0,omitidos_en_padron:2});
 assert.doesNotMatch(rosterRun.stdout,/45996701|66727-01/);

 const groupFile=path.join(directory,'estado-grupal.xlsx');
 const groupBook=lib.utils.book_new();
 lib.utils.book_append_sheet(groupBook,lib.utils.aoa_to_sheet([
  ['Contrato|Numero','Nombre reservado','Contrato|Importe','Montos|Pagos','Montos|Deuda Total','Vencidas|Deuda'],
  [],
  ['66727-01','Persona ficticia reservada',1350000,675000,675000,0],
  ['66727-02','Persona ficticia reservada',999,100,899,0],
  ['66727-99','Persona ficticia reservada',100,0,100,0]
 ]),'Cuenta');
 lib.writeFile(groupBook,groupFile);
 const originalGroup=fs.readFileSync(groupFile);
 const groupRun=spawnSync(process.execPath,[cli,groupFile,'--estado-grupal','66727','--comparar-copia',backup],{
  encoding:'utf8',timeout:30000
 });
 assert.equal(groupRun.status,1,groupRun.stderr);
 const groupReport=JSON.parse(groupRun.stdout);
 assert.deepEqual(groupReport.contraste,{contrato:'encontrado',coincidentes:1,observados:2,omitidos_en_planilla:1});
 assert.deepEqual(groupReport.alcance.campos_cotejados,['contratado','pagado','deuda']);
 assert.deepEqual(groupReport.alcance.campos_sin_cotejar,['vencido']);
 assert.deepEqual(groupReport.observaciones.map(({fila,campos})=>[fila,campos]),[
  [4,['contratado','pagado','deuda']],[5,undefined]
 ]);
 assert.doesNotMatch(groupRun.stdout,/Persona ficticia reservada|66727-0[12]|66727-99/);
 assert.deepEqual(fs.readFileSync(groupFile),originalGroup);
 const cleanGroupBook=lib.utils.book_new();
 lib.utils.book_append_sheet(cleanGroupBook,lib.utils.aoa_to_sheet([
  ['Contrato|Numero','Contrato|Importe','Montos|Pagos','Montos|Deuda Total','Vencidas|Deuda'],[],
  ...cleanAccounts.map(row=>[row.contrato_individual,...[row.total,row.pagado,row.pendiente].map(cents=>Number(cents)/100),0])
 ]),'Cuenta');
 const cleanGroupFile=path.join(directory,'estado-grupal-coincidente.xlsx');
 lib.writeFile(cleanGroupBook,cleanGroupFile);
 const cleanGroupRun=spawnSync(process.execPath,[cli,cleanGroupFile,'--estado-grupal','66727','--comparar-copia',backup],{
  encoding:'utf8',timeout:30000
 });
 assert.equal(cleanGroupRun.status,0,cleanGroupRun.stderr);
 const cleanGroupReport=JSON.parse(cleanGroupRun.stdout);
 assert.equal(cleanGroupReport.estado,'contraste_parcial');
 assert.equal(cleanGroupReport.contraste.coincidentes,cleanAccounts.length);
 assert.deepEqual(cleanGroupReport.alcance.campos_sin_cotejar,['vencido']);


 writeSource();
 const cleanOutput=path.join(directory,'sin-diferencias.json');
 const clean=run(cleanOutput);
 assert.equal(clean.status,0,clean.stderr);
 assert.equal(clean.stdout,fs.readFileSync(cleanOutput,'utf8'));
 assert.equal(JSON.parse(clean.stdout).contraste.estado,'sin_diferencias');
 const complete=spawnSync(process.execPath,[cli,file,'--comparar-copia',backup,'--contratos-completos'],{
  encoding:'utf8',timeout:30000
 });
 assert.equal(complete.status,0,complete.stderr);
 const completeness=JSON.parse(complete.stdout).contraste;
 assert.equal(completeness.estado,'requiere_revision');
 assert.deepEqual(completeness.cuentas_ausentes_en_origen,[{fila:2,cuentas_ausentes:2}]);
 assert.doesNotMatch(complete.stdout,/4599670[123]/);

 source.CUOTAS[2][7]='695001';
 writeSource();
 const changedInput=fs.readFileSync(file);
 const output=path.join(directory,'diferencias.json');
 const changed=run(output);
 assert.equal(changed.status,0,changed.stderr);
 const audit=fs.readFileSync(output,'utf8');
 assert.equal(changed.stdout,audit);
 assert.equal(JSON.parse(audit).contraste.estado,'requiere_revision');
 assert.match(audit,/segundo_vencimiento_distinto/);
 assert.doesNotMatch(audit,/45996701/);
 assert.equal(run(output).status,1);
 assert.equal(fs.readFileSync(output,'utf8'),audit);
 assert.ok(fs.readFileSync(backup).equals(originalBackup));
 assert.ok(fs.readFileSync(file).equals(changedInput));
});

test('la CLI guarda el error de una celda sin abrir la copia ni publicar valores de la hoja',{
 skip:!process.env.EAA_XLSX_PATH
},t=>{
 const fs=require('node:fs');
 const os=require('node:os');
 const path=require('node:path');
 const {spawnSync}=require('node:child_process');
 const lib=require(process.env.EAA_XLSX_PATH);
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'eaa-entrada-invalida-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const book=lib.utils.book_new();
 for(const [name,rows] of Object.entries(workbook().Sheets)) {
  lib.utils.book_append_sheet(book,lib.utils.aoa_to_sheet(rows),name);
 }
 book.Sheets.PAGOS.D2={t:'n',v:424242.42,f:'424242.42'};
 const file=path.join(directory,'historico.xlsx');
 lib.writeFile(book,file);
 const source=fs.readFileSync(file);
 const output=path.join(directory,'errores.json');
 const absentBackup=path.join(directory,'copia-ausente.tar.gz');
 const cli=path.join(__dirname,'previsualizar-historicos.js');
 const args=[cli,file,'--comparar-copia',absentBackup,'--informe',output];
 const run=()=>spawnSync(process.execPath,args,{encoding:'utf8',timeout:30000});
 const result=run();
 assert.equal(result.status,1);
 assert.match(result.stderr,/PAGOS: revisá la celda D2/);
 const saved=fs.readFileSync(output,'utf8');
 assert.equal(result.stdout,saved);
 assert.deepEqual(JSON.parse(saved),{estado:'entrada_invalida',observaciones:[{
  hoja:'PAGOS',fila:2,celda:'D2',columna:'pago_monto',
  motivo:'PAGOS: revisá la celda D2 (pago_monto). Se requiere un valor fijo sin errores.'
 }]});
 assert.doesNotMatch(saved,/424242/);
 assert.equal(run().status,1);
 assert.equal(fs.readFileSync(output,'utf8'),saved);
 assert.deepEqual(fs.readFileSync(file),source);
});


test('la CLI guarda un diagnóstico de padrón inválido antes de restaurar la copia',{
 skip:!process.env.EAA_XLSX_PATH
},t=>{
 const fs=require('node:fs');
 const path=require('node:path');
 const {spawnSync}=require('node:child_process');
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'eaa-padron-invalido-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'padron.csv');
 const output=path.join(dir,'informe.json');
 const cli=path.join(__dirname,'previsualizar-historicos.js');
 const source='Contrato;Pasajero|Tipo Doc.\n60927-01;DNI\n';
 fs.writeFileSync(file,source);
 const run=()=>spawnSync(process.execPath,[cli,file,'--padron','60927','--comparar-copia',
  path.join(dir,'copia-ausente.tar.gz'),'--informe',output],{encoding:'utf8',timeout:30000});
 const result=run();
 assert.equal(result.status,1);
 assert.match(result.stderr,/Falta una columna/);
 const saved=fs.readFileSync(output,'utf8');
 assert.equal(result.stdout,saved);
 assert.deepEqual(JSON.parse(saved),{estado:'entrada_invalida',observaciones:[{
  fila:1,columna:'Pasajero|Documento',motivo:'Falta una columna del padrón o está duplicada.'
 }]});
 assert.doesNotMatch(saved,/60927-01/);
 assert.equal(run().status,1);
 assert.equal(fs.readFileSync(output,'utf8'),saved);
 assert.equal(fs.readFileSync(file,'utf8'),source);
});

test('previsualiza el padrón por contrato y conserva solo los números de fila en el informe',()=>{
  const rows=[
    ['Contrato','Pasajero|Tipo Doc.','Pasajero|Documento','Pasajero|Apellido y Nombre'],
    ['0912-01','dni','00004521','Nombre ficticio primero'],
    ['0912-02','DNI','04521','Nombre ficticio segundo'],
    ['MARCA','DNI','00004521','Nombre ficticio tercero'],
    ['0912-01','DNI','','Nombre ficticio cuarto']
  ];
  const result=previewRoster(rows,'0912');
  assert.deepEqual(result,{
    estado:'requiere_revision',filas:4,contratos_compatibles:3,contratos_distintos:3,documentos_distintos:2,
    observaciones:[
      {fila:4,motivo:'El contrato individual no coincide con el grupo informado.'},
      {fila:4,motivo:'Documento de pasajero repetido.'},
      {fila:5,motivo:'Contrato individual repetido.'},
      {fila:5,motivo:'Falta el tipo o número de documento del pasajero.'}
    ]
  });
  assert.doesNotMatch(JSON.stringify(result),/00004521|Nombre ficticio/);
  assert.throws(()=>previewRoster(rows,'09.*'),/Indicá el número del contrato grupal/);
});


test('el padrón distingue contrato ausente, ambiguo y existente sin pasajeros',async()=>{
 const {contrastRoster}=require('./previsualizar-historicos');
 const rows=[['Contrato','Pasajero|Tipo Doc.','Pasajero|Documento'],['60927-01','DNI','00004521']];
 const empty=id=>({contrato_id:id,tipo:null,documento:null,numero:null});
 for(const [stored,state] of [[[],'ausente'],[[empty('a'),empty('b')],'ambiguo'],[[empty('a')],'encontrado']]){
  const result=await contrastRoster(rows,'60927',{async query(){return {rows:stored};}});
  assert.equal(result.estado,'requiere_revision');
  assert.equal(result.contraste.contrato,state);
  assert.equal(result.contraste.coincidentes,0);
  assert.equal(result.contraste.observados,state==='encontrado'?1:0);
  assert.equal(result.contraste.omitidos_en_padron,state==='encontrado'?0:null);
  assert.doesNotMatch(JSON.stringify(result),/00004521|60927-01/);
 }
});
