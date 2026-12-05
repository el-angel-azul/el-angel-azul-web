// Diagnóstico local de archivos históricos. Lee Excel o un directorio CSV.
const fs=require('node:fs');
const path=require('node:path');
const {TextDecoder}=require('node:util');

const schemas={
  PASAJEROS:['contrato_codigo','pasajero_dni','pasajero_tipo_doc','grupo_codigo','viaje_codigo','total_personalizado'],
  VIAJES_GRUPOS:['grupo_codigo','viaje_codigo','total_viaje'],
  CUOTAS:['contrato_codigo','pasajero_dni','cuota_numero','cuota_monto','cuota_vencimiento','cuota_estado'],
  PAGOS:['contrato_codigo','pasajero_dni','pago_fecha','pago_monto','pago_medio','pago_estado','cuota_asociada']
};

const numberHeaders=['contrato_individual','numero_cliente'];
const identityHeaders=['pasajero_nombre','pasajero_apellido','pasajero_estado','plan_id','pasajero_numeracion','pasajero_nacimiento'];
const carriedCreditHeader='cuota_credito_arrastrado';
const conversionHeaders=['pago_moneda_recibida','pago_importe_recibido','pago_cotizacion'];
const accreditationHeader='pago_fecha_acreditacion';
const bankHeaders=['pago_cuenta_acreditacion','pago_referencia_extracto'];
const paymentReferenceHeader='pago_referencia';
const previousRevisionHeader='cuota_revision_anterior';
const allocationHeader='pago_imputaciones';
const secondHeaders=['cuota_segundo_vencimiento','cuota_segundo_importe'];
const historicalPlanHeader='plan_historico';
const quotaConceptHeader='cuota_concepto';

const key=(...parts)=>JSON.stringify(parts);
// Las hojas antiguas no incluían tipo: su ausencia significa exclusivamente DNI.
// Tipos canónicos del validador de adhesión; nunca se reescribe la fuente.
const {TIPOS_DOCUMENTO}=require('../assets/js/modules/ficha-validation');
function sourceDocumentType(row) {
  const value=row.pasajero_tipo_doc;
  if(value===undefined||value==='')return row.hoja==='PASAJEROS'?null:'DNI';
  return typeof value==='string'?TIPOS_DOCUMENTO.find(type=>type.toUpperCase()===value.toUpperCase())||null:null;
}
function validDocument(row) {
  const type=sourceDocumentType(row),number=row.pasajero_dni;
  return typeof number==='string'&&(type==='Pasaporte'?/^[A-Z0-9]{6,15}$/.test(number):
    type==='DNI'?/^\d{7,8}$/.test(number):['LC','LE'].includes(type)&&/^\d{6,8}$/.test(number));
}
const passengerKey=row=>key(row.contrato_codigo,sourceDocumentType(row),row.pasajero_dni);
const groupKey=row=>key(row.viaje_codigo,row.grupo_codigo);
function sourceHistoricalPlan(row) {
  if(!row[historicalPlanHeader]) return null;
  if(typeof row[historicalPlanHeader]!=='string'||row[historicalPlanHeader].length>20000) return false;
  let plan;
  try {plan=JSON.parse(row[historicalPlanHeader]);} catch {return false;}
  const fields=['nombre','version','moneda','condiciones','fuente','referencia','plan_actual_id'];
  if(!plan||typeof plan!=='object'||Array.isArray(plan)||Object.keys(plan).length!==fields.length||
    fields.some(field=>!Object.hasOwn(plan,field))||plan.moneda!=='ARS'||
    !Number.isSafeInteger(plan.version)||plan.version<1||plan.version>2147483647||
    typeof plan.condiciones!=='string'||plan.condiciones.length>10000||plan.condiciones!==plan.condiciones.trim()||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(plan.plan_actual_id||'')) return false;
  for(const [field,max] of [['nombre',180],['fuente',200],['referencia',1000]]) {
    const value=plan[field];
    if(typeof value!=='string'||value.length<2||value.length>max||value!==value.trim()||/[\u0000-\u001f\u007f]/.test(value)) return false;
  }
  return plan;
}
const paymentMedium=value=>value.toLowerCase().replace(/\s+/g,'_');
const cents=value=>{
  if(!/^\d{1,13}([.,]\d{1,2})?$/.test(value)) return null;
  const [whole,fraction='']=value.split(/[.,]/);
  return BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
};

function sourceAllocations(row) {
  if(!row[allocationHeader]) {
    return row.cuota_asociada ? [{numero:row.cuota_asociada,monto:cents(row.pago_monto)?.toString(),
      revision:row[previousRevisionHeader]||null}] : [];
  }
  if(row.cuota_asociada || row[previousRevisionHeader] || row[allocationHeader].length>100000) return null;
  let entries;
  try {entries=JSON.parse(row[allocationHeader]);} catch {return null;}
  if(!Array.isArray(entries)||entries.length>1000) return null;
  const allocations=[],seen=new Set();
  let total=0n;
  for(const entry of entries) {
    if(!entry || typeof entry!=='object' || Array.isArray(entry) ||
       Object.keys(entry).some(field=>!['cuota_numero','monto','revision_anterior'].includes(field))) return null;
    const number=String(entry.cuota_numero??'');
    const revision=entry.revision_anterior===undefined ? null : String(entry.revision_anterior);
    const amount=typeof entry.monto==='string'?cents(entry.monto):null;
    if(!/^[1-9]\d{0,8}$/.test(number) || (revision!==null&&!/^[1-9]\d{0,8}$/.test(revision)) ||
       amount===null || amount<=0n || seen.has(key(revision,number))) return null;
    seen.add(key(revision,number));
    total+=amount;
    allocations.push({numero:number,monto:String(amount),revision});
  }
  const payment=cents(row.pago_monto);
  return payment!==null && total<=payment ? allocations : null;
}

const allocationSignature=rows=>rows.map(row=>key(row.revision??null,String(row.numero),row.monto)).sort().join('|');

function sourceConversion(row) {
  if(!conversionHeaders.some(field=>row[field])) return null;
  const currency=row.pago_moneda_recibida?.toUpperCase();
  const received=cents(row.pago_importe_recibido);
  const rate=/^(\d{1,9})(?:[.,](\d{1,6}))?$/.exec(row.pago_cotizacion);
  if(!/^[A-Z]{3}$/.test(currency||'')||currency==='ARS'||!received||received>99_999_999_999n||!rate) return false;
  const micros=BigInt(rate[1])*1_000_000n+BigInt((rate[2]||'').padEnd(6,'0'));
  if(!micros||(received*micros+500_000n)/1_000_000n!==cents(row.pago_monto)) return false;
  return {moneda_recibida:currency,recibido_centavos:String(received),cotizacion_micros:String(micros)};
}

const bankReferenceKey=value=>String(value??'').toLowerCase();

function sourceAccreditation(row) {
  const date=row[accreditationHeader]||'';
  const account=row[bankHeaders[0]]||'',reference=row[bankHeaders[1]]||'';
  if(!date&&!account&&!reference) return null;
  const normalized=normalizedDate(date);
  if(paymentMedium(row.pago_medio)!=='transferencia'||!normalized) return false;
  // Los archivos anteriores pueden informar únicamente la fecha para cotejarla.
  if(!account&&!reference) return {fecha_acreditacion:normalized};
  if([account,reference].some(value=>value.trim().length<2||value.length>120)) return false;
  return {fecha_acreditacion:normalized,cuenta:account,referencia:reference};
}

function normalizedDate(value) {
  const match=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  const iso=match?`${match[3]}-${match[2]}-${match[1]}`:value;
  return /^\d{4}-\d{2}-\d{2}$/.test(iso)&&!iso.startsWith('0000')&&
    Number.isFinite(Date.parse(iso))&&new Date(iso).toISOString().slice(0,10)===iso?iso:null;
}

function cellText(value) {
  if (value instanceof Date) return Number.isFinite(value.getTime())?value.toISOString().slice(0,10):'';
  return String(value??'').trim();
}

const identifierHeaders=new Set(['contrato_codigo','pasajero_dni','grupo_codigo','viaje_codigo',...numberHeaders,paymentReferenceHeader,...bankHeaders]);
const amountHeaders=new Set(['total_personalizado','total_viaje','cuota_monto','cuota_segundo_importe',
  carriedCreditHeader,'pago_monto','pago_importe_recibido','pago_cotizacion']);

class HistoricalInputError extends Error {
  constructor(message, location={}) {
    super(message);
    this.observation={...location,motivo:message};
  }
}

function rosterEntries(rows) {
  const headers=(rows[0]||[]).map(cellText);
  const columns=['Contrato','Pasajero|Tipo Doc.','Pasajero|Documento'].map(header=>{
    const position=headers.indexOf(header);
    if(position<0||headers.lastIndexOf(header)!==position) {
      throw new HistoricalInputError('Falta una columna del padrón o está duplicada.',{fila:1,columna:header});
    }
    return position;
  });
  return rows.slice(1).flatMap((row,index)=>{
    if(!row.some(value=>cellText(value))) return [];
    const [contract,type,document]=columns.map(column=>cellText(row[column]));
    return [{fila:index+2,contract,type:type.toUpperCase(),document}];
  });
}

function previewRoster(rows,groupCode) {
  if (!/^\d{1,20}$/.test(groupCode||'')) throw new HistoricalInputError('Indicá el número del contrato grupal.');
  const entries=rosterEntries(rows);
  const observations=[];
  const agreements=new Set(),passengers=new Set();
  const total=entries.length;
  let compatible=0;
  const format=new RegExp('^'+groupCode+'-\\d+$');
  for(const {fila,contract,type,document} of entries) {
    const location={fila};
    if(!format.test(contract)) observations.push({...location,motivo:'El contrato individual no coincide con el grupo informado.'});
    else compatible++;
    if(contract && agreements.has(contract)) observations.push({...location,motivo:'Contrato individual repetido.'});
    if(contract) agreements.add(contract);
    if(!type||!document) observations.push({...location,motivo:'Falta el tipo o número de documento del pasajero.'});
    else {
      const identity=key(type,document);
      if(passengers.has(identity)) observations.push({...location,motivo:'Documento de pasajero repetido.'});
      passengers.add(identity);
    }
  }
  return {estado:!total?'sin_datos':observations.length?'requiere_revision':'previsualizado',
    filas:total,contratos_compatibles:compatible,contratos_distintos:agreements.size,
    documentos_distintos:passengers.size,observaciones:observations};
}

async function contrastRoster(rows,groupCode,pool) {
  const report=previewRoster(rows,groupCode);
  const entries=rosterEntries(rows);
  const invalid=new Set(report.observaciones.map(row=>row.fila));
  const {rows:matches}=await pool.query(`
    select c.id as contrato_id,pe.tipo_documento as tipo,pe.numero_documento as documento,ci.numero as numero
    from contratos c join viajes v on v.id=c.viaje_id
    left join pasajeros p on p.contrato_id=c.id left join personas pe on pe.id=p.persona_id
    left join contratos_individuales ci on ci.pasajero_id=p.id
    where c.codigo_contrato=$1 and v.categoria in ('estudiantil','mixto')`,[groupCode]);
  const groupCount=new Set(matches.map(row=>row.contrato_id)).size;
  if(groupCount!==1) return {...report,estado:'requiere_revision',contraste:{
    contrato:groupCount?'ambiguo':'ausente',coincidentes:0,observados:0,omitidos_en_padron:null
  }};
  const stored=matches.filter(row=>row.documento!==null);
  const byDocument=new Map();
  for(const row of stored) {
    const identity=key(row.tipo.toUpperCase(),row.documento);
    if(!byDocument.has(identity)) byDocument.set(identity,[]);
    byDocument.get(identity).push(row.numero);
  }
  const documentCounts=new Map(),contractCounts=new Map();
  for(const row of entries) {
    const identity=key(row.type,row.document);
    documentCounts.set(identity,(documentCounts.get(identity)||0)+1);
    contractCounts.set(row.contract,(contractCounts.get(row.contract)||0)+1);
  }
  const match={contrato:'encontrado',coincidentes:0,observados:0,omitidos_en_padron:stored.filter(row=>
    !documentCounts.has(key(row.tipo.toUpperCase(),row.documento))).length};
  for(const row of entries) {
    const identity=key(row.type,row.document);
    if(invalid.has(row.fila)||contractCounts.get(row.contract)>1||documentCounts.get(identity)>1) continue;
    const candidates=byDocument.get(identity)||[];
    if(candidates.length===1 && candidates[0]===row.contract) {
      match.coincidentes++;
      continue;
    }
    match.observados++;
    const motivo=candidates.length>1?'El documento tiene más de un pasajero en la copia.'
      : !candidates.length?'El pasajero no aparece en este contrato en la copia.'
      : !candidates[0]?'El pasajero no tiene contrato individual en la copia.'
      : 'El número de contrato individual difiere en la copia.';
    report.observaciones.push({fila:row.fila,motivo});
  }
  return {...report,estado:report.observaciones.length||match.omitidos_en_padron?'requiere_revision':report.estado,
    contraste:match};
}

function readHistoricalInput(file,xlsx) {
  if(!fs.statSync(file).isDirectory()) {
    if(!['.xlsx','.xls'].includes(path.extname(file).toLowerCase())) {
      throw new HistoricalInputError('Elegí un archivo XLSX o XLS, o un directorio con los cuatro CSV.');
    }
    const workbook=xlsx.read(fs.readFileSync(file),{type:'buffer',cellDates:false,cellText:true,cellNF:true});
    const date1904=Boolean(workbook.Workbook?.WBProps?.date1904);
    for(const name of Object.keys(schemas)) {
      const sheet=workbook.Sheets[name];
      for(const [address,cell] of Object.entries(sheet||{})) {
        if(address.startsWith('!')||cell.t!=='n'||!cell.z||cell.f||cell.F||!xlsx.SSF.is_date(cell.z)) continue;
        const date=xlsx.SSF.parse_date_code(cell.v,{date1904});
        const iso=date?String(date.y).padStart(4,'0')+'-'+String(date.m).padStart(2,'0')+'-'+String(date.d).padStart(2,'0'):'';
        if(!normalizedDate(iso)) {
          throw new HistoricalInputError(`${name}: revisá la fecha de Excel de la celda ${address}.`,
            {hoja:name,fila:xlsx.utils.decode_cell(address).r+1,celda:address});
        }
        // El serial representa un día civil. Evitar el desplazamiento por huso horario.
        cell.t='s';cell.v=iso;
      }
    }
    return workbook;
  }
  const Sheets={};
  for(const name of Object.keys(schemas)) {
    const csvFile=path.join(file,name+'.csv');
    if(!fs.existsSync(csvFile)) throw new HistoricalInputError(`Falta ${name}.csv en el directorio histórico.`,{hoja:name});
    const bytes=fs.readFileSync(csvFile);
    let text;
    try { text=new TextDecoder('utf-8',{fatal:true}).decode(bytes); }
    catch (_) { throw new HistoricalInputError(`${name}.csv debe estar codificado como UTF-8.`,{hoja:name}); }
    const header=text.split(/\r?\n/,1)[0];
    const delimiter=header.includes(';')?';':',';
    const parsed=xlsx.read(text,{type:'string',raw:true,FS:delimiter});
    Sheets[name]=parsed.Sheets[parsed.SheetNames[0]];
  }
  return {Sheets};
}

function fixedCell(sheet,xlsx,name,row,column,header,{amount=false}={}) {
  const address=xlsx.utils.encode_cell({r:row,c:column});
  const cell=sheet[address];
  if (cell?.f || cell?.F || cell?.t==='e') {
    throw new HistoricalInputError(`${name}: revisá la celda ${address} (${header}). Se requiere un valor fijo sin errores.`,
      {hoja:name,fila:row+1,celda:address,columna:header});
  }
  const numericDateFormat=cell?.z&&xlsx.SSF?.is_date?.(cell.z)&&
    (cell.t==='n'||(cell.t==='s'&&normalizedDate(cell.v)));
  if(amount && (cell?.t==='d' || cell?.v instanceof Date || numericDateFormat)) {
    throw new HistoricalInputError(`${name}: revisá la celda ${address} (${header}). El importe tiene formato de fecha.`,
      {hoja:name,fila:row+1,celda:address,columna:header});
  }
  return cell;
}

function readRows(workbook,xlsx,name) {
  const sheet=workbook.Sheets[name];
  if(!sheet) throw new HistoricalInputError(`Falta la hoja ${name}.`,{hoja:name});
  const data=xlsx.utils.sheet_to_json(sheet,{header:1,range:0,blankrows:true,defval:'',raw:true});
  const headers=(data.shift()||[]).map(value=>String(value).trim());
  const hasSecond=name==='CUOTAS'&&secondHeaders.some(header=>headers.includes(header));
  const optional=(name==='PASAJEROS'?[...numberHeaders,...identityHeaders,historicalPlanHeader]:name==='PAGOS'?['pasajero_tipo_doc',allocationHeader,previousRevisionHeader,paymentReferenceHeader,accreditationHeader,...bankHeaders,...conversionHeaders]:name==='CUOTAS'?['pasajero_tipo_doc',carriedCreditHeader,quotaConceptHeader]:[])
    .filter(header=>headers.includes(header));
  const expected=[...schemas[name],...(hasSecond?secondHeaders:[]),...optional];
  const entries=expected.map(header=>{
    const index=headers.indexOf(header);
    if(index<0||headers.lastIndexOf(header)!==index) throw new HistoricalInputError(`${name}: columna obligatoria ausente o duplicada (${header}).`,{hoja:name,fila:1,columna:header});
    return [header,index];
  });
  return data.flatMap((values,index)=>{
    for (const [header,column] of entries) {
      const address=xlsx.utils.encode_cell({r:index+1,c:column});
      const cell=fixedCell(sheet,xlsx,name,index+1,column,header,{amount:amountHeaders.has(header)});
      if(identifierHeaders.has(header) && cell?.t==='n') {
        if(!Number.isSafeInteger(cell.v) || cell.v<0 || cell.v>=1e15) {
          throw new HistoricalInputError(`${name}: revisá la celda ${address} (${header}). Guardá el identificador como texto.`,
            {hoja:name,fila:index+2,celda:address,columna:header});
        }
        if(/^0\d+$/.test(cell.w||'') && Number(cell.w)===cell.v) values[column]=cell.w;
      }
    }
    if(!values.some(value=>String(value).trim())) return [];
    return [{hoja:name,fila:index+2,...Object.fromEntries(entries.map(([header,column])=>[header,cellText(values[column])]))}];
  });
}

function readTables(workbook,xlsx) {
  return Object.fromEntries(Object.keys(schemas).map(name=>[name,readRows(workbook,xlsx,name)]));
}

function preview(workbook,xlsx) {
  return previewTables(readTables(workbook,xlsx));
}

function previewTables(tables) {
  const alerts=[];
  const flag=(row,motivo)=>alerts.push({hoja:row.hoja,fila:row.fila,motivo});
  function unique(rows,identify,valid) {
    const map=new Map();
    const duplicates=new Set();
    for(const row of rows) {
      if(!valid(row)){flag(row,'Identificador vacío o inválido');continue;}
      const id=identify(row);
      if(duplicates.has(id)){flag(row,'Identificador duplicado');continue;}
      if(map.has(id)){
        flag(map.get(id),'Identificador duplicado');
        flag(row,'Identificador duplicado');
        duplicates.add(id);
        map.delete(id);
      } else map.set(id,row);
    }
    return map;
  }

  // Una fila antigua puede referir a DNI solo si el contrato/número no es ambiguo.
  // No se adivina la identidad de una cuota o un pago sin tipo.
  const sourceTypes=new Map();
  for(const row of tables.PASAJEROS) {
    const id=key(row.contrato_codigo,row.pasajero_dni);
    if(!sourceTypes.has(id))sourceTypes.set(id,new Set());
    sourceTypes.get(id).add(sourceDocumentType(row));
  }
  for(const name of ['CUOTAS','PAGOS'])for(const row of tables[name]) {
    if(!row.pasajero_tipo_doc&&sourceTypes.get(key(row.contrato_codigo,row.pasajero_dni))?.size>1) {
      flag(row,'El documento coincide con varios tipos en el contrato; completá pasajero_tipo_doc explícitamente');
    }
  }
  const groups=unique(tables.VIAJES_GRUPOS,groupKey,row=>row.viaje_codigo&&row.grupo_codigo);
  const passengers=unique(tables.PASAJEROS,passengerKey,row=>row.contrato_codigo&&validDocument(row));
  const numbered=[...passengers.values()];
  function flagConflictingAssignments(rows,identifier,owner,motivo) {
    const assignments=new Map();
    for(const row of rows) {
      const number=identifier(row);
      if(!assignments.has(number)) assignments.set(number,[]);
      assignments.get(number).push(row);
    }
    for(const assigned of assignments.values()) {
      if(new Set(assigned.map(owner)).size>1) {
        for(const row of assigned) flag(row,motivo);
      }
    }
  }
  flagConflictingAssignments(numbered,row=>row.contrato_codigo,groupKey,
    'Contrato grupal asociado a más de un viaje o grupo');
  const personKey=row=>key(sourceDocumentType(row),row.pasajero_dni);
  const clients=numbered.filter(row=>row.numero_cliente);
  flagConflictingAssignments(numbered.filter(row=>row.contrato_individual),
    row=>row.contrato_individual,passengerKey,'Contrato individual asignado a más de un pasajero');
  flagConflictingAssignments(clients,row=>row.numero_cliente,personKey,'Número de cliente asignado a más de una persona');
  flagConflictingAssignments(clients,personKey,row=>row.numero_cliente,'Una persona tiene más de un número de cliente');
  const quotas=unique(tables.CUOTAS,row=>key(passengerKey(row),row.cuota_numero),
    row=>row.contrato_codigo&&validDocument(row)&&/^[1-9]\d*$/.test(row.cuota_numero));
  const balances=new Map();
  for(const [id,row] of passengers) {
    if(row[historicalPlanHeader]&&!sourceHistoricalPlan(row)) flag(row,'Metadatos de plan histórico incompletos o inválidos');
    const group=groups.get(groupKey(row));
    if(!group) flag(row,'Viaje y grupo sin vínculo inequívoco');
    const contractTotal=cents(row.total_personalizado||group?.total_viaje||'');
    if(contractTotal===null||contractTotal<=0n) flag(row,'Total del pasajero o del grupo inválido');
    balances.set(id,{row,contractTotal,scheduled:0n,confirmed:0n,carried:0n,direct:0n});
  }
  const installments=new Map();
  for(const [id,row] of quotas) {
    const balance=balances.get(passengerKey(row));
    const amount=cents(row.cuota_monto);
    if(!balance){flag(row,'Cuota sin pasajero y contrato vinculados');continue;}
    if(amount===null||amount<=0n||!normalizedDate(row.cuota_vencimiento)||
       !['pagada','en_revision','pendiente','vencida'].includes(row.cuota_estado)){
      flag(row,'Importe, vencimiento o estado de cuota inválido');continue;
    }
    if(row.cuota_segundo_vencimiento||row.cuota_segundo_importe) {
      const secondDate=normalizedDate(row.cuota_segundo_vencimiento);
      const secondAmount=cents(row.cuota_segundo_importe);
      if(!secondDate||secondDate<=normalizedDate(row.cuota_vencimiento)||secondAmount===null||secondAmount<amount) {
        flag(row,'Segundo vencimiento o importe inválido');
      }
    }
    const carried=row[carriedCreditHeader]?cents(row[carriedCreditHeader]):0n;
    if(carried===null||carried>amount) {
      flag(row,'El crédito arrastrado debe estar entre cero y el importe de la cuota');
      continue;
    }
    balance.scheduled+=amount;
    balance.carried+=carried;
    installments.set(id,{row,amount,assigned:carried});
  }
  const payments=unique(tables.PAGOS,row=>key(passengerKey(row),normalizedDate(row.pago_fecha)||row.pago_fecha,cents(row.pago_monto)?.toString(),
    paymentMedium(row.pago_medio),row.cuota_asociada,row.pago_estado,row[previousRevisionHeader]||'',row[paymentReferenceHeader]||'',
    row[bankHeaders[0]]||'',row[bankHeaders[1]]||''),row=>row.contrato_codigo&&validDocument(row));
  for(const row of payments.values()) {
    const balance=balances.get(passengerKey(row));
    const amount=cents(row.pago_monto);
    if(!balance){flag(row,'Pago sin pasajero y contrato vinculados');continue;}
    if(amount===null||amount<=0n||!normalizedDate(row.pago_fecha)||!row.pago_medio||
       !['confirmado','en_revision','anulado','rechazado'].includes(row.pago_estado)){
      flag(row,'Importe, fecha, medio o estado de pago inválido');continue;
    }
    if(sourceAccreditation(row)===false) {
      flag(row,'La acreditación requiere una transferencia y fecha válida; al informar cuenta o referencia de extracto, completá los tres datos con cuenta y referencia de 2 a 120 caracteres');
      continue;
    }
    if(sourceConversion(row)===false) {
      flag(row,'La moneda recibida, el importe y la cotización deben explicar el importe en pesos');
      continue;
    }
    if(row[paymentReferenceHeader]?.length>120) {
      flag(row,'La referencia de pago supera los 120 caracteres');
      continue;
    }
    const previousRevision=row[previousRevisionHeader];
    if(previousRevision && (!/^[1-9]\d{0,8}$/.test(previousRevision) || !/^[1-9]\d*$/.test(row.cuota_asociada))) {
      flag(row,'La imputación anterior requiere una revisión y un número de cuota válidos');
      continue;
    }
    const allocations=sourceAllocations(row);
    if(allocations===null) {
      flag(row,'El reparto del cobro requiere una lista JSON de cuotas e importes válidos, sin duplicados ni superar el pago');
      continue;
    }
    for(const allocation of allocations) {
      if(!allocation.revision && !installments.has(key(passengerKey(row),allocation.numero))) {
        flag(row,'Pago vinculado a una cuota inexistente o ambigua');
      }
    }
    if(row.pago_estado!=='confirmado') continue;
    balance.confirmed+=amount;
    for(const allocation of allocations) {
      const quota=installments.get(key(passengerKey(row),allocation.numero));
      if(quota&&!allocation.revision) {
        quota.assigned+=BigInt(allocation.monto);
        balance.direct+=BigInt(allocation.monto);
      }
    }
  }
  for(const {row,amount,assigned} of installments.values()) {
    if(assigned>amount) flag(row,'Los cobros confirmados exceden la cuota');
    if((assigned>=amount)!==(row.cuota_estado==='pagada')) flag(row,'El estado de cuota difiere de los cobros confirmados vinculados');
  }
  const accounts=[];
  for(const {row,contractTotal,scheduled,confirmed,carried,direct} of balances.values()) {
    if(contractTotal!==null&&scheduled!==contractTotal) flag(row,'La suma de cuotas difiere del total histórico');
    if(carried+direct>confirmed) flag(row,'Las imputaciones y créditos arrastrados superan los cobros confirmados');
    if(contractTotal!==null&&confirmed>contractTotal) flag(row,'Los cobros superan el total histórico');
    accounts.push({fila:row.fila,total_centavos:contractTotal?.toString()??null,cuotas_centavos:String(scheduled),
      cobrado_centavos:String(confirmed),saldo_centavos:contractTotal===null?null:String(contractTotal-confirmed)});
  }
  const filas=Object.fromEntries(Object.entries(tables).map(([name,rows])=>[name,rows.length]));
  const tieneFilas=Object.values(filas).some(Boolean);
  let estado='sin_datos';
  if(tieneFilas) estado=alerts.length||!accounts.length?'requiere_revision':'previsualizado';
  return {estado,filas,cuentas:accounts,
    observaciones:alerts.sort((a,b)=>a.hoja.localeCompare(b.hoja)||a.fila-b.fila)};
}

function compareSchedule(source,stored) {
  const storedByNumber=new Map(stored.map(row=>[String(row.numero),row]));
  const differences=[];
  for (const row of source) {
    const base=storedByNumber.get(row.cuota_numero);
    if (!base) {
      differences.push({fila:row.fila,numero:row.cuota_numero,estado:'cuota_ausente_en_base'});
      continue;
    }
    storedByNumber.delete(row.cuota_numero);
    const credit=cents(row[carriedCreditHeader])??0n;
    if(credit!==BigInt(base.credito_arrastrado)) {
      differences.push({fila:row.fila,numero:row.cuota_numero,
        credito_base_centavos:base.credito_arrastrado,
        estado:Object.hasOwn(row,carriedCreditHeader)?'credito_arrastrado_distinto':'credito_arrastrado_no_informado'});
    }
    const secondInfo={fila:row.fila,numero:row.cuota_numero,
      fecha_base:base.segundo_vencimiento,importe_base_centavos:base.segundo_importe};
    if(!Object.hasOwn(row,'cuota_segundo_vencimiento')) {
      if(base.segundo_vencimiento) differences.push({...secondInfo,estado:'segundo_vencimiento_no_informado'});
    } else if(base.segundo_vencimiento!==normalizedDate(row.cuota_segundo_vencimiento) ||
       base.segundo_importe!==(cents(row.cuota_segundo_importe)?.toString()??null)) {
      differences.push({...secondInfo,estado:'segundo_vencimiento_distinto'});
    }
    if (base.monto!==cents(row.cuota_monto)?.toString() || base.fecha!==normalizedDate(row.cuota_vencimiento)) {
      differences.push({fila:row.fila,numero:row.cuota_numero,estado:'cuota_distinta',
        monto_base_centavos:base.monto,fecha_base:base.fecha});
    }
  }
  for (const numero of storedByNumber.keys()) differences.push({numero,estado:'cuota_ausente_en_archivo'});
  return differences;
}

function comparePayments(source,stored) {
  const signature=({fecha,monto,medio})=>key(fecha,monto,medio);
  const remaining=new Map();
  for (const row of stored) {
    const id=signature(row);
    if (!remaining.has(id)) remaining.set(id,[]);
    remaining.get(id).push(row);
  }
  const differences=[];
  const unmatched=[];
  function take(id,index) {
    const options=remaining.get(id);
    const [match]=options.splice(index,1);
    if (!options.length) remaining.delete(id);
    return match;
  }
  // Reservar primero todas las coincidencias exactas antes de usar cobros equivalentes.
  const ordered=[...source].sort((a,b)=>Boolean(b[paymentReferenceHeader])-Boolean(a[paymentReferenceHeader]));
  const reservedReferences=new Map();
  for (const row of ordered) {
    const amount=cents(row.pago_monto)?.toString();
    const id=signature({fecha:normalizedDate(row.pago_fecha),monto:amount,
      medio:paymentMedium(row.pago_medio)});
    const reference=row[paymentReferenceHeader];
    const conversion=sourceConversion(row);
    const bank=sourceAccreditation(row);
    if(reference) {
      if(!reservedReferences.has(id)) reservedReferences.set(id,new Set());
      reservedReferences.get(id).add(reference);
    }
    const index=remaining.get(id)?.findIndex(item=>{
      if(item.estado!==row.pago_estado) return false;
      if(row[accreditationHeader] && normalizedDate(row[accreditationHeader])!==item.acreditacion) return false;
      if(bank?.cuenta&&(bankReferenceKey(bank.cuenta)!==bankReferenceKey(item.cuenta_acreditacion)||bankReferenceKey(bank.referencia)!==bankReferenceKey(item.referencia_extracto))) return false;
      if(bank&&(item.acreditacion_monto!==(item.recibido_centavos??amount)||
        item.acreditacion_moneda!==(item.moneda_recibida??item.moneda))) return false;
      if(conversion && Object.keys(conversion).some(field=>conversion[field]!==item[field])) return false;
      if(reference ? item.referencia!==reference : reservedReferences.get(id)?.has(item.referencia)) return false;
      const expected=sourceAllocations(row);
      const actual=[...item.imputaciones.map(allocation=>({...allocation,revision:null})),
        ...item.imputaciones_anteriores.map(allocation=>({...allocation,revision:String(allocation.revision)}))];
      return expected!==null && allocationSignature(expected)===allocationSignature(actual);
    });
    if (index>=0) take(id,index);
    else unmatched.push({row,id});
  }
  for (const {row,id} of unmatched) {
    if (!remaining.has(id)) {
      differences.push({fila:row.fila,estado:'cobro_sin_coincidencia_en_base'});
      continue;
    }
    const options=remaining.get(id);
    const reference=row[paymentReferenceHeader];
    const sameReference=reference?options.findIndex(item=>item.referencia===reference):-1;
    const available=item=>!reservedReferences.get(id)?.has(item.referencia);
    const sameStatus=options.findIndex(item=>available(item)&&item.estado===row.pago_estado);
    const index=sameReference>=0?sameReference:sameStatus>=0?sameStatus:options.findIndex(available);
    if(index<0) {
      differences.push({fila:row.fila,estado:reference?'referencia_del_cobro_distinta':'cobro_sin_coincidencia_en_base'});
      continue;
    }
    const match=take(id,index);
    if(reference && match.referencia!==reference) {
      differences.push({fila:row.fila,estado:'referencia_del_cobro_distinta'});
      continue;
    }
    if(match.estado!==row.pago_estado) {
      differences.push({fila:row.fila,estado:'estado_del_cobro_distinto',
        estado_archivo:row.pago_estado,estado_base:match.estado});
      continue;
    }
    if(row[accreditationHeader] && normalizedDate(row[accreditationHeader])!==match.acreditacion) {
      differences.push({fila:row.fila,estado:match.acreditacion?'fecha_de_acreditacion_distinta':'transferencia_sin_acreditar_en_base',
        fecha_base:match.acreditacion});
      continue;
    }
    const bank=sourceAccreditation(row);
    if(bank?.cuenta&&(bankReferenceKey(bank.cuenta)!==bankReferenceKey(match.cuenta_acreditacion)||bankReferenceKey(bank.referencia)!==bankReferenceKey(match.referencia_extracto))) {
      differences.push({fila:row.fila,estado:bankReferenceKey(bank.cuenta)!==bankReferenceKey(match.cuenta_acreditacion)
        ?'cuenta_de_acreditacion_distinta':'referencia_de_extracto_distinta'});
      continue;
    }
    if(bank&&(match.acreditacion_monto!==(match.recibido_centavos??cents(row.pago_monto)?.toString())||
      match.acreditacion_moneda!==(match.moneda_recibida??match.moneda))) {
      differences.push({fila:row.fila,estado:'importe_o_moneda_de_acreditacion_distinto'});
      continue;
    }
    const conversion=sourceConversion(row);
    if(conversion && Object.keys(conversion).some(field=>conversion[field]!==match[field])) {
      differences.push({fila:row.fila,estado:'conversion_del_cobro_distinta'});
      continue;
    }
    if (!row[allocationHeader] && !match.imputaciones.length && match.imputaciones_anteriores.length) {
      differences.push({fila:row.fila,estado:'imputacion_en_revision_anterior',
        cuota_archivo:row.cuota_asociada||null,
        ...(row[previousRevisionHeader]?{revision_archivo:row[previousRevisionHeader]}:{}),
        imputaciones_base:match.imputaciones_anteriores});
      continue;
    }
    differences.push({fila:row.fila,estado:'imputacion_distinta',
      cuota_archivo:row.cuota_asociada||null,imputaciones_base:match.imputaciones,
      ...(row[allocationHeader]?{imputaciones_archivo:sourceAllocations(row),
        imputaciones_anteriores_base:match.imputaciones_anteriores}:{})});
  }
  for (const rows of remaining.values()) {
    const [row]=rows;
    const byStatus=new Map();
    for(const item of rows) byStatus.set(item.estado,(byStatus.get(item.estado)||0)+1);
    for(const [status,count] of byStatus) differences.push({estado:'cobro_sin_coincidencia_en_archivo',
      fecha_base:row.fecha,monto_base_centavos:row.monto,medio_base:row.medio,estado_base:status,cantidad:count});
  }
  return differences;
}

async function contrastar(workbook,xlsx,client,{moneda,tipoDocumento}={}) {
  if(!/^[A-Z]{3}$/.test(moneda||'')||!['DNI','por_fila'].includes(tipoDocumento)) {
    throw new Error('Indicá explícitamente moneda y tipo DNI o por_fila para contrastar el formato actual.');
  }
  return contrastTables(readTables(workbook,xlsx),client,{moneda,tipoDocumento});
}

async function findMissingAccounts(client,source) {
  const {rows}=await client.query(`with origen as (
    select * from jsonb_to_recordset($1::jsonb) as row(fila integer,codigo text,documento text,tipo text)
  ), contratos_origen as (
    select codigo,min(fila) as primera_fila from origen group by codigo
  )
  select entrada.primera_fila as fila, count(*)::int as cuentas_ausentes
  from contratos_origen entrada
  join contratos c on c.codigo_contrato=entrada.codigo
  join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto')
  join pasajeros p on p.contrato_id=c.id and p.estado<>'baja'
  join personas pe on pe.id=p.persona_id
  join cuentas_pasajeros_vigentes a on a.pasajero_id=p.id
  where not exists (
    select 1 from origen x where x.codigo=entrada.codigo
      and x.tipo=pe.tipo_documento and x.documento=pe.numero_documento
  )
  group by entrada.primera_fila order by entrada.primera_fila`,[JSON.stringify(source)]);
  return rows;
}

async function contrastTables(tables,client,{moneda,tipoDocumento,contratosCompletos=false}) {
  const report=previewTables(tables);
  const accepted=new Set(report.cuentas.map(row=>row.fila));
  const affected=new Set();
  const alertsBySheet=new Map();
  for (const {hoja,fila} of report.observaciones) {
    if (!alertsBySheet.has(hoja)) alertsBySheet.set(hoja,new Set());
    alertsBySheet.get(hoja).add(fila);
  }
  for (const name of ['PASAJEROS','CUOTAS','PAGOS']) {
    const affectedRows=alertsBySheet.get(name);
    for (const row of tables[name]) {
      if (affectedRows?.has(row.fila)) affected.add(passengerKey(row));
    }
  }
  const acceptedPassengers=tables.PASAJEROS.filter(row=>accepted.has(row.fila));
  const needsReview=new Set(acceptedPassengers.filter(row=>affected.has(passengerKey(row))).map(row=>row.fila));
  const input=acceptedPassengers.map(row=>({
    fila:row.fila,codigo:row.contrato_codigo,documento:row.pasajero_dni,tipo:sourceDocumentType(row)
  }));
  const schedules=new Map();
  const invalidSchedule=new Set();
  for (const row of tables.CUOTAS) {
    const id=passengerKey(row);
    if (alertsBySheet.get('CUOTAS')?.has(row.fila)) invalidSchedule.add(id);
    if (!schedules.has(id)) schedules.set(id,[]);
    schedules.get(id).push(row);
  }
  const payments=new Map();
  const invalidPayments=new Set();
  for (const row of tables.PAGOS) {
    const id=passengerKey(row);
    if (alertsBySheet.get('PAGOS')?.has(row.fila)) invalidPayments.add(id);
    if (!['confirmado','anulado'].includes(row.pago_estado)) continue;
    if (!payments.has(id)) payments.set(id,[]);
    payments.get(id).push(row);
  }
  const passengersByRow=new Map(acceptedPassengers.map(row=>[row.fila,row]));
  const unsupported=new Set(input.filter(row=>!row.tipo||(tipoDocumento!=='por_fila'&&row.tipo!==tipoDocumento)).map(row=>row.fila));
  const {rows}=await client.query(`
    select entrada.fila,c.id as contrato,p.id as pasajero,p.estado,
      p.grupo_id::text,p.viaje_id::text,g.legacy_id as grupo_legacy,v.legacy_id as viaje_legacy,
      ci.numero as contrato_individual,ce.numero::text as numero_cliente,
      a.moneda,a.total_centavos::text,coalesce(cobros.pagado,0)::text as pagado,
      coalesce(cronograma.cuotas,'[]'::jsonb) as cuotas,coalesce(cobros.movimientos,'[]'::jsonb) as pagos,
      case when baja.solicitud_id is not null then jsonb_build_object(
        'saldo_cancelado_centavos',baja.saldo_cancelado_centavos::text,
        'retencion_centavos',liquidacion.retencion_centavos::text,
        'devolucion_pendiente_centavos',case when devolucion.solicitud_id is null then baja.devolucion_pendiente_centavos::text else '0' end,
        'devolucion_registrada_centavos',coalesce(devolucion.monto_centavos,0)::text
      ) end as baja
    from jsonb_to_recordset($1::jsonb) entrada(fila integer,codigo text,documento text,tipo text)
    left join contratos c on c.codigo_contrato=entrada.codigo and exists(
      select 1 from viajes v where v.id=c.viaje_id and v.categoria in ('estudiantil','mixto')
    )
    left join personas pe on pe.tipo_documento=entrada.tipo and pe.numero_documento=entrada.documento
    left join pasajeros p on p.persona_id=pe.id and p.contrato_id=c.id
    left join grupos g on g.id=p.grupo_id
    left join viajes v on v.id=p.viaje_id
    left join contratos_individuales ci on ci.pasajero_id=p.id
    left join clientes_estudiantiles ce on ce.persona_id=p.persona_id
    left join cuentas_pasajeros_vigentes a on a.pasajero_id=p.id
    left join bajas_ejecutadas baja on baja.pasajero_id=p.id
    left join liquidaciones_baja liquidacion on liquidacion.id=baja.liquidacion_id
    left join caja_devoluciones devolucion on devolucion.solicitud_id=baja.solicitud_id
    left join lateral (
      select sum(pm.monto_centavos) filter(where pm.estado='confirmado') as pagado,
        jsonb_agg(jsonb_build_object('fecha',pm.fecha::text,'monto',pm.monto_centavos::text,'moneda',pm.moneda,'medio',pm.medio,'estado',pm.estado,'referencia',pm.referencia,'acreditacion',acreditacion.fecha_acreditacion::text,
          'cuenta_acreditacion',acreditacion.cuenta,'referencia_extracto',acreditacion.referencia,
          'acreditacion_monto',acreditacion.monto_centavos::text,'acreditacion_moneda',acreditacion.moneda,
          'moneda_recibida',pm.moneda_recibida,'recibido_centavos',pm.recibido_centavos::text,'cotizacion_micros',pm.cotizacion_micros::text,
          'imputaciones',coalesce(imputadas.cuotas,'[]'::jsonb),
          'imputaciones_anteriores',coalesce(imputadas.anteriores,'[]'::jsonb)) order by pm.fecha,pm.id) as movimientos
      from pagos_manuales pm
      left join conciliaciones_transferencia acreditacion on acreditacion.pago_id=pm.id
      left join lateral (
        select jsonb_agg(jsonb_build_object('numero',cuota.numero,'monto',i.monto_centavos::text)
          order by cuota.numero) filter(where cuota.cuenta_id=a.id) as cuotas,
          jsonb_agg(jsonb_build_object('numero',cuota.numero,'monto',i.monto_centavos::text,'revision',origen.revision_cuenta)
            order by origen.revision_cuenta,cuota.numero) filter(where cuota.cuenta_id<>a.id) as anteriores
        from imputaciones_pagos i join cuotas_pasajeros cuota on cuota.id=i.cuota_id
        join cuentas_pasajeros origen on origen.id=cuota.cuenta_id and origen.pasajero_id=p.id
        where i.pago_id=pm.id
      ) imputadas on true
      where pm.pasajero_id=p.id and pm.estado in ('confirmado','anulado') and pm.moneda=a.moneda
    ) cobros on true
    left join lateral (
      select jsonb_agg(jsonb_build_object('numero',q.numero,'monto',q.monto_centavos::text,'fecha',q.vencimiento::text,
        'credito_arrastrado',q.credito_arrastrado_centavos::text,
        'segundo_vencimiento',termino.datos->>'segundo_vencimiento',
        'segundo_importe',case when termino.datos->>'segundo_vencimiento' is not null
          then (q.monto_centavos+coalesce((termino.datos->>'recargo_segundo_centavos')::bigint,0))::text end)
        order by q.numero) as cuotas
      from cuotas_pasajeros q
      left join lateral (
        select item.datos from jsonb_array_elements(a.cronograma) item(datos)
        where item.datos->>'numero'=q.numero::text
      ) termino on true
      where q.cuenta_id=a.id
    ) cronograma on true order by entrada.fila`,[JSON.stringify(input.filter(row=>!unsupported.has(row.fila)))]);
  const byRow=new Map();
  for(const row of rows) {
    if(!byRow.has(row.fila)) byRow.set(row.fila,[]);
    byRow.get(row.fila).push(row);
  }
  const resultados=report.cuentas.map(source=>{
    const matches=byRow.get(source.fila)||[];
    const [stored]=matches;
    let estado;
    if(unsupported.has(source.fila)) estado='tipo_documento_no_contrastado';
    else if(matches.length!==1) estado='vinculo_ambiguo';
    else if(!stored.contrato) estado='contrato_sin_coincidencia';
    else if(!stored.pasajero) estado='pasajero_sin_coincidencia';
    else if(!stored.total_centavos) estado='sin_cuenta_confirmada';
    else if(stored.estado==='baja') estado='cuenta_dada_de_baja';
    else if(stored.moneda!==moneda) estado='moneda_distinta';
    else if(stored.total_centavos===source.total_centavos&&stored.pagado===source.cobrado_centavos) estado='totales_coinciden';
    else estado='totales_distintos';
    const passenger=passengersByRow.get(source.fila);
    const id=passengerKey(passenger);
    const supplied=numberHeaders.filter(header=>passenger[header]);
    let numeracion;
    if (matches.length===1&&stored.pasajero&&supplied.length) {
      const campos=supplied.filter(header=>passenger[header]!==String(stored[header]??''));
      numeracion=campos.length?{estado:'distinta',campos}:{estado:'coincide'};
    }
    let vinculo;
    if (matches.length===1&&stored.pasajero) {
      const campos=[];
      const sinReferencia=[];
      for(const field of ['grupo','viaje']) {
        const code=passenger[field+'_codigo'];
        if(code===stored[field+'_id']||code===stored[field+'_legacy']) continue;
        if(stored[field+'_legacy']||!stored[field+'_id']) campos.push(field+'_codigo');
        else sinReferencia.push(field+'_codigo');
      }
      vinculo={estado:'coincide'};
      if(sinReferencia.length) vinculo={estado:'sin_referencia',campos:sinReferencia};
      if(campos.length) vinculo={estado:'distinto',campos,...(sinReferencia.length?{sin_referencia:sinReferencia}:{})};
    }
    let cronograma,cobros;
    if (['totales_coinciden','totales_distintos'].includes(estado)) {
      if (invalidSchedule.has(id)) cronograma={estado:'origen_requiere_revision'};
      else {
        const diferencias=compareSchedule(schedules.get(id)||[],stored.cuotas);
        cronograma=diferencias.length?{estado:'distinto',diferencias}:{estado:'coincide'};
      }
      if (invalidPayments.has(id)) cobros={estado:'origen_requiere_revision'};
      else {
        const diferencias=comparePayments(payments.get(id)||[],stored.pagos);
        cobros=diferencias.length?{estado:'distinto',diferencias}:{estado:'coincide'};
      }
    }
    return {fila:source.fila,estado,...(needsReview.has(source.fila)?{origen_requiere_revision:true}:{}),
      ...(cronograma?{cronograma,cobros}:{}),...(numeracion?{numeracion}:{}),...(vinculo?{vinculo}:{}),
      ...(estado==='cuenta_dada_de_baja'?{baja:stored.baja}:{}),
      ...(estado==='totales_distintos'?{
      total_base_centavos:stored.total_centavos,cobrado_base_centavos:stored.pagado
    }:{})};
  });
  const cuentasAusentes=contratosCompletos?await findMissingAccounts(client,tables.PASAJEROS.filter(row=>row.contrato_codigo)
    .map(row=>({fila:row.fila,codigo:row.contrato_codigo,documento:row.pasajero_dni,tipo:sourceDocumentType(row)}))):[];
  const conciliadas=resultados.filter(row=>row.estado==='totales_coinciden'&&!row.origen_requiere_revision&&
    row.vinculo?.estado==='coincide'&&row.numeracion?.estado!=='distinta'&&row.cronograma?.estado==='coincide'&&row.cobros?.estado==='coincide').length;
  const resumen={
    filas_pasajeros:tables.PASAJEROS.length,
    cuentas_conciliadas:conciliadas,
    cuentas_a_revisar:resultados.length-conciliadas,
    filas_sin_cuenta_comparable:tables.PASAJEROS.length-resultados.length
  };
  let estado='sin_datos';
  if(report.estado!=='sin_datos') {
    const coincide=report.estado==='previsualizado'&&conciliadas===resumen.filas_pasajeros&&cuentasAusentes.length===0;
    estado=coincide?'sin_diferencias':'requiere_revision';
  }
  return {...report,contraste:{estado,moneda,tipo_documento:tipoDocumento,resumen,resultados,
    ...(contratosCompletos?{cuentas_ausentes_en_origen:cuentasAusentes}:{})}};
}

function templateWorkbook(xlsx) {
  const workbook=xlsx.utils.book_new();
  const instructions=[
    ['Preparar el Excel histórico'],
    ['Cargá una fila por registro en las cuatro hojas. Conservá los encabezados.'],
    ['Guardá documentos y códigos que tengan ceros iniciales como texto.'],
    ['Ingresá importes numéricos, sin fórmulas, o texto decimal sin separador de miles.'],
    ['Usá fechas de Excel, AAAA-MM-DD o DD/MM/AAAA.'],
    ['PASAJEROS: dejá total_personalizado vacío para usar el total del grupo.'],
    ['PASAJEROS: contrato_individual y numero_cliente son opcionales.'],
    ['Tipo documental: DNI, Pasaporte, LC o LE. En CUOTAS/PAGOS, pasajero_tipo_doc es opcional solo para DNI; para otros tipos completalo explícitamente. El número debe estar en formato canónico, sin separadores y preservando ceros iniciales.'],
    ['PASAJEROS: pasajero_nacimiento es una fecha civil opcional para alta local; una fecha explícita distinta en una persona existente se rechaza sin editarla.'],
    ['Plan histórico local opcional: --crear-planes-historicos requiere pasajero existente sin cuenta. plan_historico es JSON con nombre, version entera, moneda ARS, condiciones, fuente, referencia y plan_actual_id explícitos. Completá total_personalizado y cuota_concepto en cada cuota.'],
    ['Se crea un plan separado que queda inactivo. El plan previo se conserva. No reconstruye revisiones anteriores ni se combina con --crear-pasajeros. Fuente y referencia no aparecen en los informes agregados.'],
    ['Alta local opcional: usá --crear-pasajeros y completá pasajero_nombre, pasajero_apellido si corresponde, pasajero_estado=activo, plan_id existente y pasajero_numeracion=sin_numeracion. No genera números comerciales ni cambia identidades existentes. Dejá contrato_individual y numero_cliente vacíos.'],
    ['PAGOS: dejá cuota_asociada vacía si el cobro no está imputado.'],
    ['PAGOS: pago_imputaciones admite una lista JSON explícita con cuota_numero, monto decimal en texto y revision_anterior opcional. Dejá cuota_asociada y cuota_revision_anterior vacías al usarla.'],
    ['Ejemplo de reparto: [{"cuota_numero":"1","monto":"40,00"},{"cuota_numero":"2","monto":"60,01"}]. Puede quedar un remanente sin imputar. Máximo 1.000 imputaciones y 100.000 caracteres.'],
    ['PAGOS: completá cuota_revision_anterior solo si la cuota pertenece a una revisión previa de la cuenta.'],
    ['PAGOS: si hubo conversión, informá moneda recibida, importe recibido y cotización. pago_monto sigue siendo el valor en pesos.'],
    ['PAGOS: pago_fecha_acreditacion permite cotejar la fecha registrada en Caja para una transferencia.'],
    ['PAGOS: para aplicar una acreditación a una copia local, completá pago_fecha_acreditacion, pago_cuenta_acreditacion y pago_referencia_extracto. Cuenta y referencia admiten de 2 a 120 caracteres. Copiá esos datos del extracto.'],
    ['La acreditación conserva moneda e importe del cobro y no crea una sesión de Caja. Cuenta y referencia de extracto identifican una sola acreditación. También se conserva si el cobro fue anulado.'],
    ['PAGOS: pago_referencia es opcional. Copiala del comprobante para distinguir cobros de igual fecha, importe y medio.'],
    ['Estados de CUOTAS: pagada, en_revision, pendiente, vencida.'],
    ['Segundo vencimiento: completá fecha e importe juntos o dejá las dos celdas vacías.'],
    ['CUOTAS: cuota_credito_arrastrado identifica cobros de revisiones anteriores que ya cubren esta cuota.'],
    ['Estados de PAGOS: confirmado, en_revision, anulado, rechazado.'],
    ['Ejemplo ficticio: contrato CON-1, DNI 12345678, cuota 1 por 100,01.']
  ];
  const guide=xlsx.utils.aoa_to_sheet(instructions);
  guide['!cols']=[{wch:95}];
  xlsx.utils.book_append_sheet(workbook,guide,'INSTRUCCIONES');
  const optionalHeaders={CUOTAS:['pasajero_tipo_doc',...secondHeaders,carriedCreditHeader,quotaConceptHeader],PASAJEROS:[...numberHeaders,...identityHeaders,historicalPlanHeader],PAGOS:['pasajero_tipo_doc',allocationHeader,previousRevisionHeader,paymentReferenceHeader,accreditationHeader,...bankHeaders,...conversionHeaders]};
  for (const [name,requiredHeaders] of Object.entries(schemas)) {
    const headers=[...requiredHeaders,...(optionalHeaders[name]||[])];
    const sheet=xlsx.utils.aoa_to_sheet([headers]);
    sheet['!cols']=headers.map(header=>({wch:Math.max(18,header.length+3)}));
    xlsx.utils.book_append_sheet(workbook,sheet,name);
  }
  return workbook;
}

function readGroupedStatement(workbook,xlsx,contract,{historico=false,filasNoVacias}={}) {
  if(filasNoVacias!==undefined&&(!Array.isArray(filasNoVacias)||filasNoVacias.length>5001||
    filasNoVacias.some(row=>!Number.isInteger(row)||row<1||row>5001)||new Set(filasNoVacias).size!==filasNoVacias.length)) {
    throw new HistoricalInputError('Revisá los índices originales de las filas de la planilla.');
  }
  const present=new Set(filasNoVacias||[]);
  if(!/^\d{1,20}$/.test(contract)) throw new HistoricalInputError('Indicá un contrato grupal numérico.');
  const labels={
    number:'Contrato|Numero',contratado:'Contrato|Importe',pagado:'Montos|Pagos',
    deuda:'Montos|Deuda Total',vencido:'Vencidas|Deuda'
  };
  const candidates=workbook.SheetNames.map(name=>{
    const sheet=workbook.Sheets[name];
    const rows=xlsx.utils.sheet_to_json(sheet,{header:1,range:0,blankrows:true,defval:'',raw:true});
    return {name,sheet,rows,headers:(rows[0]||[]).map(cellText)};
  }).filter(({headers})=>Object.values(labels).every(title=>headers.filter(header=>header===title).length===1));
  if(candidates.length!==1) throw new HistoricalInputError('No se identificó una única hoja de estado de cuenta grupal.');
  const {name,sheet,rows,headers}=candidates[0];
  while(rows.length<Math.max(0,...present))rows.push([]);
  const columns=Object.fromEntries(Object.entries(labels).map(([field,label])=>[field,headers.indexOf(label)]));
  for(let row=1;row<rows.length;row++) {
    for(const [field,column] of Object.entries(columns)) {
      fixedCell(sheet,xlsx,name,row,column,labels[field],{amount:field!=='number'});
    }
  }
  // La fila 2 está reservada al resumen: un CI allí es detalle sin totales,
  // nunca evidencia de un total que permita descartar silenciosamente al pasajero.
  if(/^\d+-\d+$/.test(cellText(rows[1]?.[columns.number]))) {
    throw new HistoricalInputError('La fila 2 contiene un contrato individual en el lugar reservado a los totales. Revisá la estructura de la planilla.',
      {hoja:name,fila:2,columna:labels.number});
  }
  const totals={contratado:0n,pagado:0n,deuda:0n,vencido:0n};
  const fields=Object.keys(totals);
  const readAmount=(field,value)=>{
    const normalized=cellText(value);
    if(!['deuda','vencido'].includes(field)||!normalized.startsWith('-')) return cents(normalized);
    const absolute=cents(normalized.slice(1));
    return absolute===null?null:-absolute;
  };
  const observed=[];
  const prefix=new RegExp('^'+contract+'-\\d+$');
  const used=new Set();
  const entries=[];
  let overduePositive=0n, overdueNegative=0n;
  for(const [index,row] of rows.slice(2).entries()) {
    const fila=index+3;
    if(!row.some(value=>cellText(value))&&!present.has(fila)) continue;
    const code=cellText(row[columns.number]);
    if(!prefix.test(code)||used.has(code)) {
      observed.push({fila,motivo:used.has(code)?'Contrato individual repetido.':'El número individual no corresponde al grupo.'});
      continue;
    }
    used.add(code);
    const amounts=Object.fromEntries(fields.map(field=>[field,readAmount(field,row[columns[field]])]));
    if(Object.values(amounts).some(value=>value===null)) {
      observed.push({fila,motivo:'Falta un importe válido en el detalle.'});
      continue;
    }
    if(amounts.contratado-amounts.pagado!==amounts.deuda||(!historico&&amounts.vencido>(amounts.deuda>0n?amounts.deuda:0n))) {
      observed.push({fila,motivo:'Los importes de deuda o vencimiento no cuadran.'});
    }
    for(const field of fields) totals[field]+=amounts[field];
    if(amounts.vencido<0n) overdueNegative-=amounts.vencido;
    else overduePositive+=amounts.vencido;
    entries.push({fila,code,amounts});
  }
  const declared=rows[1]||[];
  const differentTotals=fields.filter(field=>cellText(declared[columns[field]])!==''&&
    readAmount(field,declared[columns[field]])!==totals[field]);
  if(differentTotals.length) observed.push({fila:2,motivo:'Los totales de la planilla difieren del detalle.',campos:differentTotals});
  return {entries,report:{
    estado:observed.length?'requiere_revision':entries.length?'previsualizado':'sin_datos',
    filas_con_importes:entries.length,totales_centavos:Object.fromEntries(fields.map(field=>[field,String(totals[field])])),
    vencimientos_centavos:{positivos:String(overduePositive),negativos_absolutos:String(overdueNegative)},
    observaciones:observed
  }};
}

function previewGroupedStatement(workbook,xlsx,contract) {
  return readGroupedStatement(workbook,xlsx,contract).report;
}

async function contrastGroupedStatementAt(parsed,contract,pool,corteUtc) {
  const {entries,report}=parsed;
  const alcance={modo:'historico_asof',corte_utc:corteUtc,campos_cotejados:['contratado','pagado','deuda','vencido'],campos_sin_cotejar:[],
    motivo:'Deuda firmada y vencido base al instante UTC indicado; sin recargos automáticos. Las bajas requieren un detalle adicional.'};
  const match={contrato:'sin_verificar',coincidentes:0,observados:0,omitidos_en_planilla:null};
  const observations=[...report.observaciones],posteriores=[];let inconclusive=observations.length>0;
  const client=await pool.connect();let opened=false;
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');opened=true;
    const {rows:groups}=await client.query(`select c.id from contratos c join viajes v on v.id=c.viaje_id
      where c.codigo_contrato=$1 and v.categoria in ('estudiantil','mixto')`,[contract]);
    match.contrato=groups.length===1?'encontrado':groups.length?'ambiguo':'ausente';
    if(groups.length!==1)return {...report,estado:'no_determinable',contraste:match,alcance,observaciones:[...observations,{motivo:'No existe un único contrato grupal en la copia.'}]};
    const snapshot=await require('./helpers/historical-account-as-of').readHistoricalContractAt(client,{contratoId:groups[0].id,corteUtc});
    if(snapshot.estado==='cuentas_posteriores_al_corte'){inconclusive=true;observations.push({motivo:'No hay cuentas creadas al corte para cotejar los cuatro importes.'});}
    const {rows:identities}=await client.query(`select a.id as cuenta_id,ci.numero,ci.contrato_id as individual_contrato_id,
      ci.creado_at<=$2::timestamptz as individual_al_corte,
      exists(select 1 from fichas_adhesion f join inscripciones i on i.id=f.inscripcion_id where f.id=ci.ficha_id and i.pasajero_id=a.pasajero_id
        and i.contrato_id=a.contrato_id and i.grupo_id=c.grupo_id and i.viaje_id=c.viaje_id
        and i.persona_id=(select persona_id from pasajeros where id=a.pasajero_id)
        and f.estado_revision='aprobada' and i.estado not in ('cancelada','duplicada')) as vinculo_valido
      from cuentas_pasajeros a join contratos c on c.id=a.contrato_id left join contratos_individuales ci on ci.pasajero_id=a.pasajero_id
      where a.contrato_id=$1`,[groups[0].id,corteUtc]);
    const byAccount=new Map(identities.map(row=>[row.cuenta_id,row])),byCode=new Map(),seen=new Set(entries.map(e=>e.code));
    let missing=0;
    for(const [index,account] of snapshot.cuentas.entries()) {
      const identity=byAccount.get(account.cuenta.id),posicion=index+1;
      if(account.estado==='cuenta_posterior_al_corte') {
        posteriores.push({posicion,creada_utc:account.creada_utc});
        if(identity?.numero&&seen.has(identity.numero)){inconclusive=true;observations.push({motivo:'La planilla incluye una cuenta creada después del corte.'});}
        continue;
      }
      if(account.baja) {
        inconclusive=true;
        observations.push({motivo:'Una cuenta tiene una baja ejecutada al corte; los cuatro importes de la planilla no acreditan su liquidación.'});
        continue;
      }
      if(!identity?.numero||identity.individual_contrato_id!==groups[0].id||!identity.individual_al_corte||!identity.vinculo_valido) {
        observations.push({motivo:identity?.numero&&!identity.individual_al_corte?'El número individual de una cuenta fue registrado después del corte.':'Una cuenta carece de una correspondencia individual acreditada al corte.'});
        inconclusive=true;missing++;continue;
      }
      if(byCode.has(identity.numero))throw Object.assign(new Error(),{code:'EAA_HISTORICAL_ASOF',reason:'identidad_ambigua'});
      byCode.set(identity.numero,account);
      if(!seen.has(identity.numero))missing++;
    }
    match.omitidos_en_planilla=missing;
    if(missing){inconclusive=true;observations.push({motivo:'Hay cuentas existentes al corte sin una fila identificable en la planilla.'});}
    for(const {fila,code,amounts} of entries) {
      const account=byCode.get(code);
      if(!account){inconclusive=true;match.observados++;observations.push({fila,motivo:'La fila no tiene una cuenta individual cotejable al corte.'});continue;}
      const expected={contratado:account.cuenta.total_centavos,pagado:account.pagado_centavos,
        deuda:String(BigInt(account.saldo_centavos)-BigInt(account.saldo_favor_centavos)),vencido:account.vencido_centavos};
      const differences=Object.keys(expected).filter(field=>String(amounts[field])!==expected[field]);
      if(differences.length){match.observados++;observations.push({fila,motivo:'Los importes difieren de la cuenta reconstruida al corte.',campos:differences});}
      else match.coincidentes++;
    }
    return {...report,estado:inconclusive?'no_determinable':observations.length?'requiere_revision':'sin_diferencias_asof',contraste:match,alcance,
      cuentas_posteriores_al_corte:posteriores,observaciones:observations};
  }catch(error){
    const reason=error.code==='EAA_HISTORICAL_ASOF'?error.reason:'evidencia_no_disponible';
    return {...report,estado:'no_determinable',contraste:match,alcance,observaciones:[...observations,
      {motivo:'No se pudo acreditar una historia financiera completa al corte.',codigo:reason}]};
  }finally{if(opened)await client.query('ROLLBACK');client.release();}
}

async function contrastGroupedStatement({entries,report},contract,pool,{corteUtc}={}) {
  if(corteUtc!==undefined)return contrastGroupedStatementAt({entries,report},contract,pool,corteUtc);
  const {rows:groups}=await pool.query(`select c.id from contratos c join viajes v on v.id=c.viaje_id
    where c.codigo_contrato=$1 and v.categoria in ('estudiantil','mixto')`,[contract]);
  const match={contrato:groups.length===1?'encontrado':groups.length?'ambiguo':'ausente',
    coincidentes:0,observados:0,omitidos_en_planilla:null};
  if(groups.length!==1) return {...report,estado:'requiere_revision',contraste:match};
  const statement=await require('../lib/attention').contractStatement(groups[0].id,{includeAccounts:true,pool});
  const accounts=new Map(statement.cuentas_detalle
    .filter(row=>row.contrato_individual).map(row=>[row.contrato_individual,row]));
  const missing=new Set(entries.map(row=>row.code));
  match.omitidos_en_planilla=statement.cuentas_detalle.filter(row=>!missing.has(row.contrato_individual)).length;
  const observations=[...report.observaciones];
  const fields=[['contratado','total'],['pagado','pagado'],['deuda','pendiente']];
  const alcance={modo:'cuenta_actual_parcial',campos_cotejados:fields.map(([source])=>source),campos_sin_cotejar:['vencido'],
    motivo:'El vencido depende de la fecha de corte de la planilla y del historial de imputaciones a esa fecha.'};
  for(const {fila,code,amounts} of entries) {
    const account=accounts.get(code);
    if(!account) {
      match.observados++;
      observations.push({fila,motivo:'La cuenta vigente no está en la copia.'});
      continue;
    }
    const differences=fields.filter(([source,target])=>String(amounts[source])!==account[target]).map(([source])=>source);
    if(differences.length) {
      match.observados++;
      observations.push({fila,motivo:'Los importes difieren de la cuenta vigente en la copia.',campos:differences});
    } else match.coincidentes++;
  }
  return {...report,estado:observations.length||match.omitidos_en_planilla?'requiere_revision':'contraste_parcial',
    observaciones:observations,contraste:match,alcance};
}

function reportResult(result,file) {
  const json=JSON.stringify(result,null,2)+'\n';
  if(file) fs.writeFileSync(file,json,{flag:'wx',mode:0o600});
  process.stdout.write(json);
}

function diagnoseInput(read,output) {
  try {
    return read();
  } catch (error) {
    if(output && error instanceof HistoricalInputError) {
      reportResult({estado:'entrada_invalida',observaciones:[error.observation]},output);
    }
    throw error;
  }
}

async function main(){
  const args=process.argv.slice(2);
  const outputIndex=args.indexOf('--informe');
  const output=outputIndex<0?null:args.splice(outputIndex,2)[1];
  const cutCount=args.filter(arg=>arg==='--corte-utc').length;
  const cutIndex=args.indexOf('--corte-utc');
  const corteUtc=cutIndex<0?undefined:args.splice(cutIndex,2)[1];
  const fullIndex=args.indexOf('--contratos-completos');
  const contratosCompletos=fullIndex>=0;
  if(contratosCompletos) args.splice(fullIndex,1);
  const [file,mode,backup,extra]=args;
  if(mode==='--estado-grupal') {
    if(!/\.xlsx?$/i.test(file)||!backup||
      (extra!==undefined&&(extra!=='--comparar-copia'||args.length!==5||!args[4]))||contratosCompletos||
      (cutCount&&(cutCount!==1||!corteUtc||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(corteUtc)||extra!=='--comparar-copia'))||
      (outputIndex>=0&&(!output||output.startsWith('--')))||!process.env.EAA_XLSX_PATH) {
      throw new Error('Uso: EAA_XLSX_PATH=/ruta/a/xlsx node scripts/previsualizar-historicos.js cuenta.xlsx --estado-grupal numero_grupal [--comparar-copia copia.tar.gz [--corte-utc instante_UTC]] [--informe resultado.json]');
    }
    const xlsx=require(process.env.EAA_XLSX_PATH);
    const parsed=diagnoseInput(()=>readGroupedStatement(xlsx.readFile(file,{cellDates:true}),xlsx,backup,{historico:corteUtc!==undefined}),output);
    let report=parsed.report;
    if(extra&&(parsed.entries.length||corteUtc!==undefined)) {
      require('./helpers/sin-secretos');
      const copia=new Blob([fs.readFileSync(args[4])]);
      const pool=await require('./helpers/pglite-pool').crearPoolLocal({copia});
      try {report=await contrastGroupedStatement(parsed,backup,pool,{corteUtc});}
      finally {await pool.close();}
    }
    reportResult(report,output);
    if(['requiere_revision','no_determinable'].includes(report.estado)) process.exitCode=1;
    return;
  }
  if(cutCount)throw new Error('--corte-utc requiere --estado-grupal y --comparar-copia.');
  if(mode==='--padron') {
    if(!file||path.extname(file).toLowerCase()!=='.csv'||!backup||
      (extra!==undefined&&(extra!=='--comparar-copia'||args.length!==5||!args[4]))||contratosCompletos||
      (outputIndex>=0&&(!output||output.startsWith('--')))||!process.env.EAA_XLSX_PATH) {
      throw new Error('Uso: EAA_XLSX_PATH=/ruta/a/xlsx node scripts/previsualizar-historicos.js listado.csv --padron numero_grupal [--comparar-copia copia.tar.gz] [--informe resultado.json]');
    }
    const xlsx=require(process.env.EAA_XLSX_PATH);
    const {rows,preview}=diagnoseInput(()=>{
      let text;
      try {text=new TextDecoder('utf-8',{fatal:true}).decode(fs.readFileSync(file));}
      catch {throw new HistoricalInputError('El padrón debe ser un archivo CSV legible codificado como UTF-8.');}
      const delimiter=text.split(/\r?\n/,1)[0].includes(';')?';':',';
      const workbook=xlsx.read(text,{type:'string',raw:true,FS:delimiter});
      const sheet=workbook.Sheets[workbook.SheetNames[0]];
      const rows=sheet?xlsx.utils.sheet_to_json(sheet,{header:1,blankrows:true,defval:'',raw:true}):[];
      return {rows,preview:previewRoster(rows,backup)};
    },output);
    if (!extra || preview.estado==='sin_datos') reportResult(preview,output);
    else {
      require('./helpers/sin-secretos');
      const copia=new Blob([fs.readFileSync(args[4])]);
      const pool=await require('./helpers/pglite-pool').crearPoolLocal({copia});
      try {reportResult(await contrastRoster(rows,backup,pool),output);}
      finally {await pool.close();}
    }
    return;
  }
  const template=file==='--plantilla';
  const demo=mode==='--comparar-demo';
  const copy=mode==='--comparar-copia';
  if(!file||extra||(outputIndex>=0&&(!output||output.startsWith('--')||template))||Boolean(backup)!==copy||(template?!mode:(mode&&!demo&&!copy))||
      (template&&(demo||copy))||(contratosCompletos&&!demo&&!copy)||!process.env.EAA_XLSX_PATH) {
    throw new Error('Uso: EAA_XLSX_PATH=/ruta/a/xlsx node scripts/previsualizar-historicos.js archivo.xlsx|archivo.xls|directorio_csv [--comparar-demo | --comparar-copia copia.tar.gz] [--contratos-completos] [--informe resultado.json] o --plantilla destino.xlsx');
  }
  const xlsx=require(process.env.EAA_XLSX_PATH);
  if (template) {
    if (!/\.xlsx$/i.test(mode)) throw new Error('El destino de la plantilla debe terminar en .xlsx.');
    const buffer=xlsx.write(templateWorkbook(xlsx),{type:'buffer',bookType:'xlsx'});
    fs.writeFileSync(mode,buffer,{flag:'wx'});
    return;
  }
  const tables=diagnoseInput(()=>readTables(readHistoricalInput(file,xlsx),xlsx),output);
  if(!demo&&!copy) {
    reportResult(previewTables(tables),output);
    return;
  }
  // El contraste abre una instancia aislada de PGlite en memoria.
  require('./helpers/sin-secretos');
  process.env.NODE_ENV='test';
  process.env.DATABASE_URL='pglite-en-memoria';
  const db=require('../lib/db');
  const copia=copy?new Blob([fs.readFileSync(backup)]):undefined;
  const pool=await require('./helpers/pglite-pool').crearPoolLocal({copia});
  try {
    db.__test.setPool(pool);
    if (demo) await require('./helpers/demo-estudiantil').seedStudentDemo(pool);
    reportResult(await contrastTables(tables,pool,{moneda:'ARS',tipoDocumento:'por_fila',contratosCompletos}),output);
  } finally {
    await pool.close();
  }
}

if(require.main===module) main().catch(error=>{
  console.error(error.message);
  process.exitCode=1;
});

module.exports={sourceDocumentType,passengerKey,sourceHistoricalPlan,preview,contrastar,readHistoricalInput,readTables,previewTables,contrastTables,
  normalizedDate,cents,sourceAllocations,sourceConversion,sourceAccreditation,templateWorkbook,previewRoster,contrastRoster,previewGroupedStatement,readGroupedStatement,contrastGroupedStatement};
