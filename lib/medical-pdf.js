// lib/medical-pdf.js
// PDF imprimible de la ficha médica: una primera página con lo que hay que saber de un vistazo
// (alergias, medicación, condiciones, grupo sanguíneo y contacto de emergencia) y el detalle completo,
// con espacio para la firma del responsable. Se genera en el servidor a partir de lo guardado.
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const { textoSeguro } = require('./ficha-pdf');
const V = require('../assets/js/modules/medical-validation.js');

const A4 = { ancho: 595.28, alto: 841.89 };
const MARGEN = 40;
const ANCHO_UTIL = A4.ancho - MARGEN * 2;
const AZUL = rgb(0x08 / 255, 0x3b / 255, 0x7a / 255);
const CELESTE = rgb(0xea / 255, 0xf2 / 255, 0xfb / 255);
const GRIS = rgb(0x52 / 255, 0x65 / 255, 0x75 / 255);
const NEGRO = rgb(0.09, 0.14, 0.2);
const ROJO = rgb(0.64, 0.12, 0.17);
const ROJO_SUAVE = rgb(1, 0.95, 0.95);
const LINEA = rgb(0.78, 0.84, 0.9);

const SI_NO = (fila) => (fila?.tiene ? `SÍ - ${fila.detalle}` : 'No');
const fechaHora = (valor) => {
  const fecha = valor ? new Date(valor) : null;
  return fecha && !Number.isNaN(fecha.getTime()) ? fecha.toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'short' }) : '';
};
const fechaCorta = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };

function nombreArchivoPdf(pasajero) {
  const base = `ficha medica ${pasajero.apellido || ''} ${pasajero.nombre || ''} ${pasajero.numero_documento || ''}`
    .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  return `${base}.pdf`;
}

async function generarPdfFichaMedica({ pasajero, ficha }) {
  const doc = await PDFDocument.create();
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold);
  const datos = ficha.datos;
  const paginas = [];
  let pagina, y;

  const nuevaPagina = () => {
    pagina = doc.addPage([A4.ancho, A4.alto]);
    paginas.push(pagina);
    pagina.drawRectangle({ x: 0, y: A4.alto - 46, width: A4.ancho, height: 46, color: AZUL });
    pagina.drawText('EL ÁNGEL AZUL', { x: MARGEN, y: A4.alto - 29, size: 13, font: negrita, color: rgb(1, 1, 1) });
    pagina.drawText('FICHA MÉDICA DEL PASAJERO', { x: A4.ancho - MARGEN - negrita.widthOfTextAtSize('FICHA MÉDICA DEL PASAJERO', 11), y: A4.alto - 28, size: 11, font: negrita, color: rgb(1, 1, 1) });
    y = A4.alto - 46 - 22;
  };
  const asegurar = (alto) => { if (y - alto < MARGEN + 24) nuevaPagina(); };

  // Parte el texto en renglones que entren en `ancho`.
  const renglones = (texto, fuente, tamanio, ancho) => {
    const limpio = textoSeguro(texto);
    if (!limpio) return [''];
    const salida = [];
    let actual = '';
    for (const palabra of limpio.split(' ')) {
      let candidata = actual ? `${actual} ${palabra}` : palabra;
      if (fuente.widthOfTextAtSize(candidata, tamanio) <= ancho) { actual = candidata; continue; }
      if (actual) salida.push(actual);
      actual = palabra;
      while (fuente.widthOfTextAtSize(actual, tamanio) > ancho) { // palabra más larga que el renglón
        let corte = actual.length - 1;
        while (corte > 1 && fuente.widthOfTextAtSize(actual.slice(0, corte), tamanio) > ancho) corte -= 1;
        salida.push(actual.slice(0, corte));
        actual = actual.slice(corte);
      }
    }
    if (actual) salida.push(actual);
    return salida;
  };

  const seccion = (titulo) => {
    asegurar(40);
    y -= 4;
    pagina.drawRectangle({ x: MARGEN, y: y - 17, width: ANCHO_UTIL, height: 19, color: CELESTE });
    pagina.drawText(textoSeguro(titulo).toUpperCase(), { x: MARGEN + 8, y: y - 11, size: 9.5, font: negrita, color: AZUL });
    y -= 24;
  };

  const fila = (etiqueta, valor, { resaltar = false } = {}) => {
    const colEtiqueta = 150, colValor = ANCHO_UTIL - colEtiqueta - 8;
    const lineasEtiqueta = renglones(etiqueta, negrita, 9, colEtiqueta);
    const lineasValor = renglones(valor || '-', resaltar ? negrita : normal, 10, colValor);
    const alto = Math.max(lineasEtiqueta.length, lineasValor.length) * 12 + 4;
    asegurar(alto);
    lineasEtiqueta.forEach((linea, i) => pagina.drawText(linea, { x: MARGEN + 4, y: y - 10 - i * 12, size: 9, font: negrita, color: GRIS }));
    lineasValor.forEach((linea, i) => pagina.drawText(linea, { x: MARGEN + colEtiqueta + 8, y: y - 10 - i * 12, size: 10, font: resaltar ? negrita : normal, color: resaltar ? ROJO : NEGRO }));
    y -= alto;
    pagina.drawLine({ start: { x: MARGEN, y: y + 1 }, end: { x: MARGEN + ANCHO_UTIL, y: y + 1 }, thickness: 0.4, color: LINEA });
  };

  nuevaPagina();

  // Datos del pasajero.
  const nombre = [pasajero.apellido, pasajero.nombre].filter(Boolean).join(', ');
  pagina.drawText(textoSeguro(nombre).toUpperCase(), { x: MARGEN, y: y - 4, size: 16, font: negrita, color: NEGRO });
  y -= 22;
  const detalle = [`${pasajero.tipo_documento || 'DNI'} ${pasajero.numero_documento || ''}`, pasajero.nacimiento ? `Nac. ${fechaCorta(pasajero.nacimiento)}` : '', [pasajero.colegio, [pasajero.curso, pasajero.division].filter(Boolean).join(' ')].filter(Boolean).join(' · '), pasajero.viaje, pasajero.codigo_contrato ? `Contrato ${pasajero.codigo_contrato}` : ''].filter(Boolean).join('  |  ');
  for (const linea of renglones(detalle, normal, 9.5, ANCHO_UTIL)) { pagina.drawText(linea, { x: MARGEN, y: y - 2, size: 9.5, font: normal, color: GRIS }); y -= 13; }
  y -= 6;

  // Resumen de un vistazo: lo que importa ante una urgencia.
  const alergia = datos.alergias.tiene;
  const resumen = [
    ['Grupo sanguíneo', datos.grupoSanguineo, false],
    ['ALERGIAS', alergia ? datos.alergias.detalle : 'Ninguna declarada', alergia],
    ['Medicación habitual', datos.medicacion.tiene ? datos.medicacion.detalle : 'Ninguna', datos.medicacion.tiene],
    ['Condiciones', [...datos.condiciones.filter((c) => c !== 'otra').map((c) => V.CONDICIONES[c]), datos.condiciones.includes('otra') ? datos.condicionesOtra : ''].filter(Boolean).join(', ') || 'Ninguna declarada', datos.condiciones.length > 0],
    ['Emergencia', `${datos.contactos[0].nombre} (${datos.contactos[0].parentesco}) - ${datos.contactos[0].telefono}`, false]
  ];
  const altos = resumen.map(([etiqueta, valor]) => renglones(valor, negrita, 10.5, ANCHO_UTIL - 150).length * 12.5 + 5);
  const altoCaja = altos.reduce((a, b) => a + b, 0) + 28;
  asegurar(altoCaja + 6);
  pagina.drawRectangle({ x: MARGEN, y: y - altoCaja, width: ANCHO_UTIL, height: altoCaja, color: ROJO_SUAVE, borderColor: ROJO, borderWidth: 1.2 });
  pagina.drawText('RESUMEN PARA UNA URGENCIA', { x: MARGEN + 10, y: y - 16, size: 10, font: negrita, color: ROJO });
  let yCaja = y - 32;
  resumen.forEach(([etiqueta, valor, alerta], i) => {
    pagina.drawText(textoSeguro(etiqueta), { x: MARGEN + 10, y: yCaja, size: 9.5, font: negrita, color: GRIS });
    renglones(valor, negrita, 10.5, ANCHO_UTIL - 150).forEach((linea, j) => pagina.drawText(linea, { x: MARGEN + 140, y: yCaja - j * 12.5, size: 10.5, font: negrita, color: alerta ? ROJO : NEGRO }));
    yCaja -= altos[i];
  });
  y -= altoCaja + 8;

  seccion('Datos de salud');
  fila('Cobertura médica', datos.cobertura.tipo === 'sin_cobertura' ? V.COBERTURAS.sin_cobertura : `${V.COBERTURAS[datos.cobertura.tipo]}: ${datos.cobertura.nombre} - Afiliado ${datos.cobertura.afiliado}`);
  fila('Vacuna antitetánica al día', V.VACUNA[datos.vacunaAntitetanica]);

  seccion('Antecedentes');
  for (const clave of Object.keys(V.PREGUNTAS)) fila(V.PREGUNTAS[clave].replace(/^¿|\?$/g, ''), SI_NO(datos[clave]), { resaltar: datos[clave].tiene });
  fila('Condiciones', datos.condiciones.length ? datos.condiciones.map((c) => (c === 'otra' ? `Otra: ${datos.condicionesOtra}` : V.CONDICIONES[c])).join(', ') : 'Ninguna declarada', { resaltar: datos.condiciones.length > 0 });

  seccion('En caso de emergencia');
  datos.contactos.forEach((c, i) => fila(i === 0 ? 'Contacto principal' : 'Segundo contacto', `${c.nombre} (${c.parentesco}) - Tel. ${c.telefono}`));
  if (datos.medico.nombre || datos.medico.telefono) fila('Médico de cabecera', [datos.medico.nombre, datos.medico.telefono && `Tel. ${datos.medico.telefono}`].filter(Boolean).join(' - '));

  if (datos.necesidadesEspeciales || datos.observaciones) {
    seccion('Otros datos');
    if (datos.necesidadesEspeciales) fila('Necesidades especiales', datos.necesidadesEspeciales);
    if (datos.observaciones) fila('Observaciones', datos.observaciones);
  }

  seccion('Autorizaciones y consentimiento');
  fila('Atención médica de urgencia', 'AUTORIZADA. Se avisará de inmediato al contacto de emergencia.');
  fila('Medicación común de botiquín', datos.autorizaciones.medicacionComun ? 'AUTORIZADA (si no es alérgico).' : 'No autorizada.');
  const quien = ficha.actualizadoPor?.tipo === 'familia' ? 'por la familia desde Mi viaje' : `por la agencia (${ficha.actualizadoPor?.nombre || ''})`;
  asegurar(96); // el registro y la firma van juntos, nunca una firma sola en otra página
  fila('Registro', `Datos cargados ${quien} el ${fechaHora(ficha.actualizadoEn)}. Declarados como verdaderos y con consentimiento para usarlos solo para el cuidado del pasajero durante el viaje.`);

  // Firma en papel.
  asegurar(52);
  y -= 20;
  const mitad = ANCHO_UTIL / 2 - 12;
  pagina.drawLine({ start: { x: MARGEN, y }, end: { x: MARGEN + mitad, y }, thickness: 0.8, color: NEGRO });
  pagina.drawLine({ start: { x: MARGEN + mitad + 24, y }, end: { x: MARGEN + ANCHO_UTIL, y }, thickness: 0.8, color: NEGRO });
  pagina.drawText('Firma del padre, madre o tutor', { x: MARGEN, y: y - 12, size: 8.5, font: normal, color: GRIS });
  pagina.drawText('Aclaración, DNI y fecha', { x: MARGEN + mitad + 24, y: y - 12, size: 8.5, font: normal, color: GRIS });
  y -= 26;

  // Pie de cada página.
  const impreso = fechaHora(new Date());
  paginas.forEach((p, i) => {
    p.drawLine({ start: { x: MARGEN, y: 40 }, end: { x: A4.ancho - MARGEN, y: 40 }, thickness: 0.5, color: LINEA });
    p.drawText(textoSeguro('Documento confidencial con datos de salud. Uso exclusivo para el cuidado del pasajero durante el viaje.'), { x: MARGEN, y: 28, size: 7.5, font: normal, color: GRIS });
    const derecha = `Impreso ${impreso} - Página ${i + 1} de ${paginas.length}`;
    p.drawText(textoSeguro(derecha), { x: A4.ancho - MARGEN - normal.widthOfTextAtSize(textoSeguro(derecha), 7.5), y: 28, size: 7.5, font: normal, color: GRIS });
  });
  doc.setTitle(textoSeguro(`Ficha médica - ${nombre}`));
  doc.setSubject('Datos de salud del pasajero (confidencial)');
  return doc.save();
}

module.exports = { generarPdfFichaMedica, nombreArchivoPdf };
