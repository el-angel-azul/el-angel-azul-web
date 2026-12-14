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
  operaciones:['Salidas']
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
  for(const role of ['admin','atencion','atencion_turismo']) assert.equal(start(role),'/admin/atencion?vista=pasajeros',role);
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

test('Registro de contratos cuelga de Contratos solo para la oficina',async()=>{
  const module=await navigation;
  const links=role=>module.visibleCategories(role).find(entry=>entry.label==='Contratos').links.map(link=>link.title);
  for(const role of ['admin','atencion','atencion_turismo']) assert.deepEqual(links(role),['Contratos','Registro de contratos'],role);
  assert.deepEqual(links('agencia'),['Contratos']);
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
    ['admin','/admin?vista=resumen',undefined]
  ];
  for(const [role,route,label] of cases) assert.equal(active(role,route),label,`${role} ${route}`);
});
