const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readdirSync}=require('node:fs');
const {join}=require('node:path');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true'});
const db=require('../lib/db');
const {seedStudentDemo}=require('./helpers/demo-estudiantil');
const previo0089=require('./helpers/recargo-previo-0089');

test('las migraciones tienen prefijos únicos y consecutivos',()=>{
 const ids=readdirSync(join(__dirname,'../supabase/migrations')).filter(name=>name.endsWith('.sql')).sort().map(name=>Number(name.slice(0,4)));
 // La 0092 quedó sin usar: la baja automática es la 0094 porque se aplica después de la 0093.
 const reservadas=[92];
 const expected=Array.from({length:ids.at(-1)},(_,index)=>index+1);
 assert.deepEqual(ids,expected.filter(id=>!reservadas.includes(id)||ids.includes(id)));
});


test('0077 conserva reenvíos de 0076 y no inventa fechas para liquidaciones anteriores',async()=>{
 const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'
  ?await require('./helpers/postgres-local').crearPostgresLocal({hasta:76})
  :await require('./helpers/pglite-pool').crearPoolLocal({hasta:76});
 db.__test.setPool(pool);
 try {
  const {rows:[school]}=await pool.query("insert into colegios(nombre) values('Colegio ficticio migración 77') returning id");
  await pool.query("insert into viajes(categoria,nivel,destino,titulo,anio,estado) values('estudiantil','Secundaria','Bariloche 2027','Bariloche 2027',2027,'activo')");
  const ficha=(await db.insertFichaPublica(require('./helpers/ficha-ficticia')({colegioId:school.id,documento:'45111777'}),{})).id;
  const nonce=randomUUID();let sends=0;
  const options={configured:()=>false,prepare:async()=>({hash:null}),send:async()=>{sends++;}};
  await require('../lib/ficha-email-resend').resend(ficha,{id:nonce},'admin',options);
  const previous=(await pool.query('select * from reenvios_ficha where id=$1',[nonce])).rows[0];
  await previo0089.prestar(pool);
  await seedStudentDemo(pool);
  await previo0089.devolver(pool);
  const {rows:[passenger]}=await pool.query('select id from pasajeros limit 1');
  const request=randomUUID();
  await pool.query("insert into solicitudes_baja(id,pasajero_id,canal,motivo,registrada_por) values($1,$2,'escrito','Solicitud ficticia previa a 77','admin')",[request,passenger.id]);
  const {rows:[liquidation]}=await pool.query(`insert into liquidaciones_baja
   (id,solicitud_id,revision,clausula,valor_viaje_centavos,retencion_centavos,devolucion_centavos,cobrado_centavos,saldo_centavos,preparada_por)
   values($1,$2,1,'Cláusula ficticia previa',10000,0,0,0,10000,'admin') returning *`,[randomUUID(),request]);
  assert.equal(Object.hasOwn(liquidation,'salida_al_preparar'),false);
  await pool.migrate();
  assert.deepEqual((await pool.query('select * from reenvios_ficha where id=$1',[nonce])).rows[0],previous);
  assert.deepEqual((await pool.query('select * from liquidaciones_baja where id=$1',[liquidation.id])).rows[0],{
   ...liquidation,salida_al_preparar:null,dias_hasta_salida_al_preparar:null
  });
  assert.equal((await require('../lib/ficha-email-resend').resend(ficha,{id:nonce},'admin',options)).email_estado,'sin_configurar');
  assert.equal(sends,0);
  assert.deepEqual((await pool.query('select * from reenvios_ficha where id=$1',[nonce])).rows[0],previous);
 }finally{await pool.close();}
});
