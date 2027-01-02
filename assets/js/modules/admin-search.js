const route=(path,params)=>'#'+path+'?'+new URLSearchParams(params);
const passengerName=row=>[row.apellido,row.nombre].filter(Boolean).join(', ');
const schoolContext=row=>[row.colegio,row.codigo_contrato].filter(Boolean).join(' · ');

const sources={
  pasajeros:{
    title:'Pasajeros', endpoint:'/api/admin/atencion/pasajeros', key:'rows',
    result:row=>[passengerName(row),schoolContext(row),route('/admin/atencion',{vista:'pasajeros',id:row.id,seccion:'resumen'})]
  },
  contratos:{
    title:'Contratos grupales', endpoint:'/api/admin/atencion/contratos/listado', key:'rows',
    result:row=>[row.codigo_contrato,row.colegio,route('/admin/atencion',{vista:'cuenta-grupal',id:row.id})]
  },
  cobranzas:{
    title:'Pasajeros en Caja', endpoint:'/api/admin/caja/pasajeros', key:'pasajeros',
    result:row=>[passengerName(row),schoolContext(row),route('/admin/caja',{id:row.id})]
  },
  oportunidades:{
    title:'Oportunidades comerciales', endpoint:'/api/admin/comercial', key:'rows',
    result:row=>[row.titulo,row.colegio,route('/admin/comercial',{id:row.id})]
  },
  productos:{
    title:'Productos estudiantiles', endpoint:'/api/admin/comercial/productos', key:'rows',
    result:(row,q)=>[row.titulo,row.destino,route('/admin/comercial',{vista:'productos',q})]
  },
  sucursales:{
    title:'Sucursales', endpoint:'/api/admin/configuracion/sucursales', key:'rows',
    result:(row,q)=>[row.nombre,row.localidad,route('/admin/configuracion',{vista:'sucursales',q})]
  },
  salidas:{
    title:'Salidas', endpoint:'/api/admin/academico/salidas', key:'salidas', filters:{estado:'todas'},
    result:row=>[row.nombre,row.titulo,route('/admin/operaciones',{salida:row.id,estado:'todas'})]
  },
  reservas:{
    title:'Reservas', endpoint:'/api/admin/turismo/reservas', key:'rows',
    result:(row,q)=>[row.cliente,row.paquete,route('/admin/turismo',{vista:'reservas',q})]
  },
  consultas:{
    title:'Consultas', endpoint:'/api/admin/turismo/consultas', key:'rows',
    result:(row,q)=>[row.cliente,row.paquete,route('/admin/turismo',{vista:'consultas',q})]
  },
  proveedores:{
    title:'Proveedores', endpoint:'/api/admin/turismo/proveedores', key:'rows',
    result:(row,q)=>[row.nombre,row.servicio,route('/admin/turismo',{vista:'proveedores',q})]
  },
  turismo:{
    title:'Cobros de Turismo', endpoint:'/api/admin/caja/turismo', key:'pagos',
    result:row=>[row.cliente_turismo||row.paquete_turismo,row.referencia,
      route('/admin/caja',{unidad:'turismo',seccion:'ventas',turismoQ:'Movimiento: '+row.id})]
  }
};

const byRole={
  estudiantil:{
    admin:['pasajeros','contratos','oportunidades','productos','salidas','sucursales'],
    atencion:['pasajeros','contratos'],
    vendedor:['oportunidades','productos'],
    caja:['cobranzas'],
    agencia:['cobranzas','salidas'],
    operaciones:['salidas'],
    total:['pasajeros','contratos','oportunidades','productos','salidas','sucursales'],
    tesoreria:['pasajeros','cobranzas','contratos','oportunidades','productos','salidas'],
    administracion:['pasajeros','contratos','oportunidades','productos']
  },
  tradicional:{
    admin:['reservas','consultas','proveedores','turismo','sucursales'],
    agencia:['reservas','consultas','proveedores','turismo'],
    caja:['turismo'],
    total:['reservas','consultas','proveedores','turismo','sucursales'],
    tesoreria:['reservas','consultas','proveedores','turismo'],
    administracion:['reservas','consultas','proveedores','turismo']
  }
};

function text(tag,value) {
  const node=document.createElement(tag);
  node.textContent=value;
  return node;
}

async function load(source,q,signal) {
  const response=await fetch(source.endpoint+'?'+new URLSearchParams({q,...source.filters}),{cache:'no-store',signal});
  if(!response.ok) throw Error('No se pudo consultar '+source.title);
  const payload=await response.json();
  return payload[source.key].slice(0,5).map(row=>source.result(row,q));
}

// Administración consulta cobros de Turismo solo si el servidor se lo habilita.
export function searchScopes(role,unit,registraCobros) {
  return (byRole[unit]?.[role]||[])
    .filter(key=>key!=='turismo'||role!=='administracion'||registraCobros).map(key=>sources[key]);
}

export function openAdminSearch(shell,{role,unit,registraCobros}) {
  const scopes=searchScopes(role,unit,registraCobros);
  const existing=shell.querySelector('[data-admin-search-dialog]');
  if(existing) return existing.showModal();
  const dialog=document.createElement('dialog');
  dialog.dataset.adminSearchDialog='';
  dialog.className='admin-search-dialog';
  dialog.setAttribute('aria-labelledby','admin-search-title');
  dialog.innerHTML=`<div class="admin-search-heading"><h2 id="admin-search-title">Buscar en el panel</h2>
    <button type="button" class="admin-secondary-action" data-close-search>Cerrar</button></div>
    <form class="admin-search-form" role="search"><label>Buscar registros
      <input type="search" name="q" minlength="2" maxlength="100" required autofocus></label>
      <button type="submit" class="admin-action-primary">Buscar</button></form>
    <p data-search-status role="status"></p><div data-search-results></div>`;
  const form=dialog.querySelector('form');
  const status=dialog.querySelector('[data-search-status]');
  const results=dialog.querySelector('[data-search-results]');
  let controller;
  dialog.addEventListener('close',()=>controller?.abort());
  form.elements.q.addEventListener('input',()=>{
    controller?.abort();
    results.replaceChildren();
    status.textContent='';
  });
  dialog.querySelector('[data-close-search]').onclick=()=>dialog.close();
  form.onsubmit=async event=>{
    event.preventDefault();
    const q=form.elements.q.value.trim();
    if(q.length<2) {
      status.textContent='Ingresá al menos dos caracteres.';
      return;
    }
    controller?.abort();
    const search=new AbortController();
    controller=search;
    results.replaceChildren();
    status.textContent='Buscando…';
    const groups=await Promise.allSettled(scopes.map(source=>load(source,q,search.signal)));
    if(search.signal.aborted||!dialog.isConnected) return;
    let count=0;
    groups.forEach((group,index)=>{
      if(group.status!=='fulfilled'||!group.value.length) return;
      const section=document.createElement('section');
      const list=document.createElement('ul');
      section.append(text('h3',scopes[index].title),list);
      for(const [name,context,href] of group.value) {
        const item=document.createElement('li');
        const link=text('a',name);
        link.href=href;
        link.onclick=()=>dialog.close();
        item.append(link);
        if(context) item.append(text('small',context));
        list.append(item);
        count++;
      }
      results.append(section);
    });
    const failed=groups.filter(group=>group.status==='rejected').length;
    status.textContent=failed===groups.length?'No pudimos completar la búsqueda. Volvé a intentar.'
      : (count?`${count} resultados`:'No encontramos resultados')+
        (failed?'. Algunas consultas fallaron.':'.');
  };
  shell.append(dialog);
  dialog.showModal();
}
