const test=require('node:test');
const assert=require('node:assert/strict');
const {PDFDocument,decodePDFRawStream}=require('pdf-lib');
const {generate}=require('../lib/installment-booklet');

test('la chequera imprime un cupón por cuota y distingue importe pactado, aplicado y saldo',async()=>{
  const passenger={nombre:'Lucía',apellido:'Prueba',contrato_individual:'IND-001',codigo_contrato:'GR-001'};
  const cuota={concepto:'Plan ficticio',vencimiento:'2027-06-10',monto_centavos:'40000',
    segundo_vencimiento:'2027-06-20',segundo_importe_centavos:'45000',
    imputado_centavos:'12000',pendiente_centavos:'28000',
    recargo_cobrado_centavos:'0',recargo_incluido_centavos:'0',precio_centavos:'40000',a_pagar_centavos:'28000',estado:'pendiente'};
  const bytes=await generate(passenger,{
    cuenta:{plan_nombre:'Cinco cuotas',revision_cuenta:2,moneda:'ARS',total_centavos:'200000'},
    cuotas:Array.from({length:5},(_,index)=>({...cuota,numero:index+1,
      concepto:index===0?'Cuota inicial':cuota.concepto,
      // La primera ya pasó el 16: cuesta 450, con 30 de recargo cobrado y 20 por cobrar.
      ...(index?{}:{recargo_cobrado_centavos:'3000',recargo_incluido_centavos:'5000',precio_centavos:'45000',a_pagar_centavos:'30000'})})),
    pagado_centavos:'12000',saldo_centavos:'188000'
  });
  const pdf=await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(),3);
  const textOf=page=>page.node.Contents().asArray().flatMap(ref=>{
    const stream=Buffer.from(decodePDFRawStream(pdf.context.lookup(ref)).decode()).toString();
    return [...stream.matchAll(/<([a-f0-9]+)> Tj/gi)].map(match=>Buffer.from(match[1],'hex').toString('latin1'));
  });
  for(const page of pdf.getPages()) assert.ok(textOf(page).includes('Desde el 16 del mes de la cuota se suma el recargo, una sola vez por cuota.'));
  const first=textOf(pdf.getPage(1));
  const last=textOf(pdf.getPage(2));
  assert.equal(first.filter(value=>value.startsWith('Cupón ')).length,4);
  assert.ok(first.includes('Cupón 1 · Cuota inicial'));
  for(const value of ['La cuota cuesta 450,00: incluye 50,00 de recargo.','150,00','300,00']) assert.ok(first.includes(value),value);
  assert.ok(!last.some(value=>value.startsWith('La cuota cuesta')));
  assert.equal(last.filter(value=>value.startsWith('Cupón ')).length,1);
  for(const value of ['Cupón 5 · Plan ficticio','2.º vencimiento con recargo','10/06/2027 · 400,00','20/06/2027 · 450,00',
    '120,00','280,00','Individual IND-001 · Grupal GR-001 · Cinco cuotas · Versión 2 · ARS']) {
    assert.ok(last.includes(value),value);
  }
  assert.ok(last.includes('Página 3 de 3'));
});
