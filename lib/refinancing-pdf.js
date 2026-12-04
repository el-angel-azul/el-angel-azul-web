const {render,money,date}=require('./internal-record-pdf');

function generate(row){
  const {plan,pagado_centavos,saldo_anterior_centavos,nuevo_saldo_centavos}=row.propuesta;
  const amount=value=>money.format(Number(value)/100);
  return render('Constancia de refinanciación aplicada',({write,bold,space})=>{
    write('Constancia de refinanciación',bold,23);
    write('Aplicada · Chequera versión '+row.revision_cuenta,bold,13);
    space();
    write('Pasajero: '+row.nombre_completo);
    write('Contrato grupal: '+(row.codigo_contrato||'Sin código'));
    write('Solicitud: '+row.id);
    write('Plan anterior: '+(row.plan_anterior||'Sin dato'));
    write('Plan aplicado: '+plan.nombre);
    write('Saldo anterior: '+amount(saldo_anterior_centavos));
    write('Pagos reconocidos: '+amount(pagado_centavos));
    write('Saldo al refinanciar: '+amount(nuevo_saldo_centavos));
    space();
    write('Autorizó: '+row.autoridad);
    write('Registró la decisión: '+row.decidida_por+' · '+date.format(new Date(row.decidida_en)));
    write('Aplicó: '+row.aplicada_por+' · '+date.format(new Date(row.aplicada_en)));
    write('Decisión: '+row.decision);
    space();
    write('Condiciones y cronograma autorizado',bold,13);
    if(plan.condiciones) write(plan.condiciones);
    for(const installment of plan.cronograma){
      write(installment.numero+'. '+installment.concepto+' · '+installment.vencimiento+' · '+amount(installment.monto_centavos));
      if(installment.segundo_vencimiento){
        const total=BigInt(installment.monto_centavos)+BigInt(installment.recargo_segundo_centavos);
        write('Segundo vencimiento pactado: '+installment.segundo_vencimiento+' · '+amount(total));
      }
    }
  });
}

module.exports={generate};
