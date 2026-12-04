// Exportación a Excel de los reportes del panel. Usa la biblioteca XLSX que ya carga cada
// página del panel. La primera hoja deja a la vista la fecha de corte y los filtros aplicados.
const zone = 'America/Argentina/Cordoba';
const moment = value => new Date(value).toLocaleString('es-AR', {timeZone:zone, dateStyle:'short', timeStyle:'short', hourCycle:'h23'});

export const cutoffText = value => 'Datos al ' + moment(value);

export function downloadReport(file, {titulo, corte, filtros}, hojas) {
  if (typeof XLSX === 'undefined') throw new Error('No se pudo cargar la herramienta de Excel. Revisá tu conexión y recargá la página para volver a exportar.');
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Reporte', titulo], ['Fecha de corte', moment(corte)], ...filtros]), 'Filtros');
  for (const {nombre, columnas, filas} of hojas) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([columnas, ...filas]), nombre);
  XLSX.writeFile(book, `EAA_${file}_${new Date(corte).toLocaleDateString('sv-SE', {timeZone:zone})}.xlsx`);
}

export const tooLarge = 'El reporte tiene demasiadas filas para exportarlo completo. Acotá los filtros y volvé a exportar.';
