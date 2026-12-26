const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true'});
const db=require('../lib/db');
const {crearPoolLocal}=require('./helpers/pglite-pool');

const modulos=['academic','attention','bank-accounts','business-directory','cash-register','payments-ledger','student-refinancing','student-withdrawals'];

test('todas las búsquedas usan el mismo plegado de acentos y eñes',()=>{
  for(const nombre of modulos) {
    const fuente=fs.readFileSync(path.join(__dirname,'../lib',nombre+'.js'),'utf8');
    assert.match(fuente,/require\('\.\/search-fold'\)/,nombre+' debe usar lib/search-fold.js');
    assert.doesNotMatch(fuente,/translate\(/,nombre+' no debe tener su propio translate()');
  }
});

test('«Nunez» encuentra «Núñez» en cuentas bancarias y en Caja',async()=>{
  const pool=await crearPoolLocal();
  db.__test.setPool(pool);
  try {
    const {fold}=require('../lib/search-fold');
    const {rows:[plegado]}=await pool.query(`select ${fold("'ÁÉÍÓÚÜÑ áéíóúüñ'")} as texto`);
    assert.equal(plegado.texto,'aeiouun aeiouun');

    await pool.query("insert into cuentas_bancarias(id,nombre,moneda) values($1,'Cuenta Núñez ficticia','ARS')",[randomUUID()]);
    const bancos=require('../lib/bank-accounts');
    for(const q of ['Nunez','NUÑEZ','núñez']) {
      const {cuentas}=await bancos.list(new URLSearchParams({q}));
      assert.deepEqual(cuentas.map(row=>row.nombre),['Cuenta Núñez ficticia'],'cuentas bancarias con q='+q);
    }

    const {rows:[persona]}=await pool.query("insert into personas(numero_documento,nombre,apellido) values('99008801','Pasajera','Peña Núñez') returning id");
    const {rows:[viaje]}=await pool.query("insert into viajes(categoria,destino,titulo) values('estudiantil','Prueba','Viaje ficticio') returning id");
    await pool.query('insert into pasajeros(persona_id,viaje_id) values($1,$2)',[persona.id,viaje.id]);
    const caja=require('../lib/cash-register');
    for(const q of ['Pena Nunez','peña núñez']) {
      const {pasajeros}=await caja.findPassengers(new URLSearchParams({q}));
      assert.deepEqual(pasajeros.map(row=>row.apellido),['Peña Núñez'],'Caja con q='+q);
    }
  } finally {
    await pool.close();
  }
});

test('Atención, mora, bajas y refinanciaciones encuentran a la persona como la escriba la oficina',async()=>{
  const pool=await crearPoolLocal();
  db.__test.setPool(pool);
  try {
    await require('./helpers/demo-estudiantil').seedStudentDemo(pool,{withDelinquency:true});
    const {rows:[pax]}=await pool.query("select p.id,p.persona_id,p.contrato_id from pasajeros p join personas pe on pe.id=p.persona_id where pe.nombre='Bruno'");
    await pool.query("update personas set nombre='Ángela',apellido='Núñez Peña',numero_documento='45123456' where id=$1",[pax.persona_id]);
    await pool.query("update fichas_adhesion f set pasajero_nombre='Ángela',pasajero_apellido='Núñez Peña',pasajero_numero_documento='45123456' from inscripciones i where i.id=f.inscripcion_id and i.pasajero_id=$1",[pax.id]);
    const {rows:[numbers]}=await pool.query(`select ci.numero as individual,ce.numero::text as cliente from contratos_individuales ci
      join clientes_estudiantiles ce on ce.persona_id=$2 where ci.pasajero_id=$1`,[pax.id,pax.persona_id]);
    await pool.query("insert into solicitudes_baja(id,pasajero_id,canal,motivo,registrada_por) values($1,$2,'presencial','Motivo ficticio','admin')",[randomUUID(),pax.id]);
    await pool.query("insert into solicitudes_refinanciacion(id,pasajero_id,motivo,registrada_por) values($1,$2,'Motivo ficticio','admin')",[randomUUID(),pax.id]);
    const attention=require('../lib/attention');
    const listas={
      pasajeros:attention.passengers,fichas:attention.fichas,mora:attention.delinquencyQueue,
      bajas:require('../lib/student-withdrawals').queue,refinanciaciones:require('../lib/student-refinancing').queue
    };
    const escritas=['Ángela Núñez','Núñez Peña, Ángela','nunez pena,angela','Nuñez Peña Angela','ANGELA','nunez','45123456','45.123.456','45 123 456','45.123',
      numbers.individual,numbers.cliente];
    for(const [lista,buscar] of Object.entries(listas)) for(const q of escritas) {
      const {rows}=await buscar(new URLSearchParams({q}));
      assert.ok(rows.some(row=>row.nombre==='Ángela'),lista+' con q='+q);
      if(/n.*gela|nunez/i.test(q)) assert.equal(rows.length,1,lista+' no debe traer a otras personas con q='+q);
    }
    for(const [lista,buscar] of Object.entries(listas)) {
      assert.equal((await buscar(new URLSearchParams({q:'Persona inexistente'}))).rows.length,0,lista);
      assert.equal((await buscar(new URLSearchParams({q:'99.999.999'}))).rows.length,0,lista);
    }
    await pool.query("update colegios set nombre='Colegio San José, Goya'");
    for(const q of ['san jose goya','San José, Goya','66727']) {
      assert.equal((await attention.contractDirectory(new URLSearchParams({q}))).rows.length,1,'contratos con q='+q);
    }
  } finally {
    await pool.close();
  }
});
