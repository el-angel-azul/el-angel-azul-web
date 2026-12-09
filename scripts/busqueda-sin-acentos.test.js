const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true'});
const db=require('../lib/db');
const {crearPoolLocal}=require('./helpers/pglite-pool');

const modulos=['academic','bank-accounts','business-directory','cash-register','payments-ledger'];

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
