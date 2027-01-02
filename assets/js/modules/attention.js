// Sector independiente: no hidrata ni persiste las colecciones masivas del admin.
(() => {
  let userNames={};
  const sellerName=value=>userNames[value]||value;
  const API='/api/admin/atencion', BASE='/admin/#/admin/atencion';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const decimalUnits=(value,scale=2)=>{
    const units=BigInt(value||0),magnitude=units<0n?-units:units,divisor=10n**BigInt(scale);
    return `${units<0n?'-':''}${magnitude/divisor}.${String(magnitude%divisor).padStart(scale,'0')}`;
  };
  const money=(value,currency='ARS')=>new Intl.NumberFormat('es-AR',{style:'currency',currency}).format(decimalUnits(value));
  const exchangeRate = (micros, group = true) => new Intl.NumberFormat('es-AR',{
    useGrouping:group,minimumFractionDigits:2,maximumFractionDigits:6
  }).format(decimalUnits(micros,6));
  const unallocatedWithdrawal = row => BigInt(row.cobrado_centavos) -
    BigInt(row.retencion_centavos) - BigInt(row.devolucion_centavos);
  const date=v=>v?new Intl.DateTimeFormat('es-AR',{timeZone:'America/Argentina/Cordoba',dateStyle:'short',...(String(v).includes('T')?{timeStyle:'short',hourCycle:'h23'}:{})}).format(new Date(String(v).length===10?v+'T12:00:00Z':v)):'Sin datos';
  // Un importe que el perfil no recibe no se muestra: como cero parecería un dato.
  const knownAmounts=rows=>rows.filter(([,value])=>value!==undefined).map(([name,value])=>[name,money(value)]);
  // Cuotas del plan que nacerían vencidas: pasó su fecha o ya es 16 de su mes. Lo pagado se acredita desde la primera.
  // Quien se inscribe después del 15 tiene hasta el 16 del mes siguiente para la cuota de ese mes.
  const overdueNotice=(rows,paid=0,currency='ARS',enrolling=false)=>{
    const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Cordoba',dateStyle:'short'}).format(new Date());
    let credit=BigInt(paid),count=0,debt=0n;
    for(const row of rows||[]) {
      const amount=BigInt(row.monto_centavos),applied=credit<amount?credit:amount;
      credit-=applied;
      if(enrolling&&today.slice(8)>'15'&&row.vencimiento.slice(0,7)===today.slice(0,7)) continue;
      if((row.vencimiento<today||row.vencimiento.slice(0,8)+'16'<=today)&&applied<amount) { count++; debt+=amount-applied; }
    }
    return count?`<p class="at-notice" data-at-overdue role="status">Atención: ${count} de las ${rows.length} cuotas de este plan ya ${count===1?'venció':'vencieron'} y suman ${money(debt,currency)} sin pagar. El pasajero empieza con esa deuda y puede quedar suspendido por mora. Si no corresponde, usá un plan con fechas nuevas.</p>`:'';
  };
  // La cuenta reincorporada conserva el nombre del plan anterior; sus cuotas son otras.
  const accountPlan=account=>{
    if(!account.cuenta?.reincorporacion_id) return account.cuenta?.plan_nombre;
    const count=account.cuotas.filter(quota=>/^Reincorporación /.test(quota.concepto)).length;
    return `Reincorporación en ${count} ${count===1?'cuota':'cuotas'}`;
  };
  const paymentMeans={efectivo:'Efectivo',transferencia:'Transferencia',tarjeta:'Tarjeta',mercado_pago:'Mercado Pago',qr:'QR de otro proveedor',otro:'Otro'};
  const label=v=>({pendiente:'Pendiente',revisada:'Revisada',observada:'Observada',aprobada:'Aprobada',rechazada:'Rechazada',duplicada:'Duplicada',activo:'Activo',baja:'Baja',vencida:'Vencida',cancelada:'Cancelada por baja',pagada:'Pagada',confirmado:'Confirmado',anulado:'Anulado',completa:'Completa',cargada:'Cargada'}[v]||v||'Sin datos');
  const badge=v=>`<span class="at-badge at-${esc(['observada','vencida','rechazada','aprobada','pagada','anulado'].includes(v)?v:'neutral')}">${esc(label(v))}</span>`;
  const icon=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${({arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',back:'<path d="M19 12H5m5-5-5 5 5 5"/>',search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',plus:'<path d="M12 5v14M5 12h14"/>',logout:'<path d="M10 4H4v16h6m4-12 4 4-4 4m-5-4h11"/>',file:'<path d="M14 3H5v18h14V8l-5-5Zm0 0v5h5M8 13h8M8 17h5"/>'})[name]||''}</svg>`;
  const link=(view,extra={})=>BASE+'?'+new URLSearchParams({vista:view,...extra});
  const dl=items=>`<dl class="at-data">${items.map(([key,value])=>`<div><dt>${esc(key)}</dt><dd>${esc(value||'Sin datos')}</dd></div>`).join('')}</dl>`;
  function bindAccountExport(content, rows, filename) {
    const button=content.querySelector('[data-export-account]');
    if(!button) return;
    button.onclick=async()=>{
      button.disabled=true;
      const status=content.querySelector('[data-export-message]');
      status.textContent='';
      try {
        const csv=await import('/assets/js/modules/financial-csv.js');
        const data=await rows(csv);
        if(button.isConnected) csv.downloadCsv(filename,data);
      } catch (_) {
        if(status.isConnected) status.textContent='No pudimos generar el archivo. Volvé a intentar.';
      } finally {
        button.disabled=false;
      }
    };
  }
  function deadlineNotice(plan,deadline) {
    if (!deadline) return '';
    const latest=plan?.cronograma?.reduce((last,quota)=>{
      const end=quota.segundo_vencimiento||quota.vencimiento;
      return end>last?end:last;
    },'');
    return latest>deadline?`<p class="at-notice">El plan tiene vencimientos después de la fecha límite del contrato (${date(deadline)}). Último vencimiento: ${date(latest)}.</p>`:'';
  }
  function quotaPrice(quota) {
    const included=Number(quota.recargo_incluido_centavos),left=Number(quota.recargo_restante_centavos||0);
    return money(quota.precio_centavos)+(included>0?`<small>Incluye ${money(included)} de recargo</small>`
      :left>0?`<small>Desde el ${date(quota.recargo_desde)}: ${money(Number(quota.precio_centavos)+left)}</small>`:'');
  }
  function accountDelinquency(account) {
    if (account.baja) return '';
    const mora=account.mora;
    const trigger=mora?.cuota_incumplimiento;
    const suspension=trigger ? `<p>Último incumplimiento el ${date(mora.ultimo_incumplimiento)}. Cuota ${esc(trigger.numero)} con vencimiento el ${date(trigger.vencimiento)}.</p>` : '';
    if (mora?.estado==='pendiente_rehabilitacion') {
      return '<p class="at-notice">Cuotas vencidas pagadas. Falta la rehabilitación de Caja.</p>'+suspension;
    }
    const overdue=account.cuotas.filter(q=>q.estado==='vencida');
    if (!overdue.length) return '';
    const total=overdue.reduce((sum,q)=>sum+BigInt(q.a_pagar_centavos),0n);
    const surcharge=total-overdue.reduce((sum,q)=>sum+BigInt(q.pendiente_centavos),0n);
    const message=mora?.estado==='suspendido'?'Viaje suspendido por mora.':'';
    const next=mora?.proxima_suspension;
    return `<p class="at-notice">${message?`<strong>${message}</strong> `:''}Saldo de cuotas vencidas: <strong>${money(total,account.cuenta.moneda)}</strong>${surcharge>0n?`, incluye ${money(surcharge,account.cuenta.moneda)} de recargo`:''}.
      ${next?`Suspensión prevista el ${date(next)} si la cuota sigue impaga.`:''}</p>${suspension}`;
  }
  const decisionState = {pendiente:'Pendiente de decisión',autorizada:'Autorizada por el dueño',rechazada:'Rechazada'};
  const withdrawalState = {...decisionState,cancelada:'Cancelada'};
  const withdrawalTitle = row=>row.canal==='automatica'?'Dada por el sistema':withdrawalState[row.estado];
  const refinanceState={...decisionState,aplicada:'Aplicada',reemplazada:'Reemplazada'};
  const NOTE_ATTEMPT_PREFIX='eaa-attention-note:';
  const noteAttempts=new Map();
  const validNoteId=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
  function clearNoteAttempts(keepUser='') {
    const keepPrefix=keepUser?NOTE_ATTEMPT_PREFIX+keepUser+':':null;
    for(const key of noteAttempts.keys()) if(!keepPrefix||!key.startsWith(keepPrefix)) noteAttempts.delete(key);
    try {
      const keys=Array.from({length:sessionStorage.length},(_,index)=>sessionStorage.key(index));
      for(const key of keys) if(key?.startsWith(NOTE_ATTEMPT_PREFIX)&&(!keepPrefix||!key.startsWith(keepPrefix))) sessionStorage.removeItem(key);
    } catch { /* Sin storage se conserva el intento durante esta página. */ }
  }
  function noteAttemptKey(actor,kind,id) {
    return /^[a-z][a-z0-9_]{2,31}$/.test(actor||'')&&['fichas','pasajeros'].includes(kind)&&validNoteId(id)
      ? NOTE_ATTEMPT_PREFIX+actor+':'+kind+':'+id.toLowerCase() : null;
  }
  function readNoteAttempt(key) {
    if(!key) return null;
    if(noteAttempts.has(key)) return noteAttempts.get(key);
    try {
      const id=sessionStorage.getItem(key);
      if(validNoteId(id)) {noteAttempts.set(key,id);return id;}
    } catch { /* El formulario sigue disponible. */ }
    return null;
  }
  function writeNoteAttempt(key,preferredId) {
    if(!key) return null;
    try {
      // Leer primero: una lectura bloqueada al montar no significa que no
      // exista un guardado anterior. Nunca reemplazar ese UUID al recuperarla.
      const previous=sessionStorage.getItem(key);
      const id=validNoteId(previous)?previous:preferredId;
      sessionStorage.setItem(key,id);
      if(sessionStorage.getItem(key)!==id) return null;
      noteAttempts.set(key,id);
      return id;
    } catch { return null; }
  }

  function removeNoteAttempt(key,id) {
    if(!key||readNoteAttempt(key)!==id) return;
    noteAttempts.delete(key);
    try {sessionStorage.removeItem(key);} catch { /* El servidor conserva el resultado. */ }
  }
  let generation=0;
  // Atención consulta: el servidor rechaza sus cambios y acá no se ofrecen.
  let readOnly=false;
  async function request(path,body){let response;try{response=await fetch(path,{credentials:'same-origin',cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});}catch(_){throw Error('No recibimos confirmación. Revisá la conexión y volvé a consultar antes de repetir el cambio.');}
    if(response.status===401) {
      window.dispatchEvent(new Event('eaa-admin-session-lost'));
      throw Object.assign(Error('Tu sesión terminó. Ingresá de nuevo.'),{status:401});
    }
    const data=await response.json().catch(()=>null);
    if(!response.ok||!data?.ok)throw Object.assign(Error(data?.error||'No pudimos consultar Atención. Volvé a intentar.'),{status:response.status});if(data.nombresUsuarios)userNames=data.nombresUsuarios;return data;
  }
  const withdrawalChannel={presencial:'Presencial',escrito:'Escrito',automatica:'Automática por mora'};
  function table(headers,rows){return `<div class="at-table-scroll" tabindex="0" role="region" aria-label="Tabla de ${esc(headers[0].toLowerCase())}"><table><thead><tr>${headers.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;}
  // «Bajas previstas»: consultarla nunca da una baja. La da la tarea diaria, si Total la encendió.
  function pauseForm(row,today){
    return row.pausa?`<details><summary>Pausa hasta el ${date(row.pausa.hasta)}</summary>
        <form data-withdrawal-pause="${esc(row.id)}" data-levantar class="at-note-form"><fieldset>
          <button type="submit" class="at-button at-secondary">Levantar la pausa</button></fieldset><p role="alert"></p></form></details>`
      :`<details><summary>Pausar la baja</summary>
        <form data-withdrawal-pause="${esc(row.id)}" class="at-note-form"><fieldset>
          <label>Hasta qué día<input type="date" name="hasta" min="${esc(today)}" required></label>
          <label>Qué se acordó<textarea name="motivo" required minlength="3" maxlength="500" rows="2"></textarea></label>
          <button type="submit" class="at-button at-secondary">Guardar la pausa</button></fieldset><p role="alert"></p></form></details>`;
  }
  function automaticWithdrawals(data,filtered){
    const {automatica:auto,resumen}=data,count=resumen.corresponde,last=auto.ultima;
    const runs={en_curso:'sin terminar',completa:'completa',con_errores:'con errores: lo que faltó se reintenta en la próxima',
      frenada:`frenada: había ${last?.previstas} para baja, más que el límite, y no se dio ninguna`,sin_calendario:'sin calendario de feriados: no se dio ninguna'};
    const idle=auto.activa&&(!last||Date.parse(data.hoy)-Date.parse(last.fecha)>86400000);
    const bajas=n=>`${n} ${n===1?'baja':'bajas'}`;
    const confirm=`<label class="at-check"><input type="checkbox" required> Revisé la lista y confirmo ${bajas(count)}.</label>`;
    return `<div class="at-notice" data-planned-withdrawals>
      <p><strong>${auto.activa?'La baja automática está encendida.':'La baja automática está apagada: el sistema no da ninguna baja por su cuenta.'}</strong> Consultar esta pantalla no da bajas.</p>
      <p>Si la misma cuota sigue impaga, la baja corresponde 5 días hábiles después del 15 del segundo mes. No cuentan sábados, domingos ni feriados. Si pagó una parte de la cuota, la decide una persona.</p>
      <p>Al ${date(data.hoy)}: para baja, ${resumen.corresponde} · previstas, ${resumen.prevista} · a revisar, ${resumen.revisar} · quedarían afuera, ${resumen.afuera}.</p>
      ${auto.calendario?'':`<p role="alert"><strong>Falta el calendario de feriados de ${auto.anio}.</strong> Hasta que Total lo cargue, el sistema no da bajas y las fechas de ${auto.anio} pueden correrse.</p>`}
      ${last?`<p ${last.estado==='completa'?'':'role="alert"'}>Última corrida, el ${date(last.fecha)}: ${runs[last.estado]}.${['completa','con_errores'].includes(last.estado)?` Bajas dadas: ${last.dadas}.`:''}${last.estado==='frenada'&&auto.activa?' Total tiene que revisar la lista y confirmarla.':''}</p>`:''}
      ${idle?`<p role="alert">La tarea diaria no está corriendo${last?` desde el ${date(last.fecha)}`:' todavía'}. Revisá su programación en el hosting.</p>`:''}
    </div>
    ${data.permisos.configurar?`<details class="at-conditions" data-automatic-withdrawals><summary>Configurar la baja automática</summary>
      ${filtered?'<p>Para encenderla o confirmar la lista, quitá primero la búsqueda y el filtro de contrato.</p>'
      :!auto.activa||count>auto.limite?`<form data-automatic-switch="true" class="at-note-form"><fieldset>
        <p>Hoy se ${count===1?'daría':'darían'} ${bajas(count)}, también a quienes ya debían dos meses. La tarea diaria las da en su próxima corrida.</p>
        <p><strong>Cargá las transferencias antes de la hora de la tarea diaria.</strong> Si alguien pagó en término y el pago se carga después de la baja, tiene que reincorporarse.</p>
        <label>Límite por día<input type="number" name="limite" min="1" max="200" step="1" value="${auto.limite}" required></label>
        <p>Si un día hay más bajas que ese límite, no se da ninguna y se avisa acá. La única excepción es el número que confirmás ahora, que vale una semana.</p>
        ${confirm}
        <button type="submit" class="at-button">${auto.activa?'Confirmar':'Encender con'} ${bajas(count)}</button></fieldset><p role="alert"></p></form>`:`<p>Encendida por ${esc(auto.actor)}. Límite por día: ${auto.limite}.</p>`}
      ${auto.activa?`<form data-automatic-switch="false" class="at-note-form"><fieldset><button type="submit" class="at-button at-secondary">Apagar la baja automática</button></fieldset><p role="alert"></p></form>`:''}
      <form data-holidays class="at-note-form"><fieldset>
        <label>Año de los feriados<select name="anio">${[auto.anio,auto.anio+1].map(year=>`<option>${year}</option>`).join('')}</select></label>
        <label>Feriados del año, uno por línea con su fecha y nombre<textarea name="feriados" rows="6" required placeholder="25/12/${auto.anio} Navidad"></textarea></label>
        <label>Página oficial de donde salieron<input name="fuente" required minlength="3" maxlength="300" value="https://www.argentina.gob.ar/feriados"></label>
        <label class="at-check"><input type="checkbox" required> Es la lista completa del año. Reemplaza a la anterior.</label>
        <button type="submit" class="at-button at-secondary">Guardar los feriados</button></fieldset><p role="alert"></p></form>
    </details>`:''}`;
  }
  function bindAutomaticWithdrawals(content,count){
    const bind=(selector,path,body)=>{
      for(const form of content.querySelectorAll(selector)) form.onsubmit=async event=>{
        event.preventDefault();
        const fields=form.querySelector('fieldset'),error=form.querySelector('[role=alert]');
        if(fields.disabled) return;
        error.textContent='';
        try {
          const payload=body(form,Object.fromEntries(new FormData(form)));
          fields.disabled=true;
          await request(API+'/mora/'+path,payload);
          if(form.isConnected) window.dispatchEvent(new HashChangeEvent('hashchange'));
        } catch(failure) { error.textContent=failure.message; fields.disabled=false; }
      };
    };
    bind('[data-automatic-switch]','bajas-automaticas',(form,values)=>form.dataset.automaticSwitch==='true'
      ?{activa:true,limite:Number(values.limite),confirmadas:count}:{activa:false});
    bind('[data-withdrawal-pause]','pausas',(form,values)=>({pasajeroId:form.dataset.withdrawalPause,...('levantar' in form.dataset?{levantar:true}:values)}));
    bind('[data-holidays]','feriados',(form,values)=>({anio:Number(values.anio),fuente:values.fuente,completo:true,
      feriados:values.feriados.split('\n').map(line=>line.trim()).filter(Boolean).map(line=>{
        const match=/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(.+)$/.exec(line);
        if(!match) throw Error(`Revisá esta línea: «${line}». Va la fecha como 25/12/${values.anio} y después el nombre.`);
        return {fecha:`${match[3]}-${match[2].padStart(2,'0')}-${match[1].padStart(2,'0')}`,nombre:match[4]};
      })}));
  }
  function plannedWithdrawalRow(row,today,canPause){
    const states={corresponde:['Correspondería la baja','vencida'],prevista:['Prevista si no paga','neutral'],
      revisar:['A revisar','neutral'],afuera:['Quedaría afuera','neutral']};
    const reasons={
      pago_sin_imputar:`Tiene ${money(row.sin_imputar_centavos,row.moneda)} pagados sin imputar a una cuota.`,
      comprobante_sin_revisar:'Hay un comprobante de pago sin revisar.',
      pago_parcial:'Pagó una parte de la cuota: la baja la decide una persona.',
      cuota_anterior_al_alta:'La cuota es de un mes anterior a la inscripción: la baja la decide una persona.',
      pausada:`Pausada hasta el ${date(row.pausa?.hasta)}: ${row.pausa?.motivo}`,
      liberado:'Tiene un cupo de liberado.',tramite_en_curso:'Tiene una baja o una refinanciación en trámite.',
      contrato_inactivo:'El contrato no está activo.',
      viaje_salido:row.salida<=today?`El viaje ya salió el ${date(row.salida)}.`:`El viaje sale el ${date(row.salida)}, antes de la baja.`
    };
    const [title,tone]=states[row.situacion];
    return `<tr><td><strong>${esc(row.apellido)}, ${esc(row.nombre)}</strong><small>${esc([row.colegio,row.codigo_contrato].filter(Boolean).join(' · '))}</small></td>
      <td>${row.cuota.numero}<small>${esc(row.cuota.concepto)}</small><small>Vencimiento: ${date(row.cuota.vencimiento)}</small></td>
      <td><small>En mora desde el ${date(row.mora_desde)}</small><small>15 del segundo mes: ${date(row.segundo_15)}</small></td>
      <td>${money(row.cuota.a_pagar_centavos,row.moneda)}${Number(row.cuota.recargo_centavos)>0?`<small>Incluye ${money(row.cuota.recargo_centavos,row.moneda)} de recargo</small>`:''}${row.vencido_centavos!==row.cuota.a_pagar_centavos?`<small>Total vencido: ${money(row.vencido_centavos,row.moneda)}</small>`:''}</td>
      <td>${date(row.baja_desde)}${row.sin_calendario?'<small>Puede correrse: faltan los feriados de ese año</small>':''}</td>
      <td><span class="at-badge at-${tone}">${title}</span>${row.motivos.map(reason=>`<small>${esc(reasons[reason])}</small>`).join('')}</td>
      <td><a href="${link('pasajeros',{id:row.id,seccion:'cuenta'})}">Ver cuenta</a>${canPause?pauseForm(row,today):''}</td></tr>`;
  }
  function pager(params,next,pageSize=40){const offset=Number(params.get('offset')||0);return `<nav class="at-pagination" aria-label="Páginas de resultados">${offset?`<a class="at-button at-secondary" href="${esc(link(params.get('vista'),{q:params.get('q')||'',estado:params.get('estado')||'',...(params.has('vendedor')?{vendedor:params.get('vendedor')}:{}),...(params.has('pendiente')?{pendiente:params.get('pendiente')}:{}),...(params.has('contrato')?{contrato:params.get('contrato')}:{}),...(params.has('seccion')?{seccion:params.get('seccion')}:{}),...(params.has('anio')?{anio:params.get('anio')}:{}),offset:Math.max(0,offset-pageSize)}))}">Anterior</a>`:''}<span>Página ${Math.floor(offset/pageSize)+1}</span>${next!==null?`<a class="at-button at-secondary" href="${esc(link(params.get('vista'),{q:params.get('q')||'',estado:params.get('estado')||'',...(params.has('vendedor')?{vendedor:params.get('vendedor')}:{}),...(params.has('pendiente')?{pendiente:params.get('pendiente')}:{}),...(params.has('contrato')?{contrato:params.get('contrato')}:{}),...(params.has('seccion')?{seccion:params.get('seccion')}:{}),...(params.has('anio')?{anio:params.get('anio')}:{}),offset:next}))}">Siguiente</a>`:''}</nav>`;}
  async function mount(root,renderShell,{canManagePassenger=false,canDecide=canManagePassenger,verFichaMedica=false,reviewDraft=null,actor='',soloConsulta=readOnly}={}){readOnly=soloConsulta;if(actor)clearNoteAttempts(actor);const token=++generation,hash=location.hash,active=()=>token===generation&&hash===location.hash&&root.isConnected;
    const params=new URLSearchParams(hash.split('?')[1]||''),view=params.get('vista')||'inicio';
    if(validNoteId(params.get('id'))) params.set('id',params.get('id').toLowerCase());
    const listParams=Object.fromEntries(['q','estado','pendiente','contrato','offset','seccion']
      .filter(key=>params.has(key)).map(key=>[key,params.get(key)]));
    const passengerList = {...listParams};
    delete passengerList.seccion;
    if (params.get('lista')==='cuenta') passengerList.seccion='cuenta';
    const tabs = [['inicio','Inicio'],['fichas','Inscripciones'],['pasajeros','Pasajeros'],...(readOnly?[]:[['alta','Nueva ficha']]),['cuenta-grupal','Cuenta grupal'],['registro','Registro'],['mora','Seguimiento de mora'],['recordatorios','Recordatorios'],['refinanciaciones','Refinanciaciones'],['bajas','Bajas']];
    renderShell(`<nav class="admin-section-tabs" aria-label="Secciones de Atención">
      ${tabs.map(([id,title]) => `<a href="${link(id)}" ${view===id?'class="is-active" aria-current="page"':''}>${esc(title)}</a>`).join('')}
    </nav><div class="attention"><section class="at-content" aria-busy="true"><p role="status">Consultando Atención…</p></section></div>`);
    const content=root.querySelector('.at-content');
    const show=html=>{if(!active())return false;content.innerHTML=html;content.setAttribute('aria-busy','false');const heading=content.querySelector('h1');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}return true;};
    try{
      if(view==='inicio'){
        const d=await request(API+'/inicio');
        const alerts=d.alertas_mora?.length?`<section class="at-section" aria-label="Alertas de mora activas">
          <h2>Alertas de mora activas</h2>
          <ul>${d.alertas_mora.map(row=>`<li>
            <a href="${link('pasajeros',{id:row.id,seccion:'cuenta'})}">${esc(row.apellido)}, ${esc(row.nombre)}</a>
            · ${row.estado==='suspendido'?'Suspendido por mora':'Rehabilitación pendiente de Caja'}
            ${row.ultimo_incumplimiento?`· Incumplimiento del ${date(row.ultimo_incumplimiento)}`:''}
            ${row.observado_el?`· Estado registrado el ${date(row.observado_el)}`:''}
          </li>`).join('')}</ul>
          <a href="${link('mora')}">Ver todos los casos de mora</a>
        </section>`:'';

        show(`<div class="at-page-head"><div><h1>${params.get('vista')==='inicio'?'Solicitudes':'Todo listo para atender'}</h1><p>Revisá las fichas, encontrá al pasajero y seguí cada conversación.</p></div>${readOnly?'':`<a class="at-button" href="${link('alta')}">${icon('plus')}Nueva ficha</a>`}</div><div class="at-queues"><h2>Para continuar hoy</h2>${[['fichas',{estado:'pendiente'},'Inscripciones por revisar',d.pendientes,'pendiente'],['fichas',{estado:'revisada'},'Revisadas: falta aprobar',d.revisadas,'revisada'],['fichas',{estado:'observada'},'Para conversar con la familia',d.observadas,'observada'],['pasajeros',{},'Pasajeros registrados',d.pasajeros,'neutral'],...(d.controles_liberados_pendientes>0?[['cuenta-grupal',{seccion:'liberados',pendiente:'liberados'},'Controles de liberados pendientes',d.controles_liberados_pendientes,'pendiente']]:[]),...(d.aprobaciones_incompletas>0?[['fichas',{estado:'aprobacion_parcial'},'Aprobaciones incompletas',d.aprobaciones_incompletas,'observada']]:[]),...(d.vinculos_inconsistentes>0?[['fichas',{estado:'vinculo_inconsistente'},'Fichas con vínculo inconsistente',d.vinculos_inconsistentes,'observada']]:[])].map(([v,filter,title,n,state])=>`<a class="at-queue" href="${esc(link(v,filter))}"><span>${esc(title)}</span><span class="at-queue-end"><strong>${n}</strong>${icon('arrow')}</span></a>`).join('')}<a class="at-queue" href="${link('mora')}"><span>Seguimiento de mora<small>Cuotas vencidas y rehabilitaciones pendientes</small></span><span class="at-queue-end"><strong aria-label="${d.cuentas_con_vencidas} cuentas con cuotas vencidas">${d.cuentas_con_vencidas}</strong>${icon('arrow')}</span></a><a class="at-queue" href="${link('recordatorios',{plazo:'hoy'})}"><span>Recordatorios para hoy<small>Incluye los seguimientos vencidos</small></span><span class="at-queue-end"><strong>${d.recordatorios_hoy}</strong>${icon('arrow')}</span></a></div>${alerts}<div data-at-upcoming-suspensions></div><section class="at-section"><h2>Solicitudes de las familias</h2><div class="at-actions"><a class="at-button at-secondary" href="${link('bajas')}">Consultar bajas</a> <a class="at-button at-secondary" href="${link('refinanciaciones')}">Consultar refinanciaciones</a></div></section><section class="at-guidance"><h2>Una familia, toda su información</h2><p>Buscá por apellido, documento, colegio o contrato. Desde el pasajero podés consultar sus cuotas y pagos y anotar lo conversado en persona.</p><p>Los cobros se registran en Caja. Cambiar un plan o solicitar una baja requiere consultar al dueño.</p></section>`);
        if(d.cuentas_con_vencidas>0 && active()) {
          const upcoming=content.querySelector('[data-at-upcoming-suspensions]');
          const destination=link('mora',{estado:'proxima'});
          const refreshUpcoming=async()=>{
            upcoming.innerHTML='<p role="status">Consultando suspensiones próximas…</p>';
            try {
              const {rows}=await request(API+'/mora?estado=proxima&limite=5');
              if(!active()||!upcoming.isConnected) return;
              if(rows.length) {
                upcoming.innerHTML=`<section class="at-section" aria-label="Suspensiones próximas">
                  <h2>Suspensiones próximas</h2>
                  <ul>${rows.map(row=>`<li>
                    <a href="${link('pasajeros',{id:row.id,seccion:'seguimiento'})}">${esc(row.apellido)}, ${esc(row.nombre)}</a>
                    · ${date(row.proxima_suspension)}</li>`).join('')}</ul>
                  <a href="${destination}">Ver suspensiones previstas en los próximos 3 días</a>
                </section>`;
              } else {
                upcoming.replaceChildren();
              }
            } catch(error) {
              if(error.status!==401&&active()&&upcoming.isConnected) {
                upcoming.innerHTML=`<p role="status">No pudimos consultar las suspensiones próximas.
                  <a href="${destination}">Abrir Seguimiento de mora</a></p>
                  <button type="button" class="at-button at-secondary" data-retry-upcoming>Reintentar suspensiones próximas</button>`;
                upcoming.querySelector('[data-retry-upcoming]').onclick=refreshUpcoming;
              }
            }
          };
          await refreshUpcoming();
        }
      }else if(view==='recordatorios'){
        const offset=params.get('offset')||'0';
        const state=params.get('estado')||'pendientes';
        const completed=state==='realizados';
        const due=params.get('plazo')||'';
        const refresh=async (feedback='')=>{
          const data=await request(API+'/recordatorios?'+new URLSearchParams({offset,estado:state,plazo:due}));
          if(!show(`<div class="at-page-head"><div><h1>Recordatorios</h1>
            <p>Seguimientos programados con las familias.</p></div></div>
            <nav class="at-tabs" aria-label="Estado de recordatorios">
              <a href="${link('recordatorios')}" ${!completed&&!due?'aria-current="page"':''}>Pendientes</a>
              <a href="${link('recordatorios',{plazo:'hoy'})}" ${due?'aria-current="page"':''}>Hoy y vencidos</a>
              <a href="${link('recordatorios',{estado:'realizados'})}" ${completed?'aria-current="page"':''}>Realizados</a>
            </nav>
            <p data-reminder-status role="status">${esc(feedback)}</p>
            ${data.rows.length?table(['Fecha programada','Seguimiento','Registró',...(readOnly&&!completed?[]:[completed?'Realizado por':'Acciones'])],data.rows.map(row=>{
              const destination=row.pasajero_id?link('pasajeros',{id:row.pasajero_id,seccion:'seguimiento'})
                :link('fichas',{id:row.ficha_id});
              const name=row.pasajero||[row.pasajero_apellido,row.pasajero_nombre].filter(Boolean).join(', ');
              const schedule=row.recordar_el<data.hoy?'Vencido':row.recordar_el===data.hoy?'Hoy':'Programado';
              return `<tr><td>${date(row.recordar_el)}${completed?'':`<small>${schedule}</small>`}</td>
                <td><a href="${esc(destination)}">${esc(name)}</a><small>${esc(row.texto)}</small></td>
                <td>${esc(row.actor_username)}</td>${completed?`<td>${esc(row.completado_por)}<small>${date(row.completado_en)}</small></td>`:readOnly?'':`<td><button type="button" class="at-button at-secondary"
                data-complete-reminder="${esc(row.nota_id)}">Marcar realizado</button></td>`}</tr>`;
            })):`<p>No hay recordatorios ${completed?'realizados':'pendientes'} en esta página.</p>`}
            ${pager(params,data.next,40)}`))return;
          for(const button of content.querySelectorAll('[data-complete-reminder]')) button.onclick=async()=>{
            button.disabled=true;
            try {
              await request(API+'/recordatorios/'+encodeURIComponent(button.dataset.completeReminder)+'/completar',{});
              await refresh('Recordatorio realizado.');
            } catch(error) {
              if(active()) content.querySelector('[data-reminder-status]').textContent=error.message;
            } finally {button.disabled=false;}
          };
        };
        await refresh();
      }else if(view==='refinanciaciones'){
        const state=params.get('estado')||'pendiente';
        const query=new URLSearchParams({q:params.get('q')||'',estado:state,offset:params.get('offset')||'0'});
        const data=await request(API+'/refinanciaciones?'+query);
        const rows=data.rows.map(row=>`<tr><td>${esc(row.apellido)}, ${esc(row.nombre)}<small>${esc(row.colegio)}</small></td>
          <td>${esc(row.codigo_contrato)}</td><td>${date(row.registrada_en)}</td><td>${esc(refinanceState[row.estado])}</td>
          <td><a href="${link('pasajeros',{id:row.pasajero_id,seccion:'refinanciaciones'})}">Abrir solicitud</a></td></tr>`);
        if(!show(`<h1>Refinanciaciones</h1><form class="at-search">
          <label>Buscar pasajero, colegio o contrato<input type="search" name="q" maxlength="100" value="${esc(query.get('q'))}"></label>
          <label>Estado<select name="estado">${Object.entries(refinanceState).map(([key,title])=>`<option value="${key}" ${state===key?'selected':''}>${esc(title)}</option>`).join('')}</select></label>
          <button type="submit" class="at-button admin-filter-button">Filtrar</button></form>
          ${rows.length?table(['Pasajero','Contrato','Fecha','Estado','Acceso'],rows):'<p>No hay solicitudes con estos filtros.</p>'}
          ${pager(params,data.next)}`))return;
        content.querySelector('form').onsubmit=event=>{
          event.preventDefault();
          location.hash=link('refinanciaciones',Object.fromEntries(new FormData(event.currentTarget))).split('#')[1];
        };
      }else if(view==='bajas'){
        const state = params.get('estado')||'pendiente';
        const query = new URLSearchParams({q:params.get('q')||'',estado:state,offset:params.get('offset')||'0'});
        const data = await request(API+'/bajas?'+query);
        const rows = data.rows.map(row=>`<tr><td><strong>${esc(row.apellido)}, ${esc(row.nombre)}</strong><small>${esc([row.colegio,row.codigo_contrato].filter(Boolean).join(' · '))}</small></td>
          <td>${date(row.registrada_en)}</td><td>${withdrawalChannel[row.canal]}</td>
          <td>${esc(withdrawalTitle(row))}</td><td><a href="${link('pasajeros',{id:row.pasajero_id,seccion:'bajas'})}">Abrir solicitud</a></td></tr>`);
        if(!show(`<div class="at-page-head"><div><h1>Solicitudes de baja</h1><p>Consultá los pedidos de las familias y la decisión del dueño.</p></div></div>
          <form class="at-search"><label>Buscar por pasajero, colegio o contrato<input type="search" name="q" maxlength="100" value="${esc(params.get('q'))}"></label>
            <label>Estado<select name="estado">${Object.entries(withdrawalState).map(([key,text])=>`<option value="${key}" ${key===state?'selected':''}>${text}</option>`).join('')}</select></label>
            <button class="at-button admin-filter-button" type="submit">Buscar</button></form>
          ${rows.length?table(['Pasajero','Registro','Canal','Estado','Acciones'],rows):'<div class="at-empty"><h2>No hay solicitudes con estos filtros</h2></div>'}
          ${pager(params,data.next,20)}`))return;
        content.querySelector('form').onsubmit=event=>{event.preventDefault();location.hash=link('bajas',Object.fromEntries(new FormData(event.currentTarget))).split('#')[1];};
      }else if(view==='mora'){
        const contract=params.get('contrato')||'';
        const query = new URLSearchParams({q:params.get('q')||'',offset:params.get('offset')||'0',contrato:contract,estado:params.get('estado')||''});
        const planned=params.get('estado')==='bajas-previstas';
        const data = await request(API+(planned?'/mora/bajas-previstas?':'/mora?')+query);
        const states = {suspendido:'Suspendido por mora',pendiente_rehabilitacion:'Rehabilitación pendiente de Caja',
          cuotas_vencidas:'Cuotas vencidas',al_dia:'Cuota por vencer'};
        const rows = data.rows.map(row=>{
          if(planned) return plannedWithdrawalRow(row,data.hoy,data.permisos.pausar);
          const days=(Date.parse(row.proxima_suspension)-Date.parse(data.hoy))/86400000;
          return `<tr><td><strong>${esc(row.apellido)}, ${esc(row.nombre)}</strong>
          <small>${esc([row.colegio,row.codigo_contrato].filter(Boolean).join(' · '))}</small></td>
          <td>${esc(states[row.estado_mora] || 'Cuotas vencidas')}
            ${days>=1&&days<=3?`<small><strong>${days===1?'Suspensión prevista mañana':`Suspensión prevista en ${days} días`}</strong></small>`:''}
            ${row.proxima_suspension?`<small>Suspensión prevista el ${date(row.proxima_suspension)} si la cuota sigue impaga</small>`:''}
            ${row.ultimo_incumplimiento?`<small>Último incumplimiento el ${date(row.ultimo_incumplimiento)}</small>`:''}</td>
          <td>${money(row.a_pagar_centavos,row.moneda)}${Number(row.recargo_centavos)>0?`<small>Incluye ${money(row.recargo_centavos,row.moneda)} de recargo</small>`:''}<small>${row.cuotas_vencidas===0?'Cuotas vencidas saldadas':row.estado_mora==='al_dia'?'Todavía sin vencer':row.cuotas_vencidas+' '+(row.cuotas_vencidas===1?'cuota':'cuotas')}${Number(row.sin_imputar_centavos)>0?` · ${money(row.sin_imputar_centavos,row.moneda)} sin imputar`:''}</small>
            ${row.cuota_vencida_mas_antigua?`<small>Cuota más antigua · Primer vencimiento: ${date(row.cuota_vencida_mas_antigua.primero)}</small>
              ${row.cuota_vencida_mas_antigua.segundo?`<small>Segundo vencimiento pactado: ${date(row.cuota_vencida_mas_antigua.segundo)} · ${money(row.cuota_vencida_mas_antigua.segundo_importe_centavos,row.moneda)}</small>`:''}`:''}</td>
          <td>${row.ultimo_seguimiento?date(row.ultimo_seguimiento):'Sin notas presenciales'}</td>
          <td><a href="${link('pasajeros',{id:row.id,seccion:'cuenta'})}">Ver cuenta</a>
            <small><a href="${link('pasajeros',{id:row.id,seccion:'seguimiento'})}">Ver o anotar seguimiento</a></small></td></tr>`;
        });
        if(!show(`<div class="at-page-head"><div><h1>Seguimiento de mora</h1><p>Consultá cuotas vencidas y casos pendientes de rehabilitación por Caja. Si una cuota sigue impaga el 16 de su mes, el viaje queda suspendido.</p></div></div>
          ${contract?`<p class="at-notice">Contrato seleccionado${data.rows[0]?.codigo_contrato?' · '+esc(data.rows[0].codigo_contrato):''}. <a href="${link('mora',{q:query.get('q'),estado:query.get('estado')})}">Ver todos los contratos</a></p>`:''}
          <form class="at-search"><label>Buscar por pasajero, colegio o contrato<input type="search" name="q" maxlength="100" value="${esc(params.get('q'))}"></label>
            <button type="submit" class="at-button admin-filter-button">Buscar</button></form>
          <nav class="at-tabs" aria-label="Estado de mora">${[['','Todos'],['proxima','Suspensión en los próximos 3 días'],
            ['suspendido','Suspendidos'],['pendiente_rehabilitacion','Rehabilitación pendiente'],['bajas-previstas','Bajas previstas']].map(([value,title])=>
            `<a href="${link('mora',{q:query.get('q'),estado:value,...(contract?{contrato:contract}:{})})}"
              ${query.get('estado')===value?'aria-current="page"':''}>${title}</a>`).join('')}</nav>
          ${planned?automaticWithdrawals(data,Boolean(query.get('q')||contract)):''}
          ${rows.length?table(planned?['Pasajero','Cuota','Fechas','Deuda de la cuota','Baja prevista','Situación','Acciones']:['Pasajero','Estado',query.get('estado')==='proxima'?'Saldo de las cuotas':'Saldo de cuotas vencidas','Última nota','Acciones'],rows):'<div class="at-empty"><h2>No hay casos para revisar en esta página</h2></div>'}
          ${pager(params,data.next,planned?40:20)}`))return;
        if(planned) bindAutomaticWithdrawals(content,data.resumen.corresponde);
        content.querySelector('form').onsubmit=event=>{
          event.preventDefault();
          const fields=new FormData(event.currentTarget);
          location.hash=link('mora',{q:fields.get('q'),estado:query.get('estado'),...(contract?{contrato:contract}:{})}).split('#')[1];
        };
      }else if(['fichas','pasajeros'].includes(view)&&!params.get('id')){
        const query=new URLSearchParams({q:params.get('q')||'',offset:params.get('offset')||'0',...(view==='fichas'?{estado:params.get('estado')||''}:{pendiente:params.get('pendiente')||'',contrato:params.get('contrato')||''})});
        const d=await request(API+'/'+view+'?'+query);
        const section=params.get('seccion');
        const detailSection=section==='cuenta'?{seccion:'cuenta',lista:'cuenta'}
          :params.get('pendiente')==='imputacion'?{seccion:'cuenta'}
          :view==='pasajeros'&&params.get('pendiente')==='documentacion'?{seccion:'documentos'}:{};
        const rowHTML=d.rows.map(r=>`<tr><td><a class="at-name" href="${link(view,{...listParams,...detailSection,id:r.id})}">${esc(r.apellido)}, ${esc(r.nombre)}</a><small>${esc(r.documento)}</small></td><td>${esc(r.colegio||'Sin colegio')}<small>${esc(r.curso||'')} ${esc(r.division||'')}</small></td><td>${esc(r.codigo_contrato||'Sin contrato')}${r.plan?`<small>${esc(r.plan)}</small>`:''}</td><td>${badge(r.estado)}</td><td><a class="at-row-link" href="${link(view,{...listParams,...detailSection,id:r.id})}" aria-label="Abrir ${esc(r.nombre)} ${esc(r.apellido)}">Abrir ${icon('arrow')}</a></td></tr>`);
        const contractFilter=view==='pasajeros'&&params.get('contrato')
          ? `<p class="at-notice">${d.contrato?`Contrato seleccionado <strong>${esc(d.contrato)}</strong>`:'El contrato seleccionado no está disponible.'}
            <a href="${link(view,{q:params.get('q')||'',pendiente:params.get('pendiente')||'',...(section?{seccion:section}:{})})}">Ver todos los contratos</a></p>`
          : '';
        if(!show(`<div class="at-page-head"><div><h1>${view==='fichas'?'Inscripciones':'Pasajeros'}</h1><p>${view==='fichas'?'Revisá cada ficha antes de confirmar al pasajero.':'Su colegio, contrato, cuenta y seguimiento en un solo lugar.'}</p></div>${readOnly?'':`<a class="at-button" href="${link('alta')}">${icon('plus')}Nueva ficha</a>`}</div>${contractFilter}<form class="at-search" data-at-search>${view==='pasajeros'&&params.get('contrato')?`<input type="hidden" name="contrato" value="${esc(params.get('contrato'))}">`:''}<label><span>${view==='pasajeros'?'Buscar por pasajero, tutor, colegio o contrato':'Buscar por apellido, documento, colegio o contrato'}</span><div>${icon('search')}<input name="q" type="search" maxlength="100" value="${esc(params.get('q'))}" placeholder="Por ejemplo: González o 45111222"></div></label>${view==='fichas'?`<label>Estado<select name="estado"><option value="">Todos los estados</option><option value="aprobacion_parcial" ${params.get('estado')==='aprobacion_parcial'?'selected':''}>Aprobación incompleta</option><option value="vinculo_inconsistente" ${params.get('estado')==='vinculo_inconsistente'?'selected':''}>Vínculo inconsistente</option>${['pendiente','revisada','observada','aprobada','rechazada','duplicada'].map(s=>`<option value="${s}" ${params.get('estado')===s?'selected':''}>${label(s)}</option>`).join('')}</select></label>`:`<label>Filtrar pendientes<select name="pendiente"><option value="">Todos los pasajeros</option>
          <option value="plan" ${params.get('pendiente')==='plan'?'selected':''}>Sin plan confirmado</option>
          <option value="documentacion" ${params.get('pendiente')==='documentacion'?'selected':''}>Documentación general pendiente</option>
          <option value="imputacion" ${params.get('pendiente')==='imputacion'?'selected':''}>Cobros sin imputar</option>
        </select></label>`}<button class="at-button admin-filter-button" type="submit">Buscar</button>${params.get('q')||params.get('estado')||params.get('pendiente')||params.get('contrato')?`<a href="${link(view,section?{seccion:section}:{})}" class="at-button at-secondary">Limpiar</a>`:''}</form><p class="at-result-count">${d.rows.length} ${d.next!==null?'primeros ':''}resultados en esta página</p>${d.rows.length?table(['Pasajero','Colegio y curso','Contrato y plan','Estado','Acceso'],rowHTML):'<div class="at-empty"><h2>No encontramos resultados</h2><p>Probá con otro apellido o documento, o quitá los filtros.</p></div>'}${pager(params,d.next)}`))return;
        content.querySelector('form').onsubmit=e=>{e.preventDefault();const data=new FormData(e.currentTarget);if(section) data.set('seccion',section);location.hash=link(view,Object.fromEntries(data)).split('#')[1];};
      }else if(view==='registro'){
        const {mountContractRegistry}=await import('/assets/js/modules/contract-registry.js?v=20261214-perfiles');
        if(active()) await mountContractRegistry(content,{params,request,show,table,pager,link,active});
      }else if(view==='cuenta-grupal'){
        const id=params.get('id');
        if(id&&params.get('seccion')==='opcionales'){
          const extras=await import('/assets/js/modules/contract-extras.js?v=20261223-1');
          const back=new URLSearchParams(params);
          back.delete('vista'); back.delete('seccion');
          await extras.mount({contractId:id,backHref:link('cuenta-grupal',Object.fromEntries(back)),request,table,money,esc,show,content});
        }else if(id){
          const endpoint=API+'/contratos/'+encodeURIComponent(id);
          const [data, info]=await Promise.all([request(endpoint+'/cuenta'),request(endpoint)]);
          const contract=info.contract;
          // Administración recibe la cuenta sin los totales de plata del contrato.
          const showTotals=data.total!==undefined;
          const signed=info.firmado;
          const signedBody=signed?`<p>Firmado el ${date(signed.fecha_firma)}. Registrado por ${esc(signed.registrado_por)} el ${date(signed.registrado_en)}.</p>
            ${dl([['Colegio acordado',signed.datos.colegio],['Producto acordado',signed.datos.producto],['Temporada',signed.datos.temporada],['Vendedor',sellerName(signed.datos.vendedor)],
              ...(signed.datos.precio_propuesta_centavos ? [['Precio de la propuesta al registrar la firma',money(signed.datos.precio_propuesta_centavos)]] : []),
              ['Salida acordada',date(signed.datos.fecha_salida)],['Regreso acordado',date(signed.datos.fecha_regreso)],
              ['Fecha límite de pago',date(signed.datos.fecha_limite_pago?.slice(0,10))],
              ...signed.datos.suscriptores.map((person,index)=>['Suscriptor '+(index+1),person.nombre])])}
            <h3>Servicios acordados</h3><p class="at-commercial-text">${esc(signed.servicios)}</p>
            <h3>Condiciones firmadas</h3><p class="at-commercial-text">${esc(signed.condiciones)}</p>
            <h3>Financiaciones al registrar la firma</h3>
            ${signed.datos.financiaciones.length?signed.datos.financiaciones.map(plan=>`<details>
              <summary>${esc(plan.nombre)} · ${money(plan.total_centavos,plan.moneda)} · Versión ${plan.version}</summary>
              ${plan.condiciones?`<p class="at-commercial-text">${esc(plan.condiciones)}</p>`:''}
              ${table(['Cuota','Vencimiento','Importe','Segundo vencimiento'],plan.cronograma.map(q=>`<tr>
                <td>${q.numero} · ${esc(q.concepto)}</td><td>${date(q.vencimiento)}</td><td>${money(q.monto_centavos,plan.moneda)}</td>
                <td>${q.segundo_vencimiento?date(q.segundo_vencimiento)+' · '+money(BigInt(q.monto_centavos)+BigInt(q.recargo_segundo_centavos),plan.moneda):'—'}</td></tr>`))}
            </details>`).join(''):'<p>No había financiaciones configuradas.</p>'}
            ${info.imprimible?`<a href="/api/admin/documentos/${encodeURIComponent(signed.documento_id)}/archivo">Descargar contrato firmado</a> · <a href="${endpoint}/ficha-operativa.pdf">Descargar ficha operativa</a>`:''}`
            :info.editable?`<p>Registrá las condiciones del documento firmado y los dos suscriptores. Los datos comerciales que se guardan son los que figuran en el contrato y el catálogo al confirmar.</p>
            <form data-signed-contract><fieldset class="admin-payment-fields">
              <label>PDF firmado y aprobado<select name="documentoId" required data-approved-contracts><option value="">Elegí el PDF</option>
                ${info.documentosFirma.map(file=>`<option value="${esc(file.id)}">${esc(file.nombre_original)}</option>`).join('')}</select></label>
              <label>Fecha de firma<input type="date" name="fechaFirma" required></label>
              <label class="admin-payment-wide">Servicios acordados<textarea name="servicios" required minlength="3" maxlength="6000" rows="3"></textarea></label>
              <label class="admin-payment-wide">Condiciones firmadas<textarea name="condiciones" required minlength="3" maxlength="6000" rows="3"></textarea></label>
              <label class="admin-payment-wide at-check"><input type="checkbox" name="confirmada" required> Confirmo que verifiqué el PDF y los datos acordados.</label>
              <button type="submit" class="at-button">Registrar contrato firmado</button>
            </fieldset><p role="alert"></p></form>`:'<p>Todavía no se registraron las condiciones firmadas.</p>';
          const addenda=signed?`<section class="at-section"><h2>Adendas firmadas</h2>
            ${info.adendas.map(entry=>`<details><summary>Adenda ${entry.numero} · ${date(entry.fecha_firma)}</summary>
              <p class="at-commercial-text">${esc(entry.resumen)}</p><p>Registrada por ${esc(entry.registrado_por)} el ${date(entry.registrado_en)}.</p>
              ${info.imprimible?`<a href="/api/admin/documentos/${encodeURIComponent(entry.documento_id)}/archivo">Descargar PDF de la adenda</a>`:''}</details>`).join('')||'<p>Todavía no hay adendas registradas.</p>'}
            ${info.editable?`<details><summary>Registrar adenda</summary><form data-signed-addendum><fieldset class="admin-payment-fields">
              <label>PDF de adenda aprobado<select name="documentoId" required data-approved-addenda><option value="">Elegí el PDF</option>
                ${info.documentosAdenda.map(file=>`<option value="${esc(file.id)}">${esc(file.nombre_original)}</option>`).join('')}</select></label>
              <label>Fecha de firma<input type="date" name="fechaFirma" min="${esc(signed.fecha_firma)}" required></label>
              <label class="admin-payment-wide">Cambios acordados<textarea name="resumen" required minlength="3" maxlength="6000" rows="3"></textarea></label>
              <label class="admin-payment-wide at-check"><input type="checkbox" name="confirmada" required> Confirmo que verifiqué el PDF firmado de esta adenda.</label>
              <button type="submit" class="at-button">Guardar adenda</button></fieldset><p role="alert"></p></form></details>`:''}
          </section>`:'';
          const subscribers=contract.suscriptores || [{},{}];
          const fields=[['nombre','Nombre completo','text',120],['dni','DNI','text',8],['telefono','Teléfono','tel',40],['email','Correo','email',160]];
          const edit=info.editable? `<form data-group-contract>
            ${subscribers.map((row,i)=>`<fieldset><legend>Suscriptor ${i+1}</legend>${fields.map(([key,label,type,length])=>`<label>${label}<input type="${type}" name="${key}${i}" value="${esc(row[key])}" maxlength="${length}" ${key==='dni'?'inputmode="numeric" pattern="[0-9]{7,8}"':''} ${key==='nombre'||key==='dni'?'required':''}></label>`).join('')}</fieldset>`).join('')}
            <label>Fecha límite de pago<input type="date" name="fecha_limite_pago" value="${esc(contract.fecha_limite_pago)}"></label>
            <button class="at-button" type="submit">Guardar contrato</button><p data-group-feedback role="status"></p>
          </form>`:subscribers.map((row,i)=>dl([`Suscriptor ${i+1}`, 'DNI', 'Teléfono', 'Correo'].map((label,index)=>[label,row[fields[index][0]]]))).join('');
          const listFilters = new URLSearchParams(params);
          listFilters.delete('id');
          const passengerOrigin=listFilters.get('origenPasajero');
          const returnToWithdrawal=listFilters.get('origenSeccion')==='bajas';
          listFilters.delete('origenPasajero');
          listFilters.delete('origenSeccion');
          show(`<section class="at-section"><a class="at-back" href="${link('cuenta-grupal',Object.fromEntries(listFilters))}">Contratos</a>
            ${passengerOrigin?`<a class="at-back" href="${link('pasajeros',{id:passengerOrigin,seccion:returnToWithdrawal?'bajas':'cuenta'})}">${returnToWithdrawal?'Volver a la solicitud de baja':'Volver a la cuenta individual'}</a>`:''}
            <h1>Cuenta grupal · ${esc(data.codigo_contrato)}</h1>
            ${dl([['Producto',contract.producto],['Colegio',contract.colegio],['Curso', [contract.curso,contract.division].filter(Boolean).join(' ')],['Salida',date(contract.fecha_salida)],['Fecha límite de pago',date(contract.fecha_limite_pago)]])}
            ${showTotals?dl([['Cuentas confirmadas',String(data.cuentas)],['Total acordado',money(data.total)],['Cobrado',money(data.pagado)],['Saldo pendiente',money(data.pendiente)],['Saldo a favor',money(data.favor)]])
              :dl([['Cuentas confirmadas',String(data.cuentas)]])}
            ${showTotals?'<p>Los totales incluyen cuentas vigentes y excluyen bajas ejecutadas.</p>':'<p>Los totales de plata de cada contrato los ven Caja y Total. La cuenta y las cuotas de cada pasajero se consultan en su ficha.</p>'}
            ${showTotals&&info.editable&&data.cuentas?'<details><summary>Simular segundo vencimiento del grupo</summary><form data-group-simulation class="admin-pasajeros-form"><p>Usa las imputaciones actuales y suma el recargo pactado desde el 16 del mes de la cuota si queda saldo. La simulación no registra cargos.</p><label>Fecha de simulación<input type="date" name="fecha" required></label><button type="submit" class="at-button">Calcular simulación</button><div role="status"></div></form></details>':''}
            ${BigInt(data.sin_imputar||0)>0n?`<p class="at-notice">Cobros sin imputar a cuotas: ${money(data.sin_imputar)}. Ya están incluidos en el saldo del grupo.
              <a href="${link('pasajeros',{contrato:id,pendiente:'imputacion'})}">Ver pasajeros con cobros sin imputar</a></p>`:''}
            ${showTotals?'<button type="button" class="at-button at-secondary" data-export-account>Exportar cuenta grupal en CSV</button><p data-export-message role="status"></p>':''}
            <a class="at-button at-secondary" href="${link('pasajeros',{contrato:id})}">Ver pasajeros del contrato</a>
            <a class="at-button at-secondary" href="${link('cuenta-grupal',{id,seccion:'opcionales'})}">Opcionales</a>
            </section>
            ${data.bajas_ejecutadas? `<section class="at-section" aria-label="Bajas y devoluciones del contrato">
              <h2>Bajas y devoluciones del contrato</h2>
              ${dl([['Bajas ejecutadas',String(data.bajas_ejecutadas)],...(data.bajas_sin_liquidar?[['Con la liquidación pendiente',String(data.bajas_sin_liquidar)]]:[]),...knownAmounts([['Saldo cancelado',data.saldo_cancelado_por_bajas],['Deuda vencida al dar de baja',data.deuda_vencida_por_bajas],
                ['Devoluciones pendientes',data.devoluciones_pendientes],['Devoluciones registradas',data.devoluciones_registradas],
                ['Retenciones aprobadas',data.retenciones_por_bajas],['Cobrado sin distribuir',data.cobrado_sin_distribuir_por_bajas]])])}
              <a class="at-button at-secondary" href="${link('bajas',{q:data.codigo_contrato,estado:'autorizada'})}">Consultar liquidaciones</a>
            </section>`:''}
            ${contract.oportunidad_id?`<section class="at-section"><h2>Origen comercial</h2>
              ${dl([['Oportunidad',contract.oportunidad],['Vendedor',sellerName(contract.vendedor)],['Propuesta autorizada',contract.propuesta_id?`Versión ${contract.propuesta_revision} · ${contract.propuesta}`:'Sin propuesta vinculada']])}
              ${info.editable?`<a class="at-button at-secondary" href="#/admin/comercial?${new URLSearchParams({id:contract.oportunidad_id})}">Abrir oportunidad</a>`:''}
              ${info.editable&&contract.propuesta_id?`<a class="at-button at-secondary" href="#/admin/comercial?${new URLSearchParams({id:contract.oportunidad_id,propuesta:contract.propuesta_id})}">Ver propuesta aprobada</a>`:''}
            </section>`:''}
            <section class="at-section"><h2>Contrato firmado</h2>${signedBody}
              ${info.editable?'<details><summary>Archivos del contrato</summary><div data-group-documents></div></details>':''}
            </section>
            ${addenda}
            <section class="at-section" data-group-benefits></section>
            <section class="at-section"><h2>Opciones de financiación</h2>
            ${info.options.length?table(['Plan','Cuotas','Total','Estado'],info.options.map(p=>`<tr><td>${esc(p.nombre)}</td><td>${p.cuotas}</td><td>${p.total_centavos == null?'Pendiente de configurar':money(p.total_centavos)}</td><td>${p.activo?'Activo':'Inactivo'}${p.activo?deadlineNotice(p,contract.fecha_limite_pago):''}</td></tr>`)):'<p>Este contrato todavía no tiene planes.</p>'}
            </section><section class="at-section"><h2>Suscriptores del contrato grupal</h2>${edit}</section>`);
          bindAccountExport(content,async ({csvText,csvMoney})=>{
            const group=await request(API+'/contratos/'+encodeURIComponent(id)+'/cuenta?exportar=1');
            return [
              ['Contrato grupal','Moneda','Cuentas confirmadas','Total acordado','Cobrado','Saldo pendiente','Saldo a favor',
                'Bajas ejecutadas','Saldo cancelado por bajas','Devoluciones pendientes','Devoluciones registradas','Sin imputar','Deuda vencida por bajas'],
              [csvText(group.codigo_contrato),'ARS',group.cuentas,...[group.total,group.pagado,group.pendiente,group.favor].map(csvMoney),
                group.bajas_ejecutadas,...[group.saldo_cancelado_por_bajas,group.devoluciones_pendientes,group.devoluciones_registradas,group.sin_imputar,group.deuda_vencida_por_bajas].map(csvMoney)],
              [],
              ['Cuenta','Contrato individual','Plan','Versión','Moneda','Total acordado','Cobrado','Saldo pendiente','Saldo a favor','Sin imputar'],
              ...group.cuentas_detalle.map(row=>[csvText(row.id),csvText(row.contrato_individual),csvText(row.plan_nombre),
                row.revision_cuenta,csvText(row.moneda),...[row.total,row.pagado,row.pendiente,row.favor,row.sin_imputar].map(csvMoney)]),
              ...(group.bajas_detalle.length?[
                [],
                ['Solicitud de baja','Contrato individual','Fecha de baja','Saldo cancelado','Devolución pendiente',
                  'Devolución registrada','Fecha de devolución','Medio','Referencia','Registró','Cobrado al liquidar','Retención aprobada','Cobrado sin distribuir','Deuda vencida'],
                ...group.bajas_detalle.map(row=>[csvText(row.solicitud_id),csvText(row.contrato_individual),date(row.ejecutada_en),
                  ...[row.saldo_cancelado_centavos,row.devolucion_pendiente,row.devolucion_registrada].map(csvMoney),
                  row.fecha_devolucion?date(row.fecha_devolucion):'',csvText(paymentMeans[row.medio]),
                  csvText(row.referencia),csvText(row.actor),
                  ...[row.cobrado_centavos,row.retencion_centavos,row.cobrado_sin_distribuir,row.deuda_vencida_centavos].map(value=>value===null?'Liquidación pendiente':csvMoney(value))])
              ]:[])
            ];
          },'cuenta-grupal.csv');
          const simulation=content.querySelector('[data-group-simulation]');
          if(simulation) {
            const button=simulation.querySelector('button');
            const result=simulation.querySelector('[role="status"]');
            const dateInput=simulation.elements.fecha;
            let revision=0;
            dateInput.oninput=()=>{
              revision++;
              result.replaceChildren();
            };
            simulation.onsubmit=async event=>{
              event.preventDefault();
              if(button.disabled) return;
              const renderedRevision=++revision;
              const simulatedDate=dateInput.value;
              const isCurrent=()=>active()&&simulation.isConnected&&renderedRevision===revision;
              button.disabled=true;
              result.textContent='Calculando…';
              try {
                const query=new URLSearchParams({fecha:simulatedDate});
                const data=await request('/api/admin/finanzas/contratos/'+encodeURIComponent(id)+'/simular-segundo-vencimiento?'+query);
                if(!isCurrent()) return;
                result.innerHTML=dl([['Fecha evaluada',date(simulatedDate)],
                  ['Cuotas con recargo simulado',String(data.cuotas_con_recargo)],
                  ['Pendiente de cuotas',money(data.principal_centavos)],
                  ['Recargo simulado',money(data.recargo_centavos)],
                  ['Pendiente de cuotas simulado',money(data.pendiente_proyectado_centavos)]]);
              } catch(error) {
                if(isCurrent()) result.textContent=error.message;
              } finally {button.disabled=false;}
            };
          }
          const documents=content.querySelector('[data-group-documents]');
          if (documents) documents.parentElement.ontoggle=()=>{
            if (!documents.parentElement.open || documents.childElementCount) return;
            void window.ElAngelAzulDocuments?.mount(documents,{type:'contratos',id,onUpdated:async ()=>{
              const fresh=await request(endpoint);
              for (const [selector,files] of [['[data-approved-contracts]',fresh.documentosFirma],['[data-approved-addenda]',fresh.documentosAdenda]]) {
                const select=content.querySelector(selector);
                if (!select?.isConnected) continue;
                const previous=select.value;
                select.replaceChildren(new Option('Elegí el PDF',''));
                for (const file of files) select.add(new Option(file.nombre_original,file.id));
                if ([...select.options].some(option=>option.value===previous)) select.value=previous;
              }
            }});
          };
          for (const [selector,suffix] of [['[data-signed-contract]','/firma'],['[data-signed-addendum]','/adendas']]) {
            const signedForm=content.querySelector(selector);
            if (!signedForm) continue;
            signedForm.onsubmit=async event=>{
              event.preventDefault();
              const values=Object.fromEntries(new FormData(signedForm));
              const button=signedForm.querySelector('button'),message=signedForm.querySelector('[role=alert]');
              button.disabled=true;
              message.textContent='';
              try {
                await request(endpoint+suffix,{...values,revision:contract.revision,confirmada:values.confirmada==='on'});
                if (active()) await mount(root,renderShell,{canManagePassenger,canDecide,actor});
              } catch(error) { message.textContent=error.message; }
              finally { button.disabled=false; }
            };
          }
          const benefitsRoot=content.querySelector('[data-group-benefits]');
          if (params.get('seccion')==='liberados') benefitsRoot?.scrollIntoView({block:'start'});
          if (benefitsRoot) void benefits(benefitsRoot,endpoint,info.editable,active).catch(error=>{
            if (active()&&benefitsRoot.isConnected) benefitsRoot.innerHTML=`<h2>Liberados</h2><p role="alert">${esc(error.message)}</p>`;
          });
          const form=content.querySelector('[data-group-contract]');
          if(form) {
            let revision=contract.revision;
            form.onsubmit=async event=>{
              event.preventDefault();
              const values=new FormData(form), feedback=form.querySelector('[data-group-feedback]'), button=form.querySelector('button');
              button.disabled=true; feedback.textContent='Guardando…';
              try {
                const saved=await request(endpoint,{revision,fecha_limite_pago:values.get('fecha_limite_pago'),
                  suscriptores:subscribers.map((_,i)=>Object.fromEntries(fields.map(([key])=>[key,values.get(key+i)])))});
                revision=saved.revision;
                await mount(root,renderShell,{canManagePassenger,canDecide,actor});
                const current=root.querySelector('[data-group-feedback]');
                if(current) current.textContent='Contrato actualizado.';
              } catch(error) { feedback.textContent=error.message; }
              finally { button.disabled=false; }
            };
          }
        }else{
          const filters=new URLSearchParams({q:params.get('q')||'',estado:params.get('estado')||'',
            vendedor:params.get('vendedor')||'',pendiente:params.get('pendiente')||'',offset:params.get('offset')||'0'});
          const data=await request(API+'/contratos/listado?'+filters);
          const section=params.get('seccion')==='liberados'?'liberados':'';
          const states={activo:'Activo',borrador:'Borrador',inactivo:'Inactivo'};
          const sellers={'':'Todos',...Object.fromEntries((data.vendedores||[]).map(account=>[account.usuario,account.nombre+(account.activo?'':' (inactivo)')])),'sin-asignar':'Sin vendedor'};
          const options=(values,current)=>Object.entries(values).map(([key,value])=>
            `<option value="${esc(key)}" ${key===current?'selected':''}>${esc(value)}</option>`).join('');
          const rows=data.rows.map(row=>`<tr><td><a href="${link('cuenta-grupal',{...Object.fromEntries(filters),...(section?{seccion:section}:{}),id:row.id})}">${esc(row.codigo_contrato||'Ver cuenta')}</a>
            <small>${esc(states[row.estado])} · ${row.inscripcion_abierta?'Adhesión abierta':'Adhesión cerrada'}</small></td>
            <td>${esc(row.colegio||'Sin colegio')}<small>${esc([row.curso,row.division].filter(Boolean).join(' '))}</small></td>
            <td>${esc(row.producto)}<small>${[row.destino,row.anio,row.fecha_salida&&date(row.fecha_salida)].filter(Boolean).map(esc).join(' · ')}</small></td>
            <td>${esc(sellers[row.vendedor]||row.vendedor||'Sin vendedor')}</td><td>${row.pasajeros}<small>${row.activos} ${row.activos===1?'activo':'activos'}</small></td>
            <td>${row.pendiente===undefined?`${row.cuentas||0} ${row.cuentas===1?'cuenta vigente':'cuentas vigentes'}`:row.cuentas?`<strong>${money(row.pendiente)}</strong><small>Pendiente · ${money(row.pagado)} cobrado</small>
              ${BigInt(row.favor)>0n?`<small>${money(row.favor)} a favor</small>`:''}`:'Sin cuentas vigentes'}</td></tr>`);
          if (!show(`<section class="at-section"><h1>${section?'Liberados por contrato':'Contratos grupales'}</h1>
            <form class="at-search"><label>Buscar por código, colegio o viaje<input type="search" name="q" maxlength="100" value="${esc(filters.get('q'))}"></label>
              <label>Estado<select name="estado">${options({'':'Todos',...states},filters.get('estado'))}</select></label>
              <label>Vendedor<select name="vendedor">${options(sellers,filters.get('vendedor'))}</select></label>
              <label>Configuración<select name="pendiente">${options({'':'Todas',numeracion:'Sin numeración individual',liberados:'Control de liberados pendiente'},filters.get('pendiente'))}</select></label>
              <button type="submit" class="at-button admin-filter-button">Filtrar</button></form>
            ${rows.length?table(['Contrato','Colegio','Viaje','Vendedor','Pasajeros','Estado de cuenta'],rows):'<p>No hay contratos con estos filtros.</p>'}
            ${pager(params,data.next)}</section>`)) return;
          content.querySelector('form').onsubmit=event=>{
            event.preventDefault();
            const data=new FormData(event.currentTarget);
            if(section) data.set('seccion',section);
            location.hash=link('cuenta-grupal',Object.fromEntries(data)).split('#')[1];
          };
        }
      }else if(view==='fichas'&&params.get('id')){
        const id=params.get('id'),data=await request(API+'/fichas/'+encodeURIComponent(id)),f=data.ficha,a=data.asignacion||{},plan=data.plan;
        const resolved=['aprobada','rechazada','duplicada'].includes(f.estado_revision);
        const canResubmit=canManagePassenger&&f.estado_revision==='observada'&&!f.pasajero_aprobacion_parcial&&!f.pasajero_id;
        const identityReview=data.identidad?`<div class="at-notice">
          <p>Nombre registrado: ${esc([data.identidad.nombre,data.identidad.apellido].filter(Boolean).join(' '))}.</p>
          ${data.identidad.campos.includes('nacimiento')?`<p>Fecha de nacimiento registrada: ${date(data.identidad.nacimiento)}.</p>`:''}
          ${canManagePassenger&&data.identidad.puedeCorregir?`<label class="at-check">
            <input type="checkbox" name="identidadConfirmada"> Cotejé el documento y los datos de identidad corregidos con la familia.
            </label>`:'<p>Administración debe cotejar la identidad registrada con la ficha firmada.</p>'}
        </div>`:'';
        const previousSubmissions=data.otrosEnvios?.length?`<section class="at-section" aria-label="Otros envíos de la ficha">
          <h2>Otros envíos de la ficha</h2>
          ${table(['Fecha de envío','Estado','Ficha'],data.otrosEnvios.map(other=>`<tr><td>${date(other.created_at)}</td>
            <td>${badge(other.estado_revision)}</td><td><a href="${link('fichas',{...listParams,id:other.id})}">Abrir ficha</a></td></tr>`))}
        </section>`:'';

        if(!show(`<a class="at-back" href="${link('fichas',listParams)}">${icon('back')}Inscripciones</a><div class="at-page-head"><div><h1>${esc(f.pasajero_apellido)}, ${esc(f.pasajero_nombre)}</h1><p>${esc(f.pasajero_tipo_documento)} ${esc(f.pasajero_numero_documento)} · Recibida ${date(f.created_at)}${f.origen==='admin_manual'?' · Presencial':''}</p></div>${badge(f.estado_revision)}</div><div class="at-detail-grid"><div><section class="at-section"><h2>Datos del pasajero</h2>${dl([['Nombre',f.pasajero_nombre],['Apellido',f.pasajero_apellido],['Documento',f.pasajero_tipo_documento+' '+f.pasajero_numero_documento],['Nacimiento',date(String(f.pasajero_nacimiento||'').slice(0,10))],['Sexo',f.pasajero_sexo]])}</section><section class="at-section"><h2>Colegio y viaje</h2>${dl([['Colegio',a.colegio],['Curso / división',f.grado+' '+f.division],['Destino',a.destino],['Contrato',a.codigo_contrato],['Plan elegido',plan?.nombre],['Cuotas',plan?.cuotas]])}</section><section class="at-section"><h2>Tutor responsable</h2>${dl([['Nombre',f.responsable_nombre],['Apellido',f.responsable_apellido],['Documento',f.responsable_tipo_documento+' '+f.responsable_numero_documento],['CUIL / CUIT',f.responsable_cuil_cuit],['Vínculo',f.responsable_parentesco],['Celular',f.responsable_celular],['Teléfono alternativo',f.responsable_telefono],['Correo',f.responsable_email]])}</section><section class="at-section"><h2>Domicilio</h2>${dl([['Calle y número',f.domicilio_calle+' '+f.domicilio_numero],['Piso / departamento',[f.domicilio_piso,f.domicilio_departamento].filter(Boolean).join(' / ')],['Barrio',f.domicilio_barrio],['Localidad',f.domicilio_localidad],['Provincia',f.domicilio_provincia],['Código postal',f.domicilio_codigo_postal]])}</section><section class="at-section"><h2>Ficha presentada</h2><p>${data.firmada?'La familia firmó esta ficha. El documento original se conserva.':'Falta la firma de la familia.'}</p><a class="at-button at-secondary" href="${esc(data.pdf)}" target="_blank" rel="noopener">${icon('file')}Abrir PDF firmado</a></section></div><aside class="at-review"><h2>${resolved?'Revisión finalizada':readOnly?'Revisión pendiente':'Revisar inscripción'}</h2>${readOnly&&!resolved?'<p>Administración revisa y aprueba esta ficha.</p>':resolved?`<p>La ficha está ${esc(label(f.estado_revision).toLowerCase())}. El historial se conserva.</p>${f.estado_revision==='rechazada'&&f.motivo_rechazo?`<p>${esc(f.motivo_rechazo)}</p>`:''}${f.vinculo_inconsistente?'<p class="at-notice">Administración debe revisar el vínculo de esta ficha con su pasajero.</p>':''}${f.pasajero_id&&!f.vinculo_inconsistente?`<a class="at-button" href="${link('pasajeros',{id:f.pasajero_id})}">Abrir pasajero ${icon('arrow')}</a>`:''}`:`${f.pasajero_aprobacion_parcial?`<p class="at-notice">Una aprobación anterior guardó al pasajero. Administración debe revisar su registro y su cuenta.</p><a class="at-button at-secondary" href="${link('pasajeros',{id:f.pasajero_aprobacion_parcial})}">Revisar pasajero registrado</a>${canManagePassenger?`<a class="at-button at-secondary" href="#/admin/fichas?${esc(new URLSearchParams({ficha:id}))}">Abrir revisión administrativa</a>`:''}`:''}<p>Revisá los datos con la familia. Si encontrás un error, dejá la ficha observada y anotá qué hay que corregir.</p><form data-at-review><label>Resultado de la revisión<select name="estado"><option value="revisada">Datos revisados</option><option value="observada">Observada: requiere corrección</option>${f.pasajero_aprobacion_parcial?'':'<option value="aprobada">Aprobar y habilitar cuenta</option>'}${canResubmit?'<option value="rechazada">Habilitar un nuevo envío</option>':''}</select></label><label>Observación<textarea name="nota" rows="4" maxlength="4000" placeholder="Qué revisaste o qué falta conversar con la familia"></textarea></label><p data-at-resubmit hidden>La ficha firmada queda en el historial. La familia puede enviar una nueva ficha con los datos corregidos.</p><div data-at-approval hidden>${identityReview}<h3>Plan que se confirmará</h3><p>${esc(plan?.nombre||'Sin plan')} · ${esc(plan?.cuotas||'—')} cuotas · ${plan?.total_centavos?money(plan.total_centavos,plan.moneda):'Importes sin configurar'}</p>${deadlineNotice(plan,a.fecha_limite_pago)}${overdueNotice(plan?.cronograma,0,plan?.moneda,true)}${plan?.cronograma?.length?`<details><summary>Revisar vencimientos e importes</summary>${table(['Cuota','Primer vencimiento','Importe','Segundo vencimiento'],plan.cronograma.map(q=>`<tr><td>${q.numero}</td><td>${date(q.vencimiento)}</td><td>${money(q.monto_centavos,plan.moneda)}</td><td>${q.segundo_vencimiento?date(q.segundo_vencimiento)+' · '+money(BigInt(q.monto_centavos)+BigInt(q.recargo_segundo_centavos),plan.moneda):'—'}</td></tr>`))}</details>`:'<p class="at-notice">El administrador debe configurar las condiciones del plan antes de aprobar.</p>'}<label class="at-check"><input type="checkbox" name="familiaConfirmo">Revisé los datos y confirmé este plan y sus condiciones con la familia.</label><p>Se creará el pasajero con su cuenta. No se registrará ningún cobro.</p></div><button class="at-button" type="submit">Guardar revisión</button><p data-at-review-status role="status"></p><button class="at-button at-secondary" type="button" data-at-refresh-review hidden>Actualizar ficha y plan</button></form>`}<p class="at-small">La ficha firmada no se edita desde esta pantalla. Una corrección de sus datos requiere volver a confirmarla con la familia.</p></aside></div>${previousSubmissions}<section class="at-section"><h2>Seguimiento con la familia</h2><div data-at-notes></div></section>`))return;
        const form=content.querySelector('[data-at-review]');
        if(form) {
          const {estado,nota,familiaConfirmo,identidadConfirmada}=form.elements;
          const message=form.querySelector('[data-at-review-status]');
          const submit=form.querySelector('button[type=submit]');
          const refresh=form.querySelector('[data-at-refresh-review]');
          const updateFields=()=>{
            form.querySelector('[data-at-approval]').hidden=estado.value!=='aprobada';
            form.querySelector('[data-at-resubmit]').hidden=estado.value!=='rechazada';
            nota.required=['observada','rechazada'].includes(estado.value);
          };
          if(reviewDraft?.id===id) {
            if(Array.from(estado.options).some(option=>option.value===reviewDraft.estado)) estado.value=reviewDraft.estado;
            nota.value=reviewDraft.nota;
            updateFields();
          }
          estado.onchange=updateFields;
          refresh.onclick=()=>mount(root,renderShell,{
            canManagePassenger,canDecide,actor,reviewDraft:{id,estado:estado.value,nota:nota.value}
          });
          form.onsubmit=async event=>{
            event.preventDefault();
            submit.disabled=true;
            refresh.hidden=true;
            message.textContent='Guardando revisión…';
            try {
              await request(API+'/fichas/'+id+'/revision',{
                estado:estado.value,nota:nota.value,version:data.version,
                familiaConfirmo:familiaConfirmo.checked,identidadConfirmada:identidadConfirmada?.checked||false,
                planCondicionesVersion:plan?.version,planVersion:plan?.planVersion
              });
              if(active()) await mount(root,renderShell,{canManagePassenger,canDecide,actor});
            } catch(error) {
              if(!active()) return;
              message.textContent=error.message;
              message.setAttribute('role','alert');
              refresh.hidden=error.status!==409;
              submit.disabled=false;
            }
          };
        }
        await notes(content.querySelector('[data-at-notes]'),'fichas',id,active,actor);
      }else if(view==='pasajeros'&&params.get('id')){
        const id=params.get('id'),tab=params.get('seccion')||'datos';
        const paymentOffset=tab==='cuenta'?params.get('pagosOffset')||'0':'0';
        const data=await request(API+'/pasajeros/'+encodeURIComponent(id)+'?'+new URLSearchParams({offset:paymentOffset}));
        const p=data.pasajero,account=data.cuenta,tutors=data.tutores;
        const paymentPage=offset=>link('pasajeros',{...Object.fromEntries(params),id,seccion:'cuenta',pagosOffset:offset});
        const paymentPagination=Number(paymentOffset)>0||data.pagosSiguiente!=null?`<nav class="at-pagination" aria-label="Páginas de pagos">
          ${Number(paymentOffset)>0?`<a href="${esc(paymentPage(Math.max(0,Number(paymentOffset)-data.pagosLimite)))}">Pagos más recientes</a>`:''}
          ${data.pagosSiguiente!=null?`<a href="${esc(paymentPage(data.pagosSiguiente))}">Pagos anteriores</a>`:''}
        </nav>`:'';
        const cashOrigin = {};
        const cashParams = {id};
        if (params.get('cajaQ')) {
          cashOrigin.cajaQ = cashParams.q = params.get('cajaQ');
          if (params.get('cajaOffset')) cashOrigin.cajaOffset = cashParams.offset = params.get('cajaOffset');
        }
        if (params.has('cajaSeccion')) cashOrigin.cajaSeccion = cashParams.seccion = params.get('cajaSeccion');
        const allocationParams = new URLSearchParams({...cashParams,accion:'imputar'});
        for (const key of ['q','offset','pendiente','contrato','lista']) {
          if (params.get(key)) allocationParams.set('atencion_'+key,params.get(key));
        }
        const canAllocate = canManagePassenger && p.estado==='activo' && !account.baja &&
          account.cuotas.some(quota=>BigInt(quota.pendiente_centavos)>0n);
        const allocationNotice = BigInt(account.sin_imputar_centavos||0)>0n
          ? `<p class="at-notice">Hay ${money(account.sin_imputar_centavos)} cobrados sin asignar a cuotas.
            ${canAllocate?'Revisá':'Pedí a Caja que revise'} la imputación antes de informar cuotas impagas.</p>
            ${canAllocate?`<a class="at-button at-secondary" href="#/admin/caja?${esc(allocationParams)}">Imputar en Caja</a>`:''}`
          : '';
        const benefitsHistory=data.liberados?.length?`<ul>${data.liberados.map(a=>`<li>Liberado · cupo ${a.cupo} del contrato ${esc(a.codigo_contrato)} · ${date(a.asignada_en)} · ${esc(a.referencia)}</li>`).join('')}</ul>`:'';
        const rehabilitationHistory=data.rehabilitaciones?.length
          ? `<details class="at-conditions"><summary>Rehabilitaciones registradas por Caja</summary>${table(
            ['Fecha de rehabilitación','Incumplimiento cubierto hasta','Cuota de origen','Usuario','Motivo'],
            data.rehabilitaciones.map(row=>`<tr><td>${date(row.creada_en)}</td><td>${date(row.hasta_incumplimiento)}</td><td>${row.cuota_incumplimiento_numero ? `Cuota ${esc(row.cuota_incumplimiento_numero)} · ${date(row.cuota_incumplimiento_vencimiento)}` : 'Sin registro'}</td><td>${esc(row.actor)}</td><td>${esc(row.motivo)}</td></tr>`))}</details>`
          : '';
        // «Sin regla» y «Calendario incompleto» ya no se generan: quedan para leer el historial guardado.
        const observedLabels={al_dia:'Al día',sin_regla:'Sin regla de mora',calendario_incompleto:'Calendario incompleto',
          cuotas_vencidas:'Cuotas vencidas',suspendido:'Suspendido',pendiente_rehabilitacion:'Rehabilitación pendiente',
          sin_cuenta:'Sin cuenta',no_activo:'Pasajero inactivo'};
        const observedHistory=data.estados_mora?.length
          ? `<details class="at-conditions"><summary>Estados de mora observados</summary>${table(['Fecha de observación','Estado','Último incumplimiento'],
            data.estados_mora.map(row=>`<tr><td>${date(row.observado_el)}</td><td>${esc(observedLabels[row.estado])}</td><td>${date(row.datos.ultimo_incumplimiento)}</td></tr>`))}</details>`
          : '';
        const accountHTML=account.cuenta?`${account.baja?`<p class="at-notice">Cuenta cerrada por baja. Saldo dado de baja: ${money(account.baja.saldo_cancelado_centavos)}. ${Number(account.baja.deuda_vencida_centavos)>0?`Deuda vencida registrada: ${money(account.baja.deuda_vencida_centavos)}. `:''}${account.baja.devolucion_registrada_centavos ? 'Devolución registrada: '+money(account.baja.devolucion_registrada_centavos) : account.baja.liquidacion_pendiente ? 'La liquidación está pendiente: se carga en Bajas' : 'Devolución pendiente: '+money(account.baja.devolucion_pendiente_centavos)}.</p>`:''}${accountDelinquency(account)}${observedHistory}${rehabilitationHistory}<div class="at-account-summary"><div><span>Plan confirmado</span><strong>${esc(accountPlan(account))}</strong></div><div><span>Total acordado</span><strong>${money(account.cuenta.total_centavos)}</strong></div><div><span>Pagado</span><strong>${money(account.pagado_centavos)}</strong></div><div><span>Saldo pendiente</span><strong>${money(account.saldo_centavos)}</strong></div>${Number(account.recargos_centavos)>0?`<div><span>Recargos cobrados, aparte del viaje</span><strong>${money(account.recargos_centavos)}</strong></div>`:''}</div>${account.devuelto_centavos?`<p class="at-notice">En una baja anterior se devolvieron ${money(account.devuelto_centavos)}. Ya están descontados de lo pagado.</p>`:''}${Number(account.saldo_favor_centavos)>0?`<p class="at-notice">Saldo a favor: ${money(account.saldo_favor_centavos)}.</p>`:''}${allocationNotice}<h2>Chequera del pasajero</h2>${account.cuenta.revision_cuenta>1?`<p>${account.cuenta.reincorporacion_id?'Reincorporación':'Refinanciada'} · versión ${account.cuenta.revision_cuenta}</p>`:''}<button type="button" class="at-button at-secondary" data-chequera-print>Imprimir chequera</button> <a class="at-button at-secondary" href="${API}/pasajeros/${encodeURIComponent(id)}/chequera.pdf">Descargar chequera en PDF</a> <button type="button" class="at-button at-secondary" data-export-account>Exportar cuenta individual en CSV</button><p data-export-message role="status"></p><p>${account.cuotas.some(q=>q.recargo_desde)?'El recargo corre desde el 16 del mes de la cuota y se cobra una sola vez por cuota. No baja el saldo del viaje. ':''}El saldo pendiente refleja las cuotas y los movimientos registrados.</p>${table(['Cuota','Primer vencimiento','Importe','Segundo vencimiento','Imputado','Pendiente','Estado'],account.cuotas.map(q=>`<tr><td>${q.numero}<small>${esc(q.concepto)}</small></td><td>${date(q.vencimiento)}</td><td>${quotaPrice(q)}</td><td>${q.segundo_vencimiento ? date(q.segundo_vencimiento)+' · '+money(q.segundo_importe_centavos) : 'Sin 2.º vencimiento'}</td><td>${money(BigInt(q.imputado_centavos)+BigInt(q.recargo_cobrado_centavos))}${BigInt(q.credito_arrastrado_centavos||0)>0n?`<small>${money(q.credito_arrastrado_centavos)} de pagos anteriores</small>`:''}</td><td>${money(q.a_pagar_centavos)}</td><td>${badge(q.estado)}</td></tr>`))}<details class="at-conditions"><summary>Condiciones del plan confirmado</summary><p>${esc(account.cuenta.condiciones||'Sin condiciones adicionales.')}</p></details>`:'<div class="at-empty"><h2>La cuenta todavía no está confirmada</h2><p>Pedí al administrador que revise la ficha y las condiciones del plan. No se calculan cuotas ni deuda estimada.</p></div>';
        const summaryHTML=tab==='resumen'? `<section class="at-section"><h2>Resumen del pasajero</h2>${dl([
          ['Estado',label(p.estado)],['Contrato grupal',p.codigo_contrato],
          ['Última adhesión',data.fichas.length?label(data.fichas[0].estado_revision):'Sin adhesión vinculada'],
          ['Plan',accountPlan(account)||p.plan],
          ['Saldo vigente',account.cuenta?money(account.saldo_centavos,account.cuenta.moneda):'Sin cuenta'],
          ['Salida asignada',p.salida_nombre||'Sin asignar'],
          ['Documentación',label(p.documentacion_estado)],['Ficha médica',label(p.ficha_medica_estado)]
        ])}</section>${benefitsHistory}`:'';
        const personalHTML=tab==='datos'?`<section class="at-section"><h2>Datos personales</h2>${dl([
          ['Documento',[p.tipo_documento,p.documento].filter(Boolean).join(' ')],
          ['Nacimiento',date(p.nacimiento)],['Teléfono',p.telefono],['Correo',p.email]
        ])}</section>`:'';
        const fromDirectory=params.get('origen')==='padron';
        const backToPassengers=fromDirectory?'#/admin/pasajeros':link('pasajeros',passengerList);
        const passengerOrigin=fromDirectory?{origen:'padron'}:{};
        if(!show(`<a class="at-back" href="${backToPassengers}">${icon('back')}${fromDirectory?'Padrón de pasajeros':'Pasajeros'}</a><div class="at-page-head"><div><h1>${esc(p.apellido)}, ${esc(p.nombre)}</h1><p>${esc(p.documento)} · ${esc(p.colegio||'Sin colegio')} · ${esc(p.curso||'')} ${esc(p.division||'')}</p></div><div><span data-at-passenger-state>${badge(p.estado)}</span>${canManagePassenger&&p.legacy_id?` <a class="at-button at-secondary" href="#/admin/pasajeros?${esc(new URLSearchParams({ficha:p.legacy_id}).toString())}">Abrir ficha administrativa</a>`:''}</div></div><nav class="at-tabs" aria-label="Información del pasajero">${[['resumen','Resumen'],['datos','Datos y tutor'],['contrato','Contrato e inscripción'],['cuenta','Chequera y pagos'],['documentos','Documentación'],['medica','Ficha médica'],['seguimiento','Seguimiento'],['refinanciaciones','Refinanciación'],['reincorporacion','Reincorporación'],['bajas','Baja'],...(canManagePassenger?[['acceso','Acceso a Mi viaje']]:[])].map(([key,title])=>`<a href="${link('pasajeros',{...listParams,...cashOrigin,...passengerOrigin,...(params.get('lista')==='cuenta'?{lista:'cuenta'}:{}),id,seccion:key})}" ${tab===key?'aria-current="page"':''}>${title}</a>`).join('')}</nav>${tab==='resumen'?summaryHTML:tab==='datos'?`${personalHTML}<section class="at-section"><h2>Pertenencia del pasajero</h2>${benefitsHistory}${dl([['Colegio',p.colegio],['Nivel',p.nivel],['Viaje',p.viaje],['Cupo esperado',p.pasajeros_esperados],['Curso / división',[p.curso,p.division].filter(Boolean).join(' ')],['Contrato grupal',p.codigo_contrato],['Contrato individual',p.contrato_individual],['Número de cliente',p.numero_cliente],['Destino',p.destino],['Salida asignada',p.salida_nombre||'Sin asignar'],
          ...(p.salida_nombre?[['Estado de la salida',p.salida_cerrada?'Viaje finalizado':p.salida_activa?'Activa':'Inactiva'],
            ['Fecha de salida',p.salida_fecha?date(p.salida_fecha):'A confirmar'],
            ['Fecha de regreso',p.regreso_fecha?date(p.regreso_fecha):'A confirmar']]:[]),
          ['Plan',p.plan],['Documentación',label(p.documentacion_estado)],['Ficha médica',label(p.ficha_medica_estado)]])}</section><section class="at-section"><h2>Tutores vinculados</h2>${tutors.length?tutors.map(t=>`<h3>${esc([t.nombre,t.apellido].filter(Boolean).join(' '))}${t.es_principal?' · Principal':''}</h3>${dl([['Documento',t.tipo_documento+' '+(t.numero_documento||'')],['Vínculo',t.vinculo],['CUIL / CUIT',t.cuil_cuit],['Teléfono',t.telefono],['Correo',t.email]])}`).join(''):'<p>No hay un tutor vinculado. Consultá con el administrador.</p>'}</section><section class="at-section"><h2>Observaciones internas</h2><p class="at-commercial-text">${esc(p.observaciones||'Sin observaciones internas.')}</p></section><p class="at-notice">Cambiar el plan o dar de baja al pasajero requiere consultar al dueño. Atención no modifica las condiciones financieras.</p>`:tab==='contrato'?`<section class="at-section"><h2>Contrato</h2>${dl([['Contrato grupal',p.codigo_contrato],['Contrato individual',p.contrato_individual],['Número de cliente',p.numero_cliente]])}
          ${p.contrato_id?`<a class="at-button at-secondary" href="${link('cuenta-grupal',{id:p.contrato_id})}">Ver contrato grupal</a>`:''}</section>
          <section class="at-section"><h2>Fichas de adhesión vinculadas</h2>
          ${data.fichas.length?table(['Recibida','Canal','Estado','Acciones'],data.fichas.map(f=>`<tr><td>${date(f.created_at)}</td><td>${esc(({admin_manual:'Presencial',web:'Online',whatsapp:'WhatsApp',campana:'Campaña',referido:'Referido'})[f.origen]||f.origen)}</td><td>${badge(f.estado_revision)}</td><td><a href="${link('fichas',{id:f.id})}">Abrir ficha de adhesión</a></td></tr>`)):'<p>Este pasajero todavía no tiene una ficha de adhesión vinculada.</p>'}</section>`:tab==='cuenta'?`<section class="at-section" data-chequera>${p.contrato_id?`<p><a href="${link('cuenta-grupal',{id:p.contrato_id,origenPasajero:id})}">Consultar cuenta grupal</a></p>`:''}${benefitsHistory}${accountHTML}</section><section class="at-section"><h2>Pagos registrados por Caja</h2>${canManagePassenger?`<a class="at-button at-secondary" href="#/admin/caja?${esc(new URLSearchParams(cashParams))}">Abrir en Caja</a>`:''}<p>Historial por fecha. Los cobros anulados conservan el importe original y quedan fuera del saldo vigente.</p>${data.pagos.length?table(['Fecha','Medio','Concepto','Importe','Estado','Comprobante'],data.pagos.map(pay=>`<tr><td>${date(pay.fecha)}</td><td>${esc(paymentMeans[pay.medio]||pay.medio)}</td><td>${esc(pay.concepto)}<small>${esc(pay.referencia)}</small></td><td>${money(pay.monto_centavos,pay.moneda)}${pay.moneda_recibida? `<small>Recibido: ${money(pay.recibido_centavos,pay.moneda_recibida)}</small><small>Cotización: ${exchangeRate(pay.cotizacion_micros)} ${esc(pay.moneda)} por ${esc(pay.moneda_recibida)}</small>`:''}${Number(pay.recargo_centavos)>0?`<small>Viaje: ${money(BigInt(pay.monto_centavos)-BigInt(pay.recargo_centavos),pay.moneda)} · Recargo: ${money(pay.recargo_centavos,pay.moneda)}</small>`:''}</td><td>${badge(pay.estado)}${pay.estado==='anulado'&&pay.motivo_anulacion?`<small>${esc(pay.motivo_anulacion)}${pay.anulado_por?' · '+esc(pay.anulado_por):''}</small>${pay.anulado_en?`<small>Anulado el ${date(pay.anulado_en.slice(0,10))} a las ${esc(pay.anulado_en.slice(11,16))}</small>`:''}`:''}${pay.estado==='confirmado'&&pay.medio==='transferencia'? `<small>${pay.acreditacion?'Acreditación verificada el '+esc(date(pay.acreditacion)):'Acreditación pendiente de verificar'}</small>`:''}</td><td><a href="${API}/pasajeros/${encodeURIComponent(id)}/pagos/${encodeURIComponent(pay.id)}/comprobante.pdf">Descargar PDF<span class="sr-only"> del cobro del ${date(pay.fecha)}</span></a></td></tr>`)):'<p>No hay pagos en esta página.</p>'}${paymentPagination}</section>`:tab==='documentos'?`<section class="at-section" data-at-document-requirements></section>${canManagePassenger?'<section class="at-section" data-at-documents></section>':''}`:tab==='medica'?`<section class="at-section">${canManagePassenger||verFichaMedica?`<p data-at-medical-status>Ficha médica: ${esc(label(p.ficha_medica_estado))}</p><div data-at-medical-record></div>`:`<h2>Ficha médica</h2><p>Estado: ${badge(p.ficha_medica_estado)}</p><p>Los datos de salud se consultan con un perfil autorizado.</p>`}</section>` :tab==='acceso'&&canManagePassenger?`<section class="at-section portal-admin-access" data-at-portal-access></section>`:tab==='bajas'?`<section class="at-section" data-at-withdrawals></section>`:tab==='refinanciaciones'?'<section class="at-section" data-at-refinancing></section>':tab==='reincorporacion'?'<section class="at-section" data-at-reincorporation></section>':`<section class="at-section"><h2>Seguimiento con la familia</h2><p>${readOnly?'':'Registrá lo conversado en persona. '}Cada nota conserva su fecha y quién la escribió.</p><div data-at-notes></div></section>`}`))return;
        bindAccountExport(content,async ({csvText,csvMoney})=>{
          const {cuenta:snapshot,pagos,liquidacion,contrato_grupal,contrato_individual}=await request(API+'/pasajeros/'+encodeURIComponent(id)+'/cuenta-exportacion');
          const converted=pagos.filter(pay=>pay.moneda_recibida);
          const transfers=pagos.filter(pay=>pay.medio==='transferencia');
          return [
            ['Contrato grupal','Contrato individual','Plan','Moneda','Total acordado','Pagado','Saldo pendiente','Saldo a favor','Sin imputar','Versión de cuenta','Recargos cobrados'],
            [csvText(contrato_grupal),csvText(contrato_individual),csvText(snapshot.cuenta.plan_nombre),csvText(snapshot.cuenta.moneda),
              ...[snapshot.cuenta.total_centavos,snapshot.pagado_centavos,snapshot.saldo_centavos,
                snapshot.saldo_favor_centavos,snapshot.sin_imputar_centavos].map(csvMoney),snapshot.cuenta.revision_cuenta,csvMoney(snapshot.recargos_centavos)],
            [],
            ['Cuota','Concepto','Primer vencimiento','Importe','Segundo vencimiento','Segundo importe informado','Imputado','Pendiente','Estado','Crédito de pagos anteriores','Imputación directa','Recargo cobrado','Recargo pendiente si se paga fuera de término'],
            ...snapshot.cuotas.map(q=>[q.numero,csvText(q.concepto),q.vencimiento,csvMoney(q.monto_centavos),
              q.segundo_vencimiento,q.segundo_vencimiento?csvMoney(q.segundo_importe_centavos):'',
              csvMoney(q.imputado_centavos),csvMoney(q.pendiente_centavos),label(q.estado),
              csvMoney(q.credito_arrastrado_centavos),csvMoney(BigInt(q.imputado_centavos)-BigInt(q.credito_arrastrado_centavos||0)),
              csvMoney(q.recargo_cobrado_centavos),csvMoney(q.recargo_restante_centavos)]),
            [],
            ['Fecha de cobro','Medio','Concepto','Moneda','Importe','Estado','Referencia','Movimiento','Motivo de anulación','Anulado por','Fecha y hora de anulación (Argentina)','Aplicado como crédito en chequera nueva','Importe vigente del cobro','Recargo incluido en el importe','Fecha de la transferencia'],
            ...pagos.map(pay=>[pay.fecha,csvText(paymentMeans[pay.medio]||pay.medio),csvText(pay.concepto),
              csvText(pay.moneda),csvMoney(pay.monto_centavos),label(pay.estado),csvText(pay.referencia),csvText(pay.id),csvText(pay.motivo_anulacion),csvText(pay.anulado_por),csvText(pay.anulado_en),pay.arrastrado?'Sí':'',csvMoney(pay.estado==='confirmado'?pay.monto_centavos:'0'),csvMoney(pay.recargo_centavos),pay.fecha_transferencia||'']),
            ...(transfers.length?[
              [],
              ['Movimiento de transferencia','Estado del cobro','Fecha de acreditación','Conciliación'],
              ...transfers.map(pay=>[csvText(pay.id),label(pay.estado),pay.acreditacion||'',
                pay.estado==='anulado'?(pay.acreditacion?'Acreditada antes de la anulación':'Anulada sin acreditación'):
                  pay.acreditacion?'Acreditación verificada':'Pendiente de verificar'])
            ]:[]),
            ...(converted.length?[
              [],
              ['Movimiento convertido','Moneda recibida','Importe recibido','Moneda de cuenta','Cotización por unidad recibida','Importe convertido','Importe vigente'],
              ...converted.map(pay=>[csvText(pay.id),csvText(pay.moneda_recibida),csvMoney(pay.recibido_centavos),
                csvText(pay.moneda),exchangeRate(pay.cotizacion_micros,false),csvMoney(pay.monto_centavos),
                csvMoney(pay.estado==='confirmado'?pay.monto_centavos:'0')])
            ]:[]),
            ...(liquidacion?[
              [],
              ['Liquidación de baja','Solicitud','Revisión','Fecha de baja','Registró','Moneda','Cobrado al liquidar',
                'Retención','Saldo cancelado','Devolución pendiente','Devolución registrada','Valor actualizado del viaje','Cobrado sin distribuir','Deuda vencida'],
              ['Baja ejecutada',csvText(liquidacion.solicitud_id),liquidacion.revision,
                date(liquidacion.ejecutada_en),csvText(liquidacion.ejecutada_por),csvText(snapshot.cuenta.moneda),
                ...[liquidacion.cobrado_centavos,liquidacion.retencion_centavos,snapshot.baja.saldo_cancelado_centavos,
                  snapshot.baja.devolucion_pendiente_centavos,snapshot.baja.devolucion_registrada_centavos,liquidacion.valor_viaje_centavos,unallocatedWithdrawal(liquidacion),snapshot.baja.deuda_vencida_centavos].map(csvMoney)],
              ...(liquidacion.devolucion_fecha?[
                [],
                ['Fecha de devolución','Medio','Referencia','Registró','Moneda','Importe'],
                [date(liquidacion.devolucion_fecha),csvText(paymentMeans[liquidacion.devolucion_medio]),
                  csvText(liquidacion.devolucion_referencia),csvText(liquidacion.devolucion_actor),
                  csvText(snapshot.cuenta.moneda),csvMoney(snapshot.baja.devolucion_registrada_centavos)]
              ]:[])
            ]:[])
          ];
        },'cuenta-individual.csv');
        content.querySelector('[data-chequera-print]')?.addEventListener('click',()=>window.print());
        if(['cuenta','bajas'].includes(tab)){
          const extras=document.createElement('div');
          content.append(extras);
          const {mountPassengerExtras}=await import('/assets/js/modules/passenger-extras.js?v=20261223-1');
          void mountPassengerExtras(extras,{passengerId:id,request,money,esc});
        }
        if(tab==='documentos'){
          const requirements=content.querySelector('[data-at-document-requirements]');
          const refreshRequirements=()=>window.ElAngelAzulContractInformation.mount(requirements,{id,type:'pasajeros'});
          const files=content.querySelector('[data-at-documents]');
          await Promise.all([refreshRequirements(),files&&window.ElAngelAzulDocuments.mount(files,{
            id,type:'pasajeros',onUpdated:refreshRequirements
          })]);
        }
        if(tab==='medica'&&(canManagePassenger||verFichaMedica)){
          const tutor=tutors.find(person=>person.es_principal)||tutors[0];
          window.ElAngelAzulMedicalRecord.mount(content.querySelector('[data-at-medical-record]'),{
            id,contacto:{pasajero:p.nombre,responsable:tutor?.nombre,telefono:tutor?.telefono,viaje:p.destino},
            onSaved:()=>{
              if(active()) content.querySelector('[data-at-medical-status]').textContent='Ficha médica: Cargada';
            }
          });
        }
        if(tab==='acceso'&&canManagePassenger){
          await window.ElAngelAzulPortalAdmin.mount(content.querySelector('[data-at-portal-access]'),id);
        }
        if(tab==='seguimiento')await notes(content.querySelector('[data-at-notes]'),'pasajeros',id,active,actor);
        if(tab==='bajas')await withdrawals(content.querySelector('[data-at-withdrawals]'),p,account,canDecide,active);
        if(tab==='refinanciaciones')await refinancing(content.querySelector('[data-at-refinancing]'),p,account,canDecide,active);
        if(tab==='reincorporacion')await reincorporation(content.querySelector('[data-at-reincorporation]'),p,active);

      }else if(view==='alta'&&!readOnly){
        const data=await request(API+'/contratos');
        if(!show(`<div class="at-page-head"><div><h1>Nueva ficha de adhesión</h1><p>Elegí el contrato del alumno para completar la ficha con la familia.</p></div></div><p class="at-notice">La ficha abre en otra pestaña. Completá los datos y la firma de la familia; después volvé a Inscripciones para revisar y aprobar. No se duplican pasajeros ni se registran cobros al enviarla.</p><label class="at-contract-search">Buscar colegio, curso o contrato<input type="search" data-at-contract-filter placeholder="Escribí el colegio o el número de contrato"></label><div data-at-contracts>${data.rows.length?data.rows.map(c=>`<article class="at-contract" data-at-contract-text="${esc([c.colegio,c.curso,c.division,c.codigo_contrato,c.destino].join(' ').toLocaleLowerCase('es'))}"><div><h2>${esc(c.colegio)}</h2><p>${esc(c.curso)} ${esc(c.division)} · ${esc(c.destino)} · ${esc(c.codigo_contrato)}</p></div><a class="at-button at-secondary" target="_blank" rel="noopener" href="/#/inscripcion?contrato=${esc(c.codigo)}&amp;modalidad=presencial">Completar ficha ${icon('arrow')}</a></article>`).join(''):'<div class="at-empty"><h2>No hay contratos con inscripción abierta</h2><p>Pedí al administrador que habilite el contrato del grupo. No se crean grupos ni contratos desde Atención.</p></div>'}</div><p data-at-contract-empty hidden>No encontramos un contrato con esa búsqueda.</p><p class="at-small">Se muestran hasta 200 contratos con inscripción abierta.</p>`))return;
        content.querySelector('[data-at-contract-filter]').oninput=e=>{let shown=0;content.querySelectorAll('[data-at-contract-text]').forEach(row=>{row.hidden=!row.dataset.atContractText.includes(e.target.value.trim().toLocaleLowerCase('es'));if(!row.hidden)shown++;});content.querySelector('[data-at-contract-empty]').hidden=shown!==0;};
      }else{show(`<h1>No encontramos esta sección</h1><a class="at-button" href="${BASE}">Volver a Atención</a>`);}
    }catch(error){show(`<div class="at-empty"><h1>No pudimos abrir Atención</h1><p role="alert">${esc(error.message)}</p><button class="at-button" data-at-retry>Volver a consultar</button></div>`);content.querySelector('[data-at-retry]')?.addEventListener('click',()=>mount(root,renderShell,{canManagePassenger,actor}));}
  }
  async function benefits(root,endpoint,editable,active,feedback='') {
    const {regla,proyeccion:p,confirmacion:f,puedeConfirmar,huella,asignaciones=[],candidatos=[],observaciones=[],fueraDePlan=[]}=await request(endpoint+'/liberados');
    if(!root.isConnected||!active()) return;
    const projectionStats=calculation=>dl([
      ['Control previsto',calculation.fecha_control?date(calculation.fecha_control):'Salida sin fecha'],
      ['Pasajeros activos',String(calculation.activos)],['Sin cuenta confirmada',String(calculation.sin_cuenta)],
      ['Pago total',String(calculation.pagados)],['Con atrasos detectados',String(calculation.con_atrasos)],
      ['Fuera de plan por mora',String(calculation.fuera_de_plan ?? 'Sin datos')],
      ...(Object.hasOwn(calculation,'suspendidos_por_mora')?[
        ['Suspendidos por mora',String(calculation.suspendidos_por_mora)],
        ['Rehabilitación pendiente de Caja',String(calculation.pendientes_rehabilitacion)]
      ]:[]),
      ['Elegibles según la regla',String(calculation.elegibles)],['Cumplimiento grupal',calculation.cumple_grupo?'Cumple':'No cumple']
    ]);
    const changedInputs=f&&p?[
      ['fecha_control','fecha de control'],
      ['activos','pasajeros activos'],
      ['sin_cuenta','pasajeros sin cuenta confirmada'],
      ['pagados','pasajeros con pago total'],
      ['con_atrasos','pasajeros con atrasos'],
      ['fuera_de_plan','pasajeros fuera de plan'],
      ['suspendidos_por_mora','pasajeros suspendidos por mora'],
      ['pendientes_rehabilitacion','rehabilitaciones pendientes de Caja'],
      ['elegibles','pasajeros elegibles'],
      ['cumple_grupo','cumplimiento grupal']
    ].filter(([key])=>Object.hasOwn(f.control,key)&&p[key]!==f.control[key]).map(([,title])=>title):[];
    root.innerHTML=`<h2>Liberados</h2>
      ${feedback?`<p role="status" data-benefit-feedback tabindex="-1">${esc(feedback)}</p>`:''}
      ${editable&&p?`<form data-benefit-observe>
        <button type="submit" class="at-button">Registrar control</button><p role="alert"></p>
      </form>`:''}
      ${observaciones.length?`<details open><summary>Historial de cumplimiento · últimos controles</summary>
        ${observaciones.map(({detalle,actor_username,created_at})=>`<details>
          <summary>${date(created_at)} · ${esc(actor_username)} · Regla ${esc(detalle.revision)} · ${esc(detalle.control.cantidad)} liberados</summary>
          ${projectionStats(detalle.control)}
        </details>`).join('')}
      </details>`:''}
      ${p?`<p>Regla versión ${regla.revision} · 1 liberado cada ${regla.cada_pasajeros} elegibles · ${esc(regla.referencia)}</p>
        ${f?'<h3>Proyección actual</h3>':''}
        ${projectionStats(p)}
        ${fueraDePlan.length?`<details><summary>Ver pasajeros fuera de plan por mora</summary>
          <ul>${fueraDePlan.map(row=>`<li><a href="${link('pasajeros',{id:row.id,seccion:'cuenta'})}">${esc(row.apellido)}, ${esc(row.nombre)}</a>
            · ${row.estado==='suspendido'?'Suspendido por mora':'Rehabilitación pendiente de Caja'}</li>`).join('')}</ul>
        </details>`:''}
        <p>Liberados proyectados: <strong>${p.cantidad}</strong></p>
        ${f&&p.cantidad!==f.cantidad?`<p class="at-notice" role="status">La proyección actual es de
          ${p.cantidad} y el cálculo confirmado es de ${f.cantidad}. Revisá el cambio antes de realizar nuevas asignaciones.</p>`:''}
        ${changedInputs.length?`<p class="at-notice" role="status">Cambios desde la confirmación:
          ${esc(changedInputs.join(', '))}. Consultá el cálculo confirmado para comparar.</p>`:''}
        ${f?`<details data-benefit-snapshot><summary>Cálculo confirmado</summary>
          <p role="status">Confirmados: <strong>${f.cantidad}</strong> · ${date(f.confirmada_en)} · ${esc(f.actor)}</p>
          <p>Datos al ${date(f.control.al_dia)} · Regla confirmada versión ${f.revision}</p>
          ${projectionStats(f.control)}
        </details>`:''}
      `: '<p>Este contrato aún no tiene una regla de liberados.</p>'}
      ${f?`<p>${asignaciones.length} de ${f.cantidad} cupos asignados.</p>
        ${asignaciones.length?table(['Cupo','Pasajero','Referencia','Asignado por'],asignaciones.map(a=>`<tr>
          <td>${a.cupo}</td><td><a href="${link('pasajeros',{id:a.pasajero_id})}">${esc(a.apellido)}, ${esc(a.nombre)}</a>
          <small><a href="${link('pasajeros',{id:a.pasajero_id,seccion:'cuenta'})}">Ver estado de cuenta<span class="sr-only"> de ${esc(a.nombre)} ${esc(a.apellido)}</span></a></small></td>
          <td>${esc(a.referencia)}</td><td>${esc(a.actor)} · ${date(a.asignada_en)}</td></tr>`)):''}
        ${editable&&candidatos.length?`<form data-benefit-assign class="admin-pasajeros-form">
          <label>Pasajero<select name="pasajeroId" required><option value="">Elegí un pasajero</option>
            ${candidatos.map(c=>`<option value="${esc(c.id)}">${esc(c.apellido)}, ${esc(c.nombre)} · ${esc(c.documento)}</option>`).join('')}
          </select></label>
          <label>Referencia de la asignación<textarea name="referencia" required minlength="3" maxlength="2000" rows="2"></textarea></label>
          <p>La asignación queda en el historial del contrato. Los importes y cobros requieren su propio movimiento.</p>
          <button type="submit" class="at-button">Asignar cupo</button><p role="alert"></p>
        </form>`:''}`:''}
      ${editable&&!f?`<details><summary>${regla?'Actualizar regla':'Configurar regla'}</summary>
        <form data-benefit-rule class="admin-pasajeros-form"><fieldset class="admin-payment-fields">
          <label>Pasajeros elegibles por liberado<input name="cadaPasajeros" type="number" min="1" max="10000" value="${esc(regla?.cada_pasajeros)}" required></label>
          <label>Días antes de salir para el control<input name="diasControl" type="number" min="0" max="365" value="${esc(regla?.dias_control??60)}" required></label>
          <label>Porcentaje mínimo del grupo elegible<input name="porcentajeGrupal" type="number" min="0" max="100" value="${esc(regla?.porcentaje_grupal)}" required></label>
          <label class="at-check"><input name="pagoTotal" type="checkbox" ${regla?.exige_pago_total?'checked':''}> Exigir pago total</label>
          <label class="at-check"><input name="puntualidad" type="checkbox" ${regla?.exige_puntualidad?'checked':''}> Exigir puntualidad en la chequera vigente</label>
          <label class="at-check"><input name="sinAtrasos" type="checkbox" ${regla?.exige_sin_atrasos_previos?'checked':''}> Exigir chequeras sin atrasos anteriores</label>
          <label class="admin-payment-wide">Cláusula o referencia contractual<textarea name="referencia" required minlength="3" maxlength="2000" rows="3">${esc(regla?.referencia)}</textarea></label>
          <button type="submit" class="at-button">Guardar regla</button></fieldset><p role="alert"></p>
        </form></details>`:''}
      ${editable&&p&&!f&&!puedeConfirmar?`<p class="at-notice">${!p.fecha_control?'Cargá la fecha de salida para calcular el día de control.':p.al_dia<p.fecha_control?`Podés confirmar los cupos desde el ${date(p.fecha_control)} si el contrato está activo.`:'El contrato debe estar activo para confirmar los cupos.'}</p>`:''}
      ${editable&&puedeConfirmar?`<form data-benefit-confirm>
        <label class="at-check"><input name="confirmada" type="checkbox" required> Confirmo el cálculo según la regla de este contrato.</label>
        <button type="submit" class="at-button">Confirmar total de liberados</button><p role="alert"></p>
      </form>`:''}`;
    for (const form of root.querySelectorAll('form')) form.onsubmit=async event=>{
      event.preventDefault();
      const fields=new FormData(form),button=form.querySelector('button'),message=form.querySelector('[role=alert]');
      button.disabled=true;
      message.textContent='';
      try {
        if (form.hasAttribute('data-benefit-observe')) {
          const {creada}=await request(endpoint+'/liberados/observar',{huella});
          if(active()) await benefits(root,endpoint,editable,active,creada?'Control registrado.':'El historial ya contiene este control.');
          return;
        }
        if (form.hasAttribute('data-benefit-confirm')) await request(endpoint+'/liberados/confirmar',{huella,confirmada:fields.has('confirmada')});
        else if (form.hasAttribute('data-benefit-assign')) await request(endpoint+'/liberados/asignar',{
          pasajeroId:fields.get('pasajeroId'),referencia:fields.get('referencia')
        });
        else await request(endpoint+'/liberados',{
          revision:regla?.revision||0,cadaPasajeros:Number(fields.get('cadaPasajeros')),diasControl:Number(fields.get('diasControl')),
          porcentajeGrupal:Number(fields.get('porcentajeGrupal')),pagoTotal:fields.has('pagoTotal'),
          puntualidad:fields.has('puntualidad'),sinAtrasos:fields.has('sinAtrasos'),referencia:fields.get('referencia')
        });
        if(active()) await benefits(root,endpoint,editable,active);
      } catch(error) {
        const reviewing=form.matches('[data-benefit-observe], [data-benefit-confirm]');
        if (error.status===409&&reviewing&&active()) {
          try {
            await benefits(root,endpoint,editable,active,'El control cambió. Se actualizaron los datos. Revisalos antes de continuar.');
            if(active()) root.querySelector('[data-benefit-feedback]')?.focus();
            return;
          } catch {
            message.textContent='El control cambió y no pudimos actualizarlo. Volvé a abrir Liberados.';
            return;
          }
        }
        message.textContent=error.message;
      }
      finally { button.disabled=false; }
    };
  }
  async function reincorporation(root,person,active,feedback='') {
    const path=API+'/pasajeros/'+encodeURIComponent(person.id)+'/reincorporaciones';
    const {puedeGrabar,contexto,historial}=await request(path);
    if (!root.isConnected||!active()) return;
    const blocked=!contexto||contexto.bloqueo;
    const price=contexto?.precio,baja=contexto?.baja;
    root.innerHTML=`<h2>Reincorporación</h2>${feedback?`<p class="at-notice" role="status">${esc(feedback)}</p>`:''}
      <p>La deuda es el precio vigente del contrato menos lo ya pagado por el viaje, en cuotas nuevas. Lo pagado no se modifica ni se borra. Los recargos cobrados van aparte y los impagos no se suman.</p>
      ${contexto?dl([['Viaje',contexto.viaje?new Intl.DateTimeFormat('es-AR',{timeZone:'UTC',month:'long',year:'numeric'}).format(new Date(contexto.viaje)):'Sin fecha cargada'],
        ['Precio vigente',price?money(price.centavos)+' · desde el '+date(price.desde):'Sin precio vigente en el registro'],
        ...(baja?[['Dado de baja el',date(baja.ejecutada_en)],['Deuda de la baja, no se suma',money(baja.deuda_vencida_centavos)]]:[]),
        ...(Number(baja?.devuelto_centavos)>0?[['Ya devuelto, no cuenta como pagado',money(baja.devuelto_centavos)]]:[]),
        ['Pagado',money(contexto.pagado_centavos)],
        ...(price?[['Saldo a reincorporar',money(BigInt(price.centavos)-BigInt(contexto.pagado_centavos))]]:[])]):
        '<p>Tu cuenta consulta las reincorporaciones, pero no las graba.</p>'}
      ${contexto?.bloqueo?`<p class="at-notice">${esc(contexto.bloqueo)}</p>`:''}
      ${!blocked&&baja?'<p class="at-notice">Al grabar, el pasajero vuelve a estar activo con la misma ficha. La baja queda en el historial.</p>':''}
      ${!blocked&&['suspendido','pendiente_rehabilitacion'].includes(contexto.mora)?`<p class="at-notice">Este pasajero está en mora. Podés elegir: la rehabilitación (paga lo vencido y conserva su chequera, la registra Caja) o la reincorporación (chequera nueva al precio vigente, sin pagar antes lo vencido).</p>`:''}
      ${puedeGrabar&&!blocked?`<form data-simulate class="admin-pasajeros-form"><fieldset class="admin-payment-fields"><legend>1. Simular</legend>
        ${price?'':'<label>Monto vigente acordado<input name="monto" inputmode="decimal" required></label>'}
        <label>Cantidad de cuotas<input name="cuotas" type="number" min="1" max="23" placeholder="Hasta el mes anterior al viaje"></label>
        <label>Día del segundo vencimiento<input name="segundoDia" type="number" min="1" max="28" placeholder="16, si hay recargo"></label>
        <label>Recargo del segundo vencimiento, por cuota<input name="recargo" inputmode="decimal" placeholder="Valor general de Configuración"></label>
      </fieldset><div class="admin-pasajeros-form-actions"><button type="submit" class="at-button at-secondary">Simular</button></div><p role="alert"></p></form><div data-preview aria-live="polite"></div>`:''}
      <h3>Reincorporaciones grabadas</h3>
      ${historial.length?table(['Fecha','Chequera','Precio aplicado','Pagado','Saldo en cuotas','Usuario','Motivo'],historial.map(row=>`<tr>
        <td>${date(row.creada_en)}</td><td>Versión ${row.revision_cuenta}</td>
        <td>${money(row.monto_vigente_centavos)}${row.monto_origen==='manual'?' (cargado a mano)':''}</td>
        <td>${money(row.pagado_centavos)}</td><td>${money(row.saldo_centavos)}</td>
        <td>${esc(row.actor)}</td><td>${esc(row.motivo)}${row.volvio_de_baja?'<small>Volvió después de una baja</small>':''}</td></tr>`))
        +`<p><a href="${link('pasajeros',{id:person.id,seccion:'cuenta'})}">Ver chequera vigente</a></p>`:'<p>Todavía no hay reincorporaciones.</p>'}`;
    const form=root.querySelector('[data-simulate]');
    if (!form) return;
    const preview=root.querySelector('[data-preview]');
    let latest=0;
    form.oninput=()=>{latest++;preview.innerHTML='';};
    form.onsubmit=async event=>{
      event.preventDefault();
      const current=++latest,values=Object.fromEntries(new FormData(form));
      const button=form.querySelector('button'),error=form.querySelector('[role=alert]');
      for (const key of ['monto','recargo']) if (values[key]) values[key]=values[key].trim().replace(',','.');
      button.disabled=true;
      error.textContent='';
      preview.innerHTML='';
      try {
        const simulation=await request(path+'/simulacion?'+new URLSearchParams(values));
        if (current===latest&&active()) confirmation(simulation,values.monto);
      } catch(failure) { error.textContent=failure.message; }
      finally { button.disabled=false; }
    };
    function confirmation(simulation,monto) {
      const operation=crypto.randomUUID(),saldo=BigInt(simulation.saldo_centavos);
      preview.innerHTML=`<form data-record class="admin-pasajeros-form"><h3>2. Revisar y confirmar</h3>
        ${dl([['Monto vigente',money(simulation.monto_vigente_centavos)+(simulation.monto_origen==='manual'?' · cargado a mano':' · del registro')],
          ['Pagado, queda acreditado',money(simulation.pagado_centavos)],['Saldo en cuotas nuevas',money(saldo)]])}
        ${table(['Cuota','Primer vencimiento','Importe','Segundo vencimiento','Recargo desde el 16'],simulation.cuotas.map((q,i)=>`<tr data-quota>
          <td>${i+1}</td>
          <td><input type="date" name="vencimiento" value="${esc(q.vencimiento)}" aria-label="Primer vencimiento de la cuota ${i+1}" required></td>
          <td><input name="monto" inputmode="decimal" value="${decimalUnits(q.monto_centavos)}" aria-label="Importe de la cuota ${i+1}" required></td>
          <td><input type="date" name="segundoVencimiento" value="${esc(q.segundo_vencimiento||'')}" aria-label="Segundo vencimiento de la cuota ${i+1}"></td>
          <td><input name="recargoSegundo" inputmode="decimal" value="${q.segundo_vencimiento?decimalUnits(q.recargo_segundo_centavos):''}" aria-label="Recargo de la cuota ${i+1}"></td></tr>`))}
        <p data-total role="status"></p>
        <label>Motivo conversado con la familia<textarea name="motivo" rows="3" minlength="3" maxlength="2000" required></textarea></label>
        <label class="at-check"><input name="confirmada" type="checkbox" required> Confirmo la reincorporación. Se arma una chequera nueva y la anterior queda en el historial.</label>
        <button type="submit" class="at-button">Grabar reincorporación</button><p role="alert"></p></form>`;
      const record=preview.querySelector('[data-record]');
      const value=(row,name)=>row.querySelector(`[name=${name}]`).value.trim().replace(',','.');
      const quotas=()=>[...record.querySelectorAll('[data-quota]')].map(row=>Object.fromEntries(
        ['vencimiento','monto','segundoVencimiento','recargoSegundo'].map(name=>[name,value(row,name)])));
      const total=()=>{
        const sum=quotas().reduce((acc,q)=>{
          const [whole,fraction='']=q.monto.split('.');
          return /^\d+(\.\d{1,2})?$/.test(q.monto)?acc+BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0')):acc;
        },0n);
        record.querySelector('[data-total]').textContent=sum===saldo?`Las cuotas suman ${money(sum)}.`:
          `Las cuotas suman ${money(sum)} y el saldo es ${money(saldo)}: ${sum<saldo?'faltan '+money(saldo-sum):'sobran '+money(sum-saldo)}.`;
      };
      record.oninput=total;
      total();
      record.onsubmit=async event=>{
        event.preventDefault();
        const button=record.querySelector('button'),error=record.querySelector('[role=alert]');
        button.disabled=true;
        error.textContent='';
        try {
          const result=await request(path,{id:operation,huella:simulation.huella,monto,cuotas:quotas(),
            motivo:record.elements.motivo.value,confirmada:record.elements.confirmada.checked});
          if (active()) await reincorporation(root,person,active,result.creada?
            `Reincorporación grabada: chequera versión ${result.revision_cuenta}.`:'Esta reincorporación ya estaba grabada.');
        } catch(failure) { error.textContent=failure.message; }
        finally { button.disabled=false; }
      };
    }
  }
  async function refinancing(root,person,account,canDecide,active,feedback='') {
    const path=API+'/pasajeros/'+encodeURIComponent(person.id)+'/refinanciaciones';
    const {solicitudes,oferta,historial}=await request(path);
    if (!root.isConnected||!active()) return;
    const pending=solicitudes.find(row=>row.estado==='pendiente');
    const open=solicitudes.some(row=>['pendiente','autorizada'].includes(row.estado));
    const stale=row=>row.cuenta_cambio||row.propuesta?.pagado_centavos!==account.pagado_centavos||
      row.propuesta?.saldo_anterior_centavos!==account.saldo_centavos;
    root.innerHTML=`<h2>Refinanciación</h2>${feedback?`<p class="at-notice" role="status">${esc(feedback)}</p>`: ''}
      ${!readOnly && !open && person.estado==='activo' && account.cuenta?`<form data-request-refinancing class="admin-pasajeros-form">
        <label>Motivo conversado con la familia<textarea name="motivo" rows="3" minlength="3" maxlength="2000" required></textarea></label>
        <button type="submit" class="at-button">Registrar solicitud</button><p role="alert"></p>
      </form>`:''}
      ${pending&&canDecide?`<form data-decide-refinancing class="admin-pasajeros-form"><fieldset class="admin-payment-fields">
        <legend>Registrar decisión del dueño</legend>
        <label>Decisión<select name="estado"><option value="rechazada">Rechazar</option>${oferta?.planes.length?'<option value="autorizada">Autorizar propuesta</option>':''}</select></label>
        <label data-refinancing-plan hidden>Plan al precio actualizado<select name="planId" disabled>
          <option value="">Elegí un plan</option>${(oferta?.planes||[]).map(plan=>`<option value="${esc(plan.id)}">${esc(plan.nombre)} · ${money(plan.total_centavos)}</option>`).join('')}
        </select></label>
        <div class="admin-payment-wide" data-refinancing-preview></div>
        <label>Dueño que comunicó la decisión<input name="autoridad" minlength="3" maxlength="120" required></label>
        <label class="admin-payment-wide">Detalle<textarea name="decision" rows="3" minlength="3" maxlength="2000" required></textarea></label>
        <label class="admin-payment-wide at-check"><input name="confirmada" type="checkbox" required> Confirmo que consulté al dueño.</label>
        <button type="submit" class="at-button">Guardar decisión</button>
      </fieldset><p role="alert"></p></form>`:''}
      <h3>Historial de solicitudes</h3>
      ${solicitudes.map(row=>`<details ${row.id===pending?.id||row.estado==='autorizada'||(row.id===solicitudes[0]?.id&&row.estado==='aplicada')?'open':''}><summary>${esc(refinanceState[row.estado])} · ${date(row.registrada_en)}</summary>
        <p>${esc(row.motivo)}</p>
          ${row.decidida_en?`<p>${esc(row.autoridad)} · ${esc(row.decision)}</p><p>Decisión registrada por ${esc(row.decidida_por)} el ${date(row.decidida_en)}.</p>`:''}
        ${row.propuesta?`<p>${row.aplicada_en?`Aplicada el ${date(row.aplicada_en)} · Chequera versión ${row.revision_cuenta}`:row.estado==='reemplazada'?'Autorización anterior.':'Propuesta autorizada pendiente de aplicar.'}</p>${dl([
          ['Plan',row.propuesta.plan.nombre],['Precio actualizado',money(row.propuesta.plan.total_centavos)],
          ['Pagado',money(row.propuesta.pagado_centavos)],['Saldo anterior',money(row.propuesta.saldo_anterior_centavos)],
          ['Saldo al refinanciar',money(row.propuesta.nuevo_saldo_centavos)]])}
          <details><summary>Ver condiciones y cuotas autorizadas</summary>
            <p>${esc(row.propuesta.plan.condiciones||'Sin condiciones adicionales.')}</p>
            ${table(['Cuota','Primer vencimiento','Importe','Segundo vencimiento pactado'],row.propuesta.plan.cronograma.map(q=>`<tr>
              <td>${esc(q.concepto)}</td><td>${date(q.vencimiento)}</td><td>${money(q.monto_centavos)}</td>
              <td>${q.segundo_vencimiento?date(q.segundo_vencimiento)+' · '+money(BigInt(q.monto_centavos)+BigInt(q.recargo_segundo_centavos)):'—'}</td></tr>`))}
          </details>`:''}
        ${row.estado==='aplicada'? `<p><a class="at-button at-secondary" href="${path}/${esc(row.id)}.pdf">Descargar constancia de refinanciación</a></p>`:''}
        ${row.estado==='autorizada'&&stale(row)?'<p class="at-notice">La cuenta cambió después de la autorización. Revisá la propuesta con el dueño antes de aplicar.</p>':''}
        ${row.estado==='autorizada'&&canDecide&&!stale(row)?`<form data-apply-refinancing="${esc(row.id)}">
          ${overdueNotice(row.propuesta.plan.cronograma,row.propuesta.pagado_centavos)}
          <label class="at-check"><input type="checkbox" required> Confirmo aplicar el plan autorizado. Lo pagado se acredita desde las primeras cuotas de la nueva chequera.</label>
          <button type="submit" class="at-button">Aplicar refinanciación</button><p role="alert"></p></form>`:''}
        ${row.estado==='autorizada'&&canDecide?`<details><summary>Preparar una nueva autorización</summary>
          <form data-replace-refinancing="${esc(row.id)}" class="admin-pasajeros-form">
            <label>Motivo de la revisión<textarea name="motivo" minlength="3" maxlength="2000" rows="3" required></textarea></label>
            <label class="at-check"><input name="confirmada" type="checkbox" required> Confirmo que la nueva propuesta se consultará con el dueño.</label>
            <button type="submit" class="at-button">Crear solicitud de revisión</button><p role="alert"></p>
          </form></details>`:''}
        ${row.reemplazada_por_id?`<p>Motivo del reemplazo: ${esc(row.motivo_reemplazo)} · ${esc(row.reemplazo_actor)} · ${date(row.reemplazada_en)}</p>`:''}
        ${row.estado==='aplicada'?`<a href="${link('pasajeros',{id:person.id,seccion:'cuenta'})}">Ver chequera vigente</a>`:''}
      </details>`).join('')||'<p>Todavía no hay solicitudes.</p>'}
      ${historial.length?`<h3>Chequeras anteriores</h3>${historial.map(row=>`<details>
        <summary>Versión ${row.revision_cuenta} · ${esc(row.plan_nombre||'Plan confirmado')} · ${money(row.total_centavos)}</summary>
        ${table(['Cuota','Vencimiento','Importe','Acreditado'],row.cuotas.map(q=>`<tr><td>${q.numero} · ${esc(q.concepto)}</td>
          <td>${date(q.vencimiento)}</td><td>${money(q.monto_centavos)}</td><td>${money(q.acreditado_centavos)}</td></tr>`))}
      </details>`).join('')}`:''}`;
    const create=root.querySelector('[data-request-refinancing]');
    const decision=root.querySelector('[data-decide-refinancing]');
    const operation=crypto.randomUUID();
    const plan=()=>oferta?.planes.find(row=>row.id===decision?.elements.planId.value);
    if (decision) {
      const update=()=>{
        const show=decision.elements.estado.value==='autorizada',selected=plan();
        decision.querySelector('[data-refinancing-plan]').hidden=!show;
        decision.elements.planId.disabled=!show;
        decision.elements.planId.required=show;
        decision.querySelector('[data-refinancing-preview]').innerHTML=show&&selected?dl([
          ['Pagado',money(oferta.pagado_centavos)],['Saldo anterior',money(oferta.saldo_centavos)],
          ['Nuevo saldo propuesto',money(BigInt(selected.total_centavos)-BigInt(oferta.pagado_centavos))]
        ])+overdueNotice(selected.cronograma,oferta.pagado_centavos):'';
      };
      decision.elements.estado.onchange=update;
      decision.elements.planId.onchange=update;
    }
    for (const form of root.querySelectorAll('[data-apply-refinancing]')) form.onsubmit=async event=>{
      event.preventDefault();
      const button=form.querySelector('button'),error=form.querySelector('[role=alert]');
      button.disabled=true;
      error.textContent='';
      try {
        await request(path+'/'+encodeURIComponent(form.dataset.applyRefinancing)+'/aplicar',{confirmada:form.querySelector('input').checked});
        if(active()) await refinancing(root,person,account,canDecide,active);
      } catch(failure) {
        if (!active()) return;
        error.textContent=failure.message;
        if (failure.status===409) {
          try {
            const refreshed=await request(API+'/pasajeros/'+encodeURIComponent(person.id));
            if (active()) await refinancing(root,refreshed.pasajero,refreshed.cuenta,canDecide,active,failure.message);
          } catch(refreshFailure) {
            if (active()) error.textContent=failure.message+' '+refreshFailure.message;
          }
        }
      }
      finally { button.disabled=false; }
    };
    for (const form of root.querySelectorAll('[data-replace-refinancing]')) {
      const successor=crypto.randomUUID();
      form.onsubmit=async event=>{
        event.preventDefault();
        const fields=new FormData(form),button=form.querySelector('button'),error=form.querySelector('[role=alert]');
        button.disabled=true;
        error.textContent='';
        try {
          await request(path+'/'+encodeURIComponent(form.dataset.replaceRefinancing)+'/reemplazar',{
            id:successor,motivo:fields.get('motivo'),confirmada:fields.has('confirmada')
          });
          if(active()) await refinancing(root,person,account,canDecide,active);
        } catch(failure) { error.textContent=failure.message; }
        finally { button.disabled=false; }
      };
    }
    for(const form of [create,decision].filter(Boolean)) form.onsubmit=async event=>{
      event.preventDefault();
      const values=Object.fromEntries(new FormData(form)),button=form.querySelector('button'),error=form.querySelector('[role=alert]');
      button.disabled=true;
      error.textContent='';
      try {
        if(form===create) await request(path,{...values,id:operation});
        else await request(path+'/'+encodeURIComponent(pending.id)+'/decision',{
          ...values,confirmada:values.confirmada==='on',huella:plan()?.huella,
          pagadoCentavos:oferta?.pagado_centavos,saldoCentavos:oferta?.saldo_centavos
        });
        if(active()) await refinancing(root,person,account,canDecide,active);
      } catch(failure) { error.textContent=failure.message; }
      finally { button.disabled=false; }
    };
  }
  async function withdrawals(root,passenger,account,canDecide,active){
    const path = API+'/pasajeros/'+encodeURIComponent(passenger.id)+'/bajas';
    let operationId = crypto.randomUUID();
    const dateText = row=>`${date(row.registrada_en)} · ${esc(row.registrada_por)} · ${withdrawalChannel[row.canal]}`;
    const overdue = () => account.cuotas.filter(q=>q.estado==='vencida').reduce((sum,q)=>sum+BigInt(q.pendiente_centavos),0n);
    // Mismo cálculo que guarda el servidor: lo cobrado sin imputar se descuenta de lo vencido.
    const debt = () => account.cuenta ? overdue()-BigInt(account.sin_imputar_centavos) : 0n;
    const debtNotice = () => debt()>0n ? `<p class="at-notice" data-withdrawal-debt>Tiene ${money(debt())} de cuotas vencidas sin pagar. La baja se puede hacer igual: la deuda queda registrada y después ya no se cobra desde el sistema.</p>` : '';
    const currentAccount = () => account.cuenta ? dl([['Pagado',money(account.pagado_centavos)],...(Number(account.recargos_centavos)>0?[['Recargos cobrados, aparte del viaje',money(account.recargos_centavos)]]:[]),['Saldo vigente',money(account.saldo_centavos)],['Cuotas vencidas',money(overdue())],['Saldo a favor',money(account.saldo_favor_centavos)]]) : '<p>El pasajero todavía no tiene una cuenta confirmada.</p>';
    const asDecimal = cents => cents==null ? '' : (Number(cents)/100).toFixed(2);
    const recordedDeparture=item=>item.salida_al_preparar
      ? `<p>Salida al preparar la revisión: ${date(item.salida_al_preparar)} · ${item.dias_hasta_salida_al_preparar>=0
        ? `${item.dias_hasta_salida_al_preparar} días desde la solicitud hasta la salida`
        : `Solicitud registrada ${Math.abs(item.dias_hasta_salida_al_preparar)} días después de la salida`}</p>`
      : '';
    // Una baja automática ya está dada: su liquidación se carga después, sobre el saldo que canceló.
    const unsettled=row=>Boolean(row.ejecucion)&&!row.ejecucion.liquidacion_id&&!row.revertida_en;
    const balance=row=>unsettled(row)?String(row.ejecucion.saldo_cancelado_centavos):account.saldo_centavos;
    function liquidation(row){
      const revisions = row.liquidaciones || [];
      const previous = revisions[0];
      const download=item=>`<p><a class="at-button at-secondary" href="${path}/${esc(row.id)}/liquidaciones/${esc(item.id)}.pdf">
        Descargar liquidación aprobada · revisión ${item.revision}</a></p>`;
      const settling = unsettled(row);
      const open = row.estado==='autorizada' && (!row.ejecucion||settling);
      const stale = open && previous && (previous.cobrado_centavos!==account.pagado_centavos || previous.saldo_centavos!==balance(row));
      const departureChanged=open&&previous?.salida_al_preparar&&previous.salida_al_preparar!==row.salida_programada;
      const execution = row.ejecucion?`<p><strong>Baja ejecutada.</strong> ${date(row.ejecucion.ejecutada_en)} · ${esc(row.ejecucion.ejecutada_por)}</p>
            ${row.revertida_en?`<p class="at-notice">Volvió al viaje el ${date(row.revertida_en)}. Esta baja queda como historial.</p>`:''}
            ${dl([['Saldo dado de baja',money(row.ejecucion.saldo_cancelado_centavos)],
              ...(Number(row.ejecucion.deuda_vencida_centavos)>0 ? [['Deuda vencida registrada',money(row.ejecucion.deuda_vencida_centavos)]] : []),
              ...(row.devolucion_registrada_centavos ? [['Devolución registrada',money(row.devolucion_registrada_centavos)]] :
                BigInt(row.ejecucion.devolucion_pendiente_centavos||0)>0n ? [['Devolución pendiente de registrar',money(row.ejecucion.devolucion_pendiente_centavos)]] : [])])}
            ${row.devolucion_registrada_centavos ? `<p>Comprobante: ${esc(row.devolucion_referencia)} · Registró: ${esc(row.devolucion_operador)} · ${date(row.devolucion_fecha)}</p>` :
              BigInt(row.ejecucion.devolucion_pendiente_centavos||0)===0n ? row.ejecucion.liquidacion_id ? '<p>La liquidación no contempla una devolución.</p>' : '<p class="at-notice">Liquidación pendiente: falta cargar la cláusula, la retención y la devolución. Lo pagado queda registrado.</p>' : ''}`:'';
      return `<details ${previous||row.ejecucion?'open':''}><summary>Liquidación de baja${previous?' · revisión '+previous.revision:''}</summary>
        ${previous?`<p><strong>Revisión ${previous.revision} · ${previous.aprobada_en?'Aprobada':'Borrador'}</strong> · ${date(previous.preparada_en)} · ${esc(previous.preparada_por)}</p>
          <p>Cláusula aplicable: ${esc(previous.clausula)}</p>
          ${recordedDeparture(previous)}
          ${departureChanged?`<p class="at-notice" role="status">La salida cambió desde esta revisión.
            ${row.salida_programada?`Fecha programada actual: ${date(row.salida_programada)}.`:'Actualmente no hay una salida programada.'}
            Revisá si corresponde preparar otra liquidación.</p>`:''}
          ${dl([['Valor actualizado del viaje',money(previous.valor_viaje_centavos)],['Cobrado al preparar',money(previous.cobrado_centavos)],
            ['Saldo al preparar',money(previous.saldo_centavos)],['Retención prevista',money(previous.retencion_centavos)],
            ['Devolución prevista',money(previous.devolucion_centavos)],['Cobrado sin distribuir',money(unallocatedWithdrawal(previous))]])}
          ${previous.aprobada_en?`<p>Autorizó: ${esc(previous.autoridad)} · Registró: ${esc(previous.aprobada_por)} · ${date(previous.aprobada_en)}</p>${download(previous)}`:''}
          ${execution}
          ${canDecide&&open&&!stale && (previous.aprobada_en?`<form data-withdrawal-final="ejecutar" data-solicitud="${esc(row.id)}" data-liquidacion="${esc(previous.id)}" class="at-note-form">
            <fieldset>${settling?'':debtNotice()}<label class="at-check"><input type="checkbox" required> ${settling?'Confirmo que esta revisión aprobada es la liquidación de la baja ya dada.':'Confirmo la baja con esta revisión aprobada.'} Cualquier devolución se registra aparte.</label>
            <button type="submit" class="at-button">${settling?'Registrar la liquidación':'Ejecutar baja'}</button></fieldset><p role="alert"></p></form>`:
            `<form data-withdrawal-final="aprobar-liquidacion" data-solicitud="${esc(row.id)}" data-liquidacion="${esc(previous.id)}" class="at-note-form">
              <fieldset><label>Dueño que autorizó esta revisión<input name="autoridad" required minlength="2" maxlength="120"></label>
              <label class="at-check"><input type="checkbox" required> Confirmo que el dueño autorizó los importes de esta revisión.</label>
              <button type="submit" class="at-button">Registrar aprobación de la revisión</button></fieldset><p role="alert"></p></form>`) || ''}
          ${stale?'<p class="at-notice">La cuenta cambió desde esta revisión. Prepará una nueva antes de usar sus importes.</p>':''}
          ${revisions.length>1?`<details><summary>Revisiones anteriores</summary><ul>
            ${revisions.slice(1).map(item=>`<li>Revisión ${item.revision} · ${date(item.preparada_en)} · ${esc(item.preparada_por)}
              <p>${esc(item.clausula)}</p>${recordedDeparture(item)}<p>Valor ${money(item.valor_viaje_centavos)} · Cobrado ${money(item.cobrado_centavos)} · Saldo ${money(item.saldo_centavos)} · Retención ${money(item.retencion_centavos)} · Devolución ${money(item.devolucion_centavos)} · Cobrado sin distribuir ${money(unallocatedWithdrawal(item))}</p>
              ${item.aprobada_en?`<p>Autorizó: ${esc(item.autoridad)} · Registró: ${esc(item.aprobada_por)} · ${date(item.aprobada_en)}</p>${download(item)}`:'<p>Borrador</p>'}</li>`).join('')}
          </ul></details>`:''}`:execution}
        ${canDecide&&open&&account.cuenta&&(passenger.estado==='activo'||settling)?`<form data-withdrawal-draft="${esc(row.id)}" data-saldo="${balance(row)}" data-revision="${previous?.revision||0}" class="at-note-form"><fieldset>
          <legend>${previous?'Preparar nueva revisión':'Preparar borrador de liquidación'}</legend>
          <label>Cláusula aplicable<textarea name="clausula" required minlength="3" maxlength="2000" rows="3">${esc(previous?.clausula)}</textarea></label>
          ${row.salida_programada?`<p data-withdrawal-timing>Salida programada: ${date(row.salida_programada)} ·
            ${row.dias_entre_registro_y_salida>=0?`${row.dias_entre_registro_y_salida} días corridos desde el registro hasta la salida`:
              `Solicitud registrada ${Math.abs(row.dias_entre_registro_y_salida)} días corridos después de la salida`}.
            Verificá la fecha aplicable según la cláusula.</p>`:
              '<p data-withdrawal-timing>El pasajero no tiene una salida programada. Consultá el contrato para verificar el plazo aplicable.</p>'}
          <p>Precio confirmado de la cuenta · ${money(account.cuenta.total_centavos)}. Ingresá el valor actualizado que corresponde a la cláusula.</p>
          <label>Valor actualizado del viaje (ARS)<input name="valorViaje" inputmode="decimal" value="${asDecimal(previous?.valor_viaje_centavos)}" required></label>
          <label>Retención prevista sobre lo cobrado (ARS)<input name="retencion" inputmode="decimal" value="${asDecimal(previous?.retencion_centavos)}" required></label>
          <label>Devolución prevista (ARS)<input name="devolucion" inputmode="decimal" value="${asDecimal(previous?.devolucion_centavos)}" required></label>
          <p data-withdrawal-limit role="status"></p>
          <button type="submit" class="at-button">Guardar borrador</button>
        </fieldset><p role="alert"></p></form>`:''}</details>`;
    }
    const read = async (feedback='')=>{
      const {solicitudes} = await request(path);
      if (!active()) return;
      const hasCase = solicitudes.some(row=>['pendiente','autorizada'].includes(row.estado)&&!row.revertida_en);
      root.innerHTML = `<h2>Solicitud de baja</h2><p>${readOnly?'':'Registrá el pedido de la familia. '}Administración deja constancia de la decisión del dueño.</p>
        <p role="status">${esc(feedback)}</p><h3>Cuenta actual</h3>${currentAccount()}
        <div class="at-actions">
          <a href="${link('pasajeros',{id:passenger.id,seccion:'cuenta'})}">Consultar chequera y pagos</a>
          <a href="${link('pasajeros',{id:passenger.id,seccion:'contrato'})}">Consultar contrato e inscripción</a>
        </div>
        ${passenger.contrato_id?`<details data-withdrawal-contract><summary>Consultar condiciones firmadas</summary>
          <div data-withdrawal-contract-content aria-live="polite"></div>
          <a href="${link('cuenta-grupal',{id:passenger.contrato_id,origenPasajero:passenger.id,origenSeccion:'bajas'})}">Abrir contrato grupal completo</a>
        </details>`:''}
        ${!readOnly&&!hasCase&&passenger.estado==='activo'?`<form data-withdrawal-create class="at-note-form"><fieldset>
          <label>Canal del pedido<select name="canal"><option value="presencial">Presencial</option><option value="escrito">Escrito</option></select></label>
          <div data-withdrawal-written hidden>
            <label>Escrito original (opcional)<select name="escritoDocumentoId" disabled><option value="">Sin archivo vinculado</option></select></label>
            <p data-withdrawal-doc-status role="status"></p>
            <p>Administración puede cargar el escrito en Documentación como archivo privado de tipo Otro.</p>
          </div>
          <label>Motivo del pedido<textarea name="motivo" required minlength="3" maxlength="2000" rows="3"></textarea></label>
          <button type="submit" class="at-button">Registrar solicitud</button>
        </fieldset><p role="alert"></p></form>`:''}
        <h3>Historial de solicitudes</h3>
        ${solicitudes.length?solicitudes.map(row=>`<article class="at-note"><strong>${esc(withdrawalTitle(row))}</strong><p>${dateText(row)}</p><p>${esc(row.motivo)}</p>
          ${row.escrito_documento_id?`<p><a href="${esc(path)}/escritos/${encodeURIComponent(row.id)}">Descargar escrito original · ${esc(row.escrito_nombre)}</a></p>`:row.canal==='escrito'?'<p>Sin archivo original vinculado.</p>':''}
          ${row.decidida_en?`<p>${date(row.decidida_en)} · Registró: ${esc(row.decidida_por)} · Decisión de: ${esc(row.nombre_autoriza)}</p><p>${esc(row.decision)}</p>
            ${row.cuenta_al_decidir?.sin_cuenta?'<p>Sin cuenta al decidir.</p>':`<p>Pagado al decidir: ${money(row.cuenta_al_decidir.pagado_centavos)} · Saldo: ${money(row.cuenta_al_decidir.saldo_centavos)} · Vencido: ${money(row.cuenta_al_decidir.vencido_centavos)}</p>`}
            ${row.estado==='autorizada'?(row.ejecucion?'':'<p>La solicitud está autorizada. Revisá la liquidación antes de ejecutar la baja.</p>')+liquidation(row):''}`:''}
          ${row.estado==='cancelada'?`<p>Cancelada el ${date(row.cancelada_en)} · Registró: ${esc(row.cancelada_por)}</p><p>${esc(row.cancelacion_motivo)}</p>${row.liquidaciones?.length?liquidation(row):''}`:''}
          ${canDecide&&row.estado==='autorizada'&&!row.ejecucion?`<details><summary>Cancelar solicitud autorizada</summary>
            <form data-withdrawal-cancel="${esc(row.id)}" class="at-note-form"><fieldset>
              <p>El pasajero sigue en el viaje. La decisión y las liquidaciones quedan en el historial.</p>
              <label>Motivo de la cancelación<textarea name="motivo" required minlength="3" maxlength="2000" rows="3"></textarea></label>
              <label class="at-check"><input type="checkbox" required> Confirmo que esta baja no se va a concretar.</label>
              <button type="submit" class="at-button">Cancelar solicitud</button>
            </fieldset><p role="alert"></p></form></details>`:''}
          ${canDecide&&row.estado==='pendiente'?`<details><summary>Registrar decisión del dueño</summary>
            <form data-withdrawal-decision="${esc(row.id)}" class="at-note-form"><fieldset>${debtNotice()}
              <label>Decisión comunicada<select name="estado"><option value="autorizada">Autorizada</option><option value="rechazada">Rechazada</option></select></label>
              <label>Nombre del dueño consultado<input name="nombreAutoriza" required minlength="2" maxlength="120"></label>
              <label>Motivo de la decisión<textarea name="decision" required minlength="3" maxlength="2000" rows="3"></textarea></label>
              <label class="at-check"><input type="checkbox" name="decisionConfirmada" required> Confirmo que el dueño comunicó esta decisión.</label>
              <button type="submit" class="at-button">Guardar decisión</button>
            </fieldset><p role="alert"></p></form></details>`:''}</article>`).join(''):'<p>Todavía no hay solicitudes de baja.</p>'}`;
      const creation=root.querySelector('[data-withdrawal-create]');
      const contractDetails=root.querySelector('[data-withdrawal-contract]');
      if(contractDetails){
        const contractContent=contractDetails.querySelector('[data-withdrawal-contract-content]');
        let loading=false,loaded=false;
        const loadContract=async()=>{
          if(loading||loaded) return;
          loading=true;
          contractContent.textContent='Consultando condiciones…';
          try {
            const {firmado,adendas}=await request(API+'/contratos/'+encodeURIComponent(passenger.contrato_id));
            if(!active()||!contractContent.isConnected) return;
            loaded=true;
            contractContent.innerHTML=firmado?
              `<h3>Condiciones firmadas el ${date(firmado.fecha_firma)}</h3>
                <p class="at-commercial-text">${esc(firmado.condiciones)}</p>
                ${adendas.length?`<h3>Adendas firmadas</h3><ul>${adendas.map(entry=>
                  `<li><strong>Adenda ${entry.numero} · ${date(entry.fecha_firma)}</strong>
                    <p class="at-commercial-text">${esc(entry.resumen)}</p></li>`).join('')}</ul>`:''}`:
              '<p>Este contrato todavía no tiene condiciones firmadas registradas.</p>';
          } catch(error){
            if(!active()||!contractContent.isConnected) return;
            contractContent.innerHTML='<p role="alert"></p><button type="button" class="at-button at-secondary">Reintentar consulta</button>';
            contractContent.querySelector('p').textContent=error.message;
            contractContent.querySelector('button').onclick=loadContract;
          } finally {loading=false;}
        };
        contractDetails.ontoggle=()=>{if(contractDetails.open) void loadContract();};
      }
      if(creation){
        const written=creation.querySelector('[data-withdrawal-written]');
        const field=creation.elements.escritoDocumentoId;
        const status=written.querySelector('[data-withdrawal-doc-status]');
        let loaded=false,loading=false;
        creation.elements.canal.onchange=async()=>{
          const showWritten=creation.elements.canal.value==='escrito';
          written.hidden=!showWritten;
          field.disabled=!showWritten;
          if(!showWritten||loaded||loading)return;
          loading=true;
          status.textContent='Consultando documentos privados…';
          try {
            let cursor=null;
            do {
              const query=cursor?'?'+new URLSearchParams({antes:cursor}):'';
              const page=await request(path+'/escritos'+query);
              if(!active()||!creation.isConnected)return;
              for(const file of page.documentos.filter(file=>file.tipo_documento==='otro'&&!file.visible_familia)){
                field.add(new Option(file.nombre_original,file.id));
              }
              cursor=page.siguiente;
            } while(cursor);
            loaded=true;
            status.textContent=field.options.length===1?'No hay documentos privados del tipo Otro.':'';
          } catch(error) {
            field.length=1;
            status.textContent=error.message;
          } finally {loading=false;}
        };
      }
      for(const form of root.querySelectorAll('[data-withdrawal-draft]')){
        const limit=form.querySelector('[data-withdrawal-limit]');
        const collected=BigInt(account.pagado_centavos);
        const updateLimit=()=>{
          const inputs=['retencion','devolucion'].map(key=>window.ElAngelAzulPayments.amountText(form.elements[key].value));
          const valid=inputs.every(value=>value!==null);
          const sum=valid ? inputs.reduce((total,value)=>{
            const [whole,fraction='']=value.split('.');
            return total+BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
          },0n) : null;
          limit.textContent=sum===null
            ? `Límite conjunto de retención y devolución · ${money(collected)} cobrados.`
            : sum>collected
              ? `La retención y la devolución previstas superan lo cobrado en ${money(sum-collected)}.`
              : `Quedan ${money(collected-sum)} de lo cobrado por distribuir en esta revisión.`;
        };
        form.addEventListener('input',updateLimit);
        updateLimit();
      }
      for(const form of root.querySelectorAll('[data-withdrawal-create],[data-withdrawal-decision],[data-withdrawal-draft],[data-withdrawal-final],[data-withdrawal-cancel]')){
        form.onsubmit = async event=>{
          event.preventDefault();
          const fieldset = form.querySelector('fieldset');
          if (fieldset.disabled) return;
          const values = Object.fromEntries(new FormData(form));
          const target = form.dataset.withdrawalDecision;
          const draft = form.dataset.withdrawalDraft;
          const finalAction = form.dataset.withdrawalFinal;
          const cancelled = form.dataset.withdrawalCancel;
          const alert = form.querySelector('[role=alert]');
          alert.textContent = '';
          fieldset.disabled = true;
          try {
            if(cancelled) await request(path+'/'+encodeURIComponent(cancelled)+'/cancelar',{motivo:values.motivo,cancelacionConfirmada:true});
            else if(finalAction) {
              await request(path+'/'+encodeURIComponent(form.dataset.solicitud)+'/'+finalAction,{
                liquidacionId:form.dataset.liquidacion,autoridad:values.autoridad,
                autorizacionConfirmada:finalAction==='aprobar-liquidacion',ejecucionConfirmada:finalAction==='ejecutar'
              });
              if(finalAction==='ejecutar') {
                const detail=await request(API+'/pasajeros/'+encodeURIComponent(passenger.id));
                passenger.estado=detail.pasajero.estado;
                const stateBadge=root.closest('.at-content')?.querySelector('[data-at-passenger-state]');
                if(stateBadge)stateBadge.innerHTML=badge(passenger.estado);
                account=detail.cuenta;
              }
            } else if(draft) {
              for (const key of ['valorViaje','retencion','devolucion']) {
                values[key] = window.ElAngelAzulPayments.amountText(values[key]);
                if(!values[key]) throw Error('Revisá los importes en pesos. Podés ingresar cero para retención o devolución.');
              }
              await request(path+'/'+encodeURIComponent(draft)+'/liquidacion',{...values,id:operationId,revision:Number(form.dataset.revision),
                pagadoCentavos:account.pagado_centavos,saldoCentavos:form.dataset.saldo});
              operationId=crypto.randomUUID();
            } else if(target) await request(path+'/'+encodeURIComponent(target)+'/decision',{...values,decisionConfirmada:values.decisionConfirmada==='on'});
            else {
              await request(path,{...values,id:operationId});
              operationId=crypto.randomUUID();
            }
            await read(cancelled?'Solicitud cancelada.':finalAction==='ejecutar'?'Baja ejecutada.':finalAction?'Revisión aprobada.':draft?'Borrador guardado.':target?'Decisión guardada.':'Solicitud registrada.');
          } catch(error) {
            if(active())alert.textContent=error.message;
          } finally {fieldset.disabled=false;}
        };
      }
    };
    root.innerHTML='<p role="status">Consultando solicitudes…</p>';
    try { await read(); }
    catch(error){if(active()){root.innerHTML='<p role="alert"></p><button type="button" class="at-button">Volver a consultar</button>';root.querySelector('p').textContent=error.message;root.querySelector('button').onclick=()=>withdrawals(root,passenger,account,canDecide,active);}}
  }

  async function notes(root,kind,id,active,actor){
    if(!root||!active())return;root.innerHTML='<p role="status">Consultando el seguimiento…</p>';
    try{let offset=0;const data=await request(`${API}/${kind}/${id}/notas`);if(!active())return;
      const row=n=>`<article class="at-note" data-note-id="${esc(n.id)}"><p>${esc(n.texto)}</p><footer><strong>${esc(n.actor_username)}</strong> · ${date(n.created_at)} · Presencial</footer></article>`;
      root.innerHTML=`<form class="at-note-form" ${readOnly?'hidden':''}><label>Nueva nota de atención presencial<textarea name="texto" rows="3" required maxlength="4000" placeholder="Qué conversaron y cuál es el próximo paso"></textarea></label><label>Recordar el (opcional)<input name="recordarEl" type="date"></label><button class="at-button" type="submit">Guardar nota</button><p data-at-note-status role="status"></p></form><div data-at-history>${data.rows.length?data.rows.map(row).join(''):'<p data-at-no-notes>Todavía no hay notas de atención.</p>'}</div><button class="at-button at-secondary" data-at-more ${data.next===null?'hidden':''}>Ver notas anteriores</button>${data.fichas?.length?`<h3>Seguimiento de la inscripción</h3><p>Las conversaciones previas a la aprobación se conservan en la ficha original.</p>${data.fichas.map(f=>`<a class="at-button at-secondary" href="${link('fichas',{id:f})}">Abrir ficha de adhesión ${icon('arrow')}</a>`).join('')}`:''}`;
      const key=noteAttemptKey(actor,kind,id);
      let noteId=readNoteAttempt(key);
      const form=root.querySelector('form'),notice=root.querySelector('[data-at-note-status]');
      const button=form.querySelector('button');
      const discard=document.createElement('button');
      discard.type='button';discard.className='at-button at-secondary';discard.textContent='Preparar otra nota';discard.dataset.noteDiscard='';
      form.append(discard);
      let saving=false,blocked=false;
      function updateAttempt() {
        button.textContent=noteId?'Reintentar guardado':'Guardar nota';
        button.disabled=saving||blocked;
        discard.hidden=!noteId;discard.disabled=saving;
      }
      if(noteId) notice.textContent='Hay un guardado sin confirmar. Reintentá con la misma nota y fecha de recordatorio para recuperar el resultado. Prepará otra nota solo si querés iniciar un registro distinto.';
      discard.onclick=()=>{
        if(saving||!noteId||!confirm('La nota anterior puede estar guardada. ¿Querés descartar ese intento y preparar una nota distinta?')) return;
        removeNoteAttempt(key,noteId);noteId=null;blocked=false;
        notice.textContent='Se preparó otra nota. Revisá el texto y el recordatorio y pulsá Guardar nota para registrarla.';
        notice.setAttribute('role','status');updateAttempt();form.elements.texto.focus();
      };
      updateAttempt();
      form.onsubmit=async e=>{
        e.preventDefault();if(saving||blocked) return;
        noteId??=crypto.randomUUID();
        const confirmedId=writeNoteAttempt(key,noteId);
        if(!confirmedId) {
          notice.textContent='No pudimos conservar el intento en el almacenamiento del sitio. No enviamos la nota. Habilitá el almacenamiento y reintentá; el texto y el recordatorio siguen en este formulario.';
          notice.setAttribute('role','alert');updateAttempt();return;
        }
        noteId=confirmedId;
        const operation=noteId;
        const input={id:operation,texto:form.elements.texto.value,recordarEl:form.elements.recordarEl.value};
        saving=true;updateAttempt();form.elements.texto.disabled=true;form.elements.recordarEl.disabled=true;
        notice.textContent='Guardando nota…';
        try {
          const saved=await request(`${API}/${kind}/${id}/notas`,input);
          removeNoteAttempt(key,operation);
          if(!active()) return;
          root.querySelector('[data-at-no-notes]')?.remove();
          if(!root.querySelector(`[data-note-id="${operation}"]`)) {
            root.querySelector('[data-at-history]').insertAdjacentHTML('afterbegin',row(saved.nota));
          }
          form.reset();noteId=null;
          notice.textContent=saved.creada?'Nota guardada. El historial quedó actualizado.':'Se recuperó la nota ya guardada. No se duplicó el recordatorio.';
          notice.setAttribute('role','status');
        } catch(error) {
          if(active()) {
            blocked=error.status===409;
            notice.textContent=!error.status?'No se pudo confirmar el guardado. Reintentá para recuperar la misma nota.':error.message;
            if(blocked) notice.textContent+=' Para registrar contenido distinto, prepará otra nota explícitamente.';
            notice.setAttribute('role','alert');
          }
        } finally {
          saving=false;
          if(active()) {form.elements.texto.disabled=false;form.elements.recordarEl.disabled=false;updateAttempt();if(!noteId)form.elements.texto.focus();}
        }
      };
      const more=root.querySelector('[data-at-more]');offset=data.next;more.onclick=async()=>{more.disabled=true;try{const next=await request(`${API}/${kind}/${id}/notas?offset=${offset}`);if(!active())return;root.querySelector('[data-at-history]').insertAdjacentHTML('beforeend',next.rows.filter(n=>!root.querySelector(`[data-note-id="${n.id}"]`)).map(row).join(''));offset=next.next;more.hidden=offset===null;}catch(error){if(active()){notice.textContent=error.message;notice.setAttribute('role','alert');}}finally{if(active())more.disabled=false;}};
    }catch(error){if(active())root.innerHTML=`<p role="alert">${esc(error.message)}</p><button type="button" class="at-button at-secondary" data-at-notes-retry>Volver a consultar seguimiento</button>`;root.querySelector('[data-at-notes-retry]')?.addEventListener('click',()=>notes(root,kind,id,active,actor));}
  }
  window.ElAngelAzulAttention={overdueNotice,knownAmounts,mount,clearNoteAttempts,clear:()=>{generation++;}};
})();
