const endpoint='/api/admin/configuracion/cuentas-bancarias';
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const href=filters=>'#/admin/configuracion?'+new URLSearchParams({vista:'cuentas-financieras',...filters});

const mounts=new WeakMap();

export async function mountBankAccounts(root,params) {
  const token={},hash=location.hash;
  mounts.set(root,token);
  let sessionLost=false;
  const active=()=>root.isConnected&&mounts.get(root)===token&&location.hash===hash&&!sessionLost;
  const discard=response=>{void response.body?.cancel().catch(()=>{});};
  async function request(query,body) {
    if(!active()) return null;
    let response,data;
    try {
      response=await fetch(endpoint+query,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
      if(!active()) {discard(response);return null;}
      if(response.status===401) {
        discard(response);sessionLost=true;
        window.dispatchEvent(new Event('eaa-admin-session-lost'));
        return null;
      }
      data=await response.json();
    } catch {throw new Error('No pudimos confirmar la operación. Revisá los datos y volvé a intentar.');}
    if(!active()) return null;
    if(!response.ok) throw new Error(data.error||'No pudimos consultar las cuentas bancarias.');
    return data;
  }
  const filters={q:params.get('q')||'',estado:params.get('estado')||'',moneda:params.get('moneda')||''};
  const offset=Number(params.get('offset')||0);
  async function load(message='') {
    if(!active()) return;
    root.innerHTML='<p role="status">Consultando cuentas bancarias…</p>';
    let data;
    try {data=await request('?'+new URLSearchParams({...filters,offset}));}
    catch(error) {
      if(active()) {
        root.innerHTML=`<h1>Cuentas financieras</h1><p role="alert">${esc(error.message)}</p><button class="at-button at-secondary" type="button" data-retry>Volver a consultar</button>`;
        root.querySelector('[data-retry]').onclick=()=>load();
      }
      return;
    }
    if(!active()||!data) return;
    root.innerHTML=`<h1>Cuentas financieras</h1>
      <p>Administrá las cuentas bancarias de la agencia y su moneda.</p>
      <p><a class="at-button at-secondary" href="#/admin/configuracion?vista=totales-cuentas">Consultar totales conciliados</a></p>
      <form class="admin-pasajeros-form" data-bank-filter><fieldset class="admin-payment-fields"><legend>Buscar cuentas</legend>
        <label>Nombre, banco o referencia<input name="q" type="search" maxlength="100" value="${esc(filters.q)}"></label>
        <label>Moneda<input name="moneda" maxlength="3" pattern="[A-Za-z]{3}" value="${esc(filters.moneda)}" placeholder="ARS"></label>
        <label>Estado<select name="estado" aria-label="Estado"><option value="">Todas</option><option value="activa" ${filters.estado==='activa'?'selected':''}>Activas</option><option value="inactiva" ${filters.estado==='inactiva'?'selected':''}>Inactivas</option></select></label>
        <div><button type="submit" class="at-button at-secondary">Buscar</button></div></fieldset></form>
      <div class="admin-actions-row"><button type="button" class="at-button admin-pasajeros-primary" data-bank-create>Nueva cuenta bancaria</button></div>
      <p role="status" data-bank-status>${esc(message)}</p><div data-bank-editor></div>
      ${data.cuentas.length?`<div class="at-table-scroll" tabindex="0" role="region" aria-label="Cuentas bancarias"><table>
        <thead><tr><th scope="col">Nombre</th><th scope="col">Moneda</th><th scope="col">Banco</th><th scope="col">Referencia</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
        <tbody>${data.cuentas.map(row=>`<tr><td><strong>${esc(row.nombre)}</strong></td><td>${esc(row.moneda)}</td><td>${esc(row.banco)||'—'}</td><td>${esc(row.referencia)||'—'}</td><td>${row.activa?'Activa':'Inactiva'}</td><td><button type="button" class="at-button at-secondary" data-bank-edit="${esc(row.id)}" aria-label="Editar ${esc(row.nombre)}">Editar</button></td></tr>`).join('')}</tbody></table></div>`:'<p>No encontramos cuentas para esta búsqueda.</p>'}
      <nav aria-label="Páginas de cuentas">${offset?`<a class="at-button at-secondary" href="${esc(href({...filters,offset:Math.max(0,offset-40)}))}">Anterior</a>`:''}
        ${data.siguiente!==null?`<a class="at-button at-secondary" href="${esc(href({...filters,offset:data.siguiente}))}">Siguiente</a>`:''}</nav>`;
    root.querySelector('[data-bank-filter]').onsubmit=event=>{
      event.preventDefault();
      if(!active()) return;
      location.hash=href(Object.fromEntries(new FormData(event.currentTarget)));
    };
    const editor=root.querySelector('[data-bank-editor]');
    function edit(row,trigger) {
      if(!active()) return;
      const id=row?.id||crypto.randomUUID();
      editor.innerHTML=`<form class="admin-pasajeros-form" data-bank-form><fieldset class="admin-payment-fields">
        <legend>${row?'Editar cuenta bancaria':'Nueva cuenta bancaria'}</legend>
        <label>Nombre<input name="nombre" required minlength="2" maxlength="120" value="${esc(row?.nombre)}"></label>
        <label>Moneda<input name="moneda" required maxlength="3" pattern="[A-Za-z]{3}" value="${esc(row?.moneda||'ARS')}" aria-describedby="bank-currency-help"></label>
        <p id="bank-currency-help">Usá el código de tres letras de la moneda, por ejemplo ARS o USD.</p>
        <label>Banco (opcional)<input name="banco" maxlength="120" value="${esc(row?.banco)}"></label>
        <label>Referencia (opcional)<input name="referencia" maxlength="150" value="${esc(row?.referencia)}"></label>
        <label>Estado<select name="activa" aria-label="Estado"><option value="true" ${row?.activa!==false?'selected':''}>Activa</option><option value="false" ${row?.activa===false?'selected':''}>Inactiva</option></select></label>
        <div><button type="submit" class="at-button">Guardar cuenta</button> <button type="button" class="at-button at-secondary" data-bank-cancel>Cancelar</button></div>
        </fieldset><p role="alert"></p></form>`;
      const form=editor.querySelector('form'),fieldset=form.querySelector('fieldset');
      form.elements.nombre.focus();
      form.querySelector('[data-bank-cancel]').onclick=()=>{editor.replaceChildren();trigger.focus();};
      form.onsubmit=async event=>{
        event.preventDefault();
        if(!active()||fieldset.disabled) return;
        const values=Object.fromEntries(new FormData(form));
        fieldset.disabled=true;
        form.querySelector('[role=alert]').textContent='';
        try {
          const result=await request('',{...values,id,version:row?.version??null,activa:values.activa==='true'});
          if(active()&&result) await load('Cuenta guardada.');
        } catch(error) {
          if(active()&&form.isConnected) form.querySelector('[role=alert]').textContent=error.message;
        } finally {fieldset.disabled=false;}
      };
    }
    root.querySelector('[data-bank-create]').onclick=event=>edit(null,event.currentTarget);
    for(const button of root.querySelectorAll('[data-bank-edit]')) button.onclick=()=>edit(data.cuentas.find(row=>row.id===button.dataset.bankEdit),button);
  }
  await load();
}
