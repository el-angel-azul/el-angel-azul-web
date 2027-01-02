// Perfiles de puesto. El servidor ya decide cada operación por rol; estos perfiles se traducen,
// pedido por pedido, al rol que cubre esa tarea. Así los permisos quedan en un solo lugar y los
// perfiles anteriores no cambian.
//
//   total          Ve y hace todo, plata incluida. Es el único que supervisa (auditoría) a los demás.
//   admin          La cuenta del dueño. Es Total: se traduce una sola vez, acá abajo.
//   tesoreria      Caja: la plata y, además, toda la administración. No configura ni supervisa.
//   administracion Todo el trámite, sin ver la plata: sin pantalla de Caja ni totales. Sí ve la cuenta
//                  y las cuotas de cada pasajero, anula cobros y rehabilita.
//   atencion y atencion_turismo  Consultan; no escriben. Administración llega a esas pantallas con el rol
//                  interno «atencion»: por eso se mira el perfil real y no el rol.
//   agencia        Perfil anterior: no cobra ni ve totales, sí la cuenta de cada pasajero.
const SESSION=new Set(['/api/admin/me','/api/admin/login','/api/admin/logout']);
const ID='[a-f0-9-]{36}';
const route=source=>new RegExp('^/api/admin/'+source.replaceAll('ID',ID)+'$','i');

// El único permiso dudoso: ¿Administración registra cobros o los deriva a Caja? Por defecto los deriva.
// Para cambiarlo: poner EAA_ADMINISTRACION_COBRA=1 en el servidor, o devolver `true` acá.
const administracionRegistraCobros=()=>process.env.EAA_ADMINISTRACION_COBRA==='1';

// Cobrar, anular, imputar y rehabilitar pasan por las reglas de Caja (turno abierto incluido).
const CASH=[route('caja(?:/.*)?'),route('finanzas/imputaciones'),route('finanzas/mora/pasajeros/ID/rehabilitar'),route('pagos/ID/anular')];

// La plata que Administración no ve: Caja, pagos, cuentas y cartera.
const MONEY=[CASH[0],CASH[1],route('pagos'),route('finanzas/(?:cuentas|cartera)'),route('finanzas/contratos/ID/simular-segundo-vencimiento')];
// Lo que sí hace de la plata: ver la cuenta del pasajero, imprimir comprobantes, anular y rehabilitar.
const ACCOUNT_READ=[route('caja/pasajeros(?:/ID)?'),route('pagos/ID/comprobante\\.pdf')];
const ACCOUNT_WRITE=[route('pagos/ID/anular'),route('finanzas/mora/pasajeros/ID/rehabilitar')];

// Configuración, cuentas del panel y auditoría quedan en Total.
const TOTAL_ONLY=[route('usuarios(?:/.*)?'),route('auditoria'),route('estado-sistema'),route('diagnostico-ip'),
  route('configuracion(?:/.*)?'),route('importaciones/.*')];

// Lista de productos y planes con sus precios: Administración los consulta, no los cambia.
const PRICES=[route('comercial/productos(?:/.*)?')];

const matches=(rules,path)=>rules.some(rule=>rule.test(path));
const writing=method=>method!=='GET'&&method!=='HEAD';

// Total y Caja: todo con las reglas del Administrador, y la plata que se escribe con las de Caja.
const withCashRules=(method,path,role)=>({role:writing(method)&&matches(CASH,path)?'caja':role});

const officeRole=path=>{
  if(path==='/api/public/fichas'||path.startsWith('/api/admin/atencion')) return 'atencion';
  if(path==='/api/admin/comercial'||path.startsWith('/api/admin/comercial/')) return 'admin';
  return 'agencia';
};

// Reabrir un turno cerrado por error (decisión del dueño, 23/12/2026): solo Total y Caja con administración.
const REOPEN='/api/admin/caja/reabrir';

// Baja automática (decisión del dueño, 01/2027): la enciende y configura Total; la pausa por pasajero, también Caja con administración.
const AUTOMATIC_WITHDRAWALS=['/api/admin/atencion/mora/bajas-automaticas','/api/admin/atencion/mora/feriados'];
const WITHDRAWAL_PAUSE='/api/admin/atencion/mora/pausas';

const READ_ONLY=['atencion','atencion_turismo'];
const readOnly=session=>READ_ONLY.includes(session.perfil||session.role);

const NO_MONEY='Tu perfil no maneja los cobros ni los totales: derivá el caso a Caja.';

// Lo que puede Total lo puede admin (decisión del dueño, 01/01/2027). El panel recibe el perfil ya traducido.
const panelProfile=profile=>profile==='admin'?'total':profile;

// Devuelve {role} si el pedido se atiende con las reglas de otro rol, {denied} si no corresponde
// y {} si valen las reglas del perfil propio.
function access(storedProfile,method,path) {
  const profile=panelProfile(storedProfile);
  const guarded=path.startsWith('/api/admin/')||path==='/api/google-sheets'||path==='/api/public/fichas';
  if(!guarded||SESSION.has(path)) return {};
  if(path===REOPEN&&profile!=='total'&&profile!=='tesoreria') return {denied:'La caja la reabren Total o Caja con administración.'};
  if(AUTOMATIC_WITHDRAWALS.includes(path)&&profile!=='total') return {denied:'La baja automática la configura solo el perfil Total.'};
  if(path===WITHDRAWAL_PAUSE&&profile!=='total'&&profile!=='tesoreria') return {denied:'La baja de un pasajero la pausan Total o Caja con administración.'};
  if(profile==='total') return withCashRules(method,path,'admin');
  if(profile==='tesoreria') {
    if(matches(TOTAL_ONLY,path)) return {denied:'Tu perfil lleva Caja y la administración; esta pantalla es del perfil Total.'};
    // La hoja CONFIG se pide con el rol Administrador: Caja la consulta con el rol de oficina.
    return withCashRules(method,path,path==='/api/google-sheets'?'agencia':'admin');
  }
  // La misma ruta recibe la ficha pública de las familias: la carga presencial se controla al recibirla.
  if(READ_ONLY.includes(profile)&&writing(method)&&path!=='/api/public/fichas') return {denied:'Tu perfil es de consulta: pedí el cambio a Administración.'};
  if(profile==='agencia'&&matches(MONEY,path)) return {denied:NO_MONEY};
  if(profile!=='administracion') return {};
  if(administracionRegistraCobros()&&(matches(CASH,path)||(method==='POST'&&path==='/api/admin/pagos'))) return {role:'caja'};
  if(!writing(method)&&matches(ACCOUNT_READ,path)) return {role:'caja'};
  if(writing(method)&&matches(ACCOUNT_WRITE,path)) return {role:'caja'};
  if(matches(MONEY,path)||(method==='POST'&&path==='/api/admin/pagos')) return {denied:NO_MONEY};
  if(writing(method)&&matches(PRICES,path)) return {denied:'Los precios los cambian Caja y Total.'};
  return {role:officeRole(path)};
}

module.exports={access,panelProfile,readOnly,administracionRegistraCobros};
