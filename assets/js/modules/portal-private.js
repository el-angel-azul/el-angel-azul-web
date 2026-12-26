// Portal de lectura: sesión propia del servidor, sin DNI ni datos del admin.
(() => {
 const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[char]));
 const money=cents=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(Number(cents||0)/100);
 const formatRate=new Intl.NumberFormat('es-AR',{minimumFractionDigits:2,maximumFractionDigits:6});
 const date=value=>value?String(value).split('-').reverse().join('/'):'A confirmar';
 const contact='https://wa.me/5493794331380?text='+encodeURIComponent('Hola, necesito mi acceso individual a Mi viaje de El Ángel Azul.');
 async function request(path,body){
  let response;try{response=await fetch(path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});}catch(_){throw Error('No pudimos conectar con el servidor. Revisá tu conexión y volvé a intentar.');}
  const payload=await response.json();if(!response.ok||!payload.ok){const error=Error(payload.error||'No pudimos consultar tu viaje.');error.status=response.status;throw error;}return payload;
 }
 function renderRequests(section,rows){
  const labels={pendiente:'En revisión',autorizada:'Autorizada',rechazada:'Rechazada',cancelada:'Cancelada',
    ejecutada:'Baja registrada',revertida:'Baja sin efecto: volvió al viaje',aplicada:'Aplicada al plan',reemplazada:'Reemplazada por una nueva revisión'};
  section.innerHTML=`<h2>Solicitudes</h2>${rows.length?`<p>Últimas solicitudes registradas por la agencia.</p><ul>
    ${rows.map(row=>`<li><strong>${row.tipo==='baja'?'Baja':'Refinanciación'}</strong> · ${escape(labels[row.estado]||row.estado)}
      <small>Registrada el ${escape(date(row.fecha.slice(0,10)))} · Último cambio el ${escape(date(row.actualizada.slice(0,10)))}</small></li>`).join('')}</ul>`
    :'<p>Todavía no hay solicitudes registradas para este viaje.</p>'}`;
 }
 function renderContract(section,passengerId,{codigo_contrato,firmado,adendas,inscripcion_codigo}){
  const download=id=>`/api/portal/pasajeros/${encodeURIComponent(passengerId)}/documentos/${encodeURIComponent(id)}/archivo`;
  section.innerHTML=`<h2>Contrato del viaje</h2>
    ${codigo_contrato?`<p>Contrato ${escape(codigo_contrato)}</p>`:''}
    ${firmado?`<p>${escape([...new Set([firmado.producto,firmado.destino,firmado.temporada].filter(Boolean))].join(' · '))}</p>
      <p>Firmado el ${escape(date(firmado.fecha_firma))}</p>
      <a class="portal-private-download" href="${download(firmado.documento_id)}">Descargar contrato firmado</a>`
      :'<p>La agencia todavía no publicó el contrato firmado para este viaje.</p>'}
    ${adendas.length?`<h3>Adendas publicadas</h3><ul>${adendas.map(row=>`<li>
      <a href="${download(row.documento_id)}">Descargar adenda ${row.numero}</a> · ${escape(date(row.fecha_firma))}
    </li>`).join('')}</ul>`:''}
    ${inscripcion_codigo?`<p><a class="portal-private-download" href="#/inscripcion?${new URLSearchParams({contrato:inscripcion_codigo})}">Inscribir a otro pasajero de este grupo</a></p>`:''}`;
 }
 async function render(root){
  if(!root)return;
  root.innerHTML='<div class="angel-passenger-portal"><h1>Mi viaje</h1><p role="status">Consultando tu acceso privado…</p></div>';
  const params=new URLSearchParams(location.hash.split('?').slice(1).join('?'));const access=params.get('acceso');
  let accessError=null;
  if(access){history.replaceState(null,'','#/mi-viaje');try{await request('/api/portal/acceso',{token:access});}catch(error){accessError=error;}}
  const signedOut=message=>{
   window.ElAngelAzulDocuments?.clear("portal");window.ElAngelAzulMedicalRecord?.clear();
   root.innerHTML=`<div class="angel-passenger-portal"><h1>Acceso a Mi viaje</h1><section class="portal-private-section"><h2>Necesitás tu enlace individual</h2><p>${escape(message||'La agencia te envía un acceso personal para consultar tu viaje, cuotas, pagos y ficha de adhesión.')}</p><p>El DNI y el código del contrato no sirven como contraseña. Si el enlace venció, pedí uno nuevo.</p><div class="portal-private-actions"><a href="${contact}" target="_blank" rel="noopener">Pedir mi acceso por WhatsApp</a><button type="button" data-portal-retry>Volver a consultar</button></div></section></div>`;
   root.querySelector('[data-portal-retry]').onclick=()=>render(root);
  };
  let data;
  try{data=await request('/api/portal/me');}catch(error){if(error.status===401){signedOut(accessError?.message||error.message);return;}root.innerHTML=`<div class="angel-passenger-portal"><h1>Mi viaje</h1><p role="alert">${escape(error.message)}</p><button type="button" data-portal-retry>Volver a intentar</button></div>`;root.querySelector('[data-portal-retry]').onclick=()=>render(root);return;}
  if(!root.isConnected)return;
  root.innerHTML=`<div class="angel-passenger-portal"><header class="portal-private-heading"><div><h1>Mi viaje</h1><p>Hola, ${escape(data.identidad.nombre)}. Consultá tus viajes, cuotas y pagos.</p></div><button type="button" data-portal-logout>Cerrar sesión</button><p data-portal-session-message role="alert"></p></header>
   ${data.pasajeros.length?`<label class="portal-private-picker">Pasajero y viaje<select data-portal-passenger>${data.pasajeros.map(row=>`<option value="${escape(row.id)}">${escape([row.nombre,row.apellido].filter(Boolean).join(' '))} · ${escape(row.viaje||row.destino)}</option>`).join('')}</select></label><div data-portal-details aria-live="polite"></div>`:'<section class="portal-private-section"><h2>No hay pasajeros vinculados</h2><p>Consultá con la agencia para revisar tu acceso.</p></section>'}</div>`;
  root.querySelector('[data-portal-logout]').onclick=async event=>{
   const button=event.currentTarget;button.disabled=true;try{await request('/api/portal/logout',{});signedOut('Cerraste tu sesión. Para volver a entrar, pedí un nuevo enlace individual.');}catch(error){root.querySelector('[data-portal-session-message]').textContent=error.message;button.disabled=false;}
  };
  const selector=root.querySelector('[data-portal-passenger]');if(!selector)return;const details=root.querySelector('[data-portal-details]');let generation=0;
  const states={pendiente:'Pendiente',completa:'Completa',rechazada:'Rechazada',cargada:'Cargada',observada:'Observada',activo:'Activo',baja:'Baja'};
  async function show(){
   const ticket=++generation;const passenger=data.pasajeros.find(row=>row.id===selector.value);if(!passenger)return;
   details.innerHTML='<p role="status">Consultando cuotas y cobros…</p>';
   try{
    const account=await request(`/api/portal/pasajeros/${passenger.id}/cuenta?incluir=pagos`);if(ticket!==generation||!root.isConnected)return;
    const mora = account.mora?.estado;
    const overdue = account.cuotas.filter(row=>row.estado==='vencida');
    const overdueTotal = overdue.reduce((total,row)=>total+BigInt(row.a_pagar_centavos),0n);
    const overdueSurcharge = overdueTotal-overdue.reduce((total,row)=>total+BigInt(row.pendiente_centavos),0n);
    const overdueText = `Saldo de cuotas vencidas: ${money(overdueTotal)}${overdueSurcharge>0n?`, incluye ${money(overdueSurcharge)} de recargo`:''}.`;
    const paymentNotice = passenger.salida_cerrada ? (overdue.length ? {
      title:'Tenés cuotas vencidas',text:`${overdueText} Consultá con Caja para regularizar la cuenta.`
    } : null) : mora==='pendiente_rehabilitacion' ? {
      title:'Falta la rehabilitación del viaje',text:'Las cuotas vencidas están pagadas. Caja todavía debe rehabilitar el viaje para que puedas viajar.'
    } : overdue.length ? {
      title:mora==='suspendido'?'Viaje suspendido por mora':'Tenés cuotas vencidas',
      text:`${mora==='suspendido'?`Para rehabilitar el viaje, pagá las cuotas vencidas y pedí a Caja que confirme la rehabilitación. `:''}${overdueText} ${account.mora?.proxima_suspension?`Suspensión prevista el ${date(account.mora.proxima_suspension)} si la cuota sigue impaga. `:''} ${Number(account.sin_imputar_centavos)>0?'Hay cobros registrados que Caja todavía debe asignar a las cuotas.':'Consultá con Caja para regularizar la cuenta.'}`
    } : null;
    details.innerHTML=`${paymentNotice?`<section class="portal-private-section portal-payment-notice" role="status" aria-labelledby="portal-payment-notice-title"><h2 id="portal-payment-notice-title">${escape(paymentNotice.title)}</h2><p>${escape(paymentNotice.text)}</p><button type="button" data-payment-notice-go>Ver cuotas y pagos</button></section>`:''}${!passenger.salida_cerrada&&passenger.ficha_medica_estado==='pendiente'?`<section class="portal-private-section portal-medical-notice" data-medical-notice role="status"><h2>Falta completar la ficha médica</h2><p>Necesitamos los datos de salud de ${escape(passenger.nombre)} para cuidarlo durante el viaje. Son unos minutos y los ve solo la agencia.</p><button type="button" data-medical-go>Completar la ficha médica</button></section>`:''}<section class="portal-private-section"><h2>${escape(passenger.nombre)} ${escape(passenger.apellido)}</h2><p>${escape(passenger.viaje||passenger.destino)} · ${escape(passenger.colegio||"Colegio por confirmar")}</p><details><summary>Ver información del viaje</summary><dl class="portal-private-facts"><div><dt>Viaje</dt><dd>${escape(passenger.viaje||passenger.destino)}</dd></div><div><dt>Colegio</dt><dd>${escape(passenger.colegio||'Por confirmar')}</dd></div><div><dt>Curso y división</dt><dd>${escape([passenger.curso,passenger.division].filter(Boolean).join(' ')||'Por confirmar')}</dd></div>${passenger.promocion ? `<div><dt>Promoción</dt><dd>${escape(passenger.promocion)}${passenger.anio_egreso ? ' · ' + escape(passenger.anio_egreso) : ''}</dd></div>` : ''}${passenger.salida ? `<div><dt>Salida asignada</dt><dd>${escape(passenger.salida)}</dd></div>` : ''}
       ${passenger.salida_cerrada?'<div><dt>Estado de la salida</dt><dd>Viaje finalizado</dd></div>':''}
       ${passenger.salida_inactiva?'<div><dt>Estado de la salida</dt><dd>La salida está inactiva. Consultá con la agencia para confirmar las próximas fechas.</dd></div>':
         `<div><dt>${passenger.salida?'Salida y regreso':'Fechas generales del viaje'}</dt><dd>${escape(date(passenger.fecha_salida))} · ${escape(date(passenger.fecha_regreso))}</dd></div>`}<div><dt>Contrato grupal</dt><dd>${escape(passenger.codigo_contrato||'Por confirmar')}</dd></div>${passenger.contrato_individual?`<div><dt>Contrato individual</dt><dd>${escape(passenger.contrato_individual)}</dd></div>`:''}<div><dt>Inscripción</dt><dd>${escape(states[passenger.estado]||passenger.estado)}</dd></div></dl></details></section>
     <section class="portal-private-section" data-portal-contract><h2>Contrato del viaje</h2><p role="status">Consultando contrato…</p></section>
     <section class="portal-private-section" data-portal-account><h2 tabindex="-1">Plan de pago</h2>${account.cuenta?.revision_cuenta>1?' <p>Este plan fue actualizado. Los pagos anteriores están incluidos.</p>':''}${account.baja?`<p role="status">La cuenta está cerrada por baja.${account.baja.devolucion_registrada_centavos?` Devolución registrada: ${escape(money(account.baja.devolucion_registrada_centavos))}.`:Number(account.baja.devolucion_pendiente_centavos)>0?` Devolución pendiente: ${escape(money(account.baja.devolucion_pendiente_centavos))}.`:''}</p>`:''}<p>${escape(account.cuenta?.plan_nombre||passenger.plan||'La agencia todavía no asignó un plan.')}</p>${account.cuenta?`<p><a class="portal-private-download" href="/api/portal/pasajeros/${encodeURIComponent(passenger.id)}/chequera.pdf">Descargar chequera en PDF</a></p><dl class="portal-private-totals"><div><dt>Precio confirmado</dt><dd>${escape(money(account.cuenta.total_centavos))}</dd></div><div><dt>Cobros confirmados</dt><dd>${escape(money(account.pagado_centavos))}</dd></div>${account.devuelto_centavos?`<div><dt>Devuelto en una baja anterior, ya descontado</dt><dd>${escape(money(account.devuelto_centavos))}</dd></div>`:''}<div><dt>Saldo pendiente</dt><dd data-portal-balance>${escape(money(account.saldo_centavos))}</dd></div>${Number(account.saldo_favor_centavos)>0?`<div><dt>Saldo a favor</dt><dd>${escape(money(account.saldo_favor_centavos))}</dd></div>`:''}</dl>${Number(account.sin_imputar_centavos)>0?'<p>Hay cobros pendientes de asignar a cuotas. Ya están incluidos en el saldo general.</p>':''}${Number(account.recargos_centavos)>0?`<p>Recargos pagados por cuotas fuera de término: ${escape(money(account.recargos_centavos))}. Van aparte del precio del viaje.</p>`:''}${account.cuotas.some(row=>Number(row.recargo_restante_centavos)>0)?'<p>Hasta el 15 del mes de cada cuota pagás el importe sin recargo. Desde el 16 el recargo pasa a formar parte del precio de la cuota, una sola vez.</p>':''}${!account.baja&&!passenger.salida_cerrada&&account.cuotas.some(row=>Number(row.pendiente_centavos)>0)?'<p>Si una cuota sigue impaga el 16 de su mes, el viaje queda suspendido hasta que la pagues y Caja lo rehabilite.</p>':''}<div class="portal-private-table-wrap" tabindex="0" role="region" aria-label="Cuotas y vencimientos"><table><caption>Cuotas y vencimientos</caption><thead><tr><th>Concepto</th><th>Primer vencimiento</th><th>Importe</th><th>Segundo vencimiento</th><th>Saldo de cuota</th><th>Estado</th></tr></thead><tbody>${account.cuotas.map(row=>`<tr><td>${escape(row.concepto)}</td><td>${escape(date(row.vencimiento))}</td><td>${escape(money(row.precio_centavos))}${Number(row.recargo_incluido_centavos)>0?`<div><small>Incluye ${escape(money(row.recargo_incluido_centavos))} de recargo</small></div>`:Number(row.recargo_restante_centavos)>0?`<div><small>Desde el ${escape(date(row.recargo_desde))}: ${escape(money(BigInt(row.precio_centavos)+BigInt(row.recargo_restante_centavos)))}</small></div>`:''}</td><td>${row.segundo_vencimiento?escape(date(row.segundo_vencimiento)+' · '+money(row.segundo_importe_centavos)):'—'}</td><td>${escape(money(row.a_pagar_centavos))}${Number(row.imputado_centavos)+Number(row.recargo_cobrado_centavos)>0?`<div><small>Aplicado a la cuota: ${escape(money(BigInt(row.imputado_centavos)+BigInt(row.recargo_cobrado_centavos)))}</small></div>`:''}</td><td>${escape({pagada:'Pagada',pendiente:'Pendiente',vencida:'Vencida',cancelada:'Cancelada por baja'}[row.estado])}</td></tr>`).join('')}</tbody></table></div>${account.cuenta.condiciones?`<details><summary>Condiciones de la cuenta confirmada</summary><p class="portal-private-terms">${escape(account.cuenta.condiciones)}</p></details>`:''}`:'<p>La agencia todavía no confirmó los importes y vencimientos de tu cuenta. Consultanos para revisarlos.</p>'}</section>
     <section class="portal-private-section"><h2>Historial de pagos</h2>${account.pagos.length?`<div class="portal-private-table-wrap" tabindex="0" role="region" aria-label="Historial de pagos"><table><thead><tr><th>Fecha</th><th>Concepto</th><th>Importe</th><th>Estado</th><th>Comprobante</th></tr></thead><tbody>${account.pagos.map(row=>`<tr><td>${escape(date(row.fecha))}</td><td>${escape(row.concepto)}</td><td>${escape(money(row.monto_centavos))}${row.moneda_recibida ? `<small>Recibido: ${escape(row.moneda_recibida)} ${(Number(row.recibido_centavos)/100).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}</small>${row.cotizacion_micros?`<div><small>Cotización: ${escape(row.moneda)} ${formatRate.format(Number(row.cotizacion_micros)/1000000)} por ${escape(row.moneda_recibida)}</small></div>`:''}` : ''}${Number(row.recargo_centavos)>0?`<div><small>Incluye ${escape(money(row.recargo_centavos))} de recargo</small></div>`:''}</td><td>${row.estado==='anulado'?'Anulado':'Confirmado'}${row.estado==='confirmado'&&row.medio==='transferencia'? `<div><small>${row.acreditacion?'Acreditación verificada el '+escape(date(row.acreditacion)):'Acreditación pendiente de verificar'}</small></div>`:''}</td><td><a href="/api/portal/pasajeros/${encodeURIComponent(passenger.id)}/pagos/${encodeURIComponent(row.id)}/comprobante.pdf">Descargar PDF</a></td></tr>`).join('')}</tbody></table></div>`:'<p>Todavía no hay cobros registrados para este pasajero.</p>'}<p>Si pagaste por transferencia, podés enviar el comprobante para que Caja lo revise.</p><button type="button" data-transfer-proof>Enviar comprobante de transferencia</button></section>
     <section class="portal-private-section"><h2>Ficha y documentación</h2><dl class="portal-private-facts"><div><dt>Documentación</dt><dd>${escape(states[passenger.documentacion_estado]||passenger.documentacion_estado)}</dd></div><div><dt>Ficha médica</dt><dd data-medical-fact>${escape(states[passenger.ficha_medica_estado]||passenger.ficha_medica_estado)}</dd></div></dl>${passenger.ficha_disponible?`<a class="portal-private-download" href="/api/portal/pasajeros/${encodeURIComponent(passenger.id)}/ficha.pdf">Descargar ficha de adhesión en PDF</a>`:'<p>Tu ficha estará disponible cuando quede vinculada a este viaje.</p>'}<p>Para corregir tus datos personales, contactate con la agencia.</p></section><section class="portal-private-section" data-portal-requests><h2>Solicitudes</h2><p role="status">Consultando solicitudes…</p></section><section class="portal-private-section" data-passenger-information="${escape(passenger.id)}"></section><section class="portal-private-section" data-portal-documents></section><section class="portal-private-section" data-portal-medical></section>`;
    const passengerSection=(selector,path,present)=>{
      const section=details.querySelector(selector);
      async function load(){
        if(ticket!==generation||!section.isConnected)return;
        const message=section.querySelector('p');
        section.querySelector('[data-portal-section-retry]')?.remove();
        message.setAttribute('role','status');
        message.textContent='Consultando…';
        try {
          const result=await request(`/api/portal/pasajeros/${encodeURIComponent(passenger.id)}/${path}`);
          if(ticket===generation&&section.isConnected)present(section,result);
        } catch(error) {
          if(ticket!==generation||!section.isConnected)return;
          if(error.status===401){signedOut(error.message);return;}
          message.setAttribute('role','alert');
          message.textContent=error.message;
          message.insertAdjacentHTML('afterend','<button type="button" data-portal-section-retry>Volver a consultar</button>');
          section.querySelector('[data-portal-section-retry]').onclick=load;
        }
      }
      void load();
    };
    passengerSection('[data-portal-contract]','contrato',(section,result)=>renderContract(section,passenger.id,result));
    passengerSection('[data-portal-requests]','solicitudes',(section,result)=>renderRequests(section,result.solicitudes));
    details.querySelector('[data-payment-notice-go]')?.addEventListener('click',()=>{
      const section=details.querySelector('[data-portal-account]');
      section.scrollIntoView({block:'start'});
      section.querySelector('h2').focus({preventScroll:true});
    });
    window.ElAngelAzulContractInformation?.mount(details.querySelector('[data-passenger-information]'),{mode:'portal',id:passenger.id,type:'pasajeros',onSessionLost:()=>signedOut('Tu acceso venció. Pedí un nuevo enlace individual.')});
    details.querySelector('[data-medical-go]')?.addEventListener('click',()=>{const section=details.querySelector('[data-portal-medical]');section.scrollIntoView({behavior:'smooth',block:'start'});setTimeout(()=>section.querySelector('select,input')?.focus({preventScroll:true}),350);});
    window.ElAngelAzulMedicalRecord?.mount(details.querySelector('[data-portal-medical]'),{
      mode:'portal',id:passenger.id,onSessionLost:()=>signedOut('Tu acceso venció. Pedí un nuevo enlace individual.'),
      onSaved:()=>{
        passenger.ficha_medica_estado='cargada';
        if(ticket!==generation||!details.isConnected)return;
        details.querySelector('[data-medical-notice]')?.remove();
        const fact=details.querySelector('[data-medical-fact]');
        if(fact)fact.textContent=states.cargada;
      }
    });
    const documentsSection=details.querySelector('[data-portal-documents]');
    const documentsReady=window.ElAngelAzulDocuments?.mount(documentsSection,{mode:'portal',id:passenger.id,onSessionLost:()=>signedOut('Tu acceso venció. Pedí un nuevo enlace individual.')});
    details.querySelector('[data-transfer-proof]').onclick=async()=>{
      await documentsReady;
      if(ticket!==generation||!documentsSection.isConnected)return;
      const type=documentsSection.querySelector('select[name="tipo"]:enabled');
      if(type && type.value!=='comprobante_pago'){
        type.value='comprobante_pago';
        type.dispatchEvent(new Event('change'));
      }
      documentsSection.scrollIntoView({block:'start'});
      (documentsSection.querySelector('input[type="file"]:enabled') || documentsSection.querySelector('button:enabled'))?.focus({preventScroll:true});
    };
   }catch(error){if(ticket!==generation||!root.isConnected)return;if(error.status===401){signedOut(error.message);return;}details.innerHTML=`<section class="portal-private-section"><h2>No pudimos consultar este viaje</h2><p role="alert">${escape(error.message)}</p><button type="button" data-portal-details-retry>Volver a intentar</button></section>`;details.querySelector('[data-portal-details-retry]').onclick=show;}
  }
  selector.onchange=show;await show();
 }
 window.addEventListener('pageshow',event=>{if(event.persisted&&document.querySelector('.angel-passenger-portal'))render(document.getElementById('app'));});
 window.ElAngelAzulPortalPrivate={render};
})();
