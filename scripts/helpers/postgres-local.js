// Clúster descartable para pruebas de concurrencia con conexiones independientes.
const {execFileSync}=require('node:child_process');
const {mkdtempSync,readdirSync,readFileSync,rmSync}=require('node:fs');
const {join}=require('node:path');
const {Pool}=require('pg');

async function crearPostgresLocal({hasta=Infinity}={}) {
  // Ruta corta para respetar el máximo de longitud de los sockets Unix.
  const workspace=mkdtempSync('/tmp/eaa-pg-');
  const data=join(workspace,'data');
  const pg=command=>process.env.EAA_TEST_POSTGRES_BIN?join(process.env.EAA_TEST_POSTGRES_BIN,command):command;
  const run=(command,args)=>execFileSync(pg(command),args,{stdio:['ignore','pipe','pipe'],timeout:30000});
  let started=false,pool;
  const restoredPools=[];
  async function close() {
    try {
      await Promise.all([pool?.end(),...restoredPools.map(restored=>restored.end())]);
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
    const files=readdirSync(migrations).filter(file=>file.endsWith('.sql')).sort();
    let applied=0;
    async function migrate(limit=Infinity) {
      while (applied<files.length&&Number(files[applied].split('_')[0])<=limit) {
        await pool.query(readFileSync(join(migrations,files[applied]),'utf8'));
        applied++;
      }
    }
    await migrate(hasta);
    function restoreCopy() {
      const database='eaa_restored_'+(restoredPools.length+1);
      const file=join(workspace,database+'.dump');
      const endpoint=['-h',workspace,'-p','5432','-U','eaa_test'];
      run('pg_dump',[...endpoint,'--format=custom','--file',file,'postgres']);
      run('createdb',[...endpoint,'--template=template0',database]);
      run('pg_restore',[...endpoint,'--exit-on-error','--dbname',database,file]);
      const restored=new Pool({host:workspace,port:5432,user:'eaa_test',database,max:8});
      restoredPools.push(restored);
      return restored;
    }
    return {query:pool.query.bind(pool),connect:pool.connect.bind(pool),on:pool.on.bind(pool),close,restoreCopy,migrate};
  } catch (error) {
    await close();
    throw error;
  }
}

module.exports={crearPostgresLocal};
