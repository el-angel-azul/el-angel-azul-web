import { csvMoney, csvText, downloadCsv } from './financial-csv.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#039;'
}[char]));
const means = {efectivo:'Efectivo', transferencia:'Transferencia', tarjeta:'Tarjeta', mercado_pago:'Mercado Pago', qr:'QR de otro proveedor', otro:'Otro'};
const amount = value => {
  const cents = BigInt(value);
  const absolute = cents < 0n ? -cents : cents;
  return (cents < 0n ? '-' : '')+(absolute/100n).toLocaleString('es-AR')+','+String(absolute%100n).padStart(2,'0');
};
// Un importe que no se entiende viaja como se escribió: el servidor lo rechaza con su mensaje.
export const amountInput = value => window.ElAngelAzulPayments.amountText(value) ?? value.trim();
export function bindForeignAmount(form, normalizeAmount) {
  const {moneda,monto,cotizacion,cotizacionConfirmada}=form.elements;
  const output=form.querySelector('[data-foreign-preview]');
  const preview=()=>{
    const code=moneda.value.trim().toUpperCase();
    const foreign=/^[A-Z]{3}$/.test(code)&&code!=='ARS';
    output.hidden=!foreign;
    output.textContent='';
    if (!foreign) return;
    const received=normalizeAmount(monto.value);
    const rate=cotizacion.value.trim().replace(',','.');
    if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(received||'')||!/^\d{1,9}(?:\.\d{1,6})?$/.test(rate)) return;
    const units=(value,decimals)=>{
      const [whole,fraction='']=value.split('.');
      return BigInt(whole+fraction.padEnd(decimals,'0'));
    };
    const pesos=(units(received,2)*units(rate,6)+500000n)/1000000n;
    output.textContent=pesos>=1n&&pesos<=99999999999n
      ? 'Equivalente en pesos: ARS '+amount(pesos)
      : 'El equivalente en pesos debe ser positivo y menor a mil millones.';
  };
  const updateCurrency=()=>{
    const foreign=moneda.value.trim().toUpperCase()!=='ARS';
    for (const field of form.querySelectorAll('[data-foreign-field]')) {
      field.hidden=!foreign;
      field.firstElementChild.disabled=!foreign;
      field.firstElementChild.required=foreign;
    }
    cotizacionConfirmada.checked=false;
    preview();
  };
  moneda.addEventListener('input',updateCurrency);
  monto.addEventListener('input',preview);
  cotizacion.addEventListener('input',()=>{
    cotizacionConfirmada.checked=false;
    preview();
  });
  updateCurrency();
}

const date = value => new Date(value).toLocaleString('es-AR',{timeZone:'America/Argentina/Cordoba',dateStyle:'short',timeStyle:'short',hourCycle:'h23'});

async function request(action, body) {
  const response = await fetch('/api/admin/caja'+action,{
    credentials:'same-origin',cache:'no-store',
    ...(body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {})
  });
  const data = await response.json().catch(() => null);
  if (!data && body) throw new Error('No recibimos la confirmación de Caja. Volvé a consultar antes de repetir la operación.');
  if (!response.ok || !data) throw Object.assign(new Error(data?.error || 'No se pudo consultar Caja.'),{status:response.status});
  return data;
}

function counts(form) {
  const values = {};
  for (const entry of String(new FormData(form).get('conteo') || '').split(/\r?\n/)) {
    if (!entry.trim()) continue;
    const match = /^([a-z]{3})\s+([\d.,]+)$/i.exec(entry.trim());
    if (!match) throw new Error('Usá el formato «ARS 1200,50», una moneda por renglón.');
    const code = match[1].toUpperCase();
    const value = match[2].replace(',','.');
    if (Object.hasOwn(values,code)) throw new Error('Ingresá una sola cantidad por moneda.');
    values[code] = value;
  }
  return values;
}

function transferAccountTable(rows,caption) {
  return `<div class="admin-pasajeros-table-wrap"><table class="admin-pasajeros-table">
    <caption>${escape(caption)}</caption>
    <thead><tr><th scope="col">Cuenta</th><th scope="col">Moneda</th><th scope="col">Movimientos</th><th scope="col">Total</th></tr></thead>
    <tbody>${rows.map(row=>`<tr><td>${escape(row.cuenta)}</td><td>${escape(row.moneda)}</td>
      <td>${row.cantidad}</td><td>${amount(row.centavos)}</td></tr>`).join('')}</tbody>
  </table></div>`;
}

export async function mountFinancialAccounts(root) {
  root.innerHTML=`<h2>Totales conciliados por cuenta</h2>
    <p>Totales históricos de transferencias confirmadas y conciliadas por cuenta receptora y moneda.</p>
    <p><a class="at-button at-secondary" href="#/admin/caja?panel=transferencias">Abrir conciliaciones en Caja</a></p>
    <div data-financial-accounts-result aria-live="polite"><p>Consultando cuentas…</p></div>`;
  const result=root.querySelector('[data-financial-accounts-result]');
  try {
    const {resumen}=await request('/transferencias?resumen=1');
    if(!result.isConnected) return;
    result.innerHTML=resumen.length?transferAccountTable(resumen,'Transferencias conciliadas por cuenta'):
      '<p>Todavía no hay transferencias conciliadas.</p>';
  } catch(error) {
    if(!result.isConnected) return;
    const notice=document.createElement('p');
    notice.setAttribute('role','alert');
    notice.textContent=error.message;
    const retry=document.createElement('button');
    retry.type='button';
    retry.className='admin-secondary-action';
    retry.textContent='Volver a consultar';
    retry.onclick=()=>mountFinancialAccounts(root);
    result.replaceChildren(notice,retry);
  }
}

const transferRequests=new WeakMap();

async function showTransfers(root, notice = '', filters = new URLSearchParams()) {
  const search=filters.get('q')||'';
  const offset=Number(filters.get('offset')||0);
  const state=filters.get('estado')||'';
  const returnPortfolio=filters.get('volverCartera')||'';
  const states=[['','Todos los estados'],['pendiente','Pendiente de conciliación'],['conciliada','Conciliada'],['anulada','Anulada']];
  if (!root.isConnected) return;
  transferRequests.set(root,filters);
  const current=()=>root.isConnected&&transferRequests.get(root)===filters;
  try {
    const query=new URLSearchParams(filters);
    query.delete('volverCartera');
    const {transferencias,resumen,pendientes=[],siguiente,contrato} = await request('/transferencias?'+query);
    if (!current()) return;
    root.innerHTML = `<p role="status">${escape(notice)}</p>
      ${returnPortfolio.startsWith('#/admin/pagos?')?`<p><a href="${escape(returnPortfolio)}">Volver a Cartera</a></p>`:''}
      <p>Compará la transferencia registrada con el extracto. Conciliar conserva el cobro y su saldo.</p>
      ${filters.has('contrato')?`<p>Contrato seleccionado: <strong>${escape(contrato||'Sin resultados')}</strong>.
        ${filters.get('cobradoDesde')&&filters.get('cobradoHasta')?`Cobros del ${escape(filters.get('cobradoDesde'))} al ${escape(filters.get('cobradoHasta'))}.`:''}
        <a href="#/admin/caja?panel=transferencias">Ver transferencias de todos los contratos</a></p>`:''}
      <form class="at-search" data-transfer-search>
        ${['contrato','cobradoDesde','cobradoHasta','volverCartera'].filter(key=>filters.has(key)).map(key=>
          `<input type="hidden" name="${key}" value="${escape(filters.get(key))}">`).join('')}
        <label>Cuenta, referencia, pasajero, DNI, cliente o contrato<input name="q" type="search" maxlength="120" value="${escape(search)}"></label>
        <label>Unidad<select name="unidad"><option value="">Todas las unidades</option>
          <option value="estudiantil" ${filters.get('unidad')==='estudiantil'?'selected':''}>Estudiantil</option>
          <option value="turismo" ${filters.get('unidad')==='turismo'?'selected':''}>Turismo tradicional</option>
        </select></label>
        <label>Estado de la transferencia<select name="estado">${states.map(([value,label])=>
          `<option value="${value}" ${value===state?'selected':''}>${label}</option>`).join('')}</select></label>
        <label>Acreditadas desde<input name="desde" type="date" value="${escape(filters.get('desde')||'')}"></label>
        <label>Acreditadas hasta<input name="hasta" type="date" value="${escape(filters.get('hasta')||'')}"></label>
        <button type="submit" class="at-button admin-filter-button">Buscar transferencias</button>
        <p role="alert"></p>

      </form>

      ${pendientes.length?`<div class="admin-pasajeros-table-wrap"><table class="admin-pasajeros-table">
        <caption>Totales pendientes de conciliación de la búsqueda</caption>
        <thead><tr><th scope="col">Moneda</th><th scope="col">Movimientos</th><th scope="col">Importe recibido</th></tr></thead>
        <tbody>${pendientes.map(row=>`<tr><td>${escape(row.moneda)}</td><td>${row.cantidad}</td><td>${amount(row.centavos)}</td></tr>`).join('')}</tbody>
      </table></div>`:''}
      ${resumen.length?`<details><summary>Totales conciliados por cuenta</summary>
        ${transferAccountTable(resumen,'Transferencias confirmadas y conciliadas de la búsqueda')}
        <button type="button" class="admin-pasajeros-secondary" data-transfer-export>Descargar totales conciliados en CSV</button></details>`:''}
      ${filters.get('desde')||filters.get('hasta')?'<p>El rango muestra transferencias con fecha de acreditación registrada.</p>':''}
      ${transferencias.length ? `<div class="admin-pasajeros-table-wrap"><table class="admin-pasajeros-table">
        <caption>Transferencias pendientes primero, hasta 100 movimientos por página</caption>
        <thead><tr><th>Cobro</th><th>Importe recibido</th><th>Estado</th><th>Extracto bancario</th></tr></thead>
        <tbody>${transferencias.map(row=>`<tr>
          <td>${escape(row.detalle)}<span>${row.unidad === 'turismo' ? 'Turismo tradicional' : 'Estudiantil'} · ${escape(row.fecha.split('-').reverse().join('/'))}</span>
          ${row.referencia_pago ? `<span>Referencia de cobro: ${escape(row.referencia_pago)}</span>` : ''}</td>
          <td>${escape(row.moneda)} ${amount(row.monto_centavos)}</td>
          <td>${row.estado === 'anulado' ? 'Anulada' : row.cuenta ? 'Conciliada' : 'Pendiente de conciliación'}</td>
          <td>${row.cuenta ? `<strong>${escape(row.cuenta)} · ${escape(row.referencia)}</strong><span>${escape(row.fecha_acreditacion.split('-').reverse().join('/'))} · ${escape(row.actor)}</span>` : row.estado === 'anulado' ? 'Cobro anulado' : `
            <details><summary>Conciliar transferencia</summary>
              <form class="admin-pasajeros-form" data-verify-payment="${escape(row.id)}">
                <fieldset>
                  <label>Cuenta receptora<input name="cuenta" required minlength="2" maxlength="120" placeholder="Alias o identificador interno"></label>
                  <label>Referencia bancaria<input name="referencia" required minlength="2" maxlength="120"></label>
                  <label>Fecha de acreditación<input name="fechaAcreditacion" type="date" required></label>
                  <label>Moneda del extracto<input name="moneda" maxlength="3" pattern="[A-Za-z]{3}" required></label>
                  <label>Importe del extracto<input name="monto" inputmode="decimal" required></label>
                  <button type="submit" class="admin-pasajeros-primary">Guardar conciliación</button>
                </fieldset><p role="alert"></p>
              </form></details>`}</td></tr>`).join('')}</tbody>
        </table></div>` : search||state||filters.get('unidad')||filters.get('desde')||filters.get('hasta')?'<p>No hay transferencias con esa búsqueda.</p>':'<p>Todavía no hay transferencias registradas.</p>'}
      ${offset>0||siguiente!=null?`<nav class="at-pagination" aria-label="Páginas de transferencias">
        ${offset>0?`<button type="button" class="admin-pasajeros-secondary" data-transfer-page="${Math.max(0,offset-100)}">Página anterior</button>`:''}
        ${siguiente!=null?`<button type="button" class="admin-pasajeros-secondary" data-transfer-page="${siguiente}">Página siguiente</button>`:''}
      </nav>`:''}`;
    for(const button of root.querySelectorAll('[data-transfer-page]')) {
      button.onclick=()=>{
        const next=new URLSearchParams(filters);
        next.set('offset',button.dataset.transferPage);
        root.querySelectorAll('[data-transfer-page]').forEach(control=>{control.disabled=true;});
        void showTransfers(root,'',next);
      };
    }
    root.querySelector('[data-transfer-export]')?.addEventListener('click',()=>{
      const scope=[filters.get('desde')||'',filters.get('hasta')||'',
        unitNames[filters.get('unidad')]||'Todas las unidades',csvText(search)];
      const byContract=filters.has('contrato');
      const contractScope=byContract?[csvText(contrato),filters.get('cobradoDesde')||'',filters.get('cobradoHasta')||'']:[];
      const contractHeaders=byContract?['Contrato','Cobros desde','Cobros hasta']:[];
      downloadCsv('totales-transferencias-conciliadas.csv',[
        ['Acreditadas desde','Acreditadas hasta','Unidad','Búsqueda','Cuenta','Moneda','Movimientos','Total','Estado filtrado',...contractHeaders],
        ...resumen.map(row=>[...scope,csvText(row.cuenta),csvCurrency(row.moneda),row.cantidad,csvMoney(row.centavos),
          states.find(([value])=>value===state)?.[1]||'',...contractScope])
      ]);
    });
    root.querySelector('[data-transfer-search]').onsubmit=event=>{
      event.preventDefault();
      const form=event.currentTarget;
      const {desde,hasta}=form.elements;
      const error=form.querySelector('[role=alert]');
      error.textContent='';
      if (desde.value&&hasta.value&&desde.value>hasta.value) {
        error.textContent='La fecha desde debe ser anterior o igual a la fecha hasta.';
        return;
      }
      form.querySelector('button').disabled=true;
      void showTransfers(root,'',new URLSearchParams(new FormData(form)));
    };
    for (const form of root.querySelectorAll('[data-verify-payment]')) {
      form.onsubmit = async event => {
        event.preventDefault();
        const fieldset = form.querySelector('fieldset');
        if (fieldset.disabled) return;
        const fields = Object.fromEntries(new FormData(form));
        const alert = form.querySelector('[role=alert]');
        alert.textContent = '';
        fieldset.disabled = true;
        try {
          await request('/conciliar',{...fields,pagoId:form.dataset.verifyPayment,
            moneda:fields.moneda.trim().toUpperCase(),monto:amountInput(fields.monto)});
          await showTransfers(root,'Transferencia conciliada.',new URLSearchParams(transferRequests.get(root)));
        } catch (error) {
          alert.textContent = error.message;
        } finally {
          fieldset.disabled = false;
        }
      };
    }
  } catch (error) {
    if (!current()) return;
    root.innerHTML = '<p role="alert"></p><button type="button" class="admin-pasajeros-secondary">Volver a consultar</button>';
    root.querySelector('p').textContent = error.message;
    root.querySelector('button').onclick = () => showTransfers(root,'',new URLSearchParams(filters));
  }
}

async function showPaymentEvidence(root, notice = '') {
  if (!root.isConnected) return;
  try {
    const {comprobantes} = await request('/comprobantes');
    if (!root.isConnected) return;
    root.innerHTML = `<p role="status">${escape(notice)}</p>
      <p>Descargá el archivo y comparalo con el extracto. Para aprobarlo, elegí el cobro conciliado del pasajero.</p>
      ${comprobantes.length ? `<div class="admin-pasajeros-table-wrap"><table class="admin-pasajeros-table">
        <caption>Comprobantes pendientes primero, hasta 100 archivos</caption>
        <thead><tr><th>Pasajero y archivo</th><th>Estado</th><th>Revisión</th></tr></thead>
        <tbody>${comprobantes.map(row=>`<tr>
          <td><strong>${escape(row.pasajero)}</strong><span>${escape(date(row.uploaded_at))}</span>
            <a href="/api/admin/documentos/${encodeURIComponent(row.id)}/archivo">${escape(row.nombre_original)}</a></td>
          <td>${row.estado === 'pendiente' ? 'Pendiente' : row.estado === 'rechazado' ? 'Rechazado' : 'Aprobado'}
            ${row.estado_cobro === 'anulado' ? '<span>El cobro vinculado fue anulado.</span>' : ''}
            ${row.observaciones ? `<span>${escape(row.observaciones)}</span>` : ''}</td>
          <td>${row.estado === 'pendiente' ? `<details><summary>Revisar comprobante</summary>
            <form class="admin-pasajeros-form" data-review-proof="${escape(row.id)}">
              <fieldset>
                <label>Transferencia conciliada<select name="pagoId">
                  <option value="">Elegí un cobro</option>
                  ${row.pagos.map(pay=>`<option value="${escape(pay.id)}">${escape(pay.fecha_acreditacion.split('-').reverse().join('/'))} · ${escape(pay.moneda)} ${amount(pay.monto_centavos)} · ${escape(pay.referencia)}</option>`).join('')}
                </select></label>
                ${row.pagos.length ? '' : '<p>Este pasajero todavía no tiene una transferencia conciliada disponible. Registrá y conciliá el cobro si el banco confirma la acreditación.</p>'}
                <label>Mensaje para la familia<textarea name="observaciones" rows="2" maxlength="2000" placeholder="Obligatorio si se rechaza"></textarea></label>
                <button name="decision" value="aprobado" type="submit" class="admin-pasajeros-primary" ${row.pagos.length ? '' : 'disabled'}>Aprobar comprobante</button>
                <button name="decision" value="rechazado" type="submit" class="admin-action-danger">Rechazar comprobante</button>
              </fieldset><p role="alert"></p>
            </form></details>` : row.pago_transferencia_id ? `<a href="/api/admin/pagos/${encodeURIComponent(row.pago_transferencia_id)}/comprobante.pdf">Ver comprobante del cobro</a>` : 'Revisión finalizada'}</td></tr>`).join('')}</tbody>
        </table></div>` : '<p>Todavía no hay comprobantes de transferencia.</p>'}`;
    for (const form of root.querySelectorAll('[data-review-proof]')) {
      form.onsubmit = async event => {
        event.preventDefault();
        const fieldset = form.querySelector('fieldset');
        if (fieldset.disabled || !event.submitter) return;
        const row = comprobantes.find(item=>item.id===form.dataset.reviewProof);
        const fields = new FormData(form);
        const estado = event.submitter.value;
        const alert = form.querySelector('[role=alert]');
        alert.textContent = '';
        fieldset.disabled = true;
        try {
          await request('/comprobantes/'+encodeURIComponent(row.id)+'/revisar',{
            estado,version:row._version,observaciones:fields.get('observaciones'),
            pagoId:estado === 'aprobado' ? fields.get('pagoId') : null
          });
          await showPaymentEvidence(root,estado === 'aprobado' ? 'Comprobante aprobado y vinculado al cobro.' : 'Comprobante rechazado.');
        } catch (error) {
          alert.textContent = error.message;
        } finally {
          fieldset.disabled = false;
        }
      };
    }
  } catch (error) {
    if (!root.isConnected) return;
    root.innerHTML = '<p role="alert"></p><button type="button" class="admin-pasajeros-secondary">Volver a consultar</button>';
    root.querySelector('p').textContent = error.message;
    root.querySelector('button').onclick = () => showPaymentEvidence(root);
  }
}

function refundList(rows = []) {
  return rows?.length ? `<ul>${rows.map(row=>`<li>${escape(means[row.medio])} · ${escape(row.moneda)} ${amount(row.monto_centavos)} · ${escape(row.referencia)} · ${escape(row.actor)}${row.creado_en ? ` · ${escape(date(row.creado_en))}` : ''}</li>`).join('')}</ul>` : '<p>Sin devoluciones registradas.</p>';
}

function cashCurrencies(initial, expected, closing) {
  return [...new Set([...Object.keys(initial || {}), ...Object.keys(expected || {}), ...Object.keys(closing?.contado || {}), ...Object.keys(closing?.diferencia || {})])];
}

const recordedCents = value => /^-?[0-9]+$/.test(String(value));
const recordedAmount = value => recordedCents(value) ? amount(value) : 'Sin registro';
const recordedCsv = value => recordedCents(value) ? csvMoney(value) : '';

function cashCountTable(initial, expected, closing) {
  const codes = cashCurrencies(initial, expected, closing);
  return `<div class="admin-pasajeros-table-wrap"><table class="admin-pasajeros-table">
    <caption>${closing ? 'Arqueo del turno' : 'Efectivo del turno'}</caption>
    <thead><tr><th scope="col">Moneda</th><th scope="col">Apertura</th><th scope="col">Esperado</th>
      ${closing ? '<th scope="col">Contado</th><th scope="col">Diferencia</th>' : ''}</tr></thead>
    <tbody>${codes.map(code => `<tr><th scope="row">${escape(code)}</th>
      <td>${amount(initial?.[code] || 0)}</td><td>${recordedAmount(expected?.[code] ?? (closing ? null : 0))}</td>
      ${closing ? `<td>${recordedAmount(closing.contado?.[code])}</td><td>${recordedAmount(closing.diferencia?.[code])}</td>` : ''}</tr>`).join('')}</tbody>
  </table></div>`;
}

function expenseList(rows) {
  if (!rows?.length) return '<p>Todavía no hay egresos.</p>';
  return `<ul>${rows.map(row=>`<li>${row.tipo==='retiro' ? 'Retiro · ' : ''}${escape(row.concepto)} · ${escape(row.moneda)} ${amount(row.monto_centavos)}
    ${row.referencia ? ` · Ref. ${escape(row.referencia)}` : ''}
    ${row.actor ? ` · ${escape(row.actor)}` : ''}${row.creado_en ? ` · ${escape(date(row.creado_en))}` : ''}
    ${row.id ? `<div>Movimiento: ${escape(row.id)}</div>` : ''}</li>`).join('')}</ul>`;
}

const unitNames={turismo:'Turismo tradicional',estudiantil:'Estudiantil',sin_desglose:'Cierre sin desglose'};

function incomeByUnit(rows,title='Ingresos por unidad') {
  if (!Array.isArray(rows) || !rows.length) return '';
  return `<details><summary>${escape(title)}</summary>
    <ul>${rows.map(row=>`<li>${escape(unitNames[row.unidad] || row.unidad)} ·
      ${escape(means[row.medio] || row.medio)} · ${escape(row.moneda)} ${amount(row.centavos)}</li>`).join('')}</ul>
  </details>`;
}

function surchargeList(rows,title='Recargos incluidos en los ingresos') {
  if (!Array.isArray(rows) || !rows.length) return '';
  return `<p data-cash-surcharges><strong>${escape(title)}</strong> · ${rows.map(row=>`${escape(means[row.medio] || row.medio)}: ARS ${amount(row.centavos)}`).join(' · ')}</p>`;
}

function reopenings(rows,initial) {
  return (Array.isArray(rows) ? rows : []).map(row=>`<details data-cash-reopening>
    <summary>Reabierta el ${escape(date(row.creada_en))} por ${escape(row.actor)} · ${escape(row.motivo)}</summary>
    <p>Cierre anterior: ${escape(date(row.cerrada_en))} por ${escape(row.cerrada_por)}.</p>
    ${cashCountTable(initial, row.arqueo?.esperado, row.arqueo || {})}
    ${row.arqueo?.observacion?`<p><strong>Observación del cierre</strong> · ${escape(row.arqueo.observacion)}</p>`:''}
  </details>`).join('');
}

function closedSession(session,index) {
  const arqueo = session.arqueo || {};
  const income = (Array.isArray(arqueo.ingresos) ? arqueo.ingresos : []).map(row=>`
    <li>${escape(means[row.medio] || row.medio)} · ${escape(row.moneda)} ${amount(row.centavos)}</li>`);
  return `<details data-cash-closed>
    <summary>${escape(date(session.cerrada_en))} · ${escape(session.cerrada_por)}</summary>
    <p>Caja abierta el ${escape(date(session.abierta_en))} por ${escape(session.abierta_por)}.</p>
    ${cashCountTable(session.inicial, arqueo.esperado, arqueo)}
    <button type="button" class="admin-pasajeros-secondary" data-cash-shift-export="${index}">Descargar arqueo del turno en CSV</button>
    ${arqueo.observacion?`<p><strong>Observación del cierre</strong> · ${escape(arqueo.observacion)}</p>`:''}
    ${reopenings(session.reaperturas,session.inicial)}
    <h4>Ingresos</h4>${!Array.isArray(arqueo.ingresos) ? '<p>Sin registro de ingresos.</p>' : `<ul>${income.join('') || '<li>Sin ingresos</li>'}</ul>`}
    ${surchargeList(arqueo.recargos)}
    ${incomeByUnit(arqueo.ingresosPorUnidad)}
    <h4>Egresos</h4>${!Array.isArray(arqueo.egresos) ? '<p>Sin registro de egresos.</p>' : expenseList(arqueo.egresos)}
    <h4>Devoluciones</h4>${!Array.isArray(arqueo.devoluciones) ? '<p>Sin registro de devoluciones.</p>' : refundList(arqueo.devoluciones)}
  </details>`;
}

function closedSummary(rows) {
  if (!rows.length) return '';
  return `<div class="admin-pasajeros-table-wrap"><table class="admin-pasajeros-table">
    <caption>Totales de los cierres del período</caption>
    <thead><tr><th scope="col">Moneda</th><th scope="col">Medio</th><th scope="col">Ingresos</th><th scope="col">Egresos</th><th scope="col">De los cuales, retiros</th><th scope="col">Devoluciones</th></tr></thead>
    <tbody>${rows.map(row=>`<tr><td>${escape(row.moneda)}</td><td>${escape(means[row.medio] || row.medio)}</td>
      <td>${amount(row.ingresos)}</td><td>${amount(row.egresos)}</td><td>${amount(row.retiros ?? 0)}</td><td>${amount(row.devoluciones)}</td></tr>`).join('')}</tbody>
  </table></div>`;
}

function closingDifferences(arqueos, corrections) {
  const differences = arqueos.length ? `<div class="admin-pasajeros-table-wrap"><table class="admin-pasajeros-table">
    <caption>Diferencias de efectivo por moneda</caption>
    <thead><tr><th scope="col">Moneda</th><th scope="col">Cierres</th><th scope="col">Sobrantes</th><th scope="col">Faltantes</th></tr></thead>
    <tbody>${arqueos.map(row=>`<tr><td>${escape(row.moneda)}</td><td>${row.cierres}</td>
      <td>${amount(row.sobrante)}</td><td>${amount(row.faltante)}</td></tr>`).join('')}</tbody>
    </table></div>` : '';
  const adjustments = corrections.length ? `<div class="admin-pasajeros-table-wrap"><table class="admin-pasajeros-table">
    <caption>Anulaciones posteriores de cobros de estos cierres</caption>
    <thead><tr><th scope="col">Moneda</th><th scope="col">Medio</th><th scope="col">Anulaciones</th><th scope="col">Importe</th></tr></thead>
    <tbody>${corrections.map(row=>`<tr><td>${escape(row.moneda)}</td><td>${escape(means[row.medio] || row.medio)}</td>
      <td>${row.cantidad}</td><td>${amount(row.centavos)}</td></tr>`).join('')}</tbody>
    </table></div>` : '';
  return differences + adjustments;
}

const csvCurrency=value=>/^[A-Z]{3}$/.test(value)?value:'';
function exportShift(session) {
  const {inicial}=session;
  const arqueo=session.arqueo || {};
  const rows=cashCurrencies(inicial,arqueo.esperado,arqueo).map(code=>[
    session.id,date(session.abierta_en),date(session.cerrada_en),csvCurrency(code),
    csvMoney(inicial?.[code]||0),recordedCsv(arqueo.esperado?.[code]),
    recordedCsv(arqueo.contado?.[code]),recordedCsv(arqueo.diferencia?.[code]),
    csvText(session.abierta_por),csvText(session.cerrada_por),csvText(arqueo.observacion),
    Array.isArray(arqueo.recargos)?csvMoney(code==='ARS'?arqueo.recargos.reduce((sum,row)=>sum+BigInt(row.centavos),0n):0n):''
  ]);
  downloadCsv('arqueo-caja-'+session.id+'.csv',[
    ['Turno','Apertura del turno','Cierre del turno','Moneda','Efectivo inicial','Esperado','Contado','Diferencia','Abierta por','Cerrada por','Observación del cierre','Recargos incluidos en los ingresos'],
    ...rows
  ]);
}

function exportClosingSummary(query, resumen, ingresosPorUnidad, arqueos, corrections, incompletos) {
  const range=[query.get('desde')||'',query.get('hasta')||''];
  const rows=[
    ...(query.get('diferencia') ? [['Filtro: solo cierres con diferencias','','','','']] : []),
    ...(incompletos ? [['Cierres con datos incompletos','','',incompletos,'']] : []),
    ...resumen.flatMap(row=>[['Ingresos',row.ingresos],['Egresos',row.egresos],['De los cuales, retiros',row.retiros ?? 0],['Devoluciones',row.devoluciones]]
      .map(([type,value])=>[type,csvCurrency(row.moneda),means[row.medio]||'Otro','',csvMoney(value)])),
    ...ingresosPorUnidad.map(row=>['Desglose de ingresos',csvCurrency(row.moneda),
      means[row.medio]||'Otro','',csvMoney(row.centavos),unitNames[row.unidad]||'Cierre sin desglose']),
    ...arqueos.flatMap(row=>[['Sobrantes de efectivo',row.sobrante],['Faltantes de efectivo',row.faltante]]
      .map(([type,value])=>[type,csvCurrency(row.moneda),'Efectivo',row.cierres,csvMoney(value)])),
    ...corrections.map(row=>['Anulaciones posteriores',csvCurrency(row.moneda),means[row.medio]||'Otro',row.cantidad,csvMoney(row.centavos)])
  ];
  downloadCsv('resumen-cierres-caja.csv',[
    ['Desde','Hasta','Concepto','Moneda','Medio','Cantidad','Importe','Unidad'],
    ...rows.map(row=>[...range,...row.slice(0,5),row[5]||''])
  ]);
}

function bindHistory(panel) {
  const form = panel.querySelector('form');
  const results = panel.querySelector('[data-cash-history-results]');
  let filters = new URLSearchParams(new FormData(form));
  let searched = false;

  async function search(page) {
    searched = true;
    form.querySelector('fieldset').disabled = true;
    results.textContent = 'Consultando cierres…';
    try {
      const query = new URLSearchParams(filters);
      query.set('pagina',page);
      const {cierres,pagina,haySiguiente,resumen,ingresosPorUnidad,arqueos,correcciones,incompletos} = await request('/cierres?'+query);
      const hasSummary=resumen.length||arqueos.length||correcciones.length||incompletos;
      results.innerHTML = `${incompletos ? `<p>Totales calculados con los datos disponibles. Cierres con datos incompletos: ${incompletos}.</p>` : ''}${hasSummary?'<button type="button" class="admin-pasajeros-secondary" data-cash-history-export>Descargar resumen de cierres en CSV</button>':''}${closedSummary(resumen)}${incomeByUnit(ingresosPorUnidad,'Ingresos por unidad del período')}${closingDifferences(arqueos,correcciones)}${cierres.map(closedSession).join('') || (query.get('diferencia')?'<p>No hay cierres con diferencias para estas fechas.</p>':'<p>No hay cierres para estas fechas.</p>')}
        <p>Página ${pagina}</p>
        ${pagina > 1 ? '<button type="button" class="admin-pasajeros-secondary" data-cash-prev>Anterior</button>' : ''}
        ${haySiguiente ? '<button type="button" class="admin-pasajeros-secondary" data-cash-next>Siguiente</button>' : ''}`;
      results.querySelector('[data-cash-history-export]')?.addEventListener('click',
        ()=>exportClosingSummary(query,resumen,ingresosPorUnidad,arqueos,correcciones,incompletos));
      for(const button of results.querySelectorAll('[data-cash-shift-export]')) {
        button.addEventListener('click',()=>exportShift(cierres[Number(button.dataset.cashShiftExport)]));
      }
      results.querySelector('[data-cash-prev]')?.addEventListener('click',()=>void search(pagina-1));
      results.querySelector('[data-cash-next]')?.addEventListener('click',()=>void search(pagina+1));
    } catch (error) {
      results.innerHTML = `<p role="alert">${escape(error.message)}</p>
        <button type="button" class="admin-pasajeros-secondary" data-cash-retry>Reintentar consulta</button>`;
      results.querySelector('[data-cash-retry]').onclick = () => void search(page);
    } finally {
      form.querySelector('fieldset').disabled = false;
    }
  }
  form.onsubmit = event => {
    event.preventDefault();
    filters = new URLSearchParams(new FormData(form));
    void search(1);
  };
  panel.ontoggle = () => {
    if (panel.open && !searched) void search(1);
  };
}

export async function mountCashRegister(root, onSession, { panel, transferQuery = '', transferState = '', transferUnit = '', transferContract = '', receivedFrom = '', receivedUntil = '', returnPortfolio = '', onlyDifferences = false, canReopen = false } = {}) {
  const heading = '<h2>Caja</h2>';
  let openingId = crypto.randomUUID();
  let expenseAttempt = null;
  let closingDraft = null;
  let expenseDraft = null;
  let saving = false;
  async function refresh(message = '') {
    if (!root.isConnected) return;
    try {
      const [{actual,correcciones,reabrible},{devoluciones}] = await Promise.all([request(''),request('/devoluciones')]);
      if (!root.isConnected) return;
      onSession(actual?.id || '');
      root.innerHTML = heading + `
        <p role="status">${escape(message)}</p>
        ${actual ? `<p>Caja abierta el ${escape(date(actual.abierta_en))} por ${escape(actual.abierta_por)}.</p>
          ${reopenings(actual.reaperturas,actual.inicial)}
          ${cashCountTable(actual.inicial, actual.esperado)}
          <h3>Ingresos registrados</h3>
          ${actual.ingresos.length ? `<ul>${actual.ingresos.map(row=>`<li>${escape(means[row.medio] || row.medio)} · ${escape(row.moneda)} ${amount(row.centavos)}</li>`).join('')}</ul>` : '<p>Todavía no hay ingresos vinculados.</p>'}
          ${surchargeList(actual.recargos)}
          ${incomeByUnit(actual.ingresosPorUnidad)}
          <h3>Egresos de efectivo</h3>
          ${expenseList(actual.egresos)}
          <form data-cash-action="/egreso" class="admin-pasajeros-form"><fieldset class="admin-payment-fields">
            <legend>Registrar egreso</legend>
            <label>Tipo de egreso<select name="tipo"><option value="gasto">Gasto</option><option value="retiro">Retiro de efectivo</option></select></label>
            <label>Moneda<select name="moneda" required>${Object.keys(actual.esperado).map(code=>`<option>${escape(code)}</option>`).join('')}</select></label>
            <label>Importe<input name="monto" inputmode="decimal" required></label>
            <label>Concepto<input name="concepto" minlength="3" maxlength="200" required></label>
            <label>Referencia o número de comprobante (opcional)<input name="referencia" maxlength="120"></label>
            <div><button type="submit" class="admin-pasajeros-primary">Guardar egreso</button></div>
          </fieldset><p role="alert"></p></form>
          <h3 data-cash-refunds>Devoluciones estudiantiles</h3>
          ${refundList(actual.devoluciones)}
          ${devoluciones.length ? `<form data-cash-action="/devoluciones" class="admin-pasajeros-form"><fieldset class="admin-payment-fields">
            <legend>Registrar una devolución realizada</legend>
            <label>Pasajero y monto autorizado<select name="solicitudId" required><option value="">Elegí la devolución</option>
              ${devoluciones.map(row=>`<option value="${escape(row.solicitud_id)}" data-centavos="${escape(row.monto_centavos)}">${escape(row.pasajero)} · ${escape(row.viaje)} · ARS ${amount(row.monto_centavos)}</option>`).join('')}
            </select></label>
            <label>Medio<select name="medio"><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option></select></label>
            <label>Referencia o comprobante<input name="referencia" minlength="3" maxlength="120" required></label>
            <label class="admin-payment-wide"><input type="checkbox" name="entregaConfirmada" required> Confirmo que ya entregué o transferí el monto indicado.</label>
            <div><button type="submit" class="admin-pasajeros-primary">Guardar devolución</button></div>
          </fieldset><p role="alert"></p></form>` : '<p>Sin devoluciones pendientes.</p>'}
          <form data-cash-action="/cerrar" class="admin-pasajeros-form"><fieldset class="admin-payment-fields">
            <legend>Arqueo y cierre</legend>
            <p class="admin-payment-wide">Contá el efectivo físico e ingresá el total por moneda, incluso si es cero. El cierre guarda la diferencia.</p>
            <label class="admin-payment-wide">Efectivo contado, un importe por renglón<textarea name="conteo" rows="3" required placeholder="${escape(Object.keys(actual.esperado).map(code=>code+' 0').join('\n'))}"></textarea></label>
            <p class="admin-payment-wide" data-cash-count-preview role="status"></p>
            <label class="admin-payment-wide">Observación del cierre (opcional)<textarea name="observacion" maxlength="500" rows="2"></textarea></label>
            <div><button type="submit" class="admin-pasajeros-primary">Confirmar cierre</button></div>
          </fieldset><p role="alert"></p></form>` : `${reabrible&&canReopen?`<form data-cash-action="/reabrir" class="admin-pasajeros-form"><fieldset class="admin-payment-fields">
            <legend>Reabrir la caja cerrada hoy</legend>
            <p class="admin-payment-wide">Se cerró el ${escape(date(reabrible.cerrada_en))} por ${escape(reabrible.cerrada_por)}. Si fue un error, seguís con el mismo turno. El cierre anterior queda guardado.</p>
            <label class="admin-payment-wide">Motivo de la reapertura<textarea name="motivo" minlength="3" maxlength="500" rows="2" required></textarea></label>
            <div><button type="submit" class="admin-pasajeros-primary">Reabrir Caja</button></div>
          </fieldset><p role="alert"></p></form>`:''}<form data-cash-action="/abrir" class="admin-pasajeros-form"><fieldset class="admin-payment-fields">
            <legend>Abrir Caja</legend>
            <label class="admin-payment-wide">Efectivo inicial, un importe por moneda<textarea name="conteo" rows="3" required>ARS 0</textarea></label>
            <p class="admin-payment-wide">Usá el código de tres letras y un importe. Ejemplo: USD 100.</p>
            <div><button type="submit" class="admin-pasajeros-primary">Abrir Caja</button></div>
          </fieldset><p role="alert"></p></form>`}
        <button type="button" class="admin-pasajeros-secondary" data-cash-refresh>Actualizar Caja</button>
        <details data-cash-proofs><summary>Comprobantes recibidos</summary><div></div></details>
        <details data-cash-transfers><summary>Conciliación de transferencias</summary><div></div></details>
        ${correcciones.length ? `<details><summary>Correcciones posteriores al cierre</summary><ul>
          ${correcciones.map(row=>`<li><strong>${escape(row.concepto)}${row.paquete_turismo ? ' · '+escape(row.paquete_turismo) : ''}</strong> ·
            ${escape(row.moneda)} ${amount(row.monto_centavos)} · Cierre: ${escape(date(row.cerrada_en))}<br>
            ${escape(row.motivo)} · ${escape(row.actor)} · ${escape(date(row.creada_en))}<br>
            <a href="${row.unidad==='turismo'?'/api/admin/caja/turismo':'/api/admin/pagos'}/${encodeURIComponent(row.pago_id)}/comprobante.pdf">Descargar comprobante anulado</a></li>`).join('')}
        </ul></details>` : ''}
        <details data-cash-history>
          <summary>Historial de cierres</summary>
          <form class="admin-pasajeros-form"><fieldset class="admin-payment-fields">
            <legend>Filtrar cierres</legend>
            <label>Desde<input type="date" name="desde"></label>
            <label>Hasta<input type="date" name="hasta"></label>
            <label><input type="checkbox" name="diferencia" value="1" ${onlyDifferences?'checked':''}> Solo cierres con diferencias</label>
            <div><button type="submit" class="admin-pasajeros-primary admin-filter-button">Buscar cierres</button></div>
          </fieldset></form>
          <div data-cash-history-results aria-live="polite"></div>
        </details>`;
      const historyPanel=root.querySelector('[data-cash-history]');
      bindHistory(historyPanel);
      if (panel==='cierres') historyPanel.open=true;
      const proofPanel = root.querySelector('[data-cash-proofs]');
      proofPanel.ontoggle = () => {
        if (proofPanel.open) void showPaymentEvidence(proofPanel.querySelector('div'));
      };
      const transferPanel = root.querySelector('[data-cash-transfers]');
      transferPanel.ontoggle = () => {
        if (transferPanel.open) {
          const filters = new URLSearchParams();
          if(transferQuery) filters.set('q',transferQuery);
          if(transferState) filters.set('estado',transferState);
          if(transferUnit) filters.set('unidad',transferUnit);
          if(transferContract) filters.set('contrato',transferContract);
          if(receivedFrom) filters.set('cobradoDesde',receivedFrom);
          if(receivedUntil) filters.set('cobradoHasta',receivedUntil);
          if(returnPortfolio) filters.set('volverCartera',returnPortfolio);
          void showTransfers(transferPanel.querySelector('div'),'',filters);
        }
      };
      if (panel==='comprobantes') proofPanel.open = true;
      if (panel==='transferencias') transferPanel.open = true;
      if (panel==='devoluciones') (root.querySelector('[data-cash-refunds]')||root.querySelector('h2')).scrollIntoView({block:'nearest'});
      root.querySelector('[data-cash-refresh]').onclick = () => { if (!saving) void refresh(); };
      for (const form of root.querySelectorAll('[data-cash-action]')) {
        if (form.dataset.cashAction==='/egreso') {
          form.oninput=()=>{expenseDraft={id:actual.id,values:Object.fromEntries(new FormData(form))};};
          if (expenseDraft?.id===actual.id) {
            for (const [name,value] of Object.entries(expenseDraft.values)) form.elements[name].value=value;
          }
        }
        if (form.dataset.cashAction==='/cerrar') {
          const preview=form.querySelector('[data-cash-count-preview]');
          form.oninput=()=>{
            closingDraft={id:actual.id,conteo:form.elements.conteo.value,observacion:form.elements.observacion.value};
          };
          form.elements.conteo.addEventListener('input',()=>{
            preview.textContent='';
            if (!form.elements.conteo.value.trim()) return;
            try {
              const entries=Object.entries(counts(form));
              if (entries.some(([,value])=>!/^\d{1,9}(?:\.\d{1,2})?$/.test(value))) return;
              const missing=Object.keys(actual.esperado).filter(code=>!entries.some(([currency])=>currency===code));
              const differences=entries.map(([code,value])=>{
                const [whole,decimal='']=value.split('.');
                const counted=BigInt(whole)*100n+BigInt(decimal.padEnd(2,'0'));
                const diff=counted-BigInt(actual.esperado[code]??0);
                if (diff===0n) return code+' sin diferencia';
                return code+' '+(diff<0n?'faltante ':'sobrante ')+amount(diff<0n?-diff:diff);
              });
              preview.textContent='Comparación preliminar: '+differences.join(' · ')+
                (missing.length?' · Falta contar '+missing.join(', '):'')+'.';
            } catch {
              // Un renglón incompleto se puede corregir sin interrumpir el conteo.
            }
          });
          if (closingDraft?.id===actual.id) {
            form.elements.conteo.value=closingDraft.conteo;
            form.elements.observacion.value=closingDraft.observacion;
            form.elements.conteo.dispatchEvent(new Event('input'));
          }
        }
        form.onsubmit = async event => {
          event.preventDefault();
          if (saving) return;
          const action = form.dataset.cashAction;
          const fieldsets = [...root.querySelectorAll('fieldset')];
          const error = form.querySelector('[role=alert]');
          error.textContent = '';
          try {
            let body;
            if (action === '/abrir') body = {id:openingId,inicial:counts(form)};
            if (action === '/reabrir') body = {sesionId:reabrible.id,motivo:form.elements.motivo.value};
            if (action === '/cerrar') {
              closingDraft={id:actual.id,conteo:form.elements.conteo.value,observacion:form.elements.observacion.value};
              body={sesionId:actual.id,contado:counts(form),observacion:closingDraft.observacion,revisionArqueo:actual.revision_arqueo};
            }
            if (action === '/egreso') {
              if (expenseAttempt?.sessionId !== actual.id) {
                expenseAttempt = {sessionId:actual.id,id:crypto.randomUUID()};
              }
              body = {id:expenseAttempt.id,sesionId:actual.id,...Object.fromEntries(new FormData(form))};
              body.monto = amountInput(body.monto);
            }
            if (action === '/devoluciones') {
              const fields = form.elements;
              const cents = fields.solicitudId.selectedOptions[0].dataset.centavos.padStart(3,'0');
              body = {sesionId:actual.id,solicitudId:fields.solicitudId.value,medio:fields.medio.value,
                monto:cents.slice(0,-2)+'.'+cents.slice(-2),referencia:fields.referencia.value,
                entregaConfirmada:fields.entregaConfirmada.checked};
            }
            saving = true;
            fieldsets.forEach(fieldset=>{fieldset.disabled=true;});
            await request(action,body);
            if (action === '/abrir') openingId = crypto.randomUUID();
            if (action === '/egreso') expenseAttempt = expenseDraft = null;
            if (action === '/cerrar') closingDraft = null;
            await refresh({ '/abrir':'Caja abierta.', '/reabrir':'Caja reabierta. Al cerrar, contá de nuevo todo el efectivo.', '/egreso':'Egreso guardado.', '/devoluciones':'Devolución registrada.', '/cerrar':'Caja cerrada. Revisá el arqueo en Historial de cierres.' }[action]);
            if (action === '/cerrar') root.querySelector('[data-cash-history]').open = true;
          } catch (failure) {
            if (action==='/cerrar'&&failure.status===409) {
              await refresh(failure.message);
              root.querySelector('[data-cash-action="/cerrar"] [name="conteo"]')?.focus();
            } else error.textContent = failure.message;
          } finally {
            saving = false;
            fieldsets.forEach(fieldset=>{fieldset.disabled=false;});
          }
        };
      }
    } catch (error) {
      if (!root.isConnected) return;
      root.innerHTML = heading + '<p role="alert"></p><button type="button" class="admin-pasajeros-secondary">Volver a consultar Caja</button>';
      root.querySelector('p').textContent = error.message;
      root.querySelector('button').onclick = () => refresh();
    }
  }
  await refresh();
  return refresh;
}
