// Opcionales de un pasajero: qué debe por cada uno, cobrarlo y armar su financiación. Va aparte de las cuotas del viaje.
// La usan Caja, la ficha del pasajero en Atención y el listado de opcionales del contrato.
const MEDIOS = {efectivo: 'Efectivo', transferencia: 'Transferencia', tarjeta: 'Tarjeta', mercado_pago: 'Mercado Pago', qr: 'QR de otro proveedor', otro: 'Otro'};
const MONEDAS = {ARS: 'pesos', USD: 'dólares'};
const day = value => value ? value.split('-').reverse().join('/') : 'Sin fecha';
const today = () => new Intl.DateTimeFormat('sv-SE', {timeZone: 'America/Argentina/Cordoba', dateStyle: 'short'}).format(new Date());
const decimal = cents => { const text = String(cents).padStart(3, '0'); return text.slice(0, -2) + ',' + text.slice(-2); };
// Un importe que no se entiende viaja como se escribió: el servidor lo rechaza con su mensaje.
const amount = value => window.ElAngelAzulPayments.amountText(value) ?? String(value).trim();
export const toCents = value => /^\d{1,9}(\.\d{1,2})?$/.test(value)
  ? BigInt(value.split('.')[0]) * 100n + BigInt((value.split('.')[1] || '').padEnd(2, '0')) : null;

// Reparte en partes iguales y deja los centavos sobrantes en la última: la suma da siempre el total exacto.
export function splitSchedule(total, count, first) {
  const share = total / BigInt(count), [year, month, date] = first.split('-').map(Number);
  return Array.from({length: count}, (_, index) => {
    const last = new Date(Date.UTC(year, month + index, 0)).getUTCDate();
    return {vencimiento: new Date(Date.UTC(year, month - 1 + index, Math.min(date, last))).toISOString().slice(0, 10),
      importe: index === count - 1 ? total - share * BigInt(count - 1) : share};
  });
}

export async function mountPassengerExtras(root, {passengerId, request, money, esc, onCollected}, notice = {}) {
  if (!root) return;
  const endpoint = '/api/admin/atencion/pasajeros/' + encodeURIComponent(passengerId);
  let data;
  try { data = await request(endpoint + '/opcionales'); }
  catch (error) {
    // El perfil Caja sin administración no trabaja con opcionales.
    if (error.status !== 403 && root.isConnected) {
      root.innerHTML = '<p role="alert"></p>';
      root.firstChild.textContent = (notice.text ? notice.text + ' ' : '') + 'No pudimos consultar los opcionales: ' + error.message;
    }
    return;
  }
  if (!root.isConnected) return;
  const {opcionales, pasajero, puedeCobrar, puedeFinanciar, devolucionADefinir} = data;
  if (!opcionales.length) { root.innerHTML = ''; return; }
  const table = (headers, rows) => `<div class="at-table-scroll" tabindex="0" role="region" aria-label="${esc(headers[0])}"><table>
    <thead><tr>${headers.map(text => `<th scope="col">${text}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  const states = {pagada: 'Pagada', vencida: 'Vencida', pendiente: 'Pendiente', cancelada: 'Sin cobrar por la baja'};

  const collectForm = row => {
    const due = row.cuotas.find(item => item.pendiente_centavos !== '0');
    return `<details data-extra-action><summary class="at-button">Cobrar</summary>
      <form data-collect-extra="${esc(row.id)}" class="admin-pasajeros-form"><fieldset class="admin-payment-fields"><legend>Cobrar ${esc(row.nombre)}</legend>
      ${row.moneda === 'ARS' ? `<label>Moneda que recibís<select name="moneda"><option value="ARS">Pesos</option><option value="USD">Dólares</option></select></label>`
        : `<input type="hidden" name="moneda" value="${esc(row.moneda)}">`}
      <label>${row.moneda === 'ARS' ? 'Importe recibido' : 'Importe en dólares'}<input name="monto" inputmode="decimal" required value="${decimal(due.pendiente_centavos)}"></label>
      <label>Medio<select name="medio">${Object.entries(MEDIOS).map(([key, text]) => `<option value="${key}">${text}</option>`).join('')}</select></label>
      <label>Fecha<input type="date" name="fecha" value="${today()}" required></label>
      <label data-foreign-field hidden>Cotización acordada en pesos<input name="cotizacion" inputmode="decimal" disabled></label>
      <label data-foreign-field hidden><input type="checkbox" name="cotizacionConfirmada" disabled> Confirmo la cotización acordada con el dueño.</label>
      <p class="admin-payment-wide" data-foreign-preview aria-live="polite" hidden></p>
      <label>Referencia (opcional)<input name="referencia" maxlength="120"></label>
      <div><button type="submit" class="admin-pasajeros-primary">Registrar cobro</button></div></fieldset><p role="alert"></p></form></details>`;
  };
  const financeForm = row => `<details data-extra-action><summary class="at-button at-secondary">${row.revision ? 'Cambiar financiación' : 'Armar financiación'}</summary>
      <form data-finance-extra="${esc(row.id)}" class="admin-pasajeros-form"><fieldset class="admin-payment-fields"><legend>Financiar ${esc(row.nombre)}</legend>
      <label>Recargo total en ${MONEDAS[row.moneda]}<input name="recargo" inputmode="decimal" required value="${decimal(row.recargo_centavos)}"></label>
      <label>Cantidad de cuotas<input name="cantidad" type="number" min="1" max="24" step="1" required value="${Math.max(1, row.revision ? row.cuotas.filter(item => item.pendiente_centavos !== '0').length : 1)}"></label>
      <label>Primer vencimiento<input name="primero" type="date" required value="${row.cuotas.find(item => item.pendiente_centavos !== '0')?.vencimiento || today()}"></label>
      <div class="admin-payment-wide" data-schedule></div>
      <p class="admin-payment-wide" data-schedule-total aria-live="polite"></p>
      <div><button type="submit" class="admin-pasajeros-primary">Guardar financiación</button></div></fieldset><p role="alert"></p></form></details>`;

  root.innerHTML = `<section class="at-section at-stack" data-passenger-extras><h2>Opcionales</h2>
    <p>Se pagan aparte de las cuotas del viaje.</p>
    ${devolucionADefinir ? `<p class="at-notice"><strong>Devolución a definir.</strong> El pasajero está dado de baja y tiene opcionales pagados: ${
      opcionales.filter(row => row.pagado_centavos !== '0').map(row => esc(row.nombre) + ' ' + money(row.pagado_centavos, row.moneda)).join(', ')}. Los cobros quedan registrados.</p>` : ''}
    <p role="status">${esc(notice.text || '')}${notice.receipt ? ` <a href="${endpoint}/pagos/${encodeURIComponent(notice.receipt)}/comprobante.pdf">Descargar comprobante</a>` : ''}</p>
    ${opcionales.map(row => {
      const open = !pasajero.baja && row.saldo_centavos !== '0';
      return `<article class="at-stack" data-extra="${esc(row.id)}"><h3>${esc(row.nombre)}</h3>
        <p>${pasajero.baja ? 'Dado de baja' : open ? `Falta pagar: <strong>${money(row.saldo_centavos, row.moneda)}</strong>` : '<strong>Pagado</strong>'}
          · Pagó ${money(row.pagado_centavos, row.moneda)} de ${money(row.total_centavos, row.moneda)}${row.recargo_centavos === '0' ? '' : ` (precio ${money(row.precio_centavos, row.moneda)} + recargo ${money(row.recargo_centavos, row.moneda)})`}</p>
        ${row.revision ? table(['Cuota', 'Vence', 'Importe', 'Falta', 'Estado'], row.cuotas.map(item => `<tr><th scope="row">${item.numero}</th><td>${day(item.vencimiento)}</td>
          <td>${money(item.importe_centavos, row.moneda)}</td><td>${money(item.pendiente_centavos, row.moneda)}</td><td>${states[item.estado]}</td></tr>`)) : ''}
        ${row.pagos.length ? `<ul>${row.pagos.map(item => `<li>${day(item.fecha)} · ${money(item.recibido_centavos ?? item.monto_centavos, item.moneda_recibida || item.moneda)} · ${esc(MEDIOS[item.medio] || item.medio)}
          · ${item.estado === 'confirmado' ? 'Confirmado' : 'Anulado'} · <a href="${endpoint}/pagos/${encodeURIComponent(item.id)}/comprobante.pdf">Comprobante</a></li>`).join('')}</ul>` : ''}
        ${open && (puedeCobrar || puedeFinanciar) ? `<div class="at-extras-actions">${puedeCobrar ? collectForm(row) : ''}${puedeFinanciar ? financeForm(row) : ''}</div>` : ''}
      </article>`;
    }).join('')}</section>`;

  const reload = next => mountPassengerExtras(root, {passengerId, request, money, esc, onCollected}, next);
  // El identificador se fija al abrir el formulario: reintentar el mismo envío no duplica.
  const bind = (form, save) => {
    const id = crypto.randomUUID(), fields = form.querySelector('fieldset'), message = form.querySelector('[role=alert]');
    form.onsubmit = async event => {
      event.preventDefault();
      if (fields.disabled) return;
      const values = Object.fromEntries(new FormData(form));
      fields.disabled = true;
      message.textContent = '';
      let locked = false;
      try { locked = await save(id, values) === false; }
      catch (error) { message.textContent = error.message; }
      finally { fields.disabled = locked; }
    };
  };

  if (puedeCobrar) {
    const {bindForeignAmount} = await import('/assets/js/modules/cash-register.js?v=20261223-ronda1-integrada');
    for (const form of root.querySelectorAll('[data-collect-extra]')) {
      bindForeignAmount(form, amount);
      bind(form, async (id, values) => {
        const {pago} = await request(endpoint + '/opcionales/cobrar', {...values, id, opcionalId: form.dataset.collectExtra,
          monto: amount(values.monto), cotizacion: values.cotizacion?.trim().replace(',', '.'), cotizacionConfirmada: values.cotizacionConfirmada === 'on'});
        return (onCollected ? onCollected(pago, form) : reload({text: 'Cobro registrado.', receipt: pago.id}));
      });
    }
  }
  for (const form of root.querySelectorAll('[data-finance-extra]')) {
    const row = opcionales.find(item => item.id === form.dataset.financeExtra);
    const {recargo, cantidad, primero} = form.elements, schedule = form.querySelector('[data-schedule]');
    const missing = () => {
      const surcharge = toCents(amount(recargo.value));
      return surcharge === null ? null : BigInt(row.precio_centavos) + surcharge - BigInt(row.pagado_centavos);
    };
    const total = () => {
      const goal = missing(), parts = [...schedule.querySelectorAll('[data-amount]')].map(input => toCents(amount(input.value)));
      const sum = parts.reduce((result, part) => result + (part ?? 0n), 0n);
      form.querySelector('[data-schedule-total]').textContent = goal === null ? 'Revisá el recargo.'
        : `Falta pagar con recargo: ${money(goal, row.moneda)}. ` + (sum === goal ? 'Las cuotas suman exacto.'
          : `Las cuotas ${sum < goal ? 'quedan cortas por ' + money(goal - sum, row.moneda) : 'se pasan por ' + money(sum - goal, row.moneda)}.`);
    };
    const build = () => {
      const goal = missing(), count = Number(cantidad.value);
      if (goal > 0n && Number.isInteger(count) && count >= 1 && count <= 24 && primero.value) {
        schedule.innerHTML = splitSchedule(goal, count, primero.value).map((item, index) => `<div class="at-extras-actions">
          <label>Vence la cuota ${index + 1}<input type="date" data-due value="${item.vencimiento}" required></label>
          <label>Importe de la cuota ${index + 1}<input inputmode="decimal" data-amount value="${decimal(item.importe)}" required></label></div>`).join('');
      }
      total();
    };
    for (const input of [recargo, cantidad, primero]) input.addEventListener('input', build);
    schedule.addEventListener('input', total);
    build();
    bind(form, async id => {
      const amounts = [...schedule.querySelectorAll('[data-amount]')];
      await request(endpoint + '/opcionales/financiar', {id, opcionalId: row.id, revision: row.revision, recargo: amount(recargo.value),
        cuotas: [...schedule.querySelectorAll('[data-due]')].map((input, index) => ({vencimiento: input.value, monto: amount(amounts[index].value)}))});
      await reload({text: 'Financiación guardada.'});
    });
  }
}
