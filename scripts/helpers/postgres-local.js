// Clúster descartable para pruebas de concurrencia con conexiones independientes.
const {execFileSync}=require('node:child_process');
const {mkdtempSync,readdirSync,readFileSync,rmSync}=require('node:fs');
const {join}=require('node:path');
const {Pool}=require('pg');

async function crearPostgresLocal() {
  // Ruta corta para respetar el máximo de longitud de los sockets Unix.
  const workspace=mkdtempSync('/tmp/eaa-pg-');
  const data=join(workspace,'data');
  const pg=command=>process.env.EAA_TEST_POSTGRES_BIN?join(process.env.EAA_TEST_POSTGRES_BIN,command):command;
  const run=(command,args)=>execFileSync(pg(command),args,{stdio:['ignore','pipe','pipe'],timeout:30000});
  let started=false,pool;
  async function close() {
    try {
      await pool?.end();
    } finally {
      if (started) run('pg_ctl',['-D',data,'-m','fast','-w','stop']);
      rmSync(workspace,{recursive:true,force:true});
    }
  }

  try {
    run('initdb',['-D',data,'-U','eaa_test','-A','trust','--no-locale','--encoding=UTF8']);
    run('pg_ctl',['-D',data,'-l',join(workspace,'postgres.log'),'-o',
      `-c listen_addresses='' -p 5432 -k ${workspace}`,'-w','start']);
    started=true;
    pool=new Pool({host:workspace,port:5432,user:'eaa_test',database:'postgres',max:8});
    await pool.query(`create schema storage;
      create table storage.buckets (id text primary key, name text, public boolean,
        file_size_limit bigint, allowed_mime_types text[])`);
    const migrations=join(__dirname,'../../supabase/migrations');
    for (const name of readdirSync(migrations).filter(file=>file.endsWith('.sql')).sort()) {
      await pool.query(readFileSync(join(migrations,name),'utf8'));
    }
    return {query:pool.query.bind(pool),connect:pool.connect.bind(pool),on:pool.on.bind(pool),close};
  } catch (error) {
    await close();
    throw error;
  }
}

module.exports={crearPostgresLocal};
