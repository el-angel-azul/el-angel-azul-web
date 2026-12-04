// Vistas de consulta del Turismo Tradicional. Leen /api/admin/turismo/resumen, que deriva
// todo de los paquetes activos del catálogo y sus reservas; acá no se calcula nada nuevo.
import {cutoffText, downloadReport} from './report-export.js?v=1';
const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const availability = {a_confirmar:'Por confirmar', disponible:'Disponible', sin_cupo:'Sin cupo'};
const date = value => value ? value.split('-').reverse().join('/') : 'Por confirmar';
const undefinedCount = value => value === null ? 'Sin definir' : String(value);

function table(caption, headers, rows) {
  return `<div class="at-table-scroll" tabindex="0" role="region" aria-label="${esc(caption)}">
    <table><caption>${esc(caption)}</caption>
    <thead><tr>${headers.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(cells => `<tr>${cells.map(cell => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

const views = {
  resumen: {
    title: 'Dashboard general',
    intro: 'Paquetes activos, salidas y reservas del Turismo Tradicional. Los cobros se consultan en Caja.',
    render: ({totales}) => `<div class="admin-settings-grid">
      <article><small>Paquetes activos</small><strong>${totales.paquetes}</strong><a href="#/admin/turismo?vista=disponibilidad">Ver disponibilidad</a></article>
      <article><small>Próximas salidas</small><strong>${totales.proximas_salidas}</strong><a href="#/admin/turismo?vista=salidas">Ver salidas</a></article>
      <article><small>Consultas nuevas</small><strong>${totales.consultas_nuevas}</strong><a href="#/admin/turismo?vista=consultas&amp;estado=nueva">Ver consultas</a></article>
      <article><small>Reservas pendientes</small><strong>${totales.reservas_pendientes}</strong><a href="#/admin/turismo?vista=reservas&amp;estado=pendiente">Ver reservas</a></article>
      <article><small>Plazas confirmadas</small><strong>${totales.plazas_confirmadas}</strong><a href="#/admin/turismo?vista=informe-reservas">Ver reporte</a></article>
      <article><small>Paquetes sin cupo definido</small><strong>${totales.paquetes_sin_cupo_definido}</strong><a href="#/admin/turismo">Abrir catálogo</a></article>
    </div>`
  },
  destinos: {
    title: 'Destinos',
    intro: 'Paquetes activos y plazas reservadas agrupados por destino.',
    empty: 'No hay paquetes activos.',
    render: ({destinos}) => destinos.length && table('Destinos con paquetes activos',
      ['Destino','Paquetes','Plazas confirmadas','Plazas pendientes'],
      destinos.map(row => [row.destino,row.paquetes,row.confirmadas,row.pendientes]))
  },
  disponibilidad: {
    title: 'Disponibilidad',
    intro: 'Las reservas pendientes no ocupan cupo hasta confirmarse. El cupo se edita en el catálogo.',
    empty: 'No hay paquetes activos.',
    render: ({paquetes}) => paquetes.length && table('Disponibilidad por paquete',
      ['Paquete','Destino','Estado','Cupo','Confirmadas','Pendientes','Libres'],
      paquetes.map(row => [row.titulo,row.destino,availability[row.disponibilidad] || 'Por confirmar',
        undefinedCount(row.cupos),row.confirmadas,row.pendientes,undefinedCount(row.libres)]))
  },
  salidas: {
    title: 'Próximas salidas',
    intro: 'Paquetes activos con fecha de salida desde hoy.',
    empty: 'No hay paquetes activos con salida próxima.',
    render: ({paquetes}) => {
      const rows = paquetes.filter(row => row.proxima);
      return rows.length && table('Próximas salidas del Turismo Tradicional',
        ['Paquete','Destino','Salida','Regreso','Plazas libres'],
        rows.map(row => [row.titulo,row.destino,date(row.fecha_salida),date(row.fecha_regreso),undefinedCount(row.libres)]));
    }
  },
  'informe-reservas': {
    title: 'Reservas',
    intro: 'Plazas reservadas por paquete activo. Las canceladas no se cuentan.',
    empty: 'No hay paquetes activos.',
    exportable: true,
    render: ({paquetes}) => paquetes.length && `${table('Plazas reservadas por paquete',
      ['Paquete','Destino','Confirmadas','Pendientes'],
      paquetes.map(row => [row.titulo,row.destino,row.confirmadas,row.pendientes]))}
      <p><a href="#/admin/turismo?vista=reservas">Ver el detalle de reservas</a></p>`
  }
};

export const overviewViews = Object.keys(views);

// Exporta lo vigente al momento del clic; el servidor registra la exportación en la auditoría.
function bindExport(button) {
  const message = button.nextElementSibling;
  button.onclick = async () => {
    button.disabled = true;
    message.textContent = '';
    try {
      const response = await fetch('/api/admin/turismo/resumen?exportar=1', {cache:'no-store'});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No pudimos preparar la exportación.');
      downloadReport('reservas_turismo', {titulo:'Reservas de Turismo Tradicional', corte:data.corte,
        filtros:[['Alcance','Paquetes activos; las reservas canceladas no se cuentan']]}, [
        {nombre:'Paquetes', columnas:['Paquete','Destino','Salida','Cupo','Confirmadas','Pendientes','Libres'],
          filas:data.paquetes.map(row => [row.titulo,row.destino,date(row.fecha_salida),row.cupos ?? 'Sin definir',row.confirmadas,row.pendientes,row.libres ?? 'Sin definir'])},
        {nombre:'Destinos', columnas:['Destino','Paquetes','Confirmadas','Pendientes'],
          filas:data.destinos.map(row => [row.destino,row.paquetes,row.confirmadas,row.pendientes])}]);
    } catch (error) { message.textContent = error.message; }
    finally { button.disabled = false; }
  };
}

export async function mountTourismOverview(root, view) {
  const config = views[view];
  const heading = `<header class="at-page-head"><div><h1>${config.title}</h1><p>${config.intro}</p></div></header>`;
  root.innerHTML = heading + '<p role="status">Consultando Turismo Tradicional…</p>';
  try {
    const response = await fetch('/api/admin/turismo/resumen', {cache:'no-store'});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'No pudimos consultar el resumen.');
    if (!root.isConnected) return;
    const exportBar = config.exportable ? `<div class="admin-report-export"><p>${esc(cutoffText(data.corte))}</p>
      <button type="button" class="admin-secondary-action" data-report-export>Exportar a Excel</button><p role="alert"></p></div>` : '';
    root.innerHTML = heading + exportBar + (config.render(data) || `<div class="at-empty"><p>${config.empty}</p></div>`);
    if (config.exportable) bindExport(root.querySelector('[data-report-export]'));
  } catch (error) {
    if (!root.isConnected) return;
    root.innerHTML = heading + '<p role="alert"></p>';
    root.querySelector('[role=alert]').textContent = error.message;
  }
}
