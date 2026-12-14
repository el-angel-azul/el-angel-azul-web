const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname,'../assets/js/modules/admin-navigation.js'),'utf8');
const navigation = import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));

const OFFICE=['Buscar cliente','Contratos','Inscripciones','Caja'];
const MENUS={
  admin:[...OFFICE,'Cobranza y mora','Precios y colegios','Salidas','Turismo','Configuración'],
  agencia:[...OFFICE,'Turismo'],
  atencion:['Buscar cliente','Contratos','Inscripciones'],
  atencion_turismo:['Buscar cliente','Contratos','Inscripciones','Turismo'],
  caja:['Caja','Turismo'],
  vendedor:['Comercial'],
  operaciones:['Salidas'],
  oficina:[...OFFICE,'Comercial','Turismo'],
  administracion:['Buscar cliente','Contratos','Caja','Cobranza y mora'],
  supervision:[...OFFICE,'Cobranza y mora','Precios y colegios','Salidas','Comercial','Turismo','Actividad']
};

test('cada perfil ve el menú corto de su puesto',async()=>{
  const module=await navigation;
  for(const [role,labels] of Object.entries(MENUS)) {
    assert.deepEqual(module.visibleCategories(role).map(entry=>entry.label),labels,role);
  }
});

test('la primera entrada es el inicio y busca por número de cliente y contrato',async()=>{
  const module=await navigation;
  const start=role=>module.visibleCategories(role)[0].links[0].href;
  for(const role of ['admin','atencion','atencion_turismo','oficina','administracion','supervision']) assert.equal(start(role),'/admin/atencion?vista=pasajeros',role);
  assert.equal(start('agencia'),'/admin/pasajeros');
  assert.equal(start('caja'),'/admin/caja');
});

test('cada perfil puede abrir todos los destinos que muestra su menú',async()=>{
  const module=await navigation;
  const app=fs.readFileSync(path.join(__dirname,'../assets/js/app.js'),'utf8');
  const start=app.indexOf('const adminRoleHome =');
  const end=app.indexOf('let adminSession',start);
  let params=new URLSearchParams();
  const canAccess=require('node:vm').runInNewContext(app.slice(start,end)+'adminCanAccessPath;',{currentHashParams:()=>params});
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
  const canAccess=require('node:vm').runInNewContext(app.slice(start,end)+'adminCanAccessPath;',{currentHashParams:()=>new URLSearchParams()});
  assert.ok(canAccess('/admin/contratos','oficina'),'oficina carga contratos');
  assert.equal(canAccess('/admin/configuracion','oficina'),false);
  assert.equal(canAccess('/admin/pagos','oficina'),false,'Oficina cobra solo desde Caja');
  for(const route of ['/admin/comercial','/admin/configuracion','/admin/fichas','/admin/contratos','/admin/turismo','/admin/operaciones']) {
    assert.equal(canAccess(route,'administracion'),false,'administracion '+route);
    assert.equal(canAccess(route,'supervision'),true,'supervision '+route);
  }
});

test('Registro de contratos cuelga de Contratos solo para la oficina',async()=>{
  const module=await navigation;
  const links=role=>module.visibleCategories(role).find(entry=>entry.label==='Contratos').links.map(link=>link.title);
  for(const role of ['admin','supervision','administracion','atencion','atencion_turismo']) assert.deepEqual(links(role),['Contratos','Registro de contratos'],role);
  assert.deepEqual(links('oficina'),['Contratos','Cargar contratos','Registro de contratos']);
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
    ['admin','/admin/grupos?estado=activo','Precios y colegios'],
    ['admin','/admin/operaciones?seccion=transporte','Salidas'],
    ['admin','/admin/turismo','Turismo'],
    ['admin','/admin-turismo?vista=destinos','Turismo'],
    ['admin','/admin/configuracion?vista=auditoria','Configuración'],
    ['caja','/admin/caja?unidad=turismo&seccion=pagos','Turismo'],
    ['caja','/admin/caja?seccion=rehabilitaciones','Caja'],
    ['admin','/admin?vista=resumen',undefined],
    ['oficina','/admin/contratos','Contratos'],
    ['oficina','/admin/turismo?vista=reservas','Turismo'],
    ['oficina','/admin/caja?unidad=turismo','Turismo'],
    ['supervision','/admin/configuracion?vista=auditoria','Actividad']
  ];
  for(const [role,route,label] of cases) assert.equal(active(role,route),label,`${role} ${route}`);
});
