const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
Object.assign(process.env, { NODE_ENV: "test" });

const crearPool = () => process.env.EAA_TEST_POSTGRES_LOCAL === "1"
  ? require("./helpers/postgres-local").crearPostgresLocal()
  : require("./helpers/pglite-pool").crearPoolLocal();
const blindaje = fs.readFileSync(path.join(__dirname, "../supabase/migrations/0081_blindaje_permisos_y_caja.sql"), "utf8");

// El pool de prueba ejecuta una sentencia por query: se corta en ";" fuera de los bloques $$.
function sentencias(sql) {
  const partes = [];
  let actual = "", dentro = false;
  for (const linea of sql.replace(/^\s*--.*$/gm, "").split("\n")) {
    actual += linea + "\n";
    dentro = (linea.match(/\$\$/g) || []).length % 2 ? !dentro : dentro;
    if (!dentro && linea.trim().endsWith(";")) { partes.push(actual.trim()); actual = ""; }
  }
  return partes.filter(Boolean);
}

let pool;
test.before(async () => { pool = await crearPool(); });
test.after(async () => { await pool?.close(); });

test("toda tabla de public tiene RLS activo (una migración nueva sin RLS no pasa)", async () => {
  const { rows } = await pool.query(`select relname from pg_class
    where relnamespace='public'::regnamespace and relkind in ('r','p') and not relrowsecurity order by relname`);
  assert.deepEqual(rows.map((row) => row.relname), []);
});

test("los roles de la API pública no conservan permisos sobre public, ni en tablas futuras", async () => {
  // Simula los permisos por defecto de Supabase y vuelve a aplicar 0081, que es re-ejecutable.
  for (const rol of ["anon", "authenticated"]) {
    await pool.query(`do $$ begin if not exists (select 1 from pg_roles where rolname='${rol}') then create role ${rol} nologin; end if; end $$`);
    await pool.query(`grant all on all tables in schema public to ${rol}`);
    await pool.query(`grant all on all sequences in schema public to ${rol}`);
    await pool.query(`alter default privileges in schema public grant all on tables to ${rol}`);
  }
  for (const sentencia of sentencias(blindaje)) await pool.query(sentencia);
  await pool.query("create table prueba_tabla_futura (id int primary key)");
  try {
    const { rows } = await pool.query(`select c.relname, r.rolname from pg_class c cross join pg_roles r
      where c.relnamespace='public'::regnamespace and c.relkind in ('r','p','S','v','m') and r.rolname in ('anon','authenticated')
        and (has_table_privilege(r.oid, c.oid, 'select') or has_table_privilege(r.oid, c.oid, 'insert')
          or has_table_privilege(r.oid, c.oid, 'update') or has_table_privilege(r.oid, c.oid, 'delete'))`);
    assert.deepEqual(rows, []);
  } finally {
    await pool.query("drop table prueba_tabla_futura");
  }
});
