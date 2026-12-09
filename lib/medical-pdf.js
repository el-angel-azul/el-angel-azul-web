// La plantilla de imprenta conserva el arte original rectificado y limpio.
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const { textoSeguro } = require('./ficha-pdf');
const V = require('../assets/js/modules/medical-validation');

const TEMPLATE = join(__dirname, 'templates', 'ficha-medica-oficio.pdf');
const WHITE_LOGO = join(__dirname, '../assets/source/logo/PNG/COMPLETO BLANCO.png');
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

// Auditoría 08/12 (PERF-10): la plantilla (3,7 MB) y el logo se leían de disco en cada pedido.
let templateBytes = null;
let logoBytes = null;

async function generarPdfFichaMedica({ pasajero, ficha }) {
  templateBytes = templateBytes || await readFile(TEMPLATE);
  const doc = await PDFDocument.load(templateBytes);
  const [front, back] = doc.getPages();
  const { width, height } = front.getSize();
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const data = ficha.datos;
  const W = width - 2 * M;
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

  // Coordenadas medidas sobre el original rectificado (380 × 580).
  function put(page, left, top, right, label, value, size = 8) {
    if (!value) return;
    const x = left * width / 380;
    const y = top * height / 580;
    const lines = renglones(value, normal, size, (right - left) * width / 380);
    if (lines.length === 1) draw(page, lines[0], x, y, normal, size);
    else {
      draw(page, 'Ver anexo', x, y, normal, size);
      appendix.push([label, value]);
    }
  }

  const name = [pasajero.nombre, pasajero.apellido].filter(Boolean).join(' ');
  const frontFields = [
    [266, 187, 'Nombre completo', name],
    [278, 209, 'Nacimiento', date(pasajero.nacimiento)],
    [233, 238, 'DNI / CUIL', [pasajero.tipo_documento, pasajero.numero_documento].filter(Boolean).join(' ')],
    [229, 252, 'Colegio', [pasajero.colegio, pasajero.curso, pasajero.division].filter(Boolean).join(' ')],
    [236, 267, 'Teléfono', pasajero.telefono],
    [242, 282, 'Localidad', pasajero.domicilio_localidad],
    [244, 296, 'Provincia', pasajero.domicilio_provincia],
    [239, 310, 'Domicilio', pasajero.domicilio],
    [326, 332, 'Grupo sanguíneo', data.grupoSanguineo]
  ];
  for (const [left, top, label, value] of frontFields) put(front, left, top, 363, label, value);
  const sexBox = { Masculino: 224, Femenino: 247, X: 269 }[pasajero.pasajero_sexo];
  if (Number.isInteger(sexBox)) put(front, sexBox, 225.5, sexBox + 5, 'Sexo', 'X', 6);
  put(front, 22, 339, 176, 'Destino', pasajero.viaje);

  const conditions = (data.condiciones || []).map(key => key === 'otra' ? data.condicionesOtra : V.CONDICIONES[key]).filter(Boolean);
  const extra = [
    ['Alergias', yesNo(data.alergias)],
    ['Condiciones declaradas', conditions.join(', ')],
    ['Vacuna antitetánica', V.VACUNA[data.vacunaAntitetanica]],
    ['Cirugías o internaciones', yesNo(data.cirugias)],
    ['Limitaciones físicas', yesNo(data.limitaciones)],
    ['Necesidades especiales', data.necesidadesEspeciales],
    ['Observaciones', data.observaciones],
    ['Atención de urgencia', data.autorizaciones?.atencionUrgencia ? 'Autorizada' : 'Sin autorización registrada'],
    ['Medicación común de botiquín', data.autorizaciones?.medicacionComun ? 'Autorizada si no es alérgico' : 'No autorizada'],
    ['Registro digital', [date(ficha.actualizadoEn instanceof Date ? ficha.actualizadoEn.toISOString() : ficha.actualizadoEn), ficha.actualizadoPor?.nombre].filter(Boolean).join(' · ')]
  ].filter(([, value]) => value);
  const noteRows = [188, 200, 212, 225, 237, 250, 262, 274];
  let note = 0;
  for (const [label, value] of extra) {
    const lines = renglones(`${label}: ${value}`, normal, 8, 155 * width / 380);
    if (note + lines.length > noteRows.length) {
      appendix.push([label, value]);
      continue;
    }
    for (const line of lines) put(front, 21, noteRows[note++], 176, label, line);
  }

  for (const [i, contact] of (data.contactos || []).slice(0, 2).entries()) {
    const top = 25 + i * 39;
    put(back, 100, top, 350, 'Contacto de emergencia', contact.nombre);
    put(back, 235, top + 13, 350, 'Teléfono', contact.telefono);
    put(back, 296, top + 27, 350, 'Relación con el pasajero', contact.parentesco);
  }
  put(back, 108, 126, 180, 'Cobertura médica', data.cobertura?.nombre || V.COBERTURAS[data.cobertura?.tipo]);
  put(back, 255, 127, 357, 'N.º de afiliado', data.cobertura?.afiliado);
  put(back, 143, 163, 354, 'Médico de cabecera', data.medico?.nombre);
  put(back, 233, 176, 352, 'Teléfono del médico', data.medico?.telefono);

  const medication = yesNo(data.medicacion);
  if (medication) {
    // El impreso indica tachar la opción que no corresponde.
    const start = data.medicacion.tiene ? 252 : 237;
    const lineY = height - 349 * height / 580;
    back.drawLine({
      start: { x: start * width / 380, y: lineY },
      end: { x: (start + 10) * width / 380, y: lineY },
      thickness: 1.2,
      color: INK
    });
    if (data.medicacion.tiene) put(back, 239, 362, 294, 'Medicación habitual', medication, 7);
  }
  put(back, 21, 517, 355, 'Restricciones alimentarias', yesNo(data.dieta));

  // Reconstruir el pie fotografiado conserva su contenido y evita distorsiones en impresión.
  const bandHeight = 57;
  const white = rgb(1, 1, 1);
  back.drawRectangle({ x: 0, y: 0, width, height: bandHeight, color: INK });
  logoBytes = logoBytes || await readFile(WHITE_LOGO);
  const logo = await doc.embedPng(logoBytes);
  // El PNG tiene margen transparente arriba y abajo del logotipo.
  const logoSize = logo.scaleToFit(82, 82);
  back.drawImage(logo, { ...logoSize, x: (width - logoSize.width) / 2, y: (bandHeight - logoSize.height) / 2 });
  const footer = (text, y, alignRight = false) => {
    const size = 10;
    const x = alignRight ? width - M - normal.widthOfTextAtSize(text, size) : M;
    back.drawText(text, { x, y, size, font: normal, color: white });
  };
  footer('Casa central: Córdoba 660 - Ctes', 32);
  footer('Sucursal Posadas: Salta 1792', 19);
  footer('WhatsApp: 379 - 4331380', 32, true);
  footer('Sitio web: www.elangelazul.tur.ar', 19, true);

  // Los datos extensos o sin casillero equivalente se conservan íntegros.
  if (appendix.length) {
    put(front, 20, 376, 188, 'Anexo', 'Ver anexo de datos registrados.');
    const document = [pasajero.tipo_documento,pasajero.numero_documento].filter(Boolean).join(' ');
    let page;
    function nextPage() {
      page = doc.addPage([width, height]);
      draw(page, 'ANEXO CONFIDENCIAL · FICHA MÉDICA', M, 48, bold, 14);
      draw(page, name, M, 68);
      if (document) draw(page, document, M, 84);
      y = 108;
    }
    nextPage();
    for (const [label, value] of appendix) {
      if (y > height - 75) nextPage();
      draw(page, label, M, y, bold, 10);
      y += 16;
      for (const line of renglones(value, normal, 10, W)) {
        if (y > height - 38) {
          nextPage();
          draw(page, `${label} (continuación)`, M, y, bold, 10);
          y += 16;
        }
        draw(page, line, M, y, normal, 10);
        y += 14;
      }
      y += 10;
    }
  }
  const pages = doc.getPages();
  pages.slice(2).forEach((page,index)=>{
    const number = `Página ${index + 3} de ${pages.length}`;
    draw(page, number, width-M-normal.widthOfTextAtSize(number,8), height-22, normal, 8);
  });
  doc.setTitle(textoSeguro(`Ficha médica - ${name}`));
  doc.setSubject('Datos de salud del pasajero (confidencial)');
  return doc.save();
}

module.exports = { generarPdfFichaMedica, nombreArchivoPdf };
