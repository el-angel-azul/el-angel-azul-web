import { csvMoney, csvText, downloadCsv } from './financial-csv.js';

const route='#/admin/pagos';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function money(value,code) {
  const cents=BigInt(value);
  const whole=new Intl.NumberFormat('es-AR').format(cents/100n);
  return esc(`${code} ${whole},${String(cents%100n).padStart(2,'0')}`);
}

function csvExchangeRate(micros) {
  if (micros==null) return '';
  const value=String(micros).padStart(7,'0');
  return value.slice(0,-6)+','+value.slice(-6);
}

function contractLink(row,schoolLink) {
  return `<a href="#/admin/atencion?${new URLSearchParams({vista:'cuenta-grupal',id:row.id})}">${esc(row.codigo_contrato)}</a>
    <small>${schoolLink&&row.colegio_id?`<a href="${esc(schoolLink(row.colegio_id))}">${esc(row.colegio)}</a>`:esc(row.colegio||row.titulo)}</small>`;
}

function portfolioTotals(rows) {
  const aggregate=new Map();
  const amountFields=['cobrado','recargos','saldo','vencido','por_vencer','proyectado'];
  for(const row of rows) {
    const totals=aggregate.get(row.moneda)||{cuentas:0,con_vencidas:0};
    totals.cuentas+=row.cuentas;
    totals.con_vencidas+=row.con_vencidas;
    for(const field of amountFields) totals[field]=(totals[field]||0n)+BigInt(row[field]);
    aggregate.set(row.moneda,totals);
  }
  return `<tfoot>${[...aggregate].sort(([a],[b])=>a.localeCompare(b)).map(([currency,total])=>`<tr>
    <th scope="row">Total filtrado</th><td>${esc(currency)}</td><td>${total.cuentas}</td><td>${total.con_vencidas}</td>
    ${amountFields.map(field=>`<td>${money(total[field],currency)}</td>`).join('')}</tr>`).join('')}</tfoot>`;
}

function monthlyForecast(rows) {
  if (!rows.length) return '<p>No hay cuotas próximas pendientes en el período.</p>';
  const month=new Intl.DateTimeFormat('es-AR',{month:'long',year:'numeric',timeZone:'UTC'});
  return `<div class="admin-pasajeros-table-wrap"><table class="admin-pasajeros-table">
    <caption>Próximos vencimientos por mes</caption>
    <thead><tr><th scope="col">Mes</th><th scope="col">Moneda</th><th scope="col">Cuotas</th><th scope="col">Pendiente</th></tr></thead>
    <tbody>${rows.map(row=>`<tr><td>${month.format(new Date(row.mes+'-01T00:00:00Z'))}</td><td>${esc(row.moneda)}</td>
      <td>${row.cuotas}</td><td>${money(row.pendiente,row.moneda)}</td></tr>`).join('')}</tbody>
  </table></div>`;
}

function financialEvents(rows) {
  if(!rows.length) return '<p>Sin refinanciaciones, devoluciones ni cupos para estos filtros.</p>';
  return `<div class="admin-pasajeros-table-wrap"><table class="admin-pasajeros-table">
    <thead><tr><th scope="col">Contrato</th><th scope="col">Refinanciaciones</th><th scope="col">Devoluciones en pesos</th>
      <th scope="col">Cupos liberados confirmados</th></tr></thead>
    <tbody>${rows.map(row=>`<tr><td>${contractLink(row)}</td>
      <td>${row.pendientes??0} pendientes · ${row.autorizadas??0} autorizadas<br>${row.aplicadas??0} aplicadas en el período</td>
      <td>${money(row.pendiente??'0','ARS')} pendientes<br>${money(row.pagado??'0','ARS')} pagados en el período</td>
      <td>${row.liberados===null?'Sin cálculo confirmado':`${row.asignados} de ${row.liberados} asignados`}</td></tr>`).join('')}</tbody>
  </table></div>`;
}

export async function mountPortfolio(root,params) {
  const filters=new URLSearchParams();
  for(const key of ['q','desde','hasta','colegio','temporada']) if(params.get(key)) filters.set(key,params.get(key));
  root.innerHTML=`<a href="${route}">Volver a Pagos</a><h1>Cartera estudiantil</h1><p role="status">Consultando cuentas…</p>`;
  try {
    const response=await fetch('/api/admin/finanzas/cartera?'+filters,{cache:'no-store'});
    const data=await response.json().catch(()=>null);
    if(!response.ok||!data) throw new Error(data?.error||'No pudimos consultar la cartera.');
    if(!root.isConnected) return;
    const schoolLink=id=>route+'?'+new URLSearchParams({
      informe:'cartera',desde:data.desde,hasta:data.hasta,...(id?{colegio:id}:{}),
      ...(filters.has('temporada')?{temporada:filters.get('temporada')}:{})
    });
    const school=filters.get('colegio');
    const returnFilters=new URLSearchParams(filters);
    returnFilters.set('informe','cartera');
    returnFilters.set('desde',data.desde);
    returnFilters.set('hasta',data.hasta);
    const returnPortfolio=route+'?'+returnFilters;
    root.innerHTML=`<a href="${route}">Volver a Pagos</a><h1>Cartera estudiantil</h1>
      ${school?`<p>Colegio seleccionado${data.filas[0]?.colegio?' · '+esc(data.filas[0].colegio):''}. <a href="${esc(schoolLink())}">Ver todos los colegios</a></p>`:''}
      <form class="academic-toolbar">
        ${school?`<input type="hidden" name="colegio" value="${esc(school)}">`:''}
        <label>Contrato, colegio o destino<input name="q" type="search" maxlength="100" value="${esc(filters.get('q'))}"></label>
        <label>Temporada del viaje<input name="temporada" inputmode="numeric" maxlength="4" pattern="[1-9][0-9]{3}" placeholder="Todas" value="${esc(filters.get('temporada'))}"></label>
        <label>Desde<input name="desde" type="date" required value="${esc(data.desde)}"></label>
        <label>Hasta<input name="hasta" type="date" required value="${esc(data.hasta)}"></label>
        <button type="submit" class="admin-pasajeros-primary admin-filter-button">Filtrar</button>
      </form>
      ${data.filas.length?'<button type="button" class="admin-secondary-action" data-export-portfolio>Exportar cartera en CSV</button>':''}
      <p>Cobros confirmados y próximas cuotas pendientes dentro del período. Los saldos, las cuotas vencidas y el total por vencer corresponden al ${esc(data.fecha)}.</p>
      ${data.filas.some(row=>BigInt(row.sin_imputar||0)>0n)?'<p>Los cobros sin imputar ya se descontaron del saldo actual. Las cuotas conservan su importe pendiente hasta que Caja asigne el cobro.</p>':''}
      ${data.filas.length?`<div class="admin-pasajeros-table-wrap"><table class="admin-pasajeros-table" aria-label="Cartera por contrato">
        <thead><tr><th scope="col">Contrato</th><th scope="col">Moneda</th><th scope="col">Cuentas</th><th scope="col">Con cuotas vencidas</th>
        <th scope="col">Cobrado en el período</th><th scope="col">Recargos cobrados</th><th scope="col">Saldo actual</th><th scope="col">Cuotas vencidas</th><th scope="col">Total por vencer</th><th scope="col">Próximas cuotas del período</th></tr></thead>
        <tbody>${data.filas.map(row=>`<tr><td>${contractLink(row,school?null:schoolLink)}</td><td>${esc(row.moneda)}</td><td>${row.cuentas}</td><td>${row.con_vencidas?`<a href="#/admin/atencion?${esc(new URLSearchParams({vista:'mora',contrato:row.id}))}">${row.con_vencidas}<span class="sr-only"> con cuotas vencidas del contrato ${esc(row.codigo_contrato)}</span></a>`:'0'}</td>
          <td>${money(row.cobrado,row.moneda)}
          ${BigInt(row.pendiente_acreditar||0)>0n? `<small><a href="#/admin/caja?${esc(new URLSearchParams({panel:'transferencias',estado:'pendiente',
            unidadTransferencia:'estudiantil',contratoTransferencia:row.id,cobradoDesde:data.desde,cobradoHasta:data.hasta,volverCartera:returnPortfolio}))}">Transferencias por acreditar: ${money(row.pendiente_acreditar,row.moneda)}</a></small>`:''}</td><td>${money(row.recargos||0,row.moneda)}</td><td>${money(row.saldo,row.moneda)}
          ${BigInt(row.sin_imputar||0)>0n?`<small><a href="#/admin/atencion?${esc(new URLSearchParams({vista:'pasajeros',contrato:row.id,pendiente:'imputacion'}).toString())}">Sin imputar: ${money(row.sin_imputar,row.moneda)}</a></small>`:''}</td>
          <td>${money(row.vencido,row.moneda)}</td><td>${money(row.por_vencer,row.moneda)}</td><td>${money(row.proyectado,row.moneda)}</td></tr>`).join('')}</tbody>
        ${portfolioTotals(data.filas)}
      </table></div>` :'<p>No hay cuentas ni cobros para estos filtros.</p>'}
      ${data.filas.some(row=>BigInt(row.pendiente_acreditar||0)>0n)?'<p>El total cobrado incluye transferencias registradas cuya acreditación todavía está pendiente. <a href="#/admin/caja?panel=transferencias">Abrir conciliaciones en Caja</a></p>':''}
      ${monthlyForecast(data.proyeccionMensual||[])}
      ${data.proyeccionMensual?.length?'<button type="button" class="admin-secondary-action" data-export-forecast>Exportar próximos vencimientos en CSV</button>':''}
      ${(data.anulaciones?.length||data.anulacionesSinFecha?.length)?'<button type="button" class="admin-secondary-action" data-export-reversals>Exportar detalle de anulaciones en CSV</button>':''}
      ${data.anulaciones?.length?`<h2>Anulaciones registradas en el período</h2>
        <div class="admin-pasajeros-table-wrap"><table class="admin-pasajeros-table" aria-label="Anulaciones por contrato">
          <thead><tr><th scope="col">Contrato</th><th scope="col">Moneda</th><th scope="col">Cobros anulados</th><th scope="col">Importe anulado</th></tr></thead>
          <tbody>${data.anulaciones.map(row=>`<tr><td>${contractLink(row)}</td><td>${esc(row.moneda)}</td>
            <td>${row.cantidad}</td><td>${money(row.monto,row.moneda)}</td></tr>`).join('')}</tbody>
        </table></div>`:''}
      ${data.anulacionesSinFecha?.length?`<h2>Cobros anulados sin fecha de anulación</h2>
        <p>Este listado usa la fecha del cobro original como filtro.</p>
        <div class="admin-pasajeros-table-wrap"><table class="admin-pasajeros-table" aria-label="Cobros anulados sin fecha de anulación">
          <thead><tr><th scope="col">Contrato</th><th scope="col">Moneda</th><th scope="col">Cobros anulados</th><th scope="col">Importe anulado</th></tr></thead>
          <tbody>${data.anulacionesSinFecha.map(row=>`<tr><td>${contractLink(row)}</td><td>${esc(row.moneda)}</td>
            <td>${row.cantidad}</td><td>${money(row.monto,row.moneda)}</td></tr>`).join('')}</tbody>
        </table></div>`:''}
      <h2>Refinanciaciones, devoluciones y liberados</h2>
      ${(data.movimientos.length||data.anulaciones?.length)?'<button type="button" class="admin-secondary-action" data-export-financial-events>Exportar movimientos de cartera en CSV</button>':''}
      ${financialEvents(data.movimientos)}<p data-portfolio-export-status role="status"></p>`;
    function bindExport(selector,kind,writeCsv) {
      const button=root.querySelector(selector);
      if(!button) return;
      button.onclick=async()=>{
        const status=root.querySelector('[data-portfolio-export-status]');
        button.disabled=true;
        status.textContent='Preparando la exportación…';
        try {
          const query=new URLSearchParams(filters);
          query.set('desde',data.desde);
          query.set('hasta',data.hasta);
          query.set('exportar',kind);
          const response=await fetch('/api/admin/finanzas/cartera?'+query,{cache:'no-store'});
          const report=await response.json().catch(()=>null);
          if(!response.ok||!report) throw new Error(report?.error||'No pudimos exportar la cartera.');
          if(button.isConnected) {
            writeCsv(report);
            status.textContent='Exportación preparada.';
          }
        } catch(error) {
          if(button.isConnected) status.textContent=error instanceof TypeError?'No pudimos completar la consulta. Revisá la conexión.':error.message;
        } finally {
          button.disabled=false;
        }
      };
    }
    bindExport('[data-export-portfolio]','cartera',data=>{
      downloadCsv('cartera-estudiantil.csv',[
        ['Fecha de saldo','Desde','Hasta','Contrato','Colegio o producto','Moneda','Cuentas','Con cuotas vencidas',
          'Cobrado en el período','Saldo actual','Sin imputar','Cuotas vencidas','Total por vencer','Próximas cuotas del período','Temporada del viaje','Transferencias por acreditar en el período','Recargos cobrados en el período'],
        ...data.filas.map(row=>[data.fecha,data.desde,data.hasta,csvText(row.codigo_contrato),
          csvText(row.colegio||row.titulo),csvText(row.moneda),row.cuentas,row.con_vencidas,
          ...[row.cobrado,row.saldo,row.sin_imputar,row.vencido,row.por_vencer,row.proyectado].map(csvMoney),row.temporada??'',csvMoney(row.pendiente_acreditar),csvMoney(row.recargos)])
      ]);
    });
    bindExport('[data-export-forecast]','vencimientos',report=>{
      downloadCsv('vencimientos-cartera-estudiantil.csv',[
        ['Fecha de saldo','Desde','Hasta','Mes','Moneda','Cuotas','Pendiente'],
        ...report.proyeccionMensual.map(row=>[report.fecha,report.desde,report.hasta,row.mes,
          csvText(row.moneda),row.cuotas,csvMoney(row.pendiente)])
      ]);
    });
    bindExport('[data-export-reversals]','anulaciones',report=>{
      downloadCsv('detalle-anulaciones-cartera.csv',[
        ['Contrato','ID del cobro','Fecha del cobro','Fecha de anulación','Acción','Moneda','Importe anulado',
          'Moneda recibida','Importe recibido','Cotización aplicada'],
        ...report.detalleAnulaciones.map(row=>[csvText(row.codigo_contrato),csvText(row.pago_id),
          row.fecha_cobro,row.fecha_anulacion,row.accion==='corregir_cobro_cerrado'?'Corrección de caja cerrada':'Anulación',
          csvText(row.moneda),csvMoney(row.monto),csvText(row.moneda_recibida),
          row.recibido_centavos==null?'':csvMoney(row.recibido_centavos),csvExchangeRate(row.cotizacion_micros)])
      ]);
    });
    bindExport('[data-export-financial-events]','movimientos',data=>{
      downloadCsv('movimientos-cartera-estudiantil.csv',[
        ['Desde','Hasta','Contrato','Colegio o producto','Temporada del viaje','Refinanciaciones pendientes',
          'Refinanciaciones autorizadas','Refinanciaciones aplicadas en el período','Devoluciones pendientes (ARS)',
          'Devoluciones registradas en el período (ARS)','Cupos confirmados','Cupos asignados'],
        ...data.movimientos.map(row=>[data.desde,data.hasta,csvText(row.codigo_contrato),csvText(row.colegio||row.titulo),
          row.temporada??'',row.pendientes??0,row.autorizadas??0,row.aplicadas??0,
          csvMoney(row.pendiente??'0'),csvMoney(row.pagado??'0'),row.liberados??'',row.asignados??'']),
        ...(data.anulaciones?.length?[[],
          ['Desde','Hasta','Contrato','Colegio o producto','Moneda','Cobros anulados','Importe anulado'],
          ...data.anulaciones.map(row=>[data.desde,data.hasta,csvText(row.codigo_contrato),csvText(row.colegio||row.titulo),
            csvText(row.moneda),row.cantidad,csvMoney(row.monto)])]:[])
      ]);
    });
    root.querySelector('form').onsubmit=event=>{
      event.preventDefault();
      const values=new URLSearchParams(new FormData(event.currentTarget));
      if(values.get('desde')>values.get('hasta')) {
        event.currentTarget.elements.hasta.setCustomValidity('La fecha final debe ser igual o posterior a la inicial.');
        event.currentTarget.reportValidity();
        return;
      }
      values.set('informe','cartera');
      location.hash=route+'?'+values;
    };
    root.querySelector('[name=hasta]').oninput=event=>event.currentTarget.setCustomValidity('');
    root.querySelector('[name=desde]').oninput=()=>root.querySelector('[name=hasta]').setCustomValidity('');
  } catch(error) {
    if(root.isConnected) {
      const status=root.querySelector('[role=status]');
      status.setAttribute('role','alert');
      status.textContent=error instanceof TypeError?'No pudimos completar la consulta. Revisá la conexión.':error.message;
      const retry=document.createElement('button');
      retry.type='button';
      retry.className='admin-secondary-action';
      retry.textContent='Reintentar consulta';
      retry.onclick=()=>void mountPortfolio(root,filters);
      const reset=document.createElement('a');
      reset.href=route+'?informe=cartera';
      reset.textContent='Restablecer filtros';
      status.after(retry,' ',reset);
    }
  }
}
