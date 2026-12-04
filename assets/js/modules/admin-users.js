const escape = value => String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const roles={admin:'Administrador',agencia:'Agencia',atencion:'Atención',caja:'Caja',vendedor:'Vendedor',operaciones:'Operaciones'};

export async function mount(root,{onSessionLost}={}) {
  let accounts=[];
  let editing=null;
  let loading=false;
  const request=async (url,input)=>{
    const response=await fetch(url,{cache:'no-store',...(input?{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)
    }:{})});
    if(response.status===401) {
      if(root.isConnected) onSessionLost?.();
      return null;
    }
    const data=await response.json();
    if(!response.ok) throw new Error(data.error||'No pudimos consultar las cuentas.');
    return data;
  };
  function render(message='') {
    root.innerHTML=`<div class="admin-pasajeros-table-head">
      <p>Administrá los nombres, la habilitación y los perfiles de las cuentas. Las claves se configuran en el servidor.</p>
      <button type="button" class="admin-secondary-action" data-users-refresh>Actualizar cuentas</button></div>
      <p data-users-message role="status">${escape(message)}</p>
      <div class="admin-pasajeros-table-wrap" tabindex="0" role="region" aria-label="Listado de cuentas"><table class="admin-pasajeros-table admin-users-table">
        <caption class="sr-only">Cuentas del panel</caption><thead><tr><th scope="col">Cuenta</th><th scope="col">Nombre</th>
        <th scope="col">Perfil</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
        <tbody>${accounts.map(account=>`<tr><th scope="row">${escape(account.usuario)}</th>
          <td>${escape(account.nombre)}</td><td>${escape(roles[account.perfil]||account.perfil)}<br><small>${account.origen_perfil==='panel'?'Definido en el panel':'Configuración del servidor'}</small></td>
          <td>${account.activo&&account.configurada?'Habilitada':!account.activo?'Deshabilitada':'Pendiente de clave en el servidor'}</td>
          <td><button type="button" class="admin-secondary-action" data-user-edit="${escape(account.usuario)}" aria-label="Editar cuenta ${escape(account.usuario)}">Editar</button></td></tr>`).join('')}</tbody>
      </table></div><div data-users-form></div>`;
    root.querySelector('[data-users-refresh]').onclick=()=>void load();
    for(const button of root.querySelectorAll('[data-user-edit]')) button.onclick=()=>{
      editing=accounts.find(account=>account.usuario===button.dataset.userEdit);
      renderForm();
    };
  }
  function renderForm() {
    const area=root.querySelector('[data-users-form]');
    area.innerHTML=`<form class="admin-pasajeros-form admin-users-form" data-user-form>
      <h3>Editar cuenta ${escape(editing.usuario)}</h3>
      <p>Al guardar cambios se cierran las sesiones de esta cuenta.</p>
      <fieldset><label>Nombre<input name="nombre" value="${escape(editing.nombre)}" required minlength="2" maxlength="120" autocomplete="off"></label>
      ${editing.usuario!=='admin'?`<label>Perfil<select name="perfil">
        <option value="" ${editing.perfil_asignado===null?'selected':''}>Usar perfil del servidor (${escape(roles[editing.perfil_servidor]||editing.perfil_servidor)})</option>
        ${Object.entries(roles).filter(([value])=>value!=='admin').map(([value,label])=>`<option value="${value}" ${editing.perfil_asignado===value?'selected':''}>${escape(label)}</option>`).join('')}
      </select></label>`:''}
      <label><input name="activo" type="checkbox" ${editing.activo?'checked':''} ${editing.usuario==='admin'?'disabled':''}> Cuenta habilitada</label>
      ${editing.usuario==='admin'?'<p>Administración debe permanecer habilitada.</p>':''}
      <div class="admin-pasajeros-form-actions"><button type="submit" class="admin-pasajeros-primary-button">Guardar cuenta</button>
      <button type="button" class="admin-pasajeros-secondary-button" data-user-cancel>Cancelar</button></div></fieldset>
      <p data-user-error role="alert"></p></form>`;
    area.querySelector('[name=nombre]').focus();
    area.querySelector('[data-user-cancel]').onclick=()=>{editing=null;area.replaceChildren();};
    area.querySelector('form').onsubmit=async event=>{
      event.preventDefault();
      const form=event.currentTarget;
      const fieldset=form.querySelector('fieldset');
      if(fieldset.disabled) return;
      const data={nombre:form.elements.nombre.value,activo:form.elements.activo.checked,version:editing.version};
      if(form.elements.perfil) data.perfil=form.elements.perfil.value || null;
      const account=editing;
      fieldset.disabled=true;
      try {
        const result=await request('/api/admin/usuarios/'+encodeURIComponent(account.usuario),data);
        if(!root.isConnected||!result) return;
        if(result.sesion_revocada) {onSessionLost?.();return;}
        accounts=accounts.map(row=>row.usuario===account.usuario?result.cuenta:row);
        editing=null;
        render(result.cambiada?'Cuenta guardada. Se cerraron sus sesiones anteriores.':'La cuenta ya tiene esos datos.');
      } catch(error) {
        if(form.isConnected) form.querySelector('[data-user-error]').textContent=error.message;
      } finally {fieldset.disabled=false;}
    };
  }
  async function load() {
    if(loading) return;
    if(editing && !window.confirm('¿Descartar los cambios de la cuenta y actualizar la lista?')) return;
    loading=true;
    const refresh=root.querySelector('[data-users-refresh]');
    if(refresh) refresh.disabled=true;
    try {
      const data=await request('/api/admin/usuarios');
      if(!root.isConnected||!data) return;
      accounts=data.cuentas;
      editing=null;
      render();
    } catch(error) {
      if(root.isConnected) {
        const message=root.querySelector('[data-users-message]');
        if(message) {message.setAttribute('role','alert');message.textContent=error.message;}
        else {
          root.innerHTML='<p data-users-message role="alert"></p><button type="button" class="admin-secondary-action" data-users-refresh>Reintentar cuentas</button>';
          root.querySelector('[data-users-message]').textContent=error.message;
          root.querySelector('[data-users-refresh]').onclick=()=>void load();
        }
      }
    } finally {loading=false;if(refresh)refresh.disabled=false;}
  }
  await load();
}
