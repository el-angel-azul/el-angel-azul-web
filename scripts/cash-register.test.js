const test = require('node:test');
const {adulterar}=require('./helpers/adulterar');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
Object.assign(process.env, {
  NODE_ENV:'test', DATABASE_URL:'pglite-en-memoria', EAA_POSTGRES_MIGRATION_ENABLED:'true',
  EAA_ADMIN_PASSWORD:'Prueba-caja-local-42',EAA_CAJA_USERS:'agente4',EAA_AGENTE4_PASSWORD:'Prueba-caja-operador-42'
});
const db = require('../lib/db');
const {crearPoolLocal} = require('./helpers/pglite-pool');
const {seedStudentDemo} = require('./helpers/demo-estudiantil');
const {todayInCordoba} = require('../lib/student-delinquency');
// Los cobros por API llevan la fecha de hoy (regla de fecha de cobro por defecto, 0082).
const dayFromToday = days => {const date=new Date(todayInCordoba()+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10);};
const D0=dayFromToday(0),D1=dayFromToday(1),D2=dayFromToday(2);

const {createAppServer} = require('../server');

test('Caja única: cobros vinculados, egresos, arqueo y conciliación por moneda', async () => {
  const pool = process.env.EAA_TEST_POSTGRES_LOCAL === '1'
    ? await require('./helpers/postgres-local').crearPostgresLocal() : await crearPoolLocal();
  db.__test.setPool(pool);
  // Un solo turno por día: para abrir otro, los turnos de hoy pasan a ayer.
  const pasarAlDiaSiguiente = () => adulterar(pool,`update caja_sesiones set abierta_en=abierta_en-interval '1 day'
    where (abierta_en at time zone 'America/Argentina/Cordoba')::date=(now() at time zone 'America/Argentina/Cordoba')::date`);
  const server = createAppServer();
  try {
    await seedStudentDemo(pool);
    const pax = (await pool.query('select pasajero_id from pagos_manuales limit 1')).rows[0].pasajero_id;
    await new Promise((resolve,reject) => server.listen(0,'127.0.0.1',resolve).once('error',reject));
    const base = 'http://127.0.0.1:'+server.address().port;
    let cookie = '';
    const call = (path, body, session = cookie, origin = base) => fetch(base+path, {
      method:body?'POST':'GET',
      headers:{Origin:origin,Cookie:session,'Content-Type':'application/json'},
      ...(body ? {body:JSON.stringify(body)} : {})
    });
    const login = await call('/api/admin/login',{username:'admin',password:process.env.EAA_ADMIN_PASSWORD});
    cookie = login.headers.get('set-cookie').split(';')[0];
    const root = '/api/admin/caja';
    assert.equal((await call(root,undefined,'')).status,401);
    const start = {id:randomUUID(),inicial:{ARS:'100.05',USD:'20.00'}};
    assert.equal((await call(root+'/abrir',start,cookie,'https://example.invalid')).status,403);
    const otherStart = {...start,id:randomUUID()};
    const attempts = [start,otherStart,start,otherStart];
    const concurrent = await Promise.all(attempts.map(input=>call(root+'/abrir',input)));
    const current = async () => (await (await call(root)).json()).actual;
    const sessionId = (await current()).id;
    assert.ok(attempts.some(input=>input.id===sessionId));
    assert.deepEqual(concurrent.map(response=>response.status),
      attempts.map(input=>input.id===sessionId?200:409));
    for (const response of concurrent.filter(response=>response.ok)) {
      assert.equal((await response.json()).registro.id,sessionId);
    }
    const changedCounts={id:sessionId,inicial:{...start.inicial,ARS:'100.06'}};
    assert.equal((await call(root+'/abrir',changedCounts)).status,409);
    assert.deepEqual((await current()).inicial,{ARS:'10005',USD:'2000'});
    const {rows:[openingAudit]}=await pool.query(`select count(*)::int as total from eventos_administrativos
      where entidad='caja' and accion='abrir' and entidad_id=$1`,[sessionId]);
    assert.equal(openingAudit.total,1);
    const create = (id,medio,monto) => call('/api/admin/pagos',{id,pasajeroId:pax,fecha:D0,monto,medio,concepto:'Pago ficticio Caja',cajaSesionId:sessionId});
    const movement = randomUUID();
    assert.equal((await create(movement,'efectivo','50.01')).status,201);
    assert.equal((await create(movement,'efectivo','50.01')).status,200);
    const transferId = randomUUID();
    assert.equal((await create(transferId,'transferencia','70.90')).status,201);
    const foreign = {id:randomUUID(),pasajeroId:pax,fecha:D0,monto:'1.01',
      medio:'efectivo',concepto:'Cobro ficticio en dólares',moneda:'USD',
      cajaSesionId:sessionId,cotizacion:'1000.50',cotizacionConfirmada:true};
    assert.equal((await call('/api/admin/pagos',{...foreign,cotizacionConfirmada:false})).status,400);
    assert.equal((await call('/api/admin/pagos',{...foreign,cajaSesionId:null})).status,400);
    const fx = await call('/api/admin/pagos',foreign);
    assert.equal(fx.status,201);
    const {pago} = await fx.json();
    assert.equal(pago.moneda,'ARS');
    assert.equal(pago.monto_centavos,'101051');
    assert.equal(pago.moneda_recibida,'USD');
    assert.equal(String(pago.recibido_centavos),'101');
    assert.equal((await call('/api/admin/pagos',{...foreign,cotizacion:'1000.500000'})).status,200);
    assert.equal((await call('/api/admin/pagos',{...foreign,cotizacion:'1000.500001'})).status,409);
    const total = (await pool.query("select sum(monto_centavos)::text as total from pagos_manuales where caja_sesion_id=$1",[sessionId])).rows[0].total;
    assert.equal(total,'113142');
    const packageId = (await pool.query("insert into viajes(categoria,destino,titulo,estado) values('turismo','Iguazú','Paquete de prueba','activo') returning id")).rows[0].id;
    const tourismPath = root+'/turismo';
    const tourism = {id:randomUUID(),paqueteId:packageId,cliente:'Cliente López ficticio',tipo:'sena',fecha:D0,monto:'20',medio:'efectivo',cajaSesionId:sessionId};
    const catalog = await (await call(tourismPath)).json();
    assert.ok(catalog.paquetes.some(row=>row.id===packageId));
    assert.equal((await call(tourismPath,tourism)).status,201);
    await pool.query("update viajes set titulo='Nombre posterior',estado='inactivo' where id=$1",[packageId]);
    assert.equal((await call(tourismPath,tourism)).status,200);
    assert.equal((await call(tourismPath,{...tourism,id:randomUUID()})).status,409);
    const anonymous = {id:randomUUID(),paquete:'Paquete manual',tipo:'total',fecha:D0,monto:'30',medio:'transferencia',cajaSesionId:sessionId};
    assert.equal((await call(tourismPath,anonymous)).status,201);
    const tourismLedger = (await (await call(tourismPath)).json()).pagos;
    assert.equal(tourismLedger.length,2);
    assert.equal(tourismLedger.find(row=>row.id===tourism.id).paquete_turismo,'Paquete de prueba');
    const unassigned = tourismLedger.find(row=>row.id===anonymous.id);
    assert.equal(unassigned.cliente_turismo,null);
    const filtered=async suffix=> (await (await call(tourismPath+suffix)).json()).pagos.map(row=>row.id);
    assert.deepEqual(await filtered('?q=CLIENTE+LOPEZ&tipo=sena&estado=confirmado'),[tourism.id]);
    assert.deepEqual(await filtered('?q=Paquete+manual&tipo=total'),[anonymous.id]);
    assert.deepEqual(await filtered('?q=%25'),[]);
    assert.deepEqual(await filtered('?offset=1'),[tourismLedger[1].id]);
    assert.equal((await call(tourismPath+'?tipo=cuota')).status,400);
    assert.equal((await call(tourismPath+'?desde=2027-02-30')).status,400);
    const summary=async suffix=>(await (await call(tourismPath+suffix)).json()).resumen;
    const day=`?desde=${D0}&hasta=${D0}`;
    const totals=await summary(day);
    assert.deepEqual(totals,[
      {tipo:'sena',moneda:'ARS',cantidad:1,recibido_centavos:'2000'},
      {tipo:'total',moneda:'ARS',cantidad:1,recibido_centavos:'3000'}
    ]);
    assert.deepEqual(await summary(day+'&offset=1'),totals);
    assert.deepEqual(await summary(`?desde=${D1}`),[]);
    assert.deepEqual(await summary(day+'&estado=anulado'),[]);
    assert.equal((await call(tourismPath+'/'+tourism.id+'/comprobante.pdf')).status,200);
    assert.equal((await call('/api/admin/pagos/'+tourism.id+'/comprobante.pdf')).status,404);
    const studentLedger = (await (await call('/api/admin/pagos')).json()).pagos;
    assert.ok(studentLedger.every(row=>row.pasajero_id));
    const quota = (await pool.query('select id from cuotas_pasajeros limit 1')).rows[0];
    await assert.rejects(pool.query('insert into imputaciones_pagos(id,pago_id,cuota_id,monto_centavos,actor_username) values($1,$2,$3,1,$4)',[randomUUID(),tourism.id,quota.id,'admin']), error=>error.code==='23514');
    const bank = {pagoId:transferId,cuenta:'Cuenta ficticia 1',referencia:'MOV-FICTICIO-001',
      moneda:'ARS',monto:'70.90',fechaAcreditacion:D0};
    assert.equal((await call(root+'/conciliar',{...bank,monto:'70.91'})).status,409);
    assert.equal((await call(root+'/conciliar',{...bank,moneda:'USD'})).status,409);
    assert.equal((await call(root+'/conciliar',{...bank,pagoId:movement,monto:'50.01'})).status,404);
    assert.equal((await call(root+'/conciliar',bank,'')).status,401);
    assert.equal((await call(root+'/conciliar',bank,cookie,'https://example.invalid')).status,403);
    const checks = await Promise.all([call(root+'/conciliar',bank),call(root+'/conciliar',bank)]);
    assert.deepEqual(checks.map(response=>response.status),[200,200]);
    assert.equal((await call(root+'/conciliar',{...bank,pagoId:anonymous.id,monto:'30',referencia:'mov-ficticio-001'})).status,409);
    assert.equal((await call(root+'/conciliar',{...bank,pagoId:anonymous.id,monto:'30',referencia:'MOV-FICTICIO-002'})).status,200);
    const beforeAnnul = (await (await call(root+'/transferencias')).json()).transferencias;
    assert.equal(beforeAnnul.find(row=>row.id===transferId).monto_centavos,'7090');
    assert.equal(beforeAnnul.find(row=>row.id===anonymous.id).unidad,'turismo');
    const tourismTransfers=await (await call(root+'/transferencias?unidad=turismo')).json();
    assert.deepEqual(tourismTransfers.transferencias.map(row=>row.id),[anonymous.id]);
    assert.deepEqual(tourismTransfers.resumen,[{cuenta:bank.cuenta,moneda:'ARS',cantidad:1,centavos:'3000'}]);
    const studentTransfers=await (await call(root+'/transferencias?unidad=estudiantil')).json();
    assert.deepEqual(studentTransfers.transferencias.map(row=>row.id),[transferId]);
    assert.deepEqual(studentTransfers.resumen,[{cuenta:bank.cuenta,moneda:'ARS',cantidad:1,centavos:'7090'}]);
    assert.equal((await call(root+'/transferencias?unidad=otro')).status,400);
    assert.equal((await call(tourismPath+'/'+anonymous.id+'/anular',{version:unassigned._version,motivo:'Prueba de anulación'})).status,200);
    const {transferencias:afterAnnul,resumen:byAccount} = await (await call(root+'/transferencias')).json();
    assert.equal(afterAnnul.find(row=>row.id===anonymous.id).estado,'anulado');
    assert.equal(afterAnnul.find(row=>row.id===transferId).referencia,bank.referencia);
    assert.deepEqual(byAccount,[{cuenta:bank.cuenta,moneda:'ARS',cantidad:1,centavos:'7090'}]);
    const onlyTotals=await (await call(root+'/transferencias?resumen=1')).json();
    assert.deepEqual(onlyTotals.transferencias,[]);
    assert.equal(onlyTotals.siguiente,null);
    assert.deepEqual(onlyTotals.resumen,byAccount);
    const filteredTransfers=async state=>(await (await call(root+'/transferencias?estado='+state)).json());
    assert.deepEqual((await filteredTransfers('conciliada')).transferencias.map(row=>row.id),[transferId]);
    assert.deepEqual((await filteredTransfers('anulada')).transferencias.map(row=>row.id),[anonymous.id]);
    assert.deepEqual((await filteredTransfers('pendiente')).transferencias,[]);
    assert.equal((await call(root+'/transferencias?estado=otro')).status,400);
    const bankDay=await (await call(root+`/transferencias?desde=${D0}&hasta=${D0}`)).json();
    assert.deepEqual(bankDay.resumen,byAccount);
    assert.ok(bankDay.transferencias.every(row=>row.fecha_acreditacion===D0));
    assert.deepEqual((await (await call(root+`/transferencias?hasta=${dayFromToday(-1)}`)).json()).transferencias,[]);
    assert.equal((await call(root+`/transferencias?desde=${D2}&hasta=${D1}`)).status,400);

    const searchedTransfers=(await (await call(root+'/transferencias?q=mov-ficticio-002')).json()).transferencias;
    assert.deepEqual(searchedTransfers.map(row=>[row.id,row.estado,row.referencia]),
      [[anonymous.id,'anulado','MOV-FICTICIO-002']]);
    const annulledBank={...bank,pagoId:anonymous.id,monto:'30',referencia:'MOV-FICTICIO-002'};
    assert.equal((await call(root+'/conciliar',annulledBank)).status,200);
    const afterRetry=await (await call(root+'/transferencias?q=MOV-FICTICIO-002')).json();
    assert.deepEqual(afterRetry.resumen,[]);
    assert.equal(afterRetry.transferencias[0].estado,'anulado');
    assert.equal((await pool.query(`select count(*)::int as n from eventos_administrativos
      where entidad_id=$1 and accion='conciliar_transferencia'`,[anonymous.id])).rows[0].n,1);
    assert.equal((await call(root+'/transferencias?q='+'x'.repeat(121))).status,400);

    assert.equal((await pool.query("select count(*)::int as n from eventos_administrativos where entidad_id=$1 and accion='conciliar_transferencia'",[transferId])).rows[0].n,1);



    const expense = {id:randomUUID(),sesionId:sessionId,moneda:'USD',monto:'5.55',concepto:'Gasto operativo ficticio'};
    assert.equal((await call(root+'/egreso',expense)).status,200);
    assert.equal((await call(root+'/egreso',{...expense,tipo:'retiro'})).status,409);
    assert.equal((await call(root+'/egreso',{...expense,id:randomUUID(),tipo:'otro'})).status,400);
    assert.equal((await call(root+'/egreso',expense)).status,200);
    assert.equal((await call(root+'/egreso',{...expense,id:randomUUID(),monto:'50'})).status,409);
    assert.deepEqual((await current()).esperado,{ARS:'17006',USD:'1546'});
    assert.equal((await create(randomUUID(),'mercado_pago','42.12')).status,201);
    assert.equal((await call(tourismPath,{...anonymous,id:randomUUID(),medio:'qr',monto:'33.21'})).status,201);
    const electronic = (await current()).ingresos.filter(row=>['mercado_pago','qr'].includes(row.medio));
    assert.deepEqual(electronic.map(row=>[row.moneda,row.medio,row.centavos]),[
      ['ARS','mercado_pago','4212'],['ARS','qr','3321']
    ]);
    assert.deepEqual((await current()).esperado,{ARS:'17006',USD:'1546'});
    const incomplete = await call(root+'/cerrar',{sesionId:sessionId,contado:{ARS:'170'}});
    assert.equal(incomplete.status,400);
    const close = {sesionId:sessionId,contado:{ARS:'170',USD:'15.46'},observacion:' Diferencia ficticia al contar. '};
    assert.equal((await call(root+'/cerrar',{...close,observacion:'x'.repeat(501)})).status,400);

    const closeAttempts=await Promise.all([
      call(root+'/cerrar',close),
      call(root+'/cerrar',{...close,contado:{USD:'15.46',ARS:'170.00'}})
    ]);
    assert.deepEqual(closeAttempts.map(response=>response.status),[200,200]);
    const [firstClose,repeatedClose]=await Promise.all(closeAttempts.map(response=>response.json()));
    assert.deepEqual(repeatedClose.registro,firstClose.registro);
    assert.ok(firstClose.registro.cerrada_en);
    assert.equal((await call(root+'/cerrar',{...close,observacion:'Otro cierre'})).status,409);
    assert.equal((await call(root+'/cerrar',{...close,contado:{ARS:'170.01',USD:'15.46'}})).status,409);
    assert.equal((await current()),null);
    assert.equal((await call(root+'/egreso',expense)).status,200);
    assert.equal((await call(root+'/egreso',{...expense,monto:'5.56'})).status,409);
    assert.equal((await call(root+'/egreso',{...expense,id:randomUUID()})).status,409);
    assert.equal((await create(randomUUID(),'efectivo','50.01')).status,409);
    assert.equal((await create(movement,'efectivo','50.01')).status,200);
    const history = (await (await call(root)).json()).historial;
    assert.deepEqual(history[0].arqueo.diferencia,{ARS:'-6',USD:'0'});
    assert.equal(history[0].arqueo.observacion,'Diferencia ficticia al contar.');
    assert.deepEqual(history[0].arqueo.ingresos.map(row=>row.centavos),['7001','4212','3321','7090','101']);
    const audit = (await pool.query("select accion from eventos_administrativos where entidad='caja' and entidad_id=$1 order by id",[sessionId])).rows;
    assert.deepEqual(audit.map(row=>row.accion),['abrir','egreso','cerrar']);
    const row = (await (await call('/api/admin/pagos')).json()).pagos.find(payment=>payment.id===movement);
    const correction = {motivo:'Movimiento cargado por error',version:row._version};
    const annulPath = '/api/admin/pagos/'+movement+'/anular';
    assert.equal(row.caja_cerrada,true);
    assert.equal((await call(annulPath,correction)).status,409);
    assert.equal((await call(annulPath,{...correction,correccionSinDevolucion:true},'')).status,401);
    const livePaid = async () => (await (await call('/api/admin/finanzas/pasajeros/'+pax)).json()).pagado_centavos;
    const beforeCorrection = BigInt(await livePaid());
    const outcomes = await Promise.all([
      call(annulPath,{...correction,correccionSinDevolucion:true}),
      call(annulPath,{...correction,correccionSinDevolucion:true})
    ]);
    assert.deepEqual(outcomes.map(response=>response.status),[200,200]);
    const updated = await outcomes[0].json();
    assert.equal(updated.pago.estado,'anulado');
    assert.equal(BigInt(await livePaid()),beforeCorrection-5001n);
    const corrected = await (await call(root)).json();
    assert.deepEqual(corrected.historial[0].arqueo,history[0].arqueo);
    assert.equal(corrected.correcciones.length,1);
    assert.equal(corrected.correcciones[0].pago_id,movement);
    assert.equal(corrected.correcciones[0].monto_centavos,'5001');
    const correctionAudit = (await pool.query("select count(*)::int as n from eventos_administrativos where entidad_id=$1 and accion='corregir_cobro_cerrado'",[movement])).rows[0].n;
    assert.equal(correctionAudit,1);
    const sameDay = await call(root+'/abrir',{id:randomUUID(),inicial:{ARS:'11'}});
    assert.equal(sameDay.status,409);
    assert.equal((await sameDay.json()).error,'Ya se abrió la caja hoy: hay un solo turno por día.');
    await pasarAlDiaSiguiente();
    assert.equal((await call(root+'/abrir',{id:randomUUID(),inicial:{ARS:'11'}})).status,200);
    assert.deepEqual((await current()).esperado,{ARS:'1100'});

    const legacyShift=randomUUID();
    await pool.query(`insert into caja_sesiones(id,abierta_por,inicial,cerrada_en,cerrada_por,arqueo)
      values($1,'admin','{}',now(),'admin','{"diferencia":{"ARS":"0"}}')`,[legacyShift]);
    const legacyClose=await call(root+'/cerrar',{sesionId:legacyShift,contado:{ARS:'0'}});
    assert.equal(legacyClose.status,409);
    assert.equal((await legacyClose.json()).error,'La caja ya fue cerrada. Consultá su arqueo.');
    assert.deepEqual((await pool.query('select arqueo from caja_sesiones where id=$1',[legacyShift])).rows[0].arqueo,
      {diferencia:{ARS:'0'}});
    await adulterar(pool,'delete from caja_sesiones where id=$1',[legacyShift]);

    const cierres = root+'/cierres';
    assert.equal((await call(cierres,undefined,'')).status,401);
    for (const query of ['?desde=2027-02-30','?desde=2027-08-02&hasta=2027-08-01','?pagina=0']) {
      assert.equal((await call(cierres+query)).status,400);
    }
    await pool.query(`insert into caja_sesiones(id,abierta_en,abierta_por,inicial,cerrada_en,cerrada_por,arqueo)
      select gen_random_uuid(),timestamp with time zone '2027-08-02 02:00Z','ficticio','{}',
        timestamp with time zone '2027-08-02 02:59Z','ficticio',case when n=1 then ($1::jsonb-'ingresosPorUnidad') #- '{egresos,0,tipo}'
          when n=2 then jsonb_set($1::jsonb,'{ingresosPorUnidad}','[]')
          when n=3 then jsonb_set($1::jsonb,'{ingresosPorUnidad}','null')
          when n=4 then jsonb_set($1::jsonb,'{egresos,0,tipo}',to_jsonb('retiro'::text))
          else $1::jsonb end
      from generate_series(1,22) n`,
      [JSON.stringify(history[0].arqueo)]);
    await pool.query(`insert into caja_sesiones(id,abierta_en,abierta_por,inicial,cerrada_en,cerrada_por,arqueo)
      values(gen_random_uuid(),'2027-08-02 02:55Z','ficticio','{}','2027-08-02 03:00Z','ficticio',$1::jsonb)`,
      [JSON.stringify(history[0].arqueo)]);
    const range = cierres+'?desde=2027-08-01&hasta=2027-08-01';
    const first = await (await call(range)).json();
    const second = await (await call(range+'&pagina=2')).json();
    assert.equal(first.haySiguiente,true);
    assert.equal(second.haySiguiente,false);
    assert.equal(first.cierres.length,20);
    assert.equal(second.cierres.length,2);
    assert.equal(new Set([...first.cierres,...second.cierres].map(row=>row.id)).size,22);
    assert.ok([...first.cierres,...second.cierres].every(row=>new Date(row.cerrada_en).toISOString()==='2027-08-02T02:59:00.000Z'));
    assert.deepEqual(first.resumen,second.resumen);
    assert.deepEqual(first.ingresosPorUnidad,second.ingresosPorUnidad);
    const qrByUnit=first.ingresosPorUnidad.filter(row=>row.medio==='qr');
    assert.equal(qrByUnit.find(row=>row.unidad==='sin_desglose').centavos,String(3321*3));
    assert.equal(qrByUnit.find(row=>row.unidad!=='sin_desglose').centavos,String(3321*19));

    for (const total of first.resumen) {
      const breakdown=first.ingresosPorUnidad.filter(row=>row.moneda===total.moneda&&row.medio===total.medio);
      assert.equal(breakdown.reduce((sum,row)=>sum+BigInt(row.centavos),0n),BigInt(total.ingresos));
    }

    assert.deepEqual(first.arqueos,second.arqueos);
    assert.deepEqual(first.arqueos,[
      {moneda:'ARS',cierres:22,sobrante:'0',faltante:'132'},
      {moneda:'USD',cierres:22,sobrante:'0',faltante:'0'}
    ]);
    assert.deepEqual(first.correcciones,[]);
    const legacyArqueo={ingresos:{},egresos:null,devoluciones:'sin registro',diferencia:{ARS:'sin registro'}};
    await pool.query(`insert into caja_sesiones(id,abierta_en,abierta_por,inicial,cerrada_en,cerrada_por,arqueo)
      values(gen_random_uuid(),'2027-08-03 14:00Z','ficticio','{}','2027-08-03 15:00Z','ficticio',$1::jsonb)`,
      [JSON.stringify(legacyArqueo)]);
    const legacyReport=await call(cierres+'?desde=2027-08-03&hasta=2027-08-03');
    assert.equal(legacyReport.status,200);
    const archived=await legacyReport.json();
    assert.equal(archived.cierres.length,1);
    assert.deepEqual(archived.cierres[0].arqueo,legacyArqueo);
    assert.deepEqual(archived.resumen,[]);
    assert.deepEqual(archived.ingresosPorUnidad,[]);
    assert.deepEqual(archived.arqueos,[]);
    assert.equal(archived.incompletos,1);
    await adulterar(pool,`update caja_sesiones
      set arqueo='{"ingresos":[],"egresos":[],"devoluciones":[],"diferencia":{"ARS":null,"USD":"-25"}}'
      where id=$1`,[archived.cierres[0].id]);
    const partialDifference = await (await call(cierres+'?desde=2027-08-03&hasta=2027-08-03')).json();
    assert.equal(partialDifference.incompletos,1);
    assert.deepEqual(partialDifference.arqueos,[{moneda:'USD',cierres:1,sobrante:'0',faltante:'25'}]);
    await adulterar(pool,`update caja_sesiones set arqueo =
      (arqueo #- '{diferencia,ARS}') || '{"esperado":{"ARS":"100","USD":"200"}}'
      where id=$1`,[archived.cierres[0].id]);
    const missingCurrency = await (await call(cierres+'?desde=2027-08-03&hasta=2027-08-03')).json();
    assert.equal(missingCurrency.incompletos,1);
    assert.deepEqual(missingCurrency.arqueos,partialDifference.arqueos);
    const allClosings = await (await call(cierres)).json();
    assert.ok(allClosings.correcciones.some(row=>row.cantidad===1&&row.centavos==='5001'));
    assert.deepEqual(first.resumen.find(row=>row.medio==='qr'),{
      moneda:'ARS',medio:'qr',ingresos:String(3321*22),egresos:'0',retiros:'0',devoluciones:'0'
    });
    assert.deepEqual(first.resumen.find(row=>row.moneda==='USD'),{
      moneda:'USD',medio:'efectivo',ingresos:String(101*22),egresos:String(555*22),retiros:'555',devoluciones:'0'
    });
    assert.ok([...first.cierres,...second.cierres].some(row=>!Object.hasOwn(row.arqueo,'ingresosPorUnidad')));

    const session=await call('/api/admin/login',{username:'agente4',password:process.env.EAA_AGENTE4_PASSWORD});
    assert.equal(session.status,200);
    const cashier=session.headers.get('set-cookie').split(';')[0];
    const read=async path=>{
      const result=await call(path,undefined,cashier);
      assert.equal(result.status,200,await result.clone().text());
      return result.json();
    };
    const found=await read(root+'/pasajeros?q=66727');
    assert.ok(found.pasajeros.some(row=>row.id===pax&&row.habilitado));
    const person=found.pasajeros.find(row=>row.id===pax);
    const byDisplayName=await read(root+'/pasajeros?'+new URLSearchParams({q:`${person.apellido}, ${person.nombre}`}));
    assert.ok(byDisplayName.pasajeros.some(row=>row.id===pax));
    assert.deepEqual((await read(root+'/pasajeros?q=%2C%2C')).pasajeros,[]);
    assert.deepEqual((await read(root+'/pasajeros?q=%25%25')).pasajeros,[]);
    const bySpacedName=await read(root+'/pasajeros?'+new URLSearchParams({q:`${person.nombre}   ${person.apellido}`}));
    assert.ok(bySpacedName.pasajeros.some(row=>row.id===pax));
    if(person.tutor) assert.ok((await read(root+'/pasajeros?'+new URLSearchParams({q:person.tutor}))).pasajeros.some(row=>row.id===pax));
    const {rows:[secondaryTutor]}=await pool.query(`insert into responsables(nombre,apellido,telefono)
      values('Ángela','Secundário ficticio','+54 (379) 555-1234') returning id`);
    await pool.query(`insert into pasajero_responsables(pasajero_id,responsable_id,vinculo,es_principal)
      values($1,$2,'Tutor',false)`,[pax,secondaryTutor.id]);
    const bySecondary=await read(root+'/pasajeros?'+new URLSearchParams({q:'Secundario ficticio, Angela'}));
    assert.deepEqual(bySecondary.pasajeros.map(row=>[row.id,row.tutor]),[[pax,'Ángela Secundário ficticio']]);
    const byPhone=await read(root+'/pasajeros?'+new URLSearchParams({q:'+54 379 555 1234'}));
    assert.deepEqual(byPhone.pasajeros.map(row=>[row.id,row.tutor]),[[pax,'Ángela Secundário ficticio']]);
    const byContract=await read(root+'/pasajeros?q=66727');
    assert.equal(byContract.pasajeros.find(row=>row.id===pax).tutor,person.tutor);
    for (const path of ['/api/admin/pagos','/api/google-sheets?sheet=PASAJEROS','/api/admin/finanzas/planes','/api/admin/atencion/inicio']) {
      assert.equal((await call(path,undefined,cashier)).status,403);
    }
    assert.equal((await call(root+'/pasajeros?q=x',undefined,cashier)).status,400);
    const activeSession=(await current()).id;
    const collect=root+'/pasajeros/'+pax+'/cobrar';
    const payment={id:randomUUID(),fecha:D0,monto:'16.01',medio:'efectivo',concepto:'Cobro ficticio por operador'};
    assert.equal((await call(collect,payment,cashier)).status,400);
    const cashierPayment=await call(collect,{...payment,cajaSesionId:activeSession},cashier);
    assert.equal(cashierPayment.status,201,await cashierPayment.clone().text());
    assert.equal((await call(collect,{...payment,cajaSesionId:activeSession},cashier)).status,200);
    const detail=await read(root+'/pasajeros/'+pax);
    const actualPayment=detail.pagos.find(row=>row.id===payment.id);
    assert.equal(actualPayment.disponible_centavos,'1601');
    assert.match(actualPayment._version,/^[0-9a-f]{64}$/);
    assert.equal((await call('/api/admin/pagos/'+payment.id+'/comprobante.pdf',undefined,cashier)).status,200);
    const annul=await call('/api/admin/pagos/'+payment.id+'/anular',{version:actualPayment._version,motivo:'Corrección ficticia del cajero'},cashier);
    assert.equal(annul.status,200,await annul.clone().text());
    assert.deepEqual((await current()).esperado,{ARS:'1100'});

    const dashboard='/api/admin/inicio-estudiantil';
    assert.equal((await call(dashboard,undefined,cashier)).status,403);
    assert.equal((await call(dashboard,undefined,'')).status,401);
    const before=(await (await call(dashboard)).json()).indicadores;
    assert.equal(before.pasajeros_activos,3);
    assert.ok(before.contratos_activos>0);
    const currentPayment={...payment,id:randomUUID(),fecha:before.fecha,monto:'25.56',medio:'transferencia',cajaSesionId:activeSession};
    assert.equal((await call(collect,currentPayment,cashier)).status,201);
    const after=(await (await call(dashboard)).json()).indicadores;
    assert.equal(BigInt(after.cobrado_hoy)-BigInt(before.cobrado_hoy),2556n);
    assert.equal(BigInt(after.cobrado_mes)-BigInt(before.cobrado_mes),2556n);
    assert.equal(after.transferencias_pendientes,before.transferencias_pendientes+1);
    const concurrentTourismId=randomUUID();
    assert.equal((await call(tourismPath,{...anonymous,id:concurrentTourismId,fecha:before.fecha,cajaSesionId:activeSession})).status,201);
    const {indicadores,actividad}=await (await call(dashboard)).json();
    assert.equal(indicadores.cobrado_hoy,after.cobrado_hoy);
    assert.equal(indicadores.transferencias_pendientes,after.transferencias_pendientes);
    assert.ok(actividad.some(row=>row.entidad==='pago_manual'&&row.actor_username==='agente4'));

    const sharedBankReference={...bank,referencia:'MOV-COMPETIDO-003',fechaAcreditacion:before.fecha};
    const competing=await Promise.all([
      call(root+'/conciliar',{...sharedBankReference,pagoId:currentPayment.id,monto:'25.56'},cashier),
      call(root+'/conciliar',{...sharedBankReference,pagoId:concurrentTourismId,monto:'30',
        cuenta:sharedBankReference.cuenta.toUpperCase(),referencia:sharedBankReference.referencia.toLowerCase()})
    ]);
    assert.deepEqual(competing.map(response=>response.status).sort(),[200,409]);
    assert.match((await competing.find(response=>response.status===409).json()).error,/referencia bancaria ya está conciliada/);
    const {rows:bankLinks}=await pool.query(`select c.pago_id,c.actor from conciliaciones_transferencia c
      join eventos_administrativos e on e.entidad_id=c.pago_id and e.actor_username=c.actor
      where lower(c.referencia)=lower($1) and e.accion='conciliar_transferencia'`,[sharedBankReference.referencia]);
    assert.deepEqual(bankLinks,[competing[0].status===200
      ?{pago_id:currentPayment.id,actor:'agente4'}
      :{pago_id:concurrentTourismId,actor:'admin'}]);
    const winner=competing[0].status===200?{pagoId:currentPayment.id,monto:'25.56'}:
      {pagoId:concurrentTourismId,monto:'30'};
    const retry=await call(root+'/conciliar',{...sharedBankReference,...winner},cashier);
    assert.equal(retry.status,200);
    const {rows:[verifiedBank]}=await pool.query(`select c.pago_id,c.actor,count(e.id)::int as eventos
      from conciliaciones_transferencia c join eventos_administrativos e on e.entidad_id=c.pago_id
      where lower(c.referencia)=lower($1) and e.accion='conciliar_transferencia' group by c.pago_id,c.actor`,
      [sharedBankReference.referencia]);
    assert.deepEqual(verifiedBank,{...bankLinks[0],eventos:1});


    const {rows:[withoutAccount]}=await pool.query(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,estado)
      select i.persona_id,i.viaje_id,i.grupo_id,i.contrato_id,'activo' from fichas_adhesion f
      join inscripciones i on i.id=f.inscripcion_id where f.pasajero_nombre='Mateo' returning id`);
    const blockedPayment={...currentPayment,id:randomUUID(),monto:'50',medio:'efectivo'};
    const beforeBlocked=await current();
    const blocked=await call(root+'/pasajeros/'+withoutAccount.id+'/cobrar',blockedPayment,cashier);
    assert.equal(blocked.status,409);
    assert.match((await blocked.json()).error,/plan confirmado/);
    const legacyBlocked=await call('/api/admin/pagos',{...blockedPayment,pasajeroId:withoutAccount.id});
    assert.equal(legacyBlocked.status,409);
    assert.match((await legacyBlocked.json()).error,/plan confirmado/);
    assert.equal((await pool.query('select id from pagos_manuales where id=$1',[blockedPayment.id])).rowCount,0);
    assert.deepEqual((await current()).esperado,beforeBlocked.esperado);

    const reviewed=await current();
    const cashPayment={...currentPayment,id:randomUUID(),monto:'2.50',medio:'efectivo'};
    assert.equal((await call(collect,cashPayment,cashier)).status,201);
    const closeInput={
      sesionId:activeSession,
      contado:{...Object.fromEntries(Object.keys(reviewed.esperado).map(code=>[code,'0'])),EUR:'2'}
    };
    const stale=await call(root+'/cerrar',{...closeInput,revisionArqueo:reviewed.revision_arqueo},cashier);
    assert.equal(stale.status,409);
    assert.match((await stale.json()).error,/efectivo esperado cambió/);
    const refreshed=await current();
    assert.equal(refreshed.id,activeSession);
    assert.equal(BigInt(refreshed.esperado.ARS)-BigInt(reviewed.esperado.ARS),250n);
    assert.notEqual(refreshed.revision_arqueo,reviewed.revision_arqueo);

    const beforeClose=refreshed.esperado;
    const incoming={...currentPayment,id:randomUUID(),monto:'1.23',medio:'efectivo'};
    const [receipt,closing]=await Promise.all([
      call(collect,incoming,cashier),
      call(root+'/cerrar',{...closeInput,revisionArqueo:refreshed.revision_arqueo},cashier)
    ]);
    assert.ok([201,409].includes(receipt.status),await receipt.clone().text());
    const booked=receipt.status===201;
    assert.equal(closing.status,booked?409:200,await closing.clone().text());
    if (booked) {
      const next=await current();
      assert.equal((await call(root+'/cerrar',{...closeInput,revisionArqueo:next.revision_arqueo},cashier)).status,200);
    }
    const {rows:[stored]} = await pool.query('select arqueo from caja_sesiones where id=$1',[activeSession]);
    assert.deepEqual(stored.arqueo.esperado,{...beforeClose,ARS:String(BigInt(beforeClose.ARS)+(booked?123n:0n)),EUR:'0'});
    assert.equal(stored.arqueo.contado.EUR,'200');
    assert.equal(stored.arqueo.diferencia.EUR,'200');
    assert.equal((await pool.query('select id from pagos_manuales where id=$1',[incoming.id])).rowCount,booked?1:0);

    await pool.query(`with nuevas_personas as (
      insert into personas(numero_documento,nombre,apellido)
      select (58000000+n)::text,'Pasajero ficticio','Paginación '||lpad(n::text,2,'0')
      from generate_series(1,45) n
      returning id
    )
    insert into pasajeros(persona_id,viaje_id)
    select np.id,p.viaje_id from nuevas_personas np cross join pasajeros p where p.id=$1`,[pax]);
    const buscar=async offset=>{
      const query=new URLSearchParams({q:'paginacion',offset:String(offset)});
      const response=await call(root+'/pasajeros?'+query,undefined,cashier);
      assert.equal(response.status,200);
      return response.json();
    };
    const firstPage=await buscar(0);
    const secondPage=await buscar(firstPage.next);
    const lastPage=await buscar(secondPage.next);
    assert.deepEqual([firstPage.next,secondPage.next,lastPage.next],[20,40,null]);
    const passengers=[...firstPage.pasajeros,...secondPage.pasajeros,...lastPage.pasajeros];
    assert.deepEqual(passengers.map(row=>row.numero_documento),
      Array.from({length:45},(_,index)=>String(58000001+index)));
    assert.ok(passengers.every(row=>row.habilitado===false));

    await pasarAlDiaSiguiente();
    const opened=await call(root+'/abrir',{id:randomUUID(),inicial:{ARS:'0'}},cashier);
    assert.equal(opened.status,200);
    const {registro:{id:directorySession}}=await opened.json();
    await pool.query(`insert into pagos_manuales
      (id,fecha,monto_centavos,medio,concepto,actor_username,caja_sesion_id,paquete_turismo,cliente_turismo,tipo_cobro_turismo)
      select gen_random_uuid(),'2027-07-12',100,'transferencia','Cobro ficticio','agente4',$1,'Paquete ficticio',
        case when n=26 then 'ZÁRATE Cliente ficticio' else 'Cliente ficticio '||lpad(n::text,2,'0') end,'sena'
      from generate_series(1,26) n`,[directorySession]);
    const directoryDay='?desde=2027-07-12&hasta=2027-07-12';
    const directory=(await (await call(tourismPath+directoryDay,undefined,cashier)).json());
    assert.equal(directory.masClientes,true);
    assert.equal(directory.clientes.length,25);
    assert.ok(directory.clientes.every(row=>!row.nombre.includes('ZÁRATE')));
    const narrowed=await (await call(tourismPath+directoryDay+'&q=zarate',undefined,cashier)).json();
    assert.equal(narrowed.masClientes,false);
    assert.deepEqual(narrowed.clientes,[{nombre:'ZÁRATE Cliente ficticio',cobros:1}]);
    assert.equal(narrowed.pagos.length,1);

  } finally {
    if (server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
});
