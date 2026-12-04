async function nextNumber(client, key, missing = "La numeración todavía no está configurada para este contrato.") {
  const result = await client.query(
    'update numeracion_estudiantil set siguiente = siguiente + 1 where clave = $1 returning siguiente - 1 as numero',
    [key]
  );
  if (!result.rows.length) {
    throw Object.assign(new Error(missing), { statusCode: 409 });
  }
  return String(result.rows[0].numero);
}

async function nextGroupCode(client, season) {
  const {rows:[allocated]} = await client.query(
    "update numeracion_estudiantil set siguiente = siguiente + paso where clave = 'contrato_grupal' returning siguiente - paso as numero, temporada_grupal"
  );
  if (!allocated) {
    throw Object.assign(new Error('La serie de contratos grupales todavía no está configurada.'), {statusCode:409});
  }
  if(allocated.temporada_grupal!==null && allocated.temporada_grupal!==season) {
    throw Object.assign(new Error('La temporada del viaje no coincide con la serie grupal configurada.'), {statusCode:409});
  }
  return String(allocated.numero);
}

// Se llama dentro de la aprobación, con la persona ya bloqueada.
async function assign(client, ficha, passengerId, groupCode, actor) {
  const key = 'contrato:' + ficha.contrato_id;
  const enabled = await client.query('select 1 from numeracion_estudiantil where clave = $1', [key]);
  if (!enabled.rows.length) return null;
  if (!groupCode?.trim()) {
    throw Object.assign(new Error('El contrato grupal necesita un código para numerar adhesiones.'), { statusCode: 409 });
  }

  const existing = await client.query('select numero from clientes_estudiantiles where persona_id = $1', [ficha.persona_id]);
  let clientNumber = existing.rows[0]?.numero;
  if (!clientNumber) {
    clientNumber = await nextNumber(client, 'cliente');
    await client.query('insert into clientes_estudiantiles(persona_id,numero) values($1,$2)', [ficha.persona_id, clientNumber]);
  }
  const suffix = await nextNumber(client, key);
  const number = groupCode + '-' + suffix.padStart(2, '0');
  await client.query(
    'insert into contratos_individuales(pasajero_id,ficha_id,contrato_id,correlativo,numero,creado_por) values($1,$2,$3,$4,$5,$6)',
    [passengerId, ficha.id, ficha.contrato_id, suffix, number, actor]
  );
  return { contratoIndividual: number, numeroCliente: String(clientNumber) };
}

module.exports = { assign, nextGroupCode };
