// Opcionales de un contrato: listado, quién tomó cuál, cuánto pagó y catálogo. El cobro está en passenger-extras.js.
const fullName = row => row.apellido + ', ' + row.nombre;
const HEADERS = ['Contrato individual', 'Apellido y nombre', 'Opcional', 'Moneda', 'Precio', 'Total con recargo', 'Pagado', 'Falta pagar'];
const MONEY_FROM = 4;

// Los importes quedan en centavos para que cada formato los escriba. Pesos y dólares tienen su propio total.
// Sin sumas de plata (perfil Administración) la exportación trae solo el listado.
export function exportTable({filas, totales, generales}) {
  return {columns: HEADERS, rows: [
    ...filas.map(row => [row.contrato_individual || 'Sin número',
      fullName(row) + (row.devolucion_a_definir ? ' (baja, devolución a definir)' : row.baja ? ' (baja, no suma)' : ''), row.opcional, row.moneda,
      row.precio_centavos, row.total_centavos, row.pagado_centavos, row.saldo_centavos]),
    ...(generales ? [...totales.map(row => ['Total', row]), ...generales.map(row => ['Total general', row])] : [])
      .map(([title, row]) => ['', title, row.opcional || '', row.moneda, '', row.total_centavos, row.pagado_centavos, row.saldo_centavos])
  ]};
}

export async function mount(view, feedback = {}) {
  const {contractId, backHref, request, table, money, esc, show, content} = view;
  const endpoint = '/api/admin/atencion/contratos/' + encodeURIComponent(contractId) + '/opcionales';
  const {contrato, catalogo, filas, totales, generales, pasajeros, puedeEditar, puedeEditarCatalogo, sinTotales} = await request(endpoint);
  const code = contrato.codigo_contrato || 'sin número';
  const status = at => `<p role="status">${feedback.at === at ? esc(feedback.text) : ''}</p>`;
  const rows = filas.map(row => `<tr><td>${esc(row.contrato_individual || 'Sin número')}</td>
    <td>${esc(fullName(row))}${row.baja ? `<small>Baja · ${row.devolucion_a_definir ? 'devolución a definir' : 'no suma'}</small>` : ''}</td>
    <td>${esc(row.opcional)}</td><td>${money(row.total_centavos, row.moneda)}</td><td>${money(row.pagado_centavos, row.moneda)}</td>
    <td>${money(row.saldo_centavos, row.moneda)}</td>
    <td><button type="button" class="at-button" data-account="${esc(row.pasajero_id)}" aria-label="Ver cuenta de ${esc(fullName(row))}">Ver cuenta</button>
      ${puedeEditar && row.pagado_centavos === '0' ? `<button type="button" class="at-button at-secondary" data-annul="${esc(row.id)}"
      aria-label="Anular ${esc(row.opcional)} de ${esc(fullName(row))}">Anular</button>` : ''}</td></tr>`);
  const sums = (row, title) => `<tr><td>${title}</td><td>${row.cantidad}</td><td>${money(row.total_centavos, row.moneda)}</td>
    <td>${money(row.pagado_centavos, row.moneda)}</td><td>${money(row.saldo_centavos, row.moneda)}</td></tr>`;
  const summary = sinTotales ? totales.map(total => `<tr><td>${esc(total.opcional)}</td><td>${total.cantidad}</td></tr>`)
    : [...totales.map(total => sums(total, esc(total.opcional))),
      ...generales.map(total => sums(total, `<strong>Total general en ${total.moneda === 'ARS' ? 'pesos' : 'dólares'}</strong>`))];
  const options = (list, label, selected) => list.map(item =>
    `<option value="${esc(item.id)}" ${item.id === selected ? 'selected' : ''}>${esc(label(item))}</option>`).join('');

  if (!show(`<section class="at-section at-stack" data-extras-print>
      <a class="at-back" href="${esc(backHref)}">Volver al contrato</a>
      <h1>Opcionales · Contrato ${esc(code)}</h1>
      <p>Lo que contrató cada pasajero. Se cobra aparte de las cuotas del viaje: abrí «Ver cuenta».</p>
      <div class="at-extras-actions">
        <button type="button" class="at-button at-secondary" data-print>Imprimir</button>
        <button type="button" class="at-button at-secondary" data-excel>Excel</button>
        <button type="button" class="at-button at-secondary" data-csv>CSV</button>
      </div>
      ${status('list')}
      ${rows.length ? table([...HEADERS.slice(0, 3), 'Total', 'Pagado', 'Falta pagar', 'Acciones'], rows) + '<h2>' + (sinTotales ? 'Cantidades' : 'Totales') + '</h2>' + table(sinTotales ? ['Opcional', 'Pasajeros'] : ['Opcional', 'Contratados', 'Total', 'Pagado', 'Falta pagar'], summary)
        : '<p>Todavía no hay opcionales contratados.</p>'}
    </section>
    ${puedeEditar ? `<section class="at-section at-stack"><h2>Agregar a un pasajero</h2>
      ${status('take')}
      ${catalogo.length && pasajeros.length ? `<form data-take class="at-search">
        <label>Pasajero<select name="pasajeroId" required><option value="">Elegí un pasajero</option>
          ${options(pasajeros, row => fullName(row) + (row.contrato_individual ? ' · ' + row.contrato_individual : ''))}</select></label>
        <label>Opcional<select name="opcionalId" required><option value="">Elegí un opcional</option>
          ${options(catalogo, item => item.nombre + ' · ' + money(item.precio_centavos, item.moneda), feedback.opcionalId)}</select></label>
        <button type="submit" class="at-button">Agregar</button><p role="alert"></p></form>`
        : `<p>${catalogo.length ? 'El contrato no tiene pasajeros activos.' : (puedeEditarCatalogo ? 'Primero cargá un opcional en el catálogo.' : 'Caja o Total tienen que cargar primero un opcional.')}</p>`}
    </section>
    ` : ''}
    ${puedeEditar || puedeEditarCatalogo ? `<section class="at-section at-stack"><h2>Catálogo del contrato</h2>
      ${status('catalog')}
      ${catalogo.length ? table(puedeEditarCatalogo ? ['Opcional', 'Precio', 'Acciones'] : ['Opcional', 'Precio'], catalogo.map(item => `<tr><td>${esc(item.nombre)}</td>
        <td>${money(item.precio_centavos, item.moneda)}</td>${puedeEditarCatalogo ? `<td><button type="button" class="at-button at-secondary" data-remove="${esc(item.id)}"
          data-name="${esc(item.nombre)}" aria-label="Quitar ${esc(item.nombre)} del catálogo">Quitar</button></td>` : ''}</tr>`)) : '<p>Todavía no hay opcionales cargados.</p>'}
      ${puedeEditarCatalogo ? `<form data-add class="at-search">
        <label>Nombre<input name="nombre" required maxlength="120"></label>
        <label>Moneda<select name="moneda"><option value="ARS">Pesos</option><option value="USD">Dólares</option></select></label>
        <label>Precio<input name="precio" type="number" min="0.01" max="999999999" step="0.01" required></label>
        <button type="submit" class="at-button">Cargar opcional</button><p role="alert"></p></form>`
        : '<p>Los precios los cargan Caja y Total.</p>'}
    </section>` : ''}`)) return;

  // En celular el listado pasa a tarjetas (responsive-tables.js) para que no se corte el monto.
  content.querySelector('[data-extras-print] .at-table-scroll')?.classList.add('at-extras-list');
  const reload = next => mount(view, next);
  const listMessage = content.querySelector('[data-extras-print] [role=status]');
  const run = (button, message, work) => async () => {
    button.disabled = true;
    message.textContent = '';
    try { await work(); } catch (error) { message.textContent = error.message || 'No pudimos completar la operación.'; }
    finally { button.disabled = false; }
  };

  content.querySelector('[data-print]').onclick = () => window.print();
  const excelButton = content.querySelector('[data-excel]'), csvButton = content.querySelector('[data-csv]');
  const file = String(contrato.codigo_contrato || 'contrato').replace(/[^\w-]+/g, '-');
  excelButton.onclick = run(excelButton, listMessage, async () => {
    const excel = await import('/assets/js/modules/report-export.js');
    await excel.requireReportExcel();
    const report = await request(endpoint + '?exportar=1');
    const {columns, rows} = exportTable(report);
    excel.downloadReport('opcionales_' + file, {titulo: 'Opcionales del contrato ' + code, corte: report.corte, filtros: []},
      [{nombre: 'Opcionales', columnas: columns, filas: rows.map(row => row.map((value, index) => index < MONEY_FROM || value === '' ? value : Number(value) / 100))}]);
  });
  csvButton.onclick = run(csvButton, listMessage, async () => {
    const csv = await import('/assets/js/modules/financial-csv.js');
    const {columns, rows} = exportTable(await request(endpoint + '?exportar=1'));
    csv.downloadCsv('opcionales-' + file + '.csv',
      [columns, ...rows.map(row => row.map((value, index) => index < MONEY_FROM || value === '' ? csv.csvText(value) : csv.csvMoney(value)))]);
  });

  for (const button of content.querySelectorAll('[data-account]')) button.onclick = run(button, listMessage, async () => {
    const row = filas.find(item => item.pasajero_id === button.dataset.account);
    const {mountPassengerExtras} = await import('/assets/js/modules/passenger-extras.js?v=20261223-1');
    if (!show(`<button type="button" class="at-button at-secondary" data-back>Volver al listado</button>
      <h1>${esc(fullName(row))} · Contrato ${esc(row.contrato_individual || code)}</h1><div data-account-root></div>`)) return;
    content.querySelector('[data-back]').onclick = () => reload();
    await mountPassengerExtras(content.querySelector('[data-account-root]'), {passengerId: row.pasajero_id, request, money, esc});
  });
  for (const button of content.querySelectorAll('[data-annul]')) button.onclick = run(button, listMessage, async () => {
    const motivo = window.prompt('Motivo de la anulación:');
    if (motivo === null) return;
    await request(endpoint + '/anular', {id: button.dataset.annul, motivo});
    await reload({at: 'list', text: 'Opcional anulado.'});
  });
  for (const button of content.querySelectorAll('[data-remove]')) {
    const message = button.closest('section').querySelector('[role=status]');
    button.onclick = run(button, message, async () => {
      if (!window.confirm(`¿Quitar ${button.dataset.name} del catálogo? Lo ya contratado se conserva.`)) return;
      await request(endpoint + '/desactivar', {opcionalId: button.dataset.remove});
      await reload({at: 'catalog', text: 'Opcional quitado del catálogo.'});
    });
  }

  // El mismo intento conserva su id: si se corta la conexión, reintentar no duplica.
  let attempt = {};
  for (const form of content.querySelectorAll('form')) form.onsubmit = event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    run(form.querySelector('button'), form.querySelector('[role=alert]'), async () => {
      if (form.hasAttribute('data-add')) {
        await request(endpoint, values);
        return reload({at: 'catalog', text: 'Opcional cargado.'});
      }
      const key = values.pasajeroId + values.opcionalId;
      if (attempt.key !== key) attempt = {key, id: crypto.randomUUID()};
      await request(endpoint + '/contratar', {id: attempt.id, ...values});
      await reload({at: 'take', text: 'Opcional agregado.', opcionalId: values.opcionalId});
    })();
  };
}
