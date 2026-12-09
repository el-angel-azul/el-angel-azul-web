let userNames={};
const sellerName=value=>userNames[value]||value;
import { csvMoney } from './financial-csv.js';

const api='/api/admin/comercial';
const route='#/admin/comercial';
const states={contacto:'Contacto',reunion:'Reunión',propuesta:'Propuesta',ganada:'Ganada',perdida:'Perdida',asignacion:'Asignación'};
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const options=(entries,current='')=>entries.map(([value,label])=>`<option value="${escape(value)}" ${value===current?'selected':''}>${escape(label)}</option>`).join('');
const link=values=>route+'?'+new URLSearchParams(values);
const price=value=>new Intl.NumberFormat('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(value)/100);
const date=value=>new Date(value).toLocaleString('es-AR',{timeZone:'America/Argentina/Cordoba',dateStyle:'short',timeStyle:'short',hourCycle:'h23'});

async function request(path,body) {
  let response,data;
  try {
    response=await fetch(api+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
    data=await response.json();
  } catch {
    throw new Error(body?'No recibimos la confirmación. Podés reintentar el mismo envío con los datos tal como quedaron.':'No pudimos consultar Comercial. Volvé a intentar.');
  }
  if (!response.ok) throw new Error(data.error||'No pudimos consultar Comercial.');
  if(data.nombresUsuarios) userNames=data.nombresUsuarios;
  return data;
}

function bindSave(form,save) {
  const id=crypto.randomUUID();
  form.onsubmit=async event=>{
    event.preventDefault();
    const button=form.querySelector('button[type=submit]');
    if (button.disabled) return;
    const message=form.querySelector('[role=alert]');
    button.disabled=true;
    message.textContent='';
    try {
      await save({...Object.fromEntries(new FormData(form)),id});
    } catch (error) {
      message.textContent=error.message;
    } finally { button.disabled=false; }
  };
}

const meetingStatus={programada:'Programada',realizada:'Realizada',cancelada:'Cancelada'};
const meetingActions={programar:'Reunión programada',reprogramar:'Reunión reprogramada',realizar:'Reunión realizada',cancelar:'Reunión cancelada'};

function meetingForm(row) {
  return `<form data-meeting="${escape(row?.id||'')}" class="admin-pasajeros-form"><fieldset class="admin-payment-fields">
    <legend>${row?'Actualizar reunión':'Programar reunión'}</legend>
    ${row?`<label>Acción<select name="accion">
      <option value="realizar">Marcar como realizada</option>
      <option value="reprogramar">Reprogramar</option>
      <option value="cancelar">Cancelar</option>
    </select></label>`:''}
    <label data-meeting-slot ${row?'hidden':''}>Fecha y hora de Argentina<input type="datetime-local" name="fechaHora" ${row?'disabled':'required'}></label>
    <label data-meeting-slot ${row?'hidden':''}>Lugar o modalidad<input name="lugar" minlength="3" maxlength="200" ${row?'disabled':'required'}></label>
    <label class="admin-payment-wide">Detalle<textarea name="detalle" minlength="3" maxlength="2000" required></textarea></label>
    <div><button type="submit" class="admin-pasajeros-primary">Guardar reunión</button></div>
  </fieldset><p role="alert"></p></form>`;
}

function proposalStatus(row,latest) {
  if (row.id!==latest.id) return 'Versión archivada';
  if (!row.vigente) return 'Vencida';
  return row.autorizada_en?'Autorizada':'Pendiente de autorización';
}

function proposalSection(opportunity,rows,canAuthorize) {
  const latest=rows[0];
  const closed=['ganada','perdida'].includes(opportunity.estado);
  return `<section class="at-section" data-commercial-proposals><h2>Propuestas</h2>
    ${rows.map(row=>`<p><a href="${escape(link({id:opportunity.id,propuesta:row.id}))}">Versión ${row.revision} · ${escape(row.titulo)}</a>
      · ${escape(proposalStatus(row,latest))}${row.precio_pasajero_centavos ? ` · ARS ${price(row.precio_pasajero_centavos)} por pasajero` : ''}${opportunity.propuesta_cierre_id===row.id?' · Vinculada al contrato':''}</p>`).join('')||'<p>Todavía no hay propuestas.</p>'}
    ${!closed&&canAuthorize&&latest?.vigente&&!latest.autorizada_en?`<form data-proposal-approval>
      <label><input name="confirmada" type="checkbox" required> Confirmo que revisé la versión ${latest.revision}.</label>
      <button type="submit" class="admin-pasajeros-primary">Autorizar propuesta</button><p role="alert"></p>
    </form>`:''}
    ${closed?'':`<details><summary>${latest?'Preparar nueva versión':'Preparar propuesta'}</summary>
      <form data-proposal class="admin-pasajeros-form"><fieldset class="admin-payment-fields">
        <label>Título<input name="titulo" value="${escape(latest?.titulo||opportunity.titulo)}" required minlength="3" maxlength="120"></label>
        <label>Vigente hasta<input type="date" name="vigenteHasta" value="${escape(latest?.vigente_hasta)}" required></label>
        <label>Precio por pasajero (ARS)<input name="precioPasajero" inputmode="decimal" value="${escape(latest?.precio_pasajero_centavos ? csvMoney(latest.precio_pasajero_centavos) : '')}" maxlength="12"></label>
        <label class="admin-payment-wide">Viaje y servicios<textarea name="alcance" rows="4" required minlength="3" maxlength="4000">${escape(latest?.alcance)}</textarea></label>
        <label class="admin-payment-wide">Condiciones comerciales<textarea name="condiciones" rows="4" required minlength="3" maxlength="4000">${escape(latest?.condiciones)}</textarea></label>
        <div><button type="submit" class="admin-pasajeros-primary">Guardar versión</button></div>
      </fieldset><p role="alert"></p></form>
    </details>`}
  </section>`;
}

function reportTable(title,headings,rows) {
  return `<section class="at-section"><h2>${title}</h2>${rows.length?
    `<div class="at-table-scroll" tabindex="0" role="region" aria-label="${title}"><table>
      <thead><tr>${headings.map(value=>`<th scope="col">${value}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(row=>`<tr>${row.map(value=>`<td>${value}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`:'<p>Sin resultados para estos filtros.</p>'}</section>`;
}

async function showReport(params,show,content) {
  const filters=new URLSearchParams({vista:'reportes',q:params.get('q')||'',vendedor:params.get('vendedor')||'',
    temporada:params.get('temporada')||'',destino:params.get('destino')||'',colegio:params.get('colegio')||'',offset:params.get('offset')||'0'});
  const {corte,vendedores,temporadas,contratos,next,filtroVendedores,colegios=[]}=await request('/reportes?'+filters);
  const offset=Number(filters.get('offset'));
  const reportSection=params.get('seccion')==='vendedores'?{seccion:'vendedores'}:{};
  const page=nextOffset=>escape(link({...Object.fromEntries(filters),...reportSection,offset:nextOffset}));
  if (!show(`<a class="at-back" href="${route}">Volver a Comercial</a><h1>${reportSection.seccion?'Vendedores':'Reportes comerciales'}</h1>
    <form class="at-search"><label>Buscar colegio, oportunidad o contrato<input type="search" name="q" maxlength="100" value="${escape(filters.get('q'))}"></label>
      ${filtroVendedores.length?`<label>Vendedor<select name="vendedor">${options([['','Todos'],...filtroVendedores.map(v=>[v,sellerName(v)])],filters.get('vendedor'))}</select></label>`:''}
      <label>Colegio<select name="colegio" aria-label="Colegio exacto">${options([['','Todos'],...colegios.map(row=>[row.id,row.nombre])],filters.get('colegio'))}</select></label>
      <label>Destino del contrato<input type="search" name="destino" maxlength="160" value="${escape(filters.get('destino'))}"></label>
      <label>Temporada de los contratos<input name="temporada" inputmode="numeric" pattern="[1-9][0-9]{3}|sin-temporada" placeholder="Ej. 2027" value="${escape(filters.get('temporada'))}"></label>
      <button type="submit" class="at-button admin-filter-button">Filtrar</button></form>
    ${corte?`<p>Fecha de corte: <time data-report-cutoff datetime="${escape(corte)}">${escape(date(corte))}</time></p>`:''}
    <p>La conversión se calcula sobre oportunidades cerradas. Los filtros de destino y temporada se aplican a los contratos ganados. Si el contrato está firmado, se usan los datos de la firma.</p>
    ${reportTable('Conversión por vendedor',['Vendedor','Oportunidades','Abiertas','Ganadas','Perdidas','Conversión'],
      vendedores.map(row=>{const closed=row.ganadas+row.perdidas;return [escape(sellerName(row.vendedor)),row.oportunidades,row.abiertas,row.ganadas,row.perdidas,
        closed?(row.ganadas/closed).toLocaleString('es-AR',{style:'percent',maximumFractionDigits:1}):'—'];}))}
    ${reportTable('Contratos ganados por temporada',['Temporada','Contratos','Colegios'],
      temporadas.map(row=>[escape(row.temporada||'Sin temporada'),row.contratos,row.colegios]))}
    ${reportTable('Contratos por colegio',['Contrato','Colegio','Vendedor','Temporada','Estimados del grupo','Inscriptos activos','Destino'],
      contratos.map(row=>[`<a href="${escape(link({id:row.id}))}">${escape(row.codigo_contrato||row.titulo)}</a>`,escape(row.colegio),
        escape(sellerName(row.vendedor)),escape(row.temporada||'Sin temporada'),row.pasajeros_esperados??'—',row.inscriptos,escape(row.destino||'—')]))}
    ${contratos.length?'<button class="at-button at-secondary" type="button" data-commercial-export>Exportar contratos filtrados</button> <button class="at-button at-secondary" type="button" data-commercial-export="xlsx">Exportar contratos a Excel</button><p role="status" data-commercial-export-status></p>':''}
    ${offset?`<a class="at-button at-secondary" href="${page(Math.max(0,offset-40))}">Anterior</a>`:''}
    ${next===null?'':`<a class="at-button at-secondary" href="${page(next)}">Siguiente</a>`}`)) return;
  const exportButtons=content.querySelectorAll('[data-commercial-export]');
  for(const exportButton of exportButtons) exportButton.onclick=async()=>{
    const status=content.querySelector('[data-commercial-export-status]');
    exportButton.disabled=true;
    status.textContent='Preparando la exportación…';
    try {
      const query=new URLSearchParams(filters);
      query.set('exportar','1');
      const excel=exportButton.dataset.commercialExport==='xlsx'?await import('./report-export.js?v=20261205-excel-diferido'):null;
      if(!exportButton.isConnected) return;
      if(excel) {
        await excel.requireReportExcel();
        query.set('resumen','1');
      }
      const [result,csv]=await Promise.all([request('/reportes?'+query),import('/assets/js/modules/financial-csv.js')]);
      if(!exportButton.isConnected) return;
      const columns=['Contrato','Colegio','Vendedor','Temporada','Estimados','Inscriptos','Destino'];
      const rows=result.contratos.map(row=>[row.codigo_contrato||row.titulo,row.colegio,sellerName(row.vendedor),row.temporada,
        row.pasajeros_esperados,row.inscriptos,row.destino]);
      if(excel) {
        excel.downloadReport('contratos_comerciales',{titulo:'Contratos comerciales',corte:result.corte,
          filtros:Object.entries(result.filtros||{})},[
          {nombre:'Conversión',columnas:['Vendedor','Oportunidades','Abiertas','Ganadas','Perdidas','Conversión'],
            filas:result.vendedores.map(row=>{
              const closed=row.ganadas+row.perdidas;
              return [sellerName(row.vendedor),row.oportunidades,row.abiertas,row.ganadas,row.perdidas,
                closed?(row.ganadas/closed).toLocaleString('es-AR',{style:'percent',maximumFractionDigits:1}):'—'];
            })},
          {nombre:'Temporadas',columnas:['Temporada','Contratos','Colegios'],
            filas:result.temporadas.map(row=>[row.temporada||'Sin temporada',row.contratos,row.colegios])},
          {nombre:'Contratos',columnas:columns,filas:rows}
        ]);
      } else csv.downloadCsv('contratos-comerciales.csv',[
        [...columns,'Fecha de corte','Filtros aplicados'],
        ...rows.map(row=>[...row,result.corte,csv.csvFilters(result.filtros)].map(csv.csvText))
      ]);
      status.textContent='Exportación preparada.';
    } catch(error){status.textContent=error.message;}
    finally{exportButton.disabled=false;}
  };
  content.querySelector('form').onsubmit=event=>{
    event.preventDefault();
    location.hash=link({vista:'reportes',...reportSection,...Object.fromEntries(new FormData(event.currentTarget))});
  };
}

export async function mountCommercial(root,renderShell) {
  const hash=location.hash;
  const params=new URLSearchParams(hash.split('?')[1]||'');
  renderShell('<section class="attention"><div class="at-content" aria-busy="true"><p role="status">Consultando Comercial…</p></div></section>');
  const content=root.querySelector('.at-content');
  const show=html=>{
    if (location.hash!==hash || !content.isConnected) return false;
    content.innerHTML=html;
    content.setAttribute('aria-busy','false');
    return true;
  };
  if (params.get('vista')==='reportes') return showReport(params,show,content);
  const id=params.get('id');
  if (id) {
    const {oportunidad:row,vendedores,reuniones,propuestas}=await request('/'+encodeURIComponent(id));
    const proposalId=params.get('propuesta');
    if (proposalId) {
      const proposal=propuestas.find(p=>p.id===proposalId);
      if (!proposal) throw new Error('No encontramos esa versión de la propuesta.');
      if (!show(`<a class="at-back" href="${escape(link({id}))}">Volver a la oportunidad</a>
        <article class="at-section" data-commercial-print>
          <p>El Ángel Azul · ${escape(row.colegio)}</p><h1>${escape(proposal.titulo)}</h1>
          <p>Versión ${proposal.revision} · ${escape(proposalStatus(proposal,propuestas[0]))}</p>
          <p>Vigente hasta el ${escape(proposal.vigente_hasta.split('-').reverse().join('/'))}.</p>
          <h2>Viaje y servicios</h2><p class="at-commercial-text">${escape(proposal.alcance)}</p>
          ${proposal.precio_pasajero_centavos ? `<p>Precio por pasajero · ARS ${escape(price(proposal.precio_pasajero_centavos))}</p>` : ''}
          <h2>Condiciones comerciales</h2><p class="at-commercial-text">${escape(proposal.condiciones)}</p>
          ${proposal.autorizada_en?`<p>Autorizada el ${escape(date(proposal.autorizada_en))}</p>`:''}
        </article>
        ${proposal.autorizada_en?`<button type="button" class="admin-pasajeros-primary" data-print-proposal>Imprimir propuesta</button>`:''}`)) return;
      content.querySelector('[data-print-proposal]')?.addEventListener('click',()=>window.print());
      return;
    }
    const entries=Object.entries(states).filter(([key])=>
      (key!=='asignacion'||vendedores.length) && (key!=='ganada'||row.contratos_disponibles.length));
    if (!show(`<a class="at-back" href="${route}">Volver a oportunidades</a>
      <h1>${escape(row.titulo)}</h1><p>${escape(row.colegio)} · ${escape(states[row.estado])} · ${escape(sellerName(row.vendedor))}</p>
      ${row.codigo_contrato?`<p>Contrato grupal: <strong>${escape(row.codigo_contrato)}</strong>
        ${vendedores.length?` · <a href="#/admin/atencion?${new URLSearchParams({vista:'cuenta-grupal',id:row.contrato_id})}">Abrir cuenta grupal</a>`:''}</p>`:''}
      ${['ganada','perdida'].includes(row.estado)?'':`<section class="at-section">
        <h2>Registrar actividad</h2>
        <form data-activity class="admin-pasajeros-form"><fieldset class="admin-payment-fields">
          <label>Tipo<select name="tipo">${options(entries)}</select></label>
          <label data-contract hidden>Contrato grupal<select name="contratoId" disabled>
            <option value="">Seleccioná un contrato</option>
            ${options(row.contratos_disponibles.map(ct=>[ct.id,[ct.codigo_contrato,ct.titulo,ct.curso,ct.division].filter(Boolean).join(' · ')]))}
          </select></label>
          <label data-seller hidden>Vendedor<select name="vendedor" disabled>${options(vendedores.map(v=>[v,sellerName(v)]),row.vendedor)}</select></label>
          <label class="admin-payment-wide">Detalle<textarea name="detalle" required minlength="3" maxlength="2000"></textarea></label>
          <div><button class="admin-pasajeros-primary" type="submit">Guardar actividad</button></div>
        </fieldset><p role="alert"></p></form>
        ${!row.contratos_disponibles.length?'<p>Para marcar la oportunidad como ganada debe haber un contrato grupal activo y disponible para este colegio.</p>':''}
      </section>`}
      ${proposalSection(row,propuestas,vendedores.length>0)}
      <section class="at-section"><h2>Reuniones</h2>
        ${reuniones.map(r=>`<details><summary>${escape(date(r.fecha_hora))} · ${escape(r.lugar)} · ${escape(meetingStatus[r.estado])}</summary>
          ${r.estado==='programada'?meetingForm(r):''}</details>`).join('')}
        ${['ganada','perdida'].includes(row.estado)?'':meetingForm()}
      </section>
      <section class="at-section"><h2>Historial comercial</h2>
        ${row.actividades.map(a=>`<article><h3>${escape(meetingActions[a.datos.accion]||states[a.tipo])}</h3><p>${escape(a.detalle)}</p>
          <small>${escape(date(a.creado_en))} · ${escape(sellerName(a.actor))}${a.datos.fecha?` · ${escape(a.datos.fecha.replace('T',' '))} · ${escape(a.datos.lugar)}`:''}${a.tipo==='asignacion'?' · '+escape(sellerName(a.datos.vendedor)):''}</small></article>`).join('')}
      </section>`)) return;
    const form=content.querySelector('[data-activity]');
    if (form) {
      form.elements.tipo.onchange=()=>{
        for (const [key,field,selector] of [['ganada','contratoId','[data-contract]'],['asignacion','vendedor','[data-seller]']]) {
          const visible=form.elements.tipo.value===key;
          form.querySelector(selector).hidden=!visible;
          form.elements[field].disabled=!visible;
          form.elements[field].required=visible;
        }
      };
      bindSave(form,async values=>{
        await request('/'+encodeURIComponent(id),{...values,version:row.version});
        if (location.hash===hash) await mountCommercial(root,renderShell);
      });
    }
    if (params.get('vista')==='propuestas') content.querySelector('[data-commercial-proposals]')?.scrollIntoView({block:'nearest'});
    const proposalForm=content.querySelector('[data-proposal]');
    if (proposalForm) bindSave(proposalForm,async values=>{
      const saved=await request('/'+encodeURIComponent(id)+'/propuestas',{...values,revision:propuestas[0]?.revision||0});
      if (location.hash===hash) location.hash=link({id,propuesta:saved.id});
    });
    const authorization=content.querySelector('[data-proposal-approval]');
    if (authorization) bindSave(authorization,async values=>{
      await request('/'+encodeURIComponent(id)+'/propuestas/'+encodeURIComponent(propuestas[0].id)+'/autorizar',
        {confirmada:values.confirmada==='on'});
      if (location.hash===hash) await mountCommercial(root,renderShell);
    });
    for (const form of content.querySelectorAll('[data-meeting]')) {
      const meeting=reuniones.find(r=>r.id===form.dataset.meeting);
      if (meeting) form.elements.accion.onchange=()=>{
        const reschedule=form.elements.accion.value==='reprogramar';
        form.querySelectorAll('[data-meeting-slot]').forEach(label=>{
          label.hidden=!reschedule;
          const control=label.querySelector('input');
          control.disabled=!reschedule;
          control.required=reschedule;
        });
      };
      bindSave(form,async values=>{
        const suffix=meeting?'/'+encodeURIComponent(meeting.id):'';
        await request('/'+encodeURIComponent(id)+'/reuniones'+suffix,{...values,version:meeting?.version});
        if (location.hash===hash) await mountCommercial(root,renderShell);
      });
    }
    return;
  }
  const q=params.get('q')||'',state=params.get('estado')||'',offset=Number(params.get('offset')||0);
  const view=params.get('vista')||'';
  const titles={reuniones:'Reuniones informativas',propuestas:'Propuestas comerciales'};
  const {rows,next,vendedores}=await request('?'+new URLSearchParams({q,estado:state,offset}));
  if (!show(`<div class="at-page-head"><h1>${escape(Object.hasOwn(titles,view)?titles[view]:'Comercial estudiantil')}</h1><div class="at-actions"><a class="at-button at-secondary" href="${link({vista:'contactos'})}">Contactos de colegios</a><a class="at-button at-secondary" href="${link({vista:'reportes'})}">Reportes comerciales</a></div></div>
    <details class="at-section" data-meeting-agenda ${view==='reuniones'?'open':''}><summary>Agenda de reuniones</summary>
      <div data-meeting-agenda-content></div>
    </details>
    <details class="at-section"><summary>Nueva oportunidad</summary>
      <form data-school-search class="admin-pasajeros-form"><label>Buscar colegio <input name="q" required minlength="2" maxlength="100"></label>
        <button class="admin-pasajeros-secondary admin-filter-button" type="submit">Buscar en el padrón</button><p role="status"></p></form>
      <form data-create class="admin-pasajeros-form"><fieldset class="admin-payment-fields">
        <label>Colegio<select name="colegioId" required><option value="">Buscá un colegio</option></select></label>
        ${vendedores.length?`<label>Vendedor<select name="vendedor">${options(vendedores.map(v=>[v,sellerName(v)]))}</select></label>`:''}
        <label>Título<input name="titulo" required minlength="3" maxlength="120"></label>
        <label class="admin-payment-wide">Primer contacto<textarea name="detalle" required minlength="3" maxlength="2000"></textarea></label>
        <div><button class="admin-pasajeros-primary" type="submit">Crear oportunidad</button></div>
      </fieldset><p role="alert"></p></form>
    </details>
    <form data-filter class="admin-pasajeros-form"><label>Buscar oportunidad <input name="q" maxlength="100" value="${escape(q)}"></label>
      <label>Estado <select name="estado"><option value="">Todos</option>${options(Object.entries(states).slice(0,5),state)}</select></label>
      <button class="admin-pasajeros-secondary admin-filter-button" type="submit">Filtrar</button></form>
    <section class="at-section"><h2>Oportunidades</h2>
      ${view==='propuestas'?'<p>Elegí una oportunidad para consultar sus propuestas o crear una nueva versión.</p>':''}
      ${rows.map(row=>`<p><a href="${escape(link({id:row.id,...(view==='propuestas'?{vista:view}:{})}))}">${escape(row.titulo)}</a> · ${escape(row.colegio)} · ${escape(states[row.estado])} · ${escape(sellerName(row.vendedor))}</p>`).join('')||'<p>No hay oportunidades con estos filtros.</p>'}
      ${offset?`<a class="at-button at-secondary" href="${escape(link({q,estado:state,vista:view,offset:Math.max(0,offset-40)}))}">Anterior</a>`:''}
      ${next!==null?`<a class="at-button at-secondary" href="${escape(link({q,estado:state,vista:view,offset:next}))}">Siguiente</a>`:''}
    </section>`)) return;
  const agenda=content.querySelector('[data-meeting-agenda]');
  const agendaContent=agenda.querySelector('[data-meeting-agenda-content]');
  let agendaLoading=false;
  let agendaLoaded=false;
  const loadAgenda=async()=>{
    if (!agenda.open || agendaLoading || agendaLoaded) return;
    agendaLoading=true;
    agendaContent.innerHTML='<p role="status">Consultando reuniones…</p>';
    try {
      const {reuniones}=await request('/reuniones');
      if (location.hash!==hash || !agenda.isConnected) return;
      agenda.querySelector('summary').textContent=`Agenda de reuniones (${reuniones.length})`;
      const pending=reuniones.filter(row=>row.pendiente_resultado);
      const future=reuniones.filter(row=>!row.pendiente_resultado);
      const rows=items=>items.map(r=>`<li><a href="${escape(link({id:r.oportunidad_id}))}">${escape(r.colegio)} · ${escape(r.titulo)}</a>
        · ${escape(date(r.fecha_hora))} · ${escape(r.lugar)} · ${escape(sellerName(r.vendedor))}</li>`).join('');
      agendaContent.innerHTML=`
        ${pending.length?`<section aria-label="Reuniones sin resultado"><h2>Reuniones sin resultado</h2>
          <ul>${rows(pending)}</ul></section>`:''}
        ${future.length?`<section aria-label="Próximas reuniones"><h2>Próximas reuniones</h2>
          <ul>${rows(future)}</ul></section>`:''}
        ${reuniones.length?'':'<p>No hay reuniones programadas.</p>'}`;
      agendaLoaded=true;
    } catch (error) {
      if (location.hash===hash && agenda.isConnected) {
        agendaContent.innerHTML=`<p role="alert">${escape(error.message)}</p><button type="button">Volver a intentar</button>`;
        agendaContent.querySelector('button').onclick=loadAgenda;
      }
    } finally {
      agendaLoading=false;
    }
  };
  agenda.addEventListener('toggle',loadAgenda);
  void loadAgenda();
  content.querySelector('[data-filter]').onsubmit=event=>{
    event.preventDefault();
    const filters=new URLSearchParams(new FormData(event.currentTarget));
    if (view) filters.set('vista',view);
    location.hash=link(filters);
  };
  const create=content.querySelector('[data-create]');
  const school=content.querySelector('[data-school-search]');
  school.onsubmit=async event=>{
    event.preventDefault();
    const button=school.querySelector('button'),message=school.querySelector('[role=status]');
    button.disabled=true;
    create.elements.colegioId.replaceChildren(new Option('Seleccioná un colegio',''));
    try {
      const {colegios}=await request('/colegios?'+new URLSearchParams(new FormData(school)));
      for (const row of colegios) create.elements.colegioId.add(new Option(row.nombre,row.id));
      message.textContent=colegios.length?`${colegios.length} colegios encontrados.`:'No encontramos colegios.';
    } catch (error) { message.textContent=error.message; }
    finally { button.disabled=false; }
  };
  bindSave(create,async values=>{
    const result=await request('',values);
    if (location.hash===hash) location.hash=link({id:result.id});
  });
}
