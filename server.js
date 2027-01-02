const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { URL } = require("url");
const academic = require('./lib/academic');
const enrollment = require('./lib/enrollment');
const documents = require('./lib/documents');
const contractInformation = require('./lib/contract-information');
const medicalRecord = require('./lib/medical-record');
const passengerPortal = require('./lib/passenger-portal');
const studentAccounts = require('./lib/student-accounts');
const attention = require('./lib/attention');
const automaticWithdrawals = require('./lib/automatic-withdrawals');
const db = require("./lib/db");
const fichaValidation = require("./assets/js/modules/ficha-validation.js");
const fichaPdf = require("./lib/ficha-pdf");
const email = require("./lib/email");
const fichaEmailResend = require("./lib/ficha-email-resend");
const storage = require("./lib/storage");
const adminWrite = require("./lib/admin-write");
const adminUsers = require("./lib/admin-users");
const adminAccess = require("./lib/admin-access");
const paymentsLedger = require("./lib/payments-ledger");
const paymentDateRule = require("./lib/payment-date-rule");
const installmentSurcharge = require("./lib/installment-surcharge");
const paymentReceipt = require("./lib/payment-receipt");
const cashRegister = require("./lib/cash-register");
const catalog = require("./lib/catalog");
const catalogMedia = require("./lib/catalog-media");
const seoPublico = require("./lib/seo-publico");

const PORT = Number(process.env.PORT || 8080);
const ROOT = __dirname;
const SPREADSHEET_ID = process.env.GOOGLE_SHEETS_SPREADSHEET_ID ||
  "17MlFV1VB32PUXm-J7wSocBRDxmepcsmbwRwJa2cGDnI";
const CREDENTIALS_PATH = process.env.GOOGLE_APPLICATION_CREDENTIALS ||
  "/root/.openclaw/credentials/google-sheets-service-account.json";
const GOOGLE_SHEETS_CREDENTIALS_JSON =
  process.env.GOOGLE_SHEETS_CREDENTIALS ||
  process.env.GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON ||
  process.env.GOOGLE_SERVICE_ACCOUNT_JSON ||
  "";
const ADMIN_SESSION_COOKIE = "eaa_admin_session";
const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 1_000_000;
const MAX_ADMIN_ROWS_PER_WRITE = 5000;
const MAX_DELETE_IDS_PER_WRITE = 1000;
const MAX_FIELD_LENGTH = 1000;
const MAX_RATE_LIMIT_KEYS = 10_000;
// SEGURIDAD: antes había una contraseña hardcodeada como fallback
// directamente en el código fuente. Como este repo es PÚBLICO en GitHub,
// ese valor quedaba visible para cualquiera,
// y si la variable de entorno no estaba bien configurada en el host,
// el admin quedaba accesible con una clave conocida públicamente.
// Ahora: si la variable de entorno no está configurada, esa cuenta
// queda deshabilitada (password null = nunca hace match) en vez de
// caer a un valor por defecto inseguro.
// 1 admin general + 5 agentes con cuenta propia (24/07) - antes "agencia"
// era una sola cuenta compartida entre todos los agentes: no se podía saber
// quién hizo qué cambio (actor_username quedaba "agencia" para los 5) ni
// dar de baja a uno solo sin cambiarle la contraseña a los demás. Mismo
// patrón de siempre (agregar una cuenta = agregar una variable de entorno,
// sin fallback inseguro), nada de Supabase Auth ni sesiones nuevas - el
// login/sesión es exactamente el mismo de antes, solo con más cuentas.
const ADMIN_USERS = {
  admin: {
    password: process.env.EAA_ADMIN_PASSWORD || null,
    role: "admin",
    label: "Admin"
  },
  agente1: {
    password: process.env.EAA_AGENTE1_PASSWORD || null,
    role: "agencia",
    label: "Agente 1"
  },
  agente2: {
    password: process.env.EAA_AGENTE2_PASSWORD || null,
    role: "agencia",
    label: "Agente 2"
  },
  agente3: {
    password: process.env.EAA_AGENTE3_PASSWORD || null,
    role: "agencia",
    label: "Agente 3"
  },
  agente4: {
    password: process.env.EAA_AGENTE4_PASSWORD || null,
    role: "agencia",
    label: "Agente 4"
  },
  agente5: {
    password: process.env.EAA_AGENTE5_PASSWORD || null,
    role: "agencia",
    label: "Agente 5"
  }
};
// Opt-in: asigna Atención a agentes existentes, sin crear ni copiar contraseñas.
for (const username of String(process.env.EAA_ATENCION_USERS || '').split(',').map(s=>s.trim()).filter(Boolean)) {
  if (!/^agente[1-5]$/.test(username)) throw new Error('EAA_ATENCION_USERS admite únicamente agente1 a agente5.');
  ADMIN_USERS[username].role = 'atencion';
}
for (const username of String(process.env.EAA_VENTAS_USERS || '').split(',').map(value=>value.trim()).filter(Boolean)) {
  if (!/^agente[1-5]$/.test(username) || ADMIN_USERS[username].role==='atencion') {
    throw new Error('EAA_VENTAS_USERS admite agentes que no estén asignados a Atención.');
  }
  ADMIN_USERS[username].role='vendedor';
}
for (const username of String(process.env.EAA_CAJA_USERS || '').split(',').map(value=>value.trim()).filter(Boolean)) {
  if (!/^agente[1-5]$/.test(username) || !['agencia','caja'].includes(ADMIN_USERS[username].role)) {
    throw new Error('EAA_CAJA_USERS admite agentes sin otro rol específico.');
  }
  ADMIN_USERS[username].role='caja';
}
for (const username of String(process.env.EAA_OPERACIONES_USERS || '').split(',').map(value=>value.trim()).filter(Boolean)) {
  if (!/^agente[1-5]$/.test(username) || !['agencia','operaciones'].includes(ADMIN_USERS[username].role)) {
    throw new Error('EAA_OPERACIONES_USERS admite agentes sin otro rol específico.');
  }
  ADMIN_USERS[username].role='operaciones';
}
function configuredAdminUsers() {
  return Object.entries(ADMIN_USERS).map(([usuario,user])=>({
    usuario,nombre:user.label,perfil:user.role,configurada:Boolean(user.password)
  }));
}
function configuredAdminUser(username) {
  return configuredAdminUsers().find(account=>account.usuario===username);
}
function revokeAdminSessions(username) {
  for(const [token,session] of adminSessions) if(session.user===username) adminSessions.delete(token);
}
const adminSessions = new Map();

// SEGURIDAD: antes /api/admin/login no tenía ningún límite de intentos -
// alguien podía probar contraseñas sin parar con un script. Bloqueo simple
// en memoria: 5 intentos fallidos por IP y usuario, 15 minutos de espera después.
// No es un rate-limiter distribuido (se resetea si el proceso reinicia),
// pero corta un ataque de fuerza bruta automatizado básico.
const LOGIN_ATTEMPT_LIMIT = 5;
// La oficina comparte la conexión: su tope es más alto para que una persona no frene al resto.
const LOGIN_IP_ATTEMPT_LIMIT = 30;
// Además del límite por IP (evadible si el proxy no fija X-Forwarded-For), cada
// usuario tiene un tope propio más alto, para frenar la fuerza bruta rotando IP.
const LOGIN_USER_ATTEMPT_LIMIT = 20;
const LOGIN_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const loginAttempts = new Map();

// Mismo patrón que el login: limita cuántas fichas de adhesión puede
// mandar una misma IP sin loguearse, para que no se pueda saturar el
// sistema (ni Sheets, ni la bandeja del admin) con envíos automatizados,
// aunque cada uno individualmente pase la validación de una sola fila.
// Auditoría 23/07: subido de 10 a 50/hora - el sistema tiene que soportar
// ~30 inscripciones llegando junto (ej. un colegio entero cargando la
// ficha desde la misma red/IP compartida), y 10/hora las bloqueaba.
const FICHA_SUBMIT_LIMIT = 50;
const FICHA_SUBMIT_WINDOW_MS = 60 * 60 * 1000;
const fichaSubmitAttempts = new Map();

// Auditoría 23/07: subido de 240 a 480/15min por el mismo motivo - 30
// personas cargando Inscripción a la vez desde una IP compartida hacen
// varias lecturas (GRUPOS/CONTRATOS/TURISMO) cada una antes de llegar a
// mandar la ficha.
// Tope por IP en toda la API (no por ruta: variar la ruta creaba un contador nuevo y evadía el límite).
const GENERAL_API_LIMIT = 1500;
const GENERAL_API_WINDOW_MS = 15 * 60 * 1000;
const apiAttempts = new Map();

function genericRateLimited(store, key, limit, windowMs) {
  const record = store.get(key);
  if (!record) return false;
  if (Date.now() - record.firstAttemptAt > windowMs) {
    store.delete(key);
    return false;
  }
  return record.count >= limit;
}

function registerGenericAttempt(store, key, windowMs) {
  if (!store.has(key) && store.size >= MAX_RATE_LIMIT_KEYS) {
    const oldestKey = store.keys().next().value;
    if (oldestKey !== undefined) store.delete(oldestKey);
  }
  const record = store.get(key);
  if (!record || Date.now() - record.firstAttemptAt > windowMs) {
    store.set(key, { count: 1, firstAttemptAt: Date.now() });
    return;
  }
  record.count += 1;
}

function apiRateLimited(req) {
  const key = clientIp(req);
  if (genericRateLimited(apiAttempts, key, GENERAL_API_LIMIT, GENERAL_API_WINDOW_MS)) return true;
  registerGenericAttempt(apiAttempts, key, GENERAL_API_WINDOW_MS);
  return false;
}

function fichaSubmitRateLimited(ip) {
  const record = fichaSubmitAttempts.get(ip);
  if (!record) return false;
  if (Date.now() - record.firstAttemptAt > FICHA_SUBMIT_WINDOW_MS) {
    fichaSubmitAttempts.delete(ip);
    return false;
  }
  return record.count >= FICHA_SUBMIT_LIMIT;
}

function registerFichaSubmit(ip) {
  if (!fichaSubmitAttempts.has(ip) && fichaSubmitAttempts.size >= MAX_RATE_LIMIT_KEYS) {
    const oldestKey = fichaSubmitAttempts.keys().next().value;
    if (oldestKey !== undefined) fichaSubmitAttempts.delete(oldestKey);
  }
  const record = fichaSubmitAttempts.get(ip);
  if (!record || Date.now() - record.firstAttemptAt > FICHA_SUBMIT_WINDOW_MS) {
    fichaSubmitAttempts.set(ip, { count: 1, firstAttemptAt: Date.now() });
    return;
  }
  record.count += 1;
}

function loginRateLimited(key, limit = LOGIN_ATTEMPT_LIMIT) {
  const record = loginAttempts.get(key);
  if (!record) return false;
  if (Date.now() - record.firstAttemptAt > LOGIN_ATTEMPT_WINDOW_MS) {
    loginAttempts.delete(key);
    return false;
  }
  return record.count >= limit;
}

function registerFailedLogin(ip) {
  if (!loginAttempts.has(ip) && loginAttempts.size >= MAX_RATE_LIMIT_KEYS) {
    const oldestKey = loginAttempts.keys().next().value;
    if (oldestKey !== undefined) loginAttempts.delete(oldestKey);
  }
  const record = loginAttempts.get(ip);
  if (!record || Date.now() - record.firstAttemptAt > LOGIN_ATTEMPT_WINDOW_MS) {
    loginAttempts.set(ip, { count: 1, firstAttemptAt: Date.now() });
    return;
  }
  record.count += 1;
}

function clearLoginAttempts(ip) {
  loginAttempts.delete(ip);
}

// Auditoría 08/12 (SEC-2): el tope por usuario dejaba que cualquiera bloqueara
// la cuenta del dueño mandando claves malas. Un navegador donde la cuenta ya
// entró bien recibe una cookie firmada que saltea los topes por IP y por usuario;
// el dispositivo tiene su propio tope, así una cookie robada no da intentos libres.
// La firma usa un secreto del servidor e incluye un hash de la clave: rotar la
// clave invalida los dispositivos y una cookie robada no sirve para adivinarla.
// Sin EAA_DEVICE_SECRET el secreto cambia en cada reinicio: los dispositivos se
// pierden y se recuperan en el próximo ingreso correcto.
const DEVICE_COOKIE_PREFIX = "eaa_disp_";
const DEVICE_COOKIE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const DEVICE_SECRET = process.env.EAA_DEVICE_SECRET || crypto.randomBytes(32).toString("base64url");

function deviceSignature(username, credential, expiresAt) {
  const credentialHash = crypto.createHash("sha256").update(String(credential)).digest("base64url");
  return crypto.createHmac("sha256", DEVICE_SECRET).update(`${username}.${expiresAt}.${credentialHash}`).digest("base64url");
}

// Solo valores con la forma de una cookie emitida: lo demás no saltea el corte temprano.
function deviceCookieValue(req, username) {
  if (!/^[a-z][a-z0-9_]{0,31}$/.test(username)) return "";
  const value = String(parseCookies(req)[DEVICE_COOKIE_PREFIX + username] || "");
  return /^\d{13}\.[\w-]{43}$/.test(value) ? value : "";
}

// Devuelve la firma si la cookie del pedido es válida para esta cuenta y clave.
function trustedDevice(req, username, credential) {
  if (!credential) return null;
  const [expiresAt, signature] = deviceCookieValue(req, username).split(".");
  if (!signature || Number(expiresAt) < Date.now()) return null;
  const expected = Buffer.from(deviceSignature(username, credential, expiresAt));
  const received = Buffer.from(signature);
  return expected.length === received.length && crypto.timingSafeEqual(expected, received) ? signature : null;
}

function deviceCookie(req, username, credential) {
  const expiresAt = String(Date.now() + DEVICE_COOKIE_TTL_MS);
  const secureFlag = isHttpsRequest(req) ? " Secure;" : "";
  return `${DEVICE_COOKIE_PREFIX}${username}=${expiresAt}.${deviceSignature(username, credential, expiresAt)}; HttpOnly;${secureFlag} SameSite=Strict; Path=/api/admin/login; Max-Age=${Math.floor(DEVICE_COOKIE_TTL_MS / 1000)}`;
}

// Cantidad de proxies de confianza delante del servidor (los que agregan una
// IP al final de X-Forwarded-For). Hostinger no lo documenta: medirlo (ver HANDOFF, Paso 2). Por defecto 1.
// Si el hosting suma un proxy más (CDN, balanceador), subir EAA_PROXY_HOPS; si
// no, todos los visitantes comparten IP y los límites (fichas por hora, intentos
// de login) se pegan entre sí. Medirlo con GET /api/admin/diagnostico-ip.
function proxyHops(env = process.env) {
  const hops = Number.parseInt(env.EAA_PROXY_HOPS, 10);
  return Number.isInteger(hops) && hops >= 1 && hops <= 5 ? hops : 1;
}

function forwardedForList(req) {
  return String(req.headers["x-forwarded-for"] || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

// Se cuenta desde la derecha: lo que está más a la izquierda lo puede escribir
// el cliente y permitiría elegir su IP aparente para eludir los límites.
function clientIp(req, hops = proxyHops()) {
  return forwardedForList(req).at(-hops) || req.socket.remoteAddress || "unknown";
}

// Solo para el rol admin: muestra qué le llega al servidor y qué IP calcula,
// para confirmar el hosting sin adivinar. Compará "ipCalculada" con tu IP pública.
function diagnosticoIp(req) {
  const h = req.headers;
  return {
    ipCalculada: clientIp(req),
    proxyHops: proxyHops(),
    xForwardedFor: forwardedForList(req),
    xRealIp: h["x-real-ip"] || null,
    forwarded: h.forwarded || null,
    cfConnectingIp: h["cf-connecting-ip"] || null,
    via: h.via || null,
    remoteAddress: req.socket.remoteAddress || null
  };
}

const SCHEMA = {
  GRUPOS: ["id", "nivel", "viaje", "colegio", "colegio_id", "curso", "division", "pasajeros_esperados", "estado", "created_at", "updated_at"],
  CONTRATOS: ["id", "codigo_contrato", "colegio_id", "colegio_nombre", "grupo_id", "nivel", "viaje", "curso", "division", "estado", "fecha_creacion", "observaciones", "created_at", "updated_at"],
  PASAJEROS: ["id", "pasajero_uuid", "grupo_id", "contrato_id", "codigo_contrato", "nombre", "dni", "nacimiento", "telefono", "responsable_nombre", "responsable_dni", "responsable_telefono", "vinculo", "responsable_cuil_cuit", "estado", "documentacion_estado", "ficha_medica_estado", "pago_estado", "observaciones", "created_at", "updated_at", "apellido", "responsable_apellido", "responsable_email", "plan_pago_id", "plan_nombre", "plan_cuotas"],
  FICHAS_ADHESION: [
    "id", "tipo", "pasajero_dni", "pasajero_nombre", "pasajero_apellido", "pasajero_tipo_documento", "pasajero_nacimiento", "pasajero_sexo",
    "responsable_nombre", "responsable_apellido", "responsable_tipo_documento", "responsable_numero_documento", "responsable_nacimiento",
    "responsable_parentesco", "responsable_email", "responsable_telefono", "responsable_celular", "responsable_cuil_cuit",
    "domicilio_calle", "domicilio_numero", "domicilio_piso", "domicilio_departamento", "domicilio_barrio", "domicilio_localidad",
    "domicilio_provincia", "domicilio_codigo_postal", "acepta_condiciones", "firma_data_url",
    "nivel", "viaje", "colegio_id", "colegio", "colegio_texto", "colegio_vinculado", "grado", "division", "curso_division",
    "plan_pago_id", "plan_nombre", "plan_cuotas", "grupo_asignado_id", "contrato_id", "codigo_contrato",
    "estado_revision", "documentacion_estado", "ficha_medica_estado", "autorizacion_estado", "motivo_rechazo", "observaciones",
    "email_estado", "email_error", "email_enviado_at", "created_at", "updated_at"
  ],
  FICHAS_TUTOR: ["id", "tipo", "pasajero_nombre", "pasajero_apellido", "pasajero_dni", "nombre", "apellido", "tipo_documento", "numero_documento", "cuil_cuit", "celular", "email", "parentesco", "estado_revision", "observaciones", "pasajero_id", "identidad_verificada", "created_at", "updated_at"],
  PLANES_PAGO: ["id", "contrato_id", "nombre", "cuotas", "descripcion", "activo", "orden"],
  COLEGIOS: ["id", "nombre", "provincia", "localidad", "codigo_oficial", "activo"],
  PAGOS: ["id", "pasajero_id", "pasajero_dni", "contrato_codigo", "fecha", "monto", "medio", "estado", "cuota_id", "comprobante_url", "observaciones", "created_at"],
  CUOTAS: ["id", "pasajero_id", "pasajero_dni", "contrato_codigo", "numero", "nombre", "monto", "vencimiento", "estado", "created_at", "updated_at"],
  CONFIG: ["clave", "valor", "descripcion", "updated_at"],
  TURISMO: ["id", "slug", "destino", "titulo", "duracion", "temporada", "fecha_salida", "fecha_regreso", "salida_garantizada", "precio_desde", "precio_valor", "moneda", "precio_base_doble", "suplemento_single", "precio_menor", "condicion_venta", "categorias", "descripcion_corta", "descripcion_larga", "incluye", "no_incluye", "formas_pago", "itinerario", "fotos", "estado", "destacado", "orden", "alojamiento", "transporte", "regimen_comidas", "disponibilidad", "cupos", "promocion", "video_url", "archivado", "created_at", "updated_at"]
};

const WRITE_ALLOWED = new Set(["GRUPOS", "CONTRATOS", "PASAJEROS", "FICHAS_ADHESION", "TURISMO", "FICHAS_TUTOR", "PLANES_PAGO", "COLEGIOS"]);

// Migración a Supabase (24/07): Grupos, Contratos, Pasajeros y Turismo
// (admin) pasan de Google Sheets a Postgres, mismo principio que ya se usó
// para FICHAS_ADHESION - se preserva el contrato HTTP exacto
// (GET/POST /api/google-sheets?sheet=X, fila plana) así que assets/js/app.js
// no necesita ningún cambio de lógica. La activación se hace recién después
// de respaldar y migrar/verificar los datos reales existentes. Pagos/Cuotas
// quedan fuera (nunca se persistieron de verdad, WRITE_ALLOWED nunca las
// incluyó) y el export manual de Turismo a JSON sigue igual, sin tocar.
// El cambio de fuente se activa explícitamente. Esto permite desplegar y
// probar el código sin cortar producción antes de cargar DATABASE_URL y
// migrar/verificar los datos que todavía viven en Sheets.
const POSTGRES_MIGRATION_REQUESTED = process.env.EAA_POSTGRES_MIGRATION_ENABLED === "true";
const POSTGRES_MIGRATION_ENABLED = POSTGRES_MIGRATION_REQUESTED && Boolean(process.env.DATABASE_URL);
if (POSTGRES_MIGRATION_REQUESTED && !process.env.DATABASE_URL) {
  console.error(
    "EAA_POSTGRES_MIGRATION_ENABLED=true pero DATABASE_URL no está configurada. " +
    "Se mantiene Google Sheets para evitar cortar producción."
  );
}
const POSTGRES_SHEETS = new Set(
  POSTGRES_MIGRATION_ENABLED
    ? ["GRUPOS", "CONTRATOS", "PASAJEROS", "TURISMO", "CONFIG", "FICHAS_TUTOR", "PLANES_PAGO", "COLEGIOS"]
    : []
);
const POSTGRES_LIST_FN = {
  GRUPOS: db.listGruposAdmin,
  CONTRATOS: db.listContratosAdmin,
  PASAJEROS: db.listPasajerosAdmin,
  TURISMO: db.listTurismoAdmin,
  CONFIG: db.listConfigAdmin,
  FICHAS_TUTOR: db.listFichasTutorAdmin,
  PLANES_PAGO: db.listPlanesPagoAdmin,
  COLEGIOS: db.listColegiosAdmin
};
const POSTGRES_SAVE_FN = {
  GRUPOS: db.saveGruposAdmin,
  CONTRATOS: db.saveContratosAdmin,
  PASAJEROS: db.savePasajerosAdmin,
  TURISMO: db.saveTurismoAdmin,
  FICHAS_TUTOR: db.saveFichasTutorAdmin,
  PLANES_PAGO: db.savePlanesPagoAdmin,
  COLEGIOS: db.saveColegiosAdmin
};
let cachedToken = null;

function parseCookies(req) {
  return Object.fromEntries(String(req.headers.cookie || "")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const index = part.indexOf("=");
      if (index === -1) return [part, ""];
      return [safeDecode(part.slice(0, index)), safeDecode(part.slice(index + 1))];
    }));
}

// Una cookie o ruta con % mal formado no debe tumbar el pedido con un 500.
function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

// Ingresos y salidas del panel quedan en la auditoría (sin IP ni claves). Si la base falla, el login no se corta.
function auditSession(accion, session) {
  if (!POSTGRES_MIGRATION_ENABLED) return;
  db.getPool()
    .query("insert into eventos_administrativos(entidad,accion,actor_username,detalle) values('sesion_admin',$1,$2,$3::jsonb)", [accion, session.user, JSON.stringify({ rol: session.role })])
    .catch((error) => console.error("No se pudo auditar la sesión:", safeErrorForLog(error)));
}

function sessionCookie(token, maxAgeSeconds, isSecureRequest = false) {
  const secureFlag = isSecureRequest ? " Secure;" : "";
  return `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly;${secureFlag} SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}; Priority=High`;
}

// Tarea diaria de bajas automáticas: la llama el programador del hosting con una clave propia, sin sesión del panel.
// Sin la variable, o con una clave corta, rechaza todo. La respuesta solo trae cantidades.
async function handleDailyWithdrawals(req, res) {
  const key = process.env.EAA_TAREAS_CLAVE || "";
  const received = /^Bearer (.+)$/.exec(req.headers.authorization || "")?.[1] || "";
  if (key.length < 32 || !safePasswordEqual(key, received)) return json(res, 403, { ok: false, error: "No autorizado." });
  if (req.method !== "POST") return json(res, 405, { ok: false, error: "Método no permitido" });
  if (!POSTGRES_MIGRATION_ENABLED) return json(res, 503, { ok: false, error: "La base de datos no está habilitada." });
  const result = await automaticWithdrawals.run();
  return json(res, result.estado === "con_errores" ? 500 : 200, { ok: result.estado !== "con_errores", ...result });
}

function safePasswordEqual(expected, received) {
  const expectedHash = crypto.createHash("sha256").update(String(expected || "")).digest();
  const receivedHash = crypto.createHash("sha256").update(String(received || "")).digest();
  return crypto.timingSafeEqual(expectedHash, receivedHash);
}

function safeErrorForLog(error) {
  return {
    name: String(error?.name || "Error").slice(0, 80),
    code: String(error?.code || "INTERNAL_ERROR").slice(0, 80)
  };
}

// Los hosts con proxy (Hostinger incluido) terminan HTTPS en el borde y
// reenvían por HTTP puro al contenedor, seteando x-forwarded-proto=https.
// En localhost (npm start) no hay proxy, así que esto da false correctamente
// y la cookie funciona igual en desarrollo sin el flag Secure (que el
// navegador ignoraría/bloquearía sobre HTTP de todos modos).
function isHttpsRequest(req) {
  if (!req || !req.headers) return false;
  // En producción el hosting siempre termina TLS antes de llegar al proceso.
  // No depender de una cabecera que un cliente puede intentar falsificar.
  if (process.env.NODE_ENV === "production") return true;
  return Boolean(req.socket?.encrypted);
}

function currentAdminSession(req) {
  const token = parseCookies(req)[ADMIN_SESSION_COOKIE];
  if (!token) return null;
  const session = adminSessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    adminSessions.delete(token);
    return null;
  }
  // Perfil de puesto: este pedido se atiende con el rol que cubre la tarea (lib/admin-access.js).
  return { token, ...session, ...(req.actingRole && {role:req.actingRole, perfil:session.role}) };
}

// Trámite que antes era solo del Administrador: Total, Caja y Administración lo hacen. Lo que mueve plata
// (liberados, bajas, refinanciaciones) sigue pidiendo el rol de administrador.
const canAdminister=session=>session.role==='admin'||session.perfil==='administracion';
// Administración no ve totales de plata: ingresos, egresos, saldos de caja ni lo cobrado por contrato.
const CONTRACT_TOTALS=['total','pagado','pendiente','favor','sin_imputar','saldo_cancelado_por_bajas','deuda_vencida_por_bajas','devoluciones_pendientes',
  'devoluciones_registradas','retenciones_por_bajas','cobrado_sin_distribuir_por_bajas'];
const withoutTotals=(session,row)=>session.perfil==='administracion'
  ? Object.fromEntries(Object.entries(row).filter(([key])=>!CONTRACT_TOTALS.includes(key))) : row;

function adminSessionPayload(session) {
  if (!session) return { authenticated: false };
  return {
    authenticated: true,
    user: session.user,
    role: adminAccess.panelProfile(session.role),
    registraCobros: adminAccess.administracionRegistraCobros(),
    label: session.label,
    expiresAt: session.expiresAt
  };
}

function securityHeaders(req) {
  req = req && req.headers ? req : { headers: {}, socket: {} };
  const headers = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "X-Permitted-Cross-Domain-Policies": "none",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Origin-Agent-Cluster": "?1",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy": [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com",
      "form-action 'self'",
      "script-src 'self' https://cdn.jsdelivr.net",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
      "connect-src 'self' https://apis.datos.gob.ar",
      "upgrade-insecure-requests"
    ].join("; ")
  };
  if (isHttpsRequest(req)) {
    headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
  }
  return headers;
}

function json(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...securityHeaders(res.req || {})
  });
  res.end(JSON.stringify(payload));
}

function jsonWithHeaders(req, res, status, payload, headers) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...securityHeaders(req),
    ...headers
  });
  res.end(JSON.stringify(payload));
}

function readBody(req, limitBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    // Se juntan Buffers y se decodifica al final: un carácter multibyte (ñ, á) partido entre dos chunks no se rompe.
    const chunks = [];
    let received = 0;
    let exceeded = false;
    req.on("data", (chunk) => {
      if (exceeded) return;
      received += chunk.length;
      if (received > limitBytes) {
        exceeded = true;
        chunks.length = 0;
        const error = new Error("Payload demasiado grande");
        error.statusCode = 413;
        reject(error);
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!exceeded) resolve(Buffer.concat(chunks).toString("utf8"));
    });
    req.on("error", reject);
  });
}

async function readJsonBody(req, limitBytes = MAX_BODY_BYTES) {
  const raw = await readBody(req, limitBytes);
  if (!raw.trim()) return {};
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const invalidJson = new Error("JSON inválido");
    invalidJson.statusCode = 400;
    throw invalidJson;
  }
  // Un body `null`, número o lista tiraba TypeError (500) en los handlers que leen campos.
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    const notObject = new Error("El cuerpo debe ser un objeto JSON");
    notObject.statusCode = 400;
    throw notObject;
  }
  return parsed;
}

function isStateChangingMethod(method) {
  return ["POST", "PUT", "PATCH", "DELETE"].includes(String(method || "").toUpperCase());
}

// Auditoría 25/07 - hallazgo real: "sin Origin -> permitir" dejaba pasar
// cualquier POST de estado (login, logout, guardar datos) que no mandara el
// header Origin - un navegador real SIEMPRE lo manda en fetch/XHR para
// métodos de estado (GET no cuenta, y acá solo se llama para esos), sea
// mismo origen o no. Solo clientes sin navegador (curl, scripts, un CSRF
// vía <form> clásico en vez de fetch) podían omitirlo, justo el caso que
// esta función existe para bloquear. Ahora "sin Origin" se trata como
// origen no permitido, no como caso especial permitido.
function sameOriginRequest(req) {
  if (!req || !req.headers) return false;
  const origin = req.headers.origin;
  if (!origin) return false;
  const host = String(req.headers.host || "").trim().toLowerCase();
  const protocol = isHttpsRequest(req) ? "https" : "http";
  try {
    return new URL(origin).origin === `${protocol}://${host}`;
  } catch (error) {
    return false;
  }
}

function requireSameOrigin(req, res) {
  if (!isStateChangingMethod(req.method) || sameOriginRequest(req)) return false;
  json(res, 403, { ok: false, error: "Origen no permitido" });
  return true;
}

function credentials() {
  if (GOOGLE_SHEETS_CREDENTIALS_JSON) {
    return JSON.parse(GOOGLE_SHEETS_CREDENTIALS_JSON);
  }
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    throw new Error(
      "Credenciales de Google Sheets no configuradas. En el hosting cargar GOOGLE_SHEETS_CREDENTIALS o GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON con el JSON completo de la service account."
    );
  }
  return JSON.parse(fs.readFileSync(CREDENTIALS_PATH, "utf8"));
}

async function accessToken() {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const cred = credentials();
  const now = Math.floor(Date.now() / 1000);
  const claim = {
    iss: cred.client_email,
    scope: "https://www.googleapis.com/auth/spreadsheets",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  };
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode(claim)}`;
  const signature = crypto.createSign("RSA-SHA256").update(unsigned).sign(cred.private_key, "base64url");
  const assertion = `${unsigned}.${signature}`;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error_description || payload.error || "No se pudo autenticar Google Sheets");
  cachedToken = { value: payload.access_token, expiresAt: Date.now() + (payload.expires_in || 3600) * 1000 };
  return cachedToken.value;
}

async function sheetsRequest(method, apiPath, body) {
  const token = await accessToken();
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}${apiPath}`, {
    method,
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message || "Error de Google Sheets");
  return payload;
}

async function appendSheetRows(sheet, rows) {
  const columns = SCHEMA[sheet];
  const values = rows.map((row) => columns.map((column) => row[column] || ""));
  const range = encodeURIComponent(`'${sheet}'!A:AZ`);
  await sheetsRequest("POST", `/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values });
}

async function readSheet(sheet) {
  const range = encodeURIComponent(`'${sheet}'!A:AZ`);
  const payload = await sheetsRequest("GET", `/values/${range}`, null);
  const values = payload.values || [];
  const headers = values.shift() || SCHEMA[sheet] || [];
  return values
    .filter((row) => row.some((value) => String(value || "").trim()))
    .map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] || ""])));
}

// FIX concurrencia: antes esta función hacía CLEAR + PUT del array completo que mandaba
// el navegador, asumiendo que ese array era "todo lo que debe existir" en la hoja. Si dos
// personas (ej. dos administrativos cargando pasajeros) guardaban en paralelo, la última
// escritura pisaba por completo lo que la otra acababa de guardar, sin fusionar nada.
//
// Ahora: se lee el contenido REAL y actual de la hoja justo antes de escribir, se fusiona
// por "id" (cada fila que llega actualiza/agrega su propio id, preservando cualquier otra
// fila que ya exista en la hoja y que este navegador no conozca), y solo se eliminan filas
// cuyo id venga explícito en deleteIds. Esto no es un lock atómico real (Sheets no lo da),
// pero cubre el escenario real: ediciones de distintas personas separadas por segundos o
// minutos, no la misma fila en el mismo instante exacto.
async function writeSheet(sheet, rows, deleteIds = []) {
  const columns = SCHEMA[sheet];
  const deleteIdSet = new Set((deleteIds || []).map((id) => String(id || "")));

  let mergedRows = Array.isArray(rows) ? rows : [];
  if (columns.includes("id")) {
    const currentRows = await readSheet(sheet).catch(() => []);
    const byId = new Map();
    currentRows.forEach((row) => {
      const id = String(row.id || "");
      if (id) byId.set(id, row);
    });
    (Array.isArray(rows) ? rows : []).forEach((row) => {
      const id = String(row.id || "");
      if (id) byId.set(id, row);
    });
    deleteIdSet.forEach((id) => byId.delete(id));
    mergedRows = [...byId.values()];
  }

  const values = [
    columns,
    ...mergedRows.map((row) => columns.map((column) => row[column] || ""))
  ];
  const range = encodeURIComponent(`'${sheet}'!A:AZ`);
  await sheetsRequest("POST", `/values/${range}:clear`, {});
  await sheetsRequest("PUT", `/values/${range}?valueInputOption=RAW`, { values });
}

// Solo TURISMO tiene lectura pública (catálogo web). CONFIG requiere sesión. GRUPOS y CONTRATOS
// ya no se entregan completos: la inscripción usa un endpoint de búsqueda
// acotado que devuelve como máximo cinco coincidencias activas.
// PASAJEROS, FICHAS_ADHESION, PAGOS y CUOTAS SÍ tienen datos
// personales reales (DNI, teléfono, nombre de responsables, muchos
// de menores de edad) - antes cualquiera podía leerlas sin
// autenticarse, con solo saber la URL. Ahora exigen sesión de admin.
// Solo lo que la web pública lee sin sesión. CONFIG no: el frontend nunca la pide por red.
const PUBLIC_READ_SHEETS = new Set(["TURISMO"]);

// SEGURIDAD: antes CUALQUIERA (sin login) podía escribir en /api/google-sheets
// para CUALQUIER hoja permitida (GRUPOS, CONTRATOS, PASAJEROS, TURISMO,
// FICHAS_ADHESION) - solo se chequeaba que la hoja existiera, nunca quién
// hacía el pedido. Eso significaba que alguien podía, sin loguearse:
//   - inyectar/corromper pasajeros, grupos, contratos o paquetes de turismo
//   - pisar la ficha de OTRA familia mandando el mismo "id" que ya existe
// Ahora ninguna hoja admite escritura sin sesión. La ficha pública (que era
// la única excepción) entra por POST /api/public/fichas, con validación
// completa y una sola ficha por pedido (ficha v2, 15/09/2026).
const PUBLIC_WRITE_SHEETS = new Set();

// FIX: el límite plano de 1000 caracteres por campo truncaba (corrompía)
// el itinerario y las fotos de Turismo en cuanto un viaje tenía un
// itinerario real de varios días o varias fotos - ambos se guardan como
// JSON serializado en un solo campo, y un itinerario de 7 días modesto
// ya ocupa ~1560 caracteres. Estos campos necesitan un límite bien más
// generoso; el resto de los campos (nombre, teléfono, etc.) se queda
// con el límite chico original.
const LONG_FIELD_LIMITS = {
  categorias: 3000,
  incluye: 8000,
  no_incluye: 5000,
  formas_pago: 5000,
  itinerario: 20000,
  fotos: 10000,
  descripcion_larga: 5000,
  alojamiento:2000,transporte:2000,regimen_comidas:2000,promocion:2000,
  observaciones: 3000,
  firma_data_url: 250000
};

function fieldLimitFor(column) {
  return LONG_FIELD_LIMITS[column] || MAX_FIELD_LENGTH;
}

function sanitizeRow(row, columns) {
  const clean = {};
  columns.forEach((column) => {
    clean[column] = String(row && typeof row === "object" ? row[column] ?? "" : "").slice(0, fieldLimitFor(column));
  });
  return clean;
}

function sanitizeRows(rows, columns) {
  return rows
    .filter((row) => row && typeof row === "object" && !Array.isArray(row))
    .map((row) => sanitizeRow(row, columns));
}

function sanitizeDeleteIds(deleteIds) {
  return deleteIds
    .map((id) => String(id || "").trim().slice(0, 200))
    .filter(Boolean);
}

async function handleSheets(req, res, url) {
  if (req.method === "GET") {
    const sheet = String(url.searchParams.get("sheet") || "");
    if (!Object.hasOwn(SCHEMA, sheet)) return json(res, 400, { ok: false, error: "Hoja no permitida" });
    const adminSession = currentAdminSession(req);
    if(adminSession?.role==='atencion_turismo' && sheet!=='TURISMO')
      return json(res,403,{ok:false,error:'Tu cuenta solo puede consultar o editar el catálogo de Turismo desde esta ruta.'});
    if (!PUBLIC_READ_SHEETS.has(sheet) && !adminSession) {
      return json(res, 401, { ok: false, error: "Necesitás iniciar sesión para ver esta información" });
    }
    if (sheet === "TURISMO" && !adminSession) {
      const rows = POSTGRES_SHEETS.has(sheet) ? await db.listTurismoAdmin({publicOnly:true}) : await readSheet(sheet);
      return json(res, 200, { ok: true, sheet, rows: catalog.publicRows(rows) });
    }
    // La pantalla Configuración ya es solo para el rol admin: el servidor lo hace valer.
    if (sheet === "CONFIG" && adminSession.role !== "admin") {
      return json(res, 403, { ok: false, error: "Esta información es solo para el administrador" });
    }
    // Auditoría 23/07: las fichas que entran por el formulario público
    // quedan en Supabase (más abajo, POST sin sesión), pero el admin acá
    // solo leía Sheets - una ficha nueva nunca aparecía en su bandeja. Se
    // combinan las dos fuentes (no se reemplaza Sheets, por si hay fichas
    // reales viejas cargadas ahí). Si CUALQUIERA de las dos falla, se deja
    // que el error se propague (mismo criterio que ya usa el admin en
    // app.js para no confundir "fetch falló" con "no hay datos") en vez de
    // devolver una lista silenciosamente incompleta.
    // Corrección (24/07): con POSTGRES_MIGRATION_ENABLED activo se decidió
    // no usar Google Sheets para nada, sin credenciales configuradas a
    // propósito - el merge de abajo (pensado para no perder fichas viejas
    // reales que quedaran en Sheets) llamaba a readSheet() igual, y sin
    // credenciales eso tira "Credenciales de Google Sheets no
    // configuradas" y devuelve 500 en vez de la lista de Postgres, que es
    // la única fuente real en este despliegue. Encontrado en el smoke test
    // de Hostinger antes de tocar ningún dato real.
    if (sheet === "FICHAS_ADHESION" && adminSession) {
      if (POSTGRES_MIGRATION_ENABLED) {
        return json(res, 200, { ok: true, sheet, rows: conFirmaPorUrl(adminWrite.versionedRows(await db.listFichasAdmin())) });
      }
      const [sheetsRows, postgresRows] = await Promise.all([readSheet(sheet), db.listFichasAdmin()]);
      return json(res, 200, { ok: true, sheet, rows: [...conFirmaPorUrl(postgresRows), ...sheetsRows] });
    }
    if (POSTGRES_SHEETS.has(sheet)) {
      return json(res, 200, { ok: true, sheet, rows: adminWrite.versionedRows(await POSTGRES_LIST_FN[sheet]()) });
    }
    // PAGOS y CUOTAS ya no viven en hojas: pagos y cuentas se leen por /api/admin/pagos y /api/admin/finanzas.
    if (POSTGRES_MIGRATION_ENABLED && (sheet === "PAGOS" || sheet === "CUOTAS")) {
      return json(res, 410, { ok: false, error: "Esta hoja ya no se usa. Los pagos y las cuotas están en el módulo de pagos." });
    }
    return json(res, 200, { ok: true, sheet, rows: await readSheet(sheet) });
  }
  if (req.method === "POST") {
    if (requireSameOrigin(req, res)) return;
    const payload = await readJsonBody(req);
    const sheet = String(payload.sheet || "");
    if (!Object.hasOwn(SCHEMA, sheet)) return json(res, 400, { ok: false, error: "Hoja no permitida" });
    if (!WRITE_ALLOWED.has(sheet)) return json(res, 403, { ok: false, error: "Escritura no habilitada para esta hoja" });

    const adminSession = currentAdminSession(req);
    if(adminSession?.role==='atencion_turismo' && sheet!=='TURISMO')
      return json(res,403,{ok:false,error:'Tu cuenta solo puede consultar o editar el catálogo de Turismo desde esta ruta.'});
    const isAdmin = Boolean(adminSession);
    if (!PUBLIC_WRITE_SHEETS.has(sheet) && !isAdmin) {
      return json(res, 401, { ok: false, error: "Necesitás iniciar sesión para modificar esta información" });
    }

    let rows = Array.isArray(payload.rows) ? payload.rows : [];
    let deleteIds = Array.isArray(payload.deleteIds) ? payload.deleteIds : [];
    if (rows.length > MAX_ADMIN_ROWS_PER_WRITE) {
      return json(res, 413, { ok: false, error: "Demasiadas filas para una sola escritura" });
    }
    if (deleteIds.length > MAX_DELETE_IDS_PER_WRITE) {
      return json(res, 413, { ok: false, error: "Demasiadas eliminaciones para una sola escritura" });
    }

    // Caja (con administración) llega con el rol de oficina: numera contratos y elimina paquetes de turismo.
    const fullAdmin = adminSession?.role === "admin" || adminSession?.perfil === "tesoreria";
    const autoNumber = sheet === "CONTRATOS" && rows.some(row => row?.generar_codigo === "1");
    if (autoNumber && (!POSTGRES_MIGRATION_ENABLED || !fullAdmin)) {
      return json(res, 403, { ok: false, error: "Solo Caja (con administración), Total o el Administrador pueden generar códigos de contrato grupal." });
    }
    rows = sanitizeRows(rows, autoNumber ? [...SCHEMA[sheet], "generar_codigo"] : SCHEMA[sheet]);
    deleteIds = sanitizeDeleteIds(deleteIds);
    // Permisos: el rol agencia crea y edita, pero solo el administrador elimina registros
    // (grupos, contratos, pasajeros, planes, viajes de Turismo, etc.). La baja de un colegio
    // es una edición (activo = false) y se puede revertir, por eso la agencia sí puede.
    if (deleteIds.length && adminSession?.role !== "admin" && !(fullAdmin && sheet === "TURISMO")) {
      return json(res, 403, { ok: false, error: "Solo Total o el administrador pueden eliminar registros. Podés editarlos o darlos de baja." });
    }

    if (POSTGRES_MIGRATION_ENABLED && (sheet === "FICHAS_ADHESION" || POSTGRES_SAVE_FN[sheet])) {
      const list = sheet === "FICHAS_ADHESION" ? db.listFichasAdmin : POSTGRES_LIST_FN[sheet];
      const save = sheet === "FICHAS_ADHESION"
        ? () => db.updateFichasAdmin(rows, adminSession.user)
        : () => POSTGRES_SAVE_FN[sheet](rows, deleteIds, adminSession.user);
      const result = await adminWrite.write({
        pool: db.getPool(), sheet, rows, deleteIds,
        expectedVersions: payload.expectedVersions, list, save, actor: adminSession.user
      });
      if (result.failed.length) {
        return json(res, 200, { ok: false, sheet, error: `No se guardó el pedido: ${result.failed.map((item) => item.error).join(" | ")}` });
      }
      return json(res, 200, { ok: true, sheet, updated: result.updated, versions: result.versions });
    }

    // Auditoría 23/07: la edición/aprobación de fichas desde el admin
    // manda TODAS las fichas conocidas por el navegador en un solo POST
    // (mezcla de las que ya vivían en Sheets con las que ahora vienen de
    // Supabase, ver GET de arriba). Se separan por forma de id: las UUID
    // son de Supabase, el resto sigue el camino de Sheets de siempre sin
    // ningún cambio de comportamiento para esas.
    if (sheet === "FICHAS_ADHESION" && isAdmin) {
      const postgresRows = rows.filter((row) => db.isFichaPostgresId(row.id));
      const sheetsRows = rows.filter((row) => !db.isFichaPostgresId(row.id));
      const sheetsDeleteIds = deleteIds.filter((id) => !db.isFichaPostgresId(id));
      // updateFichasAdmin ya no lanza excepción por una ficha con problema
      // (ver lib/db.js) - devuelve {updated, failed} para que una falla
      // puntual (ej. intentar aprobar sin consentimiento) no bloquee la
      // escritura a Sheets del resto del lote.
      const result = postgresRows.length
        ? await db.updateFichasAdmin(postgresRows, adminSession?.user)
        : { updated: 0, failed: [] };
      // Mismo motivo que en el GET de arriba: con la migración activa no
      // hay Sheets al que escribir (ni credenciales para intentarlo). Las
      // filas con id "viejo" (sheetsRows) en este despliegue son restos de
      // caché local sin nada real detrás - se ignoran en vez de intentar
      // escribirlas a una hoja que no se va a usar nunca.
      if (!POSTGRES_MIGRATION_ENABLED) {
        await writeSheet(sheet, sheetsRows, sheetsDeleteIds);
      }
      if (result.failed.length) {
        return json(res, 200, {
          ok: false,
          sheet,
          error: `${result.updated} ficha(s) guardadas. ${result.failed.length} con error: ${result.failed.map((f) => f.error).join(" | ")}`
        });
      }
      return json(res, 200, { ok: true, sheet });
    }

    if (POSTGRES_SHEETS.has(sheet)) {
      const result = await POSTGRES_SAVE_FN[sheet](rows, deleteIds, adminSession?.user);
      if (result.failed.length) {
        return json(res, 200, {
          ok: false,
          sheet,
          error: `${result.updated} fila(s) guardada(s). ${result.failed.length} con error: ${result.failed.map((f) => f.error).join(" | ")}`
        });
      }
      return json(res, 200, { ok: true, sheet });
    }

    await writeSheet(sheet, rows, deleteIds);
    return json(res, 200, { ok: true, sheet });
  }
  json(res, 405, { ok: false, error: "Método no permitido" });
}

async function handleAdminAuth(req, res, url) {
  if (url.pathname === "/api/admin/me" && req.method === "GET") {
    return json(res, 200, { ok: true, ...adminSessionPayload(currentAdminSession(req)) });
  }
  if (url.pathname === "/api/admin/login" && req.method === "POST") {
    if (requireSameOrigin(req, res)) return;
    const ip = clientIp(req);
    const payload = await readJsonBody(req, 20_000);
    const username = String(payload.username || "").trim().toLowerCase().slice(0, 100);
    const userKey = `user:${username}`;
    const pairKey = `ip:${ip}:${username}`;
    const connectionLimited = () => loginRateLimited(pairKey) || loginRateLimited(ip, LOGIN_IP_ATTEMPT_LIMIT) ||
      loginRateLimited(userKey, LOGIN_USER_ATTEMPT_LIMIT);
    const tooManyAttempts = () => json(res, 429, { ok: false, error: "Demasiados intentos fallidos. Esperá unos minutos antes de volver a intentar." });
    // Sin cookie de dispositivo, el pedido bloqueado se corta antes de consultar la base.
    if (!deviceCookieValue(req, username) && connectionLimited()) {
      return tooManyAttempts();
    }
    const password = String(payload.password || "").slice(0, 1000);
    const user = Object.hasOwn(ADMIN_USERS,username) ? ADMIN_USERS[username] : null;
    let metadata=null;
    if(!user && POSTGRES_MIGRATION_ENABLED && adminUsers.credentialName(username)) {
      metadata=await adminUsers.read(username);
    }
    const credential=user?.password || (metadata?.credencial_env && process.env[metadata.credencial_env]);
    const device = trustedDevice(req, username, credential);
    const deviceKeyName = device ? `device:${username}:${device}` : null;
    const limited = device
      ? loginRateLimited(deviceKeyName)
      : connectionLimited();
    if (limited) return tooManyAttempts();
    const failed = () => {
      registerFailedLogin(ip);
      registerFailedLogin(pairKey);
      registerFailedLogin(userKey);
      if (deviceKeyName) registerFailedLogin(deviceKeyName);
    };
    const configuredPassword = credential || "disabled-account-placeholder";
    if (!credential || !safePasswordEqual(configuredPassword, password)) {
      failed();
      return json(res, 401, { ok: false, error: "Usuario o contraseña incorrectos" });
    }
    if(user && POSTGRES_MIGRATION_ENABLED) metadata=await adminUsers.read(username,configuredAdminUser(username));
    if(metadata && !metadata.activo) {
      failed();
      return json(res,401,{ok:false,error:"Usuario o contraseña incorrectos"});
    }
    // Entrar con el dispositivo no renueva los intentos de quien ataca rotando IP.
    if (deviceKeyName) clearLoginAttempts(deviceKeyName);
    else {
      // El tope de la conexión no se renueva: una cuenta propia no devuelve intentos sobre las demás.
      clearLoginAttempts(pairKey);
      clearLoginAttempts(userKey);
    }
    // Una cuenta mantiene una sola sesión activa. Un nuevo ingreso invalida
    // tokens anteriores (útil al rotar claves o cerrar una sesión olvidada).
    for (const [existingToken, existingSession] of adminSessions) {
      if (existingSession.user === username) adminSessions.delete(existingToken);
    }
    const token = crypto.randomBytes(32).toString("base64url");
    const session = {
      user: username,
      role: metadata?.perfil || user.role,
      label: metadata?.nombre || user?.label || username,
      metadataVersion:metadata?.version ?? null,
      createdAt: Date.now(),
      expiresAt: Date.now() + ADMIN_SESSION_TTL_MS
    };
    adminSessions.set(token, session);
    auditSession("ingresar", session);
    return jsonWithHeaders(req, res, 200, { ok: true, ...adminSessionPayload(session) }, {
      "Set-Cookie": [
        sessionCookie(token, Math.floor(ADMIN_SESSION_TTL_MS / 1000), isHttpsRequest(req)),
        deviceCookie(req, username, credential)
      ]
    });
  }
  if (url.pathname === "/api/admin/logout" && req.method === "POST") {
    if (requireSameOrigin(req, res)) return;
    const session = currentAdminSession(req);
    if (session) {
      adminSessions.delete(session.token);
      auditSession("salir", session);
    }
    return jsonWithHeaders(req, res, 200, { ok: true, authenticated: false }, {
      "Set-Cookie": sessionCookie("", 0, isHttpsRequest(req))
    });
  }
  if (url.pathname === "/api/admin/diagnostico-ip" && req.method === "GET") {
    const session = currentAdminSession(req);
    if (!session) return json(res, 401, { ok: false, error: "Necesitás iniciar sesión para ver esta información" });
    if (session.role !== "admin") return json(res, 403, { ok: false, error: "Solo el administrador puede ver este diagnóstico" });
    return jsonWithHeaders(req, res, 200, { ok: true, ...diagnosticoIp(req) }, { "Cache-Control": "no-store" });
  }
  if (["/api/admin/me", "/api/admin/login", "/api/admin/logout", "/api/admin/diagnostico-ip"].includes(url.pathname)) {
    return json(res, 405, { ok: false, error: "Método no permitido" });
  }
  json(res, 404, { ok: false, error: "Endpoint no encontrado" });
}

function staticFile(req, res, url) {
  if (!["GET", "HEAD"].includes(req.method)) {
    res.writeHead(405, { "Allow": "GET, HEAD", ...securityHeaders(req) });
    return res.end("Method not allowed");
  }
  // Resolver únicamente entradas conocidas; nunca abrir carpetas del servidor.
  const adminEntries = ["admin", "admin-turismo", ...["colegios", "configuracion", "contratos", "fichas", "grupos", "pagos", "pasajeros", "turismo"].map(name => `admin/${name}`)];
  const decodedPath = safeDecode(url.pathname);
  const requestedEntry = decodedPath.replace(/^\/+|\/+$/g, "");
  if (requestedEntry === "admin" || requestedEntry.startsWith("admin/") || requestedEntry === "admin-turismo" || requestedEntry.startsWith("admin-turismo/")) {
    const session = currentAdminSession(req);
    if (!session) {
      res.writeHead(302, {
        "Location": "/#/admin",
        "Cache-Control": "no-store"
      });
      return res.end();
    }
  }
  const cleanPath = url.pathname === "/" ? "/index.html" : adminEntries.includes(requestedEntry) ? `/${requestedEntry}/index.html` : decodedPath;
  const publicPath = cleanPath.replace(/^\/+/, "");
  const normalizedPublicPath = path.posix.normalize(publicPath);
  // assets/source/ guarda logos fuente pesados (14 MB) que ninguna página usa: no se publican.
  const isPublicAsset = normalizedPublicPath.startsWith("assets/") && !normalizedPublicPath.startsWith("assets/source/") && !normalizedPublicPath.includes("../");
  const isPublicEntry = publicPath === "index.html" || adminEntries.some(entry => publicPath === `${entry}/index.html`);
  if (!isPublicAsset && !isPublicEntry) {
    res.writeHead(404, securityHeaders(req));
    return res.end("Not found");
  }
  const filePath = path.normalize(path.join(ROOT, cleanPath));
  if (isPublicAsset && !filePath.startsWith(path.join(ROOT, "assets") + path.sep)) {
    res.writeHead(404, securityHeaders(req));
    return res.end("Not found");
  }
  // Auditoría 23/07: "filePath.startsWith(ROOT)" por sí solo deja pasar un
  // caso borde (si existiera un directorio hermano cuyo nombre empieza
  // igual que ROOT, ej. ROOT + "-algo", también "empieza con ROOT" sin
  // estar realmente adentro). Exigir el separador de carpeta después cierra
  // ese caso sin cambiar el comportamiento para pedidos legítimos.
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
    res.writeHead(403, securityHeaders(req));
    return res.end("Forbidden");
  }
  const target = fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()
    ? path.join(filePath, "index.html")
    : filePath;
  if (!fs.existsSync(target)) {
    res.writeHead(404, securityHeaders(req));
    return res.end("Not found");
  }
  const ext = path.extname(target);
  const types = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".txt": "text/plain; charset=utf-8",
    ".xml": "application/xml; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".woff2": "font/woff2",
    ".ico": "image/x-icon"
  };
  // CSS y JS se revalidan con ETag: el navegador pregunta en cada visita pero recibe 304 sin cuerpo si no cambiaron,
  // así un deploy nuevo se ve enseguida sin volver a bajar ~400 KB. HTML y JSON siguen sin guardarse.
  const revalidated = [".css", ".js"].includes(ext);
  const cacheControl = revalidated
    ? "no-cache"
    : [".html", ".json"].includes(ext)
      ? "no-cache, no-store, must-revalidate"
      : "public, max-age=86400";
  const headers = {
    "Content-Type": types[ext] || "application/octet-stream",
    "Cache-Control": cacheControl,
    ...securityHeaders(req)
  };
  if (revalidated) {
    const info = fs.statSync(target);
    headers.ETag = `W/"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
    const coincide = String(req.headers["if-none-match"] || "").split(",").some((t) => t.trim().replace(/^W\//, "") === headers.ETag.replace(/^W\//, ""));
    if (coincide) {
      res.writeHead(304, { "Cache-Control": cacheControl, ETag: headers.ETag, ...securityHeaders(req) });
      return res.end();
    }
  }
  res.writeHead(200, headers);
  if (req.method === "HEAD") return res.end();
  const stream = fs.createReadStream(target);
  // Sin este manejador, un error de lectura (archivo borrado o ilegible entre el
  // existsSync y la apertura) tira el proceso entero. Los encabezados ya salieron:
  // solo se corta la conexión.
  stream.on("error", (error) => {
    console.error("Error leyendo archivo estático", safeErrorForLog(error));
    res.destroy();
  });
  stream.pipe(res);
}

// URLs públicas reales (SEO-1): index.html con el <head> de cada ruta. Un slug
// sin paquete publicado da 404 con el HTML del sitio para que la SPA muestre su página.
async function publicPage(req, res, url) {
  const base = seoPublico.origin(req.headers.host, isHttpsRequest(req));
  let packages = [];
  if (seoPublico.slugOf(url.pathname)) {
    try { packages = await catalog.list(); } catch (error) {
      console.error("No se pudo leer el catálogo para la página pública", safeErrorForLog(error));
      packages = null;
    }
  }
  const meta = seoPublico.page(url.pathname, base, packages);
  const body = seoPublico.html(await fs.promises.readFile(path.join(ROOT, "index.html"), "utf8"), meta);
  res.writeHead(meta.status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache, no-store, must-revalidate", ...securityHeaders(req) });
  res.end(req.method === "HEAD" ? undefined : body);
}

async function seoFile(req, res, url) {
  const base = seoPublico.origin(req.headers.host, isHttpsRequest(req));
  let body;
  if (url.pathname === "/robots.txt") body = seoPublico.robots(base);
  else {
    let packages;
    try { packages = await catalog.list(); } catch (error) {
      // Un sitemap sin los paquetes haría que los buscadores los den de baja: mejor un 503 y que reintenten.
      console.error("No se pudo leer el catálogo para el sitemap", safeErrorForLog(error));
      res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "300", ...securityHeaders(req) });
      return res.end("Sitemap no disponible");
    }
    body = seoPublico.sitemap(base, packages);
  }
  res.writeHead(200, { "Content-Type": url.pathname === "/robots.txt" ? "text/plain; charset=utf-8" : "application/xml; charset=utf-8", "Cache-Control": "no-store", ...securityHeaders(req) });
  res.end(req.method === "HEAD" ? undefined : body);
}

// Auditoría 23/07: loginAttempts/fichaSubmitAttempts/apiAttempts solo se
// limpian de forma perezosa (cuando esa misma IP vuelve a pedir algo
// después de vencida su ventana). Una IP que visita una sola vez y nunca
// vuelve queda para siempre en el Map. En un sitio público con tráfico
// real, sostenido durante semanas, esto es una fuga de memoria lenta
// pero real. adminSessions tiene el mismo problema si alguien cierra el
// navegador sin desloguearse. Barrido simple cada 15 minutos: no cambia
// ningún comportamiento visible, solo libera lo que ya venció.
function sweepExpiredEntries() {
  const now = Date.now();
  for (const [key, record] of loginAttempts) {
    if (now - record.firstAttemptAt > LOGIN_ATTEMPT_WINDOW_MS) loginAttempts.delete(key);
  }
  for (const [key, record] of fichaSubmitAttempts) {
    if (now - record.firstAttemptAt > FICHA_SUBMIT_WINDOW_MS) fichaSubmitAttempts.delete(key);
  }
  for (const [key, record] of apiAttempts) {
    if (now - record.firstAttemptAt > GENERAL_API_WINDOW_MS) apiAttempts.delete(key);
  }
  for (const [token, session] of adminSessions) {
    if (session.expiresAt <= now) adminSessions.delete(token);
  }
}
setInterval(sweepExpiredEntries, 15 * 60 * 1000).unref();

// ============ FICHA DE ADHESIÓN v2: rutas públicas y de admin ============
//
// El envío público usa rutas propias (antes iba por /api/google-sheets y el
// navegador mandaba TODAS las fichas acumuladas en localStorage, mostrando
// éxito sin esperar la respuesta). Se valida con el mismo módulo que usa el
// formulario (assets/js/modules/ficha-validation.js) y se responde 201 solo
// cuando la ficha quedó guardada.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_FICHA_BODY_BYTES = 400_000;

// Genera el PDF y envía el correo de una ficha ya guardada. Nunca lanza: el
// resultado queda en fichas_adhesion.email_estado para verlo en el admin.
// El PDF espera la firma como data URL: si está en Storage se descarga acá.
async function conFirmaEmbebida(fila,signatureReader=storage) {
  const bytes = await signatureReader.bytesFirma(fila.firma_data_url,{bucket:fila.firma_bucket});
  delete fila.firma_bucket;
  fila.firma_data_url = bytes ? `data:image/png;base64,${bytes.toString("base64")}` : "";
  return fila;
}

// El listado del admin no trae los bytes: las firmas de Storage se sirven por URL.
function conFirmaPorUrl(filas) {
  return filas.map((fila) => (
    storage.esRutaStorage(fila.firma_data_url) ? { ...fila, firma_data_url: `/api/admin/fichas/${fila.id}/firma` } : fila
  ));
}

async function procesarCorreoFicha(id, idempotencyKey, { reenvio = false, signatureReader=storage } = {}) {
  try {
    if (!email.correoConfigurado()) {
      await db.setFichaEmailResultado(id, { estado: "sin_configurar", reenvio });
      return;
    }
    const [fila] = await db.listFichasAdmin(id,{includeFirmaMetadata:true});
    if (!fila) {
      console.error("Correo de ficha sin enviar: la ficha no existe", id);
      return;
    }
    await conFirmaEmbebida(fila,signatureReader);
    const pdf = await fichaPdf.generarPdfFicha(fila);
    await email.enviarCorreoFicha(fila, pdf, idempotencyKey ? { idempotencyKey } : {});
  } catch (error) {
    console.error("Error al enviar el correo de la ficha:", id, safeErrorForLog(error));
    await db.setFichaEmailResultado(id, {
      estado: "error",
      reenvio,
      error: error.friendlyMessage || "No se pudo generar o enviar el correo."
    }).catch((dbError) => console.error("No se pudo registrar el error del correo de la ficha:", id, safeErrorForLog(dbError)));
    return;
  }
  await registrarCorreoEnviado(id, reenvio);
}

// Auditoría 08/12 (SF-4): el correo ya salió; si falla registrar «enviado» no
// se marca «error» (el admin lo reenviaría duplicado). Reintento acotado y log.
const REGISTRO_ENVIADO_ESPERAS_MS = [250, 1000];
async function registrarCorreoEnviado(id, reenvio) {
  for (let intento = 0; ; intento++) {
    try {
      await db.setFichaEmailResultado(id, { estado: "enviado", reenvio });
      return;
    } catch (error) {
      const espera = REGISTRO_ENVIADO_ESPERAS_MS[intento];
      console.error(espera === undefined
        ? "Correo de ficha enviado pero no se pudo registrar «enviado»; queda pendiente sin reenviar:"
        : "Correo de ficha enviado; reintentando registrar «enviado»:", id, safeErrorForLog(error));
      if (espera === undefined) return;
      await new Promise((resolve) => setTimeout(resolve, espera));
    }
  }
}

async function recuperarCorreosPendientes() {
  if (!email.correoConfigurado()) return;
  try {
    const batchSize = 25;
    let cursor = null;
    let processed = 0;
    while (true) {
      const pendientes = await db.listFichaEmailsPendientes(batchSize, cursor);
      for (const ficha of pendientes) {
        await procesarCorreoFicha(ficha.id, `ficha-${ficha.id}`);
      }
      processed += pendientes.length;
      if (pendientes.length < batchSize) break;
      cursor = pendientes.at(-1);
    }
    if (processed) {
      console.log(`Correos pendientes procesados al iniciar: ${processed}`);
    }
  } catch (error) {
    // El sitio debe seguir disponible aunque la recuperación de correo falle.
    console.error("No se pudieron recuperar los correos pendientes:", safeErrorForLog(error));
  }
}

async function handlePublicFicha(req, res,signatureReader=storage) {
  if (requireSameOrigin(req, res)) return;
  const ip = clientIp(req);
  if (fichaSubmitRateLimited(ip)) {
    return json(res, 429, { ok: false, error: "Se alcanzó el límite de envíos. Probá de nuevo más tarde o consultanos por WhatsApp." });
  }
  const body = await readJsonBody(req, MAX_FICHA_BODY_BYTES);
  const presencial = body?.modalidad === "presencial" ? currentAdminSession(req) : null;
  if (body?.modalidad === "presencial" && !presencial) {
    return json(res,401,{ok:false,error:"Iniciá sesión en Atención para registrar una inscripción presencial."});
  }
  if (presencial && !canAdminister(presencial)) {
    return json(res,403,{ok:false,error:"Tu cuenta no puede registrar inscripciones presenciales."});
  }
  if (presencial && !body.inscripcionCodigo) {
    return json(res,400,{ok:false,error:"Elegí un contrato desde Atención para registrar la inscripción presencial."});
  }

  // Primera pasada sin planes: descarta fichas incompletas antes de tocar la
  // base. El plan se valida en la segunda pasada, con los planes reales del
  // contrato.
  const previa = fichaValidation.validarFichaPax(body);
  if (Object.keys(previa.errores).length) {
    return json(res, 400, { ok: false, error: "Revisá los datos marcados.", errores: previa.errores });
  }
  try {
    body.firma = db.normalizeSignatureDataUrl(body.firma);
  } catch (error) {
    return json(res, 400, {
      ok: false,
      error: "Revisá los datos marcados.",
      errores: { firma: error.friendlyMessage || "Firma inválida." }
    });
  }
  if (body.inscripcionCodigo !== undefined && (typeof body.inscripcionCodigo !== "string" || !UUID_RE.test(body.inscripcionCodigo))) return json(res,400,{ok:false,error:"El enlace de inscripción no es válido."});
  const contexto = (body.inscripcionCodigo || UUID_RE.test(previa.datos.colegioId))
    ? await db.contextoInscripcion({
      colegioId: previa.datos.colegioId,
      nivel: previa.datos.nivel,
      viaje: `${previa.datos.destino} ${previa.datos.anio}`,
      grado: previa.datos.grado,
      division: previa.datos.division,
      codigo: body.inscripcionCodigo
    })
    : { contrato: null, grupoId: null, planes: [] };
  if (["ambiguo","pausada","enlace_invalido"].includes(contexto.estado)) return json(res,409,{ok:false,error:contexto.estado==="ambiguo"?"Hay más de un contrato para este curso. Pedí a la agencia el enlace del contrato correcto.":"La inscripción del grupo no está disponible. Pedí a la agencia un enlace vigente."});
  if (body.inscripcionCodigo) {
    const selected=contexto.seleccion;
    const same=(a,b)=>String(a||"").trim().toLocaleLowerCase("es-AR")===String(b||"").trim().toLocaleLowerCase("es-AR");
    if (!selected || !same(selected.colegioId,previa.datos.colegioId) || !same(selected.nivel,previa.datos.nivel) || !same(selected.viaje,`${previa.datos.destino} ${previa.datos.anio}`) || !same(selected.division,previa.datos.division) || String(selected.grado).replace(/\D/g,"")!==String(previa.datos.grado).replace(/\D/g,"")) return json(res,400,{ok:false,error:"Los datos del grupo no coinciden con el enlace de inscripción. Volvé a abrir el enlace de la agencia."});
  }
  const validacion = fichaValidation.validarFichaPax(body, { planesDisponibles: contexto.planes.map((plan) => plan.id) });
  if (!validacion.ok) {
    return json(res, 400, { ok: false, error: "Revisá los datos marcados.", errores: validacion.errores });
  }
  registerFichaSubmit(ip);
  let guardada;
  let firmaSubida = null;
  try {
    if (storage.storageConfigurado()) {
      firmaSubida = await storage.subirFirma(validacion.datos.firma, crypto.randomUUID());
      validacion.datos.firma = firmaSubida;
    }
    guardada = await db.insertFichaPublica(validacion.datos, contexto, presencial?.user);
  } catch (error) {
    // La ficha no se guardó: la firma ya subida quedaría huérfana en el bucket.
    if (firmaSubida) {
      await storage.borrarFirma(firmaSubida).catch((e) => console.error("No se pudo borrar la firma huérfana:", safeErrorForLog(e)));
    }
    if (error.statusCode === 400) {
      return json(res, 400, { ok: false, error: error.message, errores: error.errores || {} });
    }
    if (error.statusCode === 409) return json(res, 409, { ok: false, error: error.message });
    console.error("Error al guardar ficha de adhesión:", safeErrorForLog(error));
    return json(res, 500, {
      ok: false,
      error: "No se pudo guardar la ficha. Tus datos siguen cargados: intentá de nuevo en unos minutos o consultanos por WhatsApp."
    });
  }
  // Guardar la ficha y enviar el correo son resultados distintos: el correo
  // se procesa después de responder y todavía puede fallar.
  json(res, 201, {
    ok: true,
    id: guardada.id,
    referencia: fichaValidation.referenciaFicha(guardada.id),
    emailDestino: email.enmascararEmail(validacion.datos.responsableEmail),
    emailEstado: email.correoConfigurado() ? "pendiente" : "sin_configurar"
  });
  setImmediate(() => procesarCorreoFicha(guardada.id,undefined,{signatureReader}));
}

async function handlePublicFichaTutor(req, res) {
  if (requireSameOrigin(req, res)) return;
  const ip = clientIp(req);
  if (fichaSubmitRateLimited(ip)) {
    return json(res, 429, { ok: false, error: "Se alcanzó el límite de envíos. Probá de nuevo más tarde o consultanos por WhatsApp." });
  }
  const body = await readJsonBody(req, 20_000);
  const validacion = fichaValidation.validarFichaTutor(body);
  if (!validacion.ok) {
    return json(res, 400, { ok: false, error: "Revisá los datos marcados.", errores: validacion.errores });
  }
  registerFichaSubmit(ip);
  try {
    const guardada = await db.insertFichaTutor(validacion.datos);
    return json(res, 201, { ok: true, id: guardada.id });
  } catch (error) {
    if (error.statusCode === 409) return json(res, 409, { ok: false, error: error.message });
    console.error("Error al guardar ficha de tutor:", safeErrorForLog(error));
    return json(res, 500, { ok: false, error: "No se pudo guardar el registro. Intentá de nuevo en unos minutos." });
  }
}

// /api/admin/fichas/:id/pdf y /api/admin/fichas/:id/reenviar-correo.
// Devuelve false si la ruta no es de este handler.
async function handleAdminFicha(req, res, url,signatureReader=storage) {
  const match = /^\/api\/admin\/fichas\/([^/]+)\/(pdf|reenviar-correo|firma)$/.exec(url.pathname);
  if (!match) return false;
  if (!currentAdminSession(req)) {
    json(res, 401, { ok: false, error: "Necesitás iniciar sesión." });
    return true;
  }
  const [, id, accion] = match;
  if (!UUID_RE.test(id)) {
    json(res, 404, { ok: false, error: "Ficha no encontrada." });
    return true;
  }
  if (accion === "pdf" && req.method === "GET") {
    const [fila] = await db.listFichasAdmin(id,{includeFirmaMetadata:true});
    if (!fila) {
      json(res, 404, { ok: false, error: "Ficha no encontrada." });
      return true;
    }
    const pdf = await fichaPdf.generarPdfFicha(await conFirmaEmbebida(fila,signatureReader));
    res.writeHead(200, {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fichaPdf.nombreArchivoPdf(fila)}"`,
      "Cache-Control": "no-store",
      ...securityHeaders(req)
    });
    res.end(Buffer.from(pdf));
    return true;
  }
  if (accion === "firma" && req.method === "GET") {
    const [fila] = await db.listFichasAdmin(id,{includeFirmaMetadata:true});
    const bytes = fila && await signatureReader.bytesFirma(fila.firma_data_url,{bucket:fila.firma_bucket});
    if (!bytes) {
      json(res, 404, { ok: false, error: "Firma no encontrada." });
      return true;
    }
    res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store", ...securityHeaders(req) });
    res.end(bytes);
    return true;
  }
  if (accion === "reenviar-correo" && req.method === "POST") {
    if (requireSameOrigin(req, res)) return true;
    try {
      const result=await fichaEmailResend.resend(id,await readJsonBody(req,2000),currentAdminSession(req).user,{
        configured:()=>email.correoConfigurado(),
        prepare:async enabled=>{
          const [fila]=await db.listFichasAdmin(id,{includeFirmaMetadata:true});
          if(!fila) throw Object.assign(new Error('Ficha no encontrada.'),{statusCode:404});
          if(!enabled) return {hash:null};
          await conFirmaEmbebida(fila,signatureReader);
          const pdf=await fichaPdf.generarPdfFicha(fila);
          const hash=crypto.createHash('sha256').update(JSON.stringify(email.armarCorreoFicha(fila,pdf))).digest('hex');
          return {fila,pdf,hash};
        },
        send:(prepared,idempotencyKey)=>email.enviarCorreoFicha(prepared.fila,prepared.pdf,{idempotencyKey})
      });
      json(res,200,{ok:true,...result});
    } catch(error) {
      if(!error.statusCode) throw error;
      json(res,error.statusCode,{ok:false,error:error.message,nuevo_intento_requerido:Boolean(error.nuevoIntentoRequerido)});
    }
    return true;
  }
  json(res, 405, { ok: false, error: "Método no permitido" });
  return true;
}

async function sendPaymentReceipt(req, res, payment, options) {
  const pdf = await paymentReceipt.generate(payment, options);
  res.writeHead(200, {
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="comprobante-${payment.id}.pdf"`,
    "Cache-Control": "private, no-store",
    ...securityHeaders(req)
  });
  return res.end(Buffer.from(pdf));
}

async function handleCashRegister(req, res, url) {
  const session = currentAdminSession(req);
  if (!session) return json(res, 401, {ok:false,error:"Iniciá sesión para consultar Caja."});
  if (!["admin","agencia","caja"].includes(session.role)) return json(res, 403, {ok:false,error:"Tu cuenta no tiene acceso a Caja."});
  if (!POSTGRES_MIGRATION_ENABLED) return json(res, 503, {ok:false,error:"Caja requiere la base de datos habilitada."});
  if (req.method === "POST" && requireSameOrigin(req, res)) return;
  if (req.method === "GET" && url.pathname === "/api/admin/caja/pasajeros") {
    return json(res,200,{ok:true,...await cashRegister.findPassengers(url.searchParams)});
  }
  if (req.method === "GET" && url.pathname === "/api/admin/caja") return json(res, 200, {ok:true,...await cashRegister.status()});
  if (req.method === "GET" && url.pathname === "/api/admin/caja/cierres") return json(res,200,{ok:true,...await cashRegister.closedSessions(url.searchParams)});
  if (req.method === "GET" && url.pathname === "/api/admin/caja/devoluciones") return json(res,200,{ok:true,devoluciones:await cashRegister.pendingRefunds()});
  const student=/^\/api\/admin\/caja\/pasajeros\/([0-9a-f-]{36})(\/cobrar)?$/i.exec(url.pathname);
  if (req.method === "GET" && student && !student[2]) {
    return json(res,200,{ok:true,...await cashRegister.studentDetail(student[1])});
  }
  if (req.method === "POST" && student?.[2]) {
    const body=await readJsonBody(req,10000);
    const result=await paymentsLedger.create({...body,pasajeroId:student[1]},session.user,false,true,{reglaFecha:true});
    return json(res,result.creado?201:200,{ok:true,...result});
  }
  if (req.method === "GET" && url.pathname === "/api/admin/caja/transferencias") return json(res, 200, {ok:true,...await cashRegister.transfers(url.searchParams)});
  if (req.method === "GET" && url.pathname === "/api/admin/caja/comprobantes") return json(res,200,{ok:true,comprobantes:await documents.paymentEvidence()});
  const proof = /^\/api\/admin\/caja\/comprobantes\/([^/]+)\/revisar$/.exec(url.pathname);
  if (req.method === "POST" && proof) return json(res,200,{ok:true,documento:await documents.reviewPaymentEvidence(proof[1],await readJsonBody(req,10000),session.user)});
  const action = {"/api/admin/caja/conciliar":cashRegister.reconcile,"/api/admin/caja/abrir":cashRegister.open,"/api/admin/caja/egreso":cashRegister.expense,"/api/admin/caja/devoluciones":cashRegister.refund,"/api/admin/caja/cerrar":cashRegister.close,"/api/admin/caja/reabrir":cashRegister.reopen}[url.pathname];
  if (req.method !== "POST" || !action) return json(res, 405, {ok:false,error:"Método no permitido"});
  return json(res, 200, {ok:true,registro:await action(await readJsonBody(req, 10000),session.user)});
}

async function handleAdminPayments(req, res, url) {
  const tourism = url.pathname === "/api/admin/caja/turismo" || url.pathname.startsWith("/api/admin/caja/turismo/");
  const path = tourism ? url.pathname.replace("/api/admin/caja/turismo","/api/admin/pagos") : url.pathname;
  const session = currentAdminSession(req);
  if (!session) return json(res, 401, { ok: false, error: "Iniciá sesión para ver los pagos." });
  if (tourism && !["admin","agencia","caja"].includes(session.role)) return json(res,403,{ok:false,error:"Tu cuenta no tiene acceso a cobranzas de Turismo."});
  if (!tourism && path === "/api/admin/pagos" && !["admin","agencia"].includes(session.role)) return json(res,403,{ok:false,error:"Tu cuenta no tiene acceso a los pagos estudiantiles."});
  if (!POSTGRES_MIGRATION_ENABLED) return json(res, 503, { ok: false, error: "Los pagos manuales requieren la base de datos habilitada." });
  if (req.method === "POST" && requireSameOrigin(req, res)) return;
  try {
    if (path === "/api/admin/pagos" && req.method === "GET") {
      if (tourism) {
        const history=await paymentsLedger.tourismHistory(url.searchParams);
        return json(res,200,{ok:true,...history,paquetes:await paymentsLedger.tourismCatalog()});
      }
      return json(res,200,{ok:true,pagos:await paymentsLedger.list()});
    }
    if (path === "/api/admin/pagos" && req.method === "POST") {
      const result = await paymentsLedger.create(await readJsonBody(req, 10000), session.user,tourism,session.role==="caja",{reglaFecha:true});
      return json(res, result.creado ? 201 : 200, { ok: true, ...result });
    }
    const receipt = /^\/api\/admin\/pagos\/([^/]+)\/comprobante\.pdf$/.exec(path);
    if (receipt && req.method === "GET") {
      if (!["admin", "agencia", "caja"].includes(session.role)) return json(res, 403, {ok:false,error:"Tu cuenta no tiene acceso al comprobante."});
      return sendPaymentReceipt(req, res, await paymentsLedger.receipt(receipt[1],tourism), { includeAnnulmentReason: true });
    }
    const match = path.match(/^\/api\/admin\/pagos\/([^/]+)\/anular$/);
    if (match && req.method === "POST") {
      if (!["admin","caja"].includes(session.role)) return json(res, 403, { ok: false, error: "Tu cuenta no puede anular pagos." });
      const pago = await paymentsLedger.annul(match[1], await readJsonBody(req, 10000), session.user,tourism);
      return json(res, 200, { ok: true, pago });
    }
    return json(res, 405, { ok: false, error: "Método no permitido" });
  } catch(error) {
    if (error.code === "42P01") return json(res, 503, { ok: false, error: "El registro manual de pagos todavía no está habilitado en esta base." });
    throw error;
  }
}

async function auditReportExport(reporte,params,session,filas,keys,corte,recordId=null) {
  const filtros=Object.fromEntries(keys.flatMap(key=>{
    const value=params.get(key);
    return value?[[key,value]]:[];
  }));
  await db.getPool().query(`insert into eventos_administrativos(entidad,accion,actor_username,detalle,entidad_id)
    values('reporte','exportar',$1,$2::jsonb,$3)`,
    [session.user,JSON.stringify({reporte,filtros,filas,corte}),recordId]);
  return filtros;
}

async function handleAcademic(req,res,url) {
  const session=currentAdminSession(req);
  if(!session)return json(res,401,{ok:false,error:"Iniciá sesión para administrar promociones y salidas."});
  if(!POSTGRES_MIGRATION_ENABLED)return json(res,503,{ok:false,error:"La organización académica requiere la base de datos habilitada."});
  if(req.method==="POST" && requireSameOrigin(req,res))return;
  try {
    if(url.pathname==="/api/admin/academico" && req.method==="GET")return json(res,200,{ok:true,...await academic.metadata()});
    if (url.pathname==="/api/admin/academico/salidas" && req.method==="GET") {
      const corte=new Date().toISOString();
      const report=await academic.departureDirectory(url.searchParams);
      if (url.searchParams.get('exportar')==='1') {
        report.filtros=await auditReportExport('operativo',url.searchParams,session,report.salidas.length,
          ['q','estado','desde','hasta','colegio','temporada','alertas'],corte);
      }
      return json(res,200,{ok:true,...report,corte});
    }
    const logistics=/^\/api\/admin\/academico\/contingentes\/([^/]+)\/logistica$/.exec(url.pathname);
    if (logistics) {
      if (!["admin","agencia","operaciones"].includes(session.role)) return json(res,403,{ok:false,error:"Tu cuenta no tiene acceso a logística."});
      const id=safeDecode(logistics[1]);
      if (req.method==="GET") return json(res,200,{ok:true,...await academic.logistics(id)});
      if (req.method==="POST") {
        if (!["admin","operaciones"].includes(session.role)) return json(res,403,{ok:false,error:"Tu cuenta puede consultar la logística de la salida."});
        const result=await academic.saveLogistics(id,await readJsonBody(req,80000),session.user);
        return json(res,result.creada?201:200,{ok:true,...result});
      }
    }
    const list=/^\/api\/admin\/academico\/contingentes\/([^/]+)\/lista$/.exec(url.pathname);
    if (list) {
      if (!['admin','agencia','operaciones'].includes(session.role)) {
        return json(res,403,{ok:false,error:'Tu cuenta no tiene acceso a la lista de salida.'});
      }
      const id=safeDecode(list[1]);
      if (req.method==='GET') {
        const revision=url.searchParams.get('exportarRevision');
        if (revision===null) return json(res,200,{ok:true,...await academic.departureList(id)});
        const snapshot=await academic.departureListSnapshot(id,revision);
        await auditReportExport('lista_autorizada',url.searchParams,session,snapshot.autorizacion.pasajeros.length,
          ['exportarRevision'],new Date().toISOString(),id);
        return json(res,200,{ok:true,...snapshot});
      }
      if (req.method==='POST') {
        if (session.role==='agencia') return json(res,403,{ok:false,error:'Tu cuenta solo puede consultar la lista de salida.'});
        const result=await academic.authorizeDepartureList(id,await readJsonBody(req,10000),session.user);
        return json(res,result.creada?201:200,{ok:true,...result});
      }
    }
    const closing=/^\/api\/admin\/academico\/contingentes\/([^/]+)\/cierre$/.exec(url.pathname);
    if (closing && req.method==='POST') {
      if (session.role!=='admin') return json(res,403,{ok:false,error:'Solo Administración puede cerrar una salida.'});
      const result=await academic.closeDeparture(safeDecode(closing[1]),await readJsonBody(req,2000),session.user);
      return json(res,200,{ok:true,...result});
    }
    const control=/^\/api\/admin\/academico\/contingentes\/([^/]+)\/control$/.exec(url.pathname);
    if (control && req.method==="GET") {
      if (!["admin","agencia","operaciones"].includes(session.role)) return json(res,403,{ok:false,error:"Tu cuenta no tiene acceso al control de salida."});
      const exportList=url.searchParams.get("exportar")==="1";
      const corte=new Date().toISOString();
      const report=await academic.departureControl(control[1],url.searchParams,
        {showAmounts:!exportList&&session.role!=="operaciones",exportList});
      if (exportList) {
        await auditReportExport('listado_operativo',url.searchParams,session,report.pasajeros.length,
          ['pendiente'],corte,control[1]);
      }
      return json(res,200,{ok:true,...report});
    }

    if(req.method!=="POST")return json(res,405,{ok:false,error:"Método no permitido"});
    const body=await readJsonBody(req,100000);
    if(!body||typeof body!=="object"||Array.isArray(body))return json(res,400,{ok:false,error:"Enviá un objeto con los datos del registro."});
    const collection=/^\/api\/admin\/academico\/(promociones|contingentes)$/.exec(url.pathname);
    if(collection){const result=await academic.save(collection[1],body,session.user);return json(res,result.creado?201:200,{ok:true,...result});}
    const group=/^\/api\/admin\/academico\/grupos\/([^/]+)$/.exec(url.pathname);
    if(group)return json(res,200,{ok:true,grupo:await academic.linkGroup(safeDecode(group[1]),body,session.user)});
    const passenger=/^\/api\/admin\/academico\/pasajeros\/([^/]+)$/.exec(url.pathname);
    if(passenger)return json(res,200,{ok:true,...await academic.assignPassenger(safeDecode(passenger[1]),body,session.user)});
    return json(res,405,{ok:false,error:"Método no permitido"});
  } catch(error) {
    if(error.code==="42P01"||error.code==="42703")return json(res,503,{ok:false,error:"La organización académica todavía no está habilitada en esta base."});
    if(error.code==="23505")return json(res,409,{ok:false,error:error.constraint==="contingentes_identidad_uk"?"Ya existe una salida de ese viaje con el mismo nombre y fecha.":"Ya existe una promoción con ese colegio, nivel, año y nombre."});
    if(error.code==="23503")return json(res,409,{ok:false,error:"La relación cambió o tiene pasajeros asignados. Revisá los vínculos antes de guardar."});
    if(error.code==="23514")return json(res,400,{ok:false,error:"Revisá los datos y que el nivel de la promoción corresponda al grupo."});
    throw error;
  }
}

function sendPrivateDocument(res,file) {
  const filename=encodeURIComponent(file.nombre).replace(/[!'()*]/g,char=>"%"+char.charCodeAt(0).toString(16));
  res.writeHead(200,{"Content-Type":file.mime,"Content-Length":file.bytes.length,"Content-Disposition":`attachment; filename="documento.${file.mime==="application/pdf"?"pdf":file.mime==="image/png"?"png":"jpg"}"; filename*=UTF-8''${filename}`,"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff","Content-Security-Policy":"sandbox; default-src 'none'","Cross-Origin-Resource-Policy":"same-origin"});return res.end(file.bytes);
}

const documentTemplates = new Map([
  ["adhesion", ["assets/pdf/ficha-adhesion-template.pdf", "plantilla-ficha-adhesion.pdf"]],
  ["medica", ["lib/templates/ficha-medica-oficio.pdf", "plantilla-ficha-medica-oficio.pdf"]]
]);

async function handleDocuments(req,res,url) {
  if(!POSTGRES_MIGRATION_ENABLED)return json(res,503,{ok:false,error:"Los documentos privados requieren la base habilitada."});
  const adminRoute=url.pathname.startsWith("/api/admin/");
  const admin=adminRoute?currentAdminSession(req):null;
  const identity=adminRoute?null:await passengerPortal.session(parseCookies(req)[passengerPortal.COOKIE]);
  if(!admin&&!identity)return json(res,401,{ok:false,error:"Necesitás una sesión vigente para acceder a documentos privados."});
  if(req.method==="POST"&&requireSameOrigin(req,res))return;
  try {
    const operationalFile=adminRoute?/^\/api\/admin\/documentos\/contingentes\/([^/]+)\/([^/]+)\/archivo$/.exec(url.pathname):null;
    const adminList=/^\/api\/admin\/documentos\/(contratos|pasajeros|contingentes)\/([^/]+)$/.exec(url.pathname);
    const portalList=/^\/api\/portal\/pasajeros\/([^/]+)\/documentos$/.exec(url.pathname);
    const download=adminRoute?/^\/api\/admin\/documentos\/([^/]+)\/archivo$/.exec(url.pathname):/^\/api\/portal\/pasajeros\/([^/]+)\/documentos\/([^/]+)\/archivo$/.exec(url.pathname);
    if((download||operationalFile)&&req.method==="GET") {
      const documentId=safeDecode(operationalFile?operationalFile[2]:download[adminRoute?1:2]);
      const file=await documents.download(documentId,{identity,pasajeroId:adminRoute?null:safeDecode(download[1]),
        actor:admin?.user,onlyPaymentEvidence:admin?.role==="caja",departureId:operationalFile?safeDecode(operationalFile[1]):null});
      return sendPrivateDocument(res,file);
    }
    if(adminList||portalList) {
      const type=adminList?adminList[1]:"pasajeros",id=safeDecode(adminList?adminList[2]:portalList[1]);
      if(req.method==="GET")return json(res,200,{ok:true,...await documents.list(type,id,{identity,antes:url.searchParams.get("antes")})});
      if(req.method==="POST") {
        if (type==='contingentes' && !["admin","operaciones"].includes(admin.role)) {
          return json(res,403,{ok:false,error:"Tu cuenta puede consultar los documentos operativos."});
        }
        const body=await readJsonBody(req,7*1024*1024+10000);
        if(!body||typeof body!=="object"||Array.isArray(body))return json(res,400,{ok:false,error:"Elegí un documento para adjuntar."});
        const result=await documents.upload(type,id,body,admin?.user||`portal:${identity.id}`,identity);
        return json(res,result.creado?201:200,{ok:true,...result});
      }
    }
    const review=/^\/api\/admin\/documentos\/([^/]+)\/revisar$/.exec(url.pathname);
    if(review&&req.method==="POST") {
      const body=await readJsonBody(req,10000);
      if(!body||typeof body!=="object"||Array.isArray(body))return json(res,400,{ok:false,error:"Revisá el estado del documento."});
      return json(res,200,{ok:true,documento:await documents.review(safeDecode(review[1]),body,admin.user)});
    }
    return json(res,405,{ok:false,error:"Método no permitido"});
  } catch(error) {
    if(error.code==="42P01"||error.code==="42703")return json(res,503,{ok:false,error:"La gestión de documentos privados todavía no está habilitada en esta base."});
    if(error.code==="23503")return json(res,409,{ok:false,error:"El contrato o pasajero cambió. Volvé a consultar antes de adjuntar."});
    if([502,503].includes(error.statusCode))return json(res,error.statusCode,{ok:false,error:error.message});
    throw error;
  }
}

const portalAttempts = new Map();
function portalCookie(token,req) {
  const age=token?passengerPortal.SESSION_SECONDS:0;
  return `${passengerPortal.COOKIE}=${token}; HttpOnly; ${isHttpsRequest(req)?"Secure; ":""}SameSite=Strict; Path=/api/portal; Max-Age=${age}`;
}
async function handlePassengerPortal(req,res,url,signatureReader=storage) {
  if(!POSTGRES_MIGRATION_ENABLED)return json(res,503,{ok:false,error:"El portal privado todavía no está habilitado."});
  const adminRoute = url.pathname.startsWith("/api/admin/portal/");
  const admin = adminRoute ? currentAdminSession(req) : null;
  if(adminRoute && !admin)return json(res,401,{ok:false,error:"Iniciá sesión para administrar accesos."});
  if(adminRoute && admin.role!=="admin")return json(res,403,{ok:false,error:"Solo el administrador puede gestionar accesos privados."});
  if(req.method==="POST" && requireSameOrigin(req,res))return;
  try {
    const raw = parseCookies(req)[passengerPortal.COOKIE];
    const body = req.method==="POST" ? await readJsonBody(req,10000) : null;
    if(req.method==="POST" && (!body||typeof body!=="object"||Array.isArray(body)))return json(res,400,{ok:false,error:"Enviá un objeto con los datos del acceso."});
    const target=/^\/api\/admin\/portal\/pasajeros\/([^/]+)(\/(invitar|revocar))?$/.exec(url.pathname);
    if(target && req.method==="GET" && !target[2])return json(res,200,{ok:true,...await passengerPortal.targets(safeDecode(target[1]))});
    if(target && req.method==="POST" && target[3]==="invitar")return json(res,201,{ok:true,...await passengerPortal.invite(safeDecode(target[1]),body,admin.user)});
    if(target && req.method==="POST" && target[3]==="revocar")return json(res,200,{ok:true,...await passengerPortal.revoke(safeDecode(target[1]),body,admin.user)});
    if(adminRoute)return json(res,405,{ok:false,error:"Método no permitido"});
    if(url.pathname==="/api/portal/acceso" && req.method==="POST") {
      const key=clientIp(req);
      if(genericRateLimited(portalAttempts,key,30,15*60*1000))return json(res,429,{ok:false,error:"Demasiados intentos. Esperá unos minutos antes de volver a intentar."});
      try {
        const token=await passengerPortal.consume(body.token,raw);
        res.setHeader("Set-Cookie",portalCookie(token,req));return json(res,200,{ok:true});
      } catch(error) {
        // Una reunión de familias puede compartir Wi-Fi: se cuentan fallos,
        // nunca accesos válidos de distintos responsables detrás de una IP.
        if(error.statusCode===401)registerGenericAttempt(portalAttempts,key,15*60*1000);
        throw error;
      }
    }
    if(url.pathname==="/api/portal/logout" && req.method==="POST") {
      await passengerPortal.logout(raw);res.setHeader("Set-Cookie",portalCookie("",req));return json(res,200,{ok:true});
    }
    const identity=await passengerPortal.session(raw);
    if(!identity)return json(res,401,{ok:false,error:"Necesitás un acceso individual vigente. Pedilo a El Ángel Azul."});
    if(url.pathname==="/api/portal/me" && req.method==="GET")return json(res,200,{ok:true,...await passengerPortal.me(identity)});
    const receipt = /^\/api\/portal\/pasajeros\/([^/]+)\/pagos\/([^/]+)\/comprobante\.pdf$/.exec(url.pathname);
    if (receipt && req.method === "GET") return sendPaymentReceipt(req, res, await passengerPortal.receipt(identity,receipt[1],receipt[2]));
    const resource=/^\/api\/portal\/pasajeros\/([^/]+)\/(cuenta|pagos|contrato|solicitudes|ficha\.pdf|chequera\.pdf)$/.exec(url.pathname);
    if(resource && req.method==="GET") {
      if(resource[2]==="cuenta")return json(res,200,{ok:true,...await passengerPortal.account(identity,resource[1],{includePayments:url.searchParams.get("incluir")==="pagos"})});
      if(resource[2]==="contrato")return json(res,200,{ok:true,...await passengerPortal.contract(identity,resource[1])});
      if(resource[2]==="solicitudes")return json(res,200,{ok:true,solicitudes:await passengerPortal.requests(identity,resource[1])});
      if(resource[2]==="chequera.pdf")return sendBooklet(req,res,await passengerPortal.booklet(identity,resource[1]));
      if(resource[2]==="pagos")return json(res,200,{ok:true,pagos:await passengerPortal.payments(identity,resource[1])});
      const id=await passengerPortal.fichaId(identity,resource[1]);const [row]=await db.listFichasAdmin(id,{includeFirmaMetadata:true});
      if(!row)return json(res,404,{ok:false,error:"Ficha no encontrada."});
      const pdf=await fichaPdf.generarPdfFicha(await conFirmaEmbebida(row,signatureReader));
      res.writeHead(200,{"Content-Type":"application/pdf","Content-Disposition":`attachment; filename="${fichaPdf.nombreArchivoPdf(row)}"`,"Cache-Control":"no-store",...securityHeaders(req)});return res.end(Buffer.from(pdf));
    }
    return json(res,405,{ok:false,error:"Método no permitido"});
  } catch(error) {
    if(error.code==="42P01")return json(res,503,{ok:false,error:"El portal privado todavía no está habilitado en esta base."});
    throw error;
  }
}


function sendBooklet(req,res,pdf) {
  res.writeHead(200,{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="chequera.pdf"',
    "Cache-Control":"no-store",...securityHeaders(req)});
  return res.end(Buffer.from(pdf));
}

async function handleStudentAccounts(req, res, url) {
  const session = currentAdminSession(req);
  if (!session) return json(res,401,{ok:false,error:"Iniciá sesión para ver las cuentas."});
  if (!POSTGRES_MIGRATION_ENABLED) return json(res,503,{ok:false,error:"Las cuentas requieren la base de datos habilitada."});
  if (req.method === "POST" && requireSameOrigin(req,res)) return;
  try {
    const body = req.method === "POST" ? await readJsonBody(req,100000) : null;
    if (req.method === "POST" && (!body || typeof body !== "object" || Array.isArray(body))) return json(res,400,{ok:false,error:"Enviá un objeto con los datos de la cuenta."});
    if (url.pathname === "/api/admin/finanzas/cuentas" && req.method === "GET") {
      if (!["admin","agencia"].includes(session.role)) return json(res,403,{ok:false,error:"Tu cuenta no tiene acceso a las cuentas de pasajeros."});
      return json(res,200,{ok:true,cuentas:await studentAccounts.list()});
    }
    if (url.pathname === "/api/admin/finanzas/cartera" && req.method === "GET") {
      if (session.role !== "admin") return json(res,403,{ok:false,error:"Solo Caja (con administración) y Total pueden consultar el reporte de cartera."});
      const corte=new Date().toISOString();
      const exporting=url.searchParams.get('exportar');
      if (exporting!==null && !['cartera','movimientos','vencimientos','anulaciones'].includes(exporting)) {
        return json(res,400,{ok:false,error:'Elegí un reporte de cartera válido.'});
      }
      const report=await studentAccounts.portfolio(url.searchParams);
      if (exporting) {
        const filters=new URLSearchParams(url.searchParams);
        filters.set('desde',report.desde);
        filters.set('hasta',report.hasta);
        const exports={
          cartera:['cartera_estudiantil',report.filas.length],
          movimientos:['movimientos_cartera',report.movimientos.length+(report.anulaciones?.length||0)],
          vencimientos:['vencimientos_cartera',report.proyeccionMensual.length],
          anulaciones:['detalle_anulaciones_cartera',report.detalleAnulaciones?.length||0]
        };
        const [name,rows]=exports[exporting];
        await auditReportExport(name,filters,session,rows,['q','desde','hasta','colegio','temporada'],corte);
      }
      return json(res,200,{ok:true,...report});
    }
    const observe = /^\/api\/admin\/finanzas\/mora\/pasajeros\/([a-f0-9-]{36})\/observar$/i.exec(url.pathname);
    if (observe && req.method === "POST") {
      if (!canAdminister(session)) return json(res,403,{ok:false,error:"Tu cuenta no puede registrar observaciones de mora."});
      const result=await studentAccounts.recordDelinquency(observe[1]);
      return json(res,result.registrado?201:200,{ok:true,...result});
    }
    const release = /^\/api\/admin\/finanzas\/mora\/pasajeros\/([^/]+)\/rehabilitar$/.exec(url.pathname);
    if (release && req.method === "POST") {
      if (session.role!=="caja") return json(res,403,{ok:false,error:"Solo el perfil Caja puede rehabilitar viajes."});
      return json(res,201,{ok:true,rehabilitacion:await studentAccounts.rehabilitate(safeDecode(release[1]),body,session.user)});
    }
    const history = /^\/api\/admin\/finanzas\/planes\/([^/]+)\/historial$/.exec(url.pathname);
    if (history && req.method === "GET") {
      if (session.role !== "admin") return json(res,403,{ok:false,error:"Solo Caja (con administración) y Total pueden consultar el historial de precios."});
      return json(res,200,{ok:true,historial:await studentAccounts.priceHistory(safeDecode(history[1]))});
    }
    const plan = /^\/api\/admin\/finanzas\/planes\/([^/]+)$/.exec(url.pathname);
    const groupSimulation = /^\/api\/admin\/finanzas\/contratos\/([^/]+)\/simular-segundo-vencimiento$/.exec(url.pathname);
    if (groupSimulation && req.method === "GET") {
      if (session.role !== "admin") return json(res,403,{ok:false,error:"Solo Caja (con administración) y Total pueden consultar la simulación."});
      return json(res,200,{ok:true,...await studentAccounts.simulateGroupSecondDue(safeDecode(groupSimulation[1]),url.searchParams.get("fecha"))});
    }
    const simulation = /^\/api\/admin\/finanzas\/pasajeros\/([^/]+)\/simular-segundo-vencimiento$/.exec(url.pathname);
    if (simulation && req.method === "GET") {
      if (session.role !== "admin") return json(res,403,{ok:false,error:"Solo Caja (con administración) y Total pueden consultar la simulación."});
      return json(res,200,{ok:true,cuotas:await studentAccounts.simulateSecondDue(safeDecode(simulation[1]),url.searchParams.get("fecha"))});
    }
    const passenger = /^\/api\/admin\/finanzas\/pasajeros\/([^/]+)(\/confirmar)?$/.exec(url.pathname);
    if (url.pathname === "/api/admin/finanzas/planes" && req.method === "GET") return json(res,200,{ok:true,planes:await studentAccounts.plans(),recargo_centavos:(await installmentSurcharge.read()).importe_centavos});
    if ((plan || passenger?.[2]) && req.method === "POST" && session.role !== "admin") {
      return json(res,403,{ok:false,error:plan?"Solo Caja (con administración) y Total pueden configurar planes.":"Solo Caja (con administración) y Total pueden confirmar cuentas."});
    }
    if (plan && req.method === "POST") return json(res,200,{ok:true,plan:await studentAccounts.configure(safeDecode(plan[1]),body,session.user)});
    if (passenger && !passenger[2] && req.method === "GET") return json(res,200,{ok:true,...await studentAccounts.summary(safeDecode(passenger[1]))});
    if (passenger && passenger[2] && req.method === "POST") {
      const result = await studentAccounts.confirm(safeDecode(passenger[1]),body,session.user);
      return json(res,result.creada?201:200,{ok:true,...result});
    }
    if (url.pathname === "/api/admin/finanzas/imputaciones" && req.method === "POST") {
      if (!["admin","caja"].includes(session.role)) return json(res,403,{ok:false,error:"Solo Caja y Total pueden imputar pagos."});
      const result = await studentAccounts.allocate(body,session.user,{turnoCaja:session.role==='caja'});
      return json(res,result.creada?201:200,{ok:true,...result});
    }
    return json(res,405,{ok:false,error:"Método no permitido"});
  } catch(error) {
    if(error.code === "42P01" || error.code === "42883") return json(res,503,{ok:false,error:"Las cuentas y cuotas todavía no están habilitadas en esta base."});
    throw error;
  }
}

const groupContract = require('./lib/group-contract');
const withdrawals = require('./lib/student-withdrawals');
const refinancing = require('./lib/student-refinancing');

const commercial = require('./lib/student-commercial');

async function handleCommercial(req,res,url) {
  const session=currentAdminSession(req);
  if (!session) return json(res,401,{ok:false,error:'Iniciá sesión para acceder a Comercial.'});
  if (!['admin','vendedor'].includes(session.role)) return json(res,403,{ok:false,error:'Tu cuenta no tiene acceso a Comercial.'});
  if (!POSTGRES_MIGRATION_ENABLED) return json(res,503,{ok:false,error:'Comercial requiere la base de datos habilitada.'});
  if (req.method==='POST' && requireSameOrigin(req,res)) return;
  const base='/api/admin/comercial';
  const id=/^\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(url.pathname.slice(base.length))?.[1];
  const accounts=await adminUsers.list(configuredAdminUsers());
  // Solo se asigna a quien puede entrar a Comercial; el filtro del informe conserva a los responsables anteriores.
  const sellers=accounts.filter(account=>account.activo && account.configurada && ['admin','vendedor','total','tesoreria','administracion'].includes(account.perfil)).map(account=>account.usuario);
  const names=Object.fromEntries(accounts.map(account=>[account.usuario,account.nombre]));
  const respond=(status,data)=>json(res,status,{...data,nombresUsuarios:names});
  try {
    const meetingPath=/^\/([a-f0-9-]{36})\/reuniones(?:\/([a-f0-9-]{36}))?$/i.exec(url.pathname.slice(base.length));
    if (meetingPath?.slice(1).some(value=>value && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)))
      return respond(400,{ok:false,error:'Identificador de reunión inválido.'});
    const proposalPath=/^\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/propuestas(?:\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/autorizar)?$/i.exec(url.pathname.slice(base.length));
    if (req.method==='POST' && proposalPath) {
      const input=(await readJsonBody(req,45000))||{};
      const result=proposalPath[2] ? await commercial.authorizeProposal(proposalPath[1],proposalPath[2],input,session)
        : await commercial.saveProposal(proposalPath[1],input,session);
      return respond(result.creada?201:200,{ok:true,...result});
    }
    if (req.method==='GET' && url.pathname===base+'/reuniones')
      return respond(200,{ok:true,reuniones:await commercial.meetings(session)});
    if (req.method==='POST' && meetingPath) {
      const result=await commercial.recordMeeting(meetingPath[1],meetingPath[2],(await readJsonBody(req,10000))||{},session);
      return respond(result.creada?201:200,{ok:true,...result});
    }
    if (req.method==='GET' && url.pathname===base+'/reportes') {
      const corte=new Date().toISOString();
      const report=await commercial.report(url.searchParams,session);
      if (url.searchParams.get('exportar')==='1') {
        report.filtros=await auditReportExport('comercial',url.searchParams,session,report.contratos.length,
          ['vendedor','colegio','temporada','destino','q'],corte);
      }
      return respond(200,{ok:true,...report,corte,filtroVendedores:session.role==='admin'?accounts.map(account=>account.usuario):[]});
    }
    if (req.method==='GET' && url.pathname===base+'/colegios')
      return respond(200,{ok:true,colegios:await commercial.schools(url.searchParams)});
    if (req.method==='GET' && url.pathname===base)
      return respond(200,{ok:true,...await commercial.list(url.searchParams,session),vendedores:session.role==='admin'?sellers:[]});
    if (req.method==='GET' && id) return respond(200,{ok:true,oportunidad:await commercial.read(id,session),reuniones:await commercial.meetings(session,id),propuestas:await commercial.proposals(id,session),vendedores:session.role==='admin'?sellers:[]});
    if (req.method==='POST' && (id || url.pathname===base)) {
      const body=(await readJsonBody(req,10000))||{};
      const result=id ? await commercial.record(id,body,session,sellers) : await commercial.create(body,session,sellers);
      return respond(result.creada?201:200,{ok:true,...result});
    }
    return respond(404,{ok:false,error:'No encontramos esa sección comercial.'});
  } catch (error) {
    if (error.statusCode) return respond(error.statusCode,{ok:false,error:error.message});
    throw error;
  }
}

const contractExtras=require('./lib/contract-extras');
const extrasAccount=require('./lib/contract-extras-account');
const studentBenefits=require('./lib/student-benefits');

// El vendedor que viene de una oportunidad comercial es un usuario: se muestra su nombre.
async function registryWithNames(result) {
 const names=Object.fromEntries((await adminUsers.list(configuredAdminUsers())).map(account=>[account.usuario,account.nombre]));
 for(const row of result.rows)if(!row.vendedorCargado&&names[row.vendedor])row.vendedor=names[row.vendedor];
 return result;
}

async function handleAttention(req,res,url) {
 const session=currentAdminSession(req);
 if(!session)return json(res,401,{ok:false,error:"Iniciá sesión para acceder a Atención."});
 if(!['admin','atencion','atencion_turismo'].includes(session.role))return json(res,403,{ok:false,error:"Tu cuenta no tiene acceso a Atención."});
 if(!POSTGRES_MIGRATION_ENABLED)return json(res,503,{ok:false,error:"Atención requiere la base de datos habilitada."});
 if(req.method==='POST'&&requireSameOrigin(req,res))return;
 const path=url.pathname.slice('/api/admin/atencion'.length);
 try {
 // Registro maestro de contratos: lo cargan Atención, Oficina y Administrador; los precios, solo Administrador.
 // Supervisión y Administración llegan como admin para leer: puedeEditar sale del permiso de su perfil.
 if(path==='/registro') {
  if(req.method==='GET') {
   const puedeEditar=!adminAccess.access(session.perfil||session.role,'POST',url.pathname).denied;
   return json(res,200,{ok:true,...await registryWithNames(await contractRegistry.list(url.searchParams)),
     puedeEditar,puedeEditarPrecios:puedeEditar&&session.role==='admin'});
  }
  if(req.method==='POST'){const result=await contractRegistry.save(await readJsonBody(req,10000),session.user);return json(res,result.creada?201:200,{ok:true,...result});}
 }
 if(path==='/registro/exportacion'&&req.method==='GET') {
  const corte=new Date().toISOString();
  const report=await registryWithNames(await contractRegistry.list(url.searchParams,{all:true}));
  await auditReportExport('registro_contratos',url.searchParams,session,report.rows.length,['anio','q'],corte);
  return json(res,200,{ok:true,...report,corte});
 }
 const registryPrices=/^\/registro\/([0-9a-f-]{36})\/precios$/i.exec(path);
 if(registryPrices) {
  if(req.method==='GET')return json(res,200,{ok:true,...await contractRegistry.prices(registryPrices[1])});
  if(req.method==='POST') {
   if(session.role!=='admin')return json(res,403,{ok:false,error:'Solo el Administrador puede cambiar precios.'});
   const result=await contractRegistry.savePrices(registryPrices[1],await readJsonBody(req,5000),session.user);
   return json(res,result.creada?201:200,{ok:true,...result});
  }
 }
 const reminder=/^\/recordatorios\/([a-f0-9-]{36})\/completar$/i.exec(path);
 if(reminder&&req.method==='POST')return json(res,200,{ok:true,...await attention.completeReminder(reminder[1],session.user)});
 if(path==='/recordatorios'&&req.method==='GET')return json(res,200,{ok:true,...await attention.reminders(url.searchParams)});
 const benefitPath=/^\/contratos\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/liberados(\/confirmar|\/asignar|\/observar)?$/i.exec(path);
 if(benefitPath) {
  if(req.method==='GET'&&!benefitPath[2])return json(res,200,{ok:true,...await studentBenefits.read(benefitPath[1])});
  if(req.method==='POST') {
   if(!canAdminister(session))return json(res,403,{ok:false,error:'Tu cuenta no puede registrar cambios en liberados.'});
   const input=await readJsonBody(req,10000);
   if(benefitPath[2]) {
    const save={'/asignar':studentBenefits.assign,'/confirmar':studentBenefits.confirm,'/observar':studentBenefits.observe}[benefitPath[2].toLowerCase()];
    const saved=await save(benefitPath[1],input,session.user);
    return json(res,saved.creada?201:200,{ok:true,...saved});
   }
   return json(res,201,{ok:true,regla:await studentBenefits.configure(benefitPath[1],input,session.user)});
  }
 }
 // Opcionales: registro y listado, sin cobros. Atención lee. Total, Caja y Administración cargan el catálogo con sus
 // precios, contratan y anulan; Administración no ve las sumas de plata (lib/admin-access.js).
 const extrasPath=/^\/contratos\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/opcionales(\/desactivar|\/contratar|\/anular)?$/i.exec(path);
 if(extrasPath) {
  const [,contractId,action='']=extrasPath;
  if(req.method==='GET'&&!action) {
   const corte=new Date().toISOString();
   const report=await contractExtras.read(contractId,{take:canAdminister(session),catalog:canAdminister(session),
    totals:session.perfil!=='administracion'});
   if(url.searchParams.get('exportar')==='1')
    await auditReportExport('opcionales_contrato',url.searchParams,session,report.filas.length,[],corte,contractId);
   return json(res,200,{ok:true,...report,corte});
  }
  if(req.method==='POST') {
   if(!canAdminister(session))return json(res,403,{ok:false,error:'Tu cuenta no puede cargar, contratar ni anular opcionales.'});
   const save={'':contractExtras.add,'/desactivar':contractExtras.deactivate,
    '/contratar':contractExtras.take,'/anular':contractExtras.annul}[action.toLowerCase()];
   const result=await save(contractId,await readJsonBody(req,5000),session.user);
   return json(res,result.creada?201:200,{ok:true,...result});
  }
 }
 // Cuenta de opcionales del pasajero. Cobran Total, Caja con administración y el Administrador, que llegan con el rol
 // admin; Administración arma la financiación y Atención solo mira.
 const extrasAccountPath=/^\/pasajeros\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/opcionales(\/financiar|\/cobrar)?$/i.exec(path);
 if(extrasAccountPath) {
  const [,passengerId,action='']=extrasAccountPath;
  const allowed={puedeCobrar:session.role==='admin'&&session.perfil!=='administracion',puedeFinanciar:canAdminister(session)};
  if(req.method==='GET'&&!action)return json(res,200,{ok:true,...await extrasAccount.read(passengerId),...allowed});
  if(req.method==='POST'&&action) {
   const collecting=action.toLowerCase()==='/cobrar';
   if(!allowed[collecting?'puedeCobrar':'puedeFinanciar'])return json(res,403,{ok:false,
    error:collecting?'Los opcionales los cobra Caja.':'Tu cuenta no puede armar la financiación de un opcional.'});
   const result=await (collecting?extrasAccount.collect:extrasAccount.finance)(passengerId,await readJsonBody(req,10000),session.user);
   return json(res,result.creado?201:200,{ok:true,...result});
  }
 }
 const addendum=/^\/contratos\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/adendas$/i.exec(path);
 if(addendum && req.method==='POST') {
  if(!canAdminister(session))return json(res,403,{ok:false,error:'Tu cuenta no puede registrar adendas.'});
  const result=await groupContract.recordAddendum(addendum[1].toLowerCase(),await readJsonBody(req,45000),session.user);
  return json(res,result.creada?201:200,{ok:true,...result});
 }
 const signedContract=/^\/contratos\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/firma$/i.exec(path);
 if(signedContract && req.method==='POST') {
  if(!canAdminister(session))return json(res,403,{ok:false,error:'Tu cuenta no puede registrar un contrato firmado.'});
  const result=await groupContract.recordSigned(signedContract[1],await readJsonBody(req,60000),session.user);
  return json(res,result.creada?201:200,{ok:true,...result});
 }
 const contractSummary=/^\/contratos\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/ficha-operativa\.pdf$/.exec(path);
 if(contractSummary && req.method==='GET') {
  if(!canAdminister(session))return json(res,403,{ok:false,error:'Tu cuenta no puede descargar la ficha operativa.'});
  const pdf=await groupContract.downloadSummary(contractSummary[1]);
  res.writeHead(200,{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="ficha-operativa-contrato.pdf"',
    "Cache-Control":"no-store, private",...securityHeaders(req)});
  return res.end(pdf);
 }
 const contractDetail=/^\/contratos\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(path);
 if(contractDetail && req.method==='GET') {
  return json(res,200,{ok:true,...await groupContract.read(contractDetail[1]),nombresUsuarios:Object.fromEntries((await adminUsers.list(configuredAdminUsers())).map(account=>[account.usuario,account.nombre])),editable:canAdminister(session),imprimible:canAdminister(session)});
 }
 if(contractDetail && req.method==='POST') {
  if(!canAdminister(session))return json(res,403,{ok:false,error:'Tu cuenta no puede editar el contrato grupal.'});
  return json(res,200,{ok:true,...await groupContract.save(contractDetail[1],await readJsonBody(req,10000),session.user)});
 }
 if(req.method==='GET') {
  const receipt=/^\/pasajeros\/([0-9a-f-]+)\/pagos\/([0-9a-f-]+)\/comprobante\.pdf$/.exec(path);
  if(receipt)return await sendPaymentReceipt(req,res,await paymentsLedger.receipt(receipt[2],false,receipt[1]));
  const booklet=/^\/pasajeros\/([0-9a-f-]+)\/chequera\.pdf$/.exec(path);
  if(booklet)return sendBooklet(req,res,await attention.booklet(booklet[1]));
  const accountExport=/^\/pasajeros\/([0-9a-f-]+)\/cuenta-exportacion$/i.exec(path);
  if(accountExport) {
   const corte=new Date().toISOString();
   const report=await attention.accountExport(accountExport[1]);
   const {cuenta,pagos,liquidacion}=report;
   const supplemental=pagos.reduce((count,payment)=>count+Number(payment.medio==='transferencia')+
    Number(Boolean(payment.moneda_recibida)),0);
   const rows=1+cuenta.cuotas.length+pagos.length+supplemental+
    Number(Boolean(liquidacion))+Number(Boolean(liquidacion?.devolucion_fecha));
   await auditReportExport('cuenta_individual',url.searchParams,session,rows,[],corte,accountExport[1]);
   return json(res,200,{ok:true,...report});
  }
  if(path==='/inicio')return json(res,200,{ok:true,...await attention.overview()});
  if(path==='/mora')return json(res,200,{ok:true,...await attention.delinquencyQueue(url.searchParams)});
  if(path==='/mora/bajas-previstas') {
   const can=action=>!adminAccess.access(session.perfil||session.role,'POST','/api/admin/atencion/mora/'+action).denied;
   return json(res,200,{ok:true,...await attention.plannedWithdrawals(url.searchParams),
    permisos:{configurar:can('bajas-automaticas'),pausar:can('pausas')}});
  }
  if(path==='/refinanciaciones')return json(res,200,{ok:true,...await refinancing.queue(url.searchParams)});
  if(path==='/bajas')return json(res,200,{ok:true,...await withdrawals.queue(url.searchParams)});
  const statement=/^\/contratos\/([0-9a-f-]+)\/cuenta$/.exec(path);
  if(statement) {
   const corte=new Date().toISOString();
   const exporting=url.searchParams.get('exportar')==='1';
   if(session.perfil==='administracion'&&(exporting||url.searchParams.get('detalle')==='1'))
    return json(res,403,{ok:false,error:'Tu perfil no maneja los cobros ni los totales: derivá el caso a Caja.'});
   const report=withoutTotals(session,await attention.contractStatement(statement[1],
    {includeAccounts:exporting||url.searchParams.get('detalle')==='1'}));
   if(exporting) {
    await auditReportExport('cuenta_grupal',url.searchParams,session,
     1+report.cuentas_detalle.length+report.bajas_detalle.length,[],corte,statement[1]);
   }
   return json(res,200,{ok:true,...report});
  }
  if(path==='/contratos/listado')return json(res,200,{ok:true,...await attention.contractDirectory(url.searchParams).then(list=>({...list,rows:list.rows.map(row=>withoutTotals(session,row))})),vendedores:(await adminUsers.list(configuredAdminUsers())).map(account=>({usuario:account.usuario,nombre:account.nombre,activo:account.activo}))});
  if(path==='/contratos')return json(res,200,{ok:true,rows:await attention.contracts()});
  if(path==='/pasajeros')return json(res,200,{ok:true,...await attention.passengers(url.searchParams)});
  if(path==='/fichas')return json(res,200,{ok:true,...await attention.fichas(url.searchParams)});
 }
 const financingPdf=/^\/pasajeros\/([0-9a-f-]+)\/refinanciaciones\/([0-9a-f-]+)\.pdf$/i.exec(path);
 if(financingPdf&&req.method==='GET'){
  const row=await refinancing.appliedRecord(financingPdf[1],financingPdf[2]);
  const pdf=await require('./lib/refinancing-pdf').generate(row);
  res.writeHead(200,{"Content-Type":"application/pdf","Content-Disposition":`attachment; filename="refinanciacion-v${row.revision_cuenta}.pdf"`,
    "Cache-Control":"no-store",...securityHeaders(req)});
  return res.end(pdf);
 }
 const returnPath=/^\/pasajeros\/([a-f0-9-]{36})\/reincorporaciones(\/simulacion)?$/i.exec(path);
 if(returnPath) {
  const [,passengerId,simulation]=returnPath;
  if(req.method==='GET'&&!simulation)return json(res,200,{ok:true,...await reincorporation.read(passengerId,session)});
  if(!reincorporation.canRecord(session))return json(res,403,{ok:false,error:'Tu cuenta no puede reincorporar.'});
  if(req.method==='GET')return json(res,200,{ok:true,...await reincorporation.simulate(passengerId,url.searchParams)});
  if(req.method==='POST'&&!simulation) {
   const result=await reincorporation.record(passengerId,await readJsonBody(req,10000),session.user);
   return json(res,result.creada?201:200,{ok:true,...result});
  }
 }
 const refinancingPath=/^\/pasajeros\/([a-f0-9-]+)\/refinanciaciones(?:\/([a-f0-9-]+)\/(decision|aplicar|reemplazar))?$/i.exec(path);
 if(refinancingPath) {
  const [,passengerId,requestId,action]=refinancingPath;
  if(req.method==='GET'&&!requestId)return json(res,200,{ok:true,...await refinancing.read(passengerId,{includeOffer:canAdminister(session)})});
  if(req.method==='POST') {
   if(requestId&&!canAdminister(session))return json(res,403,{ok:false,error:'Tu cuenta no puede registrar la decisión.'});
   const input=await readJsonBody(req,10000);
   if(action==='reemplazar') {
    const result=await refinancing.replaceAuthorization(passengerId,requestId,input,session.user);
    return json(res,result.creada?201:200,{ok:true,...result});
   }
   if(action==='aplicar') {
    const result=await refinancing.apply(passengerId,requestId,input,session.user);
    return json(res,result.creada?201:200,{ok:true,...result});
   }
   if(requestId)return json(res,200,{ok:true,solicitud:await refinancing.decide(passengerId,requestId,input,session.user)});
   const result=await refinancing.create(passengerId,input,session.user);
   return json(res,result.creada?201:200,{ok:true,...result});
  }
 }
 const liquidationPdf=/^\/pasajeros\/([0-9a-f-]+)\/bajas\/([0-9a-f-]+)\/liquidaciones\/([0-9a-f-]+)\.pdf$/i.exec(path);
 if(liquidationPdf&&req.method==='GET'){
  const row=await withdrawals.approvedLiquidation(...liquidationPdf.slice(1));
  const pdf=await require('./lib/withdrawal-liquidation-pdf').generate(row);
  res.writeHead(200,{"Content-Type":"application/pdf","Content-Disposition":`attachment; filename="liquidacion-baja-r${row.revision}.pdf"`,
    "Cache-Control":"no-store",...securityHeaders(req)});
  return res.end(pdf);
 }
 const writtenFile=/^\/pasajeros\/([0-9a-f-]{36})\/bajas\/escritos(?:\/([0-9a-f-]{36}))?$/i.exec(path);
 if(writtenFile&&req.method==='GET') {
  const [,passengerId,requestId]=writtenFile;
  if(!requestId) {
   const list=await documents.list('pasajeros',passengerId,{antes:url.searchParams.get('antes'),privateWrittenOnly:true});
   return json(res,200,{ok:true,documentos:list.documentos,siguiente:list.siguiente});
  }
  const documentId=await withdrawals.writtenDocument(passengerId,requestId);
  return sendPrivateDocument(res,await documents.download(documentId,{actor:session.user}));
 }
 const automatic={'/mora/bajas-automaticas':automaticWithdrawals.configure,'/mora/feriados':automaticWithdrawals.saveHolidays,'/mora/pausas':automaticWithdrawals.pause}[path];
 if(automatic&&req.method==='POST')return json(res,200,{ok:true,...await automatic(await readJsonBody(req,20000),session.user)});
 const withdrawalsPath=/^\/pasajeros\/([0-9a-f-]+)\/bajas(?:\/([0-9a-f-]+)\/(decision|liquidacion|aprobar-liquidacion|ejecutar|cancelar))?$/.exec(path);
 if(withdrawalsPath) {
  const [,passengerId,withdrawalId,action]=withdrawalsPath;
  if(req.method==='GET'&&!withdrawalId)return json(res,200,{ok:true,solicitudes:await withdrawals.list(passengerId)});
  if(req.method==='POST') {
   if(withdrawalId && !canAdminister(session))return json(res,403,{ok:false,error:'Tu cuenta no puede registrar la decisión ni preparar la liquidación.'});
   const body=await readJsonBody(req,10000);
   if(action==='aprobar-liquidacion')return json(res,200,{ok:true,aprobacion:await withdrawals.approve(passengerId,withdrawalId,body,session.user)});
   if(action==='ejecutar')return json(res,200,{ok:true,ejecucion:await withdrawals.execute(passengerId,withdrawalId,body,session.user)});
   if(action==='cancelar')return json(res,200,{ok:true,solicitud:await withdrawals.cancel(passengerId,withdrawalId,body,session.user)});
   if(action==='liquidacion') {
    const result=await withdrawals.prepare(passengerId,withdrawalId,body,session.user);
    return json(res,result.creada?201:200,{ok:true,...result});
   }
   if(withdrawalId)return json(res,200,{ok:true,solicitud:await withdrawals.decide(passengerId,withdrawalId,body,session.user)});
   const result=await withdrawals.open(passengerId,body,session.user);
   return json(res,result.creada?201:200,{ok:true,...result});
  }
  return json(res,405,{ok:false,error:'Método no permitido'});
 }
 const match=/^\/(fichas|pasajeros)\/([0-9a-f-]+)(?:\/(notas|revision))?$/.exec(path);
 if(!match)return json(res,404,{ok:false,error:"No encontramos esa opción de Atención."});
 const [,kind,id,action]=match;
 if(req.method==='GET'&&!action)return json(res,200,{ok:true,...await (kind==='fichas'?attention.ficha(id):attention.passenger(id,url.searchParams))});
 if(req.method==='GET'&&action==='notas')return json(res,200,{ok:true,...await attention.notes(kind,id,url.searchParams)});
 if(req.method==='POST') {
  const body=await readJsonBody(req,20000);
  if(!body||typeof body!=='object'||Array.isArray(body))return json(res,400,{ok:false,error:"Revisá los datos enviados."});
  if(action==='notas'){const result=await attention.addNote(kind,id,body,session.user);return json(res,result.creada?201:200,{ok:true,...result});}
  if(action==='revision'&&kind==='fichas') {
   if(body.estado==='rechazada'&&!canAdminister(session)) {
    return json(res,403,{ok:false,error:'Solo Administración puede habilitar otro envío de la ficha.'});
   }
   return json(res,200,{ok:true,...await attention.review(id,body,session.user,{canCorrectIdentity:session.role==='admin'})});
  }
 }
 return json(res,405,{ok:false,error:"Método no permitido"});
 }catch(error){
  if(['42P01','42703','42883'].includes(error.code))return json(res,503,{ok:false,error:"Atención todavía no está habilitada en esta base. Consultá con el administrador."});
  if(error.code==='23505')return json(res,409,{ok:false,error:"Este registro ya existe. Volvé a consultarlo antes de guardar."});
  throw error;
 }
}

const businessDirectory = require('./lib/business-directory');
const reincorporation = require("./lib/student-reincorporation");
const contractRegistry = require('./lib/contract-registry');
const bankAccounts = require('./lib/bank-accounts');

async function handleLocalHistoricalImport(req,res,url,session,localBundleStorage) {
  if(!session) return json(res,401,{ok:false,error:'Iniciá sesión para consultar Importaciones.'});
  if(session.role!=='admin') return json(res,403,{ok:false,error:'Solo Administración puede ensayar importaciones.'});
  if(req.method==='POST'&&requireSameOrigin(req,res)) return;
  const localImport=require('./lib/local-historical-import');
  let pool;
  try {pool=db.getPool();} catch {}
  if(req.method==='GET'&&url.pathname==='/api/admin/importaciones/local') return json(res,200,localImport.capabilities(pool,localBundleStorage));
  if(req.method==='GET'&&url.pathname==='/api/admin/importaciones/local/copia') {
    try {
      const bytes=await localImport.exportCopy(pool,localBundleStorage);
      res.writeHead(200,{'Content-Type':'application/gzip','Content-Length':bytes.length,
        'Content-Disposition':'attachment; filename="copia-local.eaa-local.gz"','Cache-Control':'no-store, private',
        'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});
      return res.end(bytes);
    } catch(error) {return json(res,error.statusCode||400,localImport.diagnostic(error));}
  }
  const operations={
    '/api/admin/importaciones/local/ensayar':localImport.rehearse,
    '/api/admin/importaciones/local/revisiones':localImport.rehearseRevisions,
    '/api/admin/importaciones/local/contratos':localImport.rehearseContract,
    '/api/admin/importaciones/local/numeraciones':localImport.rehearseIdentifiers,
    '/api/admin/importaciones/local/tutores':localImport.rehearseTutors,
    '/api/admin/importaciones/local/estado-grupal':localImport.contrastGroupCopy,
    '/api/admin/importaciones/local/caja-historica':localImport.rehearseCashPackage
  };
  if(req.method!=='POST'||!Object.hasOwn(operations,url.pathname)) return json(res,405,{ok:false,error:'Método no permitido.'});
  if(!localImport.capabilities(pool).disponible) return json(res,409,{ok:false,error:'El ensayo requiere una base PGlite local y una copia de prueba.'});
  try {
    const input=await readJsonBody(req,localImport.requestLimit);
    const result=await operations[url.pathname](pool,input,localBundleStorage);
    return json(res,url.pathname==='/api/admin/importaciones/local/estado-grupal'?200:result.ok?200:400,result);
  } catch(error) {
    return json(res,error.statusCode||400,localImport.diagnostic(error));
  }
}

async function handleBankAccounts(req,res,url,session) {
  if(!session) return json(res,401,{ok:false,error:'Iniciá sesión para consultar las cuentas bancarias.'});
  if(session.role!=='admin') return json(res,403,{ok:false,error:'Solo Total o el Administrador pueden gestionar las cuentas bancarias.'});
  if(!POSTGRES_MIGRATION_ENABLED) return json(res,503,{ok:false,error:'Las cuentas bancarias requieren la base de datos habilitada.'});
  if(req.method==='POST'&&requireSameOrigin(req,res)) return;
  try {
    if(req.method==='GET') return json(res,200,{ok:true,...await bankAccounts.list(url.searchParams)});
    if(req.method==='POST') {
      const result=await bankAccounts.save(await readJsonBody(req,10000),session.user);
      return json(res,result.creada?201:200,{ok:true,...result});
    }
    return json(res,405,{ok:false,error:'Método no permitido.'});
  } catch(error) {
    if(error.statusCode) return json(res,error.statusCode,{ok:false,error:error.message});
    if(error.code==='42P01') return json(res,503,{ok:false,error:'Falta aplicar la migración de cuentas bancarias.'});
    throw error;
  }
}

async function handlePaymentDateRule(req,res,session) {
  if(!session) return json(res,401,{ok:false,error:'Iniciá sesión para consultar la regla de fecha de cobro.'});
  if(session.role!=='admin') return json(res,403,{ok:false,error:'Solo Administración puede configurar la fecha de los cobros.'});
  if(!POSTGRES_MIGRATION_ENABLED) return json(res,503,{ok:false,error:'La regla de fecha de cobro requiere la base de datos habilitada.'});
  if(req.method==='POST'&&requireSameOrigin(req,res)) return;
  try {
    if(req.method==='GET') return json(res,200,{ok:true,regla:await paymentDateRule.read()});
    if(req.method==='POST') return json(res,200,{ok:true,regla:await paymentDateRule.configure(await readJsonBody(req,1000),session.user)});
    return json(res,405,{ok:false,error:'Método no permitido.'});
  } catch(error) {
    if(error.statusCode) return json(res,error.statusCode,{ok:false,error:error.message});
    if(error.code==='42P01') return json(res,503,{ok:false,error:'Falta aplicar la migración de la regla de fecha de cobro.'});
    throw error;
  }
}

async function handleSurcharge(req,res,session) {
  if(!session) return json(res,401,{ok:false,error:'Iniciá sesión para consultar el recargo.'});
  if(session.role!=='admin') return json(res,403,{ok:false,error:'Solo Administración puede configurar el recargo.'});
  if(!POSTGRES_MIGRATION_ENABLED) return json(res,503,{ok:false,error:'El recargo requiere la base de datos habilitada.'});
  if(req.method==='POST'&&requireSameOrigin(req,res)) return;
  try {
    if(req.method==='GET') return json(res,200,{ok:true,recargo:await installmentSurcharge.read()});
    if(req.method==='POST') return json(res,200,{ok:true,recargo:await installmentSurcharge.configure(await readJsonBody(req,1000),session.user)});
    return json(res,405,{ok:false,error:'Método no permitido.'});
  } catch(error) {
    if(error.statusCode) return json(res,error.statusCode,{ok:false,error:error.message});
    if(error.code==='42P01') return json(res,503,{ok:false,error:'Falta aplicar la migración del recargo.'});
    throw error;
  }
}

async function handleBusinessDirectory(req,res,url,kind,session) {
  if (!session) return json(res,401,{ok:false,error:'Iniciá sesión para acceder a este módulo.'});
  const canRead = kind==='sucursales' ? session.role==='admin'
    : ['productos','contactos'].includes(kind) ? ['admin','vendedor'].includes(session.role) : ['admin','agencia','atencion_turismo'].includes(session.role);
  const canWrite = canRead && session.role!=='vendedor' && !adminAccess.readOnly(session) && !['destinos','disponibilidad','salidas','pasajeros','inicio'].includes(kind);
  if (!canRead || (req.method==='POST' && !canWrite)) return json(res,403,{ok:false,error:'Tu cuenta no tiene permiso para esta operación.'});
  if (!POSTGRES_MIGRATION_ENABLED) return json(res,503,{ok:false,error:'Este módulo requiere la base de datos habilitada.'});
  if (req.method==='POST' && requireSameOrigin(req,res)) return;
  try {
    if (req.method==='GET') {
      const corte=new Date().toISOString();
      const report=await businessDirectory.list(kind,url.searchParams,session);
      const reservationReport=kind==='reservas' && url.searchParams.get('informe')==='1';
      if (reservationReport && url.searchParams.get('exportar')==='1') {
        report.filtros=await auditReportExport('turismo_reservas',url.searchParams,session,report.rows.length,
          ['estado','paquete'],corte);
      }
      return json(res,200,{ok:true,canWrite,...report,...(reservationReport?{corte}:{})});
    }
    if (req.method==='POST') {
      await businessDirectory.save(kind,await readJsonBody(req,kind==='reservas'?320000:10000),session.user);
      return json(res,200,{ok:true});
    }
    return json(res,405,{ok:false,error:'Método no permitido.'});
  } catch (error) {
    if (error.statusCode) return json(res,error.statusCode,{ok:false,error:error.message});
    if (error.code==='23505') return json(res,409,{ok:false,error:'Ya existe un registro con esos datos.'});
    if (error.code==='42P01') return json(res,503,{ok:false,error:'Falta aplicar la migración de este módulo.'});
    throw error;
  }
}

function createAppServer({localBundleStorage}={}) {
  const local=process.env.NODE_ENV==='test';
  if(!local) localBundleStorage=undefined;
  // Un reader por instancia: otra demo no reemplaza sus objetos privados y
  // una firma ausente en local nunca intenta consultar un servicio real.
  const signatureReader=local?storage.createLocalSignatureReader(
    require('./scripts/helpers/local-bundle').isMemoryStorage(localBundleStorage)?localBundleStorage.forBucket('fichas'):null
  ):storage;
  const server = http.createServer(async (req, res) => {
    res.req = req;
    let url;
    try {
      url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    } catch {
      // Un Host o una ruta que no forman una URL no deben llegar a un rechazo sin manejar.
      return json(res, 400, { ok: false, error: "Solicitud inválida" });
    }
    try {
      if (url.pathname.startsWith("/api/") && apiRateLimited(req)) {
        return json(res, 429, { ok: false, error: "Demasiadas solicitudes. Probá de nuevo más tarde." });
      }
      if (url.pathname === "/api/tareas/bajas-automaticas") return await handleDailyWithdrawals(req, res);
      const storedSession=currentAdminSession(req);
      if(storedSession && POSTGRES_MIGRATION_ENABLED && url.pathname.startsWith('/api/')) {
        const configured=configuredAdminUser(storedSession.user);
        const metadata=await adminUsers.read(storedSession.user,configured);
        if(!metadata || !metadata.activo || !metadata.configurada || metadata.version!==storedSession.metadataVersion || metadata.perfil!==storedSession.role) {
          adminSessions.delete(storedSession.token);
        }
      }
      let attentionSession=currentAdminSession(req);
      // Denegar por defecto: un perfil que el código no conoce no hereda el acceso amplio de Agencia.
      if(attentionSession && !adminUsers.PROFILES.includes(attentionSession.role) &&
        (url.pathname.startsWith('/api/admin/') || url.pathname==='/api/google-sheets') &&
        !['/api/admin/me','/api/admin/logout','/api/admin/login'].includes(url.pathname)) {
        return json(res,403,{ok:false,error:'Tu cuenta no tiene un perfil habilitado. Pedí a Administración que lo revise.'});
      }
      if(attentionSession?.role==='atencion_turismo' &&
        (url.pathname.startsWith('/api/admin/') || url.pathname==='/api/google-sheets')) {
        const allowed=url.pathname.startsWith('/api/admin/atencion/') ||
          /^\/api\/admin\/turismo\/(?:reservas|proveedores|consultas|disponibilidad|destinos|salidas|pasajeros|inicio)$/.test(url.pathname) ||
          url.pathname==='/api/google-sheets' || url.pathname==='/api/admin/catalogo/multimedia' ||
          /^\/api\/admin\/paquetes\/[^/]+\/duplicar$/.test(url.pathname) ||
          ['/api/admin/me','/api/admin/logout','/api/admin/login'].includes(url.pathname) ||
          (req.method==='GET' && /^\/api\/admin\/pasajeros\/[a-f0-9-]{36}\/informacion$/i.test(url.pathname)) ||
          (req.method==='GET' && /^\/api\/admin\/fichas\/[0-9a-f-]+\/pdf$/.test(url.pathname));
        if(!allowed) return json(res,403,{ok:false,error:'Tu cuenta tiene acceso a Atención y Turismo, sin Caja ni Configuración.'});
      }
      if(attentionSession?.role==='atencion' && (url.pathname.startsWith('/api/admin/') || url.pathname==='/api/google-sheets')) {
        const allowed=url.pathname.startsWith('/api/admin/atencion/') ||
          ['/api/admin/me','/api/admin/logout','/api/admin/login'].includes(url.pathname) ||
          (req.method==='GET' && ['/api/public/colegios','/api/public/inscripcion-context'].includes(url.pathname)) ||
          (req.method==='POST' && url.pathname==='/api/public/fichas') ||
          (req.method==='GET' && /^\/api\/admin\/pasajeros\/[a-f0-9-]{36}\/informacion$/i.test(url.pathname)) ||
          (req.method==='GET' && /^\/api\/admin\/fichas\/[0-9a-f-]+\/pdf$/.test(url.pathname));
        if(!allowed)return json(res,403,{ok:false,error:"Atención no puede realizar esta operación. Los cobros y cambios financieros se gestionan en Caja."});
      }
      if (attentionSession?.role==='caja' && (url.pathname.startsWith('/api/admin/') || url.pathname==='/api/google-sheets')) {
        const allowed=/^\/api\/admin\/caja(?:\/|$)/.test(url.pathname) ||
          /^\/api\/admin\/pagos\/[a-f0-9-]{36}\/(?:anular|comprobante\.pdf)$/i.test(url.pathname) ||
          ['/api/admin/me','/api/admin/logout','/api/admin/login','/api/admin/finanzas/imputaciones'].includes(url.pathname) ||
          (req.method==='POST' && /^\/api\/admin\/finanzas\/mora\/pasajeros\/[a-f0-9-]{36}\/rehabilitar$/i.test(url.pathname)) ||
          (req.method==='GET' && /^\/api\/admin\/documentos\/[a-f0-9-]{36}\/archivo$/i.test(url.pathname));
        if (!allowed) return json(res,403,{ok:false,error:'Tu cuenta tiene acceso únicamente a Caja.'});
      }
      if (attentionSession?.role==='operaciones' && (url.pathname.startsWith('/api/admin/') || url.pathname==='/api/google-sheets')) {
        const allowed=['/api/admin/me','/api/admin/logout','/api/admin/login'].includes(url.pathname) ||
          (req.method==='GET' && (url.pathname==='/api/admin/academico/salidas' ||
            /^\/api\/admin\/academico\/contingentes\/[a-f0-9-]{36}\/control$/i.test(url.pathname))) ||
          (['GET','POST'].includes(req.method) && /^\/api\/admin\/academico\/contingentes\/[a-f0-9-]{36}\/(?:logistica|lista)$/i.test(url.pathname)) ||
          (['GET','POST'].includes(req.method) && /^\/api\/admin\/documentos\/contingentes\/[a-f0-9-]{36}$/i.test(url.pathname)) ||
          (req.method==='GET' && /^\/api\/admin\/documentos\/contingentes\/[a-f0-9-]{36}\/[a-f0-9-]{36}\/archivo$/i.test(url.pathname));
        if (!allowed) return json(res,403,{ok:false,error:'Tu cuenta tiene acceso únicamente a Operaciones.'});
      }
      if (attentionSession?.role==='vendedor' && (url.pathname.startsWith('/api/admin/') || url.pathname==='/api/google-sheets')) {
        const allowed=url.pathname==='/api/admin/comercial' || url.pathname.startsWith('/api/admin/comercial/') ||
          ['/api/admin/me','/api/admin/logout','/api/admin/login'].includes(url.pathname);
        if (!allowed) return json(res,403,{ok:false,error:'Tu cuenta tiene acceso únicamente a Comercial.'});
      }
      const access=attentionSession && adminAccess.access(attentionSession.role,req.method,url.pathname);
      if(access?.denied) return json(res,403,{ok:false,error:access.denied});
      if(access?.role) {
        req.actingRole=access.role;
        attentionSession=currentAdminSession(req);
      }
      const template=/^\/api\/admin\/configuracion\/plantillas\/([a-z]+)\.pdf$/.exec(url.pathname);
      if(template && req.method==="GET") {
        if(!attentionSession) return json(res,401,{ok:false,error:"Iniciá sesión para consultar las plantillas."});
        if(attentionSession.role!=="admin") return json(res,403,{ok:false,error:"Solo Administración puede consultar las plantillas."});
        const file=documentTemplates.get(template[1]);
        if(!file) return json(res,404,{ok:false,error:"No encontramos esa plantilla."});
        const [relative,nombre]=file;
        const bytes=await fs.promises.readFile(path.join(__dirname,relative));
        return sendPrivateDocument(res,{bytes,nombre,mime:"application/pdf"});
      }
      const userAccount=/^\/api\/admin\/usuarios(?:\/([a-z][a-z0-9_]{2,31}))?$/.exec(url.pathname);
      if(userAccount) {
        if(!attentionSession) return json(res,401,{ok:false,error:'Iniciá sesión para administrar cuentas.'});
        if(attentionSession.role!=='admin') return json(res,403,{ok:false,error:'Solo Total o el Administrador pueden gestionar cuentas.'});
        if(!POSTGRES_MIGRATION_ENABLED) return json(res,503,{ok:false,error:'La gestión de cuentas requiere la base habilitada.'});
        try {
          if(req.method==='GET' && !userAccount[1]) {
            return json(res,200,{ok:true,cuentas:await adminUsers.list(configuredAdminUsers())});
          }
          if(req.method==='POST' && !userAccount[1]) {
            if(requireSameOrigin(req,res)) return;
            const result=await adminUsers.create(await readJsonBody(req,10000),attentionSession.user);
            return json(res,result.creada?201:200,{ok:true,...result});
          }
          if(req.method==='POST' && userAccount[1]) {
            if(requireSameOrigin(req,res)) return;
            const result=await adminUsers.save(userAccount[1],await readJsonBody(req,10000),
              configuredAdminUser(userAccount[1]),attentionSession.user);
            if(result.cambiada) revokeAdminSessions(userAccount[1]);
            return json(res,200,{ok:true,...result,sesion_revocada:result.cambiada && userAccount[1]===attentionSession.user});
          }
          return json(res,405,{ok:false,error:'Método no permitido.'});
        } catch(error) {
          if(error.statusCode) return json(res,error.statusCode,{ok:false,error:error.message});
          throw error;
        }
      }
      if(['/api/admin/importaciones/local','/api/admin/importaciones/local/ensayar','/api/admin/importaciones/local/copia','/api/admin/importaciones/local/revisiones','/api/admin/importaciones/local/contratos','/api/admin/importaciones/local/numeraciones','/api/admin/importaciones/local/tutores','/api/admin/importaciones/local/estado-grupal','/api/admin/importaciones/local/caja-historica'].includes(url.pathname)) return await handleLocalHistoricalImport(req,res,url,attentionSession,localBundleStorage);
      if(url.pathname==='/api/admin/configuracion/cuentas-bancarias') return await handleBankAccounts(req,res,url,attentionSession);
      if(url.pathname==='/api/admin/configuracion/recargo') return await handleSurcharge(req,res,attentionSession);
      if(url.pathname==='/api/admin/configuracion/regla-fecha-cobro') return await handlePaymentDateRule(req,res,attentionSession);
      const directory = /^\/api\/admin\/(?:comercial\/(productos|contactos)|turismo\/(reservas|proveedores|consultas|disponibilidad|destinos|salidas|pasajeros|inicio)|configuracion\/(sucursales))$/.exec(url.pathname);
      if (directory) return await handleBusinessDirectory(req,res,url,directory[1]||directory[2]||directory[3],attentionSession);
      if (url.pathname==='/api/admin/comercial'||url.pathname.startsWith('/api/admin/comercial/')) return await handleCommercial(req,res,url);
      if (url.pathname==='/api/admin/estado-sistema' && req.method==='GET') {
        if (!attentionSession) return json(res,401,{ok:false,error:'Iniciá sesión para consultar el estado del sistema.'});
        if (attentionSession.role!=='admin') return json(res,403,{ok:false,error:'Solo Administración puede consultar el estado del sistema.'});
        let base=POSTGRES_MIGRATION_ENABLED?'sin_respuesta':'deshabilitada';
        let conteos=null, operacion=null;
        if (POSTGRES_MIGRATION_ENABLED) {
          try {
            const {rows:[row]}=await db.getPool().query(`with contratos_estudiantiles as (
              select c.id from contratos c join viajes v on v.id=c.viaje_id
              where c.estado='activo' and v.categoria in ('estudiantil','mixto')
            )
            select
              (select count(*)::int from grupos) as grupos,
              (select count(*)::int from contratos) as contratos,
              (select count(*)::int from pasajeros) as pasajeros,
              (select count(*)::int from inscripciones) as inscripciones,
              (select count(*)::int from viajes where categoria='turismo') as turismo,
              (select count(*)::int from pagos_manuales) as cobros,
              (select count(*)::int from caja_sesiones where cerrada_en is not null) as cierres,
              (select count(*)::int from contratos_estudiantiles) as contratos_activos,
              exists(select 1 from numeracion_estudiantil where clave='cliente') as numeracion_clientes,
              (select jsonb_build_object('siguiente',n.siguiente::text,'paso',n.paso,'temporada',n.temporada_grupal,'ocupado',
                exists(select 1 from contratos c where c.codigo_contrato=n.siguiente::text))
                from numeracion_estudiantil n where n.clave='contrato_grupal') as numeracion_grupal,
              (select count(*)::int from contratos_estudiantiles c where ${attention.NUMBERED_CONTRACT_SQL}) as contratos_numerados`);
            const {contratos_activos,numeracion_clientes,numeracion_grupal,contratos_numerados,...counts}=row;
            operacion={contratos_activos,numeracion_clientes,numeracion_grupal,contratos_numerados};
            conteos=counts;
            base='conectada';
          } catch(error) {
            console.error('Error al consultar estado de la base:',safeErrorForLog(error));
          }
        }
        const configured=configuredAdminUsers();
        let cuentas=null;
        try {
          const accounts=POSTGRES_MIGRATION_ENABLED ? await adminUsers.list(configured) : configured;
          cuentas=accounts.map(account=>({usuario:account.usuario,perfil:account.perfil,
            origen_perfil:account.origen_perfil || 'servidor',
            habilitada:account.configurada && account.activo!==false}));
        } catch(error) {
          console.error('Error al consultar cuentas del sistema:',safeErrorForLog(error));
        }
        return json(res,200,{ok:true,base,conteos,cuentas,operacion,
          entorno:process.env.NODE_ENV==='test'?'pruebas':'servidor',
          sesion_horas:ADMIN_SESSION_TTL_MS/3600000,
          cuentas_habilitadas:cuentas?.filter(user=>user.habilitada).length ?? null,
          correo_configurado:email.correoConfigurado(),
          firmas_configuradas:storage.storageConfigurado(),
          medios_pago:paymentsLedger.MEDIOS,
          automatizaciones:{
            observaciones_mora:POSTGRES_MIGRATION_ENABLED && studentAccounts.automaticDelinquencyHistory(),
            intervalo_mora_minutos:MORA_OBSERVATION_INTERVAL_MS/60000,
            ejecucion_mora:delinquencyObservationStatus(server),
            ultima_ejecucion_mora:delinquencyObservationLast(server)
          }
        });
      }
      if (url.pathname==='/api/admin/auditoria' && req.method==='GET') {
        if (!attentionSession) return json(res,401,{ok:false,error:'Iniciá sesión para consultar la auditoría.'});
        if (attentionSession.role!=='admin') return json(res,403,{ok:false,error:'Solo Administración puede consultar la auditoría.'});
        if (!POSTGRES_MIGRATION_ENABLED) return json(res,503,{ok:false,error:'La auditoría requiere la base habilitada.'});
        return json(res,200,{ok:true,...await require('./lib/admin-audit').list(url.searchParams)});
      }
      if (url.pathname==='/api/admin/inicio-estudiantil' && req.method==='GET') {
        if (!attentionSession) return json(res,401,{ok:false,error:'Iniciá sesión para consultar el tablero.'});
        if (attentionSession.role!=='admin') return json(res,403,{ok:false,error:'Tu cuenta no tiene acceso al tablero general.'});
        if (!POSTGRES_MIGRATION_ENABLED) return json(res,503,{ok:false,error:'El tablero requiere la base habilitada.'});
        return json(res,200,{ok:true,...await require('./lib/student-dashboard').overview()});
      }
      if(url.pathname==='/api/admin/atencion'||url.pathname.startsWith('/api/admin/atencion/'))return await handleAttention(req,res,url);
      if (url.pathname === "/api/public/paquetes" && req.method === "GET") {
        return json(res, 200, { ok: true, paquetes: await catalog.list(url.searchParams) });
      }
      const packageDetail = /^\/api\/public\/paquetes\/([a-z0-9-]+)$/.exec(url.pathname);
      if (packageDetail && req.method === "GET") {
        const row = (await catalog.list()).find(item => item.slug === packageDetail[1]);
        return row ? json(res,200,{ok:true,paquete:row}) : json(res,404,{ok:false,error:"Paquete no disponible."});
      }
      const duplicatePackage = /^\/api\/admin\/paquetes\/([^/]+)\/duplicar$/.exec(url.pathname);
      if (duplicatePackage && req.method === "POST") {
        const session = currentAdminSession(req);
        if (!session) return json(res,401,{ok:false,error:"Necesitás iniciar sesión."});
        if (requireSameOrigin(req,res)) return;
        const body = await readJsonBody(req,10000);
        const row = await catalog.duplicate(safeDecode(duplicatePackage[1]),body.version,session.user);
        return json(res,201,{ok:true,paquete:row});
      }
      if(url.pathname==="/api/admin/catalogo/multimedia"||url.pathname.startsWith("/api/public/catalogo/media/")) {
        try {
          if(!POSTGRES_MIGRATION_ENABLED)return json(res,503,{ok:false,error:"La carga de fotos requiere la base habilitada."});
          const photo=/^\/api\/public\/catalogo\/media\/([^/]+)$/.exec(url.pathname);
          if(photo&&req.method==="GET") {
            const result=await catalogMedia.read(safeDecode(photo[1]),!!currentAdminSession(req),req.headers["if-none-match"]);
            const headers={"Cache-Control":"private, no-cache",ETag:result.etag,"X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"same-origin"};
            if(result.notModified){res.writeHead(304,headers);return res.end();}
            res.writeHead(200,{...headers,"Content-Type":result.mime,"Content-Length":result.bytes.length});return res.end(result.bytes);
          }
          const session=currentAdminSession(req);
          if(!session)return json(res,401,{ok:false,error:"Iniciá sesión para cargar fotos del catálogo."});
          if(url.pathname!=="/api/admin/catalogo/multimedia")return json(res,405,{ok:false,error:"Método no permitido"});
          if(req.method==="GET")return json(res,200,{ok:true,disponible:await catalogMedia.available()});
          if(req.method!=="POST")return json(res,405,{ok:false,error:"Método no permitido"});
          if(requireSameOrigin(req,res))return;
          const body=await readJsonBody(req,7*1024*1024+10000);
          if(!body||typeof body!=="object"||Array.isArray(body))return json(res,400,{ok:false,error:"Elegí una foto para cargar."});
          const result=await catalogMedia.upload(body,session.user);return json(res,result.creada?201:200,{ok:true,...result});
        }catch(error){
          if(error.code==="42P01"||error.code==="42703")return json(res,503,{ok:false,error:"Las fotos del catálogo todavía no están habilitadas en esta base."});
          if([502,503].includes(error.statusCode))return json(res,error.statusCode,{ok:false,error:"La foto no está disponible. Volvé a intentar o consultá con el administrador."});
          throw error;
        }
      }
      const contractInfo=/^\/api\/admin\/contratos\/([^/]+)\/informacion$/.exec(url.pathname);
      const passengerInfo=/^\/api\/(admin|portal)\/pasajeros\/([^/]+)\/informacion$/.exec(url.pathname);
      if(contractInfo||passengerInfo) {
        if(!POSTGRES_MIGRATION_ENABLED)return json(res,503,{ok:false,error:"La información del contrato requiere la base habilitada."});
        const isPortal=passengerInfo?.[1]==="portal";
        const admin=isPortal?null:currentAdminSession(req);
        const identity=isPortal?await passengerPortal.session(parseCookies(req)[passengerPortal.COOKIE]):null;
        if(!admin&&!identity)return json(res,401,{ok:false,error:"Iniciá sesión para consultar la información del viaje."});
        try {
          const id=safeDecode(contractInfo?contractInfo[1]:passengerInfo[2]);
          if(req.method==="GET")return json(res,200,{ok:true,...await (contractInfo?contractInformation.read(id):contractInformation.passenger(id,identity))});
          if(contractInfo&&req.method==="POST") {
            if(requireSameOrigin(req,res))return;
            const body=await readJsonBody(req,150000);
            if(!body||typeof body!=="object"||Array.isArray(body))return json(res,400,{ok:false,error:"Revisá la información del contrato."});
            return json(res,200,{ok:true,...await contractInformation.save(id,body,admin.user)});
          }
          return json(res,405,{ok:false,error:"Método no permitido"});
        }catch(error) {
          if(error.code==="42P01"||error.code==="42703")return json(res,503,{ok:false,error:"Los requisitos y avisos todavía no están habilitados en esta base."});
          throw error;
        }
      }
      // Ficha médica: datos sensibles. La agencia (con sesión) o la familia dueña del pasajero (portal); nunca caché.
      const medicalRoute=/^\/api\/(admin|portal)\/pasajeros\/([^/]+)\/ficha-medica(\.pdf)?$/.exec(url.pathname);
      if(medicalRoute) {
        if(!POSTGRES_MIGRATION_ENABLED)return json(res,503,{ok:false,error:"La ficha médica requiere la base habilitada."});
        const isPortal=medicalRoute[1]==="portal";
        const admin=isPortal?null:currentAdminSession(req);
        const identity=isPortal?await passengerPortal.session(parseCookies(req)[passengerPortal.COOKIE]):null;
        if(!admin&&!identity)return json(res,401,{ok:false,error:"Iniciá sesión para consultar la ficha médica."});
        res.setHeader("Cache-Control","no-store");
        const context=admin?{admin:admin.user}:{identity};
        try {
          const id=safeDecode(medicalRoute[2]);
          if(medicalRoute[3]) {
            if(req.method!=="GET")return json(res,405,{ok:false,error:"Método no permitido"});
            const file=await medicalRecord.pdf(id,context);
            res.writeHead(200,{"Content-Type":"application/pdf","Content-Disposition":`inline; filename="${file.nombreArchivo}"`,"Cache-Control":"no-store",...securityHeaders(req)});
            return res.end(Buffer.from(file.bytes));
          }
          if(req.method==="GET")return json(res,200,{ok:true,ficha:await medicalRecord.read(id,context)});
          if(req.method==="PUT") {
            if(requireSameOrigin(req,res))return;
            const body=await readJsonBody(req,60000);
            return json(res,200,{ok:true,ficha:await medicalRecord.save(id,body,context)});
          }
          return json(res,405,{ok:false,error:"Método no permitido"});
        }catch(error) {
          if(error.code==="42P01"||error.code==="42703")return json(res,503,{ok:false,error:"La ficha médica todavía no está habilitada en esta base."});
          if(error.errores)return json(res,400,{ok:false,error:error.message,errores:error.errores});
          throw error;
        }
      }
      if(url.pathname.startsWith("/api/admin/documentos/") || /^\/api\/portal\/pasajeros\/[^/]+\/documentos(?:\/|$)/.test(url.pathname))return await handleDocuments(req,res,url);
      const enrollmentRoute=/^\/api\/admin\/inscripciones\/contratos\/([^/]+)$/.exec(url.pathname);
      if (enrollmentRoute) {
        const session=currentAdminSession(req);
        if(!session)return json(res,401,{ok:false,error:"Iniciá sesión para administrar la inscripción."});
        if(!POSTGRES_MIGRATION_ENABLED)return json(res,503,{ok:false,error:"La inscripción por contrato requiere la base habilitada."});
        if(req.method==="POST"&&requireSameOrigin(req,res))return;
        const id=safeDecode(enrollmentRoute[1]);
        if(req.method==="GET")return json(res,200,{ok:true,contrato:await enrollment.get(id)});
        if(req.method!=="POST")return json(res,405,{ok:false,error:"Método no permitido"});
        const body=await readJsonBody(req,10000);
        if(!body||typeof body!=="object"||Array.isArray(body))return json(res,400,{ok:false,error:"Revisá los datos enviados."});
        return json(res,200,{ok:true,contrato:await enrollment.configure(id,body,session.user)});
      }
      if (url.pathname === "/api/admin/academico" || url.pathname.startsWith("/api/admin/academico/")) return await handleAcademic(req,res,url);
      if (url.pathname.startsWith("/api/portal/") || url.pathname.startsWith("/api/admin/portal/")) return await handlePassengerPortal(req,res,url,signatureReader);
      if (url.pathname.startsWith("/api/admin/finanzas/")) return await handleStudentAccounts(req,res,url);
      if (url.pathname === "/api/admin/caja/turismo" || url.pathname.startsWith("/api/admin/caja/turismo/")) return await handleAdminPayments(req, res, url);
      if (url.pathname === "/api/admin/caja" || url.pathname.startsWith("/api/admin/caja/")) return await handleCashRegister(req, res, url);
      if (url.pathname === "/api/admin/pagos" || url.pathname.startsWith("/api/admin/pagos/")) return await handleAdminPayments(req, res, url);
      if (url.pathname.startsWith("/api/admin/fichas/")) {
        if (await handleAdminFicha(req, res, url,signatureReader)) return;
      }
      if (url.pathname.startsWith("/api/admin/")) return await handleAdminAuth(req, res, url);
      if (url.pathname === "/api/public/colegios" && req.method === "GET") {
        return json(res, 200, { ok: true, colegios: await db.listColegiosPublicos() });
      }
      if (url.pathname === "/api/public/viajes" && req.method === "GET") {
        return json(res, 200, { ok: true, viajes: await db.listViajesInscripcion() });
      }
      if (url.pathname === "/api/public/inscripcion-context" && req.method === "GET") {
        const params = url.searchParams;
        const contexto = await db.contextoInscripcion({
          colegioId: params.get("colegioId"),
          nivel: params.get("nivel"),
          viaje: params.get("viaje"),
          grado: params.get("grado"),
          division: params.get("division"),
          codigo: params.get("codigo")
        });
        return json(res, 200, { ok: true, contrato: contexto.contrato, planes: contexto.planes, estado: contexto.estado, seleccion: contexto.seleccion });
      }
      if (url.pathname === "/api/public/fichas" && req.method === "POST") return await handlePublicFicha(req, res,signatureReader);
      if (url.pathname === "/api/public/fichas-tutor" && req.method === "POST") return await handlePublicFichaTutor(req, res);
      if (url.pathname === "/api/google-sheets") return await handleSheets(req, res, url);
      // Estas páginas consultan el catálogo en la base: mismo límite que /api/.
      if (["GET", "HEAD"].includes(req.method) && (url.pathname === "/sitemap.xml" || seoPublico.slugOf(url.pathname)) && apiRateLimited(req)) {
        return json(res, 429, { ok: false, error: "Demasiadas solicitudes. Probá de nuevo más tarde." });
      }
      if (["GET", "HEAD"].includes(req.method) && ["/robots.txt", "/sitemap.xml"].includes(url.pathname)) return await seoFile(req, res, url);
      if (["GET", "HEAD"].includes(req.method) && seoPublico.isPublicRoute(url.pathname)) return await publicPage(req, res, url);
      return staticFile(req, res, url);
    } catch (error) {
      const status = Number(error.statusCode || 500);
      const message = status >= 500 ? "Error interno" : (error.message || "Solicitud inválida");
      if (status >= 500) console.error("Error interno de solicitud:", safeErrorForLog(error));
      return json(res, status, { ok: false, error: message });
    }
  });
  return server;
}

const MORA_OBSERVATION_INTERVAL_MS=15*60*1000;

const delinquencyObservationRuns = new WeakMap();

function delinquencyObservationStatus(server) {
  const run = delinquencyObservationRuns.get(server);
  if(!run) return {estado:'no_iniciado',inicio:null,fin:null,resultado:null,error_codigo:null};
  const {ultima,...current}=run;
  return {...current,resultado:current.resultado?{...current.resultado}:null};
}

function delinquencyObservationLast(server) {
  const last=delinquencyObservationRuns.get(server)?.ultima;
  return last?{...last}:null;
}

function startDelinquencyObservations(server,{databaseEnabled=POSTGRES_MIGRATION_ENABLED}={}) {
  if (!databaseEnabled || !studentAccounts.automaticDelinquencyHistory() || delinquencyObservationRuns.has(server)) return;
  const state={estado:'pendiente',inicio:null,fin:null,resultado:null,error_codigo:null,ultima:null};
  delinquencyObservationRuns.set(server,state);
  let running=false;
  let stopped=false;
  const run=async()=>{
    if(running||stopped) return;
    running=true;
    Object.assign(state,{estado:'ejecutando',inicio:new Date().toISOString(),fin:null,resultado:null,error_codigo:null});
    try {
      const result=await studentAccounts.observeDelinquency({shouldStop:()=>stopped});
      const count=value=>Number.isSafeInteger(value)&&value>=0?value:0;
      state.resultado={observados:count(result.observados),registrados:count(result.registrados),errores:count(result.errores)};
      state.estado=stopped?'interrumpida':state.resultado.errores?'con_errores':'completada';
      if(state.resultado.errores) console.error("Observaciones de mora pendientes de reintento",state.resultado.errores);
    } catch(error) {
      state.estado=stopped?'interrumpida':'fallida';
      state.error_codigo='OBSERVACION_FALLIDA';
      console.error("Error al registrar observaciones de mora",safeErrorForLog(error));
    } finally {
      state.fin=new Date().toISOString();
      if(!stopped) state.ultima=state.resultado
        ?{fecha:state.fin,estado:state.resultado.errores?'parcial':'completa',
          observadas:state.resultado.observados,registradas:state.resultado.registrados,errores:state.resultado.errores}
        :{fecha:state.fin,estado:'fallida'};
      running=false;
    }
  };
  const timer=setInterval(run,MORA_OBSERVATION_INTERVAL_MS).unref();
  server.once("close",()=>{
    stopped=true;
    if(!running) state.estado='detenida';
    clearInterval(timer);
  });
  return run();
}

// Algunos hosts cargan el Entry file mediante un wrapper en vez de ejecutar
// `node server.js` directamente. En producción se debe escuchar siempre;
// solo se evita el auto-listen cuando la suite importa el módulo con
// NODE_ENV=test para levantar un puerto efímero controlado.
if (process.env.NODE_ENV !== "test" || require.main === module) {
  const server=createAppServer().listen(PORT, "0.0.0.0", () => {
    console.log(`El Ángel Azul server listening on ${PORT}`);
    setImmediate(recuperarCorreosPendientes);
    startDelinquencyObservations(server);
  });
}

module.exports = {
  createAppServer,
  __test: {
    isHttpsRequest,
    sameOriginRequest,
    sessionCookie,
    safePasswordEqual,
    safeErrorForLog,
    recuperarCorreosPendientes,
    startDelinquencyObservations,
    delinquencyObservationStatus,
    delinquencyObservationLast,
    clientIp,
    readBody,
    proxyHops
  }
};
