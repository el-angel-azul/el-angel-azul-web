const escape = value => String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
// Los tres perfiles que se asignan, con lo que hace cada uno.
const current={
  total:['Total','Ve y hace todo: plata, trámites, Configuración y cuentas.'],
  tesoreria:['Caja con administración','Cobra, maneja la caja y hace toda la administración. No entra a Configuración.'],
  administracion:['Administración','Inscribe, carga contratos y alumnos y sigue los trámites. No cobra.']
};
// Las cuentas que ya tienen uno de estos lo conservan hasta que alguien elija otro.
const previous={admin:'Administrador',agencia:'Agencia',atencion:'Atención',atencion_turismo:'Atención y Turismo',caja:'Caja',vendedor:'Vendedor',operaciones:'Operaciones'};
const label=profile=>current[profile]?.[0]||previous[profile]||profile;
// La cuenta admin tiene los mismos permisos que Total.
const profileName=account=>label(account.usuario==='admin'?'total':account.perfil);
const isPrevious=account=>account.usuario!=='admin'&&!current[account.perfil];
const profileField=(selected,first)=>`<label>Perfil<select name="perfil" required aria-describedby="user-profile-help">${first}
  ${Object.entries(current).map(([value,[name]])=>`<option value="${value}" ${selected===value?'selected':''}>${name}</option>`).join('')}
  </select></label>
  <ul id="user-profile-help" class="admin-users-profiles">${Object.values(current).map(([name,help])=>`<li><strong>${name}:</strong> ${help}</li>`).join('')}</ul>`;
const personKey=name=>name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
function repeatedNames(accounts) {
  const groups=new Map();
  for(const account of accounts) groups.set(personKey(account.nombre),[...(groups.get(personKey(account.nombre))||[]),account]);
  return [...groups.values()].filter(group=>group.length>1);
}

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
    const sorted=[...accounts].sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));
    const enabled=sorted.filter(account=>account.activo),disabled=sorted.filter(account=>!account.activo);
    const table=(rows,caption)=>`<div class="admin-pasajeros-table-wrap" tabindex="0" role="region" aria-label="${caption}"><table class="admin-pasajeros-table admin-users-table">
        <caption class="sr-only">${caption}</caption><thead><tr><th scope="col">Persona</th><th scope="col">Usuario para entrar</th>
        <th scope="col">Perfil</th><th scope="col">Ingreso</th><th scope="col">Acciones</th></tr></thead>
        <tbody>${rows.map(account=>`<tr data-user-row="${escape(account.usuario)}"><td><strong>${escape(account.nombre)}</strong></td><td>${escape(account.usuario)}</td>
          <td>${isPrevious(account)?'Perfil anterior: ':''}${escape(profileName(account))}</td>
          <td>${!account.activo?'Deshabilitada':account.configurada?'<span class="admin-pasajeros-status is-ok">Puede entrar</span>':'<span class="admin-pasajeros-status is-pending">Falta la clave</span>'}</td>
          <td><button type="button" class="admin-secondary-action" data-user-edit="${escape(account.usuario)}" aria-label="Editar cuenta ${escape(account.usuario)}">Editar</button></td></tr>`).join('')}</tbody>
      </table></div>`;
    root.innerHTML=`<div class="admin-pasajeros-table-head">
      <p>Quién entra al panel y qué puede hacer.</p>
      <div class="admin-pasajeros-form-actions"><button type="button" class="admin-secondary-action" data-user-create>Nueva cuenta</button>
      <button type="button" class="admin-secondary-action" data-users-refresh>Actualizar cuentas</button></div></div>
      <p data-users-message role="status" tabindex="-1">${escape(message)}</p>
      ${repeatedNames(enabled).map(group=>`<p class="admin-pasajeros-form-warning" data-users-repeated>${escape(group[0].nombre)} tiene ${group.length} cuentas habilitadas: ${escape(group.map(account=>account.usuario).join(', '))}. Si es la misma persona, dejá habilitada solo la que usa.</p>`).join('')}
      ${table(enabled,'Cuentas del panel')}
      ${disabled.length?`<details data-users-disabled><summary>Cuentas deshabilitadas (${disabled.length})</summary>${table(disabled,'Cuentas deshabilitadas')}</details>`:''}
      <div data-users-form></div>`;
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
    const fixed=editing.usuario==='admin'&&editing.activo;
    area.innerHTML=`<form class="admin-pasajeros-form admin-users-form" data-user-form>
      <h3>Editar cuenta ${escape(editing.usuario)}</h3>
      ${!editing.configurada?`<p class="admin-pasajeros-form-warning" data-user-missing-key>Falta la clave. Cargala en Hostinger, en la variable <code>${escape(editing.credencial_env||'EAA_'+editing.usuario.toUpperCase()+'_PASSWORD')}</code>, y reiniciá la aplicación.</p>`:''}
      <p>Al guardar cambios se cierran las sesiones de esta cuenta.</p>
      <fieldset><label>Nombre<input name="nombre" value="${escape(editing.nombre)}" required minlength="2" maxlength="120" autocomplete="off"></label>
      ${editing.usuario!=='admin'?profileField(editing.perfil,isPrevious(editing)?`<option value="${escape(editing.perfil)}" selected>Perfil anterior: ${escape(label(editing.perfil))}</option>`:''):''}
      ${fixed?'<p>Perfil: <strong>Total</strong>. Esta cuenta no cambia de perfil ni se puede deshabilitar.</p>'
        :`<label><input name="activo" type="checkbox" ${editing.activo?'checked':''}> Cuenta habilitada</label>`}
      <div class="admin-pasajeros-form-actions"><button type="submit" class="admin-pasajeros-primary-button">Guardar cuenta</button>
      <button type="button" class="admin-pasajeros-secondary-button" data-user-cancel>Cancelar</button></div></fieldset>
      <p data-user-error role="alert"></p></form>`;
    area.querySelector('[name=nombre]').focus();
    area.querySelector('[data-user-cancel]').onclick=()=>{
      const button=root.querySelector(`[data-user-edit="${editing.usuario}"]`);
      editing=null;area.replaceChildren();button?.focus();
    };
    area.querySelector('form').onsubmit=async event=>{
      event.preventDefault();
      const form=event.currentTarget;
      const fieldset=form.querySelector('fieldset');
      if(!active()||fieldset.disabled) return;
      const data={nombre:form.elements.nombre.value,activo:fixed||form.elements.activo.checked,version:editing.version};
      const account=editing;
      // Sin elegir otro perfil no se manda ninguno: la cuenta conserva el suyo.
      if(form.elements.perfil && form.elements.perfil.value!==account.perfil) data.perfil=form.elements.perfil.value;
      fieldset.disabled=true;
      setSaving(true);
      try {
        const result=await request('/api/admin/usuarios/'+encodeURIComponent(account.usuario),data);
        if(!active()||!form.isConnected||!result) return;
        if(result.sesion_revocada) {lost();return;}
        accounts=accounts.map(row=>row.usuario===account.usuario?result.cuenta:row);
        editing=null;
        render(result.cambiada?'Cuenta guardada. Se cerraron sus sesiones anteriores.':'La cuenta ya tiene esos datos.');
        root.querySelector('[data-users-message]').focus();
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
      <p>El usuario para entrar no se puede cambiar después.</p>
      <fieldset><label>Usuario<input name="username" required minlength="3" maxlength="32" pattern="[a-z][a-z0-9_]{2,31}" autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="user-name-help"></label>
      <p id="user-name-help">Usá letras minúsculas, números y guion bajo. Empezá con una letra.</p>
      <label>Nombre<input name="nombre" required minlength="2" maxlength="120" autocomplete="off"></label>
      ${profileField(null,'<option value="">Elegí un perfil</option>')}
      <div class="admin-pasajeros-form-actions"><button type="submit" class="admin-pasajeros-primary-button">Crear cuenta</button>
      <button type="button" class="admin-pasajeros-secondary-button" data-user-create-cancel>Cancelar</button></div></fieldset>
      <p data-user-create-error role="alert"></p></form>`;
    const form=area.querySelector('form');
    form.elements.username.focus();
    form.querySelector('[data-user-create-cancel]').onclick=()=>{creating=false;creationId=null;area.replaceChildren();root.querySelector('[data-user-create]').focus();};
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
          if(!result.cuenta.configurada) message+=' Le falta la clave para entrar: abrila con Editar para ver cómo cargarla.';
        }
        render(message);
        root.querySelector('[data-users-message]').focus();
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
    const refocus=refresh&&document.activeElement===refresh;
    if(refresh) refresh.disabled=true;
    try {
      const data=await request('/api/admin/usuarios');
      if(!active()||!data) return;
      accounts=data.cuentas;
      editing=null;creating=false;creationId=null;
      render();
      if(refocus) root.querySelector('[data-users-refresh]').focus();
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
