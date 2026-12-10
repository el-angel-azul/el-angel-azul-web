// Vista «Registro» de Atención: reemplaza el Excel de números de contrato.
// La fecha de cada tramo es «desde»: supuesto a confirmar en la oficina.
const API = '/api/admin/atencion/registro';
const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));
const day = value => value ? String(value).slice(0, 10).split('-').reverse().join('/') : '';
const money = cents => cents == null ? '' : new Intl.NumberFormat('es-AR', {style: 'currency', currency: 'ARS', minimumFractionDigits: 0, maximumFractionDigits: 2}).format(Number(cents) / 100);
const typedAmount = cents => cents == null ? '' : String(Number(cents) / 100).replace('.', ',');

// «1.200.000» y «850.000,50» como se escriben acá. Lo que no se entiende pasa igual y lo rechaza el servidor.
export function amountInput(text) {
  const value = String(text ?? '').trim();
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(value)) return value.replaceAll('.', '').replace(',', '.');
  return /^\d+,\d{1,2}$/.test(value) ? value.replace(',', '.') : value;
}

export function registryCsvRows(rows, {csvText, csvMoney}) {
  const header = ['Número', 'Año', 'Colegio', 'Destino', 'Mes', 'Mes anotado', 'Localidad', 'Vendedor', 'Precio', 'Fecha', 'Contado', 'Contado hasta', 'Escaneado',
    'Tramo 1 desde', 'Tramo 1 monto', 'Tramo 2 desde', 'Tramo 2 monto', 'Tramo 3 desde', 'Tramo 3 monto', 'Precio vigente', 'Observaciones'];
  const amount = cents => cents == null ? '' : csvMoney(cents);
  return [header, ...rows.map(row => {
    const prices = row.precios || {};
    return [csvText(row.numero), row.anio ?? '', csvText(row.colegio), csvText(row.destino), MONTHS[row.mes - 1] || '', csvText(row.mesTexto),
      csvText(row.localidad), csvText(row.vendedor), amount(prices.precioCentavos), day(prices.precioFecha), amount(prices.contadoCentavos),
      day(prices.contadoHasta), row.escaneado ? 'Sí' : 'No',
      ...[0, 1, 2].flatMap(index => [day(prices.tramos?.[index]?.desde), amount(prices.tramos?.[index]?.centavos)]),
      amount(row.vigente?.centavos), csvText(row.observaciones)];
  })];
}

const input = (name, label, value, attributes = '') => `<label>${esc(label)}<input name="${name}" value="${esc(value)}" ${attributes}></label>`;

export async function mountContractRegistry(content, {params, request, show, table, pager, link, active}) {
  const filters = {anio: params.get('anio') || '', q: params.get('q') || ''};
  async function load(message = '') {
    const data = await request(API + '?' + new URLSearchParams({...filters, offset: params.get('offset') || '0'}));
    const rows = data.rows.map((row, index) => `<tr>
      <td>${esc(row.numero) || '—'}<small>${esc(row.anio ?? '')}${row.contratoId ? ' · Contrato del panel' : ''}</small></td>
      <td>${esc(row.colegio) || '—'}<small>${esc(row.localidad)}</small></td>
      <td>${esc(row.destino) || '—'}<small>${esc(MONTHS[row.mes - 1] || row.mesTexto)}</small></td>
      <td>${esc(row.vendedor) || '—'}</td>
      <td>${money(row.precios?.precioCentavos) || '—'}<small>${day(row.precios?.precioFecha)}</small></td>
      <td>${money(row.precios?.contadoCentavos) || '—'}<small>${row.precios?.contadoHasta ? 'Hasta ' + day(row.precios.contadoHasta) : ''}</small></td>
      <td>${row.vigente ? money(row.vigente.centavos) : '—'}<small>${row.vigente ? 'Desde ' + day(row.vigente.desde) : 'Sin precio vigente'}</small></td>
      <td>${row.escaneado ? 'Sí' : 'Falta'}</td>
      <td><button type="button" class="at-button at-secondary" data-edit="${index}" aria-label="Editar ${esc(row.numero)} ${esc(row.colegio)}">Editar</button>
        <button type="button" class="at-button at-secondary" data-prices="${index}" aria-label="Precios de ${esc(row.numero)} ${esc(row.colegio)}">Precios</button></td></tr>`);
    const years = ['', ...new Set([...(filters.anio ? [Number(filters.anio)] : []), ...data.anios])];
    if (!show(`<div class="at-page-head"><div><h1>Registro de contratos</h1><p>Todos los números de contrato, con sus precios de incorporación por fecha.</p></div></div>
      <form class="at-search" data-registry-search><label>Buscar por número, colegio, destino, localidad o vendedor<input type="search" name="q" maxlength="100" value="${esc(filters.q)}"></label>
        <label>Año de viaje<select name="anio">${years.map(year => `<option value="${year}" ${String(year) === filters.anio ? 'selected' : ''}>${year || 'Todos'}</option>`).join('')}</select></label>
        <button type="submit" class="at-button admin-filter-button">Buscar</button></form>
      <p><button type="button" class="at-button" data-new>Agregar fila</button> <button type="button" class="at-button at-secondary" data-export>Exportar CSV</button></p>
      <p role="status" data-status>${esc(message)}</p><div data-editor></div>
      ${rows.length ? table(['Número', 'Colegio', 'Destino y mes', 'Vendedor', 'Precio', 'Contado', 'Vigente hoy', 'Escaneado', 'Acciones'], rows) : '<div class="at-empty"><h2>No encontramos filas</h2><p>Probá con otro año o quitá la búsqueda.</p></div>'}
      ${pager(params, data.siguiente, 50)}`)) return;
    const find = selector => content.querySelector(selector);
    const editor = find('[data-editor]');
    find('[data-registry-search]').onsubmit = event => {
      event.preventDefault();
      location.hash = link('registro', Object.fromEntries(new FormData(event.currentTarget))).split('#')[1];
    };
    find('[data-export]').onclick = async event => {
      const button = event.currentTarget, status = find('[data-status]');
      button.disabled = true;
      status.textContent = '';
      try {
        const [report, csv] = await Promise.all([request(API + '/exportacion?' + new URLSearchParams(filters)), import('./financial-csv.js')]);
        if (active()) csv.downloadCsv(`registro-contratos-${filters.anio || 'todos'}.csv`, registryCsvRows(report.rows, csv));
      } catch (error) {
        if (status.isConnected) status.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    };
    // Un formulario por vez; al guardar se vuelve a consultar la lista.
    function open(markup, trigger, save, message) {
      editor.innerHTML = markup;
      editor.querySelector('[data-cancel]').onclick = () => { editor.replaceChildren(); trigger.focus(); };
      const form = editor.querySelector('form');
      editor.scrollIntoView({block: 'nearest'});
      if (!form) return;
      form.querySelector('input,select,textarea')?.focus();
      form.onsubmit = async event => {
        event.preventDefault();
        const fieldset = form.querySelector('fieldset'), alert = form.querySelector('[role=alert]');
        if (fieldset.disabled) return;
        const values = Object.fromEntries(new FormData(form));
        fieldset.disabled = true;
        alert.textContent = '';
        try {
          await save(values);
          if (active()) await load(message);
        } catch (error) {
          if (alert.isConnected) alert.textContent = error.message;
        } finally {
          fieldset.disabled = false;
        }
      };
    }
    const actions = '<div><button type="submit" class="at-button">Guardar</button> <button type="button" class="at-button at-secondary" data-cancel>Cancelar</button></div>';
    const rowBody = (row, id, values) => ({
      id, revision: row.revision, contratoId: row.contratoId, numero: values.numero || '', anio: Number(values.anio) || null,
      colegio: values.colegio || '', destino: values.destino || '', mes: Number(values.mes) || null, mesTexto: values.mesTexto || '',
      localidad: values.localidad || '', vendedor: values.vendedor || '', observaciones: values.observaciones || '', escaneado: values.escaneado === 'on'
    });
    function editRow(row, trigger) {
      const id = row.id || crypto.randomUUID();
      const identity = row.contratoId
        ? `<p>Contrato ${esc(row.numero) || 'sin número'} · ${esc(row.colegio) || 'sin colegio'} · ${esc(row.destino)} ${esc(row.anio ?? '')}. Estos datos salen del contrato.</p>`
        : `${input('numero', 'Número', row.numero, 'maxlength="40"')}${input('anio', 'Año de viaje', row.anio ?? '', 'type="number" min="2000" max="2100" required')}
          ${input('colegio', 'Colegio', row.colegio, 'maxlength="200" required')}${input('destino', 'Destino', row.destino, 'maxlength="200"')}`;
      open(`<form class="admin-pasajeros-form"><fieldset class="admin-payment-fields"><legend>${row.revision || row.contratoId ? 'Editar fila' : 'Nueva fila'}</legend>
        ${identity}
        <label>Mes de viaje<select name="mes"><option value="">Sin definir</option>${MONTHS.map((month, index) => `<option value="${index + 1}" ${row.mes === index + 1 ? 'selected' : ''}>${month}</option>`).join('')}</select></label>
        ${input('mesTexto', 'Mes como se anotó (por ejemplo SEP/OCT)', row.mesTexto, 'maxlength="60"')}${input('localidad', 'Localidad', row.localidad, 'maxlength="120"')}
        ${input('vendedor', 'Vendedor', row.vendedorCargado, `maxlength="120" placeholder="${esc(row.vendedor)}"`)}
        <label>Observaciones<textarea name="observaciones" maxlength="2000">${esc(row.observaciones)}</textarea></label>
        <label><input type="checkbox" name="escaneado" ${row.escaneadoManual ? 'checked' : ''}> Escaneado</label>
        ${row.escaneado && !row.escaneadoManual ? '<p>Ya tiene el PDF firmado cargado.</p>' : ''}
        ${actions}</fieldset><p role="alert"></p></form>`, trigger,
      values => request(API, rowBody(row, id, values)), 'Fila guardada.');
    }
    async function editPrices(row, trigger) {
      let history = {precios: []};
      try {
        if (row.id) history = await request(`${API}/${row.id}/precios`);
      } catch (error) {
        find('[data-status]').textContent = error.message;
        return;
      }
      if (!active()) return;
      const last = history.precios[0] || {}, tramos = last.tramos || [], draftId = row.id || crypto.randomUUID();
      const title = `Precios de ${esc(row.numero) || 'sin número'} · ${esc(row.colegio)}`;
      const past = history.precios.length ? table(['Versión', 'Precio', 'Contado', 'Tramos', 'Cargó'], history.precios.map(item => `<tr><td>${item.revision}</td>
        <td>${money(item.precioCentavos) || '—'}<small>${day(item.precioFecha)}</small></td>
        <td>${money(item.contadoCentavos) || '—'}<small>${item.contadoHasta ? 'Hasta ' + day(item.contadoHasta) : ''}</small></td>
        <td>${item.tramos.map(tramo => `Desde ${day(tramo.desde)}: ${money(tramo.centavos)}`).join('<br>') || '—'}</td>
        <td>${esc(item.actor)}<small>${new Date(item.creadoEn).toLocaleDateString('es-AR', {timeZone: 'America/Argentina/Cordoba'})}</small></td></tr>`)) : '<p>Todavía no hay precios cargados.</p>';
      if (!data.puedeEditarPrecios) {
        open(`<section class="at-section"><h2>${title}</h2>${past}<p>Solo Administración puede cambiar precios.</p><button type="button" class="at-button at-secondary" data-cancel>Cerrar</button></section>`, trigger);
        return;
      }
      open(`<section class="at-section"><h2>${title}</h2>${past}
        <p>Importes en pesos. Cada monto de incorporación rige desde su fecha hasta que empieza el siguiente. Guardar crea una versión nueva; las anteriores quedan.</p></section>
        <form class="admin-pasajeros-form"><fieldset class="admin-payment-fields"><legend>Cargar precios</legend>
        ${input('precio', 'Precio', typedAmount(last.precioCentavos), 'inputmode="decimal"')}${input('precioFecha', 'Fecha del precio', last.precioFecha || '', 'type="date"')}
        ${input('contado', 'Contado', typedAmount(last.contadoCentavos), 'inputmode="decimal"')}${input('contadoHasta', 'Contado hasta', last.contadoHasta || '', 'type="date"')}
        ${[0, 1, 2].map(index => `${input('desde' + index, `Tramo ${index + 1}: rige desde`, tramos[index]?.desde || '', 'type="date"')}${input('monto' + index, `Tramo ${index + 1}: monto`, typedAmount(tramos[index]?.centavos), 'inputmode="decimal"')}`).join('')}
        ${actions}</fieldset><p role="alert"></p></form>`, trigger, async values => {
        // Un contrato del panel todavía sin fila: se crea antes de guardar su precio.
        if (!row.id) {
          row.revision = (await request(API, rowBody({revision: 0, contratoId: row.contratoId}, draftId, {}))).registro.revision;
          row.id = draftId;
        }
        await request(`${API}/${row.id}/precios`, {
          revision: last.revision || 0, precio: amountInput(values.precio), precioFecha: values.precioFecha,
          contado: amountInput(values.contado), contadoHasta: values.contadoHasta,
          tramos: [0, 1, 2].filter(index => values['desde' + index] || values['monto' + index].trim())
            .map(index => ({desde: values['desde' + index], monto: amountInput(values['monto' + index])}))
        });
      }, 'Precios guardados.');
    }
    find('[data-new]').onclick = event => editRow({id: null, revision: 0, contratoId: null, anio: Number(filters.anio) || null}, event.currentTarget);
    for (const button of content.querySelectorAll('[data-edit]')) button.onclick = () => editRow(data.rows[button.dataset.edit], button);
    for (const button of content.querySelectorAll('[data-prices]')) button.onclick = () => editPrices(data.rows[button.dataset.prices], button);
  }
  await load();
}
