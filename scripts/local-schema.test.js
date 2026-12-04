require('./helpers/sin-secretos');
const test=require('node:test'),assert=require('node:assert/strict');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {assertLocalSchema}=require('./helpers/local-schema');
let original,backup;
test.before(async()=>{original=await crearPoolLocal();backup=Buffer.from(await(await original.copiaLocal()).arrayBuffer());});
test.after(async()=>{await original?.close();});
const rejects=pool=>assert.rejects(assertLocalSchema(pool),error=>{
  assert.equal(error.code,'EAA_LOCAL_SCHEMA');assert.equal(error.statusCode,409);
  assert.equal(error.message,'La copia local no es compatible con el esquema actual. Usá una copia actualizada para abrir el panel.');
  assert.doesNotMatch(error.message,/select|pg_catalog|Persona ficticia|235|trigger|constraint/);return true;
});

test('acepta copia actual con datos, contadores y OIDs distintos sin alterar ninguno',async()=>{
  const pool=await crearPoolLocal({hasta:0});
  let restored;
  try {
    // Avanzar OIDs antes de las migraciones no cambia la estructura final.
    await pool.query('create table antecedente_catalogo_ficticio(id integer)');
    await pool.query('drop table antecedente_catalogo_ficticio');await pool.migrate();
    await pool.query("insert into colegios(nombre) values('Colegio ficticio con datos distintos')");
    await pool.query("insert into eventos_administrativos(entidad,entidad_id,accion,actor_username) values('prueba',$1,'leer','admin')",[require('node:crypto').randomUUID()]);
    const {rows:[sequence]}=await pool.query("select pg_get_serial_sequence('eventos_administrativos','id') as nombre");
    await pool.query('select setval($1::regclass,9999,true)',[sequence.nombre]);
    const bytes=Buffer.from(await(await pool.copiaLocal()).arrayBuffer()),input=Buffer.from(bytes);
    restored=await crearPoolLocal({copia:new Blob([bytes])});
    const oid=async pool=>(await pool.query("select 'public.colegios'::regclass::oid::text as id")).rows[0].id;
    assert.notEqual(await oid(restored),await oid(original));
    const people=(await restored.query('select * from colegios')).rows;
    const {rows:[before]}=await restored.query('select last_value,is_called from eventos_administrativos_id_seq');
    assert.deepEqual(await assertLocalSchema(restored),{compatible:true});
    assert.deepEqual((await restored.query('select * from colegios')).rows,people);
    assert.deepEqual((await restored.query('select last_value,is_called from eventos_administrativos_id_seq')).rows,[before]);
    assert.equal(restored.migrate,undefined);assert.deepEqual(bytes,input);
  } finally {await restored?.close();await pool.close();}
});

test('rechaza un esquema antiguo sin migrarlo ni modificar sus filas',async()=>{
  const pool=await crearPoolLocal({hasta:0});
  try {
    await pool.query("insert into storage.buckets(id,name,public) values('ficticio','Reservado',false)");
    const {rows:before}=await pool.query('select * from storage.buckets');
    await rejects(pool);
    assert.deepEqual((await pool.query('select * from storage.buckets')).rows,before);
    assert.deepEqual((await pool.query("select to_regclass('public.personas')::text as tabla")).rows,[{tabla:null}]);
  } finally {await pool.close();}
});

const modifications=[
  ['trigger',async pool=>pool.query('drop trigger pasajero_cuenta_vinculos on pasajeros')],
  ['restricción',async pool=>{
    await pool.query('alter table planes_pago drop constraint planes_pago_cuotas_check');
    await pool.query('alter table planes_pago add constraint planes_pago_cuotas_check check(cuotas between 1 and 23)');
  }],
  ['columna',async pool=>pool.query('alter table colegios alter column nombre type varchar(179)')],
  ['función',async pool=>pool.query(`create or replace function public.set_updated_at() returns trigger language plpgsql as $$
    begin new.updated_at:=clock_timestamp(); return new; end $$`)],
  ['índice',async pool=>pool.query('drop index personas_nombre_idx')],
  ['enum',async pool=>pool.query("create type estado_ficticio_extra as enum('uno','dos')")],
  ['secuencia',async pool=>pool.query('alter sequence eventos_administrativos_id_seq increment by 2')],
  ['vista',async pool=>pool.query('create or replace view cuentas_pasajeros_vigentes as select * from cuentas_pasajeros where false')]
];
for(const [name,change] of modifications)test('rechaza alteración de '+name+' y conserva esa copia sin repararla',async()=>{
  const bytes=Buffer.from(backup),pool=await crearPoolLocal({copia:new Blob([bytes])});
  try {
    await change(pool);
    const {rows:before}=await pool.query("select n.nspname,c.relname,c.relkind::text from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' order by c.relname");
    await rejects(pool);
    assert.deepEqual((await pool.query("select n.nspname,c.relname,c.relkind::text from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' order by c.relname")).rows,before);
    assert.deepEqual(bytes,backup);
  } finally {await pool.close();}
});

test('rechaza pools ajenos a PGlite y fallos de lectura con diagnóstico fijo y sin datos internos',async()=>{
  await rejects({connect:async()=>{throw Error('No debe consultarse un proveedor remoto');}});
  const factory=require('./helpers/pglite-pool'),create=factory.crearPoolLocal;
  let released=0,closed=0;
  factory.crearPoolLocal=async()=>{
    const fresh=await create(),close=fresh.close;
    return {...fresh,async close(){closed++;await close();}};
  };
  try {
    await rejects({copiaLocal(){},connect:async()=>({query:async()=>{throw Error('select datos privados ficticios');},release(){released++;}})});
    assert.equal(released,1);assert.equal(closed,1);
    assert.deepEqual(await assertLocalSchema(original),{compatible:true});assert.equal(closed,2);
  } finally {factory.crearPoolLocal=create;}
});
