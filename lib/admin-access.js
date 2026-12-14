// Perfiles de puesto. El servidor ya decide cada operación por rol; estos perfiles se traducen,
// pedido por pedido, al rol que cubre esa tarea. Así los permisos quedan en un solo lugar y los
// perfiles anteriores no cambian.
const READ_ONLY=new Set(['supervision']);
const SESSION=new Set(['/api/admin/me','/api/admin/login','/api/admin/logout']);
const ID='[a-f0-9-]{36}';
const route=source=>new RegExp('^/api/admin/'+source.replaceAll('ID',ID)+'$','i');

// Cobrar, anular, imputar y rehabilitar pasan por las reglas de Caja (turno abierto incluido).
const CASH=[route('caja(?:/.*)?'),route('finanzas/imputaciones'),route('finanzas/mora/pasajeros/ID/rehabilitar'),route('pagos/ID/anular')];

const MEDICAL=route('pasajeros/[^/]+/ficha-medica');

// Lo que Administración consulta: pagos, ingresos, egresos, Caja y los datos para el contador.
const ADMINISTRATION=[
  route('caja(?:/(?:cierres|devoluciones|transferencias|comprobantes|pasajeros(?:/ID)?|turismo(?:/ID/comprobante\\.pdf)?))?'),
  route('pagos(?:/ID/comprobante\\.pdf)?'),
  route('finanzas/(?:cuentas|cartera|planes(?:/ID/historial)?|pasajeros/ID|mora/contratos/ID)'),
  route('atencion/(?:inicio|mora|refinanciaciones|bajas|contratos(?:/.*)?|pasajeros(?:/.*)?)'),
  route('atencion/registro(?:/exportacion|/ID/precios)?'),
  route('documentos/ID/archivo')
];

const officeRole=(method,path)=>{
  if(path==='/api/public/fichas'||path.startsWith('/api/admin/atencion')) return 'atencion';
  if(path==='/api/admin/comercial'||path.startsWith('/api/admin/comercial/')) return 'vendedor';
  if(CASH.some(rule=>rule.test(path))||(method==='POST'&&path==='/api/admin/pagos')) return 'caja';
  return 'agencia';
};

// Devuelve {role} si el pedido se atiende con las reglas de otro rol, {denied} si no corresponde
// y {} si valen las reglas del perfil propio.
function access(profile,method,path) {
  const guarded=path.startsWith('/api/admin/')||path==='/api/google-sheets'||path==='/api/public/fichas';
  if(!guarded||SESSION.has(path)) return {};
  const reading=method==='GET'||method==='HEAD';
  if(profile==='oficina') {
    if(!reading&&MEDICAL.test(path)) return {denied:'Tu perfil consulta la ficha médica, pero no la modifica.'};
    return {role:officeRole(method,path)};
  }
  // La inscripción presencial rechaza por sí sola a estos perfiles.
  if(!(profile==='administracion'||READ_ONLY.has(profile))||path==='/api/public/fichas') return {};
  if(!reading) {
    // Administración lleva la caja: escribe solo lo que escribe Caja, con sus mismas reglas.
    if(profile==='administracion'&&method==='POST'&&CASH.some(rule=>rule.test(path))) return {role:'caja'};
    return {denied:profile==='administracion'
      ? 'Tu perfil maneja Caja y pagos: no inscribe, no vende ni carga viajes.'
      : 'Tu perfil es de solo lectura: no carga ni modifica datos.'};
  }
  const allowed=profile==='supervision'
    ? !path.startsWith('/api/admin/importaciones/')
    : ADMINISTRATION.some(rule=>rule.test(path));
  return allowed?{role:'admin'}:{denied:'Tu perfil no tiene acceso a esta información.'};
}

module.exports={access,readOnly:profile=>READ_ONLY.has(profile)};
