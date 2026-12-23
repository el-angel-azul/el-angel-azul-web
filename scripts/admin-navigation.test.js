const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname,'../assets/js/modules/admin-navigation.js'),'utf8');
const navigation = import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));

const OFFICE=['Buscar cliente','Contratos','Inscripciones','Caja'];
const MENUS={
  admin:[...OFFICE,'Cobranza y mora','Productos y colegios','Salidas','Turismo','Configuración'],
  agencia:['Buscar cliente','Contratos','Inscripciones','Turismo'],
  atencion:['Buscar cliente','Contratos','Inscripciones'],
  atencion_turismo:['Buscar cliente','Contratos','Inscripciones','Turismo'],
  caja:['Caja','Turismo'],
  vendedor:['Comercial'],
  operaciones:['Salidas'],
  tesoreria:[...OFFICE,'Cobranza y mora','Productos y colegios','Salidas','Comercial','Turismo'],
  administracion:['Buscar cliente','Contratos','Inscripciones','Cobranza y mora','Comercial','Turismo'],
  total:[...OFFICE,'Cobranza y mora','Productos y colegios','Salidas','Comercial','Turismo','Configuración','Actividad']
};

test('cada perfil ve el menú corto de su puesto',async()=>{
  const module=await navigation;
  for(const [role,labels] of Object.entries(MENUS)) {
    assert.deepEqual(module.visibleCategories(role).map(entry=>entry.label),labels,role);
  }
});

test('Administración no ve Caja ni la cartera salvo que el servidor le habilite cobrar',async()=>{
  const module=await navigation;
  const entries=options=>module.visibleCategories('administracion',options).flatMap(entry=>entry.links.map(link=>link.href));
  assert.ok(!entries().some(href=>/^\/admin\/(caja|pagos)/.test(href)),'sin cobros no hay Caja ni cartera');
  assert.ok(entries({registraCobros:true}).includes('/admin/caja'),'con el permiso aparece Caja');
  assert.ok(!entries({registraCobros:true}).some(href=>href.startsWith('/admin/pagos')),'la cartera sigue siendo de Caja y Total');
  assert.deepEqual(module.visibleCategories('total').map(entry=>entry.label).slice(-2),['Configuración','Actividad']);
  assert.ok(!module.visibleCategories('tesoreria').some(entry=>['Configuración','Actividad'].includes(entry.label)));
});

test('la primera entrada es el inicio y busca por número de cliente y contrato',async()=>{
  const module=await navigation;
  const start=role=>module.visibleCategories(role)[0].links[0].href;
  for(const role of ['admin','atencion','atencion_turismo','administracion','total','tesoreria']) assert.equal(start(role),'/admin/atencion?vista=pasajeros',role);
  assert.equal(start('agencia'),'/admin/pasajeros');
  assert.equal(start('caja'),'/admin/caja');
});

test('cada perfil puede abrir todos los destinos que muestra su menú',async()=>{
  const module=await navigation;
  const app=fs.readFileSync(path.join(__dirname,'../assets/js/app.js'),'utf8');
  const start=app.indexOf('const adminRoleHome =');
  const end=app.indexOf('let adminSession',start);
  let params=new URLSearchParams();
  const canAccess=require('node:vm').runInNewContext(app.slice(start,end)+'adminCanAccessPath;',{currentHashParams:()=>params,adminSession:{}});
  for(const role of Object.keys(MENUS)) {
    for(const link of module.visibleCategories(role).flatMap(entry=>entry.links)) {
      const [route,query]=link.href.split('?');
      params=new URLSearchParams(query);
      assert.ok(canAccess(route,role),`${role} · ${link.title} · ${link.href}`);
    }
  }
});

test('las rutas de cada puesto respetan lo que el servidor le permite',async()=>{
  const app=fs.readFileSync(path.join(__dirname,'../assets/js/app.js'),'utf8');
  const start=app.indexOf('const adminRoleHome =');
  const end=app.indexOf('let adminSession',start);
  let params=new URLSearchParams();
  const session={};
  const canAccess=require('node:vm').runInNewContext(app.slice(start,end)+'adminCanAccessPath;',{currentHashParams:()=>params,adminSession:session});
  for(const route of ['/admin/contratos','/admin/comercial','/admin/fichas','/admin/turismo','/admin/atencion']) {
    assert.ok(canAccess(route,'administracion'),'administracion '+route);
  }
  for(const route of ['/admin/configuracion','/admin/pagos','/admin/caja']) assert.equal(canAccess(route,'administracion'),false,'administracion '+route);
  session.role='administracion';
  params=new URLSearchParams('vista=cobranzas');
  assert.equal(canAccess('/admin/turismo','administracion'),false,'sin cobros no entra a Cobrar de Turismo');
  session.registraCobros=true;
  assert.ok(canAccess('/admin/turismo','administracion'),'con el permiso entra a Cobrar de Turismo');
  delete session.registraCobros;
  params=new URLSearchParams('id=x');
  assert.ok(canAccess('/admin/caja','administracion'),'la cuenta de un pasajero se abre sin pantalla de Caja');
  params=new URLSearchParams();
  session.registraCobros=true;
  assert.ok(canAccess('/admin/caja','administracion'),'con el permiso de cobros entra a Caja');
  assert.equal(canAccess('/admin/configuracion','administracion'),false);
  for(const route of ['/admin/comercial','/admin/configuracion','/admin/pagos','/admin/caja','/admin/operaciones']) {
    assert.ok(canAccess(route,'total'),'total '+route);
  }
  for(const route of ['/admin/caja','/admin/pagos']) assert.equal(canAccess(route,'agencia'),false,'agencia '+route);
  assert.ok(canAccess('/admin/turismo','agencia'));
  assert.equal(canAccess('/admin/configuracion','tesoreria'),false);
  assert.ok(canAccess('/admin/pagos','tesoreria'));
});

test('Registro de contratos cuelga de Contratos solo para la oficina',async()=>{
  const module=await navigation;
  const links=role=>module.visibleCategories(role).find(entry=>entry.label==='Contratos').links.map(link=>link.title);
  for(const role of ['admin','total','tesoreria','atencion','atencion_turismo']) assert.deepEqual(links(role),['Contratos','Registro de contratos'],role);
  assert.deepEqual(links('administracion'),['Contratos','Cargar contratos','Registro de contratos']);
  assert.deepEqual(links('agencia'),['Contratos']);
});

test('todas las páginas cargan la misma versión de cada archivo',()=>{
  const root=path.join(__dirname,'..');
  const pages=['index.html','admin-turismo/index.html',...fs.readdirSync(path.join(root,'admin'),{recursive:true})
    .filter(file=>file.endsWith('index.html')).map(file=>path.join('admin',file))];
  const versions={};
  for(const page of pages) {
    for(const [,asset,version] of fs.readFileSync(path.join(root,page),'utf8').matchAll(/(assets\/[\w./-]+)\?v=([\w-]+)/g)) {
      (versions[asset]||=new Set()).add(version);
    }
  }
  assert.deepEqual(Object.entries(versions).filter(([,found])=>found.size>1).map(([asset,found])=>asset+': '+[...found].join(' / ')),[]);
});

test('las pantallas escondidas marcan la entrada a la que pertenecen',async()=>{
  const module=await navigation;
  const active=(role,route)=>{
    const [target,query]=route.split('?');
    return module.activeDestination(module.visibleCategories(role),target,new URLSearchParams(query))?.category.label;
  };
  const cases=[
    ['admin','/admin/pasajeros','Buscar cliente'],
    ['admin','/admin/atencion?vista=pasajeros&id=x','Buscar cliente'],
    ['admin','/admin/contratos','Contratos'],
    ['admin','/admin/atencion?vista=registro','Contratos'],
    ['admin','/admin/atencion?vista=cuenta-grupal&seccion=liberados','Contratos'],
    ['admin','/admin/atencion?vista=alta','Inscripciones'],
    ['admin','/admin/atencion?vista=fichas','Inscripciones'],
    ['admin','/admin/caja?panel=devoluciones','Caja'],
    ['admin','/admin/caja?unidad=turismo','Caja'],
    ['admin','/admin/atencion?vista=refinanciaciones','Cobranza y mora'],
    ['admin','/admin/atencion?vista=bajas','Cobranza y mora'],
    ['admin','/admin/pagos?informe=cartera','Cobranza y mora'],
    ['admin','/admin/grupos?estado=activo','Productos y colegios'],
    ['admin','/admin/operaciones?seccion=transporte','Salidas'],
    ['admin','/admin/turismo','Turismo'],
    ['admin','/admin-turismo?vista=destinos','Turismo'],
    ['admin','/admin/configuracion?vista=auditoria','Configuración'],
    ['caja','/admin/caja?unidad=turismo&seccion=pagos','Turismo'],
    ['caja','/admin/caja?seccion=rehabilitaciones','Caja'],
    ['admin','/admin?vista=resumen',undefined],
    ['administracion','/admin/contratos','Contratos'],
    ['administracion','/admin/turismo?vista=reservas','Turismo'],
    ['total','/admin/configuracion?vista=auditoria','Actividad']
  ];
  for(const [role,route,label] of cases) assert.equal(active(role,route),label,`${role} ${route}`);
});

test('el buscador de Administración consulta cobros de Turismo solo con el permiso',async()=>{
  const search=fs.readFileSync(path.join(__dirname,'../assets/js/modules/admin-search.js'),'utf8');
  const {searchScopes}=await import('data:text/javascript;base64,'+Buffer.from(search).toString('base64'));
  const titles=(...args)=>searchScopes(...args).map(source=>source.title);
  assert.ok(!titles('administracion','tradicional',false).includes('Cobros de Turismo'));
  assert.ok(titles('administracion','tradicional',true).includes('Cobros de Turismo'));
  assert.ok(titles('caja','tradicional',false).includes('Cobros de Turismo'));
});
