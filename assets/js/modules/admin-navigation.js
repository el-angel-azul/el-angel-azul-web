export const unitNames = {
  estudiantil: 'Turismo Estudiantil',
  tradicional: 'Turismo Tradicional'
};

const general = ['admin', 'agencia'];
const attention = ['admin', 'atencion'];
const cash = ['admin', 'agencia', 'caja'];
const commercial = ['admin', 'vendedor'];
const operations = ['admin', 'agencia', 'operaciones'];
const admin = ['admin'];

const studentAttention = (view = 'pasajeros') => '/admin/atencion?vista=' + view;
const group = studentAttention('cuenta-grupal');
const tourismCash = '/admin/turismo?vista=cobranzas';
const calendar = '/admin/operaciones';
const settings = '/admin/configuracion';

export const navigation = {
  estudiantil: [
    ['inicio', 'Inicio', 'space_dashboard', [
      ['Dashboard general', '/admin', general]
    ]],
    ['comercial', 'Comercial', 'assignment', [
      ['Colegios', '/admin/colegios', general],
      ['Reuniones informativas', '/admin/comercial?vista=reuniones', commercial],
      ['Oportunidades comerciales', '/admin/comercial', commercial],
      ['Vendedores', '/admin/comercial?vista=reportes&seccion=vendedores', admin],
      ['Propuestas comerciales', '/admin/comercial?vista=propuestas', commercial],
      ['Productos estudiantiles', '/admin/comercial?vista=productos', commercial]
    ]],
    ['contratos', 'Contratos y grupos', 'groups', [
      ['Contratos grupales', '/admin/contratos', general],
      ['Registro de contratos', studentAttention('registro'), attention],
      ['Grupos activos', '/admin/grupos?estado=activo', general],
      ['Contratos pendientes', group + '&estado=borrador', attention],
      ['Historial de contratos', group + '&estado=inactivo', attention]
    ]],
    ['atencion', 'Atención al Cliente', 'person', [
      ['Pasajeros', '/admin/pasajeros', general, studentAttention(), ['atencion']],
      ['Nuevas inscripciones', studentAttention('alta'), attention],
      ['Fichas de adhesión', '/admin/fichas', general, studentAttention('fichas'), ['atencion']],
      ['Documentación', studentAttention() + '&pendiente=documentacion', attention],
      ['Solicitudes', studentAttention('inicio'), attention],
      ['Bajas', studentAttention('bajas'), attention],
      ['Reincorporaciones', '/admin/caja?seccion=rehabilitaciones', ['admin', 'caja']]
    ]],
    ['finanzas', 'Finanzas y Caja', 'payments', [
      ['Cobranzas', '/admin/pagos', general, '/admin/caja?seccion=cobranzas', ['caja']],
      ['Caja', '/admin/caja', cash],
      ['Transferencias', '/admin/caja?panel=comprobantes', cash],
      ['Estados de cuenta individuales', studentAttention() + '&seccion=cuenta', attention],
      ['Estados de cuenta grupales', group, attention],
      ['Morosidad', studentAttention('mora'), attention],
      ['Refinanciaciones', studentAttention('refinanciaciones'), attention],
      ['Liberados', group + '&seccion=liberados', attention],
      ['Devoluciones', '/admin/caja?panel=devoluciones', cash],
      ['Conciliaciones', '/admin/caja?panel=transferencias', cash]
    ]],
    ['operaciones', 'Operaciones', 'flight', [
      ['Calendario de viajes', calendar, operations],
      ['Próximas salidas', calendar + '?estado=proximas', operations],
      ['Contingentes', calendar + '?estado=todas', operations],
      ['Transporte', calendar + '?seccion=transporte', operations],
      ['Hotelería', calendar + '?seccion=hoteleria', operations],
      ['Coordinadores', calendar + '?seccion=coordinadores', operations],
      ['Control previo al viaje', calendar + '?seccion=control', operations]
    ]],
    ['reportes', 'Reportes', 'reports', [
      ['Comerciales', '/admin/comercial?vista=reportes', commercial],
      ['Financieros', '/admin/pagos?informe=cartera', admin],
      ['Operativos', calendar + '?seccion=reporte', operations]
    ]]
  ],
  tradicional: [
    ['inicio', 'Inicio', 'space_dashboard', [['Dashboard general', '/admin/turismo?vista=inicio', general]]],
    ['paquetes', 'Paquetes turísticos', 'flight', [
      ['Catálogo de paquetes', '/admin/turismo', general],
      ['Destinos', '/admin/turismo?vista=destinos', general],
      ['Disponibilidad', '/admin/turismo?vista=disponibilidad', general]
    ]],
    ['ventas', 'Ventas y reservas', 'groups', [
      ['Clientes', tourismCash + '&seccion=clientes', general, '/admin/caja?unidad=turismo&seccion=clientes', ['caja']],
      ['Consultas', '/admin/turismo?vista=consultas', general],
      ['Reservas', '/admin/turismo?vista=reservas', general],
      ['Ventas', tourismCash + '&seccion=ventas', general, '/admin/caja?unidad=turismo&seccion=ventas', ['caja']],
      ['Pagos', tourismCash + '&seccion=pagos', general, '/admin/caja?unidad=turismo&seccion=pagos', ['caja']]
    ]],
    ['operaciones', 'Operaciones', 'assignment', [
      ['Próximas salidas', '/admin/turismo?vista=salidas', general], ['Pasajeros', '/admin/turismo?vista=pasajeros', general], ['Proveedores', '/admin/turismo?vista=proveedores', general]
    ]],
    ['reportes', 'Reportes', 'reports', [
      ['Ventas', tourismCash + '&seccion=reportes', general, '/admin/caja?unidad=turismo&seccion=reportes', ['caja']],
      ['Reservas', '/admin/turismo?vista=reservas&informe=1', general],
      ['Cobranzas', '/admin/caja?unidad=turismo&panel=cierres', cash]
    ]]
  ]
};

export const configuration = ['configuracion', 'Configuración', 'settings', [
  ['Usuarios', settings + '?vista=usuarios', admin],
  ['Roles y permisos', settings + '?vista=perfiles', admin],
  ['Sucursales', settings + '?vista=sucursales', admin],
  ['Numeraciones', settings + '?vista=numeraciones', admin],
  ['Medios de pago', settings + '?vista=medios-pago', admin],
  ['Cuentas financieras', settings + '?vista=cuentas-financieras', admin],
  ['Reglas de negocio', settings + '?vista=reglas', admin],
  ['Plantillas documentales', settings + '?vista=plantillas', admin],
  ['Automatizaciones', settings + '?vista=automatizaciones', admin],
  ['Integraciones', settings + '?vista=integraciones', admin],
  ['Importaciones', settings + '?vista=importaciones', admin],
  ['Auditoría', settings + '?vista=auditoria', admin]
]];

export function visibleCategories(unit, role) {
  if(role==='atencion_turismo') return visibleCategories(unit,unit==='estudiantil'?'atencion':'agencia')
    .map(category=>({...category,links:category.links.filter(link=>!link.href?.includes('/admin/caja')&&!link.href?.includes('vista=cobranzas'))})).filter(category=>category.links.length);
  return [...navigation[unit], ...(role === 'admin' ? [configuration] : [])].flatMap(([id, label, icon, items]) => {
    const links = items.flatMap(([title, href, roles, alternate, alternateRoles = []]) => {
      if (href && alternate && alternateRoles.includes(role)) return [{title, href: alternate}];
      if (href && roles.includes(role)) return [{title, href, alternate}];
      return !href && (role === 'admin' || role === 'agencia') ? [{title}] : [];
    });
    return links.length ? [{id, label, icon, links}] : [];
  });
}

export function availableUnits(role) {
  return ['estudiantil', 'tradicional'].filter(unit =>
    visibleCategories(unit, role).some(category => category.links.some(link => link.href))
  );
}

export function activeDestination(categories, path, params) {
  const aliases = {
    '/admin-turismo': '/admin/turismo',
    '/admin/configuracion': params.has('vista') ? path : '/admin/configuracion?vista=usuarios',
    '/admin/atencion': path,
    '/admin/grupos': params.has('estado') ? path : '/admin/grupos?estado=activo'
  };
  const [canonical, fallback = ''] = (aliases[path] || path).split('?');
  const current = new URLSearchParams([...new URLSearchParams(fallback), ...params]);
  if (canonical === '/admin/atencion' && !current.has('vista')) current.set('vista','inicio');
  if (canonical === '/admin/operaciones' && current.get('seccion') === 'logistica' &&
      ['control','reporte','transporte','hoteleria','coordinadores'].includes(current.get('origen'))) current.set('seccion',current.get('origen'));
  if (canonical === '/admin/atencion' && current.get('vista') === 'pasajeros' &&
      current.get('lista') === 'cuenta') current.set('seccion','cuenta');
  if (!current.has('seccion') && ((canonical === '/admin/turismo' && current.get('vista') === 'cobranzas') ||
      (canonical === '/admin/caja' && current.get('unidad') === 'turismo' && !current.has('panel')))) current.set('seccion','pagos');
  let best = null;
  for (const category of categories) {
    for (const link of category.links) {
      if (!link.href) continue;
      for (const route of [link.href, link.alternate]) {
        if (!route) continue;
        const [target, query] = route.split('?');
        if (target !== canonical) continue;
        const requirements = [...new URLSearchParams(query)];
        if (requirements.every(([key, value]) => current.get(key) === value) && (!best || requirements.length > best.score)) {
          best = {category, link, score: requirements.length};
        }
      }
    }
  }
  if (best) return best;
  // Las fichas internas y las rutas anteriores siguen bajo su área de trabajo.
  const legacy = {'/admin/grupos':'contratos','/admin/atencion':'atencion','/admin/turismo':'paquetes',
    '/admin/caja':'finanzas','/admin/operaciones':'operaciones','/admin/configuracion':'configuracion'};
  const category = categories.find(entry => entry.id === legacy[canonical]);
  return category ? {category, link: null} : null;
}
