const {PDFDocument, StandardFonts, rgb}=require('pdf-lib');

async function generate(row) {
  const document=await PDFDocument.create();
  document.setTitle('Liquidación de baja aprobada');
  const font=await document.embedFont(StandardFonts.Helvetica);
  const bold=await document.embedFont(StandardFonts.HelveticaBold);
  const money=new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'});
  const date=new Intl.DateTimeFormat('es-AR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Argentina/Cordoba'});
  let page,y;
  function newPage(){
    page=document.addPage([595.28,841.89]);
    page.drawText('El Ángel Azul',{x:48,y:790,font:bold,size:14,color:rgb(.04,.28,.52)});
    y=754;
  }
  function write(value,type=font,size=11) {
    for(const paragraph of String(value??'').split(/\r?\n/)){
      const text=Array.from(paragraph,char=>{
        try{type.encodeText(char);return char;}catch{return '·';}
      }).join('');
      let line='';
      for(const word of text.trim().split(/\s+/)){
        const candidate=line?line+' '+word:word;
        if(type.widthOfTextAtSize(candidate,size)<=499){line=candidate;continue;}
        if(line) draw(line);
        line='';
        for(const char of word){
          if(type.widthOfTextAtSize(line+char,size)>499){draw(line);line='';}
          line+=char;
        }
      }
      draw(line);
    }
    function draw(text){
      if(y<48) newPage();
      page.drawText(text,{x:48,y,font:type,size,color:rgb(.08,.16,.25)});
      y-=size+6;
    }
  }
  newPage();
  write('Liquidación de baja',bold,25);
  write('Revisión '+row.revision+' · Aprobada',bold,13);
  y-=10;
  write('Pasajero: '+row.nombre_completo);
  write('Contrato grupal: '+(row.codigo_contrato||'Sin código'));
  write('Solicitud: '+row.solicitud_id);
  y-=12;
  write('Importes al preparar la revisión',bold,13);
  for(const [label,key] of [
    ['Valor actualizado del viaje','valor_viaje_centavos'],['Cobrado','cobrado_centavos'],
    ['Saldo','saldo_centavos'],['Retención prevista','retencion_centavos'],['Devolución prevista','devolucion_centavos']
  ]) write(label+': '+money.format(Number(row[key])/100));
  y-=12;
  write('Preparó: '+row.preparada_por+' · '+date.format(new Date(row.preparada_en)));
  write('Autorizó: '+row.autoridad);
  write('Registró la aprobación: '+row.aprobada_por+' · '+date.format(new Date(row.aprobada_en)));
  y-=12;
  write('Cláusula aplicable',bold,13);
  write(row.clausula);
  return Buffer.from(await document.save());
}

module.exports={generate};
