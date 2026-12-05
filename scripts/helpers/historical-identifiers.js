// Importación explícita para una transacción de COPIA LOCAL del integrador.
// No abre conexiones, no crea adhesiones y nunca habilita ni consume series.
const {createHash,randomUUID}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {createHistoricalDiagnostics}=require('./historical-diagnostics');
const {historicalDocument,historicalIdentityKey}=require('./historical-identity');
const personKey=(entry,formato)=>{const d=historicalDocument(entry,formato);return d?JSON.stringify([d.tipo,d.numero]):null;};
const ACTOR='importacion_numeracion_historica_local';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=()=>Object.assign(new Error('La numeración histórica o sus vínculos requieren revisión.'),
  {code:'EAA_HISTORICAL_IDENTIFIERS',statusCode:409});
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const number=value=>typeof value==='string'&&/^[1-9]\d{0,18}$/.test(value)&&BigInt(value)<=9223372036854775807n;
const text=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max&&value===value.trim()&&!/[\u0000-\u001f\u007f]/.test(value);
const exact=(value,fields,optional=[])=>value&&typeof value==='object'&&!Array.isArray(value)&&
  fields.every(key=>Object.hasOwn(value,key))&&Object.keys(value).every(key=>fields.includes(key)||optional.includes(key));
const batchId=lote=>{const s=hash([ACTOR,lote]);return `${s.slice(0,8)}-${s.slice(8,12)}-5${s.slice(13,16)}-a${s.slice(17,20)}-${s.slice(20,32)}`;};
function validateHistoricalIdentifiers(source) {
  const diagnostic=createHistoricalDiagnostics('NUMERACIONES');
  return diagnostic.at({celda:'estructura'},()=>{
    if(!exact(source,['formato','procedencia','entradas'])||![1,2].includes(source.formato)||
      !exact(source.procedencia,['fuente','referencia'])||!text(source.procedencia.fuente,200)||
      !text(source.procedencia.referencia,1000)||!Array.isArray(source.entradas)||
      source.entradas.length<1||source.entradas.length>500)throw fail();
    const passengers=new Set(),clients=new Map(),owners=new Map(),individuals=new Set(),sheets=new Set(),suffixes=new Set();
    for(const [index,entry] of source.entradas.entries()) diagnostic.at({fila:index+1,celda:'estructura'},()=>{
      const check=(valid,celda,motivo='validacion')=>{if(!valid)throw diagnostic.annotate(fail(),{fila:index+1,celda,motivo});};
      check(exact(entry,['contratoCodigo',...(source.formato===1?['dni']:['tipoDocumento','numeroDocumento']),'grupoId','viajeId','numeroCliente','registradoEn','operadorOriginal'],['individual']),'estructura');
      const doc=historicalDocument(entry,source.formato);
      check(doc,source.formato===1?'dni':!['DNI','Pasaporte','LC','LE'].includes(entry.tipoDocumento)?'tipoDocumento':'numeroDocumento');
      for(const [field,valid] of [['contratoCodigo',text(entry.contratoCodigo,100)],
        ['grupoId',uuid(entry.grupoId)],
        ['viajeId',uuid(entry.viajeId)],['numeroCliente',number(entry.numeroCliente)],['operadorOriginal',text(entry.operadorOriginal,120)]])check(valid,field);
      check(typeof entry.registradoEn==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(entry.registradoEn)&&
        !entry.registradoEn.startsWith('0000')&&Number.isFinite(Date.parse(entry.registradoEn))&&
        new Date(entry.registradoEn).toISOString()===entry.registradoEn,'registradoEn');
      const key=historicalIdentityKey(entry,source.formato),owner=personKey(entry,source.formato);
      check(!passengers.has(key),'estructura','conflicto');
      check(!(clients.has(entry.numeroCliente)&&clients.get(entry.numeroCliente)!==owner||
        owners.has(owner)&&owners.get(owner)!==entry.numeroCliente),'numeroCliente','conflicto');
      passengers.add(key);clients.set(entry.numeroCliente,owner);owners.set(owner,entry.numeroCliente);
      if(Object.hasOwn(entry,'individual')) {
        const i=entry.individual,key=JSON.stringify([entry.contratoCodigo,i?.correlativo]);
        check(exact(i,['numero','correlativo','fichaId']),'individual');
        check(text(i.numero,150),'individual.numero');check(number(i.correlativo),'individual.correlativo');check(uuid(i.fichaId),'individual.fichaId');
        check(!individuals.has(i.numero),'individual.numero','conflicto');check(!sheets.has(i.fichaId.toLowerCase()),'individual.fichaId','conflicto');
        check(!suffixes.has(key),'individual.correlativo','conflicto');
        individuals.add(i.numero);sheets.add(i.fichaId.toLowerCase());suffixes.add(key);
      }
    });
    return {entradas:source.entradas.length,individuales:individuals.size};
  });
}
// review normal bloquea ficha/inscripción, referencias compartidas y persona
// antes de assign(). Bloquear TODO el lote antes del primer contador evita
// personaP2→contador / contador→personaP2 entre importación y aprobación.
async function lockTargets(client,source,diagnostic) {
  const context=e=>({fila:source.entradas.indexOf(e)+1,celda:'referencias',motivo:'referencias'});
  const sheets=source.entradas.filter(e=>e.individual).map(e=>e.individual.fichaId.toLowerCase()).sort();
  if(sheets.length) {
    const {rows}=await client.query(`select f.id from fichas_adhesion f join inscripciones i on i.id=f.inscripcion_id
      where f.id=any($1::uuid[]) order by f.id for update of f,i`,[sheets]);
    if(rows.length!==sheets.length) {
      const entry=source.entradas.find(e=>e.individual&&!rows.some(row=>row.id===e.individual.fichaId.toLowerCase()));
      throw diagnostic.annotate(fail(),{...context(entry),celda:'individual.fichaId'});
    }
  }
  const entries=[...source.entradas].sort((a,b)=>a.contratoCodigo.localeCompare(b.contratoCodigo)||personKey(a,source.formato).localeCompare(personKey(b,source.formato)));
  for(const e of entries) {
    const {rows}=await client.query(`select c.id from contratos c join grupos g on g.id=c.grupo_id
      join viajes v on v.id=c.viaje_id where c.codigo_contrato=$1 and g.id=$2 and v.id=$3
      and g.viaje_id=v.id for share of c,g,v`,[e.contratoCodigo,e.grupoId,e.viajeId]);
    if(rows.length!==1)throw diagnostic.annotate(fail(),context(e));
  }
  const documents=[...new Map(entries.map(e=>[personKey(e,source.formato),historicalDocument(e,source.formato)])).values()];
  const {rows:people}=await client.query(`select pe.id,pe.tipo_documento,pe.numero_documento from personas pe
    join jsonb_to_recordset($1::jsonb) d(tipo text,numero text)
      on pe.tipo_documento=d.tipo and pe.numero_documento=d.numero order by pe.id for update of pe`,[JSON.stringify(documents)]);
  if(people.length!==documents.length) {
    const entry=source.entradas.find(e=>{const d=historicalDocument(e,source.formato);return !people.some(person=>person.tipo_documento===d.tipo&&person.numero_documento===d.numero);});
    throw diagnostic.annotate(fail(),{...context(entry),celda:source.formato===1?'dni':'numeroDocumento'});
  }
  const passengers=[];
  for(const e of entries) {
    const {rows}=await client.query(`select p.id from pasajeros p join personas pe on pe.id=p.persona_id
      join contratos c on c.id=p.contrato_id where pe.tipo_documento=$3
      and pe.numero_documento=$1 and c.codigo_contrato=$2`,[historicalDocument(e,source.formato).numero,e.contratoCodigo,historicalDocument(e,source.formato).tipo]);
    if(rows.length!==1)throw diagnostic.annotate(fail(),context(e));
    passengers.push(rows[0].id);
  }
  const {rows}=await client.query('select id from pasajeros where id=any($1::uuid[]) order by id for update',[passengers.sort()]);
  if(rows.length!==passengers.length)throw fail();
}
async function target(client,entry,{replay=false,formato=1}={}) {
  const doc=historicalDocument(entry,formato);
  const {rows}=await client.query(`select p.id as pasajero_id,p.persona_id,p.contrato_id,p.grupo_id,p.viaje_id,
    pe.tipo_documento,pe.numero_documento,pe.nombre,pe.apellido,pe.nacimiento::text,c.codigo_contrato,
    c.grupo_id as contrato_grupo,c.viaje_id as contrato_viaje,g.viaje_id as grupo_viaje
    from pasajeros p join personas pe on pe.id=p.persona_id join contratos c on c.id=p.contrato_id
    join grupos g on g.id=p.grupo_id join viajes v on v.id=p.viaje_id
    where pe.tipo_documento=$3 and pe.numero_documento=$1 and c.codigo_contrato=$2
      and v.categoria in ('estudiantil','mixto')`,[doc.numero,entry.contratoCodigo,doc.tipo]);
  const p=rows[0];
  if(rows.length!==1||p.grupo_id!==entry.grupoId.toLowerCase()||p.viaje_id!==entry.viajeId.toLowerCase()||
    p.grupo_id!==p.contrato_grupo||p.viaje_id!==p.contrato_viaje||p.viaje_id!==p.grupo_viaje)throw fail();
  if(entry.individual) {
    const {rows:fichas}=await client.query(`select f.id,f.estado_revision,f.pasajero_tipo_documento,f.pasajero_numero_documento,
      f.pasajero_nombre,f.pasajero_apellido,f.pasajero_nacimiento::text,
      i.id as inscripcion_id,i.persona_id,i.pasajero_id,i.contrato_id,i.grupo_id,i.viaje_id,i.estado
      from fichas_adhesion f join inscripciones i on i.id=f.inscripcion_id
      where f.id=$1`,[entry.individual.fichaId]);
    const f=fichas[0];
    if(!f||f.estado_revision!=='aprobada'||f.estado==='cancelada'||f.estado==='duplicada'||
      f.pasajero_tipo_documento!==doc.tipo||f.pasajero_numero_documento!==doc.numero||f.persona_id!==p.persona_id||
      (!replay&&(f.pasajero_nombre!==p.nombre||f.pasajero_apellido!==p.apellido||(p.nacimiento&&f.pasajero_nacimiento!==p.nacimiento)))||
      f.pasajero_id!==p.pasajero_id||f.contrato_id!==p.contrato_id||f.grupo_id!==p.grupo_id||f.viaje_id!==p.viaje_id)throw fail();
    delete f.pasajero_nombre;delete f.pasajero_apellido;delete f.pasajero_nacimiento;
    p.ficha=f;
  }
  delete p.nombre;delete p.apellido;delete p.nacimiento;
  return p;
}
async function snapshot(client,source) {
  const result=[];
  for(const entry of source.entradas) {
    const p=await target(client,entry,{replay:true,formato:source.formato});
    const {rows:customers}=await client.query('select persona_id,numero::text from clientes_estudiantiles where persona_id=$1 for update',[p.persona_id]);
    if(customers.length!==1||customers[0].numero!==entry.numeroCliente)throw fail();
    let individual=null;
    if(entry.individual) {
      const {rows}=await client.query(`select pasajero_id,ficha_id,contrato_id,correlativo::text,numero,creado_por,
        round(extract(epoch from creado_at)*1000000)::text as creado_micros
        from contratos_individuales where pasajero_id=$1 for update`,[p.pasajero_id]);
      individual=rows[0];
      if(!individual||individual.ficha_id!==entry.individual.fichaId.toLowerCase()||individual.contrato_id!==p.contrato_id||
        individual.numero!==entry.individual.numero||individual.correlativo!==entry.individual.correlativo)throw fail();
    }
    result.push({identidad:p,cliente:customers[0],individual});
  }
  return result;
}
function validSummary(summary,source) {
  const keys=['clientes_creados','clientes_existentes','individuales_creados','individuales_existentes','series_ausentes'];
  return exact(summary,keys)&&keys.every(key=>Number.isInteger(summary[key])&&summary[key]>=0)&&
    summary.clientes_creados+summary.clientes_existentes===new Set(source.entradas.map(e=>personKey(e,source.formato))).size&&
    summary.individuales_creados+summary.individuales_existentes===source.entradas.filter(e=>e.individual).length&&
    summary.series_ausentes<=1+new Set(source.entradas.filter(e=>e.individual).map(e=>e.contratoCodigo)).size;
}
async function applyHistoricalIdentifiers(client,source,{lote}={}) {
  const diagnostic=createHistoricalDiagnostics('NUMERACIONES');
  let context={celda:'estructura'};
  if(!client||typeof client.query!=='function')throw diagnostic.annotate(fail(),{celda:'estructura'});
  if(typeof lote!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(lote))throw diagnostic.annotate(fail(),{celda:'lote'});
  validateHistoricalIdentifiers(source);
  source=structuredClone(source);
  const point='numeracion_historica_'+randomUUID().replaceAll('-','');let opened=false;
  try {
    await client.query('SAVEPOINT '+point);opened=true;
    await client.query('select pg_advisory_xact_lock(hashtext($1))',[ACTOR+':lote:'+lote]);
    validateHistoricalIdentifiers(source);
    const huella=hash(source),keys=new Set();
    for(const e of source.entradas) {
      const doc=historicalDocument(e,source.formato);
      for(const key of [doc.tipo==='DNI'?'dni:'+doc.numero:'documento:'+personKey(e,source.formato),'cliente:'+e.numeroCliente,'contrato:'+e.contratoCodigo])keys.add(key);
      if(e.individual)for(const key of ['individual:'+e.individual.numero,'ficha:'+e.individual.fichaId.toLowerCase()])keys.add(key);
    }
    for(const key of [...keys].sort())await client.query('select pg_advisory_xact_lock(hashtext($1))',[ACTOR+':'+key]);
    await lockTargets(client,source,diagnostic);
    const {rows:prior}=await client.query(`select actor_username,detalle from eventos_administrativos
      where entidad=$1 and entidad_id=$2 and accion='aplicar' order by id`,[ACTOR,batchId(lote)]);
    if(prior.length) {
      context={celda:'replay',motivo:'replay'};
      const stored=prior[0].detalle;
      if(prior.length!==1||prior[0].actor_username!==ACTOR||!exact(stored,['lote','huella','fuente','snapshot','resumen'])||
        stored.lote!==lote||stored.huella!==huella||!isDeepStrictEqual(stored.fuente,source)||
        !validSummary(stored.resumen,source)||!isDeepStrictEqual(await snapshot(client,source),stored.snapshot))throw fail();
      await client.query('RELEASE SAVEPOINT '+point);opened=false;
      return {...stored.resumen,reaplicado:true};
    }
    const resumen={clientes_creados:0,clientes_existentes:0,individuales_creados:0,individuales_existentes:0,series_ausentes:0};
    const missing=new Set(),processedCustomers=new Set();
    for(const [index,e] of source.entradas.entries()) {
      context={fila:index+1,celda:'referencias',motivo:'referencias'};
      const p=await target(client,e,{formato:source.formato});
      context={fila:index+1,celda:'numeroCliente',motivo:'conflicto'};
      const {rows:customers}=await client.query(`select persona_id,numero::text from clientes_estudiantiles
        where persona_id=$1 or numero=$2::bigint for update`,[p.persona_id,e.numeroCliente]);
      if(customers.some(c=>c.persona_id!==p.persona_id||c.numero!==e.numeroCliente))throw fail();
      context={fila:index+1,celda:'individual',motivo:'conflicto'};
      const {rows:individuals}=e.individual?await client.query(`select pasajero_id,ficha_id,contrato_id,correlativo::text,numero,
        creado_por,round(extract(epoch from creado_at)*1000000)::text as creado_micros from contratos_individuales
        where pasajero_id=$1 or ficha_id=$2 or numero=$3 or (contrato_id=$4 and correlativo=$5::bigint) for update`,
        [p.pasajero_id,e.individual.fichaId,e.individual.numero,p.contrato_id,e.individual.correlativo]):{rows:[]};
      if(individuals.some(i=>i.pasajero_id!==p.pasajero_id||i.ficha_id!==e.individual.fichaId.toLowerCase()||
        i.contrato_id!==p.contrato_id||i.correlativo!==e.individual.correlativo||i.numero!==e.individual.numero))throw fail();
      // Las series se bloquean, pero jamás se habilitan, inicializan o avanzan.
      for(const [key,value,isNew] of [['cliente',e.numeroCliente,!customers.length],
        ...(e.individual?[['contrato:'+p.contrato_id,e.individual.correlativo,!individuals.length]]:[])]) {
        context={fila:index+1,celda:key==='cliente'?'numeroCliente':'individual.correlativo',motivo:'conflicto'};
        const {rows}=await client.query('select siguiente::text from numeracion_estudiantil where clave=$1 for update',[key]);
        if(!rows.length)missing.add(key);
        else if(isNew&&BigInt(value)>=BigInt(rows[0].siguiente))throw fail();
      }
      if(!customers.length) {
        context={fila:index+1,celda:'numeroCliente',motivo:'copia'};
        await client.query('insert into clientes_estudiantiles(persona_id,numero) values($1,$2)',[p.persona_id,e.numeroCliente]);
        resumen.clientes_creados++;
      } else if(!processedCustomers.has(p.persona_id)) resumen.clientes_existentes++;
      processedCustomers.add(p.persona_id);
      if(e.individual&&!individuals.length) {
        context={fila:index+1,celda:'individual',motivo:'copia'};
        await client.query(`insert into contratos_individuales(pasajero_id,ficha_id,contrato_id,correlativo,numero,creado_por,creado_at)
          values($1,$2,$3,$4,$5,$6,$7)`,[p.pasajero_id,e.individual.fichaId,p.contrato_id,e.individual.correlativo,
          e.individual.numero,e.operadorOriginal,e.registradoEn]);
        resumen.individuales_creados++;
      } else if(e.individual) resumen.individuales_existentes++;
    }
    context={celda:'registro',motivo:'copia'};
    resumen.series_ausentes=missing.size;
    const stored={lote,huella,fuente:source,snapshot:await snapshot(client,source),resumen};
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
      values($1,$2,'aplicar',$1,$3::jsonb)`,[ACTOR,batchId(lote),JSON.stringify(stored)]);
    await client.query('RELEASE SAVEPOINT '+point);opened=false;
    return {...resumen,reaplicado:false};
  } catch(error) {
    if(opened) {
      try {await client.query('ROLLBACK TO SAVEPOINT '+point);await client.query('RELEASE SAVEPOINT '+point);}
      catch {throw diagnostic.annotate(fail(),{celda:'registro',motivo:'copia'});}
    }
    if(error.code==='EAA_HISTORICAL_IDENTIFIERS')throw diagnostic.annotate(error,context);
    throw diagnostic.copy(fail(),error,context);
  }
}
module.exports={validateHistoricalIdentifiers,applyHistoricalIdentifiers};
