// Opcionales de un contrato: listado, quién tomó cuál y catálogo. No registra cobros.
const fullName = row => row.apellido + ', ' + row.nombre;
const HEADERS = ['Contrato individual', 'Apellido y nombre', 'Opcional', 'Monto'];

// Mismas columnas que la pantalla. La última queda en centavos para que cada formato la escriba.
// Sin sumas de plata (perfil Administración) la exportación trae solo el listado.
export function exportTable({filas, totales, total_centavos}) {
  return {columns: HEADERS, rows: [
    ...filas.map(row => [row.contrato_individual || 'Sin número',
      fullName(row) + (row.baja ? ' (baja, no suma)' : ''), row.opcional, row.precio_centavos]),
    ...(total_centavos === undefined ? [] : [
      ...totales.map(total => ['', 'Total', total.opcional, total.total_centavos]),
      ['', 'Total general', '', total_centavos]])
  ]};
}

export async function mount(view, feedback = {}) {
  const {contractId, backHref, request, table, money, esc, show, content} = view;
  const endpoint = '/api/admin/atencion/contratos/' + encodeURIComponent(contractId) + '/opcionales';
  const {contrato, catalogo, filas, totales, total_centavos, pasajeros, puedeEditar, puedeEditarCatalogo, sinTotales} = await request(endpoint);
  const code = contrato.codigo_contrato || 'sin número';
  const status = at => `<p role="status">${feedback.at === at ? esc(feedback.text) : ''}</p>`;
  const rows = filas.map(row => `<tr><td>${esc(row.contrato_individual || 'Sin número')}</td>
    <td>${esc(fullName(row))}${row.baja ? '<small>Baja · no suma</small>' : ''}</td>
    <td>${esc(row.opcional)}${puedeEditar ? `<small><button type="button" class="at-button at-secondary" data-annul="${esc(row.id)}"
      aria-label="Anular ${esc(row.opcional)} de ${esc(fullName(row))}">Anular</button></small>` : ''}</td>
    <td>${money(row.precio_centavos)}</td></tr>`);
  const summary = sinTotales ? totales.map(total => `<tr><td>${esc(total.opcional)}</td><td>${total.cantidad}</td></tr>`)
    : totales.map(total => `<tr><td>${esc(total.opcional)}</td><td>${total.cantidad}</td><td>${money(total.total_centavos)}</td></tr>`)
      .concat(`<tr><td><strong>Total general</strong></td><td></td><td><strong>${money(total_centavos)}</strong></td></tr>`);
  const options = (list, label, selected) => list.map(item =>
    `<option value="${esc(item.id)}" ${item.id === selected ? 'selected' : ''}>${esc(label(item))}</option>`).join('');

  if (!show(`<section class="at-section at-stack" data-extras-print>
      <a class="at-back" href="${esc(backHref)}">Volver al contrato</a>
      <h1>Opcionales · Contrato ${esc(code)}</h1>
      <p>Lo que contrató cada pasajero. No registra cobros: se cobran aparte.</p>
      <div class="at-extras-actions">
        <button type="button" class="at-button at-secondary" data-print>Imprimir</button>
        <button type="button" class="at-button at-secondary" data-excel>Excel</button>
        <button type="button" class="at-button at-secondary" data-csv>CSV</button>
      </div>
      ${status('list')}
      ${rows.length ? table(HEADERS, rows) + '<h2>' + (sinTotales ? 'Cantidades' : 'Totales') + '</h2>' + table(sinTotales ? ['Opcional', 'Pasajeros'] : ['Opcional', 'Pasajeros', 'Total'], summary)
        : '<p>Todavía no hay opcionales contratados.</p>'}
    </section>
    ${puedeEditar ? `<section class="at-section at-stack"><h2>Agregar a un pasajero</h2>
      ${status('take')}
      ${catalogo.length && pasajeros.length ? `<form data-take class="at-search">
        <label>Pasajero<select name="pasajeroId" required><option value="">Elegí un pasajero</option>
          ${options(pasajeros, row => fullName(row) + (row.contrato_individual ? ' · ' + row.contrato_individual : ''))}</select></label>
        <label>Opcional<select name="opcionalId" required><option value="">Elegí un opcional</option>
          ${options(catalogo, item => item.nombre + ' · ' + money(item.precio_centavos), feedback.opcionalId)}</select></label>
        <button type="submit" class="at-button">Agregar</button><p role="alert"></p></form>`
        : `<p>${catalogo.length ? 'El contrato no tiene pasajeros activos.' : (puedeEditarCatalogo ? 'Primero cargá un opcional en el catálogo.' : 'Caja o Total tienen que cargar primero un opcional.')}</p>`}
    </section>
    ` : ''}
    ${puedeEditar || puedeEditarCatalogo ? `<section class="at-section at-stack"><h2>Catálogo del contrato</h2>
      ${status('catalog')}
      ${catalogo.length ? table(puedeEditarCatalogo ? ['Opcional', 'Precio', 'Acciones'] : ['Opcional', 'Precio'], catalogo.map(item => `<tr><td>${esc(item.nombre)}</td>
        <td>${money(item.precio_centavos)}</td>${puedeEditarCatalogo ? `<td><button type="button" class="at-button at-secondary" data-remove="${esc(item.id)}"
          data-name="${esc(item.nombre)}" aria-label="Quitar ${esc(item.nombre)} del catálogo">Quitar</button></td>` : ''}</tr>`)) : '<p>Todavía no hay opcionales cargados.</p>'}
      ${puedeEditarCatalogo ? `<form data-add class="at-search">
        <label>Nombre<input name="nombre" required maxlength="120"></label>
        <label>Precio en pesos<input name="precio" type="number" min="0.01" max="999999999" step="0.01" required></label>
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
      [{nombre: 'Opcionales', columnas: columns, filas: rows.map(row => [...row.slice(0, 3), Number(row[3]) / 100])}]);
  });
  csvButton.onclick = run(csvButton, listMessage, async () => {
    const csv = await import('/assets/js/modules/financial-csv.js');
    const {columns, rows} = exportTable(await request(endpoint + '?exportar=1'));
    csv.downloadCsv('opcionales-' + file + '.csv',
      [columns, ...rows.map(row => [...row.slice(0, 3).map(csv.csvText), csv.csvMoney(row[3])])]);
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
