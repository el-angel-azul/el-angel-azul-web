// Recargo por pago fuera de término: se cobra junto con la cuota y nunca baja la deuda del viaje.
require('./helpers/sin-secretos');
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true'});
const db=require('../lib/db');
const accounts=require('../lib/student-accounts');
const attention=require('../lib/attention');
const cash=require('../lib/cash-register');
const delinquency=require('../lib/student-delinquency');
const ledger=require('../lib/payments-ledger');
const extras=require('../lib/contract-extras-account');
const reincorporation=require('../lib/student-reincorporation');
const withdrawals=require('../lib/student-withdrawals');
const surcharge=require('../lib/installment-surcharge');
const receipt=require('../lib/payment-receipt');
const {PDFDocument,decodePDFRawStream}=require('pdf-lib');

const CUOTA=24800000,RECARGO=2000000;
let pool,trip,group,contract,shift,dni=46200000;
const one=async(sql,params)=>(await pool.query(sql,params)).rows[0].id;

// Cuotas de $248.000 que vencen el 10 y llevan $20.000 desde el 16.
async function plan(meses=['2026-03','2026-04','2026-05'],recargo='20000',dias=['10','16'],importe=248000) {
  const id=await one('insert into planes_pago(contrato_id,nombre,cuotas) values($1,$2,$3) returning id',[contract,'Plan ficticio '+randomUUID(),meses.length]);
  const current=(await accounts.plans()).find(row=>row.id===id);
  return accounts.configure(id,{version:0,planVersion:current.planVersion,moneda:'ARS',total:String(importe*meses.length),condiciones:'',
    cuotas:meses.map((mes,i)=>({concepto:'Cuota '+(i+1),vencimiento:mes+'-'+dias[0],monto:String(importe),
      ...(recargo?{segundoVencimiento:mes+'-'+dias[1],recargoSegundo:recargo}:{})}))},'admin');
}
async function pasajero(configured) {
  configured??=await plan();
  const person=await one("insert into personas(nombre,apellido,numero_documento) values('Pasajero','Ficticio',$1) returning id",[String(dni++)]);
  const pax=await one(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado)
    values($1,$2,$3,$4,$5,'activo') returning id`,[person,trip,group,contract,configured.id]);
  await accounts.confirm(pax,{planId:configured.id,version:configured.version,planVersion:configured.planVersion},'admin');
  return pax;
}
const cuotas=async pax=>(await accounts.summary(pax)).cuotas;
async function cobrar(pax,monto,fecha,numeros=[1],extra={}) {
  const rows=await cuotas(pax);
  const input={id:randomUUID(),pasajeroId:pax,fecha,monto,medio:'efectivo',concepto:'Pago de viaje',cajaSesionId:shift,
    cuotaIds:numeros.map(numero=>rows.find(row=>row.numero===numero).id),...extra};
  return {...(await ledger.create(input,'agente4')).pago,input};
}
async function cuenta(pax) {
  const data=await accounts.summary(pax);
  return {saldo:Number(data.saldo_centavos),pagado:Number(data.pagado_centavos),sinImputar:Number(data.sin_imputar_centavos),
    recargos:Number(data.recargos_centavos),estados:data.cuotas.map(row=>row.estado),pendientes:data.cuotas.map(row=>Number(row.pendiente_centavos))};
}
async function pdfText(bytes) {
  const pdf=await PDFDocument.load(bytes);
  return pdf.getPages().flatMap(page=>page.node.Contents().asArray()).flatMap(ref=>[...Buffer.from(decodePDFRawStream(pdf.context.lookup(ref)).decode())
    .toString().matchAll(/<([a-f0-9]+)> Tj/gi)].map(match=>Buffer.from(match[1],'hex').toString('latin1'))).join(' ');
}
const anular=async id=>ledger.annul(id,{motivo:'Anulación ficticia',version:(await ledger.list()).find(row=>row.id===id)._version},'agente4');

test.before(async()=>{
  pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'?await require('./helpers/postgres-local').crearPostgresLocal()
    :await require('./helpers/pglite-pool').crearPoolLocal();
  db.__test.setPool(pool);
  const school=await one("insert into colegios(nombre) values('Colegio ficticio recargos') returning id");
  trip=await one("insert into viajes(categoria,destino,titulo) values('estudiantil','Destino ficticio','Viaje ficticio recargos') returning id");
  group=await one("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5','A') returning id",[trip,school]);
  contract=await one("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,'RECARGOS','activo') returning id",[trip,group]);
  await delinquency.configure(contract,{vigenteDesde:'2026-01-01',calendarioHasta:'2030-12-31',diasHabiles:10,feriados:[]},'admin');
  shift=randomUUID();
  await cash.open({id:shift,inicial:{ARS:'0'}},'agente4');
});
test.after(async()=>{await pool?.close();});

test('cobrar 268.000 el 16 paga la cuota y el recargo, y el saldo del viaje baja solo 248.000',async()=>{
  const pax=await pasajero();
  const pago=await cobrar(pax,'268000','2026-03-16');
  assert.deepEqual(await cuenta(pax),{saldo:2*CUOTA,pagado:CUOTA,sinImputar:0,recargos:RECARGO,
    estados:['pagada','vencida','vencida'],pendientes:[0,CUOTA,CUOTA]});
  assert.equal(pago.monto_centavos,'26800000','el cobro conserva lo que entregó la familia');
  assert.equal(pago.recargo_centavos,String(RECARGO));
});

test('el 15 inclusive no hay recargo: lo que sobra queda para el viaje',async()=>{
  const justo=await pasajero();
  await cobrar(justo,'248000','2026-03-15');
  assert.deepEqual([(await cuenta(justo)).recargos,(await cuenta(justo)).estados[0]],[0,'pagada']);
  const deMas=await pasajero();
  await cobrar(deMas,'268000','2026-03-15');
  assert.deepEqual([(await cuenta(deMas)).recargos,(await cuenta(deMas)).sinImputar],[0,RECARGO]);
});

test('el recargo corre desde el 16 aunque el vencimiento impreso, primero o segundo, sea posterior',async()=>{
  for(const [vence,segundo] of [['17','18'],['10','20']]) {
    const configured=await plan(['2026-08'],'20000',[vence,segundo]);
    const enTermino=await pasajero(configured),tarde=await pasajero(configured);
    await cobrar(enTermino,'248000','2026-08-15');
    assert.deepEqual([(await cuenta(enTermino)).recargos,(await cuenta(enTermino)).saldo],[0,0],vence);
    assert.equal((await cuotas(tarde))[0].recargo_desde,'2026-08-16');
    await cobrar(tarde,'268000','2026-08-16');
    assert.deepEqual([(await cuenta(tarde)).recargos,(await cuenta(tarde)).saldo],[RECARGO,0],vence);
  }
  assert.equal(surcharge.secondDue('2026-08-17'),'2026-08-18');
  assert.equal(surcharge.secondDue('2026-08-10'),'2026-08-16');
});

test('una parte antes del 15 y el resto después paga el recargo entero',async()=>{
  const pax=await pasajero();
  await cobrar(pax,'100000','2026-03-14');
  assert.equal((await cuenta(pax)).recargos,0);
  await cobrar(pax,'168000','2026-03-16');
  const {recargos,estados,pagado,sinImputar}=await cuenta(pax);
  assert.deepEqual([recargos,estados[0],pagado,sinImputar],[RECARGO,'pagada',CUOTA,0]);
});

test('un pago tardío incompleto cubre primero el recargo y después la cuota',async()=>{
  const pax=await pasajero();
  const pago=await cobrar(pax,'100000','2026-03-16');
  assert.equal(pago.recargo_centavos,String(RECARGO));
  const parcial=await cuenta(pax);
  assert.deepEqual([parcial.recargos,parcial.pagado,parcial.pendientes[0]],[RECARGO,8000000,CUOTA-8000000]);
  await cobrar(pax,'168000','2026-03-20');
  const {recargos,estados,pagado}=await cuenta(pax);
  assert.deepEqual([recargos,estados[0],pagado],[RECARGO,'pagada',CUOTA],'completado, el total no depende del orden');
});

test('desde el 16 la cuota de 100.000 cuesta 120.000 y sigue impaga hasta cubrirlos',async()=>{
  const configured=await plan(['2026-03'],'20000',['10','16'],100000);
  const pax=await pasajero(configured);
  const al=async fecha=>{
    const {cuotas:[row],saldo_centavos}=await accounts.summary(pax,fecha);
    return [row.precio_centavos,row.recargo_incluido_centavos,row.a_pagar_centavos,row.estado,saldo_centavos].map(value=>/^\d+$/.test(value)?Number(value)/100:value);
  };
  assert.deepEqual(await al('2026-03-15'),[100000,0,100000,'vencida',100000]);
  assert.deepEqual(await al('2026-03-16'),[120000,20000,120000,'vencida',100000]);
  await cobrar(pax,'50000','2026-03-16');
  assert.deepEqual(await al('2026-03-20'),[120000,20000,70000,'vencida',70000]);
  await cobrar(pax,'50000','2026-03-20');
  assert.deepEqual(await al('2026-03-20'),[120000,20000,20000,'vencida',20000],'con 100.000 todavía no está paga');
  await cobrar(pax,'20000','2026-03-21');
  assert.deepEqual(await al('2026-03-21'),[120000,20000,0,'pagada',0]);
});

test('un pago a tiempo de 50.000 deja 70.000 desde el 16',async()=>{
  const pax=await pasajero(await plan(['2026-03'],'20000',['10','16'],100000));
  await cobrar(pax,'50000','2026-03-14');
  const pagar=async fecha=>(await accounts.summary(pax,fecha)).cuotas[0].a_pagar_centavos;
  assert.deepEqual([await pagar('2026-03-15'),await pagar('2026-03-16')],['5000000','7000000']);
});

test('no se anula el cobro que pagó el recargo si dejaría la cuota paga sin él',async()=>{
  const pax=await pasajero(await plan(['2026-03'],'20000',['10','16'],100000));
  const recargo=await cobrar(pax,'20000','2026-03-16'),resto=await cobrar(pax,'100000','2026-03-20');
  await assert.rejects(anular(recargo.id),error=>error.statusCode===409&&/Anulá primero el cobro posterior/.test(error.message));
  await anular(resto.id);
  await anular(recargo.id);
  assert.deepEqual([(await cuenta(pax)).pendientes,(await cuenta(pax)).recargos],[[10000000],0]);
  // Si el resto se pagó a tiempo, el recargo no correspondía y se puede anular.
  const otro=await pasajero(await plan(['2026-03'],'20000',['10','16'],100000));
  const demas=await cobrar(otro,'20000','2026-03-16');
  await cobrar(otro,'100000','2026-03-20',[1],{medio:'transferencia',fechaTransferencia:'2026-03-15'});
  await anular(demas.id);
  assert.deepEqual([(await cuenta(otro)).estados,(await cuenta(otro)).recargos],[['pagada'],0]);
});

test('el recargo se paga una sola vez por cuota, aunque se deba varios meses',async()=>{
  const pax=await pasajero();
  await cobrar(pax,'100000','2026-04-20');
  await cobrar(pax,'100000','2026-06-20');
  await cobrar(pax,'68000','2026-09-20');
  const {recargos,estados,sinImputar}=await cuenta(pax);
  assert.deepEqual([recargos,estados[0],sinImputar],[RECARGO,'pagada',0]);
});

test('vale la fecha de la transferencia y no la de la carga',async()=>{
  const antes=await pasajero(),despues=await pasajero();
  const pago=await cobrar(antes,'248000','2026-03-17',[1],{medio:'transferencia',fechaTransferencia:'2026-03-15'});
  assert.equal(pago.fecha_transferencia,'2026-03-15');
  assert.deepEqual([(await cuenta(antes)).recargos,(await cuenta(antes)).estados[0]],[0,'pagada']);
  await cobrar(despues,'268000','2026-03-17',[1],{medio:'transferencia',fechaTransferencia:'2026-03-16'});
  assert.equal((await cuenta(despues)).recargos,RECARGO);
  const rejected=error=>error.statusCode===400;
  const otro=await pasajero();
  await assert.rejects(cobrar(otro,'1','2026-03-17',[],{medio:'transferencia',fechaTransferencia:'2026-03-18'}),rejected);
  await assert.rejects(cobrar(otro,'1','2026-03-17',[],{fechaTransferencia:'2026-03-10'}),rejected,'solo para transferencias');
  await assert.rejects(cobrar(otro,'1','2026-03-17',[],{medio:'transferencia',fechaTransferencia:'2026-02-30'}),rejected);
});

test('varias cuotas atrasadas en un solo cobro pagan un recargo cada una, de la más vieja a la más nueva',async()=>{
  const pax=await pasajero();
  await cobrar(pax,'804000','2026-07-01',[3,1,2]);
  assert.deepEqual(await cuenta(pax),{saldo:0,pagado:3*CUOTA,sinImputar:0,recargos:3*RECARGO,
    estados:['pagada','pagada','pagada'],pendientes:[0,0,0]});
  const parcial=await pasajero();
  await cobrar(parcial,'300000','2026-04-12',[1,2]);
  const {recargos,estados,pendientes}=await cuenta(parcial);
  assert.deepEqual([recargos,estados[0],pendientes[1]],[RECARGO,'pagada',CUOTA-3200000],'abril está en término');
});

test('imputar después un cobro sin cuota separa el recargo según la fecha en que pagó',async()=>{
  const pax=await pasajero(),cuotaId=(await cuotas(pax))[0].id;
  const pago=await cobrar(pax,'268000','2026-03-16',[]);
  assert.equal((await cuenta(pax)).recargos,0);
  const input={id:randomUUID(),pagoId:pago.id,cuotaId,monto:'268000'};
  assert.equal((await accounts.allocate(input,'agente4')).creada,true);
  assert.equal((await accounts.allocate(input,'agente4')).creada,false,'un reintento no cobra dos veces');
  await assert.rejects(accounts.allocate({...input,monto:'248000'},'agente4'),error=>error.statusCode===409);
  const {recargos,estados,sinImputar,saldo}=await cuenta(pax);
  assert.deepEqual([recargos,estados[0],sinImputar,saldo],[RECARGO,'pagada',0,2*CUOTA]);
});

test('reintentar el mismo cobro no repite la cuota ni el recargo',async()=>{
  const pax=await pasajero();
  const {input}=await cobrar(pax,'268000','2026-03-16');
  assert.equal((await ledger.create(input,'agente4')).creado,false);
  assert.equal((await cuenta(pax)).recargos,RECARGO);
});

test('anular el cobro deshace la cuota y el recargo',async()=>{
  const pax=await pasajero();
  const inicial=await cuenta(pax);
  const pago=await cobrar(pax,'268000','2026-03-16');
  await anular(pago.id);
  assert.deepEqual(await cuenta(pax),inicial);
  await cobrar(pax,'268000','2026-03-20');
  assert.deepEqual([(await cuenta(pax)).recargos,(await cuenta(pax)).estados[0]],[RECARGO,'pagada'],'se puede volver a cobrar');
});

test('las cuotas sin recargo cargado siguen sin recargo',async()=>{
  const pax=await pasajero(await plan(['2026-03'],''));
  await cobrar(pax,'248000','2026-06-01');
  assert.deepEqual([(await cuenta(pax)).recargos,(await cuenta(pax)).saldo],[0,0]);
});

test('el viaje suspendido por mora se rehabilita pagando el recargo de cada cuota vencida',async()=>{
  const pax=await pasajero(await plan(['2026-03','2026-04']));
  assert.equal((await accounts.summary(pax)).mora.estado,'suspendido');
  await cobrar(pax,'496000','2026-07-01',[1,2]);
  await assert.rejects(accounts.rehabilitate(pax,{motivo:'Pagó sin recargo'},'agente4'),error=>error.statusCode===409);
  await cobrar(pax,'40000','2026-07-01',(await cuotas(pax)).filter(row=>row.estado!=='pagada').map(row=>row.numero));
  assert.deepEqual([(await cuenta(pax)).recargos,(await cuenta(pax)).saldo],[2*RECARGO,0]);
  await accounts.rehabilitate(pax,{motivo:'Pagó cuotas y recargos'},'agente4');
  assert.equal((await accounts.summary(pax)).mora.estado,'al_dia');
});

test('en la reincorporación el recargo cobrado no cuenta como pagado ni se suma el impago',async()=>{
  const pax=await pasajero();
  await cobrar(pax,'268000','2026-03-16');
  const simulacion=await reincorporation.simulate(pax,new URLSearchParams({monto:'1000000',cuotas:'2'}));
  assert.equal(simulacion.pagado_centavos,String(CUOTA));
  assert.equal(simulacion.saldo_centavos,'75200000');
  const {cuotas:nuevas,huella}=simulacion;
  assert.ok(nuevas.every(row=>row.recargo_segundo_centavos===String(RECARGO)&&row.segundo_vencimiento===surcharge.secondDue(row.vencimiento)));
  await reincorporation.record(pax,{id:randomUUID(),motivo:'Reincorporación ficticia',confirmada:true,monto:'1000000',huella,
    cuotas:nuevas.map(row=>({vencimiento:row.vencimiento,monto:String(Number(row.monto_centavos)/100)}))},'admin');
  const despues=await cuenta(pax);
  assert.deepEqual([despues.pagado,despues.saldo,despues.recargos,despues.sinImputar],[CUOTA,75200000,RECARGO,0]);
});

test('en la baja el recargo cobrado va aparte de lo pagado por el viaje',async()=>{
  const pax=await pasajero();
  await cobrar(pax,'268000','2026-03-16');
  const requestId=randomUUID();
  await withdrawals.open(pax,{id:requestId,canal:'presencial',motivo:'Baja ficticia de prueba'},'admin');
  await withdrawals.decide(pax,requestId,{estado:'autorizada',nombreAutoriza:'Dueño ficticio',decision:'Autoriza la baja ficticia',decisionConfirmada:true},'admin');
  const liquidar=(retencion,pagadoCentavos=String(CUOTA))=>withdrawals.prepare(pax,requestId,{id:randomUUID(),revision:0,pagadoCentavos,
    saldoCentavos:String(2*CUOTA),clausula:'Cláusula ficticia',valorViaje:'744000',retencion,devolucion:'0'},'admin');
  await assert.rejects(liquidar('268000'),/superan lo efectivamente cobrado/);
  await assert.rejects(liquidar('0',String(CUOTA+RECARGO)),error=>error.statusCode===409);
  await liquidar('248000');
});

test('los opcionales quedan fuera de la cartera, y su recargo a mano no se mezcla con el del viaje',async()=>{
  const pax=await pasajero(),hoy=delinquency.todayInCordoba();
  const params=(extra={})=>new URLSearchParams({desde:'2026-03-16',hasta:hoy,q:'RECARGOS',...extra});
  const cartera=async()=>{
    const {filas,anulaciones,anulacionesSinFecha}=await accounts.portfolio(params());
    return {filas,anulaciones,anulacionesSinFecha,detalle:(await accounts.portfolio(params({exportar:'anulaciones'}))).detalleAnulaciones};
  };
  const recargosCaja=async()=>(await cash.status()).actual.recargos;
  const catalogo=await one("insert into opcionales_contrato(contrato_id,nombre,precio_centavos,actor_username) values($1,'Excursión ficticia',1000000,'admin') returning id",[contract]);
  const opcional=await one(`insert into opcionales_pasajero(id,opcional_id,pasajero_id,nombre,precio_centavos,actor_username)
    values($1,$2,$3,'Excursión ficticia',1000000,'admin') returning id`,[randomUUID(),catalogo,pax]);
  const leer=async()=>(await extras.read(pax)).opcionales[0];

  const antes=(await cartera()).filas[0];
  const viaje=await cobrar(pax,'268000','2026-03-16');
  const conViaje=await cartera();
  assert.equal(BigInt(conViaje.filas[0].cobrado)-BigInt(antes.cobrado),BigInt(CUOTA),'el recargo se resta una sola vez');
  assert.equal(BigInt(conViaje.filas[0].recargos)-BigInt(antes.recargos),BigInt(RECARGO));
  assert.equal((await leer()).total_centavos,'1000000','pagar tarde el viaje no encarece el opcional');

  await extras.finance(pax,{id:randomUUID(),opcionalId:opcional,recargo:'3000',revision:0,cuotas:[{vencimiento:'2026-03-10',monto:'13000'}]},'admin');
  const financiado=await leer(),cuentaViaje=await cuenta(pax),enCaja=await recargosCaja();
  assert.deepEqual([financiado.recargo_centavos,financiado.total_centavos],['300000','1300000']);
  await surcharge.configure({importe:'25000'},'admin');
  assert.deepEqual(await leer(),financiado,'el valor general no cambia lo escrito a mano');
  await surcharge.configure({importe:String(RECARGO/100)},'admin');

  // La cuota del opcional está vencida: se cobra lo financiado, sin el recargo del viaje.
  const pagar=(monto,extra={})=>extras.collect(pax,{id:randomUUID(),opcionalId:opcional,fecha:hoy,monto,moneda:'ARS',medio:'transferencia',...extra},'agente4');
  const pendiente=(await cuotas(pax)).find(row=>row.estado!=='pagada');
  await assert.rejects(pagar('13000',{cuotaIds:[pendiente.id]}),error=>error.statusCode===400&&/no paga cuotas del viaje/.test(error.message));
  await assert.rejects(pagar('13000.01'),error=>error.statusCode===409);
  const {pago}=await pagar('13000');
  assert.equal(pago.recargo_centavos,'0');
  assert.equal((await leer()).saldo_centavos,'0');
  assert.deepEqual(await cuenta(pax),cuentaViaje);
  assert.deepEqual(await recargosCaja(),enCaja,'el arqueo no suma el recargo del opcional al del viaje');
  assert.deepEqual(await cartera(),conViaje);

  await assert.rejects(accounts.allocate({id:randomUUID(),pagoId:pago.id,cuotaId:pendiente.id,monto:'1'},'admin'),/no está disponible/);
  await assert.rejects(pool.query('insert into recargos_cobrados(id,pago_id,cuota_id,monto_centavos,actor_username) values($1,$2,$3,1,$4)',
    [randomUUID(),pago.id,pendiente.id,'admin']),/opcional/);
  await anular(pago.id);
  assert.deepEqual(await cartera(),conViaje,'tampoco figura entre las anulaciones');

  await anular(viaje.id);
  const final=await cartera();
  assert.equal(final.filas[0].cobrado,antes.cobrado);
  assert.equal(final.detalle.find(row=>row.pago_id===viaje.id).monto,'26800000','la anulación informa el cobro completo');
});

test('la caja, el arqueo, el comprobante y los reportes muestran el recargo separado',async()=>{
  const pax=await pasajero();
  const base=(await cash.status()).actual;
  const pago=await cobrar(pax,'268000','2026-03-16');
  const {actual}=await cash.status();
  assert.equal(BigInt(actual.esperado.ARS)-BigInt(base.esperado.ARS),26800000n,'el efectivo entra completo');
  const enEfectivo=list=>BigInt(list.find(row=>row.medio==='efectivo')?.centavos||0);
  assert.equal(enEfectivo(actual.recargos)-enEfectivo(base.recargos),BigInt(RECARGO));

  const detalle=await cash.studentDetail(pax);
  assert.equal(detalle.recargos_centavos,String(RECARGO));
  assert.equal(detalle.pagos[0].recargo_centavos,String(RECARGO));
  assert.equal(detalle.pagos[0].disponible_centavos,'0');
  assert.equal(detalle.creditos.length,0);

  const texto=await pdfText(await receipt.generate(await ledger.receipt(pago.id)));
  assert.match(texto,/268\.000,00/);
  assert.match(texto,/Recargo por pago fuera de término: ARS\s20\.000,00/);
  assert.match(texto,/Viaje: ARS\s248\.000,00/);

  const params=new URLSearchParams({desde:'2026-03-16',hasta:'2026-03-16',q:'RECARGOS'});
  const [antes]=(await accounts.portfolio(params)).filas;
  await cobrar(pax,'268000','2026-04-16',[2]);
  await cobrar(await pasajero(),'268000','2026-03-16');
  const [cartera]=(await accounts.portfolio(params)).filas;
  assert.equal(BigInt(cartera.cobrado)-BigInt(antes.cobrado),BigInt(CUOTA));
  assert.equal(BigInt(cartera.recargos)-BigInt(antes.recargos),BigInt(RECARGO));
  assert.equal(cartera.sin_imputar,(await attention.contractStatement(contract)).sin_imputar);

  await cash.close({sesionId:shift,contado:{ARS:String(Number((await cash.status()).actual.esperado.ARS)/100)}},'agente4');
  const [cierre]=(await cash.closedSessions(new URLSearchParams())).cierres;
  assert.ok(enEfectivo(cierre.arqueo.recargos)>=BigInt(2*RECARGO));
  assert.equal(cierre.arqueo.diferencia.ARS,'0');
});

test('el valor general vale para lo nuevo: las cuotas ya cargadas conservan el suyo',async()=>{
  assert.equal((await surcharge.read()).importe_centavos,String(RECARGO));
  const pax=await pasajero();
  await surcharge.configure({importe:'25000'},'admin');
  assert.equal((await surcharge.read()).importe_centavos,'2500000');
  assert.equal((await cuotas(pax))[0].recargo_segundo_centavos,String(RECARGO));
  const [nueva]=(await reincorporation.simulate(pax,new URLSearchParams({monto:'1000000',cuotas:'2'}))).cuotas;
  assert.equal(nueva.recargo_segundo_centavos,'2500000');
  assert.equal(nueva.segundo_vencimiento.slice(0,8),nueva.vencimiento.slice(0,8));
  const {rows:[evento]}=await pool.query("select actor_username,detalle from eventos_administrativos where entidad='valor_recargo'");
  assert.deepEqual([evento.actor_username,evento.detalle],['admin',{antes:{importe_centavos:'2000000'},despues:{importe_centavos:'2500000'}}]);
  for(const importe of ['-1','abc','','1000000000']) await assert.rejects(surcharge.configure({importe},'admin'),error=>error.statusCode===400,importe);
  await surcharge.configure({importe:'0'},'admin');
  assert.equal((await reincorporation.simulate(pax,new URLSearchParams({monto:'1000000',cuotas:'2'}))).cuotas[0].segundo_vencimiento,undefined,'en cero no hay recargo');
});

test('la base rechaza un recargo repetido, ajeno o mayor que el cobro, y conserva los cobrados',async()=>{
  const pax=await pasajero(),otro=await pasajero();
  const [primera]=await cuotas(pax),[ajena]=await cuotas(otro);
  shift=null;
  const pago=await cobrar(pax,'30000','2026-03-16',[]);
  const insertar=(cuota,monto)=>pool.query('insert into recargos_cobrados(id,pago_id,cuota_id,monto_centavos,actor_username) values($1,$2,$3,$4,$5)',
    [randomUUID(),pago.id,cuota,monto,'agente4']);
  await assert.rejects(insertar(ajena.id,100),/mismo pasajero/);
  await assert.rejects(insertar(primera.id,RECARGO+1),/recargo de la cuota/);
  await insertar(primera.id,RECARGO);
  await assert.rejects(insertar(primera.id,1),/recargo de la cuota/);
  await assert.rejects(pool.query('insert into imputaciones_pagos(id,pago_id,cuota_id,monto_centavos,actor_username) values($1,$2,$3,$4,$5)',
    [randomUUID(),pago.id,primera.id,1000001,'agente4']),/supera el importe del cobro/);
  await assert.rejects(pool.query('update recargos_cobrados set monto_centavos=1'),/./);
  await assert.rejects(pool.query('delete from recargos_cobrados'),/./);
  const {rows}=await pool.query("select relname from pg_class where relname in ('recargos_cobrados','valor_recargo') and relrowsecurity");
  assert.equal(rows.length,2);
});
