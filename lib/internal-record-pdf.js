const {PDFDocument, StandardFonts, rgb}=require('pdf-lib');

async function render(title,content) {
  const document=await PDFDocument.create();
  document.setTitle(title);
  const font=await document.embedFont(StandardFonts.Helvetica);
  const bold=await document.embedFont(StandardFonts.HelveticaBold);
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
  content({write,bold,space:(height=12)=>{y-=height;}});
  return Buffer.from(await document.save());
}

const money=new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'});
const date=new Intl.DateTimeFormat('es-AR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Argentina/Cordoba'});
module.exports={render,money,date};
