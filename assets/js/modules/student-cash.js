import {mountCashRegister,bindForeignAmount,amountInput} from './cash-register.js?v=20261225-precio-cuota';
import {mountTourismCash} from './tourism-cash.js?v=20261225-precio-cuota';

const base='/api/admin/caja';
const route='#/admin/caja';
const label={efectivo:'Efectivo',transferencia:'Transferencia',tarjeta:'Tarjeta',mercado_pago:'Mercado Pago',qr:'QR de otro proveedor',otro:'Otro'};
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=(cents,code='ARS')=>new Intl.NumberFormat('es-AR',{style:'currency',currency:code}).format(Number(cents)/100);
const localDateTime=new Intl.DateTimeFormat('es-AR',{timeZone:'America/Argentina/Cordoba',dateStyle:'short',timeStyle:'short',hourCycle:'h23'});
const dueDate=value=>escape(value.split('-').reverse().join('/'));
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Cordoba',dateStyle:'short'}).format(new Date());
const link=params=>route+'?'+new URLSearchParams(params);
const paymentForm=(title,body,{label="Guardar",danger=false}={})=>`<fieldset class="admin-payment-fields"><legend>${title}</legend>${body}
  <div><button type="submit" class="${danger ? "admin-action-danger" : "admin-pasajeros-primary"}">${label}</button></div></fieldset><p role="alert"></p>`;

async function request(path,body) {
  let response,data;
  try {
    response=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
    data=await response.json();
  } catch {
    throw new Error(body?'No recibimos la confirmación. Podés reintentar el mismo envío con los datos tal como quedaron.':'No pudimos consultar Caja. Volvé a intentar.');
  }
  if (!response.ok) throw Object.assign(new Error(data.error||'No pudimos consultar Caja.'),{status:response.status});
  return data;
}

function bind(form,save) {
  if (!form) return;
  const id=crypto.randomUUID();
  form.onsubmit=async event=>{
    event.preventDefault();
    const button=form.querySelector('button[type=submit]');
    const fields=form.querySelector('fieldset'),message=form.querySelector('[role=alert]');
    if (fields.disabled || button.disabled) return;
    const values=Object.fromEntries(new FormData(form));
    fields.disabled=true;
    message.textContent='';
    let keepLocked=false;
    try { keepLocked=(await save({...values,id}))===false; }
    catch(error) { message.textContent=error.message; }
    finally { fields.disabled=keepLocked; }
  };
}

// Recargo que lleva la cuota si se paga en esa fecha. El importe y el día los informa el servidor.
const surchargeOn=(row,date)=>row.recargo_desde&&date>=row.recargo_desde?BigInt(row.recargo_restante_centavos||0):0n;
const inputAmount=cents=>{
  const digits=String(cents).padStart(3,'0');
  return digits.slice(0,-2)+','+digits.slice(-2);
};
const surchargeRule='El recargo corre desde el 16 del mes de la cuota y se cobra una sola vez por cuota. No baja el saldo del viaje.';

// Un solo importe por cuota: el recargo ya está adentro si corresponde a esa fecha.
const quotaAmount=(row,date,currency)=>{
  const extra=surchargeOn(row,date);
  return money(BigInt(row.pendiente_centavos)+extra,currency)+(extra>0n?` (incluye ${money(extra,currency)} de recargo)`:'');
};
const quotaLabel=(row,date,currency)=>`${row.numero} · ${row.concepto} · ${row.estado==='vencida'?'Vencida':'Vence'} ${dueDate(row.vencimiento)} · ${quotaAmount(row,date,currency)}`;

function collectionForm(data,overdue) {
  const pending=data.cuotas.filter(row=>BigInt(row.pendiente_centavos)>0n);
  return `<form data-collect class="admin-pasajeros-form">${paymentForm('Registrar cobro',`
    <label>Fecha<input type="date" name="fecha" value="${today()}" required></label>
    ${pending.length?`<fieldset class="admin-payment-wide" data-collect-quotas><legend>Cuotas que paga</legend>
      ${pending.map(row=>`<label class="at-check"><input type="checkbox" name="cuotaIds" value="${escape(row.id)}">
        <span data-quota-label>${escape(quotaLabel(row,today(),data.moneda))}</span></label>`).join('')}
      <small>Si no elegís ninguna, el cobro queda a cuenta y se imputa después.</small></fieldset>`:''}
    <label>Medio<select name="medio">${Object.entries(label).map(([key,value])=>`<option value="${key}">${value}</option>`).join('')}</select></label>
    <label data-transfer-date hidden>Fecha de la transferencia<input type="date" name="fechaTransferencia" value="${today()}" max="${today()}" required disabled></label>
    <label>Moneda recibida<input name="moneda" value="ARS" required pattern="[A-Za-z]{3}" maxlength="3"></label>
    <label>Importe recibido<input name="monto" inputmode="decimal" required></label>
    ${overdue?'<div><button type="button" class="at-button at-secondary" data-collect-overdue>Usar total vencido en pesos</button></div>':''}
    <label data-foreign-field hidden>Cotización acordada en pesos<input name="cotizacion" inputmode="decimal" disabled></label>
    <label data-foreign-field hidden><input type="checkbox" name="cotizacionConfirmada" disabled> Confirmo la cotización acordada con el dueño.</label>
    <p class="admin-payment-wide" data-foreign-preview aria-live="polite" hidden></p>
    <p class="admin-payment-wide" data-collect-breakdown aria-live="polite" hidden></p>
    <label>Concepto<input name="concepto" value="Pago de viaje" required maxlength="200"></label>
    <label>Referencia<input name="referencia" maxlength="120"></label>`)}</form>`;
}

function priceCell(row,currency) {
  const included=BigInt(row.recargo_incluido_centavos),left=BigInt(row.recargo_restante_centavos||0);
  return money(row.precio_centavos,currency)+(included>0n?`<small>Incluye ${money(included,currency)} de recargo</small>`
    :left>0n?`<small>Desde el ${dueDate(row.recargo_desde)}: ${money(BigInt(row.precio_centavos)+left,currency)}</small>`:'');
}

function pendingInstallments(data,canAllocate) {
  if (!data.plan || data.baja) return '';
  const pending=data.cuotas.filter(row=>BigInt(row.pendiente_centavos)>0n);
  if (!pending.length) return '<p>No hay cuotas pendientes.</p>';
  return `<div class="at-table-scroll" tabindex="0" role="region" aria-label="Cuotas pendientes">
    <table><caption>Cuotas pendientes</caption><thead><tr>
      <th scope="col">Cuota</th><th scope="col">Primer vencimiento</th><th scope="col">Segundo vencimiento pactado</th>
      <th scope="col">Importe</th><th scope="col">A pagar</th><th scope="col">Estado</th>
      ${canAllocate?'<th scope="col">Imputación</th>':''}
    </tr></thead><tbody>${pending.map(row=>`<tr>
      <th scope="row">${row.numero} · ${escape(row.concepto)}</th><td>${dueDate(row.vencimiento)}</td>
      <td>${row.segundo_vencimiento?`${dueDate(row.segundo_vencimiento)} · ${money(row.segundo_importe_centavos,data.moneda)}`:'—'}</td>
      <td>${priceCell(row,data.moneda)}</td><td><strong>${money(row.a_pagar_centavos,data.moneda)}</strong></td><td>${row.estado==='vencida'?'Vencida':'Pendiente'}</td>
      ${canAllocate?`<td><button class="at-button at-secondary" type="button" data-allocate-quota="${escape(row.id)}"
        aria-label="Imputar a la cuota ${escape(row.numero)}">Imputar</button></td>`:''}
    </tr>`).join('')}</tbody></table>
    ${pending.some(row=>row.recargo_desde)?`<p>${surchargeRule}</p>`:''}
  </div>`;
}

function allocations(data) {
  const credits=(data.creditos??data.pagos).filter(row=>row.estado==='confirmado'&&BigInt(row.disponible_centavos)>0n);
  const dues=data.cuotas.filter(row=>BigInt(row.pendiente_centavos)>0n);
  if (!credits.length || !dues.length || data.baja || data.pasajero.estado!=='activo') return '';
  return `<form data-allocate class="admin-pasajeros-form">${paymentForm('Imputar un cobro a una cuota',`
    <label>Cobro disponible<select name="pagoId">${credits.map(row=>`<option value="${escape(row.id)}">${escape(row.fecha)} · ${escape(row.concepto)} · ${money(row.disponible_centavos,row.moneda)}</option>`).join('')}</select></label>
    <label>Cuota<select name="cuotaId">${dues.map(row=>`<option value="${escape(row.id)}">${escape(quotaLabel(row,today(),data.moneda))}</option>`).join('')}</select></label>
    <label>Importe en pesos<input name="monto" required inputmode="decimal"></label>
    <p class="admin-payment-wide" data-allocation-preview aria-live="polite">El importe se aplica a la cuota elegida.</p>`)}</form>`;
}

// Cuotas marcadas en el cobro, con el recargo que llevan según la fecha del pago o de la transferencia.
function chosenQuotas(form,data) {
  const date=form.elements.medio.value==='transferencia'?form.elements.fechaTransferencia.value:form.elements.fecha.value;
  const ids=[...form.querySelectorAll('[name=cuotaIds]:checked')].map(box=>box.value);
  const filas=data.cuotas.filter(row=>ids.includes(row.id));
  return {date,filas,cuota:filas.reduce((sum,row)=>sum+BigInt(row.pendiente_centavos),0n),
    recargo:filas.reduce((sum,row)=>sum+surchargeOn(row,date),0n)};
}

function bindChosenQuotas(form,data) {
  const {fecha,medio,moneda,monto,fechaTransferencia:transfer}=form.elements;
  const breakdown=form.querySelector('[data-collect-breakdown]');
  let suggested='',transferEdited=false;
  const refresh=fill=>{
    const chosen=chosenQuotas(form,data),total=chosen.cuota+chosen.recargo;
    for (const box of form.querySelectorAll('[name=cuotaIds]')) {
      box.parentElement.querySelector('[data-quota-label]').textContent=quotaLabel(data.cuotas.find(row=>row.id===box.value),chosen.date,data.moneda);
    }
    // Solo se completa un importe vacío o propuesto antes: lo que escribió Caja se respeta.
    if (fill&&moneda.value.trim().toUpperCase()==='ARS'&&(monto.value===''||monto.value===suggested)) {
      suggested=total>0n?inputAmount(total):'';
      monto.value=suggested;
    }
    breakdown.hidden=!chosen.filas.length;
    if (!chosen.filas.length) return;
    const parsed=moneda.value.trim().toUpperCase()==='ARS'?/^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(amountInput(monto.value)):null;
    const left=parsed?total-(BigInt(parsed[1])*100n+BigInt((parsed[2]||'').padEnd(2,'0'))):0n;
    breakdown.textContent=`A pagar: ${money(total,data.moneda)}${chosen.recargo>0n?`, incluye ${money(chosen.recargo,data.moneda)} de recargo`:''}.`+
      (left>0n?` Con este importe faltan ${money(left,data.moneda)}.`:left<0n?` Sobran ${money(-left,data.moneda)}, que quedan a cuenta del viaje.`:'');
  };
  const reflectTransfer=()=>{
    const field=form.querySelector('[data-transfer-date]');
    field.hidden=transfer.disabled=medio.value!=='transferencia';
    transfer.max=fecha.value;
    if (!transferEdited||transfer.value>fecha.value) transfer.value=fecha.value;
  };
  transfer.addEventListener('input',()=>{transferEdited=true;});
  form.addEventListener('change',event=>{
    if ([fecha,medio].includes(event.target)) reflectTransfer();
    refresh(event.target!==monto);
  });
  form.addEventListener('input',event=>{if ([monto,moneda].includes(event.target)) refresh(false);});
}

// canCollect=false: Administración mira la cuenta del pasajero, anula y rehabilita, pero no maneja la Caja ni cobra.
export async function mountStudentCash(root,renderShell,{canAnnul,canOpenPassenger,canRehabilitate,canAllocate,canCollect=true,canReopen=false}) {
  const hash=location.hash,params=new URLSearchParams(hash.split('?')[1]||'');
  const tourism=canCollect&&params.get('unidad')==='turismo';
  const q=params.get('q')||'',offset=Number(params.get('offset')||0);
  const section=params.get('seccion');
  const scope=['cobranzas','rehabilitaciones'].includes(section)?{seccion:section}:{};
  const searchParams={...scope,...(q?{q}:{}),...(offset?{offset}:{})};
  const searchLink=!canCollect?'#/admin/atencion?vista=pasajeros':q||scope.seccion?link(searchParams):route;
  const attentionOrigin={...(scope.seccion?{cajaSeccion:section}:{}),...(q?{cajaQ:q}:{}),...(offset?{cajaOffset:offset}:{})};
  for (const key of ['q','offset','pendiente','contrato','lista']) {
    const value=params.get('atencion_'+key);
    if (value) attentionOrigin[key]=value;
  }
  let focusAllocation=params.get('accion')==='imputar';
  function transferLink(paymentId) {
    const target=new URLSearchParams(params);
    target.delete('accion');
    target.set('panel','transferencias');
    target.set('transferencia',paymentId);
    return link(target);
  }
  renderShell(`${canCollect?`<nav class="admin-section-tabs" aria-label="Cobranzas"><a href="${route}" ${tourism?'':'aria-current="page"'}>Estudiantil</a>
    <a href="${link({unidad:'turismo'})}" ${tourism?'aria-current="page"':''}>Turismo tradicional</a></nav>`:''}
    <section class="attention"><div class="at-content">
      ${tourism?'<h1>Caja de Turismo</h1>':''}
      ${params.get('seccion')==='cobranzas'&&!tourism?'<h1>Cobranzas estudiantiles</h1>':''}
      ${params.get('seccion')==='rehabilitaciones'&&!tourism?'<h1>Rehabilitaciones</h1><p>Buscá al pasajero y revisá sus cuotas vencidas. Caja puede rehabilitarlo cuando el saldo vencido esté regularizado.</p>':''}${canCollect?'<div data-cash-desk class="at-section"></div>':''}
      <section data-cash-client class="at-section"><p role="alert"></p></section></div></section>`);
  const desk=root.querySelector('[data-cash-desk]'),client=root.querySelector('[data-cash-client]');
  if (tourism) return mountTourismCash(client,desk,{canAnnul});
  const active=()=>location.hash===hash&&client.isConnected;
  async function loadAccountView(render) {
    if (!active()) return;
    client.innerHTML='<p role="status">Consultando Caja…</p>';
    try {
      await render();
    } catch (error) {
      if (!active()) return;
      client.innerHTML='<p role="alert"></p><button type="button" class="at-button at-secondary">Volver a consultar</button> <a class="at-back">Volver a buscar</a>';
      client.querySelector('[role=alert]').textContent=error.message;
      client.querySelector('button').onclick=()=>loadAccountView(render);
      client.querySelector('a').href=searchLink;
    }
  }
  let sessionId='',latestReceipt=null;
  const cashReady=!canCollect?Promise.resolve(async()=>{}):mountCashRegister(desk,id=>{
    sessionId=id;
    const button=client.querySelector('[data-collect] button[type="submit"]');
    if (button) button.disabled=!sessionId;
    const notice=client.querySelector('[data-session-notice]');
    if (notice) notice.textContent=sessionId?'':'Abrí Caja antes de cobrar.';
  },{panel:params.get('panel'),transferQuery:params.get('transferencia')||'',
    transferState:params.get('estado')||'',transferUnit:params.get('unidadTransferencia')||'',
    transferContract:params.get('contratoTransferencia')||'',receivedFrom:params.get('cobradoDesde')||'',
    receivedUntil:params.get('cobradoHasta')||'',returnPortfolio:params.get('volverCartera')||'',
    onlyDifferences:params.get('diferencia')==='1',canReopen});
  const id=params.get('id');
  if (id) {
    async function refreshAfterChange(message, savedForm) {
      if (!active()) return;
      try {
        await renderDetail(message);
      } catch {
        if (!active()) return;
        savedForm.reset();
        for (const control of client.querySelectorAll('fieldset, [data-allocate-quota]')) control.disabled=true;
        const status=client.querySelector('[data-account-status]');
        status.innerHTML=`${escape(message)} No pudimos actualizar el saldo y el historial.
          ${latestReceipt?`<a href="/api/admin/pagos/${encodeURIComponent(latestReceipt)}/comprobante.pdf">Descargar comprobante</a>`:''}
          <button type="button" class="at-button at-secondary">Actualizar cuenta</button>`;
        status.querySelector('button').onclick=event=>{
          event.currentTarget.disabled=true;
          void refreshAfterChange(message,savedForm);
        };
        return false;
      }
    }

    async function renderDetail(message='') {
      const data=await request(base+'/pasajeros/'+encodeURIComponent(id));
      if (!active()) return;
      const p=data.pasajero;
      const collectionBlock=p.estado==='baja'?'El pasajero está dado de baja. Consultá el historial de cobros y devoluciones.'
        :p.estado!=='activo'?'Atención debe revisar y aprobar la ficha antes de cobrar.'
        :'El pasajero está registrado, pero falta confirmar su plan. Derivalo a Atención antes de cobrar.';
      const allocationHTML=canAllocate?allocations(data):'';
      const hasUnallocatedPayments=BigInt(data.sin_imputar_centavos||0)>0n;
      const overdue=data.mora?.estado==='suspendido'&&!hasUnallocatedPayments;
      const overdueQuotas=data.cuotas.filter(row=>row.estado==='vencida');
      const overdueTotal=overdueQuotas.reduce((sum,row)=>sum+BigInt(row.a_pagar_centavos),0n);
      const overdueSurcharge=overdueTotal-overdueQuotas.reduce((sum,row)=>sum+BigInt(row.pendiente_centavos),0n);
      client.innerHTML=`<a class="at-back" href="${escape(searchLink)}">Volver a buscar</a>
        <h1>${escape(p.apellido)}, ${escape(p.nombre)}</h1><p>${escape(p.viaje)} · ${escape(data.plan||'Sin plan confirmado')}</p>
        <p>${escape([p.numero_documento&&'Documento '+p.numero_documento,[p.colegio,p.curso,p.division].filter(Boolean).join(' '),
          (p.contrato_individual||p.codigo_contrato)&&'Contrato '+(p.contrato_individual||p.codigo_contrato)].filter(Boolean).join(' · '))}</p>
        ${canOpenPassenger?`<a class="at-button at-secondary" href="#/admin/atencion?${escape(new URLSearchParams({vista:'pasajeros',id:p.id,seccion:'cuenta',...attentionOrigin}))}">Ver ficha del pasajero</a>`:''}
        ${data.plan?`<p>Saldo pendiente: <strong>${money(data.saldo_centavos,data.moneda)}</strong></p>`:''}
        ${BigInt(data.recargos_centavos||0)>0n?`<p>Recargos cobrados: <strong>${money(data.recargos_centavos,data.moneda)}</strong>. No bajan el saldo del viaje.</p>`:''}
        ${BigInt(data.saldo_favor_centavos||0)>0n?`<p class="at-notice">Saldo a favor: <strong>${money(data.saldo_favor_centavos,data.moneda)}</strong></p>`:''}
        ${hasUnallocatedPayments&&!data.baja?`<p class="at-notice">Cobros sin imputar: <strong>${money(data.sin_imputar_centavos,data.moneda)}</strong>. Este importe ya está descontado del saldo general.</p>`:''}
        ${data.mora?.estado==='suspendido'? `<p class="at-notice"><strong>Viaje suspendido por mora.</strong> Cuotas vencidas: ${money(overdueTotal)}${overdueSurcharge>0n?`, incluye ${money(overdueSurcharge)} de recargo`:''}. ${hasUnallocatedPayments?'Revisá e imputá los cobros registrados antes de volver a cobrar.':'Registrá e imputá el pago de las cuotas vencidas antes de rehabilitar.'}</p>`:''}
        ${data.mora?.estado==='pendiente_rehabilitacion'? '<p class="at-notice">Cuotas vencidas pagadas. Falta rehabilitar al pasajero para viajar.</p>':''}
        ${data.mora?.estado==='calendario_incompleto'? '<p class="at-notice">Falta cobertura de feriados para calcular la suspensión.</p>':''}
        ${data.mora?.estado==='sin_regla'&&BigInt(data.mora.vencido_centavos||0)>0n
          ?'<p class="at-notice">Hay cuotas vencidas. Falta configurar la regla de mora del contrato para calcular la suspensión.</p>':''}
        ${pendingInstallments(data,Boolean(allocationHTML))}
        <p role="status" data-account-status>${escape(message)}${latestReceipt?` <a href="/api/admin/pagos/${encodeURIComponent(latestReceipt)}/comprobante.pdf">Descargar comprobante</a>`:''}</p>
        ${!canCollect&&data.plan&&p.estado==='activo'?'<p class="at-notice">Los cobros los registra Caja.</p>':data.plan&&p.estado==='activo'?`<p data-session-notice>${sessionId?'':'Abrí Caja antes de cobrar.'}</p>${collectionForm(data,overdue)}`:`<p class="at-notice">${escape(collectionBlock)}</p>`}
        ${allocationHTML}
        <div data-cash-extras></div>
        ${canRehabilitate&&data.mora?.estado==='pendiente_rehabilitacion'?`<form data-release class="admin-pasajeros-form">${paymentForm('Rehabilitar para viajar','<label>Motivo<input name="motivo" minlength="3" maxlength="500" required></label>')}</form>`:''}
        <h2>Últimos cobros</h2>
        ${data.pagos.map(row=>`<details><summary>${escape(row.fecha)} · ${escape(row.concepto)} · ${money(row.monto_centavos,row.moneda)} · ${row.estado==='confirmado'?'Confirmado':'Anulado'}</summary>
          <p>${escape(label[row.medio])}${row.moneda_recibida?' · Recibido: '+money(row.recibido_centavos,row.moneda_recibida):''} · <a href="/api/admin/pagos/${encodeURIComponent(row.id)}/comprobante.pdf">Descargar comprobante</a></p>
          ${row.medio==='transferencia'&&row.estado==='confirmado'? `<a class="at-button at-secondary" href="${escape(transferLink(row.id))}">Ver conciliación bancaria</a>`:''}
          <p>Movimiento: ${escape(row.id)}${row.referencia?` · Ref. ${escape(row.referencia)}`:''}</p>
          ${row.actor_username?`<p>Registró: ${escape(row.actor_username)}${row.creado_en?` · ${escape(localDateTime.format(new Date(row.creado_en)))}`:''}</p>`:''}
          ${row.imputaciones?.length?`<p><strong>${row.estado==='anulado'?'Imputaciones anteriores a la anulación':'Cuotas a las que se aplicó el cobro'}</strong></p>
            <ul>${row.imputaciones.map(item=>`<li>Chequera versión ${item.revision} · Cuota ${item.numero} · ${escape(item.concepto)} · ${money(item.monto_centavos,row.moneda)}</li>`).join('')}</ul>`:''}
          ${BigInt(row.recargo_centavos||0)>0n?`<p>Viaje: ${money(BigInt(row.monto_centavos)-BigInt(row.recargo_centavos),row.moneda)} · Recargo por pago fuera de término: ${money(row.recargo_centavos,row.moneda)}</p>`:''}
          ${row.fecha_transferencia?`<p>Transferencia del ${dueDate(row.fecha_transferencia)}</p>`:''}
          ${row.arrastrado?'<p>Este cobro forma parte del crédito de una refinanciación.</p>':''}
          ${row.estado==='confirmado'&&BigInt(row.disponible_centavos)>0n?`<p>Disponible para imputar: ${money(row.disponible_centavos,row.moneda)}</p>`:''}
          ${row.estado==='anulado' && row.motivo_anulacion? `<p><strong>Motivo de anulación</strong> · ${escape(row.motivo_anulacion)}${row.anulado_por?' · '+escape(row.anulado_por):''}</p>`:''}
          ${canAnnul&&!data.baja&&!row.arrastrado&&row.estado==='confirmado'?`<form data-annul="${escape(row.id)}" class="admin-pasajeros-form">${paymentForm('Anular registro',`
            <label>Motivo<input name="motivo" minlength="3" maxlength="500" required></label>
            ${row.caja_cerrada?'<label><input type="checkbox" name="correccionSinDevolucion" required> Confirmo que fue un error de registro y no hubo devolución.</label>':''}`, {label:"Confirmar anulación", danger:true})}</form>`:''}
        </details>`).join('')||'<p>Este pasajero todavía no tiene cobros.</p>'}`;
      // Los opcionales tienen su propio saldo y su propio cobro.
      void import('./passenger-extras.js?v=20261223-1').then(({mountPassengerExtras})=>mountPassengerExtras(client.querySelector('[data-cash-extras]'),{
        passengerId:id,request,money,esc:escape,onCollected:async (payment,form)=>{
          latestReceipt=payment.id;
          await (await cashReady)();
          return refreshAfterChange('Cobro registrado.',form);
        }
      }));
      const collection=client.querySelector('[data-collect]');
      if (collection) {
        collection.querySelector('button[type="submit"]').disabled=!sessionId;
        bindForeignAmount(collection,amountInput);
        bindChosenQuotas(collection,data);
        const fillOverdue=collection.querySelector('[data-collect-overdue]');
        if (fillOverdue) fillOverdue.onclick=()=>{
          for (const box of collection.querySelectorAll('[name=cuotaIds]')) {
            box.checked=data.cuotas.find(row=>row.id===box.value).estado==='vencida';
          }
          collection.elements.moneda.value='ARS';
          collection.elements.moneda.dispatchEvent(new Event('input'));
          collection.querySelector('[name=cuotaIds]').dispatchEvent(new Event('change',{bubbles:true}));
          collection.elements.monto.focus();
        };
      }
      bind(collection,async values=>{
        const monto=amountInput(values.monto),cotizacion=values.cotizacion?.trim().replace(',','.');
        if (!window.ElAngelAzulPayments.confirmOverpayment({monto,moneda:values.moneda,cotizacion,
          saldoCentavos:String(BigInt(data.saldo_centavos)+chosenQuotas(collection,data).recargo)})) return;
        const result=await request(base+'/pasajeros/'+encodeURIComponent(id)+'/cobrar',{
          ...values,cuotaIds:chosenQuotas(collection,data).filas.map(row=>row.id),cajaSesionId:sessionId,moneda:values.moneda.toUpperCase(),monto,
          cotizacion,cotizacionConfirmada:values.cotizacionConfirmada==='on'
        }).catch(async error=>{
          if (error.status===409) await (await cashReady)();
          throw error;
        });
        latestReceipt=result.pago.id;
        await (await cashReady)();
        const recargo=BigInt(result.pago.recargo_centavos||0);
        return refreshAfterChange(recargo>0n?`Cobro registrado. Incluye ${money(recargo)} de recargo.`:'Cobro registrado.',collection);
      });
      const allocation=client.querySelector('[data-allocate]');
      const previewAllocation=()=>{
        const preview=allocation.querySelector('[data-allocation-preview]');
        const quota=data.cuotas.find(row=>row.id===allocation.elements.cuotaId.value);
        const credit=(data.creditos??data.pagos).find(row=>row.id===allocation.elements.pagoId.value);
        if(credit) for(const option of allocation.elements.cuotaId.options) {
          option.textContent=quotaLabel(data.cuotas.find(row=>row.id===option.value),credit.fecha_transferencia||credit.fecha,data.moneda);
        }
        const parsed=/^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(amountInput(allocation.elements.monto.value));
        if(!parsed||!quota||!credit){
          preview.textContent='El importe se aplica a la cuota elegida.';
          return;
        }
        const cents=BigInt(parsed[1])*100n+BigInt((parsed[2]||'').padEnd(2,'0'));
        const surcharge=surchargeOn(quota,credit.fecha_transferencia||credit.fecha);
        const due=BigInt(quota.pendiente_centavos)+surcharge,available=BigInt(credit.disponible_centavos);
        if(cents<=0n||cents>due||cents>available){
          preview.textContent='Ingresá un importe dentro del saldo de la cuota y del cobro disponible.';
          return;
        }
        const timing=credit.fecha<quota.vencimiento?' anticipada':'';
        const balance=due-cents;
        preview.textContent=balance>0n
          ? `Imputación parcial${timing}. Quedan ${money(balance,data.moneda)} en esta cuota${surcharge>0n?', con el recargo':''}.`
          : `Imputación completa${timing}. La cuota queda saldada${surcharge>0n?` y se cobran ${money(surcharge,data.moneda)} de recargo`:''}.`;
      };
      allocation?.addEventListener('input',previewAllocation);
      allocation?.addEventListener('change',previewAllocation);
      if (focusAllocation) {
        focusAllocation=false;
        if (allocation) allocation.elements.pagoId.focus();
        else client.querySelector('[data-account-status]').textContent='No hay un cobro disponible para imputar a una cuota pendiente.';
      }
      for (const button of client.querySelectorAll('[data-allocate-quota]')) {
        button.onclick=()=>{
          const quota=data.cuotas.find(row=>row.id===button.dataset.allocateQuota);
          const credit=(data.creditos??data.pagos).find(row=>row.id===allocation.elements.pagoId.value);
          const due=BigInt(quota.pendiente_centavos)+surchargeOn(quota,credit.fecha_transferencia||credit.fecha),available=BigInt(credit.disponible_centavos);
          allocation.elements.cuotaId.value=quota.id;
          allocation.elements.monto.value=inputAmount(due<available?due:available);
          previewAllocation();
          allocation.elements.monto.focus();
        };
      }
      bind(allocation,async values=>{
        await request('/api/admin/finanzas/imputaciones',{...values,monto:amountInput(values.monto)});
        return refreshAfterChange('Cuota actualizada.',allocation);
      });
      const release=client.querySelector('[data-release]');
      bind(release,async values=>{
        await request('/api/admin/finanzas/mora/pasajeros/'+encodeURIComponent(id)+'/rehabilitar',values);
        return refreshAfterChange('Pasajero rehabilitado.',release);
      });
      for (const form of client.querySelectorAll('[data-annul]')) bind(form,async values=>{
        const row=data.pagos.find(payment=>payment.id===form.dataset.annul);
        await request('/api/admin/pagos/'+encodeURIComponent(row.id)+'/anular',{
          motivo:values.motivo,version:row._version,correccionSinDevolucion:values.correccionSinDevolucion==='on'
        });
        await (await cashReady)();
        return refreshAfterChange('Registro anulado.',form);
      });
    }
    return loadAccountView(renderDetail);
  }
  client.innerHTML=`<h1>Buscar pasajero para cobrar</h1>
    <form class="at-search"><label>Tutor, teléfono, pasajero, DNI, colegio, contrato o código de movimiento<input type="search" name="q" value="${escape(q)}" required minlength="2" maxlength="100"></label>
      <button type="submit" class="at-button admin-filter-button">Buscar</button></form>
    <div data-cash-search-results></div>`;
  const results=client.querySelector('[data-cash-search-results]');
  client.querySelector('form').onsubmit=event=>{
    event.preventDefault();
    const query=new FormData(event.currentTarget).get('q').trim();
    if(query.length<2) return;
    const target=link({...scope,q:query});
    if(location.hash===target) return loadResults();
    location.hash=target;
  };
  let requestVersion=0;
  async function loadResults() {
    if(!q) return;
    const version=++requestVersion;
    results.innerHTML='<p role="status">Buscando pasajeros…</p>';
    try {
      const {pasajeros,next}=await request(base+'/pasajeros?'+new URLSearchParams({q,offset}));
      if(!active()||version!==requestVersion) return;
      results.innerHTML=`
      ${pasajeros.map(p=>`<p><a href="${escape(link({...searchParams,id:p.id}))}">${escape(p.apellido)}, ${escape(p.nombre)}</a> · ${escape(p.numero_documento)}
        <br>${escape([p.tutor,[p.colegio,p.curso,p.division].filter(Boolean).join(' '),p.viaje,p.contrato_individual||p.codigo_contrato].filter(Boolean).join(' · '))} · ${p.habilitado?'Habilitado para cobrar':'Cobro no habilitado'}</p>`).join('')||'<p>No encontramos pasajeros.</p>'}
      ${offset?`<a class="at-button at-secondary" href="${escape(link({...scope,q,offset:Math.max(0,offset-20)}))}">Anterior</a>`:''}
      ${next===null?'':`<a class="at-button at-secondary" href="${escape(link({...scope,q,offset:next}))}">Siguiente</a>`}`;
    } catch(error) {
      if(!active()||version!==requestVersion) return;
      results.innerHTML='<p role="alert"></p><button type="button" class="at-button at-secondary">Volver a consultar</button>';
      results.querySelector('[role=alert]').textContent=error.message;
      results.querySelector('button').onclick=loadResults;
    }
  }
  return loadResults();
}
