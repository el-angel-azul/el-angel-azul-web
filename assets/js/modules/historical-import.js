const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const names=['PASAJEROS','VIAJES_GRUPOS','CUOTAS','PAGOS'];
const mounts=new WeakMap();
const discardResponse=response=>{void response.body?.cancel().catch(()=>{});};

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

function transportCell(cell,date1904) {
  const value={t:cell.t||'s'};
  for(const key of ['v','w','f','F']) if(cell[key]!==undefined) value[key]=cell[key] instanceof Date?cell[key].toISOString():cell[key];
  if(cell.t==='n'&&cell.z&&XLSX.SSF.is_date(cell.z)) {
    const date=XLSX.SSF.parse_date_code(cell.v,{date1904});
    if(!date) throw new Error('La planilla contiene una fecha de Excel inválida. Revisá las fechas antes de ensayar.');
    value.t='d';
    value.v=String(date.y).padStart(4,'0')+'-'+String(date.m).padStart(2,'0')+'-'+String(date.d).padStart(2,'0')+'T00:00:00.000Z';
  }
  return value;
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
      const value=transportCell(cell,date1904);
      wire[name][address]=value;
    }
  }
  if(new TextEncoder().encode(JSON.stringify(wire)).length>limits.tablas) throw new Error('Los datos de la planilla superan los 4 MiB del ensayo.');
  return wire;
}

async function readGroupSheet(files,limits) {
  if(!globalThis.XLSX)throw new Error('La herramienta de Excel no está disponible. Recargá la página.');
  if(files.length!==1||!(/\.xlsx?$/i).test(files[0].name)||files[0].size>limits.archivo)throw new Error('Elegí una sola planilla XLS o XLSX de hasta 8 MiB.');
  let workbook;try{workbook=XLSX.read(await files[0].arrayBuffer(),{type:'array',cellDates:false,cellText:true,cellNF:true});}catch{throw new Error('No pudimos leer el estado grupal. Revisá el archivo Excel.');}
  const labels=['Contrato|Numero','Contrato|Importe','Montos|Pagos','Montos|Deuda Total','Vencidas|Deuda'];
  const candidates=workbook.SheetNames.map(name=>{const sheet=workbook.Sheets[name];const rows=XLSX.utils.sheet_to_json(sheet,{header:1,range:0,blankrows:true,defval:'',raw:true}),header=rows[0]||[];return {sheet,header,filasNoVacias:rows.flatMap((row,index)=>row.some(value=>value!==null&&value!==undefined&&String(value).trim()!=='')?[index+1]:[])};})
    .filter(({header})=>labels.every(label=>header.filter(value=>String(value).trim()===label).length===1));
  if(candidates.length!==1)throw new Error('Elegí un Excel con una única hoja de estado de cuenta grupal.');
  const {sheet,header,filasNoVacias}=candidates[0],columns=new Set(labels.map(label=>header.findIndex(value=>String(value).trim()===label)));
  if(sheet['!ref']){const range=XLSX.utils.decode_range(sheet['!ref']);if(range.e.r>=limits.filas||range.e.c>=limits.columnas)throw new Error('La planilla supera el límite de filas o columnas del ensayo.');}
  const celdas={};let count=0;const date1904=Boolean(workbook.Workbook?.WBProps?.date1904);
  for(const [address,cell]of Object.entries(sheet)){
    if(address.startsWith('!')||!columns.has(XLSX.utils.decode_cell(address).c))continue;
    if(++count>limits.celdas)throw new Error('La planilla supera las 60.000 celdas del ensayo.');
    celdas[address]=transportCell(cell,date1904);
  }
  if(new TextEncoder().encode(JSON.stringify(celdas)).length>limits.tablas)throw new Error('Los datos del estado grupal superan los 4 MiB permitidos.');
  return {celdas,filasNoVacias};
}

async function readJSON(files,kind='historia') {
  if(files.length!==1||!/\.json$/i.test(files[0].name)||files[0].size<1||files[0].size>8*1024*1024) {
    throw new Error('Elegí un solo archivo JSON de hasta 8 MiB.');
  }
  try {
    const source=new TextDecoder('utf-8',{fatal:true}).decode(await files[0].arrayBuffer()).replace(/^\uFEFF/,'');
    const history=JSON.parse(source);
    if(!history||typeof history!=='object'||Array.isArray(history)) throw new Error();
    return history;
  } catch {throw new Error((kind==='paqueteCaja'?'El paquete histórico de Caja':kind==='tutores'?'El archivo de solicitudes de tutor':kind==='contrato'?'El contrato':kind==='numeraciones'?'El archivo de numeraciones':'La historia')+' debe ser un archivo JSON UTF-8 válido. Revisá el archivo y volvé a intentar.');}
}

export async function mountHistoricalImport(root) {
  const token=Symbol(),view=location.hash;mounts.set(root,token);
  let sessionLost=false;
  const active=()=>!sessionLost&&root.isConnected&&mounts.get(root)===token&&location.hash===view;
  const unauthorized=response=>{
    if(response.status!==401)return false;
    discardResponse(response);
    if(active()){sessionLost=true;window.dispatchEvent(new Event('eaa-admin-session-lost'));}
    return true;
  };
  root.innerHTML='<h2>Importaciones</h2><p role="status">Consultando el entorno local…</p>';
  let config;
  try {
    const response=await fetch('/api/admin/importaciones/local',{cache:'no-store'});
    if(!active()){discardResponse(response);return;}
    if(unauthorized(response))return;
    config=await response.json().catch(()=>null);
    if(!response.ok||!config) throw new Error(config?.error||'No pudimos consultar Importaciones.');
  } catch(error) {
    if(active()) root.innerHTML='<h2>Importaciones</h2><p role="alert">'+escape(error.message)+'</p>';
    return;
  }
  if(!active()) return;
  root.innerHTML=`<h2>Importaciones</h2><h3>Ensayo local</h3><p>${escape(config.mensaje)}</p>
    <div class="admin-payment-actions"><button type="button" class="admin-secondary-action" data-import-template>Descargar plantilla Excel</button>${config.paqueteCompleto?'<button type="button" class="admin-secondary-action" data-import-export>Descargar copia local con documentos</button>':''}<a class="admin-secondary-action" href="#/admin/configuracion?vista=auditoria&entidad=importaciones_locales&accion=aplicar">Ver lotes aplicados</a></div>
    <form data-import-form><fieldset ${config.disponible?'':'disabled'}>
      <div class="admin-account-form-grid">
        ${config.revisiones||config.contratos||config.numeraciones||config.tutores||config.estadoGrupal||config.cajaHistorica?`<label>Tipo de importación<select name="tipo" aria-label="Tipo de importación"><option value="cuentas">Cuentas (Excel o CSV)</option>${config.revisiones?'<option value="revisiones">Revisiones (JSON)</option>':''}${config.contratos?'<option value="contrato">Contrato histórico (JSON)</option>':''}${config.numeraciones?'<option value="numeraciones">Numeraciones históricas (JSON)</option>':''}${config.tutores?'<option value="tutores">Solicitudes históricas de tutor (JSON)</option>':''}${config.estadoGrupal?'<option value="estado-grupal">Estado grupal al corte (Excel)</option>':''}${config.cajaHistorica?'<option value="caja-historica">Paquete histórico de Caja (JSON)</option>':''}</select></label>`:''}
        <label data-import-lote-label>Identificador de lote<input name="lote" required maxlength="64" pattern="[A-Za-z0-9][A-Za-z0-9_-]{0,63}" placeholder="ensayo-local-01"></label>
        <label><span data-import-source-label>Planilla histórica</span><input name="planilla" type="file" accept=".xlsx,.xls,.csv" multiple required></label>
        <label><span data-import-copy-label>Copia PGlite opcional</span><input name="copia" type="file" accept=".gz,.tar.gz,.eaa-local.gz"></label>
        <label data-import-group-fields hidden>Contrato grupal<input name="contratoCodigo" maxlength="20" pattern="[0-9]{1,20}" disabled></label>
        <label data-import-group-fields hidden>Corte UTC<input name="corteUtc" placeholder="2024-03-01T11:00:00Z" disabled></label>
      </div><p data-import-source-help>Podés elegir un Excel o los cuatro CSV de la plantilla. Cada archivo admite hasta 8 MiB y la copia hasta 16 MiB.</p>
      <p data-import-fallback-help>Si dejás la copia vacía, se toma una instantánea de la demo local. Para reintentar, elegí la copia descargada y conservá el lote y el archivo de origen.</p>
      ${config.paqueteCompleto?'<p>El paquete .eaa-local.gz conserva la base, documentos y medios compatibles. Restauralo en una aplicación local compatible, sin sembrar datos. Una base .tar.gz sola no incluye archivos. Las firmas externas requieren su PNG y metadatos completos. Las fotos del sitio, enlaces HTTPS y videos externos conservan sus referencias; sus archivos no se respaldan.</p>':''}
      <p data-import-json-diagnostic-help hidden>En el diagnóstico JSON, la fila indica la posición del registro en su sección original, empezando desde 1. No es la línea del archivo, un DNI ni un número de cuota. Los índices entre corchetes empiezan desde 0. Si no aparece una fila, revisá el lote o la copia completos.</p>
      <div data-import-legacy><p>El contrato, grupo y viaje deben existir. Por defecto, el plan asignado y su calendario deben coincidir con la planilla.</p>
      <label class="admin-import-optin"><input name="crearPasajeros" type="checkbox"><span>Crear pasajeros faltantes solo en la copia del ensayo</span></label>
      <p>Dejalo desmarcado para exigir pasajeros existentes. Para crear uno, completá nombre, estado activo, plan_id y pasajero_numeracion = sin_numeracion en la plantilla. El apellido se conserva tal como lo informás. No se generan números comerciales ni se modifican identidades existentes.</p>
      <label class="admin-import-optin"><input name="crearPlanesHistoricos" type="checkbox"><span>Crear planes históricos separados solo en la copia del ensayo</span></label>
      <p>Solo para pasajeros existentes sin historial financiero. Completá plan_historico con nombre, versión, moneda ARS, condiciones, fuente, referencia y plan_actual_id; informá total_personalizado y el concepto de cada cuota. Se conserva el plan anterior. El plan histórico queda fuera de la oferta comercial. Las altas de pasajeros y de planes se ensayan por separado.</p></div>
      <p data-import-revisions-help hidden>La historia JSON requiere un pasajero existente sin historial financiero previo, sus revisiones consecutivas, cuotas, cobros y autorizaciones documentadas. Se ensaya en otra copia; no se generan identidades ni números comerciales.</p>
      <p data-import-identifiers-help hidden>La fuente debe indicar los números originales y pasajeros existentes sin ambigüedad. Para un contrato individual hace falta una ficha ya aprobada y coherente. El ensayo conserva las series; no genera correlativos, firmas ni fichas.</p>
      <p data-import-tutors-help hidden>La fuente informa el pasajero existente, los datos completos del tutor, su aceptación declarada y la procedencia original. Solo se crean solicitudes pendientes en otra copia. La aceptación declarada no verifica identidad ni concede acceso. Para vincular al responsable, revisá y verificá la solicitud por el circuito habitual después de restaurar la copia.</p>
      <p data-import-cash-help hidden>Elegí la fuente JSON original y obligatoriamente una copia de origen. El paquete debe incluir el turno completo, sus monedas, cobros, gastos, arqueo, revisiones, banco y bajas explícitas. El ensayo aplica todo en otra copia o revierte el lote completo. No acepta originales ni verifica la mora histórica o la totalidad de las cuentas al decidir.</p>
      <p data-import-group-help hidden>Elegí obligatoriamente una copia de origen e indicá el instante UTC del estado de cuenta. Se cotejan los cuatro importes con su historia, sin recargos automáticos. Este contraste solo consulta esa copia: no importa registros ni genera otra copia. El informe excluye nombres y números individuales.</p>
      <p data-import-contract-help hidden>El grupo y producto deben existir y coincidir con las fechas del contrato. El JSON incluye suscriptores, planes, servicios, condiciones y procedencia explícitos. La inscripción queda cerrada; este ensayo no registra una firma ni acredita el cotejo del PDF original.</p>
      <div class="admin-payment-actions"><button type="submit" class="admin-primary-action">Ensayar en una copia</button></div>
    </fieldset></form><p data-import-status role="status"></p><div data-import-results></div><section data-import-success hidden></section>`;
  const status=root.querySelector('[data-import-status]'),results=root.querySelector('[data-import-results]');
  const success=root.querySelector('[data-import-success]');
  const exportButton=root.querySelector('[data-import-export]');
  if(exportButton) exportButton.onclick=async()=>{
    if(!active()||exportButton.disabled)return;
    exportButton.disabled=true;status.textContent='Preparando la copia local con documentos…';
    try {
      const response=await fetch('/api/admin/importaciones/local/copia',{cache:'no-store'});
      if(!active()){discardResponse(response);return;}
      if(unauthorized(response))return;
      if(!response.ok) {const data=await response.json().catch(()=>({}));throw new Error(data.error||'No pudimos preparar la copia local.');}
      const blob=await response.blob();if(!active()) return;
      download(blob,'copia-local.eaa-local.gz');
      status.textContent='Copia local descargada. Conservá el archivo para restaurar la base y sus documentos compatibles.';
    } catch(error) {if(active()) status.textContent=error instanceof TypeError?'No pudimos conectar. Volvé a intentar la descarga.':error.message;}
    finally {if(active())exportButton.disabled=false;}
  };
  root.querySelector('[data-import-template]').onclick=()=>{
    if(!active())return;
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
  const mode=()=>config.cajaHistorica&&form.elements.tipo?.value==='caja-historica'?'caja-historica':config.estadoGrupal&&form.elements.tipo?.value==='estado-grupal'?'estado-grupal':config.tutores&&form.elements.tipo?.value==='tutores'?'tutores':config.numeraciones&&form.elements.tipo?.value==='numeraciones'?'numeraciones':config.contratos&&form.elements.tipo?.value==='contrato'?'contrato':config.revisiones&&form.elements.tipo?.value==='revisiones'?'revisiones':'cuentas';
  const sourceHelp=root.querySelector('[data-import-source-help]');
  const defaultHelp=sourceHelp.textContent;
  form.elements.tipo?.addEventListener('change',()=>{
    const kind=mode(),group=kind==='estado-grupal',cash=kind==='caja-historica',json=kind!=='cuentas'&&!group;
    form.elements.planilla.value='';
    form.elements.planilla.accept=group?'.xlsx,.xls':json?'.json':'.xlsx,.xls,.csv';
    form.elements.planilla.multiple=!json&&!group;
    root.querySelector('[data-import-source-label]').textContent=group?'Estado de cuenta grupal Excel':cash?'Paquete histórico de Caja JSON':kind==='tutores'?'Solicitudes históricas de tutor JSON':kind==='numeraciones'?'Numeraciones históricas JSON':kind==='contrato'?'Contrato histórico JSON':json?'Historia de revisiones JSON':'Planilla histórica';
    sourceHelp.textContent=group?'Elegí un único XLS o XLSX de hasta 8 MiB y una copia de origen de hasta 16 MiB. La fecha no se toma del archivo.':cash?'Elegí un archivo JSON UTF-8 de hasta 8 MiB y una copia de origen obligatoria de hasta 16 MiB.':json?'Elegí un archivo JSON UTF-8 de hasta 8 MiB. La copia opcional admite hasta 16 MiB.':defaultHelp;
    root.querySelector('[data-import-legacy]').hidden=json||group;
    root.querySelector('[data-import-json-diagnostic-help]').hidden=!json;
    root.querySelector('[data-import-revisions-help]').hidden=kind!=='revisiones';
    root.querySelector('[data-import-contract-help]').hidden=kind!=='contrato';
    root.querySelector('[data-import-identifiers-help]').hidden=kind!=='numeraciones';
    root.querySelector('[data-import-tutors-help]').hidden=kind!=='tutores';
    root.querySelector('[data-import-group-help]').hidden=!group;
    root.querySelector('[data-import-cash-help]').hidden=!cash;
    root.querySelector('[data-import-lote-label]').hidden=group;form.elements.lote.disabled=group;
    root.querySelector('[data-import-copy-label]').textContent=group||cash?'Copia local de origen (obligatoria)':'Copia PGlite opcional';form.elements.copia.required=group||cash;
    root.querySelector('[data-import-fallback-help]').hidden=group||cash;
    for(const label of root.querySelectorAll('[data-import-group-fields]'))label.hidden=!group;
    for(const field of ['contratoCodigo','corteUtc']){form.elements[field].disabled=!group;form.elements[field].required=group;}
    form.querySelector('button[type=submit]').textContent=group?'Contrastar la copia al corte':'Ensayar en una copia';
    for(const field of ['crearPasajeros','crearPlanesHistoricos']) form.elements[field].disabled=json||group;
  });
  let running=false;
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(running||!config.disponible||!active()) return;
    running=true;results.replaceChildren();status.textContent=mode()==='estado-grupal'?'Preparando el estado grupal y la copia de origen…':mode()==='cuentas'?'Preparando la planilla y la copia del ensayo…':'Preparando el JSON y la copia del ensayo…';
    const fieldset=form.querySelector('fieldset');
    const files=[...form.elements.planilla.files],backup=form.elements.copia.files[0],lote=form.elements.lote.value;
    const kind=mode(),revisions=kind==='revisiones',contract=kind==='contrato',identifiers=kind==='numeraciones',tutors=kind==='tutores',group=kind==='estado-grupal',cash=kind==='caja-historica',json=kind!=='cuentas'&&!group;
    const crearPasajeros=!json&&!group&&form.elements.crearPasajeros.checked;
    const crearPlanesHistoricos=!json&&!group&&form.elements.crearPlanesHistoricos.checked;
    fieldset.disabled=true;
    try {
      if((group||cash)&&!backup)throw new Error('Elegí una copia de origen para este ensayo.');
      const source=group?{contratoCodigo:form.elements.contratoCodigo.value,corteUtc:form.elements.corteUtc.value,hoja:await readGroupSheet(files,config.limites)}:json?{[cash?'paqueteCaja':tutors?'tutores':identifiers?'numeraciones':contract?'contrato':'historia']:await readJSON(files,cash?'paqueteCaja':tutors?'tutores':identifiers?'numeraciones':contract?'contrato':'historia')}:{hojas:await readSheets(files,config.limites)};
      if(!active()) return;
      if(backup&&backup.size>config.limites.copia) throw new Error('La copia supera los 16 MiB permitidos.');
      const copyKey=backup?.name.endsWith('.eaa-local.gz')?'paqueteBase64':'copiaBase64';
      const payload={...(!group?{lote}:{}),...source,...(crearPasajeros?{crearPasajeros:true}:{}),...(crearPlanesHistoricos?{crearPlanesHistoricos:true}:{}),...(backup?{[copyKey]:base64(new Uint8Array(await backup.arrayBuffer()))}:{})};
      const body=JSON.stringify(payload);
      if(new TextEncoder().encode(body).length>28*1024*1024) {
        throw new Error('La fuente y la copia juntas superan los 28 MiB permitidos para el envío. Elegí una copia o fuente más pequeña.');
      }
      if(!active()) return;
      status.textContent=group?'Contrastando el estado grupal en la copia elegida…':'Ensayando la aplicación y conciliando los resultados…';
      const endpoint=cash?'/api/admin/importaciones/local/caja-historica':group?'/api/admin/importaciones/local/estado-grupal':tutors?'/api/admin/importaciones/local/tutores':identifiers?'/api/admin/importaciones/local/numeraciones':contract?'/api/admin/importaciones/local/contratos':revisions?'/api/admin/importaciones/local/revisiones':'/api/admin/importaciones/local/ensayar';
      const response=await fetch(endpoint,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body});
      if(!active()){discardResponse(response);return;}
      if(unauthorized(response)) return;
      const data=await response.json().catch(()=>null);
      if(!active()) return;
      if(!data) throw new Error('No recibimos el resultado del ensayo. Volvé a intentar.');
      const {copiaBase64,paqueteBase64,...diagnostic}=data;
      status.textContent=group?(data.estado==='sin_diferencias_asof'?'El estado grupal coincide al corte indicado. No se modificó la copia.':data.estado==='no_determinable'?'No se pudo determinar el estado grupal al corte. Revisá el diagnóstico.':data.estado==='requiere_revision'?'El estado grupal tiene diferencias al corte. Revisá el diagnóstico.':data.error||'Revisá la planilla y la copia del contraste.'):data.ok?(cash?'El ensayo financiero terminó. Descargá la copia; el cotejo documental sigue pendiente.':'El ensayo terminó y la conciliación coincide. Descargá la copia para revisarla.'):data.error||(data.estado==='sin_datos'?'La planilla está vacía. Completá los registros antes de ensayar.':'La planilla tiene observaciones para revisar.');
      const diagnosticDownload=(container,label)=>{
        const button=document.createElement('button');
        button.type='button';button.className='admin-secondary-action';button.textContent=label;
        button.onclick=()=>{if(active())download(new Blob([JSON.stringify(diagnostic,null,2)+'\n'],{type:'application/json'}),'diagnostico-importacion.json');};
        container.append(button);
      };
      if(group){
        const verified=value=>Number.isSafeInteger(value)&&value>=0?String(value):'Sin verificar';
        results.innerHTML=`<h3>Diagnóstico del contraste al corte</h3><p>Corte UTC: ${escape(data.alcance?.corte_utc||form.elements.corteUtc.value)}</p><p>Coincidencias: ${verified(data.contraste?.coincidentes)} · Filas observadas: ${verified(data.contraste?.observados)} · Cuentas sin fila: ${verified(data.contraste?.omitidos_en_planilla)}</p><p>Se cotejan contratado, pagado, deuda firmada y vencido base. Sin recargos automáticos.</p>${(data.observaciones||[]).length?`<ul>${data.observaciones.slice(0,20).map(row=>`<li>${row.fila?'Fila '+escape(row.fila)+': ':''}${escape(row.motivo)}${row.campos?.length?' ('+escape(row.campos.join(', '))+')':''}</li>`).join('')}</ul>`:''}${data.cuentas_posteriores_al_corte?.length?`<p>Cuentas posteriores al corte: ${verified(data.cuentas_posteriores_al_corte.length)}. El diagnóstico conserva sus fechas sin asignarles saldos.</p>`:''}<p>La base abierta y la copia elegida siguen intactas. Este contraste no genera una nueva copia.</p><div class="admin-payment-actions"></div>`;
        diagnosticDownload(results.querySelector('.admin-payment-actions'),'Descargar contraste JSON');
      }else if(data.ok&&(copiaBase64||paqueteBase64)) {
        success.hidden=false;
        const verifiedCount=value=>Number.isSafeInteger(value)&&value>=0?String(value):'Sin verificar';
        const counters=cash?[['Historias',data.historias],['Cobros',data.cobros],['Egresos',data.egresos],['Anulaciones',data.anulaciones],['Correcciones',data.correcciones],['Acreditaciones',data.acreditaciones],['Bajas',data.bajas],['Devoluciones',data.devoluciones],['Cortes financieros cotejados',data.snapshots_financieros_cotejados],['Cierres financieros de bajas',data.cierres_financieros_bajas_verificados]]:tutors?[['Solicitudes creadas',data.solicitudes_creadas],['Solicitudes pendientes',data.pendientes],['Identidades verificadas',data.identidades_verificadas],['Vínculos creados',data.vinculos_creados],['Accesos creados',data.accesos_creados]]:identifiers?[['Clientes creados',data.clientes_creados],['Clientes existentes',data.clientes_existentes],['Contratos individuales creados',data.individuales_creados],['Contratos individuales existentes',data.individuales_existentes],['Series ausentes',data.series_ausentes]]:contract?[['Contratos',data.contratos],['Planes',data.planes],['Suscriptores',data.suscriptores]]:revisions?[['Revisiones',data.revisiones],['Cuotas',data.cuotas],['Cobros',data.cobros],['Autorizaciones',data.autorizaciones],...(Object.hasOwn(data,'acreditaciones')?[['Acreditaciones',data.acreditaciones]]:[])]:null;
        const signatureStatus=data.firma_pendiente===true?'Firma documental pendiente. Este ensayo no registra una firma.':data.firma_pendiente===false?'La copia conserva una firma registrada por el circuito habitual del contrato.':'Firma documental sin verificar.';
        const sourceStatus=data.fuente_documental_cotejada===false?'La fuente documental todavía no fue cotejada. Revisá el original por el circuito habitual antes de habilitar el contrato.':'Cotejo de la fuente documental sin verificar.';
        success.innerHTML=`<h3>${cash?'Último ensayo financiero de Caja':'Último ensayo conciliado'}</h3><p>Lote ${escape(lote)}</p>
          ${data.reaplicado?'<p>El mismo lote ya estaba aplicado. Se confirmó la conciliación de esa copia.</p>':''}
          ${json?`<dl class="admin-account-totals">${counters.map(([label,value])=>`<div><dt>${label}</dt><dd>${verifiedCount(value)}</dd></div>`).join('')}</dl>${cash?`<p>${data.fuente_documental_cotejada===false?'Fuente documental pendiente de cotejo.':'Cotejo documental sin verificar.'} ${data.mora_historica_cotejada===false?'Mora histórica pendiente de verificar.':'Mora histórica sin verificar.'} ${data.cuentas_al_decidir_totalmente_verificadas===false?'Las cuentas al decidir no están verificadas completamente.':'Verificación completa de las cuentas al decidir sin acreditar.'}</p><p>Se reconstruyó el turno y su arqueo en otra copia. Los cotejos financieros no sustituyen la revisión documental ni las reglas de mora. La base y la Caja abiertas siguen intactas.</p>`:tutors?'<p>Se crearon solicitudes pendientes en otra copia. Este ensayo no verifica identidad ni concede acceso al portal. La base abierta sigue intacta; la revisión y verificación posteriores usan el circuito habitual.</p>':identifiers?'<p>Se conservaron los números informados y la configuración de las series. Si un registro ya existía, conserva su fecha y autor: este ensayo no acredita su cotejo documental. La base abierta sigue intacta.</p>':contract?`<p>${escape(signatureStatus)}</p><p>${escape(sourceStatus)}</p><p>El contrato importado conserva la inscripción cerrada.</p>`:'<p>La historia se reconstruyó en otra copia. La base abierta conserva sus datos.</p>'}`:`<dl class="admin-account-totals"><div><dt>Cuentas</dt><dd>${Number(data.cuentas)||0}</dd></div><div><dt>Cuotas</dt><dd>${Number(data.cuotas)||0}</dd></div><div><dt>Cobros</dt><dd>${Number(data.cobros)||0}</dd></div></dl>`}
          ${crearPasajeros?`<p>Altas del lote en la copia — Personas creadas: ${Number(data.personas_creadas)||0} · Pasajeros vinculados: ${Number(data.vinculos_creados)||0}. La base abierta sigue intacta.</p>`:''}
          ${crearPlanesHistoricos?`<p>Planes históricos creados en la copia: ${Number(data.planes_historicos_creados)||0}. Los planes anteriores y la base abierta siguen intactos.</p>`:''}
          <div class="admin-payment-actions"><button type="button" class="admin-primary-action" data-import-copy>Descargar copia del ensayo</button></div>`;
        success.querySelector('[data-import-copy]').onclick=()=>{if(!active())return;download(new Blob([Uint8Array.from(atob(paqueteBase64||copiaBase64),char=>char.charCodeAt(0))],{type:'application/gzip'}),paqueteBase64?'ensayo-historico.eaa-local.gz':'ensayo-historico.tar.gz');};
        diagnosticDownload(success.querySelector('.admin-payment-actions'),'Descargar diagnóstico JSON');
      } else {
        results.innerHTML=`<h3>Diagnóstico del intento</h3><p>Lote ${escape(lote)}</p>${(data.observaciones||[]).length?`<ul>${data.observaciones.slice(0,20).map(row=>`<li>${escape([row.hoja,row.fila?'fila '+row.fila:'',row.celda].filter(Boolean).join(' · '))} ${escape(row.motivo)}</li>`).join('')}</ul>`:''}
          <div class="admin-payment-actions"></div>`;
        diagnosticDownload(results.querySelector('.admin-payment-actions'),'Descargar diagnóstico del intento');
      }
    } catch(error) {
      if(active()) status.textContent=error instanceof TypeError?'No pudimos conectar con el servidor. Revisá la conexión y volvé a intentar.':error.message;
    } finally {running=false;if(active())fieldset.disabled=!config.disponible;}
  });
}
