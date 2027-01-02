const {formatMoney} = require('./format-money');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const blue = rgb(.04, .28, .52);
const ink = rgb(.08, .16, .25);

async function generate(payment, { includeAnnulmentReason = false } = {}) {
  const document = await PDFDocument.create();
  const rows = [];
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
    lines.forEach((text, index) => rows.push({text,x,y:y-index*(size+4),size,font,color}));
    return y - lines.length*(size+4);
  };
  const annulled = payment.estado === 'anulado';
  document.setTitle(annulled ? 'Comprobante de cobro anulado' : 'Comprobante de cobro confirmado');
  write('El Ángel Azul', 42, 369, 14, bold, blue);
  write('Comprobante de cobro', 42, 327, 28, bold);
  write(annulled ? 'ANULADO' : 'COBRO CONFIRMADO', 42, 299, 12, bold, annulled ? rgb(.65,.15,.13) : blue);

  const amount = formatMoney(payment.monto_centavos,{style:'currency',currency:payment.moneda,currencyDisplay:'code'});
  if (payment.moneda_recibida) write('Equivalente en pesos',42,279,10);
  write(amount, 42, 251, 32, bold, blue);
  const date = payment.fecha.split('-').reverse().join('/');
  const medium = {efectivo:'Efectivo', transferencia:'Transferencia', tarjeta:'Tarjeta', mercado_pago:'Mercado Pago', qr:'QR de otro proveedor', otro:'Otro'};
  write(`${date}  ·  ${medium[payment.medio] || payment.medio}`, 42, 225, 12);
  const nameBottom = write((payment.paquete_turismo ? payment.cliente_turismo || 'Cliente sin identificar' : [payment.pasajero_nombre, payment.pasajero_apellido].filter(Boolean).join(' ')).slice(0, 160), 42, 197, 13, bold);
  let y = Math.min(174, nameBottom - 6);
  if (payment.moneda_recibida) {
    const received = formatMoney(payment.recibido_centavos,{minimumFractionDigits:2,maximumFractionDigits:2});
    const rate = formatMoney(payment.cotizacion_micros,{maximumFractionDigits:6},6);
    y = write(`Recibido: ${payment.moneda_recibida} ${received} · Cotización: ARS ${rate} por unidad`,42,y,10);
    y -= 3;
  }
  if (payment.contrato_individual || payment.codigo_contrato) {
    const contract = payment.contrato_individual
      ? 'Contrato individual: ' + payment.contrato_individual
      : 'Contrato grupal: ' + payment.codigo_contrato;
    y = write(contract,42,y,10);
  }
  y = write(payment.paquete_turismo ? payment.concepto + ' · ' + payment.paquete_turismo : payment.concepto,42,Math.min(y,157),10);
  if (payment.recargo_centavos && payment.recargo_centavos !== '0') {
    const pesos = value => 'ARS ' + formatMoney(String(value),{minimumFractionDigits:2,maximumFractionDigits:2});
    y = write(`Viaje: ${pesos(BigInt(payment.monto_centavos)-BigInt(payment.recargo_centavos))} · Recargo por pago fuera de término: ${pesos(payment.recargo_centavos)}`,42,y-3,10,bold);
  }
  if (payment.fecha_transferencia) y = write('Transferencia del ' + payment.fecha_transferencia.split('-').reverse().join('/'),42,y-3,9);
  if (payment.referencia) y = write('Referencia: ' + payment.referencia,42,y-7,9);
  if (includeAnnulmentReason && annulled && payment.motivo_anulacion) {
    y = write('Motivo de anulación: ' + payment.motivo_anulacion,42,y-7,9);
  }

  const extra = Math.max(0,58-y);
  const page = document.addPage([595.28,419.53+extra]);
  page.drawRectangle({x:0,y:0,width:595.28,height:419.53+extra,color:rgb(1,1,1)});
  page.drawRectangle({x:0,y:410+extra,width:595.28,height:10,color:blue});
  rows.forEach(({text,y,...options})=>page.drawText(text,{...options,y:y+extra}));
  rows.length = 0;
  page.drawLine({start:{x:42,y:48},end:{x:553,y:48},color:blue,thickness:0.6});
  write('Movimiento: ' + payment.id, 42, 38, 9);
  write(annulled ? 'Este movimiento fue anulado.' : 'Comprobante interno de la agencia. Sin validez fiscal.', 42, 22, 9);
  rows.forEach(({text,...options})=>page.drawText(text,options));
  return document.save();
}

module.exports = { generate };
