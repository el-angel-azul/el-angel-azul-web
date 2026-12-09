const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

const labels = {
  a_confirmar:'A confirmar', disponible:'Disponible', sin_cupo:'Sin cupo', fuera_catalogo:'Fuera de catálogo',
  activo:'Activo', inactivo:'Inactivo', borrador:'Borrador', revision:'En revisión',
  pendiente:'Pendiente', confirmada:'Confirmada', cancelada:'Cancelada', respondida:'Respondida', cerrada:'Cerrada'
};
const modules = {
  inicio: {title:'Turismo Tradicional',path:'/admin/turismo',intro:'Resumen de la operación turística.'},
  salidas: {
    title:'Próximas salidas', path:'/admin/turismo',
    intro:'Consultá las próximas fechas del catálogo y las plazas de cada salida.',
    columns:[['titulo','Paquete'],['destino','Destino'],['fecha_salida','Salida'],['fecha_regreso','Regreso'],
      ['confirmadas','Plazas confirmadas'],['disponibles','Plazas restantes']],
    states:['a_confirmar','disponible','sin_cupo']
  },
  pasajeros: {
    title:'Pasajeros', path:'/admin/turismo',
    intro:'Consultá los pasajeros identificados en las reservas confirmadas. Cargá los nombres desde Reservas.',
    columns:[['nombre','Pasajero'],['paquete','Paquete'],['salida','Salida'],['cliente','Titular de la reserva']],
    states:[]
  },
  destinos: {
    title:'Destinos', path:'/admin/turismo',
    intro:'Consultá los destinos y abrí la disponibilidad de sus paquetes.',
    columns:[['destino','Destino'],['paquetes','Paquetes'],['activos','Paquetes activos']],
    states:[]
  },
  disponibilidad: {
    title:'Disponibilidad', path:'/admin/turismo',
    intro:'Consultá cupos configurados, plazas reservadas y plazas restantes. Los cupos se editan en el catálogo.',
    columns:[['titulo','Paquete'],['destino','Destino'],['cupos','Cupos configurados'],
      ['confirmadas','Plazas confirmadas'],['pendientes','Plazas pendientes'],['disponibles','Plazas restantes']],
    states:['a_confirmar','disponible','sin_cupo','fuera_catalogo']
  },
  contactos: {
    title:'Contactos de colegios',item:'contacto',path:'/admin/comercial',
    intro:'Consultá los referentes por colegio y sus datos de contacto.',
    fields:[['colegio_id','Colegio','school',true],['nombre','Nombre del referente',150,true],['cargo','Cargo',100],
      ['telefono','Teléfono','tel'],['email','Correo','email']],
    columns:[['nombre','Referente'],['colegio','Colegio'],['cargo','Cargo'],['telefono','Teléfono'],['email','Correo']],
    states:['activo','inactivo']
  },
  productos: {
    title:'Productos estudiantiles', item:'producto', path:'/admin/comercial',
    intro:'Consultá y administrá los viajes que usan los contratos y contingentes estudiantiles.',
    fields:[['titulo','Nombre del producto',150,true],['destino','Destino',120,true],
      ['nivel','Nivel',80],['anio','Año','year']],
    columns:[['titulo','Producto'],['destino','Destino'],['nivel','Nivel'],['anio','Año'],['contratos','Contratos']],
    states:['borrador','revision','activo','inactivo']
  },
  consultas: {
    title:'Consultas', item:'consulta', path:'/admin/turismo',
    intro:'Registrá pedidos de información y seguí cuáles siguen pendientes.',
    fields:[['cliente','Cliente',150,true],['telefono','Teléfono','tel',true],
      ['paquete_id','Paquete','package'],['consulta','Consulta','notes',true]],
    columns:[['cliente','Cliente'],['telefono','Teléfono'],['paquete','Paquete'],['consulta','Consulta']],
    states:['pendiente','respondida','cerrada']
  },
  reservas: {
    title:'Reservas', item:'reserva', path:'/admin/turismo',
    intro:'Registrá los pedidos de plazas por paquete y seguí su estado. Los cobros se registran en Caja.',
    fields:[['paquete_id','Paquete','package',true],['cliente','Cliente',150,true],
      ['telefono','Teléfono','tel',true],['plazas','Plazas','count',true],['observaciones','Observaciones','notes']],
    columns:[['cliente','Cliente'],['paquete','Paquete'],['telefono','Teléfono'],['plazas','Plazas']],
    states:['pendiente','confirmada','cancelada']
  },
  sucursales: {
    title:'Sucursales', item:'sucursal', path:'/admin/configuracion',
    intro:'Administrá los domicilios y contactos de las sucursales de la agencia.',
    fields:[['nombre','Nombre',150,true],['localidad','Localidad',100,true],['domicilio','Domicilio',200,true],
      ['telefono','Teléfono','tel'],['email','Correo','email']],
    columns:[['nombre','Sucursal'],['localidad','Localidad'],['domicilio','Domicilio'],['telefono','Teléfono'],['email','Correo']],
    states:['activo','inactivo']
  },
  proveedores: {
    title:'Proveedores', item:'proveedor', path:'/admin/turismo',
    intro:'Mantené los contactos y servicios de los proveedores de Turismo Tradicional.',
    fields:[['nombre','Proveedor',150,true],['servicio','Servicio',100,true],
      ['telefono','Teléfono','tel'],['email','Correo','email'],['observaciones','Observaciones','notes']],
    columns:[['nombre','Proveedor'],['servicio','Servicio'],['telefono','Teléfono'],['email','Correo']],
    states:['activo','inactivo']
  }
};

const option = (value, label, current) => `<option value="${esc(value)}" ${String(current)===String(value)?'selected':''}>${esc(label)}</option>`;

function field([key,label,type,required], row, packages) {
  const value = row?.[key] ?? (key==='plazas'?1:'');
  const attributes = `name="${key}" ${required?'required':''}`;
  let control;
  if (type==='package'||type==='school') {
    const previous = row && value && !packages.some(pack=>pack.id===value) ? [{id:value,titulo:(type==='school'?row.colegio:row.paquete)+' (inactivo)'}] : [];
    control = `<select ${attributes}>${option('',type==='school'?'Elegí un colegio':required?'Elegí un paquete':'Sin paquete definido',value)}${[...previous,...packages].map(pack=>option(pack.id,pack.titulo,value)).join('')}</select>`;
  } else if (type==='notes') {
    control = `<textarea ${attributes} maxlength="1000" rows="3">${esc(value)}</textarea>`;
  } else {
    const rules = {year:'type="number" min="1900" max="2199"',count:'type="number" min="1" max="500"',
      email:'type="email" maxlength="150"',tel:'type="tel" maxlength="60"'};
    control = `<input ${attributes} ${rules[type] || `maxlength="${type}"`} value="${esc(value)}">`;
  }
  return `<label>${label}${control}</label>`;
}

const directoryMounts=new WeakMap();

async function request(url, body, guard) {
  if(guard&&!guard.active()) return null;
  const response = await fetch(url, body ? {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  } : {cache:'no-store'});
  if(guard&&!guard.active()) {void response.body?.cancel().catch(()=>{});return null;}
  if(guard&&response.status===401) {
    void response.body?.cancel().catch(()=>{});
    guard.lost();
    return null;
  }
  const data = await response.json().catch(() => null);
  if(guard&&!guard.active()) return null;
  if (!data && body) throw new Error('No recibimos la confirmación. Volvé a consultar antes de repetir la operación.');
  if (!response.ok || !data) throw new Error(data?.error || 'No pudimos completar la operación.');
  return data;
}

export async function mountBusinessDirectory(root, kind, params) {
  const token={},hash=location.hash;
  directoryMounts.set(root,token);
  let sessionLost=false;
  const active=()=>root.isConnected&&directoryMounts.get(root)===token&&location.hash===hash&&!sessionLost;
  const guard={active,lost:()=>{sessionLost=true;window.dispatchEvent(new Event('eaa-admin-session-lost'));}};
  const callRequest=(url,body)=>request(url,body,guard);
  const report = kind==='reservas' && params.get('informe')==='1';
  const config = report ? {...modules.reservas,title:'Reporte de reservas',
    intro:'Consultá la cantidad de reservas y plazas por paquete y estado.',
    columns:[['paquete','Paquete'],['reservas','Reservas'],['plazas','Plazas']]} : modules[kind];
  const endpoint = '/api'+config.path+'/'+kind;
  const filters = Object.fromEntries(['q','estado','offset','destino','paquete'].filter(key=>params.has(key)).map(key=>[key,params.get(key)]));
  const href = values => '#'+config.path+'?'+new URLSearchParams({vista:kind,...(report?{informe:'1'}:{}),...values});
  const heading = `<header class="at-page-head"><div><h1>${config.title}</h1><p>${config.intro}</p></div></header>`;
  const offset = Number(filters.offset || 0);

  async function load(message='') {
    if(!active()) return;
    root.innerHTML = heading+'<p role="status">Cargando registros…</p>';
    let data;
    try { data = await callRequest(endpoint+'?'+new URLSearchParams({...filters,...(report?{informe:'1'}:{})})); }
    catch (error) {
      if (!active()||!root.isConnected) return;
      root.innerHTML = heading+'<p role="alert"></p><button class="at-button at-secondary" type="button">Volver a consultar</button>';
      root.querySelector('[role=alert]').textContent = error.message;
      root.querySelector('button').onclick = () => load();
      return;
    }
    if (!active()||!root.isConnected||!data) return;
    if(kind==='inicio'){
      const links=[
        ['paquetes','Paquetes activos',''],
        ['consultas','Consultas pendientes','?vista=consultas&estado=pendiente'],
        ['reservas','Reservas pendientes','?vista=reservas&estado=pendiente'],
        ['salidas','Próximas salidas','?vista=salidas']
      ];
      root.innerHTML=heading+`<div class="at-queues">${links.map(([key,label,url])=>
        `<a class="at-queue" href="#/admin/turismo${esc(url)}"><span>${label}</span>
          <span class="at-queue-end"><strong>${esc(data.summary[key])}</strong><span aria-hidden="true">→</span></span></a>`).join('')}</div>
        <nav class="at-actions" aria-label="Accesos de Turismo Tradicional">
          <a class="at-button at-secondary" href="#/admin/turismo?vista=disponibilidad">Disponibilidad</a>
          <a class="at-button at-secondary" href="#/admin/turismo?vista=reservas&amp;informe=1">Reporte de reservas</a>
        </nav>`;
      return;
    }
    const {rows, next, options, canWrite} = data;
    const canCreate = canWrite && (kind!=='reservas' || options.length>0);
    root.innerHTML = heading+`
      <p role="status">${esc(message)}</p>
      <form class="at-search" data-directory-filter>
        <label>${report?'Buscar cliente o teléfono':'Buscar'}<input type="search" name="q" maxlength="100" value="${esc(filters.q)}"></label>
        ${config.states.length?`<label>Estado<select name="estado">${option('','Todos',filters.estado||'')}${config.states.map(state=>option(state,labels[state],filters.estado)).join('')}</select></label>`:''}
        <button class="at-button admin-filter-button" type="submit">Filtrar</button>
        ${canCreate?`<button class="admin-action-primary" type="button" data-directory-create>Crear ${config.item}</button>`:''}
      </form>
      ${canWrite&&kind==='reservas'&&!canCreate?'<p>Activá un paquete en el catálogo antes de crear una reserva.</p>':''}
      ${report&&rows.length?`<p>Totales del filtro: <strong>${data.totalReservas}</strong> reservas y <strong>${data.totalPlazas}</strong> plazas.</p>`:''}
      ${report&&rows.length?`<p>Fecha de corte: ${esc(new Date(data.corte).toLocaleString('es-AR',{timeZone:'America/Argentina/Cordoba'}))}</p>
        <button type="button" class="at-button at-secondary" data-reservation-export>Exportar reservas en CSV</button>
        <button type="button" class="at-button at-secondary" data-reservation-export="xlsx">Exportar reservas a Excel</button>`:''}
      ${kind==='reservas'&&filters.paquete?`<p>Paquete: <strong>${esc(data.packageName||'Sin identificar')}</strong> · <a href="#/admin/turismo?vista=reservas">Ver todas las reservas</a></p>`:''}
      ${kind==='disponibilidad'&&filters.destino?`<p>Destino: <strong>${esc(filters.destino)}</strong> · <a href="#/admin/turismo?vista=disponibilidad">Ver todos los destinos</a></p>`:''}
      ${kind==='disponibilidad'?'<p><a class="at-button at-secondary" href="#/admin/turismo">Abrir catálogo de paquetes</a></p>':''}
      ${kind==='pasajeros'?'<p><a class="at-button at-secondary" href="#/admin/turismo?vista=reservas">Abrir Reservas</a></p>':''}
      <div data-directory-editor></div>
      ${rows.length?`<div class="at-table-scroll" tabindex="0" role="region" aria-label="${config.title}">
        <table><thead><tr>${config.columns.map(([,label])=>`<th scope="col">${label}</th>`).join('')}${config.states.length?'<th scope="col">Estado</th>':''}${canWrite?'<th scope="col">Acciones</th>':''}</tr></thead>
        <tbody>${rows.map(row=>`<tr>${config.columns.map(([key])=>`<td>${kind==='destinos'&&key==='destino'?
          `<a href="#/admin/turismo?${esc(new URLSearchParams({vista:'disponibilidad',destino:row.destino}))}">${esc(row.destino)}</a>`:
          kind==='salidas'&&key==='titulo'?`<a href="#/admin/turismo?vista=reservas&amp;paquete=${esc(row.id)}">${esc(row.titulo)}</a>`:
          kind==='salidas'&&key.startsWith('fecha_')&&row[key]?esc(row[key].split('-').reverse().join('/')):
          (row[key] === '' ? '—' : esc(row[key] ?? '—'))}</td>`).join('')}${config.states.length?`<td>${esc(labels[row.estado])}</td>`:''}
          ${canWrite?`<td>${row.categoria==='mixto'?'<span>Gestionado en Catálogo</span>':`<button type="button" class="at-button at-secondary" data-directory-edit="${esc(row.id)}" aria-label="Editar ${esc(row[config.columns[0][0]])}">Editar</button>`}</td>`:''}</tr>`).join('')}</tbody></table></div>`:'<p>No encontramos registros para esta búsqueda.</p>'}
      <nav aria-label="Páginas de resultados">${offset?`<a class="at-button at-secondary" href="${esc(href({...filters,offset:Math.max(0,offset-40)}))}">Anterior</a>`:''}
      ${next!==null?`<a class="at-button at-secondary" href="${esc(href({...filters,offset:next}))}">Siguiente</a>`:''}</nav>`;
    for(const exportButton of root.querySelectorAll('[data-reservation-export]')) exportButton.onclick=async()=>{
      const status=root.querySelector('[role=status]');
      exportButton.disabled=true;
      status.textContent='Preparando la exportación…';
      try {
        const query=new URLSearchParams({...filters,informe:'1',exportar:'1'});
        const excel=exportButton.dataset.reservationExport==='xlsx'?await import('./report-export.js?v=20261205-excel-diferido'):null;
        if(!active()||!exportButton.isConnected) return;
        if(excel) {
          await excel.requireReportExcel();
          query.set('resumen','1');
        }
        const [result,{csvText,csvFilters,downloadCsv}]=await Promise.all([
          callRequest(endpoint+'?'+query),import('/assets/js/modules/financial-csv.js')
        ]);
        if(!active()||!exportButton.isConnected||!result) return;
        const columns=['Paquete','Destino','Estado','Reservas','Plazas'];
        const rows=result.rows.map(row=>[row.paquete,row.destino,labels[row.estado],row.reservas,row.plazas]);
        if(excel) {
          excel.downloadReport('reporte_reservas',{titulo:'Reporte de reservas',corte:result.corte,
            filtros:Object.entries(result.filtros||{})},[
            {nombre:'Reservas',columnas:columns,filas:rows},
            {nombre:'Destinos',columnas:['Destino','Estado','Reservas','Plazas'],
              filas:result.destinos.map(row=>[row.destino,labels[row.estado],row.reservas,row.plazas])}
          ]);
        } else downloadCsv('reporte-reservas.csv',[
          ['Corte',...columns,'Filtros aplicados'],
          ...rows.map(row=>[result.corte,...row,csvFilters(result.filtros)].map(csvText))
        ]);
        status.textContent='Exportación preparada.';
      } catch(error) {
        if(active()&&exportButton.isConnected) status.textContent=error.message;
      } finally {
        exportButton.disabled=false;
      }
    };
    root.querySelector('[data-directory-filter]').onsubmit = event => {
      event.preventDefault();
      if(!active()) return;
      location.hash = href({...Object.fromEntries(new FormData(event.currentTarget)),
        ...(filters.destino?{destino:filters.destino}:{}),...(filters.paquete?{paquete:filters.paquete}:{})});
    };
    const editor=root.querySelector('[data-directory-editor]');
    function edit(row, trigger) {
      if(!active()) return;
      const id = row?.id || crypto.randomUUID();
      editor.innerHTML = `<form class="admin-pasajeros-form" data-directory-form>
        <fieldset class="admin-payment-fields"><legend>${row?'Editar':'Crear'} ${config.item}</legend>
        ${config.fields.map(def=>field(def,row ?? (kind==='reservas'&&filters.paquete?{paquete_id:filters.paquete,paquete:data.packageName}:null),options)).join('')}
        ${kind==='reservas'?`<label>Pasajeros (un nombre completo por línea)
          <textarea name="pasajeros" rows="4">${esc(row?.pasajeros?.join('\n')||'')}</textarea></label>`:''}
        <label>Estado<select name="estado">${config.states.map(state=>option(state,labels[state],row?.estado || config.states[0])).join('')}</select></label>
        <div><button class="at-button" type="submit">Guardar</button>
        <button class="at-button at-secondary" type="button" data-directory-cancel>Cancelar</button></div>
        </fieldset><p role="alert"></p></form>`;
      const form=editor.querySelector('form');
      const fields=form.querySelector('fieldset');
      form.querySelector('input,select')?.focus();
      form.querySelector('[data-directory-cancel]').onclick=()=>{editor.replaceChildren();trigger.focus();};
      form.onsubmit=async event=>{
        event.preventDefault();
        if (!active()||fields.disabled) return;
        const body={...Object.fromEntries(new FormData(form)),id,...(row?{version:row.version}:{})};
        if(kind==='reservas') body.pasajeros=body.pasajeros.split(/\r?\n/).map(name=>name.trim()).filter(Boolean);
        fields.disabled=true;
        form.querySelector('[role=alert]').textContent='';
        try {
          const result=await callRequest(endpoint,body);
          if (active()&&root.isConnected&&result) await load('Cambios guardados.');
        } catch (error) {
          if (active()&&form.isConnected) form.querySelector('[role=alert]').textContent=error.message;
        } finally {fields.disabled=false;}
      };
    }
    root.querySelector('[data-directory-create]')?.addEventListener('click',event=>edit(null,event.currentTarget));
    for (const button of root.querySelectorAll('[data-directory-edit]')) {
      button.onclick=()=>edit(rows.find(row=>row.id===button.dataset.directoryEdit),button);
    }
  }
  await load();
}
