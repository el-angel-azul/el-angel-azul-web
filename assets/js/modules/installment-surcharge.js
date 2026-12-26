// Configuración > Reglas de negocio: valor general del recargo por pago fuera de término.
import {amountInput} from './cash-register.js?v=20261226-suspension-16';

const endpoint='/api/admin/configuracion/recargo';
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

async function request(body) {
  const response=await fetch(endpoint,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  if(response.status===401) {
    window.dispatchEvent(new Event('eaa-admin-session-lost'));
    return null;
  }
  const data=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(data.error||'No pudimos consultar el recargo.');
  return data.recargo;
}

export async function mountInstallmentSurcharge(root) {
  root.innerHTML='<h2>Recargo por pago fuera de término</h2><p role="status">Consultando el recargo…</p>';
  let current;
  try {current=await request();}
  catch(error) {if(root.isConnected) root.innerHTML=`<h2>Recargo por pago fuera de término</h2><p role="alert">${esc(error.message)}</p>`;return;}
  if(!current||!root.isConnected) return;
  const cents=current.importe_centavos.padStart(3,'0');
  root.innerHTML=`<h2>Recargo por pago fuera de término</h2>
    <p>Hasta el 15 inclusive la cuota se paga sin recargo. Desde el 16 lleva este importe, una sola vez por cuota.</p>
    <form class="admin-pasajeros-form" data-surcharge-form>
      <fieldset class="admin-payment-fields"><legend>Valor general</legend>
        <label>Importe en pesos<input name="importe" inputmode="decimal" required value="${esc(cents.slice(0,-2)+','+cents.slice(-2))}" aria-describedby="recargo-alcance"></label>
        <small id="recargo-alcance">Se usa en los planes y las reincorporaciones que se carguen desde ahora. Las cuotas ya cargadas conservan su recargo.</small>
        <div class="admin-actions-row"><button type="submit" class="at-button admin-pasajeros-primary">Guardar recargo</button></div>
      </fieldset>
      <p role="status" data-surcharge-status>${current.actor&&current.actor!=='sistema'?`Último cambio: ${esc(current.actor)}.`:''}</p>
    </form>`;
  const form=root.querySelector('form'),fields=form.querySelector('fieldset'),status=root.querySelector('[data-surcharge-status]');
  form.onsubmit=async event=>{
    event.preventDefault();
    if(fields.disabled) return;
    const importe=amountInput(form.elements.importe.value);
    fields.disabled=true;
    status.textContent='Guardando…';
    try {if(await request({importe})&&root.isConnected) status.textContent='Recargo guardado. Vale para las cuotas nuevas.';}
    catch(error) {status.textContent=error.message;}
    finally {fields.disabled=false;}
  };
}
