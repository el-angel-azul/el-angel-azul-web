// lib/storage.js
// Firma de la ficha en Supabase Storage (bucket privado "fichas") por la API
// REST con la service role key, sin SDK. Solo el servidor accede al bucket: el
// admin descarga la firma a través de /api/admin/fichas/:id/firma.
// Sin SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY la firma sigue guardándose como
// data URL en la base (comportamiento anterior).
const BUCKET = "fichas";
const PREFIJO_DATA_URL = "data:image/png;base64,";
// Auditoría 08/12 (JS-4): sin tope, un Storage colgado deja el envío público de
// la ficha esperando el timeout de undici (~300 s). Igual que private-objects.
const STORAGE_TIMEOUT_MS = 15000;

function storageConfigurado(env = process.env) {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

// firma_storage_path guarda una ruta ("firmas/<uuid>.png") o, en fichas
// anteriores, la data URL completa.
function esRutaStorage(valor) {
  return Boolean(valor) && !String(valor).startsWith("data:");
}

function urlObjeto(ruta, env) {
  const base = env.SUPABASE_URL.replace(/\/+$/, "");
  return `${base}/storage/v1/object/${BUCKET}/${ruta.split("/").map(encodeURIComponent).join("/")}`;
}

function cabeceras(env, extra = {}) {
  return { Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, apikey: env.SUPABASE_SERVICE_ROLE_KEY, ...extra };
}

function errorStorage(accion, respuesta) {
  const error = new Error(`Storage no pudo ${accion} la firma (HTTP ${respuesta.status}).`);
  error.statusCode = 502;
  return error;
}

// Un fallo de red o el timeout se informan como 502, igual que un estado HTTP de error.
async function pedir(url, opciones, accion, { fetchImpl, timeoutMs }) {
  try {
    return await fetchImpl(url, { ...opciones, signal: AbortSignal.timeout(timeoutMs) });
  } catch (causa) {
    throw Object.assign(new Error(`Storage no respondió al ${accion} la firma.`, { cause: causa }), { statusCode: 502 });
  }
}

async function subirFirma(dataUrl, id, { env = process.env, fetchImpl = fetch, timeoutMs = STORAGE_TIMEOUT_MS } = {}) {
  const ruta = `firmas/${id}.png`;
  const respuesta = await pedir(urlObjeto(ruta, env), {
    method: "POST",
    headers: cabeceras(env, { "Content-Type": "image/png", "x-upsert": "false" }),
    body: Buffer.from(String(dataUrl).slice(PREFIJO_DATA_URL.length), "base64")
  }, "guardar", { fetchImpl, timeoutMs });
  if (!respuesta.ok) throw errorStorage("guardar", respuesta);
  return ruta;
}

async function descargarFirma(ruta, { env = process.env, fetchImpl = fetch, timeoutMs = STORAGE_TIMEOUT_MS } = {}) {
  const respuesta = await pedir(urlObjeto(ruta, env), { headers: cabeceras(env) }, "leer", { fetchImpl, timeoutMs });
  if (!respuesta.ok) throw errorStorage("leer", respuesta);
  return Buffer.from(await respuesta.arrayBuffer());
}

// Borra una firma subida cuya ficha no llegó a guardarse. 404 = ya no está, ok.
async function borrarFirma(ruta, { env = process.env, fetchImpl = fetch, timeoutMs = STORAGE_TIMEOUT_MS } = {}) {
  const respuesta = await pedir(urlObjeto(ruta, env), { method: "DELETE", headers: cabeceras(env) }, "borrar", { fetchImpl, timeoutMs });
  if (!respuesta.ok && respuesta.status !== 404) throw errorStorage("borrar", respuesta);
}

// Devuelve los bytes PNG de una ficha, sea ruta de Storage o data URL vieja.
async function bytesFirma(valor, opciones) {
  if (!valor) return null;
  if (esRutaStorage(valor)) return descargarFirma(valor, opciones);
  const m = /^data:image\/png;base64,(.+)$/.exec(valor);
  return m ? Buffer.from(m[1], "base64") : null;
}

module.exports = { BUCKET, STORAGE_TIMEOUT_MS, storageConfigurado, esRutaStorage, subirFirma, descargarFirma, borrarFirma, bytesFirma };

// Reader explícito por servidor local. No almacena adaptadores globales y nunca
// consulta REST cuando falta un objeto de la copia ficticia.
function createLocalSignatureReader(objects) {
  const fail=()=>Object.assign(new Error('La firma no está disponible o no es válida en esta copia local.'),{statusCode:502});
  const path=/^firmas\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.png$/;
  return Object.freeze({async bytesFirma(value,{bucket}={}) {
    if(!esRutaStorage(value))return bytesFirma(value);
    if(bucket!=='fichas'||typeof value!=='string'||!path.test(value)||typeof objects?.get!=='function')throw fail();
    try {
      const bytes=await objects.get(value);
      if(!(bytes instanceof Uint8Array)||!bytes.byteLength||bytes.byteLength>5*1024*1024)throw fail();
      const data=await require('./document-validation').validate({nombre:'firma.png',mime:'image/png',contenidoBase64:Buffer.from(bytes).toString('base64')});
      return data.bytes;
    } catch {throw fail();}
  }});
}
module.exports.createLocalSignatureReader=createLocalSignatureReader;
