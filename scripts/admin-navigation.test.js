const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname,'../assets/js/modules/admin-navigation.js'),'utf8');
const navigation = import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));

const linksFor = (module,unit,role) => module.visibleCategories(unit,role).flatMap(category=>category.links);

test('Atención conserva sus accesos alternativos y excluye los módulos de Caja y Turismo',async()=>{
  const module = await navigation;
  assert.deepEqual(module.availableUnits('atencion'),['estudiantil']);
  const links = linksFor(module,'estudiantil','atencion');
  assert.equal(links.find(link=>link.title==='Pasajeros').href,'/admin/atencion?vista=pasajeros');
  assert.equal(links.find(link=>link.title==='Fichas de adhesión').href,'/admin/atencion?vista=fichas');
  assert.ok(links.every(link=>link.href.startsWith('/admin/atencion?')));
  assert.deepEqual(linksFor(module,'tradicional','atencion'),[]);
});

test('Caja usa únicamente sus rutas de cobro y conserva ambas unidades de negocio',async()=>{
  const module = await navigation;
  assert.deepEqual(module.availableUnits('caja'),['estudiantil','tradicional']);
  for (const unit of module.availableUnits('caja')) {
    const categories = module.visibleCategories(unit,'caja');
    const links = categories.flatMap(category=>category.links);
    assert.ok(links.every(link=>link.href.startsWith('/admin/caja')),unit);
    assert.equal(links.some(link=>['Pasajeros','Fichas de adhesión'].includes(link.title)),false,unit);
  }
  assert.equal(linksFor(module,'estudiantil','caja').find(link=>link.title==='Cobranzas').href,'/admin/caja?seccion=cobranzas');
  const traditional = linksFor(module,'tradicional','caja');
  for(const section of ['clientes','ventas','pagos','reportes']) {
    assert.ok(traditional.some(link=>link.href==='/admin/caja?unidad=turismo&seccion='+section),section);
  }
});

test('Administración y Agencia conservan las páginas existentes de pasajeros y fichas',async()=>{
  const module = await navigation;
  for (const role of ['admin','agencia']) {
    const links=linksFor(module,'estudiantil',role);
    assert.equal(links.find(link=>link.title==='Pasajeros').href,'/admin/pasajeros');
    assert.equal(links.find(link=>link.title==='Fichas de adhesión').href,'/admin/fichas');
    const categories=module.visibleCategories('estudiantil',role);
    assert.equal(categories.some(category=>category.id==='configuracion'),role==='admin');
  }
});

test('cada perfil puede abrir todos los destinos que muestra su menú',async()=>{
  const module=await navigation;
  const app=fs.readFileSync(path.join(__dirname,'../assets/js/app.js'),'utf8');
  const start=app.indexOf('const adminRoleHome =');
  const end=app.indexOf('let adminSession',start);
  const canAccess=require('node:vm').runInNewContext(app.slice(start,end)+'adminCanAccessPath;');
  for(const role of ['admin','agencia','atencion','caja','vendedor','operaciones']) {
    for(const unit of module.availableUnits(role)) {
      for(const item of linksFor(module,unit,role)) {
        if(!item.href) continue;
        const route=item.href.split('?')[0];
        assert.ok(canAccess(route,role),`${role} · ${unit} · ${item.title} · ${item.href}`);
      }
    }
  }
});
