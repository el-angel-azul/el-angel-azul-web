// Pool falso sobre PGlite (Postgres en memoria) con las migraciones reales.
// Sirve para probar lib/db.js sin tocar Supabase.
const fs = require("node:fs");
const path = require("node:path");

async function crearPoolLocal({copia,hasta=Infinity} = {}) {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite(copia ? {loadDataDir:copia} : {});
  const migrate=copia?undefined:prepararMigraciones(pg);
  if (migrate) await migrate(hasta);
  // Las pruebas usan cuotas y cobros de años anteriores: la suspensión desde el 16 rige para todos.
  if (migrate && hasta===Infinity) await pg.query("update valor_recargo set suspension_desde='2000-01-01'");
  const cliente = { query: (text, values) => pg.query(text, values), release() {} };
  // PGlite tiene una sola sesión SQL: emular el préstamo exclusivo de una
  // conexión de pg evita entremezclar BEGIN de dos pedidos HTTP simultáneos.
  let turno = Promise.resolve();
  return { query: cliente.query, connect: async () => {
    const anterior = turno;
    let liberar;
    turno = new Promise((resolve) => { liberar = resolve; });
    await anterior;
    return { query: cliente.query, release: liberar };
  }, on() {}, migrate, copiaLocal: () => pg.dumpDataDir(), close: () => pg.close() };
}

function prepararMigraciones(pg) {
  const dir = path.join(__dirname, "../../supabase/migrations");
  const files=fs.readdirSync(dir).filter(file=>file.endsWith(".sql")).sort();
  let applied=0;
  return async (limit=Infinity)=>{
    // Supabase trae storage. PGlite necesita el esquema para la migración 0005.
    await pg.exec("create schema if not exists storage; create table if not exists storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[])");
    while(applied<files.length&&Number(files[applied].split('_')[0])<=limit) {
      await pg.exec(fs.readFileSync(path.join(dir,files[applied]),"utf8").replace(/create extension[^;]*;/gi,""));
      applied++;
    }
  };
}

module.exports = { crearPoolLocal };
