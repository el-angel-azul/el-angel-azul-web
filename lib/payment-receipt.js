const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const blue = rgb(.04, .28, .52);
const ink = rgb(.08, .16, .25);

async function generate(payment) {
  const document = await PDFDocument.create();
  const page = document.addPage([595.28, 419.53]);
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const clean = (value, font) => Array.from(String(value ?? '').replace(/\s+/g, ' '), char => {
    try { font.encodeText(char); return char; } catch { return '·'; }
  }).join('');
  const write = (value, x, y, size, font = regular, color = ink) => {
    const lines = [];
    let line = '';
    for (const word of clean(value, font).split(' ')) {
      const candidate = line ? line + ' ' + word : word;
      if (font.widthOfTextAtSize(candidate, size) <= 510) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      for (const char of word) {
        if (font.widthOfTextAtSize(line + char, size) > 510) {
          lines.push(line);
          line = '';
        }
        line += char;
      }
    }
    lines.push(line);
    lines.forEach((text, index) => page.drawText(text, {x, y:y-index*(size+4), size, font, color}));
  };
  const annulled = payment.estado === 'anulado';
  document.setTitle(annulled ? 'Comprobante de cobro anulado' : 'Comprobante de cobro confirmado');
  page.drawRectangle({x:0, y:410, width:595.28, height:10, color:blue});
  write('El Ángel Azul', 42, 369, 14, bold, blue);
  write('Comprobante de cobro', 42, 327, 28, bold);
  write(annulled ? 'ANULADO' : 'COBRO CONFIRMADO', 42, 299, 12, bold, annulled ? rgb(.65,.15,.13) : blue);

  const amount = new Intl.NumberFormat('es-AR', {style:'currency', currency:payment.moneda, currencyDisplay:'code'}).format(Number(payment.monto_centavos) / 100);
  write(amount, 42, 251, 32, bold, blue);
  const date = payment.fecha.split('-').reverse().join('/');
  const medium = {efectivo:'Efectivo', transferencia:'Transferencia', tarjeta:'Tarjeta', mercado_pago:'Mercado Pago', qr:'QR de otro proveedor', otro:'Otro'};
  write(`${date}  ·  ${medium[payment.medio] || payment.medio}`, 42, 225, 12);
  write((payment.paquete_turismo ? payment.cliente_turismo || 'Cliente sin identificar' : [payment.pasajero_nombre, payment.pasajero_apellido].filter(Boolean).join(' ')).slice(0, 160), 42, 197, 13, bold);
  if (payment.moneda_recibida) {
    const received = new Intl.NumberFormat('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(payment.recibido_centavos)/100);
    const rate = new Intl.NumberFormat('es-AR',{maximumFractionDigits:6}).format(Number(payment.cotizacion_micros)/1000000);
    write(`Recibido: ${payment.moneda_recibida} ${received} · Cotización: ARS ${rate} por unidad`,42,174,10);
  }
  write(payment.paquete_turismo ? payment.concepto + ' · ' + payment.paquete_turismo : payment.concepto, 42, 157, 10);
  if (payment.referencia) write('Referencia: ' + payment.referencia, 42, 82, 9);
  page.drawLine({start:{x:42,y:48},end:{x:553,y:48},color:blue,thickness:0.6});
  write('Movimiento: ' + payment.id, 42, 38, 9);
  write(annulled ? 'Este movimiento fue anulado.' : 'Comprobante interno de la agencia. Sin validez fiscal.', 42, 22, 9);
  return document.save();
}

module.exports = { generate };
