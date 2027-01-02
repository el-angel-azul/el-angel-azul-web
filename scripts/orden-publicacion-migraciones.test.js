// La base oficial recibe 0088, 0087, 0089, 0090, 0091, 0093 y 0094 en ese orden: tiene que quedar igual que en orden numérico y conservar los datos.
require('./helpers/sin-secretos');
const test=require('node:test');
const assert=require('node:assert/strict');
const {readdirSync,readFileSync}=require('node:fs');
const {join}=require('node:path');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true'});
const db=require('../lib/db');
const {crearPoolLocal}=require('./helpers/pglite-pool');
const {seedStudentDemo}=require('./helpers/demo-estudiantil');
const previo0089=require('./helpers/recargo-previo-0089');

const dir=join(__dirname,'../supabase/migrations');
const sql=id=>readFileSync(join(dir,readdirSync(dir).find(name=>name.startsWith(id))),'utf8');
const ESQUEMA=[
  `select table_name,column_name,ordinal_position,data_type,is_nullable,column_default from information_schema.columns
    where table_schema='public' order by 1,3`,
  `select conrelid::regclass::text as tabla,conname,pg_get_constraintdef(oid) as definicion from pg_constraint
    where connamespace='public'::regnamespace order by 1,2`,
  "select tgrelid::regclass::text as tabla,tgname,pg_get_triggerdef(oid) as definicion from pg_trigger where not tgisinternal order by 1,2",
  "select proname,md5(prosrc) as cuerpo,proacl::text from pg_proc where pronamespace='public'::regnamespace order by 1,2",
  "select relname,relkind,relrowsecurity,reloptions::text,relacl::text from pg_class where relnamespace='public'::regnamespace order by 1",
  "select viewname,definition from pg_views where schemaname='public' order by 1",
  "select indexname,indexdef from pg_indexes where schemaname='public' order by 1"
];

test('0088, 0087, 0089, 0090, 0091, 0093 y 0094 dejan el mismo esquema que el orden numérico y no cambian datos',async()=>{
  const {PGlite}=await import('@electric-sql/pglite');
  const base=await crearPoolLocal({hasta:86}),copias=[];
  try {
    db.__test.setPool(base);
    await previo0089.prestar(base);
    await seedStudentDemo(base,{withDelinquency:true});
    await previo0089.devolver(base);
    const copia=await base.copiaLocal();
    const aplicar=async orden=>{
      const pg=new PGlite({loadDataDir:copia});
      copias.push(pg);
      const datos=async()=>Promise.all(['pagos_manuales','imputaciones_pagos','cuotas_pasajeros','cuentas_pasajeros','caja_sesiones'].map(async tabla=>
        (await pg.query(`select to_jsonb(t)-array['opcional_pasajero_id','fecha_transferencia'] as fila from ${tabla} t order by id`)).rows));
      const antes=await datos();
      assert.ok(antes[0].length&&antes[1].length);
      for(const id of orden) await pg.exec('begin;'+sql(id)+'\ncommit;');
      assert.deepEqual(await datos(),antes);
      const {rows:[libro]}=await pg.query(`select (select sum(monto_centavos) from pagos_manuales)::text as libro,
        (select sum(monto_centavos) from pagos_viaje)::text as viaje`);
      assert.equal(libro.viaje,libro.libro,'los cobros existentes siguen contando completos para el viaje');
      return Promise.all(ESQUEMA.map(async query=>(await pg.query(query)).rows));
    };
    assert.deepEqual(await aplicar(['0088','0087','0089','0090','0091','0093','0094']),await aplicar(['0087','0088','0089','0090','0091','0093','0094']));

    const sinOpcionales=new PGlite({loadDataDir:copia});
    copias.push(sinOpcionales);
    await assert.rejects(sinOpcionales.exec('begin;'+sql('0089')+'\ncommit;'),/impedir_opcional_en_viaje/,'la 0089 no entra sin la 0087');
    await sinOpcionales.exec('rollback');
    await assert.rejects(sinOpcionales.exec('begin;'+sql('0094')+'\ncommit;'),/baja_revertida_id/,'la 0094 no entra sin la 0091');
    await sinOpcionales.exec('rollback');
    await assert.rejects(sinOpcionales.exec('begin;'+sql('0093')+'\ncommit;'),/valor_recargo/,'la 0093 no entra sin la 0089');
  } finally {
    for(const pg of copias) await pg.close();
    await base.close();
  }
});
