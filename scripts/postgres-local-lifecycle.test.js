const test=require('node:test');
const assert=require('node:assert/strict');

test('el clúster local espera el fin de todos los clientes principales y restaurados antes de cerrar',{
  skip:process.env.EAA_TEST_POSTGRES_LOCAL!=='1'
},async()=>{
  const pool=await require('./helpers/postgres-local').crearPostgresLocal();
  const ended=new Set(),errors=[];
  let clients=[];
  try {
    const restored=pool.restoreCopy();
    clients=await Promise.all([
      ...Array.from({length:8},()=>pool.connect()),
      ...Array.from({length:3},()=>restored.connect())
    ]);
    for(const client of clients) {
      client.once('end',()=>ended.add(client));
      // La prueba registra errores para exigir cero; el helper no los absorbe.
      client.on('error',error=>errors.push(error.code||error.name));
      client.release();
    }
    await Promise.all([pool.close(),pool.close()]);
    assert.equal(ended.size,clients.length,'close debe esperar Client.end, no solo Pool.end');
    assert.deepEqual(errors,[]);
    await pool.close();
  } finally {await pool.close();}
});
