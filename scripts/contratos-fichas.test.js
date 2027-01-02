// Contratos y fichas: activar el viaje de un contrato activo y no aprobar fichas sin precio.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true'});
const db=require('../lib/db');
const attention=require('../lib/attention');
const {crearPoolLocal}=require('./helpers/pglite-pool');

let pool,school;
test.before(async()=>{
  pool=await crearPoolLocal();
  db.__test.setPool(pool);
  school=(await pool.query("insert into colegios(nombre) values('Colegio ficticio de contratos') returning id")).rows[0].id;
});
test.after(()=>pool?.close());

const tripState=async destino=>(await pool.query('select estado from viajes where destino=$1',[destino])).rows[0].estado;
async function group(id,viaje) {
  const saved=await db.saveGruposAdmin([{id,nivel:'Secundaria',viaje,colegio_id:school,curso:'5°',division:'A',estado:'Activo'}]);
  assert.deepEqual(saved.failed,[]);
}
async function contract(id,grupo,estado,codigo) {
  const saved=await db.saveContratosAdmin([{id,grupo_id:grupo,codigo_contrato:codigo,estado}],[],'admin');
  assert.deepEqual(saved.failed,[]);
}

test('guardar un contrato Activo activa su viaje nuevo y lo habilita para fichas',async()=>{
  await group('g-nuevo','Bariloche 2031');
  assert.equal(await tripState('Bariloche 2031'),'borrador');
  await contract('c-nuevo','g-nuevo','Borrador','FIC-1');
  assert.equal(await tripState('Bariloche 2031'),'borrador','un contrato en borrador no activa el viaje');
  await contract('c-nuevo','g-nuevo','Activo','FIC-1');
  assert.equal(await tripState('Bariloche 2031'),'activo');
  await pool.query('update contratos set inscripcion_abierta=true');
  assert.deepEqual((await attention.contracts()).map(row=>row.codigo_contrato),['FIC-1']);
});

test('un viaje dado de baja o compartido con Turismo no cambia al guardar el contrato',async()=>{
  await group('g-baja','Bariloche 2032');
  await pool.query("update viajes set estado='inactivo' where destino='Bariloche 2032'");
  await contract('c-baja','g-baja','Activo','FIC-2');
  assert.equal(await tripState('Bariloche 2032'),'inactivo');
  // Activar un viaje mixto lo publicaría en el catálogo: eso se decide en Turismo.
  await group('g-mixto','Bariloche 2033');
  await pool.query("update viajes set categoria='mixto' where destino='Bariloche 2033'");
  await contract('c-mixto','g-mixto','Activo','FIC-3');
  assert.equal(await tripState('Bariloche 2033'),'borrador');
});

test('no se crea un pasajero desde una ficha cuyo plan no tiene precio',async()=>{
  const {rows:[{id:contractId}]}=await pool.query("select id from contratos where legacy_id='c-nuevo'");
  const {rows:[plan]}=await pool.query("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan ficticio',1) returning id",[contractId]);
  const row={id:'pasajero-ficha',grupo_id:'g-nuevo',contrato_id:'c-nuevo',dni:'45999111',nombre:'Pasajera',apellido:'Ficticia',
    plan_pago_id:plan.id,estado:'Activo',observaciones:'Creado desde ficha de adhesión 11111111-1111-4111-8111-111111111111.'};
  for(const plan_pago_id of [plan.id,'']) {
    const blocked=await db.savePasajerosAdmin([{...row,plan_pago_id}]);
    assert.equal(blocked.updated,0);
    assert.match(blocked.failed[0].error,/no tiene precio/);
  }
  assert.equal((await pool.query('select count(*)::int as n from pasajeros')).rows[0].n,0);
  // El alta manual sigue permitida: el precio puede cargarse después.
  assert.deepEqual((await db.savePasajerosAdmin([{...row,observaciones:''}])).failed,[]);
  // Un pasajero que ya existía por una aprobación incompleta se puede seguir editando.
  await pool.query('update pasajeros set observaciones=$1',[row.observaciones]);
  assert.deepEqual((await db.savePasajerosAdmin([{...row,telefono:'3794000000'}])).failed,[]);
});

function attentionView() {
  const window={};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../assets/js/modules/attention.js'),'utf8'),{window,Intl,BigInt});
  return window.ElAngelAzulAttention;
}

test('se avisa cuántas cuotas del plan ya vencieron y no cubre lo pagado',()=>{
  const {overdueNotice}=attentionView();
  const rows=['2020-01-10','2020-02-10','2999-01-10'].map(vencimiento=>({vencimiento,monto_centavos:'10000'}));
  const notice=overdueNotice(rows);
  assert.match(notice,/2 de las 3 cuotas/);
  assert.match(notice,/200,00/);
  // Lo ya pagado se acredita desde la primera cuota.
  assert.match(overdueNotice(rows,'15000'),/1 de las 3 cuotas[\s\S]*50,00/);
  assert.equal(overdueNotice(rows,'20000'),'');
  assert.equal(overdueNotice(rows.slice(2)),'');
  assert.equal(overdueNotice(undefined),'');
});

test('al inscribir después del 15, la cuota de ese mes todavía no cuenta como vencida',()=>{
  const view=dia=>{
    const window={},{Date:Real}=globalThis;
    const Reloj=class extends Real {constructor(...args){super(...(args.length?args:[dia+'T12:00:00-03:00']));}};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../assets/js/modules/attention.js'),'utf8'),{window,Intl,BigInt,Date:Reloj});
    return window.ElAngelAzulAttention.overdueNotice;
  };
  const rows=['2026-06-10','2026-07-10','2026-08-10'].map(vencimiento=>({vencimiento,monto_centavos:'10000'}));
  assert.match(view('2026-07-15')(rows,0,'ARS',true),/2 de las 3 cuotas/);
  assert.match(view('2026-07-16')(rows,0,'ARS',true),/1 de las 3 cuotas/);
  assert.match(view('2026-07-16')(rows),/2 de las 3 cuotas/,'una refinanciación no corre la fecha');
});

test('un importe que el perfil no recibe no se muestra como cero',()=>{
  const {knownAmounts}=attentionView();
  const shown=JSON.parse(JSON.stringify(knownAmounts([['Oculto',undefined],['Cero real','0'],['Con dato','160000']])));
  assert.deepEqual(shown.map(([label])=>label),['Cero real','Con dato']);
});
