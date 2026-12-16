// Ficha médica del pasajero. Una sola pantalla para la agencia (panel) y para la familia (Mi viaje).
// Datos sensibles: no se guardan en el navegador (sin localStorage ni sessionStorage) y la validación es la misma que usa el servidor.
(() => {
  const V = window.ElAngelAzulMedicalValidation;
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
  const fecha = (iso) => iso ? new Date(iso).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short',hourCycle:'h23' }) : '';
  const roots = new Set();

  async function request(path, body) {
    let response;
    try {
      response = await fetch(path, { cache: 'no-store', credentials: 'same-origin', ...(body ? { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    } catch (_) {
      throw Object.assign(Error('No recibimos la confirmación. Conservamos lo que escribiste; volvé a intentar.'), { status: 0 });
    }
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 && path.startsWith('/api/admin/')) window.dispatchEvent(new Event('eaa-admin-session-lost'));
    if (!response.ok || !data.ok) throw Object.assign(Error(data.error || 'No pudimos consultar la ficha médica.'), { status: response.status, errores: data.errores });
    return data.ficha;
  }

  const campo = (path, etiqueta, control, ayuda = '', errorPath = path) => `
    <div class="medical-field" data-field="${path}">
      <label for="mr-${path.replace(/\./g, '-')}">${etiqueta}</label>
      ${control}
      ${ayuda ? `<small>${ayuda}</small>` : ''}
      <p class="medical-error" data-error-for="${errorPath}" role="alert" hidden></p>
    </div>`;
  const input = (path, valor, extra = '') => `<input id="mr-${path.replace(/\./g, '-')}" name="${path}" value="${escape(valor)}" autocomplete="off" ${extra}>`;
  const select = (path, valor, opciones, vacio) => `<select id="mr-${path.replace(/\./g, '-')}" name="${path}" autocomplete="off"><option value="">${vacio}</option>${opciones.map(([clave, texto]) => `<option value="${escape(clave)}" ${clave === valor ? 'selected' : ''}>${escape(texto)}</option>`).join('')}</select>`;
  const area = (path, valor, extra = '') => `<textarea id="mr-${path.replace(/\./g, '-')}" name="${path}" rows="2" autocomplete="off" ${extra}>${escape(valor)}</textarea>`;

  function pregunta(clave, datos) {
    const fila = datos[clave] || {};
    const respuesta = fila.tiene === true ? 'si' : fila.tiene === false ? 'no' : '';
    return `
      <fieldset class="medical-question" data-field="${clave}">
        <legend>${V.PREGUNTAS[clave]}</legend>
        <div class="medical-choices">
          <label><input type="radio" name="${clave}.tiene" value="no" ${respuesta === 'no' ? 'checked' : ''}> No</label>
          <label><input type="radio" name="${clave}.tiene" value="si" ${respuesta === 'si' ? 'checked' : ''}> Sí</label>
        </div>
        <p class="medical-error" data-error-for="${clave}" role="alert" hidden></p>
        <div class="medical-detail" data-detail-for="${clave}" ${respuesta === 'si' ? '' : 'hidden'}>
          ${campo(`${clave}.detalle`, V.DETALLES[clave], area(`${clave}.detalle`, fila.detalle || '', 'maxlength="500"'))}
        </div>
      </fieldset>`;
  }

  function contacto(i, fila, opcional) {
    return `
      <fieldset class="medical-contact" data-contact="${i}">
        <legend>${opcional ? 'Segundo contacto (opcional)' : 'Contacto de emergencia'}</legend>
        ${campo(`contactos.${i}.nombre`, 'Nombre y apellido', input(`contactos.${i}.nombre`, fila.nombre || '', 'maxlength="80"'))}
        ${campo(`contactos.${i}.parentesco`, 'Parentesco', select(`contactos.${i}.parentesco`, fila.parentesco || '', V.PARENTESCOS.map((p) => [p, p]), 'Elegí una opción'))}
        ${campo(`contactos.${i}.telefono`, 'Teléfono', input(`contactos.${i}.telefono`, fila.telefono || '', 'type="tel" inputmode="tel"'), 'Con característica, sin 0 ni 15. Ej.: 3794123456')}
      </fieldset>`;
  }

  function formulario(datos, modo) {
    const d = datos || {};
    const cobertura = d.cobertura || {};
    const contactos = d.contactos || [];
    const medico = d.medico || {};
    const aut = d.autorizaciones || {};
    const sinCobertura = cobertura.tipo === 'sin_cobertura';
    return `
      <form class="medical-form" novalidate>
        <section>
          <h4>Datos de salud</h4>
          ${campo('grupoSanguineo', 'Grupo sanguíneo y factor', select('grupoSanguineo', d.grupoSanguineo || '', V.GRUPOS_SANGUINEOS.map((g) => [g, g]), 'Elegí una opción'))}
          ${campo('cobertura.tipo', 'Cobertura médica', select('cobertura.tipo', cobertura.tipo || '', Object.entries(V.COBERTURAS), 'Elegí una opción'), '', 'cobertura')}
          <div data-coverage-detail ${sinCobertura || !cobertura.tipo ? 'hidden' : ''}>
            ${campo('cobertura.nombre', 'Obra social o prepaga', input('cobertura.nombre', cobertura.nombre || '', 'maxlength="80"'))}
            ${campo('cobertura.afiliado', 'Número de afiliado', input('cobertura.afiliado', cobertura.afiliado || '', 'maxlength="40"'))}
          </div>
          <fieldset class="medical-question" data-field="vacunaAntitetanica">
            <legend>¿Tiene la vacuna antitetánica al día?</legend>
            <div class="medical-choices">
              ${Object.entries(V.VACUNA).map(([clave, texto]) => `<label><input type="radio" name="vacunaAntitetanica" value="${clave}" ${d.vacunaAntitetanica === clave ? 'checked' : ''}> ${texto}</label>`).join('')}
            </div>
            <p class="medical-error" data-error-for="vacunaAntitetanica" role="alert" hidden></p>
          </fieldset>
        </section>

        <section>
          <h4>Antecedentes</h4>
          ${Object.keys(V.PREGUNTAS).map((clave) => pregunta(clave, d)).join('')}
          <fieldset class="medical-question" data-field="condiciones">
            <legend>¿Tiene alguna de estas condiciones? (marcá las que correspondan)</legend>
            <div class="medical-checks">
              ${Object.entries(V.CONDICIONES).map(([clave, texto]) => `<label><input type="checkbox" name="condiciones" value="${clave}" ${(d.condiciones || []).includes(clave) ? 'checked' : ''}> ${texto}</label>`).join('')}
            </div>
            <p class="medical-error" data-error-for="condiciones" role="alert" hidden></p>
            <div data-detail-for="condicionesOtra" ${(d.condiciones || []).includes('otra') ? '' : 'hidden'}>
              ${campo('condicionesOtra', '¿Cuál?', input('condicionesOtra', d.condicionesOtra || '', 'maxlength="200"'))}
            </div>
          </fieldset>
        </section>

        <section>
          <h4>En caso de emergencia</h4>
          ${contacto(0, contactos[0] || {}, false)}
          ${contacto(1, contactos[1] || {}, true)}
          ${campo('medico.nombre', 'Médico de cabecera (opcional)', input('medico.nombre', medico.nombre || '', 'maxlength="80"'))}
          ${campo('medico.telefono', 'Teléfono del médico (opcional)', input('medico.telefono', medico.telefono || '', 'type="tel" inputmode="tel"'))}
        </section>

        <section>
          <h4>Otros datos</h4>
          ${campo('necesidadesEspeciales', 'Necesidades especiales o apoyos que necesita (opcional)', area('necesidadesEspeciales', d.necesidadesEspeciales || '', 'maxlength="500"'))}
          ${campo('observaciones', 'Algo más que debamos saber (opcional)', area('observaciones', d.observaciones || '', 'maxlength="1000"'))}
        </section>

        <section>
          <h4>Autorizaciones</h4>
          <label class="medical-consent"><input type="checkbox" name="autorizaciones.atencionUrgencia" ${aut.atencionUrgencia ? 'checked' : ''}> Autorizo que se brinde atención médica de urgencia al pasajero durante el viaje y que se me avise de inmediato.</label>
          <p class="medical-error" data-error-for="autorizaciones.atencionUrgencia" role="alert" hidden></p>
          <label class="medical-consent"><input type="checkbox" name="autorizaciones.medicacionComun" ${aut.medicacionComun ? 'checked' : ''}> Autorizo que se le dé medicación común de botiquín (por ejemplo para fiebre o dolor), si no es alérgico.</label>
          <label class="medical-consent"><input type="checkbox" name="consentimiento"> ${modo === 'portal' ? 'Declaro que los datos son verdaderos' : 'Confirmo que la familia declaró que los datos son verdaderos'} y presto mi consentimiento para que El Ángel Azul use estos datos de salud solo para cuidar al pasajero durante el viaje. Puedo pedir que se corrijan o se eliminen.</label>
          <p class="medical-error" data-error-for="consentimiento" role="alert" hidden></p>
        </section>

        <p class="medical-status" data-medical-message role="status"></p>
        <div class="medical-actions"><button type="submit" class="medical-save">Guardar ficha médica</button></div>
      </form>`;
  }

  // Lee el formulario y devuelve el objeto que valida el servidor.
  function leer(form) {
    const valor = (nombre) => form.elements[nombre]?.value ?? '';
    const marcado = (nombre) => form.elements[nombre]?.checked === true;
    const datos = {
      grupoSanguineo: valor('grupoSanguineo'),
      cobertura: { tipo: valor('cobertura.tipo'), nombre: valor('cobertura.nombre'), afiliado: valor('cobertura.afiliado') },
      contactos: [0, 1].map((i) => ({ nombre: valor(`contactos.${i}.nombre`), parentesco: valor(`contactos.${i}.parentesco`), telefono: valor(`contactos.${i}.telefono`) }))
        .filter((fila, i) => i === 0 || fila.nombre || fila.telefono || fila.parentesco),
      medico: { nombre: valor('medico.nombre'), telefono: valor('medico.telefono') },
      condiciones: [...form.querySelectorAll('[name="condiciones"]:checked')].map((n) => n.value),
      condicionesOtra: valor('condicionesOtra'),
      vacunaAntitetanica: form.querySelector('[name="vacunaAntitetanica"]:checked')?.value || '',
      necesidadesEspeciales: valor('necesidadesEspeciales'),
      observaciones: valor('observaciones'),
      autorizaciones: { atencionUrgencia: marcado('autorizaciones.atencionUrgencia'), medicacionComun: marcado('autorizaciones.medicacionComun') }
    };
    for (const clave of Object.keys(V.PREGUNTAS)) {
      const respuesta = form.querySelector(`[name="${clave}.tiene"]:checked`)?.value;
      datos[clave] = { tiene: respuesta === 'si' ? true : respuesta === 'no' ? false : undefined, detalle: valor(`${clave}.detalle`) };
    }
    return datos;
  }

  function mostrarErrores(form, errores) {
    form.querySelectorAll('[data-error-for]').forEach((nodo) => { nodo.hidden = true; nodo.textContent = ''; });
    form.querySelectorAll('[aria-invalid]').forEach((nodo) => nodo.removeAttribute('aria-invalid'));
    let primero = null;
    for (const [ruta, mensaje] of Object.entries(errores)) {
      const nodo = form.querySelector(`[data-error-for="${ruta}"]`);
      if (!nodo) continue;
      nodo.textContent = mensaje; nodo.hidden = false;
      const control = form.querySelector(`[name="${ruta}"]`) || form.querySelector(`[name="${ruta}.tipo"]`) || form.querySelector(`[data-field="${ruta}"] input, [data-field="${ruta}"] select`);
      control?.setAttribute('aria-invalid', 'true');
      if (!primero) primero = control || nodo;
    }
    primero?.focus?.();
  }

  // Teléfono argentino para WhatsApp: solo dígitos, sin 0 inicial ni 15 después de la característica.
  function telefonoWhatsapp(valor) {
    let d = String(valor || '').replace(/\D/g, '').replace(/^0+/, '');
    if (d.startsWith('54')) d = d.slice(2).replace(/^9/, '');
    d = d.replace(/^(\d{2,4})15(\d{6,8})$/, '$1$2');
    return d.length === 10 ? `549${d}` : '';
  }

  function mensajeAviso({ responsable, pasajero, viaje }) {
    return `Hola${responsable ? ` ${responsable}` : ''}, te escribimos de El Ángel Azul. Falta completar la ficha médica de ${pasajero || 'tu hijo/a'}${viaje ? ` para el viaje a ${viaje}` : ''}. Son unos minutos y es para poder cuidarlo/a durante el viaje. Entrá a tu enlace personal de «Mi viaje» y completala en la sección «Ficha médica». Si no tenés el enlace, pedínoslo por acá. ¡Gracias!`;
  }

  // Solo para la agencia y mientras no haya ficha: el texto listo para mandar a la familia.
  function bloqueAviso(contacto) {
    const texto = mensajeAviso(contacto || {});
    const telefono = telefonoWhatsapp(contacto?.telefono);
    return `<div class="medical-notify" data-medical-notify>
      <p><strong>Avisar a la familia</strong></p>
      <p>Este pasajero todavía no tiene la ficha médica. Mandale este mensaje al responsable para que la complete desde «Mi viaje»${telefono ? '' : ' (no hay un celular válido cargado: copiá el mensaje y enviáselo por otro medio)'}.</p>
      <textarea readonly rows="6" aria-label="Mensaje para la familia" data-medical-notify-text>${escape(texto)}</textarea>
      <div class="medical-notify-actions">
        ${telefono ? `<a href="https://wa.me/${telefono}?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener" data-medical-whatsapp>Avisar por WhatsApp</a>` : ''}
        <button type="button" data-medical-copy>Copiar mensaje</button>
      </div>
      <p class="medical-status" data-medical-copy-message role="status"></p>
    </div>`;
  }

  function mount(root, { id, mode = 'admin', contacto = null, soloLectura = false, onSessionLost = () => {}, onSaved = () => {} }) {
    if (!root || !id || !V) return;
    roots.add(root);
    root.classList.add('medical-record');
    const path = `/api/${mode}/pasajeros/${encodeURIComponent(id)}/ficha-medica`;
    let ficha = null, ocupado = false;

    const mensaje = (texto, alerta) => { const nodo = root.querySelector('[data-medical-message]'); if (nodo) { nodo.textContent = texto; nodo.setAttribute('role', alerta ? 'alert' : 'status'); } };

    function dibujar() {
      if (!root.isConnected) return;
      const estado = ficha.revision
        ? `<p class="medical-summary">Última actualización: ${escape(fecha(ficha.actualizadoEn))} por ${ficha.actualizadoPor?.tipo === 'familia' ? 'la familia' : `la agencia (${escape(ficha.actualizadoPor?.nombre || '')})`}.</p>`
        : '<p class="medical-summary medical-empty">Todavía no hay una ficha médica cargada para este pasajero.</p>';
      root.innerHTML = `<h3>Ficha médica</h3><p class="medical-intro">Datos de salud para cuidar al pasajero durante el viaje. Son confidenciales: solo los ve la agencia y la familia del pasajero.</p>${estado}${mode === 'admin' && !ficha.revision ? bloqueAviso(contacto) : ''}${ficha.revision ? `<p class="medical-pdf"><a href="${path}.pdf" target="_blank" rel="noopener">Abrir PDF para imprimir</a> <span>Muestra lo último guardado.</span></p>` : ''}${formulario(ficha.datos, mode)}`;
      root.querySelector('[data-medical-copy]')?.addEventListener('click', async () => {
        const texto = root.querySelector('[data-medical-notify-text]').value;
        const aviso = root.querySelector('[data-medical-copy-message]');
        try { await navigator.clipboard.writeText(texto); aviso.textContent = 'Mensaje copiado.'; }
        catch (_) { const campo = root.querySelector('[data-medical-notify-text]'); campo.select(); aviso.textContent = 'Seleccionamos el mensaje: copialo con Ctrl+C o Cmd+C.'; }
      });
      const form = root.querySelector('form');
      if (soloLectura) {
        if (!ficha.revision) { form.remove(); return; }
        form.querySelector('[name="consentimiento"]').closest('label').remove();
        form.querySelector('.medical-actions').remove();
        form.querySelectorAll('input,select,textarea').forEach((campo) => { campo.disabled = true; });
        return;
      }
      form.addEventListener('change', (event) => {
        const n = event.target;
        if (n.name === 'cobertura.tipo') root.querySelector('[data-coverage-detail]').hidden = !n.value || n.value === 'sin_cobertura';
        if (n.name?.endsWith('.tiene')) root.querySelector(`[data-detail-for="${n.name.replace('.tiene', '')}"]`).hidden = n.value !== 'si';
        if (n.name === 'condiciones') root.querySelector('[data-detail-for="condicionesOtra"]').hidden = !form.querySelector('[name="condiciones"][value="otra"]').checked;
      });
      form.addEventListener('submit', (event) => { event.preventDefault(); guardar(form); });
    }

    async function guardar(form) {
      if (ocupado) return;
      const datos = leer(form);
      const resultado = V.validarFichaMedica(datos);
      const errores = { ...resultado.errores };
      if (!form.elements.consentimiento.checked) errores.consentimiento = 'Marcá el consentimiento para guardar los datos de salud.';
      if (Object.keys(errores).length) { mostrarErrores(form, errores); mensaje('Revisá los campos marcados.', true); return; }
      mostrarErrores(form, {});
      ocupado = true; const boton = form.querySelector('.medical-save'); boton.disabled = true; mensaje('Guardando…');
      try {
        ficha = await request(path, { revision: ficha.revision, consentimiento: true, datos });
        dibujar();
        mensaje('Ficha médica guardada.');
        onSaved();
        if (mode === 'admin') window.dispatchEvent(new CustomEvent('eaa-medical-saved', { detail: { id } }));
      } catch (error) {
        if (error.status === 401 && mode === 'portal') onSessionLost();
        if (error.errores) mostrarErrores(form, error.errores);
        mensaje(error.message, true);
      } finally { ocupado = false; if (boton.isConnected) boton.disabled = false; }
    }

    root.innerHTML = '<h3>Ficha médica</h3><p role="status">Consultando la ficha médica…</p>';
    request(path).then((data) => { ficha = data; dibujar(); }).catch((error) => {
      if (!root.isConnected) return;
      if (error.status === 401 && mode === 'portal') onSessionLost();
      root.innerHTML = '<h3>Ficha médica</h3><p role="alert"></p><button type="button" data-medical-retry>Volver a intentar</button>';
      root.querySelector('[role="alert"]').textContent = error.message;
      root.querySelector('[data-medical-retry]').onclick = () => mount(root, { id, mode, contacto, soloLectura, onSessionLost });
    });
  }

  // Al cerrar sesión se vacían los datos que estén dibujados.
  function clear() { roots.forEach((root) => { if (root.isConnected) root.innerHTML = ''; }); roots.clear(); }
  window.ElAngelAzulMedicalRecord = { mount, clear, telefonoWhatsapp };
})();
