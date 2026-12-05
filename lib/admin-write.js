// Control optimista por registro. La comprobación y el guardado comparten
// conexión y transacción; otro proceso no puede pasar entre ambos.
const { AsyncLocalStorage } = require("node:async_hooks");
const { createHash } = require("node:crypto");
const scope = new AsyncLocalStorage();
const targets = {
  GRUPOS: ["grupos", "legacy_id"], CONTRATOS: ["contratos", "legacy_id"],
  PASAJEROS: ["pasajeros", "legacy_id"], TURISMO: ["viajes", "legacy_id"],
  FICHAS_ADHESION: ["fichas_adhesion", "id"], FICHAS_TUTOR: ["fichas_tutor", "id"],
  PLANES_PAGO: ["planes_pago", "id"], COLEGIOS: ["colegios", "id"]
};

function version(row) {
  const values = Object.keys(row).filter((key) => key !== "_version").sort().map((key) => [key, row[key]]);
  return createHash("sha256").update(JSON.stringify(values)).digest("hex");
}
const versionedRows = (rows) => rows.map((row) => ({ ...row, _version: version(row) }));
const currentPool = () => scope.getStore();

// Los adaptadores existentes usan BEGIN/COMMIT en sus operaciones compuestas.
// Dentro del guardado protegido se convierten en savepoints, sin confirmar
// prematuramente la transacción que protege todo el pedido.
function scopedPool(client) {
  let sequence = 0;
  const stack = [];
  const query = async (sql, args) => {
    const command = typeof sql === "string" ? sql.trim().toUpperCase() : "";
    if (command === "BEGIN") {
      const name = `admin_save_${++sequence}`;
      stack.push(name);
      return client.query(`SAVEPOINT ${name}`);
    }
    if (command === "COMMIT" || command === "ROLLBACK") {
      const name = stack.pop();
      if (!name) throw new Error("Transacción interna desbalanceada");
      if (command === "ROLLBACK") await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
      return client.query(`RELEASE SAVEPOINT ${name}`);
    }
    return client.query(sql, args);
  };
  const connection = { query, release() {} };
  return { query, connect: async () => connection };
}

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function invalidPassengerIdentity() {
  const error = new Error("El identificador del pasajero cambió, es inválido o es ambiguo. Recargá el panel antes de guardar.");
  error.statusCode = 409; return error;
}
function findRow(sheet, rows, input) {
  if (sheet !== "PASAJEROS") return rows.find(row=>String(row.id)===String(input.id));
  const explicit = input.pasajero_uuid;
  if (explicit !== undefined && explicit !== "" && (typeof explicit !== "string" || !UUID.test(explicit))) throw invalidPassengerIdentity();
  const id = String(input.id || ""), physical = explicit || (UUID.test(id) ? id : null);
  if (physical) {
    const matches = rows.filter(row=>String(row.pasajero_uuid).toLowerCase()===physical.toLowerCase());
    if (matches.length!==1) throw invalidPassengerIdentity();
    const match=matches[0];
    if (id && id!==String(match.id) && id.toLowerCase()!==physical.toLowerCase() || rows.some(row=>String(row.id)===id && row.pasajero_uuid!==match.pasajero_uuid)) throw invalidPassengerIdentity();
    return match;
  }
  const matches=rows.filter(row=>String(row.id)===id);
  if(matches.length>1)throw invalidPassengerIdentity();
  if(matches.length)return matches[0];
  // Solo los clientes legacy de altas DNI pueden usar el documento como respaldo.
  const legacy=rows.filter(row=>(row.tipo_documento===undefined||row.tipo_documento==='DNI')&&row.dni===input.dni&&row.grupo_id===input.grupo_id);
  if(legacy.length>1)throw invalidPassengerIdentity();
  return legacy[0];
}

const CAMPOS_SIN_AUDITAR = new Set(["_version", "created_at", "updated_at"]);

// Deja rastro de quién creó, editó o eliminó qué, en la misma transacción que el
// guardado. Guarda el id y los NOMBRES de los campos cambiados, no los valores:
// la bitácora no tiene por qué duplicar DNI, teléfonos ni domicilios.
// Las fichas de adhesión ya se auditan una por una en updateFichasAdmin.
async function auditar(client, { sheet, actor, rows, deleteIds, current, latest }) {
  if (sheet === "FICHAS_ADHESION") return;
  const eventos = [
    ...rows.map((row) => {
      const previo = findRow(sheet, current, row);
      const guardado = findRow(sheet, latest, row);
      const campos = previo && guardado
        ? Object.keys(row).filter((k) => !CAMPOS_SIN_AUDITAR.has(k) && Object.hasOwn(guardado, k)
          && String(guardado[k] ?? "") !== String(previo[k] ?? ""))
        : [];
      const id = String(guardado?.pasajero_uuid || previo?.pasajero_uuid || row.id);
      return { id, accion: previo ? "editar" : "crear", detalle: { id, campos } };
    }),
    ...deleteIds.map((key) => {
      const id = String(findRow(sheet, current, { id: key })?.pasajero_uuid || key);
      return { id, accion: "eliminar", detalle: { id } };
    })
  ];
  if (!eventos.length) return;
  await client.query(
    `insert into eventos_administrativos (entidad, entidad_id, accion, actor_username, detalle)
     select $1, case when t.e ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then t.e::uuid end, t.a, $2, t.d::jsonb
     from unnest($3::text[], $4::text[], $5::text[]) as t(e, a, d)`,
    [sheet.toLowerCase(), String(actor || "desconocido").slice(0, 100),
      eventos.map((e) => e.id), eventos.map((e) => e.accion), eventos.map((e) => JSON.stringify(e.detalle))]
  );
}

async function write({ pool, sheet, rows, deleteIds, expectedVersions, list, save, actor }) {
  if (!targets[sheet]) throw new Error("Colección sin control de versión");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // También protege altas concurrentes del mismo id y funciona entre
    // procesos Node diferentes, sin depender de un mutex en memoria.
    await client.query("select pg_advisory_xact_lock(hashtext($1))", [`admin:${sheet}`]);
    const result = await scope.run(scopedPool(client), async () => {
      const beforeLock = await list();
      const inputs = [...rows, ...deleteIds.map((id) => ({ id }))];
      const ids = inputs.map((input) => {const row=findRow(sheet,beforeLock,input);return sheet==="PASAJEROS" ? row?.pasajero_uuid : row?.id;}).filter(Boolean);
      const [table, key] = targets[sheet];
      // Espera también las escrituras ajenas al admin (por ej. estado del
      // correo de una ficha), antes de comparar la versión vigente.
      if(sheet === "PASAJEROS") await client.query("select id from pasajeros where id=any($1::uuid[]) order by id for update",[ids]);
      else await client.query(`select id from ${table} where ${key}::text = any($1::text[]) order by id for update`, [ids]);
      const current = await list();
      const conflicts = inputs.filter((input) => {
        const existing = findRow(sheet, current, input);
        const expected = expectedVersions?.[input.id];
        return existing ? expected !== version(existing) : Boolean(expected);
      });
      if (conflicts.length) {
        const error = new Error("Otro usuario modificó o eliminó este registro. No se guardaron los cambios de este pedido. Recargá el panel y revisá la versión actual antes de volver a guardar.");
        error.statusCode = 409;
        error.conflictIds = conflicts.map((row) => row.id);
        throw error;
      }
      const saved = await save();
      if (saved.failed.length) return saved;
      const latest = await list();
      await auditar(client, { sheet, actor, rows, deleteIds, current, latest });
      const versions = Object.fromEntries(rows.map((input) => {
        const row = findRow(sheet, latest, input);
        return [input.id, row ? version(row) : null];
      }));
      return { ...saved, versions };
    });
    await client.query(result.failed.length ? "ROLLBACK" : "COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { write, currentPool, versionedRows, version };
