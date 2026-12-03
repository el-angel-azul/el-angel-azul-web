const {PDFDocument,StandardFonts,rgb}=require('pdf-lib');
const blue=rgb(.04,.28,.52);
const ink=rgb(.08,.16,.25);
const pale=rgb(.92,.96,.99);
const width=595.28,height=841.89,margin=36;
const states={pagada:'Pagada',pendiente:'Pendiente',vencida:'Vencida',cancelada:'Cancelada'};
const date=value=>value?String(value).slice(0,10).split('-').reverse().join('/'):'-';

async function generate(passenger,accountData) {
  const {cuenta,cuotas}=accountData;
  const document=await PDFDocument.create();
  document.setTitle('Chequera de cuotas');
  const normal=await document.embedFont(StandardFonts.Helvetica);
  const bold=await document.embedFont(StandardFonts.HelveticaBold);
  const number=new Intl.NumberFormat('es-AR');
  const money=value=>{
    const cents=BigInt(value||0);
    return number.format(cents/100n)+','+String(cents%100n).padStart(2,'0');
  };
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
  const columns=[
    [36,164,'Cuota y concepto'],[206,64,'1.er venc.'],[276,62,'Importe'],
    [344,100,'2.º venc. / importe'],[450,50,'Saldo'],[506,53,'Estado']
  ];
  const perPage=19;
  const pages=Math.max(1,Math.ceil(cuotas.length/perPage));
  for(let index=0;index<pages;index++) {
    const page=document.addPage([width,height]);
    const write=(value,x,y,max,size=10,font=normal,color=ink)=>{
      page.drawText(fit(value,font,size,max),{x,y,size,font,color});
    };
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
      const cells=[row.numero+' · '+row.concepto,date(row.vencimiento),money(row.monto_centavos),
        row.segundo_vencimiento?date(row.segundo_vencimiento)+' · '+money(row.segundo_importe_centavos):'-',
        money(row.pendiente_centavos),states[row.estado]||row.estado];
      columns.forEach(([x,max],column)=>{
        const text=cells[column];
        const size=[2,3,4].includes(column)?Math.min(8,8*(max-5)/normal.widthOfTextAtSize(text,8)):8;
        write(text,x+3,y,max-5,size);
      });
      page.drawLine({start:{x:margin,y:y-10},end:{x:width-margin,y:y-10},color:pale,thickness:.8});
    });
    write('El saldo refleja los cargos y cobros registrados al emitir esta chequera.',margin,58,510,9);
    write(`Página ${index+1} de ${pages}`,margin,40,510,9,bold,blue);
  }
  return document.save();
}

module.exports={generate};
