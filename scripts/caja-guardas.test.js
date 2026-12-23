const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true'});
const db=require('../lib/db');
const cash=require('../lib/cash-register');
const ledger=require('../lib/payments-ledger');
const {todayInCordoba}=require('../lib/student-delinquency');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {seedStudentDemo}=require('./helpers/demo-estudiantil');

let pool,bruno,shift;
const today=todayInCordoba();
const pay=(extra={})=>ledger.create({id:randomUUID(),pasajeroId:bruno,fecha:today,monto:'500',medio:'efectivo',
  concepto:'Cobro ficticio',cajaSesionId:shift,...extra},'agente4').then(result=>result.pago);
const annul=(pago,tourism=false)=>ledger.annul(pago.id,{motivo:'Error ficticio',version:pago._version},'agente4',tourism);
const withdraw=(monto,moneda='ARS')=>cash.expense({id:randomUUID(),sesionId:shift,moneda,monto,concepto:'Retiro ficticio',tipo:'retiro'},'agente4');
const expected=async()=>(await cash.status()).actual.esperado;

test.before(async()=>{
  pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'?await require('./helpers/postgres-local').crearPostgresLocal():await crearPoolLocal();
  db.__test.setPool(pool);
  await seedStudentDemo(pool);
  bruno=(await pool.query(`select p.id from pasajeros p join personas pe on pe.id=p.persona_id where pe.numero_documento='45996702'`)).rows[0].id;
  shift=randomUUID();
  await cash.open({id:shift,inicial:{ARS:'10'}},'agente4');
});
test.after(async()=>{await pool?.close();});

test('anular un cobro en efectivo del turno abierto exige que ese efectivo siga en la caja',async()=>{
  const payment=await pay();
  await withdraw('10.01');
  await assert.rejects(annul(payment),error=>error.statusCode===409&&/efectivo/i.test(error.message));
  assert.equal((await pool.query('select estado from pagos_manuales where id=$1',[payment.id])).rows[0].estado,'confirmado');
  assert.deepEqual(await expected(),{ARS:'49999'});
  await pay({monto:'0.01'});
  assert.equal((await annul(payment)).estado,'anulado','con el importe exacto disponible se anula');
  assert.deepEqual(await expected(),{ARS:'0'});
});

test('el control de efectivo al anular es por moneda y también rige en Turismo',async()=>{
  const dollars=await pay({monto:'100',moneda:'USD',cotizacion:'1000',cotizacionConfirmada:true});
  await pay({monto:'900000'});
  await withdraw('1','USD');
  await assert.rejects(annul(dollars),error=>error.statusCode===409,'los pesos no cubren dólares faltantes');
  const {pago:trip}=await ledger.create({id:randomUUID(),fecha:today,monto:'50',medio:'efectivo',moneda:'EUR',cotizacion:'1000',
    cotizacionConfirmada:true,cajaSesionId:shift,paquete:'Paquete ficticio',cliente:'Cliente ficticio',tipo:'sena'},'agente4',true);
  await withdraw('1','EUR');
  await assert.rejects(annul(trip,true),error=>error.statusCode===409);
});

test('anular una transferencia no depende del efectivo de la caja',async()=>{
  const transfer=await pay({monto:'99000000',medio:'transferencia'});
  assert.equal((await annul(transfer)).estado,'anulado');
});

test('la conciliación rechaza fechas de acreditación posteriores a hoy en Argentina',async()=>{
  const transfer=await pay({monto:'70',medio:'transferencia'});
  const tomorrow=new Date(Date.parse(today)+86400000).toISOString().slice(0,10);
  const bank={pagoId:transfer.id,cuenta:'Cuenta ficticia',referencia:'GUARDA-FECHA-001',moneda:'ARS',monto:'70'};
  await assert.rejects(cash.reconcile({...bank,fechaAcreditacion:tomorrow},'agente4'),error=>error.statusCode===400&&/futura|posterior/i.test(error.message));
  assert.equal((await cash.reconcile({...bank,fechaAcreditacion:today},'agente4')).fecha_acreditacion,today);
});

test('Transferencias busca por DNI, cliente, contrato y nombre, sin duplicar importes',async()=>{
  const {rows:[person]}=await pool.query(`select pe.nombre,pe.apellido,ci.numero as individual,ce.numero::text as cliente,co.codigo_contrato
    from pasajeros p join personas pe on pe.id=p.persona_id join contratos co on co.id=p.contrato_id
    join contratos_individuales ci on ci.pasajero_id=p.id join clientes_estudiantiles ce on ce.persona_id=pe.id where p.id=$1`,[bruno]);
  const transfer=await pay({monto:'31',medio:'transferencia',referencia:'Extracto, línea 7'});
  const find=async q=>cash.transfers(new URLSearchParams({q}));
  for(const q of ['45996702','45.996.702',person.cliente,person.individual,person.codigo_contrato,
    `${person.nombre} ${person.apellido}`,`${person.apellido} ${person.nombre}`,`${person.apellido}, ${person.nombre}`,
    'BRÚNO','extracto, linea 7',transfer.id]) {
    const {transferencias}=await find(q);
    assert.equal(transferencias.filter(row=>row.id===transfer.id).length,1,q);
  }
  const {pendientes}=await find(transfer.id);
  assert.deepEqual(pendientes,[{moneda:'ARS',cantidad:1,centavos:'3100'}]);
  assert.equal((await find('45996701')).transferencias.length,0,'otro pasajero no aparece');
});
