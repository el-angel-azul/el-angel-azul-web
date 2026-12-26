(function () {
  function amountText(value) {
    const raw=String(value??'').trim().replace(/\s/g,'').replace(/^\$/,'');
    if (/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$/.test(raw)) return raw.replace(/\./g,'').replace(',','.');
    return /^\d+(?:\.\d{1,2})?$/.test(raw)?raw:null;
  }
  function parseMoney(value) {
    if(typeof value==='number') return Number.isFinite(value)?value:0;
    const normalized=amountText(value);
    return normalized===null?0:Number(normalized);
  }
  // Devuelve false solo si el importe supera el saldo y la persona decide no registrarlo.
  function confirmOverpayment({monto,moneda='ARS',cotizacion,saldoCentavos}) {
    if(saldoCentavos==null)return true;
    const pesos=Number(monto)*(moneda.trim().toUpperCase()==='ARS'?1:Number(cotizacion));
    const saldo=Number(saldoCentavos)/100;
    if(!(Math.round(pesos*100)>Number(saldoCentavos)))return true;
    const format=value=>value.toLocaleString('es-AR',{style:'currency',currency:'ARS'});
    return window.confirm(`El importe (${format(pesos)}) supera el saldo pendiente (${format(saldo)}). La diferencia queda como saldo a favor. ¿Querés registrar el cobro igual?`);
  }
  const accountError='No se pudo consultar la cuenta';
  function paymentData(passenger = {}) {
    const cobros=Array.isArray(passenger.cobros)?passenger.cobros:[];
    const confirmados=cobros.filter(p=>p.estado==='confirmado'&&!p.opcional_pasajero_id);
    const centavos=confirmados.reduce((sum,p)=>sum+Number(p.monto_centavos||0),0);
    const account=passenger.cuenta;
    // Solo una baja ejecutada (la cuenta la informa) muestra «Dado de baja»; el texto de una planilla no alcanza.
    const baja=account?.baja===true;
    if(passenger.cuentaError&&!account)return {planPago:passenger.planNombre||passenger.planPago||'Sin plan asignado',cuotas:passenger.planCuotas||passenger.cuotas||'',valorViaje:null,pagado:centavos/100,saldo:null,sena:null,proximaCuota:'',estadoPago:baja?'Dado de baja':accountError,registros:confirmados.length};
    const valorViaje=account?Number(account.total_centavos)/100:passenger.valorViaje!==''&&passenger.valorViaje!=null?parseMoney(passenger.valorViaje):null;
    return {
      planPago:account?.plan_nombre||passenger.planNombre||passenger.planPago||'Sin plan asignado',
      cuotas:account?account.cuotas.length:passenger.planCuotas||passenger.cuotas||'',
      valorViaje,pagado:account?Number(account.pagado_centavos)/100:centavos/100,saldo:account?Number(account.saldo_centavos)/100:valorViaje===null?null:Math.max(0,valorViaje-centavos/100),
      sena:null,proximaCuota:passenger.proximaCuota||'',estadoPago:baja?'Dado de baja':account?(Number(account.saldo_centavos)===0?'Al día':'Saldo pendiente'):passenger.pago||'Pendiente',
      registros:confirmados.length
    };
  }
  function installments(passenger = {}) {if(passenger.cuentaError&&!passenger.cuenta)return [];if(passenger.cuenta)return passenger.cuenta.cuotas.map(row=>({number:row.numero,date:row.vencimiento,amount:Number(row.monto_centavos)/100,status:{pagada:'Pagada',pendiente:'Pendiente',vencida:'Vencida',cancelada:'Cancelada por baja'}[row.estado]}));return Array.isArray(passenger.cuotasDetalle)?passenger.cuotasDetalle:[];}
  function installmentSummary(passenger = {}) {
    const rows=installments(passenger);
    if(!rows.length)return passenger.cuentaError&&!passenger.cuenta?accountError:'Cronograma pendiente';
    return `${rows.filter(i=>i.status==='Pagada').length}/${rows.length} pagadas`;
  }
  function paymentHistory(passenger = {}) {
    return (passenger.cobros||[]).map(p=>({id:p.id,date:p.fecha,concept:p.concepto,method:p.medio,amount:Number(p.monto_centavos)/100,status:p.estado==='anulado'?'Anulado':'Confirmado'}));
  }
  // Mismo criterio que student-cash.js: la fecha operativa es la de Córdoba, no la del navegador.
  const todayInCordoba=(date=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Cordoba',dateStyle:'short'}).format(date);
  window.ElAngelAzulPayments={amountText,parseMoney,confirmOverpayment,paymentData,installments,installmentSummary,paymentHistory,todayInCordoba};
})();
