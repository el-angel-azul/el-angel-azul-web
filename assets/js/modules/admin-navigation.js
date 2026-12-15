const attention = view => '/admin/atencion?vista=' + view;
// Total y Caja ven las mismas entradas que el Administrador; Administración, las del trámite sin la plata.
// 'administracion:cobros' se suma solo cuando el servidor le habilita registrar cobros.
const admin = ['admin', 'total', 'tesoreria'];
const office = [...admin, 'administracion', 'atencion', 'atencion_turismo'];
const agency = ['agencia'];

// Menú corto por puesto. La primera entrada de cada perfil es su inicio.
// [id, etiqueta, icono, enlaces]; con un solo enlace se muestra directo, con varios se despliega.
// Cada enlace: [título, ruta, perfiles, ...otras rutas que también lo marcan como activo].
// Lo que no figura acá no se borra: sigue abriendo por su dirección y por las pestañas de cada pantalla.
export const navigation = [
  ['buscar', 'Buscar cliente', 'search', [
    ['Buscar cliente', attention('pasajeros'), office, '/admin/pasajeros'],
    ['Buscar cliente', '/admin/pasajeros', agency]
  ]],
  ['contratos', 'Contratos', 'groups', [
    ['Contratos', attention('cuenta-grupal'), [...admin, 'atencion', 'atencion_turismo'], '/admin/contratos'],
    ['Contratos', attention('cuenta-grupal'), ['administracion']],
    ['Cargar contratos', '/admin/contratos', ['administracion']],
    ['Contratos', '/admin/contratos', agency],
    ['Registro de contratos', attention('registro'), office]
  ]],
  ['inscripciones', 'Inscripciones', 'assignment', [
    ['Inscripciones', '/admin/fichas', [...admin, 'agencia', 'administracion'], attention('fichas'), attention('alta')],
    ['Inscripciones', attention('fichas'), ['atencion', 'atencion_turismo'], attention('alta')]
  ]],
  ['caja', 'Caja', 'payments', [['Caja', '/admin/caja', [...admin, 'agencia', 'caja', 'administracion:cobros']]]],
  ['cobranza', 'Cobranza y mora', 'reports', [
    ['Morosidad', attention('mora'), [...admin, 'administracion'], attention('recordatorios'), attention('refinanciaciones'), attention('bajas')],
    ['Cartera', '/admin/pagos?informe=cartera', admin, '/admin/pagos']
  ]],
  ['precios', 'Precios y colegios', 'school', [
    ['Colegios', '/admin/colegios', admin, '/admin/grupos'],
    ['Productos estudiantiles', '/admin/comercial?vista=productos', admin]
  ]],
  ['salidas', 'Salidas', 'flight', [['Salidas', '/admin/operaciones', [...admin, 'operaciones']]]],
  ['comercial', 'Comercial', 'assignment', [['Comercial', '/admin/comercial', ['vendedor', 'administracion', 'total', 'tesoreria']]]],
  ['turismo', 'Turismo', 'flight', [
    ['Turismo', '/admin/turismo?vista=cobranzas', [...admin, 'agencia'], '/admin/turismo'],
    ['Reservas y consultas', '/admin/turismo?vista=reservas', ['administracion'], '/admin/turismo'],
    ['Cobros de turismo', '/admin/caja?unidad=turismo', ['administracion:cobros']],
    ['Turismo', '/admin/turismo?vista=reservas', ['atencion_turismo'], '/admin/turismo'],
    ['Turismo', '/admin/caja?unidad=turismo', ['caja']]
  ]],
  ['configuracion', 'Configuración', 'settings', [['Configuración', '/admin/configuracion', ['admin', 'total']]]],
  ['actividad', 'Actividad', 'reports', [['Actividad', '/admin/configuracion?vista=auditoria', ['total']]]]
];

export function visibleCategories(role, {registraCobros = false} = {}) {
  const allowed = registraCobros ? [role, role + ':cobros'] : [role];
  return navigation.flatMap(([id, label, icon, items]) => {
    const links = items.filter(([, , roles]) => allowed.some(name => roles.includes(name)))
      .map(([title, href, , ...also]) => ({title, href, also}));
    return links.length ? [{id, label, icon, links}] : [];
  });
}

export function activeDestination(categories, path, params) {
  const canonical = path === '/admin-turismo' ? '/admin/turismo' : path;
  let best = null;
  for (const category of categories) {
    for (const link of category.links) {
      for (const route of [link.href, ...link.also]) {
        const [target, query] = route.split('?');
        if (target !== canonical) continue;
        const requirements = [...new URLSearchParams(query)];
        if (requirements.every(([key, value]) => params.get(key) === value) && (!best || requirements.length > best.score)) {
          best = {category, link, score: requirements.length};
        }
      }
    }
  }
  return best;
}
