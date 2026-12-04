// El plan pide que cada opción del menú abra una función real con permisos comprobados y que
// ocultar una opción no reemplace el control al abrir su dirección (plan maestro, p. 23).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const appSource=fs.readFileSync(path.join(__dirname,'../assets/js/app.js'),'utf8');
const start=appSource.indexOf('const adminRoleHome =');
const canAccess=vm.runInNewContext(appSource.slice(start,appSource.indexOf('let adminSession',start))+'adminCanAccessPath;');
const roles=['admin','agencia','atencion','caja','operaciones','vendedor'];
const route=href=>href.split('?')[0];

test('cada opción visible del menú abre una pantalla que el perfil puede ver',async()=>{
  const {visibleCategories}=await import('../assets/js/modules/admin-navigation.js');
  for (const role of roles) for (const unit of ['estudiantil','tradicional'])
    for (const {links} of visibleCategories(unit,role)) for (const link of links.filter(link=>link.href))
      assert.ok(canAccess(route(link.href),role),`${role} ve «${link.title}» (${unit}) pero no puede abrir ${link.href}`);
});

test('una opción oculta no se abre escribiendo su dirección, salvo módulos que el servidor acota',async()=>{
  const {navigation,configuration,visibleCategories}=await import('../assets/js/modules/admin-navigation.js');
  // Mismo módulo que el perfil ya abre; la vista restringida la filtra el servidor por sesión.
  const scopedByServer={vendedor:['/admin/comercial'],atencion:['/admin/atencion'],caja:['/admin/caja'],operaciones:['/admin/operaciones']};
  for (const role of roles) {
    const visible=new Set(['estudiantil','tradicional'].flatMap(unit=>visibleCategories(unit,role))
      .flatMap(({links})=>links).filter(link=>link.href).map(link=>route(link.href)));
    const hidden=[...navigation.estudiantil,...navigation.tradicional,configuration].flatMap(([,, ,items])=>items)
      .filter(([,href,allowed,alternate])=>href&&!allowed.includes(role)&&!(alternate&&['atencion','caja'].includes(role)))
      .map(([title,href])=>[title,route(href)]).filter(([,target])=>!visible.has(target));
    for (const [title,target] of hidden)
      assert.ok(!canAccess(target,role)||scopedByServer[role]?.includes(target),`${role} no ve «${title}» pero puede abrir ${target}`);
  }
});
