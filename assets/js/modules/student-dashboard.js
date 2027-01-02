const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const amount=value=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(Number(value)/100);
const day=value=>value.split('-').reverse().join('/');
const longDay=value=>{const text=new Date(value+'T12:00:00Z').toLocaleDateString('es-AR',{timeZone:'UTC',weekday:'long',day:'numeric',month:'long',year:'numeric'});return text.charAt(0).toUpperCase()+text.slice(1);};
const time=value=>new Date(value).toLocaleString('es-AR',{timeZone:'America/Argentina/Cordoba',dateStyle:'short',timeStyle:'short',hourCycle:'h23'});
const attention='#/admin/atencion?vista=';
const destinations={
  ficha_adhesion: ['Inscripción',attention+'fichas'],
  contrato_grupal: ['Contrato grupal',attention+'cuenta-grupal'],
  caja: ['Caja','#/admin/caja'],
  pago_manual: ['Cobro','#/admin/caja'],
  solicitud_baja: ['Baja',attention+'bajas','bajas'],
  solicitud_refinanciacion: ['Refinanciación',attention+'refinanciaciones','refinanciaciones'],
  pasajero: ['Pasajero',attention+'pasajeros','cuenta']
};
const actions={
  abrir:'Apertura',cerrar:'Cierre',reabrir:'Reapertura',egreso:'Egreso registrado',registrar_devolucion:'Devolución registrada',
  crear:'Registrado',anular:'Anulado',corregir_cobro_cerrado:'Corrección de cierre',conciliar_transferencia:'Transferencia conciliada',
  revisada:'Revisada',observada:'Observada',aprobada:'Aprobada',duplicada:'Duplicada',
  registrar:'Solicitud registrada',autorizada:'Autorización registrada',rechazada:'Solicitud rechazada',
  aplicar:'Aplicada',reemplazar_autorizacion:'Autorización reemplazada',registrar_autorizacion:'Autorización registrada',
  registrar_rechazo:'Solicitud rechazada',preparar_liquidacion:'Liquidación preparada',aprobar_liquidacion:'Liquidación aprobada',
  ejecutar_baja:'Baja ejecutada',completar_liquidacion:'Liquidación registrada',cancelar_solicitud:'Solicitud cancelada',rehabilitar_viaje:'Rehabilitado para viajar',
  actualizar_suscriptores:'Suscriptores actualizados',registrar_condiciones_firmadas:'Condiciones firmadas registradas',registrar_adenda_firmada:'Adenda firmada registrada'
};

function activityLink(event) {
  const [label,fallback,section]=destinations[event.entidad];
  const href=event.pasajero_id&&section
    ?attention+'pasajeros&'+new URLSearchParams({id:event.pasajero_id,seccion:section})
    :fallback;
  return `<a href="${escape(href)}">${label} · ${escape(actions[event.accion]||event.accion.replaceAll('_',' '))}</a>`;
}

export async function mountStudentDashboard(root,renderShell) {
  renderShell('<section class="admin-turismo-panel admin-overview admin-student-dashboard"><h1>Inicio estudiantil</h1><p role="status">Consultando el tablero…</p></section>');
  const shell=root.querySelector('.admin-overview');
  try {
    const response=await fetch('/api/admin/inicio-estudiantil',{cache:'no-store'});
    const data=await response.json().catch(()=>null);
    if (!response.ok||!data) throw new Error(data?.error||'No pudimos consultar el tablero.');
    if (!shell.isConnected) return;
    const {indicadores:i,salidas,reuniones=[],actividad}=data;
    const summary=[
      ['Contratos activos',i.contratos_activos,attention+'cuenta-grupal&estado=activo'],
      ['Pasajeros activos',i.pasajeros_activos,attention+'pasajeros'],
      ['Cobrado hoy',amount(i.cobrado_hoy),'#/admin/caja'],
      ['Cobrado este mes',amount(i.cobrado_mes),'#/admin/caja']
    ];
    // El cuarto valor es la cantidad cruda: si es mayor que cero, la tarjeta se destaca como pendiente.
    const pending=[
      ['Inscripciones por resolver',i.fichas_por_resolver,attention+'fichas',i.fichas_por_resolver],
      ['Contratos por completar',i.contratos_por_completar,attention+'cuenta-grupal&estado=borrador',i.contratos_por_completar],
      ['Saldo de cuotas vencidas',amount(i.deuda_vencida),attention+'mora',i.deuda_vencida],
      ['Pasajeros sin plan confirmado',i.sin_cuenta,attention+'pasajeros&pendiente=plan',i.sin_cuenta],
      ['Transferencias pendientes de conciliar',i.transferencias_pendientes,'#/admin/caja?panel=transferencias&estado=pendiente&unidadTransferencia=estudiantil',i.transferencias_pendientes],
      ['Pasajeros con documentación general pendiente',i.documentos_pendientes,attention+'pasajeros&pendiente=documentacion',i.documentos_pendientes]
    ];
    const tile=([title,value,url,count])=>`
        <article${count===undefined?'':Number(count)>0?' data-pendiente':' data-al-dia'}><a href="${escape(url)}" aria-label="${escape(title)}" aria-description="${escape(value)}">
          <span>${escape(title)}</span><strong>${escape(value)}</strong>
        </a></article>`;
    const alert=(href,label,count)=>`<li${Number(count)>0?' data-pendiente':''}><a href="${href}">${label}</a><strong>${count}</strong></li>`;
    shell.innerHTML=`<div class="admin-dashboard-head"><div><h1>Inicio estudiantil</h1><p><time datetime="${escape(i.fecha)}">${escape(longDay(i.fecha))}</time></p></div><div class="admin-payment-actions"><a class="admin-secondary-action" href="#/admin/pagos?informe=cartera">Reporte de cartera</a><a class="admin-secondary-action" href="#/admin/caja?panel=cierres">Informe de cierres de Caja</a></div></div>
      <section class="admin-student-group" aria-labelledby="inicio-resumen"><h2 id="inicio-resumen">Resumen</h2>
        <div class="admin-payment-dashboard admin-student-indicators admin-student-summary">${summary.map(tile).join('')}</div></section>
      <section class="admin-student-group" aria-labelledby="inicio-pendientes"><h2 id="inicio-pendientes">Para resolver</h2>
        <div class="admin-payment-dashboard admin-student-indicators">${pending.map(tile).join('')}</div></section>
      <section><h2>Alertas administrativas</h2><ul class="admin-todo admin-student-alerts">
        ${alert(attention+'recordatorios&amp;plazo=hoy','Recordatorios de Atención para hoy',i.recordatorios_hoy)}
        ${alert('#/admin/caja?panel=comprobantes','Comprobantes de transferencia por revisar',i.comprobantes_pendientes)}
        ${alert(attention+'refinanciaciones&amp;estado=pendiente','Refinanciaciones por decidir',i.refinanciaciones_pendientes)}
        ${alert(attention+'refinanciaciones&amp;estado=autorizada','Refinanciaciones por aplicar',i.refinanciaciones_autorizadas)}
        ${alert(attention+'bajas','Solicitudes de baja pendientes',i.bajas_pendientes)}
        ${alert('#/admin/caja?panel=cierres&amp;diferencia=1','Cierres de Caja con diferencias',i.cierres_con_diferencias)}
        ${alert('#/admin/caja?panel=devoluciones','Devoluciones pendientes de registrar',i.devoluciones_pendientes)}
      </ul></section>
      <section aria-label="Próximas reuniones"><h2>Próximas reuniones</h2>
        ${reuniones.length?`<ul class="admin-todo">${reuniones.map(r=>`<li>
          <a href="#/admin/comercial?${escape(new URLSearchParams({id:r.oportunidad_id}))}">${escape(r.titulo)} · ${escape(r.colegio)}</a>
          <span>${escape(r.lugar)} · ${escape(r.vendedor)}</span><strong>${escape(time(r.fecha_hora))}</strong>
        </li>`).join('')}</ul>`:'<p>No hay reuniones programadas.</p>'}
      </section>
      <section><h2>Próximas salidas</h2>
        ${salidas.length?`<ul class="admin-todo">${salidas.map(s=>`<li><a href="#/admin/operaciones${s.contingente?'?'+new URLSearchParams({salida:s.id,estado:'proximas'}):'?estado=proximas'}">${escape(s.titulo)}${s.contingente?' · '+escape(s.contingente):''}</a><strong>${day(s.salida)}</strong></li>`).join('')}</ul>`:'<p>No hay salidas con fecha programada.</p>'}
      </section>
      <section><h2>Actividad reciente</h2>
        ${actividad.length?`<ul class="admin-todo">${actividad.map(e=>`<li>${activityLink(e)}
          <span>${escape(e.actor_username)} · ${escape(time(e.created_at))}</span></li>`).join('')}</ul>`:'<p>Todavía no hay actividad registrada.</p>'}
      </section>`;
  } catch(error) {
    if (!shell.isConnected) return;
    shell.innerHTML='<h1>Inicio estudiantil</h1><p role="alert"></p><button type="button" class="admin-secondary-action">Volver a consultar</button>';
    shell.querySelector('[role=alert]').textContent=error.message;
    shell.querySelector('button').onclick=()=>mountStudentDashboard(root,renderShell);
  }
}
