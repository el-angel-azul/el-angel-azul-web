// Organización operativa. Los borradores privados viven solo en esta sesión.
(() => {
  const fresh = () => ({ tab: 'promociones', selected: {}, drafts: {}, data: null, controlQuery: '', controlPending: '' });
  let state = fresh();
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
  const title = { promociones: 'Promociones', contingentes: 'Salidas', grupos: 'Vincular grupos', pasajeros: 'Asignar pasajeros', control: 'Control previo a la salida' };
  const option = (id, name, selected) => `<option value="${escape(id)}" ${id === selected ? 'selected' : ''}>${escape(name)}</option>`;
  const label = (text, content) => `<label>${text}${content}</label>`;
  const select = (name, rows, selected, empty = 'Elegí una opción', ariaLabel = '') => `<select name="${name}"${ariaLabel ? ` aria-label="${escape(ariaLabel)}"` : ''}>${option('', empty, selected)}${rows.map(row => option(row.id, row.label, selected)).join('')}</select>`;
  const input = (name, value, attrs = '') => `<input name="${name}" value="${escape(value)}" ${attrs}>`;
  async function request(path = '', body) {
    let response;
    const unconfirmed = 'No recibimos la confirmación. Conservamos los campos: volvé a consultar antes de guardar otra vez.';
    try { response = await fetch('/api/admin/academico' + path, { credentials: 'same-origin', cache: 'no-store', ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) }); }
    catch (_) { throw Error(unconfirmed); }
    const data = await response.json().catch(() => null);
    if (response.status === 401) { state = fresh(); window.dispatchEvent(new Event('eaa-admin-session-lost')); }
    if (!data && body) throw Error(unconfirmed);
    if (!response.ok || !data?.ok) throw Error(data?.error || 'No pudimos consultar la organización del viaje.');
    return data;
  }
  const schoolName = id => state.data.colegios.find(row => row.id === id)?.nombre || 'Colegio por confirmar';
  const tripName = id => { const row = state.data.viajes.find(row => row.id === id); return row ? `${row.titulo || row.destino} · ${row.nivel}` : 'Viaje por confirmar'; };
  const groupName = row => `${schoolName(row.colegio_id)} · ${row.curso} ${row.division || ''} · ${tripName(row.viaje_id)}`;
  const normalized = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function schoolOptions(value, query = '') {
    const rows = state.data.colegios.filter(row => (row.activo || row.id === value.colegioId) && normalized([row.nombre, row.localidad, row.provincia].join(' ')).includes(normalized(query)));
    const limited = rows.slice(0, 80);
    const selected = state.data.colegios.find(row => row.id === value.colegioId);
    if (selected && !limited.some(row => row.id === selected.id)) limited.unshift(selected);
    return { rows: limited.map(row => ({ id: row.id, label: [row.nombre, row.localidad, row.provincia].filter(Boolean).join(' · ') })), count: rows.length };
  }
  function draft(type, id) {
    const key = type + ':' + id;
    if (state.drafts[key]) return state.drafts[key];
    const row = state.data[type].find(row => row.id === id);
    let value;
    if (type === 'promociones') value = row ? { id, version: row._version, colegioId: row.colegio_id, nivel: row.nivel, anioEgreso: row.anio_egreso, nombre: row.nombre, activo: row.activo, observaciones: row.observaciones } : { id: crypto.randomUUID(), version: null, colegioId: '', nivel: '', anioEgreso: '', nombre: '', activo: true, observaciones: '' };
    if (type === 'contingentes') value = row ? { id, version: row._version, viajeId: row.viaje_id, fechaSalida: row.fecha_salida || '', fechaRegreso: row.fecha_regreso || '', capacidad: row.capacidad ?? '', nombre: row.nombre, activo: row.activo, observaciones: row.observaciones } : { id: crypto.randomUUID(), version: null, viajeId: '', fechaSalida: '', fechaRegreso: '', capacidad: '', nombre: '', activo: true, observaciones: '' };
    if (type === 'grupos' && row) value = { version: row._version, promocionId: row.promocion_id || '', contingentes: [...row.contingentes] };
    if (type === 'pasajeros' && row) value = { version: row._version, contingenteId: row.contingente_id || '' };
    if (value) state.drafts[key] = value;
    return value;
  }
  function fields(type, id, value) {
    const data = state.data;
    if (type === 'promociones') return `${label('Buscar colegio por nombre o localidad', input('busquedaColegio', '', 'type="search" autocomplete="off"'))}${label('Colegio', select('colegioId', schoolOptions(value).rows, value.colegioId))}<p data-academic-school-count>${schoolOptions(value).count > 80 ? 'Mostramos hasta 80 opciones. Buscá el colegio para acotar la lista.' : ''}</p>${label('Nivel', select('nivel', ['Primaria', 'Secundaria'].map(id => ({ id, label: id })), value.nivel))}${label('Año de egreso', input('anioEgreso', value.anioEgreso, 'type="number" min="1900" max="9999" required'))}`;
    if (type === 'contingentes') return `${label('Viaje', select('viajeId', data.viajes.map(row => ({ id: row.id, label: tripName(row.id) })), value.viajeId))}${label('Salida · opcional', input('fechaSalida', value.fechaSalida, 'type="date"'))}${label('Regreso · opcional', input('fechaRegreso', value.fechaRegreso, 'type="date"'))}${label('Capacidad de pasajeros · opcional', input('capacidad', value.capacidad, 'type="number" min="1" max="100000" step="1"'))}`;
    if (type === 'grupos') {
      const group = data.grupos.find(row => row.id === id);
      const promotions = data.promociones.filter(row => row.colegio_id === group.colegio_id && row.nivel.toLowerCase() === String(group.nivel).toLowerCase() && (row.activo || row.id === value.promocionId));
      const departures = data.contingentes.filter(row => row.viaje_id === group.viaje_id && (row.cerrado_at ? group.contingentes.includes(row.id) : row.activo || value.contingentes.includes(row.id)));
      return `<p class="academic-context">${escape(groupName(group))}</p>${label('Promoción del colegio', select('promocionId', promotions.map(row => ({ id: row.id, label: `${row.nombre} · ${row.anio_egreso}${row.activo ? '' : ' · Inactiva'}` })), value.promocionId, 'Sin promoción asignada'))}<fieldset class="academic-departures"><legend>Salidas habilitadas para este grupo</legend><p>Podés compartir una salida con otros grupos del mismo viaje. Después asigná cada pasajero.</p>${departures.length ? departures.map(row => `<label><input type="checkbox" name="contingentes" value="${escape(row.id)}" ${row.cerrado_at || value.contingentes.includes(row.id) ? 'checked' : ''} ${row.cerrado_at ? 'disabled' : ''}>${escape(row.nombre)}${row.fecha_salida ? ' · ' + escape(row.fecha_salida) : ' · Fecha por confirmar'}${row.cerrado_at ? ' · Cerrada' : row.activo ? '' : ' · Inactiva'}</label>`).join('') : '<p>Todavía no hay salidas para este viaje. Creá una en Salidas.</p>'}</fieldset>`;
    }
    const passenger = data.pasajeros.find(row => row.id === id);
    const group = data.grupos.find(row => row.id === passenger.grupo_id);
    const departures = data.contingentes.filter(row => group?.contingentes.includes(row.id) && (row.activo || row.id === value.contingenteId));
    return `<p class="academic-context">${escape(group ? groupName(group) : 'Este pasajero todavía no tiene un grupo vinculado.')}</p>${label('Salida del pasajero', select('contingenteId', departures.map(row => ({ id: row.id, label: `${row.nombre}${row.fecha_salida ? ' · ' + row.fecha_salida : ' · Fecha por confirmar'}${row.activo ? '' : ' · Inactiva'}` })), value.contingenteId, 'Sin salida asignada'))}<p>La asignación conserva su curso, contrato, plan y cuenta. Las opciones corresponden únicamente a su grupo y viaje.</p>`;
  }
  function read(form, value) {
    for (const name of ['colegioId', 'nivel', 'anioEgreso', 'nombre', 'observaciones', 'viajeId', 'fechaSalida', 'fechaRegreso', 'promocionId', 'contingenteId']) if (form.elements.namedItem(name)) value[name] = form.elements.namedItem(name).value;
    const capacity=form.elements.namedItem('capacidad');
    if (capacity) value.capacidad=capacity.value===''?null:capacity.valueAsNumber;
    if (form.elements.namedItem('activo')) value.activo = form.elements.activo.checked;
    if (state.tab === 'grupos') value.contingentes = [...form.querySelectorAll('[name="contingentes"]:checked')].map(node => node.value);
  }
  const tabs = type => `<nav class="academic-tabs" aria-label="Organización del viaje">${Object.entries(title).map(([key,name])=>
    `<button type="button" data-academic-tab="${key}" aria-pressed="${key===type}">${name}</button>`).join('')}</nav>`;
  function bindTabs(root) {
    root.querySelectorAll('[data-academic-tab]').forEach(button=>button.onclick=()=>{state.tab=button.dataset.academicTab;render(root);});
  }

  function calendarDate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
    return match ? `<time datetime="${match[0]}">${match[3]}/${match[2]}/${match[1]}</time>` : escape(value || "Por confirmar");
  }

  const operationsRoute='#/admin/operaciones';
  function operationsLink(filters,extra={}) {
    const query=new URLSearchParams(filters);
    if (extra.seccion==='logistica' && query.has('seccion')) query.set('origen',query.get('seccion'));
    for (const [key,value] of Object.entries(extra)) query.set(key,value);
    return query.size?operationsRoute+'?'+query:operationsRoute;
  }

  function renderControl(root, standaloneId = null, calendarFilters = null, initialPending = '', canClose = false, canAuthorize = false) {
    const financial = {sin_cuenta:'Sin cuenta confirmada',
      no_activo:'Inscripción sin activar',suspendido:'Suspendido por mora',pendiente_rehabilitacion:'Pendiente de rehabilitación por Caja',
      al_dia:'Cuotas al día',cuotas_vencidas:'Cuotas vencidas sin suspensión'};
    const control = {bloqueado:'Bloqueado',requiere_revision:'Requiere revisión',sin_bloqueo_registrado:'Sin bloqueo registrado'};
    const documentary = {completa:'Completa',pendiente:'Pendiente',rechazada:'Rechazada'};
    const medical = {cargada:'Cargada',pendiente:'Pendiente',observada:'Observada'};
    const requirements = {dni_frente:'DNI frente',dni_dorso:'DNI dorso',ficha_medica:'Ficha médica adjunta',
      autorizacion:'Autorización',comprobante_pago:'Comprobante de transferencia',otro:'Otro documento'};
    const controlReasons = {
      salida_inactiva:'Salida inactiva',pasajero_baja:'Pasajero dado de baja',inscripcion_inactiva:'Inscripción sin activar',
      caja:'Debe resolverlo Caja',sin_fecha:'Falta fecha de salida',cuenta:'Revisar la cuenta con Administración',
      // Ya no se generan: quedan para leer las listas autorizadas antes de la suspensión desde el 16.
      sin_regla_mora:'Administración debe configurar la regla de mora',
      calendario_mora_incompleto:'Administración debe completar el calendario de feriados',
      ficha_medica:'Revisar la ficha médica',documentacion:'Revisar la documentación'
    };
    function bindAuthorizedList(details,id) {
      const panel=details.querySelector('[data-authorized-list]');
      const path='/contingentes/'+encodeURIComponent(id)+'/lista';
      const renderRows=rows=>'<ul>'+rows.map(row=>`<li>${escape([row.apellido,row.nombre].filter(Boolean).join(', '))}
        · ${escape(control[row.control])}${row.motivos_control.length?`: ${escape(row.motivos_control.map(reason=>controlReasons[reason]).filter(Boolean).join(', '))}`:''}</li>`).join('')+'</ul>';
      let loaded=false;
      async function refresh(notice='') {
        panel.innerHTML='<p role="status">Consultando la lista…</p>';
        try {
          const data=await request(path);
          if(!panel.isConnected) return;
          const saved=data.autorizacion;
          const pending=data.actual.filter(row=>row.control!=='sin_bloqueo_registrado').length;
          panel.innerHTML=`<p role="status">${escape(notice)}</p>
            ${saved?`<p><strong>Revisión ${saved.revision} autorizada</strong> · ${escape(saved.actor)}
              · ${escape(new Date(saved.creada_en).toLocaleString('es-AR',{timeZone:'America/Argentina/Cordoba'}))}
              · ${saved.pasajeros.length} pasajeros · ${saved.pendientes} con pendientes
              ${data.vigente===false?' · Lista desactualizada':''}</p>
              ${saved.observaciones?`<p>${escape(saved.observaciones)}</p>`:''}
              <button type="button" data-export-authorized-list>Descargar revisión autorizada en CSV</button><p role="status" data-export-authorized-status></p>
              <details><summary>Ver pasajeros de la revisión autorizada</summary>${renderRows(saved.pasajeros)}</details>`
              :'<p>Todavía no se autorizó una lista.</p>'}
            ${data.salida.activo&&data.actual.length?`<h4>Lista actual</h4><p>${data.actual.length} pasajeros activos · ${pending} con pendientes</p>
              ${renderRows(data.actual)}
              ${canAuthorize?`<form data-authorize-list>
                <p>${saved?'Volver a autorizar la lista actual':'Autorizar la lista actual'}</p>
                <label>Observación${pending?' obligatoria':''}<textarea name="observaciones" rows="2" maxlength="2000"
                  ${pending?'required minlength="3"':''}></textarea></label>
                <label><input type="checkbox" name="confirmada" required> ${data.actual.length===1?'Revisé el pasajero y sus pendientes.':`Revisé los ${data.actual.length} pasajeros y los pendientes.`}</label>
                <button type="submit">Autorizar lista revisada</button><p role="alert"></p>
              </form>`:''}`:''}
            <button type="button" data-list-refresh>Actualizar lista</button>`;
          panel.querySelector('[data-list-refresh]').onclick=()=>refresh();
          const exportButton=panel.querySelector('[data-export-authorized-list]');
          if(exportButton) exportButton.onclick=async()=>{
            const status=panel.querySelector('[data-export-authorized-status]');
            exportButton.disabled=true;
            try {
              const [snapshot,csv]=await Promise.all([
                request(path+'?exportarRevision='+saved.revision),import('/assets/js/modules/financial-csv.js')
              ]);
              if(!exportButton.isConnected) return;
              csv.downloadCsv(`lista-autorizada-${id}-rev-${saved.revision}.csv`,[
                ['Salida','Revisión','Pasajero','Control de salida','Motivos'],
                ...snapshot.autorizacion.pasajeros.map(row=>[snapshot.salida.nombre,saved.revision,
                  [row.nombre,row.apellido].filter(Boolean).join(' '),control[row.control],
                  row.motivos_control.map(reason=>controlReasons[reason]).filter(Boolean).join(' · ')
                ].map(csv.csvText))
              ]);
              show(status,'Revisión descargada.');
            } catch(error) { if(exportButton.isConnected) show(status,error); }
            finally { exportButton.disabled=false; }
          };
          const form=panel.querySelector('[data-authorize-list]');
          if(!form) return;
          let attempt;
          form.onsubmit=async event=>{
            event.preventDefault();
            const button=form.querySelector('button');
            const observaciones=form.elements.observaciones.value.trim();
            if(attempt?.observaciones!==observaciones) attempt={id:crypto.randomUUID(),observaciones};
            button.disabled=true;
            try {
              await request(path,{...attempt,confirmada:form.elements.confirmada.checked,
                revision:saved?.revision??0,huella:data.huella});
              await refresh('Autorización guardada.');
            } catch(error) {
              if(form.isConnected) show(form.querySelector('[role=alert]'),error);
            } finally {
              button.disabled=false;
            }
          };
        } catch(error) {
          if(!panel.isConnected) return;
          panel.innerHTML='<p role="alert"></p><button type="button">Volver a consultar la lista</button>';
          show(panel.querySelector('p'),error);
          panel.querySelector('button').onclick=()=>refresh();
        }
      }
      details.ontoggle=()=>{
        if(details.open&&!loaded) {
          loaded=true;
          void refresh();
        }
      };
    }
    const formatMoney = cents => cents===null ? '—' : (Number(cents)/100).toLocaleString('es-AR',{style:'currency',currency:'ARS'});
    const choices = standaloneId ? [] : state.data.contingentes.map(row=>({id:row.id,label:`${row.nombre} · ${row.fecha_salida || 'Sin fecha'}${row.activo?'':' · Inactiva'}`}));
    root.innerHTML = `${standaloneId?`<nav class="academic-tabs" aria-label="Vista de la salida"><a href="${escape(operationsLink(calendarFilters))}">Volver a salidas</a>
      <a href="${escape(operationsLink(calendarFilters,{salida:standaloneId,seccion:'logistica'}))}">Ficha logística</a></nav>`:`<h2>Promociones y salidas</h2>${tabs('control')}`}
      ${standaloneId?'<h1>Control previo a la salida</h1>':'<h3>Control previo a la salida</h3>'}<p>Consultá a los pasajeros asignados y revisá su situación actual antes de viajar.</p>
      <details><summary>Cómo interpretar el control de salida</summary><ul>
        <li><strong>Bloqueado.</strong> Hay un impedimento para viajar. Si el motivo indica Caja, la rehabilitación se hace desde ese sector.</li>
        <li><strong>Requiere revisión.</strong> Verificá los datos o documentos que indica la fila antes de la salida.</li>
        <li><strong>Sin bloqueo registrado.</strong> Los controles del sistema no detectaron impedimentos.</li>
      </ul></details>
      <form data-departure-control class="academic-toolbar">
        ${standaloneId?'':label('Contingente',select('contingente',choices,state.selected.control || '','Elegí una salida'))}
        ${label('Buscar pasajero',input('q',standaloneId?'':state.controlQuery,'type="search" maxlength="100" placeholder="Nombre, DNI, colegio o contrato"'))}
        ${label('Documentación',select('pendiente',[{id:'medica',label:'Ficha médica para revisar'},{id:'general',label:'Estado general incompleto'},{id:'previa',label:'Pendientes antes de salir'}],
          standaloneId?initialPending:state.controlPending,'Todos los estados'))}
        <button type="submit">Consultar</button>
      </form><section data-departure-result aria-live="polite"></section>`;
    bindTabs(root);
    const form = root.querySelector('[data-departure-control]');
    const result = root.querySelector('[data-departure-result]');
    let ticket = 0;
    async function load(offset=0) {
      const current = ++ticket;
      const id = standaloneId || form.elements.contingente.value;
      const search = form.elements.q.value;
      const pending = form.elements.pendiente.value;
      if (!standaloneId) {
        state.selected.control = id;
        state.controlQuery = search;
        state.controlPending = pending;
      }
      if (!id) { result.innerHTML = '<p>Elegí un contingente para revisar sus pasajeros.</p>'; return; }
      result.innerHTML = '<p role="status">Consultando el estado de la salida…</p>';
      try {
        const query = new URLSearchParams({q:search,pendiente:pending,offset});
        const data = await request('/contingentes/'+encodeURIComponent(id)+'/control?'+query);
        if (current!==ticket || !result.isConnected) return;
        result.innerHTML = `<p>${escape(data.salida.titulo)} · ${escape(data.salida.nombre)} · ${escape(data.salida.fecha_salida || 'Fecha por confirmar')}${data.salida.cerrado_at?' · Viaje cerrado':data.salida.activo?'':' · Salida inactiva'}</p>
          ${standaloneId?'<details data-departure-list><summary>Lista autorizada de salida</summary><div data-authorized-list></div></details>':''}
          ${canClose && data.salida.puede_cerrar ? '<form data-close-trip><label><input type="checkbox" required> Confirmo que el viaje terminó</label><button type="submit">Cerrar viaje</button><p role="alert"></p></form>' : ''}
          ${data.pasajeros.length ? '<button type="button" data-export-departure>Descargar listado operativo en CSV</button><p data-export-departure-message role="status"></p>' : ''}
          ${data.pasajeros.length ? `<div class="admin-pasajeros-table-wrap" tabindex="0" role="region" aria-label="Pasajeros asignados"><table class="admin-pasajeros-table">
            <caption>Pasajeros asignados</caption><thead><tr><th>Pasajero</th><th>Finanzas</th><th>Documentación</th><th>Control de salida</th></tr></thead>
            <tbody>${data.pasajeros.map(row=>`<tr>
              <td><strong>${escape([row.nombre,row.apellido].filter(Boolean).join(' '))}</strong>
                <span>${escape([row.colegio,[row.curso,row.division].filter(Boolean).join(' '),row.codigo_contrato].filter(Boolean).join(' · '))}</span></td>
              <td><strong>${escape(financial[row.estado_financiero])}</strong>${row.saldo_centavos===null?'':`<span>Saldo: ${formatMoney(row.saldo_centavos)}</span>`}
                ${Number(row.vencido_centavos)>0?`<span>Cuotas vencidas: ${formatMoney(row.vencido_centavos)}</span>`:''}</td>
              <td><span>General: ${escape(documentary[row.documentacion_estado] || 'Por revisar')}</span>
                <span>Ficha médica: ${escape(medical[row.ficha_medica_estado] || 'Por revisar')}</span>
                ${row.requisitos.length ? `<details><summary>Requisitos del contrato</summary>
                  <ul>${row.requisitos.map(item=>`<li>${escape(requirements[item.tipo] || item.tipo)} · ${escape(item.estado)}</li>`).join('')}</ul></details>`:''}</td>
              <td><strong>${escape(control[row.control])}</strong>
                ${(row.motivos_control||[]).filter(reason=>controlReasons[reason]).map(reason=>`<span>${escape(controlReasons[reason])}</span>`).join('')}</td>
            </tr>`).join('')}</tbody></table></div>` : '<p>No hay pasajeros asignados que coincidan con la búsqueda.</p>'}
          ${offset ? '<button type="button" data-departure-prev>Anterior</button>' : ''}
          ${data.siguiente!==null ? '<button type="button" data-departure-next>Siguiente</button>' : ''}`;
        const exportButton=result.querySelector('[data-export-departure]');
        if(exportButton) exportButton.onclick=async()=>{
          const message=result.querySelector('[data-export-departure-message]');
          exportButton.disabled=true;
          show(message,'Preparando listado…');
          try {
            const filters=new URLSearchParams({q:search,pendiente:pending,exportar:'1'});
            const [list,csv]=await Promise.all([
              request('/contingentes/'+encodeURIComponent(id)+'/control?'+filters),
              import('/assets/js/modules/financial-csv.js')
            ]);
            if(current!==ticket||!exportButton.isConnected)return;
            csv.downloadCsv('listado-operativo-'+id+'.csv',[
              ['Salida','Pasajero','Colegio','Curso','División','Contrato','Documentación general','Estado de ficha médica','Control de salida','Motivos'],
              ...list.pasajeros.map(row=>[
                list.salida.nombre,[row.nombre,row.apellido].filter(Boolean).join(' '),row.colegio,
                row.curso,row.division,row.codigo_contrato,documentary[row.documentacion_estado],
                medical[row.ficha_medica_estado],control[row.control],
                (row.motivos_control||[]).map(reason=>controlReasons[reason]).filter(Boolean).join(' · ')
              ].map(csv.csvText))
            ]);
            show(message,'Listado descargado.');
          } catch(error){if(exportButton.isConnected)show(message,error);}
          finally {exportButton.disabled=false;}
        };
        const listDetails=result.querySelector('[data-departure-list]');
        if(listDetails) bindAuthorizedList(listDetails,id);
        const closeForm = result.querySelector('[data-close-trip]');
        if (closeForm) closeForm.onsubmit = async event => {
          event.preventDefault();
          const button = closeForm.querySelector('button');
          button.disabled = true;
          try {
            await request('/contingentes/'+encodeURIComponent(id)+'/cierre',{confirmado:true});
            await load(offset);
          } catch(error) {
            closeForm.querySelector('[role="alert"]').textContent = error instanceof TypeError
              ? 'No recibimos la confirmación del cierre. Podés reintentar.'
              : error.message;
          } finally { button.disabled = false; }
        };
        result.querySelector('[data-departure-prev]')?.addEventListener('click',()=>load(offset-20));
        result.querySelector('[data-departure-next]')?.addEventListener('click',()=>load(data.siguiente));
      } catch (error) {
        if (current===ticket && result.isConnected) show(result.querySelector('p'),error);
      }
    }
    form.onsubmit = event=>{event.preventDefault();void load();};
    if (!standaloneId) form.elements.contingente.onchange = ()=>{void load();};
    void load();
  }

  function render(root, notice = '') {
    if (!root.isConnected) return;
    if (state.tab==='control') { renderControl(root); return; }
    const type = state.tab, collection = state.data[type], creating = ['promociones', 'contingentes'].includes(type);
    const id = state.selected[type] || '', value = draft(type, id);
    root.innerHTML = `<h2>Promociones y salidas</h2><p>Separá la pertenencia al colegio de la salida en la que viaja cada pasajero.</p>${tabs(type)}<div class="academic-toolbar">${label(creating ? 'Crear o editar' : title[type], select('registro', collection.map(row => ({ id: row.id, label: type === 'grupos' ? groupName(row) : type === 'pasajeros' ? `${row.apellido} ${row.nombre} · ${groupName(state.data.grupos.find(group => group.id === row.grupo_id) || {})}` : type === 'promociones' ? `${row.nombre} · ${schoolName(row.colegio_id)} · ${row.anio_egreso}${row.activo ? '' : ' · Inactiva'}` : `${row.nombre} · ${tripName(row.viaje_id)}${row.activo ? '' : ' · Inactiva'}` })), id, creating ? `Nueva ${type === 'promociones' ? 'promoción' : 'salida'}` : 'Elegí un registro'))}<button type="button" data-academic-refresh>Volver a consultar</button></div><p data-academic-notice role="status">${escape(notice)}</p>${value ? `<form data-academic-form><fieldset class="academic-fields">${fields(type, id, value)}${creating ? `${label('Nombre', input('nombre', value.nombre, 'required minlength="2" maxlength="150"'))}${label('Notas internas · opcional', `<textarea name="observaciones" maxlength="5000" rows="3">${escape(value.observaciones)}</textarea>`)}<label class="academic-check"><input type="checkbox" name="activo" ${value.activo ? 'checked' : ''}>Activa</label><p>Desactivar conserva el historial y sus vínculos.</p>` : ''}<div class="academic-actions"><button type="submit" class="admin-pasajeros-primary-button">${creating ? 'Guardar ' + (type === 'promociones' ? 'promoción' : 'salida') : type === 'grupos' ? 'Guardar vínculos del grupo' : 'Guardar asignación'}</button><button type="button" data-academic-discard>Descartar cambios del formulario</button></div></fieldset><p data-academic-message role="status"></p></form>` : `<p>${collection.length ? 'Elegí un registro para revisar y guardar sus vínculos.' : 'Todavía no hay ' + title[type].toLowerCase() + ' disponibles. Cargá primero el grupo y sus pasajeros.'}</p>`}`;
    bindTabs(root);
    root.querySelector('[name="registro"]').onchange = event => { state.selected[type] = event.target.value; render(root); };
    root.querySelector('[data-academic-refresh]').onclick = async event => { event.currentTarget.disabled = true; try { state.data = await request(); render(root, 'Datos consultados. Conservamos tus borradores; si había un conflicto, descartá el formulario para cargar la versión actual.'); } catch (error) { show(root.querySelector('[data-academic-notice]'), error); } finally { if (root.isConnected) root.querySelector('[data-academic-refresh]').disabled = false; } };
    const form = root.querySelector('form');
    if (!form) return;
    form.oninput = () => read(form, value);
    form.onchange = () => read(form, value);
    form.querySelector('[name="busquedaColegio"]')?.addEventListener('input', event => {
      const options = schoolOptions(value, event.target.value);
      form.elements.colegioId.innerHTML = option('', 'Elegí una opción', value.colegioId) + options.rows.map(row => option(row.id, row.label, value.colegioId)).join('');
      form.querySelector('[data-academic-school-count]').textContent = options.count > 80 ? 'Mostramos hasta 80 opciones. Escribí más para acotar la lista.' : `${options.count} colegios encontrados.`;
    });
    form.querySelector('[data-academic-discard]').onclick = () => { delete state.drafts[type + ':' + id]; render(root); };
    form.onsubmit = async event => {
      event.preventDefault(); read(form, value);
      const body = { ...value, ...(type === 'promociones' ? { anioEgreso: Number(value.anioEgreso) } : {}) };
      if (type === 'grupos') body.promocionId ||= null;
      if (type === 'pasajeros') body.contingenteId ||= null;
      const controls = root.querySelectorAll('button:enabled,select:enabled,input:enabled,textarea:enabled');
      controls.forEach(node => node.disabled = true);
      show(form.querySelector('[data-academic-message]'), 'Guardando…');
      try {
        const result = await request('/' + type + (creating ? '' : '/' + encodeURIComponent(id)), body);
        if (!root.isConnected) return;
        const saved = result.registro || result.grupo || result.pasajero;
        const index = collection.findIndex(row => row.id === saved.id);
        if (index < 0) collection.push(saved); else collection[index] = saved;
        delete state.drafts[type + ':' + id]; state.selected[type] = saved.id;
        delete state.drafts[type + ':' + saved.id];
        render(root, type === 'grupos' ? 'Vínculos del grupo guardados.' : type === 'pasajeros' ? 'Asignación del pasajero guardada.' : 'Registro guardado.');
      } catch (error) { show(form.querySelector('[data-academic-message]'), error); }
      finally { controls.forEach(node => { if (node.isConnected) node.disabled = false; }); }
    };
  }
  function show(node, value) { node.textContent = value.message || value; node.setAttribute('role', value instanceof Error ? 'alert' : 'status'); }
  async function mount(root) {
    if (!root) return;
    root.innerHTML = '<h2>Promociones y salidas</h2><p role="status">Consultando la organización del viaje…</p>';
    try { state.data = await request(); render(root); }
    catch (error) { if (root.isConnected) { root.innerHTML = `<h2>Promociones y salidas</h2><p role="alert">${escape(error.message)}</p><button type="button" data-academic-retry>Volver a consultar</button>`; root.querySelector('button').onclick = () => mount(root); } }
  }
  const logisticsProviders=[['transporte','Proveedor de transporte'],['alojamiento','Proveedor de alojamiento']];
  const logisticsFields=[['transporte','Transporte'],['alojamiento','Alojamiento'],['coordinacion','Coordinación']];
  function itineraryRow(item={}) {
    return `<fieldset data-itinerary-row class="academic-fields"><legend>Actividad</legend>
      ${label('Fecha',input('fecha',item.fecha,'type="date" required'))}
      ${label('Hora local · opcional',input('hora',item.hora,'type="time"'))}
      ${label('Actividad o punto de encuentro',input('actividad',item.actividad,'required minlength="3" maxlength="300"'))}
      <div><button type="button" data-remove-itinerary>Quitar actividad</button></div></fieldset>`;
  }

  function vehicleRow(item={}) {
    return `<fieldset data-vehicle-row class="academic-fields"><legend>Vehículo</legend>
      ${label('Identificación del vehículo',input('identificacion',item.identificacion,'required maxlength="80"'))}
      ${label('Plazas del vehículo',input('plazas',item.plazas,'type="number" min="1" max="500" required'))}
      <div><button type="button" data-remove-vehicle>Quitar vehículo</button></div></fieldset>`;
  }

  function roomRow(passengers,item={}) {
    const assigned=new Map((item.pasajeros||[]).map(row=>[row.id,row.nombre]));
    const active=new Set(passengers.map(row=>row.id));
    const choices=[...passengers,...[...assigned].filter(([id])=>!active.has(id)).map(([id,nombre])=>({id,nombre:nombre+' · Fuera de la salida'}))];
    return `<fieldset data-room-row class="academic-fields"><legend>Habitación</legend>
      ${label('Identificación de la habitación',input('habitacion',item.identificacion,'required maxlength="80"'))}
      ${label('Plazas de la habitación',input('plazasHabitacion',item.plazas,'type="number" min="1" max="500" required'))}
      ${label('Pasajeros de la habitación',`<select name="ocupantes" aria-label="Pasajeros de la habitación" multiple>
        ${choices.map(row=>option(row.id,row.nombre,assigned.has(row.id)?row.id:'')).join('')}</select>`)}
      <div><button type="button" data-remove-room>Quitar habitación</button></div></fieldset>`;
  }

  function coordinatorRow(row={}) {
    return `<fieldset class="academic-fields" data-coordinator-row><legend>Coordinador</legend>
      ${label('Nombre del coordinador',input('coordinadorNombre',row.nombre,'required maxlength="120"'))}
      ${label('Rol del coordinador',`<select name="coordinadorRol">
        ${option('acompanante','Acompañante',row.rol)}${option('responsable','Responsable',row.rol)}
      </select>`)}
      <div><button type="button" data-remove-coordinator>Quitar coordinador</button></div>
    </fieldset>`;
  }

  function readLogistics(revision) {
    return `${logisticsFields.map(([key,title])=>`<h3>${title}</h3><p class="academic-logistics-text">${escape(revision[key]||'Sin registrar')}</p>
      ${revision['proveedor_'+key+'_nombre']?`<p>Proveedor · ${escape(revision['proveedor_'+key+'_nombre'])}</p>`:''}`).join('')}
      <h3>Coordinadores asignados</h3>${revision.coordinadores?.length?'<ul>'+revision.coordinadores.map(row=>
        `<li>${escape(row.nombre)} · ${row.rol==='responsable'?'Responsable':'Acompañante'}</li>`).join('')+'</ul>':
        '<p>Sin coordinadores asignados.</p>'}
      <h3>Vehículos</h3>${revision.vehiculos?.length ? `<ul>${revision.vehiculos.map(row=>`<li>${escape(row.identificacion)} · ${escape(row.plazas)} plazas</li>`).join('')}</ul>` : '<p>Sin vehículos registrados.</p>'}
      ${revision.reserva_alojamiento?`<h3>Reserva de alojamiento</h3>
        <p>${escape(revision.reserva_alojamiento.referencia)} · Ingreso ${calendarDate(revision.reserva_alojamiento.ingreso)}
          · Egreso ${calendarDate(revision.reserva_alojamiento.egreso)}</p>`:''}
      <h3>Habitaciones</h3>${revision.habitaciones?.length ? `<ul>${revision.habitaciones.map(room=>`
        <li>${escape(room.identificacion)} · ${room.pasajeros.length} de ${escape(room.plazas)} plazas
          ${room.pasajeros.length?`<div>${room.pasajeros.map(row=>escape(row.nombre)).join(', ')}</div>`:''}</li>`).join('')}</ul>` :
        '<p>Sin habitaciones registradas.</p>'}
      <h3>Itinerario</h3>${revision.itinerario.length?`<ol>${revision.itinerario.map(row=>
        `<li>${calendarDate(row.fecha)}${row.hora?' · '+escape(row.hora):''} · ${escape(row.actividad)}</li>`).join('')}</ol>`:'<p>Sin actividades registradas.</p>'}`;
  }

  async function mountLogistics(root,departure,canEdit,calendarFilters,message='') {
    const endpoint='/contingentes/'+encodeURIComponent(departure)+'/logistica';
    const calendar=operationsLink(calendarFilters);
    const control=operationsLink(calendarFilters,{salida:departure});
    root.innerHTML='<h1>Ficha logística</h1><p role="status">Consultando la salida…</p>';
    try {
      const {salida,revisiones,fueraDeFecha,reservaFueraDeFecha,proveedores=[],pasajeros=[],ocupacion}=await request(endpoint);
      if (!root.isConnected) return;
      const latest=revisiones[0];
      const capacity=latest?.vehiculos?.reduce((sum,row)=>sum+row.plazas,0)||0;
      const active=ocupacion?.activos??0;
      const vehicleCapacity=capacity ? `<p>${capacity} plazas registradas para ${active} pasajeros activos.${capacity<active?' Revisá los lugares de transporte.':''}</p>` : '';

      root.innerHTML=`<nav class="academic-tabs" aria-label="Vista de la salida">
        <a href="${escape(calendar)}">Volver a salidas</a><a href="${escape(control)}">Control previo</a></nav>
        <h1>Ficha logística</h1><p>${escape(salida.titulo)} · ${escape(salida.nombre)}
          · ${calendarDate(salida.fecha_salida)}${salida.fecha_regreso?' al '+calendarDate(salida.fecha_regreso):''}</p>
        <p role="status">${escape(message)}</p>
        ${fueraDeFecha?`<p class="at-notice" role="status">${fueraDeFecha===1?'Hay 1 actividad fuera de las fechas de la salida.':`Hay ${fueraDeFecha} actividades fuera de las fechas de la salida.`} Revisá el itinerario vigente.</p>`:''}
        ${reservaFueraDeFecha?'<p class="at-notice" role="status">La reserva de alojamiento quedó fuera de las fechas de la salida.</p>':''}
        ${latest?`<section aria-label="Logística vigente"><h2>Revisión ${latest.revision}</h2>${readLogistics(latest)}${vehicleCapacity}</section>`:'<p>Todavía no hay una ficha logística.</p>'}
        ${salida.cerrado_at?'<p>Viaje finalizado. La ficha logística queda disponible para consulta.</p>':''}
        ${canEdit&&!salida.cerrado_at?`<details ${latest?'':'open'}><summary>${latest?'Editar logística':'Cargar logística'}</summary>
          <form data-logistics><fieldset class="academic-fields">
            ${logisticsFields.map(([key,title])=>label(title,`<textarea name="${key}" aria-label="${title}" rows="3" maxlength="2000">${escape(latest?.[key])}</textarea>`)).join('')}
            ${logisticsProviders.map(([kind,title])=>{
              const key='proveedor_'+kind+'_id',selected=latest?.[key]||'';
              return label(title,select(key,proveedores.filter(row=>row.estado==='activo'||row.id===selected)
                .map(row=>({id:row.id,label:row.nombre+' · '+row.servicio+(row.estado==='inactivo'?' · Inactivo':'')})),selected,'Sin proveedor vinculado',title));
            }).join('')}
            <div class="academic-actions"><button type="button" data-add-vehicle>Agregar vehículo</button></div>
            <div data-vehicles class="academic-actions">${(latest?.vehiculos||[]).map(vehicleRow).join('')}</div>
            <fieldset class="academic-fields"><legend>Reserva de alojamiento</legend>
              ${label('Referencia de la reserva',input('reservaReferencia',latest?.reserva_alojamiento?.referencia,'maxlength="120"'))}
              ${label('Ingreso al alojamiento',input('reservaIngreso',latest?.reserva_alojamiento?.ingreso,'type="date"'))}
              ${label('Egreso del alojamiento',input('reservaEgreso',latest?.reserva_alojamiento?.egreso,'type="date"'))}
            </fieldset>
            <div class="academic-actions"><button type="button" data-add-coordinator>Agregar coordinador</button></div>
            <div data-coordinators class="academic-actions">${(latest?.coordinadores||[]).map(coordinatorRow).join('')}</div>
            <div class="academic-actions"><button type="button" data-add-room>Agregar habitación</button></div>
            <div data-rooms class="academic-actions">${(latest?.habitaciones||[]).map(room=>roomRow(pasajeros,room)).join('')}</div>
            <div class="academic-actions"><button type="button" data-add-itinerary>Agregar actividad</button></div>
            <div data-itinerary class="academic-actions">${(latest?.itinerario||[]).map(itineraryRow).join('')}</div>
            <div class="academic-actions"><button type="submit" class="admin-pasajeros-primary-button">Guardar logística</button></div>
          </fieldset><p role="alert"></p></form></details>`:''}
        ${revisiones.length>1?`<section><h2>Historial de logística</h2>
          ${revisiones.slice(1).map(row=>`<details><summary>Revisión ${row.revision} · ${escape(row.actor)} ·
            ${escape(new Date(row.creada_en).toLocaleString('es-AR',{timeZone:'America/Argentina/Cordoba'}))}</summary>${readLogistics(row)}</details>`).join('')}</section>`:''}
        <section data-operational-documents></section>`;
      void window.ElAngelAzulDocuments?.mount(root.querySelector('[data-operational-documents]'),
        {type:'contingentes',id:departure,canUpload:canEdit});
      const form=root.querySelector('[data-logistics]');
      if (!form) return;
      const operation=crypto.randomUUID();
      const vehicles=form.querySelector('[data-vehicles]');
      form.querySelector('[data-add-vehicle]').onclick=()=>{
        if(vehicles.children.length>=50){form.querySelector('[role=alert]').textContent='Se admiten hasta 50 vehículos.';return;}
        vehicles.insertAdjacentHTML('beforeend',vehicleRow());
        vehicles.lastElementChild.querySelector('input').focus();
      };
      vehicles.onclick=event=>event.target.closest('[data-remove-vehicle]')?.closest('[data-vehicle-row]').remove();
      const coordinators=form.querySelector('[data-coordinators]');
      form.querySelector('[data-add-coordinator]').onclick=()=>{
        if(coordinators.children.length>=30){form.querySelector('[role=alert]').textContent='Se admiten hasta 30 coordinadores.';return;}
        coordinators.insertAdjacentHTML('beforeend',coordinatorRow());
        coordinators.lastElementChild.querySelector('input').focus();
      };
      coordinators.onclick=event=>event.target.closest('[data-remove-coordinator]')?.closest('[data-coordinator-row]').remove();
      const rooms=form.querySelector('[data-rooms]');
      form.querySelector('[data-add-room]').onclick=()=>{
        if(rooms.children.length>=100){form.querySelector('[role=alert]').textContent='Se admiten hasta 100 habitaciones.';return;}
        rooms.insertAdjacentHTML('beforeend',roomRow(pasajeros));
        rooms.lastElementChild.querySelector('input').focus();
      };
      rooms.onclick=event=>event.target.closest('[data-remove-room]')?.closest('[data-room-row]').remove();
      const itinerary=form.querySelector('[data-itinerary]');
      form.querySelector('[data-add-itinerary]').onclick=()=>{
        if (itinerary.children.length>=50) { form.querySelector('[role=alert]').textContent='El itinerario admite hasta 50 actividades.'; return; }
        itinerary.insertAdjacentHTML('beforeend',itineraryRow());
        itinerary.lastElementChild.querySelector('input').focus();
      };
      itinerary.onclick=event=>{
        const remove=event.target.closest('[data-remove-itinerary]');
        if (remove) remove.closest('[data-itinerary-row]').remove();
      };
      form.onsubmit=async event=>{
        event.preventDefault();
        const fieldset=form.querySelector('fieldset'), feedback=form.querySelector('[role=alert]');
        const booking={referencia:form.elements.reservaReferencia.value.trim(),ingreso:form.elements.reservaIngreso.value,
          egreso:form.elements.reservaEgreso.value};
        const payload={id:operation,revision:latest?.revision||0,
          reserva_alojamiento:Object.values(booking).some(Boolean)?booking:null,
          ...Object.fromEntries(logisticsFields.map(([key])=>[key,form.elements[key].value])),
          ...Object.fromEntries(logisticsProviders.map(([kind])=>{
            const key='proveedor_'+kind+'_id';
            return [key,form.elements[key].value];
          })),
          vehiculos:[...vehicles.children].map(item=>({identificacion:item.querySelector('[name=identificacion]').value,
            plazas:item.querySelector('[name=plazas]').valueAsNumber})),
          coordinadores:[...coordinators.children].map(item=>({nombre:item.querySelector('[name=coordinadorNombre]').value,
            rol:item.querySelector('[name=coordinadorRol]').value})),
          habitaciones:[...rooms.children].map(item=>({identificacion:item.querySelector('[name=habitacion]').value,
            plazas:item.querySelector('[name=plazasHabitacion]').valueAsNumber,
            pasajeros:[...item.querySelector('[name=ocupantes]').selectedOptions].map(option=>option.value)})),
          itinerario:[...itinerary.children].map(item=>Object.fromEntries(
            [...item.querySelectorAll('input')].map(field=>[field.name,field.value])))};
        fieldset.disabled=true;
        feedback.textContent='';
        try {
          await request(endpoint,payload);
          if (root.isConnected) await mountLogistics(root,departure,canEdit,calendarFilters,'Logística guardada.');
        } catch(error) { feedback.textContent=error.message; }
        finally { fieldset.disabled=false; }
      };
    } catch(error) {
      if (root.isConnected) show(root.querySelector('p'),error);
    }
  }

  async function mountOperations(root,params,{canEdit=false,canClose=false}={}) {
    const calendarFilters=new URLSearchParams();
    for (const key of ['q','estado','desde','hasta','colegio','temporada','alertas','sin','offset']) {
      if (params.has(key)) calendarFilters.set(key,params.get(key));
    }
    const section=params.get('seccion')==='logistica'?params.get('origen'):params.get('seccion');
    const logisticsSections=new Map([['transporte','Transporte'],['hoteleria','Hotelería'],['coordinadores','Coordinadores']]);
    const logisticsFields={transporte:'tiene_transporte',hoteleria:'tiene_hoteleria',coordinadores:'tiene_coordinadores'};
    if (['control','reporte'].includes(section)||logisticsSections.has(section)) calendarFilters.set('seccion',section);
    const departure=params.get('salida');
    if (departure) {
      if (params.get('seccion')==='logistica') return mountLogistics(root,departure,canEdit,calendarFilters);
      renderControl(root,departure,calendarFilters,params.get('pendiente')||'',canClose,canEdit);
      return;
    }
    const filters=new URLSearchParams({q:'',estado:'proximas',desde:'',hasta:'',offset:'0'});
    for (const [key,value] of calendarFilters) if (key!=='seccion') filters.set(key,value);
    root.innerHTML='<h1>Operaciones</h1><p role="status">Consultando salidas…</p>';
    try {
      const {corte,salidas,siguiente,destinos,colegios=[],temporadas=[]}=await request('/salidas?'+filters);
      if (!root.isConnected) return;
      const logisticsStatus={sin_ficha:'Sin ficha',revisar_fechas:'Revisar fechas',cargada:'Ficha cargada'};
      const previous=Math.max(0,Number(filters.get('offset'))-20);
      const sectionTitle=logisticsSections.get(section)??(section==='control'?'Control previo al viaje':section==='reporte'?'Reporte operativo'
        :params.get('estado')==='todas'?'Contingentes':params.get('estado')==='proximas'?'Próximas salidas':'Calendario de salidas');
      root.innerHTML=`<h1>${sectionTitle}</h1>
        <form class="academic-toolbar academic-calendar-toolbar">
          ${label('Buscar viaje, salida o colegio',input('q',filters.get('q'),'type="search" maxlength="100"'))}
          ${label('Estado',select('estado',[{id:'proximas',label:'Próximas'},{id:'todas',label:'Todas'},{id:'inactivas',label:'Inactivas'}],filters.get('estado')))}
          ${section==='reporte'?
            label('Colegio',select('colegio',colegios.map(row=>({id:row.id,label:row.nombre})),filters.get('colegio'),'Todos los colegios','Colegio'))+
            label('Temporada',select('temporada',temporadas.map(row=>({id:String(row.anio),label:row.anio})),filters.get('temporada'),'Todas las temporadas','Temporada')):''}
          ${label('Desde',input('desde',filters.get('desde'),'type="date"'))}
          ${label('Hasta',input('hasta',filters.get('hasta'),'type="date"'))}
          ${logisticsSections.has(section)?label('Solo salidas sin datos',`<input type="checkbox" name="sin" value="${section}" ${filters.get('sin')===section?'checked':''}>`):''}
          ${section==='reporte'?label('Solo salidas con alertas',`<input type="checkbox" name="alertas" aria-label="Solo salidas con alertas" value="1" ${filters.get('alertas')==='1'?'checked':''}>`):''}
          <div class="academic-calendar-actions">
            <button class="admin-filter-button" type="submit">Filtrar</button>
            ${section==='reporte'&&salidas.length?'<button class="admin-secondary-action" type="button" data-export-departures>Exportar salidas filtradas</button><button class="admin-secondary-action" type="button" data-export-departures="xlsx">Exportar salidas a Excel</button>':''}
            ${['q','desde','hasta','colegio','temporada','alertas','sin'].some(key=>filters.get(key))?`<a class="admin-secondary-action" href="${escape(operationsLink(new URLSearchParams(params.has('estado')?{estado:filters.get('estado')}:{}),calendarFilters.has('seccion')?{seccion:section}:{}))}">Limpiar filtros</a>`:''}
          </div>
        </form>
        ${section==='reporte'&&corte?`<p>Fecha de corte: <time data-report-cutoff datetime="${escape(corte)}">${escape(new Date(corte).toLocaleString('es-AR',{timeZone:'America/Argentina/Cordoba',dateStyle:'short',timeStyle:'short',hourCycle:'h23'}))}</time></p>`:''}
        ${section==='reporte'?'<p role="status" data-export-feedback></p>':''}
        ${destinos.length?`<div class="admin-pasajeros-table-wrap academic-destination-summary"><table class="admin-pasajeros-table">
          <caption>Pasajeros activos por destino en todas las salidas filtradas</caption>
          <thead><tr><th scope="col">Destino</th><th scope="col">Salidas</th><th scope="col">Pasajeros</th></tr></thead>
          <tbody>${destinos.map(row=>`<tr><td>${escape(row.destino)}</td><td>${row.salidas}</td><td>${row.activos}</td></tr>`).join('')}</tbody>
        </table></div>`:''}
        ${salidas.length?`<ul class="academic-calendar-list" aria-label="Salidas">
          ${salidas.map(row=>{
            const url=operationsLink(calendarFilters,{salida:row.id});
            const logistics=operationsLink(calendarFilters,{salida:row.id,seccion:'logistica'});
            const active=row.activo&&row.estado_viaje!=='inactivo';
            return `<li class="academic-calendar-departure">
              <header><div><h2>${escape(row.nombre)}</h2><p>${escape(row.titulo)}</p></div>
                <span class="academic-calendar-state" data-active="${active}">${row.cerrado_at?'Cerrada':active?'Activa':'Inactiva'}</span></header>
              <dl>
                <div><dt>Salida</dt><dd>${calendarDate(row.fecha_salida)}</dd></div>
                <div><dt>Regreso</dt><dd>${calendarDate(row.fecha_regreso)}</dd></div>
                <div><dt>${filters.get('colegio')?'Pasajeros del colegio':'Ocupación'}</dt><dd>${row.activos} ${row.activos===1?'activo':'activos'}${filters.get('colegio')?'': ' · '+(row.capacidad===null?'Capacidad sin definir':row.capacidad+' plazas')}
                 ${!filters.get('colegio')&&row.capacidad!==null&&row.activos>row.capacidad?'<strong>Capacidad excedida</strong>':''}</dd></div>
                <div><dt>Documentación pendiente</dt><dd>${row.pendientes}</dd></div>
                ${logisticsSections.has(section)?`<div><dt>${sectionTitle}</dt><dd>${row[logisticsFields[section]]?'Datos registrados':'Sin datos registrados'}</dd></div>`:''}
                <div><dt>Logística</dt><dd>${escape(logisticsStatus[row.logistica])}</dd></div>
              </dl>
              <div class="academic-calendar-actions">
                <a class="admin-action-primary" href="${escape(url)}">Ver salida</a>
                <a class="admin-secondary-action" href="${escape(logistics)}">Logística</a>
                ${row.pendientes?`<a class="admin-secondary-action" href="${escape(operationsLink(calendarFilters,{salida:row.id,pendiente:'previa'}))}" aria-label="Ver documentación pendiente de ${escape(row.nombre)}">Ver pendientes</a>`:''}
              </div>
            </li>`;
          }).join('')}
        </ul>`:'<div class="at-empty"><p>No hay salidas con estos filtros.</p></div>'}
        ${Number(filters.get('offset'))>0?`<a class="admin-secondary-action" href="${escape(operationsLink(filters,{...(calendarFilters.has('seccion')?{seccion:section}:{}),offset:previous}))}">Anterior</a>`:''}
        ${siguiente!==null?`<a class="admin-secondary-action" href="${escape(operationsLink(filters,{...(calendarFilters.has('seccion')?{seccion:section}:{}),offset:siguiente}))}">Siguiente</a>`:''}`;
      const exportButtons=root.querySelectorAll('[data-export-departures]');
      for(const exportButton of exportButtons) exportButton.onclick=async()=>{
        const feedback=root.querySelector('[data-export-feedback]');
        exportButton.disabled=true;
        feedback.textContent='Preparando la exportación…';
        try {
          const query=new URLSearchParams(filters);
          query.set('exportar','1');
          const excel=exportButton.dataset.exportDepartures==='xlsx'?await import('./report-export.js?v=20261205-excel-diferido'):null;
          if(!exportButton.isConnected) return;
          if(excel) {
            await excel.requireReportExcel();
            query.set('resumen','1');
          }
          const [result,csv]=await Promise.all([request('/salidas?'+query),import('/assets/js/modules/financial-csv.js')]);
          if(!exportButton.isConnected) return;
          const columns=['Salida','Viaje','Destino','Colegio filtrado','Temporada','Fecha de salida','Fecha de regreso',
            'Pasajeros activos','Documentación pendiente','Logística','Estado'];
          const rows=result.salidas.map(row=>[row.nombre,row.titulo,row.destino,result.colegio,row.temporada,
            row.fecha_salida,row.fecha_regreso,row.activos,row.pendientes,logisticsStatus[row.logistica],
            row.cerrado_at?'Cerrada':row.activo&&row.estado_viaje!=='inactivo'?'Activa':'Inactiva']);
          if(excel) {
            excel.downloadReport('reporte_operativo',{titulo:'Reporte operativo',corte:result.corte,
              filtros:Object.entries(result.filtros||{})},[
              {nombre:'Salidas',columnas:columns,filas:rows},
              {nombre:'Destinos',columnas:['Destino','Salidas','Pasajeros activos'],
                filas:result.destinos.map(row=>[row.destino,row.salidas,row.activos])}
            ]);
          } else csv.downloadCsv('reporte-operativo.csv',[
            [...columns,'Fecha de corte','Filtros aplicados'],
            ...rows.map(row=>[...row,result.corte,csv.csvFilters(result.filtros)].map(csv.csvText))
          ]);
          feedback.textContent='Exportación preparada.';
        } catch(error){show(feedback,error);}
        finally{exportButton.disabled=false;}
      };
      root.querySelector('form').onsubmit=event=>{
        event.preventDefault();
        const nextFilters=new URLSearchParams(new FormData(event.currentTarget));
        if (!params.has('estado') && nextFilters.get('estado')==='proximas') nextFilters.delete('estado');
        location.hash=operationsLink(nextFilters,calendarFilters.has('seccion')?{seccion:section}:{});
      };
    } catch(error) {
      if(root.isConnected) show(root.querySelector('p'),error);
    }
  }
  window.ElAngelAzulAcademic = { mount, mountOperations, clear: () => { state = fresh(); } };
})();
