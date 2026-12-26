const escape = value => String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const roles={admin:'Administrador',agencia:'Agencia',atencion:'Atención',atencion_turismo:'Atención y Turismo',caja:'Caja',vendedor:'Vendedor',operaciones:'Operaciones',total:'Total',tesoreria:'Caja (con administración)',administracion:'Administración'};
// Los perfiles que hoy se asignan. Los anteriores siguen en las cuentas que ya los tienen.
const current=['total','tesoreria','administracion','atencion','atencion_turismo'];
const options=(keep,selected)=>Object.entries(roles).filter(([value])=>current.includes(value)||value===keep)
  .map(([value,label])=>`<option value="${value}" ${selected===value?'selected':''}>${escape(label)}</option>`).join('');

const mounts=new WeakMap();

export async function mount(root,{onSessionLost}={}) {
  const token={},hash=location.hash;
  mounts.set(root,token);
  let sessionLost=false;
  const active=()=>root.isConnected&&mounts.get(root)===token&&location.hash===hash&&!sessionLost;
  const lost=()=>{if(active()){sessionLost=true;onSessionLost?.();}};
  const discard=response=>{void response.body?.cancel().catch(()=>{});};
  let accounts=[];
  let editing=null;
  let loading=false;
  let creationId=null;
  let creating=false;
  let saving=false;
  function setSaving(value) {
    saving=value;
    if(!active()) return;
    for(const button of root.querySelectorAll('[data-user-create], [data-user-edit], [data-users-refresh]')) button.disabled=value;
  }
  const request=async (url,input)=>{
    if(!active()) return null;
    let response;
    try {
      response=await fetch(url,{cache:'no-store',...(input?{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)
      }:{})});
    } catch {
      throw new Error('No pudimos conectar con el servidor. Volvé a intentar.');
    }
    if(!active()) {discard(response);return null;}
    if(response.status===401) {
      discard(response);lost();
      return null;
    }
    const data=await response.json().catch(()=>null);
    if(!active()) return null;
    if(!data&&input) throw new Error('No recibimos la confirmación. Volvé a consultar las cuentas antes de repetir el cambio.');
    if(!response.ok||!data) throw new Error(data?.error||'No pudimos consultar las cuentas.');
    return data;
  };
  function render(message='') {
    if(!active()) return;
    root.innerHTML=`<div class="admin-pasajeros-table-head">
      <p>Administrá los nombres, la habilitación y los perfiles de las cuentas. Las claves se configuran en el servidor.</p>
      <div class="admin-pasajeros-form-actions"><button type="button" class="admin-secondary-action" data-user-create>Nueva cuenta</button>
      <button type="button" class="admin-secondary-action" data-users-refresh>Actualizar cuentas</button></div></div>
      <p data-users-message role="status">${escape(message)}</p>
      <div class="admin-pasajeros-table-wrap" tabindex="0" role="region" aria-label="Listado de cuentas"><table class="admin-pasajeros-table admin-users-table">
        <caption class="sr-only">Cuentas del panel</caption><thead><tr><th scope="col">Cuenta</th><th scope="col">Nombre</th>
        <th scope="col">Perfil</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
        <tbody>${accounts.map(account=>`<tr><th scope="row">${escape(account.usuario)}</th>
          <td>${escape(account.nombre)}</td><td>${escape(roles[account.perfil]||account.perfil)}<br><small>${account.origen_perfil==='panel'?'Definido en el panel':'Configuración del servidor'}</small></td>
          <td>${account.activo&&account.configurada?'Habilitada':!account.activo?'Deshabilitada':'Pendiente de clave en el servidor'}${account.credencial_env?`<br><small>Variable en Hostinger <code>${escape(account.credencial_env)}</code></small>`:''}</td>
          <td><button type="button" class="admin-secondary-action" data-user-edit="${escape(account.usuario)}" aria-label="Editar cuenta ${escape(account.usuario)}">Editar</button></td></tr>`).join('')}</tbody>
      </table></div><div data-users-form></div>`;
    root.querySelector('[data-users-refresh]').onclick=()=>void load();
    root.querySelector('[data-user-create]').onclick=()=>{
      if(!active()||saving) return;
      if((editing || creating) && !window.confirm('¿Descartar los cambios de la cuenta?')) return;
      editing=null;creating=true;creationId=crypto.randomUUID();renderCreationForm();
    };
    for(const button of root.querySelectorAll('[data-user-edit]')) button.onclick=()=>{
      if(!active()||saving) return;
      if((editing || creating) && !window.confirm('¿Descartar los cambios de la cuenta?')) return;
      creating=false;creationId=null;
      editing=accounts.find(account=>account.usuario===button.dataset.userEdit);
      renderForm();
    };
  }
  function renderForm() {
    if(!active()) return;
    const area=root.querySelector('[data-users-form]');
    area.innerHTML=`<form class="admin-pasajeros-form admin-users-form" data-user-form>
      <h3>Editar cuenta ${escape(editing.usuario)}</h3>
      <p>Al guardar cambios se cierran las sesiones de esta cuenta.</p>
      <fieldset><label>Nombre<input name="nombre" value="${escape(editing.nombre)}" required minlength="2" maxlength="120" autocomplete="off"></label>
      ${editing.usuario!=='admin'?`<label>Perfil<select name="perfil">
        ${!editing.provisionada?`<option value="" ${editing.perfil_asignado===null?'selected':''}>Usar perfil del servidor (${escape(roles[editing.perfil_servidor]||editing.perfil_servidor)})</option>`:''}
        ${options(editing.perfil_asignado,editing.perfil_asignado)}
      </select></label>`:''}
      <label><input name="activo" type="checkbox" ${editing.activo?'checked':''}> Cuenta habilitada</label>
      ${editing.usuario==='admin'?'<p>Para retirar esta cuenta debe haber otra cuenta Total o Administrador habilitada con su clave configurada.</p>':''}
      <div class="admin-pasajeros-form-actions"><button type="submit" class="admin-pasajeros-primary-button">Guardar cuenta</button>
      <button type="button" class="admin-pasajeros-secondary-button" data-user-cancel>Cancelar</button></div></fieldset>
      <p data-user-error role="alert"></p></form>`;
    area.querySelector('[name=nombre]').focus();
    area.querySelector('[data-user-cancel]').onclick=()=>{editing=null;area.replaceChildren();};
    area.querySelector('form').onsubmit=async event=>{
      event.preventDefault();
      const form=event.currentTarget;
      const fieldset=form.querySelector('fieldset');
      if(!active()||fieldset.disabled) return;
      const data={nombre:form.elements.nombre.value,activo:form.elements.activo.checked,version:editing.version};
      if(form.elements.perfil) data.perfil=form.elements.perfil.value || null;
      const account=editing;
      fieldset.disabled=true;
      setSaving(true);
      try {
        const result=await request('/api/admin/usuarios/'+encodeURIComponent(account.usuario),data);
        if(!active()||!form.isConnected||!result) return;
        if(result.sesion_revocada) {lost();return;}
        accounts=accounts.map(row=>row.usuario===account.usuario?result.cuenta:row);
        editing=null;
        render(result.cambiada?'Cuenta guardada. Se cerraron sus sesiones anteriores.':'La cuenta ya tiene esos datos.');
      } catch(error) {
        if(active()&&form.isConnected) form.querySelector('[data-user-error]').textContent=error.message;
      } finally {fieldset.disabled=false;setSaving(false);}
    };
  }
  function renderCreationForm() {
    if(!active()) return;
    const area=root.querySelector('[data-users-form]');
    area.innerHTML=`<form class="admin-pasajeros-form admin-users-form" data-user-create-form>
      <h3>Nueva cuenta del panel</h3>
      <p>Elegí un usuario permanente y un perfil. Después cargá su clave en las variables de Hostinger.</p>
      <fieldset><label>Usuario<input name="username" required minlength="3" maxlength="32" pattern="[a-z][a-z0-9_]{2,31}" autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="user-name-help"></label>
      <p id="user-name-help">Usá letras minúsculas, números y guion bajo. Empezá con una letra.</p>
      <label>Nombre<input name="nombre" required minlength="2" maxlength="120" autocomplete="off"></label>
      <label>Perfil<select name="perfil" required><option value="">Elegí un perfil</option>
        ${options()}
      </select></label>
      <p data-user-credential aria-live="polite"></p>
      <div class="admin-pasajeros-form-actions"><button type="submit" class="admin-pasajeros-primary-button">Crear cuenta</button>
      <button type="button" class="admin-pasajeros-secondary-button" data-user-create-cancel>Cancelar</button></div></fieldset>
      <p data-user-create-error role="alert"></p></form>`;
    const form=area.querySelector('form');
    form.elements.username.focus();
    form.elements.username.oninput=()=>{
      const username=form.elements.username.value;
      const valid=/^[a-z][a-z0-9_]{2,31}$/.test(username) && !['admin','agencia','agente1','agente2','agente3','agente4','agente5'].includes(username);
      form.querySelector('[data-user-credential]').textContent=valid?'Variable que vas a configurar en Hostinger: EAA_USUARIO_'+username.toUpperCase()+'_PASSWORD':'';
    };
    form.querySelector('[data-user-create-cancel]').onclick=()=>{creating=false;creationId=null;area.replaceChildren();};
    form.onsubmit=async event=>{
      event.preventDefault();
      const fieldset=form.querySelector('fieldset');
      if(!active()||fieldset.disabled) return;
      const input={id:creationId,username:form.elements.username.value,nombre:form.elements.nombre.value,perfil:form.elements.perfil.value,version:null};
      fieldset.disabled=true;
      setSaving(true);
      try {
        const result=await request('/api/admin/usuarios',input);
        if(!active()||!form.isConnected||!result) return;
        accounts=[...accounts.filter(row=>row.usuario!==result.cuenta.usuario),result.cuenta];
        creating=false;creationId=null;
        let message='La cuenta ya estaba creada. Se recuperó su estado actual.';
        if(result.creada) {
          message='Cuenta creada.';
          if(!result.cuenta.configurada) message+=' Configurá su clave en Hostinger para habilitar el ingreso.';
        }
        render(message);
      } catch(error) {
        if(active()&&form.isConnected) form.querySelector('[data-user-create-error]').textContent=error.message;
      } finally {fieldset.disabled=false;setSaving(false);}
    };
  }
  async function load() {
    if(!active()||loading||saving) return;
    if((editing || creating) && !window.confirm('¿Descartar los cambios de la cuenta y actualizar la lista?')) return;
    loading=true;
    const refresh=root.querySelector('[data-users-refresh]');
    if(refresh) refresh.disabled=true;
    try {
      const data=await request('/api/admin/usuarios');
      if(!active()||!data) return;
      accounts=data.cuentas;
      editing=null;creating=false;creationId=null;
      render();
    } catch(error) {
      if(active()) {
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
