const test = require('node:test');
const assert = require('node:assert/strict');
const {PDFDocument, decodePDFRawStream} = require('pdf-lib');
const {generate} = require('../lib/payment-receipt');

test('el comprobante conserva centavos y cotización exactos en el PDF', async () => {
  const bytes = await generate({
    estado:'confirmado', moneda:'ARS', monto_centavos:'9007199254740993',
    moneda_recibida:'USD', recibido_centavos:'10001', cotizacion_micros:'1234567891',
    fecha:'2027-06-10', medio:'efectivo', pasajero_nombre:'Pasajero ficticio',
    concepto:'Prueba de precisión'
  });
  const pdf = await PDFDocument.load(bytes);
  const contents = pdf.getPage(0).node.Contents().asArray();
  const text = contents.flatMap(ref => {
    const stream = Buffer.from(decodePDFRawStream(pdf.context.lookup(ref)).decode()).toString();
    return [...stream.matchAll(/<([a-f0-9]+)> Tj/gi)].map(match => Buffer.from(match[1],'hex').toString('latin1'));
  }).join('\n');
  assert.match(text,/ARS 90\.071\.992\.547\.409,93/);
  assert.match(text,/Recibido: USD 100,01 · Cotización: ARS 1\.234,567891 por unidad/);
});

const {formatMoney}=require('../lib/format-money');
test('el formato exacto conserva signos, fracciones pequeñas y enteros superiores a Number.MAX_SAFE_INTEGER',()=>{
  const options={minimumFractionDigits:2,maximumFractionDigits:2};
  assert.equal(formatMoney('-1',options),'-0,01');
  assert.equal(formatMoney('-101',options),'-1,01');
  assert.equal(formatMoney('9007199254740993',options),'90.071.992.547.409,93');
  assert.equal(formatMoney('9007199254740993',{maximumFractionDigits:6},6),'9.007.199.254,740993');
});
