// La plantilla de imprenta se reconstruyó con líneas y texto sobre fondo blanco.
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const { textoSeguro } = require('./ficha-pdf');
const V = require('../assets/js/modules/medical-validation');

const TEMPLATE = join(__dirname, 'templates', 'ficha-medica-oficio.pdf');
const M = 34;
const INK = rgb(0.145, 0.157, 0.318);
const date = value => {
  const parts = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
  return parts ? `${parts[3]}/${parts[2]}/${parts[1]}` : '';
};
const yesNo = row => row?.tiene === true ? row.detalle : row?.tiene === false ? 'No declarado como presente' : '';

function nombreArchivoPdf(pasajero) {
  const base = `ficha medica ${pasajero.apellido || ''} ${pasajero.nombre || ''} ${pasajero.numero_documento || ''}`
    .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  return `${base}.pdf`;
}

async function generarPdfFichaMedica({ pasajero, ficha }) {
  const doc = await PDFDocument.load(await readFile(TEMPLATE));
  const [front, back] = doc.getPages();
  const { width, height } = front.getSize();
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const data = ficha.datos;
  const W = width - 2 * M;
  const L = (W - 22) / 2;
  const R = M + L + 22;
  const appendix = [];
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

  function draw(page, text, x, y, font = normal, size = 9) {
    page.drawText(textoSeguro(text), { x, y: height - y, font, size, color: INK });
  }

  function fill(page, x, y, available, label, value) {
    if (!value) return;
    const start = bold.widthOfTextAtSize(label, 9) + 7;
    const lines = renglones(value, normal, 9, available - start - 3);
    if (lines.length === 1) {
      draw(page, lines[0], x + start, y);
      return;
    }
    draw(page, 'Ver anexo', x + start, y);
    appendix.push([label, value]);
  }

  const name = [pasajero.nombre, pasajero.apellido].filter(Boolean).join(' ');
  fill(front, R, 168, L, 'Nombre completo', name);
  fill(front, R, 202, L, 'Fecha de nacimiento', date(pasajero.nacimiento));
  fill(front, R, 270, L, 'DNI / CUIL', [pasajero.tipo_documento, pasajero.numero_documento].filter(Boolean).join(' '));
  fill(front, R, 304, L, 'Colegio', [pasajero.colegio, pasajero.curso, pasajero.division].filter(Boolean).join(' '));
  fill(front, R, 542, L, 'Grupo sanguíneo', data.grupoSanguineo);
  fill(front, M, 683, W, 'Ciudad', pasajero.viaje);

  const extra = [
    ['Alergias', yesNo(data.alergias)],
    ['Vacuna antitetánica', V.VACUNA[data.vacunaAntitetanica]],
    ['Cirugías o internaciones', yesNo(data.cirugias)],
    ['Limitaciones físicas', yesNo(data.limitaciones)],
    ['Necesidades especiales', data.necesidadesEspeciales],
    ['Observaciones', data.observaciones],
    ['Atención de urgencia', data.autorizaciones?.atencionUrgencia ? 'Autorizada' : 'Sin autorización registrada'],
    ['Medicación común de botiquín', data.autorizaciones?.medicacionComun ? 'Autorizada si no es alérgico' : 'No autorizada'],
    ['Registro digital', [date(ficha.actualizadoEn instanceof Date ? ficha.actualizadoEn.toISOString() : ficha.actualizadoEn), ficha.actualizadoPor?.nombre].filter(Boolean).join(' · ')]
  ].filter(([, value]) => value);
  let y = 399;
  for (const [label, value] of extra) {
    const lines = renglones(`${label}: ${value}`, normal, 9, L);
    if (y + (lines.length - 1) * 23 <= 560) {
      for (const text of lines) {
        draw(front, text, M, y);
        y += 23;
      }
    } else {
      appendix.push([label, value]);
    }
  }
  if (appendix.length) draw(front, 'Ver también el anexo de datos registrados.', M, 578);

  for (const [i, contact] of (data.contactos || []).slice(0, 2).entries()) {
    const top = 164 + i * 74;
    fill(back, M, top, W, `Contacto ${i + 1} · Nombres y apellidos`, contact.nombre);
    fill(back, R, top + 21, L, 'Teléfono', contact.telefono);
    fill(back, R, top + 42, L, 'Relación con el pasajero', contact.parentesco);
  }
  fill(back, M, 337, L, 'Obra social o prepaga', data.cobertura?.nombre || V.COBERTURAS[data.cobertura?.tipo]);
  fill(back, R, 337, L, 'N.º de afiliado', data.cobertura?.afiliado);
  fill(back, M, 381, W, 'Médico de cabecera', data.medico?.nombre);
  fill(back, R, 403, L, 'Teléfono', data.medico?.telefono);

  const conditions = (data.condiciones || []).map(key => key === 'otra' ? data.condicionesOtra : V.CONDICIONES[key]).filter(Boolean);
  fill(back, M + 112, 488, W - 112, '¿Cuáles?', conditions.join(', '));
  const medication = yesNo(data.medicacion);
  if (medication) {
    const lines = renglones(medication, normal, 9, W - 6);
    if (lines.length === 1) draw(back, lines[0], M, 665);
    else {
      draw(back, 'Ver anexo de medicación registrada.', M, 665);
      appendix.push(['Medicación habitual', medication]);
    }
  }
  fill(back, M, 869, W, 'Restricciones alimentarias', yesNo(data.dieta));

  // Los datos extensos o sin casillero equivalente se conservan íntegros.
  if (appendix.length) {
    let page;
    function nextPage() {
      page = doc.addPage([width, height]);
      draw(page, 'ANEXO CONFIDENCIAL · FICHA MÉDICA', M, 48, bold, 14);
      draw(page, name, M, 68);
      y = 98;
    }
    nextPage();
    for (const [label, value] of appendix) {
      if (y > height - 75) nextPage();
      draw(page, label, M, y, bold, 10);
      y += 16;
      for (const line of renglones(value, normal, 10, W)) {
        if (y > height - 38) nextPage();
        draw(page, line, M, y, normal, 10);
        y += 14;
      }
      y += 10;
    }
  }
  doc.setTitle(textoSeguro(`Ficha médica - ${name}`));
  doc.setSubject('Datos de salud del pasajero (confidencial)');
  return doc.save();
}

module.exports = { generarPdfFichaMedica, nombreArchivoPdf };
