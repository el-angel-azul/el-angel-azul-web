const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#039;'
}[char]));
const means = {efectivo:'Efectivo', transferencia:'Transferencia', tarjeta:'Tarjeta', otro:'Otro'};
const amount = value => (Number(value) / 100).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
const date = value => new Date(value).toLocaleString('es-AR',{timeZone:'America/Argentina/Cordoba',dateStyle:'short',timeStyle:'short'});

async function request(action, body) {
  const response = await fetch('/api/admin/caja'+action,{
    credentials:'same-origin',cache:'no-store',
    ...(body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {})
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'No se pudo consultar Caja.');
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

export async function mountCashRegister(root, onSession) {
  const heading = '<h2>Caja</h2>';
  let operationId = crypto.randomUUID();
  let saving = false;
  async function refresh(message = '') {
    if (!root.isConnected) return;
    try {
      const {actual,historial} = await request('');
      if (!root.isConnected) return;
      onSession(actual?.id || '');
      root.innerHTML = heading + `
        <p role="status">${escape(message)}</p>
        ${actual ? `<p>Caja abierta el ${escape(date(actual.abierta_en))} por ${escape(actual.abierta_por)}.</p>
          <h3>Efectivo esperado</h3>
          <ul>${Object.entries(actual.esperado).map(([code,cents])=>`<li>${escape(code)} ${amount(cents)}</li>`).join('')}</ul>
          <h3>Ingresos registrados</h3>
          ${actual.ingresos.length ? `<ul>${actual.ingresos.map(row=>`<li>${escape(means[row.medio] || row.medio)} · ${escape(row.moneda)} ${amount(row.centavos)}</li>`).join('')}</ul>` : '<p>Todavía no hay ingresos vinculados.</p>'}
          <h3>Egresos de efectivo</h3>
          ${actual.egresos.length ? `<ul>${actual.egresos.map(row=>`<li>${escape(row.concepto)} · ${escape(row.moneda)} ${amount(row.monto_centavos)} · ${escape(row.actor)}</li>`).join('')}</ul>` : '<p>Todavía no hay egresos.</p>'}
          <form data-cash-action="/egreso" class="admin-pasajeros-form"><fieldset class="admin-payment-fields">
            <legend>Registrar egreso</legend>
            <label>Moneda<select name="moneda" required>${Object.keys(actual.esperado).map(code=>`<option>${escape(code)}</option>`).join('')}</select></label>
            <label>Importe<input name="monto" inputmode="decimal" required></label>
            <label>Concepto<input name="concepto" minlength="3" maxlength="200" required></label>
            <div><button type="submit" class="admin-pasajeros-primary">Guardar egreso</button></div>
          </fieldset><p role="alert"></p></form>
          <form data-cash-action="/cerrar" class="admin-pasajeros-form"><fieldset class="admin-payment-fields">
            <legend>Arqueo y cierre</legend>
            <p class="admin-payment-wide">Contá el efectivo físico e ingresá el total por moneda, incluso si es cero. El cierre guarda la diferencia.</p>
            <label class="admin-payment-wide">Efectivo contado, un importe por renglón<textarea name="conteo" rows="3" required placeholder="${escape(Object.keys(actual.esperado).map(code=>code+' 0').join('\n'))}"></textarea></label>
            <div><button type="submit" class="admin-pasajeros-primary">Confirmar cierre</button></div>
          </fieldset><p role="alert"></p></form>` : `<form data-cash-action="/abrir" class="admin-pasajeros-form"><fieldset class="admin-payment-fields">
            <legend>Abrir Caja</legend>
            <label class="admin-payment-wide">Efectivo inicial, un importe por moneda<textarea name="conteo" rows="3" required>ARS 0</textarea></label>
            <p class="admin-payment-wide">Usá el código de tres letras y un importe. Ejemplo: USD 100.</p>
            <div><button type="submit" class="admin-pasajeros-primary">Abrir Caja</button></div>
          </fieldset><p role="alert"></p></form>`}
        <button type="button" class="admin-pasajeros-secondary" data-cash-refresh>Actualizar Caja</button>
        <h3>Últimos cierres</h3>
        ${historial.length ? historial.map(session=>`<details><summary>${escape(date(session.cerrada_en))} · ${escape(session.cerrada_por)}</summary><ul>${Object.entries(session.arqueo.contado).map(([code,counted])=>`<li>${escape(code)} · Esperado ${amount(session.arqueo.esperado[code] || 0)} · Contado ${amount(counted)} · Diferencia ${amount(session.arqueo.diferencia[code])}</li>`).join('')}</ul><h4>Ingresos</h4><ul>${session.arqueo.ingresos.map(row=>`<li>${escape(means[row.medio] || row.medio)} · ${escape(row.moneda)} ${amount(row.centavos)}</li>`).join('') || '<li>Sin ingresos</li>'}</ul><h4>Egresos</h4><ul>${(session.arqueo.egresos || []).map(row=>`<li>${escape(row.concepto)} · ${escape(row.moneda)} ${amount(row.monto_centavos)}</li>`).join('') || '<li>Sin egresos</li>'}</ul></details>`).join('') : '<p>Todavía no hay cierres.</p>'}`;
      root.querySelector('[data-cash-refresh]').onclick = () => { if (!saving) void refresh(); };
      for (const form of root.querySelectorAll('[data-cash-action]')) {
        form.onsubmit = async event => {
          event.preventDefault();
          if (saving) return;
          const action = form.dataset.cashAction;
          const fieldsets = [...root.querySelectorAll('fieldset')];
          const error = form.querySelector('[role=alert]');
          error.textContent = '';
          try {
            let body;
            if (action === '/abrir') body = {id:operationId,inicial:counts(form)};
            if (action === '/cerrar') body = {sesionId:actual.id,contado:counts(form)};
            if (action === '/egreso') {
              body = {id:operationId,sesionId:actual.id,...Object.fromEntries(new FormData(form))};
              body.monto = body.monto.trim().replace(',','.');
            }
            saving = true;
            fieldsets.forEach(fieldset=>{fieldset.disabled=true;});
            await request(action,body);
            operationId = crypto.randomUUID();
            await refresh({ '/abrir':'Caja abierta.', '/egreso':'Egreso guardado.', '/cerrar':'Caja cerrada. Revisá el arqueo en Últimos cierres.' }[action]);
          } catch (failure) {
            error.textContent = failure.message;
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
