// Organización operativa. Los borradores privados viven solo en esta sesión.
(() => {
  const fresh = () => ({ tab: 'promociones', selected: {}, drafts: {}, data: null, controlQuery: '', controlPending: '' });
  let state = fresh();
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
  const title = { promociones: 'Promociones', contingentes: 'Salidas', grupos: 'Vincular grupos', pasajeros: 'Asignar pasajeros', control: 'Control previo a la salida' };
  const option = (id, name, selected) => `<option value="${escape(id)}" ${id === selected ? 'selected' : ''}>${escape(name)}</option>`;
  const label = (text, content) => `<label>${text}${content}</label>`;
  const select = (name, rows, selected, empty = 'Elegí una opción') => `<select name="${name}">${option('', empty, selected)}${rows.map(row => option(row.id, row.label, selected)).join('')}</select>`;
  const input = (name, value, attrs = '') => `<input name="${name}" value="${escape(value)}" ${attrs}>`;
  async function request(path = '', body) {
    let response;
    try { response = await fetch('/api/admin/academico' + path, { credentials: 'same-origin', cache: 'no-store', ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) }); }
    catch (_) { throw Error('No recibimos la confirmación. Conservamos los campos: volvé a consultar antes de guardar otra vez.'); }
    const data = await response.json();
    if (response.status === 401) { state = fresh(); window.dispatchEvent(new Event('eaa-admin-session-lost')); }
    if (!response.ok || !data.ok) throw Error(data.error || 'No pudimos consultar la organización del viaje.');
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
      const departures = data.contingentes.filter(row => row.viaje_id === group.viaje_id && (row.activo || value.contingentes.includes(row.id)));
      return `<p class="academic-context">${escape(groupName(group))}</p>${label('Promoción del colegio', select('promocionId', promotions.map(row => ({ id: row.id, label: `${row.nombre} · ${row.anio_egreso}${row.activo ? '' : ' · Inactiva'}` })), value.promocionId, 'Sin promoción asignada'))}<fieldset class="academic-departures"><legend>Salidas habilitadas para este grupo</legend><p>Podés compartir una salida con otros grupos del mismo viaje. Después asigná cada pasajero.</p>${departures.length ? departures.map(row => `<label><input type="checkbox" name="contingentes" value="${escape(row.id)}" ${value.contingentes.includes(row.id) ? 'checked' : ''}>${escape(row.nombre)}${row.fecha_salida ? ' · ' + escape(row.fecha_salida) : ' · Fecha por confirmar'}${row.activo ? '' : ' · Inactiva'}</label>`).join('') : '<p>Todavía no hay salidas para este viaje. Creá una en Salidas.</p>'}</fieldset>`;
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

  // Lista autorizada: quién la autorizó, con qué pendientes, y si cambió después.
  async function renderDepartureList(section, departureId, canAuthorize, notice = '') {
    const when = value => new Date(value).toLocaleString('es-AR',{timeZone:'America/Argentina/Cordoba',dateStyle:'short',timeStyle:'short',hourCycle:'h23'});
    const count = (n, one, many) => n+' '+(n===1?one:many);
    section.innerHTML = '<h2 id="departure-list-title">Lista autorizada</h2><p role="status">Consultando la lista…</p>';
    try {
      const data = await request('/contingentes/'+encodeURIComponent(departureId)+'/lista');
      if (!section.isConnected) return;
      const last = data.autorizacion;
      const pending = data.actuales.filter(row=>row.control!=='sin_bloqueo_registrado').length;
      section.innerHTML = `<h2 id="departure-list-title">Lista autorizada</h2>
        ${notice?`<p role="status">${escape(notice)}</p>`:''}
        ${last?`<p><strong>${data.vigente?'Vigente':'Desactualizada: la lista cambió después de autorizarla'}</strong></p>
          <p>Revisión ${last.revision} · autorizada por ${escape(last.actor)} el ${escape(when(last.creada_en))} ·
            ${count(last.pasajeros.length,'pasajero','pasajeros')} · ${count(last.pendientes,'con pendientes','con pendientes')}</p>
          ${last.observaciones?`<p>Observación: ${escape(last.observaciones)}</p>`:''}`
          :'<p>Todavía no se autorizó la lista de esta salida.</p>'}
        <p>Ahora: ${count(data.actuales.length,'pasajero activo','pasajeros activos')} · ${pending} con pendientes.</p>
        ${canAuthorize?`<form data-departure-list-form class="admin-pasajeros-form"><fieldset class="admin-payment-fields">
          <legend>${last?'Volver a autorizar la lista actual':'Autorizar la lista actual'}</legend>
          <label class="admin-payment-wide">Observación${pending?'':' · opcional'}<textarea name="observaciones" maxlength="2000" ${pending?'required minlength="3"':''}></textarea></label>
          <label class="admin-payment-wide"><input type="checkbox" name="confirmada" required> ${data.actuales.length===1?'Revisé el pasajero y sus pendientes.':`Revisé los ${data.actuales.length} pasajeros y los pendientes.`}</label>
          <div><button type="submit" class="admin-pasajeros-primary">Autorizar lista</button></div>
        </fieldset><p role="alert"></p></form>`:''}`;
      const form = section.querySelector('[data-departure-list-form]');
      if (!form) return;
      const id = crypto.randomUUID();
      form.onsubmit = async event => {
        event.preventDefault();
        const fieldset = form.querySelector('fieldset'), feedback = form.querySelector('[role=alert]');
        fieldset.disabled = true; feedback.textContent = '';
        try {
          await request('/contingentes/'+encodeURIComponent(departureId)+'/lista',
            {id,revision:last?.revision||0,confirmada:form.elements.confirmada.checked,observaciones:form.elements.observaciones.value});
          if (section.isConnected) await renderDepartureList(section,departureId,canAuthorize,'Autorización guardada.');
        } catch(error) { feedback.textContent = error.message; fieldset.disabled = false; }
      };
    } catch(error) {
      if (section.isConnected) show(section.querySelector('p'),error);
    }
  }

  function renderControl(root, standaloneId = null, calendarFilters = null, initialPending = '', canAuthorize = false) {
    const financial = {sin_cuenta:'Sin cuenta confirmada',sin_regla:'Sin regla de mora',calendario_incompleto:'Calendario incompleto',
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
      sin_regla_mora:'Administración debe configurar la regla de mora',
      calendario_mora_incompleto:'Administración debe completar el calendario de feriados',
      ficha_medica:'Revisar la ficha médica',documentacion:'Revisar la documentación'
    };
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
      </form>${standaloneId?'<section class="academic-departure-list" data-departure-list aria-labelledby="departure-list-title"></section>':''}
      <section data-departure-result aria-live="polite"></section>`;
    bindTabs(root);
    if (standaloneId) renderDepartureList(root.querySelector('[data-departure-list]'),standaloneId,canAuthorize);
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
        result.innerHTML = `<p>${escape(data.salida.titulo)} · ${escape(data.salida.nombre)} · ${escape(data.salida.fecha_salida || 'Fecha por confirmar')}${data.salida.activo?'':' · Salida inactiva'}</p>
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
      root.querySelectorAll('button,select,input,textarea').forEach(node => node.disabled = true);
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
      finally { if (root.isConnected) root.querySelectorAll('button,select,input,textarea').forEach(node => node.disabled = false); }
    };
  }
  function show(node, value) { node.textContent = value.message || value; node.setAttribute('role', value instanceof Error ? 'alert' : 'status'); }
  async function mount(root) {
    if (!root) return;
    root.innerHTML = '<h2>Promociones y salidas</h2><p role="status">Consultando la organización del viaje…</p>';
    try { state.data = await request(); render(root); }
    catch (error) { if (root.isConnected) { root.innerHTML = `<h2>Promociones y salidas</h2><p role="alert">${escape(error.message)}</p><button type="button" data-academic-retry>Volver a consultar</button>`; root.querySelector('button').onclick = () => mount(root); } }
  }
  const logisticsFields=[['transporte','Transporte'],['alojamiento','Alojamiento'],['coordinacion','Coordinación']];
  function itineraryRow(item={}) {
    return `<fieldset data-itinerary-row class="academic-fields"><legend>Actividad</legend>
      ${label('Fecha',input('fecha',item.fecha,'type="date" required'))}
      ${label('Hora local · opcional',input('hora',item.hora,'type="time"'))}
      ${label('Actividad o punto de encuentro',input('actividad',item.actividad,'required minlength="3" maxlength="300"'))}
      <div><button type="button" data-remove-itinerary>Quitar actividad</button></div></fieldset>`;
  }

  function readLogistics(revision) {
    return `${logisticsFields.map(([key,title])=>`<h3>${title}</h3><p class="academic-logistics-text">${escape(revision[key]||'Sin registrar')}</p>`).join('')}
      <h3>Itinerario</h3>${revision.itinerario.length?`<ol>${revision.itinerario.map(row=>
        `<li>${escape(row.fecha)}${row.hora?' · '+escape(row.hora):''} · ${escape(row.actividad)}</li>`).join('')}</ol>`:'<p>Sin actividades registradas.</p>'}`;
  }

  async function mountLogistics(root,departure,canEdit,calendarFilters,message='') {
    const endpoint='/contingentes/'+encodeURIComponent(departure)+'/logistica';
    const calendar=operationsLink(calendarFilters);
    const control=operationsLink(calendarFilters,{salida:departure});
    root.innerHTML='<h1>Ficha logística</h1><p role="status">Consultando la salida…</p>';
    try {
      const {salida,revisiones,fueraDeFecha}=await request(endpoint);
      if (!root.isConnected) return;
      const latest=revisiones[0];
      root.innerHTML=`<nav class="academic-tabs" aria-label="Vista de la salida">
        <a href="${escape(calendar)}">Volver a salidas</a><a href="${escape(control)}">Control previo</a></nav>
        <h1>Ficha logística</h1><p>${escape(salida.titulo)} · ${escape(salida.nombre)}
          · ${escape(salida.fecha_salida||'Fecha por confirmar')}${salida.fecha_regreso?' al '+escape(salida.fecha_regreso):''}</p>
        <p role="status">${escape(message)}</p>
        ${fueraDeFecha?`<p class="at-notice" role="status">${fueraDeFecha===1?'Hay 1 actividad fuera de las fechas de la salida.':`Hay ${fueraDeFecha} actividades fuera de las fechas de la salida.`} Revisá el itinerario vigente.</p>`:''}
        ${latest?`<section aria-label="Logística vigente"><h2>Revisión ${latest.revision}</h2>${readLogistics(latest)}</section>`:'<p>Todavía no hay una ficha logística.</p>'}
        ${canEdit?`<details ${latest?'':'open'}><summary>${latest?'Editar logística':'Cargar logística'}</summary>
          <form data-logistics><fieldset class="academic-fields">
            ${logisticsFields.map(([key,title])=>label(title,`<textarea name="${key}" aria-label="${title}" rows="3" maxlength="2000">${escape(latest?.[key])}</textarea>`)).join('')}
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
        const payload={id:operation,revision:latest?.revision||0,
          ...Object.fromEntries(logisticsFields.map(([key])=>[key,form.elements[key].value])),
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

  // Reporte operativo: exporta todas las salidas filtradas, no solo la página visible.
  async function bindOperationsExport(root,filters,corte,logisticsStatus) {
    const {cutoffText,downloadReport,tooLarge}=await import('./report-export.js?v=1');
    if (!root.isConnected) return;
    root.querySelector('[data-report-cutoff]').textContent=cutoffText(corte);
    const button=root.querySelector('[data-report-export]'),message=button.nextElementSibling;
    const modes={proximas:'Próximas',todas:'Todas',inactivas:'Inactivas'};
    const day=value=>value?value.split('-').reverse().join('/'):'Sin fecha';
    button.onclick=async()=>{
      button.disabled=true;
      message.textContent='';
      try {
        const query=new URLSearchParams(filters);
        query.set('offset','0');query.set('exportar','1');
        const data=await request('/salidas?'+query);
        if (data.siguiente!==null) throw new Error(tooLarge);
        downloadReport('reporte_operativo',{titulo:'Reporte operativo',corte:data.corte,filtros:[
          ['Búsqueda',filters.get('q')||'Sin búsqueda'],['Estado',modes[filters.get('estado')]],
          ['Salida desde',filters.get('desde')?day(filters.get('desde')):'Sin límite'],['Salida hasta',filters.get('hasta')?day(filters.get('hasta')):'Sin límite']]},[
          {nombre:'Salidas',columnas:['Salida','Viaje','Destino','Fecha de salida','Fecha de regreso','Estado','Pasajeros activos','Capacidad',
            'Documentación pendiente','Logística','Transporte','Alojamiento','Coordinación'],
            filas:data.salidas.map(row=>[row.nombre,row.titulo,row.destino,day(row.fecha_salida),day(row.fecha_regreso),
              row.activo&&row.estado_viaje!=='inactivo'?'Activa':'Inactiva',row.activos,row.capacidad??'Sin definir',row.pendientes,
              logisticsStatus[row.logistica],row.transporte,row.alojamiento,row.coordinacion])},
          {nombre:'Destinos',columnas:['Destino','Salidas','Pasajeros activos'],filas:data.destinos.map(row=>[row.destino,row.salidas,row.activos])}]);
      } catch(error) { message.textContent=error.message; }
      finally { button.disabled=false; }
    };
  }

  async function mountOperations(root,params,{canEdit=false}={}) {
    const calendarFilters=new URLSearchParams();
    for (const key of ['q','estado','desde','hasta','offset','sin']) {
      if (params.has(key)) calendarFilters.set(key,params.get(key));
    }
    const section=params.get('seccion')==='logistica'?params.get('origen'):params.get('seccion');
    if (['control','reporte','transporte','hoteleria','coordinadores'].includes(section)) calendarFilters.set('seccion',section);
    // Vistas transversales de logística: el dato vigente de cada salida y las que todavía no lo tienen.
    const [logisticsField,logisticsTitle]={transporte:['transporte','Transporte'],hoteleria:['alojamiento','Hotelería'],
      coordinadores:['coordinacion','Coordinadores']}[section]||[];
    const departure=params.get('salida');
    if (departure) {
      if (params.get('seccion')==='logistica') return mountLogistics(root,departure,canEdit,calendarFilters);
      renderControl(root,departure,calendarFilters,params.get('pendiente')||'',canEdit);
      return;
    }
    const filters=new URLSearchParams({q:'',estado:'proximas',desde:'',hasta:'',offset:'0'});
    if (!logisticsField) calendarFilters.delete('sin');
    for (const [key,value] of calendarFilters) if (key!=='seccion') filters.set(key,value);
    if (!filters.get('sin')) filters.delete('sin');
    root.innerHTML='<h1>Operaciones</h1><p role="status">Consultando salidas…</p>';
    try {
      const {corte,salidas,siguiente,destinos}=await request('/salidas?'+filters);
      if (!root.isConnected) return;
      const report=section==='reporte';
      const logisticsStatus={sin_ficha:'Sin ficha',revisar_fechas:'Revisar fechas',cargada:'Ficha cargada'};
      const previous=Math.max(0,Number(filters.get('offset'))-20);
      const sectionTitle=logisticsTitle||(section==='control'?'Control previo al viaje':section==='reporte'?'Reporte operativo'
        :params.get('estado')==='todas'?'Contingentes':params.get('estado')==='proximas'?'Próximas salidas':'Calendario de salidas');
      root.innerHTML=`<h1>${sectionTitle}</h1>
        <form class="academic-toolbar academic-calendar-toolbar">
          ${label('Buscar viaje, salida o colegio',input('q',filters.get('q'),'type="search" maxlength="100"'))}
          ${label('Estado',select('estado',[{id:'proximas',label:'Próximas'},{id:'todas',label:'Todas'},{id:'inactivas',label:'Inactivas'}],filters.get('estado')))}
          ${label('Desde',input('desde',filters.get('desde'),'type="date"'))}
          ${label('Hasta',input('hasta',filters.get('hasta'),'type="date"'))}
          ${logisticsField?`<label class="academic-calendar-missing"><input type="checkbox" name="sin" value="${logisticsField}" ${filters.get('sin')===logisticsField?'checked':''}> Solo salidas sin ${logisticsTitle.toLowerCase()} cargado</label>`:''}
          <div class="academic-calendar-actions">
            <button class="admin-filter-button" type="submit">Filtrar</button>
            ${['q','desde','hasta'].some(key=>filters.get(key))?`<a class="admin-secondary-action" href="${escape(operationsLink(new URLSearchParams(params.has('estado')?{estado:filters.get('estado')}:{}),calendarFilters.has('seccion')?{seccion:section}:{}))}">Limpiar filtros</a>`:''}
          </div>
        </form>
        ${report?`<div class="admin-report-export"><p data-report-cutoff></p>
          <button type="button" class="admin-secondary-action" data-report-export>Exportar a Excel</button><p role="alert"></p></div>`:''}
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
                <span class="academic-calendar-state" data-active="${active}">${active?'Activa':'Inactiva'}</span></header>
              <dl>
                <div><dt>Salida</dt><dd>${calendarDate(row.fecha_salida)}</dd></div>
                <div><dt>Regreso</dt><dd>${calendarDate(row.fecha_regreso)}</dd></div>
                <div><dt>Ocupación</dt><dd>${row.activos} activos · ${row.capacidad===null?'Capacidad sin definir':row.capacidad+' plazas'}
                 ${row.capacidad!==null&&row.activos>row.capacidad?'<strong>Capacidad excedida</strong>':''}</dd></div>
                <div><dt>Documentación pendiente</dt><dd>${row.pendientes}</dd></div>
                <div><dt>Logística</dt><dd>${escape(logisticsStatus[row.logistica])}</dd></div>
                ${logisticsField?`<div><dt>${logisticsTitle}</dt><dd>${escape(row[logisticsField]||'Sin cargar')}</dd></div>`:''}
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
      root.querySelector('form').onsubmit=event=>{
        event.preventDefault();
        const nextFilters=new URLSearchParams(new FormData(event.currentTarget));
        if (!params.has('estado') && nextFilters.get('estado')==='proximas') nextFilters.delete('estado');
        location.hash=operationsLink(nextFilters,calendarFilters.has('seccion')?{seccion:section}:{});
      };
      if (report) bindOperationsExport(root,filters,corte,logisticsStatus);
    } catch(error) {
      if(root.isConnected) show(root.querySelector('p'),error);
    }
  }
  window.ElAngelAzulAcademic = { mount, mountOperations, clear: () => { state = fresh(); } };
})();
