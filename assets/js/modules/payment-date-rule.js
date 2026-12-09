// Configuración > Reglas de negocio: fecha permitida al cargar cobros en Pagos y Caja.
const endpoint='/api/admin/configuracion/regla-fecha-cobro';
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const options=[
  ['solo_hoy','Solo hoy','El cobro lleva la fecha del día en Córdoba.'],
  ['dias_atras','Hasta N días atrás','Permite registrar cobros de los últimos días.'],
  ['fecha_futura','Permite fecha futura','Permite fechar el cobro hasta N días adelante.']
];

async function request(body) {
  const response=await fetch(endpoint,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  if(response.status===401) {
    window.dispatchEvent(new Event('eaa-admin-session-lost'));
    return null;
  }
  const data=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(data.error||'No pudimos consultar la regla de fecha de cobro.');
  return data.regla;
}

export async function mountPaymentDateRule(root) {
  root.innerHTML='<h2>Fecha de los cobros</h2><p role="status">Consultando la regla…</p>';
  let rule;
  try {rule=await request();}
  catch(error) {if(root.isConnected) root.innerHTML=`<h2>Fecha de los cobros</h2><p role="alert">${esc(error.message)}</p>`;return;}
  if(!rule||!root.isConnected) return;
  root.innerHTML=`<h2>Fecha de los cobros</h2>
    <p>Define qué fecha pueden cargar los usuarios al registrar un cobro en Pagos o en Caja. La fecha decide si una cuota se pagó a tiempo para la mora.</p>
    <form class="admin-pasajeros-form" data-payment-date-form novalidate>
      <fieldset class="admin-payment-fields"><legend>Modalidad</legend>
        ${options.map(([value,label,help])=>`<label><input type="radio" name="modalidad" value="${value}" ${rule.modalidad===value?'checked':''} aria-describedby="fecha-cobro-${value}"> ${esc(label)}</label>
          <small id="fecha-cobro-${value}">${esc(help)}</small>`).join('')}
        <label>Cantidad de días (N)<input type="number" name="dias" min="1" max="90" step="1" inputmode="numeric" value="${esc(rule.dias??7)}" aria-describedby="fecha-cobro-dias"></label>
        <small id="fecha-cobro-dias">Entre 1 y 90. No se usa con «Solo hoy».</small>
      </fieldset>
      <div class="admin-actions-row"><button type="submit" class="at-button admin-pasajeros-primary">Guardar regla</button></div>
      <p role="status" data-payment-date-status>${rule.actor&&rule.actor!=='sistema'?`Último cambio: ${esc(rule.actor)}.`:''}</p>
    </form>`;
  const form=root.querySelector('[data-payment-date-form]');
  const status=root.querySelector('[data-payment-date-status]');
  const days=form.elements.namedItem('dias');
  const sync=()=>{days.disabled=form.elements.namedItem('modalidad').value==='solo_hoy';};
  form.addEventListener('change',sync);
  sync();
  form.onsubmit=async event=>{
    event.preventDefault();
    const modalidad=form.elements.namedItem('modalidad').value;
    const button=form.querySelector('[type=submit]');
    button.disabled=true;
    status.textContent='Guardando…';
    try {
      const saved=await request(modalidad==='solo_hoy'?{modalidad}:{modalidad,dias:Number(days.value)});
      if(saved&&root.isConnected) status.textContent='Regla guardada.';
    } catch(error) {
      status.textContent=error.message;
    } finally {
      button.disabled=false;
    }
  };
}
