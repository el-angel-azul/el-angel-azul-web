const {render,money,date}=require('./internal-record-pdf');

function generate(row){
 return render('Liquidación de baja aprobada',({write,bold,space})=>{
   write('Liquidación de baja',bold,25);
   write('Revisión '+row.revision+' · Aprobada',bold,13);
   space(10);
   write('Pasajero: '+row.nombre_completo);
   write('Contrato grupal: '+(row.codigo_contrato||'Sin código'));
   write('Solicitud: '+row.solicitud_id);
   if(row.salida_al_preparar) {
     write('Salida registrada al preparar la revisión: '+row.salida_al_preparar.split('-').reverse().join('/'));
     const days=row.dias_hasta_salida_al_preparar;
     write(days>=0 ? 'Días corridos desde la solicitud hasta la salida: '+days
       : 'Días corridos desde la salida hasta la solicitud: '+Math.abs(days));
   }
   space();
   write('Importes al preparar la revisión',bold,13);
   for(const [label,key] of [
     ['Valor actualizado del viaje','valor_viaje_centavos'],['Cobrado','cobrado_centavos'],
     ['Saldo','saldo_centavos'],['Retención prevista','retencion_centavos'],['Devolución prevista','devolucion_centavos']
   ]) write(label+': '+money.format(Number(row[key])/100));
   space();
   write('Preparó: '+row.preparada_por+' · '+date.format(new Date(row.preparada_en)));
   write('Autorizó: '+row.autoridad);
   write('Registró la aprobación: '+row.aprobada_por+' · '+date.format(new Date(row.aprobada_en)));
   space();
   write('Cláusula aplicable',bold,13);
   write(row.clausula);
 });
}

module.exports={generate};
