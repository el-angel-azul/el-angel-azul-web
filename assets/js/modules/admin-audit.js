const route='#/admin/configuracion';
const mounts=new WeakMap();
const discardResponse=response=>{void response.body?.cancel().catch(()=>{});};
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const label=value=>String(value).replaceAll('_',' ');
const date=new Intl.DateTimeFormat('es-AR',{
  timeZone:'America/Argentina/Cordoba',dateStyle:'short',timeStyle:'short',hourCycle:'h23'
});

export async function mountAdminAudit(root,params) {
  const token=Symbol(),view=location.hash;mounts.set(root,token);
  let sessionLost=false;
  const active=()=>!sessionLost&&root.isConnected&&mounts.get(root)===token&&location.hash===view;
  const filters=new URLSearchParams();
  for(const key of ['usuario','entidad','accion','registro','antes']) {
    if(params.get(key)) filters.set(key,params.get(key));
  }
  const imports=['importaciones_locales','importacion_historica_local','importacion_revisiones_local','importacion_contrato_historico_local','importacion_numeracion_historica_local'].includes(filters.get('entidad'));
  root.innerHTML=`<h2>${imports?'Historial de importaciones locales':'Auditoría'}</h2>
    <form class="at-search">
      <label>Usuario<input name="usuario" maxlength="80" value="${esc(filters.get('usuario'))}" placeholder="Por ejemplo, agente1" autocomplete="off"></label>
      <label>Entidad<input name="entidad" maxlength="80" value="${esc(filters.get('entidad'))}" placeholder="Por ejemplo, caja"></label>
      <label>Acción<input name="accion" maxlength="80" value="${esc(filters.get('accion'))}" placeholder="Por ejemplo, cerrar"></label>
      <label>Identificador del registro<input name="registro" maxlength="36" value="${esc(filters.get('registro'))}"></label>
      <button type="submit" class="at-button admin-filter-button">Buscar cambios</button>
    </form><div data-audit-results aria-live="polite"><p role="status">Consultando eventos…</p></div>`;
  root.querySelector('form').onsubmit=event=>{
    event.preventDefault();
    if(!active())return;
    const values=new URLSearchParams(new FormData(event.currentTarget));
    values.set('vista','auditoria');
    location.hash=route+'?'+values;
  };
  const result=root.querySelector('[data-audit-results]');
  try {
    const response=await fetch('/api/admin/auditoria?'+filters,{cache:'no-store'});
    if(!active()){discardResponse(response);return;}
    if(response.status===401) {
      discardResponse(response);sessionLost=true;window.dispatchEvent(new Event('eaa-admin-session-lost'));return;
    }
    const data=await response.json().catch(()=>null);
    if(!active())return;
    if(!response.ok||!data) throw new Error(data?.error||'No pudimos consultar la auditoría.');
    if(!active()) return;
    const next=new URLSearchParams(filters);
    const start=new URLSearchParams(filters);
    next.set('vista','auditoria');
    start.set('vista','auditoria');
    start.delete('antes');
    if(data.siguiente)next.set('antes',data.siguiente);
    result.innerHTML=`${data.eventos.length?`<div class="admin-pasajeros-table-wrap"><table class="admin-pasajeros-table">
      <caption>Eventos registrados</caption><thead><tr><th scope="col">Fecha</th><th scope="col">Usuario</th>
      <th scope="col">Entidad</th><th scope="col">Acción</th><th scope="col">Identificador</th><th scope="col">Detalle</th></tr></thead>
      <tbody>${data.eventos.map(row=>`<tr><td>${date.format(new Date(row.created_at))}</td><td>${esc(row.usuario)}</td>
        <td>${esc(label(row.entidad))}</td><td>${esc(label(row.accion))}</td><td>${esc(row.entidad_id||'—')}</td><td>${esc(row.resumen||'—')}</td></tr>`).join('')}</tbody>
      </table></div>`:'<p>No hay eventos con estos filtros.</p>'}
      ${filters.has('antes')?`<a class="at-button at-secondary" href="${esc(route+'?'+start)}">Volver al inicio</a>`:''}
      ${data.siguiente?`<a class="at-button at-secondary" href="${esc(route+'?'+next)}">Ver eventos anteriores</a>`:''}`;
  } catch(error) {
    if(active()) {
      const message=result.querySelector('p');
      message.setAttribute('role','alert');
      message.textContent=error.message;
    }
  }
}
