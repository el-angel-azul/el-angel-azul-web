const {formatMoney} = require('./format-money');
const {PDFDocument,StandardFonts,rgb}=require('pdf-lib');
const blue=rgb(.04,.28,.52);
const ink=rgb(.08,.16,.25);
const pale=rgb(.92,.96,.99);
const width=595.28,height=841.89,margin=36;
const states={pagada:'Pagada',pendiente:'Pendiente',vencida:'Vencida',cancelada:'Cancelada por baja'};
const date=value=>value?String(value).slice(0,10).split('-').reverse().join('/'):'-';

async function generate(passenger,accountData) {
  const {cuenta,cuotas}=accountData;
  const document=await PDFDocument.create();
  document.setTitle('Chequera de cuotas');
  const normal=await document.embedFont(StandardFonts.Helvetica);
  const bold=await document.embedFont(StandardFonts.HelveticaBold);
  const money=value=>formatMoney(String(value),{minimumFractionDigits:2,maximumFractionDigits:2});
  const fit=(value,font,size,max)=>{
    const text=Array.from(String(value??'').replace(/\s+/g,' '),char=>{
      try { font.encodeText(char); return char; } catch { return '·'; }
    }).join('');
    if(font.widthOfTextAtSize(text,size)<=max) return text;
    let line='';
    for(const char of text) {
      if(font.widthOfTextAtSize(line+char+'…',size)>max) break;
      line+=char;
    }
    return line+'…';
  };
  const writeOn=page=>(value,x,y,max,size=10,font=normal,color=ink)=>{
    page.drawText(fit(value,font,size,max),{x,y,size,font,color});
  };
  const columns=[
    [36,164,'Cuota y concepto'],[206,64,'1.er venc.'],[276,62,'Importe'],
    [344,100,'2.º venc. / importe'],[450,50,'Saldo'],[506,53,'Estado']
  ];
  const secondDueNote='Desde el 16 del mes de la cuota se suma el recargo, una sola vez por cuota.';
  const hasSecondDue=cuotas.some(row=>row.segundo_vencimiento);
  const perPage=19;
  const summaryPages=Math.max(1,Math.ceil(cuotas.length/perPage));
  const couponsPerPage=4;
  const pages=summaryPages+Math.ceil(cuotas.length/couponsPerPage);
  for(let index=0;index<summaryPages;index++) {
    const page=document.addPage([width,height]);
    const write=writeOn(page);
    page.drawRectangle({x:0,y:height-9,width,height:9,color:blue});
    write('El Ángel Azul',margin,790,520,14,bold,blue);
    write('Chequera de cuotas',margin,752,520,28,bold);
    write([passenger.nombre,passenger.apellido].filter(Boolean).join(' '),margin,722,520,13,bold);
    write(passenger.viaje,margin,703,520);
    const contracts = [
      passenger.contrato_individual && 'Contrato individual '+passenger.contrato_individual,
      passenger.codigo_contrato && 'Contrato grupal '+passenger.codigo_contrato
    ].filter(Boolean).join(' · ');
    if (contracts) write(contracts,margin,685,520);
    write([cuenta.plan_nombre,'Versión '+cuenta.revision_cuenta,cuenta.moneda].join(' · '),margin,667,520);
    write('Total '+money(cuenta.total_centavos)+'    Cobrado '+money(accountData.pagado_centavos)+'    Saldo '+money(accountData.saldo_centavos),
      margin,645,520,11,bold,blue);
    page.drawRectangle({x:margin,y:609,width:width-2*margin,height:22,color:pale});
    for(const [x,max,title] of columns) write(title,x+3,617,max-5,8,bold);
    const items=cuotas.slice(index*perPage,(index+1)*perPage);
    items.forEach((row,i)=>{
      const y=598-i*27;
      const cells=[row.numero+' · '+row.concepto,date(row.vencimiento),money(row.precio_centavos),
        row.segundo_vencimiento?date(row.segundo_vencimiento)+' · '+money(row.segundo_importe_centavos):'-',
        money(row.a_pagar_centavos),states[row.estado]||row.estado];
      columns.forEach(([x,max],column)=>{
        const text=cells[column];
        const size=[2,3,4].includes(column)?Math.min(8,8*(max-5)/normal.widthOfTextAtSize(text,8)):8;
        write(text,x+3,y,max-5,size);
      });
      page.drawLine({start:{x:margin,y:y-10},end:{x:width-margin,y:y-10},color:pale,thickness:.8});
    });
    if (hasSecondDue) write(secondDueNote,margin,73,510,9);
    write('El saldo refleja los cargos y cobros registrados al emitir esta chequera.',margin,58,510,9);
    write(`Página ${index+1} de ${pages}`,margin,40,510,9,bold,blue);
  }
  for(let offset=0;offset<cuotas.length;offset+=couponsPerPage) {
    const page=document.addPage([width,height]);
    const write=writeOn(page);
    write('El Ángel Azul · Cupones de cuotas',margin,790,520,18,bold,blue);
    write('Para presentar en Caja. El saldo puede cambiar después de la emisión.',margin,768,520);
    if (hasSecondDue) write(secondDueNote,margin,755,520,9);
    cuotas.slice(offset,offset+couponsPerPage).forEach((row,index)=>{
      const top=742-index*170;
      page.drawRectangle({x:margin,y:top-146,width:width-2*margin,height:146,borderColor:pale,borderWidth:1});
      page.drawRectangle({x:margin,y:top-30,width:width-2*margin,height:30,color:pale});
      write('Cupón '+row.numero+' · '+row.concepto,margin+12,top-19,385,12,bold);
      write(states[row.estado]||row.estado,450,top-19,96,10,bold,blue);
      write([passenger.nombre,passenger.apellido].filter(Boolean).join(' '),margin+12,top-50,480,11,bold);
      const scope=[passenger.contrato_individual && 'Individual '+passenger.contrato_individual,
        passenger.codigo_contrato && 'Grupal '+passenger.codigo_contrato,
        cuenta.plan_nombre,'Versión '+cuenta.revision_cuenta,cuenta.moneda].filter(Boolean);
      write(scope.join(' · '),margin+12,top-68,480);
      const details=[
        ['Primer vencimiento',date(row.vencimiento)+' · '+money(row.monto_centavos)],
        ['2.º vencimiento con recargo',row.segundo_vencimiento
          ? date(row.segundo_vencimiento)+' · '+money(row.segundo_importe_centavos) : 'Sin segundo vencimiento'],
        ['Importe aplicado',money(BigInt(row.imputado_centavos)+BigInt(row.recargo_cobrado_centavos))],
        ['Saldo de la cuota',money(row.a_pagar_centavos)]
      ];
      details.forEach(([label,value],column)=>{
        const x=margin+12+column*128;
        write(label,x,top-98,123,8,bold);
        const font=column===3?bold:normal;
        const size=Math.min(10,1220/font.widthOfTextAtSize(value,10));
        write(value,x,top-118,123,size,font,column===3?blue:ink);
      });
      if(BigInt(row.recargo_incluido_centavos)>0n) write(`La cuota cuesta ${money(row.precio_centavos)}: incluye ${money(row.recargo_incluido_centavos)} de recargo.`,
        margin+12,top-136,480,9);
      if(index<couponsPerPage-1) page.drawLine({start:{x:margin,y:top-158},end:{x:width-margin,y:top-158},
        color:pale,thickness:1,dashArray:[3,3]});
    });
    write('Página '+(summaryPages+offset/couponsPerPage+1)+' de '+pages,margin,40,510,9,bold,blue);
  }
  return document.save();
}

module.exports={generate};
