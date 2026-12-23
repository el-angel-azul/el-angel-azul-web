import {mountCashRegister,bindForeignAmount} from './cash-register.js?v=20261223-ronda1-integrada';

const endpoint = '/api/admin/caja/turismo';
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#039;'
}[char]));
const paymentMeans={efectivo:'Efectivo',transferencia:'Transferencia',tarjeta:'Tarjeta',
  mercado_pago:'Mercado Pago',qr:'QR de otro proveedor',otro:'Otro'};
const localDateTime=new Intl.DateTimeFormat('es-AR',{timeZone:'America/Argentina/Cordoba',dateStyle:'short',timeStyle:'short',hourCycle:'h23'});
const meansOptions=Object.entries(paymentMeans).map(([code,label])=>`<option value="${code}">${label}</option>`).join('');
const amount = value => {
  const cents=BigInt(value);
  return (cents/100n).toLocaleString('es-AR')+','+String(cents%100n).padStart(2,'0');
};

async function request(suffix = '', body) {
  const response = await fetch(endpoint+suffix,{
    credentials:'same-origin',cache:'no-store',
    ...(body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {})
  });
  const data = await response.json().catch(() => null);
  if (!data && body) throw new Error('No recibimos la confirmación de la cobranza. Volvé a consultar antes de repetir la operación.');
  if (!response.ok || !data) throw Object.assign(new Error(data?.error || 'No se pudo consultar la cobranza.'),{status:response.status});
  return data;
}

export async function mountTourismCash(root, cashRoot, {canAnnul}) {
  const route = new URLSearchParams(location.hash.split('?')[1] || '');
  const section = route.get('seccion');
  let sessionId = '';
  let busy = false;
  let filters=new URLSearchParams();
  if(route.has('turismoQ')) filters.set('q',route.get('turismoQ'));
  let historyVersion=0;
  let operationId = crypto.randomUUID();

  function updateAvailability() {
    const button = root.querySelector('[data-tourism-save]');
    if (!button) return;
    button.disabled = !sessionId || busy;
    root.querySelector('[data-tourism-cash-state]').textContent = sessionId ? '' : 'Abrí Caja para registrar un cobro.';
  }

  const cashReady = mountCashRegister(cashRoot, id => {
    const changed=sessionId!==id;
    sessionId=id;
    updateAvailability();
    if(changed) void loadHistory();
  },{panel:route.get('panel')});

  async function render(message = '') {
    if (!root.isConnected) return;
    const requestedFilters=filters.toString();
    const data = await request('?'+requestedFilters);
    const {paquetes}=data;
    if (!root.isConnected) return;
    const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Cordoba',dateStyle:'short'}).format(new Date());
    root.innerHTML = `
      <h2 data-tourism-payment-title tabindex="-1">Registrar cobro de Turismo</h2>
      <p role="status">${escape(message)}</p>
      <p data-tourism-cash-state></p>
      <form data-tourism-payment class="admin-pasajeros-form">
        <fieldset class="admin-payment-fields">
          <label class="admin-payment-wide">Paquete<select name="paqueteId"><option value="">Ingresar descripción manual</option>${paquetes.map(item=>`<option value="${escape(item.id)}">${escape([item.titulo,item.destino,item.fecha_salida?.split('-').reverse().join('/')].filter(Boolean).join(' · '))}</option>`).join('')}</select></label>
          <p class="admin-payment-wide" data-package-price aria-live="polite" hidden></p>
          <label class="admin-payment-wide" data-manual-package>Descripción del paquete<input name="paquete" maxlength="200" required></label>
          <label>Cliente (opcional)<input name="cliente" maxlength="120"></label>
          <label>Tipo de cobro<select name="tipo" required><option value="sena">Seña</option><option value="total">Pago total</option></select></label>
          <label>Fecha<input name="fecha" type="date" value="${escape(today)}" required></label>
          <label>Importe recibido<input name="monto" inputmode="decimal" required></label>
          <label>Código de moneda<input name="moneda" value="ARS" maxlength="3" pattern="[A-Za-z]{3}" required></label>
          <label data-foreign-field hidden>Cotización en pesos por unidad<input name="cotizacion" inputmode="decimal" disabled></label>
          <label data-foreign-field hidden><input name="cotizacionConfirmada" type="checkbox" disabled> Confirmo la cotización acordada con el dueño</label>
          <p class="admin-payment-wide" data-foreign-preview aria-live="polite" hidden></p>
          <label>Medio de pago<select name="medio" required><option value="">Elegí un medio</option>${meansOptions}</select></label>
          <label>Referencia (opcional)<input name="referencia" maxlength="120"></label>
          <div><button type="submit" data-tourism-save class="admin-pasajeros-primary">Guardar cobro</button></div>
        </fieldset>
        <p role="alert"></p>
      </form>
      <section aria-label="Historial de Turismo"><h3 data-tourism-history-title tabindex="-1">Historial de cobros</h3>
        <form data-tourism-filter class="at-search">
          <label>Cliente, paquete, referencia o código de movimiento<input type="search" name="q" maxlength="120" value="${escape(filters.get('q'))}"></label>
          <label>Tipo<select name="tipo" aria-label="Tipo"><option value="">Todos</option><option value="sena">Seña</option><option value="total">Pago total</option></select></label>
          <label>Estado<select name="estado" aria-label="Estado"><option value="">Todos</option><option value="confirmado">Confirmado</option><option value="anulado">Anulado</option></select></label>
          <label>Medio de pago<select name="medio" aria-label="Medio de pago"><option value="">Todos</option>${meansOptions}</select></label>
          <label>Moneda recibida<input name="moneda" value="${escape(filters.get('moneda'))}" maxlength="3" pattern="[A-Za-z]{3}" placeholder="Ej. ARS"></label>
          <label>Desde<input type="date" name="desde" value="${escape(filters.get('desde'))}"></label>
          <label>Hasta<input type="date" name="hasta" value="${escape(filters.get('hasta'))}"></label>
          <button class="at-button admin-filter-button" type="submit">Buscar cobros</button>
        </form><div data-tourism-history aria-live="polite"></div>
      </section>`;
    const filterForm=root.querySelector('[data-tourism-filter]');
    filterForm.elements.tipo.value=filters.get('tipo')||'';
    filterForm.elements.estado.value=filters.get('estado')||'';
    filterForm.elements.medio.value=filters.get('medio')||'';
    filterForm.onsubmit=event=>{
      event.preventDefault();
      filters=new URLSearchParams(new FormData(filterForm));
      void loadHistory();
    };
    if(requestedFilters===filters.toString())renderHistory(data);
    else void loadHistory();
    const form = root.querySelector('[data-tourism-payment]');
    form.elements.paqueteId.onchange = () => {
      const manual = !form.elements.paqueteId.value;
      form.querySelector('[data-manual-package]').hidden = !manual;
      form.elements.paquete.disabled = !manual;
      form.elements.paquete.required = manual;
      const price=form.querySelector('[data-package-price]');
      const selected=paquetes.find(item=>item.id===form.elements.paqueteId.value);
      price.hidden=manual;
      if (selected) {
        const available=selected.precio!==null&&/^[A-Z]{3}$/.test(selected.moneda||'');
        price.textContent=available
          ? 'Precio de catálogo por persona desde '+selected.moneda+' '+Number(selected.precio).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})+'. Ingresá el importe recibido.'
          : 'Precio de catálogo a consultar. Ingresá el importe recibido.';
      } else price.textContent='';

    };
    bindForeignAmount(form,window.ElAngelAzulPayments.amountText);
    updateAvailability();
    form.onsubmit = async event => {
      event.preventDefault();
      if (!sessionId || busy) return;
      const fields = Object.fromEntries(new FormData(form));
      const monto = window.ElAngelAzulPayments.amountText(fields.monto);
      const alert = form.querySelector('[role=alert]');
      if (!monto) { alert.textContent = 'Ingresá un importe válido.'; return; }
      const fieldset = form.querySelector('fieldset');
      busy = true;
      fieldset.disabled = true;
      alert.textContent = '';
      const status = root.querySelector('[role=status]');
      status.textContent = '';
      try {
        await request('', {...fields,id:operationId,cajaSesionId:sessionId,monto,
          cotizacion:fields.cotizacion?.trim().replace(',','.'),
          cotizacionConfirmada:fields.cotizacionConfirmada === 'on'});
        operationId = crypto.randomUUID();
        form.reset();
        form.elements.paqueteId.dispatchEvent(new Event('change'));
        form.elements.moneda.dispatchEvent(new Event('input'));
        status.textContent = 'Cobro guardado.';
        const refreshCash = await cashReady;
        await refreshCash('Cobro registrado en Caja.');
        await loadHistory();
      } catch (error) {
        alert.textContent = error.message;
        if (error.status===409) await (await cashReady)();
      } finally {
        busy = false;
        fieldset.disabled = false;
        updateAvailability();
      }
    };
    updateAvailability();
  }

  function showLoadError(region, error, retry) {
    region.innerHTML='<p role="alert"></p><button type="button" class="at-button at-secondary">Volver a consultar</button>';
    region.querySelector('[role=alert]').textContent=error.message;
    region.querySelector('button').onclick=retry;
  }

  async function loadHistory(message='') {
    const ticket=++historyVersion;
    const region=root.querySelector('[data-tourism-history]');
    if(!region) return;
    region.textContent='Consultando cobros…';
    try {
      const data=await request('?'+filters);
      if(ticket===historyVersion&&region.isConnected) renderHistory(data,message);
    } catch(error) {
      if(ticket===historyVersion&&region.isConnected) showLoadError(region,error,()=>loadHistory(message));
    }
  }

  function renderHistory({pagos,siguiente,resumen,clientes,masClientes,porPaquete,masPaquetes},message='') {
    const history=root.querySelector('[data-tourism-history]');
    const offset=Number(filters.get('offset')||0);
    history.innerHTML=`<p role="status">${escape(message)}</p>
      ${clientes?.length||filters.get('cliente')||section==='clientes'?`<details data-tourism-clients ${filters.get('cliente')||section==='clientes'?'open':''}>
        <summary>Clientes con cobros registrados</summary>
        <p>Los cobros se agrupan por el nombre anotado.</p>
        ${filters.get('cliente')?`<p>Mostrando: ${escape(filters.get('cliente'))} <button type="button" data-tourism-clear-client class="at-button at-secondary">Quitar filtro de cliente</button></p>`:''}
        ${clientes?.length?`<ul>${clientes.map(row=>`<li><button type="button" class="at-button at-secondary" data-tourism-client="${escape(row.nombre)}">${escape(row.nombre)}</button> · ${row.cobros} ${row.cobros===1?'cobro':'cobros'}</li>`).join('')}</ul>`:'<p>No hay clientes con cobros para esta búsqueda.</p>'}
        ${masClientes?'<p>Se muestran los primeros 25 nombres. Usá el buscador para acotar la lista.</p>':''}
      </details>`:''}
      ${resumen.length?`<div class="admin-pasajeros-table-wrap"><table class="admin-pasajeros-table">
        <caption>Cobros confirmados de todos los resultados</caption><thead><tr>
          <th scope="col">Moneda recibida</th><th scope="col">Tipo</th><th scope="col">Cantidad</th><th scope="col">Total recibido</th>
        </tr></thead><tbody>${resumen.map(row=>`<tr><td>${escape(row.moneda)}</td><td>${row.tipo==='sena'?'Seña':'Pago total'}</td>
          <td>${row.cantidad}</td><td>${amount(row.recibido_centavos)}</td></tr>`).join('')}</tbody></table></div>`:''}
      ${porPaquete?.length?`<details data-tourism-sales-report ${section==='reportes'?'open':''}><summary>Cobros confirmados por paquete</summary>
        <div class="admin-pasajeros-table-wrap" tabindex="0" role="region" aria-label="Resumen por paquete">
          <table class="admin-pasajeros-table"><caption>Importes recibidos por paquete</caption>
          <thead><tr><th scope="col">Paquete</th><th scope="col">Moneda</th><th scope="col">Cobros</th>
            <th scope="col">Señas</th><th scope="col">Pagos totales</th></tr></thead>
          <tbody>${porPaquete.map(row=>`<tr><td>${escape(row.paquete)}${row.paquete_id?'':'<span>Descripción manual</span>'}</td>
            <td>${escape(row.moneda)}</td><td>${row.cobros}</td><td>${amount(row.senas_centavos)}</td>
            <td>${amount(row.pagos_totales_centavos)}</td></tr>`).join('')}</tbody></table>
        </div>${masPaquetes?'<p>Se muestran las primeras 25 filas. Podés acotar el resumen con los filtros.</p>':''}
      </details>`:section==='reportes'?'<section data-tourism-sales-report><h3 tabindex="-1">Cobros confirmados por paquete</h3><p>No hay cobros confirmados para esta búsqueda.</p></section>':''}
      ${pagos.length ? `<div class="admin-pasajeros-table-wrap"><table class="admin-pasajeros-table">
        <thead><tr><th>Fecha</th><th>Paquete y cliente</th><th>Tipo</th><th>Importe</th><th>Medio</th><th>Estado</th><th>Acciones</th></tr></thead>
        <tbody>${pagos.map(pago=>`<tr><td>${escape(pago.fecha.split('-').reverse().join('/'))}</td>
          <td>${escape(pago.paquete_turismo)}<span>${escape(pago.cliente_turismo || 'Sin identificar')}</span>
          ${pago.referencia?`<span>Referencia: ${escape(pago.referencia)}</span>`:''}<span>Movimiento: ${escape(pago.id)}</span></td>
          <td>${escape(pago.concepto)}</td><td>ARS ${amount(pago.monto_centavos)}${pago.moneda_recibida ? `<span>${escape(pago.moneda_recibida)} ${amount(pago.recibido_centavos)} recibidos</span>` : ''}</td>
          <td>${escape(paymentMeans[pago.medio]||pago.medio)}</td>
          <td>${pago.estado === 'anulado' ? 'Anulado' : 'Confirmado'}
            ${pago.actor_username?`<span>Registró: ${escape(pago.actor_username)}${pago.created_at?` · ${escape(localDateTime.format(new Date(pago.created_at)))}`:''}</span>`:''}
            ${pago.estado==='anulado'&&pago.motivo_anulacion?`<span>${escape(pago.motivo_anulacion)}${pago.anulado_por?` · ${escape(pago.anulado_por)}`:''}</span>`:''}</td>
          <td><a href="${endpoint}/${encodeURIComponent(pago.id)}/comprobante.pdf">Descargar comprobante</a>${canAnnul && pago.estado === 'confirmado' && (pago.caja_sesion_id === sessionId || pago.caja_cerrada) ? `<details><summary>Anular cobro</summary>
            <form data-tourism-annul="${escape(pago.id)}" class="admin-pasajeros-form">${pago.caja_cerrada ? '<label><input name="correccionSinDevolucion" type="checkbox" required> Confirmo que es una corrección de registro sin devolución de dinero</label>' : ''}<label>Motivo<input name="motivo" required minlength="3" maxlength="500"></label><button type="submit" class="admin-action-danger">Confirmar anulación</button><p role="alert"></p></form></details>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p>No hay cobros con estos filtros.</p>'}
      ${offset>0?'<button type="button" class="at-button at-secondary" data-tourism-prev>Anterior</button>':''}
      ${siguiente!==null?'<button type="button" class="at-button at-secondary" data-tourism-next>Siguiente</button>':''}`;
    for (const button of history.querySelectorAll('[data-tourism-client]')) {
      button.onclick=()=>{
        filters.set('cliente',button.dataset.tourismClient);
        filters.delete('offset');
        void loadHistory();
      };
    }
    history.querySelector('[data-tourism-clear-client]')?.addEventListener('click',()=>{
      filters.delete('cliente');
      filters.delete('offset');
      void loadHistory();
    });
    const changePage=offset=>{filters.set('offset',offset);void loadHistory();};
    history.querySelector('[data-tourism-prev]')?.addEventListener('click',()=>changePage(Math.max(0,offset-25)));
    history.querySelector('[data-tourism-next]')?.addEventListener('click',()=>changePage(siguiente));
    for (const annulForm of history.querySelectorAll('[data-tourism-annul]')) {
      annulForm.onsubmit = async event => {
        event.preventDefault();
        if (busy) return;
        const button = annulForm.querySelector('button');
        const pago = pagos.find(row=>row.id===annulForm.dataset.tourismAnnul);
        busy = true;
        button.disabled = true;
        try {
          await request('/'+encodeURIComponent(pago.id)+'/anular',{motivo:annulForm.elements.motivo.value,version:pago._version,correccionSinDevolucion:annulForm.elements.correccionSinDevolucion?.checked === true});
          const refreshCash = await cashReady;
          await refreshCash('Cobro anulado.');
          await loadHistory('Anulación guardada.');
        } catch (error) {
          annulForm.querySelector('[role=alert]').textContent = error.message;
        } finally {
          busy = false;
          button.disabled = false;
          updateAvailability();
        }
      };
    }
  }

  async function loadInitial() {
    if (!root.isConnected) return;
    root.innerHTML='<p role="status">Consultando cobranzas…</p>';
    try {
      await cashReady;
      await render();
      const sections = {
        clientes:'[data-tourism-clients] summary',
        ventas:'[data-tourism-history-title]',
        pagos:'[data-tourism-payment-title]',
        reportes:'[data-tourism-sales-report] :is(summary, h3)'
      };
      const destination = Object.hasOwn(sections,section) ? root.querySelector(sections[section]) : null;
      if (destination) {
        destination.scrollIntoView({block:'nearest'});
        destination.focus({preventScroll:true});
      }
    } catch (error) {
      if (root.isConnected) showLoadError(root,error,loadInitial);
    }
  }
  await loadInitial();
}
