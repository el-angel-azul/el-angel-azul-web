// Cuentas del administrador. Estado privado en memoria, nunca en almacenamiento web.
(() => {
  const fresh = () => ({ planId: '', passengerId: '', drafts: new Map(), allocation: null });
  let memory = fresh();
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[char]));
  const money = cents => new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(Number(cents || 0)/100);
  const decimal = cents => cents === null || cents === undefined ? '' : (Number(cents)/100).toFixed(2);
  const amount = value => { const parsed = window.ElAngelAzulPayments.amountText(value); if(!parsed || Number(parsed)<=0)throw Error('Revisá los importes: usá valores positivos con hasta dos decimales.'); return parsed; };
  async function request(path,body){
    let response;
    try { response=await fetch(path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})}); }
    catch (_) { throw Error('No recibimos la confirmación del servidor. Conservamos los datos: revisá la conexión y volvé a intentar.'); }
    const payload=await response.json();if(!response.ok || !payload.ok){const error=Error(payload.error || 'No pudimos consultar la cuenta. Volvé a intentar.');error.status=response.status;throw error;}return payload;
  }
  async function mount(root,{initialPassenger='',onSessionLost=()=>{},canConfigureMora=false,openMoraRules=false,canRehabilitate=false,canManageAccounts=false}={}){
    if(!root)return;
    let plans=[],passengers=[],ticket=0,recargoGeneral='0';
    const notice=(node,error)=>{node.textContent=error.message||error;node.setAttribute('role',error instanceof Error?'alert':'status');node.classList.toggle('admin-form-error',error instanceof Error);if(error.status===401)onSessionLost();};
    root.innerHTML='<h2>Planes, cuotas y saldos</h2><p role="status">Consultando las cuentas…</p>';
    try{
      const [p,pax]=await Promise.all([request('/api/admin/finanzas/planes'),request('/api/google-sheets?sheet=PASAJEROS')]);
      if(!root.isConnected)return;
      plans=p.planes;passengers=pax.rows;recargoGeneral=p.recargo_centavos||'0';
    }catch(error){if(!root.isConnected)return;root.innerHTML='<h2>Planes, cuotas y saldos</h2><p data-account-error class="admin-form-error"></p><button type="button" data-account-retry>Volver a consultar cuentas</button>';notice(root.querySelector('[data-account-error]'),error);root.querySelector('[data-account-retry]').onclick=()=>mount(root,{initialPassenger,onSessionLost,canConfigureMora,openMoraRules,canRehabilitate});return;}
    if(initialPassenger)memory.passengerId=initialPassenger;
    const contracts = [...new Map(plans.map(plan=>[plan.contrato_id,plan.codigo_contrato])).entries()];
    root.innerHTML=`<h2>Planes, cuotas y saldos</h2><p>Configurá las condiciones acordadas y confirmá la cuenta de cada pasajero. Los cobros sin imputar reducen el saldo general; cada cuota se cancela al asignarle un pago.</p>
      ${canManageAccounts ? `<details class="admin-account-plans"><summary>Configurar importes y vencimientos de un plan</summary><p>Editar un plan cambia futuras cuentas. Las cuentas ya confirmadas conservan sus condiciones.</p>
      <label>Plan de pago<select data-account-plan><option value="">Elegí un plan</option>${plans.map(plan=>`<option value="${escape(plan.id)}">${escape(plan.nombre)} · Contrato ${escape(plan.codigo_contrato || 'sin código')}${plan.activo?'':' · Inactivo'}</option>`).join('')}</select></label><div data-account-plan-form></div></details>` : ''}
      ${canConfigureMora ? `<details data-mora-config${openMoraRules ? ' open' : ''}><summary>Reglas de mora por contrato</summary>
        <label>Contrato de la regla<select data-mora-contract><option value="">Elegí un contrato</option>
        ${contracts.map(([id,code])=>`<option value="${escape(id)}">${escape(code||id)}</option>`).join('')}</select></label>
        <div data-mora-rules></div></details>` : ''}
      <div class="admin-account-passenger"><h3>Cuenta del pasajero</h3><label>Pasajero<select data-account-passenger><option value="">Elegí un pasajero</option>${passengers.map(pax=>`<option value="${escape(pax.id)}">${escape([pax.apellido,pax.nombre].filter(Boolean).join(', '))} · DNI ${escape(pax.dni)}</option>`).join('')}</select></label><div data-account-result aria-live="polite"></div></div>`;
    const select=root.querySelector('[data-account-plan]');const editor=root.querySelector('[data-account-plan-form]');
    function renderPlan(){
      const plan=plans.find(row=>row.id===select.value);memory.planId=select.value;if(!plan){editor.replaceChildren();return;}
      const draft=memory.drafts.get(plan.id)||{version:plan.version,planVersion:plan.planVersion,total:decimal(plan.total_centavos),condiciones:plan.condiciones,cuotas:Array.from({length:plan.cuotas},(_,index)=>{const row=plan.cronograma[index];return {concepto:row?.concepto || `Cuota ${index+1}`,vencimiento:row?.vencimiento || '',monto:row?decimal(row.monto_centavos):'',segundoVencimiento:row?.segundo_vencimiento||'',recargoSegundo:row?.segundo_vencimiento?decimal(row.recargo_segundo_centavos):''};})};
      memory.drafts.set(plan.id,draft);
      editor.innerHTML=`<form data-account-conditions><fieldset><div class="admin-account-form-grid"><label>Precio acordado (ARS)<input name="total" inputmode="decimal" value="${escape(draft.total)}" required></label><p>${plan.cuotas} cuotas. Ingresá cada importe y fecha según el acuerdo.</p></div>
        ${plan.precio_propuesta_centavos ? `<p>Precio de la propuesta autorizada · ${money(plan.precio_propuesta_centavos)}</p><button type="button" data-copy-proposal-price>Usar precio de la propuesta</button>` : ''}
        <div class="admin-account-schedule">${draft.cuotas.map((row,index)=>`<div class="admin-account-schedule-row"><label>${index===0?'Concepto de la primera cuota':'Concepto '+(index+1)}<input name="concepto_${index}" value="${escape(row.concepto)}" ${index===0?'placeholder="Ej.: Cuota inicial"':''} maxlength="200" required></label><label>Primer vencimiento ${index+1}<input type="date" name="vencimiento_${index}" value="${escape(row.vencimiento)}" required></label><label>Importe ${index+1} (ARS)<input name="monto_${index}" inputmode="decimal" value="${escape(row.monto)}" required></label><label>Segundo vencimiento ${index+1} (opcional)<input type="date" name="segundo_${index}" value="${escape(row.segundoVencimiento)}"></label><label>Recargo del segundo vencimiento ${index+1} (ARS)<input name="recargo_${index}" inputmode="decimal" value="${escape(row.recargoSegundo)}"></label></div>`).join('')}</div>
        <p data-plan-deadline role="status" hidden></p><p data-plan-balance role="status"></p><label>Condiciones acordadas<textarea name="condiciones" maxlength="10000" rows="3">${escape(draft.condiciones)}</textarea></label><p>La suma debe coincidir con el precio. El segundo vencimiento es opcional: si lo dejás vacío, la cuota no lleva recargo. El recargo corre desde el 16 del mes de la cuota y se cobra una sola vez por cuota. No baja el saldo del viaje.</p><div class="admin-payment-actions"><button type="submit" class="admin-pasajeros-primary">Guardar condiciones del plan</button><button type="button" data-account-plan-reload>Descartar edición y recargar</button></div></fieldset><p data-account-condition-message></p></form>
        <details data-account-history><summary>Historial de precios del plan</summary><div data-price-history></div></details>`;
      const history=editor.querySelector('[data-account-history]');
      const historyPanel=history.querySelector('[data-price-history]');
      const loadHistory=async()=>{
        historyPanel.innerHTML='<p role="status">Consultando historial…</p>';
        try {
          const {historial}=await request('/api/admin/finanzas/planes/'+encodeURIComponent(plan.id)+'/historial');
          if(!historyPanel.isConnected) return;
          const formatDate=new Intl.DateTimeFormat('es-AR',{dateStyle:'short',timeStyle:'short',hourCycle:'h23',timeZone:'America/Argentina/Cordoba'});
          historyPanel.innerHTML=historial.length?`<ul>${historial.map(row=>`<li>Versión ${escape(row.version)}
            · ${money(row.total_centavos)} · ${escape(row.actor)} · ${escape(formatDate.format(new Date(row.fecha)))}</li>`).join('')}</ul>`
            :'<p>Este plan todavía no tiene precios registrados.</p>';
        } catch(error) {
          if(!historyPanel.isConnected) return;
          historyPanel.innerHTML='<p></p><button type="button">Reintentar historial</button>';
          notice(historyPanel.querySelector('p'),error);
          historyPanel.querySelector('button').onclick=loadHistory;
        }
      };
      history.ontoggle=()=>{if(history.open&&!historyPanel.hasChildNodes()) void loadHistory();};
      const form=editor.querySelector('form');const message=editor.querySelector('[data-account-condition-message]');
      const remember=()=>{const data=new FormData(form);draft.total=data.get('total');draft.condiciones=data.get('condiciones');draft.cuotas=draft.cuotas.map((_,index)=>({concepto:data.get(`concepto_${index}`),vencimiento:data.get(`vencimiento_${index}`),monto:data.get(`monto_${index}`),segundoVencimiento:data.get(`segundo_${index}`),recargoSegundo:data.get(`recargo_${index}`)}));};
      const deadlineNotice=form.querySelector('[data-plan-deadline]');
      const reflectDeadline=()=>{
        const deadline=plan.fecha_limite_pago;
        const latest=draft.cuotas.flatMap(row=>[row.vencimiento,row.segundoVencimiento]).filter(Boolean).sort().at(-1);
        deadlineNotice.hidden=!deadline;
        deadlineNotice.textContent=!deadline?'':'Fecha límite del contrato: '+deadline.split('-').reverse().join('/')+
          (latest>deadline?'. El último vencimiento del plan ('+latest.split('-').reverse().join('/')+') es posterior.':'.');
      };
      const balance=form.querySelector('[data-plan-balance]');
      const asCents=value=>{
        const [whole,fraction='']=amount(value).split('.');
        return BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
      };
      const reflectBalance=()=>{
        try {
          const total=asCents(draft.total);
          const sum=draft.cuotas.reduce((subtotal,row)=>subtotal+asCents(row.monto),0n);
          const difference=sum-total;
          balance.textContent='Suma de cuotas: '+money(sum)+'. '+(difference===0n
            ? 'Coincide con el precio acordado.'
            : difference>0n ? 'Excede el precio acordado en '+money(difference)+'.'
              : 'Faltan '+money(-difference)+' para completar el precio acordado.');
        } catch {
          balance.textContent='Completá el precio y los importes de todas las cuotas para comparar los totales.';
        }
      };
      // Al cargar el vencimiento de una cuota nueva se proponen el 16 y el valor general del recargo. Los dos se pueden cambiar o borrar.
      const suggestSurcharge=event=>{
        const index=/^vencimiento_(\d+)$/.exec(event.target.name||'')?.[1];
        // Sin segundo vencimiento no hay recargo: se vacían juntos.
        const cleared=/^segundo_(\d+)$/.exec(event.target.name||'')?.[1];
        if(cleared&&!event.target.value) form.elements['recargo_'+cleared].value='';
        const due=event.target.value,second=index&&form.elements['segundo_'+index],extra=index&&form.elements['recargo_'+index];
        if(!index||!due||second.value||extra.value||recargoGeneral==='0') return;
        const next=new Date(due+'T00:00:00Z');next.setUTCDate(next.getUTCDate()+1);
        second.value=due<due.slice(0,8)+'16'?due.slice(0,8)+'16':next.toISOString().slice(0,10);
        extra.value=decimal(recargoGeneral);
      };
      form.addEventListener('change',suggestSurcharge);
      const updateDraft=()=>{remember();reflectDeadline();reflectBalance();};
      reflectDeadline();
      reflectBalance();
      const copyPrice=form.querySelector('[data-copy-proposal-price]');
      if(copyPrice) copyPrice.onclick=()=>{
        form.elements.total.value=decimal(plan.precio_propuesta_centavos);
        updateDraft();
      };
      form.addEventListener('input',updateDraft);form.addEventListener('change',updateDraft);
      form.addEventListener('submit',async event=>{event.preventDefault();const fieldset=form.querySelector('fieldset');if(fieldset.disabled)return;remember();
        try{const payload={version:draft.version,planVersion:draft.planVersion,moneda:'ARS',total:amount(draft.total),condiciones:draft.condiciones,cuotas:draft.cuotas.map(row=>{
          const raw=String(row.recargoSegundo??'').trim();
          const recargoSegundo=raw?window.ElAngelAzulPayments.amountText(raw):'';
          if(recargoSegundo===null) throw Error('Revisá el recargo: usá hasta dos decimales.');
          return {...row,monto:amount(row.monto),recargoSegundo};
        })};fieldset.disabled=true;notice(message,'Guardando condiciones…');const saved=await request('/api/admin/finanzas/planes/'+encodeURIComponent(plan.id),payload);plans=plans.map(row=>row.id===plan.id?saved.plan:row);window.dispatchEvent(new CustomEvent("eaa-cuentas-cambiadas"));memory.drafts.delete(plan.id);renderPlan();notice(editor.querySelector('[data-account-condition-message]'),'Condiciones guardadas. Las cuentas anteriores conservan sus importes.');if(memory.passengerId)await renderAccount();}
        catch(error){notice(message,error);}finally{fieldset.disabled=false;}
      });
      editor.querySelector('[data-account-plan-reload]').onclick=async()=>{if(!confirm('Se descartarán los cambios de este formulario. ¿Volver a consultar las condiciones guardadas?'))return;try{plans=(await request('/api/admin/finanzas/planes')).planes;memory.drafts.delete(plan.id);renderPlan();}catch(error){notice(message,error);}};
    }
    if(select){select.value=memory.planId;select.onchange=renderPlan;renderPlan();}
    const contractSelect = root.querySelector('[data-mora-contract]');
    if (contractSelect) {
      const panel = root.querySelector('[data-mora-rules]');
      let ruleRequest = 0;
      const showRules = async () => {
        const contractId = contractSelect.value;
        const current = ++ruleRequest;
        if (!contractId) { panel.replaceChildren(); return; }
        const path = '/api/admin/finanzas/mora/contratos/'+encodeURIComponent(contractId);
        panel.innerHTML = '<p role="status">Consultando reglas de mora…</p>';
        try {
          const {reglas,ultimo_vencimiento:ultimoVencimiento,ultimo_vencimiento_pendiente:ultimoPendiente,proximo_vencimiento_sin_cobertura:sinCobertura,vencido_mas_antiguo_sin_cobertura:vencidoSinCobertura} = await request(path);
          if (!panel.isConnected || current!==ruleRequest) return;
          panel.innerHTML = `${reglas.length?`<ul>${reglas.map(row=>`<li>
            Desde ${escape(row.vigente_desde)} · ${row.dias_habiles} días hábiles · calendario hasta ${escape(row.calendario_hasta)}
            ${row.feriados?.length?`<details><summary>Feriados registrados (${row.feriados.length})</summary>
            <ul>${row.feriados.map(holiday=>`<li>${escape(holiday)}</li>`).join('')}</ul></details>`:
              '<span> · Sin feriados registrados</span>'}</li>`).join('')}</ul>`:'<p>Todavía no hay reglas de mora para este contrato.</p>'}
            ${vencidoSinCobertura?`<p role="status">La cuota vencida del ${escape(vencidoSinCobertura)} todavía no tiene cobertura para calcular su plazo de mora.</p>`:''}
            ${sinCobertura?`<p role="status">Falta cobertura para calcular el plazo de mora de la cuota del ${escape(sinCobertura)}.</p>`:''}
            <form data-mora-rule class="admin-pasajeros-form"><fieldset class="admin-payment-fields">
              <label>Vigencia desde<input type="date" name="vigenteDesde" required></label>
              <label>Calendario verificado hasta<input type="date" name="calendarioHasta" required></label>
              <label>Días hábiles después del primer vencimiento<input type="number" name="diasHabiles" value="10" min="1" max="60" required></label>
              <label class="admin-payment-wide">Feriados (una fecha AAAA-MM-DD por línea)<textarea name="feriados" rows="3"></textarea></label>
              ${ultimoVencimiento?`<p class="admin-payment-wide">Último vencimiento de las cuentas activas: ${escape(ultimoVencimiento)}.</p>
                <p class="admin-payment-wide" data-mora-coverage role="status" hidden></p>`:''}
              <p class="admin-payment-wide">La regla aplica a cuotas cuyo primer vencimiento esté dentro de esta vigencia. Revisá los feriados antes de guardar.</p>
              <button type="submit" class="admin-pasajeros-primary">Guardar regla de mora</button>
            </fieldset><p data-mora-message role="status"></p></form>`;
          const form = panel.querySelector('form');
          const coverage=panel.querySelector('[data-mora-coverage]');
          if (coverage) {
            const calendarEnd=form.elements.calendarioHasta;
            calendarEnd.oninput=()=>{
              const shortCalendar=calendarEnd.value && ultimoPendiente && calendarEnd.value<ultimoPendiente;
              coverage.hidden=!shortCalendar;
              coverage.textContent=shortCalendar
                ?'El calendario termina antes del último vencimiento confirmado. Cargá el tramo siguiente cuando tengas los feriados verificados.'
                :'';
            };
          }
          form.onsubmit = async event => {
            event.preventDefault();
            const fieldset = form.querySelector('fieldset');
            if (fieldset.disabled) return;
            const fields = Object.fromEntries(new FormData(form));
            fields.diasHabiles = Number(fields.diasHabiles);
            fields.feriados = fields.feriados.split(/\r?\n/).map(day=>day.trim()).filter(Boolean);
            fieldset.disabled = true;
            try {
              await request(path,fields);
              if (!panel.isConnected || current!==ruleRequest) return;
              await showRules();
              if (contractSelect.value===contractId) notice(panel.querySelector('[data-mora-message]'),'Regla de mora guardada.');
              await renderAccount();
            } catch (error) {
              if (form.isConnected) notice(form.querySelector('[data-mora-message]'),error);
            } finally { fieldset.disabled = false; }
          };
        } catch (error) {
          if (panel.isConnected && current===ruleRequest) notice(panel.querySelector('p'),error);
        }
      };
      contractSelect.onchange = showRules;
    }
    const passengerSelect=root.querySelector('[data-account-passenger]');const result=root.querySelector('[data-account-result]');
    async function renderAccount(){
      const id=passengerSelect.value;memory.passengerId=id;const current=++ticket;
      if(!id){result.innerHTML='<p>Elegí un pasajero para consultar su cuenta o confirmar su plan.</p>';return;}
      result.innerHTML='<p role="status">Consultando saldo y cuotas…</p>';
      try{
        const [data,paymentData]=await Promise.all([request('/api/admin/finanzas/pasajeros/'+encodeURIComponent(id)),request('/api/admin/pagos')]);if(current!==ticket || !root.isConnected)return;
        if(!data.cuenta){
          const plan=plans.find(plan=>plan.id===data.planId);
          result.innerHTML=`<p>No hay una cuenta confirmada. ${plan?`Plan asignado: <strong>${escape(plan.nombre)}</strong>.`:'Asigná primero un plan del contrato desde Pasajeros.'}</p>${plan?`<p>${plan.version?`${plan.cuotas} cuotas · Precio acordado: ${escape(money(plan.total_centavos))}. Revisá las condiciones antes de confirmar.`:'Este plan todavía no tiene importes y vencimientos. Configuralos arriba.'}</p>${plan.version?`<details><summary>Ver importes, fechas y condiciones antes de confirmar</summary><ol>${plan.cronograma.map(row=>`<li>${escape(row.concepto)} · ${escape(row.vencimiento.split('-').reverse().join('/'))} · ${escape(money(row.monto_centavos))}${row.segundo_vencimiento?escape(" · Segundo vencimiento: "+row.segundo_vencimiento.split("-").reverse().join("/")+" · "+money(BigInt(row.monto_centavos)+BigInt(row.recargo_segundo_centavos))):""}</li>`).join('')}</ol><p class="admin-account-terms">${escape(plan.condiciones)}</p></details>`:''}${canManageAccounts?`<button type="button" data-account-confirm ${plan.version&&plan.activo?'':'disabled'}>Revisar y confirmar cuenta</button>`:''}`:''}<p data-account-confirm-message></p>`;
          result.querySelector('[data-account-confirm]')?.addEventListener('click',async event=>{
            if(!confirm(`Confirmar la cuenta por ${money(plan.total_centavos)} en ${plan.cuotas} cuotas. Se conservarán estos importes y fechas como historial. ¿Confirmar?`))return;
            event.currentTarget.disabled=true;try{await request('/api/admin/finanzas/pasajeros/'+encodeURIComponent(id)+'/confirmar',{planId:plan.id,version:plan.version,planVersion:plan.planVersion});window.dispatchEvent(new CustomEvent("eaa-cuentas-cambiadas"));await renderAccount();}catch(error){notice(result.querySelector('[data-account-confirm-message]'),error);const button=result.querySelector('[data-account-confirm]');if(button)button.disabled=false;}
          });return;
        }
        const payments=paymentData.pagos.filter(row=>row.pasajero_id===data.cuenta.pasajero_id && row.estado==='confirmado');
        const quotas=data.cuotas.filter(row=>Number(row.pendiente_centavos)>0);
        const overdue=data.cuotas.filter(row=>row.estado==='vencida');
        const overdueTotal=overdue.reduce((sum,row)=>sum+BigInt(row.a_pagar_centavos),0n);
        const overdueSurcharge=overdueTotal-overdue.reduce((sum,row)=>sum+BigInt(row.pendiente_centavos),0n);
        result.innerHTML=`${data.baja?`<p role="status">Cuenta cerrada por baja. Saldo dado de baja: ${money(data.baja.saldo_cancelado_centavos)}. ${Number(data.baja.deuda_vencida_centavos)>0?`Deuda vencida registrada: ${money(data.baja.deuda_vencida_centavos)}. `:''}${data.baja.devolucion_registrada_centavos ? 'Devolución registrada: '+money(data.baja.devolucion_registrada_centavos) : 'Devolución pendiente: '+money(data.baja.devolucion_pendiente_centavos)}.</p>`:''}<dl class="admin-account-totals"><div><dt>Precio confirmado</dt><dd>${escape(money(data.cuenta.total_centavos))}</dd></div><div><dt>Cobros confirmados</dt><dd>${escape(money(data.pagado_centavos))}</dd></div>${data.devuelto_centavos?`<div><dt>Devuelto en una baja anterior, ya descontado</dt><dd>${escape(money(data.devuelto_centavos))}</dd></div>`:''}<div><dt>Saldo pendiente</dt><dd data-account-balance>${escape(money(data.saldo_centavos))}</dd></div>${Number(data.saldo_favor_centavos)>0?`<div><dt>Saldo a favor</dt><dd>${escape(money(data.saldo_favor_centavos))}</dd></div>`:''}<div><dt>Cobros sin imputar</dt><dd>${escape(money(data.sin_imputar_centavos))}</dd></div>${Number(data.recargos_centavos)>0?`<div><dt>Recargos cobrados, aparte del viaje</dt><dd>${escape(money(data.recargos_centavos))}</dd></div>`:''}</dl>
          ${data.mora?.estado === 'suspendido' ? `<p role="status"><strong>Viaje suspendido por mora.</strong> Cuotas vencidas: ${money(overdueTotal)}${overdueSurcharge>0n?`, incluye ${money(overdueSurcharge)} de recargo`:''}.</p>` : ''}
          ${data.mora?.estado === 'calendario_incompleto' ? '<p>Falta cobertura de feriados para calcular la suspensión.</p>' : ''}
          ${data.mora?.estado === 'pendiente_rehabilitacion' ? (canRehabilitate ? `<form data-mora-rehabilitate class="admin-pasajeros-form">
            <p>Las cuotas vencidas están pagadas. Caja debe rehabilitar el viaje.</p>
            <fieldset><label>Motivo de rehabilitación<input name="motivo" required minlength="3" maxlength="500"></label>
            <button type="submit" class="admin-pasajeros-primary">Rehabilitar viaje</button></fieldset>
            <p data-mora-message role="status"></p></form>` :
            '<p role="status">Las cuotas vencidas están pagadas. La rehabilitación queda pendiente en Caja.</p>') : ''}
          <p>Condiciones del plan, versión ${data.cuenta.plan_version}. Confirmó: ${escape(data.cuenta.actor_username)}.</p>${data.cuenta.condiciones?`<details><summary>Ver condiciones confirmadas</summary><p class="admin-account-terms">${escape(data.cuenta.condiciones)}</p></details>`:''}
          <div class="admin-pasajeros-table-wrap"><table class="admin-pasajeros-table admin-account-table"><caption>Cuotas del pasajero</caption><thead><tr><th>Cuota</th><th>Primer vencimiento</th><th>Importe</th><th>Segundo vencimiento</th><th>Imputado</th><th>Pendiente</th><th>Estado</th></tr></thead><tbody>${data.cuotas.map(row=>`<tr><td>${row.numero} · ${escape(row.concepto)}</td><td>${escape(row.vencimiento.split('-').reverse().join('/'))}</td><td>${escape(money(row.precio_centavos))}${Number(row.recargo_incluido_centavos)>0?`<div><small>Incluye ${escape(money(row.recargo_incluido_centavos))} de recargo</small></div>`:Number(row.recargo_restante_centavos)>0?`<div><small>Desde el ${escape(row.recargo_desde.split('-').reverse().join('/'))}: ${escape(money(BigInt(row.precio_centavos)+BigInt(row.recargo_restante_centavos)))}</small></div>`:''}</td><td>${row.segundo_vencimiento ? escape(row.segundo_vencimiento.split("-").reverse().join("/")+" · "+money(row.segundo_importe_centavos)) : "Sin 2.º vencimiento"}</td><td>${escape(money(BigInt(row.imputado_centavos)+BigInt(row.recargo_cobrado_centavos)))}</td><td>${escape(money(row.a_pagar_centavos))}</td><td>${escape({pagada:'Pagada',pendiente:'Pendiente',vencida:'Vencida',cancelada:'Cancelada por baja'}[row.estado])}</td></tr>`).join('')}</tbody></table></div>
          ${canConfigureMora&&!data.baja&&data.cuotas.some(row=>row.segundo_vencimiento)?`<details>
            <summary>Simular segundo vencimiento</summary>
            <p>Usa las imputaciones actuales y suma el recargo desde el 16 del mes de la cuota si tiene saldo. La simulación no registra cargos.</p>
            <form data-second-due-simulation>
              <label>Fecha de simulación<input type="date" name="fecha" required></label>
              <button type="submit" class="admin-pasajeros-secondary">Simular</button>
            </form>
            <div data-second-due-results aria-live="polite"></div>
          </details>`:''}
          ${!canManageAccounts?'':payments.length&&quotas.length?`<details class="admin-account-allocation"><summary>Asignar un cobro a una cuota</summary><p>Elegí el movimiento y el importe a imputar. Si el pago se hizo desde el 16, el importe incluye el recargo de la cuota y el sistema lo separa. No puede superar el pago disponible ni lo que falta de la cuota.</p><form data-account-allocation><fieldset><div class="admin-account-form-grid"><label>Cobro confirmado<select name="pagoId" required><option value="">Elegí un cobro</option>${payments.map(row=>`<option value="${escape(row.id)}">${escape(row.fecha)} · ${escape(money(row.monto_centavos))} · ${escape(row.concepto)}</option>`).join('')}</select></label><label>Cuota<select name="cuotaId" required><option value="">Elegí una cuota</option>${quotas.map(row=>`<option value="${escape(row.id)}">${row.numero} · ${escape(row.concepto)} · Pendiente ${escape(money(BigInt(row.pendiente_centavos)+BigInt(row.recargo_restante_centavos||0)))}${Number(row.recargo_restante_centavos)>0?` (incluye ${escape(money(row.recargo_restante_centavos))} de recargo si pagó desde el 16)`:''}</option>`).join('')}</select></label><label>Importe a imputar (ARS)<input name="monto" inputmode="decimal" required></label></div><button class="admin-pasajeros-primary" type="submit">Confirmar imputación</button></fieldset><p data-account-allocation-message></p></form></details>`:'<p>No hay cobros confirmados o cuotas pendientes para imputar.</p>'}
          <button type="button" data-account-refresh>Actualizar cuenta</button>`;
        result.querySelector('[data-mora-rehabilitate]')?.addEventListener('submit',async event=>{
          event.preventDefault();
          const form = event.currentTarget;
          const fieldset = form.querySelector('fieldset');
          if (fieldset.disabled) return;
          fieldset.disabled = true;
          try {
            await request('/api/admin/finanzas/mora/pasajeros/'+encodeURIComponent(id)+'/rehabilitar',{motivo:form.elements.motivo.value});
            if (current===ticket && root.isConnected) {
              await renderAccount();
              if (root.isConnected && passengerSelect.value===id) result.insertAdjacentHTML('afterbegin','<p role="status">Viaje rehabilitado.</p>');
            }
          } catch (error) {
            if (form.isConnected) notice(form.querySelector('[data-mora-message]'),error);
          } finally { fieldset.disabled = false; }
        });
        const simulation=result.querySelector('[data-second-due-simulation]');
        if (simulation) {
          const output=result.querySelector('[data-second-due-results]');
          const button=simulation.querySelector('button');
          const date=simulation.elements.fecha;
          let revision=0;
          date.addEventListener('input',()=>{
            revision++;
            output.replaceChildren();
          });
          simulation.addEventListener('submit',async event=>{
            event.preventDefault();
            if (button.disabled) return;
            const currentRevision=++revision;
            const simulatedDate=date.value;
            button.disabled=true;
            output.textContent='Calculando simulación…';
            try {
              const query=new URLSearchParams({fecha:simulatedDate});
              const {cuotas}=await request('/api/admin/finanzas/pasajeros/'+encodeURIComponent(id)+'/simular-segundo-vencimiento?'+query);
              if (!simulation.isConnected || currentRevision!==revision) return;
              output.innerHTML=`<p>Fecha evaluada: ${escape(simulatedDate.split('-').reverse().join('/'))}</p>
                <ul>${cuotas.map(row=>`<li>Cuota ${row.numero} · Segundo vencimiento: ${escape(row.segundo_vencimiento.split('-').reverse().join('/'))}
                · Pendiente vigente ${money(row.pendiente_base_centavos)}
                · Recargo simulado ${money(row.recargo_proyectado_centavos)} · Pendiente simulado ${money(row.pendiente_proyectado_centavos)}</li>`).join('')}</ul>`;
            } catch (error) {
              if (simulation.isConnected && currentRevision===revision) notice(output,error);
            } finally {button.disabled=false;}
          });
        }
        result.querySelector('[data-account-refresh]').onclick=renderAccount;
        result.querySelector('[data-account-allocation]')?.addEventListener('submit',async event=>{
          event.preventDefault();const form=event.currentTarget;const fieldset=form.querySelector('fieldset');if(fieldset.disabled)return;const message=form.querySelector('[data-account-allocation-message]');
          try{const fields=Object.fromEntries(new FormData(form));fields.monto=amount(fields.monto);const fingerprint=JSON.stringify(fields);if(memory.allocation?.fingerprint!==fingerprint)memory.allocation={fingerprint,id:crypto.randomUUID()};fieldset.disabled=true;notice(message,'Guardando imputación…');await request('/api/admin/finanzas/imputaciones',{...fields,id:memory.allocation.id});memory.allocation=null;window.dispatchEvent(new CustomEvent("eaa-cuentas-cambiadas"));await renderAccount();}catch(error){notice(message,error);}finally{fieldset.disabled=false;}
        });
      }catch(error){if(current!==ticket || !root.isConnected)return;result.innerHTML='<p data-account-load-error class="admin-form-error"></p><button type="button" data-account-refresh>Volver a consultar la cuenta</button>';notice(result.querySelector('[data-account-load-error]'),error);result.querySelector('[data-account-refresh]').onclick=renderAccount;}
    }
    passengerSelect.value=memory.passengerId;passengerSelect.onchange=renderAccount;await renderAccount();
  }
  window.ElAngelAzulAccounts={mount,clear:()=>{memory=fresh();}};
})();
