const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const names=['PASAJEROS','VIAJES_GRUPOS','CUOTAS','PAGOS'];
const mounts=new WeakMap();

function download(blob,name) {
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function base64(bytes) {
  let text='';
  for(let offset=0;offset<bytes.length;offset+=16384) text+=String.fromCharCode(...bytes.subarray(offset,offset+16384));
  return btoa(text);
}

async function readSheets(files,limits) {
  if(!globalThis.XLSX) throw new Error('La herramienta de Excel no está disponible. Recargá la página y volvé a intentar.');
  if(!files.length||files.some(file=>file.size>limits.archivo)) throw new Error('Elegí un Excel o cuatro CSV de hasta 8 MiB por archivo.');
  const sheets={};
  let date1904=false;
  const read=(input,options)=>{
    try {return XLSX.read(input,options);}
    catch {throw new Error('No pudimos leer esa planilla. Revisá que sea un Excel o CSV válido.');}
  };
  if(files.length===1&&/\.xlsx?$/i.test(files[0].name)) {
    const workbook=read(await files[0].arrayBuffer(),{type:'array',cellDates:false,cellText:true,cellNF:true});
    date1904=Boolean(workbook.Workbook?.WBProps?.date1904);
    for(const name of names) sheets[name]=workbook.Sheets[name];
  } else {
    if(files.length!==4) throw new Error('Seleccioná los cuatro CSV de la plantilla o un solo Excel.');
    for(const file of files) {
      const name=file.name.replace(/\.csv$/i,'').toUpperCase();
      if(!/\.csv$/i.test(file.name)||!names.includes(name)||sheets[name]) throw new Error('Los CSV deben llamarse PASAJEROS, VIAJES_GRUPOS, CUOTAS y PAGOS.');
      let text;
      try {text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());}
      catch {throw new Error('Los archivos CSV deben estar codificados como UTF-8.');}
      const workbook=read(text,{type:'string',raw:true,FS:text.split(/\r?\n/,1)[0].includes(';')?';':','});
      sheets[name]=workbook.Sheets[workbook.SheetNames[0]];
    }
  }
  let count=0;
  const wire={};
  for(const name of names) {
    const sheet=sheets[name];
    if(!sheet) throw new Error('Falta una de las cuatro hojas de la plantilla histórica.');
    if(sheet['!ref']) {
      const range=XLSX.utils.decode_range(sheet['!ref']);
      if(range.e.r>=limits.filas||range.e.c>=limits.columnas) throw new Error('La planilla supera el límite de filas o columnas del ensayo.');
    }
    wire[name]={};
    for(const [address,cell] of Object.entries(sheet)) {
      if(address.startsWith('!')) continue;
      if(++count>limits.celdas) throw new Error('La planilla supera las 60.000 celdas del ensayo.');
      const value={t:cell.t||'s'};
      for(const key of ['v','w','f','F']) if(cell[key]!==undefined) value[key]=cell[key] instanceof Date?cell[key].toISOString():cell[key];
      if(cell.t==='n'&&cell.z&&XLSX.SSF.is_date(cell.z)) {
        const date=XLSX.SSF.parse_date_code(cell.v,{date1904});
        if(!date) throw new Error('La planilla contiene una fecha de Excel inválida. Revisá las fechas antes de ensayar.');
        value.t='d';
        value.v=String(date.y).padStart(4,'0')+'-'+String(date.m).padStart(2,'0')+'-'+String(date.d).padStart(2,'0')+'T00:00:00.000Z';
      }
      wire[name][address]=value;
    }
  }
  if(new TextEncoder().encode(JSON.stringify(wire)).length>limits.tablas) throw new Error('Los datos de la planilla superan los 4 MiB del ensayo.');
  return wire;
}

export async function mountHistoricalImport(root) {
  const token=Symbol(),view=location.hash;mounts.set(root,token);
  const active=()=>root.isConnected&&mounts.get(root)===token&&location.hash===view;
  root.innerHTML='<h2>Importaciones</h2><p role="status">Consultando el entorno local…</p>';
  let config;
  try {
    const response=await fetch('/api/admin/importaciones/local',{cache:'no-store'});
    config=await response.json();
    if(!response.ok) throw new Error(config.error||'No pudimos consultar Importaciones.');
  } catch(error) {
    if(active()) root.innerHTML='<h2>Importaciones</h2><p role="alert">'+escape(error.message)+'</p>';
    return;
  }
  if(!active()) return;
  root.innerHTML=`<h2>Importaciones</h2><h3>Ensayo local</h3><p>${escape(config.mensaje)}</p>
    <div class="admin-payment-actions"><button type="button" class="admin-secondary-action" data-import-template>Descargar plantilla Excel</button>${config.paqueteCompleto?'<button type="button" class="admin-secondary-action" data-import-export>Descargar copia local con documentos</button>':''}<a class="admin-secondary-action" href="#/admin/configuracion?vista=auditoria&entidad=importacion_historica_local&accion=aplicar">Ver lotes aplicados</a></div>
    <form data-import-form><fieldset ${config.disponible?'':'disabled'}>
      <div class="admin-account-form-grid">
        <label>Identificador de lote<input name="lote" required maxlength="64" pattern="[A-Za-z0-9][A-Za-z0-9_-]{0,63}" placeholder="ensayo-local-01"></label>
        <label>Planilla histórica<input name="planilla" type="file" accept=".xlsx,.xls,.csv" multiple required></label>
        <label>Copia PGlite opcional<input name="copia" type="file" accept=".gz,.tar.gz,.eaa-local.gz"></label>
      </div><p>Podés elegir un Excel o los cuatro CSV de la plantilla. Cada archivo admite hasta 8 MiB y la copia hasta 16 MiB.</p>
      <p>Si dejás la copia vacía, se toma una instantánea de la demo local. Para reintentar, elegí la copia descargada y conservá el lote y la planilla.</p>
      ${config.paqueteCompleto?'<p>El paquete .eaa-local.gz conserva la base y sus documentos compatibles. Podés restaurarlo en otra sesión local sin sembrar datos. Una base .tar.gz sola no reconstruye archivos privados ausentes. Las firmas externas y los documentos antiguos sin metadatos requieren revisión.</p>':''}
      <p>El contrato, grupo y viaje deben existir. Por defecto, el plan asignado y su calendario deben coincidir con la planilla.</p>
      <label class="admin-import-optin"><input name="crearPasajeros" type="checkbox"><span>Crear pasajeros faltantes solo en la copia del ensayo</span></label>
      <p>Dejalo desmarcado para exigir pasajeros existentes. Para crear uno, completá nombre, estado activo, plan_id y pasajero_numeracion = sin_numeracion en la plantilla. El apellido se conserva tal como lo informás. No se generan números comerciales ni se modifican identidades existentes.</p>
      <label class="admin-import-optin"><input name="crearPlanesHistoricos" type="checkbox"><span>Crear planes históricos separados solo en la copia del ensayo</span></label>
      <p>Solo para pasajeros existentes sin historial financiero. Completá plan_historico con nombre, versión, moneda ARS, condiciones, fuente, referencia y plan_actual_id; informá total_personalizado y el concepto de cada cuota. Se conserva el plan anterior. El plan histórico queda fuera de la oferta comercial. Las altas de pasajeros y de planes se ensayan por separado.</p>
      <div class="admin-payment-actions"><button type="submit" class="admin-primary-action">Ensayar en una copia</button></div>
    </fieldset></form><p data-import-status role="status"></p><div data-import-results></div><section data-import-success hidden></section>`;
  const status=root.querySelector('[data-import-status]'),results=root.querySelector('[data-import-results]');
  const success=root.querySelector('[data-import-success]');
  const exportButton=root.querySelector('[data-import-export]');
  if(exportButton) exportButton.onclick=async()=>{
    exportButton.disabled=true;status.textContent='Preparando la copia local con documentos…';
    try {
      const response=await fetch('/api/admin/importaciones/local/copia',{cache:'no-store'});
      if(!response.ok) {const data=await response.json();throw new Error(data.error||'No pudimos preparar la copia local.');}
      const blob=await response.blob();if(!active()) return;
      download(blob,'copia-local.eaa-local.gz');
      status.textContent='Copia local descargada. Conservá el archivo para restaurar la base y sus documentos compatibles.';
    } catch(error) {if(active()) status.textContent=error instanceof TypeError?'No pudimos conectar. Volvé a intentar la descarga.':error.message;}
    finally {exportButton.disabled=false;}
  };
  root.querySelector('[data-import-template]').onclick=()=>{
    try {
      if(!globalThis.XLSX) throw new Error('La herramienta de Excel no está disponible. Recargá la página y volvé a intentar.');
      const book=XLSX.utils.book_new();
      for(const sheet of config.plantilla) XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(sheet.filas),sheet.nombre);
      XLSX.writeFile(book,'plantilla-historica.xlsx');
    } catch(error) {status.textContent=error.message;}
  };
  const form=root.querySelector('[data-import-form]');
  for(const [selected,other] of [['crearPasajeros','crearPlanesHistoricos'],['crearPlanesHistoricos','crearPasajeros']]) {
    form.elements[selected].addEventListener('change',()=>{if(form.elements[selected].checked) form.elements[other].checked=false;});
  }
  let running=false;
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(running||!config.disponible) return;
    running=true;results.replaceChildren();status.textContent='Preparando la planilla y la copia del ensayo…';
    const fieldset=form.querySelector('fieldset');
    const files=[...form.elements.planilla.files],backup=form.elements.copia.files[0],lote=form.elements.lote.value;
    const crearPasajeros=form.elements.crearPasajeros.checked;
    const crearPlanesHistoricos=form.elements.crearPlanesHistoricos.checked;
    fieldset.disabled=true;
    try {
      const hojas=await readSheets(files,config.limites);
      if(backup&&backup.size>config.limites.copia) throw new Error('La copia supera los 16 MiB permitidos.');
      const copyKey=backup?.name.endsWith('.eaa-local.gz')?'paqueteBase64':'copiaBase64';
      const payload={lote,hojas,...(crearPasajeros?{crearPasajeros:true}:{}),...(crearPlanesHistoricos?{crearPlanesHistoricos:true}:{}),...(backup?{[copyKey]:base64(new Uint8Array(await backup.arrayBuffer()))}:{})};
      status.textContent='Ensayando la aplicación y conciliando los resultados…';
      const response=await fetch('/api/admin/importaciones/local/ensayar',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const data=await response.json();
      if(!active()) return;
      const {copiaBase64,paqueteBase64,...diagnostic}=data;
      status.textContent=data.ok?'El ensayo terminó y la conciliación coincide. Descargá la copia para revisarla.':data.error||(data.estado==='sin_datos'?'La planilla está vacía. Completá los registros antes de ensayar.':'La planilla tiene observaciones para revisar.');
      const diagnosticDownload=(container,label)=>{
        const button=document.createElement('button');
        button.type='button';button.className='admin-secondary-action';button.textContent=label;
        button.onclick=()=>download(new Blob([JSON.stringify(diagnostic,null,2)+'\n'],{type:'application/json'}),'diagnostico-importacion.json');
        container.append(button);
      };
      if(data.ok&&(copiaBase64||paqueteBase64)) {
        success.hidden=false;
        success.innerHTML=`<h3>Último ensayo conciliado</h3><p>Lote ${escape(lote)}</p>
          ${data.reaplicado?'<p>El mismo lote ya estaba aplicado. Se confirmó la conciliación de esa copia.</p>':''}
          <dl class="admin-account-totals"><div><dt>Cuentas</dt><dd>${Number(data.cuentas)||0}</dd></div><div><dt>Cuotas</dt><dd>${Number(data.cuotas)||0}</dd></div><div><dt>Cobros</dt><dd>${Number(data.cobros)||0}</dd></div></dl>
          ${crearPasajeros?`<p>Altas del lote en la copia — Personas creadas: ${Number(data.personas_creadas)||0} · Pasajeros vinculados: ${Number(data.vinculos_creados)||0}. La base abierta sigue intacta.</p>`:''}
          ${crearPlanesHistoricos?`<p>Planes históricos creados en la copia: ${Number(data.planes_historicos_creados)||0}. Los planes anteriores y la base abierta siguen intactos.</p>`:''}
          <div class="admin-payment-actions"><button type="button" class="admin-primary-action" data-import-copy>Descargar copia del ensayo</button></div>`;
        success.querySelector('[data-import-copy]').onclick=()=>download(new Blob([Uint8Array.from(atob(paqueteBase64||copiaBase64),char=>char.charCodeAt(0))],{type:'application/gzip'}),paqueteBase64?'ensayo-historico.eaa-local.gz':'ensayo-historico.tar.gz');
        diagnosticDownload(success.querySelector('.admin-payment-actions'),'Descargar diagnóstico JSON');
      } else {
        results.innerHTML=`<h3>Diagnóstico del intento</h3><p>Lote ${escape(lote)}</p>${(data.observaciones||[]).length?`<ul>${data.observaciones.slice(0,20).map(row=>`<li>${escape([row.hoja,row.fila?'fila '+row.fila:'',row.celda].filter(Boolean).join(' · '))} ${escape(row.motivo)}</li>`).join('')}</ul>`:''}
          <div class="admin-payment-actions"></div>`;
        diagnosticDownload(results.querySelector('.admin-payment-actions'),'Descargar diagnóstico del intento');
      }
    } catch(error) {
      if(active()) status.textContent=error instanceof TypeError?'No pudimos conectar con el servidor. Revisá la conexión y volvé a intentar.':error.message;
    } finally {running=false;fieldset.disabled=!config.disponible;}
  });
}
